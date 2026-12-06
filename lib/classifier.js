'use strict';
// Intent classifier: multinomial logistic regression over word, word-pair and
// character n-gram features. Weights are trained by tools/assistant/train.js.
const {maskEntities, features} = require('./understand');

const cache = new WeakMap();
function index(model) {
  if (!cache.has(model)) {
    const table = new Map();
    for (const [feature, pairs] of Object.entries(model.weights)) table.set(feature, pairs);
    cache.set(model, table);
  }
  return cache.get(model);
}

// Probabilities for every intent, highest first
function rank(model, text, db) {
  const masked = maskEntities(text, db);
  const table = index(model);
  const scores = model.bias.slice();
  for (const f of features(masked)) {
    const pairs = table.get(f);
    if (pairs) for (let i = 0; i < pairs.length; i += 2) scores[pairs[i]] += pairs[i + 1];
  }
  const top = Math.max(...scores);
  const exp = scores.map(s => Math.exp(s - top));
  const total = exp.reduce((a, b) => a + b, 0);
  return exp.map((e, i) => ({intent: model.labels[i], p: e / total})).sort((a, b) => b.p - a.p);
}

module.exports = {rank};
