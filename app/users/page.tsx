'use client';
import PageLoader from '@/components/PageLoader';

import React, { useState, useEffect } from 'react';
import { FiPlus, FiEdit, FiTrash2, FiSearch, FiShield, FiUsers, FiToggleLeft, FiToggleRight, FiX, FiLoader, FiKey } from 'react-icons/fi';
import { useAuth, type UserPermissions } from '@/components/AuthContext';
import PasswordInput from '@/components/PasswordInput';

interface Role {
  id: string;
  name: string;
  key: string;
  description: string;
  isSystem: boolean;
  isAdmin: boolean;
  permissions: UserPermissions;
}

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  lastLogin: string;
  permissions?: UserPermissions;
}

const PAGE_CONFIG = [
  { key: 'dashboard',        label: 'Dashboard',        actions: false },
  { key: 'products',         label: 'Products',          actions: true  },
  { key: 'inventory',        label: 'Inventory',         actions: false },
  { key: 'stock-management', label: 'Stock Management',  actions: true  },
  { key: 'stock-transfers',  label: 'Stock Transfers',   actions: true  },
  { key: 'alerts',           label: 'Low Stock Alerts',  actions: false },
  { key: 'reports',          label: 'Reports',           actions: false },
  { key: 'suppliers',        label: 'Suppliers',         actions: true  },
  { key: 'supply-receipts',  label: 'Supply Receipts',   actions: true  },
  { key: 'stock-issues',     label: 'Stock Issues',      actions: true  },
  { key: 'contractors',      label: 'Contractors',       actions: true  },
  { key: 'warehouses',       label: 'Warehouses',        actions: true  },
  { key: 'users',            label: 'User Management',   actions: true  },
  { key: 'audit-logs',       label: 'Audit & Logs',      actions: false },
];

const emptyPermissions = (): UserPermissions =>
  Object.fromEntries(PAGE_CONFIG.map(p => [p.key, { view: false, ...(p.actions ? { add: false, edit: false, delete: false } : {}) }]));

const USERS_CACHE_KEY = 'erp-users';
const ROLES_CACHE_KEY = 'erp-roles';

function readCache<T>(key: string): T[] | null {
  try {
    const raw = null as string|null;
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function writeCache<T>(key: string, list: T[]) {
  try { void list; } catch {}
}

const roleBadge = (role: string) => {
  if (role === 'ADMIN') return 'erp-pill erp-pill-bad';
  if (role === 'INVENTORY_MANAGER') return 'erp-pill erp-pill-info';
  if (role === 'STAFF') return 'erp-pill erp-pill-good';
  return 'erp-pill erp-pill-violet';
};

const initialsOf = (name: string) =>
  name.split(' ').filter(Boolean).map(p => p[0]).slice(0, 2).join('').toUpperCase() || 'U';

// ─── Main page ───────────────────────────────────────────────────────────────

const UsersPage: React.FC = () => {
  const { user: currentUser } = useAuth();
  const [tab, setTab] = useState<'users' | 'roles'>('users');
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortKey, setSortKey] = useState('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [deletingRoleId, setDeletingRoleId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetTargetUser, setResetTargetUser] = useState<User | null>(null);

  const isAdmin = currentUser?.role === 'ADMIN';

  useEffect(() => {
    const cachedUsers = readCache<User>(USERS_CACHE_KEY);
    const cachedRoles = readCache<Role>(ROLES_CACHE_KEY);
    if (cachedUsers && cachedRoles) {
      setUsers(cachedUsers);
      setRoles(cachedRoles);
      setLoading(false);
    }
    // always fetch fresh
    Promise.all([fetch('/api/users'), fetch('/api/roles')])
      .then(([uRes, rRes]) => Promise.all([uRes.json(), rRes.json()]))
      .then(([uData, rData]) => {
        const usersList = uData.users || [];
        const rolesList = Array.isArray(rData) ? rData : [];
        setUsers(usersList);
        setRoles(rolesList);
        writeCache(USERS_CACHE_KEY, usersList);
        writeCache(ROLES_CACHE_KEY, rolesList);
      })
      .catch(err => console.error('Failed to fetch data:', err))
      .finally(() => setLoading(false));
  }, []);

  const handleDeleteUser = async (id: string) => {
    if (!confirm('Delete this user?')) return;
    setError(null);
    setDeletingUserId(id);
    const previous = users;
    const updated = users.filter(u => u.id !== id);
    setUsers(updated);
    writeCache(USERS_CACHE_KEY, updated);
    try {
      const res = await fetch(`/api/users/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`${res.status}`);
    } catch {
      setUsers(previous);
      writeCache(USERS_CACHE_KEY, previous);
      setError('Failed to delete user. Please try again.');
    } finally {
      setDeletingUserId(null);
    }
  };

  const handleToggleStatus = async (user: User) => {
    if (currentUser?.id === user.id) {
      alert('You cannot deactivate your own account.');
      return;
    }
    const newStatus = user.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    if (newStatus === 'INACTIVE' && !confirm(`Deactivate ${user.name || user.email}? They will not be able to sign in.`)) return;
    try {
      const res = await fetch(`/api/users/${user.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...user, status: newStatus }),
      });
      if (res.ok) {
        const saved = await res.json();
        setUsers(prev => {
          const updated = prev.map(u => u.id === saved.id ? saved : u);
          writeCache(USERS_CACHE_KEY, updated);
          return updated;
        });
      }
    } catch (error) {
      console.error('Failed to toggle status:', error);
    }
  };

  const handleDeleteRole = async (id: string) => {
    if (!confirm('Delete this role?')) return;
    setError(null);
    setDeletingRoleId(id);
    const previous = roles;
    const updated = roles.filter(r => r.id !== id);
    setRoles(updated);
    writeCache(ROLES_CACHE_KEY, updated);
    try {
      const res = await fetch(`/api/roles/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Cannot delete this role');
      }
    } catch (e: any) {
      setRoles(previous);
      writeCache(ROLES_CACHE_KEY, previous);
      setError(e.message || 'Failed to delete role. Please try again.');
    } finally {
      setDeletingRoleId(null);
    }
  };

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  const filteredUsers = users
    .filter(u => ['name', 'email', 'role'].some(f => String((u as any)[f] ?? '').toLowerCase().includes(searchTerm.toLowerCase())))
    .sort((a, b) => {
      if (!sortKey) return 0;
      const av = String((a as any)[sortKey] ?? '');
      const bv = String((b as any)[sortKey] ?? '');
      return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
    });

  const getRoleName = (key: string) => roles.find(r => r.key === key)?.name || key;

  if (loading) return <PageLoader />;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="erp-eyebrow"><FiShield className="h-3.5 w-3.5" /> Access Control</p>
          <h1 className="erp-page-title">User Management</h1>
          <p className="erp-page-sub">Manage users, roles, and access privileges across your workspace.</p>
        </div>
        <button
          onClick={() => tab === 'users' ? (setEditingUser(null), setShowUserModal(true)) : (setEditingRole(null), setShowRoleModal(true))}
          className="bg-blue-600 text-white px-4 py-2.5 rounded-xl hover:bg-blue-700 font-semibold text-sm flex items-center gap-2 shrink-0 shadow-lg"
        >
          <FiPlus className="h-4 w-4" />
          <span>{tab === 'users' ? 'Add User' : 'Add Role'}</span>
        </button>
      </div>

      {/* Tab switcher */}
      <div className="erp-segmented">
        <button onClick={() => setTab('users')} className={`erp-seg ${tab === 'users' ? 'erp-seg-active' : ''}`}>
          <FiUsers className="h-4 w-4" /> Users
          <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10.5px] font-bold dark:bg-white/10">{users.length}</span>
        </button>
        <button onClick={() => setTab('roles')} className={`erp-seg ${tab === 'roles' ? 'erp-seg-active' : ''}`}>
          <FiShield className="h-4 w-4" /> Roles
          <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10.5px] font-bold dark:bg-white/10">{roles.length}</span>
        </button>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-400/25 dark:bg-red-500/10 dark:text-red-300">
          <span>{error}</span>
          <button aria-label="Dismiss message" onClick={() => setError(null)} className="shrink-0 text-red-500 hover:text-red-700 dark:hover:text-red-200">
            <FiX className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ── USERS TAB ── */}
      {tab === 'users' && (
        <>
          {/* Search toolbar */}
          <div className="erp-toolbar">
            <div className="erp-search">
              <FiSearch />
              <input
                type="text"
                placeholder="Search by name, email, or role..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
              />
            </div>
            {searchTerm && (
              <button onClick={() => setSearchTerm('')} className="erp-chip" style={{ cursor: 'pointer' }}>
                <FiX className="h-3.5 w-3.5" /> Clear search
              </button>
            )}
            <span className="erp-chip"><strong>{filteredUsers.length}</strong> of {users.length} {users.length === 1 ? 'user' : 'users'}</span>
          </div>

          {/* Users table */}
          <div className="erp-panel">
            <div className="erp-panel-head">
              <div>
                <h2 className="erp-panel-title">Team Directory</h2>
                <p className="erp-panel-sub">Select column headers to sort · click a status pill to toggle access</p>
              </div>
              <span className="erp-chip"><FiUsers className="h-3.5 w-3.5" /> <strong>{filteredUsers.length}</strong> shown</span>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full">
                <thead>
                  <tr>
                    <th onClick={() => handleSort('name')} className="px-5 py-3.5 text-left cursor-pointer select-none">Name {sortKey === 'name' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                    <th onClick={() => handleSort('email')} className="hidden px-5 py-3.5 text-left cursor-pointer select-none sm:table-cell">Email {sortKey === 'email' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                    <th onClick={() => handleSort('role')} className="px-5 py-3.5 text-left cursor-pointer select-none">Role {sortKey === 'role' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                    <th onClick={() => handleSort('status')} className="hidden px-5 py-3.5 text-left cursor-pointer select-none md:table-cell">Status {sortKey === 'status' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                    <th onClick={() => handleSort('createdAt')} className="hidden px-5 py-3.5 text-left cursor-pointer select-none md:table-cell">Last Login {sortKey === 'createdAt' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                    <th className="px-5 py-3.5 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-6 py-12 text-center">
                        <div className="erp-empty" style={{ padding: '10px 0' }}>
                          <div className="erp-empty-icon"><FiUsers className="h-5 w-5" /></div>
                          <p className="erp-empty-title">No users found</p>
                          <p className="erp-empty-text">{searchTerm ? 'Try a different search term or clear the filter.' : 'Add your first user to get started.'}</p>
                        </div>
                      </td>
                    </tr>
                  )}
                  {filteredUsers.map(u => (
                    <tr key={u.id}>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-[11px] font-bold text-white shadow-[0_6px_14px_-6px_rgba(59,130,246,0.7)]">
                            {initialsOf(u.name)}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-gray-900 dark:text-slate-100">{u.name}</div>
                            <div className="truncate text-xs text-gray-500 dark:text-slate-400 sm:hidden">{u.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="hidden px-5 py-4 text-sm text-gray-500 dark:text-slate-400 sm:table-cell">{u.email}</td>
                      <td className="px-5 py-4 text-sm">
                        <span className={roleBadge(u.role)}>{getRoleName(u.role)}</span>
                      </td>
                      <td className="hidden px-5 py-4 text-sm md:table-cell">
                        {currentUser?.id === u.id ? (
                          <span title="Cannot deactivate your own account" className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 opacity-80 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-300">
                            <FiToggleRight className="h-4 w-4" />
                            {u.status}
                          </span>
                        ) : (
                          <button
                            onClick={() => handleToggleStatus(u)}
                            title={u.status === 'ACTIVE' ? 'Click to deactivate' : 'Click to activate'}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              u.status === 'ACTIVE'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-400/20 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20'
                                : 'border-gray-200 bg-gray-50 text-gray-500 hover:bg-gray-100 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-400 dark:hover:bg-white/[0.08]'
                            }`}
                          >
                            {u.status === 'ACTIVE' ? <FiToggleRight className="h-4 w-4" /> : <FiToggleLeft className="h-4 w-4" />}
                            {u.status}
                          </button>
                        )}
                      </td>
                      <td className="hidden px-5 py-4 text-sm text-gray-500 dark:text-slate-400 md:table-cell">
                        {u.lastLogin ? new Date(u.lastLogin).toLocaleDateString('en-IN') : '—'}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => { setEditingUser(u); setShowUserModal(true); }}
                            className="erp-icon-btn info"
                            title="Edit user"
                          >
                            <FiEdit className="h-4 w-4" />
                          </button>
                          {isAdmin && (
                            <button
                              onClick={() => { setResetTargetUser(u); setShowResetModal(true); }}
                              className="erp-icon-btn warn"
                              title="Reset password"
                            >
                              <FiKey className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteUser(u.id)}
                            disabled={!!deletingUserId}
                            className="erp-icon-btn danger"
                            title="Delete user"
                          >
                            {deletingUserId === u.id
                              ? <FiLoader className="h-4 w-4 animate-spin" />
                              : <FiTrash2 className="h-4 w-4" />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ── ROLES TAB ── */}
      {tab === 'roles' && (
        <div className="space-y-4">
          {roles.length === 0 && (
            <div className="erp-panel">
              <div className="erp-empty">
                <div className="erp-empty-icon"><FiShield className="h-5 w-5" /></div>
                <p className="erp-empty-title">No roles found</p>
                <p className="erp-empty-text">Create a role profile to assign permissions to your team.</p>
              </div>
            </div>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            {roles.map(role => {
              const memberCount = users.filter(u => u.role === role.key).length;
              const granted = role.isAdmin ? PAGE_CONFIG.length : PAGE_CONFIG.filter(p => role.permissions?.[p.key]?.view).length;
              const pct = Math.round((granted / PAGE_CONFIG.length) * 100);
              return (
                <div key={role.id} className="erp-panel">
                  <div className="p-5">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-[15px] font-bold text-gray-900 dark:text-slate-100">{role.name}</h3>
                          {role.isSystem && <span className="erp-pill erp-pill-neutral">System</span>}
                          {role.isAdmin && <span className="erp-pill erp-pill-bad">Full Access</span>}
                        </div>
                        <p className="mt-1.5 text-[13px] text-gray-500 dark:text-slate-400">{role.description || 'No description provided.'}</p>
                        <p className="mt-2 text-[11.5px] text-gray-400 dark:text-slate-500">
                          Key <code className="font-mono text-gray-600 dark:text-slate-300">{role.key}</code>
                          {' · '}
                          <span className="font-semibold text-gray-600 dark:text-slate-300">{memberCount}</span> user{memberCount === 1 ? '' : 's'}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          onClick={() => { setEditingRole(role); setShowRoleModal(true); }}
                          className="erp-icon-btn info"
                          title="Edit role"
                        >
                          <FiEdit className="h-4 w-4" />
                        </button>
                        {!role.isSystem && (
                          <button
                            onClick={() => handleDeleteRole(role.id)}
                            disabled={!!deletingRoleId}
                            className="erp-icon-btn danger"
                            title="Delete role"
                          >
                            {deletingRoleId === role.id
                              ? <FiLoader className="h-4 w-4 animate-spin" />
                              : <FiTrash2 className="h-4 w-4" />}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="mt-4">
                      <div className="mb-1.5 flex items-center justify-between text-[11.5px] font-semibold text-gray-500 dark:text-slate-400">
                        <span>Module access</span>
                        <span>{granted} / {PAGE_CONFIG.length} modules</span>
                      </div>
                      <div className="erp-bar-track">
                        <span
                          className="erp-bar-fill"
                          style={{
                            width: `${pct}%`,
                            background: role.isAdmin
                              ? 'linear-gradient(90deg,#f87171,#dc2626)'
                              : 'linear-gradient(90deg,#60a5fa,#4f46e5)',
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modals */}
      {showUserModal && (
        <UserModal
          user={editingUser}
          roles={roles}
          onClose={() => { setShowUserModal(false); setEditingUser(null); }}
          onSave={saved => {
            setUsers(prev => {
              const updated = editingUser
                ? prev.map(u => u.id === saved.id ? saved : u)
                : [...prev, saved];
              writeCache(USERS_CACHE_KEY, updated);
              return updated;
            });
            setShowUserModal(false);
            setEditingUser(null);
          }}
        />
      )}
      {showRoleModal && (
        <RoleModal
          role={editingRole}
          onClose={() => { setShowRoleModal(false); setEditingRole(null); }}
          onSave={saved => {
            setRoles(prev => {
              const updated = editingRole
                ? prev.map(r => r.id === saved.id ? saved : r)
                : [...prev, saved];
              writeCache(ROLES_CACHE_KEY, updated);
              return updated;
            });
            setShowRoleModal(false);
            setEditingRole(null);
          }}
        />
      )}
      {showResetModal && resetTargetUser && (
        <ResetPasswordModal
          user={resetTargetUser}
          onClose={() => { setShowResetModal(false); setResetTargetUser(null); }}
        />
      )}
    </div>
  );
};

// ─── Permission matrix (shared by User and Role modals) ───────────────────────

function PermissionMatrix({ permissions, isAdmin, onChange }: {
  permissions: UserPermissions;
  isAdmin: boolean;
  onChange: (page: string, field: 'view' | 'add' | 'edit' | 'delete') => void;
}) {
  const Checkbox = ({ checked, onToggle, disabled }: { checked: boolean; onToggle: () => void; disabled?: boolean }) => (
    <button type="button" onClick={onToggle} disabled={disabled}
      className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors mx-auto
        ${disabled ? 'opacity-30 cursor-not-allowed border-gray-300' :
          checked ? 'bg-blue-600 border-blue-600' : 'border-gray-300 dark:border-slate-500 hover:border-blue-400'}`}>
      {checked && <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
    </button>
  );

  return (
    <div className="border border-gray-200 dark:border-slate-600 rounded-lg overflow-hidden">
      <table data-no-sort className="w-full text-sm">
        <thead>
          <tr className="bg-gray-50 dark:bg-slate-700">
            <th className="px-4 py-2.5 text-left font-semibold text-gray-600 dark:text-slate-300">Page</th>
            <th className="px-4 py-2.5 text-center font-semibold text-gray-600 dark:text-slate-300 w-16">View</th>
            <th className="px-4 py-2.5 text-center font-semibold text-gray-600 dark:text-slate-300 w-16">Add</th>
            <th className="px-4 py-2.5 text-center font-semibold text-gray-600 dark:text-slate-300 w-16">Edit</th>
            <th className="px-4 py-2.5 text-center font-semibold text-gray-600 dark:text-slate-300 w-16">Delete</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
          {PAGE_CONFIG.map(({ key, label, actions }, idx) => {
            const perm = permissions[key] || { view: false };
            return (
              <tr key={key} className={idx % 2 === 1 ? 'bg-gray-50 dark:bg-slate-700/40' : ''}>
                <td className="px-4 py-2.5 text-gray-800 dark:text-slate-200 font-medium">{label}</td>
                <td className="px-4 py-2.5">
                  <Checkbox checked={isAdmin || !!perm.view} disabled={isAdmin}
                    onToggle={() => !isAdmin && onChange(key, 'view')} />
                </td>
                {(['add', 'edit', 'delete'] as const).map(action => (
                  <td key={action} className="px-4 py-2.5">
                    {actions
                      ? <Checkbox checked={isAdmin || !!(perm as any)[action]} disabled={isAdmin || !perm.view}
                          onToggle={() => !isAdmin && onChange(key, action)} />
                      : <span className="block text-center text-gray-300 text-xs">—</span>}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── User Modal ───────────────────────────────────────────────────────────────

function UserModal({ user, roles, onClose, onSave }: { user: User | null; roles: Role[]; onClose: () => void; onSave: (u: User) => void }) {
  const defaultRole = roles.find(r => r.key === (user?.role || 'STAFF')) || roles[0];

  const [form, setForm] = useState({
    name: user?.name || '',
    email: user?.email || '',
    role: user?.role || 'STAFF',
    status: user?.status || 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
    permissions: user?.permissions || (defaultRole ? { ...defaultRole.permissions } : emptyPermissions()),
  });
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleRoleChange = (key: string) => {
    const role = roles.find(r => r.key === key);
    setForm(f => ({ ...f, role: key, permissions: role ? { ...role.permissions } : emptyPermissions() }));
  };

  const togglePerm = (page: string, field: 'view' | 'add' | 'edit' | 'delete') => {
    setForm(f => {
      const perm = { ...(f.permissions[page] || { view: false }) };
      perm[field] = !perm[field];
      if (field === 'view' && !perm.view) { perm.add = false; perm.edit = false; perm.delete = false; }
      if (field !== 'view' && perm[field]) perm.view = true;
      return { ...f, permissions: { ...f.permissions, [page]: perm } };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');

    // Validate password fields
    if (!user) {
      // New user — password required
      if (password.length < 6) { setPwError('Password must be at least 6 characters.'); return; }
      if (password !== confirmPassword) { setPwError('Passwords do not match.'); return; }
    } else if (password) {
      // Edit user — password optional, but if provided must be valid
      if (password.length < 6) { setPwError('New password must be at least 6 characters.'); return; }
      if (password !== confirmPassword) { setPwError('Passwords do not match.'); return; }
    }

    setSaving(true);
    try {
      const url = user ? `/api/users/${user.id}` : '/api/users';
      const method = user ? 'PUT' : 'POST';
      const payload = user
        ? { ...form, ...(password ? { newPassword: password } : {}) }
        : { ...form, password };
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (res.ok) onSave(await res.json());
      else {
        const err = await res.json();
        setPwError(err.error || 'Failed to save user.');
      }
    } catch (error) {
      console.error('Failed to save user:', error);
    } finally {
      setSaving(false);
    }
  };

  const isAdmin = roles.find(r => r.key === form.role)?.isAdmin ?? false;
  const inputCls = "w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100 text-sm";

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100">{user ? 'Edit User' : 'Add User'}</h2>
          <button aria-label="Close" type="button" onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-slate-300 dark:hover:bg-slate-700 transition-colors">
            <FiX className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Full Name *</label>
              <input type="text" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required className={inputCls} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Email *</label>
              <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} required className={inputCls} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Role *</label>
              <select aria-label="Role" value={form.role} onChange={e => handleRoleChange(e.target.value)} className={inputCls}>
                {roles.filter(r => r.key === user?.role || !/ADMIN|PLATFORM/i.test(r.key)).map(r => <option key={r.key} value={r.key}>{r.name}</option>)}
              </select>
              {isAdmin && <p className="text-xs text-red-500 mt-1">Admin role has full access to everything</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Status</label>
              <select aria-label="Status" value={form.status} onChange={e => setForm({ ...form, status: e.target.value as 'ACTIVE' | 'INACTIVE' })} className={inputCls}>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">
                {user ? 'New Password' : 'Password *'}
              </label>
              <PasswordInput
                value={password}
                onChange={e => { setPassword(e.target.value); setPwError(''); }}
                required={!user}
                minLength={6}
                placeholder={user ? 'Leave blank to keep current password' : 'Min. 6 characters'}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">
                {user ? 'Confirm New Password' : 'Confirm Password *'}
              </label>
              <PasswordInput
                value={confirmPassword}
                onChange={e => { setConfirmPassword(e.target.value); setPwError(''); }}
                required={!user || !!password}
                placeholder="Repeat password"
                className={inputCls}
              />
            </div>
          </div>

          {pwError && (
            <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">
              {pwError}
            </p>
          )}

          <div>
            <div className="flex items-center gap-2 mb-2">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-slate-300">Page Access & Privileges</h3>
              <span className="text-xs text-gray-400">(auto-loaded from role, customisable per user)</span>
            </div>
            <PermissionMatrix permissions={form.permissions} isAdmin={isAdmin} onChange={togglePerm} />
          </div>

          <div className="flex space-x-3 pt-1">
            <button type="submit" disabled={saving}
              className="flex-1 bg-blue-600 text-white py-2.5 rounded-lg hover:bg-blue-700 font-medium disabled:opacity-50">
              {saving ? 'Saving...' : user ? 'Update User' : 'Add User'}
            </button>
            <button type="button" onClick={onClose}
              className="flex-1 bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 py-2.5 rounded-lg hover:bg-gray-300 dark:hover:bg-slate-600 font-medium">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Role Modal ───────────────────────────────────────────────────────────────

function RoleModal({ role, onClose, onSave }: { role: Role | null; onClose: () => void; onSave: (r: Role) => void }) {
  const [form, setForm] = useState({
    name: role?.name || '',
    description: role?.description || '',
    permissions: role?.permissions ? { ...role.permissions } : emptyPermissions(),
  });
  const [saving, setSaving] = useState(false);

  const togglePerm = (page: string, field: 'view' | 'add' | 'edit' | 'delete') => {
    setForm(f => {
      const perm = { ...(f.permissions[page] || { view: false }) };
      perm[field] = !perm[field];
      if (field === 'view' && !perm.view) { perm.add = false; perm.edit = false; perm.delete = false; }
      if (field !== 'view' && perm[field]) perm.view = true;
      return { ...f, permissions: { ...f.permissions, [page]: perm } };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const url = role ? `/api/roles/${role.id}` : '/api/roles';
      const method = role ? 'PUT' : 'POST';
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      if (res.ok) onSave(await res.json());
      else {
        const err = await res.json();
        alert(err.error || 'Failed to save role');
      }
    } catch (error) {
      console.error('Failed to save role:', error);
    } finally {
      setSaving(false);
    }
  };

  const isAdmin = role?.isAdmin ?? false;
  const inputCls = "w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100 text-sm";

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100">{role ? 'Edit Role' : 'Add Custom Role'}</h2>
          <button aria-label="Close" type="button" onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-slate-300 dark:hover:bg-slate-700 transition-colors">
            <FiX className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Role Name *</label>
              <input type="text" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
                required disabled={role?.isSystem} className={inputCls} placeholder="e.g. Site Manager" />
              {!role && <p className="text-xs text-gray-400 mt-1">Key auto-generated from name</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Description</label>
              <input type="text" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })}
                className={inputCls} placeholder="Brief description of this role" />
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2 mb-2">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-slate-300">Default Permissions for this Role</h3>
              {isAdmin && <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full">Admin — full access</span>}
            </div>
            <PermissionMatrix permissions={form.permissions} isAdmin={isAdmin} onChange={togglePerm} />
          </div>

          <div className="flex space-x-3 pt-1">
            <button type="submit" disabled={saving}
              className="flex-1 bg-blue-600 text-white py-2.5 rounded-lg hover:bg-blue-700 font-medium disabled:opacity-50">
              {saving ? 'Saving...' : role ? 'Update Role' : 'Create Role'}
            </button>
            <button type="button" onClick={onClose}
              className="flex-1 bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 py-2.5 rounded-lg hover:bg-gray-300 dark:hover:bg-slate-600 font-medium">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Reset Password Modal ─────────────────────────────────────────────────────

function ResetPasswordModal({ user, onClose }: { user: User; onClose: () => void }) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [saving, setSaving] = useState(false);

  const inputCls = "w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100 text-sm";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 6) { setError('Password must be at least 6 characters.'); return; }
    if (newPassword !== confirmPassword) { setError('Passwords do not match.'); return; }
    setSaving(true);
    try {
      const res = await fetch(`/api/users/${user.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword }),
      });
      if (res.ok) {
        setSuccess(true);
      } else {
        const data = await res.json();
        setError(data.error || 'Failed to reset password.');
      }
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-sm p-6">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-amber-100 dark:bg-amber-900/30 rounded-lg">
              <FiKey className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900 dark:text-slate-100">Reset Password</h2>
              <p className="text-xs text-gray-500 dark:text-slate-400">{user.name}</p>
            </div>
          </div>
          <button aria-label="Close" type="button" onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-slate-300 dark:hover:bg-slate-700 transition-colors">
            <FiX className="w-5 h-5" />
          </button>
        </div>

        {success ? (
          <div className="space-y-4">
            <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg px-4 py-3 text-sm text-green-700 dark:text-green-400">
              Password has been reset successfully for <strong>{user.name}</strong>.
            </div>
            <button onClick={onClose} className="w-full py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium text-sm">
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">New Password *</label>
              <PasswordInput
                value={newPassword}
                onChange={e => { setNewPassword(e.target.value); setError(''); }}
                required
                minLength={6}
                placeholder="Min. 6 characters"
                className={inputCls}
                autoFocus
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Confirm Password *</label>
              <PasswordInput
                value={confirmPassword}
                onChange={e => { setConfirmPassword(e.target.value); setError(''); }}
                required
                placeholder="Repeat password"
                className={inputCls}
              />
            </div>

            {error && (
              <p className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <div className="flex gap-3 pt-1">
              <button type="submit" disabled={saving}
                className="flex-1 bg-blue-600 text-white py-2.5 rounded-lg hover:bg-blue-700 font-medium text-sm disabled:opacity-50">
                {saving ? 'Saving...' : 'Reset Password'}
              </button>
              <button type="button" onClick={onClose}
                className="flex-1 bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 py-2.5 rounded-lg hover:bg-gray-300 dark:hover:bg-slate-600 font-medium text-sm">
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default UsersPage;
