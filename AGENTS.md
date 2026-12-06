# ShopLedger

## Stack

ShopLedger uses Node.js 24 (CommonJS), Express 4 and body-parser. Express serves the HTML, CSS and JavaScript in `public/`. Local demos use JSON and production uses Node's built-in SQLite.

## Module map

- `routes/customers.js` lists Khata accounts and recent settlements, and records repayments.
- `routes/orders.js` handles order placement, lookup, filtering and cancellation.
- `routes/products.js` serves the product catalog with stock and GST details, and lists active coupons.
- `routes/reports.js` serves dashboard metrics, period insights, the money book, GST reconciliation and cart price previews. The admin export lives in `server.js`.
- `routes/owner.js` handles desk questions, expenses, catalog items and customer registration.
- `routes/purchases.js` lists and records supplier purchase bills.
- `lib/assistant.js` answers owner questions: classifies the intent, reads question details, runs a read-only report and explains it in plain words.
- `lib/assistant-model.js` is the generated intent model. Rebuild it with `node tools/assistant/train.js`; never edit it by hand.
- `lib/classifier.js` scores a question against the intent model.
- `lib/understand.js` reads periods, payment modes, products, customers, expense categories and invoice numbers from questions.
- `lib/calculate.js` works out GST, discounts, margins and simple sums from words without evaluating code.
- `tools/assistant/` holds the training templates, the CLINC150 subset builder, evaluation questions, training and evaluation. `node tools/assistant/evaluate.js` reports held-out accuracy.
- `lib/owner.js` computes the assistant's reports from a resolved context and validates expense entries.
- `lib/money.js` parses form amounts into integer paise.
- `lib/insights.js` computes period sales, collections, spending, profit, GST, daily trends, top products and stock alerts.
- `lib/purchases.js` records supplier bills, adds stock and keeps a weighted average cost.
- `lib/sqlite-store.js` stores shop revisions and checks concurrent writes.
- `lib/access.js` protects the hosted shop and checks production configuration.
- `lib/register.js` creates catalog items and Khata accounts.
- `lib/coupons.js` normalizes coupon codes, checks eligibility and calculates capped discounts.
- `lib/dates.js` formats local dates, normalizes date filters and derives fiscal years.
- `lib/inventory.js` looks up products, checks sellable stock, updates inventory and summarizes stock levels.
- `lib/invoice.js` recalculates invoice figures from saved orders and renders printable HTML.
- `lib/ledger.js` calculates customer balances, applies or reverses Khata charges and records settlements.
- `lib/orders.js` assigns order IDs and dates, stores order records in memory, and handles lookup, filtering and cancellation.
- `lib/pricing.js` allocates the checkout discount across lines and calculates taxable amounts, GST and the payable total.
- `lib/reports.js` aggregates dashboard figures and compares saved order totals and GST with invoice figures.
- `lib/store.js` reads and writes the JSON database and maintains its audit log.
- `lib/tax.js` resolves item GST rates and splits GST into CGST and SGST.

## Commands

- Start the app from the repo root with `npm start` (runs `node server.js`).
- Run tests from the repo root with `node --test` or `npm test`.

## Rules

1. Write characterization tests before changing behaviour.
2. Change only the modules the ticket concerns.
3. Use in-memory data for tests. Tests must never read or write `data/db.json`.
4. Add no dependencies.
5. Make the smallest fix that works.

## Owner desk

Keep factual money answers grounded in shop records. Preserve uncertainty on legacy credit bills with unallocated repayments.
