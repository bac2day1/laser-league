import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { disposeThumbnailRenderer, queueThumbnail } from './kaykit-thumbnails.js';
import { brightenMetalReflections, configureStudioRenderer, createStudioEnvironment, createStudioLights } from './kaykit-lighting.js';

const $ = (id) => document.getElementById(id);
const canvas = $('modelCanvas');
const loading = $('viewerLoading');
const errorPanel = $('viewerError');
const search = $('assetSearch');
const grid = $('assetGrid');
const categoryFilter = $('categoryFilter');
const packFilter = $('packFilter');
const typeFilter = $('typeFilter');
const themeFilter = $('themeFilter');
const colorFilter = $('colorFilter');
const materialFilter = $('materialFilter');
const sizeFilter = $('sizeFilter');
const PAGE_SIZE = 72;

let catalog = [];
let filtered = [];
let visibleCount = PAGE_SIZE;
let renderedCount = 0;
let selected = null;
let loadSequence = 0;
let poseSequence = 0;
let modelRoot = null;
let modelScene = null;
let mixer = null;
let poseChoices = [];
let activePose = null;
let activeAction = null;
let baseMaterialMaps = [];
let activeVariantTextures = [];
let variantOptions = new Map();
let variantSequence = 0;
let rendererUnavailable = false;
let yaw = 0.55;
let pitch = 0.52;
let distance = 6;
let modelSize = new THREE.Vector3(1, 1, 1);
let targetY = 0;
let dragging = false;
let lastPointer = null;
let renderer;
let environmentTarget;
let frameId = 0;
const assetsById = new Map();
const animationSources = [];
const thumbnailObserver = 'IntersectionObserver' in window
  ? new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      thumbnailObserver.unobserve(entry.target);
      const asset = assetsById.get(entry.target.dataset.assetId);
      if (asset) queueThumbnail(entry.target, asset);
    }
  }, { root: grid, rootMargin: '220px' })
  : null;

const scene = new THREE.Scene();
scene.background = null;
const camera = new THREE.PerspectiveCamera(33, 1, 0.01, 200);
const turntable = new THREE.Group();
scene.add(turntable);
createStudioLights(scene);

try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  configureStudioRenderer(renderer);
  renderer.setClearColor(0x000000, 0);
  try {
    environmentTarget = createStudioEnvironment(renderer);
    scene.environment = environmentTarget.texture;
    scene.environmentIntensity = 0.55;
  } catch (error) {
    console.error('Unable to create the KayKit studio environment:', error);
  }
} catch (error) {
  rendererUnavailable = true;
  console.error('Unable to initialize the KayKit 3D viewer:', error);
  errorPanel.hidden = false;
  errorPanel.textContent = 'This browser could not start the 3D viewer. Try a browser with WebGL enabled.';
  $('loadStatus').textContent = '3D preview unavailable';
}

function resizeViewer() {
  if (!renderer) return;
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 1.6);
  renderer.setPixelRatio(ratio);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  updateCamera();
}

function updateCamera() {
  const horizontal = Math.cos(pitch) * distance;
  camera.position.set(
    Math.sin(yaw) * horizontal,
    targetY + Math.sin(pitch) * distance,
    Math.cos(yaw) * horizontal,
  );
  camera.lookAt(0, targetY, 0);
}

function disposeModel(root) {
  if (!root) return;
  root.traverse((node) => {
    if (!node.isMesh) return;
    node.geometry?.dispose();
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      if (!material) continue;
      for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
      material.dispose();
    }
  });
  root.removeFromParent();
}

function restoreVariantTextures() {
  variantSequence++;
  for (const { material, map } of baseMaterialMaps) {
    material.map = map;
    material.needsUpdate = true;
  }
  for (const texture of activeVariantTextures) texture.dispose();
  baseMaterialMaps = [];
  activeVariantTextures = [];
}

function clearModel() {
  poseSequence++;
  if (activeAction) activeAction.stop();
  mixer?.stopAllAction();
  mixer = null;
  poseChoices = [];
  activePose = null;
  activeAction = null;
  restoreVariantTextures();
  if (modelRoot) disposeModel(modelRoot);
  modelRoot = null;
  modelScene = null;
  $('variantControl').hidden = true;
  $('variantSelect').replaceChildren();
  variantOptions.clear();
  turntable.rotation.set(0, 0, 0);
  $('poseControls').hidden = true;
  $('animationTimeline').hidden = true;
  updatePauseButton();
}

const colorWords = new Set(['blue', 'green', 'red', 'yellow', 'orange', 'purple', 'pink', 'black', 'white', 'brown', 'gray', 'grey', 'gold', 'silver', 'cyan', 'teal']);

function attachColorVariants(assets) {
  const groups = new Map();
  for (const asset of assets) {
    if (!asset.color) continue;
    const parentPath = asset.path.replace(/[\\/]/g, '/').split('/').slice(0, -1).join('/').toLowerCase();
    const baseName = asset.name.toLowerCase().split(/[^a-z0-9]+/)
      .filter((word) => word && !colorWords.has(word)).join(' ');
    if (!baseName) continue;
    const key = [asset.pack, parentPath, asset.category, asset.type, baseName].join('|').toLowerCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(asset);
  }
  for (const variants of groups.values()) {
    if (new Set(variants.map((asset) => asset.color)).size < 2) continue;
    const ordered = variants.slice().sort((a, b) => a.color.localeCompare(b.color));
    for (const asset of variants) asset.colorVariants = ordered;
  }
}

function exposeVariantControls(asset) {
  const select = $('variantSelect');
  select.replaceChildren();
  variantOptions = new Map();
  const modelVariants = asset.colorVariants || [];
  const textureVariants = asset.textureVariants || [];
  if (modelVariants.length) {
    for (const variant of modelVariants) {
      const option = document.createElement('option');
      option.value = `model:${variant.id}`;
      option.textContent = variant.color || variant.name;
      select.appendChild(option);
      variantOptions.set(option.value, { kind: 'model', asset: variant });
    }
  } else if (textureVariants.length) {
    const option = document.createElement('option');
    option.value = `model:${asset.id}`;
    option.textContent = 'Original (A)';
    select.appendChild(option);
    variantOptions.set(option.value, { kind: 'model', asset });
  }
  for (const [index, textureVariant] of textureVariants.entries()) {
    const option = document.createElement('option');
    option.value = `texture:${index}`;
    option.textContent = textureVariant.label;
    select.appendChild(option);
    variantOptions.set(option.value, { kind: 'texture', asset, textureVariant });
  }
  $('variantControl').hidden = select.options.length < 2;
  if (select.options.length) select.value = `model:${asset.id}`;
}

function normalizeTextureName(name) {
  return String(name || '').split(/[\\/]/).pop().replace(/\.[^.]+$/, '').toLowerCase();
}

async function applyTextureVariant(asset, textureVariant) {
  const sequence = ++variantSequence;
  const loaded = [];
  try {
    for (const entry of textureVariant.textures) {
      const texture = await new THREE.TextureLoader().loadAsync(entry.source);
      texture.flipY = false;
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.needsUpdate = true;
      loaded.push({ original: normalizeTextureName(entry.original), texture });
    }
  } catch (error) {
    for (const { texture } of loaded) texture.dispose();
    throw error;
  }
  if (sequence !== variantSequence || asset !== modelRoot?.userData.asset) {
    for (const { texture } of loaded) texture.dispose();
    return;
  }
  const replacements = new Map(loaded.map(({ original, texture }) => [original, texture]));
  for (const { material, map } of baseMaterialMaps) {
    const replacement = replacements.get(normalizeTextureName(map.name)) ||
      (replacements.size === 1 ? replacements.values().next().value : null);
    material.map = replacement || map;
    material.needsUpdate = true;
  }
  for (const texture of activeVariantTextures) texture.dispose();
  activeVariantTextures = loaded.map(({ texture }) => texture);
  $('loadStatus').textContent = `${textureVariant.label} · color variation`;
}

function searchableText(asset) {
  return [
    asset.name, asset.category, asset.type, asset.themes.join(' '), asset.color,
    asset.materials.join(' '), asset.size, asset.tags.join(' '), asset.pack,
    asset.packs.join(' '), asset.path,
  ].join(' ').toLowerCase();
}

function updateResultLabel() {
  $('resultCount').textContent = `${filtered.length.toLocaleString()} of ${catalog.length.toLocaleString()} assets`;
}

function makeAssetCard(asset) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = `asset-card${asset.id === selected?.id ? ' selected' : ''}`;
  card.dataset.assetId = asset.id;
  card.dataset.category = asset.category;
  card.setAttribute('aria-pressed', asset.id === selected?.id ? 'true' : 'false');
  card.setAttribute('aria-label', `${asset.name}, ${asset.category}, ${asset.pack}`);
  const thumbnail = document.createElement('span');
  thumbnail.className = 'asset-thumb-wrap';
  const image = document.createElement('img');
  image.className = 'asset-thumb';
  image.dataset.assetId = asset.id;
  image.alt = '';
  image.decoding = 'async';
  image.addEventListener('error', () => thumbnail.classList.add('failed'), { once: true });
  thumbnail.appendChild(image);
  const copy = document.createElement('span');
  copy.className = 'asset-card-copy';
  const name = document.createElement('b');
  name.textContent = asset.name;
  const pack = document.createElement('small');
  pack.textContent = asset.pack.replace(/^KayKit\s+/i, '');
  const category = document.createElement('small');
  category.className = 'asset-category-name';
  category.textContent = asset.category;
  copy.append(name, pack, category);
  card.append(thumbnail, copy);
  card.addEventListener('click', () => selectAsset(asset));
  return card;
}

function appendNextPage() {
  const end = Math.min(visibleCount + PAGE_SIZE, filtered.length);
  if (renderedCount >= end) return;
  const fragment = document.createDocumentFragment();
  for (const asset of filtered.slice(renderedCount, end)) {
    const card = makeAssetCard(asset);
    fragment.appendChild(card);
    const image = card.querySelector('.asset-thumb');
    if (thumbnailObserver) thumbnailObserver.observe(image);
    else queueThumbnail(image, asset);
  }
  grid.appendChild(fragment);
  renderedCount = end;
  visibleCount = end;
}

function renderGrid() {
  grid.replaceChildren();
  renderedCount = 0;
  visibleCount = 0;
  appendNextPage();
  updateResultLabel();
}

function updateGridSelection() {
  for (const card of grid.children) {
    const isSelected = card.dataset.assetId === selected?.id;
    card.classList.toggle('selected', isSelected);
    card.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
  }
}

function updateNavigation() {
  const index = filtered.findIndex((asset) => asset.id === selected?.id);
  $('selectionPosition').textContent = index < 0 ? 'Select an asset' : `ASSET ${index + 1} OF ${filtered.length.toLocaleString()}`;
  $('previousAsset').disabled = index <= 0;
  $('nextAsset').disabled = index < 0 || index >= filtered.length - 1;
}

function applyFilters() {
  const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const pack = packFilter.value;
  const category = categoryFilter.value;
  const type = typeFilter.value;
  const theme = themeFilter.value;
  const color = colorFilter.value;
  const material = materialFilter.value;
  const size = sizeFilter.value;
  filtered = catalog.filter((asset) =>
    (!pack || asset.packs.includes(pack)) &&
    (!category || asset.category === category) &&
    (!type || asset.type === type) &&
    (!theme || asset.themes.includes(theme)) &&
    (!color || asset.color === color) &&
    (!material || asset.materials.includes(material)) &&
    (!size || asset.size === size) &&
    terms.every((term) => searchableText(asset).includes(term)),
  );
  if (!filtered.some((asset) => asset.id === selected?.id)) {
    selected = filtered[0] || null;
    if (selected) {
      showAssetDetails(selected);
      loadAsset(selected);
    }
    else {
      clearModel();
      $('assetName').textContent = 'No matching assets';
      $('assetPack').textContent = 'TRY ANOTHER SEARCH';
      $('assetCategory').textContent = 'NO RESULTS';
      $('assetCategory').dataset.category = '';
      $('assetFormat').textContent = '';
      $('assetPath').textContent = '';
      $('assetTags').replaceChildren();
      $('sourceLink').hidden = true;
      $('alsoIn').hidden = true;
      loading.hidden = true;
      $('poseControls').hidden = true;
      $('animationTimeline').hidden = true;
      $('loadStatus').textContent = 'No models match these filters';
    }
  }
  renderGrid();
  updateNavigation();
}

function addTagButton(tag) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = tag;
  button.addEventListener('click', () => {
    search.value = tag;
    applyFilters();
    search.focus();
  });
  return button;
}

function showAssetDetails(asset) {
  $('assetName').textContent = asset.name;
  $('assetPack').textContent = asset.pack;
  $('assetCategory').textContent = asset.category.toUpperCase();
  $('assetCategory').dataset.category = asset.category;
  $('assetFormat').textContent = asset.format;
  $('assetPath').textContent = asset.path;
  $('sourceLink').href = asset.source;
  $('sourceLink').hidden = false;
  $('assetTags').replaceChildren(...asset.tags.slice(0, 9).map(addTagButton));
  const alsoIn = $('alsoIn');
  if (asset.alsoIn.length) {
    alsoIn.textContent = `Same model also included in: ${asset.alsoIn.join(' · ')}`;
    alsoIn.hidden = false;
  } else {
    alsoIn.hidden = true;
  }
  updateNavigation();
}

function fitModel(root, source, asset) {
  const bounds = new THREE.Box3().setFromObject(source);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const largest = Math.max(size.x, size.y, size.z);
  if (!Number.isFinite(largest) || largest <= 0) throw new Error('The model has no visible 3D geometry.');
  const scale = 2.8 / largest;
  root.scale.setScalar(scale);
  root.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
  modelSize = size.multiplyScalar(scale);
  targetY = 0;
  resetCamera(asset.category);
}

function resetCamera(category = selected?.category) {
  const verticalFov = THREE.MathUtils.degToRad(camera.fov);
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * camera.aspect);
  const defaultYaw = 0.55;
  const defaultPitch = 0.52;
  const sceneView = category === 'Scenes';
  const horizontalSize = sceneView
    ? Math.abs(Math.cos(defaultYaw)) * modelSize.x + Math.abs(Math.sin(defaultYaw)) * modelSize.z
    : Math.max(modelSize.x, modelSize.z);
  const verticalSize = sceneView
    ? modelSize.y * Math.cos(defaultPitch) +
      (Math.abs(Math.sin(defaultYaw)) * modelSize.x + Math.abs(Math.cos(defaultYaw)) * modelSize.z) * Math.sin(defaultPitch)
    : modelSize.y;
  const verticalDistance = (verticalSize / 2) / Math.tan(verticalFov / 2);
  const horizontalDistance = (horizontalSize / 2) / Math.tan(horizontalFov / 2);
  const framing = category === 'Scenes' ? 1.16 : 1.42;
  distance = Math.max(3.2, verticalDistance, horizontalDistance) * framing;
  yaw = defaultYaw;
  pitch = defaultPitch;
  updateCamera();
}

function compatiblePoseSources(asset) {
  const targetJoints = new Set((asset.jointNames || []).map((name) => name.toLowerCase()));
  if (targetJoints.size < 3) return [];
  const expectedRig = asset.rig || (asset.size === 'Large' ? 'large' : 'medium');
  return animationSources.map((source) => {
    const sourceJoints = source.jointNames || [];
    const overlap = sourceJoints.filter((name) => targetJoints.has(name.toLowerCase())).length;
    const required = Math.min(3, Math.ceil(Math.min(targetJoints.size, sourceJoints.length) * 0.4));
    return {
      source,
      overlap,
      score: overlap / Math.max(1, Math.min(targetJoints.size, sourceJoints.length)),
      required,
      rigMatch: source.rig === expectedRig,
    };
  })
    .filter((match) =>
      match.overlap >= match.required &&
      match.overlap > 0 &&
      (expectedRig === 'shared' || match.source.rig === 'shared' || match.source.rig === expectedRig),
    )
    .sort((a, b) => Number(b.rigMatch) - Number(a.rigMatch) || b.score - a.score || b.overlap - a.overlap);
}

function buildPoseChoices(asset, assetClips) {
  const choices = [];
  const seenNames = new Set();
  for (const [index, clip] of assetClips.entries()) {
    const name = clip.name || `Animation ${index + 1}`;
    if (seenNames.has(name.toLowerCase())) continue;
    seenNames.add(name.toLowerCase());
    choices.push({ key: `local:${index}`, name, group: 'From this asset', clip });
  }
  if (asset.category !== 'Characters') return choices;
  for (const { source } of compatiblePoseSources(asset)) {
    for (const name of source.clipNames || []) {
      if (seenNames.has(name.toLowerCase())) continue;
      seenNames.add(name.toLowerCase());
      choices.push({ key: `${source.id}:${name}`, name, group: source.group, source: source.source });
    }
  }
  return choices;
}

function exposeAnimationControls(choices) {
  poseChoices = choices;
  const select = $('animationSelect');
  select.replaceChildren();
  const groups = new Map();
  for (const choice of choices) {
    const group = choice.group || 'Other';
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(choice);
  }
  const groupOrder = ['General', 'Movement Basic', 'Movement Advanced', 'Combat Melee', 'Combat Ranged', 'Tools', 'Simulation', 'Special', 'From this asset'];
  const orderedGroups = [...groups.keys()].sort((a, b) => {
    const ai = groupOrder.indexOf(a);
    const bi = groupOrder.indexOf(b);
    return (ai < 0 ? groupOrder.length : ai) - (bi < 0 ? groupOrder.length : bi) || a.localeCompare(b);
  });
  for (const group of orderedGroups) {
    const optgroup = document.createElement('optgroup');
    optgroup.label = group;
    for (const choice of groups.get(group)) {
      const option = document.createElement('option');
      option.value = choice.key;
      option.textContent = choice.name;
      optgroup.appendChild(option);
    }
    select.appendChild(optgroup);
  }
  $('poseControls').hidden = choices.length === 0;
  if (choices.length) {
    const defaultPose = choices.find((choice) => /^idle(?:_[ab])?$/i.test(choice.name)) ||
      choices.find((choice) => /idle/i.test(choice.name) && !/melee|ranged/i.test(choice.name)) ||
      choices[0];
    select.value = defaultPose.key;
    void playPose(defaultPose);
  }
}

function updatePauseButton() {
  const button = $('animationPause');
  const paused = Boolean(activeAction?.paused);
  button.textContent = paused ? 'Play' : 'Pause';
  button.setAttribute('aria-label', paused ? 'Resume pose' : 'Pause pose');
  button.setAttribute('aria-pressed', String(paused));
  button.disabled = !activeAction;
}

function updateTimeline() {
  if (!activeAction || !activePose || !activePose.clip) return;
  const duration = activePose.clip.duration || 0;
  const time = duration ? activeAction.time % duration : 0;
  const progress = duration ? time / duration : 0;
  const frameCount = Math.max(1, ...activePose.clip.tracks.map((track) => track.times.length));
  const frame = Math.min(frameCount, Math.floor(progress * frameCount) + 1);
  $('frameReadout').textContent = `${frame} / ${frameCount} frames`;
  $('durationReadout').textContent = `${time.toFixed(1)} / ${duration.toFixed(1)} s`;
  $('animationProgress').style.width = `${(progress * 100).toFixed(2)}%`;
}

async function playPose(choice) {
  const sequence = ++poseSequence;
  activeAction?.stop();
  activeAction = null;
  activePose = choice;
  updatePauseButton();
  $('animationTimeline').hidden = true;
  let clip = choice.clip;
  if (!clip && choice.source) {
    $('loadStatus').textContent = `Loading ${choice.name}…`;
    try {
      const gltf = await new GLTFLoader().loadAsync(choice.source);
      clip = gltf.animations.find((animation) => animation.name === choice.name);
      disposeModel(gltf.scene);
      if (!clip) throw new Error(`Animation "${choice.name}" was not found in its source file.`);
    } catch (error) {
      if (sequence !== poseSequence) return;
      console.error(`Unable to load pose "${choice.name}":`, error);
      $('loadStatus').textContent = 'Pose failed to load';
      return;
    }
  }
  if (sequence !== poseSequence || !mixer || !clip) return;
  activePose = { ...choice, clip };
  activeAction = mixer.clipAction(clip).reset().play();
  updatePauseButton();
  $('animationTimeline').hidden = false;
  $('loadStatus').textContent = `${choice.name} · ${clip.tracks.length} animated parts`;
  updateTimeline();
}

async function loadAsset(asset) {
  const sequence = ++loadSequence;
  clearModel();
  if (rendererUnavailable) {
    loading.hidden = true;
    errorPanel.hidden = false;
    errorPanel.textContent = 'This browser could not start the 3D viewer. Try a browser with WebGL enabled.';
    $('loadStatus').textContent = '3D preview unavailable';
    return;
  }
  loading.hidden = false;
  errorPanel.hidden = true;
  $('loadStatus').textContent = `Loading ${asset.name}…`;
  try {
    const gltf = await new GLTFLoader().loadAsync(asset.source);
    if (sequence !== loadSequence) {
      disposeModel(gltf.scene);
      return;
    }
    const root = new THREE.Group();
    root.add(gltf.scene);
    fitModel(root, gltf.scene, asset);
    brightenMetalReflections(gltf.scene);
    root.userData.asset = asset;
    baseMaterialMaps = [];
    gltf.scene.traverse((node) => {
      if (!node.isMesh) return;
      node.castShadow = false;
      node.receiveShadow = false;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if (!material) continue;
        if (material.map) baseMaterialMaps.push({ material, map: material.map });
        material.needsUpdate = true;
      }
    });
    turntable.add(root);
    modelRoot = root;
    modelScene = gltf.scene;
    const choices = buildPoseChoices(asset, gltf.animations);
    if (choices.length) {
      mixer = new THREE.AnimationMixer(modelScene);
    }
    exposeVariantControls(asset);
    exposeAnimationControls(choices);
    loading.hidden = true;
    $('loadStatus').textContent = choices.length ? `${choices.length} poses available` : `${asset.format} model ready`;
  } catch (error) {
    if (sequence !== loadSequence) return;
    console.error(`Unable to load KayKit asset "${asset.name}":`, error);
    loading.hidden = true;
    errorPanel.hidden = false;
    errorPanel.textContent = 'This model could not be loaded. The source file or one of its textures may be unavailable.';
    $('loadStatus').textContent = 'Model failed to load';
  }
}

function selectAsset(asset) {
  selected = asset;
  showAssetDetails(asset);
  updateGridSelection();
  loadAsset(asset);
}

function navigate(step) {
  const index = filtered.findIndex((asset) => asset.id === selected?.id);
  const next = filtered[index + step];
  if (!next) return;
  selected = next;
  while (renderedCount <= index + step && renderedCount < filtered.length) appendNextPage();
  showAssetDetails(next);
  updateGridSelection();
  grid.querySelector(`[data-asset-id="${next.id}"]`)?.scrollIntoView({ block: 'nearest' });
  loadAsset(next);
}

async function loadCatalog() {
  try {
    const response = await fetch('kaykit/catalog.json');
    if (!response.ok) throw new Error(`Catalog request failed (${response.status}).`);
    const data = await response.json();
    catalog = data.assets;
    if (!Array.isArray(catalog)) throw new Error('The asset catalog has an invalid format.');
    attachColorVariants(catalog);
    animationSources.push(...(Array.isArray(data.animationSources) ? data.animationSources : []));
    for (const asset of catalog) assetsById.set(asset.id, asset);
    $('headerCount').textContent = data.assetCount.toLocaleString();
    $('packCount').textContent = data.packCount.toLocaleString();

    const packs = [...new Set(catalog.flatMap((asset) => asset.packs))].sort((a, b) => a.localeCompare(b));
    const categories = [...new Set(catalog.map((asset) => asset.category))].sort((a, b) => a.localeCompare(b));
    const types = [...new Set(catalog.map((asset) => asset.type).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const themes = [...new Set(catalog.flatMap((asset) => asset.themes || []))].sort((a, b) => a.localeCompare(b));
    const colors = [...new Set(catalog.map((asset) => asset.color).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const materials = [...new Set(catalog.flatMap((asset) => asset.materials || []))].sort((a, b) => a.localeCompare(b));
    const sizes = [...new Set(catalog.map((asset) => asset.size).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    for (const pack of packs) {
      const option = document.createElement('option');
      option.value = pack;
      option.textContent = pack.replace(/^KayKit\s+/i, '');
      packFilter.appendChild(option);
    }
    for (const [select, values] of [
      [categoryFilter, categories],
      [typeFilter, types],
      [themeFilter, themes],
      [colorFilter, colors],
      [materialFilter, materials],
      [sizeFilter, sizes],
    ]) {
      for (const value of values) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = value;
        select.appendChild(option);
      }
    }
    $('loadStatus').textContent = `${data.duplicateCount.toLocaleString()} exact duplicates removed`;
    applyFilters();
    if (selected) showAssetDetails(selected);
  } catch (error) {
    console.error('Unable to load the KayKit catalog:', error);
    $('resultCount').textContent = 'The asset catalog could not be loaded';
    $('loadStatus').textContent = 'Catalog unavailable';
    errorPanel.hidden = false;
    errorPanel.textContent = 'Could not load the asset catalog. Rebuild the app and refresh this page.';
    loading.hidden = true;
  }
}

function animate(now) {
  frameId = requestAnimationFrame(animate);
  const delta = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  mixer?.update(delta);
  updateTimeline();
  if (renderer && canvas.clientWidth && canvas.clientHeight) renderer.render(scene, camera);
}

let lastFrame = performance.now();
if (renderer) {
  resizeViewer();
  new ResizeObserver(resizeViewer).observe($('viewerStage'));
  animate(performance.now());
}

canvas.addEventListener('contextmenu', (event) => event.preventDefault());
canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 && event.pointerType !== 'touch') return;
  dragging = true;
  lastPointer = { x: event.clientX, y: event.clientY };
  canvas.setPointerCapture(event.pointerId);
  event.preventDefault();
});
canvas.addEventListener('pointermove', (event) => {
  if (!dragging || !lastPointer) return;
  yaw -= (event.clientX - lastPointer.x) * 0.008;
  pitch = THREE.MathUtils.clamp(pitch + (event.clientY - lastPointer.y) * 0.008, -1.15, 1.15);
  lastPointer = { x: event.clientX, y: event.clientY };
  updateCamera();
});
const stopDragging = () => { dragging = false; lastPointer = null; };
canvas.addEventListener('pointerup', stopDragging);
canvas.addEventListener('pointercancel', stopDragging);
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  distance = THREE.MathUtils.clamp(distance * Math.exp(event.deltaY * 0.001), 2.2, 30);
  updateCamera();
}, { passive: false });

search.addEventListener('input', applyFilters);
for (const filter of [packFilter, categoryFilter, typeFilter, themeFilter, colorFilter, materialFilter, sizeFilter]) {
  filter.addEventListener('change', applyFilters);
}
grid.addEventListener('scroll', () => {
  if (grid.scrollTop + grid.clientHeight >= grid.scrollHeight - 360 && renderedCount < filtered.length) appendNextPage();
}, { passive: true });
$('previousAsset').addEventListener('click', () => navigate(-1));
$('nextAsset').addEventListener('click', () => navigate(1));
$('clearFilters').addEventListener('click', () => {
  search.value = '';
  packFilter.value = '';
  categoryFilter.value = '';
  typeFilter.value = '';
  themeFilter.value = '';
  colorFilter.value = '';
  materialFilter.value = '';
  sizeFilter.value = '';
  applyFilters();
  search.focus();
});
$('resetView').addEventListener('click', () => {
  resetCamera();
});
$('animationSelect').addEventListener('change', () => {
  const choice = poseChoices.find((item) => item.key === $('animationSelect').value);
  if (choice) void playPose(choice);
});
$('variantSelect').addEventListener('change', () => {
  const choice = variantOptions.get($('variantSelect').value);
  if (!choice) return;
  if (choice.kind === 'model') {
    showAssetDetails(choice.asset);
    loadAsset(choice.asset);
    return;
  }
  void applyTextureVariant(choice.asset, choice.textureVariant).catch((error) => {
    console.error(`Unable to load ${choice.textureVariant.label} for "${choice.asset.name}":`, error);
    $('loadStatus').textContent = 'Color variation failed to load';
  });
});
$('animationPause').addEventListener('click', () => {
  if (!activeAction) return;
  activeAction.paused = !activeAction.paused;
  updatePauseButton();
});
$('themeToggle').addEventListener('click', () => {
  const light = document.body.classList.toggle('light');
  document.body.classList.toggle('dark', !light);
  try {
    const settings = JSON.parse(localStorage.getItem('ll-settings') || '{}');
    localStorage.setItem('ll-settings', JSON.stringify({ ...settings, theme: light ? 'light' : 'dark' }));
  } catch (error) {
    console.warn('Could not save the selected color theme:', error);
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key === '/' && !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
    event.preventDefault();
    search.focus();
  } else if (event.key === 'ArrowLeft' && !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) navigate(-1);
  else if (event.key === 'ArrowRight' && !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) navigate(1);
});
window.addEventListener('pagehide', () => {
  cancelAnimationFrame(frameId);
  clearModel();
  environmentTarget?.dispose();
  disposeThumbnailRenderer();
  renderer?.dispose();
});

loadCatalog();
