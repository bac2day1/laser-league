// Prepares the runtime robot files from the Mixamo-rigged source (assets/tripo/robo_rigged.glb, never modified):
//   assets/tripo/robo_game.glb  full mesh, 1024 textures (ORM re-encoded as JPEG), skeleton untouched
//   assets/tripo/robo_low.glb   ~4k triangles, 512 base colour only (q0: no normal / ORM maps), same skeleton + joint order so it can share the full robot's skeleton
// The source mesh is a soup of tiny UV islands that meshopt cannot collapse below ~7.5k tris, so the low mesh is simplified on welded positions only and the
// UVs / normals are then re-projected per triangle from the nearest source triangle.
// Usage: node tools/robo-prep.mjs   (dev only; needs @gltf-transform/*, meshoptimizer, sharp: npm install --no-save ...)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';

const SRC = 'assets/tripo/robo_rigged.glb';
const LOW_TRIS = +(process.env.LOW_TRIS || 4200);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

async function recode(tex, size, quality) {
  const img = await sharp(Buffer.from(tex.getImage())).resize(size, size, { fit: 'fill' }).jpeg({ quality, mozjpeg: true }).toBuffer();
  tex.setImage(new Uint8Array(img)).setMimeType('image/jpeg');
}
const texOf = (doc, re) => doc.getRoot().listTextures().find((t) => re.test(t.getName()));

// ---- full ----
{
  const doc = await io.read(SRC);
  await recode(texOf(doc, /^orm$/i), 1024, 88); await recode(texOf(doc, /basecolor/i), 1024, 92); await recode(texOf(doc, /^normal$/i), 1024, 90);
  await doc.transform(prune(), dedup());
  await io.write('assets/tripo/robo_game.glb', doc);
  console.log('robo_game.glb', fs.statSync('assets/tripo/robo_game.glb').size, 'bytes');
}

// closest point on triangle (Ericson) -> [distSq, u, v, w] barycentrics
function closestBary(p, a, b, c) {
  const sub = (x, y) => [x[0] - y[0], x[1] - y[1], x[2] - y[2]], dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  let u, v, w;
  if (d1 <= 0 && d2 <= 0) { u = 1; v = 0; w = 0; } else {
    const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp), vc = d1 * d4 - d3 * d2;
    if (d3 >= 0 && d4 <= d3) { u = 0; v = 1; w = 0; } else if (vc <= 0 && d1 >= 0 && d3 <= 0) { v = d1 / (d1 - d3); u = 1 - v; w = 0; } else {
      const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp), vb = d5 * d2 - d1 * d6;
      if (d6 >= 0 && d5 <= d6) { u = 0; v = 0; w = 1; } else if (vb <= 0 && d2 >= 0 && d6 <= 0) { w = d2 / (d2 - d6); u = 1 - w; v = 0; } else {
        const va = d3 * d6 - d5 * d4;
        if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / (d4 - d3 + d5 - d6); u = 0; v = 1 - w; } else { const den = 1 / (va + vb + vc); v = vb * den; w = vc * den; u = 1 - v - w; }
      }
    }
  }
  const q = [a[0] * u + b[0] * v + c[0] * w - p[0], a[1] * u + b[1] * v + c[1] * w - p[1], a[2] * u + b[2] * v + c[2] * w - p[2]];
  return [dot(q, q), u, v, w];
}

// ---- low ----
{
  await MeshoptSimplifier.ready;
  const doc = await io.read(SRC);
  const root = doc.getRoot(), prim = root.listMeshes()[0].listPrimitives()[0], buf = root.listBuffers()[0];
  const pos = prim.getAttribute('POSITION').getArray(), nrm = prim.getAttribute('NORMAL').getArray(), uv = prim.getAttribute('TEXCOORD_0').getArray();
  const jn = prim.getAttribute('JOINTS_0').getArray(), wt = prim.getAttribute('WEIGHTS_0').getArray(), idx = prim.getIndices().getArray(), n = pos.length / 3;
  // weld on position
  const S = 1e6, key = (i) => `${Math.round(pos[i * 3] * S)},${Math.round(pos[i * 3 + 1] * S)},${Math.round(pos[i * 3 + 2] * S)}`;
  const wmap = new Map(), vw = new Uint32Array(n), wfirst = [];
  for (let i = 0; i < n; i++) { const k = key(i); let g = wmap.get(k); if (g === undefined) { g = wfirst.length; wmap.set(k, g); wfirst.push(i); } vw[i] = g; }
  const wpos = new Float32Array(wfirst.length * 3); wfirst.forEach((o, g) => { wpos[g * 3] = pos[o * 3]; wpos[g * 3 + 1] = pos[o * 3 + 1]; wpos[g * 3 + 2] = pos[o * 3 + 2]; });
  const widx = new Uint32Array(idx.length); for (let i = 0; i < idx.length; i++) widx[i] = vw[idx[i]];
  const [out, err] = MeshoptSimplifier.simplify(widx, wpos, 3, LOW_TRIS * 3, +(process.env.LOW_ERR || 0.05), (process.env.LOW_FLAGS || '').split(',').filter(Boolean));
  const T = out.length / 3; console.log('welded verts', wfirst.length, 'low tris', T, 'err', err.toFixed(4));
  // spatial hash of source triangles
  const NT = idx.length / 3, cell = 0.0004, grid = new Map(), tri = (t) => [0, 1, 2].map((k) => [pos[idx[t * 3 + k] * 3], pos[idx[t * 3 + k] * 3 + 1], pos[idx[t * 3 + k] * 3 + 2]]);
  const cellOf = (x) => Math.floor(x / cell);
  for (let t = 0; t < NT; t++) {
    const [a, b, c] = tri(t); const lo = [0, 1, 2].map((d) => cellOf(Math.min(a[d], b[d], c[d]))), hi = [0, 1, 2].map((d) => cellOf(Math.max(a[d], b[d], c[d])));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = `${x},${y},${z}`; (grid.get(k) || grid.set(k, []).get(k)).push(t); }
  }
  const nearest = (p) => {
    let best = null;
    for (let r = 0; r < 6 && !best; r++) {
      const cx = cellOf(p[0]), cy = cellOf(p[1]), cz = cellOf(p[2]);
      for (let x = cx - r; x <= cx + r; x++) for (let y = cy - r; y <= cy + r; y++) for (let z = cz - r; z <= cz + r; z++) {
        const l = grid.get(`${x},${y},${z}`); if (!l) continue;
        for (const t of l) { const [a, b, c] = tri(t), r2 = closestBary(p, a, b, c); if (!best || r2[0] < best.d) best = { d: r2[0], t, u: r2[1], v: r2[2], w: r2[3] }; }
      }
    }
    return best;
  };
  const oPos = new Float32Array(T * 9), oNrm = new Float32Array(T * 9), oUv = new Float32Array(T * 6), oJ = new Uint16Array(T * 12), oW = new Float32Array(T * 12), oIdx = new Uint16Array(T * 3);
  for (let t = 0; t < T; t++) {
    const P = [0, 1, 2].map((k) => [wpos[out[t * 3 + k] * 3], wpos[out[t * 3 + k] * 3 + 1], wpos[out[t * 3 + k] * 3 + 2]]);
    const cen = [0, 1, 2].map((d) => (P[0][d] + P[1][d] + P[2][d]) / 3), ns = nearest(cen), st = ns.t;
    for (let k = 0; k < 3; k++) {
      const [a, b, c] = tri(st), r2 = closestBary(P[k], a, b, c), bw = [r2[1], r2[2], r2[3]], vi = [0, 1, 2].map((m) => idx[st * 3 + m]), o = t * 3 + k, src = wfirst[out[t * 3 + k]];
      oPos.set(P[k], o * 3);
      let nx = 0, ny = 0, nz = 0, u = 0, v = 0;
      for (let m = 0; m < 3; m++) { nx += nrm[vi[m] * 3] * bw[m]; ny += nrm[vi[m] * 3 + 1] * bw[m]; nz += nrm[vi[m] * 3 + 2] * bw[m]; u += uv[vi[m] * 2] * bw[m]; v += uv[vi[m] * 2 + 1] * bw[m]; }
      const nl = Math.hypot(nx, ny, nz) || 1; oNrm.set([nx / nl, ny / nl, nz / nl], o * 3); oUv.set([u, v], o * 2);
      for (let q = 0; q < 4; q++) { oJ[o * 4 + q] = jn[src * 4 + q]; oW[o * 4 + q] = wt[src * 4 + q]; }
      oIdx[o] = o;
    }
  }
  const setAttr = (sem, arr, type, norm) => prim.setAttribute(sem, doc.createAccessor().setType(type).setArray(arr).setBuffer(buf).setNormalized(!!norm));
  setAttr('POSITION', oPos, 'VEC3'); setAttr('NORMAL', oNrm, 'VEC3'); setAttr('TEXCOORD_0', oUv, 'VEC2'); setAttr('JOINTS_0', oJ, 'VEC4'); setAttr('WEIGHTS_0', oW, 'VEC4');
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(oIdx).setBuffer(buf));
  const mat = root.listMaterials()[0];
  await recode(texOf(doc, /basecolor/i), 512, 85);
  mat.setNormalTexture(null).setOcclusionTexture(null).setMetallicRoughnessTexture(null).setMetallicFactor(0.2).setRoughnessFactor(0.45);
  await doc.transform(prune(), dedup());
  await io.write('assets/tripo/robo_low.glb', doc);
  console.log('robo_low.glb', fs.statSync('assets/tripo/robo_low.glb').size, 'bytes', 'verts', T * 3);
}
