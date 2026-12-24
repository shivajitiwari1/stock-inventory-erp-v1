import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString } from '@/lib/validation';

type RouteContext = { params: Promise<{ id: string }> };

async function runGET(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'rfq', 'view');
    const { id } = await context.params;

    const [header] = await d1Query(
      `SELECT q.*, pr.name AS projectName, d.name AS departmentName
         FROM supplier_quotations q
         LEFT JOIN projects pr ON pr.id = q.projectId
         LEFT JOIN departments d ON d.id = q.departmentId
        WHERE q.id = ? AND q.companyId = ?`,
      [id, user.companyId]
    );
    if (!header) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const items = await d1Query('SELECT * FROM quotation_items WHERE quotationId = ? ORDER BY id', [id]);
    return NextResponse.json({ ...(header as object), items });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Actions: { action: 'submit' | 'select' | 'reject' }. Selecting one quotation rejects the others of the same RFQ. */
async function runPOST(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    const { id } = await context.params;
    const body = await request.json();
    const action = asString(body.action, 20);

    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM supplier_quotations WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const doc = rows[0];
      if (!doc) throw Object.assign(new Error('Not found'), { status: 404 });

      if (action === 'submit') {
        requirePermission(user, 'rfq', 'edit');
        if (doc.status !== 'DRAFT') throw Object.assign(new Error('Only drafts can be submitted'), { status: 409 });
        await conn.query(`UPDATE supplier_quotations SET status = 'SUBMITTED' WHERE id = ?`, [id]);
        return { status: 'SUBMITTED' };
      }

      if (action === 'select') {
        requirePermission(user, 'rfq', 'approve');
        if (doc.status !== 'SUBMITTED') throw Object.assign(new Error('Only submitted quotations can be selected'), { status: 409 });
        await conn.query(`UPDATE supplier_quotations SET status = 'SELECTED' WHERE id = ?`, [id]);
        if (doc.rfqId) {
          await conn.query(
            `UPDATE supplier_quotations SET status = 'REJECTED'
             WHERE rfqId = ? AND id <> ? AND status = 'SUBMITTED'`,
            [doc.rfqId, id]
          );
        }
        return { status: 'SELECTED' };
      }

      if (action === 'reject') {
        requirePermission(user, 'rfq', 'approve');
        if (!['DRAFT', 'SUBMITTED'].includes(doc.status)) throw Object.assign(new Error('Cannot reject this quotation'), { status: 409 });
        await conn.query(`UPDATE supplier_quotations SET status = 'REJECTED' WHERE id = ?`, [id]);
        return { status: 'REJECTED' };
      }

      throw Object.assign(new Error('Unknown action'), { status: 400 });
    });

    return NextResponse.json(result);
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
