'use strict';
// Supplier purchase (stock-in) bills. A purchase adds physical stock, records
// the input GST paid and moves the product's cost to a weighted average.
const {paise} = require('./money');
const {day} = require('./owner');
const tax = require('./tax');
const inventory = require('./inventory');

const MODES = ['cash', 'upi', 'bank'];

function recordPurchase(db, input) {
  const body = input || {};
  const date = day(body.date);
  const supplier = String(body.supplier || '').trim();
  const mode = String(body.mode || 'cash').toLowerCase();
  const note = String(body.note || '').trim();
  const items = Array.isArray(body.items) ? body.items : [];
  if (!date || !supplier || supplier.length > 80 || /[<>]/.test(supplier) || note.length > 180) {
    throw Error('Enter a valid date and a supplier name of up to 80 characters.');
  }
  if (!MODES.includes(mode)) throw Error('Choose cash, UPI or bank transfer for the purchase payment.');
  if (!items.length || items.length > 50) throw Error('Add between 1 and 50 purchased items.');
  if (!/^[\w-]{8,80}$/.test(body.requestId || '')) throw Error('A request ID is required.');

  const purchases = db.purchases || (db.purchases = []);
  const existing = purchases.find(p => p.requestId === body.requestId);
  if (existing) return existing;

  const lines = items.map(item => {
    const product = inventory.find(db.products || [], item && item.productId);
    const qty = Number(item && item.qty);
    const unitCost = paise(item && item.unitCost);
    if (!product) throw Error('Unknown product ' + (item && item.productId) + '.');
    if (!Number.isSafeInteger(qty) || qty < 1 || qty > 100000 || !unitCost) {
      throw Error('Check the quantity and unit cost for ' + product.name + '.');
    }
    const taxable = unitCost * qty;
    const gst = Math.round(taxable * tax.getRateForItem(product));
    return {product, qty, unitCost, taxable, gst};
  });

  // Every line is valid; only now add stock and update costs
  for (const {product, qty, unitCost} of lines) {
    const before = Math.max(0, Number(product.stock || 0));
    const known = typeof product.cost === 'number' ? Math.round(product.cost * 100) : null;
    const average = known === null || before === 0 ? unitCost : Math.round((known * before + unitCost * qty) / (before + qty));
    product.cost = average / 100;
    product.stock = Number(product.stock || 0) + qty;
  }

  const sum = key => lines.reduce((s, l) => s + l[key], 0);
  const entry = {
    id: db.nextPurchaseId || 1,
    requestId: body.requestId,
    date,
    supplier,
    mode,
    note,
    items: lines.map(l => ({
      productId: l.product.id, name: l.product.name, sku: l.product.sku || '', hsn: l.product.hsn || '',
      qty: l.qty, unitCost: l.unitCost / 100, gstPercent: tax.getSlabPercent(l.product),
      taxable: l.taxable / 100, gst: l.gst / 100
    })),
    taxable: sum('taxable') / 100,
    gst: sum('gst') / 100,
    total: (sum('taxable') + sum('gst')) / 100
  };
  db.nextPurchaseId = entry.id + 1;
  purchases.unshift(entry);
  return entry;
}

module.exports = {recordPurchase, MODES};
