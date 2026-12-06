'use strict';
const router = require('express').Router();
const store = require('../lib/store');
const {recordPurchase} = require('../lib/purchases');

router.get('/purchases', (req, res) => {
  res.json((store.read().purchases || []).slice(0, 100));
});

router.post('/purchases', (req, res) => {
  const db = store.read();
  let entry;
  try { entry = recordPurchase(db, req.body); }
  catch (err) { return res.status(400).json({error: err.message}); }
  store.appendAudit(db, 'PURCHASE_RECORDED', 'PUR-' + entry.id + ' from ' + entry.supplier + ' ₹' + entry.total.toFixed(2));
  store.write(db);
  res.status(201).json(entry);
});

module.exports = router;
