import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import React from 'react';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = readFileSync(process.env.SI_OPTIONS_QA_SOURCE || new URL('../../app/supplier-invoices/page.tsx', import.meta.url), 'utf8');
const helperSource = readFileSync(new URL('../../lib/supplier-invoice-option-list.ts', import.meta.url), 'utf8');
const compile = s => ts.transpileModule(s, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
} }).outputText;
const compiled = compile(source);
const helperCompiled = compile(helperSource);
const invoice = {
  id: 'qa-invoice', docNo: 'SI-QA', invoiceNo: 'QA-DRAFT', status: 'DRAFT',
  supplierId: 'qa-supplier', supplierName: 'QA Supplier', createdBy: 'qa-maker', draftVersion: 'v1',
  taxProfileId: 'qa-gst', paymentTermsId: 'qa-net30', invoiceDate: '2027-01-02', dueDate: '2027-02-01',
  items: [{id: 'qa-line', productId: 'qa-material', productName: 'QA Material', quantity: '1', rate: '101', taxPercent: '0', amount: '101'}],
  subtotal: '101', taxAmount: '0', totalAmount: '101', projectId: 'qa-project', grnId: null, poId: null,
  matchResult: {grnDocNo: null, poDocNo: null, blockers: [], warnings: [], lines: [], ok: false},
};
const term = {id: 'qa-net30', name: 'QA SYNTHETIC NET 30'};
const tax = {id: 'qa-gst', name: 'QA GST', ratePercent: '18'};
const FormSelect = () => null;
const response = (body, status = 200) => ({status, ok: status >= 200 && status < 300, json: async () => body});

function find(node, predicate) {
  if (Array.isArray(node)) return node.map(child => find(child, predicate)).find(Boolean);
  if (!React.isValidElement(node)) return undefined;
  return predicate(node) ? node : find(node.props.children, predicate);
}
function textOf(node) {
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (React.isValidElement(node)) return textOf(node.props.children);
  return typeof node === 'string' || typeof node === 'number' ? String(node) : '';
}
function harness({ termResponse, saved = true } = {}) {
  // Exercise actual component callbacks and rendered JSX, with controlled React
  // hook scheduling and fetch only; no live API or database is used.
  const states = []; const refs = []; const requests = [];
  let i = 0; let j = 0;
  const mockReact = {...React, useEffect: () => {}, useCallback: fn => fn,
    useRef: initial => { const slot = j++; return refs[slot] ??= {current: initial}; },
    useState: initial => {
      const slot = i++;
      if (!(slot in states)) states[slot] = slot === 10 && saved ? invoice : typeof initial === 'function' ? initial() : initial;
      return [states[slot], value => { states[slot] = typeof value === 'function' ? value(states[slot]) : value; }];
    },
  };
  const fetcher = async (url, init) => {
    requests.push({url, init});
    if (url === '/api/suppliers') return response([{id:'qa-supplier',name:'QA Supplier'}]);
    if (url === '/api/products') return response([{id:'qa-material',name:'QA Material'}]);
    if (url.startsWith('/api/grn?') || url.startsWith('/api/po?')) return response({rows:[]});
    if (url === '/api/tax-rates') return response([tax]);
    if (url === '/api/masters/payment-terms') return termResponse ? await termResponse() : response([term]);
    if (url.startsWith('/api/masters/')) return response([]);
    throw Error('Unexpected request: '+url);
  };
  const helpers = {exports:{}};
  new Function('exports','module','fetch',helperCompiled)(helpers.exports,helpers,fetcher);
  const deps = name => {
    if (name === 'react') return mockReact;
    if (name === '@/components/AuthContext') return {useAuth:()=>({canDo:()=>true,canView:()=>true,user:{id:'qa-maker'}})};
    if (name === '@/components/ProjectContext') return {useProject:()=>({projects:[{id:'qa-project',name:'QA Project'}],selectedProjectId:''})};
    if (name === '@/components/SidebarContext') return {useSidebar:()=>({isOpen:false,isMobile:false})};
    if (name === '@/components/PageLoader') return {__esModule:true,default:()=>null,PageLoadError:()=>null,useInitialPageLoading:()=>false};
    if (name === '@/components/ui/DateInput') return {reportDateInputs:()=>true};
    if (name === '@/components/ui/form') return {FormDatePicker:()=>null,FormFileUpload:()=>null,FormInput:()=>null,FormSection:()=>null,FormSelect};
    if (name === '@/components/DocumentUploader' || name === 'next/link') return {__esModule:true,default:()=>null};
    if (name === '@/lib/supplier-invoice-option-list') return helpers.exports;
    if (name === '@/lib/prepareUpload') return { MAX_UPLOAD_MB: 4, prepareUpload: async (file) => file };
    return require(name);
  };
  const mod = {exports:{}};
  new Function('require','exports','module','fetch',compiled)(deps,mod.exports,mod,fetcher);
  const render = () => { i = 0; j = 0; return mod.exports.default(); };
  const button = text => find(render(), n=>n.type==='button' && textOf(n).trim()===text);
  const select = label => find(render(), n=>n.type===FormSelect && n.props.label===label);
  const click = text => { const b=button(text); assert.ok(b,'missing '+text+' button'); return b.props.onClick(); };
  return {render,button,select,click,requests};
}
async function untilCalled(h, url) {
  for (let i=0; i<50 && !h.requests.some(r=>r.url===url); i++) await Promise.resolve();
  assert.ok(h.requests.some(r=>r.url===url),'lookup did not start: '+url);
}
test('cold edit shows loading, not misleading missing master fields; saved term and GST resolve together', async () => {
  let resolve; const delayed = new Promise(r=>{resolve=r;});
  const h = harness({termResponse:()=>delayed});
  const opening = h.click('Edit draft');
  try {
    await untilCalled(h,'/api/masters/payment-terms');
    const pending = find(h.render(), n=>n.props.role==='status' && /Loading invoice options/.test(textOf(n)));
    assert.ok(pending,'loading must be explicit');
    assert.equal(h.select('Payment Terms'),undefined);
    assert.equal(h.select('GST Slab'),undefined);
    assert.equal(h.button('Save changes').props.disabled,true);
    await h.button('Save changes').props.onClick();
    assert.equal(h.requests.some(r=>r.init?.method==='PUT'),false);
  } finally { resolve(response([term])); await opening; }
  const pt = h.select('Payment Terms');
  assert.equal(pt.props.value,term.id);
  assert.match(textOf(pt),/QA SYNTHETIC NET 30/);
  assert.doesNotMatch(textOf(pt),/Saved selection/);
  const gst = h.select('GST Slab');
  assert.equal(gst.props.value,tax.id);
  assert.match(textOf(gst),/QA GST \(18%\)/);
  assert.equal(h.button('Save changes').props.disabled,false);
});
test('cold create also hides unloaded lists and guards save until options resolve', async () => {
  let resolve; const delayed = new Promise(r=>{resolve=r;});
  const h = harness({termResponse:()=>delayed,saved:false});
  const opening = h.click('New Invoice');
  try {
    await untilCalled(h,'/api/masters/payment-terms');
    assert.equal(h.select('Payment Terms'),undefined);
    assert.equal(h.button('Create Invoice').props.disabled,true);
  } finally {resolve(response([term])); await opening;}
  assert.match(textOf(h.select('Payment Terms')),/QA SYNTHETIC NET 30/);
  assert.equal(h.button('Create Invoice').props.disabled,false);
});
test('failed term fetch blocks save with retry, then restores original saved selections on success', async () => {
  let attempt=0;
  const h=harness({termResponse:()=>++attempt===1?response({error:'failed'},500):response([term])});
  await h.click('Edit draft');
  const alert = find(h.render(), n=>n.props.role==='alert' && /Could not load payment terms/.test(textOf(n)));
  assert.ok(alert,'failed dependency must not be mistaken for empty list');
  assert.equal(h.button('Save changes').props.disabled,true);
  await h.click('Retry loading options');
  assert.equal(h.select('Payment Terms').props.value,term.id);
  assert.equal(h.select('GST Slab').props.value,tax.id);
  assert.equal(h.button('Save changes').props.disabled,false);
});
test('optional settings permission denial is labelled and saved ID remains selected without granting access',async()=>{
  const h=harness({termResponse:()=>response({error:'forbidden'},403)});
  await h.click('Edit draft');
  const warning=find(h.render(),n=>n.props.role==='status' && /not available to your role/.test(textOf(n)));
  assert.ok(warning);
  assert.match(textOf(warning),/Payment terms/);
  assert.equal(h.select('Payment Terms').props.value,term.id);
  assert.match(textOf(h.select('Payment Terms')),/Saved selection/);
  assert.equal(h.button('Save changes').props.disabled,false);
});
test('closed modal cannot let an older delayed response overwrite a reopened form', async () => {
  let resolveOld;
  const oldResponse = new Promise(r=>{resolveOld=r;});
  let attempt = 0;
  const h = harness({termResponse:()=>++attempt===1?oldResponse:response([term]),saved:false});
  const oldOpening = h.click('New Invoice');
  await untilCalled(h,'/api/masters/payment-terms');
  h.click('Cancel');
  await h.click('New Invoice');
  assert.match(textOf(h.select('Payment Terms')),/QA SYNTHETIC NET 30/);
  resolveOld(response([{id:'old-term',name:'Outdated selection'}]));
  await oldOpening;
  assert.match(textOf(h.select('Payment Terms')),/QA SYNTHETIC NET 30/);
  assert.doesNotMatch(textOf(h.select('Payment Terms')),/Outdated selection/);
  assert.equal(h.button('Create Invoice').props.disabled,false);
});
