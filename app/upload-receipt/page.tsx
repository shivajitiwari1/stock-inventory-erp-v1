'use client';
import PageLoader, { PageLoadError } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiUpload, FiPaperclip } from 'react-icons/fi';

interface GrnRow { id: string; docNo: string; mrnNo: string | null; supplierName: string | null; status: string; createdAt: string }
interface Attachment { id: string; category: string; fileName: string; storedPath: string; mimeType: string; sizeBytes: number }

const CATEGORIES = [
  { value: 'ORIGINAL_MRN', label: 'Original MRN' },
  { value: 'SUPPLIER_INVOICE', label: 'Supplier Invoice' },
  { value: 'DELIVERY_CHALLAN', label: 'Delivery Challan' },
  { value: 'GATE_ENTRY', label: 'Gate Entry' },
  { value: 'MATERIAL_PHOTO', label: 'Material Photograph' },
  { value: 'QUALITY_REPORT', label: 'Quality Inspection Report' },
];

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

/**
 * Upload physical receipt images / PDFs against an existing receipt (MRN).
 * Files are validated server-side (signature, size, dedupe) and stored privately.
 */
export default function UploadReceiptPage() {
  const [grns, setGrns] = useState<GrnRow[]>([]);
  const [selected, setSelected] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [category, setCategory] = useState('ORIGINAL_MRN');
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<Attachment | null>(null);
  const [rotation, setRotation] = useState(0);
  const [zoom, setZoom] = useState(1);

  const [loading, setLoading] = useState(true);
  const [lookupError, setLookupError] = useState(false);

  useEffect(() => {
    fetch('/api/grn?pageSize=50')
      .then(async (r) => {
        if (!r.ok) throw new Error('Unable to load records. Please try again.');
        return r.json();
      })
      .then((d) => setGrns(d.rows ?? []))
      .catch(() => setLookupError(true))
      .finally(() => setLoading(false));
  }, []);

  const loadAttachments = useCallback(async (grnId: string) => {
    if (!grnId) { setAttachments([]); return; }
    const res = await fetch(`/api/grn/${grnId}/attachments`);
    setAttachments(res.ok ? await res.json() : []);
  }, []);

  useEffect(() => { loadAttachments(selected); }, [selected, loadAttachments]);

  const upload = async (files: FileList | null) => {
    if (!selected || !files?.length) return;
    setUploading(true);
    setMessage('');
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('category', category);
        const res = await fetch(`/api/grn/${selected}/attachments`, { method: 'POST', body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) { setMessage(`${file.name}: ${data.error ?? 'Upload failed'}`); continue; }
        setMessage(`${file.name} uploaded`);
      }
      await loadAttachments(selected);
    } finally { setUploading(false); }
  };

  const openPreview = (a: Attachment) => { setPreview(a); setRotation(0); setZoom(1); };
  const isImage = (mime: string) => mime.startsWith('image/');

  if (loading) return <PageLoader />;
  if (lookupError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-800 dark:text-slate-100">Upload Physical Receipt</h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          Attach the original handwritten / printed MRN, supplier invoice, challan or material photos to a receipt
        </p>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 flex flex-wrap gap-3 items-center">
        <select value={selected} onChange={(e) => setSelected(e.target.value)} className={`${input} min-w-72`}>
          <option value="">Select a receipt (MRN / GRN)…</option>
          {grns.map((g) => (
            <option key={g.id} value={g.id}>{g.mrnNo ?? g.docNo} · {g.docNo} {g.supplierName ? `· ${g.supplierName}` : ''} ({g.status})</option>
          ))}
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className={input}>
          {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <label className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg cursor-pointer ${!selected || uploading ? 'bg-gray-300 text-gray-500 dark:bg-slate-600 dark:text-slate-400' : 'bg-blue-600 text-white hover:bg-blue-700'}`}>
          <FiUpload /> {uploading ? 'Uploading…' : 'Choose files'}
          <input type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf" className="hidden" disabled={!selected || uploading}
            onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
        </label>
        <label className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg cursor-pointer ${!selected || uploading ? 'bg-gray-300 text-gray-500 dark:bg-slate-600 dark:text-slate-400' : 'bg-purple-600 text-white hover:bg-purple-700'}`}>
          <FiUpload /> Take photo
          <input type="file" accept="image/*" capture="environment" className="hidden" disabled={!selected || uploading}
            onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
        </label>
        <span className="text-[11px] text-gray-400">JPG, PNG, WEBP, PDF · max 15MB each · duplicates rejected</span>
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      {selected && (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
          <h2 className="font-semibold text-gray-800 dark:text-slate-200 mb-3 flex items-center gap-2">
            <FiPaperclip /> Attachments ({attachments.length})
          </h2>
          {attachments.length === 0 ? <p className="text-sm text-gray-400">No attachments for this receipt yet</p> : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {attachments.map((a) => (
                <div key={a.id} className="border border-gray-200 dark:border-slate-700 rounded-lg overflow-hidden">
                  <div className="h-32 bg-gray-100 dark:bg-slate-900 flex items-center justify-center overflow-hidden cursor-pointer" onClick={() => openPreview(a)}>
                    {isImage(a.mimeType) ? (
                      // Authorized private file route - never a public path.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/files/${a.storedPath}`} alt={a.fileName} className="max-h-32 object-contain" />
                    ) : (
                      <span className="text-gray-400 text-xs font-bold">PDF</span>
                    )}
                  </div>
                  <div className="px-3 py-2">
                    <p className="text-[11px] font-semibold text-gray-500 dark:text-slate-400">{a.category.replace(/_/g, ' ')}</p>
                    <p className="text-xs text-gray-700 dark:text-slate-300 truncate">{a.fileName}</p>
                    <div className="flex gap-2 mt-1">
                      <button onClick={() => openPreview(a)} className="text-[11px] text-blue-600 hover:underline">Preview</button>
                      <a href={`/api/files/${a.storedPath}`} download={a.fileName} className="text-[11px] text-blue-600 hover:underline">Download</a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setPreview(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-slate-700">
              <p className="text-sm font-semibold text-gray-800 dark:text-slate-200 truncate">{preview.fileName}</p>
              <div className="flex items-center gap-2 text-sm">
                {isImage(preview.mimeType) && (
                  <>
                    <button onClick={() => setZoom((z) => Math.min(3, z + 0.25))} className="px-2 py-1 rounded border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">+</button>
                    <button onClick={() => setZoom((z) => Math.max(0.25, z - 0.25))} className="px-2 py-1 rounded border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">−</button>
                    <button onClick={() => setRotation((r) => r + 90)} className="px-2 py-1 rounded border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Rotate</button>
                  </>
                )}
                <button onClick={() => setPreview(null)} className="px-2 py-1 rounded bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-slate-300">Close</button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-gray-50 dark:bg-slate-900">
              {isImage(preview.mimeType) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/files/${preview.storedPath}`} alt={preview.fileName}
                  style={{ transform: `rotate(${rotation}deg) scale(${zoom})`, transition: 'transform 150ms' }}
                  className="max-h-[70vh] object-contain" />
              ) : (
                <iframe src={`/api/files/${preview.storedPath}`} title={preview.fileName} className="w-full h-[70vh]" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
