"""python3 analysis/figures.py  ->  results/fig/*.png   (run.py first)"""
import sys, os, json, csv, math
from collections import defaultdict
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager

sys.path.insert(0, os.path.dirname(__file__))
from traj import read, onset, resample, smooth, FEATS, LABELS, STEP
from bots import KINDS, KIND_LABELS
from model import Perceptron

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, "results")
FIG = os.path.join(RES, "fig")
BLUE, RED, YEL, INK, GREY = "#1E6BFF", "#FF3B4E", "#FFD23F", "#15171A", "#9AA0A8"
KCOL = {"human": BLUE, "line": "#7A1020", "minjerk": "#B3192B", "curve": "#E8505F", "mimic": RED}

for f in font_manager.findSystemFonts():
    if "SUIT" in f or "Pretendard" in f:
        font_manager.fontManager.addfont(f)
fam = [f.name for f in font_manager.fontManager.ttflist if f.name in ("Pretendard", "SUIT")]
plt.rcParams.update({
    "font.family": fam[:1] or ["sans-serif"], "font.size": 11, "axes.unicode_minus": False,
    "axes.spines.top": False, "axes.spines.right": False, "axes.edgecolor": "#C9CDD2",
    "axes.labelcolor": INK, "xtick.color": "#5A6068", "ytick.color": "#5A6068",
    "axes.titleweight": "bold", "axes.titlesize": 12, "figure.dpi": 100, "savefig.dpi": 220,
    "savefig.bbox": "tight", "legend.frameon": False,
})


def save(fig, name):
    fig.savefig(os.path.join(FIG, name), transparent=False, facecolor="white")
    plt.close(fig)
    print("  " + name)


def norm_path(tr):
    t, x, y = tr["t"], tr["x"], tr["y"]
    i0 = onset(t, x, y)
    t, x, y = t[i0:], x[i0:], y[i0:]
    dx, dy = x[-1] - x[0], y[-1] - y[0]
    D = math.hypot(dx, dy)
    if D < 80 or len(t) < 6:
        return None
    c, s = dx / D, dy / D
    u = ((x - x[0]) * c + (y - y[0]) * s) / D
    v = (-(x - x[0]) * s + (y - y[0]) * c) / D
    g, gx, gy = resample(t, x, y)
    sp = smooth(np.hypot(np.diff(smooth(gx)), np.diff(smooth(gy))) / STEP, 5)
    return u, v, sp


def main():
    os.makedirs(FIG, exist_ok=True)
    res = json.load(open(os.path.join(RES, "results.json"), encoding="utf-8"))
    rows = list(csv.DictReader(open(os.path.join(RES, "features.csv"), encoding="utf-8")))
    human = [t for t in read([os.path.join(ROOT, "data", "human", "*.csv")] + sys.argv[1:]) if t["kind"] == "human"]
    bots = read([os.path.join(RES, "bots_fair.csv")])
    by = defaultdict(list)
    for tr in human + bots:
        by[tr["kind"]].append(tr)
    order = ["human"] + KINDS
    name = dict(KIND_LABELS, human="사람")

    # 1. paths
    fig, axs = plt.subplots(1, 5, figsize=(15, 3.4), sharey=True)
    for ax, k in zip(axs, order):
        for tr in by[k][:60]:
            p = norm_path(tr)
            if p:
                ax.plot(p[0], p[1], color=KCOL[k], lw=0.8, alpha=0.35)
        ax.plot([0, 1], [0, 0], color=INK, lw=0.8, ls=(0, (2, 2)))
        ax.scatter([0, 1], [0, 0], s=18, color=INK, zorder=3)
        ax.set_title(name[k], color=KCOL[k] if k == "human" else INK)
        ax.set_xlim(-0.1, 1.2); ax.set_ylim(-0.3, 0.3); ax.set_xticks([0, 1]); ax.set_xticklabels(["출발", "표적"])
    axs[0].set_ylabel("옆으로 벗어난 정도\n(이동 거리 = 1)")
    save(fig, "paths.png")

    # 2. speed profiles
    fig, ax = plt.subplots(figsize=(7.5, 4))
    grid = np.linspace(0, 1, 60)
    for k in order:
        prof = []
        for tr in by[k][:300]:
            p = norm_path(tr)
            if p and len(p[2]) > 4 and p[2].max() > 0:
                s = p[2] / p[2].max()
                prof.append(np.interp(grid, np.linspace(0, 1, len(s)), s))
        if not prof:
            continue
        prof = np.array(prof)
        if k == "human":
            ax.fill_between(grid, *np.percentile(prof, [25, 75], axis=0), color=BLUE, alpha=0.15, lw=0)
        ax.plot(grid, np.median(prof, 0), color=KCOL[k], lw=2.6 if k in ("human", "mimic") else 1.6, label=name[k])
    ax.set_xlabel("이동 시간 (처음 = 0, 끝 = 1)")
    ax.set_ylabel("속도 (최고속도 = 1)")
    ax.legend(ncol=5, loc="upper center", bbox_to_anchor=(0.5, 1.13))
    save(fig, "speed.png")

    # 3. feature distributions
    fig, axs = plt.subplots(2, 3, figsize=(12, 6.2))
    for ax, f in zip(axs.flat, FEATS):
        h = np.array([float(r[f]) for r in rows if r["kind"] == "human"])
        b = np.array([float(r[f]) for r in rows if r["kind"] != "human"])
        lo, hi = np.percentile(np.r_[h, b], [1, 99])
        if f == "subs":
            bins = np.arange(0.5, max(hi, 4) + 1.5)
        else:
            bins = np.linspace(lo, hi + 1e-9, 30)
        ax.hist(b, bins=bins, color=RED, alpha=0.55, density=True, label="봇")
        ax.hist(h, bins=bins, color=BLUE, alpha=0.6, density=True, label="사람")
        ax.set_title(LABELS[f])
        ax.set_yticks([])
    axs[0, 0].legend()
    fig.tight_layout()
    save(fig, "features.png")

    # 4. weights: own clock vs human clock
    fig, axs = plt.subplots(1, 2, figsize=(11, 3.6), sharex=True)
    for ax, key, title in zip(axs, ("unfair", "fair_all"), ("봇이 자기 시계(8 ms)로 움직일 때", "봇을 사람 이벤트 간격으로 맞췄을 때")):
        w = res[key]["weights"]
        ks = list(w)
        vals = [w[k] for k in ks]
        cols = [YEL if k == "dtcv" else (RED if v > 0 else BLUE) for k, v in zip(ks, vals)]
        ax.barh([LABELS[k] for k in ks], vals, color=cols, edgecolor=[INK if k == "dtcv" else "none" for k in ks])
        ax.axvline(0, color=INK, lw=0.8)
        ax.invert_yaxis()
        ax.set_title(title)
        ax.set_xlabel("가중치 w (표준화 후)")
    fig.tight_layout()
    save(fig, "weights.png")

    # 5. two-feature perceptron line
    fa, fb = sorted(res["fair"]["weights"], key=lambda k: -abs(res["fair"]["weights"][k]))[:2]
    X = np.array([[float(r[fa]), float(r[fb])] for r in rows])
    y = np.array([0 if r["kind"] == "human" else 1 for r in rows])
    m = Perceptron().fit(X, y)
    fig, ax = plt.subplots(figsize=(6.6, 5))
    for lab, c, n in ((1, RED, "봇"), (0, BLUE, "사람")):
        ax.scatter(X[y == lab, 0], X[y == lab, 1], s=9, color=c, alpha=0.45, lw=0, label=n)
    xs = np.linspace(*np.percentile(X[:, 0], [0.5, 99.5]), 50)
    w, b = m.w / m.sd, m.b - (m.w * m.mu / m.sd).sum()
    ax.plot(xs, -(w[0] * xs + b) / w[1], color=INK, lw=2)
    ax.set_xlabel(LABELS[fa]); ax.set_ylabel(LABELS[fb])
    ax.set_ylim(*np.percentile(X[:, 1], [0.5, 99.5]))
    ax.legend(loc="upper right")
    ax.set_title("%.2f·x₁ %+.2f·x₂ %+.2f = 0" % (w[0], w[1], b), fontsize=11, fontweight="normal")
    save(fig, "boundary.png")

    # 6. loss
    fig, ax = plt.subplots(figsize=(6, 3.4))
    L = res["fair"]["loss"]
    ax.plot(np.arange(len(L)) * 10, L, color=INK, lw=2)
    ax.set_xlabel("경사하강법 반복 횟수"); ax.set_ylabel("손실 L")
    save(fig, "loss.png")

    # 7. threshold
    th = res["threshold"]
    fig, ax = plt.subplots(figsize=(7, 3.8))
    a = [t["a"] for t in th]
    ax.plot(a, [t["precision"] for t in th], color=INK, lw=2.2, label="정밀도")
    ax.plot(a, [t["recall"] for t in th], color=RED, lw=2.2, label="재현율")
    ax.plot(a, [t["fpr"] for t in th], color=BLUE, lw=1.6, ls="--", label="억울하게 봇으로 찍힌 사람 비율")
    ax.axvline(0, color=GREY, lw=0.8)
    ax.set_xlabel("임계값 a  (s ≥ a 이면 봇)"); ax.set_ylim(-0.02, 1.02)
    ax.legend(loc="center left")
    save(fig, "threshold.png")

    # 8. arms race
    race = res["race"]
    nz = [r["noise"] for r in race]
    fig, ax = plt.subplots(figsize=(7, 3.8))
    ax.plot(nz, [r["caught_fixed"] for r in race], "-o", color=RED, lw=2.2, ms=5, label="기존 판독기가 잡은 비율")
    ax.plot(nz, [r["caught_retrained"] for r in race], "-o", color=INK, lw=2.2, ms=5, label="그 봇으로 다시 학습한 뒤")
    ax.plot(nz, [r["human_flagged"] for r in race], "--", color=BLUE, lw=1.6, label="억울하게 찍힌 사람 비율")
    ax.set_xlabel("봇에 넣은 손떨림 크기 (px)"); ax.set_ylim(-0.02, 1.02)
    ax.legend(loc="center right")
    save(fig, "race.png")

    # 9. Fitts
    fi = res["fitts"]
    ids, mts = [], []
    for r in rows:
        if r["kind"] == "human":
            tr = float(r["dist"])
            mts.append(float(r["dur"]))
    for tr in human:
        pass
    xs_, ys_ = [], []
    hid = {(t["session"], t["trial"]): t for t in human}
    for r in rows:
        if r["kind"] == "human":
            t = hid.get((r["session"], int(r["trial"])))
            if t:
                xs_.append(math.log2(float(r["dist"]) / (2 * t["tr"]) + 1))
                ys_.append(float(r["dur"]))
    fig, ax = plt.subplots(figsize=(6, 3.8))
    ax.scatter(xs_, ys_, s=10, color=BLUE, alpha=0.5, lw=0)
    gx = np.linspace(min(xs_), max(xs_), 10)
    ax.plot(gx, fi["a"] + fi["b"] * gx, color=INK, lw=2)
    ax.set_xlabel("난이도 ID = log₂(거리 / 표적 지름 + 1)"); ax.set_ylabel("이동 시간 (ms)")
    ax.set_title("MT = %.0f + %.0f·ID" % (fi["a"], fi["b"]), fontsize=11, fontweight="normal")
    save(fig, "fitts.png")


if __name__ == "__main__":
    main()
