import {tenantHandler} from '@/lib/tenantHandler';
import { submitForApproval, decideApproval, getApprovalSteps } from '@/services/approvalService';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString } from '@/lib/validation';

type RouteContext = { params: Promise<{ id: string }> };

async function runGET(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'grn', 'view');
    const { id } = await context.params;

    const [header] = await d1Query('SELECT q.*, g.docNo AS grnDocNo, g.mrnNo FROM quality_inspections q LEFT JOIN grn_receipts g ON g.id = q.grnId WHERE q.id = ? AND q.companyId = ?', [id, user.companyId]);
    if (!header) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const items = await d1Query(
      `SELECT i.*, p.name AS productName, p.unitType AS unit, gi.receivedQty, gi.acceptedQty AS grnAcceptedQty
       FROM quality_inspection_items i
       LEFT JOIN products p ON p.id = i.productId
       LEFT JOIN grn_items gi ON gi.id = i.grnItemId
       WHERE i.inspectionId = ? ORDER BY p.name`,
      [id]
    );
    return NextResponse.json({ ...(header as object), items });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Actions: { action: 'submit' | 'approve' | 'reject' | 'cancel' }. No stock impact. */
async function runPOST(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    const { id } = await context.params;
    const body = await request.json();
    const action = asString(body.action, 20);

    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM quality_inspections WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const doc = rows[0];
      if (!doc) throw Object.assign(new Error('Not found'), { status: 404 });

      if (action === 'submit') {
        requirePermission(user, 'grn', 'edit');
        if (doc.status !== 'DRAFT') throw Object.assign(new Error('Only drafts can be submitted'), { status: 409 });
        await submitForApproval(conn, {
          companyId: user.companyId, docType: 'QI', docId: id,
          requestedBy: user.id, requestedByName: user.name,
          snapshot: { docNo: doc.docNo },
          steps: await getApprovalSteps(conn, user.companyId, 'QI'),
        });
        await conn.query(`UPDATE quality_inspections SET status = 'SUBMITTED' WHERE id = ?`, [id]);
        return { status: 'SUBMITTED' };
      }

      if (action === 'approve' || action === 'reject') {
        requirePermission(user, 'grn', 'approve');
        if (doc.status !== 'SUBMITTED') throw Object.assign(new Error('Inspection is not awaiting approval'), { status: 409 });
        if (doc.createdBy === user.id) throw Object.assign(new Error('Self-approval is not allowed'), { status: 403 });
        let [approvals] = await conn.query<RowDataPacket[]>(
          `SELECT id FROM approval_requests WHERE docType = 'QI' AND docId = ? AND companyId = ? AND status = 'PENDING' FOR UPDATE`,
          [id, user.companyId]
        );
        // Legacy inspections submitted before the approval engine was wired.
        if (!approvals[0]) {
          await submitForApproval(conn, {
            companyId: user.companyId, docType: 'QI', docId: id,
            requestedBy: String(doc.createdBy ?? user.id), requestedByName: user.name,
            snapshot: { docNo: doc.docNo },
            steps: await getApprovalSteps(conn, user.companyId, 'QI'),
          });
          [approvals] = await conn.query<RowDataPacket[]>(
            `SELECT id FROM approval_requests WHERE docType = 'QI' AND docId = ? AND companyId = ? AND status = 'PENDING' FOR UPDATE`,
            [id, user.companyId]
          );
        }
        if (!approvals[0]) throw Object.assign(new Error('No pending approval found'), { status: 409 });
        const decision = await decideApproval(conn, {
          requestId: approvals[0].id, approverId: user.id, approverName: user.name,
          approverRole: user.role, decision: action === 'approve' ? 'APPROVED' : 'REJECTED',
          comment: typeof body.comment === 'string' ? body.comment.slice(0, 1000) : undefined,
        });
        if (decision.status === 'APPROVED') {
          await conn.query(`UPDATE quality_inspections SET status = 'APPROVED', approvedBy = ?, approvedAt = NOW() WHERE id = ?`, [user.id, id]);
        } else if (decision.status === 'REJECTED') {
          await conn.query(`UPDATE quality_inspections SET status = 'REJECTED' WHERE id = ?`, [id]);
        }
        return { status: decision.status === 'PENDING' ? 'PENDING_APPROVAL' : decision.status };
      }

      if (action === 'cancel') {
        requirePermission(user, 'grn', 'edit');
        if (!['DRAFT', 'SUBMITTED', 'REJECTED'].includes(doc.status)) throw Object.assign(new Error('Cannot cancel'), { status: 409 });
        await conn.query(`UPDATE quality_inspections SET status = 'CANCELLED' WHERE id = ?`, [id]);
        return { status: 'CANCELLED' };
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
