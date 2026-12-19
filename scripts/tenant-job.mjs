import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
const require=createRequire(import.meta.url)
require('ts-node').register({transpileOnly:true,compilerOptions:{module:'commonjs',moduleResolution:'node'}})
const {pool,tenantDB}=require('../lib/controlDb.ts')
const {companySQL,entitlements}=require('../lib/session.ts')
export async function job(moduleKey){
 const company=process.env.ERP_COMPANY_CODE
 assert(company,'Set ERP_COMPANY_CODE for this worker')
 const control=await pool().getConnection()
 try{
  await control.beginTransaction()
  const [[r]]=await control.query(companySQL+' and c.code=? for update',[company])
  assert(r,'Company unavailable')
  const access=await entitlements(r.id,JSON.parse(r.terms),control)
  assert(access.modules.includes(moduleKey),'Module unavailable')
  const db=await tenantDB(r.id,r.namespace)
  const conn=await db.getConnection()
  return {conn,namespace:r.namespace,close:async()=>{conn.release();await control.commit();control.release();await db.end();await pool().end()}}
 }catch(e){await control.rollback();control.release();await pool().end();throw e}
}

