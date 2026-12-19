import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString } from '@/lib/validation';
import { submitForApproval, decideApproval, getApprovalSteps } from '@/services/approvalService';

async function runGET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'mreq', 'view');
    const { id } = await params;

    const [header] = await d1Query('SELECT * FROM mreq_requests WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!header) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const items = await d1Query('SELECT * FROM mreq_items WHERE mreqId = ? ORDER BY id', [id]);
    const approvals = await d1Query(
      `SELECT a.id, a.status, a.currentStep, a.requestedByName, s.stepNo, s.requiredRole, s.decision, s.approverName, s.comment, s.decidedAt
       FROM approval_requests a LEFT JOIN approval_steps s ON s.requestId = a.id
       WHERE a.docType = 'MREQ' AND a.docId = ? ORDER BY s.stepNo`,
      [id]
    );

    return NextResponse.json({ ...(header as object), items, approvals });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Workflow actions: { action: 'submit' | 'approve' | 'reject' | 'cancel', comment? }. */
async function runPOST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthUser(request);
    const { id } = await params;
    const body = await request.json();
    const action = asString(body.action, 20);
    const comment = asString(body.comment, 1000);

    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM mreq_requests WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const doc = rows[0];
      if (!doc) throw Object.assign(new Error('Not found'), { status: 404 });

      if (action === 'submit') {
        requirePermission(user, 'mreq', 'edit');
        if (doc.status !== 'DRAFT') throw Object.assign(new Error('Only drafts can be submitted'), { status: 409 });
        await submitForApproval(conn, {
          companyId: user.companyId, docType: 'MREQ', docId: id,
          requestedBy: user.id, requestedByName: user.name,
          snapshot: { docNo: doc.docNo, status: doc.status },
          steps: await getApprovalSteps(conn, user.companyId, 'MREQ'),
        });
        await conn.query(`UPDATE mreq_requests SET status = 'SUBMITTED' WHERE id = ?`, [id]);
        return { status: 'SUBMITTED' };
      }

      if (action === 'approve' || action === 'reject') {
        requirePermission(user, 'mreq', 'approve');
        if (doc.status !== 'SUBMITTED') throw Object.assign(new Error('Document is not awaiting approval'), { status: 409 });
        const [approvals] = await conn.query<RowDataPacket[]>(
          `SELECT id FROM approval_requests WHERE docType = 'MREQ' AND docId = ? AND status = 'PENDING' FOR UPDATE`, [id]
        );
        if (!approvals[0]) throw Object.assign(new Error('No pending approval found'), { status: 409 });
        const decision = await decideApproval(conn, {
          requestId: approvals[0].id, approverId: user.id, approverName: user.name,
          approverRole: user.role, decision: action === 'approve' ? 'APPROVED' : 'REJECTED', comment: comment ?? undefined,
        });
        if (decision.status === 'APPROVED') {
          await conn.query(`UPDATE mreq_requests SET status = 'APPROVED', approvedBy = ?, approvedAt = NOW() WHERE id = ?`, [user.id, id]);
        } else if (decision.status === 'REJECTED') {
          await conn.query(`UPDATE mreq_requests SET status = 'REJECTED' WHERE id = ?`, [id]);
        }
        return { status: decision.status };
      }

      if (action === 'cancel') {
        requirePermission(user, 'mreq', 'edit');
        if (!['DRAFT', 'SUBMITTED'].includes(doc.status)) throw Object.assign(new Error('Cannot cancel this document'), { status: 409 });
        await conn.query(
          `UPDATE approval_requests SET status = 'CANCELLED', decidedAt = NOW() WHERE docType = 'MREQ' AND docId = ? AND status = 'PENDING'`, [id]
        );
        await conn.query(`UPDATE mreq_requests SET status = 'CANCELLED' WHERE id = ?`, [id]);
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
