import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { d1Query } from '@/lib/d1';

/**
 * Location-wise material consumption (actual, posted).
 * Basis: stock_ledger MIS/MRTN postings valued at posting-time unitCost.
 * Grouped by workLocationId when available on source documents; otherwise "Unclassified".
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'reports', 'view');

    const sp = request.nextUrl.searchParams;
    const projectId = (sp.get('projectId') || '').trim();
    const dateFrom = (sp.get('dateFrom') || '').trim();
    const dateTo = (sp.get('dateTo') || '').trim();

    const params: unknown[] = [user.companyId];
    let where = `WHERE l.companyId = ? AND l.sourceType IN ('MIS','MRTN')`;
    if (projectId) { where += ` AND (l.projectId = ? OR si.projectId = ? OR mr.projectId = ?)`; params.push(projectId, projectId, projectId); }
    if (dateFrom) { where += ` AND l.createdAt >= ?`; params.push(dateFrom); }
    if (dateTo) { where += ` AND l.createdAt <= ?`; params.push(dateTo + ' 23:59:59'); }

    let rows: Record<string, unknown>[] = [];
    try {
      rows = await d1Query(
        `SELECT
            COALESCE(NULLIF(CAST(si.workLocationId AS TEXT), ''), NULLIF(CAST(mr.workLocationId AS TEXT), ''), 'UNCLASSIFIED') AS workLocationId,
            COALESCE(wl.name, 'Unclassified') AS workLocationName,
            COUNT(*) AS lineCount,
            SUM(CASE WHEN l.qtyDelta < 0 THEN ABS(l.qtyDelta) ELSE 0 END) AS issuedQty,
            SUM(CASE WHEN l.qtyDelta > 0 THEN l.qtyDelta ELSE 0 END) AS returnedQty,
            SUM(CASE WHEN l.qtyDelta < 0 THEN ABS(l.qtyDelta) ELSE -l.qtyDelta END) AS netQty,
            SUM(l.qtyDelta * COALESCE(l.unitCost, 0) * -1) AS netCost
         FROM stock_ledger l
         LEFT JOIN stock_issues si ON si.id = l.sourceId AND l.sourceType = 'MIS' AND si.companyId = l.companyId
         LEFT JOIN material_returns mr ON mr.id = l.sourceId AND l.sourceType = 'MRTN' AND mr.companyId = l.companyId
         LEFT JOIN work_locations wl ON wl.id = COALESCE(si.workLocationId, mr.workLocationId) AND wl.companyId = l.companyId
         ${where}
         GROUP BY COALESCE(NULLIF(CAST(si.workLocationId AS TEXT), ''), NULLIF(CAST(mr.workLocationId AS TEXT), ''), 'UNCLASSIFIED'), COALESCE(wl.name, 'Unclassified')
         ORDER BY netCost DESC`,
        params
      );
    } catch {
      rows = await d1Query(
        `SELECT
            'UNCLASSIFIED' AS workLocationId,
            'Unclassified (classification columns pending migration)' AS workLocationName,
            COUNT(*) AS lineCount,
            SUM(CASE WHEN l.qtyDelta < 0 THEN ABS(l.qtyDelta) ELSE 0 END) AS issuedQty,
            SUM(CASE WHEN l.qtyDelta > 0 THEN l.qtyDelta ELSE 0 END) AS returnedQty,
            SUM(CASE WHEN l.qtyDelta < 0 THEN ABS(l.qtyDelta) ELSE -l.qtyDelta END) AS netQty,
            SUM(l.qtyDelta * COALESCE(l.unitCost, 0) * -1) AS netCost
         FROM stock_ledger l
         ${where.replace(/ OR si\.projectId = \? OR mr\.projectId = \?/g, '').replace(/si\.projectId|mr\.projectId/g, 'l.projectId')}
         GROUP BY 1,2`,
        projectId ? [user.companyId, projectId, ...(dateFrom ? [dateFrom] : []), ...(dateTo ? [dateTo + ' 23:59:59'] : [])] : [user.companyId, ...(dateFrom ? [dateFrom] : []), ...(dateTo ? [dateTo + ' 23:59:59'] : [])]
      );
    }

    return NextResponse.json({
      report: 'location-wise-consumption',
      basis: 'actual_posted',
      note: 'Net consumption = MIS issues minus MRTN returns, valued at posting-time unitCost. Classification requires Agent 1 migration for workLocationId columns.',
      filters: { projectId: projectId || null, dateFrom: dateFrom || null, dateTo: dateTo || null },
      rows,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET = tenantHandler(runGET);
