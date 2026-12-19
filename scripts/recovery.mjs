import {operator,backup,drill,sha,seal,unseal,fingerprint,files} from './vault.mjs'
import {platform,secret} from './control.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
export function deadline(verified){
 const date=new Date(verified.getTime()+19800000)
 const day=date.getUTCDate()
 date.setUTCDate(1)
 date.setUTCMonth(date.getUTCMonth()+7)
 date.setUTCDate(0)
 date.setUTCDate(Math.min(day,date.getUTCDate()))
 return new Date(date.getTime()-19800000)
}
export function eligible(r,now){
 return r.status==='ARCHIVED'&&!r.held&&!!r.requested&&!!r.purgeAfter&&r.artifact===r.backupId&&r.generation===r.jobGeneration&&r.verified&&!r.pending&&now>=new Date(r.purgeAfter.replace(' ','T')+'Z')
}
const stamp=date=>date.toISOString().slice(0,19).replace('T',' ')
async function main(){
 const key=fs.readFileSync('storage/private/recovery.key','utf8')
 const db=await operator(platform)
 const run=async(sql,args=[])=>(await db.query(sql,args))[0]
 try{
  assert((await run("select get_lock('medhavya-vault',1) ok"))[0].ok)
  const dry=process.argv.includes('--dry-run')
  const [interval]=await run("select value from policies where name='backupInterval'")
  if(!dry&&['1','7'].includes(interval?.value))await run(`insert into recovery_jobs(id,companyId,generation,state,kind)
   select uuid(),r.companyId,r.generation,'QUEUED','BACKUP' from registry r join companies c on r.companyId=c.id where c.status='ACTIVE' and r.provisioning='READY'
   and not exists(select 1 from recovery_jobs j where j.companyId=r.companyId and (state='QUEUED' or created>now()-interval ? day))`,[Number(interval.value)])
  if(!dry)for(const job of await run("select * from recovery_jobs where state='QUEUED' order by created limit 3")){
   try{
    await db.beginTransaction()
    const [r]=await run('select r.*,c.status,utc_timestamp() currentUTC from registry r join companies c on c.id=r.companyId where r.companyId=? for update',[job.companyId])
    assert(r&&r.provisioning==='READY'&&job.generation===r.generation)
    const id=r.companyId
    assert.match(r.namespace,/^[a-f0-9]{16}$/)
    const database='erp_tenant_'+r.namespace,dir='storage/tenants/'+r.namespace
    const cfg=JSON.parse(fs.readFileSync(secret(database)))
    const tenant=await operator(database)
    let artifact
    try{
     const [[marker]]=await tenant.query('select * from tenant_marker')
     assert(marker.tenant===id&&marker.namespace===r.namespace&&marker.schemaVersion===23)
     const attachments=files(dir)
     const [docs]=await tenant.query('select storedPath,sha256 from ocr_documents union all select storedPath,sha256 from receipt_attachments')
     for(const doc of docs)assert.equal(attachments[doc.storedPath.replaceAll('/',process.platform==='win32'?'\\':'/')]?.sha,doc.sha256)
     if(job.kind==='RESTORE'){
      assert(r.status==='ARCHIVED'&&r.requested)
      const [original]=await run("select digest from recovery_jobs where companyId=? and generation=? and artifact=? and kind='ARCHIVE' and state='VERIFIED'",[id,r.generation,r.backupId])
      assert.match(r.backupId,/^[a-f0-9]{16}$/)
      const file='backups/'+r.backupId+'.vault',data=fs.readFileSync(file)
      assert.equal(sha(data),original.digest)
      await drill(file,id,key)
      const snapshot=unseal(key,data)
      assert.deepEqual(await fingerprint(tenant,['password_resets','user_sessions','email_verifications']),snapshot.rows)
      assert.deepEqual(attachments,snapshot.files)
      artifact={id:r.backupId,digest:original.digest}
      await run("update companies set status='SUSPENDED' where id=?",[id])
      await run('update registry set requested=null,purgeAfter=null,generation=generation+1,epoch=epoch+1 where companyId=?',[id])
     }else{
      assert(r.status!=='ARCHIVED')
      artifact=await backup(database,id,dir,cfg.backup,key)
      const rows={}
      const omit=['users','password_resets','email_verifications','user_sessions','app_settings','schema_migrations','audit_logs','tenant_marker','ocr_jobs','idempotency_keys']
      for(const [t,[n]] of Object.entries(await fingerprint(tenant,omit))){
       assert(n<=100000)
       rows[t]=(await tenant.query('select * from ??',[t]))[0]
      }
      rows.users=(await tenant.query('select id,name,email,role,status from users'))[0]
      const wrappingKey=JSON.parse(fs.readFileSync(secret(platform))).key
      const bytes=seal(wrappingKey,{tenant:id,rows,files:attachments})
      assert.equal(unseal(wrappingKey,bytes).tenant,id)
      fs.writeFileSync('backups/'+artifact.id+'.portable',bytes,{flag:'wx'})
      await run('update registry set backupId=? where companyId=?',[artifact.id,id])
      if(job.kind==='ARCHIVE'){
       assert(r.requested&&r.status==='SUSPENDED'&&!r.held)
       const [clock]=await run('select utc_timestamp() t')
       const due=deadline(new Date(clock.t.replace(' ','T')+'Z'))
       await run('update registry set purgeAfter=? where companyId=?',[stamp(due),id])
       await run("update companies set status='ARCHIVED' where id=?",[id])
      }
     }
    }finally{await tenant.end()}
    await run("update recovery_jobs set state='VERIFIED',artifact=?,digest=?,completed=utc_timestamp() where id=?",[artifact.id,artifact.digest,job.id])
    await run("insert into events(requestId,actor,companyId,action,outcome) values(uuid(),'worker',?,?,'OK')",[id,job.kind])
    await db.commit()
   }catch(e){
    await db.rollback()
    await run("update recovery_jobs set state='FAILED' where id=?",[job.id])
    console.error('Job blocked',job.kind,e.code,e.stack?.split('\n').find(x=>x.includes('recovery.mjs')))
    process.exitCode=1
   }
  }
  const archived=await run(`select c.status,r.*,j.artifact,j.generation jobGeneration,j.digest,j.state='VERIFIED' verified,utc_timestamp() currentUTC,
   exists(select 1 from recovery_jobs w where w.companyId=c.id and w.state='QUEUED') pending
   from companies c join registry r on c.id=r.companyId join recovery_jobs j on j.companyId=c.id and j.artifact=r.backupId and j.kind='ARCHIVE' where c.status='ARCHIVED'`)
  let reviews=0
  for(const r of archived)if(eligible(r,new Date(r.currentUTC.replace(' ','T')+'Z'))){
   assert.match(r.artifact,/^[a-f0-9]{16}$/)
   const bytes=fs.readFileSync('backups/'+r.artifact+'.vault')
   if(sha(bytes)===r.digest&&unseal(key,bytes).tenant===r.companyId)reviews++
  }
  console.log('Retention dry run. Eligible for review:',reviews,'Permanent deletion disabled.')
 }finally{await db.end()}
}
if(process.argv[1]?.endsWith('recovery.mjs'))main().catch(e=>{console.error(e.code);process.exitCode=1})

