import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { withTransaction } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';

type RouteContext = { params: Promise<{ id: string }> };

function errorResponse(error: unknown) {
  const status = (error as { status?: number })?.status;
  if (status) return NextResponse.json({ error: (error as Error).message }, { status });
  return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
}

async function runGET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const rows = await withTransaction((conn) =>
      conn.query<RowDataPacket[]>('SELECT * FROM inventory WHERE id = ? AND companyId = ?', [id, user.companyId])
        .then(([r]) => r)
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: 'Inventory item not found' }, { status: 404 });
    }
    return NextResponse.json(rows[0]);
  } catch (error) {
    return errorResponse(error);
  }
}

// Direct balance edits/deletes bypass document-level permission, reason and
// allocation checks. Expose only reads; post a proper stock document instead.
async function readOnly() {
  return NextResponse.json({ error: 'Inventory balances are read-only. Use Stock Adjustment or the appropriate stock document.' }, { status: 405, headers: { Allow: 'GET' } });
}

export const GET=tenantHandler(runGET)
export const PUT=tenantHandler(readOnly)
export const DELETE=tenantHandler(readOnly)
