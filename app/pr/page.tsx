'use client';
import { fetchLookup } from '@/lib/clientLookup';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiPlus, FiX, FiSearch, FiCheck, FiSend, FiTrash2 } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface PrRow {
  id: string; docNo: string; projectSite: string | null; department: string | null;
  requestedByName: string | null; status: string; createdAt: string; itemCount: number;
}
interface PrItem { id: string; productName: string; unit: string; requestedQty: string; approvedQty: string; estimatedRate: string | null }
interface ApprovalStep { stepNo: number; requiredRole: string; decision: string | null; approverName: string | null }
interface PrDetail extends PrRow { purpose: string | null; priority: string; items: PrItem[]; approvals: ApprovalStep[] }
interface Product { id: string; name: string }

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
  SUBMITTED: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  APPROVED: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  REJECTED: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  CANCELLED: 'bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-400',
};

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

export default function PrPage() {
  const { canDo } = useAuth();
  const [rows, setRows] = useState<PrRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [detail, setDetail] = useState<PrDetail | null>(null);
  const [message, setMessage] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [lookupState, setLookupState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [lookupRetry, setLookupRetry] = useState(0);
  const [products, setProducts] = useState<Product[]>([]);
  const [lookups, setLookups] = useState<{ projects: { id: string; name: string }[]; departments: Record<string, unknown>[]; workLocations: Record<string, unknown>[]; costCentres: Record<string, unknown>[] }>({ projects: [], departments: [], workLocations: [], costCentres: [] });
  const [form, setForm] = useState({ projectId: '', departmentId: '', workLocationId: '', costCentreId: '', requiredDate: '', priority: 'NORMAL', purpose: '' });
  const [lines, setLines] = useState<Array<{ productId: string; requestedQty: string; estimatedRate: string }>>([{ productId: '', requestedQty: '', estimatedRate: '' }]);
  const [saving, setSaving] = useState(false);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (search.trim()) sp.set('search', search.trim());
      const res = await fetch(`/api/pr?${sp}`);
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
    } catch { setPageLoadError(true); } finally { setLoading(false); }
  }, [page, search]);

  useEffect(() => {
    // Initial list and non-search navigation start immediately.
    if (!search.trim()) { void fetchRows(); return; }
    const t = setTimeout(fetchRows, 250);
    return () => clearTimeout(t);
  }, [fetchRows, search]);

  useEffect(() => {
    if (!showCreate) return;
    const controller = new AbortController();
    fetchLookup<Product>('/api/products', controller.signal)
      .then(products => { if (!controller.signal.aborted) { setProducts(products); setLookupState('ready'); } })
      .catch(() => { if (!controller.signal.aborted) setLookupState('error'); });
    Promise.allSettled([
      fetch('/api/projects/context', { signal: controller.signal }).then(r => r.ok ? r.json() : {}),
      fetch('/api/masters/departments', { signal: controller.signal }).then(r => r.ok ? r.json() : []),
      fetch('/api/masters/work-locations', { signal: controller.signal }).then(r => r.ok ? r.json() : []),
      fetch('/api/masters/cost_centres', { signal: controller.signal }).then(r => r.ok ? r.json() : []),
    ]).then(([proj, dept, loc, cc]) => {
      if (controller.signal.aborted) return;
      const list = (v: PromiseSettledResult<unknown>) => v.status === 'fulfilled' && Array.isArray(v.value) ? v.value as Record<string, unknown>[] : [];
      const projData = proj.status === 'fulfilled' ? (proj.value as { projects?: { id: string; name: string }[] }) : {};
      setLookups({ projects: Array.isArray(projData.projects) ? projData.projects : [], departments: list(dept), workLocations: list(loc), costCentres: list(cc) });
    });
    return () => controller.abort();
  }, [showCreate, lookupRetry]);

  const openDetail = async (id: string) => {
    const res = await fetch(`/api/pr/${id}`);
    if (res.ok) setDetail(await res.json());
  };

  const act = async (id: string, action: string) => {
    setMessage('');
    const res = await fetch(`/api/pr/${id}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    setMessage(res.ok ? `PR ${action}: ${data.status}` : (data.error ?? 'Action failed'));
    fetchRows();
    if (detail?.id === id) openDetail(id);
  };

  const create = async () => {
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch('/api/pr', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          items: lines.filter((l) => l.productId && Number(l.requestedQty) > 0).map((l) => ({
            productId: l.productId,
            requestedQty: Number(l.requestedQty),
            estimatedRate: l.estimatedRate ? Number(l.estimatedRate) : undefined,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setMessage(data.error ?? 'Create failed'); return; }
      setMessage(`Created ${data.docNo}`);
      setShowCreate(false);
      setLines([{ productId: '', requestedQty: '', estimatedRate: '' }]);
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
          <h1 className="erp-page-title">Purchase Requisitions</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">PR - raise demand, approve, then source via PO</p>
        </div>
        {canDo('pr', 'add') && (
          <button onClick={() => { setLookupState('loading'); setShowCreate(true); }} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
            <FiPlus /> New Requisition
          </button>
        )}
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
        <div className="relative max-w-md">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search PR no, requestor, site..." className={`${input} w-full pl-9`} />
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">PR No</th>
                <th className="px-4 py-2.5">Site / Dept</th>
                <th className="px-4 py-2.5">Requestor</th>
                <th className="px-4 py-2.5 text-center">Items</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">No purchase requisitions yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id} onClick={() => openDetail(r.id)} className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-700/50">
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.docNo}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{[r.projectSite, r.department].filter(Boolean).join(' / ') || '—'}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.requestedByName ?? '—'}</td>
                    <td className="px-4 py-2.5 text-center text-gray-600 dark:text-slate-300">{r.itemCount}</td>
                    <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[r.status] ?? STATUS_STYLES.DRAFT}`}>{r.status.replace(/_/g, ' ')}</span></td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{new Date(r.createdAt).toLocaleString()}</td>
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
              <h2 className="font-bold text-gray-800 dark:text-slate-100">New Purchase Requisition</h2>
              <button aria-label="Close" onClick={() => setShowCreate(false)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              {lookupState === 'loading' && <p role="status" className="text-sm text-blue-600 dark:text-blue-300">Loading form options…</p>}
              {lookupState === 'error' && <p role="alert" className="text-sm text-red-600 dark:text-red-400">Could not load form options. <button type="button" className="underline" onClick={() => { setLookupState('loading'); setLookupRetry(n => n + 1); }}>Retry</button></p>}
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 [&>*]:w-full [&>*]:min-w-0">
                <select aria-label="Project" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value, departmentId: '', workLocationId: '', costCentreId: '' })} className={input}>
                  <option value="">Select project…</option>
                  {lookups.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <select aria-label="Department" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value, costCentreId: '' })} className={input}>
                  <option value="">Select department…</option>
                  {lookups.departments.filter((d) => !form.projectId || !d.projectId || d.projectId === form.projectId).map((d) => <option key={String(d.id)} value={String(d.id)}>{String(d.name)}</option>)}
                </select>
                <select aria-label="Work location" value={form.workLocationId} onChange={(e) => setForm({ ...form, workLocationId: e.target.value })} className={input}>
                  <option value="">Select work location…</option>
                  {lookups.workLocations.filter((l) => !form.projectId || l.projectId === form.projectId).map((l) => <option key={String(l.id)} value={String(l.id)}>{String(l.name)}</option>)}
                </select>
                <select aria-label="Cost centre" value={form.costCentreId} onChange={(e) => setForm({ ...form, costCentreId: e.target.value })} className={input}>
                  <option value="">Select cost centre…</option>
                  {lookups.costCentres
                    .filter((cc) => (!form.projectId || !cc.projectId || cc.projectId === form.projectId) && (!form.departmentId || !cc.departmentId || cc.departmentId === form.departmentId))
                    .map((cc) => <option key={String(cc.id)} value={String(cc.id)}>{String(cc.name)}</option>)}
                </select>
                <input type="date" aria-label="Required date" value={form.requiredDate} onChange={(e) => setForm({ ...form, requiredDate: e.target.value })} className={input} />
                <select aria-label="Priority" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className={input}>
                  <option value="NORMAL">Normal</option>
                  <option value="HIGH">High</option>
                  <option value="URGENT">Urgent</option>
                </select>
                <input aria-label="Purpose" placeholder="Purpose" value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} className={`${input} min-[360px]:col-span-2`} />
              </div>
              <div className="space-y-2">
                {lines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_96px_112px_32px] gap-2 items-end [&>select]:col-span-2 sm:[&>select]:col-span-1 rounded-lg border border-gray-200 dark:border-slate-700 p-3 sm:border-0 sm:p-0 [&>*]:w-full [&>*]:min-w-0 [&_select]:w-full [&_select]:min-w-0 [&_input]:w-full [&_input]:min-w-0">
                    <select aria-label="Product" value={line.productId} onChange={(e) => setLines(lines.map((l, i) => i === idx ? { ...l, productId: e.target.value } : l))} className={`${input} flex-1`}>
                      <option value="">Select product…</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <label className="min-w-0"><span className="mb-1 block text-[11px] text-gray-500 dark:text-slate-400 sm:sr-only">Qty</span><input type="number" min="0.0001" step="any" placeholder="Qty" value={line.requestedQty} onChange={(e) => setLines(lines.map((l, i) => i === idx ? { ...l, requestedQty: e.target.value } : l))} className={`${input} w-24`} /></label>
                    <label className="min-w-0"><span className="mb-1 block text-[11px] text-gray-500 dark:text-slate-400 sm:sr-only">Est. rate</span><input type="number" min="0" step="any" placeholder="Est. rate" value={line.estimatedRate} onChange={(e) => setLines(lines.map((l, i) => i === idx ? { ...l, estimatedRate: e.target.value } : l))} className={`${input} w-28`} /></label>
                    <button onClick={() => setLines(lines.length > 1 ? lines.filter((_, i) => i !== idx) : lines)} aria-label="Remove line" className="p-2 text-gray-400 hover:text-red-500"><FiTrash2 /></button>
                  </div>
                ))}
                <button onClick={() => setLines([...lines, { productId: '', requestedQty: '', estimatedRate: '' }])} className="text-sm text-blue-600 hover:text-blue-800 flex items-center gap-1"><FiPlus /> Add line</button>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Cancel</button>
              <button onClick={create} disabled={saving || lookupState !== 'ready'} className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50">{saving ? 'Saving…' : 'Create Draft'}</button>
            </div>
          </div>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h2 className="font-bold text-gray-800 dark:text-slate-100">{detail.docNo}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">{[detail.projectSite, detail.department, detail.purpose].filter(Boolean).join(' · ') || 'No details'}</p>
              </div>
              <button aria-label="Close" onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[detail.status] ?? STATUS_STYLES.DRAFT}`}>{detail.status.replace(/_/g, ' ')}</span>
                {detail.status === 'DRAFT' && canDo('pr', 'edit') && (
                  <button onClick={() => act(detail.id, 'submit')} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg"><FiSend /> Submit</button>
                )}
                {detail.status === 'SUBMITTED' && canDo('pr', 'approve') && (
                  <>
                    <button onClick={() => act(detail.id, 'approve')} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg"><FiCheck /> Approve</button>
                    <button onClick={() => act(detail.id, 'reject')} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg"><FiX /> Reject</button>
                  </>
                )}
                {['DRAFT', 'SUBMITTED'].includes(detail.status) && canDo('pr', 'edit') && (
                  <button onClick={() => act(detail.id, 'cancel')} className="px-3 py-1.5 text-xs font-semibold border border-gray-300 dark:border-slate-600 rounded-lg text-gray-600 dark:text-slate-300">Cancel</button>
                )}
              </div>
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-gray-500 dark:text-slate-400">
                  <tr><th className="py-1.5">Product</th><th className="py-1.5">Unit</th><th className="py-1.5 text-center">Requested</th><th className="py-1.5 text-center">Approved</th><th className="py-1.5 text-center">Est. rate</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                  {detail.items.map((i) => (
                    <tr key={i.id}>
                      <td className="py-1.5 text-gray-700 dark:text-slate-300">{i.productName}</td>
                      <td className="py-1.5 text-gray-500">{i.unit}</td>
                      <td className="py-1.5 text-center">{Number(i.requestedQty)}</td>
                      <td className="py-1.5 text-center">{Number(i.approvedQty)}</td>
                      <td className="py-1.5 text-center">{i.estimatedRate ? Number(i.estimatedRate).toFixed(2) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400 mb-1">Approval history</h3>
                {detail.approvals.length === 0 ? <p className="text-sm text-gray-400">Not submitted yet</p> : (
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
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
