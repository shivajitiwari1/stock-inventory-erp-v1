/**
 * DMR historical Excel import (read-only register; never posts stock).
 *
 * Usage:
 *   node scripts/dmr-import.mjs [--file <path>] [--dry-run] [--company <id>]
 *
 * - Validates extension, size, sheet/row limits and header mapping.
 * - Stores the original workbook privately (STORAGE_PATH/dmr/<sha256>.xlsx).
 * - Stages every populated line in dmr_import_rows (all-or-nothing per batch).
 * - Records exceptions (missing values, ambiguous dates, duplicates,
 *   financial reconciliation differences) in dmr_import_exceptions.
 * - Idempotent: re-importing the same workbook hash is refused.
 * - HISTORICAL_REGISTER_ONLY mode: no stock, valuation or payable changes.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import ExcelJS from 'exceljs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

// ── env ───────────────────────────────────────────────────────────────────────
function loadEnv() {
  for (const file of ['.env.local', '.env']) {
    const p = path.join(ROOT, file);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, 'utf-8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m || line.trim().startsWith('#')) continue;
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (process.env[m[1]] === undefined) process.env[m[1]] = val;
    }
  }
}
loadEnv();

const args = process.argv.slice(2);
const getArg = (name, fallback = null) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const DRY_RUN = args.includes('--dry-run');
const FILE_PATH = path.resolve(getArg('--file', path.join(ROOT, 'docs', 'private', 'DMR FROM 1st APRIL 2026.xlsx')));
const COMPANY_ID = getArg('--company', 'company_medhavya');

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_SHEETS = 5;
const MAX_DATA_ROWS = 10000;

const TOLERANCE = 0.05;

// ── column mapping (verified against the original workbook) ──────────────────
const COLUMNS = [
  { field: 'legacyMrnNo', header: 'MRN NO' },
  { field: 'receiptDateRaw', header: 'DATE' },
  { field: 'vehicleRaw', header: 'VEHICLE NO' },
  { field: 'gateEntryNo', header: 'GATE ENTRY NO' },
  { field: 'challanNo', header: 'CHALLAN NO' },
  { field: 'billNo', header: 'BILL NO' },
  { field: 'vendorRaw', header: 'NAME OF THE VENDORS' },
  { field: 'descriptionRaw', header: 'MATERIALS DESCRIPTION' },
  { field: 'billingName', header: 'BILLING NAME' },
  { field: 'materialName', header: 'MATERIALS NAME' },
  { field: 'measurement', header: 'MEASUREMENT' },
  { field: 'unitRaw', header: 'UNIT' },
  { field: 'qty', header: 'QTY', numeric: true },
  { field: 'rate', header: 'RATE', numeric: true },
  { field: 'amount', header: 'T.AMOUNT', numeric: true },
  { field: 'taxPercent', header: '%', numeric: true },
  { field: 'gstAmount', header: 'GST %', numeric: true },
  { field: 'cgstAmount', header: 'CGST', numeric: true },
  { field: 'freightAmount', header: 'FRIGHT CHARGE', numeric: true },
  { field: 'billAmount', header: 'BILL AMOUNTS', numeric: true },
  { field: 'extraRaw', header: 'COLUMN1' },
  { field: 'remarkRaw', header: 'REMARK' },
];

const normHeader = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9%]/g, '');
const normText = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const newId = (p) => `${p}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

// ── cell value helpers ───────────────────────────────────────────────────────
function cellText(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map((r) => r.text).join('');
    if ('result' in value) return cellText(value.result); // cached formula value only - never evaluated
    if ('text' in value) return String(value.text);
    if ('error' in value) return '';
  }
  return String(value);
}

function cellNumber(value) {
  const text = cellText(value).trim().replace(/,/g, '');
  if (text === '') return null; // blank is distinct from zero
  const n = Number(text);
  return Number.isFinite(n) ? n : NaN; // NaN marks an unparseable value
}

function decimalString(n) {
  if (n === null) return null;
  if (!Number.isFinite(n)) return null;
  return n.toFixed(4);
}

function parseReceiptDate(value) {
  // Returns { date: 'YYYY-MM-DD'|null, ambiguous: boolean }
  if (value === null || value === undefined || cellText(value).trim() === '') {
    return { date: null, ambiguous: false };
  }
  if (value instanceof Date) {
    return { date: value.toISOString().slice(0, 10), ambiguous: false };
  }
  if (typeof value === 'number') {
    // Excel serial date
    const ms = Math.round((value - 25569) * 86400 * 1000);
    const d = new Date(ms);
    return { date: d.toISOString().slice(0, 10), ambiguous: false };
  }
  const text = String(value).trim();
  const m = text.match(/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{2,4})$/);
  if (!m) return { date: null, ambiguous: true };
  const day = Number(m[1]);
  const month = Number(m[2]);
  let year = Number(m[3]);
  if (m[3].length === 2) {
    // Two-digit year - do not guess the century; requires human approval.
    return { date: null, ambiguous: true };
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return { date: null, ambiguous: true };
  }
  return { date: d.toISOString().slice(0, 10), ambiguous: false };
}

// ── workbook parsing ────────────────────────────────────────────────────────
async function parseWorkbook(filePath) {
  const stat = fs.statSync(filePath);
  if (stat.size > MAX_FILE_BYTES) throw new Error(`File too large (${stat.size} bytes)`);

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  if (wb.worksheets.length > MAX_SHEETS) throw new Error(`Too many sheets (${wb.worksheets.length})`);

  const ws = wb.worksheets[0];
  if (!ws) throw new Error('Workbook has no sheets');

  // Header detection by normalized text - no implicit column shifting.
  const headerIndex = new Map();
  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const key = normHeader(cellText(cell.value));
    if (!key) return;
    if (headerIndex.has(key)) throw new Error(`Duplicate header "${key}" at column ${colNumber}`);
    headerIndex.set(key, colNumber);
  });

  const columnPositions = [];
  for (const col of COLUMNS) {
    const pos = headerIndex.get(normHeader(col.header));
    if (!pos) throw new Error(`Required header not found: "${col.header}"`);
    columnPositions.push({ ...col, pos });
  }

  const rows = [];
  let populated = 0;
  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const raw = {};
    let any = false;
    for (const col of columnPositions) {
      const v = row.getCell(col.pos).value;
      const text = cellText(v);
      raw[col.field] = text;
      if (text.trim() !== '') any = true;
    }
    if (!any) return; // formatting-only rows are ignored
    populated++;
    if (populated > MAX_DATA_ROWS) throw new Error(`Too many data rows (>${MAX_DATA_ROWS})`);
    rows.push({ rowNumber, raw, cells: columnPositions.map((c) => ({ field: c.field, value: row.getCell(c.pos).value })) });
  });

  return { sheetName: ws.name, rows, columnCount: columnPositions.length };
}

// ── main ────────────────────────────────────────────────────────────────────
async function main() {
  if (!fs.existsSync(FILE_PATH)) throw new Error(`Workbook not found: ${FILE_PATH}`);
  const ext = path.extname(FILE_PATH).toLowerCase();
  if (ext !== '.xlsx') throw new Error('Only .xlsx workbooks are supported');

  const fileBuf = fs.readFileSync(FILE_PATH);
  const fileHash = sha256(fileBuf);

  console.log(`Workbook: ${path.basename(FILE_PATH)}`);
  console.log(`SHA-256: ${fileHash}`);

  const { sheetName, rows } = await parseWorkbook(FILE_PATH);
  console.log(`Sheet "${sheetName}": ${rows.length} populated material lines`);

  // ── validate + reconcile each row ──
  const seenFingerprints = new Map();
  const exceptions = []; // { rowNumber, severity, code, message }
  const stats = {
    mrnSet: new Set(), mrnCounts: new Map(), missing: {}, zeroBill: 0,
    qtyRateComparable: 0, qtyRateMismatch: 0,
    billComparable: 0, billMismatch: 0, billMatchNoFreight: 0, billNoMatch: 0,
    billSum: 0, duplicateRows: [], ambiguousDates: [],
  };
  for (const key of ['qty', 'unit', 'rate', 'vendor', 'date', 'gateEntry', 'billNo']) stats.missing[key] = 0;

  const stagedRows = rows.map(({ rowNumber, raw, cells }) => {
    const issues = [];
    const addIssue = (severity, code, message) => {
      issues.push(code);
      exceptions.push({ rowNumber, severity, code, message });
    };

    const mrn = normText(raw.legacyMrnNo);
    if (mrn) {
      stats.mrnSet.add(mrn);
      stats.mrnCounts.set(mrn, (stats.mrnCounts.get(mrn) ?? 0) + 1);
    }

    const byField = Object.fromEntries(cells.map((c) => [c.field, c.value]));

    const { date, ambiguous } = parseReceiptDate(byField.receiptDateRaw);
    if (!raw.receiptDateRaw.trim()) {
      stats.missing.date++;
      addIssue('WARNING', 'MISSING_DATE', 'Receipt date is blank');
    } else if (ambiguous || !date) {
      stats.ambiguousDates.push({ rowNumber, raw: raw.receiptDateRaw });
      addIssue('WARNING', 'DATE_UNRESOLVED', `Date "${raw.receiptDateRaw}" needs human approval`);
    }

    const qty = cellNumber(byField.qty);
    const rate = cellNumber(byField.rate);
    const amount = cellNumber(byField.amount);
    const taxPercent = cellNumber(byField.taxPercent);
    const gstAmount = cellNumber(byField.gstAmount);
    const cgstAmount = cellNumber(byField.cgstAmount);
    const freightAmount = cellNumber(byField.freightAmount);
    const billAmount = cellNumber(byField.billAmount);

    if (qty === null) { stats.missing.qty++; addIssue('WARNING', 'MISSING_QTY', 'Quantity is blank'); }
    if (!raw.unitRaw.trim()) { stats.missing.unit++; addIssue('WARNING', 'MISSING_UNIT', 'Unit is blank'); }
    if (rate === null) { stats.missing.rate++; addIssue('WARNING', 'MISSING_RATE', 'Rate is blank'); }
    if (!raw.vendorRaw.trim()) { stats.missing.vendor++; addIssue('WARNING', 'MISSING_VENDOR', 'Vendor is blank'); }
    if (!raw.gateEntryNo.trim()) stats.missing.gateEntry++;
    if (!raw.billNo.trim()) stats.missing.billNo++;

    for (const [label, n] of [['QTY', qty], ['RATE', rate], ['T.AMOUNT', amount], ['BILL AMOUNT', billAmount], ['GST %', gstAmount], ['CGST', cgstAmount], ['FRIGHT', freightAmount], ['%', taxPercent]]) {
      if (Number.isNaN(n)) addIssue('ERROR', 'INVALID_NUMBER', `${label} is not numeric`);
    }

    if (billAmount === null || billAmount === 0) stats.zeroBill++;
    if (billAmount !== null && !Number.isNaN(billAmount)) stats.billSum += billAmount;

    // Financial reconciliation (diagnostic, ₹0.05 tolerance)
    if (qty !== null && rate !== null && amount !== null && ![qty, rate, amount].some(Number.isNaN)) {
      stats.qtyRateComparable++;
      if (Math.abs(qty * rate - amount) > TOLERANCE) {
        stats.qtyRateMismatch++;
        addIssue('WARNING', 'FIN_QTY_RATE_MISMATCH', `qty*rate=${(qty * rate).toFixed(2)} vs T.Amount=${amount}`);
      }
    }
    if (amount !== null && billAmount !== null && !Number.isNaN(amount) && !Number.isNaN(billAmount)) {
      stats.billComparable++;
      const withFreight = amount + (gstAmount || 0) + (cgstAmount || 0) + (freightAmount || 0);
      if (Math.abs(withFreight - billAmount) > TOLERANCE) {
        stats.billMismatch++;
        const noFreight = amount + (gstAmount || 0) + (cgstAmount || 0);
        if (Math.abs(noFreight - billAmount) <= TOLERANCE) {
          stats.billMatchNoFreight++;
          addIssue('WARNING', 'FIN_BILL_MATCH_NO_FREIGHT', `bill matches only without freight (${withFreight.toFixed(2)} vs ${billAmount})`);
        } else {
          stats.billNoMatch++;
          addIssue('WARNING', 'FIN_BILL_MISMATCH', `amount+taxes+freight=${withFreight.toFixed(2)} vs bill=${billAmount}`);
        }
      }
    }

    // Duplicate fingerprint (normalized content) - flagged, never silently dropped
    const fp = sha256([mrn, raw.receiptDateRaw, normText(raw.vendorRaw), normText(raw.descriptionRaw), raw.qty, raw.unitRaw, raw.amount, raw.billNo].join('|'));
    if (seenFingerprints.has(fp)) {
      const first = seenFingerprints.get(fp);
      stats.duplicateRows.push({ rowNumber, firstRow: first });
      addIssue('WARNING', 'DUPLICATE_CANDIDATE', `Same content as row ${first}`);
    } else {
      seenFingerprints.set(fp, rowNumber);
    }

    const hasError = exceptions.some((e) => e.rowNumber === rowNumber && e.severity === 'ERROR');

    return {
      id: newId('dmrrow'),
      rowNumber,
      rawJson: JSON.stringify(raw),
      legacyMrnNo: mrn || null,
      receiptDateRaw: raw.receiptDateRaw || null,
      receiptDateParsed: date,
      vehicleRaw: raw.vehicleRaw || null,
      gateEntryNo: raw.gateEntryNo || null,
      challanNo: raw.challanNo || null,
      billNo: raw.billNo || null,
      vendorRaw: raw.vendorRaw || null,
      descriptionRaw: raw.descriptionRaw || null,
      billingName: raw.billingName || null,
      materialName: raw.materialName || null,
      measurement: raw.measurement || null,
      unitRaw: raw.unitRaw || null,
      qty: decimalString(Number.isNaN(qty) ? null : qty),
      rate: rate === null ? null : (Number.isNaN(rate) ? null : rate.toFixed(6)),
      amount: decimalString(Number.isNaN(amount) ? null : amount),
      taxPercent: taxPercent === null ? null : (Number.isNaN(taxPercent) ? null : taxPercent.toFixed(4)),
      gstAmount: decimalString(Number.isNaN(gstAmount) ? null : gstAmount),
      cgstAmount: decimalString(Number.isNaN(cgstAmount) ? null : cgstAmount),
      freightAmount: decimalString(Number.isNaN(freightAmount) ? null : freightAmount),
      billAmount: decimalString(Number.isNaN(billAmount) ? null : billAmount),
      extraRaw: raw.extraRaw || null,
      remarkRaw: raw.remarkRaw || null,
      validationStatus: hasError ? 'ERROR' : issues.length ? 'WARNING' : 'VALID',
      issueCodes: issues.length ? [...new Set(issues)].join(',') : null,
      duplicateFingerprint: fp,
    };
  });

  // ── summary ──
  const multiLine = [...stats.mrnCounts.values()].filter((c) => c > 1).length;
  const maxLines = Math.max(0, ...stats.mrnCounts.values());
  const distinctVendors = new Set(rows.map((r) => String(r.raw.vendorRaw).trim()).filter(Boolean)).size;
  const distinctMaterials = new Set(rows.map((r) => String(r.raw.descriptionRaw).trim()).filter(Boolean)).size;
  const distinctUnits = new Set(rows.map((r) => String(r.raw.unitRaw).trim()).filter(Boolean)).size;

  console.log('── Summary ─────────────────────────────');
  console.log(`Lines: ${rows.length}`);
  console.log(`Distinct MRNs: ${stats.mrnSet.size} (multi-line MRNs: ${multiLine}, max lines per MRN: ${maxLines})`);
  console.log(`Distinct trimmed vendors/materials/units: ${distinctVendors}/${distinctMaterials}/${distinctUnits}`);
  console.log(`Missing qty/unit/rate/vendor/date/gate/bill: ${stats.missing.qty}/${stats.missing.unit}/${stats.missing.rate}/${stats.missing.vendor}/${stats.missing.date}/${stats.missing.gateEntry}/${stats.missing.billNo}`);
  console.log(`Zero bill totals: ${stats.zeroBill}`);
  console.log(`Bill Amount sum: ${stats.billSum.toFixed(2)}`);
  console.log(`Qty*Rate vs T.Amount: ${stats.qtyRateMismatch} of ${stats.qtyRateComparable} comparable differ`);
  console.log(`Bill reconciliation: ${stats.billMismatch} of ${stats.billComparable} comparable differ; ${stats.billMatchNoFreight} match without freight; ${stats.billNoMatch} match neither`);
  console.log(`Duplicate candidates beyond first: ${stats.duplicateRows.length}${stats.duplicateRows.length ? ' rows ' + stats.duplicateRows.map((d) => `${d.rowNumber}(first ${d.firstRow})`).join(', ') : ''}`);
  console.log(`Unresolved dates: ${stats.ambiguousDates.length}${stats.ambiguousDates.length ? ' at rows ' + stats.ambiguousDates.map((d) => d.rowNumber).join(', ') : ''}`);
  const counts = { VALID: 0, WARNING: 0, ERROR: 0 };
  stagedRows.forEach((r) => counts[r.validationStatus]++);
  console.log(`Validation: ${counts.VALID} valid / ${counts.WARNING} warning / ${counts.ERROR} error`);

  if (DRY_RUN) {
    console.log('Dry run - nothing written to the database.');
    return;
  }

  // ── persist ──
  const host = process.env.DB_HOST ?? '127.0.0.1';
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) throw new Error(`Refusing non-local host: ${host}`);

  const conn = await mysql.createConnection({
    host, port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER ?? 'root', password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME ?? 'stock_inventory_erp',
  });

  try {
    const [existing] = await conn.query(
      'SELECT id, status FROM dmr_import_batches WHERE companyId = ? AND fileSha256 = ?',
      [COMPANY_ID, fileHash]
    );
    if (existing.length) {
      console.log(`This workbook was already imported (batch ${existing[0].id}, status ${existing[0].status}). Nothing to do.`);
      return;
    }

    // Private copy of the original workbook.
    const storageRoot = path.resolve(ROOT, process.env.STORAGE_PATH ?? './storage');
    const dmrDir = path.join(storageRoot, 'dmr');
    fs.mkdirSync(dmrDir, { recursive: true });
    const storedPath = path.join(dmrDir, `${fileHash}.xlsx`);
    if (!fs.existsSync(storedPath)) fs.writeFileSync(storedPath, fileBuf, { mode: 0o600 });

    await conn.beginTransaction();
    const batchId = newId('dmrbatch');
    await conn.query(
      `INSERT INTO dmr_import_batches
         (id, companyId, fileName, fileSha256, filePath, fileSize, sheetCount, status, importMode,
          operatorId, operatorName, totalRows, validRows, warningRows, errorRows)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'VALIDATED', 'HISTORICAL_REGISTER_ONLY', ?, ?, ?, ?, ?, ?)`,
      [batchId, COMPANY_ID, path.basename(FILE_PATH), fileHash, `dmr/${fileHash}.xlsx`, fileBuf.length, 3,
       'cli', 'local-cli', stagedRows.length, counts.VALID, counts.WARNING, counts.ERROR]
    );

    const CHUNK = 200;
    for (let i = 0; i < stagedRows.length; i += CHUNK) {
      const chunk = stagedRows.slice(i, i + CHUNK);
      const cols = Object.keys(chunk[0]);
      const allCols = ['batchId', 'sheetName', ...cols];
      const placeholders = chunk.map(() => `(${allCols.map(() => '?').join(',')})`).join(',');
      const values = [];
      for (const r of chunk) {
        values.push(batchId, sheetName, ...cols.map((c) => r[c]));
      }
      await conn.query(
        `INSERT INTO dmr_import_rows (${allCols.join(',')}) VALUES ${placeholders}`,
        values
      );
    }

    // Exception rows (rowNumber -> staged row id)
    const byRowNumber = new Map(stagedRows.map((r) => [r.rowNumber, r.id]));
    if (exceptions.length) {
      const EX_CHUNK = 500;
      for (let i = 0; i < exceptions.length; i += EX_CHUNK) {
        const chunk = exceptions.slice(i, i + EX_CHUNK);
        const placeholders = chunk.map(() => '(?,?,?,?,?,?)').join(',');
        const values = [];
        for (const e of chunk) {
          values.push(newId('dmrexc'), batchId, byRowNumber.get(e.rowNumber) ?? null, e.severity, e.code, e.message);
        }
        await conn.query(
          `INSERT INTO dmr_import_exceptions (id, batchId, rowId, severity, code, message) VALUES ${placeholders}`,
          values
        );
      }
    }

    await conn.commit();
    console.log(`Imported batch ${batchId}: ${stagedRows.length} staged lines, ${exceptions.length} exceptions. Historical register only - no stock changes.`);
  } catch (err) {
    try { await conn.rollback(); } catch { /* ignore */ }
    throw err;
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('DMR IMPORT FAILED:', err.message);
  process.exit(1);
});
