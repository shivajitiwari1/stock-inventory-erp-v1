/**
 * Local bootstrap seed (idempotent).
 *
 * Creates the default company, a warehouse, the system roles and the first
 * Super Admin account. The admin password comes from ADMIN_BOOTSTRAP_PASSWORD
 * (never printed, never committed) and the account must change it on login.
 *
 * Usage: node scripts/local-seed.mjs
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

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
const user = process.env.DB_USER ?? 'root';
const password = process.env.DB_PASSWORD ?? '';
const database = process.env.DB_NAME ?? 'stock_inventory_erp';

if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
  console.error(`Refusing non-local host: ${host}`);
  process.exit(1);
}

const now = new Date().toISOString();
const newId = (prefix) => `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

// Full access for ADMIN, same shape as the app's permission object.
const ALL_PAGES = [
  'dashboard', 'products', 'inventory', 'stock-management', 'stock-transfers', 'alerts',
  'reports', 'suppliers', 'supply-receipts', 'stock-issues', 'contractors', 'warehouses',
  'users', 'notifications', 'audit-logs', 'dmr', 'mreq', 'pr', 'po', 'grn', 'gate-entry', 'approvals', 'settings',
];
const fullPerms = Object.fromEntries(
  ALL_PAGES.map((p) => [p, { view: true, add: true, edit: true, delete: true, archive: true }])
);

async function main() {
  const adminEmail = (process.env.ADMIN_BOOTSTRAP_EMAIL ?? 'admin@localhost').toLowerCase();
  const adminPassword = process.env.ADMIN_BOOTSTRAP_PASSWORD;
  if (!adminPassword || adminPassword.length < 12) {
    console.error('ADMIN_BOOTSTRAP_PASSWORD missing or shorter than 12 characters. Set it in .env (local only).');
    process.exit(1);
  }

  const conn = await mysql.createConnection({ host, port, user, password, database });
  try {
    // Company
    const companyId = 'company_medhavya';
    await conn.query(
      `INSERT INTO companies (id, code, name) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      [companyId, 'MEDHAVYA', 'SSB Group']
    );

    // System roles
    const roles = [
      ['role_admin', 'Administrator', 'ADMIN', 'Full system access', 1, 1],
      ['role_inventory_manager', 'Inventory Manager', 'INVENTORY_MANAGER', 'Stock and warehouse operations', 1, 0],
      ['role_staff', 'Staff', 'STAFF', 'Read-only and limited operations', 1, 0],
    ];
    for (const [id, name, key, description, isSystem, isAdmin] of roles) {
      await conn.query(
        `INSERT INTO roles (id, name, \`key\`, description, isSystem, isAdmin, permissions, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE name = VALUES(name), permissions = VALUES(permissions)`,
        [id, name, key, description, isSystem, isAdmin, JSON.stringify(isAdmin ? fullPerms : {}), now, now]
      );
    }

    // Warehouse
    await conn.query(
      `INSERT INTO warehouses (id, name, location, capacity, currentUsage, status, createdAt, updatedAt)
       VALUES (?, ?, ?, 0, 0, 'ACTIVE', ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      ['wh_main', 'Main Warehouse', 'Head Office', now, now]
    );

    // Super admin account
    const [existing] = await conn.query('SELECT id FROM users WHERE email = ?', [adminEmail]);
    if (existing.length === 0) {
      const hash = await bcrypt.hash(adminPassword, 12);
      const userId = newId('usr');
      await conn.query(
        `INSERT INTO users (id, name, email, password, role, status, permissions, mustChangePassword, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, 'ADMIN', 'ACTIVE', ?, 1, ?, ?)`,
        [userId, 'Super Admin', adminEmail, hash, JSON.stringify(fullPerms), now, now]
      );
      await conn.query(
        `INSERT INTO company_memberships (id, companyId, userId, role, permissions, status)
         VALUES (?, ?, ?, 'ADMIN', ?, 'ACTIVE')`,
        [newId('mem'), companyId, userId, JSON.stringify(fullPerms)]
      );
      console.log(`Created Super Admin account: ${adminEmail} (password from ADMIN_BOOTSTRAP_PASSWORD, must be changed on first login)`);
    } else {
      console.log(`Super Admin account already exists: ${adminEmail}`);
    }

    console.log('Bootstrap seed complete.');
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('SEED FAILED:', err.message);
  process.exit(1);
});
