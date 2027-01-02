'use client';

import { useEffect, useState } from 'react';
import { FiPlus, FiTrash2, FiBell, FiInfo, FiAlertTriangle, FiCheckCircle, FiAlertCircle, FiX, FiLoader, FiEdit, FiSearch, FiDownload, FiChevronLeft, FiChevronRight } from 'react-icons/fi';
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
  showBanner: boolean;
  requiresAcknowledgement: boolean;
  actionUrl: string | null;
  actionLabel: string | null;
  startAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
  recipientCount: number;
  unreadCount: number;
  readCount: number;
  acknowledgedCount: number;
  dismissedCount: number;
  myStatus?: { seenAt?: string | null; readAt?: string | null; acknowledgedAt?: string | null; dismissedAt?: string | null } | null;
  unreadForMe?: boolean;
}

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
}

const TYPE_OPTIONS = [
  { value: 'info',    label: 'Info',    icon: FiInfo,          color: 'text-blue-600',    bg: 'bg-blue-50',     border: 'border-blue-200' },
  { value: 'warning', label: 'Warning', icon: FiAlertTriangle, color: 'text-amber-500', bg: 'bg-amber-50',   border: 'border-amber-200' },
  { value: 'success', label: 'Success', icon: FiCheckCircle,   color: 'text-green-600', bg: 'bg-green-50',   border: 'border-green-200' },
  { value: 'danger',  label: 'Urgent',  icon: FiAlertCircle,   color: 'text-red-600',   bg: 'bg-red-50',       border: 'border-red-200' },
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
  const [editingNotification, setEditingNotification] = useState<any | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortKey, setSortKey] = useState<'type' | 'title' | 'createdAt' | 'target' | 'recipientCount'>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [view, setView] = useState<'list' | 'grid' | 'banner'>('list');
  const [selectedNotification, setSelectedNotification] = useState<Notification | null>(null);

  useEffect(() => {
    Promise.all([
      fetch('/api/notifications').then(r => r.json()),
      fetch('/api/users').then(r => r.json()),
    ]).then(([notifs, usersData]) => {
      const list = Array.isArray(notifs) ? notifs : [];
      setNotifications(list);
      setUsers(usersData.users || []);
      setLoading(false);
    }).catch(err => {
      console.error('Failed to load:', err);
      setLoading(false);
    });
  }, []);

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this notification?')) return;
    setError(null);
    setDeletingId(id);

    const previous = notifications;
    const updated = notifications.filter(n => n.id !== id);
    setNotifications(updated);

    try {
      const res = await fetch(`/api/notifications/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
    } catch {
      // Revert
      setNotifications(previous);
      setError('Failed to delete notification — please try again.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSort = (key: 'type' | 'title' | 'createdAt' | 'target' | 'recipientCount') => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  const getSortValue = (n: Notification, key: string): string | number => {
    if (key === 'type') {
      const order: Record<string, number> = { info: 1, warning: 2, success: 3, danger: 4 };
      return order[n.type] ?? 1;
    }
    if (key === 'target') {
      return n.targetUserId === 'ALL' || n.targetUserId === 'everyone' ? 'Everyone' : (n.targetUserName || '');
    }
    if (key === 'createdAt') return new Date(n.createdAt).getTime();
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
    return base.reverse();
  })();

  const handleEdited = (updated: Notification) => {
    setNotifications(prev => {
      const list = prev.map(n => n.id === updated.id ? updated : n);
      return list;
    });
    setEditingNotification(null);
  };

  const handleSend = (notification: Notification) => {
    setNotifications(prev => [...prev, notification]);
    setShowModal(false);
    window.dispatchEvent(new Event('notification-created'));
  };

  const handleView = async (notif: Notification) => {
    setSelectedNotification(notif);
    // Viewing marks the notification read for the current user; the bell badge
    // drops (eventually to 0) as items are read.
    try {
      const res = await fetch(`/api/notifications/${notif.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'markRead' }),
      });
      if (res.ok) {
        const updated = await res.json();
        setNotifications(prev => prev.map(n => n.id === notif.id
          ? { ...n, myStatus: updated.recipientStatus ?? { readAt: new Date().toISOString() }, unreadForMe: false, readCount: Math.max(Number(n.readCount ?? 0), 1) }
          : n));
        window.dispatchEvent(new Event('notification-read'));
      }
    } catch (error) {
      console.error('Failed to mark notification read:', error);
    }
  };

  const handleDismiss = async (id: string) => {
    if (!currentUser) return;
    setNotifications(prev => prev.filter(n => n.id !== id));
    window.dispatchEvent(new Event('notification-read'));
    try {
      await fetch(`/api/notifications/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'dismiss', userId: currentUser.id }),
      });
    } catch (error) {
      console.error('Failed to dismiss notification:', error);
    }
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
          <h1 className="erp-page-title">Notifications</h1>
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
          <button aria-label="Dismiss message" onClick={() => setError(null)} className="shrink-0 text-red-500 hover:text-red-700">
            <FiX className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search and filters */}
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

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <div 
          className={`rounded-lg border p-3 ${
            filteredNotifications.length > 0 ? 'bg-blue-50 border-blue-200 text-blue-600' : 'bg-gray-200 text-gray-400'
          }`}
          style={{minHeight: '80px'}}
        >
          <p className="text-xs font-medium text-gray-500 dark:text-slate-400 uppercase tracking-wider">Total Sent</p>
          <p className="text-2xl font-bold text-gray-900 dark:text-slate-100">{filteredNotifications.length}</p>
        </div>
        <div 
          className={`rounded-lg border p-3 ${
            filteredNotifications.some(n => n.type === 'info') ? 'bg-blue-50 border-blue-200 text-blue-600' : 'bg-gray-200 text-gray-400'
          }`}
          style={{minHeight: '80px'}}
        >
          <p className="text-xs font-medium text-gray-500 dark:text-slate-400 uppercase tracking-writer">Info</p>
          <p className="text-2xl font-bold {filteredNotifications.some(n => n.type === 'info') ? 'text-blue-600 dark:text-blue-300' : 'text-gray-500 dark:text-slate-300'}">{filteredNotifications.filter(n => n.type === 'info').length}</p>
        </div>
        <div 
          className={`rounded-lg border p-3 ${
            filteredNotifications.some(n => n.type === 'warning') ? 'bg-amber-50 border-amber-200 text-amber-600' : 'bg-gray-200 text-gray-400'
          }`}
          style={{minHeight: '80px'}}
        >
          <p className="text-xs font-medium text-gray-500 dark:text-slate-400 uppercase tracking-wider">Warning</p>
          <p className="text-2xl font-bold {filteredNotifications.some(n => n.type === 'warning') ? 'text-amber-600 dark:text-amber-300' : 'text-gray-500 dark:text-slate-300'}">{filteredNotifications.filter(n => n.type === 'warning').length}</p>
        </div>
        <div 
          className={`rounded-lg border p-3 ${
            filteredNotifications.some(n => n.type === 'success') ? 'bg-green-50 border-green-200 text-green-600' : 'bg-gray-200 text-gray-400'
          }`}
          style={{minHeight: '80px'}}
        >
          <p className="text-xs font-medium text-gray-500 dark:text-slate-400 uppercase tracking-wider">Success</p>
          <p className="text-2xl font-bold {filteredNotifications.some(n => n.type === 'success') ? 'text-green-600 dark:text-green-400' : 'text-gray-500 dark:text-slate-300'}">{filteredNotifications.filter(n => n.type === 'success').length}</p>
        </div>
        <div 
          className={`rounded-lg border p-3 ${
            filteredNotifications.some(n => n.type === 'danger') ? 'bg-red-50 border-red-200 text-red-600' : 'bg-gray-200 text-gray-400'
          }`}
          style={{minHeight: '80px'}}
        >
          <p className="text-xs font-medium text-gray-500 dark:text-slate-400 uppercase tracking-wider">Urgent</p>
          <p className="text-2xl font-bold {filteredNotifications.some(n => n.type === 'danger') ? 'text-red-600 dark:text-red-300' : 'text-gray-500 dark:text-slate-300'}">{filteredNotifications.filter(n => n.type === 'danger').length}</p>
        </div>
      </div>

      {/* Notifications list or grid */}
      {view === 'grid' && filteredNotifications.length > 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {filteredNotifications.map(n => (
            <div key={n.id} className="rounded-lg border p-3 hover:bg-blue-50 dark:hover:bg-slate-700 transition-colors">
              <div className="flex items-start gap-2">
                <span className={`w-3 h-3 mr-2 ${TYPE_OPTIONS.find(o => o.value === n.type)?.color || 'text-gray-500'}`} />
                <div>
                  <p className="font-semibold text-gray-900 dark:text-slate-100 truncate">{n.title}</p>
                  <p className="text-xs text-gray-500 dark:text-slate-400 line-clamp-2">{n.message}</p>
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-xs text-gray-500 dark:text-slate-300">{n.targetUserName}</span>
                <span className="text-xs text-gray-400">{n.recipientCount} recipients</span>
              </div>
              <button onClick={() => handleView(n)} className="text-blue-600 text-sm hover:underline">View Details</button>
            </div>
          ))}
        </div>
      ) : (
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
                  <th onClick={() => handleSort('createdAt')} className="px-5 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Created {sortKey === 'createdAt' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
                  <th onClick={() => handleSort('recipientCount')} className="px-5 py-3 text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase cursor-pointer select-none hover:bg-gray-100 dark:hover:bg-slate-600">Recipients {sortKey === 'recipientCount' ? (sortDir === 'asc' ? '▲' : '▼') : ''}</th>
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
                  const isDeleting = deletingId === n.id;
                  const totalTargets = (n.targetUserId === 'ALL' || n.targetUserId === 'everyone') ? users.length : 1;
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
                        <span className={`font-semibold ${n.dismissedBy.length >= (n.recipientCount || 1) ? 'text-green-600' : 'text-amber-500'}`}>
                          {n.dismissedBy.length}
                        </span>
                        <span className="text-gray-400 text-xs"> / {n.recipientCount || totalTargets}</span>
                      </td>
                      <td className="px-5 py-4 flex items-center gap-3">
                        <button aria-label="Edit"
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
                        <button
                          onClick={() => handleView(n)}
                          className="text-green-600 text-sm hover:underline disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal for sending notification */}
      {showModal && (
        <SendModal
          users={users}
          currentUser={currentUser}
          onClose={() => setShowModal(false)}
          onSend={handleSend}
        />
      )}

      {/* Edit modal */}
      {editingNotification && (
        <EditNotificationModal
          notification={editingNotification}
          onClose={() => setEditingNotification(null)}
          onSaved={handleEdited}
        />
      )}

      {/* Notification banner preview */}
      {selectedNotification && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100">Preview</h2>
              <button aria-label="Close" onClick={() => setSelectedNotification(null)} className="p-2 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700"><FiX className="w-5 h-5" /></button>
            </div>
            <div className="p-4 rounded-lg mb-4" style={{
              background: selectedNotification.type === 'info' ? 'bg-blue-50' :
                        selectedNotification.type === 'warning' ? 'bg-amber-50' :
                        selectedNotification.type === 'success' ? 'bg-green-50' : 'bg-red-50',
              border: `1px solid ${selectedNotification.type === 'info' ? 'blue-500' :
                        selectedNotification.type === 'warning' ? 'amber-500' :
                        selectedNotification.type === 'success' ? 'green-500' : 'red-500'}`,
              color: selectedNotification.type === 'info' ? 'text-blue-800' :
                     selectedNotification.type === 'warning' ? 'text-amber-800' :
                     selectedNotification.type === 'success' ? 'text-green-800' : 'text-red-800'
            }}>
              <div className="flex items-start gap-3">
                <FiInfo className="w-6 h-6 text-blue-500 mt-1" />
                <div className="flex-1">
                  <p className="font-semibold text-lg">{selectedNotification.title}</p>
                  <p className="text-base text-gray-700">{selectedNotification.message}</p>
                  <p className="text-sm text-gray-500">From: {selectedNotification.createdByName}</p>
                  {selectedNotification.actionUrl && (
                    <a href={selectedNotification.actionUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline mt-2 block">
                      {selectedNotification.actionLabel || 'View Details'}
                    </a>
                  )}
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setSelectedNotification(null)} className="flex-1 bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 py-2 rounded-lg hover:bg-gray-300 dark:hover:bg-slate-600 font-medium">Close</button>
              <button onClick={() => handleDismiss(selectedNotification.id)} className="flex-1 bg-red-600 text-white py-2 rounded-lg hover:bg-red-700 font-medium">Dismiss</button>
            </div>
          </div>
        </div>
      )}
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
    targetType: 'specific' as 'specific' | 'role' | 'all',
    targetUserId: '',
    targetRole: '',
    targetUserName: '',
    showBanner: true,
    requiresAcknowledgement: false,
    actionUrl: '',
    actionLabel: '',
    startAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(), // 30 days default
  });
  const [saving, setSaving] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const targetUserName = form.targetType === 'specific' && form.targetUserId
    ? users.find(u => u.id === form.targetUserId)?.name || ''
    : form.targetType === 'role' && form.targetRole
    ? `Role: ${form.targetRole}`
    : 'Everyone';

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
          createdBy: currentUser?.id,
          createdByName: currentUser?.name,
        }),
      });
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      onSend(await res.json());
      onClose();
      window.dispatchEvent(new Event('notification-created'));
    } catch {
      setSendError('Failed to send notification — please try again.');
    } finally {
      setSaving(false);
    }
  };

  // Update target user name when selections change
  useEffect(() => {
    if (form.targetType === 'specific' && form.targetUserId) {
      setForm(prev => ({ ...prev, targetUserName: users.find(u => u.id === form.targetUserId)?.name || '' }));
    } else if (form.targetType === 'role' && form.targetRole) {
      setForm(prev => ({ ...prev, targetUserName: `Role: ${form.targetRole}` }));
    } else if (form.targetType === 'all') {
      setForm(prev => ({ ...prev, targetUserName: 'Everyone' }));
    }
  }, [form.targetType, form.targetUserId, form.targetRole, users]);

  const inputCls = "w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-blue-500 dark:bg-slate-700 dark:text-slate-100 text-sm";

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-2xl w-full max-w-lg p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100">Send Notification</h2>
          <button aria-label="Close" type="button" onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-slate-300 dark:hover:bg-slate-700 transition-colors">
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
          {/* Target Field */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Target *</label>
            <div className="grid grid-cols-3 gap-2">
              <button key="specific" type="button"
                onClick={() => setForm({ ...form, targetType: 'specific', targetRole: '', targetUserId: '', targetUserName: '' })}
                className={`flex flex-col items-center gap-1 py-1.5 rounded-lg border-2 text-xs font-medium transition-colors ${form.targetType === 'specific' ? 'border-current text-blue-600 bg-blue-50 dark:bg-slate-700' : 'border-gray-200 dark:border-slate-600 text-gray-500 hover:border-gray-300'}`}>
                <span>Specific User</span>
              </button>
              <button key="role" type="button"
                onClick={() => setForm({ ...form, targetType: 'role', targetUserId: '', targetUserName: '' })}
                className={`flex flex-col items-center gap-1 py-1.5 rounded-lg border-2 text-xs font-medium transition-colors ${form.targetType === 'role' ? 'border-current text-amber-600 bg-amber-50 dark:bg-slate-700' : 'border-gray-200 dark:border-slate-600 text-gray-500 hover:border-gray-300'}`}>
                <span>By Role</span>
              </button>
              <button key="all" type="button"
                onClick={() => setForm({ ...form, targetType: 'all', targetUserId: '', targetUserName: '' })}
                className={`flex flex-col items-center gap-1 py-1.5 rounded-lg border-2 text-xs font-medium transition-colors ${form.targetType === 'all' ? 'border-current text-green-600 bg-green-50 dark:bg-slate-700' : 'border-gray-200 dark:border-slate-600 text-gray-500 hover:border-gray-300'}`}>
                <span>Everyone</span>
              </button>
            </div>

            {/* Specific User Selector */}
            {form.targetType === 'specific' && (
              <div className="mt-2">
                <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-0.5">Select User</label>
                <select aria-label="Target user" value={form.targetUserId} onChange={e => setForm({ ...form, targetUserId: e.target.value, targetUserName: '' })} className={inputCls}>
                  <option value="">-- Select User --</option>
                  {users.filter(u => u.id !== currentUser?.id).map(u => (
                    <option key={u.id} value={u.id}>{u.name} ({u.role})</option>
                  ))}
                </select>
                <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">Only active company users</p>
              </div>
            )}

            {/* Role Selector */}
            {form.targetType === 'role' && (
              <div className="mt-2">
                <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-0.5">Select Role</label>
                <select aria-label="Target role" value={form.targetRole} onChange={e => setForm({ ...form, targetRole: e.target.value, targetUserName: '' })} className={inputCls}>
                  <option value="">-- Select Role --</option>
                  {/* Roles would come from the system - using common roles for now */}
                  <option value="ADMIN">Admin</option>
                  <option value="MANAGER">Manager</option>
                  <option value="USER">User</option>
                  <option value="INVENTORY_MANAGER">Inventory Manager</option>
                </select>
              </div>
            )}

            {/* Everyone option shows count */}
            {form.targetType === 'all' && (
              <div className="mt-2">
                <p className="text-xs text-gray-500 dark:text-slate-400">Will target all {users.length} active users in the company.</p>
                <p className="text-xs font-medium text-red-600 dark:text-red-300" title="Requires confirmation">⚠ Requires confirmation before broadcasting</p>
              </div>
            )}
          </div>

          {/* Notification Type */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Type *</label>
            <div className="grid grid-cols-4 gap-2">
              {TYPE_OPTIONS.map(t => {
                const Icon = t.icon;
                return (
                  <button key={t.value} type="button"
                    onClick={() => setForm({ ...form, type: t.value as any })}
                    className={`flex flex-col items-center gap-1 py-2 rounded-lg border-2 text-xs font-medium transition-colors
                      ${form.type === t.value ? `border-current ${t.color} ${t.bg}` : `border-gray-200 dark:border-slate-600 text-gray-500 hover:border-gray-300`}`}>
                    <Icon className="w-4 h-4" />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Title *</label>
            <input type="text" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })}
              required className={inputCls} placeholder="e.g. Stock Level Alert" />
            <p className="text-xs text-gray-500 dark:text-slate-400">Max 150 characters</p>
          </div>

          {/* Message */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Message *</label>
            <textarea value={form.message ?? ''} onChange={e => setForm({ ...form, message: e.target.value })}
              required rows={3} className={inputCls} placeholder="Write your notification message here..." />
            <p className="text-xs text-gray-500 dark:text-slate-400">Max 2000 characters</p>
          </div>

          {/* Additional Options */}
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

          {/* Show Banner */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Show as top page banner</label>
            <select aria-label="Show banner" value={String(form.showBanner)} onChange={e => setForm({ ...form, showBanner: e.target.value === 'true' })} className={inputCls}>
              <option value="true">Enabled</option>
              <option value="false">Disabled</option>
            </select>
          </div>

          {/* Require Acknowledgment */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Require acknowledgement</label>
            <select aria-label="Requires acknowledgement" value={String(form.requiresAcknowledgement)} onChange={e => setForm({ ...form, requiresAcknowledgement: e.target.value === 'true' })} className={inputCls}>
              <option value="false">No</option>
              <option value="true">Yes - user must acknowledge</option>
            </select>
            <p className="text-xs text-gray-500 dark:text-slate-400">Notification will remain visible until acknowledged or expired</p>
          </div>

          {/* Date Range */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Start Date & Time</label>
            <input type="datetime-local" value={form.startAt} onChange={e => setForm({ ...form, startAt: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Expiry Date & Time</label>
            <input type="datetime-local" value={form.expiresAt} onChange={e => setForm({ ...form, expiresAt: e.target.value })} className={inputCls} />
          </div>

          {/* Optional Action Link */}
          {form.type !== 'danger' && (
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Optional Action Link</label>
            <div className="grid grid-cols-2 gap-2">
              <input type="text" value={form.actionUrl || ''} onChange={e => setForm({ ...form, actionUrl: e.target.value })} className={inputCls} placeholder="URL" />
              <input type="text" value={form.actionLabel || ''} onChange={e => setForm({ ...form, actionLabel: e.target.value })} className={inputCls} placeholder="Label" />
            </div>
            <p className="text-xs text-gray-500 dark:text-slate-400">Leave blank for no action link</p>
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

function EditNotificationModal({ notification, onClose, onSaved }: {
  notification: Notification;
  onClose: () => void;
  onSaved: (n: Notification) => void;
}) {
  const [form, setForm] = useState({
    title: notification.title,
    message: notification.message,
    type: notification.type,
    showBanner: notification.showBanner,
    requiresAcknowledgement: notification.requiresAcknowledgement,
    actionUrl: notification.actionUrl || '',
    actionLabel: notification.actionLabel || '',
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
          <button aria-label="Close" type="button" onClick={onClose} className="p-1 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-slate-300 dark:hover:bg-slate-700 transition-colors">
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
            <label className="block text-sm font-medium text-gray-700 dark:text-slate-300 mb-1">Type *</label>
            <div className="grid grid-cols-4 gap-2">
              {TYPE_OPTIONS.map(t => {
                const Icon = t.icon;
                return (
                  <button key={t.value} type="button"
                    onClick={() => setForm({ ...form, type: t.value as any })}
                    className={`flex flex-col items-center gap-1 py-2 rounded-lg border-2 text-xs font-medium transition-colors
                      ${form.type === t.value ? `border-current ${t.color} ${t.bg}` : `border-gray-200 dark:border-slate-600 text-gray-500 hover:border-gray-300`}`}>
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
