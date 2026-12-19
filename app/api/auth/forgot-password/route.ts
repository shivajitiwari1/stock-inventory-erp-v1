import type {NextRequest} from 'next/server'
import {query,audit,failure} from '@/lib/controlDb'
import {hash,token} from '@/lib/session'
import {rateLimit} from '@/lib/rateLimit'
import {isEmail,findTenantAccountsByEmail} from '@/lib/tenantAccounts'
import {mailConfigured,sendMail} from '@/lib/mail'

function appBaseUrl(request?:NextRequest){
 const raw=process.env.APP_URL?.trim().replace(/\/+$/,'')
 if(raw&&/^https?:\/\//i.test(raw))return raw
 return request?.nextUrl.origin??'http://127.0.0.1:3000'
}

export async function POST(r:NextRequest){
 try{
  if(!(await rateLimit('recovery',8,3600000)).ok)return Response.json({error:'Try again later'},{status:429})
  let email=''
  try{
   const body=await r.json()
   email=typeof body?.email==='string'?body.email.trim().toLowerCase():''
  }catch{
   return Response.json({error:'Invalid request'},{status:400})
  }
  if(!isEmail(email))return Response.json({ok:true})
  if(!(await rateLimit('recovery:'+email,5,3600000)).ok)return Response.json({error:'Try again later'},{status:429})
  const accounts=await findTenantAccountsByEmail(email)
  if(accounts.length&&mailConfigured()){
   for(const {company,db,user} of accounts){
    const secret=token()
    const tokenHash=hash(secret)
    await query('update password_resets set usedAt=utc_timestamp() where userId=? and usedAt is null',[user.id],db)
    await query('insert into password_resets(id,userId,tokenHash,expiresAt) values(uuid(),?,?,utc_timestamp()+interval 15 minute)',[user.id,tokenHash],db)
    const link=appBaseUrl(r)+'/reset-password?token='+secret
    const name=typeof user.name==='string'&&user.name.trim()?user.name.trim():'there'
    try{
     await sendMail({
      to:email,
      subject:'Reset your Medhavya ERP password',
      text:`Hello ${name},\n\nWe received a request to reset the password for your ${company.name} account on Medhavya ERP.\n\nOpen this link within 15 minutes to set a new password:\n${link}\n\nIf you did not request this, you can ignore this email. Your password will not change.\n`,
     })
     await audit(user.id,'password.recovery.send',company.id,'',{delivered:true},'OK')
    }catch(e){
     await query('delete from password_resets where tokenHash=?',[tokenHash],db)
     console.error('Password reset email failed',(e as {code?:string})?.code??'unexpected')
     await audit(user.id,'password.recovery.send',company.id,'',{delivered:false},'ERROR').catch(()=>{})
    }
   }
  }else if(accounts.length){
   console.error('Password reset email skipped','SMTP not configured')
  }
  return Response.json({ok:true})
 }catch(e){return failure(e)}
}
