'use strict';

const {DatabaseSync} = require('node:sqlite');

// Keep the existing shop record format. SQLite commits each revision atomically.
module.exports = function openStore(file, seed) {
  const sql = new DatabaseSync(file);
  const revisions = new WeakMap();
  sql.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS ledger (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, body TEXT NOT NULL)');
  if (!sql.prepare('SELECT 1 FROM ledger WHERE id=1').get()) {
    sql.prepare('INSERT OR IGNORE INTO ledger VALUES(1,0,?)').run(JSON.stringify(seed()));
  }
  return {
    read() {
      const row = sql.prepare('SELECT revision,body FROM ledger WHERE id=1').get();
      const db = JSON.parse(row.body);
      revisions.set(db,row.revision);
      return db;
    },
    write(db) {
      const revision = revisions.get(db);
      const changes = sql.prepare('UPDATE ledger SET body=?,revision=revision+1 WHERE id=1 AND revision=?')
        .run(JSON.stringify(db),revision).changes;
      if (!changes) throw Object.assign(Error('Ledger changed. Refresh and retry.'),{status:409});
      revisions.set(db,revision+1);
    },
    close() { sql.close(); }
  };
};
