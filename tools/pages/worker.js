'use strict';
// This worker is shipped exclusively by the static demo build.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
const scope = self.registration.scope;
let database;
function openDatabase() {
  if (!database) database = new Promise((resolve,reject) => {
    const req = indexedDB.open('shopledger-sample:'+scope,1);
    req.onupgradeneeded = () => req.result.createObjectStore('desk');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { database = null; reject(req.error); };
  });
  return database;
}
async function respond(request, relative, invoiceId) {
  try {
    const body = request.method === 'POST' ? await request.json() : undefined;
    const connection = await openDatabase();
    return await new Promise((resolve,reject) => {
      const tx = connection.transaction('desk','readwrite');
      const store = tx.objectStore('desk');
      const read = store.get('ledger');
      let response;
      read.onsuccess = () => {
        try {
          const db = read.result || pagesDesk.sample();
          const updateCatalog = !db.sampleCatalogVersion;
          if (updateCatalog) pagesDesk.setSampleCategories(db);
          if (invoiceId) {
            const html = pagesDesk.invoice(db,invoiceId);
            response = new Response(html || 'Sample invoice not found',{status:html ? 200 : 404,headers:{'Content-Type':'text/html; charset=utf-8'}});
          } else {
            const url = new URL(relative.slice(4),'https://sample.invalid/');
            const result = pagesDesk.dispatch(db,request.method,url,body);
            response = Response.json(result.body ?? {},{status:result.status});
          }
          if (response.ok && (!read.result || updateCatalog || (request.method === 'POST' && !relative.startsWith('api/owner/ask')))) {
            store.put(db,'ledger');
          }
        } catch (err) { tx.abort(); reject(err); }
      };
      tx.oncomplete = () => resolve(response);
      tx.onabort = () => reject(tx.error || Error('Sample transaction interrupted'));
    });
  } catch (err) {
    return Response.json({error:'Unable to open the sample shop. '+err.message},{status:500});
  }
}
self.addEventListener('fetch', event => {
  if (!event.request.url.startsWith(scope)) return;
  const relative = event.request.url.slice(scope.length);
  const invoice = /^orders\/(\d+)\/invoice(?:\?|$)/.exec(relative);
  if (relative.startsWith('api/') || invoice) event.respondWith(respond(event.request,relative,invoice?.[1]));
});
