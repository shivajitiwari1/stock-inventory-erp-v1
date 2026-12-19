import type {NextRequest} from 'next/server'
import {check,failure,audit} from '@/lib/controlDb'
import {issue} from '@/lib/session'
import {rateLimit} from '@/lib/rateLimit'
import {normalizeEmail,resolveTenantLogin} from '@/lib/tenantAccounts'
export async function POST(r:NextRequest){
 try{
  const {companyCode,email,password,portal}=await r.json()
  check(!portal||portal==='tenant')
  check(typeof email==='string'&&typeof password==='string'&&password.length<=200&&email.length<=254&&email.trim().length>0,'Email and password required',400)
  const normalized=normalizeEmail(email)
  check((await rateLimit('login',120,900000)).ok&&(await rateLimit('login:'+normalized,20,900000)).ok,'Try again later',429)
  const {account,ambiguous}=await resolveTenantLogin(normalized,password,typeof companyCode==='string'?companyCode:undefined)
  check(!ambiguous,'Multiple accounts match this email. Contact your administrator.',409)
  check(account,'Invalid credentials',401)
  const {company,db,user:row}=account
  await db.query('update users set lastLogin=utc_timestamp() where id=?',[row.id])
  await audit(row.id,'tenant.login',company.id)
  return issue('tenant',row.id,row.sessionVersion,company.id,company.epoch,{id:row.id,mustChangePassword:!!row.mustChangePassword})
 }catch(e){return failure(e)}
}
