'use client';

import { notFound } from 'next/navigation';
import { useSearchParams, usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FiShield, FiArrowLeft, FiHome } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';
import { AccessDenied } from '@/components/AccessDenied';

export default function AccessDeniedPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const path = usePathname();

  // Extract query parameters with safe fallbacks
  const reasonParam = searchParams?.get('reason');
  const reason = (reasonParam as
    | 'module-disabled'
    | 'feature-disabled'
    | 'insufficient-permissions'
    | 'expired-subscription'
    | 'restricted-project'
    | 'unknown') || 'unknown';

  const moduleKey = searchParams?.get('moduleKey') as string | undefined;

  // Bug 4 fix: Safely decode originalUrl - avoid decodeURIComponent throwing
  // Use safe fallback and avoid browser-only window references during initial render
  const [originalUrl, setOriginalUrl] = useState<string>('/');
  const [decoded, setDecoded] = useState<boolean>(false);

  useEffect(() => {
    // Safe URL decoding - use decodeURI which doesn't throw on invalid sequences
    let url: string = '/';
    try {
      const rawUrl = searchParams?.get('originalUrl') || path;
      if (typeof rawUrl === 'string' && rawUrl.length > 0) {
        // Replace encoded backslashes with forward slashes for safety
        url = decodeURI(rawUrl).replace(/%5C/g, '/');
        // Strip non-safe characters
        url = url.replace(/[^\x20-\x7E\n\r\t\/]/g, '');
      }
    } catch (e) {
      // Fall through to default
    }
    setOriginalUrl(url);
    setDecoded(true);
  }, [searchParams, path]);

  // If not decoded yet, use path as fallback
  const displayUrl = decoded ? originalUrl : path || '/';

  useEffect(() => {
    // Update document title based on reason
    const titleMap: Record<string, string> = {
      'module-disabled': 'Access Denied - Module Disabled',
      'feature-disabled': 'Access Denied - Feature Disabled',
      'insufficient-permissions': 'Access Denied - Insufficient Permissions',
      'expired-subscription': 'Access Denied - Expired Subscription',
      'restricted-project': 'Access Denied - Restricted Project',
      unknown: 'Access Denied',
    };
    if (typeof document !== 'undefined') {
      document.title = titleMap[reason] || 'Access Denied';
    }
  }, [reason]);

  // Bug 4 fix: Redirect to dashboard if no reason is provided (prevents infinite loop)
  if (reason === 'unknown') {
    router.replace('/dashboard');
    return null;
  }

  // Determine if user has DMR module access for potential "Back to DMR Register"
  const { user } = useAuth();
  const hasDmrAccess = user?.modules?.includes('dmr');

  return (
    <AccessDenied
      originalUrl={displayUrl}
      reason={reason}
      moduleKey={moduleKey}
    />
  );
}