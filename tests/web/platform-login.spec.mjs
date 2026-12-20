/**
 * Real-browser test: Super Admin platform login with first-login MFA enrollment.
 * Records video, trace and screenshots under tests/artifacts/.
 *
 * Run (dev server on :3000, or set BASE_URL): node tests/web/platform-login.spec.mjs
 */
import fs from 'fs';
import path from 'path';
import { chromium } from 'playwright';
import { totp } from '../helpers/totp.mjs';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:3000';
const artifacts = path.resolve('tests/artifacts/platform-login');
fs.mkdirSync(artifacts, { recursive: true });

// Load local env without printing values.
const env = {};
for (const file of ['.env.local', '.env']) {
  if (!fs.existsSync(file)) continue;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m && !line.trim().startsWith('#') && env[m[1]] === undefined) env[m[1]] = m[2].trim();
  }
}
const email = (env.ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase();
const password = env.ADMIN_BOOTSTRAP_PASSWORD || '';
if (!email || !password) { console.error('ADMIN_BOOTSTRAP_* missing'); process.exit(1); }

const totpFile = path.resolve('storage/private/platform-totp.json');
const stored = fs.existsSync(totpFile) ? JSON.parse(fs.readFileSync(totpFile, 'utf8')) : null;
const setupKeyFile = stored?.secret ?? null;

let passed = 0;
let failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.log(`FAIL ${name}`, detail ?? ''); }
};

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir: artifacts },
});
await context.tracing.start({ screenshots: true, snapshots: true });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) pageErrors.push(m.text()); });

try {
  await page.goto(base + '/super-admin/login', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('h1').first().waitFor({ timeout: 60000 });
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1200); // allow React hydration
  await page.screenshot({ path: path.join(artifacts, '01-login.png') });
  check('login page renders', await page.locator('h1').first().isVisible());

  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.getByRole('button', { name: /Continue|Signing/ }).click();
  let codeInput = page.locator('input[name="code"]');
  if (!(await codeInput.waitFor({ timeout: 10000 }).then(() => true).catch(() => false))) {
    // Hydration race: native submit reloaded the page. Retry once, slower.
    await page.goto(base + '/super-admin/login', { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', password);
    await page.getByRole('button', { name: /Continue|Signing/ }).click();
    codeInput = page.locator('input[name="code"]');
    await codeInput.waitFor({ timeout: 20000 });
  }
  await page.screenshot({ path: path.join(artifacts, '02-challenge.png') });

  const enrollment = await page.locator('.notice code').first().textContent().catch(() => null);
  let secret = setupKeyFile;
  if (enrollment) {
    secret = enrollment.trim();
    fs.mkdirSync(path.dirname(totpFile), { recursive: true });
    fs.writeFileSync(totpFile, JSON.stringify({ secret, email, enrolledAt: new Date().toISOString() }, null, 1));
    check('MFA enrollment key issued', /^[A-Z2-7]{16,}$/.test(secret), 'unexpected key format');
  } else {
    check('existing MFA challenge (no enrollment)', !!secret, 'no stored TOTP secret for this account');
  }

  await page.fill('input[name="code"]', totp(secret));
  await page.getByRole('button', { name: /Verify code|Verifying/ }).click();

  // Either recovery codes (first enrollment) or the dashboard.
  await Promise.race([
    page.locator('pre[aria-label="Recovery codes"]').waitFor({ timeout: 15000 }).catch(() => {}),
    page.waitForURL('**/super-admin/**', { timeout: 15000 }).catch(() => {}),
  ]);
  const codes = await page.locator('pre[aria-label="Recovery codes"]').textContent().catch(() => null);
  if (codes) {
    fs.writeFileSync(path.resolve('storage/private/platform-recovery-codes.txt'), codes);
    check('recovery codes issued (saved privately, not printed)', codes.trim().length > 0);
    await page.screenshot({ path: path.join(artifacts, '03-recovery-codes.png') });
    await page.getByRole('link', { name: /Continue to dashboard/ }).click();
  }
  await page.waitForURL('**/super-admin/dashboard', { timeout: 20000 });
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: path.join(artifacts, '04-dashboard.png'), fullPage: true });
  check('platform dashboard reached', page.url().includes('/super-admin/dashboard'));
  check('dashboard shows platform content', await page.locator('h1').first().isVisible());

  check('no browser runtime errors', pageErrors.length === 0, pageErrors.slice(0, 5));
} catch (e) {
  failed++;
  console.log('FAIL unexpected:', e.message);
  await page.screenshot({ path: path.join(artifacts, '99-error.png') }).catch(() => {});
} finally {
  await context.tracing.stop({ path: path.join(artifacts, 'trace.zip') });
  const video = page.video();
  await context.close();
  await browser.close();
  if (video) console.log('video:', path.join(artifacts, await video.path().catch(() => 'video.webm')));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
