'use strict';

// The Pages worker calls ShopLedger's synchronous route handlers inside one
// IndexedDB transaction. Express and the disk-backed store stay on the server.
const routes = [];
let activeLedger;
const store = {
  read: () => activeLedger,
  write: db => { if (activeLedger !== db) throw Error('Unexpected ledger'); },
  appendAudit(db, action, details) {
    db.auditLog.unshift({ts:new Date().toISOString(), action, details});
    db.auditLog.splice(100);
  }
};
function Router() {
  const router = {};
  for (const method of ['GET','POST']) {
    router[method.toLowerCase()] = (path, handler) => routes.push({method, parts:path.split('/'), handler});
  }
  return router;
}
function dispatch(db, method, url, body) {
  const parts = url.pathname.split('/');
  for (const route of routes) {
    if (route.method !== method || route.parts.length !== parts.length) continue;
    const params = {};
    if (!route.parts.every((p,i) => {
      if (!p.startsWith(':')) return p === parts[i];
      params[p.slice(1)] = parts[i];
      return true;
    })) continue;
    let result = {status:200};
    const res = {
      status(code) { result.status = code; return this; },
      sendStatus(code) { result.status = code; },
      json(data) { result.body = data; }
    };
    activeLedger = db;
    try {
      route.handler({params, query:Object.fromEntries(url.searchParams), body, get:() => undefined}, res);
    } finally { activeLedger = undefined; }
    return result;
  }
  return {status:404, body:{error:'Unknown demo route'}};
}
module.exports = {Router, store, dispatch};
