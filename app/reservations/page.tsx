'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiPlus, FiX, FiRotateCcw, FiXCircle } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface RsvRow {
  id: string; docNo: string; status: string; projectSite: string | null;
  expiresAt: string | null; itemCount: number; remainingQty: string; createdByName: string | null; createdAt: string;
}
interface Option { id: string; name: string }
interface Line { productId: string; warehouseId: string; quantity: string }

const input = 'min-w-0 w-full px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

const STATUS_STYLES: Record<string, string> = {
  ACTIVE: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  RELEASED: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  CANCELLED: 'bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-400',
};

export default function ReservationsPage() {
  const { canDo } = useAuth();
  const [rows, setRows] = useState<RsvRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [message, setMessage] = useState('');
  const [createError, setCreateError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [products, setProducts] = useState<Option[]>([]);
  const [warehouses, setWarehouses] = useState<Option[]>([]);
  const [form, setForm] = useState({ projectSite: '', remarks: '', expiresAt: '' });
  const [lines, setLines] = useState<Line[]>([{ productId: '', warehouseId: '', quantity: '' }]);
  const [saving, setSaving] = useState(false);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (status) sp.set('status', status);
      const res = await fetch(`/api/reservations?${sp}`);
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
    if (!products.length) {
      const data = await fetch('/api/products').then((r) => r.json()).catch(() => []);
      setProducts(Array.isArray(data) ? data : data.rows ?? []);
    }
    if (!warehouses.length) {
      const data = await fetch('/api/warehouses').then((r) => r.json()).catch(() => []);
      setWarehouses(Array.isArray(data) ? data : data.rows ?? []);
    }
  };

  const create = async () => {
    setCreateError('');
    if (!lines.length || lines.some(l => !l.productId || !l.warehouseId || !(Number(l.quantity) > 0) || !Number.isInteger(Number(l.quantity)))) {
      setCreateError('Choose a product, warehouse and positive whole quantity on each line.');
      return;
    }
    setSaving(true); setMessage('');
    try {
      const res = await fetch('/api/reservations', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : undefined,
          items: lines.filter((l) => l.productId && l.warehouseId && Number(l.quantity) > 0)
            .map((l) => ({ productId: l.productId, warehouseId: l.warehouseId, quantity: Number(l.quantity) })),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setCreateError(data.error || 'Could not reserve stock.'); return; }
      setForm({ projectSite: '', remarks: '', expiresAt: '' });
      setMessage(`Created ${data.docNo}`);
      setShowCreate(false);
      setLines([{ productId: '', warehouseId: '', quantity: '' }]);
      fetchRows();
    } catch {
      setCreateError('Could not confirm the save. Check the list before retrying.');
    } finally { setSaving(false); }
  };

  const release = async (id: string, action: 'release' | 'cancel') => {
    if (!window.confirm(`Are you sure you want to ${action} this reservation? Reserved stock returns to available.`)) return;
    const res = await fetch(`/api/reservations/${id}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }),
    });
    const data = await res.json();
    setMessage(res.ok ? `Reservation ${action}d` : (data.error ?? 'Action failed'));
    fetchRows();
  };

  const pages = Math.max(1, Math.ceil(total / 20));

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="erp-page-title">Material Reservation</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Hold stock for a project or request without physically moving it</p>
        </div>
        {canDo('stock-issues', 'add') && (
          <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
            <FiPlus /> New Reservation
          </button>
        )}
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
        <select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={input}>
          <option value="">All statuses</option>
          {['ACTIVE', 'RELEASED', 'CANCELLED'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Reservation</th>
                <th className="px-4 py-2.5">Project / Site</th>
                <th className="px-4 py-2.5 text-center">Lines</th>
                <th className="px-4 py-2.5 text-center">Reserved Qty</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">No reservations yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.docNo}
                      {r.expiresAt && <div className="mt-1 whitespace-nowrap text-xs font-normal text-gray-500 dark:text-slate-400">Expires {new Date(r.expiresAt.replace(' ', 'T') + 'Z').toLocaleString()}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.projectSite ?? '—'}</td>
                    <td className="px-4 py-2.5 text-center">{r.itemCount}</td>
                    <td className="px-4 py-2.5 text-center">{Number(r.remainingQty)}</td>
                    <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[r.status] ?? ''}`}>{r.status}</span></td>
                    <td className="px-4 py-2.5 text-center">
                      {r.status === 'ACTIVE' && canDo('stock-issues', 'edit') && (
                        <span className="inline-flex gap-3">
                          <button onClick={() => release(r.id, 'release')} className="text-green-600 hover:text-green-800" title="Release reservation" aria-label="Release reservation"><FiRotateCcw className="w-4 h-4" /></button>
                          <button onClick={() => release(r.id, 'cancel')} className="text-red-500 hover:text-red-700" title="Cancel reservation" aria-label="Cancel reservation"><FiXCircle className="w-4 h-4" /></button>
                        </span>
                      )}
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
          <div role="dialog" aria-modal="true" aria-label="New Reservation" className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <h2 className="font-bold text-gray-800 dark:text-slate-100">New Reservation</h2>
              <button aria-label="Close" onClick={() => setShowCreate(false)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-3" onChange={() => setCreateError('')}>
              <div className="grid grid-cols-1 md:grid-cols-3 items-end gap-3">
                <input placeholder="Project / site" value={form.projectSite} onChange={(e) => setForm({ ...form, projectSite: e.target.value })} className={input} />
                <label className="min-w-0 text-xs font-medium text-gray-600 dark:text-slate-300">Expires at (local time)
                  <input type="datetime-local" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} className={input + ' mt-1'} />
                </label>
                <input placeholder="Remarks" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className={input} />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs uppercase tracking-wide text-gray-400">Lines</p>
                  <button onClick={() => setLines([...lines, { productId: '', warehouseId: '', quantity: '' }])}
                    className="text-xs px-2 py-1 rounded border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">+ Add line</button>
                </div>
                {lines.map((l, idx) => (
                  <div key={idx} className="grid grid-cols-[minmax(0,1fr)_36px] sm:grid-cols-[1fr_1fr_90px_32px] gap-2 items-center rounded-lg border border-gray-200 dark:border-slate-700 p-2 sm:border-0 sm:p-0">
                    <select aria-label="Product" value={l.productId} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, productId: e.target.value } : x))} className={input + ' col-span-2 sm:col-span-1'}>
                      <option value="">Product…</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <select aria-label="Warehouse" value={l.warehouseId} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, warehouseId: e.target.value } : x))} className={input + ' col-span-2 sm:col-span-1'}>
                      <option value="">Warehouse…</option>
                      {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                    </select>
                    <input type="number" min="1" step="1" placeholder="Qty" value={l.quantity}
                      onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, quantity: e.target.value } : x))} className={input} />
                    <button aria-label={`Remove line ${idx + 1}`} onClick={() => setLines(lines.filter((_, i) => i !== idx))} className="p-1.5 text-gray-400 hover:text-red-500 rounded"><FiX /></button>
                  </div>
                ))}
              </div>
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex flex-wrap justify-end gap-2">
              {createError && <p role="alert" className="w-full rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">{createError}</p>}
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Cancel</button>
              <button onClick={create} disabled={saving} className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50">{saving ? 'Saving…' : 'Reserve'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
