// Rig validation sheet. Query: glb=robotcat_rigged|robotcat_front|robotcat_low  pose=rest,armsup,...  view=front,side,back,q  cell=px  joints=1  weights=1  wire=1
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const Q = new URLSearchParams(location.search);
const glbName = Q.get('glb') || 'robotcat_rigged';
const poses = (Q.get('pose') || 'rest').split(',');
const views = (Q.get('view') || 'front,side,back,q').split(',');
const cell = +(Q.get('cell') || Math.floor(Math.min(innerWidth / (Q.get('view') || 'a,b,c,d').split(',').length, innerHeight / (Q.get('bones') || Q.get('pose') || 'rest').split(Q.get('bones') ? '|' : ',').length)));
const showJoints = Q.get('joints') === '1', showW = Q.get('weights') === '1', wire = Q.get('wire') === '1';
const camY = +(Q.get('cy') || 0.85), camD = +(Q.get('cd') || 3.4), fov = +(Q.get('fov') || 30), camX = +(Q.get('cx') || 0), camZ = +(Q.get('cz') || 0);
const ratio = Math.min(window.devicePixelRatio || 1, 1);

const D = Math.PI / 180;
// bone -> [x,y,z] degrees (applied after rest rotation, world-aligned axes since rest local rotations are identity)
export const POSES = {
  rest: {},
  armsup: { LeftArm: [0, 0, 115], RightArm: [0, 0, -115], LeftForeArm: [0, 0, 25], RightForeArm: [0, 0, -25] },
  armsfwd: { LeftArm: [-90, 0, 0], RightArm: [-90, 0, 0], LeftForeArm: [-40, 0, 0], RightForeArm: [-40, 0, 0] },
  armsback: { LeftArm: [60, 0, 10], RightArm: [60, 0, -10], LeftForeArm: [30, 0, 0], RightForeArm: [30, 0, 0] },
  tpose: { LeftArm: [0, 0, 70], RightArm: [0, 0, -70] },
  cross: { LeftArm: [-30, 50, -60], RightArm: [-30, -50, 60], LeftForeArm: [-80, 0, 0], RightForeArm: [-80, 0, 0] },
  split: { LeftUpLeg: [0, 0, 55], RightUpLeg: [0, 0, -55], LeftFoot: [0, 0, -30], RightFoot: [0, 0, 30], Hips: { p: [0, -0.2, 0] } },
  stride: { LeftUpLeg: [-50, 0, 0], RightUpLeg: [40, 0, 0], LeftLeg: [10, 0, 0], RightLeg: [70, 0, 0], LeftFoot: [20, 0, 0], RightFoot: [-20, 0, 0], LeftArm: [40, 0, 0], RightArm: [-50, 0, 0], LeftForeArm: [-40, 0, 0], RightForeArm: [-60, 0, 0] },
  kneebend: { Hips: { p: [0, -0.28, 0] }, LeftUpLeg: [-85, 0, 0], RightUpLeg: [-85, 0, 0], LeftLeg: [110, 0, 0], RightLeg: [110, 0, 0], LeftFoot: [-25, 0, 0], RightFoot: [-25, 0, 0], Spine: [15, 0, 0], Spine1: [15, 0, 0] },
  headturn: { Neck: [10, 35, 0], Head: [-10, 30, 12] },
  headdown: { Neck: [25, 0, 0], Head: [25, 0, 0] },
  earflop: { LeftEar: [0, 0, 40], RightEar: [0, 0, -40], LeftEar2: [0, 0, 50], RightEar2: [0, 0, -50] },
  bow: { Spine: [35, 0, 0], Spine1: [35, 0, 0], Spine2: [20, 0, 0] },
  twist: { Spine: [0, 25, 0], Spine1: [0, 25, 0], Spine2: [0, 20, 0], Head: [0, -30, 0] },
  lean: { Hips: { p: [0, -0.04, 0] }, Spine: [0, 0, 12], Spine1: [0, 0, 12], Neck: [0, 0, -15] },
  punch: { LeftArm: [-90, 0, 0], LeftForeArm: [-5, 0, 0], LeftHand: [0, 0, 0], RightArm: [30, 0, -10], RightForeArm: [-95, 0, 0], Spine: [0, -20, 0], Spine1: [0, -20, 0] },
  wrist: { LeftForeArm: [-90, 0, 0], RightForeArm: [-90, 0, 0], LeftHand: [0, 0, 60], RightHand: [0, 0, -60] },
  toes: { LeftFoot: [-35, 0, 0], RightFoot: [-35, 0, 0], LeftToeBase: [-30, 0, 0], RightToeBase: [-30, 0, 0] },
  jump: { Hips: { p: [0, 0.2, 0] }, LeftUpLeg: [-60, 0, 8], RightUpLeg: [-30, 0, -8], LeftLeg: [90, 0, 0], RightLeg: [70, 0, 0], LeftArm: [0, 0, 140], RightArm: [0, 0, -140] },
};
const VIEWS = { front: 0, side: 90, back: 180, q: 38, q2: -38 };

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(ratio);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.setScissorTest(true);
document.body.appendChild(renderer.domElement);
const cols = views.length;
const boneRows = Q.get('bones') ? Q.get('bones').split('|') : null; // one row per bone group (heat map of those bones' weights), pose[0] applied
const rows = boneRows ? boneRows.length : poses.length;
renderer.setSize(cols * cell, rows * cell);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x303744);
const pm = new THREE.PMREMGenerator(renderer);
scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.9;
const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(2, 3, 3); scene.add(key);
const grid = new THREE.GridHelper(4, 16, 0x667, 0x445); scene.add(grid);
// ruler=1: 0.1 m grid (bold each 0.5) in the XY plane (front/back views) or ZY plane (side view) drawn over the model for measuring
const rulers = [];
if (Q.get('ruler') === '1') {
  const pts = [], pts5 = [];
  for (let i = -10; i <= 10; i++) { const a = i * 0.1, t = i % 5 === 0 ? pts5 : pts; t.push(a, -0.2, 0, a, 2, 0); }
  for (let i = -2; i <= 20; i++) { const a = i * 0.1, t = i % 5 === 0 ? pts5 : pts; t.push(-1, a, 0, 1, a, 0); }
  const mk = (p, c) => { const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: c, depthTest: false, transparent: true, opacity: 0.55 })); l.renderOrder = 99; return l; };
  rulers.push(mk(pts, 0x88ffaa), mk(pts5, 0xffee55));
  for (const r of rulers) scene.add(r);
}
const cam = new THREE.PerspectiveCamera(fov, 1, 0.1, 50);

const info = document.getElementById('info');
const gltf = await new GLTFLoader().loadAsync(`${location.pathname.replace('.html', '')}_${glbName}.glb`);
const root = gltf.scene; scene.add(root);
{ const b = new THREE.Box3().setFromObject(root), h = b.max.y - b.min.y; if (h < 0.5 || h > 3) { root.scale.setScalar(1.7 / h); root.position.y = -b.min.y * root.scale.x; } console.log('bbox', b.min.toArray(), b.max.toArray()); }
let skinned = null; const bones = {};
root.traverse((o) => { if (o.isSkinnedMesh) skinned = o; if (o.isBone) bones[o.name.replace(/^mixamorig:?/, '')] = o; });
const mesh = skinned || (() => { let m; root.traverse((o) => { if (o.isMesh) m = o; }); return m; })();
const rest = {}; for (const k in bones) rest[k] = { q: bones[k].quaternion.clone(), p: bones[k].position.clone() };
const geo = mesh.geometry;
const tris = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
info.textContent = `${glbName}  tris ${tris | 0}  bones ${Object.keys(bones).length}  skinned ${!!skinned}`;

if (wire) mesh.material = new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true });
let paint = null;
if (showW && skinned) {
  const names = skinned.skeleton.bones.map((b) => b.name.replace('mixamorig', ''));
  const pal = names.map((_, i) => new THREE.Color().setHSL((i * 0.6180339) % 1, 0.9, 0.5));
  const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, n = si.count, col = new Float32Array(n * 3);
  paint = (list) => {
    const only = list ? list.split(',').map((s) => names.indexOf(s)) : null; col.fill(0);
    for (let v = 0; v < n; v++) for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(v, k), b = si.getComponent(v, k);
      if (only) { if (only.includes(b)) { col[v * 3] += w; col[v * 3 + 1] += w * (1 - w) * 1.5; col[v * 3 + 2] += 0.15 * w; } else if (w > 0) { col[v * 3] += 0.08 * w; col[v * 3 + 1] += 0.08 * w; col[v * 3 + 2] += 0.12 * w; } continue; }
      const c = pal[b]; col[v * 3] += c.r * w; col[v * 3 + 1] += c.g * w; col[v * 3 + 2] += c.b * w;
    }
    geo.attributes.color.needsUpdate = true;
  };
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  paint(null);
  mesh.material = new THREE.MeshBasicMaterial({ vertexColors: true });
  window.boneNames = names;
}
let helper = null;
if (Q.get('ghost') === '1') { mesh.material.transparent = true; mesh.material.opacity = 0.5; mesh.material.depthWrite = false; }
let pts = null;
if (showJoints && skinned) {
  helper = new THREE.SkeletonHelper(root); helper.material.depthTest = false; scene.add(helper);
  pts = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(skinned.skeleton.bones.length * 3), 3)), new THREE.PointsMaterial({ color: 0xff2222, size: 7, sizeAttenuation: false, depthTest: false }));
  pts.frustumCulled = false; pts.renderOrder = 100; scene.add(pts);
}

function applyPose(def) {
  for (const k in bones) { bones[k].quaternion.copy(rest[k].q); bones[k].position.copy(rest[k].p); }
  const e = new THREE.Euler(), q = new THREE.Quaternion();
  for (const k in def) {
    const b = bones[k]; if (!b) { console.warn('no bone', k); continue; }
    const v = def[k];
    if (Array.isArray(v)) { e.set(v[0] * D, v[1] * D, v[2] * D, 'ZYX'); q.setFromEuler(e); b.quaternion.premultiply(q); } else if (v.p) b.position.add(new THREE.Vector3(...v.p));
  }
  root.updateMatrixWorld(true);
  if (pts) { const a = pts.geometry.attributes.position; skinned.skeleton.bones.forEach((b, i) => { const v = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld); a.setXYZ(i, v.x, v.y, v.z); }); a.needsUpdate = true; }
}

for (let r = 0; r < rows; r++) {
  const name = poses[boneRows ? 0 : r];
  if (boneRows && paint) paint(boneRows[r]);
  if (skinned) applyPose(POSES[name] || {});
  for (let c = 0; c < cols; c++) {
    const ang = (VIEWS[views[c]] ?? +views[c]) * D;
    cam.position.set(Math.sin(ang) * camD + camX, camY + 0.25, Math.cos(ang) * camD + camZ);
    cam.lookAt(camX, camY, camZ);
    for (const l of rulers) l.rotation.y = (ang / D) % 180 === 0 ? 0 : Math.PI / 2;
    const x = c * cell, y = (rows - 1 - r) * cell;
    renderer.setViewport(x, y, cell, cell); renderer.setScissor(x, y, cell, cell);
    renderer.render(scene, cam);
  }
}
window.__done = true;
