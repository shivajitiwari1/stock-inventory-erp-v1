import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const url = process.env.WAREHOUSE_QA_SOURCE || new URL('../../app/warehouses/page.tsx', import.meta.url);
const source = readFileSync(url, 'utf8');
const formSource = readFileSync(new URL('../../lib/warehouseForm.ts', import.meta.url), 'utf8');
const compile = text => ts.transpileModule(text, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
} }).outputText;
const formModule = {exports:{}};
new Function('require','exports','module',compile(formSource))(require,formModule.exports,formModule);
const active = {id:'qa-1',name:'QA warehouse',code:'QA-WH1',projectId:'p1',projectName:'Main Project',warehouseType:'TRANSIT',location:'QA Site',manager:'QA Manager',capacity:60,capacityUnit:'UNITS',capacityMode:'QUANTITY',warningThreshold:80,enforcement:'WARN',binTracking:1,currentUsage:0,computedUsage:0,remainingCapacity:60,utilizationPercent:0,status:'ACTIVE'};
const archived = {...active,id:'qa-2',name:'Archived test',code:'QA-WH2',status:'ARCHIVED'};
const projects = [{id:'p1',name:'Main Project'}];

function renderPage({showArchived=false,modal=false,editable=active,archivePermission=true}={}) {
  // Render the actual page and its actual modal. Only state initialization and network effects
  // are isolated; no production request or credential is needed.
  const states = [[active,archived],false,modal,editable,'',showArchived,null,false,null,null,'','asc',projects,'','',''];
  let idx=0;
  const reactMock={...React,useEffect:()=>{},useState:init=>{
    const value = idx<states.length ? states[idx++] : (typeof init==='function'?init():init);
    return [value,()=>{}];
  }};
  const mod={exports:{}};
  const dependency=key=>{
    if(key==='react')return reactMock;
    if(key==='@/components/PageLoader')return ()=>null;
    if(key==='@/components/AuthContext')return {useAuth:()=>({canDo:()=>archivePermission})};
    if(key==='@/lib/warehouseForm')return formModule.exports;
    return require(key);
  };
  new Function('require','exports','module',compile(source))(dependency,mod.exports,mod);
  return renderToStaticMarkup(React.createElement(mod.exports.default));
}

test('archived visibility is a keyboard-operable native button switch reflecting state',()=>{
  for(const visible of [false,true]){
    const html=renderPage({showArchived:visible});
    assert.match(html,new RegExp('<button[^>]*type="button"[^>]*role="switch"[^>]*aria-checked="'+visible+'"[^>]*>[\\s\\S]*?Show Archived</button>'));
    assert.equal(html.includes('Archived test'),visible);
  }
});
test('search, project, type and status controls have explicit accessible names',()=>{
  const html=renderPage();
  for(const label of ['Search warehouses','Filter by project','Filter by warehouse type','Filter by status']) assert.ok(html.includes('aria-label="'+label+'"'),label);
});
test('actions header and each active/archived row use a pinned opaque end column and named controls',()=>{
  const html=renderPage({showArchived:true});
  assert.match(html,/<th[^>]*class="[^"]*sticky right-0[^"]*bg-gray-50[^"]*"[^>]*>Actions<\/th>/);
  const cells=[...html.matchAll(/<td[^>]*class="[^"]*sticky right-0[^"]*bg-white[^"]*"[^>]*>[\s\S]*?<\/td>/g)];
  assert.equal(cells.length,2);
  assert.match(cells[0][0],/aria-label="Edit warehouse"/);
  assert.match(cells[0][0],/aria-label="Archive warehouse"/);
  assert.match(cells[1][0],/aria-label="Restore warehouse"/);
  assert.doesNotMatch(renderPage({showArchived:true,archivePermission:false}),/aria-label="(?:Archive|Restore) warehouse"/);
});
test('edit modal has persistent visible native labels for each populated field and preserves required/code/capacity values',()=>{
  const html=renderPage({modal:true});
  const form=html.match(/<form[\s\S]*?<\/form>/)?.[0];
  assert.ok(form);
  const labels=[...form.matchAll(/<label\b[^>]*>[\s\S]*?<\/label>/g)].map(x=>x[0]);
  for(const label of ['Warehouse name *','Warehouse code *','Project *','Warehouse type','Location *','Manager name','Maximum capacity','Capacity unit','Capacity mode','Warning threshold (%)','Capacity enforcement','Enable bin tracking','Address','Status']){
    const l=labels.find(x=>x.includes('>'+label+'</span>')||(label==='Enable bin tracking'&&x.includes(label)));
    assert.ok(l,'missing label '+label);
    assert.match(l,/<(?:input|select|textarea)\b/);
  }
  assert.match(form,/<input[^>]*placeholder="Maximum Capacity"[^>]*value="60"/);
  assert.match(form,/<input[^>]*placeholder="Warning threshold %"[^>]*value="80"/);
  assert.match(form,/<input[^>]*placeholder="Warehouse Code \*"[^>]*required=""[^>]*value="QA-WH1"/);
  assert.match(html,/aria-label="Close warehouse form"/);
});
test('new form keeps auto-generated code optional and required project/location validation',()=>{
  const html=renderPage({modal:true,editable:null});
  const form=html.match(/<form[\s\S]*?<\/form>/)?.[0];assert.ok(form);
  const code=form.match(/<input[^>]*placeholder="Warehouse Code \(auto on create\)"[^>]*>/)?.[0];assert.ok(code);
  assert.doesNotMatch(code,/\brequired=/);
  assert.match(form,/<select[^>]*required=""/);
  assert.match(form,/<input[^>]*placeholder="Location \*"[^>]*required=""/);
});
