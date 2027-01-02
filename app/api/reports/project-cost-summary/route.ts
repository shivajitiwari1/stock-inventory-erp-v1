import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { d1Query } from '@/lib/d1';

/**
 * Project cost summary from REAL transaction data. Columns are separate states
 * and are never blended into one "cost":
 * - actualMaterialCost: net MIS/MRTN ledger quantity valued at posting-time
 *   unitCost when recorded, else at the product master price.
 * - unknownCostQty: quantity with no known cost at all (no ledger unitCost and
 *   no product price) - reported as Unknown, never as zero cost.
 * - committedCost: PO line value (ordered qty * rate), not cancelled/closed.
 * - budgetAmount: sum of the project's cost centre budgets (projects carry no budget column).
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'reports', 'view');

    const sp = request.nextUrl.searchParams;
    const projectId = (sp.get('projectId') || '').trim();
    const dateFrom = (sp.get('dateFrom') || '').trim();
    const dateTo = (sp.get('dateTo') || '').trim();

    const pParams: unknown[] = [user.companyId];
    let pWhere = 'WHERE p.companyId = ?';
    if (projectId) { pWhere += ' AND p.id = ?'; pParams.push(projectId); }
    const projects = await d1Query(
      `SELECT p.id, p.name, p.code, p.status,
              COALESCE((SELECT SUM(COALESCE(cc.budgetAmount, 0)) FROM cost_centres cc
                         WHERE cc.companyId = p.companyId AND cc.projectId = p.id), 0) AS budgetAmount
         FROM projects p ${pWhere} ORDER BY p.name ASC`,
      pParams
    );

    // Consumption valued from the ledger: recorded unit cost first, product price as fallback.
    const lParams: unknown[] = [user.companyId];
    let lWhere = `WHERE l.companyId = ? AND l.sourceType IN ('MIS','MRTN')`;
    if (projectId) { lWhere += ' AND l.projectId = ?'; lParams.push(projectId); }
    if (dateFrom) { lWhere += ' AND l.createdAt >= ?'; lParams.push(dateFrom); }
    if (dateTo) { lWhere += ' AND l.createdAt <= ?'; lParams.push(dateTo + ' 23:59:59'); }
    const actuals = await d1Query(
      `SELECT COALESCE(l.projectId, 'UNCLASSIFIED') AS projectId,
              SUM(CASE WHEN l.unitCost IS NOT NULL
                       THEN l.qtyDelta * l.unitCost * -1 ELSE 0 END) AS costedValue,
              SUM(CASE WHEN l.unitCost IS NULL
                       THEN (CASE WHEN l.qtyDelta < 0 THEN ABS(l.qtyDelta) ELSE -l.qtyDelta END) * COALESCE(pr.price, 0)
                       ELSE 0 END) AS pricedFallbackValue,
              SUM(CASE WHEN l.unitCost IS NULL AND COALESCE(pr.price, 0) <= 0
                       THEN (CASE WHEN l.qtyDelta < 0 THEN ABS(l.qtyDelta) ELSE -l.qtyDelta END)
                       ELSE 0 END) AS unknownCostQty,
              SUM(CASE WHEN l.qtyDelta < 0 THEN ABS(l.qtyDelta) ELSE -l.qtyDelta END) AS netQty
         FROM stock_ledger l
         LEFT JOIN products pr ON pr.id = l.productId AND pr.companyId = l.companyId
         ${lWhere}
        GROUP BY COALESCE(l.projectId, 'UNCLASSIFIED')`,
      lParams
    );

    // Committed: live PO line value.
    const cParams: unknown[] = [user.companyId];
    let cWhere = `WHERE po.companyId = ? AND po.status NOT IN ('DRAFT','SUBMITTED','CANCELLED','REJECTED','CLOSED')`;
    if (projectId) { cWhere += ' AND po.projectId = ?'; cParams.push(projectId); }
    const committed = await d1Query(
      `SELECT COALESCE(po.projectId, 'UNCLASSIFIED') AS projectId,
              SUM(COALESCE(poi.orderedQty, 0) * COALESCE(poi.rate, 0)) AS committedCost
         FROM purchase_orders po
         LEFT JOIN purchase_order_items poi ON poi.poId = po.id
         ${cWhere}
        GROUP BY COALESCE(po.projectId, 'UNCLASSIFIED')`,
      cParams
    );

    const actualMap = new Map<string, { costedValue: number; pricedFallbackValue: number; unknownCostQty: number; netQty: number }>();
    for (const a of actuals) {
      actualMap.set(String(a.projectId ?? 'UNCLASSIFIED'), {
        costedValue: Number(a.costedValue ?? 0),
        pricedFallbackValue: Number(a.pricedFallbackValue ?? 0),
        unknownCostQty: Number(a.unknownCostQty ?? 0),
        netQty: Number(a.netQty ?? 0),
      });
    }
    const committedMap = new Map<string, number>();
    for (const c of committed) committedMap.set(String(c.projectId ?? 'UNCLASSIFIED'), Number(c.committedCost ?? 0));

    const buildRow = (key: string, name: string, code: unknown, status: unknown, budget: number) => {
      const act = actualMap.get(key) ?? { costedValue: 0, pricedFallbackValue: 0, unknownCostQty: 0, netQty: 0 };
      const comm = committedMap.get(key) ?? 0;
      const actual = act.costedValue + act.pricedFallbackValue;
      const costStatus = act.unknownCostQty > 0 ? (actual > 0 ? 'PARTIAL' : 'UNKNOWN') : 'COSTED';
      actualMap.delete(key);
      committedMap.delete(key);
      return {
        projectId: key === 'UNCLASSIFIED' ? null : key,
        projectName: name,
        code: code ?? null,
        status: status ?? null,
        budgetAmount: budget,
        actualMaterialCost: actual,
        committedCost: comm,
        totalKnownExposure: actual + comm,
        varianceVsBudget: budget > 0 ? budget - actual : null,
        netQty: act.netQty,
        unknownCostQty: act.unknownCostQty,
        costStatus,
      };
    };

    const rows: Record<string, unknown>[] = projects.map((p) =>
      buildRow(String(p.id), String(p.name), p.code, p.status, Number(p.budgetAmount ?? 0))
    );
    // Unclassified ledger / PO rows and rows outside the project filter.
    for (const key of new Set([...actualMap.keys(), ...committedMap.keys()])) {
      rows.push(buildRow(
        key,
        key === 'UNCLASSIFIED' ? 'Unclassified (no project on document)' : `Unknown project (${key})`,
        null, null, 0,
      ));
    }

    return NextResponse.json({
      report: 'project-cost-summary',
      note: 'Actual = net consumption valued at posting-time unitCost when present, else product master price; unknownCostQty means no cost is known (shown as Unknown, not zero). Committed = live PO line value. Budget = cost centre budgets. Columns are separate states and are not added into one cost.',
      filters: { projectId: projectId || null, dateFrom: dateFrom || null, dateTo: dateTo || null },
      rows,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET = tenantHandler(runGET);
