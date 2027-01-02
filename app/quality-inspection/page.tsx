'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiPlus, FiX } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface QiRow {
  id: string; docNo: string; grnDocNo: string | null; mrnNo: string | null; status: string;
  itemCount: number; inspectorName: string | null; createdAt: string;
}
interface GrnOption { id: string; docNo: string; mrnNo: string | null; supplierName: string | null; status: string }
interface GrnLine { id: string; productName: string; unit: string; receivedQty: string; acceptedQty: string; rejectedQty: string; damagedQty: string }
interface GrnDetail extends GrnOption { items: GrnLine[] }
interface DraftLine extends GrnLine { sampleQty: string; qaAccepted: string; qaRejected: string; qaDamaged: string; result: string }
interface QiItem { id: string; productName: string | null; unit: string | null; sampleQty: string | null; acceptedQty: string; rejectedQty: string; damagedQty: string; result: string | null; receivedQty: string | null; grnAcceptedQty: string | null }
interface QiDetail extends QiRow { items: QiItem[]; remarks: string | null }

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
  SUBMITTED: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  APPROVED: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  REJECTED: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  CANCELLED: 'bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-400',
};

export default function QualityInspectionPage() {
  const { canDo } = useAuth();
  const [rows, setRows] = useState<QiRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [message, setMessage] = useState('');
  const [detail, setDetail] = useState<QiDetail | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [grns, setGrns] = useState<GrnOption[]>([]);
  const [grnId, setGrnId] = useState('');
  const [grn, setGrn] = useState<GrnDetail | null>(null);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (status) sp.set('status', status);
      const res = await fetch(`/api/quality-inspections?${sp}`);
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
    } catch { setPageLoadError(true); } finally { setLoading(false); }
  }, [page, status]);

  useEffect(() => { fetchRows(); }, [fetchRows]);

  const openCreate = async () => {
    setShowCreate(true);
    if (!grns.length) {
      const data = await (await fetch('/api/grn?status=POSTED&pageSize=100')).json();
      setGrns(data.rows ?? []);
    }
  };

  const pickGrn = async (id: string) => {
    setGrnId(id);
    setGrn(null);
    setLines([]);
    if (!id) return;
    const res = await fetch(`/api/grn/${id}`);
    if (!res.ok) return;
    const data: GrnDetail = await res.json();
    setGrn(data);
    setLines(data.items.map((i) => ({
      ...i, sampleQty: '',
      qaAccepted: String(Number(i.acceptedQty)), qaRejected: String(Number(i.rejectedQty)), qaDamaged: String(Number(i.damagedQty)),
      result: 'PASS',
    })));
  };

  const openDetail = async (id: string) => {
    const res = await fetch(`/api/quality-inspections/${id}`);
    if (res.ok) setDetail(await res.json());
  };

  const act = async (id: string, action: string) => {
    setMessage('');
    const res = await fetch(`/api/quality-inspections/${id}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }),
    });
    const data = await res.json();
    setMessage(res.ok ? `${action}: ${data.status}` : (data.error ?? 'Action failed'));
    fetchRows();
    if (detail?.id === id) openDetail(id);
  };

  const create = async () => {
    if (!grn) return;
    setSaving(true); setMessage('');
    try {
      const res = await fetch('/api/quality-inspections', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grnId: grn.id, remarks,
          items: lines.map((l) => ({
            grnItemId: l.id,
            sampleQty: l.sampleQty === '' ? undefined : Number(l.sampleQty),
            acceptedQty: Number(l.qaAccepted) || 0,
            rejectedQty: Number(l.qaRejected) || 0,
            damagedQty: Number(l.qaDamaged) || 0,
            result: l.result,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setMessage(data.error ?? 'Create failed'); return; }
      setMessage(`Created ${data.docNo} (${data.lines} lines) - stock is unchanged by inspection`);
      setShowCreate(false);
      setGrnId(''); setGrn(null); setLines([]); setRemarks('');
      fetchRows();
      openDetail(data.id);
    } finally { setSaving(false); }
  };

  const pages = Math.max(1, Math.ceil(total / 20));

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="erp-page-title">Quality Inspection</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Record inspection partitions against a posted GRN - never posts stock again</p>
        </div>
        {canDo('grn', 'add') && (
          <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
            <FiPlus /> New Inspection
          </button>
        )}
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
        <select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={input}>
          <option value="">All statuses</option>
          {['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'CANCELLED'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Inspection No</th>
                <th className="px-4 py-2.5">GRN / MRN</th>
                <th className="px-4 py-2.5 text-center">Lines</th>
                <th className="px-4 py-2.5">Inspector</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">No inspections yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id} onClick={() => openDetail(r.id)} className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-700/50">
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.docNo}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.mrnNo ?? r.grnDocNo ?? '—'}</td>
                    <td className="px-4 py-2.5 text-center">{r.itemCount}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.inspectorName ?? '—'}</td>
                    <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[r.status] ?? ''}`}>{r.status}</span></td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{new Date(r.createdAt).toLocaleDateString('en-IN')}</td>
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

      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowCreate(false)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <h2 className="font-bold text-gray-800 dark:text-slate-100">New Quality Inspection</h2>
              <button aria-label="Close" onClick={() => setShowCreate(false)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <select aria-label="GRN" value={grnId} onChange={(e) => pickGrn(e.target.value)} className={input}>
                  <option value="">Select posted GRN…</option>
                  {grns.map((g) => <option key={g.id} value={g.id}>{g.mrnNo ?? g.docNo} · {g.supplierName ?? 'No supplier'}</option>)}
                </select>
                <input placeholder="Remarks" value={remarks} onChange={(e) => setRemarks(e.target.value)} className={input} />
              </div>

              {grn && (
                <div className="space-y-2">
                  <div className="grid grid-cols-[1fr_70px_70px_70px_70px_70px_80px] gap-2 text-[11px] uppercase tracking-wide text-gray-400 px-1">
                    <span>Product</span><span>Received</span><span>GRN acc</span><span>Sample</span><span>Accepted</span><span>Rejected</span><span>Damaged</span>
                  </div>
                  {lines.map((l, idx) => (
                    <div key={l.id} className="grid grid-cols-[1fr_70px_70px_70px_70px_70px_80px] gap-2 items-center">
                      <span className="text-sm text-gray-700 dark:text-slate-300 truncate">{l.productName} <span className="text-gray-400">({l.unit})</span></span>
                      <span className="text-sm text-right text-gray-500">{Number(l.receivedQty)}</span>
                      <span className="text-sm text-right text-gray-500">{Number(l.acceptedQty)}</span>
                      <input type="number" min="0" step="any" value={l.sampleQty}
                        onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, sampleQty: e.target.value } : x))} className={input} />
                      <input type="number" min="0" step="any" value={l.qaAccepted}
                        onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, qaAccepted: e.target.value } : x))} className={input} />
                      <input type="number" min="0" step="any" value={l.qaRejected}
                        onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, qaRejected: e.target.value } : x))} className={input} />
                      <input type="number" min="0" step="any" value={l.qaDamaged}
                        onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, qaDamaged: e.target.value } : x))} className={input} />
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-gray-400">accepted + rejected + damaged can never exceed the received quantity. Inspection records do not change stock.</p>
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Cancel</button>
              <button onClick={create} disabled={saving || !grn} className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50">{saving ? 'Saving…' : 'Create Inspection'}</button>
            </div>
          </div>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h2 className="font-bold text-gray-800 dark:text-slate-100">{detail.docNo}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">GRN {detail.mrnNo ?? detail.grnDocNo ?? '—'}</p>
              </div>
              <button aria-label="Close" onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[detail.status] ?? ''}`}>{detail.status}</span>
                {detail.status === 'DRAFT' && canDo('grn', 'edit') && (
                  <button onClick={() => act(detail.id, 'submit')} className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg">Submit</button>
                )}
                {detail.status === 'SUBMITTED' && canDo('grn', 'approve') && (
                  <>
                    <button onClick={() => act(detail.id, 'approve')} className="px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg">Approve</button>
                    <button onClick={() => act(detail.id, 'reject')} className="px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg">Reject</button>
                  </>
                )}
              </div>
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-gray-500 dark:text-slate-400">
                  <tr>
                    <th className="py-1.5">Product</th><th className="py-1.5 text-center">GRN acc</th>
                    <th className="py-1.5 text-center">QA accepted</th><th className="py-1.5 text-center">Rejected</th>
                    <th className="py-1.5 text-center">Damaged</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                  {detail.items.map((i) => (
                    <tr key={i.id}>
                      <td className="py-1.5 text-gray-700 dark:text-slate-300">{i.productName ?? '—'} <span className="text-gray-400">({i.unit ?? '—'})</span></td>
                      <td className="py-1.5 text-center">{i.grnAcceptedQty == null ? '—' : Number(i.grnAcceptedQty)}</td>
                      <td className="py-1.5 text-center text-green-600">{Number(i.acceptedQty)}</td>
                      <td className="py-1.5 text-center text-red-500">{Number(i.rejectedQty)}</td>
                      <td className="py-1.5 text-center text-yellow-600">{Number(i.damagedQty)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {detail.remarks && <p className="text-xs text-gray-500">Remarks: {detail.remarks}</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
