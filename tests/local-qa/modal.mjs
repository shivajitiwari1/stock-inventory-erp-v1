import {login,launch,browserPage,evidence} from './client.mjs';
import assert from 'node:assert/strict';
const api=await login(), browser=await launch();
try {
 const page=await browserPage(browser,api,390);
 const before=process.argv.includes('--before');
 for (const mod of ['grn','rfq']){
   await page.goto('/'+mod,{timeout:90000});
   await page.getByRole('button',{name:'New '+mod.toUpperCase()}).click();
   const dlg=page.locator('h2').filter({hasText:mod==='grn'?'New Goods Receipt Note':'New RFQ'}).locator('../..');
   if(mod==='grn')await dlg.locator('select').filter({has:page.locator('option[value="store"]')}).selectOption('store');
   if(mod==='rfq')await page.getByPlaceholder('Title').fill('QA retained title');
   const resp=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().includes('/api/'+mod));
   await page.getByRole('button',{name:'Create Draft'}).click();
   const r=await resp;
   console.log(mod,r.status(),(await r.json()).error);
   await page.waitForTimeout(400);
   const text=await dlg.innerText();
   console.log(mod,text.slice(-275),await dlg.evaluate(e=>[e.clientWidth,e.scrollWidth]));
   await page.screenshot({path:evidence+mod+(before?'-before':'-after')+'.png'});
   assert.equal(r.status(),400);
   if(!before) {
     assert.equal(await dlg.getByRole('alert').count(),1);
     assert.equal(await dlg.evaluate(e=>e.scrollWidth<=e.clientWidth),true);
     if(mod==='rfq')assert.equal(await page.getByPlaceholder('Title').inputValue(),'QA retained title');
   }
 }
} finally { await browser.close(); await api.close(); }
