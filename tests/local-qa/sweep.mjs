import {login,launch,browserPage,evidence} from './client.mjs';
import {writeFileSync} from 'node:fs';
const api=await login(), browser=await launch();
const paths=process.argv.slice(2);
const all='products projects work-orders labour-billing payables payment-reports supplier-invoices quotations quotation-comparison dmr dmr/mapping dmr/import dmr/import-history dmr-reports mrn gate-entry quality-inspection purchase-return physical-verification stock-adjustment stock-valuation stock-ledger stock-management bin-transfer scrap-management material-return stock-issues consumption contractor-consumption project-consumption supply-receipts gst-freight-reports reports purchase-reports supplier-reports suppliers contractors departments uoms warehouses users approval-config approval-history approvals pending-approvals notifications audit-logs company-support company-settings backup-restore ocr mreq pr po dashboard alerts upload-receipt admin/roles admin/sequences admin/masters'.split(' ');
let fail=0;
try{
 for(const path of paths.length?paths:all){
  const page=await browserPage(browser,api);
  const issues=new Set(),requests=new Set();
  page.on('response',r=>{const p=new URL(r.url()).pathname;if(p.startsWith('/api/')){requests.add(p);if(r.status()>=400)issues.add(p+' '+r.status())}});
  page.on('pageerror',e=>issues.add(e.message.slice(0,100)));
  await page.addInitScript(()=>{window.print=()=>{window.unrequestedPrint=true}});
  const item={path};
  try {
   const response=await page.goto('/'+path,{timeout:60000});
   await page.waitForLoadState('networkidle',{timeout:25000}).catch(()=>issues.add('settle timeout'));
   item.title=await page.locator('h1').first().innerText({timeout:15000}).catch(()=>'');
   item.destination=new URL(page.url()).pathname;
   if(!response.ok()||!item.title||new URL(page.url()).pathname!==(path==='upload-receipt'?'/grn':'/'+path))issues.add('check title/route '+new URL(page.url()).pathname);
   if(await page.getByText(/failed to load|unable to load|access denied|internal server error|service unavailable/i).count()) issues.add('visible error');
   if(await page.evaluate(()=>window.unrequestedPrint))issues.add('auto print');
   for(const width of [1366,360,320,1920]){
    await page.setViewportSize({width,height:850});
    await page.waitForTimeout(120);
    const over=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
    if(over>1)issues.add('overflow '+width+' +'+over);
   }
   if(issues.size){await page.setViewportSize({width:360,height:850});await page.screenshot({path:evidence+path.replaceAll('/','-')+'-probe.png'})}
  }catch(e){issues.add(e.message.slice(0,80))}
  item.issues=[...issues];item.requests=[...requests];
  if(issues.size)fail++;
  console.log(path,item.title,item.issues);
  writeFileSync(evidence+path.replaceAll('/','-')+'.json',JSON.stringify(item,null,2)+'\n');
  await page.close();
 }
}finally{await browser.close();await api.close()}
if(fail)process.exitCode=1;
