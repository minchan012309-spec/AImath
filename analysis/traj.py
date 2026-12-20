import csv, glob, math
from collections import defaultdict
import numpy as np

FEATS = ["eff", "peak", "subs", "wobble", "jerk", "dtcv"]
LABELS = {
    "eff": "경로 효율",
    "peak": "최고속도 시점",
    "subs": "보정 횟수",
    "wobble": "방향 떨림(°)",
    "jerk": "log 저크",
    "dtcv": "샘플 간격 불규칙도",
}
STEP = 10  # ms, resampling grid


def read(paths):
    """CSV files -> list of trials. A trial = one target, from spawn to the hitting click."""
    trials = defaultdict(list)
    meta = {}
    files = []
    for p in paths:
        files += sorted(glob.glob(p))
    for fn in files:
        with open(fn, encoding="utf-8-sig") as f:
            for r in csv.DictReader(f):
                key = (r["session"], int(r["trial"]))
                trials[key].append((float(r["t"]), float(r["x"]), float(r["y"]), r["event"]))
                meta[key] = dict(session=r["session"], player=r["player"], kind=r["kind"],
                                 tx=float(r["tx"]), ty=float(r["ty"]), tr=float(r["tr"]))
    out = []
    for key, rows in trials.items():
        rows.sort(key=lambda r: r[0])
        clicks = [i for i, r in enumerate(rows) if r[3] == "click"]
        if not clicks:
            continue
        rows = rows[: clicks[-1] + 1]
        a = np.array([r[:3] for r in rows])
        out.append(dict(meta[key], trial=key[1], t=a[:, 0], x=a[:, 1], y=a[:, 2]))
    return out


def onset(t, x, y, px=3.0):
    d = np.hypot(x - x[0], y - y[0])
    i = int(np.argmax(d > px)) if (d > px).any() else 0
    return max(i - 1, 0)


def resample(t, x, y, step=STEP):
    g = np.arange(t[0], t[-1] + 1e-9, step)
    return g, np.interp(g, t, x), np.interp(g, t, y)


def smooth(v, k=3):
    if len(v) < k:
        return v
    p = k // 2
    v2 = np.concatenate([np.repeat(v[0], p), v, np.repeat(v[-1], p)])
    return np.convolve(v2, np.ones(k) / k, mode="valid")


def count_peaks(v, floor=0.15, dip=0.8):
    """speed peaks = sub-movements. Two peaks count separately only if speed drops between them."""
    vmax = v.max()
    peaks = [i for i in range(1, len(v) - 1)
             if v[i] >= v[i - 1] and v[i] > v[i + 1] and v[i] > floor * vmax]
    kept = []
    for i in peaks:
        if kept and v[kept[-1]:i + 1].min() > dip * min(v[kept[-1]], v[i]):
            if v[i] > v[kept[-1]]:
                kept[-1] = i
            continue
        kept.append(i)
    return len(kept)


def features(tr):
    t, x, y = tr["t"], tr["x"], tr["y"]
    i0 = onset(t, x, y)
    t, x, y = t[i0:], x[i0:], y[i0:]
    if len(t) < 6 or t[-1] - t[0] < 60:
        return None
    dt = np.diff(t)
    dt = dt[dt > 0]
    D = math.hypot(x[-1] - x[0], y[-1] - y[0])
    if D < 80:
        return None

    g, gx, gy = resample(t, x, y)
    gx, gy = smooth(gx), smooth(gy)
    vx, vy = np.diff(gx) / STEP, np.diff(gy) / STEP
    v = smooth(np.hypot(vx, vy), 5)
    T = g[-1] - g[0]
    path = np.hypot(np.diff(gx), np.diff(gy)).sum()
    D = math.hypot(gx[-1] - gx[0], gy[-1] - gy[0])

    eff = min(D / path, 1.0) if path > 0 else 1.0
    peak = (np.argmax(v) + 0.5) / len(v)

    subs = count_peaks(v)

    seg = np.hypot(np.diff(gx), np.diff(gy))
    ang = np.arctan2(np.diff(gy), np.diff(gx))[seg > 0.5]
    if len(ang) > 3:
        da = np.angle(np.exp(1j * np.diff(ang)))
        wobble = float(np.degrees(np.std(da)))
    else:
        wobble = 0.0

    ax_, ay_ = np.diff(vx) / STEP, np.diff(vy) / STEP
    jx, jy = np.diff(ax_) / STEP, np.diff(ay_) / STEP
    J = ((jx ** 2 + jy ** 2).sum() * STEP) * T ** 5 / D ** 2
    jerk = math.log10(max(J, 1.0))

    dtcv = float(np.std(dt) / np.mean(dt)) if len(dt) > 2 else 0.0
    return dict(eff=eff, peak=peak, subs=subs, wobble=wobble, jerk=jerk, dtcv=dtcv, dur=T, dist=D)


def table(trials):
    rows = []
    for tr in trials:
        f = features(tr)
        if f:
            f.update(session=tr["session"], player=tr["player"], kind=tr["kind"], trial=tr["trial"])
            rows.append(f)
    return rows
