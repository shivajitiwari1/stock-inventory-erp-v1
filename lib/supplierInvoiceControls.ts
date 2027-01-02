import { createHash } from 'node:crypto';
/** Shared invoice guards: fail closed when the tax split or payable is unresolved. */
export const GST_LOCATION_ERROR = 'GST cannot be calculated: configure valid supplier and company GSTIN/state (place of supply), then create this invoice again. No invoice was saved.';

export function requireInvoiceTaxLocation(ratePercent: number, category: string, intraState: boolean | null) {
  if (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 100) {
    throw Object.assign(new Error('GST rate must be between 0 and 100.'), { status: 400 });
  }
  if (ratePercent > 0 && !['NIL_RATED', 'EXEMPT', 'NON_GST'].includes(category.toUpperCase()) && intraState === null) {
    throw Object.assign(new Error(GST_LOCATION_ERROR), { status: 400 });
  }
}

/** Legacy snapshots can be text or JSON; do not guess a tax split. */
export function unresolvedInvoiceTax(snapshot: unknown): boolean {
  if (snapshot == null || snapshot === '') return false;
  try {
    const parsed = (typeof snapshot === 'string' ? JSON.parse(snapshot) : snapshot) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') return true;
    const category = String(parsed.taxCategory ?? 'TAXABLE').toUpperCase();
    return !['NIL_RATED', 'EXEMPT', 'NON_GST'].includes(category) && Number(parsed.ratePercent ?? 0) > 0
      && (parsed.taxStatus === 'UNRESOLVED' || parsed.supplyType === 'NONE');
  } catch { return true; }
}

export function invoicePaymentBlockReason(matchOk: boolean, payable: Record<string, unknown> | null | undefined): string | null {
  if (!matchOk) return 'Payment blocked: PO/GRN/invoice matching or tax validation failed.';
  if (!payable) return 'Payment blocked: linked Accounts Payable record is missing. Contact finance to reconcile the invoice.';
  if (String(payable.approvalStatus ?? '') !== 'APPROVED') return 'Payment blocked: linked payable is not approved.';
  if (Number(payable.holdFlag) !== 0 || Number(payable.cancelledFlag) !== 0) return 'Payment blocked: linked payable is on hold or cancelled.';
  const net = Number(payable.netPayable);
  const paid = Number(payable.paidAmount);
  if (paid > net && net >= 0) return `Payment blocked: already paid ${(paid - net).toFixed(2)} more than the bill after supplier credit. Recover it from the supplier.`;
  if (!Number.isFinite(net) || !Number.isFinite(paid) || net < 0 || paid < 0) return 'Payment blocked: payable amounts are invalid.';
  if (paid >= net) return 'Payment blocked: no outstanding amount. Reconcile the invoice with the payment ledger.';
  return null;
}

/** Opaque optimistic-concurrency token. Independent of DB column and line order. */
export function supplierInvoiceDraftVersion(header: Record<string, unknown>, items: Record<string, unknown>[]): string {
  const sorted = (row: Record<string, unknown>) => Object.fromEntries(Object.keys(row).sort().map((key) => [key, row[key]]));
  const lines = [...items].sort((a, b) => String(a.id).localeCompare(String(b.id))).map(sorted);
  return createHash('sha256').update(JSON.stringify([sorted(header), lines])).digest('hex');
}
