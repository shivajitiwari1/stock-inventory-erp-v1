/** Read a tenant-authorized invoice option list without treating errors as empty data. */
export async function loadInvoiceOptionList<T>(
  url: string,
  label: string,
  shape: 'array' | 'rows' | 'array-or-rows' = 'array',
  optional = false,
  fetcher: typeof fetch = fetch,
): Promise<{ rows: T[]; unavailable: string | null }> {
  const response = await fetcher(url);
  // Some invoice makers do not have view permission on an optional linked module.
  // Do not bypass the permission or make it a mandatory permission for draft entry.
  if (optional && response.status === 403) return { rows: [], unavailable: label };
  if (!response.ok) throw new Error(`Could not load ${label.toLowerCase()}.`);
  const data: unknown = await response.json();
  const paginated = data && typeof data === 'object' && 'rows' in data ? data.rows : undefined;
  const rows = shape === 'array' ? data : shape === 'rows' ? paginated : Array.isArray(data) ? data : paginated;
  if (!Array.isArray(rows)) throw new Error(`Could not load ${label.toLowerCase()}.`);
  return { rows, unavailable: null };
}
