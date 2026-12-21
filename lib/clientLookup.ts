/** Private, on-demand form options. Never persist or share tenant data. */
export async function fetchLookup<T>(url: string, signal: AbortSignal): Promise<T[]> {
  const response = await fetch(url, { cache: 'no-store', signal });
  if (!response.ok) throw new Error('Unable to load form options');
  const data = await response.json();
  const rows: unknown = Array.isArray(data) ? data : data?.rows;
  if (!Array.isArray(rows)) throw new Error('Invalid form options response');
  return rows as T[];
}
