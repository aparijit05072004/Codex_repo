var fs = require('fs');
var path = require('path');

var DB_FILE = path.join(__dirname, '..', 'data', 'db.json');
var sqlite;
function persistentStore() {
  if (!sqlite && process.env.SHOPLEDGER_SQLITE) {
    sqlite = require('./sqlite-store')(process.env.SHOPLEDGER_SQLITE, function () {
      return process.env.SHOPLEDGER_SEED ? ensureStructure(JSON.parse(fs.readFileSync(process.env.SHOPLEDGER_SEED, 'utf8'))) : ensureStructure({});
    });
  }
  return sqlite;
}

function ensureStructure(db) {
  if (!db.products) db.products = [];
  if (!db.orders) db.orders = [];
  if (!db.customers) db.customers = [];
  if (!db.settlements) db.settlements = [];
  if (!db.auditLog) db.auditLog = [];
  if (!db.expenses) db.expenses = [];
  if (!db.purchases) db.purchases = [];
  if (!db.nextOrderId) db.nextOrderId = 1001;
  if (!db.nextSettlementId) db.nextSettlementId = 501;
  if (!db.nextPurchaseId) db.nextPurchaseId = 1;
  return db;
}

exports.read = function () {
  if (persistentStore()) return sqlite.read();
  var raw = fs.readFileSync(DB_FILE, 'utf8');
  var parsed = JSON.parse(raw);
  return ensureStructure(parsed);
};

exports.write = function (db) {
  ensureStructure(db);
  if (persistentStore()) return sqlite.write(db);
  var temp = DB_FILE + '.' + process.pid + '.tmp.json';
  fs.writeFileSync(temp, JSON.stringify(db, null, 2));
  fs.renameSync(temp, DB_FILE);
};

exports.appendAudit = function (db, action, details) {
  if (!db.auditLog) db.auditLog = [];
  db.auditLog.unshift({
    ts: new Date().toISOString(),
    action: action,
    details: details || ''
  });
  if (db.auditLog.length > 100) {
    db.auditLog = db.auditLog.slice(0, 100);
  }
};
