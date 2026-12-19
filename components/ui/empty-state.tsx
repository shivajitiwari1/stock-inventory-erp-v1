'use client';

import * as React from 'react';

export interface EmptyStateProps {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}

export function EmptyState({ title, description, action, icon }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {icon && (
        <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-gray-200 bg-gray-50 text-gray-400 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-400">
          {icon}
        </div>
      )}
      {title && (
        <h3 className="text-base font-semibold text-gray-900 dark:text-slate-100">{title}</h3>
      )}
      {description && (
        <p className="mx-auto mt-1.5 max-w-sm text-sm text-gray-500 dark:text-slate-400">
          {description}
        </p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-lg bg-gray-200/80 dark:bg-white/[0.07] ${className ?? ''}`}
    />
  );
}

export interface SkeletonTextProps {
  lines?: number;
}

export function SkeletonText({ lines = 3 }: SkeletonTextProps) {
  return (
    <div className="space-y-3">
      {Array.from({ length: lines }).map((_, i) => (
        <div
          key={i}
          className={`h-4 animate-pulse rounded-lg bg-gray-200/80 dark:bg-white/[0.07] ${i % 2 === 0 ? 'w-3/4' : 'w-1/2'}`}
        />
      ))}
    </div>
  );
}
