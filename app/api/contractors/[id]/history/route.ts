import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server'
import { d1Query } from '@/lib/d1'
import { getAuthUser } from '@/lib/rbac'

interface HistoryEvent {
  type: 'CREATED' | 'EDITED' | 'DELETED' | 'STOCK_ISSUED'
  label: string
  detail?: string
  changes?: Record<string, { from: string; to: string }> | null
  by?: string | null
  timestamp: string
}

type RouteContext = { params: Promise<{ id: string }> }

async function runGET(req: NextRequest, context: RouteContext) {
  const { id } = await context.params
  try {
    const user = await getAuthUser(req)
    const [contractor] = await d1Query<{ id: string; name: string; createdAt: string }>(
      'SELECT id, name, createdAt FROM contractors WHERE id = ? AND companyId = ?',
      [id, user.companyId]
    )
    if (!contractor) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }

    const auditRows = await d1Query<{ action: string; userName: string | null; changes: string | null; timestamp: string }>(
      `SELECT action, userName, changes, timestamp
       FROM audit_logs
       WHERE entityType = 'contractor' AND entityId = ? AND companyId = ?
       ORDER BY timestamp DESC`,
      [id, user.companyId]
    )

    const issueRows = await d1Query<{ id: string; productName: string | null; quantity: number | null; unit: string | null; purpose: string | null; issuedBy: string | null; createdAt: string }>(
      `SELECT id, productName, quantity, unit, purpose, issuedBy, createdAt
       FROM stock_issues
       WHERE contractorId = ? AND companyId = ?
       ORDER BY createdAt DESC`,
      [id, user.companyId]
    )

    const events: HistoryEvent[] = []
    let hasCreateLog = false

    for (const row of auditRows) {
      if (row.action === 'CREATE') hasCreateLog = true
      events.push({
        type: row.action === 'CREATE' ? 'CREATED' : row.action === 'UPDATE' ? 'EDITED' : 'DELETED',
        label: row.action === 'CREATE' ? 'Record created' : row.action === 'UPDATE' ? 'Record edited' : 'Record deleted',
        changes: row.changes ? (() => { try { return JSON.parse(row.changes) } catch { return null } })() : null,
        by: row.userName || null,
        timestamp: row.timestamp,
      })
    }

    if (!hasCreateLog) {
      events.push({
        type: 'CREATED',
        label: 'Record created',
        by: null,
        timestamp: contractor.createdAt,
      })
    }

    for (const row of issueRows) {
      events.push({
        type: 'STOCK_ISSUED',
        label: `${row.productName ?? 'Unknown'} · ${row.quantity ?? 0} ${row.unit ?? ''}${row.purpose ? ' → ' + row.purpose : ''}`.trim(),
        detail: `Issue #${row.id}`,
        by: row.issuedBy || null,
        timestamp: row.createdAt,
      })
    }

    events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    return NextResponse.json(events)
  } catch (err) {
    const status = (err as { status?: number })?.status
    if (status) return NextResponse.json({ error: (err as Error).message }, { status })
    console.error('[contractor history]', err instanceof Error ? err.message : 'unknown')
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export const GET=tenantHandler(runGET)
