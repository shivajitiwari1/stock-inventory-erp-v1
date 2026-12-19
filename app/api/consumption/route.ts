import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asId } from '@/lib/validation';

/**
 * Material consumption register, derived from Stock Issues:
 * consumed = issued - returned, grouped per contractor / product / unit.
 * Read-only - never mutates stock (MIS already deducted it).
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'stock-issues', 'view');

    const contractorId = asId(request.nextUrl.searchParams.get('contractorId'));
    const conditions: string[] = ['companyId = ?'];
    const params: string[] = [user.companyId];
    if (contractorId) { conditions.push('contractorId = ?'); params.push(contractorId); }

    const rows = await d1Query(
      `SELECT contractorId, contractorName, productId, productName, unit,
              SUM(quantity)                            AS issuedQty,
              SUM(COALESCE(returnedQty, 0))             AS returnedQty,
              SUM(quantity - COALESCE(returnedQty, 0))  AS consumedQty,
              COUNT(*)                                 AS issueCount
       FROM stock_issues
       WHERE ${conditions.join(' AND ')}
       GROUP BY contractorId, contractorName, productId, productName, unit
       ORDER BY contractorName, productName`,
      params
    );

    const totals = (rows as Array<Record<string, unknown>>).reduce<{ issuedQty: number; returnedQty: number; consumedQty: number }>(
      (acc, r) => ({
        issuedQty: acc.issuedQty + Number(r.issuedQty ?? 0),
        returnedQty: acc.returnedQty + Number(r.returnedQty ?? 0),
        consumedQty: acc.consumedQty + Number(r.consumedQty ?? 0),
      }),
      { issuedQty: 0, returnedQty: 0, consumedQty: 0 }
    );

    return NextResponse.json({ rows, totals });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
