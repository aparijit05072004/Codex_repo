'use strict';
// Run against a served demo with a fresh Chrome profile. All writes stay in
// this browser's fictional ledger. An optional output directory saves the UI.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {setTimeout: delay} = require('node:timers/promises');
const assert = require('node:assert/strict');

async function waitFor(check, description) {
  for (let i=0; i<100; i++) {
    const value = await check();
    if (value) return value;
    await delay(200);
  }
  throw Error('Timed out waiting for '+description);
}

async function check(base, screenshotDir) {
  const chrome = process.env.CHROME_PATH || (process.platform === 'win32' ?
    'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(),'shopledger-browser-'));
  const browser = spawn(chrome,['--headless','--no-first-run','--disable-background-networking',
    '--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
  let socket;
  try {
    const portFile = path.join(profile,'DevToolsActivePort');
    const port = await waitFor(() => fs.existsSync(portFile) && fs.readFileSync(portFile,'utf8').split('\n')[0],'Chrome');
    const tabs = await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
    socket = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve,reject) => { socket.onopen = resolve; socket.onerror = reject; });
    const pending = new Map();
    let sequence = 0;
    socket.onmessage = ({data}) => {
      const msg = JSON.parse(data);
      if (pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    };
    async function send(method,params = {}) {
      const id = ++sequence;
      const response = new Promise(resolve => pending.set(id,resolve));
      socket.send(JSON.stringify({id,method,params}));
      const message = await response;
      if (message.error) throw Error(message.error.message);
      return message.result;
    }
    async function js(expression) {
      const r = await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
      if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    }
    const wait = expression => waitFor(() => js(expression),expression);
    async function capture(name) {
      if (!screenshotDir) return;
      const {data} = await send('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(screenshotDir,name+'.png'),Buffer.from(data,'base64'));
    }
    await send('Emulation.setDeviceMetricsOverride',{width:1360,height:900,deviceScaleFactor:1,mobile:false});
    await send('Page.navigate',{url:base});
    await wait("document.querySelector('#kpi-orders')?.textContent === '3 Orders'");
    await js("document.querySelector('[data-cat=\"Dairy & Ghee\"]').click()");
    await wait("document.querySelectorAll('#products tbody tr').length === 1 && document.querySelector('#products tbody').textContent.includes('GHEE-250')");
    await js("document.querySelector('[data-cat=\"all\"]').click()");
    await js("document.querySelector('[data-step=\"1\"][data-product=\"1\"]').click()");
    await wait("document.querySelector('#qty-1')?.value === '1'");
    await capture('shopledger-billing');
    await js("document.querySelector('a[href=\"owner.html\"]').click()");
    await wait("document.querySelector('#reply')?.textContent.includes('805.00')");
    await js("document.querySelector('#question').value='Orders done but not paid';document.querySelector('#ask').requestSubmit()");
    await wait("document.querySelector('#reply')?.textContent.includes('650.00')");
    await capture('shopledger-unpaid');
    await js("document.querySelector('#question').value='Open the first invoice';document.querySelector('#ask').requestSubmit()");
    await wait("document.querySelector('#reply')?.textContent.includes('Recorded payments')");
    assert.ok(await js("document.querySelector('#reply').textContent.includes('400.00')"));
    await capture('shopledger-payment');
    const invoiceUrl = await js("document.querySelector('#reply a').href");
    await send('Page.navigate',{url:invoiceUrl});
    await wait("document.title.includes('#1001') && document.body.innerText.includes('1050.00')");
    await send('Page.navigate',{url:base});
    await wait("document.querySelector('#qty-1')");
    await js("document.querySelector('[data-step=\"1\"][data-product=\"1\"]').click();document.querySelector('#place').click()");
    await wait("document.querySelector('#msg')?.textContent.includes('#1004 placed')");
    await js("document.querySelector('a[href=\"owner.html\"]').click()");
    await wait("document.querySelector('#reply')?.textContent.includes('1,330.00')");
    await send('Page.reload');
    await wait("document.querySelector('#reply')?.textContent.includes('1,330.00')");
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    assert.ok(await js('document.documentElement.scrollWidth <= 391'),'Owner desk overflows on mobile');
    console.log('Verified POS, sales, unpaid question, invoice follow-up, payment, printable invoice, checkout, reload and mobile owner layout.');
  } finally {
    socket?.close();
    browser.kill();
    await new Promise(resolve => browser.exitCode !== null || browser.signalCode ? resolve() : browser.once('exit',resolve));
    if (path.dirname(path.resolve(profile)) !== path.resolve(os.tmpdir()) ||
        !path.basename(profile).startsWith('shopledger-browser-')) throw Error('Unexpected profile location');
    fs.rmSync(profile,{recursive:true,force:true,maxRetries:4,retryDelay:150});
  }
}
async function main() {
  if (process.argv[2]) return check(process.argv[2],process.argv[3]);
  const express = require('express');
  const app = express();
  app.use('/Codex_repo', express.static(path.resolve('_site')));
  const server = app.listen(0,'127.0.0.1');
  try {
    await new Promise((resolve,reject) => server.once('listening',resolve).once('error',reject));
    await check('http://127.0.0.1:'+server.address().port+'/Codex_repo/');
  } finally { server.close(); }
}
main().catch(err => { console.error(err); process.exitCode=1; });
