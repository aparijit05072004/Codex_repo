'use strict';
const router = require('express').Router();
const store = require('../lib/store');
const {recordExpense} = require('../lib/owner');
const {answer} = require('../lib/assistant');
const register = require('../lib/register');
router.post('/owner/register/:type', (req,res) => {
  if (!['product','customer'].includes(req.params.type)) return res.sendStatus(404);
  const db = store.read();
  let entry;
  try { entry = register(db, req.params.type, req.body); }
  catch (err) { return res.status(400).json({error: err.message}); }
  store.appendAudit(db,'REGISTERED',req.params.type+' #'+entry.id);
  store.write(db);
  res.status(201).json({id:entry.id,name:entry.name});
});

router.post('/owner/ask', (req, res) => {
  const db = store.read();
  try { res.json(answer(db, req.body.question)); }
  catch (err) { res.status(422).json({error: err.message}); }
});

router.post('/owner/expenses', (req, res) => {
  const db = store.read();
  let entry;
  try { entry = recordExpense(db, req.body); }
  catch (err) { return res.status(400).json({error: err.message}); }
  store.write(db);
  res.status(201).json(entry);
});
module.exports = router;
