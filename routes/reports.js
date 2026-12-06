var express = require('express');
var config = require('../config');
var store = require('../lib/store');
var reports = require('../lib/reports');
var pricing = require('../lib/pricing');
var coupons = require('../lib/coupons');
var insights = require('../lib/insights');
var dates = require('../lib/dates');

var router = express.Router();

router.get('/reports/dashboard', function (req, res) {
  var db = store.read();
  res.json({
    shop: config.shop,
    summary: reports.getDashboardSummary(db),
    recentAudit: (db.auditLog || []).slice(0, 12)
  });
});

// Period overview for the dashboard and assistant: ?from=YYYY-MM-DD&to=YYYY-MM-DD (defaults to the last 30 days)
router.get('/insights', function (req, res) {
  var to = req.query.to || dates.isoKey(dates.today());
  var from = req.query.from || new Date(Date.parse(to) - 29 * 86400000).toISOString().slice(0, 10);
  try { res.json(insights.overview(store.read(), from, to)); }
  catch (err) { res.status(400).json({ error: err.message }); }
});

// Every receipt and payment in a period, newest first
router.get('/money-book', function (req, res) {
  var from = dates.isoKey(req.query.from || ''), to = dates.isoKey(req.query.to || '');
  res.json(insights.moneyBook(store.read(), from, to).slice(0, 500));
});

router.get('/reports/gst-reconciliation', function (req, res) {
  var db = store.read();
  res.json(reports.getGstReconciliation(db));
});

// Cart live preview calculation for the POS drawer
router.post('/pricing/preview', function (req, res) {
  var db = store.read();
  var body = req.body || {};
  var rawItems = body.items || [];
  var resolved = [];

  for (var i = 0; i < rawItems.length; i++) {
    var p = null;
    for (var j = 0; j < db.products.length; j++) {
      if (db.products[j].id == rawItems[i].id) {
        p = db.products[j];
        break;
      }
    }
    if (p && rawItems[i].qty > 0) {
      resolved.push({
        id: p.id,
        name: p.name,
        hsn: p.hsn,
        price: p.price,
        qty: Number(rawItems[i].qty)
      });
    }
  }

  var sub = pricing.subtotal(resolved);
  var code = coupons.normalizeCode(body.coupon);
  var couponStatus = coupons.validate(code, sub);
  var totals = pricing.computeTotals(resolved, couponStatus.valid ? code : '');

  res.json({
    totals: totals,
    couponStatus: couponStatus
  });
});

module.exports = router;
