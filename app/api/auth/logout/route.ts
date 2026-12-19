import {tenantHandler} from '@/lib/tenantHandler';
import {NextResponse} from 'next/server'
import {query,context} from '@/lib/controlDb'
import {cookie} from '@/lib/session'
async function runPOST(){
 await query('delete from sessions where digest=?',[context().digest])
 const response=NextResponse.json({ok:true})
 response.cookies.delete(cookie('tenant'))
 return response
}


export const POST=tenantHandler(runPOST)
