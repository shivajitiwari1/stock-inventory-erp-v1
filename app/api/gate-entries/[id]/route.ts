import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString } from '@/lib/validation';

type RouteContext = { params: Promise<{ id: string }> };

async function runGET(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'gate-entry', 'view');
    const { id } = await context.params;

    const rows = await withTransaction((conn) =>
      conn.query<RowDataPacket[]>('SELECT * FROM gate_entries WHERE id = ? AND companyId = ?', [id, user.companyId]).then(([r]) => r)
    );
    if (!rows.length) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json(rows[0]);
  } catch (err) {
    return handleApiError(err);
  }
}

/** Actions: { action: 'exit' | 'cancel' }. */
async function runPOST(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'gate-entry', 'edit');
    const { id } = await context.params;
    const body = await request.json();
    const action = asString(body.action, 20);

    const row = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM gate_entries WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const gate = rows[0];
      if (!gate) throw Object.assign(new Error('Not found'), { status: 404 });
      if (gate.status !== 'ENTERED') throw Object.assign(new Error(`Gate entry already ${gate.status}`), { status: 409 });

      if (action === 'exit') {
        await conn.query(`UPDATE gate_entries SET status = 'EXITED', exitAt = NOW() WHERE id = ?`, [id]);
      } else if (action === 'cancel') {
        await conn.query(`UPDATE gate_entries SET status = 'CANCELLED' WHERE id = ?`, [id]);
      } else {
        throw Object.assign(new Error('Unknown action'), { status: 400 });
      }

      const [after] = await conn.query<RowDataPacket[]>('SELECT * FROM gate_entries WHERE id = ?', [id]);
      return after[0];
    });

    return NextResponse.json(row);
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
