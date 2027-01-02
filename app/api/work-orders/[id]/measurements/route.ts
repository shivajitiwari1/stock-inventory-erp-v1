import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { withTransaction } from '@/lib/d1';
import type { RowDataPacket } from '@/lib/sql-types';
import { getAuthUser, handleApiError } from '@/lib/rbac';
import { writeAuditLog, getAuditUser, getClientIp } from '@/lib/auditLog';
import { validateMeasurement } from '@/lib/workOrders';

type RouteContext = { params: Promise<{ id: string }> };

/** Enter and verify a work measurement (accepted quantity for a BOQ item). */
async function runPOST(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    const itemId = String(body.woItemId ?? '');

    const measuredOn = String(body.measuredOn ?? new Date().toISOString()).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(measuredOn)) return NextResponse.json({ error: 'Valid measurement date is required' }, { status: 400 });
    const measurementId = `wom_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const invalid = await withTransaction(async conn => {
      // Lock the same parent as bill generation before reading cumulative measurements.
      const [[wo]] = await conn.query<RowDataPacket[]>('SELECT status FROM work_orders WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      if (!wo) return NextResponse.json({ error: 'Work order not found' }, { status: 404 });
      if (!['APPROVED', 'IN_PROGRESS'].includes(wo.status)) {
        return NextResponse.json({ error: 'Measurements are only allowed on approved or in-progress work orders' }, { status: 409 });
      }
      const [[item]] = await conn.query<RowDataPacket[]>(
        `SELECT i.quantity, COALESCE(SUM(m.measuredQuantity), 0) AS measured
           FROM work_order_items i LEFT JOIN work_order_measurements m
             ON m.woItemId = i.id AND m.woId = i.woId AND m.companyId = i.companyId AND m.status = 'VERIFIED'
          WHERE i.id = ? AND i.woId = ? AND i.companyId = ? GROUP BY i.quantity`,
        [itemId, id, user.companyId]
      );
      if (!item) return NextResponse.json({ error: 'Unknown BOQ item for this work order' }, { status: 400 });
      try {
        validateMeasurement({ boqQuantity: item.quantity, alreadyMeasured: item.measured, newQuantity: body.measuredQuantity });
      } catch (e) {
        return NextResponse.json({ error: (e as Error).message }, { status: 400 });
      }
      await conn.query(
        `INSERT INTO work_order_measurements (id, companyId, woId, woItemId, measuredQuantity, measuredOn, remarks, status, verifiedBy, verifiedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'VERIFIED', ?, ?)`,
        [measurementId, user.companyId, id, itemId, String(body.measuredQuantity), measuredOn, body.remarks ?? null, user.id, new Date().toISOString()]
      );
    });
    if (invalid) return invalid;
    const { userId, userName } = await getAuditUser(request);
    await writeAuditLog({ action: 'CREATE', entityType: 'work_measurement', entityId: measurementId, details: `WO ${id} · ${String(body.measuredQuantity)}`, userId, userName, ipAddress: getClientIp(request) });
    return NextResponse.json({ ok: true, id: measurementId }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST=tenantHandler(runPOST)
