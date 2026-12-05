// Gameplay-distance readability + cost test (dev only). Query: ?n=8&px=50&q=1&frames=300&yaw=0&pitch=55&skins=0,0,... 
// Renders n robots (alternating cyan / magenta, 4 v 4 style, running / idle / dash mix) with a game-like top-down camera so each is ~px pixels tall, and reports update / render timings.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadTripoRobot, createRobot, TEAM_HEX } from '../tripobot3d.js';

const Q = new URLSearchParams(location.search);
const n = +(Q.get('n') || 8), px = +(Q.get('px') || 50), quality = +(Q.get('q') || 1), frames = +(Q.get('frames') || 240), pitch = +(Q.get('pitch') || 55) * Math.PI / 180;
const W = 640, Hh = 360, stamp = Q.get('stamp') || Date.now();
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.setSize(W, Hh); renderer.toneMapping = THREE.ACESFilmicToneMapping; document.body.appendChild(renderer.domElement); document.body.style.margin = 0;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0a0e1c);
const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.7;
const key = new THREE.DirectionalLight(0xffffff, 2); key.position.set(-8, 14, 6); scene.add(key);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x141a30, roughness: 0.6, metalness: 0.3 })); scene.add(floor);
const cam = new THREE.PerspectiveCamera(30, W / Hh, 1, 800);
// distance so that an 8.6-unit robot spans px pixels: px/Hh = 8.6 / (2 d tan(fov/2))
const d = (8.6 * Hh) / (2 * px * Math.tan(THREE.MathUtils.degToRad(15)));
cam.position.set(0, Math.sin(pitch) * d, Math.cos(pitch) * d); cam.lookAt(0, 3, 0);
await loadTripoRobot({ full: 'assets/tripo/robo_game.glb?v=' + stamp, low: 'assets/tripo/robo_low.glb?v=' + stamp, anims: 'assets/tripo/robo_anims.glb?v=' + stamp });
const skins = (Q.get('skins') || '').split(',').filter(Boolean).map(Number);
const bots = [];
for (let i = 0; i < n; i++) {
  const r = createRobot({ cls: i % 7, skin: skins[i % Math.max(1, skins.length)] || 0, team: i % 2, quality });
  r.root.position.set(((i % 4) - 1.5) * 12, 0, (Math.floor(i / 4) - 0.5) * 16); scene.add(r.root);
  bots.push({ r, mode: i % 4, ph: i * 0.7 });
}
let tU = 0, tR = 0, cnt = 0, f = 0; const t0 = performance.now();
const inputs = bots.map(() => ({ vx: 0, vy: 0, face: 0, speed01: 0, alive: true }));
function frame(now) {
  const t = (now - t0) / 1000, dt = 1 / 60;
  const a = performance.now();
  bots.forEach((b, i) => {
    const inp = inputs[i], s = Math.sin(t * 0.9 + b.ph);
    if (b.mode === 0) { inp.vx = 0; inp.vy = 36; inp.speed01 = 0.6; inp.face = 0; inp.dashing = false; } else if (b.mode === 1) { inp.vx = 30 * Math.sin(t); inp.vy = 30 * Math.cos(t); inp.face = Math.atan2(inp.vx, inp.vy); inp.speed01 = 0.5; } else if (b.mode === 2) { inp.vx = 0; inp.vy = 0; inp.speed01 = 0; inp.aim = s; } else { inp.vx = 0; inp.vy = 56; inp.speed01 = 0.95; inp.holding = true; }
    b.r.update(dt, t, inp);
  });
  tU += performance.now() - a;
  const c = performance.now(); renderer.render(scene, cam); renderer.getContext().finish(); tR += performance.now() - c; cnt++;
  if (++f < frames) requestAnimationFrame(frame); else done();
}
function done() {
  const info = renderer.info, st = { robots: n, quality, updateMsPerRobot: +(tU / cnt / n).toFixed(4), renderMsPerFrame: +(tR / cnt).toFixed(3), drawCalls: info.render.calls, tris: info.render.triangles, programs: info.programs.length, textures: info.memory.textures };
  window.__stats = st; const el = document.createElement('pre'); el.style.cssText = 'position:fixed;left:4px;top:2px;margin:0;color:#9fd;font:11px monospace;background:#0008'; el.textContent = JSON.stringify(st); document.body.appendChild(el); window.__done = true;
}
requestAnimationFrame(frame);
