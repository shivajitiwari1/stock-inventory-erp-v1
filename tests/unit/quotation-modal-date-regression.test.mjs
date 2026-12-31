import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import React from 'react';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = readFileSync(process.env.QUOTATION_QA_SOURCE || new URL('../../app/quotations/page.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true} }).outputText;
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
