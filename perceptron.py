#!/usr/bin/env python3
"""특징 CSV -> 퍼셉트론 학습 + 정밀도/재현율 검증 (numpy만 사용).

사용: python3 perceptron.py data/features.csv [--feats peak_ratio,dt_cv,...] [--epochs 50]
핵심: 같은 사람/같은 봇 세션이 train/test 양쪽에 섞이지 않게 group 단위로 나눈다(누수 방지).
"""
import argparse, csv, collections, random
import numpy as np
from features import FEATS, NAMES


def load(fn):
    rows = list(csv.DictReader(open(fn)))
    return rows


def split_by_group(rows, test_frac, seed):
    rng = random.Random(seed)
    gs = sorted({(r["label"], r["group"]) for r in rows})
    test = set()
    for lab in ("0", "1"):
        g = [x for x in gs if x[0] == lab]
        rng.shuffle(g)
        test |= set(g[: max(1, int(len(g) * test_frac))])
    tr = [r for r in rows if (r["label"], r["group"]) not in test]
    te = [r for r in rows if (r["label"], r["group"]) in test]
    return tr, te


def train_perceptron(X, y, epochs=50, lr=0.1, seed=0):
    """y in {-1,+1}. 틀린 점마다 w += lr*y*x, b += lr*y"""
    rng = np.random.RandomState(seed)
    w, b = np.zeros(X.shape[1]), 0.0
    hist = []
    for ep in range(epochs):
        mistakes = 0
        for i in rng.permutation(len(X)):
            if y[i] * (X[i] @ w + b) <= 0:
                w += lr * y[i] * X[i]
                b += lr * y[i]
                mistakes += 1
        hist.append(mistakes)
        if mistakes == 0:
            break
    return w, b, hist


def metrics(y, p):
    tp = int(((y == 1) & (p == 1)).sum()); fp = int(((y == -1) & (p == 1)).sum())
    fn = int(((y == 1) & (p == -1)).sum()); tn = int(((y == -1) & (p == -1)).sum())
    prec = tp / (tp + fp) if tp + fp else 0.0
    rec = tp / (tp + fn) if tp + fn else 0.0
    return tp, fp, fn, tn, prec, rec


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("csv")
    ap.add_argument("--feats", default=",".join(FEATS))
    ap.add_argument("--epochs", type=int, default=50)
    ap.add_argument("--seed", type=int, default=0)
    a = ap.parse_args()
    fs = a.feats.split(",")
    rows = load(a.csv)
    tr, te = split_by_group(rows, 0.3, a.seed)
    X = lambda rs: np.array([[float(r[f]) for f in fs] for r in rs])
    Y = lambda rs: np.array([1 if r["label"] == "1" else -1 for r in rs])
    Xtr, Xte, ytr, yte = X(tr), X(te), Y(tr), Y(te)
    mu, sd = Xtr.mean(0), Xtr.std(0) + 1e-9
    w, b, hist = train_perceptron((Xtr - mu) / sd, ytr, a.epochs, seed=a.seed)
    pred = np.where(((Xte - mu) / sd) @ w + b > 0, 1, -1)
    tp, fp, fn, tn, prec, rec = metrics(yte, pred)
    print("train %d / test %d (그룹 단위 분할) | 에폭 %d, 마지막 에폭 오분류 %d" % (len(tr), len(te), len(hist), hist[-1]))
    print("혼동행렬  TP=%d FP=%d FN=%d TN=%d" % (tp, fp, fn, tn))
    print("정밀도 %.3f  재현율 %.3f  F1 %.3f" % (prec, rec, 2 * prec * rec / (prec + rec + 1e-12)))
    print("\n봇 종류별 재현율(잡아낸 비율)")
    kinds = collections.defaultdict(list)
    for r, p in zip(te, pred):
        if r["label"] == "1":
            kinds[r["kind"]].append(p == 1)
    for k, v in kinds.items():
        print("  %-10s %.3f (%d개)" % (k, np.mean(v), len(v)))
    print("\n가중치(표준화 후 |w| 큰 순 = 판별에 중요한 특징)")
    for i in np.argsort(-abs(w)):
        print("  %+7.3f  %s" % (w[i], NAMES.get(fs[i], fs[i])))


if __name__ == "__main__":
    main()
