'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { FiCalendar } from 'react-icons/fi';
import { dateInputError, displayDate, isIsoDate, parseDayFirstDate } from '@/lib/dayFirstDate';

export interface DateInputProps {
  value: string;
  onValueChange: (iso: string) => void;
  id?: string;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  min?: string;
  max?: string;
  className?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

/** For existing dialogs that submit via a click rather than an HTML form.
 * Retain the previous committed ISO value during partial/invalid edits,
 * but explicitly block submission until the visible draft is valid.
 */
export function reportDateInputs(scope: HTMLElement | null): boolean {
  if (!scope) return false;
  for (const field of scope.querySelectorAll<HTMLInputElement>('input[data-erp-date]')) {
    if (!field.reportValidity()) return false;
  }
  return true;
}

/** Always display/accept day-first dates; only valid ISO dates enter form state.
 * Native calendar is a second way to select a date, not the visible text field.
 */
export default function DateInput({
  value, onValueChange, id, name, required, disabled, readOnly, min, max, className,
  'aria-label': ariaLabel, 'aria-describedby': describedBy, 'aria-invalid': ariaInvalid,
}: DateInputProps) {
  const generatedId = useId();
  const inputId = id ?? `date-${generatedId}`;
  const errorId = `${inputId}-date-error`;
  const textRef = useRef<HTMLInputElement>(null);
  const calendarRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<{ committed: string; text: string } | null>(null);
  const [fallbackCalendar, setFallbackCalendar] = useState(false);
  // A parent reset/record change must discard an earlier invalid draft permanently,
  // including when the committed date is later set back to its previous value.
  if (draft && draft.committed !== value) setDraft(null);
  const activeDraft = draft?.committed === value ? draft.text : undefined;
  const visible = activeDraft ?? (displayDate(value) || value);
  const malformedStoredValue = activeDraft === undefined && value !== '' && !isIsoDate(value);
  const validation = disabled || readOnly ? '' : malformedStoredValue
    ? 'Enter a valid date (DD/MM/YYYY).'
    : dateInputError(visible, { required, min, max });
  const error = visible !== '' ? validation : '';

  useLayoutEffect(() => {
    textRef.current?.setCustomValidity(validation);
  }, [validation]);

  const change = (text: string) => {
    const nextError = dateInputError(text, { required, min, max });
    textRef.current?.setCustomValidity(nextError);
    if (text === '') {
      setDraft(null);
      onValueChange('');
      return;
    }
    const iso = parseDayFirstDate(text);
    if (iso && !nextError) {
      setDraft(null);
      onValueChange(iso);
    } else {
      setDraft({ committed: value, text });
    }
  };

  const openCalendar = () => {
    const calendar = calendarRef.current;
    try {
      if (calendar && typeof calendar.showPicker === 'function') {
        calendar.showPicker();
        return;
      }
    } catch { /* user may still type the date or use the visible calendar fallback */ }
    setFallbackCalendar(open => !open);
  };

  return (
    <div className="min-w-0">
      <div className="relative min-w-0">
        <input
          id={inputId}
          ref={textRef}
          data-erp-date
          type="text"
          inputMode="numeric"
          placeholder="DD/MM/YYYY"
          autoComplete="off"
          maxLength={10}
          value={visible}
          onChange={e => change(e.target.value)}
          required={required}
          disabled={disabled}
          readOnly={readOnly}
          aria-label={ariaLabel}
          aria-invalid={!!error || ariaInvalid || undefined}
          aria-describedby={[describedBy, error ? errorId : undefined].filter(Boolean).join(' ') || undefined}
          className={`${className ?? 'rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-700'} w-full min-w-0 !pr-9`}
        />
        <button
          type="button"
          aria-label={ariaLabel ? `Choose ${ariaLabel.toLowerCase()} from calendar` : 'Choose date from calendar'}
          title="Choose date from calendar"
          disabled={disabled || readOnly}
          onClick={openCalendar}
          className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-1.5 text-gray-500 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700"
        >
          <FiCalendar aria-hidden="true" />
        </button>
        <input
          type="date"
          ref={calendarRef}
          tabIndex={fallbackCalendar ? 0 : -1}
          aria-hidden={fallbackCalendar ? undefined : true}
          aria-label={fallbackCalendar ? 'Calendar date selection' : undefined}
          className={fallbackCalendar ? 'mt-1 block w-full rounded border px-2 py-1 text-sm dark:bg-slate-700' : 'absolute right-1 top-0 h-px w-px opacity-0 pointer-events-none'}
          value={value}
          min={min}
          max={max}
          disabled={disabled || readOnly}
          onChange={e => { change(displayDate(e.target.value)); setFallbackCalendar(false); }}
        />
      </div>
      {name && <input type="hidden" name={name} value={value} disabled={disabled} />}
      {error && <p id={errorId} role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
