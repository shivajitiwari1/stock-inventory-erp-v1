'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { FiUpload, FiCamera, FiPaperclip, FiTrash2, FiX, FiRefreshCw, FiCheck, FiDownload, FiEye, FiChevronLeft, FiChevronRight, FiZoomIn, FiZoomOut, FiRotateCw, FiFileText } from 'react-icons/fi';

export interface DocItem {
  id: string;
  fileName: string;
  storedPath: string;
  mimeType: string;
  sizeBytes: number;
  uploadedByName?: string | null;
  createdAt?: string;
  category?: string;
}

type Props = {
  title?: string;
  documents: DocItem[];
  canEdit?: boolean;
  canDelete?: boolean;
  accept?: string;
  maxSizeMb?: number;
  categories?: { value: string; label: string }[];
  category: string;
  onCategoryChange: (v: string) => void;
  onUpload: (files: File[], category: string) => Promise<void> | void;
  onDelete?: (id: string) => Promise<void> | void;
  uploading?: boolean;
  busyId?: string | null;
  fileUrl?: (storedPath: string) => string;
};

const DEFAULT_ACCEPT = '.jpg,.jpeg,.png,.webp,.pdf';

async function compressImage(file: File, maxBytes: number): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= maxBytes * 0.7) return file;
  try {
    const bmp = await createImageBitmap(file);
    const maxDim = 2000;
    const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    for (const q of [0.82, 0.72, 0.62, 0.52]) {
      const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', q));
      if (!blob) break;
      if (blob.size <= maxBytes || q === 0.52) {
        const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
        return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
      }
    }
    return file;
  } catch { return file; }
}

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
function isImage(mime: string, name: string) { return mime.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif)$/i.test(name); }

export default function DocumentUploader({
  title = 'Supporting Documents', documents, canEdit = false, canDelete, accept = DEFAULT_ACCEPT, maxSizeMb = 15,
  categories, category, onCategoryChange, onUpload, onDelete, uploading = false, busyId, fileUrl = (p) => `/api/files/${p}`,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<File[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState<DocItem | null>(null);
  const maxBytes = maxSizeMb * 1024 * 1024;
  const allowDelete = canDelete ?? canEdit;

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
  // clear stale viewer when record/docs change
  useEffect(() => { setViewerIndex(null); setZoom(1); setRotation(0); }, [documents.map((d) => d.id).join('|')]);

  function resetPending() {
    setPending([]);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
  }
  async function handlePicked(list: FileList | null, fromCamera: boolean) {
    setError('');
    const files = Array.from(list || []);
    if (!files.length) return;
    const prepared: File[] = [];
    for (const f of files) {
      const cf = await compressImage(f, maxBytes);
      if (cf.size > maxBytes) { setError(`"${f.name}" exceeds ${maxSizeMb}MB limit.`); continue; }
      // duplicate name+size guard in pending/selected batch
      if (pending.some((p) => p.name === cf.name && p.size === cf.size) || prepared.some((p) => p.name === cf.name && p.size === cf.size)) { setError(`"${cf.name}" is already selected.`); continue; }
      prepared.push(cf);
    }
    if (!prepared.length) return;
    if (fromCamera) {
      const next = [...pending, ...prepared];
      setPending(next);
      const last = next[next.length - 1];
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(last.type.startsWith('image/') ? URL.createObjectURL(last) : null);
    } else {
      await doUpload(prepared);
    }
  }
  async function doUpload(files: File[]) {
    if (!files.length) return;
    setError(''); setProgress(`Uploading ${files.length} file(s)...`);
    try { await onUpload(files, category); resetPending(); setProgress(''); }
    catch (e) { setError((e as Error).message || 'Upload failed. Please retry.'); setProgress(''); }
  }

  const current = viewerIndex == null ? null : documents[viewerIndex] ?? null;
  const currentUrl = current ? fileUrl(current.storedPath) : '';
  const currentIsImage = current ? isImage(current.mimeType, current.fileName) : false;

  return (
    <div className="border-t border-gray-200 dark:border-slate-700 pt-3">
      <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
        <h3 className="text-sm font-semibold text-gray-800 dark:text-slate-200 flex items-center gap-2">
          <FiPaperclip /> {title} ({documents.length})
        </h3>
        {canEdit && (
          <div className="flex items-center gap-2 flex-wrap">
            {categories && categories.length > 0 && (
              <select aria-label="Category" value={category} onChange={(e) => onCategoryChange(e.target.value)} className="px-2 py-1.5 text-xs border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100">
                {categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            )}
            <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className={`flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg ${uploading ? 'bg-gray-300 text-gray-500' : 'bg-blue-600 text-white hover:bg-blue-700'}`}>
              <FiUpload /> {uploading ? 'Uploading...' : 'Upload File'}
            </button>
            <button type="button" disabled={uploading} onClick={() => cameraRef.current?.click()} className={`flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg ${uploading ? 'bg-gray-300 text-gray-500' : 'bg-purple-600 text-white hover:bg-purple-700'}`}>
              <FiCamera /> Capture Photo
            </button>
            <input ref={fileRef} type="file" multiple accept={accept} className="hidden" disabled={uploading} onChange={(e) => { void handlePicked(e.target.files, false); e.target.value = ''; }} />
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" disabled={uploading} onChange={(e) => { void handlePicked(e.target.files, true); e.target.value = ''; }} />
          </div>
        )}
      </div>
      <p className="text-[11px] text-gray-400 mb-2">JPG, PNG, WEBP, PDF. Max {maxSizeMb}MB each. Images are compressed before upload. Duplicates are blocked.</p>
      {error && <div className="mb-2 text-xs text-red-600 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2 flex items-center justify-between gap-2"><span>{error}</span><button aria-label="Dismiss message" type="button" onClick={() => setError('')} className="text-red-500"><FiX /></button></div>}
      {progress && <div className="mb-2 text-xs text-blue-700 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg px-3 py-2">{progress}</div>}

      {pending.length > 0 && (
        <div className="mb-3 rounded-lg border border-purple-200 dark:border-purple-800 bg-purple-50/50 dark:bg-purple-900/10 p-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="text-xs font-semibold text-purple-800 dark:text-purple-300">Captured photo preview ({pending.length}) - confirm before upload</p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => cameraRef.current?.click()} className="text-xs px-2 py-1 rounded bg-white dark:bg-slate-700 border border-gray-300 dark:border-slate-600 flex items-center gap-1"><FiRefreshCw className="w-3 h-3" /> Retake/Add</button>
              <button type="button" onClick={resetPending} className="text-xs px-2 py-1 rounded bg-white dark:bg-slate-700 border border-gray-300 dark:border-slate-600">Discard</button>
              <button type="button" disabled={uploading} onClick={() => void doUpload(pending)} className="text-xs px-2 py-1 rounded bg-green-600 text-white flex items-center gap-1 disabled:opacity-50"><FiCheck className="w-3 h-3" /> Confirm Upload</button>
            </div>
          </div>
          {previewUrl && <img src={previewUrl} alt="Capture preview" className="max-h-48 rounded border border-gray-200 dark:border-slate-700 object-contain bg-white" />}
          <ul className="mt-2 space-y-1">{pending.map((f, i) => (
            <li key={`${f.name}-${i}`} className="text-[11px] text-gray-600 dark:text-slate-300 flex items-center justify-between gap-2">
              <span className="truncate">{f.name} ({formatBytes(f.size)})</span>
              <button type="button" onClick={() => { const next = pending.filter((_, idx) => idx !== i); setPending(next); if (previewUrl) { URL.revokeObjectURL(previewUrl); const last = next[next.length - 1]; setPreviewUrl(last?.type.startsWith('image/') ? URL.createObjectURL(last) : null); } }} className="text-red-500">Remove</button>
            </li>))}</ul>
        </div>
      )}

      {documents.length === 0 ? <p className="text-xs text-gray-400">No documents attached.</p> : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {documents.map((a, idx) => {
            const url = fileUrl(a.storedPath);
            const img = isImage(a.mimeType, a.fileName);
            return (
              <div key={a.id} className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden">
                <button type="button" onClick={() => { setViewerIndex(idx); setZoom(1); setRotation(0); }} className="w-full h-28 bg-gray-50 dark:bg-slate-900 flex items-center justify-center overflow-hidden">
                  {img ? <img src={url} alt={a.fileName} loading="lazy" className="w-full h-full object-cover" /> : <div className="flex flex-col items-center text-gray-400"><FiFileText className="w-8 h-8" /><span className="text-[10px] mt-1 uppercase">{a.fileName.split('.').pop() || 'file'}</span></div>}
                </button>
                <div className="p-2">
                  <p className="text-[11px] font-medium text-gray-800 dark:text-slate-200 truncate" title={a.fileName}>{a.fileName}</p>
                  <p className="text-[10px] text-gray-400 truncate">{(a.category || 'Document').replace(/_/g, ' ')} · {formatBytes(a.sizeBytes)}</p>
                  <p className="text-[10px] text-gray-400 truncate">{a.uploadedByName || 'User'}{a.createdAt ? ` · ${new Date(a.createdAt).toLocaleDateString('en-IN')}` : ''}</p>
                  <div className="mt-2 flex items-center gap-2">
                    <button type="button" onClick={() => { setViewerIndex(idx); setZoom(1); setRotation(0); }} className="text-[11px] text-blue-600 hover:underline inline-flex items-center gap-1"><FiEye />Preview</button>
                    <a href={url} download={a.fileName} className="text-[11px] text-blue-600 hover:underline inline-flex items-center gap-1"><FiDownload />Download</a>
                    {allowDelete && onDelete && <button type="button" disabled={busyId === a.id} onClick={() => setConfirmDelete(a)} className="ml-auto text-red-500 hover:text-red-700 disabled:opacity-50" title="Delete"><FiTrash2 className="w-3.5 h-3.5" /></button>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => !busyId && setConfirmDelete(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl w-full max-w-md border border-gray-200 dark:border-slate-700" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-gray-200 dark:border-slate-700"><h3 className="text-base font-semibold text-gray-900 dark:text-slate-100">Delete Attachment</h3></div>
            <div className="px-5 py-4 text-sm text-gray-600 dark:text-slate-300">
              <p>Are you sure you want to delete this attachment? This action cannot be undone.</p>
              <p className="mt-2 font-medium text-gray-800 dark:text-slate-200 break-all">{confirmDelete.fileName}</p>
            </div>
            <div className="px-5 py-4 border-t border-gray-200 dark:border-slate-700 flex justify-end gap-2">
              <button type="button" disabled={!!busyId} onClick={() => setConfirmDelete(null)} className="px-3 py-2 text-sm rounded-lg bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-200">Cancel</button>
              <button type="button" disabled={!!busyId} onClick={async () => { if (!onDelete) return; await onDelete(confirmDelete.id); setConfirmDelete(null); }} className="px-3 py-2 text-sm rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50">{busyId === confirmDelete.id ? 'Deleting...' : 'Delete Attachment'}</button>
            </div>
          </div>
        </div>
      )}

      {current && (
        <div className="fixed inset-0 z-50 bg-black/80 flex flex-col" onClick={() => setViewerIndex(null)}>
          <div className="flex items-center justify-between gap-3 px-4 py-3 bg-black/40 text-white" onClick={(e) => e.stopPropagation()}>
            <div className="min-w-0"><p className="text-sm font-medium truncate">{current.fileName}</p><p className="text-[11px] text-white/70">{(current.category || 'Document').replace(/_/g,' ')} · {formatBytes(current.sizeBytes)}</p></div>
            <div className="flex items-center gap-2">
              {currentIsImage && <><button onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} className="p-2 rounded bg-white/10 hover:bg-white/20" title="Zoom out"><FiZoomOut /></button><button onClick={() => setZoom((z) => Math.min(3, z + 0.25))} className="p-2 rounded bg-white/10 hover:bg-white/20" title="Zoom in"><FiZoomIn /></button><button onClick={() => setRotation((r) => (r + 90) % 360)} className="p-2 rounded bg-white/10 hover:bg-white/20" title="Rotate"><FiRotateCw /></button></>}
              <a href={currentUrl} download={current.fileName} className="p-2 rounded bg-white/10 hover:bg-white/20" title="Download"><FiDownload /></a>
              {allowDelete && onDelete && <button onClick={() => setConfirmDelete(current)} className="p-2 rounded bg-red-600/80 hover:bg-red-600" title="Delete"><FiTrash2 /></button>}
              <button onClick={() => setViewerIndex(null)} className="p-2 rounded bg-white/10 hover:bg-white/20" title="Close"><FiX /></button>
            </div>
          </div>
          <div className="flex-1 flex items-center justify-center gap-3 p-4 overflow-auto" onClick={(e) => e.stopPropagation()}>
            <button aria-label="Previous page" disabled={viewerIndex === 0} onClick={() => setViewerIndex((i) => (i == null ? 0 : Math.max(0, i - 1)))} className="p-2 rounded bg-white/10 text-white disabled:opacity-30"><FiChevronLeft className="w-6 h-6" /></button>
            <div className="flex-1 flex items-center justify-center min-w-0">
              {currentIsImage ? <img src={currentUrl} alt={current.fileName} style={{ transform: `rotate(${rotation}deg) scale(${zoom})`, transition: 'transform 150ms' }} className="max-h-[75vh] max-w-full object-contain" /> : <iframe src={currentUrl} title={current.fileName} className="w-full max-w-5xl h-[75vh] bg-white rounded" />}
            </div>
            <button aria-label="Next page" disabled={viewerIndex === documents.length - 1} onClick={() => setViewerIndex((i) => (i == null ? 0 : Math.min(documents.length - 1, i + 1)))} className="p-2 rounded bg-white/10 text-white disabled:opacity-30"><FiChevronRight className="w-6 h-6" /></button>
          </div>
          <div className="px-4 py-2 text-center text-xs text-white/70" onClick={(e) => e.stopPropagation()}>{(viewerIndex ?? 0) + 1} / {documents.length} · Only attachments for this record are shown</div>
        </div>
      )}
    </div>
  );
}
