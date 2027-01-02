// Super Admin "Project Requests": shared layout, desktop and phone, and the quote-to-activation steps.
import {chromium} from 'playwright';
import {createHmac} from 'node:crypto';
import bcrypt from 'bcryptjs';
import assert from 'node:assert/strict';
import {baseURL,password,db} from './local.mjs';
const out=process.argv[2];const c=await db();const tag='P'+Date.now().toString(36).toUpperCase(),email=tag.toLowerCase()+'@platform.invalid';
await c.query(`insert into platform.principals(id,name,email,password) values($1,'QA Root',$2,$3)`,[tag,email,await bcrypt.hash(password,10)]);await c.query('delete from platform.rate_limits');
const {rows:[co]}=await c.query(`select c.id,c.name,r.namespace from platform.companies c join platform.registry r on r."companyId"=c.id where lower(c.code)='qaone'`);assert.ok(co);
const T=`"erp_tenant_${co.namespace}"`;
for(const [n,st] of [[1,'REQUESTED'],[2,'CANCELLED'],[3,'REQUESTED']])await c.query(`insert into ${T}.project_requests(id,"companyId","referenceNo","projectName","projectCode",reason,status,"requestedByName") values($1,$2,$3,$4,$5,'QA',$6,'QA Maker')`,[tag+n,co.id,tag+'-'+n,'QA Site '+n,tag+n,st]);
const totp=s=>{const A='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';const key=Buffer.from([...s].map(x=>A.indexOf(x).toString(2).padStart(5,'0')).join('').match(/.{8}/g).map(b=>parseInt(b,2)));const m=Buffer.alloc(8);m.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const h=createHmac('sha1',key).update(m).digest();return String((h.readUInt32BE(h[19]&15)&0x7fffffff)%1000000).padStart(6,'0')};
const b=await chromium.launch({channel:'chrome'});
try{
 const x=await b.newContext({baseURL,viewport:{width:1440,height:900},extraHTTPHeaders:{}});let csrf='';const post=async(u,d)=>{const r=await x.request.post('/api/platform/'+u,{data:d,headers:{origin:baseURL,'x-erp-csrf':csrf}});assert.equal(r.status(),200,await r.text());const j=await r.json();csrf=j.csrf||csrf;return j};
 const {enrollment}=await post('login',{email,password});await post('mfa',{code:totp(enrollment)});
 const p=await x.newPage();p.setDefaultTimeout(12000);const errors=[];p.on('pageerror',e=>errors.push(e.message)).on('console',m=>m.type()==='error'&&errors.push(m.text()));
 await p.goto('/super-admin/projects');await p.locator('main .toolbar select').selectOption(co.id);
 await p.getByText(tag+'-1').waitFor();
 assert.equal(await p.locator('aside nav a[aria-current=page]').innerText(),'Project Requests');
 assert.ok(!(await p.locator('tr',{hasText:tag+'-2'}).innerText()).includes('PENDING'),'cancelled request is not awaiting payment');
 const shot=n=>out&&p.screenshot({path:`${out}/${n}.png`});await shot('requests');
 const open=n=>p.getByRole('button',{name:new RegExp('^(Review|View) '+tag+'-'+n)}).click();const dlg=p.getByRole('dialog');
 const done=async s=>{await p.getByText(new RegExp(`is now ${s}`)).waitFor();await dlg.waitFor({state:'hidden'})};
 await open(1);await dlg.getByLabel('Base charge').fill('1000');await dlg.getByLabel('Discount').fill('100');await shot('dialog');await dlg.getByRole('button',{name:'Send quotation'}).click();await done('quotation sent');
 await p.locator('tr',{hasText:tag+'-1'}).getByText('₹1,062').waitFor();
 await open(1);await dlg.getByRole('button',{name:'Record customer acceptance'}).click();await done('awaiting payment');
 await open(1);await dlg.getByLabel('Payment reference').fill('UTR-'+tag);await dlg.getByRole('button',{name:'Verify payment'}).click();await done('payment verified');
 await open(1);await dlg.getByRole('button',{name:'Activate project'}).click();await done('active');
 await p.locator('section',{has:p.getByRole('heading',{name:'Projects',exact:true})}).getByText('QA Site 1').first().waitFor();
 await open(3);await dlg.getByLabel('Reason for rejecting').fill('Not needed');await dlg.getByRole('button',{name:'Reject request'}).click();await done('rejected');
 await open(2);assert.equal(await dlg.getByRole('button').count(),1,'closed request offers no actions');await dlg.getByRole('button',{name:'Close'}).click();
 await p.setViewportSize({width:390,height:844});await p.evaluate(()=>scrollTo(0,0));assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no sideways scroll');await shot('phone');
 await p.getByRole('button',{name:'Open navigation'}).click();await p.getByRole('link',{name:'Registration Requests'}).waitFor();await p.keyboard.press('Escape');
 await p.setViewportSize({width:1440,height:900});await p.evaluate(()=>document.documentElement.classList.add('dark'));await shot('dark');
 // The pages that already used this layout still work after it moved to its own component
 for(const q of ['dashboard','companies','plans','billing','backups','profile']){await p.goto('/super-admin/'+q);await p.locator('main h1').waitFor();await p.locator('aside nav').waitFor()}
 assert.deepEqual(errors,[]);console.log('project requests ok');
}finally{await b.close();await c.query(`delete from ${T}.project_billing where "requestId" like $1`,[tag+'%']);await c.query(`delete from ${T}.project_requests where id like $1`,[tag+'%']);await c.query(`delete from ${T}.projects where code like $1`,[tag+'%']);await c.query('delete from platform.sessions where actor=$1',[tag]);await c.query('update platform.principals set active=0 where id=$1',[tag]);await c.end()}
