import fs from 'node:fs'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import mysql from 'mysql2/promise'
import path from 'node:path'

export const hex=(n=16)=>crypto.randomBytes(n).toString('hex')
export const sha=data=>crypto.createHash('sha256').update(data).digest('hex')
export const local={host:'127.0.0.1',port:3306,dateStrings:true}
export async function operator(database='stock_inventory_erp'){
  assert.match(database,/^(stock_inventory_erp|medhavya_erp_platform(_qa)?|erp_(tenant|scratch)_[a-f0-9]{16})$/)
  assert(process.env.MYSQL_ROOT_PASSWORD && process.env.DB_HOST===local.host && process.env.DB_NAME==='stock_inventory_erp')
  const db=await mysql.createConnection({...local,database,user:'root',password:process.env.MYSQL_ROOT_PASSWORD,multipleStatements:true})
  const [[r]]=await db.query('select @@datadir d,database() db')
  assert.equal(r.d.replaceAll('\\','/').toLowerCase(),'c:/xampp/mysql/data-erp/')
  assert.equal(r.db,database)
  return db
}
function crypt(key,bytes,open=false) {
 const nonce=open?bytes.subarray(0,12):crypto.randomBytes(12)
 const raw=Buffer.from(key,'hex')
 if(open){
  const d=crypto.createDecipheriv('aes-256-gcm',raw,nonce)
  d.setAuthTag(bytes.subarray(12,28))
  return Buffer.concat([d.update(bytes.subarray(28)),d.final()])
 }
 const c=crypto.createCipheriv('aes-256-gcm',raw,nonce)
 const body=Buffer.concat([c.update(bytes),c.final()])
 return Buffer.concat([nonce,c.getAuthTag(),body])
}
export function seal(key,data){return crypt(key,Buffer.from(JSON.stringify(data)))}
export function unseal(key,data){return JSON.parse(crypt(key,data,true))}
function native(exe,db,user,password,args,input){
 return execFileSync('C:/xampp/mysql/bin/'+exe+'.exe',['--no-defaults','--host=127.0.0.1','--port=3306','--user='+user,'--default-character-set=utf8mb4',...args,db],{windowsHide:true,input,maxBuffer:128*1024*1024,env:{SystemRoot:process.env.SystemRoot,MYSQL_PWD:password}})
}
export async function fingerprint(db,skip=[]){
 const data={}
 const [tables]=await db.query('show tables')
 for(const t of tables.map(r=>Object.values(r)[0]).sort()){
  assert.match(t,/^\w+$/)
  if(skip.includes(t))continue
  const [[{n}]]=await db.query('select count(*) n from ??',[t])
  const [[{Checksum}]]=await db.query('checksum table ?? extended',[t])
  data[t]=[n,Checksum]
 }
 return data
}
export function files(dir){
 const items={}
 if(!fs.existsSync(dir))return items
 for(const name of fs.readdirSync(dir,{recursive:true})){
  const f=path.join(dir,name),stat=fs.lstatSync(f)
  assert(!stat.isSymbolicLink())
  if(!stat.isFile())continue
  const content=fs.readFileSync(f)
  items[name]={sha:sha(content),bytes:content.length,content:content.toString('base64')}
 }
 return items
}
export async function backup(dbName,tenant,dir,creds,key,extras={}){
 const db=await operator(dbName)
 const id=hex(8),file='backups/'+id+'.vault'
 const skip=tenant?['password_resets','user_sessions','email_verifications']:[]
 const rows=await fingerprint(db,skip)
 await db.end()
 const dump=native('mysqldump',dbName,creds.user,creds.password,['--single-transaction','--skip-lock-tables','--no-tablespaces','--hex-blob','--skip-add-drop-table',...skip.map(t=>'--ignore-table='+dbName+'.'+t)])
 const entries=files(dir)
 if(!tenant)delete entries['private\\recovery.key']
 const data={tenant,rows,files:{...entries,...extras},created:new Date(),dump:dump.toString('base64'),sha:sha(dump)}
 fs.writeFileSync(file+'.pending',seal(key,data),{flag:'wx'})
 await drill(file+'.pending',tenant,key)
 fs.renameSync(file+'.pending',file)
 console.log('Verified',file,Object.keys(rows).length,'tables',Object.keys(data.files).length,'files',rows.products,rows.stock_ledger,rows.dmr_import_rows)
 return {id,digest:sha(fs.readFileSync(file))}
}
export async function drill(file,tenant,key){
 const data=unseal(key,fs.readFileSync(file))
 assert.equal(data.tenant,tenant)
 const dump=Buffer.from(data.dump,'base64')
 assert.equal(sha(dump),data.sha)
 const scratch='erp_scratch_'+hex(8)
 const admin=await operator()
 await admin.query('CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',[scratch])
 try{
  native('mysql',scratch,'root',process.env.MYSQL_ROOT_PASSWORD,['--binary-mode'],dump)
  const restored=await operator(scratch)
  try{
   if(tenant)assert.equal((await restored.query('select tenant from tenant_marker'))[0][0].tenant,tenant)
   assert.deepEqual(await fingerprint(restored),data.rows)
  }finally{await restored.end()}
  for(const item of Object.values(data.files))assert.equal(sha(Buffer.from(item.content,'base64')),item.sha)
 } finally {
  assert.match(scratch,/^erp_scratch_[a-f0-9]{16}$/)
  await admin.query('DROP DATABASE ??',[scratch])
  await admin.end()
 }
}

