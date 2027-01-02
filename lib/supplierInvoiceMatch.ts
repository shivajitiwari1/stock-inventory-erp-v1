/**
 * PO-GRN-Supplier Invoice 3-way matching.
 *
 * Single source of truth used by the invoice detail view and by the server-side
 * approval gate. All queries are company-scoped and every number is derived
 * from the linked PO / posted GRN / other invoices - never from the product
 * master price or an unrelated document.
 */
import { unresolvedInvoiceTax } from './supplierInvoiceControls';
import { creditLinesForGrn } from './supplierCredit';

export interface Queryable {
  query: (sql: string, params?: unknown[]) => Promise<[unknown, unknown]>;
}

async function q<T>(db: Queryable, sql: string, params: unknown[] = []): Promise<T[]> {
  const [rows] = await db.query(sql, params);
  return rows as T[];
}

/** PO states whose rates are approved for matching. */
export const APPROVED_PO_STATUSES = ['APPROVED', 'ISSUED', 'PARTIAL_RECEIVED', 'RECEIVED'];
const RATE_TOLERANCE = 0.01;
const TAX_TOLERANCE = 0.01;

export interface MatchLine {
  productId: string;
  productName: string;
  unit: string | null;
  invoiceQty: number;
  invoiceRate: number;
  invoiceTaxPercent: number | null;
  grnReceivedQty: number | null;
  grnAcceptedQty: number | null;
  returnedQty: number | null;
  previouslyInvoicedQty: number | null;
  remainingBillableQty: number | null;
  poOrderedQty: number | null;
  poRate: number | null;
  poTaxPercent: number | null;
  rateVariance: number | null;
  rateVariancePct: number | null;
  qtyVariance: number | null;
  flags: string[];
}

export interface MatchBlocker { code: string; message: string }

export interface InvoiceMatch {
  invoiceId: string;
  invoiceDocNo: string;
  invoiceStatus: string;
  supplierId: string | null;
  supplierName: string | null;
  grnId: string | null;
  grnDocNo: string | null;
  grnStatus: string | null;
  grnSupplierId: string | null;
  poId: string | null;
  poDocNo: string | null;
  poStatus: string | null;
  poSupplierId: string | null;
  poApproved: boolean;
  lines: MatchLine[];
  blockers: MatchBlocker[];
  warnings: MatchBlocker[];
  ok: boolean;
  priceVarianceApproved: boolean;
  summary: { lineCount: number; totalInvoiceQty: number; totalRemainingQty: number; maxRateVariancePct: number };
}

interface InvoiceHeader { id: string; docNo: string; status: string; supplierId: string | null; supplierName: string | null; grnId: string | null; poId: string | null }
interface InvoiceItem { productId: string; productName: string; unit: string | null; quantity: string; rate: string; taxPercent: string | null; taxSnapshot?: unknown }
interface GrnHeader { id: string; docNo: string; status: string; supplierId: string | null; poId: string | null }

export async function computeInvoiceMatch(db: Queryable, companyId: string, invoiceId: string): Promise<InvoiceMatch> {
  const [header] = await q<InvoiceHeader>(db,
    `SELECT id, docNo, status, supplierId, supplierName, grnId, poId
     FROM supplier_invoices WHERE id = ? AND companyId = ?`,
    [invoiceId, companyId]
  );
  if (!header) throw Object.assign(new Error('Not found'), { status: 404 });

  const items = await q<InvoiceItem>(db,
    `SELECT productId, productName, unit, quantity, rate, taxPercent, taxSnapshot
     FROM supplier_invoice_items WHERE invoiceId = ? ORDER BY productName`,
    [invoiceId]
  );

  let grn: GrnHeader | null = null;
  if (header.grnId) {
    [grn] = await q<GrnHeader>(db,
      `SELECT id, docNo, status, supplierId, poId FROM grn_receipts WHERE id = ? AND companyId = ?`,
      [header.grnId, companyId]
    );
    if (!grn) grn = null;
  }

  // PO is the invoice's explicit PO, falling back to the GRN's PO.
  const poId = header.poId ?? grn?.poId ?? null;
  let po: { id: string; docNo: string; status: string; supplierId: string | null } | null = null;
  if (poId) {
    [po] = await q(
      db,
      `SELECT id, docNo, status, supplierId FROM purchase_orders WHERE id = ? AND companyId = ?`,
      [poId, companyId]
    );
    if (!po) po = null;
  }
  const poApproved = Boolean(po && APPROVED_PO_STATUSES.includes(String(po.status)));

  // Accepted / returned quantities per product on the linked GRN.
  const grnByProduct = new Map<string, { received: number; accepted: number; returned: number; unit: string | null }>();
  if (grn) {
    const lines = await q<{ productId: string; received: string; accepted: string; returned: string; unit: string | null }>(db,
      `SELECT productId, SUM(receivedQty) AS received, SUM(acceptedQty) AS accepted, SUM(COALESCE(returnedQty, 0)) AS returned, MAX(unit) AS unit
       FROM grn_items WHERE grnId = ? GROUP BY productId`,
      [grn.id]
    );
    for (const l of lines) grnByProduct.set(l.productId, { received: Number(l.received), accepted: Number(l.accepted), returned: Number(l.returned), unit: l.unit });
  }

  // Approved PO rate per product, weighted by GRN accepted qty where the GRN
  // line references a PO line; otherwise the plain PO line rate.
  const poRate = new Map<string, { rate: number; tax: number; ordered: number }>();
  if (po && poApproved) {
    const poLines = await q<{ productId: string; rate: string; taxPercent: string; orderedQty: string }>(db,
      `SELECT productId, rate, taxPercent, orderedQty FROM purchase_order_items WHERE poId = ?`,
      [po.id]
    );
    for (const l of poLines) {
      const prev = poRate.get(l.productId);
      const ordered = Number(l.orderedQty);
      if (!prev) poRate.set(l.productId, { rate: Number(l.rate), tax: Number(l.taxPercent), ordered });
      else {
        // Multiple PO lines for one product: keep the quantity-weighted rate.
        const total = prev.ordered + ordered || 1;
        poRate.set(l.productId, {
          rate: (prev.rate * prev.ordered + Number(l.rate) * ordered) / total,
          tax: (prev.tax * prev.ordered + Number(l.taxPercent) * ordered) / total,
          ordered: total,
        });
      }
    }
  }

  // Quantity already invoiced against the same GRN by other active (non-rejected, non-cancelled) invoices.
  const invoicedElsewhere = new Map<string, number>();
  if (grn) {
    const otherLines = await q<{ productId: string; invoiced: string }>(db,
      `SELECT sii.productId, SUM(sii.quantity) AS invoiced
       FROM supplier_invoice_items sii JOIN supplier_invoices si ON si.id = sii.invoiceId
       WHERE si.grnId = ? AND si.companyId = ? AND si.id <> ? AND si.status NOT IN ('REJECTED', 'CANCELLED')
       GROUP BY sii.productId`,
      [grn.id, companyId, invoiceId]
    );
    for (const o of otherLines) invoicedElsewhere.set(o.productId, Number(o.invoiced));
  }

  // Units credited by a purchase return are no longer billed on their invoice.
  const creditedHere = new Map<string, number>();
  if (grn && [...grnByProduct.values()].some((line) => line.returned > 0)) {
    for (const line of await creditLinesForGrn(db, companyId, grn.id)) {
      const target = line.invoiceId === invoiceId ? creditedHere : invoicedElsewhere;
      target.set(line.productId, (target.get(line.productId) ?? 0) + (target === creditedHere ? line.quantity : -line.quantity));
    }
  }

  const priceVarianceApproved = Boolean((await q<{ id: string }>(db,
    `SELECT id FROM approval_requests
     WHERE companyId = ? AND docType = 'SI_VARIANCE' AND docId = ? AND status = 'APPROVED' LIMIT 1`,
    [companyId, invoiceId]
  ))[0]);

  // Aggregate repeated invoice products before comparing with remaining
  // receipt quantity: two individually-valid rows must not overbill together.
  const invoiceQtyByProduct = new Map<string, number>();
  for (const item of items) invoiceQtyByProduct.set(item.productId, (invoiceQtyByProduct.get(item.productId) ?? 0) + Number(item.quantity));
  const lines: MatchLine[] = items.map((item) => {
    const flags: string[] = [];
    const invoiceQty = Number(item.quantity);
    const invoiceRate = Number(item.rate);
    const invoiceTax = item.taxPercent === null || item.taxPercent === undefined ? null : Number(item.taxPercent);

    const grnLine = grnByProduct.get(item.productId);
    const grnReceivedQty = grn ? (grnLine?.received ?? 0) : null;
    const grnAcceptedQty = grn ? (grnLine?.accepted ?? 0) : null;
    const returnedQty = grn ? (grnLine?.returned ?? 0) : null;
    const previouslyInvoicedQty = grn ? (invoicedElsewhere.get(item.productId) ?? 0) : null;
    const remainingBillableQty = grnAcceptedQty === null
      ? null
      : Math.max(0, grnAcceptedQty - (returnedQty ?? 0) - (previouslyInvoicedQty ?? 0));

    const poLine = poRate.get(item.productId);
    const linePoRate = poApproved && poLine ? Number(poLine.rate.toFixed(4)) : null;
    const poTaxPercent = poApproved && poLine ? Number(poLine.tax.toFixed(4)) : null;

    if (grn && !grnLine) flags.push('PRODUCT_NOT_IN_GRN');
    if (remainingBillableQty !== null && (invoiceQtyByProduct.get(item.productId) ?? 0) - (creditedHere.get(item.productId) ?? 0) > remainingBillableQty + 1e-9) flags.push('QTY_OVER_GRN');
    if (!po) flags.push('NO_PO');
    else if (!poApproved) flags.push('PO_NOT_APPROVED');
    else if (linePoRate === null) flags.push('NO_PO_RATE');
    else if (Math.abs(invoiceRate - linePoRate) > RATE_TOLERANCE) flags.push('RATE_DIFF');
    if (linePoRate !== null && poTaxPercent !== null && invoiceTax !== null && Math.abs(invoiceTax - poTaxPercent) > TAX_TOLERANCE) flags.push('TAX_DIFF');

    const rateVariance = linePoRate === null ? null : Number((invoiceRate - linePoRate).toFixed(4));
    const rateVariancePct = linePoRate ? Number((((invoiceRate - linePoRate) / linePoRate) * 100).toFixed(2)) : null;
    const qtyVariance = remainingBillableQty === null ? null : Number((invoiceQty - remainingBillableQty).toFixed(4));

    if (flags.includes('RATE_DIFF') && priceVarianceApproved) {
      flags[flags.indexOf('RATE_DIFF')] = 'RATE_DIFF_APPROVED';
    }

    return {
      productId: item.productId, productName: item.productName, unit: item.unit ?? grnLine?.unit ?? null,
      invoiceQty, invoiceRate, invoiceTaxPercent: invoiceTax,
      grnReceivedQty, grnAcceptedQty, returnedQty, previouslyInvoicedQty, remainingBillableQty,
      poOrderedQty: poLine ? Number(poLine.ordered.toFixed(4)) : null,
      poRate: linePoRate, poTaxPercent,
      rateVariance, rateVariancePct, qtyVariance, flags,
    };
  });

  const blockers: MatchBlocker[] = [];
  const warnings: MatchBlocker[] = [];
  for (const item of items) {
    if (unresolvedInvoiceTax(item.taxSnapshot)) blockers.push({ code: 'GST_UNRESOLVED', message: `${item.productName}: GST location/split is unresolved. Correct the invoice before approval or payment.` });
  }
  if (!grn) blockers.push({ code: 'NO_GRN', message: 'No GRN is linked to this invoice.' });
  else if (grn.status !== 'POSTED') blockers.push({ code: 'GRN_NOT_POSTED', message: `Linked GRN ${grn.docNo} is ${grn.status}, not POSTED.` });
  if (grn && header.poId && String(grn.poId ?? '') !== String(header.poId)) {
    blockers.push({ code: 'PO_GRN_MISMATCH', message: 'The linked GRN does not belong to the invoice purchase order.' });
  }
  if (!po) blockers.push({ code: 'NO_PO', message: 'No purchase order is linked (directly or through the GRN).' });
  else if (!poApproved) blockers.push({ code: 'PO_NOT_APPROVED', message: `Purchase order ${po.docNo} is ${po.status}; its rate is not approved for matching.` });
  if (!header.supplierId) blockers.push({ code: 'NO_SUPPLIER', message: 'The invoice must identify its supplier.' });
  if (grn && header.supplierId && grn.supplierId && header.supplierId !== grn.supplierId) {
    blockers.push({ code: 'SUPPLIER_MISMATCH', message: 'The invoice supplier differs from the GRN supplier.' });
  }
  if (po && header.supplierId && po.supplierId && header.supplierId !== po.supplierId) {
    blockers.push({ code: 'SUPPLIER_MISMATCH', message: 'The invoice supplier differs from the purchase order supplier.' });
  }

  const [duplicate] = await q<{ id: string; docNo: string }>(db,
    `SELECT id, docNo FROM supplier_invoices
     WHERE companyId = ? AND id <> ? AND status <> 'REJECTED'
       AND invoiceNo IS NOT NULL AND invoiceNo <> ''
       AND invoiceNo = (SELECT invoiceNo FROM supplier_invoices WHERE id = ? AND companyId = ?)
     LIMIT 1`,
    [companyId, invoiceId, invoiceId, companyId]
  );
  if (duplicate) blockers.push({ code: 'DUPLICATE_INVOICE', message: `The same supplier invoice number is already used by ${duplicate.docNo}.` });

  if (!lines.length) blockers.push({ code: 'NO_LINES', message: 'The invoice has no line items.' });
  for (const line of lines) {
    if (line.flags.includes('PRODUCT_NOT_IN_GRN')) blockers.push({ code: 'PRODUCT_NOT_IN_GRN', message: `${line.productName}: no accepted quantity on the linked GRN.` });
    if (line.flags.includes('QTY_OVER_GRN')) blockers.push({ code: 'QTY_OVER_GRN', message: `${line.productName}: total invoice qty ${invoiceQtyByProduct.get(line.productId) ?? line.invoiceQty} exceeds remaining billable ${line.remainingBillableQty}.` });
    if (line.flags.includes('NO_PO_RATE')) blockers.push({ code: 'NO_PO_RATE', message: `${line.productName}: no approved PO rate found.` });
    if (line.flags.includes('RATE_DIFF')) blockers.push({ code: 'RATE_DIFF', message: `${line.productName}: invoice rate ${line.invoiceRate} differs from approved PO rate ${line.poRate}.` });
    if (line.flags.includes('TAX_DIFF')) warnings.push({ code: 'TAX_DIFF', message: `${line.productName}: invoice tax ${line.invoiceTaxPercent}% differs from PO tax ${line.poTaxPercent}%.` });
    if (line.flags.includes('RATE_DIFF_APPROVED')) warnings.push({ code: 'RATE_DIFF_APPROVED', message: `${line.productName}: rate variance ${line.rateVariance} was approved.` });
  }

  const totalInvoiceQty = lines.reduce((s, l) => s + l.invoiceQty, 0);
  const totalRemainingQty = lines.reduce((s, l) => s + (l.remainingBillableQty ?? 0), 0);
  const maxRateVariancePct = lines.reduce((m, l) => Math.max(m, Math.abs(l.rateVariancePct ?? 0)), 0);

  return {
    invoiceId, invoiceDocNo: header.docNo, invoiceStatus: header.status,
    supplierId: header.supplierId, supplierName: header.supplierName,
    grnId: grn?.id ?? null, grnDocNo: grn?.docNo ?? null, grnStatus: grn?.status ?? null, grnSupplierId: grn?.supplierId ?? null,
    poId: po?.id ?? null, poDocNo: po?.docNo ?? null, poStatus: po?.status ?? null, poSupplierId: po?.supplierId ?? null,
    poApproved, lines, blockers, warnings,
    ok: blockers.length === 0,
    priceVarianceApproved,
    summary: { lineCount: lines.length, totalInvoiceQty, totalRemainingQty, maxRateVariancePct },
  };
}
