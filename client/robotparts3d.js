// Class add-ons, jetpack module and head accessories for the new robot. Everything is merged into the robot's single mesh (PartBag) and weighted to a bone,
// so it animates with the rig. Coordinates are world rest-pose units (see robotbag3d.js).
import * as THREE from 'three';
import { taperTube } from './robotkit3d.js';
import { BONE_INDEX } from './robotbag3d.js';

const pi = Math.PI, V3 = (a) => new THREE.Vector3(...a);
export const JET_CLASSES = new Set([2, 4, 5]);
export const JET_NOZZLES = [[-0.58, 4.95, -1.72], [0.58, 4.95, -1.72]]; // world rest positions of the two exhausts (flames hang below them, parented to the 'pack' bone)

const wedge = (pts, depth, bevel = 0.03) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 }).translate(0, 0, -depth / 2); };
const q120 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 1, 1).normalize(), -2 * pi / 3); // shape x -> +Z, y -> +X, thickness -> +Y

function jetpack(b) {
  const P = (g, o) => b.add(g, o);
  P(b.rbox(1.95, 1.75, 0.5, 0.2, 1), { bone: 'pack', pos: [0, 6.05, -1.3], style: 'paint', v: 23 });
  P(b.rbox(1.5, 0.3, 0.1, 0.05), { bone: 'pack', pos: [0, 6.7, -1.58], style: 'vent', v: 3, detail: true });
  for (const sg of [-1, 1]) {
    const x = sg * 0.58;
    P(b.cyl(0.44, 0.44, 1.75, 16), { bone: 'pack', pos: [x, 5.95, -1.7], style: 'metal', v: 21 });
    P(b.sph(0.44, 14), { bone: 'pack', pos: [x, 6.82, -1.7], scl: [1, 0.7, 1], style: 'metal', v: 22 });
    P(b.cyl(0.47, 0.47, 0.16, 16), { bone: 'pack', pos: [x, 6.4, -1.7], style: 'emit', v: 0 });
    P(b.cyl(0.47, 0.47, 0.12, 16), { bone: 'pack', pos: [x, 5.55, -1.7], style: 'trim', v: 0, detail: true });
    P(b.cyl(0.32, 0.5, 0.5, 14, true), { bone: 'pack', pos: [x, 5.0, -1.72], style: 'metal', v: 20 });
    P(b.cyl(0.3, 0.3, 0.05, 14), { bone: 'pack', pos: [x, 4.8, -1.72], style: 'emit', v: 3 });
    P(b.rbox(0.12, 0.9, 0.5, 0.04), { bone: 'pack', pos: [sg * 1.02, 5.6, -1.5], style: 'trim', v: 0, detail: true });
  }
  P(b.rbox(0.5, 1.2, 0.3, 0.1), { bone: 'pack', pos: [0, 5.9, -1.78], style: 'metal', v: 19 });
  P(b.cyl(0.09, 0.09, 0.9, 8), { bone: 'pack', pos: [0, 5.5, -1.45], style: 'trim', v: 0, detail: true });
}

export function addClassParts(b, cls) {
  const P = (g, o) => b.add(g, o);
  if (JET_CLASSES.has(cls)) jetpack(b);
  switch (cls) {
    case 0: { // Runner: swept fins + cheek wings + speed stripes on the thighs
      for (const sg of [-1, 1]) {
        const fin = wedge([[0, 0], [0.1, 1.1], [2.7, 1.9], [1.6, 0.55]], 0.14).rotateY(pi / 2);
        P(fin, { bone: 'pack', pos: [sg * 0.75, 5.7, -1.1], rot: [0, 0, sg * 0.45], scl: [1, 1.2, 1.15], style: 'paint', v: 24, uvn: true });
        P(wedge([[0.15, 1.1], [2.7, 1.9], [2.3, 1.45], [0.15, 0.85]], 0.17, 0).rotateY(pi / 2), { bone: 'pack', pos: [sg * 0.75, 5.7, -1.1], rot: [0, 0, sg * 0.45], scl: [1.02, 1.2, 1.15], style: 'emit', v: 0, uvn: true });
        const wing = wedge([[0, -0.6], [0.9, 0.1], [1.5, 1.9], [0.5, 1.2], [0, 0.9]].map(([u, v]) => [sg * u, v]), 0.2).rotateX(-pi / 2);
        P(wing, { bone: 'head', pos: [sg * 0.82, 7.8, -0.1], rot: [0, 0, sg * 0.3], style: 'paint', v: 25, uvn: true });
        P(b.rbox(0.1, 0.9, 0.18, 0.04), { bone: 'shin' + (sg > 0 ? 'L' : 'R'), pos: [sg * 1.2, 1.3, 0.3], style: 'emit', v: 0, detail: true });
      }
      break;
    }
    case 1: { // Smash: massive pauldrons, chest guard, forearm shield plates, knee armour
      for (const sg of [-1, 1]) {
        const L = sg > 0 ? 'L' : 'R';
        P(new THREE.SphereGeometry(1.25, b.seg(18), b.seg(9), 0, pi * 2, 0, 1.3), { bone: 'paul' + L, pos: [sg * 2.0, 6.7, 0], scl: [1.0, 0.82, 1.1], rot: [0, 0, sg * -0.38], style: 'paint', v: 27 });
        P(b.tor(1.1, 0.07, 26), { bone: 'paul' + L, pos: [sg * 2.0, 6.5, 0], scl: [1, 1.1, 1], rot: [pi / 2, 0, sg * -0.38], style: 'trim', v: 0 });
        P(b.rbox(0.3, 0.55, 1.4, 0.1), { bone: 'paul' + L, pos: [sg * 2.65, 6.55, 0], rot: [0, 0, sg * -0.38], style: 'paint', v: 28, detail: true });
        for (const z of [-0.6, 0, 0.6]) P(b.cyl(0, 0.16, 0.4, 6), { bone: 'paul' + L, pos: [sg * 2.15, 7.45, z], rot: [0, 0, sg * -0.38], style: 'trim', v: 0, detail: true });
        P(b.rbox(0.22, 1.4, 1.0, 0.12, 1), { bone: 'farm' + L, pos: [sg * 2.25, 4.3, 0.1], style: 'decal', v: 1 });
        P(b.rbox(0.8, 0.65, 0.55, 0.2), { bone: 'shin' + L, pos: [sg * 0.8, 2.25, 0.55], style: 'paint', v: 29 });
      }
      P(b.rbox(2.4, 1.25, 0.4, 0.22, 1), { bone: 'chest', pos: [0, 6.2, 1.05], style: 'decal', v: 0 });
      P(b.rbox(1.6, 0.14, 0.44, 0.05), { bone: 'chest', pos: [0, 5.62, 1.06], style: 'trim', v: 0, detail: true });
      P(b.rbox(0.9, 0.18, 0.44, 0.06), { bone: 'chest', pos: [0, 6.78, 1.04], style: 'emit', v: 0, detail: true });
      break;
    }
    case 2: { // Ghost: spectral halo ring, drifting ribbons that follow the cable bones, shoulder wisps
      P(b.tor(1.3, 0.07, 30), { bone: 'pack', pos: [0, 6.3, -2.35], rot: [0, 0, 0], style: 'emit', v: 3 });
      P(b.tor(0.95, 0.04, 26), { bone: 'pack', pos: [0, 6.3, -2.4], style: 'emit', v: 0, detail: true });
      for (const sg of [-1, 1]) {
        P(wedge([[0, 0], [0.3, 1.2], [0.05, 2.6], [-0.3, 1.2]], 0.05, 0), { wfn: (x, y, z, o) => { const t = Math.min(1, Math.max(0, (4.6 - y) / 1.4)); o[0] = BONE_INDEX.pelvis; o[1] = BONE_INDEX.cab2; o[2] = t; }, pos: [sg * 0.45, 4.2, -0.9], style: 'emit', v: 1, uvn: true });
        P(wedge([[0, 0], [0.5, 0.25], [1.6, 0.1], [0.4, -0.2]], 0.06, 0).rotateY(sg * pi / 2), { bone: 'paul' + (sg > 0 ? 'L' : 'R'), pos: [sg * 1.9, 7.05, -0.5], rot: [0, 0, sg * 0.2], style: 'emit', v: 1, uvn: true });
      }
      break;
    }
    case 3: { // Shock: coil gauntlets, spark-gap forks, tesla shoulder coils
      for (const sg of [-1, 1]) {
        const L = sg > 0 ? 'L' : 'R';
        P(b.cyl(0.55, 0.62, 1.2, 16), { bone: 'farm' + L, pos: [sg * 1.8, 4.25, 0.08], style: 'metal', v: 23 });
        for (let i = 0; i < 4; i++) P(b.tor(0.6, 0.06, 18), { bone: 'farm' + L, pos: [sg * 1.8, 3.8 + i * 0.28, 0.08], rot: [pi / 2, 0, 0], style: 'emit', v: 0 });
        for (const o of [-1, 1]) { P(b.cyl(0.03, 0.1, 0.8, 6), { bone: 'hand' + L, pos: [sg * 1.8 + o * 0.22, 3.35, 0.62], rot: [pi / 2, 0, 0], style: 'metal', v: 24, detail: true }); P(b.sph(0.08, 8), { bone: 'hand' + L, pos: [sg * 1.8 + o * 0.22, 3.35, 1.04], style: 'emit', v: 3, detail: true }); }
        P(b.cyl(0.14, 0.2, 0.5, 10), { bone: 'paul' + L, pos: [sg * 1.78, 7.3, 0], style: 'metal', v: 25, detail: true });
        for (let i = 0; i < 3; i++) P(b.tor(0.19, 0.03, 12), { bone: 'paul' + L, pos: [sg * 1.78, 7.2 + i * 0.12, 0], rot: [pi / 2, 0, 0], style: 'emit', v: 0, detail: true });
        P(b.sph(0.12, 8), { bone: 'paul' + L, pos: [sg * 1.78, 7.65, 0], style: 'emit', v: 3, detail: true });
      }
      break;
    }
    case 4: { // Snipe: long-range scope on the right temple, rail rifle rest on the shoulder, whip mast on the pack
      P(b.cyl(0.24, 0.24, 1.25, 14), { bone: 'head', pos: [-0.95, 8.2, 0.55], rot: [pi / 2, 0, 0], style: 'metal', v: 26 });
      P(b.cyl(0.3, 0.3, 0.18, 14), { bone: 'head', pos: [-0.95, 8.2, 1.2], rot: [pi / 2, 0, 0], style: 'trim', v: 0 });
      P(b.cyl(0.2, 0.2, 0.05, 14), { bone: 'head', pos: [-0.95, 8.2, 1.3], rot: [pi / 2, 0, 0], style: 'emit', v: 3 });
      P(b.rbox(0.28, 0.2, 0.6, 0.06), { bone: 'head', pos: [-0.85, 8.0, 0.35], style: 'metal', v: 27, detail: true });
      P(b.rbox(0.35, 0.18, 1.5, 0.07), { bone: 'paulR', pos: [-1.8, 7.3, 0.1], style: 'metal', v: 28, detail: true });
      const mast = new THREE.CatmullRomCurve3([[0.65, 6.6, -1.7], [0.9, 7.8, -1.9], [1.05, 9.0, -2.1]].map(V3));
      P(taperTube(mast, 0.07, 0.03, 8, 6), { bone: 'pack', style: 'metal', v: 29 });
      P(b.sph(0.1, 8), { bone: 'pack', pos: [1.05, 9.05, -2.1], style: 'emit', v: 3 });
      break;
    }
    case 5: { // Thief: deep hood (open face), cowl cape over the shoulders, belt daggers; team paint darkened for stealth
      const hood = new THREE.SphereGeometry(1.08, b.seg(22), b.seg(14), 0.85 + pi, pi * 2 - 1.7, 0, 1.95);
      P(hood, { bone: 'head', pos: [0, 7.95, -0.06], scl: [1.0, 0.98, 1.08], style: 'paint', v: 30, k: 0.5 });
      P(b.cyl(0.95, 1.55, 0.95, 20, true), { bone: 'chest', pos: [0, 6.5, -0.05], scl: [1.0, 1, 0.85], style: 'paint', v: 31, k: 0.45 });
      P(b.cyl(0.2, 0.3, 0.7, 8), { bone: 'head', pos: [0, 7.35, -0.95], rot: [-0.9, 0, 0], style: 'paint', v: 32, k: 0.5, detail: true });
      for (const sg of [-1, 1]) P(wedge([[0, 0], [0.12, 0.8], [0, 1.0], [-0.12, 0.8]], 0.05, 0), { bone: 'pelvis', pos: [sg * 0.7, 3.45, -0.78], rot: [0.12, 0, sg * 0.2], style: 'metal', v: 31, uvn: true, detail: true });
      break;
    }
    case 6: { // Blade: long arm blade on the right forearm, bracer + short blade on the left
      const bl = wedge([[0, -0.3], [0, 0.55], [3.1, 0.6], [4.4, 0.08], [3.1, -0.3]], 0.12);
      P(bl, { bone: 'farR', pos: [-2.15, 3.9, 0.3], quat: q120, style: 'metal', v: 30, uvn: true });
      P(wedge([[0.2, 0.46], [3.1, 0.55], [4.25, 0.1], [3.1, 0.42], [0.2, 0.34]], 0.16, 0), { bone: 'farR', pos: [-2.15, 3.9, 0.3], quat: q120, style: 'emit', v: 0, uvn: true });
      P(b.cyl(0.45, 0.5, 0.9, 14), { bone: 'farR', pos: [-1.82, 4.1, 0.1], style: 'trim', v: 0 });
      P(b.rbox(0.25, 0.3, 0.7, 0.08), { bone: 'farR', pos: [-2.1, 3.95, 0.22], style: 'metal', v: 31 });
      P(wedge([[0, -0.2], [0, 0.35], [1.5, 0.3], [2.2, 0.05], [1.5, -0.2]], 0.1), { bone: 'farL', pos: [2.15, 3.9, 0.3], quat: q120, scl: [1, 1, 1], style: 'metal', v: 32, uvn: true });
      P(b.cyl(0.45, 0.5, 0.9, 14), { bone: 'farL', pos: [1.82, 4.1, 0.1], style: 'trim', v: 0 });
      P(wedge([[0, 0], [0.3, 0.7], [1.6, 1.2], [1.0, 0.3]], 0.1).rotateY(pi / 2), { bone: 'paulR', pos: [-1.8, 7.0, -0.5], rot: [0, 0, -0.5], style: 'emit', v: 0, uvn: true, detail: true });
      break;
    }
  }
}

// head accessories (skin 'hat' kinds). Head: skull top at y ~8.55, crest fin to 8.8, width 1.5.
export function addHat(b, kind) {
  const P = (g, o) => b.add(g, o), H = { bone: 'head' };
  switch (kind) {
    case 'crown': case 'tiara': {
      const n = kind === 'crown' ? 5 : 7;
      P(b.cyl(0.8, 0.72, 0.32, 24, true), { ...H, pos: [0, 8.72, -0.02], style: 'trim', v: 0 });
      P(b.tor(0.77, 0.05, 28), { ...H, pos: [0, 8.88, -0.02], rot: [pi / 2, 0, 0], style: 'trim', v: 0 });
      for (let i = 0; i < n; i++) { const a = (i / n) * pi * 2, r = 0.76; P(b.cyl(0, 0.16, 0.55, 5), { ...H, pos: [Math.sin(a) * r, 9.1, -0.02 + Math.cos(a) * r], style: 'trim', v: 0 }); P(b.sph(0.07, 8), { ...H, pos: [Math.sin(a) * r, 9.42, -0.02 + Math.cos(a) * r], style: 'emit', v: 3 }); }
      P(b.sph(0.13, 10), { ...H, pos: [0, 8.74, 0.78], scl: [1, 1.2, 0.5], style: 'emit', v: 3 });
      break;
    }
    case 'antenna': {
      P(b.cyl(0.3, 0.46, 0.35, 14), { ...H, pos: [0, 8.72, -0.2], style: 'metal', v: 18 });
      P(b.cyl(0.05, 0.08, 1.7, 8), { ...H, pos: [0, 9.6, -0.2], rot: [-0.1, 0, 0], style: 'trim', v: 0 });
      for (const y of [9.2, 9.65]) P(b.tor(0.14, 0.03, 10), { ...H, pos: [0, y, -0.2 - (y - 8.7) * 0.1], rot: [pi / 2 - 0.1, 0, 0], style: 'metal', v: 7, detail: true });
      P(b.sph(0.17, 10), { ...H, pos: [0, 10.5, -0.38], style: 'emit', v: 3 });
      break;
    }
    case 'halo': {
      P(b.tor(0.98, 0.07, 36), { ...H, pos: [0, 9.55, -0.05], rot: [pi / 2 + 0.06, 0, 0], style: 'emit', v: 0 });
      P(b.tor(0.98, 0.03, 30), { ...H, pos: [0, 9.55, -0.05], rot: [pi / 2 + 0.06, 0, 0], style: 'emit', v: 3, detail: true });
      break;
    }
    case 'horns': case 'spikes': {
      for (const sg of [-1, 1]) {
        const c = new THREE.CubicBezierCurve3(V3([sg * 0.55, 8.4, -0.1]), V3([sg * 1.3, 8.7, -0.15]), V3([sg * 1.5, 9.3, -0.05]), V3([sg * 0.95, 9.85, 0.12]));
        P(taperTube(c, 0.22, 0.04, 14, 8), { ...H, style: 'metal', v: 33, k: 0.7 });
        P(b.sph(0.26, 8), { ...H, pos: [sg * 0.58, 8.42, -0.1], style: 'trim', v: 0 });
        P(b.sph(0.07, 8), { ...H, pos: [sg * 0.95, 9.85, 0.12], style: 'emit', v: 3 });
      }
      if (kind === 'spikes') for (let i = -2; i <= 2; i++) P(b.cyl(0, 0.13, 0.5 - Math.abs(i) * 0.08, 5), { ...H, pos: [0, 8.9 - Math.abs(i) * 0.04, i * 0.3 - 0.1], style: 'metal', v: 34, k: 0.7 });
      break;
    }
    case 'visor': { // slim wrap visor over the eyes with a bright slit
      P(b.rbox(1.62, 0.5, 0.45, 0.2), { ...H, pos: [0, 7.9, 0.66], style: 'glass', v: 0 });
      P(b.rbox(1.45, 0.07, 0.1, 0.03), { ...H, pos: [0, 7.9, 0.9], style: 'emit', v: 0 });
      for (const sg of [-1, 1]) P(b.rbox(0.12, 0.55, 0.5, 0.05), { ...H, pos: [sg * 0.82, 7.9, 0.5], style: 'metal', v: 35 });
      break;
    }
    case 'chips': { // circuit: PCB chips and traces on the crown
      for (const [x, z, w] of [[-0.35, 0.1, 0.45], [0.3, -0.2, 0.55], [0.0, 0.5, 0.3]]) { P(b.rbox(w, 0.1, w * 0.8, 0.03), { ...H, pos: [x, 8.66, z], style: 'emit', v: 1 }); P(b.rbox(w * 0.6, 0.06, w * 0.5, 0.02), { ...H, pos: [x, 8.73, z], style: 'metal', v: 36 }); }
      break;
    }
    case 'fin': { // racing: aero fin on the helmet
      P(wedge([[0, 0], [0.2, 0.7], [1.6, 0.4], [1.9, 0]], 0.1).rotateY(pi / 2), { ...H, pos: [0, 8.55, -0.5], style: 'paint', v: 24, uvn: true });
      P(wedge([[0.2, 0.7], [1.6, 0.4], [1.5, 0.28], [0.25, 0.55]], 0.12, 0).rotateY(pi / 2), { ...H, pos: [0, 8.55, -0.5], style: 'emit', v: 0, uvn: true });
      break;
    }
    case 'cubes': { // glitch: floating datamosh blocks
      const L = [[-0.7, 9.1, 0.2, 0.28], [0.6, 9.3, -0.3, 0.2], [0.1, 9.65, 0.35, 0.16], [0.9, 8.9, 0.4, 0.14], [-0.3, 9.45, -0.5, 0.18]];
      L.forEach(([x, y, z, s], i) => P(b.rbox(s, s, s, 0.03), { ...H, pos: [x, y, z], rot: [i, i * 2, 0], style: 'emit', v: i }));
      break;
    }
    case 'crest': { // gladiator: arched horsehair crest on a metal comb
      const pts = []; for (let i = 0; i <= 8; i++) { const a = (i / 8) * pi; pts.push(V3([0, 8.55 + Math.sin(a) * 0.9, 0.85 - (i / 8) * 1.9])); }
      P(taperTube(new THREE.CatmullRomCurve3(pts), 0.28, 0.18, 16, 8), { ...H, style: 'paint', v: 24 });
      P(b.rbox(0.18, 0.2, 1.7, 0.05), { ...H, pos: [0, 8.62, -0.05], style: 'trim', v: 0 });
      for (const sg of [-1, 1]) P(b.rbox(0.12, 0.5, 0.9, 0.05), { ...H, pos: [sg * 0.82, 7.55, 0.3], style: 'trim', v: 0, detail: true });
      break;
    }
    case 'kabuto': { // cyber-samurai: crescent maedate + flared neck guard + brow plate
      const c = wedge([[-0.05, 0], [-0.6, 0.95], [-0.2, 1.5], [0, 0.55], [0.2, 1.5], [0.6, 0.95], [0.05, 0]], 0.1);
      P(c, { ...H, pos: [0, 8.55, 0.65], style: 'trim', v: 0, uvn: true });
      P(b.rbox(0.18, 0.2, 0.2, 0.05), { ...H, pos: [0, 8.65, 0.7], style: 'emit', v: 3 });
      for (let i = 0; i < 3; i++) P(b.rbox(1.9 + i * 0.25, 0.14, 0.5, 0.05), { ...H, pos: [0, 7.9 - i * 0.18, -0.85 - i * 0.12], rot: [0.5 + i * 0.12, 0, 0], style: i % 2 ? 'trim' : 'paint', v: 24 + i });
      P(b.rbox(1.62, 0.2, 0.34, 0.08), { ...H, pos: [0, 8.2, 0.72], style: 'paint', v: 22 });
      for (const sg of [-1, 1]) P(b.rbox(0.5, 0.15, 0.7, 0.05), { ...H, pos: [sg * 0.95, 8.4, 0.5], rot: [0, 0, sg * -0.5], style: 'trim', v: 0, detail: true });
      break;
    }
  }
}
