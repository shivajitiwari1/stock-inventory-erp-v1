'use client';

import PageLoader from '@/components/PageLoader';
import { useEffect, useMemo, useState } from 'react';
import { FiLifeBuoy, FiPlus, FiSearch, FiSend, FiX, FiMessageSquare, FiClock, FiAlertCircle, FiCheckCircle } from 'react-icons/fi';

type Ticket = { id: string; subject: string; description: string; category: string; priority: string; status: string; updatedAt: string };
type Msg = { ticket: string; body: string; created: string };
const inputCls = 'w-full px-3 py-2.5 text-sm border border-gray-200 dark:border-white/10 rounded-xl bg-gray-50 dark:bg-white/[0.04] text-gray-900 dark:text-slate-100 placeholder-gray-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/35 focus:border-blue-400/50';

function StatusPill({ status }: { status: string }) {
  const s = (status || '').toUpperCase();
  const cls = s === 'CLOSED' ? 'erp-pill erp-pill-good' : s === 'OPEN' || s === 'NEW' ? 'erp-pill erp-pill-info' : s === 'PENDING' ? 'erp-pill erp-pill-warn' : 'erp-pill';
  return <span className={cls}>{s === 'CLOSED' ? <FiCheckCircle className='w-3 h-3' /> : <FiClock className='w-3 h-3' />}{status}</span>;
}
function PriorityPill({ priority }: { priority: string }) {
  const p = (priority || '').toUpperCase();
  const cls = p === 'HIGH' ? 'text-red-600 dark:text-red-300 bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-400/20' : p === 'LOW' ? 'text-gray-600 dark:text-slate-300 bg-gray-100 dark:bg-white/[0.05] border-gray-200 dark:border-white/10' : 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-400/20';
  return <span className={'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ' + cls}>{priority}</span>;
}

export default function CompanySupportPage() {
  const [rows, setRows] = useState<Ticket[]>([]);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [replying, setReplying] = useState<string | null>(null);
  const [form, setForm] = useState({ subject: '', category: 'Technical', priority: 'NORMAL', description: '' });

  async function load() {
    try {
      const res = await fetch('/api/support/tickets');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load tickets');
      setRows(Array.isArray(data.rows) ? data.rows : []);
      setMessages(Array.isArray(data.messages) ? data.messages : []);
      setError('');
    } catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  async function createTicket(e: React.FormEvent) {
    e.preventDefault(); setCreating(true); setError(''); setNotice('');
    try {
      const res = await fetch('/api/support/tickets', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(form) });
      const data = await res.json(); if (!res.ok) throw new Error(data.error || 'Failed to create ticket');
      setForm({ subject: '', category: 'Technical', priority: 'NORMAL', description: '' }); setShowCreate(false); setNotice('Support ticket created successfully.'); await load();
    } catch (e) { setError((e as Error).message); } finally { setCreating(false); }
  }
  async function sendReply(ticketId: string, body: string, clear: () => void) {
    if (!body.trim()) return; setReplying(ticketId); setError(''); setNotice('');
    try {
      const res = await fetch('/api/support/tickets', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ticket: ticketId, description: body }) });
      const data = await res.json(); if (!res.ok) throw new Error(data.error || 'Failed to send reply');
      clear(); setNotice('Reply sent.'); await load();
    } catch (e) { setError((e as Error).message); } finally { setReplying(null); }
  }

  const filtered = useMemo(() => { const q = search.trim().toLowerCase(); if (!q) return rows; return rows.filter((r) => [r.subject, r.description, r.category, r.priority, r.status].some((v) => String(v || '').toLowerCase().includes(q))); }, [rows, search]);
  if (loading) return <PageLoader />;

  return (
    <div className='space-y-6'>
      <div className='flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3'>
        <div><h1 className='erp-page-title'>Help &amp; Support</h1><p className='mt-1 text-gray-600 dark:text-slate-400'>Raise support tickets and track responses from the platform team.</p></div>
        <button onClick={() => { setShowCreate(true); setNotice(''); setError(''); }} className='bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 flex items-center gap-2 shrink-0'><FiPlus className='w-4 h-4' /> New Ticket</button>
      </div>
      {error && <div className='flex items-center justify-between gap-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 rounded-lg px-4 py-3 text-sm'><span className='flex items-center gap-2'><FiAlertCircle className='w-4 h-4 shrink-0' />{error}</span><button aria-label="Dismiss message" onClick={() => setError('')} className='shrink-0 text-red-500 hover:text-red-700'><FiX className='w-4 h-4' /></button></div>}
      {notice && <div className='flex items-center justify-between gap-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 text-green-700 dark:text-green-400 rounded-lg px-4 py-3 text-sm'><span className='flex items-center gap-2'><FiCheckCircle className='w-4 h-4 shrink-0' />{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice('')} className='shrink-0 text-green-600 hover:text-green-800'><FiX className='w-4 h-4' /></button></div>}
      <div className='erp-toolbar'><div className='erp-search'><FiSearch /><input type='text' placeholder='Search tickets by subject, status, priority...' value={search} onChange={(e) => setSearch(e.target.value)} className='w-full rounded-xl border border-gray-200 bg-white py-2 text-sm text-gray-900 shadow-sm placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100 dark:placeholder:text-slate-500' /></div>{search && <button onClick={() => setSearch('')} className='erp-chip' style={{ cursor: 'pointer' }}><FiX className='h-3.5 w-3.5' /> Clear</button>}<span className='erp-chip'><strong>{filtered.length}</strong> of {rows.length} {rows.length === 1 ? 'ticket' : 'tickets'}</span></div>
      <div className='erp-panel'>
        <div className='erp-panel-head'><div><h2 className='erp-panel-title'>Support Tickets</h2><p className='erp-panel-sub'>Your requests and replies in one place</p></div><span className='erp-chip'><FiLifeBuoy className='h-3.5 w-3.5' /> <strong>{filtered.length}</strong> {filtered.length === 1 ? 'ticket' : 'tickets'}</span></div>
        {filtered.length === 0 ? <div className='px-6 py-14 text-center'><FiLifeBuoy className='w-10 h-10 text-gray-300 dark:text-slate-600 mx-auto mb-3' /><p className='text-gray-500 dark:text-slate-400 font-medium'>No support tickets found.</p><p className='text-sm text-gray-400 dark:text-slate-500 mt-1'>Create a ticket when you need help from the platform team.</p></div>
          : <div className='divide-y divide-gray-100 dark:divide-white/[0.06]'>{filtered.map((t) => { const thread = messages.filter((m) => m.ticket === t.id); return <TicketCard key={t.id} ticket={t} thread={thread} replying={replying === t.id} onReply={(body, clear) => sendReply(t.id, body, clear)} />; })}</div>}
      </div>
      {showCreate && (
        <div className='fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4' onClick={() => setShowCreate(false)}>
          <div className='bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-lg border border-gray-200 dark:border-white/10' onClick={(e) => e.stopPropagation()}>
            <div className='flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-white/[0.07]'><div><h2 className='text-lg font-bold text-gray-900 dark:text-slate-100'>Create Support Ticket</h2><p className='text-xs text-gray-500 dark:text-slate-400 mt-0.5'>Describe the issue and our team will respond.</p></div><button aria-label="Close" onClick={() => setShowCreate(false)} className='p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-white/10'><FiX className='w-5 h-5' /></button></div>
            <form onSubmit={createTicket} className='p-6 space-y-4'>
              <div><label className='block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1'>Subject *</label><input className={inputCls} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder='Brief summary of the issue' required maxLength={180} /></div>
              <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'><div><label className='block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1'>Category</label><select aria-label="Category" className={inputCls} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}><option>Technical</option><option>Subscription</option><option>Billing</option><option>Data</option><option>Other</option></select></div><div><label className='block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1'>Priority</label><select aria-label="Priority" className={inputCls} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}><option value='NORMAL'>Normal</option><option value='HIGH'>High</option><option value='LOW'>Low</option></select></div></div>
              <div><label className='block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1'>Description *</label><textarea className={inputCls} rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder='Explain the issue, steps to reproduce, and expected behavior.' required maxLength={3000} /></div>
              <div className='flex gap-3 pt-1'><button type='submit' disabled={creating} className='flex-1 bg-blue-600 text-white py-2.5 rounded-xl hover:bg-blue-700 font-semibold disabled:opacity-50'>{creating ? 'Creating...' : 'Create Ticket'}</button><button type='button' onClick={() => setShowCreate(false)} className='flex-1 bg-gray-100 dark:bg-white/[0.06] text-gray-700 dark:text-slate-300 py-2.5 rounded-xl hover:bg-gray-200 dark:hover:bg-white/[0.1] font-semibold border border-gray-200 dark:border-white/10'>Cancel</button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function TicketCard({ ticket, thread, replying, onReply }: { ticket: Ticket; thread: Msg[]; replying: boolean; onReply: (body: string, clear: () => void) => void }) {
  const [reply, setReply] = useState(''); const [open, setOpen] = useState(false);
  return (
    <div className='px-5 py-4'>
      <div className='flex flex-col lg:flex-row lg:items-start justify-between gap-3'><div className='min-w-0 flex-1'><div className='flex flex-wrap items-center gap-2 mb-1.5'><h3 className='text-sm font-semibold text-gray-900 dark:text-slate-100'>{ticket.subject}</h3><StatusPill status={ticket.status} /><PriorityPill priority={ticket.priority} /><span className='text-[11px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-white/[0.05] text-gray-600 dark:text-slate-400 border border-gray-200 dark:border-white/10'>{ticket.category}</span></div><p className='text-sm text-gray-600 dark:text-slate-400 whitespace-pre-wrap'>{ticket.description}</p><div className='mt-2 flex flex-wrap items-center gap-3 text-xs text-gray-400 dark:text-slate-500'><span className='inline-flex items-center gap-1'><FiClock className='w-3.5 h-3.5' />Updated {new Date(ticket.updatedAt).toLocaleString('en-IN')}</span><button onClick={() => setOpen((v) => !v)} className='inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline'><FiMessageSquare className='w-3.5 h-3.5' />{thread.length} {thread.length === 1 ? 'reply' : 'replies'} {open ? '(hide)' : '(view)'}</button></div></div></div>
      {open && <div className='mt-4 pl-0 sm:pl-4 border-l-0 sm:border-l-2 border-gray-100 dark:border-white/[0.06] space-y-3'>
        {thread.length === 0 ? <p className='text-sm text-gray-400 dark:text-slate-500'>No replies yet.</p> : thread.map((m, i) => <div key={`${ticket.id}-${i}`} className='rounded-xl bg-gray-50 dark:bg-white/[0.03] border border-gray-100 dark:border-white/[0.06] px-4 py-3'><p className='text-sm text-gray-700 dark:text-slate-300 whitespace-pre-wrap'>{m.body}</p><p className='mt-1.5 text-[11px] text-gray-400 dark:text-slate-500'>{new Date(m.created).toLocaleString('en-IN')}</p></div>)}
        {ticket.status !== 'CLOSED' && <div className='flex flex-col sm:flex-row gap-2 pt-1'><input value={reply} onChange={(e) => setReply(e.target.value)} placeholder='Write a reply...' className={`${inputCls} flex-1`} maxLength={3000} /><button onClick={() => onReply(reply, () => setReply(''))} disabled={replying || !reply.trim()} className='inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50'><FiSend className='w-4 h-4' />{replying ? 'Sending...' : 'Send Reply'}</button></div>}
      </div>}
    </div>
  );
}
