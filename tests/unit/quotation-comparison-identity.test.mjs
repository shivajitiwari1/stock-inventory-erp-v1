import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import React from 'react';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = readFileSync(process.env.COMPARISON_QA_SOURCE || new URL('../../app/quotation-comparison/page.tsx', import.meta.url), 'utf8');
const compile = s => ts.transpileModule(s, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
const dateModule={exports:{}};
new Function('require','exports','module',compile(readFileSync(new URL('../../lib/dayFirstDate.ts',import.meta.url),'utf8')))(require,dateModule.exports,dateModule);
const longTitle='QA synthetic long RFQ title covering a complete material procurement description without clipping';
const rfqs=[{id:'r1',docNo:'RFQ-00002',title:longTitle,status:'SUBMITTED'},{id:'r2',docNo:'RFQ-00001',title:null,status:'SUBMITTED'}];
function render({selected='r1',data}={}) {
  const comparison=data??{rfq:{docNo:'RFQ-00002',title:longTitle,projectId:'p1'},items:[{id:'i1',productName:'Synthetic material',unit:'PCS',quantity:'2'}],quotations:[
    {id:'q1',docNo:'SQ-00002',supplierName:'Same supplier',status:'SUBMITTED',totalAmount:'236',quotationDate:null,validUntil:null},
    {id:'q2',docNo:'SQ-00003',supplierName:'Same supplier',status:'DRAFT',totalAmount:'238.36',quotationDate:'2026-12-31',validUntil:'2027-01-02'},
    {id:'q3',docNo:'SQ-00004',supplierName:null,status:'REJECTED',totalAmount:'240',quotationDate:null,validUntil:null}
  ],quotationItems:[
    {id:'qi1',quotationId:'q1',rfqItemId:'i1',rate:'100',amount:'200',taxPercent:'18'},
    {id:'qi2',quotationId:'q2',rfqItemId:'i1',rate:'101',amount:'202',taxPercent:'18'}
  ]};
  const states=[rfqs,selected,selected?comparison:null,'',false,'',null,'',[],[],'',false,'','',false];
  let index=0;
  const mockReact={...React,useEffect:()=>{},useState:initial=>[states[index++]??initial,()=>{}]};
  const deps=key=>{
    if(key==='react') return mockReact;
    if(key==='@/components/PageLoader') return {__esModule:true,default:()=>null,PageLoadError:()=>null};
    if(key==='next/link') return {__esModule:true,default:()=>null};
    if(key==='@/lib/clientLookup') return {fetchLookup:()=>[]};
    if(key==='@/lib/dayFirstDate') return dateModule.exports;
    if(key==='@/lib/quotationPoDraft') return {eligiblePoWarehouses:()=>[],quotationPoPayload:()=>null};
    return require(key);
  };
  const mod={exports:{}};
  new Function('require','exports','module',compile(source))(deps,mod.exports,mod);
  return mod.exports.default();
}
function textOf(node) {
  if(Array.isArray(node)) return node.map(textOf).join('');
  if(React.isValidElement(node)) return textOf(node.props.children);
  return typeof node==='string'||typeof node==='number'?String(node):'';
}
function collect(node,predicate) {
  if(Array.isArray(node)) return node.flatMap(n=>collect(n,predicate));
  if(!React.isValidElement(node)) return [];
  return [...(predicate(node)?[node]:[]),...collect(node.props.children,predicate)];
}
test('same supplier offers retain unique quotation identity and status in visible column headings',()=>{
  const tables=collect(render(),n=>n.type==='table');
  const headers=collect(tables[0],n=>n.type==='th');
  const values=headers.slice(2).map(textOf);
  assert.match(values[0],/SQ-00002/);
  assert.match(values[0],/Same supplier/);
  assert.match(values[0],/SUBMITTED/);
  assert.match(values[1],/SQ-00003/);
  assert.match(values[1],/Same supplier/);
  assert.match(values[1],/DRAFT/);
  assert.match(values[2],/SQ-00004/);
  assert.match(values[2],/REJECTED/);
  assert.equal(new Set(values).size,3);
  assert.ok(headers.slice(2).every(n=>n.props.scope==='col'));
  const row=collect(tables[0],n=>n.type==='tbody')[0];
  const cells=collect(row,n=>n.type==='td');
  assert.equal(textOf(cells[2]),'₹100best');
  assert.equal(textOf(cells[3]),'₹101');
  assert.equal(textOf(cells[4]),'No quote');
});
test('RFQ selector has persistent caption and selected full long identity wraps outside native control',()=>{
  const tree=render();
  const label=collect(tree,n=>n.type==='label'&&textOf(n)==='RFQ')[0];
  assert.ok(label,'persistent RFQ label');
  const select=collect(tree,n=>n.type==='select'&&n.props.id===label.props.htmlFor)[0];
  assert.ok(select,'label associated with actual select');
  assert.doesNotMatch(select.props.className,/max-w-md/);
  const details=collect(tree,n=>n.props.id&&n.props.id===select.props['aria-describedby'])[0];
  assert.ok(details,'selected RFQ details associated with control');
  assert.match(textOf(details),/RFQ-00002/);
  assert.ok(textOf(details).includes(longTitle));
  assert.match(textOf(details),/SUBMITTED/);
  assert.match(details.props.className,/break-words/);
});
test('RFQ selection summary clears and changes together with selection, including missing title',()=>{
  const blank=render({selected:''});
  const blankSelect=collect(blank,n=>n.type==='select')[0];
  assert.equal(blankSelect.props['aria-describedby'],undefined);
  const other=render({selected:'r2'});
  const select=collect(other,n=>n.type==='select')[0];
  const details=collect(other,n=>n.props.id&&n.props.id===select.props['aria-describedby'])[0];
  assert.ok(details);
  assert.match(textOf(details),/RFQ-00001/);
  assert.match(textOf(details),/SUBMITTED/);
  assert.doesNotMatch(textOf(details),/undefined|null|QA synthetic long/);
});
