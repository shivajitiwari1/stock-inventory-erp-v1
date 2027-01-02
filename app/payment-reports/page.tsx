'use client';

import { useCallback, useEffect, useState } from 'react';
import { FiDownload, FiLoader, FiRefreshCw } from 'react-icons/fi';

type ReportType = 'aging' | 'outstanding' | 'upcoming' | 'contractor' | 'gst-summary' | 'labour';
const TABS: { key: ReportType; label: string }[] = [
  { key: 'aging', label: 'Payment Aging' },
  { key: 'outstanding', label: 'Outstanding by Party' },
  { key: 'upcoming', label: 'Upcoming Payments' },
  { key: 'contractor', label: 'Contractor Register' },
  { key: 'gst-summary', label: 'GST Summary' },
  { key: 'labour', label: 'Labour Cost' },
];
const money = (v: unknown) => `₹${(Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

interface GstTotals { documents: number; taxableAmount: string; cgstAmount: string; sgstAmount: string; utgstAmount: string; igstAmount: string; totalTax: string; totalAmount: string }

export default function PaymentReportsPage() {
  const [type, setType] = useState<ReportType>('aging');
  const [asOf, setAsOf] = useState(new Date().toISOString().slice(0, 10));
  const [party, setParty] = useState('');
  const [partyType, setPartyType] = useState('');
  const [projectId, setProjectId] = useState('');
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [gstTotals, setGstTotals] = useState<GstTotals | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ type, asOf });
      if (party) qs.set('party', party);
      if (partyType) qs.set('partyType', partyType);
      if (projectId) qs.set('projectId', projectId);
      const res = await fetch(`/api/payables/reports?${qs.toString()}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && data.error) || `${res.status}`);
      setRows(Array.isArray(data?.rows) ? data.rows : []);
      setGstTotals(type === 'gst-summary' && data?.totals ? data.totals as GstTotals : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load report');
      setRows([]);
      setGstTotals(null);
    } finally {
      setLoading(false);
    }
  }, [type, asOf, party, partyType, projectId]);

  // Deferred so the effect never calls setState synchronously (react-hooks rule).
  useEffect(() => {
    const timer = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(timer);
  }, [load]);
  useEffect(() => {
    fetch('/api/projects/context').then(r => r.ok ? r.json() : {}).then((d: { projects?: { id: string; name: string }[] }) => setProjects(Array.isArray(d?.projects) ? d.projects : [])).catch(() => {});
  }, []);

  const inputCls = 'px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100 text-sm';
  const headers = type === 'aging' ? ['Bucket', 'Bills', 'Outstanding']
    : type === 'outstanding' ? ['Party', 'Type', 'Bills', 'Outstanding', 'Overdue']
    : type === 'contractor' ? ['WO No', 'Contractor', 'Project', 'Status', 'BOQ total', 'Billed gross', 'Net billed', 'Paid', 'Outstanding', 'Unbilled']
    : type === 'gst-summary' ? ['Doc type', 'Doc no', 'Date', 'Party', 'GSTIN', 'Supply', 'Taxable', 'CGST', 'SGST', 'UTGST', 'IGST', 'Total']
    : type === 'labour' ? ['Type', 'Party', 'Project', 'Bills', 'Gross', 'Tax', 'Net', 'Paid', 'Outstanding', 'Last bill']
    : ['Due date', 'Party', 'Bill', 'Project', 'Outstanding', 'Status'];

  const exportHref = () => {
    const qs = new URLSearchParams({ type, asOf });
    if (party) qs.set('party', party);
    if (partyType) qs.set('partyType', partyType);
    if (projectId) qs.set('projectId', projectId);
    return `/api/payables/reports/export?${qs.toString()}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="erp-page-title">Payment Reports</h1>
          <p className="mt-1 text-gray-600 dark:text-slate-400">Payment aging, outstanding balances, GST summary and labour cost from real documents.</p>
        </div>
        <a href={exportHref()} className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 flex items-center gap-2 shrink-0">
          <FiDownload className="w-4 h-4" /> Export Excel
        </a>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map(t => (
          <button key={t.key} onClick={() => setType(t.key)} className={`px-4 py-2 rounded-lg text-sm font-medium ${type === t.key ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-300 border border-gray-200 dark:border-slate-700'}`}>{t.label}</button>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-lg shadow-md p-4 flex flex-col sm:flex-row gap-3">
        <label className="text-xs font-semibold text-gray-500 flex items-center gap-2">As of
          <input type="date" value={asOf} onChange={e => setAsOf(e.target.value)} className={inputCls} />
        </label>
        <input placeholder="Party name contains…" value={party} onChange={e => setParty(e.target.value)} className={`${inputCls} flex-1`} />
        {type === 'outstanding' && (
          <select value={partyType} onChange={e => setPartyType(e.target.value)} aria-label="Party type" className={inputCls}>
            <option value="">All party types</option>
            <option value="SUPPLIER">Suppliers</option>
            <option value="CONTRACTOR">Contractors</option>
          </select>
        )}
        <select aria-label="Project" value={projectId} onChange={e => setProjectId(e.target.value)} className={inputCls}>
          <option value="">All projects</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button onClick={load} className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 flex items-center gap-2">
          <FiRefreshCw className="w-4 h-4" /> Refresh
        </button>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">{error}</div>}

      {gstTotals && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
          {[
            ['Documents', String(gstTotals.documents)],
            ['Taxable', money(gstTotals.taxableAmount)],
            ['CGST', money(gstTotals.cgstAmount)],
            ['SGST', money(gstTotals.sgstAmount)],
            ['UTGST', money(gstTotals.utgstAmount)],
            ['IGST', money(gstTotals.igstAmount)],
            ['Total tax', money(gstTotals.totalTax)],
          ].map(([label, value]) => (
            <div key={label} className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg px-3 py-2">
              <p className="text-[11px] uppercase tracking-wide text-gray-400">{label}</p>
              <p className="text-sm font-semibold text-gray-800 dark:text-slate-200 tabular-nums">{value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl bg-white dark:bg-slate-800 shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-blue-600"><FiLoader className="w-6 h-6 animate-spin" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-slate-700 text-sm">
              <thead className="bg-gray-50 dark:bg-slate-700">
                <tr>{headers.map(h => <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-slate-700">
                {rows.length === 0 && <tr><td colSpan={headers.length} className="px-6 py-10 text-center text-gray-400">Nothing to report for these filters.</td></tr>}
                {rows.map((r, i) => (
                  <tr key={i} className="hover:bg-gray-50 dark:hover:bg-slate-700">
                    {type === 'contractor' ? (<>
                      <td className="px-4 py-3 font-medium text-gray-900 dark:text-slate-100">{String(r.woNo ?? '')}</td>
                      <td className="px-4 py-3">{String(r.contractorName ?? '')}</td>
                      <td className="px-4 py-3 text-gray-500">{String(r.projectName ?? '')}</td>
                      <td className="px-4 py-3">{String(r.status ?? '')}</td>
                      <td className="px-4 py-3 tabular-nums">{money(r.boqTotal)}</td>
                      <td className="px-4 py-3 tabular-nums">{money(r.billedGross)}</td>
                      <td className="px-4 py-3 tabular-nums">{money(r.netBilled)}</td>
                      <td className="px-4 py-3 tabular-nums text-green-700">{money(r.paidAmount)}</td>
                      <td className="px-4 py-3 tabular-nums font-semibold">{money(r.outstanding)}</td>
                      <td className="px-4 py-3 tabular-nums text-gray-500">{money(r.unbilled)}</td>
                    </>) : type === 'aging' ? (<>
                      <td className="px-4 py-3 font-medium">{String(r.bucket)}</td>
                      <td className="px-4 py-3">{String(r.bills)}</td>
                      <td className="px-4 py-3 tabular-nums">{money(r.amount)}</td>
                    </>) : type === 'outstanding' ? (<>
                      <td className="px-4 py-3 font-medium text-gray-900 dark:text-slate-100">{String(r.partyName)}</td>
                      <td className="px-4 py-3 text-gray-500">{String(r.partyType)}</td>
                      <td className="px-4 py-3">{String(r.bills)}</td>
                      <td className="px-4 py-3 tabular-nums font-semibold">{money(r.outstanding)}</td>
                      <td className="px-4 py-3 tabular-nums text-red-600">{money(r.overdue)}</td>
                    </>) : type === 'gst-summary' ? (<>
                      <td className="px-4 py-3 text-gray-500">{String(r.docType ?? '')}</td>
                      <td className="px-4 py-3 font-medium text-gray-900 dark:text-slate-100">{String(r.docNo ?? '')}</td>
                      <td className="px-4 py-3">{String(r.docDate ?? '')}</td>
                      <td className="px-4 py-3">{String(r.partyName ?? '')}</td>
                      <td className="px-4 py-3 text-gray-500">{String(r.gstin ?? '')}</td>
                      <td className="px-4 py-3">{String(r.supplyType ?? '')}</td>
                      <td className="px-4 py-3 tabular-nums">{money(r.taxableAmount)}</td>
                      <td className="px-4 py-3 tabular-nums">{money(r.cgstAmount)}</td>
                      <td className="px-4 py-3 tabular-nums">{money(r.sgstAmount)}</td>
                      <td className="px-4 py-3 tabular-nums">{money(r.utgstAmount)}</td>
                      <td className="px-4 py-3 tabular-nums">{money(r.igstAmount)}</td>
                      <td className="px-4 py-3 tabular-nums font-semibold">{money(r.totalAmount)}</td>
                    </>) : type === 'labour' ? (<>
                      <td className="px-4 py-3">{String(r.partyType ?? '')}</td>
                      <td className="px-4 py-3 font-medium text-gray-900 dark:text-slate-100">{String(r.partyName ?? '')}</td>
                      <td className="px-4 py-3 text-gray-500">{String(r.projectName ?? '')}</td>
                      <td className="px-4 py-3">{String(r.bills ?? '')}</td>
                      <td className="px-4 py-3 tabular-nums">{money(r.grossAmount)}</td>
                      <td className="px-4 py-3 tabular-nums">{money(r.taxAmount)}</td>
                      <td className="px-4 py-3 tabular-nums">{money(r.netAmount)}</td>
                      <td className="px-4 py-3 tabular-nums text-green-700">{money(r.paidAmount)}</td>
                      <td className="px-4 py-3 tabular-nums font-semibold">{money(r.outstandingAmount)}</td>
                      <td className="px-4 py-3 text-gray-500">{String(r.lastBillDate ?? '')}</td>
                    </>) : (<>
                      <td className="px-4 py-3">{String(r.dueDate ?? '')}</td>
                      <td className="px-4 py-3 font-medium text-gray-900 dark:text-slate-100">{String(r.partyName ?? '')}</td>
                      <td className="px-4 py-3 text-gray-500">{String(r.sourceNo ?? '')}</td>
                      <td className="px-4 py-3 text-gray-500">{String(r.projectName ?? '')}</td>
                      <td className="px-4 py-3 tabular-nums">{money(r.outstanding)}</td>
                      <td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${r.paymentStatus === 'OVERDUE' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-700'}`}>{String(r.paymentStatus ?? '')}</span></td>
                    </>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
