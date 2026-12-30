// Node 24+: node --test tests/unit/runtime-performance.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const read = path => readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const asModule = source => import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'transform'})).toString('base64'));
const mock = {calls:[],run:null,namespace:'tenant_a',settings:[],admissions:[]};
globalThis[Symbol.for('erp.runtime.performance.test')] = mock;
const limiter = await asModule(read('lib/rateLimit.ts').replace("import { query } from './controlDb';",`
  const mock=globalThis[Symbol.for('erp.runtime.performance.test')];
  const query=(sql,params)=>{mock.calls.push({sql,params});return mock.run(sql,params)};
`));
const {rewrite}=await asModule(read('lib/sql/rewrite.ts').replace("import catalog from './catalog.json';","const catalog="+read('lib/sql/catalog.json')+';'));
const sample = [{key:'cost:global',limit:600},{key:'cost:company:a',limit:360},{key:'cost:user:a',limit:240},{key:'cost:ip:127.0.0.1',limit:300}];
const bucket = (c) => c.key+':'+c.limit+':60000';
const row = (key,count) => ({bucket:key,count,resetAt:new Date(Date.now()+60000).toISOString().slice(0,19).replace('T',' ')});
test('four distributed counters use one parameterized upsert in deterministic lock order', async()=>{
  mock.calls=[];
  mock.run=(sql,params)=>params.filter((_,i)=>i%2===0).reverse().map(k=>row(k,k.includes('cost:user:')?241:1));
  const results=await limiter.rateLimitMany(sample,60000);
  assert.equal(mock.calls.length,1);
  assert.deepEqual(results.map(r=>r.ok),[true,true,false,true]);
  assert.ok(results[2].retryAfterSeconds>0);
  const call=mock.calls[0];
  assert.deepEqual(call.params.filter((_,i)=>i%2===0),sample.map(bucket).sort());
  const translated=rewrite(call.sql,call.params,'platform');
  assert.match(translated.text, /INSERT INTO "platform"\."rate_limits"/i);
  assert.match(translated.text, /RETURNING "bucket", (?:count|"count"), "resetAt"/i);
  assert.equal(translated.values.length,8);
  assert.match(translated.text,/ON CONFLICT/i);
  assert.match(translated.text,/\$8/);
});
test('missing counter result denies its scope; empty input runs no SQL', async()=>{
  mock.calls=[];mock.run=()=>[];
  assert.deepEqual(await limiter.rateLimitMany([],60000),[]);
  assert.equal(mock.calls.length,0);
  assert.deepEqual((await limiter.rateLimitMany(sample,60000)).map(r=>r.ok),[false,false,false,false]);
});
test('batch error falls back to original individual shared counters', async()=>{
  mock.calls=[];mock.run=(sql,params)=>{if(params.length>2)throw Error('simulated batch error');return [row(params[0],1)];};
  assert.deepEqual((await limiter.rateLimitMany(sample,60000)).map(r=>r.ok),[true,true,true,true]);
  assert.equal(mock.calls.length,5);
});
test('duplicate bucket input uses existing individual calls, not duplicate SQL conflict', async()=>{
  mock.calls=[];mock.run=(sql,params)=>[row(params[0],1)];
  await limiter.rateLimitMany([sample[0],sample[0]],60000);
  assert.equal(mock.calls.length,2);
});
const cost=await asModule(read('lib/costProtection.ts')
  .replace("import os from 'os';","import os from 'node:os';")
  .replace("import { d1Query } from './d1';",`const mock=globalThis[Symbol.for('erp.runtime.performance.test')];const d1Query=async()=>{mock.settings.push(mock.namespace);return [{settingKey:'cost.userPerMinute',settingValue:mock.namespace==='tenant_a'?'120':'250'}]};`)
  .replace("import { rateLimitMany } from './rateLimit';",`const rateLimitMany=async(checks,window)=>{mock.admissions.push({checks,window});return checks.map((_,i)=>({ok:i!==2,retryAfterSeconds:10}))};`)
  .replace("import { context } from './controlDb';","const context=()=>({namespace:mock.namespace});"));
test('cost settings are isolated by namespace and invalidation clears cached settings',async()=>{
  cost.invalidateCostSettingsCache();mock.settings=[];
  mock.namespace='tenant_a';assert.equal((await cost.getCostSettings()).userPerMinute,120);
  mock.namespace='tenant_b';assert.equal((await cost.getCostSettings()).userPerMinute,250);
  mock.namespace='tenant_a';assert.equal((await cost.getCostSettings()).userPerMinute,120);
  assert.deepEqual(mock.settings,['tenant_a','tenant_b']);
  cost.invalidateCostSettingsCache();await cost.getCostSettings();
  assert.deepEqual(mock.settings,['tenant_a','tenant_b','tenant_a']);
});
test('admission retains global, company, user, IP order and reports refusal',async()=>{
  mock.namespace='tenant_a';mock.admissions=[];
  const result=await cost.admitApiRequest({userId:'u',companyId:'a',clientIp:'ip'});
  assert.equal(result.allowed,false);assert.equal(result.scope,'user');
  assert.equal(mock.admissions.length,1);
  assert.deepEqual(mock.admissions[0].checks.map(c=>c.scope),['global','company','user','ip']);
});
const {fetchLookup}=await asModule(read('lib/clientLookup.ts'));
test('lookups parse array and paginated responses and use uncached cancellable requests',async()=>{
  const original=globalThis.fetch;
  const controller=new AbortController();
  try {
    globalThis.fetch=async(url,options)=>{assert.equal(options.cache,'no-store');assert.equal(options.signal,controller.signal);return {ok:true,json:async()=>url==='array'?[{id:'a'}]:{rows:[{id:'b'}]}}};
    assert.deepEqual(await fetchLookup('array',controller.signal),[{id:'a'}]);
    assert.deepEqual(await fetchLookup('rows',controller.signal),[{id:'b'}]);
    globalThis.fetch=async()=>({ok:false});
    await assert.rejects(fetchLookup('failure',controller.signal),/Unable/);
    globalThis.fetch=async()=>({ok:true,json:async()=>({error:'wrong'})});
    await assert.rejects(fetchLookup('bad',controller.signal),/Invalid/);
  } finally {globalThis.fetch=original;}
});
for(const page of ['po','grn','mreq','pr']){
  test(page+' initial list has no artificial delay or create lookups',()=>{
    const src=read('app/'+page+'/page.tsx');
    if (page === 'po') assert.match(src,/setTimeout\(fetchRows, search.trim\(\) \? 250 : 0\)/);
    else assert.match(src,/if \(!search.trim\(\)\) \{ void fetchRows\(\); return; \}/);
    assert.match(src,/if \(!showCreate\) return;/);
    assert.match(src,/controller.abort\(\)/);
    if (page === 'po') {
      assert.ok(src.includes("disabled={saving || lookupState !== 'ready' || !form.projectId || !form.warehouseId || !form.supplierId || !lines.some((l) => l.productId && Number(l.orderedQty) > 0 && l.rate !== '' && Number(l.rate) >= 0)}"));
    } else {
    assert.match(src,/disabled=\{saving \|\| lookupState !== 'ready'(?: \|\| !form.projectId \|\| !form.warehouseId)?\}/);
    }
    assert.match(src,/setLookupState\('error'\)/);
    assert.doesNotMatch(src,/fetch\('\/api\/(products|suppliers|warehouses)'\)/);
  });
}
for(const page of ['po','grn','mreq','pr','rfqs','quotations']){
  test(page+' list fetch runs count and rows in parallel, retains tenant guard',()=>{
    const src=read('app/api/'+page+'/route.ts');
    assert.match(src,/const \[\[\{ total \}\], rows\] = await Promise.all\(/);
    assert.match(src,/companyId = \?/);
    assert.match(src,/GET=tenantHandler\(runGET\)/);
    assert.match(src,/return NextResponse.json\(\{ rows, total, page, pageSize \}\)/);
  });
}
test('Vercel compute region matches existing Frankfurt datastore without changing jobs',()=>{
  const conf=JSON.parse(read('vercel.json'));
  assert.deepEqual(conf.regions,['fra1']);
  assert.equal(conf.crons.length,2);
});

test('authenticated response timing exposes only duration labels without changing authorization',()=>{
  const src=read('lib/tenantHandler.ts');
  assert.match(src,/await tenantActor\(r,conn\)/);
  assert.match(src,/await authorize\(r,c\)/);
  assert.match(src,/response.headers.append\('Server-Timing'/);
  assert.match(src,/auth;dur=\$\{authMs.toFixed\(1\)\}, admission;dur=\$\{admissionMs.toFixed\(1\)\}, handler;dur=\$\{handlerMs.toFixed\(1\)\}, total;dur=/);
  assert.match(src, /\['GET','HEAD'\].includes\(r.method\)\?run\(\):transaction\(run\)/);
});
