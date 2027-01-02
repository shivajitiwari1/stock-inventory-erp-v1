import {asString, asDateString} from './validation';
export type EntityConfig = {
  table: string;
  required: string[];
  defaults: Record<string, unknown>;
  duplicateCheck: (fields: Record<string, unknown>) => { sql: string; params: unknown[] } | null;
  /** field -> table whose row must exist for the same company (server-side relationship validation). */
  relations?: Record<string, string>;
  /** Extra guards run before archiving; sql receives [id, companyId]. */
  archiveChecks?: { sql: string; error: string }[];
};

// Allowlisted master entities - identifiers below are constants, never user input.
export const MASTER_ENTITIES: Record<string, EntityConfig> = {
  ...Object.fromEntries(['financial_years'].map(table=>[table,{table,required:['code','name'],defaults:{status:'ACTIVE'},duplicateCheck:()=>null}])),
  cost_centres: {
    table: 'cost_centres',
    required: ['code', 'name'],
    defaults: { status: 'ACTIVE', projectId: null, departmentId: null, parentId: null, budgetReference: null, budgetAmount: null },
    duplicateCheck: (f) => ({ sql: 'SELECT id FROM cost_centres WHERE companyId = ? AND code = ?', params: [f.companyId, f.code] }),
    relations: { projectId: 'projects', departmentId: 'departments', parentId: 'cost_centres' },
    archiveChecks: [
      { sql: 'SELECT 1 FROM cost_centres WHERE parentId = ? AND companyId = ? LIMIT 1', error: 'Cost centre has child cost centres. Archive them first.' },
    ],
  },
  bins: {
    table: 'bins',
    required: ['code', 'name'],
    defaults: { status: 'ACTIVE', warehouseId: null, locationId: null, rack: null, shelf: null, level: null, binType: 'GENERAL', capacity: null, capacityUnit: null },
    duplicateCheck: (f) => ({ sql: 'SELECT id FROM bins WHERE companyId = ? AND code = ?', params: [f.companyId, f.code] }),
    relations: { warehouseId: 'warehouses', locationId: 'warehouse_locations' },
    archiveChecks: [
      { sql: 'SELECT 1 FROM bin_stock WHERE binId = ? AND companyId = ? AND totalQuantity <> 0 LIMIT 1', error: 'Bin still holds stock. Move or adjust the stock first.' },
      { sql: 'SELECT 1 FROM stock_ledger WHERE binId = ? AND companyId = ? LIMIT 1', error: 'Bin is referenced by stock history and cannot be archived.' },
    ],
  },
  'warehouse-locations': {
    table: 'warehouse_locations',
    required: ['code', 'name', 'warehouseId'],
    defaults: { locationType: 'STORAGE', capacity: null, capacityUnit: null, status: 'ACTIVE' },
    duplicateCheck: (f) => ({ sql: 'SELECT id FROM warehouse_locations WHERE companyId = ? AND warehouseId = ? AND code = ?', params: [f.companyId, f.warehouseId, f.code] }),
    relations: { warehouseId: 'warehouses' },
    archiveChecks: [
      { sql: 'SELECT 1 FROM bins WHERE locationId = ? AND companyId = ? LIMIT 1', error: 'Location has bins. Reassign or archive them first.' },
    ],
  },
  'work-locations': {
    table: 'work_locations',
    required: ['code', 'name', 'projectId'],
    defaults: { parentId: null, locationType: 'WORK_AREA', description: null, status: 'ACTIVE' },
    duplicateCheck: (f) => ({ sql: 'SELECT id FROM work_locations WHERE companyId = ? AND projectId = ? AND code = ?', params: [f.companyId, f.projectId, f.code] }),
    relations: { projectId: 'projects', parentId: 'work_locations' },
    archiveChecks: [
      { sql: 'SELECT 1 FROM work_locations WHERE parentId = ? AND companyId = ? LIMIT 1', error: 'Work location has child locations. Archive them first.' },
    ],
  },
  categories: {
    table: 'categories',
    required: ['name'],
    defaults: { parentId: null, status: 'ACTIVE' },
    duplicateCheck: (f) => ({ sql: 'SELECT id FROM categories WHERE companyId = ? AND name = ?', params: [f.companyId, f.name] }),
  },
  'material-types': {
    table: 'material_types',
    required: ['name'],
    defaults: { categoryId: null, status: 'ACTIVE' },
    duplicateCheck: (f) => ({ sql: "SELECT id FROM material_types WHERE companyId = ? AND name = ? AND COALESCE(categoryId, '') = ?", params: [f.companyId, f.name, f.categoryId ?? ''] }),
  },
  uoms: {
    table: 'uoms',
    required: ['code', 'name'],
    defaults: { baseUomId: null, conversion: null, status: 'ACTIVE' },
    duplicateCheck: (f) => ({ sql: 'SELECT id FROM uoms WHERE companyId = ? AND code = ?', params: [f.companyId, f.code] }),
  },
  brands: {
    table: 'brands',
    required: ['name'],
    defaults: { status: 'ACTIVE' },
    duplicateCheck: (f) => ({ sql: 'SELECT id FROM brands WHERE companyId = ? AND name = ?', params: [f.companyId, f.name] }),
  },
  departments: {
    table: 'departments',
    required: ['code', 'name'],
    defaults: { status: 'ACTIVE', headName: null, description: null, projectId: null },
    duplicateCheck: (f) => ({ sql: 'SELECT id FROM departments WHERE companyId = ? AND code = ?', params: [f.companyId, f.code] }),
    relations: { projectId: 'projects' },
  },
  projects: {
    table: 'projects',
    required: ['code', 'name'],
    defaults: { siteAddress: null, city: null, state: null, projectType: null, managerName: null, startDate: null, endDate: null, status: 'ACTIVE' },
    duplicateCheck: (f) => ({ sql: 'SELECT id FROM projects WHERE companyId = ? AND code = ?', params: [f.companyId, f.code] }),
  },
  branches: {
    table: 'branches',
    required: ['code', 'name'],
    defaults: { address: null, city: null, state: null, pincode: null, gstin: null, status: 'ACTIVE' },
    duplicateCheck: (f) => ({ sql: 'SELECT id FROM branches WHERE companyId = ? AND code = ?', params: [f.companyId, f.code] }),
  },
  taxes: {
    table: 'tax_rates',
    required: ['code', 'name'],
    defaults: { ratePercent: 0, cgstPercent: null, sgstPercent: null, igstPercent: null, status: 'ACTIVE' },
    duplicateCheck: (f) => ({ sql: 'SELECT id FROM tax_rates WHERE companyId = ? AND code = ?', params: [f.companyId, f.code] }),
  },
  'payment-terms': {
    table: 'payment_terms',
    required: ['code', 'name'],
    defaults: { days: 0, status: 'ACTIVE', termType: 'NET', dueDateBasis: 'INVOICE_DATE', advancePercent: null, graceDays: 0, reminderDays: '7,3,1,0', milestones: null },
    duplicateCheck: (f) => ({ sql: 'SELECT id FROM payment_terms WHERE companyId = ? AND code = ?', params: [f.companyId, f.code] }),
  },
  'reason-codes': {
    table: 'reason_codes',
    required: ['code', 'name'],
    defaults: { appliesTo: null, status: 'ACTIVE' },
    duplicateCheck: (f) => ({ sql: 'SELECT id FROM reason_codes WHERE companyId = ? AND code = ?', params: [f.companyId, f.code] }),
  },
};

export const MASTER_ALLOWED_FIELDS: Record<string, string[]> = {
  ...Object.fromEntries(['financial_years'].map(table=>[table,['code','name','status']])),
  cost_centres: ['code', 'name', 'projectId', 'departmentId', 'parentId', 'budgetReference', 'budgetAmount', 'status'],
  bins: ['code', 'name', 'warehouseId', 'locationId', 'rack', 'shelf', 'level', 'binType', 'capacity', 'capacityUnit', 'status'],
  'warehouse-locations': ['code', 'name', 'warehouseId', 'locationType', 'capacity', 'capacityUnit', 'status'],
  'work-locations': ['code', 'name', 'projectId', 'parentId', 'locationType', 'description', 'status'],
  categories: ['name', 'parentId', 'status'],
  'material-types': ['name', 'categoryId', 'status'],
  uoms: ['code', 'name', 'baseUomId', 'conversion', 'status'],
  brands: ['name', 'status'],
  departments: ['code', 'name', 'headName', 'description', 'projectId', 'status'],
  projects: ['code', 'name', 'siteAddress', 'city', 'state', 'projectType', 'managerName', 'startDate', 'endDate', 'status'],
  branches: ['code', 'name', 'address', 'city', 'state', 'pincode', 'gstin', 'status'],
  taxes: ['code', 'name', 'ratePercent', 'cgstPercent', 'sgstPercent', 'igstPercent', 'effectiveFrom', 'effectiveTo', 'taxCategory', 'status'],
  'payment-terms': ['code', 'name', 'days', 'termType', 'dueDateBasis', 'advancePercent', 'graceDays', 'reminderDays', 'milestones', 'status'],
  'reason-codes': ['code', 'name', 'appliesTo', 'status'],
};

export const MASTER_NUMERIC_FIELDS = new Set(['conversion', 'ratePercent', 'cgstPercent', 'sgstPercent', 'igstPercent', 'days', 'capacity', 'budgetAmount', 'advancePercent', 'graceDays']);
export const MASTER_NULLABLE_NUMERIC = new Set(['conversion', 'cgstPercent', 'sgstPercent', 'igstPercent', 'capacity', 'budgetAmount', 'advancePercent']);

/** Shared field parser so POST and PUT validate identically. */
export function parseMasterField(
  field: string,
  raw: unknown
): { ok: true; value: unknown } | { ok: false; error: string } {
  if (field === 'name' || field === 'code') {
    const v = asString(raw, 150);
    if (!v) return { ok: false, error: `${field} is required` };
    return { ok: true, value: field === 'code' ? v.toUpperCase() : v };
  }
  if (field === 'status') {
    return { ok: true, value: raw === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE' };
  }
  if (['startDate', 'endDate', 'effectiveFrom', 'effectiveTo'].includes(field)) {
    if (raw === '' || raw === null || raw === undefined) return { ok: true, value: null };
    const d = asDateString(raw);
    if (!d) return { ok: false, error: `${field} must be a valid date (YYYY-MM-DD)` };
    return { ok: true, value: d };
  }
  if (MASTER_NUMERIC_FIELDS.has(field)) {
    if ((raw === '' || raw === null || raw === undefined) && MASTER_NULLABLE_NUMERIC.has(field)) {
      return { ok: true, value: null };
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return { ok: false, error: `${field} must be a non-negative number` };
    if (field === 'days' && !Number.isInteger(n)) return { ok: false, error: 'days must be a whole number' };
    return { ok: true, value: n };
  }
  return { ok: true, value: asString(raw, 500) || null };
}

