import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from '@/lib/sql-types';
import { d1Query, withTransaction } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { asString } from '@/lib/validation';

type RouteContext = { params: Promise<{ id: string }> };

interface MatchLine {
  productId: string; productName: string; invoiceQty: number; invoiceRate: number;
  grnAcceptedQty: number | null; poRate: number | null;
  flags: string[];
}

/**
 * Detail with PO-GRN-Invoice matching:
 * - QTY_OVER_GRN  invoice quantity exceeds GRN accepted quantity
 * - RATE_DIFF     invoice rate differs from PO rate by more than 1%
 * - NO_GRN        no GRN linked, quantities cannot be matched
 */
async function runGET(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'po', 'view');
    const { id } = await context.params;

    const [header] = await d1Query<RowDataPacket>('SELECT * FROM supplier_invoices WHERE id = ? AND companyId = ?', [id, user.companyId]);
    if (!header) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const items = await d1Query<RowDataPacket>('SELECT * FROM supplier_invoice_items WHERE invoiceId = ? ORDER BY productName', [id]);

    const grnAccepted = new Map<string, number>();
    if (header.grnId) {
      const grnLines = await d1Query<RowDataPacket>(
        'SELECT productId, SUM(acceptedQty) AS accepted FROM grn_items WHERE grnId = ? GROUP BY productId', [header.grnId]
      );
      for (const g of grnLines) grnAccepted.set(g.productId, Number(g.accepted));
    }
    const poRates = new Map<string, number>();
    if (header.poId) {
      const poLines = await d1Query<RowDataPacket>('SELECT productId, rate FROM purchase_order_items WHERE poId = ?', [header.poId]);
      for (const p of poLines) poRates.set(p.productId, Number(p.rate));
    }

    const match: MatchLine[] = items.map((i) => {
      const flags: string[] = [];
      const invoiceQty = Number(i.quantity);
      const invoiceRate = Number(i.rate);
      const grnQty = header.grnId ? (grnAccepted.get(i.productId) ?? 0) : null;
      const poRate = poRates.get(i.productId) ?? null;
      if (grnQty === null) flags.push('NO_GRN');
      else if (invoiceQty > grnQty + 1e-9) flags.push('QTY_OVER_GRN');
      if (poRate !== null && poRate > 0 && Math.abs(invoiceRate - poRate) / poRate > 0.01) flags.push('RATE_DIFF');
      return { productId: i.productId, productName: i.productName, invoiceQty, invoiceRate, grnAcceptedQty: grnQty, poRate, flags };
    });

    return NextResponse.json({ ...header, items, match, matchOk: match.every((m) => m.flags.length === 0) });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Actions: { action: 'submit' | 'approve' | 'reject' | 'mark-paid', paymentRef?, comment? }. */
async function runPOST(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthUser(request);
    const { id } = await context.params;
    const body = await request.json();
    const action = asString(body.action, 20);

    const result = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT * FROM supplier_invoices WHERE id = ? AND companyId = ? FOR UPDATE', [id, user.companyId]);
      const doc = rows[0];
      if (!doc) throw Object.assign(new Error('Not found'), { status: 404 });

      if (action === 'submit') {
        requirePermission(user, 'po', 'edit');
        if (doc.status !== 'DRAFT') throw Object.assign(new Error('Only drafts can be submitted'), { status: 409 });
        await conn.query(`UPDATE supplier_invoices SET status = 'SUBMITTED' WHERE id = ?`, [id]);
        return { status: 'SUBMITTED' };
      }

      if (action === 'approve' || action === 'reject') {
        requirePermission(user, 'po', 'approve');
        if (doc.status !== 'SUBMITTED') throw Object.assign(new Error('Invoice is not awaiting approval'), { status: 409 });
        if (doc.createdBy === user.id) throw Object.assign(new Error('Self-approval is not allowed'), { status: 403 });
        const status = action === 'approve' ? 'APPROVED' : 'REJECTED';
        await conn.query('UPDATE supplier_invoices SET status = ? WHERE id = ?', [status, id]);
        return { status };
      }

      if (action === 'mark-paid') {
        requirePermission(user, 'po', 'approve');
        if (doc.status !== 'APPROVED') throw Object.assign(new Error('Invoice must be approved first'), { status: 409 });
        const paymentRef = asString(body.paymentRef, 100);
        if (!paymentRef) throw Object.assign(new Error('paymentRef is required'), { status: 400 });
        await conn.query(`UPDATE supplier_invoices SET status = 'PAID', paymentRef = ? WHERE id = ?`, [paymentRef, id]);
        return { status: 'PAID' };
      }

      throw Object.assign(new Error('Unknown action'), { status: 400 });
    });

    return NextResponse.json(result);
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status) return NextResponse.json({ error: (err as Error).message }, { status });
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
export const POST=tenantHandler(runPOST)
