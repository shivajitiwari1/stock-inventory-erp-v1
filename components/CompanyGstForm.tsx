'use client';

import { useState } from 'react';
import { Input, Select } from '@/components/ui/form';
import { INDIAN_STATES, stateOfGstin } from '@/lib/states';

type Profile = Record<string, string | null | undefined>;
const FIELDS = ['legalName', 'gstin', 'state', 'city', 'address'] as const;

/** Lets the company administrator record the details GST and printed documents depend on. */
export default function CompanyGstForm({ profile, onSaved }: { profile: Profile; onSaved: () => void }) {
  const [form, setForm] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map((k) => [k, String(profile[k] ?? '')])));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (key: string, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setMessage(null);
    try {
      const res = await fetch('/api/company/account', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? 'Could not save the company details.');
      setMessage({ ok: true, text: 'Company details saved.' });
      onSaved();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Could not save the company details.' });
    } finally { setSaving(false); }
  };

  return (
    <form onSubmit={save} className="erp-panel">
      <div className="erp-panel-head">
        <div>
          <h2 className="erp-panel-title">GST and address details</h2>
          <p className="erp-panel-sub">State decides CGST and SGST or IGST. Supplier invoices cannot be saved without it.</p>
        </div>
      </div>
      <div className="erp-panel-body space-y-4">
        {!profile.state && !message?.ok && (
          <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">No state is recorded yet, so supplier invoices with GST will be refused.</p>
        )}
        {message && (
          <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-sm font-medium text-green-700 dark:text-green-400' : 'text-sm font-medium text-red-600 dark:text-red-400'}>{message.text}</p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Legal name" value={form.legalName} maxLength={200} onChange={(e) => set('legalName', e.target.value)} />
          <Input label="GSTIN" value={form.gstin} maxLength={15} helper="Leave blank if the company is not registered."
            onChange={(e) => { const gstin = e.target.value.toUpperCase(); setForm((f) => ({ ...f, gstin, state: stateOfGstin(gstin) ?? f.state })); }} />
          <Select label="State" required value={form.state} onChange={(e) => set('state', e.target.value)}>
            <option value="">Select state</option>
            {INDIAN_STATES.map(([code, name]) => <option key={code} value={name}>{name}</option>)}
          </Select>
          <Input label="City" value={form.city} maxLength={100} onChange={(e) => set('city', e.target.value)} />
          <div className="sm:col-span-2"><Input label="Address" value={form.address} maxLength={500} onChange={(e) => set('address', e.target.value)} /></div>
        </div>
        <button type="submit" disabled={saving} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save details'}</button>
      </div>
    </form>
  );
}
