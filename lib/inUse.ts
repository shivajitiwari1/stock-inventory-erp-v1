import { d1Query } from '@/lib/d1';

/** Documents that name a supplier or contractor. Static identifiers, never user input. */
const REFERENCES = {
  supplierId: [
    ['purchase_orders', 'purchase orders'], ['supplier_invoices', 'supplier invoices'], ['supplier_quotations', 'quotations'],
    ['grn_receipts', 'goods receipts'], ['mrn_receipts', 'goods receipts'], ['purchase_returns', 'purchase returns'],
    ['gate_entries', 'gate entries'], ['dmr_entries', 'DMR entries'], ['supply_receipts', 'supply receipts'], ['products', 'products'],
  ],
  contractorId: [
    ['work_orders', 'work orders'], ['contractor_bills', 'contractor bills'], ['labour_bills', 'labour bills'],
    ['stock_issues', 'material issues'], ['mreq_requests', 'material requisitions'],
  ],
} as const;

/** Names what still uses the record, or null when it can be deleted without orphaning history. */
export async function usedBy(field: keyof typeof REFERENCES, id: string): Promise<string | null> {
  const tables = REFERENCES[field];
  const sql = tables.map(([table, label]) => `SELECT '${label}' AS label FROM ${table} WHERE ${field} = ?`).join(' UNION ');
  const rows = await d1Query<{ label: string }>(sql, tables.map(() => id));
  return rows.length ? rows.map((r) => r.label).sort().join(', ') : null;
}
