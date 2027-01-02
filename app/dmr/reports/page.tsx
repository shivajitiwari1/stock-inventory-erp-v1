'use client';
import PageLoader, { useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { FiBarChart2, FiDownload, FiPrinter, FiRefreshCw } from 'react-icons/fi';

type Row = Record<string, unknown>;
type Payload = Record<string, unknown>;

const TYPES: Array<[string, string]> = [
  ['summary', 'Summary'],
  ['vendor', 'Supplier-wise'],
  ['material', 'Material-wise'],
  ['mrn', 'MRN-wise'],
  ['exceptions', 'Exceptions'],
  ['batch', 'Batch-wise'],
];

const human = (key: string) => key.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()).trim();
const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v);
const display = (v: unknown) => {
  if (v == null || v === '') return '—';
  if (typeof v === 'number') return v.toLocaleString('en-IN', { maximumFractionDigits: 4 });
  if (isDate(v)) return String(v).replace('T', ' ').slice(0, 19);
  return String(v);
};
const csvCell = (v: unknown) => '"' + String(v ?? '').replace(/^[\s=+@-]/, "'$&").replaceAll('"', '""') + '"';

export default function DmrReportsPage() {
  const [type, setType] = useState('summary');
  const [filters, setFilters] = useState({ dateFrom: '', dateTo: '', vendor: '', material: '', mrn: '' });
  const [payload, setPayload] = useState<Payload>({});
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [error, setError] = useState('');

  const query = useMemo(() => {
    const sp = new URLSearchParams({ type });
    Object.entries(filters).forEach(([k, v]) => { if (v) sp.set(k, v); });
    return sp.toString();
  }, [type, filters]);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/dmr/reports?' + query);
      if (!res.ok) throw new Error('Could not generate report (' + res.status + ')');
      setPayload(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not generate report');
      setPayload({});
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const arrays = Object.entries(payload).filter(([, v]) => Array.isArray(v) && v.length > 0) as Array<[string, Row[]]>;
  const objects = Object.entries(payload).filter(([, v]) => v && typeof v === 'object' && !Array.isArray(v)) as Array<[string, Row]>;
  const scalars = Object.entries(payload).filter(([, v]) => v == null || typeof v !== 'object');

  const exportCsv = () => {
    const sections: string[] = [];
    for (const [key, value] of objects) {
      sections.push(human(key), Object.keys(value).map(h => csvCell(human(h))).join(','), Object.values(value).map(csvCell).join(','));
    }
    for (const [key, rows] of arrays) {
      const cols = Object.keys(rows[0] || {});
      sections.push('', human(key), cols.map(h => csvCell(human(h))).join(','), ...rows.map(r => cols.map(c => csvCell(r[c])).join(',')));
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([sections.join('\n')], { type: 'text/csv' }));
    a.download = `dmr-${type}-report.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  if (initialLoading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="erp-eyebrow"><FiBarChart2 className="h-3.5 w-3.5" /> DMR Register</p>
          <h1 className="erp-page-title">DMR Reports</h1>
          <p className="erp-page-sub">Reports are generated from your authorized company records only.</p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <button onClick={load} className="erp-chip" style={{ cursor: 'pointer' }}><FiRefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh</button>
          <button onClick={exportCsv} disabled={!arrays.length && !objects.length} className="erp-chip" style={{ cursor: 'pointer' }}><FiDownload className="h-3.5 w-3.5" /> Excel (CSV)</button>
          <button onClick={() => window.print()} className="erp-chip" style={{ cursor: 'pointer' }}><FiPrinter className="h-3.5 w-3.5" /> Print / PDF</button>
        </div>
      </div>

      <p className="hidden text-sm print:block">{TYPES.find(([key]) => key === type)?.[1]}{filters.dateFrom || filters.dateTo ? ` · ${filters.dateFrom || 'start'} to ${filters.dateTo || 'today'}` : ''}{filters.vendor && ` · Supplier: ${filters.vendor}`}{filters.material && ` · Material: ${filters.material}`}{filters.mrn && ` · MRN: ${filters.mrn}`}</p>

      <div className="erp-segmented print:hidden">
        {TYPES.map(([key, label]) => (
          <button key={key} onClick={() => setType(key)} className={`erp-seg ${type === key ? 'erp-seg-active' : ''}`}>{label}</button>
        ))}
      </div>

      <div className="erp-toolbar print:hidden">
        <input type="date" value={filters.dateFrom} onChange={e => setFilters(f => ({ ...f, dateFrom: e.target.value }))} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100" aria-label="Date from" />
        <input type="date" value={filters.dateTo} onChange={e => setFilters(f => ({ ...f, dateTo: e.target.value }))} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100" aria-label="Date to" />
        <input value={filters.vendor} onChange={e => setFilters(f => ({ ...f, vendor: e.target.value }))} placeholder="Supplier" className="rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-sm dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100" />
        <input value={filters.material} onChange={e => setFilters(f => ({ ...f, material: e.target.value }))} placeholder="Material" className="rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-sm dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100" />
        <input value={filters.mrn} onChange={e => setFilters(f => ({ ...f, mrn: e.target.value }))} placeholder="MRN" className="rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-sm dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100" />
        {(filters.dateFrom || filters.dateTo || filters.vendor || filters.material || filters.mrn) && (
          <button onClick={() => setFilters({ dateFrom: '', dateTo: '', vendor: '', material: '', mrn: '' })} className="erp-chip" style={{ cursor: 'pointer' }}>Clear</button>
        )}
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-400/25 dark:bg-red-500/10 dark:text-red-300">{error}</div>}

      {loading ? (
        <div className="erp-panel"><div className="erp-panel-body space-y-3">{[0, 1, 2].map(i => <div key={i} className="h-9 animate-pulse rounded-lg bg-gray-100 dark:bg-white/[0.06]" />)}</div></div>
      ) : (
        <div className="erp-section-stack">
          {objects.map(([key, value]) => (
            <div key={key} className="erp-panel">
              <div className="erp-panel-head"><h2 className="erp-panel-title">{human(key)}</h2></div>
              <div className="erp-panel-body">
                <div className="erp-detail-grid">
                  {Object.entries(value).map(([k, v]) => <div key={k} className="erp-detail-tile"><span className="erp-detail-label">{human(k)}</span><div className="erp-detail-value">{display(v)}</div></div>)}
                </div>
              </div>
            </div>
          ))}
          {arrays.map(([key, rows]) => {
            const columns = Object.keys(rows[0] || {});
            return (
              <div key={key} className="erp-panel">
                <div className="erp-panel-head"><h2 className="erp-panel-title">{human(key)}</h2><span className="erp-chip">{rows.length} rows</span></div>
                <div className="overflow-x-auto">
                  <table className="min-w-full">
                    <thead><tr>{columns.map(c => <th key={c} className="px-5 py-3.5 text-left">{human(c)}</th>)}</tr></thead>
                    <tbody>{rows.map((r, i) => <tr key={i}>{columns.map(c => <td key={c} className="px-5 py-3.5 text-sm text-gray-700 dark:text-slate-300">{display(r[c])}</td>)}</tr>)}</tbody>
                  </table>
                </div>
              </div>
            );
          })}
          {scalars.length > 0 && (
            <div className="erp-panel"><div className="erp-panel-body"><div className="erp-detail-grid">{scalars.map(([k, v]) => <div key={k} className="erp-detail-tile"><span className="erp-detail-label">{human(k)}</span><div className="erp-detail-value">{display(v)}</div></div>)}</div></div></div>
          )}
          {arrays.length === 0 && objects.length === 0 && scalars.length === 0 && (
            <div className="erp-panel"><div className="erp-empty"><div className="erp-empty-icon"><FiBarChart2 className="h-5 w-5" /></div><p className="erp-empty-title">No data for this report</p><p className="erp-empty-text">Adjust the filters or import a DMR workbook first.</p></div></div>
          )}
        </div>
      )}
    </div>
  );
}
