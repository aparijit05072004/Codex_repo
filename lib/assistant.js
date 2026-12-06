'use strict';

const {report} = require('./owner');
const {forecast} = require('./forecast');

// Small supervised intent retriever. The model sees question words only.
const examples = {
  sales: ['sales', 'how much did we sell', 'how many orders were completed', 'count the orders', 'show billed sales', 'total sales and invoices', 'aaj ki bikri kitni hui', 'list completed orders', 'sales done today'],
  collections: ['collections', 'how much money came in', 'show payments received', 'cash collected and repayments', 'how much did we collect', 'kitna paisa mila'],
  unpaid: ['unpaid', 'orders done but not paid', 'show unpaid invoices', 'which bills are still unpaid', 'partially paid orders', 'list outstanding invoices', 'udhaar ke bill'],
  expenses: ['expenses', 'how much did i spend', 'list shop expenses', 'what did we spend on', 'show outgoing expenses', 'shop ka kharcha'],
  debtors: ['debtors', 'who owes me money', 'customer balances', 'which customers owe the most', 'total khata outstanding', 'kitna udhaar baaki hai'],
  invoice: ['invoice details', 'open invoice', 'show me invoice number', 'payment details for order', 'look up invoice']
};

const stop = new Set('a an the did do we i me my to of are is were for and how much show list today yesterday all time last days this month aaj'.split(' '));
function tokens(q) {
  const stems = {collected:'collect', collections:'collect', collection:'collect', bills:'bill', invoices:'invoice', orders:'order'};
  return [...new Set((q.toLowerCase().match(/[a-z]+/g) || []).filter(w => !stop.has(w)).map(w => stems[w] || w))];
}
const training = Object.entries(examples).flatMap(([intent, phrases]) => phrases.map(p => ({intent, words: tokens(p)})));
const weights = new Map();
for (const row of training) for (const word of row.words) weights.set(word, 1 + (weights.get(word) || 0));
for (const [word, count] of weights) weights.set(word, 1 + Math.log(training.length / count));
const operatingPoint = Object.freeze({minimum: 0.24, margin: 0.055});
function infer(query, policy = operatingPoint) {
  if (/\b(?:invoice|order)\s*(?:number\s*)?#?\s*\d+\b|#\d+/.test(query)) return 'invoice';
  const words = tokens(query);
  const scores = {};
  for (const row of training) {
    const union = new Set([...words, ...row.words]);
    let common = 0, total = 0;
    for (const w of union) {
      const weight = weights.get(w) || 2;
      total += weight;
      if (words.includes(w) && row.words.includes(w)) common += weight;
    }
    scores[row.intent] = Math.max(scores[row.intent] || 0, total ? common / total : 0);
  }
  const sorted = Object.entries(scores).sort((a,b) => b[1]-a[1]);
  return sorted[0][1] >= policy.minimum && sorted[0][1]-sorted[1][1] >= policy.margin ? sorted[0][0] : null;
}

function answer(db, input, now, policy = operatingPoint) {
  if (typeof input !== 'string' || input.length > 400) throw Error('Enter a question of up to 400 characters.');
  const query = input.toLowerCase().trim();
  if (/^(forecast|predict)\b/.test(query)) {
    const term = query.replace(/^(forecast|predict)\s*/, '').replace(/\s+(for )?next week[?.!]?$/, '').trim();
    const products = (db.products || []).filter(p => (p.sku || '').toLowerCase() === term || p.name.toLowerCase() === term);
    if (products.length !== 1) throw Error('Enter “forecast” followed by an exact catalog SKU or product name.');
    return forecast(db,products[0],now);
  }
  if (/\b(delete|change|record|cancel|update|send|profit|margin|excluding|except)\b/.test(query)) {
    throw Error('I can look up sales, collections, outstanding invoices, expenses and customer balances.');
  }
  const categories = (db.expenses || []).map(e => e.category.toLowerCase());
  const category = categories.find(c => query.includes(c));
  const normalized = category ? query.replace(category,'') : query;
  const intent = infer(normalized, policy);
  if (!intent) throw Error('Try “sales today”, “collections today”, “unpaid invoices”, “expenses this month” or an invoice number.');
  const extra = new Set('please shop details summary date during yesterday cash upi khata complete completed many any only paid unpaid done mei hai by on spend expense expenses from tell number ever what was ka ki in give get have has been so far'.split(' '));
  if (tokens(normalized).some(word => !weights.has(word) && !extra.has(word))) {
    throw Error('I could not identify every filter. Choose a suggested report, a saved expense category, or one date.');
  }
  if (intent === 'expenses' && /\bon\s+[a-z]+\s*$/.test(query) && !category && !/today|yesterday/.test(query)) {
    throw Error('Use an existing expense category or ask for all expenses.');
  }
  return report(db, intent, query, now);
}
module.exports = {answer, infer, operatingPoint, trainingQuestions: Object.freeze(Object.values(examples).flat())};
