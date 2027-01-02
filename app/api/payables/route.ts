import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser, handleApiError } from '@/lib/rbac';
import { writeAuditLog, getAuditUser, getClientIp } from '@/lib/auditLog';
import { netPayableOf, outstandingOf, refundDueOf, statusOf, agingBucket, summarize } from '@/lib/accountsPayable';
import { dueDateFor, paymentTermSnapshot } from '@/lib/paymentTerms';

async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const sp = request.nextUrl.searchParams;
    const rows = await d1Query<Record<string, unknown>>(
      `SELECT p.*, pr.name AS projectName, d.name AS departmentName
         FROM payables p
         LEFT JOIN projects pr ON pr.id = p.projectId
         LEFT JOIN departments d ON d.id = p.departmentId
        WHERE p.companyId = ?
        ORDER BY COALESCE(p.dueDate, p.billDate) ASC, p.createdAt DESC`,
      [user.companyId]
    );
    const withState = rows.map((r) => ({
      ...r,
      outstanding: outstandingOf(r as never),
      refundDue: refundDueOf(r as never),
      paymentStatus: statusOf(r as never),
      aging: agingBucket(r.dueDate as string | null),
    }));
    const statusFilter = sp.get('status');
    const filtered = statusFilter ? withState.filter((r) => r.paymentStatus === statusFilter) : withState;
    return NextResponse.json({ payables: filtered, summary: summarize(rows as never), counts: { total: withState.length } });
  } catch (error) {
    return handleApiError(error);
  }
}

async function runPOST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    const partyName = String(body.partyName ?? '').trim();
    const billDate = String(body.billDate ?? '').slice(0, 10);
    if (!partyName) return NextResponse.json({ error: 'Party name is required' }, { status: 400 });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(billDate)) return NextResponse.json({ error: 'Bill date is required (YYYY-MM-DD)' }, { status: 400 });

    // The form sends untouched optional amounts as blanks; blank means none.
    for (const key of ['taxAmount', 'retentionAmount', 'advanceRecovery', 'deductions']) {
      if (String(body[key] ?? '').trim() === '') body[key] = '0';
    }
    if (String(body.billAmount ?? '').trim() === '') return NextResponse.json({ error: 'Bill amount is required' }, { status: 400 });

    let netPayable: string;
    try {
      netPayable = netPayableOf(body);
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }

    let dueDate: string | null = body.dueDate ? String(body.dueDate).slice(0, 10) : null;
    let termSnapshot: string | null = null;
    let paymentTermId: string | null = null;
    if (body.paymentTermId) {
      const [term] = await d1Query<Record<string, unknown>>('SELECT * FROM payment_terms WHERE id = ? AND companyId = ?', [String(body.paymentTermId), user.companyId]);
      if (!term) return NextResponse.json({ error: 'Unknown payment term for this company' }, { status: 400 });
      paymentTermId = String(term.id);
      if (!dueDate) dueDate = dueDateFor(term as never, billDate);
      termSnapshot = JSON.stringify(paymentTermSnapshot(term as never, billDate));
    }

    if (body.projectId) {
      const proj = await d1Query('SELECT id FROM projects WHERE id = ? AND companyId = ?', [String(body.projectId), user.companyId]);
      if (!proj.length) return NextResponse.json({ error: 'Unknown project for this company' }, { status: 400 });
    }
    if (body.departmentId) {
      const dept = await d1Query('SELECT id FROM departments WHERE id = ? AND companyId = ?', [String(body.departmentId), user.companyId]);
      if (!dept.length) return NextResponse.json({ error: 'Unknown department for this company' }, { status: 400 });
    }

    const id = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const now = new Date().toISOString();
    try {
      await d1Run(
        `INSERT INTO payables (id, companyId, sourceType, sourceId, sourceNo, partyType, partyId, partyName, projectId, departmentId,
                               billDate, billAmount, taxAmount, retentionAmount, advanceRecovery, deductions, approvedAmount, netPayable, paidAmount,
                               dueDate, scheduledDate, paymentTermId, paymentTermSnapshot, approvalStatus, holdFlag, cancelledFlag, notes, createdBy, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, NULL, ?, ?, 'PENDING', 0, 0, ?, ?, ?, ?)`,
        [id, user.companyId, String(body.sourceType ?? 'MANUAL'), body.sourceId ?? null, body.sourceNo ?? null,
         String(body.partyType ?? 'SUPPLIER'), body.partyId ?? null, partyName, body.projectId ?? null, body.departmentId ?? null,
         billDate, Number(body.billAmount ?? 0), Number(body.taxAmount ?? 0), Number(body.retentionAmount ?? 0),
         Number(body.advanceRecovery ?? 0), Number(body.deductions ?? 0), body.approvedAmount != null && body.approvedAmount !== '' ? Number(body.approvedAmount) : null,
         Number(netPayable), dueDate, paymentTermId, termSnapshot, body.notes ?? null, user.id, now, now]
      );
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === '23505' || code === 'ER_DUP_ENTRY') return NextResponse.json({ error: 'A payable already exists for this source document' }, { status: 409 });
      throw e;
    }

    const { userId, userName } = await getAuditUser(request);
    await writeAuditLog({ action: 'CREATE', entityType: 'payable', entityId: id, details: `${partyName} ${netPayable}`, userId, userName, ipAddress: getClientIp(request) });
    const [row] = await d1Query('SELECT * FROM payables WHERE id = ? AND companyId = ?', [id, user.companyId]);
    return NextResponse.json({ ...row, outstanding: outstandingOf(row as never), paymentStatus: statusOf(row as never) }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
