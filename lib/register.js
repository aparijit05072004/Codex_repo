'use strict';
const {paise} = require('./money');
const config = require('../config');

module.exports = function register(db, type, input) {
  const name = String(input.name || '').trim();
  if (!name || name.length > 100 || /[<>]/.test(name)) throw Error('Enter a name of 1–100 characters without angle brackets.');
  const rows = type === 'product' ? db.products : db.customers;
  const id = rows.reduce((max,r) => Math.max(max, Number(r.id)),0) + 1;
  let entry;
  if (type === 'product') {
    const sku = String(input.sku || '').trim().toUpperCase();
    const price = paise(input.price), stock = Number(input.stock);
    const hasCost = input.cost != null && String(input.cost).trim() !== '';
    const cost = hasCost ? paise(input.cost) : null;
    if (hasCost && !cost) throw Error('Enter the cost price as a positive amount, or leave it empty.');
    if (!/^[A-Z0-9_-]{1,40}$/.test(sku) || rows.some(r => r.sku === sku)) throw Error('Use a unique product SKU.');
    if (!price || !Number.isSafeInteger(stock) || stock < 0 || !Object.hasOwn(config.tax.hsnSlabs,input.hsn)) throw Error('Check the price, stock quantity and HSN.');
    entry = {id,name,sku,stock,price:price/100,hsn:input.hsn,reserved:0,category:'General',unit:'unit'};
    if (cost) entry.cost = cost/100;
  } else {
    const limit = paise(input.limit);
    if (!limit) throw Error('Enter a positive credit limit.');
    entry = {id,name,creditLimit:limit/100,totalBilled:0,totalSettled:0,openingBalance:0,balance:0};
  }
  rows.push(entry);
  return entry;
};
