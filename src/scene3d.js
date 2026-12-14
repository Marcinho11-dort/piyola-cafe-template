// Piyola 3D: a glazed ceramic tea bowl (piyola) drawn entirely in code.
// Built into assets/piyola-3d.js with esbuild (see README). Exposes window.Piyola3D.mount().
import {
  WebGLRenderer, Scene, PerspectiveCamera, PMREMGenerator, Group, Mesh, LatheGeometry, Vector2,
  SplineCurve, MeshPhysicalMaterial, MeshBasicMaterial, CanvasTexture, SRGBColorSpace,
  ACESFilmicToneMapping, DoubleSide, RepeatWrapping, CircleGeometry, PlaneGeometry, Sprite,
  SpriteMaterial, DirectionalLight, IcosahedronGeometry, SphereGeometry, Timer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/* ---------- bowl profile: radius (x) and height (y), from the underside centre to the inner bottom ---------- */
const CTRL = [
  [0.00, 0.035], [0.30, 0.035], [0.40, 0.022], [0.43, 0.0], [0.47, 0.008], [0.49, 0.055], [0.52, 0.10],
  [0.66, 0.17], [0.80, 0.30], [0.90, 0.47], [0.96, 0.66], [0.99, 0.83], [1.00, 0.92], [0.988, 0.948],
  [0.962, 0.93], [0.955, 0.82], [0.91, 0.64], [0.83, 0.47], [0.71, 0.32], [0.53, 0.215], [0.30, 0.17], [0.00, 0.16],
];
const LIQUID_Y = 0.66;

function buildProfile(n) {
  const curve = new SplineCurve(CTRL.map(([x, y]) => new Vector2(x, y)));
  const pts = curve.getSpacedPoints(n);          // evenly spaced by arc length, so texture v = arc length
  for (const p of pts) p.x = Math.max(0, p.x);
  pts[0].x = 0; pts[pts.length - 1].x = 0;
  let rim = 0;
  pts.forEach((p, i) => { if (p.y > pts[rim].y) rim = i; });
  const first = (from, to, test) => { const s = from <= to ? 1 : -1; for (let i = from; i !== to; i += s) if (test(pts[i])) return i; return to; };
  const foot = first(rim, 0, p => p.y < 0.105);
  const rimStart = first(rim, 0, p => p.y < 0.875);
  const rimEnd = first(rim, pts.length - 1, p => p.y < 0.885);
  const bandEnd = first(rimEnd, pts.length - 1, p => p.y < 0.76);
  const bottom = first(bandEnd, pts.length - 1, p => p.y < 0.235);
  // inner wall radius at the liquid level
  let liquidR = 0.8;
  for (let i = rim; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (a.y >= LIQUID_Y && b.y < LIQUID_Y) { const t = (a.y - LIQUID_Y) / (a.y - b.y); liquidR = a.x + (b.x - a.x) * t; break; }
  }
  const minY = Math.min(...pts.map(p => p.y));
  const v = i => i / n;
  return { pts, minY, liquidR, marks: { foot: v(foot), rimStart: v(rimStart), rim: v(rim), rimEnd: v(rimEnd), bandEnd: v(bandEnd), bottom: v(bottom) } };
}

/* ---------- procedural glaze texture in the spirit of Rishtan ceramics (original pattern) ---------- */
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function paintBowl(canvas, marks, pal) {
  const W = canvas.width, H = canvas.height, g = canvas.getContext('2d');
  const Y = v => (1 - v) * H;                       // CanvasTexture is flipped: v = 0 is the canvas bottom
  const band = (v0, v1, fill) => { g.fillStyle = fill; g.fillRect(0, Y(v1), W, Y(v0) - Y(v1)); };
  const hline = (v, col, w) => { g.fillStyle = col; g.fillRect(0, Y(v) - w / 2, W, w); };
  const R = rng(7);

  g.clearRect(0, 0, W, H);
  band(0, 1, pal.glaze);

  // unglazed clay foot with a wavy glaze edge and speckles
  g.fillStyle = pal.clay;
  g.beginPath(); g.moveTo(0, H);
  for (let x = 0; x <= W; x += 16) g.lineTo(x, Y(marks.foot) + Math.sin(x / W * Math.PI * 14) * 5 + Math.sin(x / W * Math.PI * 38) * 2);
  g.lineTo(W, H); g.closePath(); g.fill();
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(90,50,30,${0.12 + R() * 0.2})`; g.fillRect(R() * W, Y(marks.foot * R()), 2, 2); }

  // outer wall: lines, a frieze of rosettes and pomegranates on a vine, a dotted collar under the rim
  const o0 = marks.foot, o1 = marks.rimStart, span = o1 - o0;
  hline(o0 + span * 0.06, pal.main, 7);
  hline(o0 + span * 0.10, pal.second, 4);
  const top0 = o1 - span * 0.13;
  band(top0, o1, pal.main);
  for (let k = 0; k < 64; k++) { g.fillStyle = pal.glaze; g.beginPath(); g.arc((k + 0.5) * W / 64, Y(top0 + span * 0.065), 5.5, 0, 7); g.fill(); }
  hline(top0 - span * 0.02, pal.second, 4);

  const midV = o0 + span * 0.5, N = 8, cell = W / N, my = Y(midV), mh = (Y(o0 + span * 0.16) - Y(top0 - span * 0.05));
  // vine
  g.strokeStyle = pal.second; g.lineWidth = 5; g.beginPath();
  for (let x = 0; x <= W; x += 4) { const y = my + Math.sin(x / cell * Math.PI) * mh * 0.32; x === 0 ? g.moveTo(x, y) : g.lineTo(x, y); }
  g.stroke();
  // leaves along the vine
  for (let k = 0; k < N * 2; k++) {
    const x = (k + 0.5) * cell / 2, y = my + Math.sin(x / cell * Math.PI) * mh * 0.32;
    g.save(); g.translate(x, y); g.rotate(k % 2 ? 0.9 : -0.9); g.fillStyle = pal.second;
    g.beginPath(); g.ellipse(0, -16, 7, 16, 0, 0, 7); g.fill(); g.restore();
  }
  for (let k = 0; k < N; k++) {
    const cx = (k + 0.5) * cell, r = mh * 0.36;
    if (k % 2 === 0) {
      // eight-petal rosette
      g.save(); g.translate(cx, my);
      for (let p = 0; p < 8; p++) {
        g.rotate(Math.PI / 4); g.fillStyle = pal.main;
        g.beginPath(); g.ellipse(0, -r * 0.56, r * 0.2, r * 0.44, 0, 0, 7); g.fill();
        g.fillStyle = pal.glaze; g.beginPath(); g.ellipse(0, -r * 0.6, r * 0.07, r * 0.2, 0, 0, 7); g.fill();
      }
      g.fillStyle = pal.second; g.beginPath(); g.arc(0, 0, r * 0.26, 0, 7); g.fill();
      g.fillStyle = pal.accent; g.beginPath(); g.arc(0, 0, r * 0.11, 0, 7); g.fill();
      g.restore();
    } else {
      // almond (bodom): a drop with a curled tip, outlined, with a seed inside
      g.save(); g.translate(cx, my); g.scale(r / 60, r / 60);
      const drop = () => { g.beginPath(); g.moveTo(0, 58); g.bezierCurveTo(-58, 28, -46, -44, 4, -52); g.bezierCurveTo(30, -56, 40, -32, 22, -24);
        g.bezierCurveTo(10, -18, 14, -2, 26, 4); g.bezierCurveTo(42, 16, 30, 40, 0, 58); g.closePath(); };
      drop(); g.fillStyle = pal.second; g.fill(); g.lineWidth = 7; g.strokeStyle = pal.main; g.stroke();
      g.fillStyle = pal.glaze; g.beginPath(); g.ellipse(-6, 18, 13, 22, -0.25, 0, 7); g.fill();
      g.fillStyle = pal.accent; g.beginPath(); g.ellipse(-6, 20, 6, 11, -0.25, 0, 7); g.fill();
      g.restore();
    }
  }

  // rim and the inner turquoise band with a white zigzag
  band(marks.rimStart, marks.rimEnd, pal.main);
  band(marks.rimEnd, marks.bandEnd, pal.second);
  g.strokeStyle = pal.glaze; g.lineWidth = 6; g.beginPath();
  const zt = Y(marks.rimEnd + (marks.bandEnd - marks.rimEnd) * 0.25), zb = Y(marks.bandEnd - (marks.bandEnd - marks.rimEnd) * 0.25);
  for (let k = 0; k <= 96; k++) { const x = k * W / 96; k === 0 ? g.moveTo(x, zb) : g.lineTo(x, k % 2 ? zt : zb); }
  g.stroke();
  hline(marks.bandEnd + 0.004, pal.main, 4);

  // inner bottom: a rosette (vertical lobes become radial petals on the lathe)
  const b0 = marks.bottom;
  hline(b0, pal.main, 6);
  const lobes = 12, lw = W / lobes;
  for (let k = 0; k < lobes; k++) {
    const cx = (k + 0.5) * lw, yA = Y(b0 + (1 - b0) * 0.12), yB = Y(b0 + (1 - b0) * 0.82);
    g.fillStyle = k % 2 ? pal.second : pal.main;
    g.beginPath(); g.ellipse(cx, (yA + yB) / 2, lw * 0.34, (yA - yB) / 2, 0, 0, 7); g.fill();
    g.fillStyle = pal.glaze; g.beginPath(); g.ellipse(cx, (yA + yB) / 2 + (yA - yB) * 0.1, lw * 0.1, (yA - yB) * 0.22, 0, 0, 7); g.fill();
  }
  band(1 - (1 - b0) * 0.1, 1, pal.accent);

  // faint glaze variation, so it reads as fired ceramic rather than print
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(255,255,255,${R() * 0.07})`; g.beginPath(); g.arc(R() * W, R() * Y(marks.foot), 1 + R() * 3, 0, 7); g.fill(); }
  return canvas;
}

function radialTex(size, stops) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return c;
}
function wispCanvas() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d');
  g.filter = 'blur(9px)'; g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineCap = 'round';
  for (const [x0, w, a] of [[52, 16, 1], [76, 11, 0.7], [40, 8, 0.55]]) {
    g.globalAlpha = a; g.lineWidth = w; g.beginPath();
    for (let y = 236; y >= 24; y -= 6) { const x = x0 + Math.sin(y / 34 + x0) * 12 * (1 - y / 256); y === 236 ? g.moveTo(x, y) : g.lineTo(x, y); }
    g.stroke();
  }
  return c;
}
function teaCanvas() {
  const c = radialTex(512, [[0, '#B85E14'], [0.6, '#8A3B0C'], [1, '#4E1C05']]), g = c.getContext('2d'), R = rng(3);
  for (let i = 0; i < 26; i++) { const a = R() * Math.PI * 2, r = 220 + R() * 26; g.fillStyle = `rgba(255,236,200,${0.25 + R() * 0.35})`; g.beginPath(); g.arc(256 + Math.cos(a) * r, 256 + Math.sin(a) * r, 2 + R() * 4, 0, 7); g.fill(); }
  return c;
}
function coffeeCanvas() {
  const c = radialTex(1024, [[0, '#B2703A'], [0.62, '#86491F'], [1, '#4A240F']]), g = c.getContext('2d'), R = rng(11);
  for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${R() > 0.5 ? '255,220,180' : '70,35,15'},${R() * 0.06})`; g.beginPath(); g.arc(R() * 1024, R() * 1024, 2 + R() * 8, 0, 7); g.fill(); }
  // latte-art heart with a pull-through line
  g.save(); g.translate(512, 540); g.scale(0.82, 0.82); g.shadowColor = 'rgba(246,236,222,.85)'; g.shadowBlur = 14; g.fillStyle = '#F5EADB';
  g.beginPath(); g.moveTo(0, 250);
  g.bezierCurveTo(-120, 150, -330, 40, -300, -120); g.bezierCurveTo(-280, -260, -90, -280, 0, -150);
  g.bezierCurveTo(90, -280, 280, -260, 300, -120); g.bezierCurveTo(330, 40, 120, 150, 0, 250); g.fill();
  g.shadowBlur = 0; g.strokeStyle = 'rgba(150,92,50,.75)'; g.lineWidth = 10; g.beginPath(); g.moveTo(0, -330); g.lineTo(0, 300); g.stroke();
  g.fillStyle = '#F7EFE4'; g.beginPath(); g.arc(0, -300, 34, 0, 7); g.fill();
  g.restore();
  return c;
}
function beanCanvas() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#6E4128'); gr.addColorStop(1, '#3E2114');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#1E0F08'; g.lineWidth = 6;
  for (const u of [0.25, 0.75]) { g.beginPath(); for (let y = 0; y <= 64; y += 4) { const x = u * 256 + Math.sin(y / 64 * Math.PI * 2) * 6; y === 0 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); }
  return c;
}

const DEFAULT_PAL = { main: '#1C3B9E', second: '#18A39B', accent: '#D8343F', glaze: '#FBFAF5', clay: '#C98F67' };

export function supported() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); }
  catch (e) { return false; }
}

export function mount(container, opts = {}) {
  if (!supported()) { opts.onError && opts.onError(new Error('WebGL unavailable')); return null; }
  let renderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) { opts.onError && opts.onError(e); return null; }
  const reduced = !!opts.reduced;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;';
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  container.appendChild(canvas);

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;

  const camera = new PerspectiveCamera(26, 1, 0.1, 60);
  const key = new DirectionalLight(0xffffff, 1.5); key.position.set(3, 5, 4); scene.add(key);
  const rim = new DirectionalLight(0xffffff, 0.55); rim.position.set(-4, 2.5, -3); scene.add(rim);

  // bowl
  const prof = buildProfile(240);
  const glazeCanvas = document.createElement('canvas'); glazeCanvas.width = 2048; glazeCanvas.height = 1024;
  let pal = { ...DEFAULT_PAL, ...(opts.palette || {}) };
  paintBowl(glazeCanvas, prof.marks, pal);
  const glazeTex = new CanvasTexture(glazeCanvas);
  glazeTex.colorSpace = SRGBColorSpace; glazeTex.wrapS = RepeatWrapping; glazeTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const bowlMat = new MeshPhysicalMaterial({ map: glazeTex, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.07, side: DoubleSide });
  const bowl = new Mesh(new LatheGeometry(prof.pts, 160), bowlMat);

  const cup = new Group(); cup.add(bowl);
  // liquids: tea and cappuccino discs, cross-faded
  const liquidGeo = new CircleGeometry(prof.liquidR - 0.004, 96);
  const teaTex = new CanvasTexture(teaCanvas()); teaTex.colorSpace = SRGBColorSpace;
  const coffeeTex = new CanvasTexture(coffeeCanvas()); coffeeTex.colorSpace = SRGBColorSpace;
  const teaMat = new MeshPhysicalMaterial({ map: teaTex, roughness: 0.12, specularIntensity: 0.35, envMapIntensity: 0.22, transparent: true, opacity: 1 });
  const coffeeMat = new MeshPhysicalMaterial({ map: coffeeTex, roughness: 0.45, specularIntensity: 0.4, envMapIntensity: 0.3, transparent: true, opacity: 0 });
  const tea = new Mesh(liquidGeo, teaMat); tea.rotation.x = -Math.PI / 2; tea.position.y = LIQUID_Y;
  const coffee = new Mesh(liquidGeo, coffeeMat); coffee.rotation.x = -Math.PI / 2; coffee.position.y = LIQUID_Y + 0.002;
  cup.add(tea, coffee);

  // soft contact shadow
  const shadowTex = new CanvasTexture(radialTex(256, [[0, 'rgba(12,16,36,.55)'], [0.34, 'rgba(12,16,36,.3)'], [0.62, 'rgba(12,16,36,.08)'], [1, 'rgba(12,16,36,0)']]));
  const shadow = new Mesh(new PlaneGeometry(2.3, 2.3), new MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = prof.minY - 0.002;

  const stage = new Group(); stage.add(cup, shadow); scene.add(stage);

  // steam
  const steamTex = new CanvasTexture(wispCanvas());
  const steam = [];
  for (let i = 0; i < 4; i++) {
    const m = new SpriteMaterial({ map: steamTex, color: opts.steamColor || 0xc4cee6, transparent: true, opacity: 0, depthWrite: false });
    const s = new Sprite(m); s.userData.phase = i / 4; s.userData.x = (i % 2 ? 1 : -1) * (0.1 + i * 0.05); stage.add(s); steam.push(s);
  }

  // navat crystals and coffee beans floating around
  const floaters = [];
  const crystalMat = new MeshPhysicalMaterial({ color: '#E9A22C', roughness: 0.05, clearcoat: 1, envMapIntensity: 0.7, transparent: true, opacity: 0.94, flatShading: true });
  const beanTex = new CanvasTexture(beanCanvas()); beanTex.colorSpace = SRGBColorSpace;
  const beanMat = new MeshPhysicalMaterial({ map: beanTex, roughness: 0.35, clearcoat: 0.6 });
  const crystalGeo = new IcosahedronGeometry(0.115, 0), beanGeo = new SphereGeometry(0.1, 28, 18);
  const spots = [[-1.5, 1.05, 0.2, 'c'], [1.45, 1.3, -0.2, 'b'], [1.3, 0.3, 0.75, 'c'], [-1.3, 0.25, 0.75, 'b'], [0.85, 1.75, -0.8, 'c']];
  spots.forEach(([x, y, z, k], i) => {
    const m = new Mesh(k === 'c' ? crystalGeo : beanGeo, k === 'c' ? crystalMat : beanMat);
    if (k === 'b') m.scale.set(1.3, 0.62, 0.9);
    m.position.set(x, y, z); m.rotation.set(i, i * 1.7, i * 0.6);
    m.userData = { y, phase: i * 1.3, spin: 0.25 + (i % 3) * 0.12 };
    scene.add(m); floaters.push(m);
  });

  // view and interaction state
  let scroll = 0, mix = 0, mixTarget = opts.drink === 'coffee' ? 1 : 0, rotY = -0.6, rotTarget = -0.6, tiltX = 0, tiltY = 0, ptX = 0, ptY = 0;
  let dragging = false, lastX = 0, running = true, visible = true, raf = 0, firstFrame = true, disposed = false;
  mix = mixTarget; teaMat.opacity = 1 - mix; coffeeMat.opacity = mix;

  function layout() {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, w < 600 ? 1.5 : 1.75));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the bowl a constant share of the smaller side
    const fit = camera.aspect < 1 ? 1 / camera.aspect : 1;
    camera.userData.dist = 7.4 * Math.max(1, fit * 0.92);
    camera.updateProjectionMatrix();
  }
  function placeCamera() {
    const d = camera.userData.dist || 7.4, elev = 0.32 + scroll * 0.55;      // scrolling tips the view into the bowl
    camera.position.set(0, 0.5 + Math.sin(elev) * d, Math.cos(elev) * d);
    camera.lookAt(0, 0.62 - scroll * 0.12, 0);
  }

  const timer = new Timer(); timer.connect(document);
  function frame(now) {
    if (disposed) return;
    timer.update(now);
    const dt = Math.min(0.05, timer.getDelta()), t = timer.getElapsed();
    if (!reduced && !dragging) rotTarget += dt * 0.22;
    const k = 1 - Math.exp(-dt * 5), kt = 1 - Math.exp(-dt * 3.5);
    rotY += (rotTarget - rotY) * k;
    tiltX += (ptY * 0.1 - tiltX) * kt; tiltY += (ptX * 0.16 - tiltY) * kt;
    cup.rotation.y = rotY;
    stage.rotation.x = tiltX; stage.rotation.z = -tiltY * 0.3;
    mix += (mixTarget - mix) * (reduced ? 1 : 1 - Math.exp(-dt * 5));
    if (Math.abs(mixTarget - mix) < 0.01) mix = mixTarget;
    teaMat.opacity = 1 - mix; coffeeMat.opacity = mix; tea.visible = mix < 0.995; coffee.visible = mix > 0.005;
    steam.forEach(s => {
      const p = reduced ? s.userData.phase : (t * 0.16 + s.userData.phase) % 1;
      s.position.set(s.userData.x + Math.sin(p * 5 + s.userData.phase * 9) * 0.1, LIQUID_Y + 0.35 + p * 1.1, Math.cos(s.userData.phase * 7) * 0.12);
      const sc = 0.55 + p * 0.5; s.scale.set(sc * 0.55, sc * 1.25, 1);
      s.material.opacity = Math.sin(p * Math.PI) * 0.26;
    });
    floaters.forEach(m => {
      const u = m.userData;
      if (!reduced) { m.position.y = u.y + Math.sin(t * 0.7 + u.phase) * 0.07; m.rotation.y += dt * u.spin; m.rotation.x += dt * u.spin * 0.6; }
    });
    placeCamera();
    renderer.render(scene, camera);
    if (firstFrame) { firstFrame = false; opts.onReady && opts.onReady(); }
    if (running && visible && !reduced) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf || reduced) { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); } };

  // pointer: drag to turn the bowl, hover to tilt; vertical page scrolling stays native (touch-action: pan-y)
  container.style.touchAction = 'pan-y';
  const onDown = e => { dragging = true; lastX = e.clientX; container.setPointerCapture && container.setPointerCapture(e.pointerId); };
  const onMove = e => {
    const r = container.getBoundingClientRect();
    ptX = ((e.clientX - r.left) / r.width - 0.5) * 2; ptY = ((e.clientY - r.top) / r.height - 0.5) * 2;
    if (dragging) { rotTarget += (e.clientX - lastX) * 0.012; lastX = e.clientX; }
    if (reduced) kick();
  };
  const onUp = () => { dragging = false; };
  const onLeave = () => { ptX = 0; ptY = 0; if (reduced) kick(); };
  container.addEventListener('pointerdown', onDown);
  container.addEventListener('pointermove', onMove);
  container.addEventListener('pointerup', onUp);
  container.addEventListener('pointercancel', onUp);
  container.addEventListener('pointerleave', onLeave);

  const ro = new ResizeObserver(() => { layout(); kick(); });
  ro.observe(container);
  const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) { raf = 0; kick(); } });
  io.observe(container);
  const onVis = () => { running = !document.hidden; if (running) { raf = 0; kick(); } };
  document.addEventListener('visibilitychange', onVis);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); opts.onError && opts.onError(new Error('WebGL context lost')); });

  layout();
  raf = requestAnimationFrame(frame);

  return {
    canvas,
    setDrink(kind) { mixTarget = kind === 'coffee' ? 1 : 0; kick(); },
    setPalette(p) { pal = { ...DEFAULT_PAL, ...p }; paintBowl(glazeCanvas, prof.marks, pal); glazeTex.needsUpdate = true; kick(); },
    setScroll(p) { const v = Math.max(0, Math.min(1, p)); if (Math.abs(v - scroll) > 0.001) { scroll = v; if (reduced) kick(); } },
    setSteamColor(c) { steam.forEach(s => s.material.color.set(c)); kick(); },
    nudge(dir) { rotTarget += dir * 0.6; kick(); },
    destroy() {
      disposed = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onVis);
      timer.dispose(); renderer.dispose(); envRT.dispose(); pmrem.dispose(); canvas.remove();
    },
  };
}
