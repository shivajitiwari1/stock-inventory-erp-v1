import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import React from 'react';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = readFileSync(process.env.QUOTATION_QA_SOURCE || new URL('../../app/quotations/page.tsx', import.meta.url), 'utf8');
const compile = source => ts.transpileModule(source, { compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true} }).outputText;
const compiled = compile(source);
function loadTs(path) {
  const mod = {exports:{}};
  new Function('require','exports','module',compile(readFileSync(new URL('../../'+path,import.meta.url),'utf8')))(require,mod.exports,mod);
  return mod.exports;
}
const dateHelpers = loadTs('lib/dayFirstDate.ts');
function textOf(node) {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (React.isValidElement(node)) return textOf(node.props.children);
  return typeof node === 'string' || typeof node === 'number' ? String(node) : '';
}
function find(node, predicate) {
  if (Array.isArray(node)) return node.map(child => find(child,predicate)).find(Boolean);
  if (!React.isValidElement(node)) return undefined;
  if (predicate(node)) return node;
  return find(node.props.children,predicate);
}
function harness({validDates = true, respond} = {}) {
  const form = {rfqId:'rfq',supplierId:'supplier',quotationDate:'2026-12-31',validUntil:'2027-01-02',terms:'QA only',taxProfileId:'',paymentTermsId:'',projectId:'p1',departmentId:'',workLocationId:'',costCentreId:''};
  const lines = [{rfqItemId:'rfq-line',productId:'material',productName:'Synthetic material',unit:'PCS',quantity:'2',rate:'-1',taxPercent:'18'}];
  const states = [[],0,1,'',false,false,'',null,true,[],[],form,[],[],[],[],[],[],lines,false,''];
  const requests = [];
  let index=0;
  let dateChecks=0;
  const mockReact = {...React,useCallback: cb=>cb,useEffect:()=>{},useRef:value=>({current:value}),useState: initial=>{
    const i=index++;
    if(i>=states.length) states.push(typeof initial==='function'?initial():initial);
    return [states[i], value=>{states[i]=typeof value==='function'?value(states[i]):value;}];
  }};
  function DateInput(){return null;}
  const deps = key=>{
    if(key==='react') return mockReact;
    if(key==='@/components/PageLoader') return {__esModule:true,default:()=>null,PageLoadError:()=>null,useInitialPageLoading:()=>false};
    if(key==='@/components/AuthContext') return {useAuth:()=>({canDo:()=>true})};
    if(key==='@/lib/dayFirstDate') return dateHelpers;
    if(key==='@/components/ui/DateInput') return {__esModule:true,default:DateInput,reportDateInputs:()=>{dateChecks++;return validDates;}};
    return require(key);
  };
  const fetcher=async (url,options)=>{
    requests.push({url,options});
    if(options?.method==='POST') return respond?.()??{ok:false,json:async()=>({error:'Each item needs productId, positive quantity and rate'})};
    return {ok:true,json:async()=>({rows:[],total:0,items:[]})};
  };
  const mod={exports:{}};
  new Function('require','exports','module','fetch',compiled)(deps,mod.exports,mod,fetcher);
  const render=()=>{index=0;return mod.exports.default();};
  const dialog=()=>find(render(),n=>n.props.role==='dialog');
  const click=async label=>{
    const button=find(render(),n=>n.type==='button'&&n.props.children===label);
    assert.ok(button,label);
    return button.props.onClick();
  };
  return {render,dialog,click,requests,states,form,lines,DateInput,get dateChecks(){return dateChecks;}};
}
test('server rejection stays in the open dialog, announces error and retains form and negative payload',async()=>{
  const h=harness();
  await h.click('Create Draft');
  const alert=find(h.dialog(),n=>n.props.role==='alert');
  assert.equal(alert?.props.children,'Each item needs productId, positive quantity and rate');
  assert.equal(alert.props.tabIndex,-1);
  assert.equal(h.states[11],h.form);
  assert.equal(h.states[18],h.lines);
  assert.equal(h.states[19],false);
  assert.equal(JSON.parse(h.requests[0].options.body).items[0].rate,-1);
});
test('unfinished or impossible dates prevent a POST rather than submitting stale ISO state',async()=>{
  const h=harness({validDates:false});
  await h.click('Create Draft');
  assert.equal(h.dateChecks,1);
  assert.equal(h.requests.length,0);
});
test('both optional date controls have persistent captions and day-first component wiring',()=>{
  const h=harness();
  const dlg=h.dialog();
  assert.equal(dlg?.props['aria-modal'],'true');
  for(const [id,label,field] of [['quotation-date','Quotation Date','quotationDate'],['quotation-valid-until','Valid Until','validUntil']]){
    assert.equal(find(dlg,n=>n.type==='label'&&n.props.htmlFor===id)?.props.children,label);
    const control=find(dlg,n=>n.type===h.DateInput&&n.props.id===id);
    assert.equal(control?.props.value,h.form[field]);
    assert.equal(control.props.required,undefined);
    assert.equal(control.props['aria-label'],label);
  }
});
test('transport uncertainty retains the form, warns inside the dialog, and never auto-retries',async()=>{
  const h=harness({respond:()=>{throw new Error('offline');}});
  await h.click('Create Draft');
  const alert=find(h.dialog(),n=>n.props.role==='alert');
  assert.match(alert?.props.children,/Check the quotation list before retrying/);
  assert.equal(h.requests.length,1);
  assert.equal(h.states[11],h.form);
  assert.equal(h.states[19],false);
});
test('ISO payload and existing optional fields remain unchanged for a valid-date request',async()=>{
  const h=harness();
  await h.click('Create Draft');
  const body=JSON.parse(h.requests[0].options.body);
  assert.equal(body.quotationDate,'2026-12-31');
  assert.equal(body.validUntil,'2027-01-02');
  assert.equal(body.projectId,'p1');
  assert.equal(body.items[0].quantity,2);
  assert.equal(body.items[0].taxPercent,18);
});

test('reopened quotation shows both persisted calendar dates and has a named detail dialog and close control',()=>{
  const h=harness();
  h.states[8]=false;
  h.states[7]={id:'q1',docNo:'SQ-00003',supplierName:'Synthetic supplier',status:'DRAFT',quotationDate:'2026-12-31',validUntil:'2027-01-02',totalAmount:'238.36',items:[]};
  const dlg=h.dialog();
  assert.ok(dlg,'detail dialog');
  assert.equal(dlg.props['aria-modal'],'true');
  assert.equal(find(dlg,n=>n.type==='h2')?.props.id,dlg.props['aria-labelledby']);
  assert.ok(find(dlg,n=>n.type==='button'&&n.props['aria-label']==='Close quotation detail'));
  assert.match(textOf(dlg),/Quotation Date31\/12\/2026/);
  assert.match(textOf(dlg),/Valid Until02\/01\/2027/);
  h.states[7]={...h.states[7],quotationDate:null,validUntil:null};
  assert.match(textOf(h.dialog()),/Quotation Date—Valid Until—/);
});
test('all create select fields have persistent captions and each material entry has accessible numeric controls',()=>{
  const h=harness(),dlg=h.dialog();
  for(const name of ['RFQ','Supplier','GST slab','Payment terms','Project','Department','Work location','Cost centre']){
    const label=find(dlg,n=>n.type==='label'&&textOf(n)===name);
    assert.ok(label,name+' caption');
    assert.ok(find(dlg,n=>n.type==='select'&&n.props.id===label.props.htmlFor),name+' control');
  }
  const group=find(dlg,n=>n.type==='fieldset');
  assert.ok(group,'material fieldset');
  assert.match(textOf(find(group,n=>n.type==='legend')),/Synthetic material/);
  for(const [name,value] of [['Quantity','2'],['Rate','-1'],['GST %','18']]){
    const label=find(group,n=>n.type==='label'&&textOf(n)===name);
    assert.ok(label,name+' caption');
    const control=find(group,n=>n.type==='input'&&n.props.id===label.props.htmlFor);
    assert.equal(control?.props.value,value);
    assert.match(control.props.className,/min-w-0/);
  }
  assert.match(group.props.className,/min-w-0/);
  assert.match(textOf(group),/Amount/);
});
test('quote row exposes a native keyboard-operable detail button',()=>{
  const h=harness();
  h.states[0]=[{id:'q1',docNo:'SQ-00003',supplierName:'Synthetic supplier',status:'DRAFT',itemCount:1,totalAmount:'238.36'}];
  const open=find(h.render(),n=>n.type==='button'&&n.props['aria-label']==='View quotation SQ-00003');
  assert.ok(open,'quotation detail button');
  assert.equal(textOf(open),'SQ-00003');
});
test('comparison renders both dates in day-first format without wrapping, and missing dates as dashes',()=>{
  const comparisonSource=readFileSync(process.env.COMPARISON_QA_SOURCE || new URL('../../app/quotation-comparison/page.tsx',import.meta.url),'utf8');
  const data={rfq:{docNo:'RFQ-00002',title:'QA',projectId:'p1'},items:[],quotations:[
    {id:'q1',docNo:'SQ-00003',supplierName:'Synthetic supplier',status:'DRAFT',totalAmount:'238.36',quotationDate:'2026-12-31',validUntil:'2027-01-02'},
    {id:'q2',docNo:'SQ-00002',supplierName:'Synthetic supplier',status:'SUBMITTED',totalAmount:'236',quotationDate:null,validUntil:null}
  ],quotationItems:[]};
  const states=[[{id:'rfq',docNo:'RFQ-00002'}],'rfq',data,'',false,'',null,'',[],[],'',false,'','',false];
  let index=0;
  const mockReact={...React,useEffect:()=>{},useState:initial=>[states[index++]??initial,()=>{}]};
  const deps=key=>{
    if(key==='react') return mockReact;
    if(key==='@/components/PageLoader') return {__esModule:true,default:()=>null,PageLoadError:()=>null};
    if(key==='next/link') return {__esModule:true,default:()=>null};
    if(key==='@/lib/clientLookup') return {fetchLookup:()=>[]};
    if(key==='@/lib/quotationPoDraft') return {eligiblePoWarehouses:()=>[],quotationPoPayload:()=>null};
    if(key==='@/lib/dayFirstDate') return dateHelpers;
    return require(key);
  };
  const mod={exports:{}};
  new Function('require','exports','module',compile(comparisonSource))(deps,mod.exports,mod);
  const tree=mod.exports.default();
  for(const date of ['31/12/2026','02/01/2027']){
    const cell=find(tree,n=>n.type==='td'&&textOf(n)===date);
    assert.ok(cell,date);
    assert.match(cell.props.className,/whitespace-nowrap/);
  }
  const row=find(tree,n=>n.type==='tr'&&find(n,c=>c.type==='td'&&textOf(c).startsWith('SQ-00002')));
  assert.ok(row,'quotation summary row, not line-comparison header');
  const cells=row.props.children;
  assert.equal(textOf(cells[2]),'—');
  assert.equal(textOf(cells[3]),'—');
  assert.match(textOf(tree),/₹238.36/);
});
test('Escape closes a quotation dialog without a request, but cannot dismiss a saving draft',()=>{
  const h=harness();
  let prevented=0;
  const escape={key:'Escape',defaultPrevented:false,preventDefault:()=>{prevented++;}};
  h.states[19]=true;
  h.dialog().props.onKeyDown(escape);
  assert.equal(h.states[8],true);
  assert.equal(prevented,0);
  h.states[19]=false;
  h.dialog().props.onKeyDown(escape);
  assert.equal(h.states[8],false);
  assert.equal(prevented,1);
  assert.equal(h.requests.length,0);
});
