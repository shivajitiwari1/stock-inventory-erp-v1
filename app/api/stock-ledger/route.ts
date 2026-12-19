import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId } from '@/lib/validation';

/**
 * Read-only stock ledger (immutable posting history), company-scoped.
 * Filters: productId, warehouseId, sourceType, bucket, from, to.
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'stock-management', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);

    const conditions: string[] = ['l.companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    const productId = asId(sp.get('productId'));
    if (productId) { conditions.push('l.productId = ?'); params.push(productId); }
    const warehouseId = asId(sp.get('warehouseId'));
    if (warehouseId) { conditions.push('l.warehouseId = ?'); params.push(warehouseId); }
    const sourceType = asString(sp.get('sourceType'), 30);
    if (sourceType) { conditions.push('l.sourceType = ?'); params.push(sourceType); }
    const bucket = asString(sp.get('bucket'), 20);
    if (bucket) { conditions.push('l.bucket = ?'); params.push(bucket); }
    const from = asString(sp.get('from'), 20);
    if (from) { conditions.push('l.createdAt >= ?'); params.push(`${from} 00:00:00`); }
    const to = asString(sp.get('to'), 20);
    if (to) { conditions.push('l.createdAt <= ?'); params.push(`${to} 23:59:59`); }

    const where = `WHERE ${conditions.join(' AND ')}`;

    const [{ total }] = await d1Query<{ total: number }>(
      `SELECT COUNT(*) AS total FROM stock_ledger l ${where}`, params
    );
    const rows = await d1Query(
      `SELECT l.id, l.bucket, l.qtyDelta, l.unitCost, l.sourceType, l.sourceId, l.sourceLineId,
              l.event, l.actorName, l.createdAt,
              p.name AS productName, p.unitType AS unit,
              w.name AS warehouseName
       FROM stock_ledger l
       LEFT JOIN products p   ON p.id = l.productId
       LEFT JOIN warehouses w ON w.id = l.warehouseId
       ${where}
       ORDER BY l.createdAt DESC, l.id DESC
       LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );

    return NextResponse.json({ rows, total, page, pageSize });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
