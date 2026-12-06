// Look pitch: "Twilight Arena". One playable scene, three moods, three team-colour palettes.
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createHero, TEAM_STYLE } from '../../client/kaykit3d.js';
import { createLaserLayer, LASER_MAPS, TIER_NAMES, CLASS_LIST } from './lasersim.js';
import { buildVenue } from './venue.js';

const $ = (s) => document.querySelector(s);
const rnd = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const C = (h) => new THREE.Color(h);

// ------------------------------------------------------------------ presets
const MOODS = {
  Day: { top: 0x8fb4e8, mid: 0xc9dcf5, hor: 0xf3f6fc, fog: 0xe3ebf6, fogD: 0.0030, hemiS: 0xeaf1ff, hemiG: 0x8c96ab, hemiI: 0.55, key: 0xfff4e4, keyI: 1.7, neon: 1.25, bloom: 0.22, floor: 0xdfe4ee, floorO: 0.82, expo: 0.9, sky: 0.2 },
  Golden: { top: 0x6f86c8, mid: 0xf2b6a0, hor: 0xffe2b8, fog: 0xf2d8c4, fogD: 0.0046, hemiS: 0xffe6d0, hemiG: 0x8f8aa8, hemiI: 1.0, key: 0xffc98a, keyI: 3.1, neon: 1.4, bloom: 0.28, floor: 0xfff0e2, floorO: 0.82, expo: 1.02, sky: 0.8 },
  Night: { top: 0x070d24, mid: 0x1a2c5c, hor: 0x4a6a9a, fog: 0x1a2744, fogD: 0.006, hemiS: 0x8aa8e8, hemiG: 0x2a3250, hemiI: 0.75, key: 0xb8d4ff, keyI: 1.7, neon: 1.9, bloom: 0.5, floor: 0xc4cfe8, floorO: 0.86, expo: 1.0, sky: 0.6 },
};
const PALS = [
  { name: 'Cyan / Orange', a: 0x19d9ff, b: 0xff8a1f, acc: 0x3a7bff },
  { name: 'Lime / Violet', a: 0xb6ff2e, b: 0xa56bff, acc: 0x19e3ff },
  { name: 'Cyan / Magenta', a: 0x19e3ff, b: 0xff3df0, acc: 0x8a5cff },
];
const qs = new URLSearchParams(location.search), palIdx = clamp(+qs.get('pal') || 0, 0, PALS.length - 1);
{ const hsl = {}; PALS[palIdx] && [PALS[palIdx].a, PALS[palIdx].b].forEach((h, i) => { new THREE.Color(h).getHSL(hsl); TEAM_STYLE[i].hue = hsl.h * 360; }); } // costume tiles take the palette hue, so the glow comes from the character's own colours
const CAMS = {
  Game: { dist: 46, tilt: 44, fov: 38, follow: 0.35, sway: 0 },
  Action: { dist: 17, tilt: 20, fov: 54, follow: 0.9, sway: 0 },
  Broadcast: { dist: 58, tilt: 30, fov: 34, follow: 0.1, sway: 1 },
  Hero: { dist: 9, tilt: 12, fov: 40, follow: 1, sway: 1, lookY: 1.8 },
};

// ------------------------------------------------------------------ renderer
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x7a4fc0, 0.0075);
const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 900);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.55, 0.45, 1.15);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ------------------------------------------------------------------ neon materials (shared: one colour change re-lights everything)
const mk = () => new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
const mkAdd = (op = 1) => new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
const NEON = { a: mk(), b: mk(), acc: mk(), white: mk(), aAdd: mkAdd(0.5), bAdd: mkAdd(0.5), accAdd: mkAdd(0.35), aGlow: mkAdd(0.18), bGlow: mkAdd(0.18) };
const neonBase = { a: C(0x19e3ff), b: C(0xff3df0), acc: C(0x8a5cff), white: C(0xffffff) };
const applyNeon = (k) => {
  const m = { a: neonBase.a, b: neonBase.b, acc: neonBase.acc, white: neonBase.white };
  NEON.a.color.copy(m.a).multiplyScalar(k); NEON.b.color.copy(m.b).multiplyScalar(k); NEON.acc.color.copy(m.acc).multiplyScalar(k); NEON.white.color.copy(m.white).multiplyScalar(k * 0.6);
  NEON.aAdd.color.copy(m.a).multiplyScalar(k); NEON.bAdd.color.copy(m.b).multiplyScalar(k); NEON.accAdd.color.copy(m.acc).multiplyScalar(k);
  NEON.aGlow.color.copy(m.a).multiplyScalar(k); NEON.bGlow.color.copy(m.b).multiplyScalar(k);
};

// ------------------------------------------------------------------ sky
const skyU = { top: { value: C(0) }, mid: { value: C(0) }, hor: { value: C(0) }, glow: { value: 1 } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `varying vec3 vP; uniform vec3 top, mid, hor; uniform float glow;
    float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
    void main(){
      float y = clamp(vP.y, -0.1, 1.0);
      vec3 c = mix(hor, mid, smoothstep(0.0, 0.28, y));
      c = mix(c, top, smoothstep(0.22, 0.85, y));
      float sun = pow(max(0.0, dot(normalize(vP), normalize(vec3(-0.35, 0.06, -1.0)))), 24.0);
      c += hor * sun * 0.9 * glow;
      vec2 sp = floor(vP.xz / max(vP.y, 0.05) * 60.0);
      float star = step(0.9965, h21(sp)) * smoothstep(0.35, 0.8, y) * (1.0 - glow * 0.7);
      c += vec3(star);
      gl_FragColor = vec4(c, 1.0);
    }`,
}));
scene.add(sky);

// ------------------------------------------------------------------ lights
const hemi = new THREE.HemisphereLight(0xeaf1ff, 0x9aa4b8, 1);
scene.add(hemi);
const key = new THREE.DirectionalLight(0xfff4e4, 2.9);
key.position.set(-18, 40, 26); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.04;
Object.assign(key.shadow.camera, { left: -42, right: 42, top: 30, bottom: -30, near: 5, far: 120 });
scene.add(key);
const lA = new THREE.PointLight(0x19e3ff, 60, 34, 1.6); lA.position.set(-22, 4, 0); scene.add(lA);
const lB = new THREE.PointLight(0xff3df0, 60, 34, 1.6); lB.position.set(22, 4, 0); scene.add(lB);
const lAcc = new THREE.PointLight(0x8a5cff, 40, 50, 1.4); lAcc.position.set(0, 14, -22); scene.add(lAcc);

// ------------------------------------------------------------------ helpers
const world = new THREE.Group(); scene.add(world); // the venue: turns 90 degrees between Laser (left/right) and Disc (top/bottom)
const far = new THREE.Group(); scene.add(far); // distant skyline stays put
// ------------------------------------------------------------------ the venue (see venue.js) + a mirror under the court deck
const venue = buildVenue({ world, far, scene, renderer, NEON, neonBase });
const stoneMat = venue.stoneMat, floorMat = venue.floorMat;
const reflector = new Reflector(new THREE.PlaneGeometry(52, 27), { textureWidth: 1024, textureHeight: 1024, color: 0xdfe8ff, clipBias: 0.003 });
reflector.rotation.x = -Math.PI / 2; reflector.position.y = 0.005; world.add(reflector);

// ------------------------------------------------------------------ heroes
const ROSTER_A = ['protagonist-a', 'ranger', 'rogue', 'helper-a'], ROSTER_B = ['protagonist-b', 'mage', 'engineer', 'helper-b']; // 4 a side: the laser arena is 4v4, the disc arena uses the first 3
const heroes = [];
const neonAcc = (R, team) => { // the glow lives in the character's own skin: costume-colour tiles of the palette texture also feed the emissive channel
  const m = R.mesh.material, im = m.map.image, S = im.width, T = S / 8, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  for (const ti of R.hero.team) { const x = (ti % 8) * T, y = Math.floor(ti / 8) * T; g.drawImage(im, x, y, T, T, x, y, T, T); }
  const tex = new THREE.CanvasTexture(cv); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  m.emissiveMap = tex; m.emissive.set(0xffffff); m.emissiveIntensity = 0.55; m.needsUpdate = true;
  const aura = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 40), team === 0 ? NEON.aAdd : NEON.bAdd); aura.rotation.x = -Math.PI / 2; aura.position.y = 0.05; R.root.add(aura); R.aura = aura;
};
// court space: u runs along the length (team 0 at -u), v across. Laser mode maps it to world (u, v); Disc mode turns the court so teams sit top/bottom: world (v, -u)
let mode = qs.get('mode') === 'disc' ? 'disc' : 'laser';
const W = (u, v, out = new THREE.Vector3()) => (mode === 'disc' ? out.set(v, 0, -u) : out.set(u, 0, v));
const bounds = () => (mode === 'disc' ? { x: 12.8, z: 25 } : { x: 25, z: 12.8 });
const spawn = (id, team, u, v, isPlayer = false) => {
  const R = createHero({ hero: id, team, scale: 1.5 });
  scene.add(R.root);
  const H = { R, team, id, isPlayer, home: [u, v], p: new THREE.Vector3(), v: new THREE.Vector3(), face: 0, tgt: new THREE.Vector3(), wait: rnd(0, 2), dash: 0, throwAt: rnd(2, 5) };
  R.whenReady(() => { neonAcc(R, team); R.root.traverse((o) => { if (o.isMesh && o.material?.map) { o.castShadow = true; } }); });
  heroes.push(H); return H;
};
ROSTER_A.forEach((id, i) => spawn(id, 0, -14 + (i % 2) * 2, -9 + i * 6, i === 0));
ROSTER_B.forEach((id, i) => spawn(id, 1, 14 - (i % 2) * 2, -9 + i * 6));
const player = heroes[0];
const SPARE = new Set([3, 7]); // 4th hero of each team: only the laser arena uses them
const hexOf = (n) => `#${n.toString(16).padStart(6, '0')}`;
const laser = createLaserLayer({ scene, NEON, neonBase, heroes, stone: stoneMat, input: () => laserInput(), teamNames: () => PALS[palIdx].name.split(' / ').map((name, i) => ({ name, color: hexOf(i ? PALS[palIdx].b : PALS[palIdx].a) })) });
document.documentElement.style.setProperty('--ta', hexOf(PALS[palIdx].a)); document.documentElement.style.setProperty('--tb', hexOf(PALS[palIdx].b));
const setLayout = () => {
  world.rotation.y = mode === 'disc' ? Math.PI / 2 : 0;
  W(-22, 0, lA.position).y = 4; W(22, 0, lB.position).y = 4;
  const fwd = W(1, 0).sub(W(0, 0));
  heroes.forEach((H, i) => {
    H.R.root.visible = !(mode === 'disc' && SPARE.has(i));
    W(H.home[0], H.home[1], H.p); H.tgt.copy(H.p); H.v.set(0, 0, 0);
    H.face = Math.atan2(fwd.x, fwd.z) + (H.team === 0 ? 0 : Math.PI); H.R.root.rotation.y = H.face; H.R.root.position.copy(H.p);
  });
  Object.assign(CAMS.Game, mode === 'disc' ? { dist: 66, tilt: 56, fov: 24, follow: 0.25, followZ: 0.8, fitW: false } : { dist: 82, tilt: 47, fov: 24, follow: 0, followZ: 0, fitW: true });
  camYaw = 0.12;
  if (camName === 'Game') { camTilt = CAMS.Game.tilt; const t = document.querySelector('#tilt'); if (t) t.value = camTilt; }
  key.shadow.camera.top = mode === 'disc' ? 34 : 22; key.shadow.camera.bottom = -key.shadow.camera.top; key.shadow.camera.updateProjectionMatrix();
};

// ------------------------------------------------------------------ discs + trails
const discs = [], rings = [];
const discGeo = new THREE.TorusGeometry(0.7, 0.13, 10, 36), discCore = new THREE.CircleGeometry(0.58, 32);
const TRAIL_N = 28;
function throwDisc(from, to, team, curve = rnd(-1, 1) * 5) {
  const g = new THREE.Group(), mat = team === 0 ? NEON.a : NEON.b;
  const ring = new THREE.Mesh(discGeo, mat), core = new THREE.Mesh(discCore, team === 0 ? NEON.aAdd : NEON.bAdd), inner = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.05, 8, 24), NEON.white);
  for (const m of [ring, core, inner]) m.rotation.x = Math.PI / 2; g.add(ring, core, inner);
  const trailGeo = new THREE.BufferGeometry(); trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_N * 2 * 3), 3)); trailGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRAIL_N * 2 * 3), 3));
  const idx = []; for (let i = 0; i < TRAIL_N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } trailGeo.setIndex(idx);
  const trail = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); trail.frustumCorners = false; trail.frustumCulled = false;
  scene.add(g, trail);
  const mid = from.clone().lerp(to, 0.5), dir = to.clone().sub(from).setY(0).normalize(), side = new THREE.Vector3(-dir.z, 0, dir.x);
  const ctrl = mid.add(side.multiplyScalar(curve));
  discs.push({ g, trail, from: from.clone(), to: to.clone(), ctrl, t: 0, dur: clamp(from.distanceTo(to) / 26, 0.5, 1.1), team, pts: [] });
}
const bez = (a, c, b, u, out) => { const k = 1 - u; return out.set(k * k * a.x + 2 * k * u * c.x + u * u * b.x, 0, k * k * a.z + 2 * k * u * c.z + u * u * b.z); };
const impact = (p, team) => { const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), (team === 0 ? NEON.aAdd : NEON.bAdd).clone()); m.rotation.x = -Math.PI / 2; m.position.set(p.x, 0.05, p.z); scene.add(m); rings.push({ m, t: 0 }); };
const stepDiscs = (dt) => {
  for (let i = discs.length - 1; i >= 0; i--) {
    const d = discs[i]; d.t += dt / d.dur; const u = Math.min(1, d.t), p = bez(d.from, d.ctrl, d.to, u, new THREE.Vector3());
    p.y = 1.5 + Math.sin(Math.PI * u) * 0.9; d.g.position.copy(p); d.g.rotation.y += dt * 22; d.g.rotation.z = Math.sin(d.t * 6) * 0.2;
    d.pts.unshift(p.clone()); if (d.pts.length > TRAIL_N) d.pts.pop();
    const pos = d.trail.geometry.attributes.position, col = d.trail.geometry.attributes.color, base = d.team === 0 ? neonBase.a : neonBase.b;
    for (let k = 0; k < TRAIL_N; k++) {
      const a = d.pts[Math.min(k, d.pts.length - 1)], b = d.pts[Math.min(k + 1, d.pts.length - 1)], w = (1 - k / TRAIL_N) * 0.75;
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l, f = Math.pow(1 - k / TRAIL_N, 1.6) * 1.6 * (d.t > 1 ? Math.max(0, 1 - (d.t - 1) * 3) : 1);
      pos.setXYZ(k * 2, a.x + nx * w, a.y, a.z + nz * w); pos.setXYZ(k * 2 + 1, a.x - nx * w, a.y, a.z - nz * w);
      col.setXYZ(k * 2, base.r * f, base.g * f, base.b * f); col.setXYZ(k * 2 + 1, base.r * f, base.g * f, base.b * f);
    }
    pos.needsUpdate = col.needsUpdate = true;
    if (d.t >= 1 && !d.hit) { d.hit = true; impact(d.to, d.team); scene.remove(d.g); }
    if (d.t > 1.5) { scene.remove(d.trail); d.trail.geometry.dispose(); d.trail.material.dispose(); discs.splice(i, 1); }
  }
  for (let i = rings.length - 1; i >= 0; i--) { const r = rings[i]; r.t += dt * 1.6; r.m.scale.setScalar(1 + r.t * 5); r.m.material.opacity = Math.max(0, 0.9 - r.t); if (r.t > 1) { scene.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); rings.splice(i, 1); } }
};

// ------------------------------------------------------------------ rain
const RAIN = 1400, rainGeo = new THREE.BufferGeometry(), rainPos = new Float32Array(RAIN * 6);
for (let i = 0; i < RAIN; i++) { const x = rnd(-40, 40), y = rnd(0, 30), z = rnd(-30, 30); rainPos.set([x, y, z, x - 0.05, y + 1.2, z], i * 6); }
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
rain.visible = false; rain.frustumCulled = false; scene.add(rain);
const stepRain = (dt) => { if (!rain.visible) return; const p = rainGeo.attributes.position.array; for (let i = 0; i < RAIN; i++) { const o = i * 6; p[o + 1] -= dt * 30; p[o + 4] -= dt * 30; if (p[o + 1] < 0) { p[o + 1] += 30; p[o + 4] += 30; } } rainGeo.attributes.position.needsUpdate = true; };

// ------------------------------------------------------------------ game-ish behaviour
const keys = new Set(), latch = { dash: false, ab: false };
addEventListener('keydown', (e) => {
  if (e.repeat) { if (e.code === 'Space') e.preventDefault(); return; }
  keys.add(e.code);
  if (e.code === 'Space') { player.dash = 0.28; latch.dash = true; e.preventDefault(); }
  if (e.code === 'KeyE' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') latch.ab = true;
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
canvas.addEventListener('pointerdown', (e) => {
  if (laser.active) return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
  const hit = ray.ray.intersectPlane(floorPlane, new THREE.Vector3()); if (!hit) return;
  const b = bounds(); hit.x = clamp(hit.x, -b.x, b.x); hit.z = clamp(hit.z, -b.z, b.z);
  const hand = player.p.clone(); hand.y = 1.5; player.face = Math.atan2(hit.x - player.p.x, hit.z - player.p.z);
  throwDisc(hand, hit, 0, rnd(-4, 4)); player.R.anim.release();
});
const camDir = new THREE.Vector3();
const laserInput = () => { // camera-relative: W goes up the screen
  const f = camDir, mv = { mx: 0, mz: 0 }, up = keys.has('KeyW') || keys.has('ArrowUp'), dn = keys.has('KeyS') || keys.has('ArrowDown'), rt = keys.has('KeyD') || keys.has('ArrowRight'), lf = keys.has('KeyA') || keys.has('ArrowLeft');
  const fy = (up ? 1 : 0) - (dn ? 1 : 0), rx = (rt ? 1 : 0) - (lf ? 1 : 0);
  mv.mx = f.x * fy - f.z * rx; mv.mz = f.z * fy + f.x * rx;
  const l = Math.hypot(mv.mx, mv.mz); if (l > 1) { mv.mx /= l; mv.mz /= l; }
  const out = { ...mv, dash: latch.dash, ab: latch.ab || keys.has('KeyE') || keys.has('ShiftLeft') || keys.has('ShiftRight') };
  latch.dash = latch.ab = false; return out;
};
const stepHero = (H, dt, t) => {
  const half = H.team === 0 ? -1 : 1, speed = 8.5 + (H.dash > 0 ? 9 : 0);
  if (H.isPlayer) {
    const f = camDir.clone(), r = new THREE.Vector3(-f.z, 0, f.x); // camera-relative: W goes up the screen
    const mv = new THREE.Vector3(); if (keys.has('KeyW') || keys.has('ArrowUp')) mv.add(f); if (keys.has('KeyS') || keys.has('ArrowDown')) mv.sub(f); if (keys.has('KeyD') || keys.has('ArrowRight')) mv.add(r); if (keys.has('KeyA') || keys.has('ArrowLeft')) mv.sub(r);
    if (mv.lengthSq() > 0) { mv.normalize().multiplyScalar(speed); H.face = Math.atan2(mv.x, mv.z); }
    H.v.lerp(mv, Math.min(1, dt * 12));
  } else {
    H.wait -= dt; if (H.wait <= 0 || H.p.distanceTo(H.tgt) < 1) { H.tgt.copy(W(clamp(rnd(2, 22) * half + rnd(-3, 3), -24, 24), rnd(-11, 11))); H.wait = rnd(1.5, 4); }
    const to = H.tgt.clone().sub(H.p); to.y = 0; const d = to.length(); const want = d > 0.6 ? to.normalize().multiplyScalar(speed * 0.62) : new THREE.Vector3();
    H.v.lerp(want, Math.min(1, dt * 6)); if (want.lengthSq() > 0) H.face = Math.atan2(want.x, want.z);
    H.throwAt -= dt;
    if (H.throwAt <= 0) { H.throwAt = rnd(2.2, 5); const foes = heroes.filter((o) => o.team !== H.team), foe = foes[Math.floor(Math.random() * foes.length)]; const hand = H.p.clone(); hand.y = 1.5; H.face = Math.atan2(foe.p.x - H.p.x, foe.p.z - H.p.z); throwDisc(hand, foe.p.clone(), H.team); H.R.anim.release(); }
  }
  if (H.dash > 0) { H.dash -= dt; if (Math.random() < 0.5) impact(H.p, H.team); }
  H.p.addScaledVector(H.v, dt); { const b = bounds(); H.p.x = clamp(H.p.x, -b.x, b.x); H.p.z = clamp(H.p.z, -b.z, b.z); }
  const R = H.R, sp = H.v.length();
  R.root.position.copy(H.p);
  let dy = H.face - R.root.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); R.root.rotation.y += dy * Math.min(1, dt * 12);
  R.update(dt, t, { vx: H.v.x, vy: H.v.z, face: R.root.rotation.y, speed01: clamp(sp / 8.5, 0, 1.3) * 0.74, alive: true });
  if (R.aura) { R.aura.scale.setScalar(1 + Math.sin(t * 4 + H.p.x) * 0.05 + (H.dash > 0 ? 0.6 : 0)); }
};

// ------------------------------------------------------------------ camera
let camName = 'Game', camTilt = 44, camYaw = 0;
const camPos = new THREE.Vector3(0, 30, 28), camLook = new THREE.Vector3();
const stepCamera = (dt, t) => {
  const c = CAMS[camName], tilt = THREE.MathUtils.degToRad(camTilt), yaw = camName === 'Hero' ? player.R.root.rotation.y + Math.sin(t * 0.5) * 0.6 : camYaw + (c.sway ? Math.sin(t * 0.15) * 0.45 : 0); // Hero cam films the player from the front
  const focus = new THREE.Vector3(player.p.x * c.follow, c.lookY || 0, player.p.z * (c.followZ ?? c.follow * (c.follow === 1 ? 1 : 0.6)) - (camName === 'Action' ? 2 : 0));
  const want = focus.clone().add(new THREE.Vector3(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt)).multiplyScalar(c.dist));
  camPos.lerp(want, Math.min(1, dt * 3)); camLook.lerp(focus, Math.min(1, dt * 4));
  const fit = c.fitW ? Math.max(1, 1.78 / camera.aspect) : 1, tfov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) * fit)); // keep the whole court width in view on narrow windows
  camera.position.copy(camPos); camera.lookAt(camLook); camera.fov = lerp(camera.fov, tfov, Math.min(1, dt * 3)); camera.updateProjectionMatrix();
  camera.getWorldDirection(camDir); camDir.y = 0; camDir.normalize(); // floor direction the camera looks along
};

// ------------------------------------------------------------------ mood blending
const mood = { ...MOODS.Day, top: C(MOODS.Day.top), mid: C(MOODS.Day.mid), hor: C(MOODS.Day.hor), fog: C(MOODS.Day.fog), hemiS: C(MOODS.Day.hemiS), hemiG: C(MOODS.Day.hemiG), key: C(MOODS.Day.key), floor: C(MOODS.Day.floor) };
scene.fog.density = MOODS.Day.fogD;
let moodT = MOODS.Day, palT = PALS[palIdx], paletteK = 1;
neonBase.a.set(palT.a); neonBase.b.set(palT.b); neonBase.acc.set(palT.acc);
const blendMood = (dt) => {
  const k = Math.min(1, dt * 2.5);
  for (const n of ['top', 'mid', 'hor', 'fog', 'hemiS', 'hemiG', 'key', 'floor']) mood[n].lerp(C(moodT[n]), k);
  for (const n of ['fogD', 'hemiI', 'keyI', 'neon', 'bloom', 'floorO', 'expo', 'sky']) mood[n] = lerp(mood[n], moodT[n], k);
  skyU.top.value.copy(mood.top); skyU.mid.value.copy(mood.mid); skyU.hor.value.copy(mood.hor); skyU.glow.value = mood.sky;
  scene.fog.color.copy(mood.fog); scene.fog.density = mood.fogD;
  hemi.color.copy(mood.hemiS); hemi.groundColor.copy(mood.hemiG); hemi.intensity = mood.hemiI; key.color.copy(mood.key); key.intensity = mood.keyI;
  floorMat.color.copy(mood.floor); floorMat.opacity = mood.floorO; bloom.strength = mood.bloom; renderer.toneMappingExposure = mood.expo;
  neonBase.a.lerp(C(palT.a), k); neonBase.b.lerp(C(palT.b), k); neonBase.acc.lerp(C(palT.acc), k);
  applyNeon(mood.neon);
  lA.color.copy(neonBase.a); lB.color.copy(neonBase.b); lAcc.color.copy(neonBase.acc);
  for (const m of venue.gates) m.material.color.copy(neonBase[m.userData.gate]).multiplyScalar(mood.neon * 0.7);
};

// ------------------------------------------------------------------ UI
const seg = (id, items, cur, on, cls = '') => {
  const root = $(id); root.innerHTML = '';
  items.forEach((it, i) => { const b = document.createElement('button'); b.innerHTML = it.html || it; b.className = i === cur ? 'on ' + cls : ''; b.onclick = () => { [...root.children].forEach((c) => (c.className = '')); b.className = 'on ' + cls; on(i); }; root.appendChild(b); });
};
seg('#g-mood', Object.keys(MOODS), 0, (i) => { moodT = MOODS[Object.keys(MOODS)[i]]; });
seg('#g-pal', PALS.map((p) => ({ html: `<span class="sw" style="background:#${p.a.toString(16).padStart(6, '0')}"></span><span class="sw" style="background:#${p.b.toString(16).padStart(6, '0')}"></span>${p.name.split(' / ')[0][0]}/${p.name.split(' / ')[1][0]}` })), palIdx, (i) => { location.search = `?pal=${i}&mode=${mode}`; }, 'pink'); // heroes are recoloured at load, so a palette change reloads
const laserOpts = { mapId: 'core', tier: 1, cls: 1 };
const syncMode = () => {
  if (mode === 'disc') laser.stop();
  setLayout();
  for (const el of document.querySelectorAll('.lz')) el.style.display = mode === 'laser' ? '' : 'none';
  if (mode === 'laser') { laser.start(laserOpts); camName = 'Game'; }
  $('#hint').innerHTML = mode === 'laser' ? '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move &nbsp;·&nbsp; <kbd>Space</kbd> dash &nbsp;·&nbsp; <kbd>E</kbd> class ability' : '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move &nbsp;·&nbsp; click = throw disc &nbsp;·&nbsp; <kbd>Space</kbd> dash';
};
seg('#g-mode', ['Laser · left/right', 'Disc · top/bottom'], mode === 'disc' ? 1 : 0, (i) => { mode = i ? 'disc' : 'laser'; syncMode(); }, 'green');
seg('#g-tier', TIER_NAMES, laserOpts.tier, (i) => { laserOpts.tier = i; laser.start(laserOpts); }, 'pink');
seg('#g-cls', CLASS_LIST.map((c) => ({ html: `<span class="sw" style="background:${c.color}"></span>${c.name}` })), laserOpts.cls, (i) => { laserOpts.cls = i; laser.start(laserOpts); }, 'green');
{
  const sel = document.createElement('select'); sel.id = 'sel-map';
  for (const m of LASER_MAPS) { const o = document.createElement('option'); o.value = m.id; o.textContent = m.name; sel.appendChild(o); }
  sel.onchange = () => { laserOpts.mapId = sel.value; laser.start(laserOpts); sel.blur(); };
  $('#g-map').appendChild(sel);
}
syncMode();
seg('#g-cam', Object.keys(CAMS), 0, (i) => { camName = Object.keys(CAMS)[i]; camTilt = CAMS[camName].tilt; $('#tilt').value = camTilt; }, 'green');
$('#tilt').oninput = (e) => { camTilt = +e.target.value; };
const fx = { Rain: false, Reflect: true, Bloom: true };
{
  const root = $('#g-fx');
  for (const n of Object.keys(fx)) { const b = document.createElement('button'); b.textContent = n; b.className = fx[n] ? 'on' : ''; b.onclick = () => { fx[n] = !fx[n]; b.className = fx[n] ? 'on' : ''; if (n === 'Rain') rain.visible = fx[n]; if (n === 'Reflect') reflector.visible = fx[n]; if (n === 'Bloom') bloom.enabled = fx[n]; }; root.appendChild(b); }
}
$('#b-theme').onclick = (e) => { const d = document.documentElement.dataset.theme === 'dark'; document.documentElement.dataset.theme = d ? 'light' : 'dark'; e.target.textContent = d ? 'Dark page' : 'Light page'; };
$('#b-dock').onclick = (e) => { const d = $('#dock'); d.style.display = d.style.display === 'none' ? '' : 'none'; e.target.className = d.style.display === 'none' ? '' : 'on'; };
$('#b-notes').onclick = (e) => { const n = $('#notes'); n.style.display = n.style.display === 'none' ? '' : 'none'; e.target.className = n.style.display === 'none' ? '' : 'on'; };

// ------------------------------------------------------------------ loop
const resize = () => { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); composer.setSize(w, h); bloom.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();
let ms = 0, shown = 0, last = performance.now(), T = 0; const startT = last; renderer.info.autoReset = false;
renderer.setAnimationLoop(() => {
  const c0 = performance.now(), dt = Math.min((c0 - last) / 1000, 0.05); last = c0; T += dt; const t = T;
  blendMood(dt); stepCamera(dt, t);
  if (laser.active) laser.step(dt, t);
  else for (const H of heroes) { stepHero(H, dt, t); if (!H.isPlayer && !SPARE.has(heroes.indexOf(H))) H.R.root.visible = camName !== 'Hero'; }
  stepDiscs(dt); stepRain(dt); venue.update(t);
  rain.position.set(camLook.x, 0, camLook.z);
  renderer.info.reset(); composer.render();
  ms = lerp(ms, performance.now() - c0, 0.05);
  if (performance.now() - shown > 500) { shown = performance.now(); $('#perf').textContent = `CPU ${ms.toFixed(1)} ms/frame · ${renderer.info.render.calls} draws`; }
  const l = $('#load'); if (l && performance.now() - startT > 1200) { l.style.opacity = 0; setTimeout(() => l.remove(), 600); }
});
window.__pitch = { heroes, scene, THREE, laser, setCam: (n) => { camName = n; } };
