/**
 * Accept a project origin (not a dashboard URL, Postgres connection string,
 * or a URL with credentials). Never include configuration values in errors.
 * HTTP is only permitted for loopback local development.
 */
export function normalizeStorageUrl(raw: string | undefined): string {
  const value = raw?.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  if (!value) throw new Error('Supabase Storage URL is not configured');
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('Supabase Storage URL must be a valid project origin'); }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) ||
      url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      url.hostname === 'supabase.com' || url.hostname === 'www.supabase.com') {
    throw new Error('Supabase Storage URL must be a valid project origin');
  }
  return url.origin;
}
