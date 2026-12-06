'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {runInNewContext} = require('node:vm');
const insights = require('../lib/insights');
const {recordPurchase} = require('../lib/purchases');
const {browserBundle} = require('../tools/pages/build');

const rice = (qty, extra) => Object.assign({id: 1, name: 'Rice', sku: 'RICE', price: 100, qty, cost: 80}, extra);

// Hand-checked shop: two sales on the 6th (one on credit), one uncosted sale on the 5th,
// a cancelled bill, a credit repayment, rent and one supplier bill.
function shop() {
  return {
    products: [
      {id: 1, name: 'Rice', sku: 'RICE', hsn: '1006', price: 100, cost: 80, stock: 10, reserved: 0, reorderLevel: 5},
      {id: 2, name: 'Tea', sku: 'TEA', hsn: '0902', price: 200, stock: 2, reserved: 0, reorderLevel: 5}
    ],
    orders: [
      {id: 1, date: '06/12/2026', customer: 'Walk-in', paymentMode: 'cash', status: 'completed', items: [rice(2)], subtotal: 200, discount: 0, tax: 10, total: 210},
      {id: 2, date: '06/12/2026', customer: 'Mira', customerId: 1, paymentMode: 'khata', status: 'completed', items: [rice(1)], subtotal: 100, discount: 0, tax: 5, total: 105, paidPaise: 5000},
      {id: 3, date: '05/12/2026', customer: 'Walk-in', paymentMode: 'upi', status: 'completed', items: [{id: 2, name: 'Tea', sku: 'TEA', price: 200, qty: 1}], subtotal: 200, discount: 0, tax: 36, total: 236},
      {id: 4, date: '06/12/2026', customer: 'Walk-in', paymentMode: 'cash', status: 'cancelled', items: [rice(1)], subtotal: 100, discount: 0, tax: 5, total: 105}
    ],
    settlements: [{date: '06/12/2026', customerName: 'Mira', amount: 50, mode: 'upi', orderId: 2}],
    expenses: [{date: '2026-12-06', category: 'Rent', description: 'Shop rent', amountPaise: 30000}],
    purchases: [{id: 1, date: '2026-12-06', supplier: 'Shree Traders', mode: 'bank', taxable: 100, gst: 5, total: 105, items: []}],
    customers: [{id: 1, name: 'Mira', openingBalance: 0, totalBilled: 105, totalSettled: 50}]
  };
}

test('a day summary counts every bill, receipt, payment, profit and GST', () => {
  assert.deepEqual(insights.summary(shop(), '2026-12-06', '2026-12-06'), {
    orders: 2, billed: 315, averageBill: 157.5, netSales: 300, discount: 0,
    collected: 260, khataRepayments: 50, expenses: 300, purchases: 105, moneyOut: 405, netCash: -145,
    costOfGoods: 240, grossProfit: 60, netProfit: -240, profitCoverage: 1,
    outputGst: 15, inputGst: 5, gstPayable: 10, receivable: 55
  });
});

test('profit covers only bills with recorded costs and says how many that is', () => {
  const s = insights.summary(shop(), '2026-12-05', '2026-12-06');
  assert.equal(s.orders, 3);
  assert.equal(s.billed, 551);
  assert.equal(s.grossProfit, 60);
  assert.equal(s.profitCoverage, 2 / 3);
  const legacy = shop();
  legacy.orders.forEach(o => o.items.forEach(i => delete i.cost));
  assert.equal(insights.summary(legacy, '2026-12-06', '2026-12-06').grossProfit, null);
});

test('the money book lists receipts and payments newest first, excluding credit and cancelled bills', () => {
  const book = insights.moneyBook(shop(), '', '');
  assert.deepEqual(book.map(e => [e.date, e.direction, e.kind, e.amount]), [
    ['2026-12-06', 'in', 'Sale', 210],
    ['2026-12-06', 'in', 'Khata repayment', 50],
    ['2026-12-06', 'out', 'Stock purchase', 105],
    ['2026-12-06', 'out', 'Expense', 300],
    ['2026-12-05', 'in', 'Sale', 236]
  ]);
});

test('daily series, top products, payment mix and stock alerts', () => {
  const db = shop();
  assert.deepEqual(insights.series(db, '2026-12-05', '2026-12-06'), [
    {date: '2026-12-05', orders: 1, sales: 236, collected: 236, spent: 0},
    {date: '2026-12-06', orders: 2, sales: 315, collected: 260, spent: 405}
  ]);
  assert.deepEqual(insights.topProducts(db, '2026-12-05', '2026-12-06'), [
    {product: 'Rice', sku: 'RICE', units: 3, revenue: 300, profit: 60},
    {product: 'Tea', sku: 'TEA', units: 1, revenue: 200, profit: null}
  ]);
  assert.deepEqual(insights.paymentMix(db, '2026-12-06', '2026-12-06'),
    [{mode: 'cash', billed: 210}, {mode: 'upi', billed: 0}, {mode: 'khata', billed: 105}]);
  assert.deepEqual(insights.stock(db), {
    lowStock: [{product: 'Tea', sku: 'TEA', sellable: 2, reorderLevel: 5}],
    valueAtCost: 800, valueAtPrice: 1400, productsWithoutCost: 1
  });
  const view = insights.overview(db, '2026-12-06', '2026-12-06');
  assert.deepEqual(view.previous, {from: '2026-12-05', to: '2026-12-05'});
  assert.equal(view.previousSummary.billed, 236);
  assert.throws(() => insights.overview(db, '2026-12-07', '2026-12-06'), /valid date range/);
  assert.throws(() => insights.series(db, '2025-01-01', '2026-12-06'), /1 to 400 days/);
});

test('a supplier bill adds stock, input GST and a weighted average cost, once per request', () => {
  const db = shop();
  const bill = {date: '2026-12-06', supplier: 'Shree Traders', mode: 'UPI', requestId: 'restock-0001',
    items: [{productId: 1, qty: 10, unitCost: '90'}, {productId: 2, qty: 4, unitCost: '150.50'}]};
  const entry = recordPurchase(db, bill);
  assert.equal(db.products[0].stock, 20);
  assert.equal(db.products[0].cost, 85);
  assert.equal(db.products[1].cost, 150.5);
  assert.deepEqual([entry.taxable, entry.gst, entry.total, entry.mode], [1502, 153.36, 1655.36, 'upi']);
  assert.equal(recordPurchase(db, bill), entry);
  assert.equal(db.products[0].stock, 20);
  assert.equal(db.purchases.length, 2);
});

test('an invalid supplier bill changes nothing', () => {
  const db = shop();
  const base = {date: '2026-12-06', supplier: 'Shree Traders', mode: 'cash', requestId: 'restock-0002'};
  assert.throws(() => recordPurchase(db, {...base, items: [{productId: 1, qty: 5, unitCost: 90}, {productId: 9, qty: 1, unitCost: 10}]}), /Unknown product/);
  assert.throws(() => recordPurchase(db, {...base, mode: 'credit', items: [{productId: 1, qty: 5, unitCost: 90}]}), /cash, UPI or bank/);
  assert.throws(() => recordPurchase(db, {...base, items: [{productId: 1, qty: 0, unitCost: 90}]}), /quantity and unit cost/);
  assert.throws(() => recordPurchase(db, {...base, requestId: '', items: [{productId: 1, qty: 1, unitCost: 90}]}), /request ID/);
  assert.equal(db.products[0].stock, 10);
  assert.equal(db.products[0].cost, 80);
  assert.equal(db.purchases.length, 1);
});

test('the Pages demo snapshots cost on new bills and serves insights and purchases', () => {
  const context = {URL, structuredClone};
  runInNewContext(browserBundle(), context);
  const desk = context.pagesDesk;
  const db = desk.sample();
  const request = (method, path, body) => desk.dispatch(db, method, new URL(path, 'https://sample.invalid'), body);
  const placed = request('POST', '/orders', {items: [{id: 1, qty: 1}], paymentMode: 'cash'}).body;
  assert.equal(placed.items[0].cost, 430);
  const today = placed.date.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, '$3-$2-$1');
  const view = request('GET', '/insights?from=' + today + '&to=' + today).body;
  assert.equal(view.summary.orders, 3);
  assert.equal(view.summary.grossProfit, 70 + 45 + 70);
  assert.equal(view.summary.purchases, 1982.4);
  assert.equal(view.summary.inputGst, 302.4);
  assert.equal(request('GET', '/purchases').body[0].supplier, 'Shree Wholesale Traders');
  assert.equal(request('GET', '/insights?from=bad').status, 400);
});
