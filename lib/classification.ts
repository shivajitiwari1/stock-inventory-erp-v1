/**
 * Shared transaction classification.
 *
 * One architecture for Project / Department / Work Location / Cost Centre /
 * Warehouse / Tax Configuration / Payment Terms across every document.
 *
 * - `validateClassification` checks each id against the caller's company and
 *   cross-checks project/department consistency (never trust dropdowns alone).
 * - `inheritClassification` copies only fields a child document is allowed to
 *   inherit, and never overwrites an explicit value.
 */

export const CLASSIFICATION_TABLES = {
  projectId: 'projects',
  departmentId: 'departments',
  workLocationId: 'work_locations',
  costCentreId: 'cost_centres',
  warehouseId: 'warehouses',
  taxProfileId: 'tax_rates',
  paymentTermsId: 'payment_terms',
} as const;

export type ClassificationField = keyof typeof CLASSIFICATION_TABLES;
export type Classification = Partial<Record<ClassificationField, string | null>>;
export type QueryFn = (sql: string, params: unknown[]) => Promise<Record<string, unknown>[]>;

const clean = (v: unknown): string | null => {
  const s = v == null ? '' : String(v).trim();
  return s || null;
};

/**
 * Validates classification ids for one company.
 * Throws { status: 400 } on unknown ids or inconsistent project/department.
 * Returns the normalized values (null for empty).
 */
export async function validateClassification(query: QueryFn, companyId: string, input: Classification, options: { requireProjectWarehouse?: boolean } = {}): Promise<Classification> {
  const values: Classification = {};
  for (const field of Object.keys(CLASSIFICATION_TABLES) as ClassificationField[]) {
    if (input[field] !== undefined) values[field] = clean(input[field]);
  }

  if (options.requireProjectWarehouse) {
    if (!values.projectId) throw Object.assign(new Error('Project is required'), { status: 400 });
    if (!values.warehouseId) throw Object.assign(new Error('Warehouse is required'), { status: 400 });
  }

  const rows: Partial<Record<ClassificationField, Record<string, unknown>>> = {};
  for (const field of Object.keys(values) as ClassificationField[]) {
    const id = values[field];
    if (!id) continue;
    const table = CLASSIFICATION_TABLES[field];
    const found = await query(`SELECT * FROM ${table} WHERE id = ? AND companyId = ?`, [id, companyId]);
    if (!found.length) {
      const error = new Error(`Unknown ${field.replace(/Id$/, '')} for this company`);
      throw Object.assign(error, { status: 400 });
    }
    rows[field] = found[0];
  }

  const projectId = values.projectId;
  if (options.requireProjectWarehouse) {
    const project = rows.projectId;
    const warehouse = rows.warehouseId;
    if (String(project?.status ?? 'ACTIVE').toUpperCase() !== 'ACTIVE') {
      throw Object.assign(new Error('Selected project is not active'), { status: 400 });
    }
    if (String(warehouse?.status ?? 'ACTIVE').toUpperCase() !== 'ACTIVE') {
      throw Object.assign(new Error('Selected warehouse is not active'), { status: 400 });
    }
    const shared = warehouse?.shared === true || Number(warehouse?.shared) === 1;
    if (!shared && String(warehouse?.projectId ?? '') !== projectId) {
      throw Object.assign(new Error('Warehouse does not belong to the selected project'), { status: 400 });
    }
  }
  if (projectId) {
    const dept = rows.departmentId;
    if (dept && dept.projectId && String(dept.projectId) !== String(projectId)) {
      throw Object.assign(new Error('Department does not belong to the selected project'), { status: 400 });
    }
    const loc = rows.workLocationId;
    if (loc && loc.projectId && String(loc.projectId) !== String(projectId)) {
      throw Object.assign(new Error('Work location does not belong to the selected project'), { status: 400 });
    }
    const cc = rows.costCentreId;
    if (cc && cc.projectId && String(cc.projectId) !== String(projectId)) {
      throw Object.assign(new Error('Cost centre does not belong to the selected project'), { status: 400 });
    }
  }
  const departmentId = values.departmentId;
  const cc = rows.costCentreId;
  if (departmentId && cc && cc.departmentId && String(cc.departmentId) !== String(departmentId)) {
    throw Object.assign(new Error('Cost centre does not belong to the selected department'), { status: 400 });
  }
  return values;
}

/** Copies allowed fields from a parent document when the child has not set them. */
export function inheritClassification(parent: Record<string, unknown> | null | undefined, allowed: ClassificationField[], child: Classification = {}): Classification {
  if (!parent) return child;
  const result: Classification = { ...child };
  for (const field of allowed) {
    if (result[field]) continue;
    const inherited = clean(parent[field]);
    if (inherited) result[field] = inherited;
  }
  return result;
}

/** Human-readable snapshot stored on documents so later master edits never rewrite history. */
export function classificationSnapshot(labels: Partial<Record<ClassificationField, { id?: string | null; name?: string | null }>>) {
  return Object.fromEntries(
    Object.entries(labels).filter(([, v]) => v && (v.id || v.name))
      .map(([k, v]) => [k, { id: v?.id ?? null, name: v?.name ?? null }])
  );
}
