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
  const pad = Math.max(0, Math.trunc(decimals));
  const scale = BigInt(10) ** BigInt(pad);
  const fracPadded = (fracPart + '0'.repeat(pad)).slice(0, pad);
  const rest = fracPart.slice(pad);
  if (rest && /[1-9]/.test(rest)) throw new Error(`Amount has more than ${pad} decimal places: ${raw}`);
  const units = BigInt(intPart || '0') * scale + BigInt(fracPadded || '0');
  return neg ? -units : units;
}

export function fromMinorUnits(units: bigint, decimals = 2): string {
  const neg = units < BigInt(0);
  const abs = neg ? -units : units;
  const pad = Math.max(0, Math.trunc(decimals));
  const scale = BigInt(10) ** BigInt(pad);
  const intPart = abs / scale;
  const frac = (abs % scale).toString().padStart(pad, '0');
  return `${neg ? '-' : ''}${intPart}${pad > 0 ? `.${frac}` : ''}`;
}

/** Parse a money-like input to a 2dp string, or null if empty/invalid. */
export function parseMoney(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  try { return roundMoney(value as number | string, 2); } catch { return null; }
}

/**
 * Half-up rounding to `decimals` places (away from zero for negatives).
 * This is a ROUNDING function: extra decimals are rounded, never rejected -
 * roundMoney('15.4995') = '15.50', roundMoney(1.5 * 10.333) = '15.50'.
 * Use isValidDecimal when a value must be validated instead of rounded.
 */
export function roundMoney(value: number | string, decimals = 2): string {
  const raw = String(value ?? '0').trim();
  if (!/^-?\d+(\.\d+)?$/.test(raw)) throw new Error(`Invalid decimal amount: ${raw}`);
  const neg = raw.startsWith('-');
  const abs = neg ? raw.slice(1) : raw;
  const [intPart, fracPart = ''] = abs.split('.');
  const pad = Math.max(0, Math.trunc(decimals));
  const scale = BigInt(10) ** BigInt(pad);
  const kept = fracPart.slice(0, pad).padEnd(pad, '0');
  const nextDigit = Number(fracPart.slice(pad, pad + 1) || '0');
  let units = BigInt(intPart || '0') * scale + BigInt(kept || '0');
  if (nextDigit >= 5) units += BigInt(1);
  return fromMinorUnits(neg ? -units : units, decimals);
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

/** Exact quantity x rate using BigInt decimals, rounded half-up to 2dp. */
export function mulQtyRate(qty: number | string, rate: number | string): string {
  const parse = (value: number | string) => {
    let raw = String(value ?? '0').trim();
    if (/e/i.test(raw)) raw = Number(raw).toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
    if (!/^-?\d+(\.\d+)?$/.test(raw)) throw new Error(`Invalid decimal amount: ${raw}`);
    const neg = raw.startsWith('-');
    const abs = neg ? raw.slice(1) : raw;
    const [intPart, fracPart = ''] = abs.split('.');
    const scale = fracPart.length;
    const units = BigInt(intPart || '0') * BigInt(10) ** BigInt(scale) + BigInt(fracPart || '0');
    return { units, scale, neg };
  };
  const q = parse(qty);
  const r = parse(rate);
  let product = q.units * r.units;
  if (q.neg !== r.neg) product = -product;
  const scale = q.scale + r.scale;
  if (scale <= 2) return fromMinorUnits(product * BigInt(10) ** BigInt(2 - scale), 2);
  const denom = BigInt(10) ** BigInt(scale - 2);
  const half = denom / BigInt(2);
  const rounded = product >= BigInt(0) ? (product + half) / denom : (product - half) / denom;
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
