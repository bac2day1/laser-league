// Option 10 - Tripo Mascot: faithful procedural re-creation of the user's reference (cute low-poly robot mascot): faceted chamfered paint shapes, dark graphite joint
// balls, a big dark visor with two glowing round eyes that blink / look / squint / smile, slender limbs, angular boots, blade-finger hands.
// Also exports tripoDef(detail) which opt11 reuses with extra detail (panel lines, few rivets, chest badge, stripes).
import * as THREE from 'three';
import { G, flat, chamfer, createOptionRobot, ConvexGeometry } from './common.js';

export const meta = {
  id: 'opt10', name: 'Tripo Mascot',
  pitch: 'The cute faceted mascot from your reference: one bold paint colour, dark joints, a big dark visor with two glowing eyes that blink, look around and smile.',
  refs: 'Your Tripo reference image, low-poly vinyl toys, Astro Bot / Overcooked mascots',
  tris: 4800, drawCalls: 1,
  strengths: ['Clean faceted shapes: instantly readable at 40 px', 'Big expressive eyes give personality (blink, squint, happy, dizzy)', 'Very cheap to draw: few triangles, one draw call', 'Team colour is the whole body, joints stay dark so it never looks busy'],
  risks: ['Simple surfaces: premium skins rely on shader patterns', 'Cute rather than aggressive - tone must fit the arena fiction', 'Slender limbs can look thin next to bulky class gear'],
};

const pi = Math.PI;
const B0 = (n, p, x, y, z) => [n, p, x, y, z];
const BONES = [B0('root', null, 0, 0, 0), B0('pelvis', 'root', 0, 0.47, 0), B0('spine', 'pelvis', 0, 0.535, 0), B0('chest', 'spine', 0, 0.62, 0), B0('neck', 'chest', 0, 0.755, 0), B0('head', 'neck', 0, 0.79, 0),
  B0('eyeL', 'head', 0.047, 0.896, 0.112), B0('eyeR', 'head', -0.047, 0.896, 0.112), B0('arcL', 'head', 0.047, 0.896, 0.112), B0('arcR', 'head', -0.047, 0.896, 0.112), B0('earL', 'head', 0.126, 0.89, 0), B0('earR', 'head', -0.126, 0.89, 0),
  B0('shoL', 'chest', 0.117, 0.704, 0), B0('shoR', 'chest', -0.117, 0.704, 0), B0('elbL', 'shoL', 0.117, 0.592, 0), B0('elbR', 'shoR', -0.117, 0.592, 0), B0('handL', 'elbL', 0.117, 0.438, 0.004), B0('handR', 'elbR', -0.117, 0.438, 0.004),
  B0('hipL', 'pelvis', 0.058, 0.47, 0), B0('hipR', 'pelvis', -0.058, 0.47, 0), B0('kneeL', 'hipL', 0.058, 0.302, 0), B0('kneeR', 'hipR', -0.058, 0.302, 0), B0('footL', 'kneeL', 0.058, 0.08, 0.005), B0('footR', 'kneeR', -0.058, 0.08, 0.005)];

const FLAT = (g) => flat(g);
const CY = (rt, rb, h, s = 8) => flat(new THREE.CylinderGeometry(rt, rb, h, s, 1));
const IC = (r, d = 1) => flat(new THREE.IcosahedronGeometry(r, d));
const TOR = (R, r, rs = 5, ts = 10) => flat(new THREE.TorusGeometry(R, r, rs, ts));

function buildParts(detail) {
  return (b, ctx) => {
    const lod = ctx.lod, P = (g, o) => b.add(g, o), PT = (g, o) => b.add(g, { rough: 0.3, ...o }), DK = (g, o) => b.add(g, { mat: 'dark', rough: 0.45, metal: 0.35, ...o });
    const rs = lod ? 6 : 10;
    // ---- head: chamfered cube, dark glass visor, two big round eyes, headphone pods
    PT(chamfer(0.21, 0.2, 0.2, 0.036, 1, 1), { bone: 'head', pos: [0, 0.892, 0], mat: 'paint' });
    P(chamfer(0.168, 0.098, 0.02, 0.014, 1, 1), { bone: 'head', pos: [0, 0.896, 0.1], mat: 'glass', rough: 0.07, metal: 0.2 });
    for (const sg of [-1, 1]) {
      const S = sg > 0 ? 'L' : 'R', ex = sg * 0.047;
      P(CY(0.026, 0.026, 0.008, lod ? 10 : 18).rotateX(pi / 2), { bone: 'eye' + S, pos: [ex, 0.896, 0.114], mat: 'emit' });
      P(CY(0.008, 0.008, 0.004, 8).rotateX(pi / 2), { bone: 'eye' + S, pos: [ex - sg * 0.009, 0.907, 0.1195], mat: 'white', emit: 0.8 });
      P(flat(new THREE.TorusGeometry(0.02, 0.0055, 5, 10, pi)), { bone: 'arc' + S, pos: [ex, 0.89, 0.114], mat: 'emit' });
      PT(chamfer(0.03, 0.1, 0.085, 0.012, 1, 1), { bone: 'ear' + S, pos: [sg * 0.126, 0.89, 0], mat: 'paint', k: 0.5 });
      DK(CY(0.03, 0.03, 0.01, 10).rotateZ(pi / 2), { bone: 'ear' + S, pos: [sg * 0.143, 0.89, 0] });
      if (detail) { P(CY(0.009, 0.009, 0.004, 8).rotateZ(pi / 2), { bone: 'ear' + S, pos: [sg * 0.149, 0.89, 0], mat: 'emit' }); }
    }
    if (detail) {
      DK(chamfer(0.182, 0.108, 0.012, 0.004), { bone: 'head', pos: [0, 0.896, 0.096] });
      for (let i = -1; i <= 1; i++) DK(chamfer(0.05, 0.003, 0.012, 0.001), { bone: 'head', pos: [i * 0.035, 0.989, -0.02], rot: [0, 0, 0] });
      DK(chamfer(0.213, 0.004, 0.202, 0.001), { bone: 'head', pos: [0, 0.862, 0] });
    }
    // ---- neck (ribbed dark rings) and waist rings
    for (let i = 0; i < 4; i++) DK(CY(i % 2 ? 0.034 : 0.039, i % 2 ? 0.034 : 0.039, 0.011, rs + 2), { bone: 'neck', pos: [0, 0.751 + i * 0.012, 0] });
    for (let i = 0; i < 3; i++) DK(CY(i === 1 ? 0.043 : 0.05, i === 1 ? 0.043 : 0.05, 0.014, rs + 4), { bone: 'spine', pos: [0, 0.53 + i * 0.016, 0] });
    // ---- torso (boxy chamfer, slightly wider on top) + hip piece
    PT(chamfer(0.175, 0.182, 0.125, 0.03, 1.05, 1), { bone: 'chest', pos: [0, 0.656, 0], mat: 'paint' });
    PT(chamfer(0.1, 0.075, 0.1, 0.02, 1.4, 1.0), { bone: 'pelvis', pos: [0, 0.482, 0], mat: 'paint' });
    if (detail) {
      DK(chamfer(0.18, 0.006, 0.13, 0.002), { bone: 'chest', pos: [0, 0.63, 0] });
      DK(chamfer(0.004, 0.12, 0.004, 0.001), { bone: 'chest', pos: [0, 0.69, 0.0635] });
      for (const [x, y] of [[-0.07, 0.725], [0.07, 0.725], [-0.07, 0.59], [0.07, 0.59]]) P(CY(0.0045, 0.0045, 0.005, 6).rotateX(pi / 2), { bone: 'chest', pos: [x, y, 0.0645], mat: 'trim' });
      const hex = new THREE.Shape(); for (let i = 0; i < 6; i++) { const a = (i / 6) * pi * 2 + pi / 6; (i ? hex.lineTo : hex.moveTo).call(hex, Math.cos(a) * 0.03, Math.sin(a) * 0.03); } hex.closePath();
      P(new THREE.ExtrudeGeometry(hex, { depth: 0.004, bevelEnabled: false }).translate(0, 0, -0.002), { bone: 'chest', pos: [0, 0.69, 0.065], mat: 'dark' });
      P(CY(0.016, 0.016, 0.006, 6).rotateX(pi / 2), { bone: 'chest', pos: [0, 0.69, 0.0665], mat: 'emit' });
      for (let i = 0; i < 3; i++) DK(chamfer(0.09, 0.005, 0.004, 0.001), { bone: 'chest', pos: [0, 0.69 + 0.015 * (i - 1) - 0.0, -0.0635] });
      P(chamfer(0.02, 0.012, 0.01, 0.003), { bone: 'pelvis', pos: [0, 0.49, 0.052], mat: 'emit' });
    }
    // ---- legs and arms (mirrored)
    for (const sg of [-1, 1]) {
      const S = sg > 0 ? 'L' : 'R', lx = sg * 0.058, ax = sg * 0.117;
      DK(IC(0.03, lod ? 0 : 1), { bone: 'pelvis', pos: [sg * 0.074, 0.47, 0] });
      PT(chamfer(0.058, 0.12, 0.062, 0.014, 1.05, 1.0), { bone: 'hip' + S, pos: [lx, 0.385, 0], mat: 'paint' });
      DK(CY(0.03, 0.03, 0.054, rs).rotateZ(pi / 2), { bone: 'knee' + S, pos: [lx, 0.302, 0] });
      PT(chamfer(0.062, 0.195, 0.068, 0.016, 1.12, 1.05), { bone: 'knee' + S, pos: [lx, 0.185, 0.004], mat: 'paint' });
      DK(CY(0.021, 0.021, 0.05, 8).rotateZ(pi / 2), { bone: 'foot' + S, pos: [lx, 0.082, 0.0] });
      PT(chamfer(0.07, 0.046, 0.12, 0.014, 1, 0.8), { bone: 'foot' + S, pos: [lx, 0.034, 0.022], mat: 'paint' });
      PT(chamfer(0.06, 0.028, 0.05, 0.01, 1, 0.9), { bone: 'foot' + S, pos: [lx, 0.016, 0.085], mat: 'paint', k: 0.85 });
      DK(chamfer(0.072, 0.008, 0.15, 0.003), { bone: 'foot' + S, pos: [lx, 0.004, 0.03] });
      // arm
      DK(IC(0.026, lod ? 0 : 1), { bone: 'sho' + S, pos: [ax, 0.704, 0] });
      PT(chamfer(0.062, 0.088, 0.07, 0.015, 1.0, 1.0), { bone: 'sho' + S, pos: [ax, 0.652, 0], mat: 'paint' });
      DK(CY(0.022, 0.022, 0.056, rs).rotateZ(pi / 2), { bone: 'elb' + S, pos: [ax, 0.594, 0] });
      PT(chamfer(0.058, 0.118, 0.058, 0.013, 1.2, 1.2), { bone: 'elb' + S, pos: [ax, 0.518, 0], mat: 'paint' });
      DK(CY(0.017, 0.017, 0.04, 8), { bone: 'hand' + S, pos: [ax, 0.446, 0] });
      PT(chamfer(0.05, 0.04, 0.034, 0.008), { bone: 'hand' + S, pos: [ax, 0.412, 0], mat: 'paint' });
      for (const [z, rx] of [[-0.018, -0.12], [0, 0], [0.018, 0.12]]) PT(chamfer(0.015, 0.075, 0.012, 0.004, 0.6, 0.7), { bone: 'hand' + S, pos: [ax, 0.34, z * 1.0], rot: [rx, 0, 0], mat: 'paint', k: 0.9 });
      PT(chamfer(0.009, 0.05, 0.012, 0.003, 0.5, 0.6), { bone: 'hand' + S, pos: [ax - sg * 0.03, 0.375, 0.012], rot: [0.2, 0, sg * 0.5], mat: 'paint', k: 0.9 });
      if (detail) {
        for (const [bn, y, w, d] of [['hip', 0.405, 0.064, 0.068], ['knee', 0.14, 0.074, 0.078], ['elb', 0.505, 0.064, 0.064], ['sho', 0.668, 0.068, 0.076]]) P(chamfer(w, 0.01, d, 0.003), { bone: bn + S, pos: [bn === 'sho' || bn === 'elb' ? ax : lx, y, 0], mat: 'trim' });
        P(chamfer(0.046, 0.042, 0.02, 0.008), { bone: 'knee' + S, pos: [lx, 0.318, 0.04], mat: 'paint' }); P(CY(0.006, 0.006, 0.004, 6).rotateX(pi / 2), { bone: 'knee' + S, pos: [lx, 0.318, 0.05], mat: 'emit' });
        P(chamfer(0.06, 0.004, 0.12, 0.001), { bone: 'foot' + S, pos: [lx, 0.012, 0.03], mat: 'emit' });
        for (const z of [-0.018, 0.018]) P(CY(0.004, 0.004, 0.004, 6).rotateZ(pi / 2), { bone: 'sho' + S, pos: [ax + sg * 0.03, 0.704, z], mat: 'trim' });
        DK(CY(0.008, 0.008, 0.08, 6), { bone: 'elb' + S, pos: [ax + sg * 0.036, 0.52, 0.02] });
      }
    }
    return { unit: 1, head: { bone: 'head', cx: 0, cy: 0.892, cz: 0, rx: 0.105, ry: 0.1, rz: 0.1 }, back: { bone: 'chest', y: 0.665, z: -0.0625, w: 0.15 }, sho: { L: 'shoL', R: 'shoR', x: 0.117, y: 0.704, r: 0.03 }, arm: { L: 'elbL', R: 'elbR', x: 0.117, y: 0.592, len: 0.14, r: 0.03 }, chest: { bone: 'chest', y: 0.66, z: 0.0625, w: 0.15 } };
  };
}

// ---- class bolt-ons (faceted, tasteful, silhouette stays clean) ----
const P3 = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)); // blade: length -> +z, width -> x, thickness -> y
function wedge(pts, depth) { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2); }
function gear(b, cls, A, ctx) {
  const P = (g, o) => b.add(g, o), PT = (g, o) => b.add(g, { rough: 0.3, ...o }), DK = (g, o) => b.add(g, { mat: 'dark', rough: 0.45, metal: 0.35, ...o });
  let nozz = null;
  if (cls === 2 || cls === 4 || cls === 5) { // jetpack
    DK(chamfer(0.12, 0.12, 0.04, 0.012), { bone: 'chest', pos: [0, 0.665, -0.085] });
    for (const sg of [-1, 1]) { PT(CY(0.032, 0.032, 0.13, 8), { bone: 'chest', pos: [sg * 0.04, 0.665, -0.12], mat: 'paint' }); P(TOR(0.033, 0.004, 4, 8).rotateX(pi / 2), { bone: 'chest', pos: [sg * 0.04, 0.715, -0.12], mat: 'emit' }); DK(CY(0.02, 0.03, 0.03, 8), { bone: 'chest', pos: [sg * 0.04, 0.585, -0.12] }); }
    nozz = [[-0.04, 0.565, -0.12], [0.04, 0.565, -0.12]];
  }
  switch (cls) {
    case 0: for (const sg of [-1, 1]) { const f = [[0, 0], [0.005, 0.07], [0.14, 0.12], [0.09, 0.02]]; PT(wedge(f, 0.008).rotateY(pi / 2), { bone: 'chest', pos: [sg * 0.045, 0.66, -0.07], rot: [0, 0, sg * 0.5], mat: 'paint' }); P(wedge(f.map(([x, y]) => [x * 0.95, y * 0.3]), 0.011).rotateY(pi / 2), { bone: 'chest', pos: [sg * 0.045, 0.668, -0.07], rot: [0, 0, sg * 0.5], mat: 'emit' }); PT(wedge([[0, 0], [0.008, 0.05], [0.07, 0.09], [0.05, 0.01]], 0.008).rotateX(-pi / 2), { bone: 'head', pos: [sg * 0.114, 0.93, 0.0], rot: [0, sg * 0.3, sg * 0.25], mat: 'paint' }); } break;
    case 1: for (const sg of [-1, 1]) { const S = sg > 0 ? 'L' : 'R'; PT(chamfer(0.1, 0.075, 0.095, 0.02), { bone: 'sho' + S, pos: [sg * 0.125, 0.726, 0], mat: 'paint' }); P(chamfer(0.105, 0.012, 0.1, 0.004), { bone: 'sho' + S, pos: [sg * 0.125, 0.69, 0], mat: 'trim' }); PT(chamfer(0.07, 0.05, 0.04, 0.012), { bone: 'knee' + S, pos: [sg * 0.058, 0.318, 0.04], mat: 'paint' }); }
      PT(chamfer(0.19, 0.09, 0.03, 0.01), { bone: 'chest', pos: [0, 0.665, 0.075], mat: 'paint' }); P(chamfer(0.1, 0.012, 0.032, 0.003), { bone: 'chest', pos: [0, 0.665, 0.077], mat: 'emit' }); break;
    case 2: for (const sg of [-1, 1]) for (let i = 0; i < 2; i++) { const a = sg * (0.15 + i * 0.35); PT(chamfer(0.075 - i * 0.012, 0.2, 0.008, 0.003, 0.6, 1), { bone: 'chest', pos: [sg * (0.05 + i * 0.06), 0.57, -0.092 - i * 0.012], rot: [0.05, a, sg * 0.12 * (1 + i)], mat: 'soft', k: 0.8 }); P(chamfer(0.07 - i * 0.012, 0.006, 0.01, 0.002), { bone: 'chest', pos: [sg * (0.05 + i * 0.06 + 0.012 * (i + 1)), 0.468, -0.094 - i * 0.012], rot: [0.05, a, sg * 0.12 * (1 + i)], mat: 'emit' }); }
      PT(chamfer(0.075, 0.2, 0.008, 0.003, 0.6, 1), { bone: 'chest', pos: [0, 0.565, -0.098], mat: 'soft', k: 0.8 }); break;
    case 3: for (const sg of [-1, 1]) { const S = sg > 0 ? 'L' : 'R', ax = sg * 0.117; DK(chamfer(0.07, 0.1, 0.07, 0.016), { bone: 'elb' + S, pos: [ax, 0.51, 0] }); for (const y of [0.545, 0.51, 0.475]) P(TOR(0.042, 0.006, 4, 8).rotateX(pi / 2), { bone: 'elb' + S, pos: [ax, y, 0], mat: 'emit' }); for (const z of [-0.012, 0.012]) { DK(CY(0.003, 0.009, 0.05, 5).rotateX(pi / 2), { bone: 'hand' + S, pos: [ax, 0.38, 0.05 + z * 0] }); P(IC(0.007, 0), { bone: 'hand' + S, pos: [ax, 0.38, 0.078], mat: 'emit' }); break; } } break;
    case 4: DK(CY(0.028, 0.028, 0.07, 8).rotateX(pi / 2), { bone: 'head', pos: [-0.047, 0.896, 0.152] }); P(CY(0.021, 0.021, 0.006, 12).rotateX(pi / 2), { bone: 'head', pos: [-0.047, 0.896, 0.19], mat: 'emit' }); DK(chamfer(0.01, 0.01, 0.05, 0.003), { bone: 'head', pos: [-0.047, 0.934, 0.1] });
      DK(CY(0.003, 0.006, 0.2, 6), { bone: 'chest', pos: [0.05, 0.78, -0.09], rot: [-0.2, 0, -0.1] }); P(IC(0.011, 0), { bone: 'chest', pos: [0.065, 0.882, -0.11], mat: 'emit' }); break;
    case 5: { const pts = []; const base = chamfer(0.236, 0.222, 0.236, 0.04, 1, 1).attributes.position; for (let i = 0; i < base.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(base, i); v.y += 0.894; v.z = Math.min(v.z - 0.03, 0.02); pts.push(v); } pts.push(new THREE.Vector3(0, 1.02, -0.13), new THREE.Vector3(0, 0.82, -0.17));
      PT(new ConvexGeometry(pts), { bone: 'head', mat: 'soft', k: 0.5 }); PT(chamfer(0.2, 0.05, 0.14, 0.02), { bone: 'chest', pos: [0, 0.745, -0.012], mat: 'soft', k: 0.5 }); break; }
    case 6: { const S = 'R', ax = -0.117; DK(chamfer(0.066, 0.07, 0.066, 0.014), { bone: 'elb' + S, pos: [ax, 0.5, 0] });
      PT(wedge([[0, -0.016], [0, 0.016], [0.14, 0.018], [0.24, 0], [0.14, -0.016]], 0.008).applyMatrix4(P3), { bone: 'hand' + S, pos: [ax, 0.43, 0.03], mat: 'white', rough: 0.15, metal: 0.9 }); P(wedge([[0.02, 0.006], [0.14, 0.014], [0.24, 0], [0.14, 0.004], [0.02, -0.002]], 0.01).applyMatrix4(P3), { bone: 'hand' + S, pos: [ax, 0.43, 0.03], mat: 'emit' }); DK(chamfer(0.066, 0.06, 0.066, 0.014), { bone: 'elbL', pos: [0.117, 0.5, 0] }); break; }
  }
  return nozz;
}
function hat(b, kind, H) {
  const g = (geo, o) => b.add(geo, { bone: 'head', ...o }), top = 0.992;
  switch (kind) {
    case 'crown': g(CY(0.082, 0.078, 0.03, 10), { pos: [0, top + 0.005, -0.005], mat: 'trim' }); for (let i = 0; i < 5; i++) { const a = (i / 5) * pi * 2; g(CY(0, 0.014, 0.045, 4), { pos: [Math.sin(a) * 0.072, top + 0.036, -0.005 + Math.cos(a) * 0.072], mat: 'trim' }); g(IC(0.007, 0), { pos: [Math.sin(a) * 0.072, top + 0.064, -0.005 + Math.cos(a) * 0.072], mat: 'emit' }); } break;
    case 'antenna': g(CY(0.016, 0.024, 0.02, 8), { pos: [0.03, top + 0.008, -0.02], mat: 'trim' }); g(CY(0.004, 0.007, 0.12, 6), { pos: [0.03, top + 0.07, -0.02], mat: 'trim' }); g(IC(0.016, 1), { pos: [0.03, top + 0.14, -0.02], mat: 'emit' }); break;
    case 'halo': g(TOR(0.08, 0.005, 5, 18).rotateX(pi / 2 + 0.05), { pos: [0, top + 0.08, 0], mat: 'emit' }); break;
    case 'horns': for (const sg of [-1, 1]) for (let i = 0; i < 3; i++) g(CY(0.016 - i * 0.004, 0.02 - i * 0.004, 0.03, 6), { pos: [sg * (0.05 + i * 0.022 + i * i * 0.004), top - 0.004 + i * 0.026, 0], rot: [0, 0, sg * (-0.35 - i * 0.2)], mat: i === 2 ? 'emit' : 'dark' }); break;
    case 'visor': g(chamfer(0.234, 0.06, 0.212, 0.014), { pos: [0, 0.896, -0.002], mat: 'glass', rough: 0.06 }); g(chamfer(0.19, 0.008, 0.01, 0.002), { pos: [0, 0.896, 0.112], mat: 'emit' }); break;
  }
}

// ---- animation extras: living eyes, ears, head lag, stretch ----
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function extra(dt, t, st, D, B, ctx) {
  let E = ctx.E; if (!E) { E = ctx.E = { bl: 0, nb: 1.6, lx: 0, ly: 0, hl: 0, hr: 0, base: {} }; for (const n of ['eyeL', 'eyeR', 'arcL', 'arcR']) E.base[n] = B[n].position.clone(); }
  const V = D.v;
  E.nb -= dt; if (E.nb <= 0 && E.bl <= 0) { E.bl = 0.14; E.nb = 2.0 + ((Math.sin(t * 91.7) * 43758.5453) % 1 + 1) % 1 * 3.2; }
  const blink = E.bl > 0 ? Math.sin((1 - E.bl / 0.14) * pi) : 0; if (E.bl > 0) E.bl -= dt;
  const happy = Math.min(1, V.cel * 1.4), sad = V.lose, dizzy = V.stun, det = Math.max(V.dash, V.run * 0.55), squint = V.charge * 0.55 + V.thr * 0.4, wide = V.jet * 0.5 + V.cat * 0.6;
  const sy = (1 - 0.92 * blink) * (1 - 0.5 * dizzy) * (1 - 0.18 * det) * (1 - 0.4 * squint) * (1 + 0.15 * wide) * (1 - 0.3 * sad), sx = 1 + 0.1 * wide - 0.08 * squint;
  const rel = st.aim !== undefined && st.face !== undefined ? wrap(st.aim - st.face) : 0, tx = Math.max(-1, Math.min(1, rel)) * 0.011 + Math.sin(t * 0.7) * 0.004 + (st.vx ? Math.max(-1, Math.min(1, st.vx * 0.03)) * 0.006 : 0), ty = Math.sin(t * 0.9 + 1) * 0.002 - sad * 0.006 + (wide ? 0.003 : 0);
  const k = Math.min(1, dt * 12); E.lx += (tx - E.lx) * k; E.ly += (ty - E.ly) * k;
  const slant = det * 0.22 - sad * 0.3, wob = dizzy * 0.45 * Math.sin(t * 7), ds = Math.max(0.0001, 1 - happy);
  for (const [n, sgn] of [['eyeL', 1], ['eyeR', -1]]) { const e = B[n], bs = E.base[n]; e.position.set(bs.x + E.lx, bs.y + E.ly, bs.z); e.scale.set(sx * ds, sy * ds, ds); e.rotation.z = -sgn * slant + wob; }
  for (const [n, sgn] of [['arcL', 1], ['arcR', -1]]) { const e = B[n], bs = E.base[n], h = Math.max(0.0001, happy); e.position.set(bs.x + E.lx, bs.y + E.ly, bs.z); e.scale.setScalar(h * (1 + 0.06 * Math.sin(t * 9) * happy)); e.rotation.z = 0; }
  // ears bob with a little lag, head lags behind the torso
  E.hl += (B.spine.rotation.x + B.pelvis.rotation.x - E.hl) * Math.min(1, dt * 7); E.hr += (B.spine.rotation.y - E.hr) * Math.min(1, dt * 6);
  B.head.rotation.x += -(B.spine.rotation.x + B.pelvis.rotation.x - E.hl) * 0.8; B.head.rotation.y += -(B.spine.rotation.y - E.hr) * 0.6;
  const bob = Math.sin(D.phase * 2) * V.run; B.earL.rotation.x = bob * 0.12 + V.jet * 0.2; B.earR.rotation.x = -bob * 0.12 + V.jet * 0.2; B.earL.rotation.z = -0.04 * Math.sin(t * 1.3) - V.cel * 0.15; B.earR.rotation.z = 0.04 * Math.sin(t * 1.3) + V.cel * 0.15;
  // stretch on the down-beat while running; extra cheeky head tilt while idle / celebrating
  B.root.scale.y *= 1 + 0.035 * Math.cos(D.phase * 2) * V.run; B.head.rotation.z += 0.05 * Math.sin(t * 1.1) * (1 - V.run) + 0.14 * Math.sin(t * 5.5) * V.cel;
}
export function tripoDef(detail) { return { bones: BONES, parts: buildParts(detail), gear, hat, extra, paintL: 0.36, style: { stride: 0.88, arm: 0.95, bounce: 0.04, lean: 0.26, knee: 1.1, sway: 0.15, armOut: 0.1, squash: 0.1, unit: 1 } }; }
export function build(o) { return createOptionRobot(o, tripoDef(false)); }
