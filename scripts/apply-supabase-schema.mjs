/**
 * Applies the PostgreSQL platform schema + compat layer to Supabase.
 *
 * Usage: node scripts/apply-supabase-schema.mjs [--dry-run]
 *
 * - Uses MIGRATION_DATABASE_URL (session pooler) only.
 * - Tracks applied files in platform.schema_migrations.
 * - Stores the tenant template and installs platform.provision_tenant(),
 *   a SECURITY DEFINER function the runtime role can execute to create a
 *   company schema without DDL privileges of its own.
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

const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
if (!url) { console.error('MIGRATION_DATABASE_URL missing'); process.exit(1); }
const dryRun = process.argv.includes('--dry-run');
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();

try {
  await client.query('BEGIN');
  await client.query(`CREATE SCHEMA IF NOT EXISTS platform`);
  await client.query(`CREATE SCHEMA IF NOT EXISTS compat`);
  await client.query(`CREATE SCHEMA IF NOT EXISTS extensions`);
  await client.query(`CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA extensions`);
  await client.query(`CREATE TABLE IF NOT EXISTS platform.schema_migrations (
    id text PRIMARY KEY, checksum text NOT NULL, appliedAt timestamp NOT NULL DEFAULT (now() at time zone 'utc'))`);
  await client.query(`SET LOCAL search_path TO platform, compat, extensions, public`);

  const applied = new Map((await client.query('SELECT id, checksum FROM platform.schema_migrations')).rows.map((r) => [r.id, r.checksum]));
  async function applyFile(id, sql) {
    const checksum = sha256(sql);
    if (applied.has(id)) {
      if (applied.get(id) !== checksum) throw new Error(`${id} changed after being applied (checksum mismatch)`);
      console.log(`= ${id} (already applied)`);
      return;
    }
    console.log(`> applying ${id}`);
    if (!dryRun) {
      await client.query(sql);
      await client.query('INSERT INTO platform.schema_migrations(id, checksum) VALUES ($1, $2)', [id, checksum]);
    }
  }

  await applyFile('platform.sql', fs.readFileSync('database/postgres/platform.sql', 'utf-8'));

  // compat functions are idempotent (CREATE OR REPLACE)
  console.log('> applying compat.sql');
  if (!dryRun) await client.query(fs.readFileSync('database/postgres/compat.sql', 'utf-8'));

  const tenantSql = fs.readFileSync('database/postgres/tenant.sql', 'utf-8')
    .replace(/CREATE EXTENSION[^;]*;/gi, '')
    .replace(/--[^\n]*\n/g, '');

  console.log('> storing tenant template + provisioning function');
  if (!dryRun) {
    await client.query(`CREATE TABLE IF NOT EXISTS platform.schema_template (
      kind text NOT NULL, version integer NOT NULL, sql text NOT NULL, checksum text NOT NULL,
      PRIMARY KEY (kind, version))`);
    await client.query(
      `INSERT INTO platform.schema_template(kind, version, sql, checksum) VALUES ('tenant', 23, $1, $2)
       ON CONFLICT (kind, version) DO UPDATE SET sql = EXCLUDED.sql, checksum = EXCLUDED.checksum`,
      [tenantSql, sha256(tenantSql)]);

    await client.query(`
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
      END $fn$`);

    await client.query(`
      CREATE OR REPLACE FUNCTION platform.drop_tenant(schema_name text)
      RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $fn$
      BEGIN
        IF schema_name !~ '^erp_tenant_[a-z0-9_]{1,50}$' THEN RAISE EXCEPTION 'Invalid tenant schema'; END IF;
        EXECUTE 'DROP SCHEMA ' || quote_ident(schema_name) || ' CASCADE';
      END $fn$`);
  }

  if (dryRun) await client.query('ROLLBACK'); else await client.query('COMMIT');
  console.log(dryRun ? 'Dry run OK (rolled back).' : 'Schema apply complete.');
} catch (e) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('APPLY FAILED:', e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
