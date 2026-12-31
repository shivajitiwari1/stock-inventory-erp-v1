import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const rfq = read('app/rfq/page.tsx');
const comparison = read('app/quotation-comparison/page.tsx');
test('RFQ create sends all selected classification IDs', () => {
  for (const field of ['projectId', 'departmentId', 'workLocationId', 'costCentreId']) {
    assert.match(rfq, new RegExp(field + ': form\\.' + field + ' \\|\\| undefined'));
  }
});
test('comparison returns source RFQ project with unchanged company scope', () => {
  assert.match(read('app/api/rfqs/[id]/comparison/route.ts'), /SELECT id, docNo, title, status, projectId FROM rfqs WHERE id = \? AND companyId = \?/);
});
test('comparison constructs valid PO payload and requires explicit warehouse choice', () => {
  assert.match(comparison, /quotationPoPayload\(quotationId, rfqProjectId, projectId, warehouseId, projects, warehouses\)/);
  assert.match(comparison, /JSON\.stringify\(payload\)/);
  assert.match(comparison, /disabled=\{!canConvert \|\| creatingPo !== null/);
  assert.match(comparison, /setProjectId\(e.target.value\); setWarehouseId\(''\)/);
  assert.match(comparison, /setProjectId\(''\); setWarehouseId\(''\)/);
});
const projects = [{id:'p1',name:'P1',status:'ACTIVE'}, {id:'p2',name:'P2',status:'ACTIVE'}, {id:'p3',name:'P3',status:'INACTIVE'}];
const warehouses = [{id:'w1',name:'W1',projectId:'p1',status:'ACTIVE'}, {id:'w2',name:'W2',projectId:'p2',status:'ACTIVE'}, {id:'s',name:'Shared',shared:1,status:'ACTIVE'}, {id:'x',name:'Archived',projectId:'p1',status:'INACTIVE'}];
async function helpers() {
  const js = ts.transpileModule(read('lib/quotationPoDraft.ts'), {compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  return import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
}
test('warehouse choices only include active matching or shared warehouses', async () => {
  const {eligiblePoWarehouses} = await helpers();
  assert.deepEqual(eligiblePoWarehouses('p1',projects,warehouses).map(w=>w.id),['w1','s']);
  assert.deepEqual(eligiblePoWarehouses('p3',projects,warehouses),[]);
  assert.deepEqual(eligiblePoWarehouses('foreign',projects,warehouses),[]);
});
test('RFQ project is preserved and stale, missing, inactive or foreign warehouse rejected', async () => {
  const {quotationPoPayload} = await helpers();
  const payload = (rfq,project,wh) => quotationPoPayload('q1',rfq,project,wh,projects,warehouses);
  assert.deepEqual(payload('p1','p2','w1'),{quotationId:'q1',projectId:'p1',warehouseId:'w1'});
  for (const w of ['w2','x','foreign','']) assert.equal(payload('p1','p2',w),null);
  assert.deepEqual(payload(null,'p2','s'),{quotationId:'q1',projectId:'p2',warehouseId:'s'});
  assert.equal(payload(null,'','s'),null);
  assert.equal(payload('p3','p1','s'),null);
});
