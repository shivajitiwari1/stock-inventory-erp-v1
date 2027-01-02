import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import React from 'react';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../../app/supplier-invoices/page.tsx', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
} }).outputText;

const optionsCode = ts.transpileModule(
  readFileSync(new URL('../../lib/supplier-invoice-option-list.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
const optionsModule = { exports: {} };
new Function('module', 'exports', optionsCode)(optionsModule, optionsModule.exports);

function find(node, predicate) {
  if (Array.isArray(node)) return node.map(n => find(n, predicate)).find(Boolean);
  if (!React.isValidElement(node)) return undefined;
  return predicate(node) ? node : find(node.props.children, predicate);
}

function mount() {
  const state = [];
  let idx = 0;
  const formSelect = () => null;
  const mockReact = {
    ...React, useCallback: fn => fn, useEffect: () => {},
    useRef: initial => ({ current: initial }),
    useState: initial => {
      const i = idx++;
      if (!(i in state)) state[i] = i === 18 ? true : i === 7 ? false : initial;
      return [state[i], next => { state[i] = typeof next === 'function' ? next(state[i]) : next; }];
    },
  };
  const deps = name => {
    if (name === 'react') return mockReact;
    if (name === '@/lib/supplier-invoice-option-list') return optionsModule.exports;
    if (name === '@/components/ui/DateInput') return { reportDateInputs: () => true };
    if (name === '@/components/PageLoader') return { __esModule: true, default: () => null, PageLoadError: () => null, useInitialPageLoading: () => false };
    if (name === '@/components/AuthContext') return { useAuth: () => ({ canDo: () => true, canView: () => true, user: { id: 'qa' } }) };
    if (name === '@/components/SidebarContext') return { useSidebar: () => ({ isOpen: true, isMobile: false }) };
    if (name === '@/components/ProjectContext') return { useProject: () => ({ projects: [], selectedProjectId: '' }) };
    if (name === '@/components/ui/form') return { FormSelect: formSelect, FormDatePicker: () => null, FormInput: () => null, FormSection: () => null, FormFileUpload: () => null };
    if (name === '@/components/DocumentUploader' || name === 'next/link') return { __esModule: true, default: () => null };
    if (name === '@/lib/prepareUpload') return { MAX_UPLOAD_MB: 4, prepareUpload: async (file) => file };
    return require(name);
  };
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)(deps, mod.exports, mod);
  const render = () => { idx = 0; return mod.exports.default(); };
  const supplier = () => find(render(), n => n.type === formSelect && n.props.label === 'Supplier');
  const pressCreate = async () => {
    const button = find(render(), n => n.type === 'button' && n.props.children === 'Create Invoice');
    assert.ok(button, 'actual Create Invoice control');
    await button.props.onClick();
  };
  const chooseSupplier = value => supplier().props.onChange({ target: { value } });
  return { state, render, supplier, pressCreate, chooseSupplier };
}

test('empty create still displays supplier-required error', async () => {
  const page = mount();
  assert.equal(page.supplier().props.value, '');
  await page.pressCreate();
  assert.equal(page.supplier().props.error, 'Select a supplier.');
});

test('correcting supplier hides stale error immediately without requiring resubmission', async () => {
  const page = mount();
  await page.pressCreate();
  page.chooseSupplier('qa-supplier');
  assert.equal(page.supplier().props.value, 'qa-supplier');
  assert.equal(page.supplier().props.error, undefined);
  // The missing-lines error must not be erased just because the supplier was fixed.
  assert.ok(find(page.render(), n => n.type === 'p' &&
    n.props.children === 'Add at least one line with product, quantity and rate.'));
});

test('clearing a corrected supplier restores the required error after prior failed validation', async () => {
  const page = mount();
  await page.pressCreate();
  page.chooseSupplier('qa-supplier');
  assert.equal(page.supplier().props.error, undefined);
  page.chooseSupplier('');
  assert.equal(page.supplier().props.value, '');
  assert.equal(page.supplier().props.error, 'Select a supplier.');
});
