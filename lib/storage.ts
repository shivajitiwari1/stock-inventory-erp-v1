/**
 * Document storage on Supabase Storage (private bucket).
 *
 * Every object key is company-scoped:
 *   <companyUuid>/<documentType>/<YYYY>/<MM>/<uniqueId>-<safeName><ext>
 *
 * The bucket is private; downloads go through authorized API routes that issue
 * short-lived signed URLs. Server code uses the secret key - it must never be
 * exposed to the browser.
 */
import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const BUCKET = process.env.SUPABASE_DOCUMENTS_BUCKET || 'erp-documents';
export const DOCUMENT_TYPES = new Set(['receipts', 'mrn', 'ocr', 'invoice', 'po', 'mis', 'dmr', 'imports', 'misc', 'gate-entry',
  'supplier_invoice', 'grn', 'gate_entry', 'mreq', 'material_issue', 'stock_transfer', 'stock_adjustment']);

const MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xls': 'application/vnd.ms-excel',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.txt': 'text/plain',
};

let client: SupabaseClient | null = null;

export function storage(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('Supabase Storage is not configured');
  client ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

export const mimeFor = (ext: string): string => MIME[ext.toLowerCase()] ?? 'application/octet-stream';

/** Magic-byte validation - never trust the client-provided extension or MIME. */
export function validFileContent(ext: string, buf: Buffer): boolean {
  const e = ext.toLowerCase();
  const starts = (sig: number[]) => buf.length >= sig.length && sig.every((b, i) => buf[i] === b);
  if (e === '.pdf') return starts([0x25, 0x50, 0x44, 0x46]);
  if (e === '.jpg' || e === '.jpeg') return starts([0xff, 0xd8, 0xff]);
  if (e === '.png') return starts([0x89, 0x50, 0x4e, 0x47]);
  if (e === '.webp') return buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  if (e === '.heic' || e === '.heif') return buf.length > 12 && buf.toString('ascii', 4, 8) === 'ftyp';
  if (e === '.tif' || e === '.tiff') return (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a) || (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00);
  if (e === '.xlsx' || e === '.xls') return starts([0x50, 0x4b]) || starts([0xd0, 0xcf, 0x11, 0xe0]);
  if (e === '.csv' || e === '.json' || e === '.txt') return !buf.includes(0);
  return false;
}

export function safeBaseName(name: string): string {
  return name.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60) || 'document';
}

/**
 * Builds the storage object key. Company id is always server-derived - never
 * from client input.
 */
export function documentKey(companyId: string, docType: string, originalName: string, when = new Date()): string {
  if (!DOCUMENT_TYPES.has(docType)) throw new Error('Invalid document type');
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(companyId)) throw new Error('Invalid company id');
  const ext = (originalName.match(/\.[A-Za-z0-9]{1,8}$/)?.[0] ?? '').toLowerCase();
  const base = safeBaseName(originalName.replace(/\.[A-Za-z0-9]{1,8}$/, ''));
  const yyyy = when.getUTCFullYear();
  const mm = String(when.getUTCMonth() + 1).padStart(2, '0');
  const unique = crypto.randomBytes(8).toString('hex');
  return `${companyId}/${docType}/${yyyy}/${mm}/${unique}-${base}${ext}`;
}

/** Validates a key belongs to the company and to a known document type. */
export function ownsKey(companyId: string, key: string): boolean {
  const [prefix, docType] = key.split('/');
  return prefix === companyId && DOCUMENT_TYPES.has(docType ?? '');
}

export async function putObject(key: string, buf: Buffer, ext: string): Promise<void> {
  const { error } = await storage().storage.from(BUCKET).upload(key, buf, { contentType: mimeFor(ext), upsert: false });
  if (error) throw new Error('Storage upload failed: ' + error.message);
}

export async function downloadObject(key: string): Promise<{ data: Buffer; contentType: string }> {
  const { data, error } = await storage().storage.from(BUCKET).download(key);
  if (error || !data) {
    // Distinguish a genuinely missing object (404) from a storage outage (500)
    // so the API never hides real infrastructure failures behind "Not found".
    const missing = String((error as { statusCode?: string } | null)?.statusCode ?? '') === '404'
      || /not found/i.test(error?.message ?? '');
    const err = new Error(missing ? 'File not found in storage' : 'Storage download failed') as Error & { status: number };
    err.status = missing ? 404 : 500;
    throw err;
  }
  return { data: Buffer.from(await data.arrayBuffer()), contentType: data.type || 'application/octet-stream' };
}

export async function signedUrl(key: string, expiresInSeconds = 60): Promise<string> {
  const { data, error } = await storage().storage.from(BUCKET).createSignedUrl(key, expiresInSeconds);
  if (error || !data) throw new Error('Could not sign document URL');
  return data.signedUrl;
}

export async function removeObject(key: string): Promise<void> {
  const { error } = await storage().storage.from(BUCKET).remove([key]);
  if (error) throw new Error('Storage delete failed: ' + error.message);
}

export async function objectExists(key: string): Promise<boolean> {
  const dir = key.includes('/') ? key.slice(0, key.lastIndexOf('/')) : '';
  const name = key.slice(key.lastIndexOf('/') + 1);
  const { data, error } = await storage().storage.from(BUCKET).list(dir, { search: name, limit: 1 });
  return !error && (data ?? []).some((item) => item.name === name);
}

/** Backup artifacts live outside the tenant document prefixes. */
export const backupKey = (companyId: string, backupId: string) => `_backups/${companyId}/${backupId}.portable`;
export const vaultKey = (companyId: string, backupId: string) => `_backups/${companyId}/${backupId}.vault`;

/** Paginated byte usage under a company prefix (authoritative storage accounting). */
export async function bucketUsage(prefix: string): Promise<{ bytes: number; objects: number }> {
  let offset = 0;
  const limit = 1000;
  let bytes = 0;
  let objects = 0;
  for (;;) {
    const { data, error } = await storage().storage.from(BUCKET).list(prefix, { limit, offset });
    if (error) throw new Error('Storage listing failed');
    for (const item of data ?? []) {
      const size = Number((item.metadata as { size?: number } | null)?.size ?? 0);
      bytes += size;
      objects += 1;
    }
    if (!data || data.length < limit) break;
    offset += limit;
  }
  return { bytes, objects };
}
