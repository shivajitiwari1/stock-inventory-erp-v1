'use client';

import { useEffect, useState } from 'react';

type Any = Record<string, any>;

function Stat({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-slate-400">{label}</p>
      <p className="mt-2 text-2xl font-bold text-gray-900 dark:text-slate-100">{value}</p>
      {note ? <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">{note}</p> : null}
    </div>
  );
}

export default function SuperAdminOverviewPage() {
  const [metrics, setMetrics] = useState<Any | null>(null);
  const [companies, setCompanies] = useState<Any[]>([]);
  const [website, setWebsite] = useState<Any | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const [mRes, cRes, wRes] = await Promise.all([
          fetch('/api/admin/metrics'),
          fetch('/api/admin/companies'),
          fetch('/api/admin/website'),
        ]);
        const m = await mRes.json(); const c = await cRes.json(); const w = await wRes.json();
        if (!mRes.ok) throw new Error(m.error || 'Failed to load metrics');
        if (!cRes.ok) throw new Error(c.error || 'Failed to load companies');
        setMetrics(m); setCompanies(c.companies ?? []); setWebsite(wRes.ok ? w : null);
      } catch (e: any) { setError(e.message || 'Failed to load dashboard'); }
    })();
  }, []);

  const active = companies.filter((c) => c.status === 'ACTIVE').length;
  const suspended = companies.filter((c) => c.status === 'SUSPENDED').length;
  const totalUsers = companies.reduce((s, c) => s + Number(c.userCount || 0), 0);
  const pendingRegs = (website?.registrations ?? []).filter((r: Any) => r.status === 'PENDING').length;
  const openTickets = (website?.tickets ?? []).filter((t: Any) => ['OPEN', 'IN_PROGRESS'].includes(String(t.status))).length;
  const demoRequests = (website?.demoRequests ?? []).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">Platform Dashboard</h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">Platform-level overview. Company business transactions are not exposed here.</p>
      </div>
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Total companies" value={companies.length} note={`${active} active, ${suspended} suspended`} />
        <Stat label="Pending registrations" value={pendingRegs} note="Require Super Admin review" />
        <Stat label="Open support tickets" value={openTickets} note={`${website?.tickets?.length ?? 0} total tickets`} />
        <Stat label="Demo requests" value={demoRequests} note="Public website leads" />
        <Stat label="Total company users" value={totalUsers} note="Across all companies" />
        <Stat label="OCR engine" value={metrics?.ocr?.engine ?? '—'} note={metrics?.ocr?.installed ? 'Installed locally' : 'Check OCR setup'} />
        <Stat label="App memory" value={metrics ? `${Math.round((metrics.resources?.processHeapMB ?? 0))} MB` : '—'} note={metrics ? `RSS ${Math.round(metrics.resources?.processRssMB ?? 0)} MB` : undefined} />
        <Stat label="DB storage" value={metrics ? `${((metrics.db?.totalBytes ?? 0) / 1024 / 1024).toFixed(1)} MB` : '—'} note="Local MariaDB total" />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
          <h2 className="font-semibold text-gray-900 dark:text-slate-100">Recent companies</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-gray-500 dark:text-slate-400"><th className="py-2 pr-3">Company</th><th className="py-2 pr-3">Plan</th><th className="py-2 pr-3">Status</th><th className="py-2">Users</th></tr></thead>
              <tbody>
                {companies.slice(0, 8).map((c) => (
                  <tr key={c.id} className="border-t border-gray-100 dark:border-slate-700">
                    <td className="py-2 pr-3 text-gray-800 dark:text-slate-200">{c.name}<div className="text-xs text-gray-400">{c.code}</div></td>
                    <td className="py-2 pr-3 text-gray-600 dark:text-slate-300">{c.plan}</td>
                    <td className="py-2 pr-3"><span className={`px-2 py-0.5 rounded-full text-xs ${c.status === 'ACTIVE' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>{c.status}</span></td>
                    <td className="py-2 text-gray-600 dark:text-slate-300">{c.userCount ?? 0}</td>
                  </tr>
                ))}
                {companies.length === 0 && <tr><td className="py-3 text-gray-400" colSpan={4}>No companies found.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
          <h2 className="font-semibold text-gray-900 dark:text-slate-100">Platform status</h2>
          <ul className="mt-3 space-y-2 text-sm text-gray-700 dark:text-slate-300">
            <li><span className="text-gray-500">Environment:</span> Local development (localhost)</li>
            <li><span className="text-gray-500">Database:</span> MariaDB local instance</li>
            <li><span className="text-gray-500">Portal isolation:</span> Super Admin uses separate platform session</li>
            <li><span className="text-gray-500">Backups:</span> {metrics?.backups?.count ?? 0} local backup(s)</li>
            <li><span className="text-gray-500">Generated:</span> {metrics?.generatedAt ? new Date(metrics.generatedAt).toLocaleString() : '—'}</li>
          </ul>
          <p className="mt-4 text-xs text-amber-600 dark:text-amber-400">Sensitive company transactions are not shown in the platform dashboard. Use company management for lifecycle actions.</p>
        </div>
      </div>
    </div>
  );
}
