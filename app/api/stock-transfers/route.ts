import {tenantHandler} from '@/lib/tenantHandler';
import { applyInventory } from '@/lib/transferPosting';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';


async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const transfers = await d1Query('SELECT * FROM stock_transfers WHERE companyId = ? ORDER BY date DESC', [user.companyId]);
    return NextResponse.json(transfers);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/** Resolve productId by name if not already known (company-scoped). */
async function resolveProductId(companyId: string, productId: string, productName: string): Promise<string> {
  if (productId) return productId;
  if (!productName) return '';
  const [prod] = await d1Query<{ id: string }>('SELECT id FROM products WHERE name = ? AND companyId = ? LIMIT 1', [productName, companyId]);
  return prod?.id ?? '';
}

/**
 * Apply or reverse a completed transfer through the central stock engine.
 * Must run inside a transaction on a checked-out connection.
 */
async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    const id = `${Date.now()}${Math.random().toString(36).slice(2)}`;
    const date = new Date().toISOString();
    const status = body.status ?? 'PENDING';
    const qty = Number(body.quantity ?? 0);

    if (!Number.isFinite(qty) || qty <= 0) {
      return NextResponse.json({ error: 'quantity must be positive' }, { status: 400 });
    }
    if (!body.fromWarehouseId || !body.toWarehouseId) {
      return NextResponse.json({ error: 'fromWarehouseId and toWarehouseId are required' }, { status: 400 });
    }

    const created = await withTransaction(async (conn) => {
      const [warehouses] = await conn.query<RowDataPacket[]>(
        'SELECT id FROM warehouses WHERE id IN (?, ?) AND companyId = ?',
        [body.fromWarehouseId, body.toWarehouseId, user.companyId]
      );
      if (warehouses.length !== 2) {
        throw Object.assign(new Error('Unknown source or destination warehouse'), { status: 400 });
      }

      const productId = await resolveProductId(user.companyId, body.productId ?? '', body.productName ?? '');

      await conn.query(
        `INSERT INTO stock_transfers (id, companyId, fromWarehouseId, toWarehouseId, productName, productId, quantity, status, date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, user.companyId, body.fromWarehouseId, body.toWarehouseId, body.productName ?? null, productId, qty, status, date]
      );

      if (status === 'COMPLETED' && productId) {
        await applyInventory(conn, {
          companyId: user.companyId, actorId: user.id, actorName: user.name,
          productId, fromWhId: body.fromWarehouseId, toWhId: body.toWarehouseId,
          qty, direction: 1, ref: id,
        });
      }

      const [row] = await conn.query<RowDataPacket[]>('SELECT * FROM stock_transfers WHERE id = ?', [id]);
      return row[0];
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to create transfer' }, { status: 500 });
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
