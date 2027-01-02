import { usedBy } from '@/lib/inUse';
import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';
import { writeAuditLog, diffFields, getAuditUser, getClientIp } from '@/lib/auditLog';

type RouteContext = { params: Promise<{ id: string }> };

async function runGET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const [supplier] = await d1Query('SELECT * FROM suppliers WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!supplier) {
      return NextResponse.json({ error: 'Supplier not found' }, { status: 404 });
    }
    return NextResponse.json(supplier);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

async function runPUT(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    if (body.name !== undefined && !String(body.name ?? '').trim()) return NextResponse.json({ error: 'Supplier name is required' }, { status: 400 });

    const [existing] = await d1Query<Record<string, unknown>>('SELECT * FROM suppliers WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!existing) {
      return NextResponse.json({ error: 'Supplier not found' }, { status: 404 });
    }

    await d1Run(
      `UPDATE suppliers SET name = ?, email = ?, phone = ?, address = ?, city = ?, country = ?, state = ?, status = ?, gstNo = ?, panNo = ?, companyType = ?, goodType = ? WHERE id = ? AND companyId = ?`,
      [
        body.name ?? existing.name,
        body.email ?? existing.email,
        body.phone ?? existing.phone,
        body.address ?? existing.address,
        body.city ?? existing.city,
        body.country ?? existing.country,
        body.state ?? existing.state,
        body.status ?? existing.status,
        body.gstNo ?? existing.gstNo,
        body.panNo ?? existing.panNo,
        body.companyType ?? existing.companyType,
        body.goodType ?? existing.goodType,
        id,
        user.companyId,
      ]
    );

    const changes = diffFields(existing, body, ['name', 'email', 'phone', 'address', 'city', 'country', 'state', 'status', 'gstNo', 'panNo', 'companyType', 'goodType']);
    if (changes) {
      const { userId, userName } = await getAuditUser(request);
      const ipAddress = getClientIp(request);
      await writeAuditLog({ action: 'UPDATE', entityType: 'supplier', entityId: id, changes, userId, userName, ipAddress });
    }
    const [updated] = await d1Query('SELECT * FROM suppliers WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json(updated);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to update supplier' }, { status: 500 });
  }
}

async function runDELETE(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const [existing] = await d1Query<Record<string, unknown>>('SELECT * FROM suppliers WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!existing) {
      return NextResponse.json({ error: 'Supplier not found' }, { status: 404 });
    }
    const used = await usedBy('supplierId', id);
    if (used) return NextResponse.json({ error: `${existing.name} is used by ${used} and cannot be deleted. Set the status to Inactive instead.` }, { status: 409 });

    const { userId, userName } = await getAuditUser(request);
    const ipAddress = getClientIp(request);
    await d1Run('DELETE FROM suppliers WHERE id = ? AND companyId = ?', [id, user.companyId]);
    await writeAuditLog({ action: 'DELETE', entityType: 'supplier', entityId: id, details: String(existing.name), userId, userName, ipAddress });
    return NextResponse.json({ message: 'Supplier deleted successfully' });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to delete supplier' }, { status: 500 });
  }
}

export const GET=tenantHandler(runGET)
export const PUT=tenantHandler(runPUT)
export const DELETE=tenantHandler(runDELETE)
