'use client';
import PageLoader, { PageLoadError, useInitialPageLoading } from '@/components/PageLoader';

import { useEffect, useState } from 'react';

interface ConsumptionRow {
  contractorId: string; contractorName: string; productId: string; productName: string;
  unit: string | null; issuedQty: string; returnedQty: string; consumedQty: string; issueCount: number;
}
interface Totals { issuedQty: number; returnedQty: number; consumedQty: number }

export default function ConsumptionPage() {
  const [rows, setRows] = useState<ConsumptionRow[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [pageLoadError, setPageLoadError] = useState(false);

  useEffect(() => {
    fetch('/api/consumption')
      .then((r) => { if (!r.ok) throw new Error('Unable to load consumption'); return r.json(); })
      .then((d) => { setRows(d.rows ?? []); setTotals(d.totals ?? null); })
      .catch(() => setPageLoadError(true))
      .finally(() => setLoading(false));
  }, []);

  if (initialLoading) return <PageLoader />;
  if (pageLoadError) return <PageLoadError />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-800 dark:text-slate-100">Material Consumption</h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          Consumed = issued − returned, per contractor and material. Derived from Material Issue Slips (read-only).
        </p>
      </div>

      {totals && (
        <div className="grid sm:grid-cols-3 gap-3">
          {[
            ['Issued', totals.issuedQty],
            ['Returned', totals.returnedQty],
            ['Consumed', totals.consumedQty],
          ].map(([label, value]) => (
            <div key={String(label)} className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
              <p className="text-xs uppercase tracking-wide text-gray-400">{label}</p>
              <p className="text-xl font-bold text-gray-800 dark:text-slate-100">{Number(value).toLocaleString('en-IN')}</p>
            </div>
          ))}
        </div>
      )}
      <p className="text-[11px] text-gray-400">Totals span different units - treat them as line sums, never as one stock quantity.</p>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-slate-700/60 text-left text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Contractor</th>
                <th className="px-4 py-2.5">Material</th>
                <th className="px-4 py-2.5">Unit</th>
                <th className="px-4 py-2.5 text-right">Issued</th>
                <th className="px-4 py-2.5 text-right">Returned</th>
                <th className="px-4 py-2.5 text-right">Consumed</th>
                <th className="px-4 py-2.5 text-right">Issues</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
              {loading ? <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>
                : rows.length === 0 ? <tr><td colSpan={7} className="px-4 py-10 text-center text-gray-400">No issues recorded yet</td></tr>
                : rows.map((r) => (
                  <tr key={`${r.contractorId}-${r.productId}`}>
                    <td className="px-4 py-2.5 text-gray-800 dark:text-slate-200">{r.contractorName}</td>
                    <td className="px-4 py-2.5 text-gray-600 dark:text-slate-300">{r.productName}</td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{r.unit ?? '—'}</td>
                    <td className="px-4 py-2.5 text-right">{Number(r.issuedQty)}</td>
                    <td className="px-4 py-2.5 text-right">{Number(r.returnedQty)}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-gray-800 dark:text-slate-100">{Number(r.consumedQty)}</td>
                    <td className="px-4 py-2.5 text-right text-gray-500 dark:text-slate-400">{r.issueCount}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
