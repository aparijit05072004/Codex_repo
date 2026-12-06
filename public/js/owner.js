'use strict';
const $ = id => document.getElementById(id);
const el = (tag, text) => { const n = document.createElement(tag); if (text != null) n.textContent = text; return n; };
const moneyFields = new Set(('subtotal total discount gst billed paid outstanding knownDue received repayments expense spent opening settled receivable ' +
  'revenue taxable unitCost cost moneyIn moneyOut net netSales costOfGoods grossProfit expenses netProfit outputGst inputGst gstPayable ' +
  'valueAtCost valueAtPrice collected moneyOut netCash amount price profit').split(' '));
function label(key) { return (key[0].toUpperCase() + key.slice(1)).replace(/([a-z])([A-Z])/g, '$1 $2'); }
function display(key, value) {
  if (value == null) return '—';
  return moneyFields.has(key) ? Number(value).toLocaleString('en-IN',{style:'currency',currency:'INR'}) : String(value);
}
async function post(path, body) {
  const res = await fetch('api/owner/' + path, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});
  const data = await res.json();
  if (!res.ok) throw Error(data.error || 'Could not complete request');
  return data;
}
function table(rows, target, onPage) {
  if (!rows.length) { target.append(el('p', 'No matching records.')); return; }
  let page = 0;
  const area = el('div'), scroll = el('div'), grid = el('table'), pages = el('div');
  scroll.className = 'scroll'; pages.className = 'pages'; scroll.append(grid); area.append(scroll,pages); target.append(area);
  function paint() {
    if (onPage) onPage(rows.slice(page*20, page*20+20));
    grid.replaceChildren(); pages.replaceChildren();
    const keys = Object.keys(rows[0]), header = grid.createTHead().insertRow();
    keys.forEach(k => header.append(el('th',label(k))));
    const body = grid.createTBody();
    for (const row of rows.slice(page*20, page*20+20)) {
      const tr = body.insertRow();
      keys.forEach(k => {
        const cell = tr.insertCell();
        if (k === 'invoice' && row[k]) {
          const link = el('a','#'+row[k]); link.href = 'orders/'+encodeURIComponent(row[k])+'/invoice'; link.target = '_blank'; link.rel = 'noopener'; cell.append(link);
        } else cell.textContent = display(k,row[k]);
      });
    }
    if (rows.length > 20) {
      for (const [name,delta] of [['Previous',-1],['Next',1]]) {
        const b = el('button',name); b.disabled = page+delta < 0 || (page+delta)*20 >= rows.length;
        b.onclick = () => { page+=delta; paint(); }; pages.append(b);
      }
      pages.append(el('span','Page '+(page+1)+' of '+Math.ceil(rows.length/20)));
    }
  }
  paint();
}
let sequence = 0;
let lastReport;
let lastQuery = '';
let visibleRows = [];
async function ask(question) {
  const seq = ++sequence, reply = $('reply'); $('question').value = question;
  reply.textContent = 'Reading ledger…';
  try {
    question = resolveOwnerQuestion(question,lastReport,lastQuery,visibleRows);
    const r = await post('ask',{question});
    if (seq !== sequence) return;
    lastReport = r;
    lastQuery = question;
    visibleRows = [];
    reply.replaceChildren(el('h2',r.title || r.intent));
    if (r.say) { const say = el('p', r.say); say.className = 'say'; reply.append(say); }
    if (r.suggestions) {
      const chips = el('div'); chips.className = 'chips';
      for (const s of r.suggestions) { const b = el('button', s); b.type = 'button'; b.onclick = () => ask(s); chips.append(b); }
      reply.append(chips);
    }
    if (['clarify','help','unsupported'].includes(r.intent)) return;
    if (r.from) reply.append(el('p',r.from+' – '+r.to+' · India time'));
    const cards = el('div'); cards.className = 'cards'; reply.append(cards);
    for (const [k,v] of Object.entries(r.summary)) { const c = el('div',label(k)); c.className='card'; c.append(el('strong',display(k,v))); cards.append(c); }
    if (r.note) reply.append(el('p',r.note));
    if (r.rows.length || !['forecast','calculate'].includes(r.intent)) table(r.rows, reply, rows => { visibleRows = rows; });
    if (r.items) { reply.append(el('h3','Items')); table(r.items,reply); }
    if (r.payments) { reply.append(el('h3','Recorded payments')); table(r.payments,reply); }
  } catch (e) { if (seq === sequence) reply.textContent = e.message; }
}
$('ask').onsubmit = e => { e.preventDefault(); ask($('question').value); };
$('examples').onclick = e => { if (e.target.tagName === 'BUTTON') ask(e.target.textContent); };
$('date').value = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
let requestId = crypto.randomUUID();
$('expense').oninput = () => { requestId = crypto.randomUUID(); };
$('expense').onsubmit = async e => {
  e.preventDefault(); const form = e.target, button = form.querySelector('button'); button.disabled=true;
  try {
    const data = Object.fromEntries(new FormData(form)); data.requestId = requestId;
    const entry = await post('expenses',data);
    $('saved').textContent = 'Saved expense #'+entry.id; $('amount').value=''; $('description').value='';
    requestId = crypto.randomUUID(); await ask('Expenses '+data.date);
  } catch (err) { $('saved').textContent = err.message; } finally {button.disabled=false;}
};
ask('Sales today');
for (const type of ['product','customer']) {
  const form = $(type);
  form.onsubmit = async e => {
    e.preventDefault(); const button = form.querySelector('button'), output = form.querySelector('output');
    button.disabled = true;
    try {
      const entry = await post('register/'+type,Object.fromEntries(new FormData(form)));
      output.textContent = ' Added '+entry.name+' (#'+entry.id+')'; form.reset();
    } catch (err) { output.textContent = err.message; } finally {button.disabled=false;}
  };
}
