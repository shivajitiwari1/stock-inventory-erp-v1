import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission } from '@/lib/rbac';
import {
  applyInventory,
  postTransferDispatch,
  postTransferReceipt,
  postedTransferState,
  reverseTransferPosting,
} from '@/lib/transferPosting';

type RouteContext = { params: Promise<{ id: string }> };

function errorResponse(error: unknown) {
  const status = (error as { status?: number })?.status;
  if (status) return NextResponse.json({ error: (error as Error).message }, { status });
  return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
}

const FLOW: Record<string, string[]> = {
  DRAFT: ['SUBMITTED', 'CANCELLED'],
  SUBMITTED: ['APPROVED', 'REJECTED', 'CANCELLED'],
  APPROVED: ['DISPATCHED', 'CANCELLED'],
  DISPATCHED: ['IN_TRANSIT', 'RECEIVED', 'PARTIALLY_RECEIVED'],
  IN_TRANSIT: ['RECEIVED', 'PARTIALLY_RECEIVED'],
  PARTIALLY_RECEIVED: ['RECEIVED', 'PARTIALLY_RECEIVED'],
  RECEIVED: ['COMPLETED'],
  PENDING: ['COMPLETED', 'CANCELLED'],
  REVERSED: [],
  COMPLETED: [],
  CANCELLED: [],
  REJECTED: [],
};

const LOCKED_STATUSES = new Set(['APPROVED', 'DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'COMPLETED', 'REVERSED']);
const RECEIVING_STATUSES = new Set(['DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED']);
const REVERSIBLE_STATUSES = new Set(['DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'COMPLETED']);

async function runGET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const rows = await withTransaction((conn) =>
      conn.query<RowDataPacket[]>('SELECT * FROM stock_transfers WHERE id = ? AND companyId = ?', [id, user.companyId]).then(([r]) => r)
    );
    if (!rows.length) return NextResponse.json({ error: 'Transfer not found' }, { status: 404 });
    return NextResponse.json(rows[0]);
  } catch (error) {
    return errorResponse(error);
  }
}

async function runPUT(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const body = await request.json();

    const updated = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM stock_transfers WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const existing = rows[0];
      if (!existing) throw Object.assign(new Error('Transfer not found'), { status: 404 });

      const now = new Date().toISOString();
      const binId = typeof body.binId === 'string' ? body.binId : (existing.binId ?? null);
      const toBinId = typeof body.toBinId === 'string' ? body.toBinId : (existing.toBinId ?? null);

      // ---- Explicit reversal -------------------------------------------------
      if (body.action === 'reverse') {
        requirePermission(user, 'stock-transfers', 'post');
        if (!REVERSIBLE_STATUSES.has(existing.status)) {
          throw Object.assign(new Error(`Transfer in status ${existing.status} cannot be reversed`), { status: 409 });
        }
        await reverseTransferPosting(conn, {
          companyId: user.companyId,
          actorId: user.id,
          actorName: user.name,
          productId: existing.productId || '',
          fromWhId: existing.fromWarehouseId,
          toWhId: existing.toWarehouseId,
          qty: Number(existing.quantity),
          ref: id,
          reverseSeq: `${now}-r`,
          binId, toBinId,
        });
        await conn.query(
          `UPDATE stock_transfers
           SET status = 'REVERSED', reversedAt = NOW(), reversedBy = ?, reversalReason = ?,
               receivedQty = 0, receivedAt = NULL
           WHERE id = ? AND companyId = ?`,
          [user.id, typeof body.reason === 'string' ? body.reason.slice(0, 500) : null, id, user.companyId]
        );
        const [after] = await conn.query<RowDataPacket[]>('SELECT * FROM stock_transfers WHERE id = ? AND companyId = ?', [id, user.companyId]);
        return after[0];
      }

      const newStatus = String(body.status ?? existing.status);
      if (newStatus !== existing.status) {
        const allowed = FLOW[existing.status] ?? [];
        if (!allowed.includes(newStatus)) {
          throw Object.assign(new Error(`Cannot move transfer from ${existing.status} to ${newStatus}`), { status: 409 });
        }
        if (['APPROVED', 'REJECTED'].includes(newStatus)) requirePermission(user, 'stock-transfers', 'approve');
        if (newStatus === 'APPROVED' && String(existing.requestedBy ?? '') === user.id) {
          throw Object.assign(new Error('Self-approval is not allowed'), { status: 403 });
        }
        if (['DISPATCHED', 'IN_TRANSIT', 'RECEIVED', 'PARTIALLY_RECEIVED', 'COMPLETED'].includes(newStatus)) {
          requirePermission(user, 'stock-transfers', 'post');
        }
      }

      const fromWhId = String(body.fromWarehouseId ?? existing.fromWarehouseId);
      const toWhId = String(body.toWarehouseId ?? existing.toWarehouseId);
      const productName = body.productName ?? existing.productName;
      const qty = Number(body.quantity ?? existing.quantity);
      if (!Number.isInteger(qty) || qty <= 0 || qty > 2147483647) throw Object.assign(new Error('Transfer quantity must be a positive whole number.'), { status: 400 });

      // Physical attributes are locked once the transfer is approved: the
      // stock ledger entries already posted depend on them.
      const changedPhysical = fromWhId !== existing.fromWarehouseId || toWhId !== existing.toWarehouseId
        || qty !== Number(existing.quantity)
        || productName !== existing.productName
        || (body.productId && existing.productId && body.productId !== existing.productId);
      if (changedPhysical && LOCKED_STATUSES.has(existing.status)) {
        throw Object.assign(new Error('Warehouses, product and quantity cannot be changed after approval'), { status: 409 });
      }
      if (fromWhId === toWhId) throw Object.assign(new Error('Source and destination warehouse must differ'), { status: 400 });

      const [warehouses] = await conn.query<RowDataPacket[]>('SELECT id, projectId FROM warehouses WHERE id IN (?, ?) AND companyId = ?', [fromWhId, toWhId, user.companyId]);
      if (warehouses.length !== 2) throw Object.assign(new Error('Unknown source or destination warehouse'), { status: 400 });
      const projectOf = (whId: string) => warehouses.find((w) => w.id === whId)?.projectId ?? null;

      // A new product name needs its own id, or stock would move for the old product.
      const renamed = productName !== existing.productName;
      let productId = body.productId || (renamed ? '' : existing.productId) || '';
      if (!productId && productName) {
        const [prod] = await conn.query<RowDataPacket[]>('SELECT id FROM products WHERE name = ? AND companyId = ? LIMIT 1', [productName, user.companyId]);
        productId = prod[0]?.id ?? '';
        if (renamed && !productId) throw Object.assign(new Error('Unknown product'), { status: 400 });
      }

      const state = await postedTransferState(conn, user.companyId, id);
      let nextReceivedQty = Number(existing.receivedQty ?? 0);
      let statusToWrite = newStatus;

      // ---- Dispatch: stock leaves the source warehouse ----------------------
      if (newStatus === 'DISPATCHED' || (newStatus === 'IN_TRANSIT' && existing.status === 'DISPATCHED' && state.outPosted === 0)) {
        if (!productId) throw Object.assign(new Error('Transfer product not found - cannot post stock'), { status: 400 });
        if (state.outPosted === 0) {
          await postTransferDispatch(conn, {
            companyId: user.companyId, actorId: user.id, actorName: user.name,
            productId, fromWhId, toWhId, qty, ref: id, binId,
          });
        }
      }

      // ---- Receipt: full or partial ----------------------------------------
      if (newStatus === 'RECEIVED' || newStatus === 'PARTIALLY_RECEIVED') {
        if (!RECEIVING_STATUSES.has(existing.status)) {
          throw Object.assign(new Error('Transfer has not been dispatched'), { status: 409 });
        }
        if (!productId) throw Object.assign(new Error('Transfer product not found - cannot post stock'), { status: 400 });
        const remaining = qty - nextReceivedQty;
        if (remaining <= 0) throw Object.assign(new Error('Transfer is already fully received'), { status: 409 });
        const requested = body.receiveQty === undefined || body.receiveQty === null || body.receiveQty === ''
          ? remaining
          : Number(body.receiveQty);
        if (!Number.isInteger(requested) || requested <= 0) {
          throw Object.assign(new Error('Received quantity must be a positive whole number.'), { status: 400 });
        }
        if (requested > remaining) {
          throw Object.assign(new Error(`Cannot receive more than the remaining ${remaining}`), { status: 400 });
        }
        if (existing.status === 'DISPATCHED' && state.outPosted === 0) {
          // Ensure the dispatch leg is posted (legacy dispatched rows).
          await postTransferDispatch(conn, {
            companyId: user.companyId, actorId: user.id, actorName: user.name,
            productId, fromWhId, toWhId, qty, ref: id, binId,
          });
        }
        const [cntRows] = await conn.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS n FROM stock_ledger WHERE companyId = ? AND sourceId = ? AND sourceType = 'STN-IN'`,
          [user.companyId, id]
        );
        const receiptSeq = Number(cntRows[0]?.n ?? 0) + 1;
        await postTransferReceipt(conn, {
          companyId: user.companyId, actorId: user.id, actorName: user.name,
          productId, fromWhId, toWhId, qty: requested, ref: id, receiptSeq, toBinId,
        });
        nextReceivedQty += requested;
        statusToWrite = nextReceivedQty >= qty ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
      }

      // ---- Completion --------------------------------------------------------
      const postingToComplete = newStatus === 'COMPLETED' && existing.status !== 'COMPLETED';
      if (postingToComplete) {
        if (existing.status === 'RECEIVED') {
          // New flow: stock already moved at dispatch and receipt.
          if (state.outPosted === 0) {
            await applyInventory(conn, {
              companyId: user.companyId, actorId: user.id, actorName: user.name,
              productId: existing.productId || productId,
              fromWhId: existing.fromWarehouseId, toWhId: existing.toWarehouseId,
              qty: Number(existing.quantity), direction: 1, ref: id, nonce: `${now}-a`,
            });
          }
        } else {
          // Direct completion from PENDING/APPROVED (legacy path): move both legs.
          if (state.outPosted === 0) {
            await applyInventory(conn, {
              companyId: user.companyId, actorId: user.id, actorName: user.name,
              productId: existing.productId || productId,
              fromWhId, toWhId, qty, direction: 1, ref: id, nonce: `${now}-a`,
              binId, toBinId,
            });
          }
          nextReceivedQty = qty;
        }
      }

      await conn.query(
        `UPDATE stock_transfers SET fromWarehouseId = ?, toWarehouseId = ?, fromProjectId = ?, toProjectId = ?, productName = ?, productId = ?, quantity = ?, status = ?, receivedQty = ? WHERE id = ? AND companyId = ?`,
        [fromWhId, toWhId, projectOf(fromWhId), projectOf(toWhId), productName, productId, qty, statusToWrite, nextReceivedQty, id, user.companyId]
      );
      if (!LOCKED_STATUSES.has(existing.status) && newStatus === existing.status) {
        await conn.query('UPDATE stock_transfers SET expectedReceiptDate = ?, reason = ?, remarks = ? WHERE id = ?',
          [(body.expectedReceiptDate ?? existing.expectedReceiptDate) || null, body.reason ?? existing.reason, body.remarks ?? existing.remarks, id]);
      }
      if (statusToWrite === 'APPROVED') await conn.query('UPDATE stock_transfers SET approvedBy = ? WHERE id = ?', [user.id, id]);
      if (statusToWrite === 'DISPATCHED') await conn.query('UPDATE stock_transfers SET dispatchedAt = NOW(), dispatchedBy = ? WHERE id = ?', [user.id, id]);
      if (statusToWrite === 'IN_TRANSIT') await conn.query('UPDATE stock_transfers SET dispatchedAt = COALESCE(dispatchedAt, NOW()), dispatchedBy = COALESCE(dispatchedBy, ?) WHERE id = ?', [user.id, id]);
      if (statusToWrite === 'PARTIALLY_RECEIVED') await conn.query('UPDATE stock_transfers SET receivedAt = NOW(), receivedBy = ? WHERE id = ?', [user.id, id]);
      if (statusToWrite === 'RECEIVED') await conn.query('UPDATE stock_transfers SET receivedAt = NOW(), receivedBy = ? WHERE id = ?', [user.id, id]);
      if (statusToWrite === 'COMPLETED') await conn.query('UPDATE stock_transfers SET receivedAt = COALESCE(receivedAt, NOW()), receivedBy = COALESCE(receivedBy, ?) WHERE id = ?', [user.id, id]);

      const [after] = await conn.query<RowDataPacket[]>('SELECT * FROM stock_transfers WHERE id = ? AND companyId = ?', [id, user.companyId]);
      return after[0];
    });

    return NextResponse.json(updated);
  } catch (error) {
    return errorResponse(error);
  }
}

async function runDELETE(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);

    await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM stock_transfers WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const existing = rows[0];
      if (!existing) throw Object.assign(new Error('Transfer not found'), { status: 404 });

      // Once stock has moved the document is history: Reverse returns the stock and keeps the record.
      const state = await postedTransferState(conn, user.companyId, id);
      if (!['DRAFT', 'SUBMITTED', 'REJECTED', 'APPROVED', 'CANCELLED'].includes(String(existing.status)) || state.outPosted > 0 || state.inPosted > 0) {
        throw Object.assign(new Error('This transfer has moved stock and cannot be deleted. Use Reverse instead.'), { status: 409 });
      }

      await conn.query('DELETE FROM stock_transfers WHERE id = ? AND companyId = ?', [id, user.companyId]);
    });

    return NextResponse.json({ message: 'Transfer deleted successfully' });
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET=tenantHandler(runGET)
export const PUT=tenantHandler(runPUT)
export const DELETE=tenantHandler(runDELETE)
