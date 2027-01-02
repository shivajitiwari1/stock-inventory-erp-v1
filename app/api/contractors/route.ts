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
    if (!String(body.name ?? '').trim()) return NextResponse.json({ error: 'Contractor name is required' }, { status: 400 });
    const id = `${Date.now()}${Math.random().toString(36).slice(2)}`;
    const now = new Date().toISOString();

    const code = body.code ? String(body.code).trim().toUpperCase() : null;
    if (code) {
      const dup = await d1Query('SELECT id FROM contractors WHERE companyId = ? AND code = ?', [user.companyId, code]);
      if (dup.length) return NextResponse.json({ error: 'Contractor code already exists' }, { status: 409 });
    }
    for (const [field, table] of [['projectId', 'projects'], ['departmentId', 'departments'], ['taxProfileId', 'tax_rates'], ['paymentTermsId', 'payment_terms']] as const) {
      const value = body[field];
      if (!value) continue;
      const found = await d1Query(`SELECT id FROM ${table} WHERE id = ? AND companyId = ?`, [String(value), user.companyId]);
      if (!found.length) return NextResponse.json({ error: `Unknown ${field} for this company` }, { status: 400 });
    }

    await d1Run(
      `INSERT INTO contractors (id, companyId, name, phone, role, company, createdAt, updatedAt, gstNo, panNo, sacCode,
                                code, category, email, state, address, taxProfileId, paymentTermsId, departmentId, projectId,
                                bankAccountName, bankAccountNo, bankIfsc, bankName, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
        body.sacCode ?? null,
        code,
        body.category ?? 'OTHER',
        body.email ?? null,
        body.state ?? null,
        body.address ?? null,
        body.taxProfileId ?? null,
        body.paymentTermsId ?? null,
        body.departmentId ?? null,
        body.projectId ?? null,
        body.bankAccountName ?? null,
        body.bankAccountNo ?? null,
        body.bankIfsc ?? null,
        body.bankName ?? null,
        body.status ?? 'ACTIVE',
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
