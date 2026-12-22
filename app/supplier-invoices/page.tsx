'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiPlus, FiX, FiPaperclip, FiSearch, FiEye, FiDownload, FiTrash2 } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';
import DocumentUploader, { type DocItem } from '@/components/DocumentUploader';

interface InvRow {
  id: string; docNo: string; supplierName: string | null; invoiceNo: string | null; status: string;
  totalAmount: string; itemCount: number; createdAt: string;
  attachmentCount?: number;
}
interface InvItem { id: string; productName: string; unit: string; quantity: string; rate: string; taxPercent: string | null; amount: string }
interface MatchLine { productName: string; invoiceQty: number; invoiceRate: number; grnAcceptedQty: number | null; poRate: number | null; flags: string[] }
interface InvDetail extends InvRow { items: InvItem[]; match: MatchLine[]; matchOk: boolean; subtotal: string; taxAmount: string; grnId: string | null; poId: string | null }
interface Attachment { id: string; category: string; invoiceId?: string | null; fileName: string; storedPath: string; mimeType: string; sizeBytes: number; uploadedByName: string | null; createdAt: string }
interface Option { id: string; name: string }
interface GrnOption { id: string; docNo: string; mrnNo: string | null; supplierName: string | null; status: string }

interface DraftLine { productId: string; productName: string; quantity: string; rate: string; taxPercent: string }

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
  SUBMITTED: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  APPROVED: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  PAID: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  REJECTED: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
};

const FLAG_STYLES: Record<string, string> = {
  QTY_OVER_GRN: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  RATE_DIFF: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  NO_GRN: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
};

export default function SupplierInvoicesPage() {
  const { canDo } = useAuth();
  const [rows, setRows] = useState<InvRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [message, setMessage] = useState('');
  const [detail, setDetail] = useState<InvDetail | null>(null);
  const [detailAttachments, setDetailAttachments] = useState<Attachment[]>([]);
  const [invoiceDocs, setInvoiceDocs] = useState<DocItem[]>([]);
  const [docCategory, setDocCategory] = useState('SUPPLIER_INVOICE');
  const [docUploading, setDocUploading] = useState(false);
  const [docBusyId, setDocBusyId] = useState<string | null>(null);
  const [grnDocBusyId, setGrnDocBusyId] = useState<string | null>(null);
  const [grnDocError, setGrnDocError] = useState('');

  const loadInvoiceDocs = async (id: string) => {
    const res = await fetch(`/api/documents?entityType=supplier_invoice&entityId=${encodeURIComponent(id)}`);
    if (res.ok) { const d = await res.json(); setInvoiceDocs(Array.isArray(d) ? d : []); } else { setInvoiceDocs([]); }
  };
  const uploadInvoiceDocs = async (files: File[], category: string) => {
    if (!detail) return;
    setDocUploading(true);
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append('entityType', 'supplier_invoice');
        fd.append('entityId', detail.id);
        fd.append('category', category);
        fd.append('file', file);
        const res = await fetch('/api/documents', { method: 'POST', body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Upload failed for ${file.name}`);
      }
      await loadInvoiceDocs(detail.id);
      fetchRows();
    } finally { setDocUploading(false); }
  };
  const deleteInvoiceDoc = async (docId: string) => {
    if (!detail) return;
    setDocBusyId(docId);
    try {
      const res = await fetch(`/api/documents?id=${encodeURIComponent(docId)}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      await loadInvoiceDocs(detail.id);
      fetchRows();
    } finally { setDocBusyId(null); }
  };
  const [showCreate, setShowCreate] = useState(false);
  const [suppliers, setSuppliers] = useState<Option[]>([]);
  const [products, setProducts] = useState<Option[]>([]);
  const [grns, setGrns] = useState<GrnOption[]>([]);
  const [form, setForm] = useState({ supplierId: '', invoiceNo: '', invoiceDate: '', dueDate: '', grnId: '', remarks: '' });
  const [lines, setLines] = useState<DraftLine[]>([{ productId: '', productName: '', quantity: '', rate: '', taxPercent: '' }]);
  const [saving, setSaving] = useState(false);
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [paymentRef, setPaymentRef] = useState('');

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (status) sp.set('status', status);
      if (search.trim()) sp.set('search', search.trim());
      const res = await fetch(`/api/supplier-invoices?${sp}`);
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
      setStatusCounts(data.statusCounts ?? {});
    } catch { setPageLoadError(true); } finally { setLoading(false); }
  }, [page, status, search]);

  useEffect(() => { fetchRows(); }, [fetchRows]);

  const openCreate = async () => {
    setShowCreate(true);
    if (!suppliers.length) {
      const data = await fetch('/api/suppliers').then((r) => r.json()).catch(() => []);
      setSuppliers(Array.isArray(data) ? data : data.rows ?? []);
    }
    if (!products.length) {
      const data = await fetch('/api/products').then((r) => r.json()).catch(() => []);
      setProducts(Array.isArray(data) ? data : data.rows ?? []);
    }
    if (!grns.length) {
      const data = await (await fetch('/api/grn?status=POSTED&pageSize=100')).json();
      setGrns(data.rows ?? []);
    }
  };

  const openDetail = async (id: string) => {
    const res = await fetch(`/api/supplier-invoices/${id}`);
    if (!res.ok) return;
    const data: InvDetail = await res.json();
    setDetail(data);
    setPaymentRef('');
    setDetailAttachments([]);
    loadInvoiceDocs(data.id);
    if (data.grnId) {
      // Scope attachments to this invoice - a GRN can be shared by several invoices.
      const att = await fetch(`/api/grn/${data.grnId}/attachments?invoiceId=${encodeURIComponent(data.id)}`);
      if (att.ok) setDetailAttachments(await att.json());
    }
  };

  const deleteGrnDoc = async (attachmentId: string) => {
    if (!detail?.grnId) return;
    if (!window.confirm('Delete this uploaded document? This cannot be undone.')) return;
    setGrnDocBusyId(attachmentId);
    setGrnDocError('');
    try {
      const res = await fetch(`/api/grn/${detail.grnId}/attachments?attachmentId=${encodeURIComponent(attachmentId)}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      setDetailAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
      fetchRows();
    } catch (e) {
      setGrnDocError(e instanceof Error ? e.message : 'Delete failed');
    } finally { setGrnDocBusyId(null); }
  };

  const act = async (action: string) => {
    if (!detail) return;
    setMessage('');
    const res = await fetch(`/api/supplier-invoices/${detail.id}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, paymentRef: action === 'mark-paid' ? paymentRef : undefined }),
    });
    const data = await res.json();
    setMessage(res.ok ? `${action}: ${data.status}` : (data.error ?? 'Action failed'));
    openDetail(detail.id);
    fetchRows();
  };

  const create = async () => {
    setSaving(true); setMessage('');
    try {
      const res = await fetch('/api/supplier-invoices', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          grnId: form.grnId || undefined,
          invoiceDate: form.invoiceDate || undefined,
          dueDate: form.dueDate || undefined,
          items: lines.filter((l) => l.productId && Number(l.quantity) > 0 && l.rate !== '')
            .map((l) => ({
              productId: l.productId, quantity: Number(l.quantity), rate: Number(l.rate),
              taxPercent: l.taxPercent === '' ? undefined : Number(l.taxPercent),
            })),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setMessage(data.error ?? 'Create failed'); return; }
      let uploadNote = '';
      if (invoiceFile && form.grnId) {
        const fd = new FormData();
        fd.append('file', invoiceFile);
        fd.append('category', 'SUPPLIER_INVOICE');
        fd.append('invoiceId', data.id);
        const up = await fetch(`/api/grn/${form.grnId}/attachments`, { method: 'POST', body: fd });
        if (!up.ok) {
          const ue = await up.json().catch(() => ({}));
          uploadNote = ` · document upload failed: ${ue.error ?? up.status}`;
        }
      }
      setMessage(`Created ${data.docNo} · total ₹${Number(data.totalAmount).toLocaleString('en-IN')}${uploadNote}`);
      setShowCreate(false);
      setLines([{ productId: '', productName: '', quantity: '', rate: '', taxPercent: '' }]);
      setForm({ supplierId: '', invoiceNo: '', invoiceDate: '', dueDate: '', grnId: '', remarks: '' });
      setInvoiceFile(null);
      fetchRows();
      openDetail(data.id);
    } finally { setSaving(false); }
  };

  const totalDraft = lines.reduce((s, l) => {
    const base = (Number(l.quantity) || 0) * (Number(l.rate) || 0);
    return s + base + base * (Number(l.taxPercent) || 0) / 100;
  }, 0);
  const pages = Math.max(1, Math.ceil(total / 20));
  const totalInvoices = Object.values(statusCounts).reduce((sum, n) => sum + Number(n || 0), 0);
  const stats = [
    { key: '', label: 'Total invoices', value: totalInvoices, color: 'text-gray-900 dark:text-slate-100' },
    { key: 'DRAFT', label: 'Draft', value: statusCounts.DRAFT ?? 0, color: 'text-gray-600 dark:text-slate-300' },
    { key: 'SUBMITTED', label: 'Submitted', value: statusCounts.SUBMITTED ?? 0, color: 'text-yellow-600 dark:text-yellow-400' },
    { key: 'APPROVED', label: 'Approved', value: statusCounts.APPROVED ?? 0, color: 'text-green-600 dark:text-green-400' },
    { key: 'PAID', label: 'Paid', value: statusCounts.PAID ?? 0, color: 'text-emerald-600 dark:text-emerald-400' },
  ];

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="erp-page-title">Supplier Invoices</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Track supplier bills with PO-GRN-Invoice matching (financial only - no stock effect)</p>
        </div>
        {canDo('po', 'add') && (
          <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
            <FiPlus /> New Invoice
          </button>
        )}
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {stats.map((s) => (
          <button
            key={s.key || 'all'}
            type="button"
            onClick={() => { setStatus(s.key); setPage(1); }}
            className={`text-left rounded-xl border p-4 transition-colors ${
              status === s.key
                ? 'border-blue-500 bg-blue-50/70 dark:border-blue-400 dark:bg-blue-900/20'
                : 'border-gray-200 bg-white hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700/60'
            }`}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">{s.label}</p>
            <p className={`mt-2 text-2xl font-bold ${s.color}`}>{s.value}</p>
          </button>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-52 max-w-xl">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search invoice, supplier bill or supplier..."
            className={`${input} w-full pl-9`}
          />
        </div>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={input}>
          <option value="">All statuses</option>
          {['DRAFT', 'SUBMITTED', 'APPROVED', 'PAID', 'REJECTED'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        {(status || search) && (
          <button onClick={() => { setStatus(''); setSearch(''); setPage(1); }} className="text-xs font-semibold text-blue-600 hover:underline">
            Clear filters
          </button>
        )}
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Invoice</th>
                <th className="px-4 py-2.5">Supplier bill no</th>
                <th className="px-4 py-2.5">Supplier</th>
                <th className="px-4 py-2.5 text-center">Items</th>
                <th className="px-4 py-2.5">Docs</th>
                <th className="px-4 py-2.5 text-center">Total</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={8} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={8} className="px-4 py-10 text-center text-gray-400">No supplier invoices yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id} onClick={() => openDetail(r.id)} className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-700/50">
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.docNo}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.invoiceNo ?? '—'}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.supplierName ?? '—'}</td>
                    <td className="px-4 py-2.5 text-center">{r.itemCount}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{Number(r.attachmentCount ?? 0) > 0 ? <span className="inline-flex items-center gap-1 text-blue-600">📎{r.attachmentCount}</span> : <span className="text-gray-400">—</span>}</td>
                    <td className="px-4 py-2.5 text-center font-semibold text-gray-800 dark:text-slate-200">₹{Number(r.totalAmount).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[r.status] ?? ''}`}>{r.status}</span></td>
                    <td className="px-4 py-2.5 text-center">
                      <button onClick={(e) => { e.stopPropagation(); openDetail(r.id); }} className="text-blue-600 hover:text-blue-800" title="View invoice" aria-label="View invoice"><FiEye className="w-4 h-4" /></button>
                    </td>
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
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <h2 className="font-bold text-gray-800 dark:text-slate-100">New Supplier Invoice</h2>
              <button onClick={() => setShowCreate(false)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <select value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })} className={input}>
                  <option value="">Supplier…</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <input placeholder="Supplier bill no" value={form.invoiceNo} onChange={(e) => setForm({ ...form, invoiceNo: e.target.value })} className={input} />
                <input type="date" value={form.invoiceDate} onChange={(e) => setForm({ ...form, invoiceDate: e.target.value })} className={input} />
                <input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className={input} />
                <select value={form.grnId} onChange={(e) => setForm({ ...form, grnId: e.target.value })} className={input}>
                  <option value="">Link GRN (for matching)…</option>
                  {grns.map((g) => <option key={g.id} value={g.id}>{g.mrnNo ?? g.docNo}</option>)}
                </select>
                <div className="flex flex-wrap items-center gap-2 md:col-span-2">
                  <label className={`${input} flex cursor-pointer items-center gap-2 ${!form.grnId ? 'opacity-50' : ''}`} title={form.grnId ? 'Attach the supplier invoice document' : 'Link a GRN first'}>
                    {invoiceFile ? invoiceFile.name : 'Attach document (PDF / image)'}
                    <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" className="hidden" disabled={!form.grnId}
                      onChange={(e) => { setInvoiceFile(e.target.files?.[0] ?? null); e.target.value = ''; }} />
                  </label>
                  <label className={`${input} flex w-auto cursor-pointer items-center gap-2 ${!form.grnId ? 'opacity-50' : ''}`} title={form.grnId ? 'Capture the document with the camera' : 'Link a GRN first'}>
                    Take photo
                    <input type="file" accept="image/*" capture="environment" className="hidden" disabled={!form.grnId}
                      onChange={(e) => { setInvoiceFile(e.target.files?.[0] ?? null); e.target.value = ''; }} />
                  </label>
                  {invoiceFile && <button onClick={() => setInvoiceFile(null)} className="text-xs text-red-500 hover:underline">remove</button>}
                  {!form.grnId && <span className="text-[11px] text-gray-400">Link a GRN to attach the document.</span>}
                </div>
                <input placeholder="Remarks" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className={input} />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs uppercase tracking-wide text-gray-400">Lines</p>
                  <button onClick={() => setLines([...lines, { productId: '', productName: '', quantity: '', rate: '', taxPercent: '' }])}
                    className="text-xs px-2 py-1 rounded border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">+ Add line</button>
                </div>
                {lines.map((l, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_80px_80px_70px_32px] gap-2 items-center">
                    <select value={l.productId} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, productId: e.target.value } : x))} className={input}>
                      <option value="">Product…</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <input type="number" min="0" step="any" placeholder="Qty" value={l.quantity}
                      onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, quantity: e.target.value } : x))} className={input} />
                    <input type="number" min="0" step="any" placeholder="Rate" value={l.rate}
                      onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, rate: e.target.value } : x))} className={input} />
                    <input type="number" min="0" step="any" placeholder="Tax %" value={l.taxPercent}
                      onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, taxPercent: e.target.value } : x))} className={input} />
                    <button onClick={() => setLines(lines.filter((_, i) => i !== idx))} className="p-1.5 text-gray-400 hover:text-red-500 rounded"><FiX /></button>
                  </div>
                ))}
                <p className="text-right text-sm font-semibold text-gray-800 dark:text-slate-200">Total incl. tax: ₹{totalDraft.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Cancel</button>
              <button onClick={create} disabled={saving} className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50">{saving ? 'Saving…' : 'Create Invoice'}</button>
            </div>
          </div>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h2 className="font-bold text-gray-800 dark:text-slate-100">{detail.docNo}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">{detail.supplierName ?? 'No supplier'}{detail.invoiceNo ? ` · Bill ${detail.invoiceNo}` : ''}</p>
              </div>
              <button onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[detail.status] ?? ''}`}>{detail.status}</span>
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${detail.matchOk ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300'}`}>
                  {detail.matchOk ? '3-way match OK' : 'Match exceptions'}
                </span>
                {detail.status === 'DRAFT' && canDo('po', 'edit') && (
                  <button onClick={() => act('submit')} className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg">Submit</button>
                )}
                {detail.status === 'SUBMITTED' && canDo('po', 'approve') && (
                  <>
                    <button onClick={() => act('approve')} className="px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg">Approve</button>
                    <button onClick={() => act('reject')} className="px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg">Reject</button>
                  </>
                )}
                {detail.status === 'APPROVED' && canDo('po', 'approve') && (
                  <span className="flex items-center gap-2">
                    <input placeholder="Payment reference" value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} className={`${input} py-1 w-44`} />
                    <button onClick={() => act('mark-paid')} disabled={!paymentRef.trim()} className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg disabled:opacity-50">Mark paid</button>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3 text-sm">
                <div><p className="text-[10px] uppercase text-gray-400">Subtotal</p><p className="font-semibold">₹{Number(detail.subtotal).toLocaleString('en-IN')}</p></div>
                <div><p className="text-[10px] uppercase text-gray-400">Tax</p><p className="font-semibold">₹{Number(detail.taxAmount).toLocaleString('en-IN')}</p></div>
                <div><p className="text-[10px] uppercase text-gray-400">Total</p><p className="font-semibold">₹{Number(detail.totalAmount).toLocaleString('en-IN')}</p></div>
              </div>

              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-gray-500 dark:text-slate-400">
                  <tr><th className="py-1.5">Product</th><th className="py-1.5 text-center">Qty</th><th className="py-1.5 text-center">Rate</th><th className="py-1.5 text-center">Tax %</th><th className="py-1.5 text-center">Amount</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                  {detail.items.map((i) => (
                    <tr key={i.id}>
                      <td className="py-1.5 text-gray-700 dark:text-slate-300">{i.productName} <span className="text-gray-400">({i.unit})</span></td>
                      <td className="py-1.5 text-center">{Number(i.quantity)}</td>
                      <td className="py-1.5 text-center">{Number(i.rate).toFixed(2)}</td>
                      <td className="py-1.5 text-center">{i.taxPercent == null ? '—' : Number(i.taxPercent)}</td>
                      <td className="py-1.5 text-center">{Number(i.amount).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400 mb-2">PO-GRN-Invoice matching</h3>
                <table className="w-full text-sm">
                  <thead className="text-left text-xs uppercase text-gray-500 dark:text-slate-400">
                    <tr><th className="py-1.5">Product</th><th className="py-1.5 text-center">Inv qty</th><th className="py-1.5 text-center">GRN accepted</th><th className="py-1.5 text-center">Inv rate</th><th className="py-1.5 text-center">PO rate</th><th className="py-1.5">Flags</th></tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                    {detail.match.map((m, idx) => (
                      <tr key={idx}>
                        <td className="py-1.5 text-gray-700 dark:text-slate-300">{m.productName}</td>
                        <td className="py-1.5 text-center">{m.invoiceQty}</td>
                        <td className="py-1.5 text-center">{m.grnAcceptedQty ?? '—'}</td>
                        <td className="py-1.5 text-center">{m.invoiceRate.toFixed(2)}</td>
                        <td className="py-1.5 text-center">{m.poRate ?? '—'}</td>
                        <td className="py-1.5">
                          <span className="flex flex-wrap gap-1">
                            {m.flags.length === 0 ? <span className="text-green-600 text-xs font-semibold">OK</span>
                              : m.flags.map((f) => <span key={f} className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${FLAG_STYLES[f] ?? ''}`}>{f.replace(/_/g, ' ')}</span>)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <DocumentUploader
                title="Supporting Documents"
                documents={invoiceDocs}
                canEdit={canDo('po', 'edit') && detail.status === 'DRAFT'}
                canDelete={canDo('po', 'delete') && detail.status === 'DRAFT'}
                category={docCategory}
                onCategoryChange={setDocCategory}
                categories={[{value:'SUPPLIER_INVOICE',label:'Supplier Invoice'},{value:'DELIVERY_CHALLAN',label:'Delivery Challan'},{value:'PO_COPY',label:'PO Copy'},{value:'PAYMENT_PROOF',label:'Payment Proof'},{value:'OTHER',label:'Other'}]}
// @ts-ignore
                onUpload={uploadInvoiceDocs}
// @ts-ignore
                onDelete={deleteInvoiceDoc}
                uploading={docUploading}
                busyId={docBusyId}
              />
              {detail.grnId && (
                <div className="border-t border-gray-200 dark:border-slate-700 pt-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400 mb-2 flex items-center gap-1.5">
                    <FiPaperclip /> Invoice Documents ({detailAttachments.length})
                  </h3>
                  {detailAttachments.length === 0 ? (
                    <p className="text-sm text-gray-400">No invoice documents attached to the linked GRN.</p>
                  ) : (
                    <ul className="space-y-1">
                      {detailAttachments.map((a) => (
                        <li key={a.id} className="flex items-center justify-between gap-2 text-sm bg-gray-50 dark:bg-slate-700/50 rounded-lg px-3 py-1.5">
                          <span className="truncate min-w-0">
                            {a.fileName}
                            <span className="block text-[10px] text-gray-400">{(a.sizeBytes / 1024).toFixed(0)} KB{a.uploadedByName ? ` · ${a.uploadedByName}` : ''}</span>
                          </span>
                          <span className="flex items-center gap-3 shrink-0">
                            <a href={`/api/files/${a.storedPath}`} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-800" title="View" aria-label="View"><FiEye className="w-4 h-4" /></a>
                            <a href={`/api/files/${a.storedPath}`} download={a.fileName} className="text-blue-600 hover:text-blue-800" title="Download" aria-label="Download"><FiDownload className="w-4 h-4" /></a>
                            {canDo('grn', 'delete') && (
                              <button onClick={() => deleteGrnDoc(a.id)} disabled={grnDocBusyId === a.id}
                                className="text-red-600 hover:text-red-800 disabled:opacity-50" title="Delete" aria-label="Delete">
                                <FiTrash2 className="w-4 h-4" />
                              </button>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {grnDocError && <p className="text-xs text-red-600 mt-1">{grnDocError}</p>}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}