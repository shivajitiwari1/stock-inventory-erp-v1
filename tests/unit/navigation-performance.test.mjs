// Run on Node 24+: node --test tests/unit/navigation-performance.test.mjs
// Isolated source + mock-query regression checks. No production DB or user data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { createHash } from 'node:crypto';

const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const asModule = (source) => import('data:text/javascript;base64,' +
  Buffer.from(stripTypeScriptTypes(source)).toString('base64'));

const mock = { calls: [], rows: [], run: null };
globalThis[Symbol.for('erp.navigation.performance.test')] = mock;
const sessionSource = read('lib/session.ts')
  .replace("import {NextRequest,NextResponse} from 'next/server'", 'const NextResponse={}')
  .replace("import {config,query,tenantDB,pool,check,assertTenantMarker,type Context} from './controlDb'", `
    const mock=globalThis[Symbol.for('erp.navigation.performance.test')];
    const config=()=>({key:'test-only-secret-not-a-real-key'});
    const query=(sql,params,conn)=>{mock.calls.push({sql,params,conn}); return mock.run?mock.run(sql,params,conn):Promise.resolve(mock.rows.shift()??[])};
    const tenantDB=()=>{throw Error('Unexpected tenant database call')};const pool=tenantDB;const assertTenantMarker=tenantDB;
    const check=(condition,message='Forbidden',status=403)=>{if(!condition)throw Object.assign(Error(message),{status})};
  `)
  .replace("import {effective,effectiveSubmodules} from './modules'", 'const effective=(included,overrides,blocked)=>included.filter(x=>overrides[x]!==false&&!blocked.includes(x));const effectiveSubmodules=()=>[]');
const { session, entitlements } = await asModule(sessionSource);
const raw = 'a'.repeat(64);
const digest = createHash('sha256').update(raw).digest('hex');
const request = (method='GET', cookie=raw) => ({
  method, headers: new Headers({ host:'localhost', origin:'http://localhost', 'x-forwarded-proto':'http', 'content-length':'0' }),
  cookies: { get: () => cookie ? {value:cookie} : undefined }
});
function reset(rows=[],run=null) { mock.calls=[];mock.rows=rows;mock.run=run; }

test('active session touched recently skips no-op update; identity and audience still queried', async()=>{
  reset([[{needs_touch:false,actor:'a'}]]);
  const result=await session(request(),'tenant');
  assert.equal(result.actor,'a'); assert.equal(mock.calls.length,1);
  assert.deepEqual(mock.calls[0].params,[digest,'tenant']);
  assert.match(mock.calls[0].sql,/expires>utc_timestamp\(\)/);
  assert.match(mock.calls[0].sql,/touched>utc_timestamp\(\)-interval 30 minute/);
});
test('session due for refresh still uses conditional timestamp UPDATE',async()=>{
  reset([[{needs_touch:true,actor:'a'}],[]]);
  await session(request(),'platform');
  assert.equal(mock.calls.length,2);
  assert.match(mock.calls[1].sql,/where digest=\? and touched<utc_timestamp\(\)-interval 1 minute/);
  assert.deepEqual(mock.calls[0].params,[digest,'platform']);
});
test('missing refresh flag falls back conservatively to original conditional update',async()=>{
  reset([[{actor:'a'}],[]]);
  await session(request(),'tenant');
  assert.equal(mock.calls.length,2);
});
test('expired/revoked session rejected, without timestamp write',async()=>{
  reset([[]]);
  await assert.rejects(session(request(),'tenant'),{status:401});
  assert.equal(mock.calls.length,1);
});
test('missing session cookie denied without DB round trip',async()=>{
  reset();
  await assert.rejects(session(request('GET',''),'tenant'),{status:401});
  assert.equal(mock.calls.length,0);
});
test('invalid CSRF rejected before touching session',async()=>{
  reset([[{needs_touch:true}]]);
  await assert.rejects(session(request('POST'),'tenant'),{status:403});
  assert.equal(mock.calls.length,1);
});
test('independent entitlement reads start together for page/read requests',async()=>{
  const resolvers=[];
  reset([],()=>new Promise(resolve=>resolvers.push(resolve)));
  const pending=entitlements('company-a',{modulesJson:'["stock","dmr","reports"]'});
  assert.equal(mock.calls.length,2);
  assert.deepEqual(mock.calls[0].params,['company-a']);
  resolvers[0]([{moduleKey:'dmr',enabled:0}]);resolvers[1]([{name:'disabled.reports'}]);
  const result=await pending;
  assert.deepEqual(result.overrides,{dmr:false});assert.deepEqual(result.blocked,['reports']);
  assert.deepEqual(result.modules,['stock']);
});
test('transaction-bound entitlement reads retain sequential order and same connection',async()=>{
  const resolvers=[];const connection={};
  reset([],()=>new Promise(resolve=>resolvers.push(resolve)));
  const pending=entitlements('company-b',{modulesJson:'["stock"]'},connection);
  assert.equal(mock.calls.length,1);assert.equal(mock.calls[0].conn,connection);
  resolvers[0]([]);await Promise.resolve();
  assert.equal(mock.calls.length,2);assert.equal(mock.calls[1].conn,connection);
  resolvers[1]([]);assert.deepEqual((await pending).modules,['stock']);
});
test('session refresh expression translates through actual PostgreSQL SQL rewriter',async()=>{
  const catalog=read('lib/sql/catalog.json');
  const {rewrite}=await asModule(read('lib/sql/rewrite.ts').replace("import catalog from './catalog.json';",'const catalog='+catalog+';'));
  const sql=sessionSource.match(/query\('(select \*,verified[^']+)'/)[1];
  const translated=rewrite(sql,[digest,'tenant'],'platform');
  assert.match(translated.text,/needs_touch/i);
  assert.match(translated.text,/platform.*sessions/i);
  assert.deepEqual(translated.values,[digest,'tenant']);
});
test('platform internal route links no longer trigger native document reloads',()=>{
  const source=read('components/PlatformPanel.tsx')+read('components/PlatformShell.tsx');
  assert.match(source,/<NavigationLink key=\{k\} href=\{base\+k\}/);
  assert.match(source,/router\.push\('\?'\+p\.toString\(\)\)/);
  assert.doesNotMatch(source,/<a\s[^\n]*href=\{base\+k\}/);
  assert.match(source,/signal:controller\.signal/);
  assert.match(source,/return \(\)=>controller\.abort\(\)/);
  assert.match(source,/location\.replace\(base\+'login'\)/);
});
test('sidebar navigation stays permission-filtered and uses real Link pending state',()=>{
  const sidebar=read('components/Sidebar.tsx'); const link=read('components/NavigationLink.tsx');
  assert.match(sidebar,/filter\(\(it\) => canSee\(it\) && itemMatches\(it\)\)/);
  assert.match(sidebar,/<NavigationLink[^\n]*href=\{item\.href\}/);
  assert.doesNotMatch(sidebar,/nav\.addEventListener\('scroll', lock\)/);
  assert.match(link,/useLinkStatus\(\)/);
  assert.match(link,/prefetch = false/);
});
