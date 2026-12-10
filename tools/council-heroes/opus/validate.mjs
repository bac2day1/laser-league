// Contract validator for the Opus council heroes: compares every exported GLB against assets/kk/anims.glb
// (the shared 49-clip Rig_Medium library) at the glTF level — exactly what a three.js AnimationMixer sees.
// usage: node tools/council-heroes/opus/validate.mjs
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '../../..');
const OUT = path.join(ROOT, 'assets/council-heroes/opus');
const IDS = ['titan', 'pulse', 'shade', 'striker', 'blaze', 'volt', 'phantom'];
const BONES = ['root', 'hips', 'spine', 'chest', 'head', 'upperarm.l', 'lowerarm.l', 'wrist.l', 'hand.l', 'handslot.l', 'upperarm.r', 'lowerarm.r',
  'wrist.r', 'hand.r', 'handslot.r', 'upperleg.l', 'lowerleg.l', 'foot.l', 'toes.l', 'upperleg.r', 'lowerleg.r', 'foot.r', 'toes.r'];

function readGlb(file) {
  const b = fs.readFileSync(file);
  const jl = b.readUInt32LE(12);
  const json = JSON.parse(b.slice(20, 20 + jl).toString());
  const bin = b.slice(20 + jl + 8);
  return { json, bin };
}

function accessor({ json, bin }, i) {
  const a = json.accessors[i];
  const bv = json.bufferViews[a.bufferView];
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
  const T = { 5126: Float32Array, 5123: Uint16Array, 5121: Uint8Array, 5125: Uint32Array }[a.componentType];
  const stride = bv.byteStride || comps * T.BYTES_PER_ELEMENT;
  const out = [];
  for (let k = 0; k < a.count; k++) {
    const off = (bv.byteOffset || 0) + (a.byteOffset || 0) + k * stride;
    const row = [];
    for (let c = 0; c < comps; c++) {
      const o = off + c * T.BYTES_PER_ELEMENT;
      row.push(T === Float32Array ? bin.readFloatLE(o) : T === Uint16Array ? bin.readUInt16LE(o) : T === Uint8Array ? bin.readUInt8(o) : bin.readUInt32LE(o));
    }
    if (a.normalized && T !== Float32Array) for (let c = 0; c < comps; c++) row[c] /= T === Uint8Array ? 255 : 65535;
    out.push(row);
  }
  return out;
}

function trs(n) {
  return { t: n.translation || [0, 0, 0], r: n.rotation || [0, 0, 0, 1], s: n.scale || [1, 1, 1] };
}
const close = (a, b, eps = 1e-4) => a.every((v, i) => Math.abs(v - b[i]) < eps);
const closeQ = (a, b, eps = 1e-4) => close(a, b, eps) || close(a, b.map((v) => -v), eps);

const anims = readGlb(path.join(ROOT, 'assets/kk/anims.glb'));
const refNodes = Object.fromEntries(anims.json.nodes.filter((n) => BONES.includes(n.name)).map((n) => [n.name, n]));
const refParent = {};
anims.json.nodes.forEach((n) => (n.children || []).forEach((c) => (refParent[anims.json.nodes[c].name] = n.name)));
const clipTargets = new Set();
for (const a of anims.json.animations) for (const ch of a.channels) clipTargets.add(anims.json.nodes[ch.target.node].name);

let failed = 0;
const report = {};
for (const id of IDS) {
  const errs = [];
  const g = readGlb(path.join(OUT, `${id}.glb`));
  const J = g.json;
  const nodes = J.nodes;
  const parent = {};
  nodes.forEach((n) => (n.children || []).forEach((c) => (parent[nodes[c].name] = n.name)));
  const arm = nodes.find((n) => n.name === 'Rig_Medium');
  if (!arm) errs.push('no Rig_Medium node');
  if ((J.skins || []).length !== 1) errs.push(`skins=${(J.skins || []).length}`);
  const skin = J.skins[0];
  const jointNames = skin.joints.map((j) => nodes[j].name);
  if (jointNames.length !== 23 || !BONES.every((b) => jointNames.includes(b))) errs.push(`joints=${jointNames.length} ${jointNames}`);
  for (const b of BONES) {
    const n = nodes.find((x) => x.name === b);
    const r = refNodes[b];
    if (!n) { errs.push(`missing ${b}`); continue; }
    const A = trs(n), B = trs(r);
    if (!close(A.t, B.t) || !closeQ(A.r, B.r) || !close(A.s, B.s)) errs.push(`rest mismatch ${b}: ${JSON.stringify(A)} vs ${JSON.stringify(B)}`);
    if ((parent[b] || null) !== (refParent[b] || null)) errs.push(`parent mismatch ${b}: ${parent[b]} vs ${refParent[b]}`);
  }
  for (const t of clipTargets) if (BONES.includes(t) && !jointNames.includes(t)) errs.push(`clip target ${t} missing`);
  if ((J.animations || []).length) errs.push(`has ${J.animations.length} animations`);
  const meshNodes = nodes.filter((n) => n.mesh !== undefined);
  for (const mn of meshNodes) {
    const T = trs(mn);
    if (!close(T.t, [0, 0, 0]) || !closeQ(T.r, [0, 0, 0, 1]) || !close(T.s, [1, 1, 1])) errs.push(`mesh node ${mn.name} not identity`);
    if (mn.skin === undefined) errs.push(`mesh node ${mn.name} not skinned`);
  }
  // per-vertex weights: <=4 influences, normalised; rigid attachments
  const headIdx = jointNames.indexOf('head'), hipsIdx = jointNames.indexOf('hips');
  let verts = 0, maxDev = 0, headRigid = 0, hipsRigid = 0, tris = 0;
  const mats = new Set();
  for (const mn of meshNodes) {
    for (const p of J.meshes[mn.mesh].primitives) {
      mats.add(p.material);
      const W = accessor(g, p.attributes.WEIGHTS_0);
      const Jn = accessor(g, p.attributes.JOINTS_0);
      if (p.attributes.WEIGHTS_1 !== undefined) errs.push('more than 4 influences (WEIGHTS_1 present)');
      tris += J.accessors[p.indices].count / 3;
      W.forEach((w, k) => {
        const s = w.reduce((x, y) => x + y, 0);
        maxDev = Math.max(maxDev, Math.abs(1 - s));
        const big = w.map((x, c) => [x, Jn[k][c]]).filter(([x]) => x > 0.999);
        if (big.length && big[0][1] === headIdx) headRigid++;
        if (big.length && big[0][1] === hipsIdx) hipsRigid++;
      });
      verts += W.length;
    }
  }
  if (maxDev > 2e-3) errs.push(`weights not normalised (max dev ${maxDev})`);
  const matInfo = [...mats].map((m) => {
    const M = J.materials[m];
    return { name: M.name, alpha: M.alphaMode || 'OPAQUE', emissive: M.emissiveFactor, strength: M.extensions?.KHR_materials_emissive_strength?.emissiveStrength,
      baseAlpha: M.pbrMetallicRoughness?.baseColorFactor?.[3], tex: M.pbrMetallicRoughness?.baseColorTexture !== undefined };
  });
  if (!matInfo.some((m) => m.emissive && Math.max(...m.emissive) > 0.2)) errs.push('no emissive neon material');
  if (id !== 'phantom' && id !== 'shade' && !matInfo.some((m) => m.alpha === 'BLEND' && m.baseAlpha < 1)) errs.push('no translucent visor');
  if (!matInfo.some((m) => m.tex)) errs.push('no atlas texture');
  if ((J.images || []).some((im) => im.uri)) errs.push('external image uri (not self-contained)');
  report[id] = { verts, tris, headRigidVerts: headRigid, hipsRigidVerts: hipsRigid, materials: matInfo.map((m) => `${m.name}:${m.alpha}${m.strength ? ` emis×${m.strength}` : ''}`), errors: errs };
  if (errs.length) failed++;
  console.log(`${errs.length ? 'FAIL' : 'PASS'} ${id.padEnd(8)} verts=${verts} tris=${tris} headRigid=${headRigid} hipsRigid=${hipsRigid} mats=[${report[id].materials.join(', ')}]`);
  errs.forEach((e) => console.log('   -', e));
}
console.log(`\nclips in anims.glb: ${anims.json.animations.length}, animated bones: ${[...clipTargets].filter((t) => BONES.includes(t)).length}/23`);
process.exit(failed ? 1 : 0);
