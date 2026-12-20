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
  let ix = -1;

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


  // ---------- inference theater ----------
  const th = $("theater"), scrub = $("scrub");
  let loaded = -1;

  function fmt(x) { return `0:${String(Math.floor(x)).padStart(2, "0")}`; }

  function examples() {
    if (log.length || !M || !M.examples) return;
    M.examples.forEach(e => {
      const f = Judge.features(e.pts);
      if (f) log.push({ pts: e.pts, f, sc: Judge.score(f), target: e.target, who: e.who });
    });
  }

  function renderInfer() {
    examples();
    const has = log.length > 0;
    $("empty").classList.toggle("hidden", has);
    th.classList.toggle("hidden", !has);
    if (!has) return;
    ix = Math.max(0, Math.min(ix, log.length - 1));
    $("which").textContent = `${ix + 1} / ${log.length} · ${log[ix].who}`;
    $("prev").disabled = ix === 0;
    $("next").disabled = ix === log.length - 1;
    if (loaded !== ix || !Theater.ready) {
      Theater.load(log[ix], M);
      Theater.ready = true;
      loaded = ix;
      Theater.seek(0);
      requestAnimationFrame(() => { Theater.resize(); Theater.play(); playIcon(); });
    }
  }

  function playIcon() { $("playBtn").classList.toggle("on", Theater.playing); }

  Theater.init($("stage"));
  scrub.querySelector(".marks").innerHTML = Theater.CHAPTERS.map(([at, name], i) =>
    `<button data-at="${at}" style="left:${at / Theater.END * 100}%">${name}</button>`).join("");
  Theater.onTick = x => {
    const p = x / Theater.END * 100;
    scrub.querySelector(".fill").style.width = p + "%";
    scrub.querySelector(".knob").style.left = p + "%";
    $("clock").textContent = `${fmt(x)} / ${fmt(Theater.END)}`;
    scrub.querySelectorAll(".marks button").forEach((b, i, all) =>
      b.classList.toggle("on", x >= +b.dataset.at && (i === all.length - 1 || x < +all[i + 1].dataset.at)));
  };
  Theater.onEnd = playIcon;
  $("playBtn").onclick = () => { Theater.playing ? Theater.pause() : Theater.play(); playIcon(); };
  scrub.querySelectorAll(".marks button").forEach(b => b.onclick = e => { e.stopPropagation(); Theater.seek(+b.dataset.at + 0.01); });
  scrub.addEventListener("pointerdown", e => {
    if (e.target.closest(".marks")) return;
    const was = Theater.playing;
    Theater.pause();
    const go = ev => { const r = scrub.getBoundingClientRect(); Theater.seek((ev.clientX - r.left) / r.width * Theater.END); };
    go(e);
    scrub.setPointerCapture(e.pointerId);
    scrub.onpointermove = go;
    scrub.onpointerup = () => { scrub.onpointermove = scrub.onpointerup = null; if (was) Theater.play(); playIcon(); };
  });

  async function fullscreen(on) {
    if (on === th.classList.contains("fs")) return;
    const swap = () => th.classList.toggle("fs", on);
    try {
      if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen();
      if (!on && document.fullscreenElement) await document.exitFullscreen();
    } catch (e) {}
    if (document.startViewTransition) await document.startViewTransition(swap).finished.catch(() => {});
    else swap();
    Theater.resize();
  }
  $("fsBtn").onclick = () => fullscreen(!th.classList.contains("fs"));
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) fullscreen(false); });
  let idle = 0;
  th.addEventListener("pointermove", () => {
    th.classList.remove("idle");
    clearTimeout(idle);
    idle = setTimeout(() => th.classList.add("idle"), 2200);
  });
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
    if (!inf && window.Theater) Theater.pause();
    if (inf) { S = null; ix = log.length - 1; loaded = -1; renderInfer(); return; }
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
    else if (e.key === " ") { e.preventDefault(); $("playBtn").click(); }
    else if (e.key === "f" || e.key === "F") fullscreen(!th.classList.contains("fs"));
    else if (e.key === "Home") Theater.seek(0);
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
