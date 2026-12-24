import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { withTransaction } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';
import { postStockEvent } from '@/services/stockService';
import { stockIssueNetOut } from '@/lib/issueQuantity';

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
      conn.query<RowDataPacket[]>('SELECT * FROM stock_issues WHERE id = ? AND companyId = ?', [id, user.companyId]).then(([r]) => r)
    );
    if (!rows.length) {
      return NextResponse.json({ error: 'Stock issue not found' }, { status: 404 });
    }
    return NextResponse.json(rows[0]);
  } catch (error) {
    return errorResponse(error);
  }
}

/** Updates are stock mutations: inventory deltas go through the central engine. */
async function runPUT(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const body = await request.json();

    const updated = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM stock_issues WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const existing = rows[0];
      if (!existing) throw Object.assign(new Error('Stock issue not found'), { status: 404 });

      const now = new Date().toISOString();
      const newStatus = body.status ?? existing.status;
      const qty = Number(body.quantity ?? existing.quantity);
      // Omitting returnedQty must preserve the stored returns; defaulting to 0
      // would silently post the already-returned stock out a second time.
      const returnedQty = Number(body.returnedQty ?? existing.returnedQty ?? 0);
      const productId = body.productId ?? existing.productId;
      const warehouseId = body.warehouseId ?? existing.warehouseId;
      if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(returnedQty) || returnedQty < 0) {
        throw Object.assign(new Error('Invalid quantity'), { status: 400 });
      }
      if (returnedQty > qty) {
        throw Object.assign(new Error('Returned quantity cannot exceed issued quantity'), { status: 400 });
      }

      const [product] = await conn.query<RowDataPacket[]>('SELECT id FROM products WHERE id = ? AND companyId = ?', [productId, user.companyId]);
      const [warehouse] = await conn.query<RowDataPacket[]>('SELECT id FROM warehouses WHERE id = ? AND companyId = ?', [warehouseId, user.companyId]);
      if (!product.length || !warehouse.length) throw Object.assign(new Error('Unknown product or warehouse'), { status: 400 });

      await conn.query(
        `UPDATE stock_issues SET
           productId = ?, productName = ?, quantity = ?, unit = ?,
           warehouseId = ?, contractorId = ?, contractorName = ?,
           purpose = ?, issuedBy = ?, status = ?, notes = ?,
           issueDate = ?, returnedQty = ?, updatedAt = ?
         WHERE id = ? AND companyId = ?`,
        [
          productId,
          body.productName ?? existing.productName,
          qty,
          body.unit || existing.unit || '',
          warehouseId,
          body.contractorId ?? existing.contractorId,
          body.contractorName ?? existing.contractorName,
          body.gatePass ?? body.purpose ?? existing.purpose ?? null,
          body.issuedBy || existing.issuedBy || null,
          newStatus,
          body.notes || existing.notes || null,
          body.issueDate ?? existing.issueDate,
          returnedQty,
          now,
          id,
          user.companyId,
        ]
      );

      const oldNetOut = stockIssueNetOut(existing.status, Number(existing.quantity), Number(existing.returnedQty ?? 0));
      const newNetOut = stockIssueNetOut(newStatus, qty, returnedQty);
      const delta = newNetOut - oldNetOut;

      if (delta !== 0 && productId && warehouseId && existing.productId === productId && existing.warehouseId === warehouseId) {
        await postStockEvent(conn, {
          companyId: user.companyId,
          productId,
          warehouseId,
          bucket: 'AVAILABLE',
          qtyDelta: -delta,
          sourceType: delta > 0 ? 'MIS' : 'MRTN',
          sourceId: id,
          actorId: user.id,
          actorName: user.name,
          idempotencyScope: `MIS:${id}:ADJ:${now}:${delta}`,
        });
      } else if (delta !== 0) {
        // Product/warehouse changed with a stock delta: return to the old location first.
        await postStockEvent(conn, {
          companyId: user.companyId,
          productId: existing.productId,
          warehouseId: existing.warehouseId,
          bucket: 'AVAILABLE',
          qtyDelta: oldNetOut,
          sourceType: 'MRTN',
          sourceId: id,
          actorId: user.id,
          actorName: user.name,
          idempotencyScope: `MIS:${id}:MOVE-OUT:${now}`,
        });
        await postStockEvent(conn, {
          companyId: user.companyId,
          productId,
          warehouseId,
          bucket: 'AVAILABLE',
          qtyDelta: -newNetOut,
          sourceType: 'MIS',
          sourceId: id,
          actorId: user.id,
          actorName: user.name,
          idempotencyScope: `MIS:${id}:MOVE-IN:${now}`,
        });
      }

      const [after] = await conn.query<RowDataPacket[]>('SELECT * FROM stock_issues WHERE id = ? AND companyId = ?', [id, user.companyId]);
      return after[0];
    });

    return NextResponse.json(updated);
  } catch (error) {
    return errorResponse(error);
  }
}

/** Deleting an issue returns its outstanding stock to the warehouse via the engine. */
async function runDELETE(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);

    await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM stock_issues WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const existing = rows[0];
      if (!existing) throw Object.assign(new Error('Stock issue not found'), { status: 404 });

      const netOut = stockIssueNetOut(existing.status, Number(existing.quantity), Number(existing.returnedQty ?? 0));
      if (existing.productId && existing.warehouseId && netOut > 0) {
        await postStockEvent(conn, {
          companyId: user.companyId,
          productId: existing.productId,
          warehouseId: existing.warehouseId,
          bucket: 'AVAILABLE',
          qtyDelta: netOut,
          sourceType: 'MRTN',
          sourceId: id,
          actorId: user.id,
          actorName: user.name,
          idempotencyScope: `MIS:${id}:DELETE-RETURN`,
        });
      }

      await conn.query('DELETE FROM stock_issues WHERE id = ? AND companyId = ?', [id, user.companyId]);
    });

    return NextResponse.json({ message: 'Stock issue deleted successfully' });
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET=tenantHandler(runGET)
export const PUT=tenantHandler(runPUT)
export const DELETE=tenantHandler(runDELETE)
