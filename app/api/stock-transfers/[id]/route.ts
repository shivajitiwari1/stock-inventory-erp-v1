import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission } from '@/lib/rbac';
import { applyInventory } from '@/lib/transferPosting';

type RouteContext = { params: Promise<{ id: string }> };

function errorResponse(error: unknown) {
  const status = (error as { status?: number })?.status;
  if (status) return NextResponse.json({ error: (error as Error).message }, { status });
  return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
}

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

      const newStatus = body.status ?? existing.status;
      // Enforce the transfer workflow - a status can never be jumped to.
      if (newStatus !== existing.status) {
        const FLOW: Record<string, string[]> = {
          DRAFT: ['SUBMITTED', 'CANCELLED'],
          SUBMITTED: ['APPROVED', 'REJECTED', 'CANCELLED'],
          APPROVED: ['DISPATCHED', 'CANCELLED'],
          DISPATCHED: ['IN_TRANSIT', 'RECEIVED'],
          IN_TRANSIT: ['RECEIVED'],
          RECEIVED: ['COMPLETED'],
          PENDING: ['COMPLETED', 'CANCELLED'],
          COMPLETED: [], CANCELLED: [], REJECTED: [],
        };
        const allowed = FLOW[existing.status] ?? [];
        if (!allowed.includes(newStatus)) {
          throw Object.assign(new Error(`Cannot move transfer from ${existing.status} to ${newStatus}`), { status: 409 });
        }
        if (['APPROVED', 'REJECTED'].includes(newStatus)) requirePermission(user, 'stock-transfers', 'approve');
        if (['DISPATCHED', 'IN_TRANSIT', 'RECEIVED', 'COMPLETED'].includes(newStatus)) requirePermission(user, 'stock-transfers', 'post');
      }
      const fromWhId = body.fromWarehouseId ?? existing.fromWarehouseId;
      const toWhId = body.toWarehouseId ?? existing.toWarehouseId;
      const productName = body.productName ?? existing.productName;
      const qty = Number(body.quantity ?? existing.quantity);
      const now = new Date().toISOString();
      if (!Number.isFinite(qty) || qty <= 0) throw Object.assign(new Error('Invalid quantity'), { status: 400 });

      const [warehouses] = await conn.query<RowDataPacket[]>('SELECT id, projectId FROM warehouses WHERE id IN (?, ?) AND companyId = ?', [fromWhId, toWhId, user.companyId]);
      if (warehouses.length !== 2) throw Object.assign(new Error('Unknown source or destination warehouse'), { status: 400 });
      const projectOf = (whId: string) => warehouses.find((w) => w.id === whId)?.projectId ?? null;

      let productId = body.productId ?? existing.productId ?? '';
      if (!productId && productName) {
        const [prod] = await conn.query<RowDataPacket[]>('SELECT id FROM products WHERE name = ? AND companyId = ? LIMIT 1', [productName, user.companyId]);
        productId = prod[0]?.id ?? '';
      }

      const wasCompleted = existing.status === 'COMPLETED';
      const isCompleted = newStatus === 'COMPLETED';

      if (wasCompleted) {
        await applyInventory(conn, {
          companyId: user.companyId, actorId: user.id, actorName: user.name,
          productId: existing.productId || productId,
          fromWhId: existing.fromWarehouseId, toWhId: existing.toWarehouseId,
          qty: Number(existing.quantity), direction: -1, ref: id, nonce: `${now}-u`,
        });
      }

      await conn.query(
        `UPDATE stock_transfers SET fromWarehouseId = ?, toWarehouseId = ?, fromProjectId = ?, toProjectId = ?, productName = ?, productId = ?, quantity = ?, status = ? WHERE id = ? AND companyId = ?`,
        [fromWhId, toWhId, projectOf(fromWhId), projectOf(toWhId), productName, productId, qty, newStatus, id, user.companyId]
      );
      if (newStatus === 'APPROVED') await conn.query('UPDATE stock_transfers SET approvedBy = ? WHERE id = ?', [user.id, id]);
      if (newStatus === 'DISPATCHED' || newStatus === 'IN_TRANSIT') await conn.query('UPDATE stock_transfers SET dispatchedAt = NOW() WHERE id = ?', [id]);
      if (newStatus === 'RECEIVED' || newStatus === 'COMPLETED') await conn.query('UPDATE stock_transfers SET receivedQty = quantity, receivedAt = NOW() WHERE id = ?', [id]);

      if (isCompleted && productId) {
        await applyInventory(conn, {
          companyId: user.companyId, actorId: user.id, actorName: user.name,
          productId, fromWhId, toWhId, qty, direction: 1, ref: id, nonce: `${now}-a`,
        });
      }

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

      if (existing.status === 'COMPLETED' && existing.productId) {
        await applyInventory(conn, {
          companyId: user.companyId, actorId: user.id, actorName: user.name,
          productId: existing.productId,
          fromWhId: existing.fromWarehouseId, toWhId: existing.toWarehouseId,
          qty: Number(existing.quantity), direction: -1, ref: id, nonce: `${Date.now()}-d`,
        });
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
