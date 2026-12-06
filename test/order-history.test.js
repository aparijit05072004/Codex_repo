const test = require('node:test');
const assert = require('node:assert/strict');
const orders = require('../lib/orders');
const inventory = require('../lib/inventory');

function history() {
  return {orders: [
    {id: 1001, date: '28/12/2021', customer: 'Walk-in'},
    {id: 1002, date: '05/01/2022', customer: 'Walk-in'},
    {id: 1003, date: '15/01/2022', customer: 'Walk-in'},
    {id: 1004, date: '15/01/2022', customer: 'Walk-in'}
  ]};
}

test('order history date range compares calendar dates across months and years', () => {
  const ids = list => list.map(o => o.id).sort();
  assert.deepEqual(ids(orders.list(history(), {from: '2022-01-01'})), [1002, 1003, 1004]);
  assert.deepEqual(ids(orders.list(history(), {to: '2022-01-05'})), [1001, 1002]);
  assert.deepEqual(ids(orders.list(history(), {from: '01/01/2022', to: '10/01/2022'})), [1002]);
});

test('order history lists the newest date first and the latest bill first within a day', () => {
  assert.deepEqual(orders.list(history(), {}).map(o => o.id), [1004, 1003, 1002, 1001]);
});

test('the cashier can sell every sellable unit but not more', () => {
  const products = [{id: 1, name: 'Rice', stock: 5, reserved: 2}];
  assert.deepEqual(inventory.check(products, [{id: 1, qty: 3}]), {ok: true});
  const over = inventory.check(products, [{id: 1, qty: 4}]);
  assert.equal(over.ok, false);
  assert.match(over.msg, /Only 3 .*Rice/);
});
