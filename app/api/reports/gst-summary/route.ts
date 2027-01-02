import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString } from '@/lib/validation';
import { creditsForPeriod, negate } from '@/lib/supplierCredit';
import { formatPaise, toPaise } from '@/lib/accountsPayable';

/**
 * GST summary report (company-scoped).
 * Source of truth: supplier_invoices (posted/approved/paid) tax snapshots/amounts.
 * No floating-point accumulation: SQL numeric sums in DB; values returned as strings/numbers from DB.
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'reports', 'view');

    const sp = request.nextUrl.searchParams;
    const from = asString(sp.get('from'), 20);
    const to = asString(sp.get('to'), 20);
    const projectId = asString(sp.get('projectId'), 100);
    const status = asString(sp.get('status'), 30);

    const conditions: string[] = ["i.companyId = ?"]; 
    const params: (string | number)[] = [user.companyId];
    if (from) { conditions.push("COALESCE(i.invoiceDate, DATE(i.createdAt)) >= ?"); params.push(from); }
    if (to) { conditions.push("COALESCE(i.invoiceDate, DATE(i.createdAt)) <= ?"); params.push(to); }
    if (projectId) { conditions.push("i.projectId = ?"); params.push(projectId); }
    if (status) { conditions.push("i.status = ?"); params.push(status); }
    else { conditions.push("i.status IN ('APPROVED','PAID')"); }

    const where = `WHERE ${conditions.join(' AND ')}`;

    const rows = await d1Query<Record<string, unknown>>(
      `SELECT
          i.id, i.docNo, i.invoiceNo, i.invoiceDate, i.supplierName, i.supplierGstin,
          i.projectId, i.subtotal, i.taxAmount, i.cgstAmount, i.sgstAmount, i.utgstAmount, i.igstAmount, i.totalAmount,
          i.status, i.taxSnapshot, i.placeOfSupplyState
        FROM supplier_invoices i
        ${where}
        ORDER BY COALESCE(i.invoiceDate, i.createdAt) DESC, i.docNo DESC
        LIMIT 1000`,
      params
    );

    const totals = await d1Query<Record<string, unknown>>(
      `SELECT
          COUNT(*)::int AS invoiceCount,
          COALESCE(SUM(i.subtotal),0) AS taxableTotal,
          COALESCE(SUM(i.cgstAmount),0) AS cgstTotal,
          COALESCE(SUM(i.sgstAmount),0) AS sgstTotal,
          COALESCE(SUM(i.utgstAmount),0) AS utgstTotal,
          COALESCE(SUM(i.igstAmount),0) AS igstTotal,
          COALESCE(SUM(i.taxAmount),0) AS taxTotal,
          COALESCE(SUM(i.totalAmount),0) AS grossTotal
        FROM supplier_invoices i
        ${where}`,
      params
    );

    // Returned goods reverse the GST of the approved invoice they were billed on.
    const credits = status ? [] : await creditsForPeriod(d1Query, user.companyId, { from, to, projectId });
    const creditRows = credits.map((r) => ({
      id: r.docNo, docNo: r.docNo, invoiceNo: null, invoiceDate: r.docDate, supplierName: r.partyName, supplierGstin: r.gstin, projectId: r.projectId,
      subtotal: negate(r.credit.taxable), cgstAmount: negate(r.credit.cgst), sgstAmount: negate(r.credit.sgst), utgstAmount: negate(r.credit.utgst),
      igstAmount: negate(r.credit.igst), totalAmount: negate(r.credit.total),
      taxAmount: formatPaise(toPaise(r.credit.taxable) - toPaise(r.credit.total)), status: 'PURCHASE_RETURN',
    }));
    const net = { ...totals[0] };
    for (const [total, column] of [['taxableTotal', 'subtotal'], ['cgstTotal', 'cgstAmount'], ['sgstTotal', 'sgstAmount'], ['utgstTotal', 'utgstAmount'],
      ['igstTotal', 'igstAmount'], ['taxTotal', 'taxAmount'], ['grossTotal', 'totalAmount']] as const) {
      if (creditRows.length) net[total] = formatPaise(creditRows.reduce((sum, r) => sum + toPaise(r[column]), toPaise(Number(net[total] ?? 0).toFixed(2))));
    }

    return NextResponse.json({
      ok: true,
      filters: { from, to, projectId, status: status || 'APPROVED_AND_PAID' },
      totals: net,
      rows: [...creditRows, ...rows],
      note: 'GST summary is derived from supplier invoice tax snapshots/amounts. Intra-state: CGST+SGST or CGST+UTGST; Inter-state: IGST. By default only APPROVED and PAID invoices are included; pass status to filter explicitly. Purchase returns of invoiced goods appear as negative rows and reduce the totals.',
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET = tenantHandler(runGET);
