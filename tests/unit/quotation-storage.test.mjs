// Run with Node 22.18+ (native TypeScript stripping):
// node --test tests/unit/quotation-storage.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quotationLineTotals, sumQuotationTotals } from '../../lib/quotationTotals.ts';
import { normalizeStorageUrl } from '../../lib/storageConfig.ts';

test('quotation: 10 x 7 at 18% GST matches stored total', () => {
  assert.deepEqual(quotationLineTotals(10, 7, 18), { subtotal: 70, gst: 12.60, total: 82.60 });
});
test('quotation: zero and omitted tax preserve taxable total', () => {
  assert.deepEqual(quotationLineTotals(2, 12.5), { subtotal: 25, gst: 0, total: 25 });
  assert.deepEqual(quotationLineTotals(2, 12.5, 0), { subtotal: 25, gst: 0, total: 25 });
});
test('quotation: round each taxable and inclusive line before summing', () => {
  const lines = [quotationLineTotals(1, 0.335, 18), quotationLineTotals(1, 0.335, 18)];
  assert.deepEqual(lines[0], { subtotal: 0.34, gst: 0.06, total: 0.40 });
  assert.deepEqual(sumQuotationTotals(lines), { subtotal: 0.68, gst: 0.12, total: 0.80 });
});
test('quotation: mixed GST rates, fractional quantities, empty list', () => {
  assert.deepEqual(sumQuotationTotals([
    quotationLineTotals(10, 7, 18), quotationLineTotals(2.5, 4, 5), quotationLineTotals(1, 2, 0),
  ]), { subtotal: 82, gst: 13.10, total: 95.10 });
  assert.deepEqual(sumQuotationTotals([]), { subtotal: 0, gst: 0, total: 0 });
});
test('storage: normalize whitespace, wrapping quotes and trailing slash', () => {
  assert.equal(normalizeStorageUrl('  "https://example.supabase.co/"  '), 'https://example.supabase.co');
  assert.equal(normalizeStorageUrl(" 'https://example.supabase.co' "), 'https://example.supabase.co');
  assert.equal(normalizeStorageUrl('http://127.0.0.1:54321'), 'http://127.0.0.1:54321');
});
test('storage: reject missing, malformed, dashboard and non-origin URLs without echoing values', () => {
  for (const value of [undefined, '', 'example.supabase.co', 'https://supabase.com/dashboard/project/example',
    'https://supabase.com', 'postgresql://admin:secret@example.test/db', 'http://example.supabase.co',
    'https://user:secret@example.test', 'https://example.supabase.co/path',
    'https://example.supabase.co/?secret=x', 'https://example.supabase.co/#token']) {
    assert.throws(() => normalizeStorageUrl(value), { message: /^Supabase Storage URL (?:is not configured|must be a valid project origin)$/ });
  }
});
