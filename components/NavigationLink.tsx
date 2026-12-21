'use client';

import Link, { useLinkStatus } from 'next/link';
import type { ComponentProps } from 'react';

function PendingHint() {
  const { pending } = useLinkStatus();

  return pending ? <span hidden aria-hidden="true" data-erp-route-pending="true" /> : null;
}

/** Client-side link with feedback while a protected route is being authorized.
 * Prefetch stays off by default: avoid eager database/auth traffic for every
 * visible navigation link, and retain existing online authorization behavior.
 */
export default function NavigationLink({
  children,
  style,
  prefetch = false,
  ...props
}: ComponentProps<typeof Link>) {
  return (
    <Link {...props} prefetch={prefetch} style={{ position: 'relative', ...style }}>
      {children}
      <PendingHint />
    </Link>
  );
}
