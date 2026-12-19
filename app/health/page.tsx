'use client';

import { useEffect, useState } from 'react';
import { FiActivity, FiCheckCircle, FiAlertCircle } from 'react-icons/fi';

interface HealthData {
  status: string;
  checks: { name: string; ok: boolean; detail?: string }[];
  migrations: { applied: number; latest: string | null };
  counts: Record<string, number>;
  runtime: { node: string; uptimeSeconds: number };
}

const COUNT_LABELS: Record<string, string> = {
  products: 'Products', warehouses: 'Warehouses', suppliers: 'Suppliers', users: 'Users',
  grns: 'Goods Receipts', purchaseOrders: 'Purchase Orders', stockLedgerRows: 'Stock Ledger Rows',
  dmrHistoricalRows: 'DMR Historical Rows', pendingApprovals: 'Pending Approvals',
};

export default function HealthPage() {
  const [data, setData] = useState<HealthData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/health')
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? String(res.status));
        return json;
      })
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="text-red-600 p-6">{error}</p>;
  if (!data) return <p className="text-gray-400 p-6">Checking system health…</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <FiActivity className="w-6 h-6 text-blue-600" />
        <div>
          <h1 className="text-2xl font-bold text-gray-800 dark:text-slate-100">System Health</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Local runtime, database and storage diagnostics</p>
        </div>
        <span className={`ml-auto px-3 py-1 rounded-full text-xs font-bold ${data.status === 'OK' ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300'}`}>
          {data.status}
        </span>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
          <h2 className="font-semibold text-gray-800 dark:text-slate-200 mb-3">Checks</h2>
          <ul className="space-y-2">
            {data.checks.map((c) => (
              <li key={c.name} className="flex items-center gap-2 text-sm">
                {c.ok ? <FiCheckCircle className="text-green-600" /> : <FiAlertCircle className="text-red-500" />}
                <span className="capitalize text-gray-700 dark:text-slate-300">{c.name}</span>
                <span className={`ml-auto text-xs font-semibold ${c.ok ? 'text-green-600' : 'text-red-500'}`}>{c.ok ? 'OK' : (c.detail ?? 'FAILED')}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 pt-3 border-t border-gray-100 dark:border-slate-700 text-sm text-gray-600 dark:text-slate-400 space-y-1">
            <p>Migrations applied: <span className="font-semibold text-gray-800 dark:text-slate-200">{data.migrations.applied}</span></p>
            <p>Latest migration: <span className="font-mono text-xs">{data.migrations.latest ?? '—'}</span></p>
            <p>Node {data.runtime.node} · uptime {Math.floor(data.runtime.uptimeSeconds / 60)}m {data.runtime.uptimeSeconds % 60}s</p>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
          <h2 className="font-semibold text-gray-800 dark:text-slate-200 mb-3">Data Overview</h2>
          <ul className="space-y-2">
            {Object.entries(COUNT_LABELS).map(([key, label]) => (
              <li key={key} className="flex items-center justify-between text-sm">
                <span className="text-gray-600 dark:text-slate-400">{label}</span>
                <span className="font-semibold text-gray-800 dark:text-slate-200">{Number(data.counts[key] ?? 0).toLocaleString('en-IN')}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
