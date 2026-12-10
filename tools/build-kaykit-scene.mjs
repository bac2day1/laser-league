import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, mergeDocuments, prune } from '@gltf-transform/functions';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
// The collection lives in the standalone KayKit Library project (override with KAYKIT_COLLECTION).
const COLLECTION_ROOT = process.env.KAYKIT_COLLECTION || path.resolve(ROOT, '..', 'kaykit-library', 'data', 'collection');
const SCENE_DIR = path.join(ROOT, 'tools', 'kaykit', 'scenes');
const OUTPUT_DIR = path.join(ROOT, 'assets', 'kk', 'w');
const SQRT3 = Math.sqrt(3);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

function cloneNode(document, source) {
  const clone = document.createNode(source.getName()).setMatrix(source.getMatrix());
  if (source.getMesh()) clone.setMesh(source.getMesh());
  if (source.getCamera()) clone.setCamera(source.getCamera());
  if (source.getSkin()) clone.setSkin(source.getSkin());
  const weights = source.getWeights();
  if (weights.length) clone.setWeights(weights);
  for (const child of source.listChildren()) clone.addChild(cloneNode(document, child));
  return clone;
}

// `--scene=<id>` rebuilds just that scene (used by the map builder's Save)
const ONLY_SCENES = process.argv.filter((arg) => arg.startsWith('--scene=')).map((arg) => arg.slice(8));

function sceneFiles() {
  return fs.readdirSync(SCENE_DIR)
    .filter((file) => file.endsWith('.json') && (!ONLY_SCENES.length || ONLY_SCENES.includes(file.slice(0, -5))))
    .sort()
    .map((file) => path.join(SCENE_DIR, file));
}

function textureFile(packRoot, override) {
  if (!override) return null;
  if (['Winter', 'Fall', 'Summer'].includes(override)) {
    return path.join(packRoot, 'Textures', `hexagons_medieval_${override}.png`);
  }
  return path.join(packRoot, ...override.split(/[\\/]/));
}

function textureStem(file) {
  return path.basename(file, path.extname(file)).replace(/_(?:alt(?:_[a-z0-9]+)?|[b-z]|desert|snow|summer|fall|winter|spring|autumn)$/i, '').toLowerCase();
}

async function buildScene(manifestFile) {
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  if (!manifest.id || !manifest.name || !manifest.sourcePack) {
    throw new Error(`Scene manifest must define id, name, and sourcePack: ${manifestFile}`);
  }

  const packRoot = path.join(COLLECTION_ROOT, manifest.sourcePack);
  if (!fs.existsSync(packRoot)) throw new Error(`Missing KayKit source pack: ${manifest.sourcePack}`);

  const document = new Document();
  const scene = document.createScene(manifest.name);
  const sourceCache = new Map();
  const terrainByCoord = new Map();
  const palettes = {
    s: 'Winter', S: 'Winter', T: 'Winter',
    o: 'Fall', O: 'Fall', P: 'Fall',
    u: 'Winter', U: 'Winter', v: 'Winter', V: 'Winter',
    x: 'Fall', X: 'Fall', y: 'Fall', Y: 'Fall',
    g: 'Summer', G: 'Summer', H: 'Summer',
    c: 'Summer', n: 'Winter', a: 'Fall',
  };
  const heightByCode = {
    s: 0, S: 1, T: 2, u: 3, U: 3, v: 4, V: 4,
    o: 0, O: 1, P: 2, x: 3, X: 3, y: 4, Y: 4,
    g: 0, G: 1, H: 2, c: 0, n: 0, a: 0,
  };
  const coastModels = ['hex_coast_A.gltf', 'hex_coast_B.gltf', 'hex_coast_C.gltf', 'hex_coast_D.gltf', 'hex_coast_E.gltf'];
  let tileCount = 0;
  let propCount = 0;

  function coordKey(q, r) {
    return `${q},${r}`;
  }

  function hexPosition(q, r) {
    return [2 * q + r, SQRT3 * r];
  }

  // A placement may name its own `pack`, so one scene can mix assets from several KayKit packs.
  function packRootFor(pack) {
    if (!pack || pack === manifest.sourcePack) return packRoot;
    const root = path.join(COLLECTION_ROOT, pack);
    if (!fs.existsSync(root)) throw new Error(`Missing KayKit source pack: ${pack}`);
    return root;
  }

  function assetPath(relative, root = packRoot) {
    const file = path.join(root, ...relative.split(/[\\/]/));
    if (!fs.existsSync(file)) throw new Error(`Missing ${path.basename(root)} asset: ${relative}`);
    return file;
  }

  async function sourceFor(relative, textureOverride = '', pack = '') {
    const root = packRootFor(pack);
    const replacementFile = textureFile(root, textureOverride);
    const key = `${root}|${relative}|${replacementFile || 'original'}`;
    if (sourceCache.has(key)) return sourceCache.get(key);

    const file = assetPath(relative, root);
    const sourceDocument = await io.read(file);
    // Same fix as client/kaykit-fixes.js: the decorated locker ships with its door shut over the decor.
    for (const node of sourceDocument.getRoot().listNodes()) {
      if (node.getName() === 'Locker_Door_Decorated') node.setRotation([0, Math.sin((-100 * Math.PI) / 360), 0, Math.cos((-100 * Math.PI) / 360)]);
    }
    if (replacementFile) {
      if (!fs.existsSync(replacementFile)) throw new Error(`Missing texture variant: ${replacementFile}`);
      const image = fs.readFileSync(replacementFile);
      const stem = textureStem(replacementFile);
      const textures = sourceDocument.getRoot().listTextures();
      let replaced = 0;
      for (const texture of textures) {
        const sourceName = `${texture.getName() || ''} ${texture.getURI() || ''}`.toLowerCase();
        if (!sourceName.includes(stem)) continue;
        texture.setImage(image).setMimeType('image/png').setURI('');
        replaced++;
      }
      if (!replaced && textures.length === 1) {
        textures[0].setImage(image).setMimeType('image/png').setURI('');
      }
    }

    const existingScenes = new Set(document.getRoot().listScenes());
    mergeDocuments(document, sourceDocument);
    const importedScene = document.getRoot().listScenes().find((candidate) => !existingScenes.has(candidate));
    if (!importedScene) throw new Error(`Could not import scene from ${relative}`);
    const roots = importedScene.listChildren().slice();
    for (const root of roots) importedScene.removeChild(root);
    importedScene.dispose();

    const source = { roots };
    sourceCache.set(key, source);
    return source;
  }

  function addInstance(source, name, x, y, z, yaw = 0, scale = 1, pitch = 0, roll = 0) {
    const wrapper = document.createNode(name);
    for (const root of source.roots) wrapper.addChild(cloneNode(document, root));
    // Same order as the builder (turn about the vertical last): q = qYaw * qPitch * qRoll.
    const half = (degrees) => (degrees * Math.PI) / 360;
    const mul = (a, b) => [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ];
    const qYaw = [0, Math.sin(half(yaw)), 0, Math.cos(half(yaw))];
    const qPitch = [Math.sin(half(pitch)), 0, 0, Math.cos(half(pitch))];
    const qRoll = [0, 0, Math.sin(half(roll)), Math.cos(half(roll))];
    wrapper.setTranslation([x, y, z]);
    wrapper.setRotation(mul(mul(qYaw, qPitch), qRoll));
    wrapper.setScale([scale, scale, scale]);
    scene.addChild(wrapper);
  }

  function terrainAt(q, r) {
    return terrainByCoord.get(coordKey(q, r));
  }

  async function addTerrain(q, r, code) {
    if (code === 'w') {
      const [x, z] = hexPosition(q, r);
      addInstance(await sourceFor('Assets/gltf/tiles/base/hex_water.gltf'), `Water ${q},${r}`, x, 0, z);
      terrainByCoord.set(coordKey(q, r), { height: 0, palette: '' });
      tileCount++;
      return;
    }

    const [x, z] = hexPosition(q, r);
    const palette = palettes[code] || '';
    const height = heightByCode[code];
    if (code === 'c' || code === 'n' || code === 'a') {
      const coast = coastModels[Math.abs(q * 7 + r * 11) % coastModels.length];
      const angle = ((q * 3 - r * 2) % 6 + 6) % 6 * 60;
      await addInstance(await sourceFor(`Assets/gltf/tiles/coast/${coast}`, palette), `Coast ${q},${r}`, x, 0, z, angle);
    } else {
      const model = await sourceFor('Assets/gltf/tiles/base/hex_grass.gltf', palette);
      for (let layer = 0; layer <= height; layer++) {
        addInstance(model, `Hex ${q},${r} layer ${layer}`, x, layer, z);
      }
    }
    terrainByCoord.set(coordKey(q, r), { height, palette });
    tileCount++;
  }

  async function addGroupPlacement(placement, offset = [0, 0, 0], textureOverride = '') {
    const localPositions = [];
    if (placement.grid) {
      const grid = placement.grid;
      for (let row = 0; row < grid.countZ; row++) {
        for (let column = 0; column < grid.countX; column++) {
          localPositions.push([
            grid.x + column * grid.stepX,
            grid.y || 0,
            grid.z + row * grid.stepZ,
            grid.yaw ?? placement.yaw ?? 0,
            grid.scale ?? placement.scale ?? 1,
          ]);
        }
      }
    } else if (placement.positions) {
      localPositions.push(...placement.positions);
    } else {
      const position = placement.position || [0, 0, 0];
        localPositions.push([
          position[0] || 0,
          position[1] || 0,
          position[2] || 0,
          placement.yaw ?? position[3] ?? 0,
          placement.scale ?? position[4] ?? 1,
        ]);
    }

    const source = await sourceFor(placement.asset, placement.texture || textureOverride, placement.pack);
    for (const [x = 0, y = 0, z = 0, yaw = 0, scale = 1] of localPositions) {
      addInstance(
        source,
        path.basename(placement.asset).replace(/\.(gltf|glb)$/i, ''),
        x + offset[0],
        y + offset[1],
        z + offset[2],
        yaw,
        scale,
        placement.pitch || 0,
        placement.roll || 0,
      );
      propCount++;
    }
  }

  if (manifest.rows) {
    for (const row of manifest.rows) {
      for (let index = 0; index < row.cells.length; index++) {
        const code = row.cells[index];
        if (code === '.') continue;
        if (!Object.hasOwn(palettes, code) && code !== 'w') {
          throw new Error(`Unknown terrain code "${code}" in row ${row.r} (${manifest.id})`);
        }
        await addTerrain(row.q + index, row.r, code);
      }
    }

    for (const placement of manifest.placements || []) {
      const terrain = terrainAt(placement.q, placement.r);
      if (!terrain && !(placement.lift > 0)) {
        throw new Error(`Ground placement has no terrain at ${placement.q},${placement.r}: ${placement.asset}`);
      }
      const palette = placement.palette ?? terrain?.palette ?? '';
      const [x, z] = hexPosition(placement.q, placement.r);
      const y = placement.lift || 0;
      const top = terrain?.height || 0;
      const source = await sourceFor(placement.asset, palette);
      addInstance(source, path.basename(placement.asset).replace(/\.gltf$/i, ''), x, top + y, z, placement.yaw || 0, placement.scale || 1);
      propCount++;
    }
  }

  for (const group of manifest.groups || []) {
    const offset = group.offset || [0, 0, 0];
    for (const placement of group.placements || []) {
      await addGroupPlacement(placement, offset, group.texture || '');
    }
  }

  const buffers = document.getRoot().listBuffers();
  for (const buffer of buffers.slice(1)) {
    for (const accessor of document.getRoot().listAccessors()) {
      if (accessor.getBuffer() === buffer) accessor.setBuffer(buffers[0]);
    }
    buffer.dispose();
  }
  await document.transform(dedup(), prune({ keepAttributes: true }));
  const output = path.join(OUTPUT_DIR, `${manifest.id}.glb`);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  await io.write(output, document);
  console.log(`Built ${manifest.name}: ${tileCount} terrain cells, ${propCount} props, ${Math.round(fs.statSync(output).size / 1024)} KB.`);
}

for (const manifestFile of sceneFiles()) {
  await buildScene(manifestFile);
}
