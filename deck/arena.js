// 발표 화면 안의 기록용 연습장. web/app.js의 기록 탭과 같은 규칙(1000×600 좌표, 표적 반지름 18/26/34, 260px 이상 떨어진 곳)을 쓴다.
(function (root) {
  const W = 1000, H = 600, RADII = [18, 26, 34], MIN_DIST = 260;
  const INK = "#15171a", BLUE = "#1e6bff", RED = "#ff3b4e";
  const KCOL = { line: "#7a1020", minjerk: "#b3192b", curve: "#e8505f", mimic: RED };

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

  class Arena {
    constructor(canvas, { total = 15, onTrial, onDone, judge = false } = {}) {
      this.cv = canvas;
      this.g = canvas.getContext("2d");
      this.total = total;
      this.onTrial = onTrial;
      this.onDone = onDone;
      this.judge = judge;
      this.paths = [];
      this.ghosts = [];
      this.reset();
      canvas.addEventListener("pointermove", e => this.move(e));
      canvas.addEventListener("pointerdown", e => this.down(e));
      canvas.addEventListener("contextmenu", e => e.preventDefault());
      const loop = () => { this.draw(); requestAnimationFrame(loop); };
      loop();
    }

    reset() {
      this.started = false;
      this.over = false;
      this.target = null;
      this.cur = null;
      this.hits = 0;
      this.pos = { x: W / 2, y: H / 2 };
    }

    xy(e) {
      const b = this.cv.getBoundingClientRect();
      return { x: (e.clientX - b.left) * W / b.width, y: (e.clientY - b.top) * H / b.height };
    }

    spawn(t) {
      this.target = newTarget(this.target || this.pos);
      this.cur = [[t, this.pos.x, this.pos.y]];
    }

    move(e) {
      if (!this.started || this.over || !this.cur) return;
      const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const ev of list.length ? list : [e]) {
        const p = this.xy(ev);
        if (p.x < 0 || p.y < 0 || p.x > W || p.y > H) continue;
        this.pos = p;
        this.cur.push([ev.timeStamp - this.t0, p.x, p.y]);
      }
    }

    down(e) {
      if (e.button !== 0 || this.over) return;
      const p = this.xy(e);
      if (!this.started) {
        if (Math.hypot(p.x - W / 2, p.y - H / 2) > 30) return;
        this.started = true;
        this.t0 = e.timeStamp;
        this.pos = p;
        this.spawn(0);
        return;
      }
      const g = this.target;
      if (Math.hypot(p.x - g.x, p.y - g.y) > g.r) return;
      const t = e.timeStamp - this.t0;
      this.cur.push([t, p.x, p.y]);
      const pts = this.cur;
      this.hits++;
      const res = this.onTrial ? this.onTrial(pts, { ...g }) : null;
      this.paths.push({ pts, res });
      if (this.paths.length > 12) this.paths.shift();
      this.pos = p;
      if (this.hits >= this.total) { this.over = true; this.target = null; this.cur = null; if (this.onDone) this.onDone(); return; }
      this.spawn(t);
    }

    // bot paths drawn over the arena, growing at real speed
    replay(list) {
      const now = performance.now();
      list.forEach((b, i) => this.ghosts.push({ ...b, at: now + i * 35 }));
    }

    line(pts, color, alpha, width, upto = Infinity) {
      const g = this.g;
      g.globalAlpha = alpha;
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      let first = true;
      for (const p of pts) {
        if (p[0] - pts[0][0] > upto) break;
        first ? g.moveTo(p[1], p[2]) : g.lineTo(p[1], p[2]);
        first = false;
      }
      g.stroke();
      g.globalAlpha = 1;
    }

    draw() {
      const cv = this.cv, g = this.g;
      const d = window.devicePixelRatio || 1, b = cv.getBoundingClientRect();
      const w = Math.round(cv.clientWidth * d), h = Math.round(cv.clientHeight * d);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      if (!w) return;
      const k = cv.width / W;
      g.setTransform(k, 0, 0, k, 0, 0);
      g.clearRect(0, 0, W, H);
      g.lineCap = g.lineJoin = "round";
      g.strokeStyle = "#eef0f2";
      g.lineWidth = 1;
      g.beginPath();
      for (let x = 50; x < W; x += 50) { g.moveTo(x, 0); g.lineTo(x, H); }
      for (let y = 50; y < H; y += 50) { g.moveTo(0, y); g.lineTo(W, y); }
      g.stroke();

      const now = performance.now();
      this.ghosts = this.ghosts.filter(gh => now - gh.at < 4000);
      for (const gh of this.ghosts) {
        const el = now - gh.at;
        if (el < 0) continue;
        const fade = el > 2800 ? 1 - (el - 2800) / 1200 : 1;
        this.line(gh.pts, KCOL[gh.kind] || RED, 0.75 * fade, 1.8, el * 1.6);
      }

      this.paths.forEach((p, i, a) => {
        const c = this.judge && p.res ? (p.res.s >= 0 ? RED : BLUE) : BLUE;
        this.line(p.pts, c, 0.15 + 0.6 * (i + 1) / a.length, 1.8);
      });
      if (this.cur) this.line(this.cur, INK, 0.9, 1.8);

      if (!this.started) {
        g.fillStyle = INK;
        g.beginPath(); g.arc(W / 2, H / 2, 26, 0, 7); g.fill();
        g.fillStyle = "#fff";
        g.font = "700 16px Pretendard, sans-serif";
        g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText("시작", W / 2, H / 2 + 1);
      } else if (this.target) {
        const t = this.target;
        [[1, RED], [0.64, "#fff"], [0.3, RED]].forEach(([f, c]) => { g.fillStyle = c; g.beginPath(); g.arc(t.x, t.y, t.r * f, 0, 7); g.fill(); });
      }
    }
  }

  root.Arena = Arena;
  root.Arena.W = W; root.Arena.H = H; root.Arena.newTarget = newTarget;
})(window);
