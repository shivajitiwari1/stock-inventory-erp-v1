import type { InvoiceMatch, Queryable } from './supplierInvoiceMatch';

/**
 * Shared final approval for the detail and central approval routes.
 * Caller must have locked the company-scoped invoice and GRN in the transaction,
 * checked maker/checker and completed the final approval step.
 */
export async function finalizeSupplierInvoiceApproval(
  conn: Queryable, companyId: string, invoice: Record<string, unknown>,
  approver: { id: string; name: string }, match: InvoiceMatch,
) {
  const id = String(invoice.id);
  if (invoice.status !== 'SUBMITTED' || !match.ok || match.invoiceId !== id) {
    throw Object.assign(new Error('Invoice must be submitted and matched before final approval'), { status: 409 });
  }
  const [existingRows] = await conn.query(
    "SELECT id FROM payables WHERE companyId = ? AND sourceType = 'SUPPLIER_INVOICE' AND sourceId = ? LIMIT 1 FOR UPDATE",
    [companyId, id]
  );
  const existing = (existingRows as Array<{ id: string }>)[0];
  const now = new Date().toISOString();
  const asDate = (value: unknown) => value instanceof Date ? value.toISOString().slice(0, 10) : typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
  let payableId = existing?.id;
  if (!payableId) {
    payableId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    // Preserve the canonical NUMERIC amounts (PG returns them as decimal strings).
    const net = String(invoice.totalAmount ?? 0);
    await conn.query(
      `INSERT INTO payables (id, companyId, sourceType, sourceId, sourceNo, partyType, partyId, partyName, projectId, departmentId,
         billDate, billAmount, taxAmount, retentionAmount, advanceRecovery, deductions, approvedAmount, netPayable, paidAmount,
         dueDate, scheduledDate, paymentTermId, paymentTermSnapshot, approvalStatus, holdFlag, cancelledFlag, notes, createdBy, createdAt, updatedAt)
       VALUES (?, ?, 'SUPPLIER_INVOICE', ?, ?, 'SUPPLIER', ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, 0, ?, NULL, ?, ?, 'APPROVED', 0, 0, ?, ?, ?, ?)`,
      [payableId, companyId, id, String(invoice.docNo ?? ''), invoice.supplierId ?? null, String(invoice.supplierName ?? ''),
        invoice.projectId ?? null, invoice.departmentId ?? null, asDate(invoice.invoiceDate) ?? now.slice(0, 10),
        String(invoice.subtotal ?? 0), String(invoice.taxAmount ?? 0), net, net, asDate(invoice.dueDate),
        invoice.paymentTermsId ?? null, invoice.paymentTermSnapshot ?? null, invoice.remarks ?? null, approver.id, now, now]
    );
  }
  const summary = JSON.stringify({ approvedBy: approver.name, at: now,
    lines: match.lines.map(l => ({ productId: l.productId, invoiceQty: l.invoiceQty, grnAcceptedQty: l.grnAcceptedQty, remainingBillableQty: l.remainingBillableQty, poRate: l.poRate, invoiceRate: l.invoiceRate, flags: l.flags })) });
  await conn.query("UPDATE supplier_invoices SET status = 'APPROVED', matchSummary = ?, payableId = ? WHERE id = ? AND companyId = ?",
    [summary, payableId, id, companyId]);
  return payableId;
}
