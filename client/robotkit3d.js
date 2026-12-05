// Shared helpers for dressing the Quaternius robot: bones, local-space mounts, surface profiles and tiny geometry batching.
// Mount rule: every accessory hangs off a BONE through a mount group whose axes are the robot's own (world-aligned at bind pose) and whose unit is one robot unit,
// with its origin on the bone. All sizes below are measured from the real meshes in that mount space, so pieces hug the body and follow the animation.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _v = new THREE.Vector3();

export const findBone = (obj, name) => { let b = null; obj.traverse((o) => { if (o.isBone && o.name === name) b = o; }); return b; };
const _hsl = {};
export const tint = (hex, l, s = 1, dh = 0) => { new THREE.Color(hex).getHSL(_hsl, THREE.SRGBColorSpace); return new THREE.Color().setHSL((_hsl.h + dh / 360 + 1) % 1, Math.min(1, _hsl.s * s), l, THREE.SRGBColorSpace); }; // the team hue at another (display) lightness
const boneOfMesh = (o) => { for (let p = o.parent; p; p = p.parent) if (p.isBone) return p; return null; };

// A noMerge group on the bone with robot-aligned axes and unit scale. g.userData.origin = bone position in robot space (bind pose).
export function mount(obj, boneName) {
  const b = findBone(obj, boneName); if (!b) return null;
  obj.updateMatrixWorld(true); b.matrixWorld.decompose(_p, _q, _s);
  const g = new THREE.Group(); g.name = 'mount_' + boneName; g.userData.noMerge = true; g.scale.setScalar(1 / _s.x); g.quaternion.copy(_q).invert();
  b.add(g); g.userData.origin = _p.clone(); g.userData.bone = b;
  return g;
}
export const boneWorld = (obj, name, out = new THREE.Vector3()) => { const b = findBone(obj, name); if (!b) return null; obj.updateMatrixWorld(true); return b.getWorldPosition(out); };

// ---- surface profile of the rigid meshes owned by a bone (bind pose, mount space = relative to the bone origin) ----
// at(y) -> { r, xl, xr, zf, zb } half extents of the shape at height y (interpolated between measured bands); top / bottom of the shape.
const profCache = new Map();
export function profile(obj, boneName, mats = null, step = 0.25) {
  const key = boneName + '|' + (mats ? mats.join() : '') + '|' + obj.scale.x.toFixed(3);
  if (profCache.has(key)) return profCache.get(key);
  const origin = boneWorld(obj, boneName); if (!origin) return null;
  const bands = new Map(); let top = -1e9, bottom = 1e9, cx = 0, cz = 0, n = 0; const pts = [];
  obj.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || boneOfMesh(o)?.name !== boneName || (mats && !mats.includes(o.material.name))) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).sub(origin);
      pts.push(_v.x, _v.y, _v.z); top = Math.max(top, _v.y); bottom = Math.min(bottom, _v.y); cx += _v.x; cz += _v.z; n++;
    }
  });
  if (!n) return null;
  cx /= n; cz /= n;
  for (let i = 0; i < pts.length; i += 3) {
    const k = Math.round(pts[i + 1] / step), b = bands.get(k) || bands.set(k, { y: k * step, r: 0, n: 0 }).get(k);
    b.r = Math.max(b.r, Math.hypot(pts[i] - cx, pts[i + 2] - cz)); b.n++;
  }
  const list = [...bands.values()].filter((b) => b.n >= 3).sort((a, b) => a.y - b.y);
  const P = { origin, top, bottom, cx, cz, bands: list };
  P.at = (y) => {
    if (y >= top) return { r: 0, xl: 0, xr: 0, zf: cz, zb: cz, cx, cz };
    let a = list[0], b = list[list.length - 1];
    for (let i = 0; i < list.length; i++) { if (list[i].y <= y) a = list[i]; if (list[i].y >= y) { b = list[i]; break; } }
    const t = a === b ? 0 : THREE.MathUtils.clamp((y - a.y) / (b.y - a.y), 0, 1), r = a.r + (b.r - a.r) * t;
    return { r, xl: cx - r, xr: cx + r, zf: cz + r, zb: cz - r, cx, cz };
  };
  profCache.set(key, P);
  return P;
}

// radius of a (possibly skinned) limb around the axis a->b (robot space), sampled along its middle
export function limbRadius(obj, matchMesh, a, b) {
  obj.updateMatrixWorld(true);
  const ax = b.clone().sub(a), len = ax.length(); ax.divideScalar(len); const rs = [];
  obj.traverse((o) => {
    if (!o.isMesh || !matchMesh(o)) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      (o.isSkinnedMesh ? o.getVertexPosition(i, _v) : _v.fromBufferAttribute(pos, i)).applyMatrix4(o.matrixWorld).sub(a);
      const t = _v.dot(ax) / len; if (t < 0.25 || t > 0.75) continue;
      rs.push(_v.sub(_s.copy(ax).multiplyScalar(_v.dot(ax))).length());
    }
  });
  rs.sort((x, y) => x - y);
  return rs.length ? rs[Math.floor(rs.length * 0.85)] : 0.55;
}

// ---- tiny geometry batching: add many primitives, get ONE mesh (vertex colours carry the colour, HDR allowed for glow) ----
export class Bag {
  constructor() { this.list = []; }
  add(geo, { pos, rot, scl, color = 0xffffff, k = 1 } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    if (rot) q.copy(rot.isQuaternion ? rot : new THREE.Quaternion().setFromEuler(rot.isEuler ? rot : new THREE.Euler(rot[0], rot[1], rot[2])));
    m.compose(pos ? (pos.isVector3 ? pos : new THREE.Vector3(...pos)) : new THREE.Vector3(), q, scl ? (scl.isVector3 ? scl : new THREE.Vector3(...scl)) : new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
    const c = new THREE.Color(color).multiplyScalar(k), n = g.attributes.position.count, col = new Float32Array(n * 3), prev = g.attributes.color; // an existing colour attribute (gradients) is tinted, not replaced
    for (let i = 0; i < n; i++) { const m = prev ? prev.getX(i) : 1; col[i * 3] = c.r * m; col[i * 3 + 1] = c.g * m; col[i * 3 + 2] = c.b * m; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (g.attributes.uv) g.deleteAttribute('uv');
    this.list.push(g); return this;
  }
  mesh(material, parent) {
    if (!this.list.length) return null;
    const geo = mergeGeometries(this.list, false); this.list.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(geo, material); mesh.castShadow = false; mesh.userData.noFade = false;
    parent?.add(mesh); return mesh;
  }
}
export const stdMat = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.7, roughness: 0.38, envMapIntensity: 1.6, ...o });
export const glowMat = (o = {}) => new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, ...o });

// wrap a band around a head-like shape: rows of a lens-shaped strip that follows the profile r(y) between angles a0..a1 (0 = front, radians)
// off(a) = outward offset per angle (bulge); tuck = how far the inner face sinks into the shell. Returns a closed solid.
export function wrapBand(prof, { y0, y1, a0, a1, seg = 18, off = () => 0.08, tuck = 0.15, cz = 0, cx = 0, rows = 3, bevel = 0.45 }) {
  const pos = [], idx = [];
  const ringPts = (side) => { // side: 1 outer, 0 inner; returns arrays of rows
    const out = [];
    for (let j = 0; j < rows; j++) {
      const u = j / (rows - 1), y = y0 + (y1 - y0) * u, e = Math.sin(Math.PI * u); // bevel toward the edges
      const row = [];
      for (let i = 0; i <= seg; i++) {
        const a = a0 + (a1 - a0) * (i / seg), pr = prof.at(y), rx = pr.r, rz = pr.r, zc = pr.cz, xc = pr.cx;
        const sx = Math.sin(a), sz = Math.cos(a), o = side ? off(a) * (1 - bevel + bevel * e) : -tuck;
        row.push([xc + (rx + o) * sx, y, zc + (rz + o) * sz]);
      }
      out.push(row);
    }
    return out;
  };
  const outer = ringPts(1), inner = ringPts(0), rowsN = rows, cols = seg + 1;
  for (const set of [outer, inner]) for (const row of set) for (const p of row) pos.push(...p);
  const O = (j, i) => j * cols + i, I = (j, i) => rowsN * cols + j * cols + i;
  for (let j = 0; j < rowsN - 1; j++) for (let i = 0; i < seg; i++) { idx.push(O(j, i), O(j + 1, i), O(j, i + 1), O(j + 1, i), O(j + 1, i + 1), O(j, i + 1)); } // outer face
  for (let i = 0; i < seg; i++) { // bottom + top caps
    idx.push(O(0, i), O(0, i + 1), I(0, i), I(0, i), O(0, i + 1), I(0, i + 1));
    idx.push(O(rowsN - 1, i), I(rowsN - 1, i), O(rowsN - 1, i + 1), I(rowsN - 1, i), I(rowsN - 1, i + 1), O(rowsN - 1, i + 1));
  }
  for (let j = 0; j < rowsN - 1; j++) for (const i of [0, seg]) { // end caps
    const flip = i === 0;
    idx.push(...(flip ? [O(j, i), I(j, i), O(j + 1, i), I(j, i), I(j + 1, i), O(j + 1, i)] : [O(j, i), O(j + 1, i), I(j, i), I(j, i), O(j + 1, i), I(j + 1, i)]));
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// tapered tube along a curve (radius r0 at the start -> r1 at the end)
export function taperTube(curve, r0, r1, tub = 14, rad = 8) {
  const pos = [], idx = [], fr = curve.computeFrenetFrames(tub, false), P = new THREE.Vector3();
  for (let i = 0; i <= tub; i++) {
    const u = i / tub, r = r0 + (r1 - r0) * u; curve.getPointAt(u, P);
    for (let j = 0; j < rad; j++) {
      const a = (j / rad) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      pos.push(P.x + r * (c * fr.normals[i].x + s * fr.binormals[i].x), P.y + r * (c * fr.normals[i].y + s * fr.binormals[i].y), P.z + r * (c * fr.normals[i].z + s * fr.binormals[i].z));
    }
  }
  for (let i = 0; i < tub; i++) for (let j = 0; j < rad; j++) { const a = i * rad + j, b = i * rad + (j + 1) % rad, c = (i + 1) * rad + j, d = (i + 1) * rad + (j + 1) % rad; idx.push(a, c, b, b, c, d); }
  const tip = pos.length / 3; curve.getPointAt(1, P); pos.push(P.x, P.y, P.z);
  for (let j = 0; j < rad; j++) idx.push(tub * rad + j, tip, tub * rad + (j + 1) % rad);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
