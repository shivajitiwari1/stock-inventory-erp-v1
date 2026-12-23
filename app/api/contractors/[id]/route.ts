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
    const [contractor] = await d1Query('SELECT * FROM contractors WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!contractor) {
      return NextResponse.json({ error: 'Contractor not found' }, { status: 404 });
    }
    return NextResponse.json(contractor);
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

    const [existing] = await d1Query<Record<string, unknown>>('SELECT * FROM contractors WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!existing) {
      return NextResponse.json({ error: 'Contractor not found' }, { status: 404 });
    }

    await d1Run(
      `UPDATE contractors SET name = ?, phone = ?, role = ?, company = ?, updatedAt = ?, gstNo = ?, panNo = ? WHERE id = ? AND companyId = ?`,
      [
        body.name ?? existing.name,
        body.phone ?? existing.phone,
        body.role ?? existing.role,
        body.company ?? existing.company,
        new Date().toISOString(),
        body.gstNo ?? existing.gstNo,
        body.panNo ?? existing.panNo,
        id,
        user.companyId,
      ]
    );

    const changes = diffFields(existing, body, ['name', 'phone', 'role', 'company', 'gstNo', 'panNo']);
    if (changes) {
      const { userId, userName } = await getAuditUser(request);
      const ipAddress = getClientIp(request);
      await writeAuditLog({ action: 'UPDATE', entityType: 'contractor', entityId: id, changes, userId, userName, ipAddress });
    }

    const [updated] = await d1Query('SELECT * FROM contractors WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json(updated);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to update contractor' }, { status: 500 });
  }
}

async function runDELETE(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const [existing] = await d1Query<Record<string, unknown>>('SELECT * FROM contractors WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!existing) {
      return NextResponse.json({ error: 'Contractor not found' }, { status: 404 });
    }

    const { userId, userName } = await getAuditUser(request);
    const ipAddress = getClientIp(request);
    await d1Run('DELETE FROM contractors WHERE id = ? AND companyId = ?', [id, user.companyId]);
    await writeAuditLog({ action: 'DELETE', entityType: 'contractor', entityId: id, details: String(existing.name), userId, userName, ipAddress });

    return NextResponse.json({ message: 'Contractor deleted successfully' });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to delete contractor' }, { status: 500 });
  }
}

export const GET=tenantHandler(runGET)
export const PUT=tenantHandler(runPUT)
export const DELETE=tenantHandler(runDELETE)
