'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiSearch, FiPrinter, FiPlus, FiPaperclip } from 'react-icons/fi';

interface GrnRow {
  id: string; docNo: string; mrnNo: string | null; mrnDate: string | null;
  supplierName: string | null; billNo: string | null; status: string;
  receiptDate: string | null; createdAt: string; itemCount: number;
  attachmentCount?: number;
}

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
  POSTED: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  CANCELLED: 'bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-400',
};

/**
 * MRN register: MRN and GRN are the same receipt transaction (one stock
 * posting), so this lists grn_receipts with their allocated MRN numbers.
 */
export default function MrnRegisterPage() {
  const [rows, setRows] = useState<GrnRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);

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
    const t = setTimeout(fetchRows, 250);
    return () => clearTimeout(t);
  }, [fetchRows]);

  const pages = Math.max(1, Math.ceil(total / 20));

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="erp-page-title">Material Received Note (MRN)</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">
            Every MRN is issued on the same receipt transaction as its GRN - stock is posted only once
          </p>
        </div>
        <a href="/grn" className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
          <FiPlus /> New Receipt (MRN + GRN)
        </a>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 flex flex-wrap gap-3 items-center">
        <div className="relative max-w-md flex-1 min-w-52">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search MRN / GRN no, supplier, bill, challan..."
            className={`${input} w-full pl-9`} />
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
                <th className="px-4 py-2.5">MRN No</th>
                <th className="px-4 py-2.5">GRN No</th>
                <th className="px-4 py-2.5">Supplier</th>
                <th className="px-4 py-2.5">Bill</th>
                <th className="px-4 py-2.5 text-center">Items</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Date</th>
                <th data-no-sort className="px-4 py-2.5 text-center">Print</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={9} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={9} className="px-4 py-10 text-center text-gray-400">No receipts yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id} className="hover:bg-blue-50/50 dark:hover:bg-slate-700/50">
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.mrnNo ?? '—'}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.docNo}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.supplierName ?? '—'}</td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{r.billNo ?? '—'}</td>
                    <td className="px-4 py-2.5 text-center text-gray-600 dark:text-slate-300">{r.itemCount}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{Number(r.attachmentCount ?? 0) > 0 ? <span className="inline-flex items-center gap-1 text-blue-600"><FiPaperclip className="w-3.5 h-3.5" />{r.attachmentCount}</span> : <span className="text-gray-400">—</span>}</td>
                    <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[r.status] ?? STATUS_STYLES.DRAFT}`}>{r.status}</span></td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{r.mrnDate ?? r.receiptDate ?? new Date(r.createdAt).toLocaleDateString('en-IN')}</td>
                    <td className="px-4 py-2.5 text-center">
                      <a href={`/grn/${r.id}/mrn`} target="_blank" rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 hover:bg-blue-200">
                        <FiPrinter /> MRN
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
    </div>
  );
}
