'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { FiBell } from 'react-icons/fi';
import { useAuth } from './AuthContext';

interface BellNotification { targetUserId: string; dismissedBy: string[]; isActive: boolean; unreadForMe?: boolean }

/** Header notification bell with unread badge (tenant portal only). */
export default function NotificationsBell({ className = '' }: { className?: string }) {
  const { user } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchUnread = useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch('/api/notifications?targetType=user', { headers: { Accept: 'application/json' } });
      if (!res.ok) return;
      const all: BellNotification[] = await res.json();
      // The API resolves per-user read/dismiss state: only genuinely unread items count.
      const unread = (Array.isArray(all) ? all : []).filter((n) => n.unreadForMe === true);
      setUnreadCount(unread.length);
    } catch {
      setUnreadCount(0);
    }
  }, [user]);

  useEffect(() => {
    const timer = setTimeout(fetchUnread, 0);
    const interval = setInterval(fetchUnread, 60000);
    window.addEventListener('notification-created', fetchUnread);
    window.addEventListener('notification-read', fetchUnread);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      window.removeEventListener('notification-created', fetchUnread);
      window.removeEventListener('notification-read', fetchUnread);
    };
  }, [fetchUnread]);

  if (!user) return null;

  return (
    <Link
      href="/notifications"
      title="Notifications"
      aria-label={`Notifications${unreadCount ? ` (${unreadCount} unread)` : ''}`}
      className={`relative grid h-9 w-9 place-items-center rounded-xl border border-gray-200 bg-white text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/[0.08] dark:hover:text-white ${className}`}
    >
      <FiBell className="h-[18px] w-[18px]" />
      {unreadCount > 0 && (
        <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </Link>
  );
}
