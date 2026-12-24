import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString } from '@/lib/validation';
import { validateClassification } from '@/lib/classification';
import { submitForApproval, decideApproval, getApprovalSteps } from '@/services/approvalService';

async function runGET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'po', 'view');
    const { id } = await params;

    const [header] = await d1Query('SELECT * FROM purchase_orders WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!header) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const [company] = await d1Query(
      'SELECT name, legalName, address, city, state, pincode, gstin, pan, phone, email FROM companies WHERE id = ?',
      [user.companyId]
    );

    const items = await d1Query('SELECT * FROM purchase_order_items WHERE poId = ? ORDER BY id', [id]);
    const approvals = await d1Query(
      `SELECT a.id, a.status, a.currentStep, s.stepNo, s.requiredRole, s.decision, s.approverName, s.comment, s.decidedAt
       FROM approval_requests a LEFT JOIN approval_steps s ON s.requestId = a.id
       WHERE a.docType = 'PO' AND a.docId = ? ORDER BY s.stepNo`,
      [id]
    );
    const grns = await d1Query(
      `SELECT id, docNo, status, receiptDate, createdAt FROM grn_receipts WHERE poId = ? ORDER BY createdAt DESC`,
      [id]
    );

    return NextResponse.json({ ...(header as object), company: company ?? null, items, approvals, grns });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Workflow actions: { action: 'submit' | 'approve' | 'reject' | 'issue' | 'cancel', comment? }. */
async function runPOST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthUser(request);
    const { id } = await params;
    const body = await request.json();
    const action = asString(body.action, 20);
    const comment = asString(body.comment, 1000);

    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM purchase_orders WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const doc = rows[0];
      if (!doc) throw Object.assign(new Error('Not found'), { status: 404 });

      if (action === 'submit') {
        requirePermission(user, 'po', 'edit');
        if (doc.status !== 'DRAFT') throw Object.assign(new Error('Only drafts can be submitted'), { status: 409 });
        await validateClassification(async (sql, params) => {
          const [rows] = await conn.query<RowDataPacket[]>(sql, params);
          return rows;
        }, user.companyId, { projectId: doc.projectId ?? null, warehouseId: doc.warehouseId ?? null }, { requireProjectWarehouse: true });
        await submitForApproval(conn, {
          companyId: user.companyId, docType: 'PO', docId: id,
          requestedBy: user.id, requestedByName: user.name,
          snapshot: { docNo: doc.docNo },
          steps: await getApprovalSteps(conn, user.companyId, 'PO'),
        });
        await conn.query(`UPDATE purchase_orders SET status = 'SUBMITTED' WHERE id = ?`, [id]);
        return { status: 'SUBMITTED' };
      }

      if (action === 'approve' || action === 'reject') {
        requirePermission(user, 'po', 'approve');
        if (doc.status !== 'SUBMITTED') throw Object.assign(new Error('Document is not awaiting approval'), { status: 409 });
        const [approvals] = await conn.query<RowDataPacket[]>(
          `SELECT id FROM approval_requests WHERE docType = 'PO' AND docId = ? AND status = 'PENDING' FOR UPDATE`, [id]
        );
        if (!approvals[0]) throw Object.assign(new Error('No pending approval found'), { status: 409 });
        const decision = await decideApproval(conn, {
          requestId: approvals[0].id, approverId: user.id, approverName: user.name,
          approverRole: user.role, decision: action === 'approve' ? 'APPROVED' : 'REJECTED', comment: comment ?? undefined,
        });
        if (decision.status === 'APPROVED') {
          await conn.query(`UPDATE purchase_orders SET status = 'APPROVED', approvedBy = ?, approvedAt = NOW() WHERE id = ?`, [user.id, id]);
        } else if (decision.status === 'REJECTED') {
          await conn.query(`UPDATE purchase_orders SET status = 'REJECTED' WHERE id = ?`, [id]);
        }
        return { status: decision.status };
      }

      if (action === 'issue') {
        requirePermission(user, 'po', 'approve');
        if (doc.status !== 'APPROVED') throw Object.assign(new Error('Only approved POs can be issued'), { status: 409 });
        await conn.query(`UPDATE purchase_orders SET status = 'ISSUED' WHERE id = ?`, [id]);
        return { status: 'ISSUED' };
      }

      if (action === 'cancel') {
        requirePermission(user, 'po', 'edit');
        if (!['DRAFT', 'SUBMITTED'].includes(doc.status)) throw Object.assign(new Error('Cannot cancel this document'), { status: 409 });
        await conn.query(
          `UPDATE approval_requests SET status = 'CANCELLED', decidedAt = NOW() WHERE docType = 'PO' AND docId = ? AND status = 'PENDING'`, [id]
        );
        await conn.query(`UPDATE purchase_orders SET status = 'CANCELLED' WHERE id = ?`, [id]);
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
