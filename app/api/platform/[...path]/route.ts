import {after,NextRequest,NextResponse} from 'next/server'
import {platformActor,csrf,cookie} from '@/lib/session'
import {check,query,failure,audit} from '@/lib/controlDb'
import {actions,tabs,title} from '@/lib/platformMenu'
import {platformRead} from '@/lib/platformRead'
import {platformWrite} from '@/lib/platformWrite'
import {rateLimit} from '@/lib/rateLimit'
import {processQueuedJobs} from '@/lib/recovery'

type Route={params:Promise<{path:string[]}>}
async function resolve(route:Route){
 const {path}=await route.params
 const [page,id='',tab='overview']=path
 check(!!title(page)&&(path.length===1||(page==='companies'&&path.length<=3&&/^[a-zA-Z0-9_-]{1,64}$/.test(id)&&Object.hasOwn(tabs,tab))),'Not found',404)
 return {page,id,tab,key:id?'company/'+tab:page}
}
export async function GET(r:NextRequest,route:Route){
 try{
  const actor=await platformActor(r)
  const {page,id,tab}=await resolve(route)
  const data=await platformRead(page,id,tab,r.nextUrl.searchParams,actor.id)
  return NextResponse.json({...data,actor:{name:actor.name,email:actor.email},csrf:csrf(actor.digest)})
 }catch(e){return failure(e)}
}
export async function POST(r:NextRequest,route:Route){
 let actor='anonymous',action='write',company:string|null=null
 try{
  const logout=(await route.params).path.join('/')==='logout'
  const p=await platformActor(r,!logout)
  actor=p.id
  if(logout){
   await query('delete from sessions where digest=?',[p.digest])
   const response=NextResponse.json({ok:true})
   response.cookies.delete(cookie('platform'))
   return response
  }
  const {page,id,key}=await resolve(route)
  company=id||null
  const b=await r.json()
  check(Object.hasOwn(actions,key)&&actions[key].includes(b.action))
  check(Object.values(b).every(v=>typeof v==='string'&&v.length<=10000))
  action=b.action
  check((await rateLimit('actions:'+actor,50,60000)).ok,'Too many actions',429)
  const result=await platformWrite(page,id,b,actor)
  // Start now; the daily cron picks up anything that does not finish.
  if(['backup','archive','restore'].includes(action))after(()=>processQueuedJobs(1).then(()=>{},e=>console.error('Recovery job did not start',e instanceof Error?e.message:'')))
  return NextResponse.json(result)
 }catch(e){await audit(actor,action,company,'',{},'DENIED');return failure(e)}
}

