import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ExcelJS from 'exceljs';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
function loadTS(path, dependencies = {}) {
  const mod = { exports: {} };
  const js = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  new Function('require', 'module', 'exports', js)(
    key => key in dependencies ? dependencies[key] : require(key), mod, mod.exports,
  );
  return mod.exports;
}

const headers = ['MRN NO', 'DATE', 'NAME OF THE VENDORS', 'UNIT', 'QTY', 'RATE', 'T.AMOUNT', 'GST %', 'CGST', 'BILL AMOUNTS'];

function fixture() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  ws.addRow(headers);
  return { wb, ws };
}
function line(ws, id, { qty = 2, rate = 5, amount = 10, gst = 0, cgst = 0, bill = 10 } = {}) {
  return ws.addRow([id, new Date('2026-04-01T00:00:00Z'), 'QA supplier', 'NOS', qty, rate, amount, gst, cgst, bill]);
}
async function preview(wb) {
  const forbidden = () => assert.fail('Preview must not write a database row or storage object');
  const { POST } = loadTS('app/api/dmr/import/route.ts', {
    '@/lib/tenantHandler': { tenantHandler: handler => handler },
    'next/server': { NextResponse: { json: (data, init) => Response.json(data, init) } },
    '@/lib/d1': { d1Query: async () => [], withTransaction: forbidden },
    '@/lib/rbac': {
      getAuthUser: async () => ({ companyId: 'qa-company', id: 'qa-user' }),
      requirePermission: () => {},
      handleApiError: err => { throw err; },
    },
    '@/lib/session': { tenantActor: async () => ({ modules: ['dmr', 'dmr:/dmr/import'] }) },
    '@/lib/storage': { documentKey: forbidden, putObject: forbidden, removeObject: forbidden },
    '@/lib/dmrColumns': loadTS('lib/dmrColumns.ts'),
    '@/lib/dmrImportAccess': loadTS('lib/dmrImportAccess.ts'),
  });
  const form = new FormData();
  form.set('file', new File([await wb.xlsx.writeBuffer()], 'qa-cached-zero.xlsx'));
  form.set('mode', 'preview');
  const response = await POST({ formData: async () => form });
  assert.equal(response.status, 200);
  return response.json();
}

test('cached zero on an ordinary formula is numeric, not an invalid number', async () => {
  const { wb, ws } = fixture();
  line(ws, 'QA-001', { gst: { formula: 'G2*0', result: 0 }, cgst: { formula: 'G2*0', result: 0 } });
  const result = await preview(wb);
  assert.equal(result.summary.validRows, 1);
  assert.equal(result.summary.errorRows, 0);
  assert.equal(result.summary.billSum, 10);
});
test('a shared-formula follower with cached zero remains a valid zero', async () => {
  const { wb, ws } = fixture();
  line(ws, 'QA-001');
  line(ws, 'QA-002');
  ws.getCell('H2').value = { formula: 'G2*0', result: 0, shareType: 'shared', ref: 'H2:H3' };
  ws.getCell('H3').value = { sharedFormula: 'H2', result: 0 };
  ws.getCell('I2').value = { formula: 'G2*0', result: 0, shareType: 'shared', ref: 'I2:I3' };
  ws.getCell('I3').value = { sharedFormula: 'I2', result: 0 };
  const result = await preview(wb);
  assert.equal(result.summary.validRows, 2);
  assert.equal(result.summary.errorRows, 0);
  assert.equal(result.summary.billSum, 20);
});
test('zero-amount and zero-bill caches preserve actual zero and leave missing rate flagged', async () => {
  const { wb, ws } = fixture();
  line(ws, 'QA-001', { rate: null, amount: { formula: 'E2*F2', result: 0 }, bill: { formula: 'G2+H2+I2', result: 0 } });
  const result = await preview(wb);
  assert.equal(result.summary.errorRows, 0);
  assert.equal(result.summary.warningRows, 1);
  assert.equal(result.summary.zeroBill, 1);
  assert.equal(result.sample[0].rate, null);
  assert.equal(result.sample[0].amount, '0.0000');
  assert.equal(result.sample[0].billAmount, '0.0000');
  assert.equal(result.exceptions.filter(e => e.code === 'MISSING_RATE').length, 1);
});
test('an uncached formula remains an error and is never evaluated or replaced by zero', async () => {
  const { wb, ws } = fixture();
  line(ws, 'QA-001', { gst: { formula: '1-1' } });
  const result = await preview(wb);
  assert.equal(result.summary.errorRows, 1);
  assert.ok(result.exceptions.some(e => e.code === 'INVALID_NUMBER'));
});
test('nonzero numeric caches, literal zero and invalid text retain existing validation', async () => {
  const { wb, ws } = fixture();
  line(ws, 'QA-001', { amount: { formula: 'E2*F2', result: 10 }, gst: { formula: 'G2*0.1', result: 1 }, bill: { formula: 'G2+H2+I2', result: 11 } });
  line(ws, 'QA-002', { gst: 'not-a-number' });
  const result = await preview(wb);
  assert.equal(result.summary.validRows, 1);
  assert.equal(result.summary.errorRows, 1);
  assert.equal(result.sample[0].billAmount, '11.0000');
  assert.ok(result.exceptions.some(e => e.rowNumber === 3 && e.code === 'INVALID_NUMBER'));
});
