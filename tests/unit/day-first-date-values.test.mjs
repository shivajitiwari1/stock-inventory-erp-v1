import test from 'node:test';
import assert from 'node:assert/strict';
import { dateInputError, displayDate, isIsoDate, parseDayFirstDate } from '../../lib/dayFirstDate.ts';

test('day-first dates are unambiguous and preserve date-only ISO payload', () => {
  assert.equal(parseDayFirstDate('03/04/2026'), '2026-04-03');
  assert.equal(parseDayFirstDate('03042026'), '2026-04-03');
  assert.equal(displayDate('2026-12-30'), '30/12/2026');
  assert.equal(displayDate('2026-04-03'), '03/04/2026');
  assert.equal(parseDayFirstDate('2026-04-03'), null);
  assert.equal(parseDayFirstDate('12/30/2026'), null);
});

test('calendar validation rejects impossible dates and handles century leap years', () => {
  for (const value of ['2026-02-29', '2026-04-31', '1900-02-29', '2026-00-12', '0000-01-01', '2026-13-01', '2026-01-00']) {
    assert.equal(isIsoDate(value), false, value);
  }
  assert.equal(parseDayFirstDate('29/02/2028'), '2028-02-29');
  assert.equal(isIsoDate('2000-02-29'), true);
  assert.equal(isIsoDate('2400-02-29'), true);
  assert.equal(displayDate('2026-02-29'), '');
});

test('optional empty, required, invalid draft, inclusive min and max are distinguished', () => {
  assert.equal(dateInputError(''), '');
  assert.notEqual(dateInputError('', { required: true }), '');
  for (const text of ['03/', '31/02/2026', '03/04/26', '3/4/2026']) assert.notEqual(dateInputError(text), '');
  const bounds = { min: '2026-04-03', max: '2026-04-05' };
  assert.equal(dateInputError('03/04/2026', bounds), '');
  assert.equal(dateInputError('05/04/2026', bounds), '');
  assert.match(dateInputError('02/04/2026', bounds), /on or after 03\/04\/2026/);
  assert.match(dateInputError('06/04/2026', bounds), /on or before 05\/04\/2026/);
});
