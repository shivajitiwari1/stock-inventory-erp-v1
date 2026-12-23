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
    const [[{ total }], rows] = await Promise.all([
      d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM purchase_orders p ${where}`, params),
      d1Query(
      `SELECT p.*, (SELECT COUNT(*) FROM purchase_order_items i WHERE i.poId = p.id) AS itemCount,
              (SELECT COALESCE(SUM(i.orderedQty),0) FROM purchase_order_items i WHERE i.poId = p.id) AS orderedTotal,
              (SELECT COALESCE(SUM(i.receivedQty),0) FROM purchase_order_items i WHERE i.poId = p.id) AS receivedTotal
       FROM purchase_orders p ${where} ORDER BY p.createdAt DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    ),
    ]);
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

    type PoItem = { productId: string; orderedQty: number; rate: number; taxPercent: number; hsn: string | null; quotationItemId: string | null };
    const items: PoItem[] = [];
    for (const raw of rawItems) {
      const r = raw as Record<string, unknown>;
      const productId = asId(r.productId);
      const orderedQty = asPositiveNumber(r.orderedQty);
      const rate = asNonNegativeNumber(r.rate);
      const taxPercent = asNonNegativeNumber(r.taxPercent) ?? 0;
      if (!productId || !orderedQty || rate === null) {
        return NextResponse.json({ error: 'Each item needs productId, positive orderedQty and non-negative rate' }, { status: 400 });
      }
      items.push({ productId, orderedQty, rate, taxPercent, hsn: asString(r.hsn, 20), quotationItemId: asId(r.quotationItemId) });
    }

    const result = await withTransaction(async (conn) => {
      let resolvedSupplierId = supplierId;
      let resolvedSupplierName: string | null = null;
      let resolvedRfqId: string | null = null;
      let resolvedItems = items;
      if (quotationId) {
        const [qRows] = await conn.query<RowDataPacket[]>(
          `SELECT id, supplierId, supplierName, status, rfqId FROM supplier_quotations WHERE id = ? AND companyId = ?`,
          [quotationId, user.companyId]
        );
        const q = qRows[0];
        if (!q) throw Object.assign(new Error('Unknown quotation'), { status: 400 });
        if (!['SELECTED', 'SUBMITTED', 'APPROVED'].includes(String(q.status))) {
          throw Object.assign(new Error(`Quotation is not selectable (status ${q.status})`), { status: 409 });
        }
        if (q.supplierId) resolvedSupplierId = String(q.supplierId);
        resolvedSupplierName = q.supplierName ? String(q.supplierName) : null;
        resolvedRfqId = q.rfqId ? String(q.rfqId) : null;

        const [qItems] = await conn.query<RowDataPacket[]>(
          `SELECT id, productId, quantity, rate, taxPercent FROM quotation_items WHERE quotationId = ? AND companyId = ? ORDER BY id`,
          [quotationId, user.companyId]
        );
        if (!qItems.length) throw Object.assign(new Error('Selected quotation has no lines'), { status: 400 });

        // Remaining quotable quantity per quotation line: quoted qty minus qty already ordered on non-cancelled POs.
        const [usedRows] = await conn.query<RowDataPacket[]>(
          `SELECT poi.quotationItemId AS quotationItemId, COALESCE(SUM(poi.orderedQty), 0) AS used
           FROM purchase_order_items poi JOIN purchase_orders po ON po.id = poi.poId
           WHERE po.companyId = ? AND po.status NOT IN ('CANCELLED', 'REJECTED')
             AND poi.quotationItemId IS NOT NULL
             AND poi.quotationItemId IN (SELECT id FROM quotation_items WHERE quotationId = ? AND companyId = ?)
           GROUP BY poi.quotationItemId`,
          [user.companyId, quotationId, user.companyId]
        );
        const used = new Map(usedRows.map((r) => [String(r.quotationItemId), Number(r.used)]));
        const remaining = new Map(qItems.map((qi) => [String(qi.id), Number(qi.quantity) - (used.get(String(qi.id)) ?? 0)]));

        if (items.length === 0) {
          resolvedItems = qItems
            .filter((qi) => (remaining.get(String(qi.id)) ?? 0) > 1e-9)
            .map((qi) => ({
              productId: String(qi.productId),
              orderedQty: remaining.get(String(qi.id)) as number,
              rate: Number(qi.rate),
              taxPercent: qi.taxPercent == null ? 0 : Number(qi.taxPercent),
              hsn: null,
              quotationItemId: String(qi.id),
            }));
          if (!resolvedItems.length) {
            throw Object.assign(new Error('Selected quotation is fully converted to purchase orders'), { status: 409 });
          }
        } else {
          resolvedItems = items.map((it) => {
            const qi = it.quotationItemId
              ? qItems.find((x) => String(x.id) === it.quotationItemId)
              : qItems.find((x) => String(x.productId) === it.productId);
            if (!qi) throw Object.assign(new Error(`Quotation has no line for product ${it.productId}`), { status: 400 });
            if (String(qi.productId) !== it.productId) {
              throw Object.assign(new Error('Quotation line product mismatch'), { status: 400 });
            }
            const left = remaining.get(String(qi.id)) ?? 0;
            if (it.orderedQty > left + 1e-9) {
              throw Object.assign(new Error(`Ordered qty exceeds quotation remaining qty (${left}) for product ${it.productId}`), { status: 409 });
            }
            remaining.set(String(qi.id), left - it.orderedQty);
            return { ...it, quotationItemId: String(qi.id) };
          });
        }
      }
      const [supplier] = await conn.query<RowDataPacket[]>('SELECT id, name FROM suppliers WHERE id = ? AND companyId = ?', [resolvedSupplierId, user.companyId]);
      if (!supplier[0]) throw Object.assign(new Error('Unknown supplier'), { status: 400 });

      const projectId = asId(body.projectId);
      if (projectId) {
        const [projRows] = await conn.query<RowDataPacket[]>('SELECT id FROM projects WHERE id = ? AND companyId = ?', [projectId, user.companyId]);
        if (!projRows[0]) throw Object.assign(new Error('Unknown project'), { status: 400 });
      }

      const poId = newId('po');
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'PO', fiscalYear: fiscalYearFor(), prefix: 'PO-',
      });

      await conn.query(
        `INSERT INTO purchase_orders
           (id, companyId, docNo, supplierId, supplierName, rfqId, quotationId, warehouseId, projectSite, department,
            orderDate, expectedDate, paymentTerms, deliveryTerms, status, createdBy, remarks)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?)`,
        [poId, user.companyId, docNo, resolvedSupplierId, resolvedSupplierName || supplier[0].name, resolvedRfqId, quotationId,
         asId(body.warehouseId), asString(body.projectSite, 100), asString(body.department, 100),
         asDateString(body.orderDate), asDateString(body.expectedDate),
         asString(body.paymentTerms, 255), asString(body.deliveryTerms, 255),
         user.id, asString(body.remarks, 1000)]
      );
      if (projectId) {
        await conn.query('UPDATE purchase_orders SET projectId = ? WHERE id = ? AND companyId = ?', [projectId, poId, user.companyId]);
      }

      for (const item of resolvedItems) {
        const [productRows] = await conn.query<RowDataPacket[]>('SELECT id, name, unitType FROM products WHERE id = ? AND companyId = ?', [item.productId, user.companyId]);
        if (!productRows[0]) throw Object.assign(new Error(`Unknown product: ${item.productId}`), { status: 400 });
        await conn.query(
          `INSERT INTO purchase_order_items (id, poId, productId, productName, hsn, unit, orderedQty, rate, taxPercent, quotationItemId)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId('poi'), poId, item.productId, productRows[0].name, item.hsn,
           productRows[0].unitType ?? 'PCS', item.orderedQty, item.rate, item.taxPercent, item.quotationItemId]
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
