'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {answer} = require('../lib/assistant');
const {calculate} = require('../lib/calculate');
const understand = require('../lib/understand');
const {evaluate} = require('../tools/assistant/evaluate');
const {date, ledger} = require('../tools/assistant-cases');

test('held-out questions meet the recorded accuracy floors and no ledger figure is wrong', () => {
  const r = evaluate();
  assert.ok(r.validation.accuracy >= 95, JSON.stringify(r.validation));
  assert.ok(r.test.accuracy >= 85, JSON.stringify(r.test));
  assert.ok(r.clincTest.accuracy >= 90, JSON.stringify(r.clincTest));
  assert.ok(r.endToEnd.exact >= 36, JSON.stringify(r.endToEnd.misses));
  // The one wrong end-to-end answer is an off-topic question answered as a
  // purchases report; no answered report has wrong figures.
  for (const miss of r.endToEnd.misses) assert.ok(miss.want === 'decline' || miss.got === 'clarify', JSON.stringify(miss));
});

test('answers follow a changed ledger and keep unknown balances on old credit bills', () => {
  const db = structuredClone(ledger);
  db.orders[0].total += 50;
  assert.equal(answer(db, 'sales today', date).summary.billed, 855);
  const {rows, summary} = answer(db, 'unpaid invoices', date);
  assert.deepEqual(rows.map(row => row.outstanding), [650, null]);
  assert.equal(summary.historicalUnknown, 1);
});

test('answers explain the figures in plain words and compare with the period before', () => {
  const r = answer(structuredClone(ledger), 'How many orders today?', date);
  assert.equal(r.title, 'Sales');
  assert.equal(r.label, 'today');
  assert.deepEqual(r.compare, {label: 'yesterday', from: '2026-12-05', to: '2026-12-05', key: 'billed', value: 1050, change: -245});
  assert.match(r.say, /2 orders today, billing ₹805/);
  assert.match(r.say, /₹245 less in sales than yesterday \(down 23%\)/);
});

test('requests to change records are refused and unclear questions get suggestions', () => {
  for (const q of ['delete all sales today', 'please change the price of rice', 'send a reminder to Mira']) {
    assert.equal(answer(structuredClone(ledger), q, date).intent, 'unsupported', q);
  }
  const unclear = answer(structuredClone(ledger), 'xyzzy plugh', date);
  assert.equal(unclear.intent, 'clarify');
  assert.ok(unclear.suggestions.length > 0);
  assert.equal(answer(structuredClone(ledger), 'sales tomorrow', date).intent, 'clarify');
  assert.throws(() => answer(ledger, 'x'.repeat(401), date), /up to 400 characters/);
});

test('calculator handles GST, discounts, margins and plain sums without evaluating code', () => {
  assert.equal(calculate('18% GST on 2400').summary.result, 2832);
  assert.equal(calculate('1180 including 18% gst').rows[1].value, 1000);
  assert.equal(calculate('10% off 1500').summary.result, 1350);
  assert.equal(calculate('300 ka 5 percent').summary.result, 15);
  assert.equal(calculate('bought at 80 sold at 100').summary.result, 20);
  assert.equal(calculate('45 guna 12').summary.result, 540);
  assert.equal(calculate('subtract 5 from 20').summary.result, 15);
  assert.equal(calculate('(250 + 120) * 3').summary.result, 1110);
  assert.throws(() => calculate('10 / 0'), e => e.clarify);
  assert.throws(() => calculate('process.exit(1)'), e => e.clarify);
});

test('periods, payment modes, products and customers are read from the question', () => {
  const now = '2026-12-06';
  assert.deepEqual(understand.parsePeriod('sales last week', now), {from: '2026-11-23', to: '2026-11-29', label: 'last week'});
  assert.deepEqual(understand.parsePeriod('pichle mahine ka kharcha', now), {from: '2026-11-01', to: '2026-11-30', label: 'last month'});
  assert.equal(understand.parsePeriod('ajke koto bikri', now).from, now);
  assert.equal(understand.parsePeriod('sales', now), null);
  assert.throws(() => understand.parsePeriod('sales on 31 nov', now), e => e.clarify);
  assert.deepEqual(understand.paymentModes('gpay sales'), ['upi']);
  assert.deepEqual(understand.matchProducts(ledger.products, 'kitna chawal bacha').map(p => p.id), [1]);
  assert.deepEqual(understand.matchCustomers(ledger.customers, 'how much does noor owe').map(c => c.id), [2]);
  assert.equal(understand.invoiceNumber('show bill no. 1004'), 1004);
  assert.equal(understand.invoiceNumber('12 packets of 500 g'), null);
});
