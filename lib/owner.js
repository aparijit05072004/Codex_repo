'use strict';
// Owner records and the read-only reports behind the assistant. Every report
// takes a resolved context (period, payment mode, products, customers,
// category, invoice) and returns exact figures from the ledger.
const {paise} = require('./money');
const ledger = require('./ledger');
const insights = require('./insights');
const inventory = require('./inventory');
const config = require('../config');

function day(value) {
  const raw = String(value || '');
  const iso = raw.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, '$3-$2-$1');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const date = new Date(iso + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === iso ? iso : '';
}

function recordExpense(db, input) {
  const amount = paise(input.amount);
  const date = day(input.date);
  const category = String(input.category || '').trim();
  const description = String(input.description || '').trim();
  if (!amount || !date || !category || category.length > 60 || !description || description.length > 180) {
    throw Error('Enter a valid date, positive amount (up to two decimal places), category and description.');
  }
  if (!/^[\w-]{8,80}$/.test(input.requestId || '')) throw Error('A request ID is required.');
  const entries = db.expenses || (db.expenses = []);
  const existing = entries.find(e => e.requestId === input.requestId);
  if (existing) {
    if (existing.amountPaise !== amount || existing.date !== date || existing.category !== category || existing.description !== description) throw Error('Request ID already used.');
    return existing;
  }
  const entry = {id: (db.nextExpenseId || 1), requestId: input.requestId, date, category, description, amountPaise: amount};
  db.nextExpenseId = entry.id + 1;
  entries.push(entry);
  return entry;
}

const cents = value => Math.round(Number(value || 0) * 100);
const sum = (rows, key) => rows.reduce((s, r) => s + cents(r[key]), 0) / 100;
const isCompleted = o => (o.status || 'completed') === 'completed';

function bill(o) {
  const total = cents(o.total);
  const paid = o.paymentMode === 'khata' ? o.paidPaise : total;
  const tracked = Number.isSafeInteger(paid);
  return {invoice: o.id, date: day(o.date), customer: o.customer, mode: o.paymentMode, status: o.status,
    billed: total / 100, paid: tracked ? paid / 100 : null, outstanding: tracked ? (total - paid) / 100 : null};
}

// ctx: {from, to, mode, products, customers, category, invoice, slow}
function report(db, intent, ctx = {}) {
  const from = ctx.from || '', to = ctx.to || '';
  const inRange = d => !from || (day(d) >= from && day(d) <= to);
  const mode = ctx.mode || null;
  const people = ctx.customers || [];
  const forPerson = (id, name) => !people.length || people.some(c => (id != null && c.id === id) || (name && c.name.toLowerCase() === String(name).toLowerCase()));
  const productIds = new Set((ctx.products || []).map(p => String(p.id)));
  const active = (db.orders || []).filter(o => o.status !== 'cancelled' && (!mode || o.paymentMode === mode) && forPerson(o.customerId, o.customer));
  const sales = active.filter(o => isCompleted(o) && inRange(o.date));
  const out = {intent, from, to, summary: {}, note: '', rows: []};

  if (intent === 'invoice') {
    const order = (db.orders || []).find(o => o.id === ctx.invoice);
    if (!order) return null;
    out.rows = [bill(order)];
    out.payments = (db.settlements || []).filter(s => s.orderId === order.id).map(s => ({date: day(s.date), mode: s.mode, received: s.amount}));
    if (order.paymentMode !== 'khata' && order.status !== 'cancelled') out.payments.unshift({date: day(order.date), mode: order.paymentMode, received: order.total});
    out.summary = {subtotal: order.subtotal, discount: order.discount, gst: order.tax, total: order.total};
    out.items = (order.items || []).map(it => ({product: it.name, qty: Number(it.qty), price: it.price}));
    out.note = 'Open the invoice for all billed items. Historical credit payments may be unallocated.';
  } else if (intent === 'sales' && productIds.size) {
    const rows = [];
    for (const o of sales) {
      for (const it of o.items || []) {
        if (!productIds.has(String(it.id))) continue;
        rows.push({invoice: o.id, date: day(o.date), customer: o.customer, product: it.name, units: Number(it.qty), revenue: cents(it.price) * Number(it.qty) / 100});
      }
    }
    out.rows = rows;
    out.summary = {orders: new Set(rows.map(r => r.invoice)).size, units: rows.reduce((s, r) => s + r.units, 0), revenue: sum(rows, 'revenue')};
    out.note = 'Completed orders containing the product, by invoice date. Revenue is before GST.';
  } else if (intent === 'sales') {
    out.rows = sales.map(bill);
    out.summary = {orders: out.rows.length, billed: sum(out.rows, 'billed'), gst: sum(sales, 'tax')};
    out.note = 'Completed orders by invoice date.';
  } else if (intent === 'unpaid') {
    const credit = sales.filter(o => o.paymentMode === 'khata').map(bill);
    out.rows = credit.filter(o => o.outstanding === null || o.outstanding > 0);
    out.summary = {openInvoices: out.rows.filter(r => r.outstanding > 0).length,
      knownDue: sum(out.rows.filter(r => r.outstanding !== null), 'outstanding'), historicalUnknown: out.rows.filter(r => r.outstanding === null).length};
    out.note = 'Outstanding now on completed invoices issued in the period. A dash means historical payments cannot be attributed.';
  } else if (intent === 'collections') {
    out.rows = active.filter(o => o.paymentMode !== 'khata' && inRange(o.date)).map(o => ({
      invoice: o.id, date: day(o.date), customer: o.customer, mode: o.paymentMode, kind: 'Sale', received: o.total
    })).concat((db.settlements || []).filter(s => inRange(s.date) && (!mode || mode === 'khata' || s.mode === mode) && forPerson(s.customerId, s.customerName)).map(s => ({
      invoice: s.orderId || null, date: day(s.date), customer: s.customerName, mode: s.mode, kind: 'Khata repayment', received: s.amount
    })));
    out.summary = {received: sum(out.rows, 'received'), repayments: sum(out.rows.filter(r => r.kind === 'Khata repayment'), 'received')};
    out.note = 'Recorded receipts by payment date. Cancelled sales excluded.';
  } else if (intent === 'expenses') {
    const category = ctx.category;
    out.rows = (db.expenses || []).filter(e => inRange(e.date) && (!category || e.category === category)).map(e => ({
      date: e.date, category: e.category, description: e.description, expense: e.amountPaise / 100
    }));
    out.summary = {entries: out.rows.length, spent: sum(out.rows, 'expense')};
    if (category) out.note = 'Category: ' + category;
  } else if (intent === 'debtors') {
    out.rows = ledger.listCustomers(db).filter(c => c.balance > 0 && forPerson(c.id, c.name)).sort((a, b) => b.balance - a.balance)
      .map(c => ({customer: c.name, opening: c.openingBalance, billed: c.totalBilled, settled: c.totalSettled, outstanding: c.balance}));
    out.summary = {accounts: out.rows.length, receivable: sum(out.rows, 'outstanding')};
    out.from = out.to = '';
    out.note = 'Balances as of now, from opening balance, credit billed and repayments.';
  } else if (intent === 'purchases') {
    const bills = (db.purchases || []).filter(p => inRange(p.date) && (!mode || p.mode === mode));
    if (productIds.size) {
      out.rows = bills.flatMap(p => p.items.filter(it => productIds.has(String(it.productId))).map(it => ({
        ref: 'PUR-' + p.id, date: p.date, supplier: p.supplier, product: it.name, units: it.qty, unitCost: it.unitCost, cost: it.taxable + it.gst
      })));
      out.summary = {units: out.rows.reduce((s, r) => s + r.units, 0), spent: sum(out.rows, 'cost')};
    } else {
      out.rows = bills.map(p => ({ref: 'PUR-' + p.id, date: p.date, supplier: p.supplier, mode: p.mode,
        items: p.items.map(it => it.qty + ' × ' + it.name).join(', '), total: p.total}));
      out.summary = {bills: bills.length, taxable: sum(bills, 'taxable'), gst: sum(bills, 'gst'), total: sum(bills, 'total')};
    }
    out.note = 'Supplier bills by bill date. Totals include GST paid.';
  } else if (intent === 'cashflow') {
    const book = insights.moneyBook(db, from, to);
    out.rows = book.map(e => ({date: e.date, kind: e.kind, party: e.party, mode: e.mode, ref: e.ref,
      moneyIn: e.direction === 'in' ? e.amount : null, moneyOut: e.direction === 'out' ? e.amount : null}));
    const moneyIn = sum(out.rows.filter(r => r.moneyIn !== null), 'moneyIn'), moneyOut = sum(out.rows.filter(r => r.moneyOut !== null), 'moneyOut');
    out.summary = {moneyIn, moneyOut, net: Math.round((moneyIn - moneyOut) * 100) / 100};
    out.note = 'Money in counts cash and UPI sales and khata repayments. Money out counts expenses and supplier bills.';
  } else if (intent === 'profit') {
    const s = insights.summary(db, from, to);
    out.summary = {netSales: s.netSales, costOfGoods: s.costOfGoods, grossProfit: s.grossProfit, expenses: s.expenses, netProfit: s.netProfit};
    out.coverage = s.profitCoverage;
    out.rows = insights.topProducts(db, from, to, 50).filter(r => !productIds.size || (ctx.products || []).some(p => p.name === r.product))
      .map(r => ({product: r.product, units: r.units, revenue: r.revenue, profit: r.profit}));
    out.note = 'Gross profit is net sales minus the cost price of the items sold. Net profit also subtracts shop expenses' +
      (s.profitCoverage < 1 && s.orders ? '. ' + Math.round((1 - s.profitCoverage) * 100) + '% of orders have items without a cost price and are left out of profit.' : '.');
  } else if (intent === 'gst') {
    const s = insights.summary(db, from, to);
    out.summary = {outputGst: s.outputGst, inputGst: s.inputGst, gstPayable: s.gstPayable};
    out.rows = [{source: 'GST charged on sales', amount: s.outputGst}, {source: 'GST paid on supplier bills', amount: s.inputGst},
      {source: 'Estimated GST to pay', amount: s.gstPayable}];
    out.note = 'An estimate from recorded bills. Check with your accountant before filing.';
  } else if (intent === 'top_products') {
    const all = insights.topProducts(db, from, to, 1000);
    if (ctx.slow) {
      const sold = new Map(all.map(r => [r.product, r]));
      out.rows = (db.products || []).map(p => sold.get(p.name) || {product: p.name, sku: p.sku || '', units: 0, revenue: 0, profit: null})
        .sort((a, b) => a.units - b.units || a.revenue - b.revenue).slice(0, 10)
        .map(r => ({product: r.product, units: r.units, revenue: r.revenue}));
      out.summary = {notSold: out.rows.filter(r => !r.units).length};
      out.note = 'Slowest products first, by units sold in the period.';
    } else {
      out.rows = all.slice(0, 10).map(r => ({product: r.product, units: r.units, revenue: r.revenue, profit: r.profit}));
      out.summary = {productsSold: all.length, revenue: sum(all, 'revenue')};
      out.note = 'Ranked by revenue before GST from completed orders.';
    }
  } else if (intent === 'stock') {
    const level = p => p.reorderLevel || config.inventory.defaultReorderLevel;
    const row = p => {
      const sellable = inventory.getSellableStock(p);
      return {product: p.name, sku: p.sku || '', sellable, reorderLevel: level(p), status: sellable === 0 ? 'Out of stock' : sellable <= level(p) ? 'Reorder' : 'OK'};
    };
    const st = insights.stock(db);
    out.rows = productIds.size ? (ctx.products || []).map(row) : (db.products || []).map(row).filter(r => r.status !== 'OK').sort((a, b) => a.sellable - b.sellable);
    out.summary = {lowItems: st.lowStock.length, valueAtCost: st.valueAtCost, valueAtPrice: st.valueAtPrice};
    out.from = out.to = '';
    out.note = 'Stock as of now.' + (st.productsWithoutCost ? ' ' + st.productsWithoutCost + ' product(s) have no cost price, so value at cost leaves them out.' : '');
  } else if (intent === 'overview') {
    const s = insights.summary(db, from, to);
    out.summary = {orders: s.orders, billed: s.billed, collected: s.collected, moneyOut: s.moneyOut, netCash: s.netCash, netProfit: s.netProfit, receivable: s.receivable};
    out.rows = insights.topProducts(db, from, to, 5).map(r => ({product: r.product, units: r.units, revenue: r.revenue}));
    if (from && to) {
      const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
      if (days > 1 && days <= 400) out.series = insights.series(db, from, to);
    }
    out.note = 'Billed counts completed orders. Collected counts money actually received. Money out is expenses plus supplier bills.';
  } else throw Error('Unknown report.');
  return out;
}

module.exports = {report, recordExpense, day, bill};
