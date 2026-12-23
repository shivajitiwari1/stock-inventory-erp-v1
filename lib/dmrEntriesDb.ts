import { d1Query } from '@/lib/d1';
import { newId } from '@/services/stockService';
import type { PoolConnection } from '@/lib/sql-types';
import type { DmrComputed, FieldErrors } from '@/lib/dmrManual';

/** Load product master rows for the ids referenced by raw items, for validation-time defaults. */
export async function fetchDmrProductLookup(companyId: string, rawItems: unknown) {
  const ids = Array.isArray(rawItems)
    ? [...new Set(rawItems.map((r) => (r as Record<string, unknown>)?.productId).filter((v): v is string => typeof v === 'string' && v.length > 0))]
    : [];
  const map = new Map<string, { sku: string | null; name: string; category: string | null; unitType: string | null }>();
  if (!ids.length) return map;
  const rows = await d1Query<{ id: string; sku: string | null; name: string; category: string | null; unitType: string | null }>(
    `SELECT id, sku, name, category, unitType FROM products WHERE companyId = ? AND id IN (${ids.map(() => '?').join(',')})`,
    [companyId, ...ids],
  ).catch(() => []);
  rows.forEach((r) => map.set(String(r.id), r));
  return map;
}

/** Resolve project/warehouse/supplier/product ownership and fill display names. Mutates computed header/items. */
export async function resolveDmrMasters(
  companyId: string,
  computed: DmrComputed,
): Promise<FieldErrors> {
  const errors: FieldErrors = {};
  const h = computed.header;

  const [project] = await d1Query('SELECT id, name, status FROM projects WHERE id = ? AND companyId = ?', [h.projectId, companyId]);
  if (!project) errors.projectId = 'Unknown project';
  else {
    if (String(project.status ?? 'ACTIVE').toUpperCase() !== 'ACTIVE') errors.projectId = 'Project is not active';
    h.projectName = String(project.name);
  }

  const [warehouse] = await d1Query(
    'SELECT id, name, status, projectId, shared FROM warehouses WHERE id = ? AND companyId = ?',
    [h.warehouseId, companyId],
  ).catch(() => []);
  if (!warehouse) {
    // Older schemas may lack projectId/shared columns.
    const [w2] = await d1Query('SELECT id, name, status FROM warehouses WHERE id = ? AND companyId = ?', [h.warehouseId, companyId]).catch(() => [null]);
    if (!w2) errors.warehouseId = 'Unknown warehouse';
    else h.warehouseName = String(w2.name);
  } else {
    h.warehouseName = String(warehouse.name);
    const wProject = warehouse.projectId ? String(warehouse.projectId) : null;
    const isShared = Number(warehouse.shared ?? 0) === 1;
    if (wProject && wProject !== h.projectId && !isShared) {
      errors.warehouseId = 'Warehouse does not belong to the selected project';
    }
  }

  if (h.supplierId) {
    const [supplier] = await d1Query('SELECT id, name FROM suppliers WHERE id = ? AND companyId = ?', [h.supplierId, companyId]);
    if (!supplier) errors.supplierId = 'Unknown supplier';
    else h.supplierName = String(supplier.name);
  }

  // Resolve products in bulk so names/codes/categories/UOM defaults come from master data.
  const productIds = [...new Set(computed.items.map((i) => i.productId).filter(Boolean))] as string[];
  if (productIds.length) {
    const rows = await d1Query<{ id: string; sku: string | null; name: string; category: string | null; unitType: string | null }>(
      `SELECT id, sku, name, category, unitType FROM products WHERE companyId = ? AND id IN (${productIds.map(() => '?').join(',')})`,
      [companyId, ...productIds],
    ).catch(() => []);
    const byId = new Map(rows.map((r) => [String(r.id), r]));
    computed.items.forEach((item, idx) => {
      if (!item.productId) return;
      const prod = byId.get(item.productId);
      if (!prod) { errors[`items[${idx}].productId`] = 'Unknown product'; return; }
      item.materialName = item.materialName || String(prod.name);
      item.productCode = item.productCode || prod.sku;
      item.category = item.category || prod.category;
      item.uom = item.uom || prod.unitType || '';
    });
  }

  // UOM validation: when a UOM master exists for the company, values must match it.
  const uoms = await d1Query<{ code: string; name: string }>('SELECT code, name FROM uoms WHERE companyId = ?', [companyId]).catch(() => []);
  if (uoms.length) {
    const allowed = new Set(uoms.map((u) => String(u.code).toUpperCase()));
    uoms.forEach((u) => allowed.add(String(u.name).toUpperCase()));
    computed.items.forEach((item, idx) => {
      if (item.uom && !allowed.has(item.uom.toUpperCase())) errors[`items[${idx}].uom`] = 'Unknown UOM';
    });
  }

  if (h.poId) {
    const [po] = await d1Query('SELECT id, docNo, supplierId, supplierName FROM purchase_orders WHERE id = ? AND companyId = ?', [h.poId, companyId]);
    if (!po) errors.poId = 'Unknown purchase order';
    else {
      h.poNo = String(po.docNo);
      if (!h.supplierId) { h.supplierId = String(po.supplierId); }
      if (!h.supplierName) h.supplierName = String(po.supplierName ?? '');
    }
  }

  if (h.grnId) {
    const [grn] = await d1Query('SELECT id, docNo, mrnNo, warehouseId, supplierId, supplierName FROM grn_receipts WHERE id = ? AND companyId = ?', [h.grnId, companyId]);
    if (!grn) errors.grnId = 'Unknown GRN';
    else {
      h.grnNo = String(grn.docNo);
      h.mrnNo = h.mrnNo || (grn.mrnNo ? String(grn.mrnNo) : null);
      if (!h.supplierId && grn.supplierId) h.supplierId = String(grn.supplierId);
      if (!h.supplierName && grn.supplierName) h.supplierName = String(grn.supplierName);
    }
  }

  return errors;
}

// Display-name fields are carried on the computed object at runtime even
// though they are not part of the wire input shape.
declare module '@/lib/dmrManual' {
  interface DmrHeaderInput {
    projectName?: string;
    warehouseName?: string;
    grnNo?: string | null;
    poNo?: string | null;
  }
}

/** Duplicate receipt guard: same GRN mapping, or same MRN+bill+challan, or same bill+supplier+date+total. */
export async function assertNoDuplicateDmrReceipt(
  companyId: string,
  computed: DmrComputed,
  excludeId?: string,
): Promise<FieldErrors> {
  const errors: FieldErrors = {};
  const h = computed.header;
  const excl = excludeId ? 'AND id <> ?' : '';
  const exclParams = excludeId ? [excludeId] : [];

  if (h.grnId) {
    const [dup] = await d1Query(
      `SELECT id, docNo FROM dmr_entries WHERE companyId = ? AND grnId = ? AND status <> 'CANCELLED' ${excl}`,
      [companyId, h.grnId, ...exclParams],
    );
    if (dup) errors.grnId = `This GRN is already mapped in DMR ${dup.docNo}`;
  }

  if (h.mrnNo && h.billNo && h.challanNo) {
    const [dup] = await d1Query(
      `SELECT id, docNo FROM dmr_entries WHERE companyId = ? AND mrnNo = ? AND billNo = ? AND challanNo = ? AND status <> 'CANCELLED' ${excl}`,
      [companyId, h.mrnNo, h.billNo, h.challanNo, ...exclParams],
    );
    if (dup) errors.billNo = `Possible duplicate receipt: same MRN, bill and challan already in DMR ${dup.docNo}`;
  } else if (h.billNo && h.supplierName && h.materialReceiptDate) {
    const [dup] = await d1Query(
      `SELECT id, docNo FROM dmr_entries WHERE companyId = ? AND billNo = ? AND lower(supplierName) = lower(?) AND materialReceiptDate = ? AND totalAmount = ? AND status <> 'CANCELLED' ${excl}`,
      [companyId, h.billNo, h.supplierName, h.materialReceiptDate, computed.totalAmount, ...exclParams],
    );
    if (dup) errors.billNo = `Possible duplicate receipt: same bill, supplier, date and amount already in DMR ${dup.docNo}`;
  }

  return errors;
}

export async function writeDmrAudit(
  conn: PoolConnection,
  opts: { companyId: string; action: string; entityId: string; userId: string; userName: string; details: string; changes?: unknown; ip?: string | null },
): Promise<void> {
  await conn.query(
    `INSERT INTO audit_logs (id, companyId, action, entityType, entityId, userId, userName, changes, timestamp, ipAddress, details)
     VALUES (?, ?, ?, 'dmr_entry', ?, ?, ?, ?, ?, ?, ?)`,
    [newId('aud'), opts.companyId, opts.action, opts.entityId, opts.userId, opts.userName,
     opts.changes ? JSON.stringify(opts.changes) : null, new Date().toISOString(), opts.ip ?? null, opts.details],
  );
}

export interface DmrListFilters {
  conditions: string[];
  params: (string | number)[];
  sortSql: string;
}

/** Shared filter builder for the register list and exports. */
export function buildDmrListFilters(companyId: string, sp: URLSearchParams): DmrListFilters {
  const conditions: string[] = ['e.companyId = ?'];
  const params: (string | number)[] = [companyId];
  const get = (k: string) => (sp.get(k) || '').trim();

  if (get('projectId')) { conditions.push('e.projectId = ?'); params.push(get('projectId')); }
  if (get('warehouseId')) { conditions.push('e.warehouseId = ?'); params.push(get('warehouseId')); }
  if (get('supplier')) { conditions.push('e.supplierName LIKE ?'); params.push(`%${get('supplier')}%`); }
  if (get('material')) {
    conditions.push('EXISTS (SELECT 1 FROM dmr_entry_items i WHERE i.entryId = e.id AND (i.materialName LIKE ? OR i.productCode LIKE ?))');
    params.push(`%${get('material')}%`, `%${get('material')}%`);
  }
  if (get('dateFrom')) { conditions.push('e.materialReceiptDate >= ?'); params.push(get('dateFrom')); }
  if (get('dateTo')) { conditions.push('e.materialReceiptDate <= ?'); params.push(get('dateTo')); }
  if (get('source')) { conditions.push('e.entrySource = ?'); params.push(get('source')); }
  if (get('status')) { conditions.push('e.status = ?'); params.push(get('status')); }
  const search = get('search');
  if (search) {
    const pattern = `%${search}%`;
    conditions.push(`(e.docNo LIKE ? OR e.mrnNo LIKE ? OR e.grnNo LIKE ? OR e.supplierName LIKE ? OR e.billNo LIKE ? OR e.challanNo LIKE ? OR e.storeEntryNo LIKE ? OR EXISTS (SELECT 1 FROM dmr_entry_items i WHERE i.entryId = e.id AND i.materialName LIKE ?))`);
    params.push(pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern);
  }

  const sort = get('sort');
  const dir = get('dir').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  const sortSql =
    sort === 'amount' ? `e.totalAmount ${dir}` :
    sort === 'docNo' ? `e.docNo ${dir}` :
    `e.materialReceiptDate DESC, e.createdAt DESC`;

  return { conditions, params, sortSql };
}

export const DMR_LIST_SELECT = `
  e.*,
  (SELECT COUNT(*) FROM dmr_entry_items i WHERE i.entryId = e.id) AS itemCount,
  (SELECT COUNT(*) FROM transaction_documents d WHERE d.companyId = e.companyId AND d.entityType = 'dmr' AND d.entityId = e.id) AS attachmentCount,
  (SELECT i.materialName FROM dmr_entry_items i WHERE i.entryId = e.id ORDER BY i.lineNo ASC LIMIT 1) AS firstMaterialName,
  (SELECT COALESCE(SUM(i.qty), 0) FROM dmr_entry_items i WHERE i.entryId = e.id) AS totalQty,
  (SELECT i.uom FROM dmr_entry_items i WHERE i.entryId = e.id ORDER BY i.lineNo ASC LIMIT 1) AS firstUom`;
