// Builds the game's KayKit assets from the source collection kept in the sibling kaykit-library project:
//   assets/kk/c/<id>.glb   one merged skinned mesh per hero (1 draw call), no texture
//   assets/kk/p/<id>.png   the hero's 512px palette (runtime recolours the team tiles); <id>_1.png, _2.png... its other outfits; <id>@<material>[_n].png per-material extras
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
// The collection lives in the standalone KayKit Library project (override with KAYKIT_COLLECTION).
const SRC = process.env.KAYKIT_COLLECTION || path.resolve(ROOT, '..', 'kaykit-library', 'data', 'collection');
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
// A hero's textures as its model ships them: the main palette (every hero) plus, for a few, extra textures that belong to single materials
// (the Marksman's ghillie foliage and face net, the Action Figure's faces). Each is { name, data } where data is a PNG file path or a buffer.
function readSource(srcGlb) {
  const b = fs.readFileSync(srcGlb), jl = b.readUInt32LE(12), J = JSON.parse(b.toString('utf8', 20, 20 + jl));
  const bin = 20 + jl + ((4 - (jl % 4)) % 4) + 8, image = (im) => {
    if (im.uri) return path.join(path.dirname(srcGlb), decodeURIComponent(im.uri));
    const bv = J.bufferViews[im.bufferView], o = bin + (bv.byteOffset || 0);
    return Buffer.from(b.subarray(o, o + bv.byteLength));
  };
  const imgOf = (m) => { const t = m.pbrMetallicRoughness?.baseColorTexture; return t ? J.images[J.textures[t.index].source] : null; };
  if (!J.images?.length) { // some Mystery Monthly heroes ship the palette only as a loose PNG next to the model
    const dirs = [path.dirname(srcGlb), path.join(path.dirname(srcGlb), '..', 'textures')], key = path.basename(srcGlb, '.glb').toLowerCase().replace(/_.*|costume|raider|[^a-z]/g, '');
    const pngs = dirs.flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /\.png$/i.test(f)).map((f) => path.join(d, f)) : []));
    const pick = pngs.find((f) => path.basename(f).toLowerCase().includes(key)) || pngs[0];
    if (!pick) throw new Error('no texture for ' + srcGlb);
    return { main: { name: path.basename(pick, '.png'), data: pick }, extras: [] };
  }
  const first = J.images[0], main = { name: first.name || path.basename(first.uri || '', '.png'), data: image(first) }, extras = [];
  for (const m of J.materials || []) { const im = imgOf(m); if (im && im !== first && !extras.some((e) => e.mat === m.name)) extras.push({ mat: m.name, name: im.name || path.basename(im.uri || '', '.png'), data: image(im) }); }
  return { main, extras };
}
// KayKit ships outfits as extra palette PNGs with the same UV layout (knight_texture_alt_A..C, monstercostume_texture_B..D, hiker_texture_b, marksman_texture_desert...).
// Skin 0 is the model's own palette; the others are found next to it in the pack, in a fixed order.
const packPngs = new Map();
function packFiles(pack) {
  if (!packPngs.has(pack)) { const m = new Map(); (function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.png$/i.test(f.name) && !/fbx|obj|unity/i.test(p)) { const k = path.basename(f.name, '.png').toLowerCase(); if (!m.has(k)) m.set(k, p); } } })(path.join(SRC, pack)); packPngs.set(pack, m); }
  return packPngs.get(pack);
}
function skinsOf(h, stem) {
  const files = packFiles(h.src.split('/')[0]), s = stem.toLowerCase(), lettered = /_a$/.test(s), p = lettered ? s.slice(0, -2) : s;
  const cands = lettered ? ['b', 'c', 'd'].map((x) => ({ k: `${p}_${x}`, suf: `_${x}` })) : [{ k: `${p}_alt`, suf: '_alt' }, ...['a', 'b', 'c'].map((x) => ({ k: `${p}_alt_${x}`, suf: `_alt_${x}` })), { k: `${p}_b`, suf: '_b' }, { k: `${p}_desert`, suf: '_desert' }, { k: `${p}_snow`, suf: '_snow' }];
  return cands.filter((c) => files.has(c.k)).map((c) => ({ file: files.get(c.k), suf: c.suf, name: /desert|snow/.test(c.suf) ? c.suf.slice(1).toUpperCase() : null }));
}
const FINE = (f) => sharp(f).resize(512, 512, { kernel: 'nearest' }).png({ compressionLevel: 9 }).toBuffer();
async function buildHeroes() {
  const roster = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'roster.src.json'), 'utf8')).filter((h) => !only || only.has(h.id));
  fs.writeFileSync(path.join(TMP, 'jobs.json'), JSON.stringify(roster.map((h) => ({ src: path.join(SRC, h.src), dst: path.join(TMP, h.id + '.glb') }))));
  const r = spawnSync(BLENDER, ['--background', '--python', path.join(import.meta.dirname, 'join.py'), '--', path.join(TMP, 'jobs.json')], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) { console.error(r.stdout.slice(-2000), r.stderr.slice(-2000)); throw new Error('blender failed'); }
  const out = [];
  for (const h of roster) {
    const joined = path.join(TMP, h.id + '.glb'), src = readSource(path.join(SRC, h.src)), variants = skinsOf(h, src.main.name);
    const files = packFiles(h.src.split('/')[0]), dir = path.join(OUT, 'p'), mine = new RegExp(`^${h.id.replace(/[^a-z0-9]/g, '.')}(_\\d+|_b)?(@.+)?\\.png$`);
    for (const f of fs.readdirSync(dir)) if (mine.test(f)) fs.rmSync(path.join(dir, f)); // drop stale palettes from earlier builds
    const mains = [src.main.data, ...variants.map((v) => v.file)], { area, tot, height } = await tileArea(joined), teams = [];
    for (let k = 0; k < mains.length; k++) {
      fs.writeFileSync(path.join(dir, h.id + (k ? '_' + k : '') + '.png'), await FINE(mains[k]));
      teams.push((await teamTiles(mains[k], area, tot)).tiles);
    }
    const extra = {};
    for (const e of src.extras) { // per-material textures: one per skin (the base one when the pack ships no variant of it)
      const list = [];
      for (let k = 0; k < mains.length; k++) {
        const vf = k ? files.get(e.name.toLowerCase() + variants[k - 1].suf) : null, key = h.id + '@' + e.mat + (vf ? '_' + k : '');
        if (!k || vf) { const im = sharp(vf || e.data), meta = await im.metadata(), s = Math.min(1, 512 / Math.max(meta.width, meta.height)); fs.writeFileSync(path.join(dir, key + '.png'), await im.resize(Math.round(meta.width * s), Math.round(meta.height * s)).png({ compressionLevel: 9 }).toBuffer()); }
        list.push(k && !vf ? list[0] : key);
      }
      extra[e.mat] = list;
    }
    const tt = await teamTiles(src.main.data, area, tot), doc = await io.read(joined);
    for (const m of doc.getRoot().listMaterials()) m.setBaseColorTexture(null); // the palette is applied at runtime so it can be recoloured
    await doc.transform(prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' })); // keep UVs: the palette is applied at runtime
    const dst = path.join(OUT, 'c', h.id + '.glb'); await io.write(dst, doc);
    const meshes = doc.getRoot().listMeshes().length, skins = doc.getRoot().listSkins().length, entry = { id: h.id, name: h.name, pack: h.pack, team: tt.tiles, cover: +tt.cover.toFixed(2), h: +height.toFixed(3), skins: mains.length };
    if (mains.length > 1) entry.teams = teams;
    if (variants.some((v) => v.name)) entry.skinNames = ['ORIGINAL', ...variants.map((v, i) => v.name || 'ALT ' + (i + 1))];
    if (Object.keys(extra).length) entry.extra = extra;
    out.push(entry);
    console.log(h.id.padEnd(22), `${Math.round(fs.statSync(dst).size / 1024)} KB`, `meshes ${meshes} skins ${skins}`, `outfits ${mains.length}`, Object.keys(extra).length ? 'extra ' + Object.keys(extra) : '', `team tiles ${tt.tiles.join(',') || '-'} (${Math.round(tt.cover * 100)}%)`);
  }
  return out;
}

await buildAnims();
if (!animsOnly) {
  const heroes = await buildHeroes();
  if (!only) {
    const body = heroes.map((h) => `  ${JSON.stringify(h)},`).join('\n');
    fs.writeFileSync(path.join(ROOT, 'shared', 'kkroster.js'), `import { FOUNDRY_HEROES } from './foundry-roster.js';\n// GENERATED by tools/kaykit/build.mjs: one entry per hero. team = palette tiles recoloured to the team colour (teams = the same per outfit), cover = share of the surface they paint, h = model height, skins = number of outfits (p/<id>.png, _1, _2...), skinNames = optional outfit names, extra = per-material texture files for each outfit.\nconst BASE_HEROES = [\n${body}\n];\nexport const HEROES = [...FOUNDRY_HEROES, ...BASE_HEROES];\n`);
  }
}
