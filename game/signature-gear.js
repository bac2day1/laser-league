import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Order matches the four printed badges in tools/build-signature-gear.py.
const kits = {
  elf: { color: '#8cf9df', parts: ['Mantle', 'Cuff'] },
  imp: { color: '#ff8961', parts: ['Cuff', 'Guard'] },
  orc: { color: '#d9f56e', parts: ['Mantle', 'Guard'] },
  puglin: { color: '#ffbf50', parts: ['Mantle', 'Cuff', 'Guard'] },
};
export const gearStyles = ['none', ...Object.keys(kits)];
const base = new URL('../assets/kk/trial/gear/', import.meta.url);
// Portraits can render and dispose a hero in the very same frame.
const [parts, badges] = typeof document === 'undefined' ? [] : await Promise.all([
  new GLTFLoader().loadAsync(new URL('ranger.glb', base).href).then(g => g.scene),
  new THREE.ImageLoader().loadAsync(new URL('league-print.png', base).href),
]).catch(error => {
  console.warn('Signature gear unavailable', error);
  return [];
});

// Offsets and scale in each athlete's glTF bind space, relative to its joints.
const fit = {
  Mantle: ['upperarm', [.012, .008, -.008, 1.02, 1, 1], [.023, .003, .002, .83, .77, .73]],
  Cuff: ['lowerarm', [.026, -.012, -.006, .74, 1.43, 1.2], [.022, -.003, .004, .72, 1.06, 1.02]],
  Guard: ['calf', [.008, -.008, -.008, .82, .94, .98], [.001, -.006, -.012, .79, .92, .93]],
};

function printBadge(texture, design) {
  const canvas = texture?.image;
  if (!canvas?.getContext) return;
  const ctx = canvas.getContext('2d');
  const w = Math.round(canvas.width * .104), h = Math.round(canvas.height * .232);
  const x = Math.round(canvas.width * .32), y = Math.round(canvas.height * .53);
  const original = ctx.getImageData(x, y, w, h);
  ctx.save();
  ctx.resetTransform();
  ctx.drawImage(badges, design * 128, 0, 128, 128, x, y, w, h);
  ctx.restore();
  texture.needsUpdate = true;
  return () => {
    ctx.putImageData(original, x, y);
    texture.needsUpdate = true;
  };
}

const equipped = new WeakMap();

export function applyGear(R, style) {
  const skeleton = R.mesh?.skeleton;
  if (!parts || !R.ready || skeleton?.bones.length !== 65) return;
  const old = equipped.get(R);
  const materials = R.materials();
  if (old) {
    for (const mesh of old.meshes) mesh.removeFromParent();
    old.restore?.();
    const index = materials.indexOf(old.material);
    if (index >= 0) materials.splice(index, 1);
    old.material.dispose();
    equipped.delete(R);
  }
  const design = gearStyles.indexOf(style) - 1;
  if (design < 0) return;
  const shorts = materials.find(m => m.name === 'Shorts');
  const body = R.hero.id === 'jet' ? 2 : 1;
  // Inherit the athlete's current ghost/portrait shading, not a shared material.
  const material = materials.find(m => m.name === 'Binding')?.clone() ?? new THREE.MeshStandardMaterial();
  Object.assign(material, { name: 'Signature', vertexColors: true, roughness: .48, metalness: .28 });
  material.color.set(kits[style].color);
  materials.push(material);
  const meshes = [];
  for (const name of kits[style].parts) {
    const geometry = parts.getObjectByName(name).geometry;
    const [x, y, z, sx, sy, sz] = fit[name][body];
    for (const sign of [1, -1]) {
      const bone = skeleton.getBoneByName(`${fit[name][0]}_${sign > 0 ? 'l' : 'r'}`);
      const inverse = skeleton.boneInverses[skeleton.bones.indexOf(bone)];
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `Signature_${name}_${bone.name}`;
      mesh.castShadow = mesh.receiveShadow = true;
      // Cancel only the bind rotation; the parent supplies translation and motion.
      mesh.quaternion.setFromRotationMatrix(inverse);
      mesh.position.set(x * sign, y, z).applyQuaternion(mesh.quaternion);
      mesh.scale.set(sx * sign, sy, sz);
      bone.add(mesh);
      meshes.push(mesh);
    }
  }
  equipped.set(R, { meshes, material, restore: printBadge(shorts?.map, design) });
}
