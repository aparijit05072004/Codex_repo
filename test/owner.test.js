const test = require('node:test');
const assert = require('node:assert/strict');
const {answer} = require('../lib/assistant');
const {recordExpense} = require('../lib/owner');
const resolveQuestion = require('../public/js/followup');

const now = '06/12/2026';
test('follow-ups retain payment and category filters and refer to the visible invoice page', () => {
  assert.equal(resolveQuestion('what about yesterday?', {intent:'collections'}, 'UPI collections today', []), 'UPI collections yesterday');
  assert.equal(resolveQuestion('today', {intent:'expenses'}, 'Rent expenses 2026-12-05', []), 'Rent expenses today');
  assert.equal(resolveQuestion('open the second invoice', {intent:'sales'}, 'Sales all time', [{invoice:1021},{invoice:1022}]), 'invoice #1022');
  assert.throws(() => resolveQuestion('open the third invoice', null, '', []), /Choose an invoice/);
});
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
test('owner phrasing maps to the expected report, and chat or other topics get no figures', () => {
  const db = fixture();
  for (const [q, intent] of [
    ['count completed orders today','sales'], ['money collected today','collections'],
    ['which invoices are unpaid','unpaid'], ['my expenses yesterday','expenses'],
    ['customer khata balances','debtors'], ['open order #7','invoice'],
    ['write a poem','unsupported'], ['hello','help']
  ]) assert.equal(answer(db, q, now).intent, intent, q);
});

test('forecast withholds scarce history and predicts held-out linear weekly sales', () => {
  const db = {orders:[], products:[{id:1,sku:'GRAIN',name:'Rice'}]};
  assert.match(answer(db,'forecast GRAIN',now).note,/needs 26 weeks/);
  const end = Date.parse('2026-12-06');
  for (let i=0; i<26; i++) {
    db.orders.push({status:'completed',date:new Date(end-(26-i)*7*86400000).toISOString().slice(0,10),items:[{id:1,qty:5+i}]});
  }
  const result = answer(db,'forecast GRAIN next week',now);
  assert.equal(result.summary.estimatedUnits,31);
  assert.equal(result.rows[0].testErrorUnits,0);
  assert.equal(result.rows[0].baselineErrorUnits,1);
  // Flat weekly sales let the baseline predict perfectly. A tied model must abstain.
  for (const order of db.orders) order.items[0].qty = 8;
  const tied = answer(db,'forecast Rice',now);
  assert.deepEqual(tied.summary,{});
  assert.match(tied.note,/withheld/);
});
