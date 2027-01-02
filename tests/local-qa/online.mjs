// Read-only browser checks. Only the tenant sign-in may send a POST.
import {chromium} from 'playwright';
import {readFileSync,writeFileSync} from 'node:fs';
import {parseEnv} from 'node:util';
import assert from 'node:assert/strict';
const baseURL='https://erp.ssgrouptech.com';
const browser=await chromium.launch({channel:'chrome'});
const context=await browser.newContext({baseURL,viewport:{width:1366,height:860},serviceWorkers:'block'});
const mode=process.argv[2]||'public';
const [shard,shards]=(process.argv[3]||'0/1').split('/').map(Number);
const dest='docs/audit/resume-20270102/online-'+mode+(shards>1?'-'+shard:'');
const results=[];
const forms={
 '/supplier-invoices':'New Invoice','/quotations':'New Quotation','/rfq':'New RFQ','/grn':'New GRN','/reservations':'New Reservation',
 '/stock-transfers':'New Transfer','/stock-issues':'Issue Material','/material-return':'New Return','/work-orders':'New Work Order',
 '/labour-billing':'New Labour Bill','/warehouses':'Add Warehouse','/products':'Add Product','/users':'Add User','/contractors':'Add Contractor',
 '/projects':'Request New Project','/pr':'New Requisition','/po':'New Purchase Order','/gate-entry':'New Gate Entry','/dmr':'New DMR Entry'
};
const guest=mode==='public'||mode==='guest';
const extra=['/support','/legal/retention','/reset-password','/register','/login','/forgot-password'];
let signingIn=false;
await context.route('**/*',route=>{
 const req=route.request(), url=new URL(req.url());
 if(url.origin!==baseURL)return route.abort();
 if(['GET','HEAD'].includes(req.method())||signingIn&&url.pathname==='/api/auth/login'&&req.method()==='POST')return route.continue();
 return route.abort();
});
const pages=['/','/features','/industries','/pricing','/support','/register','/demo','/register?plan=STARTER','/about','/contact','/legal/privacy','/legal/terms','/legal/subscription','/legal/refund','/legal/cookie','/login','/forgot-password','/super-admin/login','/dashboard','/super-admin/dashboard'];
const company=readFileSync('tests/local-qa/sweep.mjs','utf8').match(/const all='([^']+)'/)[1].split(' ').concat(['grn','rfq','reservations','stock-transfers']).map(p=>'/'+p);
try{
 if(!guest){
   const qa=parseEnv(readFileSync('.env','utf8'));
   assert.ok(qa.QA_COMPANY_ADMIN_EMAIL&&qa.QA_COMPANY_ADMIN_PASSWORD);
   const login=await context.newPage();
   await login.goto('/login');assert.equal(login.url(),baseURL+'/login');
   await login.locator('input[type=email]').first().fill(qa.QA_COMPANY_ADMIN_EMAIL);
   await login.locator('input[type=password]').first().fill(qa.QA_COMPANY_ADMIN_PASSWORD);
   signingIn=true;
   const [r]=await Promise.all([login.waitForResponse(r=>r.url()===baseURL+'/api/auth/login',{timeout:15000}),login.locator('form button[type=submit]').first().click()]);
   signingIn=false;
   console.log('Sign in',r.status());assert.equal(r.status(),200);
   await login.waitForURL('**/dashboard',{timeout:30000});
   await login.close();
 }
 for(const path of mode==='public'?pages:mode==='guest'?extra:mode==='forms'?Object.keys(forms).filter((_,i)=>i%shards===shard):company.filter((_,i)=>i%shards===shard)){
   const page=await context.newPage();const errors=new Set();
   const row={path,errors:[],widths:{}};
   page.on('pageerror',()=>errors.add('runtime exception'));
   page.on('response',r=>{if(r.status()>=400)errors.add(new URL(r.url()).pathname.split('/').slice(0,3).join('/')+' '+r.status())});
   await page.addInitScript(()=>{window.print=()=>{window.autoPrinted=true}});
   try{
     const r=await page.goto(path,{waitUntil:'domcontentloaded',timeout:45000});
     row.status=r.status();
     await page.waitForLoadState('networkidle',{timeout:12000}).catch(()=>errors.add('load timeout'));
     row.destination=new URL(page.url()).pathname;
     if(guest){
       if(mode==='guest'&&path==='/support'){
         row.signInPrompt=await page.getByText(/Sign in with your company account to raise/).isVisible();
         if(row.signInPrompt)errors.delete('/api/support 401');
       }
       if(path==='/login')console.log('login controls',await page.locator('input,button').evaluateAll(es=>es.map(e=>[e.tagName,e.type,e.placeholder||e.innerText.slice(0,30)])));
       if(path==='/dashboard'||path==='/super-admin/dashboard'){
          if(row.destination!==(path==='/dashboard'?'/login':'/super-admin/login'))errors.add('unexpected redirect');
       }else if(row.destination!==path.split('?')[0])errors.add('unexpected redirect');
     }else if(row.destination!==path)errors.add('redirect');
     if(await page.getByText(/failed to load|unable to load|access denied|internal server error|service unavailable/i).count())errors.add('visible error');
     row.h1=await page.locator('h1').count();
     if(await page.evaluate(()=>window.autoPrinted))errors.add('automatic print');
     if(mode==='forms'){
       const btn=page.getByRole('button',{name:forms[path],exact:true}).first();
       if(await btn.isVisible()){
         await btn.click({timeout:4000});
         await page.waitForLoadState('networkidle',{timeout:14000}).catch(()=>errors.add('dialog data timeout'));
         const panel=page.locator('div.fixed.inset-0:visible, [role=dialog]:visible, dialog[open]').filter({has:page.locator('input,select,textarea')}).last();
         row.formOpened=await panel.isVisible();
         if(!row.formOpened)errors.add('check form selector');
         else {
           row.fields=await panel.locator('input:visible,select:visible,textarea:visible').count();
           row.dialogWidths={};
           for(const width of [1366,390,320]){
             await page.setViewportSize({width,height:850});await page.waitForTimeout(260);
             const over=await panel.evaluate(el=>Math.max(0,...[el,...el.querySelectorAll('div')].filter(d=>d.clientWidth>0&&getComputedStyle(d).overflowY==='auto'&&d.querySelector('input,select,textarea')).map(d=>d.scrollWidth-d.clientWidth)));
             row.dialogWidths[width]=over;
             if(over>1)errors.add('internal dialog scroll '+width);
           }
           const close=panel.getByRole('button',{name:'Cancel',exact:true}).last();
           if(await close.isVisible()){await close.click({timeout:3000});await page.waitForTimeout(250);row.cancelClosed=!await panel.isVisible();if(!row.cancelClosed)errors.add('cancel did not close')}
         }
       }else{errors.add('check action name or access');row.actions=await page.locator('main button:visible').evaluateAll(es=>es.map(e=>e.innerText.trim()).filter(t=>/^(new |add |create |issue |record |return |post )/i.test(t)&&t.length<40).slice(0,4))}
     }
     for(const width of [1366,390,320]){
       await page.setViewportSize({width,height:850});
       await page.waitForTimeout(250);
       row.widths[width]=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
       if(mode==='guest'&&width===320){
         row.offscreen=await page.evaluate(()=>[...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>321&&el.clientWidth>0).map(el=>[el.tagName,String(el.className).slice(0,55)]).slice(0,5));
         if(path==='/register'||path==='/login'||path==='/forgot-password')await page.screenshot({path:dest+'-'+path.slice(1)+'-320.png'});
       }
       if(row.widths[width]>1)errors.add('overflow '+width);
       if(mode==='public'&&['/','/login','/register'].includes(path)&&width!==320)await page.screenshot({path:dest+'-'+(path.slice(1)||'home')+'-'+width+'.png'});
     }
   }catch(e){errors.add(e.name)}
   row.errors=[...errors];results.push(row);
   console.log(path,row.status,row.destination,row.h1,row.errors);
   writeFileSync(dest+'.json',JSON.stringify(results,null,2)+'\n');await page.close();
   if(!guest&&row.destination==='/login')break;
 }
}finally{await browser.close()}
if(results.some(r=>r.errors.length))process.exitCode=1;
