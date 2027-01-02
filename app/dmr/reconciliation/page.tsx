'use client';
import PageLoader, { useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiAlertTriangle, FiCheckCircle, FiChevronLeft, FiChevronRight } from 'react-icons/fi';

interface ExceptionRow {
  id: string;
  severity: string;
  code: string;
  message: string;
  resolved: number;
  resolution: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  rowNumber: number | null;
  legacyMrnNo: string | null;
}

interface SummaryRow { code: string; severity: string; count: number; resolvedCount: number }

const PAGE_SIZE = 50;

const SEVERITY_STYLES: Record<string, string> = {
  ERROR: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  WARNING: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  INFO: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
};

export default function DmrReconciliationPage() {
  const [exceptions, setExceptions] = useState<ExceptionRow[]>([]);
  const [summary, setSummary] = useState<SummaryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);

  const [severity, setSeverity] = useState('');
  const [code, setCode] = useState('');
  const [resolvedFilter, setResolvedFilter] = useState('0');

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [resolution, setResolution] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const fetchExceptions = useCallback(async () => {
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (severity) sp.set('severity', severity);
      if (code) sp.set('code', code);
      if (resolvedFilter !== '') sp.set('resolved', resolvedFilter);
      const res = await fetch(`/api/dmr/exceptions?${sp}`);
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      setExceptions(data.exceptions);
      setSummary(data.summary);
      setTotal(data.total);
    } catch {
      setExceptions([]);
    } finally {
      setLoading(false);
    }
  }, [page, severity, code, resolvedFilter]);

  useEffect(() => {
    const t = setTimeout(fetchExceptions, 0);
    return () => clearTimeout(t);
  }, [fetchExceptions]);

  const onFilterChange = (setter: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => {
    setter(e.target.value);
    setPage(1);
    setSelected(new Set());
  };

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    const open = exceptions.filter((e) => !e.resolved).map((e) => e.id);
    setSelected((prev) => (prev.size >= open.length ? new Set() : new Set(open)));
  };

  const resolveSelected = async () => {
    if (!resolution.trim()) { setMessage('A resolution note is required.'); return; }
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch('/api/dmr/exceptions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [...selected], resolution }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setMessage(`${data.resolved} exception(s) resolved.`);
      setSelected(new Set());
      setResolution('');
      fetchExceptions();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to resolve');
    } finally {
      setSaving(false);
    }
  };

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (initialLoading) return <PageLoader />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="erp-page-title flex items-center gap-2">
            <FiAlertTriangle className="w-6 h-6" /> DMR Import &amp; Reconciliation
          </h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">
            Staging exceptions from the historical workbook import (no stock impact)
          </p>
        </div>
        <a href="/dmr" className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 shadow-sm transition-colors hover:bg-gray-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]">
          ← DMR Register
        </a>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {summary.slice(0, 4).map((s) => (
          <div key={s.code} className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
            <p className="text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide">{s.code}</p>
            <p className="erp-page-title mt-1">{s.count}</p>
            <p className="text-xs text-gray-400 dark:text-slate-500">{s.resolvedCount} resolved</p>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 flex flex-wrap items-center gap-3">
        <select aria-label="Severity" value={severity} onChange={onFilterChange(setSeverity)}
          className="px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100">
          <option value="">All severities</option>
          <option value="ERROR">Error</option>
          <option value="WARNING">Warning</option>
          <option value="INFO">Info</option>
        </select>
        <select aria-label="Code" value={code} onChange={onFilterChange(setCode)}
          className="px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100">
          <option value="">All codes</option>
          {summary.map((s) => <option key={s.code} value={s.code}>{s.code}</option>)}
        </select>
        <select aria-label="Resolved" value={resolvedFilter} onChange={onFilterChange(setResolvedFilter)}
          className="px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100">
          <option value="0">Open</option>
          <option value="1">Resolved</option>
          <option value="">All</option>
        </select>
        <span className="text-sm text-gray-500 dark:text-slate-400 ml-auto">{total.toLocaleString()} exceptions</span>
      </div>

      {selected.size > 0 && (
        <div className="bg-blue-50 dark:bg-slate-800 border border-blue-200 dark:border-slate-600 rounded-xl p-4 flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium text-blue-800 dark:text-slate-200">{selected.size} selected</span>
          <input
            value={resolution}
            onChange={(e) => setResolution(e.target.value)}
            placeholder="Resolution note (required)"
            className="flex-1 min-w-52 px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-gray-900 dark:text-slate-100"
          />
          <button onClick={resolveSelected} disabled={saving}
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50">
            {saving ? 'Resolving…' : 'Resolve selected'}
          </button>
        </div>
      )}
      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2.5 w-10">
                  <input type="checkbox" onChange={toggleAll} checked={selected.size > 0} className="rounded" />
                </th>
                <th className="px-3 py-2.5">Severity</th>
                <th className="px-3 py-2.5">Code</th>
                <th className="px-3 py-2.5">Row</th>
                <th className="px-3 py-2.5">MRN</th>
                <th className="px-3 py-2.5">Message</th>
                <th className="px-3 py-2.5">State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? (
                <tr><td colSpan={7} className="px-3 py-10 text-center text-gray-400">Loading…</td></tr>
              ) : exceptions.length === 0 ? (
                <tr><td colSpan={7} className="px-3 py-10 text-center text-gray-400">No exceptions</td></tr>
              ) : exceptions.map((e) => (
                <tr key={e.id} className={e.resolved ? 'opacity-60' : ''}>
                  <td className="px-3 py-2">
                    {!e.resolved && (
                      <input type="checkbox" checked={selected.has(e.id)} onChange={() => toggle(e.id)} className="rounded" />
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${SEVERITY_STYLES[e.severity] ?? SEVERITY_STYLES.INFO}`}>
                      {e.severity}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono text-xs text-gray-700 dark:text-slate-300">{e.code}</td>
                  <td className="px-3 py-2 text-gray-500">{e.rowNumber ?? '—'}</td>
                  <td className="px-3 py-2 text-gray-700 dark:text-slate-300">{e.legacyMrnNo ?? '—'}</td>
                  <td className="px-3 py-2 text-gray-600 dark:text-slate-400 max-w-96 truncate" title={e.message}>{e.message}</td>
                  <td className="px-3 py-2">
                    {e.resolved
                      ? <span className="inline-flex items-center gap-1 text-green-600 text-xs font-medium"><FiCheckCircle /> resolved</span>
                      : <span className="text-xs text-gray-400">open</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 dark:border-slate-700 text-sm text-gray-600 dark:text-slate-300">
          <span>Page {page} of {pages}</span>
          <div className="flex gap-2">
            <button aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}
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
    </div>
  );
}
