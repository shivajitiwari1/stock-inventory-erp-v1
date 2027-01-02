import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError, parsePagination } from '@/lib/rbac';
import { asString, asId, asDateString, asPositiveNumber, asNonNegativeNumber } from '@/lib/validation';
import { allocateDocumentNumber, fiscalYearFor } from '@/services/sequenceService';
import { newId } from '@/services/stockService';
import { roundMoney, mulQtyRate } from '@/lib/money';
import { gstSplit, supplyTypeFor, taxSnapshot as gstTaxSnapshot, isRateApplicable } from '@/lib/gst';
import { isUnionTerritory } from '@/lib/finance';
import { dueDateFor, paymentTermSnapshot } from '@/lib/paymentTerms';
import { requireInvoiceTaxLocation, supplierInvoiceDraftVersion } from '@/lib/supplierInvoiceControls';
import { getClientIp } from '@/lib/auditLog';

const round2 = (n: number) => Number(roundMoney(n));

/** Supplier invoices (financial only - never changes stock). */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'po', 'view');

    const sp = request.nextUrl.searchParams;
    const { page, pageSize, offset } = parsePagination(sp);
    const conditions: string[] = ['i.companyId = ?'];
    const params: (string | number)[] = [user.companyId];
    const status = asString(sp.get('status'), 20);
    if (status) { conditions.push('i.status = ?'); params.push(status); }
    const search = asString(sp.get('search'), 100);
    if (search) {
      conditions.push('(i.docNo LIKE ? OR i.invoiceNo LIKE ? OR i.supplierName LIKE ?)');
      const pattern = `%${search}%`; 
      params.push(pattern, pattern, pattern);
    }
    const projectId = asId(sp.get('projectId'));
    if (projectId) { conditions.push('i.projectId = ?'); params.push(projectId); }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const [{ total }] = await d1Query<{ total: number }>(`SELECT COUNT(*) AS total FROM supplier_invoices i ${where}`, params);
    const statusRows = await d1Query<{ status: string; count: number }>(
      'SELECT status, COUNT(*) AS count FROM supplier_invoices WHERE companyId = ? GROUP BY status',
      [user.companyId]
    );
    const statusCounts = Object.fromEntries(statusRows.map((r) => [r.status, Number(r.count)]));
    let rows;
    try {
      rows = await d1Query(
        `SELECT i.*,
                (SELECT COUNT(*) FROM supplier_invoice_items x WHERE x.invoiceId = i.id) AS itemCount,
                (SELECT COUNT(*) FROM receipt_attachments a WHERE a.companyId = i.companyId AND a.invoiceId = i.id) AS attachmentCount
         FROM supplier_invoices i ${where} ORDER BY i.createdAt DESC LIMIT ? OFFSET ?`,
        [...params, pageSize, offset]
      );
    } catch {
      rows = await d1Query(
        `SELECT i.*, (SELECT COUNT(*) FROM supplier_invoice_items x WHERE x.invoiceId = i.id) AS itemCount, 0 AS attachmentCount
         FROM supplier_invoices i ${where} ORDER BY i.createdAt DESC LIMIT ? OFFSET ?`,
        [...params, pageSize, offset]
      );
    }
    return NextResponse.json({ rows, total, page, pageSize, statusCounts });
  } catch (err) {
    return handleApiError(err);
  }
}

async function runSave(request: NextRequest, editing: boolean) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'po', editing ? 'edit' : 'add');

    const body = await request.json();
    const editId = editing ? asId(body.id) : null;
    const draftVersion = editing && typeof body.draftVersion === 'string' ? body.draftVersion : null;
    if (editing && (!editId || !draftVersion || !/^[a-f0-9]{64}$/.test(draftVersion))) {
      return NextResponse.json({ error: 'Invoice id and current draft version are required' }, { status: 400 });
    }
    if (editing) {
      for (const field of ['supplierId', 'grnId', 'poId', 'projectId', 'departmentId', 'workLocationId', 'costCentreId', 'paymentTermsId', 'taxProfileId']) {
        if (body[field] != null && body[field] !== '' && !asId(body[field])) {
          return NextResponse.json({ error: `Invalid ${field}` }, { status: 400 });
        }
      }
      for (const field of ['invoiceDate', 'dueDate']) {
        if (body[field] != null && body[field] !== '') {
          const date = asDateString(body[field]);
          if (!date || new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) !== date) {
            return NextResponse.json({ error: `Invalid ${field}` }, { status: 400 });
          }
        }
      }
    }
    const rawItems: unknown[] = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length || rawItems.length > 100) {
      return NextResponse.json({ error: 'Provide 1-100 line items' }, { status: 400 });
    }

    const result = await withTransaction(async (conn) => {
      let existing: RowDataPacket | null = null;
      let existingItems: RowDataPacket[] = [];
      if (editId) {
        const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM supplier_invoices WHERE id = ? AND companyId = ? FOR UPDATE', [editId, user.companyId]);
        existing = rows[0] ?? null;
        if (!existing) throw Object.assign(new Error('Not found'), { status: 404 });
        if (existing.status !== 'DRAFT') throw Object.assign(new Error('Only drafts can be edited'), { status: 409 });
        // Keep the original maker responsible and unable to approve their own work.
        if (existing.createdBy !== user.id) throw Object.assign(new Error('Only the original invoice maker can edit this draft'), { status: 403 });
        if (existing.grnId) {
          await conn.query('SELECT id FROM grn_receipts WHERE id = ? AND companyId = ? FOR UPDATE', [existing.grnId, user.companyId]);
        }
        const [approvals] = await conn.query<RowDataPacket[]>(
          "SELECT id FROM approval_requests WHERE companyId = ? AND docId = ? AND docType IN ('SI', 'SI_VARIANCE') LIMIT 1 FOR UPDATE",
          [user.companyId, editId]
        );
        const [payables] = await conn.query<RowDataPacket[]>(
          "SELECT id FROM payables WHERE companyId = ? AND sourceType = 'SUPPLIER_INVOICE' AND sourceId = ? LIMIT 1 FOR UPDATE",
          [user.companyId, editId]
        );
        if (approvals.length || payables.length || existing.payableId || existing.paymentRef) {
          throw Object.assign(new Error('Invoice has approval or payable history and cannot be edited as a draft'), { status: 409 });
        }
        [existingItems] = await conn.query<RowDataPacket[]>('SELECT * FROM supplier_invoice_items WHERE invoiceId = ? ORDER BY id FOR UPDATE', [editId]);
        if (supplierInvoiceDraftVersion(existing, existingItems) !== draftVersion) {
          throw Object.assign(new Error('Draft changed since you opened it. Reopen the invoice before editing.'), { status: 409 });
        }
        if ((existing.grnId ?? null) !== asId(body.grnId)) {
          throw Object.assign(new Error('The saved GRN cannot be changed on a draft edit'), { status: 409 });
        }
        if (existing.grnId && ((existing.supplierId ?? null) !== asId(body.supplierId) || (existing.poId ?? null) !== asId(body.poId))) {
          throw Object.assign(new Error('The supplier and purchase order of a GRN-linked draft cannot be changed'), { status: 409 });
        }
      }
      const existingLineIds = new Set(existingItems.map((item) => String(item.id)));
      const seenLineIds = new Set<string>();
      let supplierName = asString(body.supplierName, 255);
      let supplierId = asId(body.supplierId);
      let supplierGstin: string | null = existing
        ? (existing.supplierId === supplierId ? asString(existing.supplierGstin, 30) : null)
        : asString(body.supplierGstin, 30);
      let supplierState: string | null = existing ? null : asString(body.supplierState, 100);

      // Resolve the PO and project through the linked GRN so the invoice always
      // references the correct approved PO (never an unrelated one).
      let poId = asId(body.poId);
      let projectId = asId(body.projectId);
      let departmentId = asId(body.departmentId);
      let workLocationId = asId(body.workLocationId);
      let costCentreId = asId(body.costCentreId);
      const grnId = asId(body.grnId);
      let grnSupplierId: string | null = null;
      let grnSupplierName: string | null = null;
      if (grnId) {
        const [grnRows] = await conn.query<RowDataPacket[]>('SELECT id, poId, supplierId, supplierName, projectId, departmentId, workLocationId, costCentreId FROM grn_receipts WHERE id = ? AND companyId = ? FOR UPDATE', [grnId, user.companyId]);
        if (!grnRows[0]) throw Object.assign(new Error('Unknown GRN'), { status: 400 });
        grnSupplierId = grnRows[0].supplierId ? String(grnRows[0].supplierId) : null;
        grnSupplierName = grnRows[0].supplierName ? String(grnRows[0].supplierName) : null;
        if (supplierId && grnSupplierId && String(grnSupplierId) !== supplierId) {
          throw Object.assign(new Error('The GRN belongs to a different supplier'), { status: 400 });
        }
        // Auto-derive supplier from GRN when not explicitly provided.
        if (!supplierId && grnSupplierId) {
          supplierId = grnSupplierId;
          supplierName = grnSupplierName;
        }
        if (poId && String(grnRows[0].poId ?? '') !== poId) {
          throw Object.assign(new Error('The invoice PO does not match the linked GRN purchase order'), { status: 400 });
        }
        if (projectId && grnRows[0].projectId && projectId !== String(grnRows[0].projectId)) {
          throw Object.assign(new Error('The invoice project does not match the GRN project'), { status: 400 });
        }
        if (!poId && grnRows[0].poId) poId = String(grnRows[0].poId);
        // Inherit classification from GRN (explicit values win).
        if (!projectId && grnRows[0].projectId) projectId = String(grnRows[0].projectId);
        if (!departmentId && grnRows[0].departmentId) departmentId = String(grnRows[0].departmentId);
        if (!workLocationId && grnRows[0].workLocationId) workLocationId = String(grnRows[0].workLocationId);
        if (!costCentreId && grnRows[0].costCentreId) costCentreId = String(grnRows[0].costCentreId);
      }
      if (poId) {
        const [poRows] = await conn.query<RowDataPacket[]>('SELECT id, projectId, departmentId, workLocationId, costCentreId, supplierId, supplierName FROM purchase_orders WHERE id = ? AND companyId = ?', [poId, user.companyId]);
        const po = poRows[0];
        if (!po) throw Object.assign(new Error('Unknown purchase order'), { status: 400 });
        if (supplierId && po.supplierId && String(po.supplierId) !== supplierId) {
          throw Object.assign(new Error('The invoice supplier does not match the purchase order supplier'), { status: 400 });
        }
        if (projectId && po.projectId && projectId !== String(po.projectId)) {
          throw Object.assign(new Error('The invoice project does not match the purchase order project'), { status: 400 });
        }
        if (!supplierId && po.supplierId) {
          supplierId = String(po.supplierId);
          supplierName = String(po.supplierName ?? '');
        }
        if (!projectId && po.projectId) projectId = String(po.projectId);
        if (!departmentId && po.departmentId) departmentId = String(po.departmentId);
        if (!workLocationId && po.workLocationId) workLocationId = String(po.workLocationId);
        if (!costCentreId && po.costCentreId) costCentreId = String(po.costCentreId);
      }
      // Direct invoices and suppliers inherited from a GRN or PO need the same tax lookup.
      if (supplierId) {
        const [supRows] = await conn.query<RowDataPacket[]>('SELECT id, name, gstNo, state FROM suppliers WHERE id = ? AND companyId = ?', [supplierId, user.companyId]);
        if (!supRows[0]) throw Object.assign(new Error('Unknown supplier'), { status: 400 });
        supplierName = supRows[0].name;
        supplierGstin = supplierGstin || (supRows[0].gstNo ? String(supRows[0].gstNo) : null);
        supplierState = supplierState || (supRows[0].state ? String(supRows[0].state) : null);
      }
      if (projectId) {
        const [projRows] = await conn.query<RowDataPacket[]>('SELECT id FROM projects WHERE id = ? AND companyId = ?', [projectId, user.companyId]);
        if (!projRows[0]) throw Object.assign(new Error('Unknown project'), { status: 400 });
      }
      for (const [label, val, table] of [['department', departmentId, 'departments'], ['work location', workLocationId, 'work_locations'], ['cost centre', costCentreId, 'cost_centres']] as const) {
        if (val) {
          const [r] = await conn.query<RowDataPacket[]>(`SELECT id FROM ${table} WHERE id = ? AND companyId = ?`, [val, user.companyId]);
          if (!r[0]) throw Object.assign(new Error(`Unknown ${label} for this company`), { status: 400 });
        }
      }

      // Duplicate supplier invoice number (same company, not rejected).
      const invoiceNo = asString(body.invoiceNo, 100);
      if (invoiceNo) {
        const [dup] = await conn.query<RowDataPacket[]>(
          `SELECT docNo FROM supplier_invoices WHERE companyId = ? AND invoiceNo = ? AND status <> 'REJECTED'${editId ? ' AND id <> ?' : ''} LIMIT 1`,
          [user.companyId, invoiceNo, ...(editId ? [editId] : [])]
        );
        if (dup[0]) throw Object.assign(new Error(`Invoice number ${invoiceNo} is already used by ${dup[0].docNo}`), { status: 409 });
      }

      // Company GST context for IGST/CGST/SGST determination.
      let companyGstin: string | null = null;
      let companyState: string | null = null;
      const [coRows] = await conn.query<RowDataPacket[]>('SELECT gstin, state FROM companies WHERE id = ? LIMIT 1', [user.companyId]);
      if (coRows[0]) {
        companyGstin = coRows[0].gstin ? String(coRows[0].gstin) : null;
        companyState = coRows[0].state ? String(coRows[0].state) : null;
      }
      companyGstin = asString(existing ? existing.companyGstin : body.companyGstin, 30) || companyGstin;
      companyState = asString(existing ? existing.placeOfSupplyState : body.placeOfSupplyState, 100) || companyState;
      const supply = supplyTypeFor({ supplierGstin, recipientGstin: companyGstin, supplierState, recipientState: companyState });
      const intraState = supply.supplyType === 'UNKNOWN' ? null : supply.supplyType === 'INTRA';
      // UTGST replaces SGST when the recipient (our company) is in a union territory.
      const recipientIsUt = isUnionTerritory(companyState, companyGstin);

      // Resolve tax profile (optional) for snapshot/calculation.
      let taxProfile: Record<string, unknown> | null = null;
      const taxProfileId = asId(body.taxProfileId);
      if (taxProfileId) {
        const [rateRows] = await conn.query<RowDataPacket[]>('SELECT * FROM tax_rates WHERE id = ? AND companyId = ?', [taxProfileId, user.companyId]);
        if (!rateRows[0]) throw Object.assign(new Error('Unknown tax profile for this company'), { status: 400 });
        const taxDate = asDateString(body.invoiceDate) ?? new Date().toISOString().slice(0, 10);
        if (!isRateApplicable(rateRows[0] as never, taxDate)) {
          throw Object.assign(new Error(`Tax profile ${String(rateRows[0].code ?? taxProfileId)} is not effective on ${taxDate}`), { status: 400 });
        }
        taxProfile = rateRows[0] as unknown as Record<string, unknown>;
      }

      // Over-billing guard: when linked to a GRN, cap by remaining billable qty.
      const grnAccepted = new Map<string, { accepted: number; returned: number; invoiced: number }>();
      if (grnId) {
        const grnLines = await conn.query<RowDataPacket[]>(
          `SELECT productId, SUM(acceptedQty) AS accepted, SUM(COALESCE(returnedQty,0)) AS returned FROM grn_items WHERE grnId = ? GROUP BY productId`,
          [grnId]
        );
        const invoiced = await conn.query<RowDataPacket[]>(
          `SELECT sii.productId, SUM(sii.quantity) AS invoiced
             FROM supplier_invoice_items sii JOIN supplier_invoices si ON si.id = sii.invoiceId
            WHERE si.grnId = ? AND si.companyId = ? AND si.status NOT IN ('REJECTED', 'CANCELLED')${editId ? ' AND si.id <> ?' : ''}
            GROUP BY sii.productId`,
          [grnId, user.companyId, ...(editId ? [editId] : [])]
        );
        const invMap = new Map((invoiced[0] as RowDataPacket[]).map((r: RowDataPacket) => [String(r.productId), Number(r.invoiced)]));
        for (const l of grnLines[0] as RowDataPacket[]) {
          const pid = String(l.productId);
          grnAccepted.set(pid, { accepted: Number(l.accepted), returned: Number(l.returned), invoiced: invMap.get(pid) ?? 0 });
        }
      }

      interface Line { existingLineId: string | null; productId: string; productName: string; unit: string; quantity: number; rate: number; taxPercent: number | null; amount: number; hsn: string | null; cgstPercent: number; sgstPercent: number; igstPercent: number; cgstAmount: number; sgstAmount: number; utgstAmount: number; igstAmount: number; lineTax: number; lineSnapshot: string | null; }
      const lines: Line[] = [];
      let subtotal = 0;
      let taxAmount = 0;
      let totalCgst = 0;
      let totalSgst = 0;
      let totalUtgst = 0;
      let totalIgst = 0;
      for (const raw of rawItems) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Object.assign(new Error('Invalid invoice line'), { status: 400 });
        const r = raw as Record<string, unknown>;
        const existingLineId = editId ? asId(r.id) : null;
        if (editId && r.id != null && (!existingLineId || !existingLineIds.has(existingLineId) || seenLineIds.has(existingLineId))) {
          throw Object.assign(new Error('Invalid or duplicate existing line id'), { status: 400 });
        }
        if (existingLineId) seenLineIds.add(existingLineId);
        const productId = asId(r.productId);
        const quantity = asPositiveNumber(r.quantity);
        const rate = asNonNegativeNumber(r.rate);
        if (!productId || !quantity || rate === null) {
          throw Object.assign(new Error('Each item needs productId, positive quantity and rate'), { status: 400 });
        }
        if (grnId) {
          const cap = grnAccepted.get(productId);
          if (!cap) throw Object.assign(new Error(`Product ${productId} is not present on the linked GRN`), { status: 400 });
          const remaining = Math.max(0, cap.accepted - cap.returned - cap.invoiced);
          if (quantity > remaining + 1e-9) {
            throw Object.assign(new Error(`Invoice qty ${quantity} exceeds remaining billable qty ${remaining} for product ${productId}`), { status: 409 });
          }
          cap.invoiced = +(cap.invoiced + quantity).toFixed(6);
        }
        const [prodRows] = await conn.query<RowDataPacket[]>('SELECT id, name, unitType, hsnCode FROM products WHERE id = ? AND companyId = ?', [productId, user.companyId]);
        if (!prodRows[0]) throw Object.assign(new Error(`Unknown product: ${productId}`), { status: 400 });
        const explicitTax = r.taxPercent === undefined ? null : asNonNegativeNumber(r.taxPercent);
        const ratePercent = explicitTax ?? (taxProfile ? Number(taxProfile.ratePercent ?? 0) : 0);
        if (r.taxPercent !== undefined && explicitTax === null) throw Object.assign(new Error('Invalid line GST rate'), { status: 400 });
        requireInvoiceTaxLocation(ratePercent, String(taxProfile?.taxCategory ?? 'TAXABLE'), intraState);
        const amount = Number(mulQtyRate(quantity, rate));
        subtotal = round2(subtotal + amount);

        // GST split (CGST/SGST/UTGST/IGST) using shared engine when we know place of supply.
        let cgstAmount = 0, sgstAmount = 0, utgstAmount = 0, igstAmount = 0, lineTax = 0;
        let cgstPercent = 0, sgstPercent = 0, igstPercent = 0;
        let lineSnapshot: string | null = null;
        if (ratePercent > 0) {
          const split = gstSplit({ taxableAmount: amount, rate: { ...(taxProfile ?? {}), ratePercent, taxCategory: String(taxProfile?.taxCategory ?? 'TAXABLE') } as never, intraState, isUnionTerritory: recipientIsUt });
          cgstAmount = Number(split.cgstAmount);
          sgstAmount = Number(split.sgstAmount);
          utgstAmount = Number(split.utgstAmount);
          igstAmount = Number(split.igstAmount);
          lineTax = Number(split.totalTax);
          if (split.supplyType === 'INTRA') { cgstPercent = ratePercent / 2; sgstPercent = recipientIsUt ? 0 : ratePercent / 2; igstPercent = 0; }
          else if (split.supplyType === 'INTER') { cgstPercent = 0; sgstPercent = 0; igstPercent = ratePercent; }
          else {
            // Unknown place of supply: never guess a component. No tax is
            // posted, so the header tax always equals CGST+SGST+UTGST+IGST;
            // the rate stays in the snapshot as unresolved for correction.
            lineTax = 0; igstAmount = 0; cgstAmount = 0; sgstAmount = 0; utgstAmount = 0;
          }
          lineSnapshot = JSON.stringify({ ...gstTaxSnapshot({ ...(taxProfile ?? {}), id: taxProfileId ?? undefined, ratePercent } as never, split), note: split.note ?? null, supplyResolution: supply.reason, taxStatus: split.supplyType === 'NONE' ? 'NOT_CHARGED' : 'SPLIT' });
        }
        taxAmount = round2(taxAmount + lineTax);
        totalCgst = round2(totalCgst + cgstAmount);
        totalSgst = round2(totalSgst + sgstAmount);
        totalUtgst = round2(totalUtgst + utgstAmount);
        totalIgst = round2(totalIgst + igstAmount);
        lines.push({ existingLineId, productId, productName: prodRows[0].name, unit: prodRows[0].unitType ?? 'PCS', quantity, rate, taxPercent: ratePercent || null, amount, hsn: asString(r.hsn, 20) || (prodRows[0].hsnCode ? String(prodRows[0].hsnCode) : null), cgstPercent, sgstPercent, igstPercent, cgstAmount, sgstAmount, utgstAmount, igstAmount, lineTax, lineSnapshot });
      }
      if (editId && seenLineIds.size !== existingLineIds.size) {
        throw Object.assign(new Error('Saved invoice lines cannot be removed; cancel and recreate if necessary'), { status: 409 });
      }
      const totalAmount = round2(subtotal + taxAmount);

      const invoiceId = editId ?? newId('sinv');
      const invoiceDate = asDateString(body.invoiceDate);
      let dueDate = asDateString(body.dueDate);
      const paymentTermsId = asId(body.paymentTermsId ?? body.paymentTermId);
      let termSnapshot: string | null = null;
      if (paymentTermsId) {
        const [termRows] = await conn.query<RowDataPacket[]>('SELECT * FROM payment_terms WHERE id = ? AND companyId = ?', [paymentTermsId, user.companyId]);
        if (!termRows[0]) throw Object.assign(new Error('Unknown payment term for this company'), { status: 400 });
        const term = termRows[0];
        const basis = invoiceDate ?? new Date().toISOString().slice(0, 10);
        if (!dueDate) {
          try { dueDate = dueDateFor(term, basis); }
          catch (e) { throw Object.assign(new Error((e as Error).message), { status: 400 }); }
        }
        termSnapshot = JSON.stringify(paymentTermSnapshot(term, basis));
      }
      if (invoiceDate && dueDate && String(dueDate) < String(invoiceDate)) {
        throw Object.assign(new Error('Payment due date cannot be before the invoice date'), { status: 400 });
      }
      const docNo = existing ? String(existing.docNo) : await allocateDocumentNumber(conn, {
        companyId: user.companyId, docType: 'SI', fiscalYear: fiscalYearFor(), prefix: 'SI-',
      });

      // Tax snapshot at document level
      const docTaxSnapshot = taxProfile ? JSON.stringify({
        taxRateId: taxProfileId,
        code: taxProfile.code ?? null,
        name: taxProfile.name ?? null,
        ratePercent: taxProfile.ratePercent ?? null,
        supplyType: supply.supplyType,
        supplyReason: supply.reason,
        intraState,
        cgstAmount: totalCgst,
        sgstAmount: totalSgst,
        utgstAmount: totalUtgst,
        igstAmount: totalIgst,
        capturedAt: new Date().toISOString(),
      }) : (supply.supplyType !== 'UNKNOWN' ? JSON.stringify({ supplyType: supply.supplyType, supplyReason: supply.reason, intraState, capturedAt: new Date().toISOString() }) : null);

      // Finance/classification columns are part of the canonical schema (0059
      // and the tenant template). No legacy fallback: on PostgreSQL any failed
      // statement aborts the surrounding transaction anyway.
      try {
        if (editId) {
          await conn.query(
            `UPDATE supplier_invoices SET supplierId = ?, supplierName = ?, invoiceNo = ?, invoiceDate = ?, dueDate = ?, poId = ?, grnId = ?, projectId = ?,
             departmentId = ?, workLocationId = ?, costCentreId = ?, subtotal = ?, taxAmount = ?, cgstAmount = ?, sgstAmount = ?, utgstAmount = ?, igstAmount = ?, totalAmount = ?, remarks = ?,
             paymentTermsId = ?, paymentTermSnapshot = ?, taxProfileId = ?, taxSnapshot = ?, supplierGstin = ?, companyGstin = ?, placeOfSupplyState = ?
             WHERE id = ? AND companyId = ? AND status = 'DRAFT'`,
            [supplierId, supplierName, invoiceNo, invoiceDate, dueDate, poId, grnId, projectId, departmentId, workLocationId, costCentreId,
             subtotal, taxAmount, totalCgst, totalSgst, totalUtgst, totalIgst, totalAmount, asString(body.remarks, 500),
             paymentTermsId, termSnapshot, taxProfileId, docTaxSnapshot, supplierGstin, companyGstin, companyState, editId, user.companyId]
          );
        } else await conn.query(
          `INSERT INTO supplier_invoices
             (id, companyId, docNo, supplierId, supplierName, invoiceNo, invoiceDate, dueDate, poId, grnId, projectId,
              departmentId, workLocationId, costCentreId,
              subtotal, taxAmount, cgstAmount, sgstAmount, utgstAmount, igstAmount, totalAmount, status, remarks, createdBy, createdByName,
              paymentTermsId, paymentTermSnapshot, taxProfileId, taxSnapshot, supplierGstin, companyGstin, placeOfSupplyState)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [invoiceId, user.companyId, docNo, supplierId, supplierName, invoiceNo,
           invoiceDate, dueDate, poId, grnId, projectId,
           departmentId, workLocationId, costCentreId,
           subtotal, taxAmount, totalCgst, totalSgst, totalUtgst, totalIgst, totalAmount, asString(body.remarks, 500), user.id, user.name,
           paymentTermsId, termSnapshot, taxProfileId, docTaxSnapshot, supplierGstin, companyGstin, companyState]
        );
      } catch (e) {
        if ((e as { code?: string }).code === '23505') {
          throw Object.assign(new Error(`Invoice number ${invoiceNo} is already used`), { status: 409 });
        }
        throw e;
      }

      for (const line of lines) {
        if (editId && line.existingLineId) {
          await conn.query(
            `UPDATE supplier_invoice_items SET productId = ?, productName = ?, unit = ?, quantity = ?, rate = ?, taxPercent = ?, amount = ?, hsn = ?,
             cgstPercent = ?, sgstPercent = ?, igstPercent = ?, cgstAmount = ?, sgstAmount = ?, igstAmount = ?, taxSnapshot = ? WHERE id = ? AND invoiceId = ?`,
            [line.productId, line.productName, line.unit, line.quantity, line.rate, line.taxPercent, line.amount, line.hsn,
             line.cgstPercent, line.sgstPercent, line.igstPercent, line.cgstAmount, line.sgstAmount, line.igstAmount, line.lineSnapshot, line.existingLineId, invoiceId]
          );
        } else await conn.query(
          `INSERT INTO supplier_invoice_items (id, invoiceId, productId, productName, unit, quantity, rate, taxPercent, amount, hsn, cgstPercent, sgstPercent, igstPercent, cgstAmount, sgstAmount, igstAmount, taxSnapshot)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId('sinvi'), invoiceId, line.productId, line.productName, line.unit,
           line.quantity, line.rate, line.taxPercent, line.amount, line.hsn,
           line.cgstPercent, line.sgstPercent, line.igstPercent, line.cgstAmount, line.sgstAmount, line.igstAmount, line.lineSnapshot]
        );
      }

      if (editId && existing) {
        const [updated] = await conn.query<RowDataPacket[]>('SELECT * FROM supplier_invoices WHERE id = ? AND companyId = ?', [editId, user.companyId]);
        const [updatedItems] = await conn.query<RowDataPacket[]>('SELECT * FROM supplier_invoice_items WHERE invoiceId = ? ORDER BY id', [editId]);
        await conn.query(
          "INSERT INTO audit_logs (id, action, entityType, entityId, userId, userName, timestamp, ipAddress, details, changes, companyId) VALUES (?, 'SI_DRAFT_EDITED', 'supplier_invoice', ?, ?, ?, ?, ?, ?, ?, ?)",
          [newId('aud'), editId, user.id, user.name, new Date().toISOString(), getClientIp(request),
           JSON.stringify({ docNo }), JSON.stringify({ before: { header: existing, items: existingItems }, after: { header: updated[0], items: updatedItems } }), user.companyId]
        );
      }
      return { id: invoiceId, docNo, subtotal, taxAmount, totalAmount, cgstAmount: totalCgst, sgstAmount: totalSgst, utgstAmount: totalUtgst, igstAmount: totalIgst, supplyType: supply.supplyType, dueDate, paymentTermsId };
    });

    return NextResponse.json(result, { status: editing ? 200 : 201 });
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
async function runPOST(request: NextRequest) { return runSave(request, false); }
async function runPUT(request: NextRequest) { return runSave(request, true); }
export const POST=tenantHandler(runPOST)
export const PUT=tenantHandler(runPUT)
