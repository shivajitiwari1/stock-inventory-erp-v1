import {tenantHandler} from '@/lib/tenantHandler';
import {context as tenantContext} from '@/lib/controlDb';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { decideApproval } from '@/services/approvalService';
import { computeInvoiceMatch } from '@/lib/supplierInvoiceMatch';
import { finalizeSupplierInvoiceApproval } from '@/lib/supplierInvoiceApproval';
import { settleAdjustment } from '@/services/adjustmentService';

type RouteContext = { params: Promise<{ id: string }> };

// Allowlisted document targets for approval outcomes (no dynamic identifiers).
const DOC_TARGETS: Record<string, { table: string; approved: string; rejected: string }> = {
  MREQ: { table: 'mreq_requests', approved: 'APPROVED', rejected: 'REJECTED' },
  PO: { table: 'purchase_orders', approved: 'APPROVED', rejected: 'REJECTED' },
  PR: { table: 'purchase_requisitions', approved: 'APPROVED', rejected: 'REJECTED' },
  SI: { table: 'supplier_invoices', approved: 'APPROVED', rejected: 'REJECTED' },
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
        'SELECT id, docType, docId, snapshotJson FROM approval_requests WHERE id = ? AND companyId = ? FOR UPDATE',
        [id, user.companyId]
      );
      const approval = rows[0];
      if (!approval) throw Object.assign(new Error('Not found'), { status: 404 });

      const moduleKey=({MREQ:'mreq',PR:'pr',PO:'po',RFQ:'rfq',COUNT:'counts',ADJ:'adjustments',GRN:'grn',SI:'po'} as Record<string,string>)[approval.docType];
      if(!moduleKey||!tenantContext().modules.includes(moduleKey))throw Object.assign(Error('Module unavailable'),{status:403})

      // Approving an adjustment moves stock, so it also needs stock authority.
      if (approval.docType === 'ADJ') requirePermission(user, 'stock-management', 'approve');

      // Supplier invoices must pass the 3-way match before a normal approval.
      let invoiceForApproval: RowDataPacket | undefined;
      let invoiceMatch: Awaited<ReturnType<typeof computeInvoiceMatch>> | undefined;
      if (approval.docType === 'SI' && decision === 'APPROVED') {
        const [invoice] = await conn.query<RowDataPacket[]>(
          'SELECT * FROM supplier_invoices WHERE id = ? AND companyId = ? FOR UPDATE',
          [approval.docId, user.companyId]
        );
        if (!invoice[0]) throw Object.assign(new Error('Invoice not found'), { status: 404 });
        if (invoice[0].status !== 'SUBMITTED') throw Object.assign(new Error('Invoice is not awaiting approval'), { status: 409 });
        if (invoice[0].createdBy === user.id) throw Object.assign(new Error('Self-approval is not allowed'), { status: 403 });
        if (invoice[0].grnId) {
          await conn.query('SELECT id FROM grn_receipts WHERE id = ? AND companyId = ? FOR UPDATE', [invoice[0].grnId, user.companyId]);
        }
        invoiceForApproval = invoice[0];
        const match = await computeInvoiceMatch(conn, user.companyId, approval.docId);
        invoiceMatch = match;
        if (!match.ok) {
          throw Object.assign(new Error(`Cannot approve: ${match.blockers.map((b) => b.message).join(' ')}`), { status: 409 });
        }
      }

      const outcome = await decideApproval(conn, {
        requestId: id,
        approverId: user.id,
        approverName: user.name,
        approverRole: user.role,
        decision,
        comment,
      });

      const target = DOC_TARGETS[approval.docType];
      if (approval.docType === 'SI' && outcome.status === 'APPROVED' && invoiceForApproval && invoiceMatch) {
        await finalizeSupplierInvoiceApproval(conn, user.companyId, invoiceForApproval, user, invoiceMatch);
      } else if (approval.docType === 'ADJ' && (outcome.status === 'APPROVED' || outcome.status === 'REJECTED')) {
        await settleAdjustment(conn, { companyId: user.companyId, adjustmentId: approval.docId, outcome: outcome.status, actor: user, snapshot: approval.snapshotJson });
      } else if (target && (outcome.status === 'APPROVED' || outcome.status === 'REJECTED')) {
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
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const POST=tenantHandler(runPOST)
