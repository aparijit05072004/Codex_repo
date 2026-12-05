const test = require('node:test');
const assert = require('node:assert/strict');
const ledger = require('../lib/ledger');
const inventory = require('../lib/inventory');
const orders = require('../lib/orders');
const invoice = require('../lib/invoice');

function fixture() {
  return {
    nextSettlementId: 1, nextOrderId: 1, settlements: [], orders: [],
    customers: [{id: 1, totalBilled: 1000, totalSettled: 100}],
    products: [{id: 1, stock: 10, reserved: 2}]
  };
}

test('settlement from browser text updates receipt and account', () => {
  const db = fixture();
  const result = ledger.recordSettlement(db, 1, '50', 'upi');
  assert.equal(result.settlement.amount, 50);
  assert.equal(db.customers[0].totalSettled, 150);
});

test('cancellation of an order using the checkout item shape', () => {
  const db = fixture();
  const items = [{id: 1, qty: 2, price: 25, hsn: '1006'}];
  inventory.reserve(db.products, items);
  const order = orders.add(db, {items, total: 52.5});
  assert.ok(orders.cancel(db, order.id).ok);
  assert.equal(db.products[0].stock, 10);
  assert.equal(db.products[0].reserved, 2);
});

test('partial payment applies only to the chosen invoice; invalid payments leave it intact', () => {
  const db = fixture();
  const order = orders.add(db, {customerId: 1, paymentMode: 'khata', total: 500});
  assert.ok(ledger.recordSettlement(db, 1, '125.05', 'upi', '', order.id).ok);
  assert.equal(order.paidPaise, 12505);
  assert.equal(db.settlements[0].orderId, order.id);
  assert.equal(ledger.recordSettlement(db, 1, '400', 'cash', '', order.id).ok, false);
  assert.equal(ledger.recordSettlement(db, 1, 'oops').ok, false);
  assert.equal(orders.cancel(db, order.id).ok, false);
  assert.equal(db.settlements.length, 1);
});

test('reprinting a new order preserves the billed tax snapshot', () => {
  const db = fixture();
  const items = [{id: 1, name: 'Rice', price: 100, qty: 1, hsn: '1006'}];
  const order = orders.add(db, {items, total: 105, invoiceFigures: invoice.computeInvoiceFigures({items})});
  const saved = JSON.parse(JSON.stringify(order));
  saved.items[0].gstRate = 18;
  assert.equal(invoice.computeInvoiceFigures(saved).rows[0].lineTax, 5);
});
