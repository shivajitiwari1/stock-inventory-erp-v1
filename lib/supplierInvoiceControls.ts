import { toPaise } from './accountsPayable';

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
  try {
    if (!['number', 'string'].includes(typeof payable.netPayable) || !['number', 'string'].includes(typeof payable.paidAmount)) throw new Error('Missing monetary amounts');
    const net = toPaise(payable.netPayable as string | number);
    const paid = toPaise(payable.paidAmount as string | number);
    if (net < BigInt(0) || paid < BigInt(0) || paid > net) return 'Payment blocked: payable amounts are invalid.';
    if (paid >= net) return 'Payment blocked: no outstanding amount. Reconcile the invoice with the payment ledger.';
  } catch {
    return 'Payment blocked: payable amounts are invalid or contain fractions of a paise. Reconcile the amounts before payment.';
  }
  return null;
}

/** Only the payable linked by final invoice approval may settle that invoice. */
export function invoicePayableLinkBlockReason(invoice: Record<string, unknown> | null | undefined, payable: Record<string, unknown> | null | undefined): string | null {
  if (!invoice || invoice.status !== 'APPROVED') return 'Payment blocked: the source supplier invoice must be approved.';
  if (!payable || !payable.id || !invoice.payableId || String(invoice.payableId) !== String(payable.id)) {
    return 'Payment blocked: invoice and payable link is missing or inconsistent. Reconcile with finance.';
  }
  return null;
}
