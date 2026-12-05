// throwaway sheet for the new robot (delete before finishing)
import * as THREE from 'three';
import { makeStage, setupRenderer, FRAMES } from './preview3d.js';
import { createRobot } from './robot3d.js';
import { CLIP_NAMES } from './robotanim3d.js';

const q = new URLSearchParams(location.search), num = (k, d) => (q.has(k) ? +q.get(k) : d);
const size = num('size', 200), team = num('team', 0) ? 0xff3df0 : 0x39e6ff, frame = q.get('frame') || 'full', clip = q.get('clip') || '', tAt = num('t', 1.0), quality = num('q', 1);
const canvas = document.createElement('canvas'); const gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); setupRenderer(gl); gl.setPixelRatio(1); gl.setSize(size, size, false);
const st = makeStage(gl); st.cam.aspect = 1; st.cam.updateProjectionMatrix(); st.setTeam(team);
const yaws = { front: 0, q: 0.75, side: 1.57, back: 3.14 };
const rows = [], cols = [];
const sheet = q.get('sheet') || 'classes';
if (sheet === 'classes') { for (const c of (q.get('cls') || '0,1,2,3,4,5,6').split(',')) cols.push({ cls: +c, skin: num('skin', 0), l: 'cls' + c }); for (const v of (q.get('views') || 'front,q,side,back').split(',')) rows.push({ yaw: yaws[v] ?? 0.75, l: v }); }
else if (sheet === 'skins') { for (const s of (q.get('skins') || '0,1,2,3,4,5,6,7,8,9').split(',')) cols.push({ cls: num('cls', 0), skin: +s, l: 'skin' + s }); for (const v of (q.get('views') || 'q').split(',')) rows.push({ yaw: yaws[v] ?? 0.75, l: v }); }
else if (sheet === 'clips') { for (const c of (q.get('names') || 'Idle,Walk,Run,Dash').split(',')) cols.push({ cls: num('cls', 0), skin: num('skin', 0), clip: c, l: c }); for (const tt of (q.get('ts') || '0.2,0.5,0.8').split(',')) rows.push({ yaw: num('yaw', 0.75), tt: +tt, l: 't' + tt }); }
const cv = document.createElement('canvas'); cv.id = 'sheet'; cv.width = cols.length * size; cv.height = rows.length * size; document.body.style.cssText = 'margin:0;background:#10131c'; document.body.appendChild(cv);
const g = cv.getContext('2d'); g.fillStyle = '#10131c'; g.fillRect(0, 0, cv.width, cv.height);
const info = {};
const t0 = performance.now();
rows.forEach((r, ri) => cols.forEach((c, ci) => {
  const rig = createRobot({ cls: c.cls, skin: c.skin, team, quality });
  st.turn.add(rig.root); st.turn.rotation.y = r.yaw;
  if (c.clip) rig.play(c.clip, { loop: true });
  const tt = r.tt ?? tAt, steps = Math.max(1, Math.round(tt / 0.016)), inp = { speed01: ['Run', 'Walk', 'Sprint'].includes(c.clip) ? (c.clip === 'Walk' ? 0.3 : c.clip === 'Run' ? 0.6 : 1) : 0, vz: 0, face: 0, scale: 1 };
  if (inp.speed01) inp.vz = inp.speed01 * 30;
  for (let i = 0; i < steps; i++) rig.update(0.016, (i + 1) * 0.016 + 0.0, inp);
  const [ty, vis] = FRAMES[frame] || FRAMES.full, d = vis / 2 / Math.tan(THREE.MathUtils.degToRad(15));
  st.cam.position.set(0, ty + Math.sin(0.12) * d, Math.cos(0.12) * d); st.cam.lookAt(0, ty, 0);
  rig.root.updateMatrixWorld(true);
  gl.render(st.scene, st.cam);
  g.fillStyle = (ri + ci) % 2 ? '#141824' : '#0d1018'; g.fillRect(ci * size, ri * size, size, size); g.drawImage(canvas, ci * size, ri * size);
  g.fillStyle = '#9ab'; g.font = '11px monospace'; g.fillText(`${r.l}/${c.l}`, ci * size + 4, ri * size + 12);
  info[ci + ':' + ri] = rig.tris; st.turn.remove(rig.root); rig.dispose();
}));
window.__info = { tris: info, ms: performance.now() - t0, clips: CLIP_NAMES.length, calls: gl.info.render.calls, programs: gl.info.programs.length };
document.title = 'sheet-done';
