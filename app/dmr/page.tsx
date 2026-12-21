'use client';
import PageLoader, { useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiSearch, FiX, FiChevronLeft, FiChevronRight, FiFileText } from 'react-icons/fi';

interface DmrRow {
  id: string;
  rowNumber: number;
  legacyMrnNo: string | null;
  receiptDateRaw: string | null;
  receiptDateParsed: string | null;
  vehicleRaw: string | null;
  gateEntryNo: string | null;
  challanNo: string | null;
  billNo: string | null;
  vendorRaw: string | null;
  descriptionRaw: string | null;
  billingName: string | null;
  materialName: string | null;
  measurement: string | null;
  unitRaw: string | null;
  qty: string | null;
  rate: string | null;
  amount: string | null;
  taxPercent: string | null;
  gstAmount: string | null;
  cgstAmount: string | null;
  freightAmount: string | null;
  billAmount: string | null;
  remarkRaw: string | null;
  validationStatus: string;
  issueCodes: string | null;
}

const STATUS_STYLES: Record<string, string> = {
  VALID: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  WARNING: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  ERROR: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  PENDING: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
};

const PAGE_SIZE = 25;

export default function DmrRegisterPage() {
  const [rows, setRows] = useState<DmrRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [detail, setDetail] = useState<DmrRow | null>(null);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (search.trim()) sp.set('search', search.trim());
      if (status) sp.set('status', status);
      if (dateFrom) sp.set('dateFrom', dateFrom);
      if (dateTo) sp.set('dateTo', dateTo);
      const res = await fetch(`/api/dmr/rows?${sp}`);
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      setRows(data.rows);
      setTotal(data.total);
    } catch {
      setRows([]);
      setTotal(0);
      setError('Could not load DMR records. Check your access and try again.');
    } finally {
      setLoading(false);
    }
  }, [page, search, status, dateFrom, dateTo]);

  useEffect(() => {
    const t = setTimeout(fetchRows, 250);
    return () => clearTimeout(t);
  }, [fetchRows]);

  const withPageReset = (setter: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setter(e.target.value);
    setPage(1);
  };

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const money = (v: string | null) => (v === null ? '—' : Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

  if (initialLoading) return <PageLoader />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 dark:text-slate-100 flex items-center gap-2">
            <FiFileText className="w-6 h-6" /> DMR Register
          </h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">
            Historical material receipt register (read-only, no stock impact)
          </p>
        </div>
        <a href="/dmr/reconciliation" className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-blue-700">
          DMR Import &amp; Reconciliation
        </a>
      </div>

      {error && <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-400/25 dark:bg-red-500/10 dark:text-red-300"><span>{error}</span><button onClick={fetchRows} className="shrink-0 font-semibold underline">Retry</button></div>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-52">
          <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1">Search</label>
          <div className="relative">
            <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              value={search}
              onChange={withPageReset(setSearch)}
              placeholder="MRN, vendor, material, bill, challan..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1">Date from</label>
          <input type="date" value={dateFrom} onChange={withPageReset(setDateFrom)}
            className="px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1">Date to</label>
          <input type="date" value={dateTo} onChange={withPageReset(setDateTo)}
            className="px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1">Status</label>
          <select value={status} onChange={withPageReset(setStatus)}
            className="px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100">
            <option value="">All</option>
            <option value="VALID">Valid</option>
            <option value="WARNING">Warning</option>
            <option value="ERROR">Error</option>
          </select>
        </div>
        <span className="text-sm text-gray-500 dark:text-slate-400 ml-auto">{total.toLocaleString()} lines</span>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2.5">#</th>
                <th className="px-3 py-2.5">MRN</th>
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Vendor</th>
                <th className="px-3 py-2.5">Material</th>
                <th className="px-3 py-2.5 text-right">Qty</th>
                <th className="px-3 py-2.5">Unit</th>
                <th className="px-3 py-2.5 text-right">Rate</th>
                <th className="px-3 py-2.5 text-right">Amount</th>
                <th className="px-3 py-2.5 text-right">Bill Amt</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? (
                <tr><td colSpan={11} className="px-3 py-10 text-center text-gray-400">Loading…</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={11} className="px-3 py-10 text-center text-gray-400">No records found</td></tr>
              ) : rows.map((r) => (
                <tr key={r.id} onClick={() => setDetail(r)}
                  className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-700/50">
                  <td className="px-3 py-2 text-gray-400">{r.rowNumber}</td>
                  <td className="px-3 py-2 font-medium text-gray-800 dark:text-slate-200">{r.legacyMrnNo ?? '—'}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-gray-600 dark:text-slate-300">{r.receiptDateParsed ?? r.receiptDateRaw ?? '—'}</td>
                  <td className="px-3 py-2 max-w-40 truncate text-gray-700 dark:text-slate-300" title={r.vendorRaw ?? ''}>{r.vendorRaw ?? '—'}</td>
                  <td className="px-3 py-2 max-w-56 truncate text-gray-700 dark:text-slate-300" title={r.descriptionRaw ?? ''}>{r.descriptionRaw ?? '—'}</td>
                  <td className="px-3 py-2 text-right text-gray-700 dark:text-slate-300">{r.qty ?? '—'}</td>
                  <td className="px-3 py-2 text-gray-600 dark:text-slate-400">{r.unitRaw ?? '—'}</td>
                  <td className="px-3 py-2 text-right text-gray-700 dark:text-slate-300">{money(r.rate)}</td>
                  <td className="px-3 py-2 text-right text-gray-700 dark:text-slate-300">{money(r.amount)}</td>
                  <td className="px-3 py-2 text-right font-medium text-gray-800 dark:text-slate-200">{money(r.billAmount)}</td>
                  <td className="px-3 py-2">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[r.validationStatus] ?? STATUS_STYLES.PENDING}`}>
                      {r.validationStatus}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 dark:border-slate-700 text-sm text-gray-600 dark:text-slate-300">
          <span>Page {page} of {pages}</span>
          <div className="flex gap-2">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)}
              className="p-2 rounded-lg border border-gray-300 dark:border-slate-600 disabled:opacity-40 hover:bg-gray-100 dark:hover:bg-slate-700">
              <FiChevronLeft className="w-4 h-4" />
            </button>
            <button disabled={page >= pages} onClick={() => setPage((p) => p + 1)}
              className="p-2 rounded-lg border border-gray-300 dark:border-slate-600 disabled:opacity-40 hover:bg-gray-100 dark:hover:bg-slate-700">
              <FiChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {detail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700 sticky top-0 bg-white dark:bg-slate-800">
              <h2 className="font-bold text-gray-800 dark:text-slate-100">DMR line #{detail.rowNumber}</h2>
              <button onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-slate-700">
                <FiX className="w-5 h-5" />
              </button>
            </div>
            <div className="px-5 py-4 grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
              {([
                ['MRN No', detail.legacyMrnNo], ['Date (raw)', detail.receiptDateRaw], ['Date (parsed)', detail.receiptDateParsed],
                ['Vehicle', detail.vehicleRaw], ['Gate entry', detail.gateEntryNo], ['Challan', detail.challanNo],
                ['Bill No', detail.billNo], ['Vendor', detail.vendorRaw], ['Billing name', detail.billingName],
                ['Material', detail.descriptionRaw], ['Materials name', detail.materialName], ['Measurement', detail.measurement],
                ['Unit', detail.unitRaw], ['Qty', detail.qty], ['Rate', detail.rate],
                ['T. Amount', detail.amount], ['% ', detail.taxPercent], ['GST %', detail.gstAmount],
                ['CGST', detail.cgstAmount], ['Freight', detail.freightAmount], ['Bill Amount', detail.billAmount],
              ] as Array<[string, string | null]>).map(([label, value]) => (
                <div key={label}>
                  <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">{label}</p>
                  <p className="text-gray-800 dark:text-slate-200 break-words">{value || '—'}</p>
                </div>
              ))}
              <div className="col-span-2 md:col-span-3">
                <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">Remark (raw)</p>
                <p className="text-gray-800 dark:text-slate-200">{detail.remarkRaw || '—'}</p>
              </div>
              <div className="col-span-2 md:col-span-3">
                <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-slate-500">Issue codes</p>
                <p className="text-gray-800 dark:text-slate-200">{detail.issueCodes || 'None'}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
