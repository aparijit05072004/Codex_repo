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
require('../../routes/purchases');

const catalog = [
  {name:'Sona Masoori Rice',sku:'RICE-5KG',hsn:'1006',price:500,cost:430,stock:48,category:'Staples & Grains'},
  {name:'Cultured Ghee',sku:'GHEE-250',hsn:'0405',price:250,cost:205,stock:32,category:'Dairy & Ghee'},
  {name:'Assam Breakfast Tea',sku:'TEA-250',hsn:'0902',price:180,cost:140,stock:24,category:'Beverages & Packaged'}
];
function setSampleCategories(db) {
  for (const {sku,category} of catalog) {
    const product = db.products.find(p => p.sku === sku);
    if (product && product.category === 'General') product.category = category;
  }
  db.sampleCatalogVersion = 1;
}
function sample() {
  const db = {products:[],orders:[],customers:[],settlements:[],expenses:[],auditLog:[],
    nextOrderId:1001,nextSettlementId:501};
  function post(path, body) {
    const res = dispatch(db, 'POST', new URL(path,'https://sample.invalid'), body);
    if (res.status >= 400) throw Error('Sample setup: '+res.body.error);
    return res.body;
  }
  for (const product of catalog) post('/owner/register/product',product);
  setSampleCategories(db);
  const customer = post('/owner/register/customer',{name:'Mira Stores',limit:10000});
  const credit = post('/orders',{items:[{id:1,qty:2}],customerId:customer.id,paymentMode:'khata'});
  const date = day(today());
  const yesterday = new Date(Date.parse(date)-86400000).toISOString().slice(0,10);
  credit.date = yesterday.replace(/^(\d{4})-(\d{2})-(\d{2})$/,'$3/$2/$1');
  post('/orders',{items:[{id:1,qty:1}],paymentMode:'cash'});
  post('/orders',{items:[{id:2,qty:1}],paymentMode:'upi',customer:'Walk-in'});
  post('/customers/'+customer.id+'/settle',{amount:400,mode:'upi',orderId:credit.id});
  post('/purchases',{date,supplier:'Shree Wholesale Traders',mode:'bank',items:[{productId:3,qty:12,unitCost:140}],requestId:'sample-tea-restock'});
  post('/owner/expenses',{date,category:'Supplies',description:'Paper bags',amount:83.25,requestId:'sample-bags'});
  return db;
}
function invoice(db,id) {
  const order = db.orders.find(o => o.id === Number(id));
  return order ? render(order) : null;
}
module.exports = {dispatch,sample,invoice,setSampleCategories};
