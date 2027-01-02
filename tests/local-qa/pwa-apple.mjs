// iPhones have no install prompt, so the button explains the manual step.
import assert from 'node:assert/strict';
import { devices } from '@playwright/test';
import { launch, evidence } from './client.mjs';
import { baseURL } from './local.mjs';
const browser = await launch();
try {
  const page = await (await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined, baseURL })).newPage();
  await page.goto('/login');
  await page.getByRole('button', { name: 'Install app' }).click();
  await page.getByText('Add to Home Screen').waitFor();
  await page.screenshot({ path: evidence + 'pwa-iphone.png' });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log('pwa-apple: pass');
} finally { await browser.close(); }
