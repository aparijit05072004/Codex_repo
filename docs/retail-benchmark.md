# Public retail benchmark

## Data choice

[Online Retail](https://archive.ics.uci.edu/dataset/352/online+retail) covers one year of actual UK retailer transactions in 541,909 invoice lines, including cancellations. For a first test of daily order counts it provides a year of weekly cycles from a 22.6 MB workbook. [Online Retail II](https://archive.ics.uci.edu/dataset/502/online+retail+ii) covers two years and exceeds one million rows; it is a useful follow-up for testing year-over-year seasonality.

Attribution: Daqing Chen (2015), *Online Retail*, UCI Machine Learning Repository, [DOI 10.24432/C5BW33](https://doi.org/10.24432/C5BW33), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This analysis aggregates the original rows into daily counts. Amounts in the source are GBP. Expense receipts, Indian tax slabs, invoice settlements and shopkeeper questions require separate evaluation examples.

## Reproduce

Download the [UCI archive](https://archive.ics.uci.edu/static/public/352/online+retail.zip) outside the repository. Run:

```sh
python tools/retail_benchmark.py /path/to/online+retail.zip
```

Only Python's standard library is required. The script prints aggregate results and the SHA-256 of the input. The measured archive hash was `f5385cbb54bbebf7196389109c6b0621faab0c304e3702548165e71c84aede8b`.

## Target and split

Count each numeric invoice number with a positive quantity and positive unit price once, on the first qualifying invoice date. This gives 19,959 distinct issued invoices before dropping the two potentially partial boundary dates. The target measures issuance; a later cancellation does not undo the initial issuance. Interior days with no recorded invoices count as zero. Daily invoice count does not measure units sold, paid bills or profit.

| Split | Inclusive dates | Calendar days | Invoices |
|---|---|---:|---:|
| Train | 2010-12-02 through 2011-08-18 | 260 | 11,821 |
| Validate | 2011-08-19 through 2011-10-13 | 56 | 3,259 |
| Test | 2011-10-14 through 2011-12-08 | 56 | 4,708 |

Predict the next calendar day's count using only earlier observed days. The baseline predicts the count seven days ago. Two candidates blend that baseline with a rolling mean of the last four or eight occurrences of the same weekday. Fit each blend weight by least squares on training days after 56 warmup days. Select the model with the smallest validation mean absolute error (MAE). Freeze weights before the final test; earlier test-day observations become available for the next day's forecast. This protocol evaluates one-day-ahead operation.

## Measured results

| Model | Weight on rolling mean | Validation MAE, invoices/day | Test MAE, invoices/day | Test weighted absolute percentage error |
|---|---:|---:|---:|---:|
| Last week's count | 0 | 14.02 | 11.75 | 13.98% |
| Four-week blend | 0.7794 | **13.46** | 13.50 | 16.06% |
| Eight-week blend | 0.8082 | 14.17 | — | — |

The four-week blend won on validation but lost to last week's count on the held-out test. This result does not support deploying the learned coefficients for a shop in India. Keep factual ledger counts exact. Evaluate a local forecast on enough shop-specific history, against the same baseline, before presenting it as a prediction.
