# How well does the owner assistant answer shop questions?

The owner desk sends each question to `POST /api/owner/ask`. The assistant fits a small word-based intent retriever locally when the process loads. It uses 39 hand-labeled English and romanized Hindi examples across sales, collections, unpaid invoices, expenses, debtors and invoice lookup. It learns word weights from those examples and compares each new question with them. Invoice numbers, supported filters and forecast requests also have explicit rules. The report code calculates amounts from the shop ledger.

## Measurement

Run both commands from the repository root with Node. They require no network, credentials or operational shop records.

    node tools/evaluate-assistant.js validate
    node tools/evaluate-assistant.js test

| Stage | Questions | Result |
| --- | ---: | --- |
| Fit | 39 | Six report intents represented |
| Validate | 18 | 12 exact reports and 6 correct clarifications |
| Held-out test | 22 | 9 exact reports and 6 correct clarifications |

Both evaluation sets were authored for ShopLedger. The evaluator runs the same answer function as the HTTP route on a fictional ledger. It checks the intent, every summary field, ordered record identifiers and, for invoice lookup, the dated payment entries. It counts a clarification only for recognized user-facing errors. `tools/assistant-cases.js` contains the ledger, questions and expected outcomes. Normalized question text cannot repeat across splits. Similar wording across splits is possible.

Validation compared nine combinations of minimum similarity and winning margin. It minimized wrong answers first and maximized exact outcomes second. The original thresholds (0.24 similarity, 0.055 margin) achieved 18/18 and won the tie. The held-out questions were scored after that choice. The tests now preserve the measured coverage as a regression floor. Future model selection needs fresh held-out questions.

## What the held-out result means

Of 16 answerable questions, the assistant answered 9 and asked for clarification on 7. It correctly declined all 6 unsupported or invalid requests. Overall it matched 15/22 expected outcomes (68.2%). Among the 9 financial reports it returned, all 9 matched the expected figures and records.

Misses included “What was billed in cash today?”, “Aaj ki bikri kya hai?” and “What were my outgoings today?”. The test command prints every miss. The sample is small, assumes a single shop and uses authored questions. Accuracy on spontaneous questions from real shopkeepers has yet to be measured. The retail transaction forecast has its own [separate benchmark](retail-benchmark.md).
