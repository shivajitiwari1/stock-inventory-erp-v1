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
      conn.query<RowDataPacket[]>('SELECT * FROM stock_issues WHERE id = ? AND companyId = ?', [id, user.companyId]).then(([r]) => r)
    );
    if (!rows.length) {
      return NextResponse.json({ error: 'Stock issue not found' }, { status: 404 });
    }
    return NextResponse.json(rows[0]);
  } catch (error) {
    return errorResponse(error);
  }
}

/** A posted issue is immutable. Corrections must have their own ledger document. */
async function rejectPostedChange() {
  return NextResponse.json({ error: 'Posted material issues cannot be edited or deleted. Use Material Return or an authorized Stock Adjustment.' }, { status: 405 });
}

export const GET=tenantHandler(runGET)
export const PUT=tenantHandler(rejectPostedChange)
export const DELETE=tenantHandler(rejectPostedChange)
