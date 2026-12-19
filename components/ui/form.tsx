'use client';

import * as React from 'react';

const fieldBase =
  'flex w-full rounded-xl border bg-white px-3.5 py-2 text-sm text-gray-900 shadow-sm transition-all duration-150 placeholder:text-gray-400 focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#0c1627] dark:text-slate-100 dark:placeholder:text-slate-500';
const fieldOk = 'border-gray-200 hover:border-gray-300 focus-visible:border-blue-500 focus-visible:ring-blue-500/25 dark:border-white/10 dark:hover:border-white/20 dark:focus-visible:border-blue-400/70';
const fieldErr = 'border-red-400 focus-visible:ring-red-500/25 dark:border-red-500/60';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helper?: string;
}

export function Input({ className, label, error, helper, id, ...props }: InputProps) {
  const generatedId = React.useId();
  const inputId = id ?? `input-${generatedId}`;
  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-[12.5px] font-medium text-gray-700 dark:text-slate-300"
        >
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={`${fieldBase} h-10 ${error ? fieldErr : fieldOk} ${className ?? ''}`}
        {...props}
      />
      {error && (
        <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
      )}
      {helper && !error && (
        <p className="text-xs text-gray-500 dark:text-slate-400">{helper}</p>
      )}
    </div>
  );
}

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  helper?: string;
}

export function Textarea({ className, label, error, helper, id, ...props }: TextareaProps) {
  const generatedId = React.useId();
  const inputId = id ?? `textarea-${generatedId}`;
  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-[12.5px] font-medium text-gray-700 dark:text-slate-300"
        >
          {label}
        </label>
      )}
      <textarea
        id={inputId}
        className={`${fieldBase} min-h-[88px] py-2.5 ${error ? fieldErr : fieldOk} ${className ?? ''}`}
        {...props}
      />
      {error && (
        <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
      )}
      {helper && !error && (
        <p className="text-xs text-gray-500 dark:text-slate-400">{helper}</p>
      )}
    </div>
  );
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  helper?: string;
}

export function Select({ className, label, error, helper, id, ...props }: SelectProps) {
  const generatedId = React.useId();
  const inputId = id ?? `select-${generatedId}`;
  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-[12.5px] font-medium text-gray-700 dark:text-slate-300"
        >
          {label}
        </label>
      )}
      <select
        id={inputId}
        className={`${fieldBase} h-10 items-center justify-between pr-8 ${error ? fieldErr : fieldOk} ${className ?? ''}`}
        {...props}
      />
      {error && (
        <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
      )}
      {helper && !error && (
        <p className="text-xs text-gray-500 dark:text-slate-400">{helper}</p>
      )}
    </div>
  );
}
