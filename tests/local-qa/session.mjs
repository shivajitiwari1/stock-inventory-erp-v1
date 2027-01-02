// A rate-limited session check must not sign the user out; a real 401 must.
import {login,launch,browserPage} from './client.mjs';
import assert from 'node:assert/strict';
const browser=await launch(),api=await login();
try{
  const page=await browserPage(browser,api);let n=0;
  await page.route('**/api/auth/me',r=>n++<2?r.fulfill({status:429,json:{error:'Too many requests'}}):r.continue());
  await page.goto('/suppliers');await page.locator('h1').first().waitFor({timeout:40000});
  assert.equal(new URL(page.url()).pathname,'/suppliers');assert.ok(n>=3);
  const out=await browserPage(browser,api);
  await out.route('**/api/auth/me',r=>r.fulfill({status:401,json:{error:'Unauthorized'}}));
  await out.goto('/suppliers');await out.waitForURL('**/login',{timeout:20000});
  console.log('session ok');
}finally{await browser.close();await api.close()}
