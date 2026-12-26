/**
 * Applies the PostgreSQL platform schema + compat layer to Supabase.
 *
 * Usage:
 *   node scripts/apply-supabase-schema.mjs          # uses MIGRATION_DATABASE_URL if usable
 *   node scripts/apply-supabase-schema.mjs --api    # uses SUPABASE_ACCESS_TOKEN (Management API)
 *
 * - Tracks applied files in platform.schema_migrations.
 * - Stores the tenant template and installs platform.provision_tenant(),
 *   a SECURITY DEFINER function the runtime role can execute to create a
 *   company schema without DDL privileges of its own.
 * - Grants least-privilege access to the erp_runtime role.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import pg from 'pg';

const ROOT = process.cwd();
for (const file of ['.env.local', '.env']) {
  const p = path.join(ROOT, file);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf-8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = val;
  }
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const sqlLiteral = (s) => `'${String(s).replaceAll("'", "''")}'`;
const quoteIdent = (s) => `"${String(s).replaceAll('"', '""')}"`;
const useApi = process.argv.includes('--api') || !process.env.MIGRATION_DATABASE_URL;
const token = process.env.SUPABASE_ACCESS_TOKEN;
const ref = new URL(process.env.SUPABASE_URL).hostname.split('.')[0];

let pgClient = null;
async function run(sql) {
  if (pgClient) return (await pgClient.query(sql)).rows;
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  if (!res.ok) throw new Error(`API SQL failed (${res.status}): ${(await res.text()).slice(0, 500)}`);
  const body = await res.json().catch(() => null);
  if (body === null) return [];
  return Array.isArray(body) ? body : [body];
}

if (!useApi) {
  const migrationUrl = new URL(process.env.MIGRATION_DATABASE_URL);
  const localNoSsl = process.env.DB_SSL === 'disable'
    && ['localhost', '127.0.0.1', '::1'].includes(migrationUrl.hostname);
  pgClient = new pg.Client({
    connectionString: process.env.MIGRATION_DATABASE_URL,
    ssl: localNoSsl ? false : { rejectUnauthorized: false },
  });
  await pgClient.connect();
} else if (!token) {
  console.error('SUPABASE_ACCESS_TOKEN missing');
  process.exit(1);
}
console.log(`mode: ${pgClient ? 'direct postgres' : 'Management API'}`);

try {
  await run(`CREATE SCHEMA IF NOT EXISTS platform;
CREATE SCHEMA IF NOT EXISTS compat;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA extensions;
CREATE TABLE IF NOT EXISTS platform.schema_migrations (
  id text PRIMARY KEY, checksum text NOT NULL, "appliedAt" timestamp NOT NULL DEFAULT (now() at time zone 'utc'));
CREATE TABLE IF NOT EXISTS platform.rate_limits (
  bucket text PRIMARY KEY, count integer NOT NULL DEFAULT 0, "resetAt" timestamp NOT NULL);
CREATE INDEX IF NOT EXISTS idx_rate_limits_reset ON platform.rate_limits ("resetAt");`);

  const appliedRows = await run('SELECT id, checksum FROM platform.schema_migrations');
  const applied = new Map(appliedRows.map((r) => [r.id, r.checksum]));

  async function applyFile(id, sql, searchPath = '') {
    const checksum = sha256(sql);
    if (applied.has(id)) {
      if (applied.get(id) !== checksum) throw new Error(`${id} changed after being applied (checksum mismatch)`);
      console.log(`= ${id} (already applied)`);
      return;
    }
    console.log(`> applying ${id}`);
    await run(`BEGIN;\n${searchPath}\n${sql}\nINSERT INTO platform.schema_migrations(id, checksum) VALUES ('${id}', '${checksum}');\nCOMMIT;`);
  }

  await applyFile('platform.sql', fs.readFileSync('database/postgres/platform.sql', 'utf-8'), 'SET LOCAL search_path TO platform, compat, extensions, public;');

  console.log('> applying compat.sql');
  await run(fs.readFileSync('database/postgres/compat.sql', 'utf-8'));

  console.log('> seeding public site content');
  await run(fs.readFileSync('database/postgres/seed_site_content.sql', 'utf-8'));

  const tenantSql = fs.readFileSync('database/postgres/tenant.sql', 'utf-8')
    .replace(/CREATE EXTENSION[^;]*;/gi, '')
    .replace(/--[^\n]*\n/g, '');

  console.log('> storing tenant template + provisioning function');
  const templateChecksum = sha256(tenantSql);
  await run(`CREATE TABLE IF NOT EXISTS platform.schema_template (
    kind text NOT NULL, version integer NOT NULL, sql text NOT NULL, checksum text NOT NULL,
    PRIMARY KEY (kind, version));`);
  const [templateRow] = await run(`SELECT checksum FROM platform.schema_template WHERE kind = 'tenant' AND version = 23`);
  if (templateRow?.checksum === templateChecksum) {
    console.log('= tenant template (already current)');
  } else {
    console.log('> storing tenant template');
    await run(`INSERT INTO platform.schema_template(kind, version, sql, checksum)
      VALUES ('tenant', 23, $tpl$${tenantSql}$tpl$, ${sqlLiteral(templateChecksum)})
      ON CONFLICT (kind, version) DO UPDATE SET sql = EXCLUDED.sql, checksum = EXCLUDED.checksum;`);
  }

  // Apply additive tenant migrations to existing company schemas.
  const tenantSchemas = await run(`SELECT nspname FROM pg_namespace WHERE nspname LIKE 'erp_tenant_%' ORDER BY nspname`);
  const additive = [
    { id: 'tenant/0023.sql', sql: fs.readFileSync('database/tenant/0023.sql', 'utf-8') },
    { id: 'tenant/0024_mrn.sql', sql: fs.readFileSync('database/tenant/0024_mrn.sql', 'utf-8') },
    { id: 'tenant/0025_traceability_links.sql', sql: fs.readFileSync('database/tenant/0025_traceability_links.sql', 'utf-8') },
    { id: 'tenant/0026_gate_entry_attachments.sql', sql: fs.readFileSync('database/tenant/0026_gate_entry_attachments.sql', 'utf-8') },
    { id: 'tenant/0027_gate_entry_attachment_fk.sql', sql: fs.readFileSync('database/tenant/0027_gate_entry_attachment_fk.sql', 'utf-8') },
    { id: 'tenant/0028_receipt_attachment_invoice.sql', sql: fs.readFileSync('database/tenant/0028_receipt_attachment_invoice.sql', 'utf-8') },
    { id: 'tenant/0029_transaction_documents.sql', sql: fs.readFileSync('database/tenant/0029_transaction_documents.sql', 'utf-8') },
    { id: 'tenant/0030_project_management.sql', sql: fs.readFileSync('database/tenant/0030_project_management.sql', 'utf-8') },
    { id: 'tenant/0031_stock_transfer_projects.sql', sql: fs.readFileSync('database/tenant/0031_stock_transfer_projects.sql', 'utf-8') },
    { id: 'tenant/0032_project_references.sql', sql: fs.readFileSync('database/tenant/0032_project_references.sql', 'utf-8') },
    { id: 'tenant/0033_reservation_project.sql', sql: fs.readFileSync('database/tenant/0033_reservation_project.sql', 'utf-8') },
    { id: 'tenant/0034_stock_transfer_in_transit.sql', sql: fs.readFileSync('database/tenant/0034_stock_transfer_in_transit.sql', 'utf-8') },
    { id: 'tenant/0035_shared_warehouse_allocation.sql', sql: fs.readFileSync('database/tenant/0035_shared_warehouse_allocation.sql', 'utf-8') },
    { id: 'tenant/0036_manual_dmr.sql', sql: fs.readFileSync('database/tenant/0036_manual_dmr.sql', 'utf-8') },
    { id: 'tenant/0037_notifications_schema.sql', sql: fs.readFileSync('database/tenant/0037_notifications_schema.sql', 'utf-8') },
    { id: 'tenant/0038_supplier_profile_fields.sql', sql: fs.readFileSync('database/tenant/0038_supplier_profile_fields.sql', 'utf-8') },
    { id: 'tenant/0039_contractor_tax_fields.sql', sql: fs.readFileSync('database/tenant/0039_contractor_tax_fields.sql', 'utf-8') },
    { id: 'tenant/0040_material_type_brand_product_links.sql', sql: fs.readFileSync('database/tenant/0040_material_type_brand_product_links.sql', 'utf-8') },
    { id: 'tenant/0042_warehouse_locations_bins.sql', sql: fs.readFileSync('database/tenant/0042_warehouse_locations_bins.sql', 'utf-8') },
    { id: 'tenant/0043_warehouse_capacity_fields.sql', sql: fs.readFileSync('database/tenant/0043_warehouse_capacity_fields.sql', 'utf-8') },
    { id: 'tenant/0044_department_master.sql', sql: fs.readFileSync('database/tenant/0044_department_master.sql', 'utf-8') },
    { id: 'tenant/0045_cost_centre_master.sql', sql: fs.readFileSync('database/tenant/0045_cost_centre_master.sql', 'utf-8') },
    { id: 'tenant/0046_work_locations.sql', sql: fs.readFileSync('database/tenant/0046_work_locations.sql', 'utf-8') },
    { id: 'tenant/0047_gst_config.sql', sql: fs.readFileSync('database/tenant/0047_gst_config.sql', 'utf-8') },
    { id: 'tenant/0048_contractor_master.sql', sql: fs.readFileSync('database/tenant/0048_contractor_master.sql', 'utf-8') },
    { id: 'tenant/0049_payment_terms_master.sql', sql: fs.readFileSync('database/tenant/0049_payment_terms_master.sql', 'utf-8') },
    { id: 'tenant/0050_accounts_payable.sql', sql: fs.readFileSync('database/tenant/0050_accounts_payable.sql', 'utf-8') },
    { id: 'tenant/0051_payment_reminders.sql', sql: fs.readFileSync('database/tenant/0051_payment_reminders.sql', 'utf-8') },
    { id: 'tenant/0052_work_orders.sql', sql: fs.readFileSync('database/tenant/0052_work_orders.sql', 'utf-8') },
    { id: 'tenant/0053_mreq_classification.sql', sql: fs.readFileSync('database/tenant/0053_mreq_classification.sql', 'utf-8') },
    { id: 'tenant/0054_pr_classification.sql', sql: fs.readFileSync('database/tenant/0054_pr_classification.sql', 'utf-8') },
    { id: 'tenant/0055_rfq_classification.sql', sql: fs.readFileSync('database/tenant/0055_rfq_classification.sql', 'utf-8') },
    { id: 'tenant/0056_po_classification.sql', sql: fs.readFileSync('database/tenant/0056_po_classification.sql', 'utf-8') },
    { id: 'tenant/0057_grn_classification.sql', sql: fs.readFileSync('database/tenant/0057_grn_classification.sql', 'utf-8') },
    { id: 'tenant/0058_quotation_finance.sql', sql: fs.readFileSync('database/tenant/0058_quotation_finance.sql', 'utf-8') },
    { id: 'tenant/0059_supplier_invoice_finance.sql', sql: fs.readFileSync('database/tenant/0059_supplier_invoice_finance.sql', 'utf-8') },
    { id: 'tenant/0060_contractor_bill_finance.sql', sql: fs.readFileSync('database/tenant/0060_contractor_bill_finance.sql', 'utf-8') },
    { id: 'tenant/0061_labour_bills.sql', sql: fs.readFileSync('database/tenant/0061_labour_bills.sql', 'utf-8') },
    { id: 'tenant/0063_dmr_classification.sql', sql: fs.readFileSync('database/tenant/0063_dmr_classification.sql', 'utf-8') },
    { id: 'tenant/0064_issue_reservation_classification.sql', sql: fs.readFileSync('database/tenant/0064_issue_reservation_classification.sql', 'utf-8') },
    { id: 'tenant/0065_returns_inspections_classification.sql', sql: fs.readFileSync('database/tenant/0065_returns_inspections_classification.sql', 'utf-8') },
    { id: 'tenant/0066_transfers_adjustments_classification.sql', sql: fs.readFileSync('database/tenant/0066_transfers_adjustments_classification.sql', 'utf-8') },
    { id: 'tenant/0067_report_indexes.sql', sql: fs.readFileSync('database/tenant/0067_report_indexes.sql', 'utf-8') },
    { id: 'tenant/0070_inventory_ops_classification.sql', sql: fs.readFileSync('database/tenant/0070_inventory_ops_classification.sql', 'utf-8') },
    { id: 'tenant/0071_supplier_invoice_unique.sql', sql: fs.readFileSync('database/tenant/0071_supplier_invoice_unique.sql', 'utf-8') },
    { id: 'tenant/0072_project_reference_fks.sql', sql: fs.readFileSync('database/tenant/0072_project_reference_fks.sql', 'utf-8') },
  ];
  const listedTenantFiles = new Set(additive.map((a) => path.basename(a.id)));
  const unlistedTenantFiles = fs.readdirSync('database/tenant')
    .filter((name) => /^\d{4}(?:_[a-z0-9_]+)?\.sql$/.test(name) && !listedTenantFiles.has(name));
  if (unlistedTenantFiles.length) throw new Error(`Unlisted tenant migrations: ${unlistedTenantFiles.join(', ')}`);
  for (const schema of tenantSchemas) {
    const nspname = schema.nspname;
    if (!/^erp_tenant_[a-z0-9_]{1,50}$/.test(nspname)) continue;
    for (const file of additive) {
      const migrationId = `${nspname}/${file.id}`;
      const checksum = sha256(file.sql);
      const [done] = await run(`SELECT checksum FROM platform.schema_migrations WHERE id = ${sqlLiteral(migrationId)}`);
      if (done) {
        if (done.checksum !== checksum) throw new Error(`${migrationId} changed after being applied (checksum mismatch)`);
        console.log(`= ${migrationId} (already applied)`);
        continue;
      }
      console.log(`> applying ${migrationId}`);
      await run(`BEGIN;
SET LOCAL search_path TO ${quoteIdent(nspname)}, platform, compat, extensions, public;
${file.sql}
INSERT INTO platform.schema_migrations(id, checksum) VALUES (${sqlLiteral(migrationId)}, ${sqlLiteral(checksum)});
COMMIT;`);
    }
    const [table] = await run(`SELECT to_regclass(${sqlLiteral(`${nspname}.gate_entry_attachments`)}) AS regclass`);
    console.log(`  gate_entry_attachments: ${table?.regclass ? 'present' : 'missing'}`);
  }

  await run(`
CREATE OR REPLACE FUNCTION platform.provision_tenant(schema_name text, company_id text, namespace text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $fn$
DECLARE ddl text;
BEGIN
  IF schema_name !~ '^erp_tenant_[a-z0-9_]{1,50}$' THEN RAISE EXCEPTION 'Invalid tenant schema'; END IF;
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = schema_name) THEN RAISE EXCEPTION 'Tenant schema already exists'; END IF;
  SELECT sql INTO ddl FROM platform.schema_template WHERE kind = 'tenant' AND version = 23;
  IF ddl IS NULL THEN RAISE EXCEPTION 'Tenant template missing'; END IF;
  EXECUTE 'CREATE SCHEMA ' || quote_ident(schema_name);
  PERFORM set_config('search_path', quote_ident(schema_name), true);
  EXECUTE ddl;
  EXECUTE format('INSERT INTO %I.tenant_marker(tenant, namespace, "schemaVersion") VALUES (%L, %L, 23)', schema_name, company_id, namespace);
  PERFORM set_config('search_path', 'pg_catalog', true);
  EXECUTE format('GRANT USAGE ON SCHEMA %I TO erp_runtime', schema_name);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO erp_runtime', schema_name);
  EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA %I TO erp_runtime', schema_name);
  EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO erp_runtime', schema_name);
END $fn$;

CREATE OR REPLACE FUNCTION platform.drop_tenant(schema_name text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $fn$
BEGIN
  IF schema_name !~ '^erp_tenant_[a-z0-9_]{1,50}$' THEN RAISE EXCEPTION 'Invalid tenant schema'; END IF;
  EXECUTE 'DROP SCHEMA ' || quote_ident(schema_name) || ' CASCADE';
END $fn$`);

  console.log('> granting runtime privileges');
  await run(`
GRANT USAGE ON SCHEMA platform, compat, extensions TO erp_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA platform TO erp_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA platform TO erp_runtime;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA platform TO erp_runtime;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA compat TO erp_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA platform GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO erp_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA platform GRANT USAGE, SELECT ON SEQUENCES TO erp_runtime;`);

  console.log('Schema apply complete.');
} catch (e) {
  console.error('APPLY FAILED:', e.message);
  process.exitCode = 1;
} finally {
  if (pgClient) await pgClient.end();
}
