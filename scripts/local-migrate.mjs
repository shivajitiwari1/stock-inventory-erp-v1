/**
 * Local MySQL migration runner.
 *
 * Usage: node scripts/local-migrate.mjs
 *
 * - Creates the database if missing (utf8mb4).
 * - Applies database/migrations/*.sql in filename order.
 * - Records id + sha256 checksum in schema_migrations; refuses changed files.
 * - Serializes concurrent runs with a MySQL named lock.
 * - Local hosts only.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT, 'database', 'migrations');

function loadEnv() {
  for (const file of ['.env.local', '.env']) {
    const p = path.join(ROOT, file);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, 'utf-8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m || line.trim().startsWith('#')) continue;
      const key = m[1];
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) process.env[key] = val;
    }
  }
}
loadEnv();

const host = process.env.DB_HOST ?? '127.0.0.1';
const port = Number(process.env.DB_PORT ?? 3306);
// Migrations need DDL rights: use the dedicated migration identity.
const user = process.env.DB_MIGRATE_USER ?? process.env.DB_USER ?? 'root';
const password = process.env.DB_MIGRATE_PASSWORD ?? process.env.DB_PASSWORD ?? '';
const database = process.env.DB_NAME ?? 'stock_inventory_erp';

if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
  console.error(`Refusing non-local host: ${host}`);
  process.exit(1);
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

async function main() {
  const root = await mysql.createConnection({ host, port, user, password, multipleStatements: true });
  await root.query(
    `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await root.end();

  const conn = await mysql.createConnection({
    host, port, user, password, database, multipleStatements: true,
  });

  try {
    const [[lock]] = await conn.query("SELECT GET_LOCK('stock_erp_migration', 30) AS got");
    if (!lock.got) throw new Error('Could not acquire migration lock');

    await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      id VARCHAR(100) NOT NULL PRIMARY KEY,
      checksum VARCHAR(64) NOT NULL,
      appliedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    const [appliedRows] = await conn.query('SELECT id, checksum FROM schema_migrations');
    const applied = new Map(appliedRows.map((r) => [r.id, r.checksum]));

    const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf-8');
      const checksum = sha256(sql);
      if (applied.has(file)) {
        if (applied.get(file) !== checksum) {
          throw new Error(`Migration ${file} was modified after being applied (checksum mismatch).`);
        }
        console.log(`= ${file} (already applied)`);
        continue;
      }
      console.log(`> applying ${file}`);
      await conn.query(sql);
      await conn.query('INSERT INTO schema_migrations (id, checksum) VALUES (?, ?)', [file, checksum]);
      console.log(`+ ${file} applied`);
    }
    console.log('Migration run complete.');
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('MIGRATION FAILED:', err.message);
  process.exit(1);
});
