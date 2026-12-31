'use client';
import PageLoader, { PageLoadError } from '@/components/PageLoader';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { fetchLookup } from '@/lib/clientLookup';
import { displayDate } from '@/lib/dayFirstDate';
import { eligiblePoWarehouses, quotationPoPayload, type PoProject, type PoWarehouse } from '@/lib/quotationPoDraft';

interface RfqOption { id: string; docNo: string; title: string | null; status: string }
interface RfqItem { id: string; productName: string; unit: string; quantity: string }
interface QuoteRef {
  id: string; docNo: string; supplierName: string | null; status: string;
  totalAmount: string; quotationDate: string | null; validUntil: string | null;
}
interface QuoteItem { id: string; quotationId: string; rfqItemId: string | null; rate: string; amount: string; taxPercent: string | null }
interface ComparisonData { rfq: { docNo: string; title: string | null; projectId: string | null }; items: RfqItem[]; quotations: QuoteRef[]; quotationItems: QuoteItem[] }

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

export default function QuotationComparisonPage() {
  const [rfqs, setRfqs] = useState<RfqOption[]>([]);
  const [rfqId, setRfqId] = useState('');
  const [data, setData] = useState<ComparisonData | null>(null);
  const [error, setError] = useState('');

  const [loading, setLoading] = useState(true);
  const [lookupError, setLookupError] = useState('');
  const [creatingPo, setCreatingPo] = useState<string | null>(null);
  const [poMsg, setPoMsg] = useState('');
  const [projects, setProjects] = useState<PoProject[]>([]);
  const [warehouses, setWarehouses] = useState<PoWarehouse[]>([]);
  const [poLookupError, setPoLookupError] = useState('');
  const [poOptionsLoading, setPoOptionsLoading] = useState(true);
  const [projectId, setProjectId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [poFailed, setPoFailed] = useState(false);
  const selectedRfq = rfqs.find(r => r.id === rfqId);
  const rfqProjectId = data?.rfq.projectId ?? null;
  const selectedProjectId = rfqProjectId || projectId;
  const eligibleWarehouses = eligiblePoWarehouses(selectedProjectId, projects, warehouses);
  const canConvert = !poOptionsLoading && !poLookupError && eligibleWarehouses.some(w => w.id === warehouseId);
  async function createPoFromQuotation(quotationId: string) {
    const payload = quotationPoPayload(quotationId, rfqProjectId, projectId, warehouseId, projects, warehouses);
    if (!payload || creatingPo || !canConvert) return;
    setCreatingPo(quotationId); setPoMsg(''); setPoFailed(false);
    try {
      const r = await fetch('/api/po', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Failed to create PO');
      setPoMsg(`Draft PO ${j.docNo || j.id} created from quotation.`);
    } catch (e: unknown) { setPoFailed(true); setPoMsg(e instanceof Error ? e.message : 'Failed to create PO'); }
    finally { setCreatingPo(null); }
  }

  useEffect(() => {
    fetch('/api/rfqs?pageSize=100')
      .then(async (r) => {
        if (!r.ok) throw new Error('Unable to load records. Please try again.');
        return r.json();
      })
      .then((d) => setRfqs(d.rows ?? []))
      .catch(() => setLookupError('Unable to load records. Please refresh the page.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch('/api/projects/context', { cache: 'no-store', signal: controller.signal }).then(async r => {
        if (!r.ok) throw new Error('Unable to load projects');
        const result = await r.json();
        if (!Array.isArray(result.projects)) throw new Error('Invalid projects response');
        return result.projects as PoProject[];
      }),
      fetchLookup<PoWarehouse>('/api/warehouses', controller.signal),
    ]).then(([p, w]) => {
      if (!controller.signal.aborted) { setProjects(p); setWarehouses(w); }
    }).catch(() => {
      if (!controller.signal.aborted) setPoLookupError('Unable to load PO project and warehouse options. Refresh the page to retry.');
    }).finally(() => { if (!controller.signal.aborted) setPoOptionsLoading(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!rfqId) return;
    let cancelled = false;
    fetch(`/api/rfqs/${rfqId}/comparison`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? String(r.status));
        return json;
      })
      .then((json) => { if (!cancelled) setData(json); })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load comparison'); });
    return () => { cancelled = true; };
  }, [rfqId]);

  /** Lowest quoted rate for a line, across suppliers (only comparable when unit matches). */
  const lowestRate = (rfqItemId: string): number | null => {
    if (!data) return null;
    const rates = data.quotationItems
      .filter((qi) => qi.rfqItemId === rfqItemId && Number(qi.rate) > 0)
      .map((qi) => Number(qi.rate));
    return rates.length ? Math.min(...rates) : null;
  };

  /** Pre-tax (taxable) total for one quotation: sum of its line amounts. */
  const preTaxTotal = (q: QuoteRef): number =>
    (data?.quotationItems ?? []).filter((x) => x.quotationId === q.id).reduce((s, x) => s + (Number(x.amount) || 0), 0);

  if (loading) return <PageLoader />;
  if (lookupError) return <PageLoadError message={lookupError} />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="erp-page-title">Quotation Comparison</h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">Compare supplier offers line by line for an RFQ</p>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
        <label htmlFor="comparison-rfq" className="mb-1 block text-sm font-medium text-gray-700 dark:text-slate-300">RFQ</label>
        <select id="comparison-rfq" aria-describedby={selectedRfq ? 'comparison-rfq-details' : undefined} disabled={creatingPo !== null} value={rfqId} onChange={(e) => { setRfqId(e.target.value); setData(null); setError(''); setProjectId(''); setWarehouseId(''); setPoMsg(''); }} className={`${input} w-full min-w-0`}>
          <option value="">Select an RFQ…</option>
          {rfqs.map((r) => <option key={r.id} value={r.id}>{r.docNo} {r.title ? `- ${r.title}` : ''} ({r.status})</option>)}
        </select>
        {selectedRfq && <p id="comparison-rfq-details" className="mt-2 min-w-0 break-words text-sm text-gray-700 dark:text-slate-300">
          <span className="font-semibold">{selectedRfq.docNo}</span>{selectedRfq.title ? ` — ${selectedRfq.title}` : ''} ({selectedRfq.status})
        </p>}
      </div>

      {!rfqs || rfqs.length === 0 ? (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-5">
          <p className="text-sm text-gray-500 dark:text-slate-400">No submitted RFQs available. Create and submit an RFQ to compare supplier quotations.</p>
          <p className="mt-2"><Link href="/rfq" className="text-sm font-semibold text-blue-600 hover:underline">Go to RFQ module</Link></p>
        </div>
      ) : null}

      {error && <p className="text-sm text-red-600">{error}</p>}

      {data && (
        data.quotations.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-slate-400">No quotations recorded for {data.rfq.docNo} yet.</p>
        ) : (
          <div className="space-y-4">
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-200 dark:border-slate-700">
                <h2 className="font-semibold text-gray-800 dark:text-slate-200">Line comparison · {data.rfq.docNo}</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5">Product</th>
                      <th className="px-4 py-2.5 text-center">RFQ Qty</th>
                      {data.quotations.map((q) => (
                        <th key={q.id} scope="col" className="px-4 py-2.5 text-center">
                          <span className="block whitespace-nowrap text-gray-800 dark:text-slate-200">{q.docNo}</span>
                          {q.supplierName && <span className="block break-words normal-case">{q.supplierName}</span>}
                          <span className="mt-1 block text-[10px]">{q.status}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                    {data.items.map((item) => {
                      const best = lowestRate(item.id);
                      return (
                        <tr key={item.id}>
                          <td className="px-4 py-2.5 text-gray-700 dark:text-slate-300">{item.productName} <span className="text-gray-400">({item.unit})</span></td>
                          <td className="px-4 py-2.5 text-center text-gray-600 dark:text-slate-300">{Number(item.quantity)}</td>
                          {data.quotations.map((q) => {
                            const qi = data.quotationItems.find((x) => x.quotationId === q.id && x.rfqItemId === item.id);
                            const rate = qi ? Number(qi.rate) : null;
                            const isBest = rate !== null && best !== null && rate === best;
                            return (
                              <td key={q.id} className={`px-4 py-2.5 text-center ${isBest ? 'font-bold text-green-600' : 'text-gray-700 dark:text-slate-300'}`}>
                                {rate === null ? <span className="text-gray-400">No quote</span> : (
                                  <span>
                                    ₹{rate.toLocaleString('en-IN')}
                                    {isBest && <span className="ml-1 text-[10px] uppercase bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300 rounded px-1 py-0.5">best</span>}
                                  </span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-200 dark:border-slate-700">
                <h2 className="font-semibold text-gray-800 dark:text-slate-200">Quotation summary</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="flex min-w-0 flex-col gap-1 text-sm text-gray-700 dark:text-slate-300">
                    PO project
                    <select className={`${input} w-full min-w-0`} value={selectedProjectId} disabled={!!rfqProjectId || poOptionsLoading || creatingPo !== null} onChange={e => { setProjectId(e.target.value); setWarehouseId(''); setPoMsg(''); }}>
                      <option value="">Select project</option>
                      {rfqProjectId && !projects.some(p => p.id === rfqProjectId && p.status === 'ACTIVE') && <option value={rfqProjectId}>Source RFQ project unavailable</option>}
                      {projects.filter(p => p.status === 'ACTIVE').map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </label>
                  <label className="flex min-w-0 flex-col gap-1 text-sm text-gray-700 dark:text-slate-300">
                    PO warehouse
                    <select className={`${input} w-full min-w-0`} value={warehouseId} disabled={!selectedProjectId || poOptionsLoading || creatingPo !== null} onChange={e => { setWarehouseId(e.target.value); setPoMsg(''); }}>
                      <option value="">Select warehouse</option>
                      {eligibleWarehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                    </select>
                  </label>
                </div>
                {poOptionsLoading && <p role="status" className="mt-2 text-sm text-gray-600 dark:text-slate-300">Loading PO options…</p>}
                {poLookupError && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{poLookupError}</p>}
                {!poOptionsLoading && !poLookupError && selectedProjectId && eligibleWarehouses.length === 0 && <p role="status" className="mt-2 text-sm text-gray-600 dark:text-slate-300">No active warehouse is available for this project.</p>}
              </div>
              <div className="overflow-x-auto"><table className="w-full text-sm">
                <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Quote No</th><th className="px-4 py-2.5">Supplier</th>
                    <th className="px-4 py-2.5">Date</th><th className="px-4 py-2.5">Valid until</th>
                    <th className="px-4 py-2.5 text-center">Pre-tax total</th><th className="px-4 py-2.5 text-center">Total (incl. GST)</th><th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                  {data.quotations.map((q, idx) => (
                    <tr key={q.id}>
                      <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-slate-200">
                        {q.docNo} {idx === 0 && <span className="ml-1 text-[10px] uppercase bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300 rounded px-1 py-0.5">lowest</span>}
                      </td>
                      <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{q.supplierName ?? '—'}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-gray-500 dark:text-slate-400">{displayDate(q.quotationDate ?? '') || '—'}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-gray-500 dark:text-slate-400">{displayDate(q.validUntil ?? '') || '—'}</td>
                      <td className="px-4 py-2.5 text-center text-gray-600 dark:text-slate-300">₹{preTaxTotal(q).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-2.5 text-center font-semibold text-gray-800 dark:text-slate-200">₹{Number(q.totalAmount).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{q.status}</td>
                      <td className="px-4 py-2.5">
                        <button disabled={!canConvert || creatingPo !== null || !['SELECTED','SUBMITTED','APPROVED'].includes(q.status)} onClick={() => createPoFromQuotation(q.id)} className="text-xs px-2 py-1 rounded bg-blue-600 text-white disabled:opacity-40">{creatingPo===q.id?'Creating...':'Create Draft PO'}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
              {poMsg && <p role={poFailed ? 'alert' : 'status'} className={`px-4 py-2 text-sm ${poFailed ? 'text-red-700 dark:text-red-300' : 'text-blue-700 dark:text-blue-300'}`}>{poMsg}</p>}
              <p className="px-4 py-2 text-[11px] text-gray-400">Comparison is informational only - stock is not created here. Use &quot;Create Draft PO&quot; to convert the selected quotation into a draft PO (remaining quantities enforced server-side).</p>
            </div>
          </div>
        )
      )}
    </div>
  );
}
