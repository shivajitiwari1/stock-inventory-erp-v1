// Live, read-only smoke in Firefox and WebKit. Only the sign-in may POST.
import {firefox,webkit} from 'playwright';import {readFileSync} from 'node:fs';import {parseEnv} from 'node:util';
const qa=parseEnv(readFileSync('.env','utf8')),baseURL='https://erp.ssgrouptech.com';let bad=0;
for(const [name,type] of Object.entries({firefox,webkit})){
  const browser=await type.launch();try{
    const c=await browser.newContext({baseURL,viewport:{width:1366,height:768}});let signing=true;
    await c.route('**/*',r=>['GET','HEAD'].includes(r.request().method())||signing?r.continue():r.abort());
    const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message.slice(0,100)));p.on('response',r=>{if(r.status()>=400)errs.push(r.status()+' '+new URL(r.url()).pathname)});
    await p.goto('/login');await p.locator('input[type=email]').fill(qa.QA_COMPANY_ADMIN_EMAIL);await p.locator('input[type=password]').fill(qa.QA_COMPANY_ADMIN_PASSWORD);await p.getByRole('button',{name:'Sign In'}).click();await p.waitForURL('**/dashboard',{timeout:30000});signing=false;
    for(const path of ['/dashboard','/po','/grn','/supplier-invoices','/material-return','/stock-transfers','/labour-billing','/payables']){errs.length=0;await p.goto(path);const h=await p.locator('h1').first().innerText({timeout:20000}).catch(()=>'');await p.waitForLoadState('networkidle',{timeout:10000}).catch(()=>{});const ok=h&&!errs.length;if(!ok)bad++;console.log(ok?'ok':'FAIL',name,path,h,errs)}
  }catch(e){bad++;console.log('FAIL',name,e.message.slice(0,200))}finally{await browser.close()}}
process.exitCode=bad?1:0;
