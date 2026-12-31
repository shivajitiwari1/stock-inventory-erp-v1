'use client';

import * as React from 'react';
import DateInput, { type DateInputProps } from './DateInput';

const fieldBase =
  'flex w-full rounded-xl border bg-white px-3.5 py-2 text-sm text-gray-900 shadow-sm transition-all duration-150 placeholder:text-gray-400 focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#0c1627] dark:text-slate-100 dark:placeholder:text-slate-500';
const fieldOk = 'border-gray-200 hover:border-gray-300 focus-visible:border-blue-500 focus-visible:ring-blue-500/25 dark:border-white/10 dark:hover:border-white/20 dark:focus-visible:border-blue-400/70';
const fieldErr = 'border-red-400 focus-visible:ring-red-500/25 dark:border-red-500/60';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helper?: string;
}

function RequiredMark({ required }: { required?: boolean }) {
  return required ? <span className="text-red-500" aria-hidden="true"> *</span> : null;
}

export function Input({ className, label, error, helper, id, required, ...props }: InputProps) {
  const generatedId = React.useId();
  const inputId = id ?? `input-${generatedId}`;
  const errorId = `${inputId}-error`;
  const helperId = `${inputId}-helper`;
  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-[13px] font-medium text-gray-700 dark:text-slate-300"
        >
          {label}<RequiredMark required={required} />
        </label>
      )}
      <input
        id={inputId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : helper ? helperId : undefined}
        className={`${fieldBase} h-10 ${error ? fieldErr : fieldOk} ${className ?? ''}`}
        {...props}
      />
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
      )}
      {helper && !error && (
        <p id={helperId} className="text-xs text-gray-500 dark:text-slate-400">{helper}</p>
      )}
    </div>
  );
}

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  helper?: string;
}

export function Textarea({ className, label, error, helper, id, required, ...props }: TextareaProps) {
  const generatedId = React.useId();
  const inputId = id ?? `textarea-${generatedId}`;
  const errorId = `${inputId}-error`;
  const helperId = `${inputId}-helper`;
  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-[13px] font-medium text-gray-700 dark:text-slate-300"
        >
          {label}<RequiredMark required={required} />
        </label>
      )}
      <textarea
        id={inputId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : helper ? helperId : undefined}
        className={`${fieldBase} min-h-[88px] py-2.5 ${error ? fieldErr : fieldOk} ${className ?? ''}`}
        {...props}
      />
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
      )}
      {helper && !error && (
        <p id={helperId} className="text-xs text-gray-500 dark:text-slate-400">{helper}</p>
      )}
    </div>
  );
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  helper?: string;
}

export function Select({ className, label, error, helper, id, required, children, ...props }: SelectProps) {
  const generatedId = React.useId();
  const inputId = id ?? `select-${generatedId}`;
  const errorId = `${inputId}-error`;
  const helperId = `${inputId}-helper`;
  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-[13px] font-medium text-gray-700 dark:text-slate-300"
        >
          {label}<RequiredMark required={required} />
        </label>
      )}
      <select
        id={inputId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : helper ? helperId : undefined}
        className={`${fieldBase} h-10 items-center justify-between pr-8 ${error ? fieldErr : fieldOk} ${className ?? ''}`}
        {...props}
      >
        {children}
      </select>
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
      )}
      {helper && !error && (
        <p id={helperId} className="text-xs text-gray-500 dark:text-slate-400">{helper}</p>
      )}
    </div>
  );
}

/* ───────────────────────── Named form primitives ─────────────────────────
 * Shared building blocks used by the ERP forms. They all render a permanent
 * visible label (with a red * for required fields), keep it visible after a
 * value is entered, and surface validation errors under the field.
 */

export interface FormFieldProps {
  label?: React.ReactNode;
  htmlFor?: string;
  required?: boolean;
  optional?: boolean;
  helper?: React.ReactNode;
  error?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export function FormLabel({ htmlFor, required, optional, children, className }: {
  htmlFor?: string; required?: boolean; optional?: boolean; children: React.ReactNode; className?: string;
}) {
  return (
    <label htmlFor={htmlFor} className={`block text-[13px] font-medium text-gray-700 dark:text-slate-300 ${className ?? ''}`}>
      {children}
      <RequiredMark required={required} />
      {optional && <span className="ml-1 font-normal text-gray-400 dark:text-slate-500">(optional)</span>}
    </label>
  );
}

export function FormError({ id, children }: { id?: string; children?: React.ReactNode }) {
  if (!children) return null;
  return <p id={id} role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">{children}</p>;
}

export function FormField({ label, htmlFor, required, optional, helper, error, className, children }: FormFieldProps) {
  return (
    <div className={`min-w-0 space-y-1.5 ${className ?? ''}`}>
      {label && <FormLabel htmlFor={htmlFor} required={required} optional={optional}>{label}</FormLabel>}
      {children}
      <FormError>{error}</FormError>
      {helper && !error && <p className="text-xs text-gray-500 dark:text-slate-400">{helper}</p>}
    </div>
  );
}

export function FormSection({ title, description, children, className }: {
  title?: React.ReactNode; description?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <fieldset className={`min-w-0 space-y-3 ${className ?? ''}`}>
      {(title || description) && (
        <legend className="mb-1 block">
          {title && <span className="block text-sm font-semibold text-gray-800 dark:text-slate-100">{title}</span>}
          {description && <span className="mt-0.5 block text-xs text-gray-500 dark:text-slate-400">{description}</span>}
        </legend>
      )}
      {children}
    </fieldset>
  );
}

export function FormInput(props: InputProps) { return <Input {...props} />; }
export function FormSelect(props: SelectProps) { return <Select {...props} />; }
export function FormTextarea(props: TextareaProps) { return <Textarea {...props} />; }

export function FormDatePicker({ label, helper, error, id, className, required, ...props }: DateInputProps & Pick<InputProps, 'label' | 'helper' | 'error'>) {
  const generatedId = React.useId();
  const inputId = id ?? `date-${generatedId}`;
  const messageId = `${inputId}-description`;
  return (
    <div className="space-y-1.5">
      {label && <label htmlFor={inputId} className="block text-[13px] font-medium text-gray-700 dark:text-slate-300">{label}<RequiredMark required={required} /></label>}
      <DateInput {...props} id={inputId} required={required} aria-label={label ?? props['aria-label']}
        aria-invalid={!!error || props['aria-invalid']} aria-describedby={error || helper ? messageId : props['aria-describedby']}
        className={`${fieldBase} h-10 ${error ? fieldErr : fieldOk} ${className ?? ''}`} />
      {error && <p id={messageId} role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
      {helper && !error && <p id={messageId} className="text-xs text-gray-500 dark:text-slate-400">{helper}</p>}
    </div>
  );
}

export interface FormNumberInputProps extends Omit<InputProps, 'type'> {
  /** Measurement unit shown inside the field, e.g. "PCS", "%", "kg". */
  unit?: string;
}

export function FormNumberInput({ unit, className, error, label, required, helper, id, ...props }: FormNumberInputProps) {
  const generatedId = React.useId();
  const inputId = id ?? `number-${generatedId}`;
  return (
    <FormField label={label} htmlFor={inputId} required={required} helper={helper} error={error}>
      <div className="relative">
        <input id={inputId} type="number" inputMode="decimal" step="any"
          aria-invalid={error ? true : undefined}
          className={`${fieldBase} h-10 ${error ? fieldErr : fieldOk} ${unit ? 'pr-12' : ''} ${className ?? ''}`} {...props} />
        {unit && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-gray-400 dark:text-slate-500">{unit}</span>}
      </div>
    </FormField>
  );
}

export function FormCurrencyInput({ className, error, label, required, helper, id, ...props }: Omit<FormNumberInputProps, 'unit'>) {
  const generatedId = React.useId();
  const inputId = id ?? `currency-${generatedId}`;
  return (
    <FormField label={label} htmlFor={inputId} required={required} helper={helper} error={error}>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-medium text-gray-400 dark:text-slate-500">₹</span>
        <input id={inputId} type="number" inputMode="decimal" min={0} step="0.01"
          aria-invalid={error ? true : undefined}
          className={`${fieldBase} h-10 pl-7 ${error ? fieldErr : fieldOk} ${className ?? ''}`} {...props} />
      </div>
    </FormField>
  );
}

export interface FormFileUploadProps {
  label: string;
  accept?: string;
  capture?: 'user' | 'environment' | boolean;
  required?: boolean;
  disabled?: boolean;
  helper?: React.ReactNode;
  file?: File | string | null;
  onFile: (file: File | null) => void;
}

export function FormFileUpload({ label, accept, capture, required, disabled, helper, file, onFile }: FormFileUploadProps) {
  const id = React.useId();
  const inputId = `file-${id}`;
  const name = typeof file === 'string' ? file : file?.name ?? '';
  return (
    <FormField label={label} htmlFor={inputId} required={required} helper={helper}>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={inputId}
          className={`${fieldBase} h-10 cursor-pointer items-center gap-2 ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}>
          <span className="truncate">{name || 'Choose file…'}</span>
        </label>
        <input id={inputId} type="file" accept={accept} capture={capture} required={required} disabled={disabled}
          className="hidden" onChange={(e) => { onFile(e.target.files?.[0] ?? null); e.target.value = ''; }} />
        {name && !disabled && (
          <button type="button" onClick={() => onFile(null)}
            className="text-xs font-medium text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300">
            Remove
          </button>
        )}
      </div>
    </FormField>
  );
}
