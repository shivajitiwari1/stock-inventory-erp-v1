import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { mulQtyRate } from '@/lib/money';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId, asDateString, asPositiveNumber, asNonNegativeNumber } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';
import { validateClassification, inheritClassification } from '@/lib/classification';
import { resolveTaxRate, taxContext, gstTotals, serializeTaxSnapshot, resolvePaymentTerm, round2 } from '@/lib/finance';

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
    const projectId = asId(sp.get('projectId'));
    if (projectId) { conditions.push('q.projectId = ?'); params.push(projectId); }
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
      `SELECT q.*, r.docNo AS rfqDocNo, pr.name AS projectName, d.name AS departmentName,
              (SELECT COUNT(*) FROM quotation_items i WHERE i.quotationId = q.id) AS itemCount
       FROM supplier_quotations q
       LEFT JOIN rfqs r ON r.id = q.rfqId
       LEFT JOIN projects pr ON pr.id = q.projectId
       LEFT JOIN departments d ON d.id = q.departmentId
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
      const q = async (sql: string, params: unknown[]) => {
        const [rows] = await conn.query<RowDataPacket[]>(sql, params);
        return rows as Record<string, unknown>[];
      };

      let supplierName = asString(body.supplierName, 255);
      const supplierId = asId(body.supplierId);
      let supplierGstin: string | null = null;
      let supplierState: string | null = null;
      if (supplierId) {
        const [supRows] = await conn.query<RowDataPacket[]>('SELECT id, name, gstNo, state FROM suppliers WHERE id = ? AND companyId = ?', [supplierId, user.companyId]);
        if (!supRows[0]) throw Object.assign(new Error('Unknown supplier'), { status: 400 });
        supplierName = supRows[0].name;
        supplierGstin = supRows[0].gstNo ? String(supRows[0].gstNo) : null;
        supplierState = supRows[0].state ? String(supRows[0].state) : null;
      }
      let rfq: Record<string, unknown> | null = null;
      if (rfqId) {
        const [rfqRows] = await conn.query<RowDataPacket[]>('SELECT * FROM rfqs WHERE id = ? AND companyId = ?', [rfqId, user.companyId]);
        if (!rfqRows[0]) throw Object.assign(new Error('Unknown RFQ'), { status: 400 });
        if (!['APPROVED', 'SUBMITTED', 'CLOSED'].includes(String(rfqRows[0].status))) {
          throw Object.assign(new Error(`RFQ is not open for quotations (status ${rfqRows[0].status})`), { status: 409 });
        }
        rfq = rfqRows[0] as Record<string, unknown>;
      }

      const quotationDate = asDateString(body.quotationDate);
      // Classification: explicit values win, otherwise inherit from the RFQ.
      const classification = await validateClassification(q, user.companyId, inheritClassification(rfq, ['projectId', 'departmentId', 'workLocationId', 'costCentreId'], {
        projectId: body.projectId, departmentId: body.departmentId, workLocationId: body.workLocationId, costCentreId: body.costCentreId,
      }));

      // GST slab + place of supply (configuration, never an assumption).
      const taxProfileId = asId(body.taxProfileId);
      let rate = null as Awaited<ReturnType<typeof resolveTaxRate>> | null;
      let context = null as Awaited<ReturnType<typeof taxContext>> | null;
      if (taxProfileId) {
        rate = await resolveTaxRate(q, user.companyId, taxProfileId, quotationDate);
        context = await taxContext(q, user.companyId, { gstin: supplierGstin, state: supplierState });
      }

      const quotationId = newId('qtn');
      const docNo = await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'SQ', fiscalYear: fiscalYearFor(), prefix: 'SQ-',
      });

      interface Line { rfqItemId: string | null; productId: string; productName: string; unit: string; quantity: number; rate: number; taxPercent: number | null; amount: number }
      const lines: Line[] = [];
      for (const raw of rawItems) {
        const r = raw as Record<string, unknown>;
        const productId = asId(r.productId);
        const quantity = asPositiveNumber(r.quantity);
        const lineRate = asNonNegativeNumber(r.rate);
        if (!productId || !quantity || lineRate === null) {
          throw Object.assign(new Error('Each item needs productId, positive quantity and rate'), { status: 400 });
        }
        const [prodRows] = await conn.query<RowDataPacket[]>('SELECT id, name, unitType FROM products WHERE id = ? AND companyId = ?', [productId, user.companyId]);
        if (!prodRows[0]) throw Object.assign(new Error(`Unknown product: ${productId}`), { status: 400 });
        // amount is the pre-tax (taxable) value; the header carries the GST split.
        const amount = Number(mulQtyRate(quantity, lineRate));
        const taxPercent = r.taxPercent === undefined || r.taxPercent === '' ? null : asNonNegativeNumber(r.taxPercent);
        lines.push({
          rfqItemId: asId(r.rfqItemId), productId, productName: prodRows[0].name,
          unit: prodRows[0].unitType ?? 'PCS', quantity, rate: lineRate, taxPercent, amount,
        });
      }

      const totals = rate && context
        ? gstTotals(lines.map((l) => ({ taxable: l.amount, taxPercent: l.taxPercent })), rate, context)
        : null;
      const taxableAmount = round2(lines.reduce((sum, l) => sum + l.amount, 0));
      const legacyTotal = round2(lines.reduce((sum, l) => sum + round2(l.amount * (1 + (l.taxPercent ?? 0) / 100)), 0));
      const totalAmount = totals ? Number(totals.totalWithTax) : legacyTotal;
      const taxSnapshotJson = totals && rate && context ? serializeTaxSnapshot(rate, totals, context) : null;

      // Payment terms snapshot so later master edits never change the offer.
      let paymentTermsId: string | null = null;
      let paymentTermSnapshotJson: string | null = null;
      let paymentTermsText = asString(body.terms, 2000);
      if (body.paymentTermsId) {
        const term = await resolvePaymentTerm(q, user.companyId, String(body.paymentTermsId), {
          invoiceDate: quotationDate ?? new Date().toISOString().slice(0, 10),
        });
        paymentTermsId = term.paymentTermsId;
        paymentTermSnapshotJson = term.snapshot;
        paymentTermsText = paymentTermsText || term.name;
      }

      await conn.query(
        `INSERT INTO supplier_quotations
           (id, companyId, docNo, rfqId, supplierId, supplierName, quotationDate, validUntil, terms, totalAmount, status, createdBy, createdByName,
            projectId, departmentId, workLocationId, costCentreId, taxProfileId, paymentTermsId, taxSnapshot, paymentTermSnapshot,
            supplyType, taxableAmount, cgstAmount, sgstAmount, utgstAmount, igstAmount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [quotationId, user.companyId, docNo, rfqId, supplierId, supplierName, quotationDate,
         asDateString(body.validUntil), paymentTermsText, totalAmount, user.id, user.name,
         classification.projectId ?? null, classification.departmentId ?? null, classification.workLocationId ?? null, classification.costCentreId ?? null,
         taxProfileId, paymentTermsId, taxSnapshotJson, paymentTermSnapshotJson,
         totals?.supplyType ?? null, taxableAmount, totals?.cgstAmount ?? 0, totals?.sgstAmount ?? 0, totals?.utgstAmount ?? 0, totals?.igstAmount ?? 0]
      );

      for (const line of lines) {
        await conn.query(
          `INSERT INTO quotation_items (id, quotationId, rfqItemId, productId, productName, unit, quantity, rate, taxPercent, amount)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId('qtni'), quotationId, line.rfqItemId, line.productId, line.productName, line.unit,
           line.quantity, line.rate, line.taxPercent, line.amount]
        );
      }

      return { id: quotationId, docNo, totalAmount, taxableAmount, ...(totals ? { cgstAmount: totals.cgstAmount, sgstAmount: totals.sgstAmount, utgstAmount: totals.utgstAmount, igstAmount: totals.igstAmount, supplyType: totals.supplyType } : {}) };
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
