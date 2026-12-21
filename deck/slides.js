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
    const fwd = i > cur;
    next.querySelectorAll(".bx").forEach(b => b.classList.toggle("in", !fwd && !instant ? true : false));
    if (!instant && document.startViewTransition) document.startViewTransition(swap).finished.then(() => hooks[next.id]?.enter?.(!fwd));
    else { swap(); hooks[next.id]?.enter?.(!fwd); }
  }

  function next() {
    const h = hooks[slides[cur].id];
    if (h?.space && h.space()) return;
    const nb = slides[cur].querySelector(".bx:not(.in)");
    if (nb) { nb.classList.add("in"); return; }
    go(cur + 1);
  }
  // 마우스 오른쪽 클릭 = 다음
  addEventListener("contextmenu", e => { e.preventDefault(); next(); });

  addEventListener("keydown", e => {
    if (e.target.tagName === "INPUT") return;
    const h = hooks[slides[cur].id];
    if ([" ", "Enter", "ArrowRight", "ArrowUp", "PageDown"].includes(e.key)) {
      e.preventDefault();
      if (e.repeat) return;
      next();
    } else if (["ArrowLeft", "ArrowDown", "PageUp", "Backspace"].includes(e.key)) {
      e.preventDefault();
      if (h?.back && h.back()) return;
      const shown = slides[cur].querySelectorAll(".bx.in");
      if (shown.length) { shown[shown.length - 1].classList.remove("in"); return; }
      go(cur - 1);
    }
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
    try { localStorage.setItem("deck.human", JSON.stringify(D.human.map(h => [h.pts, h.target, h.group]))); localStorage.setItem("deck.round", round); } catch (e) {}
  }
  let round = 1;
  try {
    JSON.parse(localStorage.getItem("deck.human") || "[]").forEach(([p, t, g]) => Deck.addHuman(p, t, "kept", g || "live-1"));
    round = +(localStorage.getItem("deck.round") || 1);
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
      if (D.human.length >= 8) Deck.fitFitts();
    }
    arena = new Arena($("rec"), {
      total: 15,
      onTrial(pts, target) { Deck.addHuman(pts, target, "live", "live-" + round); save(); refresh(); return null; },
      onDone() { round++; save(); $("dataNote").textContent = "기록 완료. 다음: 봇 데이터 생성."; },
    });
    $("mkBots").onclick = () => {
      if (!D.human.length) { $("dataNote").textContent = "사람 기록이 먼저 필요해요."; return; }
      ensureBots();
      refresh();
      const recent = D.human.slice(-6), set = new Set(recent.map(h => h.target));
      arena.replay(D.bots.filter(b => set.has(b.target)));
      $("dataNote").textContent = `봇 3종(직선 스냅·부드러운 감쇠·흔들기 추가)이 같은 표적 ${D.human.length}개를 재현 · 이동 시간과 기록 간격은 사람 기록에 맞춤`;
    };
    $("again").onclick = () => { if (arena.hits) { round++; save(); } arena.reset(); $("dataNote").textContent = "가운데 시작 → 표적 15개."; };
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
      g.fillStyle = MUTED; g.font = "14px Pretendard"; g.fillText("손실 L (오차 제곱의 평균)", 0, 14);
    }
    function start() {
      if (!ensureBots()) { $("scatterNote").textContent = "사람 기록 없음 · 데이터 수집 슬라이드에서 먼저 기록"; return; }
      cancelAnimationFrame(anim);
      const sp = Deck.groupSplit(0.3, 3), { Htr, Hte, Btr, Bte } = sp;
      T.test = [Hte, Bte];
      T.split = sp;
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
        D.model = Deck.fixThreshold({ feats: MOVE, mu: st.mu, sd: st.sd, w: st.w, b: st.b }, Htr);
        bars($("wbars"), MOVE.concat("b"), st.w.concat(D.model.b), { b: "편향 b − a" });
        const c = Deck.confusion(D.model, Hte, Bte);
        c.fpr = c.fp / Math.max(c.fp + c.tn, 1);
        T.cm = c;
        T.done = true;
        $("cm").classList.remove("hidden");
        $("cm").innerHTML = `<div class="h"></div><div class="h">봇이라고 판정</div><div class="h">사람이라고 판정</div>
          <div class="h">실제 봇</div><div class="ok">${c.tp}</div><div class="bad">${c.fn}</div>
          <div class="h">실제 사람</div><div class="bad">${c.fp}</div><div class="ok">${c.tn}</div>
          <div class="sum">평가 데이터 · 정밀도 ${pct(c.precision)} · 재현율 ${pct(c.recall)} · 오탐률 ${pct(c.fpr)}</div>
          <div class="sub">임계값 a = ${D.model.a.toFixed(2)} (학습한 사람의 99% 통과) · ${T.split.by === "group" ? `${T.split.nGroups}판 중 ${T.split.nTest}판을 평가용으로 분리` : `표적 단위 분리 · 평가용 표적 ${T.split.nTest}개`}</div>`;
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
      const bot = kills.filter(k => k.sc.s >= 0).length, hold = kills.filter(k => k.sc.s >= -Deck.HOLD && k.sc.s < 0).length;
      $("banWhy").textContent = `사유: 비정상 조준 궤적 · 처치 ${kills.length}회 중 양성 ${bot}회${hold ? `, 경계선 ${hold}회` : ""} (기준: 4회 이상 양성)`;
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
    $("fpsLine").onclick = () => ensure().start("bot", "line", 0);
    $("fpsDecay").onclick = () => ensure().start("bot", "decay", 0);
    $("fpsMimic").onclick = () => ensure().start("bot", "mimic", 1);
    $("fps").querySelector(".ban").onclick = () => { fps.clear(); fps.state = "idle"; fps.hud(); };
    hooks["s-fps"] = { enter() { ensure().hud(); } };
  }


  // ---------- research: moving differences ----------
  {
    let raf = 0;
    function examplePair() {
      const H = humanExample();
      if (!H) return null;
      const rng = Judge.rand(9), m = { fitts: D.fitts, dt: D.pool.length ? D.pool : MODEL.dt };
      const mk = k => { const pts = Judge.botMove([H.pts[0][1], H.pts[0][2]], [H.target.x, H.target.y, H.target.r], k, rng, 0, m); return { pts, target: H.target, f: Judge.features(pts) }; };
      return { H, B: mk("decay"), S: mk("line") };
    }
    function both(c, A, B, fn) { const [g, w, h] = ctx2d(c); fn(g, w, h, A, B); }
    function pathIn(g, w, h, e, box, col, upto = Infinity, lw = 2.4) {
      const xs = e.pts.map(p => p[1]), ys = e.pts.map(p => p[2]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const [bx, by, bw, bh] = box, k = Math.min((bw - 24) / (x1 - x0 || 1), (bh - 24) / (y1 - y0 || 1));
      const X = x => bx + 12 + (x - x0) * k + ((bw - 24) - (x1 - x0) * k) / 2, Y = y => by + 12 + (y - y0) * k + ((bh - 24) - (y1 - y0) * k) / 2;
      g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
      let f = true;
      for (const p of e.pts) { if (p[0] - e.pts[0][0] > upto) break; f ? g.moveTo(X(p[1]), Y(p[2])) : g.lineTo(X(p[1]), Y(p[2])); f = false; }
      g.stroke();
      return [X, Y];
    }
    function speedIn(g, e, box, col) {
      const v = e.f.speed, top = Math.max(...v) || 1, [bx, by, bw, bh] = box;
      g.strokeStyle = col; g.lineWidth = 2.6; g.beginPath();
      v.forEach((a, i) => { const x = bx + 10 + i / (v.length - 1) * (bw - 20), y = by + bh - 10 - a / top * (bh - 24); i ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.stroke();
    }
    const lab = (g, t, x, y, col) => { g.fillStyle = col; g.font = "700 14px Pretendard"; g.fillText(t, x, y); };
    // 한 번 누를 때마다 하나씩: 지금 재생 중인 그림만 크게 보이고 나머지는 흐리게
    let k = 0, draws = [];
    const focus = () => document.querySelectorAll("#s-moving .mv figure").forEach((f, i) => { f.classList.toggle("focus", i === k); f.classList.toggle("dim", i !== k); f.classList.toggle("done", i < k); });
    hooks["s-moving"] = {
      enter(back) {
        const P = examplePair();
        if (!P) return;
        $("mvNote").innerHTML = `<span class="hb">사람 · ${P.H.label}</span> <span class="rb">같은 표적을 맞힌 봇</span>`;
        draws = [
          // 1. 떨림: 경로 일부 확대
          el => both($("mv1"), P.H, P.B, (g, w, h, A, B) => {
            pathIn(g, w, h, A, [0, 0, w, h / 2], BLUE, el, 2.6); pathIn(g, w, h, B, [0, h / 2, w, h / 2], RED, el, 2.6);
            lab(g, `사람 · 떨림 ${A.f.wobble.toFixed(1)}°`, 10, 20, BLUE); lab(g, `봇 · 떨림 ${B.f.wobble.toFixed(1)}°`, 10, h / 2 + 20, RED);
          }),
          // 2. 보정 횟수: 속도 봉우리
          el => both($("mv2"), P.H, P.B, (g, w, h, A, B) => {
            speedIn(g, A, [0, 10, w, h / 2 - 10], BLUE); speedIn(g, B, [0, h / 2 + 10, w, h / 2 - 10], RED);
            lab(g, `사람 · 봉우리 ${A.f.subs}개`, 10, 20, BLUE); lab(g, `봇 · 봉우리 ${B.f.subs}개`, 10, h / 2 + 20, RED);
          }),
          // 3. 속도 변화: 사람 vs 직선 스냅(등속)
          el => both($("mv3"), P.H, P.S, (g, w, h, A, B) => {
            speedIn(g, A, [0, 10, w, h / 2 - 10], BLUE); speedIn(g, B, [0, h / 2 + 10, w, h / 2 - 10], RED);
            lab(g, "사람 · 가속 후 감속", 10, 20, BLUE); lab(g, "직선 스냅 봇 · 등속", 10, h / 2 + 20, RED);
          }),
          // 4. 경로 효율
          el => both($("mv4"), P.H, P.S, (g, w, h, A, B) => {
            pathIn(g, w, h, A, [0, 0, w, h], BLUE, Infinity, 2.6);
            pathIn(g, w, h, B, [0, 0, w, h], RED, el, 2.6);
            lab(g, `사람 ${A.f.eff.toFixed(3)}`, 10, 20, BLUE); lab(g, `봇 ${B.f.eff.toFixed(3)}`, 10, 40, RED);
          }),
        ];
        k = back ? 3 : 0;
        draws.forEach((d, i) => { if (i < k) d(Infinity); });
        focus();
        let t0 = performance.now(), kk = k;
        cancelAnimationFrame(raf);
        const loop = now => {
          if (kk !== k) { kk = k; t0 = now; }
          draws[k](((now - t0) * 0.7) % 3600);
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      },
      space() { if (draws.length && k < 3) { draws[k](Infinity); k++; focus(); return true; } return false; },
      back() { if (k > 0) { k--; focus(); return true; } return false; },
      leave() { cancelAnimationFrame(raf); },
    };
  }

  // ---------- bots table: animated paths ----------
  {
    let raf = 0;
    let k = 0, list = [];
    const focus = () => document.querySelectorAll("#s-bots .bots2 figure").forEach((f, i) => { f.classList.toggle("focus", i === k); f.classList.toggle("dim", i !== k); });
    const drawOne = (i, el) => { const e = list[i]; if (e) drawPath($("ba" + i), e.pts, e.target, i === 3 ? BLUE : RED, el, 22); };
    hooks["s-bots"] = {
      enter(back) {
        const H = humanExample();
        const tg = H ? H.target : { x: 760, y: 180, r: 26 }, start = H ? [H.pts[0][1], H.pts[0][2]] : [220, 430];
        const m = { fitts: D.fitts, dt: D.pool.length ? D.pool : MODEL.dt };
        const rng = Judge.rand(12);
        list = ["line", "decay", "mimic"].map(k => { const pts = Judge.botMove(start, [tg.x, tg.y, tg.r], k, rng, k === "mimic" ? 2 : 0, m); return { pts, target: tg }; });
        list.push(H ? { pts: H.pts, target: H.target } : null);
        $("ba3c").textContent = H ? `사람 (${H.label})` : "사람 (기록 없음)";
        k = back ? 3 : 0;
        for (let i = 0; i < k; i++) drawOne(i, 1e9);
        focus();
        let t0 = performance.now(), kk = k;
        cancelAnimationFrame(raf);
        const loop = now => {
          if (kk !== k) { kk = k; t0 = now; }
          drawOne(k, ((now - t0) * 0.7) % 3000);
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      },
      space() { if (k < 3) { drawOne(k, 1e9); k++; focus(); return true; } return false; },
      back() { if (k > 0) { k--; focus(); return true; } return false; },
      leave() { cancelAnimationFrame(raf); },
    };
  }

  // ---------- code walkthroughs ----------
  {
    const KW = /\b(function|const|let|for|if|return|of|new)\b/g;
    function hl(line) {
      const esc = t => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const ci = line.indexOf("//");
      const code = ci >= 0 ? line.slice(0, ci) : line, cm = ci >= 0 ? line.slice(ci) : "";
      let h = esc(code)
        .replace(/"([^"]*)"/g, '<span class="tk-s">"$1"</span>')
        .replace(/\b(\d+(\.\d+)?)\b/g, '<span class="tk-n">$1</span>')
        .replace(KW, '<span class="tk-k">$1</span>')
        .replace(/\b([a-zA-Z_]\w*)(?=\()/g, '<span class="tk-f">$1</span>');
      return h + (cm ? `<span class="tk-c">${esc(cm)}</span>` : "");
    }
    document.querySelectorAll(".codewrap").forEach(wrap => {
      const pre = wrap.querySelector("pre"), src = wrap.querySelector(".src").textContent.replace(/^\n/, "");
      pre.innerHTML = src.split("\n").map(l => `<span class="ln">${hl(l) || " "}</span>`).join("");
      const steps = JSON.parse(pre.dataset.steps), lines = [...pre.querySelectorAll(".ln")];
      const slide = wrap.closest(".slide");
      let k = -1;
      const show = () => {
        pre.classList.toggle("stepping", k >= 0);
        lines.forEach((l, i) => l.classList.toggle("on", k >= 0 && i + 1 >= steps[k][0] && i + 1 <= steps[k][1]));
        wrap.querySelector(".cn").textContent = k >= 0 ? `${k + 1} / ${steps.length}` : `${steps.length}단계 · → 로 진행`;
        wrap.querySelector(".ct").textContent = k >= 0 ? steps[k][2] : "";
      };
      hooks[slide.id] = {
        enter() { k = -1; show(); },
        space() { if (k < steps.length - 1) { k++; show(); return true; } return false; },
        back() { if (k >= 0) { k--; show(); return true; } return false; },
      };
    });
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
      axes(g, w, h, P, "s", "L");
      const X = v => P + (v + 3) / 6 * (w - P - 10), Y = v => h - P - v / 16 * (h - P - 10);
      [[1, RED, "정답 봇 (y = 1)"], [-1, BLUE, "정답 사람 (y = −1)"]].forEach(([y, col, name], k) => {
        g.strokeStyle = col; g.lineWidth = 3; g.beginPath();
        for (let i = 0; i <= 60; i++) { const v = -3 + i / 10; const L = (y - v) ** 2; i ? g.lineTo(X(v), Y(L)) : g.moveTo(X(v), Y(L)); }
        g.stroke();
        g.fillStyle = col; g.font = "700 14px Pretendard"; g.fillText(name, k ? X(1.1) : X(-2.9), Y(14));
      });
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
      if (!T.cm) return;
      const count = (el, v) => { const t0 = performance.now(); const f = now => { const u = Math.min(1, (now - t0) / 1200), e = 1 - (1 - u) ** 3; el.textContent = Math.round(v * 100 * e) + "%"; if (u < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); };
      count($("kP"), T.cm.precision); count($("kR"), T.cm.recall); count($("kF"), T.cm.fpr);
      $("endNums").textContent = `평가 데이터 기준 · 사람 ${D.human.length}개, 봇 ${D.bots.length}개 움직임`;
    },
  };

  window.DeckHooks = hooks;
  window.DeckCtx = { ctx2d, drawPath, humanExample };
  // ---------- start ----------
  const start = slides.findIndex(s => "#" + s.id === location.hash);
  slides.forEach(s => s.classList.remove("on"));
  cur = Math.max(0, start);
  slides[cur].classList.add("on");
  $("prog").firstElementChild.style.width = (cur / (slides.length - 1) * 100) + "%";
  $("pageNo").textContent = `${cur + 1} / ${slides.length}`;
  addEventListener("DOMContentLoaded", () => hooks[slides[cur].id]?.enter?.());
})();
