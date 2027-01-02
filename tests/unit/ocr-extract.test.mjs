import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { extractFields } from '../../lib/ocrExtract.mjs';

const value = (text, key) => extractFields(text, 90, []).fields[key]?.value;

test('a document number must contain a digit, so headings are not taken as numbers', () => {
  assert.equal(value('TAX INVOICE\nInvoice No: INV-7788\nInvoice Date: 02/01/2027', 'invoiceNo'), 'INV-7788');
  assert.equal(value('TAX INVOICE\nInvoice Date: 02/01/2027', 'invoiceNo'), undefined);
  assert.equal(value('POWDER COATING\nPO No: PO-00012', 'poNo'), 'PO-00012');
  assert.equal(value('Bill No. 4512', 'invoiceNo'), '4512');
});
test('files loaded by path at runtime are packaged with the OCR functions', () => {
  const config = fs.readFileSync(new URL('../../next.config.ts', import.meta.url), 'utf8');
  for (const name of ['tesseract.js/src', 'pdf.worker.mjs', 'wasm-feature-detect', 'bmp-js', 'zlibjs']) assert.ok(config.includes(name), name);
});
