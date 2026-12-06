# ShopLedger

ShopLedger is a single-shop POS, inventory and Khata ledger. Open **Owner desk** from the billing screen for invoice-backed answers, collections, balances and expenses. New orders preserve the billed GST breakdown. Payments can be allocated to individual credit invoices.

## Run

Use Node 24 LTS (including its built-in SQLite module). Run `npm ci`, `npm test`, then `npm start`. Open http://127.0.0.1:3000. In local demo mode a write changes the sample JSON file. To keep the repository data untouched, point `SHOPLEDGER_SQLITE` to a new file in an existing directory before starting. A new database starts empty. Owner desk → **Set up a product or Khata account** lets you start entering your own records.

## Deploy a single shop

The [public sample shop](https://aparijit05072004.github.io/Codex_repo/) runs the billing UI and owner assistant on fictional records in each visitor's browser. Its service worker executes the shop's report and order handlers and keeps demo changes in IndexedDB. A fresh browser starts with two completed sales today and a partially paid credit invoice from yesterday. Use the Node deployment below for shared operational records.

GitHub Pages uses the GitHub Actions publishing source. Pushes to `main` run the tests and publish only the static demo build. To preview locally, run `node tools/pages/build.js` with an empty output directory as its optional argument, and serve that directory on localhost. The sample requires HTTPS or localhost.

The included [Render Blueprint](render.yaml) builds, tests and serves the existing Express application. Connect your GitHub fork to Render, create a Blueprint from `main`, review the paid service and disk, and enter an `OWNER_PASSWORD` of at least 16 characters in the provider's secret settings. Use the HTTPS URL issued by the provider and sign in as `owner`. This is a private single-owner desk. Everyone with this credential can operate the entire shop.

The same app works on another Node 24 host with HTTPS termination and a persistent volume. Set `NODE_ENV=production`, `SHOPLEDGER_SQLITE=/var/data/shopledger.sqlite`, and `OWNER_PASSWORD`. Optional settings are `OWNER_USER`, `PORT`, and a separate `SHOPLEDGER_EXPORT_KEY` for JSON exports. Keep one application instance per shop and use a separate disk and credentials for each deployment. Protect with provider-side request throttling.

Production stores each shop revision in a SQLite transaction, detecting stale writes. The JSON format is preserved inside the database for compatibility with the original modules. For a first-time import, set `SHOPLEDGER_SEED` to an authorized ledger JSON file before the first startup, then remove that setting. Existing SQLite databases keep their data across restarts. Import accepts the ShopLedger format only; reconcile customer balances and historical repayments before live use.

For a logical backup, an authenticated owner can GET `/api/admin/export` with the configured key in the `X-Export-Key` header over HTTPS. Store the response in protected backup storage. Restore into a **new** SQLite file using the seed setting above, compare order and expense counts and balances, and then select the restored file. Keep the previous disk for rollback. Never put backups or credentials in Git.

See [Render Blueprint settings](https://render.com/docs/blueprint-spec) and [persistent disks](https://render.com/docs/disks). The app exposes `/healthz` for liveness. There is no hosting charge or service until you deploy through your own account.

## Reading the ledger

- **Sales** are completed, uncancelled orders by invoice date. **Collections** are recorded cash/UPI sales and Khata repayments by receipt date. A payment mode records what the cashier entered.
- **Outstanding invoices** show current unpaid amounts on completed credit invoices. Historical Khata invoices without payment allocations are marked unknown. The customer account balance still includes historical and opening amounts.
- **Expenses** have a category, date, description and amount in paise. Use the register for payments made by the shop. The report sums those entries independently of sales and customer receipts.
- The built-in assistant understands shop questions in English, Hinglish and Banglish. It covers sales, money received, unpaid bills, who owes you, expenses, stock purchases, money in and out, profit, GST, best sellers, stock, invoices, a daily summary and shop calculations. A small trained model picks the report. Every figure comes from ledger code, and a plain-language sentence explains it and compares it with the period before. It runs on the server or entirely in the browser, needs no API key, and only reads records. Try “how many orders today?”, “aaj kitna paisa aaya?”, “ei mashe koto khoroch holo?”, “profit last month”, “what is running low?” or “18% GST on 2400”. Dates use India time.

## Data and evaluation

The [assistant evaluation](docs/assistant-evaluation.md) describes the training data (ShopLedger templates and a CLINC150 subset, CC BY 3.0) and reports held-out results. Intent accuracy is 87.6% on 170 unseen shop questions and 93.0% on 1,704 CLINC150 test questions, and 36 of 38 end-to-end answers are exact on a hand-checked ledger. Rebuild the model with `node tools/assistant/train.js` and reproduce the numbers with `node tools/assistant/evaluate.js`.

Try `forecast SKU` with an exact catalog SKU or product name. Forecasts estimate units sold over the coming seven days using the shop's completed orders. A per-item linear model is fitted on earlier weeks, its lookback is selected on four validation weeks, and the latest four complete weeks are reserved for comparison with last week's units. The desk withholds forecasts on sparse history or when the model fails to beat the baseline. Order reports and forecasts are independent.

The [real transaction benchmark](docs/retail-benchmark.md) documents dataset attribution, filtering, train/validation/test periods and measured errors. Training data is kept separate from operational shop records. Run the application's in-memory ledger and HTTP integration tests with `node --test`.
