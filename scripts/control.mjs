// Offline operator only. No SQL from HTTP input. Never modify the legacy schema.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import mysql from 'mysql2/promise'
import bcrypt from 'bcryptjs'
import {randomUUID} from 'node:crypto'
import {operator,local,hex,sha,fingerprint} from './vault.mjs'
const require=createRequire(import.meta.url)
require('ts-node').register({transpileOnly:true,compilerOptions:{module:'commonjs',moduleResolution:'node'}})
const {provisionCompany}=require('../services/companyProvisioning.ts')
export const qa=process.env.ERP_QA==='1'
export const platform='medhavya_erp_platform'+(qa?'_qa':'')
export const secret=name=>'storage/private/'+name+'.json'
const read=name=>JSON.parse(fs.readFileSync(secret(name)))
const save=(name,value)=>fs.writeFileSync(secret(name),JSON.stringify(value),{flag:'wx',mode:0o600})
const publicTables=['site_content','site_plans','registrations','demo_requests','contact_messages','support_tickets','subscriptions','company_modules']
const q=async(db,sql,args=[])=>(await db.query(sql,args))[0]
const old='stock_inventory_erp'
async function create(source,name){
 assert(name===platform||/^erp_tenant_[a-f0-9]{16}$/.test(name))
 if(!fs.existsSync(secret(name))){
  assert.equal((await q(source,'select schema_name from information_schema.schemata where schema_name=?',[name])).length,0)
  save(name,{user:'erp_'+hex(8),password:hex(32),key:hex(32),backup:{user:'bak_'+hex(8),password:hex(32)}})
 }
 await q(source,'create database if not exists ?? character set utf8mb4 collate utf8mb4_unicode_ci',[name])
 return operator(name)
}
async function grants(db,name){
 const cfg=read(name)
 for(const [account,backup] of [[cfg,false],[cfg.backup,true]]){
  await q(db,"create user if not exists ?@'localhost' identified by ?",[account.user,account.password])
  const tables=await q(db,'show tables')
  for(const row of tables){
   const t=Object.values(row)[0]
   const privileges=backup||['migration_history','schema_migrations','tenant_marker'].includes(t)?'SELECT':['events','audit_logs','stock_ledger'].includes(t)?'SELECT,INSERT':'SELECT,INSERT,UPDATE,DELETE'
   await q(db,"grant "+privileges+" on ??.?? to ?@'localhost'",[name,t,account.user])
  }
 }
 const runtime=await mysql.createConnection({...local,database:name,user:cfg.user,password:cfg.password})
 try{await q(runtime,name===platform?'select id from principals':'select tenant from tenant_marker')}finally{await runtime.end()}
}
async function structure(source,db,tables){
 await q(db,'SET FOREIGN_KEY_CHECKS=0')
 try{
  for(const t of tables){
   const [ddl]=await q(source,'show create table ??',[t])
   await q(db,ddl['Create Table'].replace('CREATE TABLE ','CREATE TABLE IF NOT EXISTS '))
  }
 }finally{await q(db,'SET FOREIGN_KEY_CHECKS=1')}
}
async function migrate(db,file,history){
 const sql=fs.readFileSync(file,'utf8')
 const [found]=await q(db,'select checksum from ?? where id=?',[history,file])
 if(found){assert.equal(found.checksum,sha(sql));return}
 await q(db,sql)
 await q(db,'insert into ??(id,checksum) values (?,?)',[history,file,sha(sql)])
}
async function init(source,control){
 await structure(source,control,['companies',...publicTables])
 await q(control,'create table if not exists migration_history(id varchar(100) primary key,checksum char(64),applied datetime default current_timestamp)')
 await migrate(control,'database/migrations/0022_payments.sql','migration_history')
 await migrate(control,'database/platform/0001.sql','migration_history')
 await migrate(control,'database/platform/0002.sql','migration_history')
 await grants(control,platform)
 if((await q(control,'select id from principals')).length)return
 const [owner]=await q(source,"select * from users where id='usr_superadmin' and email='shivajitiwari@gmail.com' and status='ACTIVE' and not exists(select 1 from company_memberships where userId=users.id)")
 const [admin]=await q(source,"select u.* from users u join company_memberships m on u.id=m.userId and m.companyId=u.companyId where u.id='usr_company_admin' and u.email='shivajitiwariint@gmail.com' and m.status='ACTIVE' and m.companyId='company_medhavya'")
 assert(owner&&admin)
 await control.beginTransaction()
 if(qa){
  if(!fs.existsSync(secret('qa-login')))save('qa-login',{password:hex()})
  await q(control,"insert into principals(id,name,email,password) values ('qa-owner','QA Owner','owner@example.test',?)",[await bcrypt.hash(read('qa-login').password,12)])
 }else{
  assert.equal((await q(source,'select count(*) n from companies'))[0].n,1)
  await q(control,'insert into principals(id,name,email,password,permissions) values (?,?,?,?,?)',[owner.id,owner.name,owner.email,owner.password,owner.permissions])
 }
 await q(control,'insert into site_content select * from stock_inventory_erp.site_content')
 for(const p of await q(source,'select * from site_plans')){
  const versionId=randomUUID(),terms={...p,projectLimit:10,supportTier:'Standard'}
  await q(control,'insert into versions set ?',[{id:versionId,planKey:p.planKey,terms:JSON.stringify(terms),state:p.isActive?'PUBLISHED':'ARCHIVED'}])
  await q(control,'insert into site_plans set ?',[{...terms,versionId}])
 }
 const modules=(await q(source,'select moduleKey from company_modules where enabled=1')).map(x=>x.moduleKey)
 const demo={planKey:'DEVELOPMENT',modulesJson:JSON.stringify(modules),userLimit:25,warehouseLimit:10,projectLimit:20,storageLimitMb:512,ocrPageLimit:1000,currency:'INR'}
 if(!qa){
  await q(control,'insert into companies select * from stock_inventory_erp.companies')
  await enqueue(control,admin.companyId,admin.name,admin.email,demo)
 }
 for(const code of qa?['ALPHA','BETA']:['OASIS']){
  const name=code==='OASIS'?'Oasis':code
  const email=qa?code.toLowerCase()+'@example.test':admin.email
  const id='co_'+hex(12)
  if(!fs.existsSync(secret(code)))save(code,{code,email,password:hex()})
  await q(control,"insert into companies(id,code,name,plan) values (?,?,?,'DEVELOPMENT')",[id,code,name])
  await enqueue(control,id,name+' Administrator',email,demo)
 }
 await control.commit()
}
async function enqueue(db,companyId,adminName,adminEmail,terms){
  // Generate unique namespace with collision handling
  let namespace;
  let attempts = 0;
  const maxAttempts = 10;
  
  while (attempts < maxAttempts) {
    namespace = hex(8); // 8 bytes = 16 hex chars
    attempts++;
    
    // Check if namespace already exists in registry
    const [existing] = await q(db, 'SELECT 1 FROM registry WHERE namespace = ?', [namespace]);
    if (!existing.length) {
      // Also check if database already exists
      const tenantDbName = 'erp_tenant_' + namespace;
      const [dbExists] = await q(db, 'SELECT schema_name FROM information_schema.schemata WHERE schema_name = ?', ['erp_tenant_' + namespace]);
      if (!existing.length && !dbExists.length) {
        break; // Unique namespace found
      }
    }
  }
  
  if (attempts >= maxAttempts) {
    throw new Error('Failed to generate unique namespace after ' + maxAttempts + ' attempts');
  }
  
  await q(db,'insert into registry set ?',[{companyId,namespace,adminName,adminEmail}]);
  await q(db,'insert into subscriptions set ?',[{id:randomUUID(),companyId,terms:JSON.stringify(terms),plan:'DEVELOPMENT',status:'DEMO',startedAt:new Date().toISOString().slice(0,19).replace('T',' ')}]);
}
async function provision(source,control,r){
 const id=r.companyId
 assert.match(r.namespace,/^[a-f0-9]{16}$/)
 const name='erp_tenant_'+r.namespace
 const db=await create(source,name)
 try{
 const tables=(await q(source,'show tables')).map(x=>Object.values(x)[0]).filter(t=>!publicTables.includes(t)||t==='company_modules')
 await structure(source,db,tables)
 await migrate(db,'database/tenant/0023.sql','schema_migrations')
  await migrate(db,'database/tenant/0024_mrn.sql','schema_migrations')
 const [marker]=await q(db,'select * from tenant_marker')
  if(!marker){
    console.log('Running fingerprint check...')
    const fp = await fingerprint(db)
    for(const [table,[n]] of Object.entries(fp)){
      if(table!=='schema_migrations'){
        console.log(`Fingerprint: ${table} = ${n}`)
        assert.equal(n,0,`Table ${table} should be empty but has ${n} rows`)
      }
    }
    await db.beginTransaction()
  await q(db,'insert into tenant_marker values (?,?,23)',[id,r.namespace])
  if(id==='company_medhavya'&&!qa){
   const snapshot=await fingerprint(source)
   assert(!snapshot.receipt_attachments[0]&&!snapshot.ocr_documents[0]&&!snapshot.dmr_import_batches[0])
   await q(db,'set foreign_key_checks=0')
   for(const t of tables){
    if(['user_sessions','password_resets','email_verifications'].includes(t))continue
    const [scoped]=await q(source,"select column_name from information_schema.columns where table_schema=database() and table_name=? and column_name='companyId'",[t])
    if(scoped)assert.equal((await q(source,'select count(*) n from ?? where companyId<>? or companyId is null',[t,id]))[0].n,0,t)
    await q(db,'insert into ?? select * from stock_inventory_erp.??'+(t==='users'?" where id<>'usr_superadmin'":''),[t,t])
   }
   await q(db,'set foreign_key_checks=1')
   await q(db,"update company_memberships set isCompanyAdmin=1 where userId='usr_company_admin' and companyId=?",[id])
   const after=await fingerprint(db)
   for(const t of tables)if(!['schema_migrations','company_memberships','users','password_resets','user_sessions','email_verifications'].includes(t))assert.deepEqual(after[t],snapshot[t],t)
   assert.equal((await q(db,'select count(*) n from users u join stock_inventory_erp.users s on u.id=s.id and binary u.password=binary s.password'))[0].n,snapshot.users[0]-1)
  }else{
   await q(db,'insert into schema_migrations select * from stock_inventory_erp.schema_migrations')
    const [reg]=await q(control,"select * from registrations where companyId=? and status='APPROVED'",[id])
    const terms=JSON.parse(r.terms)
    console.log('Provisioning company:', r.code, 'with modules:', JSON.parse(terms.modulesJson))
    await provisionCompany(db,{immutableId:id,code:r.code,name:r.name,adminName:r.adminName,adminEmail:r.adminEmail,
      passwordHash:r.regPasswordHash?r.regPasswordHash:await bcrypt.hash(read(r.code).password,12),mustChangePassword:!qa,plan:r.plan,
    address:reg?.address,gstin:reg?.gstin,modules:JSON.parse(terms.modulesJson),ocrEnabled:true})
   for(const role of ['ADMIN','STAFF'])await q(db,'insert into roles set ?',[{id:randomUUID(),companyId:id,name:role==='ADMIN'?'Company Administrator':'Staff',key:role,isAdmin:Number(role==='ADMIN'),isSystem:1,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}])
   assert.equal((await q(db,'select count(*) n from products'))[0].n,0)
  }
  await db.commit()
 }else{assert.equal(marker.tenant,id);assert.equal(marker.namespace,r.namespace)}
 await grants(db,name)
 fs.mkdirSync('storage/tenants/'+r.namespace,{recursive:true})
 const [user]=await q(db,'select u.id from users u join company_memberships m on u.id=m.userId where m.isCompanyAdmin=1 and u.email=? and u.companyId=?',[r.adminEmail,id])
 assert(user)
 await q(control,"update registry set adminId=?,schemaVersion=23,migrated=utc_timestamp(),provisioning='READY' where companyId=?",[user.id,id])
 console.log('READY',r.code)
 }finally{await db.end()}
}
async function main(){
  console.log('Starting main function...')
  const source=await operator()
  console.log('Got source connection')
  try{
  console.log('Getting lock...')
  assert((await q(source,"select get_lock('medhavya-provision',3) ok"))[0].ok)
  console.log('Got lock')
  const control=await create(source,platform)
  console.log('Created control connection')
  try{
  console.log('Running init...')
  await init(source,control)
  console.log('Init completed')
  const jobs=await q(control,"select r.*,c.code,c.name,c.plan,s.terms,reg.passwordHash as regPasswordHash from registry r join companies c on c.id=r.companyId join subscriptions s on s.companyId=c.id left join registrations reg on reg.companyCode=c.code where r.provisioning in ('QUEUED','FAILED') limit 3")
  console.log('Found jobs:', jobs.length)
  for(const job of jobs){
    console.log('Processing job:', job.code, job.companyId, job.provisioning)
    try{await provision(source,control,job)}
    catch(e){await q(control,"update registry set provisioning='FAILED' where companyId=?",[job.companyId]);throw e}
  }
  }finally{await control.end()}
  }finally{await source.end()}
}
if(process.argv[1]?.endsWith('control.mjs') || process.argv[1]?.endsWith('run_control_env5.mjs'))main().catch(e=>{console.error(e.code,e.stack?.split('\n').slice(1,4),e.sqlState);process.exitCode=1})

