// Installable, offline page works, and no company data is left on the device. PWA_URL tests a deployed site signed out.
import assert from 'node:assert/strict';
import { login, launch, browserPage, evidence } from './client.mjs';
const live = process.env.PWA_URL;
const api = live ? null : await login();
const browser = await launch();
try {
  const page = live ? await (await browser.newContext({ baseURL: live, viewport: { width: 390, height: 844 } })).newPage() : await browserPage(browser, api, 390);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/401/.test(m.text())) errors.push(m.text()); });
  const start = live ? '/login' : '/inventory';
  await page.goto(start);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const cdp = await page.context().newCDPSession(page);
  const { errors: manifestErrors, url } = await cdp.send('Page.getAppManifest');
  assert.deepEqual(manifestErrors, []); assert.match(url, /manifest\.webmanifest$/);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors.filter((e) => e.errorId !== 'in-incognito'), []);
  await page.reload(); await page.waitForLoadState('networkidle');
  // Headless browsers do not offer installation, so raise the browser's event and check the button answers it.
  await page.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = async () => { window.asked = true; }; dispatchEvent(e); });
  if (!live) await page.getByRole('button', { name: 'Open navigation' }).click();
  const button = page.getByRole('button', { name: 'Install app' });
  await button.scrollIntoViewIfNeeded();
  await page.screenshot({ path: evidence + (live ? 'pwa-live-login.png' : 'pwa-menu.png') });
  await button.click();
  assert.equal(await page.evaluate(() => window.asked), true);
  await button.waitFor({ state: 'detached' });
  const stored = await page.evaluate(async () => { const out = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname); return out.sort(); });
  assert.deepEqual(stored, ['/offline.html', '/pwa-192.png']);
  assert.deepEqual(errors, []);
  await page.context().setOffline(true);
  await page.goto('/dashboard');
  await page.getByText("You're not connected").waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: evidence + 'pwa-offline.png' });
  await page.context().setOffline(false);
  await page.waitForURL(live ? /\/login/ : /\/dashboard/);
  await page.getByText("You're not connected").waitFor({ state: 'detached' });
  console.log('pwa: pass');
} finally { await browser.close(); await api?.close(); }
