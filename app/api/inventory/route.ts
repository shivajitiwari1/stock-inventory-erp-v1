import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const searchParams = request.nextUrl.searchParams;
    const warehouseId = searchParams.get('warehouseId');
    const productId = searchParams.get('productId');

    const conditions: string[] = ['companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    if (warehouseId) {
      conditions.push('warehouseId = ?');
      params.push(warehouseId);
    }

    if (productId) {
      conditions.push('productId = ?');
      params.push(productId);
    }

    const sql = `SELECT * FROM inventory WHERE ${conditions.join(' AND ')}`;

    const inventory = await d1Query(sql, params);

    return NextResponse.json(inventory);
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

    const id = Date.now().toString() + Math.random().toString(36).slice(2);
    const now = new Date().toISOString();

    const {
      productId,
      warehouseId,
      totalQuantity,
      availableQuantity,
      reservedQuantity,
      damagedQuantity,
      lostQuantity,
    } = body;

    if (!productId || !warehouseId) {
      return NextResponse.json({ error: 'productId and warehouseId are required' }, { status: 400 });
    }

    // Both references must belong to the caller's company.
    const product = await d1Query('SELECT id FROM products WHERE id = ? AND companyId = ?', [productId, user.companyId]);
    const warehouse = await d1Query('SELECT id FROM warehouses WHERE id = ? AND companyId = ?', [warehouseId, user.companyId]);
    if (!product.length || !warehouse.length) {
      return NextResponse.json({ error: 'Unknown product or warehouse' }, { status: 400 });
    }

    await d1Run(
      `INSERT INTO inventory (id, companyId, productId, warehouseId, totalQuantity, availableQuantity, reservedQuantity, damagedQuantity, lostQuantity, lastUpdated)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        user.companyId,
        productId,
        warehouseId,
        totalQuantity     ?? 0,
        availableQuantity ?? 0,
        reservedQuantity  ?? 0,
        damagedQuantity   ?? 0,
        lostQuantity      ?? 0,
        now,
      ]
    );

    const rows = await d1Query('SELECT * FROM inventory WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json(rows[0], { status: 201 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to create inventory' }, { status: 500 });
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
