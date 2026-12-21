// 전술 FPS 한 장면. 화면 좌표(1000×600)를 시점 각도로 바꿔서, 기록 탭과 똑같은 데이터로 1인칭 장면을 그린다.
// 사람이 직접 하든 봇이 하든 판독기는 커서 궤적만 받는다.
(function (root) {
  const W = 1000, H = 600, YAW = 38 * Math.PI / 180, PITCH = 9 * Math.PI / 180;
  const EYE = new THREE.Vector3(0, 4.6, 0), DIST = 18, CHEST = 1.3;
  const NEED = 6, ROUND = 100;

  function dir(x, y) {
    const a = (x - W / 2) / (W / 2) * YAW, p = -(y - H / 2) / (H / 2) * PITCH;
    return new THREE.Vector3(Math.sin(a) * Math.cos(p), Math.sin(p), -Math.cos(a) * Math.cos(p));
  }

  function canvasTex(draw, w = 512, h = 512, repeat) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 8;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
    return t;
  }

  function noise(g, w, h, base, amt, n = 9000, rnd = Judge.rand(3)) {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      const v = (rnd() - 0.5) * amt;
      g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(60,40,20,${-v})`;
      g.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 3, 2 + rnd() * 3);
    }
  }

  const cls = sc => sc.s >= 0 ? "r" : sc.s >= -Deck.HOLD ? "y" : "b";

  class FPS {
    constructor(wrap, { score, onVerdict }) {
      this.wrap = wrap;
      this.score = score;
      this.onVerdict = onVerdict;
      this.cv = wrap.querySelector("canvas");
      const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.cv, antialias: true });
      r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
      r.outputEncoding = THREE.sRGBEncoding;
      r.toneMapping = THREE.ACESFilmicToneMapping;
      r.toneMappingExposure = 1.0;
      r.shadowMap.enabled = true;
      r.shadowMap.type = THREE.PCFSoftShadowMap;
      this.cam = new THREE.PerspectiveCamera(58, 16 / 9, 0.05, 400);
      this.cam.position.copy(EYE);
      this.pos = { x: W / 2, y: H / 2 };
      this.state = "idle";
      this.corpses = [];
      this.kills = [];
      this.fx = [];
      this.world();
      this.gun();
      // 화면 위 패널(점수판·AIM GUARD 등)에 포인터가 있어도 조준이 끊기지 않게 게임 영역 전체에서 받음
      const root = this.cv.parentNode;
      root.addEventListener("pointermove", e => this.pmove(e));
      root.addEventListener("pointerdown", e => { if (!e.target.closest("button, .ban")) this.pdown(e); });
      new ResizeObserver(() => this.size()).observe(this.cv);
      this.size();
      const loop = now => { requestAnimationFrame(loop); this.tick(now); };
      requestAnimationFrame(loop);
    }

    size() {
      const w = this.cv.clientWidth, h = this.cv.clientHeight;
      if (!w) return;
      this.renderer.setSize(w, h, false);
      this.cam.aspect = w / h;
      this.cam.updateProjectionMatrix();
    }

    // ---------- level ----------
    world() {
      const s = this.scene = new THREE.Scene();
      const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        vertexShader: "varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader: "varying vec3 v; void main(){ float h = clamp(v.y*1.6, 0.0, 1.0); vec3 top = vec3(0.30,0.52,0.80); vec3 hor = vec3(0.98,0.86,0.70); gl_FragColor = vec4(mix(hor, top, pow(h,0.6)), 1.0); }",
      }));
      s.add(sky);
      s.fog = new THREE.Fog(0xf1d9bb, 45, 140);

      s.add(new THREE.HemisphereLight(0xcfe3ff, 0x8a6a4a, 0.65));
      const sun = new THREE.DirectionalLight(0xffe2b8, 1.9);
      sun.position.set(-22, 34, 12);
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.bias = -0.0004;
      Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 110 });
      sun.target.position.set(0, 0, -18);
      s.add(sun, sun.target);

      const tiles = canvasTex((g, w, h) => {
        noise(g, w, h, "#cdb291", 0.12);
        g.strokeStyle = "rgba(110,80,50,.35)"; g.lineWidth = 4;
        for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * w / 4, 0); g.lineTo(i * w / 4, h); g.stroke(); g.beginPath(); g.moveTo(0, i * h / 4); g.lineTo(w, i * h / 4); g.stroke(); }
      }, 512, 512, [30, 30]);
      const plaster = canvasTex((g, w, h) => noise(g, w, h, "#e2cba8", 0.09, 14000), 512, 512, [3, 3]);
      const plaster2 = canvasTex((g, w, h) => noise(g, w, h, "#d4b48c", 0.1, 14000), 512, 512, [3, 3]);
      const wood = canvasTex((g, w, h) => {
        noise(g, w, h, "#a8794a", 0.14, 6000);
        g.fillStyle = "rgba(70,40,15,.5)";
        for (let i = 1; i < 6; i++) g.fillRect(0, i * h / 6 - 3, w, 6);
        g.strokeStyle = "#5e3b1c"; g.lineWidth = 26; g.strokeRect(13, 13, w - 26, h - 26);
        g.beginPath(); g.moveTo(26, 26); g.lineTo(w - 26, h - 26); g.stroke();
      });
      const M = this.M = {
        floor: new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.92 }),
        wall: new THREE.MeshStandardMaterial({ map: plaster, roughness: 0.95 }),
        wall2: new THREE.MeshStandardMaterial({ map: plaster2, roughness: 0.95 }),
        trim: new THREE.MeshStandardMaterial({ color: 0x2c8b86, roughness: 0.6 }),
        dark: new THREE.MeshStandardMaterial({ color: 0x3a3330, roughness: 0.9 }),
        crate: new THREE.MeshStandardMaterial({ map: wood, roughness: 0.85 }),
        metal: new THREE.MeshStandardMaterial({ color: 0x6d747c, roughness: 0.45, metalness: 0.6 }),
      };
      const add = (geo, mat, x, y, z, ry = 0, shadow = true) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.rotation.y = ry;
        m.castShadow = shadow; m.receiveShadow = true;
        s.add(m);
        return m;
      };
      const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

      add(new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2), M.floor, 0, 0, -20, 0, false);

      const house = (x, z, w, h, d, ry, mat) => {
        add(box(w, h, d), mat, x, h / 2, z, ry);
        add(box(w + 0.6, 0.5, d + 0.6), M.wall, x, h + 0.25, z, ry);
        const n = Math.floor(w / 3.2);
        for (let i = 0; i < n; i++) {
          const off = -w / 2 + 1.6 + i * (w - 3.2) / Math.max(n - 1, 1);
          const wx = x + Math.cos(ry) * off + Math.sin(ry) * (d / 2 + 0.02), wz = z - Math.sin(ry) * off + Math.cos(ry) * (d / 2 + 0.02);
          for (let f = 0; f < Math.floor(h / 4); f++) {
            add(box(1.2, 1.8, 0.1), M.dark, wx, 2.6 + f * 4, wz, ry, false);
            add(box(1.6, 0.18, 0.35), M.trim, wx, 1.6 + f * 4, wz, ry, false);
          }
        }
      };
      house(-30, -42, 18, 12, 10, 0.35, M.wall);
      house(-8, -52, 16, 16, 10, 0.05, M.wall2);
      house(14, -50, 20, 10, 10, -0.12, M.wall);
      house(34, -36, 14, 14, 10, -0.6, M.wall2);
      house(-40, -18, 12, 9, 12, 1.2, M.wall2);
      house(42, -12, 12, 8, 12, -1.3, M.wall);

      add(box(1.6, 8, 1.6), M.wall2, -4.5, 4, -36);
      add(box(1.6, 8, 1.6), M.wall2, 4.5, 4, -36);
      add(box(10.6, 2, 1.8), M.wall2, 0, 9, -36);
      add(box(7.4, 6.6, 0.3), M.trim, 0, 3.3, -37);
      add(box(9, 1.4, 0.8), M.wall, -10, 0.7, -16, 0.2);
      add(box(7, 1.4, 0.8), M.wall, 11, 0.7, -14, -0.3);
      add(box(12, 3, 7), M.wall2, 16, 1.5, -26, -0.2);
      add(box(12.4, 0.3, 7.4), M.trim, 16, 3.1, -26, -0.2, false);
      for (let i = 0; i < 6; i++) add(box(3, 0.5, 0.9), M.wall, 8.6, 0.25 + i * 0.5, -23.5 - i * 0.9, -0.2);
      const crate = (x, z, k, ry) => add(box(k, k, k), M.crate, x, k / 2, z, ry);
      [[-14, -22, 2.2, 0.3], [-11.6, -23, 1.6, -0.2], [6, -30, 2.4, 0.1], [8.3, -29, 1.6, 0.5], [-20, -30, 2, 0], [22, -18, 1.8, 0.3], [-6, -12, 1.4, 0.4]]
        .forEach(([x, z, k, ry]) => crate(x, z, k, ry));
      add(box(1.6, 1.6, 1.6), M.crate, -13.8, 3, -22.2, 0.8);
      add(new THREE.CylinderGeometry(2.6, 2.8, 1, 24), M.wall2, -2, 0.5, -24);
      const tree = new THREE.Mesh(new THREE.IcosahedronGeometry(2.6, 1), new THREE.MeshStandardMaterial({ color: 0x5f8f4a, roughness: 0.9, flatShading: true }));
      tree.position.set(-2, 5.2, -24); tree.castShadow = true; s.add(tree);
      add(new THREE.CylinderGeometry(0.25, 0.35, 4, 8), M.dark, -2, 2.6, -24);
      add(box(30, 3.3, 6), M.wall, 0, 1.65, 1.2, 0, false);
      add(box(30, 0.18, 0.4), M.trim, 0, 3.39, -1.8, 0, false);

      this.mats = {
        body: new THREE.MeshStandardMaterial({ color: 0x23262d, roughness: 0.45, metalness: 0.25 }),
        cloth: new THREE.MeshStandardMaterial({ color: 0x3a4250, roughness: 0.8 }),
        skin: new THREE.MeshStandardMaterial({ color: 0x2b2f37, roughness: 0.4, metalness: 0.4 }),
        glow: new THREE.MeshStandardMaterial({ color: 0xff4655, emissive: 0xff4655, emissiveIntensity: 1.6 }),
        outline: new THREE.MeshBasicMaterial({ color: 0xff3b4e, side: THREE.BackSide }),
      };

      const flashT = canvasTex((g, w, h) => {
        const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        gr.addColorStop(0, "rgba(255,255,230,1)"); gr.addColorStop(0.25, "rgba(255,210,120,.9)"); gr.addColorStop(1, "rgba(255,140,40,0)");
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      }, 128, 128);
      this.flashMat = new THREE.SpriteMaterial({ map: flashT, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    }

    gun() {
      const g = this.gunG = new THREE.Group();
      const dark = new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.4, metalness: 0.55 });
      const mid = new THREE.MeshStandardMaterial({ color: 0x4a5059, roughness: 0.5, metalness: 0.4 });
      const accent = new THREE.MeshStandardMaterial({ color: 0x2c8b86, roughness: 0.5, metalness: 0.2 });
      const hand = new THREE.MeshStandardMaterial({ color: 0x2f3138, roughness: 0.7 });
      const part = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m; };
      part(new THREE.BoxGeometry(0.09, 0.11, 0.55), dark, 0, 0, 0);
      part(new THREE.BoxGeometry(0.092, 0.012, 0.4), accent, 0, 0.056, -0.03);
      part(new THREE.BoxGeometry(0.08, 0.03, 0.42), mid, 0, 0.07, -0.03);
      part(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 12).rotateX(Math.PI / 2), mid, 0, 0.015, -0.48);
      part(new THREE.CylinderGeometry(0.03, 0.03, 0.09, 12).rotateX(Math.PI / 2), dark, 0, 0.015, -0.7);
      part(new THREE.BoxGeometry(0.06, 0.2, 0.09), mid, 0, -0.14, -0.05, 0.25);
      part(new THREE.BoxGeometry(0.06, 0.16, 0.07), dark, 0, -0.12, 0.17, -0.3);
      part(new THREE.BoxGeometry(0.075, 0.09, 0.3), dark, 0, -0.02, 0.38);
      part(new THREE.BoxGeometry(0.05, 0.06, 0.12), mid, 0, 0.12, 0.02);
      part(new THREE.BoxGeometry(0.1, 0.09, 0.16), hand, 0.01, -0.07, -0.25);
      part(new THREE.BoxGeometry(0.11, 0.1, 0.13), hand, 0.02, -0.09, 0.14);
      this.flash = new THREE.Sprite(this.flashMat);
      this.flash.scale.setScalar(0.35);
      this.flash.position.set(0, 0.015, -0.8);
      this.flash.visible = false;
      g.add(this.flash);
      this.gunBase = new THREE.Vector3(0.27, -0.25, -0.66);
      g.scale.setScalar(0.62);
      g.position.copy(this.gunBase);
      g.rotation.y = 0.04;
      this.cam.add(g);
      this.cam.add(new THREE.PointLight(0xffffff, 0.35, 2));
      this.scene.add(this.cam);
    }

    enemy(t) {
      const grp = new THREE.Group(), k = t.r / 26 * 1.3, M = this.mats;
      const parts = [];
      const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x * k, y * k, z * k); m.scale.setScalar(k); m.castShadow = true; grp.add(m); parts.push(m); return m; };
      add(new THREE.CapsuleGeometry(0.12, 0.62, 4, 10), M.cloth, -0.14, 0.45, 0);
      add(new THREE.CapsuleGeometry(0.12, 0.62, 4, 10), M.cloth, 0.14, 0.45, 0);
      add(new THREE.BoxGeometry(0.62, 0.72, 0.34), M.body, 0, 1.28, 0);
      add(new THREE.BoxGeometry(0.66, 0.08, 0.36), M.glow, 0, 1.08, 0);
      add(new THREE.CapsuleGeometry(0.09, 0.55, 4, 10), M.body, -0.4, 1.25, 0.04);
      add(new THREE.CapsuleGeometry(0.09, 0.55, 4, 10), M.body, 0.4, 1.25, 0.04);
      add(new THREE.SphereGeometry(0.2, 20, 16), M.skin, 0, 1.86, 0);
      add(new THREE.BoxGeometry(0.3, 0.07, 0.1), M.glow, 0, 1.9, 0.16);
      add(new THREE.BoxGeometry(0.1, 0.1, 0.62), M.body, 0.3, 1.3, 0.3);
      parts.slice().forEach(p => {
        const o = new THREE.Mesh(p.geometry, M.outline);
        o.position.copy(p.position); o.scale.copy(p.scale).multiplyScalar(1.09);
        grp.add(o);
      });
      const chest = EYE.clone().add(dir(t.x, t.y).multiplyScalar(DIST));
      const feet = chest.y - CHEST * k;
      grp.position.set(chest.x, feet, chest.z);
      grp.lookAt(EYE.x, feet, EYE.z);
      const ph = Math.max(feet, 0.01);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(1.7, ph, 1.7), this.M.crate);
      pad.position.set(chest.x, ph / 2, chest.z);
      pad.rotation.y = grp.rotation.y;
      pad.castShadow = pad.receiveShadow = true;
      this.scene.add(grp, pad);
      return { grp, pad, born: performance.now(), dead: 0 };
    }

    // ---------- rounds ----------
    start(who, kind = "mimic", noise = 1) {
      this.clear();
      this.who = who;
      this.kind = kind;
      this.noise = noise;
      this.kills = [];
      this.ammo = 25;
      this.state = "play";
      this.t0 = performance.now();
      this.pos = { x: W / 2, y: H / 2 };
      this.rng = Judge.rand((Date.now() & 0xffff) + 3);
      this.wrap.querySelector(".feed").innerHTML = "";
      this.spawn(0);
      this.wrap.classList.toggle("botplay", who === "bot");
      this.hud();
    }

    clear() {
      if (this.foe) this.scene.remove(this.foe.grp, this.foe.pad);
      this.corpses.forEach(c => this.scene.remove(c.grp, c.pad));
      this.corpses = [];
      this.foe = null;
      this.plan = null;
      this.wrap.classList.remove("banned", "passed", "held", "botplay");
    }

    now() { return performance.now() - this.t0; }

    spawn(t) {
      this.target = Arena.newTarget(this.target || this.pos);
      this.foe = this.enemy(this.target);
      this.cur = [[t, this.pos.x, this.pos.y]];
      if (this.who === "bot") {
        const m = { fitts: Deck.D.fitts, dt: Deck.D.pool.length ? Deck.D.pool : (root.MODEL && root.MODEL.dt) };
        const pts = Judge.botMove([this.pos.x, this.pos.y], [this.target.x, this.target.y, this.target.r], this.kind, this.rng, this.noise, m);
        const delay = this.kind === "mimic" ? this.rng.uni(220, 380) : this.rng.uni(60, 120);
        this.plan = { start: t + delay, pts, i: 0, clickAt: null };
      }
    }

    pmove(e) {
      if (this.state !== "play" || this.who !== "human") return;
      const b = this.cv.getBoundingClientRect();
      const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const ev of list.length ? list : [e]) {
        const x = (ev.clientX - b.left) * W / b.width, y = (ev.clientY - b.top) * H / b.height;
        if (x < 0 || y < 0 || x > W || y > H) continue;
        this.pos = { x, y };
        this.cur.push([ev.timeStamp - this.t0, x, y]);
      }
    }

    pdown(e) {
      if (this.state !== "play" || this.who !== "human" || e.button !== 0) return;
      const b = this.cv.getBoundingClientRect();
      this.fire(e.timeStamp - this.t0, (e.clientX - b.left) * W / b.width, (e.clientY - b.top) * H / b.height);
    }

    shotFx(hit) {
      this.kick = performance.now();
      this.ammo = this.ammo > 1 ? this.ammo - 1 : 25;
      this.gunG.updateMatrixWorld(true);
      const from = new THREE.Vector3(0, 0.015, -0.8).applyMatrix4(this.gunG.matrixWorld);
      const to = EYE.clone().add(dir(this.pos.x, this.pos.y).multiplyScalar(hit ? DIST : 60));
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from, to]), new THREE.LineBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.9 }));
      this.scene.add(line);
      this.fx.push({ obj: line, at: performance.now(), life: 90 });
      if (hit) {
        const sp = new THREE.Sprite(this.flashMat.clone());
        sp.position.copy(to); sp.scale.setScalar(0.9);
        this.scene.add(sp);
        this.fx.push({ obj: sp, at: performance.now(), life: 140 });
      }
    }

    fire(t, x, y) {
      const g = this.target;
      const hit = Math.hypot(x - g.x, y - g.y) <= g.r;
      this.shotFx(hit);
      this.hud();
      if (!hit) return;
      const head = Math.hypot(x - g.x, y - g.y) <= g.r * 0.35;
      this.cur.push([t, x, y]);
      const f = Judge.features(this.cur);
      const sc = f ? this.score(f) : null;
      if (sc) this.kills.push({ pts: this.cur, f, sc, target: { ...g } });
      this.foe.dead = performance.now();
      this.corpses.push(this.foe);
      this.foe = null;
      this.feed(head, sc);
      this.hud(true);
      const v = this.verdict();
      if (v) { this.finish(v); return; }
      this.spawn(t);
    }

    verdict() { return Deck.verdict(this.kills, NEED); }

    finish(v) {
      this.state = v;
      this.plan = null;
      this.hud();
      setTimeout(() => {
        this.wrap.classList.add({ ban: "banned", pass: "passed", hold: "held" }[v]);
        if (this.onVerdict) this.onVerdict(v, this.kills);
      }, v === "ban" ? 450 : 200);
    }

    // ---------- HUD ----------
    feed(head, sc) {
      const f = this.wrap.querySelector(".feed");
      const el = document.createElement("div");
      el.className = "kf";
      el.innerHTML = `<b>${this.who === "bot" ? "PLAYER_02" : "나"}</b><svg viewBox="0 0 40 14" width="40" height="14"><path d="M2 5h24l4-3h8v6H26l-2 4h-4l1-4H2z" fill="currentColor"/></svg>` +
        (head ? '<svg viewBox="0 0 14 14" width="14" height="14"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="7" cy="7" r="1.6" fill="currentColor"/></svg>' : "") +
        `<span>표적 ${this.kills.length}</span>` + (sc ? `<em class="${cls(sc)}">${{ r: "양성", y: "경계", b: "정상" }[cls(sc)]}</em>` : "");
      f.prepend(el);
      while (f.children.length > 5) f.lastChild.remove();
      const kb = this.wrap.querySelector(".killbanner");
      kb.querySelector("b").textContent = this.kills.length;
      kb.classList.remove("on"); void kb.offsetWidth; kb.classList.add("on");
    }

    hud(flash) {
      const q = s => this.wrap.querySelector(s);
      const n = this.kills.length;
      const p = n ? Deck.mean(this.kills.map(k => k.sc.p)) : 0;
      q(".sc.b").textContent = n;
      q(".sc.r").textContent = Math.max(0, NEED - n);
      q(".mag").textContent = this.ammo ?? 25;
      q(".gauge i").style.width = (p * 100).toFixed(1) + "%";
      q(".gauge i").style.background = p >= 0.5 ? "#ff4655" : "#4fd1c5";
      q(".gp").textContent = n ? Math.round(p * 100) + "%" : "–";
      q(".shots").innerHTML = this.kills.map(k => `<i class="${cls(k.sc)}"></i>`).join("") + "<i></i>".repeat(Math.max(0, NEED - n));
      const pos = this.kills.filter(k => k.sc.s >= 0).length;
      const st = q(".status");
      st.textContent = { idle: "대기", play: n ? `양성 ${pos} / 4` : "검사 중", ban: "차단", pass: "정상", hold: "보류" }[this.state];
      st.className = "status " + (this.state === "ban" ? "r" : this.state === "pass" ? "b" : this.state === "hold" ? "y" : pos ? "warn" : "");
      if (flash) { const h = q(".hit"); h.classList.remove("on"); void h.offsetWidth; h.classList.add("on"); }
    }

    tick(now) {
      if (!this.cv.clientWidth) return;
      if (this.state === "play" && this.who === "bot" && this.plan) {
        const t = this.now(), P = this.plan;
        while (P.i < P.pts.length && P.start + P.pts[P.i][0] <= t) {
          const [dt, x, y] = P.pts[P.i++];
          this.pos = { x, y };
          this.cur.push([P.start + dt, x, y]);
        }
        if (P.i >= P.pts.length) {
          if (P.clickAt === null) P.clickAt = P.start + P.pts[P.pts.length - 1][0] + (this.kind === "mimic" ? this.rng.uni(50, 130) : this.rng.uni(5, 20));
          if (t >= P.clickAt) {
            let { x, y } = this.pos;
            if (Math.hypot(x - this.target.x, y - this.target.y) > this.target.r) ({ x, y } = this.target);
            this.fire(P.clickAt, x, y);
          }
        }
      }
      if (this.state === "play") {
        const left = Math.max(0, ROUND - this.now() / 1000);
        this.wrap.querySelector(".tm").textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, "0")}`;
      }

      const d = dir(this.pos.x, this.pos.y);
      const kick = this.kick ? Math.max(0, 1 - (now - this.kick) / 160) : 0;
      this.cam.position.copy(EYE);
      this.cam.lookAt(EYE.clone().add(d).add(new THREE.Vector3(0, kick * 0.02, 0)));
      const vel = d.clone().sub(this.lastDir || d);
      this.lastDir = d.clone();
      this.sway = (this.sway || new THREE.Vector2()).lerp(new THREE.Vector2(-vel.x * 6, vel.y * 6), 0.15);
      const bob = Math.sin(now / 520) * 0.004;
      this.gunG.position.set(this.gunBase.x + this.sway.x * 0.4, this.gunBase.y + bob + this.sway.y * 0.4, this.gunBase.z + kick * 0.07);
      this.gunG.rotation.x = kick * 0.12;
      this.flash.visible = kick > 0.7;
      this.flash.material.rotation = now;
      if (this.state === "ban") {
        const sh = Math.max(0, 1 - (now - (this.banAt || (this.banAt = now))) / 700);
        this.cam.rotation.z += Math.sin(now * 0.09) * 0.02 * sh;
      } else this.banAt = 0;

      if (this.foe) {
        const u = Math.min(1, (now - this.foe.born) / 260);
        this.foe.grp.scale.setScalar(Math.max(0.001, 1 - (1 - u) ** 3));
      }
      this.corpses = this.corpses.filter(c => {
        const u = (now - c.dead) / 800;
        if (u >= 1) { this.scene.remove(c.grp, c.pad); return false; }
        c.grp.rotateX(-0.06 * Math.max(0, 1 - u * 1.6));
        c.grp.scale.setScalar(Math.max(0.001, 1 - Math.max(0, u - 0.55) * 2.2));
        return true;
      });
      this.fx = this.fx.filter(f => {
        const u = (now - f.at) / f.life;
        if (u >= 1) { this.scene.remove(f.obj); return false; }
        f.obj.material.opacity = 1 - u;
        return true;
      });
      this.renderer.render(this.scene, this.cam);
    }
  }

  root.FPS = FPS;
  root.FPS.NEED = NEED;
})(window);
