/**
 * Restore drill: verifies the newest local backup by restoring it into a
 * SEPARATE scratch database and comparing the manifest (never the active DB).
 *
 * Usage: node scripts/local-restore-check.mjs [--backup <dir name>]
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

function loadEnv() {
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
}
loadEnv();

const host = process.env.DB_HOST ?? '127.0.0.1';
if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
  console.error(`Refusing non-local host: ${host}`);
  process.exit(1);
}

const BACKUP_ROOT = path.resolve(ROOT, process.env.BACKUP_PATH ?? './backups');
const MYSQL = process.env.MYSQL_PATH ?? 'C:/xampp/mysql/bin/mysql.exe';
const SCRATCH_DB = 'stock_inventory_erp_restore_check';

// Scratch-database restore is an administrative drill: use the local root
// identity (never the least-privilege runtime user).
const adminUser = 'root';
const adminPassword = process.env.MYSQL_ROOT_PASSWORD ?? '';

const args = process.argv.slice(2);
const idx = args.indexOf('--backup');
let backupName = idx >= 0 ? args[idx + 1] : null;
if (!backupName) {
  backupName = fs.readdirSync(BACKUP_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(BACKUP_ROOT, d.name, 'manifest.json')))
    .map((d) => d.name)
    .sort()
    .reverse()[0];
}
if (!backupName) {
  console.error('No backup found.');
  process.exit(1);
}

const backupDir = path.join(BACKUP_ROOT, backupName);
const manifest = JSON.parse(fs.readFileSync(path.join(backupDir, 'manifest.json'), 'utf-8'));

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

let passed = 0;
let failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.log(`FAIL ${name}`, detail ?? ''); }
};

async function main() {
  console.log(`Verifying backup: ${backupName}`);

  const dumpBuf = fs.readFileSync(path.join(backupDir, 'db.sql'));
  check('dump checksum matches manifest', sha256(dumpBuf) === manifest.dump.sha256);

  for (const f of manifest.files) {
    const p = path.join(backupDir, 'files', f.path);
    check(`attachment intact: ${f.path}`, fs.existsSync(p) && sha256(fs.readFileSync(p)) === f.sha256);
  }

  const connRoot = await mysql.createConnection({
    host, port: Number(process.env.DB_PORT ?? 3306),
    user: adminUser,
    password: adminPassword,
    multipleStatements: true,
  });
  await connRoot.query(`DROP DATABASE IF EXISTS \`${SCRATCH_DB}\``);
  await connRoot.query(`CREATE DATABASE \`${SCRATCH_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await connRoot.end();

  execFileSync(MYSQL, [
    `--host=${host}`,
    `--port=${process.env.DB_PORT ?? 3306}`,
    `--user=${adminUser}`,
    SCRATCH_DB,
  ], {
    input: dumpBuf,
    env: { ...process.env, MYSQL_PWD: adminPassword },
    maxBuffer: 512 * 1024 * 1024,
  });

  const conn = await mysql.createConnection({
    host, port: Number(process.env.DB_PORT ?? 3306),
    user: adminUser,
    password: adminPassword,
    database: SCRATCH_DB,
  });
  try {
    const [[t]] = await conn.query("SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema = ? AND table_type = 'BASE TABLE'", [SCRATCH_DB]);
    check('restored table count matches manifest', Number(t.c) === manifest.tableCount, `${t.c} vs ${manifest.tableCount}`);

    for (const [table, expected] of Object.entries(manifest.rowCounts)) {
      const [[row]] = await conn.query(`SELECT COUNT(*) AS c FROM \`${table}\``);
      check(`restored row count ${table}`, Number(row.c) === expected, `${row.c} vs ${expected}`);
    }

    const [[dmrSum]] = await conn.query('SELECT COALESCE(SUM(billAmount), 0) AS total FROM dmr_import_rows');
    check('restored DMR bill total is 98406083.94', Number(dmrSum.total).toFixed(2) === '98406083.94', dmrSum.total);

    const [[ledger]] = await conn.query('SELECT COALESCE(SUM(qtyDelta), 0) AS total FROM stock_ledger');
    check('restored stock ledger sums to zero net', Number(ledger.total) === 0, ledger.total);
  } finally {
    await conn.end();
  }

  const cleanup = await mysql.createConnection({
    host, port: Number(process.env.DB_PORT ?? 3306),
    user: adminUser,
    password: adminPassword,
  });
  await cleanup.query(`DROP DATABASE IF EXISTS \`${SCRATCH_DB}\``);
  await cleanup.end();

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error('RESTORE CHECK FAILED:', err.message);
  process.exit(1);
});
