'use strict';
(async function start(script) {
  try {
    if (!navigator.serviceWorker) throw Error('Open this demo in a browser with service workers enabled.');
    const workers = navigator.serviceWorker;
    const workerURL = new URL('demo-worker.js',document.baseURI).href;
    await workers.register(workerURL);
    await workers.ready;
    if (workers.controller?.scriptURL !== workerURL) {
      await new Promise((resolve,reject) => {
        const timeout = setTimeout(() => {
          workers.removeEventListener('controllerchange',onChange);
          reject(Error('Reload this page to finish starting the sample shop.'));
        },15000);
        function onChange() {
          if (workers.controller?.scriptURL !== workerURL) return;
          clearTimeout(timeout);
          workers.removeEventListener('controllerchange',onChange);
          resolve();
        }
        workers.addEventListener('controllerchange',onChange);
        onChange();
      });
    }
    const entry = document.createElement('script');
    entry.src = script;
    document.body.append(entry);
  } catch (err) {
    const banner = document.querySelector('.demo-banner');
    banner.setAttribute('role','alert');
    banner.textContent = 'Could not start the sample shop. '+err.message;
  }
})(document.currentScript.dataset.app);
