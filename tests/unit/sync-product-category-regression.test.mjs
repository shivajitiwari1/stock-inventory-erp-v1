import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveProductCategory } from '../../lib/productCategory.ts';

const categories = [
  { id: 'c1', name: 'Cement', status: 'ACTIVE' },
  { id: 'c2', name: 'Steel', status: 'INACTIVE' }
];
const lookup = async id => categories.find(c => c.id === id);

test('category ID resolves to canonical tenant master label, not request label', async () => {
  assert.deepEqual(await resolveProductCategory({categoryId:'c1',category:'Other'}, {}, lookup), {categoryId:'c1',category:'Cement'});
  await assert.rejects(resolveProductCategory({categoryId:'foreign'}, {}, lookup), {status:400});
  await assert.rejects(resolveProductCategory({categoryId:'c2'}, {}, lookup), {status:400});
  await assert.rejects(resolveProductCategory({categoryId:22}, {}, lookup), {status:400});
});

test('legacy labels, retained inactive categories and explicit clear are supported without assigning unknown category IDs', async () => {
  assert.deepEqual(await resolveProductCategory({category:'Legacy'}, {}, lookup), {categoryId:null,category:'Legacy'});
  assert.deepEqual(await resolveProductCategory({categoryId:'c2'}, {categoryId:'c2',category:'Steel'}, lookup), {categoryId:'c2',category:'Steel'});
  assert.deepEqual(await resolveProductCategory({categoryId:null,category:''}, {categoryId:'c1',category:'Cement'}, lookup), {categoryId:null,category:''});
  assert.deepEqual(await resolveProductCategory({}, {categoryId:'c1',category:'Cement'}, lookup), {categoryId:'c1',category:'Cement'});
  await assert.rejects(resolveProductCategory({category:'Other'}, {categoryId:'c1',category:'Cement'}, lookup), {status:400});
});

test('both product mutations validate category lookup against the authorized company before writing', () => {
  for (const p of ['app/api/products/route.ts','app/api/products/[id]/route.ts']) {
    const source=readFileSync(new URL('../../'+p,import.meta.url),'utf8');
    assert.match(source,/resolveProductCategory\(body,/);
    assert.match(source,/FROM categories WHERE id = \? AND companyId = \?', \[categoryId, user.companyId\]/);
    assert.match(source,/category, categoryId/);
  }
});
