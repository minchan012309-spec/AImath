(() => {
  const W = 1000, H = 600, TOTAL = 40, RADII = [18, 26, 34], MIN_DIST = 260;
  const COLS = ["session", "player", "kind", "trial", "t", "x", "y", "event", "tx", "ty", "tr"];
  const NAMES = { eff: "경로 효율", peak: "최고속도 시점", subs: "보정 횟수", wobble: "방향 떨림", jerk: "log 저크" };
  const INK = "#15171a", BLUE = "#1e6bff", RED = "#ff3b4e";

  const $ = id => document.getElementById(id);
  const cv = $("cv"), ctx = cv.getContext("2d");
  const M = window.MODEL;
  const KINDS = { line: "직선 등속", minjerk: "최소 저크", curve: "곡선", mimic: "사람 흉내" };
  let mode = "record", S = null, bot = null, botKind = "mimic";
  const log = [];
  let ix = -1, stage = 0;

  // ---------- session ----------
  function stamp() {
    const d = new Date(), p = n => String(n).padStart(2, "0");
    return `${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  }

  function newSession(kind) {
    const pid = ($("pid").value.trim() || "P01").replace(/[^\w-]/g, "");
    return {
      id: kind === "human" ? `${pid}-${stamp()}` : `bot-${kind}-${stamp()}`,
      player: kind === "human" ? pid : "bot",
      kind, dev: $("dev").value,
      rows: [], done: [], trial: 0, target: null, cur: null,
      pos: { x: W / 2, y: H / 2 }, t0: 0, started: false, hits: 0, clicks: 0, over: false,
    };
  }

  function newTarget(prev) {
    const r = RADII[Math.floor(Math.random() * RADII.length)];
    let x, y;
    for (let i = 0; i < 200; i++) {
      x = r + 20 + Math.random() * (W - 2 * r - 40);
      y = r + 20 + Math.random() * (H - 2 * r - 40);
      if (!prev || Math.hypot(x - prev.x, y - prev.y) >= MIN_DIST) break;
    }
    return { x, y, r };
  }

  function row(t, x, y, ev) {
    const g = S.target;
    S.rows.push([S.id, S.player, S.kind === "human" ? "human" : S.kind.replace("bot-", ""), S.trial,
      t.toFixed(2), x.toFixed(1), y.toFixed(1), ev, g.x.toFixed(1), g.y.toFixed(1), g.r]);
  }

  function spawn(t) {
    S.trial++;
    S.target = newTarget(S.target || S.pos);
    row(t, S.pos.x, S.pos.y, "spawn");
    S.cur = [[t, S.pos.x, S.pos.y]];
  }

  function addPoint(t, x, y) {
    if (!S.cur) return;
    S.pos = { x, y };
    row(t, x, y, "move");
    S.cur.push([t, x, y]);
  }

  function click(t, x, y) {
    const g = S.target;
    const hit = Math.hypot(x - g.x, y - g.y) <= g.r;
    S.clicks++;
    row(t, x, y, "click");
    if (!hit) return;
    S.hits++;
    S.cur.push([t, x, y]);
    const f = Judge.features(S.cur);
    const sc = f && M ? Judge.score(f) : null;
    S.done.push({ pts: S.cur, f, sc });
    if (sc) {
      const k = S.kind.replace("bot-", "");
      log.push({ pts: S.cur, f, sc, target: { ...g }, who: S.kind === "human" ? `사람 · ${S.player}` : `봇 · ${KINDS[k]}` });
      if (log.length > 300) log.shift();
    }
    S.cur = null;
    panel();
    if (S.kind === "human" && mode === "record" && S.hits >= TOTAL) return finish();
    spawn(t);
  }

  // ---------- input ----------
  function logical(e) {
    const b = cv.getBoundingClientRect();
    return { x: (e.clientX - b.left) * W / b.width, y: (e.clientY - b.top) * H / b.height };
  }

  cv.addEventListener("pointermove", e => {
    if (mode === "bot" || !S || !S.started || S.over) return;
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ev of list.length ? list : [e]) {
      const p = logical(ev);
      if (p.x < 0 || p.y < 0 || p.x > W || p.y > H) continue;
      addPoint(ev.timeStamp - S.t0, p.x, p.y);
    }
  });

  cv.addEventListener("pointerdown", e => {
    if (mode === "bot" || !S || S.over || e.button !== 0) return;
    const p = logical(e);
    if (!S.started) {
      if (Math.hypot(p.x - W / 2, p.y - H / 2) > 26) return;
      Object.assign(S, newSession("human"));
      S.started = true;
      S.t0 = e.timeStamp;
      S.pos = p;
      spawn(0);
      hint();
      return;
    }
    click(e.timeStamp - S.t0, p.x, p.y);
  });
  cv.addEventListener("contextmenu", e => e.preventDefault());

  // ---------- bot ----------
  function botStart() {
    S = newSession("bot-" + botKind);
    S.started = true;
    S.t0 = performance.now();
    bot = { rng: Judge.rand(Date.now() & 0xffffffff), noise: +$("noise").value, q: null };
    spawn(0);
    botPlan(0);
    $("botGo").textContent = "멈춤";
    resetReadout();
  }

  function botStop() {
    bot = null;
    $("botGo").textContent = "시작";
  }

  function botPlan(now) {
    const g = S.target, r = bot.rng, mimic = botKind === "mimic";
    const start = now + (mimic ? r.uni(180, 300) : r.uni(20, 60));
    const pts = Judge.botMove([S.pos.x, S.pos.y], [g.x, g.y, g.r], botKind, r, bot.noise);
    bot.q = { start, pts, i: 0, clickAt: null };
  }

  function botTick() {
    if (!bot || !bot.q) return;
    const t = performance.now() - S.t0, q = bot.q;
    while (q.i < q.pts.length && q.start + q.pts[q.i][0] <= t) {
      const [dt, x, y] = q.pts[q.i++];
      addPoint(q.start + dt, x, y);
    }
    if (q.i < q.pts.length) return;
    if (q.clickAt === null) q.clickAt = q.start + q.pts[q.pts.length - 1][0] + (botKind === "mimic" ? bot.rng.uni(40, 120) : bot.rng.uni(0, 10));
    if (t < q.clickAt) return;
    let { x, y } = S.pos;
    if (Math.hypot(x - S.target.x, y - S.target.y) > S.target.r) ({ x, y } = S.target);
    click(q.clickAt, x, y);
    botPlan(q.clickAt);
  }

  // ---------- drawing ----------
  function fit() {
    const b = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    cv.width = Math.round(b.width * d);
    cv.height = Math.round(b.height * d);
  }
  window.addEventListener("resize", fit);

  function line(pts, color, alpha, width) {
    if (pts.length < 2) return;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(pts[0][1], pts[0][2]);
    for (const p of pts) ctx.lineTo(p[1], p[2]);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function draw() {
    botTick();
    const k = cv.width / W;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = ctx.lineJoin = "round";

    ctx.strokeStyle = "#eef0f2";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 50; x < W; x += 50) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let y = 50; y < H; y += 50) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();
    if (!S) return;

    const past = S.done.slice(-8);
    past.forEach((d, i) => {
      const c = mode === "record" || !d.sc ? INK : d.sc.p >= 0.5 ? RED : BLUE;
      line(d.pts, c, 0.12 + 0.5 * (i + 1) / past.length, 1.6);
    });
    if (S.cur) line(S.cur, mode === "record" ? INK : "#9aa0a8", 0.9, 1.6);

    if (!S.started) {
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.arc(W / 2, H / 2, 22, 0, 7); ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = "700 14px Pretendard, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("시작", W / 2, H / 2 + 1);
    } else if (S.target && !S.over) {
      const g = S.target;
      [[1, RED], [0.64, "#fff"], [0.3, RED]].forEach(([f, c]) => {
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(g.x, g.y, g.r * f, 0, 7); ctx.fill();
      });
    }

    if (mode === "bot" && S.started) {
      const { x, y } = S.pos;
      ctx.fillStyle = "#fff"; ctx.strokeStyle = INK; ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x, y + 19); ctx.lineTo(x + 4.6, y + 14.6);
      ctx.lineTo(x + 8, y + 21.5); ctx.lineTo(x + 10.6, y + 20.3); ctx.lineTo(x + 7.3, y + 13.6); ctx.lineTo(x + 13.4, y + 13.4);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }

  (function loop() { draw(); requestAnimationFrame(loop); })();

  // ---------- panel ----------
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;

  function eventRate() {
    const dts = [];
    for (let i = 1; i < S.rows.length; i++) {
      if (S.rows[i][7] === "move" && S.rows[i - 1][7] === "move") dts.push(S.rows[i][4] - S.rows[i - 1][4]);
    }
    if (dts.length < 20) return null;
    dts.sort((a, b) => a - b);
    return 1000 / Math.max(dts[dts.length >> 1], 0.1);
  }

  function resetReadout() {
    $("prob").textContent = "–";
    $("meterMark").style.left = "50%";
    $("parts").innerHTML = "";
    $("history").innerHTML = "";
    $("lastS").textContent = "";
  }

  function panel() {
    if (!S) return;
    if (mode === "record") {
      $("nDone").textContent = S.hits;
      $("acc").textContent = S.clicks ? Math.round(100 * S.hits / S.clicks) + "%" : "–";
      const durs = S.done.filter(d => d.f).map(d => d.f.dur);
      $("mt").textContent = durs.length ? Math.round(mean(durs)) + " ms" : "–";
      const hz = eventRate();
      $("hz").textContent = hz ? Math.round(hz) + " Hz" : "–";
      return;
    }
    const scored = S.done.filter(d => d.sc);
    if (!scored.length) return;
    const recent = scored.slice(-10).map(d => d.sc.p);
    const p = mean(recent);
    $("prob").textContent = Math.round(p * 100);
    $("meterMark").style.left = (p * 100).toFixed(1) + "%";
    $("readLabel").textContent = recent.length < 10 ? `${recent.length}번 평균 봇 확률` : "최근 10번 평균 봇 확률";

    const last = scored[scored.length - 1];
    const parts = last.sc.parts, big = Math.max(1, ...parts.map(Math.abs));
    $("lastS").textContent = last.sc.s >= 0 ? "봇" : "사람";
    $("lastS").style.color = last.sc.s >= 0 ? RED : BLUE;
    $("parts").innerHTML = M.feats.map((k, i) => {
      const v = parts[i], w = Math.abs(v) / big * 50;
      const pos = v >= 0 ? `left:50%;width:${w}%;background:${RED}` : `right:50%;width:${w}%;background:${BLUE}`;
      return `<li><span>${NAMES[k]}</span><span class="bar"><i style="${pos}"></i></span><span>${v >= 0 ? "+" : ""}${v.toFixed(2)}</span></li>`;
    }).join("") + `<li><span>기준값 b</span><span></span><span>${M.b >= 0 ? "+" : ""}${M.b.toFixed(2)}</span></li><li class="sum"><span>합계 s</span><span></span><span>${last.sc.s >= 0 ? "+" : ""}${last.sc.s.toFixed(2)}</span></li>`;

    $("history").innerHTML = scored.slice(-60).map(d =>
      `<i style="background:${d.sc.p >= 0.5 ? RED : BLUE};opacity:${(0.35 + 0.65 * Math.abs(d.sc.p - 0.5) * 2).toFixed(2)}"></i>`).join("");
  }


  // ---------- inference view ----------
  const FMT = { eff: 3, peak: 2, subs: 0, wobble: 1, jerk: 2 };
  const sgn = (v, d = 2) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(d);

  function stepOn() {
    const st = $("stages");
    stage = stage >= 4 ? 0 : stage + 1;
    st.classList.toggle("stepping", stage > 0);
    st.querySelectorAll("article").forEach(a => {
      const n = +a.dataset.st;
      a.classList.toggle("lit", n === stage);
      a.classList.toggle("past", n < stage);
    });
    $("stepBtn").textContent = stage === 0 ? "단계별로 보기" : stage < 4 ? `다음 단계 (${stage}/4)` : "전체 보기";
  }

  function sizeCanvas(c) {
    const d = window.devicePixelRatio || 1, b = c.getBoundingClientRect();
    c.width = Math.round(b.width * d); c.height = Math.round(b.height * d);
    const g = c.getContext("2d");
    g.setTransform(d, 0, 0, d, 0, 0);
    return [g, b.width, b.height];
  }

  function drawPath(e) {
    const [g, w, h] = sizeCanvas($("ipath"));
    const t = e.target, xs = e.pts.map(p => p[1]).concat([t.x - t.r, t.x + t.r]), ys = e.pts.map(p => p[2]).concat([t.y - t.r, t.y + t.r]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const k = Math.min((w - 32) / (x1 - x0 || 1), (h - 32) / (y1 - y0 || 1));
    const X = x => 16 + (x - x0) * k + ((w - 32) - (x1 - x0) * k) / 2, Y = y => 16 + (y - y0) * k + ((h - 32) - (y1 - y0) * k) / 2;
    g.clearRect(0, 0, w, h);
    [[1, "#ffd0d5"], [0.64, "#fff"], [0.3, "#ffd0d5"]].forEach(([f, c]) => { g.fillStyle = c; g.beginPath(); g.arc(X(t.x), Y(t.y), t.r * k * f, 0, 7); g.fill(); });
    const col = e.sc.s >= 0 ? RED : BLUE;
    g.strokeStyle = col; g.lineWidth = 1.8; g.lineJoin = g.lineCap = "round";
    g.beginPath(); e.pts.forEach((p, i) => i ? g.lineTo(X(p[1]), Y(p[2])) : g.moveTo(X(p[1]), Y(p[2]))); g.stroke();
    g.fillStyle = col; g.globalAlpha = 0.35;
    e.pts.forEach(p => { g.beginPath(); g.arc(X(p[1]), Y(p[2]), 1.6, 0, 7); g.fill(); });
    g.globalAlpha = 1; g.fillStyle = INK;
    g.beginPath(); g.arc(X(e.pts[0][1]), Y(e.pts[0][2]), 4, 0, 7); g.fill();
    $("ipathNote").textContent = `점 ${e.pts.length}개 = (시간, x, y) · 거리 ${Math.round(e.f.dist)}px · ${Math.round(e.f.dur)}ms`;
  }

  function drawSpeed(e) {
    const [g, w, h] = sizeCanvas($("ispeed"));
    const v = e.f.speed, top = Math.max(...v) || 1, pad = 18;
    const X = i => pad + i / Math.max(v.length - 1, 1) * (w - pad - 4), Y = a => h - 18 - a / top * (h - 34);
    g.clearRect(0, 0, w, h);
    g.strokeStyle = "#c9cdd2"; g.lineWidth = 1;
    g.beginPath(); g.moveTo(pad, h - 18); g.lineTo(w - 4, h - 18); g.stroke();
    g.fillStyle = "rgba(21,23,26,.07)"; g.beginPath(); g.moveTo(X(0), Y(0));
    v.forEach((a, i) => g.lineTo(X(i), Y(a))); g.lineTo(X(v.length - 1), Y(0)); g.fill();
    g.strokeStyle = INK; g.lineWidth = 1.6; g.beginPath();
    v.forEach((a, i) => i ? g.lineTo(X(i), Y(a)) : g.moveTo(X(i), Y(a))); g.stroke();
    const im = v.indexOf(top);
    g.fillStyle = "#ffd23f"; g.strokeStyle = INK; g.beginPath(); g.arc(X(im), Y(top), 5, 0, 7); g.fill(); g.stroke();
    g.fillStyle = "#70757d"; g.font = "11px Pretendard, sans-serif"; g.textBaseline = "top";
    g.fillText("속도 (10 ms마다)", pad, h - 14);
    g.textAlign = "right"; g.fillText(`최고속도 시점 ${e.f.peak.toFixed(2)} · 속도 봉우리 ${e.f.subs}개`, w - 4, h - 14);
    g.textAlign = "left";
  }

  function renderTable(e) {
    const z = M.feats.map((k, i) => (e.f[k] - M.mu[i]) / M.sd[i]);
    $("itable").innerHTML = `<tr><th>특징</th><th>x</th><th>μ</th><th>σ</th><th>z</th></tr>` +
      M.feats.map((k, i) => `<tr><td><i class="ix">x${SUB[i]}</i>${NAMES[k]}</td><td>${e.f[k].toFixed(FMT[k])}</td><td>${M.mu[i].toFixed(2)}</td><td>${M.sd[i].toFixed(2)}</td><td>${sgn(z[i])}</td></tr>`).join("");
    return z;
  }

  const SUB = "₁₂₃₄₅₆₇₈₉";

  function renderNeuron(e, z) {
    const sy = i => 28 + i * 46, CX = 58, SX = 262, SY = 150, big = Math.max(...M.w.map(Math.abs), Math.abs(M.b));
    let out = "";
    const edge = (y, w, label) => {
      const c = w >= 0 ? RED : BLUE, sw = 1.2 + 6 * Math.abs(w) / big;
      const mx = CX + 19 + (SX - 30 - CX - 19) * 0.3, my = y + (SY - y) * 0.3;
      return `<line x1="${CX + 19}" y1="${y}" x2="${SX - 30}" y2="${SY}" stroke="${c}" stroke-width="${sw.toFixed(1)}" opacity=".75"/>` +
        `<text x="${mx}" y="${my - 5}" font-size="13" text-anchor="middle" fill="${c}" font-weight="700" stroke="#fff" stroke-width="4" paint-order="stroke">${label}</text>`;
    };
    M.feats.forEach((k, i) => out += edge(sy(i), M.w[i], `w${SUB[i]} ${sgn(M.w[i])}`));
    out += edge(276, M.b, "b " + sgn(M.b));
    M.feats.forEach((k, i) => {
      out += `<text x="${CX - 26}" y="${sy(i) + 5}" font-size="14" text-anchor="end" fill="#70757d" font-style="italic">z${SUB[i]}</text>` +
        `<circle cx="${CX}" cy="${sy(i)}" r="19" fill="#fff" stroke="${INK}" stroke-width="1.4"/>` +
        `<text x="${CX}" y="${sy(i) + 4.5}" font-size="12.5" text-anchor="middle" font-weight="700">${sgn(z[i], 1)}</text>`;
    });
    out += `<circle cx="${CX}" cy="276" r="19" fill="#f2f3f5" stroke="${INK}" stroke-width="1.4"/><text x="${CX}" y="281" font-size="13" text-anchor="middle" font-weight="700">1</text>`;
    out += `<circle cx="${SX}" cy="${SY}" r="30" fill="${INK}"/><text x="${SX}" y="${SY + 9}" font-size="26" text-anchor="middle" fill="#fff">Σ</text>`;
    out += `<text x="${SX}" y="${SY + 56}" font-size="16" text-anchor="middle" font-weight="800">s = ${sgn(e.sc.s)}</text>`;
    out += `<line x1="${SX + 30}" y1="${SY}" x2="330" y2="${SY}" stroke="${INK}" stroke-width="1.6"/><path d="M328 ${SY - 6} L338 ${SY} L328 ${SY + 6}Z" fill="${INK}"/>`;
    $("ineuron").setAttribute("viewBox", "0 0 340 300");
    $("ineuron").innerHTML = out;
    $("isum").innerHTML = M.feats.map((k, i) =>
      `<li><span>w${SUB[i]}z${SUB[i]} ${NAMES[k]}</span><span>${sgn(M.w[i])} × ${sgn(z[i])} = <b>${sgn(M.w[i] * z[i])}</b></span></li>`).join("") +
      `<li><span>b 편향</span><span><b>${sgn(M.b)}</b></span></li><li class="tot"><span>s</span><span>${sgn(e.sc.s)}</span></li>`;
  }

  function renderStep(e) {
    const s = e.sc.s, R = Math.max(6, Math.ceil(Math.abs(s) * 1.25));
    const X = v => 30 + (Math.max(-R, Math.min(R, v)) + R) / (2 * R) * 270, Y1 = 40, Y0 = 150, x0 = X(0);
    let sig = "";
    for (let i = 0; i <= 60; i++) { const v = -R + 2 * R * i / 60; sig += (i ? "L" : "M") + X(v).toFixed(1) + " " + (Y0 - (Y0 - Y1) / (1 + Math.exp(-v))).toFixed(1); }
    const bot = s >= 0, ys = bot ? Y1 : Y0;
    $("istep").innerHTML =
      `<line x1="30" y1="${Y0}" x2="300" y2="${Y0}" stroke="#c9cdd2"/><line x1="${x0}" y1="20" x2="${x0}" y2="${Y0 + 6}" stroke="#c9cdd2"/>` +
      `<path d="${sig}" fill="none" stroke="#c9cdd2" stroke-width="1.5" stroke-dasharray="3 3"/>` +
      `<line x1="30" y1="${Y0}" x2="${x0}" y2="${Y0}" stroke="${BLUE}" stroke-width="3"/><line x1="${x0}" y1="${Y1}" x2="300" y2="${Y1}" stroke="${RED}" stroke-width="3"/>` +
      `<circle cx="${x0}" cy="${Y0}" r="4" fill="#fff" stroke="${BLUE}" stroke-width="2"/><circle cx="${x0}" cy="${Y1}" r="4" fill="${RED}"/>` +
      `<text x="22" y="${Y1 + 4}" font-size="11" text-anchor="end" fill="#70757d">1</text><text x="22" y="${Y0 + 4}" font-size="11" text-anchor="end" fill="#70757d">0</text>` +
      `<text x="${x0}" y="${Y0 + 22}" font-size="11" text-anchor="middle" fill="#70757d">0</text>` +
      `<text x="30" y="${Y0 + 22}" font-size="11" fill="#70757d">−${R}</text><text x="300" y="${Y0 + 22}" font-size="11" text-anchor="end" fill="#70757d">${R}</text>` +
      `<line x1="${X(s)}" y1="${ys}" x2="${X(s)}" y2="${Y0}" stroke="${INK}" stroke-dasharray="3 3"/>` +
      `<circle cx="${X(s)}" cy="${ys}" r="6.5" fill="${INK}" stroke="#fff" stroke-width="2"/>` +
      `<text x="${Math.min(Math.max(X(s), 60), 270)}" y="${ys - 12}" font-size="12" text-anchor="middle" font-weight="800">s = ${sgn(s)}</text>` +
      `<text x="300" y="${Y0 + 42}" font-size="11" text-anchor="end" fill="#70757d">s ≥ 0 → 1(봇),  s &lt; 0 → 0(사람)</text>`;
    $("iout").innerHTML = bot ? `<span style="color:${RED}">1 · 봇</span><small>s ≥ 0</small>` : `<span style="color:${BLUE}">0 · 사람</span><small>s &lt; 0</small>`;
    $("iprob").textContent = `점선은 학습할 때 쓴 시그모이드 σ(s). 이 값으로 바꾸면 봇일 확률 ${Math.round(e.sc.p * 100)}% — 경사하강법은 이 확률이 정답에 가까워지도록 w와 b를 고쳤다.`;
  }

  function renderInfer() {
    const has = log.length > 0;
    $("empty").classList.toggle("hidden", has);
    $("stages").classList.toggle("hidden", !has);
    document.querySelector(".pager").classList.toggle("hidden", !has);
    $("stepBtn").classList.toggle("hidden", !has);
    if (!has) return;
    ix = Math.max(0, Math.min(ix, log.length - 1));
    const e = log[ix];
    $("which").textContent = `${ix + 1} / ${log.length} · ${e.who}`;
    $("prev").disabled = ix === 0;
    $("next").disabled = ix === log.length - 1;
    drawPath(e);
    drawSpeed(e);
    renderNeuron(e, renderTable(e));
    renderStep(e);
  }
  window.addEventListener("resize", () => { if (mode === "infer") renderInfer(); });

  // ---------- saving ----------
  const csvOf = rows => COLS.join(",") + "\n" + rows.map(r => r.join(",")).join("\n") + "\n";

  function finish() {
    S.over = true;
    S.target = null;
    $("saveBox").classList.remove("hidden");
    $("saveMsg").textContent = `${S.id} · 샘플 ${S.rows.length.toLocaleString()}개`;
    try {
      const list = JSON.parse(localStorage.getItem("aim.sessions") || "[]");
      list.push({ id: S.id, rows: S.rows });
      localStorage.setItem("aim.sessions", JSON.stringify(list));
    } catch (e) {
      $("saveMsg").textContent += " · 브라우저 저장 공간이 부족해 목록에는 안 남음. 지금 저장하세요.";
    }
    savedList();
    hint();
  }

  function download(name, text) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function savedSessions() {
    try { return JSON.parse(localStorage.getItem("aim.sessions") || "[]"); } catch (e) { return []; }
  }

  function savedList() {
    const list = savedSessions();
    $("savedList").innerHTML = list.length
      ? list.map(s => `<li><span>${s.id.replace(/[<>&]/g, "")}</span><span class="muted">${s.rows.length.toLocaleString()}</span></li>`).join("")
      : `<li class="muted">아직 없음</li>`;
  }

  $("save").onclick = () => {
    download(S.id + ".csv", csvOf(S.rows));
    $("saveMsg").textContent = `${S.id}.csv — 다운로드가 안 되면 복사해서 메모장에 붙여 .csv로 저장`;
  };
  $("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(csvOf(S.rows));
      $("saveMsg").textContent = "복사됨";
    } catch (e) {
      $("saveMsg").textContent = "복사가 막혀 있음 — CSV 저장을 쓰세요";
    }
  };
  $("again").onclick = () => setMode("record");
  $("saveAll").onclick = () => {
    const list = savedSessions();
    if (list.length) download("sessions.csv", csvOf(list.flatMap(s => s.rows)));
  };

  // ---------- modes ----------
  function hint() {
    const h = $("hint");
    if (mode === "bot") h.textContent = bot ? "봇이 플레이 중. 마우스는 판정에 쓰이지 않음." : "오른쪽에서 봇 종류를 고르고 시작.";
    else if (S && S.over) h.textContent = "끝. 오른쪽에서 CSV를 저장하세요.";
    else if (S && S.started) h.textContent = mode === "record" ? "빗나가도 괜찮아요. 맞힐 때까지 계속." : "움직일 때마다 오른쪽에 판정이 쌓여요.";
    else h.textContent = "가운데 '시작'을 누르세요.";
  }

  function setMode(m) {
    mode = m;
    botStop();
    document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("on", b.dataset.mode === m));
    document.querySelectorAll("[data-show]").forEach(el => el.classList.toggle("hidden", !el.dataset.show.split(" ").includes(m)));
    const inf = m === "infer";
    document.querySelector("main").classList.toggle("wide", inf);
    $("arena").classList.toggle("hidden", inf);
    document.querySelector("aside").classList.toggle("hidden", inf);
    $("infer").classList.toggle("hidden", !inf);
    if (inf) { S = null; ix = log.length - 1; stage = 0; renderInfer(); return; }
    $("saveBox").classList.add("hidden");
    S = m === "bot" ? null : newSession("human");
    $("nDone").textContent = 0;
    ["acc", "mt", "hz"].forEach(id => $(id).textContent = "–");
    resetReadout();
    hint();
  }

  document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => setMode(b.dataset.mode));
  document.querySelectorAll("#kind button").forEach(b => b.onclick = () => {
    botKind = b.dataset.k;
    document.querySelectorAll("#kind button").forEach(x => x.classList.toggle("on", x === b));
    $("noise").disabled = botKind !== "mimic";
    if (bot) botStart();
  });
  $("noise").oninput = () => {
    $("noiseOut").textContent = (+$("noise").value).toFixed(1);
    if (bot) bot.noise = +$("noise").value;
  };
  $("toInfer").onclick = () => setMode("infer");
  $("prev").onclick = () => { if (ix > 0) { ix--; renderInfer(); } };
  $("next").onclick = () => { if (ix < log.length - 1) { ix++; renderInfer(); } };
  $("stepBtn").onclick = stepOn;
  $("mkBot").onclick = () => {
    const r = Judge.rand(Date.now() & 0xffffffff);
    const g = newTarget({ x: W / 2, y: H / 2 });
    const pts = Judge.botMove([W / 2, H / 2], [g.x, g.y, g.r], "mimic", r, 1);
    const f = Judge.features(pts);
    if (f) log.push({ pts, f, sc: Judge.score(f), target: g, who: "봇 · 사람 흉내 (예시)" });
    ix = log.length - 1;
    renderInfer();
  };
  window.addEventListener("keydown", e => {
    if (mode !== "infer" || /INPUT|SELECT/.test(e.target.tagName)) return;
    if (e.key === "ArrowLeft") $("prev").click();
    else if (e.key === "ArrowRight") $("next").click();
    else if (e.key === " ") { e.preventDefault(); stepOn(); }
  });
  $("botGo").onclick = () => { bot ? botStop() : botStart(); hint(); };
  $("reset").onclick = () => { if (mode === "bot") { if (bot) botStart(); else resetReadout(); } else setMode(mode); };

  if (M) {
    $("modelNote").textContent = M.provisional
      ? "임시 모델 — 실제 기록으로 다시 학습 필요"
      : `사람 ${M.trained_on.players}명 · ${M.trained_on.sessions}세션 기록으로 학습`;
  }
  fit();
  savedList();
  setMode("record");
})();
