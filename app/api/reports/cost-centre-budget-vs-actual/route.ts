import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { d1Query } from '@/lib/d1';

/**
 * Cost centre budget vs actual.
 * Budget: cost_centres.budgetAmount (master).
 * Actual: net material consumption cost from stock_ledger (MIS issues minus MRTN returns)
 *         valued at posting-time unitCost, attributed by costCentreId when available.
 * Variance = budget - actual (negative = overrun).
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'reports', 'view');

    const sp = request.nextUrl.searchParams;
    const projectId = (sp.get('projectId') || '').trim();
    const dateFrom = (sp.get('dateFrom') || '').trim();
    const dateTo = (sp.get('dateTo') || '').trim();

    // Load cost centres (budget side)
    const ccParams: unknown[] = [user.companyId];
    let ccWhere = 'WHERE cc.companyId = ?';
    if (projectId) { ccWhere += ' AND cc.projectId = ?'; ccParams.push(projectId); }
    const costCentres = await d1Query(
      `SELECT cc.id, cc.name, cc.code, cc.projectId, cc.departmentId, cc.budgetAmount, cc.status
       FROM cost_centres cc ${ccWhere} ORDER BY cc.name ASC`,
      ccParams
    ).catch(() => [] as Record<string, unknown>[]);

    // Actuals from the ledger: recorded unit cost first, product price as fallback;
    // quantity with no known cost is reported separately as Unknown, never as zero.
    const params: unknown[] = [user.companyId];
    let where = `WHERE l.companyId = ? AND l.sourceType IN ('MIS','MRTN')`;
    if (projectId) { where += ` AND (l.projectId = ?)`; params.push(projectId); }
    if (dateFrom) { where += ` AND l.createdAt >= ?`; params.push(dateFrom); }
    if (dateTo) { where += ` AND l.createdAt <= ?`; params.push(dateTo + ' 23:59:59'); }

    const actuals = await d1Query(
      `SELECT
          COALESCE(NULLIF(CAST(si.costCentreId AS TEXT), ''), NULLIF(CAST(mr.costCentreId AS TEXT), ''), 'UNCLASSIFIED') AS costCentreId,
          SUM(CASE WHEN l.unitCost IS NOT NULL THEN l.qtyDelta * l.unitCost * -1 ELSE 0 END) AS costedValue,
          SUM(CASE WHEN l.unitCost IS NULL
                   THEN (CASE WHEN l.qtyDelta < 0 THEN ABS(l.qtyDelta) ELSE -l.qtyDelta END) * COALESCE(pr.price, 0)
                   ELSE 0 END) AS pricedFallbackValue,
          SUM(CASE WHEN l.unitCost IS NULL AND COALESCE(pr.price, 0) <= 0
                   THEN (CASE WHEN l.qtyDelta < 0 THEN ABS(l.qtyDelta) ELSE -l.qtyDelta END)
                   ELSE 0 END) AS unknownCostQty,
          SUM(CASE WHEN l.qtyDelta < 0 THEN ABS(l.qtyDelta) ELSE -l.qtyDelta END) AS netQty
       FROM stock_ledger l
       LEFT JOIN products pr ON pr.id = l.productId AND pr.companyId = l.companyId
       LEFT JOIN stock_issues si ON si.id = l.sourceId AND l.sourceType = 'MIS' AND si.companyId = l.companyId
       LEFT JOIN material_returns mr ON mr.id = l.sourceId AND l.sourceType = 'MRTN' AND mr.companyId = l.companyId
       ${where}
       GROUP BY COALESCE(NULLIF(CAST(si.costCentreId AS TEXT), ''), NULLIF(CAST(mr.costCentreId AS TEXT), ''), 'UNCLASSIFIED')`,
      params
    );

    const actualMap = new Map<string, { costedValue: number; pricedFallbackValue: number; unknownCostQty: number; netQty: number }>();
    for (const a of actuals) {
      const key = String(a.costCentreId ?? 'UNCLASSIFIED');
      actualMap.set(key, {
        costedValue: Number(a.costedValue ?? 0),
        pricedFallbackValue: Number(a.pricedFallbackValue ?? 0),
        unknownCostQty: Number(a.unknownCostQty ?? 0),
        netQty: Number(a.netQty ?? 0),
      });
    }

    const rows = costCentres.map((cc) => {
      const key = String(cc.id);
      const act = actualMap.get(key) ?? { costedValue: 0, pricedFallbackValue: 0, unknownCostQty: 0, netQty: 0 };
      const budget = Number(cc.budgetAmount ?? 0);
      const actual = act.costedValue + act.pricedFallbackValue;
      const variance = budget - actual;
      actualMap.delete(key);
      return {
        costCentreId: cc.id,
        costCentreName: cc.name,
        code: cc.code ?? null,
        projectId: cc.projectId ?? null,
        departmentId: cc.departmentId ?? null,
        status: cc.status ?? null,
        budgetAmount: budget,
        actualCost: actual,
        variance,
        variancePct: budget > 0 ? (variance / budget) * 100 : null,
        netQty: act.netQty,
        unknownCostQty: act.unknownCostQty,
        costStatus: act.unknownCostQty > 0 ? (actual > 0 ? 'PARTIAL' : 'UNKNOWN') : 'COSTED',
        basis: 'actual_posted',
      };
    });

    // Include any actuals that hit cost centres not in the filtered master list / unclassified.
    for (const [key, act] of actualMap.entries()) {
      const actual = act.costedValue + act.pricedFallbackValue;
      rows.push({
        costCentreId: key === 'UNCLASSIFIED' ? null : key,
        costCentreName: key === 'UNCLASSIFIED' ? 'Unclassified (no cost centre on transaction)' : `Unknown cost centre (${key})`,
        code: null,
        projectId: projectId || null,
        departmentId: null,
        status: null,
        budgetAmount: 0,
        actualCost: actual,
        variance: -actual,
        variancePct: null,
        netQty: act.netQty,
        unknownCostQty: act.unknownCostQty,
        costStatus: act.unknownCostQty > 0 ? (actual > 0 ? 'PARTIAL' : 'UNKNOWN') : 'COSTED',
        basis: 'actual_posted',
      });
    }

    const totals = rows.reduce((acc, r) => {
      acc.budgetAmount += Number(r.budgetAmount ?? 0);
      acc.actualCost += Number(r.actualCost ?? 0);
      acc.variance += Number(r.variance ?? 0);
      acc.unknownCostQty += Number(r.unknownCostQty ?? 0);
      return acc;
    }, { budgetAmount: 0, actualCost: 0, variance: 0, unknownCostQty: 0 });

    return NextResponse.json({
      report: 'cost-centre-budget-vs-actual',
      basis: 'actual_posted',
      note: 'Actual = net material consumption (MIS minus MRTN) valued at posting-time unitCost when present, else product master price. unknownCostQty is quantity with no known cost (Unknown, not zero). Variance = budget - actual (negative = overrun).',
      filters: { projectId: projectId || null, dateFrom: dateFrom || null, dateTo: dateTo || null },
      totals,
      rows,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET = tenantHandler(runGET);
