import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run, withTransaction } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';
import { RowDataPacket } from '@/lib/sql-types';
import { resolveProductCategory } from '@/lib/productCategory';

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
    if (body.name !== undefined && !String(body.name ?? '').trim()) return NextResponse.json({ error: 'Product name is required' }, { status: 400 });

    const existing = await d1Query<Record<string, unknown>>('SELECT * FROM products WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (existing.length === 0) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 });
    }

    const now = new Date().toISOString();
    const current = existing[0];

    const name         = body.name         ?? current.name;
    const sku          = body.sku          ?? current.sku;
    const { category, categoryId } = await resolveProductCategory(body, current, async (categoryId) => {
      const rows = await d1Query<{ id: string; name: string; status: string }>('SELECT id, name, status FROM categories WHERE id = ? AND companyId = ?', [categoryId, user.companyId]);
      return rows[0];
    });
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
       SET name = ?, sku = ?, category = ?, categoryId = ?, description = ?, unitType = ?, price = ?, image = ?, minQuantity = ?, supplierId = ?, supplierName = ?, hsnCode = ?, updatedAt = ?
       WHERE id = ? AND companyId = ?`,
      [name, sku, category, categoryId, description, unitType, price, image, minQuantity, supplierId, supplierName, hsnCode, now, id, user.companyId]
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
    await withTransaction(async conn => {
      const [existing] = await conn.query<RowDataPacket[]>('SELECT id FROM products WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      if (!existing.length) throw Object.assign(new Error('Product not found'), { status: 404 });
      const [stock] = await conn.query<RowDataPacket[]>(`SELECT id FROM inventory WHERE productId = ? AND companyId = ?
        AND (totalQuantity <> 0 OR availableQuantity <> 0 OR reservedQuantity <> 0 OR damagedQuantity <> 0 OR lostQuantity <> 0) LIMIT 1`, [id, user.companyId]);
      if (stock.length) throw Object.assign(new Error('Product has stock. It cannot be deleted.'), { status: 409 });

      // These tables reside in the already-authorized tenant namespace. The
      // static identifiers below cover source documents even where the schema
      // has no foreign key to products. Never delete any document or ledger.
      const references = [
        'stock_ledger', 'stock_movements', 'stock_issues', 'stock_transfers',
        'bin_stock', 'stock_allocations', 'dmr_entry_items', 'grn_items',
        'material_return_items', 'mreq_items', 'mrn_items', 'purchase_order_items',
        'purchase_requisition_items', 'purchase_return_items', 'quality_inspection_items',
        'quotation_items', 'rfq_items', 'stock_adjustment_items', 'stock_count_items',
        'stock_reservation_items', 'supplier_invoice_items',
      ];
      const sql = references.map(table => `SELECT productId FROM ${table} WHERE productId = ?`).join(' UNION ALL ');
      const [history] = await conn.query<RowDataPacket[]>(`SELECT 1 FROM (${sql}) AS product_references LIMIT 1`, references.map(() => id));
      if (history.length) throw Object.assign(new Error('Product is referenced by stock history or an ERP document and cannot be deleted.'), { status: 409 });
      // Only unused product and its zero-balance projections can be removed.
      await conn.query('DELETE FROM inventory WHERE productId = ? AND companyId = ?', [id, user.companyId]);
      await conn.query('DELETE FROM products WHERE id = ? AND companyId = ?', [id, user.companyId]);
    });
    return NextResponse.json({ message: 'Product deleted successfully' });
  } catch (error) {
    if (['23503', 'ER_ROW_IS_REFERENCED_2', 'ER_ROW_IS_REFERENCED'].includes(String((error as { code?: string })?.code))) {
      return NextResponse.json({ error: 'Product is referenced by an ERP document and cannot be deleted.' }, { status: 409 });
    }
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to delete product' }, { status: 500 });
  }
}

export const GET=tenantHandler(runGET)
export const PUT=tenantHandler(runPUT)
export const DELETE=tenantHandler(runDELETE)
