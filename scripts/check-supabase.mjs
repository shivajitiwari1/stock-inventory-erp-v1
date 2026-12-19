// Connectivity check for the Supabase Postgres project. Prints no secrets.
import fs from 'fs';
import path from 'path';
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
if (!url) {
  console.error('No DATABASE_URL / MIGRATION_DATABASE_URL configured');
  process.exit(1);
}
const host = new URL(url).hostname;
console.log('Connecting to host:', host);

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: true } });
try {
  await client.connect();
  const { rows } = await client.query('select current_database() db, current_user usr, version() ver');
  console.log('Connected:', rows[0].db, '/', rows[0].usr);
  console.log(rows[0].ver.split(',')[0]);
  const schemas = await client.query("select nspname from pg_namespace where nspname not like 'pg_%' and nspname <> 'information_schema' order by 1");
  console.log('Schemas:', schemas.rows.map((r) => r.nspname).join(', '));
} catch (e) {
  console.error('Connection failed:', e.code || e.message);
  process.exit(1);
} finally {
  await client.end().catch(() => {});
}
