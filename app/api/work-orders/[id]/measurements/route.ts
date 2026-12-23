import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser, handleApiError } from '@/lib/rbac';
import { writeAuditLog, getAuditUser, getClientIp } from '@/lib/auditLog';
import { validateMeasurement, quantityByItem } from '@/lib/workOrders';

type RouteContext = { params: Promise<{ id: string }> };

/** Enter and verify a work measurement (accepted quantity for a BOQ item). */
async function runPOST(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    const [wo] = await d1Query<Record<string, unknown>>('SELECT id, status FROM work_orders WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!wo) return NextResponse.json({ error: 'Work order not found' }, { status: 404 });
    if (!['APPROVED', 'IN_PROGRESS'].includes(String(wo.status))) {
      return NextResponse.json({ error: 'Measurements are only allowed on approved or in-progress work orders' }, { status: 409 });
    }
    const itemId = String(body.woItemId ?? '');
    const [item] = await d1Query<Record<string, unknown>>('SELECT id, quantity FROM work_order_items WHERE id = ? AND woId = ? AND companyId = ?', [itemId, id, user.companyId]);
    if (!item) return NextResponse.json({ error: 'Unknown BOQ item for this work order' }, { status: 400 });

    const existing = await d1Query<{ measuredQuantity: string }>('SELECT measuredQuantity FROM work_order_measurements WHERE woItemId = ? AND companyId = ? AND status = ?', [itemId, user.companyId, 'VERIFIED']);
    const already = quantityByItem(existing, (r) => r.measuredQuantity);
    try {
      validateMeasurement({ boqQuantity: item.quantity as string, alreadyMeasured: already[itemId] ?? '0', newQuantity: body.measuredQuantity });
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }

    const measuredOn = String(body.measuredOn ?? new Date().toISOString()).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(measuredOn)) return NextResponse.json({ error: 'Valid measurement date is required' }, { status: 400 });
    const measurementId = `wom_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await d1Run(
      `INSERT INTO work_order_measurements (id, companyId, woId, woItemId, measuredQuantity, measuredOn, remarks, status, verifiedBy, verifiedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'VERIFIED', ?, ?)`,
      [measurementId, user.companyId, id, itemId, String(body.measuredQuantity), measuredOn, body.remarks ?? null, user.id, new Date().toISOString()]
    );
    const { userId, userName } = await getAuditUser(request);
    await writeAuditLog({ action: 'CREATE', entityType: 'work_measurement', entityId: measurementId, details: `WO ${id} · ${String(body.measuredQuantity)}`, userId, userName, ipAddress: getClientIp(request) });
    return NextResponse.json({ ok: true, id: measurementId }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST=tenantHandler(runPOST)
