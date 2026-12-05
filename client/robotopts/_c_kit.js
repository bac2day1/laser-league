// Shared kit for design options 07-09 (helper file, owned by concept-c).
// Rig: bones + parts -> ONE skinned mesh per material slot (rigid or blended skin weights), so a whole robot is 2-3 draw calls and fully articulated.
// Everything allocation-free after build(); shared materials / textures are cached for the life of the page (tiny) and never disposed per robot.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { SKINS } from '../../shared/skins.js';

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const mix = lerp;
export const smooth = (cur, tgt, rate, dt) => cur + (tgt - cur) * (1 - Math.exp(-rate * dt));
export const wrapPi = (a) => { while (a > Math.PI) a -= 6.283185307; while (a < -Math.PI) a += 6.283185307; return a; };
export const Q = (q, lo, mid, hi) => (q <= 0 ? lo : q === 1 ? mid : hi);
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- geometry
export const G = {
  box: (w, h, d, r = 0, s = 1) => (r > 0 ? new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4)) : new THREE.BoxGeometry(w, h, d)),
  cyl: (rt, rb, h, seg = 12, hs = 1) => new THREE.CylinderGeometry(rt, rb, h, seg, hs),
  sph: (r, ws = 14, hs = 10) => new THREE.SphereGeometry(r, ws, hs),
  dome: (r, ws = 14, hs = 6) => new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, Math.PI / 2),
  cap: (r, len, seg = 6, rad = 12) => new THREE.CapsuleGeometry(r, len, seg, rad),
  cone: (r, h, seg = 10) => new THREE.ConeGeometry(r, h, seg),
  tor: (R, r, arc = Math.PI * 2, rs = 8, ts = 24) => new THREE.TorusGeometry(R, r, Math.min(rs, 4), Math.min(ts, 22), arc),
  oct: (r, d = 0) => new THREE.OctahedronGeometry(r, d),
  ico: (r, d = 0) => new THREE.IcosahedronGeometry(r, d),
  lathe: (pts, seg = 16) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg),
  tube: (pts, r, seg = 20, rs = 6) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]))), seg, r, rs, false),
  plane: (w, h, ws = 1, hs = 1) => new THREE.PlaneGeometry(w, h, ws, hs),
  // tapered limb along y from y0 (r0) to y1 (r1) with `rows` vertical rings and round caps: used for smoothly blended skinned limbs
  taper(y0, y1, r0, r1, seg = 10, rows = 8, caps = true) {
    const pts = [], n = rows;
    if (caps) { pts.push([0, y0 + r0]); for (let i = 1; i <= 2; i++) { const a = (i / 3) * Math.PI / 2; pts.push([r0 * Math.sin(a), y0 + r0 * Math.cos(a)]); } }
    for (let i = 0; i <= n; i++) { const f = i / n; pts.push([lerp(r0, r1, f), lerp(y0, y1, f)]); }
    if (caps) { for (let i = 1; i <= 2; i++) { const a = (i / 3) * Math.PI / 2; pts.push([r1 * Math.cos(a), y1 - r1 * Math.sin(a)]); } pts.push([0, y1 - r1]); }
    return new THREE.LatheGeometry(pts.reverse().map((p) => new THREE.Vector2(p[0], p[1])), seg);
  },
};
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
// scale -> rotate (XYZ euler) -> translate, in place
export function T(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz); _q.setFromEuler(_e); _v.set(x, y, z); _s.set(sx, sy, sz); _m.compose(_v, _q, _s); g.applyMatrix4(_m); return g;
}
// wrap a flat plate (thin in z) around a vertical cylinder of radius R (convex towards +z), normals rotated with it
export function wrapY(g, R) {
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), a = x / R, c = Math.cos(a), s = Math.sin(a);
    p.setX(i, (R + z) * s); p.setZ(i, (R + z) * c - R);
    const nx = n.getX(i), nz = n.getZ(i); n.setX(i, nx * c + nz * s); n.setZ(i, -nx * s + nz * c);
  }
  return g;
}
// make a thin sheet visible from both sides (copy with flipped winding + normals)
export function dbl(g) {
  const f = g.clone(), ix = f.index.array;
  for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  const nn = f.attributes.normal.array; for (let i = 0; i < nn.length; i++) nn[i] = -nn[i];
  const r = mergeGeometries([g, f]); g.dispose(); f.dispose(); return r;
}
// bend a vertical sheet/limb backwards: z -= k*y^2 (cloth cuts, swept fins)
export function sweep(g, k, y0 = 0) {
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) - y0; p.setZ(i, p.getZ(i) - k * y * y); } g.computeVertexNormals(); return g;
}

// ---------------------------------------------------------------- rig
const ZERO = new THREE.Vector3();
function prep(geo, col, k, kind, axial) {
  const n = geo.attributes.position.count;
  if (!geo.index) { const ix = []; for (let i = 0; i < n; i++) ix.push(i); geo.setIndex(ix); }
  for (const nm of Object.keys(geo.attributes)) if (nm !== 'position' && nm !== 'normal' && nm !== 'uv') geo.deleteAttribute(nm);
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  geo.computeBoundingBox(); const bb = geo.boundingBox, y0 = bb.min.y, hy = Math.max(1e-5, bb.max.y - bb.min.y);
  const c = col instanceof THREE.Color ? col : new THREE.Color(col), cr = c.r * k, cg = c.g * k, cb = c.b * k;
  const ca = new Float32Array(n * 3), aux = new Float32Array(n * 3), pos = geo.attributes.position, seed = Math.random();
  for (let i = 0; i < n; i++) {
    ca[i * 3] = cr; ca[i * 3 + 1] = cg; ca[i * 3 + 2] = cb;
    aux[i * 3] = axial >= 0 ? axial : (pos.getY(i) - y0) / hy; aux[i * 3 + 1] = kind; aux[i * 3 + 2] = seed;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(ca, 3)); geo.setAttribute('aux', new THREE.BufferAttribute(aux, 3));
  return n;
}
const hs = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

export class Rig {
  constructor() { this.root = new THREE.Group(); this.bones = []; this.by = Object.create(null); this.rest = Object.create(null); this.parts = []; this.meshes = []; this.skeleton = null; this.tris = 0; }
  bone(name, parent, x = 0, y = 0, z = 0) {
    const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z);
    (parent ? this.by[parent] : this.root).add(b);
    const pr = parent ? this.rest[parent] : ZERO;
    this.rest[name] = new THREE.Vector3(pr.x + x, pr.y + y, pr.z + z);
    b.userData.i = this.bones.length; b.userData.home = new THREE.Vector3(x, y, z);
    this.by[name] = b; this.bones.push(b); return b;
  }
  // geo is in the BONE's local space (rest pose has no rotations, so it is just offset by the bone's rest position)
  add(bone, slot, geo, color, k = 1, kind = 0, axial = -1) {
    const r = this.rest[bone]; geo.translate(r.x, r.y, r.z);
    const n = prep(geo, color, k, kind, axial), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), bi = this.by[bone].userData.i;
    for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    this.parts.push({ slot, geo }); return geo;
  }
  // geo is in MODEL space (rest pose); skin weights blend along y between a vertical chain of bones. bounds[i] = y where bone i hands over to bone i+1, bw = half blend width
  chain(slot, geo, color, bones, bounds, bw = 0.03, k = 1, kind = 0, axial = -1) {
    const n = prep(geo, color, k, kind, axial), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), pos = geo.attributes.position, m = bones.length, w = new Float32Array(m), t = new Float32Array(m + 1);
    const ids = bones.map((b) => this.by[b].userData.i);
    for (let v = 0; v < n; v++) {
      const y = pos.getY(v); t[0] = 1; t[m] = 0;
      for (let j = 1; j < m; j++) t[j] = hs((bounds[j - 1] + bw - y) / (2 * bw));
      for (let j = 0; j < m; j++) w[j] = t[j] * (1 - t[j + 1]);
      for (let s = 0; s < 4; s++) { let bj = -1, bv = 1e-4; for (let j = 0; j < m; j++) if (w[j] > bv) { bv = w[j]; bj = j; } if (bj < 0) break; si[v * 4 + s] = ids[bj]; sw[v * 4 + s] = bv; w[bj] = 0; }
      let tot = sw[v * 4] + sw[v * 4 + 1] + sw[v * 4 + 2] + sw[v * 4 + 3]; if (tot < 1e-5) { sw[v * 4] = 1; tot = 1; } for (let s = 0; s < 4; s++) sw[v * 4 + s] /= tot;
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    this.parts.push({ slot, geo }); return geo;
  }
  // mats: { slot: Material } -> SkinnedMeshes sharing one skeleton (one draw call each)
  finish(mats) {
    this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);
    for (const slot of Object.keys(mats)) {
      const gs = this.parts.filter((p) => p.slot === slot).map((p) => p.geo); if (!gs.length) continue;
      const geo = mergeGeometries(gs, false); gs.forEach((g) => g.dispose());
      this.tris += geo.index.count / 3;
      const mesh = new THREE.SkinnedMesh(geo, mats[slot]); mesh.name = 'robot-' + slot; mesh.frustumCulled = false;
      this.root.add(mesh); this.meshes.push(mesh);
    }
    this.root.updateMatrixWorld(true);
    for (const m of this.meshes) m.bind(this.skeleton);
    this.parts.length = 0; return this.meshes;
  }
  dispose() { for (const m of this.meshes) m.geometry.dispose(); this.skeleton?.dispose(); }
}

// ---------------------------------------------------------------- motion helpers
export class Spring {
  constructor(x = 0) { this.x = x; this.v = 0; }
  to(target, dt, f = 4, z = 0.6) {
    const w = 6.2832 * f, k = w * w, c = 2 * z * w, n = 1 + ((dt * w * 1.3) | 0), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += (k * (target - this.x) - c * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
}
// hanging cloth / tail chain: n segments, angles are RELATIVE to the parent segment, each segment is a spring that chases an absolute trailing angle
export class Chain {
  constructor(n, freq = 3.2, zeta = 0.38) { this.n = n; this.f = freq; this.z = zeta; this.a = new Float32Array(n * 2); this.v = new Float32Array(n * 2); }
  update(dt, trailX, rollZ, flutter, t, ph = 0, fr = 5) {
    const n = this.n, a = this.a, v = this.v, sub = 2 + ((dt * 40) | 0), h = dt / sub;
    for (let s = 0; s < sub; s++) {
      let ax = 0, az = 0;
      for (let i = 0; i < n; i++) {
        const f = this.f * (1 - 0.1 * i), w = 6.2832 * f, k = w * w, c = 2 * this.z * w, u = (i + 1) / n;
        const tx = trailX * (0.5 + 0.5 * u) + flutter * Math.sin(t * fr - i * 1.0 + ph), tz = rollZ * (0.4 + 0.6 * u) + flutter * 0.7 * Math.sin(t * fr * 0.8 - i * 0.8 + ph + 1.3);
        v[i * 2] += (k * (tx - ax - a[i * 2]) - c * v[i * 2]) * h; a[i * 2] += v[i * 2] * h; ax += a[i * 2];
        v[i * 2 + 1] += (k * (tz - az - a[i * 2 + 1]) - c * v[i * 2 + 1]) * h; a[i * 2 + 1] += v[i * 2 + 1] * h; az += a[i * 2 + 1];
      }
    }
  }
  kick(x, z) { for (let i = 0; i < this.n; i++) { this.v[i * 2] += x * (1 + i * 0.4); this.v[i * 2 + 1] += z * (1 + i * 0.4); } }
  apply(bones) { for (let i = 0; i < this.n; i++) { const b = bones[i]; b.rotation.x = this.a[i * 2]; b.rotation.z = this.a[i * 2 + 1]; } }
}
// reads how the gallery / game moves the root (position + yaw) so cloth can react to real movement as well as to state
export class Motion {
  constructor() { this.px = 0; this.pz = 0; this.py = 0; this.init = false; this.fwd = 0; this.side = 0; this.turn = 0; }
  track(root, dt) {
    const x = root.position.x, z = root.position.z, y = root.rotation.y;
    if (!this.init) { this.px = x; this.pz = z; this.py = y; this.init = true; return; }
    let vx = (x - this.px) / dt, vz = (z - this.pz) / dt, tr = wrapPi(y - this.py) / dt;
    if (Math.abs(vx) > 60 || Math.abs(vz) > 60) { vx = 0; vz = 0; } if (Math.abs(tr) > 40) tr = 0;
    const s = Math.sin(y), c = Math.cos(y);
    this.fwd = smooth(this.fwd, vx * s + vz * c, 12, dt); this.side = smooth(this.side, vx * c - vz * s, 12, dt); this.turn = smooth(this.turn, tr, 12, dt);
    this.px = x; this.pz = z; this.py = y;
  }
}
export const IDLE = { speed01: 0, vx: 0, vy: 0, face: 0, aim: 0, dashing: false, jetting: false, stunned: false, winding: false, charge01: 0, holding: false, celebrate: false, lose: false, pose: 'idle' };
// turns the raw state into smoothed 0..1 channels + one-shot events, shared by all options (each option interprets them in its own animation style)
export class Drive {
  constructor() {
    this.spd = 0; this.dash = 0; this.jet = 0; this.stun = 0; this.wind = 0; this.hold = 0; this.cel = 0; this.lose = 0; this.catchK = 0; this.look = 0; this.charge = 0;
    this.rel = new Spring(0); this.phase = 0; this.t = 0; this.pp = ''; this.wp = 0; this.dashEdge = 0; this.relEdge = 0; this.catchEdge = 0; this.pd = 0;
  }
  update(s, dt, t) {
    this.t = typeof t === 'number' ? t : this.t + dt;
    const pose = s.pose || 'idle', sp = clamp(s.speed01 || 0, 0, 1);
    const run = pose === 'run' ? Math.max(sp, 0.45) : pose === 'dash' || pose === 'jet' ? Math.max(sp, 0.6) : sp;
    const tDash = pose === 'dash' || s.dashing ? 1 : 0, tJet = pose === 'jet' || s.jetting ? 1 : 0, tStun = pose === 'stun' || s.stunned ? 1 : 0;
    const tCel = pose === 'celebrate' || s.celebrate ? 1 : 0, tLose = pose === 'lose' || s.lose ? 1 : 0;
    const tWind = pose === 'throw' || s.winding ? Math.max(s.charge01 || 0, 0.3) : 0;
    const tHold = s.holding || pose === 'catch' ? 1 : 0;
    this.spd = smooth(this.spd, run * (1 - tStun) * (1 - tCel) * (1 - tLose), 8, dt);
    this.dash = smooth(this.dash, tDash, 16, dt); this.jet = smooth(this.jet, tJet, 9, dt); this.stun = smooth(this.stun, tStun, 14, dt);
    this.cel = smooth(this.cel, tCel, 7, dt); this.lose = smooth(this.lose, tLose, 4.5, dt); this.hold = smooth(this.hold, tHold, 9, dt);
    this.wind = smooth(this.wind, tWind, tWind > this.wind ? 9 : 26, dt); this.charge = s.charge01 || 0;
    if (this.wp > 0.2 && tWind === 0) { this.rel.x = -Math.max(0.55, this.wp); this.rel.v = 0; this.relEdge = 1; }
    this.wp = tWind > 0 ? this.wind : 0;
    if (pose === 'catch' && this.pp !== 'catch') { this.catchK = 1; this.catchEdge = 1; }
    if (tDash && !this.pd) this.dashEdge = 1; this.pd = tDash;
    this.pp = pose; this.catchK = smooth(this.catchK, 0, 3.2, dt);
    this.rel.to(0, dt, 2.6, 0.4);
    this.phase += dt * this.spd * 13;
    const aim = typeof s.aim === 'number' && typeof s.face === 'number' && (tWind > 0 || tHold) ? clamp(wrapPi(s.aim - s.face), -0.6, 0.6) : 0;
    this.look = smooth(this.look, aim, 8, dt);
  }
  // consume a one-shot event flag (dashEdge / relEdge / catchEdge)
  take(name) { const v = this[name]; this[name] = 0; return v; }
}

// ---------------------------------------------------------------- skins (8: shared/skins.js ids 0-7), materials and textures
const TEX = {};
const canvasTex = (key, w, h, draw, srgb = true) => {
  if (TEX[key]) return TEX[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return (TEX[key] = t);
};
let rs = 12345; const rnd = () => ((rs = (rs * 1664525 + 1013904223) >>> 0) / 4294967296);
export const tex = {
  weave: () => canvasTex('weave', 64, 64, (g) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const o = ((x + y) & 1) === 0; const gr = g.createLinearGradient(x * 8, y * 8, x * 8 + (o ? 8 : 0), y * 8 + (o ? 0 : 8)); gr.addColorStop(0, o ? '#fff' : '#6a6a6a'); gr.addColorStop(1, o ? '#8a8a8a' : '#d8d8d8'); g.fillStyle = gr; g.fillRect(x * 8, y * 8, 8, 8); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x * 8, y * 8, 8, 1); g.fillRect(x * 8, y * 8, 1, 8); } }),
  chevron: () => canvasTex('chev', 128, 128, (g) => { const im = g.createImageData(128, 128); for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const r = Math.floor((y + Math.abs(x - 64) * 0.7) / 16) & 1; const v = r ? 255 : 190; const i = (y * 128 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; } g.putImageData(im, 0, 0); }),
  cracks: () => canvasTex('cracks', 256, 256, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#fff'; g.lineCap = 'round'; g.shadowColor = '#fff'; g.shadowBlur = 5; for (let k = 0; k < 14; k++) { let x = rnd() * 256, y = rnd() * 256, a = rnd() * 6.28; g.lineWidth = 1 + rnd() * 2; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 8; s++) { a += (rnd() - 0.5) * 1.4; x += Math.cos(a) * 16; y += Math.sin(a) * 16; g.lineTo(x, y); if (rnd() < 0.25) { const bx = x, by = y; g.moveTo(bx, by); a += 0.9; } } g.stroke(); } }),
  brushed: () => canvasTex('brushed', 128, 128, (g) => { g.fillStyle = '#b0b0b0'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 260; i++) { const v = 120 + rnd() * 120 | 0; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(0, rnd() * 128, 128, 1); } }, false),
};

const white = new THREE.Color(1, 1, 1);
export function skinSpec(skinIdx, teamHex) {
  const sk = SKINS[skinIdx | 0] || SKINS[0], team = new THREE.Color(teamHex), f = sk.finish;
  const lum = 0.2126 * team.r + 0.7152 * team.g + 0.0722 * team.b, body = team.clone().multiplyScalar(clamp(0.2 / lum, 0.3, 0.9)); let metal = new THREE.Color(0.8, 0.82, 0.86), glowK = 1;
  if (f === 'chrome') { body.lerp(white, 0.1); metal.set(0.95, 0.97, 1); }
  else if (f === 'carbon') { body.multiplyScalar(0.5); metal.set(0.17, 0.18, 0.21); glowK = 1.25; }
  else if (f === 'frost') { body.lerp(white, 0.14).multiplyScalar(1.25); metal.set(0.9, 0.95, 1); }
  else if (f === 'neon') { body.multiplyScalar(0.45); metal.set(0.12, 0.13, 0.17); glowK = 1.8; }
  else if (f === 'ember') { body.multiplyScalar(0.38); metal.set(0.15, 0.14, 0.14); glowK = 1.4; }
  return {
    sk, f, team, body, metal, glowK, hat: sk.hat, pattern: sk.pattern, trim: sk.trim ? new THREE.Color(sk.trim) : null, id: sk.id | 0,
    // the glow colour used for eyes / lights: team colour pushed bright
    glow: team.clone().lerp(white, f === 'frost' ? 0.1 : 0.1).multiplyScalar(1.45 * glowK),
    dark: f === 'carbon' || f === 'neon' || f === 'ember',
  };
}
const MATS = new Map();
export function bodyMaterial(S, base = {}) {
  const key = 'b|' + S.id + S.team.getHexString() + (base.key || '');
  if (MATS.has(key)) return MATS.get(key);
  const p = Object.assign({ roughness: 0.34, metalness: 0, clearcoat: 0.9, clearcoatRoughness: 0.12, envMapIntensity: 1 }, base);
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: p.roughness, metalness: p.metalness, clearcoat: p.clearcoat, clearcoatRoughness: p.clearcoatRoughness, envMapIntensity: p.envMapIntensity });
  const f = S.f;
  if (f === 'chrome') { m.metalness = 1; m.roughness = 0.1; m.clearcoat = 0.3; m.envMapIntensity = 1.6; }
  else if (f === 'carbon') { m.map = tex.weave(); m.map.repeat.set(2.5, 2.5); m.roughness = 0.3; m.metalness = 0.35; }
  else if (f === 'frost') { m.roughness = 0.62; m.clearcoat = 0.25; m.envMapIntensity = 1.2; }
  else if (f === 'neon') { m.roughness = 0.35; m.metalness = 0.45; m.emissive = S.team.clone().multiplyScalar(0.18); }
  else if (f === 'ember') { m.roughness = 0.75; m.metalness = 0.15; m.clearcoat = 0.05; m.emissive = S.team.clone().multiplyScalar(2.2); m.emissiveMap = tex.cracks(); m.emissiveMap.repeat.set(1.5, 1.5); }
  else if (f === 'holo') { m.iridescence = 1; m.iridescenceIOR = 1.6; m.iridescenceThicknessMinimum = 180; m.iridescenceThicknessMaximum = 420; m.metalness = 0.55; m.roughness = 0.22; m.userData.holo = true; }
  if (S.pattern === 'chevrons') { m.map = tex.chevron(); m.map.repeat.set(2, 2); }
  MATS.set(key, m); return m;
}
export function metalMaterial(S, base = {}) {
  const key = 'm|' + S.id + (base.key || ''); if (MATS.has(key)) return MATS.get(key);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: base.metalness ?? 0.92, roughness: base.roughness ?? (S.dark ? 0.5 : 0.36), roughnessMap: tex.brushed(), envMapIntensity: 1.35 });
  MATS.set(key, m); return m;
}
export function glowMaterial() {
  if (MATS.has('g')) return MATS.get('g'); const m = new THREE.MeshBasicMaterial({ vertexColors: true }); MATS.set('g', m); return m;
}
export function tickMaterials(t) { for (const m of MATS.values()) if (m.userData.holo) { m.iridescenceThicknessMaximum = 360 + 180 * Math.sin(t * 0.9); m.iridescenceThicknessMinimum = 160 + 60 * Math.sin(t * 0.6); } }
export const TEAM_HEX = ['#39e6ff', '#ff3df0'];
