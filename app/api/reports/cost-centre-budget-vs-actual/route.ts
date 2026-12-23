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

    // Actuals from ledger (best-effort join on classification columns)
    const params: unknown[] = [user.companyId];
    let where = `WHERE l.companyId = ? AND l.sourceType IN ('MIS','MRTN')`;
    if (projectId) { where += ` AND (l.projectId = ?)`; params.push(projectId); }
    if (dateFrom) { where += ` AND l.createdAt >= ?`; params.push(dateFrom); }
    if (dateTo) { where += ` AND l.createdAt <= ?`; params.push(dateTo + ' 23:59:59'); }

    let actuals: Record<string, unknown>[] = [];
    try {
      actuals = await d1Query(
        `SELECT
            COALESCE(NULLIF(CAST(si.costCentreId AS TEXT), ''), NULLIF(CAST(mr.costCentreId AS TEXT), ''), 'UNCLASSIFIED') AS costCentreId,
            SUM(l.qtyDelta * COALESCE(l.unitCost, 0) * -1) AS actualCost,
            SUM(CASE WHEN l.qtyDelta < 0 THEN ABS(l.qtyDelta) ELSE -l.qtyDelta END) AS netQty
         FROM stock_ledger l
         LEFT JOIN stock_issues si ON si.id = l.sourceId AND l.sourceType = 'MIS' AND si.companyId = l.companyId
         LEFT JOIN material_returns mr ON mr.id = l.sourceId AND l.sourceType = 'MRTN' AND mr.companyId = l.companyId
         ${where}
         GROUP BY COALESCE(NULLIF(CAST(si.costCentreId AS TEXT), ''), NULLIF(CAST(mr.costCentreId AS TEXT), ''), 'UNCLASSIFIED')`,
        params
      );
    } catch {
      actuals = await d1Query(
        `SELECT 'UNCLASSIFIED' AS costCentreId,
                SUM(l.qtyDelta * COALESCE(l.unitCost, 0) * -1) AS actualCost,
                SUM(CASE WHEN l.qtyDelta < 0 THEN ABS(l.qtyDelta) ELSE -l.qtyDelta END) AS netQty
         FROM stock_ledger l ${where} GROUP BY 1`,
        params
      ).catch(() => []);
    }

    const actualMap = new Map<string, { actualCost: number; netQty: number }>();
    for (const a of actuals) {
      const key = String(a.costCentreId ?? 'UNCLASSIFIED');
      actualMap.set(key, { actualCost: Number(a.actualCost ?? 0), netQty: Number(a.netQty ?? 0) });
    }

    const rows = costCentres.map((cc) => {
      const key = String(cc.id);
      const act = actualMap.get(key) ?? { actualCost: 0, netQty: 0 };
      const budget = Number(cc.budgetAmount ?? 0);
      const actual = act.actualCost;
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
        basis: 'actual_posted',
      };
    });

    // Include any actuals that hit cost centres not in the filtered master list / unclassified.
    for (const [key, act] of actualMap.entries()) {
      rows.push({
        costCentreId: key === 'UNCLASSIFIED' ? null : key,
        costCentreName: key === 'UNCLASSIFIED' ? 'Unclassified (no cost centre on transaction)' : `Unknown cost centre (${key})`,
        code: null,
        projectId: projectId || null,
        departmentId: null,
        status: null,
        budgetAmount: 0,
        actualCost: act.actualCost,
        variance: -act.actualCost,
        variancePct: null,
        netQty: act.netQty,
        basis: 'actual_posted',
      });
    }

    const totals = rows.reduce((acc, r) => {
      acc.budgetAmount += Number(r.budgetAmount ?? 0);
      acc.actualCost += Number(r.actualCost ?? 0);
      acc.variance += Number(r.variance ?? 0);
      return acc;
    }, { budgetAmount: 0, actualCost: 0, variance: 0 });

    return NextResponse.json({
      report: 'cost-centre-budget-vs-actual',
      basis: 'actual_posted',
      note: 'Actual = net material consumption (MIS minus MRTN) valued at posting-time unitCost. Variance = budget - actual (negative = overrun). Cost-centre attribution requires Agent 1 migration for costCentreId columns on transaction tables.',
      filters: { projectId: projectId || null, dateFrom: dateFrom || null, dateTo: dateTo || null },
      totals,
      rows,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET = tenantHandler(runGET);
