'use strict';

const assert = require('node:assert/strict');
const {isDeepStrictEqual} = require('node:util');
const {answer, operatingPoint, trainingQuestions} = require('../lib/assistant');
const {date, ledger, expected, validation, heldout} = require('./assistant-cases');

function verifySplits() {
  const seen = new Set();
  for (const question of [...trainingQuestions, ...validation.map(row => row[0]), ...heldout.map(row => row[0])]) {
    const key = question.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
    assert.ok(!seen.has(key), 'Duplicate question: ' + question);
    seen.add(key);
  }
}

function evaluate(cases, policy) {
  const misses = [];
  let wrongAnswers = 0;
  let correctClarifications = 0;
  for (const [question, target] of cases) {
    assert.ok(Object.hasOwn(expected, target), target);
    const desired = expected[target];
    let actual;
    try {
      actual = answer(ledger, question, date, policy);
    } catch (error) {
      // Only a user-facing clarification counts. A crashed report fails the run.
      if (!/^(Try “|I could not identify|I can look up|Use an existing|Choose today|Specify an existing|Use one valid|Customer balances are available)/.test(error.message)) throw error;
      if (desired) misses.push({question, target, actual: error.message});
      else correctClarifications++;
      continue;
    }
    const evidence = actual.rows.map(row => row.invoice ?? row.description ?? row.customer);
    const observed = [actual.intent, actual.summary, evidence];
    if (actual.payments) observed.push(actual.payments);
    if (!isDeepStrictEqual(observed, desired)) {
      wrongAnswers++;
      misses.push({question, target, actual: observed});
    }
  }
  return {total: cases.length, correct: cases.length - misses.length, correctClarifications, wrongAnswers, misses};
}

function calibrate() {
  // Prefer fewer incorrect financial answers, then more exact outcomes.
  // Keep the original operating point on a tie.
  let best;
  for (const minimum of [0.24, 0.32, 0.40]) {
    for (const margin of [0.055, 0.09, 0.13]) {
      const policy = {minimum, margin};
      const result = evaluate(validation, policy);
      if (!best || result.wrongAnswers < best.result.wrongAnswers ||
          (result.wrongAnswers === best.result.wrongAnswers && result.correct > best.result.correct)) {
        best = {policy, result};
      }
    }
  }
  return best;
}

if (require.main === module) {
  verifySplits();
  const phase = process.argv[2];
  if (phase === 'validate') {
    console.log(JSON.stringify({training: trainingQuestions.length, ...calibrate()}, null, 2));
  } else if (phase === 'test') {
    console.log(JSON.stringify({policy: operatingPoint, ...evaluate(heldout, operatingPoint)}, null, 2));
  } else {
    throw Error('Use node tools/evaluate-assistant.js validate or test.');
  }
}

module.exports = {evaluate, verifySplits, calibrate};
