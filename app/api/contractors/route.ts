import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser } from '@/lib/rbac';
import { writeAuditLog, getAuditUser, getClientIp } from '@/lib/auditLog';

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const contractors = await d1Query('SELECT * FROM contractors WHERE companyId = ? ORDER BY createdAt DESC', [user.companyId]);
    return NextResponse.json(contractors);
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
    const id = `${Date.now()}${Math.random().toString(36).slice(2)}`;
    const now = new Date().toISOString();

    await d1Run(
      `INSERT INTO contractors (id, companyId, name, phone, role, company, createdAt, updatedAt, gstNo, panNo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        user.companyId,
        body.name,
        body.phone ?? null,
        body.role ?? null,
        body.company ?? '',
        now,
        now,
        body.gstNo ?? null,
        body.panNo ?? null,
      ]
    );

    const { userId, userName } = await getAuditUser(request);
    const ipAddress = getClientIp(request);
    await writeAuditLog({ action: 'CREATE', entityType: 'contractor', entityId: id, details: body.name, userId, userName, ipAddress });

    const [newContractor] = await d1Query('SELECT * FROM contractors WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json(newContractor, { status: 201 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return NextResponse.json({ error: 'Failed to create contractor' }, { status: 500 });
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
