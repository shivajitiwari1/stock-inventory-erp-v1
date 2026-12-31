import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Quotation comparison for one RFQ: every item line with each supplier's
 * quoted rate/amount, so the lowest offer per line is visible. Read-only.
 */
async function runGET(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'rfq', 'view');
    const { id } = await context.params;

    const [rfq] = await d1Query('SELECT id, docNo, title, status, projectId FROM rfqs WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!rfq) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const items = await d1Query('SELECT * FROM rfq_items WHERE rfqId = ? ORDER BY id', [id]);
    const quotations = await d1Query(
      `SELECT q.id, q.docNo, q.supplierName, q.status, q.totalAmount, q.quotationDate, q.validUntil
       FROM supplier_quotations q WHERE q.rfqId = ? AND q.companyId = ?
       ORDER BY q.totalAmount ASC`,
      [id, user.companyId]
    );
    const quotationItems = await d1Query(
      `SELECT i.id, i.quotationId, i.rfqItemId, i.productId, i.quantity, i.rate, i.taxPercent, i.amount
       FROM quotation_items i
       JOIN supplier_quotations q ON q.id = i.quotationId
       WHERE q.rfqId = ? AND q.companyId = ?`,
      [id, user.companyId]
    );

    return NextResponse.json({ rfq, items, quotations, quotationItems });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
