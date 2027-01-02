'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiPlus, FiX } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface Credit { total: string; cgst: string; sgst: string; utgst: string; igst: string; refundDue: string }
interface ReturnRow {
  id: string; docNo: string; supplierName: string | null; reason: string;
  itemCount: number; createdByName: string | null; createdAt: string;
  credit: Credit | null;
}
interface GrnOption { id: string; docNo: string; mrnNo: string | null; supplierName: string | null; status: string; warehouseId: string }
interface GrnLine { id: string; productId: string; productName: string; unit: string; acceptedQty: string; returnedQty?: string; rate: string }
interface GrnDetail extends GrnOption { items: GrnLine[] }
interface DraftLine extends GrnLine { returnQty: string }

const rupees = (value: string | number) => '₹' + Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const gstOf = (c: Credit) => Number(c.cgst) + Number(c.sgst) + Number(c.utgst) + Number(c.igst);

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

export default function PurchaseReturnPage() {
  const { canDo } = useAuth();
  const [rows, setRows] = useState<ReturnRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [message, setMessage] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [grns, setGrns] = useState<GrnOption[]>([]);
  const [grnId, setGrnId] = useState('');
  const [grn, setGrn] = useState<GrnDetail | null>(null);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const res = await fetch(`/api/purchase-returns?page=${page}&pageSize=20`);
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
    } catch { setPageLoadError(true); } finally { setLoading(false); }
  }, [page]);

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
    setLines([]);
    setGrn(null);
    if (!id) return;
    const res = await fetch(`/api/grn/${id}`);
    if (!res.ok) return;
    const data: GrnDetail = await res.json();
    setGrn(data);
    setLines(data.items.map((i) => ({ ...i, returnQty: '' })));
  };

  const create = async () => {
    if (!grn) return;
    setSaving(true); setMessage('');
    try {
      const res = await fetch('/api/purchase-returns', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grnId: grn.id, poId: grn.supplierName ? undefined : undefined, reason,
          items: lines.filter((l) => Number(l.returnQty) > 0).map((l) => ({
            grnItemId: l.id, productId: l.productId, warehouseId: grn.warehouseId,
            quantity: Number(l.returnQty), rate: Number(l.rate) || undefined,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setMessage(data.error ?? 'Return failed'); return; }
      const credit: Credit | null = data.credit;
      setMessage(`Posted ${data.docNo} (${data.lines} lines). ` + (!credit ? 'No approved invoice covers these units, so nothing was credited.'
        : `Supplier payable reduced by ${rupees(credit.total)} including GST ${rupees(gstOf(credit))}.` + (Number(credit.refundDue) > 0 ? ` ${rupees(credit.refundDue)} was already paid; recover it from the supplier.` : '')));
      setShowCreate(false);
      setGrnId(''); setGrn(null); setLines([]); setReason('');
      fetchRows();
    } finally { setSaving(false); }
  };

  const pages = Math.max(1, Math.ceil(total / 20));

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="erp-page-title">Purchase Return</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Send rejected / excess material back to the supplier with stock deduction</p>
        </div>
        {canDo('po', 'approve') && (
          <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
            <FiPlus /> New Purchase Return
          </button>
        )}
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Return No</th>
                <th className="px-4 py-2.5">Supplier</th>
                <th className="px-4 py-2.5">Reason</th>
                <th className="px-4 py-2.5 text-center">Lines</th>
                <th className="px-4 py-2.5 text-right">Supplier credit</th>
                <th className="px-4 py-2.5">By</th>
                <th className="px-4 py-2.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">No purchase returns yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.docNo}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.supplierName ?? '—'}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.reason}</td>
                    <td className="px-4 py-2.5 text-center">{r.itemCount}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{r.credit ? <>{rupees(r.credit.total)}<div className="text-xs text-gray-500 dark:text-slate-400">GST {rupees(gstOf(r.credit))}</div>{Number(r.credit.refundDue) > 0 && <div className="text-xs text-amber-700 dark:text-amber-400">Refund due {rupees(r.credit.refundDue)}</div>}</> : '—'}</td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{r.createdByName ?? '—'}</td>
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
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <h2 className="font-bold text-gray-800 dark:text-slate-100">New Purchase Return</h2>
              <button aria-label="Close" onClick={() => setShowCreate(false)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <select aria-label="GRN" value={grnId} onChange={(e) => pickGrn(e.target.value)} className={input}>
                  <option value="">Select posted GRN…</option>
                  {grns.map((g) => <option key={g.id} value={g.id}>{g.mrnNo ?? g.docNo} · {g.supplierName ?? 'No supplier'}</option>)}
                </select>
                <input placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} className={input} />
              </div>

              {grn && (
                <div className="space-y-2">
                  <div className="grid grid-cols-[1fr_80px_80px_80px_90px] gap-2 text-[11px] uppercase tracking-wide text-gray-400 px-1">
                    <span>Product</span><span>Accepted</span><span>Returned</span><span>Eligible</span><span>Return qty</span>
                  </div>
                  {lines.map((l, idx) => {
                    const eligible = Math.max(0, Number(l.acceptedQty) - Number(l.returnedQty ?? 0));
                    return (
                      <div key={l.id} className="grid grid-cols-[1fr_80px_80px_80px_90px] gap-2 items-center">
                        <span className="text-sm text-gray-700 dark:text-slate-300 truncate">{l.productName} <span className="text-gray-400">({l.unit})</span></span>
                        <span className="text-sm text-right text-gray-500">{Number(l.acceptedQty)}</span>
                        <span className="text-sm text-right text-gray-500">{Number(l.returnedQty ?? 0)}</span>
                        <span className="text-sm text-right text-gray-500">{eligible}</span>
                        <input type="number" min="0" max={eligible} step="any" value={l.returnQty}
                          onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, returnQty: e.target.value } : x))}
                          className={input} disabled={eligible <= 0} />
                      </div>
                    );
                  })}
                </div>
              )}
              <p className="text-[11px] text-gray-400">Return quantity can never exceed the accepted quantity minus what was already returned. Stock is deducted from AVAILABLE atomically. Units already on an approved invoice are credited against that bill, with GST.</p>
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Cancel</button>
              <button onClick={create} disabled={saving || !grn || !reason.trim()} className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50">{saving ? 'Posting…' : 'Post Return'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
