const test = require('node:test');
const assert = require('node:assert/strict');
const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');

// An undefined gstRate models a saved line with only its HSN available.
function compare(order) {
  const printed = invoice.computeInvoiceFigures(order);
  const billed = pricing.computeTotals(order.items, order.coupon);
  return { printed, billed };
}

function amounts({ subtotal, discount, tax, cgst, sgst, total }) {
  return { subtotal, discount, tax, cgst, sgst, total };
}

function printedGst(rows) {
  return rows.map(({ hsn, gstPercent, lineTax }) => ({ hsn, gstPercent, lineTax }));
}

test('CURRENT BEHAVIOUR: #1001 prints both HSN slabs at 18%', () => {
  const { printed, billed } = compare({
    id: 1001, coupon: '',
    items: [
      { name: 'Rice', price: 100, qty: 2, hsn: '1006', gstRate: undefined },
      { name: 'Ghee', price: 200, qty: 1, hsn: '0405', gstRate: undefined }
    ]
  });
  assert.deepEqual(billed.lines.map(line => line.gstPercent), [5, 12]);
  assert.deepEqual(amounts(billed), { subtotal: 400, discount: 0, tax: 34, cgst: 17, sgst: 17, total: 434 });
  assert.deepEqual(amounts(printed), { subtotal: 400, discount: 0, tax: 72, cgst: 36, sgst: 36, total: 472 });
  assert.deepEqual(printedGst(printed.rows), [
    { hsn: '1006', gstPercent: 18, lineTax: 36 },
    { hsn: '0405', gstPercent: 18, lineTax: 36 }
  ]);
});

test('CURRENT BEHAVIOUR: #1002 SAVE10 changes GST despite matching totals', () => {
  // Explicit rates isolate the coupon calculation from the HSN fallback.
  const { printed, billed } = compare({
    id: 1002, coupon: 'SAVE10',
    items: [
      { name: 'Rice', price: 640, qty: 1, hsn: '1006', gstRate: 5 },
      { name: 'Sunflower oil', price: 190, qty: 2, hsn: '1512', gstRate: 5 }
    ]
  });
  assert.deepEqual(amounts(billed), { subtotal: 1020, discount: 102, tax: 45.90, cgst: 22.95, sgst: 22.95, total: 963.90 });
  assert.deepEqual(amounts(printed), { subtotal: 1020, discount: 107.10, tax: 51, cgst: 25.50, sgst: 25.50, total: 963.90 });
  assert.deepEqual(printedGst(printed.rows), [
    { hsn: '1006', gstPercent: 5, lineTax: 32 },
    { hsn: '1512', gstPercent: 5, lineTax: 19 }
  ]);
});

test('CURRENT BEHAVIOUR: #1004 invoice exceeds the SAVE10 cap', () => {
  const { printed, billed } = compare({
    id: 1004, coupon: 'SAVE10',
    items: [{ name: 'Groundnut oil', price: 1120, qty: 2, hsn: '1508', gstRate: undefined }]
  });
  assert.deepEqual(amounts(billed), { subtotal: 2240, discount: 150, tax: 104.50, cgst: 52.25, sgst: 52.25, total: 2194.50 });
  assert.deepEqual(amounts(printed), { subtotal: 2240, discount: 264.32, tax: 403.20, cgst: 201.60, sgst: 201.60, total: 2378.88 });
  assert.deepEqual(printedGst(printed.rows), [{ hsn: '1508', gstPercent: 18, lineTax: 403.20 }]);
});

test('CURRENT BEHAVIOUR: #1008 agrees at 18% without a coupon', () => {
  const { printed, billed } = compare({
    id: 1008, coupon: '',
    items: [
      { name: 'Tea', price: 140, qty: 1, hsn: '0902', gstRate: undefined },
      { name: 'Syrup', price: 180, qty: 2, hsn: '2106', gstRate: undefined }
    ]
  });
  const expected = { subtotal: 500, discount: 0, tax: 90, cgst: 45, sgst: 45, total: 590 };
  assert.deepEqual(amounts(billed), expected);
  assert.deepEqual(amounts(printed), expected);
  assert.deepEqual(printedGst(printed.rows), [
    { hsn: '0902', gstPercent: 18, lineTax: 25.20 },
    { hsn: '2106', gstPercent: 18, lineTax: 64.80 }
  ]);
});
