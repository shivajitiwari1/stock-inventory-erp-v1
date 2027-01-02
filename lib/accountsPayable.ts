/**
 * Accounts Payable helpers (decimal-safe, 2-decimal money).
 *
 * Approval status and payment status stay separate. Payment status is derived
 * from due date + outstanding balance only: sending a reminder or scheduling a
 * payment date never marks a bill paid.
 */

const SCALE = BigInt(100);

export function toPaise(value: number | string): bigint {
  const raw = String(value ?? '0').trim();
  if (!/^-?\d+(\.\d+)?$/.test(raw)) throw new Error(`Invalid amount: ${raw}`);
  const neg = raw.startsWith('-');
  const [int, frac = ''] = (neg ? raw.slice(1) : raw).split('.');
  const fracPadded = (frac + '00').slice(0, 2);
  const rest = frac.slice(2);
  if (rest && /[1-9]/.test(rest)) throw new Error('More than 2 decimal places are not allowed for money');
  const paise = BigInt(int || '0') * SCALE + BigInt(fracPadded || '0');
  return neg ? -paise : paise;
}

export function formatPaise(paise: bigint): string {
  const neg = paise < BigInt(0);
  const abs = neg ? -paise : paise;
  return `${neg ? '-' : ''}${abs / SCALE}.${(abs % SCALE).toString().padStart(2, '0')}`;
}

export type PayableStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'ON_HOLD' | 'CANCELLED';

export interface PayableAmounts {
  netPayable: number | string;
  paidAmount: number | string;
  dueDate?: string | null;
  holdFlag?: unknown;
  cancelledFlag?: unknown;
}

export function outstandingOf(p: Pick<PayableAmounts, 'netPayable' | 'paidAmount'>): string {
  const outstanding = toPaise(p.netPayable) - toPaise(p.paidAmount);
  return formatPaise(outstanding < BigInt(0) ? BigInt(0) : outstanding);
}

/** Paid above the bill after a supplier credit: the supplier owes this back. */
export function refundDueOf(p: Pick<PayableAmounts, 'netPayable' | 'paidAmount'>): string {
  const over = toPaise(p.paidAmount) - toPaise(p.netPayable);
  return formatPaise(over > BigInt(0) ? over : BigInt(0));
}

export function statusOf(p: PayableAmounts, asOf?: string): PayableStatus {
  if (Number(p.cancelledFlag ?? 0) === 1) return 'CANCELLED';
  if (Number(p.holdFlag ?? 0) === 1) return 'ON_HOLD';
  const outstanding = toPaise(p.netPayable) - toPaise(p.paidAmount);
  if (outstanding <= BigInt(0)) return 'PAID';
  const due = p.dueDate ? new Date(String(p.dueDate)) : null;
  const today = new Date(asOf ?? new Date().toISOString()).toISOString().slice(0, 10);
  if (due && !Number.isNaN(due.getTime()) && String(p.dueDate).slice(0, 10) < today) {
    return toPaise(p.paidAmount) > BigInt(0) ? 'OVERDUE' : 'OVERDUE';
  }
  return toPaise(p.paidAmount) > BigInt(0) ? 'PARTIALLY_PAID' : 'UNPAID';
}

/** netPayable = (approved ?? bill + tax) - retention - advance recovery - deductions. */
export function netPayableOf(input: {
  billAmount: number | string;
  taxAmount?: number | string;
  approvedAmount?: number | string | null;
  retentionAmount?: number | string;
  advanceRecovery?: number | string;
  deductions?: number | string;
}): string {
  const gross = input.approvedAmount !== null && input.approvedAmount !== undefined && String(input.approvedAmount) !== ''
    ? toPaise(input.approvedAmount)
    : toPaise(input.billAmount) + toPaise(input.taxAmount ?? 0);
  const net = gross - toPaise(input.retentionAmount ?? 0) - toPaise(input.advanceRecovery ?? 0) - toPaise(input.deductions ?? 0);
  if (net < BigInt(0)) throw new Error('Net payable cannot be negative');
  return formatPaise(net);
}

/** Validates a (partial) payment and returns the new paid amount. */
export function applyPayment(p: Pick<PayableAmounts, 'netPayable' | 'paidAmount'> & { holdFlag?: unknown; cancelledFlag?: unknown }, amount: number | string): { paidAmount: string; outstanding: string } {
  if (statusOf(p) === 'CANCELLED') throw new Error('Cannot pay a cancelled bill');
  const amt = toPaise(amount);
  if (amt <= BigInt(0)) throw new Error('Payment amount must be positive');
  const outstanding = toPaise(p.netPayable) - toPaise(p.paidAmount);
  if (amt > outstanding) throw new Error(`Payment exceeds outstanding (${formatPaise(outstanding)})`);
  const paid = toPaise(p.paidAmount) + amt;
  return { paidAmount: formatPaise(paid), outstanding: formatPaise(toPaise(p.netPayable) - paid) };
}

export type AgingBucket = 'CURRENT' | '1-30' | '31-60' | '61-90' | '90+';

export function agingBucket(dueDate: string | null | undefined, asOf?: string): AgingBucket {
  if (!dueDate) return 'CURRENT';
  const due = new Date(String(dueDate));
  if (Number.isNaN(due.getTime())) return 'CURRENT';
  const today = new Date(new Date(asOf ?? new Date().toISOString()).toISOString().slice(0, 10));
  const days = Math.floor((today.getTime() - new Date(String(dueDate).slice(0, 10)).getTime()) / 86400000);
  if (days <= 0) return 'CURRENT';
  if (days <= 30) return '1-30';
  if (days <= 60) return '31-60';
  if (days <= 90) return '61-90';
  return '90+';
}

/** Summary for the dashboard widget / upcoming + overdue lists. */
export function summarize(rows: PayableAmounts[], asOf?: string) {
  let outstanding = BigInt(0), overdue = BigInt(0), upcoming = BigInt(0), paid = BigInt(0);
  const today = new Date(asOf ?? new Date().toISOString()).toISOString().slice(0, 10);
  const in7 = new Date(new Date(today).getTime() + 7 * 86400000).toISOString().slice(0, 10);
  const buckets: Record<AgingBucket, bigint> = { CURRENT: BigInt(0), '1-30': BigInt(0), '31-60': BigInt(0), '61-90': BigInt(0), '90+': BigInt(0) };
  for (const p of rows) {
    const status = statusOf(p, asOf);
    if (status === 'CANCELLED') continue;
    const out = toPaise(outstandingOf(p));
    paid += toPaise(p.paidAmount);
    if (out <= BigInt(0)) continue;
    outstanding += out;
    buckets[agingBucket(p.dueDate, asOf)] += out;
    const due = p.dueDate ? String(p.dueDate).slice(0, 10) : null;
    if (due && due < today) overdue += out;
    else if (due && due <= in7) upcoming += out;
  }
  return {
    outstanding: formatPaise(outstanding),
    overdue: formatPaise(overdue),
    upcoming7Days: formatPaise(upcoming),
    paid: formatPaise(paid),
    aging: Object.fromEntries(Object.entries(buckets).map(([k, v]) => [k, formatPaise(v)])),
  };
}
