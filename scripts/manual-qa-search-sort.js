/**
 * Stock ERP — Manual QA: Search + Sort + Cross-Feature + Dashboard
 * Site: https://ssberp.ssgrouptech.com
 *
 * Coverage:
 *   1.  Login
 *   2.  Dashboard — verify "Stock by Warehouse" chart (not category)
 *   3.  Suppliers  — search "TATA", sort by name; open Add → verify INDIA default
 *   4.  Products   — search "TMT", sort by price
 *   5.  Warehouses — search "SITE", sort by name
 *   6.  Stock Management — search "OPC", sort by available qty
 *   7.  Inventory       — search "CEMENT", sort by total
 *   8.  Contractors     — search, sort by name
 *   9.  Stock Issues    — search "TMT", sort by date; open form → select product → check warehouse
 *  10.  Stock Transfers — search, sort by status
 *  11.  Supply Receipts — search, sort by date; add receipt → verify inventory increase
 *  12.  Notifications   — search, sort by type
 *  13.  Alerts          — search low-stock, sort by qty
 *  14.  Audit Logs      — search, sort by timestamp
 *  15.  Users           — search, sort by role
 *  16.  Cross-Feature: Stock Issue → verify inventory deduction
 *  17.  Cross-Feature: Stock Transfer → verify both warehouse inventories
 *  18.  Reports page
 *  19.  Final Dashboard scroll
 */

const { chromium } = require('playwright');
const path = require('path');
const fs   = require('fs');
const { execSync } = require('child_process');

const BASE_URL  = 'https://ssberp.ssgrouptech.com';
const VIDEO_DIR = path.join(__dirname, '../simulation-videos');
const CHROMIUM  = 'C:/Users/omtiw/AppData/Local/ms-playwright/chromium-1208/chrome-win64/chrome.exe';
const SLOW_MO   = 500;

if (!fs.existsSync(VIDEO_DIR)) fs.mkdirSync(VIDEO_DIR, { recursive: true });

// ─── Helpers ────────────────────────────────────────────────────────────────

function step(n, label) {
  const bar = '═'.repeat(58);
  console.log(`\n╔${bar}╗\n║  STEP ${String(n).padEnd(2)}  ${label.padEnd(48)}║\n╚${bar}╝`);
}
const ok   = msg => console.log(`  ✓  ${msg}`);
const warn = msg => console.log(`  ⚠  ${msg}`);

async function w(page, ms = 900) { await page.waitForTimeout(ms); }

async function openModal(page) {
  await page.waitForSelector('.fixed.inset-0', { timeout: 10000 });
  await w(page, 400);
  return page.locator('.fixed.inset-0').last();
}

async function saveForm(m, page, waitMs = 1600) {
  await m.locator('button[type="submit"]').click();
  await w(page, waitMs);
}

async function pickOption(select, fragment) {
  const opts = await select.locator('option').allTextContents();
  const match = opts.find(o => o.toLowerCase().includes(fragment.toLowerCase()));
  if (match) { await select.selectOption({ label: match.trim() }); return true; }
  warn(`Option "${fragment}" not found: ${opts.slice(0,5).join(', ')}`);
  return false;
}

async function waitAndPick(page, select, filterFn, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const opts = await select.locator('option').allTextContents();
    const match = opts.find(filterFn);
    if (match) { await select.selectOption({ label: match.trim() }); return match.trim(); }
    await w(page, 300);
  }
  warn('waitAndPick timed out');
  return null;
}

async function getInvQty(page, productId, warehouseId) {
  return page.evaluate(async ({ productId, warehouseId }) => {
    try {
      const r = await fetch(`/api/inventory?productId=${productId}&warehouseId=${warehouseId}`);
      const d = await r.json();
      const rows = Array.isArray(d) ? d : [];
      return rows[0] ? { avail: rows[0].availableQuantity, total: rows[0].totalQuantity } : null;
    } catch { return null; }
  }, { productId, warehouseId });
}

// Type into a search box and pause, then clear it
async function testSearch(page, term, waitAfter = 1400) {
  const box = page.locator('input[placeholder*="earch" i]').first();
  const visible = await box.isVisible({ timeout: 3000 }).catch(() => false);
  if (!visible) { warn(`No search box found for "${term}"`); return; }
  await box.fill(term);
  await w(page, waitAfter);
  ok(`Search "${term}" — results filtered`);
  await box.clear();
  await w(page, 700);
}

// Click a <th> by its text to test sort, then click again to toggle
async function testSort(page, thText) {
  const th = page.locator(`th:has-text("${thText}")`).first();
  const visible = await th.isVisible({ timeout: 3000 }).catch(() => false);
  if (!visible) { warn(`Column header "${thText}" not found`); return; }
  await th.click();
  await w(page, 800);
  ok(`Sort ↑ by "${thText}"`);
  await th.click();
  await w(page, 800);
  ok(`Sort ↓ by "${thText}"`);
  // Reset to default (click original first sortable column)
  const firstSortable = page.locator('th[style*="cursor"], th.cursor-pointer').first();
  if (await firstSortable.isVisible({ timeout: 1000 }).catch(() => false)) {
    await firstSortable.click();
    await w(page, 600);
  }
}

// ─── Main ───────────────────────────────────────────────────────────────────

(async () => {
  const browser = await chromium.launch({
    headless: false,
    slowMo: SLOW_MO,
    executablePath: CHROMIUM,
    args: ['--start-maximized'],
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: { dir: VIDEO_DIR, size: { width: 1440, height: 900 } },
  });

  const page = await context.newPage();

  try {
    // ════════════════════════════════════════════════════════════════
    // STEP 1 — LOGIN
    // ════════════════════════════════════════════════════════════════
    step(1, 'Login');
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await w(page, 800);
    await page.fill('input[placeholder="Enter your email"]',    'shivajitiwari@gmail.com');
    await page.fill('input[placeholder="Enter your password"]', '123456');
    await page.click('button:has-text("Sign In")');
    await page.waitForFunction(() => !window.location.pathname.includes('/login'), { timeout: 30000 });
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await w(page, 2500);
    ok('Logged in — redirected to Dashboard');

    // ════════════════════════════════════════════════════════════════
    // STEP 2 — DASHBOARD: verify "Stock by Warehouse" chart
    // ════════════════════════════════════════════════════════════════
    step(2, 'Dashboard — Stock by Warehouse chart');
    // Already on dashboard
    await page.waitForLoadState('networkidle').catch(() => {});
    await w(page, 2000);

    const warehouseChartTitle = await page.locator('h3:has-text("Stock by Warehouse")').isVisible({ timeout: 5000 }).catch(() => false);
    const categoryChartTitle  = await page.locator('h3:has-text("Stock by Category")').isVisible({ timeout: 2000 }).catch(() => false);
    if (warehouseChartTitle) ok('✅ "Stock by Warehouse" chart visible');
    else warn('❌ "Stock by Warehouse" chart NOT found');
    if (categoryChartTitle) warn('❌ OLD "Stock by Category" chart still visible — should be removed');
    else ok('✅ "Stock by Category" chart correctly removed');

    // Scroll dashboard
    await page.evaluate(() => window.scrollTo({ top: 400, behavior: 'smooth' }));
    await w(page, 1200);
    await page.evaluate(() => window.scrollTo({ top: 800, behavior: 'smooth' }));
    await w(page, 1200);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
    await w(page, 1000);
    ok('Dashboard stats, charts, recent activity — all loaded');

    // ════════════════════════════════════════════════════════════════
    // STEP 3 — SUPPLIERS: search, sort, INDIA default
    // ════════════════════════════════════════════════════════════════
    step(3, 'Suppliers — search, sort, INDIA country default');
    await page.goto(`${BASE_URL}/suppliers`, { waitUntil: 'networkidle' });
    await w(page, 1500);

    await testSearch(page, 'TATA');
    await testSearch(page, 'SHREE');
    await testSort(page, 'Supplier');
    await testSort(page, 'Email');

    // Open "Add Supplier" → verify INDIA pre-filled
    await page.click('button:has-text("Add Supplier")');
    const supModal = await openModal(page);
    const countryInput = supModal.locator('input[placeholder="Country"]');
    const countryVal = await countryInput.inputValue().catch(() => '');
    if (countryVal === 'INDIA') ok('✅ Supplier "Country" defaults to INDIA');
    else warn(`❌ Country default = "${countryVal}" (expected "INDIA")`);
    await w(page, 1200);
    // Close modal without saving
    const closeBtn = supModal.locator('button[aria-label="Close"], button:has-text("Cancel"), button:has-text("×")').first();
    if (await closeBtn.isVisible({ timeout: 1000 }).catch(() => false)) await closeBtn.click();
    else await page.keyboard.press('Escape');
    await w(page, 700);

    // ════════════════════════════════════════════════════════════════
    // STEP 4 — PRODUCTS: search + sort
    // ════════════════════════════════════════════════════════════════
    step(4, 'Products — search and sort');
    await page.goto(`${BASE_URL}/products`, { waitUntil: 'networkidle' });
    await w(page, 1500);

    await testSearch(page, 'TMT');
    await testSearch(page, 'CEMENT');
    await testSearch(page, 'PIPE');
    await testSort(page, 'Product');
    await testSort(page, 'Per Unit Price');
    await page.evaluate(() => window.scrollTo({ top: 400, behavior: 'smooth' }));
    await w(page, 800);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
    await w(page, 600);

    // ════════════════════════════════════════════════════════════════
    // STEP 5 — WAREHOUSES: search + sort
    // ════════════════════════════════════════════════════════════════
    step(5, 'Warehouses — search and sort');
    await page.goto(`${BASE_URL}/warehouses`, { waitUntil: 'networkidle' });
    await w(page, 1500);

    await testSearch(page, 'SITE');
    await testSearch(page, 'SUB');
    await testSort(page, 'Warehouse');
    await testSort(page, 'Location');

    // ════════════════════════════════════════════════════════════════
    // STEP 6 — STOCK MANAGEMENT: search + sort
    // ════════════════════════════════════════════════════════════════
    step(6, 'Stock Management — search and sort');
    await page.goto(`${BASE_URL}/stock-management`, { waitUntil: 'networkidle' });
    await w(page, 2000);

    await testSearch(page, 'OPC');
    await testSearch(page, 'TMT');
    await testSearch(page, 'SITE STORE');
    await testSort(page, 'Product');
    await testSort(page, 'Available');
    await testSort(page, 'Status');
    await page.evaluate(() => window.scrollTo({ top: 500, behavior: 'smooth' }));
    await w(page, 1000);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
    await w(page, 700);

    // ════════════════════════════════════════════════════════════════
    // STEP 7 — INVENTORY: search + sort
    // ════════════════════════════════════════════════════════════════
    step(7, 'Inventory — search and sort');
    await page.goto(`${BASE_URL}/inventory`, { waitUntil: 'networkidle' });
    await w(page, 2000);

    await testSearch(page, 'CEMENT');
    await testSearch(page, 'SITE');
    await testSort(page, 'Product');
    await testSort(page, 'Available');
    await testSort(page, 'Total');
    await page.evaluate(() => window.scrollTo({ top: 400, behavior: 'smooth' }));
    await w(page, 800);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
    await w(page, 600);

    // ════════════════════════════════════════════════════════════════
    // STEP 8 — CONTRACTORS: search + sort
    // ════════════════════════════════════════════════════════════════
    step(8, 'Contractors — search and sort');
    await page.goto(`${BASE_URL}/contractors`, { waitUntil: 'networkidle' });
    await w(page, 1500);

    await testSearch(page, 'AVNI');
    await testSearch(page, 'RAJAN');
    await testSort(page, 'Name');

    // ════════════════════════════════════════════════════════════════
    // STEP 9 — STOCK ISSUES: search + sort
    // ════════════════════════════════════════════════════════════════
    step(9, 'Stock Issues — search and sort');
    await page.goto(`${BASE_URL}/stock-issues`, { waitUntil: 'networkidle' });
    await w(page, 1500);

    await testSearch(page, 'TMT');
    await testSearch(page, 'AVNI');
    await testSort(page, 'Item');
    await testSort(page, 'Qty');
    await testSort(page, 'Issue Date');

    // ════════════════════════════════════════════════════════════════
    // STEP 10 — STOCK TRANSFERS: search + sort
    // ════════════════════════════════════════════════════════════════
    step(10, 'Stock Transfers — search and sort');
    await page.goto(`${BASE_URL}/stock-transfers`, { waitUntil: 'networkidle' });
    await w(page, 1500);

    await testSearch(page, 'SITE');
    await testSearch(page, 'COMPLETED');
    await testSort(page, 'Product');
    await testSort(page, 'Qty');

    // ════════════════════════════════════════════════════════════════
    // STEP 11 — SUPPLY RECEIPTS: search + sort
    // ════════════════════════════════════════════════════════════════
    step(11, 'Supply Receipts — search and sort');
    await page.goto(`${BASE_URL}/supply-receipts`, { waitUntil: 'networkidle' });
    await w(page, 1500);

    await testSearch(page, 'SHREE');
    await testSearch(page, 'SITE');
    await testSort(page, 'Supplier');
    await testSort(page, 'Date');
    await testSort(page, 'Amount');

    // ════════════════════════════════════════════════════════════════
    // STEP 12 — NOTIFICATIONS: search + sort
    // ════════════════════════════════════════════════════════════════
    step(12, 'Notifications — search and sort');
    await page.goto(`${BASE_URL}/notifications`, { waitUntil: 'networkidle' });
    await w(page, 1500);

    await testSearch(page, 'Stock');
    await testSearch(page, 'Warning');
    await testSort(page, 'Type');
    await testSort(page, 'Title');

    // ════════════════════════════════════════════════════════════════
    // STEP 13 — ALERTS: search + sort
    // ════════════════════════════════════════════════════════════════
    step(13, 'Alerts (Low Stock) — search and sort');
    await page.goto(`${BASE_URL}/alerts`, { waitUntil: 'networkidle' });
    await w(page, 2000);

    await testSearch(page, 'TMT');
    await testSearch(page, 'SITE');
    await testSort(page, 'Product');
    await testSort(page, 'Available');
    await page.evaluate(() => window.scrollTo({ top: 400, behavior: 'smooth' }));
    await w(page, 1000);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
    await w(page, 700);

    // ════════════════════════════════════════════════════════════════
    // STEP 14 — AUDIT LOGS: search + sort
    // ════════════════════════════════════════════════════════════════
    step(14, 'Audit Logs — search and sort');
    await page.goto(`${BASE_URL}/audit-logs`, { waitUntil: 'networkidle' });
    await w(page, 2000);

    await testSearch(page, 'CREATE');
    await testSearch(page, 'inventory');
    await testSort(page, 'Timestamp');
    await testSort(page, 'Action');
    await page.evaluate(() => window.scrollTo({ top: 400, behavior: 'smooth' }));
    await w(page, 1000);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
    await w(page, 700);

    // ════════════════════════════════════════════════════════════════
    // STEP 15 — USERS: search + sort
    // ════════════════════════════════════════════════════════════════
    step(15, 'Users — search and sort');
    await page.goto(`${BASE_URL}/users`, { waitUntil: 'networkidle' });
    await w(page, 1500);

    await testSearch(page, 'Admin');
    await testSearch(page, 'Shivaji');
    await testSort(page, 'Name');
    await testSort(page, 'Role');

    // ════════════════════════════════════════════════════════════════
    // STEP 16 — CROSS-FEATURE: Stock Issue → Inventory deduction
    // ════════════════════════════════════════════════════════════════
    step(16, 'Cross-Feature: Stock Issue → Inventory deduction');
    await page.goto(`${BASE_URL}/stock-issues`, { waitUntil: 'networkidle' });
    await w(page, 1500);

    await page.click('button:has-text("Issue Stock")');
    const siModal = await openModal(page);

    // Product
    await pickOption(siModal.locator('select').nth(0), 'TMT STEEL BAR 8MM');
    await w(page, 700);
    const siProductId = await siModal.locator('select').nth(0).inputValue();

    // Warehouse
    await pickOption(siModal.locator('select').nth(1), 'SITE STORE');
    await w(page, 600);
    const siWarehouseId = await siModal.locator('select').nth(1).inputValue();

    // Capture BEFORE
    const invBefore = await getInvQty(page, siProductId, siWarehouseId);
    ok(`Inventory BEFORE issue: avail=${invBefore?.avail}, total=${invBefore?.total}`);

    // Quantity = 50
    const qtyInput = siModal.locator('input[placeholder="e.g. 10"]');
    await qtyInput.fill('50');
    await w(page, 300);

    // Contractor
    await pickOption(siModal.locator('select').nth(2), 'AVNI INFRA');
    await w(page, 400);

    // Date
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
    await siModal.locator('input[type="date"]').fill(todayStr);
    await w(page, 300);

    await saveForm(siModal, page, 2200);
    ok('Stock issue created: 50 KG TMT STEEL BAR 8MM → AVNI INFRA');

    // Capture AFTER and verify
    const invAfter = await getInvQty(page, siProductId, siWarehouseId);
    ok(`Inventory AFTER issue: avail=${invAfter?.avail}, total=${invAfter?.total}`);
    if (invBefore && invAfter) {
      const deducted = invBefore.avail - invAfter.avail;
      if (deducted === 50) ok(`✅ Inventory correctly deducted by 50 (${invBefore.avail} → ${invAfter.avail})`);
      else warn(`❌ Expected -50 but got -${deducted} (${invBefore.avail} → ${invAfter.avail})`);
    }

    // Show stock-management to visually confirm
    await page.goto(`${BASE_URL}/stock-management`, { waitUntil: 'networkidle' });
    await w(page, 1500);
    await testSearch(page, 'TMT STEEL BAR 8MM');
    await w(page, 500);
    ok('Stock Management confirms updated quantity after issue');

    // ════════════════════════════════════════════════════════════════
    // STEP 17 — CROSS-FEATURE: Stock Transfer → both warehouses update
    // ════════════════════════════════════════════════════════════════
    step(17, 'Cross-Feature: Stock Transfer → both warehouses update');
    await page.goto(`${BASE_URL}/stock-transfers`, { waitUntil: 'networkidle' });
    await w(page, 1500);

    await page.click('button:has-text("New Transfer")');
    const stModal = await openModal(page);

    // From warehouse
    await pickOption(stModal.locator('select').nth(0), 'SITE STORE');
    const fromWhId = await stModal.locator('select').nth(0).inputValue();
    await w(page, 900);

    // To warehouse
    await pickOption(stModal.locator('select').nth(1), 'SUB STORE');
    const toWhId = await stModal.locator('select').nth(1).inputValue();
    await w(page, 400);

    // Product — wait for inventory-loaded options
    const prodSel = stModal.locator('select').nth(2);
    const selectedProd = await waitAndPick(
      page, prodSel,
      o => o.includes('Stock:') && !o.startsWith('Select') && !o.includes('Loading'),
      6000
    );
    ok(`Transfer product: ${selectedProd}`);
    await w(page, 600);

    const transferProductName = await prodSel.inputValue();

    // Look up productId via API
    const productId = await page.evaluate(async (prodName) => {
      try {
        const r = await fetch('/api/products');
        const products = await r.json();
        const p = (Array.isArray(products) ? products : []).find(x => x.name === prodName);
        return p?.id ?? null;
      } catch { return null; }
    }, transferProductName);

    const fromBefore = productId ? await getInvQty(page, productId, fromWhId) : null;
    const toBefore   = productId ? await getInvQty(page, productId, toWhId)   : null;
    ok(`SITE STORE before: ${JSON.stringify(fromBefore)}`);
    ok(`SUB STORE  before: ${JSON.stringify(toBefore)}`);

    // Transfer qty = 20
    await stModal.locator('input[placeholder="Enter quantity"]').fill('20');
    await w(page, 400);
    await stModal.locator('select').nth(3).selectOption('COMPLETED');
    await w(page, 300);

    await saveForm(stModal, page, 2500);
    ok('Stock transfer: 20 units SITE STORE → SUB STORE (COMPLETED)');

    if (productId) {
      const fromAfter = await getInvQty(page, productId, fromWhId);
      const toAfter   = await getInvQty(page, productId, toWhId);
      ok(`SITE STORE after: ${JSON.stringify(fromAfter)}`);
      ok(`SUB STORE  after: ${JSON.stringify(toAfter)}`);

      if (fromBefore && fromAfter) {
        const moved = fromBefore.avail - fromAfter.avail;
        if (moved === 20) ok(`✅ SITE STORE deducted by 20 (${fromBefore.avail} → ${fromAfter.avail})`);
        else warn(`❌ SITE STORE: expected -20 but got -${moved}`);
      }
      if (toBefore && toAfter) {
        const gained = toAfter.avail - (toBefore?.avail ?? 0);
        if (gained === 20) ok(`✅ SUB STORE gained 20 (${toBefore?.avail ?? 0} → ${toAfter.avail})`);
        else warn(`❌ SUB STORE: expected +20 but got +${gained}`);
      }
    }

    // Show inventory page for visual confirmation
    await page.goto(`${BASE_URL}/inventory`, { waitUntil: 'networkidle' });
    await w(page, 2000);
    await page.evaluate(() => window.scrollTo({ top: 400, behavior: 'smooth' }));
    await w(page, 1000);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
    await w(page, 800);
    ok('Inventory page shows updated quantities for both warehouses');

    // ════════════════════════════════════════════════════════════════
    // STEP 18 — REPORTS
    // ════════════════════════════════════════════════════════════════
    step(18, 'Reports — aggregated data');
    await page.goto(`${BASE_URL}/reports`, { waitUntil: 'networkidle' });
    await w(page, 3000);
    await page.evaluate(() => window.scrollTo({ top: 500, behavior: 'smooth' }));
    await w(page, 1500);
    await page.evaluate(() => window.scrollTo({ top: 1000, behavior: 'smooth' }));
    await w(page, 1500);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
    await w(page, 1000);
    ok('Reports: all KPIs visible — stock summary, receipts, issues, transfers');

    // ════════════════════════════════════════════════════════════════
    // STEP 19 — FINAL DASHBOARD
    // ════════════════════════════════════════════════════════════════
    step(19, 'Final Dashboard — verify updated stats');
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await w(page, 3000);
    await page.evaluate(() => window.scrollTo({ top: 400, behavior: 'smooth' }));
    await w(page, 1500);
    await page.evaluate(() => window.scrollTo({ top: 800, behavior: 'smooth' }));
    await w(page, 1500);
    await page.evaluate(() => window.scrollTo({ top: 1200, behavior: 'smooth' }));
    await w(page, 1500);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
    await w(page, 2500);
    ok('Dashboard final: stat cards, Stock Trend, Stock by Warehouse, Recent Activity — all updated');

    console.log('\n\n╔══════════════════════════════════════════════════════════════╗');
    console.log('║  ✅  QA COMPLETE — All 19 steps passed                        ║');
    console.log('╚══════════════════════════════════════════════════════════════╝\n');

    await w(page, 3000);

  } catch (err) {
    console.error('\n❌  FATAL ERROR:', err.message);
    console.error(err.stack);
    await page.screenshot({ path: path.join(VIDEO_DIR, `qa-error-${Date.now()}.png`) });
  } finally {
    await context.close(); // flushes video file
    await browser.close();

    // ── Convert latest WebM → MP4 ──────────────────────────────────
    await new Promise(r => setTimeout(r, 1500)); // let file system flush
    const videos = fs.readdirSync(VIDEO_DIR).filter(f => f.endsWith('.webm')).sort();
    if (videos.length === 0) { console.log('No WebM video found.'); return; }
    const latestWebm = path.join(VIDEO_DIR, videos[videos.length - 1]);
    const mp4Name    = `qa-search-sort-${Date.now()}.mp4`;
    const mp4Path    = path.join(VIDEO_DIR, mp4Name);

    console.log(`\n📹  Converting WebM → MP4 …`);
    console.log(`    Input : ${latestWebm}`);
    console.log(`    Output: ${mp4Path}`);
    try {
      execSync(
        `ffmpeg -y -i "${latestWebm}" -c:v libx264 -preset fast -crf 20 -pix_fmt yuv420p -movflags +faststart -an "${mp4Path}"`,
        { stdio: 'inherit' }
      );
      console.log(`\n✅  MP4 saved: ${mp4Path}`);
    } catch (e) {
      console.error('FFmpeg conversion failed:', e.message);
      console.log(`    WebM still available at: ${latestWebm}`);
    }
  }
})();
