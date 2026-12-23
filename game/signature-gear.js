import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { accessories } from './athlete-profile.js';

// Order matches the four printed badges in tools/build-signature-gear.py.
const kits = {
  elf: { color: '#8cf9df', parts: ['Mantle', 'Cuff'] },
  imp: { color: '#ff8961', parts: ['Cuff', 'Guard'] },
  orc: { color: '#d9f56e', parts: ['Mantle', 'Guard'] },
  puglin: { color: '#ffbf50', parts: ['Mantle', 'Cuff', 'Guard'] },
};
export const gearStyles = ['none', ...Object.keys(kits), ...accessories];
const base = new URL('../assets/kk/trial/gear/', import.meta.url);
// Portraits can render and dispose a hero in the very same frame.
const [parts, badges, circuit] = typeof document === 'undefined' ? [] : await Promise.all([
  new GLTFLoader().loadAsync(new URL('ranger.glb', base).href).then(g => g.scene)
    .catch(error => console.error('Ranger gear unavailable', error)),
  new THREE.ImageLoader().loadAsync(new URL('league-print.png', base).href)
    .catch(error => console.error('League prints unavailable', error)),
  new GLTFLoader().loadAsync(new URL('circuit.glb?v=2', base).href).then(g => g.scene)
    .catch(error => console.error('Wild Circuit models unavailable', error)),
]);

// Offsets and scale in each athlete's glTF bind space, relative to its joints.
const fit = {
  Mantle: ['upperarm', [.012, .008, -.008, 1.02, 1, 1], [.023, .003, .002, .83, .77, .73]],
  Cuff: ['lowerarm', [.026, -.012, -.006, .74, 1.43, 1.2], [.022, -.003, .004, .72, 1.06, 1.02]],
  Guard: ['calf', [.008, -.008, -.008, .82, .94, .98], [.001, -.006, -.012, .79, .92, .93]],
};

function printBadge(texture, design) {
  const canvas = texture?.image;
  if (!canvas?.getContext || !badges) return;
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
let jetCap;
const ombre = {
  bassline: ['#31205b', '#72ffdd'],
  'petal-storm': ['#24152e', '#ec69aa'],
  'alt-2': ['#9e1e37', '#ffbf40'],
  'alt-3': ['#efae62', '#fffbed'],
};

// Only the Icon gets the two-tone finish. Its unlocked cut still takes any dye.
function colorEnds(piece, star) {
  const [root, tip] = ombre[star.reward].map(hex => new THREE.Color(hex));
  const shape = piece.geometry.clone();
  const { position, color } = shape.attributes;
  const c = new THREE.Color();
  for (let i = 0; i < color.count; i++) {
    const y = position.getY(i), z = position.getZ(i);
    const distance = star.reward === 'petal-storm' ? -y : star.reward === 'alt-2' ? -z : y;
    const blend = THREE.MathUtils.smoothstep(distance, -.015, .15);
    c.copy(root).lerp(tip, blend).multiplyScalar(color.getX(i));
    color.setXYZ(i, c.r, c.g, c.b);
  }
  piece.material.color.set(0xffffff);
  piece.geometry = shape;
  piece.material.addEventListener('dispose', () => shape.dispose());
}

export function fitCircuit(R, player) {
  if (!circuit) return;
  const { cut, facialHair, gear, star } = player;
  const jet = R.hero.id === 'jet';
  const skeleton = R.mesh.skeleton;
  function attach(name, dye, joint = 'Head') {
    const bone = skeleton.getBoneByName(joint);
    const inverse = skeleton.boneInverses[skeleton.bones.indexOf(bone)];
    const source = circuit.getObjectByName(name);
    if (!source) throw new Error(`Missing Wild Circuit module: ${name}`);
    const material = new THREE.MeshStandardMaterial({
      color: dye || '#ffffff', vertexColors: true, roughness: dye ? .74 : .46,
      metalness: name.startsWith('Gear') && name !== 'Gear7' ? .38 : .04,
    });
    R.materials().push(material);
    const mesh = new THREE.Mesh(source.geometry, material);
    mesh.name = dye ? `Hair_${name}` : name.startsWith('Gear') ? 'CircuitAccessory' : name;
    mesh.castShadow = mesh.receiveShadow = true;
    // Modules share an eye-line origin in bind space, not a bone-local pivot.
    mesh.quaternion.setFromRotationMatrix(inverse);
    mesh.position.set(0, jet ? 1.656 : 1.700, jet ? -.004 : 0).applyMatrix4(inverse);
    if (jet && joint !== 'Head') mesh.scale.setScalar(.91);
    bone.add(mesh);
    return mesh;
  }
  if (star?.beast) {
    R.rig.getObjectByName('Eyes').visible = R.rig.getObjectByName('Eyebrows').visible = false;
    attach(star.reward);
    attach(star.reward + '-ruff', null, 'spine_03');
  } else {
    if (star?.reward === 'pack-phantom') attach('DuskHood');
    if (jet && cut >= 5) {
      // Give the buzzed underlayer clearance over the back of Jet's skull.
      const cap = R.rig.getObjectByName('Hair_BuzzedFemale');
      if (!jetCap) {
        jetCap = cap.geometry.clone();
        const p = jetCap.attributes.position;
        for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + Math.min(0, p.getZ(i)) * .053);
      }
      cap.geometry = jetCap;
    }
    if (cut >= 4) {
      const hair = attach(`Cut${cut}`, player.hair);
      if (star && ombre[star.reward]) colorEnds(hair, star);
    }
    if (facialHair >= 2) attach(`Beard${facialHair}`, player.hair);
    if (accessories.includes(gear)) {
      const piece = attach(`Gear${gearStyles.indexOf(gear)}`, null, gear === 'Cowl' ? 'spine_03' : 'Head');
      if (gear === 'Cowl' && star && star.reward !== 'alt-1') {
        // Two woven variants of the crimson scarf: indigo and antique brass.
        const fabric = piece.geometry.clone();
        const c = fabric.attributes.color;
        for (let i = 0; i < c.count; i++) {
          const r = c.getX(i), g = c.getY(i), b = c.getZ(i);
          if (star.reward === 'pack-phantom') c.setXYZ(i, r * .24, b, r);
          else c.setXYZ(i, r, r * .45, g);
        }
        piece.geometry = fabric;
        piece.material.addEventListener('dispose', () => fabric.dispose());
      }
    }
  }
}

export function applyGear(R, style, finish) {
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
  if (!kits[style]) return;
  const shorts = materials.find(m => m.name === 'Shorts');
  const body = R.hero.id === 'jet' ? 2 : 1;
  // Inherit the athlete's current ghost/portrait shading, not a shared material.
  const material = materials.find(m => m.name === 'Binding')?.clone() ?? new THREE.MeshStandardMaterial();
  Object.assign(material, { name: 'Signature', vertexColors: true, roughness: .48, metalness: .28 });
  material.color.set(finish || kits[style].color);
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
