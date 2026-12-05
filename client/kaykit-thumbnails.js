import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { brightenMetalReflections, configureStudioRenderer, createStudioEnvironment, createStudioLights } from './kaykit-lighting.js';

const SIZE = 96;
const cache = new Map();
const pending = new Map();
const queue = [];
const stage = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, 1, 0.01, 100);
let renderer;
let environmentTarget;
let unavailable = false;
let running = false;

createStudioLights(stage);

function getRenderer() {
  if (renderer || unavailable) return renderer;
  try {
    const canvas = document.createElement('canvas');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE, SIZE, false);
    configureStudioRenderer(renderer);
    try {
      environmentTarget = createStudioEnvironment(renderer);
      stage.environment = environmentTarget.texture;
      stage.environmentIntensity = 0.55;
    } catch (error) {
      console.error('Unable to create the 3D thumbnail studio environment:', error);
    }
    return renderer;
  } catch (error) {
    unavailable = true;
    console.error('Unable to initialize 3D asset thumbnails:', error);
    return null;
  }
}

function disposeModel(root) {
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

function drawModel(gltf) {
  const gl = getRenderer();
  if (!gl) return '';
  const root = new THREE.Group();
  root.add(gltf.scene);
  brightenMetalReflections(gltf.scene);
  stage.add(root);
  try {
    const bounds = new THREE.Box3().setFromObject(gltf.scene);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const largest = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(largest) || largest <= 0) throw new Error('Model has no 3D geometry.');
    const scale = 1.75 / largest;
    root.scale.setScalar(scale);
    root.position.set(-center.x * scale, -center.y * scale, -center.z * scale);

    const pitch = 0.48;
    const distance = Math.max(size.y * scale, Math.max(size.x, size.z) * scale) * 1.85;
    const horizontal = Math.cos(pitch) * distance;
    camera.position.set(Math.sin(0.55) * horizontal, Math.sin(pitch) * distance, Math.cos(0.55) * horizontal);
    camera.lookAt(0, 0, 0);
    gl.render(stage, camera);
    return gl.domElement.toDataURL('image/webp', 0.76);
  } finally {
    root.removeFromParent();
  }
}

function remember(id, imageData) {
  cache.delete(id);
  cache.set(id, imageData);
  while (cache.size > 240) cache.delete(cache.keys().next().value);
}

function flush(item, imageData) {
  for (const image of item.images) {
    if (!image.isConnected || image.dataset.assetId !== item.asset.id) continue;
    if (imageData) image.src = imageData;
    else image.parentElement?.classList.add('failed');
  }
}

async function drain() {
  if (running) return;
  running = true;
  while (queue.length) {
    const item = queue.shift();
    if (!item.images.size) {
      pending.delete(item.asset.id);
      continue;
    }
    let gltf;
    try {
      gltf = await new GLTFLoader().loadAsync(item.asset.source);
      const imageData = drawModel(gltf);
      if (imageData) remember(item.asset.id, imageData);
      flush(item, imageData);
    } catch (error) {
      console.warn(`Could not create a thumbnail for "${item.asset.name}":`, error);
      flush(item, '');
    } finally {
      if (gltf?.scene) disposeModel(gltf.scene);
      pending.delete(item.asset.id);
    }
  }
  running = false;
}

export function queueThumbnail(image, asset) {
  image.dataset.assetId = asset.id;
  image.alt = '';
  const cached = cache.get(asset.id);
  if (cached) {
    cache.delete(asset.id);
    cache.set(asset.id, cached);
    image.src = cached;
    return;
  }
  if (unavailable) {
    image.parentElement?.classList.add('failed');
    return;
  }
  const existing = pending.get(asset.id);
  if (existing) {
    existing.images.add(image);
    return;
  }
  const item = { asset, images: new Set([image]) };
  pending.set(asset.id, item);
  queue.push(item);
  void drain();
}

export function disposeThumbnailRenderer() {
  environmentTarget?.dispose();
  renderer?.dispose();
  environmentTarget = null;
  renderer = null;
}
