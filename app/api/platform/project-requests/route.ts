import { NextRequest, NextResponse } from 'next/server';
import { platformActor, csrf } from '@/lib/session';
import { check, query, failure, audit, tenantDB } from '@/lib/controlDb';

type Queryable = { query: (sql: string, params?: unknown[]) => Promise<[unknown, unknown]> };

async function rows<T = Record<string, unknown>>(db: Queryable, sql: string, params: unknown[] = []): Promise<T[]> {
  const [r] = await db.query(sql, params);
  return r as T[];
}

async function tenantFor(companyId: string) {
  check(/^[A-Za-z0-9_-]{1,80}$/.test(companyId), 'companyId is required', 400);
  const [reg] = await query<{ namespace: string }>('select namespace from registry where companyId = ?', [companyId]);
  check(reg, 'Company not found', 404);
  return tenantDB(companyId, reg.namespace);
}

/** Super Admin: list project requests and projects of one existing company. */
export async function GET(r: NextRequest) {
  try {
    const actor = await platformActor(r);
    const companyId = String(r.nextUrl.searchParams.get('companyId') ?? '');
    if (!companyId) {
      const companies = await query(
        'select c.id, c.name, c.code, c.status from companies c join registry r on r.companyId = c.id order by c.name'
      );
      return NextResponse.json({ companies, actor: actor.name || actor.email, csrf: csrf(actor.digest) });
    }
    const db = await tenantFor(companyId);
    const requests = await rows(db,
      `SELECT id, referenceNo, projectName, projectCode, status, billingCycle, currency, baseAmount, discountAmount,
              taxPercent, taxAmount, totalPayable, paymentStatus, paymentReference, quotationNotes, validUntil,
              createdProjectId, subscriptionStart, subscriptionEnd, rejectionReason, requestedByName, createdAt
       FROM project_requests WHERE companyId = ? ORDER BY createdAt DESC LIMIT 200`, [companyId]);
    const projects = await rows(db,
      `SELECT id, code, name, status, isDefault, projectType, managerName, startDate, endDate, suspendedAt
       FROM projects WHERE companyId = ? ORDER BY isDefault DESC, name`, [companyId]);
    return NextResponse.json({ requests, projects, csrf: csrf(actor.digest) });
  } catch (e) {
    return failure(e);
  }
}

/**
 * Super Admin actions on a project request:
 * review | quote | reject | verify-payment | activate.
 * Runs inside the selected company's tenant schema - never creates a new tenant.
 */
export async function POST(r: NextRequest) {
  let actorId = 'anonymous';
  let action = 'write';
  let companyId: string | null = null;
  try {
    const actor = await platformActor(r);
    actorId = actor.id;
    const body = await r.json();
    companyId = String(body.companyId ?? '');
    action = String(body.action ?? '');
    const requestId = String(body.requestId ?? '');
    check(/^[A-Za-z0-9_-]{1,80}$/.test(requestId), 'requestId is required', 400);

    const db = await tenantFor(companyId);
    const conn = await db.getConnection();
    let result: Record<string, unknown> = {};
    try {
      await conn.beginTransaction();
      const [reqRows] = await conn.query(
        'SELECT * FROM project_requests WHERE id = ? AND companyId = ? FOR UPDATE', [requestId, companyId]);
      const req = (reqRows as Record<string, unknown>[])[0];
      check(req, 'Request not found', 404);
      const status = String(req.status);

      if (action === 'review') {
        check(['REQUESTED', 'UNDER_REVIEW'].includes(status), 'Request is not reviewable', 409);
        await conn.query(`UPDATE project_requests SET status = 'UNDER_REVIEW' WHERE id = ?`, [requestId]);
        result = { status: 'UNDER_REVIEW' };
      } else if (action === 'quote') {
        check(['REQUESTED', 'UNDER_REVIEW', 'QUOTATION_SENT'].includes(status), 'Request cannot be quoted in its current state', 409);
        const cycle = ['MONTHLY', 'ANNUAL', 'ONE_TIME'].includes(String(body.billingCycle)) ? String(body.billingCycle) : 'MONTHLY';
        const base = Math.max(0, Number(body.baseAmount) || 0);
        const discount = Math.min(base, Math.max(0, Number(body.discountAmount) || 0));
        const taxPercent = Math.min(100, Math.max(0, Number(body.taxPercent) || 0));
        const taxAmount = Math.round((base - discount) * taxPercent) / 100;
        const totalPayable = Math.round((base - discount + taxAmount) * 100) / 100;
        const validUntil = /^\d{4}-\d{2}-\d{2}$/.test(String(body.validUntil ?? '')) ? String(body.validUntil) : null;
        await conn.query(
          `UPDATE project_requests SET status = 'QUOTATION_SENT', billingCycle = ?, baseAmount = ?, discountAmount = ?,
             taxPercent = ?, taxAmount = ?, totalPayable = ?, quotationNotes = ?, validUntil = ?
           WHERE id = ?`,
          [cycle, base, discount, taxPercent, taxAmount, totalPayable, String(body.quotationNotes ?? '').slice(0, 1000) || null, validUntil, requestId]
        );
        result = { status: 'QUOTATION_SENT', base, discount, taxPercent, taxAmount, totalPayable };
      } else if (action === 'reject') {
        const reason = String(body.reason ?? '').trim();
        check(reason.length >= 3, 'A rejection reason is required', 400);
        check(!['ACTIVE'].includes(status), 'An active project request cannot be rejected', 409);
        await conn.query(`UPDATE project_requests SET status = 'REJECTED', rejectedBy = ?, rejectedAt = NOW(), rejectionReason = ? WHERE id = ?`,
          [actorId, reason.slice(0, 500), requestId]);
        result = { status: 'REJECTED' };
      } else if (action === 'verify-payment') {
        check(['QUOTATION_SENT', 'AWAITING_CUSTOMER_ACCEPTANCE', 'AWAITING_PAYMENT'].includes(status), 'Nothing is payable yet', 409);
        check(req.customerAcceptedAt, 'The customer must accept the charges first', 409);
        const ref = String(body.paymentReference ?? '').trim();
        check(ref.length >= 2, 'A payment reference is required', 400);
        await conn.query(
          `UPDATE project_requests SET status = 'PAYMENT_VERIFIED', paymentStatus = 'VERIFIED', paymentReference = ?,
             paymentVerifiedBy = ?, paymentVerifiedAt = NOW()
           WHERE id = ?`, [ref.slice(0, 120), actorId, requestId]);
        result = { status: 'PAYMENT_VERIFIED' };
      } else if (action === 'activate') {
        check(['PAYMENT_VERIFIED', 'APPROVED'].includes(status), 'Payment must be verified before activation', 409);
        if (req.createdProjectId) {
          result = { status, projectId: req.createdProjectId, alreadyActive: true };
        } else {
          const projectId = `prj_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
          const baseCode = String(req.projectCode || `PRJ-${String(Date.now()).slice(-6)}`).slice(0, 30).toUpperCase();
          const [dup] = await rows<{ id: string }>(conn, 'SELECT id FROM projects WHERE companyId = ? AND code = ?', [companyId, baseCode]);
          const code = dup ? `${baseCode}-${String(Date.now()).slice(-4)}` : baseCode;
          const start = /^\d{4}-\d{2}-\d{2}$/.test(String(body.subscriptionStart ?? '')) ? String(body.subscriptionStart) : new Date().toISOString().slice(0, 10);
          const cycle = String(req.billingCycle ?? 'MONTHLY');
          const end = /^\d{4}-\d{2}-\d{2}$/.test(String(body.subscriptionEnd ?? ''))
            ? String(body.subscriptionEnd)
            : (() => {
                const d = new Date(start + 'T00:00:00Z');
                if (cycle === 'ANNUAL') d.setUTCFullYear(d.getUTCFullYear() + 1);
                else if (cycle === 'MONTHLY') d.setUTCMonth(d.getUTCMonth() + 1);
                else return null;
                return d.toISOString().slice(0, 10);
              })();
          await conn.query(
            `INSERT INTO projects (id, companyId, code, name, status, projectType, managerName, startDate, endDate, isDefault)
             VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, 0)`,
            [projectId, companyId, code, String(req.projectName), req.projectType ?? null, req.managerName ?? null, start, end]
          );
          await conn.query(
            `INSERT INTO project_billing
               (id, companyId, requestId, projectId, projectName, billingPeriod, currency, baseCharge, discountAmount,
                taxPercent, taxAmount, totalPayable, paymentStatus, paymentReference, paymentVerifiedBy, paymentVerifiedAt,
                subscriptionStart, subscriptionEnd)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'VERIFIED', ?, ?, NOW(), ?, ?)`,
            [`pbil_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, companyId, requestId, projectId, String(req.projectName),
             cycle, String(req.currency ?? 'INR'), req.baseAmount ?? 0, req.discountAmount ?? 0, req.taxPercent ?? 0,
             req.taxAmount ?? 0, req.totalPayable ?? 0, req.paymentReference ?? null, actorId, start, end]
          );
          await conn.query(
            `UPDATE project_requests SET status = 'ACTIVE', createdProjectId = ?, approvedBy = ?, approvedAt = NOW(),
               subscriptionStart = ?, subscriptionEnd = ? WHERE id = ?`,
            [projectId, actorId, start, end, requestId]
          );
          result = { status: 'ACTIVE', projectId, code, subscriptionStart: start, subscriptionEnd: end };
        }
      } else if (action === 'accept-charges') {
        // Super Admin may record the customer's acceptance after an explicit confirmation.
        check(status === 'QUOTATION_SENT', 'There is no quotation to accept', 409);
        await conn.query(`UPDATE project_requests SET status = 'AWAITING_PAYMENT', customerAcceptedAt = NOW() WHERE id = ?`, [requestId]);
        result = { status: 'AWAITING_PAYMENT' };
      } else {
        check(false, 'Unknown action', 400);
      }
      await conn.commit();
    } catch (e) {
      await conn.rollback().catch(() => {});
      throw e;
    } finally {
      conn.release();
    }
    await audit(actorId, `project.${action}`, companyId, '', { requestId });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    await audit(actorId, `project.${action}`, companyId, '', {}, 'DENIED').catch(() => {});
    return failure(e);
  }
}
