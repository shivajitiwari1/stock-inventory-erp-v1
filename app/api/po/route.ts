import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId, asDateString, asPositiveNumber, asNonNegativeNumber } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'po', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions: string[] = ['p.companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    const status = asString(sp.get('status'), 20);
    if (status) { conditions.push('p.status = ?'); params.push(status); }
    const search = asString(sp.get('search'), 100);
    if (search) {
      conditions.push('(p.docNo LIKE ? OR p.supplierName LIKE ? OR p.projectSite LIKE ?)');
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const [{ total }] = await d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM purchase_orders p ${where}`, params);
    const rows = await d1Query(
      `SELECT p.*, (SELECT COUNT(*) FROM purchase_order_items i WHERE i.poId = p.id) AS itemCount,
              (SELECT COALESCE(SUM(i.orderedQty),0) FROM purchase_order_items i WHERE i.poId = p.id) AS orderedTotal,
              (SELECT COALESCE(SUM(i.receivedQty),0) FROM purchase_order_items i WHERE i.poId = p.id) AS receivedTotal
       FROM purchase_orders p ${where} ORDER BY p.createdAt DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );
    return NextResponse.json({ rows, total, page, pageSize });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Create a draft purchase order with line items. */
async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'po', 'add');

    const body = await request.json();
    const supplierId = asId(body.supplierId);
    if (!supplierId) return NextResponse.json({ error: 'supplierId is required' }, { status: 400 });

    const quotationId = asId(body.quotationId);
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    if ((!rawItems.length || rawItems.length > 100) && !quotationId) {
      return NextResponse.json({ error: 'Provide 1-100 line items (or select a quotation to prefill)' }, { status: 400 });
    }

    const items: Array<{ productId: string; orderedQty: number; rate: number; taxPercent: number; hsn: string | null }> = [];
    for (const raw of rawItems) {
      const r = raw as Record<string, unknown>;
      const productId = asId(r.productId);
      const orderedQty = asPositiveNumber(r.orderedQty);
      const rate = asNonNegativeNumber(r.rate);
      const taxPercent = asNonNegativeNumber(r.taxPercent) ?? 0;
      if (!productId || !orderedQty || rate === null) {
        return NextResponse.json({ error: 'Each item needs productId, positive orderedQty and non-negative rate' }, { status: 400 });
      }
      items.push({ productId, orderedQty, rate, taxPercent, hsn: asString(r.hsn, 20) });
    }

    const result = await withTransaction(async (conn) => {
      let resolvedSupplierId = supplierId;
      let resolvedSupplierName: string | null = null;
      let resolvedItems = items;
      if (quotationId) {
        const [qRows] = await conn.query<RowDataPacket[]>(
          `SELECT id, supplierId, supplierName, status FROM supplier_quotations WHERE id = ? AND companyId = ?`,
          [quotationId, user.companyId]
        );
        const q = qRows[0];
        if (!q) throw Object.assign(new Error('Unknown quotation'), { status: 400 });
        if (!['SELECTED', 'SUBMITTED', 'APPROVED'].includes(String(q.status))) {
          throw Object.assign(new Error(`Quotation is not selectable (status ${q.status})`), { status: 409 });
        }
        if (q.supplierId) resolvedSupplierId = String(q.supplierId);
        resolvedSupplierName = q.supplierName ? String(q.supplierName) : null;
        if (items.length === 0) {
          const [qItems] = await conn.query<RowDataPacket[]>(
            `SELECT productId, quantity, rate, taxPercent FROM quotation_items WHERE quotationId = ?`,
            [quotationId]
          );
          if (!qItems.length) throw Object.assign(new Error('Selected quotation has no lines'), { status: 400 });
          resolvedItems = qItems.map((qi) => ({
            productId: String(qi.productId),
            orderedQty: Number(qi.quantity),
            rate: Number(qi.rate),
            taxPercent: qi.taxPercent == null ? 0 : Number(qi.taxPercent),
            hsn: null,
          }));
        }
      }
      const [supplier] = await conn.query<RowDataPacket[]>('SELECT id, name FROM suppliers WHERE id = ? AND companyId = ?', [resolvedSupplierId, user.companyId]);
      if (!supplier[0]) throw Object.assign(new Error('Unknown supplier'), { status: 400 });

      const poId = newId('po');
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'PO', fiscalYear: fiscalYearFor(), prefix: 'PO-',
      });

      await conn.query(
        `INSERT INTO purchase_orders
           (id, companyId, docNo, supplierId, supplierName, warehouseId, projectSite, department,
            orderDate, expectedDate, paymentTerms, deliveryTerms, status, createdBy, remarks)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?)`,
        [poId, user.companyId, docNo, resolvedSupplierId, resolvedSupplierName || supplier[0].name,
         asId(body.warehouseId), asString(body.projectSite, 100), asString(body.department, 100),
         asDateString(body.orderDate), asDateString(body.expectedDate),
         asString(body.paymentTerms, 255), asString(body.deliveryTerms, 255),
         user.id, asString(body.remarks, 1000)]
      );

      for (const item of resolvedItems) {
        const [productRows] = await conn.query<RowDataPacket[]>('SELECT id, name, unitType FROM products WHERE id = ?', [item.productId]);
        if (!productRows[0]) throw Object.assign(new Error(`Unknown product: ${item.productId}`), { status: 400 });
        await conn.query(
          `INSERT INTO purchase_order_items (id, poId, productId, productName, hsn, unit, orderedQty, rate, taxPercent)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId('poi'), poId, item.productId, productRows[0].name, item.hsn,
           productRows[0].unitType ?? 'PCS', item.orderedQty, item.rate, item.taxPercent]
        );
      }

      return { id: poId, docNo };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
