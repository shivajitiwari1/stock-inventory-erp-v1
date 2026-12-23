import { d1Query } from '@/lib/d1';
import { outstandingOf, statusOf, agingBucket } from '@/lib/accountsPayable';

export type PaymentReportType = 'aging' | 'outstanding' | 'upcoming';

/** Shared AP report builder used by the JSON API and the Excel export. */
export async function buildPaymentReport(companyId: string, type: string, filters: { asOf?: string; projectId?: string; party?: string }) {
  const asOf = filters.asOf && /^\d{4}-\d{2}-\d{2}$/.test(filters.asOf) ? filters.asOf : new Date().toISOString().slice(0, 10);
  const where: string[] = ['p.companyId = ?', 'p.cancelledFlag = 0'];
  const args: unknown[] = [companyId];
  if (filters.projectId) { where.push('p.projectId = ?'); args.push(filters.projectId); }
  if (filters.party) { where.push('p.partyName LIKE ?'); args.push(`%${filters.party}%`); }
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
