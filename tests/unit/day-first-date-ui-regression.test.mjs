import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = p => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('reported GRN, work order and labour forms use the same day-first date entry control', () => {
  for (const [file, count] of [['app/grn/page.tsx', 1], ['app/work-orders/page.tsx', 3], ['app/labour-billing/page.tsx', 3]]) {
    const page = read(file);
    assert.equal((page.match(/<DateInput\b/g) || []).length, count, file);
    assert.doesNotMatch(page, /<input\s+type=["']date["']/);
  }
});

test('supplier invoice uses shared day-first control and preserves ISO date constraints', () => {
  const form = read('components/ui/form.tsx');
  const datePicker = form.slice(form.indexOf('export function FormDatePicker'), form.indexOf('export interface FormNumberInputProps'));
  assert.match(datePicker, /<DateInput\b/);
  assert.doesNotMatch(datePicker, /type="date"/);
  const page = read('app/supplier-invoices/page.tsx');
  assert.match(page, /max=\{form\.dueDate \|\| undefined\}/);
  assert.match(page, /min=\{form\.invoiceDate \|\| undefined\}/);
  assert.match(page, /invoiceDate: form\.invoiceDate \|\| undefined/);
  assert.match(page, /dueDate: form\.dueDate \|\| undefined/);
});

test('all three manual-create handlers validate the active date fields before posting', () => {
  for (const file of ['app/grn/page.tsx','app/labour-billing/page.tsx','app/supplier-invoices/page.tsx']) {
    const page = read(file);
    const create = page.slice(page.indexOf('const create = async () => {'));
    assert.match(create.slice(0, 250), /if \(!reportDateInputs\(createDateScope\.current\)\) return;/, file);
    assert.match(page, /ref=\{createDateScope\}/, file);
  }
});

test('labour dates retain captions with explicit labels, not a label wrapping calendar buttons', () => {
  const page=read('app/labour-billing/page.tsx');
  for (const [id, caption] of [['labour-bill-date','Bill Date'],['labour-period-from','Period From'],['labour-period-to','Period To']]) {
    assert.match(page, new RegExp(`<label htmlFor="${id}"[^>]*>${caption}</label>\\s*<DateInput id="${id}"`));
  }
  assert.match(page, /<textarea[^>]+value=\{form\.remarks\}/);
});
