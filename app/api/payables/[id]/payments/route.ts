import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { withTransaction } from '@/lib/d1';
import { RowDataPacket } from '@/lib/sql-types';
import { getAuthUser, handleApiError } from '@/lib/rbac';
import { writeAuditLog, getAuditUser, getClientIp } from '@/lib/auditLog';
import { applyPayment } from '@/lib/accountsPayable';
import { computeInvoiceMatch } from '@/lib/supplierInvoiceMatch';
import { invoicePaymentBlockReason, invoicePayableLinkBlockReason } from '@/lib/supplierInvoiceControls';

type RouteContext = { params: Promise<{ id: string }> };

/** Record a (partial) payment: locks the bill, validates, appends history atomically. */
async function runPOST(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  try {
    const user = await getAuthUser(request);
    const body = await request.json();
    const amount = body.amount;
    const paidOn = String(body.paidOn ?? new Date().toISOString()).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) return NextResponse.json({ error: 'Valid payment date is required' }, { status: 400 });
    const mode = ['BANK', 'CASH', 'UPI', 'CHEQUE', 'NEFT', 'RTGS'].includes(String(body.mode)) ? String(body.mode) : 'BANK';

    const result = await withTransaction(async (conn) => {
      // Discover the immutable source identity before taking locks. For an
      // invoice-backed payable use the same lock order as invoice mark-paid:
      // invoice -> GRN -> payable. Recheck identity under the final row lock.
      const [sourceRows] = await conn.query<RowDataPacket[]>(
        'SELECT sourceType, sourceId FROM payables WHERE id = ? AND companyId = ?', [id, user.companyId]
      );
      const source = sourceRows[0];
      if (!source) throw Object.assign(new Error('Payable not found'), { status: 404 });
      let invoice: Record<string, unknown> | undefined;
      if (source.sourceType === 'SUPPLIER_INVOICE') {
        if (!source.sourceId) throw Object.assign(new Error('Linked supplier invoice is missing'), { status: 409 });
        const [invoices] = await conn.query<RowDataPacket[]>(
          'SELECT * FROM supplier_invoices WHERE id = ? AND companyId = ? FOR UPDATE', [source.sourceId, user.companyId]
        );
        invoice = invoices[0] as Record<string, unknown> | undefined;
        if (!invoice || invoice.status !== 'APPROVED') throw Object.assign(new Error('Linked supplier invoice must be approved'), { status: 409 });
        if (invoice.grnId) {
          await conn.query('SELECT id FROM grn_receipts WHERE id = ? AND companyId = ? FOR UPDATE', [invoice.grnId, user.companyId]);
        }
      }
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT id, netPayable, paidAmount, holdFlag, cancelledFlag, approvalStatus, sourceType, sourceId FROM payables WHERE id = ? AND companyId = ? FOR UPDATE',
        [id, user.companyId]
      );
      const bill = rows[0];
      if (!bill) throw Object.assign(new Error('Payable not found'), { status: 404 });
      if (bill.sourceType !== source.sourceType || (bill.sourceId ?? null) !== (source.sourceId ?? null)) {
        throw Object.assign(new Error('Payable source changed; retry after verifying the source.'), { status: 409 });
      }
      if (bill.sourceType === 'SUPPLIER_INVOICE') {
        const linkError = invoicePayableLinkBlockReason(invoice, bill);
        if (linkError) throw Object.assign(new Error(linkError), { status: 409 });
        const match = await computeInvoiceMatch(conn, user.companyId, String(bill.sourceId));
        const reason = invoicePaymentBlockReason(match.ok, bill);
        if (reason) throw Object.assign(new Error(reason), { status: 409 });
      }
      if (String(bill.approvalStatus ?? '') !== 'APPROVED') throw Object.assign(new Error('Only approved bills can be paid'), { status: 409 });
      let applied: { paidAmount: string; outstanding: string };
      try {
        applied = applyPayment({ netPayable: bill.netPayable as never, paidAmount: bill.paidAmount as never, holdFlag: bill.holdFlag, cancelledFlag: bill.cancelledFlag }, amount);
      } catch (e) {
        throw Object.assign(new Error((e as Error).message), { status: 409 });
      }
      const paymentId = `pp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      await conn.query(
        `INSERT INTO payable_payments (id, companyId, payableId, amount, mode, reference, paidOn, notes, createdBy, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [paymentId, user.companyId, id, amount, mode, body.reference ?? null, paidOn, body.notes ?? null, user.id, new Date().toISOString()]
      );
      await conn.query('UPDATE payables SET paidAmount = ?, updatedAt = ? WHERE id = ? AND companyId = ?', [applied.paidAmount, new Date().toISOString(), id, user.companyId]);
      // Keep the source document in step when its payable is fully settled.
      if (String(bill.sourceType ?? '') === 'SUPPLIER_INVOICE' && bill.sourceId && Number(applied.outstanding) <= 0) {
        await conn.query(`UPDATE supplier_invoices SET status = 'PAID' WHERE id = ? AND companyId = ? AND status = 'APPROVED'`, [String(bill.sourceId), user.companyId]);
      }
      return { paymentId, ...applied };
    });

    const { userId, userName } = await getAuditUser(request);
    await writeAuditLog({ action: 'UPDATE', entityType: 'payable', entityId: id, details: `Payment ${String(amount)}`, userId, userName, ipAddress: getClientIp(request) });
    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (error as Error).message }, { status });
    return handleApiError(error);
  }
}

export const POST=tenantHandler(runPOST)
