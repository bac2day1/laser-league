// The studio: a small private WebGL stage that shows one hero (drag to spin, click to cheer), the portrait tiles for the locker, and a hover viewer that brings a tile's hero to life.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createHero } from '../../client/kaykit3d.js';
import { createFX, makeStun } from './fx.js';

const H = 2.1, CYAN = 0x19e3ff, ORANGE = 0xff8a1f;
const env = new Map();
const envFor = (r) => { let t = env.get(r); if (!t) { const pm = new THREE.PMREMGenerator(r); t = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); env.set(r, t); } return t; };

// the locker shows every outfit in its own painted colours (team -1: no team tint)
// costume-colour tiles also feed the emissive channel, so the team glow comes from the character itself (same look as in the arena)
function neon(R, r) {
  const m = R.mesh?.material; if (!m?.map?.image) return;
  const im = m.map.image, S = im.width, T = S / 8, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  for (const ti of R.hero.teams?.[R.kit] || R.hero.team) { const x = (ti % 8) * T, y = Math.floor(ti / 8) * T; g.drawImage(im, x, y, T, T, x, y, T, T); }
  const tex = new THREE.CanvasTexture(c); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  m.emissiveMap = tex; m.emissive.set(0xffffff); m.emissiveIntensity = 0.22; m.envMap = envFor(r); m.envMapIntensity = 0.22; m.roughness = 0.78; m.needsUpdate = true;
}

// A strong warm key, a cool fill, and cyan/orange rim lights from behind, with very little flat ambient: the colours stay rich and the shapes get shadow and edge light instead of looking washed out
function rig(r) {
  const scene = new THREE.Scene(); scene.environment = envFor(r); scene.environmentIntensity = 0.35;
  scene.add(new THREE.HemisphereLight(0xb9ceff, 0x0a1020, 0.32));
  const key = new THREE.DirectionalLight(0xfff0dc, 3.1); key.position.set(2.8, 4.6, 4.2); scene.add(key);
  const fill = new THREE.DirectionalLight(0x6f9bff, 0.7); fill.position.set(-4, 1.6, 3.2); scene.add(fill);
  const rimA = new THREE.DirectionalLight(CYAN, 4.2); rimA.position.set(-4, 2.5, -3); scene.add(rimA);
  const rimB = new THREE.DirectionalLight(ORANGE, 2.6); rimB.position.set(4, 1.5, -3); scene.add(rimB);
  const top = new THREE.DirectionalLight(0xffffff, 0.9); top.position.set(0, 6, -1); scene.add(top);
  return scene;
}
const setup = (r) => { r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1; r.setClearColor(0x000000, 0); };

const ready = (R) => new Promise((res) => R.whenReady(res));
const pose = (R, t = 0) => { for (let i = 0; i < 14; i++) R.update(0.05, t + i * 0.05, { stance: 'menu', alive: true }); };
// every hero is scaled to the same standing height with its feet on the floor
function fit(R) {
  R.root.scale.setScalar(H / R.height); R.root.position.set(0, 0, 0); R.root.updateMatrixWorld(true);
  const bx = new THREE.Box3().setFromObject(R.root); R.root.position.y -= bx.min.y; R.root.updateMatrixWorld(true);
}

// ---------------------------------------------------------------- the big stage
export function createStage(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); setup(r);
  const scene = rig(r), cam = new THREE.PerspectiveCamera(24, 1, 0.1, 60);
  const spinG = new THREE.Group(); scene.add(spinG);
  // the podium: glowing rings that breathe under the feet
  const mk = (a, b, col, op) => { const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); m.position.y = 0.02; scene.add(m); return m; };
  const ringA = mk(1.05, 1.13, CYAN, 0.95), ringB = mk(1.2, 1.24, CYAN, 0.5), ringC = mk(1.36, 1.4, 0x9a7bff, 0.3);
  const pad = new THREE.Mesh(new THREE.CircleGeometry(1.1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); pad.position.y = 0.015; scene.add(pad);
  let R = null, token = 0, yaw = 0, vyaw = 0, drag = null, cheerT = 0, cheerD = null, t = 0, run = false, raf = 0, last = 0, idleT = 0, kind = null, demo = null, stun = null;
  const FX = createFX(scene, 0.04, 0.42), fxc = {}; // no bloom on this stage, so the effect colours are toned down or they'd all blow out to white
  const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
  const reset = () => { if (R) { R.root.rotation.set(0, 0, 0); R.root.position.copy(R.base); } fxc.lx = null; };
  // a locker preview: the hero dives across the stage in the picked trail (the same code the arena uses), then pops up; or gets stunned with the picked objects circling its head
  const playTrail = (id) => { if (!R) return; reset(); yaw = 0; vyaw = 0; idleT = 0; demo = { k: 'trail', id, t: 0, air: false }; if (stun) stun.group.visible = false; };
  const playStun = (id) => { if (!R) return; reset(); yaw = 0; vyaw = 0; idleT = 0; if (stun) { scene.remove(stun.group); stun.dispose(); } stun = makeStun(id, H - 0.3); scene.add(stun.group); demo = { k: 'stun', t: 0 }; };
  // the hero (2.1 tall plus its podium) fills about nine tenths of the canvas height, and never more than the width allows
  const size = () => {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    const tn = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), dv = (H * 1.34) / 2 / tn, dh = 3.2 / 2 / (tn * cam.aspect), d0 = Math.max(dv, dh), v = new THREE.Vector3();
    // pull the camera back until the hero's head, the ring's near edge and both ring sides all sit inside the frame with a little air, centring them vertically as it goes
    const head = [[0, H + 0.12, 0]], feet = [[0, 0.02, 1.45], [1.45, 0.02, 0], [-1.45, 0.02, 0]];
    let ly = H * 0.5 + 0.02, d = d0;
    for (let n = 0; n < 60; n++) {
      let top = -9, bot = 9, side = 0;
      for (let k = 0; k < 3; k++) {
        cam.position.set(0, ly + 0.35 + d * 0.1, d); cam.lookAt(0, ly, 0); cam.updateMatrixWorld(); top = -9; bot = 9; side = 0;
        for (const q of head) { v.set(...q).project(cam); top = Math.max(top, v.y); }
        for (const q of feet) { v.set(...q).project(cam); bot = Math.min(bot, v.y); side = Math.max(side, Math.abs(v.x)); }
        ly += ((top + bot) / 2) * d * tn; // sliding the look-at height up moves the picture down
      }
      if (top <= 0.95 && bot >= -0.95 && side <= 0.96) break; d *= 1.02;
    }
    cam.position.set(0, ly + 0.35 + d * 0.1, d); cam.lookAt(0, ly, 0); cam.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(size); ro.observe(canvas); size();
  async function show(id, kit = 0, team = -1) {
    const my = ++token, N = createHero({ hero: id, team, kit, scale: 1 }); await ready(N);
    if (my !== token) { N.dispose(); return; }
    neon(N, r); pose(N); fit(N);
    if (R) { spinG.remove(R.root); R.dispose(); }
    R = N; spinG.add(R.root); kind = id + kit; yaw = 0; vyaw = 0; idleT = 0; R.pop = 0; R.baseS = R.root.scale.y; R.base = R.root.position.clone(); R.root.rotation.order = 'YXZ'; demo = null; // a new hero always starts facing front
  }
  const down = (e) => { drag = { x: e.clientX, moved: 0 }; idleT = 0; canvas.setPointerCapture(e.pointerId); };
  const move = (e) => { if (!drag) return; const dx = e.clientX - drag.x; drag.x = e.clientX; drag.moved += Math.abs(dx); yaw += dx * 0.012; vyaw = dx * 0.012 * 60; };
  const up = () => { if (drag && drag.moved < 6 && R) { cheerT = 1.9; cheerD = null; } drag = null; };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', () => { drag = null; });
  function tick(now) {
    raf = requestAnimationFrame(tick); const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; t += dt;
    if (!drag) { idleT += dt; yaw += vyaw * dt; vyaw *= Math.pow(0.04, dt); if (Math.abs(vyaw) < 0.2 && idleT > 2.2) yaw += dt * 0.4; } else idleT = 0;
    spinG.rotation.y = demo?.k === 'trail' ? 0 : yaw;
    if (R?.ready) {
      cheerT = Math.max(0, cheerT - dt);
      let st = { stance: 'menu', alive: true, celebrate: cheerT > 0, dance: cheerT > 0 ? cheerD : null };
      if (demo?.k === 'trail') {
        const T = (demo.t += dt), air = T > 0.15 && T < 0.85, low = T > 0.15 && T < 1.25, e = (a, b) => Math.min(1, Math.max(0, (T - a) / (b - a)));
        const x = T < 0.15 ? -0.55 : T < 0.85 ? -0.55 + 0.85 * (1 - Math.pow(1 - e(0.15, 0.85), 2)) : T < 1.35 ? 0.3 + 0.15 * e(0.85, 1.35) : 0.45 * (1 - smooth(1.35, 2.1, T));
        demo.pitch = (demo.pitch || 0) + ((low ? 1.3 : 0) - (demo.pitch || 0)) * (1 - Math.exp(-dt * (air ? 26 : 14))); demo.face = (demo.face || 0) + ((T < 1.3 ? Math.PI / 2 : 0) - (demo.face || 0)) * (1 - Math.exp(-dt * 14));
        const sp = Math.sin(demo.pitch), arc = air ? Math.sin(Math.PI * e(0.15, 0.85)) * 0.45 : 0;
        R.root.rotation.set(demo.pitch, demo.face, 0); R.root.position.set(R.base.x + x - Math.sin(demo.face) * sp, R.base.y + 0.3 * sp + arc, R.base.z);
        if (air && !demo.air) FX.burst(demo.id, x, 0, 16, 2.2); if (!air && demo.air) FX.burst(demo.id, x, 0, 22, 1.6); demo.air = air;
        if (low) FX.trail(demo.id, fxc, x, 0, 1, 0, air ? 1 : 0.5, dt); else FX.trailEnd(fxc);
        st = { stance: 'menu', alive: true, face: demo.face, jetting: demo.pitch > 0.5 };
        if (T > 2.4) { demo = null; R.root.rotation.set(0, 0, 0); R.root.position.copy(R.base); }
      } else if (demo?.k === 'stun') {
        demo.t += dt; st = { stance: 'menu', alive: true, stunned: true }; stun.update(demo.t); stun.group.visible = true;
        if (demo.t > 2.6) { demo = null; stun.group.visible = false; }
      }
      R.update(dt, t, st);
      R.pop = Math.min(1, (R.pop || 0) + dt * 3.2); const k = R.pop, sq = 1 + Math.sin(k * Math.PI * 2.2) * (1 - k) * 0.1; R.root.scale.y = R.baseS * sq;
    }
    const b = 0.5 + 0.5 * Math.sin(t * 2.2); ringA.material.opacity = 0.7 + b * 0.3; ringB.scale.setScalar(1 + b * 0.05); ringB.material.opacity = 0.35 + b * 0.2; ringC.rotation.y = t * 0.2; pad.material.opacity = 0.1 + b * 0.08;
    FX.step(dt); r.render(scene, cam);
  }
  return {
    show, get kind() { return kind; }, size, playTrail, playStun,
    start() { if (run) return; run = true; last = performance.now(); size(); raf = requestAnimationFrame(tick); },
    stop() { run = false; cancelAnimationFrame(raf); },
    cheer(dance = null) { cheerD = dance; cheerT = dance ? 2.6 : 1.9; },
  };
}

// ---------------------------------------------------------------- portraits (one at a time, cached)
const PW = 300, PH = 340;
const frame = (cam) => { cam.fov = 24; cam.aspect = PW / PH; cam.position.set(0.55, 1.55, 5.2); cam.lookAt(0, 1.2, 0); cam.updateProjectionMatrix(); };
let pr = null, prScene = null, prCam = null, busy = false;
const cache = new Map(), jobs = [];
async function render(id, kit) {
  if (!pr) {
    const cv = document.createElement('canvas'); cv.width = PW; cv.height = PH;
    pr = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true }); setup(pr);
    prScene = rig(pr); prCam = new THREE.PerspectiveCamera(); frame(prCam);
  }
  const R = createHero({ hero: id, team: -1, kit, scale: 1 }); await ready(R);
  neon(R, pr); pose(R); fit(R); R.root.rotation.y = -0.3; prScene.add(R.root);
  pr.render(prScene, prCam); const url = pr.domElement.toDataURL('image/png');
  prScene.remove(R.root); R.dispose(); return url;
}
async function pump() {
  if (busy) return; busy = true;
  while (jobs.length) { const j = jobs.shift(); try { j.res(await render(j.id, j.kit)); } catch (e) { console.warn('portrait', j.id, e); j.res(''); } }
  busy = false;
}
// one at a time, cached; urgent ones (the picked hero's skins) jump the queue
export function portrait(id, kit = 0, urgent = false) {
  const key = id + '|' + kit; let p = cache.get(key);
  if (!p) { let res; p = new Promise((r) => { res = r; }); cache.set(key, p); const j = { id, kit, res, p }; if (urgent) jobs.unshift(j); else jobs.push(j); pump(); }
  else if (urgent) { const i = jobs.findIndex((j) => j.p === p); if (i > 0) jobs.unshift(jobs.splice(i, 1)[0]); }
  return p;
}
// ---------------------------------------------------------------- hover: the tile under the cursor comes alive (a wave, a relaxed fidget; nothing that throws the head around)
const LIVE = ['Waving', 'Idle_B'];
export function createHover() {
  const cv = document.createElement('canvas'); cv.className = 'fe-hov';
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); setup(r);
  const scene = rig(r), cam = new THREE.PerspectiveCamera(); frame(cam);
  let R = null, token = 0, raf = 0, last = 0, t = 0, on = false, seed = 0;
  const tick = (now) => {
    raf = requestAnimationFrame(tick); const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; t += dt;
    if (R?.ready) { R.update(dt, t, { stance: 'menu', alive: true, dance: LIVE[(Math.floor(t / 2.4) + seed) % LIVE.length], danceRate: 0.9 }); R.root.rotation.y = -0.3 + Math.sin(t * 0.9) * 0.06; cv.classList.add('in'); r.render(scene, cam); }
  };
  async function attach(tile, id, kit) {
    const my = ++token; cv.classList.remove('in'); tile.querySelector('.ph').appendChild(cv);
    const w = cv.parentElement.clientWidth || PW, h = cv.parentElement.clientHeight || PH; r.setSize(w, h, false);
    const N = createHero({ hero: id, team: -1, kit, scale: 1 }); await ready(N);
    if (my !== token) { N.dispose(); return; }
    neon(N, r); pose(N); fit(N); if (R) { scene.remove(R.root); R.dispose(); }
    R = N; scene.add(R.root); seed = (id.length * 7) % 2; t = 0;
    if (!on) { on = true; last = performance.now(); raf = requestAnimationFrame(tick); }
  }
  function detach() { token++; on = false; cancelAnimationFrame(raf); cv.classList.remove('in'); cv.remove(); if (R) { scene.remove(R.root); R.dispose(); R = null; } }
  return { attach, detach };
}

// ---------------------------------------------------------------- the home screen peek: your hero, shoulders up, rises from behind the PLAY button and waves now and then
const PEEK_SEQ = [null, 'Waving', null, 'Cheering', 'Idle_B', null, 'Waving', 'Cheering']; // upper-body friendly moves, with calm beats between
export function createPeek(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); setup(r);
  const scene = rig(r), cam = new THREE.PerspectiveCamera(22, 1, 0.1, 60), BOT = 0.58, SPAN = 2.3;
  let R = null, token = 0, raf = 0, last = 0, t = 0, run = false, rise = 0, k = 1;
  const size = () => {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1; r.setSize(w, h, false); cam.aspect = w / h;
    const span = SPAN * k, look = BOT + span / 2; // broad heroes pull the camera back so nothing touches the edge
    const d = span / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)); cam.position.set(0, look + 0.08, d); cam.lookAt(0, look, 0); cam.updateProjectionMatrix();
  };
  new ResizeObserver(size).observe(canvas); size();
  const ease = (k) => { const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); }; // rises past its spot and settles, like it has weight
  async function show(id, kit = 0) {
    const my = ++token, N = createHero({ hero: id, team: -1, kit, scale: 1 }); await ready(N);
    if (my !== token) { N.dispose(); return; }
    neon(N, r); pose(N); fit(N); N.root.rotation.y = -0.22; N.baseY = N.root.position.y;
    const b = new THREE.Box3().setFromObject(N.root), hw = Math.max(Math.abs(b.min.x), Math.abs(b.max.x)); k = Math.max(1, hw / 0.78); size();
    if (R) { scene.remove(R.root); R.dispose(); }
    R = N; scene.add(R.root); rise = 0; t = 0;
  }
  function step(dt) {
    t += dt;
    if (!R?.ready) return;
    rise = Math.min(1, rise + dt / 0.95); R.root.position.y = R.baseY - 1.3 * (1 - ease(rise));
    const slot = rise >= 1 ? Math.floor((t - 1.2) / 3.3) : -1, want = slot >= 0 ? PEEK_SEQ[slot % PEEK_SEQ.length] : null;
    R.update(dt, t, want ? { stance: 'menu', alive: true, dance: want, danceRate: 0.9 } : { stance: 'menu', alive: true });
    R.root.rotation.y = -0.22 + Math.sin(t * 0.7) * 0.05;
    canvas.classList.add('in'); r.render(scene, cam);
  }
  function tick(now) {
    raf = requestAnimationFrame(tick); const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; step(dt);
  }
  return {
    show,
    start() { if (run) return; run = true; last = performance.now(); size(); raf = requestAnimationFrame(tick); },
    stop() { run = false; cancelAnimationFrame(raf); canvas.classList.remove('in'); },
    replay() { rise = 0; t = 0; },
  };
}
