'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {runInNewContext} = require('node:vm');
const {browserBundle} = require('../tools/pages/build');

test('Pages bills and assistant run against the same fictional ledger without an HTTP backend', () => {
  const context = {URL, structuredClone};
  runInNewContext(browserBundle(), context);
  const desk = context.pagesDesk;
  const db = desk.sample();
  const request = (method, path, body) => desk.dispatch(db, method, new URL(path, 'https://sample.invalid'), body);
  const ask = question => request('POST','/owner/ask',{question}).body;
  assert.equal(request('GET','/products?category=Staples%20%26%20Grains').body[0]?.sku,'RICE-5KG');
  assert.equal(ask('Sales today').summary.orders, 2);
  assert.equal(ask('Unpaid invoices').summary.knownDue, 650);
  assert.equal(ask('Collections today').summary.received, 1205);
  const placed = request('POST','/orders',{items:[{id:1,qty:1}],paymentMode:'cash'});
  assert.equal(placed.status,201);
  assert.equal(ask('Sales today').summary.billed,805 + placed.body.total);
  const bill = desk.invoice(db, placed.body.id);
  assert.ok(bill.includes('INV-' + placed.body.id));
  // The logical backup is server-only; the browser demo has no export route
  assert.equal(request('GET','/admin/export').status,404);
  assert.equal(request('GET','/missing').status,404);
});
