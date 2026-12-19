import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';
import { postStockEvent } from '@/services/stockService';

interface ReceiptItem { productId?: string; quantity?: number | string; [key: string]: unknown }

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const rows = await d1Query<{ items: string } & Record<string, unknown>>(
      'SELECT * FROM supply_receipts WHERE companyId = ? ORDER BY createdAt DESC',
      [user.companyId]
    );
    const supplyReceipts = rows.map((r) => ({
      ...r,
      items: JSON.parse(r.items || '[]'),
    }));
    return NextResponse.json(supplyReceipts);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    const id = `${Date.now()}${Math.random().toString(36).slice(2)}`;
    const createdAt = new Date().toISOString();
    const items: ReceiptItem[] = Array.isArray(body.items) ? body.items : [];

    const newReceipt = await withTransaction(async (conn) => {
      const [supplier] = await conn.query<RowDataPacket[]>('SELECT id FROM suppliers WHERE id = ? AND companyId = ?', [body.supplierId, user.companyId]);
      const [warehouse] = await conn.query<RowDataPacket[]>('SELECT id FROM warehouses WHERE id = ? AND companyId = ?', [body.warehouseId, user.companyId]);
      if (!supplier.length || !warehouse.length) {
        throw Object.assign(new Error('Unknown supplier or warehouse'), { status: 400 });
      }

      await conn.query(
        `INSERT INTO supply_receipts
          (id, companyId, supplierId, supplierName, warehouseId, warehouseName, dateTime, verifiedBy, totalAmount, gatePassNumber, items, receiptFile, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id, user.companyId, body.supplierId, body.supplierName, body.warehouseId, body.warehouseName,
          body.dateTime, body.verifiedBy, Number(body.totalAmount) || 0, body.gatePassNumber || '',
          JSON.stringify(items), '', createdAt,
        ]
      );

      for (let index = 0; index < items.length; index++) {
        const item = items[index];
        const qty = Number(item.quantity);
        if (!item.productId || !(qty > 0)) continue;
        await postStockEvent(conn, {
          companyId: user.companyId,
          productId: String(item.productId),
          warehouseId: body.warehouseId,
          bucket: 'AVAILABLE',
          qtyDelta: qty,
          sourceType: 'GRN',
          sourceId: id,
          sourceLineId: String(index),
          actorId: user.id,
          actorName: user.name,
          idempotencyScope: `SR:${id}:${index}:IN`,
        });
      }

      return {
        id, supplierId: body.supplierId, supplierName: body.supplierName,
        warehouseId: body.warehouseId, warehouseName: body.warehouseName,
        dateTime: body.dateTime, verifiedBy: body.verifiedBy,
        totalAmount: Number(body.totalAmount) || 0, gatePassNumber: body.gatePassNumber || '',
        items, receiptFile: '', createdAt,
      };
    });

    return NextResponse.json(newReceipt, { status: 201 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to create supply receipt' }, { status: 500 });
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
