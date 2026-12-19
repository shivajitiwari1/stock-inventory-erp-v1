import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';

interface AuditRow { changes: string | null; [key: string]: unknown }

function parseLog(row: AuditRow) {
  return {
    ...row,
    changes: row.changes ? JSON.parse(row.changes) : null,
  };
}

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const searchParams = request.nextUrl.searchParams;
    const action = searchParams.get('action');
    const userId = searchParams.get('userId');
    const rawLimit = parseInt(searchParams.get('limit') || '100', 10);
    const limit = Math.min(500, Math.max(1, Number.isFinite(rawLimit) ? rawLimit : 100));

    const conditions: string[] = ['companyId = ?'];
    const params: (string | number)[] = [user.companyId];

    if (action) {
      conditions.push('action = ?');
      params.push(action);
    }

    if (userId) {
      conditions.push('userId = ?');
      params.push(userId);
    }

    params.push(limit);
    const rows = await d1Query<AuditRow>(
      `SELECT * FROM audit_logs WHERE ${conditions.join(' AND ')} ORDER BY timestamp DESC LIMIT ?`,
      params
    );
    return NextResponse.json(rows.map(parseLog));
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * Audit entries are written server-side (lib/auditLog.ts, stock services).
 * The public forge endpoint is closed: clients cannot create audit records.
 */
async function runPOST() {
  return NextResponse.json({ error: 'Method not allowed' }, { status: 405 });
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
