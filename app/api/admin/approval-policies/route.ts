import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString } from '@/lib/validation';
import { newId } from '@/services/stockService';

/** Document types that support a configurable approval chain. */
const DOC_TYPES = ['MREQ', 'PR', 'PO', 'RFQ', 'SI', 'QI', 'COUNT', 'ADJ'] as const;

/** Known roles that can be required at an approval step. */
const KNOWN_ROLES = ['ADMIN', 'INVENTORY_MANAGER', 'STAFF', 'PROJECT_MANAGER', 'GM_PROJECT', 'STORE_MANAGER', 'QUALITY_INSPECTOR', 'FINANCE', 'AUDITOR', 'APPROVER'];

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'settings', 'view');
    if (user.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const rows = await d1Query<RowDataPacket>(
      'SELECT docType, stepNo, requiredRole, enabled FROM approval_policies WHERE companyId = ? ORDER BY docType, stepNo',
      [user.companyId]
    );
    const policies = Object.fromEntries(DOC_TYPES.map((t) => [t, rows.filter((r) => r.docType === t).map((r) => ({ stepNo: r.stepNo, requiredRole: r.requiredRole, enabled: r.enabled === 1 }))]));
    return NextResponse.json({ docTypes: DOC_TYPES, knownRoles: KNOWN_ROLES, policies });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Body: { docType, steps: [{ requiredRole }] } - replaces the chain atomically. */
async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'settings', 'edit');
    if (user.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await request.json();
    const docType = asString(body.docType, 30);
    if (!docType || !(DOC_TYPES as readonly string[]).includes(docType)) {
      return NextResponse.json({ error: 'Unknown document type' }, { status: 400 });
    }
    const rawSteps: unknown[] = Array.isArray(body.steps) ? body.steps : [];
    if (!rawSteps.length || rawSteps.length > 5) {
      return NextResponse.json({ error: 'Provide 1-5 approval steps' }, { status: 400 });
    }
    const steps: string[] = [];
    for (const raw of rawSteps) {
      const role = asString((raw as Record<string, unknown>).requiredRole, 50);
      if (!role || !KNOWN_ROLES.includes(role)) {
        return NextResponse.json({ error: `Unknown role: ${role ?? '(empty)'}` }, { status: 400 });
      }
      steps.push(role);
    }

    await withTransaction(async (conn) => {
      await conn.query('DELETE FROM approval_policies WHERE companyId = ? AND docType = ?', [user.companyId, docType]);
      let stepNo = 1;
      for (const role of steps) {
        await conn.query(
          'INSERT INTO approval_policies (id, companyId, docType, stepNo, requiredRole, enabled) VALUES (?, ?, ?, ?, ?, 1)',
          [newId('apol'), user.companyId, docType, stepNo++, role]
        );
      }
    });

    return NextResponse.json({ docType, steps });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
