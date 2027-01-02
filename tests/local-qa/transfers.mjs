import { login,rows,launch,browserPage,evidence } from './client.mjs';
import assert from 'node:assert/strict';
const api=await login(), checker=await login('checker'), browser=await launch();
const page=await browserPage(browser,api,1366);
try{
 const stock=async()=> (await rows(`select "warehouseId" wh,"availableQuantity" qty from inventory where "productId"='bolt' order by 1`)).reduce((a,r)=>({...a,[r.wh]:r.qty}),{depot:0});
 const before=await stock();
 await page.goto('/stock-transfers');
 await page.getByRole('button',{name:'New Transfer'}).click();
 const form=page.locator('form').filter({has:page.getByPlaceholder('Enter quantity')});
 const selects=form.locator('select');
 for(const [i,v] of ['site','site','store','depot','QA Bolt'].entries())await selects.nth(i).selectOption(v,{timeout:12000});
 await form.getByPlaceholder('Enter quantity').fill('5');
 await page.screenshot({path:evidence+'transfer.png'});
 const response=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/stock-transfers'),{timeout:12000});
 await form.getByRole('button',{name:'Create Transfer'}).click();
 const r=await response, doc=await r.json();
 console.log('UI POST',r.status(),doc.id,doc.status,doc.error);
 assert.equal(r.status(),201);
 const change=(status,body={},user=api,code=200)=>user('/stock-transfers/'+doc.id,{status,...body},code,'PUT');
 await change('SUBMITTED');await change('APPROVED',{},checker);
 await change('DISPATCHED');await change('IN_TRANSIT');
 await change('PARTIALLY_RECEIVED',{receiveQty:1.5},checker,400);
 await change('PARTIALLY_RECEIVED',{receiveQty:2},checker);
 const partial=await stock(); console.log({before,partial});
 assert.deepEqual(partial,{store:before.store-5,depot:before.depot+2});
 await change('RECEIVED',{receiveQty:3},checker);
 await change('COMPLETED',{},checker);
 const final=await stock();console.log({final});
 assert.deepEqual(final,{store:before.store-5,depot:before.depot+5});
} catch(e){ console.log((await page.locator('body').innerText()).slice(-690));await page.screenshot({path:evidence+'transfer-probe.png'});throw e }
finally{await browser.close();await api.close();await checker.close()}
