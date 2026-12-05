'use strict';

const {paise} = require('./money');
const {today} = require('./dates');
const ledger = require('./ledger');

function day(value) {
  const raw = String(value || '');
  const iso = raw.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, '$3-$2-$1');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const date = new Date(iso + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === iso ? iso : '';
}

function previous(iso, days) {
  return new Date(Date.parse(iso) - days * 86400000).toISOString().slice(0, 10);
}

function period(query, now, defaultPeriod) {
  const date = day(now);
  const exact = query.match(/\b\d{4}-\d\d-\d\d\b/g);
  if (exact) {
    if (exact.length !== 1 || !day(exact[0])) throw Error('Use one valid date in YYYY-MM-DD format.');
    return [exact[0], exact[0]];
  }
  if (/yesterday|kal\b/.test(query)) return [previous(date, 1), previous(date, 1)];
  if (/last (?:7|seven) days/.test(query)) return [previous(date, 6), date];
  if (/this month/.test(query)) return [date.slice(0, 8) + '01', date];
  if (/today|aaj/.test(query)) return [date, date];
  if (/all time|all dates|ever/.test(query)) return ['', ''];
  if (/week|month|year|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|last|since|before|after|between|\d{1,2}\/\d{1,2}/.test(query)) {
    throw Error('Choose today, yesterday, last 7 days, this month, all time, or YYYY-MM-DD.');
  }
  return defaultPeriod === 'all' ? ['', ''] : [date, date];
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

function bill(o) {
  const total = Math.round(Number(o.total) * 100);
  const paid = o.paymentMode === 'khata' ? o.paidPaise : total;
  const tracked = Number.isSafeInteger(paid);
  return {invoice: o.id, date: day(o.date), customer: o.customer, mode: o.paymentMode, status: o.status,
    billed: total / 100, paid: tracked ? paid / 100 : null, outstanding: tracked ? (total - paid) / 100 : null};
}

function sum(rows, key) {
  return rows.reduce((s, r) => s + Math.round(r[key] * 100), 0) / 100;
}

function report(db, intent, query, now = today()) {
  const range = period(query, now, ['unpaid', 'debtors', 'invoice'].includes(intent) ? 'all' : 'today');
  const inRange = d => !range[0] || (day(d) >= range[0] && day(d) <= range[1]);
  const modes = [...new Set(query.match(/\b(?:cash|upi|khata)\b/g) || [])];
  const mode = intent !== 'debtors' && modes.length === 1 ? modes[0] : null;
  const active = db.orders.filter(o => o.status !== 'cancelled' && (!mode || o.paymentMode === mode));
  const sales = active.filter(o => (o.status || 'completed') === 'completed' && inRange(o.date));
  let rows, summary, payments, note = '';
  if (intent === 'invoice') {
    const match = query.match(/(?:#\s*|invoice\s+(?:number\s+)?|order\s+)(\d+)\b/);
    const order = match && db.orders.find(o => o.id === Number(match[1]));
    if (!order) throw Error('Specify an existing invoice number, for example invoice #1004.');
    rows = [bill(order)];
    payments = db.settlements.filter(s => s.orderId === order.id).map(s => ({date: day(s.date), mode: s.mode, received: s.amount}));
    if (order.paymentMode !== 'khata' && order.status !== 'cancelled') payments.unshift({date: day(order.date), mode: order.paymentMode, received: order.total});
    summary = {subtotal: order.subtotal, discount: order.discount, gst: order.tax, total: order.total};
    note = 'Open the invoice for all billed items. Historical credit payments may be unallocated.';
  } else if (intent === 'sales') {
    rows = sales.map(bill);
    summary = {orders: rows.length, billed: sum(rows, 'billed'), gst: sum(sales, 'tax')};
    note = 'Completed orders by invoice date.';
  } else if (intent === 'unpaid') {
    const credit = sales.filter(o => o.paymentMode === 'khata').map(bill);
    rows = credit.filter(o => o.outstanding === null || o.outstanding > 0);
    summary = {openInvoices: rows.filter(r => r.outstanding > 0).length,
      knownDue: sum(rows.filter(r => r.outstanding !== null), 'outstanding'), historicalUnknown: rows.filter(r => r.outstanding === null).length};
    note = 'Outstanding now on completed invoices issued in the period. A dash means historical payments cannot be attributed.';
  } else if (intent === 'collections') {
    rows = active.filter(o => o.paymentMode !== 'khata' && inRange(o.date)).map(o => ({
      invoice: o.id, date: day(o.date), customer: o.customer, mode: o.paymentMode, kind: 'Sale', received: o.total
    })).concat(db.settlements.filter(s => inRange(s.date) && (!mode || mode === 'khata' || s.mode === mode)).map(s => ({
      invoice: s.orderId || null, date: day(s.date), customer: s.customerName, mode: s.mode, kind: 'Khata repayment', received: s.amount
    })));
    summary = {received: sum(rows, 'received'), repayments: sum(rows.filter(r => r.kind === 'Khata repayment'), 'received')};
    note = 'Recorded receipts by payment date. Cancelled sales excluded.';
  } else if (intent === 'expenses') {
    const category = (db.expenses || []).map(e => e.category).find(c => query.includes(c.toLowerCase()));
    rows = (db.expenses || []).filter(e => inRange(e.date) && (!category || e.category === category)).map(e => ({
      date: e.date, category: e.category, description: e.description, expense: e.amountPaise / 100
    }));
    summary = {entries: rows.length, spent: sum(rows, 'expense')};
    if (category) note = 'Category: ' + category;
  } else if (intent === 'debtors') {
    if (range[0]) throw Error('Customer balances are available as of now. Ask “Who owes me money?”');
    rows = ledger.listCustomers(db).filter(c => c.balance > 0).sort((a,b) => b.balance-a.balance)
      .map(c => ({customer: c.name, opening: c.openingBalance, billed: c.totalBilled, settled: c.totalSettled, outstanding: c.balance}));
    summary = {accounts: rows.length, receivable: sum(rows, 'outstanding')};
  } else throw Error('Unknown report.');
  return {intent, from: range[0], to: range[1], summary, note, rows, payments};
}

module.exports = {report, recordExpense, day};
