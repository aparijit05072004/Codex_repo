'use strict';
// Builds data/training/clinc150-subset.json from the CLINC150 release
// (Larson et al., 2019, https://github.com/clinc/oos-eval, CC BY 3.0).
// Usage: node tools/assistant/clinc.js /path/to/data_full.json
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');

// CLINC intents that mean the same as an assistant intent
const MAPPED = {
  help: ['greeting', 'what_can_i_ask_you', 'thank_you', 'goodbye', 'are_you_a_bot', 'what_is_your_name', 'who_made_you'],
  calculate: ['calculator']
};
// Banking and shopping intents that read like real shop questions; never used as negatives
const EXCLUDED = new Set(['balance', 'bill_balance', 'bill_due', 'pay_bill', 'spending_history', 'income', 'transactions', 'transfer', 'taxes',
  'order', 'order_status', 'order_checks', 'shopping_list', 'shopping_list_update', 'min_payment', 'payday', 'w2', 'credit_limit',
  'credit_limit_change', 'rewards_balance', 'redeem_rewards', 'expiration_date', 'yes', 'no', 'maybe', 'repeat']);
const PER_NEGATIVE_INTENT = {train: 12, validation: 4, test: 4};

function build(source) {
  const raw = fs.readFileSync(source);
  const data = JSON.parse(raw);
  const label = intent => Object.keys(MAPPED).find(k => MAPPED[k].includes(intent)) || (EXCLUDED.has(intent) ? null : 'unsupported');
  const out = {source: 'CLINC150 data_full.json', sha256: createHash('sha256').update(raw).digest('hex'), license: 'CC BY 3.0', train: {}, validation: {}, test: {}};
  for (const [split, rows, oos] of [['train', data.train, data.oos_train], ['validation', data.val, data.oos_val], ['test', data.test, data.oos_test]]) {
    const taken = {};
    const bucket = {help: [], calculate: [], unsupported: oos.map(r => r[0])};
    for (const [text, intent] of rows) {
      const target = label(intent);
      if (!target) continue;
      if (target === 'unsupported') {
        taken[intent] = (taken[intent] || 0) + 1;
        if (taken[intent] > PER_NEGATIVE_INTENT[split]) continue;
      }
      bucket[target].push(text);
    }
    out[split] = bucket;
  }
  return out;
}

if (require.main === module) {
  const out = build(process.argv[2]);
  const file = path.resolve(__dirname, '../../data/training/clinc150-subset.json');
  fs.writeFileSync(file, JSON.stringify(out) + '\n');
  for (const split of ['train', 'validation', 'test']) console.log(split, Object.fromEntries(Object.entries(out[split]).map(([k, v]) => [k, v.length])));
}
module.exports = {build, MAPPED, EXCLUDED};
