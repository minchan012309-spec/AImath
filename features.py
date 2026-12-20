#!/usr/bin/env python3
"""궤적 CSV(트래커/봇 시뮬레이터 형식) -> 궤적(표적 1개)당 특징 1행.

사용: python3 features.py data/demo_sessions.csv data/human/*.csv --out data/features.csv
label: 1 = 봇(device == bot), 0 = 사람(그 외: mouse / trackpad / demo_human)
"""
import argparse, csv, collections, math
import numpy as np

FEATS = ["peak_ratio", "peak_pos", "path_excess", "heading_noise", "dt_cv", "log_dur"]
NAMES = {
    "peak_ratio": "최고속도 / 평균속도",
    "peak_pos": "최고속도 시점(0~1)",
    "path_excess": "경로 휘어짐 log(경로/직선)",
    "heading_noise": "진행방향 떨림(°)",
    "dt_cv": "샘플 간격 불규칙도",
    "log_dur": "log 이동시간(ms)",
}


def smooth(v, k=5):
    if len(v) < k:
        return v
    return np.convolve(v, np.ones(k) / k, mode="same")


def trial_features(t, x, y):
    dt = np.diff(t)
    ok = dt > 0.5
    if ok.sum() < 8:
        return None
    seg = np.hypot(np.diff(x), np.diff(y))
    speed = smooth(seg[ok] / dt[ok])
    chord = math.hypot(x[-1] - x[0], y[-1] - y[0])
    plen = seg.sum()
    if chord < 50 or plen <= 0 or speed.mean() <= 0:
        return None
    tt = (t[1:][ok] - t[0]) / (t[-1] - t[0])
    move = seg > 0.3
    ang = np.arctan2(np.diff(y)[move], np.diff(x)[move])
    dang = np.degrees(np.angle(np.exp(1j * np.diff(ang)))) if len(ang) > 3 else np.array([0.0])
    return [
        speed.max() / speed.mean(),
        float(tt[int(np.argmax(speed))]),
        math.log(max(plen / chord - 1, 1e-4)),
        float(np.std(dang)),
        float(np.std(dt) / np.mean(dt)),
        math.log(t[-1] - t[0]),
    ]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="+")
    ap.add_argument("--out", default="data/features.csv")
    a = ap.parse_args()
    groups = collections.defaultdict(list)
    for fn in a.files:
        for r in csv.DictReader(open(fn, encoding="utf-8-sig")):
            if r["event"] in ("spawn", "move"):
                groups[(r["player_id"], r["device"], r["sens_note"], r["session_id"], r["trial"])].append(
                    (float(r["t_ms"]), float(r["x"]), float(r["y"])))
    n = 0
    with open(a.out, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["label", "group", "kind", "session"] + FEATS)
        for (pid, dev, note, sid, trial), pts in groups.items():
            pts.sort()
            arr = np.array(pts)
            ft = trial_features(arr[:, 0], arr[:, 1], arr[:, 2])
            if ft is None:
                continue
            label = 1 if dev == "bot" else 0
            kind = note if dev in ("bot", "demo_human") else "real_human"
            w.writerow([label, pid, kind, sid] + ["%.4f" % v for v in ft])
            n += 1
    print("trajectories -> %d feature rows: %s" % (n, a.out))


if __name__ == "__main__":
    main()
