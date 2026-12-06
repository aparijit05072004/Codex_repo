'use strict';
// Shop arithmetic in plain words: percentages, GST, discounts, margin and
// markup, quantity times price, and simple sums. Nothing is evaluated as code:
// the question is read into numbers and operators and computed here.
const {normalize, Clarify} = require('./understand');

const NUMBER = '(\\d+(?:\\.\\d+)?)';
const PERCENT = new RegExp(NUMBER + '\\s*(?:%|percent\\b|per cent\\b|pc\\b|parsent\\b|percentage\\b)');
const round2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
const show = x => round2(x).toLocaleString('en-IN', {maximumFractionDigits: 2});
const money = x => '₹' + round2(x).toLocaleString('en-IN', {minimumFractionDigits: Number.isInteger(round2(x)) ? 0 : 2, maximumFractionDigits: 2});

function clean(text) {
  return normalize(text)
    .replace(/(\d),(?=\d)/g, '$1')
    .replace(/₹\s*/g, ' ')
    .replace(/\b(?:rs\.?|inr|rupees?|rupaye|rupiya|taka|tk)\b/g, ' ')
    .replace(/(\d)\s*(?:k)\b/g, '$1000')
    .replace(/\s+/g, ' ').trim();
}

function numbersIn(q) {
  const out = [];
  const re = /\d+(?:\.\d+)?/g;
  let m;
  while ((m = re.exec(q))) out.push({value: Number(m[0]), at: m.index, end: m.index + m[0].length});
  return out;
}

function result(title, say, rows) {
  return {intent: 'calculate', title, say, summary: {result: rows[rows.length - 1].value}, rows: rows.map(r => ({step: r.step, value: round2(r.value)}))};
}

// Percent questions where one number is a rate and the other an amount
function percentages(q, nums) {
  const pm = q.match(PERCENT);
  if (!pm || nums.length !== 2) return null;
  const rate = Number(pm[1]);
  const rateAt = q.indexOf(pm[0]);
  const amount = nums.find(n => n.at !== rateAt).value;
  if (/\b(?:gst|tax|vat|kar)\b/.test(q)) {
    if (/\b(?:incl|inclusive|including|included|shamil|soho|shoho)\b/.test(q)) {
      const base = amount / (1 + rate / 100);
      return result('GST included in a price', 'A price of ' + money(amount) + ' that already includes ' + show(rate) + '% GST is ' + money(base) + ' before tax and ' + money(amount - base) + ' of GST.',
        [{step: 'Price with GST', value: amount}, {step: 'Price before GST', value: base}, {step: 'GST inside the price', value: amount - base}]);
    }
    const tax = amount * rate / 100;
    return result('GST on an amount', show(rate) + '% GST on ' + money(amount) + ' is ' + money(tax) + ', so the bill becomes ' + money(amount + tax) + '. Split equally, that is ' + money(tax / 2) + ' CGST and ' + money(tax / 2) + ' SGST.',
      [{step: 'Amount before GST', value: amount}, {step: 'GST at ' + show(rate) + '%', value: tax}, {step: 'Total with GST', value: amount + tax}]);
  }
  if (/\b(?:discount|off|chhoot|chhut|chut|chhar|chad|kam|less|sale)\b/.test(q)) {
    const cut = amount * rate / 100;
    return result('Price after discount', show(rate) + '% off ' + money(amount) + ' takes away ' + money(cut) + '. The customer pays ' + money(amount - cut) + '.',
      [{step: 'Original price', value: amount}, {step: 'Discount at ' + show(rate) + '%', value: cut}, {step: 'Price after discount', value: amount - cut}]);
  }
  if (/\b(?:increase|increased|more|badhao|badha|barao|add|plus|markup|upar)\b/.test(q)) {
    const up = amount * rate / 100;
    return result('Increase by a percentage', money(amount) + ' increased by ' + show(rate) + '% is ' + money(amount + up) + '.',
      [{step: 'Starting amount', value: amount}, {step: 'Increase at ' + show(rate) + '%', value: up}, {step: 'New amount', value: amount + up}]);
  }
  const part = amount * rate / 100;
  return result('Percentage of an amount', show(rate) + '% of ' + show(amount) + ' is ' + show(part) + '.',
    [{step: 'Amount', value: amount}, {step: show(rate) + '% of it', value: part}]);
}

// Bought at one price and sold at another
const BUY = /\b(?:buy|bought|buying|cost|costs|cp|purchase|purchased|kharida|kharidi|kharid|kinlam|kini|kinechi|kena|lagat)\b/;
const SELL = /\b(?:sell|sold|selling|sp|price|mrp|becha|bechi|bechta|bechlam|bechi|bikri|bechbo|bechne)\b/;
function margin(q, nums) {
  if (nums.length !== 2 || !BUY.test(q) || !SELL.test(q)) return null;
  const buyAt = q.search(BUY), sellAt = q.search(SELL);
  const nearest = at => nums.slice().sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0];
  let cost = nearest(buyAt), price = nearest(sellAt);
  if (cost === price) [cost, price] = buyAt < sellAt ? nums : [nums[1], nums[0]];
  cost = cost.value; price = price.value;
  if (!price) throw new Clarify('The selling price must be more than zero.');
  const profit = price - cost;
  const word = profit >= 0 ? 'profit' : 'loss';
  return {intent: 'calculate', title: 'Margin and markup',
    say: 'Buying at ' + money(cost) + ' and selling at ' + money(price) + ' gives a ' + word + ' of ' + money(Math.abs(profit)) + ' on each unit. ' +
      'That is a ' + show(profit / price * 100) + '% margin on the selling price' + (cost ? ' and a ' + show(profit / cost * 100) + '% markup on cost.' : '.'),
    summary: {result: round2(profit)},
    rows: [{step: 'Cost price', value: cost}, {step: 'Selling price', value: price}, {step: profit >= 0 ? 'Profit per unit' : 'Loss per unit', value: round2(Math.abs(profit))},
      {step: 'Margin on selling price (%)', value: round2(profit / price * 100)}].concat(cost ? [{step: 'Markup on cost (%)', value: round2(profit / cost * 100)}] : [])};
}

// Two numbers joined by a word such as "plus", "guna" or "divided by"
const WORD_OPS = [
  ['+', /\b(?:plus|add|added|sum|total of|jodo|jod|jog|jor|yog)\b/],
  ['-', /\b(?:minus|subtract|subtracted|less|take away|ghatao|ghata|biyog|bad|baad)\b/],
  ['*', /\b(?:times|multiply|multiplied|into|guna|gun|gunon|each|at|per piece|x)\b/],
  ['/', /\b(?:divide|divided|divided by|over|bhag|bhaag|split)\b/]
];
function wordOperation(q, nums) {
  if (nums.length !== 2) return null;
  const found = WORD_OPS.filter(([, re]) => re.test(q));
  if (found.length !== 1) return null;
  const op = found[0][0];
  let [a, b] = nums.map(n => n.value);
  // "subtract 5 from 20", "20 me se 5 ghatao", "20 theke 5 biyog"
  if (op === '-' && /\bsubtract\b.*\bfrom\b/.test(q)) [a, b] = [b, a];
  return compute(a, op, b);
}

function compute(a, op, b) {
  if (op === '/' && b === 0) throw new Clarify('A number cannot be divided by zero.');
  const value = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : a / b;
  const sign = {'+': '+', '-': '−', '*': '×', '/': '÷'}[op];
  return result('Calculation', show(a) + ' ' + sign + ' ' + show(b) + ' = ' + show(value) + '.', [{step: show(a) + ' ' + sign + ' ' + show(b), value}]);
}

// Written expressions such as "(250 + 120) * 3" or "1200/4"
function expression(q) {
  const src = q.replace(/\s+/g, '').replace(/[x×]/g, '*').replace(/÷/g, '/').replace(/[=?]+$/, '');
  if (!/^[\d.+\-*/()%]+$/.test(src) || !/\d[+\-*/%]|\)[+\-*/]/.test(src) || src.length > 120) return null;
  let i = 0;
  const peek = () => src[i];
  function num() {
    if (peek() === '(') { i++; const v = sum(); if (src[i++] !== ')') throw new Clarify('Check the brackets in the calculation.'); return v; }
    if (peek() === '-') { i++; return -num(); }
    const m = /^\d+(?:\.\d+)?/.exec(src.slice(i));
    if (!m) throw new Clarify('I could not read that calculation. Try “250 + 120” or “18% of 2400”.');
    i += m[0].length;
    if (peek() === '%') { i++; return Number(m[0]) / 100; }
    return Number(m[0]);
  }
  function product() {
    let v = num();
    while (peek() === '*' || peek() === '/') {
      const op = src[i++], r = num();
      if (op === '/' && r === 0) throw new Clarify('A number cannot be divided by zero.');
      v = op === '*' ? v * r : v / r;
    }
    return v;
  }
  function sum() {
    let v = product();
    while (peek() === '+' || peek() === '-') { const op = src[i++]; const r = product(); v = op === '+' ? v + r : v - r; }
    return v;
  }
  const value = sum();
  if (i !== src.length || !Number.isFinite(value)) throw new Clarify('I could not read that calculation. Try “250 + 120” or “18% of 2400”.');
  return result('Calculation', src.replace(/\*/g, ' × ').replace(/\//g, ' ÷ ').replace(/\+/g, ' + ').replace(/(\d)-/g, '$1 − ') + ' = ' + show(value) + '.',
    [{step: src, value}]);
}

function calculate(text) {
  const q = clean(text);
  const nums = numbersIn(q);
  if (!nums.length) throw new Clarify('Give me the numbers to work with, for example “18% GST on 2400” or “12 packets at 35 each”.');
  const answer = expression(q.replace(/^(?:what is|whats|calculate|calc|kitna|koto)\s+/, '').replace(/\s+(?:kitna|koto|hoga|hobe|is|equals)$/, '')) ||
    percentages(q, nums) || margin(q, nums) || wordOperation(q, nums);
  if (answer) return answer;
  throw new Clarify('I could not work out that calculation. Try “18% GST on 2400”, “10% off 1500”, “bought at 80, sold at 100” or “12 x 35”.');
}

module.exports = {calculate};
