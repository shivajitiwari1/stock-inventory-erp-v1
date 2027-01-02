import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString, asId } from '@/lib/validation';
import { postStockEvent } from '@/services/stockService';
import { stockIssueNetOut } from '@/lib/issueQuantity';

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

/** Actions: { action: 'release' | 'cancel' | 'fulfill', issueId? }.
 *  - release/cancel: returns remaining reserved quantity back to AVAILABLE.
 *  - fulfill: marks remaining reserved quantity as consumed by a linked stock issue
 *    (RESERVED decremented only; AVAILABLE must already have been decremented by the issue).
 */
async function runPOST(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'stock-issues', 'edit');
    const { id } = await context.params;
    const body = await request.json();
    const action = asString(body.action, 20);
    if (!['release', 'cancel', 'fulfill'].includes(action ?? '')) {
      return NextResponse.json({ error: 'Unknown action. Use release, cancel, or fulfill.' }, { status: 400 });
    }
    const issueId = asId(body.issueId);

    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM stock_reservations WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const doc = rows[0];
      if (!doc) throw Object.assign(new Error('Not found'), { status: 404 });
      if (doc.status !== 'ACTIVE') throw Object.assign(new Error('Reservation is not active'), { status: 409 });

      const [items] = await conn.query<RowDataPacket[]>(
        'SELECT id, productId, warehouseId, quantity, releasedQty FROM stock_reservation_items WHERE reservationId = ? FOR UPDATE',
        [id]
      );

      // Opportunistic expiry guard: do not fulfill an expired reservation.
      if (doc.expiresAt) {
        const exp = new Date(String(doc.expiresAt).replace(' ', 'T') + 'Z');
        if (!Number.isNaN(exp.getTime()) && exp.getTime() < Date.now() && action === 'fulfill') {
          throw Object.assign(new Error('Reservation has expired and cannot be fulfilled'), { status: 409 });
        }
      }

      if (action === 'fulfill') {
        if (!issueId) throw Object.assign(new Error('issueId is required to fulfill a reservation'), { status: 400 });
        const [issueRows] = await conn.query<RowDataPacket[]>(
          'SELECT id, productId, warehouseId, quantity, returnedQty, status FROM stock_issues WHERE id = ? AND companyId = ? LIMIT 1',
          [issueId, user.companyId]
        );
        const issue = issueRows[0];
        if (!issue) throw Object.assign(new Error('Linked stock issue not found'), { status: 400 });
        // The issue must actually have consumed what the reservation holds:
        // same product/warehouse and enough net issued quantity.
        const openItems = items.filter((it) => Number(it.quantity) - Number(it.releasedQty) > 0);
        if (!openItems.length) throw Object.assign(new Error('Reservation has nothing left to fulfill'), { status: 409 });
        if (openItems.some((it) => String(it.productId) !== String(issue.productId) || String(it.warehouseId) !== String(issue.warehouseId))) {
          throw Object.assign(new Error('Linked issue does not match the reserved product / warehouse'), { status: 400 });
        }
        const reservedQty = openItems.reduce((s, it) => s + Number(it.quantity) - Number(it.releasedQty), 0);
        const consumedQty = stockIssueNetOut(String(issue.status), Number(issue.quantity), Number(issue.returnedQty ?? 0));
        if (consumedQty + 1e-9 < reservedQty) {
          throw Object.assign(new Error(`Linked issue has not consumed the reserved quantity (issued ${consumedQty}, reserved ${reservedQty})`), { status: 409 });
        }
      }

      for (const item of items) {
        const remaining = Number(item.quantity) - Number(item.releasedQty);
        if (remaining <= 0) continue;
        const common = {
          companyId: user.companyId, productId: item.productId, warehouseId: item.warehouseId,
          sourceType: action === 'fulfill' ? 'RESERVATION_FULFILL' : 'RESERVATION_RELEASE',
          sourceId: id, sourceLineId: item.id,
          actorId: user.id, actorName: user.name,
          projectId: doc.projectId ?? null,
        } as const;

        // Release the hold. For fulfill the issue already took the physical
        // stock out of AVAILABLE, so the earmark returns to AVAILABLE too;
        // otherwise one unit would be deducted twice (hold + issue).
        await postStockEvent(conn, { ...common, bucket: 'RESERVED', qtyDelta: -remaining, idempotencyScope: `RSV${action === 'fulfill' ? 'F' : 'R'}:${id}:${item.id}:R` });
        await postStockEvent(conn, { ...common, bucket: 'AVAILABLE', qtyDelta: remaining, idempotencyScope: `RSV${action === 'fulfill' ? 'F' : 'R'}:${id}:${item.id}:A` });

        await conn.query('UPDATE stock_reservation_items SET releasedQty = quantity WHERE id = ?', [item.id]);
      }

      const status = action === 'cancel' ? 'CANCELLED' : action === 'fulfill' ? 'FULFILLED' : 'RELEASED';
      if (action === 'fulfill') {
        await conn.query('UPDATE stock_reservations SET status = ?, fulfilledByIssueId = ? WHERE id = ? AND companyId = ?', [status, issueId, id, user.companyId]);
      } else {
        await conn.query('UPDATE stock_reservations SET status = ? WHERE id = ? AND companyId = ?', [status, id, user.companyId]);
      }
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
