import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString, asId } from '@/lib/validation';

/**
 * Material consumption register, derived from Stock Issues:
 * consumed = issued - returned. Read-only - never mutates stock (MIS already
 * deducted it). Rows can be grouped by any recorded classification dimension;
 * mixed units are line sums and the response says so.
 * Every grouped column is qualified with its table alias: joined master tables
 * (departments, cost_centres, projects...) also have projectId/departmentId.
 */

const GROUPINGS: Record<string, { select: string; groupBy: string; order: string }> = {
  contractor: {
    select: 'si.contractorId, si.contractorName, si.productId, si.productName, si.unit',
    groupBy: 'si.contractorId, si.contractorName, si.productId, si.productName, si.unit',
    order: 'si.contractorName, si.productName',
  },
  department: {
    select: `si.departmentId, COALESCE(d.name, 'Unspecified') AS departmentName`,
    groupBy: 'si.departmentId, d.name',
    order: 'departmentName',
  },
  location: {
    select: `si.workLocationId, COALESCE(wl.name, 'Unspecified') AS workLocationName`,
    groupBy: 'si.workLocationId, wl.name',
    order: 'workLocationName',
  },
  project: {
    select: `si.projectId, COALESCE(pj.name, 'Unspecified') AS projectName`,
    groupBy: 'si.projectId, pj.name',
    order: 'projectName',
  },
  costCentre: {
    select: `si.costCentreId, COALESCE(cc.name, 'Unspecified') AS costCentreName`,
    groupBy: 'si.costCentreId, cc.name',
    order: 'costCentreName',
  },
};

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'stock-issues', 'view');

    const sp = request.nextUrl.searchParams;
    const groupBy = asString(sp.get('groupBy'), 20) ?? 'contractor';
    const grouping = GROUPINGS[groupBy];
    if (!grouping) return NextResponse.json({ error: `Unsupported grouping: ${groupBy}` }, { status: 400 });

    const conditions: string[] = ['si.companyId = ?'];
    const params: string[] = [user.companyId];
    const contractorId = asId(sp.get('contractorId'));
    if (contractorId) { conditions.push('si.contractorId = ?'); params.push(contractorId); }
    for (const [param, column] of [
      ['productId', 'si.productId'], ['warehouseId', 'si.warehouseId'], ['projectId', 'si.projectId'],
      ['departmentId', 'si.departmentId'], ['workLocationId', 'si.workLocationId'], ['costCentreId', 'si.costCentreId'],
    ] as const) {
      const value = asId(sp.get(param));
      if (value) { conditions.push(`${column} = ?`); params.push(value); }
    }
    const status = asString(sp.get('status'), 20);
    if (status) { conditions.push('si.status = ?'); params.push(status); }
    const dateFrom = asString(sp.get('dateFrom'), 10);
    if (dateFrom) { conditions.push('si.issueDate >= ?'); params.push(dateFrom); }
    const dateTo = asString(sp.get('dateTo'), 10);
    if (dateTo) { conditions.push('si.issueDate <= ?'); params.push(dateTo); }

    const where = conditions.join(' AND ');
    const rows = await d1Query(
      `SELECT ${grouping.select},
              SUM(si.quantity)                              AS issuedQty,
              SUM(COALESCE(si.returnedQty, 0))               AS returnedQty,
              SUM(si.quantity - COALESCE(si.returnedQty, 0)) AS consumedQty,
              COUNT(*)                                      AS issueCount
       FROM stock_issues si
       LEFT JOIN departments d ON d.id = si.departmentId AND d.companyId = si.companyId
       LEFT JOIN work_locations wl ON wl.id = si.workLocationId AND wl.companyId = si.companyId
       LEFT JOIN projects pj ON pj.id = si.projectId AND pj.companyId = si.companyId
       LEFT JOIN cost_centres cc ON cc.id = si.costCentreId AND cc.companyId = si.companyId
       WHERE ${where}
       GROUP BY ${grouping.groupBy}
       ORDER BY ${grouping.order}`,
      params
    );

    const totals = (rows as Array<Record<string, unknown>>).reduce<{ issuedQty: number; returnedQty: number; consumedQty: number; issueCount: number }>(
      (acc, r) => ({
        issuedQty: acc.issuedQty + Number(r.issuedQty ?? 0),
        returnedQty: acc.returnedQty + Number(r.returnedQty ?? 0),
        consumedQty: acc.consumedQty + Number(r.consumedQty ?? 0),
        issueCount: acc.issueCount + Number(r.issueCount ?? 0),
      }),
      { issuedQty: 0, returnedQty: 0, consumedQty: 0, issueCount: 0 }
    );

    return NextResponse.json({
      rows,
      totals,
      groupBy,
      note: 'Consumed = issued - returned per stock issue line. Mixed units are line sums, not one stock quantity.',
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
