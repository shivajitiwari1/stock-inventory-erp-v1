import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';
import { postStockEvent, newId } from '@/services/stockService';

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const searchParams = request.nextUrl.searchParams;
    const type = searchParams.get('type');
    const productId = searchParams.get('productId');
    const rawLimit = parseInt(searchParams.get('limit') || '50', 10);
    const limit = Math.min(500, Math.max(1, Number.isFinite(rawLimit) ? rawLimit : 50));

    const conditions: string[] = ['companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    if (type) {
      conditions.push('type = ?');
      params.push(type);
    }

    if (productId) {
      conditions.push('productId = ?');
      params.push(productId);
    }

    params.push(limit);
    const rows = await d1Query(
      `SELECT * FROM stock_movements WHERE ${conditions.join(' AND ')} ORDER BY createdAt DESC LIMIT ?`,
      params
    );
    return NextResponse.json(rows);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

const ALLOWED_TYPES = new Set(['STOCK_IN', 'STOCK_OUT', 'ADJUSTMENT']);

/**
 * Manual movements are stock mutations: they go through the central engine
 * (atomic, ledger-backed, negative stock prevented) - never a raw insert.
 */
async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const body = await request.json();

    const productId = typeof body.productId === 'string' ? body.productId : '';
    const warehouseId = typeof body.warehouseId === 'string' ? body.warehouseId : '';
    const type = typeof body.type === 'string' ? body.type : '';
    const quantity = Number(body.quantity);

    if (!ALLOWED_TYPES.has(type)) {
      return NextResponse.json({ error: `type must be one of ${[...ALLOWED_TYPES].join(', ')}` }, { status: 400 });
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return NextResponse.json({ error: 'quantity must be positive' }, { status: 400 });
    }

    const result = await withTransaction(async (conn) => {
      const [product] = await conn.query<RowDataPacket[]>('SELECT id FROM products WHERE id = ? AND companyId = ?', [productId, user.companyId]);
      const [warehouse] = await conn.query<RowDataPacket[]>('SELECT id FROM warehouses WHERE id = ? AND companyId = ?', [warehouseId, user.companyId]);
      if (!product.length || !warehouse.length) {
        throw Object.assign(new Error('Unknown product or warehouse'), { status: 400 });
      }

      const delta = type === 'STOCK_OUT' ? -quantity : quantity;
      const movementId = newId('mv');
      const posting = await postStockEvent(conn, {
        companyId: user.companyId,
        productId,
        warehouseId,
        bucket: 'AVAILABLE',
        qtyDelta: delta,
        sourceType: type,
        sourceId: movementId,
        actorId: user.id,
        actorName: user.name,
        idempotencyScope: `MANUAL:${movementId}`,
      });
      return { id: movementId, ledgerId: posting.ledgerId, productId, warehouseId, type, quantity };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to create stock movement' }, { status: 500 });
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
