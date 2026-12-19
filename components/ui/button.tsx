'use client';

import * as React from 'react';

const variants: Record<string, string> = {
  default: 'bg-blue-600 bg-gradient-to-br from-blue-500 to-blue-700 text-white shadow-[0_10px_20px_-10px_rgba(37,99,235,0.75)] hover:brightness-110 dark:from-blue-500 dark:to-blue-700',
  destructive: 'bg-red-600 bg-gradient-to-br from-red-500 to-red-700 text-white shadow-[0_10px_20px_-10px_rgba(185,28,28,0.65)] hover:brightness-110',
  outline: 'border border-gray-200 bg-white text-gray-700 shadow-sm hover:bg-gray-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]',
  secondary: 'bg-gray-100 text-gray-800 shadow-sm hover:bg-gray-200 dark:bg-white/[0.08] dark:text-slate-100 dark:hover:bg-white/[0.12]',
  ghost: 'text-gray-600 hover:bg-gray-100 dark:text-slate-300 dark:hover:bg-white/[0.08]',
  link: 'text-blue-600 underline-offset-4 hover:underline dark:text-blue-400',
};

const sizes: Record<string, string> = {
  default: 'h-10 px-4 py-2',
  sm: 'h-9 rounded-lg px-3',
  lg: 'h-11 rounded-xl px-6',
  icon: 'h-10 w-10',
};

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'default', ...props }, ref) => (
    <button
      ref={ref}
      className={`inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-all duration-150 active:translate-y-px focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#0b1220] disabled:pointer-events-none disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className ?? ''}`}
      {...props}
    />
  ),
);
Button.displayName = 'Button';

export { Button };
