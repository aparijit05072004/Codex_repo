// Date utilities for ShopLedger (Indian DD/MM/YYYY format)

function pad2(n) {
  return ('0' + n).slice(-2);
}

exports.today = function () {
  return new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Kolkata'}).format(new Date());
};

// Accepts either DD/MM/YYYY or YYYY-MM-DD and returns DD/MM/YYYY for display and fiscal years
exports.normalizeDateKey = function (str) {
  if (!str) return '';
  var s = String(str).trim();
  if (s.indexOf('-') !== -1) {
    // HTML5 input[type="date"] sends YYYY-MM-DD; convert to DD/MM/YYYY to match db.json
    var p = s.split('-');
    if (p.length === 3) {
      return p[2] + '/' + p[1] + '/' + p[0];
    }
  }
  return s;
};

// Returns a sortable YYYY-MM-DD key for DD/MM/YYYY or YYYY-MM-DD input, or '' when unrecognized
exports.isoKey = function (str) {
  var s = String(str || '').trim();
  var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (m) return m[3] + '-' + m[2] + '-' + m[1];
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
};

exports.getFiscalYear = function (dateStr) {
  var s = exports.normalizeDateKey(dateStr);
  var parts = s.split('/');
  if (parts.length !== 3) return 'FY21-22';
  var month = parseInt(parts[1], 10);
  var year = parseInt(parts[2], 10);
  if (month >= 4) {
    return 'FY' + String(year).slice(-2) + '-' + String(year + 1).slice(-2);
  }
  return 'FY' + String(year - 1).slice(-2) + '-' + String(year).slice(-2);
};
