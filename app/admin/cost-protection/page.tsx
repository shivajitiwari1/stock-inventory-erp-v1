'use client';

import { useCallback, useEffect, useState } from 'react';
import { FiAlertTriangle, FiCpu, FiDatabase, FiHardDrive, FiSave, FiShield, FiZap } from 'react-icons/fi';

interface Metrics {
  generatedAt: string;
  source: string;
  providerBillingConnected: boolean;
  settings: Record<string, unknown>;
  degradation: { level: number; reason: string; memoryPercent: number };
  resources: {
    cpuPercentAvg: number; memoryUsedPercent: number; processHeapMB: number;
    systemTotalRAMMB: number; systemFreeRAMMB: number; uptimeHours: number;
  };
  disk: { storageBytes: number; backupBytes: number; note: string };
  network: { available: boolean; note: string };
  api: { totalRequests: number; blocked429: number; blockedExpensive: number; byCompany: Record<string, number>; since: string; note: string };
  jobs: { name: string; active: number; max: number; queued: number }[];
  companies: { companyId: string; companyName: string | null; bytes: number; files: number; apiRequests: number }[];
  estimate: { subscriptionMonthly: number; configuredBudget: number; note: string };
}

interface SettingsForm {
  budgetMonthly: string; warnPercent: string; restrictPercent: string; pausePercent: string;
  globalPerMinute: string; userPerMinute: string; companyPerMinute: string; ipPerMinute: string;
  emergencyMode: string; reportConcurrency: string; ocrConcurrency: string; backupConcurrency: string;
}

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100 w-full';

const formatBytes = (bytes: number) => {
  if (bytes > 1024 * 1024 * 1024) return `${(bytes / (1024 ** 3)).toFixed(2)} GB`;
  if (bytes > 1024 * 1024) return `${(bytes / (1024 ** 2)).toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
};

const LEVEL_STYLES = [
  'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300',
  'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
];
const LEVEL_NAMES = ['NORMAL', 'WARN', 'RESTRICT', 'PAUSE'];

export default function CostProtectionPage() {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [form, setForm] = useState<SettingsForm | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/metrics');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? String(res.status));
      setMetrics(data);
      const s = data.settings as Record<string, unknown>;
      setForm({
        budgetMonthly: String(s.budgetMonthly ?? 0), warnPercent: String(s.warnPercent ?? 60),
        restrictPercent: String(s.restrictPercent ?? 75), pausePercent: String(s.pausePercent ?? 90),
        globalPerMinute: String(s.globalPerMinute ?? 600), userPerMinute: String(s.userPerMinute ?? 240),
        companyPerMinute: String(s.companyPerMinute ?? 360), ipPerMinute: String(s.ipPerMinute ?? 300),
        emergencyMode: String(s.emergencyMode ?? 'off'), reportConcurrency: String(s.reportConcurrency ?? 2),
        ocrConcurrency: String(s.ocrConcurrency ?? 1), backupConcurrency: String(s.backupConcurrency ?? 1),
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    if (!form) return;
    setMessage('');
    const res = await fetch('/api/admin/cost-settings', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(Object.entries(form).map(([k, v]) => [k, k === 'emergencyMode' ? v : Number(v)]))),
    });
    const data = await res.json();
    setMessage(res.ok ? 'Settings saved' : (data.error ?? 'Save failed'));
    if (res.ok) load();
  };

  if (error) return <p className="text-red-600 p-6">{error}</p>;
  if (!metrics || !form) return <p className="text-gray-400 p-6">Loading cost protection data…</p>;

  const level = metrics.degradation.level;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <FiShield className="w-6 h-6 text-blue-600" />
        <div>
          <h1 className="text-2xl font-bold text-gray-800 dark:text-slate-100">Infrastructure & Cost Protection</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Local metrics and configurable limits - no provider billing is connected</p>
        </div>
        <span className={`ml-auto px-3 py-1 rounded-full text-xs font-bold ${LEVEL_STYLES[level]}`}>
          {LEVEL_NAMES[level]} · {metrics.degradation.reason}
        </span>
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
          <p className="text-xs uppercase tracking-wide text-gray-400 flex items-center gap-1"><FiDatabase /> Configured budget</p>
          <p className="text-xl font-bold text-gray-800 dark:text-slate-100">₹{Number(metrics.estimate.configuredBudget).toLocaleString('en-IN')}/mo</p>
          <p className="text-[11px] text-gray-400">Set below · not provider billing</p>
        </div>
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
          <p className="text-xs uppercase tracking-wide text-gray-400 flex items-center gap-1"><FiZap /> Estimated cost</p>
          <p className="text-xl font-bold text-gray-800 dark:text-slate-100">₹{metrics.estimate.subscriptionMonthly.toLocaleString('en-IN')}/mo</p>
          <p className="text-[11px] text-gray-400">From internal subscriptions (estimate)</p>
        </div>
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
          <p className="text-xs uppercase tracking-wide text-gray-400 flex items-center gap-1"><FiCpu /> RAM used</p>
          <p className="text-xl font-bold text-gray-800 dark:text-slate-100">{metrics.resources.memoryUsedPercent}%</p>
          <p className="text-[11px] text-gray-400">{metrics.resources.systemFreeRAMMB} MB free of {metrics.resources.systemTotalRAMMB} MB</p>
        </div>
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
          <p className="text-xs uppercase tracking-wide text-gray-400 flex items-center gap-1"><FiHardDrive /> Private storage</p>
          <p className="text-xl font-bold text-gray-800 dark:text-slate-100">{formatBytes(metrics.disk.storageBytes)}</p>
          <p className="text-[11px] text-gray-400">Backups: {formatBytes(metrics.disk.backupBytes)}</p>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 space-y-2">
          <h2 className="font-semibold text-gray-800 dark:text-slate-200">API usage & abuse</h2>
          <ul className="text-sm space-y-1.5 text-gray-600 dark:text-slate-300">
            <li className="flex justify-between"><span>API requests (this process)</span><span className="font-semibold">{metrics.api.totalRequests.toLocaleString('en-IN')}</span></li>
            <li className="flex justify-between"><span>Blocked by rate limits (429)</span><span className="font-semibold text-red-500">{metrics.api.blocked429}</span></li>
            <li className="flex justify-between"><span>Blocked expensive operations</span><span className="font-semibold text-orange-500">{metrics.api.blockedExpensive}</span></li>
          </ul>
          <p className="text-[11px] text-gray-400">{metrics.api.note}</p>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400 pt-2">Background jobs</h3>
          <ul className="text-sm space-y-1 text-gray-600 dark:text-slate-300">
            {metrics.jobs.map((j) => (
              <li key={j.name} className="flex justify-between"><span className="capitalize">{j.name}</span><span>{j.active} / {j.max} running · {j.queued} queued</span></li>
            ))}
          </ul>
        </div>

        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
          <h2 className="font-semibold text-gray-800 dark:text-slate-200 mb-2">Per-company usage</h2>
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-gray-400">
              <tr><th className="py-1">Company</th><th className="py-1 text-right">Files</th><th className="py-1 text-right">Storage</th><th className="py-1 text-right">API req</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-700 text-gray-600 dark:text-slate-300">
              {metrics.companies.length === 0 ? <tr><td colSpan={4} className="py-3 text-gray-400">No attachment storage recorded yet</td></tr>
                : metrics.companies.map((c) => (
                  <tr key={c.companyId}>
                    <td className="py-1.5">{c.companyName ?? c.companyId}</td>
                    <td className="py-1.5 text-right">{c.files}</td>
                    <td className="py-1.5 text-right">{formatBytes(c.bytes)}</td>
                    <td className="py-1.5 text-right">{c.apiRequests}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          <div className="mt-3 pt-3 border-t border-gray-100 dark:border-slate-700 text-xs text-gray-500 dark:text-slate-400 space-y-1">
            <p className="flex items-center gap-1"><FiAlertTriangle className="text-yellow-500" /> Network usage: {metrics.network.available ? 'available' : 'not available locally'}</p>
            <p>{metrics.network.note}</p>
            <p>CPU (process average): {metrics.resources.cpuPercentAvg}% of one core · heap {metrics.resources.processHeapMB} MB</p>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-gray-800 dark:text-slate-200">Limits & thresholds</h2>
          <button onClick={save} className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg"><FiSave /> Save</button>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {([
            ['budgetMonthly', 'Monthly budget (₹)'],
            ['warnPercent', 'Warn threshold %'],
            ['restrictPercent', 'Restrict threshold %'],
            ['pausePercent', 'Pause threshold %'],
            ['globalPerMinute', 'Global req/min'],
            ['userPerMinute', 'Per-user req/min'],
            ['companyPerMinute', 'Per-company req/min'],
            ['ipPerMinute', 'Per-IP req/min'],
            ['reportConcurrency', 'Report concurrency'],
            ['ocrConcurrency', 'OCR concurrency'],
            ['backupConcurrency', 'Backup concurrency'],
          ] as [keyof SettingsForm, string][]).map(([key, label]) => (
            <label key={key} className="block">
              <span className="block text-[11px] uppercase tracking-wide text-gray-400 mb-1">{label}</span>
              <input type="number" min="0" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className={input} />
            </label>
          ))}
          <label className="block">
            <span className="block text-[11px] uppercase tracking-wide text-gray-400 mb-1">Emergency mode</span>
            <select value={form.emergencyMode} onChange={(e) => setForm({ ...form, emergencyMode: e.target.value })} className={input}>
              <option value="off">Off</option>
              <option value="restrict">Restrict expensive ops</option>
              <option value="pause">Pause non-essential</option>
              <option value="maintenance">Maintenance</option>
            </select>
          </label>
        </div>
        <p className="text-[11px] text-gray-400 mt-3">
          Thresholds act on real local measurements (RAM pressure). 60% notifies, 75% restricts expensive operations,
          90% pauses exports / OCR / bulk imports. Committed stock transactions are never interrupted, and no data,
          database or backup is ever deleted automatically.
        </p>
      </div>
    </div>
  );
}
