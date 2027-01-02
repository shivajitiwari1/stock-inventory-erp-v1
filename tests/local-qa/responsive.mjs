// Auth pages and key dialogs must not scroll sideways; material return must load.
import {login,launch,browserPage} from './client.mjs';
import {baseURL} from './local.mjs';
import assert from 'node:assert/strict';
const shots=process.argv[2];
const browser=await launch(),api=await login();let bad=0;
const check=(n,ok,d)=>{console.log(ok?'ok':'FAIL',n,d??'');if(!ok)bad++};
try{
  const pub=await browser.newPage({baseURL});
  for(const path of ['/login','/register','/forgot-password','/reset-password'])for(const width of [320,390,1366]){
    await pub.setViewportSize({width,height:800});await pub.goto(path,{waitUntil:'load'});await pub.locator('h1').first().waitFor();
    const over=await pub.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    check(path+' '+width,over<=0,over);
    if(shots&&width!==390)await pub.screenshot({path:shots+path+'-'+width+'.png',fullPage:true});
  }
  for(const [path,name] of [['/labour-billing','New Labour Bill'],['/reservations','New Reservation'],['/material-return','New Return'],['/po','New Purchase Order'],['/pr','New Requisition'],['/supplier-invoices','New Invoice'],['/stock-issues','Issue Material'],['/rfq','New RFQ'],['/grn','New GRN'],['/projects','Add Project']]){
    const page=await browserPage(browser,api);await page.goto(path);
    await page.locator('h1').first().waitFor({timeout:40000});
    await page.getByRole('button',{name}).first().click();
    const panel=page.locator('div.fixed.inset-0:visible,[role=dialog]:visible,dialog[open]').last();await panel.waitFor();
    for(const width of [320,390,768,1366]){
      await page.setViewportSize({width,height:850});await page.waitForTimeout(250);
      const over=await panel.evaluate(el=>Math.max(0,...[el,...el.querySelectorAll('div')].filter(d=>!(location.pathname==='/supplier-invoices'&&d.className==='overflow-x-auto')) // six-column line table scrolls in its own box by design
        .filter(d=>d.clientWidth&&/auto|scroll/.test(getComputedStyle(d).overflowX)).map(d=>d.scrollWidth-d.clientWidth)));
      check(path+' dialog '+width,over<=1,over);
      if(shots&&[390,1366].includes(width))await page.screenshot({path:shots+path+'-'+width+'.png'});
    }
    await page.close();
  }
}finally{await browser.close();await api.close()}
assert.equal(bad,0);
