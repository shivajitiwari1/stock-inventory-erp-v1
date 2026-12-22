'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Standalone Upload Physical Receipt was removed from navigation.
 * Supporting documents are uploaded within each transaction (GRN/MRN etc.).
 * Keep route as a safe redirect to preserve old links/bookmarks.
 */
export default function UploadReceiptPage() {
  const router = useRouter();
  useEffect(() => { router.replace('/grn'); }, [router]);
  return (
    <div className="p-6 text-sm text-gray-600 dark:text-slate-400">
      Upload Physical Receipt has moved. Redirecting to GRN...
    </div>
  );
}
