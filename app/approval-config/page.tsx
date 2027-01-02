'use client';
import PageLoader from '@/components/PageLoader';

import { useCallback, useEffect, useState } from 'react';
import { FiPlus, FiSave, FiTrash2 } from 'react-icons/fi';

interface Policy { stepNo: number; requiredRole: string; enabled: boolean }
interface PoliciesData { docTypes: string[]; knownRoles: string[]; policies: Record<string, Policy[]> }

const input = 'px-3 py-2 text-sm border border-gray-300 dark:border-slate-600 rounded-lg bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100';

const DOC_LABELS: Record<string, string> = {
  MREQ: 'Material Requisition',
  PR: 'Purchase Requisition',
  PO: 'Purchase Order',
  RFQ: 'Request for Quotation',
  SI: 'Supplier Invoice',
  QI: 'Quality Inspection',
  COUNT: 'Physical Stock Count',
  ADJ: 'Stock Adjustment / Scrap',
};

export default function ApprovalConfigPage() {
  const [data, setData] = useState<PoliciesData | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/approval-policies');
    const json = await res.json();
    if (!res.ok) { setError(json.error ?? 'Failed to load'); return; }
    setData(json);
    setDrafts(Object.fromEntries(json.docTypes.map((t: string) => [t, (json.policies[t] ?? []).map((p: Policy) => p.requiredRole)])));
  }, []);

  useEffect(() => { load().catch(() => setError('Unable to load approval policies. Please refresh the page.')); }, [load]);

  const setStep = (docType: string, idx: number, role: string) =>
    setDrafts((prev) => ({ ...prev, [docType]: prev[docType].map((r, i) => (i === idx ? role : r)) }));

  const addStep = (docType: string) =>
    setDrafts((prev) => ({ ...prev, [docType]: [...(prev[docType] ?? []), 'ADMIN'] }));

  const removeStep = (docType: string, idx: number) =>
    setDrafts((prev) => ({ ...prev, [docType]: prev[docType].filter((_, i) => i !== idx) }));

  const save = async (docType: string) => {
    setMessage('');
    const res = await fetch('/api/admin/approval-policies', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ docType, steps: (drafts[docType] ?? []).map((r) => ({ requiredRole: r })) }),
    });
    const json = await res.json();
    setMessage(res.ok ? `${docType} approval chain saved` : (json.error ?? 'Save failed'));
    if (res.ok) load();
  };

  if (error) return <p className="text-red-600 p-6">{error}</p>;
  if (!data) return <PageLoader />;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="erp-page-title">Approval Configuration</h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          Sequential approval chain per document type. Steps run in order; a single ADMIN step is the fallback when nothing is configured.
        </p>
      </div>

      {message && <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>}

      <div className="grid lg:grid-cols-2 gap-4">
        {data.docTypes.map((docType) => (
          <div key={docType} className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-semibold text-gray-800 dark:text-slate-200">{DOC_LABELS[docType] ?? docType}</h2>
                <p className="text-[11px] text-gray-400 font-mono">{docType}</p>
              </div>
              <button onClick={() => save(docType)} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg">
                <FiSave /> Save
              </button>
            </div>

            <div className="space-y-2">
              {(drafts[docType] ?? []).map((role, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="w-14 text-xs text-gray-400">Step {idx + 1}</span>
                  <select aria-label="Role" value={role} onChange={(e) => setStep(docType, idx, e.target.value)} className={`${input} flex-1`}>
                    {data.knownRoles.map((r) => <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>)}
                  </select>
                  <button aria-label="Delete" onClick={() => removeStep(docType, idx)} className="p-1.5 text-gray-400 hover:text-red-500 rounded"><FiTrash2 /></button>
                </div>
              ))}
              {(drafts[docType] ?? []).length === 0 && (
                <p className="text-xs text-gray-400">No steps - submit will fall back to one ADMIN step.</p>
              )}
              <button onClick={() => addStep(docType)} disabled={(drafts[docType] ?? []).length >= 5}
                className="flex items-center gap-1 text-xs px-2 py-1 rounded border border-gray-300 dark:border-slate-600 text-gray-600 dark:text-slate-300 disabled:opacity-40">
                <FiPlus /> Add step
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
