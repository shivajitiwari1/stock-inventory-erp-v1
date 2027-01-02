import {tenantHandler} from '@/lib/tenantHandler';
import { checkMeasurementLimit } from '@/lib/workOrderMeasurementLimit';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, withTransaction } from '@/lib/d1';
import { RowDataPacket } from '@/lib/sql-types';
import { getAuthUser, handleApiError } from '@/lib/rbac';
import { writeAuditLog, getAuditUser, getClientIp } from '@/lib/auditLog';

type RouteContext = { params: Promise<{ id: string }> };

async function runGET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const [bill] = await d1Query<Record<string, unknown>>('SELECT * FROM contractor_bills WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!bill) return NextResponse.json({ error: 'Bill not found' }, { status: 404 });
    const items = await d1Query('SELECT * FROM contractor_bill_items WHERE billId = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json({ ...bill, items });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * approve: locks the bill, creates the Accounts Payable entry once and links it.
 * reject:  releases the measurements so they can be re-billed.
 */
async function runPUT(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    const action = String(body.action ?? '');

    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM contractor_bills WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const bill = rows[0];
      if (!bill) throw Object.assign(new Error('Bill not found'), { status: 404 });

      if (action === 'approve') {
        if (String(bill.status) !== 'SUBMITTED') throw Object.assign(new Error('Only submitted bills can be approved'), { status: 409 });
        if (String(bill.createdBy ?? '') === user.id) throw Object.assign(new Error('Self-approval is not allowed'), { status: 403 });
        if (bill.payableId) throw Object.assign(new Error('Bill already has a payable'), { status: 409 });
        await checkMeasurementLimit(conn, user.companyId, bill.woId);
        const payableId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const now = new Date().toISOString();
        await conn.query(
          `INSERT INTO payables (id, companyId, sourceType, sourceId, sourceNo, partyType, partyId, partyName, projectId, departmentId,
                                 billDate, billAmount, taxAmount, retentionAmount, advanceRecovery, deductions, approvedAmount, netPayable, paidAmount,
                                 dueDate, scheduledDate, paymentTermId, paymentTermSnapshot, approvalStatus, holdFlag, cancelledFlag, createdBy, createdAt, updatedAt)
           VALUES (?, ?, 'CONTRACTOR_BILL', ?, ?, 'CONTRACTOR', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, NULL, ?, ?, 'PENDING', 0, 0, ?, ?, ?)`,
          [payableId, user.companyId, id, String(bill.billNo), bill.contractorId ?? null, String(bill.contractorName ?? ''),
           bill.projectId ?? null, bill.departmentId ?? null, String(bill.billDate), Number(bill.grossAmount ?? 0), Number(bill.taxAmount ?? 0),
           Number(bill.retentionAmount ?? 0), Number(bill.advanceRecovery ?? 0), Number(bill.deductions ?? 0),
           Number(bill.netPayable ?? 0), Number(bill.netPayable ?? 0), bill.dueDate ?? null, bill.paymentTermsId ?? null, bill.paymentTermSnapshot ?? null,
           user.id, now, now]
        );
        await conn.query(`UPDATE contractor_bills SET status = 'APPROVED', approvedBy = ?, approvedAt = ?, payableId = ?, updatedAt = ? WHERE id = ?`, [user.id, now, payableId, now, id]);
        return { status: 'APPROVED', payableId };
      }

      if (action === 'reject') {
        if (String(bill.status) !== 'SUBMITTED') throw Object.assign(new Error('Only submitted bills can be rejected'), { status: 409 });
        await conn.query(`UPDATE work_order_measurements SET billId = NULL WHERE billId = ? AND companyId = ?`, [id, user.companyId]);
        await conn.query(`UPDATE contractor_bills SET status = 'REJECTED', updatedAt = ? WHERE id = ?`, [new Date().toISOString(), id]);
        return { status: 'REJECTED' };
      }

      throw Object.assign(new Error('Unsupported action'), { status: 400 });
    });

    const { userId, userName } = await getAuditUser(request);
    await writeAuditLog({ action: 'UPDATE', entityType: 'contractor_bill', entityId: id, details: `Bill ${action}: ${result.status}`, userId, userName, ipAddress: getClientIp(request) });
    const [updated] = await d1Query('SELECT * FROM contractor_bills WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json({ ...updated, ...result });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return handleApiError(error);
  }
}

export const GET=tenantHandler(runGET)
export const PUT=tenantHandler(runPUT)
