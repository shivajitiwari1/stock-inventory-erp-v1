/**
 * Base demo seed for the local development environment (after a DB reset).
 *
 * - Company: Medhavya (provisioned with the same shape as the registration
 *   approval flow in services/companyProvisioning.ts).
 * - Platform Super Admin: shivajitiwari@gmail.com (separate identity).
 * - Company Admin: shivajitiwariint@gmail.com (must change password at login).
 * - Roles, permissions, users, warehouses, projects, departments, UOMs,
 *   categories, suppliers and products.
 *
 * Credentials are never printed here; local testing passwords come from the
 * TASK-provided values and are written ONLY to the untracked private bootstrap
 * file for reference (see docs/DEMO_DATA_SETUP.md).
 *
 * Usage: node scripts/seed-demo-base.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';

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
if (!['localhost', '127.0.0.1', '::1'].includes(host)) { console.error('Refusing non-local host'); process.exit(1); }

const conn = await mysql.createConnection({
  host, port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER ?? 'root', password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_NAME ?? 'stock_inventory_erp',
});

const now = new Date().toISOString();
const id = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

const COMPANY_ID = 'company_medhavya';
const SUPERADMIN_EMAIL = 'shivajitiwari@gmail.com';
const COMPANY_ADMIN_EMAIL = 'shivajitiwariint@gmail.com';
const LOCAL_TEST_PASSWORD = process.env.DEMO_PASSWORD;
if (!LOCAL_TEST_PASSWORD) throw Error('Supply DEMO_PASSWORD for disposable fixtures only');

const MODULES = [
  'dashboard', 'inventory', 'masters', 'suppliers', 'warehouses', 'mreq', 'pr', 'rfq', 'po',
  'gate-entry', 'grn', 'mrn', 'quality', 'mis', 'mrtn', 'transfers', 'purchase-returns',
  'counts', 'adjustments', 'invoices', 'dmr', 'ocr', 'approvals', 'reports', 'notifications',
  'users', 'backup', 'support',
];

const ALL_PERMS = Object.fromEntries(
  ['dashboard', 'products', 'inventory', 'warehouses', 'suppliers', 'contractors', 'stock-management', 'stock-issues',
   'stock-transfers', 'supply-receipts', 'users', 'notifications', 'audit-logs', 'reports', 'alerts', 'dmr', 'mreq',
   'pr', 'po', 'grn', 'gate-entry', 'approvals', 'rfq', 'ocr', 'support', 'settings']
    .map((page) => [page, { view: true, add: true, edit: true, approve: true, delete: true }])
);

const rolePermissions = (pages, actions = ['view']) =>
  Object.fromEntries(pages.map((page) => [page, Object.fromEntries(actions.map((a) => [a, true]))]));

try {
  console.log('Seeding base demo environment…');
  const pwHash = await bcrypt.hash(LOCAL_TEST_PASSWORD, 12);

  // ── Company ────────────────────────────────────────────────────────────────
  await conn.query(
    `INSERT INTO companies (id, code, name, legalName, country, city, state, status, plan, createdAt, updatedAt)
     VALUES (?, 'MEDHAVYA', 'Medhavya', 'Medhavya', 'India', 'Mumbai', 'Maharashtra', 'ACTIVE', 'DEVELOPMENT', NOW(), NOW())
     ON DUPLICATE KEY UPDATE name = VALUES(name)`,
    [COMPANY_ID]
  );

  // ── Roles ──────────────────────────────────────────────────────────────────
  const ROLES = [
    ['Company Administrator', 'ADMIN', ALL_PERMS, 1, 1],
    ['Purchase Manager', 'PURCHASE_MANAGER', rolePermissions(['dashboard', 'pr', 'po', 'rfq', 'supply-receipts', 'reports', 'approvals'], ['view', 'add', 'edit', 'approve']), 0, 0],
    ['Store Manager', 'STORE_MANAGER', rolePermissions(['dashboard', 'inventory', 'warehouses', 'grn', 'stock-management', 'stock-issues', 'reports'], ['view', 'add', 'edit', 'approve']), 0, 0],
    ['Procurement Officer', 'PROCUREMENT_OFFICER', rolePermissions(['dashboard', 'pr', 'po', 'rfq', 'suppliers'], ['view', 'add', 'edit']), 0, 0],
    ['Storekeeper', 'STOREKEEPER', rolePermissions(['dashboard', 'inventory', 'grn', 'stock-issues', 'gate-entry'], ['view', 'add', 'edit']), 0, 0],
    ['Quality Inspector', 'QUALITY_INSPECTOR', rolePermissions(['dashboard', 'grn'], ['view', 'edit', 'approve']), 0, 0],
    ['Finance Manager', 'FINANCE_MANAGER', rolePermissions(['dashboard', 'po', 'reports', 'approvals'], ['view', 'approve']), 0, 0],
    ['Project Manager', 'PROJECT_MANAGER', rolePermissions(['dashboard', 'mreq', 'approvals', 'reports'], ['view', 'add', 'approve']), 0, 0],
    ['Approver', 'APPROVER', rolePermissions(['dashboard', 'approvals'], ['view', 'approve']), 0, 0],
    ['Auditor', 'AUDITOR', rolePermissions(['dashboard', 'audit-logs', 'reports'], ['view']), 0, 0],
  ];
  for (const [name, key, perms, isSystem, isAdmin] of ROLES) {
    await conn.query(
      `INSERT INTO roles (id, companyId, name, \`key\`, description, isSystem, isAdmin, permissions, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      [id('role'), COMPANY_ID, name, key, `${name} role`, isSystem, isAdmin, JSON.stringify(perms), now, now]
    );
  }

  // ── Accounts ───────────────────────────────────────────────────────────────
  const mkUser = async (userId, name, email, role, permissions, mustChange) => {
    await conn.query(
      `INSERT INTO users (id, companyId, name, email, password, role, status, permissions, mustChangePassword, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE email = VALUES(email)`,
      [userId, COMPANY_ID, name, email, pwHash, role, JSON.stringify(permissions), mustChange, now, now]
    );
    await conn.query(
      `INSERT INTO company_memberships (id, companyId, userId, role, permissions, status)
       VALUES (?, ?, ?, ?, '{}', 'ACTIVE')
       ON DUPLICATE KEY UPDATE role = VALUES(role), status = 'ACTIVE'`,
      [id('mem'), COMPANY_ID, userId, role]
    );
  };

  // Platform Super Admin - separate identity, never company-scoped permissions.
  await mkUser('usr_superadmin', 'Platform Super Admin', SUPERADMIN_EMAIL, 'ADMIN', {}, 0);
  // Company Administrator - full company permissions, forced password change.
  await mkUser('usr_company_admin', 'Shivaji Tiwari', COMPANY_ADMIN_EMAIL, 'ADMIN', ALL_PERMS, 1);

  const demoUsers = [
    ['usr_demo_purchase', 'Priya Nair', 'purchase.manager@medhavya.local', 'INVENTORY_MANAGER', rolePermissions(['dashboard', 'pr', 'po', 'rfq', 'suppliers', 'reports', 'approvals'], ['view', 'add', 'edit', 'approve'])],
    ['usr_demo_store', 'Ramesh Patil', 'store.manager@medhavya.local', 'INVENTORY_MANAGER', rolePermissions(['dashboard', 'inventory', 'warehouses', 'grn', 'stock-management', 'stock-issues', 'reports'], ['view', 'add', 'edit', 'approve'])],
    ['usr_demo_procure', 'Anita Desai', 'procurement@medhavya.local', 'STAFF', rolePermissions(['dashboard', 'pr', 'po', 'rfq', 'suppliers'], ['view', 'add', 'edit'])],
    ['usr_demo_keeper', 'Suresh Kadam', 'storekeeper@medhavya.local', 'STAFF', rolePermissions(['dashboard', 'inventory', 'grn', 'stock-issues', 'gate-entry'], ['view', 'add', 'edit'])],
    ['usr_demo_quality', 'Kavita Joshi', 'quality@medhavya.local', 'STAFF', rolePermissions(['dashboard', 'grn'], ['view', 'edit', 'approve'])],
    ['usr_demo_finance', 'Arun Mehta', 'finance@medhavya.local', 'STAFF', rolePermissions(['dashboard', 'po', 'reports', 'approvals'], ['view', 'approve'])],
    ['usr_demo_project', 'Neha Kulkarni', 'project.manager@medhavya.local', 'STAFF', rolePermissions(['dashboard', 'mreq', 'approvals', 'reports'], ['view', 'add', 'approve'])],
    ['usr_demo_approver', 'Vikram Shah', 'approver@medhavya.local', 'STAFF', rolePermissions(['dashboard', 'approvals'], ['view', 'approve'])],
    ['usr_demo_auditor', 'Meera Iyer', 'auditor@medhavya.local', 'STAFF', rolePermissions(['dashboard', 'audit-logs', 'reports'], ['view'])],
  ];
  for (const [userId, name, email, role, perms] of demoUsers) {
    await mkUser(userId, name, email, role, perms, 1);
  }

  // ── Modules & OCR settings ────────────────────────────────────────────────
  for (const moduleKey of MODULES) {
    await conn.query(
      `INSERT INTO company_modules (id, companyId, moduleKey, enabled) VALUES (?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE enabled = 1`,
      [id('mod'), COMPANY_ID, moduleKey]
    );
  }
  await conn.query(
    `INSERT INTO ocr_settings (companyId, enabled, monthlyPageLimit, dailyPageLimit) VALUES (?, 1, 1000, 100)
     ON DUPLICATE KEY UPDATE enabled = 1`,
    [COMPANY_ID]
  );

  // ── Warehouses ────────────────────────────────────────────────────────────
  const WAREHOUSES = [
    ['wh_main', 'Main Warehouse', 'Mumbai', 'Central store'],
    ['wh_site_a', 'Site A Store', 'Pune', 'Project site A'],
    ['wh_site_b', 'Site B Store', 'Nashik', 'Project site B'],
  ];
  for (const [whId, name, location, address] of WAREHOUSES) {
    await conn.query(
      `INSERT INTO warehouses (id, companyId, name, location, address, manager, capacity, currentUsage, status, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, 'Shivaji Tiwari', 0, 0, 'ACTIVE', ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      [whId, COMPANY_ID, name, location, address, now, now]
    );
  }

  // ── Projects / departments / UOMs / categories / suppliers ───────────────
  const PROJECTS = [['PRJ-001', 'Skyline Tower'], ['PRJ-002', 'Highway Extension'], ['PRJ-003', 'Metro Station'], ['PRJ-004', 'Industrial Park'], ['PRJ-005', 'Residential Complex']];
  for (const [code, name] of PROJECTS) {
    await conn.query(
      `INSERT INTO projects (id, companyId, code, name, city, state) VALUES (?, ?, ?, ?, 'Mumbai', 'Maharashtra')
       ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      [id('prj'), COMPANY_ID, code, name]
    );
  }
  const DEPARTMENTS = [['DEP-01', 'Civil'], ['DEP-02', 'Electrical'], ['DEP-03', 'Stores'], ['DEP-04', 'Procurement'], ['DEP-05', 'Finance']];
  for (const [code, name] of DEPARTMENTS) {
    await conn.query(
      `INSERT INTO departments (id, companyId, code, name) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      [id('dep'), COMPANY_ID, code, name]
    );
  }
  const UOMS = [['NOS', 'Numbers'], ['BAG', 'Bag'], ['KG', 'Kilogram'], ['MT', 'Metric Ton'], ['MTR', 'Metre'], ['SQFT', 'Square Feet'], ['CFT', 'Cubic Feet'], ['CBM', 'Cubic Metre'], ['LTR', 'Litre'], ['BDL', 'Bundle'], ['BOX', 'Box'], ['PKT', 'Packet'], ['QTL', 'Quintal'], ['RFT', 'Running Feet'], ['SET', 'Set']];
  for (const [code, name] of UOMS) {
    await conn.query(
      `INSERT INTO uoms (id, companyId, code, name) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      [id('uom'), COMPANY_ID, code, name]
    );
  }
  const CATEGORIES = ['Cement', 'Steel', 'Aggregate', 'Bricks', 'Electrical', 'Plumbing', 'Paint', 'Hardware', 'Safety', 'Miscellaneous'];
  for (const name of CATEGORIES) {
    await conn.query(
      `INSERT INTO categories (id, companyId, name) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      [id('cat'), COMPANY_ID, name]
    );
  }

  const SUPPLIER_NAMES = ['Ultra Cement Traders', 'Steel Mart Suppliers', 'Sharma Electricals', 'Rajasthan Aggregates', 'Brick House Industries', 'Aqua Plumbing Depot', 'Colorworld Paints', 'National Hardware', 'SafeSite Equipment', 'Prime Materials Co', 'Metro Steel Works', 'Deccan Cements', 'Konkan Sand Supply', 'Sunrise Electricals', 'Pipes & Fittings Ltd', 'Paint Gallery', 'Tools Junction', 'Industrial Fasteners', 'Green Safety Products', 'United Traders'];
  for (let i = 0; i < SUPPLIER_NAMES.length; i++) {
    await conn.query(
      `INSERT INTO suppliers (id, companyId, name, status, createdAt) VALUES (?, ?, ?, 'ACTIVE', ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      [`sup_demo_${String(i + 1).padStart(2, '0')}`, COMPANY_ID, SUPPLIER_NAMES[i], now]
    );
  }

  // ── Products (100) ────────────────────────────────────────────────────────
  const MATERIALS = [
    ['OPC 53 Cement', 'Cement', 'BAG', 380], ['PPC Cement', 'Cement', 'BAG', 360], ['TMT Steel 12mm', 'Steel', 'KG', 62],
    ['TMT Steel 16mm', 'Steel', 'KG', 61], ['TMT Steel 20mm', 'Steel', 'KG', 60], ['River Sand', 'Aggregate', 'CFT', 45],
    ['Crushed Aggregate 20mm', 'Aggregate', 'CFT', 38], ['Red Bricks', 'Bricks', 'NOS', 8], ['AAC Blocks', 'Bricks', 'NOS', 55],
    ['PVC Pipe 4in', 'Plumbing', 'MTR', 210], ['PVC Pipe 2in', 'Plumbing', 'MTR', 120], ['CPVC Elbow', 'Plumbing', 'NOS', 45],
    ['Copper Wire 1.5sqmm', 'Electrical', 'MTR', 18], ['Copper Wire 2.5sqmm', 'Electrical', 'MTR', 28],
    ['MCB 16A', 'Electrical', 'NOS', 320], ['LED Panel Light', 'Electrical', 'NOS', 450],
    ['Wall Putty', 'Paint', 'BAG', 480], ['Emulsion Paint White', 'Paint', 'LTR', 260], ['Primer', 'Paint', 'LTR', 180],
    ['Nails 2in', 'Hardware', 'KG', 90], ['Wood Screws', 'Hardware', 'BOX', 150],
    ['Helmet', 'Safety', 'NOS', 180], ['Safety Gloves', 'Safety', 'PKT', 120], ['HDPE Sheet', 'Miscellaneous', 'SQFT', 22],
  ];
  let productCount = 0;
  for (let i = 0; i < 100; i++) {
    const [baseName, category, unit, price] = MATERIALS[i % MATERIALS.length];
    const variant = i >= MATERIALS.length ? ` - Batch ${Math.floor(i / MATERIALS.length) + 1}` : '';
    productCount++;
    await conn.query(
      `INSERT INTO products (id, companyId, name, sku, category, unitType, price, minQuantity, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, 5, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      [`prod_demo_${String(productCount).padStart(3, '0')}`, COMPANY_ID, `${baseName}${variant}`,
       `MED-${String(productCount).padStart(3, '0')}`, category, unit, price, now, now]
    );
  }

  // ── Bootstrap credential reference (untracked, private) ──────────────────
  const bootstrapDir = path.join(ROOT, process.env.STORAGE_PATH ?? './storage', 'private');
  fs.mkdirSync(bootstrapDir, { recursive: true });
  fs.writeFileSync(
    path.join(bootstrapDir, 'bootstrap-credentials.txt'),
    [
      'LOCAL DEVELOPMENT CREDENTIALS - do not commit, do not share',
      '',
      `Platform Super Admin: ${SUPERADMIN_EMAIL} / ${LOCAL_TEST_PASSWORD}`,
      `Company Admin:       ${COMPANY_ADMIN_EMAIL} / ${LOCAL_TEST_PASSWORD} (password change required at first login)`,
      '',
      'Demo user accounts use the same local test password and are listed in docs/DEMO_DATA_SETUP.md.',
      'Change all passwords before any production use.',
    ].join('\n'),
    { mode: 0o600 }
  );

  console.log('Base seed complete:');
  console.log(`  Company: ${COMPANY_ID} (Medhavya)`);
  console.log('  Accounts: 2 admins + 9 demo users, 10 roles');
  console.log('  Masters: 3 warehouses, 5 projects, 5 departments, 15 UOMs, 10 categories, 20 suppliers, 100 products');
  console.log(`  Credentials written to private bootstrap file (not printed).`);
} finally {
  await conn.end();
}
