import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';

/**
 * Project-wise operational metrics.
 * ?projectId= filters on the document/warehouse project reference; without it
 * the company-wide totals are returned. Every query is company-scoped and a
 * failing module returns null instead of breaking the dashboard.
 *
 * Metrics keep commitments, invoiced value and physical stock separate so
 * nothing is double counted:
 * - purchaseCommitment: ordered qty x PO rate (not yet a liability)
 * - supplierInvoiceValue: actual invoiced value
 * - inventory: physical stock value at current balances
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'dashboard', 'view');
    const projectId = String(request.nextUrl.searchParams.get('projectId') ?? '');
    const has = (v: string) => Boolean(v);
    const pf = has(projectId) ? ' AND projectId = ?' : '';
    const pp = has(projectId) ? [projectId] : [];

    const safe = async <T>(fn: () => Promise<T>): Promise<T | null> => { try { return await fn(); } catch { return null; } };

    const stock = await safe(async () => {
      const [row] = await d1Query<{ available: number; reserved: number; items: number }>(
        `SELECT COALESCE(SUM(i.availableQuantity), 0) AS available, COALESCE(SUM(i.reservedQuantity), 0) AS reserved, COUNT(*) AS items
         FROM inventory i JOIN warehouses w ON w.id = i.warehouseId
         WHERE i.companyId = ?${has(projectId) ? ' AND w.projectId = ?' : ''}`,
        [user.companyId, ...pp]
      );
      return { available: Number(row?.available ?? 0), reserved: Number(row?.reserved ?? 0), items: Number(row?.items ?? 0) };
    });

    const lowStock = await safe(async () => {
      const [row] = await d1Query<{ n: number }>(
        `SELECT COUNT(*) AS n FROM inventory i JOIN warehouses w ON w.id = i.warehouseId JOIN products p ON p.id = i.productId
         WHERE i.companyId = ? AND i.availableQuantity <= COALESCE(p.minQuantity, 0)${has(projectId) ? ' AND w.projectId = ?' : ''}`,
        [user.companyId, ...pp]
      );
      return Number(row?.n ?? 0);
    });

    const purchaseOrders = await safe(async () => {
      const [row] = await d1Query<{ docs: number; commitment: number }>(
        `SELECT COUNT(DISTINCT po.id) AS docs, COALESCE(SUM(pi.orderedQty * pi.rate), 0) AS commitment
         FROM purchase_orders po LEFT JOIN purchase_order_items pi ON pi.poId = po.id
         WHERE po.companyId = ? AND po.status NOT IN ('CANCELLED', 'REJECTED')${has(projectId) ? ' AND po.projectId = ?' : ''}`,
        [user.companyId, ...pp]
      );
      return { documents: Number(row?.docs ?? 0), commitment: Number(row?.commitment ?? 0) };
    });

    const materialReceived = await safe(async () => {
      const [row] = await d1Query<{ qty: number }>(
        `SELECT COALESCE(SUM(gi.acceptedQty), 0) AS qty FROM grn_items gi JOIN grn_receipts g ON g.id = gi.grnId
         WHERE g.companyId = ? AND g.status = 'POSTED'${has(projectId) ? ' AND g.projectId = ?' : ''}`,
        [user.companyId, ...pp]
      );
      return Number(row?.qty ?? 0);
    });

    const materialIssued = await safe(async () => {
      const [row] = await d1Query<{ qty: number }>(
        `SELECT COALESCE(SUM(quantity), 0) AS qty FROM stock_issues WHERE companyId = ?${has(projectId) ? ' AND projectId = ?' : ''}`,
        [user.companyId, ...pp]
      );
      return Number(row?.qty ?? 0);
    });

    const supplierInvoiceValue = await safe(async () => {
      const [row] = await d1Query<{ value: number; docs: number }>(
        `SELECT COALESCE(SUM(totalAmount), 0) AS value, COUNT(*) AS docs FROM supplier_invoices
         WHERE companyId = ? AND status NOT IN ('REJECTED', 'CANCELLED')${has(projectId) ? ' AND projectId = ?' : ''}`,
        [user.companyId, ...pp]
      );
      return { value: Number(row?.value ?? 0), documents: Number(row?.docs ?? 0) };
    });

    const transfersInTransit = await safe(async () => {
      const [row] = await d1Query<{ n: number; qty: number }>(
        `SELECT COUNT(*) AS n, COALESCE(SUM(quantity - receivedQty), 0) AS qty FROM stock_transfers
         WHERE companyId = ? AND status IN ('DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED')${has(projectId) ? ' AND (fromProjectId = ? OR toProjectId = ?)' : ''}`,
        [user.companyId, ...(has(projectId) ? [projectId, projectId] : [])]
      );
      return { transfers: Number(row?.n ?? 0), pendingReceiptQty: Number(row?.qty ?? 0) };
    });

    const pendingApprovals = await safe(async () => {
      const [row] = await d1Query<{ n: number }>(
        `SELECT COUNT(*) AS n FROM approval_requests a WHERE a.companyId = ? AND a.status = 'PENDING'
         ${has(projectId) ? `AND (
           (a.docType = 'SI' AND a.docId IN (SELECT id FROM supplier_invoices WHERE projectId = ?)) OR
           (a.docType = 'PO' AND a.docId IN (SELECT id FROM purchase_orders WHERE projectId = ?)))` : ''}`,
        [user.companyId, ...(has(projectId) ? [projectId, projectId] : [])]
      );
      return Number(row?.n ?? 0);
    });

    return NextResponse.json({
      projectId: projectId || null,
      generatedAt: new Date().toISOString(),
      stock, lowStock, purchaseOrders, materialReceived, materialIssued,
      supplierInvoiceValue, transfersInTransit, pendingApprovals,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET = tenantHandler(runGET);
