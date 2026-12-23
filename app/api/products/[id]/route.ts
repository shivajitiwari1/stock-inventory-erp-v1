import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';

type RouteContext = { params: Promise<{ id: string }> };

async function runGET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const rows = await d1Query('SELECT * FROM products WHERE id = ? AND companyId = ?', [id, user.companyId]);

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    return NextResponse.json(rows[0]);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

async function runPUT(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const body = await request.json();

    const existing = await d1Query<Record<string, unknown>>('SELECT * FROM products WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (existing.length === 0) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const now = new Date().toISOString();
    const current = existing[0];

    const name         = body.name         ?? current.name;
    const sku          = body.sku          ?? current.sku;
    const category     = body.category     ?? current.category;
    const description  = body.description  ?? current.description;
    const unitType     = body.unitType     ?? current.unitType;
    const price        = body.price        ?? current.price;
    const image        = body.image        ?? current.image;
    const minQuantity  = body.minQuantity  ?? current.minQuantity;
    const supplierId   = body.supplierId   ?? current.supplierId   ?? '';
    const supplierName = body.supplierName ?? current.supplierName ?? '';
    const hsnCode      = body.hsnCode      ?? current.hsnCode;

    await d1Run(
      `UPDATE products
       SET name = ?, sku = ?, category = ?, description = ?, unitType = ?, price = ?, image = ?, minQuantity = ?, supplierId = ?, supplierName = ?, hsnCode = ?, updatedAt = ?
       WHERE id = ? AND companyId = ?`,
      [name, sku, category, description, unitType, price, image, minQuantity, supplierId, supplierName, hsnCode, now, id, user.companyId]
    );

    const updated = await d1Query('SELECT * FROM products WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json(updated[0]);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to update product' }, { status: 500 });
  }
}

async function runDELETE(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const existing = await d1Query('SELECT id FROM products WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (existing.length === 0) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    // Delete related records without CASCADE first
    await d1Run('DELETE FROM stock_issues WHERE productId = ?', [id]);
    await d1Run('DELETE FROM stock_movements WHERE productId = ?', [id]);
    await d1Run('DELETE FROM inventory WHERE productId = ?', [id]);
    try {
      await d1Run('DELETE FROM products WHERE id = ? AND companyId = ?', [id, user.companyId]);
    } catch (err) {
      if ((err as { code?: string })?.code === 'ER_ROW_IS_REFERENCED_2' || (err as { code?: string })?.code === 'ER_ROW_IS_REFERENCED') {
        return NextResponse.json(
          { error: 'Product has stock/ledger history and cannot be deleted (archive it instead)' },
          { status: 409 }
        );
      }
      throw err;
    }

    return NextResponse.json({ message: 'Product deleted successfully' });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to delete product' }, { status: 500 });
  }
}

export const GET=tenantHandler(runGET)
export const PUT=tenantHandler(runPUT)
export const DELETE=tenantHandler(runDELETE)
