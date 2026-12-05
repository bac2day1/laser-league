// Skeleton definition + part batching for the new hard-surface robot.
// The robot is modelled directly in world units in its rest pose (feet at y = 0, ~8.6 tall, facing +Z, robot-left = +X). Bones have translation-only rest transforms,
// so a bone's local rotation axes are the world axes. Every part is merged into ONE geometry with per-vertex bone indices/weights (one draw call per robot).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { tileRect, styleVariants } from './robottex3d.js';

// [name, parent, x, y, z] in world rest position. L = +x, R = -x (mirrored automatically).
const SYM = (n, parent, x, y, z) => [[n + 'L', parent + (parent === 'chest' || parent === 'pelvis' ? '' : 'L'), x, y, z], [n + 'R', parent + (parent === 'chest' || parent === 'pelvis' ? '' : 'R'), -x, y, z]];
export const BONES = [
  ['root', null, 0, 0, 0], ['pelvis', 'root', 0, 3.95, 0], ['spine1', 'pelvis', 0, 4.5, 0], ['spine2', 'spine1', 0, 5.2, 0], ['chest', 'spine2', 0, 5.85, 0],
  ['neck', 'chest', 0, 6.95, 0], ['head', 'neck', 0, 7.3, 0], ['antA', 'head', -0.5, 8.4, -0.25], ['antB', 'antA', -0.55, 8.95, -0.3],
  ...SYM('clav', 'chest', 0.45, 6.7, 0), ['paulL', 'clavL', 1.7, 6.6, 0], ['paulR', 'clavR', -1.7, 6.6, 0], ['uarmL', 'clavL', 1.7, 6.45, 0], ['uarmR', 'clavR', -1.7, 6.45, 0],
  ['farmL', 'uarmL', 1.78, 5.0, 0.05], ['farmR', 'uarmR', -1.78, 5.0, 0.05], ['handL', 'farmL', 1.8, 3.55, 0.12], ['handR', 'farmR', -1.8, 3.55, 0.12],
  ['finAL', 'handL', 1.9, 3.25, 0.3], ['finAR', 'handR', -1.9, 3.25, 0.3], ['finBL', 'handL', 1.9, 3.25, -0.02], ['finBR', 'handR', -1.9, 3.25, -0.02],
  ['thumbL', 'handL', 1.5, 3.4, 0.18], ['thumbR', 'handR', -1.5, 3.4, 0.18],
  ['thighL', 'pelvis', 0.8, 3.75, 0], ['thighR', 'pelvis', -0.8, 3.75, 0], ['shinL', 'thighL', 0.8, 2.1, 0], ['shinR', 'thighR', -0.8, 2.1, 0],
  ['footL', 'shinL', 0.8, 0.7, 0], ['footR', 'shinR', -0.8, 0.7, 0], ['toeL', 'footL', 0.8, 0.28, 0.65], ['toeR', 'footR', -0.8, 0.28, 0.65],
  ['pack', 'chest', 0, 6.2, -0.95], ['cab1', 'pelvis', 0, 4.2, -0.78], ['cab2', 'cab1', 0, 3.5, -0.95],
];
export const BONE_INDEX = {}; BONES.forEach((b, i) => { BONE_INDEX[b[0]] = i; });
export const NB = BONES.length;

// A fresh skeleton for one robot (bones are children of `rootParent`; rest world positions as listed).
export function makeBones() {
  const bones = BONES.map((b) => { const o = new THREE.Bone(); o.name = b[0]; return o; });
  BONES.forEach((b, i) => { if (b[1]) { const p = BONES[BONE_INDEX[b[1]]]; bones[i].position.set(b[2] - p[2], b[3] - p[3], b[4] - p[4]); bones[BONE_INDEX[b[1]]].add(bones[i]); } else bones[i].position.set(b[2], b[3], b[4]); });
  return bones;
}

const sstep = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
const _m = new THREE.Matrix4(), _n = new THREE.Matrix3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);

export class PartBag {
  constructor(lod = 0) { this.lod = lod; this.pos = []; this.nor = []; this.uv = []; this.si = []; this.sw = []; this.col = []; this.idx = []; this.n = 0; this.auto = {}; this.tag = []; }
  seg(n) { return this.lod ? Math.max(5, Math.ceil(n * 0.5)) : n; }
  rbox(w, h, d, r = 0.1, hi = 0) { return new RoundedBoxGeometry(w, h, d, hi && !this.lod ? 2 : 1, Math.min(r, w * 0.49, h * 0.49, d * 0.49)); }
  cyl(rt, rb, h, seg = 14, open = false) { return new THREE.CylinderGeometry(rt, rb, h, this.seg(seg), 1, open); }
  sph(r, seg = 14) { return new THREE.SphereGeometry(r, this.seg(seg), Math.max(4, Math.ceil(this.seg(seg) * 0.7))); }
  tor(R, r, seg = 20) { return new THREE.TorusGeometry(R, r, this.lod ? 4 : 6, this.seg(seg)); }
  cap(r, len, seg = 10) { return new THREE.CapsuleGeometry(r, len, this.lod ? 2 : 4, this.seg(seg)); }

  // o: bone | blend {a,b,axis,from,to} | wfn(x,y,z,out); pos, rot ([x,y,z] euler), scl; style, v (tile variant); k (vertex tint); taper [topX, topZ]; detail (skipped at lod 1); tag (skin-specific group id)
  add(geo, o) {
    if (o.detail && this.lod) { geo.dispose(); return this; }
    const g = geo.index ? geo : null, pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv, n = pos.count;
    if (o.taper) { geo.computeBoundingBox(); const bb = geo.boundingBox, hh = bb.max.y - bb.min.y || 1; for (let i = 0; i < n; i++) { const t = (pos.getY(i) - bb.min.y) / hh; pos.setX(i, pos.getX(i) * (1 + (o.taper[0] - 1) * t)); pos.setZ(i, pos.getZ(i) * (1 + (o.taper[1] - 1) * t)); } }
    if (o.uvn && uv) { let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (let i = 0; i < n; i++) { u0 = Math.min(u0, uv.getX(i)); u1 = Math.max(u1, uv.getX(i)); v0 = Math.min(v0, uv.getY(i)); v1 = Math.max(v1, uv.getY(i)); } for (let i = 0; i < n; i++) uv.setXY(i, (uv.getX(i) - u0) / (u1 - u0 || 1), (uv.getY(i) - v0) / (v1 - v0 || 1)); }
    if (o.quat) _q.copy(o.quat); else { _e.set(...(o.rot || [0, 0, 0])); _q.setFromEuler(_e); }
    _m.compose(_v.set(...(o.pos || [0, 0, 0])), _q, o.scl ? _s.set(...o.scl) : _s.set(1, 1, 1)); _n.getNormalMatrix(_m);
    const style = o.style || 'paint', variant = o.v !== undefined ? o.v : (this.auto[style] = (this.auto[style] || 0) + 7) % styleVariants(style), tr = tileRect(style, variant), k = o.k === undefined ? 1 : o.k, kc = typeof k === 'number' ? [k, k, k] : k;
    const base = this.n, bi = o.bone ? BONE_INDEX[o.bone] : 0, ia = o.blend ? BONE_INDEX[o.blend.a] : 0, ib = o.blend ? BONE_INDEX[o.blend.b] : 0, tmp = [0, 0, 0, 0];
    const mirror = _m.determinant() < 0;
    for (let i = 0; i < n; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(_m); this.pos.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(nor, i).applyMatrix3(_n).normalize(); this.nor.push(_v.x, _v.y, _v.z);
      this.uv.push(uv ? tr.u0 + uv.getX(i) * tr.du : tr.u0, uv ? tr.v0 + uv.getY(i) * tr.dv : tr.v0);
      this.col.push(kc[0], kc[1], kc[2]);
      const px = this.pos[this.pos.length - 3], py = this.pos[this.pos.length - 2], pz = this.pos[this.pos.length - 1];
      if (o.wfn) { tmp[0] = tmp[1] = tmp[2] = tmp[3] = 0; o.wfn(px, py, pz, tmp); this.si.push(tmp[0], tmp[1], 0, 0); this.sw.push(1 - tmp[2], tmp[2], 0, 0); }
      else if (o.blend) { const w = sstep(((o.blend.axis === 0 ? px : o.blend.axis === 2 ? pz : py) - o.blend.from) / (o.blend.to - o.blend.from)); this.si.push(ia, ib, 0, 0); this.sw.push(1 - w, w, 0, 0); }
      else { this.si.push(bi, 0, 0, 0); this.sw.push(1, 0, 0, 0); }
    }
    if (g) { const ix = geo.index; for (let i = 0; i < ix.count; i += 3) { if (mirror) this.idx.push(base + ix.getX(i), base + ix.getX(i + 2), base + ix.getX(i + 1)); else this.idx.push(base + ix.getX(i), base + ix.getX(i + 1), base + ix.getX(i + 2)); } }
    else for (let i = 0; i < n; i += 3) this.idx.push(base + i, base + i + (mirror ? 2 : 1), base + i + (mirror ? 1 : 2));
    this.n += n; geo.dispose(); return this;
  }
  tris() { return this.idx.length / 3; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere(); g.boundingSphere.radius += 3; g.userData.tris = this.tris();
    return g;
  }
}
