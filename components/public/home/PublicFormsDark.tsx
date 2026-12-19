'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FiCheck, FiAlertCircle } from 'react-icons/fi';

const input =
  'w-full rounded-lg border border-white/15 bg-white/[0.04] px-4 py-3 text-base text-white placeholder-slate-500 transition-colors focus:border-blue-400/60 focus:outline-none focus:ring-2 focus:ring-blue-500/30';
const label = 'mb-2 block text-sm font-medium text-slate-300';
const primaryBtn =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-500 to-violet-600 px-6 py-3 text-base font-medium text-white shadow-lg shadow-blue-600/25 transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50';

function Status({ ok, message }: { ok: boolean | null; message: string }) {
  if (!message) return null;
  return (
    <p role="status" className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-sm leading-relaxed ${ok ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200' : 'border-red-400/30 bg-red-500/10 text-red-200'}`}>
      {ok ? <FiCheck className="mt-0.5 h-4 w-4 shrink-0" /> : <FiAlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
      {message}
    </p>
  );
}

export function ContactFormDark() {
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '', website: '' });
  const [state, setState] = useState<{ ok: boolean | null; message: string }>({ ok: null, message: '' });
  const [sending, setSending] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const res = await fetch('/api/public/contact', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      });
      const data = await res.json();
      setState(res.ok ? { ok: true, message: 'Message received. Our team will get back to you.' } : { ok: false, message: data.error ?? 'Could not send message' });
      if (res.ok) setForm({ name: '', email: '', subject: '', message: '', website: '' });
    } catch {
      setState({ ok: false, message: 'Could not send message. Please try again.' });
    } finally { setSending(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div><label className={label} htmlFor="c-name">Your name</label>
          <input id="c-name" required maxLength={150} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={input} /></div>
        <div><label className={label} htmlFor="c-email">Email</label>
          <input id="c-email" type="email" required maxLength={255} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={input} /></div>
      </div>
      <div><label className={label} htmlFor="c-subject">Subject</label>
        <input id="c-subject" maxLength={200} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className={input} /></div>
      <div><label className={label} htmlFor="c-message">Message</label>
        <textarea id="c-message" required rows={5} maxLength={4000} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} className={input} /></div>
      {/* Honeypot - hidden from humans, filled by bots */}
      <input type="text" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} className="hidden" aria-hidden="true" />
      <Status ok={state.ok} message={state.message} />
      <button type="submit" disabled={sending} className={primaryBtn}>{sending ? 'Sending…' : 'Send message'}</button>
    </form>
  );
}

export function DemoFormDark() {
  const [form, setForm] = useState({ name: '', company: '', email: '', mobile: '', message: '', website: '' });
  const [state, setState] = useState<{ ok: boolean | null; message: string }>({ ok: null, message: '' });
  const [sending, setSending] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const res = await fetch('/api/public/demo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      });
      const data = await res.json();
      setState(res.ok ? { ok: true, message: 'Demo request received. We will contact you to schedule it.' } : { ok: false, message: data.error ?? 'Could not submit request' });
      if (res.ok) setForm({ name: '', company: '', email: '', mobile: '', message: '', website: '' });
    } catch {
      setState({ ok: false, message: 'Could not submit request. Please try again.' });
    } finally { setSending(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div><label className={label} htmlFor="d-name">Your name</label>
          <input id="d-name" required maxLength={150} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={input} /></div>
        <div><label className={label} htmlFor="d-company">Company</label>
          <input id="d-company" maxLength={200} value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} className={input} /></div>
        <div><label className={label} htmlFor="d-email">Business email</label>
          <input id="d-email" type="email" required maxLength={255} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={input} /></div>
        <div><label className={label} htmlFor="d-mobile">Mobile</label>
          <input id="d-mobile" maxLength={30} value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className={input} /></div>
      </div>
      <div><label className={label} htmlFor="d-message">What would you like to see?</label>
        <textarea id="d-message" rows={4} maxLength={2000} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} className={input} /></div>
      <input type="text" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} className="hidden" aria-hidden="true" />
      <Status ok={state.ok} message={state.message} />
      <button type="submit" disabled={sending} className={primaryBtn}>{sending ? 'Submitting…' : 'Request a demo'}</button>
    </form>
  );
}

interface Ticket { id: string; subject: string; status: string; priority: string; createdAt: string }

export function SupportTicketPanelDark() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [form, setForm] = useState({ subject: '', description: '', priority: 'NORMAL' });
  const [state, setState] = useState<{ ok: boolean | null; message: string }>({ ok: null, message: '' });
  const [authed, setAuthed] = useState<boolean | null>(null);

  const load = async () => {
    const res = await fetch('/api/support/tickets');
    if (res.status === 401) { setAuthed(false); return; }
    setAuthed(true);
    const data = await res.json();
    setTickets(data.rows ?? []);
  };

  useEffect(() => { load(); }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/support/tickets', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
    });
    const data = await res.json();
    if (!res.ok) { setState({ ok: false, message: data.error ?? 'Could not create ticket' }); return; }
    setState({ ok: true, message: 'Ticket created - our team will respond.' });
    setForm({ subject: '', description: '', priority: 'NORMAL' });
    load();
  };

  if (authed === false) {
    return (
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-7">
        <h3 className="text-xl font-semibold text-white">Raise a support ticket</h3>
        <p className="mt-2 text-base leading-relaxed text-slate-400">
          Sign in with your company account to raise a support ticket and track it. Tickets are visible only to your own company.
        </p>
        <Link href="/login" className="mt-5 inline-flex items-center justify-center rounded-lg bg-gradient-to-r from-blue-500 to-violet-600 px-6 py-3 text-base font-medium text-white shadow-lg shadow-blue-600/25 transition-all hover:brightness-110">
          Company Login
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <form onSubmit={submit} className="space-y-5 rounded-2xl border border-white/10 bg-white/[0.03] p-7">
        <div>
          <h3 className="text-xl font-semibold text-white">Raise a support ticket</h3>
          <p className="mt-1 text-sm text-slate-400">Signed-in company users see only their own tickets.</p>
        </div>
        <input required maxLength={200} placeholder="Subject" aria-label="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className={input} />
        <textarea required rows={4} maxLength={4000} placeholder="Describe the issue" aria-label="Describe the issue" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={input} />
        <select aria-label="Priority" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className={input}>
          {['LOW', 'NORMAL', 'HIGH', 'URGENT'].map((p) => <option key={p} value={p} className="bg-[#0b1220]">{p}</option>)}
        </select>
        <Status ok={state.ok} message={state.message} />
        <button type="submit" className={primaryBtn}>Create ticket</button>
      </form>

      <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
        <div className="border-b border-white/10 px-6 py-4 text-base font-semibold text-white">My tickets</div>
        {tickets.length === 0 ? <p className="px-6 py-7 text-sm text-slate-400">No tickets yet.</p> : (
          <ul className="divide-y divide-white/10">
            {tickets.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 px-6 py-4 text-sm">
                <span className="min-w-0 flex-1 truncate text-base text-slate-200">{t.subject}</span>
                <span className="rounded-full bg-blue-500/15 px-2.5 py-1 text-xs font-medium text-blue-300">{t.status}</span>
                <span className="text-xs text-slate-500">{new Date(t.createdAt).toLocaleDateString('en-IN')}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
