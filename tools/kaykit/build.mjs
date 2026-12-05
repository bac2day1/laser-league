// Builds the game's KayKit assets from the (git-ignored) source collection in assets_src/:
//   assets/kk/c/<id>.glb   one merged skinned mesh per hero (1 draw call), no texture
//   assets/kk/p/<id>.png   the hero's 512px palette (runtime recolours the team tiles)
//   assets/kk/anims.glb    the shared animation clips every hero plays
//   shared/kkroster.js     generated roster data (id, name, team tiles, height) used by client and server
// usage: node tools/kaykit/build.mjs [--anims] [--only id,id]      (Blender 5.x required for the merge step; set BLENDER to override its path)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, resample, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { tileArea, teamTiles } from './palette.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const SRC = path.join(ROOT, 'assets_src', 'kaykit', 'The Complete KayKit Collection v8');
const TMP = path.join(ROOT, 'assets_src', 'kaykit', '_build');
const OUT = path.join(ROOT, 'assets', 'kk');
const BLENDER = process.env.BLENDER || 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
const args = process.argv.slice(2), only = args.includes('--only') ? new Set(args[args.indexOf('--only') + 1].split(',')) : null, animsOnly = args.includes('--anims');
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
for (const d of ['c', 'p']) fs.mkdirSync(path.join(OUT, d), { recursive: true }); fs.mkdirSync(TMP, { recursive: true });

// ---- shared animations (Rig_Medium): every clip the game plays, merged into one resampled, compressed file
const CLIPS = ['Idle_A', 'Idle_B', 'Running_A', 'Running_B', 'Walking_A', 'Walking_Backwards', 'Running_Strafe_Left', 'Running_Strafe_Right', 'Throw', 'PickUp', 'Interact', 'Use_Item', 'Hit_A', 'Hit_B', 'Death_A', 'Death_B', 'Dodge_Forward', 'Dodge_Backward', 'Dodge_Left', 'Dodge_Right', 'Jump_Idle', 'Jump_Start', 'Jump_Land', 'Jump_Full_Short', 'Melee_Unarmed_Attack_Kick', 'Melee_Unarmed_Attack_Punch_A', 'Melee_Unarmed_Idle', 'Melee_Block', 'Melee_Block_Hit', 'Melee_1H_Attack_Slice_Horizontal', 'Melee_2H_Attack_Spin', 'Ranged_Magic_Raise', 'Ranged_Magic_Shoot', 'Ranged_Magic_Spellcasting', 'Ranged_Magic_Summon', 'Ranged_1H_Aiming', 'Lie_Down', 'Lie_Idle', 'Lie_StandUp', 'Cheering', 'Waving', 'Push_Ups', 'Sit_Ups', 'Skeletons_Taunt', 'Skeletons_Death_Resurrect', 'Spawn_Ground', 'Spawn_Air', 'Crouching', 'Sneaking'];
async function buildAnims() {
  const A = path.join(SRC, 'KayKit Character Animations 1.1', 'Animations', 'gltf', 'Rig_Medium', 'Rig_Medium_'), keep = new Set(CLIPS);
  const base = await io.read(A + 'General.glb'), root = base.getRoot();
  for (const a of root.listAnimations()) if (!keep.has(a.getName())) a.dispose();
  const byName = new Map(root.listNodes().map((n) => [n.getName(), n]));
  for (const set of ['MovementBasic', 'MovementAdvanced', 'Simulation', 'CombatMelee', 'CombatRanged', 'Special']) {
    const d = await io.read(A + set + '.glb');
    for (const a of d.getRoot().listAnimations()) {
      if (!keep.has(a.getName())) continue;
      const na = base.createAnimation(a.getName());
      for (const ch of a.listChannels()) {
        const tn = byName.get(ch.getTargetNode()?.getName()); if (!tn) continue; // the free mannequin lacks hand-slot bones: those tracks are skipped
        const s = ch.getSampler(), o = s.getOutput(), ns = base.createAnimationSampler().setInterpolation(s.getInterpolation());
        ns.setInput(base.createAccessor().setType('SCALAR').setArray(s.getInput().getArray().slice())).setOutput(base.createAccessor().setType(o.getType()).setArray(o.getArray().slice()));
        na.addSampler(ns).addChannel(base.createAnimationChannel().setTargetNode(tn).setTargetPath(ch.getTargetPath()).setSampler(ns));
      }
    }
  }
  for (const m of root.listMeshes()) m.dispose(); for (const s of root.listSkins()) s.dispose(); // bones only: heroes bring their own mesh
  await base.transform(resample({ tolerance: 0.0005 }), prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(path.join(OUT, 'anims.glb'), base);
  const have = new Set(root.listAnimations().map((a) => a.getName())), miss = CLIPS.filter((c) => !have.has(c));
  console.log(`anims.glb  ${have.size} clips  ${Math.round(fs.statSync(path.join(OUT, 'anims.glb')).size / 1024)} KB${miss.length ? '  MISSING ' + miss : ''}`);
}

// ---- heroes
function sourcePalette(srcGlb) {
  const b = fs.readFileSync(srcGlb), jl = b.readUInt32LE(12), J = JSON.parse(b.toString('utf8', 20, 20 + jl)), im = J.images?.[0];
  if (!im) { // some Mystery Monthly heroes ship the palette only as a loose PNG next to the model
    const dirs = [path.dirname(srcGlb), path.join(path.dirname(srcGlb), '..', 'textures')], key = path.basename(srcGlb, '.glb').toLowerCase().replace(/_.*|costume|raider|[^a-z]/g, '');
    const pngs = dirs.flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /\.png$/i.test(f)).map((f) => path.join(d, f)) : []));
    const pick = pngs.find((f) => path.basename(f).toLowerCase().includes(key)) || pngs[0];
    if (!pick) throw new Error('no texture for ' + srcGlb);
    return pick;
  }
  if (im.uri) return path.join(path.dirname(srcGlb), decodeURIComponent(im.uri));
  const bv = J.bufferViews[im.bufferView], bin = 20 + jl + ((4 - (jl % 4)) % 4) + 8, o = bin + (bv.byteOffset || 0);
  return Buffer.from(b.subarray(o, o + bv.byteLength));
}
// KayKit ships alternate outfits as extra palette PNGs (e.g. knight_texture_alt_A.png, hiker_texture_b.png) with the same UV layout; find one for a hero
const norm = (t) => t.toLowerCase().replace(/[^a-z]/g, '');
const packPngs = new Map();
function altPalette(h) {
  const pack = h.src.split('/')[0];
  if (!packPngs.has(pack)) { const out = []; (function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.png$/i.test(f.name) && !/fbx|obj|unity/i.test(p)) out.push(p); } })(path.join(SRC, pack)); packPngs.set(pack, out); }
  const files = packPngs.get(pack), id = norm(h.id);
  for (let L = id.length; L >= 3; L--) {
    const pre = id.slice(0, L) + 'texture', hits = files.filter((f) => norm(path.basename(f, '.png')).startsWith(pre) && /_(alt(_a)?|b)\.png$/i.test(f));
    if (hits.length) return hits.sort((a, b) => (/alt_a/i.test(a) ? 0 : /alt/i.test(a) ? 1 : 2) - (/alt_a/i.test(b) ? 0 : /alt/i.test(b) ? 1 : 2))[0];
  }
  return null;
}
async function buildHeroes() {
  const roster = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'roster.src.json'), 'utf8')).filter((h) => !only || only.has(h.id));
  fs.writeFileSync(path.join(TMP, 'jobs.json'), JSON.stringify(roster.map((h) => ({ src: path.join(SRC, h.src), dst: path.join(TMP, h.id + '.glb') }))));
  const r = spawnSync(BLENDER, ['--background', '--python', path.join(import.meta.dirname, 'join.py'), '--', path.join(TMP, 'jobs.json')], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) { console.error(r.stdout.slice(-2000), r.stderr.slice(-2000)); throw new Error('blender failed'); }
  const out = [];
  for (const h of roster) {
    const joined = path.join(TMP, h.id + '.glb'), pal = sourcePalette(path.join(SRC, h.src));
    const palPng = await sharp(pal).resize(512, 512, { kernel: 'nearest' }).png({ compressionLevel: 9 }).toBuffer();
    fs.writeFileSync(path.join(OUT, 'p', h.id + '.png'), palPng);
    const altSrc = altPalette(h); if (altSrc) fs.writeFileSync(path.join(OUT, 'p', h.id + '_b.png'), await sharp(altSrc).resize(512, 512, { kernel: 'nearest' }).png({ compressionLevel: 9 }).toBuffer()); else fs.rmSync(path.join(OUT, 'p', h.id + '_b.png'), { force: true });
    const { area, tot, height } = await tileArea(joined), tt = await teamTiles(pal, area, tot);
    const doc = await io.read(joined);
    for (const m of doc.getRoot().listMaterials()) m.setBaseColorTexture(null); // the palette is applied at runtime so it can be recoloured
    await doc.transform(prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' })); // keep UVs: the palette is applied at runtime
    const dst = path.join(OUT, 'c', h.id + '.glb'); await io.write(dst, doc);
    const meshes = doc.getRoot().listMeshes().length, skins = doc.getRoot().listSkins().length;
    out.push({ id: h.id, name: h.name, pack: h.pack, team: tt.tiles, cover: +tt.cover.toFixed(2), h: +height.toFixed(3), alt: !!altSrc });
    console.log(h.id.padEnd(22), `${Math.round(fs.statSync(dst).size / 1024)} KB`, `meshes ${meshes} skins ${skins}`, `team tiles ${tt.tiles.join(',') || '-'} (${Math.round(tt.cover * 100)}%)`);
  }
  return out;
}

await buildAnims();
if (!animsOnly) {
  const heroes = await buildHeroes();
  if (!only) {
    const body = heroes.map((h) => `  ${JSON.stringify(h)},`).join('\n');
    fs.writeFileSync(path.join(ROOT, 'shared', 'kkroster.js'), `// GENERATED by tools/kaykit/build.mjs: one entry per hero. team = palette tiles recoloured to the team colour, cover = share of the surface they paint, h = model height, alt = ships a real alternate palette (p/<id>_b.png).\nexport const HEROES = [\n${body}\n];\n`);
  }
}
