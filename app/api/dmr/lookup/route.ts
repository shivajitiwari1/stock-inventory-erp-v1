import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query, d1Run } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';

/**
 * Master/link lookups for the manual DMR form. Scoped to the signed-in
 * company; ex stories (GRN/PO/gate entry details) expose only the fields
 * needed to prefill a DMR entry.
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'dmr', 'view');

    const sp = request.nextUrl.searchParams;
    const type = sp.get('type') || 'projects';

    switch (type) {
      case 'projects': {
        let rows = await d1Query(
          'SELECT id, code, name, siteAddress, city, state, isDefault FROM projects WHERE companyId = ? ORDER BY isDefault DESC, name ASC LIMIT 500',
          [user.companyId],
        ).catch(() => []);
        if (!rows.length) {
          // Provision the one included default project (same contract as
          // /api/projects/context) so the dropdown is never empty.
          const pid = `prj_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
          await d1Run(
            `INSERT INTO projects (id, companyId, code, name, status, isDefault) VALUES (?, ?, 'DEFAULT', 'Main Project', 'ACTIVE', 1) ON CONFLICT (companyId, code) DO NOTHING`,
            [pid, user.companyId],
          ).catch(() => {});
          rows = await d1Query(
            'SELECT id, code, name, siteAddress, city, state, isDefault FROM projects WHERE companyId = ? ORDER BY isDefault DESC, name ASC LIMIT 500',
            [user.companyId],
          ).catch(() => []);
        }
        return NextResponse.json(rows);
      }
      case 'warehouses': {
        const projectId = (sp.get('projectId') || '').trim();
        let rows;
        try {
          rows = projectId
            ? await d1Query(
                `SELECT id, name, projectId, shared, status FROM warehouses
                 WHERE companyId = ? AND (status IS NULL OR upper(status) = 'ACTIVE') AND (projectId = ? OR shared = 1 OR projectId IS NULL)
                 ORDER BY name ASC LIMIT 500`,
                [user.companyId, projectId],
              )
            : await d1Query(
                `SELECT id, name, projectId, shared, status FROM warehouses
                 WHERE companyId = ? AND (status IS NULL OR upper(status) = 'ACTIVE') ORDER BY name ASC LIMIT 500`,
                [user.companyId],
              );
        } catch {
          rows = await d1Query(
            'SELECT id, name, CAST(NULL AS text) AS projectId, 0 AS shared, status FROM warehouses WHERE companyId = ? ORDER BY name ASC LIMIT 500',
            [user.companyId],
          );
        }
        return NextResponse.json(rows);
      }
      case 'products': {
        const rows = await d1Query(
          'SELECT id, sku, name, category, description, unitType, price FROM products WHERE companyId = ? ORDER BY name ASC LIMIT 500',
          [user.companyId],
        ).catch(() => []);
        return NextResponse.json(rows);
      }
      case 'suppliers': {
        const rows = await d1Query(
          'SELECT id, name FROM suppliers WHERE companyId = ? ORDER BY name ASC LIMIT 500',
          [user.companyId],
        ).catch(() => []);
        return NextResponse.json(rows);
      }
      case 'uoms': {
        const rows = await d1Query(
          'SELECT code, name FROM uoms WHERE companyId = ? ORDER BY name ASC LIMIT 500',
          [user.companyId],
        ).catch(() => []);
        return NextResponse.json(rows);
      }
      case 'departments': {
        const rows = await d1Query(
          'SELECT code, name FROM departments WHERE companyId = ? ORDER BY name ASC LIMIT 500',
          [user.companyId],
        ).catch(() => []);
        return NextResponse.json(rows);
      }
      case 'grns': {
        const rows = await d1Query(
          `SELECT g.id, g.docNo, g.mrnNo, g.supplierName, g.projectName, g.warehouseId, g.status, g.receiptDate,
                  w.name AS warehouseName
           FROM grn_receipts g LEFT JOIN warehouses w ON w.id = g.warehouseId AND w.companyId = g.companyId
           WHERE g.companyId = ? ORDER BY g.createdAt DESC LIMIT 200`,
          [user.companyId],
        ).catch(() => []);
        return NextResponse.json(rows);
      }
      case 'grnDetail': {
        const id = (sp.get('id') || '').trim();
        if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });
        const [grn] = await d1Query('SELECT * FROM grn_receipts WHERE id = ? AND companyId = ?', [id, user.companyId]);
        if (!grn) return NextResponse.json({ error: 'GRN not found' }, { status: 404 });
        const items = await d1Query('SELECT * FROM grn_items WHERE grnId = ? ORDER BY id ASC', [id]);
        let projectId: string | null = null;
        let projectName: string | null = (grn as Record<string, unknown>).projectName ? String((grn as Record<string, unknown>).projectName) : null;
        const rawProjectId = (grn as Record<string, unknown>).projectId;
        if (rawProjectId) {
          const [p] = await d1Query('SELECT id, name FROM projects WHERE id = ? AND companyId = ?', [rawProjectId, user.companyId]).catch(() => []);
          if (p) { projectId = String(p.id); projectName = String(p.name); }
        }
        if (!projectId && projectName) {
          const [p] = await d1Query('SELECT id, name FROM projects WHERE companyId = ? AND lower(name) = lower(?) LIMIT 1', [user.companyId, projectName]).catch(() => []);
          if (p) projectId = String(p.id);
        }
        return NextResponse.json({ ...(grn as object), items, projectId, projectName });
      }
      case 'pos': {
        const rows = await d1Query(
          `SELECT id, docNo, supplierName, status, warehouseId FROM purchase_orders
           WHERE companyId = ? AND status IN ('ISSUED','PARTIAL_RECEIVED') ORDER BY createdAt DESC LIMIT 200`,
          [user.companyId],
        ).catch(() => []);
        return NextResponse.json(rows);
      }
      case 'poDetail': {
        const id = (sp.get('id') || '').trim();
        if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });
        const [po] = await d1Query('SELECT * FROM purchase_orders WHERE id = ? AND companyId = ?', [id, user.companyId]);
        if (!po) return NextResponse.json({ error: 'PO not found' }, { status: 404 });
        const items = await d1Query('SELECT * FROM purchase_order_items WHERE poId = ? ORDER BY id ASC', [id]).catch(() => []);
        return NextResponse.json({ ...(po as object), items });
      }
      case 'gateEntries': {
        const rows = await d1Query(
          `SELECT id, docNo, supplierName, vehicleNo, challanNo, billNo, status FROM gate_entries
           WHERE companyId = ? ORDER BY createdAt DESC LIMIT 200`,
          [user.companyId],
        ).catch(() => []);
        return NextResponse.json(rows);
      }
      case 'gateEntryDetail': {
        const id = (sp.get('id') || '').trim();
        if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });
        const [ge] = await d1Query('SELECT * FROM gate_entries WHERE id = ? AND companyId = ?', [id, user.companyId]);
        if (!ge) return NextResponse.json({ error: 'Gate entry not found' }, { status: 404 });
        return NextResponse.json(ge);
      }
      default:
        return NextResponse.json({ error: 'Unknown lookup type' }, { status: 400 });
    }
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET = tenantHandler(runGET);
