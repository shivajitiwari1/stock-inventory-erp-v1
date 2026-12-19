'use client';

import { useCallback, useRef, useState } from 'react';
import ExcelJS from 'exceljs';
import { FiAlertTriangle, FiCheckCircle, FiFilePlus, FiUploadCloud, FiX } from 'react-icons/fi';

const MAX_BYTES = 12 * 1024 * 1024;
const KNOWN_HEADERS: Record<string, string> = {
  'mrn no': 'MRN No', 'date': 'Receipt date', 'vehicle no': 'Vehicle', 'gate entry no': 'Gate entry',
  'challan no': 'Challan', 'bill no': 'Bill No', 'name of the vendors': 'Supplier',
  'materials description': 'Material description', 'billing name': 'Billing name', 'materials name': 'Material name',
  'measurement': 'Measurement', 'unit': 'Unit', 'qty': 'Quantity', 'rate': 'Rate', 't.amount': 'Line amount',
  '%': 'Tax component %', 'gst %': 'GST amount', 'cgst': 'CGST', 'fright charge': 'Freight',
  'bill amounts': 'Bill amount', 'column1': 'Extra column', 'remark': 'Remark',
};

interface PreviewSheet { name: string; rows: number; headers: string[]; sample: string[][]; mapped: Array<[string, string]> }

export default function DmrImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<PreviewSheet[]>([]);
  const [active, setActive] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const clear = () => { setFile(null); setSheets([]); setError(''); setActive(0); if (inputRef.current) inputRef.current.value = ''; };

  const parse = useCallback(async (next: File) => {
    setError('');
    setSheets([]);
    setActive(0);
    if (!/\.xlsx?$/i.test(next.name)) { setFile(null); setError('Only .xlsx or .xls files are accepted.'); return; }
    if (next.size > MAX_BYTES) { setFile(null); setError('File is larger than 12 MB. Split the workbook before importing.'); return; }
    setFile(next);
    setBusy(true);
    try {
      const buffer = await next.arrayBuffer();
      const magic = new Uint8Array(buffer.slice(0, 4));
      const isZip = magic[0] === 0x50 && magic[1] === 0x4b;
      const isOle = magic[0] === 0xd0 && magic[1] === 0xcf;
      if (!isZip && !isOle) throw new Error('File content is not a valid Excel workbook.');
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);
      const parsed: PreviewSheet[] = [];
      workbook.eachSheet(sheet => {
        const headers: string[] = [];
        const sample: string[][] = [];
        let rows = 0;
        sheet.eachRow((row, rowNumber) => {
          const values = (row.values as unknown[]).slice(1).map(v => {
            if (v == null) return '';
            if (typeof v === 'object' && 'result' in (v as object)) return String((v as { result?: unknown }).result ?? '');
            if (typeof v === 'object' && 'text' in (v as object)) return String((v as { text?: unknown }).text ?? '');
            return String(v);
          });
          const hasData = values.some(v => v.trim() !== '');
          if (!hasData) return;
          rows++;
          if (rowNumber === 1) headers.push(...values);
          else if (sample.length < 6) sample.push(values);
        });
        const mapped = headers
          .map((h) => [h, KNOWN_HEADERS[h.trim().toLowerCase()]] as [string, string | undefined])
          .filter((pair): pair is [string, string] => Boolean(pair[1]))
          .map(([h, k]) => [h, k] as [string, string]);
        if (rows > 0) parsed.push({ name: sheet.name, rows, headers: headers.filter(Boolean), sample, mapped });
      });
      if (!parsed.length) throw new Error('The workbook has no populated worksheets.');
      setSheets(parsed);
      setActive(0);
    } catch (e) {
      setFile(null);
      setError(e instanceof Error ? e.message : 'Could not read the workbook.');
    } finally {
      setBusy(false);
    }
  }, []);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const next = e.dataTransfer.files?.[0];
    if (next) parse(next);
  };
  const sheet = sheets[active];

  return (
    <div className="space-y-6">
      <div>
        <p className="erp-eyebrow"><FiUploadCloud className="h-3.5 w-3.5" /> DMR Register</p>
        <h1 className="erp-page-title">Import DMR</h1>
        <p className="erp-page-sub">Preview a DMR workbook safely in your browser. Nothing is written until the server-side import is confirmed.</p>
      </div>

      <div
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`erp-panel ${dragging ? 'ring-2 ring-blue-500/60' : ''}`}
      >
        <div className="erp-panel-body flex flex-col items-center gap-3 py-10 text-center">
          <span className="erp-empty-icon" style={{ marginBottom: 0 }}><FiFilePlus className="h-6 w-6" /></span>
          <p className="text-[15px] font-semibold text-gray-900 dark:text-slate-100">Drag and drop your DMR workbook</p>
          <p className="max-w-md text-[13px] text-gray-500 dark:text-slate-400">Excel .xlsx or .xls, up to 12 MB. Macros and formulas are never executed - only cached values are read.</p>
          <input ref={inputRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) parse(f); }} />
          <button onClick={() => inputRef.current?.click()} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Choose file</button>
          {file && <p className="text-xs text-gray-500 dark:text-slate-400">{file.name} · {(file.size / 1024).toFixed(1)} KB</p>}
        </div>
      </div>

      {error && <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-400/25 dark:bg-red-500/10 dark:text-red-300"><span className="flex items-center gap-2"><FiAlertTriangle /> {error}</span><button onClick={clear} className="shrink-0"><FiX /></button></div>}

      {busy && <div className="erp-panel"><div className="erp-panel-body text-sm text-gray-500 dark:text-slate-400">Reading workbook…</div></div>}

      {sheet && (
        <>
          <div className="erp-segmented">
            {sheets.map((s, i) => <button key={s.name} onClick={() => setActive(i)} className={`erp-seg ${i === active ? 'erp-seg-active' : ''}`}>{s.name} <span className="rounded-full bg-black/10 px-1.5 text-[10.5px] dark:bg-white/10">{s.rows}</span></button>)}
          </div>

          <div className="erp-panel">
            <div className="erp-panel-head">
              <div><h2 className="erp-panel-title">Column mapping · {sheet.name}</h2><p className="erp-panel-sub">{sheet.mapped.length} of {sheet.headers.length} columns recognized by header text</p></div>
              <span className={`erp-pill ${sheet.headers.length - sheet.mapped.length ? 'erp-pill-warn' : 'erp-pill-good'}`}>{sheet.headers.length - sheet.mapped.length} unmapped</span>
            </div>
            <div className="erp-panel-body"><div className="erp-detail-grid">
              {sheet.headers.map((h, i) => {
                const known = sheet.mapped.find(([src]) => src === h);
                return <div key={h + i} className="erp-detail-tile"><span className="erp-detail-label">{h || `Column ${i + 1}`}</span><div className="erp-detail-value">{known ? known[1] : 'Not mapped'}</div></div>;
              })}
            </div></div>
          </div>

          <div className="erp-panel">
            <div className="erp-panel-head"><h2 className="erp-panel-title">Data preview</h2><span className="erp-chip">{sheet.rows} populated rows</span></div>
            <div className="overflow-x-auto">
              <table className="min-w-full">
                <thead><tr>{sheet.headers.map((h, i) => <th key={h + i} className="px-4 py-3 text-left whitespace-nowrap">{h || `Column ${i + 1}`}</th>)}</tr></thead>
                <tbody>{sheet.sample.map((row, ri) => <tr key={ri}>{sheet.headers.map((_, ci) => <td key={ci} className="px-4 py-3 text-sm whitespace-nowrap text-gray-700 dark:text-slate-300">{row[ci] || '—'}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </div>

          <div className="erp-panel"><div className="erp-panel-body flex items-start gap-3">
            <span className="erp-empty-icon shrink-0" style={{ marginBottom: 0 }}><FiCheckCircle className="h-5 w-5" /></span>
            <div>
              <p className="text-sm font-semibold text-gray-900 dark:text-slate-100">Preview only</p>
              <p className="mt-1 text-[13px] leading-relaxed text-gray-500 dark:text-slate-400">Staging and validation run server-side so the workbook hash, idempotency and exception records are authoritative. Check the preview, then run the staging import with the operator script. Imported batches appear under Import History.</p>
            </div>
          </div></div>
        </>
      )}
    </div>
  );
}
