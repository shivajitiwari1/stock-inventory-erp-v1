'use client';

import { notFound } from 'next/navigation';
import { useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { FiShield, FiArrowLeft, FiHome } from 'react-icons/fi';
import { useAuth } from '@/components/AuthContext';
import { AccessDenied } from '@/components/AccessDenied';

export default function AccessDeniedPage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const reason = (searchParams?.get('reason') as
    | 'module-disabled'
    | 'feature-disabled'
    | 'insufficient-permissions'
    | 'expired-subscription'
    | 'restricted-project'
    | 'unknown') || 'unknown';

  const moduleKey = searchParams?.get('moduleKey') as string | undefined;

  const originalUrl = decodeURIComponent(searchParams?.get('originalUrl') || window?.location?.pathname || '/') || '/';

  useEffect(() => {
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

  if (reason === 'unknown') {
    router.replace('/dashboard');
    return null;
  }

  return (
    <AccessDenied
      originalUrl={originalUrl}
      reason={reason}
      moduleKey={moduleKey}
    />
  );
}