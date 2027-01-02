import assert from 'node:assert/strict';
import test from 'node:test';
import { INDIAN_STATES, gstLocation, stateOfGstin } from '../../lib/states.ts';

test('36 states and territories, each code and name once', () => {
  assert.equal(INDIAN_STATES.length, 36);
  assert.equal(new Set(INDIAN_STATES.flat()).size, 72);
});
test('a GSTIN names its state', () => {
  assert.equal(stateOfGstin('27AAAAA0000A1Z5'), 'Maharashtra');
  assert.equal(stateOfGstin('27AAAAA'), null);
});
test('company GST location', () => {
  assert.deepEqual(gstLocation({ state: 'uttar pradesh' }), { state: 'Uttar Pradesh', gstin: null });
  assert.match(gstLocation({ state: 'UP' }).error, /Select the state/);
  assert.match(gstLocation({ state: 'Delhi', gstin: '27AAAAA0000A1Z5' }).error, /belongs to Maharashtra/);
  assert.match(gstLocation({ state: 'Delhi', gstin: '12345' }).error, /not valid/);
});
