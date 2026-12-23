import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser, can, handleApiError } from '@/lib/rbac';

interface SearchItem { id: string; label: string; sub?: string }
interface SearchGroup { label: string; href: string; items: SearchItem[] }

/**
 * Permission-aware global search across the company's records.
 * Every group is gated by the caller's page permission and every query is
 * company-scoped; a failing table never breaks the whole search.
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    const q = String(request.nextUrl.searchParams.get('q') ?? '').trim();
    if (q.length < 2) return NextResponse.json({ groups: [] as SearchGroup[] });
    const like = `%${q}%`;
    const groups: SearchGroup[] = [];
    const add = (label: string, href: string, rows: Record<string, unknown>[], map: (r: Record<string, unknown>) => SearchItem) => {
      if (rows.length) groups.push({ label, href, items: rows.map(map) });
    };

    if (can(user, 'products', 'view')) {
      add('Products', '/products', await d1Query('SELECT id, name, unitType FROM products WHERE companyId = ? AND (name LIKE ? OR sku LIKE ?) ORDER BY name LIMIT 5', [user.companyId, like, like]).catch(() => []),
        (r) => ({ id: String(r.id), label: String(r.name), sub: [r.unitType, r.sku ? `SKU ${r.sku}` : null].filter(Boolean).join(' · ') }));
    }
    if (can(user, 'po', 'view')) {
      add('Purchase Orders', '/po', await d1Query('SELECT id, docNo, supplierName, status, projectSite FROM purchase_orders WHERE companyId = ? AND (docNo LIKE ? OR supplierName LIKE ? OR projectSite LIKE ?) ORDER BY createdAt DESC LIMIT 5', [user.companyId, like, like, like]).catch(() => []),
        (r) => ({ id: String(r.id), label: String(r.docNo), sub: [r.supplierName, r.status, r.projectSite ? `Project: ${r.projectSite}` : null].filter(Boolean).join(' · ') }));
      add('Supplier Invoices', '/supplier-invoices', await d1Query('SELECT id, docNo, invoiceNo, supplierName, status, projectId FROM supplier_invoices WHERE companyId = ? AND (docNo LIKE ? OR invoiceNo LIKE ? OR supplierName LIKE ?) ORDER BY createdAt DESC LIMIT 5', [user.companyId, like, like, like]).catch(() => []),
        (r) => ({ id: String(r.id), label: String(r.docNo), sub: [r.invoiceNo ? `Bill ${r.invoiceNo}` : null, r.supplierName, r.status].filter(Boolean).join(' · ') }));
    }
    if (can(user, 'grn', 'view')) {
      add('Goods Receipts', '/grn', await d1Query('SELECT g.id, g.docNo, g.mrnNo, g.supplierName, g.status, g.warehouseId, g.projectName, w.name AS warehouseName FROM grn_receipts g LEFT JOIN warehouses w ON w.id = g.warehouseId AND w.companyId = g.companyId WHERE g.companyId = ? AND (g.docNo LIKE ? OR g.mrnNo LIKE ? OR g.supplierName LIKE ?) ORDER BY g.createdAt DESC LIMIT 5', [user.companyId, like, like, like]).catch(() => []),
        (r) => ({ id: String(r.id), label: String(r.docNo), sub: [r.mrnNo, r.supplierName, r.warehouseName ? `WH: ${r.warehouseName}` : null, r.projectName ? `Project: ${r.projectName}` : null].filter(Boolean).join(' · ') }));
      add('Material Received Notes', '/mrn', await d1Query('SELECT id, docNo, mrnNo, supplierName, status, warehouseId, projectName FROM mrn_receipts WHERE companyId = ? AND (docNo LIKE ? OR mrnNo LIKE ? OR supplierName LIKE ?) ORDER BY createdAt DESC LIMIT 5', [user.companyId, like, like, like]).catch(() => []),
        (r) => ({ id: String(r.id), label: String(r.docNo), sub: [r.mrnNo, r.supplierName, r.status, r.projectName ? `Project: ${r.projectName}` : null].filter(Boolean).join(' · ') }));
    }
    if (can(user, 'suppliers', 'view')) {
      add('Suppliers', '/suppliers', await d1Query('SELECT id, name, city FROM suppliers WHERE companyId = ? AND name LIKE ? ORDER BY name LIMIT 5', [user.companyId, like]).catch(() => []),
        (r) => ({ id: String(r.id), label: String(r.name), sub: r.city ? String(r.city) : undefined }));
    }
    if (can(user, 'settings', 'view')) {
      add('Projects', '/projects', await d1Query('SELECT id, name, code FROM projects WHERE companyId = ? AND (name LIKE ? OR code LIKE ?) ORDER BY name LIMIT 5', [user.companyId, like, like]).catch(() => []),
        (r) => ({ id: String(r.id), label: String(r.name), sub: r.code ? String(r.code) : undefined }));
      add('Warehouses', '/warehouses', await d1Query('SELECT id, name, location FROM warehouses WHERE companyId = ? AND name LIKE ? ORDER BY name LIMIT 5', [user.companyId, like]).catch(() => []),
        (r) => ({ id: String(r.id), label: String(r.name), sub: r.location ? String(r.location) : undefined }));
    }
    if (can(user, 'mreq', 'view')) {
      add('Material Requisitions', '/mreq', await d1Query('SELECT id, docNo, requestorName, projectSite, sourceWarehouseId, status FROM mreq_requests WHERE companyId = ? AND (docNo LIKE ? OR requestorName LIKE ? OR projectSite LIKE ?) ORDER BY createdAt DESC LIMIT 5', [user.companyId, like, like, like]).catch(() => []),
        (r) => ({ id: String(r.id), label: String(r.docNo), sub: [r.requestorName, r.status, r.projectSite ? `Project: ${r.projectSite}` : null].filter(Boolean).join(' · ') }));
    }
    if (can(user, 'pr', 'view')) {
      add('Purchase Requisitions', '/pr', await d1Query('SELECT id, docNo, requestedByName, projectSite, status FROM purchase_requisitions WHERE companyId = ? AND (docNo LIKE ? OR requestedByName LIKE ? OR projectSite LIKE ?) ORDER BY createdAt DESC LIMIT 5', [user.companyId, like, like, like]).catch(() => []),
        (r) => ({ id: String(r.id), label: String(r.docNo), sub: [r.requestedByName, r.status, r.projectSite ? `Project: ${r.projectSite}` : null].filter(Boolean).join(' · ') }));
    }
    if (can(user, 'rfq', 'view')) {
      add('RFQs', '/rfq', await d1Query('SELECT id, docNo, title, status FROM rfqs WHERE companyId = ? AND (docNo LIKE ? OR title LIKE ?) ORDER BY createdAt DESC LIMIT 5', [user.companyId, like, like]).catch(() => []),
        (r) => ({ id: String(r.id), label: String(r.docNo), sub: [r.title, r.status].filter(Boolean).join(' · ') }));
      add('Supplier Quotations', '/quotations', await d1Query('SELECT id, docNo, supplierName, status FROM supplier_quotations WHERE companyId = ? AND (docNo LIKE ? OR supplierName LIKE ?) ORDER BY createdAt DESC LIMIT 5', [user.companyId, like, like]).catch(() => []),
        (r) => ({ id: String(r.id), label: String(r.docNo), sub: [r.supplierName, r.status].filter(Boolean).join(' · ') }));
    }
    if (can(user, 'stock-issues', 'view')) {
      add('Material Issues', '/stock-issues', await d1Query('SELECT id, productName, contractorName, projectSite, warehouseId FROM stock_issues WHERE companyId = ? AND (productName LIKE ? OR contractorName LIKE ?) ORDER BY issueDate DESC LIMIT 5', [user.companyId, like, like]).catch(() => []),
        (r) => ({ id: String(r.id), label: String(r.productName), sub: [r.contractorName, r.projectSite ? `Project: ${r.projectSite}` : null].filter(Boolean).join(' · ') }));
    }
    if (can(user, 'stock-transfers', 'view')) {
      add('Stock Transfers', '/stock-transfers', await d1Query('SELECT id, docNo, productName, fromWarehouseId, toWarehouseId, status, fromProjectId, toProjectId FROM stock_transfers WHERE companyId = ? AND (docNo LIKE ? OR productName LIKE ?) ORDER BY date DESC LIMIT 5', [user.companyId, like, like]).catch(() => []),
        (r) => ({ id: String(r.id), label: String(r.docNo), sub: [r.productName, r.status, r.fromProjectId ? `From: ${r.fromProjectId}` : null, r.toProjectId ? `To: ${r.toProjectId}` : null].filter(Boolean).join(' · ') }));
    }

    return NextResponse.json({ groups });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET = tenantHandler(runGET);
