'use strict';
const {createHash,timingSafeEqual} = require('node:crypto');
const digest = value => createHash('sha256').update(value).digest();

// Constant-time comparison of SHA-256 digests, so response timing does not reveal a secret
function sameSecret(given, expected) {
  return typeof given === 'string' && typeof expected === 'string' && timingSafeEqual(digest(given), digest(expected));
}

module.exports = function access(env) {
  if (env.NODE_ENV === 'production' && (!env.SHOPLEDGER_SQLITE || !env.OWNER_PASSWORD || env.OWNER_PASSWORD.length < 16)) {
    throw Error('Production requires SHOPLEDGER_SQLITE and an OWNER_PASSWORD of at least 16 characters.');
  }
  const expected = env.OWNER_PASSWORD ? digest((env.OWNER_USER || 'owner') + ':' + env.OWNER_PASSWORD) : null;
  return function(req,res,next) {
    res.set('Cache-Control','no-store');
    res.set('X-Content-Type-Options','nosniff');
    res.set('Referrer-Policy','no-referrer');
    res.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if (expected) {
      const auth = /^Basic ([A-Za-z0-9+/=]+)$/i.exec(req.get('Authorization') || '');
      if (!auth || !timingSafeEqual(expected,digest(Buffer.from(auth[1],'base64')))) {
        return res.set('WWW-Authenticate','Basic realm="ShopLedger owner", charset="UTF-8"').status(401).send('Sign in to your shop');
      }
    }
    if (req.method === 'POST' && (!req.is('application/json') || req.get('Sec-Fetch-Site') === 'cross-site')) {
      return res.status(415).json({error:'Use the shop application to submit a JSON request.'});
    }
    next();
  };
};
module.exports.sameSecret = sameSecret;
