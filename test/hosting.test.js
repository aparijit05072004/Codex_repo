const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const openStore = require('../lib/sqlite-store');
const access = require('../lib/access');

test('durable store rejects stale updates; production requires credentials', () => {
  const s = openStore(':memory:', () => ({orders:[]}));
  try {
    const a = s.read(), b = s.read();
    a.orders.push(1001); s.write(a);
    assert.throws(() => s.write(b), /changed/);
    assert.deepEqual(s.read().orders,[1001]);
    assert.throws(() => access({NODE_ENV:'production'}),/requires/);
  } finally {s.close();}
});

test('authenticated shop runs from setup through a credit sale, payment, invoice, expense and report', async t => {
  process.env.NODE_ENV = 'production';
  process.env.OWNER_PASSWORD = randomUUID();
  process.env.OWNER_USER = 'owner';
  process.env.SHOPLEDGER_SQLITE = ':memory:';
  process.env.SHOPLEDGER_EXPORT_KEY = randomUUID();
  delete process.env.SHOPLEDGER_SEED;
  const app = require('../server');
  const server = await new Promise((resolve,reject) => {
    const s = app.listen(0,'127.0.0.1',() => resolve(s)).once('error',reject);
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:'+server.address().port;
  const headers = {Authorization:'Basic '+Buffer.from('owner:'+process.env.OWNER_PASSWORD).toString('base64'),'Content-Type':'application/json'};
  async function post(path,body,status) {
    const res = await fetch(base+'/api/'+path,{method:'POST',headers,body:JSON.stringify(body)});
    const result = await res.json(); assert.equal(res.status,status,JSON.stringify(result)); return result;
  }
  assert.equal((await fetch(base+'/healthz')).status,200);
  assert.equal((await fetch(base+'/api/orders')).status,401);
  assert.equal((await fetch(base+'/owner.html',{headers})).status,200);
  const p = await post('owner/register/product',{name:'Rice',price:'500',cost:'420',sku:'RICE',stock:10,hsn:'1006'},201);
  const c = await post('owner/register/customer',{name:'Test account',limit:5000},201);
  const o = await post('orders',{items:[{id:p.id,qty:2}],paymentMode:'khata',customerId:c.id,coupon:'SAVE10'},201);
  assert.equal(o.total,945);
  await post('customers/'+c.id+'/settle',{amount:'400',mode:'upi',orderId:o.id},201);
  await post('owner/expenses',{amount:'83.50',date:'2026-12-06',description:'Paper rolls',category:'Supplies',requestId:randomUUID()},201);
  assert.equal((await post('owner/ask',{question:'Unpaid invoices'},200)).summary.knownDue,545);
  assert.equal((await post('owner/ask',{question:'How many orders did we complete today?'},200)).summary.orders,1);
  assert.equal((await post('owner/ask',{question:'Collections today'},200)).summary.received,400);
  assert.equal((await post('owner/ask',{question:'Expenses 2026-12-06'},200)).summary.spent,83.50);
  const today = o.date.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/,'$3-$2-$1');
  await post('purchases',{date:today,supplier:'Shree Traders',mode:'bank',items:[{productId:p.id,qty:5,unitCost:'400'}],requestId:randomUUID()},201);
  const view = await (await fetch(base+'/api/insights?from='+today+'&to='+today,{headers})).json();
  assert.equal(view.summary.billed,945);
  assert.equal(view.summary.grossProfit,900-840);
  assert.equal(view.summary.purchases,2100);
  assert.equal(view.stock.lowStock.length,0);
  const detail = await post('owner/ask',{question:'invoice #'+o.id},200);
  assert.equal(detail.payments[0].received,400);
  const html = await (await fetch(base+'/orders/'+o.id+'/invoice',{headers})).text();
  assert.match(html,/₹945\.00/);
  assert.equal((await fetch(base+'/api/admin/export',{headers})).status,403);
  const backup = await (await fetch(base+'/api/admin/export',{headers:{...headers,'X-Export-Key':process.env.SHOPLEDGER_EXPORT_KEY}})).json();
  const restored = openStore(':memory:', () => backup);
  try {
    const data = restored.read();
    assert.equal(data.orders.length,1);
    assert.equal(data.customers[0].balance,545);
    assert.equal(data.expenses[0].amountPaise,8350);
    assert.equal(data.settlements[0].orderId,data.orders[0].id);
  } finally { restored.close(); }
});
