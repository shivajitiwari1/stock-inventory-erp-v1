import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { d1Query, withTransaction } from '@/lib/d1';
import { RowDataPacket } from '@/lib/sql-types';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString } from '@/lib/validation';
import { writeAuditLog, getAuditUser, getClientIp } from '@/lib/auditLog';

type RouteContext = { params: Promise<{ id: string }> };
const newId = (p: string) => `${p}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

async function runGET(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'po', 'view');
    const { id } = await context.params;
    const [bill] = await d1Query<Record<string, unknown>>(
      `SELECT b.*, p.name AS projectName, d.name AS departmentName, t.name AS taxProfileName, pt.name AS paymentTermName
         FROM labour_bills b
         LEFT JOIN projects p ON p.id = b.projectId
         LEFT JOIN departments d ON d.id = b.departmentId
         LEFT JOIN tax_rates t ON t.id = b.taxProfileId
         LEFT JOIN payment_terms pt ON pt.id = b.paymentTermsId
        WHERE b.id = ? AND b.companyId = ?`,
      [id, user.companyId]
    );
    if (!bill) return NextResponse.json({ error: 'Bill not found' }, { status: 404 });
    const items = await d1Query('SELECT * FROM labour_bill_items WHERE labourBillId = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json({ ...bill, items });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * submit: DRAFT -> SUBMITTED
 * approve: SUBMITTED -> APPROVED and creates the Accounts Payable entry once
 *          (no swallow: a payable failure aborts the approval transaction).
 * reject: SUBMITTED -> REJECTED (reason required).
 */
async function runPUT(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    const { id } = await context.params;
    const body = await request.json();
    const action = asString(body.action, 20);

    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM labour_bills WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const bill = rows[0];
      if (!bill) throw Object.assign(new Error('Bill not found'), { status: 404 });
      const now = new Date().toISOString();

      if (action === 'submit') {
        requirePermission(user, 'po', 'edit');
        if (String(bill.status) !== 'DRAFT') throw Object.assign(new Error('Only draft bills can be submitted'), { status: 409 });
        await conn.query(`UPDATE labour_bills SET status = 'SUBMITTED', updatedAt = ? WHERE id = ?`, [now, id]);
        return { status: 'SUBMITTED' };
      }

      if (action === 'approve') {
        requirePermission(user, 'po', 'approve');
        if (String(bill.status) !== 'SUBMITTED') throw Object.assign(new Error('Only submitted bills can be approved'), { status: 409 });
        if (String(bill.createdBy ?? '') === user.id) throw Object.assign(new Error('Self-approval is not allowed'), { status: 403 });
        if (bill.payableId) throw Object.assign(new Error('Bill already has a payable'), { status: 409 });
        const payableId = newId('pay');
        await conn.query(
          `INSERT INTO payables (id, companyId, sourceType, sourceId, sourceNo, partyType, partyId, partyName, projectId, departmentId,
                                 billDate, billAmount, taxAmount, retentionAmount, advanceRecovery, deductions, approvedAmount, netPayable, paidAmount,
                                 dueDate, scheduledDate, paymentTermId, paymentTermSnapshot, approvalStatus, holdFlag, cancelledFlag, notes, createdBy, createdAt, updatedAt)
           VALUES (?, ?, 'LABOUR_BILL', ?, ?, 'CONTRACTOR', ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, NULL, ?, 0, ?, NULL, ?, ?, 'PENDING', 0, 0, ?, ?, ?, ?)`,
          [payableId, user.companyId, id, String(bill.docNo), bill.contractorId ?? null, String(bill.contractorName ?? ''),
           bill.projectId ?? null, bill.departmentId ?? null, String(bill.billDate), Number(bill.grossAmount ?? 0), Number(bill.taxAmount ?? 0),
           Number(bill.deductions ?? 0), Number(bill.netPayable ?? 0), bill.dueDate ?? null, bill.paymentTermsId ?? null, bill.paymentTermSnapshot ?? null,
           `Labour bill ${String(bill.docNo)}`, user.id, now, now]
        );
        await conn.query(`UPDATE labour_bills SET status = 'APPROVED', approvedBy = ?, approvedAt = ?, payableId = ?, updatedAt = ? WHERE id = ?`, [user.id, now, payableId, now, id]);
        return { status: 'APPROVED', payableId };
      }

      if (action === 'reject') {
        requirePermission(user, 'po', 'approve');
        if (String(bill.status) !== 'SUBMITTED') throw Object.assign(new Error('Only submitted bills can be rejected'), { status: 409 });
        const reason = asString(body.reason, 500) ?? '';
        if (reason.length < 3) throw Object.assign(new Error('A rejection reason is required'), { status: 400 });
        await conn.query(`UPDATE labour_bills SET status = 'REJECTED', updatedAt = ? WHERE id = ?`, [now, id]);
        return { status: 'REJECTED', reason };
      }

      throw Object.assign(new Error('Unsupported action'), { status: 400 });
    });

    const { userId, userName } = await getAuditUser(request);
    await writeAuditLog({ action: 'UPDATE', entityType: 'labour_bill', entityId: id, details: `${action}: ${result.status}`, userId, userName, ipAddress: getClientIp(request) });
    const [updated] = await d1Query('SELECT * FROM labour_bills WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json({ ...updated, ...result });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return handleApiError(error);
  }
}

export const GET = tenantHandler(runGET);
export const PUT = tenantHandler(runPUT);
