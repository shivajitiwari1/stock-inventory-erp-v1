/**
 * Shared finance helpers for procurement / billing documents.
 *
 * One implementation of:
 *  - place of supply (supplier vs company GSTIN/state) -> INTRA / INTER / UNKNOWN
 *  - GST slab resolution from tax_rates (effective-dated, company-scoped)
 *  - per-line GST splitting summed in fixed point (never CGST+SGST together with IGST)
 *  - immutable tax snapshots stored on the document
 *  - payment-term resolution -> basis date, due date and snapshot
 *
 * Routes stay thin; nothing here guesses a tax rate or a due date.
 */
import {
  gstSplit, supplyTypeFor, taxSnapshot, toUnits, formatUnits, isRateApplicable, categoryOf,
  type TaxRateConfig,
} from '@/lib/gst';
import {
  basisDateOf, dueDateFor, paymentTermSnapshot,
  type BasisDates,
} from '@/lib/paymentTerms';
import { roundMoney } from '@/lib/money';

export type FinanceQuery = (sql: string, params: unknown[]) => Promise<Record<string, unknown>[]>;

/** GSTIN state codes of union territories (UTGST replaces SGST for intra-UT supply). */
const UT_GSTIN_CODES = new Set(['01', '04', '07', '26', '31', '34', '35', '38']);
const UT_NAMES = new Set([
  'jammu and kashmir', 'jammu & kashmir', 'chandigarh', 'delhi', 'new delhi',
  'dadra and nagar haveli', 'daman and diu', 'dadra and nagar haveli and daman and diu',
  'lakshadweep', 'puducherry', 'pondicherry', 'andaman and nicobar islands', 'ladakh',
]);

/** Union territory detection from a GSTIN state code, else from the state name. */
export function isUnionTerritory(state?: string | null, gstin?: string | null): boolean {
  const g = String(gstin ?? '').trim().toUpperCase();
  if (/^[0-9]{2}/.test(g)) return UT_GSTIN_CODES.has(g.slice(0, 2));
  const s = String(state ?? '').trim().toLowerCase();
  return s ? UT_NAMES.has(s) : false;
}

export interface TaxContext {
  supplyType: 'INTRA' | 'INTER' | 'UNKNOWN';
  isUnionTerritory: boolean;
  reason: string;
}

/**
 * Place of supply for a supplier/contractor document. Prefers GSTIN state
 * codes, falls back to registered states, otherwise UNKNOWN (never a guess).
 */
export async function taxContext(q: FinanceQuery, companyId: string, party: { gstin?: string | null; state?: string | null } = {}): Promise<TaxContext> {
  const [company] = await q('SELECT id, gstin, state FROM companies WHERE id = ?', [companyId]);
  const result = supplyTypeFor({
    supplierGstin: party.gstin ?? null,
    recipientGstin: company?.gstin ? String(company.gstin) : null,
    supplierState: party.state ?? null,
    recipientState: company?.state ? String(company.state) : null,
  });
  return {
    supplyType: result.supplyType === 'UNKNOWN' ? 'UNKNOWN' : result.supplyType,
    isUnionTerritory: isUnionTerritory(company?.state ? String(company.state) : null, company?.gstin ? String(company.gstin) : null),
    reason: result.reason,
  };
}

/** Loads and validates one effective tax_rates row for the company and date. */
export async function resolveTaxRate(q: FinanceQuery, companyId: string, taxProfileId: string, onDate?: string | null): Promise<TaxRateConfig> {
  const [rate] = await q('SELECT * FROM tax_rates WHERE id = ? AND companyId = ?', [taxProfileId, companyId]);
  if (!rate) throw Object.assign(new Error('Unknown tax profile for this company'), { status: 400 });
  const day = (onDate && /^\d{4}-\d{2}-\d{2}/.test(String(onDate)) ? String(onDate) : new Date().toISOString()).slice(0, 10);
  if (!isRateApplicable(rate as never, day)) {
    throw Object.assign(new Error(`Tax profile ${String(rate.code ?? rate.id)} is not effective on ${day}`), { status: 400 });
  }
  return rate as unknown as TaxRateConfig;
}

export interface GstTotals {
  supplyType: 'INTRA' | 'INTER' | 'NONE';
  taxableAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  utgstAmount: string;
  igstAmount: string;
  totalTax: string;
  totalWithTax: string;
  ratePercent: string;
  category: string;
  linesWithTax: number;
}

/**
 * Splits GST per line with the header slab (a line may override the percent)
 * and sums the components in fixed point. CGST+SGST(/UTGST) and IGST are never
 * both produced for the same line.
 */
export function gstTotals(
  lines: Array<{ taxable: number | string; taxPercent?: number | string | null }>,
  rate: TaxRateConfig,
  context: TaxContext
): GstTotals {
  const intraState = context.supplyType === 'UNKNOWN' ? null : context.supplyType === 'INTRA';
  let taxable = BigInt(0), cgst = BigInt(0), sgst = BigInt(0), utgst = BigInt(0), igst = BigInt(0);
  let supplyType: 'INTRA' | 'INTER' | 'NONE' = 'NONE';
  let linesWithTax = 0;
  for (const line of lines) {
    const lineRate: TaxRateConfig = line.taxPercent === undefined || line.taxPercent === null || line.taxPercent === ''
      ? rate
      : { ...rate, ratePercent: line.taxPercent };
    const split = gstSplit({ taxableAmount: line.taxable, rate: lineRate, intraState, isUnionTerritory: context.isUnionTerritory });
    taxable += toUnits(split.taxableAmount);
    cgst += toUnits(split.cgstAmount);
    sgst += toUnits(split.sgstAmount);
    utgst += toUnits(split.utgstAmount);
    igst += toUnits(split.igstAmount);
    if (split.totalTax !== '0') linesWithTax += 1;
    if (split.supplyType !== 'NONE') supplyType = split.supplyType;
  }
  const totalTax = cgst + sgst + utgst + igst;
  return {
    supplyType,
    taxableAmount: formatUnits(taxable),
    cgstAmount: formatUnits(cgst),
    sgstAmount: formatUnits(sgst),
    utgstAmount: formatUnits(utgst),
    igstAmount: formatUnits(igst),
    totalTax: formatUnits(totalTax),
    totalWithTax: formatUnits(taxable + totalTax),
    ratePercent: String(rate.ratePercent ?? '0'),
    category: String(rate.taxCategory ?? 'TAXABLE'),
    linesWithTax,
  };
}

/** JSON snapshot stored on the document so later master edits never rewrite history. */
export function serializeTaxSnapshot(rate: TaxRateConfig, totals: GstTotals, context: TaxContext): string {
  return JSON.stringify({
    ...taxSnapshot(rate, {
      taxableAmount: totals.taxableAmount,
      ratePercent: totals.ratePercent,
      supplyType: totals.supplyType,
      cgstAmount: totals.cgstAmount,
      sgstAmount: totals.sgstAmount,
      utgstAmount: totals.utgstAmount,
      igstAmount: totals.igstAmount,
      totalTax: totals.totalTax,
      totalWithTax: totals.totalWithTax,
      category: categoryOf(rate),
    }),
    placeOfSupply: context.supplyType,
    placeOfSupplyReason: context.reason,
    isUnionTerritory: context.isUnionTerritory,
  });
}

export interface ResolvedPaymentTerm {
  paymentTermsId: string;
  name: string;
  dueDate: string | null;
  snapshot: string;
}

/**
 * Resolves a payment_terms master row to a due date + snapshot.
 * The basis date comes from the configured basis (invoice, bill receipt,
 * certification, contractual) and is never silently reset to "today".
 */
export async function resolvePaymentTerm(
  q: FinanceQuery,
  companyId: string,
  paymentTermsId: string,
  dates: BasisDates
): Promise<ResolvedPaymentTerm> {
  const [term] = await q('SELECT * FROM payment_terms WHERE id = ? AND companyId = ?', [paymentTermsId, companyId]);
  if (!term) throw Object.assign(new Error('Unknown payment term for this company'), { status: 400 });
  const basis = basisDateOf(term as never, dates);
  const dueDate = basis.date ? dueDateFor(term as never, basis.date) : null;
  const snapshot = basis.date
    ? paymentTermSnapshot(term as never, basis.date)
    : { paymentTermId: term.id, code: term.code ?? null, name: term.name ?? null, days: Number(term.days ?? 0), dueDateBasis: basis.basis, basisDate: null, dueDate: null, reason: basis.reason ?? 'No basis date available', capturedAt: new Date().toISOString() };
  return {
    paymentTermsId: String(term.id),
    name: String(term.name ?? ''),
    dueDate,
    snapshot: JSON.stringify(snapshot),
  };
}

/** Parses a stored snapshot without ever throwing on legacy/bad JSON. */
export function parseSnapshot(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  try { return JSON.parse(String(raw)) as Record<string, unknown>; } catch { return {}; }
}

/** Rounds a money value to 2 decimals half-up via the shared money contract. */
export const round2 = (n: number) => Number(roundMoney(n));

export type { BasisDates };
