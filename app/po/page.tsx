'use client';
import { fetchLookup } from '@/lib/clientLookup';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiPlus, FiX, FiSearch, FiCheck, FiSend, FiTrash2, FiEye, FiPackage, FiFileText } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface PoRow {
  id: string; docNo: string; supplierName: string; status: string; createdAt: string;
  itemCount: number; orderedTotal: string; receivedTotal: string; projectSite: string | null; projectName?: string | null; warehouseName?: string | null;
}
interface PoItem {
  id: string; productName: string; unit: string; orderedQty: string; rate: string; taxPercent: string;
  receivedQty: string; acceptedQty: string; rejectedQty: string;
}
interface ApprovalStep { stepNo: number; requiredRole: string; decision: string | null; approverName: string | null }
interface LinkedGrn { id: string; docNo: string; status: string; receiptDate: string | null }
interface PoDetail extends PoRow {
  paymentTerms: string | null; deliveryTerms: string | null; remarks: string | null;
  items: PoItem[]; approvals: ApprovalStep[]; grns: LinkedGrn[];
}
interface Option { id: string; name: string }
interface WarehouseOption extends Option { projectId?: string | null; shared?: number | boolean | string; status?: string }
interface ProjectOption extends Option { status?: string }

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
  SUBMITTED: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  APPROVED: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  ISSUED: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  PARTIAL_RECEIVED: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
  RECEIVED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  REJECTED: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  CANCELLED: 'bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-400',
};

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

export default function PoPage() {
  const { canDo } = useAuth();
  const [rows, setRows] = useState<PoRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [sortKey, setSortKey] = useState<keyof PoRow | 'invoice' | ''>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [detail, setDetail] = useState<PoDetail | null>(null);
  const [message, setMessage] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [lookupState, setLookupState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [lookupRetry, setLookupRetry] = useState(0);
  const [suppliers, setSuppliers] = useState<Option[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [products, setProducts] = useState<Option[]>([]);
  const [lookups, setLookups] = useState<{ projects: ProjectOption[]; departments: Record<string, unknown>[]; workLocations: Record<string, unknown>[]; costCentres: Record<string, unknown>[]; taxes: Record<string, unknown>[]; terms: Record<string, unknown>[] }>({ projects: [], departments: [], workLocations: [], costCentres: [], taxes: [], terms: [] });
  const [form, setForm] = useState({ supplierId: '', warehouseId: '', projectId: '', departmentId: '', workLocationId: '', costCentreId: '', taxProfileId: '', paymentTermsId: '', orderDate: '', expectedDate: '', deliveryTerms: '', remarks: '' });
  const [lines, setLines] = useState<Array<{ productId: string; orderedQty: string; rate: string; taxPercent: string }>>([{ productId: '', orderedQty: '', rate: '', taxPercent: '18' }]);
  const [saving, setSaving] = useState(false);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (search.trim()) sp.set('search', search.trim());
      if (status) sp.set('status', status);
      const res = await fetch(`/api/po?${sp}`);
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
    } catch { setPageLoadError(true); } finally { setLoading(false); }
  }, [page, search, status]);

  useEffect(() => {
    // Initial list and non-search navigation start immediately.
    const t = setTimeout(fetchRows, search.trim() ? 250 : 0);
    return () => clearTimeout(t);
  }, [fetchRows, search]);

  useEffect(() => {
    if (!showCreate) return;
    const controller = new AbortController();
    Promise.all([fetchLookup<Option>('/api/suppliers', controller.signal), fetchLookup<WarehouseOption>('/api/warehouses', controller.signal), fetchLookup<Option>('/api/products', controller.signal)])
      .then(([suppliers, warehouses, products]) => { if (!controller.signal.aborted) { setSuppliers(suppliers); setWarehouses(warehouses); setProducts(products); setLookupState('ready'); } })
      .catch(() => { if (!controller.signal.aborted) setLookupState('error'); });
    // Classification / tax / payment-term sources (best effort).
    Promise.allSettled([
      fetch('/api/projects/context', { signal: controller.signal }).then(r => r.ok ? r.json() : {}),
      fetch('/api/masters/departments', { signal: controller.signal }).then(r => r.ok ? r.json() : []),
      fetch('/api/masters/work-locations', { signal: controller.signal }).then(r => r.ok ? r.json() : []),
      fetch('/api/masters/cost_centres', { signal: controller.signal }).then(r => r.ok ? r.json() : []),
      fetch('/api/tax-rates', { signal: controller.signal }).then(r => r.ok ? r.json() : []),
      fetch('/api/masters/payment-terms', { signal: controller.signal }).then(r => r.ok ? r.json() : []),
    ]).then(([proj, dept, loc, cc, taxes, terms]) => {
      if (controller.signal.aborted) return;
      const list = (v: PromiseSettledResult<unknown>) => v.status === 'fulfilled' && Array.isArray(v.value) ? v.value as Record<string, unknown>[] : [];
      const projData = proj.status === 'fulfilled' ? (proj.value as { projects?: ProjectOption[] }) : {};
      const projects = Array.isArray(projData.projects) ? projData.projects.filter(p => (p.status ?? 'ACTIVE') === 'ACTIVE') : [];
      if (projects.length === 1) setForm(prev => prev.projectId === projects[0].id ? prev : { ...prev, projectId: projects[0].id, warehouseId: '', departmentId: '', workLocationId: '', costCentreId: '' });
      setLookups({ projects, departments: list(dept), workLocations: list(loc), costCentres: list(cc), taxes: list(taxes), terms: list(terms) });
    });
    return () => controller.abort();
  }, [showCreate, lookupRetry]);

  const openDetail = async (id: string) => {
    const res = await fetch(`/api/po/${id}`);
    if (res.ok) setDetail(await res.json());
  };

  const act = async (id: string, action: string) => {
    setMessage('');
    const res = await fetch(`/api/po/${id}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    setMessage(res.ok ? `PO ${action}: ${data.status}` : (data.error ?? 'Action failed'));
    fetchRows();
    if (detail?.id === id) openDetail(id);
  };

  const create = async () => {
    if (!form.projectId || !form.warehouseId) {
      setMessage('Select an active project and its warehouse before creating a purchase order.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch('/api/po', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          items: lines.filter((l) => l.productId && Number(l.orderedQty) > 0)
            .map((l) => ({ productId: l.productId, orderedQty: Number(l.orderedQty), rate: Number(l.rate) || 0, taxPercent: Number(l.taxPercent) || 0 })),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setMessage(data.error ?? 'Create failed'); return; }
      setMessage(`Created ${data.docNo}`);
      setShowCreate(false);
      setLines([{ productId: '', orderedQty: '', rate: '', taxPercent: '18' }]);
      fetchRows();
    } finally { setSaving(false); }
  };

  const pages = Math.max(1, Math.ceil(total / 20));

  const toggleSort = (key: keyof PoRow | 'invoice') => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };
  const sortedRows = (() => {
    if (!sortKey) return rows;
    const key = sortKey === 'invoice' ? 'docNo' : sortKey;
    return [...rows].sort((a, b) => {
      const av = a[key], bv = b[key];
      const an = Number(av), bn = Number(bv);
      const numeric = av !== '' && bv !== '' && av != null && bv != null && Number.isFinite(an) && Number.isFinite(bn);
      const cmp = numeric ? an - bn : String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true, sensitivity: 'base' });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  })();
  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="erp-page-title">Purchase Orders</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Create, approve, issue and track receipts</p>
        </div>
        {canDo('po', 'add') && (
          <button onClick={() => { setLookupState('loading'); setShowCreate(true); }} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
            <FiPlus /> New Purchase Order
          </button>
        )}
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 flex flex-wrap gap-3 items-center">
        <div className="relative max-w-md flex-1 min-w-52">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search PO no, supplier, site..." className={`${input} w-full pl-9`} />
        </div>
        <select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={input}>
          <option value="">All statuses</option>
          {['DRAFT', 'SUBMITTED', 'APPROVED', 'ISSUED', 'PARTIAL_RECEIVED', 'RECEIVED', 'CANCELLED'].map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
        </select>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th onClick={() => toggleSort('docNo')} aria-sort={sortKey === 'docNo' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'} className="sortable px-4 py-2.5">PO No<span className="sort-ind" aria-hidden="true">{sortKey === 'docNo' ? (sortDir === 'asc' ? '▲' : '▼') : '↕'}</span></th>
                <th onClick={() => toggleSort('supplierName')} aria-sort={sortKey === 'supplierName' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'} className="sortable px-4 py-2.5">Supplier<span className="sort-ind" aria-hidden="true">{sortKey === 'supplierName' ? (sortDir === 'asc' ? '▲' : '▼') : '↕'}</span></th>
                <th className="px-4 py-2.5">Project Name</th>
                <th className="px-4 py-2.5">Warehouse Name</th>
                <th onClick={() => toggleSort('orderedTotal')} aria-sort={sortKey === 'orderedTotal' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'} className="sortable px-4 py-2.5 text-center">Ordered<span className="sort-ind" aria-hidden="true">{sortKey === 'orderedTotal' ? (sortDir === 'asc' ? '▲' : '▼') : '↕'}</span></th>
                <th onClick={() => toggleSort('receivedTotal')} aria-sort={sortKey === 'receivedTotal' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'} className="sortable px-4 py-2.5 text-center">Received<span className="sort-ind" aria-hidden="true">{sortKey === 'receivedTotal' ? (sortDir === 'asc' ? '▲' : '▼') : '↕'}</span></th>
                <th onClick={() => toggleSort('status')} aria-sort={sortKey === 'status' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'} className="sortable px-4 py-2.5">Status<span className="sort-ind" aria-hidden="true">{sortKey === 'status' ? (sortDir === 'asc' ? '▲' : '▼') : '↕'}</span></th>
                <th onClick={() => toggleSort('createdAt')} aria-sort={sortKey === 'createdAt' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'} className="sortable px-4 py-2.5">Created<span className="sort-ind" aria-hidden="true">{sortKey === 'createdAt' ? (sortDir === 'asc' ? '▲' : '▼') : '↕'}</span></th>
                <th onClick={() => toggleSort('invoice')} aria-sort={sortKey === 'invoice' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'} className="sortable px-4 py-2.5 text-center">Invoice<span className="sort-ind" aria-hidden="true">{sortKey === 'invoice' ? (sortDir === 'asc' ? '▲' : '▼') : '↕'}</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={9} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={9} className="px-4 py-10 text-center text-gray-400">No purchase orders yet</td></tr>
                : sortedRows.map((r) => (
                  <tr key={r.id} onClick={() => openDetail(r.id)} className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-700/50">
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.docNo}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.supplierName}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.projectName || r.projectSite || 'Not assigned'}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.warehouseName || 'Not assigned'}</td>
                    <td className="px-4 py-2.5 text-center text-gray-600 dark:text-slate-300">{Number(r.orderedTotal)}</td>
                    <td className="px-4 py-2.5 text-center text-gray-600 dark:text-slate-300">{Number(r.receivedTotal)}</td>
                    <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[r.status] ?? STATUS_STYLES.DRAFT}`}>{r.status.replace(/_/g, ' ')}</span></td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{new Date(r.createdAt).toLocaleString()}</td>
                    <td className="px-4 py-2.5 text-center">
                      <a
                        href={`/po/${r.id}/invoice`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 text-[11px] font-bold hover:bg-blue-200 dark:hover:bg-blue-800/60 transition-colors"
                        title="Open printable invoice (PDF)"
                      >
                        <FiFileText className="w-3.5 h-3.5" /> PDF
                      </a>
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
        <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-4 overflow-y-auto" onClick={() => setShowCreate(false)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <h2 className="font-bold text-gray-800 dark:text-slate-100">New Purchase Order</h2>
              <button aria-label="Close" onClick={() => setShowCreate(false)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              {lookupState === 'loading' && <p role="status" className="text-sm text-blue-600 dark:text-blue-300">Loading form options…</p>}
              {lookupState === 'error' && <p role="alert" className="text-sm text-red-600 dark:text-red-400">Could not load form options. <button type="button" className="underline" onClick={() => { setLookupState('loading'); setLookupRetry(n => n + 1); }}>Retry</button></p>}
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 gap-3 items-end [&>*]:w-full [&>*]:min-w-0 [&_select]:w-full [&_select]:min-w-0 [&_input]:w-full [&_input]:min-w-0">
                <select aria-label="Supplier" value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })} className={input}>
                  <option value="">Select supplier…</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <label className="flex flex-col gap-1 text-xs font-medium text-gray-700 dark:text-slate-300">Project *
                  <select required value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value, warehouseId: '', departmentId: '', workLocationId: '', costCentreId: '' })} className={input}>
                    <option value="">Select project…</option>
                    {lookups.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-gray-700 dark:text-slate-300">Warehouse *
                  <select required value={form.warehouseId} disabled={!form.projectId} onChange={(e) => setForm({ ...form, warehouseId: e.target.value })} className={input}>
                    <option value="">{form.projectId ? 'Select warehouse…' : 'Select a project first'}</option>
                    {warehouses.filter(w => (w.status ?? 'ACTIVE') === 'ACTIVE' && (w.projectId === form.projectId || w.shared === true || Number(w.shared) === 1)).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium text-gray-700 dark:text-slate-300">Order Date<input type="date" value={form.orderDate} onChange={(e) => setForm({ ...form, orderDate: e.target.value })} className={input} /></label>
                <label className="flex flex-col gap-1 text-xs font-medium text-gray-700 dark:text-slate-300">Expected Delivery Date<input type="date" value={form.expectedDate} onChange={(e) => setForm({ ...form, expectedDate: e.target.value })} className={input} /></label>
                <select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value, costCentreId: '' })} className={input} aria-label="Department">
                  <option value="">Department…</option>
                  {lookups.departments.filter((d) => !form.projectId || !d.projectId || d.projectId === form.projectId).map((d) => <option key={String(d.id)} value={String(d.id)}>{String(d.name)}</option>)}
                </select>
                <select value={form.workLocationId} onChange={(e) => setForm({ ...form, workLocationId: e.target.value })} className={input} aria-label="Work Location">
                  <option value="">Work location…</option>
                  {lookups.workLocations.filter((l) => !form.projectId || l.projectId === form.projectId).map((l) => <option key={String(l.id)} value={String(l.id)}>{String(l.name)}</option>)}
                </select>
                <select value={form.costCentreId} onChange={(e) => setForm({ ...form, costCentreId: e.target.value })} className={input} aria-label="Cost Centre">
                  <option value="">Cost centre…</option>
                  {lookups.costCentres
                    .filter((cc) => (!form.projectId || !cc.projectId || cc.projectId === form.projectId) && (!form.departmentId || !cc.departmentId || cc.departmentId === form.departmentId))
                    .map((cc) => <option key={String(cc.id)} value={String(cc.id)}>{String(cc.name)}</option>)}
                </select>
                <select value={form.taxProfileId} onChange={(e) => setForm({ ...form, taxProfileId: e.target.value })} className={input} aria-label="Tax Configuration">
                  <option value="">Tax configuration…</option>
                  {lookups.taxes.map((t) => <option key={String(t.id)} value={String(t.id)}>{String(t.name)} ({String(t.ratePercent)}%)</option>)}
                </select>
                <select value={form.paymentTermsId} onChange={(e) => setForm({ ...form, paymentTermsId: e.target.value })} className={input} aria-label="Payment Terms">
                  <option value="">Payment terms…</option>
                  {lookups.terms.map((t) => <option key={String(t.id)} value={String(t.id)}>{String(t.name)} ({String(t.days ?? 0)} days)</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <div className="hidden sm:grid sm:grid-cols-[minmax(0,1fr)_90px_90px_80px_32px] gap-2 text-[11px] uppercase tracking-wide text-gray-400 px-1">
                  <span>Product</span><span>Qty</span><span>Rate</span><span>GST %</span><span />
                </div>
                {lines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-3 sm:grid-cols-[minmax(0,1fr)_90px_90px_80px_32px] gap-2 items-end [&>select]:col-span-3 sm:[&>select]:col-span-1 rounded-lg border border-gray-200 dark:border-slate-700 p-3 sm:border-0 sm:p-0 [&>*]:w-full [&>*]:min-w-0 [&_select]:w-full [&_select]:min-w-0 [&_input]:w-full [&_input]:min-w-0">
                    <select aria-label="Product" value={line.productId} onChange={(e) => setLines(lines.map((l, i) => i === idx ? { ...l, productId: e.target.value } : l))} className={input}>
                      <option value="">Select…</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <label className="min-w-0"><span className="mb-1 block text-[11px] text-gray-500 dark:text-slate-400 sm:sr-only">Qty</span><input type="number" min="0.0001" step="any" value={line.orderedQty} onChange={(e) => setLines(lines.map((l, i) => i === idx ? { ...l, orderedQty: e.target.value } : l))} className={input} /></label>
                    <label className="min-w-0"><span className="mb-1 block text-[11px] text-gray-500 dark:text-slate-400 sm:sr-only">Rate</span><input type="number" min="0" step="any" value={line.rate} onChange={(e) => setLines(lines.map((l, i) => i === idx ? { ...l, rate: e.target.value } : l))} className={input} /></label>
                    <label className="min-w-0"><span className="mb-1 block text-[11px] text-gray-500 dark:text-slate-400 sm:sr-only">GST %</span><input type="number" min="0" step="any" value={line.taxPercent} onChange={(e) => setLines(lines.map((l, i) => i === idx ? { ...l, taxPercent: e.target.value } : l))} className={input} /></label>
                    <button onClick={() => setLines(lines.length > 1 ? lines.filter((_, i) => i !== idx) : lines)} aria-label="Remove line" className="p-2 text-gray-400 hover:text-red-500"><FiTrash2 /></button>
                  </div>
                ))}
                <button onClick={() => setLines([...lines, { productId: '', orderedQty: '', rate: '', taxPercent: '18' }])} className="text-sm text-blue-600 hover:text-blue-800 flex items-center gap-1"><FiPlus /> Add line</button>
              </div>
              <p className="text-sm font-semibold text-gray-700 dark:text-slate-300 text-right">
                Total: ₹{lines.reduce((sum, l) => sum + (Number(l.orderedQty) || 0) * (Number(l.rate) || 0) * (1 + (Number(l.taxPercent) || 0) / 100), 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </p>
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Cancel</button>
              <button onClick={create} disabled={saving || lookupState !== 'ready' || !form.projectId || !form.warehouseId || !form.supplierId || !lines.some((l) => l.productId && Number(l.orderedQty) > 0 && l.rate !== '' && Number(l.rate) >= 0)} className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50">{saving ? 'Saving...' : 'Create Draft'}</button>
            </div>
          </div>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-4 overflow-y-auto" onClick={() => setDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h2 className="font-bold text-gray-800 dark:text-slate-100">{detail.docNo}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">{detail.supplierName}{detail.projectSite ? ` · ${detail.projectSite}` : ''}</p>
              </div>
              <button aria-label="Close" onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[detail.status] ?? STATUS_STYLES.DRAFT}`}>{detail.status.replace(/_/g, ' ')}</span>
                <a
                  href={`/po/${detail.id}/invoice`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-800/60"
                >
                  <FiFileText /> Invoice PDF
                </a>
                {detail.status === 'DRAFT' && canDo('po', 'edit') && <button onClick={() => act(detail.id, 'submit')} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg"><FiSend /> Submit</button>}
                {detail.status === 'SUBMITTED' && canDo('po', 'approve') && (
                  <>
                    <button onClick={() => act(detail.id, 'approve')} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg"><FiCheck /> Approve</button>
                    <button onClick={() => act(detail.id, 'reject')} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg"><FiX /> Reject</button>
                  </>
                )}
                {detail.status === 'APPROVED' && canDo('po', 'approve') && <button onClick={() => act(detail.id, 'issue')} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg"><FiSend /> Issue PO</button>}
                {['DRAFT', 'SUBMITTED'].includes(detail.status) && canDo('po', 'edit') && <button onClick={() => act(detail.id, 'cancel')} className="px-3 py-1.5 text-xs font-semibold border border-gray-300 dark:border-slate-600 rounded-lg text-gray-600 dark:text-slate-300">Cancel</button>}
              </div>

              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-gray-500 dark:text-slate-400">
                  <tr><th className="py-1.5">Product</th><th className="py-1.5 text-center">Ordered</th><th className="py-1.5 text-center">Received</th><th className="py-1.5 text-center">Accepted</th><th className="py-1.5 text-center">Outstanding</th><th className="py-1.5 text-center">Rate</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                  {detail.items.map((i) => (
                    <tr key={i.id}>
                      <td className="py-1.5 text-gray-700 dark:text-slate-300">{i.productName} <span className="text-gray-400">({i.unit})</span></td>
                      <td className="py-1.5 text-center">{Number(i.orderedQty)}</td>
                      <td className="py-1.5 text-center">{Number(i.receivedQty)}</td>
                      <td className="py-1.5 text-center">{Number(i.acceptedQty)}</td>
                      <td className="py-1.5 text-center font-medium">{Number(i.orderedQty) - Number(i.receivedQty)}</td>
                      <td className="py-1.5 text-center">{Number(i.rate).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="grid md:grid-cols-2 gap-4">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400 mb-1">Approval history</h3>
                  {detail.approvals.length === 0 ? <p className="text-sm text-gray-400">Not submitted</p> : (
                    <ul className="space-y-1 text-sm">
                      {detail.approvals.map((s) => (
                        <li key={s.stepNo} className="flex items-center gap-2 text-gray-600 dark:text-slate-300">
                          <span className="w-6 h-6 flex items-center justify-center rounded-full bg-gray-100 dark:bg-slate-700 text-xs">{s.stepNo}</span>
                          <span>{s.requiredRole}</span>
                          <span className={s.decision === 'APPROVED' ? 'text-green-600' : s.decision === 'REJECTED' ? 'text-red-600' : 'text-yellow-600'}>{s.decision ?? 'pending'}</span>
                          {s.approverName && <span className="text-gray-400">by {s.approverName}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400 mb-1">Linked GRNs</h3>
                  {detail.grns.length === 0 ? <p className="text-sm text-gray-400">No receipts yet</p> : (
                    <ul className="space-y-1 text-sm">
                      {detail.grns.map((g) => (
                        <li key={g.id} className="flex items-center gap-2 text-gray-600 dark:text-slate-300">
                          <FiPackage className="text-gray-400" /> {g.docNo}
                          <span className="text-xs px-1.5 py-0.5 rounded bg-gray-100 dark:bg-slate-700">{g.status.replace(/_/g, ' ')}</span>
                          <a href="/grn" className="text-blue-600 text-xs hover:underline flex items-center gap-0.5"><FiEye /> open</a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
