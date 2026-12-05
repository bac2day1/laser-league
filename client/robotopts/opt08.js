// opt08 - Retro-Future Toy Robot: lovable vinyl / tin-toy robot. Chunky cylinder limbs, big round gloves + boots, a screen face with real eye animation,
// a springy antenna bulb and a wind-up key (or a jetpack on Ghost / Snipe / Thief). Glossy team-colour vinyl against brushed metal.
import * as THREE from 'three';
import { Rig, G, T, wrapY, Spring, Drive, Motion, IDLE, skinSpec, bodyMaterial, metalMaterial, glowMaterial, tickMaterials, smooth, clamp, mix, Q } from './_c_kit.js';

export const meta = {
  id: 'opt08', name: 'Retro-Future Toy Robot',
  pitch: 'A lovable glossy vinyl-and-tin toy robot with big round gloves and boots, a screen face that blinks and emotes, a bobbing antenna bulb and a wind-up key.',
  refs: 'WALL-E, Bender, Astro Boy, Fisher-Price meets sci-fi, vinyl designer toys (Kidrobot), Overwatch Lucio-style friendliness',
  tris: 5800, drawCalls: 3,
  strengths: ['Instant personality: the screen face blinks, squints when dashing, goes X-eyed when stunned and happy-arcs when celebrating', 'Team colour is huge and glossy: head shell, torso, gloves and boots', 'Very readable chunky silhouette at 40 px; class gear is oversized on purpose (horns, tesla coil, scope, blade, hood)', 'Cheap: 3 draw calls, one skeleton, no textures needed'],
  risks: ['Cute rather than edgy: may feel too soft for a laser-dodging arena', 'Chunky limbs limit how acrobatic a dash/jet can look', 'Glossy vinyl relies on a good environment map in the match renderer'],
};

const CP = [
  { torso: 0.92, limb: 0.85, hand: 0.95, lean: 1.3, stride: 1.2, hover: 0 },       // runner
  { torso: 1.2, limb: 1.2, hand: 1.5, lean: 0.8, stride: 0.85, hover: 0 },         // smash
  { torso: 0.95, limb: 0.9, hand: 1.0, lean: 1.0, stride: 1.0, hover: 1 },         // ghost
  { torso: 1.0, limb: 1.0, hand: 1.15, lean: 1.0, stride: 1.0, hover: 0 },         // shock
  { torso: 0.9, limb: 0.9, hand: 0.95, lean: 0.9, stride: 1.0, hover: 1 },         // snipe
  { torso: 0.95, limb: 0.9, hand: 0.95, lean: 1.5, stride: 1.1, hover: 1 },        // thief
  { torso: 1.0, limb: 0.95, hand: 1.0, lean: 1.15, stride: 1.1, hover: 0 },        // blade
];
const JET = [false, false, true, false, true, true, false];
const HOME_Y = 0.31;

export function build({ cls = 0, skin = 0, team = '#39e6ff', quality = 2 } = {}) {
  const q = quality | 0, c = CP[cls] || CP[0], S = skinSpec(skin, team), rig = new Rig(), jet = JET[cls];
  const body = S.body, trim = S.trim || S.metal, dark = new THREE.Color(0.025, 0.03, 0.045);
  const B = (b, g, col = body, k = 1) => rig.add(b, 'body', g, col, k);
  const M = (b, g, col = S.metal, k = 1) => rig.add(b, 'metal', g, col, k);
  const L = (b, g, col = S.glow, k = 1) => rig.add(b, 'glow', g, col, k);
  const seg = Q(q, 8, 10, 12), rows = Q(q, 6, 8, 10);

  // ---- skeleton
  rig.bone('hips', null, 0, HOME_Y, 0); rig.bone('chest', 'hips', 0, 0.06, 0); rig.bone('head', 'chest', 0, 0.23, 0);
  rig.bone('ant1', 'head', 0, 0.31, 0); rig.bone('ant2', 'ant1', 0, 0.12, 0);
  for (const n of ['eyeL', 'arcL', 'xL']) rig.bone(n, 'head', 0.072, 0.19, 0.163);
  for (const n of ['eyeR', 'arcR', 'xR']) rig.bone(n, 'head', -0.072, 0.19, 0.163);
  rig.bone('mouth', 'head', 0, 0.1, 0.163); rig.bone('smile', 'head', 0, 0.118, 0.163);
  rig.bone('halo', 'head', 0, 0.5, 0);
  for (let i = 0; i < 3; i++) rig.bone('star' + i, 'head', 0, 0.42, 0);
  rig.bone('armL', 'chest', 0.19, 0.16, 0); rig.bone('foreL', 'armL', 0, -0.145, 0);
  rig.bone('armR', 'chest', -0.19, 0.16, 0); rig.bone('foreR', 'armR', 0, -0.145, 0);
  rig.bone('thighL', 'hips', 0.085, -0.03, 0); rig.bone('shinL', 'thighL', 0, -0.12, 0);
  rig.bone('thighR', 'hips', -0.085, -0.03, 0); rig.bone('shinR', 'thighR', 0, -0.12, 0);
  rig.bone('key', 'chest', 0, 0.09, -0.13);
  rig.bone('pack', 'chest', 0, 0.1, -0.15); rig.bone('fl1', 'pack', 0.07, -0.14, 0); rig.bone('fl2', 'pack', -0.07, -0.14, 0);
  rig.bone('orb1', 'hips', 0, 0.3, 0); rig.bone('orb2', 'hips', 0, 0.3, 0);

  // ---- body: hips, legs, torso
  M('hips', T(G.cyl(0.1, 0.095, 0.07, seg), 0, 0, 0));
  for (const s of ['L', 'R']) {
    const lk = c.limb;
    M('thigh' + s, T(G.cyl(0.05 * lk, 0.054 * lk, 0.12, seg), 0, -0.06, 0));
    M('thigh' + s, T(G.sph(0.062 * lk, 10, 8), 0, -0.12, 0), trim);
    M('shin' + s, T(G.cyl(0.054 * lk, 0.058 * lk, 0.1, seg), 0, -0.05, 0));
    if (cls !== 2) {
      B('shin' + s, T(G.sph(1, seg, 10), 0, -0.118, 0.025, 0, 0, 0, 0.1 * lk, 0.055, 0.135));
      M('shin' + s, T(G.cyl(0.07 * lk, 0.074 * lk, 0.014, seg), 0, -0.1, 0), trim);
    }
  }
  const torso = G.lathe([[0, -0.085], [0.095, -0.085], [0.125, -0.065], [0.147, -0.02], [0.156, 0.06], [0.149, 0.15], [0.126, 0.205], [0.09, 0.226], [0, 0.226]], seg + 4);
  B('chest', T(torso, 0, 0, 0, 0, 0, 0, c.torso, 1, 0.84 * Math.min(1.1, c.torso)));
  M('chest', T(G.tor(0.128 * c.torso, 0.012, Math.PI * 2, 6, 24), 0, -0.058, 0, Math.PI / 2, 0, 0, 1, 0.84, 1), trim);
  M('chest', T(G.tor(0.092 * c.torso, 0.011, Math.PI * 2, 6, 20), 0, 0.215, 0, Math.PI / 2, 0, 0, 1, 0.84, 1), trim);
  const pz = 0.131 * Math.min(1.1, c.torso);
  if (cls !== 3) {
    M('chest', T(G.box(0.15, 0.1, 0.02, 0.012), 0, 0.07, pz), dark);
    L('chest', T(G.cyl(0.026, 0.026, 0.012, 14), 0, 0.085, pz + 0.012, Math.PI / 2), S.glow);
    for (let i = 0; i < 3; i++) L('chest', T(G.cyl(0.007, 0.007, 0.008, 6), (i - 1) * 0.034, 0.045, pz + 0.011, Math.PI / 2), S.glow, 0.8);
  }
  M('head', T(G.cyl(0.055, 0.065, 0.07, seg), 0, 0.0, 0));
  // shoulders / arms / hands
  for (const s of ['L', 'R']) {
    const lk = c.limb, sx = s === 'L' ? 1 : -1;
    M('arm' + s, T(G.sph(0.062 * lk, 12, 10), 0, 0, 0), trim);
    M('arm' + s, T(G.cyl(0.042 * lk, 0.044 * lk, 0.13, seg), 0, -0.07, 0));
    M('fore' + s, T(G.sph(0.05 * lk, 10, 8), 0, 0, 0));
    M('fore' + s, T(G.cyl(0.044 * lk, 0.048 * lk, 0.1, seg), 0, -0.06, 0));
    M('fore' + s, T(G.tor(0.056 * lk, 0.015, Math.PI * 2, 6, 16), 0, -0.1, 0, Math.PI / 2), trim);
    const hr = 0.068 * c.hand;
    B('fore' + s, T(G.sph(hr, seg, 10), 0, -0.145 - (c.hand - 1) * 0.02, 0));
    if (c.hand > 1.3) M('fore' + s, T(G.tor(hr * 0.78, 0.012, Math.PI * 2, 6, 18), 0, -0.145, 0, Math.PI / 2), trim);
    void sx;
  }

  // ---- head: shell, screen, ears, rivets, antenna
  B('head', T(G.box(0.36, 0.3, 0.31, 0.09, 3), 0, 0.16, 0));
  M('head', T(G.box(0.29, 0.205, 0.03, 0.06, 2), 0, 0.165, 0.145), dark);
  for (const sx of [-1, 1]) {
    M('head', T(G.cyl(0.052, 0.052, 0.034, seg), sx * 0.19, 0.16, 0, 0, 0, Math.PI / 2), S.metal);
    M('head', T(G.cyl(0.03, 0.03, 0.02, seg), sx * 0.21, 0.16, 0, 0, 0, Math.PI / 2), trim);
    if (q > 0) for (const sy of [0.075, 0.255]) M('head', T(G.sph(0.0095, 6, 5), sx * 0.15, sy, 0.152), trim);
  }
  M('head', T(G.cyl(0.03, 0.04, 0.03, seg), 0, 0.312, 0));
  M('ant1', T(G.cyl(0.0075, 0.0085, 0.12, 6), 0, 0.055, 0));
  L('ant2', T(G.sph(0.04, 12, 10), 0, 0.02, 0));
  L('ant2', T(G.sph(0.022, 8, 6), 0, 0.02, 0), white(1.0), 3.5);
  // eyes (one bone per expression, hidden by scale)
  for (const s of ['L', 'R']) {
    L('eye' + s, T(G.cap(0.03, 0.026, 4, 12), 0, 0, 0));
    L('arc' + s, T(G.tor(0.034, 0.0105, Math.PI, 5, 14), 0, -0.012, 0));
    L('x' + s, T(G.box(0.085, 0.015, 0.01, 0.005, 1), 0, 0, 0, 0, 0, Math.PI / 4));
    L('x' + s, T(G.box(0.085, 0.015, 0.01, 0.005, 1), 0, 0, 0, 0, 0, -Math.PI / 4));
  }
  L('mouth', T(G.cap(0.0085, 0.05, 3, 8), 0, 0, 0, 0, 0, Math.PI / 2));
  L('smile', T(G.tor(0.036, 0.0095, Math.PI, 5, 14), 0, 0.015, 0, 0, 0, Math.PI));

  // ---- skin hats
  const hat = S.hat;
  if (hat === 'visor') { M('head', T(G.box(0.34, 0.034, 0.09, 0.012), 0, 0.29, 0.13, -0.18), dark); L('head', T(G.box(0.3, 0.007, 0.004, 0.002, 1), 0, 0.275, 0.178, -0.18), S.glow, 0.9); }
  else if (hat === 'crown') for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; M('head', T(G.cone(0.02, 0.075, 5), Math.cos(a) * 0.105, 0.35, Math.sin(a) * 0.105, 0, 0, 0), trim); M('head', T(G.sph(0.012, 6, 5), Math.cos(a) * 0.105, 0.39, Math.sin(a) * 0.105), trim, 1.1); }
  else if (hat === 'antenna') { M('head', T(G.cyl(0.006, 0.007, 0.2, 6), -0.11, 0.4, -0.05, 0.2, 0, 0.25), trim); M('head', T(G.dome(0.055, 12, 5), -0.14, 0.495, -0.065, 0.2 - 1.2, 0, 0.25 + 0.4, 1, 0.5, 1), trim); }
  else if (hat === 'horns') for (const sx of [-1, 1]) { M('head', T(G.cone(0.035, 0.15, 8), sx * 0.12, 0.38, 0, 0, 0, -sx * 0.5), S.metal, 0.6); L('head', T(G.cone(0.013, 0.05, 6), sx * 0.15, 0.455, 0, 0, 0, -sx * 0.5), S.glow); }
  if (hat === 'halo') { L('halo', T(G.tor(0.15, 0.011, Math.PI * 2, 6, 32), 0, 0, 0, Math.PI / 2 - 0.12), S.glow, 1.0); }

  // ---- class gear
  const gear = {};
  if (cls === 0) { // runner: swept head fin, aero back wings, racing stripe
    B('head', T(G.box(0.03, 0.22, 0.32, 0.01, 1), 0, 0.39, -0.08, -0.5), body, 1.05); L('head', T(G.box(0.008, 0.18, 0.24, 0.003, 1), 0, 0.39, -0.085, -0.5), S.glow, 1.05);
    M('head', T(G.tor(0.18, 0.012, Math.PI * 2, 6, 30), 0, 0.25, 0, Math.PI / 2, 0, 0, 1, 0.85, 1), trim);
    for (const sx of [-1, 1]) { B('chest', T(G.box(0.2, 0.012, 0.15, 0.006, 1), sx * 0.15, 0.13, -0.17, 0.25, sx * -0.55, sx * 0.35), body, 0.95); M('chest', T(G.cone(0.02, 0.07, 6), sx * 0.075, 0.03, -0.17, -Math.PI / 2), trim); }
    for (const sx of [-1, 1]) L('chest', T(G.box(0.012, 0.18, 0.012, 0.004, 1), sx * 0.121, 0.07, 0.065, 0, 0.5 * sx, 0), S.glow, 0.8);
  } else if (cls === 1) { // smash: bull horns, giant domed pauldrons, chest guard
    for (const sx of [-1, 1]) {
      M('head', T(G.cone(0.045, 0.17, 10), sx * 0.15, 0.36, 0.03, 0.15, 0, -sx * 1.0), S.metal, 0.9); M('head', T(G.sph(0.045, 8, 6), sx * 0.13, 0.31, 0.03), trim);
    }
    for (const s of ['L', 'R']) {
      const sx = s === 'L' ? 1 : -1;
      const pl = (g, rz) => T(T(g, 0, 0, 0, 0, 0, rz), sx * 0.04, 0.03, 0);
      B('arm' + s, pl(T(G.dome(0.115, 16, 8), 0, 0, 0, 0, 0, 0, 1, 0.8, 1.05), sx * -0.28));
      M('arm' + s, pl(T(G.tor(0.113, 0.012, Math.PI * 2, 6, 22), 0, 0, 0, Math.PI / 2, 0, 0, 1, 1.05, 0.8), sx * -0.28), trim);
      L('arm' + s, T(G.sph(0.018, 8, 6), sx * 0.075, 0.1, 0.06), S.glow);
    }
    M('chest', T(G.tor(0.15, 0.02, Math.PI * 2, 8, 28), 0, -0.035, 0, Math.PI / 2, 0, 0, 1, 0.9, 1), trim);
  } else if (cls === 2) { // ghost: bell skirt, hover ring, wisps
    const sk = G.lathe([[0.001, 0.035], [0.1, 0.03], [0.125, -0.03], [0.17, -0.15], [0.215, -0.245], [0.222, -0.25], [0.21, -0.262], [0.001, -0.262]], seg + 6);
    B('hips', sk, body, 1);
    M('hips', T(G.tor(0.218, 0.014, Math.PI * 2, 8, 36), 0, -0.252, 0, Math.PI / 2), trim);
    L('hips', T(G.tor(0.24, 0.007, Math.PI * 2, 5, 40), 0, -0.262, 0, Math.PI / 2), S.glow, 0.75);
    L('orb1', T(G.sph(0.034, 10, 8), 0, 0, 0)); L('orb2', T(G.sph(0.034, 10, 8), 0, 0, 0));
    L('orb1', T(G.sph(0.058, 10, 8), 0, 0, 0), S.glow, 0.15); L('orb2', T(G.sph(0.058, 10, 8), 0, 0, 0), S.glow, 0.15);
    for (const sx of [-1, 1]) B('head', T(G.cone(0.045, 0.13, 8), sx * 0.12, 0.34, -0.03, 0.2, 0, -sx * 0.5), body, 1);
  } else if (cls === 3) { // shock: tesla antenna, lightning chest bolt, coil gauntlets
    for (let i = 0; i < 3; i++) M('ant1', T(G.tor(0.034 - i * 0.004, 0.009, Math.PI * 2, 6, 16), 0, 0.035 + i * 0.032, 0, Math.PI / 2), trim);
    for (const sx of [-1, 1]) L('ant1', T(G.tube([[0.01, 0.1, 0], [sx * 0.09, 0.14, 0], [sx * 0.12, 0.2, 0]], 0.005, 8, 4), 0, 0, 0), S.glow, 0.9);
    const bolt = new THREE.Shape(); bolt.moveTo(0.012, 0.05); bolt.lineTo(-0.03, -0.005); bolt.lineTo(-0.003, -0.005); bolt.lineTo(-0.014, -0.05); bolt.lineTo(0.03, 0.008); bolt.lineTo(0.003, 0.008); bolt.closePath();
    M('chest', T(G.box(0.15, 0.11, 0.02, 0.012), 0, 0.075, pz), dark);
    L('chest', T(new THREE.ExtrudeGeometry(bolt, { depth: 0.012, bevelEnabled: false }), 0, 0.075, pz + 0.01, 0, 0, 0, 1.35), S.glow);
    for (const s of ['L', 'R']) {
      for (let i = 0; i < 3; i++) M('fore' + s, T(G.tor(0.052, 0.01, Math.PI * 2, 6, 18), 0, -0.035 - i * 0.03, 0, Math.PI / 2), i === 1 ? trim : S.metal);
      L('fore' + s, T(G.tor(0.054, 0.005, Math.PI * 2, 4, 18), 0, -0.065, 0, Math.PI / 2), S.glow, 0.9);
      M('arm' + s, T(G.cone(0.03, 0.09, 6), (s === 'L' ? 1 : -1) * 0.04, 0.07, 0, 0, 0, (s === 'L' ? -1 : 1) * 1.0), trim);
    }
    gear.bolt = true;
  } else if (cls === 4) { // snipe: scope monocle, long rifle on right arm, tall mast
    M('head', T(G.cyl(0.05, 0.05, 0.16, seg), -0.1, 0.22, 0.2, Math.PI / 2), S.metal); M('head', T(G.cyl(0.062, 0.062, 0.03, seg), -0.1, 0.22, 0.285, Math.PI / 2), trim);
    L('head', T(G.cyl(0.044, 0.044, 0.01, seg), -0.1, 0.22, 0.298, Math.PI / 2), S.glow, 1.0); M('head', T(G.box(0.03, 0.035, 0.06, 0.008, 1), -0.1, 0.275, 0.16), trim);
    M('foreR', T(G.cyl(0.026, 0.03, 0.34, 10), 0, -0.34, 0), S.metal); M('foreR', T(G.cyl(0.04, 0.04, 0.05, 10), 0, -0.16, 0), trim); M('foreR', T(G.cyl(0.035, 0.035, 0.03, 10), 0, -0.505, 0), trim);
    L('foreR', T(G.cyl(0.012, 0.012, 0.02, 8), 0, -0.52, 0), S.glow);
    M('pack', T(G.cyl(0.006, 0.006, 0.36, 5), 0.1, 0.17, 0, 0, 0, -0.1), trim); L('pack', T(G.sph(0.016, 6, 5), 0.118, 0.35, 0), S.glow);
  } else if (cls === 5) { // thief: cap + brim, bandit scarf, loot sack
    B('head', T(G.dome(0.19, 20, 8), 0, 0.17, -0.01, 0, 0, 0, 1, 0.78, 0.92), body, 0.92);
    B('head', T(G.box(0.34, 0.022, 0.12, 0.01, 1), 0, 0.285, 0.15, 0.1), body, 0.8); M('head', T(G.box(0.345, 0.008, 0.123, 0.004, 1), 0, 0.272, 0.15, 0.1), trim);
    B('chest', T(G.tor(0.105, 0.032, Math.PI * 2, 8, 20), 0, 0.225, 0, Math.PI / 2, 0, 0, 1, 0.9, 1), body, 0.9);
    B('chest', T(G.box(0.07, 0.13, 0.025, 0.01, 1), 0.04, 0.15, -0.13, 0.2), body, 0.85);
    B('pack', T(G.sph(0.15, 14, 10), 0, 0.0, -0.1, 0, 0, 0, 1, 1.0, 0.9), body, 0.8); B('pack', T(G.cone(0.04, 0.09, 8), 0, 0.17, -0.1, -0.3), body, 0.8); M('pack', T(G.tor(0.058, 0.015, Math.PI * 2, 6, 14), 0, 0.125, -0.1, Math.PI / 2 - 0.3), trim);
    M('head', T(G.sph(0.04, 8, 6), 0, 0.325, 0), trim);
  } else if (cls === 6) { // blade: forearm blade, shoulder spikes, forward-swept crest
    const blade = G.cone(0.05, 0.5, 4); T(blade, 0, 0, 0, 0, Math.PI / 4, 0, 0.45, 1, 1.6); T(blade, 0, -0.45, 0, Math.PI);
    M('foreR', blade, new THREE.Color(0.9, 0.95, 1), 1); L('foreR', T(G.box(0.006, 0.4, 0.004, 0.002, 1), 0, -0.42, 0.03), S.glow, 1);
    M('foreR', T(G.cyl(0.07, 0.07, 0.014, seg), 0, -0.2, 0), trim);
    for (const sx of [-1, 1]) { B('chest', T(G.cone(0.04, 0.16, 8), sx * 0.2, 0.25, 0, 0, 0, -sx * 1.1), body, 1); M('chest', T(G.cone(0.015, 0.07, 6), sx * 0.255, 0.265, 0, 0, 0, -sx * 1.1), trim); }
    B('head', T(G.box(0.025, 0.17, 0.26, 0.01, 1), 0, 0.38, 0.05, 0.7), body, 1.05); L('head', T(G.box(0.007, 0.13, 0.19, 0.003, 1), 0, 0.385, 0.05, 0.7), S.glow, 1);
  }
  // wind-up key (non-jetpack classes) or jetpack
  if (!jet) {
    M('key', T(G.cyl(0.013, 0.013, 0.06, 8), 0, 0, -0.03, Math.PI / 2), trim);
    for (const sx of [-1, 1]) M('key', T(G.sph(1, 12, 8), sx * 0.052, 0, -0.062, 0, 0, 0, 0.05, 0.034, 0.011), trim);
    M('key', T(G.cyl(0.02, 0.02, 0.012, 8), 0, 0, -0.01, Math.PI / 2), S.metal);
  } else {
    if (cls === 2) { for (const sx of [-1, 1]) { M('pack', T(G.cyl(0.04, 0.044, 0.2, seg), sx * 0.07, 0, 0), S.metal); B('pack', T(G.dome(0.044, 10, 5), sx * 0.07, 0.1, 0), body); M('pack', T(G.cone(0.05, 0.04, 10), sx * 0.07, -0.12, 0, Math.PI), dark); } }
    else if (cls === 4) { M('pack', T(G.cyl(0.065, 0.07, 0.22, seg), 0, 0, 0), S.metal); B('pack', T(G.dome(0.065, 10, 5), 0, 0.11, 0), body); M('pack', T(G.cone(0.085, 0.05, 12), 0, -0.135, 0, Math.PI), dark); for (const sx of [-1, 1]) B('pack', T(G.box(0.014, 0.14, 0.1, 0.005, 1), sx * 0.09, -0.02, 0.0, 0, 0, sx * -0.3), body, 0.9); }
    else { for (const sx of [-1, 1]) { M('pack', T(G.cyl(0.03, 0.034, 0.1, 10), sx * 0.07, -0.1, 0.0), S.metal); M('pack', T(G.cone(0.04, 0.03, 8), sx * 0.07, -0.16, 0, Math.PI), dark); } }
    const fl = (n, r, h) => L(n, T(G.cone(r, h, 8), 0, -h / 2, 0, Math.PI), S.glow, 1.0);
    if (cls === 4) { fl('fl1', 0.075, 0.3); } else if (cls === 2) { fl('fl1', 0.042, 0.24); fl('fl2', 0.042, 0.24); } else { fl('fl1', 0.034, 0.2); fl('fl2', 0.034, 0.2); }
  }

  const mats = { body: bodyMaterial(S, { key: 'toy', roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 }), metal: metalMaterial(S), glow: glowMaterial() };
  rig.finish(mats);
  const by = rig.by, root = rig.root; root.name = 'opt08-' + cls;
  // pre-fetch bones into plain locals (no lookups in update)
  const hips = by.hips, chest = by.chest, head = by.head, ant1 = by.ant1, ant2 = by.ant2, arms = [by.armL, by.armR], fores = [by.foreL, by.foreR], thighs = [by.thighL, by.thighR], shins = [by.shinL, by.shinR];
  const eyes = [by.eyeL, by.eyeR], arcs = [by.arcL, by.arcR], xs = [by.xL, by.xR], mouth = by.mouth, smile = by.smile, key = by.key, halo = by.halo, stars = [by.star0, by.star1, by.star2];
  const fl1 = by.fl1, fl2 = by.fl2, orb1 = by.orb1, orb2 = by.orb2;
  const D = new Drive(), Mo = new Motion(), aX = new Spring(), aZ = new Spring(), bX = new Spring(), bZ = new Spring(), kA = new Spring();
  let keyT = 0, nextTick = 1.2, nextBlink = 1.5, blinkT = 0, prevY = HOME_Y, seed = (cls * 977 + skin * 131) % 7, rnd = 0.37 + seed * 0.07;
  const OFF = 1e-4;
  const idleArm = cls === 1 ? 0.32 : 0.12;
  const rifle = cls === 4 || cls === 6;

  function update(dt, t, st) {
    dt = clamp(dt || 0.016, 1 / 240, 1 / 20); st = st || IDLE; D.update(st, dt, t); Mo.track(root, dt); tickMaterials(t);
    const spd = D.spd, dash = D.dash, jt = D.jet, stun = D.stun, wind = D.wind, hold = D.hold, cel = D.cel, lose = D.lose, rel = D.rel.x, cat = D.catchK, ph = D.phase;
    const sw = Math.sin(ph), co = Math.cos(ph), asw = Math.abs(sw), tt = D.t;
    const br = Math.sin(tt * 2.3 + seed);
    // ---- hips / spine
    const hov = c.hover * (0.045 + 0.015 * Math.sin(tt * 2.2 + seed)) + jt * 0.13;
    const lean = c.lean * (0.1 * spd + 0.36 * dash) + 0.2 * jt + 0.34 * lose - 0.08 * cel + (cls === 5 ? 0.12 : 0) + 0.05 * wind;
    const bobY = 0.032 * spd * asw * c.stride + cel * Math.abs(Math.sin(tt * 7.5)) * 0.15 + 0.004 * br + hov - lose * 0.075 - stun * 0.015 * Math.abs(Math.sin(tt * 9));
    hips.position.y = HOME_Y + bobY;
    const roll = 0.1 * spd * sw * c.stride + stun * 0.2 * Math.sin(tt * 8.5) + 0.02 * Math.sin(tt * 1.3 + seed) * (1 - spd) + Mo.turn * -0.02;
    hips.rotation.set(lean, 0.12 * spd * co * c.stride + stun * 0.15 * Math.sin(tt * 6), roll);
    const sY = 1 + 0.014 * br - 0.04 * spd * (co * co) - 0.1 * dash + 0.05 * cel * Math.sin(tt * 7.5), sXZ = 1 / Math.sqrt(sY);
    chest.scale.set(sXZ * (1 - 0.08 * dash), sY, sXZ * (1 + 0.2 * dash));
    chest.rotation.set(0.04 * wind + 0.18 * lose, -0.55 * wind - 0.45 * rel - 0.1 * spd * co + stun * 0.1 * Math.sin(tt * 5), -roll * 0.5);
    // ---- legs
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, ps = i ? -sw : sw, run = -0.55 * c.stride * ps * spd;
      let tx = run + dash * 0.55 + jt * (0.28 + 0.1 * Math.sin(tt * 5 + i * 2)) + stun * 0.3 * Math.sin(tt * 8.7 + i * 2.1) - lose * 0.55 - cel * (0.2 + 0.25 * Math.sin(tt * 7.5 + i * 3));
      let kx = spd * (0.15 + 0.6 * Math.max(0, Math.sin(ph * 1 + (i ? 0 : Math.PI) + 2.0))) + jt * 0.55 + dash * 0.5 + lose * 1.0 + cel * 0.6 + stun * 0.2;
      if (cls === 1) tx *= 0.85;
      thighs[i].rotation.set(tx, 0, s * (0.03 + 0.05 * (1 - spd) * 0 + 0.05 * jt));
      shins[i].rotation.x = kx;
    }
    // ---- arms: layered poses
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, ps = i ? -sw : sw;
      let ax = 0.75 * ps * spd * c.stride + 0.03 * br, az = idleArm * s * 0 + (i ? -idleArm : idleArm), fx = -(0.22 + 0.5 * spd);
      if (rifle && i === 1) { ax = -0.55 + 0.3 * ax; fx = -1.0; az = -0.08; }
      ax = mix(ax, 0.12, jt); az = mix(az, s * 0.5, jt); fx = mix(fx, -0.2, jt);
      ax = mix(ax, 1.15, dash); az = mix(az, s * 0.12, dash); fx = mix(fx, -0.15, dash);
      ax = mix(ax, -1.08, hold); az = mix(az, -s * 0.3, hold); fx = mix(fx, -0.85, hold);
      ax -= cat * 0.5; az += s * cat * 0.55;
      const wv = Math.min(1, wind * 2.5);
      if (i === 1) { ax = mix(ax, 1.3 + 0.9 * wind, wv) + 2.0 * rel; az = mix(az, -0.35, wv); fx = mix(fx, -0.7, wv) + 0.5 * rel; }
      else { ax = mix(ax, -0.9, wv); az = mix(az, 0.1, wv); }
      ax = mix(ax, -2.7 + 0.35 * Math.sin(tt * 9 + i * 2), cel); az = mix(az, s * 0.65, cel); fx = mix(fx, -0.25, cel);
      ax = mix(ax, -0.28, lose); az = mix(az, s * 0.08, lose); fx = mix(fx, -0.2, lose);
      ax = mix(ax, 0.5 * Math.sin(tt * 7 + i * 2.4), stun); az = mix(az, s * 0.5, stun); fx = mix(fx, -0.4 + 0.3 * Math.sin(tt * 6.3 + i), stun);
      arms[i].rotation.set(ax, 0, az); fores[i].rotation.x = fx;
    }
    // ---- head, antenna, eyes
    const nod = 0.05 * spd - 0.2 * jt + 0.55 * lose - 0.18 * cel + 0.05 * Math.sin(tt * 1.7 + seed) - 0.1 * wind;
    head.rotation.set(nod - lean * 0.5, D.look * 0.7 + 0.1 * Math.sin(tt * 0.6 + seed) * (1 - spd) * (1 - lose), 0.22 * stun * Math.sin(tt * 7) + 0.1 * cel * Math.sin(tt * 5) + roll * -0.4);
    const bv = (bobY - (prevY - HOME_Y)) / dt; prevY = HOME_Y + bobY;
    aX.to(-lean * 0.9 - clamp(bv, -3, 3) * 0.1 - spd * 0.15, dt, 3.4, 0.16); aZ.to(-roll * 1.4 + 0.1 * stun * Math.sin(tt * 7), dt, 3.0, 0.16);
    bX.to(aX.x * 1.2, dt, 4.2, 0.12); bZ.to(aZ.x * 1.2, dt, 4.2, 0.12);
    ant1.rotation.set(aX.x, 0, aZ.x); ant2.rotation.set(bX.x - aX.x * 0.3, 0, bZ.x - aZ.x * 0.3);
    const bp = 1 + 0.16 * Math.sin(tt * 4.5) + 0.5 * wind + 0.4 * D.charge * wind + 0.3 * cat + 0.3 * cel;
    ant2.scale.setScalar(bp);
    blinkT -= dt; if (tt >= nextBlink) { blinkT = 0.15; rnd = (rnd * 9301 + 49297) % 233280; nextBlink = tt + 2.0 + (rnd / 233280) * 3.5; }
    if (tt < nextBlink - 9) nextBlink = tt + 1; // time reset guard
    const open = 1 - (blinkT > 0 ? Math.sin(3.1416 * (1 - blinkT / 0.15)) : 0);
    const happy = cel > 0.5, xx = stun > 0.5, sad = lose > 0.5;
    const ex = D.look * 0.05 + 0.012 * Math.sin(tt * 0.7 + seed) * (1 - spd);
    for (let i = 0; i < 2; i++) {
      const e = eyes[i], on = !happy && !xx;
      const sy = open * mix(1, 0.38, dash) * mix(1, 0.5, lose) * mix(1, 0.7, spd * 0.5) * (1 + 0.25 * cat) * mix(1, 0.6 + 0.2 * Math.sin(tt * 40), 0), sx = mix(1, 1.35, dash) * (1 + 0.15 * cat);
      e.scale.set(on ? sx : OFF, on ? Math.max(0.06, sy) : OFF, on ? 1 : OFF); e.position.set((i ? -0.072 : 0.072) + ex, 0.19 - 0.03 * lose + 0.012 * cel, 0.163);
      arcs[i].scale.setScalar(happy ? 1 : OFF); xs[i].scale.setScalar(xx ? 1 : OFF); xs[i].rotation.z = 0.2 * Math.sin(tt * 6);
    }
    const talk = wind > 0.2 || dash > 0.5;
    mouth.scale.set(!happy && !sad ? (talk ? 0.6 : 1) : OFF, !happy && !sad ? 1 + (xx ? 1.5 * Math.sin(tt * 30) : 0) : OFF, 1);
    smile.scale.setScalar(happy || sad ? 1 : OFF); smile.rotation.z = sad ? Math.PI : 0; smile.position.y = sad ? 0.085 : 0.118;
    // ---- hats / orbiting bits
    halo.position.y = 0.5 + 0.012 * Math.sin(tt * 2.6) + 0.02 * cel; halo.rotation.set(0.1 * Math.sin(tt * 1.7), tt * 0.9, 0.1 * Math.cos(tt * 1.3));
    for (let i = 0; i < 3; i++) { const a = tt * 4.5 + i * 2.094; stars[i].position.set(Math.cos(a) * 0.2, 0.43 + 0.02 * Math.sin(a * 2), Math.sin(a) * 0.2); stars[i].rotation.y = a * 2; stars[i].scale.setScalar(stun > 0.4 ? stun : OFF); }
    if (cls === 2) { const a = tt * 1.6; orb1.position.set(Math.cos(a) * 0.36, 0.3 + 0.08 * Math.sin(tt * 2.3), Math.sin(a) * 0.36); orb2.position.set(Math.cos(a + 3.14) * 0.36, 0.34 + 0.08 * Math.sin(tt * 2.3 + 2), Math.sin(a + 3.14) * 0.36); orb1.position.y -= bobY; orb2.position.y -= bobY; }
    // ---- key / jetpack flames
    if (!jet) {
      if (tt > nextTick) { keyT += 1.4; nextTick = tt + 1.1; }
      keyT += dt * (spd * 9 + cel * 14 + wind * 3); kA.to(keyT, dt, 6, 0.55); key.rotation.z = kA.x;
    } else {
      const f = jt + dash * 0.8 + c.hover * 0.12 + spd * 0.15, fl = 0.2 + f * 1.3 + 0.12 * Math.sin(tt * 38 + seed) + 0.08 * Math.sin(tt * 61);
      fl1.scale.set(1 + 0.2 * f, fl, 1 + 0.2 * f); if (cls === 4) fl2.scale.setScalar(OFF); else fl2.scale.set(1 + 0.2 * f, fl * (0.92 + 0.1 * Math.sin(tt * 47)), 1 + 0.2 * f);
    }
    if (!jet) { fl1.scale.setScalar(OFF); fl2.scale.setScalar(OFF); }
  }
  update(0.016, 0, IDLE);
  return { root, update, dispose() { rig.dispose(); } };
}
function white(k) { return new THREE.Color(k, k, k); }
