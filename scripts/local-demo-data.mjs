/**
 * Large demo/test dataset for local development (clearly labelled, regenerable).
 *
 * - Deterministic (seeded) so runs are reproducible.
 * - Deletes only rows created by this script (`demo` marker ids) before reseeding.
 * - Stock is internally consistent: inventory balance == SUM(stock_ledger).
 *
 * Usage: node scripts/local-demo-data.mjs
 */
import fs from 'fs';
import mysql from 'mysql2/promise';

function loadEnv() {
  if (!fs.existsSync('.env')) return;
  for (const line of fs.readFileSync('.env', 'utf-8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
loadEnv();

const COMPANY = 'company_medhavya';
const conn = await mysql.createConnection({
  host: '127.0.0.1', user: process.env.DB_USER ?? 'root',
  password: process.env.DB_PASSWORD ?? '', database: process.env.DB_NAME ?? 'stock_inventory_erp',
});

// ── deterministic pseudo-random ──
let seed = 42;
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const randInt = (min, max) => min + Math.floor(rand() * (max - min + 1));
const pick = (arr) => arr[randInt(0, arr.length - 1)];
const money = (n) => Number(n).toFixed(2);
const pad = (n, w = 4) => String(n).padStart(w, '0');
const now = new Date().toISOString();
const daysAgo = (d) => new Date(Date.now() - d * 86400000).toISOString().slice(0, 19).replace('T', ' '); // MySQL DATETIME safe
const dateAgo = (d) => daysAgo(d).slice(0, 10);

const WAREHOUSES = [
  ['wh_main', 'Main Warehouse', 'Head Office'],
  ...Array.from({ length: 5 }, (_, i) => [`demo_wh_${i + 1}`, `Site Store - Phase ${i + 1}`, `Project Site ${String.fromCharCode(65 + i)}`]),
];
const SUPPLIER_NAMES = ['UltraTech Traders', 'SteelMart India', 'Paint House', 'Shree Cement Depot', 'Kumar Hardware', 'Ganesh Electricals', 'Bharat Steel Co', 'Om Timber Mart', 'Sri Plumbing Works', 'Nova Paints', 'Jyoti Tools', 'Maha Sand Supply', 'Rajesh Brick Kiln', 'Metro Glass Works', 'Sunlight Fasteners', 'Prime Chemicals', 'Anand Machinery', 'Laxmi Tiles', 'Vikas Transport', 'Sai Rubber Works', 'Kiran Safety Gear', 'Prakash Pipes', 'Dev Stone Crusher', 'Mangal Steel', 'Champion Cement'];
const CONTRACTOR_NAMES = ['Ramesh Constructions', 'Suresh Electricals', 'Mahesh Plumbing', 'Kapoor Civil Works', 'Yadav Fabricators', 'Sharma Interiors', 'Patel Earthmovers', 'Joshi Contractors', 'Khan Transport', 'Gupta Steel Erectors', 'Nair Electricals', 'Deshmukh Builders', 'Iyer Painting Co', 'Rao Plumbing Works', 'Singh Carpentry'];
const PRODUCTS = [
  ['Cement Bag (OPC 53)', 'PCS', 380, 20], ['Cement Bag (PPC)', 'PCS', 360, 20], ['Steel Rod 8mm', 'KG', 66, 100],
  ['Steel Rod 12mm', 'KG', 68, 100], ['Steel Rod 16mm', 'KG', 70, 100], ['Wall Paint - White', 'LTR', 240, 10],
  ['Wall Paint - Ivory', 'LTR', 245, 10], ['River Sand', 'CFT', 55, 50], ['Red Bricks', 'PCS', 8, 500],
  ['Fly Ash Bricks', 'PCS', 9, 500], ['PVC Pipe 2in', 'MTR', 85, 30], ['PVC Pipe 4in', 'MTR', 120, 30],
  ['Claw Hammer', 'PCS', 350, 5], ['Safety Helmet', 'PCS', 180, 10], ['Gloves Pair', 'PAIR', 60, 20],
  ['Welding Rod', 'KG', 210, 10], ['Angle Grinder Disc', 'PCS', 90, 10], ['Copper Wire 2.5sqmm', 'MTR', 28, 100],
  ['MCB 16A', 'PCS', 420, 10], ['Switch Board', 'PCS', 150, 10], ['Water Tank 1000L', 'PCS', 6500, 2],
  ['PVC Elbow 4in', 'PCS', 45, 20], ['Gate Valve 2in', 'PCS', 620, 5], ['White Cement', 'KG', 22, 50],
  ['Tile Adhesive', 'BAG', 340, 15],
];

try {
  await conn.beginTransaction();

  // ── clean previous demo rows (only demo-marked ids) ──
  const demoCleanup = [
    "DELETE FROM approval_steps WHERE requestId IN (SELECT id FROM approval_requests WHERE docType IN ('MREQ','PR','PO') AND docId LIKE 'demo_%')",
    "DELETE FROM approval_requests WHERE docType IN ('MREQ','PR','PO') AND docId LIKE 'demo_%'",
    "DELETE FROM grn_items WHERE grnId LIKE 'demo_%'", "DELETE FROM grn_receipts WHERE id LIKE 'demo_%'",
    "DELETE FROM purchase_order_items WHERE poId LIKE 'demo_%'", "DELETE FROM purchase_orders WHERE id LIKE 'demo_%'",
    "DELETE FROM mreq_items WHERE mreqId LIKE 'demo_%'", "DELETE FROM mreq_requests WHERE id LIKE 'demo_%'",
    "DELETE FROM purchase_requisition_items WHERE prId LIKE 'demo_%'", "DELETE FROM purchase_requisitions WHERE id LIKE 'demo_%'",
    "DELETE FROM gate_entries WHERE id LIKE 'demo_%'",
    "DELETE FROM stock_ledger WHERE sourceId LIKE 'demo_%'", "DELETE FROM stock_movements WHERE id LIKE 'demo_%'",
    "DELETE FROM stock_issues WHERE id LIKE 'demo_%'", "DELETE FROM stock_transfers WHERE id LIKE 'demo_%'",
    "DELETE FROM supply_receipts WHERE id LIKE 'demo_%'", "DELETE FROM inventory WHERE id LIKE 'demo_%'",
    "DELETE FROM notifications WHERE id LIKE 'demo_%'", "DELETE FROM audit_logs WHERE id LIKE 'demo_%'",
    "DELETE FROM products WHERE id LIKE 'demo_prd_%'", "DELETE FROM suppliers WHERE id LIKE 'demo_sup_%'",
    "DELETE FROM contractors WHERE id LIKE 'demo_con_%'", "DELETE FROM warehouses WHERE id LIKE 'demo_wh_%'",
    // earlier demo script generation
    "DELETE FROM purchase_order_items WHERE poId = 'po_demo_1'", "DELETE FROM purchase_orders WHERE id = 'po_demo_1'",
    "DELETE FROM stock_ledger WHERE sourceId = 'DEMO-SEED'", "DELETE FROM stock_movements WHERE id LIKE 'mv_demo_%'",
    "DELETE FROM inventory WHERE id LIKE 'inv_demo_%'", "DELETE FROM products WHERE id LIKE 'prd_demo_%'",
    "DELETE FROM suppliers WHERE id LIKE 'sup_demo_%'", "DELETE FROM contractors WHERE id LIKE 'con_demo_%'",
    "DELETE FROM warehouses WHERE id LIKE 'wh_site%'",
  ];
  for (const sql of demoCleanup) await conn.query(sql);

  // ── masters ──
  for (const [id, name, location] of WAREHOUSES) {
    await conn.query(
      `INSERT INTO warehouses (id, companyId, name, location, capacity, currentUsage, status, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, 0, 0, 'ACTIVE', ?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      [id, COMPANY, name, location, now, now]
    );
  }
  const supplierIds = [];
  for (let i = 0; i < SUPPLIER_NAMES.length; i++) {
    const id = `demo_sup_${pad(i + 1)}`;
    supplierIds.push(id);
    await conn.query(
      `INSERT INTO suppliers (id, companyId, name, email, phone, city, country, status, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, 'India', 'ACTIVE', ?)`,
      [id, COMPANY, SUPPLIER_NAMES[i], `supplier${i + 1}@demo.local`, `+91 90000 ${pad(i)}`, pick(['Mumbai', 'Pune', 'Nagpur', 'Nashik']), daysAgo(randInt(5, 200))]
    );
  }
  const contractorIds = [];
  for (let i = 0; i < CONTRACTOR_NAMES.length; i++) {
    const id = `demo_con_${pad(i + 1)}`;
    contractorIds.push(id);
    await conn.query(
      `INSERT INTO contractors (id, companyId, name, phone, role, company, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, 'Demo Ltd', ?, ?)`,
      [id, COMPANY, CONTRACTOR_NAMES[i], `+91 91000 ${pad(i)}`, pick(['Civil Contractor', 'Electrical Contractor', 'Plumbing Contractor']), daysAgo(randInt(5, 200)), now]
    );
  }
  const productIds = [];
  for (let i = 0; i < PRODUCTS.length; i++) {
    const [name, unit, price, minQty] = PRODUCTS[i];
    const id = `demo_prd_${pad(i + 1)}`;
    productIds.push(id);
    await conn.query(
      `INSERT INTO products (id, companyId, name, sku, category, unitType, price, minQuantity, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, COMPANY, name, `DEMO-${pad(i + 1)}`, pick(['General', 'Construction', 'Electrical', 'Plumbing']), unit, price, minQty, daysAgo(randInt(5, 200)), now]
    );
  }

  // ── stock activity with a consistent ledger ──
  const balance = new Map(); // `${productId}|${warehouseId}` -> qty
  let ledgerSeq = 0;
  const postStock = async (productId, warehouseId, delta, source) => {
    const key = `${productId}|${warehouseId}`;
    const next = (balance.get(key) ?? 0) + delta;
    if (next < 0) return false;
    balance.set(key, next);
    ledgerSeq++;
    await conn.query(
      `INSERT INTO stock_ledger (id, companyId, productId, warehouseId, bucket, qtyDelta, sourceType, sourceId, actorName)
       VALUES (?, ?, ?, ?, 'AVAILABLE', ?, ?, ?, 'demo')`,
      [`demo_led_${pad(ledgerSeq, 6)}`, COMPANY, productId, warehouseId, delta, source.type, source.id]
    );
    await conn.query(
      `INSERT INTO stock_movements (id, companyId, productId, warehouseId, type, quantity, reason, reference, performedBy, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'demo', ?)`,
      [`demo_mv_${pad(ledgerSeq, 6)}`, COMPANY, productId, warehouseId, delta > 0 ? 'STOCK_IN' : 'STOCK_OUT', Math.abs(delta), source.label ?? source.type, source.id, daysAgo(randInt(1, 120))]
    );
    return true;
  };

  // opening stock
  for (const productId of productIds) {
    for (const warehouseId of WAREHOUSES.filter(() => rand() < 0.55).map((w) => w[0]).concat(WAREHOUSES[0][0])) {
      await postStock(productId, warehouseId, randInt(50, 900), { type: 'OPENING', id: 'demo_open', label: 'Opening stock' });
    }
  }

  // issues
  for (let i = 1; i <= 120; i++) {
    const productId = pick(productIds);
    const warehouseId = pick(WAREHOUSES.map((w) => w[0]));
    const contractorIdx = randInt(0, contractorIds.length - 1);
    const qty = randInt(1, 30);
    if (!(await postStock(productId, warehouseId, -qty, { type: 'MIS', id: `demo_issue_${pad(i)}` }))) continue;
    const [prod] = await conn.query('SELECT name, unitType FROM products WHERE id = ?', [productId]);
    await conn.query(
      `INSERT INTO stock_issues (id, companyId, productId, productName, unit, warehouseId, contractorId, contractorName, quantity, returnedQty, purpose, issuedBy, status, issueDate, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'demo', 'Issued', ?, ?, ?)`,
      [`demo_issue_${pad(i)}`, COMPANY, productId, prod[0].name, prod[0].unitType, warehouseId,
       contractorIds[contractorIdx], CONTRACTOR_NAMES[contractorIdx], qty, pick(['Site work', 'Repair', 'Installation']),
       dateAgo(randInt(1, 90)), daysAgo(randInt(1, 90)), daysAgo(randInt(0, 90))]
    );
  }

  // transfers
  for (let i = 1; i <= 60; i++) {
    const productId = pick(productIds);
    const from = pick(WAREHOUSES.map((w) => w[0]));
    const to = pick(WAREHOUSES.filter((w) => w[0] !== from).map((w) => w[0]));
    const qty = randInt(1, 25);
    if (!(await postStock(productId, from, -qty, { type: 'STN-OUT', id: `demo_tr_${pad(i)}` }))) continue;
    await postStock(productId, to, qty, { type: 'STN-IN', id: `demo_tr_${pad(i)}` });
    const [prod] = await conn.query('SELECT name FROM products WHERE id = ?', [productId]);
    await conn.query(
      `INSERT INTO stock_transfers (id, companyId, fromWarehouseId, toWarehouseId, productId, productName, quantity, status, date)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?)`,
      [`demo_tr_${pad(i)}`, COMPANY, from, to, productId, prod[0].name, qty, daysAgo(randInt(1, 60))]
    );
  }

  // supply receipts
  for (let i = 1; i <= 50; i++) {
    const productId = pick(productIds);
    const warehouseId = pick(WAREHOUSES.map((w) => w[0]));
    const qty = randInt(10, 200);
    const supplierIdx = randInt(0, supplierIds.length - 1);
    await postStock(productId, warehouseId, qty, { type: 'GRN', id: `demo_sr_${pad(i)}` });
    const [prod] = await conn.query('SELECT name, unitType, price FROM products WHERE id = ?', [productId]);
    const amount = qty * Number(prod[0].price);
    await conn.query(
      `INSERT INTO supply_receipts (id, companyId, supplierId, supplierName, warehouseId, warehouseName, dateTime, verifiedBy, totalAmount, gatePassNumber, items, receiptFile, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'demo', ?, ?, ?, '', ?)`,
      [`demo_sr_${pad(i)}`, COMPANY, supplierIds[supplierIdx], SUPPLIER_NAMES[supplierIdx], warehouseId,
       WAREHOUSES.find((w) => w[0] === warehouseId)[1], daysAgo(randInt(1, 90)), money(amount), `GP-${pad(i)}`,
       JSON.stringify([{ productId, productName: prod[0].name, unit: prod[0].unitType, quantity: qty }]), daysAgo(randInt(1, 90))]
    );
  }

  // write final inventory balances (ledger-consistent by construction)
  let invRows = 0;
  for (const [key, qty] of balance) {
    const [productId, warehouseId] = key.split('|');
    invRows++;
    await conn.query(
      `INSERT INTO inventory (id, companyId, productId, warehouseId, totalQuantity, availableQuantity, reservedQuantity, damagedQuantity, lostQuantity, lastUpdated)
       VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, ?)
       ON DUPLICATE KEY UPDATE totalQuantity = VALUES(totalQuantity), availableQuantity = VALUES(availableQuantity), lastUpdated = VALUES(lastUpdated)`,
      [`demo_inv_${pad(invRows, 5)}`, COMPANY, productId, warehouseId, qty, qty, now]
    );
  }

  // ── documents ──
  for (let i = 1; i <= 40; i++) {
    const id = `demo_mreq_${pad(i)}`;
    const status = pick(['DRAFT', 'SUBMITTED', 'APPROVED', 'APPROVED', 'REJECTED']);
    await conn.query(
      `INSERT INTO mreq_requests (id, companyId, docNo, requestorId, requestorName, projectSite, department, requiredDate, priority, purpose, status, createdAt, updatedAt)
       VALUES (?, ?, ?, 'demo', 'Demo User', ?, ?, ?, ?, 'Testing', ?, ?, ?)`,
      [id, COMPANY, `MREQ-D${pad(i)}`, `Site ${randInt(1, 5)}`, pick(['Civil', 'Electrical', 'Stores']), dateAgo(randInt(-20, 30)), pick(['NORMAL', 'HIGH', 'URGENT']), status, daysAgo(randInt(1, 60)), daysAgo(randInt(0, 60))]
    );
    for (let j = 0; j < randInt(1, 4); j++) {
      const productId = pick(productIds);
      const [prod] = await conn.query('SELECT name, unitType FROM products WHERE id = ?', [productId]);
      await conn.query(
        `INSERT INTO mreq_items (id, mreqId, productId, productName, unit, requestedQty, approvedQty) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [`demo_mreqi_${pad(i)}_${j}`, id, productId, prod[0].name, prod[0].unitType, randInt(1, 20), status === 'APPROVED' ? randInt(1, 20) : 0]
      );
    }
  }

  for (let i = 1; i <= 30; i++) {
    const id = `demo_pr_${pad(i)}`;
    await conn.query(
      `INSERT INTO purchase_requisitions (id, companyId, docNo, requestedBy, requestedByName, projectSite, department, requiredDate, priority, purpose, status, createdAt, updatedAt)
       VALUES (?, ?, ?, 'demo', 'Demo User', ?, ?, ?, 'NORMAL', 'Testing', ?, ?, ?)`,
      [id, COMPANY, `PR-D${pad(i)}`, `Site ${randInt(1, 5)}`, pick(['Civil', 'Electrical']), dateAgo(randInt(-10, 30)), pick(['DRAFT', 'SUBMITTED', 'APPROVED']), daysAgo(randInt(1, 45)), daysAgo(randInt(0, 45))]
    );
    for (let j = 0; j < randInt(1, 3); j++) {
      const productId = pick(productIds);
      const [prod] = await conn.query('SELECT name, unitType FROM products WHERE id = ?', [productId]);
      await conn.query(
        `INSERT INTO purchase_requisition_items (id, prId, productId, productName, unit, requestedQty, estimatedRate) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [`demo_pri_${pad(i)}_${j}`, id, productId, prod[0].name, prod[0].unitType, randInt(1, 30), randInt(10, 500)]
      );
    }
  }

  const poIds = [];
  for (let i = 1; i <= 35; i++) {
    const id = `demo_po_${pad(i)}`;
    poIds.push(id);
    const supplierIdx = randInt(0, supplierIds.length - 1);
    const status = pick(['DRAFT', 'SUBMITTED', 'APPROVED', 'ISSUED', 'ISSUED', 'PARTIAL_RECEIVED', 'RECEIVED']);
    await conn.query(
      `INSERT INTO purchase_orders (id, companyId, docNo, supplierId, supplierName, warehouseId, projectSite, orderDate, expectedDate, status, createdBy, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'demo', ?, ?)`,
      [id, COMPANY, `PO-D${pad(i)}`, supplierIds[supplierIdx], SUPPLIER_NAMES[supplierIdx], pick(WAREHOUSES.map((w) => w[0])),
       `Site ${randInt(1, 5)}`, dateAgo(randInt(5, 70)), dateAgo(randInt(-15, 20)), status, daysAgo(randInt(1, 70)), daysAgo(randInt(0, 70))]
    );
    for (let j = 0; j < randInt(1, 4); j++) {
      const productId = pick(productIds);
      const [prod] = await conn.query('SELECT name, unitType FROM products WHERE id = ?', [productId]);
      const ordered = randInt(5, 100);
      const received = ['PARTIAL_RECEIVED', 'RECEIVED'].includes(status) ? (status === 'RECEIVED' ? ordered : Math.floor(ordered / 2)) : 0;
      await conn.query(
        `INSERT INTO purchase_order_items (id, poId, productId, productName, unit, orderedQty, rate, taxPercent, receivedQty, acceptedQty) VALUES (?, ?, ?, ?, ?, ?, ?, 18, ?, ?)`,
        [`demo_poi_${pad(i)}_${j}`, id, productId, prod[0].name, prod[0].unitType, ordered, randInt(10, 600), received, received]
      );
    }
  }

  for (let i = 1; i <= 30; i++) {
    const id = `demo_grn_${pad(i)}`;
    const poId = pick(poIds.filter((_, idx) => idx < 35));
    const [po] = await conn.query('SELECT supplierId, supplierName, warehouseId FROM purchase_orders WHERE id = ?', [poId]);
    const [poItems] = await conn.query('SELECT id, productId, productName, unit, rate, orderedQty FROM purchase_order_items WHERE poId = ? LIMIT 2', [poId]);
    const status = pick(['DRAFT', 'POSTED', 'POSTED']);
    await conn.query(
      `INSERT INTO grn_receipts (id, companyId, docNo, poId, supplierId, supplierName, warehouseId, billNo, challanNo, vehicleNo, receivedBy, receiptDate, status, createdBy, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'demo', ?, ?, 'demo', ?, ?)`,
      [id, COMPANY, `GRN-D${pad(i)}`, poId, po[0].supplierId, po[0].supplierName, po[0].warehouseId, `BILL-${pad(i)}`, `CH-${pad(i)}`, `MH-${randInt(10, 99)}-${pad(randInt(1000, 9999))}`, dateAgo(randInt(1, 30)), status, daysAgo(randInt(1, 30)), daysAgo(randInt(0, 30))]
    );
    for (const [j, item] of poItems.entries()) {
      const received = Math.min(Number(item.orderedQty), randInt(1, 30));
      await conn.query(
        `INSERT INTO grn_items (id, grnId, poItemId, productId, productName, unit, orderedQty, receivedQty, acceptedQty, rejectedQty, damagedQty, rate) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`,
        [`demo_grni_${pad(i)}_${j}`, id, item.id, item.productId, item.productName, item.unit, item.orderedQty, received, received, item.rate]
      );
    }
  }

  for (let i = 1; i <= 60; i++) {
    const poId = pick(poIds);
    const [po] = await conn.query('SELECT supplierId, supplierName FROM purchase_orders WHERE id = ?', [poId]);
    await conn.query(
      `INSERT INTO gate_entries (id, companyId, docNo, poId, supplierId, supplierName, entryDate, vehicleNo, driverName, transporterName, challanNo, billNo, materialSummary, status, createdBy, createdByName, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Driver', 'Demo Transport', ?, ?, 'Material for site', ?, 'demo', 'Demo User', ?, ?)`,
      [`demo_ge_${pad(i)}`, COMPANY, `GE-D${pad(i)}`, poId, po[0].supplierId, po[0].supplierName, dateAgo(randInt(1, 45)),
       `MH-${randInt(10, 99)}-${pad(randInt(1000, 9999))}`, `CH-${pad(i)}`, `BILL-${pad(i)}`,
       pick(['ENTERED', 'EXITED']), daysAgo(randInt(1, 45)), daysAgo(randInt(0, 45))]
    );
  }

  for (let i = 1; i <= 40; i++) {
    await conn.query(
      `INSERT INTO notifications (id, companyId, type, title, message, dismissedBy, createdAt)
       VALUES (?, ?, ?, ?, ?, '[]', ?)`,
      [`demo_ntf_${pad(i)}`, COMPANY, pick(['LOW_STOCK', 'PO_OVERDUE', 'APPROVAL_PENDING']), pick(['Low stock', 'PO overdue', 'Approval pending']),
       `Demo notification ${i}`, daysAgo(randInt(0, 20))]
    );
  }

  for (let i = 1; i <= 150; i++) {
    await conn.query(
      `INSERT INTO audit_logs (id, companyId, action, entityType, entityId, userId, userName, changes, timestamp, ipAddress, details)
       VALUES (?, ?, ?, ?, ?, 'demo', 'Demo User', NULL, ?, '127.0.0.1', ?)`,
      [`demo_aud_${pad(i)}`, COMPANY, pick(['CREATE', 'UPDATE', 'DELETE']), pick(['product', 'supplier', 'stock_issue', 'purchase_order']),
       `demo_entity_${i}`, daysAgo(randInt(0, 60)), `Demo audit entry ${i}`]
    );
  }

  await conn.commit();

  const [[counts]] = await conn.query(
    `SELECT (SELECT COUNT(*) FROM products) AS products, (SELECT COUNT(*) FROM suppliers) AS suppliers,
            (SELECT COUNT(*) FROM contractors) AS contractors, (SELECT COUNT(*) FROM warehouses) AS warehouses,
            (SELECT COUNT(*) FROM inventory) AS inventory, (SELECT COUNT(*) FROM stock_ledger) AS ledger,
            (SELECT COUNT(*) FROM stock_movements) AS movements, (SELECT COUNT(*) FROM stock_issues) AS issues,
            (SELECT COUNT(*) FROM stock_transfers) AS transfers, (SELECT COUNT(*) FROM supply_receipts) AS receipts,
            (SELECT COUNT(*) FROM mreq_requests) AS mreq, (SELECT COUNT(*) FROM purchase_requisitions) AS pr,
            (SELECT COUNT(*) FROM purchase_orders) AS po, (SELECT COUNT(*) FROM grn_receipts) AS grn,
            (SELECT COUNT(*) FROM gate_entries) AS gate, (SELECT COUNT(*) FROM notifications) AS notifications,
            (SELECT COUNT(*) FROM audit_logs) AS audit`
  );
  console.log('Demo dataset ready:', JSON.stringify(counts, null, 2));

  const [mismatch] = await conn.query(
    `SELECT i.productId, i.warehouseId, i.availableQuantity AS balance,
            COALESCE((SELECT SUM(l.qtyDelta) FROM stock_ledger l WHERE l.productId = i.productId AND l.warehouseId = i.warehouseId AND l.bucket = 'AVAILABLE'), 0) AS ledger
     FROM inventory i
     HAVING ABS(balance - ledger) > 0.0001 LIMIT 5`
  );
  console.log(mismatch.length === 0 ? 'Ledger reconciliation: OK (all balances match ledger)' : `Ledger mismatch rows: ${JSON.stringify(mismatch)}`);
} catch (err) {
  await conn.rollback();
  console.error('DEMO SEED FAILED:', err.message);
  process.exitCode = 1;
} finally {
  await conn.end();
}
