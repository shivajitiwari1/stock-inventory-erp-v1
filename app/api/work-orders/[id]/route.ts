import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser, handleApiError } from '@/lib/rbac';
import { writeAuditLog, getAuditUser, getClientIp } from '@/lib/auditLog';
import { quantityByItem } from '@/lib/workOrders';

type RouteContext = { params: Promise<{ id: string }> };

async function runGET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const [wo] = await d1Query<Record<string, unknown>>('SELECT * FROM work_orders WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!wo) return NextResponse.json({ error: 'Work order not found' }, { status: 404 });
    const items = await d1Query<Record<string, unknown>>('SELECT * FROM work_order_items WHERE woId = ? AND companyId = ? ORDER BY lineNo', [id, user.companyId]);
    const measurements = await d1Query<Record<string, unknown>>('SELECT * FROM work_order_measurements WHERE woId = ? AND companyId = ? ORDER BY measuredOn DESC', [id, user.companyId]);
    const billItems = await d1Query<Record<string, unknown>>(
      `SELECT bi.* FROM contractor_bill_items bi JOIN contractor_bills b ON b.id = bi.billId
        WHERE b.woId = ? AND b.companyId = ? AND b.status IN ('SUBMITTED', 'APPROVED')`,
      [id, user.companyId]
    );
    const measured = quantityByItem(measurements.filter((m) => m.status === 'VERIFIED'), (m) => m.measuredQuantity as string);
    const billed = quantityByItem(billItems, (m) => m.quantity as string);
    return NextResponse.json({
      ...wo,
      items: items.map((it) => ({
        ...it,
        measuredQuantity: measured[String(it.id)] ?? '0',
        billedQuantity: billed[String(it.id)] ?? '0',
      })),
      measurements,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

async function runPUT(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    const [existing] = await d1Query<Record<string, unknown>>('SELECT * FROM work_orders WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!existing) return NextResponse.json({ error: 'Work order not found' }, { status: 404 });

    const action = String(body.action ?? '');
    const currentStatus = String(existing.status ?? 'DRAFT');
    let nextStatus = currentStatus;
    if (action === 'approve') {
      if (currentStatus !== 'DRAFT') return NextResponse.json({ error: 'Only draft work orders can be approved' }, { status: 409 });
      nextStatus = 'APPROVED';
    } else if (action === 'start') {
      if (currentStatus !== 'APPROVED') return NextResponse.json({ error: 'Only approved work orders can start' }, { status: 409 });
      nextStatus = 'IN_PROGRESS';
    } else if (action === 'complete') {
      if (!['APPROVED', 'IN_PROGRESS'].includes(currentStatus)) return NextResponse.json({ error: 'Work order cannot be completed from its current state' }, { status: 409 });
      nextStatus = 'COMPLETED';
    } else if (action === 'cancel') {
      if (currentStatus === 'COMPLETED') return NextResponse.json({ error: 'Completed work orders cannot be cancelled' }, { status: 409 });
      const [bills] = await d1Query<{ n: number }>(`SELECT COUNT(*) AS n FROM contractor_bills WHERE woId = ? AND companyId = ? AND status = 'APPROVED'`, [id, user.companyId]);
      if (Number(bills?.n ?? 0) > 0) return NextResponse.json({ error: 'Work order has approved bills and cannot be cancelled' }, { status: 409 });
      nextStatus = 'CANCELLED';
    } else {
      return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
    }

    await d1Run(
      `UPDATE work_orders SET status = ?, approvedBy = ?, approvedAt = ?, updatedAt = ? WHERE id = ? AND companyId = ?`,
      [nextStatus, action === 'approve' ? user.id : existing.approvedBy ?? null, action === 'approve' ? new Date().toISOString() : existing.approvedAt ?? null, new Date().toISOString(), id, user.companyId]
    );
    const { userId, userName } = await getAuditUser(request);
    await writeAuditLog({ action: 'UPDATE', entityType: 'work_order', entityId: id, changes: { status: { from: currentStatus, to: nextStatus } }, userId, userName, ipAddress: getClientIp(request) });
    const [updated] = await d1Query('SELECT * FROM work_orders WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET=tenantHandler(runGET)
export const PUT=tenantHandler(runPUT)
