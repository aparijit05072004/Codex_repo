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

test('invoice matches checkout across HSN slabs after the capped discount', () => {
  const { printed, billed } = compare({
    coupon: 'SAVE10',
    items: [
      { name: 'Rice', hsn: '1006', price: 600, qty: 2 },
      { name: 'Ghee', hsn: '0405', price: 800, qty: 1 }
    ]
  });
  assert.deepEqual(amounts(printed), amounts(billed));
  assert.deepEqual(amounts(printed), {
    subtotal: 2000, discount: 150, tax: 144.30, cgst: 72.15, sgst: 72.15, total: 1994.30
  });
  // The ₹150 discount is apportioned ₹90 to rice and ₹60 to ghee.
  assert.deepEqual(printedGst(printed.rows), [
    { hsn: '1006', gstPercent: 5, lineTax: 55.50 },
    { hsn: '0405', gstPercent: 12, lineTax: 88.80 }
  ]);
});

test('#1001 prints the 5% and 12% HSN slabs', () => {
  const { printed, billed } = compare({
    id: 1001, coupon: '',
    items: [
      { name: 'Rice', price: 100, qty: 2, hsn: '1006', gstRate: undefined },
      { name: 'Ghee', price: 200, qty: 1, hsn: '0405', gstRate: undefined }
    ]
  });
  assert.deepEqual(billed.lines.map(line => line.gstPercent), [5, 12]);
  assert.deepEqual(amounts(billed), { subtotal: 400, discount: 0, tax: 34, cgst: 17, sgst: 17, total: 434 });
  assert.deepEqual(amounts(printed), amounts(billed));
  assert.deepEqual(printedGst(printed.rows), [
    { hsn: '1006', gstPercent: 5, lineTax: 10 },
    { hsn: '0405', gstPercent: 12, lineTax: 24 }
  ]);
});

test('#1002 applies SAVE10 before calculating line GST', () => {
  // Explicit rates isolate the coupon calculation from the HSN fallback.
  const { printed, billed } = compare({
    id: 1002, coupon: 'SAVE10',
    items: [
      { name: 'Rice', price: 640, qty: 1, hsn: '1006', gstRate: 5 },
      { name: 'Sunflower oil', price: 190, qty: 2, hsn: '1512', gstRate: 5 }
    ]
  });
  assert.deepEqual(amounts(billed), { subtotal: 1020, discount: 102, tax: 45.90, cgst: 22.95, sgst: 22.95, total: 963.90 });
  assert.deepEqual(amounts(printed), amounts(billed));
  assert.deepEqual(printedGst(printed.rows), [
    { hsn: '1006', gstPercent: 5, lineTax: 28.80 },
    { hsn: '1512', gstPercent: 5, lineTax: 17.10 }
  ]);
});

test('#1004 caps SAVE10 at ₹150 before applying 5% GST', () => {
  const { printed, billed } = compare({
    id: 1004, coupon: 'SAVE10',
    items: [{ name: 'Groundnut oil', price: 1120, qty: 2, hsn: '1508', gstRate: undefined }]
  });
  assert.deepEqual(amounts(billed), { subtotal: 2240, discount: 150, tax: 104.50, cgst: 52.25, sgst: 52.25, total: 2194.50 });
  assert.deepEqual(amounts(printed), amounts(billed));
  assert.deepEqual(printedGst(printed.rows), [{ hsn: '1508', gstPercent: 5, lineTax: 104.50 }]);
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
