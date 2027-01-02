'use client';
import { MAX_UPLOAD_MB, prepareUpload } from '@/lib/prepareUpload';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FiUpload, FiRefreshCw, FiSave, FiCheckCircle, FiX, FiAlertTriangle } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface OcrDocRow {
  id: string; fileName: string; mimeType: string; sizeBytes: number; docType: string | null;
  status: string; pages: number; confidence: string | null; errorText: string | null;
  uploadedByName: string | null; reviewedAt: string | null; createdAt: string; jobStatus: string | null;
}
interface Field { value: string; confidence: number; lowConfidence: boolean }
interface Line {
  description: string; quantity: number | null; unit: string | null; rate: number | null;
  amount: number | null; confidence: number; lowConfidence: boolean;
}
interface Extracted { docTypeGuess: string | null; fields: Record<string, Field>; lines: Line[]; pageConfidence: number }
interface OcrDetail extends OcrDocRow {
  extracted: Extracted | null; url: string; jobError: string | null;
  progress: number | null; attempts: number | null; maxAttempts: number | null;
  corrections: { fieldKey: string; oldValue: string; newValue: string; correctedAt: string }[];
}
interface Option { id: string; name: string }

const FIELD_LABELS: Record<string, string> = {
  mrnNo: 'MRN No', grnNo: 'GRN No', poNo: 'Purchase Order No', invoiceNo: 'Bill / Invoice No',
  challanNo: 'Challan No', gateEntryNo: 'Gate Entry No', storeEntryNo: 'Store Entry No',
  vehicleNo: 'Vehicle No', gstin: 'GSTIN', documentDate: 'Document Date',
  supplierName: 'Supplier / Party', projectName: 'Project', warehouse: 'Warehouse', totalAmount: 'Total Amount',
};

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100 w-full';

const STATUS_STYLES: Record<string, string> = {
  QUEUED: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
  PROCESSING: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  REVIEW_REQUIRED: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  COMPLETED: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  FAILED: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  CANCELLED: 'bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-400',
};

const formatBytes = (b: number) => (b > 1024 * 1024 ? `${(b / (1024 * 1024)).toFixed(1)} MB` : `${(b / 1024).toFixed(0)} KB`);

export default function OcrPage() {
  const { canDo } = useAuth();
  const [rows, setRows] = useState<OcrDocRow[]>([]);
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [message, setMessage] = useState('');
  const [detail, setDetail] = useState<OcrDetail | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [lines, setLines] = useState<Line[]>([]);
  const [uploading, setUploading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [docType, setDocType] = useState('MRN');
  const [dragging, setDragging] = useState(false);
  const [suppliers, setSuppliers] = useState<Option[]>([]);
  const [products, setProducts] = useState<Option[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setPageLoadError(false);
    try {
      const res = await fetch('/api/ocr/documents?pageSize=50');
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
    } catch { setPageLoadError(true); } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const detailId = detail?.id;
  const detailActive = !!detail && (
    ['QUEUED', 'PROCESSING'].includes(detail.status) ||
    ['PENDING', 'PROCESSING'].includes(String(detail.jobStatus ?? ''))
  );

  // Poll the open document while OCR is queued or running.
  useEffect(() => {
    if (!detailId || !detailActive) return;
    const timer = setInterval(async () => {
      const res = await fetch(`/api/ocr/documents/${detailId}`);
      if (!res.ok) return;
      const data: OcrDetail = await res.json();
      setDetail(data);
      if (data.extracted) {
        setFields(Object.fromEntries(Object.entries(data.extracted.fields ?? {}).map(([k, f]) => [k, f.value])));
      }
      if (!['QUEUED', 'PROCESSING'].includes(data.status)) load();
    }, 2500);
    return () => clearInterval(timer);
  }, [detailId, detailActive, load]);

  const processNow = async () => {
    if (!detail) return;
    setProcessing(true);
    setMessage('');
    try {
      if (detail.status === 'FAILED') {
        const requeue = await fetch(`/api/ocr/documents/${detail.id}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'reprocess' }),
        });
        if (!requeue.ok) {
          const err = await requeue.json().catch(() => ({}));
          setMessage(err.error ?? 'Could not requeue this document.');
          return;
        }
      }
      const res = await fetch('/api/ocr/process', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ documentId: detail.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMessage(data.error ?? 'Processing failed'); return; }
      const result = data.results?.[0];
      if (!result) setMessage(data.message ?? 'Nothing to process.');
      else if (result.status === 'FAILED') setMessage(`OCR failed: ${result.error ?? 'unknown error'}`);
      else if (result.status === 'RETRY_QUEUED') setMessage(`OCR attempt failed - queued for retry. ${result.error ?? ''}`);
      else if (result.status === 'CANCELLED') setMessage('Document was cancelled during processing.');
      else setMessage('OCR finished. Review the extracted data below.');
      const fresh: OcrDetail | null = await fetch(`/api/ocr/documents/${detail.id}`).then((r) => (r.ok ? r.json() : null));
      if (fresh) {
        setDetail(fresh);
        if (fresh.extracted) setFields(Object.fromEntries(Object.entries(fresh.extracted.fields ?? {}).map(([k, f]) => [k, f.value])));
      }
      load();
    } finally {
      setProcessing(false);
    }
  };

  const upload = async (files: FileList | File[] | null) => {
    const picked = files?.[0];
    if (!picked) return;
    setUploading(true); setMessage('');
    try {
      const file = await prepareUpload(picked);
      const fd = new FormData();
      fd.append('file', file);
      fd.append('docType', docType);
      const res = await fetch('/api/ocr/documents', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMessage(data.error ?? 'Upload failed'); return; }
      setMessage(`${file.name} uploaded. Reading it now; the result appears here in about a minute.`);
      load();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Upload failed'); } finally { setUploading(false); }
  };

  const openDetail = async (id: string) => {
    const res = await fetch(`/api/ocr/documents/${id}`);
    if (!res.ok) return;
    const data: OcrDetail = await res.json();
    setDetail(data);
    setFields(Object.fromEntries(Object.entries(data.extracted?.fields ?? {}).map(([k, f]) => [k, f.value])));
    setLines(data.extracted?.lines ?? []);
    if (!suppliers.length) {
      const s = await fetch('/api/suppliers').then((r) => r.json()).catch(() => []);
      setSuppliers(Array.isArray(s) ? s : s.rows ?? []);
    }
    if (!products.length) {
      const p = await fetch('/api/products').then((r) => r.json()).catch(() => []);
      setProducts(Array.isArray(p) ? p : p.rows ?? []);
    }
  };

  const action = async (act: string, extra?: Record<string, unknown>) => {
    if (!detail) return;
    setMessage('');
    const res = await fetch(`/api/ocr/documents/${detail.id}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: act, ...extra }),
    });
    const data = await res.json();
    if (!res.ok) setMessage(data.error ?? 'Action failed');
    else setMessage(act === 'review' ? 'Verified - extraction closed as reviewed.' : act === 'reprocess' ? 'Queued for reprocessing.' : 'Draft saved.');
    openDetail(detail.id);
    load();
  };

  const save = () => action('save', {
    extracted: { fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, { value: v }])), lines },
  });

  const confidenceBadge = (confidence: number, low: boolean) =>
    confidence > 0 ? (
      <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${low ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300' : 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300'}`}>
        {confidence}%
      </span>
    ) : null;

  const supplierSuggestion = fields.supplierName
    ? suppliers.find((s) => s.name.toLowerCase().includes(fields.supplierName.toLowerCase().slice(0, 6)))
    : undefined;

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="erp-page-title">OCR Document Processing</h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          Upload a scanned receipt, verify the extracted data, then continue in the MRN / GRN module. OCR never posts stock or approves documents.
        </p>
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      {canDo('ocr', 'add') && (
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); upload(e.dataTransfer.files); }}
          className={`border-2 border-dashed rounded-2xl p-6 flex flex-col items-center gap-3 transition-colors ${dragging ? 'border-blue-500 bg-blue-50 dark:bg-slate-700/60' : 'border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800'}`}
        >
          <FiUpload className="w-8 h-8 text-blue-600" />
          <p className="text-sm text-gray-600 dark:text-slate-300 text-center">
            Drag & drop a receipt here, or choose a file. <span className="text-gray-400">PDF, JPG, PNG, TIFF, WEBP · camera capture supported on mobile</span>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <select value={docType} onChange={(e) => setDocType(e.target.value)} aria-label="Document type" className={`${input} w-52`}>
              {['MRN', 'GRN', 'PO', 'MREQ', 'MIS', 'MRTN', 'INVOICE', 'CHALLAN', 'GATE_ENTRY', 'PURCHASE_RETURN'].map((t) => (
                <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
              ))}
            </select>
            <label className={`px-4 py-2 text-sm font-semibold rounded-lg cursor-pointer ${uploading ? 'bg-gray-300 text-gray-500' : 'bg-blue-600 text-white hover:bg-blue-700'}`}>
              {uploading ? 'Uploading…' : 'Choose file'}
              <input ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png,.tif,.tiff,.webp" capture="environment" className="hidden"
                disabled={uploading} onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
            </label>
          </div>
        </div>
      )}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Document</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-center">Pages</th>
                <th className="px-4 py-2.5 text-center">Confidence</th>
                <th className="px-4 py-2.5">Uploaded</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">No OCR documents yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id} onClick={() => openDetail(r.id)} className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-700/50">
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200 max-w-64 truncate">{r.fileName}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.docType ?? '—'}</td>
                    <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[r.status] ?? ''}`}>{r.status.replace(/_/g, ' ')}</span></td>
                    <td className="px-4 py-2.5 text-center">{r.pages}</td>
                    <td className="px-4 py-2.5 text-center">{r.confidence == null ? '—' : `${Number(r.confidence)}%`}</td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{r.uploadedByName ?? '—'}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {detail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <div className="min-w-0">
                <h2 className="font-bold text-gray-800 dark:text-slate-100 truncate">{detail.fileName}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">
                  {formatBytes(detail.sizeBytes)} · {detail.pages} page(s) · <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${STATUS_STYLES[detail.status] ?? ''}`}>{detail.status.replace(/_/g, ' ')}</span>
                  {detail.jobError ? ` · ${detail.jobError}` : ''}
                </p>
                {(detailActive || ['PENDING', 'PROCESSING'].includes(String(detail.jobStatus ?? ''))) && (
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-1.5 w-40 overflow-hidden rounded bg-gray-200 dark:bg-slate-700">
                      <div className="h-full bg-blue-600 transition-all" style={{ width: `${Math.max(5, Number(detail.progress ?? 0))}%` }} />
                    </div>
                    <span className="text-[11px] text-gray-500 dark:text-slate-400">
                      {detail.jobStatus ?? detail.status} · attempt {detail.attempts ?? 0}/{detail.maxAttempts ?? 3}
                    </span>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {canDo('ocr', 'edit') && !['COMPLETED', 'CANCELLED'].includes(detail.status) && (
                  <button onClick={processNow} disabled={processing || detail.status === 'PROCESSING'}
                    className="flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">
                    <FiRefreshCw className={processing ? 'animate-spin' : ''} /> {detail.status === 'FAILED' ? 'Retry OCR' : 'Process now'}
                  </button>
                )}
                <button aria-label="Close" onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
              </div>
            </div>

            <div className="grid lg:grid-cols-2 gap-4 p-5">
              {/* Original document */}
              <div className="bg-gray-100 dark:bg-slate-900 rounded-xl overflow-hidden min-h-72 flex items-center justify-center">
                {detail.mimeType === 'application/pdf' ? (
                  <iframe src={detail.url} title="Original document" className="w-full h-[70vh]" />
                ) : (
                  // Authorized private file route - never a public path.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={detail.url} alt="Original receipt" className="max-h-[70vh] object-contain" />
                )}
              </div>

              {/* Extracted data */}
              <div className="space-y-3">
                {!detail.extracted && (
                  <p className="text-sm text-gray-400">
                    {detail.status === 'QUEUED' || detail.status === 'PROCESSING'
                      ? 'OCR is queued/running. It is processed automatically after upload, by the scheduled runner, or with Process now.'
                      : (detail.errorText ?? 'No extraction available.')}
                  </p>
                )}

                {detail.extracted && (
                  <>
                    <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-slate-400">
                      <span>Page confidence: <b>{detail.extracted.pageConfidence}%</b></span>
                      <span>· Type guess: <b>{detail.extracted.docTypeGuess ?? 'unknown'}</b></span>
                      <span className="text-red-500">· red = low confidence, verify carefully</span>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-2">
                      {Object.entries(FIELD_LABELS).map(([key, label]) => {
                        const field = detail.extracted?.fields[key];
                        return (
                          <label key={key} className="block">
                            <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-gray-400 mb-0.5">
                              {label} {field && confidenceBadge(field.confidence, field.lowConfidence)}
                            </span>
                            <input value={fields[key] ?? ''} placeholder="not detected"
                              onChange={(e) => setFields({ ...fields, [key]: e.target.value })}
                              className={`${input} ${field?.lowConfidence ? 'border-red-400 dark:border-red-600' : ''}`} />
                          </label>
                        );
                      })}
                    </div>

                    {supplierSuggestion && fields.supplierName && supplierSuggestion.name !== fields.supplierName && (
                      <p className="text-xs text-gray-500 dark:text-slate-400">
                        Supplier suggestion:
                        <button onClick={() => setFields({ ...fields, supplierName: supplierSuggestion.name })} className="ml-1 text-blue-600 hover:underline">{supplierSuggestion.name}</button>
                      </p>
                    )}

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <p className="text-[11px] uppercase tracking-wide text-gray-400">Material lines ({lines.length})</p>
                        <button onClick={() => setLines([...lines, { description: '', quantity: null, unit: null, rate: null, amount: null, confidence: 0, lowConfidence: false }])}
                          className="text-xs px-2 py-0.5 rounded border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">+ Add line</button>
                      </div>
                      <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                        {lines.length === 0 && <p className="text-xs text-gray-400">No line items detected - add them manually after checking the document.</p>}
                        {lines.map((l, idx) => (
                          <div key={idx} className={`grid grid-cols-[1fr_64px_56px_64px_64px_24px] gap-1.5 items-center rounded-lg ${l.lowConfidence ? 'ring-1 ring-red-300 dark:ring-red-700' : ''}`}>
                            <input value={l.description} placeholder="Material description"
                              onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, description: e.target.value } : x))} className={`${input} py-1`} />
                            <input type="number" step="any" value={l.quantity ?? ''} placeholder="Qty"
                              onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, quantity: e.target.value === '' ? null : Number(e.target.value) } : x))} className={`${input} py-1`} />
                            <input value={l.unit ?? ''} placeholder="Unit"
                              onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, unit: e.target.value || null } : x))} className={`${input} py-1`} />
                            <input type="number" step="any" value={l.rate ?? ''} placeholder="Rate"
                              onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, rate: e.target.value === '' ? null : Number(e.target.value) } : x))} className={`${input} py-1`} />
                            <input type="number" step="any" value={l.amount ?? ''} placeholder="Amount"
                              onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, amount: e.target.value === '' ? null : Number(e.target.value) } : x))} className={`${input} py-1`} />
                            <button aria-label="Remove line" onClick={() => setLines(lines.filter((_, i) => i !== idx))} className="p-1 text-gray-400 hover:text-red-500"><FiX /></button>
                          </div>
                        ))}
                      </div>
                      {products.length > 0 && lines.some((l) => l.description) && (
                        <p className="text-[11px] text-gray-400 mt-1">
                          Material matching: {lines.map((l) => {
                            const p = products.find((x) => l.description && x.name.toLowerCase().includes(l.description.toLowerCase().slice(0, 5)));
                            return p ? `${p.name}` : null;
                          }).filter(Boolean).slice(0, 3).join(' · ') || 'no confident matches'}
                        </p>
                      )}
                    </div>
                  </>
                )}

                <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-100 dark:border-slate-700">
                  {canDo('ocr', 'edit') && detail.status !== 'COMPLETED' && detail.status !== 'CANCELLED' && (
                    <>
                      <button onClick={save} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg"><FiSave /> Save draft</button>
                      <button onClick={() => action('reprocess')} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300 rounded-lg"><FiRefreshCw /> Reprocess</button>
                    </>
                  )}
                  {canDo('ocr', 'approve') && detail.status === 'REVIEW_REQUIRED' && (
                    <button
                      onClick={() => { if (window.confirm('Confirm you checked every field and line against the original document.')) action('review', { confirmed: true }); }}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg">
                      <FiCheckCircle /> Mark verified
                    </button>
                  )}
                </div>

                {detail.corrections.length > 0 && (
                  <div className="text-[11px] text-gray-400">
                    <p className="flex items-center gap-1"><FiAlertTriangle /> {detail.corrections.length} manual correction(s) recorded for audit.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
