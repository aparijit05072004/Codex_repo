# How well does the shop assistant answer questions?

The owner desk sends each question to `POST /api/owner/ask`. In the GitHub Pages demo, the same code runs inside the browser's service worker. No question leaves the device.

## How it works

1. **Intent.** A multinomial logistic regression model picks one of 16 intents. It uses word, word-pair and character 3–4-gram features.
   - Shop reports: sales, collections, unpaid, debtors, expenses, purchases, cashflow, profit, gst, top_products, stock, invoice, overview.
   - Other intents: calculate, help, unsupported.
   - Before scoring, product names, customer names and numbers are replaced with placeholders, so the model learns sentence shapes rather than one shop's catalogue.
   - The model file is `lib/assistant-model.js`: about 9,700 features, 845 KB, roughly 160 KB gzipped.
2. **Details.** `lib/understand.js` reads details from the question in English, Hinglish and Banglish words:
   - the period: today, kal, gotokal, last week, pichle mahine, November, 5 Dec, or a range between two dates;
   - the payment mode;
   - products and customers, matched against the shop's own records;
   - the expense category and the invoice number.
3. **Answer.** The report code in `lib/owner.js` and `lib/insights.js` calculates every figure from the ledger. The model never produces numbers. `lib/assistant.js` adds a sentence or two in plain words and compares against the period before.
4. **Safety.**
   - Below 60% model confidence, the assistant asks what you meant and offers suggestions instead of guessing.
   - Requests to delete, change or send something are refused, because the assistant only reads records.
   - Future or impossible dates get an explanation instead of a report.
   - Calculations (`lib/calculate.js`) are read as numbers and operators, never run as code.

## Training data

| Source | Sentences | Use |
| --- | ---: | --- |
| ShopLedger question templates (`tools/assistant/templates.js`) | 6,108 | All 16 intents, English, Hinglish and Banglish, with typing mistakes added to 15% |
| [CLINC150](https://github.com/clinc/oos-eval) subset (`data/training/clinc150-subset.json`) | 2,292 | Greetings and "what can you do" questions (help), arithmetic (calculate), and questions from 116 unrelated topics plus CLINC's own out-of-scope questions (unsupported) |
| Hand-written validation and test questions (`tools/assistant/questions.js`) | 437 | Shipped model only, after evaluation |

CLINC150 is by Larson et al., 2019, and licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). `tools/assistant/clinc.js` rebuilds the subset from `data_full.json` (sha256 `36923c37…`).
- Banking and shopping topics that overlap with shop questions, such as balance, transactions or bill due, are left out.
- CLINC's own train, validation and test splits are kept separate.

Rebuild the shipped model with `node tools/assistant/train.js`. Training takes about 2 seconds and uses a fixed seed.

## Measurement

    node tools/assistant/evaluate.js               # summary
    node tools/assistant/evaluate.js --per-intent  # with per-intent precision and recall

The numbers come from an **evaluation model**. It is trained exactly like the shipped model, except that any training sentence containing a validation or test question is removed (719 sentences). Out-of-scope questions count as correct when the assistant either labels them unsupported or asks what was meant.

| Set | Questions | Correct | Wrong intent | Asked instead | Macro F1 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Validation (used during development) | 267 | 98.1% | 3 | 2 | 98.5 |
| **Held-out test** | **170** | **87.6%** | **13** | **8** | **89.9** |
| CLINC150 validation subset | 724 | 93.6% | 45 | 1 | 89.6 |
| **CLINC150 test subset** | **1,704** | **93.0%** | **118** | **2** | **87.5** |

### What was used for what

- **Validation.** The validation questions were written before the templates. They guided changes to the templates, the features and the model settings, and they chose the 0.6 confidence threshold. Validation accuracy is therefore optimistic.
- **Writing the test set.** The test questions were written after the templates were frozen. They use everyday wording and the sample shop's products and customers.
  - 187 questions were written.
  - 17 repeated a training sentence word for word, mostly short Hinglish and Banglish phrases, and were dropped before scoring.
- **Scoring the test set.** It was first scored once at 88.2%. After that, to make the browser download smaller, the minimum feature count was raised and small weights were pruned. Those settings were chosen on validation and CLINC validation. With them, the test result is the 87.6% shown above. No other change was made after the test set was scored.

### Held-out test by intent

| Intent | Questions | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: |
| sales | 14 | 80.0 | 85.7 | 82.8 |
| collections | 12 | 91.7 | 91.7 | 91.7 |
| unpaid | 10 | 100 | 100 | 100 |
| debtors | 12 | 91.7 | 91.7 | 91.7 |
| expenses | 12 | 100 | 83.3 | 90.9 |
| purchases | 11 | 90.9 | 90.9 | 90.9 |
| cashflow | 10 | 100 | 60.0 | 75.0 |
| profit | 11 | 90.9 | 90.9 | 90.9 |
| gst | 8 | 100 | 87.5 | 93.3 |
| top_products | 9 | 88.9 | 88.9 | 88.9 |
| stock | 11 | 100 | 90.9 | 95.2 |
| invoice | 8 | 100 | 100 | 100 |
| overview | 12 | 84.6 | 91.7 | 88.0 |
| calculate | 8 | 87.5 | 87.5 | 87.5 |
| help | 8 | 80.0 | 100 | 88.9 |
| unsupported | 14 | 100 | 71.4 | 83.3 |

Cash-flow questions are the weakest. Examples that were missed:
- "did more money leave the shop than came in this month" was answered as collections.
- "is hafte ka len den dikhao" was answered as overview.

The remaining unsupported misses are action requests such as "remove all orders from last month". In the app, a separate rule catches these before the model, so they are refused. That rule is not counted in this table.

## End-to-end exactness

`tools/assistant-cases.js` contains a small fictional ledger with sales, a cancelled order, a part-paid credit bill, an older credit bill with no payment record, expenses and a supplier bill. It also contains 38 questions, written after the model was frozen. Every expected figure was worked out by hand.

The evaluator runs the shipped assistant and compares four things for each question:
- the intent;
- every summary figure;
- the ordered rows;
- the dated payments, for invoice questions.

| Questions | Exact | Wrong answer | Asked instead | Correctly declined |
| ---: | ---: | ---: | ---: | ---: |
| 38 | 36 | 1 | 1 | 6 of 7 |

The two misses:
- "43 number invoice dikhao": the assistant asked for the invoice number. The number reader expects at least three digits when the number comes before the word "invoice".
- "Who is the fastest supplier in town?": the assistant answered with the month's supplier bills instead of declining.

On the first run, one hand-worked expectation had the product order wrong. Oil earned ₹500 and tea ₹250, and the assistant was right. The expectation was corrected.

`test/assistant.test.js` keeps these results as regression floors: validation at least 95%, test at least 85%, CLINC test at least 90%, at least 36 exact end-to-end answers, and no answered report with wrong figures.

## Limits

- **Who wrote the questions.** All the shop questions were written by the developers, not collected from shopkeepers. Accuracy on real questions has not been measured.
- **Hindi and Bengali.** Only romanized Hindi and Bengali are covered. Questions in Devanagari or Bengali script are not understood.
- **Periods.** One period per question. "Expenses 01/12 to 05/12" reads only the first date.
- **Profit.** Profit needs cost prices. Orders with any item lacking a cost price are left out of profit, and the answer says so.
- **GST.** GST figures are estimates from recorded bills, not a filing.
- **Forecasts.** The retail sales forecast (`forecast <SKU>`) has its own [benchmark](retail-benchmark.md).
