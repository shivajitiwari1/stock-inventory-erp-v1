// Run: node --test tests/unit/money-gst.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const asModule = (src) => import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(src)).toString('base64'));
const money = await asModule(read('lib/money.ts'));
const gst = await asModule(read('lib/gst.ts'));
const { stockIssueNetOut } = await asModule(read('lib/issueQuantity.ts'));

test('roundMoney half-up rounding and decimal scales', () => {
  assert.equal(money.roundMoney('15.4995'), '15.50');
  assert.equal(money.roundMoney(1.5 * 10.333), '15.50');
  assert.equal(money.roundMoney('10.005'), '10.01');
  assert.equal(money.roundMoney('10.004'), '10.00');
  assert.equal(money.roundMoney('-10.005'), '-10.01');
  assert.equal(money.roundMoney('12.3456', 3), '12.346');
  assert.equal(money.roundMoney('12.3', 4), '12.3000');
  assert.equal(money.roundMoney('12', 0), '12');
  assert.throws(() => money.roundMoney('abc'));
  assert.throws(() => money.roundMoney('1e3'));
});

test('toMinorUnits/fromMinorUnits respect any decimal scale', () => {
  assert.equal(money.toMinorUnits('15.50', 2), 1550n);
  assert.equal(money.toMinorUnits('15.5000', 4), 155000n);
  assert.equal(money.toMinorUnits('1.234', 3), 1234n);
  assert.equal(money.toMinorUnits('12', 0), 12n);
  assert.equal(money.fromMinorUnits(1234n, 3), '1.234');
  assert.equal(money.fromMinorUnits(155000n, 4), '15.5000');
  assert.equal(money.fromMinorUnits(-1550n, 2), '-15.50');
  assert.equal(money.fromMinorUnits(12n, 0), '12');
  assert.throws(() => money.toMinorUnits('1.234', 2));
});

test('mulQtyRate is exact (no float drift) and rounds half-up', () => {
  assert.equal(money.mulQtyRate(3, '0.1'), '0.30');
  assert.equal(money.mulQtyRate('0.1', '0.2'), '0.02');
  assert.equal(money.mulQtyRate(7, '12.50'), '87.50');
  assert.equal(money.mulQtyRate('2.5', '10.005'), '25.01');
  assert.equal(money.mulQtyRate('1.005', '1'), '1.01');
  assert.equal(money.mulQtyRate(1000, '0.005'), '5.00');
  assert.equal(money.mulQtyRate('3', '0.335'), '1.01');
});

test('money arithmetic helpers', () => {
  assert.equal(money.mulMoney('12.50', '3'), '37.50');
  assert.equal(money.percent('1000', '18'), '180.00');
  assert.equal(money.addMoney('0.1', '0.2'), '0.30');
  assert.equal(money.subMoney('10.00', '3.33'), '6.67');
  assert.equal(money.sumMoney(['0.10', '0.20', '0.30']), '0.60');
  assert.equal(money.cmpMoney('1.0', '1.00'), 0);
  assert.equal(money.cmpMoney('1.01', '1.00'), 1);
  assert.equal(money.isZeroMoney('0.00'), true);
  assert.equal(money.minMoney('2', '1'), '1.00');
  assert.equal(money.maxMoney('2', '1'), '2.00');
});

test('gstSplit intra-state halves, UT replaces SGST, inter-state IGST', () => {
  const rate = { ratePercent: '18', taxCategory: 'TAXABLE' };
  const intra = gst.gstSplit({ taxableAmount: '1000', rate, intraState: true });
  assert.equal(intra.supplyType, 'INTRA');
  assert.equal(intra.cgstAmount, '90');
  assert.equal(intra.sgstAmount, '90');
  assert.equal(intra.utgstAmount, '0');
  assert.equal(intra.igstAmount, '0');
  assert.equal(intra.totalTax, '180');
  assert.equal(intra.totalWithTax, '1180');

  const ut = gst.gstSplit({ taxableAmount: '1000', rate, intraState: true, isUnionTerritory: true });
  assert.equal(ut.cgstAmount, '90');
  assert.equal(ut.sgstAmount, '0');
  assert.equal(ut.utgstAmount, '90');
  assert.equal(ut.igstAmount, '0');

  const inter = gst.gstSplit({ taxableAmount: '1000', rate, intraState: false });
  assert.equal(inter.igstAmount, '180');
  assert.equal(inter.cgstAmount, '0');
  assert.equal(inter.sgstAmount, '0');
  assert.equal(inter.totalTax, '180');
});

test('gstSplit never applies tax when place of supply unknown or category non-taxable', () => {
  const unknown = gst.gstSplit({ taxableAmount: '1000', rate: { ratePercent: '18' }, intraState: null });
  assert.equal(unknown.supplyType, 'NONE');
  assert.equal(unknown.totalTax, '0');
  assert.equal(unknown.cgstAmount, '0');
  assert.equal(unknown.igstAmount, '0');
  assert.equal(unknown.category, 'TAXABLE');

  for (const taxCategory of ['NIL_RATED', 'EXEMPT', 'NON_GST']) {
    const s = gst.gstSplit({ taxableAmount: '500', rate: { ratePercent: '18', taxCategory }, intraState: true });
    assert.equal(s.supplyType, 'NONE');
    assert.equal(s.totalTax, '0');
    assert.equal(s.totalWithTax, '500');
    assert.equal(s.category, taxCategory);
  }
});

test('gstSplit odd-paise rounding keeps component sum equal to total tax (4dp storage scale)', () => {
  const sum4 = (...values) => money.fromMinorUnits(values.reduce((s, v) => s + money.toMinorUnits(v, 4), 0n), 4);
  const split = gst.gstSplit({ taxableAmount: '999.99', rate: { ratePercent: '18', taxCategory: 'TAXABLE' }, intraState: true });
  assert.equal(sum4(split.cgstAmount, split.sgstAmount), split.totalTax);
  assert.equal(split.igstAmount, '0');
  assert.equal(sum4(split.cgstAmount, split.sgstAmount, split.utgstAmount, split.igstAmount), split.totalTax);
  const ut = gst.gstSplit({ taxableAmount: '999.99', rate: { ratePercent: '18', taxCategory: 'TAXABLE' }, intraState: true, isUnionTerritory: true });
  assert.equal(ut.sgstAmount, '0');
  assert.equal(sum4(ut.cgstAmount, ut.utgstAmount, ut.sgstAmount, ut.igstAmount), ut.totalTax);
});

test('supplyTypeFor prefers GSTIN state codes then registered states else UNKNOWN', () => {
  assert.equal(gst.supplyTypeFor({ supplierGstin: '27AAPFU0939F1ZV', recipientGstin: '27AAGCB7383J1Z4' }).supplyType, 'INTRA');
  assert.equal(gst.supplyTypeFor({ supplierGstin: '27AAPFU0939F1ZV', recipientGstin: '29AAGCB7383J1Z4' }).supplyType, 'INTER');
  assert.equal(gst.supplyTypeFor({ supplierState: 'Maharashtra', recipientState: 'Maharashtra' }).supplyType, 'INTRA');
  assert.equal(gst.supplyTypeFor({ supplierState: 'Maharashtra', recipientState: 'Karnataka' }).supplyType, 'INTER');
  assert.equal(gst.supplyTypeFor({}).supplyType, 'UNKNOWN');
  assert.equal(gst.supplyTypeFor({ supplierGstin: 'invalid' }).supplyType, 'UNKNOWN');
});

test('issue net-out never counts returns above issued quantity', () => {
  assert.equal(stockIssueNetOut('Issued', 10, 0), 10);
  assert.equal(stockIssueNetOut('Partially Returned', 10, 4), 6);
  assert.equal(stockIssueNetOut('Partially Returned', 10, 15), 0);
  assert.equal(stockIssueNetOut('Fully Returned', 10, 10), 0);
  assert.equal(stockIssueNetOut('Fully Returned', 10, 0), 0);
});
