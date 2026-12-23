import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, d1Run, getPool, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString } from '@/lib/validation';
import { computeInvoiceMatch } from '@/lib/supplierInvoiceMatch';
import { submitForApproval, decideApproval, getApprovalSteps } from '@/services/approvalService';

type RouteContext = { params: Promise<{ id: string }> };

const newId = (p: string) => `${p}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

/** Invoice detail with the full PO-GRN-Invoice 3-way match. */
async function runGET(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'po', 'view');
    const { id } = await context.params;

    const [header] = await d1Query<RowDataPacket>('SELECT * FROM supplier_invoices WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!header) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const items = await d1Query<RowDataPacket>('SELECT * FROM supplier_invoice_items WHERE invoiceId = ? ORDER BY productName', [id]);
    const matchResult = await computeInvoiceMatch(getPool(), user.companyId, id);

    return NextResponse.json({ ...header, items, matchResult });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Actions: submit | approve | reject | approve-variance | mark-paid. */
async function runPOST(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    const { id } = await context.params;
    const body = await request.json();
    const action = asString(body.action, 20);
    const comment = asString(body.comment, 1000) ?? '';

    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM supplier_invoices WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const doc = rows[0];
      if (!doc) throw Object.assign(new Error('Not found'), { status: 404 });

      if (action === 'submit') {
        requirePermission(user, 'po', 'edit');
        if (doc.status !== 'DRAFT') throw Object.assign(new Error('Only drafts can be submitted'), { status: 409 });
        await submitForApproval(conn, {
          companyId: user.companyId, docType: 'SI', docId: id,
          requestedBy: user.id, requestedByName: user.name,
          snapshot: { docNo: doc.docNo },
          steps: await getApprovalSteps(conn, user.companyId, 'SI'),
        });
        await conn.query(`UPDATE supplier_invoices SET status = 'SUBMITTED' WHERE id = ?`, [id]);
        return { status: 'SUBMITTED' };
      }

      if (action === 'approve' || action === 'reject') {
        requirePermission(user, 'po', 'approve');
        if (doc.status !== 'SUBMITTED') throw Object.assign(new Error('Invoice is not awaiting approval'), { status: 409 });
        if (doc.createdBy === user.id) throw Object.assign(new Error('Self-approval is not allowed'), { status: 403 });
        if (action === 'reject' && comment.length < 3) throw Object.assign(new Error('A rejection reason is required'), { status: 400 });

        // Serialize quantity checks for every approval against the same GRN.
        if (doc.grnId) {
          await conn.query('SELECT id FROM grn_receipts WHERE id = ? AND companyId = ? FOR UPDATE', [doc.grnId, user.companyId]);
        }

        if (action === 'approve') {
          const match = await computeInvoiceMatch(conn, user.companyId, id);
          if (!match.ok) {
            throw Object.assign(new Error(`Cannot approve: ${match.blockers.map((b) => b.message).join(' ')}`), { status: 409 });
          }
        }

        let [approvals] = await conn.query<RowDataPacket[]>(
          `SELECT id FROM approval_requests WHERE docType = 'SI' AND docId = ? AND companyId = ? AND status = 'PENDING' FOR UPDATE`,
          [id, user.companyId]
        );
        // Legacy invoices submitted before the approval engine was wired: open a request now.
        if (!approvals[0]) {
          await submitForApproval(conn, {
            companyId: user.companyId, docType: 'SI', docId: id,
            requestedBy: String(doc.createdBy ?? user.id), requestedByName: String(doc.createdByName ?? user.name),
            snapshot: { docNo: doc.docNo, createdAt: doc.createdAt },
            steps: await getApprovalSteps(conn, user.companyId, 'SI'),
          });
          [approvals] = await conn.query<RowDataPacket[]>(
            `SELECT id FROM approval_requests WHERE docType = 'SI' AND docId = ? AND companyId = ? AND status = 'PENDING' FOR UPDATE`,
            [id, user.companyId]
          );
        }
        if (!approvals[0]) throw Object.assign(new Error('No pending approval found'), { status: 409 });

        const decision = await decideApproval(conn, {
          requestId: approvals[0].id, approverId: user.id, approverName: user.name,
          approverRole: user.role, decision: action === 'approve' ? 'APPROVED' : 'REJECTED',
          comment: comment || undefined,
        });

        if (decision.status === 'APPROVED') {
          const match = await computeInvoiceMatch(conn, user.companyId, id);
          await conn.query(
            `UPDATE supplier_invoices SET status = 'APPROVED', matchSummary = ? WHERE id = ?`,
            [JSON.stringify({ approvedBy: user.name, at: new Date().toISOString(), lines: match.lines.map((l) => ({ productId: l.productId, invoiceQty: l.invoiceQty, grnAcceptedQty: l.grnAcceptedQty, remainingBillableQty: l.remainingBillableQty, poRate: l.poRate, invoiceRate: l.invoiceRate, flags: l.flags })) }), id]
          );
          // Auto-create/ensure Accounts Payable entry for the approved supplier invoice (idempotent).
          try {
            const [existingPayable] = await conn.query<RowDataPacket[]>(
              'SELECT id FROM payables WHERE companyId = ? AND sourceType = ? AND sourceId = ? LIMIT 1',
              [user.companyId, 'SUPPLIER_INVOICE', id]
            );
            if (!existingPayable[0]) {
              const inv = doc as any;
              const payableId = `pay_${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
              const nowIso = new Date().toISOString();
              const net = Number(inv.totalAmount ?? 0);
              await conn.query(
                `INSERT INTO payables (id, companyId, sourceType, sourceId, sourceNo, partyType, partyId, partyName, projectId, departmentId,
                   billDate, billAmount, taxAmount, retentionAmount, advanceRecovery, deductions, approvedAmount, netPayable, paidAmount,
                   dueDate, scheduledDate, paymentTermId, paymentTermSnapshot, approvalStatus, holdFlag, cancelledFlag, notes, createdBy, createdAt, updatedAt)
                 VALUES (?, ?, 'SUPPLIER_INVOICE', ?, ?, 'SUPPLIER', ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, 0, ?, NULL, ?, ?, 'APPROVED', 0, 0, ?, ?, ?, ?)`,
                [payableId, user.companyId, id, String(inv.docNo ?? ''), inv.supplierId ?? null, String(inv.supplierName ?? ''),
                 inv.projectId ?? null, inv.departmentId ?? null,
                 inv.invoiceDate ? String(inv.invoiceDate).slice(0,10) : nowIso.slice(0,10),
                 Number(inv.subtotal ?? 0), Number(inv.taxAmount ?? 0), net, net,
                 inv.dueDate ? String(inv.dueDate).slice(0,10) : null,
                 inv.paymentTermsId ?? null, inv.paymentTermSnapshot ?? null,
                 inv.remarks ?? null, user.id, nowIso, nowIso]
              );
            }
          } catch (e) {
            // Payable creation is best-effort; schema variance must not block SI approval.
            console.error('AP auto-create failed for supplier invoice', id, e);
          }
        } else if (decision.status === 'REJECTED') {
          await conn.query(`UPDATE supplier_invoices SET status = 'REJECTED' WHERE id = ?`, [id]);
        }
        return {
          status: decision.status === 'PENDING' ? 'PENDING_APPROVAL' : decision.status,
          notify: decision.status === 'REJECTED' && doc.createdBy
            ? { userId: String(doc.createdBy), docNo: String(doc.docNo), reason: comment }
            : null,
        };
      }

      if (action === 'approve-variance') {
        requirePermission(user, 'po', 'approve');
        if (doc.createdBy === user.id) throw Object.assign(new Error('The invoice creator cannot approve its price variance'), { status: 403 });
        const reason = asString(body.reason, 500) ?? '';
        if (reason.length < 5) throw Object.assign(new Error('A reason (at least 5 characters) is required'), { status: 400 });
        if (!['DRAFT', 'SUBMITTED'].includes(String(doc.status))) throw Object.assign(new Error('Price variance can only be approved before the invoice is decided'), { status: 409 });

        const match = await computeInvoiceMatch(conn, user.companyId, id);
        const varianceLines = match.lines.filter((l) => l.flags.includes('RATE_DIFF') || l.flags.includes('RATE_DIFF_APPROVED'));
        if (!varianceLines.length) throw Object.assign(new Error('This invoice has no rate variance to approve'), { status: 409 });
        if (match.priceVarianceApproved) throw Object.assign(new Error('The price variance is already approved'), { status: 409 });

        const requestId = newId('apv');
        await conn.query(
          `INSERT INTO approval_requests (id, companyId, docType, docId, status, currentStep, requestedBy, requestedByName, snapshotJson, decidedAt)
           VALUES (?, ?, 'SI_VARIANCE', ?, 'APPROVED', 1, ?, ?, ?, NOW())`,
          [requestId, user.companyId, id, user.id, user.name,
            JSON.stringify({ reason, docNo: doc.docNo, lines: varianceLines.map((l) => ({ productId: l.productId, invoiceRate: l.invoiceRate, poRate: l.poRate, variance: l.rateVariance })) })]
        );
        await conn.query(
          `INSERT INTO approval_steps (id, requestId, stepNo, requiredRole, approverId, approverName, decision, comment, decidedAt)
           VALUES (?, ?, 1, 'ADMIN', ?, ?, 'APPROVED', ?, NOW())`,
          [newId('apvs'), requestId, user.id, user.name, reason]
        );
        await conn.query(
          `INSERT INTO audit_logs (id, action, entityType, entityId, userId, userName, timestamp, ipAddress, details, companyId)
           VALUES (?, 'SI_PRICE_VARIANCE_APPROVED', 'supplier_invoice', ?, ?, ?, ?, ?, ?, ?)`,
          [newId('aud'), id, user.id, user.name, new Date().toISOString(),
            request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown',
            JSON.stringify({ requestId, reason, lines: varianceLines.map((l) => ({ productId: l.productId, invoiceRate: l.invoiceRate, poRate: l.poRate })) }),
            user.companyId]
        );
        return { status: 'VARIANCE_APPROVED' };
      }

      if (action === 'mark-paid') {
        requirePermission(user, 'po', 'approve');
        if (doc.status !== 'APPROVED') throw Object.assign(new Error('Invoice must be approved first'), { status: 409 });
        const paymentRef = asString(body.paymentRef, 100);
        if (!paymentRef) throw Object.assign(new Error('paymentRef is required'), { status: 400 });
        // Sync to Accounts Payable ledger when present (source of truth for payments).
        try {
          const [pRows] = await conn.query<RowDataPacket[]>(
            "SELECT id, netPayable, paidAmount, status, holdFlag, cancelledFlag, approvalStatus FROM payables WHERE companyId = ? AND sourceType = 'SUPPLIER_INVOICE' AND sourceId = ? LIMIT 1 FOR UPDATE",
            [user.companyId, id]
          );
          const payable = pRows[0] as any;
          if (payable) {
            if (String(payable.approvalStatus ?? '') !== 'APPROVED') throw Object.assign(new Error('Linked payable must be approved before payment'), { status: 409 });
            const net = Number(payable.netPayable ?? 0);
            const paid = Number(payable.paidAmount ?? 0);
            const outstanding = Math.max(0, +(net - paid).toFixed(2));
            if (outstanding > 0) {
              const paymentId = `pp_${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
              const nowIso = new Date().toISOString();
              await conn.query(
                `INSERT INTO payable_payments (id, companyId, payableId, amount, mode, reference, paidOn, notes, createdBy, createdAt)
                 VALUES (?, ?, ?, ?, 'BANK', ?, ?, ?, ?, ?)`,
                [paymentId, user.companyId, String(payable.id), outstanding, paymentRef, nowIso.slice(0,10), 'Auto-synced from supplier invoice mark-paid', user.id, nowIso]
              );
              await conn.query('UPDATE payables SET paidAmount = ?, updatedAt = ? WHERE id = ? AND companyId = ?', [net, nowIso, String(payable.id), user.companyId]);
            }
          }
        } catch (e) {
          if ((e as { status?: number })?.status) throw e;
          // if payables table not present, fall back to legacy status update only
          console.error('SI mark-paid payable sync failed', e);
        }
        await conn.query(`UPDATE supplier_invoices SET status = 'PAID', paymentRef = ? WHERE id = ?`, [paymentRef, id]);
        return { status: 'PAID' };
      }

      throw Object.assign(new Error('Unknown action'), { status: 400 });
    });

    // Best-effort in-app notification to the creator after the decision is committed.
    const notify = (result as { notify?: { userId: string; docNo: string; reason: string } | null }).notify;
    if (notify?.userId) {
      await d1Run(
        `INSERT INTO notifications (id, companyId, type, title, message, targetUserId, targetUserName, createdByName, dismissedBy, createdAt)
         VALUES (?, ?, 'warning', ?, ?, ?, NULL, ?, '[]', ?)`,
        [newId('ntf'), user.companyId, 'Supplier invoice rejected',
          `${notify.docNo} was rejected${notify.reason ? `: ${notify.reason}` : ''}`,
          notify.userId, user.name, new Date().toISOString()]
      ).catch(() => {});
    }

    return NextResponse.json(result);
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
