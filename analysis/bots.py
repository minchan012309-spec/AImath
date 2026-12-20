import math, random
import numpy as np

KINDS = ["line", "decay", "mimic"]
KIND_LABELS = {"line": "직선 스냅 봇", "decay": "부드러운 감쇠 봇", "mimic": "흔들기 추가 봇", "minjerk": "최소 저크", "curve": "곡선"}
COLS = ["session", "player", "kind", "trial", "t", "x", "y", "event", "tx", "ty", "tr"]


def minjerk(u):
    return 10 * u**3 - 15 * u**4 + 6 * u**5


class Timing:
    """Sample intervals copied from real human recordings, so a bot can't be caught by its clock."""

    def __init__(self, human_trials=None, fixed=None):
        self.fixed = fixed
        self.pool = []
        for tr in human_trials or []:
            d = np.diff(tr["t"])
            d = d[d > 0]
            if len(d) > 20:
                self.pool.append(d)

    def times(self, T, rng):
        if self.fixed or not self.pool:
            step = self.fixed or 8.0
            return list(np.arange(step, T, step)) + [T]
        d = self.pool[rng.randrange(len(self.pool))]
        k = rng.randrange(len(d))
        out, t = [], 0.0
        while True:
            t += d[k % len(d)]
            k += 1
            if t >= T:
                break
            out.append(t)
        return out + [T]


def fitts(D, r, a, b):
    return a + b * math.log2(D / (2 * r) + 1)


def path_fn(p0, p1, kind, rng):
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    D = math.hypot(dx, dy)
    if kind in ("line", "minjerk", "decay"):
        return lambda s: (p0[0] + dx * s, p0[1] + dy * s)
    bend = rng.gauss(0, 0.1) * D
    cx = (p0[0] + p1[0]) / 2 - dy / D * bend
    cy = (p0[1] + p1[1]) / 2 + dx / D * bend
    def f(s):
        a, b, c = (1 - s) ** 2, 2 * (1 - s) * s, s * s
        return a * p0[0] + b * cx + c * p1[0], a * p0[1] + b * cy + c * p1[1]
    return f


def move(p0, target, kind, rng, timing, fit, noise):
    """one aiming movement -> list of (t, x, y), t from movement start"""
    tx, ty, r = target
    if kind == "mimic":
        aim = (tx + rng.gauss(0, r * 0.3), ty + rng.gauss(0, r * 0.3))
    else:
        aim = (tx, ty)
    D = math.hypot(aim[0] - p0[0], aim[1] - p0[1])
    T = fitts(D, r, *fit) * rng.lognormvariate(0, 0.15)
    if kind == "line":
        T *= 0.5
    elif kind != "mimic":
        T *= 0.8
    T = max(T, 60)

    pts = []
    if kind == "mimic" and rng.random() < 0.6:
        over = rng.uniform(0.9, 1.08)
        mid = (p0[0] + (aim[0] - p0[0]) * over, p0[1] + (aim[1] - p0[1]) * over)
        T1 = T * rng.uniform(0.7, 0.8)
        segs = [(p0, mid, T1, "mimic"), (mid, aim, T - T1, "minjerk")]
    else:
        segs = [(p0, aim, T, kind)]

    t0 = 0.0
    for a, b, Ts, k in segs:
        f = path_fn(a, b, k, rng)
        for t in timing.times(Ts, rng):
            u = t / Ts
            s = u if k == "line" else 1 - (1 - u) ** 3 if k == "decay" else minjerk(u)
            pts.append((t0 + t, *f(s), u))
        t0 += Ts

    if kind == "mimic" and noise > 0:
        nx = ny = 0.0
        last = 0.0
        out = []
        for t, x, y, u in pts:
            k = min((t - last) / 10.0, 1.0)
            last = t
            amp = noise * (0.3 + math.sin(math.pi * min(t / T, 1)))
            nx = (1 - 0.15 * k) * nx + rng.gauss(0, amp * math.sqrt(k))
            ny = (1 - 0.15 * k) * ny + rng.gauss(0, amp * math.sqrt(k))
            fade = min(1.0, (T - t) / 80 + 0.15)
            out.append((t, x + nx * fade, y + ny * fade))
        return out
    return [(t, x, y) for t, x, y, _ in pts]


def play(targets, kind, rng, timing, fit, noise=1.0, session="bot", start=(500, 300)):
    """replay a list of targets (tx, ty, r) the way a bot would. Same CSV rows as the web recorder."""
    rows, t, cur = [], 0.0, start
    for i, tg in enumerate(targets, 1):
        base = [session, "bot", kind, i]
        tinfo = ["%.1f" % tg[0], "%.1f" % tg[1], tg[2]]
        rows.append(base + ["%.2f" % t, "%.2f" % cur[0], "%.2f" % cur[1], "spawn"] + tinfo)
        t += rng.uniform(180, 300) if kind == "mimic" else rng.uniform(20, 60)
        for dt, x, y in move(cur, tg, kind, rng, timing, fit, noise):
            rows.append(base + ["%.2f" % (t + dt), "%.2f" % x, "%.2f" % y, "move"] + tinfo)
            last = (x, y)
        t += dt
        t += rng.uniform(40, 120) if kind == "mimic" else rng.uniform(0, 10)
        if math.hypot(last[0] - tg[0], last[1] - tg[1]) > tg[2]:
            last = (tg[0], tg[1])
        rows.append(base + ["%.2f" % t, "%.2f" % last[0], "%.2f" % last[1], "click"] + tinfo)
        cur = last
    return rows
