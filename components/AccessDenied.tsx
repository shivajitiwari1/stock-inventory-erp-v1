'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/AuthContext';
import { FiShield, FiCheckCircle, FiArrowLeft, FiHome } from 'react-icons/fi';

interface AccessDeniedProps {
  originalUrl: string;
  reason: 'module-disabled' | 'feature-disabled' | 'insufficient-permissions' | 'expired-subscription' | 'restricted-project' | 'unknown';
  moduleKey?: string;
}

export function AccessDenied({ originalUrl, reason, moduleKey }: AccessDeniedProps) {
  const { user } = useAuth();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  // Safely determine dark mode using useEffect for browser-only APIs
  const [isDarkMode, setIsDarkMode] = useState(() => {
    // Server-side default
    return false;
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const htmlClass = document.documentElement.classList.contains('dark');
      setIsDarkMode(prefersDark || htmlClass);
    }
  }, []);

  // Safely decode URL - use decodeURI instead of decodeURIComponent to avoid throwing
  const safeOriginalUrl = typeof originalUrl === 'string'
    ? decodeURI(originalUrl).replace(/%5C/g, '/').replace(/[^\x20-\x7E\n\r\t\/]/g, '')
    : '/';

  const getPermissionMessage = () => {
    switch (reason) {
      case 'module-disabled':
        if (moduleKey === 'dmr') {
          return "DMR Excel Import is not enabled for your company. Please contact your administrator.";
        }
        return `The ${moduleKey || 'module'} is not enabled for your company. Please contact your administrator.`;
      case 'feature-disabled':
        return 'This feature is not available for your company. Please contact your administrator.';
      case 'insufficient-permissions':
        return 'You do not have sufficient permissions to access this page. Please contact your administrator.';
      case 'expired-subscription':
        return 'Your subscription has expired. Please renew to access this feature.';
      case 'restricted-project':
        return 'You do not have access to this project. Please contact your administrator.';
      default:
        return 'Access denied.';
    }
  };

  // Determine if user has DMR module access for "Back to DMR Register" button
  const hasDmrAccess = user?.modules?.includes('dmr');

  const getNavigationButtons = () => {
    // Bug 3 fix: Show Back to DMR Register only for module-disabled DMR cases AND when user has DMR access
    const isDmrModuleDisabled = reason === 'module-disabled' && moduleKey === 'dmr';

    // Only show "Back to DMR Register" when:
    // 1. The denial is for the DMR module specifically
    // 2. The user has DMR module access (they can actually go back to DMR)
    const showBackToDmr = isDmrModuleDisabled && hasDmrAccess;

    switch (reason) {
      case 'module-disabled':
        return (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            {showBackToDmr && (
              <Link
                href="/dmr"
                className="flex-1 flex items-center justify-center py-2 px-4 rounded-lg text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-300 focus:ring-offset-2 gap-2"
                onClick={() => router?.replace('/dmr')}
                aria-label="Back to DMR Register"
              >
                <FiArrowLeft className="h-4 w-4" /> Back to DMR Register
              </Link>
            )}
            {!showBackToDmr && (
              <span className="flex-1 flex items-center justify-center py-2 px-4 rounded-lg text-sm font-medium text-gray-600 opacity-50 cursor-not-allowed">
                <FiArrowLeft className="h-4 w-4 text-gray-400" /> Back to DMR Register
              </span>
            )}
            <Link
              href="/dashboard"
              className="flex-1 flex items-center justify-center py-2 px-4 rounded-lg text-sm font-medium text-gray-700 dark:text-slate-200 bg-gray-100 hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-gray-300 focus:ring-offset-2 gap-2"
              aria-label="Go to Dashboard"
            >
              <FiHome className="h-4 w-4" /> Go to Dashboard
            </Link>
          </div>
        );
      case 'feature-disabled':
        return (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href="/dashboard"
              className="flex-1 flex items-center justify-center py-2 px-4 rounded-lg text-sm font-medium text-gray-700 dark:text-slate-200 bg-gray-100 hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-gray-300 focus:ring-offset-2 gap-2"
              aria-label="Go to Dashboard"
            >
              <FiHome className="h-4 w-4" /> Go to Dashboard
            </Link>
          </div>
        );
      case 'insufficient-permissions':
      case 'restricted-project':
        return (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href="/dashboard"
              className="flex-1 flex items-center justify-center py-2 px-4 rounded-lg text-sm font-medium text-gray-700 dark:text-slate-200 bg-gray-100 hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-gray-300 focus:ring-offset-2 gap-2"
              aria-label="Go to Dashboard"
            >
              <FiHome className="h-4 w-4" /> Go to Dashboard
            </Link>
          </div>
        );
      case 'expired-subscription':
        return (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href="/billing"
              className="flex-1 flex items-center justify-center py-2 px-4 rounded-lg text-sm font-medium text-gray-700 dark:text-slate-200 bg-gray-100 hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-gray-300 focus:ring-offset-2 gap-2"
              aria-label="Manage Subscription"
            >
              <FiHome className="h-4 w-4" /> Manage Subscription
            </Link>
            <Link
              href="/dashboard"
              className="flex-1 flex items-center justify-center py-2 px-4 rounded-lg text-sm font-medium text-gray-700 dark:text-slate-200 bg-gray-100 hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-gray-300 focus:ring-offset-2 gap-2"
              aria-label="Go to Dashboard"
            >
              <FiHome className="h-4 w-4" /> Go to Dashboard
            </Link>
          </div>
        );
      default:
        return (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href="/dashboard"
              className="flex-1 flex items-center justify-center py-2 px-4 rounded-lg text-sm font-medium text-gray-700 dark:text-slate-200 bg-gray-100 hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-gray-300 focus:ring-offset-2 gap-2"
              aria-label="Go to Dashboard"
            >
              <FiHome className="h-4 w-4" /> Go to Dashboard
            </Link>
          </div>
        );
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-white dark:bg-[#0b1220]">
      <div className="w-full max-w-md space-y-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-red-100 dark:bg-red-900/20 flex items-center justify-center mx-auto mb-6">
          <svg
            className="w-7 h-7 text-red-600 dark:text-red-400"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path d="M13 2L3 14h9l-1 8 10-12h-9l9-9z" />
            <circle cx="3" cy="14" r="1" />
            <circle cx="21" cy="14" r="1" />
          </svg>
        </div>

        <h1 className="text-2xl font-bold text-gray-900 dark:text-white text-[var(--erp-heading-color,inherit)] mb-2">
          Access Denied
        </h1>

        <p className="text-lg text-gray-600 dark:text-slate-300 mb-6 [var(--erp-message-color,inherit)]">
          {getPermissionMessage()}
        </p>

        <div className="bg-gray-50 dark:bg-[#1a2434] rounded-xl p-4 mb-6 text-sm text-gray-500 dark:text-slate-400">
          <strong className="text-gray-900 dark:text-white">You were attempting to access:</strong>
          <br />
          <code className="block mt-1 break-all text-gray-900 dark:text-white">{safeOriginalUrl}</code>
        </div>

        {getNavigationButtons()}
      </div>
    </div>
  );
}