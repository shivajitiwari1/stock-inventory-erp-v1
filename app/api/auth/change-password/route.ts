import {tenantHandler} from '@/lib/tenantHandler';
import type {NextRequest} from 'next/server'
import {context,check,query,audit} from '@/lib/controlDb'
import {verifyPassword,hashPassword} from '@/lib/auth'
import {rateLimit} from '@/lib/rateLimit'
async function runPOST(r:NextRequest){
 const {db,user}=context()
 check((await rateLimit('password:'+user.id,6,600000)).ok,'Try later',429)
 const {currentPassword,newPassword}=await r.json()
 check(typeof currentPassword==='string'&&typeof newPassword==='string'&&newPassword.length>=10&&Buffer.byteLength(newPassword)<=72&&newPassword!==currentPassword,'Choose a different password of 10 to 72 bytes',400)
 const [row]=await query('select password from users where id=?',[user.id],db)
 check(await verifyPassword(currentPassword,row.password),'Incorrect current password',400)
 await query('update users set password=?,mustChangePassword=0,sessionVersion=sessionVersion+1 where id=? and password=?',[await hashPassword(newPassword),user.id,row.password],db)
 await audit(user.id,'password.change',user.companyId)
 return Response.json({ok:true})
}


export const POST=tenantHandler(runPOST)
