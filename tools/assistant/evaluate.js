'use strict';
// Measures the shop assistant.
//   node tools/assistant/evaluate.js
// 1. Intent accuracy of an evaluation model trained like the shipped model but
//    without any sentence that contains a validation or test question.
// 2. Out-of-scope behaviour on held-out CLINC150 questions (CC BY 3.0).
// 3. End-to-end exactness: the shipped assistant answers questions about a
//    fictional ledger and every figure is compared with a hand-worked value.
const {isDeepStrictEqual} = require('node:util');
const {corpus, train, LABELS} = require('./train');
const {rank} = require('../../lib/classifier');
const {answer, policy} = require('../../lib/assistant');
const questions = require('./questions');
const clinc = require('../../data/training/clinc150-subset.json');
const {date, ledger, expected, cases} = require('../assistant-cases');

const NOT_ANSWERED = new Set(['clarify', 'unsupported', 'help']);
const flatten = split => Object.entries(split).flatMap(([intent, texts]) => texts.map(text => [text, intent]));
const pct = (a, b) => Math.round(1000 * a / b) / 10;

// A question is handled correctly when the intent matches. An out-of-scope
// question is also handled correctly when the assistant asks instead.
function scoreIntents(model, set) {
  let correct = 0, wrong = 0, asked = 0;
  const confusion = {};
  for (const [text, want] of set) {
    const top = rank(model, text, questions.shop)[0];
    const got = top.p < policy.threshold ? 'clarify' : top.intent;
    const ok = got === want || (want === 'unsupported' && got === 'clarify');
    if (ok) correct++; else if (got === 'clarify') asked++; else wrong++;
    (confusion[want] = confusion[want] || {})[got] = (confusion[want][got] || 0) + 1;
  }
  const perIntent = {};
  for (const label of LABELS) {
    const tp = (confusion[label] || {})[label] || 0;
    const support = Object.values(confusion[label] || {}).reduce((a, b) => a + b, 0);
    const predicted = Object.values(confusion).reduce((a, row) => a + (row[label] || 0), 0);
    if (!support) continue;
    const precision = predicted ? tp / predicted : 0, recall = tp / support;
    perIntent[label] = {support, precision: pct(tp, predicted || 1), recall: pct(tp, support),
      f1: precision + recall ? Math.round(2000 * precision * recall / (precision + recall)) / 10 : 0};
  }
  const f1s = Object.values(perIntent).map(r => r.f1);
  return {questions: set.length, accuracy: pct(correct, set.length), wrongIntent: wrong, askedInstead: asked,
    macroF1: Math.round(10 * f1s.reduce((a, b) => a + b, 0) / f1s.length) / 10, perIntent};
}

function evidence(r) {
  return r.rows.map(row => row.invoice ?? row.ref ?? row.description ?? row.customer ?? row.product ?? row.source ?? row.step);
}
function endToEnd() {
  let exact = 0, wrongAnswers = 0, missedAnswers = 0, declinedCorrectly = 0;
  const misses = [];
  for (const [question, key] of cases) {
    if (!Object.hasOwn(expected, key)) throw Error('Unknown expectation ' + key);
    const want = expected[key];
    const r = answer(structuredClone(ledger), question, date);
    if (!want) {
      if (NOT_ANSWERED.has(r.intent)) { exact++; declinedCorrectly++; } else { wrongAnswers++; misses.push({question, want: 'decline', got: r.intent, say: r.say}); }
      continue;
    }
    const observed = [r.intent, r.summary, evidence(r)];
    if (want[3]) observed.push(r.payments);
    if (isDeepStrictEqual(observed, want)) exact++;
    else if (NOT_ANSWERED.has(r.intent)) { missedAnswers++; misses.push({question, want: key, got: r.intent, say: r.say}); }
    else { wrongAnswers++; misses.push({question, want: key, got: r.intent, summary: r.summary}); }
  }
  return {questions: cases.length, exact, wrongAnswers, missedAnswers, declinedCorrectly, misses};
}

function evaluate() {
  const rows = corpus({includeEvaluation: false});
  const model = train(rows);
  return {
    policy,
    evaluationModel: {trainingSentences: rows.length, removedBecauseTheyContainAnEvaluationQuestion: rows.removed},
    validation: scoreIntents(model, questions.validation),
    test: scoreIntents(model, questions.test),
    clincValidation: scoreIntents(model, flatten(clinc.validation)),
    clincTest: scoreIntents(model, flatten(clinc.test)),
    endToEnd: endToEnd()
  };
}

if (require.main === module) {
  const result = evaluate();
  const brief = ({perIntent, ...rest}) => rest;
  const detail = process.argv.includes('--per-intent');
  for (const k of ['validation', 'test', 'clincValidation', 'clincTest']) if (!detail) result[k] = brief(result[k]);
  console.log(JSON.stringify(result, null, 2));
}

module.exports = {evaluate, endToEnd, scoreIntents};
