/** Calendar-only date handling. Do not use Date/timezone conversions for document dates. */
export function isIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, y, m, d] = match;
  const year = Number(y), month = Number(m), day = Number(d);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

export function displayDate(iso: string): string {
  if (!isIsoDate(iso)) return '';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

export function parseDayFirstDate(text: string): string | null {
  // Allow eight digits for mobile numeric keyboards as well as DD/MM/YYYY.
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(text);
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  return isIsoDate(iso) ? iso : null;
}

export function dateInputError(text: string, options: { required?: boolean; min?: string; max?: string } = {}): string {
  if (text === '') return options.required ? 'Enter a date (DD/MM/YYYY).' : '';
  const iso = parseDayFirstDate(text);
  if (!iso) return 'Enter a valid date (DD/MM/YYYY).';
  if (options.min && isIsoDate(options.min) && iso < options.min) return `Date must be on or after ${displayDate(options.min)}.`;
  if (options.max && isIsoDate(options.max) && iso > options.max) return `Date must be on or before ${displayDate(options.max)}.`;
  return '';
}
