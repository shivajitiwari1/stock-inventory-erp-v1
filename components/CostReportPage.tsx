'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiRefreshCw, FiPrinter } from 'react-icons/fi';

interface Column { key: string; label: string; align?: 'left' | 'right' }
interface ReportData {
  rows: Record<string, unknown>[];
  totals: Record<string, unknown>;
  note: string;
  basis: Record<string, string>;
  generatedAt: string;
}

interface Props {
  type: 'department' | 'location' | 'cost-centre' | 'project-cost';
  title: string;
  subtitle?: string;
  columns: Column[];
  totalColumns?: Column[];
  showDates?: boolean;
}

const formatValue = (value: unknown): string => {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'number') return value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const asNumber = typeof value === 'string' && value !== '' && !Number.isNaN(Number(value)) ? Number(value) : null;
  if (asNumber !== null && /^-?\d+(\.\d+)?$/.test(value as string)) {
    return asNumber.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }
  return String(value);
};

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-gray-900 dark:text-slate-100';

/**
 * Project / cost report viewer: real server data only, printable, with a
 * project filter and (for consumption reports) a date range.
 */
export default function CostReportPage({ type, title, subtitle, columns, totalColumns, showDates = false }: Props) {
  const [data, setData] = useState<ReportData | null>(null);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [projectId, setProjectId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/projects/context')
      .then((r) => (r.ok ? r.json() : {}))
      .then((d: { projects?: { id: string; name: string }[] }) => setProjects(Array.isArray(d?.projects) ? d.projects : []))
      .catch(() => {});
  }, []);

  const fetchReport = useCallback(async (): Promise<ReportData> => {
    const sp = new URLSearchParams({ type });
    if (projectId) sp.set('projectId', projectId);
    if (showDates && dateFrom) sp.set('dateFrom', dateFrom);
    if (showDates && dateTo) sp.set('dateTo', dateTo);
    const r = await fetch(`/api/consumption/reports?${sp.toString()}`);
    const json = await r.json();
    if (!r.ok) throw new Error(json.error ?? String(r.status));
    return json as ReportData;
  }, [type, projectId, dateFrom, dateTo, showDates]);

  const load = () => {
    setLoading(true);
    setError('');
    fetchReport()
      .then(setData)
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchReport()
      .then(setData)
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false));
  }, [fetchReport]);

  if (initialLoading) return <PageLoader />;
  if (error && !data) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="erp-page-title">{title}</h1>
          {subtitle && <p className="text-sm text-gray-500 dark:text-slate-400">{subtitle}</p>}
          <p className="hidden text-sm print:block">Project: {projects.find((p) => p.id === projectId)?.name ?? 'All projects'}{showDates && (dateFrom || dateTo) ? ` · ${dateFrom || 'start'} to ${dateTo || 'today'}` : ''}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <select aria-label="Project" value={projectId} onChange={(e) => setProjectId(e.target.value)} className={input}>
            <option value="">All projects</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {showDates && (
            <>
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={input} aria-label="From date" />
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={input} aria-label="To date" />
            </>
          )}
          <button onClick={load} className="flex items-center gap-2 px-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">
            <FiRefreshCw /> Refresh
          </button>
          <button onClick={() => window.print()} className="flex items-center gap-2 px-3 py-2 text-sm rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700">
            <FiPrinter /> Print
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {data && (
        <div className="flex flex-wrap gap-2 text-sm">
          {(totalColumns ?? columns).filter((c) => data.totals[c.key] !== undefined).map((c) => (
            <span key={c.key} className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-700 dark:text-slate-300">
              <span className="text-gray-400 text-xs uppercase mr-2">{c.label}</span>
              <span className="font-semibold">{formatValue(data.totals[c.key])}</span>
            </span>
          ))}
        </div>
      )}

      {data?.note && <p className="text-[11px] text-gray-400">{data.note}</p>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                {columns.map((c) => (
                  <th key={c.key} className={`px-4 py-2.5 ${c.align === 'right' ? 'text-right' : ''}`} title={data?.basis?.[c.key] ?? ''}>{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={columns.length} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : !data || data.rows.length === 0 ? <tr><td colSpan={columns.length} className="px-4 py-10 text-center text-gray-400">No data for this report yet</td></tr>
                : data.rows.map((row, idx) => (
                  <tr key={idx}>
                    {columns.map((c) => (
                      <td key={c.key} className={`px-4 py-2.5 text-gray-700 dark:text-slate-300 ${c.align === 'right' ? 'text-right' : ''}`}>{formatValue(row[c.key])}</td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {data && (
          <p className="px-4 py-2 text-[11px] text-gray-400 border-t border-gray-100 dark:border-slate-700">
            {data.rows.length} rows · generated {new Date(data.generatedAt).toLocaleString('en-IN')}
            {Object.keys(data.basis ?? {}).length > 0 && ' · hover a column header for its basis'}
          </p>
        )}
      </div>
    </div>
  );
}
