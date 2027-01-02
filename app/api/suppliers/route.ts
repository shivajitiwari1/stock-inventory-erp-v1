import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';
import { writeAuditLog, getAuditUser, getClientIp } from '@/lib/auditLog';

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const suppliers = await d1Query('SELECT * FROM suppliers WHERE companyId = ? ORDER BY createdAt DESC', [user.companyId]);
    return NextResponse.json(suppliers);
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    if (!String(body.name ?? '').trim()) return NextResponse.json({ error: 'Supplier name is required' }, { status: 400 });
    const id = `${Date.now()}${Math.random().toString(36).slice(2)}`;
    const createdAt = new Date().toISOString();

    await d1Run(
      `INSERT INTO suppliers (id, companyId, name, email, phone, address, city, country, state, status, createdAt, gstNo, panNo, companyType, goodType)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        user.companyId,
        body.name,
        body.email ?? null,
        body.phone ?? null,
        body.address ?? null,
        body.city ?? null,
        body.country ?? null,
        body.state ?? null,
        body.status ?? 'active',
        createdAt,
        body.gstNo ?? null,
        body.panNo ?? null,
        body.companyType ?? null,
        body.goodType ?? null,
      ]
    );

    const [newSupplier] = await d1Query('SELECT * FROM suppliers WHERE id = ? AND companyId = ?', [id, user.companyId]);
    const { userId, userName } = await getAuditUser(request);
    const ipAddress = getClientIp(request);
    await writeAuditLog({ action: 'CREATE', entityType: 'supplier', entityId: id, details: body.name, userId, userName, ipAddress });
    return NextResponse.json(newSupplier, { status: 201 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to create supplier' }, { status: 500 });
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
