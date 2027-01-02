'use client';
import PageLoader from '@/components/PageLoader';

import { useEffect, useState } from 'react';
import { FiPlus, FiEdit, FiTrash2, FiSearch, FiX, FiLoader, FiClock } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';
import HistoryPanel from '@/components/HistoryPanel';

interface Contractor {
  id: string;
  name: string;
  phone: string;
  role: 'Contractor' | 'Daily Worker';
  company: string;
  createdAt: string;
  gstNo?: string;
  panNo?: string;
  sacCode?: string;
  code?: string;
  category?: string;
  email?: string;
  state?: string;
  address?: string;
  taxProfileId?: string;
  paymentTermsId?: string;
  departmentId?: string;
  projectId?: string;
  bankAccountName?: string;
  bankAccountNo?: string;
  bankIfsc?: string;
  bankName?: string;
  status?: string;
}

const ROLES = ['Contractor', 'Daily Worker'] as const;
const CATEGORIES: { value: string; label: string }[] = [
  { value: 'CIVIL', label: 'Civil Contractor' },
  { value: 'LABOUR', label: 'Labour Contractor' },
  { value: 'ELECTRICAL', label: 'Electrical Contractor' },
  { value: 'PLUMBING', label: 'Plumbing Contractor' },
  { value: 'FINISHING', label: 'Finishing Contractor' },
  { value: 'MACHINERY', label: 'Machinery Contractor' },
  { value: 'OTHER', label: 'Other Service Contractor' },
];

const roleBadge = (role: string) =>
  role === 'Contractor'
    ? 'bg-green-100 text-green-700'
    : 'bg-blue-100 text-blue-700';

const CACHE_KEY = 'erp-contractors';

function readCache<T>(): T[] | null {
  try {
    const raw = null as string|null;
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function writeCache<T>(list: T[]) {
  try { void list; } catch {}
}

export default function ContractorsPage() {
  const [contractors, setContractors] = useState<Contractor[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Contractor | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortKey, setSortKey] = useState('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [historyTarget, setHistoryTarget] = useState<{ id: string; name: string } | null>(null);
  const [lookups, setLookups] = useState<{ taxes: any[]; terms: any[]; departments: any[]; projects: any[] }>({ taxes: [], terms: [], departments: [], projects: [] });
  const { canDo } = useAuth();

  useEffect(() => {
    Promise.allSettled([
      fetch('/api/tax-rates').then(r => r.ok ? r.json() : []),
      fetch('/api/masters/payment-terms').then(r => r.ok ? r.json() : []),
      fetch('/api/masters/departments').then(r => r.ok ? r.json() : []),
      fetch('/api/projects/context').then(r => r.ok ? r.json() : {}),
    ]).then(([taxes, terms, departments, projects]) => {
      setLookups({
        taxes: taxes.status === 'fulfilled' && Array.isArray(taxes.value) ? taxes.value : [],
        terms: terms.status === 'fulfilled' && Array.isArray(terms.value) ? terms.value : [],
        departments: departments.status === 'fulfilled' && Array.isArray(departments.value) ? departments.value : [],
        projects: projects.status === 'fulfilled' && Array.isArray((projects.value as any)?.projects) ? (projects.value as any).projects : [],
      });
    });
  }, []);

  useEffect(() => {
    const cached = readCache<Contractor>();
    if (cached) {
      setContractors(cached);
      setLoading(false);
    }
    fetch('/api/contractors')
      .then(r => r.json())
      .then(data => {
        const list = Array.isArray(data) ? data : [];
        setContractors(list);
        writeCache(list);
      })
      .catch(error => {
        console.error('Failed to fetch contractors:', error);
      })
      .finally(() => setLoading(false));
  }, []);

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this contractor?')) return;
    setError(null);
    setDeletingId(id);
    const previous = contractors;
    const updated = contractors.filter(c => c.id !== id);
    setContractors(updated);
    writeCache(updated);
    try {
      const res = await fetch(`/api/contractors/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Failed to delete. Please try again.');
    } catch (err) {
      setContractors(previous);
      writeCache(previous);
      setError(err instanceof Error ? err.message : 'Failed to delete. Please try again.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  const filtered = contractors
    .filter(c => ['name', 'phone', 'role', 'company', 'gstNo', 'panNo'].some(f => String((c as any)[f] ?? '').toLowerCase().includes(searchTerm.toLowerCase())))
    .sort((a, b) => {
      if (!sortKey) return 0;
      const av = String((a as any)[sortKey] ?? '');
      const bv = String((b as any)[sortKey] ?? '');
      return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
    });

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="erp-page-title">Contractors & Workers</h1>
          <p className="mt-2 text-gray-600 dark:text-slate-400">Manage contractors and daily workers for stock issuance.</p>
        </div>
        {canDo('contractors', 'add') && (
        <button
          onClick={() => { setEditing(null); setShowModal(true); }}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 flex items-center space-x-2 shrink-0"
        >
          <FiPlus className="w-4 h-4" />
          <span>Add Contractor</span>
        </button>
        )}
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 rounded-lg px-4 py-3 text-sm">
          <span>{error}</span>
          <button aria-label="Dismiss message" onClick={() => setError(null)} className="shrink-0 text-red-500 hover:text-red-700">
            <FiX className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="bg-white dark:bg-slate-800 rounded-lg shadow-md p-6">
        <div className="relative">
          <FiSearch className="absolute left-3 top-3 text-gray-400 w-4 h-4" />
          <input
            type="text"
            placeholder="Search by name, phone, role, or company..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100"
          />
        </div>
      </div>

      <div className="rounded-xl bg-white dark:bg-slate-800 shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-slate-700">
            <thead className="bg-gray-50 dark:bg-slate-700">
              <tr>
                <th onClick={() => handleSort('name')} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Name {sortKey === 'name' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('phone')} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide hidden sm:table-cell cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Phone {sortKey === 'phone' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('role')} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Role {sortKey === 'role' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('company')} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide hidden md:table-cell cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Company {sortKey === 'company' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white dark:bg-slate-800 divide-y divide-gray-200 dark:divide-slate-700">
              {filtered.length === 0 && (
                <tr><td colSpan={5} className="px-6 py-10 text-center text-gray-400">No contractors found.</td></tr>
              )}
              {filtered.map(c => (
                <tr key={c.id} className="hover:bg-gray-50 dark:hover:bg-slate-700">
                  <td className="px-6 py-4 text-sm font-medium text-gray-900 dark:text-slate-100">
                    <button onClick={() => setHistoryTarget({ id: c.id, name: c.name })} className="hover:text-blue-600 hover:underline text-left">
                      {c.name}
                    </button>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-500 dark:text-slate-400 hidden sm:table-cell">{c.phone}</td>
                  <td className="px-6 py-4 text-sm">
                    <span className={`rounded-full px-2 py-1 text-xs font-semibold ${roleBadge(c.role)}`}>{c.role}</span>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-500 dark:text-slate-400 hidden md:table-cell">{c.company || '—'}</td>
                  <td className="px-6 py-4 text-sm space-x-2">
                    {canDo('contractors', 'edit') && (
                    <button aria-label="Edit" onClick={() => { setEditing(c); setShowModal(true); }} className="text-blue-600 hover:text-blue-800 inline-block">
                      <FiEdit className="w-4 h-4" />
                    </button>
                    )}
                    {canDo('contractors', 'delete') && (
                    <button
                      aria-label="Delete"
                      onClick={() => handleDelete(c.id)}
                      disabled={!!deletingId}
                      className="text-red-600 hover:text-red-800 disabled:opacity-40 disabled:cursor-not-allowed inline-block"
                    >
                      {deletingId === c.id
                        ? <FiLoader className="w-4 h-4 animate-spin" />
                        : <FiTrash2 className="w-4 h-4" />}
                    </button>
                    )}
                    <button
                      onClick={() => setHistoryTarget({ id: c.id, name: c.name })}
                      className="text-purple-500 hover:text-purple-700 inline-block"
                      title="View History"
                    >
                      <FiClock className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <ContractorModal
          contractor={editing}
          lookups={lookups}
          onClose={() => { setShowModal(false); setEditing(null); }}
          onSave={saved => {
            setContractors(prev => {
              const updated = editing
                ? prev.map(c => c.id === saved.id ? saved : c)
                : [...prev, saved];
              writeCache(updated);
              return updated;
            });
            setShowModal(false);
            setEditing(null);
          }}
        />
      )}
      {historyTarget && (
        <HistoryPanel
          entityType="contractor"
          entityId={historyTarget.id}
          entityName={historyTarget.name}
          onClose={() => setHistoryTarget(null)}
        />
      )}
    </div>
  );
}

function ContractorModal({ contractor, lookups = { taxes: [], terms: [], departments: [], projects: [] }, onClose, onSave }: { contractor: Contractor | null; lookups?: { taxes: any[]; terms: any[]; departments: any[]; projects: any[] }; onClose: () => void; onSave: (c: Contractor) => void }) {
  const [form, setForm] = useState({
    name: contractor?.name || '',
    phone: contractor?.phone || '',
    role: contractor?.role || 'Contractor',
    company: contractor?.company || '',
    gstNo: contractor?.gstNo || '',
    panNo: contractor?.panNo || '',
    sacCode: contractor?.sacCode || '',
    code: contractor?.code || '',
    category: contractor?.category || 'OTHER',
    email: contractor?.email || '',
    state: contractor?.state || '',
    address: contractor?.address || '',
    taxProfileId: contractor?.taxProfileId || '',
    paymentTermsId: contractor?.paymentTermsId || '',
    departmentId: contractor?.departmentId || '',
    projectId: contractor?.projectId || '',
    bankAccountName: contractor?.bankAccountName || '',
    bankAccountNo: contractor?.bankAccountNo || '',
    bankIfsc: contractor?.bankIfsc || '',
    bankName: contractor?.bankName || '',
    status: contractor?.status || 'ACTIVE',
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    try {
      const url = contractor ? `/api/contractors/${contractor.id}` : '/api/contractors';
      const method = contractor ? 'PUT' : 'POST';
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      const data = await res.json().catch(() => null);
      if (res.ok) onSave(data);
      else setSaveError((data && data.error) || `Failed to save contractor (${res.status})`);
    } catch (error) {
      console.error('Failed to save contractor:', error);
      setSaveError('Failed to save contractor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-md p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100">{contractor ? 'Edit' : 'Add'} Contractor / Worker</h2>
          <button aria-label="Close" type="button" onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-slate-300 dark:hover:bg-slate-700 transition-colors">
            <FiX className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Full Name *</label>
            <input type="text" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required
              className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Phone Number *</label>
            <input type="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} required
              className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Role *</label>
            <select aria-label="Role" value={form.role} onChange={e => setForm({ ...form, role: e.target.value as 'Contractor' | 'Daily Worker' })}
              className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100">
              {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">
              Company Name {form.role === 'Daily Worker' && <span className="text-gray-400 text-xs">(optional)</span>}
            </label>
            <input type="text" value={form.company} onChange={e => setForm({ ...form, company: e.target.value })}
              required={form.role === 'Contractor'}
              className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">GST No</label>
            <input type="text" maxLength={15} placeholder="e.g. 27AAAAA0000A1Z5" value={form.gstNo}
              onChange={e => setForm({ ...form, gstNo: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">PAN No</label>
            <input type="text" maxLength={10} placeholder="e.g. ABCDE1234F" value={form.panNo}
              onChange={e => setForm({ ...form, panNo: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">SAC Code (service classification)</label>
            <input type="text" maxLength={12} placeholder="e.g. 9954" value={form.sacCode}
              onChange={e => setForm({ ...form, sacCode: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Contractor Code</label>
              <input type="text" value={form.code} onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Contractor Category</label>
              <select aria-label="Category" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100">
                {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Email</label>
              <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">State</label>
              <input type="text" value={form.state} onChange={e => setForm({ ...form, state: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Default Tax Profile</label>
              <select aria-label="Tax profile" value={form.taxProfileId} onChange={e => setForm({ ...form, taxProfileId: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100">
                <option value="">None</option>
                {lookups.taxes.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.ratePercent}%)</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Default Payment Terms</label>
              <select aria-label="Payment terms" value={form.paymentTermsId} onChange={e => setForm({ ...form, paymentTermsId: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100">
                <option value="">None</option>
                {lookups.terms.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.days ?? 0} days)</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Department</label>
              <select aria-label="Department" value={form.departmentId} onChange={e => setForm({ ...form, departmentId: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100">
                <option value="">None</option>
                {lookups.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Permitted Project</label>
              <select aria-label="Project" value={form.projectId} onChange={e => setForm({ ...form, projectId: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100">
                <option value="">All projects</option>
                {lookups.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Status</label>
              <select aria-label="Status" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100">
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Address</label>
            <textarea rows={2} value={form.address} onChange={e => setForm({ ...form, address: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100" />
          </div>
          <fieldset className="border border-gray-200 dark:border-slate-600 rounded-lg p-4">
            <legend className="px-2 text-sm font-semibold text-gray-700 dark:text-slate-300">Authorized Bank Details</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input type="text" placeholder="Account holder name" value={form.bankAccountName} onChange={e => setForm({ ...form, bankAccountName: e.target.value })} className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100" />
              <input type="text" placeholder="Account number" value={form.bankAccountNo} onChange={e => setForm({ ...form, bankAccountNo: e.target.value })} className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100" />
              <input type="text" placeholder="IFSC" maxLength={11} value={form.bankIfsc} onChange={e => setForm({ ...form, bankIfsc: e.target.value.toUpperCase() })} className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100" />
              <input type="text" placeholder="Bank name" value={form.bankName} onChange={e => setForm({ ...form, bankName: e.target.value })} className="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100" />
            </div>
          </fieldset>
          {saveError && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{saveError}</div>}
          <div className="flex space-x-3 pt-2">
            <button type="submit" disabled={saving}
              className="flex-1 bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Saving...' : contractor ? 'Update' : 'Add'} Contractor
            </button>
            <button type="button" onClick={onClose} className="flex-1 bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 py-2 rounded-lg hover:bg-gray-300 dark:hover:bg-slate-600">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
