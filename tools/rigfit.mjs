// Auto-rig for assets/tripo/robotcat_front.glb -> assets/tripo/robotcat_rigged.glb (+ robotcat_low.glb).
// Usage: node tools/rigfit.mjs [--low] [--no-full]
// Needs (dev only, not shipped): @gltf-transform/core, @gltf-transform/extensions, @gltf-transform/functions, meshoptimizer, sharp
//   npm install --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer sharp
// Skeleton: Mixamo-named humanoid (identity rest rotations, all joint offsets are pure translations in world axes, +Z forward, Left = +X)
// plus ears, finger groups and a back mount. Weights: normalised capsule distance + soft region penalties, 4 influences, light Laplacian smoothing.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, textureCompress } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';

const args = process.argv.slice(2);
const SRC = 'assets/tripo/robotcat_front.glb';

// ---------------------------------------------------------------- skeleton (world rest positions, left side = +X)
const P = 'mixamorig';
const C = []; // [name, parent, [x,y,z]]
const add = (n, p, pos) => C.push([n, p, pos]);
add('Hips', null, [0, 0.52, 0.01]);
add('Spine', 'Hips', [0, 0.6, 0.01]);
add('Spine1', 'Spine', [0, 0.74, 0.01]);
add('Spine2', 'Spine1', [0, 0.86, 0.01]);
add('Neck', 'Spine2', [0, 0.955, 0.0]);
add('Head', 'Neck', [0, 1.0, 0.0]);
add('HeadTop_End', 'Head', [0, 1.7, 0.0]);
add('BackMount', 'Spine2', [0, 0.8, -0.23]);
for (const [S, s] of [['Left', 1], ['Right', -1]]) {
  const m = (x, y, z) => [s * x, y, z];
  add(`${S}Ear`, 'Head', m(0.27, 1.44, -0.04));
  add(`${S}Ear2`, `${S}Ear`, m(0.37, 1.56, -0.05));
  add(`${S}Ear_End`, `${S}Ear2`, m(0.46, 1.71, -0.05));
  add(`${S}Shoulder`, 'Spine2', m(0.1, 0.9, 0.0));
  add(`${S}Arm`, `${S}Shoulder`, m(0.24, 0.89, 0.02));
  add(`${S}ForeArm`, `${S}Arm`, m(0.335, 0.78, 0.03));
  add(`${S}Hand`, `${S}ForeArm`, m(0.46, 0.565, 0.05));
  add(`${S}HandIndex1`, `${S}Hand`, m(0.5, 0.5, 0.05));
  add(`${S}HandIndex1_End`, `${S}HandIndex1`, m(0.515, 0.41, 0.05));
  add(`${S}HandThumb1`, `${S}Hand`, m(0.425, 0.52, 0.05));
  add(`${S}HandThumb1_End`, `${S}HandThumb1`, m(0.385, 0.46, 0.05));
  add(`${S}UpLeg`, 'Hips', m(0.175, 0.62, 0.0));
  add(`${S}Leg`, `${S}UpLeg`, m(0.19, 0.44, 0.02));
  add(`${S}Foot`, `${S}Leg`, m(0.235, 0.148, 0.037));
  add(`${S}ToeBase`, `${S}Foot`, m(0.24, 0.07, 0.22));
  add(`${S}Toe_End`, `${S}ToeBase`, m(0.24, 0.03, 0.38));
}
const NAME = C.map((c) => P + c[0]);
const IDX = new Map(C.map((c, i) => [c[0], i]));
const WP = C.map((c) => c[2]);

// ---------------------------------------------------------------- weighting capsules: bone, a, b, radius, soft penalty fn
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const caps = [];
const cap = (bone, a, b, r, pen) => caps.push({ bone: IDX.get(bone), a, b, r, pen: pen || null });
const V = (n) => WP[IDX.get(n)];
// torso keeps out of the shoulder pads and the head; arms stay out of the chest; legs stay below the pelvis
const torsoPen = (p) => 4 * ss(0.22, 0.27, Math.abs(p[0])) + 4 * ss(0.99, 1.04, p[1]);
const hipsPen = (p) => torsoPen(p) + 4 * ss(0.08, 0.12, Math.abs(p[0])) * (1 - ss(0.64, 0.7, p[1]));
cap('Hips', [0, 0.5, 0.01], [0, 0.6, 0.01], 0.2, hipsPen);
cap('Spine', [0, 0.6, 0.01], [0, 0.74, 0.01], 0.22, torsoPen);
cap('Spine1', [0, 0.74, 0.01], [0, 0.86, 0.01], 0.24, torsoPen);
cap('Spine2', [0, 0.86, 0.01], [0, 0.96, 0.01], 0.26, torsoPen);
cap('Neck', [0, 0.955, 0], [0, 1.0, 0], 0.13, (p) => 4 * ss(0.12, 0.2, Math.abs(p[0])));
cap('Head', [0, 1.0, 0], [0, 1.7, 0], 0.5, (p) => 4 * (1 - ss(0.97, 1.01, p[1])));
for (const [S, s] of [['Left', 1], ['Right', -1]]) {
  const m = (x, y, z) => [s * x, y, z];
  const earPen = (p) => 3 * (1 - ss(1.43, 1.53, p[1])) + 3 * (1 - ss(0.17, 0.25, Math.abs(p[0])));
  cap(`${S}Ear`, V(`${S}Ear`), V(`${S}Ear2`), 0.1, earPen);
  cap(`${S}Ear2`, V(`${S}Ear2`), V(`${S}Ear_End`), 0.09, earPen);
  const armPen = (p) => 4 * (1 - ss(0.16, 0.22, Math.abs(p[0])));
  cap(`${S}Shoulder`, m(0.12, 0.9, 0), V(`${S}Arm`), 0.07, (p) => 4 * (1 - ss(0.1, 0.2, Math.abs(p[0]))));
  cap(`${S}Arm`, V(`${S}Arm`), V(`${S}ForeArm`), 0.14, armPen);
  cap(`${S}ForeArm`, V(`${S}ForeArm`), V(`${S}Hand`), 0.16, armPen);
  cap(`${S}Hand`, V(`${S}Hand`), m(0.47, 0.5, 0.05), 0.085, armPen);
  cap(`${S}HandIndex1`, V(`${S}HandIndex1`), V(`${S}HandIndex1_End`), 0.05, armPen);
  cap(`${S}HandThumb1`, V(`${S}HandThumb1`), V(`${S}HandThumb1_End`), 0.04, armPen);
  const legPen = (p) => 4 * (1 - ss(0.05, 0.09, Math.abs(p[0]))) + 4 * ss(0.66, 0.72, p[1]);
  cap(`${S}UpLeg`, m(0.18, 0.64, 0), m(0.19, 0.46, 0.02), 0.16, (p) => legPen(p) + 3 * (1 - ss(0.42, 0.44, p[1])));
  cap(`${S}Leg`, V(`${S}Leg`), m(0.23, 0.19, 0.03), 0.16, (p) => legPen(p) + 3 * ss(0.44, 0.46, p[1]));
  cap(`${S}Foot`, m(0.24, 0.11, 0.03), m(0.24, 0.08, 0.17), 0.22, (p) => 4 * ss(0.17, 0.215, p[1]));
  cap(`${S}ToeBase`, m(0.24, 0.08, 0.3), m(0.24, 0.04, 0.38), 0.12, (p) => 4 * ss(0.17, 0.215, p[1]) + 4 * (1 - ss(0.17, 0.26, p[2])));
}

const BLEND = +(process.env.RIG_BLEND || 0.25); // influence window in normalised-distance units
const MAXI = 4;

function segDist(p, a, b) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const apx = p[0] - a[0], apy = p[1] - a[1], apz = p[2] - a[2];
  const l2 = abx * abx + aby * aby + abz * abz || 1e-9;
  const t = Math.min(1, Math.max(0, (apx * abx + apy * aby + apz * abz) / l2));
  const dx = apx - abx * t, dy = apy - aby * t, dz = apz - abz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function weld(pos, n) {
  const wmap = new Map(), vw = new Int32Array(n); let W = 0;
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos[i * 3] * 5000)},${Math.round(pos[i * 3 + 1] * 5000)},${Math.round(pos[i * 3 + 2] * 5000)}`;
    let g = wmap.get(k); if (g === undefined) { g = W++; wmap.set(k, g); } vw[i] = g;
  }
  const first = new Int32Array(W).fill(-1); for (let i = 0; i < n; i++) if (first[vw[i]] < 0) first[vw[i]] = i;
  return { vw, W, first };
}

function weightsFor(p) {
  const sc = [];
  for (const c of caps) { let s = segDist(p, c.a, c.b) / c.r; if (c.pen) s += c.pen(p); sc.push([s, c.bone]); }
  sc.sort((a, b) => a[0] - b[0]);
  const smin = sc[0][0], out = [];
  for (let k = 0; k < sc.length && out.length < 8; k++) { const w = 1 - (sc[k][0] - smin) / BLEND; if (w <= 0) break; out.push([sc[k][1], w]); }
  return out;
}

function buildWeights(pos, idx) {
  const n = pos.length / 3;
  const { vw, W, first } = weld(pos, n);
  const nb = Array.from({ length: W }, () => new Set());
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = vw[idx[t + k]], b = vw[idx[t + (k + 1) % 3]]; if (a !== b) { nb[a].add(b); nb[b].add(a); } }
  const B = C.length;
  let wt = Array.from({ length: W }, (_, g) => {
    const f = first[g], a = weightsFor([pos[f * 3], pos[f * 3 + 1], pos[f * 3 + 2]]); const m = new Float32Array(B);
    for (const [b, w] of a) m[b] += w;
    let s = 0; for (let i = 0; i < B; i++) s += m[i]; for (let i = 0; i < B; i++) m[i] /= s;
    return m;
  });
  const LAM = +(process.env.RIG_SMOOTH || 0.35), IT = +(process.env.RIG_ITERS || 2);
  for (let it = 0; it < IT; it++) {
    wt = wt.map((m, g) => {
      const ns = [...nb[g]]; if (!ns.length) return m;
      const o = new Float32Array(B);
      for (let i = 0; i < B; i++) { let s = 0; for (const q of ns) s += wt[q][i]; o[i] = m[i] * (1 - LAM) + (s / ns.length) * LAM; }
      return o;
    });
  }
  const J = new Uint16Array(n * 4), Wt = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const m = wt[vw[i]], ord = [];
    for (let b = 0; b < B; b++) if (m[b] > 0.02) ord.push([b, m[b]]);
    ord.sort((a, b) => b[1] - a[1]); ord.length = Math.min(ord.length, MAXI);
    if (!ord.length) ord.push([0, 1]);
    let s = 0; for (const o of ord) s += o[1];
    for (let k = 0; k < ord.length; k++) { J[i * 4 + k] = ord[k][0]; Wt[i * 4 + k] = ord[k][1] / s; }
  }
  return { J, Wt };
}

// ---------------------------------------------------------------- gltf build
function rigDocument(doc, J, Wt) {
  const root = doc.getRoot(), scene = root.listScenes()[0], buf = root.listBuffers()[0];
  const meshNode = root.listNodes().find((nd) => nd.getMesh());
  const prim = meshNode.getMesh().listPrimitives()[0];
  prim.setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(J).setBuffer(buf));
  prim.setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setArray(Wt).setBuffer(buf));
  const nodes = C.map((c) => doc.createNode(P + c[0]));
  const ibm = new Float32Array(C.length * 16);
  C.forEach((c, i) => {
    const wp = c[2], par = c[1] ? WP[IDX.get(c[1])] : [0, 0, 0];
    nodes[i].setTranslation([wp[0] - par[0], wp[1] - par[1], wp[2] - par[2]]);
    if (c[1]) nodes[IDX.get(c[1])].addChild(nodes[i]);
    ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -wp[0], -wp[1], -wp[2], 1], i * 16);
  });
  const skin = doc.createSkin('robot').setSkeleton(nodes[0]).setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buf));
  nodes.forEach((nd) => skin.addJoint(nd));
  meshNode.setSkin(skin);
  scene.addChild(nodes[0]);
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

async function buildFull() {
  const doc = await io.read(SRC);
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const pos = prim.getAttribute('POSITION').getArray(), idx = prim.getIndices().getArray();
  const { J, Wt } = buildWeights(pos, idx);
  rigDocument(doc, J, Wt);
  await doc.transform(prune(), dedup());
  await io.write('assets/tripo/robotcat_rigged.glb', doc);
  console.log('rigged ->', fs.statSync('assets/tripo/robotcat_rigged.glb').size, 'bytes');
}

async function buildLow() {
  await MeshoptSimplifier.ready;
  const doc = await io.read('assets/tripo/robotcat_rigged.glb');
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const pos = prim.getAttribute('POSITION').getArray(), nrm = prim.getAttribute('NORMAL').getArray(), uv = prim.getAttribute('TEXCOORD_0').getArray();
  const J = prim.getAttribute('JOINTS_0').getArray(), Wt = prim.getAttribute('WEIGHTS_0').getArray(), idx = new Uint32Array(prim.getIndices().getArray());
  const n = pos.length / 3, AS = 8;
  const attr = new Float32Array(n * AS);
  for (let i = 0; i < n; i++) { attr.set([nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]], i * AS); attr[i * AS + 5] = J[i * 4] / 64; attr[i * AS + 6] = Wt[i * 4]; attr[i * AS + 7] = J[i * 4 + 1] / 64; }
  const target = +(process.env.RIG_LOW_TRIS || 3600) * 3;
  const [out, err] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, attr, AS, [0.6, 0.6, 0.6, 2, 2, 1.5, 1, 0.5], null, target, 0.05, []);
  console.log('low tris', out.length / 3, 'err', err.toFixed(4));
  // compact the vertex streams to the vertices still referenced
  const remap = new Map(), keep = [];
  const nidx = new Uint32Array(out.length);
  for (let i = 0; i < out.length; i++) { let r = remap.get(out[i]); if (r === undefined) { r = keep.length; remap.set(out[i], r); keep.push(out[i]); } nidx[i] = r; }
  const buf = doc.getRoot().listBuffers()[0];
  for (const sem of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0']) {
    const acc = prim.getAttribute(sem), src = acc.getArray(), sz = acc.getElementSize(), dst = new src.constructor(keep.length * sz);
    keep.forEach((v, k) => { for (let c = 0; c < sz; c++) dst[k * sz + c] = src[v * sz + c]; });
    prim.setAttribute(sem, doc.createAccessor().setType(acc.getType()).setArray(dst).setBuffer(buf).setNormalized(acc.getNormalized()));
  }
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(nidx.length && keep.length < 65536 ? new Uint16Array(nidx) : nidx).setBuffer(buf));
  console.log('low verts', keep.length);
  await doc.transform(prune(), dedup(), textureCompress({ encoder: sharp, resize: [512, 512] }));
  await io.write('assets/tripo/robotcat_low.glb', doc);
  console.log('low ->', fs.statSync('assets/tripo/robotcat_low.glb').size, 'bytes');
}

if (!args.includes('--no-full')) await buildFull();
if (args.includes('--low')) await buildLow();
