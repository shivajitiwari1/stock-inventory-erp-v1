import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import crypto from 'crypto';
import path from 'path';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { tenantActor } from '@/lib/session';
import { documentKey, putObject, removeObject } from '@/lib/storage';
import { DMR_COLUMNS, normHeader } from '@/lib/dmrColumns';
import { isDmrExcelImportEnabled } from '@/lib/dmrImportAccess';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_DATA_ROWS = 10000;
const TOLERANCE = 0.05;
const IMPORT_MODE = 'HISTORICAL_REGISTER_ONLY';

const sha256 = (b: Buffer | string) => crypto.createHash('sha256').update(b).digest('hex');
const newId = (p: string) => `${p}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
const normText = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ');

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    const v = value as Record<string, unknown>;
    if (Array.isArray(v.richText)) return (v.richText as { text?: string }[]).map((r) => r.text ?? '').join('');
    if ('result' in v) return cellText(v.result); // cached formula value only - never evaluated
    if ('text' in v) return String(v.text);
    if ('error' in v) return '';
  }
  return String(value);
}

function cellNumber(value: unknown): number | null {
  const text = cellText(value).trim().replace(/,/g, '');
  if (text === '') return null; // blank is distinct from zero
  const n = Number(text);
  return Number.isFinite(n) ? n : NaN; // NaN marks an unparseable value
}

function decimalString(n: number | null, digits = 4): string | null {
  if (n === null || !Number.isFinite(n)) return null;
  return n.toFixed(digits);
}

function parseReceiptDate(value: unknown): { date: string | null; ambiguous: boolean } {
  if (value === null || value === undefined || cellText(value).trim() === '') return { date: null, ambiguous: false };
  if (value instanceof Date) return { date: value.toISOString().slice(0, 10), ambiguous: false };
  if (typeof value === 'number') {
    const ms = Math.round((value - 25569) * 86400 * 1000);
    return { date: new Date(ms).toISOString().slice(0, 10), ambiguous: false };
  }
  const text = String(value).trim();
  const m = text.match(/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{2,4})$/);
  if (!m) return { date: null, ambiguous: true };
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (m[3].length === 2) return { date: null, ambiguous: true }; // never guess the century
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return { date: null, ambiguous: true };
  }
  return { date: d.toISOString().slice(0, 10), ambiguous: false };
}

interface RawRow { rowNumber: number; raw: Record<string, string>; cells: Record<string, unknown> }
interface ExceptionRow { rowNumber: number; severity: 'WARNING' | 'ERROR'; code: string; message: string }

interface StagedRow {
  id: string; rowNumber: number; rawJson: string;
  legacyMrnNo: string | null; receiptDateRaw: string | null; receiptDateParsed: string | null;
  vehicleRaw: string | null; gateEntryNo: string | null; challanNo: string | null; billNo: string | null;
  vendorRaw: string | null; descriptionRaw: string | null; billingName: string | null; materialName: string | null;
  measurement: string | null; unitRaw: string | null;
  qty: string | null; rate: string | null; amount: string | null; taxPercent: string | null;
  gstAmount: string | null; cgstAmount: string | null; freightAmount: string | null; billAmount: string | null;
  extraRaw: string | null; remarkRaw: string | null;
  validationStatus: string; issueCodes: string | null; duplicateFingerprint: string;
}

interface MappingColumn { field: string; label: string; header: string; mapped: boolean; required: boolean }

function resolveMapping(headerIndex: Map<string, number>, override: Record<string, string> | null) {
  const mapping: Record<string, number> = {};
  const columns: MappingColumn[] = DMR_COLUMNS.map((col) => {
    const requested = override && typeof override[col.field] === 'string' && override[col.field].trim()
      ? override[col.field].trim()
      : col.header;
    const pos = headerIndex.get(normHeader(requested));
    if (pos) mapping[col.field] = pos;
    return { field: col.field, label: col.label, header: pos ? requested : '', mapped: Boolean(pos), required: Boolean(col.required) };
  });
  return { mapping, columns };
}

function parseSheet(ws: ExcelJS.Worksheet, mapping: Record<string, number>): RawRow[] {
  const rows: RawRow[] = [];
  let populated = 0;
  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const raw: Record<string, string> = {};
    const cells: Record<string, unknown> = {};
    let any = false;
    for (const [field, pos] of Object.entries(mapping)) {
      const cell = row.getCell(pos);
      // ExcelJS omits a cached numeric zero from the public formula value
      // object. The result getter retains it. Do not evaluate formulas or
      // substitute zero when the cached result is genuinely absent.
      const value = cell.type === ExcelJS.ValueType.Formula && cell.result === 0 ? 0 : cell.value;
      cells[field] = value;
      const text = cellText(value);
      raw[field] = text;
      if (text.trim() !== '') any = true;
    }
    if (!any) return; // formatting-only rows are ignored
    populated++;
    if (populated > MAX_DATA_ROWS) throw Object.assign(new Error(`Too many data rows (>${MAX_DATA_ROWS})`), { status: 400 });
    rows.push({ rowNumber, raw, cells });
  });
  return rows;
}

function stageRows(rows: RawRow[]) {
  const seen = new Map<string, number>();
  const exceptions: ExceptionRow[] = [];
  const missing: Record<string, number> = {};
  for (const key of ['qty', 'unit', 'rate', 'vendor', 'date', 'gateEntry', 'billNo', 'mrn']) missing[key] = 0;
  const stats = {
    mrnSet: new Set<string>(), mrnCounts: new Map<string, number>(), zeroBill: 0,
    qtyRateComparable: 0, qtyRateMismatch: 0, billComparable: 0, billMismatch: 0,
    billMatchNoFreight: 0, billNoMatch: 0, billSum: 0, duplicateRows: 0, ambiguousDates: 0,
  };

  const staged: StagedRow[] = rows.map(({ rowNumber, raw, cells }) => {
    const issues: string[] = [];
    const addIssue = (severity: 'WARNING' | 'ERROR', code: string, message: string) => {
      issues.push(code);
      exceptions.push({ rowNumber, severity, code, message });
    };

    const mrn = normText(raw.legacyMrnNo);
    if (mrn) { stats.mrnSet.add(mrn); stats.mrnCounts.set(mrn, (stats.mrnCounts.get(mrn) ?? 0) + 1); }
    else { missing.mrn++; addIssue('WARNING', 'MISSING_MRN', 'MRN number is blank'); }

    const { date, ambiguous } = parseReceiptDate(cells.receiptDateRaw);
    if (!String(raw.receiptDateRaw ?? '').trim()) { missing.date++; addIssue('WARNING', 'MISSING_DATE', 'Receipt date is blank'); }
    else if (ambiguous || !date) { stats.ambiguousDates++; addIssue('WARNING', 'DATE_UNRESOLVED', `Date "${raw.receiptDateRaw}" needs human approval`); }

    const qty = cellNumber(cells.qty);
    const rate = cellNumber(cells.rate);
    const amount = cellNumber(cells.amount);
    const taxPercent = cellNumber(cells.taxPercent);
    const gstAmount = cellNumber(cells.gstAmount);
    const cgstAmount = cellNumber(cells.cgstAmount);
    const freightAmount = cellNumber(cells.freightAmount);
    const billAmount = cellNumber(cells.billAmount);

    if (qty === null) { missing.qty++; addIssue('WARNING', 'MISSING_QTY', 'Quantity is blank'); }
    if (!String(raw.unitRaw ?? '').trim()) { missing.unit++; addIssue('WARNING', 'MISSING_UNIT', 'Unit is blank'); }
    if (rate === null) { missing.rate++; addIssue('WARNING', 'MISSING_RATE', 'Rate is blank'); }
    if (!String(raw.vendorRaw ?? '').trim()) { missing.vendor++; addIssue('WARNING', 'MISSING_VENDOR', 'Vendor is blank'); }
    if (!String(raw.gateEntryNo ?? '').trim()) missing.gateEntry++;
    if (!String(raw.billNo ?? '').trim()) missing.billNo++;

    for (const [label, n] of [['QTY', qty], ['RATE', rate], ['T.AMOUNT', amount], ['BILL AMOUNT', billAmount], ['GST %', gstAmount], ['CGST', cgstAmount], ['FRIGHT', freightAmount], ['%', taxPercent]] as [string, number | null][]) {
      if (Number.isNaN(n)) addIssue('ERROR', 'INVALID_NUMBER', `${label} is not numeric`);
    }

    if (billAmount === null || billAmount === 0) stats.zeroBill++;
    if (billAmount !== null && !Number.isNaN(billAmount)) stats.billSum += billAmount;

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

    const fp = sha256([mrn, raw.receiptDateRaw, normText(raw.vendorRaw), normText(raw.descriptionRaw), raw.qty, raw.unitRaw, raw.amount, raw.billNo].join('|'));
    if (seen.has(fp)) {
      stats.duplicateRows++;
      addIssue('WARNING', 'DUPLICATE_CANDIDATE', `Same content as row ${seen.get(fp)}`);
    } else {
      seen.set(fp, rowNumber);
    }

    const hasError = exceptions.some((e) => e.rowNumber === rowNumber && e.severity === 'ERROR');
    return {
      id: newId('dmrrow'), rowNumber, rawJson: JSON.stringify(raw),
      legacyMrnNo: mrn || null, receiptDateRaw: raw.receiptDateRaw || null, receiptDateParsed: date,
      vehicleRaw: raw.vehicleRaw || null, gateEntryNo: raw.gateEntryNo || null, challanNo: raw.challanNo || null, billNo: raw.billNo || null,
      vendorRaw: raw.vendorRaw || null, descriptionRaw: raw.descriptionRaw || null, billingName: raw.billingName || null,
      materialName: raw.materialName || null, measurement: raw.measurement || null, unitRaw: raw.unitRaw || null,
      qty: decimalString(qty), rate: rate === null ? null : decimalString(rate, 6), amount: decimalString(amount),
      taxPercent: decimalString(taxPercent), gstAmount: decimalString(gstAmount), cgstAmount: decimalString(cgstAmount),
      freightAmount: decimalString(freightAmount), billAmount: decimalString(billAmount),
      extraRaw: raw.extraRaw || null, remarkRaw: raw.remarkRaw || null,
      validationStatus: hasError ? 'ERROR' : issues.length ? 'WARNING' : 'VALID',
      issueCodes: issues.length ? [...new Set(issues)].join(',') : null,
      duplicateFingerprint: fp,
    };
  });

  const counts = { VALID: 0, WARNING: 0, ERROR: 0 } as Record<string, number>;
  staged.forEach((r) => counts[r.validationStatus]++);
  const multiLine = [...stats.mrnCounts.values()].filter((c) => c > 1).length;
  const maxLines = Math.max(0, ...stats.mrnCounts.values());
  const distinctVendors = new Set(rows.map((r) => normText(r.raw.vendorRaw)).filter(Boolean)).size;
  const distinctMaterials = new Set(rows.map((r) => normText(r.raw.materialName)).filter(Boolean)).size;

  return {
    staged, exceptions,
    summary: {
      totalRows: staged.length, validRows: counts.VALID, warningRows: counts.WARNING, errorRows: counts.ERROR,
      distinctMrns: stats.mrnSet.size, multiLineMrns: multiLine, maxLinesPerMrn: maxLines,
      distinctVendors, distinctMaterials, missing, zeroBill: stats.zeroBill, billSum: stats.billSum,
      qtyRateComparable: stats.qtyRateComparable, qtyRateMismatch: stats.qtyRateMismatch,
      billComparable: stats.billComparable, billMismatch: stats.billMismatch,
      billMatchNoFreight: stats.billMatchNoFreight, billNoMatch: stats.billNoMatch,
      duplicateRows: stats.duplicateRows, ambiguousDates: stats.ambiguousDates,
      exceptionCount: exceptions.length,
    },
  };
}

/** Mark rows whose exact content was already imported by an earlier batch of this company. */
async function markExistingDuplicates(companyId: string, staged: StagedRow[], exceptions: ExceptionRow[]) {
  const mrns = [...new Set(staged.map((r) => r.legacyMrnNo).filter((v): v is string => Boolean(v)))];
  if (!mrns.length) return 0;
  const existing = new Set<string>();
  const CHUNK = 400;
  for (let i = 0; i < mrns.length; i += CHUNK) {
    const chunk = mrns.slice(i, i + CHUNK);
    const rows = await d1Query<{ fp: string }>(
      `SELECT DISTINCT r.duplicateFingerprint AS fp
       FROM dmr_import_rows r JOIN dmr_import_batches b ON b.id = r.batchId
       WHERE b.companyId = ? AND r.legacyMrnNo IN (${chunk.map(() => '?').join(',')})`,
      [companyId, ...chunk]
    ).catch(() => []);
    for (const row of rows) existing.add(row.fp);
  }
  let count = 0;
  for (const row of staged) {
    if (!existing.has(row.duplicateFingerprint)) continue;
    count++;
    exceptions.push({ rowNumber: row.rowNumber, severity: 'WARNING', code: 'DUPLICATE_EXISTING', message: 'Same content already imported in a previous batch' });
    row.issueCodes = [row.issueCodes, 'DUPLICATE_EXISTING'].filter(Boolean).join(',');
    if (row.validationStatus === 'VALID') row.validationStatus = 'WARNING';
  }
  return count;
}

async function readWorkbook(file: File, sheetName: string | null, override: Record<string, string> | null) {
  const ext = path.extname(file.name).toLowerCase();
  if (ext !== '.xlsx') throw Object.assign(new Error('Only .xlsx workbooks are supported'), { status: 400 });
  if (file.size <= 0 || file.size > MAX_FILE_BYTES) throw Object.assign(new Error(`File must be between 1 byte and ${MAX_FILE_BYTES / 1024 / 1024} MB`), { status: 400 });

  const buf = Buffer.from(await file.arrayBuffer());
  if (!(buf[0] === 0x50 && buf[1] === 0x4b)) throw Object.assign(new Error('File content is not a valid .xlsx workbook'), { status: 400 });

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as Parameters<ExcelJS.Workbook['xlsx']['load']>[0]);
  if (!wb.worksheets.length) throw Object.assign(new Error('Workbook has no sheets'), { status: 400 });

  const ws = (sheetName && wb.worksheets.find((w) => w.name === sheetName)) || wb.worksheets[0];

  const headerIndex = new Map<string, number>();
  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const key = normHeader(cellText(cell.value));
    if (!key) return;
    if (headerIndex.has(key)) throw Object.assign(new Error(`Duplicate header "${key}" at column ${colNumber}`), { status: 400 });
    headerIndex.set(key, colNumber);
  });
  if (!headerIndex.size) throw Object.assign(new Error('Header row is empty - expected column names in row 1'), { status: 400 });

  const { mapping, columns } = resolveMapping(headerIndex, override);
  const missingRequired = columns.filter((c) => c.required && !c.mapped).map((c) => c.label);
  if (missingRequired.length) throw Object.assign(new Error(`Required columns not mapped: ${missingRequired.join(', ')}`), { status: 400 });

  const rawRows = parseSheet(ws, mapping);
  if (!rawRows.length) throw Object.assign(new Error('The workbook has no populated data rows'), { status: 400 });

  return { buf, ws, wb, columns, headers: [...headerIndex.keys()], rawRows };
}

async function runPOST(request: NextRequest) {
  try {
    const ctx = await tenantActor(request);
    if (!isDmrExcelImportEnabled(ctx.modules)) {
      return NextResponse.json({ error: 'DMR Excel Import is not enabled for this company' }, { status: 403 });
    }
    const user = await getAuthUser(request);
    requirePermission(user, 'dmr', 'import');
    const formData = await request.formData();
    const mode = String(formData.get('mode') ?? 'preview');
    requirePermission(user, 'dmr', mode === 'commit' ? 'edit' : 'view');

    const file = formData.get('file') as File | null;
    if (!file) return NextResponse.json({ error: 'Missing workbook file' }, { status: 400 });
    const sheet = String(formData.get('sheet') ?? '') || null;
    let override: Record<string, string> | null = null;
    const mappingRaw = formData.get('mapping');
    if (typeof mappingRaw === 'string' && mappingRaw.trim()) {
      try { override = JSON.parse(mappingRaw) as Record<string, string>; } catch { return NextResponse.json({ error: 'Invalid column mapping' }, { status: 400 }); }
      if (!override || typeof override !== 'object' || Array.isArray(override)) return NextResponse.json({ error: 'Invalid column mapping' }, { status: 400 });
    }

    const { buf, ws, wb, columns, headers, rawRows } = await readWorkbook(file, sheet, override);
    const fileHash = sha256(buf);

    const [duplicateBatch] = await d1Query<{ id: string; status: string; createdAt: string; totalRows: number }>(
      'SELECT id, status, createdAt, totalRows FROM dmr_import_batches WHERE companyId = ? AND fileSha256 = ?',
      [user.companyId, fileHash]
    );

    const { staged, exceptions, summary } = stageRows(rawRows);
    const existingDuplicateRows = await markExistingDuplicates(user.companyId, staged, exceptions);
    const errorCount = staged.filter((r) => r.validationStatus === 'ERROR').length;
    const warningCount = staged.filter((r) => r.validationStatus === 'WARNING').length;
    const validCount = staged.filter((r) => r.validationStatus === 'VALID').length;

    if (mode !== 'commit') {
      return NextResponse.json({
        mode: 'preview', fileName: file.name, fileSha256: fileHash, fileSize: buf.length,
        sheetName: ws.name, sheets: wb.worksheets.map((w) => w.name), headers, columns,
        summary: { ...summary, validRows: validCount, warningRows: warningCount, errorRows: errorCount, existingDuplicateRows },
        exceptions: exceptions.slice(0, 200),
        exceptionTotal: exceptions.length,
        sample: staged.slice(0, 8).map((r) => ({
          rowNumber: r.rowNumber, legacyMrnNo: r.legacyMrnNo, receiptDateParsed: r.receiptDateParsed,
          vendorRaw: r.vendorRaw, materialName: r.materialName, unitRaw: r.unitRaw, qty: r.qty, rate: r.rate,
          amount: r.amount, billAmount: r.billAmount, validationStatus: r.validationStatus, issueCodes: r.issueCodes,
        })),
        duplicateBatch: duplicateBatch ?? null,
      });
    }

    if (duplicateBatch) {
      return NextResponse.json({ error: `This workbook was already imported (batch ${duplicateBatch.id})` }, { status: 409 });
    }

    // Keep the original workbook privately, scoped to the company.
    const key = documentKey(user.companyId, 'dmr', file.name);
    await putObject(key, buf, '.xlsx');

    let result: { batchId: string };
    try {
      result = await withTransaction(async (conn) => {
        const [dup] = await conn.query<Record<string, unknown>[]>(
          'SELECT id FROM dmr_import_batches WHERE companyId = ? AND fileSha256 = ?',
          [user.companyId, fileHash]
        );
        if (dup.length) throw Object.assign(new Error('This workbook was already imported'), { status: 409 });

        const batchId = newId('dmrbatch');
        await conn.query(
          `INSERT INTO dmr_import_batches
             (id, companyId, fileName, fileSha256, filePath, fileSize, sheetCount, status, importMode,
              operatorId, operatorName, totalRows, validRows, warningRows, errorRows)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'VALIDATED', ?, ?, ?, ?, ?, ?, ?)`,
          [batchId, user.companyId, file.name, fileHash, key, buf.length, wb.worksheets.length, IMPORT_MODE,
           user.id, user.name, staged.length, validCount, warningCount, errorCount]
        );

        const CHUNK = 200;
        for (let i = 0; i < staged.length; i += CHUNK) {
          const chunk = staged.slice(i, i + CHUNK);
          const cols = Object.keys(chunk[0]);
          const allCols = ['batchId', 'sheetName', ...cols];
          const placeholders = chunk.map(() => `(${allCols.map(() => '?').join(',')})`).join(',');
          const values: unknown[] = [];
          for (const r of chunk) values.push(batchId, ws.name, ...cols.map((c) => (r as unknown as Record<string, unknown>)[c]));
          await conn.query(`INSERT INTO dmr_import_rows (${allCols.join(',')}) VALUES ${placeholders}`, values);
        }

        const byRowNumber = new Map(staged.map((r) => [r.rowNumber, r.id]));
        const EX_CHUNK = 400;
        for (let i = 0; i < exceptions.length; i += EX_CHUNK) {
          const chunk = exceptions.slice(i, i + EX_CHUNK);
          const placeholders = chunk.map(() => '(?,?,?,?,?,?)').join(',');
          const values: unknown[] = [];
          for (const e of chunk) values.push(newId('dmrexc'), batchId, byRowNumber.get(e.rowNumber) ?? null, e.severity, e.code, e.message);
          await conn.query(`INSERT INTO dmr_import_exceptions (id, batchId, rowId, severity, code, message) VALUES ${placeholders}`, values);
        }

        const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
        await conn.query(
          `INSERT INTO audit_logs (id, action, entityType, entityId, userId, userName, timestamp, ipAddress, details, companyId)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId('aud'), 'DMR_IMPORT', 'dmr_import_batch', batchId, user.id, user.name, new Date().toISOString(), ip,
            JSON.stringify({ batchId, fileName: file.name, fileSha256: fileHash, totalRows: staged.length, validRows: validCount, warningRows: warningCount, errorRows: errorCount, exceptions: exceptions.length }),
            user.companyId]
        );
        return { batchId };
      });
    } catch (e) {
      await removeObject(key).catch(() => {});
      throw e;
    }

    return NextResponse.json({
      mode: 'commit', batchId: result.batchId, fileName: file.name, fileSha256: fileHash, sheetName: ws.name,
      totalRows: staged.length, validRows: validCount, warningRows: warningCount, errorRows: errorCount,
      exceptionCount: exceptions.length, importMode: IMPORT_MODE,
    }, { status: 201 });
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const POST = tenantHandler(runPOST);
