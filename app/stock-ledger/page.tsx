'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiSearch, FiActivity } from 'react-icons/fi';
import { formatDateTime } from '@/lib/format';

interface LedgerRow {
  id: string; bucket: string; qtyDelta: string; unitCost: string | null;
  sourceType: string; sourceId: string; event: string; actorName: string | null;
  createdAt: string; productName: string | null; unit: string | null; warehouseName: string | null;
}
interface Option { id: string; name: string }

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

const BUCKET_STYLES: Record<string, string> = {
  AVAILABLE: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  RESERVED: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  DAMAGED: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  LOST: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
};

const SOURCE_LABELS: Record<string, string> = {
  BIN_TRANSFER: 'Bin Transfer',
  GRN: 'GRN',
  PO: 'Purchase Order',
  MREQ: 'Material Requisition',
  STOCK_ISSUE: 'Stock Issue',
  TRANSFER: 'Stock Transfer',
  MATERIAL_RETURN: 'Material Return',
  PURCHASE_RETURN: 'Purchase Return',
  ADJUSTMENT: 'Stock Adjustment',
  OPENING: 'Opening Stock',
};

function sourceLabel(type: string) {
  return SOURCE_LABELS[type] || type.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}

function sourceHref(type: string) {
  const map: Record<string, string> = {
    GRN: '/grn',
    PO: '/po',
    MREQ: '/mreq',
    STOCK_ISSUE: '/stock-issues',
    TRANSFER: '/stock-transfers',
    MATERIAL_RETURN: '/material-return',
    PURCHASE_RETURN: '/purchase-return',
    ADJUSTMENT: '/stock-adjustment',
    BIN_TRANSFER: '/bin-transfer',
  };
  return map[type];
}

export default function StockLedgerPage() {
  const [rows, setRows] = useState<LedgerRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [warehouses, setWarehouses] = useState<Option[]>([]);
  const [filters, setFilters] = useState({ warehouseId: '', sourceType: '', bucket: '', from: '', to: '' });
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);

  useEffect(() => {
    fetch('/api/warehouses').then((r) => r.json()).then((d) => setWarehouses(Array.isArray(d) ? d : [])).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '25' });
      Object.entries(filters).forEach(([k, v]) => { if (v) sp.set(k, v); });
      const res = await fetch(`/api/stock-ledger?${sp}`);
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
    } catch { setPageLoadError(true); } finally { setLoading(false); }
  }, [page, filters]);

  useEffect(() => { load(); }, [load]);

  const pages = Math.max(1, Math.ceil(total / 25));
  const setFilter = (key: keyof typeof filters, value: string) => { setFilters({ ...filters, [key]: value }); setPage(1); };

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="erp-page-title">Stock Ledger</h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">Immutable posting history from the central inventory engine</p>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 flex flex-wrap gap-3 items-center">
        <select aria-label="Warehouse" value={filters.warehouseId} onChange={(e) => setFilter('warehouseId', e.target.value)} className={input}>
          <option value="">All warehouses</option>
          {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        <select aria-label="Bucket" value={filters.bucket} onChange={(e) => setFilter('bucket', e.target.value)} className={input}>
          <option value="">All buckets</option>
          {['AVAILABLE', 'RESERVED', 'DAMAGED', 'LOST'].map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
        <input value={filters.sourceType} onChange={(e) => setFilter('sourceType', e.target.value)} placeholder="Source type (e.g. GRN)" className={input} />
        <input type="date" value={filters.from} onChange={(e) => setFilter('from', e.target.value)} className={input} />
        <input type="date" value={filters.to} onChange={(e) => setFilter('to', e.target.value)} className={input} />
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Product</th>
                <th className="px-4 py-2.5">Warehouse</th>
                <th className="px-4 py-2.5">Bucket</th>
                <th className="px-4 py-2.5 text-center">Qty Δ</th>
                <th className="px-4 py-2.5">Source</th>
                <th className="px-4 py-2.5">Actor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">No ledger entries yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400 whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                    <td className="px-4 py-2.5 text-gray-800 dark:text-slate-200">{r.productName ?? '—'} {r.unit ? <span className="text-gray-400">({r.unit})</span> : null}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.warehouseName ?? '—'}</td>
                    <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${BUCKET_STYLES[r.bucket] ?? ''}`}>{r.bucket}</span></td>
                    <td className={`px-4 py-2.5 text-center font-semibold ${Number(r.qtyDelta) >= 0 ? 'text-green-600' : 'text-red-500'}`}>{Number(r.qtyDelta) >= 0 ? '+' : ''}{Number(r.qtyDelta)}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">
                      <div className="flex flex-col">
                        {sourceHref(r.sourceType)
                          ? <a href={sourceHref(r.sourceType)} className="font-medium text-blue-600 dark:text-blue-400 hover:underline">{sourceLabel(r.sourceType)}</a>
                          : <span className="font-medium">{sourceLabel(r.sourceType)}</span>}
                        <span className="text-gray-400 text-[11px] font-mono" title={r.sourceId}>{r.sourceId}</span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{r.actorName ?? '—'}</td>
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
    </div>
  );
}
