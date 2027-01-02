import { d1Query } from '@/lib/d1';
import { outstandingOf, statusOf, agingBucket } from '@/lib/accountsPayable';
import { toUnits, formatUnits } from '@/lib/gst';
import { creditsForPeriod, negate } from '@/lib/supplierCredit';

export type PaymentReportType = 'aging' | 'outstanding' | 'upcoming';

/** Shared AP report builder used by the JSON API and the Excel export. */
export async function buildPaymentReport(companyId: string, type: string, filters: { asOf?: string; projectId?: string; party?: string; partyType?: string }) {
  const asOf = filters.asOf && /^\d{4}-\d{2}-\d{2}$/.test(filters.asOf) ? filters.asOf : new Date().toISOString().slice(0, 10);
  const where: string[] = ['p.companyId = ?', 'p.cancelledFlag = 0'];
  const args: unknown[] = [companyId];
  if (filters.projectId) { where.push('p.projectId = ?'); args.push(filters.projectId); }
  if (filters.party) { where.push('p.partyName LIKE ?'); args.push(`%${filters.party}%`); }
  if (filters.partyType && ['SUPPLIER', 'CONTRACTOR'].includes(String(filters.partyType))) { where.push('p.partyType = ?'); args.push(filters.partyType); }
  const rows = await d1Query<Record<string, unknown>>(
    `SELECT p.id, p.partyName, p.partyType, p.sourceNo, p.projectId, p.billDate, p.dueDate, p.netPayable, p.paidAmount,
            p.holdFlag, p.cancelledFlag, p.approvalStatus, pr.name AS projectName
       FROM payables p LEFT JOIN projects pr ON pr.id = p.projectId
      WHERE ${where.join(' AND ')}
      ORDER BY p.dueDate NULLS LAST, p.partyName`,
    args
  );
  const open = rows
    .map((r): Record<string, unknown> & { outstanding: string; paymentStatus: string; aging: string } => ({ ...r, outstanding: outstandingOf(r as never), paymentStatus: statusOf(r as never, asOf), aging: agingBucket(r.dueDate as string | null, asOf) }))
    .filter((r) => Number(r.outstanding) > 0 && r.paymentStatus !== 'CANCELLED');

  if (type === 'aging') {
    const buckets: Record<string, { bucket: string; bills: number; amount: number }> = {};
    for (const r of open) {
      const b = buckets[String(r.aging)] ?? (buckets[String(r.aging)] = { bucket: String(r.aging), bills: 0, amount: 0 });
      b.bills += 1;
      b.amount += Number(r.outstanding);
    }
    const order = ['CURRENT', '1-30', '31-60', '61-90', '90+'];
    return { asOf, rows: order.map((k) => buckets[k] ?? { bucket: k, bills: 0, amount: 0 }), detail: open };
  }
  if (type === 'outstanding') {
    const byParty: Record<string, { partyName: string; partyType: string; bills: number; outstanding: number; overdue: number }> = {};
    for (const r of open) {
      const key = `${String(r.partyType)}:${String(r.partyName)}`;
      const row = byParty[key] ?? (byParty[key] = { partyName: String(r.partyName), partyType: String(r.partyType), bills: 0, outstanding: 0, overdue: 0 });
      row.bills += 1;
      row.outstanding += Number(r.outstanding);
      if (r.paymentStatus === 'OVERDUE') row.overdue += Number(r.outstanding);
    }
    return { asOf, rows: Object.values(byParty).sort((a, b) => b.outstanding - a.outstanding), detail: open };
  }
  const horizon = new Date(new Date(asOf).getTime() + 30 * 86400000).toISOString().slice(0, 10);
  const upcoming = open
    .filter((r) => r.dueDate && String(r.dueDate).slice(0, 10) <= horizon)
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
  return { asOf, rows: upcoming, detail: upcoming };
}

/** Contractor work-order register: BOQ commitment, billed RA totals, retention and paid amounts. */
export async function buildContractorRegister(companyId: string, filters: { projectId?: string; party?: string }) {
  const where: string[] = ['w.companyId = ?'];
  const args: unknown[] = [companyId];
  if (filters.projectId) { where.push('w.projectId = ?'); args.push(filters.projectId); }
  if (filters.party) { where.push('w.contractorName LIKE ?'); args.push(`%${filters.party}%`); }
  const rows = await d1Query<Record<string, unknown>>(
    `SELECT w.id, w.woNo, w.contractorName, w.status, w.boqTotal, p.name AS projectName,
            COALESCE(b.gross, 0) AS billedGross, COALESCE(b.retention, 0) AS retention, COALESCE(b.netBilled, 0) AS netBilled,
            COALESCE(paid.amount, 0) AS paidAmount
       FROM work_orders w
       LEFT JOIN projects p ON p.id = w.projectId
       LEFT JOIN (
         SELECT woId, SUM(grossAmount) AS gross, SUM(retentionAmount) AS retention, SUM(netPayable) AS netBilled
           FROM contractor_bills WHERE companyId = ? AND status = 'APPROVED' GROUP BY woId
       ) b ON b.woId = w.id
       LEFT JOIN (
         SELECT cb.woId, SUM(pp.amount) AS amount
           FROM contractor_bills cb JOIN payable_payments pp ON pp.payableId = cb.payableId
          WHERE cb.companyId = ? AND cb.status = 'APPROVED' GROUP BY cb.woId
       ) paid ON paid.woId = w.id
      WHERE ${where.join(' AND ')}
      ORDER BY w.woDate DESC`,
    [companyId, companyId, ...args]
  );
  return rows.map((r): Record<string, unknown> & { outstanding: string; unbilled: string } => ({
    ...r,
    outstanding: Math.max(Number(r.netBilled ?? 0) - Number(r.paidAmount ?? 0), 0).toFixed(2),
    unbilled: Math.max(Number(r.boqTotal ?? 0) - Number(r.billedGross ?? 0), 0).toFixed(2),
  }));
}

interface GstDocRow { docType: string; docNo: string; docDate: string | null; partyName: string | null; gstin: string | null; supplyType: string | null; taxableAmount: string; cgstAmount: string; sgstAmount: string; utgstAmount: string; igstAmount: string; totalAmount: string }

/**
 * GST summary built from real, non-draft invoice documents only
 * (supplier invoices, contractor RA bills, labour bills) - never from drafts.
 * Period: `from` .. `asOf` (defaults to the month of asOf).
 */
export async function buildGstSummary(companyId: string, filters: { asOf?: string; from?: string; projectId?: string; party?: string }) {
  const to = filters.asOf && /^\d{4}-\d{2}-\d{2}$/.test(filters.asOf) ? filters.asOf : new Date().toISOString().slice(0, 10);
  const from = filters.from && /^\d{4}-\d{2}-\d{2}$/.test(filters.from) ? filters.from : `${to.slice(0, 7)}-01`;

  const supplierWhere = ['i.companyId = ?', "i.status IN ('APPROVED','PAID')", 'COALESCE(i.invoiceDate, i.createdAt) BETWEEN ? AND ?'];
  const supplierArgs: unknown[] = [companyId, from, to];
  const contractorWhere = ['b.companyId = ?', "b.status = 'APPROVED'", 'b.billDate BETWEEN ? AND ?'];
  const contractorArgs: unknown[] = [companyId, from, to];
  const labourWhere = ['l.companyId = ?', "l.status = 'APPROVED'", 'l.billDate BETWEEN ? AND ?'];
  const labourArgs: unknown[] = [companyId, from, to];
  if (filters.projectId) {
    supplierWhere.push('i.projectId = ?'); supplierArgs.push(filters.projectId);
    contractorWhere.push('b.projectId = ?'); contractorArgs.push(filters.projectId);
    labourWhere.push('l.projectId = ?'); labourArgs.push(filters.projectId);
  }
  if (filters.party) {
    supplierWhere.push('i.supplierName LIKE ?'); supplierArgs.push(`%${filters.party}%`);
    contractorWhere.push('b.contractorName LIKE ?'); contractorArgs.push(`%${filters.party}%`);
    labourWhere.push('l.contractorName LIKE ?'); labourArgs.push(`%${filters.party}%`);
  }

  const supplierRows = await d1Query<GstDocRow>(
    `SELECT 'SUPPLIER_INVOICE' AS docType, i.docNo, i.invoiceDate AS docDate, i.supplierName AS partyName, s.gstNo AS gstin, i.supplyType,
            i.subtotal AS taxableAmount, i.cgstAmount, i.sgstAmount, i.utgstAmount, i.igstAmount, i.totalAmount
       FROM supplier_invoices i LEFT JOIN suppliers s ON s.id = i.supplierId
      WHERE ${supplierWhere.join(' AND ')}`,
    supplierArgs
  );
  const contractorRows = await d1Query<GstDocRow>(
    `SELECT 'CONTRACTOR_BILL' AS docType, b.billNo AS docNo, b.billDate AS docDate, b.contractorName AS partyName, c.gstNo AS gstin, b.supplyType,
            b.grossAmount AS taxableAmount, b.cgstAmount, b.sgstAmount, b.utgstAmount, b.igstAmount, (b.grossAmount + b.taxAmount) AS totalAmount
       FROM contractor_bills b LEFT JOIN contractors c ON c.id = b.contractorId
      WHERE ${contractorWhere.join(' AND ')}`,
    contractorArgs
  );
  const labourRows = await d1Query<GstDocRow>(
    `SELECT 'LABOUR_BILL' AS docType, l.docNo, l.billDate AS docDate, l.contractorName AS partyName, c.gstNo AS gstin, l.supplyType,
            l.grossAmount AS taxableAmount, l.cgstAmount, l.sgstAmount, l.utgstAmount, l.igstAmount, COALESCE(l.totalAmount, l.grossAmount + l.taxAmount) AS totalAmount
       FROM labour_bills l LEFT JOIN contractors c ON c.id = l.contractorId
      WHERE ${labourWhere.join(' AND ')}`,
    labourArgs
  );

  // Returned goods reverse the input GST of the invoice they were billed on.
  const creditRows: GstDocRow[] = (await creditsForPeriod(d1Query, companyId, { ...filters, from, to })).map((r) => ({
    docType: 'PURCHASE_RETURN', docNo: r.docNo, docDate: r.docDate, partyName: r.partyName, gstin: r.gstin, supplyType: r.supplyType,
    taxableAmount: negate(r.credit.taxable), cgstAmount: negate(r.credit.cgst), sgstAmount: negate(r.credit.sgst),
    utgstAmount: negate(r.credit.utgst), igstAmount: negate(r.credit.igst), totalAmount: negate(r.credit.total),
  }));

  const rows = [...supplierRows, ...contractorRows, ...labourRows, ...creditRows].sort((a, b) => String(a.docDate ?? '').localeCompare(String(b.docDate ?? '')) || String(a.docNo).localeCompare(String(b.docNo)));
  const totals = rows.reduce((acc, r) => {
    acc.taxable += toUnits(r.taxableAmount ?? 0);
    acc.cgst += toUnits(r.cgstAmount ?? 0);
    acc.sgst += toUnits(r.sgstAmount ?? 0);
    acc.utgst += toUnits(r.utgstAmount ?? 0);
    acc.igst += toUnits(r.igstAmount ?? 0);
    acc.total += toUnits(r.totalAmount ?? 0);
    return acc;
  }, { taxable: BigInt(0), cgst: BigInt(0), sgst: BigInt(0), utgst: BigInt(0), igst: BigInt(0), total: BigInt(0) });
  return {
    from, to,
    rows,
    totals: {
      documents: rows.length,
      taxableAmount: formatUnits(totals.taxable),
      cgstAmount: formatUnits(totals.cgst),
      sgstAmount: formatUnits(totals.sgst),
      utgstAmount: formatUnits(totals.utgst),
      igstAmount: formatUnits(totals.igst),
      totalTax: formatUnits(totals.cgst + totals.sgst + totals.utgst + totals.igst),
      totalAmount: formatUnits(totals.total),
    },
  };
}

/**
 * Labour cost report: approved labour bills and contractor RA bills per party
 * and project, with billed, paid and outstanding amounts from the payables ledger.
 */
export async function buildLabourCost(companyId: string, filters: { asOf?: string; projectId?: string; party?: string }) {
  const asOf = filters.asOf && /^\d{4}-\d{2}-\d{2}$/.test(filters.asOf) ? filters.asOf : new Date().toISOString().slice(0, 10);
  const outer: string[] = [];
  const outerArgs: unknown[] = [];
  if (filters.projectId) { outer.push('x.projectId = ?'); outerArgs.push(filters.projectId); }
  if (filters.party) { outer.push('x.partyName LIKE ?'); outerArgs.push(`%${filters.party}%`); }
  const rows = await d1Query<Record<string, unknown>>(
    `SELECT partyType, partyName, projectId, projectName,
            SUM(bills) AS bills, SUM(gross) AS grossAmount, SUM(tax) AS taxAmount, SUM(net) AS netAmount,
            SUM(paid) AS paidAmount, SUM(outstanding) AS outstandingAmount, MAX(lastBillDate) AS lastBillDate
       FROM (
         SELECT 'CONTRACTOR' AS partyType, b.contractorName AS partyName, b.projectId, p.name AS projectName, 1 AS bills,
                b.grossAmount AS gross, b.taxAmount AS tax, b.netPayable AS net,
                COALESCE(pp.paid, 0) AS paid, GREATEST(b.netPayable - COALESCE(pp.paid, 0), 0) AS outstanding, b.billDate AS lastBillDate
           FROM contractor_bills b
           LEFT JOIN projects p ON p.id = b.projectId
           LEFT JOIN (SELECT payableId, SUM(amount) AS paid FROM payable_payments GROUP BY payableId) pp ON pp.payableId = b.payableId
          WHERE b.companyId = ? AND b.status = 'APPROVED' AND b.billDate <= ?
         UNION ALL
         SELECT 'LABOUR' AS partyType, l.contractorName AS partyName, l.projectId, p.name AS projectName, 1 AS bills,
                l.grossAmount AS gross, l.taxAmount AS tax, l.netPayable AS net,
                COALESCE(pp.paid, 0) AS paid, GREATEST(l.netPayable - COALESCE(pp.paid, 0), 0) AS outstanding, l.billDate AS lastBillDate
           FROM labour_bills l
           LEFT JOIN projects p ON p.id = l.projectId
           LEFT JOIN (SELECT payableId, SUM(amount) AS paid FROM payable_payments GROUP BY payableId) pp ON pp.payableId = l.payableId
          WHERE l.companyId = ? AND l.status = 'APPROVED' AND l.billDate <= ?
       ) x
      ${outer.length ? `WHERE ${outer.join(' AND ')}` : ''}
      GROUP BY partyType, partyName, projectId, projectName
      ORDER BY SUM(net) DESC`,
    [companyId, asOf, companyId, asOf, ...outerArgs]
  );
  return rows.map((r): Record<string, unknown> => ({
    ...r,
    grossAmount: Number(r.grossAmount ?? 0).toFixed(2),
    taxAmount: Number(r.taxAmount ?? 0).toFixed(2),
    netAmount: Number(r.netAmount ?? 0).toFixed(2),
    paidAmount: Number(r.paidAmount ?? 0).toFixed(2),
    outstandingAmount: Number(r.outstandingAmount ?? 0).toFixed(2),
  }));
}
