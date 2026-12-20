// Same math as analysis/traj.py and analysis/bots.py — keep the two in sync.
(function (root) {
  const STEP = 10;

  function onset(t, x, y, px = 3) {
    for (let i = 0; i < t.length; i++) {
      if (Math.hypot(x[i] - x[0], y[i] - y[0]) > px) return Math.max(i - 1, 0);
    }
    return 0;
  }

  function interp(g, t, v) {
    const out = new Array(g.length);
    let j = 0;
    for (let i = 0; i < g.length; i++) {
      while (j < t.length - 2 && t[j + 1] < g[i]) j++;
      const span = t[j + 1] - t[j];
      const u = span > 0 ? Math.min(Math.max((g[i] - t[j]) / span, 0), 1) : 0;
      out[i] = v[j] + (v[j + 1] - v[j]) * u;
    }
    return out;
  }

  function smooth(v, k = 3) {
    if (v.length < k) return v.slice();
    const p = k >> 1, out = [];
    for (let i = 0; i < v.length; i++) {
      let s = 0;
      for (let d = -p; d <= p; d++) s += v[Math.min(Math.max(i + d, 0), v.length - 1)];
      out.push(s / k);
    }
    return out;
  }

  const diff = a => a.slice(1).map((v, i) => v - a[i]);
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  const std = a => { const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) ** 2))); };

  function peaksOf(v, floor = 0.15, dip = 0.8) {
    const vmax = Math.max(...v), kept = [];
    for (let i = 1; i < v.length - 1; i++) {
      if (!(v[i] >= v[i - 1] && v[i] > v[i + 1] && v[i] > floor * vmax)) continue;
      if (kept.length) {
        const k = kept[kept.length - 1];
        if (Math.min(...v.slice(k, i + 1)) > dip * Math.min(v[k], v[i])) {
          if (v[i] > v[k]) kept[kept.length - 1] = i;
          continue;
        }
      }
      kept.push(i);
    }
    return kept;
  }

  function features(pts) {
    let t = pts.map(p => p[0]), x = pts.map(p => p[1]), y = pts.map(p => p[2]);
    const i0 = onset(t, x, y);
    t = t.slice(i0); x = x.slice(i0); y = y.slice(i0);
    if (t.length < 6 || t[t.length - 1] - t[0] < 60) return null;
    if (Math.hypot(x[x.length - 1] - x[0], y[y.length - 1] - y[0]) < 80) return null;

    const g = [];
    for (let v = t[0]; v <= t[t.length - 1] + 1e-9; v += STEP) g.push(v);
    const gx = smooth(interp(g, t, x)), gy = smooth(interp(g, t, y));
    const vx = diff(gx).map(v => v / STEP), vy = diff(gy).map(v => v / STEP);
    const v = smooth(vx.map((a, i) => Math.hypot(a, vy[i])), 5);
    const T = g[g.length - 1] - g[0];
    const seg = diff(gx).map((a, i) => Math.hypot(a, gy[i + 1] - gy[i]));
    const path = seg.reduce((s, a) => s + a, 0);
    const D = Math.hypot(gx[gx.length - 1] - gx[0], gy[gy.length - 1] - gy[0]);

    let im = 0;
    v.forEach((a, i) => { if (a > v[im]) im = i; });

    const ang = [];
    for (let i = 0; i < seg.length; i++) if (seg[i] > 0.5) ang.push(Math.atan2(gy[i + 1] - gy[i], gx[i + 1] - gx[i]));
    let wobble = 0;
    if (ang.length > 3) wobble = std(diff(ang).map(a => Math.atan2(Math.sin(a), Math.cos(a)))) * 180 / Math.PI;

    const ax = diff(vx).map(a => a / STEP), ay = diff(vy).map(a => a / STEP);
    const jx = diff(ax).map(a => a / STEP), jy = diff(ay).map(a => a / STEP);
    const J = jx.reduce((s, a, i) => s + a * a + jy[i] * jy[i], 0) * STEP * T ** 5 / D ** 2;

    const dt = diff(t).filter(a => a > 0);
    return {
      eff: path > 0 ? Math.min(D / path, 1) : 1,
      peak: (im + 0.5) / v.length,
      subs: peaksOf(v).length, peaks: peaksOf(v), gx, gy, t0: t[0],
      wobble,
      jerk: Math.log10(Math.max(J, 1)),
      dtcv: dt.length > 2 ? std(dt) / mean(dt) : 0,
      dur: T, dist: D, speed: v,
    };
  }

  function score(f, m = root.MODEL) {
    const parts = m.feats.map((k, i) => m.w[i] * (f[k] - m.mu[i]) / m.sd[i]);
    const s = parts.reduce((a, b) => a + b, m.b);
    return { s, p: Math.min(1, Math.max(0, (s + 1) / 2)), parts };
  }

  // ---- bots ----
  function rand(seed) {
    let a = seed >>> 0;
    const r = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    r.gauss = (m = 0, s = 1) => { let u = 0; while (!u) u = r(); return m + s * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
    r.uni = (a, b) => a + (b - a) * r();
    return r;
  }

  const minjerk = u => 10 * u ** 3 - 15 * u ** 4 + 6 * u ** 5;

  function times(T, rng, pool) {
    const out = [];
    let t = 0;
    if (!pool || !pool.length) {
      for (t = 8; t < T; t += 8) out.push(t);
    } else {
      let k = Math.floor(rng() * pool.length);
      for (;;) { t += pool[k++ % pool.length]; if (t >= T) break; out.push(t); }
    }
    out.push(T);
    return out;
  }

  function pathFn(p0, p1, kind, rng) {
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], D = Math.hypot(dx, dy) || 1;
    if (kind === "line" || kind === "minjerk" || kind === "decay") return s => [p0[0] + dx * s, p0[1] + dy * s];
    const bend = rng.gauss(0, 0.1) * D;
    const cx = (p0[0] + p1[0]) / 2 - dy / D * bend, cy = (p0[1] + p1[1]) / 2 + dx / D * bend;
    return s => {
      const a = (1 - s) ** 2, b = 2 * (1 - s) * s, c = s * s;
      return [a * p0[0] + b * cx + c * p1[0], a * p0[1] + b * cy + c * p1[1]];
    };
  }

  function botMove(p0, tg, kind, rng, noise, m = root.MODEL) {
    const [tx, ty, r] = tg;
    const aim = kind === "mimic" ? [tx + rng.gauss(0, r * 0.3), ty + rng.gauss(0, r * 0.3)] : [tx, ty];
    const D = Math.hypot(aim[0] - p0[0], aim[1] - p0[1]);
    let T = (m.fitts[0] + m.fitts[1] * Math.log2(D / (2 * r) + 1)) * Math.exp(rng.gauss(0, 0.15));
    if (kind === "line") T *= 0.5;
    else if (kind !== "mimic") T *= 0.8;
    T = Math.max(T, 60);

    let segs = [[p0, aim, T, kind]];
    if (kind === "mimic" && rng() < 0.6) {
      const over = rng.uni(0.9, 1.08);
      const mid = [p0[0] + (aim[0] - p0[0]) * over, p0[1] + (aim[1] - p0[1]) * over];
      const T1 = T * rng.uni(0.7, 0.8);
      segs = [[p0, mid, T1, "mimic"], [mid, aim, T - T1, "minjerk"]];
    }
    const pts = [];
    let t0 = 0;
    for (const [a, b, Ts, k] of segs) {
      const f = pathFn(a, b, k, rng);
      for (const t of times(Ts, rng, m.dt)) {
        const u = t / Ts;
        pts.push([t0 + t, ...f(k === "line" ? u : k === "decay" ? 1 - (1 - u) ** 3 : minjerk(u))]);
      }
      t0 += Ts;
    }
    if (kind === "mimic" && noise > 0) {
      let nx = 0, ny = 0, last = 0;
      for (const p of pts) {
        const k = Math.min((p[0] - last) / 10, 1);
        last = p[0];
        const amp = noise * (0.3 + Math.sin(Math.PI * Math.min(p[0] / T, 1)));
        nx = (1 - 0.15 * k) * nx + rng.gauss(0, amp * Math.sqrt(k));
        ny = (1 - 0.15 * k) * ny + rng.gauss(0, amp * Math.sqrt(k));
        const fade = Math.min(1, (T - p[0]) / 80 + 0.15);
        p[1] += nx * fade; p[2] += ny * fade;
      }
    }
    return pts;
  }

  root.Judge = { features, score, botMove, rand };
})(window);
