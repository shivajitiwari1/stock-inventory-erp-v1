import {asString} from './validation';
export type EntityConfig = {
  table: string;
  required: string[];
  defaults: Record<string, unknown>;
  duplicateCheck: (fields: Record<string, unknown>) => { sql: string; params: unknown[] } | null;
};

// Allowlisted master entities - identifiers below are constants, never user input.
export const MASTER_ENTITIES: Record<string, EntityConfig> = {
  ...Object.fromEntries(['bins','cost_centres','financial_years'].map(table=>[table,{table,required:['code','name'],defaults:{status:'ACTIVE'},duplicateCheck:()=>null}])),
  categories: {
    table: 'categories',
    required: ['name'],
    defaults: { parentId: null, status: 'ACTIVE' },
    duplicateCheck: (f) => ({ sql: 'SELECT id FROM categories WHERE companyId = ? AND name = ?', params: [f.companyId, f.name] }),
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
    defaults: { status: 'ACTIVE' },
    duplicateCheck: (f) => ({ sql: 'SELECT id FROM departments WHERE companyId = ? AND code = ?', params: [f.companyId, f.code] }),
  },
  projects: {
    table: 'projects',
    required: ['code', 'name'],
    defaults: { siteAddress: null, city: null, state: null, status: 'ACTIVE' },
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
    defaults: { days: 0, status: 'ACTIVE' },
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
  ...Object.fromEntries(['bins','cost_centres','financial_years'].map(table=>[table,['code','name','status']])),
  categories: ['name', 'parentId', 'status'],
  uoms: ['code', 'name', 'baseUomId', 'conversion', 'status'],
  brands: ['name', 'status'],
  departments: ['code', 'name', 'status'],
  projects: ['code', 'name', 'siteAddress', 'city', 'state', 'status'],
  branches: ['code', 'name', 'address', 'city', 'state', 'pincode', 'gstin', 'status'],
  taxes: ['code', 'name', 'ratePercent', 'cgstPercent', 'sgstPercent', 'igstPercent', 'status'],
  'payment-terms': ['code', 'name', 'days', 'status'],
  'reason-codes': ['code', 'name', 'appliesTo', 'status'],
};

export const MASTER_NUMERIC_FIELDS = new Set(['conversion', 'ratePercent', 'cgstPercent', 'sgstPercent', 'igstPercent', 'days']);
export const MASTER_NULLABLE_NUMERIC = new Set(['conversion', 'cgstPercent', 'sgstPercent', 'igstPercent']);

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

