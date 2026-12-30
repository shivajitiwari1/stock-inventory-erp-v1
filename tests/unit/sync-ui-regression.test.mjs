import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=f=>readFileSync(new URL('../../'+f,import.meta.url),'utf8');
test('Inventory column header order matches the eight cells and date/status sorting is not duplicated',()=>{
  const s=read('app/inventory/page.tsx');
  const keys=[...s.matchAll(/<th onClick=\{\(\) => handleSort\('([^']+)'\)\}/g)].map(m=>m[1]);
  assert.deepEqual(keys,['productName','warehouseName','availableQuantity','reservedQuantity','totalQuantity','minQuantity','lastUpdated','status']);
  assert.match(s,/colSpan=\{8\}/);
});
test('uploaded UI pages retain correctly encoded symbols and labour remarks remain editable',()=>{
  for (const f of ['app/inventory/page.tsx','app/labour-billing/page.tsx','app/mreq/page.tsx']) assert.doesNotMatch(read(f),/â[–€‚]|Â·|^\uFEFF/u);
  const s=read('app/labour-billing/page.tsx');
  assert.match(s,/<textarea[^>]+value=\{form\.remarks\}[^>]+onChange=/);
  assert.match(s,/remarks: form\.remarks \|\| undefined/);
  assert.match(s,/const money = .*₹/);
});

test('DMR and supplier invoice initial project filter does not overwrite an explicit All projects selection',()=>{
  for (const [file,field,setter] of [['app/dmr/page.tsx','projectId','setProjectId'],['app/supplier-invoices/page.tsx','projectFilter','setProjectFilter']]) {
    const s=read(file);
    assert.ok(s.includes(`const [${field}Override, ${setter}] = useState<string | null>(null);`));
    assert.ok(s.includes(`const ${field} = ${field}Override ?? selectedProjectId;`));
    assert.ok(!s.includes(`if (selectedProjectId && !${field})`));
  }
});
