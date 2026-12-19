/**
 * Guarded local development database reset.
 *
 * Usage: CONFIRM_RESET=yes node scripts/reset-dev-db.mjs
 *
 * Safety:
 *  - Only runs against 127.0.0.1/localhost.
 *  - Only resets DB_NAME (default stock_inventory_erp) - never another database.
 *  - Refuses without CONFIRM_RESET=yes.
 *  - A verified backup must already exist (see scripts/local-backup.mjs).
 * After running, apply migrations: npm run db:migrate
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

for (const file of ['.env.local', '.env']) {
  const p = path.join(ROOT, file);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf-8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
}

const host = process.env.DB_HOST ?? '127.0.0.1';
const database = process.env.DB_NAME ?? 'stock_inventory_erp';

if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
  console.error(`Refusing non-local host: ${host}`);
  process.exit(1);
}
if (database !== 'stock_inventory_erp') {
  console.error(`Refusing to reset unexpected database: ${database}`);
  process.exit(1);
}
if (process.env.CONFIRM_RESET !== 'yes') {
  console.error('Set CONFIRM_RESET=yes to confirm the reset.');
  process.exit(1);
}

const conn = await mysql.createConnection({
  host, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_MIGRATE_USER ?? process.env.DB_USER ?? 'root',
  password: process.env.DB_MIGRATE_PASSWORD ?? process.env.DB_PASSWORD ?? '',
  multipleStatements: true,
});
try {
  console.log(`Resetting local database ${database} on ${host}…`);
  await conn.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await conn.query(`CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  console.log('Database recreated empty. Run: npm run db:migrate');
} finally {
  await conn.end();
}
