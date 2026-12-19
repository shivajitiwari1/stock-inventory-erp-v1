import {tenantHandler} from '@/lib/tenantHandler';
import {context} from '@/lib/controlDb'
import {csrf} from '@/lib/session'
async function runGET(){
 const {user,modules,company,terms,digest}=context()
 const {id,code,name,status,plan,subscription,startedAt,expiresAt}=company
 return Response.json({...user,modules,company:{id,code,name,status,plan,subscription,startedAt,expiresAt},terms,csrf:csrf(digest)})
}


export const GET=tenantHandler(runGET)
