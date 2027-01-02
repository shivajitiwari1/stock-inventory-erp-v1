import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const load = (file) => {
  const code = ts.transpileModule(fs.readFileSync(new URL('../../lib/' + file + '.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'exports', 'module', code)((name) => load(name.replace('./', '')), mod.exports, mod);
  return mod.exports;
};
const { allocateCredit, sumCredit } = load('supplierCredit');

const line = (over = {}) => ({ id: 'l1', invoiceId: 'i1', invoiceDocNo: 'SI-1', productId: 'bolt', quantity: 3, creditedQty: 0, taxable: 100, cgst: 9, sgst: 9, utgst: 0, igst: 0, ...over });

test('partial returns add up to exactly the billed amount', () => {
  const parts = [0, 1, 2].map((done) => sumCredit(allocateCredit([line({ creditedQty: done })], 1)));
  assert.deepEqual(parts.map((p) => p.taxable), ['33.33', '33.34', '33.33']);
  const total = parts.reduce((sum, p) => sum + Math.round(Number(p.total) * 100), 0);
  assert.equal(total, 11800);
});
test('credit spills to the next invoice line and never exceeds what was billed', () => {
  const credit = allocateCredit([line(), line({ id: 'l2', invoiceId: 'i2', quantity: 2, taxable: 50, cgst: 0, sgst: 0, igst: 9 })], 99);
  assert.deepEqual(credit.map((c) => [c.invoiceId, c.quantity, c.total]), [['i1', 3, '118.00'], ['i2', 2, '59.00']]);
});
test('fully credited lines give nothing more', () => assert.deepEqual(allocateCredit([line({ creditedQty: 3 })], 1), []));
