// 표지·이론 슬라이드 애니메이션, 3D 사용 가능 여부 확인
(() => {
  const H = window.DeckHooks, { ctx2d } = window.DeckCtx;
  const BLUE = "#2f7bff", RED = "#ff4a5c", INK = "#15171a", YEL = "#ffd23f", MUTED = "#8a9099";
  const $ = id => document.getElementById(id);
  const ease = u => 1 - (1 - u) ** 3;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);

  function wrapHook(id, enter, leave) {
    const h = H[id] || (H[id] = {});
    const e0 = h.enter, l0 = h.leave;
    h.enter = function () { e0 && e0.apply(this, arguments); enter && enter(); };
    h.leave = function () { l0 && l0.apply(this, arguments); leave && leave(); };
  }
  function loopOn(id, draw) {
    let raf = 0, t0 = 0;
    const tick = now => { draw((now - t0) / 1000); raf = requestAnimationFrame(tick); };
    wrapHook(id, () => { cancelAnimationFrame(raf); t0 = performance.now(); raf = requestAnimationFrame(tick); }, () => cancelAnimationFrame(raf));
  }

  // ---------- 사람/봇 궤적 생성 (표지·질문 슬라이드용) ----------
  function humanPath(a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
    const bend = (Math.random() < 0.5 ? -1 : 1) * rnd(0.16, 0.3) * L, over = rnd(0.06, 0.13);
    const pts = [];
    const N = 90;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      // 빠르게 가속 → 감속, 살짝 지나쳤다가 되돌아옴
      let s = u < 0.78 ? (1 + over) * ease(u / 0.78) : 1 + over - over * ease((u - 0.78) / 0.22);
      const arc = Math.sin(Math.PI * clamp(s)) * bend;
      const tremor = Math.sin(u * 47 + a[0]) * 2.2 + Math.sin(u * 83) * 1.4;
      pts.push([a[0] + dx * s + nx * (arc + tremor), a[1] + dy * s + ny * (arc + tremor), u]);
    }
    return pts;
  }
  function botPath(a, b) {
    const pts = [];
    for (let i = 0; i <= 90; i++) { const u = i / 90, s = clamp(u / 0.42); pts.push([a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, u]); }
    return pts;
  }
  function at(pts, u) { let p = pts[0]; for (const q of pts) { if (q[2] > u) break; p = q; } return p; }

  // ---------- 표지: 사람과 봇이 같은 표적을 쫓는 장면 ----------
  function cinema(canvas) {
    let cur = [720, 320], tgt = null, H1, B1, t0 = 0, hits = [], trails = [];
    function next(now) {
      do { tgt = [rnd(560, 950), rnd(70, 530)]; } while (Math.hypot(tgt[0] - cur[0], tgt[1] - cur[1]) < 240);
      H1 = humanPath(cur, tgt); B1 = botPath(cur, tgt); t0 = now;
    }
    return now => {
      const [g, w, h] = ctx2d(canvas);
      const sx = w / 1000, sy = h / 600, S = Math.min(sx, sy);
      // 바탕
      const bg = g.createRadialGradient(w * 0.7, h * 0.45, 0, w * 0.7, h * 0.45, w * 0.8);
      bg.addColorStop(0, "#1a1f2b"); bg.addColorStop(1, "#0b0d12");
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      g.strokeStyle = "rgba(255,255,255,.045)"; g.lineWidth = 1;
      for (let x = 0; x <= 1000; x += 50) { g.beginPath(); g.moveTo(x * sx, 0); g.lineTo(x * sx, h); g.stroke(); }
      for (let y = 0; y <= 600; y += 50) { g.beginPath(); g.moveTo(0, y * sy); g.lineTo(w, y * sy); g.stroke(); }
      if (!tgt) next(now);
      const u = (now - t0) / 1500;
      // 지난 궤적
      trails = trails.filter(tr => now - tr.at < 4000);
      for (const tr of trails) {
        const f = 1 - (now - tr.at) / 4000;
        [[tr.h, BLUE], [tr.b, RED]].forEach(([p, c]) => { g.globalAlpha = 0.25 * f; g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); p.forEach((q, i) => i ? g.lineTo(q[0] * sx, q[1] * sy) : g.moveTo(q[0] * sx, q[1] * sy)); g.stroke(); });
      }
      g.globalAlpha = 1;
      // 표적
      const tx = tgt[0] * sx, ty = tgt[1] * sy, pop = ease(clamp(u * 4));
      [[26, "rgba(255,74,92,.18)"], [18, "rgba(255,74,92,.35)"], [8, RED]].forEach(([r, c]) => { g.fillStyle = c; g.beginPath(); g.arc(tx, ty, r * S * pop, 0, 7); g.fill(); });
      // 현재 궤적
      const draw = (P, c, glow, label) => {
        g.save(); g.shadowColor = c; g.shadowBlur = glow; g.strokeStyle = c; g.lineWidth = 3.2; g.beginPath();
        let last = P[0];
        for (const q of P) { if (q[2] > u) break; last = q; }
        P.forEach((q, i) => { if (q[2] <= u) i ? g.lineTo(q[0] * sx, q[1] * sy) : g.moveTo(q[0] * sx, q[1] * sy); });
        g.stroke(); g.restore();
        const x = last[0] * sx, y = last[1] * sy;
        g.strokeStyle = c; g.lineWidth = 2;
        g.beginPath(); g.arc(x, y, 9, 0, 7); g.stroke();
        g.beginPath(); g.moveTo(x - 16, y); g.lineTo(x - 5, y); g.moveTo(x + 5, y); g.lineTo(x + 16, y); g.moveTo(x, y - 16); g.lineTo(x, y - 5); g.moveTo(x, y + 5); g.lineTo(x, y + 16); g.stroke();
        g.fillStyle = c; g.font = "600 15px Pretendard"; g.fillText(label, x + 18, label === "BOT" ? y + 30 : y - 16);
      };
      draw(B1, RED, 18, "BOT");
      draw(H1, BLUE, 18, "HUMAN");
      // 명중 파문
      if (u >= 0.45 && !hits.some(x => x.t0 === t0)) hits.push({ x: tx, y: ty, at: now, t0 });
      hits = hits.filter(x => now - x.at < 700);
      hits.forEach(x => { const k = (now - x.at) / 700; g.strokeStyle = `rgba(255,255,255,${0.6 * (1 - k)})`; g.lineWidth = 2; g.beginPath(); g.arc(x.x, x.y, 10 + 60 * k, 0, 7); g.stroke(); });
      if (u >= 1.25) { trails.push({ h: H1, b: B1, at: now }); cur = tgt; next(now); }
      // 가장자리 어둡게
      const vg = g.createLinearGradient(0, 0, w * 0.6, 0);
      vg.addColorStop(0, "rgba(11,13,18,.92)"); vg.addColorStop(1, "rgba(11,13,18,0)");
      g.fillStyle = vg; g.fillRect(0, 0, w, h);
    };
  }
  ["s-title", "s-qna"].forEach(id => {
    const c = $(id === "s-title" ? "titleFx" : "qnaFx"), f = cinema(c);
    loopOn(id, () => f(performance.now()));
  });

  // ---------- 질문: 사람 곡선 vs 봇 직선 ----------
  {
    const c = $("qFx");
    const A = [140, 470], B = [860, 150];
    const hp = humanPath(A, B), bp = botPath(A, B);
    loopOn("s-question", t => {
      const [g, w, h] = ctx2d(c), sx = w / 1000, sy = h / 600;
      g.fillStyle = "#f5f6f8"; g.beginPath(); g.roundRect(0, 0, w, h, 22); g.fill();
      const u = (t % 4) / 2.4;
      [[46, "rgba(255,74,92,.14)"], [30, "rgba(255,74,92,.3)"], [12, RED]].forEach(([r, col]) => { g.fillStyle = col; g.beginPath(); g.arc(B[0] * sx, B[1] * sy, r, 0, 7); g.fill(); });
      g.fillStyle = INK; g.beginPath(); g.arc(A[0] * sx, A[1] * sy, 9, 0, 7); g.fill();
      const showH = document.querySelector("#s-question .qline.h").classList.contains("in");
      [[hp, BLUE, "사람"], [bp, RED, "봇"]].forEach(([P, col, name]) => {
        if (name === "봇" && !showH) return;
        g.strokeStyle = col; g.lineWidth = 5; g.beginPath();
        let last = P[0];
        P.forEach((q, i) => { if (q[2] <= u) { last = q; i ? g.lineTo(q[0] * sx, q[1] * sy) : g.moveTo(q[0] * sx, q[1] * sy); } });
        g.stroke();
        g.fillStyle = col; g.beginPath(); g.arc(last[0] * sx, last[1] * sy, 9, 0, 7); g.fill();
        g.font = "600 22px Pretendard"; g.fillText(name, last[0] * sx + 16, last[1] * sy + (name === "봇" ? -16 : 30));
      });
    });
  }

  // ---------- 봇 특징 막대 ----------
  const MT = ["경로 효율", "보정 횟수", "방향 떨림", "속도 요동"];
  document.querySelectorAll(".mt").forEach(ul => {
    const v = ul.dataset.v.split(",").map(Number);
    ul.innerHTML = v.map((n, i) => `<li><span>${MT[i]}</span><span class="dots">${[1, 2, 3, 4, 5].map(k => `<i class="${k <= n ? "f" : ""}" style="--k:${k}"></i>`).join("")}</span></li>`).join("");
  });

  // ---------- 표준화: 서로 다른 눈금 → 같은 눈금 ----------
  loopOn("s-learn", t => {
    lossDraw(t);
    {
      const [g, w, h] = ctx2d($("zFx"));
      const u = 0.5 - 0.5 * Math.cos(t * 1.1);
      const curve = (m, s, col, lab, y0) => {
        const M = m + (0 - m) * u, Sd = s + (1 - s) * u; // 평균→0, 표준편차→1
        g.strokeStyle = col; g.fillStyle = col + "22"; g.lineWidth = 3; g.beginPath();
        for (let i = 0; i <= 80; i++) {
          const x = -6 + i * 0.15, y = Math.exp(-((x - M) ** 2) / (2 * Sd * Sd)) / Sd;
          const X = 10 + (x + 6) / 12 * (w - 20), Y = y0 - y * (h * 0.3);
          i ? g.lineTo(X, Y) : g.moveTo(X, Y);
        }
        g.stroke(); g.lineTo(w - 10, y0); g.lineTo(10, y0); g.fill();
        g.fillStyle = col; g.font = "600 14px Pretendard"; g.fillText(lab, 12, y0 - h * 0.32);
      };
      g.strokeStyle = "#d9dde3"; g.lineWidth = 1.5;
      [h * 0.48, h * 0.94].forEach(y => { g.beginPath(); g.moveTo(10, y); g.lineTo(w - 10, y); g.stroke(); });
      g.beginPath(); g.moveTo(w / 2, 6); g.lineTo(w / 2, h - 6); g.setLineDash([4, 4]); g.stroke(); g.setLineDash([]);
      curve(-3.6, 0.45, "#2f7bff", "경로 효율 (0 ~ 1)", h * 0.48);
      curve(3.2, 1.9, "#ff4a5c", "방향 떨림 (수십 °)", h * 0.94);
    }
    {
      const [g, w, h] = ctx2d($("gdFx")), P = 18;
      const L = x => 0.5 + (x - 1) ** 2, dL = x => 2 * (x - 1), k = 0.2;
      const X = x => P + (x + 2.2) / 5.2 * (w - 2 * P), Y = y => h - P - y / 10 * (h - 2 * P);
      g.strokeStyle = "#d9dde3"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(P, h - P); g.lineTo(w - P, h - P); g.stroke();
      g.strokeStyle = INK; g.lineWidth = 3; g.beginPath();
      for (let i = 0; i <= 80; i++) { const x = -2.2 + i * 5.2 / 80; i ? g.lineTo(X(x), Y(L(x))) : g.moveTo(X(x), Y(L(x))); }
      g.stroke();
      // 단계별 이동
      const per = 0.7, n = Math.floor((t % 7) / per), f = ease(clamp(((t % 7) % per) / (per * 0.6)));
      let x = -1.8; const xs = [x];
      for (let i = 0; i < 9; i++) { x = x - k * dL(x); xs.push(x); }
      const i = Math.min(n, 8), xa = xs[i], xb = xs[i + 1], xc = xa + (xb - xa) * f;
      for (let j = 0; j <= i; j++) { g.fillStyle = "rgba(47,123,255,.25)"; g.beginPath(); g.arc(X(xs[j]), Y(L(xs[j])), 5, 0, 7); g.fill(); }
      // 접선
      const sl = dL(xc), y0 = L(xc);
      g.strokeStyle = RED; g.lineWidth = 2; g.beginPath(); g.moveTo(X(xc - 0.8), Y(y0 - 0.8 * sl)); g.lineTo(X(xc + 0.8), Y(y0 + 0.8 * sl)); g.stroke();
      g.fillStyle = BLUE; g.shadowColor = BLUE; g.shadowBlur = 14; g.beginPath(); g.arc(X(xc), Y(y0), 10, 0, 7); g.fill(); g.shadowBlur = 0;
      g.fillStyle = MUTED; g.font = "600 14px Pretendard"; g.fillText(`반복 ${i + 1}`, w - P - 60, 22);
      g.fillStyle = RED; g.fillText("기울기 L′(w)", X(xc) + 14, Y(y0) - 14);
    }
  });

  // ---------- 손실 함수: s가 움직이면 L이 따라 변함 ----------
  function lossDraw(t) {
    const c = $("thSig"); if (!c) return;
    const [g, w, h] = ctx2d(c), P = 34;
    const X = v => P + (v + 3) / 6 * (w - P - 10), Y = v => h - P - v / 16 * (h - P - 10);
    g.strokeStyle = "#c9cdd3"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(P, 8); g.lineTo(P, h - P); g.lineTo(w - 8, h - P); g.stroke();
    g.fillStyle = MUTED; g.font = "14px Pretendard"; g.fillText("s", w - 16, h - P + 20); g.fillText("L", P - 18, 18);
    const s = 2.4 * Math.sin(t * 0.9);
    [[1, RED, "정답 봇 (y = 1)"], [-1, BLUE, "정답 사람 (y = −1)"]].forEach(([y, col, name], k) => {
      g.strokeStyle = col; g.lineWidth = 3; g.beginPath();
      for (let i = 0; i <= 60; i++) { const v = -3 + i / 10; i ? g.lineTo(X(v), Y((y - v) ** 2)) : g.moveTo(X(v), Y((y - v) ** 2)); }
      g.stroke();
      g.fillStyle = col; g.font = "600 14px Pretendard"; g.fillText(name, k ? X(0.9) : X(-2.9), 20);
      const L = (y - s) ** 2;
      g.setLineDash([4, 4]); g.strokeStyle = col; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(s), Y(L)); g.lineTo(P, Y(L)); g.stroke(); g.setLineDash([]);
      g.shadowColor = col; g.shadowBlur = 12; g.beginPath(); g.arc(X(s), Y(L), 8, 0, 7); g.fill(); g.shadowBlur = 0;
      g.font = "600 14px Pretendard"; g.fillText("L = " + L.toFixed(2), P + 6, Y(L) - 6 - k * 0);
    });
    g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(X(s), h - P); g.lineTo(X(s), 30); g.stroke();
    g.fillStyle = INK; g.font = "600 15px Pretendard"; g.fillText("s = " + s.toFixed(2), X(s) + 8, h - P - 8);
  }

  // ---------- 퍼셉트론 결정 경계: 학습하며 자리를 찾아가는 직선 ----------
  {
    const pts = [];
    let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const gs = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());
    for (let i = 0; i < 64; i++) { const bot = i % 2; pts.push({ bot, x: (bot ? 0.68 : 0.32) + gs() * 0.1, y: (bot ? 0.32 : 0.66) + gs() * 0.1, ph: r() * 7 }); }
    loopOn("s-perc", t => {
      const c = $("thBound"); if (!c) return;
      const [g, w, h] = ctx2d(c);
      const cyc = t % 7, a0 = Math.atan2(0.96, 0.76), off = 1.2 * Math.exp(-cyc * 1.1) * Math.cos(cyc * 3.2);
      const ang = a0 + off, sh = 0.18 * Math.exp(-cyc * 0.9) * Math.sin(cyc * 2.6);
      const cx = 0.5 + sh, cy = 0.5 - sh * 0.4, dx = Math.cos(ang), dy = Math.sin(ang);
      // 영역 색
      g.save(); g.beginPath();
      g.moveTo((cx - dx * 2) * w, (cy - dy * 2) * h); g.lineTo((cx + dx * 2) * w, (cy + dy * 2) * h); g.lineTo(w * 3, -h * 2); g.closePath();
      g.fillStyle = "rgba(255,74,92,.06)"; g.fill(); g.restore();
      for (const p of pts) {
        const x = (p.x + Math.sin(t * 0.8 + p.ph) * 0.006) * w, y = (p.y + Math.cos(t * 0.7 + p.ph) * 0.006) * h;
        const side = (x / w - cx) * dy - (y / h - cy) * dx; // >0 → 오른쪽 위
        const wrong = p.bot ? side < 0 : side > 0;
        g.globalAlpha = 0.75; g.fillStyle = p.bot ? RED : BLUE;
        g.beginPath(); g.arc(x, y, 5.5, 0, 7); g.fill();
        if (wrong) { g.globalAlpha = 1; g.strokeStyle = YEL; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 10, 0, 7); g.stroke(); }
      }
      g.globalAlpha = 1; g.strokeStyle = INK; g.lineWidth = 3.5;
      g.beginPath(); g.moveTo((cx - dx) * w, (cy - dy) * h); g.lineTo((cx + dx) * w, (cy + dy) * h); g.stroke();
      g.font = "600 15px Pretendard"; g.fillStyle = BLUE; g.fillText("s < 0 · 사람", 14, h - 14);
      g.fillStyle = RED; g.fillText("s ≥ 0 · 봇", w - 96, 24);
      const wrongN = pts.filter(p => { const side = (p.x - cx) * dy - (p.y - cy) * dx; return p.bot ? side < 0 : side > 0; }).length;
      g.fillStyle = MUTED; g.fillText(`잘못 분류 ${wrongN}개`, 14, 24);
    });
  }

  // ---------- 안티치트 판정 흐름 ----------
  {
    const runs = [[0.9, 0.35, -0.25, 1.1, 0.6], [-1.2, -0.7, -0.15, -1.4, -0.9, -1.1]];
    const pkt = $("pipePkt"), slots = [...document.querySelectorAll("#pipeSlots i")];
    loopOn("s-pipe", t => {
      const cyc = 16, T = t % (cyc * 2), run = runs[Math.floor(T / cyc)], tt = T % cyc;
      const per = 2.1, k = Math.min(Math.floor(tt / per), run.length), u = (tt % per) / per;
      let pos = 0, hold = 0;
      slots.forEach((el, i) => {
        const v = i < k ? run[i] : null;
        el.className = v === null ? "" : v >= 0 ? "sr" : v >= -0.4 ? "sy" : "sb";
        if (v !== null) { if (v >= 0) pos++; else if (v >= -0.4) hold++; }
      });
      const live = k < run.length && !(pos >= 4);
      if (live) {
        const nodes = [...document.querySelectorAll("#s-pipe .pn")], box = $("s-pipe").querySelector(".pipe").getBoundingClientRect();
        const seg = Math.min(4.999, u * 5.5), a = Math.floor(seg), f = ease(seg - a);
        const r0 = nodes[a].getBoundingClientRect(), r1 = nodes[Math.min(a + 1, 5)].getBoundingClientRect(), K = box.width / $("s-pipe").querySelector(".pipe").offsetWidth;
        const x = ((r0.left + r0.width / 2) + ((r1.left + r1.width / 2) - (r0.left + r0.width / 2)) * f - box.left) / K;
        pkt.style.opacity = 1; pkt.style.transform = `translate(${x}px, 0)`;
        const v = run[k];
        if (seg >= 2.5) {
          const sh = Math.max(-1.5, Math.min(1.5, v)) / 1.5;
          $("pipeS").style.cssText = sh >= 0 ? `left:50%;width:${sh * 50}%;background:${v >= 0 ? RED : YEL}` : `right:50%;width:${-sh * 50}%;background:${v >= -0.4 ? YEL : BLUE}`;
          $("pipeS").parentNode.querySelector("span").textContent = (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(2);
          $("pipeTag").textContent = v >= 0 ? "양성" : v >= -0.4 ? "경계선" : "정상";
          $("pipeTag").className = v >= 0 ? "tr" : v >= -0.4 ? "ty" : "tb";
        }
        pkt.className = "pkt " + (seg >= 2.5 ? (v >= 0 ? "sr" : v >= -0.4 ? "sy" : "sb") : "");
      } else pkt.style.opacity = 0;
      $("pipeCnt").textContent = `양성 ${pos} · 경계 ${hold}`;
      const V = $("pipeV");
      const verdict = pos >= 4 ? "차단" : k >= 6 ? (pos + hold >= 3 ? "보류" : "정상") : "검사 중";
      if (V.textContent !== verdict) { V.textContent = verdict; V.className = "vbadge " + ({ 차단: "vban", 보류: "vhold", 정상: "vok" }[verdict] || ""); }
    });
  }

  // ---------- 3D 사용 가능 여부 ----------
  const GL = (() => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (e) { return false; } })();
  if (!GL) {
    const msg = `<div class="noGL"><b>이 브라우저에서 3D(WebGL)가 꺼져 있음</b><span>크롬 설정 → 시스템 → ‘가능한 경우 그래픽 가속 사용’ 켜기 → 다시 시작<br>또는 Safari로 열기</span></div>`;
    $("glWarn").textContent = "⚠ 3D 꺼짐 · 크롬 설정 → 시스템 → 그래픽 가속 사용 켜기";
    $("stage").insertAdjacentHTML("beforeend", msg);
    $("fps").insertAdjacentHTML("beforeend", msg);
    H["s-infer"] = { space: () => false };
    H["s-fps"] = {};
  }
})();
