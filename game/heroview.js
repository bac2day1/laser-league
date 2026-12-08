// The studio: a small private WebGL stage that shows one hero (drag to spin, click to cheer), the portrait tiles for the locker, and a hover viewer that brings a tile's hero to life.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createHero } from '../client/kaykit3d.js';
import { createFX, makeStun } from './fx.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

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
  let R = null, token = 0, yaw = 0, vyaw = 0, drag = null, cheerT = 0, cheerD = null, t = 0, run = false, raf = 0, last = 0, idleT = 0, kind = null;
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
    R = N; spinG.add(R.root); kind = id + kit; yaw = 0; vyaw = 0; idleT = 0; R.pop = 0; R.baseS = R.root.scale.y; R.base = R.root.position.clone(); // a new hero always starts facing front
  }
  const down = (e) => { drag = { x: e.clientX, moved: 0 }; idleT = 0; canvas.setPointerCapture(e.pointerId); };
  const move = (e) => { if (!drag) return; const dx = e.clientX - drag.x; drag.x = e.clientX; drag.moved += Math.abs(dx); yaw += dx * 0.012; vyaw = dx * 0.012 * 60; };
  const up = () => { if (drag && drag.moved < 6 && R) { cheerT = 1.9; cheerD = null; } drag = null; };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', () => { drag = null; });
  function tick(now) {
    raf = requestAnimationFrame(tick); const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; t += dt;
    if (!drag) { idleT += dt; yaw += vyaw * dt; vyaw *= Math.pow(0.04, dt); if (Math.abs(vyaw) < 0.2 && idleT > 2.2) yaw += dt * 0.4; } else idleT = 0;
    spinG.rotation.y = yaw;
    if (R?.ready) {
      cheerT = Math.max(0, cheerT - dt);
      const st = { stance: 'menu', alive: true, celebrate: cheerT > 0, dance: cheerT > 0 ? cheerD : null };
      R.update(dt, t, st);
      R.pop = Math.min(1, (R.pop || 0) + dt * 3.2); const k = R.pop, sq = 1 + Math.sin(k * Math.PI * 2.2) * (1 - k) * 0.1; R.root.scale.y = R.baseS * sq;
    }
    const b = 0.5 + 0.5 * Math.sin(t * 2.2); ringA.material.opacity = 0.7 + b * 0.3; ringB.scale.setScalar(1 + b * 0.05); ringB.material.opacity = 0.35 + b * 0.2; ringC.rotation.y = t * 0.2; pad.material.opacity = 0.1 + b * 0.08;
    r.render(scene, cam);
  }
  return {
    show, get kind() { return kind; }, size,
    start() { if (run) return; run = true; last = performance.now(); size(); raf = requestAnimationFrame(tick); },
    stop() { run = false; cancelAnimationFrame(raf); },
    cheer(dance = null) { cheerD = dance; cheerT = dance ? 2.6 : 1.9; },
  };
}

// ---------------------------------------------------------------- the charm preview: a tiny arena where your hero dives in the picked trail, rams a rival, and the rival is left dizzy with the picked stun objects
const BASE = 0x0a1030;
function hexTile(r) {
  const w = 208, h = 360, s = w / Math.sqrt(3), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = '#080e2a'; g.fillRect(0, 0, w, h); g.lineJoin = 'round';
  const hexes = (lw, col) => { g.lineWidth = lw; g.strokeStyle = col; for (let j = -1; j <= 3; j++) for (let i = -1; i <= 2; i++) { const cx = i * w + (j & 1 ? w / 2 : 0), cy = j * 1.5 * s; g.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; g.lineTo(cx + Math.cos(a) * s, cy + Math.sin(a) * s); } g.closePath(); g.stroke(); } };
  hexes(9, 'rgba(60,120,255,.14)'); hexes(2.6, 'rgba(90,190,255,.8)');
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = r.capabilities.getMaxAnisotropy(); return t;
}
const radial = (rgb, a) => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, `rgba(${rgb},${a})`); q.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = q; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };

export function createCharmScene(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5)); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.NeutralToneMapping;
  const scene = rig(r), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 120);
  scene.background = new THREE.Color(BASE); scene.fog = new THREE.Fog(BASE, 12, 38);
  const composer = new EffectComposer(r); composer.addPass(new RenderPass(scene, cam));
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.34, 0.4, 0.95); composer.addPass(bloom); composer.addPass(new OutputPass());

  // the court: a hex-grid floor, a team-coloured half each, the halfway line, a glass back wall and neon columns behind it
  const tile = hexTile(r); tile.repeat.set(56 / 1.2, 56 / 2.08);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(56, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tile, toneMapped: false })); scene.add(floor);
  const add = (geo, col, op, x, y, z) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })); m.position.set(x, y, z); scene.add(m); return m; };
  const flat = (w, d) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
  add(flat(28, 12), CYAN, 0.1, -14, 0.01, 0); add(flat(28, 12), ORANGE, 0.09, 14, 0.01, 0);
  add(flat(0.1, 12), 0xffffff, 0.3, 0, 0.02, 0); add(new THREE.RingGeometry(2.25, 2.33, 96).rotateX(-Math.PI / 2), 0xffffff, 0.35, 0, 0.02, 0);
  add(flat(60, 0.14), CYAN, 0.9, 0, 0.02, -3.1); add(flat(60, 0.14), CYAN, 0.35, 0, 0.02, 3.6);
  add(new THREE.PlaneGeometry(60, 1.5), 0x2a6bff, 0.05, 0, 0.75, -3.1);
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: new THREE.Color(0x36c6ff).multiplyScalar(2.2), toneMapped: false }));
  for (let i = -5; i <= 5; i++) {
    const hgt = 3.4 + ((i * 7) & 3) * 1.1, col = i % 2 ? CYAN : 0x9a7bff, g = new THREE.Group(); g.position.set(i * 3.2, hgt / 2, -5.4 - (i & 1) * 1.6); g.scale.set(1.5, hgt, 1.5);
    g.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x060a22 })), edge.clone()); g.children[1].material = new THREE.LineBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2.2), toneMapped: false }); scene.add(g);
  }
  const shadowTex = radial('0,0,0', 0.55), mkShadow = () => { const m = new THREE.Mesh(flat(1.7, 1.7), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, toneMapped: false })); m.position.y = 0.03; scene.add(m); return m; };
  const shP = mkShadow(), shV = mkShadow(), flash = add(new THREE.PlaneGeometry(1, 1), 0xffffff, 0, 0, 1.1, 0.4);
  flash.material.map = radial('255,255,255', 1); flash.material.needsUpdate = true; flash.visible = false;

  const FX = createFX(scene, 0.03, 0.5), fxP = {};
  const S = { p: { key: '', R: null }, v: { key: '', R: null } };
  let token = 0, run = false, raf = 0, last = 0, job = null, stun = null, stunId = '', endTimer = 0, size0 = [0, 0];
  const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
  const ease = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));

  const size = () => {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1; if (w === size0[0] && h === size0[1]) return; size0 = [w, h];
    r.setSize(w, h, false); composer.setPixelRatio(r.getPixelRatio()); composer.setSize(w, h); bloom.resolution.set(w, h); cam.aspect = w / h;
    const tn = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)); job && (job.d = Math.max(3.0 / (tn * cam.aspect), 2.6 / tn)); cam.updateProjectionMatrix();
  };
  new ResizeObserver(size).observe(canvas); size();

  async function get(slot, id, kit, team, my) {
    const s = S[slot], key = id + ':' + kit; if (s.key === key && s.R) return s.R;
    const N = createHero({ hero: id, team, kit, scale: 1 }); await ready(N);
    if (my !== token) { N.dispose(); return null; }
    neon(N, r); pose(N); fit(N); N.root.rotation.order = 'YXZ'; N.base = N.root.position.clone();
    if (s.R) { scene.remove(s.R.root); s.R.dispose(); } s.R = N; s.key = key; scene.add(N.root); return N;
  }

  // the story, in seconds: 0.6 the dive starts, 1.2 the hit, then the rival is knocked back and dazed until 4.2, and everything has settled by 5
  const T_DIVE = 0.6, T_HIT = 1.2, T_STUN_END = 4.2, T_END = 5.0;
  function pose2(J, dt) {
    const { P, V, o } = J, T = J.T, e = (a, b) => ease(a, b, T);
    // the player
    const air = T > T_DIVE && T < T_HIT, low = T > T_DIVE && T < 1.9, ed = e(T_DIVE, T_HIT);
    const px = T < T_DIVE ? -2.3 : T < T_HIT ? -2.3 + 2.1 * (1 - Math.pow(1 - ed, 1.7)) : -0.2 + 0.4 * (1 - Math.pow(1 - e(T_HIT, 1.9), 2));
    J.pitch += ((low ? 1.3 : 0) - J.pitch) * (1 - Math.exp(-dt * (air ? 26 : 12))); J.face += ((T < 2.4 ? Math.PI / 2 : 0.35) - J.face) * (1 - Math.exp(-dt * 10));
    const sp = Math.sin(J.pitch), arc = air ? Math.sin(Math.PI * ed) * 0.35 : 0;
    P.root.rotation.set(J.pitch, J.face, 0); P.root.position.set(P.base.x + px - Math.sin(J.face) * sp, P.base.y + 0.3 * sp + arc, 0);
    if (air && !J.air) FX.burst(o.trail, px, 0, 16, 2.2); J.air = air;
    if (low) FX.trail(o.trail, fxP, px, 0, 1, 0, air ? 1 : 0.5, dt); else FX.trailEnd(fxP);
    P.update(dt, J.t, { stance: 'menu', alive: true, face: J.face, jetting: J.pitch > 0.5, celebrate: T > 2.5 && T < 3.7 });
    shP.position.x = px; shP.scale.setScalar(1 + sp * 0.5);
    // the rival
    const u = e(T_HIT, T_HIT + 0.95), hit = T >= T_HIT, vx = hit ? 0.55 + 1.55 * (1 - Math.pow(1 - u, 2.2)) : 0.55, vy = hit ? Math.sin(Math.PI * Math.min(1, u * 1.15)) * 0.55 : 0;
    V.root.rotation.set(hit ? -1.15 * (1 - smooth(0.5, 1, u)) : 0, -Math.PI / 2 + (hit ? Math.sin(u * Math.PI) * 0.5 : 0), 0); V.root.position.set(V.base.x + vx, V.base.y + vy, 0);
    V.update(dt, J.t, { stance: 'menu', alive: true, face: -Math.PI / 2, stunned: hit && T < T_STUN_END });
    shV.position.x = vx; shV.scale.setScalar(1 - vy * 0.5);
    if (hit && !J.hit) { J.hit = true; J.shake = 1; FX.burst('hit', 0.2, 0, 34, 1.7); FX.burst(o.trail, 0.2, 0, 22, 2); flash.visible = true; flash.position.set(0.2, 1.1, 0.4); }
    // the dazed marker follows the rival's head and shrinks away as the daze ends
    const on = hit && T < T_STUN_END + 0.3; stun.group.visible = on;
    if (on) { stun.update(T - T_HIT); stun.group.position.set(vx, vy * 0.9, 0); stun.group.scale.setScalar(1 - smooth(T_STUN_END - 0.1, T_STUN_END + 0.3, T)); }
    if (flash.visible) { const f = (T - T_HIT) / 0.22; flash.material.opacity = Math.max(0, 1 - f); flash.scale.setScalar(1.2 + f * 3.2); if (f > 1) flash.visible = false; }
    // the camera drifts in a touch, thumps on the hit, and the picture slows for a beat at the moment of impact
    J.shake = Math.max(0, J.shake - dt * 4.5); const sh = J.shake * J.shake * 0.11, push = smooth(0, 1.4, T) * 0.7;
    cam.position.set(0.35 + (Math.random() - 0.5) * sh, 1.55 + (Math.random() - 0.5) * sh, J.d - push); cam.lookAt(0.4, 1.05, 0);
  }
  function tick(now) {
    raf = requestAnimationFrame(tick); const raw = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    if (job && job.hold) { /* frozen on a chosen moment (used to inspect single frames) */ }
    else if (job && !job.done) {
      const slow = job.T > T_HIT - 0.06 && job.T < T_HIT + 0.3 ? 0.35 : 1, dt = raw * slow; job.T += dt; job.t += dt;
      pose2(job, dt); FX.step(dt);
      if (job.T >= T_END) { job.done = true; job.o.onEnd?.(); endTimer = setTimeout(() => { if (job && job.done) halt(); }, 600); }
    } else if (job) { FX.step(raw); }
    composer.render();
  }
  function halt() { run = false; cancelAnimationFrame(raf); FX.clear(); }

  async function play(o) {
    const my = ++token; clearTimeout(endTimer); if (job) { job.o.onEnd?.(); job = null; }
    const [P, V] = await Promise.all([get('p', o.hero, o.kit, 0, my), get('v', o.rival, 0, 1, my)]);
    if (my !== token || !P || !V) return;
    if (!stun || stunId !== o.stunfx) { if (stun) { scene.remove(stun.group); stun.dispose(); } stun = makeStun(o.stunfx, H - 0.3); stunId = o.stunfx; scene.add(stun.group); }
    size0 = [0, 0]; fxP.lx = null; fxP.col = [0.5, 1.7, 2.2]; FX.clear();
    const tn = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    job = { P, V, o, T: 0, t: 0, d: 0, pitch: 0, face: Math.PI / 2, air: false, hit: false, shake: 0, done: false };
    size(); job.d = Math.max(3.0 / (tn * cam.aspect), 2.6 / tn);
    // one warm-up frame with every effect on screen, so the first real dive never stutters on a shader compile
    FX.burst(o.trail, 0, 0, 6, 1); job.T = T_HIT + 0.1; pose2(job, 0.016); composer.render();
    FX.clear(); Object.assign(job, { T: 0, t: 0, hit: false, air: false, shake: 0, pitch: 0, face: Math.PI / 2 }); flash.visible = false; stun.group.visible = false; fxP.lx = null;
    o.onStart?.(); if (!run) { run = true; last = performance.now(); raf = requestAnimationFrame(tick); }
  }
  return {
    play, size,
    stop() { token++; clearTimeout(endTimer); if (job) { job.o.onEnd?.(); job = null; } halt(); },
    get busy() { return !!job && !job.done; },
    seek(T) { if (!job) return; job.hold = true; while (job.T < T) { job.T += 1 / 60; job.t += 1 / 60; pose2(job, 1 / 60); FX.step(1 / 60); } },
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
    const w = cv.parentElement.clientWidth || PW, h = cv.parentElement.clientHeight || PH; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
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
