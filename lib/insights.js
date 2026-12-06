'use strict';
// Period insights computed from shop records: sales, collections, spending,
// profit, GST, trends and stock. All money is summed in integer paise.
const {isoKey} = require('./dates');
const ledger = require('./ledger');
const inventory = require('./inventory');
const config = require('../config');

const DAY = 86400000;
const paise = value => Math.round(Number(value || 0) * 100);
const rupees = value => value / 100;
const within = (key, from, to) => !!key && (!from || key >= from) && (!to || key <= to);
const shift = (iso, days) => new Date(Date.parse(iso) + days * DAY).toISOString().slice(0, 10);

function isCompleted(order) { return (order.status || 'completed') === 'completed'; }

function sales(db, from, to) {
  return (db.orders || []).filter(o => isCompleted(o) && within(isoKey(o.date), from, to));
}

// Cost of goods for an order in paise, or null when any line has no recorded cost
function orderCost(order) {
  let total = 0;
  for (const item of order.items || []) {
    if (typeof item.cost !== 'number') return null;
    total += paise(item.cost) * Number(item.qty || 0);
  }
  return total;
}

// Every rupee that came in or went out, newest first
function moneyBook(db, from, to) {
  const entries = [];
  for (const o of db.orders || []) {
    if (o.status === 'cancelled' || o.paymentMode === 'khata' || !within(isoKey(o.date), from, to)) continue;
    entries.push({date: isoKey(o.date), direction: 'in', kind: 'Sale', party: o.customer || 'Walk-in', mode: o.paymentMode || 'cash', ref: 'INV-' + o.id, amount: o.total});
  }
  for (const s of db.settlements || []) {
    if (!within(isoKey(s.date), from, to)) continue;
    entries.push({date: isoKey(s.date), direction: 'in', kind: 'Khata repayment', party: s.customerName, mode: s.mode, ref: s.orderId ? 'INV-' + s.orderId : 'Account', amount: s.amount});
  }
  for (const p of db.purchases || []) {
    if (!within(isoKey(p.date), from, to)) continue;
    entries.push({date: isoKey(p.date), direction: 'out', kind: 'Stock purchase', party: p.supplier, mode: p.mode, ref: 'PUR-' + p.id, amount: p.total});
  }
  for (const e of db.expenses || []) {
    if (!within(isoKey(e.date), from, to)) continue;
    entries.push({date: isoKey(e.date), direction: 'out', kind: 'Expense', party: e.category, mode: e.mode || 'cash', ref: e.description, amount: e.amountPaise / 100});
  }
  return entries.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

function summary(db, from, to) {
  const sold = sales(db, from, to);
  let billed = 0, gst = 0, discount = 0, taxable = 0, cogs = 0, costedTaxable = 0, costed = 0;
  for (const o of sold) {
    const total = paise(o.total), tax = paise(o.tax);
    billed += total; gst += tax; discount += paise(o.discount); taxable += total - tax;
    const cost = orderCost(o);
    if (cost !== null) { cogs += cost; costedTaxable += total - tax; costed++; }
  }
  const book = moneyBook(db, from, to);
  const sumBook = (direction, kind) => book.filter(e => e.direction === direction && (!kind || e.kind === kind))
    .reduce((s, e) => s + paise(e.amount), 0);
  const collected = sumBook('in'), repayments = sumBook('in', 'Khata repayment');
  const expenses = sumBook('out', 'Expense'), purchases = sumBook('out', 'Stock purchase');
  const inputGst = (db.purchases || []).filter(p => within(isoKey(p.date), from, to)).reduce((s, p) => s + paise(p.gst), 0);
  const grossProfit = costed ? costedTaxable - cogs : null;
  const receivable = ledger.listCustomers(db).reduce((s, c) => s + Math.max(0, paise(c.balance)), 0);
  return {
    orders: sold.length,
    billed: rupees(billed),
    averageBill: sold.length ? rupees(Math.round(billed / sold.length)) : 0,
    netSales: rupees(taxable),
    discount: rupees(discount),
    collected: rupees(collected),
    khataRepayments: rupees(repayments),
    expenses: rupees(expenses),
    purchases: rupees(purchases),
    moneyOut: rupees(expenses + purchases),
    netCash: rupees(collected - expenses - purchases),
    costOfGoods: costed ? rupees(cogs) : null,
    grossProfit: grossProfit === null ? null : rupees(grossProfit),
    netProfit: grossProfit === null ? null : rupees(grossProfit - expenses),
    profitCoverage: sold.length ? costed / sold.length : 1,
    outputGst: rupees(gst),
    inputGst: rupees(inputGst),
    gstPayable: rupees(gst - inputGst),
    receivable: rupees(receivable)
  };
}

// Day-by-day totals for charts, inclusive of both ends (at most 400 days)
function series(db, from, to) {
  const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;
  if (!(days > 0) || days > 400) throw Error('Choose a date range of 1 to 400 days.');
  const rows = new Map();
  for (let i = 0; i < days; i++) rows.set(shift(from, i), {date: shift(from, i), sales: 0, orders: 0, collected: 0, spent: 0});
  for (const o of sales(db, from, to)) { const r = rows.get(isoKey(o.date)); r.sales += paise(o.total); r.orders++; }
  for (const e of moneyBook(db, from, to)) {
    const r = rows.get(e.date);
    if (e.direction === 'in') r.collected += paise(e.amount); else r.spent += paise(e.amount);
  }
  return [...rows.values()].map(r => ({date: r.date, orders: r.orders, sales: rupees(r.sales), collected: rupees(r.collected), spent: rupees(r.spent)}));
}

function topProducts(db, from, to, limit = 5) {
  const byProduct = new Map();
  for (const o of sales(db, from, to)) {
    for (const item of o.items || []) {
      const row = byProduct.get(String(item.id)) || {product: item.name, sku: item.sku || '', units: 0, revenue: 0, profit: 0, costKnown: true};
      const revenue = paise(item.price) * Number(item.qty || 0);
      row.units += Number(item.qty || 0);
      row.revenue += revenue;
      if (typeof item.cost === 'number') row.profit += revenue - paise(item.cost) * Number(item.qty || 0); else row.costKnown = false;
      byProduct.set(String(item.id), row);
    }
  }
  return [...byProduct.values()].sort((a, b) => b.revenue - a.revenue || b.units - a.units).slice(0, limit)
    .map(r => ({product: r.product, sku: r.sku, units: r.units, revenue: rupees(r.revenue), profit: r.costKnown ? rupees(r.profit) : null}));
}

function paymentMix(db, from, to) {
  const mix = {cash: 0, upi: 0, khata: 0};
  for (const o of sales(db, from, to)) {
    const mode = o.paymentMode || 'cash';
    mix[mode] = (mix[mode] || 0) + paise(o.total);
  }
  return Object.entries(mix).map(([mode, total]) => ({mode, billed: rupees(total)}));
}

function stock(db) {
  const products = db.products || [];
  const low = products.map(p => ({product: p.name, sku: p.sku || '', sellable: inventory.getSellableStock(p), reorderLevel: p.reorderLevel || config.inventory.defaultReorderLevel}))
    .filter(r => r.sellable <= r.reorderLevel).sort((a, b) => a.sellable - b.sellable);
  const costed = products.filter(p => typeof p.cost === 'number');
  return {
    lowStock: low,
    valueAtCost: rupees(costed.reduce((s, p) => s + paise(p.cost) * Math.max(0, Number(p.stock || 0)), 0)),
    valueAtPrice: rupees(products.reduce((s, p) => s + paise(p.price) * Math.max(0, Number(p.stock || 0)), 0)),
    productsWithoutCost: products.length - costed.length
  };
}

// Everything the dashboard needs for one period, with the equally long period before it
function overview(db, from, to) {
  if (!isoKey(from) || !isoKey(to) || from > to) throw Error('Choose a valid date range.');
  const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;
  const previous = {from: shift(from, -days), to: shift(from, -1)};
  return {
    from, to, previous,
    summary: summary(db, from, to),
    previousSummary: summary(db, previous.from, previous.to),
    series: series(db, from, to),
    topProducts: topProducts(db, from, to),
    paymentMix: paymentMix(db, from, to),
    stock: stock(db)
  };
}

module.exports = {summary, moneyBook, series, topProducts, paymentMix, stock, overview, orderCost};
