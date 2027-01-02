// The company administrator can record state and GSTIN; mismatches are refused.
import assert from 'node:assert/strict';
import { login, rows, launch, browserPage, evidence } from './client.mjs';
const api = await login();
const [before] = await rows('select "legalName",address,city,state,gstin from companies limit 1');
const browser = await launch();
try {
  for (const [body, re] of [[{ state: 'UP' }, /Select the state/], [{ state: 'Delhi', gstin: '27AAAAA0000A1Z5' }, /belongs to Maharashtra/]])
    assert.match((await api('/company/account', body, 400, 'PUT')).error, re);
  const page = await browserPage(browser, api, 1280);
  await page.goto('/company-settings');
  await page.getByLabel('GSTIN').fill('27AAAAA0000A1Z5');
  assert.equal(await page.getByLabel('State').inputValue(), 'Maharashtra');
  await page.getByLabel('City').fill('Pune');
  await page.getByRole('button', { name: 'Save details' }).click();
  await page.getByText('Company details saved.').waitFor();
  await page.screenshot({ path: evidence + 'company-gst.png', fullPage: true });
  const [after] = await rows('select city,state,gstin,status,plan from companies limit 1');
  assert.deepEqual([after.city, after.state, after.gstin], ['Pune', 'Maharashtra', '27AAAAA0000A1Z5']);
  assert.equal(after.status, 'ACTIVE');
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll on phones');
  console.log('company-gst: pass');
} finally {
  const { restore } = { restore: { ...before, state: before.state ?? 'Maharashtra' } };
  await api('/company/account', restore, 200, 'PUT').catch((e) => console.error('restore', e.message));
  await browser.close(); await api.close();
}
