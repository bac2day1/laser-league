// Contact sheet for the Mixamo robot (dev only).  Query:
//   cells=run@0,run@0.25,walk@0.5   clip@phase (0..1; "rest" = bind pose; "sim:NAME" = run the live animator with preset inputs for 2 s then freeze)
//   cols=6  cell=260  team=0|1|hex  q=0|1|2  yaw=0..360 (camera orbit, deg)  fov  cd (camera distance)  cy (target height)  zoom=head|bust|full  paint=head,torso,arms,legs
//   glb=full|raw   (raw = unmodified assets/tripo/robo_rigged.glb)   bg=hex   stamp=<cache buster>
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadTripoRobot, createRobot, tripoExtraReady } from '../tripobot3d.js';

const Q = new URLSearchParams(location.search);
const cells = (Q.get('cells') || 'rest@0').split(',');
const cols = +(Q.get('cols') || Math.min(cells.length, 6)), rows = Math.ceil(cells.length / cols);
const cell = +(Q.get('cell') || Math.floor(Math.min(innerWidth / cols, innerHeight / rows)));
const yaws = (Q.get('yaw') || '20').split(',').map(Number);
const team = Q.get('team') ? (Q.get('team').length > 1 ? parseInt(Q.get('team'), 16) : +Q.get('team')) : 0;
const quality = +(Q.get('q') || 1);
const zoom = Q.get('zoom') || 'full';
const stamp = Q.get('stamp') || Date.now();
const teams = (Q.get('teams') || '').split(',').filter(Boolean).map((s) => (s.length > 1 ? parseInt(s, 16) : +s));

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(cols * cell, rows * cell); renderer.setScissorTest(true);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = +(Q.get('exp') || 1.05);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(parseInt(Q.get('bg') || '2b3140', 16));
const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.8;
const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-5, 10, 8); scene.add(key);
const rim = new THREE.DirectionalLight(0x9fdcff, 1.4); rim.position.set(6, 4, -8); scene.add(rim);
const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1b2030 })); floor.position.y = -0.02; scene.add(floor);
const cam = new THREE.PerspectiveCamera(+(Q.get('fov') || 28), 1, 0.1, 200);

const ver = '?v=' + stamp;
const urls = Q.get('glb') === 'raw' ? { full: 'assets/tripo/robo_rigged.glb' + ver, low: 'assets/tripo/robo_low.glb' + ver } : { full: 'assets/tripo/robo_game.glb' + ver, low: 'assets/tripo/robo_low.glb' + ver, anims: 'assets/tripo/robo_anims.glb' + ver, extra: Q.get('extra') === '0' ? false : 'assets/tripo/robo_anims_extra.glb' + ver };
await loadTripoRobot(urls); await tripoExtraReady();
const list = (k) => (Q.get(k) || '').split(',').filter(Boolean).map(Number);
const skinsL = list('skins'), clsL = list('classes');
const mkRobot = (i = 0) => { const o = createRobot({ cls: clsL.length ? clsL[i % clsL.length] : +(Q.get('cls') || 0), skin: skinsL.length ? skinsL[i % skinsL.length] : +(Q.get('skin') || 0), team, quality }); scene.add(o.root); if (Q.get('paint')) { const [h, t, a, l] = Q.get('paint').split(',').map(Number); o.setPaint({ head: h, torso: t, arms: a, legs: l }); } o.uniforms.uBlink.value = 1; o.uniforms.uExpr.value = +(Q.get('expr') || 0); return o; };
let r = mkRobot();
const frame = { full: [4.3, 24], bust: [6.4, 11], head: [7.2, 6.5] }[zoom] || [4.3, 24];
const cy = +(Q.get('cy') || frame[0]), cd = +(Q.get('cd') || frame[1]);

const SIM = { // live-animator presets: [seconds, input | fn(time, k) -> input]; the cell's @f is the fraction of the run that is simulated before the pose is frozen
  walk: [2, { vx: 0, vy: 14, face: 0, speed01: 0.25 }], jog: [2, { vx: 0, vy: 24, face: 0, speed01: 0.4 }], run: [2, { vx: 0, vy: 45, face: 0, speed01: 0.75 }], sprint: [2, { vx: 0, vy: 60, face: 0, speed01: 1 }], back: [2, { vx: 0, vy: -30, face: 0, speed01: 0.55 }],
  strafe: [2, { vx: 30, vy: 0, face: 0, speed01: 0.55 }], diag: [2, { vx: 22, vy: 22, face: 0, speed01: 0.55 }], hold: [1.5, { holding: true }], stunned: [1.5, { stunned: true }], jet: [1.5, { jetting: true, vx: 0, vy: 30, speed01: 0.5 }],
  dash: [1, { dashing: true, vx: 0, vy: 60, speed01: 1 }], dead: [2, { alive: false }], aim: [1.5, { aim: 1.0 }], charge: [1, { holding: true, charge: 0.8 }], wind: [1, { winding: true }], idle: [1, {}],
  celebrate: [1.5, { celebrate: true }], hit: [0.5, (t) => ({ _ev: t < 0.02 ? 'hit' : null })], tap: [1, (t) => ({ holding: true, charge: t < 0.2 ? 0.1 : 0 })], throw: [1.4, (t) => ({ holding: true, charge: t < 1 ? 0.2 + t * 0.8 : 0 })],
  mid: [1.2, (t) => ({ holding: true, charge: t < 0.7 ? 0.5 : 0 })], ready: [1, { stance: 'ready' }], gk: [1, { stance: 'gk' }], menu: [1, { stance: 'menu' }], knocked: [1.2, { knocked: true }], getup: [1.2, (t) => ({ knocked: t < 0.6 })],
  fl: [2, { vx: 22, vy: 22, speed01: 0.42 }], fr: [2, { vx: -22, vy: 22, speed01: 0.42 }], bl: [2, { vx: 22, vy: -22, speed01: 0.42 }], br: [2, { vx: -22, vy: -22, speed01: 0.42 }], left: [2, { vx: 26, vy: 0, speed01: 0.42 }], right: [2, { vx: -26, vy: 0, speed01: 0.42 }],
  catch: [0.5, (t) => ({ _ev: t < 0.02 ? 'catch' : null })], tackle: [0.5, (t) => ({ _ev: t < 0.02 ? 'tackle' : null })], whiff: [0.7, (t) => ({ _ev: t < 0.02 ? 'whiff' : null })], dodge: [0.3, (t) => ({ _ev: t < 0.02 ? 'dodge' : null })], dive: [0.6, (t) => ({ _ev: t < 0.02 ? 'dive' : null })], block: [0.6, (t) => ({ _ev: t < 0.02 ? 'block' : null })],
  kick: [1.0, (t) => ({ winding: t < 0.4 })], smash: [0.35, { ability: 'smash' }], blade: [0.5, { ability: 'blade' }],
  dashside: [1, { dashing: true, vx: 60, vy: 0, speed01: 1 }], dashend: [0.9, (t) => ({ dashing: t < 0.3, vx: 0, vy: 60, speed01: 1 })], jetslow: [1.5, { jetting: true, vx: 0, vy: 10, speed01: 0.2 }], jetfast: [1.5, { jetting: true, vx: 0, vy: 80, speed01: 1.3 }], zap: [0.6, { ability: 'ghost' }], shock: [0.6, { ability: 'shock' }], snipe: [0.6, { ability: 'snipe' }], electro: [1, { electrocuted: true }],
};
const rr = (n) => { let s = n * 7919 + 13; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
for (let i = 0; i < cells.length; i++) {
  const [name, ph] = cells[i].split('@'), f = +(ph || 0);
  r.root.rotation.set(0, 0, 0);
  if (teams.length) r.setTeam(teams[i % teams.length]);
  if (skinsL.length) r.setSkin(skinsL[i % skinsL.length]); if (clsL.length) r.setClass(clsL[i % clsL.length]);
  if (name === 'rest') { r.skeleton.pose(); } else if (name.startsWith('sim:')) {
    const [secs, inp] = SIM[name.slice(4)] || [1, {}]; r.dispose(); r = mkRobot(i); if (teams.length) r.setTeam(teams[i % teams.length]); const dt = 1 / 60, N = Math.round(secs * 60 * (f || 1));
    const seed = rr(i + 1); Math.random = seed; // deterministic idle picks / dance picks
    for (let k = 0; k < N; k++) { const tt = k * dt, o = typeof inp === 'function' ? inp(tt) : inp; if (o._ev === 'hit') r.hit(0.8, 0, -1); else if (o._ev) r.anim.event(o._ev); r.update(dt, tt, { alive: true, ...o, face: o.face || 0 }); }
  } else if (!r.anim.poseClip(name, f)) console.warn('no clip', name);
  r.rig.updateMatrixWorld(true);
  const ang = (yaws[i % yaws.length] * Math.PI) / 180, cx = (i % cols) * cell, cyy = (rows - 1 - Math.floor(i / cols)) * cell;
  cam.position.set(Math.sin(ang) * cd, cy + cd * 0.12, Math.cos(ang) * cd); cam.lookAt(0, cy, 0);
  renderer.setViewport(cx, cyy, cell, cell); renderer.setScissor(cx, cyy, cell, cell);
  renderer.render(scene, cam);
}
const info = document.createElement('div'); info.style.cssText = 'position:fixed;left:4px;top:2px;color:#9fd;font:11px monospace'; info.textContent = `${cells.length} cells  q${quality}  mocap:${r.root && !!(window.__x = 1)}`; document.body.appendChild(info);
document.body.style.margin = 0; window.__done = true; window.__robot = r;
