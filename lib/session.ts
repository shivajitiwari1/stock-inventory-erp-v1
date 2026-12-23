import {NextRequest,NextResponse} from 'next/server'
import {createHash,randomBytes,createHmac} from 'node:crypto'
import {config,query,tenantDB,pool,check,assertTenantMarker,type Context} from './controlDb'
import {effective,effectiveSubmodules} from './modules'
import type {RowDataPacket,PoolConnection} from '@/lib/sql-types'

export type Portal='tenant'|'platform'|'challenge'
export const token=()=>randomBytes(32).toString('hex')
export const hash=(value:string)=>createHash('sha256').update(value).digest('hex')
export const cookie=(aud:Portal)=>'erp_'+aud+'_v2'
export const csrf=(digest:string)=>createHmac('sha256',config().key).update('csrf:'+digest).digest('hex')

function requestOrigin(r:NextRequest){
 const proto=r.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()||(process.env.NODE_ENV==='production'?'https':'http')
 const host=r.headers.get('x-forwarded-host')?.split(',')[0]?.trim()||r.headers.get('host')||''
 return {proto,host}
}
function allowedOrigins(){
 const list=new Set<string>()
 for(const raw of [process.env.APP_URL,process.env.VERCEL_URL&&'https://'+process.env.VERCEL_URL,process.env.VERCEL_BRANCH_URL&&'https://'+process.env.VERCEL_BRANCH_URL,process.env.VERCEL_PROJECT_PRODUCTION_URL&&'https://'+process.env.VERCEL_PROJECT_PRODUCTION_URL]){
  if(!raw)continue
  try{list.add(new URL(raw).origin)}catch{/* ignore malformed */}
 }
 return list
}
export function safeRequest(r:NextRequest){
 const {proto,host}=requestOrigin(r)
 check(host&&/^[a-z0-9.-]+(:\d{1,5})?$/i.test(host),'Invalid host',400)
 if(!['GET','HEAD'].includes(r.method)){
  const origin=r.headers.get('origin')
  check(origin===proto+'://'+host||(origin?allowedOrigins().has(origin):false),'Invalid origin')
  const rawLength=r.headers.get('content-length')
  const length=rawLength===null?0:Number(rawLength)
  check(Number.isFinite(length)&&length>=0&&length<=(r.headers.get('content-type')?.startsWith('multipart/form-data')?12*1024*1024:512*1024),'Invalid request size',413)
 }
}
export async function issue(aud:Portal,actor:string,version:number,companyId:string|null,epoch:number,body:object,pending:string|null=null){
 const secret=token(),digest=hash(secret),age=aud==='challenge'?300:28800
 await query("insert into sessions(digest,audience,actor,companyId,version,epoch,expires,verified,pending,touched) values(?,?,?,?,?,?,timestampadd(second,?,utc_timestamp()),if(?='platform',utc_timestamp(),null),?,utc_timestamp())",[digest,aud,actor,companyId,version,epoch,age,aud,pending])
 const res=NextResponse.json({...body,csrf:csrf(digest)},{headers:{'Cache-Control':'private, no-store'}})
 res.cookies.set(cookie(aud),secret,{httpOnly:true,sameSite:'strict',path:'/',maxAge:age,secure:process.env.NODE_ENV==='production'})
 return res
}
function sessionDigest(r:NextRequest,aud:Portal){
 safeRequest(r)
 const raw=r.cookies.get(cookie(aud))?.value
 check(raw&&/^[a-f0-9]{64}$/.test(raw),'Sign in required',401)
 return hash(raw)
}
async function touchSession(digest:string,needsTouch:unknown){
 if(needsTouch!==false)await query('update sessions set touched=utc_timestamp() where digest=? and touched<utc_timestamp()-interval 1 minute',[digest])
}
export async function session(r:NextRequest,aud:Portal){
 const digest=sessionDigest(r,aud)
 const [s]=await query('select *,verified>utc_timestamp()-interval 10 minute recent,touched<utc_timestamp()-interval 1 minute as needs_touch from sessions where digest=? and audience=? and expires>utc_timestamp() and touched>utc_timestamp()-interval 30 minute',[digest,aud])
 check(s,'Session expired',401)
 if(!['GET','HEAD'].includes(r.method))check(r.headers.get('x-erp-csrf')===csrf(digest),'Invalid CSRF token')
 // Use the database clock from the authenticated SELECT: avoid a no-op UPDATE
 // on every click. Keep the UPDATE predicate for concurrent requests.
 await touchSession(digest,s.needs_touch)
 return s
}
export async function platformActor(r:NextRequest,step=false){
 const s=await session(r,'platform')
 const [p]=await query('select id,name,email from principals where id=? and active=1 and version=? and mfa is not null',[s.actor,s.version])
 check(p&&s.verified,'Platform sign in required',401)
 check(!step||s.recent,'Sign in again with MFA to continue',403)
 return {name:p.name,email:p.email,id:s.actor as string,digest:s.digest as string}
}
export async function entitlements(id:string,terms:RowDataPacket,conn?:PoolConnection){
 // Both reads still run against the database on every request. Only
 // overlap independent reads outside a transaction; preserve write ordering.
 const overrideRows=()=>query('select moduleKey,enabled from company_modules where companyId=?',[id],conn)
 const policyRows=()=>query("select name from policies where name like 'disabled.%' and value='1'",[],conn)
 const [overrideData,policyData]=conn
  ? [await overrideRows(),await policyRows()]
  : await Promise.all([overrideRows(),policyRows()])
 return resolveEntitlements(terms,overrideData,policyData.map(m=>m.name))
}
function resolveEntitlements(terms:RowDataPacket,overrideData:RowDataPacket[],policyNames:string[]){
 const overrides=Object.fromEntries(overrideData.map(m=>[m.moduleKey,!!m.enabled]))
 const blocked=policyNames.map(name=>name.slice(9))
 const included=JSON.parse(terms.modulesJson) as string[]
 const modules=effective(included,overrides,blocked)
 return {included,blocked,overrides,modules:[...modules,...effectiveSubmodules(overrides,blocked,modules)]}
}
export const activeSQL="c.status='ACTIVE' and r.provisioning='READY' and s.status in ('ACTIVE','TRIAL','DEMO','COMPLIMENTARY') and s.startedAt<=utc_timestamp() and (s.expiresAt is null or s.expiresAt>utc_timestamp())"
export const companySQL="select c.id,c.name,c.code,c.status,s.plan,s.status subscription,s.startedAt,s.expiresAt,s.terms,s.cycle,r.namespace,r.epoch from companies c join registry r on r.companyId=c.id join subscriptions s on s.companyId=c.id where "+activeSQL

// Read-only requests authenticate from two fresh, schema-scoped statements.
// The left join preserves the distinction between revoked session (401)
// and unavailable/suspended company (403). Never cache auth or permissions.
export const readTenantSessionSQL=`select ss.digest as session_digest,ss.actor as session_actor,
 ss.version as session_version,ss.touched<utc_timestamp()-interval 1 minute as needs_touch,
 co.*,
 coalesce((select json_agg(json_build_object('moduleKey',cm.moduleKey,'enabled',cm.enabled))
   from company_modules cm where cm.companyId=co.id),'[]'::json) as module_overrides,
 coalesce((select json_agg(p.name) from policies p where p.name like 'disabled.%' and p.value='1'),'[]'::json) as disabled_policies
 from sessions ss left join (${companySQL}) co on co.id=ss.companyId and co.epoch=ss.epoch
 where ss.digest=? and ss.audience='tenant' and ss.expires>utc_timestamp()
 and ss.touched>utc_timestamp()-interval 30 minute`

// Read the marker and membership together, still requiring the expected
// marker namespace, company ID, schema version and active membership.
export const readTenantMemberSQL=`select tm.tenant as marker_tenant,tm.namespace as marker_namespace,
 tm.schemaVersion as marker_version,u.id,u.email,u.name,u.role,u.permissions,u.mustChangePassword,u.status,
 m.userId as membership_user,m.isCompanyAdmin
 from (select tenant,namespace,schemaVersion from tenant_marker limit 1) tm
 left join users u on u.id=? and u.companyId=? and u.sessionVersion=? and u.status='ACTIVE'
 left join company_memberships m on m.userId=u.id and m.companyId=u.companyId and m.role=u.role and m.status='ACTIVE'`

async function readTenantActor(r:NextRequest):Promise<Context>{
 const digest=sessionDigest(r,'tenant')
 const [auth]=await query(readTenantSessionSQL,[digest])
 check(auth,'Session expired',401)
 await touchSession(digest,auth.needs_touch)
 check(auth.id&&auth.namespace,'Company access unavailable')
 const {id,name,code,status,plan,subscription,startedAt,expiresAt,terms:rawTerms,cycle,namespace,epoch}=auth
 const db=pool(namespace)
 const [member]=await query(readTenantMemberSQL,[auth.session_actor,id,auth.session_version],db)
 assertTenantMarker(id,namespace,member&&{tenant:member.marker_tenant,namespace:member.marker_namespace,schemaVersion:member.marker_version})
 check(member?.id&&member.membership_user===member.id,'Session expired',401)
 const terms=JSON.parse(rawTerms)
 // The pg compatibility layer decodes json/jsonb into JSON strings.
 const overrides=JSON.parse(auth.module_overrides)
 const policies=JSON.parse(auth.disabled_policies)
 const {modules}=resolveEntitlements(terms,overrides,policies)
 return verifiedTenantContext(r,db,digest,{id,name,code,status,plan,subscription,startedAt,expiresAt,terms:rawTerms,cycle,namespace,epoch},terms,modules,member)
}
function verifiedTenantContext(r:NextRequest,db:Context['db'],digest:string,c:RowDataPacket,terms:RowDataPacket,modules:string[],u:RowDataPacket):Context{
 check(u&&(u.role!=='ADMIN'||u.isCompanyAdmin===1),'Session expired',401)
 check(!u.mustChangePassword||['/change-password','/api/auth/change-password','/api/auth/logout','/api/auth/me'].includes(r.nextUrl.pathname),'Password change required',428)
 return {db,namespace:c.namespace,digest,terms,modules,company:c,user:{id:u.id,name:u.name,email:u.email,status:u.status,companyId:c.id,role:u.role,permissions:JSON.parse(u.permissions||'{}'),portal:'tenant'}}
}

export async function tenantActor(r:NextRequest,conn?:PoolConnection):Promise<Context>{
 if(!conn&&['GET','HEAD'].includes(r.method))return readTenantActor(r)
 const s=await session(r,'tenant')
 if(conn)await query('select companyId from registry where companyId=? for update',[s.companyId],conn)
 const [c]=await query(companySQL+' and c.id=? and r.epoch=?',[s.companyId,s.epoch],conn)
 check(c,'Company access unavailable')
 const db=await tenantDB(c.id,c.namespace)
 const terms=JSON.parse(c.terms)
 // The user lookup and the entitlement checks are independent - one round trip less per request.
 const [[u],{modules}]=await Promise.all([
  query("select u.id,u.email,u.name,u.role,u.permissions,u.mustChangePassword,u.status,m.isCompanyAdmin from users u join company_memberships m on m.userId=u.id and m.companyId=u.companyId and m.role=u.role where u.id=? and u.companyId=? and u.sessionVersion=? and u.status='ACTIVE' and m.status='ACTIVE'",[s.actor,c.id,s.version],db),
  entitlements(c.id,terms,conn),
 ])
 return verifiedTenantContext(r,db,s.digest,c,terms,modules,u)
}

