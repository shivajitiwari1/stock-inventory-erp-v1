import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { withTransaction } from '@/lib/d1';
import { getAuthUser, handleApiError } from '@/lib/rbac';
import { postStockEvent } from '@/services/stockService';
import { resolveProductCategory } from '@/lib/productCategory';

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const searchParams = request.nextUrl.searchParams;
    const category = searchParams.get('category');
    const search = searchParams.get('search');

    const conditions: string[] = ['companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    if (category) {
      conditions.push('category = ?');
      params.push(category);
    }

    if (search) {
      conditions.push('(name LIKE ? OR description LIKE ?)');
      const pattern = `%${search}%`;
      params.push(pattern, pattern);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const sql = `SELECT * FROM products ${where} ORDER BY createdAt DESC`;

    const products = await d1QuerySafe(sql, params);

    return NextResponse.json(products);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// Small indirection keeps the query typed while preserving the old shape.
async function d1QuerySafe(sql: string, params: (string | number)[]): Promise<Record<string, unknown>[]> {
  const { d1Query } = await import('@/lib/d1');
  return d1Query<Record<string, unknown>>(sql, params);
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    if (!String(body.name ?? '').trim()) return NextResponse.json({ error: 'Product name is required' }, { status: 400 });

    const id = Date.now().toString() + Math.random().toString(36).slice(2);
    const now = new Date().toISOString();

    const {
      name,
      description,
      unitType,
      price,
      image,
      minQuantity,
      warehouseId,
      supplierId,
      supplierName,
    } = body;

    // Auto-generate a unique SKU since we no longer collect it from the user
    const sku = 'SKU-' + id.slice(-8).toUpperCase();

    const openingQuantity = Number(body.openingQuantity ?? 0);
    if (!Number.isFinite(openingQuantity) || openingQuantity < 0) {
      return NextResponse.json({ error: 'openingQuantity must be a non-negative number' }, { status: 400 });
    }
    if (openingQuantity > 0 && !warehouseId) {
      return NextResponse.json({ error: 'Select a warehouse for the opening quantity' }, { status: 400 });
    }

    const newProduct = await withTransaction(async (conn) => {
      const { category, categoryId } = await resolveProductCategory(body, {}, async (categoryId) => {
        const [rows] = await conn.query<RowDataPacket[]>('SELECT id, name, status FROM categories WHERE id = ? AND companyId = ?', [categoryId, user.companyId]);
        return rows[0] as { id: string; name: string; status: string } | undefined;
      });
      await conn.query(
        `INSERT INTO products (id, companyId, name, sku, category, categoryId, description, unitType, price, image, minQuantity, supplierId, supplierName, createdAt, updatedAt, hsnCode)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, user.companyId, name, sku, category ?? '', categoryId ?? null, description ?? null, unitType ?? null, price ?? null, image ?? null, minQuantity ?? null, supplierId ?? '', supplierName ?? '', now, now, body.hsnCode ?? null]
      );

      // Create inventory records: for selected warehouse only, or all active warehouses
      let warehouseIds: string[];
      if (warehouseId) {
        const [wh] = await conn.query<RowDataPacket[]>('SELECT id FROM warehouses WHERE id = ? AND companyId = ?', [warehouseId, user.companyId]);
        if (!wh.length) throw Object.assign(new Error('Unknown warehouse'), { status: 400 });
        warehouseIds = [warehouseId];
      } else {
        const [whs] = await conn.query<RowDataPacket[]>('SELECT id FROM warehouses WHERE status = ? AND companyId = ?', ['ACTIVE', user.companyId]);
        warehouseIds = whs.map((w) => w.id);
      }

      for (const whId of warehouseIds) {
        const invId = Date.now().toString() + Math.random().toString(36).slice(2);
        await conn.query(
          `INSERT INTO inventory (id, companyId, productId, warehouseId, totalQuantity, availableQuantity, reservedQuantity, damagedQuantity, lostQuantity, lastUpdated)
           VALUES (?, ?, ?, ?, 0, 0, 0, 0, 0, ?)
           ON CONFLICT DO NOTHING`,
          [invId, user.companyId, id, whId, now]
        );

        // Opening stock goes through the central engine (ledger-backed, auditable).
        if (openingQuantity > 0 && whId === warehouseId) {
          await postStockEvent(conn, {
            companyId: user.companyId,
            productId: id,
            warehouseId: whId,
            bucket: 'AVAILABLE',
            qtyDelta: openingQuantity,
            sourceType: 'OPENING',
            sourceId: id,
            sourceLineId: whId,
            actorId: user.id,
            actorName: user.name,
            idempotencyScope: `OPENING:${id}:${whId}`,
          });
        }
      }

      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM products WHERE id = ? AND companyId = ?', [id, user.companyId]);
      return rows[0];
    });

    return NextResponse.json(newProduct, { status: 201 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return handleApiError(error);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
