import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString } from '@/lib/validation';
import { postStockEvent } from '@/services/stockService';

type RouteContext = { params: Promise<{ id: string }> };

async function runGET(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'stock-issues', 'view');
    const { id } = await context.params;

    const [header] = await d1Query('SELECT * FROM stock_reservations WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!header) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const items = await d1Query(
      `SELECT i.*, p.name AS productName, w.name AS warehouseName
       FROM stock_reservation_items i
       LEFT JOIN products p ON p.id = i.productId
       LEFT JOIN warehouses w ON w.id = i.warehouseId
       WHERE i.reservationId = ? ORDER BY i.id`,
      [id]
    );
    return NextResponse.json({ ...(header as object), items });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Actions: { action: 'release' | 'cancel' }. Releases remaining reserved quantity back to available. */
async function runPOST(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'stock-issues', 'edit');
    const { id } = await context.params;
    const body = await request.json();
    const action = asString(body.action, 20);
    if (!['release', 'cancel'].includes(action ?? '')) {
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }

    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM stock_reservations WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const doc = rows[0];
      if (!doc) throw Object.assign(new Error('Not found'), { status: 404 });
      if (doc.status !== 'ACTIVE') throw Object.assign(new Error('Reservation is not active'), { status: 409 });

      const [items] = await conn.query<RowDataPacket[]>(
        'SELECT id, productId, warehouseId, quantity, releasedQty FROM stock_reservation_items WHERE reservationId = ? FOR UPDATE',
        [id]
      );
      for (const item of items) {
        const remaining = Number(item.quantity) - Number(item.releasedQty);
        if (remaining <= 0) continue;
        const common = {
          companyId: user.companyId, productId: item.productId, warehouseId: item.warehouseId,
          sourceType: 'RESERVATION_RELEASE', sourceId: id, sourceLineId: item.id,
          actorId: user.id, actorName: user.name,
        } as const;
        await postStockEvent(conn, { ...common, bucket: 'RESERVED', qtyDelta: -remaining, idempotencyScope: `RSVR:${id}:${item.id}:R` });
        await postStockEvent(conn, { ...common, bucket: 'AVAILABLE', qtyDelta: remaining, idempotencyScope: `RSVR:${id}:${item.id}:A` });
        await conn.query('UPDATE stock_reservation_items SET releasedQty = quantity WHERE id = ?', [item.id]);
      }

      const status = action === 'cancel' ? 'CANCELLED' : 'RELEASED';
      await conn.query('UPDATE stock_reservations SET status = ? WHERE id = ?', [status, id]);
      return { status };
    });

    return NextResponse.json(result);
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
