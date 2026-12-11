import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createSim } from '../game/sim.js';
import { HEROES } from '../shared/kkroster.js';

const arena = JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url)));
assert.equal(new Set(HEROES.map(h => h.id)).size, HEROES.length, 'Duplicate hero ID');
const files = new Set(['anims.glb']);
let outfits = 0;
for (const h of HEROES) {
  assert.ok(Number.isInteger(h.skins) && h.skins > 0, `Invalid outfit count: ${h.id}`);
  if (h.custom) assert.equal(h.skinGlbs.length, h.skins, `Model/outfit mismatch: ${h.id}`);
  for (let k = 0; k < h.skins; k++) {
    outfits++;
    if (h.custom) { files.add(h.skinGlbs[k]); continue; }
    const spec = h.skinSpecs?.[k], id = spec?.model || h.id, kit = spec ? spec.kit || 0 : k;
    files.add(`c/${id}.glb`); files.add(`p/${id}${kit ? '_' + kit : ''}.png`);
    for (const list of Object.values(h.extra || {})) files.add(`p/${list[k] || list[0]}.png`);
  }
}
for (const file of files) {
  const b = await readFile(new URL(`../assets/kk/${file}`, import.meta.url));
  if (file.endsWith('.png')) assert.equal(b.toString('hex', 0, 8), '89504e470d0a1a0a', file);
  else {
    assert.equal(b.toString('ascii', 0, 4), 'glTF', file);
    assert.equal(b.readUInt32LE(4), 2, file); assert.equal(b.readUInt32LE(8), b.length, file);
    const gltf = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)));
    assert.ok(file === 'anims.glb' ? gltf.animations?.length : gltf.meshes?.length, file);
  }
}
console.log(`${HEROES.length} unique heroes, ${outfits} outfits, ${files.size} model/texture/animation files checked.`);

let seed = 449112;
Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const maps = createSim(arena).MAPS;
for (const { id: map } of maps) {
  const sim = createSim(arena);
  const roster = Array.from({ length: 8 }, (_, i) => ({ slot: i % 4, team: i < 4 ? 'A' : 'B', pid: null, hero: 'knight' }));
  sim.startDedicated({ roster, map, skill: 2, target: 30 });
  const times = [], phases = new Set();
  for (let i = 0; i < 14400; i++) {
    const start = performance.now();
    sim.stepSim(1 / 120);
    if (i % 2 === 0) {
      const snap = sim.snapOut();
      JSON.stringify(snap);
      assert.equal(snap.p.length, 8);
      assert.ok(snap.p.every(p => p.slice(0, 6).every(Number.isFinite)) && snap.d.slice(0, 4).every(Number.isFinite), map);
      phases.add(snap.g[0]);
    }
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  assert.ok(phases.has('play'), `${map} never entered play`);
  console.log(`${map}: score ${sim.G.score.A}:${sim.G.score.B}, saves ${sim.MT.save.A + sim.MT.save.B}, tick+snapshot p99 ${times[Math.ceil(times.length * .99) - 1].toFixed(2)} ms, worst ${times.at(-1).toFixed(2)} ms; ${[...phases].join(', ')}`);
}
