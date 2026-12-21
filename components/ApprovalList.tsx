'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';

interface ApprovalRow {
  id: string; docType: string; docNo: string | null; status: string; currentStep: number;
  requestedByName: string | null; createdAt: string; decidedAt: string | null;
  stepNo: number | null; requiredRole: string | null; stepDecision: string | null;
  approverName: string | null; comment: string | null;
}

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

const STATUS_STYLES: Record<string, string> = {
  PENDING: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  APPROVED: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  REJECTED: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  CANCELLED: 'bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-400',
};

export default function ApprovalListPage({ mode }: { mode: 'pending' | 'history' }) {
  const [rows, setRows] = useState<ApprovalRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [docType, setDocType] = useState('');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '25', status: mode === 'pending' ? 'PENDING' : 'DECIDED' });
      if (docType.trim()) sp.set('docType', docType.trim());
      const res = await fetch(`/api/approvals?${sp}`);
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
    } catch { setPageLoadError(true); } finally { setLoading(false); }
  }, [page, docType, mode]);

  useEffect(() => { load(); }, [load]);

  const pages = Math.max(1, Math.ceil(total / 25));

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 dark:text-slate-100">
            {mode === 'pending' ? 'Pending Approvals' : 'Approval History'}
          </h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">
            {mode === 'pending'
              ? 'Documents waiting for a checker decision'
              : 'Decided approval requests (approved, rejected, cancelled)'}
          </p>
        </div>
        {mode === 'pending' && (
          <a href="/approvals" className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
            Open approval inbox
          </a>
        )}
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
        <input value={docType} onChange={(e) => { setDocType(e.target.value); setPage(1); }}
          placeholder="Filter by document type (e.g. MREQ, PO)" className={`${input} max-w-sm`} />
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Document</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Step / Role</th>
                <th className="px-4 py-2.5">Requested by</th>
                <th className="px-4 py-2.5">Approver</th>
                <th className="px-4 py-2.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">
                    {mode === 'pending' ? 'No pending approvals' : 'No approval history yet'}
                  </td></tr>
                : rows.map((r) => (
                  <tr key={`${r.id}-${r.stepNo ?? 0}`}>
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.docNo ?? r.id}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.docType}</td>
                    <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[r.status] ?? ''}`}>{r.status}</span></td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">
                      Step {r.stepNo ?? r.currentStep}{r.requiredRole ? ` · ${r.requiredRole}` : ''}
                    </td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.requestedByName ?? '—'}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.approverName ?? '—'}</td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(r.decidedAt ?? r.createdAt).toLocaleDateString('en-IN')}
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
