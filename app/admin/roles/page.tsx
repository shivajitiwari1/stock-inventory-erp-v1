'use client';
import PageLoader, { useInitialPageLoading } from '@/components/PageLoader';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FiCheckSquare, FiGrid, FiLock, FiPlus, FiSave, FiShield, FiUsers, FiX } from 'react-icons/fi';

interface RoleRow {
  id: string; name: string; key: string; description: string | null;
  isSystem: boolean; isAdmin: boolean;
  permissions: Record<string, Record<string, boolean>>;
}

const MODULES = [
  'dashboard', 'products', 'inventory', 'warehouses', 'suppliers', 'contractors',
  'stock-management', 'stock-issues', 'stock-transfers', 'supply-receipts', 'users',
  'notifications', 'audit-logs', 'reports', 'alerts', 'dmr', 'mreq', 'pr', 'po',
  'grn', 'gate-entry', 'approvals', 'rfq', 'settings',
];
const ACTIONS = ['view', 'add', 'edit', 'approve', 'delete'] as const;

const input = 'w-full px-3.5 py-2 text-sm rounded-xl border border-gray-200 bg-white text-gray-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500 dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100';

const pretty = (value: string) =>
  value.split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');

export default function RolesPage() {
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const initialLoading = useInitialPageLoading(loading);
  const [selected, setSelected] = useState<RoleRow | null>(null);
  const [draftPerms, setDraftPerms] = useState<Record<string, Record<string, boolean>>>({});
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', description: '' });
  const selectedRef = useRef<RoleRow | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/roles');
      const data = await res.json();
      if (res.ok) {
        const list: RoleRow[] = Array.isArray(data) ? data : [];
        setRoles(list);
        if (!selectedRef.current && list.length) {
          const first = list.find(r => !r.isAdmin) ?? list[0];
          selectedRef.current = first;
          setSelected(first);
          setDraftPerms(JSON.parse(JSON.stringify(first.permissions ?? {})));
        }
      } else setMessage(data.error ?? 'Failed to load roles');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openRole = (role: RoleRow) => {
    selectedRef.current = role;
    setSelected(role);
    setDraftPerms(JSON.parse(JSON.stringify(role.permissions ?? {})));
    setMessage('');
  };

  const toggle = (module: string, action: string) => {
    setDraftPerms((prev) => {
      const next = { ...prev, [module]: { ...(prev[module] ?? {}) } };
      next[module][action] = !next[module][action];
      if (action === 'view' && !next[module][action]) {
        for (const a of ACTIONS) next[module][a] = false;
      }
      if (action !== 'view' && next[module][action]) next[module].view = true;
      return next;
    });
  };

  const toggleModule = (module: string) => {
    setDraftPerms((prev) => {
      const allOn = ACTIONS.every(a => prev[module]?.[a]);
      const next = { ...prev, [module]: {} as Record<string, boolean> };
      for (const a of ACTIONS) next[module][a] = !allOn;
      return next;
    });
  };

  const save = async () => {
    if (!selected) return;
    setMessage('');
    const res = await fetch(`/api/roles/${selected.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ permissions: draftPerms }),
    });
    const data = await res.json();
    setMessage(res.ok ? 'Permissions saved' : (data.error ?? 'Save failed'));
    if (res.ok) { load(); setSelected({ ...selected, permissions: draftPerms }); }
  };

  const createRole = async () => {
    setMessage('');
    const res = await fetch('/api/roles', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: form.name, description: form.description, permissions: {} }),
    });
    const data = await res.json();
    if (!res.ok) { setMessage(data.error ?? 'Create failed'); return; }
    setMessage('Role created');
    setShowCreate(false);
    setForm({ name: '', description: '' });
    setSelected(null);
    load();
  };

  const adminRoles = roles.filter(r => r.isAdmin).length;
  const systemRoles = roles.filter(r => r.isSystem).length;
  const customRoles = roles.length - systemRoles;
  const enabledModules = selected ? (selected.isAdmin ? MODULES.length : MODULES.filter(m => Object.values(draftPerms[m] ?? {}).some(Boolean)).length) : 0;
  const totalGrants = selected ? (selected.isAdmin ? MODULES.length * ACTIONS.length : MODULES.reduce((sum, m) => sum + ACTIONS.filter(a => draftPerms[m]?.[a]).length, 0)) : 0;

  if (initialLoading) return <PageLoader />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="erp-eyebrow"><FiShield className="h-3.5 w-3.5" /> Access Control</p>
          <h1 className="erp-page-title">Roles &amp; Permissions</h1>
          <p className="erp-page-sub">Module and action permissions per role. The server enforces these on every request.</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="flex shrink-0 items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg hover:bg-blue-700">
          <FiPlus /> New Role
        </button>
      </div>

      {/* KPI strip */}
      <div className="erp-kpi-grid">
        <div className="erp-kpi erp-kpi-blue">
          <div className="erp-kpi-copy">
            <p className="erp-kpi-label">Total Roles</p>
            <p className="erp-kpi-value">{roles.length}</p>
            <p className="erp-kpi-sub">{customRoles} custom · {systemRoles} system</p>
          </div>
          <div className="erp-kpi-icon"><FiGrid className="h-6 w-6" /></div>
        </div>
        <div className="erp-kpi erp-kpi-red">
          <div className="erp-kpi-copy">
            <p className="erp-kpi-label">Full Access</p>
            <p className="erp-kpi-value">{adminRoles}</p>
            <p className="erp-kpi-sub">Bypass permission checks</p>
          </div>
          <div className="erp-kpi-icon"><FiLock className="h-6 w-6" /></div>
        </div>
        <div className="erp-kpi erp-kpi-violet">
          <div className="erp-kpi-copy">
            <p className="erp-kpi-label">Modules Enabled</p>
            <p className="erp-kpi-value">{enabledModules}</p>
            <p className="erp-kpi-sub">of {MODULES.length} in selected role</p>
          </div>
          <div className="erp-kpi-icon"><FiCheckSquare className="h-6 w-6" /></div>
        </div>
        <div className="erp-kpi erp-kpi-green">
          <div className="erp-kpi-copy">
            <p className="erp-kpi-label">Granted Actions</p>
            <p className="erp-kpi-value">{totalGrants}</p>
            <p className="erp-kpi-sub">Across all modules</p>
          </div>
          <div className="erp-kpi-icon"><FiUsers className="h-6 w-6" /></div>
        </div>
      </div>

      {message && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-700 dark:border-blue-400/25 dark:bg-blue-500/10 dark:text-blue-300">
          <span>{message}</span>
          <button aria-label="Dismiss message" onClick={() => setMessage('')} className="shrink-0 opacity-70 hover:opacity-100"><FiX className="h-4 w-4" /></button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className="erp-panel self-start">
          <div className="erp-panel-head" style={{ padding: '14px 16px' }}>
            <h2 className="erp-panel-title">Roles</h2>
            <span className="erp-chip">{roles.length}</span>
          </div>
          {loading ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2].map(i => <div key={i} className="h-12 animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.06]" />)}
            </div>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-white/[0.06]">
              {roles.map((r) => {
                const active = selected?.id === r.id;
                return (
                  <li key={r.id}>
                    <button onClick={() => openRole(r)}
                      className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors ${active ? 'bg-blue-50 dark:bg-blue-500/10' : 'hover:bg-gray-50 dark:hover:bg-white/[0.04]'}`}>
                      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border text-xs font-bold ${active ? 'border-blue-500/25 bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-[0_6px_14px_-6px_rgba(59,130,246,0.8)]' : 'border-gray-200 bg-gray-50 text-gray-500 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-400'}`}>
                        {r.name.charAt(0).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-gray-800 dark:text-slate-200">{r.name}</span>
                        <span className="block truncate text-[11px] text-gray-400 dark:text-slate-500">{r.key}{r.isSystem ? ' · system' : ''}{r.isAdmin ? ' · admin' : ''}</span>
                      </span>
                      {r.isAdmin && <span className="erp-pill erp-pill-bad shrink-0">Admin</span>}
                    </button>
                  </li>
                );
              })}
              {roles.length === 0 && <li className="px-4 py-6 text-center text-sm text-gray-400">No roles yet.</li>}
            </ul>
          )}
        </div>

        <div className="erp-panel min-w-0">
          {!selected ? (
            <div className="erp-empty">
              <div className="erp-empty-icon"><FiShield className="h-5 w-5" /></div>
              <p className="erp-empty-title">Select a role</p>
              <p className="erp-empty-text">Choose a role on the left to review and edit its module permissions.</p>
            </div>
          ) : (
            <>
              <div className="erp-panel-head">
                <div className="min-w-0">
                  <h2 className="erp-panel-title">{selected.name}</h2>
                  <p className="erp-panel-sub">{selected.description ?? selected.key}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="erp-chip"><strong>{enabledModules}</strong>/{MODULES.length} modules</span>
                  {!selected.isAdmin && (
                    <button onClick={save} className="flex items-center gap-2 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-md hover:bg-blue-700">
                      <FiSave /> Save permissions
                    </button>
                  )}
                </div>
              </div>
              {selected.isAdmin ? (
                <div className="erp-empty">
                  <div className="erp-empty-icon"><FiLock className="h-5 w-5" /></div>
                  <p className="erp-empty-title">Full access role</p>
                  <p className="erp-empty-text">Admin roles bypass permission checks and always have access to every module and action.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr>
                        <th className="px-4 py-3 text-left">Module</th>
                        {ACTIONS.map((a) => <th key={a} className="px-3 py-3 text-center">{a}</th>)}
                        <th className="px-3 py-3 text-center">All</th>
                      </tr>
                    </thead>
                    <tbody>
                      {MODULES.map((m) => {
                        const allOn = ACTIONS.every(a => draftPerms[m]?.[a]);
                        const someOn = ACTIONS.some(a => draftPerms[m]?.[a]);
                        return (
                          <tr key={m}>
                            <td className="px-4 py-2">
                              <div className="flex items-center gap-2 font-medium text-gray-700 dark:text-slate-300">
                                <span className={`h-1.5 w-1.5 rounded-full ${someOn ? 'bg-blue-500' : 'bg-gray-300 dark:bg-white/20'}`} />
                                {pretty(m)}
                              </div>
                            </td>
                            {ACTIONS.map((a) => (
                              <td key={a} className="px-3 py-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => toggle(m, a)}
                                  aria-pressed={Boolean(draftPerms[m]?.[a])}
                                  className={`mx-auto grid h-5 w-5 place-items-center rounded-md border-2 transition-colors ${draftPerms[m]?.[a] ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300 hover:border-blue-400 dark:border-slate-500'}`}
                                >
                                  {draftPerms[m]?.[a] && <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
                                </button>
                              </td>
                            ))}
                            <td className="px-3 py-2 text-center">
                              <button type="button" onClick={() => toggleModule(m)} title={allOn ? 'Clear module' : 'Grant all actions'}
                                className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${allOn ? 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300' : 'bg-gray-100 text-gray-500 hover:bg-gray-200 dark:bg-white/[0.06] dark:text-slate-400 dark:hover:bg-white/[0.1]'}`}>
                                {allOn ? 'Clear' : 'All'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm" onClick={() => setShowCreate(false)}>
          <div className="w-full max-w-md space-y-3 rounded-2xl border border-gray-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-gradient-to-b dark:from-[#142137] dark:to-[#0e192b]" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-lg font-bold text-gray-900 dark:text-slate-100">New Role</h2>
              <button aria-label="Close" onClick={() => setShowCreate(false)} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 dark:hover:bg-white/10"><FiX className="h-5 w-5" /></button>
            </div>
            <input placeholder="Role name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={input} />
            <input placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={input} />
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setShowCreate(false)} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.05]">Cancel</button>
              <button onClick={createRole} disabled={!form.name.trim()} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">Create</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
