// The studio: a small private WebGL stage that shows one hero (spin it, click it to cheer) and makes the portrait tiles for the locker.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createHero } from '../../client/kaykit3d.js';

const H = 2.1, CYAN = 0x19e3ff, ORANGE = 0xff8a1f;
const env = new Map();
const envFor = (r) => { let t = env.get(r); if (!t) { const pm = new THREE.PMREMGenerator(r); t = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); env.set(r, t); } return t; };

// costume-colour tiles also feed the emissive channel, so the team glow comes from the character itself (same look as in the arena)
function neon(R, r) {
  const m = R.mesh?.material; if (!m?.map?.image) return;
  const im = m.map.image, S = im.width, T = S / 8, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  for (const ti of R.hero.team) { const x = (ti % 8) * T, y = Math.floor(ti / 8) * T; g.drawImage(im, x, y, T, T, x, y, T, T); }
  const tex = new THREE.CanvasTexture(c); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  m.emissiveMap = tex; m.emissive.set(0xffffff); m.emissiveIntensity = 0.3; m.envMap = envFor(r); m.envMapIntensity = 0.6; m.needsUpdate = true;
}

function rig(r) {
  const scene = new THREE.Scene(); scene.environment = envFor(r);
  scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x10182a, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(2.5, 4, 4); scene.add(key);
  const rimA = new THREE.DirectionalLight(CYAN, 3.2); rimA.position.set(-4, 2.5, -3); scene.add(rimA);
  const rimB = new THREE.DirectionalLight(ORANGE, 1.6); rimB.position.set(4, 1.5, -3); scene.add(rimB);
  return scene;
}

const ready = (R) => new Promise((res) => R.whenReady(res));
const pose = (R, t = 0) => { for (let i = 0; i < 14; i++) R.update(0.05, t + i * 0.05, { stance: 'menu', alive: true }); };

// ---------------------------------------------------------------- the big stage
export function createStage(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.setClearColor(0x000000, 0); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
  const scene = rig(r), cam = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
  const spinG = new THREE.Group(); scene.add(spinG);
  // the podium: glowing rings that breathe under the feet
  const mk = (a, b, col, op) => { const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); m.position.y = 0.02; scene.add(m); return m; };
  const ringA = mk(1.05, 1.13, CYAN, 0.95), ringB = mk(1.5, 1.54, CYAN, 0.5), ringC = mk(2.0, 2.03, 0x9a7bff, 0.3);
  const pad = new THREE.Mesh(new THREE.CircleGeometry(1.1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); pad.position.y = 0.015; scene.add(pad);
  let R = null, token = 0, yaw = 0.35, vyaw = 0, drag = null, cheerT = 0, t = 0, run = false, raf = 0, last = 0, rot = 0, kind = null;
  const size = () => { const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1; r.setSize(w, h, false); cam.aspect = w / h; const d = 7.2 / Math.min(1, cam.aspect * 1.05); cam.position.set(0, 1.5, d); cam.lookAt(0, 1.0, 0); cam.updateProjectionMatrix(); };
  const ro = new ResizeObserver(size); ro.observe(canvas); size();
  async function show(id, kit = 0, team = 0) {
    const my = ++token, N = createHero({ hero: id, team, kit, scale: 1 }); await ready(N);
    if (my !== token) { N.dispose(); return; }
    N.root.scale.setScalar(H / N.height); neon(N, r); pose(N);
    if (R) { spinG.remove(R.root); R.dispose(); }
    R = N; spinG.add(R.root); R.root.position.y = 0; kind = id + kit; rot = 0; R.pop = 0; // pop: lands with a small bounce
  }
  const down = (e) => { drag = { x: e.clientX, moved: 0 }; canvas.setPointerCapture(e.pointerId); };
  const move = (e) => { if (!drag) return; const dx = e.clientX - drag.x; drag.x = e.clientX; drag.moved += Math.abs(dx); yaw += dx * 0.012; vyaw = dx * 0.012 * 60; };
  const up = () => { if (drag && drag.moved < 6 && R) cheerT = 1.9; drag = null; };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', () => { drag = null; });
  function tick(now) {
    raf = requestAnimationFrame(tick); const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; t += dt;
    if (!drag) { yaw += vyaw * dt; vyaw *= Math.pow(0.04, dt); if (Math.abs(vyaw) < 0.2) yaw += dt * 0.35; }
    spinG.rotation.y = yaw;
    if (R?.ready) {
      cheerT = Math.max(0, cheerT - dt); R.update(dt, t, { stance: 'menu', alive: true, celebrate: cheerT > 0 });
      R.pop = Math.min(1, (R.pop || 0) + dt * 3.2); const k = R.pop, sq = 1 + Math.sin(k * Math.PI * 2.2) * (1 - k) * 0.1; R.root.scale.y = H / R.height * sq;
    }
    const b = 0.5 + 0.5 * Math.sin(t * 2.2); ringA.material.opacity = 0.7 + b * 0.3; ringB.scale.setScalar(1 + b * 0.05); ringB.material.opacity = 0.35 + b * 0.2; ringC.rotation.y = t * 0.2; pad.material.opacity = 0.1 + b * 0.08;
    r.render(scene, cam);
  }
  return {
    show, get kind() { return kind; }, size,
    start() { if (run) return; run = true; last = performance.now(); size(); raf = requestAnimationFrame(tick); },
    stop() { run = false; cancelAnimationFrame(raf); },
    cheer() { cheerT = 1.9; },
  };
}

// ---------------------------------------------------------------- portraits (one at a time, cached)
let pr = null, prScene = null, prCam = null;
const cache = new Map();
let chain = Promise.resolve();
export function portrait(id, kit = 0) {
  const key = id + '|' + kit; if (cache.has(key)) return cache.get(key);
  const p = (chain = chain.then(async () => {
    if (!pr) {
      const cv = document.createElement('canvas'); cv.width = 240; cv.height = 300;
      pr = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true }); pr.setClearColor(0x000000, 0); pr.outputColorSpace = THREE.SRGBColorSpace; pr.toneMapping = THREE.ACESFilmicToneMapping;
      prScene = rig(pr); prCam = new THREE.PerspectiveCamera(24, 0.8, 0.1, 30); prCam.position.set(0.5, 1.62, 4.0); prCam.lookAt(0, 1.38, 0);
    }
    const R = createHero({ hero: id, team: 0, kit, scale: 1 }); await ready(R);
    R.root.rotation.y = -0.35; neon(R, pr); pose(R); R.root.updateMatrixWorld(true); const bx = new THREE.Box3().setFromObject(R.root); const bh = Math.max(0.3, bx.max.y - bx.min.y); R.root.scale.setScalar(H / bh); R.root.position.set(0, 0, 0); R.root.updateMatrixWorld(true); bx.setFromObject(R.root); R.root.position.y -= bx.min.y; prScene.add(R.root);
    pr.render(prScene, prCam); const url = pr.domElement.toDataURL('image/png');
    prScene.remove(R.root); R.dispose(); return url;
  }).catch((e) => { console.warn('portrait', id, e); return ''; }));
  cache.set(key, p); return p;
}
