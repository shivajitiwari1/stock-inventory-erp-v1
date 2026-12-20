'use client';

import { useEffect, useState } from 'react';
import { FiPlus, FiTrash2, FiBell, FiInfo, FiAlertTriangle, FiCheckCircle, FiAlertCircle, FiX, FiLoader, FiEdit, FiSearch } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';

interface Notification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'success' | 'danger';
  targetUserId: string;
  targetUserName: string;
  createdByName: string;
  createdAt: string;
  dismissedBy: string[];
}

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
}

const STORAGE_KEY = 'erp-notifications';

function readCache(): Notification[] | null {
  try {
    const raw = null as string|null;
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCache(list: Notification[]) {
  try {
    void list;
  } catch { /* storage full — ignore */ }
}

const TYPE_OPTIONS = [
  { value: 'info',    label: 'Info',    icon: FiInfo,          color: 'text-blue-600'  },
  { value: 'warning', label: 'Warning', icon: FiAlertTriangle, color: 'text-amber-500' },
  { value: 'success', label: 'Success', icon: FiCheckCircle,   color: 'text-green-600' },
  { value: 'danger',  label: 'Urgent',  icon: FiAlertCircle,   color: 'text-red-600'   },
];

const typeBadge = (type: string) => {
  const t = TYPE_OPTIONS.find(o => o.value === type) || TYPE_OPTIONS[0];
  const Icon = t.icon;
  const pill = type === 'warning' ? 'erp-pill-warn' : type === 'success' ? 'erp-pill-good' : type === 'danger' ? 'erp-pill-bad' : 'erp-pill-info';
  return <span className={`erp-pill ${pill}`}><Icon className="w-3 h-3" />{t.label}</span>;
};

export default function NotificationsPage() {
  const { user: currentUser } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingNotification, setEditingNotification] = useState<Notification | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortKey, setSortKey] = useState('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  useEffect(() => {
    const cached = readCache();
    if (cached) {
      setNotifications(cached);
      setLoading(false);
    }
    Promise.all([
      fetch('/api/notifications').then(r => r.json()),
      fetch('/api/users').then(r => r.json()),
    ]).then(([notifs, usersData]) => {
      const list = Array.isArray(notifs) ? notifs : [];
      setNotifications(list);
      writeCache(list);
      setUsers(usersData.users || []);
    }).catch(err => console.error('Failed to load:', err))
      .finally(() => setLoading(false));
  }, []);

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this notification?')) return;
    setError(null);
    setDeletingId(id);

    // Optimistic removal
    const previous = notifications;
    const updated = notifications.filter(n => n.id !== id);
    setNotifications(updated);
    writeCache(updated);

    try {
      const res = await fetch(`/api/notifications/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
    } catch {
      // Revert
      setNotifications(previous);
      writeCache(previous);
      setError('Failed to delete notification — please try again.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSend = (notif: Notification) => {
    setNotifications(prev => {
      const updated = [...prev, notif];
      writeCache(updated);
      return updated;
    });
    setShowModal(false);
  };

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  const getSortValue = (n: Notification, key: string): string | number => {
    if (key === 'target') {
      return (n.targetUserId === 'ALL' || n.targetUserId === 'everyone') ? 'Everyone' : (n.targetUserName || '');
    }
    if (key === 'seenBy') return n.dismissedBy?.length ?? 0;
    if (key === 'type') return (TYPE_OPTIONS.find(o => o.value === n.type) || TYPE_OPTIONS[0]).label;
    return String((n as any)[key] ?? '');
  };

  const filteredNotifications = (() => {
    const base = [...notifications].filter(n =>
      ['title', 'message', 'type'].some(f => String((n as any)[f] ?? '').toLowerCase().includes(searchTerm.toLowerCase()))
    );
    if (sortKey) {
      return base.sort((a, b) => {
        const av = getSortValue(a, sortKey);
        const bv = getSortValue(b, sortKey);
        const an = Number(av), bn = Number(bv);
        const numeric = av !== '' && bv !== '' && av != null && bv != null && Number.isFinite(an) && Number.isFinite(bn);
        const cmp = numeric ? an - bn : String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' });
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }
    // Default: newest first (original behaviour)
    return base.reverse();
  })();

  const handleEdited = (updated: Notification) => {
    setNotifications(prev => {
      const list = prev.map(n => n.id === updated.id ? updated : n);
      writeCache(list);
      return list;
    });
    setEditingNotification(null);
  };

  if (loading) return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="h-12 w-12 animate-spin rounded-full border-2 border-blue-500/25 border-t-blue-500" />
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-slate-100">Notifications</h1>
          <p className="mt-1 text-gray-600 dark:text-slate-400">Send highlighted notifications to specific users or everyone</p>
        </div>
        <button onClick={() => setShowModal(true)}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 flex items-center gap-2 shrink-0">
          <FiPlus className="w-4 h-4" />
          Send Notification
        </button>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 rounded-lg px-4 py-3 text-sm">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="shrink-0 text-red-500 hover:text-red-700">
            <FiX className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search */}
      <div className="erp-toolbar">
        <div className="erp-search">
          <FiSearch />
          <input
            type="text"
            placeholder="Search by title, message, or type..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full rounded-xl border border-gray-200 bg-white py-2 text-sm text-gray-900 shadow-sm placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 dark:border-white/10 dark:bg-[#0c1627] dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        </div>
        {searchTerm && (
          <button onClick={() => setSearchTerm('')} className="erp-chip" style={{ cursor: 'pointer' }}>
            <FiX className="h-3.5 w-3.5" /> Clear search
          </button>
        )}
        <span className="erp-chip"><strong>{filteredNotifications.length}</strong> of {notifications.length} notifications</span>
      </div>

      {/* Notifications list */}
      <div className="erp-panel">
        <div className="erp-panel-head">
          <div>
            <h2 className="erp-panel-title">Notification Log</h2>
            <p className="erp-panel-sub">Every notification sent from this workspace</p>
          </div>
          <span className="erp-chip"><FiBell className="h-3.5 w-3.5" /> <strong>{filteredNotifications.length}</strong> shown</span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-slate-700">
            <thead className="bg-gray-50 dark:bg-slate-700">
              <tr>
                <th onClick={() => handleSort('type')} className="px-5 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Type {sortKey === 'type' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('title')} className="px-5 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Title & Message {sortKey === 'title' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('target')} className="px-5 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Target {sortKey === 'target' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('createdAt')} className="px-5 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Sent {sortKey === 'createdAt' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th onClick={() => handleSort('seenBy')} className="px-5 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Seen by {sortKey === 'seenBy' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                <th className="px-5 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-slate-700">
              {filteredNotifications.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center">
                    <FiBell className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                    <p className="text-gray-400">No notifications sent yet.</p>
                  </td>
                </tr>
              )}
              {filteredNotifications.map(n => {
                const totalTargets = (n.targetUserId === 'ALL' || n.targetUserId === 'everyone') ? users.length : 1;
                const isDeleting = deletingId === n.id;
                return (
                  <tr key={n.id} className={`hover:bg-gray-50 dark:hover:bg-slate-700 transition-opacity ${isDeleting ? 'opacity-40' : ''}`}>
                    <td className="px-5 py-4">{typeBadge(n.type)}</td>
                    <td className="px-5 py-4 max-w-xs">
                      <p className="text-sm font-semibold text-gray-900 dark:text-slate-100 truncate">{n.title}</p>
                      <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5 line-clamp-2">{n.message}</p>
                    </td>
                    <td className="px-5 py-4 text-sm text-gray-600 dark:text-slate-300">
                      {(n.targetUserId === 'ALL' || n.targetUserId === 'everyone') ? (
                        <span className="bg-blue-100 text-blue-700 text-xs px-2 py-0.5 rounded-full font-medium">Everyone</span>
                      ) : (
                        <span>{n.targetUserName}</span>
                      )}
                    </td>
                    <td className="px-5 py-4 text-xs text-gray-500 dark:text-slate-400">
                      <p>{new Date(n.createdAt).toLocaleDateString('en-IN')}</p>
                      <p className="text-gray-400">{n.createdByName}</p>
                    </td>
                    <td className="px-5 py-4 text-sm text-gray-600 dark:text-slate-300">
                      <span className={`font-semibold ${n.dismissedBy.length >= totalTargets ? 'text-green-600' : 'text-amber-500'}`}>
                        {n.dismissedBy.length}
                      </span>
                      <span className="text-gray-400 text-xs"> / {totalTargets}</span>
                    </td>
                    <td className="px-5 py-4 flex items-center gap-3">
                      <button
                        onClick={() => setEditingNotification(n)}
                        disabled={!!deletingId}
                        className="text-blue-600 hover:text-blue-800 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <FiEdit className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(n.id)}
                        disabled={!!deletingId}
                        className="text-red-600 hover:text-red-800 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {isDeleting
                          ? <FiLoader className="w-4 h-4 animate-spin" />
                          : <FiTrash2 className="w-4 h-4" />
                        }
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <SendModal
          users={users}
          currentUser={currentUser}
          onClose={() => setShowModal(false)}
          onSend={handleSend}
        />
      )}

      {editingNotification && (
        <EditNotificationModal
          notification={editingNotification}
          onClose={() => setEditingNotification(null)}
          onSaved={handleEdited}
        />
      )}
    </div>
  );
}

function EditNotificationModal({ notification, onClose, onSaved }: {
  notification: Notification;
  onClose: () => void;
  onSaved: (n: Notification) => void;
}) {
  const [form, setForm] = useState({
    title: notification.title,
    message: notification.message,
    type: notification.type,
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    try {
      const res = await fetch(`/api/notifications/${notification.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, edit: true }),
      });
      if (!res.ok) throw new Error();
      onSaved(await res.json());
    } catch {
      setSaveError('Failed to update notification.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls = "w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100 text-sm";

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-lg p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100">Edit Notification</h2>
          <button type="button" onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-slate-300 dark:hover:bg-slate-700">
            <FiX className="w-5 h-5" />
          </button>
        </div>

        {saveError && (
          <div className="mb-4 flex items-center gap-2 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 rounded-lg px-3 py-2 text-sm">
            <FiAlertCircle className="w-4 h-4 shrink-0" />
            <span>{saveError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-2">Type *</label>
            <div className="grid grid-cols-4 gap-2">
              {TYPE_OPTIONS.map(t => {
                const Icon = t.icon;
                return (
                  <button key={t.value} type="button"
                    onClick={() => setForm({ ...form, type: t.value as any })}
                    className={`flex flex-col items-center gap-1 py-2 rounded-lg border-2 text-xs font-medium transition-colors
                      ${form.type === t.value ? `border-current ${t.color} bg-gray-50 dark:bg-slate-700` : 'border-gray-200 dark:border-slate-600 text-gray-500 hover:border-gray-300'}`}>
                    <Icon className="w-4 h-4" />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Title *</label>
            <input type="text" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })}
              required className={inputCls} />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Message *</label>
            <textarea value={form.message ?? ''} onChange={e => setForm({ ...form, message: e.target.value })}
              required rows={3} className={inputCls} />
          </div>

          <div className="flex space-x-3 pt-1">
            <button type="submit" disabled={saving}
              className="flex-1 bg-blue-600 text-white py-2.5 rounded-lg hover:bg-blue-700 font-medium disabled:opacity-50 flex items-center justify-center gap-2">
              {saving && <FiLoader className="w-4 h-4 animate-spin" />}
              {saving ? 'Saving...' : 'Save Changes'}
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

function SendModal({ users, currentUser, onClose, onSend }: {
  users: User[];
  currentUser: any;
  onClose: () => void;
  onSend: (n: Notification) => void;
}) {
  const [form, setForm] = useState({
    title: '',
    message: '',
    type: 'info' as 'info' | 'warning' | 'success' | 'danger',
    targetUserId: 'ALL',
  });
  const [saving, setSaving] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const targetUserName = form.targetUserId === 'ALL'
    ? 'Everyone'
    : users.find(u => u.id === form.targetUserId)?.name || '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSendError(null);
    try {
      const res = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          targetUserName,
          createdBy: currentUser?.id,
          createdByName: currentUser?.name,
        }),
      });
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      onSend(await res.json());
      window.dispatchEvent(new Event('notification-created'));
    } catch {
      setSendError('Failed to send notification — please try again.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls = "w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100 text-sm";

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-lg p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100">Send Notification</h2>
          <button type="button" onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-slate-300 dark:hover:bg-slate-700 transition-colors">
            <FiX className="w-5 h-5" />
          </button>
        </div>

        {sendError && (
          <div className="mb-4 flex items-center gap-2 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 rounded-lg px-3 py-2 text-sm">
            <FiAlertCircle className="w-4 h-4 shrink-0" />
            <span>{sendError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Target *</label>
            <select value={form.targetUserId} onChange={e => setForm({ ...form, targetUserId: e.target.value })} className={inputCls}>
              <option value="ALL">Everyone</option>
              {users.filter(u => u.id !== currentUser?.id).map(u => (
                <option key={u.id} value={u.id}>{u.name} ({u.role})</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-2">Type *</label>
            <div className="grid grid-cols-4 gap-2">
              {TYPE_OPTIONS.map(t => {
                const Icon = t.icon;
                return (
                  <button key={t.value} type="button"
                    onClick={() => setForm({ ...form, type: t.value as any })}
                    className={`flex flex-col items-center gap-1 py-2 rounded-lg border-2 text-xs font-medium transition-colors
                      ${form.type === t.value ? `border-current ${t.color} bg-gray-50 dark:bg-slate-700` : 'border-gray-200 dark:border-slate-600 text-gray-500 hover:border-gray-300'}`}>
                    <Icon className="w-4 h-4" />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Title *</label>
            <input type="text" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })}
              required className={inputCls} placeholder="e.g. Stock Level Alert" />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Message *</label>
            <textarea value={form.message ?? ''} onChange={e => setForm({ ...form, message: e.target.value })}
              required rows={3} className={inputCls} placeholder="Write your notification message here..." />
          </div>

          {form.title && (
            <div className={`rounded-lg border-l-4 p-3 text-sm ${
              form.type === 'info'    ? 'bg-blue-50 border-blue-500 text-blue-800'   :
              form.type === 'warning' ? 'bg-amber-50 border-amber-500 text-amber-800' :
              form.type === 'success' ? 'bg-green-50 border-green-500 text-green-800' :
                                        'bg-red-50 border-red-500 text-red-800'
            }`}>
              <p className="font-semibold text-xs uppercase mb-0.5 opacity-60">Preview</p>
              <p className="font-semibold">{form.title}</p>
              {form.message && <p className="mt-0.5 opacity-90">{form.message}</p>}
            </div>
          )}

          <div className="flex space-x-3 pt-1">
            <button type="submit" disabled={saving}
              className="flex-1 bg-blue-600 text-white py-2.5 rounded-lg hover:bg-blue-700 font-medium disabled:opacity-50 flex items-center justify-center gap-2">
              {saving && <FiLoader className="w-4 h-4 animate-spin" />}
              {saving ? 'Sending...' : 'Send Notification'}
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
