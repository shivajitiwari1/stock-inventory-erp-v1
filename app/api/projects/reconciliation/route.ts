import { tenantHandler } from '@/lib/tenantHandler';
import { NextRequest, NextResponse } from 'next/server';
import { d1Query } from '@/lib/d1';
import { getAuthUser, requirePermission, handleApiError } from '@/lib/rbac';

/** Documents that still carry free-text projectSite values. */
const SOURCES: { table: string; label: string }[] = [
  { table: 'purchase_orders', label: 'Purchase Orders' },
  { table: 'grn_receipts', label: 'Goods Receipt Notes' },
  { table: 'supplier_invoices', label: 'Supplier Invoices' },
  { table: 'mreq_requests', label: 'Material Requisitions' },
  { table: 'purchase_requisitions', label: 'Purchase Requisitions' },
  { table: 'gate_entries', label: 'Gate Entries' },
  { table: 'supply_receipts', label: 'Supply Receipts' },
];

/**
 * Read-only reconciliation preview: distinct projectSite values per document
 * type with a candidate project match (exact name or code, case-insensitive).
 * It never reassigns historical rows - a human decides each mapping.
 */
async function runGET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requirePermission(user, 'settings', 'view');

    const projects = await d1Query<{ id: string; name: string; code: string }>(
      'SELECT id, name, code FROM projects WHERE companyId = ? ORDER BY name',
      [user.companyId]
    );
    const byName = new Map(projects.map((p) => [String(p.name).trim().toLowerCase(), p]));
    const byCode = new Map(projects.map((p) => [String(p.code ?? '').trim().toLowerCase(), p]));

    const groups: Record<string, { source: string; value: string; rows: number; matchedProjectId: string | null; matchedProjectName: string | null }[]> = {};
    for (const s of SOURCES) {
      const rows = await d1Query<{ value: string; n: number }>(
        `SELECT projectSite AS value, COUNT(*) AS n FROM ${s.table}
         WHERE companyId = ? AND projectSite IS NOT NULL AND projectSite <> ''
         GROUP BY projectSite ORDER BY n DESC`,
        [user.companyId]
      ).catch(() => []);
      groups[s.label] = rows.map((r) => {
        const key = String(r.value).trim().toLowerCase();
        const match = byName.get(key) ?? byCode.get(key) ?? null;
        return { source: s.label, value: String(r.value), rows: Number(r.n), matchedProjectId: match?.id ?? null, matchedProjectName: match?.name ?? null };
      });
    }

    const all = Object.values(groups).flat();
    return NextResponse.json({
      groups,
      projects,
      totals: { distinctValues: all.length, rows: all.reduce((n, g) => n + g.rows, 0), unmatched: all.filter((g) => !g.matchedProjectId).length },
      note: 'Read-only preview. Historical rows are never reassigned automatically.',
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export const GET = tenantHandler(runGET);
