'use client';
import DateInput, { reportDateInputs } from '@/components/ui/DateInput';
import { fetchLookup } from '@/lib/clientLookup';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FiPlus, FiX, FiSearch, FiCheckCircle, FiPackage, FiPaperclip } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';
import DocumentUploader, { type DocItem } from '@/components/DocumentUploader';

interface GrnRow {
  id: string; docNo: string; supplierName: string | null; poId: string | null; status: string;
  receiptDate: string | null; createdAt: string; itemCount: number; billNo: string | null;
  attachmentCount?: number;
}
interface GrnItem {
  id: string; productName: string; unit: string; orderedQty: string; previousReceivedQty: string;
  receivedQty: string; acceptedQty: string; rejectedQty: string; damagedQty: string; rate: string;
}
interface GrnDetail extends GrnRow { challanNo: string | null; vehicleNo: string | null; gateEntryNo: string | null; items: GrnItem[] }
interface PoOption { id: string; docNo: string; supplierName: string; status: string }
interface PoLine { id: string; productId: string; productName: string; unit: string; orderedQty: string; receivedQty: string; rate: string }
interface PoDetail { id: string; docNo: string; warehouseId: string | null; items: PoLine[] }
interface Option { id: string; name: string }

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
  POSTED: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  CANCELLED: 'bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-400',
};

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

interface DraftLine { poItemId: string; productId: string; productName: string; unit: string; orderedQty: number; prevReceived: number; rate: number; receivedQty: string; acceptedQty: string; rejectedQty: string; damagedQty: string }

export default function GrnPage() {
  const { canDo } = useAuth();
  const [rows, setRows] = useState<GrnRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [detail, setDetail] = useState<GrnDetail | null>(null);
  const [message, setMessage] = useState('');
  const [modalError, setModalError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const createDateScope = useRef<HTMLDivElement>(null);
  const [lookupState, setLookupState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [lookupRetry, setLookupRetry] = useState(0);
  const [pos, setPos] = useState<PoOption[]>([]);
  const [warehouses, setWarehouses] = useState<Option[]>([]);
  const [selectedPo, setSelectedPo] = useState('');
  const [header, setHeader] = useState({ warehouseId: '', billNo: '', challanNo: '', vehicleNo: '', gateEntryNo: '', receiptDate: '' });
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [saving, setSaving] = useState(false);
  const [attachments, setAttachments] = useState<DocItem[]>([]);
  const [docBusyId, setDocBusyId] = useState<string | null>(null);
  const [uploadCategory, setUploadCategory] = useState('ORIGINAL_MRN');
  const [uploading, setUploading] = useState(false);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (search.trim()) sp.set('search', search.trim());
      if (status) sp.set('status', status);
      const res = await fetch(`/api/grn?${sp}`);
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
    } catch { setPageLoadError(true); } finally { setLoading(false); }
  }, [page, search, status]);

  useEffect(() => {
    // Initial list and non-search navigation start immediately.
    if (!search.trim()) { void fetchRows(); return; }
    const t = setTimeout(fetchRows, 250);
    return () => clearTimeout(t);
  }, [fetchRows, search]);

  useEffect(() => {
    if (!showCreate) return;
    const controller = new AbortController();
    Promise.all([fetchLookup<PoOption>('/api/po?status=ISSUED', controller.signal), fetchLookup<PoOption>('/api/po?status=PARTIAL_RECEIVED', controller.signal), fetchLookup<Option>('/api/warehouses', controller.signal)])
      .then(([issued, partial, warehouses]) => { if (!controller.signal.aborted) { setPos([...issued, ...partial]); setWarehouses(warehouses); setLookupState('ready'); } })
      .catch(() => { if (!controller.signal.aborted) setLookupState('error'); });
    return () => controller.abort();
  }, [showCreate, lookupRetry]);

  const selectPo = async (poId: string) => {
    setSelectedPo(poId);
    setDraftLines([]);
    if (!poId) return;
    const res = await fetch(`/api/po/${poId}`);
    if (!res.ok) return;
    const data = await res.json();
    const items = (data.items ?? []).map((i: { productId: string; productName: string; unit: string; quantity: string; rate: string }) => ({
      productId: i.productId, productName: i.productName, unit: i.unit,
      qtyOrdered: i.quantity, qtyReceived: i.quantity, qtyAccepted: i.quantity, qtyRejected: '0', qtyDamaged: '0', rate: i.rate,
    }));
    setDraftLines(items);
  };

  const loadAttachments = async (id: string) => {
    const res = await fetch(`/api/grn/${id}/attachments`);
    if (res.ok) { const d = await res.json(); setAttachments(Array.isArray(d) ? d : []); } else { setAttachments([]); }
  };
  const openDetail = async (id: string) => {
    setDetail(null); setAttachments([]); setMessage('');
    const res = await fetch(`/api/grn/${id}`);
    if (!res.ok) return;
    const data: GrnDetail = await res.json();
    setDetail(data);
    await loadAttachments(id);
  };

  const uploadAttachment = async (files: File[], cat: string) => {
    if (!detail) return;
    setUploading(true); setMessage('');
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('category', cat);
        const res = await fetch(`/api/grn/${detail.id}/attachments`, { method: 'POST', body: fd });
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
      const res = await fetch(`/api/grn/${detail.id}/attachments?attachmentId=${encodeURIComponent(attachmentId)}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      setMessage('Attachment deleted');
      await loadAttachments(detail.id);
      fetchRows();
    } finally { setDocBusyId(null); }
  };
  const post = async (id: string) => {
    setMessage('');
    const res = await fetch(`/api/grn/${id}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'post' }),
    });
    const data = await res.json();
    setMessage(res.ok ? `GRN posted (${data.lines} lines)` : (data.error ?? 'Posting failed'));
    fetchRows();
    if (detail?.id === id) openDetail(id);
  };

  const create = async () => {
    if (!reportDateInputs(createDateScope.current)) return;
    setSaving(true);
    setMessage('');
    setModalError('');
    try {
      const res = await fetch('/api/grn', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          poId: selectedPo || undefined,
          ...header,
          items: draftLines.filter((l) => Number(l.receivedQty) > 0).map((l) => ({
            poItemId: l.poItemId, productId: l.productId,
            receivedQty: Number(l.receivedQty), acceptedQty: Number(l.acceptedQty) || 0,
            rejectedQty: Number(l.rejectedQty) || 0, damagedQty: Number(l.damagedQty) || 0,
            rate: l.rate,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const raw = data.error ?? 'Could not create GRN.';
        const friendly =
          raw === 'Provide 1-100 line items'
            ? 'Please add at least one line item with a received quantity greater than 0.'
            : raw === 'warehouseId is required'
              ? 'Please select a warehouse before saving the GRN.'
              : raw;
        setModalError(friendly);
        return;
      }
      setMessage(`Created ${data.docNo} - post it to update stock`);
      setShowCreate(false);
      setDraftLines([]);
      setSelectedPo('');
      fetchRows();
      openDetail(data.id);
    } catch {
      setModalError('Could not confirm the save. Check the list before retrying.');
    } finally { setSaving(false); }
  };

  const pages = Math.max(1, Math.ceil(total / 20));
  const setLine = (idx: number, field: keyof DraftLine, value: string) =>
    setDraftLines(draftLines.map((l, i) => i === idx ? { ...l, [field]: value } : l));

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="erp-page-title">Goods Receipt Notes</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Receive against PO, inspect quantities, then post stock</p>
        </div>
        {canDo('grn', 'add') && (
          <button onClick={() => { setLookupState('loading'); setModalError(''); setShowCreate(true); }} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
            <FiPlus /> New GRN
          </button>
        )}
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 flex flex-wrap gap-3 items-center">
        <div className="relative max-w-md flex-1 min-w-52">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search GRN no, supplier, bill, challan..." className={`${input} w-full pl-9`} />
        </div>
        <select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={input}>
          <option value="">All statuses</option>
          <option value="DRAFT">DRAFT</option>
          <option value="POSTED">POSTED</option>
        </select>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">GRN No</th>
                <th className="px-4 py-2.5">Supplier</th>
                <th className="px-4 py-2.5">Bill</th>
                <th className="px-4 py-2.5 text-center">Items</th>
                <th className="px-4 py-2.5">Docs</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">No GRNs yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id} onClick={() => openDetail(r.id)} className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-700/50">
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.docNo}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.supplierName ?? '—'}</td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{r.billNo ?? '—'}</td>
                    <td className="px-4 py-2.5 text-center text-gray-600 dark:text-slate-300">{r.itemCount}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{Number(r.attachmentCount ?? 0) > 0 ? <span className="inline-flex items-center gap-1 text-blue-600"><FiPaperclip className="w-3.5 h-3.5" />{r.attachmentCount}</span> : <span className="text-gray-400">—</span>}</td>
                    <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[r.status] ?? STATUS_STYLES.DRAFT}`}>{r.status.replace(/_/g, ' ')}</span></td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{r.receiptDate ?? new Date(r.createdAt).toLocaleDateString()}</td>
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
        <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-4 overflow-y-auto" onClick={() => setShowCreate(false)}>
          <div role="dialog" aria-label="New Goods Receipt Note" aria-modal="true" ref={createDateScope} className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <h2 className="font-bold text-gray-800 dark:text-slate-100">New Goods Receipt Note</h2>
              <button aria-label="Close" onClick={() => setShowCreate(false)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              {lookupState === 'loading' && <p role="status" className="text-sm text-blue-600 dark:text-blue-300">Loading form options…</p>}
              {lookupState === 'error' && <p role="alert" className="text-sm text-red-600 dark:text-red-400">Could not load form options. <button type="button" className="underline" onClick={() => { setLookupState('loading'); setLookupRetry(n => n + 1); }}>Retry</button></p>}
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <label className="erp-field"><span>Purchase Order</span>
                  <select value={selectedPo} onChange={(e) => selectPo(e.target.value)} className={input}>
                    <option value="">Against PO…</option>
                    {pos.map((p) => <option key={p.id} value={p.id}>{p.docNo} - {p.supplierName}</option>)}
                  </select>
                </label>
                <label className="erp-field"><span>Warehouse *</span>
                  <select value={header.warehouseId} onChange={(e) => setHeader({ ...header, warehouseId: e.target.value })} className={input}>
                    <option value="">Select warehouse…</option>
                    {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </label>
                <div className="erp-field"><label htmlFor="grn-receipt-date">Receipt Date</label>
                  <DateInput id="grn-receipt-date" value={header.receiptDate} onValueChange={(iso) => setHeader({ ...header, receiptDate: iso })} aria-label="Receipt Date" className={input} />
                </div>
                <label className="erp-field"><span>Bill No</span>
                  <input placeholder="Supplier bill number" value={header.billNo} onChange={(e) => setHeader({ ...header, billNo: e.target.value })} className={input} />
                </label>
                <label className="erp-field"><span>Challan No</span>
                  <input placeholder="Delivery challan number" value={header.challanNo} onChange={(e) => setHeader({ ...header, challanNo: e.target.value })} className={input} />
                </label>
                <label className="erp-field"><span>Vehicle No</span>
                  <input placeholder="e.g. GJ01AB1234" value={header.vehicleNo} onChange={(e) => setHeader({ ...header, vehicleNo: e.target.value })} className={input} />
                </label>
              </div>

              {draftLines.length === 0 ? (
                <p className="text-sm text-gray-400 py-6 text-center">Select a purchase order first - line items will load automatically.</p>
              ) : (
                <div className="space-y-2">
                  <div className="hidden md:grid grid-cols-[1fr_repeat(6,80px)] gap-2 text-[11px] uppercase tracking-wide text-gray-400 px-1">
                    <span>Product</span><span>Ordered</span><span>Prev recd</span><span>Received</span><span>Accepted</span><span>Rejected</span><span>Damaged</span>
                  </div>
                  {draftLines.map((l, idx) => (
                    <div key={l.poItemId} className="grid grid-cols-2 md:grid-cols-[1fr_repeat(6,80px)] gap-2 items-center rounded-lg border p-3 md:p-0 md:border-0 border-gray-200 dark:border-slate-700">
                      <span className="col-span-2 md:col-span-1 text-sm text-gray-700 dark:text-slate-300 truncate">{l.productName} <span className="text-gray-400">({l.unit})</span></span>
                      <span className="text-sm text-gray-500 dark:text-slate-400 md:text-right"><span className="md:hidden">Ordered </span>{l.orderedQty}</span>
                      <span className="text-sm text-gray-500 dark:text-slate-400 md:text-right"><span className="md:hidden">Previous </span>{l.prevReceived}</span>
                      <label className="min-w-0"><span className="block md:hidden text-xs mb-1 text-gray-600 dark:text-slate-300">Received</span>
                        <input aria-label={`Received quantity for ${l.productName}`} type="number" min="0" step="any" value={l.receivedQty} onChange={(e) => setLine(idx, 'receivedQty', e.target.value)} className={input + ' w-full min-w-0'} />
                      </label>
                      <label className="min-w-0"><span className="block md:hidden text-xs mb-1 text-gray-600 dark:text-slate-300">Accepted</span>
                        <input aria-label={`Accepted quantity for ${l.productName}`} type="number" min="0" step="any" value={l.acceptedQty} onChange={(e) => setLine(idx, 'acceptedQty', e.target.value)} className={input + ' w-full min-w-0'} />
                      </label>
                      <label className="min-w-0"><span className="block md:hidden text-xs mb-1 text-gray-600 dark:text-slate-300">Rejected</span>
                        <input aria-label={`Rejected quantity for ${l.productName}`} type="number" min="0" step="any" value={l.rejectedQty} onChange={(e) => setLine(idx, 'rejectedQty', e.target.value)} className={input + ' w-full min-w-0'} />
                      </label>
                      <label className="min-w-0"><span className="block md:hidden text-xs mb-1 text-gray-600 dark:text-slate-300">Damaged</span>
                        <input aria-label={`Damaged quantity for ${l.productName}`} type="number" min="0" step="any" value={l.damagedQty} onChange={(e) => setLine(idx, 'damagedQty', e.target.value)} className={input + ' w-full min-w-0'} />
                      </label>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 space-y-3">
              {modalError && (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">{modalError}</div>
              )}
              <div className="flex justify-end gap-2">
                <button onClick={() => { setShowCreate(false); setModalError(''); }} className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Cancel</button>
                <button onClick={create} disabled={saving || lookupState !== 'ready'} className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50">{saving ? 'Saving...' : 'Create Draft'}</button>
              </div>
            </div>
        </div>
          </div>
      )}

      {detail && (
        <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-4 overflow-y-auto" onClick={() => setDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h2 className="font-bold text-gray-800 dark:text-slate-100 flex items-center gap-2"><FiPackage /> {detail.docNo}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">{detail.supplierName ?? 'No supplier'}{detail.billNo ? ` · Bill ${detail.billNo}` : ''}{detail.vehicleNo ? ` · ${detail.vehicleNo}` : ''}</p>
              </div>
              <button aria-label="Close" onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[detail.status] ?? STATUS_STYLES.DRAFT}`}>{detail.status.replace(/_/g, ' ')}</span>
                <a href={`/grn/${detail.id}/mrn`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-800/60">
                  MRN Print
                </a>
                {detail.status === 'DRAFT' && canDo('grn', 'approve') && (
                  <button onClick={() => post(detail.id)} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg">
                    <FiCheckCircle /> Post to Stock
                  </button>
                )}
              </div>
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-gray-500 dark:text-slate-400">
                  <tr><th className="py-1.5">Product</th><th className="py-1.5 text-center">Received</th><th className="py-1.5 text-center">Accepted</th><th className="py-1.5 text-center">Rejected</th><th className="py-1.5 text-center">Damaged</th><th className="py-1.5 text-center">Rate</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                  {detail.items.map((i) => (
                    <tr key={i.id}>
                      <td className="py-1.5 text-gray-700 dark:text-slate-300">{i.productName} <span className="text-gray-400">({i.unit})</span></td>
                      <td className="py-1.5 text-center">{Number(i.receivedQty)}</td>
                      <td className="py-1.5 text-center text-green-600">{Number(i.acceptedQty)}</td>
                      <td className="py-1.5 text-center text-red-500">{Number(i.rejectedQty)}</td>
                      <td className="py-1.5 text-center text-yellow-600">{Number(i.damagedQty)}</td>
                      <td className="py-1.5 text-center">{Number(i.rate).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <DocumentUploader
                title="Supporting Documents"
                documents={attachments}
                canEdit={canDo('grn', 'edit') && detail.status === 'DRAFT'}
                canDelete={canDo('grn', 'delete') && detail.status === 'DRAFT'}
                category={uploadCategory}
                onCategoryChange={setUploadCategory}
                categories={[{value:'ORIGINAL_MRN',label:'Original MRN'},{value:'SUPPLIER_INVOICE',label:'Supplier Invoice'},{value:'DELIVERY_CHALLAN',label:'Delivery Challan'},{value:'GATE_ENTRY',label:'Gate Entry'},{value:'MATERIAL_PHOTO',label:'Material Photograph'},{value:'QUALITY_REPORT',label:'Quality Inspection Report'}]}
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
        <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-4 overflow-y-auto" onClick={() => setDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h2 className="font-bold text-gray-800 dark:text-slate-100 flex items-center gap-2"><FiPackage /> {detail.docNo}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">{detail.supplierName ?? 'No supplier'}{detail.billNo ? ` · Bill ${detail.billNo}` : ''}{detail.vehicleNo ? ` · ${detail.vehicleNo}` : ''}</p>
              </div>
              <button aria-label="Close" onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[detail.status] ?? STATUS_STYLES.DRAFT}`}>{detail.status.replace(/_/g, ' ')}</span>
                <a href={`/grn/${detail.id}/mrn`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-800/60">
                  MRN Print
                </a>
                {detail.status === 'DRAFT' && canDo('grn', 'approve') && (
                  <button onClick={() => post(detail.id)} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg">
                    <FiCheckCircle /> Post to Stock
                  </button>
                )}
              </div>
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-gray-500 dark:text-slate-400">
                  <tr><th className="py-1.5">Product</th><th className="py-1.5 text-center">Received</th><th className="py-1.5 text-center">Accepted</th><th className="py-1.5 text-center">Rejected</th><th className="py-1.5 text-center">Damaged</th><th className="py-1.5 text-center">Rate</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                  {detail.items.map((i) => (
                    <tr key={i.id}>
                      <td className="py-1.5 text-gray-700 dark:text-slate-300">{i.productName} <span className="text-gray-400">({i.unit})</span></td>
                      <td className="py-1.5 text-center">{Number(i.receivedQty)}</td>
                      <td className="py-1.5 text-center text-green-600">{Number(i.acceptedQty)}</td>
                      <td className="py-1.5 text-center text-red-500">{Number(i.rejectedQty)}</td>
                      <td className="py-1.5 text-center text-yellow-600">{Number(i.damagedQty)}</td>
                      <td className="py-1.5 text-center">{Number(i.rate).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <DocumentUploader
                title="Supporting Documents"
                documents={attachments}
                canEdit={canDo('grn', 'edit') && detail.status === 'DRAFT'}
                canDelete={canDo('grn', 'delete') && detail.status === 'DRAFT'}
                category={uploadCategory}
                onCategoryChange={setUploadCategory}
                categories={[{value:'ORIGINAL_MRN',label:'Original MRN'},{value:'SUPPLIER_INVOICE',label:'Supplier Invoice'},{value:'DELIVERY_CHALLAN',label:'Delivery Challan'},{value:'GATE_ENTRY',label:'Gate Entry'},{value:'MATERIAL_PHOTO',label:'Material Photograph'},{value:'QUALITY_REPORT',label:'Quality Inspection Report'}]}
                onUpload={uploadAttachment}
                onDelete={removeAttachment}
                uploading={uploading}
                busyId={docBusyId}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
