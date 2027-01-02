import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = readFileSync(process.env.ADJUSTMENT_QA_SOURCE || new URL('../../components/AdjustmentPage.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
} }).outputText;

function find(node, predicate) {
  if (Array.isArray(node)) return node.map(child => find(child, predicate)).find(Boolean);
  if (!React.isValidElement(node)) return undefined;
  if (predicate(node)) return node;
  return find(node.props.children, predicate);
}

function harness({ type = 'ADJUSTMENT', lines, respond, canEdit = true } = {}) {
  // Actual component, actual event callbacks and JSX. Stub only hook scheduling,
  // auth, and fetch (no live API or DB). Re-render with the state callbacks set.
  const form = { reason: 'QA negative adjustment', notes: 'retain these inputs' };
  const line = { productId: 'qa-product', warehouseId: 'qa-warehouse', bucket: type === 'SCRAP' ? 'DAMAGED' : 'AVAILABLE', qty: '-1' };
  const states = [[], 0, 1, false, false, '', true,
    [{id: 'qa-product', name: 'Long synthetic product name'}],
    [{id: 'qa-warehouse', name: 'Long synthetic warehouse name'}],
    form, lines ?? [line], false, ''];
  const requests = [];
  let index = 0;
  const mockReact = { ...React, useCallback: callback => callback, useEffect: () => {},
    useRef: value => ({current: value}),
    useState: initial => {
      const i = index++;
      if (i >= states.length) states.push(typeof initial === 'function' ? initial() : initial);
      return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value; }];
    },
  };
  const mockedFetch = async (url, options) => {
    requests.push({ url, options });
    if (options?.method === 'POST') return respond?.() ?? { ok: false, json: async () => ({error: 'Insufficient stock'}) };
    return {ok: true, json: async () => ({rows: [], total: 0}) };
  };
  const mod = {exports: {}};
  const deps = key => {
    if (key === 'react') return mockReact;
    if (key === '@/components/PageLoader') return { __esModule: true, default: () => null, PageLoadError: () => null, useInitialPageLoading: () => false };
    if (key === './AuthContext') return {useAuth: () => ({canDo: () => canEdit})};
    return require(key);
  };
  new Function('require', 'exports', 'module', 'fetch', compiled)(deps, mod.exports, mod, mockedFetch);
  const render = () => { index = 0; return mod.exports.default({type}); };
  const click = async text => {
    const button = find(render(), node => node.type === 'button' && node.props.children === text);
    assert.ok(button, 'button '+text);
    await button.props.onClick();
  };
  const dialog = () => find(render(), node => node.props.role === 'dialog');
  const html = () => renderToStaticMarkup(render());
  return {click, dialog, html, render, requests, states, form, line};
}

test('server rejection stays inside the active dialog, announces the error, and preserves form values and signed payload', async () => {
  const h = harness({respond: () => ({ok: false, json: async () => ({error: 'Warehouse capacity exceeded (capacity 2, projected 3)'})})});
  await h.click('Submit for approval');
  const dlg = h.dialog();
  assert.ok(dlg, 'named dialog remains open');
  const alert = find(dlg, node => node.props.role === 'alert');
  assert.ok(alert, 'error belongs to dialog, never behind backdrop');
  assert.equal(alert.props.children, 'Warehouse capacity exceeded (capacity 2, projected 3)');
  assert.equal(alert.props.tabIndex, -1);
  assert.equal(h.states[9], h.form);
  assert.equal(h.states[10][0].qty, '-1');
  assert.deepEqual(JSON.parse(h.requests[0].options.body), {
    adjustmentType: 'ADJUSTMENT', ...h.form,
    items: [{productId: 'qa-product', warehouseId: 'qa-warehouse', bucket: 'AVAILABLE', qtyDelta: -1}],
  });
  assert.equal(h.requests.length, 1);
});

test('empty-line validation appears inside dialog without any write', async () => {
  const h = harness({lines: []});
  await h.click('Submit for approval');
  const alert = find(h.dialog(), node => node.props.role === 'alert');
  assert.equal(alert?.props.children, 'Add at least one valid line');
  assert.equal(h.requests.length, 0);
});

test('transport failure gives an ambiguous-outcome warning without automatic retry or lost form', async () => {
  const h = harness({respond: () => { throw new Error('network unavailable'); }});
  await h.click('Submit for approval');
  const alert = find(h.dialog(), node => node.props.role === 'alert');
  assert.match(alert?.props.children, /Check the document list before retrying/);
  assert.equal(h.requests.length, 1);
  assert.equal(h.states[9], h.form);
  assert.equal(h.states[11], false);
});

test('both forms have visible native labels, a named dialog and named icon controls with responsive line layout', () => {
  for (const type of ['ADJUSTMENT', 'SCRAP']) {
    const h = harness({type});
    const dlg = h.dialog();
    assert.equal(dlg?.props['aria-modal'], 'true');
    assert.equal(dlg?.props['aria-labelledby'], 'adjustment-dialog-title');
    const html = renderToStaticMarkup(dlg);
    assert.match(html, /aria-label="Close adjustment form"/);
    assert.match(html, /aria-label="Remove line 1"/);
    assert.match(html, /grid-cols-1 sm:grid-cols-2/);
    assert.doesNotMatch(html, /grid-cols-\[1fr_1fr_110px_90px_32px\]/);
    const labels = [...html.matchAll(/<label\b[^>]*>[\s\S]*?<\/label>/g)].map(x => x[0]);
    for (const name of ['Reason (required)', 'Notes (optional)', 'Product', 'Warehouse', type === 'SCRAP' ? 'Destination bucket' : 'Stock bucket', type === 'SCRAP' ? 'Quantity' : 'Quantity (+/−)']) {
      const label = labels.find(x => x.includes('>'+name+'</span>'));
      assert.ok(label, name);
      assert.match(label, /<(input|select|textarea)\b/);
    }
  }
});

test('scrap retains balanced source/destination payload and success is outside the closed dialog', async () => {
  const h = harness({type: 'SCRAP', respond: () => ({ok: true, json: async () => ({docNo: 'QA-SCRAP', lines: 2})})});
  await h.click('Submit for approval');
  assert.deepEqual(JSON.parse(h.requests[0].options.body).items, [
    {productId: 'qa-product', warehouseId: 'qa-warehouse', bucket: 'AVAILABLE', qtyDelta: -1},
    {productId: 'qa-product', warehouseId: 'qa-warehouse', bucket: 'DAMAGED', qtyDelta: 1},
  ]);
  assert.equal(h.dialog(), undefined);
  const success = find(h.render(), node => node.props.role === 'status');
  assert.equal(success?.props.children, 'QA-SCRAP sent for approval. Stock changes once another user approves it.');
  assert.deepEqual(h.states[9], {reason: '', notes: ''});
});

test('existing permission guard still hides the new document action', () => {
  assert.doesNotMatch(harness({canEdit: false}).html(), /> New Adjustment<\/button>/);
  assert.match(harness().html(), /New Adjustment<\/button>/);
});
