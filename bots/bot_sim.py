#!/usr/bin/env python3
"""에임봇 궤적 시뮬레이터 — mouse_tracker.html 의 CSV 와 같은 형식으로 출력.

봇 종류(bot_type)
  linear   : 일정 속도 직선 (가장 단순한 봇)
  minjerk  : 직선 + 최소저크(minimum-jerk) 속도 프로파일 (이상적으로 매끄러운 봇)
  bezier   : 곡선(2차 베지어) + 최소저크 속도 (곡률이 있는 매끄러운 봇)
  human    : bezier + 가우시안 손떨림 + 속도 변동 + 목표 근처 보정 (사람 흉내 봇 = 가장 어려운 상대)

사용:  python3 bot_sim.py --sessions 25 --out bot_sessions.csv --seed 1
샘플링: --dt 는 평균 샘플 간격(ms). 사람 데이터의 실제 간격 분포에 맞춰 줄 것!
        --jitter 는 간격의 표준편차(ms). 0이면 완전 등간격(= 봇 티가 남).
"""
import argparse, csv, math, random

W, H, TOTAL = 1000, 600, 40
RADII = [18, 26, 34]
MIN_DIST = 260
COLS = ["player_id", "device", "sens_note", "session_id", "trial", "t_ms", "x", "y",
        "event", "target_x", "target_y", "target_r", "hit"]
BOT_TYPES = ["linear", "minjerk", "bezier", "human"]
HUMANLIKE = ("human", "demo_human")   # demo_human = 실제 사람 데이터가 없을 때 쓰는 합성 예시(사람 아님!)


def new_target(prev, rng):
    r = rng.choice(RADII)
    for _ in range(200):
        x = r + 20 + rng.random() * (W - 2 * r - 40)
        y = r + 20 + rng.random() * (H - 2 * r - 40)
        if prev is None or math.hypot(x - prev[0], y - prev[1]) >= MIN_DIST:
            break
    return x, y, r


def min_jerk(u):
    """0~1 -> 0~1, 시작/끝 속도·가속도 0"""
    return 10 * u**3 - 15 * u**4 + 6 * u**5


def move_time(dist, r, rng, bot_type):
    """Fitts 법칙 기반 이동 시간(ms). 봇은 사람보다 빠르고 분산이 작다."""
    idx = math.log2(dist / (2 * r) + 1)
    if bot_type in HUMANLIKE:
        return max(120, (110 + 95 * idx) * rng.lognormvariate(0, 0.12))
    return max(40, (60 + 40 * idx) * rng.lognormvariate(0, 0.04))


def bezier(p0, p1, p2, s):
    a = (1 - s) ** 2
    b = 2 * (1 - s) * s
    c = s ** 2
    return a * p0[0] + b * p1[0] + c * p2[0], a * p0[1] + b * p1[1] + c * p2[1]


def make_path(p0, p1, bot_type, rng):
    """경로를 s(0~1) -> (x,y) 함수로 반환"""
    if bot_type in ("linear", "minjerk"):
        return lambda s: (p0[0] + (p1[0] - p0[0]) * s, p0[1] + (p1[1] - p0[1]) * s)
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    d = math.hypot(dx, dy)
    nx, ny = -dy / d, dx / d  # 수직 방향
    bend = rng.gauss(0, 0.08 if bot_type in ("bezier", "demo_human") else 0.05) * d
    c = ((p0[0] + p1[0]) / 2 + nx * bend, (p0[1] + p1[1]) / 2 + ny * bend)
    return lambda s: bezier(p0, c, p1, s)


def sample_times(T, dt, jitter, rng):
    ts, t = [0.0], 0.0
    while True:
        t += max(1.0, rng.gauss(dt, jitter)) if jitter > 0 else dt
        if t >= T:
            break
        ts.append(t)
    if len(ts) > 1 and T - ts[-1] < 1.0:
        ts.pop()
    ts.append(T)
    return ts


def simulate_session(pid, bot_type, sid, rng, dt, jitter):
    rows, t0 = [], 0.0
    cur = (W / 2, H / 2)
    tg = None
    for trial in range(1, TOTAL + 1):
        tx, ty, r = new_target(tg and (tg[0], tg[1]), rng)
        tg = (tx, ty, r)
        base = [pid, "demo_human" if bot_type == "demo_human" else "bot", bot_type, sid, trial]
        tinfo = ["%.1f" % tx, "%.1f" % ty, r]
        rows.append(base + ["%.2f" % t0, "%.2f" % cur[0], "%.2f" % cur[1], "spawn"] + tinfo + [""])

        # 목표: 봇은 원 중심 근처(정확), human 봇은 중심에서 약간 벗어난 점
        aim = (tx, ty) if bot_type not in HUMANLIKE else (tx + rng.gauss(0, r * 0.25), ty + rng.gauss(0, r * 0.25))
        T = move_time(math.hypot(aim[0] - cur[0], aim[1] - cur[1]), r, rng, bot_type)
        path = make_path(cur, aim, bot_type, rng)
        ts = sample_times(T, dt, jitter, rng)

        # 사람 흉내 봇: 저주파 손떨림(AR(1) 노이즈)
        nx = ny = 0.0
        for t in ts[1:]:
            u = t / T
            s = u if bot_type == "linear" else min_jerk(u)
            if bot_type == "demo_human":
                s = min_jerk(u ** 0.8)          # 사람은 가속이 빠르고 감속이 긴 비대칭 속도
            x, y = path(s)
            if bot_type in HUMANLIKE:
                amp = (2.0 if bot_type == "demo_human" else 1.2) * math.sin(math.pi * u) + 0.15   # 이동 중간에 떨림 큼
                nx = 0.85 * nx + rng.gauss(0, amp)
                ny = 0.85 * ny + rng.gauss(0, amp)
                x, y = x + nx, y + ny
            x = min(max(x, 0), W)
            y = min(max(y, 0), H)
            rows.append(base + ["%.2f" % (t0 + t), "%.2f" % x, "%.2f" % y, "move"] + tinfo + [""])
            cur = (x, y)
        # 클릭 (human 봇은 반응 지연 + 약간의 위치 오차, 목표 안에 들어가도록 보정)
        click_t = t0 + T + (rng.uniform(30, 90) if bot_type in HUMANLIKE else rng.uniform(0, 8))
        cx, cy = cur
        if math.hypot(cx - tx, cy - ty) > r * 0.9:
            cx, cy = tx + rng.gauss(0, r * 0.2), ty + rng.gauss(0, r * 0.2)
        rows.append(base + ["%.2f" % click_t, "%.2f" % cx, "%.2f" % cy, "click"] + tinfo + [1])
        cur, t0 = (cx, cy), click_t + rng.uniform(0, 4)
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sessions", type=int, default=25, help="봇 종류별 세션 수")
    ap.add_argument("--dt", type=float, default=8.0, help="평균 샘플 간격(ms)")
    ap.add_argument("--jitter", type=float, default=1.5, help="샘플 간격 표준편차(ms)")
    ap.add_argument("--demo-human", type=int, default=0, help="합성 예시 사람 세션 수(실제 데이터 없을 때만)")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--out", default="bot_sessions.csv")
    a = ap.parse_args()
    rng = random.Random(a.seed)
    n = 0
    with open(a.out, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(COLS)
        plan = [(bt, a.sessions) for bt in BOT_TYPES] + [("demo_human", a.demo_human)]
        for bt, cnt in plan:
            for k in range(cnt):
                pid = ("DEMO_%02d" if bt == "demo_human" else "BOT_" + bt + "_%02d") % k
                jit = a.jitter * 2.5 if bt == "demo_human" else a.jitter   # 사람(OS 이벤트)은 간격이 더 불규칙
                w.writerows(simulate_session(pid, bt, pid, rng, a.dt, jit))
                n += 1
    print("wrote %d sessions -> %s" % (n, a.out))


if __name__ == "__main__":
    main()
