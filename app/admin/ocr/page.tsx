'use client';

import { useCallback, useEffect, useState } from 'react';
import { FiRefreshCw, FiSave, FiCpu } from 'react-icons/fi';

interface CompanyOcr {
  id: string; name: string; code: string; status: string;
  enabled: number | null; suspended: number | null;
  monthlyPageLimit: number | null; dailyPageLimit: number | null;
  maxUploadMb: number | null; storageQuotaMb: number | null;
  pagesThisMonth: number; storageBytes: number; documentCount: number;
  pendingReview: number; completed: number; failed: number;
}
interface WorkerInfo { command: string; concurrencyEnv: string; timeoutEnv: string }

interface Draft { enabled: boolean; suspended: boolean; monthlyPageLimit: string; dailyPageLimit: string; maxUploadMb: string; storageQuotaMb: string }

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

const formatBytes = (bytes: number) => (bytes > 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${(bytes / 1024).toFixed(0)} KB`);

export default function AdminOcrPage() {
  const [companies, setCompanies] = useState<CompanyOcr[]>([]);
  const [worker, setWorker] = useState<WorkerInfo | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/ocr-settings');
      const data = await res.json();
      if (!res.ok) { setMessage(data.error ?? 'Failed to load'); return; }
      setCompanies(data.companies ?? []);
      setWorker(data.worker ?? null);
      setDrafts(Object.fromEntries((data.companies ?? []).map((c: CompanyOcr) => [c.id, {
        enabled: c.enabled === 1,
        suspended: c.suspended === 1,
        monthlyPageLimit: String(c.monthlyPageLimit ?? 100),
        dailyPageLimit: String(c.dailyPageLimit ?? 20),
        maxUploadMb: String(c.maxUploadMb ?? 15),
        storageQuotaMb: String(c.storageQuotaMb ?? 2048),
      }])));
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async (companyId: string) => {
    const d = drafts[companyId];
    if (!d) return;
    setMessage('');
    const res = await fetch('/api/admin/ocr-settings', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyId, enabled: d.enabled, suspended: d.suspended,
        monthlyPageLimit: Number(d.monthlyPageLimit), dailyPageLimit: Number(d.dailyPageLimit),
        maxUploadMb: Number(d.maxUploadMb), storageQuotaMb: Number(d.storageQuotaMb),
      }),
    });
    const data = await res.json();
    setMessage(res.ok ? 'OCR settings saved' : (data.error ?? 'Save failed'));
    if (res.ok) load();
  };

  const setDraft = (companyId: string, patch: Partial<Draft>) =>
    setDrafts((prev) => ({ ...prev, [companyId]: { ...prev[companyId], ...patch } }));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 dark:text-slate-100">OCR Module Settings</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">
            Super Admin controls per company. Backend enforces every limit - the UI is not the boundary.
          </p>
        </div>
        <button onClick={load} className="flex items-center gap-2 px-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300">
          <FiRefreshCw /> Refresh
        </button>
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      {worker && (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 text-sm text-gray-600 dark:text-slate-300 flex items-start gap-3">
          <FiCpu className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-gray-800 dark:text-slate-200">Local OCR worker</p>
            <p>Run: <code className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-slate-700 font-mono text-xs">{worker.command}</code></p>
            <p className="text-xs text-gray-400 mt-1">Engine: Tesseract (local WASM) · Concurrency: {worker.concurrencyEnv} · Timeout: {worker.timeoutEnv} · No external OCR service is used.</p>
          </div>
        </div>
      )}

      {loading ? <p className="text-sm text-gray-400">Loading…</p> : companies.map((c) => {
        const d = drafts[c.id];
        if (!d) return null;
        return (
          <div key={c.id} className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 space-y-3">
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="font-bold text-gray-800 dark:text-slate-100">{c.name} <span className="text-xs font-mono text-gray-400">({c.code})</span></h2>
              <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-slate-300">
                <input type="checkbox" checked={d.enabled} onChange={(e) => setDraft(c.id, { enabled: e.target.checked })} className="w-4 h-4 accent-blue-600" /> OCR enabled
              </label>
              <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-slate-300">
                <input type="checkbox" checked={d.suspended} onChange={(e) => setDraft(c.id, { suspended: e.target.checked })} className="w-4 h-4 accent-red-600" /> Suspended (abuse)
              </label>
              <button onClick={() => save(c.id)} className="ml-auto flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg"><FiSave /> Save</button>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {([['monthlyPageLimit', 'Monthly pages'], ['dailyPageLimit', 'Daily pages'], ['maxUploadMb', 'Max upload (MB)'], ['storageQuotaMb', 'Storage quota (MB)']] as [keyof Draft, string][]).map(([key, label]) => (
                <label key={key} className="block">
                  <span className="block text-[11px] uppercase tracking-wide text-gray-400 mb-1">{label}</span>
                  <input type="number" min="0" value={d[key] as string} onChange={(e) => setDraft(c.id, { [key]: e.target.value })} className={`${input} w-full`} />
                </label>
              ))}
            </div>

            <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-500 dark:text-slate-400 border-t border-gray-100 dark:border-slate-700 pt-2">
              <span>Pages this month: <b>{c.pagesThisMonth}</b></span>
              <span>Documents: <b>{c.documentCount}</b></span>
              <span>Storage: <b>{formatBytes(Number(c.storageBytes))}</b></span>
              <span>Pending review: <b>{c.pendingReview}</b></span>
              <span>Completed: <b>{c.completed}</b></span>
              <span className="text-red-500">Failed: <b>{c.failed}</b></span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
