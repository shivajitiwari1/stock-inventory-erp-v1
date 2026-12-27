/**
 * GST configuration helpers (decimal-safe).
 *
 * Rules implemented:
 *  - Intra-state supply: CGST = SGST = rate / 2 (UTGST replaces SGST for union territories).
 *  - Inter-state supply: IGST = rate.
 *  - CGST+SGST and IGST are NEVER applied to the same taxable supply.
 *  - NIL / EXEMPT / NON_GST categories carry no GST components.
 *  - Rates only apply inside their effective dates.
 *  - Place of supply is decided by GSTIN state codes when both are known, else by
 *    registered states; if unknown the result is UNKNOWN (never a guess).
 *
 * Rates/slabs are configuration, not assumptions: every calculation starts from an
 * explicitly selected tax_rates row. Finance/CA must verify taxability and
 * reverse-charge treatment - nothing here assigns them automatically.
 */

export type TaxCategory = 'TAXABLE' | 'NIL_RATED' | 'EXEMPT' | 'NON_GST' | 'REVERSE_CHARGE';

export interface TaxRateConfig {
  id?: string;
  code?: string;
  name?: string;
  ratePercent: number | string;
  cgstPercent?: number | string | null;
  sgstPercent?: number | string | null;
  igstPercent?: number | string | null;
  taxCategory?: string | null;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  status?: string | null;
}

export interface GstSplit {
  taxableAmount: string;
  ratePercent: string;
  supplyType: 'INTRA' | 'INTER' | 'NONE';
  cgstAmount: string;
  sgstAmount: string;
  utgstAmount: string;
  igstAmount: string;
  totalTax: string;
  totalWithTax: string;
  category: TaxCategory;
  note?: string;
}

/** Fixed-point 4-decimal (1/10000) minor units - matches the ERP's money storage. */
const SCALE = BigInt(10000);

export function toUnits(value: number | string): bigint {
  const raw = String(value ?? '0').trim();
  if (!/^-?\d+(\.\d+)?$/.test(raw)) throw new Error(`Invalid decimal: ${raw}`);
  const neg = raw.startsWith('-');
  const [int, frac = ''] = (neg ? raw.slice(1) : raw).split('.');
  const fracPadded = (frac + '0000').slice(0, 4);
  const rest = frac.slice(4);
  if (rest && /[1-9]/.test(rest)) throw new Error('More than 4 decimal places are not allowed');
  const units = BigInt(int || '0') * SCALE + BigInt(fracPadded || '0');
  return neg ? -units : units;
}

export function formatUnits(units: bigint): string {
  const neg = units < BigInt(0);
  const abs = neg ? -units : units;
  const int = abs / SCALE;
  const frac = (abs % SCALE).toString().padStart(4, '0').replace(/0+$/, '');
  return `${neg ? '-' : ''}${int}${frac ? '.' + frac : ''}`;
}


const mulDivHalfUp = (a: bigint, b: bigint, d: bigint) => (a * b + d / BigInt(2)) / d;

export function categoryOf(rate: TaxRateConfig): TaxCategory {
  const c = String(rate.taxCategory ?? 'TAXABLE').toUpperCase();
  return (['TAXABLE', 'NIL_RATED', 'EXEMPT', 'NON_GST', 'REVERSE_CHARGE'].includes(c) ? c : 'TAXABLE') as TaxCategory;
}

export function isRateApplicable(rate: TaxRateConfig, onDate: string): boolean {
  const d = onDate.slice(0, 10);
  if (rate.status && String(rate.status).toUpperCase() !== 'ACTIVE') return false;
  if (rate.effectiveFrom && d < String(rate.effectiveFrom).slice(0, 10)) return false;
  if (rate.effectiveTo && d > String(rate.effectiveTo).slice(0, 10)) return false;
  return true;
}

/**
 * Resolve which configured slab a stored value refers to.
 * Accepts a slab id or a legacy rate percent (e.g. "18.0000" saved on DMR rows).
 * Keeps the current selection when it still matches, so duplicate slabs that
 * share a rate are not silently swapped.
 */
export function resolveGstSlabSelection(
  rates: TaxRateConfig[],
  value: string,
  currentId = '',
): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const current = rates.find((r) => String(r.id) === currentId);
  if (current && (String(current.id) === raw || Number(current.ratePercent) === Number(raw))) {
    return currentId;
  }
  const byId = rates.find((r) => String(r.id) === raw);
  if (byId) return String(byId.id);
  const numeric = Number(raw);
  if (!Number.isFinite(numeric)) return '';
  const byRate = rates.find((r) => Number(r.ratePercent) === numeric);
  return byRate ? String(byRate.id) : '';
}

/** GSTIN state code = first two characters (e.g. 27 = Maharashtra). */
export function gstinState(gstin?: string | null): string | null {
  const g = String(gstin ?? '').trim().toUpperCase();
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(g) ? g.slice(0, 2) : null;
}

/**
 * Place of supply: decides INTRA (CGST+SGST/UTGST) vs INTER (IGST).
 * Prefers GSTIN state codes; falls back to registered states; UNKNOWN otherwise.
 * @param isUnionTerritory recipient is a UT -> UTGST replaces SGST.
 */
export function supplyTypeFor(input: {
  supplierGstin?: string | null;
  recipientGstin?: string | null;
  supplierState?: string | null;
  recipientState?: string | null;
}): { supplyType: 'INTRA' | 'INTER' | 'UNKNOWN'; reason: string } {
  const sCode = gstinState(input.supplierGstin);
  const rCode = gstinState(input.recipientGstin);
  if (sCode && rCode) {
    return { supplyType: sCode === rCode ? 'INTRA' : 'INTER', reason: `GSTIN state codes ${sCode}/${rCode}` };
  }
  const s = String(input.supplierState ?? '').trim().toLowerCase();
  const r = String(input.recipientState ?? '').trim().toLowerCase();
  if (s && r) {
    return { supplyType: s === r ? 'INTRA' : 'INTER', reason: `Registered states ${input.supplierState}/${input.recipientState}` };
  }
  return { supplyType: 'UNKNOWN', reason: 'Supplier/recipient state or GSTIN unavailable' };
}

/**
 * Splits GST for one taxable line. Exactly one of the component sets is returned.
 * @param intraState true = CGST+SGST(/UTGST), false = IGST, null = unknown (no components).
 */
export function gstSplit(input: {
  taxableAmount: number | string;
  rate: TaxRateConfig;
  intraState: boolean | null;
  isUnionTerritory?: boolean;
}): GstSplit {
  const taxable = toUnits(input.taxableAmount);
  if (taxable < BigInt(0)) throw new Error('Taxable amount cannot be negative');
  const category = categoryOf(input.rate);
  const rateUnits = toUnits(input.rate.ratePercent ?? 0);
  const zero = { cgstAmount: '0', sgstAmount: '0', utgstAmount: '0', igstAmount: '0' };

  const base: GstSplit = {
    taxableAmount: formatUnits(taxable),
    ratePercent: formatUnits(rateUnits),
    supplyType: 'NONE',
    ...zero,
    totalTax: '0',
    totalWithTax: formatUnits(taxable),
    category,
  };

  if (category !== 'TAXABLE' && category !== 'REVERSE_CHARGE') {
    return { ...base, note: `${category} supply - no GST charged` };
  }
  if (input.intraState === null) {
    return { ...base, note: 'Place of supply unknown - GST not calculated' };
  }

  if (input.intraState) {
    // Half each, exact even in basis points; the second half absorbs any odd minor unit.
    const percentScale = BigInt(100) * SCALE;
    const cgst = mulDivHalfUp(taxable, rateUnits, BigInt(2) * percentScale);
    const totalTax = mulDivHalfUp(taxable, rateUnits, percentScale);
    const sgst = totalTax - cgst;
    return {
      ...base,
      supplyType: 'INTRA',
      cgstAmount: formatUnits(cgst),
      sgstAmount: input.isUnionTerritory ? '0' : formatUnits(sgst),
      utgstAmount: input.isUnionTerritory ? formatUnits(sgst) : '0',
      totalTax: formatUnits(totalTax),
      totalWithTax: formatUnits(taxable + totalTax),
    };
  }
  const igst = mulDivHalfUp(taxable, rateUnits, BigInt(100) * SCALE);
  return {
    ...base,
    supplyType: 'INTER',
    igstAmount: formatUnits(igst),
    totalTax: formatUnits(igst),
    totalWithTax: formatUnits(taxable + igst),
  };
}

/** Immutable snapshot stored on documents so later master edits never change history. */
export function taxSnapshot(rate: TaxRateConfig, split: GstSplit): Record<string, unknown> {
  return {
    taxRateId: rate.id ?? null,
    code: rate.code ?? null,
    name: rate.name ?? null,
    ratePercent: split.ratePercent,
    taxCategory: split.category,
    effectiveFrom: rate.effectiveFrom ?? null,
    effectiveTo: rate.effectiveTo ?? null,
    supplyType: split.supplyType,
    cgstAmount: split.cgstAmount,
    sgstAmount: split.sgstAmount,
    utgstAmount: split.utgstAmount,
    igstAmount: split.igstAmount,
    totalTax: split.totalTax,
    capturedAt: new Date().toISOString(),
  };
}
