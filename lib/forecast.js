'use strict';
const {day} = require('./owner');
const {today} = require('./dates');

const DAY = 86400000;
const mean = xs => xs.reduce((s,x) => s+x,0)/xs.length;
const mae = (rows, predict) => mean(rows.map(r => Math.abs(r.y-predict(r))));

// Learn next week's unit sales from earlier complete weeks for this SKU only.
// Validation chooses a lookback; the last four weeks decide whether to show it.
function fit(rows) {
  const x = mean(rows.map(r => r.x)), y = mean(rows.map(r => r.y));
  const variance = rows.reduce((s,r) => s+(r.x-x)**2,0);
  const slope = variance ? rows.reduce((s,r) => s+(r.x-x)*(r.y-y),0)/variance : 0;
  return r => Math.max(0, y+slope*(r.x-x));
}
function forecast(db, product, asOf = today()) {
  const end = Date.parse(day(asOf)), weeks = 26;
  const start = end-weeks*7*DAY, units = Array(weeks).fill(0);
  let first = Infinity;
  for (const o of db.orders) {
    if ((o.status || 'completed') !== 'completed') continue;
    const date = Date.parse(day(o.date));
    if (!Number.isFinite(date) || date >= end) continue;
    const quantity = o.items.filter(it => String(it.id) === String(product.id)).reduce((s,it) => s+Number(it.qty),0);
    if (!quantity) continue;
    first = Math.min(first,date);
    if (date >= start) units[Math.floor((date-start)/(7*DAY))] += quantity;
  }
  const result = {intent:'forecast', from:new Date(end).toISOString().slice(0,10), to:new Date(end+6*DAY).toISOString().slice(0,10),
    summary:{}, rows:[], note:''};
  if (first > start || units.filter(n => n>0).length < 14 || !units.slice(-4).some(n => n>0)) {
    result.note = product.name+' needs 26 weeks of history, sales in 14 weeks, and recent activity for a forecast.';
    return result;
  }
  const candidates = [1,4].map(k => {
    const rows = [];
    for (let i=4; i<weeks; i++) rows.push({x:mean(units.slice(i-k,i)), last:units[i-1], y:units[i]});
    const predict = fit(rows.slice(0,-8));
    return {k,predict,validation:mae(rows.slice(-8,-4),predict),test:rows.slice(-4)};
  });
  const best = candidates.sort((a,b) => a.validation-b.validation)[0];
  const error = mae(best.test,best.predict), baseline = mae(best.test,r => r.last);
  result.rows = [{product:product.name, sku:product.sku, testErrorUnits:+error.toFixed(2), baselineErrorUnits:+baseline.toFixed(2)}];
  if (error >= baseline) {
    result.note = 'Forecast withheld. On the latest four complete weeks, the model did not beat repeating the previous week.';
    return result;
  }
  result.summary = {estimatedUnits:Math.round(best.predict({x:mean(units.slice(-best.k))}))};
  result.note = 'Seven-day unit-sales estimate for '+product.name+'. Error is the average absolute miss on four held-out weeks. Out-of-stock days can hide demand.';
  return result;
}
module.exports = {forecast};
