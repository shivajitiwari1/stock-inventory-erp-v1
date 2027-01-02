'use client';

import { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import ExcelJS from 'exceljs';
import { FiAlertTriangle, FiCheckCircle, FiDatabase, FiFilePlus, FiRefreshCw, FiUploadCloud, FiX } from 'react-icons/fi';
import { DMR_COLUMNS, normHeader } from '@/lib/dmrColumns';

const MAX_BYTES = 4 * 1024 * 1024; // Vercel caps request bodies at 4.5 MB

interface ClientSheet { name: string; rows: number; headers: string[]; sample: string[][] }

interface PreviewColumn { field: string; label: string; header: string; mapped: boolean; required: boolean }

interface PreviewException { rowNumber: number; severity: string; code: string; message: string }

interface PreviewSummary {
  totalRows: number; validRows: number; warningRows: number; errorRows: number;
  distinctMrns: number; multiLineMrns: number; maxLinesPerMrn: number;
  distinctVendors: number; distinctMaterials: number;
  billSum: number; qtyRateMismatch: number; qtyRateComparable: number;
  billMismatch: number; billComparable: number; duplicateRows: number;
  existingDuplicateRows: number; ambiguousDates: number; exceptionCount: number;
  missing: Record<string, number>;
}

interface ServerPreview {
  fileName: string; fileSha256: string; fileSize: number; sheetName: string;
  headers: string[]; columns: PreviewColumn[];
  summary: PreviewSummary;
  exceptions: PreviewException[];
  exceptionTotal: number;
  sample: {
    rowNumber: number; legacyMrnNo: string | null; receiptDateParsed: string | null; vendorRaw: string | null;
    materialName: string | null; unitRaw: string | null; qty: string | null; rate: string | null;
    amount: string | null; billAmount: string | null; validationStatus: string; issueCodes: string | null;
  }[];
  duplicateBatch: { id: string; status: string; createdAt: string; totalRows: number } | null;
}

interface ImportResult {
  batchId: string; fileName: string; sheetName: string; totalRows: number; validRows: number;
  warningRows: number; errorRows: number; exceptionCount: number; importMode: string;
}

const money = (v: unknown) => '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const defaultMapping = (headers: string[]): Record<string, string> => {
  const byNorm = new Map(headers.map((h) => [normHeader(h), h]));
  const out: Record<string, string> = {};
  for (const col of DMR_COLUMNS) {
    const found = byNorm.get(normHeader(col.header));
    if (found) out[col.field] = found;
  }
  return out;
};

export default function DmrImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<ClientSheet[]>([]);
  const [active, setActive] = useState(0);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<ServerPreview | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<ImportResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const sheet = sheets[active];

  const clear = () => {
    setFile(null); setSheets([]); setError(''); setActive(0); setMapping({});
    setPreview(null); setImported(null); setConfirmOpen(false);
    if (inputRef.current) inputRef.current.value = '';
  };

  const parse = useCallback(async (next: File) => {
    setError('');
    setSheets([]);
    setActive(0);
    setMapping({});
    setPreview(null);
    setImported(null);
    if (!/\.xlsx$/i.test(next.name)) { setFile(null); setError('Only .xlsx workbooks are accepted.'); return; }
    if (next.size > MAX_BYTES) { setFile(null); setError(`File is larger than ${MAX_BYTES / 1024 / 1024} MB. Split the workbook before importing.`); return; }
    setFile(next);
    setBusy(true);
    try {
      const buffer = await next.arrayBuffer();
      const magic = new Uint8Array(buffer.slice(0, 4));
      if (!(magic[0] === 0x50 && magic[1] === 0x4b)) throw new Error('File content is not a valid Excel workbook.');
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);
      const parsed: ClientSheet[] = [];
      workbook.eachSheet((ws) => {
        const headers: string[] = [];
        const sample: string[][] = [];
        let rows = 0;
        ws.eachRow((row, rowNumber) => {
          const values = (row.values as unknown[]).slice(1).map((v) => {
            if (v == null) return '';
            if (typeof v === 'object' && 'result' in (v as object)) return String((v as { result?: unknown }).result ?? '');
            if (typeof v === 'object' && 'text' in (v as object)) return String((v as { text?: unknown }).text ?? '');
            return String(v);
          });
          if (!values.some((v) => v.trim() !== '')) return;
          rows++;
          if (rowNumber === 1) headers.push(...values);
          else if (sample.length < 6) sample.push(values);
        });
        if (rows > 0) parsed.push({ name: ws.name, rows, headers: headers.filter(Boolean), sample });
      });
      if (!parsed.length) throw new Error('The workbook has no populated worksheets.');
      setSheets(parsed);
      setMapping(defaultMapping(parsed[0].headers));
    } catch (e) {
      setFile(null);
      setError(e instanceof Error ? e.message : 'Could not read the workbook.');
    } finally {
      setBusy(false);
    }
  }, []);

  const switchSheet = (i: number) => {
    setActive(i);
    const s = sheets[i];
    if (s) { setMapping(defaultMapping(s.headers)); setPreview(null); }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const next = e.dataTransfer.files?.[0];
    if (next) parse(next);
  };

  const validate = async () => {
    if (!file || !sheet) return;
    setPreviewBusy(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('mode', 'preview');
      fd.append('sheet', sheet.name);
      fd.append('mapping', JSON.stringify(mapping));
      const res = await fetch('/api/dmr/import', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Validation failed (${res.status})`);
      setPreview(data as ServerPreview);
    } catch (e) {
      setPreview(null);
      setError(e instanceof Error ? e.message : 'Validation failed');
    } finally {
      setPreviewBusy(false);
    }
  };

  const runImport = async () => {
    if (!file || !sheet || !preview) return;
    setImporting(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('mode', 'commit');
      fd.append('sheet', sheet.name);
      fd.append('mapping', JSON.stringify(mapping));
      const res = await fetch('/api/dmr/import', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Import failed (${res.status})`);
      setImported(data as ImportResult);
      setPreview(null);
      setConfirmOpen(false);
      setSheets([]);
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed');
      setConfirmOpen(false);
    } finally {
      setImporting(false);
    }
  };

  const mappedCount = DMR_COLUMNS.filter((c) => mapping[c.field]).length;
  const requiredMissing = DMR_COLUMNS.filter((c) => c.required && !mapping[c.field]).map((c) => c.label);

  return (
    <div className="space-y-6">
      <div>
        <p className="erp-eyebrow"><FiUploadCloud className="h-3.5 w-3.5" /> DMR Register</p>
        <h1 className="erp-page-title">Import DMR</h1>
        <p className="erp-page-sub">Upload a DMR workbook, map its columns, validate it on the server, then confirm the import. Historical register only - stock is never changed.</p>
      </div>

      {imported && (
        <div className="erp-panel border-emerald-200 dark:border-emerald-400/20">
          <div className="erp-panel-body space-y-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
              <FiCheckCircle /> Import complete - batch {imported.batchId}
            </p>
            <p className="text-[13px] text-gray-500 dark:text-slate-400">
              {imported.fileName} · {imported.sheetName} · {imported.totalRows} rows ({imported.validRows} valid, {imported.warningRows} warning, {imported.errorRows} error) · {imported.exceptionCount} exceptions · {imported.importMode.replace(/_/g, ' ')}
            </p>
            <div className="flex flex-wrap gap-2 text-sm">
              <Link href="/dmr/import-history" className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700">Import history</Link>
              <Link href="/dmr" className="rounded-lg border border-gray-300 px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">Daily Material Register</Link>
              <Link href="/dmr/reconciliation" className="rounded-lg border border-gray-300 px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">Exceptions / reconciliation</Link>
            </div>
          </div>
        </div>
      )}

      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`erp-panel ${dragging ? 'ring-2 ring-blue-500/60' : ''}`}
      >
        <div className="erp-panel-body flex flex-col items-center gap-3 py-10 text-center">
          <span className="erp-empty-icon" style={{ marginBottom: 0 }}><FiFilePlus className="h-6 w-6" /></span>
          <p className="text-[15px] font-semibold text-gray-900 dark:text-slate-100">Drag and drop your DMR workbook</p>
          <p className="max-w-md text-[13px] text-gray-500 dark:text-slate-400">Excel .xlsx, up to {MAX_BYTES / 1024 / 1024} MB. Macros and formulas are never executed - only cached values are read.</p>
          <input ref={inputRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) parse(f); }} />
          <button onClick={() => inputRef.current?.click()} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Choose file</button>
          {file && <p className="text-xs text-gray-500 dark:text-slate-400">{file.name} · {(file.size / 1024).toFixed(1)} KB <button onClick={clear} className="ml-2 text-red-500 hover:underline">remove</button></p>}
        </div>
      </div>

      {error && <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-400/25 dark:bg-red-500/10 dark:text-red-300"><span className="flex items-center gap-2"><FiAlertTriangle /> {error}</span><button aria-label="Dismiss message" onClick={() => setError('')} className="shrink-0"><FiX /></button></div>}

      {busy && <div className="erp-panel"><div className="erp-panel-body text-sm text-gray-500 dark:text-slate-400">Reading workbook…</div></div>}

      {sheet && (
        <>
          {sheets.length > 1 && (
            <div className="erp-segmented">
              {sheets.map((s, i) => <button key={s.name} onClick={() => switchSheet(i)} className={`erp-seg ${i === active ? 'erp-seg-active' : ''}`}>{s.name} <span className="rounded-full bg-black/10 px-1.5 text-[10.5px] dark:bg-white/10">{s.rows}</span></button>)}
            </div>
          )}

          <div className="erp-panel">
            <div className="erp-panel-head">
              <div>
                <h2 className="erp-panel-title">Column mapping · {sheet.name}</h2>
                <p className="erp-panel-sub">{mappedCount} of {DMR_COLUMNS.length} DMR fields mapped. Fields marked * are required.</p>
              </div>
              <span className={`erp-pill ${requiredMissing.length ? 'erp-pill-warn' : 'erp-pill-good'}`}>{requiredMissing.length ? `${requiredMissing.length} required missing` : 'Ready to validate'}</span>
            </div>
            <div className="erp-panel-body grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {DMR_COLUMNS.map((col) => (
                <label key={col.field} className="flex flex-col gap-1 text-xs">
                  <span className="font-semibold text-gray-600 dark:text-slate-300">{col.label}{col.required && <span className="text-red-500"> *</span>}</span>
                  <select
                    value={mapping[col.field] ?? ''}
                    onChange={(e) => setMapping((m) => ({ ...m, [col.field]: e.target.value }))}
                    className="rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-xs dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100"
                  >
                    <option value="">Not mapped</option>
                    {sheet.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <div className="erp-panel-body flex flex-wrap items-center gap-3 border-t border-gray-100 pt-4 dark:border-white/[0.06]">
              <button onClick={validate} disabled={previewBusy || requiredMissing.length > 0} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                {previewBusy ? <FiRefreshCw className="animate-spin" /> : <FiCheckCircle />} {previewBusy ? 'Validating…' : 'Validate on server'}
              </button>
              {requiredMissing.length > 0 && <span className="text-xs text-amber-600 dark:text-amber-400">Map the required fields first: {requiredMissing.join(', ')}</span>}
            </div>
          </div>

          {preview && (
            <>
              <div className="erp-kpi-grid cols-4">
                <div className="erp-kpi erp-kpi-blue"><div className="erp-kpi-copy"><p className="erp-kpi-label">Rows</p><p className="erp-kpi-value">{preview.summary.totalRows}</p><p className="erp-kpi-sub">{preview.summary.distinctMrns} MRNs · {preview.summary.distinctVendors} suppliers</p></div></div>
                <div className="erp-kpi erp-kpi-green"><div className="erp-kpi-copy"><p className="erp-kpi-label">Valid</p><p className="erp-kpi-value">{preview.summary.validRows}</p><p className="erp-kpi-sub">No issues found</p></div></div>
                <div className="erp-kpi erp-kpi-amber"><div className="erp-kpi-copy"><p className="erp-kpi-label">Warnings</p><p className="erp-kpi-value">{preview.summary.warningRows}</p><p className="erp-kpi-sub">{preview.summary.duplicateRows} duplicate · {preview.summary.existingDuplicateRows} already imported</p></div></div>
                <div className="erp-kpi erp-kpi-violet"><div className="erp-kpi-copy"><p className="erp-kpi-label">Errors</p><p className="erp-kpi-value">{preview.summary.errorRows}</p><p className="erp-kpi-sub">{preview.summary.exceptionCount} exceptions total</p></div></div>
              </div>

              <div className="erp-panel">
                <div className="erp-panel-head">
                  <div><h2 className="erp-panel-title">Validation summary</h2><p className="erp-panel-sub">Server-side checks: required values, numeric fields, dates, financial reconciliation and duplicates.</p></div>
                  <span className="erp-chip">Bill total {money(preview.summary.billSum)}</span>
                </div>
                <div className="erp-panel-body grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-4">
                  <div><p className="text-gray-400">Qty × Rate vs amount</p><p className="font-semibold">{preview.summary.qtyRateMismatch} of {preview.summary.qtyRateComparable} differ</p></div>
                  <div><p className="text-gray-400">Bill reconciliation</p><p className="font-semibold">{preview.summary.billMismatch} of {preview.summary.billComparable} differ</p></div>
                  <div><p className="text-gray-400">Unresolved dates</p><p className="font-semibold">{preview.summary.ambiguousDates}</p></div>
                  <div><p className="text-gray-400">Multi-line MRNs</p><p className="font-semibold">{preview.summary.multiLineMrns} (max {preview.summary.maxLinesPerMrn})</p></div>
                  <div><p className="text-gray-400">Missing qty / rate / unit</p><p className="font-semibold">{preview.summary.missing?.qty ?? 0} / {preview.summary.missing?.rate ?? 0} / {preview.summary.missing?.unit ?? 0}</p></div>
                  <div><p className="text-gray-400">Missing date / vendor</p><p className="font-semibold">{preview.summary.missing?.date ?? 0} / {preview.summary.missing?.vendor ?? 0}</p></div>
                  <div><p className="text-gray-400">Distinct materials</p><p className="font-semibold">{preview.summary.distinctMaterials}</p></div>
                  <div><p className="text-gray-400">Workbook SHA-256</p><p className="font-mono font-semibold">{preview.fileSha256.slice(0, 16)}…</p></div>
                </div>
              </div>

              {preview.duplicateBatch && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-amber-300">
                  <p className="flex items-center gap-2 font-semibold"><FiAlertTriangle /> This workbook was already imported</p>
                  <p className="mt-1">Batch {preview.duplicateBatch.id} · status {preview.duplicateBatch.status} · {preview.duplicateBatch.totalRows} rows. Re-importing the same file is blocked.</p>
                </div>
              )}

              <div className="erp-panel">
                <div className="erp-panel-head">
                  <div><h2 className="erp-panel-title">Data preview</h2><p className="erp-panel-sub">First {preview.sample.length} rows after normalization.</p></div>
                  <span className="erp-chip">{preview.sheetName}</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="min-w-full">
                    <thead><tr>
                      <th className="px-4 py-3 text-center">Row</th><th className="px-4 py-3 text-left">MRN</th><th className="px-4 py-3 text-left">Date</th>
                      <th className="px-4 py-3 text-left">Supplier</th><th className="px-4 py-3 text-left">Material</th><th className="px-4 py-3 text-left">Unit</th>
                      <th className="px-4 py-3 text-center">Qty</th><th className="px-4 py-3 text-center">Rate</th><th className="px-4 py-3 text-center">Amount</th>
                      <th className="px-4 py-3 text-center">Bill</th><th className="px-4 py-3 text-left">Status</th>
                    </tr></thead>
                    <tbody>
                      {preview.sample.map((r) => (
                        <tr key={r.rowNumber}>
                          <td className="px-4 py-3 text-center text-sm tabular-nums text-gray-500 dark:text-slate-400">{r.rowNumber}</td>
                          <td className="px-4 py-3 text-sm font-semibold text-gray-900 dark:text-slate-100">{r.legacyMrnNo || '—'}</td>
                          <td className="px-4 py-3 text-sm text-gray-600 dark:text-slate-300">{r.receiptDateParsed || '—'}</td>
                          <td className="px-4 py-3 text-sm text-gray-600 dark:text-slate-300">{r.vendorRaw || '—'}</td>
                          <td className="px-4 py-3 text-sm text-gray-600 dark:text-slate-300">{r.materialName || '—'}</td>
                          <td className="px-4 py-3 text-sm text-gray-600 dark:text-slate-300">{r.unitRaw || '—'}</td>
                          <td className="px-4 py-3 text-center text-sm tabular-nums">{r.qty ?? '—'}</td>
                          <td className="px-4 py-3 text-center text-sm tabular-nums">{r.rate ?? '—'}</td>
                          <td className="px-4 py-3 text-center text-sm tabular-nums">{r.amount ?? '—'}</td>
                          <td className="px-4 py-3 text-center text-sm tabular-nums">{r.billAmount ?? '—'}</td>
                          <td className="px-4 py-3"><span className={`erp-pill ${r.validationStatus === 'VALID' ? 'erp-pill-good' : r.validationStatus === 'ERROR' ? 'erp-pill-bad' : 'erp-pill-warn'}`}>{r.validationStatus}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {preview.exceptions.length > 0 && (
                <div className="erp-panel">
                  <div className="erp-panel-head">
                    <div><h2 className="erp-panel-title">Exceptions</h2><p className="erp-panel-sub">Showing {preview.exceptions.length} of {preview.exceptionTotal}. Every exception is stored with the batch.</p></div>
                  </div>
                  <div className="max-h-80 overflow-auto">
                    <table className="min-w-full">
                      <thead><tr><th className="px-4 py-2.5 text-center">Row</th><th className="px-4 py-2.5 text-left">Severity</th><th className="px-4 py-2.5 text-left">Code</th><th className="px-4 py-2.5 text-left">Message</th></tr></thead>
                      <tbody>
                        {preview.exceptions.map((e, i) => (
                          <tr key={i}>
                            <td className="px-4 py-2.5 text-center text-xs tabular-nums text-gray-500 dark:text-slate-400">{e.rowNumber}</td>
                            <td className="px-4 py-2.5"><span className={`erp-pill ${e.severity === 'ERROR' ? 'erp-pill-bad' : 'erp-pill-warn'}`}>{e.severity}</span></td>
                            <td className="px-4 py-2.5 text-xs font-mono text-gray-600 dark:text-slate-300">{e.code}</td>
                            <td className="px-4 py-2.5 text-sm text-gray-600 dark:text-slate-300">{e.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="erp-panel">
                <div className="erp-panel-body flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[13px] text-gray-500 dark:text-slate-400">
                    {preview.duplicateBatch
                      ? 'This workbook cannot be imported again.'
                      : `Importing stages ${preview.summary.totalRows} rows in one transaction. You can review them in Import History, the register and the exceptions queue afterwards.`}
                  </p>
                  <button onClick={() => setConfirmOpen(true)} disabled={Boolean(preview.duplicateBatch)} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                    <FiDatabase /> Import {preview.summary.totalRows} rows
                  </button>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {confirmOpen && preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => !importing && setConfirmOpen(false)}>
          <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-800" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-gray-900 dark:text-slate-100">Confirm DMR import</h3>
            <p className="mt-2 text-sm text-gray-600 dark:text-slate-300">
              Import <strong>{preview.summary.totalRows}</strong> rows from <strong>{preview.fileName}</strong> ({preview.sheetName})?
            </p>
            <ul className="mt-3 space-y-1 text-sm text-gray-600 dark:text-slate-300">
              <li>{preview.summary.validRows} valid · {preview.summary.warningRows} warnings · <strong className={preview.summary.errorRows ? 'text-red-600' : ''}>{preview.summary.errorRows} errors</strong></li>
              <li>{preview.exceptionTotal} exceptions will be saved for review.</li>
              {preview.summary.errorRows > 0 && <li className="text-red-600">Rows with errors are staged with status ERROR and stay in the exceptions queue.</li>}
            </ul>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setConfirmOpen(false)} disabled={importing} className="rounded-lg bg-gray-100 px-3 py-2 text-sm font-semibold text-gray-700 dark:bg-slate-700 dark:text-slate-200">Cancel</button>
              <button onClick={runImport} disabled={importing} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {importing ? <FiRefreshCw className="animate-spin" /> : <FiCheckCircle />} {importing ? 'Importing…' : 'Import now'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
