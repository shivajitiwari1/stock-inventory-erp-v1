/**
 * Production verification: signs in as the freshly provisioned company admin on
 * the deployed Vercel site and creates a coherent dummy dataset through the
 * real HTTP API (auth, CSRF, permissions, Postgres tenant schema, Storage):
 *
 *   warehouse -> supplier -> products (opening stock) -> staff user
 *   -> purchase order (submitted for approval)
 *   -> direct GRN + attachment (Supabase Storage) + post (stock ledger)
 *   -> page smoke checks and inventory assertion
 *
 * Run: node tests/web/prod-dummy-data.mjs
 */
import fs from 'node:fs';

const base = process.env.PROD_BASE ?? 'https://stock-inventory-erp-v1.vercel.app';
const company = JSON.parse(fs.readFileSync('storage/private/test-company.json', 'utf8'));

let passed = 0;
let failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.log(`FAIL ${name}`, detail === undefined ? '' : JSON.stringify(detail).slice(0, 400)); }
};

let cookie = '';
let csrf = '';
async function call(url, body, method, extra = {}) {
  const headers = { origin: base, cookie, 'x-erp-csrf': csrf, ...extra.headers };
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(base + url, { method: method ?? (body === undefined ? 'GET' : 'POST'), headers, body: payload, redirect: 'manual' });
  const type = res.headers.get('content-type') ?? '';
  const data = type.includes('json') ? await res.json() : await res.text();
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  if (data && typeof data === 'object' && data.csrf) csrf = data.csrf;
  return { status: res.status, data };
}

// ---- 1. Sign in ----
const login = await call('/api/auth/login', { email: company.email, password: company.password });
check('company admin login on production', login.status === 200 && login.data.mustChangePassword === false, login);
if (login.status !== 200) process.exit(1);

const me = await call('/api/auth/me');
check('session recognized (/api/auth/me)', me.status === 200 && me.data?.id && me.data?.companyId, me);

// ---- 2. Warehouse ----
let warehouses = (await call('/api/warehouses')).data;
check('warehouses endpoint', Array.isArray(warehouses), warehouses);
let wh = (warehouses ?? []).find((w) => w.name === 'Pune Central Warehouse');
if (!wh) {
  const res = await call('/api/warehouses', {
    name: 'Pune Central Warehouse',
    location: 'Pune, Maharashtra',
    address: 'Plot 14, MIDC Bhosari, Pune 411026',
    manager: 'Rohit Deshmukh',
    capacity: 5000,
    currentUsage: 0,
    status: 'ACTIVE',
  });
  check('warehouse created', res.status === 201 && res.data.id, res);
  wh = res.data;
}

// ---- 3. Supplier ----
const suppliersRes = await call('/api/suppliers');
const suppliers = Array.isArray(suppliersRes.data) ? suppliersRes.data : [];
check('suppliers endpoint', suppliersRes.status === 200 && Array.isArray(suppliersRes.data), suppliersRes);
let supplier = suppliers.find((s) => s.name === 'Sahyadri Components Pvt Ltd');
if (!supplier) {
  const res = await call('/api/suppliers', {
    name: 'Sahyadri Components Pvt Ltd',
    email: 'sales@sahyadricomponents.example',
    phone: '020-27120000',
    address: 'Gat No. 220, Chakan MIDC, Pune',
    city: 'Pune',
    country: 'India',
  });
  check('supplier created', res.status === 201 && res.data.id, res);
  supplier = res.data;
}

// ---- 4. Products (with opening stock) ----
const productDefs = [
  { name: 'Steel Bracket 50mm', description: 'Galvanized mounting bracket', unitType: 'PCS', price: 45, openingQuantity: 120, minQuantity: 20 },
  { name: 'Hex Bolt M8 x 40', description: 'Zinc plated hex bolt', unitType: 'PCS', price: 6.5, openingQuantity: 800, minQuantity: 100 },
];
const productsRes = await call('/api/products');
let products = Array.isArray(productsRes.data) ? productsRes.data : [];
check('products endpoint', productsRes.status === 200 && Array.isArray(productsRes.data), productsRes);
const created = {};
for (const def of productDefs) {
  let p = (products ?? []).find((x) => x.name === def.name);
  if (!p) {
    const res = await call('/api/products', {
      ...def,
      warehouseId: wh.id,
      supplierId: supplier.id,
      supplierName: supplier.name,
    });
    check(`product created: ${def.name}`, res.status === 201 && res.data.id, res);
    p = res.data;
  }
  created[def.name] = p;
}

// ---- 5. Staff user ----
const users = await call('/api/users');
check('users endpoint', users.status === 200 && Array.isArray(users.data.users), users);
const staffEmail = 'neha.kulkarni@example.com';
if (!(users.data.users ?? []).some((u) => u.email === staffEmail)) {
  const res = await call('/api/users', {
    name: 'Neha Kulkarni',
    email: staffEmail,
    password: 'Staff#' + Math.random().toString(36).slice(2, 8) + 'a1',
    role: 'STORE_KEEPER',
    permissions: { inventory: { view: true, add: true, edit: true }, grn: { view: true, add: true, edit: true } },
  });
  check('staff user created (STORE_KEEPER)', res.status === 201 && res.data.id, res);
}

// ---- 6. Purchase order -> submit for approval ----
let po = null;
const existingPos = await call('/api/po?page=1&pageSize=20');
const poRows = Array.isArray(existingPos.data) ? existingPos.data : (existingPos.data.rows ?? existingPos.data.data ?? []);
po = poRows.find((r) => r.remarks === 'Production dummy data - Q4 restock');
if (!po) {
  const res = await call('/api/po', {
    supplierId: supplier.id,
    warehouseId: wh.id,
    projectSite: 'Pune Plant',
    department: 'Stores',
    orderDate: '2026-12-20',
    expectedDate: '2026-12-27',
    paymentTerms: 'Net 30',
    deliveryTerms: 'Ex-works Chakan',
    remarks: 'Production dummy data - Q4 restock',
    items: [
      { productId: created['Steel Bracket 50mm'].id, orderedQty: 60, rate: 42, taxPercent: 18, hsn: '7326' },
      { productId: created['Hex Bolt M8 x 40'].id, orderedQty: 200, rate: 5.5, taxPercent: 18, hsn: '7318' },
    ],
  });
  check('purchase order created', res.status === 201 && res.data.id && res.data.docNo, res);
  if (res.status === 201) {
    const detail = await call(`/api/po/${res.data.id}`);
    check('purchase order detail + 2 items', detail.status === 200 && detail.data.items?.length === 2, detail.data?.items);
    const submit = await call(`/api/po/${res.data.id}`, { action: 'submit', comment: 'Submitted for verification' });
    check('purchase order submitted for approval', submit.status === 200 && submit.data.status === 'SUBMITTED', submit);
    po = { id: res.data.id, docNo: res.data.docNo };
  }
}

// ---- 7. Direct GRN (no PO) -> attach file -> post ----
let grn = null;
const existingGrns = await call('/api/grn?page=1&pageSize=20');
const grnRows = Array.isArray(existingGrns.data) ? existingGrns.data : (existingGrns.data.rows ?? existingGrns.data.data ?? []);
grn = grnRows.find((r) => r.remarks === 'Production dummy data - opening dispatch');
if (!grn) {
  const res = await call('/api/grn', {
    warehouseId: wh.id,
    supplierId: supplier.id,
    supplierName: supplier.name,
    receiptDate: '2026-12-20',
    billNo: 'SC/2026/0412',
    challanNo: 'CH-8841',
    vehicleNo: 'MH12 AB 4590',
    receivedBy: 'Rohit Deshmukh',
    inspectedBy: 'Neha Kulkarni',
    projectName: 'Pune Plant',
    remarks: 'Production dummy data - opening dispatch',
    items: [
      { productId: created['Steel Bracket 50mm'].id, receivedQty: 60, acceptedQty: 60, rejectedQty: 0, damagedQty: 0, rate: 42 },
      { productId: created['Hex Bolt M8 x 40'].id, receivedQty: 200, acceptedQty: 198, rejectedQty: 0, damagedQty: 2, rate: 5.5 },
    ],
  });
  check('GRN draft created', res.status === 201 && res.data.id && res.data.docNo, res);
  if (res.status === 201) grn = { id: res.data.id, docNo: res.data.docNo };
}

if (grn?.id && created['Steel Bracket 50mm']) {
  // Attachment upload -> Supabase Storage (private bucket) + metadata row.
  const existingAtt = await call(`/api/grn/${grn.id}/attachments`);
  if (existingAtt.status === 200 && (existingAtt.data ?? []).length === 0) {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );
    const form = new FormData();
    form.append('category', 'SUPPLIER_INVOICE');
    form.append('file', new Blob([png], { type: 'image/png' }), 'invoice-SC-2026-0412.png');
    const up = await call(`/api/grn/${grn.id}/attachments`, form);
    check('GRN attachment uploaded to Supabase Storage', up.status === 201 && up.data?.id && up.data?.url?.startsWith('/api/files/'), up);
    if (up.status === 201) {
      const file = await fetch(base + up.data.url, { headers: { cookie, origin: base } });
      const buf = Buffer.from(await file.arrayBuffer());
      check('stored attachment readable back via /api/files', file.status === 200 && buf.length === png.length, { status: file.status, bytes: buf.length });
    }
    const list = await call(`/api/grn/${grn.id}/attachments`);
    check('attachment listed on GRN', list.status === 200 && (list.data ?? []).length === 1, list);
  }

  if (String(grn.status ?? '').toUpperCase() === 'POSTED') {
    check('GRN posted to stock ledger (already posted)', true);
  } else {
    const post = await call(`/api/grn/${grn.id}`, { action: 'post', comment: 'Posted during production verification' });
    check('GRN posted to stock ledger', post.status === 200 && post.data?.status === 'POSTED', post);
  }
}

// ---- 8. Inventory + pages ----
const inventory = await call('/api/inventory');
check('inventory endpoint', inventory.status === 200, inventory.status);
const inv = Array.isArray(inventory.data) ? inventory.data : (inventory.data.rows ?? []);
const bracketRow = inv.find((r) => (r.productName ?? r.name) === 'Steel Bracket 50mm' || r.productId === created['Steel Bracket 50mm']?.id);
const boltRow = inv.find((r) => (r.productName ?? r.name) === 'Hex Bolt M8 x 40' || r.productId === created['Hex Bolt M8 x 40']?.id);
const qty = (r) => Number(r?.availableQuantity ?? r?.quantity ?? 0);
check('Steel Bracket stock = 120 opening + 60 GRN = 180', qty(bracketRow) === 180, bracketRow);
check('Hex Bolt stock = 800 opening + 198 accepted = 998', qty(boltRow) === 998, boltRow);

for (const page of ['/dashboard', '/inventory', '/products', '/suppliers', '/warehouses', '/po', '/grn', '/users', '/reports', '/stock-ledger']) {
  const res = await call(page);
  check(`page loads: ${page}`, res.status === 200, typeof res.data === 'string' ? res.data.slice(0, 80) : res.status);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
