'use client';

import { useEffect, useState, useCallback } from 'react';
import { FiX, FiInfo, FiAlertTriangle, FiCheckCircle, FiAlertCircle } from 'react-icons/fi';
import { useAuth } from './AuthContext';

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
  recipientCount?: number;
  unreadCount?: number;
  readCount?: number;
  acknowledgedCount?: number;
  dismissedCount?: number;
}

const typeStyles = {
  info:    { bar: 'bg-blue-600',  bg: 'bg-blue-50 dark:bg-blue-900/30',   border: 'border-blue-400',  text: 'text-blue-800 dark:text-blue-200',  icon: FiInfo          },
  warning: { bar: 'bg-amber-500', bg: 'bg-amber-50 dark:bg-amber-900/30', border: 'border-amber-400', text: 'text-amber-800 dark:text-amber-200', icon: FiAlertTriangle },
  success: { bar: 'bg-green-600', bg: 'bg-green-50 dark:bg-green-900/30', border: 'border-green-400', text: 'text-green-800 dark:text-green-300', icon: FiCheckCircle   },
  danger:  { bar: 'bg-red-600',   bg: 'bg-red-50 dark:bg-red-900/30',     border: 'border-red-400',   text: 'text-red-800 dark:text-red-200',     icon: FiAlertCircle   },
};

export default function NotificationBanner() {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [lastFetch, setLastFetch] = useState<Date | null>(null);

  const fetchNotifications = useCallback(async () => {
    if (!user || user.role === 'ADMIN') {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const res = await fetch('/api/notifications?targetType=user', {
        headers: {
          'Accept': 'application/json',
        },
      });
      if (!res.ok) return;
      const all: Notification[] = await res.json();
      // Show notifications targeted at this user or ALL, not yet dismissed by this user
      const visible = all.filter(n =>
        (n.targetUserId === 'ALL' || n.targetUserId === 'everyone' || n.targetUserId === user.id) &&
        !n.dismissedBy.includes(user.id) &&
        n.isActive
      );
      setNotifications(visible);
      
      // Count unread/unseened notifications
      let unread = 0;
      visible.forEach(n => {
        const hasSeen = n.dismissedBy.includes(user.id);
        const hasRead = n.recipientCount && n.recipientCount > 0; // simplified
        if (!hasSeen && !hasRead) {
          unread++;
        }
      });
      setUnreadCount(unread);
      setLastFetch(new Date());
    } catch (error) {
      console.error('Failed to fetch notifications:', error);
      setNotifications([]);
      setUnreadCount(0);
    }
  }, [user]);

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 60000);
    window.addEventListener('notification-created', fetchNotifications);
    return () => {
      clearInterval(interval);
      window.removeEventListener('notification-created', fetchNotifications);
    };
  }, [fetchNotifications]);

  const dismiss = async (id: string) => {
    if (!user) return;
    const removed = notifications.find(n => n.id === id);
    // Optimistic remove
    setNotifications(prev => prev.filter(n => n.id !== id));
    try {
      await fetch(`/api/notifications/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dismissUserId: user.id }),
      });
    } catch (error) {
      console.error('Failed to dismiss notification:', error);
      // Revert optimistic removal
      if (removed) setNotifications(prev => [...prev, removed]);
    }
  };

  const markRead = async (id: string) => {
    if (!user) return;
    try {
      await fetch(`/api/notifications/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'markRead' }),
      });
      // Refresh notifications
      fetchNotifications();
    } catch (error) {
      console.error('Failed to mark as read:', error);
    }
  };

  const markAcknowledged = async (id: string) => {
    if (!user) return;
    try {
      await fetch(`/api/notifications/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'markAcknowledged' }),
      });
      fetchNotifications();
    } catch (error) {
      console.error('Failed to acknowledge:', error);
    }
  };

  if (!notifications.length) return null;

  return (
    <div className="space-y-2 mb-4">
      {notifications.map(n => {
        const style = typeStyles[n.type] || typeStyles.info;
        const Icon = style.icon;
        return (
          <div key={n.id}
            className={`flex items-start gap-3 rounded-lg border ${style.bg} ${style.border} overflow-hidden shadow-sm`}
            style={{animation: 'slideIn 0.3s ease-out'}}>
            {/* Left color bar */}
            <div className={`w-1.5 self-stretch shrink-0 ${style.bar}`} />
            <Icon className={`w-5 h-5 mt-3 shrink-0 ${style.text}`} />
            <div className="flex-1 py-3 pr-2 min-w-0">
              <p className={`font-semibold text-sm ${style.text}`}>{n.title}</p>
              <p className={`text-sm mt-0.5 ${style.text} opacity-90`}>{n.message}</p>
              <p className={`text-xs mt-1 ${style.text} opacity-60`}>
                From {n.createdByName} · {new Date(n.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                {n.requiresAcknowledgement && (
                  <span className="ml-2 text-xs font-medium text-red-600">
                    Acknowledge
                  </span>
                )}
                </p>
            </div>
            <button onClick={() => dismiss(n.id)}
              className={`p-2 mt-1 mr-1 rounded-lg ${style.text} hover:bg-black/10 transition-colors shrink-0`}
              title="Dismiss">
              <FiX className="w-4 h-4" />
            </button>
            {n.requiresAcknowledgement && (
              <button onClick={() => markAcknowledged(n.id)}
                className={`p-1 rounded-lg bg-green-100 text-green-800 text-sm hover:bg-green-200 transition-colors shrink-0`}
                title="Acknowledge">
                <FiCheckCircle className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        );
      })}
      <div className="text-xs text-gray-500 dark:text-slate-300">
        {unreadCount > 0 ? `You have ${unreadCount} unread notification(s)` : 'All notifications viewed'}
      </div>
    </div>
  );
}
