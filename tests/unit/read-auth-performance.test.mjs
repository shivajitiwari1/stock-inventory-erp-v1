// Run using Node 24+: node --test tests/unit/read-auth-performance.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const moduleURL=src=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(src,{mode:'transform'})).toString('base64');
const asModule=src=>import(moduleURL(src));
const realModulesURL=moduleURL(read('lib/modules.ts')
 .replace("'./menu'",JSON.stringify(moduleURL(read('lib/menu.ts'))))
 .replace("'./routePermissions'",JSON.stringify(moduleURL(read('lib/routePermissions.ts')))));
const mock={calls:[],rows:[]};
globalThis[Symbol.for('erp.read.auth.test')]=mock;
const raw='a'.repeat(64),digest=createHash('sha256').update(raw).digest('hex');
const impl=read('lib/session.ts')
 .replace("import {NextRequest,NextResponse} from 'next/server'",'const NextResponse={}')
 .replace("import {config,query,tenantDB,pool,check,assertTenantMarker,type Context} from './controlDb'",`
 const mock=globalThis[Symbol.for('erp.read.auth.test')];
 const config=()=>({key:'test-only-secret-not-real-key'});
 const query=async(sql,params,db)=>{mock.calls.push({sql,params,db});return mock.rows.shift()??[]};
 const pool=namespace=>({namespace});
 const tenantDB=async(id,namespace)=>({namespace});
 const check=(condition,message='Forbidden',status=403)=>{if(!condition)throw Object.assign(Error(message),{status})};
 const assertTenantMarker=(id,ns,m)=>{if(m?.tenant!==id||m?.namespace!==ns||Number(m?.schemaVersion)!==23)throw Error('Tenant unavailable')};
 `)
 .replace("import {effective,effectiveSubmodules} from './modules'", 'import {effective,effectiveSubmodules} from '+JSON.stringify(realModulesURL));
const {tenantActor,readTenantSessionSQL,readTenantMemberSQL,csrf}=await asModule(impl);
const {rewrite}=await asModule(read('lib/sql/rewrite.ts').replace("import catalog from './catalog.json';","const catalog="+read('lib/sql/catalog.json')+';'));
const auth=(x={})=>({session_actor:'user-a',session_version:5,needs_touch:false,id:'co-a',namespace:'tenant_a',name:'A',code:'A',status:'ACTIVE',plan:'starter',subscription:'ACTIVE',epoch:2,terms:JSON.stringify({modulesJson:'["mreq","po","grn","suppliers","pr"]'}),module_overrides:'[]',disabled_policies:'[]',...x});
const member=(x={})=>({marker_tenant:'co-a',marker_namespace:'tenant_a',marker_version:23,id:'user-a',membership_user:'user-a',role:'ADMIN',isCompanyAdmin:1,mustChangePassword:0,status:'ACTIVE',name:'A User',email:'a@example.test',permissions:'{}',...x});
const request=(method='GET',path='/api/po',token=raw,csrfToken=csrf(digest))=>({method,nextUrl:{pathname:path},headers:new Headers({host:'localhost',origin:'http://localhost','x-forwarded-proto':'http','content-length':'0','x-erp-csrf':csrfToken}),cookies:{get:()=>token?{value:token}:undefined}});
const reset=(...rows)=>{mock.calls=[];mock.rows=rows};
test('read authorizes in two queries with fresh data, correct tenant schema and no credential fields in context',async()=>{
 reset([auth()],[member()]);
 const c=await tenantActor(request());
 assert.equal(mock.calls.length,2);
 assert.deepEqual(mock.calls[0].params,[digest]);
 assert.deepEqual(mock.calls[1].params,['user-a','co-a',5]);
 assert.deepEqual(mock.calls[1].db,{namespace:'tenant_a'});
 assert.equal(c.user.companyId,'co-a');assert.equal(c.company.id,'co-a');assert.equal(c.user.role,'ADMIN');assert.equal(c.digest,digest);
 assert.ok(c.modules.includes('po'));assert.ok(!('session_actor' in c.company));
});
test('first query contains live session, company, subscription, epoch and module checks',()=>{
 const {text,values}=rewrite(readTenantSessionSQL,[digest],'platform');
 for(const name of ['sessions','companies','registry','subscriptions','company_modules','policies'])assert.ok(text.includes('"platform"."'+name+'"'),name);
 assert.match(text,/ss|"ss"/);assert.match(text,/audience.*='tenant'/);assert.match(text,/interval '30 minutes'/);
 assert.match(text,/provisioning.*='READY'/);assert.match(text,/status.*'ACTIVE'/);assert.match(text,/disabled\.%/);
 assert.match(text,/"epoch"\s*=.*"epoch"/);assert.deepEqual(values,[digest]);
});
test('second query preserves marker, active user, membership role, version, and company constraints',()=>{
 const {text,values}=rewrite(readTenantMemberSQL,['user-a','co-a',5],'erp_tenant_tenant_a');
 for(const name of ['tenant_marker','users','company_memberships'])assert.ok(text.includes('"erp_tenant_tenant_a"."'+name+'"'));
 assert.match(text,/"sessionVersion"=\$3/);assert.match(text,/"companyId"=\$2/);
 assert.match(text,/"role"=.*"role"/);assert.match(text,/status.*'ACTIVE'/);
 assert.deepEqual(values,['user-a','co-a',5]);
});
test('revoked/expired session fails before any tenant query',async()=>{reset([]);await assert.rejects(tenantActor(request()),{status:401});assert.equal(mock.calls.length,1)});
test('missing or malformed cookie fails before SQL',async()=>{reset();await assert.rejects(tenantActor(request('GET','/api/po','wrong')),{status:401});assert.equal(mock.calls.length,0)});
test('suspended company, invalid epoch, missing active subscription fails closed',async()=>{reset([auth({id:null,namespace:null})]);await assert.rejects(tenantActor(request()),{status:403});assert.equal(mock.calls.length,1)});
test('touch occurs only when due and remains conditional',async()=>{reset([auth({needs_touch:true})],[],[member()]);await tenantActor(request());assert.equal(mock.calls.length,3);assert.match(mock.calls[1].sql,/where digest=\? and touched<utc_timestamp\(\)-interval 1 minute/)});
test('tenant marker wrong company, namespace, schema version or missing rejects',async()=>{
 for(const m of [member({marker_tenant:'co-b'}),member({marker_namespace:'tenant_b'}),member({marker_version:22}),null]){
  reset([auth()],m?[m]:[]);await assert.rejects(tenantActor(request()),/Tenant unavailable/);
 }
});
test('missing, inactive/version mismatch or wrong membership rejects',async()=>{
 for(const m of [member({id:null,membership_user:null}),member({membership_user:null}),member({membership_user:'user-b'})]){
  reset([auth()],[m]);await assert.rejects(tenantActor(request()),{status:401});
 }
});
test('non-company admin rejected, forced password change gate retained',async()=>{
 reset([auth()],[member({isCompanyAdmin:0})]);await assert.rejects(tenantActor(request()),{status:401});
 reset([auth()],[member({mustChangePassword:1})]);await assert.rejects(tenantActor(request()),{status:428});
 reset([auth()],[member({mustChangePassword:1})]);assert.equal((await tenantActor(request('GET','/api/auth/me'))).user.id,'user-a');
});
test('repeat request sees module disable and changed permissions immediately, no stale auth cache',async()=>{
 reset([auth()],[member({role:'STAFF',isCompanyAdmin:0,permissions:'{"mreq":{"view":true}}'})]);
 const a=await tenantActor(request());
 reset([auth({disabled_policies:'["disabled.mreq"]'})],[member({role:'STAFF',isCompanyAdmin:0,permissions:'{"mreq":{"view":false}}'})]);
 const b=await tenantActor(request());
 assert.ok(a.modules.includes('mreq'));assert.ok(!b.modules.includes('mreq'));
 assert.equal(b.user.permissions.mreq.view,false);assert.equal(mock.calls.length,2);
});
test('cross-company subsequent request derives fresh schema from company registry',async()=>{
 reset([auth({id:'co-b',namespace:'tenant_b',session_actor:'user-b'})],[member({marker_tenant:'co-b',marker_namespace:'tenant_b',id:'user-b',membership_user:'user-b'})]);
 const c=await tenantActor(request());assert.equal(c.user.companyId,'co-b');assert.deepEqual(mock.calls[1].db,{namespace:'tenant_b'});
});
test('writes still validate CSRF before the company lock',async()=>{
 reset([{actor:'user-a',needs_touch:false}]);await assert.rejects(tenantActor(request('POST','/api/po',raw,'invalid'),{}),{status:403});
 assert.equal(mock.calls.length,1);assert.ok(!mock.calls[0].sql.includes('left join'));
});
test('transaction-bound write keeps existing registry row lock and live checks',async()=>{
 const conn={tag:'conn'};
 reset([{actor:'user-a',companyId:'co-a',version:5,epoch:2,digest,needs_touch:false}],[],[auth()],[member()],[],[]);
 const c=await tenantActor(request('POST'),conn);
 assert.equal(c.user.id,'user-a');assert.match(mock.calls[1].sql,/for update/);assert.equal(mock.calls[1].db,conn);
 assert.ok(mock.calls.some(x=>x.sql.includes('company_modules')&&x.db===conn));assert.ok(mock.calls.some(x=>x.sql.includes('policies')&&x.db===conn));
});

test('a module can be disabled despite its own pages, but not while another module needs it',async()=>{
 const {effective,effectiveSubmodules,lostModules,dependencies}=await import(realModulesURL);
 const all=Object.keys(dependencies),now=effective(all,{},[]),current=[...now,...effectiveSubmodules({},[],now)];
 const without=k=>lostModules(current,effective(all,{[k]:false},[]),k);
 assert.deepEqual(without('dmr'),[]);
 assert.deepEqual(without('mis'),['mrtn']);
 assert.ok(without('po').includes('grn'));
});
