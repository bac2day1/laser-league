// Root-motion audit: plays every clip through the live animator and reports how far the hips (and the head) wander from the robot root, in world units (robot = 8.6 tall).
// Also runs the dash-while-running-forward scenario. window.__res = { clips: {name: {h, y0, y1}}, dash: {...} }.
import * as THREE from 'three';
import { loadTripoRobot, tripoExtraReady, tripoSource, createRobot } from '../tripobot3d.js';

await loadTripoRobot(); await tripoExtraReady();
{ const R0 = createRobot({ cls: 0, skin: 0, team: 0, quality: 1 }), o = {}; for (const n of ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase']) { const m = R0.measure([n]); o[n] = m.min.map((v) => +v.toFixed(2)).join(',') + ' .. ' + m.max.map((v) => +v.toFixed(2)).join(','); } window.__measure = o; }
const src = tripoSource(), names = new Set([...src.lib.mocap.keys()]);
for (const n of ['dash', 'roll', 'land', 'tackle', 'dive', 'dodge', 'block', 'trip', 'juke', 'flying', 'stand_up', 'whiff', 'hit', 'catch', 'kick']) names.add(n);
const _v = new THREE.Vector3();
const mk = (cls = 0) => { const R = createRobot({ cls, skin: 0, team: 0, quality: 1 }); const hips = R.skeleton.bones.find((b) => /Hips$/.test(b.name)); R.root.updateMatrixWorld(true); hips.getWorldPosition(_v); return { R, hips, h0: _v.clone() }; };
const hipsOf = (o) => { o.R.root.updateMatrixWorld(true); o.hips.getWorldPosition(_v); return _v; };
window.__mk = mk;
const round = (x) => Math.round(x * 1000) / 1000;
const res = { clips: {}, dash: null };
for (const name of names) {
  const o = mk(); let maxH = 0, minY = 9, maxY = -9, sx = 0, sz = 0, rq = 0;
  o.R.update(1 / 60, 0, { alive: true, stance: 'plain' });
  o.R.play(name, { exact: true });
  for (let i = 0; i < 150; i++) {
    o.R.update(1 / 60, (i + 1) / 60, { alive: true, stance: 'plain' });
    rq = Math.max(rq, o.R.anim.state.floorReq || 0);
    const p = hipsOf(o), dx = p.x - o.h0.x, dz = p.z - o.h0.z, h = Math.hypot(dx, dz);
    if (h > maxH) { maxH = h; sx = dx; sz = dz; } minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  res.clips[name] = { h: round(maxH), dx: round(sx), dz: round(sz), y0: round(minY), y1: round(maxY), dip: round(rq) };
  o.R.dispose();
}
{ // dash while holding forward: run for 1 s, dash 0.45 s, run again
  const o = mk(); let maxH = 0, worst = '', rows = [];
  for (let i = 0; i < 240; i++) {
    const t = i / 60, dashing = t > 1 && t < 1.45, sp = dashing ? 60 : 40;
    o.R.update(1 / 60, t, { alive: true, vx: 0, vy: sp, face: 0, aim: 0, speed01: dashing ? 1.8 : 0.8, dashing });
    const p = hipsOf(o), dx = p.x - o.h0.x, dz = p.z - o.h0.z, h = Math.hypot(dx, dz);
    if (h > maxH) { maxH = h; worst = `t=${t.toFixed(2)} dx=${dx.toFixed(2)} dz=${dz.toFixed(2)}`; }
    if (i % 10 === 0) rows.push(`${t.toFixed(2)}:${dz.toFixed(2)}/${dx.toFixed(2)}/y${p.y.toFixed(2)}`);
  }
  res.dash = { maxH: round(maxH), worst, rows };
}
{ // Blade: how much does the blade tip add on top of the body dip, per clip (needs the lift to be bigger than the body alone)
  const bl = {}; for (const name of names) { const run = (cls) => { const o = mk(cls); let rq = 0; o.R.update(1 / 60, 0, { alive: true, stance: 'plain' }); o.R.play(name, { exact: true }); for (let i = 0; i < 120; i++) { o.R.update(1 / 60, (i + 1) / 60, { alive: true, stance: 'plain' }); rq = Math.max(rq, o.R.anim.state.floorReq || 0); } o.R.dispose(); return rq; }; bl[name] = round(run(6) - run(0)); }
  res.blade = bl;
}
window.__res = res;
window.__txt = JSON.stringify(res.dash) + '\nFLOOR DIPS (world units the clip would sink below y=0 before the clamp; 8.6 = robot height):\n' + Object.entries(res.clips).filter(([, v]) => v.dip > 0.05).sort((a, b) => b[1].dip - a[1].dip).map(([k, v]) => `${k} ${v.dip}`).join(', ') + '\nBLADE TIP extra dips: ' + Object.entries(res.blade).filter(([, v]) => v > 0.05).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} +${v}`).join(', ');
document.getElementById('o').textContent = 'done';
window.__done = true;
