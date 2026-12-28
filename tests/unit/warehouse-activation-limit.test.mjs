// Isolated regression: actual tenantHandler with in-memory tenant state only.
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFileSync} from 'node:fs';

const source = readFileSync(new URL('../../lib/tenantHandler.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;

function setup(rows, {limit=2, canEdit=true}={}) {
  const companyId='qa-company', db={name:'isolated-fixture'};
  const calls=[]; let invoked=0, locked=false;
  const context={user:{id:'qa-user'},company:{id:companyId},terms:{warehouseLimit:limit},modules:['warehouses'],db};
  const check=(condition,message='Forbidden',status=403)=>{if(!condition)throw Object.assign(Error(message),{status});};
  const deps={
    './controlDb':{
      scope:{run:async(c,fn)=>{assert.equal(c,context);return fn();}},check,
      transaction:async fn=>{locked=true;try{return await fn({lock:'registry'});}finally{locked=false;}},
      query:async (sql,args,scope)=>{
        assert.equal(scope,db); assert.ok(locked, 'quota read must run inside registry transaction');
        calls.push({sql,args});
        if(/select status from warehouses/i.test(sql)) {
          assert.equal(args[1],companyId);
          return rows.filter(r=>r.id===args[0]&&r.companyId===args[1]).map(r=>({status:r.status}));
        }
        if(/select count\(\*\) n from warehouses/i.test(sql)) {
          assert.equal(args[0],companyId);
          return [{n:rows.filter(r=>r.companyId===companyId&&r.status.toUpperCase()==='ACTIVE').length}];
        }
        if(/select count\(\*\) n from \?\?/i.test(sql)){
          assert.deepEqual(args,['warehouses']);
          return [{n:rows.filter(r=>r.companyId===companyId&&r.status.toUpperCase()==='ACTIVE').length}];
        }
        throw Error('Unexpected SQL '+sql);
      },
      failure:e=>Response.json({error:e.message},{status:e.status??500})
    },
    './session':{tenantActor:async(r,conn)=>{assert.ok(conn?.lock);return context;}},
    './routePermissions':{API_AUTH_ONLY:[],API_ROUTE_RULES:[],matchRule:()=>({moduleKey:'warehouses',page:'warehouses'}),actionForMethod:()=> 'edit'},
    './rbac':{can:()=>canEdit},
    './costProtection':{admitApiRequest:async()=>({allowed:true}),recordApiRequest:()=>{}}
  };
  const mod={exports:{}};
  new Function('require','exports','module',compiled)(key=>{assert.ok(key in deps,key);return deps[key]},mod.exports,mod);
  const handler=mod.exports.tenantHandler(async r=>{
    assert.ok(locked); invoked++;
    const body=await r.json();
    if(r.method==='POST')return Response.json({created:true},{status:201});
    const id=decodeURIComponent(r.nextUrl.pathname.replace(/\/$/,'').split('/').pop());
    const row=rows.find(r=>r.id===id&&r.companyId===companyId);
    if(!row)return Response.json({error:'Warehouse not found'},{status:404});
    if(body.status)row.status=body.status;
    return Response.json(row);
  });
  const run=async(body,path='/api/warehouses/wh3',method='PUT',contentType='application/json')=>{
    const r=new Request('https://qa.invalid'+path,{method,headers:{'content-type':contentType},body:JSON.stringify(body)});
    Object.defineProperty(r,'nextUrl',{value:new URL(r.url)});
    return handler(r,{});
  };
  return {run,rows,calls,invoked:()=>invoked};
}
const warehouse=(id,status,companyId='qa-company')=>({id,status,companyId});
const full=()=>[warehouse('wh1','ACTIVE'),warehouse('wh2','ACTIVE'),warehouse('wh3','ARCHIVED'),warehouse('foreign','ACTIVE','other')];

test('restore at quota is rejected before warehouse mutation',async()=>{
  const f=setup(full());
  const res=await f.run({status:'ACTIVE'});
  assert.equal(res.status,409);
  assert.match(await res.text(),/Plan limit reached/);
  assert.equal(f.invoked(),0);
  assert.equal(f.rows[2].status,'ARCHIVED');
});
test('inactive warehouse activation and case variant cannot bypass quota',async()=>{
  for (const status of ['ACTIVE','active']) {
    const rows=full(); rows[2].status='INACTIVE';
    const f=setup(rows),res=await f.run({status});
    assert.equal(res.status,409);
    assert.equal(f.invoked(),0);
    assert.equal(f.rows[2].status,'INACTIVE');
  }
});
test('JSON body with non-JSON Content-Type cannot bypass restoration quota',async()=>{
  const f=setup(full());
  const res=await f.run({status:'ACTIVE'},'/api/warehouses/wh3','PUT','text/plain');
  assert.equal(res.status,409);
  assert.equal(f.rows[2].status,'ARCHIVED');
  assert.equal(f.invoked(),0);
});
test('encoded and trailing-slash warehouse IDs cannot bypass restoration quota',async()=>{
  for (const path of ['/api/warehouses/%77h3','/api/warehouses/wh3/']) {
    const f=setup(full());
    assert.equal((await f.run({status:'ACTIVE'},path)).status,409);
    assert.equal(f.rows[2].status,'ARCHIVED');
    assert.equal(f.invoked(),0);
  }
});
test('restore below quota succeeds and foreign warehouse never counts',async()=>{
  const f=setup([warehouse('wh1','ACTIVE'),warehouse('wh3','ARCHIVED'),warehouse('foreign','ACTIVE','other')]);
  assert.equal((await f.run({status:'ACTIVE'})).status,200);
  assert.equal(f.rows[1].status,'ACTIVE');
});
test('existing active edits continue at quota and after downgrade',async()=>{
  const f=setup(full(),{limit:1});
  assert.equal((await f.run({status:'ACTIVE',name:'QA edit'},'/api/warehouses/wh1')).status,200);
  assert.equal((await f.run({name:'QA edit'},'/api/warehouses/wh1')).status,200);
});
test('archived edit without activation and deactivation remain permitted',async()=>{
  const f=setup(full());
  assert.equal((await f.run({name:'QA edit'})).status,200);
  assert.equal(f.rows[2].status,'ARCHIVED');
  assert.equal((await f.run({status:'INACTIVE'},'/api/warehouses/wh1')).status,200);
});
test('foreign or unknown warehouse does not become accessible',async()=>{
  const f=setup(full());
  assert.equal((await f.run({status:'ACTIVE'},'/api/warehouses/foreign')).status,404);
  assert.equal(f.rows[3].status,'ACTIVE');
});
test('warehouse creation cap and RBAC are preserved',async()=>{
  const f=setup(full());
  assert.equal((await f.run({name:'QA test'},'/api/warehouses','POST')).status,409);
  assert.equal(f.invoked(),0);
  const denied=setup(full(),{canEdit:false});
  assert.equal((await denied.run({status:'ACTIVE'})).status,403);
  assert.equal(denied.invoked(),0);
  assert.equal(denied.calls.length,0);
});
