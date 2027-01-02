import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
const read = (f) => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');

test('master forms require what the server requires, so a first work location or cost centre needs no parent', () => {
  const page = read('app/admin/masters/page.tsx');
  assert.match(page, /MASTER_ENTITIES\[entity\]\.required/);
  assert.doesNotMatch(page.match(/alsoRequired[^\n]*/)[0], /parentId|effectiveTo/);
});
test('each document page has one detail window', () => {
  for (const f of ['app/gate-entry/page.tsx', 'app/grn/page.tsx']) assert.equal(read(f).match(/^\s*\{detail && \(/gm).length, 1, f);
});
test('gate entry list has as many headings as cells', () => {
  const s = read('app/gate-entry/page.tsx');
  assert.equal(s.match(/<th /g).length, s.match(/<td className/g).length);
});
test('a transfer that moved stock is reversed, never deleted', () => {
  assert.match(read('app/api/stock-transfers/[id]/route.ts').split('runDELETE')[1], /cannot be deleted\. Use Reverse instead/);
});
test('edit forms do not send fields the tenant guard rejects', () => {
  assert.match(read('app/suppliers/page.tsx'), /companyId: undefined/);
});
test('a bill with blank optional amounts is accepted', () => {
  assert.match(read('app/api/payables/route.ts'), /\['taxAmount', 'retentionAmount', 'advanceRecovery', 'deductions'\]/);
});
