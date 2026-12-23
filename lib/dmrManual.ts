import { asString, asId, asDateString } from '@/lib/validation';

/**
 * Manual DMR (Daily Material Register) entry: decimal-safe validation and
 * calculation helpers shared by the create/update APIs.
 *
 * Money is computed with BigInt scaled integers (cents) so invoice totals
 * never accumulate binary floating-point error. Quantities use a 10^4 scale
 * and rates a 10^6 scale (matching numeric(18,4) / numeric(18,6) columns).
 * The server recomputes every amount; client-sent totals are ignored.
 */

export interface DmrItemInput {
  productId: string | null;
  materialName: string;
  description: string | null;
  category: string | null;
  qty: string; // decimal string, scale 4
  uom: string;
  rate: string; // decimal string, scale 6
  discountPercent: string | null;
  taxPercent: string | null;
  remarks: string | null;
}

export interface DmrItemComputed extends DmrItemInput {
  productCode: string | null;
  grossAmount: string; // "123.45"
  discountAmount: string;
  taxableAmount: string;
  taxAmount: string;
  totalAmount: string;
}

export interface DmrHeaderInput {
  projectId: string | null;
  warehouseId: string | null;
  storeEntryNo: string | null;
  entryDate: string | null;
  mrnNo: string | null;
  mrnDate: string | null;
  grnId: string | null;
  poId: string | null;
  materialReceiptDate: string | null;
  gateEntryNo: string | null;
  supplierId: string | null;
  supplierName: string | null;
  billNo: string | null;
  billDate: string | null;
  challanNo: string | null;
  challanDate: string | null;
  vehicleNo: string | null;
  receivedBy: string | null;
  inspectedBy: string | null;
  department: string | null;
  remarks: string | null;
  freightAmount: string; // cents-exact decimal string
}

export interface DmrComputed {
  header: DmrHeaderInput;
  items: DmrItemComputed[];
  subtotal: string;
  discountAmount: string;
  taxableAmount: string;
  taxAmount: string;
  freightAmount: string;
  totalAmount: string;
}

const QTY_SCALE = 4;
const RATE_SCALE = 6;
const PCT_SCALE = 4;

/** Parse a decimal (string or number) into a BigInt at the given scale. Returns null when not a plain decimal. */
export function parseScaled(value: unknown, scale: number): bigint | null {
  if (value === null || value === undefined || value === '') return null;
  let text: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    text = String(value);
  } else if (typeof value === 'string') {
    text = value.trim().replace(/,/g, '');
  } else return null;
  const m = text.match(/^(-?)(\d+)(?:\.(\d+))?$/);
  if (!m) return null;
  const [, sign, intPart, fracPart = ''] = m;
  const padded = (fracPart + '0'.repeat(scale)).slice(0, scale);
  const extra = fracPart.slice(scale);
  let scaled = BigInt(intPart) * BigInt(10) ** BigInt(scale) + BigInt(padded || '0');
  // Round half up on any digits beyond the scale.
  if (extra.length && extra[0] >= '5') scaled += BigInt(1);
  return sign === '-' ? -scaled : scaled;
}

/** BigInt division rounded half away from zero (inputs are non-negative here). */
function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  const q = numerator / denominator;
  const r = numerator % denominator;
  return r * BigInt(2) >= denominator ? q + BigInt(1) : q;
}

/** Format scaled BigInt back to a decimal string with exactly `scale` fraction digits trimmed of trailing zeros beyond 2 for money. */
export function scaledToDecimal(scaled: bigint, scale: number): string {
  const negative = scaled < BigInt(0);
  const abs = negative ? -scaled : scaled;
  const divisor = BigInt(10) ** BigInt(scale);
  const intPart = abs / divisor;
  const frac = (abs % divisor).toString().padStart(scale, '0');
  return `${negative ? '-' : ''}${intPart.toString()}.${frac}`;
}

/** Cents (BigInt) -> "123.45" */
export function centsToMoney(cents: bigint): string {
  return scaledToDecimal(cents, 2);
}

/** Parse a money-ish input into cents (BigInt), rounded half up. Null when invalid/blank. */
export function parseMoneyCents(value: unknown): bigint | null {
  const scaled = parseScaled(value, 8);
  if (scaled === null) return null;
  return divRoundHalfUp(scaled, BigInt(10) ** BigInt(6));
}

function isValidDateString(v: string | null): boolean {
  return v !== null && asDateString(v) !== null;
}

export type FieldErrors = Record<string, string>;

interface RawItem {
  productId?: unknown; productCode?: unknown; materialName?: unknown; description?: unknown;
  category?: unknown; qty?: unknown; uom?: unknown; rate?: unknown;
  discountPercent?: unknown; discountAmount?: unknown; taxPercent?: unknown; remarks?: unknown;
}

/**
 * Validate and compute a DMR payload. Master-data existence/ownership checks
 * that need the DB happen in the route handlers; this covers shape, ranges
 * and arithmetic. `productLookup` (id -> row) lets the route inject resolved
 * product names/codes before calling, or pass null to defer.
 */
export function validateAndComputeDmr(
  body: Record<string, unknown>,
  productLookup: Map<string, { sku: string | null; name: string; category: string | null; unitType: string | null }> | null,
): { errors: FieldErrors; computed: DmrComputed | null } {
  const errors: FieldErrors = {};
  const str = (v: unknown, max = 255) => asString(v, max);
  const id = (v: unknown) => asId(v);
  const date = (v: unknown, field: string) => {
    if (v === undefined || v === null || v === '') return null;
    if (!isValidDateString(String(v))) { errors[field] = 'Enter a valid date (YYYY-MM-DD)'; return null; }
    return String(v);
  };

  const header: DmrHeaderInput = {
    projectId: id(body.projectId),
    warehouseId: id(body.warehouseId),
    storeEntryNo: str(body.storeEntryNo, 50),
    entryDate: date(body.entryDate, 'entryDate'),
    mrnNo: str(body.mrnNo, 50),
    mrnDate: date(body.mrnDate, 'mrnDate'),
    grnId: id(body.grnId),
    poId: id(body.poId),
    materialReceiptDate: date(body.materialReceiptDate, 'materialReceiptDate'),
    gateEntryNo: str(body.gateEntryNo, 50),
    supplierId: id(body.supplierId),
    supplierName: str(body.supplierName),
    billNo: str(body.billNo, 50),
    billDate: date(body.billDate, 'billDate'),
    challanNo: str(body.challanNo, 50),
    challanDate: date(body.challanDate, 'challanDate'),
    vehicleNo: str(body.vehicleNo, 50),
    receivedBy: str(body.receivedBy),
    inspectedBy: str(body.inspectedBy),
    department: str(body.department, 100),
    remarks: str(body.remarks, 1000),
    freightAmount: '0.00',
  };

  if (!header.projectId) errors.projectId = 'Project is required';
  if (!header.warehouseId) errors.warehouseId = 'Warehouse is required';
  if (!header.materialReceiptDate) {
    if (!errors.materialReceiptDate) errors.materialReceiptDate = 'Material receipt date is required';
  }
  if (!header.supplierId && !header.supplierName) errors.supplierName = 'Supplier is required';
  if (!header.entryDate) header.entryDate = new Date().toISOString().slice(0, 10);

  const freightCents = parseMoneyCents(body.freightAmount ?? 0);
  if (freightCents === null || freightCents < BigInt(0)) errors.freightAmount = 'Freight must be a non-negative amount';
  else header.freightAmount = centsToMoney(freightCents);

  const rawItems = Array.isArray(body.items) ? (body.items as RawItem[]) : [];
  if (!rawItems.length) errors.items = 'Add at least one material line';
  if (rawItems.length > 100) errors.items = 'A DMR entry can have at most 100 material lines';

  const items: DmrItemComputed[] = [];
  let subtotalCents = BigInt(0);
  let discountTotalCents = BigInt(0);
  let taxableTotalCents = BigInt(0);
  let taxTotalCents = BigInt(0);

  rawItems.forEach((raw, idx) => {
    const p = `items[${idx}]`;
    const productId = asId(raw.productId);
    let materialName = str(raw.materialName);
    let productCode = str(raw.productCode, 50);
    let category = str(raw.category, 100);
    let uom = str(raw.uom, 20);

    if (productId && productLookup) {
      const prod = productLookup.get(productId);
      if (!prod) errors[`${p}.productId`] = 'Unknown product';
      else {
        materialName = materialName || prod.name;
        productCode = productCode || prod.sku;
        category = category || prod.category;
        uom = uom || prod.unitType || '';
      }
    }
    if (!materialName) errors[`${p}.materialName`] = 'Material name is required';
    if (!uom) errors[`${p}.uom`] = 'UOM is required';

    const qtyScaled = parseScaled(raw.qty, QTY_SCALE);
    if (qtyScaled === null || qtyScaled <= BigInt(0)) errors[`${p}.qty`] = 'Quantity must be a positive number';
    const rateScaled = parseScaled(raw.rate, RATE_SCALE);
    if (rateScaled === null || rateScaled < BigInt(0)) errors[`${p}.rate`] = 'Rate must be a non-negative number';

    const discountPctScaled = raw.discountPercent === undefined || raw.discountPercent === null || raw.discountPercent === ''
      ? null : parseScaled(raw.discountPercent, PCT_SCALE);
    if (discountPctScaled !== null && (discountPctScaled < BigInt(0) || discountPctScaled > BigInt(100) * BigInt(10) ** BigInt(PCT_SCALE))) {
      errors[`${p}.discountPercent`] = 'Discount must be between 0 and 100%';
    }
    const taxPctScaled = raw.taxPercent === undefined || raw.taxPercent === null || raw.taxPercent === ''
      ? BigInt(0) : parseScaled(raw.taxPercent, PCT_SCALE);
    if (taxPctScaled === null || taxPctScaled < BigInt(0) || taxPctScaled > BigInt(100) * BigInt(10) ** BigInt(PCT_SCALE)) {
      errors[`${p}.taxPercent`] = 'Tax % must be between 0 and 100';
    }

    let grossCents = BigInt(0);
    let discountCents = BigInt(0);
    let taxableCents = BigInt(0);
    let taxCents = BigInt(0);
    if (qtyScaled !== null && qtyScaled > BigInt(0) && rateScaled !== null && rateScaled >= BigInt(0)) {
      grossCents = divRoundHalfUp(qtyScaled * rateScaled, BigInt(10) ** BigInt(QTY_SCALE + RATE_SCALE - 2));
      if (discountPctScaled !== null && discountPctScaled > BigInt(0)) {
        discountCents = divRoundHalfUp(grossCents * discountPctScaled, BigInt(100) * BigInt(10) ** BigInt(PCT_SCALE));
      } else {
        const discAmt = parseMoneyCents(raw.discountAmount ?? 0);
        if (discAmt !== null && discAmt > BigInt(0)) discountCents = discAmt;
        else if (discAmt === null && raw.discountAmount !== undefined && raw.discountAmount !== null && raw.discountAmount !== '') {
          errors[`${p}.discountAmount`] = 'Discount amount is invalid';
        }
      }
      if (discountCents > grossCents) {
        errors[`${p}.discountAmount`] = 'Discount cannot exceed the line amount';
        discountCents = grossCents;
      }
      taxableCents = grossCents - discountCents;
      if (taxPctScaled !== null && taxPctScaled > BigInt(0)) {
        taxCents = divRoundHalfUp(taxableCents * taxPctScaled, BigInt(100) * BigInt(10) ** BigInt(PCT_SCALE));
      }
    }

    subtotalCents += grossCents;
    discountTotalCents += discountCents;
    taxableTotalCents += taxableCents;
    taxTotalCents += taxCents;

    items.push({
      productId,
      productCode,
      materialName: materialName ?? '',
      description: str(raw.description, 1000),
      category,
      qty: qtyScaled !== null ? scaledToDecimal(qtyScaled, QTY_SCALE).replace(/\.?0+$/, '') || '0' : '',
      uom: uom ?? '',
      rate: rateScaled !== null ? scaledToDecimal(rateScaled, RATE_SCALE) : '',
      discountPercent: discountPctScaled !== null ? scaledToDecimal(discountPctScaled, PCT_SCALE) : null,
      taxPercent: taxPctScaled !== null ? scaledToDecimal(taxPctScaled, PCT_SCALE) : null,
      remarks: str(raw.remarks, 500),
      grossAmount: centsToMoney(grossCents),
      discountAmount: centsToMoney(discountCents),
      taxableAmount: centsToMoney(taxableCents),
      taxAmount: centsToMoney(taxCents),
      totalAmount: centsToMoney(taxableCents + taxCents),
    });
  });

  if (Object.keys(errors).length) return { errors, computed: null };

  const freight = parseMoneyCents(header.freightAmount) ?? BigInt(0);
  return {
    errors,
    computed: {
      header,
      items,
      subtotal: centsToMoney(subtotalCents),
      discountAmount: centsToMoney(discountTotalCents),
      taxableAmount: centsToMoney(taxableTotalCents),
      taxAmount: centsToMoney(taxTotalCents),
      freightAmount: centsToMoney(freight),
      // Header total is computed once from line totals + freight; a supplier
      // bill amount is never multiplied per material line.
      totalAmount: centsToMoney(taxableTotalCents + taxTotalCents + freight),
    },
  };
}

export const DMR_EDITABLE_STATUSES = new Set(['DRAFT', 'REJECTED']);
export const DMR_STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'CANCELLED'];
