'use client';

import * as React from 'react';

type ToastVariant = 'default' | 'success' | 'error' | 'warning' | 'info';

interface ToastProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  variant?: ToastVariant;
}

const variantStyles: Record<ToastVariant, string> = {
  default: 'bg-gray-100 text-gray-900 dark:bg-slate-700 dark:text-slate-100',
  success: 'bg-green-100 text-green-700 dark:bg-green-900/20 dark:text-green-400 border-green-500/30',
  error: 'bg-red-100 text-red-700 dark:bg-red-900/20 dark:text-red-400 border-red-500/30',
  warning: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/20 dark:text-yellow-400 border-yellow-500/30',
  info: 'bg-blue-100 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400 border-blue-500/30',
};

export function Toast({ open, onClose, title, description, variant = 'default' }: ToastProps) {
  if (!open) return null;

  const iconMap: Record<ToastVariant, React.ReactNode> = {
    default: <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" /></svg>,
    success: <svg className="w-4 h-4 text-green-500" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" /></svg>,
    error: <svg className="w-4 h-4 text-red-500" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" /></svg>,
    warning: <svg className="w-4 h-4 text-yellow-500" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0v-2a1 1 0 012 0v2zm-1.886-8.362a.5.5 0 00-.283.894l2.5 5a.5.5 0 00.566 0l2.5-5a.5.5 0 00-.283-.894z" clipRule="evenodd" /></svg>,
    info: <svg className="w-4 h-4 text-blue-500" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" /></svg>,
  };

  return (
    <div
      className={`fixed top-5 right-5 z-50 flex w-full max-w-md flex-col gap-4 pointer-events-none`}
    >
      <div
        className={`flex w-full flex-row items-center justify-between gap-4 px-4 py-3 rounded-lg shadow-lg ring-1 border border-gray-200/60 dark:border-slate-700 ${variantStyles[variant]} pointer-events-auto`}
        role="alert"
      >
        <div className="flex items-center gap-3">
          {iconMap[variant]}
          <div className="text-sm font-medium">
            {title || (variant === 'success' ? 'Success' : variant === 'error' ? 'Error' : variant === 'warning' ? 'Warning' : 'Info')}
          </div>
        </div>
        {description && (
          <p className="text-sm opacity-90">{description}</p>
        )}
        <button
          onClick={onClose}
          className="flex shrink-0 items-center rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700 hover:text-gray-900 dark:hover:text-slate-100 transition-all"
          aria-label="Close"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}
