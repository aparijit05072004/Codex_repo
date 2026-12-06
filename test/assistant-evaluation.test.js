'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {answer, operatingPoint} = require('../lib/assistant');
const {calibrate, evaluate, verifySplits} = require('../tools/evaluate-assistant');
const {date, ledger, heldout} = require('../tools/assistant-cases');

test('assistant calibration uses separate questions and reproduces the deployed thresholds', () => {
  verifySplits();
  const {policy, result} = calibrate();
  assert.deepEqual(policy, operatingPoint);
  assert.equal(result.correct, result.total);
});

test('frozen shop questions meet the recorded coverage and financial correctness floor', () => {
  const result = evaluate(heldout, operatingPoint);
  assert.equal(result.wrongAnswers, 0, JSON.stringify(result.misses));
  assert.ok(result.correct >= 15, JSON.stringify(result.misses));
  assert.equal(result.correctClarifications, 6);
});

test('the same assistant question follows a changed ledger and preserves unknown invoice balances', () => {
  const db = structuredClone(ledger);
  db.orders[0].total += 50;
  assert.equal(answer(db, 'sales today', date).summary.billed, 855);
  const {rows, summary} = answer(db, 'unpaid invoices', date);
  assert.deepEqual(rows.map(row => row.outstanding), [650, null]);
  assert.equal(summary.historicalUnknown, 1);
});
