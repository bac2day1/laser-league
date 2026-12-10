// Validates every council seat's exported hero GLBs against the KayKit Rig_Medium contract
// and writes assets/council-heroes/audit.json for the Character Sheet viewer.
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const BASE = path.join(ROOT, 'assets', 'council-heroes');
const SEATS = ['opus', 'astra', 'neon'];
const HERO_IDS = ['titan', 'pulse', 'shade', 'striker', 'blaze', 'volt', 'phantom'];
const EXPECTED_JOINTS = [
  'root', 'hips', 'spine', 'chest', 'head',
  'upperarm.l', 'lowerarm.l', 'wrist.l', 'hand.l', 'handslot.l',
  'upperarm.r', 'lowerarm.r', 'wrist.r', 'hand.r', 'handslot.r',
  'upperleg.l', 'lowerleg.l', 'foot.l', 'toes.l',
  'upperleg.r', 'lowerleg.r', 'foot.r', 'toes.r',
];

await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

const animDoc = await io.read(path.join(ROOT, 'assets', 'kk', 'anims.glb'));
const animClips = animDoc.getRoot().listAnimations().map((a) => ({
  name: a.getName(),
  targets: [...new Set(a.listChannels().map((c) => c.getTargetNode()?.getName()).filter(Boolean))],
}));

async function inspectGlb(filePath) {
  if (!fs.existsSync(filePath)) return { exists: false };
  const stat = fs.statSync(filePath);
  try {
    const doc = await io.read(filePath);
    const root = doc.getRoot();
    const nodes = root.listNodes();
    const nodeNames = new Set(nodes.map((n) => n.getName()));
    const skins = root.listSkins();
    const jointNames = new Set();
    for (const s of skins) for (const j of s.listJoints()) jointNames.add(j.getName());

    const matchedJoints = EXPECTED_JOINTS.filter((j) => jointNames.has(j));
    const missingJoints = EXPECTED_JOINTS.filter((j) => !jointNames.has(j));

    const hipsNode = nodes.find((n) => n.getName() === 'hips');
    const hipsY = hipsNode ? +hipsNode.getTranslation()[1].toFixed(3) : null;

    let verts = 0, tris = 0, skinnedPrims = 0, totalPrims = 0;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const m of root.listMeshes()) {
      for (const pr of m.listPrimitives()) {
        totalPrims++;
        const pos = pr.getAttribute('POSITION');
        const idx = pr.getIndices();
        const jAttr = pr.getAttribute('JOINTS_0');
        const wAttr = pr.getAttribute('WEIGHTS_0');
        if (jAttr && wAttr) skinnedPrims++;
        if (pos) {
          verts += pos.getCount();
          tris += idx ? Math.round(idx.getCount() / 3) : Math.round(pos.getCount() / 3);
          for (let i = 0; i < pos.getCount(); i++) {
            const v = pos.getElement(i, []);
            for (let k = 0; k < 3; k++) {
              if (v[k] < min[k]) min[k] = v[k];
              if (v[k] > max[k]) max[k] = v[k];
            }
          }
        }
      }
    }

    const compatClips = animClips.filter((c) => c.targets.some((t) => nodeNames.has(t))).length;
    const height = Number.isFinite(max[1]) ? +(max[1] - min[1]).toFixed(3) : 0;
    const width = Number.isFinite(max[0]) ? +(max[0] - min[0]).toFixed(3) : 0;
    const feetY = Number.isFinite(min[1]) ? +min[1].toFixed(3) : null;

    const issues = [];
    if (missingJoints.length) issues.push(`Missing ${missingJoints.length} joints: ${missingJoints.slice(0, 5).join(', ')}`);
    if (skins.length === 0) issues.push('No skin found');
    if (skinnedPrims === 0) issues.push('No skinned primitives');
    if (hipsY != null && Math.abs(hipsY - 0.406) > 0.08) issues.push(`hips.y=${hipsY} (expected ~0.406)`);
    if (height < 1.2 || height > 3.2) issues.push(`Unusual height=${height}m`);
    if (feetY != null && Math.abs(feetY) > 0.15) issues.push(`Feet offset Y=${feetY}m`);

    return {
      exists: true,
      kb: Math.round(stat.size / 1024),
      meshes: root.listMeshes().length,
      materials: root.listMaterials().length,
      skins: skins.length,
      verts,
      tris,
      joints: matchedJoints.length,
      expectedJoints: EXPECTED_JOINTS.length,
      missingJoints,
      compatClips,
      totalClips: animClips.length,
      hipsY,
      height,
      width,
      feetY,
      pass: issues.length === 0,
      issues,
    };
  } catch (err) {
    return { exists: true, kb: Math.round(stat.size / 1024), pass: false, issues: [String(err.message || err)] };
  }
}

const report = { generatedAt: new Date().toISOString(), totalClips: animClips.length, seats: {} };
for (const seat of SEATS) {
  const dir = path.join(BASE, seat);
  const manifestPath = path.join(dir, 'manifest.json');
  const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null;
  const heroes = {};
  let passed = 0;
  for (const id of HERO_IDS) {
    const res = await inspectGlb(path.join(dir, `${id}.glb`));
    heroes[id] = res;
    if (res.pass) passed++;
  }
  report.seats[seat] = {
    manifestPresent: Boolean(manifest),
    previewPresent: fs.existsSync(path.join(dir, 'preview.png')),
    passed,
    total: HERO_IDS.length,
    heroes,
  };
  console.log(`\n=== ${seat.toUpperCase()} (${passed}/${HERO_IDS.length} passed) ===`);
  for (const id of HERO_IDS) {
    const h = heroes[id];
    if (!h.exists) console.log(`  ${id.padEnd(9)} MISSING`);
    else console.log(`  ${id.padEnd(9)} ${h.pass ? 'PASS' : 'WARN'}  ${String(h.kb).padStart(4)}KB  tris=${String(h.tris).padStart(5)}  bones=${h.joints}/23  clips=${h.compatClips}/${h.totalClips}  h=${h.height}m  w=${h.width}m  hipsY=${h.hipsY}  ${h.issues.join(' | ')}`);
  }
}

fs.writeFileSync(path.join(BASE, 'audit.json'), JSON.stringify(report, null, 2));
console.log('\nWrote', path.join(BASE, 'audit.json'));
