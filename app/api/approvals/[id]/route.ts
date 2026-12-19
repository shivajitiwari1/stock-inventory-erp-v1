import {tenantHandler} from '@/lib/tenantHandler';
import {context as tenantContext} from '@/lib/controlDb';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { decideApproval } from '@/services/approvalService';

type RouteContext = { params: Promise<{ id: string }> };

// Allowlisted document targets for approval outcomes (no dynamic identifiers).
const DOC_TARGETS: Record<string, { table: string; approved: string; rejected: string }> = {
  MREQ: { table: 'mreq_requests', approved: 'APPROVED', rejected: 'REJECTED' },
  PO: { table: 'purchase_orders', approved: 'APPROVED', rejected: 'REJECTED' },
  PR: { table: 'purchase_requisitions', approved: 'APPROVED', rejected: 'REJECTED' },
};

/** Decide an approval: { decision: 'APPROVED' | 'REJECTED', comment? }. */
async function runPOST(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'approvals', 'approve');
    const { id } = await context.params;
    const body = await request.json();
    const decision = body.decision === 'APPROVED' ? 'APPROVED' : body.decision === 'REJECTED' ? 'REJECTED' : null;
    if (!decision) return NextResponse.json({ error: 'decision must be APPROVED or REJECTED' }, { status: 400 });
    const comment = typeof body.comment === 'string' ? body.comment.slice(0, 1000) : undefined;

    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT id, docType, docId FROM approval_requests WHERE id = ? AND companyId = ? FOR UPDATE',
        [id, user.companyId]
      );
      const approval = rows[0];
      if (!approval) throw Object.assign(new Error('Not found'), { status: 404 });

      const moduleKey=({MREQ:'mreq',PR:'pr',PO:'po',RFQ:'rfq',COUNT:'counts',GRN:'grn'} as Record<string,string>)[approval.docType];
      if(!moduleKey||!tenantContext().modules.includes(moduleKey))throw Object.assign(Error('Module unavailable'),{status:403})
      const outcome = await decideApproval(conn, {
        requestId: id,
        approverId: user.id,
        approverName: user.name,
        approverRole: user.role,
        decision,
        comment,
      });

      const target = DOC_TARGETS[approval.docType];
      if (target && (outcome.status === 'APPROVED' || outcome.status === 'REJECTED')) {
        const newStatus = outcome.status === 'APPROVED' ? target.approved : target.rejected;
        if (outcome.status === 'APPROVED') {
          await conn.query(
            `UPDATE ${target.table} SET status = ?, approvedBy = ?, approvedAt = NOW() WHERE id = ? AND companyId = ?`,
            [newStatus, user.id, approval.docId, user.companyId]
          );
        } else {
          await conn.query(
            `UPDATE ${target.table} SET status = ? WHERE id = ? AND companyId = ?`,
            [newStatus, approval.docId, user.companyId]
          );
        }
      }

      return { status: outcome.status, currentStep: outcome.currentStep };
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}

export const POST=tenantHandler(runPOST)
