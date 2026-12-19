import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { withTransaction } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';
import { postStockEvent } from '@/services/stockService';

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
      conn.query<RowDataPacket[]>('SELECT * FROM inventory WHERE id = ? AND companyId = ?', [id, user.companyId])
        .then(([r]) => r)
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: 'Inventory item not found' }, { status: 404 });
    }
    return NextResponse.json(rows[0]);
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * Quantities are stock mutations: changes are routed through the central
 * stock transaction engine (never direct UPDATE of balances).
 */
async function runPUT(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const body = await request.json();

    if (body.reservedQuantity !== undefined || body.damagedQuantity !== undefined || body.lostQuantity !== undefined || body.totalQuantity !== undefined) {
      return NextResponse.json(
        { error: 'Reserved/damaged/lost/total quantities cannot be edited here - use dedicated stock transactions' },
        { status: 400 }
      );
    }

    const updated = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM inventory WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const current = rows[0];
      if (!current) throw Object.assign(new Error('Inventory item not found'), { status: 404 });

      const targetAvailable = body.availableQuantity !== undefined ? Number(body.availableQuantity) : Number(current.availableQuantity);
      if (!Number.isFinite(targetAvailable) || targetAvailable < 0) {
        throw Object.assign(new Error('availableQuantity must be a non-negative number'), { status: 400 });
      }
      const delta = targetAvailable - Number(current.availableQuantity);
      if (delta !== 0) {
        await postStockEvent(conn, {
          companyId: user.companyId,
          productId: current.productId,
          warehouseId: current.warehouseId,
          bucket: 'AVAILABLE',
          qtyDelta: delta,
          sourceType: 'ADJUSTMENT',
          sourceId: `inv-edit-${id}`,
          actorId: user.id,
          actorName: user.name,
          idempotencyScope: `ADJ:${id}:${Date.now()}:${delta}`,
        });
      }

      const [after] = await conn.query<RowDataPacket[]>('SELECT * FROM inventory WHERE id = ? AND companyId = ?', [id, user.companyId]);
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
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM inventory WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const current = rows[0];
      if (!current) throw Object.assign(new Error('Inventory item not found'), { status: 404 });
      const total = ['availableQuantity', 'reservedQuantity', 'damagedQuantity', 'lostQuantity']
        .reduce((sum, key) => sum + Number(current[key] ?? 0), 0);
      if (total !== 0) {
        throw Object.assign(new Error('Cannot delete inventory with stock - post an adjustment first'), { status: 409 });
      }
      await conn.query('DELETE FROM inventory WHERE id = ? AND companyId = ?', [id, user.companyId]);
    });

    return NextResponse.json({ message: 'Inventory item deleted successfully' });
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET=tenantHandler(runGET)
export const PUT=tenantHandler(runPUT)
export const DELETE=tenantHandler(runDELETE)
