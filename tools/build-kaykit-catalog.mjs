import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('assets_src', 'kaykit', 'The Complete KayKit Collection v8');
const output = path.resolve('dist', 'kaykit', 'catalog.json');
const formatFolders = new Set(['gltf', 'glb', 'fbx', 'obj', 'blend', 'unity']);
const stopWords = new Set(['assets', 'asset', 'kaykit', 'kay', 'kit', 'gltf', 'glb', 'fbx', 'obj', 'source', 'model', 'complete', 'collection', 'pack', 'bits']);
const textureFilesByPack = new Map();

function listModels(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) listModels(file, files);
    else if (/\.(gltf|glb)$/i.test(entry.name)) files.push(file);
    else if (/\.png$/i.test(entry.name)) {
      const pack = path.relative(root, file).split(path.sep)[0];
      if (!textureFilesByPack.has(pack)) textureFilesByPack.set(pack, new Map());
      textureFilesByPack.get(pack).set(entry.name.toLowerCase(), file);
    }
  }
  return files;
}

function readModelDocument(file, bytes = fs.readFileSync(file)) {
  if (path.extname(file).toLowerCase() !== '.glb') return JSON.parse(bytes.toString('utf8'));
  const jsonLength = bytes.readUInt32LE(12);
  return JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength));
}

function resourceHash(modelPath, uri) {
  if (!uri || uri.startsWith('data:')) return uri || '';
  const cleanUri = decodeURIComponent(uri.split(/[?#]/, 1)[0]);
  const resourcePath = path.resolve(path.dirname(modelPath), cleanUri);
  const relative = path.relative(root, resourcePath);
  if (relative.startsWith('..') || path.isAbsolute(relative) || !fs.existsSync(resourcePath)) return `missing:${uri}`;
  return crypto.createHash('sha256').update(fs.readFileSync(resourcePath)).digest('hex');
}

function fingerprint(file, bytes, document) {
  if (path.extname(file).toLowerCase() === '.glb') return crypto.createHash('sha256').update(bytes).digest('hex');
  const model = JSON.parse(JSON.stringify(document));
  const resources = [];
  for (const key of ['buffers', 'images']) {
    model[key] = (model[key] || []).map((resource) => {
      const { uri, ...metadata } = resource;
      const hash = resourceHash(file, uri);
      resources.push(hash);
      return { ...metadata, uri: hash };
    });
  }
  return crypto.createHash('sha256').update(JSON.stringify(model)).update(resources.join('|')).digest('hex');
}

function words(value) {
  return value
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !stopWords.has(word));
}

const categoryRules = [
  ['Weapons', /\b(weapon|sword|blade|axe|bow|crossbow|arrow|dagger|staff|spear|shield|mace|hammer|projectile|catapult|katana|shuriken|shotgun|rifle|firearm|scythe|club)\b/i],
  ['Characters', /\b(character|characters|mannequin|hero|heroes|knight|barbarian|druid|engineer|mage|ranger|rogue|skeleton|orc|ninja|survivalist|dummy|zombie|goblin|adventurer)\b/i],
  ['Nature', /\b(tree|trees|plant|plants|flower|grass|bush|bushes|mushroom|rock|rocks|stone|stones|log|logs|nature|forest|river|water|leaf|leaves|root|roots)\b/i],
  ['Buildings', /\b(building|buildings|house|hut|wall|walls|roof|door|window|tower|castle|bridge|fence|gate|arch|stairs|structure|structures|temple|dungeon|village)\b/i],
  ['Vehicles', /\b(vehicle|vehicles|car|truck|cart|wagon|ship|boat|spaceship|rover|airship|plane|sled)\b/i],
  ['Furniture', /\b(furniture|chair|table|desk|bed|bench|shelf|cabinet|couch|stool|wardrobe|throne)\b/i],
  ['Terrain', /\b(terrain|tile|tiles|hexagon|ground|road|path|platform|cliff|cliffs|floor|sand|snow|ice|lava|lava|river|waterfall)\b/i],
];

function classify(pack, relativePath, fileName) {
  if (/\bboard game bits\b/i.test(pack) && /\b(chess|playercard|tile)\b/i.test(fileName)) return 'Props';
  if (/\b(backpack|wrench|fire.?hydrant|helmet|jetpack|stop.?sign|banner|drinking.?horn|wardrum|quiver|dummy.?base)\b/i.test(fileName)) return 'Props';
  const namedCategory = categoryRules.find(([, pattern]) => pattern.test(fileName));
  if (namedCategory) return namedCategory[0];
  const searchable = `${pack} ${relativePath} ${fileName}`;
  return categoryRules.find(([, pattern]) => pattern.test(searchable))?.[0] || 'Props';
}

function themesFor(pack) {
  const themes = new Set();
  const text = pack.toLowerCase();
  if (/\b(space|sci.?fi|robot)\b/.test(text)) themes.add('Sci-Fi');
  if (/\b(medieval|dungeon|fantasy|adventurer|skeleton|rpg)\b/.test(text)) themes.add('Fantasy');
  if (/\b(halloween|skeleton|mystery)\b/.test(text)) themes.add('Spooky');
  if (/\b(holiday|winter|christmas)\b/.test(text)) themes.add('Holiday');
  if (/\b(forest|nature|resource)\b/.test(text)) themes.add('Nature');
  if (/\b(city|restaurant|furniture)\b/.test(text)) themes.add('Everyday');
  if (/\b(board game)\b/.test(text)) themes.add('Board Game');
  if (/\bplatformer\b/.test(text)) themes.add('Platformer');
  if (/\bprototype\b/.test(text)) themes.add('Prototype');
  return [...themes];
}

function typeFor(category, relativePath, fileName, rigged) {
  const text = `${relativePath} ${fileName}`.toLowerCase();
  if (category === 'Characters') return rigged ? 'Rigged character' : /\b(chess|playercard)\b/.test(text) ? 'Character piece' : 'Character';
  if (category === 'Weapons') return /\b(arrow|projectile|ammo|bolt)\b/.test(text) ? 'Projectile' : /\b(bow|crossbow|sling|staff|wand)\b/.test(text) ? 'Ranged weapon' : 'Melee weapon';
  if (category === 'Nature') return /\b(tree|trees|pine|oak|palm)\b/.test(text) ? 'Tree' : /\b(rock|rocks|stone|cliff|cliffs)\b/.test(text) ? 'Rock & cliff' : /\b(water|river|stream|waterfall)\b/.test(text) ? 'Water' : /\b(grass|bush|flower|plant|mushroom|leaf|leaves)\b/.test(text) ? 'Plant & foliage' : 'Nature prop';
  if (category === 'Buildings') return /\b(door|window|gate|arch)\b/.test(text) ? 'Door & window' : /\b(wall|fence|barrier)\b/.test(text) ? 'Wall & barrier' : /\b(bridge|road|path|stairs)\b/.test(text) ? 'Path & bridge' : 'Building';
  if (category === 'Vehicles') return 'Vehicle';
  if (category === 'Furniture') return 'Furniture';
  if (category === 'Terrain') return 'Terrain';
  if (/\b(food|ingredient|meal|fruit|vegetable|drink|cup|mug)\b/.test(text)) return 'Food & drink';
  if (/\b(tool|wrench|hammer|pickaxe|shovel|anvil)\b/.test(text)) return 'Tool';
  if (/\b(resource|ore|crystal|gem|ingot|wood|log)\b/.test(text)) return 'Resource';
  if (/\b(crate|box|barrel|chest|container|bag|basket)\b/.test(text)) return 'Container';
  if (/\b(card|chess|dice|token|piece|board|tile|playercard)\b/.test(text)) return 'Board-game piece';
  if (/\b(decor|decoration|banner|lantern|candle|plant|lamp)\b/.test(text)) return 'Decor';
  return 'Prop';
}

function colorFor(relativePath, fileName) {
  const match = `${relativePath} ${fileName}`.match(/\b(red|blue|green|yellow|purple|orange|white|black|brown|gray|grey|pink|cyan|teal|gold|silver)\b/i);
  if (!match) return '';
  const value = match[0].toLowerCase();
  if (value === 'grey') return 'Gray';
  return value[0].toUpperCase() + value.slice(1);
}

function materialsFor(relativePath, fileName, materialNames = []) {
  const text = `${relativePath} ${fileName} ${materialNames.join(' ')}`.toLowerCase();
  return [
    ['Wood', /\b(wood|wooden|log|plank|timber)\b/],
    ['Stone', /\b(stone|rock|brick|masonry)\b/],
    ['Metal', /\b(metal|iron|steel|copper|gold|silver|anvil)\b/],
    ['Fabric', /\b(cloth|fabric|linen|curtain|carpet|rug)\b/],
    ['Leather', /\b(leather|hide)\b/],
    ['Bone', /\b(bone|skull|skeleton)\b/],
    ['Glass', /\b(glass|bottle|window|crystal)\b/],
    ['Ice', /\b(ice|frost|snow)\b/],
  ].filter(([, pattern]) => pattern.test(text)).map(([material]) => material);
}

function sizeFor(relativePath, fileName) {
  const text = `${relativePath} ${fileName}`;
  if (/\b(large|big|xl)\b/i.test(text)) return 'Large';
  if (/\b(medium|mid)\b/i.test(text)) return 'Medium';
  if (/\b(small|tiny|mini|xs)\b/i.test(text)) return 'Small';
  return '';
}

function rigFor(document, relativePath) {
  const nodes = document.nodes || [];
  const parents = new Map();
  nodes.forEach((node, index) => {
    for (const child of node.children || []) parents.set(child, index);
  });
  const rootIndex = (document.skins || []).flatMap((skin) => skin.joints || [])
    .find((index) => nodes[index]?.name?.toLowerCase() === 'root');
  const parentName = rootIndex === undefined ? '' : nodes[parents.get(rootIndex)]?.name || '';
  const match = `${parentName} ${relativePath}`.match(/Rig_(Large|Medium)/i);
  return match?.[1]?.toLowerCase() || 'shared';
}

function tagsFor(pack, relativePath, fileName, category, type, themes, color, materials, rigged) {
  const parts = relativePath.split(path.sep).filter((part) => !formatFolders.has(part.toLowerCase()));
  const raw = [...words(pack), ...parts.slice(0, -1).flatMap(words), ...words(fileName)];
  const tags = new Set([category.toLowerCase(), type.toLowerCase(), ...themes.map((theme) => theme.toLowerCase()), ...materials.map((material) => material.toLowerCase())]);
  for (const word of raw) {
    if (word.length > 1 && !/^\d+$/.test(word)) tags.add(word);
  }
  if (color) tags.add(color.toLowerCase());
  if (sizeFor(relativePath, fileName)) tags.add('size variant');
  if (rigged) tags.add('animated');
  return [...tags].slice(0, 32);
}

function titleCase(fileName) {
  return fileName
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function encodedPath(relativePath) {
  return relativePath.split(path.sep).map(encodeURIComponent).join('/');
}

function textureVariantsFor(document, pack) {
  const packTextures = textureFilesByPack.get(pack);
  if (!packTextures) return [];
  const originals = [...new Set((document.images || []).map((image) => {
    const name = image.name || image.uri || '';
    return path.basename(name).replace(/\.[^.]+$/, '');
  }).filter((name) => /_texture_A$/i.test(name)))];
  if (!originals.length) return [];
  const variants = [];
  for (let code = 66; code <= 90; code++) {
    const letter = String.fromCharCode(code);
    const files = originals.map((name) => packTextures.get(`${name.slice(0, -1)}${letter}.png`.toLowerCase()));
    if (files.some((file) => !file)) continue;
    variants.push({
      label: `Color ${letter}`,
      textures: originals.map((original, index) => ({
        original,
        source: `/kaykit-assets/${encodedPath(path.relative(root, files[index]))}`,
      })),
    });
  }
  return variants;
}

const candidates = listModels(root).sort((a, b) => a.localeCompare(b));
const unique = new Map();
const uniquePoses = new Map();
const allPacks = new Set();
let duplicates = 0;
for (const file of candidates) {
  const relative = path.relative(root, file);
  const [pack, ...packParts] = relative.split(path.sep);
  const assetPath = packParts.join(path.sep);
  allPacks.add(pack);
  const bytes = fs.readFileSync(file);
  const document = readModelDocument(file, bytes);
  const id = fingerprint(file, bytes, document);
  const nodes = document.nodes || [];
  const joints = [...new Set((document.skins || []).flatMap((skin) => skin.joints.map((index) => nodes[index]?.name).filter(Boolean)))];
  const rig = rigFor(document, relative);
  const animationNames = (document.animations || []).map((animation) => animation.name).filter(Boolean);
  const isPoseSource = packParts.some((part) => part.toLowerCase() === 'animations') &&
    /^Rig_(Large|Medium)_/i.test(path.basename(file, path.extname(file))) &&
    animationNames.length > 0;
  if (isPoseSource) {
    const rigMatch = assetPath.match(/Rig_(Large|Medium)/i);
    const poseSource = {
      id,
      name: titleCase(path.basename(file, path.extname(file)).replace(/^Rig_(Large|Medium)_/i, '')),
      pack,
      source: `/kaykit-assets/${encodedPath(relative)}`,
      group: path.basename(file, path.extname(file)).replace(/^Rig_(Large|Medium)_/i, '').replace(/([a-z])([A-Z])/g, '$1 $2'),
      rig: rigMatch?.[1]?.toLowerCase() || 'shared',
      jointNames: joints,
      clipNames: animationNames,
      alsoIn: [],
    };
    const existingPose = uniquePoses.get(id);
    if (existingPose) {
      duplicates++;
      existingPose.alsoIn.push(`${pack} / ${assetPath.split(path.sep).join('/')}`);
      if (!existingPose.packs.includes(pack)) existingPose.packs.push(pack);
    } else {
      poseSource.packs = [pack];
      uniquePoses.set(id, poseSource);
    }
    continue;
  }
  const name = titleCase(path.basename(file, path.extname(file)));
  const category = classify(pack, assetPath, name);
  const rigged = joints.length > 0;
  const themes = themesFor(`${pack} ${assetPath}`);
  const color = colorFor(assetPath, name);
  const materialNames = (document.materials || []).map((material) => material.name || '');
  const materials = materialsFor(assetPath, name, materialNames);
  const type = typeFor(category, assetPath, name, rigged);
  const size = sizeFor(assetPath, name);
  const existing = unique.get(id);
  if (existing) {
    duplicates++;
    existing.alsoIn.push(`${pack} / ${assetPath.split(path.sep).join('/')}`);
    for (const tag of tagsFor(pack, assetPath, name, category, type, themes, color, materials, rigged)) {
      if (!existing.tags.includes(tag)) existing.tags.push(tag);
    }
    existing.themes = [...new Set([...existing.themes, ...themes])];
    existing.materials = [...new Set([...existing.materials, ...materials])];
    if (!existing.color && color) existing.color = color;
    if (!existing.size && size) existing.size = size;
    if (existing.rig === 'shared' && rig !== 'shared') existing.rig = rig;
    if (!existing.packs.includes(pack)) existing.packs.push(pack);
    continue;
  }
  unique.set(id, {
    id,
    name,
    pack,
    packs: [pack],
    category,
    type,
    themes,
    color,
    materials,
    size,
    rigged,
    rig,
    jointNames: joints,
    clipNames: animationNames,
    tags: tagsFor(pack, assetPath, name, category, type, themes, color, materials, rigged),
    textureVariants: textureVariantsFor(document, pack),
    path: assetPath,
    source: `/kaykit-assets/${encodedPath(relative)}`,
    format: path.extname(file).slice(1).toUpperCase(),
    alsoIn: [],
  });
}

const categoryOrder = ['Characters', 'Nature', 'Buildings', 'Vehicles', 'Weapons', 'Furniture', 'Terrain', 'Props', 'Scenes'];
const priority = (category) => categoryOrder.indexOf(category);
const assets = [...unique.values()];
const customSceneDir = path.resolve('tools', 'kaykit', 'scenes');
for (const manifestName of fs.readdirSync(customSceneDir).filter((file) => file.endsWith('.json')).sort()) {
  const manifest = JSON.parse(fs.readFileSync(path.join(customSceneDir, manifestName), 'utf8'));
  const customSceneFile = path.resolve('assets', 'kk', 'w', `${manifest.id}.glb`);
  if (!fs.existsSync(customSceneFile)) continue;
  const pack = 'Custom Scenes';
  allPacks.add(pack);
  assets.push({
    id: crypto.createHash('sha256').update(fs.readFileSync(customSceneFile)).digest('hex'),
    name: manifest.name,
    pack,
    packs: [pack],
    category: 'Scenes',
    type: 'Custom scene',
    themes: manifest.themes || [],
    color: '',
    materials: manifest.materials || [],
    size: 'Large',
    rigged: false,
    rig: 'shared',
    jointNames: [],
    clipNames: [],
    tags: [...new Set(['custom', 'scene', ...(manifest.tags || [])])],
    textureVariants: [],
    path: `Custom Scenes/${manifest.name}.glb`,
    source: `/assets/kk/w/${manifest.id}.glb`,
    format: 'GLB',
    alsoIn: [],
  });
}
assets.sort((a, b) => priority(a.category) - priority(b.category) || a.pack.localeCompare(b.pack) || a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
const catalog = {
  collection: 'The Complete KayKit Collection v8',
  assetCount: assets.length,
  sourceModelCount: candidates.length,
  duplicateCount: duplicates,
  packCount: allPacks.size,
  animationSources: [...uniquePoses.values()].sort((a, b) => a.group.localeCompare(b.group) || a.rig.localeCompare(b.rig) || a.pack.localeCompare(b.pack)),
  assets,
};
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, `${JSON.stringify(catalog)}\n`);
console.log(`KayKit catalog: ${assets.length} unique 3D assets from ${candidates.length} GLTF/GLB files (${duplicates} exact duplicates removed, ${catalog.packCount} packs).`);
