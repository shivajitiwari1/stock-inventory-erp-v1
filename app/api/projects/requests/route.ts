import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString, asDateString } from '@/lib/validation';
import { context as tenantContext } from '@/lib/controlDb';

const PENDING = ['REQUESTED', 'UNDER_REVIEW', 'QUOTATION_SENT', 'AWAITING_CUSTOMER_ACCEPTANCE', 'AWAITING_PAYMENT', 'PAYMENT_VERIFIED', 'APPROVED', 'PROVISIONING'];

/** Optional standard pricing from configuration - never hardcoded. */
const pricing = () => ({
  currency: 'INR',
  monthly: Number(process.env.PROJECT_PRICE_MONTHLY ?? 0) || null,
  annual: Number(process.env.PROJECT_PRICE_ANNUAL ?? 0) || null,
  oneTime: Number(process.env.PROJECT_PRICE_ONE_TIME ?? 0) || null,
  taxPercent: Number(process.env.PROJECT_PRICE_TAX_PERCENT ?? 0) || 0,
});

/** Company Admin: list own additional-project requests (company-scoped). */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'settings', 'view');
    const rows = await d1Query(
      `SELECT id, referenceNo, projectName, projectCode, projectType, location, status, billingCycle,
              currency, baseAmount, discountAmount, taxAmount, totalPayable, paymentStatus, quotationNotes,
              validUntil, subscriptionStart, subscriptionEnd, createdProjectId, rejectionReason,
              requestedByName, createdAt
       FROM project_requests WHERE companyId = ? ORDER BY createdAt DESC LIMIT 100`,
      [user.companyId]
    );
    const terms = tenantContext().terms;
    return NextResponse.json({ requests: rows, pricing: pricing(), limits: { included: 1, authorized: Math.max(1, Number(terms?.projectLimit ?? 1)) } });
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * Company Admin: raise an additional-project request.
 * Direct project creation is never allowed here - only a request that the
 * Super Admin prices and activates.
 */
async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'settings', 'add');
    const body = await request.json();

    const projectName = asString(body.projectName, 120) ?? '';
    const reason = asString(body.reason, 500) ?? '';
    if (projectName.trim().length < 2) return NextResponse.json({ error: 'Project name is required' }, { status: 400 });
    if (reason.trim().length < 5) return NextResponse.json({ error: 'A reason (at least 5 characters) is required' }, { status: 400 });
    const expectedStart = asDateString(body.expectedStart);
    const expectedEnd = asDateString(body.expectedEnd);
    if (expectedStart && expectedEnd && String(expectedEnd) < String(expectedStart)) {
      return NextResponse.json({ error: 'Expected end date cannot be before the start date' }, { status: 400 });
    }
    const requiredWarehouses = Math.min(20, Math.max(1, Math.floor(Number(body.requiredWarehouses) || 1)));

    const created = await withTransaction(async (conn) => {
      // Prevent duplicate pending requests for the same project name.
      const [dup] = await conn.query<RowDataPacket[]>(
        `SELECT id, referenceNo FROM project_requests WHERE companyId = ? AND lower(projectName) = lower(?) AND status IN (${PENDING.map(() => '?').join(',')}) LIMIT 1`,
        [user.companyId, projectName.trim(), ...PENDING]
      );
      if (dup[0]) throw Object.assign(new Error(`A pending request already exists for this project (${dup[0].referenceNo})`), { status: 409 });

      const id = `prjreq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const referenceNo = `PRJREQ-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(Date.now()).slice(-5)}`;
      await conn.query(
        `INSERT INTO project_requests
           (id, companyId, referenceNo, projectName, projectCode, projectType, location, address,
            expectedStart, expectedEnd, managerName, requiredWarehouses, reason, remarks,
            status, requestedBy, requestedByName)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'REQUESTED', ?, ?)`,
        [id, user.companyId, referenceNo, projectName.trim(), asString(body.projectCode, 40),
         asString(body.projectType, 40), asString(body.location, 120), asString(body.address, 300),
         expectedStart, expectedEnd, asString(body.managerName, 120), requiredWarehouses,
         reason.trim(), asString(body.remarks, 500), user.id, user.name]
      );
      const [row] = await conn.query<RowDataPacket[]>('SELECT * FROM project_requests WHERE id = ?', [id]);
      return row[0];
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const GET = tenantHandler(runGET);
export const POST = tenantHandler(runPOST);
