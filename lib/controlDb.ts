import { AsyncLocalStorage } from 'node:async_hooks'
import crypto from 'node:crypto'
import { createPool, type Pool, type Connection, type Row } from './sql'
import type { AuthUser } from './rbac'

/**
 * Tenant model on Supabase PostgreSQL:
 *  - platform control data lives in the `platform` schema
 *  - every company owns an isolated schema named `erp_tenant_<namespace>`
 *    (namespace = company slug + random suffix, e.g. acme_corp_1f03f6cb)
 *  - one runtime role serves all schemas; tenant separation is enforced by
 *    schema qualification, the tenant registry and the tenant marker row.
 */

export const controlName = 'medhavya_erp_platform' + (process.env.ERP_QA === '1' ? '_qa' : '')
export const platformSchema = process.env.PLATFORM_SCHEMA ?? 'platform'
export const tenantPrefix = 'erp_tenant_'
const TENANT_NS = /^[a-z0-9_]{1,50}$/

const globals = globalThis as typeof globalThis & { erpPools?: Map<string, Pool>; erpBasePool?: Pool }
const pools: Map<string, Pool> = globals.erpPools ??= new Map()

export function config(name = controlName) {
  if (name !== controlName && !TENANT_NS.test(name)) throw Error('Invalid registry')
  const key = process.env.SESSION_SECRET
  if (!key || key.length < 32) throw Error('SESSION_SECRET is not configured')
  return { user: process.env.DB_USER ?? 'runtime', password: '', key }
}

function sslOptions() {
  if (process.env.SUPABASE_CA_CERT) return { rejectUnauthorized: true, ca: process.env.SUPABASE_CA_CERT.replace(/\\n/g, '\n') }
  const production = process.env.NODE_ENV === 'production'
  if (process.env.DB_SSL === 'disable') {
    // Fail securely instead of silently downgrading to plaintext in production.
    if (production) throw Error('DB_SSL=disable is not allowed in production - use TLS')
    return false
  }
  if (production) {
    // The Supabase pooler presents a self-signed chain, so verification is
    // only possible with the project CA certificate. Encrypt the connection
    // but surface the missing configuration loudly instead of hiding it.
    console.error('SECURITY: SUPABASE_CA_CERT is not configured - database TLS certificate cannot be verified');
  }
  return { rejectUnauthorized: false }
}

// Share the physical pg pool across route bundles within the same warm process.
// Schema views remain separately keyed; no sessions or result data are cached here.
function base(): Pool {
  if (globals.erpBasePool) return globals.erpBasePool
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw Error('DATABASE_URL is not configured')
  return globals.erpBasePool = createPool({ connectionString, schema: platformSchema, max: Number(process.env.DB_POOL_MAX ?? 5), ssl: sslOptions() })
}

export function pool(name = controlName): Pool {
  if (name !== controlName && !TENANT_NS.test(name)) throw Error('Invalid registry')
  const schema = name === controlName ? platformSchema : tenantPrefix + name
  const existing = pools.get(schema)
  if (existing) return existing
  if (pools.size >= 50) {
    const stale = [...pools.keys()].find((k) => k !== platformSchema)
    if (stale) pools.delete(stale)
  }
  const db = base().withSchema(schema)
  pools.set(schema, db)
  return db
}
export const poolCount = () => pools.size
export async function query<T = Row>(sql: string, params: unknown[] = [], db: Pool | Connection = pool()): Promise<T[]> {
  const [rows] = await db.query(sql, params as never[])
  return rows as unknown as T[]
}
export async function transaction<T>(fn: (db: Connection) => Promise<T>) {
  const c = await pool().getConnection()
  try { await c.beginTransaction(); const result = await fn(c); await c.commit(); return result }
  catch (e) { await c.rollback(); throw e } finally { c.release() }
}
export async function tenantDB(id: string, namespace: string): Promise<Pool> {
  if (!TENANT_NS.test(namespace)) throw Error('Invalid registry')
  const db = pool(namespace)
  const [marker] = await query<{ tenant: string; namespace: string; schemaVersion: number }>(
    'select tenant,namespace,schemaVersion from tenant_marker limit 1', [], db)
  assertTenantMarker(id, namespace, marker)
  return db
}
export function assertTenantMarker(id: string, namespace: string, marker?: { tenant: string; namespace: string; schemaVersion: number }) {
  if (marker?.tenant !== id || marker?.namespace !== namespace || Number(marker?.schemaVersion) !== 23) throw Error('Tenant unavailable')
}
export type Context = { user: AuthUser; db: Pool; namespace: string; modules: string[]; terms: Row; company: Row; digest: string }
export const scope = new AsyncLocalStorage<Context>()
export function context() {
  const ctx = scope.getStore()
  if (!ctx) throw Error('Tenant context required')
  return ctx
}
export function audit(actor: string, action: string, companyId: string | null = null, reason = '', details: unknown = {}, outcome = 'OK', db: Pool | Connection = pool()) {
  return query('insert into audit_logs(id,action,entityType,entityId,userId,userName,changes,timestamp,ipAddress,details,companyId) values(?,?,?,?,?,?,?,utc_timestamp(),?,?,?)', [crypto.randomUUID(), action, 'platform', null, actor, null, reason.slice(0, 500), null, JSON.stringify(details), companyId], db)
}
export class Rejection extends Error { constructor(public status: number, message: string) { super(message) } }
export function check(condition: unknown, message = 'Forbidden', status = 403): asserts condition {
  if (!condition) throw new Rejection(status, message)
}
export function failure(e: unknown) {
  const known = e instanceof Rejection
  if (!known) {
    const err = e as Error & { code?: string }
    console.error('Request failed', err?.code ?? 'unexpected', err?.message ?? '', (err?.stack ?? '').split('\n').slice(1, 4).join(' | '))
  }
  return Response.json({ error: known ? e.message : 'Service unavailable' }, { status: known ? e.status : 503 })
}
