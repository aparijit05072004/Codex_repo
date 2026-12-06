'use strict';
// Reads the details in a shopkeeper's question: the period, payment mode,
// products, customers, expense category and invoice number. Products and
// customers are matched against the shop's own records. Dates use India time.

const DAY = 86400000;

class Clarify extends Error {
  constructor(message, suggestions) { super(message); this.clarify = true; this.suggestions = suggestions || []; }
}

function normalize(text) {
  return String(text || '').toLowerCase().normalize('NFKC')
    .replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------- dates
function toIso(value) {
  const raw = String(value || '').trim();
  const iso = raw.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, '$3-$2-$1');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const date = new Date(iso + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === iso ? iso : '';
}
const add = (iso, days) => new Date(Date.parse(iso) + days * DAY).toISOString().slice(0, 10);
const weekday = iso => (new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7; // Monday = 0
const monthEnd = (y, m) => new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
const pad = n => String(n).padStart(2, '0');
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_RE = '(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)';
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const monthIndex = name => MONTHS.indexOf(name.slice(0, 3));
const fmt = iso => { const [y, m, d] = iso.split('-').map(Number); return d + ' ' + MONTHS[m - 1][0].toUpperCase() + MONTHS[m - 1].slice(1, 3) + ' ' + y; };

function dayOf(y, m, d, today) {
  const iso = toIso(y + '-' + pad(m + 1) + '-' + pad(d));
  if (!iso) throw new Clarify('That date does not exist. Use a real date such as 5 Dec or 2026-12-05.');
  return iso;
}

// Returns {from, to, label} with ISO dates, {from:'', to:'', label:'all time'},
// or null when the question names no period. Throws Clarify for unusable dates.
function parsePeriod(text, now) {
  const q = normalize(text);
  const today = toIso(now);
  if (!today) throw Error('A valid current date is required.');
  const [year, month] = today.split('-').map(Number);
  const range = (from, to, label) => {
    if (from > today) throw new Clarify('I can only report on dates up to today. For a sales estimate, type “forecast” and a product name.');
    return {from, to: to > today ? today : to, label};
  };

  const isoDates = (q.match(/\b\d{4}-\d{2}-\d{2}\b/g) || []).concat((q.match(/\b\d{2}\/\d{2}\/\d{4}\b/g) || []));
  if (isoDates.length) {
    const days = isoDates.map(toIso);
    if (days.some(d => !d)) throw new Clarify('That date does not exist. Use a real date such as 2026-12-05.');
    if (days.length > 2) throw new Clarify('Use one date or a range of two dates.');
    const [a, b] = days.length === 2 ? days.sort() : [days[0], days[0]];
    return range(a, b, a === b ? fmt(a) : fmt(a) + ' – ' + fmt(b));
  }
  let m = q.match(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+' + MONTH_RE + '\\b(?:\\s+(\\d{4}))?')) ||
    q.match(new RegExp('\\b' + MONTH_RE + '\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\d)(?:\\s*,?\\s*(\\d{4}))?'));
  if (m) {
    const [d, name, y] = /^\d/.test(m[1]) ? [m[1], m[2], m[3]] : [m[2], m[1], m[3]];
    let iso = dayOf(y ? Number(y) : year, monthIndex(name), Number(d));
    if (!y && iso > today) iso = dayOf(year - 1, monthIndex(name), Number(d));
    return range(iso, iso, fmt(iso));
  }
  m = q.match(/\b(\d{1,2})\/(\d{1,2})\b(?!\/)/);
  if (m) {
    let iso = dayOf(year, Number(m[2]) - 1, Number(m[1]));
    if (iso > today) iso = dayOf(year - 1, Number(m[2]) - 1, Number(m[1]));
    return range(iso, iso, fmt(iso));
  }
  if (/\b(tomorrow|next (week|month|year)|agle (hafte|mahine|saal)|aagami|porer (soptah|mash))\b/.test(q)) {
    throw new Clarify('I can only report on dates up to today. For a sales estimate, type “forecast” and a product name.');
  }
  if (/\b(all time|all dates|ever|so far|till now|till date|to date|until now|ab tak|abhi tak|shuru se|ekhon porjonto|shuru theke|total ever|lifetime)\b/.test(q) &&
      !/\b(month|year|week) to date\b/.test(q)) return {from: '', to: '', label: 'all time'};
  if (/\b(day before yesterday|parso|porshu|porshudin)\b/.test(q)) { const d = add(today, -2); return range(d, d, 'day before yesterday'); }
  if (/\b(yesterday|yday|kal|kalke|gotokal|goto kal|gatkal|kaal)\b/.test(q)) { const d = add(today, -1); return range(d, d, 'yesterday'); }
  m = q.match(/\b(?:last|past|previous|pichle|pichhle|gato|goto|sesh)\s+(\d{1,3})\s*(?:days?|din|diner|dine)\b/);
  if (m) {
    const n = Number(m[1]);
    if (n < 1 || n > 400) throw new Clarify('Choose a period of 1 to 400 days.');
    return range(add(today, 1 - n), today, 'last ' + n + ' days');
  }
  if (/\b(last|previous|pichle|pichhle|pichla|gato|goto|gelo|ager)\s+(week|hafte|hafta|saptah|soptah|soptahe|soptaho|sapta)\b/.test(q)) {
    const start = add(today, -weekday(today) - 7);
    return range(start, add(start, 6), 'last week');
  }
  if (/\b(this|current|is|iss|ei|cholti)\s+(week|hafte|hafta|saptah|soptah|soptahe|soptaho|sapta)\b|\bweek to date\b|\bthis wk\b/.test(q)) {
    return range(add(today, -weekday(today)), today, 'this week');
  }
  if (/\b(last|previous|pichle|pichhle|pichla|gato|goto|gelo|ager)\s+(month|mahine|mahina|maheene|mash|mashe|maas|mnth)\b/.test(q)) {
    const y = month === 1 ? year - 1 : year, mm = month === 1 ? 11 : month - 2;
    return range(y + '-' + pad(mm + 1) + '-01', monthEnd(y, mm), 'last month');
  }
  if (/\b(this|current|is|iss|ei|cholti)\s+(month|mahine|mahina|maheene|mash|mashe|maas|mnth)\b|\bmonth to date\b|\bmtd\b/.test(q)) {
    return range(today.slice(0, 8) + '01', today, 'this month');
  }
  if (/\b(this|current)\s+(financial year|fy)\b|\bthis fy\b/.test(q)) {
    const start = (month >= 4 ? year : year - 1) + '-04-01';
    return range(start, today, 'this financial year');
  }
  if (/\b(last|previous|pichle|gato)\s+(year|saal|bochor|bochhor)\b/.test(q)) {
    return range((year - 1) + '-01-01', (year - 1) + '-12-31', 'last year');
  }
  if (/\b(this|current|is|iss|ei)\s+(year|saal|bochor|bochhor)\b|\byear to date\b|\bytd\b/.test(q)) {
    return range(year + '-01-01', today, 'this year');
  }
  m = q.match(new RegExp('\\b' + MONTH_RE + '\\b(?:\\s+(\\d{4}))?'));
  if (m && !(m[1] === 'may' && !/\bmay\s+(\d{4}|month|sales|mahine)\b|\b(in|of|during|for|ki|er|e)\s+may\b/.test(q))) {
    const mm = monthIndex(m[1]);
    let y = m[2] ? Number(m[2]) : year;
    if (!m[2] && y + '-' + pad(mm + 1) + '-01' > today) y--;
    return range(y + '-' + pad(mm + 1) + '-01', monthEnd(y, mm), MONTHS[mm][0].toUpperCase() + MONTHS[mm].slice(1) + ' ' + y);
  }
  m = q.match(new RegExp('\\b(?:on |last )?(' + WEEKDAYS.join('|') + ')\\b'));
  if (m) {
    const back = (weekday(today) - WEEKDAYS.indexOf(m[1]) + 7) % 7;
    const d = add(today, -back);
    return range(d, d, m[1][0].toUpperCase() + m[1].slice(1) + ' ' + fmt(d));
  }
  if (/\b(today|todays|today's|tday|aaj|aj|ajke|ajker|aajke|aaj ka|aaj ki|abhi|now)\b/.test(q)) return range(today, today, 'today');
  if (/\b(between|since|before|after|from)\b.*\d/.test(q)) {
    throw new Clarify('For a custom range, write two dates such as “2026-11-01 to 2026-11-30”.');
  }
  return null;
}

// ---------------------------------------------------------------- payment modes
const MODE_WORDS = {
  cash: /\b(cash|nagad|naqad|nakad|nagod|cash e)\b/,
  upi: /\b(upi|gpay|google pay|phonepe|phone pe|paytm|bhim|online|qr)\b/,
  khata: /\b(khata|khaata|udhaar|udhar|udhari|credit|dhar|dhaar|baki khata)\b/
};
function paymentModes(text) {
  const q = normalize(text);
  return Object.keys(MODE_WORDS).filter(mode => MODE_WORDS[mode].test(q));
}

// ---------------------------------------------------------------- catalog and people
// Words in product names that describe rather than name the product
const DESCRIPTIVE = new Set(('pure fresh premium special classic organic natural thick thin cold pressed pasteurized pasteurised unpolished ' +
  'table filter blend concentrate fine extra super gold best new pack packet pkt box bag jar btl bottle block loose small large big medium ' +
  'kg gm g ml ltr litre liter l the and of with for a in on cow').split(' '));
// Everyday words for the same product, in both directions (“chawal” finds rice, “tea” finds chai)
const SYNONYM_GROUPS = [
  ['rice', 'chawal', 'chaawal', 'chal', 'basmati'], ['dal', 'daal', 'dhal', 'lentil', 'lentils', 'pulses', 'toor', 'arhar'],
  ['oil', 'tel', 'tael'], ['ghee', 'ghi'], ['tea', 'chai', 'cha', 'chaa'], ['coffee', 'kaafi', 'kofi'],
  ['sugar', 'chini', 'cheeni'], ['jaggery', 'gur', 'gud'], ['butter', 'makhan', 'makhon'], ['salt', 'namak', 'nun', 'noon'],
  ['flour', 'atta', 'aata', 'ata', 'maida'], ['poha', 'chira', 'chura', 'flattened'], ['chilli', 'mirch', 'lanka', 'chili', 'chilly'],
  ['milk', 'doodh', 'dudh'], ['sherbet', 'sharbat', 'shorbot'], ['soap', 'sabun', 'saban'], ['biscuit', 'biscuits', 'biskut']
];
const SYNONYMS = {};
for (const group of SYNONYM_GROUPS) for (const w of group) SYNONYMS[w] = group.filter(x => x !== w);
// Question words that never name a product, even when they appear in a product name
const QUESTION_WORDS = new Set(('total sale sales sold sell bill bills order orders invoice stock profit money paid pay payment cash upi khata ' +
  'today week month year expense expenses gst tax price cost left low top best customer customers how much many what which show list').split(' '));
const words = text => normalize(text).match(/[\p{L}\p{N}]+/gu) || [];
function nameWords(name) {
  return words(name).filter(w => w.length > 2 && !/^\d/.test(w) && !DESCRIPTIVE.has(w) && !QUESTION_WORDS.has(w));
}
// Products whose distinctive name words or SKU appear in the question
function matchProducts(products, text) {
  const q = new Set(words(text));
  const raw = normalize(text);
  let best = [], bestScore = 0;
  for (const p of products || []) {
    let score = p.sku && new RegExp('\\b' + p.sku.toLowerCase().replace(/[^a-z0-9]/g, '\\W?') + '\\b').test(raw) ? 3 : 0;
    for (const w of nameWords(p.name)) {
      if (q.has(w) || q.has(w + 's') || (w.endsWith('s') && q.has(w.slice(0, -1)))) score++;
      else if ((SYNONYMS[w] || []).some(s => q.has(s))) score++;
    }
    if (score > bestScore) { best = [p]; bestScore = score; } else if (score && score === bestScore) best.push(p);
  }
  return best;
}
function matchCustomers(customers, text) {
  const q = ' ' + words(text).join(' ') + ' ';
  const found = (customers || []).filter(c => {
    const full = words(c.name).join(' ');
    const first = words(c.name)[0] || '';
    return (full && q.includes(' ' + full + ' ')) || (first.length > 2 && q.includes(' ' + first + ' '));
  });
  return found;
}
function matchCategory(expenses, text) {
  const q = ' ' + words(text).join(' ') + ' ';
  const categories = [...new Set((expenses || []).map(e => e.category))];
  return categories.find(c => q.includes(' ' + words(c).join(' ') + ' ')) || null;
}
const UNIT_AFTER = '(?!\\s*(?:kg|kgs|g|gm|gms|grams?|l|ltr|litres?|liters?|ml|pcs|pieces|units?|bags?|packets?|pkts?|boxes|jars?|bottles?|%|percent|rupees|rs|taka))';
function invoiceNumber(text) {
  const q = normalize(text);
  const m = q.match(new RegExp('#\\s*(\\d{1,9})\\b')) ||
    q.match(new RegExp('\\b(?:invoice|inv|bill|order|receipt)\\s*(?:no\\.?|number|num)?\\s*#?\\s*-?\\s*(\\d{1,9})\\b' + UNIT_AFTER)) ||
    q.match(new RegExp('\\b(\\d{3,9})\\s*(?:number|no\\.?|nombor)?\\s*(?:er\\s+|ka\\s+|wala\\s+)?(?:bill|invoice|order)\\b'));
  return m ? Number(m[1]) : null;
}

// ---------------------------------------------------------------- classifier features
// Masks shop-specific names so the model learns sentence shapes, not catalogs
function maskEntities(text, db) {
  let q = normalize(text);
  const replace = (list, token) => {
    for (const term of list.filter(Boolean).sort((a, b) => b.length - a.length)) {
      q = q.replace(new RegExp('\\b' + term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'g'), token);
    }
  };
  if (db) {
    const productWords = new Set();
    for (const p of db.products || []) for (const w of nameWords(p.name)) { productWords.add(w); (SYNONYMS[w] || []).forEach(s => productWords.add(s)); }
    replace([...productWords], ' xproduct ');
    replace((db.customers || []).flatMap(c => [words(c.name).join(' '), words(c.name)[0]]).filter(w => w && w.length > 2), ' xcustomer ');
  }
  return q.replace(/#\s*\d+/g, ' xnum ').replace(/\d+(?:[.,]\d+)*/g, ' xnum ').replace(/\s+/g, ' ').trim();
}
function features(masked) {
  const tokens = masked.match(/[\p{L}\p{N}%+*\/x-]+/gu) || [];
  const out = new Set();
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    out.add('w:' + t);
    out.add('b:' + (i ? tokens[i - 1] : '^') + '_' + t);
    if (/^[\p{L}]+$/u.test(t) && t.length > 2) {
      const padded = '<' + t + '>';
      for (let n = 3; n <= 4; n++) for (let j = 0; j + n <= padded.length; j++) out.add('c:' + padded.slice(j, j + n));
    }
  }
  if (tokens.length) out.add('b:' + tokens[tokens.length - 1] + '_$');
  return [...out];
}

module.exports = {Clarify, normalize, toIso, parsePeriod, paymentModes, matchProducts, matchCustomers, matchCategory, invoiceNumber, maskEntities, features, fmt};
