import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString } from '@/lib/validation';
import { submitForApproval, decideApproval, getApprovalSteps } from '@/services/approvalService';

type RouteContext = { params: Promise<{ id: string }> };

async function runGET(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'rfq', 'view');
    const { id } = await context.params;

    const [header] = await d1Query('SELECT * FROM rfqs WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!header) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const items = await d1Query('SELECT * FROM rfq_items WHERE rfqId = ? ORDER BY id', [id]);
    const quotations = await d1Query(
      `SELECT id, docNo, supplierName, status, totalAmount, quotationDate
       FROM supplier_quotations WHERE rfqId = ? AND companyId = ? ORDER BY totalAmount ASC`,
      [id, user.companyId]
    );
    const approvals = await d1Query(
      `SELECT a.id, a.status, a.currentStep, s.stepNo, s.requiredRole, s.decision, s.approverName, s.comment, s.decidedAt
       FROM approval_requests a LEFT JOIN approval_steps s ON s.requestId = a.id
       WHERE a.docType = 'RFQ' AND a.docId = ? ORDER BY s.stepNo`,
      [id]
    );

    return NextResponse.json({ ...(header as object), items, quotations, approvals });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Actions: { action: 'submit' | 'approve' | 'reject' | 'cancel' | 'close', comment? }. */
async function runPOST(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    const { id } = await context.params;
    const body = await request.json();
    const action = asString(body.action, 20);
    const comment = asString(body.comment, 1000);

    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM rfqs WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const doc = rows[0];
      if (!doc) throw Object.assign(new Error('Not found'), { status: 404 });

      if (action === 'submit') {
        requirePermission(user, 'rfq', 'edit');
        if (doc.status !== 'DRAFT') throw Object.assign(new Error('Only drafts can be submitted'), { status: 409 });
        await submitForApproval(conn, {
          companyId: user.companyId, docType: 'RFQ', docId: id,
          requestedBy: user.id, requestedByName: user.name,
          snapshot: { docNo: doc.docNo },
          steps: await getApprovalSteps(conn, user.companyId, 'RFQ'),
        });
        await conn.query(`UPDATE rfqs SET status = 'SUBMITTED' WHERE id = ?`, [id]);
        return { status: 'SUBMITTED' };
      }

      if (action === 'approve' || action === 'reject') {
        requirePermission(user, 'rfq', 'approve');
        if (doc.status !== 'SUBMITTED') throw Object.assign(new Error('Document is not awaiting approval'), { status: 409 });
        const [approvals] = await conn.query<RowDataPacket[]>(
          `SELECT id FROM approval_requests WHERE docType = 'RFQ' AND docId = ? AND status = 'PENDING' FOR UPDATE`, [id]
        );
        if (!approvals[0]) throw Object.assign(new Error('No pending approval found'), { status: 409 });
        const decision = await decideApproval(conn, {
          requestId: approvals[0].id, approverId: user.id, approverName: user.name,
          approverRole: user.role, decision: action === 'approve' ? 'APPROVED' : 'REJECTED', comment: comment ?? undefined,
        });
        if (decision.status === 'APPROVED') {
          await conn.query(`UPDATE rfqs SET status = 'APPROVED', approvedBy = ?, approvedAt = NOW() WHERE id = ?`, [user.id, id]);
        } else if (decision.status === 'REJECTED') {
          await conn.query(`UPDATE rfqs SET status = 'REJECTED' WHERE id = ?`, [id]);
        }
        return { status: decision.status };
      }

      if (action === 'close') {
        requirePermission(user, 'rfq', 'approve');
        if (!['APPROVED', 'SUBMITTED'].includes(doc.status)) throw Object.assign(new Error('Cannot close this document'), { status: 409 });
        await conn.query(`UPDATE rfqs SET status = 'CLOSED' WHERE id = ?`, [id]);
        return { status: 'CLOSED' };
      }

      if (action === 'cancel') {
        requirePermission(user, 'rfq', 'edit');
        if (!['DRAFT', 'SUBMITTED'].includes(doc.status)) throw Object.assign(new Error('Cannot cancel this document'), { status: 409 });
        await conn.query(
          `UPDATE approval_requests SET status = 'CANCELLED', decidedAt = NOW() WHERE docType = 'RFQ' AND docId = ? AND status = 'PENDING'`, [id]
        );
        await conn.query(`UPDATE rfqs SET status = 'CANCELLED' WHERE id = ?`, [id]);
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
