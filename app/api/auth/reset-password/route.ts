import {NextRequest,NextResponse} from 'next/server'
import bcrypt from 'bcryptjs'
import type {RowDataPacket,ResultSetHeader} from '@/lib/sql-types'
import {query,audit,failure} from '@/lib/controlDb'
import {hash} from '@/lib/session'
import {rateLimit} from '@/lib/rateLimit'
import {findPasswordResetByToken} from '@/lib/tenantAccounts'

/** Complete a password reset with a single-use, expiring token. Revokes sessions. */
export async function POST(request:NextRequest){
 try{
  const limit=await rateLimit('auth:reset',10,15*60_000)
  if(!limit.ok)return NextResponse.json({error:'Too many requests. Try again later.'},{status:429})
  const body=await request.json().catch(()=>null) as Record<string,unknown>|null
  const token=typeof body?.token==='string'?body.token.trim():''
  const password=typeof body?.password==='string'?body.password:''
  if(!/^[a-f0-9]{64}$/.test(token))return NextResponse.json({error:'Invalid or expired token'},{status:400})
  if(password.length<8||Buffer.byteLength(password)>72){
   return NextResponse.json({error:'Password must be 8 to 72 characters'},{status:400})
  }
  const companyCode=typeof body?.companyCode==='string'&&body.companyCode.trim()?body.companyCode.trim():undefined
  const tokenHash=hash(token)
  const found=await findPasswordResetByToken(tokenHash,companyCode)
  if(!found)return NextResponse.json({error:'Invalid or expired token'},{status:400})
  const passwordHash=await bcrypt.hash(password,12)
  const conn=await found.db.getConnection()
  let userId=''
  try{
   await conn.beginTransaction()
   const [rawRows]=await conn.query('select id,userId from password_resets where tokenHash=? and usedAt is null and expiresAt>utc_timestamp() for update',[tokenHash])
   const reset=(rawRows as RowDataPacket[])[0]
   if(!reset)throw Object.assign(new Error('Invalid or expired token'),{status:400})
   const [result]=await conn.query<ResultSetHeader>(
    'update users set password=?,mustChangePassword=0,sessionVersion=sessionVersion+1 where id=? and companyId=?',
    [passwordHash,reset.userId,found.company.id]
   )
   if(result.affectedRows!==1)throw Object.assign(new Error('Invalid or expired token'),{status:400})
   await conn.query('update password_resets set usedAt=utc_timestamp() where id=?',[reset.id])
   await conn.query('update password_resets set usedAt=utc_timestamp() where userId=? and usedAt is null',[reset.userId])
   await conn.commit()
   userId=reset.userId
  }catch(e){
   await conn.rollback()
   throw e
  }finally{
   conn.release()
  }
  await query("delete from sessions where audience='tenant' and actor=? and companyId=?",[userId,found.company.id])
  await audit(userId,'reset.complete',found.company.id)
  return NextResponse.json({ok:true})
 }catch(e){
  const status=(e as {status?:number})?.status
  if(status===400||status===429)return NextResponse.json({error:(e as Error).message},{status})
  return failure(e)
 }
}
