var express = require('express');
var bodyParser = require('body-parser');
var path = require('path');

var config = require('./config');
var store = require('./lib/store');
var orders = require('./lib/orders');
var invoice = require('./lib/invoice');

var productRoutes = require('./routes/products');
var orderRoutes = require('./routes/orders');
var customerRoutes = require('./routes/customers');
var reportRoutes = require('./routes/reports');

var sameSecret = require('./lib/access').sameSecret;

var app = express();
app.disable('x-powered-by');
app.get('/healthz', function (_req,res) { res.json({ok:true}); });
app.use(require('./lib/access')(process.env));
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api', productRoutes);
app.use('/api', orderRoutes);
app.use('/api', customerRoutes);
app.use('/api', reportRoutes);
app.use('/api', require('./routes/owner'));
app.use('/api', require('./routes/purchases'));

// Server-only logical backup; the key must match SHOPLEDGER_EXPORT_KEY
app.get('/api/admin/export', function (req, res) {
  if (!config.adminKey || !sameSecret(req.get('X-Export-Key'), config.adminKey)) return res.sendStatus(403);
  res.json(store.read());
});

// Printable HTML invoice view for the accountant
app.get('/orders/:id/invoice', function (req, res) {
  var db = store.read();
  var o = orders.get(db, req.params.id);
  if (!o) return res.status(404).send('Order not found');
  res.send(invoice.render(o));
});

// app.get('/api/orders/:id/pdf', function (req, res) { ... });  // never finished

if (require.main === module) {
  if (process.env.SHOPLEDGER_SQLITE) store.read();
  app.listen(config.port, process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'), function () {
    console.log('ShopLedger listening on http://localhost:' + config.port);
  });
}

module.exports = app;
