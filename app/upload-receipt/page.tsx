'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import PageLoader from '@/components/PageLoader';

/**
 * Standalone Upload Physical Receipt was removed from navigation.
 * Supporting documents are uploaded within each transaction (GRN/MRN etc.).
 * Keep route as a safe redirect to preserve old links/bookmarks.
 */
export default function UploadReceiptPage() {
  const router = useRouter();
  useEffect(() => { router.replace('/grn'); }, [router]);
  return <PageLoader />;
}
