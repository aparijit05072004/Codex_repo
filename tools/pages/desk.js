'use strict';
const {dispatch} = require('./router');
const {today} = require('../../lib/dates');
const {day} = require('../../lib/owner');
const {render} = require('../../lib/invoice');
require('../../routes/customers');
require('../../routes/orders');
require('../../routes/owner');
require('../../routes/products');
require('../../routes/reports');

function sample() {
  const db = {products:[],orders:[],customers:[],settlements:[],expenses:[],auditLog:[],
    nextOrderId:1001,nextSettlementId:501};
  function post(path, body) {
    const res = dispatch(db, 'POST', new URL(path,'https://sample.invalid'), body);
    if (res.status >= 400) throw Error('Sample setup: '+res.body.error);
    return res.body;
  }
  for (const [name,sku,hsn,price,stock,category] of [
    ['Sona Masoori Rice','RICE-5KG','1006',500,48,'Staples & Grains'],
    ['Cultured Ghee','GHEE-250','0405',250,32,'Dairy & Ghee'],
    ['Assam Breakfast Tea','TEA-250','0902',180,24,'Beverages & Packaged']
  ]) {
    const product = post('/owner/register/product',{name,sku,hsn,price,stock});
    product.category = category;
  }
  const customer = post('/owner/register/customer',{name:'Mira Stores',limit:10000});
  const credit = post('/orders',{items:[{id:1,qty:2}],customerId:customer.id,paymentMode:'khata'});
  const date = day(today());
  const yesterday = new Date(Date.parse(date)-86400000).toISOString().slice(0,10);
  credit.date = yesterday.replace(/^(\d{4})-(\d{2})-(\d{2})$/,'$3/$2/$1');
  post('/orders',{items:[{id:1,qty:1}],paymentMode:'cash'});
  post('/orders',{items:[{id:2,qty:1}],paymentMode:'upi',customer:'Walk-in'});
  post('/customers/'+customer.id+'/settle',{amount:400,mode:'upi',orderId:credit.id});
  post('/owner/expenses',{date,category:'Supplies',description:'Paper bags',amount:83.25,requestId:'sample-bags'});
  return db;
}
function invoice(db,id) {
  const order = db.orders.find(o => o.id === Number(id));
  return order ? render(order) : null;
}
module.exports = {dispatch,sample,invoice};
