// Shared kit for robot art options 04-06 (hover pod, cel mech, crystal golem). Everything is generated in code.
// A robot = ONE skinned, merged mesh per layer (body / glow / fx / outline), flat rigid bones (parts bound 100% to one bone), so 2-4 draw calls.
// Geometry + palettes are cached per (class, skin, team, quality); materials are shared except the glow clone (pulse brightness).
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { skinById } from '../../shared/skins.js';

export const TIME = { value: 0 };
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const wrapPi = (a) => { a %= 6.283185307; if (a > 3.14159265) a -= 6.283185307; else if (a < -3.14159265) a += 6.283185307; return a; };
export const sstep = (a, b, v) => { const x = clamp((v - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const TAU = Math.PI * 2;

// ---------- springs (semi-implicit, substepped: stable at any frame rate) ----------
export class Spr {
  constructor(v = 0, f = 14, z = 0.55) { this.v = v; this.d = 0; this.f = f; this.z = z; }
  step(dt, target) {
    const k = this.f * this.f, c = 2 * this.z * this.f; let n = Math.ceil(dt / 0.01); if (n > 8) n = 8; if (n < 1) n = 1; const h = dt / n;
    for (let i = 0; i < n; i++) { this.d += (k * (target - this.v) - c * this.d) * h; this.v += this.d * h; }
    return this.v;
  }
  kick(x) { this.d += x; }
}
export class Spr3 {
  constructor(f = 12, z = 0.5) { this.x = 0; this.y = 0; this.z = 0; this.dx = 0; this.dy = 0; this.dz = 0; this.f = f; this.zeta = z; }
  step(dt, tx, ty, tz) {
    const k = this.f * this.f, c = 2 * this.zeta * this.f; let n = Math.ceil(dt / 0.01); if (n > 8) n = 8; if (n < 1) n = 1; const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.dx += (k * (tx - this.x) - c * this.dx) * h; this.dy += (k * (ty - this.y) - c * this.dy) * h; this.dz += (k * (tz - this.z) - c * this.dz) * h;
      this.x += this.dx * h; this.y += this.dy * h; this.z += this.dz * h;
    }
  }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; this.dx = this.dy = this.dz = 0; }
}

// ---------- palettes: the BODY is always the team colour family; skins change finish / pattern / trim / hat ----------
const sc = (h, s, l) => new THREE.Color().setHSL(((h % 1) + 1) % 1, clamp(s, 0, 1), clamp(l, 0, 1), THREE.SRGBColorSpace);
const _hsl = {};
export function skinIdOf(skin) { if (skin && typeof skin === 'object') return skin.id | 0; return (skin | 0) || 0; }
export function palette(teamHex, skin) {
  const sk = skinById(skinIdOf(skin)), id = sk.id, tc = new THREE.Color(teamHex); tc.getHSL(_hsl, THREE.SRGBColorSpace);
  const h = _hsl.h, s = clamp(_hsl.s, 0.75, 1);
  const p = {
    id, hat: sk.hat, team: tc.clone(), h,
    base: sc(h, s, 0.52), mid: sc(h, s * 0.9, 0.40), dark: sc(h, s * 0.7, 0.24), deep: sc(h, 0.55, 0.11), light: sc(h, 0.8, 0.82), white: sc(h, 0.45, 0.95),
    glow: sc(h, 1, 0.62), eye: sc(h, 1, 0.9), trim: null, metal: 0.25, rough: 0.42, env: 1, pattern: 0, rim: 0, glowK: 1, finish: 'matte', name: sk.name,
  };
  p.trim = sk.trim ? new THREE.Color(sk.trim) : null;
  switch (id) {
    case 1: p.finish = 'chrome'; p.base = sc(h, s * 0.6, 0.6); p.mid = sc(h, s * 0.55, 0.45); p.metal = 1; p.rough = 0.1; p.env = 1.5; p.light = sc(h, 0.4, 0.93); break;
    case 2: p.finish = 'carbon'; p.base = sc(h, s * 0.7, 0.17); p.mid = sc(h, s * 0.7, 0.11); p.dark = sc(h, s * 0.6, 0.06); p.light = sc(h, 1, 0.45); p.metal = 0.55; p.rough = 0.32; p.pattern = 1; p.trim = sc(h, 1, 0.58); break;
    case 3: p.finish = 'champion'; p.metal = 0.5; p.rough = 0.3; p.pattern = 2; break;
    case 4: p.finish = 'frost'; p.base = sc(h, s * 0.75, 0.8); p.mid = sc(h, s * 0.6, 0.66); p.dark = sc(h, s * 0.5, 0.5); p.light = sc(h, 0.4, 0.97); p.rough = 0.5; p.metal = 0.05; p.trim = sc(h, 0.2, 1); p.rim = 0.35; break;
    case 5: p.finish = 'neon'; p.base = sc(h, s * 0.6, 0.065); p.mid = sc(h, s * 0.6, 0.045); p.dark = sc(h, s * 0.5, 0.03); p.light = sc(h, 1, 0.5); p.rough = 0.25; p.metal = 0.6; p.rim = 2.2; p.glowK = 1.5; break;
    case 6: p.finish = 'ember'; p.base = sc(h, 0.25, 0.11); p.mid = sc(h, 0.25, 0.07); p.dark = sc(h, 0.2, 0.04); p.light = sc(h, 0.5, 0.25); p.rough = 0.75; p.metal = 0.1; p.pattern = 3; p.rim = 0.3; break;
    case 7: p.finish = 'holo'; p.base = sc(h, 0.8, 0.6); p.mid = sc(h, 0.8, 0.45); p.metal = 0.85; p.rough = 0.18; p.pattern = 4; p.env = 1.4; break;
    default: break;
  }
  return p;
}
const _h = {};
export function shade(c, dl, ds = 0) { c.getHSL(_h, THREE.SRGBColorSpace); c.setHSL(_h.h, clamp(_h.s + ds, 0, 1), clamp(_h.l + dl, 0, 1), THREE.SRGBColorSpace); return c; }
export function role(pal, r) {
  if (r && r.isColor) return r;
  if (r === 'trim') return pal.trim || pal.light;
  return pal[r] || pal.base;
}

// ---------- procedural primitives (all return plain BufferGeometry; Mesher converts to non-indexed) ----------
const segs = (q, a, b, c) => (q <= 0 ? a : q === 1 ? b : c);
export const G = {
  sph: (r, w = 12, h = 9) => new THREE.SphereGeometry(r, w, h),
  // superellipsoid: e=1 sphere, ~0.5 soft box, ~0.3 hard-ish box. Smooth normals, few triangles.
  sq(rx, ry, rz, e1 = 0.5, e2 = 0.5, ws = 14, hs = 10) {
    const pos = [], idx = [], sp = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
    for (let j = 0; j <= hs; j++) {
      const th = -Math.PI / 2 + Math.PI * j / hs, ct = Math.cos(th), st = Math.sin(th);
      for (let i = 0; i <= ws; i++) { const ph = -Math.PI + TAU * i / ws; pos.push(rx * sp(ct, e1) * sp(Math.cos(ph), e2), ry * sp(st, e1), rz * sp(ct, e1) * sp(Math.sin(ph), e2)); }
    }
    for (let j = 0; j < hs; j++) for (let i = 0; i < ws; i++) { const a = j * (ws + 1) + i, b = a + 1, c = a + ws + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    g = mergeVertices(g, 1e-5); g.computeVertexNormals(); return g;
  },
  cyl: (rt, rb, h, s = 12) => new THREE.CylinderGeometry(rt, rb, h, s, 1),
  cap: (r, len, cs = 4, rs = 10) => new THREE.CapsuleGeometry(r, len, cs, rs),
  tor: (R, r, ts = 8, rs = 24) => new THREE.TorusGeometry(R, r, ts, rs),
  cone: (r, h, s = 8) => new THREE.ConeGeometry(r, h, s, 1),
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  oct: (r) => new THREE.OctahedronGeometry(r, 0),
  ico: (r) => new THREE.IcosahedronGeometry(r, 0),
  // bipyramid (gem): n-gon girdle at y=0, apex up ht / down hb; use with flat:true
  bip(r, n, ht, hb, rot = 0) {
    const p = [], ring = [];
    for (let i = 0; i < n; i++) { const a = rot + TAU * i / n; ring.push([Math.cos(a) * r, 0, Math.sin(a) * r]); }
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n];
      if (ht > 0) p.push(0, ht, 0, ...b, ...a);
      if (hb > 0) p.push(0, -hb, 0, ...a, ...b);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
  },
  // soft radial ring (additive fx): inner/outer radius with per-edge alpha, in the XZ plane
  halo(ri, ro, ai, ao, n = 28) {
    const p = [], c = [];
    for (let i = 0; i < n; i++) {
      const a0 = TAU * i / n, a1 = TAU * (i + 1) / n, v = (r, a) => [Math.cos(a) * r, 0, Math.sin(a) * r];
      const A = v(ri, a0), B = v(ro, a0), C = v(ri, a1), D = v(ro, a1);
      p.push(...A, ...C, ...B, ...B, ...C, ...D);
      c.push(1, 1, 1, ai, 1, 1, 1, ai, 1, 1, 1, ao, 1, 1, 1, ao, 1, 1, 1, ai, 1, 1, 1, ao);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4)); return g;
  },
  // streak: tapered fan triangle pair in the XY plane (additive fx), tip at +z... built along +z with width w
  streak(len, w) {
    const p = [0, 0, 0, w, 0, -len, -w, 0, -len], c = [1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 0];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4)); return g;
  },
};
export { segs };

// ---------- Mesher: collects parts per layer, merges them into one geometry per layer ----------
const _M = new THREE.Matrix4(), _Q = new THREE.Quaternion(), _E = new THREE.Euler(), _P = new THREE.Vector3(), _S = new THREE.Vector3(), _C = new THREE.Color();
const jit3 = (n) => { const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
export class Mesher {
  constructor(pal, q) { this.pal = pal; this.q = q; this.defs = []; this.idx = {}; this.layers = {}; }
  bone(name, x, y, z, parent = null) { this.idx[name] = this.defs.length; this.defs.push({ name, p: [x, y, z], parent }); return name; }
  // o: p [x,y,z], r [rx,ry,rz], s number|[sx,sy,sz], c role|Color, ao (bottom darkening 0..1), flat (faceted), a (fx alpha)
  add(layer, geo, bone, o = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv'); if (g.attributes.uv1) g.deleteAttribute('uv1');
    if (o.flat) { g.deleteAttribute('normal'); g.computeVertexNormals(); }
    const p = o.p || [0, 0, 0], r = o.r || [0, 0, 0], s = typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s || [1, 1, 1];
    g.computeBoundingBox(); const y0 = g.boundingBox.min.y, y1 = g.boundingBox.max.y, hh = Math.max(1e-5, y1 - y0);
    _M.compose(_P.set(p[0], p[1], p[2]), _Q.setFromEuler(_E.set(r[0], r[1], r[2])), _S.set(s[0], s[1], s[2]));
    const n = g.attributes.position.count, pos = g.attributes.position, col = this.pal && layer !== 'fx' ? role(this.pal, o.c || 'base') : role(this.pal, o.c || 'white');
    const ao = o.ao ?? (layer === 'body' ? 0.3 : 0), ca = layer === 'fx' ? 4 : 3, cArr = new Float32Array(n * ca), src = g.attributes.color, js = (this.jc = (this.jc || 0) + 1) * 17.31;
    for (let i = 0; i < n; i++) {
      const k = 1 - ao * (1 - (pos.getY(i) - y0) / hh), jt = o.flat ? 1 + (o.jit ?? 0.13) * (jit3(((i / 3) | 0) + js) - 0.5) * 2 : 1;
      let cr = col.r * k * jt, cg = col.g * k * jt, cb = col.b * k * jt, al = o.a ?? 1;
      if (src) { cr *= src.getX(i); cg *= src.getY(i); cb *= src.getZ(i); if (src.itemSize === 4) al *= src.getW(i); }
      cArr[i * ca] = cr; cArr[i * ca + 1] = cg; cArr[i * ca + 2] = cb; if (ca === 4) cArr[i * ca + 3] = al;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cArr, ca));
    g.applyMatrix4(_M);
    if (o.split) {
      const [sy, r2, soft = 0.03] = o.split, c2 = role(this.pal, r2), pp = g.attributes.position, cc = g.attributes.color;
      for (let i = 0; i < n; i++) {
        const x = Math.min(1, Math.max(0, (sy - pp.getY(i)) / (2 * soft) + 0.5)), w = x * x * (3 - 2 * x), k = (cc.array[i * ca] + cc.array[i * ca + 1] + cc.array[i * ca + 2]) / (col.r + col.g + col.b + 1e-5);
        cc.array[i * ca] += (c2.r * k - cc.array[i * ca]) * w; cc.array[i * ca + 1] += (c2.g * k - cc.array[i * ca + 1]) * w; cc.array[i * ca + 2] += (c2.b * k - cc.array[i * ca + 2]) * w;
      }
    }
    const bi = this.idx[bone]; if (bi === undefined) throw new Error('unknown bone ' + bone);
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    (this.layers[layer] ||= []).push(g); return this;
  }
  // mirrored twin across the YZ plane (geometry must be symmetric about its own axes)
  pair(layer, geo, boneL, boneR, o = {}) {
    this.add(layer, geo, boneL, o); const p = o.p || [0, 0, 0], r = o.r || [0, 0, 0];
    this.add(layer, geo, boneR, { ...o, p: [-p[0], p[1], p[2]], r: [r[0], -r[1], -r[2]] }); return this;
  }
  finish() {
    const out = {};
    for (const k in this.layers) { const g = mergeGeometries(this.layers[k], false); g.computeBoundingSphere(); out[k] = g; for (const x of this.layers[k]) x.dispose(); }
    return out;
  }
}
// smoothed copy of a geometry for inverted-hull outlines: normals averaged across coincident vertices of the same bone
export function smoothHull(src) {
  const g = src.clone(), pos = g.attributes.position, nor = g.attributes.normal, si = g.attributes.skinIndex, n = pos.count, map = new Map(), key = (i) => `${Math.round(pos.getX(i) * 1500)},${Math.round(pos.getY(i) * 1500)},${Math.round(pos.getZ(i) * 1500)},${si.getX(i)}`;
  for (let i = 0; i < n; i++) { const k = key(i); let a = map.get(k); if (!a) map.set(k, (a = [0, 0, 0])); a[0] += nor.getX(i); a[1] += nor.getY(i); a[2] += nor.getZ(i); }
  for (let i = 0; i < n; i++) { const a = map.get(key(i)), l = Math.hypot(a[0], a[1], a[2]) || 1; nor.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
  g.deleteAttribute('color'); return g;
}

// ---------- hats (skin accessory) + dizzy stars ----------
export function addHat(m, parent, cx, top, cz, r) {
  const pal = m.pal, hat = pal.hat; if (!hat || hat === 'none') return;
  const q = m.q; m.bone('hat', cx, top, cz, parent);
  const T = pal.trim || pal.light;
  switch (hat) {
    case 'visor': m.add('body', G.sq(r * 0.95, r * 0.1, r * 0.85, 0.5, 0.5, 14, 6), 'hat', { p: [cx, top - r * 0.12, cz + r * 0.32], r: [-0.22, 0, 0], c: 'deep' }).add('glow', G.box(r * 1.5, r * 0.05, r * 0.05), 'hat', { p: [cx, top - r * 0.2, cz + r * 1.08], r: [-0.22, 0, 0], c: 'glow' }); break;
    case 'crown': {
      m.add('body', G.cyl(r * 0.5, r * 0.56, r * 0.2, 14), 'hat', { p: [cx, top + r * 0.1, cz], c: T, ao: 0.2 });
      for (let i = 0; i < 5; i++) { const a = TAU * i / 5; m.add('body', G.cone(r * 0.12, r * 0.42, 6), 'hat', { p: [cx + Math.sin(a) * r * 0.5, top + r * 0.4, cz + Math.cos(a) * r * 0.5], c: T, ao: 0.15 }); }
      m.add('glow', G.sph(r * 0.09, 6, 5), 'hat', { p: [cx, top + r * 0.12, cz + r * 0.57], c: 'eye' }); break;
    }
    case 'antenna':
      m.add('body', G.cyl(r * 0.035, r * 0.05, r * 0.8, 6), 'hat', { p: [cx + r * 0.06, top + r * 0.35, cz], r: [0, 0, -0.14], c: 'white', ao: 0.1 }).add('glow', G.sph(r * 0.13, 8, 6), 'hat', { p: [cx + r * 0.16, top + r * 0.76, cz], c: 'eye' }); break;
    case 'halo': m.add('glow', G.tor(r * 0.78, r * 0.055, 6, 28), 'hat', { p: [cx, top + r * 0.52, cz], r: [Math.PI / 2, 0, 0], c: 'glow' }); break;
    case 'horns': for (const sgn of [-1, 1]) {
      m.add('body', G.cone(r * 0.17, r * 0.62, 7), 'hat', { p: [cx + sgn * r * 0.56, top + r * 0.06, cz - r * 0.05], r: [-0.25, 0, -sgn * 0.7], c: 'dark', ao: 0.2 });
      m.add('glow', G.cone(r * 0.085, r * 0.3, 6), 'hat', { p: [cx + sgn * r * 0.78, top + r * 0.3, cz - r * 0.1], r: [-0.25, 0, -sgn * 0.7], c: 'glow' });
    } break;
    default: break;
  }
}
export function animHat(B, hat, t, nod = 0, lag = 0) {
  const b = B.hat; if (!b) return;
  if (hat === 'halo') { b.position.y = b.userData.ry + Math.sin(t * 2.2) * 0.012; b.rotation.set(0.14 * Math.sin(t * 1.3), t * 1.6, 0.14 * Math.cos(t * 1.1)); }
  else b.rotation.set(-nod * 0.4, 0, lag * 0.4);
}
export function addStars(m, cx, cy, cz) {
  for (let i = 0; i < 3; i++) { m.bone('star' + i, cx, cy, cz); m.add('glow', G.oct(0.034), 'star' + i, { p: [cx, cy, cz], c: 'eye', ao: 0 }); }
}
export function animStars(B, w, t, cx, cy, cz, R) {
  for (let i = 0; i < 3; i++) {
    const b = B['star' + i], a = t * 5 + i * 2.094, r = R * (0.9 + 0.1 * Math.sin(t * 3 + i));
    b.position.set(b.userData.rx + Math.cos(a) * r, b.userData.ry + Math.sin(a * 1.7 + i) * 0.03, b.userData.rz + Math.sin(a) * r * 0.9);
    b.rotation.set(t * 4 + i, t * 3, 0); const s = w > 0.02 ? w : 0.0001; b.scale.set(s, s, s);
  }
}

// ---------- materials ----------
const GL_PAT = (pal, std) => {
  let s = 'vec3 aN = abs(vObjN); vec2 pq = aN.z > max(aN.x, aN.y) ? vObj.xy : (aN.x > aN.y ? vObj.zy : vObj.xz);\n';
  s += 'float fres = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.4);\n';
  if (pal.rim) s += 'totalEmissiveRadiance += uTeam * fres * uRim;\n';
  switch (pal.pattern) {
    case 1: s += `vec2 q = pq * 20.0; vec2 c = floor(q), f = fract(q); float strand = mod(c.x + c.y, 2.0) < 0.5 ? sin(f.y * 3.14159) : sin(f.x * 3.14159);
      diffuseColor.rgb *= mix(0.35, 1.5, strand); ${std ? 'roughnessFactor = mix(0.55, 0.2, strand);' : ''} totalEmissiveRadiance += uTrim * (0.01 + 0.035 * strand);`; break;
    case 2: s += `float cv = fract(pq.y * 15.0 + abs(pq.x) * 9.0); float tl = smoothstep(0.0, 0.05, cv) * (1.0 - smoothstep(0.1, 0.16, cv));
      diffuseColor.rgb = mix(diffuseColor.rgb * 0.92, uTrim, tl); ${std ? 'metalnessFactor = mix(metalnessFactor, 1.0, tl); roughnessFactor = mix(roughnessFactor, 0.22, tl);' : ''}`; break;
    case 3: s += `vec3 sp = vObj * 11.0; float n = nz(sp) * 0.62 + nz(sp * 2.3 + 7.0) * 0.38; float ck = 1.0 - smoothstep(0.0, 0.03, abs(n - 0.5)); float ck2 = (1.0 - smoothstep(0.0, 0.05, abs(nz(sp * 0.5 + 3.1) - 0.5))) * 0.5;
      float heat = max(ck, ck2); float pulse = 0.65 + 0.35 * sin(uTime * 2.4 + n * 7.0 + vObj.y * 6.0); diffuseColor.rgb *= 0.8 + 0.5 * n;
      totalEmissiveRadiance += uTeam * heat * (1.5 + 1.6 * pulse);`; break;
    case 4: s += `float ha = sin(fres * 4.0 + vObj.y * 6.0 + vObj.x * 3.0 + uTime * 0.9) * 0.75; float cs = cos(ha), sn = sin(ha);
      mat3 hm = mat3(0.299 + 0.701 * cs + 0.168 * sn, 0.587 - 0.587 * cs + 0.330 * sn, 0.114 - 0.114 * cs - 0.497 * sn, 0.299 - 0.299 * cs - 0.328 * sn, 0.587 + 0.413 * cs + 0.035 * sn, 0.114 - 0.114 * cs + 0.292 * sn, 0.299 - 0.300 * cs + 1.250 * sn, 0.587 - 0.588 * cs - 1.050 * sn, 0.114 + 0.886 * cs - 0.203 * sn);
      diffuseColor.rgb = clamp(diffuseColor.rgb * hm, 0.0, 1.0); totalEmissiveRadiance += clamp(uTeam * hm, 0.0, 1.0) * fres * 0.5;`; break;
    default: break;
  }
  return s;
};
const GL_NOISE = 'float nh(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }\nfloat nz(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(nh(i), nh(i + vec3(1,0,0)), f.x), mix(nh(i + vec3(0,1,0)), nh(i + vec3(1,1,0)), f.x), f.y), mix(mix(nh(i + vec3(0,0,1)), nh(i + vec3(1,0,1)), f.x), mix(nh(i + vec3(0,1,1)), nh(i + vec3(1,1,1)), f.x), f.y), f.z); }\n';
export function patchBody(mat, pal, std, extra = '') {
  const key = `bp${pal.id}${std ? 's' : 't'}${extra.length}`;
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = TIME; sh.uniforms.uTeam = { value: pal.team }; sh.uniforms.uTrim = { value: pal.trim || pal.light }; sh.uniforms.uRim = { value: pal.rim };
    sh.vertexShader = 'varying vec3 vObj; varying vec3 vObjN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vObjN = normal;');
    sh.fragmentShader = 'varying vec3 vObj; varying vec3 vObjN; uniform float uTime; uniform vec3 uTeam, uTrim; uniform float uRim;\n' + GL_NOISE + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + GL_PAT(pal, std) + extra);
  };
  return mat;
}
const MATS = new Map();
export function cached(key, fn) { let v = MATS.get(key); if (!v) MATS.set(key, (v = fn())); return v; }
export function stdBody(pal, extra = '') {
  return cached(`std|${pal.id}|${pal.team.getHexString()}|${extra.length}`, () => patchBody(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: pal.rough, metalness: pal.metal, envMapIntensity: pal.env, flatShading: false }), pal, true, extra));
}
export function glowMatClone(pal) {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true }); m.color.setScalar(1.35 * pal.glowK); return m;
}
export function fxMat() {
  return cached('fx', () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
}

// ---------- shared animation signals ----------
export class Mood {
  constructor() {
    this.spd = 0; this.dash = 0; this.jet = 0; this.stun = 0; this.wind = 0; this.hold = 0; this.cel = 0; this.lose = 0; this.catchW = 0; this.charge = 0;
    this.relK = new Spr(0, 20, 0.32); this.catK = new Spr(0, 22, 0.3); this.yaw = new Spr(0, 15, 0.85); this.yawT = 0; this.bank = 0; this.aimRel = 0;
    this.prevWind = 0; this.prevCatch = false; this.relS = 0; this.t = 0; this.ph = 0; this.first = true;
  }
  update(dt, t, s) {
    const pose = s.pose, k = (r) => 1 - Math.exp(-r * dt);
    let spT = clamp(s.speed01 || 0, 0, 1); if (pose === 'run' && spT < 0.05) spT = 0.75;
    const dashT = s.dashing || pose === 'dash' ? 1 : 0, jetT = s.jetting || pose === 'jet' ? 1 : 0, stunT = s.stunned || pose === 'stun' ? 1 : 0;
    const wT = s.winding || pose === 'throw' ? clamp(s.charge01 > 0 ? s.charge01 : 0.65, 0.12, 1) : 0, celT = s.celebrate || pose === 'celebrate' ? 1 : 0, loseT = s.lose || pose === 'lose' ? 1 : 0;
    this.spd += (spT - this.spd) * k(8); this.dash += (dashT - this.dash) * k(18); this.jet += (jetT - this.jet) * k(9); this.stun += (stunT - this.stun) * k(14);
    this.wind += (wT - this.wind) * k(13); this.cel += (celT - this.cel) * k(7); this.lose += (loseT - this.lose) * k(4.5); this.hold += ((s.holding ? 1 : 0) - this.hold) * k(10);
    this.catchW += ((pose === 'catch' ? 1 : 0) - this.catchW) * k(16);
    if (this.prevWind > 0.2 && wT === 0) { this.relK.kick(7 + 9 * this.prevWind); this.relS = this.prevWind; }
    this.prevWind = wT;
    const cp = pose === 'catch'; if (cp && !this.prevCatch) this.catK.kick(14); this.prevCatch = cp;
    this.relK.step(dt, 0); this.catK.step(dt, 0);
    if (typeof s.face === 'number') { if (this.first) { this.yawT = s.face; this.yaw.v = s.face; } this.yawT += wrapPi(s.face - this.yawT); }
    this.first = false;
    this.yaw.step(dt, this.yawT); this.bank += (clamp(this.yaw.d * 0.05, -0.45, 0.45) - this.bank) * k(10);
    this.aimRel += ((typeof s.aim === 'number' ? clamp(wrapPi(s.aim - this.yaw.v), -0.8, 0.8) : 0) - this.aimRel) * k(9);
    this.t = t; this.ph += dt * (1.2 + this.spd * 6.5 + this.dash * 3);
  }
}

// ---------- rig assembly + the generic option factory ----------
export function instantiate(defs, geos, mats, dummies = []) {
  const rig = new THREE.Group(), bones = [], B = {}, idx = {};
  defs.forEach((d, i) => {
    const b = new THREE.Bone(); b.name = d.name; idx[d.name] = i;
    const pp = d.parent ? defs[idx[d.parent]].p : [0, 0, 0];
    b.position.set(d.p[0] - pp[0], d.p[1] - pp[1], d.p[2] - pp[2]);
    b.userData.rx = b.position.x; b.userData.ry = b.position.y; b.userData.rz = b.position.z;
    (d.parent ? B[d.parent] : rig).add(b); B[d.name] = b; bones.push(b);
  });
  rig.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones), meshes = {};
  for (const k in geos) {
    const m = new THREE.SkinnedMesh(geos[k], mats[k]); m.frustumCulled = false; m.name = k; rig.add(m); m.updateMatrixWorld(true); m.bind(skeleton); meshes[k] = m;
  }
  for (const n of dummies) if (!B[n]) { const b = new THREE.Bone(); b.userData.rx = b.userData.ry = b.userData.rz = 0; B[n] = b; }
  return { rig, B, skeleton, meshes };
}
// place a bone: rest position + offset, euler rotation, scale (all optional)
export function put(b, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  const u = b.userData; b.position.set(u.rx + x, u.ry + y, u.rz + z); b.rotation.set(rx, ry, rz); b.scale.set(sx, sy, sz);
}
const GEO = new Map();
export function makeOption(def) {
  return function build({ cls = 0, skin = 0, team = '#39e6ff', quality = 2 } = {}) {
    cls = clamp(cls | 0, 0, 6); quality = clamp(quality | 0, 0, 2);
    const pal = palette(team, skin); if (def.tune) def.tune(pal);
    const key = `${def.id}|${cls}|${pal.id}|${pal.team.getHexString()}|${quality}`;
    let pk = GEO.get(key);
    if (!pk) {
      const m = new Mesher(pal, quality); def.parts(m, { cls, pal, q: quality });
      const geos = m.finish(); if (def.outline) geos.outline = smoothHull(geos.body);
      pk = { defs: m.defs, geos, layout: m.layout }; GEO.set(key, pk);
    }
    const mats = def.mats(pal); const glow = glowMatClone(pal); mats.glow = glow;
    const inst = instantiate(pk.defs, pk.geos, mats, def.dummies || []);
    const root = new THREE.Group(); root.name = def.id; root.add(inst.rig);
    const mood = new Mood(), ctx = { cls, pal, q: quality, B: inst.B, rig: inst.rig, mood, glow, meshes: inst.meshes, S: null, gk: 1, hat: pal.hat };
    ctx.S = def.init ? def.init(ctx) : null;
    if (def.outline && inst.meshes.outline) { const o = inst.meshes.outline; o.onBeforeRender = def.outline.onBeforeRender || null; }
    let t0 = 0;
    return {
      root,
      update(dt, t, state = {}) {
        dt = clamp(dt || 0, 0, 0.05); if (dt <= 0) dt = 1e-4; t = t ?? (t0 += dt); TIME.value = t; mood.update(dt, t, state);
        inst.rig.rotation.y = mood.yaw.v; def.animate(ctx, dt, t, state);
        glow.color.setScalar(1.35 * pal.glowK * ctx.gk);
      },
      dispose() { inst.skeleton.dispose(); glow.dispose(); root.removeFromParent(); },
    };
  };
}
