'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FiCheck, FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import PasswordInput from '@/components/PasswordInput';

const input = 'w-full px-4 py-3 border border-gray-300 dark:border-slate-600 rounded-xl bg-gray-50 dark:bg-slate-700 text-gray-900 dark:text-slate-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all';
const label = 'block text-sm font-semibold text-gray-700 dark:text-slate-300 mb-1.5';
const primaryBtn = 'inline-flex items-center justify-center gap-2 px-6 py-3 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white text-base font-semibold rounded-xl transition-all shadow-lg hover:shadow-blue-500/25 disabled:opacity-50 disabled:cursor-not-allowed';

function Status({ ok, message }: { ok: boolean | null; message: string }) {
  if (!message) return null;
  return (
    <p role="status" className={`text-sm rounded-xl px-4 py-3 ${ok ? 'bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-300' : 'bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-300'}`}>
      {message}
    </p>
  );
}

export function ContactForm() {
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
    } finally { setSending(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid sm:grid-cols-2 gap-4">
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

export function DemoForm() {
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
    } finally { setSending(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid sm:grid-cols-2 gap-4">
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

interface PlanOption { planKey: string; name: string; monthlyPrice: string; isCustom: number }

const STEPS = ['Company', 'Administrator', 'Plan & Security'] as const;

export function RegisterForm() {
  const [step, setStep] = useState(0);
  const [plans, setPlans] = useState<PlanOption[]>([]);
  const [form, setForm] = useState({
    companyCode:'', companyName: '', projectName: '', companyType: '', industry: '', gstin: '', country: 'India', address: '',
    adminName: '', email: '', mobile: '', planKey: '',
    password: '', confirmPassword: '', terms: false, website: '',
  });
  const [state, setState] = useState<{ ok: boolean | null; message: string }>({ ok: null, message: '' });
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    fetch('/api/public/content').then((r) => r.json()).then((d) => {setPlans((d.plans??[]).filter((p:PlanOption)=>!p.isCustom));setForm(prev=>({...prev,planKey:new URLSearchParams(location.search).get('plan')||''}))}).catch(() => {});
  }, []);

  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));

  const next = () => {
    setState({ ok: null, message: '' });
    if (step === 0) {
      if (!form.companyName.trim()) { setState({ ok: false, message: 'Company name is required' }); return; }
      if (form.projectName.trim().length < 2) { setState({ ok: false, message: 'Project name is required' }); return; }
    } else if (step === 1) {
      if (!form.adminName.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) { setState({ ok: false, message: 'Administrator name and a valid email are required' }); return; }
    }
    setStep(Math.min(STEPS.length - 1, step + 1));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ ok: null, message: '' });
    if (form.password.length < 8) { setState({ ok: false, message: 'Password must be at least 8 characters' }); return; }
    if (form.password !== form.confirmPassword) { setState({ ok: false, message: 'Passwords do not match' }); return; }
    if (!form.terms) { setState({ ok: false, message: 'Please accept the terms and privacy policy' }); return; }
    setSending(true);
    try {
      const res = await fetch('/api/public/register', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyCode:form.companyCode,confirmPassword:form.confirmPassword,companyName: form.companyName, projectName: form.projectName, companyType: form.companyType, industry: form.industry,
          gstin: form.gstin || undefined, country: form.country, address: form.address,
          adminName: form.adminName, email: form.email, mobile: form.mobile,
          planKey: form.planKey || undefined, password: form.password,
          terms: form.terms, website: form.website,
        }),
      });
      const data = await res.json();
      if (!res.ok) { setState({ ok: false, message: data.error ?? 'Registration failed' }); return; }
      setDone(true);
    } finally { setSending(false); }
  };

  if (done) {
    return (
      <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-2xl p-6 space-y-3">
        <p className="flex items-center gap-2 text-lg font-semibold text-green-800 dark:text-green-300"><FiCheck /> Registration received</p>
        <p className="text-base text-green-800/80 dark:text-green-300/80">
          Your company registration is pending platform approval. You will be able to sign in once the
          administrator provisions your company. Keep this email handy: <b>{form.email || 'your business email'}</b>.
        </p>
        <Link href="/" className="inline-block text-base text-blue-600 hover:underline">Back to home</Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm text-gray-500 dark:text-slate-400">
        {STEPS.map((s, i) => (
          <span key={s} className="flex items-center gap-2">
            <span className={`w-7 h-7 rounded-full flex items-center justify-center text-sm font-semibold ${i === step ? 'bg-blue-600 text-white' : i < step ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' : 'bg-gray-100 text-gray-400 dark:bg-slate-800 dark:text-slate-500'}`}>{i + 1}</span>
            <span className={i === step ? 'font-semibold text-gray-700 dark:text-slate-200' : ''}>{s}</span>
            {i < STEPS.length - 1 && <span className="text-gray-300 dark:text-slate-600">→</span>}
          </span>
        ))}
      </div>

      {step === 0 && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label className={label} htmlFor="r-company">Company name *</label>
              <input id="r-company" required maxLength={255} value={form.companyName} onChange={(e) => set({ companyName: e.target.value })} className={input} /></div>
              <label className={label}>Company code *<input required className={input} maxLength={40} pattern="[a-zA-Z0-9-]{2,40}" value={form.companyCode} onChange={e=>set({companyCode:e.target.value})}/></label>
            <div><label className={label} htmlFor="r-project">Project name *</label>
              <input id="r-project" required minLength={2} maxLength={255} placeholder="e.g. Riverside Site Phase 2" value={form.projectName} onChange={(e) => set({ projectName: e.target.value })} className={input} /></div>
            <div><label className={label} htmlFor="r-type">Company type</label>
              <input id="r-type" maxLength={100} placeholder="e.g. Private Limited" value={form.companyType} onChange={(e) => set({ companyType: e.target.value })} className={input} /></div>
            <div><label className={label} htmlFor="r-industry">Industry</label>
              <input id="r-industry" maxLength={100} placeholder="e.g. Construction" value={form.industry} onChange={(e) => set({ industry: e.target.value })} className={input} /></div>
            <div><label className={label} htmlFor="r-gstin">GSTIN (if applicable)</label>
              <input id="r-gstin" maxLength={15} value={form.gstin} onChange={(e) => set({ gstin: e.target.value.toUpperCase() })} className={input} /></div>
            <div><label className={label} htmlFor="r-country">Country</label>
              <input id="r-country" maxLength={100} value={form.country} onChange={(e) => set({ country: e.target.value })} className={input} /></div>
          </div>
          <div><label className={label} htmlFor="r-address">Registered address</label>
            <textarea id="r-address" rows={3} maxLength={1000} value={form.address} onChange={(e) => set({ address: e.target.value })} className={input} /></div>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label className={label} htmlFor="r-admin">Administrator name *</label>
              <input id="r-admin" required maxLength={255} value={form.adminName} onChange={(e) => set({ adminName: e.target.value })} className={input} /></div>
            <div><label className={label} htmlFor="r-email">Business email *</label>
              <input id="r-email" type="email" required maxLength={255} value={form.email} onChange={(e) => set({ email: e.target.value })} className={input} /></div>
            <div><label className={label} htmlFor="r-mobile">Mobile number</label>
              <input id="r-mobile" maxLength={30} value={form.mobile} onChange={(e) => set({ mobile: e.target.value })} className={input} /></div>
          </div>
          <p className="text-sm text-gray-400">The administrator is the first account of the company and receives company-level administrative permissions.</p>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div><span className={label}>Subscription plan</span>
            <div className="grid sm:grid-cols-3 gap-2">
              {plans.map((p) => (
                <button type="button" key={p.planKey} onClick={() => set({ planKey: p.planKey })}
                  className={`px-4 py-3.5 rounded-xl border text-left text-base transition-colors ${form.planKey === p.planKey ? 'border-blue-600 bg-blue-50 dark:bg-blue-900/20' : 'border-gray-200 dark:border-slate-700 hover:border-blue-300'}`}>
                  <span className="block font-semibold text-gray-800 dark:text-slate-200">{p.name}</span>
                  <span className="text-sm text-gray-500 dark:text-slate-400">{Number(p.monthlyPrice) > 0 ? `₹${Number(p.monthlyPrice).toLocaleString('en-IN')}/mo` : 'On request'}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label className={label} htmlFor="r-pw">Password *</label>
              <PasswordInput id="r-pw" required minLength={8} value={form.password} onChange={(e) => set({ password: e.target.value })} className={input} /></div>
            <div><label className={label} htmlFor="r-pw2">Confirm password *</label>
              <PasswordInput id="r-pw2" required value={form.confirmPassword} onChange={(e) => set({ confirmPassword: e.target.value })} className={input} /></div>
          </div>
          <label className="flex items-start gap-2 text-sm text-gray-600 dark:text-slate-300">
            <input type="checkbox" checked={form.terms} onChange={(e) => set({ terms: e.target.checked })} className="mt-0.5 w-4 h-4 accent-blue-600" />
            <span>I agree to the <Link href="/legal/terms" className="text-blue-600 hover:underline">Terms of Service</Link> and <Link href="/legal/privacy" className="text-blue-600 hover:underline">Privacy Policy</Link>.</span>
          </label>
          <input type="text" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => set({ website: e.target.value })} className="hidden" aria-hidden="true" />
        </div>
      )}

      <Status ok={state.ok} message={state.message} />

      <div className="flex items-center justify-between">
        <button type="button" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}
          className="flex items-center gap-1 px-5 py-3 text-base font-medium text-gray-600 dark:text-slate-300 disabled:opacity-40">
          <FiChevronLeft /> Back
        </button>
        {step < STEPS.length - 1 ? (
          <button type="button" onClick={next} className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white text-base font-semibold rounded-xl transition-all shadow-lg hover:shadow-blue-500/25">
            Continue <FiChevronRight />
          </button>
        ) : (
          <button type="submit" disabled={sending} className={primaryBtn}>{sending ? 'Submitting…' : 'Submit registration'}</button>
        )}
      </div>
    </form>
  );
}

interface Ticket { id: string; subject: string; status: string; priority: string; createdAt: string }

export function SupportTicketPanel() {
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
      <div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-2xl p-5">
        <p className="text-sm text-gray-600 dark:text-slate-300">Sign in with your company account to raise a support ticket and track it.</p>
        <Link href="/login" className="inline-block mt-3 px-4 py-2 text-sm font-semibold bg-blue-600 text-white rounded-lg">Company Login</Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-2xl p-5 space-y-3">
        <h3 className="font-semibold text-gray-800 dark:text-slate-200">Raise a support ticket</h3>
        <input required maxLength={200} placeholder="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className={input} />
        <textarea required rows={4} maxLength={4000} placeholder="Describe the issue" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={input} />
        <select aria-label="Priority" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className={input}>
          {['LOW', 'NORMAL', 'HIGH', 'URGENT'].map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <Status ok={state.ok} message={state.message} />
        <button type="submit" className={primaryBtn}>Create ticket</button>
      </form>

      <div className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-2xl overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-100 dark:border-slate-700 font-semibold text-sm text-gray-800 dark:text-slate-200">My tickets</div>
        {tickets.length === 0 ? <p className="px-5 py-6 text-sm text-gray-400">No tickets yet.</p> : (
          <ul className="divide-y divide-gray-100 dark:divide-slate-700">
            {tickets.map((t) => (
              <li key={t.id} className="px-5 py-3 flex items-center gap-3 text-sm">
                <span className="text-gray-800 dark:text-slate-200 truncate">{t.subject}</span>
                <span className="ml-auto px-2 py-0.5 rounded-full text-[11px] font-semibold bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300">{t.status}</span>
                <span className="text-xs text-gray-400">{new Date(t.createdAt).toLocaleDateString('en-IN')}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
