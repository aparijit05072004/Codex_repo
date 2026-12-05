"""Chronological, one-day-ahead invoice count evaluation on UCI Online Retail."""
import argparse
import hashlib
import io
import json
import statistics
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import date, timedelta
from pathlib import Path
from zipfile import ZipFile


NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def issued_invoices(path):
    """Read only the four necessary workbook columns. Do not export customer data."""
    raw = path.read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    with ZipFile(io.BytesIO(raw)) as archive:
        workbook = archive.read("Online Retail.xlsx")
    invoices = {}
    source_rows = 0
    origin = date(1899, 12, 30)  # Excel 1900-system serial date
    with ZipFile(io.BytesIO(workbook)) as sheet:
        strings = ["".join(item.itertext()) for item in
                   ET.fromstring(sheet.read("xl/sharedStrings.xml")).findall(NS + "si")]
        with sheet.open("xl/worksheets/sheet1.xml") as stream:
            parent = None
            for event, element in ET.iterparse(stream, events=("start", "end")):
                if event == "start" and element.tag == NS + "sheetData":
                    parent = element
                if event != "end" or element.tag != NS + "row":
                    continue
                values = {}
                for cell in element:
                    col = cell.get("r", "").rstrip("0123456789")
                    if col in ("A", "D", "E", "F"):
                        value = cell.findtext(NS + "v", "")
                        if cell.get("t") == "s":
                            value = strings[int(value)]
                        values[col] = value
                if element.get("r") == "1":
                    if values != {"A": "InvoiceNo", "D": "Quantity", "E": "InvoiceDate",
                                  "F": "UnitPrice"}:
                        raise ValueError("Unexpected Online Retail column layout")
                else:
                    source_rows += 1
                    key = values["A"].strip()
                    if (key.isdigit() and float(values["D"]) > 0 and
                            float(values["F"]) > 0):
                        day = origin + timedelta(days=int(float(values["E"])))
                        invoices[key] = min(invoices.get(key, day), day)
                parent.remove(element)
    return Counter(invoices.values()), source_rows, digest


def features(counts, index, weeks):
    previous = counts[index - 7]
    mean = statistics.mean(counts[index - 7 * lag] for lag in range(1, weeks + 1))
    return previous, mean


def fit(counts, start, end, weeks):
    # Least-squares blend of lag-7 and a rolling same-weekday mean on train only.
    cross = variance = 0.0
    for i in range(start, end):
        lag, mean = features(counts, i, weeks)
        cross += (counts[i] - lag) * (mean - lag)
        variance += (mean - lag) ** 2
    return min(1.0, max(0.0, cross / variance)) if variance else 0.0


def score(counts, start, end, weeks, weight):
    errors = []
    for i in range(start, end):
        lag, mean = features(counts, i, weeks)
        errors.append(abs(counts[i] - (lag + weight * (mean - lag))))
    return {"mae_orders": statistics.mean(errors),
            "wape_percent": 100 * sum(errors) / sum(counts[start:end])}


def benchmark(path):
    by_date, source_rows, digest = issued_invoices(path)
    # Boundary dates may be partial. Missing interior calendar days count as zero.
    first, last = min(by_date) + timedelta(days=1), max(by_date) - timedelta(days=1)
    dates = [first + timedelta(days=i) for i in range((last - first).days + 1)]
    counts = [by_date[day] for day in dates]
    train_end = len(counts) * 70 // 100
    valid_end = len(counts) * 85 // 100
    warmup = 56
    if train_end <= warmup:
        raise ValueError("Not enough history for a chronological benchmark")
    candidates = [(1, 0.0)] + [(w, fit(counts, warmup, train_end, w)) for w in (4, 8)]
    validation = [score(counts, train_end, valid_end, *c) for c in candidates]
    best = min(range(len(candidates)), key=lambda i: validation[i]["mae_orders"])
    return {
        "source_rows": source_rows, "archive_sha256": digest,
        "distinct_issued_invoices_including_boundary_dates": sum(by_date.values()),
        "splits": {
            name: {"first": dates[a].isoformat(), "last": dates[b-1].isoformat(),
                   "days": b-a, "issued_invoices": sum(counts[a:b])}
            for name, a, b in [("train", 0, train_end), ("validation", train_end, valid_end),
                               ("test", valid_end, len(counts))]
        },
        "validation_candidates": [{"weeks": w, "mean_weight": weight, **s}
                                  for (w, weight), s in zip(candidates, validation)],
        "selected_weeks": candidates[best][0], "selected_mean_weight": candidates[best][1],
        "test_selected": score(counts, valid_end, len(counts), *candidates[best]),
        "test_lag7_baseline": score(counts, valid_end, len(counts), 1, 0.0),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("uci_zip", type=Path, help="UCI #352 online+retail.zip")
    print(json.dumps(benchmark(parser.parse_args().uci_zip), indent=2))
