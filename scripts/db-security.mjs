/**
 * Local database security setup (idempotent).
 *
 * Creates least-privilege accounts for the ERP and protects root:
 *   erp_app      - runtime: SELECT/INSERT/UPDATE/DELETE only (no DDL)
 *   erp_migrator - migrations: DDL on the ERP schema only
 *   erp_backup   - backups: SELECT/LOCK TABLES/SHOW VIEW/EVENT/TRIGGER
 *
 * Credentials are generated locally and stored ONLY in .env (gitignored)
 * and the local phpMyAdmin config. Nothing is printed.
 *
 * Usage: node scripts/db-security.mjs
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');
const PHPMYADMIN_CONFIG = 'C:/xampp/phpMyAdmin/config.inc.php';
const DB = process.env.DB_NAME ?? 'stock_inventory_erp';

function readEnvFile() {
  const map = new Map();
  if (!fs.existsSync(ENV_PATH)) return map;
  for (const line of fs.readFileSync(ENV_PATH, 'utf-8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m) map.set(m[1], m[2]);
  }
  return map;
}

function writeEnv(map) {
  const lines = ['# Local-only configuration - no cloud services.', '# Managed by scripts/db-security.mjs. Do not commit.'];
  for (const [k, v] of map) lines.push(`${k}=${v}`);
  fs.writeFileSync(ENV_PATH, lines.join('\n') + '\n', { mode: 0o600 });
}

const envMap = readEnvFile();
const existing = (k) => (process.env[k] ?? envMap.get(k) ?? '') || '';
const genPassword = () => crypto.randomBytes(24).toString('base64url');

const rootPassword = existing('MYSQL_ROOT_PASSWORD');
const appPassword = existing('DB_PASSWORD') || genPassword();
const migratePassword = existing('DB_MIGRATE_PASSWORD') || genPassword();
const backupPassword = existing('DB_BACKUP_PASSWORD') || genPassword();

const host = '127.0.0.1';
const port = 3306;

// Connect as root (password may be empty on first run or already set).
async function rootConnect() {
  const candidates = [rootPassword, ''];
  for (const pw of candidates) {
    try {
      return await mysql.createConnection({ host, port, user: 'root', password: pw });
    } catch (err) {
      if (err.code !== 'ER_ACCESS_DENIED_ERROR') throw err;
    }
  }
  throw new Error('Cannot connect as root: MYSQL_ROOT_PASSWORD in .env is missing or wrong');
}

const conn = await rootConnect();
const results = [];
try {
  // 1. Dedicated accounts (local host only).
  const accounts = [
    ['erp_app', appPassword],
    ['erp_migrator', migratePassword],
    ['erp_backup', backupPassword],
  ];
  for (const [name, pw] of accounts) {
    for (const h of ['localhost', '127.0.0.1']) {
      await conn.query(`CREATE USER IF NOT EXISTS '${name}'@'${h}' IDENTIFIED BY ?`, [pw]);
      await conn.query(`ALTER USER '${name}'@'${h}' IDENTIFIED BY ?`, [pw]);
    }
  }

  for (const h of ['localhost', '127.0.0.1']) {
    await conn.query(`REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'erp_app'@'${h}'`);
    await conn.query(`REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'erp_migrator'@'${h}'`);
    await conn.query(`REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'erp_backup'@'${h}'`);

    await conn.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON \`${DB}\`.* TO 'erp_app'@'${h}'`);
    await conn.query(`GRANT ALL PRIVILEGES ON \`${DB}\`.* TO 'erp_migrator'@'${h}'`);
    await conn.query(`GRANT SELECT, LOCK TABLES, SHOW VIEW, EVENT, TRIGGER ON \`${DB}\`.* TO 'erp_backup'@'${h}'`);
  }
  results.push('users+grants OK');

  // 2. Protect root (all local root accounts share one strong password).
  const newRootPassword = rootPassword || genPassword();
  const [rootHosts] = await conn.query('SELECT Host FROM mysql.user WHERE User = ?', ['root']);
  const validHosts = rootHosts.map((r) => r.Host ?? r.host).filter((h) => typeof h === 'string' && h.length > 0);
  for (const h of validHosts) {
    try {
      await conn.query(`ALTER USER 'root'@'${h}' IDENTIFIED BY ?`, [newRootPassword]);
    } catch {
      // Never surface driver errors here - they may contain the password.
      throw new Error(`Failed to set root password for host ${h}`);
    }
  }
  results.push(`root password ${rootPassword ? 'already set' : 'set'} for ${validHosts.length} account(s)`);

  // 3. Persist credentials (never printed).
  envMap.set('DB_HOST', host);
  envMap.set('DB_PORT', String(port));
  envMap.set('DB_NAME', DB);
  envMap.set('DB_USER', 'erp_app');
  envMap.set('DB_PASSWORD', appPassword);
  envMap.set('DB_MIGRATE_USER', 'erp_migrator');
  envMap.set('DB_MIGRATE_PASSWORD', migratePassword);
  envMap.set('DB_BACKUP_USER', 'erp_backup');
  envMap.set('DB_BACKUP_PASSWORD', backupPassword);
  envMap.set('MYSQL_ROOT_PASSWORD', newRootPassword);
  if (!envMap.has('SESSION_SECRET')) envMap.set('SESSION_SECRET', genPassword());
  writeEnv(envMap);
  results.push('.env updated (mode 0600)');
} finally {
  await conn.end();
}

// 4. phpMyAdmin keeps working: sync its stored root password.
if (fs.existsSync(PHPMYADMIN_CONFIG)) {
  const cfg = fs.readFileSync(PHPMYADMIN_CONFIG, 'utf-8');
  const backup = `${PHPMYADMIN_CONFIG}.bak-${Date.now()}`;
  fs.writeFileSync(backup, cfg);
  const updated = cfg.replace(/(\$cfg\['Servers'\]\[\$i\]\['password'\]\s*=\s*)'[^']*'/, `$1'${envMap.get('MYSQL_ROOT_PASSWORD')}'`);
  fs.writeFileSync(PHPMYADMIN_CONFIG, updated);
  results.push('phpMyAdmin config synced (backup kept)');
} else {
  results.push('phpMyAdmin config not found - skipped');
}

// 5. Verify least privilege using the runtime account.
const appConn = await mysql.createConnection({ host, port, user: 'erp_app', password: appPassword, database: DB });
try {
  const [readCheck] = await appConn.query('SELECT COUNT(*) AS c FROM products');
  results.push(`erp_app read OK (products=${readCheck[0].c})`);
  for (const [label, sql] of [
    ['CREATE TABLE', 'CREATE TABLE _priv_check (id INT)'],
    ['ALTER TABLE', 'ALTER TABLE products ADD COLUMN _priv_check INT'],
    ['DROP TABLE', 'DROP TABLE dmr_import_exceptions'],
    ['GRANT', "GRANT SELECT ON *.* TO 'erp_app'@'localhost'"],
  ]) {
    try {
      await appConn.query(sql);
      results.push(`erp_app ${label}: UNEXPECTEDLY ALLOWED`);
    } catch {
      results.push(`erp_app ${label}: denied (expected)`);
    }
  }
} finally {
  await appConn.end();
}

console.log(results.join('\n'));
