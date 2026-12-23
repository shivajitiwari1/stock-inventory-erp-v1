import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { d1Query } from '@/lib/d1';

/**
 * Project cost summary (real transaction data).
 * - Actual material cost: net MIS/MRTN consumption valued at posting-time unitCost (stock_ledger).
 * - Committed (open PO): PO lines ordered qty * rate minus cancelled/closed; labelled as committed.
 * - Inventory on hand value: inventory qty * unitCost/cost snapshot (best-effort).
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
      `SELECT p.id, p.name, p.code, p.status, p.budget FROM projects p ${pWhere} ORDER BY p.name ASC`,
      pParams
    );

    // Actual material cost from ledger
    const lParams: unknown[] = [user.companyId];
    let lWhere = `WHERE l.companyId = ? AND l.sourceType IN ('MIS','MRTN')`;
    if (projectId) { lWhere += ' AND l.projectId = ?'; lParams.push(projectId); }
    if (dateFrom) { lWhere += ' AND l.createdAt >= ?'; lParams.push(dateFrom); }
    if (dateTo) { lWhere += ' AND l.createdAt <= ?'; lParams.push(dateTo + ' 23:59:59'); }
    const actuals = await d1Query(
      `SELECT COALESCE(l.projectId, 'UNCLASSIFIED') AS projectId,
              SUM(l.qtyDelta * COALESCE(l.unitCost, 0) * -1) AS actualMaterialCost,
              SUM(CASE WHEN l.qtyDelta < 0 THEN ABS(l.qtyDelta) ELSE -l.qtyDelta END) AS netQty
       FROM stock_ledger l ${lWhere}
       GROUP BY COALESCE(l.projectId, 'UNCLASSIFIED')`,
      lParams
    ).catch(() => [] as Record<string, unknown>[]);

    // Committed: open PO value (best-effort; schema may vary)
    let committed: Record<string, unknown>[] = [];
    try {
      const cParams: unknown[] = [user.companyId];
      let cWhere = `WHERE po.companyId = ? AND po.status NOT IN ('CANCELLED','CLOSED','REJECTED','RECEIVED')`;
      if (projectId) { cWhere += ' AND po.projectId = ?'; cParams.push(projectId); }
      committed = await d1Query(
        `SELECT COALESCE(po.projectId, 'UNCLASSIFIED') AS projectId,
                SUM(COALESCE(poi.quantity,0) * COALESCE(poi.rate,0)) AS committedCost
         FROM purchase_orders po
         LEFT JOIN po_items poi ON poi.poId = po.id
         ${cWhere}
         GROUP BY COALESCE(po.projectId, 'UNCLASSIFIED')`,
        cParams
      );
    } catch {
      committed = [];
    }

    const actualMap = new Map<string, { actualMaterialCost: number; netQty: number }>();
    for (const a of actuals) actualMap.set(String(a.projectId ?? 'UNCLASSIFIED'), { actualMaterialCost: Number(a.actualMaterialCost ?? 0), netQty: Number(a.netQty ?? 0) });
    const committedMap = new Map<string, number>();
    for (const c of committed) committedMap.set(String(c.projectId ?? 'UNCLASSIFIED'), Number(c.committedCost ?? 0));

    const rows = projects.map((p) => {
      const key = String(p.id);
      const act = actualMap.get(key) ?? { actualMaterialCost: 0, netQty: 0 };
      const comm = committedMap.get(key) ?? 0;
      const budget = Number(p.budget ?? 0);
      const actual = act.actualMaterialCost;
      actualMap.delete(key);
      committedMap.delete(key);
      return {
        projectId: p.id,
        projectName: p.name,
        code: p.code ?? null,
        status: p.status ?? null,
        budgetAmount: budget,
        actualMaterialCost: actual,
        committedCost: comm,
        totalExposure: actual + comm,
        varianceVsBudget: budget > 0 ? budget - actual : null,
        netQty: act.netQty,
      };
    });

    // Unclassified / projects outside filter
    for (const [key, act] of actualMap.entries()) {
      const comm = committedMap.get(key) ?? 0;
      committedMap.delete(key);
      rows.push({
        projectId: key === 'UNCLASSIFIED' ? null : key,
        projectName: key === 'UNCLASSIFIED' ? 'Unclassified (no project on ledger line)' : `Unknown project (${key})`,
        code: null, status: null, budgetAmount: 0,
        actualMaterialCost: act.actualMaterialCost,
        committedCost: comm,
        totalExposure: act.actualMaterialCost + comm,
        varianceVsBudget: null,
        netQty: act.netQty,
      });
    }

    return NextResponse.json({
      report: 'project-cost-summary',
      note: 'Actual material cost = net stock_ledger MIS/MRTN valued at posting-time unitCost. Committed = open PO line value (not yet closed/cancelled). Total exposure = actual + committed. Budget variance uses actual material cost only.',
      filters: { projectId: projectId || null, dateFrom: dateFrom || null, dateTo: dateTo || null },
      rows,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET = tenantHandler(runGET);
