'use client';

import Link, { useLinkStatus } from 'next/link';
import type { ComponentProps } from 'react';

function PendingHint() {
  const { pending } = useLinkStatus();

  return (
    <>
      <span
        aria-hidden="true"
        className={pending ? 'motion-safe:animate-spin' : ''}
        style={{
          position: 'absolute',
          top: 4,
          right: 4,
          width: 10,
          height: 10,
          border: '1.5px solid currentColor',
          borderTopColor: 'transparent',
          borderRadius: '50%',
          opacity: pending ? 0.9 : 0,
          pointerEvents: 'none',
        }}
      />
      <span className="sr-only" role="status">
        {pending ? 'Loading page…' : ''}
      </span>
    </>
  );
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
