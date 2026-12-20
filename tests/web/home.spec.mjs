/**
 * Homepage responsive + interaction test (Playwright).
 * Run (app must be running on :3000): node tests/web/home.spec.mjs
 */
import { chromium } from 'playwright';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:3000';
let passed = 0;
let failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.log(`FAIL ${name}`, detail ?? ''); }
};

const browser = await chromium.launch();
try {
  // ── Desktop ──
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const res = await desktop.goto(base + '/', { waitUntil: 'networkidle' });
  check('Homepage responds 200', res.status() === 200);

  const h1 = await desktop.locator('h1').first().textContent();
  check('Hero headline rendered', (h1 ?? '').includes('Inventory and procurement'), h1);

  check('Dashboard preview visible', await desktop.getByText('Monthly material receipts').isVisible());
  check('Workflow chip visible', await desktop.getByText('Goods Receipt', { exact: true }).isVisible());

  // Nav links respond
  for (const [label, path] of [['Features', '/features'], ['Industries', '/industries'], ['Pricing', '/pricing'], ['Support', '/support']]) {
    const link = desktop.locator(`header nav a:has-text("${label}")`).first();
    const href = await link.getAttribute('href');
    const r = await desktop.request.get(base + href);
    check(`Nav "${label}" links to ${path} (${r.status()})`, href === path && r.status() === 200);
  }
  const loginHref = await desktop.locator('header a:has-text("Company Login")').getAttribute('href');
  check('Company Login points to /login', loginHref === '/login');
  const registerHref = await desktop.locator('header a:has-text("Register Company")').getAttribute('href');
  check('Register Company points to /register', registerHref === '/register');

  // Pricing toggle
  const pricing = desktop.locator('#pricing');
  await pricing.scrollIntoViewIfNeeded();
  check('Three plan cards render', (await pricing.locator('h3').allTextContents()).length >= 3, await pricing.locator('h3').allTextContents());
  const priceBefore = await pricing.locator('p[data-plan-price]').first().textContent();
  await pricing.getByRole('tab', { name: 'Annual' }).click();
  const priceAfter = await pricing.locator('p[data-plan-price]').first().textContent();
  check('Billing toggle switches price display', priceBefore !== priceAfter || (priceBefore ?? '').includes('On request'), { priceBefore, priceAfter });

  // FAQ accordion
  const faqButton = desktop.locator('button[aria-expanded]:visible').last();
  await faqButton.scrollIntoViewIfNeeded();
  const expandedBefore = await faqButton.getAttribute('aria-expanded');
  await faqButton.click();
  const expandedAfter = await faqButton.getAttribute('aria-expanded');
  check('FAQ accordion toggles', expandedBefore !== expandedAfter, { expandedBefore, expandedAfter });

  // OCR demo tabs
  const ocr = desktop.locator('text=From paper to verified records');
  await ocr.scrollIntoViewIfNeeded();
  await desktop.getByRole('button', { name: 'Supplier Invoice' }).click();
  check('OCR demo switches to invoice sample', await desktop.getByText('TAX INVOICE').isVisible());
  await desktop.getByRole('button', { name: /Run OCR/ }).click();
  check('OCR demo re-run keeps sample rendered', await desktop.getByText('SI-2026-0031').first().isVisible());

  // Footer
  check('Footer legal links present', await desktop.locator('footer a:has-text("Privacy Policy")').isVisible());
  await desktop.close();

  // ── Tablet ──
  const tablet = await browser.newPage({ viewport: { width: 768, height: 1024 } });
  await tablet.goto(base + '/', { waitUntil: 'networkidle' });
  check('Tablet: hero renders', await tablet.locator('h1').first().isVisible());
  check('Tablet: hamburger nav visible', await tablet.getByRole('button', { name: 'Toggle menu' }).isVisible());
  await tablet.getByRole('button', { name: 'Toggle menu' }).click();
  check('Tablet: mobile menu opens with pricing link', await tablet.locator('nav[aria-label="Mobile navigation"] a:has-text("Pricing")').isVisible());
  await tablet.close();

  // ── Mobile ──
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobile.goto(base + '/', { waitUntil: 'networkidle' });
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('Mobile: no horizontal overflow', overflow <= 1, overflow);
  await mobile.getByRole('button', { name: 'Toggle menu' }).click();
  check('Mobile: register CTA visible in menu', await mobile.locator('nav[aria-label="Mobile navigation"] a:has-text("Register Company")').isVisible());
  await mobile.close();
} finally {
  await browser.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
