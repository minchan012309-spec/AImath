// 한 번의 움직임을 퍼셉트론이 판정하는 과정을 3D로 재생한다.
// render(t)는 t초 시점의 화면을 처음부터 다시 계산하므로 아무 지점으로나 넘겨도 된다.
(function (root) {
  const NAMES = { eff: "경로 효율", peak: "최고속도 시점", subs: "보정 횟수", wobble: "방향 떨림", jerk: "속도 변화" };
  const UNIT = { eff: "", peak: "", subs: "번", wobble: "°", jerk: "" };
  const DIG = { eff: 3, peak: 2, subs: 0, wobble: 1, jerk: 2 };
  const SUB = "₁₂₃₄₅₆";
  const C = { ink: 0x15171a, blue: 0x1e6bff, red: 0xff3b4e, yellow: 0xffd23f, paper: 0xf4f5f7, grey: 0xc9cdd2 };
  const NX = 34, SX = NX + 11;
  const END = 31;

  const CHAPTERS = [
    [0, "궤적"], [6, "특징 추출"], [13.2, "표준화"], [16.6, "가중합"], [24.2, "판정"],
  ];

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const seg = (t, a, b) => clamp((t - a) / (b - a));
  const ease = u => u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
  const back = u => { const c = 1.7; return 1 + (c + 1) * (u - 1) ** 3 + c * (u - 1) ** 2; };
  const lerp = (a, b, u) => a + (b - a) * u;
  const sgn = (v, d = 2) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(d);

  let el, renderer, scene, cam, raf = 0;
  let E = null, M = null, objs = null, labels = [];
  let t = 0, playing = false, last = 0, onEnd = null, stopAt = null;
  const BEATS = [2.9, 6, 7.4, 8.8, 10.2, 11.6, 13.2, 16.6, 17.6, 18.45, 19.4, 20.35, 21.3, 22.25, 23.2, 24.2, 25.2, 27.7, END];

  // ---------- setup ----------
  function init(stage) {
    el = stage;
    const canvas = el.querySelector("canvas");
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    cam = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 400);
    new ResizeObserver(resize).observe(el);
    resize();
  }

  function resize() {
    if (!renderer) return;
    const w = el.clientWidth, h = el.clientHeight;
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    draw();
  }

  function std(color, o = {}) {
    return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.38, metalness: 0.05 }, o));
  }

  function label(cls, html) {
    const d = document.createElement("div");
    d.className = "lbl " + cls;
    d.innerHTML = html;
    el.querySelector(".labels").appendChild(d);
    const L = { d, pos: new THREE.Vector3(), o: 0 };
    labels.push(L);
    return L;
  }

  // ---------- build the world for one movement ----------
  function build(entry, model) {
    E = entry; M = model;
    labels.forEach(L => L.d.remove());
    labels = [];
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xe7eaee);
    scene.fog = new THREE.Fog(0xe7eaee, 45, 95);

    scene.add(new THREE.HemisphereLight(0xffffff, 0xc9ced6, 0.7));
    const sun = new THREE.DirectionalLight(0xffffff, 1.15);
    sun.position.set(-8, 18, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -30, right: 60, top: 20, bottom: -20, near: 1, far: 70 });
    sun.shadow.radius = 4;
    scene.add(sun, sun.target);
    sun.target.position.set(15, 0, 0);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), std(0xe9ecf0, { roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    floor.receiveShadow = true;
    scene.add(floor);

    const f = E.f, pts = E.pts, tg = E.target;
    // fit the movement into ~9 world units
    const xs = pts.map(p => p[1]).concat(tg.x), ys = pts.map(p => p[2]).concat(tg.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const k = 9 / Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 200);
    const W = (x, y, h = 0) => new THREE.Vector3((x - cx) * k, h, (y - cy) * k);
    const t0 = pts[0][0], T = pts[pts.length - 1][0] - t0 || 1;
    const HMAX = 4.2;

    // screen pad
    const pad = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.12, 8), std(0xffffff, { roughness: 0.6 }));
    pad.position.y = -0.06;
    pad.receiveShadow = true;
    scene.add(pad);
    const grid = new THREE.GridHelper(11, 22, 0xe3e6ea, 0xeceef1);
    grid.scale.z = 8 / 11;
    grid.position.y = 0.005;
    scene.add(grid);

    // target
    const tgt = new THREE.Group();
    [[1, C.red, 0.03], [0.64, 0xffffff, 0.04], [0.3, C.red, 0.05]].forEach(([r, c, h]) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(tg.r * k * r, tg.r * k * r, h, 48), std(c, { roughness: 0.5 }));
      m.position.y = h / 2;
      tgt.add(m);
    });
    tgt.position.copy(W(tg.x, tg.y));
    scene.add(tgt);

    // path: floor version and lifted version with identical topology → morph by lerp
    const flat = pts.map(p => W(p[1], p[2], 0.08));
    const lift = pts.map(p => W(p[1], p[2], 0.08 + (p[0] - t0) / T * HMAX));
    const segs = Math.min(600, Math.max(60, pts.length * 3));
    const tubeA = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(flat), segs, 0.045, 8);
    const tubeB = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lift), segs, 0.045, 8);
    const tube = new THREE.Mesh(tubeA.clone(), std(C.ink, { roughness: 0.3 }));
    tube.castShadow = true;
    scene.add(tube);

    const dot = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 14, 10), std(C.blue, { roughness: 0.25 }), pts.length);
    dot.castShadow = true;
    scene.add(dot);

    const drops = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: C.blue, transparent: true, opacity: 0 }));
    const dp = [];
    lift.forEach((p, i) => { if (i % 2 === 0) dp.push(p.x, p.y, p.z, p.x, 0.02, p.z); });
    drops.geometry.setAttribute("position", new THREE.Float32BufferAttribute(dp, 3));
    scene.add(drops);

    // straight line for path efficiency
    const a0 = flat[0], a1 = flat[flat.length - 1];
    const chord = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 8), std(C.yellow, { emissive: 0x6b5200, roughness: 0.4 }));
    scene.add(chord);

    // speed columns on the resampled grid
    const n = f.speed.length, vmax = Math.max(...f.speed) || 1;
    const cols = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), std(0xffffff, { roughness: 0.35 }), n);
    cols.castShadow = true;
    const colPos = [];
    for (let i = 0; i < n; i++) colPos.push(W((f.gx[i] + f.gx[i + 1]) / 2, (f.gy[i] + f.gy[i + 1]) / 2));
    const peakIx = f.speed.indexOf(vmax);
    const base = new THREE.Color(0xffffff), hot = new THREE.Color(C.yellow);
    for (let i = 0; i < n; i++) cols.setColorAt(i, i === peakIx ? hot : base);
    scene.add(cols);

    const rings = f.peaks.map(i => {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 10, 40), std(C.red, { emissive: 0x550010 }));
      r.rotation.x = Math.PI / 2;
      r.userData.i = i;
      scene.add(r);
      return r;
    });

    // heading arrows
    const step = Math.max(1, Math.floor(n / 26));
    const arrowIx = [];
    for (let i = 1; i < n; i += step) arrowIx.push(i);
    const arrows = new THREE.InstancedMesh(new THREE.ConeGeometry(0.09, 0.32, 12).rotateZ(-Math.PI / 2), std(C.blue, { roughness: 0.3 }), arrowIx.length);
    scene.add(arrows);

    // ---------- neuron ----------
    const z = M.feats.map((key, i) => (f[key] - M.mu[i]) / M.sd[i]);
    const ins = M.feats.map((key, i) => ({ key, z: z[i], w: M.w[i] })).concat([{ key: "bias", z: 1, w: M.b }]);
    const sig = new THREE.Vector3(NX + 4.5, 3.65, 0);
    const wmax = Math.max(...ins.map(o => Math.abs(o.w)));
    ins.forEach((o, i) => {
      o.p = new THREE.Vector3(NX - 5, 0.9 + (5 - i) * 1.1, 0);
      o.ball = new THREE.Mesh(new THREE.SphereGeometry(0.42, 40, 28), std(o.key === "bias" ? 0xe6e8ec : 0xffffff, { roughness: 0.22 }));
      o.ball.position.copy(o.p);
      o.ball.castShadow = true;
      scene.add(o.ball);
      const dir = sig.clone().sub(o.p), len = dir.length() - 0.95 - 0.45;
      const r = 0.025 + 0.09 * Math.abs(o.w) / wmax;
      o.edge = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 14).translate(0, 0.5, 0), std(o.w >= 0 ? C.red : C.blue, { roughness: 0.3, transparent: true }));
      o.edge.position.copy(o.p.clone().add(dir.clone().setLength(0.45)));
      o.edge.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      o.len = len;
      o.edge.castShadow = true;
      scene.add(o.edge);
      o.spark = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 14), new THREE.MeshBasicMaterial({ color: o.w >= 0 ? 0xff7d8a : 0x6e9dff }));
      scene.add(o.spark);
      o.from = o.edge.position.clone();
      o.dir = dir.clone().normalize();
      const nm = o.key === "bias" ? "편향" : NAMES[o.key];
      o.L = label("in", `<small>${o.key === "bias" ? "b" : "x" + SUB[i]} ${nm}</small><b></b>`);
      o.L.pos.copy(o.p).add(new THREE.Vector3(-0.65, 0, 0));
      o.W = label("w " + (o.w >= 0 ? "pos" : "neg"), `<span>${o.key === "bias" ? "b" : "w" + SUB[i]} ${sgn(o.w)}</span><em></em>`);
      o.W.pos.copy(o.p).add(dir.clone().multiplyScalar(0.36)).add(new THREE.Vector3(0, 0.32, 0));
    });
    const sum = new THREE.Mesh(new THREE.SphereGeometry(0.95, 56, 40), std(C.ink, { roughness: 0.18, metalness: 0.2 }));
    sum.position.copy(sig);
    sum.castShadow = true;
    scene.add(sum);
    const sumL = label("sum", "<i>Σ</i>");
    sumL.pos.copy(sig);
    const sL = label("s", "");
    sL.pos.copy(sig).add(new THREE.Vector3(0, -1.55, 0));
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.75, sig.y - 0.95, 32), std(0xffffff, { roughness: 0.5 }));
    ped.position.set(sig.x, (sig.y - 0.95) / 2, 0);
    ped.castShadow = ped.receiveShadow = true;
    scene.add(ped);

    // ---------- step function ----------
    const s = E.sc.s, R = Math.max(6, Math.ceil(Math.abs(s) * 1.3));
    const AX = v => SX + clamp(v, -R, R) / R * 5;
    const H1 = 2.2;
    const slab0 = new THREE.Mesh(new THREE.BoxGeometry(5, 0.3, 3), std(0x7ea6ff, { roughness: 0.5 }));
    slab0.position.set(SX - 2.5, 0.15, 0);
    const slab1 = new THREE.Mesh(new THREE.BoxGeometry(5, H1 + 0.3, 3), std(0xff8d9b, { roughness: 0.5 }));
    slab1.position.set(SX + 2.5, (H1 + 0.3) / 2, 0);
    [slab0, slab1].forEach(m => { m.castShadow = m.receiveShadow = true; scene.add(m); });
    const strip0 = new THREE.Mesh(new THREE.BoxGeometry(5, 0.02, 0.18), std(C.blue, { emissive: 0x0a2a70 }));
    strip0.position.set(SX - 2.5, 0.31, 1.35);
    const strip1 = new THREE.Mesh(new THREE.BoxGeometry(5, 0.02, 0.18), std(C.red, { emissive: 0x6a0010 }));
    strip1.position.set(SX + 2.5, H1 + 0.31, 1.35);
    scene.add(strip0, strip1);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.36, 40, 28), std(C.yellow, { roughness: 0.2, emissive: 0x3a2a00 }));
    ball.castShadow = true;
    scene.add(ball);
    const bot = s >= 0;
    const land = new THREE.Vector3(AX(s), (bot ? H1 + 0.3 : 0.3) + 0.36, 0);
    const stepLs = [
      [label("ax", "s = 0"), new THREE.Vector3(SX, -0.05, 1.9)],
      [label("ax", "−" + R), new THREE.Vector3(SX - 5, -0.05, 1.9)],
      [label("ax", "+" + R), new THREE.Vector3(SX + 5, -0.05, 1.9)],
      [label("lv blue", "출력 0 · 사람"), new THREE.Vector3(SX - 2.5, 0.35, 1.7)],
      [label("lv red", "출력 1 · 봇"), new THREE.Vector3(SX + 2.5, H1 + 0.35, 1.7)],
    ];
    stepLs.forEach(([L, p]) => L.pos.copy(p));
    const ballL = label("s ball", `s = ${sgn(s)}`);

    const startL = label("mark", "출발");
    startL.pos.copy(flat[0]).add(new THREE.Vector3(0, 0.35, 0));
    const tgtL = label("mark red", "표적");
    tgtL.pos.copy(tgt.position).add(new THREE.Vector3(0, 0.35, 0));
    const timeL = label("mark", `${Math.round(T)} ms`);

    objs = { tubeA, tubeB, tube, dot, drops, flat, lift, chord, a0, a1, cols, colPos, n, vmax, peakIx, rings,
      arrows, arrowIx, ins, sum, sumL, sL, ped, slab0, slab1, strip0, strip1, ball, land, ballL, stepLs, AX, bot,
      startL, tgtL, timeL, tgt, T, t0, pts, sig, H1 };
    chips();
    seek(0);
  }

  // ---------- feature chips (HTML) ----------
  function chips() {
    const box = el.querySelector(".chips");
    const f = E.f;
    const say = {
      eff: "직선 거리 ÷ 실제 이동 거리 (1 = 직선)",
      peak: "최고속도가 나온 시점 (0~1)",
      subs: "속도 봉우리 수",
      wobble: "10 ms 간격 진행 방향 변화의 표준편차",
      jerk: "가속도 변화의 크기",
    };
    box.innerHTML = M.feats.map((k, i) => `<div class="chip" data-i="${i}"><small>x${SUB[i]} ${NAMES[k]}</small><b>${f[k].toFixed(DIG[k])}${UNIT[k]}</b><p>${say[k]}</p></div>`).join("");
  }

  // ---------- timeline ----------
  const CAPTIONS = [
    [0, 2.9, "입력: 마우스 위치 기록 · 점 하나 = (시간, x, y)"],
    [2.9, 6, "시간 축을 세로로 · 점 간격이 넓은 구간 = 빠른 이동"],
    [6, 7.4, "x₁ 경로 효율 = 직선 거리 ÷ 실제 이동 거리"],
    [7.4, 8.8, "x₂ 최고속도 시점: 속도 기둥 중 최댓값(노랑)의 위치"],
    [8.8, 10.2, "x₃ 보정 횟수 = 속도 봉우리 수"],
    [10.2, 11.6, "x₄ 방향 떨림 = 진행 방향 변화의 표준편차"],
    [11.6, 13.2, "x₅ 속도 변화 = 가속도가 바뀐 정도"],
    [13.2, 16.6, "표준화 z = (x − 평균) ÷ 표준편차"],
    [16.6, 17.6, "선 굵기 = |w| · 빨강 w > 0 (봇 쪽) · 파랑 w < 0 (사람 쪽)"],
    [17.6, 23.6, "가중합 s = w₁z₁ + w₂z₂ + … + w₅z₅ + b"],
    [23.6, 26.6, "계단 함수: s ≥ 0 → 1(봇), s < 0 → 0(사람)"],
    [26.6, END + 1, ""],
  ];

  const KEYS = [
    [0, [0, 12.5, 2.2], [0, 0, 0.2]],
    [2.6, [0, 11.5, 4.2], [0, 0.3, 0.2]],
    [4.9, [-8.5, 6.2, 9], [0, 1.8, 0]],
    [6.4, [0.5, 10, 7.5], [0, 0, 0.4]],
    [12.8, [2.2, 8.4, 8.2], [0, 0.4, 0.3]],
    [14.6, [NX - 0.8, 4.2, 16], [NX - 0.6, 3.5, 0]],
    [23, [NX - 0.3, 4.4, 15.2], [NX - 0.3, 3.4, 0]],
    [25, [SX - 0.5, 6.4, 14.5], [SX, 1.6, 0]],
    [END, [SX + 0.6, 5.2, 13], [SX + 0.4, 1.4, 0]],
  ];

  function camAt(t) {
    let i = 0;
    while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++;
    const [ta, pa, la] = KEYS[i], [tb, pb, lb] = KEYS[i + 1];
    const u = ease(seg(t, ta, tb));
    const drift = Math.sin(t * 0.35) * 0.25;
    cam.position.set(lerp(pa[0], pb[0], u) + drift, lerp(pa[1], pb[1], u), lerp(pa[2], pb[2], u));
    cam.lookAt(lerp(la[0], lb[0], u), lerp(la[1], lb[1], u), lerp(la[2], lb[2], u));
  }

  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3();

  function render(t) {
    const o = objs, f = E.f, N = o.pts.length;
    camAt(t);

    // 1. points appear, then rise with time
    const appear = seg(t, 0.4, 2.7), rise = ease(seg(t, 3, 5)) * (1 - ease(seg(t, 6, 6.6)));
    const shown = appear * N;
    for (let i = 0; i < N; i++) {
      const a = clamp(shown - i, 0, 1);
      tmpP.lerpVectors(o.flat[i], o.lift[i], rise);
      const sc = back(a) * (1 - 0.6 * seg(t, 6.4, 7)) * (1 - seg(t, 13, 13.6));
      tmpS.setScalar(Math.max(sc, 0.0001));
      tmpM.compose(tmpP, tmpQ.identity(), tmpS);
      o.dot.setMatrixAt(i, tmpM);
    }
    o.dot.instanceMatrix.needsUpdate = true;

    const A = o.tubeA.attributes.position.array, B = o.tubeB.attributes.position.array, P = o.tube.geometry.attributes.position.array;
    for (let i = 0; i < P.length; i++) P[i] = A[i] + (B[i] - A[i]) * rise;
    o.tube.geometry.attributes.position.needsUpdate = true;
    o.tube.geometry.computeBoundingSphere();
    const idx = o.tube.geometry.index.count;
    o.tube.geometry.setDrawRange(0, Math.floor(idx * appear / 6) * 6);
    o.tube.visible = t < 13.6;
    o.drops.material.opacity = 0.35 * rise;
    o.tgt.scale.setScalar(Math.max(back(seg(t, 0.1, 0.6)) * (1 - seg(t, 13, 13.6)), 0.0001));

    // 2. features
    const ch = ease(seg(t, 6.2, 6.9)) * (1 - seg(t, 13, 13.4));
    if (ch > 0) {
      const d = o.a1.clone().sub(o.a0);
      o.chord.visible = true;
      o.chord.scale.set(1, d.length() * ch, 1);
      o.chord.position.copy(o.a0).add(d.clone().multiplyScalar(ch / 2)).setY(0.08);
      o.chord.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    } else o.chord.visible = false;

    const grow = ease(seg(t, 7.4, 8.3)) * (1 - ease(seg(t, 13, 13.5)));
    const jolt = seg(t, 11.6, 13.2);
    for (let i = 0; i < o.n; i++) {
      const h = Math.max(f.speed[i] / o.vmax * 2.6 * clamp(grow * 1.4 - i / o.n * 0.4), 0.0001);
      let hh = h;
      if (jolt > 0 && jolt < 1 && i > 1) {
        const acc = Math.abs(f.speed[i] - 2 * f.speed[i - 1] + f.speed[i - 2]) / o.vmax;
        hh = h + Math.sin(jolt * Math.PI) * acc * 6;
      }
      tmpP.copy(o.colPos[i]).setY(hh / 2);
      tmpS.set(0.16, hh, 0.16);
      tmpM.compose(tmpP, tmpQ.identity(), tmpS);
      o.cols.setMatrixAt(i, tmpM);
    }
    o.cols.instanceMatrix.needsUpdate = true;
    o.cols.visible = grow > 0.001;

    const ringOn = ease(seg(t, 8.9, 9.5)) * (1 - seg(t, 13, 13.4));
    o.rings.forEach((r, j) => {
      const i = r.userData.i;
      const hgt = f.speed[i] / o.vmax * 2.6;
      r.position.copy(o.colPos[i]).setY(hgt + 0.25 + Math.sin(t * 5 + j) * 0.06);
      r.scale.setScalar(Math.max(back(clamp(ringOn * 1.6 - j * 0.25)), 0.0001));
    });

    const arr = ease(seg(t, 10.2, 10.9)) * (1 - seg(t, 13, 13.4));
    o.arrowIx.forEach((i, j) => {
      const dx = f.gx[i + 1] - f.gx[i], dy = f.gy[i + 1] - f.gy[i];
      const ang = -Math.atan2(dy, dx) + Math.sin(t * 9 + j) * 0.12 * seg(t, 10.6, 11);
      tmpQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang);
      tmpP.copy(o.colPos[i]).setY(0.35 + 0.1 * Math.sin(t * 3 + j * 0.6));
      tmpS.setScalar(Math.max(back(clamp(arr * 1.5 - j / o.arrowIx.length * 0.5)), 0.0001));
      tmpM.compose(tmpP, tmpQ, tmpS);
      o.arrows.setMatrixAt(j, tmpM);
    });
    o.arrows.instanceMatrix.needsUpdate = true;
    o.arrows.visible = arr > 0.001;

    el.querySelectorAll(".chip").forEach(c => {
      const i = +c.dataset.i;
      const on = ease(seg(t, 6.3 + i * 1.4, 6.9 + i * 1.4));
      const off = ease(seg(t, 13.2 + i * 0.12, 13.9 + i * 0.12));
      c.style.opacity = on * (1 - off);
      c.style.transform = `translate(${(1 - on) * 40 - off * 380}px, ${off * -20}px) scale(${1 - off * 0.4})`;
      c.classList.toggle("now", t >= 6 + i * 1.4 && t < 7.4 + i * 1.4);
    });

    // 3. standardise + 4. weighted sum
    let s = 0, done = 0;
    o.ins.forEach((q, i) => {
      const pop = back(seg(t, 13.4 + i * 0.12, 14.2 + i * 0.12));
      const zs = 0.65 + 0.35 * clamp(Math.abs(q.z) / 2, 0, 1.4);
      const morph = ease(seg(t, 14.8, 16.2));
      q.ball.scale.setScalar(Math.max(pop * lerp(1, zs, morph), 0.0001));
      const xv = q.key === "bias" ? 1 : E.f[q.key];
      const shownV = q.key === "bias" ? "1" : morph < 0.02 ? xv.toFixed(DIG[q.key]) : sgn(lerp(xv, q.z, morph), 2);
      q.L.d.querySelector("b").textContent = (q.key !== "bias" && morph > 0.02 ? "z = " : q.key === "bias" ? "" : "x = ") + shownV;
      q.L.o = pop > 0.05 ? clamp(pop) : 0;

      const g = ease(seg(t, 16.7 + i * 0.1, 17.5 + i * 0.1));
      q.edge.scale.set(1, Math.max(q.len * g, 0.0001), 1);
      q.W.o = g > 0.5 && t < 24.5 ? 1 : 0;

      const ta = 17.7 + i * 0.95, tb = ta + 0.75;
      const u = seg(t, ta, tb);
      q.spark.visible = u > 0 && u < 1;
      q.spark.position.copy(q.from).add(q.dir.clone().multiplyScalar(q.len * ease(u)));
      q.spark.scale.setScalar(1 + 0.3 * Math.sin(u * Math.PI));
      const prod = q.w * q.z;
      q.W.d.querySelector("em").textContent = t >= tb ? `× ${sgn(q.z)} = ${sgn(prod)}` : "";
      q.W.d.classList.toggle("lit", t >= ta && t < tb + 0.6);
      if (t >= tb) { s += prod; done++; }
      q.edge.material.opacity = t >= ta - 0.1 && t < tb + 0.6 ? 1 : t > 17.6 && t < 24 ? 0.45 : 1;
    });
    const pulse = done ? Math.exp(-Math.min(...o.ins.map((q, i) => Math.abs(t - (18.45 + i * 0.95)))) * 8) : 0;
    o.sum.scale.setScalar(Math.max(back(seg(t, 13.6, 14.4)) * (1 + 0.12 * pulse), 0.0001));
    o.ped.scale.set(1, Math.max(ease(seg(t, 13.4, 14)), 0.0001), 1);
    o.ped.position.y = (o.sig.y - 0.95) / 2 * o.ped.scale.y;
    o.sumL.o = seg(t, 14, 14.4);
    o.sL.o = t > 17.5 ? 1 : 0;
    o.sL.d.innerHTML = done ? `s = <b>${sgn(s)}</b><small>${done}/${o.ins.length}개 더함</small>` : `s = <b>0</b>`;

    // 5. step
    const slabs = ease(seg(t, 23.8, 24.8));
    o.slab0.scale.set(1, Math.max(slabs, 0.0001), 1);
    o.slab0.position.y = 0.15 * slabs;
    o.slab1.scale.set(1, Math.max(slabs, 0.0001), 1);
    o.slab1.position.y = (o.H1 + 0.3) / 2 * slabs;
    o.strip0.visible = o.strip1.visible = slabs > 0.95;
    o.strip0.position.y = 0.31; o.strip1.position.y = o.H1 + 0.31;
    o.stepLs.forEach(([L]) => L.o = seg(t, 24.6, 25.1));

    const fly = seg(t, 25.2, 26.6);
    if (fly > 0) {
      o.ball.visible = true;
      const from = o.sig.clone(), to = o.land;
      const top = Math.max(from.y, to.y) + 3;
      const u = ease(fly);
      o.ball.position.set(lerp(from.x, to.x, u), lerp(from.y, to.y, u) + Math.sin(u * Math.PI) * (top - Math.max(from.y, to.y)) + Math.abs(Math.sin(seg(t, 26.6, 27.4) * Math.PI * 2)) * 0.4 * (1 - seg(t, 26.6, 27.4)), 0);
      o.ball.scale.setScalar(back(seg(t, 25.2, 25.6)));
      o.ballL.pos.copy(o.ball.position).add(new THREE.Vector3(0, 0.8, 0));
      o.ballL.o = 1;
    } else { o.ball.visible = false; o.ballL.o = 0; }
    const glow = seg(t, 26.6, 27.2);
    const lit = o.bot ? o.slab1 : o.slab0;
    [o.slab0, o.slab1].forEach(m => m.material.emissive.setHex(0x000000));
    if (glow > 0) lit.material.emissive.setRGB(...(o.bot ? [0.45 * glow, 0.02, 0.05] : [0.02, 0.12 * glow, 0.5 * glow]));

    o.startL.o = seg(t, 0.4, 0.8) * (1 - seg(t, 5.5, 6));
    o.tgtL.o = seg(t, 0.4, 0.8) * (1 - seg(t, 5.5, 6));
    o.timeL.pos.copy(o.lift[o.lift.length - 1]).add(new THREE.Vector3(0, 0.45, 0));
    o.timeL.o = seg(t, 4.6, 5) * (1 - seg(t, 5.8, 6.2));

    // overlays
    const v = el.querySelector(".verdict");
    const vu = seg(t, 27, 27.7);
    v.style.opacity = vu;
    v.style.transform = `translateY(${(1 - ease(vu)) * 24}px)`;
    const cap = CAPTIONS.find(c => t >= c[0] && t < c[1]) || CAPTIONS[CAPTIONS.length - 1];
    const capEl = el.querySelector(".caption");
    if (capEl.dataset.txt !== cap[2]) { capEl.dataset.txt = cap[2]; capEl.textContent = cap[2]; capEl.classList.remove("in"); void capEl.offsetWidth; capEl.classList.add("in"); }
    capEl.classList.toggle("hidden", !cap[2]);
    let ci = 0;
    CHAPTERS.forEach((c, i) => { if (t >= c[0]) ci = i; });
    el.querySelector(".chapter").innerHTML = `<b>${ci + 1}</b><span>${CHAPTERS[ci][1]}</span>`;

    draw();
  }

  function draw() {
    if (!scene) return;
    renderer.render(scene, cam);
    const w = el.clientWidth, h = el.clientHeight;
    const v = new THREE.Vector3();
    labels.forEach(L => {
      v.copy(L.pos).project(cam);
      const vis = L.o > 0.01 && v.z < 1;
      L.d.style.opacity = vis ? L.o : 0;
      if (vis) L.d.style.transform = `translate(${(v.x + 1) / 2 * w}px, ${(1 - v.y) / 2 * h}px) translate(-50%, -50%)`;
    });
  }

  // ---------- playback ----------
  function frame(now) {
    raf = 0;
    if (!playing) return;
    t = Math.min(stopAt ?? END, t + Math.min((now - last) / 1000, 0.05));
    last = now;
    render(t);
    if (onTick) onTick(t);
    if (stopAt !== null && t >= stopAt) { playing = false; stopAt = null; if (onEnd) onEnd(); return; }
    if (t >= END) { playing = false; if (onEnd) onEnd(); return; }
    raf = requestAnimationFrame(frame);
  }
  let onTick = null;

  function play() {
    if (!E) return;
    if (t >= END) t = 0;
    playing = true;
    last = performance.now();
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function pause() { playing = false; stopAt = null; }
  function step() {
    if (!E) return false;
    if (t >= END - 0.01) return false;
    stopAt = BEATS.find(b => b > t + 0.05) ?? END;
    playing = true;
    last = performance.now();
    if (!raf) raf = requestAnimationFrame(frame);
    return true;
  }
  function seek(x) { t = clamp(x, 0, END); if (E) render(t); if (onTick) onTick(t); }

  function verdict(entry) {
    const bot = entry.sc.s >= 0;
    return `<b class="${bot ? "r" : "b"}">${bot ? "봇" : "사람"}</b><span>s = ${sgn(entry.sc.s)} ${bot ? "≥" : "<"} 0 &nbsp;→&nbsp; 출력 ${bot ? 1 : 0}</span><small>봇 점수 (s + 1) ÷ 2 = ${Math.round(entry.sc.p * 100)}%</small>`;
  }

  root.Theater = {
    END, CHAPTERS,
    init,
    load(entry, model) { pause(); build(entry, model); el.querySelector(".verdict").innerHTML = verdict(entry); },
    play, pause, seek, resize, step, BEATS,
    get time() { return t; }, get playing() { return playing; },
    set onTick(fn) { onTick = fn; }, set onEnd(fn) { onEnd = fn; },
  };
})(window);
