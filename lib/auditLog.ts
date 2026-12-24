import { NextRequest } from 'next/server'
import { d1Run } from '@/lib/d1'
import { context } from '@/lib/controlDb'

interface AuditEntry {
  action: 'CREATE' | 'UPDATE' | 'DELETE'
  entityType: string
  entityId: string
  details?: string | null
  changes?: Record<string, { from: string; to: string }> | null
  userId?: string | null
  userName?: string | null
  ipAddress?: string | null
}

export function getClientIp(request: NextRequest): string | null {
  return request.headers.get('x-forwarded-for')?.split(',')[0].trim()
    ?? request.headers.get('x-real-ip')
    ?? null
}

export async function getAuditUser(_request: NextRequest): Promise<{ userId: string | null; userName: string | null }> {
  void _request;
  // The authenticated actor lives in the tenant request context. The old
  // x-user-id header could never be trusted (proxy strips/rejects it) and was
  // never set by the server, so audit rows had no actor.
  try {
    const ctx = context()
    if (ctx.user?.id) return { userId: ctx.user.id, userName: ctx.user.name ?? null }
  } catch { /* outside tenant context */ }
  return { userId: null, userName: null }
}

export async function writeAuditLog(entry: AuditEntry): Promise<void> {
  const id = `${Date.now()}${Math.random().toString(36).slice(2)}`
  let companyId: string | null = null
  try { companyId = context().user.companyId } catch { /* outside tenant context */ }
  try {
    await d1Run(
      `INSERT INTO audit_logs (id, companyId, action, entityType, entityId, userId, userName, changes, timestamp, ipAddress, details)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        companyId,
        entry.action,
        entry.entityType,
        entry.entityId,
        entry.userId ?? null,
        entry.userName ?? null,
        entry.changes ? JSON.stringify(entry.changes) : null,
        new Date().toISOString(),
        entry.ipAddress ?? null,
        entry.details ?? null,
      ]
    )
  } catch (err) {
    console.error('[auditLog] Failed to write audit entry:', err)
  }
}

export function diffFields(
  existing: Record<string, unknown>,
  body: Record<string, unknown>,
  fields: string[]
): Record<string, { from: string; to: string }> | null {
  const changes: Record<string, { from: string; to: string }> = {}
  for (const field of fields) {
    const oldVal = String(existing[field] ?? '')
    const newVal = body[field] !== undefined ? String(body[field]) : String(existing[field] ?? '')
    if (oldVal !== newVal) {
      changes[field] = { from: oldVal, to: newVal }
    }
  }
  return Object.keys(changes).length > 0 ? changes : null
}
