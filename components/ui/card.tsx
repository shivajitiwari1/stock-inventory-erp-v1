'use client';

import * as React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  className?: string;
  header?: React.ReactNode;
  footer?: React.ReactNode;
}

export function Card({ className, children, header, footer, ...rest }: CardProps) {
  return (
    <div
      className={`rounded-2xl border border-gray-200/90 bg-gradient-to-b from-white to-slate-50/70 shadow-sm shadow-slate-200/60 dark:border-white/[0.08] dark:from-[#131f34] dark:to-[#0f1a2c] dark:shadow-[0_22px_46px_-28px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.04)] ${className ?? ''}`}
      {...rest}
    >
      {header && <div className="flex flex-col space-y-1.5 border-b border-gray-100 p-5 sm:p-6 dark:border-white/[0.07]">{header}</div>}
      <div className={header ? 'p-5 sm:p-6' : 'p-6 pt-0'}>{children}</div>
      {footer && <div className="flex items-center border-t border-gray-100 p-5 sm:p-6 dark:border-white/[0.07]">{footer}</div>}
    </div>
  );
}

export interface CardHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  title?: string;
  description?: string;
  action?: React.ReactNode;
}

export function CardHeader({ className, title, description, action, children }: CardHeaderProps & { className?: string }) {
  return (
    <div className={`flex flex-col space-y-1 p-5 sm:p-6 ${className ?? ''}`}>
      {(title || action) && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h3 className="text-base font-semibold leading-none tracking-tight text-gray-900 dark:text-slate-100">
                {title}
              </h3>
            )}
            {description && (
              <p className="mt-1.5 text-sm text-gray-500 dark:text-slate-400">{description}</p>
            )}
          </div>
          {action && <div className="flex items-center gap-3">{action}</div>}
        </div>
      )}
      {children}
    </div>
  );
}

export function CardContent({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={`p-6 pt-0 ${className ?? ''}`}>{children}</div>
  );
}

export function CardFooter({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={`flex items-center p-6 pt-0 ${className ?? ''}`}>{children}</div>
  );
}

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' | 'info';
}

const badgeVariants: Record<string, string> = {
  default: 'border-transparent bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-400/20',
  secondary: 'border-transparent bg-gray-100 text-gray-700 dark:bg-white/[0.08] dark:text-slate-300 dark:border-white/10',
  destructive: 'border-transparent bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300 dark:border-red-400/20',
  outline: 'border-gray-200 bg-white text-gray-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200',
  success: 'border-transparent bg-green-50 text-green-700 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/20',
  warning: 'border-transparent bg-yellow-50 text-yellow-700 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/20',
  info: 'border-transparent bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-400/20',
};

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1 ${badgeVariants[variant]} ${className ?? ''}`}
      {...props}
    />
  );
}
