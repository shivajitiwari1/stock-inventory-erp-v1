import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId, asDateString, asPositiveNumber, asNonNegativeNumber } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';

/** Money-safe rounding to 2 decimals for quotation display totals (no stock impact). */
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'rfq', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions: string[] = ['q.companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    const status = asString(sp.get('status'), 20);
    if (status) { conditions.push('q.status = ?'); params.push(status); }
    const rfqId = asId(sp.get('rfqId'));
    if (rfqId) { conditions.push('q.rfqId = ?'); params.push(rfqId); }
    const search = asString(sp.get('search'), 100);
    if (search) {
      conditions.push('(q.docNo LIKE ? OR q.supplierName LIKE ?)');
      const pattern = `%${search}%`;
      params.push(pattern, pattern);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const [[{ total }], rows] = await Promise.all([
      d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM supplier_quotations q ${where}`, params),
      d1Query(
      `SELECT q.*, r.docNo AS rfqDocNo,
              (SELECT COUNT(*) FROM quotation_items i WHERE i.quotationId = q.id) AS itemCount
       FROM supplier_quotations q
       LEFT JOIN rfqs r ON r.id = q.rfqId
       ${where} ORDER BY q.createdAt DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    ),
    ]);
    return NextResponse.json({ rows, total, page, pageSize });
  } catch (err) {
    return handleApiError(err);
  }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'rfq', 'add');

    const body = await request.json();
    const rfqId = asId(body.rfqId);
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length || rawItems.length > 100) {
      return NextResponse.json({ error: 'Provide 1-100 line items' }, { status: 400 });
    }

    const result = await withTransaction(async (conn) => {
      let supplierName = asString(body.supplierName, 255);
      let supplierId = asId(body.supplierId);
      if (supplierId) {
        const [supRows] = await conn.query<RowDataPacket[]>('SELECT id, name FROM suppliers WHERE id = ? AND companyId = ?', [supplierId, user.companyId]);
        if (!supRows[0]) throw Object.assign(new Error('Unknown supplier'), { status: 400 });
        supplierName = supRows[0].name;
      }
      if (rfqId) {
        const [rfqRows] = await conn.query<RowDataPacket[]>('SELECT id, status FROM rfqs WHERE id = ? AND companyId = ?', [rfqId, user.companyId]);
        if (!rfqRows[0]) throw Object.assign(new Error('Unknown RFQ'), { status: 400 });
        if (!['APPROVED', 'SUBMITTED', 'CLOSED'].includes(rfqRows[0].status)) {
          throw Object.assign(new Error(`RFQ is not open for quotations (status ${rfqRows[0].status})`), { status: 409 });
        }
      }

      const quotationId = newId('qtn');
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'SQ', fiscalYear: fiscalYearFor(), prefix: 'SQ-',
      });

      let totalAmount = 0;
      interface Line { rfqItemId: string | null; productId: string; productName: string; unit: string; quantity: number; rate: number; taxPercent: number | null; amount: number }
      const lines: Line[] = [];
      for (const raw of rawItems) {
        const r = raw as Record<string, unknown>;
        const productId = asId(r.productId);
        const quantity = asPositiveNumber(r.quantity);
        const rate = asNonNegativeNumber(r.rate);
        if (!productId || !quantity || rate === null) {
          throw Object.assign(new Error('Each item needs productId, positive quantity and rate'), { status: 400 });
        }
        const [prodRows] = await conn.query<RowDataPacket[]>('SELECT id, name, unitType FROM products WHERE id = ? AND companyId = ?', [productId, user.companyId]);
        if (!prodRows[0]) throw Object.assign(new Error(`Unknown product: ${productId}`), { status: 400 });
        // amount is the pre-tax (taxable) value; the line total includes GST.
        const amount = round2(quantity * rate);
        const taxPercent = r.taxPercent === undefined ? null : asNonNegativeNumber(r.taxPercent);
        const lineTotal = round2(amount * (1 + (taxPercent ?? 0) / 100));
        totalAmount = round2(totalAmount + lineTotal);
        lines.push({
          rfqItemId: asId(r.rfqItemId), productId, productName: prodRows[0].name,
          unit: prodRows[0].unitType ?? 'PCS', quantity, rate,
          taxPercent,
          amount,
        });
      }

      await conn.query(
        `INSERT INTO supplier_quotations
           (id, companyId, docNo, rfqId, supplierId, supplierName, quotationDate, validUntil, terms, totalAmount, status, createdBy, createdByName)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?)`,
        [quotationId, user.companyId, docNo, rfqId, supplierId, supplierName, asDateString(body.quotationDate),
         asDateString(body.validUntil), asString(body.terms, 2000), totalAmount, user.id, user.name]
      );

      for (const line of lines) {
        await conn.query(
          `INSERT INTO quotation_items (id, quotationId, rfqItemId, productId, productName, unit, quantity, rate, taxPercent, amount)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId('qtni'), quotationId, line.rfqItemId, line.productId, line.productName, line.unit,
           line.quantity, line.rate, line.taxPercent, line.amount]
        );
      }

      return { id: quotationId, docNo, totalAmount };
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
