// Shared toolkit for the robot design options (opt01-03 use all of it; other option authors may reuse any part).
//  - SkinBuilder: merge smooth parts into ONE skinned mesh (1 draw call per robot) on a simple bone tree
//  - makeMaterial: one physical material, per-vertex paint/trim/glass/emissive layers, 8 skin looks in shader (body always team colour)
//  - Drive: spring-damped animation parameters from the gallery/game state;  bipedPose: shared procedural biped animation with per-option style
//  - addHat / addClassGear / addJetpack: head accessories and the 7 class add-ons, placed from per-option anchors
import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { skinById } from '../../shared/skins.js';

const PI = Math.PI, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

// ---------------------------------------------------------------- colour helpers
const _hsl = {};
export const tint = (hex, l, s = 1, dh = 0) => { new THREE.Color(hex).getHSL(_hsl, THREE.SRGBColorSpace); return new THREE.Color().setHSL((_hsl.h + dh / 360 + 1) % 1, Math.min(1, _hsl.s * s), l, THREE.SRGBColorSpace); };

// ---------------------------------------------------------------- primitives (smooth shaded, round)
export const G = {
  sph: (r, w = 22, h = 15) => new THREE.SphereGeometry(r, w, h),
  box: (w, h, d, r = 0.02) => roundBox(w, h, d, r),
  cyl: (rt, rb, h, s = 24) => new THREE.CylinderGeometry(rt, rb, h, s, 1),
  tor: (R, r, s = 28) => new THREE.TorusGeometry(R, r, 8, s),
  cap: (r, len, s = 16) => new THREE.CapsuleGeometry(r, len, 5, s),
  // tapered rounded limb from y=0 (radius r0) to y=len (radius r1), hemispherical ends
  limb(r0, r1, len, seg = 20) {
    const pts = [], n = 5; for (let i = 0; i <= n; i++) { const a = (i / n) * PI / 2; pts.push(new THREE.Vector2(Math.sin(a) * r0, -Math.cos(a) * r0)); }
    for (let i = 1; i <= 3; i++) { const t = i / 4; pts.push(new THREE.Vector2(lerp(r0, r1, t), lerp(0, len, t))); }
    for (let i = 0; i <= n; i++) { const a = (i / n) * PI / 2; pts.push(new THREE.Vector2(Math.cos(a) * r1, len + Math.sin(a) * r1)); }
    return new THREE.LatheGeometry(pts, seg);
  },
  lathe: (pts, seg = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg),
  // smooth wedge (fin / blade): outline in x/y, extruded along z with bevel
  wedge(pts, depth = 0.01, bevel = 0.004) { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10 }).translate(0, 0, -depth / 2); },
};
// flat-shaded (faceted) copy of any geometry
export const flat = (g) => { const f = g.index ? g.toNonIndexed() : g; if (f !== g) g.dispose(); f.computeVertexNormals(); return f; };
// chamfered box (hull of the truncated corners): w/h/d bottom size, c = chamfer, tw/td = top scale in x/z (taper)
export function chamfer(w, h, d, c, tw = 1, td = 1) {
  const pts = []; for (const sy of [-1, 1]) { const f = sy > 0 ? 1 : 0, hx = (w * (1 + (tw - 1) * f)) / 2, hz = (d * (1 + (td - 1) * f)) / 2, y = (sy * h) / 2, cc = Math.min(c, hx * 0.9, hz * 0.9, h * 0.45);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) pts.push(new THREE.Vector3(sx * (hx - cc), y, sz * hz), new THREE.Vector3(sx * hx, y, sz * (hz - cc)), new THREE.Vector3(sx * hx, y - sy * cc, sz * hz)); }
  return new ConvexGeometry(pts);
}
export { ConvexGeometry };
function roundBox(w, h, d, r) { // rounded box: clamp each vertex into the inner box and push out by r along the offset (smooth corners)
  const g = new THREE.BoxGeometry(w, h, d, 4, 4, 4), p = g.attributes.position, v = new THREE.Vector3(), q = new THREE.Vector3(), c = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); q.set(clamp(v.x, -c.x, c.x), clamp(v.y, -c.y, c.y), clamp(v.z, -c.z, c.z)); v.sub(q); if (v.lengthSq() > 1e-12) { v.normalize().multiplyScalar(r); v.add(q); } else v.copy(q); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}

// ---------------------------------------------------------------- SkinBuilder
// bones: [[name, parent|null, x, y, z]] in robot rest coordinates (feet at y = 0, facing +z, left = +x)
export const LAYER = {
  paint: { c: [1, 1, 1], mask: 1, rough: 0.2, metal: 0.0, emit: 0 },
  trim: { c: [0.9, 0.9, 0.92], mask: 0.6, rough: 0.22, metal: 0.85, emit: 0 },
  dark: { c: [0.035, 0.04, 0.055], mask: 0, rough: 0.38, metal: 0.55, emit: 0 },
  rubber: { c: [0.03, 0.032, 0.04], mask: 0, rough: 0.8, metal: 0.0, emit: 0 },
  glass: { c: [0.01, 0.014, 0.03], mask: 0, rough: 0.05, metal: 0.1, emit: 0 },
  emit: { c: [0.0, 0.0, 0.0], mask: 0, rough: 0.3, metal: 0.0, emit: 1 },
  white: { c: [0.9, 0.9, 0.92], mask: 0, rough: 0.45, metal: 0.0, emit: 0 },
  soft: { c: [1, 1, 1], mask: 1, rough: 0.4, metal: 0.0, emit: 0 }, // satin team colour (cloth / rubber-ish)
};
const _m = new THREE.Matrix4(), _n = new THREE.Matrix3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
export class SkinBuilder {
  constructor(bones) { this.defs = bones; this.idx = {}; bones.forEach((b, i) => { this.idx[b[0]] = i; }); this.pos = []; this.nor = []; this.col = []; this.pbr = []; this.si = []; this.ix = []; this.n = 0; }
  add(geo, o) {
    const pos = geo.attributes.position, nor = geo.attributes.normal, n = pos.count, bi = this.idx[o.bone] ?? 0, L = LAYER[o.mat || 'paint'];
    _e.set(...(o.rot || [0, 0, 0])); _q.setFromEuler(_e); _m.compose(_v.set(...(o.pos || [0, 0, 0])), _q, o.scl ? _s.set(...o.scl) : _s.set(1, 1, 1)); _n.getNormalMatrix(_m);
    const k = o.k === undefined ? 1 : o.k, cc = o.color ? new THREE.Color(o.color) : null, base = this.n, mirror = _m.determinant() < 0;
    for (let i = 0; i < n; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(_m); this.pos.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(nor, i).applyMatrix3(_n).normalize(); this.nor.push(_v.x, _v.y, _v.z);
      if (cc) this.col.push(cc.r * k, cc.g * k, cc.b * k); else this.col.push(L.c[0] * k, L.c[1] * k, L.c[2] * k);
      this.pbr.push(o.rough ?? L.rough, o.metal ?? L.metal, o.emit ?? L.emit, o.mask ?? L.mask); this.si.push(bi);
    }
    const ix = geo.index; if (ix) for (let i = 0; i < ix.count; i += 3) { if (mirror) this.ix.push(base + ix.getX(i), base + ix.getX(i + 2), base + ix.getX(i + 1)); else this.ix.push(base + ix.getX(i), base + ix.getX(i + 1), base + ix.getX(i + 2)); }
    else for (let i = 0; i < n; i += 3) this.ix.push(base + i, base + i + (mirror ? 2 : 1), base + i + (mirror ? 1 : 2));
    this.n += n; geo.dispose(); return this;
  }
  build(material) {
    const bones = this.defs.map((b) => { const o = new THREE.Bone(); o.name = b[0]; return o; }), map = {};
    this.defs.forEach((b, i) => { map[b[0]] = bones[i]; if (b[1]) { const p = this.defs[this.idx[b[1]]]; bones[i].position.set(b[2] - p[2], b[3] - p[3], b[4] - p[4]); bones[this.idx[b[1]]].add(bones[i]); } else bones[i].position.set(b[2], b[3], b[4]); });
    const g = new THREE.BufferGeometry(), N = this.n;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aPbr', new THREE.Float32BufferAttribute(this.pbr, 4)); g.setAttribute('aRP', new THREE.Float32BufferAttribute(this.pos.slice(), 3));
    const si = new Uint16Array(N * 4), sw = new Float32Array(N * 4); for (let i = 0; i < N; i++) { si[i * 4] = this.si[i]; sw[i * 4] = 1; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setIndex(this.ix);
    const root = new THREE.Group(); root.add(bones[0]); root.updateMatrixWorld(true);
    const skel = new THREE.Skeleton(bones), mesh = new THREE.SkinnedMesh(g, material); mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
    root.add(mesh); mesh.bind(skel, new THREE.Matrix4());
    return { root, mesh, bones: map, skel, tris: this.ix.length / 3 };
  }
}

// ---------------------------------------------------------------- material + skin looks
const HEAD = `uniform float uTime; uniform vec3 uPaint, uTrim, uEmit, uA, uB, uDark, uLight; varying vec3 vRP; varying vec4 vPbr;
float skH(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float skN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(skH(i), skH(i + vec3(1,0,0)), f.x), mix(skH(i + vec3(0,1,0)), skH(i + vec3(1,1,0)), f.x), f.y), mix(mix(skH(i + vec3(0,0,1)), skH(i + vec3(1,0,1)), f.x), mix(skH(i + vec3(0,1,1)), skH(i + vec3(1,1,1)), f.x), f.y), f.z); }
vec2 skPlane(vec3 p) { vec3 an = abs(normalize(cross(dFdx(p), dFdy(p)))); return an.y > max(an.x, an.z) ? p.xz : (an.x > an.z ? p.zy : p.xy); }
`;
const MODES = {
  classic: '',
  chrome: `vec3 rv = reflect(-normalize(vViewPosition), normal); float sky = smoothstep(-0.2, 0.45, rv.y); float strip = smoothstep(0.62, 0.72, sin(rv.x * 4.0 + rv.y * 2.2) * 0.5 + 0.5) * smoothstep(-0.1, 0.3, rv.y);
    float ch = max(tmask, trimm); metalnessFactor = mix(metalnessFactor, 0.95, ch); roughnessFactor = mix(roughnessFactor, 0.1, ch); totalEmissiveRadiance += (mix(uDark, uLight, sky) * (0.4 + 0.9 * sky) + uLight * strip * 0.9) * 0.7 * ch;`,
  carbon: `vec2 q = skPlane(vRP) * 26.0; vec2 c = floor(q), f = fract(q); float chk = mod(c.x + c.y, 2.0); float strand = chk < 0.5 ? sin(f.y * 3.14159) : sin(f.x * 3.14159); float seam = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
    vec3 cw = mix(uDark, uLight, strand * 0.85) * smoothstep(0.0, 0.12, seam); diffuseColor.rgb = mix(diffuseColor.rgb, cw, tmask); roughnessFactor = mix(roughnessFactor, mix(0.45, 0.18, strand), tmask); totalEmissiveRadiance += uEmit * trimm * 0.9;`,
  champion: `vec2 q = skPlane(vRP) * 8.6; float v = q.y * 1.1 + abs(q.x) * 0.55; float cv = fract(v); vec3 cp = diffuseColor.rgb * mix(0.72, 1.08, step(0.5, cv)); float tl = smoothstep(0.0, 0.03, cv) * (1.0 - smoothstep(0.075, 0.105, cv));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(cp, uTrim, tl), tmask); metalnessFactor = mix(metalnessFactor, 1.0, tmask * tl); roughnessFactor = mix(roughnessFactor, 0.22, tmask * tl);`,
  frost: `vec3 sp = vRP * 12.0; float fr = skN(sp) * 0.55 + skN(sp * 2.7) * 0.3 + skN(sp * 6.0) * 0.15; float of = pow(max(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 0.0), 2.2);
    vec3 fc = mix(uLight, uDark, smoothstep(0.35, 0.8, fr) * 0.7 + of * 0.45); float sp2 = step(0.94, skN(vRP * 110.0 + floor(uTime * 0.7) * 3.1));
    diffuseColor.rgb = mix(diffuseColor.rgb, fc, tmask); roughnessFactor = mix(roughnessFactor, mix(0.65, 0.4, fr), tmask); totalEmissiveRadiance += (uEmit * of * 0.25 + vec3(1.0) * sp2 * 0.5) * tmask;`,
  neon: `vec2 q = skPlane(vRP) * 9.0; vec2 g = abs(fract(q * vec2(0.9, 1.05)) - 0.5); float ln = max(1.0 - smoothstep(0.0, 0.04, g.y), (1.0 - smoothstep(0.0, 0.035, g.x)) * 0.7);
    float of = pow(max(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 0.0), 3.0); diffuseColor.rgb = mix(diffuseColor.rgb, uDark, tmask); totalEmissiveRadiance += uEmit * (ln * 1.5 + of * 1.5 + 0.03) * tmask + uEmit * trimm * 0.8;`,
  ember: `vec3 sp = vRP * 12.0; float n = skN(sp) * 0.62 + skN(sp * 2.3 + 7.0) * 0.38; float ck = 1.0 - smoothstep(0.0, 0.022, abs(n - 0.5)); float ck2 = 1.0 - smoothstep(0.0, 0.04, abs(skN(sp * 0.6 + 3.1) - 0.5));
    float pulse = 0.5 + 0.5 * sin(uTime * 2.2 + vRP.y * 7.0 + n * 6.0); float heat = max(ck, ck2 * 0.4); diffuseColor.rgb = mix(diffuseColor.rgb, mix(uDark * (0.7 + 0.6 * n), uEmit * 0.25, heat * 0.5), tmask);
    roughnessFactor = mix(roughnessFactor, mix(0.65, 0.4, heat), tmask); totalEmissiveRadiance += uEmit * heat * (0.8 + 1.3 * pulse) * tmask;`,
  holo: `float hf = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition))); float hk = 0.5 + 0.5 * sin(6.28318 * (hf * 1.1 + vRP.y * 1.0 + vRP.x * 0.4 + uTime * 0.12)); vec3 hue = mix(uA, uB, hk);
    diffuseColor.rgb = mix(diffuseColor.rgb, hue * 0.8, tmask * 0.9); metalnessFactor = mix(metalnessFactor, 0.5, tmask); roughnessFactor = mix(roughnessFactor, 0.15, tmask); totalEmissiveRadiance += hue * (0.06 + hf * 0.4) * tmask;`,
};
export function lookOf(skin) { const s = skinById(skin); const mode = s.pattern === 'chevrons' ? 'champion' : s.finish === 'matte' ? 'classic' : (s.finish in MODES ? s.finish : 'classic'); return { skin: s, mode, hat: ['crown', 'antenna', 'halo', 'horns', 'visor'].includes(s.hat) ? s.hat : 'none', trim: s.trim }; }
export function makeMaterial({ team, skin = 0, quality = 1, paintL = 0.5 }) {
  const L = lookOf(skin), T = new THREE.Color(team);
  const P = { paint: tint(team, paintL), dark: tint(team, 0.1), light: tint(team, 0.7), trim: L.trim ? new THREE.Color(L.trim) : tint(team, 0.8, 0.2), a: tint(team, 0.5, 1, -25), b: tint(team, 0.5, 1, 25) };
  switch (L.mode) { case 'carbon': P.dark = tint(team, 0.06); P.light = tint(team, 0.28); P.paint = tint(team, 0.2); P.trim = tint(team, 0.55); break; case 'frost': P.light = tint(team, 0.82, 0.8); P.dark = tint(team, 0.52, 0.9); P.paint = P.light; P.trim = new THREE.Color(0xf4f9ff); break; case 'neon': P.dark = tint(team, 0.035); P.paint = P.dark; break; case 'ember': P.dark = tint(team, 0.07, 0.55); P.paint = P.dark; break; case 'chrome': P.dark = tint(team, 0.12); P.light = tint(team, 0.76); P.paint = tint(team, 0.55); break; }
  const mat = quality >= 1 ? new THREE.MeshPhysicalMaterial({ clearcoat: quality >= 2 ? 0.8 : 0.45, clearcoatRoughness: 0.12 }) : new THREE.MeshStandardMaterial();
  mat.vertexColors = true; mat.roughness = 1; mat.metalness = 1;
  const u = { uTime: { value: 0 }, uPaint: { value: P.paint }, uTrim: { value: P.trim }, uEmit: { value: T.clone() }, uA: { value: P.a }, uB: { value: P.b }, uDark: { value: P.dark }, uLight: { value: P.light } };
  const mode = L.mode;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'attribute vec4 aPbr; attribute vec3 aRP; varying vec3 vRP; varying vec4 vPbr;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRP = aRP; vPbr = aPbr;');
    sh.fragmentShader = HEAD + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float tmask = smoothstep(0.8, 0.95, vPbr.w), trimm = smoothstep(0.4, 0.5, vPbr.w) * (1.0 - smoothstep(0.7, 0.8, vPbr.w));
        diffuseColor.rgb = mix(mix(diffuseColor.rgb, diffuseColor.rgb * uTrim, trimm), diffuseColor.rgb * uPaint, tmask);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = vPbr.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = vPbr.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance = uEmit * vPbr.z * 1.15;\n' + MODES[mode]);
  };
  mat.customProgramCacheKey = () => `opt-${mode}-${quality >= 1 ? 'p' : 's'}`;
  return { material: mat, look: L, update: (t) => { u.uTime.value = t; } };
}

// ---------------------------------------------------------------- animation drive (springs) + shared biped solver
const POSES = { idle: 0, run: 1, dash: 2, jet: 3, throw: 4, catch: 5, stun: 6, celebrate: 7, lose: 8 };
export class Drive {
  constructor() { this.v = { run: 0, dash: 0, jet: 0, stun: 0, cel: 0, lose: 0, hold: 0, charge: 0, thr: 0, cat: 0, lean: 0, lat: 0, sp: 0 }; this.w = {}; for (const k in this.v) this.w[k] = 0; this.phase = 0; this.t = 0; this.cyc = 0; }
  step(k, target, om, dt) { const w = this.w; w[k] += (om * om * (target - this.v[k]) - 2 * om * w[k]) * dt; this.v[k] += w[k] * dt; return this.v[k]; }
  update(dt, t, st) {
    dt = clamp(dt, 0.0001, 0.05); this.t = t; const p = (st && st.pose) || 'idle';
    const sp = Math.max(p === 'run' ? 0.8 : 0, (st && st.speed01) || 0), dash = (st && st.dashing) || p === 'dash', jet = (st && st.jetting) || p === 'jet', stun = (st && st.stunned) || p === 'stun';
    this.cyc += dt; const cc = this.cyc % 2.4;
    const thr = p === 'throw' ? (cc > 1.2 && cc < 1.55 ? 1 : 0) : 0, charge = p === 'throw' ? (cc < 1.2 ? sstep(cc / 1.1) : 0) : ((st && st.charge01) || 0), cat = p === 'catch' ? (cc > 0.9 && cc < 1.6 ? 1 : 0) : 0;
    const V = this.v; this.step('run', dash || jet ? 0 : sp, 9, dt); this.step('sp', sp, 9, dt); this.step('dash', dash ? 1 : 0, 18, dt); this.step('jet', jet ? 1 : 0, 8, dt); this.step('stun', stun ? 1 : 0, 10, dt);
    this.step('cel', (st && st.celebrate) || p === 'celebrate' ? 1 : 0, 9, dt); this.step('lose', (st && st.lose) || p === 'lose' ? 1 : 0, 6, dt); this.step('hold', (st && st.holding) || p === 'throw' || p === 'catch' ? 1 : 0, 10, dt);
    this.step('charge', charge, 14, dt); this.step('thr', thr, 26, dt); this.step('cat', cat, 22, dt);
    this.step('lat', clamp(((st && st.vx) || 0) * 0.02, -1, 1), 8, dt); this.step('lean', clamp(Math.max(V.run, V.dash), 0, 1), 8, dt);
    this.phase += dt * (V.run > 0.04 ? 5.5 + 7.5 * V.run : 0); return this;
  }
}
const S = Math.sin, C = Math.cos, mx = Math.max;
// Pose the standard bone set. B = bones by name; style tunes the look of the motion per option.
// Bones (all optional): root pelvis spine chest neck head shoL shoR elbL elbR handL handR hipL hipR kneeL kneeR footL footR
export function bipedPose(B, D, st) {
  const V = D.v, t = D.t, p = D.phase, r = V.run, S0 = { stride: 0.7, arm: 0.8, bounce: 0.03, squash: 0, lean: 0.2, knee: 1, sway: 0.1, breathe: 1, armOut: 0.12, ...st };
  const acc = D.acc || (D.acc = {}); for (const k in acc) { const a = acc[k]; a[0] = a[1] = a[2] = 0; }
  const add = (n, x, y, z) => { if (!B[n]) return; const a = acc[n] || (acc[n] = [0, 0, 0]); a[0] += x; a[1] += y; a[2] += z; };
  const bt = S(t * 1.7), idle = (1 - r) * (1 - V.dash) * (1 - V.jet);
  add('chest', 0.03 * bt * S0.breathe * idle, 0, 0); add('head', -0.02 * bt * idle, S(t * 0.6) * 0.1 * idle, 0); add('pelvis', 0, S(t * 0.5) * 0.03 * idle, S(t * 0.5) * 0.02 * idle);
  add('shoL', 0.04, 0, S0.armOut + 0.02 * bt); add('shoR', 0.04, 0, -S0.armOut - 0.02 * bt); add('elbL', -0.22, 0, 0); add('elbR', -0.22, 0, 0); add('kneeL', 0.05, 0, 0); add('kneeR', 0.05, 0, 0);
  const th = S0.stride * (0.4 + 0.6 * r);
  for (const [sg, ph] of [[1, p + PI], [-1, p]]) {
    const L = sg > 0 ? 'L' : 'R', hx = -th * S(ph) * r, swing = mx(0, C(ph)), kb = (0.15 + swing * swing * 0.95) * S0.knee * (0.5 + 0.5 * r) * r;
    add('hip' + L, hx, 0, 0); add('knee' + L, kb, 0, 0); add('foot' + L, -(hx * 0.6 + kb * 0.5), 0, 0);
    add('sho' + L, S(ph) * S0.arm * (0.35 + 0.65 * r) * r * 0.9, 0, 0); add('elb' + L, -(0.3 + 0.7 * r) * r, 0, 0);
  }
  add('pelvis', S0.lean * 0.3 * V.lean, S(p) * S0.sway * r, S(p) * 0.05 * r); add('spine', S0.lean * 0.7 * V.lean, -S(p) * S0.sway * 1.4 * r, 0); add('head', -S0.lean * 0.6 * V.lean, 0, 0);
  add('spine', 0.5 * V.dash, 0, 0); add('pelvis', 0.5 * V.dash, 0, 0); add('head', -0.5 * V.dash, 0, 0); add('shoL', 1.0 * V.dash, 0, 0.2 * V.dash); add('shoR', 1.0 * V.dash, 0, -0.2 * V.dash); add('hipL', -0.8 * V.dash, 0, 0); add('hipR', 0.5 * V.dash, 0, 0); add('kneeR', 1.0 * V.dash, 0, 0); add('kneeL', 0.2 * V.dash, 0, 0);
  add('pelvis', 0.3 * V.jet, 0, 0); add('spine', 0.1 * V.jet, 0, 0); add('hipL', -0.15 * V.jet + 0.06 * S(t * 2.1) * V.jet, 0, 0.06 * V.jet); add('hipR', 0.1 * V.jet - 0.06 * S(t * 2.1) * V.jet, 0, -0.06 * V.jet); add('kneeL', 0.7 * V.jet, 0, 0); add('kneeR', 0.9 * V.jet, 0, 0);
  add('shoL', 0.1 * V.jet, 0, 0.6 * V.jet); add('shoR', 0.1 * V.jet, 0, -0.6 * V.jet); add('elbL', -0.3 * V.jet, 0, 0); add('elbR', -0.3 * V.jet, 0, 0);
  const wob = S(t * 4.2); add('spine', 0.25 * V.stun + 0.1 * wob * V.stun, 0, 0.18 * C(t * 4.2) * V.stun); add('head', 0.35 * V.stun, 0.6 * wob * V.stun, 0.25 * C(t * 4.2) * V.stun); add('shoL', 0.2 * V.stun, 0, 0.7 * V.stun); add('shoR', 0.2 * V.stun, 0, -0.7 * V.stun); add('elbL', -0.5 * V.stun, 0, 0); add('elbR', -0.5 * V.stun, 0, 0); add('kneeL', 0.3 * V.stun, 0, 0); add('kneeR', 0.3 * V.stun, 0, 0); add('pelvis', 0, 0.12 * wob * V.stun, 0);
  add('shoR', -0.9 * V.hold, 0, 0.1 * V.hold); add('elbR', -1.2 * V.hold, 0, 0); add('shoL', -0.5 * V.hold, 0, 0.1 * V.hold); add('elbL', -1.3 * V.hold, 0, 0);
  add('shoR', 1.3 * V.charge - 3.7 * V.thr * 0.9, 0, 0.5 * V.charge); add('elbR', 0.3 * V.charge, 0, 0); add('spine', 0, 0.55 * V.charge - 0.95 * V.thr, 0); add('pelvis', 0, 0.25 * V.charge - 0.4 * V.thr, 0); add('head', 0, -0.3 * V.charge + 0.3 * V.thr, 0); add('kneeL', 0.3 * V.charge, 0, 0); add('hipR', 0.3 * V.charge, 0, 0);
  add('shoL', -1.0 * V.cat, 0, 0.1 * V.cat); add('shoR', -1.0 * V.cat, 0, -0.1 * V.cat); add('elbL', -0.6 * V.cat, 0, 0); add('elbR', -0.6 * V.cat, 0, 0); add('spine', -0.1 * V.cat, 0, 0);
  const jp = mx(0, S(t * 5.5)); add('shoL', -2.6 * V.cel * (0.6 + 0.4 * jp), 0, 0.45 * V.cel); add('shoR', -2.6 * V.cel * (0.6 + 0.4 * jp), 0, -0.45 * V.cel); add('elbL', -0.5 * V.cel, 0, 0); add('elbR', -0.5 * V.cel, 0, 0);
  add('hipL', 0.4 * V.cel * (1 - jp), 0, 0); add('hipR', 0.4 * V.cel * (1 - jp), 0, 0); add('kneeL', V.cel * (0.9 * (1 - jp) + 0.3 * jp), 0, 0); add('kneeR', V.cel * (0.9 * (1 - jp) + 0.3 * jp), 0, 0); add('head', -0.25 * V.cel, 0, 0.1 * S(t * 5.5) * V.cel);
  add('spine', 0.4 * V.lose, 0, 0); add('head', 0.6 * V.lose, 0, 0.1 * V.lose); add('shoL', 0.1 * V.lose, 0, 0.15 * V.lose); add('shoR', 0.1 * V.lose, 0, -0.15 * V.lose); add('kneeL', 0.2 * V.lose, 0, 0); add('kneeR', 0.2 * V.lose, 0, 0);
  for (const n in acc) { const a = acc[n]; B[n].rotation.set(a[0], a[1], a[2]); }
  const u = S0.unit || 1, bob = (-Math.abs(C(p)) * S0.bounce * r * 1.6 + S0.bounce * 0.4 * r) * u, jh = (0.26 * V.cel * jp * jp + 0.14 * V.jet * (1 + 0.15 * S(t * 2.2))) * u;
  const crouch = (-0.06 * (V.charge + V.stun * 0.5 + V.lose * 0.6) - 0.05 * V.dash - 0.09 * V.cel * (1 - jp) * (1 - jp)) * u;
  const root = B.root; if (root) { root.position.y = bob + jh + crouch - 0.012 * u * (1 + bt) * idle; root.rotation.z = -V.lat * 0.12 * r; const sq = S0.squash * (V.cel * (1 - jp) + V.dash * 0.5 + V.charge * 0.4 + V.thr * 0.3); root.scale.set(1 + sq * 0.6, 1 - sq, 1 + sq * 0.6); }
}

// ---------------------------------------------------------------- generic accessories / class gear, placed from per-option anchors
// A = { unit (robot height), head:{bone,cx,cy,cz,rx,ry,rz}, back:{bone,y,z,w}, sho:{L,R (bones),x,y,r}, arm:{L,R (bones),x,y,len,r}, chest:{bone,y,z,w} }
export function addHat(b, kind, H) {
  const top = H.cy + H.ry, g = (geo, o) => b.add(geo, { bone: H.bone, ...o }), u = H.rx;
  switch (kind) {
    case 'crown': {
      g(G.cyl(u * 0.78, u * 0.72, u * 0.34, 36), { pos: [H.cx, top - u * 0.08, H.cz], mat: 'trim' });
      for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2; g(G.cyl(0, u * 0.12, u * 0.5, 14), { pos: [H.cx + S(a) * u * 0.68, top + u * 0.22, H.cz + C(a) * u * 0.68], mat: 'trim' }); g(G.sph(u * 0.05, 10, 8), { pos: [H.cx + S(a) * u * 0.68, top + u * 0.5, H.cz + C(a) * u * 0.68], mat: 'emit' }); }
      break;
    }
    case 'antenna': g(G.limb(u * 0.035, u * 0.02, u * 1.0, 10), { pos: [H.cx + u * 0.15, top - u * 0.05, H.cz - u * 0.1], mat: 'trim' }); g(G.sph(u * 0.1, 14, 10), { pos: [H.cx + u * 0.15, top + u * 1.12, H.cz - u * 0.1], mat: 'emit' }); g(G.cyl(u * 0.1, u * 0.14, u * 0.12, 16), { pos: [H.cx + u * 0.15, top, H.cz - u * 0.1], mat: 'trim' }); break;
    case 'halo': g(G.tor(u * 0.82, u * 0.045, 48), { pos: [H.cx, top + u * 0.55, H.cz], rot: [PI / 2 + 0.05, 0, 0], mat: 'emit' }); break;
    case 'horns': for (const sg of [-1, 1]) { const c = new THREE.CubicBezierCurve3(new THREE.Vector3(sg * u * 0.45, top - u * 0.1, H.cz), new THREE.Vector3(sg * u * 1.0, top + u * 0.05, H.cz), new THREE.Vector3(sg * u * 1.05, top + u * 0.55, H.cz), new THREE.Vector3(sg * u * 0.7, top + u * 0.8, H.cz)); g(new THREE.TubeGeometry(c, 20, u * 0.07, 12), { mat: 'dark' }); g(G.sph(u * 0.075, 10, 8), { pos: [sg * u * 0.7, top + u * 0.8, H.cz], mat: 'emit' }); } break;
    case 'visor': g(G.box(u * 2.1, u * 0.4, u * 0.4, u * 0.18), { pos: [H.cx, H.cy + H.ry * 0.05, H.cz + H.rz * 0.82], mat: 'glass' }); g(G.box(u * 1.7, u * 0.055, u * 0.1, u * 0.025), { pos: [H.cx, H.cy + H.ry * 0.05, H.cz + H.rz * 1.0], mat: 'emit' }); break;
  }
}

export function addJetpack(b, K) { // K: { bone, y, z (back surface), w }; returns nozzle positions
  const g = (geo, o) => b.add(geo, { bone: K.bone, ...o }), w = K.w, y = K.y, z = K.z - w * 0.32;
  g(G.box(w * 0.85, w * 0.8, w * 0.22, w * 0.1), { pos: [0, y, K.z - w * 0.08], mat: 'dark' });
  for (const sg of [-1, 1]) { g(G.cap(w * 0.15, w * 0.5, 20), { pos: [sg * w * 0.24, y, z], mat: 'paint' }); g(G.tor(w * 0.155, w * 0.018, 24), { pos: [sg * w * 0.24, y + w * 0.12, z], rot: [PI / 2, 0, 0], mat: 'emit' }); g(G.cyl(w * 0.09, w * 0.13, w * 0.16, 20), { pos: [sg * w * 0.24, y - w * 0.52, z], mat: 'dark' }); }
  return [[-w * 0.24, y - w * 0.6, z], [w * 0.24, y - w * 0.6, z]];
}
export const JET = new Set([2, 4, 5]);
export function addClassGear(b, cls, A) {
  const u = A.unit, H = A.head, g = (geo, o) => b.add(geo, o); let nozz = null;
  if (JET.has(cls)) nozz = addJetpack(b, { bone: A.back.bone, y: A.back.y, z: A.back.z, w: A.back.w });
  const fin = [[0, 0], [0.01 * u, 0.12 * u], [0.3 * u, 0.2 * u], [0.2 * u, 0.04 * u]];
  switch (cls) {
    case 0: for (const sg of [-1, 1]) {
      g(G.wedge(fin, 0.012 * u, 0.004 * u).rotateY(PI / 2), { bone: A.back.bone, pos: [sg * A.back.w * 0.3, A.back.y + A.back.w * 0.2, A.back.z - 0.01 * u], rot: [0, 0, sg * 0.5], mat: 'paint' });
      g(G.wedge(fin.map(([x, y]) => [x * 0.9, y * 0.3]), 0.016 * u, 0.0015 * u).rotateY(PI / 2), { bone: A.back.bone, pos: [sg * A.back.w * 0.3, A.back.y + A.back.w * 0.2 + 0.06 * u, A.back.z - 0.01 * u], rot: [0, 0, sg * 0.5], mat: 'emit' });
      g(G.wedge([[0, 0], [0.01 * u, 0.1 * u], [0.14 * u, 0.2 * u], [0.1 * u, 0.02 * u]], 0.012 * u, 0.003 * u).rotateX(-PI / 2), { bone: H.bone, pos: [sg * H.rx * 0.93, H.cy - H.ry * 0.1, H.cz - H.rz * 0.1], rot: [0, sg * 0.35, sg * 0.25], mat: 'paint' }); } break;
    case 1: for (const sg of [-1, 1]) { const S2 = sg > 0 ? 'L' : 'R'; g(new THREE.SphereGeometry(A.sho.r * 1.7, 32, 16, 0, PI * 2, 0, PI * 0.55), { bone: A.sho[S2], pos: [sg * A.sho.x, A.sho.y + A.sho.r * 0.2, 0], scl: [1, 0.75, 1.1], rot: [0, 0, sg * -0.25], mat: 'paint' }); g(G.tor(A.sho.r * 1.55, A.sho.r * 0.1, 40), { bone: A.sho[S2], pos: [sg * A.sho.x, A.sho.y - A.sho.r * 0.05, 0], rot: [PI / 2, 0, sg * -0.25], scl: [1, 1.1, 1], mat: 'trim' }); }
      g(G.box(A.chest.w * 1.05, A.chest.w * 0.5, A.chest.w * 0.16, A.chest.w * 0.07), { bone: A.chest.bone, pos: [0, A.chest.y, A.chest.z + A.chest.w * 0.05], mat: 'paint' }); g(G.box(A.chest.w * 0.5, A.chest.w * 0.06, A.chest.w * 0.18, A.chest.w * 0.025), { bone: A.chest.bone, pos: [0, A.chest.y, A.chest.z + A.chest.w * 0.06], mat: 'emit' }); break;
    case 2: g(G.tor(0.17 * u, 0.007 * u, 48), { bone: A.back.bone, pos: [0, A.back.y + 0.03 * u, A.back.z - 0.11 * u], mat: 'emit' }); for (const sg of [-1, 1]) g(G.wedge([[0, 0], [0.05 * u, 0.14 * u], [0, 0.3 * u], [-0.05 * u, 0.14 * u]], 0.004 * u, 0.0015 * u), { bone: A.sho[sg > 0 ? 'L' : 'R'], pos: [sg * A.sho.x * 0.95, A.sho.y + 0.12 * u, -0.06 * u], rot: [-0.4, 0, sg * 0.3], mat: 'emit' }); break;
    case 3: for (const sg of [-1, 1]) { const S2 = sg > 0 ? 'L' : 'R'; for (let i = 0; i < 3; i++) g(G.tor(A.arm.r * 1.25, A.arm.r * 0.16, 28), { bone: A.arm[S2], pos: [sg * A.arm.x, A.arm.y - A.arm.len * (0.35 + i * 0.17), 0], rot: [PI / 2, 0, 0], mat: 'emit' }); g(G.cyl(A.arm.r * 1.12, A.arm.r * 1.12, A.arm.len * 0.62, 28), { bone: A.arm[S2], pos: [sg * A.arm.x, A.arm.y - A.arm.len * 0.55, 0], mat: 'dark' }); g(G.sph(A.sho.r * 0.45, 16, 12), { bone: A.sho[S2], pos: [sg * A.sho.x, A.sho.y + A.sho.r * 1.4, 0], mat: 'emit' }); } break;
    case 4: g(G.cap(H.rx * 0.2, H.rx * 1.1, 18), { bone: H.bone, pos: [-H.rx * 0.78, H.cy + H.ry * 0.12, H.cz + H.rz * 0.5], rot: [PI / 2, 0, 0], mat: 'dark' }); g(G.tor(H.rx * 0.22, H.rx * 0.035, 24), { bone: H.bone, pos: [-H.rx * 0.78, H.cy + H.ry * 0.12, H.cz + H.rz * 1.25], mat: 'emit' });
      g(G.limb(0.006 * u, 0.004 * u, 0.5 * u, 10), { bone: A.back.bone, pos: [A.back.w * 0.3, A.back.y + 0.1 * u, A.back.z - 0.05 * u], rot: [-0.25, 0, -0.15], mat: 'dark' }); g(G.sph(0.012 * u, 10, 8), { bone: A.back.bone, pos: [A.back.w * 0.3 + 0.07 * u, A.back.y + 0.62 * u, A.back.z - 0.17 * u], mat: 'emit' }); break;
    case 5: g(new THREE.SphereGeometry(H.rx * 1.13, 36, 22, PI * 0.8 + PI, PI * 2 - 1.6, 0, 1.9), { bone: H.bone, pos: [H.cx, H.cy - H.ry * 0.05, H.cz - H.rz * 0.05], scl: [1, 1.04, 1.1], mat: 'soft', k: 0.45 }); g(G.cyl(H.rx * 0.55, H.rx * 1.05, H.rx * 0.7, 36), { bone: A.chest.bone, pos: [0, A.chest.y + A.chest.w * 0.35, -0.01 * u], scl: [1, 1, 0.85], mat: 'soft', k: 0.45 }); break;
    case 6: { const S2 = 'R', P3 = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)); // blade: length -> +z, width -> x, thickness -> y
      g(G.cyl(A.arm.r * 1.2, A.arm.r * 1.25, A.arm.len * 0.42, 28), { bone: A.arm[S2], pos: [-A.arm.x, A.arm.y - A.arm.len * 0.45, 0], mat: 'dark' });
      g(G.wedge([[0, -0.028 * u], [0, 0.028 * u], [0.3 * u, 0.03 * u], [0.46 * u, 0], [0.3 * u, -0.028 * u]], 0.008 * u, 0.003 * u).applyMatrix4(P3), { bone: A.arm[S2], pos: [-A.arm.x, A.arm.y - A.arm.len * 0.55, 0.04 * u], mat: 'white', rough: 0.15, metal: 0.9 });
      g(G.wedge([[0.04 * u, 0.012 * u], [0.3 * u, 0.026 * u], [0.45 * u, 0.0], [0.3 * u, 0.016 * u], [0.04 * u, 0.0]], 0.01 * u, 0).applyMatrix4(P3), { bone: A.arm[S2], pos: [-A.arm.x, A.arm.y - A.arm.len * 0.55, 0.04 * u], mat: 'emit' }); break; }
  }
  return nozz;
}

// ---------------------------------------------------------------- orchestrator: every option calls this with its own bones / parts / style
// def = { bones, parts(b, ctx) -> anchors A, style (bipedPose style), paintL, extra?(dt,t,state,D,B,ctx) }
export function createOptionRobot({ cls = 0, skin = 0, team = '#39e6ff', quality = 1 } = {}, def) {
  const teamHex = typeof team === 'string' ? team : '#' + new THREE.Color(team).getHexString();
  const M = makeMaterial({ team: teamHex, skin, quality, paintL: def.paintL ?? 0.5 }), b = new SkinBuilder(def.bones), ctx = { cls, skin, quality, team: teamHex, lod: quality === 0, look: M.look };
  const A = def.parts(b, ctx); const nozz = def.gear ? def.gear(b, cls, A, ctx) : addClassGear(b, cls, A); if (def.hat) def.hat(b, M.look.hat, A.head, ctx); else addHat(b, M.look.hat, A.head);
  const built = b.build(M.material), D = new Drive(), B = built.bones, flames = [];
  if (nozz) {
    const u = A.unit, bp = def.bones.find((x) => x[0] === A.back.bone);
    const mA = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const mB = new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    for (const p of nozz) for (const [r, h, m] of [[0.03 * u, 0.2 * u, mA], [0.016 * u, 0.13 * u, mB]]) { const f = new THREE.Mesh(new THREE.ConeGeometry(r, h, 14, 1, true).rotateX(PI).translate(0, -h / 2, 0), m); f.position.set(p[0] - bp[2], p[1] - bp[3], p[2] - bp[4]); f.visible = false; B[A.back.bone].add(f); flames.push(f); }
  }
  const res = {
    root: built.root, tris: built.tris, drawCalls: 1, bones: B, drive: D,
    update(dt, t, state) {
      D.update(dt, t, state); bipedPose(B, D, def.style); def.extra?.(dt, t, state || {}, D, B, ctx); M.update(t);
      if (state && state.face !== undefined) { const dy = Math.atan2(Math.sin(state.face - built.root.rotation.y), Math.cos(state.face - built.root.rotation.y)); built.root.rotation.y += dy * Math.min(1, dt * 10); }
      if (flames.length) { const j = D.v.jet; for (let i = 0; i < flames.length; i++) { const f = flames[i]; f.visible = j > 0.05; const fl = 0.85 + 0.2 * S(t * 40 + i * 2.3) + 0.12 * S(t * 67 + i); f.scale.set(1, (0.4 + j) * fl, 1); } }
    },
    dispose() { built.mesh.geometry.dispose(); M.material.dispose(); built.skel.dispose(); },
  };
  return res;
}
export { PI };
