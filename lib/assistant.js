'use strict';
// The shop assistant. It reads a question in English, Hinglish or Banglish,
// picks one of 16 intents with a trained classifier, reads the period,
// payment mode, products, customers, category or invoice number from the
// question, and answers with exact figures from the ledger plus one or two
// sentences in plain words. It never changes records.
const model = require('./assistant-model');
const {rank} = require('./classifier');
const understand = require('./understand');
const {report} = require('./owner');
const {forecast} = require('./forecast');
const {calculate} = require('./calculate');
const {today} = require('./dates');

// Chosen on the validation questions only (see docs/assistant-evaluation.md).
// Below this confidence the assistant asks instead of guessing.
const policy = Object.freeze({threshold: 0.6});

const TITLES = {
  sales: 'Sales', collections: 'Money received', unpaid: 'Unpaid bills', debtors: 'Who owes you', expenses: 'Shop expenses',
  purchases: 'Stock purchases', cashflow: 'Money in and out', profit: 'Profit', gst: 'GST', top_products: 'Best sellers', stock: 'Stock',
  invoice: 'Invoice details', overview: 'Shop summary', calculate: 'Calculation', help: 'How I can help', unsupported: 'Not something I can do',
  clarify: 'Did you mean…', forecast: 'Sales forecast'
};
// When no period is named
const DEFAULT_PERIOD = {sales: 'today', collections: 'today', expenses: 'today', cashflow: 'today', overview: 'today',
  purchases: 'this month', profit: 'this month', gst: 'this month', top_products: 'this month', unpaid: 'all', invoice: 'all', debtors: 'now', stock: 'now'};
const EXAMPLES = {
  sales: 'How many orders today?', collections: 'How much did customers pay today?', unpaid: 'Which bills are unpaid?',
  debtors: 'Who owes me money?', expenses: 'How much did I spend this month?', purchases: 'Stock bought this month',
  cashflow: 'Money in and out today', profit: 'Profit this month', gst: 'GST to pay this month', top_products: 'Best selling products this month',
  stock: 'What is running low?', invoice: 'Show invoice #1004', overview: 'How is business today?', calculate: '18% GST on 2400'
};
const SUGGESTIONS = ['How many orders today?', 'How much did customers pay today?', 'How much did I spend this month?', 'Who owes me money?', 'Profit this month'];
// Requests to change, send or remove things. The assistant only reads.
const ACTION = /^(?:please |pls |plz )?(?:delete|remove|erase|cancel|undo|edit|modify|update|change|increase|decrease|raise|lower|reduce|set|add (?:a |an |new )?(?:product|customer|expense|item|order|sale)|record|create|make (?:a |an )?(?:bill|invoice|order)|send|message|whatsapp|sms|email|call|remind|notify|pay|refund|transfer|book|order (?:more|from|new)|mita|mitao|hatao|badlo|bhejo|pathao|muche|kete)\b|\b(?:mita do|hata do|badal do|bhej do|pathiye dao|muche dao|delete (?:kar|koro)|change (?:kar|koro)|send (?:kar|koro))\b/;

const rupee = value => value == null ? '—' : '₹' + Number(value).toLocaleString('en-IN', {minimumFractionDigits: Number.isInteger(Number(value)) ? 0 : 2, maximumFractionDigits: 2});
const count = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
const listNames = names => names.length <= 1 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];

function resolvePeriod(intent, text, now) {
  const named = understand.parsePeriod(text, now);
  const todayIso = understand.toIso(now);
  if (named) return named;
  const fallback = DEFAULT_PERIOD[intent];
  if (fallback === 'today') return {from: todayIso, to: todayIso, label: 'today', assumed: true};
  if (fallback === 'this month') return {from: todayIso.slice(0, 8) + '01', to: todayIso, label: 'this month', assumed: true};
  return {from: '', to: '', label: fallback === 'now' ? 'now' : 'all time', assumed: true};
}

// The equally long period just before, for "up/down from" sentences
function previousPeriod(period) {
  if (!period.from) return null;
  const DAY = 86400000;
  const days = Math.round((Date.parse(period.to) - Date.parse(period.from)) / DAY) + 1;
  if (days > 400) return null;
  const shift = (iso, n) => new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10);
  const label = period.label === 'today' ? 'yesterday' : period.label === 'yesterday' ? 'the day before'
    : period.label === 'this week' || period.label === 'last week' ? 'the week before'
      : /month/.test(period.label) ? 'the same days of the month before' : days === 1 ? 'the day before' : 'the ' + count(days, 'day') + ' before';
  if (/month/.test(period.label)) {
    // Calendar months compare to the same span of the previous month
    const [y, m, d] = period.from.split('-').map(Number);
    const start = new Date(Date.UTC(y, m - 2, d)).toISOString().slice(0, 10);
    return {from: start, to: shift(start, days - 1), label: period.label === 'last month' ? 'the month before' : label};
  }
  return {from: shift(period.from, -days), to: shift(period.from, -1), label};
}

const HEADLINE = {sales: 'billed', collections: 'received', expenses: 'spent', purchases: 'total', cashflow: 'net', profit: 'netProfit', overview: 'billed'};
function comparison(db, intent, ctx, period, current) {
  const key = HEADLINE[intent];
  const before = previousPeriod(period);
  if (!key || !before || current.summary[key] == null) return null;
  const old = report(db, intent, {...ctx, from: before.from, to: before.to}).summary[key];
  if (old == null) return null;
  return {label: before.label, from: before.from, to: before.to, key, value: old, change: Math.round((current.summary[key] - old) * 100) / 100};
}

function trend(cmp, noun) {
  if (!cmp) return '';
  if (!cmp.value && !cmp.change) return '';
  if (!cmp.change) return ' That is the same as ' + cmp.label + '.';
  const pct = cmp.value ? Math.round(Math.abs(cmp.change) / Math.abs(cmp.value) * 100) : null;
  return ' That is ' + rupee(Math.abs(cmp.change)) + (cmp.change > 0 ? ' more' : ' less') + (noun ? ' ' + noun : '') + ' than ' + cmp.label +
    (pct !== null && pct <= 999 ? ' (' + (cmp.change > 0 ? 'up ' : 'down ') + pct + '%)' : '') + '.';
}

// One or two sentences a shopkeeper can read at a glance
function explain(r, ctx = {}) {
  const s = r.summary || {};
  const label = r.label || '';
  const when = label === 'all time' ? 'in all your records' : label === 'now' ? 'right now' : /^(today|yesterday|day before yesterday)$/.test(label) ? label
    : /^(this|last) /.test(label) ? label : /^(\w+day )?\d{1,2} \w{3} \d{4}$/.test(label) ? 'on ' + label.replace(/^\w+day /, '') : /–/.test(label) ? 'from ' + label.replace(' – ', ' to ') : 'in ' + label;
  const who = ctx.customers && ctx.customers.length ? ' from ' + listNames(ctx.customers.map(c => c.name)) : '';
  const via = ctx.mode ? ' by ' + (ctx.mode === 'upi' ? 'UPI' : ctx.mode) : '';
  switch (r.intent) {
    case 'sales':
      if ('units' in s) return s.units ? 'You sold ' + count(s.units, 'unit') + ' of ' + listNames([...new Set(r.rows.map(x => x.product))]) + ' ' + when + ' across ' + count(s.orders, 'order') + ', worth ' + rupee(s.revenue) + ' before GST.'
        : 'No sales of ' + listNames((ctx.products || []).map(p => p.name)) + ' ' + when + '.';
      if (!s.orders) return 'No completed orders' + via + who + ' ' + when + '.' + trend(r.compare, 'in sales');
      return 'You completed ' + count(s.orders, 'order') + via + who + ' ' + when + ', billing ' + rupee(s.billed) + ' in total (including ' + rupee(s.gst) + ' GST). ' +
        'The average bill was ' + rupee(Math.round(s.billed / s.orders * 100) / 100) + '.' + trend(r.compare, 'in sales');
    case 'collections':
      if (!s.received) return 'No money was received' + via + who + ' ' + when + '.';
      return 'You received ' + rupee(s.received) + via + who + ' ' + when + '.' + (s.repayments ? ' Of this, ' + rupee(s.repayments) + ' was customers paying back khata dues.' : '') + trend(r.compare);
    case 'unpaid':
      if (!r.rows.length) return 'Every credit bill' + who + ' ' + (r.label === 'all time' ? '' : when + ' ') + 'is fully paid.';
      return (s.openInvoices ? count(s.openInvoices, 'bill') + who + (s.openInvoices === 1 ? ' still has ' : ' still have ') + rupee(s.knownDue) + ' unpaid.' : 'No credit bill' + who + ' has a known unpaid balance.') +
        (s.historicalUnknown ? ' ' + count(s.historicalUnknown, 'older bill') + (s.historicalUnknown === 1 ? ' cannot be matched to payments, so its balance is shown as a dash.' : ' cannot be matched to payments, so their balances are shown as a dash.') : '');
    case 'debtors':
      if (!s.accounts) return who ? listNames(ctx.customers.map(c => c.name)) + ' owes you nothing right now.' : 'Nobody owes you money right now.';
      if ((ctx.customers && ctx.customers.length === 1) || s.accounts === 1) return r.rows[0].customer + ' owes you ' + rupee(r.rows[0].outstanding) + ' right now.';
      return count(s.accounts, 'customer') + (s.accounts === 1 ? ' owes you ' : ' owe you ') + rupee(s.receivable) + ' in total. ' + r.rows[0].customer + ' owes the most: ' + rupee(r.rows[0].outstanding) + '.';
    case 'expenses':
      if (!s.entries) return 'No ' + (ctx.category ? ctx.category.toLowerCase() + ' ' : '') + 'expenses were recorded ' + when + '.';
      return 'You spent ' + rupee(s.spent) + (ctx.category ? ' on ' + ctx.category.toLowerCase() : ' on shop expenses') + ' ' + when + ' (' + count(s.entries, 'entry', 'entries') + ').' + trend(r.compare);
    case 'purchases':
      if ('units' in s) return s.units ? 'You bought ' + count(s.units, 'unit') + ' of ' + listNames([...new Set(r.rows.map(x => x.product))]) + ' ' + when + ' for ' + rupee(s.spent) + ' including GST.' : 'You did not buy ' + listNames((ctx.products || []).map(p => p.name)) + ' ' + when + '.';
      if (!s.bills) return 'No supplier bills were recorded ' + when + '.';
      return 'You paid suppliers ' + rupee(s.total) + ' for stock ' + when + ' across ' + count(s.bills, 'bill') + ', including ' + rupee(s.gst) + ' GST you can claim back.' + trend(r.compare);
    case 'cashflow':
      if (!s.moneyIn && !s.moneyOut) return 'No money came in or went out ' + when + '.';
      return rupee(s.moneyIn) + ' came in and ' + rupee(s.moneyOut) + ' went out ' + when + '. ' +
        (s.net >= 0 ? 'You are ' + rupee(s.net) + ' up.' : 'You are ' + rupee(-s.net) + ' down.');
    case 'profit':
      if (s.grossProfit == null) return 'I cannot work out profit ' + when + ' because ' + (s.netSales ? 'the items sold have no cost price. Add cost prices to products or record supplier bills.' : 'there were no sales.');
      return 'After paying for the goods you sold, you made ' + rupee(s.grossProfit) + ' gross profit ' + when + '. ' +
        'After ' + rupee(s.expenses) + ' of shop expenses, ' + (s.netProfit >= 0 ? 'you kept ' + rupee(s.netProfit) + ' as net profit.' : 'you made a loss of ' + rupee(-s.netProfit) + '.') +
        (r.coverage < 1 ? ' Some orders have no cost price, so this is a partial figure.' : '');
    case 'gst':
      return 'You charged ' + rupee(s.outputGst) + ' GST on sales and paid ' + rupee(s.inputGst) + ' GST on supplier bills ' + when + '. ' +
        (s.gstPayable >= 0 ? 'So about ' + rupee(s.gstPayable) + ' is due to the government.' : 'So you have ' + rupee(-s.gstPayable) + ' of credit to carry forward.');
    case 'top_products':
      if ('notSold' in s) return r.rows.length ? (s.notSold ? count(s.notSold, 'product') + ' did not sell at all ' + when + '. ' : '') + 'The slowest is ' + r.rows[0].product + ' with ' + count(r.rows[0].units, 'unit') + ' sold.' : 'There are no products yet.';
      if (!r.rows.length) return 'Nothing was sold ' + when + '.';
      return r.rows[0].product + ' earned the most ' + when + ': ' + rupee(r.rows[0].revenue) + ' from ' + count(r.rows[0].units, 'unit') + '.' +
        (r.rows[1] ? ' Next is ' + r.rows[1].product + ' at ' + rupee(r.rows[1].revenue) + '.' : '');
    case 'stock':
      if (ctx.products && ctx.products.length) return r.rows.map(x => x.product + ': ' + count(x.sellable, 'unit') + ' ready to sell' + (x.status === 'OK' ? '' : ' (' + x.status.toLowerCase() + ')')).join('. ') + '.';
      if (!r.rows.length) return 'Every product is above its reorder level. Your stock is worth ' + rupee(s.valueAtPrice) + ' at selling price.';
      return count(r.rows.length, 'product') + ' need restocking. ' + r.rows.slice(0, 3).map(x => x.product + ' has ' + x.sellable + ' left').join(', ') + '.';
    case 'invoice': {
      const b = r.rows[0];
      return 'Invoice #' + b.invoice + ' for ' + (b.customer || 'a walk-in customer') + ' on ' + understand.fmt(b.date) + ' came to ' + rupee(s.total) + ' (' + (b.mode === 'upi' ? 'UPI' : b.mode) + ').' +
        (b.status === 'cancelled' ? ' It was cancelled.' : b.outstanding === null ? ' Older credit payments cannot be matched to this bill.' : b.outstanding > 0 ? ' ' + rupee(b.outstanding) + ' is still unpaid.' : ' It is fully paid.');
    }
    case 'overview':
      if (!s.orders && !s.collected && !s.moneyOut) return 'Nothing was recorded ' + when + ' yet.';
      return 'You made ' + count(s.orders, 'sale') + ' worth ' + rupee(s.billed) + ' ' + when + ' and received ' + rupee(s.collected) + '. ' +
        rupee(s.moneyOut) + ' went out on expenses and stock, so cash is ' + (s.netCash >= 0 ? 'up ' + rupee(s.netCash) : 'down ' + rupee(-s.netCash)) + '.' +
        (s.netProfit != null ? ' Net profit: ' + rupee(s.netProfit) + '.' : '') + (s.receivable ? ' Customers owe you ' + rupee(s.receivable) + ' in total.' : '');
    default:
      return '';
  }
}

function reply(intent, say, extra = {}) {
  return {intent, title: TITLES[intent], say, from: '', to: '', label: '', summary: {}, rows: [], note: '', ...extra};
}
function clarify(say, suggestions) {
  return reply('clarify', say, {suggestions: suggestions && suggestions.length ? suggestions : SUGGESTIONS});
}

function answer(db, input, now = today()) {
  if (typeof input !== 'string' || !input.trim() || input.length > 400) throw Error('Enter a question of up to 400 characters.');
  const text = input.trim();
  const q = understand.normalize(text);
  try {
    // Kept rule: “forecast” followed by an exact SKU or product name
    if (/^(forecast|predict)\b/.test(q)) {
      const term = q.replace(/^(forecast|predict)\s*/, '').replace(/\s+(for )?next week[?.!]?$/, '').trim();
      const products = (db.products || []).filter(p => (p.sku || '').toLowerCase() === term || p.name.toLowerCase() === term);
      if (products.length !== 1) return clarify('Type “forecast” followed by an exact SKU or product name, for example “forecast GRN-001”.');
      const f = forecast(db, products[0], now);
      return {...f, title: TITLES.forecast, label: 'next 7 days', say: f.summary.estimatedUnits != null
        ? 'I expect about ' + count(f.summary.estimatedUnits, 'unit') + ' of ' + products[0].name + ' to sell in the next 7 days.' : f.note};
    }
    if (ACTION.test(q)) {
      return reply('unsupported', 'I can only read your records, so I cannot change, delete or send anything. Use the billing and owner pages to make changes.', {suggestions: SUGGESTIONS});
    }
    // A future or impossible date is explained before anything else
    const named = understand.parsePeriod(text, now);
    let ranked = rank(model, text, db);
    // Calculations never carry dates: “sales from 2026-12-01 to 2026-12-05” is a report
    if (ranked[0].intent === 'calculate' && named && /\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4}/.test(q)) {
      const rest = ranked.filter(r => r.intent !== 'calculate');
      const total = rest.reduce((a, r) => a + r.p, 0);
      ranked = rest.map(r => ({intent: r.intent, p: r.p / total}));
    }
    const top = ranked[0];
    if (top.p < policy.threshold) {
      const options = ranked.filter(r => EXAMPLES[r.intent]).slice(0, 3).map(r => EXAMPLES[r.intent]);
      return clarify('I am not sure what you mean. Did you want one of these?', options);
    }
    const intent = top.intent;
    if (intent === 'help') {
      return reply('help', 'Ask me about your shop in English, Hindi or Bengali words, for example orders, money received, expenses, stock, profit or GST. I answer from your own records.',
        {suggestions: SUGGESTIONS.concat(['Best selling products this month', 'What is running low?', '18% GST on 2400'])});
    }
    if (intent === 'unsupported') {
      return reply('unsupported', 'I can only answer questions about your shop records and shop calculations.', {suggestions: SUGGESTIONS});
    }
    if (intent === 'calculate') return {from: '', to: '', label: '', note: '', ...calculate(text)};

    const ctx = {};
    const modes = understand.paymentModes(text);
    if (modes.length === 1 && ['sales', 'collections', 'purchases'].includes(intent)) ctx.mode = modes[0];
    if (['sales', 'collections', 'unpaid', 'debtors'].includes(intent)) {
      const people = understand.matchCustomers(db.customers, text);
      if (people.length) ctx.customers = people;
    }
    if (['sales', 'purchases', 'profit', 'stock'].includes(intent)) {
      const products = understand.matchProducts(db.products, text);
      if (products.length) ctx.products = products;
    }
    if (intent === 'expenses') ctx.category = understand.matchCategory(db.expenses, text);
    if (intent === 'top_products') ctx.slow = /\b(not selling|slow|slowest|least|worst|dead|kam bik|nahi bik|bikta nahi|bikche na|kom bikri|lowest)\b/.test(q);
    if (intent === 'invoice') {
      ctx.invoice = understand.invoiceNumber(text);
      if (ctx.invoice == null) return clarify('Which invoice? Give me its number, for example “invoice #1004”.');
    }
    const period = resolvePeriod(intent, text, now);
    Object.assign(ctx, {from: period.from, to: period.to});
    const r = report(db, intent, ctx);
    if (!r) return clarify('I could not find invoice #' + ctx.invoice + '. Check the number on the bill.');
    r.title = TITLES[intent];
    r.label = r.from || r.intent === 'invoice' ? (r.intent === 'invoice' ? '' : period.label) : (r.intent === 'debtors' || r.intent === 'stock' ? 'now' : 'all time');
    r.compare = comparison(db, intent, ctx, {...period, from: r.from, to: r.to}, r);
    r.say = explain(r, ctx);
    if (period.assumed && r.from && !['debtors', 'stock'].includes(intent)) r.say += ' (Showing ' + period.label + '. Name a day, week or month to change it.)';
    if (!period.assumed && ['debtors', 'stock'].includes(intent)) r.say += ' These figures are always as of now.';
    r.understood = {confidence: Math.round(top.p * 100) / 100, mode: ctx.mode || null, customers: (ctx.customers || []).map(c => c.name),
      products: (ctx.products || []).map(p => p.name), category: ctx.category || null};
    return r;
  } catch (error) {
    if (error.clarify) return clarify(error.message, error.suggestions);
    throw error;
  }
}
module.exports = {answer, explain, policy};
