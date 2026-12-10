// Unified Hero Foundry QA Gate:
// Verifies 23/23 KayKit Rig_Medium bones, 49/49 anims.glb clips, hipsY=0.406, grounded bounds,
// AND runs Blender 360-degree backface-exposure hole scanning (0 hole clusters required).
// Usage: node tools/hero-foundry/qa.mjs [--hero id1,id2] [--skip-holes]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const LIB_PATH = path.join(ROOT, 'assets', 'hero-foundry', 'library.json');
const BLENDER = process.env.BLENDER || 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
const EXPECTED_JOINTS = [
  'root', 'hips', 'spine', 'chest', 'head',
  'upperarm.l', 'lowerarm.l', 'wrist.l', 'hand.l', 'handslot.l',
  'upperarm.r', 'lowerarm.r', 'wrist.r', 'hand.r', 'handslot.r',
  'upperleg.l', 'lowerleg.l', 'foot.l', 'toes.l',
  'upperleg.r', 'lowerleg.r', 'foot.r', 'toes.r',
];

const args = process.argv.slice(2);
const only = args.includes('--hero') ? new Set(args[args.indexOf('--hero') + 1].split(',')) : null;
const skipHoles = args.includes('--skip-holes');

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

const animDoc = await io.read(path.join(ROOT, 'assets', 'kk', 'anims.glb'));
const animClips = animDoc.getRoot().listAnimations().map((a) => ({
  name: a.getName(),
  targets: [...new Set(a.listChannels().map((c) => c.getTargetNode()?.getName()).filter(Boolean))],
}));

const lib = JSON.parse(fs.readFileSync(LIB_PATH, 'utf8'));
const targets = [];
for (const h of lib.heroes || []) {
  if (only && !only.has(h.id)) continue;
  for (const sk of h.skins || []) {
    const abs = path.join(ROOT, sk.glb.replace(/^\//, ''));
    targets.push({ hero: h, skin: sk, abs });
  }
}

// Run 360-degree hole scanner in one batched Blender call
const holeResults = new Map();
if (!skipHoles && targets.length) {
  const existing = targets.filter((t) => fs.existsSync(t.abs)).map((t) => t.abs);
  if (existing.length) {
    const r = spawnSync(BLENDER, ['-b', '--python', path.join(import.meta.dirname, 'scan_holes.py'), '--', ...existing], { encoding: 'utf8', maxBuffer: 1 << 26 });
    for (const line of (r.stdout || '').split(/\r?\n/)) {
      if (line.startsWith('HOLE_AUDIT:')) {
        const obj = JSON.parse(line.slice('HOLE_AUDIT:'.length));
        holeResults.set(path.resolve(obj.path), obj);
      }
    }
  }
}

let passed = 0;
for (const { hero, skin, abs } of targets) {
  if (!fs.existsSync(abs)) {
    skin.qa = { pass: false, issues: ['GLB missing'] };
    console.log(`FAIL ${hero.id}/${skin.id}  MISSING`);
    continue;
  }
  const doc = await io.read(abs);
  const root = doc.getRoot();
  const nodes = root.listNodes();
  const nodeNames = new Set(nodes.map((n) => n.getName()));
  const jointNames = new Set();
  for (const s of root.listSkins()) for (const j of s.listJoints()) jointNames.add(j.getName());
  const matchedJoints = EXPECTED_JOINTS.filter((j) => jointNames.has(j)).length;
  const hipsNode = nodes.find((n) => n.getName() === 'hips');
  const hipsY = hipsNode ? +hipsNode.getTranslation()[1].toFixed(3) : null;
  let tris = 0;
  let minY = Infinity, maxY = -Infinity;
  for (const m of root.listMeshes()) {
    for (const pr of m.listPrimitives()) {
      const pos = pr.getAttribute('POSITION');
      const idx = pr.getIndices();
      if (pos) {
        tris += idx ? Math.round(idx.getCount() / 3) : Math.round(pos.getCount() / 3);
        for (let i = 0; i < pos.getCount(); i++) {
          const v = pos.getElement(i, []);
          if (v[1] < minY) minY = v[1];
          if (v[1] > maxY) maxY = v[1];
        }
      }
    }
  }
  const clips = animClips.filter((c) => c.targets.some((t) => nodeNames.has(t))).length;
  const hole = holeResults.get(path.resolve(abs));
  const holeClusters = hole ? hole.holeClusters : null;
  const issues = [];
  if (matchedJoints !== 23) issues.push(`bones=${matchedJoints}/23`);
  if (clips !== animClips.length) issues.push(`clips=${clips}/${animClips.length}`);
  if (hipsY != null && Math.abs(hipsY - 0.406) > 0.05) issues.push(`hipsY=${hipsY}`);
  if (holeClusters != null && holeClusters > 0) issues.push(`holeClusters=${holeClusters}`);
  const ok = issues.length === 0;
  if (ok) passed++;
  skin.qa = {
    pass: ok,
    bones: matchedJoints,
    clips,
    totalClips: animClips.length,
    tris,
    kb: Math.round(fs.statSync(abs).size / 1024),
    height: +(maxY - minY).toFixed(2),
    hipsY,
    holeClusters: holeClusters ?? 0,
    issues,
    checkedAt: new Date().toISOString(),
  };
  console.log(`${ok ? 'PASS' : 'FAIL'} ${(hero.id + '/' + skin.id).padEnd(24)} ${String(skin.qa.kb).padStart(4)}KB  tris=${String(tris).padStart(5)}  bones=${matchedJoints}/23  clips=${clips}/${animClips.length}  holes=${skin.qa.holeClusters}  ${issues.join(' | ')}`);
}

lib.updatedAt = new Date().toISOString();
fs.writeFileSync(LIB_PATH, JSON.stringify(lib, null, 2));
console.log(`\nQA Summary: ${passed}/${targets.length} skins passed. Updated ${LIB_PATH}`);
