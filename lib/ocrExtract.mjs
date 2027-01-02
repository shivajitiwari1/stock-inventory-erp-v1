/**
 * OCR field extraction for ERP receipt documents (plain ESM so both the
 * Next.js app and the standalone OCR worker share ONE implementation).
 *
 * Rules:
 *  - Only values actually present in the OCR text are returned; nothing is guessed.
 *  - Every field carries a confidence (word-level when available, otherwise the
 *    page confidence as a documented approximation).
 *  - The text is untrusted input: values are trimmed, length-capped and stored
 *    as plain strings (never HTML).
 */

const LOW_CONFIDENCE = 70;
const MAX_VALUE = 200;

const FIELD_RULES = [
  { key: 'mrnNo', patterns: [/\bMRN\s*(?:NO\.?|NUMBER|#)?\s*[:\-]?\s*(?=[A-Z\-\/]*\d)([A-Z0-9][A-Z0-9\-\/]{2,})/i] },
  { key: 'grnNo', patterns: [/\bGRN\s*(?:NO\.?|NUMBER|#)?\s*[:\-]?\s*(?=[A-Z\-\/]*\d)([A-Z0-9][A-Z0-9\-\/]{2,})/i] },
  { key: 'poNo', patterns: [/\b(?:P\.?O\.?|PURCHASE\s+ORDER)\s*(?:NO\.?|NUMBER|#)?\s*[:\-]?\s*(?=[A-Z\-\/]*\d)([A-Z0-9][A-Z0-9\-\/]{2,})/i] },
  { key: 'invoiceNo', patterns: [/\b(?:BILL|INVOICE)\s*(?:NO\.?|NUMBER|#)?\s*[:\-]?\s*(?=[A-Z\-\/]*\d)([A-Z0-9][A-Z0-9\-\/]{2,})/i] },
  { key: 'challanNo', patterns: [/\bCHALLAN\s*(?:NO\.?|NUMBER|#)?\s*[:\-]?\s*(?=[A-Z\-\/]*\d)([A-Z0-9][A-Z0-9\-\/]{2,})/i] },
  { key: 'gateEntryNo', patterns: [/\bGATE\s*(?:ENTRY)?\s*(?:NO\.?|NUMBER|#)?\s*[:\-]?\s*(?=[A-Z\-\/]*\d)([A-Z0-9][A-Z0-9\-\/]{2,})/i] },
  { key: 'storeEntryNo', patterns: [/\bSTORE\s*(?:ENTRY)?\s*(?:NO\.?|NUMBER|#)?\s*[:\-]?\s*(?=[A-Z\-\/]*\d)([A-Z0-9][A-Z0-9\-\/]{2,})/i] },
  { key: 'vehicleNo', patterns: [/\b(?:VEHICLE|TRUCK)\s*(?:NO\.?|NUMBER)?\s*[:\-]?\s*([A-Z]{2}[\s\-]?\d{1,2}[\s\-]?[A-Z]{1,3}[\s\-]?\d{3,4})/i] },
  { key: 'gstin', patterns: [/\bGSTIN\s*[:\-]?\s*(\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]{3})\b/i, /\b(\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]{3})\b/] },
  { key: 'documentDate', patterns: [/\b(?:MRN\s*|BILL\s*|INVOICE\s*)?DATE\s*[:\-]?\s*(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})/i, /\b(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{4})\b/] },
  { key: 'supplierName', patterns: [/\b(?:SUPPLIER|VENDOR|PARTY|M\/S\.?)\s*(?:NAME)?\s*[:\-]?\s*([A-Z0-9][A-Z0-9 &.'()\-]{2,80})/i] },
  { key: 'projectName', patterns: [/\bPROJECT\s*(?:NAME)?\s*[:\-]?\s*([A-Z0-9][A-Z0-9 &.'()\-\/]{2,80})/i] },
  { key: 'warehouse', patterns: [/\b(?:WAREHOUSE|STORE)\s*(?:NAME)?\s*[:\-]?\s*([A-Z0-9][A-Z0-9 &.'()\-]{2,60})/i] },
  { key: 'totalAmount', patterns: [/\b(?:GRAND\s*TOTAL|TOTAL)\s*(?:AMOUNT)?\s*[:\-]?\s*(?:RS\.?|INR|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i] },
];

const DOC_TYPE_GUESSES = [
  ['MRN', /MATERIAL\s+RECEI(?:VED|PT)\s+NOTE/i],
  ['GRN', /GOODS\s+RECEIPT\s+NOTE/i],
  ['PO', /PURCHASE\s+ORDER/i],
  ['MREQ', /MATERIAL\s+REQUISITION/i],
  ['MIS', /MATERIAL\s+ISSUE\s+SLIP/i],
  ['MRTN', /MATERIAL\s+RETURN/i],
  ['INVOICE', /\bTAX\s+INVOICE\b|\bINVOICE\b/i],
  ['CHALLAN', /DELIVERY\s+CHALLAN/i],
  ['GATE_ENTRY', /GATE\s+ENTRY/i],
];

const UNIT_PATTERN = 'NOS|PCS|BAG|BAGS|KG|KGS|MT|MTR|MTRS|LTR|SQFT|SQF|CFT|CBM|CUM|BDL|BOX|SET|QTL|PKT|RFT|MQ';

const cleanValue = (raw) => raw.replace(/\s+/g, ' ').trim().slice(0, MAX_VALUE);

const parseNumber = (raw) => {
  const n = Number(raw.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** Line-item heuristic: "description qty unit rate amount" rows. */
function extractLines(text, pageConfidence) {
  const lines = [];
  const rowRegex = new RegExp(
    `^(.{3,90}?)\\s+(\\d+(?:\\.\\d+)?)\\s+(${UNIT_PATTERN})\\s+([\\d,]+(?:\\.\\d+)?)\\s+([\\d,]+(?:\\.\\d+)?)\\s*$`,
    'i'
  );
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const m = line.match(rowRegex);
    if (!m) continue;
    const description = cleanValue(m[1]);
    if (!description) continue;
    lines.push({
      description,
      quantity: parseNumber(m[2]),
      unit: m[3].toUpperCase(),
      rate: parseNumber(m[4]),
      amount: parseNumber(m[5]),
      confidence: pageConfidence,
      lowConfidence: pageConfidence < LOW_CONFIDENCE,
    });
    if (lines.length >= 100) break;
  }
  return lines;
}

/** Confidence of words overlapping a matched value, else the page confidence. */
function valueConfidence(value, words, pageConfidence) {
  if (!words.length) return pageConfidence;
  const tokens = value.toLowerCase().split(/\s+/).filter(Boolean);
  const matched = words.filter((w) => tokens.some((t) => String(w.text).toLowerCase().includes(t.slice(0, 4))));
  if (!matched.length) return pageConfidence;
  const avg = matched.reduce((s, w) => s + Number(w.confidence ?? 0), 0) / matched.length;
  return Math.round(avg * 10) / 10;
}

/**
 * @param {string} rawText OCR text
 * @param {number} pageConfidence Tesseract page confidence (0-100)
 * @param {Array<{text: string, confidence: number}>} words optional word list
 */
export function extractFields(rawText, pageConfidence, words = []) {
  const text = String(rawText ?? '').slice(0, 100_000);
  const fields = {};

  for (const rule of FIELD_RULES) {
    if (fields[rule.key]) continue;
    for (const pattern of rule.patterns) {
      const match = text.match(pattern);
      const value = match?.[1] ? cleanValue(match[1]) : '';
      if (!value) continue;
      const confidence = valueConfidence(value, words, pageConfidence);
      fields[rule.key] = { value, confidence, lowConfidence: confidence < LOW_CONFIDENCE };
      break;
    }
  }

  const docTypeGuess = DOC_TYPE_GUESSES.find(([, re]) => re.test(text))?.[0] ?? null;

  return {
    docTypeGuess,
    fields,
    lines: extractLines(text, pageConfidence),
    pageConfidence,
    rawText: text,
  };
}
