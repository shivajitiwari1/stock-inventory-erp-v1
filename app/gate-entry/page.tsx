'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiPlus, FiX, FiSearch, FiLogOut, FiTruck, FiPaperclip } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';
import DocumentUploader, { type DocItem } from '@/components/DocumentUploader';

interface GateRow {
  id: string; docNo: string; poId: string | null; supplierName: string | null; entryDate: string | null;
  vehicleNo: string | null; challanNo: string | null; billNo: string | null; status: string; createdAt: string;
  attachmentCount?: number;
}
interface GateDetail extends GateRow {
  driverName: string | null; transporterName: string | null; materialSummary: string | null;
  remarks: string | null; exitAt: string | null; createdByName: string | null;
}
interface PoOption { id: string; docNo: string; supplierName: string; status: string }

const STATUS_STYLES: Record<string, string> = {
  ENTERED: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  EXITED: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  CANCELLED: 'bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-400',
};

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

export default function GateEntryPage() {
  const { canDo } = useAuth();
  const [rows, setRows] = useState<GateRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [detail, setDetail] = useState<GateDetail | null>(null);
  const [message, setMessage] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [pos, setPos] = useState<PoOption[]>([]);
  const [form, setForm] = useState({ poId: '', vehicleNo: '', driverName: '', transporterName: '', challanNo: '', billNo: '', entryDate: '', materialSummary: '', remarks: '' });
  const [saving, setSaving] = useState(false);
  const [attachments, setAttachments] = useState<DocItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadCategory, setUploadCategory] = useState('GATE_ENTRY');
  const [docBusyId, setDocBusyId] = useState<string | null>(null);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (search.trim()) sp.set('search', search.trim());
      if (status) sp.set('status', status);
      const res = await fetch(`/api/gate-entries?${sp}`);
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
    } catch { setPageLoadError(true); } finally { setLoading(false); }
  }, [page, search, status]);

  useEffect(() => {
    const t = setTimeout(fetchRows, 250);
    return () => clearTimeout(t);
  }, [fetchRows]);

  useEffect(() => {
    Promise.all([
      fetch('/api/po?status=ISSUED').then((r) => r.json()),
      fetch('/api/po?status=PARTIAL_RECEIVED').then((r) => r.json()),
    ]).then(([a, b]) => setPos([...(a.rows ?? []), ...(b.rows ?? [])])).catch(() => {});
  }, []);

  const loadAttachments = async (id: string) => {
    const res = await fetch(`/api/gate-entries/${id}/attachments`);
    if (res.ok) { const d = await res.json(); setAttachments(Array.isArray(d) ? d : []); } else { setAttachments([]); }
  };
  const openDetail = async (id: string) => {
    setDetail(null); setAttachments([]); setMessage('');
    const res = await fetch(`/api/gate-entries/${id}`);
    if (res.ok) { setDetail(await res.json()); await loadAttachments(id); }
  };

  const uploadAttachment = async (files: File[], cat: string) => {
    if (!detail) return;
    setUploading(true); setMessage('');
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('category', cat);
        const res = await fetch(`/api/gate-entries/${detail.id}/attachments`, { method: 'POST', body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Upload failed for ${file.name}`);
      }
      setMessage(`${files.length} file(s) uploaded`);
      await loadAttachments(detail.id);
      fetchRows();
    } finally { setUploading(false); }
  };
  const removeAttachment = async (attachmentId: string) => {
    if (!detail) return;
    setDocBusyId(attachmentId);
    try {
      const res = await fetch(`/api/gate-entries/${detail.id}/attachments?attachmentId=${encodeURIComponent(attachmentId)}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      setMessage('Attachment deleted');
      await loadAttachments(detail.id);
      fetchRows();
    } finally { setDocBusyId(null); }
  };

  const act = async (id: string, action: 'exit' | 'cancel') => {
    setMessage('');
    const res = await fetch(`/api/gate-entries/${id}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }),
    });
    const data = await res.json();
    setMessage(res.ok ? `Gate entry ${action}: ${data.status}` : (data.error ?? 'Action failed'));
    fetchRows();
    if (detail?.id === id) openDetail(id);
  };

  const create = async () => {
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch('/api/gate-entries', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, poId: form.poId || undefined }),
      });
      const data = await res.json();
      if (!res.ok) { setMessage(data.error ?? 'Create failed'); return; }
      setMessage(`Created ${data.docNo}`);
      setShowCreate(false);
      setForm({ poId: '', vehicleNo: '', driverName: '', transporterName: '', challanNo: '', billNo: '', entryDate: '', materialSummary: '', remarks: '' });
      fetchRows();
    } finally { setSaving(false); }
  };

  const pages = Math.max(1, Math.ceil(total / 20));

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="erp-page-title">Gate Entry</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Security gate log for incoming material - does not change stock</p>
        </div>
        {canDo('gate-entry', 'add') && (
          <button onClick={() => setShowCreate(true)} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
            <FiPlus /> New Gate Entry
          </button>
        )}
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 flex flex-wrap gap-3 items-center">
        <div className="relative max-w-md flex-1 min-w-52">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search gate no, vehicle, supplier, challan..." className={`${input} w-full pl-9`} />
        </div>
        <select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={input}>
          <option value="">All statuses</option>
          <option value="ENTERED">Entered</option>
          <option value="EXITED">Exited</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Gate No</th>
                <th className="px-4 py-2.5">Supplier</th>
                <th className="px-4 py-2.5">Vehicle</th>
                <th className="px-4 py-2.5">Challan</th>
                <th className="px-4 py-2.5">Docs</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">No gate entries yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id} onClick={() => openDetail(r.id)} className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-700/50">
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.docNo}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.supplierName ?? '—'}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.vehicleNo ?? '—'}</td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{r.challanNo ?? '—'}</td>
                    <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[r.status] ?? STATUS_STYLES.CANCELLED}`}>{r.status.replace(/_/g, ' ')}</span></td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{r.entryDate ?? new Date(r.createdAt).toLocaleDateString()}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 dark:border-slate-700 text-sm text-gray-600 dark:text-slate-300">
          <span>Page {page} of {pages} · {total} total</span>
          <div className="flex gap-2">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-600 disabled:opacity-40">Prev</button>
            <button disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-600 disabled:opacity-40">Next</button>
          </div>
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowCreate(false)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <h2 className="font-bold text-gray-800 dark:text-slate-100">New Gate Entry</h2>
              <button aria-label="Close" onClick={() => setShowCreate(false)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 grid grid-cols-2 md:grid-cols-3 gap-3">
              <label className="erp-field col-span-2 md:col-span-3"><span>Purchase Order (optional)</span>
                <select value={form.poId} onChange={(e) => setForm({ ...form, poId: e.target.value })} className={input}>
                  <option value="">Link purchase order…</option>
                  {pos.map((p) => <option key={p.id} value={p.id}>{p.docNo} - {p.supplierName}</option>)}
                </select>
              </label>
              <label className="erp-field"><span>Vehicle No</span>
                <input placeholder="e.g. GJ01AB1234" value={form.vehicleNo} onChange={(e) => setForm({ ...form, vehicleNo: e.target.value })} className={input} />
              </label>
              <label className="erp-field"><span>Driver Name</span>
                <input placeholder="Driver name" value={form.driverName} onChange={(e) => setForm({ ...form, driverName: e.target.value })} className={input} />
              </label>
              <label className="erp-field"><span>Transporter</span>
                <input placeholder="Transporter" value={form.transporterName} onChange={(e) => setForm({ ...form, transporterName: e.target.value })} className={input} />
              </label>
              <label className="erp-field"><span>Challan No</span>
                <input placeholder="Delivery challan number" value={form.challanNo} onChange={(e) => setForm({ ...form, challanNo: e.target.value })} className={input} />
              </label>
              <label className="erp-field"><span>Bill No</span>
                <input placeholder="Supplier bill number" value={form.billNo} onChange={(e) => setForm({ ...form, billNo: e.target.value })} className={input} />
              </label>
              <label className="erp-field"><span>Gate Entry Date</span>
                <input type="date" value={form.entryDate} onChange={(e) => setForm({ ...form, entryDate: e.target.value })} className={input} />
              </label>
              <label className="erp-field col-span-2 md:col-span-3"><span>Material Summary</span>
                <input placeholder="Material summary" value={form.materialSummary} onChange={(e) => setForm({ ...form, materialSummary: e.target.value })} className={input} />
              </label>
              <label className="erp-field col-span-2 md:col-span-3"><span>Remarks</span>
                <input placeholder="Remarks" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className={input} />
              </label>
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Cancel</button>
              <button onClick={create} disabled={saving} className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50">{saving ? 'Saving…' : 'Create Entry'}</button>
            </div>
          </div>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h2 className="font-bold text-gray-800 dark:text-slate-100 flex items-center gap-2"><FiTruck /> {detail.docNo}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">{detail.supplierName ?? 'No supplier'} · {detail.vehicleNo ?? 'no vehicle'}</p>
              </div>
              <button aria-label="Close" onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[detail.status] ?? STATUS_STYLES.CANCELLED}`}>{detail.status.replace(/_/g, ' ')}</span>
                {detail.status === 'ENTERED' && canDo('gate-entry', 'edit') && (
                  <>
                    <button onClick={() => act(detail.id, 'exit')} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg"><FiLogOut /> Record Exit</button>
                    <button onClick={() => act(detail.id, 'cancel')} className="px-3 py-1.5 text-xs font-semibold border border-gray-300 dark:border-slate-600 rounded-lg text-gray-600 dark:text-slate-300">Cancel</button>
                  </>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                {([
                  ['Entry date', detail.entryDate], ['Exit at', detail.exitAt],
                  ['Driver', detail.driverName], ['Transporter', detail.transporterName],
                  ['Challan', detail.challanNo], ['Bill No', detail.billNo],
                  ['PO', detail.poId], ['Created by', detail.createdByName],
                ] as Array<[string, string | null]>).map(([label, value]) => (
                  <div key={label}>
                    <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">{label}</p>
                    <p className="text-gray-800 dark:text-slate-200 break-words">{value || '—'}</p>
                  </div>
                ))}
                <div className="col-span-2">
                  <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">Material</p>
                  <p className="text-gray-800 dark:text-slate-200">{detail.materialSummary || '—'}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">Remarks</p>
                  <p className="text-gray-800 dark:text-slate-200">{detail.remarks || '—'}</p>
                </div>
              </div>

              <DocumentUploader
                title="Supporting Documents"
                documents={attachments}
                canEdit={canDo('gate-entry', 'edit') && detail.status === 'ENTERED'}
                canDelete={canDo('gate-entry', 'edit') && detail.status === 'ENTERED'}
                category={uploadCategory}
                onCategoryChange={setUploadCategory}
                categories={[{value:'GATE_ENTRY',label:'Gate Entry'},{value:'DELIVERY_CHALLAN',label:'Delivery Challan'},{value:'SUPPLIER_INVOICE',label:'Supplier Invoice'},{value:'MATERIAL_PHOTO',label:'Material Photo'},{value:'OTHER',label:'Other'}]}
                onUpload={uploadAttachment}
                onDelete={removeAttachment}
                uploading={uploading}
                busyId={docBusyId}
              />
            </div>
          </div>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h2 className="font-bold text-gray-800 dark:text-slate-100 flex items-center gap-2"><FiTruck /> {detail.docNo}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">{detail.supplierName ?? 'No supplier'} · {detail.vehicleNo ?? 'no vehicle'}</p>
              </div>
              <button aria-label="Close" onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[detail.status] ?? STATUS_STYLES.CANCELLED}`}>{detail.status.replace(/_/g, ' ')}</span>
                {detail.status === 'ENTERED' && canDo('gate-entry', 'edit') && (
                  <>
                    <button onClick={() => act(detail.id, 'exit')} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg"><FiLogOut /> Record Exit</button>
                    <button onClick={() => act(detail.id, 'cancel')} className="px-3 py-1.5 text-xs font-semibold border border-gray-300 dark:border-slate-600 rounded-lg text-gray-600 dark:text-slate-300">Cancel</button>
                  </>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                {([
                  ['Entry date', detail.entryDate], ['Exit at', detail.exitAt],
                  ['Driver', detail.driverName], ['Transporter', detail.transporterName],
                  ['Challan', detail.challanNo], ['Bill No', detail.billNo],
                  ['PO', detail.poId], ['Created by', detail.createdByName],
                ] as Array<[string, string | null]>).map(([label, value]) => (
                  <div key={label}>
                    <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">{label}</p>
                    <p className="text-gray-800 dark:text-slate-200 break-words">{value || '—'}</p>
                  </div>
                ))}
                <div className="col-span-2">
                  <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">Material</p>
                  <p className="text-gray-800 dark:text-slate-200">{detail.materialSummary || '—'}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">Remarks</p>
                  <p className="text-gray-800 dark:text-slate-200">{detail.remarks || '—'}</p>
                </div>
              </div>

              <DocumentUploader
                title="Supporting Documents"
                documents={attachments}
                canEdit={canDo('gate-entry', 'edit') && detail.status === 'ENTERED'}
                canDelete={canDo('gate-entry', 'edit') && detail.status === 'ENTERED'}
                category={uploadCategory}
                onCategoryChange={setUploadCategory}
                categories={[{value:'GATE_ENTRY',label:'Gate Entry'},{value:'DELIVERY_CHALLAN',label:'Delivery Challan'},{value:'SUPPLIER_INVOICE',label:'Supplier Invoice'},{value:'MATERIAL_PHOTO',label:'Material Photo'},{value:'OTHER',label:'Other'}]}
                onUpload={uploadAttachment}
                onDelete={removeAttachment}
                uploading={uploading}
                busyId={docBusyId}
              />
            </div>
          </div>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h2 className="font-bold text-gray-800 dark:text-slate-100 flex items-center gap-2"><FiTruck /> {detail.docNo}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">{detail.supplierName ?? 'No supplier'} · {detail.vehicleNo ?? 'no vehicle'}</p>
              </div>
              <button aria-label="Close" onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[detail.status] ?? STATUS_STYLES.CANCELLED}`}>{detail.status.replace(/_/g, ' ')}</span>
                {detail.status === 'ENTERED' && canDo('gate-entry', 'edit') && (
                  <>
                    <button onClick={() => act(detail.id, 'exit')} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg"><FiLogOut /> Record Exit</button>
                    <button onClick={() => act(detail.id, 'cancel')} className="px-3 py-1.5 text-xs font-semibold border border-gray-300 dark:border-slate-600 rounded-lg text-gray-600 dark:text-slate-300">Cancel</button>
                  </>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                {([
                  ['Entry date', detail.entryDate], ['Exit at', detail.exitAt],
                  ['Driver', detail.driverName], ['Transporter', detail.transporterName],
                  ['Challan', detail.challanNo], ['Bill No', detail.billNo],
                  ['PO', detail.poId], ['Created by', detail.createdByName],
                ] as Array<[string, string | null]>).map(([label, value]) => (
                  <div key={label}>
                    <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">{label}</p>
                    <p className="text-gray-800 dark:text-slate-200 break-words">{value || '—'}</p>
                  </div>
                ))}
                <div className="col-span-2">
                  <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">Material</p>
                  <p className="text-gray-800 dark:text-slate-200">{detail.materialSummary || '—'}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">Remarks</p>
                  <p className="text-gray-800 dark:text-slate-200">{detail.remarks || '—'}</p>
                </div>
              </div>

              <DocumentUploader
                title="Supporting Documents"
                documents={attachments}
                canEdit={canDo('gate-entry', 'edit') && detail.status === 'ENTERED'}
                canDelete={canDo('gate-entry', 'edit') && detail.status === 'ENTERED'}
                category={uploadCategory}
                onCategoryChange={setUploadCategory}
                categories={[{value:'GATE_ENTRY',label:'Gate Entry'},{value:'DELIVERY_CHALLAN',label:'Delivery Challan'},{value:'SUPPLIER_INVOICE',label:'Supplier Invoice'},{value:'MATERIAL_PHOTO',label:'Material Photo'},{value:'OTHER',label:'Other'}]}
                onUpload={uploadAttachment}
                onDelete={removeAttachment}
                uploading={uploading}
                busyId={docBusyId}
              />
            </div>
          </div>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h2 className="font-bold text-gray-800 dark:text-slate-100 flex items-center gap-2"><FiTruck /> {detail.docNo}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">{detail.supplierName ?? 'No supplier'} · {detail.vehicleNo ?? 'no vehicle'}</p>
              </div>
              <button aria-label="Close" onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[detail.status] ?? STATUS_STYLES.CANCELLED}`}>{detail.status.replace(/_/g, ' ')}</span>
                {detail.status === 'ENTERED' && canDo('gate-entry', 'edit') && (
                  <>
                    <button onClick={() => act(detail.id, 'exit')} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg"><FiLogOut /> Record Exit</button>
                    <button onClick={() => act(detail.id, 'cancel')} className="px-3 py-1.5 text-xs font-semibold border border-gray-300 dark:border-slate-600 rounded-lg text-gray-600 dark:text-slate-300">Cancel</button>
                  </>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                {([
                  ['Entry date', detail.entryDate], ['Exit at', detail.exitAt],
                  ['Driver', detail.driverName], ['Transporter', detail.transporterName],
                  ['Challan', detail.challanNo], ['Bill No', detail.billNo],
                  ['PO', detail.poId], ['Created by', detail.createdByName],
                ] as Array<[string, string | null]>).map(([label, value]) => (
                  <div key={label}>
                    <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">{label}</p>
                    <p className="text-gray-800 dark:text-slate-200 break-words">{value || '—'}</p>
                  </div>
                ))}
                <div className="col-span-2">
                  <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">Material</p>
                  <p className="text-gray-800 dark:text-slate-200">{detail.materialSummary || '—'}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">Remarks</p>
                  <p className="text-gray-800 dark:text-slate-200">{detail.remarks || '—'}</p>
                </div>
              </div>

            </div>
          </div>
        </div>
      )}
    </div>
  );
}
