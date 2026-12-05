// The new hard-surface robot: ONE merged skinned mesh (one draw call) on a 36-bone rig, PBR atlas textures, team-paint layer separated from metal/rubber/glass/emissive.
// Chassis geometry lives here; class add-ons / head accessories are in robotparts3d.js; skin shaders in robotskins3d.js; animation in robotanim3d.js.
import * as THREE from 'three';
import { PartBag, makeBones, BONES, BONE_INDEX, NB } from './robotbag3d.js';
import { getAtlas } from './robottex3d.js';
import { addClassParts, addHat } from './robotparts3d.js';
import { makeSkinMaterial } from './robotskins3d.js';
import { skinById } from '../shared/skins.js';
import { RobotAnim } from './robotanim3d.js';

// ---------------------------------------------------------------- chassis
function addChassis(b) {
  const P = (g, o) => b.add(g, o), pi = Math.PI;
  const wf = (...stops) => (x, y, z, o) => { // stops: [[bone, y]...] descending y; blends between neighbouring bones smoothly
    for (let i = 0; i < stops.length - 1; i++) { const [ba, ya] = stops[i], [bb, yb] = stops[i + 1]; if (y >= yb || i === stops.length - 2) { const t = Math.min(1, Math.max(0, (ya - y) / (ya - yb))); o[0] = BONE_INDEX[ba]; o[1] = BONE_INDEX[bb]; o[2] = t * t * (3 - 2 * t); return; } }
  };
  // ---- pelvis & waist
  P(b.rbox(1.9, 0.85, 1.35, 0.28, 1), { bone: 'pelvis', pos: [0, 3.95, 0], style: 'paint', v: 2 });
  P(b.rbox(0.9, 0.5, 0.35, 0.12), { bone: 'pelvis', pos: [0, 3.78, 0.68], style: 'metal', v: 1 });
  P(b.rbox(0.5, 0.12, 0.38, 0.04), { bone: 'pelvis', pos: [0, 3.8, 0.7], style: 'emit', v: 0 });
  P(b.rbox(1.1, 0.55, 0.3, 0.12), { bone: 'pelvis', pos: [0, 4.0, -0.72], style: 'metal', v: 3 });
  P(b.rbox(0.8, 0.3, 0.1, 0.04), { bone: 'pelvis', pos: [0, 4.05, -0.9], style: 'vent', v: 1, detail: true });
  P(b.cyl(0.95, 0.95, 0.14, 20), { bone: 'pelvis', pos: [0, 4.38, 0], scl: [1.0, 1, 0.7], style: 'trim', v: 0 });
  P(b.cyl(0.6, 0.6, 0.95, 16), { blend: { a: 'pelvis', b: 'spine1', axis: 1, from: 4.2, to: 4.9 }, pos: [0, 4.65, 0], scl: [1.1, 1, 0.8], style: 'rubber', v: 0 });
  P(b.rbox(1.2, 0.55, 0.35, 0.14), { bone: 'spine1', pos: [0, 4.75, 0.58], style: 'metal', v: 0 });
  P(b.rbox(0.7, 0.1, 0.37, 0.03), { bone: 'spine1', pos: [0, 4.78, 0.6], style: 'emit', v: 0, detail: true });
  for (const sg of [1, -1]) {
    P(b.rbox(0.38, 0.82, 1.1, 0.14), { bone: 'pelvis', pos: [sg * 1.03, 3.98, 0], rot: [0, 0, sg * -0.1], style: 'paint', v: 5 });
    P(b.sph(0.5, 14), { bone: 'pelvis', pos: [sg * 0.8, 3.72, 0], style: 'metal', v: 2 });
    P(b.tor(0.5, 0.06, 18), { bone: 'pelvis', pos: [sg * 0.8, 3.72, 0], rot: [0, pi / 2, 0], style: 'trim', v: 0, detail: true });
    P(b.rbox(0.3, 0.7, 0.9, 0.1), { bone: 'spine1', pos: [sg * 0.82, 4.8, -0.05], style: 'paint', v: 4 });
    P(b.cap(0.07, 0.8, 8), { wfn: wf(['spine1', 5.0], ['pelvis', 4.2], ['thigh' + (sg > 0 ? 'L' : 'R'), 3.6]), pos: [sg * 0.62, 4.45, 0.52], style: 'cable', detail: true });
  }
  // ---- torso
  P(b.rbox(2.0, 0.75, 1.35, 0.3, 1), { bone: 'spine2', pos: [0, 5.4, 0], style: 'paint', v: 7 });
  P(b.rbox(1.4, 0.5, 0.3, 0.1), { bone: 'spine2', pos: [0, 5.45, 0.7], style: 'vent', v: 2 });
  P(b.rbox(1.35, 1.35, 1.62, 0.38, 1), { bone: 'chest', pos: [0, 6.15, 0], taper: [1.18, 1.0], style: 'paint', v: 9 });
  P(b.rbox(2.1, 1.15, 0.3, 0.12), { bone: 'chest', pos: [0, 6.2, -0.85], style: 'metal', v: 4 });
  P(b.rbox(1.2, 0.62, 0.1, 0.04), { bone: 'chest', pos: [0, 6.12, -1.03], style: 'vent', v: 4, detail: true });
  P(b.rbox(0.28, 1.0, 0.3, 0.08), { bone: 'chest', pos: [0, 6.2, 0.88], style: 'metal', v: 5 });
  P(b.cyl(0.3, 0.3, 0.12, 20), { bone: 'chest', pos: [0, 6.0, 0.99], rot: [pi / 2, 0, 0], style: 'emit', v: 3 });
  P(b.tor(0.34, 0.05, 20), { bone: 'chest', pos: [0, 6.0, 0.99], style: 'trim', v: 0, detail: true });
  P(b.cyl(0.9, 1.05, 0.3, 20), { bone: 'chest', pos: [0, 6.9, 0], scl: [1.0, 1, 0.85], style: 'metal', v: 6 });
  P(b.cyl(0.85, 0.85, 0.1, 20), { bone: 'chest', pos: [0, 7.07, 0], scl: [1.0, 1, 0.85], style: 'trim', v: 0, detail: true });
  for (const sg of [1, -1]) {
    const L = sg > 0 ? 'L' : 'R';
    P(b.rbox(1.12, 0.95, 0.34, 0.14, 1), { bone: 'chest', pos: [sg * 0.62, 6.28, 0.82], rot: [-0.12, sg * -0.22, 0], style: 'paint', v: 11 });
    P(b.rbox(0.2, 0.9, 0.9, 0.1), { bone: 'chest', pos: [sg * 1.28, 6.0, 0], style: 'vent', v: 6, detail: true });
    P(b.rbox(0.95, 0.3, 0.95, 0.12), { bone: 'clav' + L, pos: [sg * 0.95, 6.98, -0.05], rot: [0, 0, sg * -0.25], style: 'paint', v: 12 });
    // pauldron: layered armour that lags on its own bone
    const hs = new THREE.SphereGeometry(0.88, b.seg(16), b.seg(8), 0, pi * 2, 0, 1.25);
    P(hs, { bone: 'paul' + L, pos: [sg * 1.78, 6.7, 0], scl: [1.0, 0.8, 1.05], rot: [0, 0, sg * -0.3], style: 'paint', v: 13 });
    P(b.rbox(1.3, 0.22, 1.3, 0.1), { bone: 'paul' + L, pos: [sg * 1.82, 6.55, 0], rot: [0, 0, sg * -0.2], style: 'trim', v: 0 });
    P(b.rbox(1.15, 0.2, 1.2, 0.08), { bone: 'paul' + L, pos: [sg * 1.8, 6.34, 0], rot: [0, 0, sg * -0.15], style: 'metal', v: 5 });
    P(b.tor(0.84, 0.035, 24), { bone: 'paul' + L, pos: [sg * 1.8, 6.67, 0], scl: [1, 1, 1.05], rot: [pi / 2, 0, sg * -0.3], style: 'emit', v: 0, detail: true });
    for (const a of [0.8, 2.4, 4.0, 5.5]) P(b.cyl(0.05, 0.05, 0.08, 6), { bone: 'paul' + L, pos: [sg * 1.8 + Math.cos(a) * 0.62, 6.62, Math.sin(a) * 0.62], style: 'metal', v: 0, detail: true });
    // ---- arm
    P(b.sph(0.46, 14), { bone: 'uarm' + L, pos: [sg * 1.7, 6.42, 0], style: 'metal', v: 3 });
    P(b.cyl(0.36, 0.3, 1.15, 14), { bone: 'uarm' + L, pos: [sg * 1.7, 5.8, 0], style: 'metal', v: 4 });
    P(b.rbox(0.56, 0.95, 0.7, 0.2, 1), { bone: 'uarm' + L, pos: [sg * 1.9, 5.88, 0], style: 'paint', v: 14 });
    P(b.cyl(0.31, 0.29, 0.5, 14), { bone: 'uarm' + L, pos: [sg * 1.74, 5.32, 0], style: 'rubber', v: 1, detail: true });
    P(b.cyl(0.42, 0.42, 0.1, 16), { bone: 'uarm' + L, pos: [sg * 1.7, 6.12, 0], style: 'trim', v: 0, detail: true });
    P(b.sph(0.4, 14), { bone: 'farm' + L, pos: [sg * 1.78, 5.0, 0.05], style: 'metal', v: 6 });
    P(b.rbox(0.72, 1.25, 0.72, 0.26, 1), { bone: 'farm' + L, pos: [sg * 1.82, 4.3, 0.08], taper: [1.22, 1.2], style: 'paint', v: 15 });
    P(b.cyl(0.11, 0.11, 0.65, 10), { bone: 'farm' + L, pos: [sg * 2.2, 4.55, 0.3], style: 'metal', v: 5, detail: true });
    P(b.cyl(0.05, 0.05, 0.6, 8), { bone: 'farm' + L, pos: [sg * 2.2, 4.0, 0.3], style: 'trim', v: 0, detail: true });
    P(b.cyl(0.37, 0.37, 0.18, 16), { bone: 'farm' + L, pos: [sg * 1.8, 3.72, 0.1], style: 'trim', v: 0 });
    P(b.tor(0.38, 0.03, 18), { bone: 'farm' + L, pos: [sg * 1.8, 3.62, 0.1], rot: [pi / 2, 0, 0], style: 'emit', v: 0, detail: true });
    // upper-arm cable run: chest side -> over the shoulder -> down the forearm
    const cv = new THREE.CatmullRomCurve3([[sg * 1.22, 6.0, -0.5], [sg * 1.5, 6.15, -0.62], [sg * 1.55, 5.5, -0.5], [sg * 1.6, 5.05, -0.3], [sg * 1.62, 4.6, -0.2]].map((a) => new THREE.Vector3(...a)));
    P(new THREE.TubeGeometry(cv, b.lod ? 6 : 14, 0.07, b.lod ? 4 : 6), { wfn: wf(['chest', 6.2], ['uarm' + L, 5.6], ['farm' + L, 4.8]), style: 'cable', detail: true });
    // ---- hand: palm + two fingers + thumb, each on its own bone
    P(b.rbox(0.62, 0.5, 0.45, 0.12), { bone: 'hand' + L, pos: [sg * 1.8, 3.4, 0.15], style: 'metal', v: 7 });
    P(b.rbox(0.56, 0.2, 0.5, 0.08), { bone: 'hand' + L, pos: [sg * 1.8, 3.55, 0.14], style: 'paint', v: 16 });
    P(b.rbox(0.2, 0.5, 0.2, 0.07), { bone: 'finA' + L, pos: [sg * 1.9, 3.02, 0.32], style: 'metal', v: 8 });
    P(b.rbox(0.2, 0.5, 0.2, 0.07), { bone: 'finB' + L, pos: [sg * 1.9, 3.02, -0.02], style: 'metal', v: 9 });
    P(b.rbox(0.18, 0.4, 0.18, 0.06), { bone: 'thumb' + L, pos: [sg * 1.52, 3.22, 0.18], rot: [0, 0, sg * 0.4], style: 'metal', v: 10 });
    // ---- leg
    P(b.rbox(0.7, 1.5, 0.78, 0.28, 1), { bone: 'thigh' + L, pos: [sg * 0.8, 3.0, 0], taper: [1.2, 1.15], style: 'paint', v: 17 });
    P(b.rbox(0.55, 0.9, 0.2, 0.1), { bone: 'thigh' + L, pos: [sg * 0.8, 3.1, 0.55], style: 'trim', v: 0, detail: true });
    P(b.rbox(0.06, 0.9, 0.12, 0.03), { bone: 'thigh' + L, pos: [sg * 1.27, 3.0, 0.1], style: 'emit', v: 0 });
    P(b.cyl(0.1, 0.1, 1.1, 10), { bone: 'thigh' + L, pos: [sg * 0.8, 3.0, -0.55], style: 'metal', v: 11, detail: true });
    P(b.sph(0.46, 14), { bone: 'shin' + L, pos: [sg * 0.8, 2.1, 0], style: 'metal', v: 3 });
    P(b.rbox(0.6, 0.5, 0.4, 0.15), { bone: 'shin' + L, pos: [sg * 0.8, 2.2, 0.5], style: 'paint', v: 18 });
    P(b.cyl(0.08, 0.08, 1.15, 8), { bone: 'shin' + L, pos: [sg * 0.8, 1.55, -0.52], rot: [0.12, 0, 0], style: 'trim', v: 0, detail: true });
    P(b.rbox(0.62, 1.3, 0.75, 0.26, 1), { bone: 'shin' + L, pos: [sg * 0.8, 1.35, 0.08], taper: [0.82, 0.8], style: 'paint', v: 19 });
    P(b.rbox(0.08, 0.8, 0.14, 0.03), { bone: 'shin' + L, pos: [sg * 1.2, 1.4, 0.15], style: 'emit', v: 0, detail: true });
    P(b.sph(0.34, 12), { bone: 'foot' + L, pos: [sg * 0.8, 0.78, 0], style: 'metal', v: 12 });
    P(b.rbox(0.82, 0.42, 1.1, 0.18), { bone: 'foot' + L, pos: [sg * 0.8, 0.45, 0.1], style: 'paint', v: 20 });
    P(b.rbox(0.74, 0.3, 0.42, 0.1), { bone: 'foot' + L, pos: [sg * 0.8, 0.22, -0.4], style: 'rubber', v: 2, detail: true });
    P(b.cyl(0.28, 0.28, 0.06, 14), { bone: 'foot' + L, pos: [sg * 0.8, 0.03, 0.12], style: 'emit', v: 3, detail: true });
    P(b.rbox(0.82, 0.3, 0.5, 0.13), { bone: 'toe' + L, pos: [sg * 0.8, 0.22, 0.88], style: 'rubber', v: 3 });
    P(b.rbox(0.7, 0.1, 0.35, 0.04), { bone: 'toe' + L, pos: [sg * 0.8, 0.4, 0.9], style: 'trim', v: 0, detail: true });
    // ---- head details that come in pairs
    P(b.rbox(0.2, 0.5, 0.7, 0.1), { bone: 'head', pos: [sg * 0.78, 7.72, 0.12], style: 'vent', v: 8, detail: true });
    P(b.cyl(0.34, 0.34, 0.3, 16), { bone: 'head', pos: [sg * 0.9, 7.95, -0.05], rot: [0, 0, pi / 2], style: 'metal', v: 13 });
    P(b.tor(0.23, 0.04, 16), { bone: 'head', pos: [sg * 1.06, 7.95, -0.05], rot: [0, pi / 2, 0], style: 'emit', v: 0, detail: true });
    P(b.rbox(0.38, 0.1, 0.06, 0.03), { bone: 'head', pos: [sg * 0.3, 7.92, 0.84], style: 'emit', v: 0 });
  }
  // ---- head
  P(b.cyl(0.4, 0.36, 0.7, 14), { blend: { a: 'chest', b: 'head', axis: 1, from: 6.75, to: 7.5 }, pos: [0, 7.1, 0], style: 'rubber', v: 2 });
  P(b.rbox(1.5, 1.15, 1.5, 0.42, 1), { bone: 'head', pos: [0, 7.95, 0], style: 'paint', v: 21 });
  P(b.rbox(1.58, 0.55, 1.62, 0.25, 1), { bone: 'head', pos: [0, 8.3, -0.02], style: 'paint', v: 22 });
  P(b.rbox(0.14, 0.35, 1.3, 0.06), { bone: 'head', pos: [0, 8.62, -0.15], style: 'trim', v: 0 });
  P(b.rbox(1.45, 0.18, 0.3, 0.08), { bone: 'head', pos: [0, 8.08, 0.7], style: 'metal', v: 14 });
  P(b.rbox(1.25, 0.42, 0.3, 0.15), { bone: 'head', pos: [0, 7.9, 0.68], style: 'glass', v: 0 });
  P(b.rbox(1.35, 0.55, 0.25, 0.15), { bone: 'head', pos: [0, 7.9, 0.6], style: 'metal', v: 15 });
  P(b.rbox(0.8, 0.34, 0.4, 0.12), { bone: 'head', pos: [0, 7.46, 0.6], style: 'metal', v: 16 });
  P(b.rbox(0.5, 0.16, 0.1, 0.04), { bone: 'head', pos: [0, 7.46, 0.82], style: 'vent', v: 10, detail: true });
  P(b.cyl(0.1, 0.14, 0.25, 10), { bone: 'head', pos: [-0.5, 8.52, -0.25], style: 'metal', v: 17 });
  P(b.cyl(0.045, 0.06, 0.62, 8), { bone: 'antA', pos: [-0.52, 8.72, -0.28], style: 'metal', v: 18 });
  P(b.cyl(0.03, 0.045, 0.55, 8), { bone: 'antB', pos: [-0.56, 9.24, -0.31], style: 'metal', v: 19 });
  P(b.sph(0.085, 10), { bone: 'antB', pos: [-0.58, 9.54, -0.32], style: 'emit', v: 3 });
  // ---- backpack mount + cable tail
  P(b.rbox(1.7, 1.5, 0.35, 0.15), { bone: 'pack', pos: [0, 6.15, -0.98], style: 'metal', v: 9 });
  P(b.rbox(1.2, 0.3, 0.1, 0.04), { bone: 'pack', pos: [0, 6.5, -1.18], style: 'vent', v: 5, detail: true });
  P(b.rbox(1.6, 0.14, 0.4, 0.05), { bone: 'pack', pos: [0, 5.55, -0.98], style: 'trim', v: 0, detail: true });
  const tail = new THREE.CatmullRomCurve3([[0.25, 5.6, -1.15], [0.25, 4.6, -0.85], [0.2, 4.0, -0.82], [0.1, 3.4, -0.95], [0.05, 2.8, -1.0]].map((a) => new THREE.Vector3(...a)));
  P(new THREE.TubeGeometry(tail, b.lod ? 6 : 16, 0.075, b.lod ? 4 : 6), { wfn: wf(['pack', 5.6], ['pelvis', 4.4], ['cab1', 3.8], ['cab2', 2.8]), style: 'cable', detail: true });
}

// ---------------------------------------------------------------- geometry cache (per class + head accessory + lod)
const geoCache = new Map();
export function getRobotGeometry(cls, hat, lod) {
  const key = cls + '|' + hat + '|' + lod;
  let g = geoCache.get(key); if (g) return g;
  const b = new PartBag(lod);
  addChassis(b); addClassParts(b, cls); addHat(b, hat);
  g = b.build(); g.userData.key = key; geoCache.set(key, g);
  return g;
}

// ---------------------------------------------------------------- the robot
// createRobot({ cls, skin, team, quality }) -> rig. See the API notes at the bottom of robotanim3d.js.
export function createRobot({ cls = 0, skin = 0, team = 0xff3df0, quality = 1 } = {}) {
  const atlas = getAtlas();
  const bones = makeBones(), root = new THREE.Group(); root.name = 'robot';
  const rig = { root, bones, cls, skin, team, quality, mesh: null, anim: null, look: null, flames: [], tris: 0, atlas };
  const sk = skinById(skin);
  rig.hat = sk.hat || 'none';
  root.add(bones[0]);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const build = () => {
    const lod = rig.quality === 0 ? 1 : 0, geo = getRobotGeometry(rig.cls, rig.hat, lod);
    const look = makeSkinMaterial(atlas, rig.skin, rig.team, rig.quality);
    if (!rig.mesh) { rig.mesh = new THREE.SkinnedMesh(geo, look.material); rig.mesh.name = 'robotMesh'; rig.mesh.frustumCulled = false; rig.mesh.castShadow = true; rig.mesh.receiveShadow = true; root.add(rig.mesh); rig.mesh.bind(skeleton, new THREE.Matrix4()); }
    else { rig.mesh.geometry = geo; rig.mesh.material.dispose?.(); rig.mesh.material = look.material; }
    rig.look = look; rig.tris = geo.userData.tris;
  };
  build();
  rig.head = bones[BONE_INDEX.head]; rig.hands = { l: bones[BONE_INDEX.handL], r: bones[BONE_INDEX.handR] };
  rig.anim = new RobotAnim(rig);
  rig.setQuality = (q) => { if (q === rig.quality) return; rig.quality = q; build(); };
  rig.setLook = ({ cls: c, skin: s, team: t } = {}) => { if (c !== undefined) rig.cls = c; if (s !== undefined) { rig.skin = s; rig.hat = skinById(s).hat || 'none'; } if (t !== undefined) rig.team = t; build(); };
  rig.update = (dt, t, input) => { rig.anim.update(dt, t, input); rig.look.update(t); };
  rig.play = (name, opts) => rig.anim.play(name, opts);
  rig.dispose = () => { rig.mesh.material.dispose?.(); skeleton.dispose?.(); };
  return rig;
}
export { NB, BONES, BONE_INDEX };
