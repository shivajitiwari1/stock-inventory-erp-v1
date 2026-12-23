import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser, handleApiError } from '@/lib/rbac';
import { writeAuditLog, diffFields, getAuditUser, getClientIp } from '@/lib/auditLog';
import { outstandingOf, statusOf } from '@/lib/accountsPayable';

type RouteContext = { params: Promise<{ id: string }> };

async function runGET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const [row] = await d1Query<Record<string, unknown>>('SELECT * FROM payables WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!row) return NextResponse.json({ error: 'Payable not found' }, { status: 404 });
    const payments = await d1Query('SELECT * FROM payable_payments WHERE payableId = ? AND companyId = ? ORDER BY paidOn DESC, createdAt DESC', [id, user.companyId]);
    return NextResponse.json({ ...row, outstanding: outstandingOf(row as never), paymentStatus: statusOf(row as never), payments });
  } catch (error) {
    return handleApiError(error);
  }
}

async function runPUT(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    const [existing] = await d1Query<Record<string, unknown>>('SELECT * FROM payables WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!existing) return NextResponse.json({ error: 'Payable not found' }, { status: 404 });
    if (existing.approvalStatus === 'APPROVED' && body.approvalStatus === 'PENDING') {
      return NextResponse.json({ error: 'Approved bills cannot be reset silently. Use an authorized correction.' }, { status: 409 });
    }

    const approvedAmount = body.approvedAmount !== undefined ? body.approvedAmount : existing.approvedAmount;
    const dueDate = body.dueDate !== undefined ? (body.dueDate ? String(body.dueDate).slice(0, 10) : null) : existing.dueDate;
    const scheduledDate = body.scheduledDate !== undefined ? (body.scheduledDate ? String(body.scheduledDate).slice(0, 10) : null) : existing.scheduledDate;
    const approvalStatus = body.approvalStatus ?? existing.approvalStatus;
    const holdFlag = body.holdFlag !== undefined ? (Number(body.holdFlag) === 1 ? 1 : 0) : Number(existing.holdFlag ?? 0);
    const cancelledFlag = body.cancelledFlag !== undefined ? (Number(body.cancelledFlag) === 1 ? 1 : 0) : Number(existing.cancelledFlag ?? 0);
    const notes = body.notes !== undefined ? body.notes : existing.notes;
    if (approvedAmount !== null && approvedAmount !== undefined && approvedAmount !== '' && (body.approvedAmount !== undefined || body.approvalStatus === 'APPROVED')) {
      // Approved amount changes require the bill to be unpaid (history stays intact).
      if (beyondPaid(existing, approvedAmount)) return NextResponse.json({ error: 'Approved amount cannot be below the amount already paid' }, { status: 409 });
    }

    await d1Run(
      `UPDATE payables SET approvedAmount = ?, dueDate = ?, scheduledDate = ?, approvalStatus = ?, holdFlag = ?, cancelledFlag = ?, notes = ?, updatedAt = ? WHERE id = ? AND companyId = ?`,
      [approvedAmount ?? null, dueDate, scheduledDate, approvalStatus, holdFlag, cancelledFlag, notes ?? null, new Date().toISOString(), id, user.companyId]
    );

    const changes = diffFields(existing, body, ['approvedAmount', 'dueDate', 'scheduledDate', 'approvalStatus', 'holdFlag', 'cancelledFlag', 'notes']);
    if (changes) {
      const { userId, userName } = await getAuditUser(request);
      await writeAuditLog({ action: 'UPDATE', entityType: 'payable', entityId: id, changes, userId, userName, ipAddress: getClientIp(request) });
    }
    const [updated] = await d1Query<Record<string, unknown>>('SELECT * FROM payables WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json({ ...updated, outstanding: outstandingOf(updated as never), paymentStatus: statusOf(updated as never) });
  } catch (error) {
    return handleApiError(error);
  }
}

function beyondPaid(existing: Record<string, unknown>, approvedAmount: unknown): boolean {
  const paid = Number(existing.paidAmount ?? 0);
  const net = Number(approvedAmount) - Number(existing.retentionAmount ?? 0) - Number(existing.advanceRecovery ?? 0) - Number(existing.deductions ?? 0);
  return Number.isFinite(net) && net < paid;
}

async function runDELETE(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const [existing] = await d1Query<Record<string, unknown>>('SELECT * FROM payables WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!existing) return NextResponse.json({ error: 'Payable not found' }, { status: 404 });
    const [paid] = await d1Query<{ n: number }>('SELECT COUNT(*) AS n FROM payable_payments WHERE payableId = ? AND companyId = ?', [id, user.companyId]);
    if (Number(paid?.n ?? 0) > 0) return NextResponse.json({ error: 'Payable has payments. Mark it cancelled instead of deleting.' }, { status: 409 });
    await d1Run('DELETE FROM payables WHERE id = ? AND companyId = ?', [id, user.companyId]);
    const { userId, userName } = await getAuditUser(request);
    await writeAuditLog({ action: 'DELETE', entityType: 'payable', entityId: id, details: String(existing.partyName), userId, userName, ipAddress: getClientIp(request) });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET=tenantHandler(runGET)
export const PUT=tenantHandler(runPUT)
export const DELETE=tenantHandler(runDELETE)
