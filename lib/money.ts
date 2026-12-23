/**
 * Decimal-safe money helpers (shared contract).
 *
 * Convention:
 * - Monetary amounts are stored as NUMERIC/DECIMAL in DB (never float).
 * - In JS we compute using integer minor units (paise/cents, 2dp) to avoid
 *   floating-point rounding drift. For GST component splits use lib/gst.ts
 *   (4dp internal scaling) which follows the same fixed-point approach.
 * - Rounding: half-up to 2 decimal places for money totals.
 */

const SCALE_2 = BigInt(100);
const SCALE_4 = BigInt(10000);

export function isValidDecimal(value: unknown, maxDecimals = 2): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'string') return false;
  const s = value.trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) return false;
  const frac = s.split('.')[1] ?? '';
  return frac.length <= maxDecimals;
}

export function toMinorUnits(value: number | string | bigint, decimals = 2): bigint {
  if (typeof value === 'bigint') return value;
  const raw = String(value ?? '0').trim();
  if (!/^-?\d+(\.\d+)?$/.test(raw)) throw new Error(`Invalid decimal amount: ${raw}`);
  const neg = raw.startsWith('-');
  const abs = neg ? raw.slice(1) : raw;
  const [intPart, fracPart = ''] = abs.split('.');
  const scale = decimals === 4 ? SCALE_4 : SCALE_2;
  const pad = decimals === 4 ? 4 : 2;
  const fracPadded = (fracPart + '0'.repeat(pad)).slice(0, pad);
  const rest = fracPart.slice(pad);
  if (rest && /[1-9]/.test(rest)) throw new Error(`Amount has more than ${pad} decimal places: ${raw}`);
  const units = BigInt(intPart || '0') * scale + BigInt(fracPadded || '0');
  return neg ? -units : units;
}

export function fromMinorUnits(units: bigint, decimals = 2): string {
  const neg = units < BigInt(0);
  const abs = neg ? -units : units;
  const scale = decimals === 4 ? SCALE_4 : SCALE_2;
  const pad = decimals === 4 ? 4 : 2;
  const intPart = abs / scale;
  const frac = (abs % scale).toString().padStart(pad, '0');
  return `${neg ? '-' : ''}${intPart}.${frac}`;
}

/** Parse a money-like input to a 2dp string, or null if empty/invalid. */
export function parseMoney(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  try { return fromMinorUnits(toMinorUnits(value as number | string, 2), 2); } catch { return null; }
}

export function roundMoney(value: number | string, decimals = 2): string {
  return fromMinorUnits(toMinorUnits(value, decimals), decimals);
}

export function addMoney(a: number | string, b: number | string): string {
  return fromMinorUnits(toMinorUnits(a, 2) + toMinorUnits(b, 2), 2);
}

export function subMoney(a: number | string, b: number | string): string {
  return fromMinorUnits(toMinorUnits(a, 2) - toMinorUnits(b, 2), 2);
}

export function mulMoney(amount: number | string, qty: number | string): string {
  // multiply using 4dp intermediate to preserve precision, then round half-up to 2dp
  const a = toMinorUnits(amount, 4); // amount in 1/10000
  const q = toMinorUnits(qty, 4);    // qty in 1/10000
  const product = a * q; // 1/100000000
  // convert to 2dp (1/100): divide by 1000000 with half-up
  const denom = BigInt(1000000);
  const rounded = (product >= BigInt(0) ? (product + denom / BigInt(2)) : (product - denom / BigInt(2))) / denom;
  return fromMinorUnits(rounded, 2);
}

export function percent(amount: number | string, ratePercent: number | string): string {
  // amount (2dp) * rate (4dp) / 100 => 2dp
  const a = toMinorUnits(amount, 2);
  const r = toMinorUnits(ratePercent, 4);
  const denom = BigInt(10000) * BigInt(100); // rate scale * percent
  const product = a * r;
  const rounded = (product >= BigInt(0) ? (product + denom / BigInt(2)) : (product - denom / BigInt(2))) / denom;
  return fromMinorUnits(rounded, 2);
}

export function cmpMoney(a: number | string, b: number | string): number {
  const da = toMinorUnits(a, 2);
  const db = toMinorUnits(b, 2);
  return da === db ? 0 : da > db ? 1 : -1;
}

export function isZeroMoney(a: number | string): boolean {
  return toMinorUnits(a, 2) === BigInt(0);
}

export function minMoney(a: number | string, b: number | string): string {
  return cmpMoney(a, b) <= 0 ? roundMoney(a) : roundMoney(b);
}

export function maxMoney(a: number | string, b: number | string): string {
  return cmpMoney(a, b) >= 0 ? roundMoney(a) : roundMoney(b);
}

export function sumMoney(values: Array<number | string>): string {
  let total = BigInt(0);
  for (const v of values) total += toMinorUnits(v, 2);
  return fromMinorUnits(total, 2);
}

export function formatMoney(value: number | string, currency = 'INR'): string {
  const n = Number(roundMoney(value));
  if (!Number.isFinite(n)) return `${currency} 0.00`;
  return `${currency} ${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function toPaise(value: number | string): bigint { return toMinorUnits(value, 2); }
export function fromPaise(paise: bigint): string { return fromMinorUnits(paise, 2); }
