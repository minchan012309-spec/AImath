// 발표 전체가 공유하는 데이터와 모델. 슬라이드에서 기록 → 봇 생성 → 학습 → 판독이 이 객체 하나로 이어진다.
(function (root) {
  const MOVE = ["eff", "peak", "subs", "wobble", "jerk"];
  const NAMES = { eff: "경로 효율", peak: "최고속도 시점", subs: "보정 횟수", wobble: "방향 떨림", jerk: "속도 변화", dtcv: "샘플 간격 불규칙도" };
  const KINDS = ["line", "decay", "mimic"];
  const KIND_NAMES = { line: "직선 스냅 봇", decay: "부드러운 감쇠 봇", mimic: "흔들기 추가 봇" };
  const HOLD = 0.4;   // s가 [-0.4, 0) 이면 경계 → 보류

  const D = {
    human: [],      // { pts, target, f, src }
    bots: [],
    model: null,    // { feats, mu, sd, w, b, loss }
    fitts: (root.MODEL && root.MODEL.fitts) || [200, 120],
    pool: [],
    listeners: [],
  };
  const emit = () => D.listeners.forEach(fn => fn());

  function addHuman(pts, target, src = "live", group = "live") {
    const f = Judge.features(pts);
    if (!f) return null;
    const tr = { pts, target, f, src, group };
    D.human.push(tr);
    const dt = [];
    for (let i = 1; i < pts.length; i++) { const d = pts[i][0] - pts[i - 1][0]; if (d > 0) dt.push(d); }
    if (dt.length > 10) D.pool.push(...dt);
    if (D.pool.length > 20000) D.pool.splice(0, D.pool.length - 20000);
    emit();
    return tr;
  }

  // rows in the recorder's CSV layout -> trials
  function addRows(rows, src) {
    const by = new Map();
    for (const r of rows) {
      if (r[2] !== "human") continue;
      const k = r[0] + "|" + r[3];
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(r);
    }
    let n = 0;
    for (const rs of by.values()) {
      rs.sort((a, b) => a[4] - b[4]);
      let last = -1;
      rs.forEach((r, i) => { if (r[7] === "click") last = i; });
      if (last < 0) continue;
      const pts = rs.slice(0, last + 1).map(r => [+r[4], +r[5], +r[6]]);
      if (addHuman(pts, { x: +rs[0][8], y: +rs[0][9], r: +rs[0][10] }, src, rs[0][0])) n++;
    }
    return n;
  }

  function parseCSV(text) {
    const lines = text.replace(/^\ufeff/, "").trim().split(/\r?\n/);
    return lines.slice(1).map(l => l.split(","));
  }

  function fitFitts() {
    const xs = [], ys = [];
    D.human.forEach(h => { xs.push(Math.log2(h.f.dist / (2 * h.target.r) + 1)); ys.push(h.f.dur); });
    if (xs.length < 8) return D.fitts;
    const mx = mean(xs), my = mean(ys);
    let sxy = 0, sxx = 0;
    xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; });
    const b = Math.max(40, sxy / (sxx || 1)), a = Math.max(60, my - b * mx);
    D.fitts = [a, b];
    return D.fitts;
  }

  const mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);

  // bots replay exactly the targets people hit, starting from where the person started
  function makeBots({ kinds = KINDS, noise = 1, timing = "human", seed = 7, from = D.human } = {}) {
    const rng = Judge.rand(seed);
    const m = { fitts: D.fitts, dt: timing === "human" ? D.pool : null };
    const out = [];
    for (const h of from) {
      const start = [h.pts[0][1], h.pts[0][2]];
      for (const k of kinds) {
        const pts = Judge.botMove(start, [h.target.x, h.target.y, h.target.r], k, rng, noise, m);
        const f = Judge.features(pts);
        if (f) out.push({ pts, target: h.target, f, kind: k, group: h.group });
      }
    }
    return out;
  }

  function matrix(rows, feats) {
    return rows.map(r => feats.map(k => r.f[k]));
  }

  // perceptron: s = w·z + b. 정답은 봇 +1, 사람 -1. 손실은 오차 제곱의 평균, 가중치마다 a ← a - kL'(a).
  // 슬라이드가 몇 번마다 그릴 수 있게 generator로 만든다.
  function* train(human, bots, { feats = MOVE, epochs = 300, lr = 0.1 } = {}) {
    const X = matrix(human, feats).concat(matrix(bots, feats));
    const y = human.map(() => 0).concat(bots.map(() => 1));
    const wt = y.map(v => v ? 0.5 / bots.length : 0.5 / human.length);
    const d = feats.length;
    const mu = feats.map((_, j) => mean(X.map(r => r[j])));
    const sd = feats.map((_, j) => Math.sqrt(mean(X.map(r => (r[j] - mu[j]) ** 2))) || 1);
    const Z = X.map(r => r.map((v, j) => (v - mu[j]) / sd[j]));
    const w = new Array(d).fill(0);
    let b = 0;
    const loss = [];
    for (let ep = 0; ep < epochs; ep++) {
      const gw = new Array(d).fill(0);
      let gb = 0, L = 0;
      for (let i = 0; i < Z.length; i++) {
        let s = b;
        for (let j = 0; j < d; j++) s += w[j] * Z[i][j];
        const err = s - (y[i] ? 1 : -1);
        L += wt[i] * err * err;
        const g = 2 * err * wt[i];
        for (let j = 0; j < d; j++) gw[j] += g * Z[i][j];
        gb += g;
      }
      for (let j = 0; j < d; j++) w[j] -= lr * gw[j];
      b -= lr * gb;
      loss.push(L);
      yield { ep, w: w.slice(), b, loss, mu, sd, feats };
    }
  }

  function trainNow(human, bots, opt) {
    let last;
    for (const st of train(human, bots, opt)) last = st;
    return { feats: last.feats, mu: last.mu, sd: last.sd, w: last.w, b: last.b, loss: last.loss };
  }

  function score(f, m = D.model || root.MODEL) {
    return Judge.score(f, m);
  }

  function confusion(model, human, bots) {
    let tp = 0, fp = 0, fn = 0, tn = 0;
    human.forEach(h => score(h.f, model).s >= 0 ? fp++ : tn++);
    bots.forEach(h => score(h.f, model).s >= 0 ? tp++ : fn++);
    return { tp, fp, fn, tn, precision: tp / Math.max(tp + fp, 1), recall: tp / Math.max(tp + fn, 1), accuracy: (tp + tn) / Math.max(tp + fp + fn + tn, 1) };
  }

  // 같은 판(사람)에서 나온 기록과 그 표적으로 만든 봇은 학습/평가 한쪽에만 들어간다
  function groupSplit(frac = 0.3, seed = 3) {
    const groups = [...new Set(D.human.map(h => h.group))];
    let test;
    if (groups.length >= 2) {
      const r = Judge.rand(seed), g = groups.slice().sort(() => r() - 0.5);
      test = new Set(g.slice(0, Math.max(1, Math.round(g.length * frac))));
      return {
        Htr: D.human.filter(h => !test.has(h.group)), Hte: D.human.filter(h => test.has(h.group)),
        Btr: D.bots.filter(b => !test.has(b.group)), Bte: D.bots.filter(b => test.has(b.group)),
        by: "group", nGroups: groups.length, nTest: test.size,
      };
    }
    // 판이 하나뿐이면 표적 단위로 나눈다: 같은 표적의 사람·봇 기록은 같은 쪽
    const idx = D.human.map((_, i) => i), r = Judge.rand(seed);
    idx.sort(() => r() - 0.5);
    const k = Math.max(1, Math.round(idx.length * frac)), te = new Set(idx.slice(0, k).map(i => D.human[i].target));
    return {
      Htr: D.human.filter(h => !te.has(h.target)), Hte: D.human.filter(h => te.has(h.target)),
      Btr: D.bots.filter(b => !te.has(b.target)), Bte: D.bots.filter(b => te.has(b.target)),
      by: "target", nGroups: 1, nTest: k,
    };
  }

  // 임계값: 학습한 사람 기록의 99%가 통과하는 점수. b에서 빼 두면 판정은 계속 s ≥ 0
  function fixThreshold(model, human) {
    const sc = human.map(h => Judge.score(h.f, model).s).sort((x, y) => x - y);
    const a = Math.max(0, sc[Math.min(sc.length - 1, Math.ceil(sc.length * 0.99) - 1)] + 1e-6);
    return { ...model, b: model.b - a, a };
  }

  // 처치 여러 번을 묶어서 판정
  function verdict(kills, need = 6) {
    const pos = kills.filter(k => k.sc.s >= 0).length;
    const hold = kills.filter(k => k.sc.s >= -HOLD && k.sc.s < 0).length;
    if (pos >= 4) return "ban";
    if (kills.length >= need) return pos + hold >= 3 ? "hold" : "pass";
    return null;
  }

  function split(arr, frac, seed) {
    const r = Judge.rand(seed), a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    const k = Math.round(a.length * frac);
    return [a.slice(k), a.slice(0, k)];
  }

  function loadSaved() {
    try {
      const list = JSON.parse(localStorage.getItem("aim.sessions") || "[]");
      return list.reduce((n, s) => n + addRows(s.rows, "saved"), 0);
    } catch (e) { return 0; }
  }

  root.Deck = { D, MOVE, NAMES, KINDS, KIND_NAMES, HOLD, groupSplit, fixThreshold, verdict, addHuman, addRows, parseCSV, fitFitts, makeBots, train, trainNow, score, confusion, split, loadSaved, mean,
    on(fn) { D.listeners.push(fn); } };
})(window);
