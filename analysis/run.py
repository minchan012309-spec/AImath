"""
python3 analysis/run.py                 # data/human/*.csv -> results/, web/model.js
python3 analysis/run.py "other/*.csv"   # different human files
"""
import sys, os, json, math, random, csv
from collections import defaultdict
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from traj import read, table, features, FEATS, LABELS
from bots import Timing, play, KINDS, KIND_LABELS, COLS
from model import Perceptron, confusion

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "results")
MOVE = [f for f in FEATS if f != "dtcv"]
NOISES = [0, 0.5, 1, 2, 3, 4, 6, 8]


def fit_fitts(trials):
    ids, mts = [], []
    for tr in trials:
        f = features(tr)
        if f:
            ids.append(math.log2(f["dist"] / (2 * tr["tr"]) + 1))
            mts.append(f["dur"])
    A = np.vstack([np.ones(len(ids)), ids]).T
    (a, b), *_ = np.linalg.lstsq(A, np.array(mts), rcond=None)
    r2 = 1 - np.var(np.array(mts) - A @ [a, b]) / np.var(mts)
    return float(a), float(b), float(r2), ids, mts


def targets_of(trials):
    by = defaultdict(list)
    for tr in sorted(trials, key=lambda t: (t["session"], t["trial"])):
        by[tr["session"]].append((tr["tx"], tr["ty"], tr["tr"]))
    return by


def rows_to_trials(rows):
    by = defaultdict(list)
    for r in rows:
        by[(r[0], r[3])].append(r)
    out = []
    for (s, i), rs in by.items():
        a = np.array([[float(r[4]), float(r[5]), float(r[6])] for r in rs])
        out.append(dict(session=s, player="bot", kind=rs[0][2], trial=i,
                        tx=float(rs[0][8]), ty=float(rs[0][9]), tr=float(rs[0][10]),
                        t=a[:, 0], x=a[:, 1], y=a[:, 2]))
    return out


def make_bots(tg, timing, fit, seed, kinds=KINDS, noise=1.0, tag=""):
    rng = random.Random(seed)
    trials, raw = [], []
    for s, targets in tg.items():
        for k in kinds:
            rows = play(targets, k, rng, timing, fit, noise, session="%s~%s%s" % (s, k, tag))
            raw += rows
            trials += rows_to_trials(rows)
    return trials, raw


def origin(row):
    return row["session"].split("~")[0]


def matrix(rows, feats):
    X = np.array([[r[f] for f in feats] for r in rows])
    y = np.array([0 if r["kind"] == "human" else 1 for r in rows])
    return X, y


def crossval(rows, feats):
    """leave one human session out; bots made from that session's targets leave with it"""
    groups = sorted({origin(r) for r in rows})
    score = np.zeros(len(rows))
    for g in groups:
        te = np.array([origin(r) == g for r in rows])
        X, y = matrix([r for r, m in zip(rows, te) if not m], feats)
        m = Perceptron().fit(X, y)
        Xt, _ = matrix([r for r, m in zip(rows, te) if m], feats)
        score[te] = m.score(Xt)
    return score


def report(rows, score, a=0.0):
    y = np.array([0 if r["kind"] == "human" else 1 for r in rows])
    c = confusion(y, (score >= a).astype(int))
    c["per_kind"] = {}
    for k in KINDS:
        m = np.array([r["kind"] == k for r in rows])
        if m.any():
            c["per_kind"][k] = float((score[m] >= a).mean())
    return c


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    provisional = "--provisional" in sys.argv
    pattern = args[0] if args else os.path.join(ROOT, "data", "human", "*.csv")
    human = [t for t in read([pattern]) if t["kind"] == "human"]
    if not human:
        sys.exit("no human recordings in %s" % pattern)
    os.makedirs(OUT, exist_ok=True)
    H = table(human)
    sessions = sorted({r["session"] for r in H})
    players = sorted({r["player"] for r in H})
    print("human: %d players, %d sessions, %d movements" % (len(players), len(sessions), len(H)))

    a, b, r2, ids, mts = fit_fitts(human)
    print("Fitts: MT = %.0f + %.0f * ID  (R^2 %.2f)" % (a, b, r2))
    tg = targets_of(human)
    fair_timing = Timing(human)

    res = dict(n_players=len(players), n_sessions=len(sessions), n_human=len(H),
               fitts=dict(a=a, b=b, r2=r2), feats=FEATS, labels=LABELS)

    # 1. naive bots on their own fixed 8 ms clock
    bt, _ = make_bots(tg, Timing(fixed=8.0), (a, b), 1)
    unfair = H + table(bt)
    s1 = crossval(unfair, FEATS)
    m1 = Perceptron().fit(*matrix(unfair, FEATS))
    res["unfair"] = dict(report(unfair, s1), weights=dict(zip(FEATS, m1.w.round(3).tolist())))

    # 2. same bots, but sampled on real human event timing
    bt, raw = make_bots(tg, fair_timing, (a, b), 2)
    fair = H + table(bt)
    m2 = Perceptron().fit(*matrix(fair, FEATS))
    res["fair_all"] = dict(report(fair, crossval(fair, FEATS)), weights=dict(zip(FEATS, m2.w.round(3).tolist())))

    s3 = crossval(fair, MOVE)
    m3 = Perceptron().fit(*matrix(fair, MOVE))
    res["fair"] = dict(report(fair, s3), weights=dict(zip(MOVE, m3.w.round(3).tolist())),
                       b=round(float(m3.b), 3), loss=m3.loss[::10])

    ys = np.array([0 if r["kind"] == "human" else 1 for r in fair])
    sweep = []
    for th in np.linspace(-6, 6, 49):
        c = confusion(ys, (s3 >= th).astype(int))
        sweep.append(dict(a=round(float(th), 2), precision=c["precision"], recall=c["recall"],
                          fpr=c["fp"] / max(c["fp"] + c["tn"], 1)))
    res["threshold"] = sweep

    # 3. judge a whole session instead of one movement
    by = defaultdict(list)
    for r, s in zip(fair, s3):
        by[r["session"]].append((s, r["kind"]))
    sess = [dict(session=k, kind=v[0][1], mean=float(np.mean([x[0] for x in v])),
                 share=float(np.mean([x[0] >= 0 for x in v]))) for k, v in by.items()]
    ysess = np.array([0 if s["kind"] == "human" else 1 for s in sess])
    res["session"] = dict(confusion(ysess, np.array([s["mean"] >= 0 for s in sess]).astype(int)), items=sess)

    # 4. arms race: louder tremor on the mimic bot
    race = []
    hum = [r for r in fair]
    for nz in NOISES:
        tr, _ = make_bots(tg, fair_timing, (a, b), 100 + int(nz * 10), kinds=["mimic"], noise=nz, tag="n%g" % nz)
        mim = table(tr)
        Xm, _ = matrix(mim, MOVE)
        caught_old = float((m3.score(Xm) >= 0).mean())
        retrain = [r for r in hum if r["kind"] != "mimic"] + mim
        s = crossval(retrain, MOVE)
        c = report(retrain, s)
        race.append(dict(noise=nz, caught_fixed=caught_old, caught_retrained=c["per_kind"]["mimic"],
                         human_flagged=c["fp"] / max(c["fp"] + c["tn"], 1),
                         wobble=float(np.mean([r["wobble"] for r in mim]))))
        print("noise %-4g caught %.2f -> retrained %.2f, humans flagged %.3f" %
              (nz, caught_old, c["per_kind"]["mimic"], race[-1]["human_flagged"]))
    res["race"] = race
    res["human_wobble"] = float(np.mean([r["wobble"] for r in H]))

    with open(os.path.join(OUT, "results.json"), "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT, "features.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["session", "player", "kind", "trial"] + FEATS + ["dur", "dist", "score"])
        for r, s in zip(fair, s3):
            w.writerow([r["session"], r["player"], r["kind"], r["trial"]] +
                       ["%.4f" % r[k] for k in FEATS + ["dur", "dist"]] + ["%.3f" % s])
    with open(os.path.join(OUT, "bots_fair.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(COLS)
        w.writerows(raw)

    pool = np.concatenate(fair_timing.pool)[:4000] if fair_timing.pool else []
    model = dict(feats=MOVE, mu=m3.mu.round(4).tolist(), sd=m3.sd.round(4).tolist(),
                 w=m3.w.round(4).tolist(), b=round(float(m3.b), 4), fitts=[round(a, 1), round(b, 1)],
                 dt=[round(float(d), 2) for d in pool], trained_on=dict(players=len(players), sessions=len(sessions)))
    ex = []
    seen = set()
    for tr in human:
        if tr["session"] not in seen and features(tr) and len(ex) < 3:
            seen.add(tr["session"])
            ex.append((tr, ("합성 예시 · 사람" if provisional else "사람 · " + tr["player"])))
    for k in KINDS:
        tr = next(b for b in bt if b["kind"] == k and features(b))
        ex.append((tr, "봇 · " + KIND_LABELS[k]))
    model["examples"] = [dict(who=who, target=dict(x=tr["tx"], y=tr["ty"], r=tr["tr"]),
                              pts=[[round(float(a), 1), round(float(b), 1), round(float(c), 1)] for a, b, c in zip(tr["t"], tr["x"], tr["y"])])
                         for tr, who in ex]
    if provisional:
        model["provisional"] = True
    with open(os.path.join(ROOT, "web", "model.js"), "w", encoding="utf-8") as f:
        f.write("window.MODEL = " + json.dumps(model, separators=(",", ":")) + ";\n")

    for name in ("unfair", "fair_all", "fair"):
        c = res[name]
        print("%-8s precision %.3f recall %.3f | %s" % (name, c["precision"], c["recall"],
              " ".join("%s=%+.2f" % kv for kv in c["weights"].items())))
    print("per kind:", res["fair"]["per_kind"])
    print("sessions:", {k: res["session"][k] for k in ("precision", "recall", "fp", "fn")})


if __name__ == "__main__":
    main()
