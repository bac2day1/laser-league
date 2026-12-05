// Class gear for the Quaternius robot: team chest light + head crest for everyone, then per-class silhouettes
// (Runner swept fins, Smash pauldrons + chest guard, Ghost orbiting wisps, Shock gauntlets, Snipe scope + whip mast, Thief hood, Blade arm blade)
// and a jetpack with animated flames on Ghost / Snipe / Thief. Every piece hangs off a bone through a local-space mount and is sized from the
// real body measurements (robotkit3d.profile), merged into one mesh per material (core = always on, extra = hidden at low detail).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { classById } from '../shared/classes.js';
import { findBone, mount, boneWorld, profile, limbRadius, Bag, stdMat, glowMat, wrapBand, taperTube, tint } from './robotkit3d.js';

export const JETPACK_CLASSES = new Set([2, 4, 5]);
const UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1);
const rbox = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
const hdr = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);

export function buildGear(obj, cls, teamHex) {
  const team = new THREE.Color(teamHex), accent = new THREE.Color(classById(cls).color);
  const core = [], extra = [], anim = [];
  const res = { core, extra, update: null, hands: [], flames: [], pose: null, setDetail: null, cls, chestMat: null };
  const hat = obj.userData.hatKind || 'none';
  const bodyM = mount(obj, 'Body'), bp = profile(obj, 'Body', ['Main', 'Grey']);
  const headM = mount(obj, 'Head'), hp = profile(obj, 'Head', ['Main']);
  const pulse = glowMat(), glow = glowMat();
  const steel = stdMat({ metalness: 0.78, roughness: 0.34, envMapIntensity: 1.8 });
  res.chestMat = pulse;
  const put = (bag, mat, parent, list) => { const m = bag.mesh(mat, parent); if (m) list.push(m); return m; };
  const tr = (y) => bp.at(y).r;
  const onTorso = (a, y, off = 0) => new THREE.Vector3(bp.cx + (tr(y) + off) * Math.sin(a), y, bp.cz + (tr(y) + off) * Math.cos(a)); // a = 0 front, +a towards the robot's left

  // ---- everyone: glowing team chest light hugging the chest, thin team stripes down the flanks ----
  if (bodyM && bp) {
    const g = new Bag(), cOff = cls === 1 ? 0.22 : 0.03, y = 1.62;
    g.add(wrapBand(bp, { y0: y - 0.27, y1: y + 0.27, a0: -0.62, a1: 0.62, seg: 8, rows: 3, off: () => cOff + 0.02, tuck: 0.05, bevel: 0.35, cx: 0 }), { color: team, k: 2.4 });
    g.add(wrapBand(bp, { y0: y - 0.05, y1: y + 0.05, a0: -0.36, a1: 0.36, seg: 6, rows: 2, off: () => cOff + 0.05, tuck: 0.05, bevel: 0, cx: 0 }), { color: 0xffffff, k: 1.7 });
    for (const sg of [-1, 1]) g.add(rbox(0.09, 0.95, 0.09, 0.03), { pos: onTorso(sg * 1.12, 1.45, 0.03), rot: [0, sg * 1.12, 0], color: team, k: 2.0 });
    put(g, pulse, bodyM, core);
  }
  // head crest: from the high gameplay camera the top of the head is the biggest visible surface, so it carries the team colour
  if (headM && hp && !['crown', 'antenna', 'halo'].includes(hat)) {
    const g = new Bag(), yc = hp.top - 0.55, lift = cls === 5 ? 0.16 : 0;
    g.add(new THREE.TorusGeometry(hp.at(yc).r + 0.05 + lift, 0.1, 6, 32), { pos: [hp.cx, yc + lift * 0.5, hp.cz], rot: [Math.PI / 2, 0, 0], color: team, k: 2.4 });
    g.add(new THREE.CylinderGeometry(0.5, 0.55, 0.1, 16), { pos: [hp.cx, hp.top + 0.03 + lift, hp.cz], color: accent, k: 2.0 });
    put(g, pulse, headM, core);
  }

  // ---- shared limb data ----
  const arm = (sg) => {
    const S = sg > 0 ? 'L' : 'R', a = boneWorld(obj, 'LowerArm' + S), b = boneWorld(obj, 'Palm2' + S), m = mount(obj, 'LowerArm' + S); if (!a || !b || !m) return null;
    const d = b.clone().sub(a), len = d.length(), dir = d.clone().normalize();
    return { S, sg, dir, len, m, rad: limbRadius(obj, (o) => o.isSkinnedMesh && o.name.startsWith('Hand' + S), a, b), bone: findBone(obj, 'Palm2' + S), q: new THREE.Quaternion().setFromUnitVectors(UP, dir), qz: new THREE.Quaternion().setFromUnitVectors(FWD, dir) };
  };
  const at = (A, s, off = null) => { const v = A.dir.clone().multiplyScalar(s); if (off) v.add(off); return v; };

  // ---- jetpack: curved back plate hugging the torso, two tanks, nozzle bells, flames driven by the renderer ----
  if (JETPACK_CLASSES.has(cls) && bodyM && bp) {
    const b = new Bag(), g = new Bag(), yb = 1.5, tk = 0.4, tankH = 1.55;
    b.add(wrapBand(bp, { y0: 0.85, y1: 2.2, a0: Math.PI - 0.95, a1: Math.PI + 0.95, seg: 12, rows: 4, off: () => 0.13, tuck: 0.12, bevel: 0.5, cx: 0 }), { color: 0x6c7690 });
    const flameAt = [];
    for (const sg of [-1, 1]) {
      const x = sg * 0.5, zc = bp.cz - Math.sqrt(Math.max(0.05, tr(yb) ** 2 - x * x)) - 0.13 - tk * 0.78;
      b.add(new THREE.CylinderGeometry(tk, tk, tankH, 14), { pos: [x, yb + 0.1, zc], color: 0x8791aa });
      b.add(new THREE.SphereGeometry(tk, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), { pos: [x, yb + 0.1 + tankH / 2, zc], color: 0x8791aa });
      b.add(new THREE.CylinderGeometry(0.3, 0.42, 0.5, 14), { pos: [x, yb + 0.1 - tankH / 2 - 0.2, zc], color: 0x343b4d });
      g.add(new THREE.CylinderGeometry(tk + 0.03, tk + 0.03, 0.1, 14), { pos: [x, yb + 0.55, zc], color: accent, k: 2.2 });
      g.add(new THREE.CylinderGeometry(tk + 0.03, tk + 0.03, 0.1, 14), { pos: [x, yb - 0.3, zc], color: team, k: 2.2 });
      flameAt.push([x, yb + 0.1 - tankH / 2 - 0.46, zc]);
    }
    put(b, steel, bodyM, extra); put(g, glow, bodyM, extra);
    const embers = new Bag(); for (const p of flameAt) embers.add(new THREE.CircleGeometry(0.26, 12), { pos: [p[0], p[1] + 0.02, p[2]], rot: [Math.PI / 2, 0, 0], color: 0xff6a20, k: 1 });
    const emberMat = glowMat({ side: THREE.DoubleSide }), ember = put(embers, emberMat, bodyM, extra);
    for (const p of flameAt) {
      const mk = (r, h, c, k, o) => { const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 12, 1, true).rotateX(Math.PI).translate(0, -h / 2, 0), new THREE.MeshBasicMaterial({ color: hdr(c, k), transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })); m.position.set(...p); m.castShadow = false; m.userData.noFade = true; bodyM.add(m); extra.push(m); return m; };
      res.flames.push({ outer: mk(0.36, 1.5, 0xff8a30, 2.4, 0.75), inner: mk(0.18, 1.0, 0xfff2c0, 3.2, 0.9), ember: { material: emberMat }, ph: p[0] * 3.4 });
    }
    res.embers = ember;
  }

  // ---- class silhouettes ----
  switch (cls) {
    case 0: { // Runner: swept-back fins on the shoulder blades + chest speed stripes
      if (!bodyM) break;
      const b = new Bag(), g = new Bag();
      for (const sg of [-1, 1]) {
        const ext = { depth: 0.14, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.04, bevelSegments: 1 };
        const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(0.15, 1.1); sh.lineTo(2.7, 2.0); sh.lineTo(1.7, 0.6); sh.closePath();
        const ed = new THREE.Shape(); ed.moveTo(0.15, 1.1); ed.lineTo(2.7, 2.0); ed.lineTo(2.35, 1.5); ed.lineTo(0.15, 0.82); ed.closePath();
        const tf = (geo) => geo.translate(0, 0, -0.07).rotateY(Math.PI / 2);
        const x = sg * 0.62, base = new THREE.Vector3(x, 1.05, bp.cz - Math.sqrt(Math.max(0.1, tr(1.5) ** 2 - x * x)) + 0.12), tilt = [0, 0, sg * 0.7];
        b.add(tf(new THREE.ExtrudeGeometry(sh, ext)), { pos: base, rot: tilt, scl: [1, 1.25, 1.25], color: 0xdfe6f5 });
        g.add(tf(new THREE.ExtrudeGeometry(ed, { ...ext, depth: 0.16, bevelEnabled: false })), { pos: base, rot: tilt, scl: [1.05, 1.25, 1.25], color: accent, k: 2.3 });
      }
      if (headM && hp) { // swept cheek wings: they stick out past the head so the Runner reads from the front and from above
        const hb = new Bag(), hg = new Bag(), yw = 0.75, r = hp.at(yw).r;
        for (const sg of [-1, 1]) {
          const P = (pts) => { const s = new THREE.Shape(); pts.forEach(([u, v], i) => (i ? s.lineTo(sg * u, v) : s.moveTo(sg * u, v))); s.closePath(); return s; };
          const wing = P([[0, -0.6], [0.9, 0.1], [1.5, 1.9], [0.5, 1.2], [0, 0.9]]), edge = P([[0, -0.6], [0.9, 0.1], [1.5, 1.9], [1.2, 1.45], [0.6, 0.0], [0, -0.35]]);
          const tf = (geo) => geo.translate(0, 0, -0.07).rotateX(-Math.PI / 2);
          hb.add(tf(new THREE.ExtrudeGeometry(wing, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1 })), { pos: [hp.cx + sg * (r - 0.15), yw, hp.cz - 0.2], rot: [0, 0, sg * 0.25], color: 0xdfe6f5 });
          hg.add(tf(new THREE.ExtrudeGeometry(edge, { depth: 0.34, bevelEnabled: false })), { pos: [hp.cx + sg * (r - 0.15), yw, hp.cz - 0.2], rot: [0, 0, sg * 0.25], color: accent, k: 2.3 });
        }
        put(hb, steel, headM, extra); put(hg, glow, headM, extra);
      }
      for (const sg of [-1, 1]) for (let k = 0; k < 2; k++) { const p = onTorso(sg * (0.95 + k * 0.28), 1.55 - k * 0.1, 0.03); g.add(rbox(0.08, 0.7, 0.07, 0.02), { pos: p, rot: [0, sg * (0.95 + k * 0.28), sg * -0.5], color: accent, k: 2.2 }); }
      put(b, steel, bodyM, extra); put(g, glow, bodyM, extra);
      break;
    }
    case 1: { // Smash: heavy domed pauldrons + curved chest guard
      for (const sg of [-1, 1]) {
        const m = mount(obj, sg > 0 ? 'ShoulderL' : 'ShoulderR'); if (!m) continue;
        const b = new Bag(), g = new Bag(), c = new THREE.Vector3(sg * 0.8, 0.15, 0), tilt = [0, 0, sg * -0.42];
        b.add(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), { pos: c, scl: [1.3, 1.15, 1.3], rot: tilt, color: 0x636d86 });
        b.add(new THREE.CylinderGeometry(1.02, 1.02, 0.2, 20), { pos: c.clone().add(new THREE.Vector3(0, -0.06, 0)), scl: [1.3, 1, 1.3], rot: tilt, color: 0x2e3445 });
        g.add(new THREE.TorusGeometry(1, 0.08, 6, 28), { pos: c.clone().add(new THREE.Vector3(0, 0.28, 0)), scl: [1.3, 1.3, 1], rot: new THREE.Euler(Math.PI / 2, 0, tilt[2], 'ZXY'), color: accent, k: 2.4 });
        g.add(rbox(0.4, 0.12, 1.1, 0.03), { pos: c.clone().add(new THREE.Vector3(sg * 0.1, 1.2, 0)).applyEuler(new THREE.Euler(...tilt)), rot: tilt, color: accent, k: 2.2 });
        put(b, steel, m, extra); put(g, glow, m, extra);
      }
      if (bodyM && bp) {
        const b = new Bag(), g = new Bag();
        b.add(wrapBand(bp, { y0: 0.95, y1: 2.3, a0: -1.05, a1: 1.05, seg: 14, rows: 4, off: () => 0.16, tuck: 0.1, bevel: 0.5, cx: 0 }), { color: 0x5b6580 });
        g.add(wrapBand(bp, { y0: 0.93, y1: 1.06, a0: -1.0, a1: 1.0, seg: 12, rows: 2, off: () => 0.2, tuck: 0.1, bevel: 0, cx: 0 }), { color: accent, k: 2.3 });
        g.add(wrapBand(bp, { y0: 2.2, y1: 2.31, a0: -1.0, a1: 1.0, seg: 12, rows: 2, off: () => 0.19, tuck: 0.1, bevel: 0, cx: 0 }), { color: accent, k: 2.3 });
        put(b, steel, bodyM, extra); put(g, glow, bodyM, extra);
      }
      break;
    }
    case 2: { // Ghost: three wisps with trailing tails orbiting the torso
      if (!bodyM) break;
      const orb = new THREE.Group(); orb.userData.noMerge = true; bodyM.add(orb); extra.push(orb);
      const tilt = new THREE.Group(); tilt.rotation.x = 0.22; orb.add(tilt);
      const w = new Bag();
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2, R = 2.0, hy = [0.3, 0.9, -0.2][i];
        const p = new THREE.Vector3(Math.sin(a) * R, hy, Math.cos(a) * R), dir = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)); // travel direction
        const tail = new THREE.ConeGeometry(0.28, 2.4, 8).translate(0, 1.2, 0), tc = new Float32Array(tail.attributes.position.count * 3);
        for (let q = 0; q < tail.attributes.position.count; q++) { const f = 1 - tail.attributes.position.getY(q) / 2.4; tc[q * 3] = tc[q * 3 + 1] = tc[q * 3 + 2] = f * f; } // bright at the wisp, fading to nothing
        tail.setAttribute('color', new THREE.BufferAttribute(tc, 3));
        w.add(new THREE.SphereGeometry(0.3, 10, 8), { pos: p, color: accent, k: 3 });
        w.add(tail, { pos: p, rot: new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().negate()), color: accent, k: 1.8 });
      }
      const wm = w.mesh(glowMat({ transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }), tilt); wm.userData.noFade = true;
      anim.push((t) => { orb.rotation.y = t * 1.7; orb.position.y = 1.3 + 0.12 * Math.sin(t * 2.1); });
      break;
    }
    case 3: { // Shock: chunky gauntlets with glowing grooves and a spark-gap fork over the fist
      for (const sg of [-1, 1]) {
        const A = arm(sg); if (!A) continue;
        const R = A.rad + 0.12, b = new Bag(), g = new Bag(), lat = new THREE.Vector3().crossVectors(A.dir, UP).normalize().multiplyScalar(-sg);
        b.add(new THREE.CylinderGeometry(R, R * 1.1, 1.0, 16), { pos: at(A, A.len * 0.44), rot: A.q, color: 0x3a4152 });
        b.add(new THREE.CylinderGeometry(R * 1.12, R * 1.12, 0.14, 16), { pos: at(A, A.len * 0.44 - 0.5), rot: A.q, color: 0x242a38 });
        for (const o of [-0.2, 0.2]) g.add(new THREE.TorusGeometry(R * 1.04 + 0.01, 0.05, 6, 20), { pos: at(A, A.len * 0.44 + o), rot: A.qz, color: accent, k: 2.5 });
        for (const o of [-1, 1]) {
          const base = at(A, A.len * 0.44 + 0.5, lat.clone().multiplyScalar(o * R * 0.55).add(new THREE.Vector3(0, R * 0.55, 0)));
          b.add(new THREE.CylinderGeometry(0.06, 0.12, 0.9, 6), { pos: base.clone().add(A.dir.clone().multiplyScalar(0.4)), rot: A.q, color: 0x9aa3b8 });
          g.add(new THREE.SphereGeometry(0.13, 8, 6), { pos: base.clone().add(A.dir.clone().multiplyScalar(0.9)), color: accent, k: 3 });
        }
        put(b, steel, A.m, extra); const gm = put(g, glowMat(), A.m, extra);
        res.hands.push({ bone: A.bone }); anim.push((t) => { gm.material.color.setScalar(0.65 + 0.5 * Math.abs(Math.sin(t * 9 + sg))); });
      }
      break;
    }
    case 4: { // Snipe: monocular scope on a boom in front of the right eye + a whip mast on the pack
      if (headM && hp) {
        const b = new Bag(), g = new Bag(), x = -1.95, y = 1.2, z0 = 0.4, z1 = 2.95;
        b.add(new THREE.CylinderGeometry(0.1, 0.1, z1 - z0, 8).rotateX(Math.PI / 2), { pos: [x, y + 0.45, (z0 + z1) / 2], color: 0x3a4560 });
        b.add(rbox(0.3, 0.5, 0.5, 0.06), { pos: [x + 0.12, y + 0.2, z0 + 0.1], color: 0x3a4560 });
        b.add(new THREE.CylinderGeometry(0.4, 0.46, 0.5, 18).rotateX(Math.PI / 2), { pos: [x, y, z1], color: 0x232a3d });
        g.add(new THREE.TorusGeometry(0.42, 0.06, 6, 22), { pos: [x, y, z1 + 0.26], color: accent, k: 2.4 });
        g.add(new THREE.CircleGeometry(0.34, 18), { pos: [x, y, z1 + 0.27], color: accent, k: 1.6 });
        put(b, steel, headM, extra); const gm = put(g, glowMat({ side: THREE.DoubleSide }), headM, extra);
        anim.push((t) => { gm.material.color.setScalar(0.8 + 0.35 * Math.sin(t * 4)); });
      }
      if (bodyM && bp) {
        const b = new Bag(), g = new Bag(), p0 = new THREE.Vector3(0.62, 1.7, bp.cz - tr(1.7) - 0.45), p1 = new THREE.Vector3(1.0, 3.25, bp.cz - tr(1.7) - 1.95), d = p1.clone().sub(p0), len = d.length();
        b.add(new THREE.CylinderGeometry(0.045, 0.08, len, 6), { pos: p0.clone().add(p1).multiplyScalar(0.5), rot: new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()), color: 0xcfdcf0 });
        b.add(new THREE.CylinderGeometry(0.14, 0.18, 0.3, 8), { pos: p0, color: 0x39425a });
        g.add(new THREE.SphereGeometry(0.15, 10, 8), { pos: p1, color: accent, k: 3 });
        put(b, steel, bodyM, extra); const gm = put(g, glowMat(), bodyM, extra);
        anim.push((t) => { gm.material.color.setScalar(0.4 + 1.2 * (0.5 + 0.5 * Math.sin(t * 6))); });
      }
      break;
    }
    case 5: { // Thief: hood pulled over the head with a glowing opening and a cowl tail; data glitch bars on the chest
      if (headM && hp) {
        const off = 0.12, y0 = 0.0, rows = 12, seg = 24, pos = [], col = [], idx = [], base = tint(teamHex, 0.17, 0.85), hi = tint(teamHex, 0.32, 0.85);
        for (let j = 0; j <= rows; j++) {
          const u = j / rows, y = y0 + (hp.top + off - y0) * Math.pow(u, 0.92), r = j === rows ? 0 : hp.at(Math.min(y, hp.top - 0.001)).r + off * (0.6 + 0.4 * Math.sin(Math.min(1, u * 1.4) * Math.PI / 2 + 0.01));
          const ha = 1.15 - 0.75 * Math.pow(u, 1.6); // front opening is wide low down and narrows over the brow
          for (let i = 0; i <= seg; i++) {
            const a = ha + (Math.PI * 2 - 2 * ha) * (i / seg), back = Math.max(0, 1 - Math.abs(a - Math.PI) / 1.5), peak = back * back * 1.1 * Math.sin(Math.min(1, u * 1.1) * Math.PI) * (j === rows ? 0 : 1);
            pos.push(hp.cx + (r + peak) * Math.sin(a), y - peak * 0.3 * (1 - u), hp.cz + (r + peak) * Math.cos(a));
            const c = base.clone().lerp(hi, u * 0.75); col.push(c.r, c.g, c.b);
          }
        }
        for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b2 = a + 1, c = a + seg + 1, d = c + 1; idx.push(a, b2, c, b2, d, c); }
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
        const hood = new THREE.Mesh(geo, stdMat({ metalness: 0.1, roughness: 0.8, side: THREE.DoubleSide, envMapIntensity: 0.8 })); hood.castShadow = false; headM.add(hood); extra.push(hood);
        const g = new Bag(), edge = (aa) => { const pts = []; for (let j = 0; j <= rows; j += 2) { const i = aa < Math.PI ? 0 : seg, k = (j * (seg + 1) + i) * 3; pts.push(new THREE.Vector3(pos[k], pos[k + 1], pos[k + 2])); } return new THREE.CatmullRomCurve3(pts); };
        for (const aa of [0, 1]) g.add(taperTube(edge(aa ? Math.PI * 1.5 : 0.5), 0.06, 0.06, 10, 5), { color: accent, k: 2.3 });
        put(g, glow, headM, extra);
      }
      if (bodyM && bp) {
        const g = new Bag(), y = 1.62, zf = bp.cz + tr(y);
        for (let i = 0; i < 3; i++) g.add(new THREE.BoxGeometry(0.34 + i * 0.12, 0.07, 0.05), { pos: [-0.9 - 0.0, y - 0.22 + i * 0.22, bp.cz + Math.sqrt(Math.max(0.1, tr(y) ** 2 - 0.81)) + 0.04], rot: [0, -0.9, 0], color: accent, k: 2.3 });
        const gm = put(g, glowMat(), bodyM, extra); let nxt = 0;
        anim.push((t) => { if (t > nxt) { nxt = t + 0.1 + Math.random() * 0.3; gm.visible = Math.random() < 0.7; gm.position.y = (Math.random() - 0.5) * 0.5; } });
      }
      break;
    }
    case 6: { // Blade: bracer + long blade fanning out of the right forearm
      const A = arm(-1); if (!A) break;
      const b = new Bag(), g = new Bag(), lat = new THREE.Vector3(-1, 0, 0), n = lat.clone().sub(A.dir.clone().multiplyScalar(lat.dot(A.dir))).normalize();
      const upN = UP.clone().sub(A.dir.clone().multiplyScalar(UP.dot(A.dir))).normalize(), tiltA = 0.5;
      const bd = A.dir.clone().multiplyScalar(Math.cos(tiltA)).add(upN.multiplyScalar(Math.sin(tiltA))).normalize();
      const nn = n.clone().sub(bd.clone().multiplyScalar(n.dot(bd))).normalize(), zz = new THREE.Vector3().crossVectors(bd, nn).normalize();
      const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(bd, nn, zz)), R = A.rad + 0.12;
      b.add(new THREE.CylinderGeometry(R, R * 1.08, 0.9, 16), { pos: at(A, A.len * 0.4), rot: A.q, color: 0x3a4152 });
      g.add(new THREE.TorusGeometry(R * 1.05, 0.05, 6, 20), { pos: at(A, A.len * 0.4 + 0.15), rot: A.qz, color: accent, k: 2.5 });
      const L = 4.4, sh = new THREE.Shape(); sh.moveTo(0, -0.3); sh.lineTo(0, 0.5); sh.lineTo(L - 1.0, 0.6); sh.lineTo(L, 0.08); sh.lineTo(L - 1.0, -0.3); sh.closePath();
      const root = at(A, A.len * 0.4 - 0.1, n.clone().multiplyScalar(R * 0.9));
      b.add(new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 }).translate(0, 0, -0.05), { pos: root, rot: q, color: 0xb9c4dc });
      const ed = new THREE.Shape(); ed.moveTo(0.1, 0.46); ed.lineTo(L - 1.0, 0.58); ed.lineTo(L - 0.1, 0.1); ed.lineTo(L - 1.0, 0.45); ed.lineTo(0.1, 0.36); ed.closePath();
      g.add(new THREE.ExtrudeGeometry(ed, { depth: 0.14, bevelEnabled: false }).translate(0, 0, -0.07), { pos: root, rot: q, color: accent, k: 2.2 });
      put(b, steel, A.m, extra); const gm = put(g, glowMat(), A.m, extra);
      anim.push((t) => { gm.material.color.setScalar(0.85 + 0.35 * Math.sin(t * 11)); });
      break;
    }
  }

  // Thief hood sits 0.16 proud of the head: lift the skin accessory with it
  if (cls === 5 && obj.userData.hatGroup) obj.userData.hatGroup.scale.multiplyScalar(1.12);

  // ---- arms forward: holding-the-disc pose. Swings each arm segment towards "forward" in the robot's own frame (applied after the mixer) ----
  const armB = [['UpperArmL', 'LowerArmL', 1], ['UpperArmR', 'LowerArmR', -1]].map(([u, l, sg]) => ({ u: findBone(obj, u), l: findBone(obj, l), h: findBone(obj, l.replace('LowerArm', 'Palm2')), sg }));
  const aq = new THREE.Quaternion(), pq = new THREE.Quaternion(), oq = new THREE.Quaternion(), cur = new THREE.Vector3(), des = new THREE.Vector3(), pa = new THREE.Vector3(), pb = new THREE.Vector3(), idq = new THREE.Quaternion();
  const aim = (bone, from, to, dx, dy, k) => {
    from.getWorldPosition(pa); to.getWorldPosition(pb); cur.copy(pb).sub(pa).normalize();
    des.set(dx, dy, 1).normalize().applyQuaternion(oq);
    aq.setFromUnitVectors(cur, des); aq.slerp(idq.identity(), 1 - k);
    bone.parent.getWorldQuaternion(pq);
    bone.quaternion.premultiply(pq.clone().invert().multiply(aq).multiply(pq)); // world-space delta expressed in the parent frame
    bone.updateMatrixWorld(true);
  };
  res.pose = (k) => {
    if (k < 0.01 || !armB[0].u) return;
    obj.updateMatrixWorld(true); obj.getWorldQuaternion(oq);
    for (const a of armB) { if (!a.u || !a.l || !a.h) continue; aim(a.u, a.u, a.l, -a.sg * 0.3, -0.18, k); aim(a.l, a.l, a.h, -a.sg * 0.12, -0.05, k); }
  };
  res.update = (t, st = {}) => {
    for (const f of anim) f(t);
    pulse.color.setScalar(0.92 + 0.2 * Math.sin(t * 3));
    const jet = st.jet ? 1 : 0;
    for (const f of res.flames) {
      const fl = 0.85 + 0.25 * Math.sin(t * 40 + f.ph) + 0.15 * Math.sin(t * 67 + f.ph * 3);
      f.outer.visible = f.inner.visible = jet > 0; f.outer.scale.set(1, 0.5 + fl * 0.9 * jet, 1); f.inner.scale.set(1, 0.4 + fl * 0.8 * jet, 1);
    }
    if (res.flames.length) res.flames[0].ember.material.color.setScalar(jet ? 2.4 : 0.55 + 0.45 * Math.sin(t * 2.5));
  };
  res.setDetail = (lo) => { for (const g of extra) g.visible = !lo; };
  return res;
}

export function gearHandPos(gear, i, out) { const b = gear?.hands?.[i]?.bone; return b ? b.getWorldPosition(out) : null; }
