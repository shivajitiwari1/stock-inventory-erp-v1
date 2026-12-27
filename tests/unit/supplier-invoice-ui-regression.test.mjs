import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = p => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('supplier invoice create modal resets stale form, lines, attachment and errors on open', () => {
  const src = read('app/supplier-invoices/page.tsx');
  const openCreate = src.slice(src.indexOf('const openCreate = async'), src.indexOf('const openDetail = async'));
  assert.match(src, /const EMPTY_INVOICE_FORM = \{/);
  assert.match(src, /const EMPTY_DRAFT_LINE: DraftLine = \{/);
  assert.match(openCreate, /setForm\(\{ \.\.\.EMPTY_INVOICE_FORM \}\)/);
  assert.match(openCreate, /setLines\(\[\{ \.\.\.EMPTY_DRAFT_LINE \}\]\)/);
  assert.match(openCreate, /setInvoiceFile\(null\)/);
  assert.match(openCreate, /setGrnLinesInfo\(null\)/);
  assert.match(openCreate, /setFormErrors\(\{\}\)/);
  assert.equal((src.match(/formErrors\[`line-\$\{idx\}-(?:product|qty|rate|tax)`\] && <p role="alert"/g) || []).length, 4);
});

test('supplier invoice detail renders saved classification and remarks', () => {
  const src = read('app/supplier-invoices/page.tsx');
  assert.match(src, /interface InvDetail[\s\S]*departmentId\?: string \| null;[\s\S]*workLocationId\?: string \| null;[\s\S]*costCentreId\?: string \| null;[\s\S]*remarks\?: string \| null;/);
  for (const lookup of [
    "projects.find((p) => p.id === detail.projectId)?.name",
    "departments.find((d) => d.id === detail.departmentId)?.name",
    "workLocations.find((w) => w.id === detail.workLocationId)?.name",
    "costCentres.find((c) => c.id === detail.costCentreId)?.name",
    "{detail.remarks || '—'}",
  ]) assert.ok(src.includes(lookup), `missing detail lookup: ${lookup}`);
  for (const label of ['>Project<', '>Department<', '>Work Location<', '>Cost Centre<', '>Remarks<']) assert.ok(src.includes(label), `missing label ${label}`);
});

test('document download uses saved original filename while retaining tenant-scoped ownership checks', () => {
  const src = read('app/api/files/[...path]/route.ts');
  assert.match(src, /SELECT id, fileName FROM transaction_documents WHERE storedPath = \? AND companyId = \?/);
  assert.match(src, /downloadName = uploadName\(doc\?\.fileName\) \?\? downloadName;/);
  assert.match(src, /'Content-Disposition': `inline; filename="\$\{downloadName\}"`/);
  assert.match(src, /if \(!ownsKey\(user\.companyId, key\)\) return NextResponse\.json\(\{ error: 'Not found' \}, \{ status: 404 \}\);/);
  assert.match(src, /segments\.some\(\(x\) => !\/\^\[A-Za-z0-9_\.-\]\+\$\/\.test\(x\) \|\| x\.startsWith\('\.'\)\)/);
  const nameSanitizer = src.match(/const uploadName = \(value: unknown\) => \{[\s\S]*?\};/)[0];
  assert.match(nameSanitizer, /path\.basename\(String\(value \|\| ''\)\)/);
  assert.match(nameSanitizer, /base !== '\.' && base !== '\.\.'/);
});
