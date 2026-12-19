import {tenantHandler} from '@/lib/tenantHandler'
import {audit,context,query,check,config} from '@/lib/controlDb'
import {verifyPassword} from '@/lib/auth'
import {rateLimit} from '@/lib/rateLimit'
import {hash,token} from '@/lib/session'
import {createCipheriv,randomBytes,scryptSync,createDecipheriv} from 'node:crypto'
import type {ResultSetHeader} from '@/lib/sql-types'
import {pool} from '@/lib/controlDb'
import {backupKey,downloadObject,objectExists} from '@/lib/storage'

export const GET=tenantHandler(async()=>{
 const {user}=context()
 check(user.role==='ADMIN')
 const [r]=await query('select backupId from registry where companyId=?',[user.companyId])
 const rows=await query('select kind,state,created,completed from recovery_jobs where companyId=? order by created desc limit 10',[user.companyId])
 return Response.json({rows,available:!!r.backupId&&await objectExists(backupKey(user.companyId,r.backupId))})
})
export const POST=tenantHandler(async r=>{
 const {user,db,digest}=context()
 check(user.role==='ADMIN')
 check((await rateLimit('export:'+user.companyId,10,600000)).ok,'Too many requests',429)
 const body=await r.json()
 const [c]=await query('select backupId,generation from registry where companyId=?',[user.companyId])
 if(body.action==='download'){
  check(typeof body.token==='string'&&typeof body.passphrase==='string'&&body.passphrase.length>=12&&body.passphrase.length<=120)
  const [grant]=await pool().query<ResultSetHeader>("delete from sessions where digest=? and audience='export' and actor=? and companyId=? and expires>utc_timestamp() and pending=?",[hash(body.token),user.id,user.companyId,digest+c.backupId])
  check(grant.affectedRows===1,'Request a fresh download authorization')
  check(/^[0-9a-f]{16}$/.test(c.backupId))
  const data=(await downloadObject(backupKey(user.companyId,c.backupId))).data
  const decipher=createDecipheriv('aes-256-gcm',Buffer.from(config().key,'hex'),data.subarray(0,12))
  decipher.setAuthTag(data.subarray(12,28))
  const plain=Buffer.concat([decipher.update(data.subarray(28)),decipher.final()])
  check(JSON.parse(plain.toString()).tenant===user.companyId)
  const salt=randomBytes(16),nonce=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',scryptSync(body.passphrase,salt,32),nonce)
  const encrypted=Buffer.concat([cipher.update(plain),cipher.final()])
  await audit(user.id,'export.download',user.companyId)
  return new Response(new Uint8Array(Buffer.concat([salt,nonce,cipher.getAuthTag(),encrypted])),{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="company-export.enc"'}})
 }
 const [account]=await query('select password from users where id=?',[user.id],db)
 check(typeof body.password==='string'&&await verifyPassword(body.password,account.password),'Reauthentication required')
 if(body.action==='request'){
  check(!(await query("select id from recovery_jobs where companyId=? and state='QUEUED'",[user.companyId])).length,'Already queued',409)
  await query("insert into recovery_jobs(id,companyId,generation,state,kind) values(uuid(),?,?,'QUEUED','BACKUP')",[user.companyId,c.generation])
  await audit(user.id,'export.request',user.companyId)
  return Response.json({ok:true})
 }
 check(body.action==='authorize'&&c.backupId)
 const key=token()
 await query("insert into sessions(digest,audience,actor,companyId,expires,pending) values(?,'export',?,?,utc_timestamp()+interval 60 second,?)",[hash(key),user.id,user.companyId,digest+c.backupId])
 await audit(user.id,'export.authorize',user.companyId)
 return Response.json({token:key})
})

