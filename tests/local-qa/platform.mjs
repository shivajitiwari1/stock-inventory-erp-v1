// Super Admin lifecycle on the local database: sign-in, plans, billing, registration, suspend, hold, backup, archive, restore, delete.
import {request} from 'playwright';
import {createServer} from 'node:http';
import {createHmac,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import bcrypt from 'bcryptjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {baseURL,password,db} from './local.mjs';

// In-memory stand-in for Supabase Storage.
const objects=new Map();
const store=createServer((req,res)=>{const chunks=[];req.on('data',c=>chunks.push(c)).on('end',()=>{
 const body=Buffer.concat(chunks),path=decodeURIComponent(new URL(req.url,'http://x').pathname);const key=path.replace(/^\/storage\/v1\/object\/(authenticated\/)?qa\//,'');
 const json=(s,v)=>{res.writeHead(s,{'content-type':'application/json'});res.end(JSON.stringify(v))};
 if(path==='/storage/v1/object/list/qa'){const {prefix,search=''}=JSON.parse(body);return json(200,[...objects.keys()].filter(k=>k.startsWith(prefix+'/')&&k.slice(prefix.length+1).includes(search)).map(k=>({name:k.slice(prefix.length+1)})))}
 if(req.method==='POST'){if(objects.has(key))return json(409,{error:'Duplicate'});objects.set(key,body);return json(200,{Key:key})}
 if(req.method==='GET'&&objects.has(key)){res.writeHead(200,{'content-type':'application/octet-stream'});return res.end(objects.get(key))}
 json(404,{statusCode:'404',error:'not_found',message:'Object not found'})})});
await new Promise((ok,no)=>store.listen(3272,'127.0.0.1',ok).on('error',no));

const c=await db();const tag='T'+Date.now().toString(36).toUpperCase();const email='root-'+tag.toLowerCase()+'@platform.invalid';
const sql=(q,p=[])=>c.query(q,p).then(r=>r.rows);
await c.query('set search_path to platform,compat,extensions');
await c.query(`insert into principals(id,name,email,password) values($1,'QA Root',$2,$3)`,[tag,email,await bcrypt.hash(password,10)]);
await c.query(`insert into policies(name,value) values('registration','open'),('backupInterval','0') on conflict(name) do update set value=excluded.value`);
await c.query('delete from rate_limits'); // local test database only
// Companies left by interrupted runs of this test would use up the eight-company limit.
for(const x of await sql(`select c.id,r.namespace from companies c join registry r on r."companyId"=c.id where c.code ~ '^QA-T[0-9A-Z]{8}$' and c.name like 'QA Lifecycle %'`)){
 await c.query(`delete from messages where ticket in (select id from support_tickets where "companyId"='${x.id}')`);
 for(const t of ['support_tickets','payments','subscriptions','company_modules','recovery_jobs','sessions','registry'])await c.query(`delete from ${t} where "companyId"=$1`,[x.id]);
 await c.query('update registrations set "companyId"=null where "companyId"=$1',[x.id]);await c.query('delete from companies where id=$1',[x.id]);
 await c.query(`drop schema if exists "erp_tenant_${x.namespace}" cascade`);
}
const template=['database/postgres/tenant.sql','database/tenant/0070_inventory_ops_classification.sql','database/tenant/0072_project_reference_fks.sql'].map(f=>readFileSync(f,'utf8')).join('\n');
assert(!template.includes('$tpl$'));
await c.query(`create or replace function platform.provision_tenant(schema_name text, company_id text, namespace text) returns void language plpgsql as $fn$ declare prev text:=current_setting('search_path'); begin execute 'create schema '||quote_ident(schema_name); perform set_config('search_path',quote_ident(schema_name)||',compat,extensions,public',true); execute $tpl$${template}$tpl$; execute format('insert into %I.tenant_marker values(%L,%L,23)',schema_name,company_id,namespace); perform set_config('search_path',prev,true); end $fn$`);

// json_value is built in from PostgreSQL 17, which the live site runs.
if(Number((await sql('show server_version_num'))[0].server_version_num)<170000)await c.query(`create or replace function public.json_value(doc extensions.citext, path text) returns text language sql immutable as $$ select doc::text::jsonb ->> substr(path,3) $$`);

const fresh=()=>request.newContext({baseURL,extraHTTPHeaders:{origin:baseURL},timeout:90000,maxRedirects:0});
const api=await fresh(),guest=await fresh();let csrf='';
const call=async(path,data,want=200,who=api)=>{const r=await who.fetch('/api/platform/'+path,{method:data?'POST':'GET',data,headers:{'x-erp-csrf':csrf}});const j=await r.json().catch(()=>({}));if(j.csrf)csrf=j.csrf;const line=[data?.action??'',path,r.status(),j.error??''].join(' ');console.log(line);assert.ok([want].flat().includes(r.status()),line);return j};
const totp=secret=>{const A='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';const bits=[...secret].map(x=>A.indexOf(x).toString(2).padStart(5,'0')).join('');const key=Buffer.from(bits.match(/.{8}/g).map(b=>parseInt(b,2)));const m=Buffer.alloc(8);m.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const h=createHmac('sha1',key).update(m).digest();return String((h.readUInt32BE(h[19]&15)&0x7fffffff)%1000000).padStart(6,'0')};
const tenantLogin=async(companyCode,mail,pw=password)=>{const a=await fresh();const r=await a.post('/api/auth/login',{data:{companyCode,email:mail,password:pw}});return {a,status:r.status(),csrf:(await r.json().catch(()=>({}))).csrf}};
const why={reason:'QA lifecycle check'};
try{
 await call('login',{email,password:password+'x'},401);
 const {enrollment}=await call('login',{email,password});await call('mfa',{code:'000000'},[401,200]);
 const again=enrollment&&await call('login',{email,password});await call('mfa',{code:totp(again.enrollment)});
 await call('dashboard');await call('dashboard',undefined,401,guest);

 // Plans
 const terms={name:'QA '+tag,planKey:tag,monthlyPrice:'1000',annualPrice:'10000',gstPercent:'18',trialDays:'14',modules:'suppliers,pr,rfq,po,grn,mrn,invoices',userLimit:'5',warehouseLimit:'3',projectLimit:'5',storageLimitMb:'100',ocrPageLimit:'10',supportTier:'Standard',sortOrder:'1'};
 await call('plans',{...why,action:'draft',...terms,monthlyPrice:'-5'},400);
 await call('plans',{...why,action:'draft',...terms});
 const [v]=await sql('select id from versions where "planKey"=$1',[tag]);
 await call('plans',{...why,action:'publish',target:v.id});await call('plans',{...why,action:'publish',target:v.id},[400,403,409]);

 // Registration: duplicate codes, confirmation and provisioning
 const code='QA-'+tag,adminMail='owner-'+tag.toLowerCase()+'@qa.invalid';
 const reg=await guest.post('/api/public/register',{data:{companyName:'QA Lifecycle '+tag,projectName:'QA Site',adminName:'QA Owner',email:adminMail,password,confirmPassword:password,companyCode:code,planKey:tag,terms:true}});assert.equal(reg.status(),201,await reg.text());
 const [app]=await sql('select id from registrations where email=$1',[adminMail]);
 await call('registrations',{...why,action:'approve',target:app.id,confirm:'WRONG'},409);
 await call('registrations',{...why,action:'approve',target:app.id,confirm:code});await call('registrations',{...why,action:'approve',target:app.id,confirm:code},409);
 const [co]=await sql('select r.*,c.code from registry r join companies c on c.id=r."companyId" where c.code=$1',[code]);const id=co.companyId,sec=`companies/${id}/`;
 // Start times are stored to the nearest second, so a new subscription can begin up to half a second ahead.
 const act=async(tab,body,want)=>{const r=await call(sec+tab,{...why,confirm:code,...body},want);if(body.action==='assign')await new Promise(ok=>setTimeout(ok,1100));return r};
 const status=async()=>(await sql('select c.status,r.held,r.requested,r."purgeAfter",r."backupId" from companies c join registry r on r."companyId"=c.id where c.id=$1',[id]))[0];
 let t=await tenantLogin(code,adminMail);assert.equal(t.status,200,'new company signs in');

 // Billing
 await act('subscription',{action:'assign',target:v.id,mode:'PENDING_PAYMENT',cycle:'ANNUAL'});
 const [pay]=await sql(`select p.id,p.amount,p.tax from payments p where p."companyId"=$1 and p.status='PENDING'`,[id]);assert.deepEqual([pay.amount,pay.tax].map(Number),[10000,1800]);
 assert.notEqual((await tenantLogin(code,adminMail)).status,200,'unpaid company cannot sign in');
 await call('billing',{...why,action:'verify',target:pay.id,reference:'REF-'+tag});await call('billing',{...why,action:'verify',target:pay.id,reference:'REF-'+tag},409);
 t=await tenantLogin(code,adminMail);assert.equal(t.status,200,'paid company signs in');
 await act('subscription',{action:'assign',target:v.id,mode:'PENDING_PAYMENT',cycle:'MONTHLY'});const [p2]=await sql(`select id,amount from payments where "companyId"=$1 and status='PENDING'`,[id]);assert.equal(Number(p2.amount),1000);
 await call('billing',{...why,action:'verify',target:p2.id,reference:'REF-'+tag},409);
 await call('billing',{...why,action:'rejectPayment',target:p2.id,reference:'NO-'+tag});assert.notEqual((await tenantLogin(code,adminMail)).status,200,'rejected payment gives no access');
 await act('subscription',{action:'assign',target:v.id,mode:'COMPLIMENTARY',cycle:'MONTHLY'});

 // Suspend and reactivate
 t=await tenantLogin(code,adminMail);assert.equal((await t.a.get('/api/products')).status(),200);
 await act('security',{action:'suspend',confirm:'WRONG'},400);await act('security',{action:'suspend'});
 assert.ok([401,403].includes((await t.a.get('/api/products')).status()),'open session ends');assert.notEqual((await tenantLogin(code,adminMail)).status,200);
 const other=await tenantLogin('qaone','maker@qaone.invalid');assert.equal(other.status,200,'other companies unaffected');
 await act('security',{action:'reactivate'});t=await tenantLogin(code,adminMail);assert.equal(t.status,200);

 // Admin password reset link
 const {secret}=await act('security',{action:'reset',target:(await sql('select "adminId" from registry where "companyId"=$1',[id]))[0].adminId});
 const pw2=password+'R1';const done=await guest.post('/api/auth/reset-password',{data:{token:secret,password:pw2,newPassword:pw2,confirmPassword:pw2}});assert.equal(done.status(),200,await done.text());
 assert.equal((await tenantLogin(code,adminMail,pw2)).status,200);

 // Backup
 const settle=async()=>{for(let i=0;i<60;i++){const [j]=await sql(`select kind,state,artifact,digest from recovery_jobs where "companyId"=$1 order by created desc,(state='QUEUED') desc limit 1`,[id]);if(j.state!=='QUEUED')return j;await new Promise(r=>setTimeout(r,500))}throw Error('job did not finish')};
 const latest=async kind=>{await settle();return (await sql(`select * from recovery_jobs where "companyId"=$1 and kind=$2 order by completed desc nulls last limit 1`,[id,kind]))[0]};
 const schema='erp_tenant_'+co.namespace;
 await c.query(`insert into "${schema}".suppliers(id,"companyId",name,"createdAt") values('exact','${id}','Quote '' " Ω',now()::text)`);
 await act('backup',{action:'backup'});const job=await latest('BACKUP');assert.equal(job.state,'VERIFIED');
 const vault=objects.get(`_backups/${id}/${job.artifact}.vault`),portable=objects.get(`_backups/${id}/${job.artifact}.portable`);assert.ok(vault&&portable);
 assert.equal(createHash('sha256').update(vault).digest('hex'),job.digest);assert.ok(!vault.includes('tenant_marker')&&!portable.includes(adminMail),'encrypted');
 t=await tenantLogin(code,adminMail,pw2);
 const exp=async(d,w=200)=>{const r=await t.a.post('/api/company/export',{data:d,headers:{'x-erp-csrf':t.csrf}});assert.equal(r.status(),w,await r.text().catch(()=>''));return r};
 assert.equal((await (await t.a.get('/api/company/export')).json()).available,true,'export offered to the company');
 await exp({action:'authorize',password:'wrong'},403);const {token}=await (await exp({action:'authorize',password:pw2})).json();
 const pass='qa-export-passphrase';const file=await (await exp({action:'download',token,passphrase:pass})).body();await exp({action:'download',token,passphrase:pass},403);
 const {scryptSync}=await import('node:crypto');const d=createDecipheriv('aes-256-gcm',scryptSync(pass,file.subarray(0,16),32),file.subarray(16,28));d.setAuthTag(file.subarray(28,44));
 const data=JSON.parse(Buffer.concat([d.update(file.subarray(44)),d.final()]));assert.equal(data.tenant,id);assert.equal(data.rows.suppliers.find(s=>s.id==='exact').name,'Quote \' " Ω');
 assert.ok(!JSON.stringify(data).includes('$2')&&!data.rows.users.some(u=>'password' in u),'export has no password hashes');

 // Hold, archive, restore
 await act('backup',{action:'hold'});await act('backup',{action:'archive',authority:'QA owner'},[403,409]);await act('backup',{action:'release'});
 await act('backup',{action:'restore'},[403,409]);
 await act('backup',{action:'archive',authority:'QA owner'});const arch=await latest('ARCHIVE');assert.equal(arch.state,'VERIFIED');
 let s=await status();assert.equal(s.status,'ARCHIVED');assert.ok(new Date(s.purgeAfter)-Date.now()>180*864e5,'kept at least six months');
 await act('security',{action:'reactivate'},[403,409]);assert.notEqual((await tenantLogin(code,adminMail,pw2)).status,200);
 await c.query(`update "${schema}".suppliers set name='tampered' where id='exact'`);
 await act('backup',{action:'restore'});assert.equal((await latest('RESTORE')).state,'FAILED','changed data is not accepted');assert.equal((await status()).status,'ARCHIVED');
 await c.query(`update "${schema}".suppliers set name=$1 where id='exact'`,['Quote \' " Ω']);
 await act('backup',{action:'restore'});await settle();s=await status();assert.equal(s.status,'SUSPENDED');assert.equal(s.purgeAfter,null);
 await act('security',{action:'reactivate'});assert.equal((await tenantLogin(code,adminMail,pw2)).status,200,'restored company works');

 // Scheduled run needs the secret, not a header anyone can send
 const cron=(headers,who=guest)=>who.get('/api/platform/cron/recovery',{headers});
 assert.equal((await cron({})).status(),401);assert.equal((await cron({'x-vercel-cron':'1'})).status(),401);assert.equal((await cron({authorization:'Bearer wrong'})).status(),401);
 await call('backups',{...why,action:'schedule',value:'1'});const before=(await sql('select count(*)::int n from recovery_jobs'))[0].n;
 const run=await (await cron({authorization:'Bearer local-qa-cron'})).json();console.log('cron',JSON.stringify(run));assert.ok(run.ok&&run.processed>=2);
 const rerun=await (await cron({authorization:'Bearer local-qa-cron'})).json();assert.equal(rerun.processed,0,'not repeated the same day');assert.ok((await sql('select count(*)::int n from recovery_jobs'))[0].n>before);
 await call('backups',{...why,action:'schedule',value:'0'});

 // Cancel and delete
 await act('subscription',{action:'cancel'});assert.notEqual((await tenantLogin(code,adminMail,pw2)).status,200);
 await act('security',{action:'deleteCompany',confirmDelete:'DELETE'},409);await act('security',{action:'suspend'});
 await act('security',{action:'deleteCompany',confirmDelete:'no'},400);await act('security',{action:'deleteCompany',confirmDelete:'DELETE'});
 assert.equal((await sql('select 1 from companies where id=$1',[id])).length,0);assert.equal((await tenantLogin('qaone','maker@qaone.invalid')).status,200);
 await call('plans',{...why,action:'archivePlan',target:v.id});
 await c.query(`drop schema "${schema}" cascade`);
 console.log('platform ok');
}finally{await c.query('delete from sessions where actor=$1',[tag]).catch(()=>{});await c.query('update principals set active=0 where id=$1',[tag]).catch(()=>{});await c.end();store.close();store.closeAllConnections();await Promise.all([api.dispose(),guest.dispose()])}
