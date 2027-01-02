/**
 * Supplier credit for purchase returns.
 *
 * Returned units first reduce what is still unbilled on the GRN (the invoice
 * match already handles those). Only units that an approved invoice has billed
 * create a credit, valued at that invoice line's own rate and GST split.
 *
 * Each credit is recorded in audit_logs in the same transaction as the return
 * and the payable change, and is the source for match, list and GST reporting.
 */
import { formatPaise, toPaise } from './accountsPayable';
import type { Queryable } from './supplierInvoiceMatch';

export const CREDIT_ACTION = 'SUPPLIER_CREDIT';
const ZERO = BigInt(0);
const PARTS = ['taxable', 'cgst', 'sgst', 'utgst', 'igst'] as const;
type Part = typeof PARTS[number];

export interface CreditLine extends Record<Part, string> {
  invoiceId: string; invoiceItemId: string; invoiceDocNo: string; productId: string; quantity: number; total: string;
}
export interface SupplierCredit extends Record<Part, string> {
  grnId: string; lines: CreditLine[]; total: string;
  /** Amount already paid above the reduced bill: the supplier owes this back. */
  refundDue: string;
}
export interface BilledLine extends Record<Part, string | number> {
  id: string; invoiceId: string; invoiceDocNo: string; productId: string; quantity: number | string; creditedQty: number;
}

const units = (qty: number | string) => BigInt(Math.round(Number(qty) * 10000));
/** Rounds half up to the paisa. */
const share = (amount: string | number, part: bigint, whole: bigint) => {
  const paise = toPaise(Number(amount).toFixed(2));
  return (paise * part * BigInt(2) + whole) / (whole * BigInt(2));
};

/**
 * Takes `quantity` of one product off billed lines in the given order. Values
 * are cumulative differences, so several partial returns add up to exactly the
 * billed amount.
 */
export function allocateCredit(billed: BilledLine[], quantity: number): CreditLine[] {
  let left = units(quantity);
  const out: CreditLine[] = [];
  for (const line of billed) {
    const whole = units(line.quantity), before = units(line.creditedQty);
    const take = left < whole - before ? left : whole - before;
    if (take <= ZERO) continue;
    left -= take;
    const parts = {} as Record<Part, string>;
    let total = ZERO;
    for (const part of PARTS) {
      const value = share(line[part], before + take, whole) - share(line[part], before, whole);
      parts[part] = formatPaise(value);
      total += value;
    }
    out.push({ invoiceId: line.invoiceId, invoiceItemId: line.id, invoiceDocNo: line.invoiceDocNo, productId: line.productId,
      quantity: Number(take) / 10000, ...parts, total: formatPaise(total) });
  }
  return out;
}

export const sumCredit = (lines: CreditLine[]): Record<Part | 'total', string> =>
  Object.fromEntries(([...PARTS, 'total'] as const).map((key) =>
    [key, formatPaise(lines.reduce((sum, line) => sum + toPaise(line[key]), ZERO))])) as Record<Part | 'total', string>;

export function parseCredit(value: unknown): SupplierCredit | null {
  if (!value) return null;
  const parsed = (typeof value === 'string' ? JSON.parse(value) : value) as SupplierCredit;
  return Array.isArray(parsed?.lines) ? parsed : null;
}

/** Quantity already credited per invoice line for one GRN. */
export async function creditLinesForGrn(db: Queryable, companyId: string, grnId: string): Promise<CreditLine[]> {
  const [rows] = await db.query(
    `SELECT a.changes FROM purchase_returns r
       JOIN audit_logs a ON a.entityType = 'purchase_return' AND a.entityId = r.id AND a.action = '${CREDIT_ACTION}' AND a.companyId = r.companyId
      WHERE r.grnId = ? AND r.companyId = ?`, [grnId, companyId]);
  return (rows as { changes: unknown }[]).flatMap((row) => parseCredit(row.changes)?.lines ?? []);
}

/**
 * Credits the supplier for a posted return. The caller holds the GRN row lock,
 * which serialises this with invoice approval and other returns of the GRN.
 */
export async function creditPurchaseReturn(db: Queryable, input: {
  companyId: string; grnId: string; returnId: string; docNo: string;
  returned: Map<string, number>; actor: { id: string; name: string }; auditId: string; ipAddress?: string | null;
}): Promise<SupplierCredit | null> {
  const { companyId, grnId } = input;
  const [billedRows] = await db.query(
    `SELECT i.id, i.invoiceId, i.productId, i.quantity, i.amount, i.cgstAmount, i.sgstAmount, i.igstAmount, i.taxSnapshot, si.docNo AS invoiceDocNo
       FROM supplier_invoice_items i JOIN supplier_invoices si ON si.id = i.invoiceId
      WHERE si.grnId = ? AND si.companyId = ? AND si.status IN ('APPROVED', 'PAID')
      ORDER BY si.createdAt DESC, si.id DESC, i.id`, [grnId, companyId]);
  if (!(billedRows as unknown[]).length) return null;
  const credited = new Map<string, number>();
  for (const line of await creditLinesForGrn(db, companyId, grnId)) {
    credited.set(line.invoiceItemId, (credited.get(line.invoiceItemId) ?? 0) + line.quantity);
  }
  const billed: BilledLine[] = (billedRows as Record<string, unknown>[]).map((row) => {
    const snapshot = (typeof row.taxSnapshot === 'string' ? JSON.parse(row.taxSnapshot) : row.taxSnapshot) as { utgstAmount?: string | number } | null;
    return { id: String(row.id), invoiceId: String(row.invoiceId), invoiceDocNo: String(row.invoiceDocNo), productId: String(row.productId),
      quantity: Number(row.quantity), creditedQty: credited.get(String(row.id)) ?? 0, taxable: Number(row.amount ?? 0),
      cgst: Number(row.cgstAmount ?? 0), sgst: Number(row.sgstAmount ?? 0), igst: Number(row.igstAmount ?? 0), utgst: Number(snapshot?.utgstAmount ?? 0) };
  });
  const [receipt] = await db.query(
    'SELECT productId, SUM(acceptedQty) AS accepted, SUM(COALESCE(returnedQty, 0)) AS returned FROM grn_items WHERE grnId = ? GROUP BY productId', [grnId]);

  const lines: CreditLine[] = [];
  for (const row of receipt as { productId: string; accepted: string; returned: string }[]) {
    const quantity = input.returned.get(row.productId);
    if (!quantity) continue;
    const own = billed.filter((line) => line.productId === row.productId);
    const net = own.reduce((sum, line) => sum + Number(line.quantity) - line.creditedQty, 0);
    const overBilled = Math.min(quantity, net - (Number(row.accepted) - Number(row.returned)));
    if (overBilled > 1e-9) lines.push(...allocateCredit(own, overBilled));
  }
  if (!lines.length) return null;

  let refundDue = ZERO;
  for (const invoiceId of [...new Set(lines.map((line) => line.invoiceId))].sort()) {
    const own = lines.filter((line) => line.invoiceId === invoiceId);
    const amount = toPaise(sumCredit(own).total);
    const [payables] = await db.query(
      "SELECT id, netPayable, paidAmount, deductions, notes, cancelledFlag FROM payables WHERE companyId = ? AND sourceType = 'SUPPLIER_INVOICE' AND sourceId = ? LIMIT 1 FOR UPDATE",
      [companyId, invoiceId]);
    const payable = (payables as Record<string, unknown>[])[0];
    const net = payable ? toPaise(Number(payable.netPayable).toFixed(2)) - amount : ZERO;
    if (!payable || net < ZERO) {
      throw Object.assign(new Error(`Return not posted: the payable for invoice ${own[0].invoiceDocNo} ${payable ? 'is smaller than the credit' : 'is missing'}. Ask finance to reconcile it first.`), { status: 409 });
    }
    const paid = toPaise(Number(payable.paidAmount).toFixed(2));
    const earlierRefund = paid - (net + amount);
    if (Number(payable.cancelledFlag) !== 1 && paid > net) refundDue += paid - net - (earlierRefund > ZERO ? earlierRefund : ZERO);
    await db.query('UPDATE payables SET deductions = ?, netPayable = ?, notes = ?, updatedAt = ? WHERE id = ? AND companyId = ?', [
      formatPaise(toPaise(Number(payable.deductions ?? 0).toFixed(2)) + amount), formatPaise(net),
      [payable.notes, `${input.docNo}: supplier credit ${formatPaise(amount)} incl. GST for returned goods`].filter(Boolean).join('\n'),
      new Date().toISOString(), payable.id, companyId]);
  }
  const credit: SupplierCredit = { grnId, lines, ...sumCredit(lines), refundDue: formatPaise(refundDue) };
  await db.query(
    `INSERT INTO audit_logs (id, companyId, action, entityType, entityId, userId, userName, changes, timestamp, ipAddress, details)
     VALUES (?, ?, '${CREDIT_ACTION}', 'purchase_return', ?, ?, ?, ?, ?, ?, ?)`,
    [input.auditId, companyId, input.returnId, input.actor.id, input.actor.name, JSON.stringify(credit), new Date().toISOString(), input.ipAddress ?? null,
      `${input.docNo}: supplier credit ${credit.total}`]);
  return credit;
}

export interface CreditReportRow { docNo: string; docDate: string; partyName: string | null; projectId: string | null; gstin: string | null; supplyType: string; credit: SupplierCredit }

/** Credits by return date, for GST reports (input tax reversed on returned goods). */
export async function creditsForPeriod(query: (sql: string, params: unknown[]) => Promise<Record<string, unknown>[]>, companyId: string,
  filters: { from?: string | null; to?: string | null; projectId?: string | null; party?: string | null }): Promise<CreditReportRow[]> {
  const where = ['r.companyId = ?'], params: unknown[] = [companyId];
  if (filters.from) { where.push('DATE(r.createdAt) >= ?'); params.push(filters.from); }
  if (filters.to) { where.push('DATE(r.createdAt) <= ?'); params.push(filters.to); }
  if (filters.projectId) { where.push('r.projectId = ?'); params.push(filters.projectId); }
  if (filters.party) { where.push('r.supplierName LIKE ?'); params.push(`%${filters.party}%`); }
  const rows = await query(
    `SELECT r.docNo, DATE(r.createdAt) AS docDate, r.supplierName, r.projectId, s.gstNo, a.changes
       FROM purchase_returns r
       JOIN audit_logs a ON a.entityType = 'purchase_return' AND a.entityId = r.id AND a.action = '${CREDIT_ACTION}' AND a.companyId = r.companyId
       LEFT JOIN suppliers s ON s.id = r.supplierId
      WHERE ${where.join(' AND ')} ORDER BY r.createdAt`, params);
  return rows.flatMap((row) => {
    const credit = parseCredit(row.changes);
    return credit ? [{ docNo: String(row.docNo), docDate: row.docDate instanceof Date ? row.docDate.toISOString().slice(0, 10) : String(row.docDate).slice(0, 10), partyName: row.supplierName as string | null, projectId: row.projectId as string | null,
      gstin: row.gstNo as string | null, supplyType: Number(credit.igst) ? 'INTER' : Number(credit.cgst) ? 'INTRA' : 'NONE', credit }] : [];
  });
}

export const negate = (amount: string): string => formatPaise(-toPaise(amount));
