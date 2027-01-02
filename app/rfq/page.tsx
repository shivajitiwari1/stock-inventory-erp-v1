'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiPlus, FiX, FiFileText, FiCheckCircle } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface RfqRow {
  id: string; docNo: string; title: string | null; status: string; itemCount: number;
  quotationCount: number; createdAt: string; dueDate: string | null;
}
interface RfqItem { id: string; productName: string; unit: string; quantity: string; remarks: string | null }
interface QuotationRef { id: string; docNo: string; supplierName: string | null; status: string; totalAmount: string }
interface RfqDetail extends RfqRow { items: RfqItem[]; quotations: QuotationRef[] }
interface PrOption { id: string; docNo: string; status: string }
interface ProductOption { id: string; name: string; unitType: string | null }

interface DraftLine { productId: string; productName: string; unit: string; quantity: string }

const input = 'min-w-0 w-full px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
  SUBMITTED: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  APPROVED: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  REJECTED: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  CLOSED: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  CANCELLED: 'bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-400',
};

export default function RfqPage() {
  const { canDo } = useAuth();
  const [rows, setRows] = useState<RfqRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [message, setMessage] = useState('');
  const [detail, setDetail] = useState<RfqDetail | null>(null);
  const [createError, setCreateError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [prs, setPrs] = useState<PrOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [lookups, setLookups] = useState<{ projects: { id: string; name: string }[]; departments: Record<string, unknown>[]; workLocations: Record<string, unknown>[]; costCentres: Record<string, unknown>[] }>({ projects: [], departments: [], workLocations: [], costCentres: [] });
  const [form, setForm] = useState({ prId: '', title: '', requiredDate: '', dueDate: '', terms: '', projectId: '', departmentId: '', workLocationId: '', costCentreId: '' });
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [saving, setSaving] = useState(false);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (status) sp.set('status', status);
      const res = await fetch(`/api/rfqs?${sp}`);
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
    } catch { setPageLoadError(true); } finally { setLoading(false); }
  }, [page, status]);

  useEffect(() => { fetchRows(); }, [fetchRows]);

  const openCreate = async () => {
    setCreateError('');
    setShowCreate(true);
    if (!prs.length) {
      const res = await fetch('/api/pr?status=APPROVED');
      const data = await res.json();
      setPrs(data.rows ?? []);
    }
    if (!products.length) {
      const res = await fetch('/api/products');
      const data = await res.json();
      setProducts(Array.isArray(data) ? data : data.rows ?? []);
    }
    Promise.allSettled([
      fetch('/api/projects/context').then(r => r.ok ? r.json() : {}),
      fetch('/api/masters/departments').then(r => r.ok ? r.json() : []),
      fetch('/api/masters/work-locations').then(r => r.ok ? r.json() : []),
      fetch('/api/masters/cost_centres').then(r => r.ok ? r.json() : []),
    ]).then(([proj, dept, loc, cc]) => {
      const list = (v: PromiseSettledResult<unknown>) => v.status === 'fulfilled' && Array.isArray(v.value) ? v.value as Record<string, unknown>[] : [];
      const projData = proj.status === 'fulfilled' ? (proj.value as { projects?: { id: string; name: string }[] }) : {};
      setLookups({ projects: Array.isArray(projData.projects) ? projData.projects : [], departments: list(dept), workLocations: list(loc), costCentres: list(cc) });
    });
  };

  const openDetail = async (id: string) => {
    const res = await fetch(`/api/rfqs/${id}`);
    if (res.ok) setDetail(await res.json());
  };

  const act = async (id: string, action: string) => {
    setMessage('');
    const res = await fetch(`/api/rfqs/${id}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }),
    });
    const data = await res.json();
    setMessage(res.ok ? `RFQ ${action}: ${data.status}` : (data.error ?? 'Action failed'));
    fetchRows();
    if (detail?.id === id) openDetail(id);
  };

  const create = async () => {
    setCreateError('');
    if (!form.prId && lines.some(l => !l.productId || !(Number(l.quantity) > 0))) {
      setCreateError('Choose a product and enter a positive quantity on each line.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch('/api/rfqs', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prId: form.prId || undefined,
          title: form.title, requiredDate: form.requiredDate || undefined,
          dueDate: form.dueDate || undefined, terms: form.terms || undefined,
          projectId: form.projectId || undefined,
          departmentId: form.departmentId || undefined,
          workLocationId: form.workLocationId || undefined,
          costCentreId: form.costCentreId || undefined,
          items: form.prId ? [] : lines
            .map((l) => ({ productId: l.productId, quantity: Number(l.quantity) })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCreateError(data.error === 'Provide items or a PR with lines'
          ? 'Select an approved purchase requisition or add a product and quantity.'
          : data.error || 'Could not create the RFQ.');
        return;
      }
      setMessage(`Created ${data.docNo}`);
      setShowCreate(false);
      setLines([]);
      setForm({ prId: '', title: '', requiredDate: '', dueDate: '', terms: '', projectId: '', departmentId: '', workLocationId: '', costCentreId: '' });
      fetchRows();
      openDetail(data.id);
    } catch {
      setCreateError('Could not confirm the save. Check the list before retrying.');
    } finally { setSaving(false); }
  };

  const pages = Math.max(1, Math.ceil(total / 20));

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="erp-page-title">Request for Quotation (RFQ)</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Send material requests to suppliers for quotes</p>
        </div>
        {canDo('rfq', 'add') && (
          <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
            <FiPlus /> New RFQ
          </button>
        )}
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
        <select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={input}>
          <option value="">All statuses</option>
          {['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'CLOSED', 'CANCELLED'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">RFQ No</th>
                <th className="px-4 py-2.5">Title</th>
                <th className="px-4 py-2.5 text-center">Items</th>
                <th className="px-4 py-2.5 text-center">Quotes</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">No RFQs yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id} onClick={() => openDetail(r.id)} className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-700/50">
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.docNo}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.title ?? '—'}</td>
                    <td className="px-4 py-2.5 text-center text-gray-600 dark:text-slate-300">{r.itemCount}</td>
                    <td className="px-4 py-2.5 text-center text-gray-600 dark:text-slate-300">{r.quotationCount}</td>
                    <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[r.status] ?? ''}`}>{r.status}</span></td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{r.dueDate ?? '—'}</td>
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
          <div role="dialog" aria-modal="true" aria-label="New RFQ" className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <h2 className="font-bold text-gray-800 dark:text-slate-100">New RFQ</h2>
              <button aria-label="Close" onClick={() => setShowCreate(false)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-3" onChange={() => setCreateError('')}>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 items-end">
                <select aria-label="Purchase requisition" value={form.prId} onChange={(e) => setForm({ ...form, prId: e.target.value })} className={input}>
                  <option value="">From PR (optional)…</option>
                  {prs.map((p) => <option key={p.id} value={p.id}>{p.docNo}</option>)}
                </select>
                <input placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={input} />
                <label className="min-w-0 text-xs font-medium text-gray-600 dark:text-slate-300">Required by
                  <input type="date" value={form.requiredDate} onChange={(e) => setForm({ ...form, requiredDate: e.target.value })} className={input + ' mt-1'} />
                </label>
                <label className="min-w-0 text-xs font-medium text-gray-600 dark:text-slate-300">Quote due
                  <input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className={input + ' mt-1'} />
                </label>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value, departmentId: '', workLocationId: '', costCentreId: '' })} className={input} aria-label="Project">
                  <option value="">Project…</option>
                  {lookups.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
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
              </div>
              <textarea placeholder="Terms / notes" value={form.terms} onChange={(e) => setForm({ ...form, terms: e.target.value })} rows={2} className={`${input} w-full`} />

              {!form.prId && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs uppercase tracking-wide text-gray-400">Manual lines (or pick a PR above)</p>
                    <button onClick={() => setLines([...lines, { productId: '', productName: '', unit: '', quantity: '' }])}
                      className="text-xs px-2 py-1 rounded border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">+ Add line</button>
                  </div>
                  {lines.map((l, idx) => (
                    <div key={idx} className="grid grid-cols-[minmax(0,1fr)_76px_32px] gap-2 items-center">
                      <select aria-label="Product" value={l.productId} className={input}
                        onChange={(e) => {
                          const p = products.find((x) => x.id === e.target.value);
                          setLines(lines.map((x, i) => i === idx ? { ...x, productId: e.target.value, productName: p?.name ?? '', unit: p?.unitType ?? '' } : x));
                        }}>
                        <option value="">Select product…</option>
                        {products.map((p) => <option key={p.id} value={p.id}>{p.name} {p.unitType ? `(${p.unitType})` : ''}</option>)}
                      </select>
                      <input type="number" min="0" step="any" placeholder="Qty" value={l.quantity}
                        onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, quantity: e.target.value } : x))} className={input} />
                      <button aria-label={`Remove line ${idx + 1}`} onClick={() => setLines(lines.filter((_, i) => i !== idx))} className="p-1.5 text-gray-400 hover:text-red-500 rounded"><FiX /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex flex-wrap justify-end gap-2">
              {createError && <p role="alert" className="w-full rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">{createError}</p>}
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Cancel</button>
              <button onClick={create} disabled={saving} className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50">{saving ? 'Saving…' : 'Create Draft'}</button>
            </div>
          </div>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h2 className="font-bold text-gray-800 dark:text-slate-100 flex items-center gap-2"><FiFileText /> {detail.docNo}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">{detail.title ?? 'No title'}</p>
              </div>
              <button aria-label="Close" onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[detail.status] ?? ''}`}>{detail.status}</span>
                {detail.status === 'DRAFT' && canDo('rfq', 'edit') && (
                  <button onClick={() => act(detail.id, 'submit')} className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg">Submit</button>
                )}
                {detail.status === 'SUBMITTED' && canDo('rfq', 'approve') && (
                  <>
                    <button onClick={() => act(detail.id, 'approve')} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg"><FiCheckCircle /> Approve</button>
                    <button onClick={() => act(detail.id, 'reject')} className="px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg">Reject</button>
                  </>
                )}
                {['APPROVED', 'SUBMITTED'].includes(detail.status) && canDo('rfq', 'approve') && (
                  <button onClick={() => act(detail.id, 'close')} className="px-3 py-1.5 text-xs font-semibold bg-gray-600 text-white rounded-lg">Close</button>
                )}
                <a href="/quotation-comparison" className="px-3 py-1.5 text-xs font-semibold bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 rounded-lg">Compare quotations</a>
              </div>

              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-gray-500 dark:text-slate-400">
                  <tr><th className="py-1.5">Product</th><th className="py-1.5">Unit</th><th className="py-1.5 text-center">Qty</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                  {detail.items.map((i) => (
                    <tr key={i.id}>
                      <td className="py-1.5 text-gray-700 dark:text-slate-300">{i.productName}</td>
                      <td className="py-1.5 text-gray-500">{i.unit}</td>
                      <td className="py-1.5 text-center">{Number(i.quantity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400 mb-2">Quotations ({detail.quotations.length})</h3>
                {detail.quotations.length === 0 ? <p className="text-sm text-gray-400">No quotations yet</p> : (
                  <ul className="space-y-1">
                    {detail.quotations.map((q) => (
                      <li key={q.id} className="flex items-center justify-between text-sm bg-gray-50 dark:bg-slate-700/50 rounded-lg px-3 py-1.5">
                        <span>{q.docNo} · {q.supplierName ?? 'Unknown supplier'}</span>
                        <span className="flex items-center gap-2">
                          <span className="text-gray-500">₹{Number(q.totalAmount).toLocaleString('en-IN')}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${STATUS_STYLES[q.status] ?? ''}`}>{q.status}</span>
                        </span>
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
