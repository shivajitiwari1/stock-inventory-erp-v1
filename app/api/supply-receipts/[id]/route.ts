import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { withTransaction } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';
import { postStockEvent } from '@/services/stockService';

type RouteContext = { params: Promise<{ id: string }> };
interface ReceiptItem { productId?: string; quantity?: number | string; [key: string]: unknown }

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
      conn.query<RowDataPacket[]>('SELECT * FROM supply_receipts WHERE id = ? AND companyId = ?', [id, user.companyId]).then(([r]) => r)
    );
    if (rows.length === 0) return NextResponse.json({ error: 'Receipt not found' }, { status: 404 });
    const receipt = { ...rows[0], items: JSON.parse(rows[0].items || '[]') };
    return NextResponse.json(receipt);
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
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM supply_receipts WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const existing = rows[0];
      if (!existing) throw Object.assign(new Error('Receipt not found'), { status: 404 });

      const receiptFile = body.receiptFile ?? existing.receiptFile ?? '';
      const dateTime = (body.dateTime || '').replace(/T(\d{2}:\d{2})$/, 'T$1:00') || existing.dateTime;
      const oldWarehouseId: string = existing.warehouseId;
      const oldItems: ReceiptItem[] = JSON.parse(existing.items || '[]');
      const newItems: ReceiptItem[] = Array.isArray(body.items) ? body.items : [];
      const newWarehouseId: string = body.warehouseId || oldWarehouseId;
      const now = new Date().toISOString();

      const [warehouse] = await conn.query<RowDataPacket[]>('SELECT id FROM warehouses WHERE id = ? AND companyId = ?', [newWarehouseId, user.companyId]);
      if (!warehouse.length) throw Object.assign(new Error('Unknown warehouse'), { status: 400 });

      // Reverse old contributions through the engine (atomic, no silent clamp).
      for (let index = 0; index < oldItems.length; index++) {
        const item = oldItems[index];
        const qty = Number(item.quantity);
        if (!item.productId || !(qty > 0)) continue;
        await postStockEvent(conn, {
          companyId: user.companyId, productId: String(item.productId), warehouseId: oldWarehouseId,
          bucket: 'AVAILABLE', qtyDelta: -qty,
          sourceType: 'GRN-REV', sourceId: id, sourceLineId: String(index),
          actorId: user.id, actorName: user.name,
          idempotencyScope: `SR:${id}:${index}:REV:${now}`,
        });
      }

      await conn.query(
        `UPDATE supply_receipts SET
          supplierId = ?, supplierName = ?, warehouseId = ?, warehouseName = ?,
          dateTime = ?, verifiedBy = ?, totalAmount = ?, gatePassNumber = ?,
          items = ?, receiptFile = ?
         WHERE id = ? AND companyId = ?`,
        [
          body.supplierId || existing.supplierId,
          body.supplierName || existing.supplierName,
          newWarehouseId,
          body.warehouseName || existing.warehouseName,
          dateTime,
          body.verifiedBy ?? existing.verifiedBy ?? '',
          Number(body.totalAmount) || 0,
          body.gatePassNumber ?? existing.gatePassNumber ?? '',
          JSON.stringify(newItems),
          receiptFile,
          id,
          user.companyId,
        ]
      );

      // Apply new contributions through the engine.
      for (let index = 0; index < newItems.length; index++) {
        const item = newItems[index];
        const qty = Number(item.quantity);
        if (!item.productId || !(qty > 0)) continue;
        await postStockEvent(conn, {
          companyId: user.companyId, productId: String(item.productId), warehouseId: newWarehouseId,
          bucket: 'AVAILABLE', qtyDelta: qty,
          sourceType: 'GRN', sourceId: id, sourceLineId: String(index),
          actorId: user.id, actorName: user.name,
          idempotencyScope: `SR:${id}:${index}:ADD:${now}`,
        });
      }

      const [after] = await conn.query<RowDataPacket[]>('SELECT * FROM supply_receipts WHERE id = ? AND companyId = ?', [id, user.companyId]);
      return { ...after[0], items: JSON.parse(after[0].items || '[]') };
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
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM supply_receipts WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const existing = rows[0];
      if (!existing) throw Object.assign(new Error('Receipt not found'), { status: 404 });

      const items: ReceiptItem[] = JSON.parse(existing.items || '[]');
      const now = Date.now();
      for (let index = 0; index < items.length; index++) {
        const item = items[index];
        const qty = Number(item.quantity);
        if (!item.productId || !(qty > 0)) continue;
        await postStockEvent(conn, {
          companyId: user.companyId, productId: String(item.productId), warehouseId: existing.warehouseId,
          bucket: 'AVAILABLE', qtyDelta: -qty,
          sourceType: 'GRN-REV', sourceId: id, sourceLineId: String(index),
          actorId: user.id, actorName: user.name,
          idempotencyScope: `SR:${id}:${index}:DEL:${now}`,
        });
      }

      await conn.query('DELETE FROM supply_receipts WHERE id = ? AND companyId = ?', [id, user.companyId]);
    });

    return NextResponse.json({ message: 'Receipt deleted successfully' });
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET=tenantHandler(runGET)
export const PUT=tenantHandler(runPUT)
export const DELETE=tenantHandler(runDELETE)
