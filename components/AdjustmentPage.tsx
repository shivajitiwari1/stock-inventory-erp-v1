'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiPlus, FiX } from 'react-icons/fi';
import { useAuth } from './AuthContext';

interface AdjRow {
  id: string; docNo: string; adjustmentType: string; reason: string;
  itemCount: number; totalDelta: string; createdByName: string | null; createdAt: string;
}
interface Option { id: string; name: string }
interface Line { productId: string; warehouseId: string; bucket: string; qty: string }

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

/**
 * Shared stock adjustment / scrap page.
 * ADJUSTMENT: single ledger line with a signed delta on one bucket.
 * SCRAP: moves quantity from AVAILABLE into DAMAGED or LOST (two ledger lines,
 * both posted atomically by the server through the stock service).
 */
export default function AdjustmentPage({ type }: { type: 'ADJUSTMENT' | 'SCRAP' }) {
  const { canDo } = useAuth();
  const isScrap = type === 'SCRAP';

  const [rows, setRows] = useState<AdjRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [message, setMessage] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [products, setProducts] = useState<Option[]>([]);
  const [warehouses, setWarehouses] = useState<Option[]>([]);
  const [form, setForm] = useState({ reason: '', notes: '' });
  const [lines, setLines] = useState<Line[]>([]);
  const [saving, setSaving] = useState(false);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const res = await fetch(`/api/stock-adjustments?type=${type}&page=${page}&pageSize=20`);
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
    } catch { setPageLoadError(true); } finally { setLoading(false); }
  }, [page, type]);

  useEffect(() => { fetchRows(); }, [fetchRows]);

  const openCreate = async () => {
    setShowCreate(true);
    setLines([{ productId: '', warehouseId: '', bucket: isScrap ? 'DAMAGED' : 'AVAILABLE', qty: '' }]);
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
    setSaving(true);
    setMessage('');
    try {
      const items = lines.flatMap((l) => {
        const qty = Math.abs(Number(l.qty));
        if (!l.productId || !l.warehouseId || !qty) return [];
        if (isScrap) {
          // Move out of AVAILABLE into the target bucket - two balanced ledger lines.
          return [
            { productId: l.productId, warehouseId: l.warehouseId, bucket: 'AVAILABLE', qtyDelta: -qty },
            { productId: l.productId, warehouseId: l.warehouseId, bucket: l.bucket, qtyDelta: qty },
          ];
        }
        const delta = Number(l.qty);
        return delta === 0 ? [] : [{ productId: l.productId, warehouseId: l.warehouseId, bucket: l.bucket, qtyDelta: delta }];
      });
      if (!items.length) { setMessage('Add at least one valid line'); return; }

      const res = await fetch('/api/stock-adjustments', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adjustmentType: type, reason: form.reason, notes: form.notes, items }),
      });
      const data = await res.json();
      if (!res.ok) { setMessage(data.error ?? 'Posting failed'); return; }
      setMessage(`Posted ${data.docNo} (${data.lines} ledger lines)`);
      setShowCreate(false);
      setForm({ reason: '', notes: '' });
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
          <h1 className="text-2xl font-bold text-gray-800 dark:text-slate-100">{isScrap ? 'Scrap Management' : 'Stock Adjustment'}</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">
            {isScrap
              ? 'Move damaged / lost / scrap material out of usable stock with a full ledger trail'
              : 'Correct stock quantities with a reason; every change is posted through the central stock engine'}
          </p>
        </div>
        {canDo('stock-management', 'edit') && (
          <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
            <FiPlus /> {isScrap ? 'New Scrap Entry' : 'New Adjustment'}
          </button>
        )}
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Document</th>
                <th className="px-4 py-2.5">Reason</th>
                <th className="px-4 py-2.5 text-right">Lines</th>
                <th className="px-4 py-2.5 text-right">Net Qty</th>
                <th className="px-4 py-2.5">By</th>
                <th className="px-4 py-2.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">No records yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.docNo}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.reason}</td>
                    <td className="px-4 py-2.5 text-right">{r.itemCount}</td>
                    <td className={`px-4 py-2.5 text-right font-semibold ${Number(r.totalDelta) >= 0 ? 'text-green-600' : 'text-red-500'}`}>{Number(r.totalDelta)}</td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{r.createdByName ?? '—'}</td>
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
              <h2 className="font-bold text-gray-800 dark:text-slate-100">{isScrap ? 'New Scrap Entry' : 'New Stock Adjustment'}</h2>
              <button onClick={() => setShowCreate(false)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              <input placeholder="Reason (required)" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className={`${input} w-full`} />
              <textarea placeholder="Notes (optional)" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={`${input} w-full`} />

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs uppercase tracking-wide text-gray-400">Lines</p>
                  <button onClick={() => setLines([...lines, { productId: '', warehouseId: '', bucket: isScrap ? 'DAMAGED' : 'AVAILABLE', qty: '' }])}
                    className="text-xs px-2 py-1 rounded border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">+ Add line</button>
                </div>
                {lines.map((l, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_1fr_110px_90px_32px] gap-2 items-center">
                    <select value={l.productId} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, productId: e.target.value } : x))} className={input}>
                      <option value="">Product…</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <select value={l.warehouseId} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, warehouseId: e.target.value } : x))} className={input}>
                      <option value="">Warehouse…</option>
                      {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                    </select>
                    {isScrap ? (
                      <select value={l.bucket} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, bucket: e.target.value } : x))} className={input}>
                        <option value="DAMAGED">To Damaged</option>
                        <option value="LOST">To Lost</option>
                      </select>
                    ) : (
                      <select value={l.bucket} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, bucket: e.target.value } : x))} className={input}>
                        {['AVAILABLE', 'RESERVED', 'DAMAGED', 'LOST'].map((b) => <option key={b} value={b}>{b}</option>)}
                      </select>
                    )}
                    <input type="number" step="any" placeholder={isScrap ? 'Qty' : '± Qty'} value={l.qty}
                      onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, qty: e.target.value } : x))} className={input} />
                    <button onClick={() => setLines(lines.filter((_, i) => i !== idx))} className="p-1.5 text-gray-400 hover:text-red-500 rounded"><FiX /></button>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-gray-400">
                {isScrap
                  ? 'Scrap moves quantity from AVAILABLE into the selected bucket - both ledger lines post atomically.'
                  : 'Positive quantity adds to the bucket, negative removes it. The central engine rejects negative balances.'}
              </p>
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Cancel</button>
              <button onClick={create} disabled={saving || !form.reason.trim()} className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50">{saving ? 'Posting…' : 'Post'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
