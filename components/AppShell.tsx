'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Suspense } from 'react';
import { AuthProvider, useAuth } from '@/components/AuthContext';
import Sidebar from './Sidebar';
import { SidebarProvider, useSidebar } from './SidebarContext';
import { FiMenu } from 'react-icons/fi';
import NotificationBanner from './NotificationBanner';

function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const isLoginPage = pathname === '/login';
  const { isOpen, isMobile, toggle } = useSidebar();
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => { if (!isLoading && !isLoginPage && !user) router.replace('/login'); }, [user, isLoading, isLoginPage, router]);

  useEffect(() => { mainRef.current?.scrollTo({ top: 0 }); }, [pathname]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[#f3f4f6] dark:bg-[#0b1220]">
        <div className="flex flex-col items-center gap-4">
          <div className="h-12 w-12 rounded-full border-2 border-blue-500/25 border-t-blue-500 animate-spin" />
          <p className="text-xs font-medium tracking-wide text-gray-500 dark:text-slate-400">Loading workspace…</p>
        </div>
      </div>
    );
  }

  if (isLoginPage) return <>{children}</>;
  if (!user) return null;

  const mainMargin = isMobile ? 'ml-0' : isOpen ? 'ml-72' : 'ml-[84px]';
  const brand = user.company?.name || 'Stock ERP';
  const brandInitial = brand.slice(0, 1).toUpperCase();

  return (
    <div className="erp-shell h-screen flex w-full overflow-hidden bg-[#f3f4f6] dark:bg-[#0b1220]">
      <Suspense><Sidebar /></Suspense>
      <div className="lg:hidden fixed top-0 left-0 right-0 h-14 z-20 bg-white/90 dark:bg-[#0a1322]/90 backdrop-blur-xl border-b border-gray-200 dark:border-white/[0.07] flex items-center px-4 gap-3">
        <button onClick={toggle} className="p-2 rounded-xl text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-white/[0.07]" aria-label="Open navigation"><FiMenu className="w-5 h-5" /></button>
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-white text-xs font-bold shadow-[0_6px_14px_-6px_rgba(59,130,246,0.8)]">{brandInitial}</span>
        <span className="text-[15px] font-bold text-gray-900 dark:text-white truncate">{brand}</span>
      </div>
      <main ref={mainRef} className={`flex-1 ${mainMargin} pt-20 lg:pt-5 px-3 sm:px-5 lg:px-6 pb-6 overflow-y-auto bg-[#f3f4f6] dark:bg-[#0b1220] transition-all duration-300 min-w-0 print:ml-0 print:pt-0 print:px-0 print:overflow-visible print:bg-white`}>
        {user.portal !== 'platform' ? <NotificationBanner /> : null}
        {children}
      </main>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (['/', '/features', '/industries', '/pricing', '/about', '/support', '/contact', '/register', '/demo', '/forgot-password', '/reset-password'].includes(path) || path.startsWith('/legal/') || path.startsWith('/super-admin')) return <>{children}</>;
  return (
    <AuthProvider key={path === '/login' ? 'login' : 'tenant'}>
      <SidebarProvider>
        <AppLayout>{children}</AppLayout>
      </SidebarProvider>
    </AuthProvider>
  );
}
