// Builds assets/tripo/robo_anims.glb (animation clips only, no mesh) from Mixamo FBX files.
//   node tools/mixamo-anims.mjs [fbxDir=assets_src/tripo/mixamo] [out=assets/tripo/robo_anims.glb] [--keep-motion=roll,dash] [--tol=0.0005]
// Each <clip>.fbx (or <clip>_user.fbx) becomes an animation named <clip> (lowercase_snake_case). Reruns rebuild everything from
// the folder, so dropping more FBX files in and rerunning simply adds the missing clips. FBX -> glTF goes through FBX2glTF
// (cached in <fbxDir>/_glb). Channels are retargeted by node NAME onto the skeleton of assets/tripo/robo_rigged.glb (mesh/skin
// removed). Scale tracks and non-hip translation tracks are dropped; hip X/Z root motion is removed (kept for --keep-motion clips).
// Env: FBX2GLTF = path to FBX2glTF.exe.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { resample, prune, dedup } from '@gltf-transform/functions';

const args = process.argv.slice(2);
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || '').split('=')[1] ?? d;
const pos = args.filter((a) => !a.startsWith('--'));
const dir = path.resolve(pos[0] || 'assets_src/tripo/mixamo');
const outFile = path.resolve(pos[1] || 'assets/tripo/robo_anims.glb');
const rigFile = path.resolve('assets/tripo/robo_rigged.glb');
const keepMotion = new Set(opt('keep-motion', '').split(',').filter(Boolean));
const tol = Number(opt('tol', '0.0005'));
const FBX2GLTF = process.env.FBX2GLTF || 'C:\\Users\\grtaylor\\AppData\\Local\\Temp\\gt\\node_modules\\fbx2gltf\\bin\\Windows_NT\\FBX2glTF.exe';
const HIPS = 'mixamorig:Hips';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const glbDir = path.join(dir, '_glb');
fs.mkdirSync(glbDir, { recursive: true });

const clips = fs.readdirSync(dir)
  .filter((f) => /\.fbx$/i.test(f))
  .map((f) => ({ file: f, name: f.replace(/\.fbx$/i, '').replace(/_user$/, '').toLowerCase() }))
  .filter((c) => /^[a-z0-9_]+$/.test(c.name));

// Skeleton-only target document
const out = await io.read(rigFile);
const root = out.getRoot();
for (const n of root.listNodes()) { if (n.getMesh() && !n.listChildren().length) n.dispose(); else { n.setMesh(null); n.setSkin(null); } }
root.listSkins().forEach((s) => s.dispose());
root.listMeshes().forEach((m) => m.dispose());
await out.transform(prune({ keepLeaves: true }));
const buffer = out.createBuffer();
const byName = new Map(root.listNodes().map((n) => [n.getName(), n]));
if (!byName.has(HIPS)) throw new Error(`${rigFile} has no ${HIPS}`);

const report = [];
for (const c of clips) {
  const fbx = path.join(dir, c.file);
  const glb = path.join(glbDir, `${c.name}.glb`);
  if (!fs.existsSync(glb) || fs.statSync(glb).mtimeMs < fs.statSync(fbx).mtimeMs) {
    const r = spawnSync(FBX2GLTF, ['--binary', '--input', fbx, '--output', path.join(glbDir, c.name)], { encoding: 'utf8' });
    if (r.status !== 0 || !fs.existsSync(glb)) { report.push({ clip: c.name, status: 'convert-failed' }); continue; }
  }
  const src = await io.read(glb);
  const sa = src.getRoot().listAnimations()[0];
  if (!sa) { report.push({ clip: c.name, status: 'no-animation' }); continue; }
  const anim = out.createAnimation(c.name);
  let used = 0, skipped = 0;
  for (const ch of sa.listChannels()) {
    const path_ = ch.getTargetPath();
    const nodeName = ch.getTargetNode()?.getName();
    const node = byName.get(nodeName);
    if (!node) { skipped++; continue; }
    if (path_ === 'scale') continue;
    if (path_ === 'translation' && nodeName !== HIPS) continue;
    const s = ch.getSampler();
    const times = s.getInput().getArray().slice();
    const vals = s.getOutput().getArray().slice();
    if (path_ === 'translation' && !keepMotion.has(c.name)) {
      const n = times.length;
      const dx = vals[(n - 1) * 3] - vals[0], dz = vals[(n - 1) * 3 + 2] - vals[2];
      const loop = !/^(jump|land|roll|dash|throw|catch|punch|kick|hit|death|stagger|electrocute|spawn|turn)/.test(c.name);
      for (let i = 0; i < n; i++) {
        const t = loop ? i / Math.max(1, n - 1) : 0;
        vals[i * 3] = vals[i * 3] - vals[0] - dx * t;
        vals[i * 3 + 2] = vals[i * 3 + 2] - vals[2] - dz * t;
      }
    }
    const comps = path_ === 'rotation' ? 4 : 3;
    const inAcc = out.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(times);
    const outAcc = out.createAccessor().setBuffer(buffer).setType(comps === 4 ? 'VEC4' : 'VEC3').setArray(vals);
    const sampler = out.createAnimationSampler().setInput(inAcc).setOutput(outAcc).setInterpolation('LINEAR');
    anim.addSampler(sampler).addChannel(out.createAnimationChannel().setTargetNode(node).setTargetPath(path_).setSampler(sampler));
    used++;
  }
  report.push({ clip: c.name, status: 'ok', channels: used, skipped, duration: +Math.max(...anim.listSamplers().map((s) => s.getInput().getMax([])[0])).toFixed(2) });
}

await out.transform(resample({ tolerance: tol }), dedup(), prune({ keepLeaves: true }));
fs.mkdirSync(path.dirname(outFile), { recursive: true });
await io.write(outFile, out);
for (const r of report) console.log(r.clip.padEnd(16), r.status, r.channels ?? '', r.duration ?? '');
console.log(`${root.listAnimations().length} clips -> ${path.relative('.', outFile)} (${(fs.statSync(outFile).size / 1048576).toFixed(2)} MB)`);
