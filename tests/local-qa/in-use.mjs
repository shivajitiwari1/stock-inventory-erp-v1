// A supplier or contractor named on documents must survive a delete; an unused one must not.
import assert from 'node:assert/strict';
import { login, rows } from './client.mjs';
const api = await login();
for (const [path, table, id, docs] of [
  ['suppliers', 'suppliers', 'vendor', /purchase orders/],
  ['contractors', 'contractors', (await rows('select "contractorId" id from stock_issues limit 1'))[0].id, /material issues/],
]) {
  const refused = await api(`/${path}/${id}`, undefined, 409, 'DELETE');
  assert.match(refused.error, docs);
  assert.equal((await rows(`select id from ${table} where id='${id}'`)).length, 1);
}
console.log('in-use: suppliers and contractors with documents are kept');
await api.close();
