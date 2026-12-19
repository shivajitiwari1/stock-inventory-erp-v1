import {createCipheriv,createDecipheriv,randomBytes,randomInt,createHmac,timingSafeEqual} from 'node:crypto'
import {config,check,query,transaction,audit,Rejection} from './controlDb'
import {hash,session,issue,token,cookie,safeRequest} from './session'
import {verifyPassword} from './auth'
import {rateLimit} from './rateLimit'
import {mailConfigured,maskEmail,sendMail} from './mail'
import {NextRequest} from 'next/server'
import type {ResultSetHeader} from '@/lib/sql-types'
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const EMAIL_PENDING='emailotp:'
function encode(bytes:Buffer){
 const bits=[...bytes].map(x=>x.toString(2).padStart(8,'0')).join('')
 return bits.match(/.{5}/g)!.map(v=>alphabet[parseInt(v,2)]).join('')
}
function seal(bytes:Buffer){
 const nonce=randomBytes(12)
 const cipher=createCipheriv('aes-256-gcm',Buffer.from(config().key,'hex'),nonce)
 const body=Buffer.concat([cipher.update(bytes),cipher.final()])
 return Buffer.concat([nonce,cipher.getAuthTag(),body]).toString('base64')
}
function otp(value:string,step:number){
 const b=Buffer.from(value,'base64')
 const cipher=createDecipheriv('aes-256-gcm',Buffer.from(config().key,'hex'),b.subarray(0,12))
 cipher.setAuthTag(b.subarray(12,28))
 const bytes=Buffer.concat([cipher.update(b.subarray(28)),cipher.final()])
 const msg=Buffer.alloc(8)
 msg.writeBigUInt64BE(BigInt(step))
 const h=createHmac('sha1',bytes).update(msg).digest()
 return String((h.readUInt32BE(h[19]&15)&0x7fffffff)%1000000).padStart(6,'0')
}
function emailCodeHash(code:string,actor:string,version:number){
 return createHmac('sha256',config().key).update(`platform-email-otp:${actor}:${version}:${code}`).digest('hex')
}
function sameHex(a:string,b:string){
 if(!/^[a-f0-9]{64}$/.test(a)||!/^[a-f0-9]{64}$/.test(b))return false
 return timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'))
}
function verificationEmail(code:string){
 const text=`Your Medhavya ERP platform verification code is:\n\n${code}\n\nThis code expires in 5 minutes. If you did not try to sign in, you can ignore this email.`
 const html=`<!doctype html><html><body style="margin:0;padding:0;background:#f1f5fb;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5fb;padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">
<tr><td style="background:#1d4ed8;background-image:linear-gradient(135deg,#1d4ed8,#4f46e5);padding:22px 28px">
<div style="font-size:15px;font-weight:700;color:#ffffff;letter-spacing:.02em">Medhavya ERP</div>
<div style="font-size:12px;color:rgba(255,255,255,.78);margin-top:3px">Platform sign-in verification</div>
</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 8px;font-size:18px;letter-spacing:-.01em;color:#0f172a">Your verification code</h1>
<p style="margin:0 0 20px;font-size:13.5px;line-height:1.6;color:#475569">Enter this one-time code to finish signing in to the Medhavya ERP platform.</p>
<div style="text-align:center;margin:0 0 20px"><div style="display:inline-block;padding:16px 24px;border-radius:12px;background:#eff6ff;border:1px solid #bfdbfe;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:10px;color:#1d4ed8">${code}</div></div>
<p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#475569;text-align:center"><strong style="color:#0f172a">Expires in 5 minutes.</strong> Each code is single use.</p>
<p style="margin:0;font-size:12.5px;line-height:1.6;color:#64748b">If you did not try to sign in, you can ignore this email. Your account stays secure.</p>
</td></tr>
<tr><td style="padding:14px 28px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11.5px;color:#94a3b8">Automated message from Medhavya ERP. Please do not reply.</td></tr>
</table></td></tr></table></body></html>`
 return {text,html}
}
export async function begin(r:NextRequest){
 safeRequest(r)
 check((await rateLimit('platform-login',12,900000)).ok,'Try again later',429)
 const {email,password,method}=await r.json()
 check(typeof email==='string'&&typeof password==='string'&&password.length<=200)
 const [u]=await query('select * from principals where email=? and active=1',[email.trim().toLowerCase()])
 if(!u||!await verifyPassword(password,u.password)){
  await audit('anonymous','platform.login',null,'',{},'DENIED')
  check(false,'Invalid credentials',401)
 }
 if(method==='email'){
  check(mailConfigured(),'Email delivery is not configured',503)
  check((await rateLimit('platform-email:'+u.id,5,900000)).ok,'Try again later',429)
  const code=String(randomInt(0,1000000)).padStart(6,'0')
  try{
   await sendMail({
    to:u.email,
    subject:'Your Medhavya ERP platform verification code',
    ...verificationEmail(code),
   })
  }catch(e){
   console.error('Platform verification email failed',(e as {code?:string})?.code??'unexpected')
   throw new Rejection(503,'Could not send verification code. Try again.')
  }
  return issue('challenge',u.id,u.version,null,0,{method:'email',destination:maskEmail(u.email)},EMAIL_PENDING+emailCodeHash(code,u.id,u.version))
 }
 const key=u.mfa?null:randomBytes(20)
 return issue('challenge',u.id,u.version,null,0,{enrollment:key?encode(key):null},key?seal(key):null)
}
export async function complete(r:NextRequest){
 const s=await session(r,'challenge')
 check((await rateLimit('mfa:'+s.actor,10,300000)).ok,'Try again later',429)
 const body=await r.json()
 const code=typeof body.code==='string'?body.code.trim():''
 check(code.length>0&&code.length<=40,'Enter your verification code',400)
 const pending=typeof s.pending==='string'?s.pending:''
 const emailChallenge=pending.startsWith(EMAIL_PENDING)
 if(emailChallenge)check(/^\d{6}$/.test(code),'Invalid or expired code',401)
 const codes:string[]=[]
 const version=await transaction(async db=>{
  const [u]=await query('select * from principals where id=? and version=? and active=1 for update',[s.actor,s.version],db)
  check(u,'Challenge expired',401)
  const [used]=await db.query<ResultSetHeader>("delete from sessions where digest=? and audience='challenge' and expires>utc_timestamp()",[s.digest])
  check(used.affectedRows===1,'Challenge expired',401)
  if(emailChallenge){
   const expected=pending.slice(EMAIL_PENDING.length)
   check(sameHex(expected,emailCodeHash(code,u.id,u.version)),'Invalid or expired code',401)
   let recovery:string[]=JSON.parse(u.recovery||'[]')
   if(!u.mfa){
    for(let i=0;i<8;i++)codes.push(token().slice(0,24))
    recovery=codes.map(hash)
   }
   const secret=u.mfa||seal(randomBytes(20))
   await query('update principals set mfa=?,recovery=? where id=?',[secret,JSON.stringify(recovery),u.id],db)
   await audit(u.id,'platform.emailmfa',null,'',{},'OK',db)
   return u.version
  }
  check(!!u.mfa!==!!pending,'Challenge expired',401)
  const secret=u.mfa||pending
  const now=Math.floor(Date.now()/30000)
  const step=[now-1,now,now+1].find(t=>t>Number(u.lastStep)&&otp(secret,t)===code)
  let recovery:string[]=JSON.parse(u.recovery||'[]')
  if(!step){
   check(recovery.includes(hash(code)),'Invalid or previously used code',401)
   recovery=recovery.filter(x=>x!==hash(code))
  }
  if(!u.mfa){
   for(let i=0;i<8;i++)codes.push(token().slice(0,24))
   recovery=codes.map(hash)
  }
  await query('update principals set mfa=?,lastStep=?,recovery=? where id=?',[secret,step||u.lastStep,JSON.stringify(recovery),u.id],db)
  await audit(u.id,step?'platform.mfa':'platform.recovery',null,'',{},'OK',db)
  return u.version
 })
 const result=await issue('platform',s.actor,version,null,0,{codes})
 result.cookies.delete(cookie('challenge'))
 return result
}
