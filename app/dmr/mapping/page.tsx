'use client';
import PageLoader, { useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { FiChevronLeft, FiChevronRight, FiDownload, FiInfo, FiLayers, FiSearch } from 'react-icons/fi';

interface MappingRow {
  dmrMrnNo: string | null; dmrDate: string | null; vendor: string | null;
  gateEntryNo: string | null; challanNo: string | null; billNo: string | null; vehicle: string | null;
  dmrLineCount: number; dmrTotalQty: string | null; dmrTotalBillAmount: string | null;
  mrnStatus: string; systemMrnNo: string | null; systemMrnStatus: string | null;
  grnStatus: string; systemGrnNo: string | null; systemGrnStatus: string | null;
}

const PAGE_SIZE = 25;
const money = (v: unknown) => v == null ? '—' : '₹' + Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const csvCell = (v: unknown) => '"' + String(v ?? '').replace(/^[\s=+@-]/, "'$&").replaceAll('"', '""') + '"';

export default function DmrMappingPage() {
  const [rows, setRows] = useState<MappingRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [vendor, setVendor] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const sp = new URLSearchParams({ type: 'mrn', page: String(page), pageSize: String(PAGE_SIZE) });
      if (vendor.trim()) sp.set('vendor', vendor.trim());
      const res = await fetch('/api/dmr/reconciliation?' + sp);
      if (!res.ok) throw new Error('Could not load MRN mapping (' + res.status + ')');
      const data = await res.json();
      setRows(data.mrnReconciliation || []);
      setTotal(Number(data.total || 0));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load MRN mapping');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [page, vendor]);

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const visible = useMemo(() => status ? rows.filter(r => (status === 'mapped' ? r.mrnStatus === 'EXISTS' : r.mrnStatus !== 'EXISTS')) : rows, [rows, status]);
  const mapped = rows.filter(r => r.mrnStatus === 'EXISTS').length;
  const missing = rows.length - mapped;
  const grnLinked = rows.filter(r => r.grnStatus !== 'NOT LINKED').length;

  const exportCsv = () => {
    const cols = ['dmrMrnNo', 'dmrDate', 'vendor', 'dmrLineCount', 'dmrTotalQty', 'dmrTotalBillAmount', 'mrnStatus', 'systemMrnNo', 'grnStatus'];
    const csv = [cols, ...rows.map(r => cols.map(c => (r as unknown as Record<string, unknown>)[c]))]
      .map(row => row.map(csvCell).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'dmr-mrn-mapping.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  if (initialLoading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="erp-eyebrow"><FiLayers className="h-3.5 w-3.5" /> DMR Register</p>
          <h1 className="erp-page-title">MRN / GRN Mapping</h1>
          <p className="erp-page-sub">Legacy DMR MRN references compared with live ERP receipt documents.</p>
        </div>
        <button onClick={exportCsv} disabled={!rows.length} className="erp-chip shrink-0" style={{ cursor: rows.length ? 'pointer' : 'not-allowed' }}>
          <FiDownload className="h-3.5 w-3.5" /> Export page CSV
        </button>
      </div>

      <div className="erp-panel">
        <div className="erp-panel-body flex items-start gap-3">
          <span className="erp-empty-icon shrink-0" style={{ marginBottom: 0 }}><FiInfo className="h-5 w-5" /></span>
          <div>
            <p className="text-sm font-semibold text-gray-900 dark:text-slate-100">Terminology</p>
            <p className="mt-1 text-[13px] leading-relaxed text-gray-500 dark:text-slate-400">MRN here means Material Received Note from the legacy workbook - not Material Requisition. MIS means Material Issue Slip. Legacy MRNs are external references and never create stock by themselves.</p>
          </div>
        </div>
      </div>

      <div className="erp-kpi-grid cols-4">
        <div className="erp-kpi erp-kpi-blue"><div className="erp-kpi-copy"><p className="erp-kpi-label">Distinct Legacy MRNs</p><p className="erp-kpi-value">{total.toLocaleString('en-IN')}</p><p className="erp-kpi-sub">Across imported rows</p></div></div>
        <div className="erp-kpi erp-kpi-green"><div className="erp-kpi-copy"><p className="erp-kpi-label">Mapped on this page</p><p className="erp-kpi-value">{mapped}</p><p className="erp-kpi-sub">Found in live MRN receipts</p></div></div>
        <div className="erp-kpi erp-kpi-amber"><div className="erp-kpi-copy"><p className="erp-kpi-label">Unmatched on this page</p><p className="erp-kpi-value">{missing}</p><p className="erp-kpi-sub">Awaiting human verification</p></div></div>
        <div className="erp-kpi erp-kpi-violet"><div className="erp-kpi-copy"><p className="erp-kpi-label">GRN Links</p><p className="erp-kpi-value">{grnLinked}</p><p className="erp-kpi-sub">MRNs on this page with a GRN</p></div></div>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-400/25 dark:bg-red-500/10 dark:text-red-300">{error}</div>}

      <div className="erp-toolbar">
        <div className="erp-search">
          <FiSearch />
          <input value={vendor} onChange={e => { setVendor(e.target.value); setPage(1); }} placeholder="Filter by supplier..." />
        </div>
        <select aria-label="Status" value={status} onChange={e => setStatus(e.target.value)} className="rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-sm dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100">
          <option value="">All statuses</option>
          <option value="mapped">Mapped</option>
          <option value="unmatched">Unmatched</option>
        </select>
        <span className="erp-chip"><strong>{visible.length}</strong> shown of {total.toLocaleString('en-IN')} MRNs</span>
      </div>

      <div className="erp-panel">
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead><tr>
              <th className="px-5 py-3.5 text-left">Legacy MRN</th>
              <th className="px-5 py-3.5 text-left">Supplier</th>
              <th className="px-5 py-3.5 text-left hidden md:table-cell">Date</th>
              <th className="px-5 py-3.5 text-center">Lines</th>
              <th className="px-5 py-3.5 text-center hidden lg:table-cell">Qty</th>
              <th className="px-5 py-3.5 text-center">Bill amount</th>
              <th className="px-5 py-3.5 text-left">MRN match</th>
              <th className="px-5 py-3.5 text-left hidden md:table-cell">System MRN</th>
              <th className="px-5 py-3.5 text-left">GRN</th>
            </tr></thead>
            <tbody>
              {loading ? [0, 1, 2].map(i => <tr key={i}><td colSpan={9} className="px-5 py-3"><div className="h-8 animate-pulse rounded-lg bg-gray-100 dark:bg-white/[0.06]" /></td></tr>)
                : visible.length === 0 ? <tr><td colSpan={9} className="px-5 py-4"><div className="erp-empty"><div className="erp-empty-icon"><FiLayers className="h-5 w-5" /></div><p className="erp-empty-title">No MRN references</p><p className="erp-empty-text">Import a DMR workbook to populate legacy MRN references.</p></div></td></tr>
                : visible.map((r, i) => (
                  <tr key={`${r.dmrMrnNo}-${i}`}>
                    <td className="px-5 py-4 text-sm font-semibold text-gray-900 dark:text-slate-100">{r.dmrMrnNo || '—'}</td>
                    <td className="px-5 py-4 text-sm text-gray-600 dark:text-slate-300">{r.vendor || '—'}</td>
                    <td className="hidden px-5 py-4 text-sm text-gray-500 dark:text-slate-400 md:table-cell">{r.dmrDate || '—'}</td>
                    <td className="px-5 py-4 text-center text-sm tabular-nums text-gray-600 dark:text-slate-300">{r.dmrLineCount}</td>
                    <td className="hidden px-5 py-4 text-center text-sm tabular-nums text-gray-600 dark:text-slate-300 lg:table-cell">{r.dmrTotalQty ?? '—'}</td>
                    <td className="px-5 py-4 text-center text-sm font-semibold tabular-nums text-gray-900 dark:text-slate-100">{money(r.dmrTotalBillAmount)}</td>
                    <td className="px-5 py-4"><span className={`erp-pill ${r.mrnStatus === 'EXISTS' ? 'erp-pill-good' : 'erp-pill-warn'}`}>{r.mrnStatus === 'EXISTS' ? 'Mapped' : 'Unmatched'}</span></td>
                    <td className="hidden px-5 py-4 text-sm text-gray-600 dark:text-slate-300 md:table-cell">{r.systemMrnNo || '—'}</td>
                    <td className="px-5 py-4">
                      {r.systemGrnNo ? (
                        <div className="flex flex-col gap-1">
                          <span className="text-sm font-medium text-gray-900 dark:text-slate-100">{r.systemGrnNo}</span>
                          <span className={`erp-pill ${r.grnStatus === 'LINKED' ? 'erp-pill-good' : 'erp-pill-neutral'}`}>
                            {r.grnStatus === 'LINKED' ? 'Linked' : 'Not linked'}
                          </span>
                        </div>
                      ) : (
                        <span className="erp-pill erp-pill-neutral">Not linked</span>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-gray-100 px-5 py-3 text-sm text-gray-500 dark:border-white/[0.06] dark:text-slate-400">
          <span>Page {page} of {pages}</span>
          <div className="flex gap-2">
            <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="erp-icon-btn" aria-label="Previous page"><FiChevronLeft className="h-4 w-4" /></button>
            <button disabled={page >= pages} onClick={() => setPage(p => p + 1)} className="erp-icon-btn" aria-label="Next page"><FiChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      </div>
    </div>
  );
}
