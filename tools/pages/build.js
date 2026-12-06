'use strict';
const fs = require('node:fs');
const path = require('node:path');
const repo = path.resolve(__dirname, '../..');
const read = name => fs.readFileSync(path.join(repo,name),'utf8');

// Resolve only literal imports reachable from the demo entry point. The two
// server-only imports are substituted here and never read from disk.
function browserBundle() {
  const factories = new Map();
  const {shop,tax,coupons,inventory} = require('../../config');
  const adapter = 'tools/pages/router';
  factories.set('config', 'module.exports = '+JSON.stringify({shop,tax,coupons,inventory}));
  factories.set('express', 'module.exports = load('+JSON.stringify(adapter)+')');
  factories.set('lib/store', 'module.exports = load('+JSON.stringify(adapter)+').store');
  function collect(id) {
    if (factories.has(id)) return;
    if (!/^(lib|routes|tools\/pages)\/[\w-]+$/.test(id)) throw Error('Unexpected browser import '+id);
    factories.set(id,'');
    const source = read(id+'.js').replace(/\brequire\('([^']+)'\)/g, (_match,spec) => {
      const dep = spec.startsWith('.') ? path.posix.join(path.posix.dirname(id),spec) : spec;
      collect(dep);
      return 'load('+JSON.stringify(dep)+')';
    });
    factories.set(id,source);
  }
  const entry = 'tools/pages/desk';
  collect(entry);
  const definitions = Array.from(factories,([id,code]) => JSON.stringify(id)+':function(module,exports,load){\n'+code+'\n}');
  return 'globalThis.pagesDesk = (() => {\nconst modules = {'+definitions.join(',\n')+
    '};\nconst cache = new Map();\nfunction load(id){if(!cache.has(id)){const m={exports:{}};cache.set(id,m);modules[id](m,m.exports,load)}return cache.get(id).exports}\nreturn load('+JSON.stringify(entry)+');\n})();\n';
}

function build(destination) {
  fs.mkdirSync(destination,{recursive:true});
  if (fs.readdirSync(destination).length) throw Error('Choose an empty output directory.');
  const write = (name,source) => fs.writeFileSync(path.join(destination,name),source);
  for (const folder of ['css','js']) fs.mkdirSync(path.join(destination,folder));
  for (const file of ['css/style.css','css/owner.css','js/app.js','js/owner.js','js/print.js','js/followup.js']) {
    write(file,read('public/'+file));
  }
  for (const [file,script] of [['index.html','app'],['owner.html','owner']]) {
    const original = read('public/'+file);
    const tag = '<script src="js/'+script+'.js"></script>';
    if (!original.includes(tag)) throw Error('Missing entry script in '+file);
    const banner = '<aside class="demo-banner" aria-label="Public demo"><b>Sample shop</b> · Fictional records. Changes stay in this browser.</aside>';
    write(file,original.replace('</head>','<link rel="stylesheet" href="demo.css"></head>')
      .replace('<body>','<body>'+banner)
      .replace(tag,'<script src="demo-start.js" data-app="js/'+script+'.js"></script>'));
  }
  write('demo.css','.demo-banner{padding:7px 20px;text-align:center;font:14px/1.45 system-ui,sans-serif;color:#244a39;background:#e3f0e3}');
  write('demo-start.js',read('tools/pages/start.js'));
  write('demo-worker.js',browserBundle()+read('tools/pages/worker.js'));
}
if (require.main === module) build(path.resolve(process.argv[2] || '_site'));
module.exports = {build,browserBundle};
