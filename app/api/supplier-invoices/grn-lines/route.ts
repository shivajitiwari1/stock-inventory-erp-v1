import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';
import { APPROVED_PO_STATUSES } from '@/lib/supplierInvoiceMatch';

/**
 * Billable lines for a GRN: accepted quantity, returns, quantity already
 * invoiced, remaining billable and the approved PO rate per product.
 * Used to prefill the supplier invoice form - the server still re-validates.
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'po', 'view');
    const grnId = String(request.nextUrl.searchParams.get('grnId') ?? '');
    if (!grnId) return NextResponse.json({ error: 'grnId is required' }, { status: 400 });

    const [grn] = await d1Query<Record<string, unknown>>(
      'SELECT id, docNo, status, supplierId, supplierName, poId FROM grn_receipts WHERE id = ? AND companyId = ?',
      [grnId, user.companyId]
    );
    if (!grn) return NextResponse.json({ error: 'GRN not found' }, { status: 404 });

    const editId = request.nextUrl.searchParams.get('invoiceId');
    if (editId) {
      requirePermission(user, 'po', 'edit');
      const [draft] = await d1Query<Record<string, unknown>>(
        "SELECT id FROM supplier_invoices WHERE id = ? AND companyId = ? AND grnId = ? AND status = 'DRAFT' AND createdBy = ?",
        [editId, user.companyId, grnId, user.id]
      );
      if (!draft) return NextResponse.json({ error: 'Draft not found for this GRN' }, { status: 404 });
    }

    // The invoice may link a PO explicitly; otherwise the GRN's PO applies.
    const requestedPoId = String(request.nextUrl.searchParams.get('poId') ?? '');
    const poId = requestedPoId || grn.poId;
    let po: Record<string, unknown> | null = null;
    if (poId) {
      [po] = await d1Query<Record<string, unknown>>(
        'SELECT id, docNo, status FROM purchase_orders WHERE id = ? AND companyId = ?',
        [poId, user.companyId]
      );
    }
    const poApproved = Boolean(po && APPROVED_PO_STATUSES.includes(String(po.status)));

    const grnLines = await d1Query<{ productId: string; productName: string; unit: string | null; accepted: string; returned: string }>(
      `SELECT productId, MAX(productName) AS productName, MAX(unit) AS unit,
              SUM(acceptedQty) AS accepted, SUM(COALESCE(returnedQty, 0)) AS returned
       FROM grn_items WHERE grnId = ? GROUP BY productId`,
      [grnId]
    );

    const invoicedRows = await d1Query<{ productId: string; invoiced: string }>(
      `SELECT sii.productId, SUM(sii.quantity) AS invoiced
       FROM supplier_invoice_items sii JOIN supplier_invoices si ON si.id = sii.invoiceId
       WHERE si.grnId = ? AND si.companyId = ? AND si.status NOT IN ('REJECTED', 'CANCELLED')${editId ? ' AND si.id <> ?' : ''}
       GROUP BY sii.productId`,
      [grnId, user.companyId, ...(editId ? [editId] : [])]
    );
    const invoiced = new Map(invoicedRows.map((r) => [r.productId, Number(r.invoiced)]));

    const poRates = new Map<string, { rate: number; tax: number }>();
    if (po && poApproved) {
      const poLines = await d1Query<{ productId: string; rate: string; taxPercent: string }>(
        'SELECT productId, rate, taxPercent FROM purchase_order_items WHERE poId = ?',
        [po.id]
      );
      for (const l of poLines) {
        const prev = poRates.get(l.productId);
        if (!prev) poRates.set(l.productId, { rate: Number(l.rate), tax: Number(l.taxPercent) });
      }
    }

    const lines = grnLines.map((l) => {
      const poLine = poRates.get(l.productId);
      const accepted = Number(l.accepted);
      const returned = Number(l.returned);
      const alreadyInvoiced = invoiced.get(l.productId) ?? 0;
      return {
        productId: l.productId,
        productName: l.productName,
        unit: l.unit ?? 'PCS',
        poRate: poLine ? Number(poLine.rate.toFixed(4)) : null,
        taxPercent: poLine ? Number(poLine.tax.toFixed(4)) : null,
        grnAcceptedQty: accepted,
        returnedQty: returned,
        previouslyInvoicedQty: alreadyInvoiced,
        remainingBillableQty: Math.max(0, accepted - returned - alreadyInvoiced),
      };
    });

    return NextResponse.json({
      grn: { id: grn.id, docNo: grn.docNo, status: grn.status, supplierId: grn.supplierId, supplierName: grn.supplierName },
      po: po ? { id: po.id, docNo: po.docNo, status: po.status, approved: poApproved } : null,
      lines,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET = tenantHandler(runGET);
