'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiCheck, FiX, FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface ApprovalRow {
  id: string;
  docType: string;
  docId: string;
  docNo: string | null;
  status: string;
  currentStep: number;
  requestedByName: string | null;
  requestedBy: string | null;
  createdAt: string;
  decidedAt: string | null;
  stepNo: number | null;
  requiredRole: string | null;
  stepDecision: string | null;
  approverName: string | null;
  comment: string | null;
}

const STATUS_STYLES: Record<string, string> = {
  PENDING: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  APPROVED: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  REJECTED: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  CANCELLED: 'bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-400',
};

const PAGE_SIZE = 20;

export default function ApprovalsPage() {
  const { canDo, user } = useAuth();
  const [rows, setRows] = useState<ApprovalRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState('');

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (statusFilter) sp.set('status', statusFilter);
      const res = await fetch(`/api/approvals?${sp}`);
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
    } catch { setPageLoadError(true); } finally { setLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    const t = setTimeout(fetchRows, 200);
    return () => clearTimeout(t);
  }, [fetchRows]);

  const [decision, setDecision] = useState<{ id: string; decision: 'APPROVED' | 'REJECTED' } | null>(null);
  const [comment, setComment] = useState('');

  const requestDecision = (id: string, d: 'APPROVED' | 'REJECTED') => { setComment(''); setDecision({ id, decision: d }); };
  const confirmDecision = async () => {
    if (!decision) return;
    if (decision.decision === 'REJECTED' && !comment.trim()) { setMessage('Rejection reason is required.'); return; }
    const { id, decision: d } = decision;
    setBusyId(id);
    setMessage('');
    try {
      const res = await fetch(`/api/approvals/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision: d, comment: comment.trim() || undefined }),
      });
      const data = await res.json();
      setMessage(res.ok ? `Approval ${d.toLowerCase()}: ${data.status}` : (data.error ?? 'Action failed'));
      setDecision(null);
      fetchRows();
    } finally {
      setBusyId('');
    }
  };

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="erp-page-title">Approval Inbox</h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">Pending and past approval requests</p>
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="flex gap-2 flex-wrap">
        {['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', ''].map((s) => (
          <button
            key={s || 'ALL'}
            onClick={() => { setStatusFilter(s); setPage(1); }}
            className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
              statusFilter === s
                ? 'bg-blue-600 text-white border-blue-600'
                : 'border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700'
            }`}
          >
            {s || 'All'}
          </button>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Document</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Requested by</th>
                <th className="px-4 py-2.5">Step</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">No approvals found</td></tr>
                : rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-gray-800 dark:text-slate-200">{r.docNo ?? r.docId}</p>
                      <p className="text-[11px] text-gray-400">{new Date(r.createdAt).toLocaleString()}</p>
                    </td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.docType}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.requestedByName ?? '—'}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">
                      {r.stepNo ? `#${r.stepNo} · ${r.requiredRole}` : '—'}
                      {r.approverName && <span className="block text-[11px] text-gray-400">by {r.approverName}</span>}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[r.status] ?? STATUS_STYLES.CANCELLED}`}>
                        {r.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      {r.status === 'PENDING' && canDo('approvals', 'approve') && (r.requestedBy === user?.id ? (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-amber-300" title="Maker-checker: you cannot decide your own request.">Awaiting another approver</span>
                      ) : (
                        <div className="flex justify-end gap-2">
                          <button disabled={busyId === r.id} onClick={() => requestDecision(r.id, 'APPROVED')} title="Approve" aria-label="Approve"
                            className="p-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg disabled:opacity-50">
                            <FiCheck />
                          </button>
                          <button disabled={busyId === r.id} onClick={() => requestDecision(r.id, 'REJECTED')} title="Reject" aria-label="Reject"
                            className="p-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg disabled:opacity-50">
                            <FiX />
                          </button>
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 dark:border-slate-700 text-sm text-gray-600 dark:text-slate-300">
          <span>Page {page} of {pages} · {total} total</span>
          <div className="flex gap-2">
            <button aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="p-2 rounded-lg border border-gray-300 dark:border-slate-600 disabled:opacity-40"><FiChevronLeft /></button>
            <button aria-label="Next page" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="p-2 rounded-lg border border-gray-300 dark:border-slate-600 disabled:opacity-40"><FiChevronRight /></button>
          </div>
        </div>
      </div>

      {decision && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => { if (!busyId) setDecision(null); }}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-800" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-gray-900 dark:text-slate-100">{decision.decision === 'APPROVED' ? 'Approve request' : 'Reject request'}</h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">
              {decision.decision === 'APPROVED'
                ? 'A comment is optional. Supplier invoices are re-checked against the PO, GRN and previous invoices on the server.'
                : 'A rejection reason is mandatory. It is stored in the approval history.'}
            </p>
            <textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)}
              aria-label={decision.decision === 'APPROVED' ? 'Approval comment' : 'Rejection reason'}
              placeholder={decision.decision === 'APPROVED' ? 'Comment (optional)' : 'Reason for rejection'}
              className="mt-3 w-full rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100" />
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setDecision(null)} disabled={!!busyId} className="rounded-lg bg-gray-100 px-3 py-2 text-sm font-semibold text-gray-700 dark:bg-slate-700 dark:text-slate-200">Cancel</button>
              <button onClick={confirmDecision} disabled={!!busyId || (decision.decision === 'REJECTED' && !comment.trim())}
                className={`rounded-lg px-3 py-2 text-sm font-semibold text-white disabled:opacity-50 ${decision.decision === 'APPROVED' ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'}`}>
                {busyId ? 'Working…' : decision.decision === 'APPROVED' ? 'Approve' : 'Reject'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
