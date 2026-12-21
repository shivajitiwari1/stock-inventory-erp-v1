'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiPlus, FiX, FiFileText } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface QuoteRow {
  id: string; docNo: string; supplierName: string | null; rfqId: string | null; rfqDocNo: string | null;
  status: string; totalAmount: string; quotationDate: string | null; itemCount: number;
}
interface QuoteItem { id: string; productName: string; unit: string; quantity: string; rate: string; amount: string; taxPercent: string | null }
interface QuoteDetail extends QuoteRow { items: QuoteItem[] }
interface RfqOption { id: string; docNo: string; title: string | null; status: string }
interface RfqItem { id: string; productId: string; productName: string; unit: string; quantity: string }
interface SupplierOption { id: string; name: string }

interface DraftLine { rfqItemId: string | null; productId: string; productName: string; unit: string; quantity: string; rate: string; taxPercent: string }

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300',
  SUBMITTED: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  SELECTED: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  REJECTED: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
};

export default function QuotationsPage() {
  const { canDo } = useAuth();
  const [rows, setRows] = useState<QuoteRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);
  const [message, setMessage] = useState('');
  const [detail, setDetail] = useState<QuoteDetail | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [rfqs, setRfqs] = useState<RfqOption[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [form, setForm] = useState({ rfqId: '', supplierId: '', quotationDate: '', validUntil: '', terms: '' });
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [saving, setSaving] = useState(false);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setPageLoadError(false);
    try {
      const sp = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (status) sp.set('status', status);
      const res = await fetch(`/api/quotations?${sp}`);
      if (!res.ok) throw new Error('Unable to load page data');
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotal(data.total ?? 0);
    } catch { setPageLoadError(true); } finally { setLoading(false); }
  }, [page, status]);

  useEffect(() => { fetchRows(); }, [fetchRows]);

  const openCreate = async () => {
    setShowCreate(true);
    if (!rfqs.length) {
      const data = await (await fetch('/api/rfqs?pageSize=100')).json();
      setRfqs((data.rows ?? []).filter((r: RfqOption) => ['APPROVED', 'SUBMITTED', 'CLOSED'].includes(r.status)));
    }
    if (!suppliers.length) {
      const data = await fetch('/api/suppliers').then((r) => r.json()).catch(() => []);
      setSuppliers(Array.isArray(data) ? data : data.rows ?? []);
    }
  };

  const selectRfq = async (rfqId: string) => {
    setForm({ ...form, rfqId });
    setLines([]);
    if (!rfqId) return;
    const res = await fetch(`/api/rfqs/${rfqId}`);
    if (!res.ok) return;
    const rfq: { items: RfqItem[] } = await res.json();
    setLines(rfq.items.map((i) => ({
      rfqItemId: i.id, productId: i.productId, productName: i.productName, unit: i.unit,
      quantity: String(Number(i.quantity)), rate: '', taxPercent: '',
    })));
  };

  const openDetail = async (id: string) => {
    const res = await fetch(`/api/quotations/${id}`);
    if (res.ok) setDetail(await res.json());
  };

  const act = async (id: string, action: string) => {
    setMessage('');
    const res = await fetch(`/api/quotations/${id}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }),
    });
    const data = await res.json();
    setMessage(res.ok ? `Quotation ${action}: ${data.status}` : (data.error ?? 'Action failed'));
    fetchRows();
    if (detail?.id === id) openDetail(id);
  };

  const create = async () => {
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch('/api/quotations', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rfqId: form.rfqId || undefined,
          supplierId: form.supplierId || undefined,
          quotationDate: form.quotationDate || undefined,
          validUntil: form.validUntil || undefined,
          terms: form.terms || undefined,
          items: lines.filter((l) => l.productId && Number(l.quantity) > 0 && l.rate !== '')
            .map((l) => ({
              rfqItemId: l.rfqItemId ?? undefined, productId: l.productId,
              quantity: Number(l.quantity), rate: Number(l.rate),
              taxPercent: l.taxPercent === '' ? undefined : Number(l.taxPercent),
            })),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setMessage(data.error ?? 'Create failed'); return; }
      setMessage(`Created ${data.docNo} (₹${Number(data.totalAmount).toLocaleString('en-IN')})`);
      setShowCreate(false);
      setLines([]);
      setForm({ rfqId: '', supplierId: '', quotationDate: '', validUntil: '', terms: '' });
      fetchRows();
      openDetail(data.id);
    } finally { setSaving(false); }
  };

  // Draft totals mirror the API exactly: per-line taxable amount (qty x rate),
  // per-line total including GST, then grand total and derived GST amount.
  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const draft = lines.reduce((acc, l) => {
    const amount = round2((Number(l.quantity) || 0) * (Number(l.rate) || 0));
    const lineTotal = round2(amount * (1 + (Number(l.taxPercent) || 0) / 100));
    return { subtotal: round2(acc.subtotal + amount), grand: round2(acc.grand + lineTotal) };
  }, { subtotal: 0, grand: 0 });
  const totalDraft = draft.grand;
  const gstDraft = round2(draft.grand - draft.subtotal);
  const pages = Math.max(1, Math.ceil(total / 20));

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 dark:text-slate-100">Supplier Quotations</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Record supplier offers and select the winning quote</p>
        </div>
        {canDo('rfq', 'add') && (
          <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg">
            <FiPlus /> New Quotation
          </button>
        )}
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Filter by status" className={input}>
          <option value="">All statuses</option>
          {['DRAFT', 'SUBMITTED', 'SELECTED', 'REJECTED'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Quote No</th>
                <th className="px-4 py-2.5">Supplier</th>
                <th className="px-4 py-2.5">RFQ</th>
                <th className="px-4 py-2.5 text-right">Items</th>
                <th className="px-4 py-2.5 text-right">Total</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">No quotations yet</td></tr>
                : rows.map((r) => (
                  <tr key={r.id} onClick={() => openDetail(r.id)} className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-slate-700/50">
                    <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">{r.docNo}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.supplierName ?? '—'}</td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{r.rfqDocNo ?? '—'}</td>
                    <td className="px-4 py-2.5 text-right text-gray-600 dark:text-slate-300">{r.itemCount}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-gray-800 dark:text-slate-200">₹{Number(r.totalAmount).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[r.status] ?? ''}`}>{r.status}</span></td>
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
              <h2 className="font-bold text-gray-800 dark:text-slate-100">New Supplier Quotation</h2>
              <button onClick={() => setShowCreate(false)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-3">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <select value={form.rfqId} onChange={(e) => selectRfq(e.target.value)} aria-label="Select RFQ" className={input}>
                  <option value="">RFQ (optional)…</option>
                  {rfqs.map((r) => <option key={r.id} value={r.id}>{r.docNo}</option>)}
                </select>
                <select value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })} aria-label="Select supplier" className={input}>
                  <option value="">Supplier…</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <input type="date" value={form.quotationDate} onChange={(e) => setForm({ ...form, quotationDate: e.target.value })} className={input} />
                <input type="date" value={form.validUntil} onChange={(e) => setForm({ ...form, validUntil: e.target.value })} className={input} />
              </div>

              {lines.length === 0 ? (
                <p className="text-sm text-gray-400 py-6 text-center">Select an RFQ to load its material lines.</p>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-[1fr_70px_80px_80px_90px] gap-2 text-[11px] uppercase tracking-wide text-gray-400 px-1">
                    <span>Product</span><span>Qty</span><span>Rate</span><span>Tax %</span><span className="text-right">Amount</span>
                  </div>
                  {lines.map((l, idx) => (
                    <div key={idx} className="grid grid-cols-[1fr_70px_80px_80px_90px] gap-2 items-center">
                      <span className="text-sm text-gray-700 dark:text-slate-300 truncate">{l.productName} <span className="text-gray-400">({l.unit})</span></span>
                      <input type="number" min="0" step="any" value={l.quantity} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, quantity: e.target.value } : x))} className={input} />
                      <input type="number" min="0" step="any" value={l.rate} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, rate: e.target.value } : x))} className={input} />
                      <input type="number" min="0" step="any" value={l.taxPercent} onChange={(e) => setLines(lines.map((x, i) => i === idx ? { ...x, taxPercent: e.target.value } : x))} className={input} />
                      <span className="text-sm text-right text-gray-700 dark:text-slate-300">{((Number(l.quantity) || 0) * (Number(l.rate) || 0)).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                    </div>
                  ))}
                  <div className="flex justify-end pt-1">
                    <dl className="grid grid-cols-[auto_auto] gap-x-8 gap-y-0.5 text-sm text-right tabular-nums">
                      <dt className="text-gray-500 dark:text-slate-400">Subtotal</dt>
                      <dd className="text-gray-700 dark:text-slate-300">₹{draft.subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd>
                      <dt className="text-gray-500 dark:text-slate-400">GST</dt>
                      <dd className="text-gray-700 dark:text-slate-300">₹{gstDraft.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd>
                      <dt className="font-semibold text-gray-800 dark:text-slate-200">Grand total</dt>
                      <dd className="font-semibold text-gray-800 dark:text-slate-200">₹{totalDraft.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd>
                    </dl>
                  </div>
                </div>
              )}
            </div>
            <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700 flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">Cancel</button>
              <button onClick={create} disabled={saving || !lines.length} className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50">{saving ? 'Saving…' : 'Create Draft'}</button>
            </div>
          </div>
        </div>
      )}

      {detail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setDetail(null)}>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h2 className="font-bold text-gray-800 dark:text-slate-100 flex items-center gap-2"><FiFileText /> {detail.docNo}</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400">{detail.supplierName ?? 'No supplier'}{detail.rfqDocNo ? ` · RFQ ${detail.rfqDocNo}` : ''}</p>
              </div>
              <button onClick={() => setDetail(null)} className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX /></button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[detail.status] ?? ''}`}>{detail.status}</span>
                {detail.status === 'DRAFT' && canDo('rfq', 'edit') && (
                  <button onClick={() => act(detail.id, 'submit')} className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg">Submit</button>
                )}
                {detail.status === 'SUBMITTED' && canDo('rfq', 'approve') && (
                  <>
                    <button onClick={() => act(detail.id, 'select')} className="px-3 py-1.5 text-xs font-semibold bg-green-600 text-white rounded-lg">Select as winner</button>
                    <button onClick={() => act(detail.id, 'reject')} className="px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg">Reject</button>
                  </>
                )}
              </div>
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-gray-500 dark:text-slate-400">
                  <tr><th className="py-1.5">Product</th><th className="py-1.5 text-right">Qty</th><th className="py-1.5 text-right">Rate</th><th className="py-1.5 text-right">Amount</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                  {detail.items.map((i) => (
                    <tr key={i.id}>
                      <td className="py-1.5 text-gray-700 dark:text-slate-300">{i.productName} <span className="text-gray-400">({i.unit})</span></td>
                      <td className="py-1.5 text-right">{Number(i.quantity)}</td>
                      <td className="py-1.5 text-right">{Number(i.rate).toFixed(2)}</td>
                      <td className="py-1.5 text-right">{Number(i.amount).toFixed(2)}</td>
                    </tr>
                  ))}
                  <tr className="font-bold">
                    <td colSpan={3} className="py-1.5 text-right">Total</td>
                    <td className="py-1.5 text-right">{Number(detail.totalAmount).toFixed(2)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
