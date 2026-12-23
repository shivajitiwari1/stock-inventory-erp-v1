/**
 * Work order / RA bill calculations (decimal-safe, 4-decimal quantities and money).
 *
 * Rules:
 *  - measured quantity per BOQ item can never exceed its BOQ quantity
 *  - billed quantity can never exceed verified measured quantity (no over-billing)
 *  - a measurement can be billed once (billId set when consumed)
 *  - service billing never posts stock; approval creates an AP payable only
 */

const SCALE = BigInt(10000);

export function toUnits(value: number | string): bigint {
  const raw = String(value ?? '0').trim();
  if (!/^-?\d+(\.\d+)?$/.test(raw)) throw new Error(`Invalid decimal: ${raw}`);
  const neg = raw.startsWith('-');
  const [int, frac = ''] = (neg ? raw.slice(1) : raw).split('.');
  const fracPadded = (frac + '0000').slice(0, 4);
  if (frac.slice(4) && /[1-9]/.test(frac.slice(4))) throw new Error('More than 4 decimal places are not allowed');
  const units = BigInt(int || '0') * SCALE + BigInt(fracPadded || '0');
  return neg ? -units : units;
}

export function formatUnits(units: bigint): string {
  const neg = units < BigInt(0);
  const abs = neg ? -units : units;
  const frac = (abs % SCALE).toString().padStart(4, '0').replace(/0+$/, '');
  return `${neg ? '-' : ''}${abs / SCALE}${frac ? '.' + frac : ''}`;
}

const mulDivHalfUp = (a: bigint, b: bigint, d: bigint) => (a * b + d / BigInt(2)) / d;

export function lineAmount(quantity: number | string, rate: number | string): string {
  const amount = mulDivHalfUp(toUnits(quantity), toUnits(rate), SCALE);
  if (amount < BigInt(0)) throw new Error('Line amount cannot be negative');
  return formatUnits(amount);
}

export function sumAmounts(values: (number | string)[]): string {
  return formatUnits(values.reduce((sum, v) => sum + toUnits(v), BigInt(0)));
}

export interface BoqItem { id: string; quantity: number | string; rate?: number | string; description?: string }

/** Measured quantity per item must stay within the BOQ quantity. */
export function validateMeasurement(input: { boqQuantity: number | string; alreadyMeasured: number | string; newQuantity: number | string }): void {
  const newQty = toUnits(input.newQuantity);
  if (newQty <= BigInt(0)) throw new Error('Measured quantity must be positive');
  const total = toUnits(input.alreadyMeasured) + newQty;
  if (total > toUnits(input.boqQuantity)) {
    throw new Error(`Measurement exceeds BOQ quantity (BOQ ${input.boqQuantity}, measured ${formatUnits(total)})`);
  }
}

/** A bill line can only use verified, not-yet-billed measurement quantity. */
export function validateBillLine(input: { measuredUnbilled: number | string; billQuantity: number | string }): void {
  const qty = toUnits(input.billQuantity);
  if (qty <= BigInt(0)) throw new Error('Bill quantity must be positive');
  if (qty > toUnits(input.measuredUnbilled)) {
    throw new Error(`Bill quantity exceeds verified unbilled measurement (${input.measuredUnbilled})`);
  }
}

export interface BillLine { woItemId: string; description?: string; quantity: number | string; rate: number | string; amount?: number | string }

/** Gross/retention/advance/deductions/net for an RA bill. GST is passed explicitly. */
export function computeBill(input: {
  items: BillLine[];
  retentionPercent?: number | string;
  advanceRecovery?: number | string;
  taxAmount?: number | string;
  deductions?: number | string;
}): { grossAmount: string; retentionAmount: string; advanceRecovery: string; taxAmount: string; deductions: string; netPayable: string; items: (BillLine & { amount: string })[] } {
  const items = input.items.map((l) => ({ ...l, amount: lineAmount(l.quantity, l.rate) }));
  const gross = items.reduce((sum, l) => sum + toUnits(l.amount), BigInt(0));
  const retentionPct = toUnits(input.retentionPercent ?? 0);
  const retention = mulDivHalfUp(gross, retentionPct, BigInt(100) * SCALE);
  const advance = toUnits(input.advanceRecovery ?? 0);
  const tax = toUnits(input.taxAmount ?? 0);
  const deductions = toUnits(input.deductions ?? 0);
  if (advance < BigInt(0) || tax < BigInt(0) || deductions < BigInt(0)) throw new Error('Adjustments cannot be negative');
  const net = gross - retention - advance - deductions + tax;
  if (net < BigInt(0)) throw new Error('Net payable cannot be negative');
  return {
    grossAmount: formatUnits(gross),
    retentionAmount: formatUnits(retention),
    advanceRecovery: formatUnits(advance),
    taxAmount: formatUnits(tax),
    deductions: formatUnits(deductions),
    netPayable: formatUnits(net),
    items,
  };
}

/** Aggregate helper: per-item quantities from rows. */
export function quantityByItem<T extends Record<string, unknown>>(rows: T[], pick: (row: T) => number | string): Record<string, string> {
  const totals: Record<string, bigint> = {};
  for (const row of rows) {
    const key = String(row['woItemId'] ?? '');
    totals[key] = (totals[key] ?? BigInt(0)) + toUnits(pick(row));
  }
  return Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, formatUnits(v)]));
}
