'use client';
import PageLoader, { useInitialPageLoading } from '@/components/PageLoader';

import { useEffect, useState } from 'react';
import { FiPrinter, FiRefreshCw } from 'react-icons/fi';

interface Column { key: string; label: string; align?: 'left' | 'right' }

interface Props {
  kind: string;
  title: string;
  subtitle?: string;
  columns: Column[];
  totalColumns?: Column[];
}

interface ReportData {
  rows: Record<string, unknown>[];
  totals: Record<string, unknown>;
  note: string;
  generatedAt: string;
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

/** Reusable register report: real server data, printable, no client-side aggregation. */
export default function RegisterReport({ kind, title, subtitle, columns, totalColumns }: Props) {
  const [data, setData] = useState<ReportData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);

  const load = () => {
    setLoading(true);
    setError('');
    fetch(`/api/analytics/${kind}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? String(r.status));
        return json;
      })
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, [kind]);

  if (initialLoading) return <PageLoader />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 dark:text-slate-100">{title}</h1>
          {subtitle && <p className="text-sm text-gray-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        <div className="flex gap-2">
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
                {columns.map((c) => <th key={c.key} className={`px-4 py-2.5 ${c.align === 'right' ? 'text-right' : ''}`}>{c.label}</th>)}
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
          </p>
        )}
      </div>
    </div>
  );
}
