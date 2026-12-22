import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Rig_Medium joint indices on the three sport outfits. The garment uses the same
// bind space as the native head, ActionFigure arms and Protagonist B legs.
const HIPS = 1, SPINE = 2, CHEST = 3, HEAD = 4, LEFT_LEG = 15, RIGHT_LEG = 19;
const SHIRT = -1, ORIGINAL = 0, ARM = 1, SHORTS = 2, BINDING = 3, NECK = 4;

function jersey(flight, pro) {
  const positions = [], uv = [], joints = [], weights = [], parts = [], indices = [];
  const shoulder = flight ? .247 : .305, chest = pro ? .34 : flight ? .314 : .303;
  // Tailored cross sections: height, half width/depth, hips and chest influence,
  // then the drop at the centre of the neckline.
  const collar = flight ? .125 : .075;
  const sections = [
    [SHORTS, [
      [.404, .085, .076, .89, 0], [.428, .199, .131, .86, 0],
      [.459, .283, .178, .79, 0], [.519, .308, .207, .69, 0], [.565, .293, .209, .55, 0],
    ]],
    [SHIRT, [
      [.562, .294, .213, .55, 0], [.576, .316, .23, .5, 0], [.61, .317, .232, .42, 0],
      [.68, .303, .222, .24, .04], [.823, .307, .229, .09, .11],
      [.954, chest, .241, .03, .26], [1.022, shoulder + .021, .222, 0, .55, .019],
      [1.12, shoulder, .19, 0, .77, collar * .74], [1.165, shoulder - .024, .163, 0, .86, collar],
    ]],
    [BINDING, [
      [1.165, shoulder - .024, .163, 0, .86, collar], [1.171, shoulder - .025, .166, 0, .87, collar],
      [1.18, .163, .145, 0, .89, collar], [1.176, .154, .138, 0, .89, collar],
    ]],
    [NECK, [
      [1.176, .154, .138, 0, .89, collar], [1.205, .134, .125, 0, .93, .034],
      [1.35, .128, .12, 0, 1], [1.36, 0, 0, 0, 1],
    ]],
  ];
  const count = 32;
  for (const [part, rings] of sections) {
    rings.forEach(([height, rx, rz, hips, upper, drop = 0], row) => {
      for (let i = 0; i <= count; i++) {
        const angle = i * 2 * Math.PI / count, s = Math.sin(angle), c = Math.cos(angle);
        const y = height - drop * (s > 0 ? s * s : .28 * s * s);
        const taper = pro ? 1 - .14 * Math.exp(-(((height - .68) / .21) ** 2)) : 1;
        const x = -rx * c * taper, z = rz * s * taper;
        const n = parts.length;
        positions.push(x, y, z);
        uv.push(i / count, THREE.MathUtils.clamp((y - .562) / .603, 0, 1));
        joints.push(HIPS, SPINE, CHEST, 0);
        weights.push(hips, 1 - hips - upper, upper, 0);
        parts.push(part);
        if (row && i) {
          const prev = n - count - 1;
          indices.push(prev - 1, prev, n, prev - 1, n, n - 1);
        }
      }
    });
  }
  if (pro) {
    // A single continuous shoulder-to-wrist surface follows both joints in a throw.
    const arm = [
      [.136, .03, .03], [.184, .103, .097], [.228, .116, .105], [.267, .114, .106],
      [.31, .096, .093], [.36, .095, .086], [.409, .08, .073], [.454, .069, .065],
      [.494, .074, .07], [.542, .081, .074], [.615, .069, .065], [.693, .053, .055],
      [.727, .054, .057], [.772, .059, .063], [.819, .048, .05],
    ];
    for (const side of [-1, 1]) {
      const upper = side === 1 ? 5 : 10;
      arm.forEach(([x, ry, rz], row) => {
        const fore = THREE.MathUtils.smoothstep(x, .36, .545);
        const wrist = THREE.MathUtils.smoothstep(x, .65, .758);
        for (let i = 0; i <= count; i++) {
          const a = i * 2 * Math.PI / count, n = parts.length;
          positions.push(x * side, 1.106 + Math.cos(a) * ry, Math.sin(a) * rz * side);
          uv.push(0, 0);
          joints.push(upper, upper + 1, upper + 2, 0);
          weights.push(1 - fore, fore - wrist, wrist, 0);
          parts.push(ARM);
          if (row && i) {
            const prev = n - count - 1;
            indices.push(prev - 1, prev, n, prev - 1, n, n - 1);
          }
        }
      });
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(joints, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  g.setAttribute('kitPart', new THREE.Float32BufferAttribute(parts, 1));
  g.setIndex(indices); g.computeVertexNormals();
  return g;
}

export function tailor(source, flight, pro) {
  const body = source.clone();
  const { position, skinIndex, skinWeight } = body.attributes;
  const parts = new Float32Array(position.count);
  const torso = joint => joint >= HIPS && joint <= CHEST;
  // The native gloved hands (8, 13) are separate complete pieces.
  const arm = joint => (joint >= 5 && joint <= 7) || (joint >= 10 && joint <= 12);
  const retained = [];
  for (let t = 0; t < body.index.count; t += 3) {
    const a = body.index.getX(t), b = body.index.getX(t + 1), c = body.index.getX(t + 2);
    const bone = skinIndex.getX(a);
    if (!torso(bone) && !(pro && arm(bone))) retained.push(a, b, c);
  }
  body.setIndex(retained);
  for (let i = 0; i < position.count; i++) {
    const bone = skinIndex.getX(i);
    parts[i] = bone >= LEFT_LEG ? SHORTS : bone > HEAD ? ARM : ORIGINAL;
    if (pro && (bone === 8 || bone === 13)) {
      const wrist = bone === 8 ? .785 : -.785;
      position.setXYZ(i, wrist + (position.getX(i) - wrist) * .8,
        1.106 + (position.getY(i) - 1.106) * .79, position.getZ(i) * .79);
    }
    if (bone < LEFT_LEG) continue;
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    if (y < .229) continue;
    // Move the rolled trouser hem up the thigh and refit it to the thigh joint.
    // Below it, the original calf continues into the sneaker without a skin gap.
    const leg = bone >= RIGHT_LEG ? RIGHT_LEG : LEFT_LEG;
    const cx = leg === RIGHT_LEG ? -.171 : .171;
    const hem = y >= .254;
    const h = !hem ? y : y < .322 ? .353 + (y - .254) * .275 : .372 + (y - .322) * .79;
    const radius = Math.hypot(x - cx, z);
    const flare = (flight ? .158 : .145) * (pro ? .92 : 1);
    const size = y > .256 && y < .47
      ? (flare + (y < .322 ? .003 : 0)) / Math.max(.08, radius)
      : 1.06;
    position.setXYZ(i, cx + (x - cx) * size, h, z * size * (hem ? 1.19 : 1));
    const thigh = THREE.MathUtils.smoothstep(h, .233, .396);
    skinIndex.setXYZW(i, leg, leg + 1, 0, 0);
    skinWeight.setXYZW(i, thigh, 1 - thigh, 0, 0);
  }
  body.setAttribute('kitPart', new THREE.BufferAttribute(parts, 1));
  const top = jersey(flight, pro);
  const result = mergeGeometries([body, top]);
  body.dispose(); top.dispose();
  return result;
}
