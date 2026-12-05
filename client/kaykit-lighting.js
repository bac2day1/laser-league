import * as THREE from 'three';

export function createStudioLights(scene, { shadows = false } = {}) {
  const hemisphere = new THREE.HemisphereLight(0xfff5e5, 0x4a3929, 0.42);
  scene.add(hemisphere);

  const key = new THREE.DirectionalLight(0xffedcf, 1.55);
  key.position.set(-4, 8, 7);
  key.castShadow = shadows;
  if (shadows) {
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -5;
    key.shadow.camera.right = 5;
    key.shadow.camera.top = 6;
    key.shadow.camera.bottom = -5;
    key.shadow.bias = -0.00015;
  }
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xfff8ea, 0.48);
  fill.position.set(5, 4, 8);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffdfb0, 0.3);
  rim.position.set(3, 6, -6);
  scene.add(rim);
  return { key, fill, rim, hemisphere };
}

export function createStudioEnvironment(renderer) {
  const studio = new THREE.Scene();
  const sphere = new THREE.SphereGeometry(20, 32, 24);
  const positions = sphere.attributes.position;
  const colors = [];
  const color = new THREE.Color();
  for (let index = 0; index < positions.count; index++) {
    const height = positions.getY(index) / 20;
    color.setRGB(0.22 + 0.07 * height, 0.17 + 0.06 * height, 0.12 + 0.04 * height);
    if (height > 0.5) color.multiplyScalar(1.35);
    if (height < -0.2) color.setRGB(0.2, 0.15, 0.1);
    colors.push(color.r, color.g, color.b);
  }
  sphere.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const backdrop = new THREE.Mesh(
    sphere,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }),
  );
  studio.add(backdrop);

  const panels = [];
  const addPanel = (width, height, position, intensity, tint) => {
    const geometry = new THREE.PlaneGeometry(width, height);
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(tint).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const panel = new THREE.Mesh(geometry, material);
    panel.position.set(...position);
    panel.lookAt(0, 0, 0);
    studio.add(panel);
    panels.push(panel);
  };
  addPanel(14, 9, [-12, 8, 10], 2.4, 0xffe2b9);
  addPanel(9, 12, [14, 4, 7], 2.1, 0xffe4c4);
  addPanel(12, 5, [0, 5, -15], 2, 0xffecd4);
  addPanel(11, 8, [0, 16, 2], 2.4, 0xfff0d8);
  addPanel(12, 4, [0, -7, 9], 0.8, 0xffd7a8);

  const generator = new THREE.PMREMGenerator(renderer);
  try {
    return generator.fromScene(studio, 0.02);
  } finally {
    generator.dispose();
    sphere.dispose();
    backdrop.material.dispose();
    for (const panel of panels) {
      panel.geometry.dispose();
      panel.material.dispose();
    }
  }
}

export function configureStudioRenderer(renderer) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
}

export function brightenMetalReflections(root) {
  root.traverse((node) => {
    if (!node.isMesh) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      if (!material?.isMeshStandardMaterial || material.metalness < 0.85 || material.roughness > 0.4) continue;
      material.envMapIntensity = Math.max(material.envMapIntensity, 4);
      material.metalness = Math.min(material.metalness, 0.82);
      material.needsUpdate = true;
    }
  });
}
