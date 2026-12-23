import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { d1Query } from '@/lib/d1';

/**
 * Department-wise material consumption (actual, posted).
 * Basis: stock_ledger MIS postings (qtyDelta < 0 = issued out) valued at posting-time unitCost.
 * MRTN returns (qtyDelta > 0 back in) reduce net consumption.
 * Grouped by departmentId when available on source documents; otherwise "Unclassified".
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

    // departmentId may not exist on source tables yet; query will still run once migration adds columns.
    // We use a safe raw query with try/catch fallback.
    let rows: Record<string, unknown>[] = [];
    try {
      rows = await d1Query(
        `SELECT
            COALESCE(NULLIF(CAST(si.departmentId AS TEXT), ''), NULLIF(CAST(mr.departmentId AS TEXT), ''), 'UNCLASSIFIED') AS departmentId,
            COALESCE(d.name, 'Unclassified') AS departmentName,
            COUNT(*) AS lineCount,
            SUM(CASE WHEN l.qtyDelta < 0 THEN ABS(l.qtyDelta) ELSE 0 END) AS issuedQty,
            SUM(CASE WHEN l.qtyDelta > 0 THEN l.qtyDelta ELSE 0 END) AS returnedQty,
            SUM(CASE WHEN l.qtyDelta < 0 THEN ABS(l.qtyDelta) ELSE -l.qtyDelta END) AS netQty,
            SUM(l.qtyDelta * COALESCE(l.unitCost, 0) * -1) AS netCost
         FROM stock_ledger l
         LEFT JOIN stock_issues si ON si.id = l.sourceId AND l.sourceType = 'MIS' AND si.companyId = l.companyId
         LEFT JOIN material_returns mr ON mr.id = l.sourceId AND l.sourceType = 'MRTN' AND mr.companyId = l.companyId
         LEFT JOIN departments d ON d.id = COALESCE(si.departmentId, mr.departmentId) AND d.companyId = l.companyId
         ${where}
         GROUP BY COALESCE(NULLIF(CAST(si.departmentId AS TEXT), ''), NULLIF(CAST(mr.departmentId AS TEXT), ''), 'UNCLASSIFIED'), COALESCE(d.name, 'Unclassified')
         ORDER BY netCost DESC`,
        params
      );
    } catch {
      // Fallback when classification columns are not yet migrated: group by project only.
      rows = await d1Query(
        `SELECT
            'UNCLASSIFIED' AS departmentId,
            'Unclassified (classification columns pending migration)' AS departmentName,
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
      report: 'department-wise-consumption',
      basis: 'actual_posted',
      note: 'Net consumption = MIS issues minus MRTN returns, valued at posting-time unitCost. Classification requires Agent 1 migration for departmentId columns.',
      filters: { projectId: projectId || null, dateFrom: dateFrom || null, dateTo: dateTo || null },
      rows,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET = tenantHandler(runGET);
