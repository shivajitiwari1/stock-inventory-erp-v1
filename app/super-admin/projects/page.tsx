'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, ClipboardList, Clock, FolderKanban } from 'lucide-react';
import PlatformShell from '@/components/PlatformShell';
import { Badge, KpiCard } from '@/components/PlatformPanel';

interface Company { id: string; name: string; code: string; status: string }
interface Req {
  id: string; referenceNo: string; projectName: string; projectCode: string | null; status: string;
  billingCycle: string | null; baseAmount: string; discountAmount: string; taxPercent: string | null; taxAmount: string;
  totalPayable: string; paymentStatus: string; paymentReference: string | null; quotationNotes: string | null;
  validUntil: string | null; rejectionReason: string | null; requestedByName: string | null; createdAt: string;
}
interface Project { id: string; code: string; name: string; status: string; isDefault: number; managerName: string | null }
type Loaded = { companyId: string; requests: Req[]; projects: Project[] };

const API = '/api/platform/project-requests';
const CLOSED = ['ACTIVE', 'REJECTED', 'CANCELLED'];
const money = (v: unknown) => '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const words = (v: string) => v.replace(/_/g, ' ');
const when = (v: string | null) => (v ? new Date(v.includes('T') ? v : v.replace(' ', 'T') + 'Z').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

async function call(url: string, init?: RequestInit) {
  const res = await fetch(url, { cache: 'no-store', ...init });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) location.replace('/super-admin/login');
  if (!res.ok) throw new Error(typeof body.error === 'string' ? body.error : 'Request failed');
  return body;
}

export default function SuperAdminProjectsPage() {
  const [companies, setCompanies] = useState<Company[]>();
  const [companyId, setCompanyId] = useState('');
  const [data, setData] = useState<Loaded>();
  const [who, setWho] = useState('Platform administrator');
  const [csrf, setCsrf] = useState('');
  const [nonce, setNonce] = useState(0);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [dialogError, setDialogError] = useState('');
  const [selected, setSelected] = useState<Req | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const fail = useCallback((e: unknown) => setError(e instanceof Error ? e.message : 'Request failed'), []);

  useEffect(() => {
    let on = true;
    call(API).then((d) => {
      if (!on) return;
      setCompanies(d.companies ?? []); setCsrf(d.csrf ?? ''); setWho(d.actor || 'Platform administrator');
      setCompanyId((current) => current || d.companies?.[0]?.id || '');
    }).catch((e) => { if (on) { setCompanies([]); fail(e); } });
    return () => { on = false; };
  }, [fail]);

  useEffect(() => {
    if (!companyId) return;
    let on = true;
    call(`${API}?companyId=${encodeURIComponent(companyId)}`)
      .then((d) => { if (on) { setData({ companyId, requests: d.requests ?? [], projects: d.projects ?? [] }); setError(''); } })
      .catch((e) => { if (on) fail(e); });
    return () => { on = false; };
  }, [companyId, nonce, fail]);

  useEffect(() => { if (selected) dialog.current?.showModal(); }, [selected]);

  async function act(action: string, extra: Record<string, unknown> = {}) {
    if (!selected) return;
    setBusy(action); setDialogError(''); setMessage('');
    try {
      const d = await call(API, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-erp-csrf': csrf },
        body: JSON.stringify({ companyId, requestId: selected.id, action, ...extra }),
      });
      setMessage(`${selected.referenceNo} is now ${words(String(d.status ?? 'updated')).toLowerCase()}.`);
      dialog.current?.close();
      setNonce((n) => n + 1);
    } catch (e) {
      setDialogError(e instanceof Error ? e.message : 'Request failed');
    } finally { setBusy(''); }
  }

  async function logout() {
    try { await call('/api/platform/logout', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-erp-csrf': csrf }, body: '{}' }); location.replace('/super-admin/login'); } catch (e) { fail(e); }
  }

  const shown = data?.companyId === companyId ? data : undefined;
  const requests = shown?.requests ?? [];
  const projects = shown?.projects ?? [];
  const open = requests.filter((r) => !CLOSED.includes(r.status)).length;
  const status = selected?.status ?? '';
  const canQuote = ['REQUESTED', 'UNDER_REVIEW', 'QUOTATION_SENT'].includes(status);

  return (
    <PlatformShell page="projects" heading="Project Requests" loading={!companies} who={who} onLogout={logout}
      trail={<span>Project Requests</span>}
      lede="Companies ask for extra projects here. Send a quotation, verify the payment, then activate the project."
      actions={<button onClick={() => setNonce((n) => n + 1)} disabled={!companyId}>Refresh</button>}>
      {error && <div role="alert" className="notice error"><p>{error}</p><div className="row"><button onClick={() => { setError(''); setNonce((n) => n + 1); }}>Retry</button></div></div>}
      {message && <div role="status" className="notice"><p>{message}</p><div className="row"><button onClick={() => setMessage('')}>Dismiss</button></div></div>}

      <div className="toolbar">
        <label style={{ maxWidth: 420 }}>Company
          <select value={companyId} onChange={(e) => { setCompanyId(e.target.value); setMessage(''); }}>
            {!companies?.length && <option value="">No companies</option>}
            {companies?.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
          </select>
        </label>
      </div>

      <div className="kpi-grid">
        <KpiCard tone="amber" label="Open requests" value={shown ? String(open) : '—'} sub="Waiting for a next step" icon={Clock} />
        <KpiCard tone="blue" label="All requests" value={shown ? String(requests.length) : '—'} sub="Including closed" icon={ClipboardList} />
        <KpiCard tone="green" label="Active projects" value={shown ? String(projects.filter((p) => p.status === 'ACTIVE').length) : '—'} sub="In use by this company" icon={CheckCircle2} />
        <KpiCard tone="blue" label="All projects" value={shown ? String(projects.length) : '—'} sub="Including inactive" icon={FolderKanban} />
      </div>

      <section className="panel">
        <div className="panel-head"><h2>Requests</h2></div>
        {!requests.length ? <div className="empty"><strong>{shown || !companyId ? 'No project requests' : error ? 'Not loaded' : 'Loading…'}</strong>{shown && <span>This company has not asked for an extra project.</span>}</div>
          : <div className="scroll"><table>
            <thead><tr><th>Reference</th><th>Project</th><th>Status</th><th>Billing</th><th style={{ textAlign: 'right' }}>Quoted total</th><th>Payment</th><th>Requested</th><th>Action</th></tr></thead>
            <tbody>{requests.map((r) => (
              <tr key={r.id}>
                <td style={{ whiteSpace: 'nowrap' }}>{r.referenceNo}</td>
                <td><b>{r.projectName}</b>{r.projectCode && <><br /><small>{r.projectCode}</small></>}</td>
                <td><Badge value={words(r.status)} />{r.rejectionReason && <><br /><small>{r.rejectionReason}</small></>}</td>
                <td>{r.billingCycle ? words(r.billingCycle) : '—'}{r.validUntil && <><br /><small>Valid until {when(r.validUntil)}</small></>}</td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{Number(r.totalPayable) > 0 ? money(r.totalPayable) : '—'}</td>
                {/* A closed request with no payment is not waiting for one. */}
                <td>{r.paymentStatus !== 'VERIFIED' && ['REJECTED', 'CANCELLED'].includes(r.status) ? '—' : <Badge value={r.paymentStatus} />}{r.paymentReference && <><br /><small>{r.paymentReference}</small></>}</td>
                <td>{when(r.createdAt)}{r.requestedByName && <><br /><small>{r.requestedByName}</small></>}</td>
                <td><div className="row"><button aria-label={`${CLOSED.includes(r.status) ? 'View' : 'Review'} ${r.referenceNo}`} onClick={() => { setDialogError(''); setSelected(r); }}>{CLOSED.includes(r.status) ? 'View' : 'Review'}</button></div></td>
              </tr>))}
            </tbody></table></div>}
      </section>

      <section className="panel">
        <div className="panel-head"><h2>Projects</h2></div>
        {!projects.length ? <div className="empty"><strong>{shown || !companyId ? 'No projects' : error ? 'Not loaded' : 'Loading…'}</strong></div>
          : <div className="scroll"><table>
            <thead><tr><th>Project</th><th>Code</th><th>Manager</th><th>Status</th></tr></thead>
            <tbody>{projects.map((p) => <tr key={p.id}><td><b>{p.name}</b>{Number(p.isDefault) ? <> <Badge value="Included" /></> : null}</td><td>{p.code}</td><td>{p.managerName || '—'}</td><td><Badge value={p.status} /></td></tr>)}</tbody>
          </table></div>}
      </section>

      <dialog ref={dialog} aria-labelledby="request-title" onClose={() => setSelected(null)}>{selected && <div key={selected.id}>
        <h2 id="request-title">{selected.projectName}</h2>
        <p>{selected.referenceNo} · requested by {selected.requestedByName || '—'} on {when(selected.createdAt)}</p>
        <div className="meta">
          <Badge value={words(status)} />
          {Number(selected.totalPayable) > 0 && <><span className="meta-chip">Base <b>{money(selected.baseAmount)}</b></span><span className="meta-chip">Discount <b>{money(selected.discountAmount)}</b></span><span className="meta-chip">GST <b>{money(selected.taxAmount)}</b></span><span className="meta-chip">Total <b>{money(selected.totalPayable)}</b></span></>}
        </div>
        {dialogError && <div role="alert" className="notice error"><p>{dialogError}</p></div>}

        {canQuote && <form onSubmit={(e) => { e.preventDefault(); act('quote', Object.fromEntries(new FormData(e.currentTarget))); }}>
          <div className="request-fields">
            <label>Billing cycle<select name="billingCycle" defaultValue={selected.billingCycle || 'MONTHLY'}><option value="MONTHLY">Monthly</option><option value="ANNUAL">Annual</option><option value="ONE_TIME">One-time</option></select></label>
            <label>Valid until<input name="validUntil" type="date" defaultValue={selected.validUntil?.slice(0, 10) || ''} /></label>
            <label>Base charge (₹)<input name="baseAmount" type="number" required min={0} step="0.01" defaultValue={Number(selected.baseAmount) || ''} /></label>
            <label>Discount (₹)<input name="discountAmount" type="number" min={0} step="0.01" defaultValue={Number(selected.discountAmount) || ''} /></label>
            <label>GST %<input name="taxPercent" type="number" required min={0} max={100} step="0.01" defaultValue={status === 'QUOTATION_SENT' ? Number(selected.taxPercent) : 18} /></label>
            <label>Notes<input name="quotationNotes" maxLength={1000} defaultValue={selected.quotationNotes || ''} /></label>
          </div>
          <div className="row"><button className={status === 'QUOTATION_SENT' ? '' : 'primary'} disabled={!!busy}>{busy === 'quote' ? 'Saving…' : status === 'QUOTATION_SENT' ? 'Update quotation' : 'Send quotation'}</button>
            {status === 'QUOTATION_SENT' && <button type="button" className="primary" disabled={!!busy} onClick={() => act('accept-charges')}>Record customer acceptance</button>}</div>
        </form>}
        {['AWAITING_PAYMENT', 'AWAITING_CUSTOMER_ACCEPTANCE'].includes(status) && <form onSubmit={(e) => { e.preventDefault(); act('verify-payment', Object.fromEntries(new FormData(e.currentTarget))); }}>
          <label>Payment reference<input name="paymentReference" required minLength={2} maxLength={120} placeholder="Bank or UPI reference" /></label>
          <button className="primary" disabled={!!busy}>{busy === 'verify-payment' ? 'Saving…' : 'Verify payment'}</button>
        </form>}
        {['PAYMENT_VERIFIED', 'APPROVED'].includes(status) && <button className="primary" disabled={!!busy} onClick={() => act('activate')}>{busy === 'activate' ? 'Activating…' : 'Activate project'}</button>}
        {!CLOSED.includes(status) && <form className="request-reject" onSubmit={(e) => { e.preventDefault(); act('reject', Object.fromEntries(new FormData(e.currentTarget))); }}>
          <label>Reason for rejecting<input name="reason" required minLength={3} maxLength={500} /></label>
          <button className="danger" disabled={!!busy}>{busy === 'reject' ? 'Saving…' : 'Reject request'}</button>
        </form>}
        {selected.rejectionReason && <p>Rejected: {selected.rejectionReason}</p>}
        <div className="dialog-actions"><button type="button" onClick={() => dialog.current?.close()}>Close</button></div>
      </div>}</dialog>
    </PlatformShell>
  );
}
