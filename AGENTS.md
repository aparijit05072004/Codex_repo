# ShopLedger

## Stack

ShopLedger uses Node.js (CommonJS), Express 4 and body-parser. Express serves the HTML, CSS and JavaScript in `public/`. The app stores its records in `data/db.json`.

## Module map

- `routes/customers.js` lists Khata accounts and recent settlements, and records repayments.
- `routes/orders.js` handles order placement, lookup, filtering and cancellation.
- `routes/products.js` serves the product catalog with stock and GST details, and lists active coupons.
- `routes/reports.js` serves dashboard metrics, GST reconciliation, cart price previews and the admin export.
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
- Run tests from the repo root with `node --test`. The `npm test` script is a placeholder.

## Rules

1. Write characterization tests before changing behaviour.
2. Change only the modules the ticket concerns.
3. Use in-memory data for tests. Tests must never read or write `data/db.json`.
4. Add no dependencies.
5. Make the smallest fix that works.

## Current ticket

The printable invoice total and GST breakdown can differ from what the customer was billed at checkout.
The allowed file is `lib/invoice.js`. Change `lib/tax.js` only if the fix truly requires it.
