'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiPlus, FiX } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface CountRow {
  id: string; docNo: string; warehouseName: string | null; countType: string; status: string;
  itemCount: number; varianceCount: number; createdAt: string;
}
interface CountItem {
  id: string; productId: string; productName: string | null; unit: string | null; bucket: string;
  systemQty: string; countedQty: string | null; variance: string | null;
}
interface CountDetail extends CountRow { items: CountItem[] }
interface Option { id: string; name: string }

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

const STATUS_STYLES: Record<string, string> = {
  COUNTING: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  SUBMITTED: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  APPROVED: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  POSTED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  REJECTED: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  CANCELLED: 'bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-400',
};

export default function PhysicalVerificationPage() {
  const { canDo } = useAuth();
  const [rows, setRows] = useState<CountRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [message, setMessage] = useState('');
  const [detail, setDetail] = useState<CountDetail | null>(null);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [showCreate, setShowCreate] = useState(false);
  const [warehouses, setWarehouses] = useState<Option[]>([]);
  const [form, setForm] = useState({ warehouseId: '', countType: 'CYCLE', remarks: '' });
  const [saving, setSaving] = useState(false);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const res = await fetch(`/api/stock-counts?page=${page}&pageSize=20`);
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
    } catch { setPageLoadError(true); } finally { setLoading(false); }
  }, [page]);

  useEffect(() => { fetchRows(); }, [fetchRows]);

  const openCreate = async () => {
    setShowCreate(true);
    if (!warehouses.length) {
      const data = await fetch('/api/warehouses').then((r) => r.json()).catch(() => []);
      setWarehouses(Array.isArray(data) ? data : data.rows ?? []);
    }
  };

  const openDetail = async (id: string) => {
    const res = await fetch(`/api/stock-counts/${id}`);
    if (!res.ok) return;
    const data: CountDetail = await res.json();
    setDetail(data);
    setCounts(Object.fromEntries(data.items.map((i) => [i.id, i.countedQty == null ? '' : String(Number(i.countedQty))])));
  };

  const create = async () => {
    setSaving(true); setMessage('');
    try {
      const res = await fetch('/api/stock-counts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) { setMessage(data.error ?? 'Create failed'); return; }
      setMessage(`Created ${data.docNo} with ${data.lines} stock lines to count`);
      setShowCreate(false);
      fetchRows();
      openDetail(data.id);
    } finally { setSaving(false); }
  };

  const saveCounts = async () => {
    if (!detail) return;
    const items = Object.entries(counts)
      .filter(([, v]) => v !== '')
      .map(([id, v]) => ({ id, countedQty: Number(v) }));
    const res = await fetch(`/api/stock-counts/${detail.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items }),
    });
    const data = await res.json();
    setMessage(res.ok ? `${data.updated} lines saved` : (data.error ?? 'Save failed'));
    openDetail(detail.id);
  };

  const act = async (action: string) => {
    if (!detail) return;
    setMessage('');
    const res = await fetch(`/api/stock-counts/${detail.id}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }),
    });
    const data = await res.json();
    setMessage(res.ok ? `${action}: ${data.status}${data.posted !== undefined ? ` (${data.posted} variances posted)` : ''}` : (data.error ?? 'Action failed'));
    openDetail(detail.id);
    fetchRows();
  };

  const pages = Math.max(1, Math.ceil(total / 20));

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="erp-page-title">Physical Stock Verification</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Count physical stock against the system balance; approved variances post as adjustments</p>
        </div>
        {canDo('stock-management', 'add') && (
          <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
            <FiPlus /> New Count
          </button>
        )}
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Count No</th>
                <th className="px-4 py-2.5">Warehouse</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5 text-center">Lines</th>
                <th className="px-4 py-2.5 text-center">Variances</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">No counts yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id} onClick={() => openDetail(r.id)} className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-700/50">
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.docNo}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.warehouseName ?? '—'}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.countType}</td>
                    <td className="px-4 py-2.5 text-center">{r.itemCount}</td>
                    <td className="px-4 py-2.5 text-center">{r.varianceCount}</td>
                    <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[r.status] ?? ''}`}>{r.status}</span></td>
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
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <h2 className="font-bold text-gray-800 dark:text-slate-100">New Physical Count</h2>
              <button aria-label="Close" onClick={() => setShowCreate(false)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              <select aria-label="Warehouse" value={form.warehouseId} onChange={(e) => setForm({ ...form, warehouseId: e.target.value })} className={`${input} w-full`}>
                <option value="">Select warehouse…</option>
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
              <select aria-label="Count type" value={form.countType} onChange={(e) => setForm({ ...form, countType: e.target.value })} className={`${input} w-full`}>
                <option value="CYCLE">Cycle count</option>
                <option value="FULL">Full count</option>
                <option value="BLIND">Blind count</option>
              </select>
              <input placeholder="Remarks" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className={`${input} w-full`} />
              <p className="text-[11px] text-gray-400">A snapshot of the current available balance is captured now. Entering counts does not change stock - only the approved posting does.</p>
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Cancel</button>
              <button onClick={create} disabled={saving || !form.warehouseId} className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50">{saving ? 'Creating…' : 'Start Count'}</button>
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
                <p className="text-xs text-gray-500 dark:text-slate-400">{detail.warehouseName} · {detail.countType}</p>
              </div>
              <button aria-label="Close" onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[detail.status] ?? ''}`}>{detail.status}</span>
                {detail.status === 'COUNTING' && (
                  <>
                    <button onClick={saveCounts} className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg">Save counts</button>
                    <button onClick={() => act('submit')} className="px-3 py-1.5 text-xs font-semibold bg-yellow-600 text-white rounded-lg">Submit for approval</button>
                  </>
                )}
                {detail.status === 'SUBMITTED' && canDo('stock-management', 'approve') && (
                  <>
                    <button onClick={() => act('approve')} className="px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg">Approve</button>
                    <button onClick={() => act('reject')} className="px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg">Reject</button>
                  </>
                )}
                {detail.status === 'APPROVED' && canDo('stock-management', 'approve') && (
                  <button onClick={() => act('post')} className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg">Post variances to stock</button>
                )}
                {['COUNTING', 'SUBMITTED', 'REJECTED'].includes(detail.status) && (
                  <button onClick={() => act('cancel')} className="px-3 py-1.5 text-xs font-semibold bg-gray-600 text-white rounded-lg">Cancel</button>
                )}
              </div>

              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-gray-500 dark:text-slate-400">
                  <tr>
                    <th className="py-1.5">Product</th><th className="py-1.5">Bucket</th>
                    <th className="py-1.5 text-center">System</th><th className="py-1.5 text-center w-28">Counted</th>
                    <th className="py-1.5 text-center">Variance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                  {detail.items.map((i) => (
                    <tr key={i.id}>
                      <td className="py-1.5 text-gray-700 dark:text-slate-300">{i.productName ?? i.productId} <span className="text-gray-400">({i.unit ?? '—'})</span></td>
                      <td className="py-1.5 text-gray-500">{i.bucket}</td>
                      <td className="py-1.5 text-center">{Number(i.systemQty)}</td>
                      <td className="py-1.5 text-center">
                        {detail.status === 'COUNTING' ? (
                          <input type="number" min="0" step="any" value={counts[i.id] ?? ''}
                            onChange={(e) => setCounts({ ...counts, [i.id]: e.target.value })}
                            className={`${input} py-1 w-24 text-right`} />
                        ) : (i.countedQty == null ? <span className="text-gray-400">—</span> : Number(i.countedQty))}
                      </td>
                      <td className={`py-1.5 text-center font-semibold ${Number(i.variance) > 0 ? 'text-green-600' : Number(i.variance) < 0 ? 'text-red-500' : 'text-gray-400'}`}>
                        {i.variance == null ? '—' : Number(i.variance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
