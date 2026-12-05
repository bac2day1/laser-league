// Robot viewer + thumbnail renderer. Everything here dresses the REAL robot (createRobot from tripobot3d.js: same material, skins, gear and animation controller as the match), so menu pictures are the actual skins.
//
// API
//   createPreview(R, canvas) -> { set({cls, skin, team, yaw | spin, jet, hold, clip, clipOnce}), resize(), root(), dispose() }   live viewer (loadout / results MVP spotlight)
//       clip: 'Idle' (random lobby idles) | 'Dance' (random dance, loops) | 'Wave' | 'ThumbsUp' | 'Jump' | 'Punch' | 'Running' | 'Walking' | 'Death' (holds its last pose) | any clip / variant name of the animation library
//       ('celebrate', 'flex', 'point', 'cheer', 'dance_b' ...); it crossfades in and loops (short gestures replay every few seconds);
//       clipOnce: plays a clip a single time, then crossfades back to `clip`. yaw: fixed angle (radians); spin: true = turntable. Auto-resizes with the canvas.
//   renderRobotThumb({ cls = 0, skin = 0, team = 0, size = 160, yaw = 0.5, pose = 'idle', frame = 'full' }) -> PNG data-URL ('' until the robot file is loaded)
//       team 0 = cyan, 1 = magenta. cls -1 = bare robot without class gear (use it for skin swatches). pose: 'idle' | 'hold' (arms forward) | 'run'.
//       frame: 'full' whole body (class cards), 'bust' head + torso (skin swatches), 'head' close-up.
//       Rendered on a private offscreen WebGL context (never touches the match renderer); results are cached by key, a repeat call is free.
//       A first call for a new skin/class/team compiles shaders (~100-200 ms); after preloadRobotThumbs(team) every call is ~10 ms of GPU work plus PNG encoding.
//   renderSkinThumb({ skin, team, cls = -1, ... })  = renderRobotThumb with frame 'bust';  renderClassThumb({ cls, team, skin = 0, ... }) = frame 'full'
//   preloadRobotThumbs(team, { cls = -1, size = 160, onProgress }) -> Promise<{ skins: [dataURL x8], classes: [dataURL x7] }>
//       renders all 8 skins (bust, bare robot) and all 7 classes (full body, Classic skin) two per idle slice so the UI never hitches; later renderRobotThumb calls hit the cache.
//   thumbsReady() -> Promise (robot + animation files loaded);  useRobotSource(R) is a no-op kept for compatibility (the parsed robot is shared through tripobot3d.js).
//   renderRobotCanvas(opts) -> shared canvas with the picture (dev tools / contact sheets; valid until the next render).
import * as THREE from 'three';
import { SKINS } from '../shared/skins.js';
import { CLASSES, classById } from '../shared/classes.js';
import { loadTripoRobot, tripoExtraReady, tripoReady, createRobot, ROBOT_HEIGHT } from './tripobot3d.js';

export const TEAM = [0x39e6ff, 0xff3df0];
const teamColor = (t) => (typeof t === 'number' && t > 1 ? t : TEAM[t | 0] ?? TEAM[0]);

// ---- robot source: the shared parsed robot (+ the lazily loaded extra clips, so thumbnails use the final mocap, not stand-ins) ----
let SRC_P = null, SRC_OK = false;
export function useRobotSource() { /* kept for compatibility: createRobot shares the parsed robot */ }
export function thumbsReady() {
  return SRC_P ||= loadTripoRobot().then(() => tripoExtraReady()).then(() => { SRC_OK = true; return true; });
}

// ---- menu studio: fully self-contained look (own renderer settings, own lights, own generated environment), independent of the match renderer ----
export const STUDIO = { exposure: 1.1, env: 0.6, hemi: 0.5, key: 1.3, fill: 0.5, rim: 2.4, rimPoint: 40 };
const stages = new Set();
export function setStudio(o = {}) { Object.assign(STUDIO, o); for (const s of stages) s.apply(); }
function setupRenderer(gl) { gl.setClearColor(0x000000, 0); gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = STUDIO.exposure; }
// bright studio: white-blue overhead softbox, warm side softboxes, light floor bounce; baked once per renderer into a PMREM
function studioEnv(gl) {
  const sc = new THREE.Scene(), sph = new THREE.SphereGeometry(20, 24, 16), col = [], p = sph.attributes.position, c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 20; c.setRGB(0.55 + 0.25 * y, 0.62 + 0.25 * y, 0.8 + 0.2 * y); if (y > 0.55) c.multiplyScalar(2.2); if (y < -0.2) c.setRGB(0.35, 0.38, 0.5); col.push(c.r, c.g, c.b); }
  sph.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  sc.add(new THREE.Mesh(sph, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const box = (w, h, pos, k, tint) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 0, 0); sc.add(m); };
  box(14, 9, [-12, 8, 10], 7, 0xffffff); box(8, 12, [14, 3, 6], 5, 0xfff1dd); box(12, 4, [0, 4, -15], 5, 0xcfe0ff); box(10, 10, [0, 17, 2], 6, 0xffffff);
  const pm = new THREE.PMREMGenerator(gl), tex = pm.fromScene(sc, 0.02).texture; pm.dispose(); sph.dispose();
  return tex;
}
function makeStage(gl) {
  const scene = new THREE.Scene();
  scene.environment = studioEnv(gl);
  const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x2a3048, 1); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 1); key.position.set(-4, 9, 8); scene.add(key);
  const fill = new THREE.DirectionalLight(0xdbe6ff, 1); fill.position.set(7, 3, 8); scene.add(fill);
  const rim = new THREE.DirectionalLight(0x39e6ff, 1); rim.position.set(5, 5, -7); scene.add(rim);
  const rim2 = new THREE.PointLight(0x39e6ff, 1, 30, 2); rim2.position.set(-5, 3, -5); scene.add(rim2);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const turn = new THREE.Group(); scene.add(turn);
  const setTeam = (c) => { rim.color.set(c); rim2.color.set(c); };
  const st = { scene, cam, turn, setTeam, apply() { scene.environmentIntensity = STUDIO.env; hemi.intensity = STUDIO.hemi; key.intensity = STUDIO.key; fill.intensity = STUDIO.fill; rim.intensity = STUDIO.rim; rim2.intensity = STUDIO.rimPoint; gl.toneMappingExposure = STUDIO.exposure; } };
  st.apply(); stages.add(st);
  return st;
}

// ---- dress the real robot ----
const skinIndex = (s) => (typeof s === 'string' ? Math.max(0, SKINS.findIndex((k) => k.key === s)) : s | 0);
function dress(o, quality = 1) {
  const cls = o.cls | 0, team = teamColor(o.team);
  const R = createRobot({ cls: Math.max(0, cls), skin: skinIndex(o.skin), face: o.face, fc: o.fc ?? -1, fs: o.fs | 0, team, quality, height: ROBOT_HEIGHT }); // cls -1 = bare robot (Runner has no bolt-ons)
  R.mesh.frustumCulled = false;
  const g = new THREE.Group(); g.add(R.root);
  return { g, R, cls, team };
}
// settle the live animator into a pose (springs converge in ~1 s of simulated time)
const POSE_IN = { idle: { stance: 'plain' }, hold: { stance: 'ready', holding: true }, run: { vx: 0, vy: 30, speed: 30, speed01: 0.8, face: 0 } };
function setPose(r, pose) {
  const inp = { alive: true, ...(POSE_IN[pose] || POSE_IN.idle) }, steps = pose === 'run' ? 70 : 45;
  for (let i = 0; i < steps; i++) r.R.update(1 / 60, i / 60 + 1, inp);
  r.g.updateMatrixWorld(true);
}
// Programs are keyed per skin pattern in tripobot3d.js, so the body material is deliberately NOT disposed (the next robot would recompile ~100 ms); the shared geometry is never disposed.
function disposeRobot(r) {
  r.R.anim.dispose(); r.R.gear?.dispose(); r.R.root.parent?.remove(r.R.root); r.g.removeFromParent();
}

// ---- shared offscreen renderer for thumbnails ----
let TR = null;
function thumbRig() {
  if (TR) return TR;
  const canvas = document.createElement('canvas');
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  setupRenderer(gl);
  return (TR = { gl, canvas, st: makeStage(gl), size: 0 });
}
// framing: [target height, visible height] in robot units (the robot is 8.6 tall)
const FRAMES = { full: [4.5, 11], bust: [6.6, 6.9], head: [6.15, 3.4] };
function frameCam(cam, frame, pitch, ppu, size) {
  const [ty, vis] = FRAMES[frame] || FRAMES.full;
  const visH = frame === 'game' ? size / ppu : vis, d = visH / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  const cy = Math.cos(pitch), sy = Math.sin(pitch), tY = frame === 'game' ? 4.2 : ty;
  cam.position.set(0, tY + sy * d, cy * d); cam.lookAt(0, tY, 0);
}
export function renderRobotCanvas(o = {}) {
  if (!SRC_OK || !tripoReady()) { thumbsReady(); return null; }
  const rig = thumbRig(), size = Math.max(16, o.size | 0 || 160), { gl, st } = rig;
  if (rig.size !== size) { gl.setPixelRatio(1); gl.setSize(size, size, false); st.cam.aspect = 1; st.cam.updateProjectionMatrix(); rig.size = size; }
  const r = dress(o, 1);
  st.turn.add(r.g); st.turn.rotation.y = o.yaw ?? 0.5; st.setTeam(r.team);
  setPose(r, o.pose || 'idle');
  frameCam(st.cam, o.frame || 'full', o.pitch ?? (o.frame === 'game' ? 0.93 : 0.12), o.ppu ?? 5, size);
  gl.render(st.scene, st.cam);
  st.turn.remove(r.g); disposeRobot(r);
  return rig.canvas;
}

const thumbCache = new Map();
export function renderRobotThumb(o = {}) {
  const { cls = 0, skin = 0, team = 0, size = 160, yaw = 0.5, pose = 'idle', frame = 'full', face, fc = -1, fs = 0 } = o;
  const key = `${cls}|${skin}|${team}|${size}|${yaw}|${pose}|${frame}|${face ?? ''}|${fc}|${fs}`;
  let url = thumbCache.get(key); if (url) return url;
  const c = renderRobotCanvas({ ...o, cls, skin, team, size, yaw, pose, frame, face, fc, fs });
  if (!c) return '';
  url = c.toDataURL('image/png'); thumbCache.set(key, url);
  return url;
}
export const renderSkinThumb = (o) => renderRobotThumb({ frame: 'bust', cls: -1, ...o });
export const renderFaceThumb = (o) => renderRobotThumb({ frame: 'head', cls: -1, skin: o.skin ?? 0, yaw: 0, pitch: 0.02, ...o });
export const renderClassThumb = (o) => renderRobotThumb({ frame: 'full', ...o });

const slice = (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 120 }) : setTimeout(() => fn({ timeRemaining: () => 8 }), 0));
export function preloadRobotThumbs(team = 0, { cls = -1, size = 160, onProgress } = {}) {
  const jobs = [];
  SKINS.forEach((s, i) => jobs.push(['skins', i, { cls, skin: s.id, team, size, frame: 'bust' }]));
  CLASSES.forEach((c, i) => jobs.push(['classes', i, { cls: c.id, skin: 0, team, size, frame: 'full' }]));
  const out = { skins: [], classes: [] };
  return thumbsReady().then(() => new Promise((resolve) => {
    let n = 0;
    const run = (dl) => {
      let did = 0;
      while (n < jobs.length && did < 2 && (did === 0 || dl.timeRemaining() > 12)) { const [k, i, o] = jobs[n++]; out[k][i] = renderRobotThumb(o); did++; }
      onProgress?.(n / jobs.length);
      if (n < jobs.length) slice(run); else resolve(out);
    };
    slice(run);
  }));
}

// ---- live turntable for the loadout screen ----
const FRONT_YAW = 0.3; // facing the camera, a touch 3/4 so the face and the class gear both read
export function createPreview(R, canvas) {
  const noop = { set() {}, resize() {}, dispose() {} };
  if (!canvas) return noop;
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  setupRenderer(gl);
  const st = makeStage(gl), { scene, cam, turn } = st;
  cam.position.set(0, 5.2, 27); cam.lookAt(0, 4.8, 0);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.9, 0.3, 48), new THREE.MeshStandardMaterial({ color: 0x1b2238, roughness: 0.35, metalness: 0.85 })); base.position.y = -0.15; turn.add(base);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x39e6ff, toneMapped: false });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.7, 0.07, 8, 64), ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.02; turn.add(ring);
  // soft floor glow in the team colour + a cool kicker from the left for a nicer key/rim balance
  const gc = document.createElement('canvas'); gc.width = gc.height = 128; { const g2 = gc.getContext('2d'), gr = g2.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,.85)'); gr.addColorStop(0.45, 'rgba(255,255,255,.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, 128, 128); }
  const glowTex = new THREE.CanvasTexture(gc); glowTex.colorSpace = THREE.SRGBColorSpace;
  const glowMat2 = new THREE.MeshBasicMaterial({ map: glowTex, color: 0x39e6ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const floorGlow = new THREE.Mesh(new THREE.PlaneGeometry(15, 15), glowMat2); floorGlow.rotation.x = -Math.PI / 2; floorGlow.position.y = 0.04; turn.add(floorGlow);
  const kick = new THREE.DirectionalLight(0xbfd4ff, 0.8); kick.position.set(-7, 4, -3); scene.add(kick);
  let rob = null, alive = true, raf = 0, last = performance.now(), loopT = 0, refire = 0, faceDirty = false;
  const state = { cls: 0, skin: 0, team: 0, face: undefined, fc: -1, fs: 0, jet: false, hold: false, yaw: FRONT_YAW, spin: false, spinHold: 0, drag: null, releaseT: 0, gestureT: 4, clip: 'Idle' };

  // legacy clip names (the old robot file) and library names -> live-animator input
  const DANCES = ['dance_a', 'dance_b', 'dance_d', 'dance_house', 'dance_salsa2', 'dance_silly', 'dance_swing'];
  const ONE = { wave: 'wave', thumbsup: 'thumbs_up', jump: 'jump', punch: 'tackle', yes: 'thumbs_up', no: 'taunt', walkjump: 'jump' }; // short gestures: replay every few seconds while selected
  const inputFor = (name) => {
    const k = String(name || 'idle').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (k === 'idle' || k === 'standing' || k === 'sitting') return { stance: 'menu' };
    if (k === 'running' || k === 'run') return { vx: 0, vy: 30, speed: 30, speed01: 0.8, face: 0 };
    if (k === 'walking' || k === 'walk') return { vx: 0, vy: 9, speed: 9, speed01: 0.2, face: 0 };
    if (k === 'death') return { alive: false };
    if (k === 'dance') return { celebrate: DANCES[(Math.random() * DANCES.length) | 0] };
    if (k === 'celebrate') return { celebrate: true };
    if (ONE[k]) return { _one: ONE[k] };
    return rob?.R.anim.has(name) ? { celebrate: name } : { stance: 'menu' };
  };
  let inp = { alive: true, stance: 'menu' };
  const setClip = (name) => {
    if (!rob) return;
    refire = 0; rob.R.anim.stopAll(); inp = { alive: true, stance: 'menu', ...inputFor(name) };
    if (inp.alive === false) rob.R.anim.setDeath(Math.random() < 0.5 ? 'death_back' : 'death_forward', 1);
    if (inp._one) { rob.R.play(inp._one); refire = 3.4; }
  };
  const playOnce = (name) => {
    if (!rob) return;
    const k = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    rob.R.play(ONE[k] || (rob.R.anim.has(name) ? name : 'wave'));
  };
  const build = () => {
    if (!tripoReady()) return;
    if (rob) { turn.remove(rob.g); disposeRobot(rob); }
    rob = dress(state, 1); turn.add(rob.g);
    setClip(state.clip);
    st.setTeam(rob.team); ringMat.color.set(rob.team).multiplyScalar(2.5); glowMat2.color.set(rob.team).multiplyScalar(0.9);
    base.material.emissive = new THREE.Color(classById(state.cls).color).multiplyScalar(0.12);
  };
  // fit the whole robot (jetpack flames, blade) for any canvas shape; sharp up to ~900x1100 CSS px with the pixel ratio capped at 1.5
  const resize = () => {
    const w = canvas.clientWidth || canvas.width || 200, h = canvas.clientHeight || canvas.height || 240, dpr = Math.min(window.devicePixelRatio || 1, 1.5), asp = w / h;
    gl.setPixelRatio(dpr); gl.setSize(w, h, false); cam.aspect = asp; cam.updateProjectionMatrix();
    const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), d = Math.max(11.6 / 2 / t, 10.4 / asp / 2 / t);
    cam.position.set(0, 4.7 + d * 0.1, d); cam.lookAt(0, 4.4, 0);
  };
  const loop = (now) => {
    if (!alive) return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!canvas.isConnected || canvas.getClientRects().length === 0 || !rob) return; // hidden or still loading: skip the work
    // facing: front (slightly 3/4) with a tiny sway; click-drag spins it freely, ~2 s after release it eases back to the front along the shortest way; a class / skin / team change also turns back to the front
    state.spinHold -= dt;
    if (state.drag) { /* the pointer owns the angle */ }
    else if (state.spin && state.spinHold <= 0) turn.rotation.y += dt * 0.55;
    else if (state.releaseT > 0) { state.releaseT -= dt; }
    else { const tgt = (state.spin ? FRONT_YAW : state.yaw) + (state.spin ? 0 : Math.sin(loopT * 0.6) * 0.07); let d = (tgt - turn.rotation.y) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2; turn.rotation.y += d * Math.min(1, dt * (state.releaseT < 0 ? 3.5 : 7)); }
    loopT += dt;
    // idle variety: now and then a short gesture (never the bent-over idles)
    if (state.clip === 'Idle' && !state.drag && (state.gestureT -= dt) <= 0) { state.gestureT = 7 + Math.random() * 7; rob.R.play(['wave', 'flex', 'point', 'thumbs_up', 'taunt', 'cheer'][(Math.random() * 6) | 0]); }
    if (refire > 0 && (refire -= dt) <= 0) { rob.R.play(inp._one); refire = 3.4; }
    inp.holding = state.hold; inp.jetting = state.jet; if (state.jet) inp.onGround = false; else inp.onGround = true;
    rob.R.update(dt, loopT, inp);
    gl.render(scene, cam);
  };
  thumbsReady().then(() => { if (alive) build(); });
  resize(); raf = requestAnimationFrame(loop);
  // click-drag (mouse / touch / pen) turns the avatar; after the release it waits ~2 s, then eases back to face front
  canvas.style.touchAction = 'none'; canvas.style.pointerEvents = 'auto'; canvas.style.cursor = 'grab';
  const pd = (e) => { state.drag = { x: e.clientX, y0: turn.rotation.y, id: e.pointerId }; state.releaseT = 0; canvas.style.cursor = 'grabbing'; try { canvas.setPointerCapture(e.pointerId); } catch { /* capture is optional */ } };
  const pm = (e) => { if (state.drag && e.pointerId === state.drag.id) turn.rotation.y = state.drag.y0 + (e.clientX - state.drag.x) * 0.012; };
  const pu = (e) => { if (!state.drag) return; state.drag = null; state.releaseT = 2; state.spinHold = Math.max(state.spinHold, 0.01); canvas.style.cursor = 'grab'; };
  canvas.addEventListener('pointerdown', pd); canvas.addEventListener('pointermove', pm); canvas.addEventListener('pointerup', pu); canvas.addEventListener('pointercancel', pu);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null; ro?.observe(canvas);
  return {
    // set({ cls, skin, team, yaw (fixed angle), spin: true (turntable), jet, hold, clip: 'Dance' (looping, crossfaded), clipOnce: 'Wave' (one shot, then back to the looping clip) })
    set(o = {}) {
      if (o.yaw !== undefined && o.yaw !== null) { state.yaw = o.yaw; state.spin = false; } if (o.spin === true) { state.spin = true; state.spinHold = 2; } if (o.spin === false) state.spin = false;
      if (o.jet !== undefined) state.jet = !!o.jet; if (o.hold !== undefined) state.hold = !!o.hold;
      let rebuild = false; for (const k of ['cls', 'skin', 'team']) if (o[k] !== undefined && o[k] !== state[k]) { state[k] = o[k]; rebuild = true; }
      for (const k of ['face', 'fc', 'fs']) if (o[k] !== undefined && o[k] !== state[k]) { state[k] = o[k]; faceDirty = true; }
      if (faceDirty && rob && !rebuild) { rob.R.setFaceStyle(state.fc ?? -1, state.fs | 0); if (state.face !== undefined) rob.R.setFace(state.face); faceDirty = false; }
      if (o.clip !== undefined) state.clip = o.clip || 'Idle';
      if (rebuild) { state.spinHold = Math.max(state.spinHold, 1.6); state.releaseT = 0; build(); } else if (o.clip !== undefined) setClip(state.clip);
      if (o.clipOnce) playOnce(o.clipOnce);
    },
    resize, root: () => rob?.g,
    dispose() { alive = false; cancelAnimationFrame(raf); ro?.disconnect(); stages.delete(st); if (rob) disposeRobot(rob); gl.dispose(); gl.forceContextLoss?.(); },
  };
}

export { makeStage, setupRenderer, FRAMES };
