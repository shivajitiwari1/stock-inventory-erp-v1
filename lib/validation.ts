/**
 * Small server-side validation helpers for request payloads.
 * Allowlisted, bounded, strict types - no mass assignment.
 */

export function asString(value: unknown, maxLength = 255): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

export function asOptionalString(value: unknown, maxLength = 255): string | null {
  return asString(value, maxLength);
}

export function asPositiveNumber(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

export function asNonNegativeNumber(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export function asDateString(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(value + 'T00:00:00Z');
  return Number.isNaN(d.getTime()) ? null : value;
}

export function asId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(value)) return null;
  return value;
}

export function asIdArray(value: unknown, maxItems = 100): string[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > maxItems) return null;
  const ids = value.map(asId);
  if (ids.some((id) => id === null)) return null;
  return ids as string[];
}
