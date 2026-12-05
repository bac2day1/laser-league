// Option 03 - Pro Athlete Exosuit: human proportions in a sports exosuit: helmet with visor, shoulder pads, team jersey with a big number and stripe, knee/elbow guards, gloves, boots.
import * as THREE from 'three';
import { G, createOptionRobot } from './common.js';

export const meta = {
  id: 'opt03', name: 'Pro Athlete Exosuit',
  pitch: 'A pro-sports look: helmet and visor, big shoulder pads, a team jersey with a number and stripes, knee guards, gloves and boots, with a sleek exosuit underneath.',
  refs: 'Echo VR avatars, hockey and football kits, NBA 2K / Rocket League drivers, Tron-style under-suit',
  tris: 20000, drawCalls: 2,
  strengths: ['Reads as a SPORT instantly - fits a team arena game and esports broadcast', 'Jersey number and stripes give every player identity and make teams obvious', 'Athletic human proportions: running, throwing and catching look natural', 'Lots of natural places for skins and sponsor-style trim'],
  risks: ['Human proportions need the most animation polish', 'More parts than the mascots, so a bit busier up close', 'Less "robot" and more "person in a suit"'],
};

const B0 = (n, p, x, y, z) => [n, p, x, y, z];
const BONES = [B0('root', null, 0, 0, 0), B0('pelvis', 'root', 0, 0.5, 0), B0('spine', 'pelvis', 0, 0.56, 0), B0('chest', 'spine', 0, 0.67, 0), B0('neck', 'chest', 0, 0.85, 0), B0('head', 'neck', 0, 0.89, 0),
  B0('shoL', 'chest', 0.17, 0.8, 0), B0('shoR', 'chest', -0.17, 0.8, 0), B0('elbL', 'shoL', 0.185, 0.63, 0), B0('elbR', 'shoR', -0.185, 0.63, 0), B0('handL', 'elbL', 0.19, 0.46, 0.01), B0('handR', 'elbR', -0.19, 0.46, 0.01),
  B0('hipL', 'pelvis', 0.062, 0.5, 0), B0('hipR', 'pelvis', -0.062, 0.5, 0), B0('kneeL', 'hipL', 0.066, 0.27, 0), B0('kneeR', 'hipR', -0.066, 0.27, 0), B0('footL', 'kneeL', 0.066, 0.065, 0), B0('footR', 'kneeR', -0.066, 0.065, 0)];
const NUM = [7, 23, 13, 99, 10, 3, 42];

function parts(b, ctx) {
  const P = (g, o) => b.add(g, o), pi = Math.PI, hi = ctx.lod ? 0.6 : 1, sp = (r) => G.sph(r, Math.round(28 * hi), Math.round(18 * hi));
  // under-suit core (dark) + jersey barrel (team paint)
  P(G.limb(0.05, 0.055, 0.12, 20), { bone: 'spine', pos: [0, 0.5, 0], mat: 'dark' });
  const prof = [[0.001, 0.55], [0.07, 0.555], [0.09, 0.6], [0.112, 0.67], [0.135, 0.74], [0.14, 0.79], [0.125, 0.83], [0.07, 0.855], [0.001, 0.865]];
  P(G.lathe(prof, Math.round(40 * hi)), { bone: 'chest', scl: [1, 1, 0.72], mat: 'soft', rough: 0.42 });
  P(G.tor(0.121, 0.009, 44), { bone: 'chest', pos: [0, 0.735, 0], scl: [1, 1, 0.72], rot: [pi / 2, 0, 0], mat: 'white' });
  P(G.tor(0.117, 0.007, 44), { bone: 'chest', pos: [0, 0.703, 0], scl: [1, 1, 0.72], rot: [pi / 2, 0, 0], mat: 'white' });
  P(G.tor(0.074, 0.007, 36), { bone: 'spine', pos: [0, 0.585, 0], scl: [1, 1, 0.72], rot: [pi / 2, 0, 0], mat: 'trim' });
  P(G.cyl(0.095, 0.105, 0.075, 40), { bone: 'pelvis', pos: [0, 0.49, 0], scl: [1, 1, 0.78], mat: 'soft', rough: 0.45 }); P(G.tor(0.1, 0.006, 40), { bone: 'pelvis', pos: [0, 0.455, 0], scl: [1, 1, 0.78], rot: [pi / 2, 0, 0], mat: 'white' });
  P(G.box(0.1, 0.1, 0.03, 0.012), { bone: 'chest', pos: [0, 0.74, -0.1], mat: 'dark' }); P(G.limb(0.0035, 0.0035, 0.17, 8), { bone: 'chest', pos: [0, 0.63, -0.117], mat: 'emit' });
  P(G.limb(0.026, 0.03, 0.05, 20), { bone: 'neck', pos: [0, 0.83, 0], mat: 'dark' });
  // helmet: gloss shell, dark visor, centre stripe over the top, ear guards, chin guard
  P(sp(0.078), { bone: 'head', pos: [0, 0.925, 0], scl: [1, 1.07, 1.12], mat: 'paint', rough: 0.14 });
  P(sp(0.07), { bone: 'head', pos: [0, 0.93, 0.045], scl: [1, 0.5, 0.62], mat: 'glass' }); P(G.tor(0.058, 0.0032, 36), { bone: 'head', pos: [0, 0.93, 0.07], scl: [1, 0.42, 1], mat: 'emit' });
  P(new THREE.TorusGeometry(0.083, 0.006, 8, 40, pi), { bone: 'head', pos: [0, 0.925, 0], rot: [0, pi / 2, 0], scl: [1.1, 1.07, 1], mat: 'white' });
  P(G.box(0.07, 0.026, 0.045, 0.012), { bone: 'head', pos: [0, 0.862, 0.06], mat: 'dark' });
  for (const sg of [-1, 1]) P(G.cyl(0.026, 0.026, 0.018, 24), { bone: 'head', pos: [sg * 0.082, 0.915, 0], rot: [0, 0, pi / 2], mat: 'dark' });
  for (const sg of [-1, 1]) {
    const S = sg > 0 ? 'L' : 'R', ax = sg * 0.185, lx = sg * 0.064;
    // shoulder pad: big domed cap with trim edge
    P(sp(0.062), { bone: 'sho' + S, pos: [sg * 0.17, 0.815, 0], scl: [1.15, 0.8, 1.05], mat: 'paint', rough: 0.2 }); P(G.tor(0.066, 0.007, 36), { bone: 'sho' + S, pos: [sg * 0.17, 0.795, 0], rot: [pi / 2, 0, 0], scl: [1.15, 1.05, 1], mat: 'white' });
    P(G.limb(0.03, 0.026, 0.14, 24), { bone: 'sho' + S, pos: [ax, 0.795, 0], rot: [pi, 0, 0], mat: 'soft', rough: 0.45 }); P(G.tor(0.0295, 0.004, 24), { bone: 'sho' + S, pos: [ax, 0.7, 0], rot: [pi / 2, 0, 0], mat: 'white' });
    P(sp(0.03), { bone: 'elb' + S, pos: [ax, 0.63, 0], mat: 'dark' }); P(G.box(0.05, 0.06, 0.05, 0.02), { bone: 'elb' + S, pos: [ax, 0.63, -0.012], mat: 'paint' });
    P(G.limb(0.026, 0.022, 0.14, 22), { bone: 'elb' + S, pos: [ax, 0.62, 0], rot: [pi, 0, 0], mat: 'dark' }); P(G.limb(0.03, 0.03, 0.03, 18), { bone: 'elb' + S, pos: [ax, 0.5, 0], rot: [pi, 0, 0], mat: 'white' });
    P(sp(0.032), { bone: 'hand' + S, pos: [sg * 0.19, 0.45, 0.012], scl: [0.85, 1.2, 1.0], mat: 'dark', rough: 0.5 }); P(G.cap(0.01, 0.03, 10), { bone: 'hand' + S, pos: [sg * 0.17, 0.455, 0.036], rot: [0.4, 0, sg * 0.1], mat: 'dark' });
    // legs: dark tights with a team stripe, knee guard, shin guard, boots with glowing sole
    P(G.limb(0.052, 0.04, 0.22, 26), { bone: 'hip' + S, pos: [lx, 0.5, 0], rot: [pi, 0, 0], mat: 'dark', rough: 0.5, metal: 0.2 }); P(G.limb(0.006, 0.006, 0.2, 8), { bone: 'hip' + S, pos: [sg * 0.112, 0.49, 0], rot: [pi, 0, 0], mat: 'paint' });
    P(sp(0.038), { bone: 'knee' + S, pos: [lx, 0.27, 0], mat: 'dark' }); P(G.box(0.07, 0.07, 0.04, 0.02), { bone: 'knee' + S, pos: [lx, 0.275, 0.034], mat: 'paint' });
    P(G.limb(0.04, 0.03, 0.2, 24), { bone: 'knee' + S, pos: [lx, 0.265, 0], rot: [pi, 0, 0], mat: 'dark', rough: 0.5, metal: 0.2 }); P(G.box(0.058, 0.13, 0.034, 0.016), { bone: 'knee' + S, pos: [lx, 0.18, 0.03], mat: 'paint' }); P(G.limb(0.006, 0.006, 0.19, 8), { bone: 'knee' + S, pos: [sg * 0.108, 0.255, 0], rot: [pi, 0, 0], mat: 'paint' });
    P(sp(0.036), { bone: 'foot' + S, pos: [lx, 0.058, 0], mat: 'dark' }); P(sp(0.036), { bone: 'foot' + S, pos: [lx, 0.038, 0.024], scl: [1.0, 0.78, 2.1], mat: 'dark', rough: 0.35 }); P(sp(0.03), { bone: 'foot' + S, pos: [lx, 0.045, 0.04], scl: [1.0, 0.7, 1.7], mat: 'paint' });
    P(G.box(0.068, 0.007, 0.155, 0.003), { bone: 'foot' + S, pos: [lx, 0.0085, 0.025], mat: 'white' }); P(G.box(0.05, 0.004, 0.12, 0.002), { bone: 'foot' + S, pos: [lx, 0.003, 0.025], mat: 'emit' });
  }
  return { unit: 1, head: { bone: 'head', cx: 0, cy: 0.925, cz: 0, rx: 0.078, ry: 0.083, rz: 0.087 }, back: { bone: 'chest', y: 0.7, z: -0.1, w: 0.22 }, sho: { L: 'shoL', R: 'shoR', x: 0.17, y: 0.81, r: 0.05 }, arm: { L: 'elbL', R: 'elbR', x: 0.185, y: 0.63, len: 0.14, r: 0.026 }, chest: { bone: 'chest', y: 0.72, z: 0.1, w: 0.22 } };
}

// jersey numbers: one textured quad on the chest and a big one on the back (second draw call)
function numberDecals(cls, team) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const g = cv.getContext('2d'); g.clearRect(0, 0, 256, 128); g.textAlign = 'center'; g.textBaseline = 'middle';
  const txt = String(NUM[cls] ?? 7); g.font = '900 108px "Arial Black", Impact, sans-serif'; g.lineWidth = 12; g.strokeStyle = new THREE.Color(team).multiplyScalar(0.35).getStyle(); g.strokeText(txt, 128, 68); g.fillStyle = '#ffffff'; g.fillText(txt, 128, 68);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.4, toneMapped: true, side: THREE.DoubleSide });
  const mk = (w, h, y, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(0, y, z); m.rotation.y = ry; return m; };
  const g2 = new THREE.Group(); g2.add(mk(0.1, 0.05, 0.665, 0.1, 0)); g2.add(mk(0.19, 0.095, 0.73, -0.1, Math.PI));
  return { group: g2, mat, tex };
}
const def = { bones: BONES, parts, style: { stride: 0.82, arm: 0.9, bounce: 0.032, lean: 0.24, knee: 1.1, sway: 0.11, armOut: 0.1, unit: 1 }, paintL: 0.46 };
export function build(o) {
  const res = createOptionRobot(o, def), dec = numberDecals(o.cls ?? 0, typeof o.team === 'string' ? o.team : '#39e6ff');
  dec.group.position.y = -0.67; res.bones.chest.add(dec.group); res.drawCalls = 2;
  const dispose = res.dispose; res.dispose = () => { dec.tex.dispose(); dec.mat.dispose(); dec.group.children.forEach((m) => m.geometry.dispose()); dispose(); };
  return res;
}
