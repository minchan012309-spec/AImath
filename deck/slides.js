(() => {
  const { D, MOVE, NAMES } = Deck;
  const $ = id => document.getElementById(id);
  const BLUE = "#1e6bff", RED = "#ff3b4e", INK = "#15171a", YEL = "#ffd23f", MUTED = "#6b7079";
  const slides = [...document.querySelectorAll(".slide")];
  let cur = 0;
  const hooks = {};
  const sgn = (v, d = 2) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(d);
  const pct = v => Math.round(v * 100) + "%";

  // ---------- engine ----------
  function fit() {
    const k = Math.min(innerWidth / 1600, innerHeight / 900);
    document.documentElement.style.setProperty("--k", k);
  }
  addEventListener("resize", fit);
  fit();

  function go(i, instant) {
    i = Math.max(0, Math.min(slides.length - 1, i));
    if (i === cur && slides[i].classList.contains("on")) return;
    const prev = slides[cur], next = slides[i];
    const swap = () => {
      prev.classList.remove("on");
      next.classList.add("on");
      cur = i;
      $("prog").firstElementChild.style.width = (i / (slides.length - 1) * 100) + "%";
      $("pageNo").textContent = `${i + 1} / ${slides.length}`;
      try { history.replaceState(null, "", "#" + next.id); } catch (e) {}
    };
    hooks[prev.id]?.leave?.();
    if (!instant && document.startViewTransition) document.startViewTransition(swap).finished.then(() => hooks[next.id]?.enter?.());
    else { swap(); hooks[next.id]?.enter?.(); }
  }

  addEventListener("keydown", e => {
    if (e.target.tagName === "INPUT") return;
    const h = hooks[slides[cur].id];
    if (e.key === " " || e.key === "ArrowRight" || e.key === "PageDown") {
      e.preventDefault();
      if (e.key !== "ArrowRight" && h?.space && h.space()) return;
      go(cur + 1);
    } else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); go(cur - 1); }
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(slides.length - 1);
    else if (e.key === "f" || e.key === "F") {
      if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
    }
  });
  document.addEventListener("click", e => { if (e.target.closest("button")) e.target.closest("button").blur(); });

  // ---------- drawing helpers ----------
  function ctx2d(c) {
    const d = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
    const g = c.getContext("2d");
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, w, h);
    g.lineCap = g.lineJoin = "round";
    return [g, w, h];
  }

  function drawPath(c, pts, target, color, upto = Infinity, pad = 30) {
    const [g, w, h] = ctx2d(c);
    const xs = pts.map(p => p[1]).concat(target.x - target.r, target.x + target.r), ys = pts.map(p => p[2]).concat(target.y - target.r, target.y + target.r);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const k = Math.min((w - 2 * pad) / (x1 - x0 || 1), (h - 2 * pad) / (y1 - y0 || 1));
    const X = x => pad + (x - x0) * k + (w - 2 * pad - (x1 - x0) * k) / 2, Y = y => pad + (y - y0) * k + (h - 2 * pad - (y1 - y0) * k) / 2;
    [[1, "#ffccd2"], [0.64, "#fff"], [0.3, "#ffccd2"]].forEach(([f, col]) => { g.fillStyle = col; g.beginPath(); g.arc(X(target.x), Y(target.y), target.r * k * f, 0, 7); g.fill(); });
    g.strokeStyle = color; g.lineWidth = 2.6;
    g.beginPath();
    let last = null;
    for (const p of pts) {
      if (p[0] - pts[0][0] > upto) break;
      last ? g.lineTo(X(p[1]), Y(p[2])) : g.moveTo(X(p[1]), Y(p[2]));
      last = p;
    }
    g.stroke();
    g.fillStyle = color; g.globalAlpha = 0.45;
    for (const p of pts) { if (p[0] - pts[0][0] > upto) break; g.beginPath(); g.arc(X(p[1]), Y(p[2]), 2.2, 0, 7); g.fill(); }
    g.globalAlpha = 1; g.fillStyle = INK;
    g.beginPath(); g.arc(X(pts[0][1]), Y(pts[0][2]), 6, 0, 7); g.fill();
    if (last) { g.fillStyle = color; g.beginPath(); g.arc(X(last[1]), Y(last[2]), 6, 0, 7); g.fill(); }
  }

  function drawSpeed(c, v, color, frac = 1) {
    const [g, w, h] = ctx2d(c);
    const top = Math.max(...v) || 1, n = Math.max(1, Math.floor(v.length * frac));
    const X = i => 6 + i / Math.max(v.length - 1, 1) * (w - 12), Y = a => h - 8 - a / top * (h - 20);
    g.strokeStyle = "#d4d8de"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(6, h - 8); g.lineTo(w - 6, h - 8); g.stroke();
    g.fillStyle = color + "22"; g.beginPath(); g.moveTo(X(0), Y(0));
    for (let i = 0; i < n; i++) g.lineTo(X(i), Y(v[i]));
    g.lineTo(X(n - 1), Y(0)); g.fill();
    g.strokeStyle = color; g.lineWidth = 2.6; g.beginPath();
    for (let i = 0; i < n; i++) i ? g.lineTo(X(i), Y(v[i])) : g.moveTo(X(i), Y(v[i]));
    g.stroke();
  }

  function bars(ul, feats, w, extra = {}) {
    const big = Math.max(1, ...w.map(Math.abs));
    ul.innerHTML = feats.map((k, i) => {
      const v = w[i], wd = Math.abs(v) / big * 50;
      const col = k === "dtcv" ? YEL : v >= 0 ? RED : BLUE;
      const st = v >= 0 ? `left:50%;width:${wd}%;background:${col}` : `right:50%;width:${wd}%;background:${col}`;
      return `<li class="${k}"><span>${extra[k] || NAMES[k] || k}</span><span class="bar"><i style="${st}"></i></span><span>${sgn(v)}</span></li>`;
    }).join("");
  }

  // ---------- data persistence ----------
  function save() {
    try { localStorage.setItem("deck.human", JSON.stringify(D.human.map(h => [h.pts, h.target]))); } catch (e) {}
  }
  try {
    JSON.parse(localStorage.getItem("deck.human") || "[]").forEach(([p, t]) => Deck.addHuman(p, t, "kept"));
  } catch (e) {}

  function humanExample() {
    if (D.human.length) return { ...D.human[D.human.length - 1], label: "방금 기록" };
    const ex = (window.MODEL?.examples || []).find(e => !e.who.startsWith("봇"));
    if (!ex) return null;
    const f = Judge.features(ex.pts);
    return f && { pts: ex.pts, target: ex.target, f, label: MODEL.provisional ? "합성 예시" : "예시 기록" };
  }

  function ensureBots() {
    if (!D.human.length) return false;
    if (!D.bots.length || D.botsFor !== D.human.length) {
      Deck.fitFitts();
      D.bots = Deck.makeBots();
      D.botsFor = D.human.length;
    }
    return true;
  }

  // ---------- 1. title ----------
  {
    const c = document.querySelector(".bgtrail");
    const rng = Judge.rand(5);
    let trails = [];
    const m = () => ({ fitts: [260, 150], dt: window.MODEL?.dt });
    function add() {
      const p0 = [rng.uni(80, 920), rng.uni(60, 540)], t = Arena.newTarget({ x: p0[0], y: p0[1] });
      const human = trails.length % 2 === 0;
      const pts = Judge.botMove(p0, [t.x, t.y, t.r], human ? "mimic" : "minjerk", rng, human ? 3 : 0, m());
      trails.push({ pts, human, at: performance.now(), t });
    }
    (function loop(now) {
      if (slides[0].classList.contains("on")) {
        if (!trails.length || now - trails[trails.length - 1].at > 650) add();
        trails = trails.filter(tr => now - tr.at < 5200);
        const [g, w, h] = ctx2d(c);
        const sx = w / 1000, sy = h / 600;
        for (const tr of trails) {
          const el = (now - tr.at) * 0.9, fade = Math.min(1, (5200 - (now - tr.at)) / 1500);
          g.globalAlpha = 0.22 * fade;
          g.strokeStyle = tr.human ? BLUE : RED;
          g.lineWidth = 3;
          g.beginPath();
          let first = true;
          for (const p of tr.pts) { if (p[0] > el) break; first ? g.moveTo(p[1] * sx, p[2] * sy) : g.lineTo(p[1] * sx, p[2] * sy); first = false; }
          g.stroke();
        }
        g.globalAlpha = 1;
      }
      requestAnimationFrame(loop);
    })(0);
  }

  // ---------- 3. hypothesis ----------
  {
    let raf = 0, H = null, B = null, t0 = 0;
    hooks["s-hypo"] = {
      enter() {
        H = humanExample();
        if (!H) { $("hypoSrc").textContent = "기록 없음"; return; }
        $("hypoSrc").textContent = H.label;
        const rng = Judge.rand(9);
        const pts = Judge.botMove([H.pts[0][1], H.pts[0][2]], [H.target.x, H.target.y, H.target.r], "minjerk", rng, 0, { fitts: D.fitts, dt: D.pool.length ? D.pool : MODEL.dt });
        B = { pts, target: H.target, f: Judge.features(pts) };
        t0 = performance.now();
        cancelAnimationFrame(raf);
        const loop = now => {
          const el = ((now - t0) * 0.8) % 4200;
          [[H, "hypoH", "hypoHs", BLUE], [B, "hypoB", "hypoBs", RED]].forEach(([e, a, s, col]) => {
            const T = e.pts[e.pts.length - 1][0] - e.pts[0][0];
            const u = Math.min(1, el / Math.max(T, 1) / 1.0);
            drawPath($(a), e.pts, e.target, col, el);
            drawSpeed($(s), e.f.speed, col, u);
          });
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      },
      leave() { cancelAnimationFrame(raf); },
    };
  }

  // ---------- 4. data ----------
  let arena;
  {
    function refresh() {
      $("nH").textContent = D.human.length;
      $("nB").textContent = D.bots.length;
      if (D.pool.length > 20) {
        const s = D.pool.slice().sort((a, b) => a - b);
        $("hz").textContent = Math.round(1000 / Math.max(s[s.length >> 1], 0.1)) + " Hz";
      }
      if (D.human.length >= 8) {
        const [a, b] = Deck.fitFitts();
        $("fitts").textContent = `MT = ${Math.round(a)} + ${Math.round(b)}·ID`;
      }
    }
    arena = new Arena($("rec"), {
      total: 15,
      onTrial(pts, target) { Deck.addHuman(pts, target, "live"); save(); refresh(); return null; },
      onDone() { $("dataNote").textContent = "기록 완료. 다음: 봇 데이터 생성."; },
    });
    $("mkBots").onclick = () => {
      if (!D.human.length) { $("dataNote").textContent = "사람 기록이 먼저 필요해요."; return; }
      ensureBots();
      refresh();
      const recent = D.human.slice(-6), set = new Set(recent.map(h => h.target));
      arena.replay(D.bots.filter(b => set.has(b.target)));
      $("dataNote").textContent = `봇 4종(직선 등속·최소 저크·곡선·사람 흉내)이 같은 표적 ${D.human.length}개를 재현. 이동 시간: 방금 구한 피츠 법칙 · 샘플 간격: 사람 기록.`;
    };
    $("again").onclick = () => { arena.reset(); $("dataNote").textContent = "가운데 시작 → 표적 15개."; };
    $("loadSaved").onclick = () => {
      const n = Deck.loadSaved();
      save(); refresh();
      $("dataNote").textContent = n ? `기록 탭 움직임 ${n}개 불러옴` : "저장된 기록 탭 세션 없음";
    };
    $("csvIn").onchange = async e => {
      let n = 0;
      for (const f of e.target.files) n += Deck.addRows(Deck.parseCSV(await f.text()), "csv");
      save(); refresh();
      $("dataNote").textContent = `CSV 움직임 ${n}개 불러옴`;
      e.target.value = "";
    };
    hooks["s-data"] = { enter: refresh };
    refresh();
  }

  // ---------- 5. features ----------
  {
    const SAY = {
      eff: "직선 거리 ÷ 실제 이동 거리 (1 = 직선)",
      peak: "최고속도가 나온 시점 (0 = 시작, 1 = 끝)",
      subs: "속도 봉우리 수 = 재조준 횟수",
      wobble: "10 ms 간격 진행 방향 변화의 표준편차",
      jerk: "가속도 변화의 크기 (로그)",
    };
    function hist(c, a, b, key) {
      const [g, w, h] = ctx2d(c);
      const all = a.concat(b).sort((x, y) => x - y);
      let lo = all[Math.floor(all.length * 0.02)], hi = all[Math.floor(all.length * 0.98)];
      if (key === "subs") { lo = 0.5; hi = Math.max(4.5, hi + 0.5); }
      if (hi <= lo) hi = lo + 1;
      const nb = key === "subs" ? Math.round(hi - lo) : 18;
      const cnt = arr => { const c2 = new Array(nb).fill(0); arr.forEach(v => { const i = Math.floor((v - lo) / (hi - lo) * nb); if (i >= 0 && i < nb) c2[i]++; }); return c2.map(x => x / (arr.length || 1)); };
      const ha = cnt(a), hb = cnt(b), top = Math.max(...ha, ...hb) || 1, bw = (w - 8) / nb;
      [[hb, RED], [ha, BLUE]].forEach(([hh, col]) => {
        g.fillStyle = col; g.globalAlpha = 0.55;
        hh.forEach((v, i) => { const y = v / top * (h - 24); g.fillRect(4 + i * bw + 1, h - 18 - y, bw - 2, y); });
      });
      g.globalAlpha = 1;
      g.fillStyle = MUTED; g.font = "12px Pretendard"; g.textBaseline = "top";
      g.fillText(lo.toFixed(key === "eff" ? 2 : 1), 4, h - 14);
      g.textAlign = "right"; g.fillText(hi.toFixed(key === "eff" ? 2 : 1), w - 4, h - 14); g.textAlign = "left";
    }
    hooks["s-feat"] = {
      enter() {
        const ok = ensureBots();
        $("feats").innerHTML = MOVE.map((k, i) => `<div class="feat"><span class="ix">x${"₁₂₃₄₅"[i]}</span><h3>${NAMES[k]}</h3><p>${SAY[k]}</p><canvas data-k="${k}"></canvas><div class="means"></div></div>`).join("");
        if (!ok) { $("feats").insertAdjacentHTML("beforeend", `<p class="note">사람 기록 없음</p>`); return; }
        document.querySelectorAll(".feat canvas").forEach(c => {
          const k = c.dataset.k;
          const a = D.human.map(h => h.f[k]), b = D.bots.map(h => h.f[k]);
          hist(c, a, b, k);
          const d = k === "eff" ? 3 : k === "subs" ? 1 : 2;
          c.nextElementSibling.innerHTML = `<span class="b">사람 ${Deck.mean(a).toFixed(d)}</span><span class="r">봇 ${Deck.mean(b).toFixed(d)}</span>`;
        });
      },
    };
  }

  // ---------- 6. training ----------
  const T = { test: null, done: false };
  {
    let anim = 0;
    function fisher(k, H, B) {
      const a = H.map(h => h.f[k]), b = B.map(h => h.f[k]);
      const ma = Deck.mean(a), mb = Deck.mean(b);
      const va = Deck.mean(a.map(v => (v - ma) ** 2)), vb = Deck.mean(b.map(v => (v - mb) ** 2));
      return (ma - mb) ** 2 / (va + vb + 1e-9);
    }
    function scatter(H, B, fx, fy, st2) {
      const c = $("scatter"), [g, w, h] = ctx2d(c);
      const all = H.concat(B);
      const q = (arr, p) => { const s = arr.slice().sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
      const xs = all.map(r => r.f[fx]), ys = all.map(r => r.f[fy]);
      const x0 = q(xs, 0.01), x1 = q(xs, 0.99), y0 = q(ys, 0.01), y1 = q(ys, 0.99);
      const P = 50, X = v => P + (v - x0) / (x1 - x0 || 1) * (w - 2 * P), Y = v => h - P - (v - y0) / (y1 - y0 || 1) * (h - 2 * P);
      g.fillStyle = MUTED; g.font = "600 15px Pretendard";
      g.fillText(NAMES[fx] + " →", w - P - 130, h - 16);
      g.save(); g.translate(18, P + 120); g.rotate(-Math.PI / 2); g.fillText(NAMES[fy] + " →", 0, 0); g.restore();
      [[B, RED, 0.35], [H, BLUE, 0.75]].forEach(([arr, col, a]) => {
        g.fillStyle = col; g.globalAlpha = a;
        arr.forEach(r => { g.beginPath(); g.arc(X(r.f[fx]), Y(r.f[fy]), 4.5, 0, 7); g.fill(); });
      });
      g.globalAlpha = 1;
      if (st2) {
        // boundary: w1*(x-mu1)/sd1 + w2*(y-mu2)/sd2 + b = 0
        const [w1, w2] = st2.w, [m1, m2] = st2.mu, [s1, s2] = st2.sd, b = st2.b;
        g.save(); g.beginPath(); g.rect(P, P, w - 2 * P, h - 2 * P); g.clip();
        g.strokeStyle = INK; g.lineWidth = 3.5; g.beginPath();
        if (Math.abs(w2) > 1e-6) {
          const yAt = x => m2 - s2 * (w1 * (x - m1) / s1 + b) / w2;
          g.moveTo(X(x0 - (x1 - x0)), Y(yAt(x0 - (x1 - x0)))); g.lineTo(X(x1 + (x1 - x0)), Y(yAt(x1 + (x1 - x0))));
        } else if (Math.abs(w1) > 1e-6) {
          const xv = m1 - s1 * b / w1; g.moveTo(X(xv), 0); g.lineTo(X(xv), h);
        }
        g.stroke(); g.restore();
      }
    }
    function lossPlot(loss, epochs) {
      const c = $("loss"), [g, w, h] = ctx2d(c);
      const top = loss[0] || 1;
      g.strokeStyle = "#d4d8de"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, h - 2); g.lineTo(w, h - 2); g.stroke();
      g.strokeStyle = INK; g.lineWidth = 3; g.beginPath();
      loss.forEach((L, i) => { const x = i / (epochs - 1) * w, y = h - 4 - L / top * (h - 24); i ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.stroke();
      g.fillStyle = MUTED; g.font = "14px Pretendard"; g.fillText("손실 L", 0, 14);
    }
    function start() {
      if (!ensureBots()) { $("scatterNote").textContent = "사람 기록 없음 · 데이터 수집 슬라이드에서 먼저 기록"; return; }
      cancelAnimationFrame(anim);
      const [Htr, Hte] = Deck.split(D.human, 0.3, 3), [Btr, Bte] = Deck.split(D.bots, 0.3, 4);
      T.test = [Hte, Bte];
      const rank = MOVE.slice().sort((a, b) => fisher(b, Htr, Btr) - fisher(a, Htr, Btr));
      const fx = rank[0], fy = rank[1];
      const EP = 300;
      const full = Deck.train(Htr, Btr, { epochs: EP }), two = Deck.train(Htr, Btr, { feats: [fx, fy], epochs: EP });
      $("cm").classList.add("hidden");
      $("trainBtn").disabled = true;
      $("scatterNote").textContent = `시각화용: 두 특징(${NAMES[fx]}, ${NAMES[fy]})만 쓴 퍼셉트론의 경계선 · 실제 판독기는 특징 5개 사용`;
      let st, st2;
      const stepFn = () => {
        for (let i = 0; i < 3; i++) {
          const a = full.next(), b = two.next();
          if (a.done) break;
          st = a.value; st2 = b.value;
        }
        scatter(Htr, Btr, fx, fy, st2);
        bars($("wbars"), MOVE.concat("b"), st.w.concat(st.b), { b: "편향 b" });
        lossPlot(st.loss, EP);
        $("epoch").textContent = `반복 ${st.ep + 1} / ${EP}`;
        if (st.ep + 1 < EP) { anim = requestAnimationFrame(stepFn); return; }
        D.model = { feats: MOVE, mu: st.mu, sd: st.sd, w: st.w, b: st.b };
        const c = Deck.confusion(D.model, Hte, Bte);
        T.cm = c;
        T.done = true;
        $("cm").classList.remove("hidden");
        $("cm").innerHTML = `<div class="h"></div><div class="h">봇이라고 판정</div><div class="h">사람이라고 판정</div>
          <div class="h">실제 봇</div><div class="ok">${c.tp}</div><div class="bad">${c.fn}</div>
          <div class="h">실제 사람</div><div class="bad">${c.fp}</div><div class="ok">${c.tn}</div>
          <div class="sum">시험 데이터(30%) · 정밀도 ${pct(c.precision)} · 재현율 ${pct(c.recall)}</div>`;
        $("trainBtn").disabled = false;
        $("trainBtn").textContent = "다시 학습";
      };
      anim = requestAnimationFrame(stepFn);
    }
    $("trainBtn").onclick = start;
    hooks["s-train"] = {
      enter() {
        if (!ensureBots()) { $("scatterNote").textContent = "사람 기록 없음 · 데이터 수집 슬라이드에서 먼저 기록"; return; }
        if (!T.done) { const [g] = ctx2d($("scatter")); bars($("wbars"), MOVE.concat("b"), [0, 0, 0, 0, 0, 0], { b: "편향 b" }); }
      },
      space() { if (!T.done && D.human.length && !$("trainBtn").disabled) { start(); return true; } return false; },
      leave() {},
    };
  }

  // ---------- 7. inference ----------
  {
    let inited = false, src = "human", entry = null;
    function model() { return D.model || window.MODEL; }
    function load() {
      if (!inited) { Theater.init($("stage")); inited = true; }
      let e;
      if (src === "human") e = humanExample();
      if (src === "bot" || !e) {
        const base = humanExample();
        const rng = Judge.rand(Date.now() & 0xffff);
        const start = base ? [base.pts[0][1], base.pts[0][2]] : [500, 300];
        const tg = base ? base.target : Arena.newTarget({ x: 500, y: 300 });
        const pts = Judge.botMove(start, [tg.x, tg.y, tg.r], "mimic", rng, 1, { fitts: D.fitts, dt: D.pool.length ? D.pool : MODEL.dt });
        e = { pts, target: tg, f: Judge.features(pts) };
      }
      if (!e || !e.f) return;
      e = { ...e, sc: Judge.score(e.f, model()) };
      entry = e;
      Theater.load(e, model());
      requestAnimationFrame(() => { Theater.resize(); Theater.seek(0); beat(); });
    }
    function beat() {
      const t = Theater.time, B = Theater.BEATS, n = B.filter(b => b <= t + 0.06).length;
      $("beat").textContent = t >= Theater.END - 0.01 ? "끝 · Space로 다음 슬라이드" : `${n} / ${B.length}`;
    }
    Theater.onTick = beat;
    Theater.onEnd = beat;
    document.querySelectorAll("#src button").forEach(b => b.onclick = () => {
      src = b.dataset.src;
      document.querySelectorAll("#src button").forEach(x => x.classList.toggle("on", x === b));
      load();
    });
    hooks["s-infer"] = {
      enter: load,
      space() { return Theater.step(); },
      leave() { Theater.pause(); },
    };
  }

  // ---------- 8. fps ----------
  {
    let fps = null;
    function onVerdict(v, kills) {
      if (v !== "ban") return;
      const p = Deck.mean(kills.map(k => k.sc.p)), bot = kills.filter(k => k.sc.p >= 0.5).length;
      $("banWhy").textContent = `사유: 비정상 조준 궤적 · 처치 ${kills.length}회 중 ${bot}회 봇 판정 · 평균 봇 확률 ${pct(p)}`;
      const last = kills[kills.length - 1];
      setTimeout(() => drawPath($("banPath"), last.pts, last.target, "#ff4655"), 400);
      const hm = k => D.human.length ? Deck.mean(D.human.map(h => h.f[k])) : null;
      $("banFeat").innerHTML = MOVE.map(k => {
        const d = k === "eff" ? 3 : k === "subs" ? 0 : 1, ref = hm(k);
        return `<li>${NAMES[k]}<b>${last.f[k].toFixed(d)}</b>${ref !== null ? `<small class="muted">사람 평균 ${ref.toFixed(d)}</small>` : ""}</li>`;
      }).join("");
    }
    function ensure() {
      if (!fps) fps = new FPS($("fps"), { score: f => Deck.score(f), onVerdict });
      fps.size();
      return fps;
    }
    $("fpsHuman").onclick = () => ensure().start("human");
    $("fpsMimic").onclick = () => ensure().start("bot", "mimic", 1);
    $("fpsJerk").onclick = () => ensure().start("bot", "minjerk", 0);
    $("fps").querySelector(".ban").onclick = () => { fps.clear(); fps.state = "idle"; fps.hud(); };
    hooks["s-fps"] = { enter() { ensure().hud(); } };
  }

  // ---------- 9. trap ----------
  hooks["s-trap"] = {
    enter() {
      if (!ensureBots()) return;
      const F = MOVE.concat("dtcv");
      const run = (bots, ulId, accId) => {
        const [Htr, Hte] = Deck.split(D.human, 0.3, 5), [Btr, Bte] = Deck.split(bots, 0.3, 6);
        const m = Deck.trainNow(Htr, Btr, { feats: F, epochs: 250 });
        bars($(ulId), F, m.w);
        const c = Deck.confusion(m, Hte, Bte);
        $(accId).textContent = `정확도 ${pct(c.accuracy)}`;
      };
      run(Deck.makeBots({ timing: "own", seed: 21 }), "wUnfair", "aUnfair");
      run(D.bots, "wFair", "aFair");
    },
  };

  // ---------- 10. arms race ----------
  {
    const NZ = [0, 0.5, 1, 2, 3, 4, 6, 8];
    let res = [];
    function chart(prog = 1) {
      const c = $("race"), [g, w, h] = ctx2d(c);
      const P = { l: 70, r: 30, t: 30, b: 60 };
      const X = v => P.l + v / 8 * (w - P.l - P.r), Y = v => h - P.b - v * (h - P.t - P.b);
      g.strokeStyle = "#e3e6ea"; g.lineWidth = 1.5; g.fillStyle = MUTED; g.font = "15px Pretendard";
      [0, 0.25, 0.5, 0.75, 1].forEach(v => { g.beginPath(); g.moveTo(P.l, Y(v)); g.lineTo(w - P.r, Y(v)); g.stroke(); g.fillText(pct(v), 14, Y(v) + 5); });
      NZ.forEach(v => g.fillText(v + "px", X(v) - 12, h - P.b + 26));
      g.fillText("손떨림 크기", w - P.r - 80, h - 8);
      const series = [["caught", RED, "기존 판독기가 잡은 비율", []], ["retrained", INK, "그 봇까지 넣고 다시 학습했을 때", []], ["flagged", BLUE, "억울하게 봇으로 찍힌 사람", [8, 6]]];
      series.forEach(([k, col, , dash], si) => {
        g.strokeStyle = col; g.lineWidth = 4; g.setLineDash(dash); g.beginPath();
        res.forEach((r, i) => { const x = X(r.noise), y = Y(r[k]); i ? g.lineTo(x, y) : g.moveTo(x, y); });
        g.stroke(); g.setLineDash([]);
        g.fillStyle = col;
        res.forEach(r => { g.beginPath(); g.arc(X(r.noise), Y(r[k]), 5.5, 0, 7); g.fill(); });
      });
    }
    function run() {
      if (!ensureBots()) return;
      const m = D.model || Deck.trainNow(D.human, D.bots);
      res = [];
      $("raceBtn").disabled = true;
      let i = 0;
      const next = () => {
        const nz = NZ[i];
        const mim = Deck.makeBots({ kinds: ["mimic"], noise: nz, seed: 100 + i });
        const caught = mim.filter(b => Judge.score(b.f, m).s >= 0).length / (mim.length || 1);
        const [Htr, Hte] = Deck.split(D.human, 0.3, 7), [Mtr, Mte] = Deck.split(mim, 0.3, 8);
        const others = D.bots.filter(b => b.kind !== "mimic");
        const m2 = Deck.trainNow(Htr, others.concat(Mtr), { epochs: 200 });
        const c2 = Deck.confusion(m2, Hte, Mte);
        res.push({ noise: nz, caught, retrained: c2.recall, flagged: c2.fp / Math.max(c2.fp + c2.tn, 1) });
        chart();
        $("raceOut").innerHTML = res.map(r => `<dt>손떨림 ${r.noise}px</dt><dd>${pct(r.caught)} → ${pct(r.retrained)}</dd>`).join("");
        i++;
        if (i < NZ.length) setTimeout(next, 120); else $("raceBtn").disabled = false;
      };
      next();
    }
    $("raceBtn").onclick = run;
    hooks["s-race"] = { enter() { chart(); }, space() { if (!res.length && D.human.length) { run(); return true; } return false; } };
  }


  // ---------- theory ----------
  document.querySelectorAll(".tex").forEach(el => {
    try { katex.render(el.textContent, el, { displayMode: el.classList.contains("d"), throwOnError: false }); } catch (e) {}
  });

  function axes(g, w, h, P, xl, yl) {
    g.strokeStyle = "#c9cdd3"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(P, 8); g.lineTo(P, h - P); g.lineTo(w - 8, h - P); g.stroke();
    g.fillStyle = MUTED; g.font = "14px Pretendard";
    g.fillText(xl, w - 8 - g.measureText(xl).width, h - P + 22);
    g.save(); g.translate(P - 12, 10 + g.measureText(yl).width); g.rotate(-Math.PI / 2); g.fillText(yl, 0, 0); g.restore();
  }

  hooks["s-model"] = {
    enter() {
      {
        const [g, w, h] = ctx2d($("thFitts")), P = 40;
        axes(g, w, h, P, "난이도 ID", "이동 시간");
        const pts = D.human.map(t => [Math.log2(t.f.dist / (2 * t.target.r) + 1), t.f.dur]);
        const [a, b] = D.human.length >= 8 ? Deck.fitFitts() : D.fitts;
        const xmax = 5, ymax = Math.max(a + b * xmax, ...pts.map(p => p[1])) * 1.1;
        const X = v => P + v / xmax * (w - P - 12), Y = v => h - P - v / ymax * (h - P - 12);
        g.fillStyle = BLUE; g.globalAlpha = 0.5;
        pts.forEach(([x, y]) => { g.beginPath(); g.arc(X(x), Y(y), 4, 0, 7); g.fill(); });
        g.globalAlpha = 1; g.strokeStyle = INK; g.lineWidth = 3;
        g.beginPath(); g.moveTo(X(0), Y(a)); g.lineTo(X(xmax), Y(a + b * xmax)); g.stroke();
        g.fillStyle = INK; g.font = "700 16px Pretendard";
        g.fillText(`MT = ${Math.round(a)} + ${Math.round(b)}·ID` + (pts.length ? `  (사람 ${pts.length}개)` : "  (기록 전 기본값)"), P + 12, 24);
      }
      {
        const [g, w, h] = ctx2d($("thJerk")), P = 40;
        axes(g, w, h, P, "u (시간 비율)", "");
        const X = u => P + u * (w - P - 12), Y = v => h - P - v * (h - P - 16);
        const curve = (f, col, lw) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); for (let i = 0; i <= 100; i++) { const u = i / 100; i ? g.lineTo(X(u), Y(f(u))) : g.moveTo(X(u), Y(f(u))); } g.stroke(); };
        curve(u => 10 * u ** 3 - 15 * u ** 4 + 6 * u ** 5, INK, 3);
        curve(u => (30 * u ** 2 - 60 * u ** 3 + 30 * u ** 4) / 1.875, RED, 3);
        g.font = "700 15px Pretendard";
        g.fillStyle = INK; g.fillText("위치 x(u)", X(0.72), Y(0.97));
        g.fillStyle = RED; g.fillText("속도 v(u) · 종 모양", X(0.03), Y(0.78));
      }
    },
  };

  hooks["s-perc"] = {
    enter() {
      const svg = $("thNeuron");
      let o = "";
      const ys = [30, 85, 140, 195, 250];
      MOVE.forEach((k, i) => {
        o += `<line x1="150" y1="${ys[i]}" x2="372" y2="140" stroke="${i % 2 ? BLUE : RED}" stroke-width="${2 + (i % 3)}" opacity=".7"/>`;
        o += `<text x="${150 + (372 - 150) * 0.38}" y="${ys[i] + (140 - ys[i]) * 0.38 - 6}" font-size="19" text-anchor="middle" font-style="italic" fill="${i % 2 ? BLUE : RED}" font-weight="700">w${"₁₂₃₄₅"[i]}</text>`;
        o += `<circle cx="128" cy="${ys[i]}" r="22" fill="#fff" stroke="${INK}" stroke-width="2"/><text x="128" y="${ys[i] + 7}" font-size="20" text-anchor="middle" font-style="italic">x${"₁₂₃₄₅"[i]}</text>`;
        o += `<text x="96" y="${ys[i] + 6}" font-size="18" text-anchor="end" fill="${MUTED}">${NAMES[k]}</text>`;
      });
      o += `<line x1="372" y1="40" x2="372" y2="110" stroke="${MUTED}" stroke-width="2"/><text x="372" y="30" font-size="18" text-anchor="middle" fill="${MUTED}">+ b</text>`;
      o += `<circle cx="390" cy="140" r="34" fill="${INK}"/><text x="390" y="150" font-size="30" text-anchor="middle" fill="#fff">Σ</text>`;
      o += `<line x1="424" y1="140" x2="470" y2="140" stroke="${INK}" stroke-width="2.5"/>`;
      o += `<rect x="470" y="104" width="76" height="72" rx="10" fill="#fff" stroke="${INK}" stroke-width="2"/><path d="M480 160 H508 V120 H536" fill="none" stroke="${INK}" stroke-width="3"/>`;
      o += `<line x1="546" y1="140" x2="600" y2="140" stroke="${INK}" stroke-width="2.5"/><path d="M598 133 L612 140 L598 147Z" fill="${INK}"/>`;
      o += `<text x="508" y="200" font-size="17" text-anchor="middle" fill="${MUTED}">계단 함수</text><text x="600" y="120" font-size="17" text-anchor="middle" font-weight="800">y</text>`;
      svg.innerHTML = o;

      const [g, w, h] = ctx2d($("thBound")), r = Judge.rand(4);
      for (let i = 0; i < 60; i++) {
        const blue = i % 2 === 0, cx = blue ? 0.32 : 0.68, cy = blue ? 0.66 : 0.32;
        g.fillStyle = blue ? BLUE : RED; g.globalAlpha = 0.6;
        g.beginPath(); g.arc((cx + r.gauss(0, 0.1)) * w, (cy + r.gauss(0, 0.1)) * h, 5, 0, 7); g.fill();
      }
      g.globalAlpha = 1; g.strokeStyle = INK; g.lineWidth = 3.5;
      g.beginPath(); g.moveTo(w * 0.12, h * 0.02); g.lineTo(w * 0.88, h * 0.98); g.stroke();
      g.font = "700 15px Pretendard"; g.fillStyle = BLUE; g.fillText("s < 0 · 사람", 14, h - 14);
      g.fillStyle = RED; g.fillText("s ≥ 0 · 봇", w - 100, 22);
      g.fillStyle = MUTED; g.font = "13px Pretendard"; g.fillText("개념도", w - 50, h - 10);
    },
  };

  hooks["s-learn"] = {
    enter() {
      const [g, w, h] = ctx2d($("thSig")), P = 34;
      axes(g, w, h, P, "s", "");
      const X = s => P + (s + 6) / 12 * (w - P - 10), Y = v => h - P - v / 3 * (h - P - 10);
      const curve = (f, col, dash) => { g.strokeStyle = col; g.lineWidth = 3; g.setLineDash(dash || []); g.beginPath(); for (let i = 0; i <= 120; i++) { const s = -6 + i / 10; const v = Math.min(f(s), 3); i ? g.lineTo(X(s), Y(v)) : g.moveTo(X(s), Y(v)); } g.stroke(); g.setLineDash([]); };
      const sig = s => 1 / (1 + Math.exp(-s));
      curve(sig, INK);
      curve(s => -Math.log(sig(s)), RED, [7, 5]);
      curve(s => -Math.log(1 - sig(s)), BLUE, [7, 5]);
      g.font = "700 14px Pretendard";
      g.fillStyle = INK; g.fillText("σ(s)", X(3.6), Y(1.18));
      g.fillStyle = RED; g.fillText("L (정답 봇)", X(-5.6), Y(2.6));
      g.fillStyle = BLUE; g.fillText("L (정답 사람)", X(2.2), Y(2.6));
      g.strokeStyle = "#e3e6ea"; g.lineWidth = 1; g.beginPath(); g.moveTo(X(0), 6); g.lineTo(X(0), h - P); g.stroke();
    },
  };

  hooks["s-metric"] = {
    enter() {
      $("metricLive").textContent = T.cm ? `오늘 결과 · TP ${T.cm.tp} FP ${T.cm.fp} FN ${T.cm.fn} TN ${T.cm.tn} → 정밀도 ${pct(T.cm.precision)}, 재현율 ${pct(T.cm.recall)}` : "";
    },
  };

  // ---------- 11. end ----------
  hooks["s-end"] = {
    enter() {
      if (T.cm) $("endNums").textContent = `사람 ${D.human.length}개 · 봇 ${D.bots.length}개 움직임으로 학습 · 평가 데이터(30%) 정밀도 ${pct(T.cm.precision)}, 재현율 ${pct(T.cm.recall)}`;
    },
  };

  // ---------- start ----------
  const start = slides.findIndex(s => "#" + s.id === location.hash);
  slides.forEach(s => s.classList.remove("on"));
  cur = Math.max(0, start);
  slides[cur].classList.add("on");
  $("prog").firstElementChild.style.width = (cur / (slides.length - 1) * 100) + "%";
  $("pageNo").textContent = `${cur + 1} / ${slides.length}`;
  hooks[slides[cur].id]?.enter?.();
})();
