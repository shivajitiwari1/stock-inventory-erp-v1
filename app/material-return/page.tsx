'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useEffect, useCallback, useState } from 'react';
import { FiPlus, FiX } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface MrtnRow {
  id: string; docNo: string; projectSite: string | null; returnedBy: string | null;
  status: string; itemCount: number; createdAt: string;
}
interface Option { id: string; name: string }
interface IssueOption { id: string; productId: string; productName: string; unit: string | null; quantity: number; returnedQty: number | null; contractorName: string }
interface Line { productId: string; warehouseId: string; quantity: string; conditionState: string; remarks: string }

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

export default function MaterialReturnPage() {
  const { canDo } = useAuth();
  const [rows, setRows] = useState<MrtnRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [message, setMessage] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [products, setProducts] = useState<Option[]>([]);
  const [warehouses, setWarehouses] = useState<Option[]>([]);
  const [issues, setIssues] = useState<IssueOption[]>([]);
  const [form, setForm] = useState({ issueId: '', projectSite: '', returnedBy: '', receivedBy: '', returnDate: '', remarks: '' });
  const [lines, setLines] = useState<Line[]>([{ productId: '', warehouseId: '', quantity: '', conditionState: 'USABLE', remarks: '' }]);
  const [saving, setSaving] = useState(false);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const res = await fetch(`/api/material-returns?page=${page}&pageSize=20`);
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
    } catch { setPageLoadError(true); } finally { setLoading(false); }
  }, [page]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on mount and page change
    void fetchRows();
  }, [fetchRows]);

  const openCreate = async () => {
    setShowCreate(true);
    if (!products.length) {
      const data = await fetch('/api/products').then((r) => r.json()).catch(() => []);
      setProducts(Array.isArray(data) ? data : data.rows ?? []);
    }
    if (!warehouses.length) {
      const data = await fetch('/api/warehouses').then((r) => r.json()).catch(() => []);
      setWarehouses(Array.isArray(data) ? data : data.rows ?? []);
    }
    // Always refresh: returned quantities must be current so the form never
    // offers more than the remaining eligible quantity.
    const data = await fetch('/api/stock-issues').then((r) => r.json()).catch(() => []);
    setIssues(Array.isArray(data) ? data : data.rows ?? []);
  };

  const pickIssue = (issueId: string) => {
    const issue = issues.find((i) => i.id === issueId);
    setForm({ ...form, issueId });
    if (!issue) return;
    const eligible = Number(issue.quantity) - Number(issue.returnedQty ?? 0);
    setLines([{
      productId: issue.productId, warehouseId: '', quantity: eligible > 0 ? String(eligible) : '',
      conditionState: 'USABLE', remarks: '',
    }]);
  };

  const create = async () => {
    setSaving(true); setMessage('');
    try {
      const res = await fetch('/api/material-returns', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          issueId: form.issueId || undefined,
          returnDate: form.returnDate || undefined,
          items: lines.filter((l) => l.productId && l.warehouseId && Number(l.quantity) > 0)
            .map((l) => ({
              productId: l.productId, warehouseId: l.warehouseId, quantity: Number(l.quantity),
              conditionState: l.conditionState, remarks: l.remarks || undefined,
            })),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setMessage(data.error ?? 'Create failed'); return; }
      setMessage(`Posted ${data.docNo} (${data.lines} lines)`);
      setShowCreate(false);
      setLines([{ productId: '', warehouseId: '', quantity: '', conditionState: 'USABLE', remarks: '' }]);
      setForm({ issueId: '', projectSite: '', returnedBy: '', receivedBy: '', returnDate: '', remarks: '' });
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
          <h1 className="erp-page-title">Material Return Note (MRTN)</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Return unused / damaged material from site back into the warehouse</p>
        </div>
        {canDo('stock-issues', 'add') && (
          <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
            <FiPlus /> New Return
          </button>
        )}
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Return No</th>
                <th className="px-4 py-2.5">Project / Site</th>
                <th className="px-4 py-2.5">Returned by</th>
                <th className="px-4 py-2.5 text-center">Lines</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">No returns yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.docNo}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.projectSite ?? '—'}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.returnedBy ?? '—'}</td>
                    <td className="px-4 py-2.5 text-center">{r.itemCount}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.status}</td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{new Date(r.createdAt).toLocaleDateString('en-IN')}</td>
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
              <h2 className="font-bold text-gray-800 dark:text-slate-100">New Material Return</h2>
              <button onClick={() => setShowCreate(false)} aria-label="Close" className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 [&>*]:w-full [&>*]:min-w-0">
                <select aria-label="Link stock issue" value={form.issueId} onChange={(e) => pickIssue(e.target.value)} className={input}>
                  <option value="">Link stock issue (optional)…</option>
                  {issues.map((i) => (
                    <option key={i.id} value={i.id}>{i.productName} · {i.contractorName} · issued {i.quantity} · remaining {Math.max(0, Number(i.quantity) - Number(i.returnedQty ?? 0))}</option>
                  ))}
                </select>
                <input aria-label="Project or site" placeholder="Project / site" value={form.projectSite} onChange={(e) => setForm({ ...form, projectSite: e.target.value })} className={input} />
                <input type="date" aria-label="Return date" value={form.returnDate} onChange={(e) => setForm({ ...form, returnDate: e.target.value })} className={input} />
                <input aria-label="Returned by" placeholder="Returned by" value={form.returnedBy} onChange={(e) => setForm({ ...form, returnedBy: e.target.value })} className={input} />
                <input aria-label="Received by" placeholder="Received by (store)" value={form.receivedBy} onChange={(e) => setForm({ ...form, receivedBy: e.target.value })} className={input} />
                <input aria-label="Remarks" placeholder="Remarks" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className={input} />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs uppercase tracking-wide text-gray-400">Lines</p>
                  <button onClick={() => setLines([...lines, { productId: '', warehouseId: '', quantity: '', conditionState: 'USABLE', remarks: '' }])}
                    className="text-xs px-2 py-1 rounded border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">+ Add line</button>
                </div>
                {lines.map((l, idx) => (
                  <div key={idx} className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_80px_110px_32px] gap-2 items-center rounded-lg border border-gray-200 dark:border-slate-700 p-3 sm:border-0 sm:p-0 [&>select]:w-full [&>select]:min-w-0 [&>input]:w-full [&>input]:min-w-0">
                    <select aria-label="Product" value={l.productId} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, productId: e.target.value } : x))} className={input} disabled={!!form.issueId}>
                      <option value="">Product…</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <select aria-label="Warehouse" value={l.warehouseId} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, warehouseId: e.target.value } : x))} className={input}>
                      <option value="">Warehouse…</option>
                      {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                    </select>
                    <input type="number" min="0" step="any" aria-label="Quantity" placeholder="Qty" value={l.quantity}
                      onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, quantity: e.target.value } : x))} className={input} />
                    <select aria-label="Condition" value={l.conditionState} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, conditionState: e.target.value } : x))} className={input}>
                      <option value="USABLE">Usable</option>
                      <option value="DAMAGED">Damaged</option>
                      <option value="SCRAP">Scrap</option>
                    </select>
                    <button onClick={() => setLines(lines.filter((_, i) => i !== idx))} aria-label="Remove line" className="p-1.5 text-gray-400 hover:text-red-500 rounded"><FiX /></button>
                  </div>
                ))}
                <p className="text-[11px] text-gray-400">Usable → available stock · Damaged → damaged bucket · Scrap → lost bucket. Linked returns cannot exceed the issued quantity.</p>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Cancel</button>
              <button onClick={create} disabled={saving} className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50">{saving ? 'Posting…' : 'Post Return'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
