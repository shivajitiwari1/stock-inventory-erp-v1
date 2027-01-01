import {tenantHandler} from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';

type Row = Record<string, unknown>;

/**
 * Read-only register reports over real, company-scoped data.
 * Kinds: purchase | dmr | valuation | supplier | gst-freight | project | contractor
 * Historical DMR values are labelled as historical and never treated as live stock.
 */
async function runGET(request: NextRequest, context: { params: Promise<{ kind: string }> }) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'reports', 'view');
    const { kind } = await context.params;
    const companyId = user.companyId;

    let rows: Row[] = [];
    let totals: Row = {};
    let note = '';

    switch (kind) {
      case 'purchase': {
        rows = await d1Query(
          `SELECT po.supplierName,
                  COUNT(DISTINCT po.id)                       AS poCount,
                  SUM(poi.orderedQty)                        AS orderedQty,
                  SUM(poi.receivedQty)                       AS receivedQty,
                  SUM(poi.acceptedQty)                       AS acceptedQty,
                  SUM(poi.orderedQty * poi.rate)             AS orderedValue
           FROM purchase_orders po
           JOIN purchase_order_items poi ON poi.poId = po.id
           WHERE po.companyId = ?
           GROUP BY po.supplierName ORDER BY orderedValue DESC`,
          [companyId]
        );
        const [t] = await d1Query<Row>(
          `SELECT COUNT(*) AS poCount, COALESCE(SUM(poi.orderedQty * poi.rate),0) AS orderedValue
           FROM purchase_orders po JOIN purchase_order_items poi ON poi.poId = po.id WHERE po.companyId = ?`,
          [companyId]
        );
        totals = t ?? {};
        break;
      }
      case 'dmr': {
        rows = await d1Query(
          `SELECT r.vendorRaw AS vendor, COUNT(*) AS lineCount, COUNT(DISTINCT r.legacyMrnNo) AS mrns,
                  COALESCE(SUM(r.qty),0) AS qty, COALESCE(SUM(r.billAmount),0) AS billTotal
           FROM dmr_import_rows r JOIN dmr_import_batches b ON b.id = r.batchId
           WHERE b.companyId = ?
           GROUP BY r.vendorRaw ORDER BY billTotal DESC LIMIT 500`,
          [companyId]
        );
        const [t] = await d1Query<Row>(
          `SELECT COUNT(*) AS lineCount, COUNT(DISTINCT r.legacyMrnNo) AS mrns, COALESCE(SUM(r.billAmount),0) AS billTotal
           FROM dmr_import_rows r JOIN dmr_import_batches b ON b.id = r.batchId WHERE b.companyId = ?`,
          [companyId]
        );
        totals = t ?? {};
        note = 'Historical DMR register only - not current stock or payable.';
        break;
      }
      case 'valuation': {
        rows = await d1Query(
          `SELECT p.name AS productName, p.unitType AS unit,
                  i.availableQuantity, i.reservedQuantity, i.damagedQuantity, i.lostQuantity, i.totalQuantity,
                  COALESCE(p.price, 0) AS unitPrice,
                  ROUND((i.totalQuantity * COALESCE(p.price, 0))::numeric, 2) AS totalValue
           FROM inventory i JOIN products p ON p.id = i.productId
           WHERE i.companyId = ? ORDER BY totalValue DESC`,
          [companyId]
        );
        const [t] = await d1Query<Row>(
          `SELECT COALESCE(SUM(i.totalQuantity * COALESCE(p.price,0)),0) AS totalValue, COUNT(*) AS lineCount
           FROM inventory i JOIN products p ON p.id = i.productId WHERE i.companyId = ?`,
          [companyId]
        );
        totals = t ?? {};
        note = 'Provisional valuation using product price; weighted-average costing is a planned upgrade.';
        break;
      }
      case 'supplier': {
        rows = await d1Query(
          `SELECT s.name AS supplier, s.status,
                  (SELECT COUNT(*) FROM purchase_orders po WHERE po.supplierId = s.id AND po.companyId = s.companyId) AS poCount,
                  (SELECT COUNT(*) FROM grn_receipts g WHERE g.supplierId = s.id AND g.companyId = s.companyId) AS grnCount,
                  (SELECT COALESCE(SUM(si.totalAmount),0) FROM supplier_invoices si WHERE si.supplierId = s.id AND si.companyId = s.companyId AND si.status <> 'CANCELLED') AS invoiceTotal
           FROM suppliers s WHERE s.companyId = ? ORDER BY invoiceTotal DESC`,
          [companyId]
        );
        totals = { suppliers: rows.length };
        break;
      }
      case 'gst-freight': {
        rows = await d1Query(
          `SELECT r.vendorRaw AS vendor, COUNT(*) AS lineCount,
                  COALESCE(SUM(r.amount),0) AS taxableAmount,
                  COALESCE(SUM(r.gstAmount),0) AS gstAmount,
                  COALESCE(SUM(r.cgstAmount),0) AS cgstAmount,
                  COALESCE(SUM(r.freightAmount),0) AS freightAmount,
                  COALESCE(SUM(r.billAmount),0) AS billAmount
           FROM dmr_import_rows r JOIN dmr_import_batches b ON b.id = r.batchId
           WHERE b.companyId = ?
           GROUP BY r.vendorRaw ORDER BY billAmount DESC LIMIT 500`,
          [companyId]
        );
        const [t] = await d1Query<Row>(
          `SELECT COALESCE(SUM(r.amount),0) AS taxableAmount, COALESCE(SUM(r.gstAmount),0) AS gstAmount,
                  COALESCE(SUM(r.cgstAmount),0) AS cgstAmount, COALESCE(SUM(r.freightAmount),0) AS freightAmount,
                  COALESCE(SUM(r.billAmount),0) AS billAmount
           FROM dmr_import_rows r JOIN dmr_import_batches b ON b.id = r.batchId WHERE b.companyId = ?`,
          [companyId]
        );
        totals = t ?? {};
        note = 'Raw recorded historical tax/freight columns preserved as-is - not a GST return.';
        break;
      }
      case 'project': {
        rows = await d1Query(
          `SELECT COALESCE(NULLIF(TRIM(si.purpose), ''), 'Unspecified') AS project,
                  COUNT(*) AS issueCount, SUM(si.quantity) AS issuedQty, SUM(COALESCE(si.returnedQty,0)) AS returnedQty,
                  SUM(si.quantity - COALESCE(si.returnedQty,0)) AS consumedQty
           FROM stock_issues si WHERE si.companyId = ?
           GROUP BY project ORDER BY consumedQty DESC`,
          [companyId]
        );
        const [t] = await d1Query<Row>(
          `SELECT COUNT(*) AS issueCount, SUM(quantity) AS issuedQty, SUM(COALESCE(returnedQty,0)) AS returnedQty,
                  SUM(quantity - COALESCE(returnedQty,0)) AS consumedQty
           FROM stock_issues WHERE companyId = ?`,
          [companyId]
        );
        totals = t ?? {};
        note = 'Grouped by the project/purpose text recorded on stock issues. Mixed units are line sums, not one stock quantity.';
        break;
      }
      case 'contractor': {
        rows = await d1Query(
          `SELECT contractorName AS contractor, COUNT(*) AS issueCount, SUM(quantity) AS issuedQty,
                  SUM(COALESCE(returnedQty,0)) AS returnedQty, SUM(quantity - COALESCE(returnedQty,0)) AS consumedQty
           FROM stock_issues WHERE companyId = ?
           GROUP BY contractorName ORDER BY consumedQty DESC`,
          [companyId]
        );
        const [t] = await d1Query<Row>(
          `SELECT COUNT(*) AS issueCount, SUM(quantity) AS issuedQty, SUM(COALESCE(returnedQty,0)) AS returnedQty,
                  SUM(quantity - COALESCE(returnedQty,0)) AS consumedQty
           FROM stock_issues WHERE companyId = ?`,
          [companyId]
        );
        totals = t ?? {};
        note = 'Consumed = issued − returned per contractor. Mixed units are line sums.';
        break;
      }
      default:
        return NextResponse.json({ error: 'Unknown report kind' }, { status: 404 });
    }

    return NextResponse.json({ kind, generatedAt: new Date().toISOString(), rows, totals, note });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET=tenantHandler(runGET)
