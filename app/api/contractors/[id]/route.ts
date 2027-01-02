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
    if (body.name !== undefined && !String(body.name ?? '').trim()) return NextResponse.json({ error: 'Contractor name is required' }, { status: 400 });

    const [existing] = await d1Query<Record<string, unknown>>('SELECT * FROM contractors WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!existing) {
      return NextResponse.json({ error: 'Contractor not found' }, { status: 404 });
    }

    const code = body.code !== undefined ? (body.code ? String(body.code).trim().toUpperCase() : null) : existing.code;
    if (code && String(code) !== String(existing.code ?? '')) {
      const dup = await d1Query('SELECT id FROM contractors WHERE companyId = ? AND code = ? AND id <> ?', [user.companyId, String(code), id]);
      if (dup.length) return NextResponse.json({ error: 'Contractor code already exists' }, { status: 409 });
    }
    for (const [field, table] of [['projectId', 'projects'], ['departmentId', 'departments'], ['taxProfileId', 'tax_rates'], ['paymentTermsId', 'payment_terms']] as const) {
      const value = body[field];
      if (!value) continue;
      const found = await d1Query(`SELECT id FROM ${table} WHERE id = ? AND companyId = ?`, [String(value), user.companyId]);
      if (!found.length) return NextResponse.json({ error: `Unknown ${field} for this company` }, { status: 400 });
    }

    await d1Run(
      `UPDATE contractors SET name = ?, phone = ?, role = ?, company = ?, updatedAt = ?, gstNo = ?, panNo = ?, sacCode = ?,
              code = ?, category = ?, email = ?, state = ?, address = ?, taxProfileId = ?, paymentTermsId = ?, departmentId = ?, projectId = ?,
              bankAccountName = ?, bankAccountNo = ?, bankIfsc = ?, bankName = ?, status = ?
        WHERE id = ? AND companyId = ?`,
      [
        body.name ?? existing.name,
        body.phone ?? existing.phone,
        body.role ?? existing.role,
        body.company ?? existing.company,
        new Date().toISOString(),
        body.gstNo ?? existing.gstNo,
        body.panNo ?? existing.panNo,
        body.sacCode ?? existing.sacCode,
        code,
        body.category ?? existing.category,
        body.email ?? existing.email,
        body.state ?? existing.state,
        body.address ?? existing.address,
        body.taxProfileId ?? existing.taxProfileId,
        body.paymentTermsId ?? existing.paymentTermsId,
        body.departmentId ?? existing.departmentId,
        body.projectId ?? existing.projectId,
        body.bankAccountName ?? existing.bankAccountName,
        body.bankAccountNo ?? existing.bankAccountNo,
        body.bankIfsc ?? existing.bankIfsc,
        body.bankName ?? existing.bankName,
        body.status ?? existing.status,
        id,
        user.companyId,
      ]
    );

    const changes = diffFields(existing, body, ['name', 'phone', 'role', 'company', 'gstNo', 'panNo', 'sacCode', 'code', 'category', 'email', 'state', 'address', 'taxProfileId', 'paymentTermsId', 'departmentId', 'projectId', 'bankAccountName', 'bankAccountNo', 'bankIfsc', 'bankName', 'status']);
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
    const used = await usedBy('contractorId', id);
    if (used) return NextResponse.json({ error: `${existing.name} is used by ${used} and cannot be deleted. Set the status to Inactive instead.` }, { status: 409 });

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
