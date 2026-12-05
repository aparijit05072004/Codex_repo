const test = require('node:test');
const assert = require('node:assert/strict');
const {answer, infer} = require('../lib/assistant');
const {recordExpense} = require('../lib/owner');

const now = '06/12/2026';
function fixture() {
  return {
    orders: [
      {id: 7, date: '05/12/2026', paymentMode: 'khata', total: 1000, tax: 100, status: 'completed', paidPaise: 40000},
      {id: 8, date: now, paymentMode: 'khata', total: 300, status: 'pending'},
      {id: 9, date: now, paymentMode: 'cash', total: 150, status: 'cancelled'}
    ],
    settlements: [{orderId: 7, date: now, amount: 400, mode: 'upi'}], customers: []
  };
}
test('shop day separates completed sales, collections and outstanding invoices', () => {
  const db = fixture();
  assert.equal(answer(db, 'sales today', now).summary.billed, 0);
  assert.equal(answer(db, 'sales yesterday', now).summary.billed, 1000);
  assert.equal(answer(db, 'payments received today', now).summary.received, 400);
  assert.equal(answer(db, 'orders done but not paid', now).rows[0].outstanding, 600);
  delete db.orders[0].paidPaise;
  assert.equal(answer(db, 'unpaid bills', now).summary.historicalUnknown, 1);
});
test('expense retries deduplicate and preserve paise and reporting date', () => {
  const db = fixture();
  const entry = {requestId:'1234-5678', amount:'83.08', date:'2026-12-06', category:'Supplies', description:'Paper'};
  recordExpense(db, entry); recordExpense(db, entry);
  assert.deepEqual(answer(db, 'expenses today', now).summary, {entries:1, spent:83.08});
  assert.throws(() => recordExpense(db, {...entry, amount:-1}));
  assert.throws(() => recordExpense(db, {...entry, date:'2026-02-31'}));
});
test('unseen owner phrasing maps to the expected report or clarification', () => {
  for (const [q, intent] of [
    ['count completed orders today','sales'], ['money collected today','collections'],
    ['which invoices are unpaid','unpaid'], ['my expenses yesterday','expenses'],
    ['customer khata balances','debtors'], ['open order #1004','invoice'],
    ['write a poem',null], ['hello',null]
  ]) assert.equal(infer(q), intent, q);
});
