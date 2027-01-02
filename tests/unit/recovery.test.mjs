import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');

test('archived companies are kept for at least six calendar months', () => {
  const body = read('lib/recovery.ts').match(/export function purgeDate[\s\S]*?\n\}/)[0].replace('export ', '').replace('(from: Date): Date', '(from)');
  const purgeDate = new Function(body + ';return purgeDate')();
  const day = (d) => purgeDate(new Date(d + 'T10:00:00Z')).toISOString().slice(0, 10);
  assert.equal(day('2027-01-02'), '2027-07-02');
  assert.equal(day('2027-08-31'), '2028-03-01'); // February has no 31st: later, never earlier
  assert.equal(day('2027-07-15'), '2028-01-15');
});
test('the scheduled backup trusts only its secret', () => {
  const route = read('app/api/platform/cron/recovery/route.ts');
  assert.match(route, /CRON_SECRET/);
  assert.doesNotMatch(route, /headers\.get\(['"]x-vercel-cron/);
});
