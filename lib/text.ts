/**
 * Display-only title casing for table body values.
 *
 * Only plain lowercase word lists are transformed ("gate-entry" -> "Gate-Entry",
 * "inventory, approvals" -> "Inventory, Approvals"). Anything containing digits,
 * "@", "_", "/" or existing uppercase is returned unchanged, so emails, codes,
 * IDs, dates, currency codes and proper names are never mangled.
 */
export function titleize(value: unknown): string {
  const text = value == null ? '' : String(value);
  if (!/^[a-z][a-z]*(?:[ ,&+.-][a-z]+)*$/.test(text)) return text;
  return text.replace(/\b[a-z]/g, (char) => char.toUpperCase());
}
