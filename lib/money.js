'use strict';

// Parse form and JSON amounts exactly, with at most two decimal places.
exports.paise = function (value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(String(value).trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
};
