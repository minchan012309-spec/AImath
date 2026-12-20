#!/usr/bin/env python3
"""data/features.csv -> web/perceptron_lab.html (데이터를 내장한 단일 HTML)"""
import csv, json, sys
from features import FEATS, NAMES
src = sys.argv[1] if len(sys.argv) > 1 else "data/features.csv"
rows = list(csv.DictReader(open(src)))
kinds = sorted({r["kind"] for r in rows}); groups = {}
out = []
for r in rows:
    g = groups.setdefault(r["label"] + "|" + r["group"], len(groups))
    out.append([int(r["label"]), g, kinds.index(r["kind"])] + [round(float(r[f]), 3) for f in FEATS])
data = {"feats": FEATS, "names": NAMES, "kinds": kinds, "rows": out}
html = open("lab/template.html", encoding="utf-8").read().replace("__DATA__", json.dumps(data, ensure_ascii=False, separators=(",", ":")))
open("web/perceptron_lab.html", "w", encoding="utf-8").write(html)
print("web/perceptron_lab.html", len(html) // 1024, "KB,", len(out), "rows")
