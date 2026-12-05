// opt09 - Samurai / Gladiator Sports Armour: lacquered armour plates (kabuto helmet + crest, layered sode, kusazuri skirt), glowing team sash and a spring-physics cape,
// gold / white trim only on edges, class equipment shown as sports gear (relay baton, tower shield, lantern, staff, bow, kunai, katana).
import * as THREE from 'three';
import { Rig, G, T, wrapY, dbl, Spring, Chain, Drive, Motion, IDLE, skinSpec, bodyMaterial, metalMaterial, glowMaterial, tickMaterials, smooth, clamp, mix, Q } from './_c_kit.js';

export const meta = {
  id: 'opt09', name: 'Samurai Sports Armour',
  pitch: 'A lean heroic armoured athlete in lacquered team-colour plates with a kabuto crest, layered shoulder and skirt plates, a glowing sash and a cape that flows with every move.',
  refs: 'Ghost of Tsushima armour, Overwatch Genji, Onimusha, Samurai Jack, Gladiator / Roman sports-armour (Rocket League x Kamen Rider)',
  tris: 7400, drawCalls: 3,
  strengths: ['Strongest silhouettes: crest, wide sode, flaring skirt and a streaming cape read instantly even at 40 px', 'Premium materials: deep clear-coated lacquer, gold edge trim, dark under-armour contrast, glowing sash', 'Best secondary motion: cape, sash tails and skirt plates all have spring physics, so every pose feels weighty', 'Class gear doubles as sports equipment (baton, tower shield, bow, staff, kunai, katana)'],
  risks: ['Most geometry of the three (still 3 draw calls)', 'Gold trim needs restraint on busy skins, and the mask makes the face less friendly than the toy robot', 'Cape can clip the jetpack on Ghost / Snipe / Thief when moving fast'],
};

const CP = [
  { sode: 0.9, wid: 0.92, arm: 0.9, leg: 1, lean: 1.3, strideK: 1.15, hover: 0 },   // runner
  { sode: 1.55, wid: 1.2, arm: 1.2, leg: 1.12, lean: 0.8, strideK: 0.85, hover: 0 }, // smash
  { sode: 1.0, wid: 0.95, arm: 0.9, leg: 1, lean: 1.0, strideK: 1, hover: 1 },       // ghost
  { sode: 1.1, wid: 1.0, arm: 1, leg: 1, lean: 1.0, strideK: 1, hover: 0 },          // shock
  { sode: 0.8, wid: 0.88, arm: 0.88, leg: 1.02, lean: 0.9, strideK: 1, hover: 1 },   // snipe
  { sode: 0.7, wid: 0.88, arm: 0.9, leg: 1, lean: 1.45, strideK: 1.1, hover: 1 },    // thief
  { sode: 1.2, wid: 1.0, arm: 1, leg: 1.0, lean: 1.15, strideK: 1.1, hover: 0 },     // blade
];
const JET = [false, false, true, false, true, true, false];
const HY = 0.46;
const arcCyl = (rt, rb, h, seg, a0, a1) => dbl(new THREE.CylinderGeometry(rt, rb, h, seg, 1, true, a0, a1 - a0));

export function build({ cls = 0, skin = 0, team = '#39e6ff', quality = 2 } = {}) {
  const q = quality | 0, c = CP[cls] || CP[0], S = skinSpec(skin, team), rig = new Rig(), jet = JET[cls];
  const body = S.body, gold = S.trim || new THREE.Color('#e3b650'), dk = new THREE.Color(0.035, 0.038, 0.05), steel = new THREE.Color(0.7, 0.72, 0.78);
  const B = (b, g, col = body, k = 1) => rig.add(b, 'body', g, col, k);
  const M = (b, g, col = dk, k = 1) => rig.add(b, 'metal', g, col, k);
  const L = (b, g, col = S.glow, k = 1) => rig.add(b, 'glow', g, col, k);
  const seg = Q(q, 8, 10, 14);

  // ---- skeleton
  rig.bone('hips', null, 0, HY, 0); rig.bone('chest', 'hips', 0, 0.08, 0); rig.bone('head', 'chest', 0, 0.225, 0);
  rig.bone('eyeL', 'head', 0.034, 0.033, 0.075); rig.bone('eyeR', 'head', -0.034, 0.033, 0.075); rig.bone('halo', 'head', 0, 0.2, -0.04);
  rig.bone('sodeL', 'chest', 0.15, 0.15, 0); rig.bone('sodeR', 'chest', -0.15, 0.15, 0);
  rig.bone('armL', 'chest', 0.15, 0.14, 0); rig.bone('foreL', 'armL', 0, -0.135, 0);
  rig.bone('armR', 'chest', -0.15, 0.14, 0); rig.bone('foreR', 'armR', 0, -0.135, 0);
  rig.bone('wpn', 'foreR', 0, -0.135, 0); rig.bone('wpnL', 'foreL', 0, -0.135, 0);
  rig.bone('thighL', 'hips', 0.065, -0.03, 0); rig.bone('shinL', 'thighL', 0, -0.2, 0);
  rig.bone('thighR', 'hips', -0.065, -0.03, 0); rig.bone('shinR', 'thighR', 0, -0.2, 0);
  for (const [n, x, z] of [['skFL', 0.06, 0.095], ['skFR', -0.06, 0.095], ['skBL', 0.06, -0.095], ['skBR', -0.06, -0.095], ['skSL', 0.125, 0], ['skSR', -0.125, 0]]) rig.bone(n, 'hips', x, -0.03, z);
  for (let i = 1; i <= 4; i++) rig.bone('cap' + i, i === 1 ? 'chest' : 'cap' + (i - 1), 0, i === 1 ? 0.15 : -0.13, i === 1 ? -0.11 : 0);
  for (const s of ['L', 'R']) for (let i = 1; i <= 3; i++) rig.bone('ss' + s + i, i === 1 ? 'hips' : 'ss' + s + (i - 1), i === 1 ? (s === 'L' ? 0.05 : -0.05) : 0, i === 1 ? -0.01 : -0.1, i === 1 ? -0.115 : 0);
  for (let i = 1; i <= 3; i++) rig.bone('sc' + i, i === 1 ? 'head' : 'sc' + (i - 1), 0, i === 1 ? -0.02 : -0.13, i === 1 ? -0.07 : 0);
  rig.bone('pack', 'chest', 0, 0.05, -0.14); rig.bone('fl1', 'pack', 0.06, -0.12, 0); rig.bone('fl2', 'pack', -0.06, -0.12, 0);
  rig.bone('orb1', 'hips', 0, 0.3, 0);
  for (let i = 0; i < 5; i++) rig.bone('dr' + i, 'chest', 0, 0.12, -0.14);
  for (let i = 0; i < 3; i++) rig.bone('star' + i, 'head', 0, 0.2, 0);

  // ---- legs: dark under-armour, lacquer shin guards, gold knee discs, sandals
  for (const s of ['L', 'R']) {
    const sx = s === 'L' ? 1 : -1, lk = c.leg;
    M('thigh' + s, T(G.cyl(0.05 * lk, 0.042 * lk, 0.2, seg), 0, -0.1, 0));
    B('thigh' + s, T(G.box(0.07, 0.085, 0.07, 0.022), 0, -0.07, 0.012), body, 0.95); M('thigh' + s, T(G.box(0.074, 0.008, 0.074, 0.003, 1), 0, -0.112, 0.012), gold);
    M('shin' + s, T(G.cyl(0.04 * lk, 0.032 * lk, 0.2, seg), 0, -0.1, 0));
    M('shin' + s, T(G.sph(0.034, 8, 6), 0, 0, 0.006), gold, 1.0);
    B('shin' + s, wrapY(T(G.box(0.085, 0.14, 0.014, 0.006), 0, -0.1, 0.034), 0.05), body, 0.95); M('shin' + s, T(G.box(0.088, 0.008, 0.02, 0.003, 1), 0, -0.172, 0.03), gold);
    M('shin' + s, T(G.box(0.07, 0.03, 0.15, 0.012), 0, -0.19, 0.03), dk);
    M('shin' + s, T(G.box(0.074, 0.006, 0.155, 0.003, 1), 0, -0.208, 0.03), gold, 0.8);
  }
  // ---- skirt plates (kusazuri): curved lacquer plates with gold hems, each on its own bone so they flap with the legs
  for (const [n, a] of [['skFL', 0.25], ['skFR', -0.25], ['skBL', 0.25], ['skBR', -0.25]]) {
    const front = n[2] === 'F'; const g = wrapY(T(G.box(0.085, 0.17, 0.012, 0.006, 1), 0, -0.085, 0.012), 0.12);
    if (!front) T(g, 0, 0, 0, 0, Math.PI, 0); B(n, g, body, 0.97); M(n, T(G.box(0.088, 0.007, 0.022, 0.003, 1), 0, -0.172, front ? 0.012 : -0.012), gold); void a;
  }
  for (const n of ['skSL', 'skSR']) { const sx = n === 'skSL' ? 1 : -1; B(n, T(G.box(0.012, 0.15, 0.1, 0.006, 1), sx * 0.005, -0.075, 0), body, 0.9); M(n, T(G.box(0.02, 0.007, 0.103, 0.003, 1), sx * 0.005, -0.152, 0), gold); }
  M('hips', T(G.cyl(0.1, 0.095, 0.08, seg), 0, -0.02, 0), dk);
  // ---- torso: oval lacquer cuirass over a dark under-suit, gold-edged breastplate, glowing mon crest, glowing obi sash
  const tor = G.lathe([[0, -0.11], [0.075, -0.11], [0.09, -0.07], [0.108, 0.0], [0.126, 0.08], [0.13, 0.13], [0.115, 0.168], [0.07, 0.18], [0, 0.18]], seg + 4);
  B('chest', T(tor, 0, 0, 0, 0, 0, 0, c.wid, 1, 0.74), body, 0.95);
  M('chest', T(G.cyl(0.058, 0.07, 0.11, seg), 0, 0.2, 0), dk);
  B('chest', wrapY(T(G.box(0.19 * c.wid, 0.15, 0.02, 0.01), 0, 0.075, 0.094), 0.16), body, 1.12);
  M('chest', T(G.box(0.194 * c.wid, 0.008, 0.026, 0.003, 1), 0, 0.152, 0.092), gold); M('chest', T(G.box(0.194 * c.wid, 0.008, 0.026, 0.003, 1), 0, -0.0, 0.097), gold);
  L('chest', T(G.cyl(0.026, 0.026, 0.01, 14), 0, 0.085, 0.108, Math.PI / 2), S.glow);
  M('chest', T(G.tor(0.034, 0.005, Math.PI * 2, 4, 16), 0, 0.085, 0.104), gold);
  L('hips', T(G.tor(0.107 * c.wid, 0.02, Math.PI * 2, 6, 28), 0, 0.03, 0, Math.PI / 2, 0, 0, 1, 0.78, 1), S.glow);
  L('hips', T(G.box(0.07, 0.05, 0.03, 0.01, 1), 0, 0.03, -0.1), S.glow, 1.1);
  // ---- shoulders: layered sode plates + dark arms + kote guards + hands
  for (const s of ['L', 'R']) {
    const sx = s === 'L' ? 1 : -1, ak = c.arm;
    const t0 = sx > 0 ? Math.PI / 2 : -Math.PI / 2, sk2 = Math.min(1.35, c.sode);
    for (let i = 0; i < 3; i++) {
      const r0 = (0.07 + i * 0.013) * c.sode, y = 0.045 - i * 0.032 * sk2;
      B('sode' + s, T(arcCyl(r0 * 0.9, r0, 0.036 * sk2, seg + 4, t0 - 1.15, t0 + 1.15), 0, y, 0), body, 1 - i * 0.04);
      M('sode' + s, T(arcCyl(r0 + 0.002, r0 + 0.004, 0.006, seg + 4, t0 - 1.15, t0 + 1.15), 0, y - 0.018 * sk2, 0), gold);
    }    M('arm' + s, T(G.sph(0.04 * ak, 10, 8), 0, 0, 0));
    M('arm' + s, T(G.cyl(0.036 * ak, 0.032 * ak, 0.135, seg), 0, -0.07, 0));
    M('fore' + s, T(G.cyl(0.032 * ak, 0.028 * ak, 0.135, seg), 0, -0.07, 0));
    B('fore' + s, T(G.cyl(0.044 * ak, 0.038 * ak, 0.1, seg), 0, -0.075, 0), body, 0.95); M('fore' + s, T(G.tor(0.043 * ak, 0.006, Math.PI * 2, 4, 14), 0, -0.027, 0, Math.PI / 2), gold); M('fore' + s, T(G.tor(0.037 * ak, 0.006, Math.PI * 2, 4, 14), 0, -0.125, 0, Math.PI / 2), gold);
    M('fore' + s, T(G.sph(0.04 * (c.arm > 1.1 ? 1.4 : 1), 10, 8), 0, -0.155, 0.004));
  }
  // ---- head: kabuto helmet, mask, neck guard, eye slits
  M('head', T(G.sph(0.07, 12, 10), 0, 0.035, 0.0), dk);
  M('head', T(G.box(0.1, 0.055, 0.05, 0.02), 0, -0.003, 0.05), dk); M('head', T(G.box(0.104, 0.007, 0.054, 0.003, 1), 0, 0.022, 0.05), gold, 0.9);
  const piv = (g) => T(T(T(g, 0, -0.06, 0), 0, 0, 0, -0.3, 0, 0), 0, 0.06, 0);
  const dome = piv(T(G.dome(0.092, seg + 6, 8), 0, 0.058, -0.004, 0, 0, 0, 1, 0.95, 1.08));
  B('head', dome, body, 1.0);
  M('head', piv(T(G.tor(0.092, 0.007, Math.PI * 2, 4, 28), 0, 0.062, -0.004, Math.PI / 2, 0, 0, 1, 1.08, 1)), gold);
  for (let i = 0; i < 3; i++) { const r0 = 0.092 + i * 0.016, y = 0.058 - 0.02 - i * 0.024; B('head', piv(T(arcCyl(r0, r0 + 0.02, 0.026, seg + 4, 0.7, Math.PI * 2 - 0.7), 0, y, -0.012)), body, 0.95 - i * 0.03); M('head', piv(T(arcCyl(r0 + 0.018, r0 + 0.021, 0.005, seg + 4, 0.7, Math.PI * 2 - 0.7), 0, y - 0.012, -0.012)), gold); }
  for (const sx of [-1, 1]) B('head', T(G.box(0.014, 0.075, 0.07, 0.006, 1), sx * 0.085, 0.028, 0.025, 0, sx * 0.3, 0), body, 0.9);
  for (const sx of [-1, 1]) L('eye' + (sx > 0 ? 'L' : 'R'), T(G.box(0.04, 0.011, 0.01, 0.004, 1), 0, 0, 0));
  // ---- hats from skins (helmet accessories)
  const hat = S.hat;
  if (hat === 'visor') L('head', T(G.box(0.12, 0.007, 0.01, 0.003, 1), 0, 0.083, 0.082), S.glow, 0.9);
  if (hat === 'crown') for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283; M('head', T(G.cone(0.011, 0.04, 5), Math.cos(a) * 0.05, 0.157, Math.sin(a) * 0.05 - 0.004), gold); }
  if (hat === 'antenna') { M('head', T(G.cyl(0.003, 0.004, 0.14, 5), 0.05, 0.19, -0.04, 0, 0, -0.35), gold); L('head', T(G.sph(0.012, 6, 5), 0.09, 0.253, -0.04), S.glow); }
  if (hat === 'horns') for (const sx of [-1, 1]) { M('head', T(G.cone(0.016, 0.1, 6), sx * 0.07, 0.15, 0.04, 0.2, 0, -sx * 0.55), dk); L('head', T(G.cone(0.006, 0.03, 5), sx * 0.11, 0.2, 0.05, 0.2, 0, -sx * 0.55), S.glow); }
  if (hat === 'halo') L('halo', T(G.tor(0.12, 0.007, Math.PI * 2, 5, 32), 0, 0, 0, 0.2), S.glow);

  // ---- class gear
  const crest = (kind) => {
    if (kind === 0) { B('head', T(G.box(0.014, 0.17, 0.2, 0.006, 1), 0, 0.17, -0.07, -0.65), body, 1.05); M('head', T(G.box(0.016, 0.01, 0.2, 0.003, 1), 0, 0.12, -0.005, -0.65), gold); L('head', T(G.box(0.006, 0.13, 0.12, 0.002, 1), 0, 0.19, -0.1, -0.65), S.glow); }
    else if (kind === 1) { for (const sx of [-1, 1]) { M('head', T(G.tube([[sx * 0.02, 0.13, 0.07], [sx * 0.1, 0.17, 0.08], [sx * 0.18, 0.25, 0.08], [sx * 0.2, 0.31, 0.07]], 0.013, 12, 5), 0, 0, 0), gold); } }
    else if (kind === 2) { for (const sx of [-1, 1]) B('head', T(G.cone(0.032, 0.14, 5), sx * 0.06, 0.2, -0.02, 0, 0, -sx * 0.3), body, 1.0); M('head', T(G.sph(0.016, 6, 5), 0, 0.15, 0.085), gold); }
    else if (kind === 3) { const bolt = new THREE.Shape(); bolt.moveTo(0.02, 0.1); bolt.lineTo(-0.035, 0.015); bolt.lineTo(-0.004, 0.015); bolt.lineTo(-0.02, -0.07); bolt.lineTo(0.04, 0.03); bolt.lineTo(0.008, 0.03); bolt.closePath(); M('head', T(new THREE.ExtrudeGeometry(bolt, { depth: 0.012, bevelEnabled: false }), 0, 0.2, 0.05, 0, 0, 0, 1.0), gold); }
    else if (kind === 5) {}
    else if (kind === 6) { M('head', T(G.tube([[0, 0.13, 0.04], [0, 0.22, 0.09], [0, 0.34, 0.07], [0, 0.4, 0.0]], 0.012, 14, 5), 0, 0, 0), gold); M('head', T(G.cone(0.014, 0.06, 5), 0, 0.4, -0.01, -0.5), gold); }
  };
  if (cls === 0) { // runner: swept fin crest, aero shin blades, relay baton, long scarf
    crest(0); M('wpn', T(G.cyl(0.014, 0.014, 0.17, 8), 0, -0.02, 0, Math.PI / 2, 0, 0), gold); L('wpn', T(G.cyl(0.0145, 0.0145, 0.05, 8), 0, -0.02, 0.0, Math.PI / 2), S.glow);
    for (const s of ['L', 'R']) { const sx = s === 'L' ? 1 : -1; B('shin' + s, T(G.box(0.012, 0.14, 0.09, 0.005, 1), sx * 0.045, -0.12, -0.04, 0.5), body, 1.0); }
  } else if (cls === 1) { // smash: wide crescent crest, tower shield, giant gauntlets
    crest(1);
    B('wpnL', T(G.box(0.2, 0.36, 0.04, 0.02), 0.07, 0.02, 0.09), body, 0.95); M('wpnL', T(G.box(0.208, 0.012, 0.046, 0.003, 1), 0.07, 0.2, 0.09), gold); M('wpnL', T(G.box(0.208, 0.012, 0.046, 0.003, 1), 0.07, -0.16, 0.09), gold); M('wpnL', T(G.box(0.012, 0.36, 0.046, 0.003, 1), 0.17, 0.02, 0.09), gold); L('wpnL', T(G.cyl(0.04, 0.04, 0.01, 14), 0.07, 0.03, 0.115, Math.PI / 2), S.glow);
    for (const s of ['L', 'R']) M('fore' + s, T(G.box(0.12, 0.09, 0.12, 0.04), 0, -0.16, 0.0), dk);
  } else if (cls === 2) { // ghost: horned ears, lantern, long haori tail skirt, goko ring pack
    crest(2); L('wpnL', T(G.sph(0.06, 12, 10), 0, -0.02, 0, 0, 0, 0, 0.85, 1.1, 0.85), S.glow, 0.85); M('wpnL', T(G.cyl(0.03, 0.03, 0.012, 10), 0, 0.075, 0), gold); M('wpnL', T(G.cyl(0.03, 0.03, 0.012, 10), 0, -0.115, 0), gold);
    M('pack', T(G.tor(0.17, 0.012, Math.PI * 2, 6, 36), 0, 0.12, -0.02, 0.25), gold); L('pack', T(G.tor(0.17, 0.006, Math.PI * 2, 4, 36), 0, 0.12, -0.02, 0.25), S.glow);
    B('hips', G.lathe([[0.001, -0.01], [0.115, -0.02], [0.15, -0.12], [0.2, -0.3], [0.235, -0.4], [0.24, -0.41], [0.23, -0.42], [0.001, -0.42]], seg + 8), body, 0.95); M('hips', T(G.tor(0.236, 0.008, Math.PI * 2, 4, 36), 0, -0.412, 0, Math.PI / 2), gold); L('hips', T(G.tor(0.24, 0.005, Math.PI * 2, 4, 36), 0, -0.425, 0, Math.PI / 2), S.glow, 0.8);
  } else if (cls === 3) { // shock: thunder crest, bo staff with coil ends, Raijin drum ring
    crest(3);
    M('wpn', T(G.cyl(0.013, 0.013, 1.0, 8), 0, 0.12, 0), new THREE.Color(0.2, 0.2, 0.24)); for (const y of [0.68, -0.4]) { M('wpn', T(G.cyl(0.022, 0.022, 0.07, 8), 0, y, 0), gold); L('wpn', T(G.tor(0.025, 0.006, Math.PI * 2, 4, 12), 0, y + 0.045, 0, Math.PI / 2), S.glow); }
    L('wpn', T(G.sph(0.03, 8, 6), 0, 0.72, 0), S.glow, 1.3);
    for (let i = 0; i < 5; i++) { M('dr' + i, T(G.cyl(0.04, 0.04, 0.03, 12), 0, 0, 0, Math.PI / 2), gold); L('dr' + i, T(G.cyl(0.03, 0.03, 0.033, 12), 0, 0, 0, Math.PI / 2), S.glow, 0.9); }
  } else if (cls === 4) { // snipe: jingasa conical hat, yumi bow, quiver
    B('head', T(G.cone(0.17, 0.09, seg + 6), 0, 0.2, 0, 0, 0, 0, 1, 1, 1), body, 1.0); M('head', T(G.tor(0.168, 0.006, Math.PI * 2, 4, 28), 0, 0.157, 0, Math.PI / 2), gold); M('head', T(G.sph(0.012, 6, 5), 0, 0.25, 0), gold);
    M('wpnL', T(G.tube([[0, 0.34, 0.02], [0.03, 0.17, 0.0], [0.04, 0, 0], [0.03, -0.17, 0.0], [0, -0.34, 0.02]], 0.01, 16, 5), 0, 0, 0), gold); L('wpnL', T(G.cyl(0.0035, 0.0035, 0.68, 4), -0.012, 0, 0.02), S.glow, 0.9);
    M('pack', T(G.cyl(0.04, 0.036, 0.34, 10), 0.0, 0.1, -0.03, 0, 0, 0.5), dk); for (let i = 0; i < 3; i++) L('pack', T(G.cone(0.01, 0.07, 5), -0.06 + i * 0.012, 0.31 + i * 0.01, -0.03, 0, 0, 0.5), S.glow, 0.8);
  } else if (cls === 5) { // thief: hooded cowl with a long tail, twin kunai, shuriken
    B('head', T(G.dome(0.1, seg + 6, 8), 0, 0.045, -0.01, 0, 0, 0, 1, 1.05, 1.1), body, 0.88); B('head', T(G.cone(0.05, 0.2, 8), 0, 0.12, -0.15, -1.9), body, 0.88);
    M('wpn', T(G.cone(0.014, 0.12, 4), 0, -0.14, 0.0, Math.PI, 0, 0), steel); M('wpnL', T(G.cone(0.014, 0.12, 4), 0, -0.14, 0.0, Math.PI, 0, 0), steel); L('wpn', T(G.tor(0.015, 0.004, Math.PI * 2, 4, 8), 0, -0.07, 0, Math.PI / 2), S.glow);
    M('pack', T(G.cyl(0.045, 0.045, 0.012, 8), 0, 0.08, -0.04, Math.PI / 2), steel); for (let i = 0; i < 4; i++) M('pack', T(G.cone(0.012, 0.05, 3), Math.cos(i * 1.57) * 0.05, 0.08 + Math.sin(i * 1.57) * 0.05, -0.05, 0, 0, i * 1.57 - 1.57), steel);
  } else if (cls === 6) { // blade: tall single crescent crest, katana, asymmetric big sode
    crest(6);
    M('wpn', T(G.cyl(0.014, 0.014, 0.1, 8), 0, 0.0, 0), dk); M('wpn', T(G.cyl(0.032, 0.032, 0.012, 12), 0, -0.055, 0), gold);
    const bl = G.box(0.02, 0.5, 0.006, 0.002, 1); T(bl, 0, -0.32, 0); M('wpn', bl, new THREE.Color(0.9, 0.95, 1)); L('wpn', T(G.box(0.004, 0.46, 0.006, 0.001, 1), 0, -0.32, -0.004), S.glow, 0.9);
    M('wpn', T(G.cone(0.0084, 0.04, 4), 0, -0.595, 0, Math.PI), new THREE.Color(0.9, 0.95, 1));
  }
  // scarf (runner / thief), sash tails, cape
  const ribbon = (w, h, n, topY, x0, z0, wd0 = w) => { const g = G.plane(w, h, 1, n); T(g, x0, topY - h / 2, z0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = (topY - p.getY(i)) / h; p.setX(i, x0 + (p.getX(i) - x0) * lerpf(wd0 / w, 1.0, f)); } g.computeVertexNormals(); return dbl(g); };
  const lerpf = (a, b, t) => a + (b - a) * t;
  if (cls === 0 || cls === 5) {
    const rs = rig.rest.sc1, top = rs.y;
    rig.chain('glow', ribbon(0.055, 0.46, 8, top, 0, rs.z), S.glow, ['sc1', 'sc2', 'sc3'], [top - 0.15, top - 0.28], 0.04, 0.9);
    L('head', T(G.tor(0.062, 0.016, Math.PI * 2, 5, 18), 0, -0.01, 0, Math.PI / 2, 0, 0, 1, 1, 0.9), S.glow, 0.9);
  }
  for (const s of ['L', 'R']) { const r = rig.rest['ss' + s + '1'], top = r.y; rig.chain('glow', ribbon(0.05, 0.3, 6, top, r.x, r.z), S.glow, ['ss' + s + '1', 'ss' + s + '2', 'ss' + s + '3'], [top - 0.1, top - 0.2], 0.03, 0.9); }
  { // cape: lacquer cloak, gold hem
    const r = rig.rest.cap1, top = r.y + 0.015, h = 0.53 * (cls === 4 || cls === 2 ? 0.8 : 1);
    const g = ribbon(0.2 * c.wid, h, 12, top, 0, r.z - 0.01, 0.2 * c.wid * 0.72); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const f = (top - p.getY(i)) / h, x = p.getX(i); p.setX(i, x * (1 + 0.5 * f)); p.setZ(i, p.getZ(i) - 0.02 * f - 0.035 * (1 - Math.min(1, Math.abs(x) / 0.12)) * 0.0); }
    rig.chain('body', g, body, ['cap1', 'cap2', 'cap3', 'cap4'], [r.y - 0.13, r.y - 0.26, r.y - 0.39], 0.05, 0.85);
    rig.chain('metal', ribbon(0.21 * c.wid * 1.45, 0.012, 1, top - h + 0.004, 0, r.z - 0.045, 0.21 * c.wid * 1.45), gold, ['cap4'], [], 0.05, 0.9);
    M('chest', T(G.box(0.2 * c.wid, 0.014, 0.02, 0.004, 1), 0, 0.155, -0.1), gold);
  }
  // jetpack / hover module
  if (jet) {
    if (cls === 2) { M('pack', T(G.cyl(0.025, 0.03, 0.04, 8), 0, -0.1, 0), dk); } else if (cls === 4) { M('pack', T(G.cyl(0.04, 0.045, 0.09, 10), 0.06, -0.05, 0), dk); M('pack', T(G.cyl(0.04, 0.045, 0.09, 10), -0.06, -0.05, 0), dk); B('pack', T(G.box(0.19, 0.04, 0.05, 0.015), 0, 0.0, 0), body); }
    else { M('pack', T(G.cyl(0.032, 0.036, 0.08, 10), 0.06, -0.05, 0), dk); M('pack', T(G.cyl(0.032, 0.036, 0.08, 10), -0.06, -0.05, 0), dk); }
    const fl = (n, r, h) => L(n, T(G.cone(r, h, 8), 0, -h / 2, 0, Math.PI), S.glow, 1.0);
    fl('fl1', cls === 2 ? 0.05 : 0.036, cls === 2 ? 0.3 : 0.22); fl('fl2', cls === 2 ? 0.05 : 0.036, cls === 2 ? 0.3 : 0.22);
    if (cls === 2) { rig.by.fl1.position.set(0.09, -0.05, 0.0); rig.by.fl2.position.set(-0.09, -0.05, 0); }
  }

  const mats = { body: bodyMaterial(S, { key: 'sam', roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05 }), metal: metalMaterial(S, { key: 'sam', metalness: 0.85, roughness: 0.34 }), glow: glowMaterial() };
  rig.finish(mats);
  const by = rig.by, root = rig.root; root.name = 'opt09-' + cls;
  const hips = by.hips, chest = by.chest, head = by.head, sodes = [by.sodeL, by.sodeR], arms = [by.armL, by.armR], fores = [by.foreL, by.foreR], thighs = [by.thighL, by.thighR], shins = [by.shinL, by.shinR];
  const wpn = by.wpn, wpnL = by.wpnL, eyes = [by.eyeL, by.eyeR], halo = by.halo, sk = [by.skFL, by.skFR, by.skBL, by.skBR, by.skSL, by.skSR], fl1 = by.fl1, fl2 = by.fl2, pack = by.pack;
  const capB = [by.cap1, by.cap2, by.cap3, by.cap4], ssL = [by.ssL1, by.ssL2, by.ssL3], ssR = [by.ssR1, by.ssR2, by.ssR3], scB = [by.sc1, by.sc2, by.sc3], drums = [by.dr0, by.dr1, by.dr2, by.dr3, by.dr4], stars = [by.star0, by.star1, by.star2], orb1 = by.orb1;
  const cape = new Chain(4, 2.6, 0.32), sL = new Chain(3, 3.2, 0.3), sR = new Chain(3, 3.0, 0.3), scf = new Chain(3, 3.0, 0.3);
  const D = new Drive(), Mo = new Motion(), seed = (cls * 13 + skin * 7) % 11, OFF = 1e-4;
  const hSp = new Spring(), sodeS = [new Spring(), new Spring()];
  let blinkT = 0, nextBlink = 1.5, rnd = 0.5 + seed * 0.04;

  function update(dt, t, st) {
    dt = clamp(dt || 0.016, 1 / 240, 1 / 20); st = st || IDLE; D.update(st, dt, t); Mo.track(root, dt); tickMaterials(t);
    const spd = D.spd, dash = D.dash, jt = D.jet, stun = D.stun, wind = D.wind, hold = D.hold, cel = D.cel, lose = D.lose, rel = D.rel.x, cat = D.catchK, ph = D.phase, tt = D.t;
    if (D.take('dashEdge')) { cape.kick(1.6, 0); sL.kick(1.6, 0); sR.kick(1.6, 0); scf.kick(1.8, 0); }
    if (D.take('relEdge')) { cape.kick(-1.2, 0.5); }
    D.take('catchEdge');
    const sw = Math.sin(ph), co = Math.cos(ph), asw = Math.abs(sw), br = Math.sin(tt * 1.9 + seed);
    // ---- hips: samurai poise (weight shift), long-stride run, low dash, kneeling loss
    const hov = c.hover * (0.05 + 0.012 * Math.sin(tt * 2 + seed)) + jt * 0.14;
    const lean = c.lean * (0.1 * spd + 0.4 * dash) + 0.14 * jt + 0.08 * wind + 0.2 * lose;
    const kneel = lose;
    const hy = HY + hov + 0.022 * spd * asw * c.strideK - dash * 0.09 - 0.22 * kneel + cel * Math.abs(Math.sin(tt * 6)) * 0.09 - stun * 0.03 + 0.004 * br - wind * 0.025;
    hips.position.y = hy;
    const sway = 0.03 * Math.sin(tt * 0.9 + seed) * (1 - spd) * (1 - lose);
    hips.position.x = sway * 0.4; hips.position.z = -0.02 * kneel * 0;
    hips.rotation.set(lean, -0.1 * spd * co + 0.2 * stun * Math.sin(tt * 4) + 0.12 * wind, 0.05 * spd * sw + sway + 0.12 * stun * Math.sin(tt * 6.5));
    chest.rotation.set(0.03 * br * (1 - spd) + 0.12 * lose + 0.12 * dash - 0.04 * cel, -0.55 * wind - 0.5 * rel + 0.14 * spd * co + 0.25 * stun * Math.sin(tt * 5), -0.03 * spd * sw);
    const bre = 1 + 0.012 * br; chest.scale.set(bre, 1 + 0.01 * br, bre);
    // ---- legs
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, ps = i ? -sw : sw;
      let tx = -0.7 * c.strideK * ps * spd, kx = spd * (0.2 + 0.85 * Math.max(0, Math.sin(ph + (i ? 0 : Math.PI) + 1.9)));
      // idle stance: left foot back, right foot forward
      tx += (i ? -0.12 : 0.08) * (1 - spd) * (1 - jt) * (1 - lose);
      tx = mix(tx, i ? -0.9 : 0.35, dash); kx = mix(kx, i ? 1.0 : 0.6, dash);
      tx = mix(tx, 0.12 + 0.06 * Math.sin(tt * 3 + i * 2) + (i ? -0.2 : 0.2), jt); kx = mix(kx, i ? 0.5 : 0.1, jt);
      tx = mix(tx, i ? -0.55 : 0.25, wind * 0.6); kx = mix(kx, i ? 0.5 : 0.3, wind * 0.6);
      tx = mix(tx, (i ? -0.5 : -0.25) + 0.2 * Math.sin(tt * 6.3 + i * 2), stun); kx = mix(kx, 0.6 + 0.3 * Math.sin(tt * 6.3 + i), stun);
      tx = mix(tx, -0.3 - 0.3 * Math.sin(tt * 6 + i * 3), cel * 0.5); kx = mix(kx, 0.4 + 0.3 * Math.sin(tt * 6 + i * 3 + 1), cel * 0.5);
      tx = mix(tx, i ? -1.35 : -0.5, lose); kx = mix(kx, i ? 2.2 : 1.9, lose);
      thighs[i].rotation.set(tx, 0, s * (0.05 + 0.18 * lose * i * 0.0 + 0.08 * (1 - spd) * 0 + 0.14 * wind));
      shins[i].rotation.x = kx;
    }
    // skirt plates swing with the legs (lagging spring-ish via smoothing of leg angle)
    for (let i = 0; i < 6; i++) {
      const leg = (i & 1 ? thighs[1] : thighs[0]).rotation.x, front = i < 2 ? 1 : i < 4 ? -1 : 0;
      sk[i].rotation.x = front === 1 ? clamp(leg * 0.5, -0.9, 0.3) - lean * 0.25 : front === -1 ? clamp(leg * 0.45, -0.2, 0.9) + lean * 0.1 : 0;
      sk[i].rotation.x += Math.sin(tt * 2.2 + i) * 0.015;
      sk[i].rotation.z = i >= 4 ? (i & 1 ? -1 : 1) * (0.08 + 0.18 * Math.abs(leg)) : 0;
    }
    // ---- arms
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, ps = i ? -sw : sw;
      let ax = 0.6 * ps * spd * c.strideK + 0.03 * br, az = s * 0.09, fx = -(0.3 + 0.55 * spd);
      if (cls === 3) { if (i) { ax = 0.1 + 0.15 * ps * spd; fx = -0.35; } }
      if (cls === 6 && i) { ax = -0.35 + 0.25 * ps * spd; fx = -0.75; az = -0.12; }
      if (cls === 1 && !i) { ax = -0.2; fx = -1.0; az = 0.18; }
      if (cls === 4 && !i) { ax = -0.9 + 0.1 * br; fx = -0.5; az = 0.05; }
      ax = mix(ax, 0.1, jt); az = mix(az, s * 0.4, jt); fx = mix(fx, -0.6, jt);
      ax = mix(ax, 1.0, dash); az = mix(az, s * 0.1, dash); fx = mix(fx, -0.2, dash);
      ax = mix(ax, -1.0, hold); az = mix(az, -s * 0.28, hold); fx = mix(fx, -0.9, hold);
      ax -= cat * 0.5; az += s * cat * 0.4;
      const wv = Math.min(1, wind * 2.5);
      if (i === 1) { ax = mix(ax, 1.3 + 0.9 * wind, wv) + 2.1 * rel; az = mix(az, -0.4, wv); fx = mix(fx, -0.9, wv) + 0.5 * rel; }
      else { ax = mix(ax, -0.95, wv); az = mix(az, 0.12, wv); fx = mix(fx, -0.2, wv); }
      ax = mix(ax, i ? -2.7 : -0.7, cel); az = mix(az, s * (i ? 0.35 : 0.6), cel); fx = mix(fx, i ? -0.3 : -0.2, cel);
      ax = mix(ax, -0.5 + 0.1 * Math.sin(tt), lose); az = mix(az, s * 0.1, lose); fx = mix(fx, -0.5, lose);
      ax = mix(ax, 0.6 * Math.sin(tt * 6.5 + i * 2.4), stun); az = mix(az, s * 0.5, stun); fx = mix(fx, -0.4 + 0.3 * Math.sin(tt * 6 + i), stun);
      arms[i].rotation.set(ax, 0, az); fores[i].rotation.x = fx;
      sodeS[i].to(ax * 0.35, dt, 5, 0.45); sodes[i].rotation.set(sodeS[i].x * 0.7, 0, az * 0.5);
    }
    const upR = arms[1].rotation.x + fores[1].rotation.x, upL = arms[0].rotation.x + fores[0].rotation.x;
    wpn.rotation.set(cls === 3 ? -upR * 0.92 + 0.12 * Math.sin(tt * 1.3) * (1 - spd) : cls === 6 ? 0.1 + 0.5 * wind - 0.4 * dash : 0, 0, 0);
    wpnL.rotation.set(cls === 1 ? -upL : cls === 4 || cls === 2 ? -upL * 0.92 : 0, 0, cls === 2 ? 0.1 * Math.sin(tt * 2 + 1) : 0);
    // ---- head and eyes
    hSp.to(D.look * 0.8, dt, 5, 0.6);
    head.rotation.set(0.05 * spd - 0.1 * jt + 0.5 * lose - 0.1 * cel - 0.2 * lean + 0.04 * br, hSp.x + 0.08 * Math.sin(tt * 0.5 + seed) * (1 - spd) * (1 - lose), 0.22 * stun * Math.sin(tt * 7) + 0.05 * cel * Math.sin(tt * 4));
    blinkT -= dt; if (tt >= nextBlink) { blinkT = 0.13; rnd = (rnd * 9301 + 49297) % 233280; nextBlink = tt + 2 + (rnd / 233280) * 4; } if (tt < nextBlink - 9) nextBlink = tt + 1;
    const open = 1 - (blinkT > 0 ? Math.sin(3.1416 * (1 - blinkT / 0.13)) : 0);
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1;
      const sy = open * mix(1, 0.45, dash) * mix(1, 0.15, lose) * (1 + 0.5 * cat) * mix(1, 0.7, wind), sx = 1 + 0.25 * dash + 0.2 * cat;
      eyes[i].scale.set(sx, Math.max(0.1, sy), 1); eyes[i].rotation.z = s * (0.3 + 0.25 * dash) * (1 - cel) - s * 0.5 * cel + stun * Math.sin(tt * 8 + i * 3.1) * 0.7 - lose * s * -0.3;
    }
    // ---- cloth springs
    const trail = 0.1 + 0.7 * spd + 0.8 * dash + 0.3 * jt + 0.5 * Mo.fwd * 0.05 - 0.6 * cel * 0 + 0.3 * lose * 0;
    const roll = clamp(Mo.side * 0.06 + Mo.turn * 0.08 + stun * 0.5 * Math.sin(tt * 5), -0.7, 0.7), fl = 0.05 + 0.2 * spd + 0.18 * dash + 0.14 * cel + 0.03 * Math.sin(tt * 0.8);
    cape.update(dt, trail * (1 - lose * 0.8) + 0.5 * cel * Math.sin(tt * 3) , roll, fl, tt, seed, 5.5); cape.apply(capB);
    sL.update(dt, trail * 1.1, roll, fl * 1.3, tt, seed + 1, 7); sL.apply(ssL); sR.update(dt, trail * 1.1, roll, fl * 1.3, tt, seed + 2, 7.4); sR.apply(ssR);
    if (cls === 0 || cls === 5) { scf.update(dt, trail * 1.3 + 0.3, roll, fl * 1.5, tt, seed + 3, 8); scf.apply(scB); }
    // ---- extras
    halo.position.y = 0.2 + 0.01 * Math.sin(tt * 2.5); halo.rotation.set(0.2 + 0.08 * Math.sin(tt * 1.7), tt * 0.9, 0);
    for (let i = 0; i < 3; i++) { const a = tt * 4.5 + i * 2.094; stars[i].position.set(Math.cos(a) * 0.12, 0.2 + 0.02 * Math.sin(a * 2), Math.sin(a) * 0.12); stars[i].scale.setScalar(stun > 0.4 ? stun : OFF); }
    if (cls === 3) for (let i = 0; i < 5; i++) { const a = tt * (1.4 + 1.6 * wind + spd) + i * 1.2566; drums[i].position.set(Math.cos(a) * 0.25, 0.2 + Math.sin(a) * 0.25, -0.14); drums[i].rotation.set(0, 0, a * 2); drums[i].scale.setScalar(1 + 0.3 * wind); }
    if (cls === 2) for (let i = 0; i < 5; i++) drums[i].scale.setScalar(OFF);
    if (jet) {
      const f = jt + dash * 0.8 + c.hover * 0.12 + spd * 0.15, fh = 0.25 + f * 1.3 + 0.12 * Math.sin(tt * 38 + seed) + 0.07 * Math.sin(tt * 61);
      fl1.scale.set(1 + 0.2 * f, fh, 1 + 0.2 * f); if (cls === 2) fl2.scale.setScalar(OFF); else fl2.scale.set(1 + 0.2 * f, fh * (0.92 + 0.1 * Math.sin(tt * 47)), 1 + 0.2 * f);
    } else { fl1.scale.setScalar(OFF); fl2.scale.setScalar(OFF); }
    if (cls !== 3 && cls !== 2) for (let i = 0; i < 5; i++) drums[i].scale.setScalar(OFF);
  }
  if (cls === 2) fl1.position.set(0, -0.55, 0.14);
  head.scale.setScalar(1.2);
  update(0.016, 0, IDLE);
  return { root, update, dispose() { rig.dispose(); } };
}
