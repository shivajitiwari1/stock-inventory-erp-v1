'use client';

import * as React from 'react';
import Link from 'next/link';

export interface PageHeaderProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  breadcrumbs?: Array<{ label: string; href: string }>;
  eyebrow?: string;
}

export function PageHeader({ title, description, action, breadcrumbs, eyebrow }: PageHeaderProps) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs text-gray-500 dark:text-slate-400">
            {breadcrumbs.map((crumb, i) => (
              <React.Fragment key={crumb.label}>
                {i > 0 && <span className="mx-0.5 text-gray-300 dark:text-slate-600">/</span>}
                <Link href={crumb.href} className="transition-colors hover:text-blue-600 dark:hover:text-blue-400">
                  {crumb.label}
                </Link>
              </React.Fragment>
            ))}
          </div>
        )}
        {eyebrow && (
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-blue-600 dark:text-blue-400">
            {eyebrow}
          </p>
        )}
        <h1 className="text-[1.55rem] font-bold leading-tight tracking-tight text-gray-900 sm:text-3xl dark:text-slate-100">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 max-w-2xl text-sm text-gray-500 dark:text-slate-400">{description}</p>
        )}
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-2.5">{action}</div>}
    </div>
  );
}
