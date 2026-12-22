'use client';
import PageLoader, { useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiDatabase, FiRefreshCw } from 'react-icons/fi';

interface Batch {
  id: string; fileName: string; fileSha256: string; fileSize: number; status: string; importMode: string;
  operatorName: string; totalRows: number; validRows: number; warningRows: number; errorRows: number;
  exceptionCount: number; resolvedCount: number; createdAt: string;
}

const bytes = (n: number) => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B';
const when = (v: string) => v ? new Date(v.includes('T') ? v : v.replace(' ', 'T') + 'Z').toLocaleString('en-IN') : '—';

export default function DmrImportHistoryPage() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/dmr/batches');
      if (!res.ok) throw new Error('Could not load import history (' + res.status + ')');
      const data = await res.json();
      setBatches(data.batches || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load import history');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  if (initialLoading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="erp-eyebrow"><FiDatabase className="h-3.5 w-3.5" /> DMR Register</p>
          <h1 className="erp-page-title">Import History</h1>
          <p className="erp-page-sub">Every DMR workbook staged for this company, with provenance and validation counts.</p>
        </div>
        <button onClick={load} className="erp-chip shrink-0" style={{ cursor: 'pointer' }}>
          <FiRefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-400/25 dark:bg-red-500/10 dark:text-red-300">{error}</div>}

      <div className="erp-panel">
        <div className="erp-panel-head">
          <div>
            <h2 className="erp-panel-title">Batches</h2>
            <p className="erp-panel-sub">The same workbook cannot be imported twice (company + file hash is unique)</p>
          </div>
          <span className="erp-chip"><strong>{batches.length}</strong> batches</span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead>
              <tr>
                <th className="px-5 py-3.5 text-left">File</th>
                <th className="px-5 py-3.5 text-left">Mode</th>
                <th className="px-5 py-3.5 text-left">Status</th>
                <th className="px-5 py-3.5 text-center">Rows</th>
                <th className="px-5 py-3.5 text-center">Valid</th>
                <th className="px-5 py-3.5 text-center">Warning</th>
                <th className="px-5 py-3.5 text-center">Error</th>
                <th className="px-5 py-3.5 text-center">Exceptions</th>
                <th className="px-5 py-3.5 text-left">Imported</th>
              </tr>
            </thead>
            <tbody>
              {loading ? [0, 1].map(i => (
                <tr key={i}><td colSpan={9} className="px-5 py-3"><div className="h-8 animate-pulse rounded-lg bg-gray-100 dark:bg-white/[0.06]" /></td></tr>
              )) : batches.length === 0 ? (
                <tr><td colSpan={9} className="px-5 py-4">
                  <div className="erp-empty">
                    <div className="erp-empty-icon"><FiDatabase className="h-5 w-5" /></div>
                    <p className="erp-empty-title">No imports yet</p>
                    <p className="erp-empty-text">Staged DMR workbooks will appear here with their validation counts.</p>
                  </div>
                </td></tr>
              ) : batches.map(b => (
                <tr key={b.id}>
                  <td className="px-5 py-4">
                    <div className="text-sm font-semibold text-gray-900 dark:text-slate-100">{b.fileName}</div>
                    <div className="font-mono text-[11px] text-gray-400 dark:text-slate-500">{String(b.fileSha256 || '').slice(0, 16)}… · {bytes(Number(b.fileSize || 0))}</div>
                  </td>
                  <td className="px-5 py-4 text-sm text-gray-600 dark:text-slate-300">{String(b.importMode || '—').replace(/_/g, ' ')}</td>
                  <td className="px-5 py-4">
                    <span className={`erp-pill ${b.status === 'VALIDATED' || b.status === 'COMPLETED' ? 'erp-pill-good' : b.status === 'FAILED' ? 'erp-pill-bad' : 'erp-pill-warn'}`}>{b.status}</span>
                  </td>
                  <td className="px-5 py-4 text-center text-sm tabular-nums text-gray-900 dark:text-slate-100">{b.totalRows}</td>
                  <td className="px-5 py-4 text-center text-sm tabular-nums text-emerald-600 dark:text-emerald-300">{b.validRows}</td>
                  <td className="px-5 py-4 text-center text-sm tabular-nums text-amber-600 dark:text-amber-300">{b.warningRows}</td>
                  <td className="px-5 py-4 text-center text-sm tabular-nums text-red-600 dark:text-red-300">{b.errorRows}</td>
                  <td className="px-5 py-4 text-center text-sm tabular-nums text-gray-600 dark:text-slate-300">{b.resolvedCount} / {b.exceptionCount}</td>
                  <td className="px-5 py-4 text-sm text-gray-500 dark:text-slate-400">{when(b.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
