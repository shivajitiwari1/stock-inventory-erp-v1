import {tenantHandler} from '@/lib/tenantHandler';
import {context} from '@/lib/controlDb'
async function runGET(){
 const {modules,company}=context()
 return Response.json({modules:Object.fromEntries(modules.map(k=>[k,true])),companyStatus:company.status})
}


export const GET=tenantHandler(runGET)
