// Packs the props of each arena theme into ONE compressed GLB each (assets/kk/w/<theme>.glb): every prop is a named top-level node, all sharing the pack's palette texture.
// The client merges the placed props into a few static meshes, so a whole themed arena costs a handful of draw calls.
// usage: node tools/kaykit/worlds.mjs [theme,theme]      themes live in tools/kaykit/worlds.json: { id: { pack, props: [exact names or "re:<regex>"] } }
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, meshopt, getBounds, mergeDocuments } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
// The collection lives in the standalone KayKit Library project (override with KAYKIT_COLLECTION).
const SRC = process.env.KAYKIT_COLLECTION || path.resolve(ROOT, '..', 'kaykit-library', 'data', 'collection');
const OUT = path.join(ROOT, 'assets', 'kk', 'w');
fs.mkdirSync(OUT, { recursive: true });
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const themes = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'worlds.json'), 'utf8'));
const only = process.argv[2] ? new Set(process.argv[2].split(',')) : null;

const walk = (d, out = []) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p, out); else if (/\.gltf$/i.test(f.name)) out.push(p); } return out; };
const preferred = (hits) => hits.find((h) => /[\\/]gltf[\\/]/i.test(h) && !/fbx|obj|unity/i.test(h)) || hits[0];

for (const [id, T] of Object.entries(themes)) {
  if (only && !only.has(id)) continue;
  const byName = new Map(), srcs = [{ pack: T.pack, props: T.props }, ...(T.extra || [])];
  const names = [];
  for (const sp of srcs) {
    const local = new Map();
    for (const f of walk(path.join(SRC, sp.pack))) { const n = path.basename(f, '.gltf'); (local.get(n) || local.set(n, []).get(n)).push(f); }
    for (const p of sp.props) {
      const hit = p.startsWith('re:') ? [...local.keys()].filter((n) => new RegExp(p.slice(3)).test(n)) : [p];
      for (const n of hit) { if (!local.has(n)) { console.warn(id, 'missing prop', n); continue; } if (!byName.has(n)) { byName.set(n, local.get(n)); names.push(n); } }
    }
  }
  const doc = new Document(), scene = doc.createScene('props'), used = [], sizes = {};
  for (const n of [...new Set(names)]) {
    const hits = byName.get(n); if (!hits) { console.warn(id, 'missing prop', n); continue; }
    const src = await io.read(preferred(hits)), top = src.getRoot().listScenes()[0];
    const b = getBounds(top); sizes[n] = b.max.map((v, i) => +(v - b.min[i]).toFixed(3)); // kit units, for planning
    mergeDocuments(doc, src); // the source scene is appended to the document
    const merged = doc.getRoot().listScenes().find((s) => s !== scene && true);
    const wrap = doc.createNode(n); for (const c of merged.listChildren()) wrap.addChild(c);
    scene.addChild(wrap); merged.dispose();
  }
  const bufs = doc.getRoot().listBuffers(); for (const b of bufs.slice(1)) { for (const a of doc.getRoot().listAccessors()) if (a.getBuffer() === b) a.setBuffer(bufs[0]); b.dispose(); } // one buffer for GLB
  await doc.transform(dedup(), prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const out = path.join(OUT, id + '.glb'); await io.write(out, doc);
  console.log(`${id}: ${Object.keys(sizes).length} props  ${Math.round(fs.statSync(out).size / 1024)} KB  textures ${doc.getRoot().listTextures().length}`);
}
