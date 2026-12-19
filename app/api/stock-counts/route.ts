import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';

/**
 * Physical stock verification. Creating a count snapshots the current
 * AVAILABLE balance per product/warehouse; nothing is posted until the
 * approved count is posted (see /api/stock-counts/[id]).
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'stock-management', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions: string[] = ['c.companyId = ?'];
    const params: (string | number)[] = [user.companyId];
    const status = asString(sp.get('status'), 20);
    if (status) { conditions.push('c.status = ?'); params.push(status); }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const [{ total }] = await d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM stock_counts c ${where}`, params);
    const rows = await d1Query(
      `SELECT c.*, w.name AS warehouseName,
              (SELECT COUNT(*) FROM stock_count_items i WHERE i.countId = c.id) AS itemCount,
              (SELECT COUNT(*) FROM stock_count_items i WHERE i.countId = c.id AND i.countedQty IS NOT NULL AND i.variance <> 0) AS varianceCount
       FROM stock_counts c LEFT JOIN warehouses w ON w.id = c.warehouseId
       ${where} ORDER BY c.createdAt DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );
    return NextResponse.json({ rows, total, page, pageSize });
  } catch (err) {
    return handleApiError(err);
  }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'stock-management', 'add');

    const body = await request.json();
    const warehouseId = asId(body.warehouseId);
    if (!warehouseId) return NextResponse.json({ error: 'warehouseId is required' }, { status: 400 });
    const countType = (asString(body.countType, 20) ?? 'CYCLE').toUpperCase();
    if (!['FULL', 'CYCLE', 'BLIND'].includes(countType)) {
      return NextResponse.json({ error: 'countType must be FULL, CYCLE or BLIND' }, { status: 400 });
    }

    const result = await withTransaction(async (conn) => {
      const [whRows] = await conn.query<RowDataPacket[]>('SELECT id FROM warehouses WHERE id = ? AND companyId = ?', [warehouseId, user.companyId]);
      if (!whRows[0]) throw Object.assign(new Error('Unknown warehouse'), { status: 400 });

      const countId = newId('cnt');
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'CNT', fiscalYear: fiscalYearFor(), prefix: 'CNT-',
      });

      await conn.query(
        `INSERT INTO stock_counts (id, companyId, docNo, warehouseId, countType, status, countedBy, remarks, createdBy, createdByName)
         VALUES (?, ?, ?, ?, ?, 'COUNTING', ?, ?, ?, ?)`,
        [countId, user.companyId, docNo, warehouseId, countType, user.id, asString(body.remarks, 500), user.id, user.name]
      );

      const [invRows] = await conn.query<RowDataPacket[]>(
        'SELECT productId, warehouseId, availableQuantity FROM inventory WHERE warehouseId = ? AND availableQuantity <> 0',
        [warehouseId]
      );
      for (const inv of invRows) {
        await conn.query(
          `INSERT INTO stock_count_items (id, countId, productId, warehouseId, bucket, systemQty, countedQty, variance)
           VALUES (?, ?, ?, ?, 'AVAILABLE', ?, NULL, NULL)`,
          [newId('cnti'), countId, inv.productId, inv.warehouseId, Number(inv.availableQuantity)]
        );
      }

      return { id: countId, docNo, lines: invRows.length };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
