// Class gear + class effects for the Mixamo robot (v3: bold silhouettes, merged into a few SkinnedMeshes).
// STATIC pieces (plates, rings, belts, scope...) are modelled in bone-mount space (robot world units, origin on the bone, axes = bind pose), then baked into the robot's bind-pose mesh space with a rigid skin weight
// to that bone and merged into at most 4 SkinnedMeshes per robot (standard / glow x extra / core). So Smash's 20 plates cost 2 draw calls, not 20.
// DYNAMIC effects (ribbons, arcs, sparks, blade glow, holo visor, laser sight) are small dedicated meshes. Bind-pose measurements (world units, robot 8.6 tall):
//   Spine2 (torso): x -0.98..0.92, y -0.41..0.81, z -1..1.04     Hips: x +-1.2, y -0.89..0.51, z -1..1.03     Head: y -0.18..3.0 (box), x +-1.95 (headphones +-2.36), z +-1.47; screen y -0.1..2.05 at z 1.47
//   arms (left = +x, right = -x): upper arm x 0..1.15 r 0.5, forearm x 0.2..0.91 r 0.55, hand x -0.13..0.51      legs: thigh y -1.25..-0.15, shin y -1.22..-0.06, z -0.88..0.77
// gear = { jet, meshes, floorPoints, update(t, input, dt), event(name), setDetail(on), dispose() }.  input (all optional): speed01, ability, fx, ready (0..1 ability readiness), jetting, phasing
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const rbox = (w, h, d, r = 0.08) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
const DARK = 0x232837, STEEL = 0x8a93a8, ARM1 = 0x2f3648, ARM2 = 0x59627a;
const rnd = (a, b) => a + Math.random() * (b - a);
const _qh = new THREE.Quaternion(), _qr = new THREE.Quaternion(), _qd = new THREE.Quaternion(), _qp = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.85, -0.5, 0, 'YXZ')), _qi = new THREE.Quaternion();

// A bag of vertex-coloured geometries in mount space
class Bag {
  constructor() { this.list = []; }
  add(geo, { pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1], color = 0xffffff, k = 1 } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); geo.dispose();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scl)); g.applyMatrix4(m);
    const c = new THREE.Color(color).multiplyScalar(k), n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); for (const a of ['uv', 'uv1']) if (g.attributes[a]) g.deleteAttribute(a);
    this.list.push(g); return this;
  }
}
const addM = (color, opacity = 0.6) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
const flameM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
const fx = (o) => { o.userData.flame = true; o.userData.fx = true; o.userData.small = true; o.frustumCulled = false; return o; }; // flagged: skipped by the ghost-fade, the gear-detail toggle, and the shadow / reflection passes

// ---------------------------------------------------------------- ribbons (scarf, headband tails, ghost wisps)
class Ribbon {
  constructor({ n = 6, len = 3, w0 = 0.5, w1 = 0.15, mat, c0 = 0xffffff, c1 = 0xffffff }) {
    this.n = n; this.len = len; this.w0 = w0; this.w1 = w1;
    const vc = (n + 1) * 2, uv = new Float32Array(vc * 2), col = new Float32Array(vc * 3), idx = [], a = new THREE.Color(c0), b = new THREE.Color(c1), c = new THREE.Color();
    for (let i = 0; i <= n; i++) { const u = i / n; c.copy(a).lerp(b, u); for (let k = 0; k < 2; k++) { uv.set([k, u], (i * 2 + k) * 2); col.set([c.r, c.g, c.b], (i * 2 + k) * 3); } }
    for (let i = 0; i < n; i++) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    this.pos = new Float32Array(vc * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx);
    this.geo = g; this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.lit = !!mat.isMeshStandardMaterial;
    this.dir = new THREE.Vector3(0, -1, 0); this.side = new THREE.Vector3(1, 0, 0); this.up = new THREE.Vector3();
  }
  update(t, amp, k = 6, phase = 2.2, bend = 0) {
    const { n, len, pos, dir, side, up } = this; up.crossVectors(dir, side).normalize();
    for (let i = 0; i <= n; i++) {
      const u = i / n, w = (this.w0 + (this.w1 - this.w0) * u) * 0.5, a = Math.sin(t * k - u * phase * 3) * amp * u, b = Math.cos(t * k * 0.8 - u * phase * 2.4) * amp * 0.45 * u;
      const px = dir.x * len * u + side.x * a + up.x * (b + bend * u * u), py = dir.y * len * u + side.y * a + up.y * (b + bend * u * u), pz = dir.z * len * u + side.z * a + up.z * (b + bend * u * u);
      pos.set([px - side.x * w, py - side.y * w, pz - side.z * w, px + side.x * w, py + side.y * w, pz + side.z * w], i * 6);
    }
    this.geo.attributes.position.needsUpdate = true; if (this.lit) this.geo.computeVertexNormals();
  }
}
const wispMat = (color, alpha = 0.5) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uC: { value: new THREE.Color(color) }, uA: { value: alpha }, uT: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec2 vUv; uniform vec3 uC; uniform float uA, uT; void main() { float e = 1.0 - abs(vUv.x * 2.0 - 1.0); float a = pow(max(0.0, 1.0 - vUv.y), 1.1) * smoothstep(0.0, 0.45, e) * uA * (0.62 + 0.38 * sin(vUv.y * 9.0 - uT * 3.0 + vUv.x * 2.0)); gl_FragColor = vec4(mix(uC, vec3(1.0), 0.25 * (1.0 - vUv.y)), a); }',
});

// ---------------------------------------------------------------- shared textures
let VISOR_TEX = null, RET_TEX = null, GLOW_TEX = null;
const canvasTex = (w, h, fn, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d')); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const visorTexture = () => VISOR_TEX ||= canvasTex(256, 160, (g) => {
  g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 6; g.lineCap = 'round';
  for (const [x, y, sx, sy] of [[10, 10, 1, 1], [246, 10, -1, 1], [10, 150, 1, -1], [246, 150, -1, -1]]) { g.beginPath(); g.moveTo(x, y + sy * 38); g.lineTo(x, y); g.lineTo(x + sx * 38, y); g.stroke(); }
  g.lineWidth = 2.5; for (let i = 0; i < 17; i++) { const x = 28 + i * 12.5, h = i % 4 === 0 ? 14 : 7; g.beginPath(); g.moveTo(x, 10); g.lineTo(x, 10 + h); g.moveTo(x, 150); g.lineTo(x, 150 - h); g.stroke(); }
  g.globalAlpha = 0.4; for (let y = 24; y < 140; y += 6) g.fillRect(24, y, 208, 1.6);
});
const reticleTexture = () => RET_TEX ||= canvasTex(128, 128, (g) => { g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 46, 0, 6.3); g.stroke(); g.lineWidth = 3; g.beginPath(); g.arc(64, 64, 24, 0, 6.3); g.stroke(); g.beginPath(); for (const a of [0, 1.57, 3.14, 4.71]) { g.moveTo(64 + Math.cos(a) * 30, 64 + Math.sin(a) * 30); g.lineTo(64 + Math.cos(a) * 62, 64 + Math.sin(a) * 62); } g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 4, 0, 6.3); g.fill(); });
const glowTexture = () => GLOW_TEX ||= canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });

export function buildHat() { return null; } // hats were dropped from skins; kept so older imports do not break

// ---------------------------------------------------------------- class gear (+ jetpack for classes 2 / 4 / 5)
export function buildGear(R, cls, teamHex, accentHex) {
  const team = new THREE.Color(teamHex), acc = new THREE.Color(accentHex || 0xffffff);
  const meshes = [], dyn = [], floorPoints = [], events = {}, fxMeshes = [], S = R.scale, bag = { std: [], glow: [], cstd: [], cglow: [] }; let jet = null, lodOn = true;
  const addFx = (o, parent) => { fx(o); parent.add(o); meshes.push(o); fxMeshes.push(o); return o; };
  // bake a Bag into the skinned gear lists: mount space -> bind-pose mesh space (native units) with a rigid weight on the mount's bone
  const put = (b, kind, mount, core = false) => {
    if (!b.list.length) return; const bone = mount.name.slice(6), info = R.gearBone(bone), target = bag[(core ? 'c' : '') + kind];
    for (const g of b.list) {
      const p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { p.setXYZ(i, info.p.x + p.getX(i) / S, info.p.y + p.getY(i) / S, info.p.z + p.getZ(i) / S); si[i * 4] = info.i; sw[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); target.push(g);
    }
    b.list = [];
  };
  const std = (b, mount, core) => put(b, 'std', mount, core), glow = (b, mount, core) => put(b, 'glow', mount, core);
  const arm = (s) => R.mount(s > 0 ? 'LeftForeArm' : 'RightForeArm'), hand = (s) => R.mount(s > 0 ? 'LeftHand' : 'RightHand'), upArm = (s) => R.mount(s > 0 ? 'LeftArm' : 'RightArm'), leg = (s) => R.mount(s > 0 ? 'LeftLeg' : 'RightLeg'), thigh = (s) => R.mount(s > 0 ? 'LeftUpLeg' : 'RightUpLeg');
  let glowMats = [];

  if (cls === 1) { // ---- SMASH: heavy bruiser armour. Orange plating with dark steel: chest ribs + pec plates + collar, triple back plates, big shoulder domes, huge gauntlets, thigh / knee / shin guards
    const OR = new THREE.Color(0xd8642a), OR2 = new THREE.Color(0xf08a48);
    { const m = R.mount('Spine2'), a = new Bag(), g = new Bag();
      for (let i = 0; i < 3; i++) { const y = 0.62 - i * 0.44, w = 2.3 - i * 0.14; a.add(rbox(w, 0.4, 0.48, 0.14), { pos: [0, y, 1.02 + (i === 1 ? 0.08 : 0)], rot: [0.12 + i * 0.06, 0, 0], color: i === 1 ? ARM1 : OR }); g.add(rbox(w - 0.3, 0.06, 0.05, 0.01), { pos: [0, y - 0.21, 1.3 + i * 0.02], rot: [0.12 + i * 0.06, 0, 0], color: acc, k: 2.6 }); }
      for (const s of [-1, 1]) a.add(rbox(0.85, 1.5, 0.45, 0.14), { pos: [s * 1.0, 0.18, 0.88], rot: [0, -s * 0.5, s * 0.1], color: OR2 });
      a.add(rbox(0.55, 1.35, 0.34, 0.08), { pos: [0, 0.18, 1.3], color: DARK });
      for (let i = 0; i < 3; i++) a.add(rbox(2.2 - i * 0.16, 0.62, 0.52, 0.16), { pos: [0, 0.5 - i * 0.55, -1.22 - i * 0.04], rot: [-0.08, 0, 0], color: i === 1 ? ARM1 : OR });
      g.add(rbox(1.0, 0.08, 0.06, 0.01), { pos: [0, -0.55, -1.52], color: acc, k: 2.8 }); g.add(rbox(0.08, 1.2, 0.06, 0.01), { pos: [0, 0.35, -1.52], color: acc, k: 2.4 });
      std(a, m); glow(g, m); }
    { const m = R.mount('Neck'), a = new Bag(); a.add(new THREE.TorusGeometry(0.78, 0.26, 10, 28), { pos: [0, 0.05, 0], rot: [Math.PI / 2, 0, 0], scl: [1.1, 1, 0.95], color: ARM1 }); std(a, m); }
    for (const s of [-1, 1]) {
      { const m = upArm(s), a = new Bag(), g = new Bag();
        a.add(new THREE.SphereGeometry(1.0, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), { pos: [s * 0.28, 0.08, 0], scl: [1.05, 0.9, 1.05], color: OR });
        a.add(rbox(1.2, 0.2, 1.5, 0.08), { pos: [s * 0.55, 0.62, 0], rot: [0, 0, -s * 0.3], color: OR2 }); a.add(rbox(1.0, 0.2, 1.4, 0.08), { pos: [s * 0.88, 0.36, 0], rot: [0, 0, -s * 0.55], color: ARM1 });
        g.add(new THREE.TorusGeometry(0.8, 0.05, 6, 28), { pos: [s * 0.3, 0.08, 0], rot: [Math.PI / 2, 0, 0], color: acc, k: 2.6 });
        std(a, m); glow(g, m); }
      { const m = arm(s), a = new Bag(), g = new Bag();
        a.add(new THREE.CylinderGeometry(0.86, 0.8, 0.95, 18), { pos: [s * 0.56, 0, 0], rot: [0, 0, Math.PI / 2], color: ARM1 });
        for (const x of [0.16, 0.96]) a.add(new THREE.CylinderGeometry(0.92, 0.92, 0.16, 18), { pos: [s * x, 0, 0], rot: [0, 0, Math.PI / 2], color: OR });
        a.add(rbox(0.7, 0.3, 0.9, 0.1), { pos: [s * 0.56, 0.78, 0], color: OR2 });
        g.add(new THREE.TorusGeometry(0.88, 0.05, 6, 28), { pos: [s * 0.56, 0, 0], rot: [0, Math.PI / 2, 0], color: acc, k: 2.8 });
        std(a, m); glow(g, m); }
      { const m = hand(s), a = new Bag(); a.add(rbox(0.95, 0.8, 0.85, 0.2), { pos: [s * 0.2, 0.05, 0], color: ARM1 }); std(a, m); }
      { const m = thigh(s), a = new Bag(); a.add(rbox(1.05, 0.95, 0.4, 0.14), { pos: [0, -0.62, 0.78], rot: [-0.06, 0, 0], color: OR }); std(a, m); }
      { const m = leg(s), a = new Bag(), g = new Bag();
        a.add(new THREE.SphereGeometry(0.72, 14, 10), { pos: [0, -0.05, 0.55], scl: [1.05, 1, 0.85], color: OR2 }); a.add(rbox(1.15, 1.25, 0.42, 0.14), { pos: [0, -0.78, 0.76], rot: [-0.08, 0, 0], color: ARM1 });
        g.add(rbox(0.8, 0.06, 0.05, 0.01), { pos: [0, -1.12, 1.0], rot: [-0.08, 0, 0], color: acc, k: 2.6 });
        std(a, m); glow(g, m); }
    }
    events.bash = () => {};
  } else if (cls === 2) { // ---- GHOST: big smoky wisps + a glowing violet collar and joint rings (the body dissolve is in the paint shader, uPhase)
    { const m = R.mount('Neck'), g = new Bag(); g.add(new THREE.TorusGeometry(0.85, 0.09, 8, 32), { pos: [0, 0.1, 0], rot: [Math.PI / 2, 0, 0], scl: [1.1, 1, 0.95], color: acc, k: 2.8 }); glow(g, m); }
    for (const s of [-1, 1]) {
      { const m = upArm(s), g = new Bag(); for (const x of [0.4, 0.85]) g.add(new THREE.TorusGeometry(0.58, 0.05, 6, 22), { pos: [s * x, 0, 0], rot: [0, Math.PI / 2, 0], color: acc, k: 2.6 }); glow(g, m); }
      { const m = leg(s), g = new Bag(); g.add(new THREE.TorusGeometry(0.78, 0.05, 6, 24), { pos: [0, -0.9, 0], rot: [Math.PI / 2, 0, 0], color: acc, k: 2.6 }); glow(g, m); }
    }
    const m = R.mount('Spine2'), wisps = [], cfgs = [[-0.55, -0.1, -2.3, 5.4, 2.4], [0.55, -0.1, -2.3, 5.4, 2.4], [-0.25, -0.9, -2.3, 4.6, 2.0], [0.25, -0.9, -2.3, 4.6, 2.0], [-1.3, 0.7, -0.8, 3.8, 1.5], [1.3, 0.7, -0.8, 3.8, 1.5]];
    const aura = addFx(new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: acc.clone().multiplyScalar(1.3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.55 })), m); aura.position.set(0, -1.2, -1.4); aura.scale.set(10, 13, 1); aura.renderOrder = -1;
    cfgs.forEach(([x, y, z, len, w], i) => { const mat = wispMat(acc.clone().lerp(new THREE.Color(0x7a4dff), i < 4 ? 0.2 : 0.4), 0.95), r = new Ribbon({ n: 8, len, w0: w, w1: 0.05, mat }); r.mesh.position.set(x, y, z); r.dir.set(x * 0.25, -0.7, -0.65).normalize(); r.side.set(1, 0, 0); m.add(r.mesh); fx(r.mesh); r.mesh.renderOrder = 4; wisps.push(r); meshes.push(r.mesh); fxMeshes.push(r.mesh); });
    dyn.push((t, inp) => { const ph = inp.phasing ? 1 : 0.5, sp = Math.min(1.5, inp.speed01 || 0); aura.material.opacity = 0.42 + 0.12 * Math.sin(t * 2.2) + (inp.phasing ? 0.3 : 0); wisps.forEach((r, i) => { r.mesh.material.uniforms.uT.value = t + i; r.mesh.material.uniforms.uA.value = Math.min(1, 1.0 * (0.8 + ph * 0.3) * (i < 4 ? 1 : 0.9)); r.update(t + i * 0.7, 0.6 + sp * 0.6 + ph * 0.35, 4.5 + i * 0.3, 2.0, -sp * 1.0); }); });
  } else if (cls === 3) { // ---- SHOCK: big glowing coils on both arms + shoulder tesla prongs + back battery cells; always-crackling arcs, orbiting sparks; charge follows readiness, bigger discharge on the pulse
    const arcs = [], orbits = []; let flash = 0;
    for (const s of [-1, 1]) {
      { const m = arm(s), a = new Bag(), g = new Bag();
        a.add(new THREE.CylinderGeometry(0.8, 0.76, 0.95, 18), { pos: [s * 0.56, 0, 0], rot: [0, 0, Math.PI / 2], color: DARK });
        for (const x of [0.24, 0.56, 0.88]) g.add(new THREE.TorusGeometry(0.82, 0.13, 8, 26), { pos: [s * x, 0, 0], rot: [0, Math.PI / 2, 0], color: acc, k: 2.8 });
        std(a, m); glow(g, m);
        const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 2 * 5 * 3), 3).setUsage(THREE.DynamicDrawUsage));
        const lm = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: acc, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); addFx(lm, m); arcs.push({ lm, s, next: 0 });
        const og = new THREE.BufferGeometry(); og.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12 * 3), 3).setUsage(THREE.DynamicDrawUsage));
        const op = new THREE.Points(og, new THREE.PointsMaterial({ color: acc, size: 0.26, map: glowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, sizeAttenuation: true })); addFx(op, m); orbits.push({ op, s }); }
      { const m = upArm(s), a = new Bag(), g = new Bag(); for (const x of [0.4, 0.8]) g.add(new THREE.TorusGeometry(0.62, 0.09, 8, 24), { pos: [s * x, 0, 0], rot: [0, Math.PI / 2, 0], color: acc, k: 2.6 });
        a.add(new THREE.ConeGeometry(0.2, 1.3, 6), { pos: [s * 0.35, 0.95, 0], rot: [0, 0, -s * 0.25], color: DARK }); g.add(new THREE.SphereGeometry(0.17, 8, 6), { pos: [s * 0.52, 1.62, 0], color: acc, k: 3.2 }); std(a, m); glow(g, m); }
    }
    { const m = R.mount('Spine2'), a = new Bag(), g = new Bag(); a.add(rbox(1.9, 1.1, 0.5, 0.15), { pos: [0, 0.2, -1.25], color: DARK }); for (const s of [-1, 1]) g.add(new THREE.CylinderGeometry(0.22, 0.22, 0.85, 12), { pos: [s * 0.55, 0.2, -1.55], color: acc, k: 2.4 }); std(a, m); glow(g, m); }
    events.pulse = () => { flash = 1; };
    dyn.push((t, inp, dt) => {
      const ready = inp.ready ?? 1; flash = Math.max(0, flash - dt * 2.2); const inten = 0.35 + ready * 0.65 + flash;
      for (const a of arcs) {
        a.lm.material.color.copy(acc).multiplyScalar(1.6 + inten * 2.8); a.next -= dt;
        if (a.next <= 0) { a.next = 0.03 + rnd(0, 0.04) / (0.4 + inten); const p = a.lm.geometry.attributes.position, n = 1 + (ready > 0.6 ? 1 : 0), seg = 5;
          for (let k = 0; k < 2; k++) { const x = a.s * rnd(0.22, 0.9), ang = rnd(0, 6.28), y = Math.cos(ang) * 0.82, z = Math.sin(ang) * 0.82, x1 = a.s * (rnd(0.22, 0.9) + (k && flash > 0 ? rnd(0, 1.2) : 0)), ang1 = ang + rnd(-1.8, 1.8), reach = k && (flash > 0 || ready > 0.9) ? rnd(1.0, 2.4) : 0.82, y1 = Math.cos(ang1) * reach, z1 = Math.sin(ang1) * reach;
            for (let i = 0; i < seg; i++) { const u0 = i / seg, u1 = (i + 1) / seg, j0 = k < n ? (i ? 0.18 : 0) : 0, j1 = k < n ? (i < seg - 1 ? 0.18 : 0) : 0, base = (k * seg + i) * 6;
              const ax = x + (x1 - x) * u0 + rnd(-j0, j0), ay = y + (y1 - y) * u0 + rnd(-j0, j0), az = z + (z1 - z) * u0 + rnd(-j0, j0), bx = x + (x1 - x) * u1 + rnd(-j1, j1), by = y + (y1 - y) * u1 + rnd(-j1, j1), bz = z + (z1 - z) * u1 + rnd(-j1, j1);
              if (k < n) p.array.set([ax, ay, az, bx, by, bz], base); else p.array.fill(0, base, base + 6); } }
          p.needsUpdate = true; }
      }
      for (const o of orbits) { const p = o.op.geometry.attributes.position; for (let i = 0; i < 12; i++) { const a = t * (3 + ready * 5 + flash * 6) * (i % 2 ? 1 : -1) + i * 0.52, x = o.s * (0.2 + (i % 4) * 0.24), r = 0.95 + 0.14 * Math.sin(t * 7 + i); p.array.set([x, Math.cos(a) * r, Math.sin(a) * r], i * 3); } p.needsUpdate = true; o.op.material.color.copy(acc).multiplyScalar(1.5 + inten * 2.4); o.op.material.size = 0.2 + 0.14 * inten; }
    });
  } else if (cls === 4) { // ---- SNIPE: bright holo targeting visor in front of the screen (any face) + long scope on the headphone ring + red laser sight + back antenna
    const m = R.head, a = new Bag(), g = new Bag();
    const vm = new THREE.MeshBasicMaterial({ map: visorTexture(), color: 0xe8fbff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const vis = addFx(new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.3), vm), m); vis.position.set(0, 1.0, 2.0); vis.rotation.x = -0.06;
    const rm = new THREE.MeshBasicMaterial({ map: reticleTexture(), color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const ret = addFx(new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), rm), m); ret.position.set(0.7, 1.15, 2.04);
    a.add(new THREE.CylinderGeometry(0.1, 0.1, 1.6, 8), { pos: [-2.5, 1.0, 0.95], rot: [Math.PI / 2, 0, 0], color: STEEL }); a.add(new THREE.CylinderGeometry(0.3, 0.34, 2.4, 14), { pos: [-2.5, 1.0, 2.2], rot: [Math.PI / 2, 0, 0], color: 0x161a28 }); a.add(new THREE.CylinderGeometry(0.42, 0.34, 0.55, 14), { pos: [-2.5, 1.0, 3.5], rot: [Math.PI / 2, 0, 0], color: 0x2a3042 });
    a.add(rbox(0.55, 0.2, 0.8, 0.05), { pos: [-2.5, 0.72, 0.6], color: DARK }); a.add(rbox(0.28, 0.28, 0.9, 0.05), { pos: [-2.5, 1.3, 2.0], color: DARK });
    g.add(new THREE.TorusGeometry(0.4, 0.06, 6, 22), { pos: [-2.5, 1.0, 3.78], color: 0xff4040, k: 2.6 }); g.add(new THREE.CircleGeometry(0.3, 18), { pos: [-2.5, 1.0, 3.77], color: 0xff6060, k: 2.0 });
    std(a, m); glow(g, m);
    const laser = addFx(new THREE.Mesh(new THREE.PlaneGeometry(0.1, 16), addM(0xff3030, 0.5)), m); laser.rotation.x = Math.PI / 2; laser.position.set(-2.5, 1.0, 3.8 + 8); // thin red beam along +z
    const gl = addFx(new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xff5050, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })), m); gl.position.set(-2.5, 1.0, 3.9);
    { const b = R.mount('Spine2'), w = new Bag(), wg = new Bag(); w.add(new THREE.CylinderGeometry(0.05, 0.1, 4.4, 6), { pos: [0.7, 2.4, -1.5], rot: [0.12, 0, 0.1], color: STEEL }); wg.add(new THREE.SphereGeometry(0.2, 8, 6), { pos: [1.0, 4.6, -1.6], color: 0xff4040, k: 3 }); std(w, b); glow(wg, b); }
    let aimK = 0; events.aim = () => { aimK = 1; };
    dyn.push((t, inp, dt) => { aimK = Math.max(0, aimK - dt * 1.4); const ab = (inp.fx || inp.ability) === 'snipe' ? 1 : 0, k = Math.max(aimK, ab); vm.opacity = 0.5 + 0.2 * Math.sin(t * 3) + k * 0.3; rm.opacity = 0.75 + k * 0.25; ret.rotation.z = t * (0.6 + k * 2.5); ret.scale.setScalar(1 + k * 0.4 + 0.05 * Math.sin(t * 6)); ret.position.x = 0.7 + Math.sin(t * 0.8) * 0.5 * (1 - k); laser.material.opacity = 0.32 + 0.12 * Math.sin(t * 9) + k * 0.5; gl.material.opacity = 0.5 + 0.5 * Math.pow(Math.max(0, Math.sin(t * 1.7)), 6) + k * 0.5; gl.scale.setScalar(1 + k * 0.7); });
  } else if (cls === 5) { // ---- THIEF: sleek stealth. Wide headband with long tails, big fluttering scarf, bandolier + utility belt with pouches, wrist hacker with a holo key
    const hd = R.head, hp = R.mount('Hips'), nk = R.mount('Neck'), sp = R.mount('Spine2'), ra = arm(-1);
    { const a = new Bag(), g = new Bag();
      a.add(new THREE.TorusGeometry(1.0, 0.15, 8, 40), { pos: [0, 2.3, -0.02], rot: [Math.PI / 2, 0, 0], scl: [1.98, 1.49, 1], color: 0x10131f }); g.add(new THREE.TorusGeometry(1.0, 0.04, 6, 40), { pos: [0, 2.3, -0.02], rot: [Math.PI / 2, 0, 0], scl: [2.04, 1.55, 3.2], color: acc, k: 2.6 });
      g.add(rbox(0.62, 0.26, 0.14, 0.05), { pos: [0, 2.3, 1.55], color: acc, k: 2.6 }); std(a, hd); glow(g, hd); }
    const tails = [-1, 1].map((s) => { const r = new Ribbon({ n: 7, len: 3.8, w0: 0.7, w1: 0.16, mat: new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.1 }), c0: acc.clone().multiplyScalar(0.8).getHex(), c1: 0x151a28 }); r.mesh.position.set(s * 0.5, 2.3, -1.45); r.dir.set(s * 0.15, -0.3, -0.92).normalize(); r.side.set(1, 0, 0); hd.add(r.mesh); meshes.push(r.mesh); return r; });
    const scarf = new Ribbon({ n: 10, len: 5.6, w0: 1.9, w1: 0.7, mat: new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.1, emissive: acc.clone().multiplyScalar(0.12) }), c0: acc.clone().multiplyScalar(0.85).getHex(), c1: 0x151a28 }); scarf.mesh.position.set(0, 0.1, -0.95); scarf.dir.set(0, -0.32, -0.95).normalize(); scarf.side.set(1, 0, 0); nk.add(scarf.mesh); meshes.push(scarf.mesh);
    { const a = new Bag(); a.add(new THREE.TorusGeometry(1.0, 0.34, 10, 32), { pos: [0, 0.12, 0.05], rot: [Math.PI / 2, 0, 0], scl: [1.22, 1.05, 1.05], color: acc, k: 0.85 }); a.add(rbox(0.7, 0.9, 0.5, 0.18), { pos: [0.55, -0.25, 1.0], rot: [0, 0, -0.35], color: acc, k: 0.7 }); std(a, nk); }
    { const a = new Bag(), g = new Bag(); a.add(new THREE.TorusGeometry(1.0, 0.2, 8, 36), { pos: [0, 0.2, 0], rot: [Math.PI / 2, 0, 0], scl: [1.16, 1.0, 1.06], color: 0x222740 }); g.add(rbox(0.6, 0.46, 0.24, 0.06), { pos: [0, 0.2, 1.12], color: acc, k: 2.2 });
      for (const [x, z, ry] of [[1.2, 0.3, 0], [-1.2, 0.3, 0], [0.7, -1.1, 0.5], [-0.7, -1.1, -0.5], [0.0, -1.2, 0]]) { a.add(rbox(0.66, 0.68, 0.52, 0.1), { pos: [x, 0.02, z], rot: [0, ry, 0], color: 0x2e3552 }); a.add(rbox(0.68, 0.14, 0.54, 0.04), { pos: [x, 0.38, z], rot: [0, ry, 0], color: 0x12151f }); g.add(rbox(0.16, 0.1, 0.06, 0.02), { pos: [x + Math.sin(ry) * 0.3, 0.38, z + 0.28], color: acc, k: 2.4 }); }
      std(a, hp); glow(g, hp); }
    { const a = new Bag(), g = new Bag(); a.add(rbox(0.34, 2.9, 0.22, 0.08), { pos: [0, 0.1, 1.08], rot: [0, 0, 0.72], color: acc, k: 0.45 }); for (let i = 0; i < 4; i++) g.add(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 8), { pos: [-0.9 + i * 0.6, 0.62 - i * 0.43 + 0.05, 1.2], rot: [Math.PI / 2, 0, 0], color: acc, k: 2.6 }); std(a, sp); glow(g, sp); }
    { const a = new Bag(), g = new Bag(); a.add(rbox(0.85, 0.28, 0.75, 0.06), { pos: [-0.55, 0.66, 0], color: 0x151a28 }); for (let i = 0; i < 3; i++) g.add(rbox(0.12, 0.06, 0.12, 0.01), { pos: [-0.3 - i * 0.24, 0.82, 0], color: acc, k: 2.8 }); std(a, ra); glow(g, ra);
      const key = addFx(new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), new THREE.MeshBasicMaterial({ color: acc.clone().multiplyScalar(2.6), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })), ra); key.position.set(-0.55, 1.4, 0); key.scale.set(1, 1.5, 1);
      dyn.push((t, inp) => { const hack = (inp.fx || inp.ability) === 'thief' ? 1 : 0; key.rotation.y = t * (1.5 + hack * 6); key.position.y = 1.3 + Math.sin(t * 2.2) * 0.08 + hack * 0.3; key.material.opacity = 0.55 + 0.25 * Math.sin(t * 7) + hack * 0.35; key.scale.setScalar(1 + hack * 0.6); }); }
    dyn.push((t, inp) => { const spd = Math.min(1.6, inp.speed01 || 0); scarf.update(t, 0.45 + spd * 0.9, 5 + spd * 5, 2.0, -(0.2 + spd * 1.5)); tails.forEach((r, i) => r.update(t + i, 0.3 + spd * 0.55, 6 + spd * 4, 2.0, -(0.1 + spd * 1.0))); });
  } else if (cls === 6) { // ---- BLADE: heavy red bracer + shoulder fin, a big energy blade in the right fist: white-hot core, wide glowing edge + bloom, hum, flare + long afterimage trail on a slash
    const m = hand(-1), a = new Bag(), g = new Bag();
    a.add(new THREE.CylinderGeometry(0.15, 0.17, 1.3, 12), { pos: [-0.22, -0.08, 0.05], rot: [Math.PI / 2, 0, 0], color: 0x2a2f40 }); a.add(new THREE.CylinderGeometry(0.26, 0.26, 0.2, 12), { pos: [-0.22, -0.08, 0.76], rot: [Math.PI / 2, 0, 0], color: STEEL });
    g.add(new THREE.TorusGeometry(0.25, 0.05, 6, 18), { pos: [-0.22, -0.08, 0.88], color: acc, k: 3 });
    std(a, m); glow(g, m);
    { const mm = arm(-1), a2 = new Bag(), g2 = new Bag(); a2.add(new THREE.CylinderGeometry(0.86, 0.8, 1.0, 18), { pos: [-0.56, 0, 0], rot: [0, 0, Math.PI / 2], color: 0x3a1a24 }); for (const x of [0.2, 0.92]) a2.add(new THREE.CylinderGeometry(0.92, 0.92, 0.14, 18), { pos: [-x, 0, 0], rot: [0, 0, Math.PI / 2], color: 0xd23a58 }); a2.add(rbox(0.9, 0.25, 0.6, 0.08), { pos: [-0.56, 0.84, 0], rot: [0, 0, 0.3], color: 0xd23a58 }); g2.add(new THREE.TorusGeometry(0.88, 0.05, 6, 26), { pos: [-0.56, 0, 0], rot: [0, Math.PI / 2, 0], color: acc, k: 2.8 }); std(a2, mm); glow(g2, mm); }
    { const ms = upArm(-1), a3 = new Bag(), g3 = new Bag(); a3.add(new THREE.SphereGeometry(0.85, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), { pos: [-0.28, 0.08, 0], scl: [1.0, 0.85, 1.0], color: 0x3a1a24 }); a3.add(rbox(0.12, 1.5, 1.1, 0.05), { pos: [-0.5, 1.0, 0], rot: [0, 0, 0.35], color: 0xd23a58 }); g3.add(rbox(0.06, 1.3, 0.2, 0.02), { pos: [-0.56, 1.05, 0.2], rot: [0, 0, 0.35], color: acc, k: 3 }); std(a3, ms); glow(g3, ms); }
    const L = 5.4, bl = new THREE.Group(); bl.position.set(-0.22, -0.08, 0.92); m.add(bl);
    // the blade is a broad flat sheet facing the camera sides: wide in x so it reads from the front, thin in y
    const core = fx(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }))); core.position.z = 0.5;
    const edge = fx(new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.3, 1), addM(acc.clone().multiplyScalar(2.8), 0.8))); edge.position.z = 0.5;
    const halo = fx(new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1), addM(acc, 0.26))); halo.position.z = 0.5;
    const tip = fx(new THREE.Mesh(new THREE.ConeGeometry(0.37, 1.1, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }))); tip.rotation.x = Math.PI / 2; tip.scale.set(1, 0.35, 1);
    const hilt = fx(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 1.3, 10).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2a2f40, toneMapped: false }))); hilt.position.z = -0.3;
    const guard = fx(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 0.26), new THREE.MeshBasicMaterial({ color: acc.clone().multiplyScalar(3), toneMapped: false }))); guard.position.z = 0.42;
    const pom = fx(new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), new THREE.MeshBasicMaterial({ color: 0xdfe6f2, toneMapped: false }))); pom.position.z = -0.95;
    bl.add(core, edge, halo, tip, hilt, guard, pom); fxMeshes.push(core, edge, halo, tip, hilt, guard, pom); meshes.push(core, edge, halo, tip, hilt, guard, pom);
    const bloom = addFx(new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshBasicMaterial({ map: glowTexture(), color: acc.clone().multiplyScalar(1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })), m); bloom.position.set(-0.22, -0.08, 0.95);
    const tipPt = new THREE.Object3D(); bl.add(tipPt); floorPoints.push(tipPt);
    const N = 16, th = []; for (let i = 0; i < N; i++) th.push([0, 0, 0, 0, 0, 0]);
    const tg = new THREE.BufferGeometry(), tpos = new Float32Array(N * 6), tcol = new Float32Array(N * 6), idx = []; for (let i = 0; i < N - 1; i++) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    tg.setAttribute('position', new THREE.BufferAttribute(tpos, 3).setUsage(THREE.DynamicDrawUsage)); tg.setAttribute('color', new THREE.BufferAttribute(tcol, 3)); tg.setIndex(idx);
    const trail = fx(new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }))); trail.renderOrder = 5; trail.visible = false; fxMeshes.push(trail);
    let slashK = 0, trailK = 0, scene = null, lenK = 1; const _b = new THREE.Vector3(), _t = new THREE.Vector3(), tc = new THREE.Color();
    events.slash = () => { slashK = 1; };
    dyn.push((t, inp, dt) => {
      m.updateWorldMatrix(true, false); m.getWorldQuaternion(_qh); R.root.getWorldQuaternion(_qr); _qd.copy(_qr).multiply(_qp); // the blade always points forward-up from the fist (the hand's axes flip with every clip), 12% follows the hand
      bl.quaternion.copy(_qh).invert().multiply(_qd).slerp(_qi, 0.12);
      slashK = Math.max(0, slashK - dt * 2.4); const sl = Math.max(slashK, (inp.fx || inp.ability) === 'blade' ? 0.6 : 0), run = Math.min(1, (inp.speed01 || 0) * 1.2), rd = inp.ready ?? 1;
      lenK += ((1.0 - run * 0.1 + sl * 0.18) - lenK) * Math.min(1, dt * 8); const len = L * lenK, hum = 0.85 + 0.15 * Math.sin(t * 9) + sl * 0.8 + rd * 0.2;
      for (const o of [core, edge, halo]) { o.scale.z = len; o.position.z = len / 2; } tip.position.z = len + 0.35; tipPt.position.z = len + 0.5;
      edge.scale.x = 1 + sl * 1.5; edge.scale.y = 1 + sl * 0.9; halo.scale.x = 1 + sl * 2.2; halo.scale.y = 1 + sl * 1.2; edge.material.opacity = Math.min(0.95, 0.5 * hum + sl * 0.4); halo.material.opacity = 0.18 * hum + sl * 0.25;
      bloom.material.opacity = 0.7 + sl * 0.3; bloom.scale.setScalar(1 + sl * 0.7 + 0.1 * Math.sin(t * 9));
      if (!scene) { scene = R.root.parent; if (scene) scene.add(trail); }
      if (scene && lodOn) { bl.updateWorldMatrix(true, false); _b.set(0, 0, 0.4).applyMatrix4(bl.matrixWorld); _t.set(0, 0, len).applyMatrix4(bl.matrixWorld);
        for (let i = N - 1; i > 0; i--) th[i] = th[i - 1]; th[0] = [_b.x, _b.y, _b.z, _t.x, _t.y, _t.z];
        const sp2 = Math.hypot(th[0][3] - th[3][3], th[0][4] - th[3][4], th[0][5] - th[3][5]) / (3 * Math.max(dt, 1e-3)); trailK += ((Math.min(1, Math.max(0, (sp2 - 12) / 34)) + sl * 0.8) - trailK) * Math.min(1, dt * 14);
        trail.visible = trailK > 0.04 && th[N - 1][0] !== 0; tc.set(0xffffff).lerp(acc, 0.5);
        for (let i = 0; i < N; i++) { const f = (1 - i / (N - 1)) * trailK; tpos.set(th[i], i * 6); tcol.set([tc.r * f * 0.6, tc.g * f * 0.6, tc.b * f * 0.6, tc.r * f * 2.0, tc.g * f * 2.0, tc.b * f * 2.0], i * 6); }
        tg.attributes.position.needsUpdate = true; tg.attributes.color.needsUpdate = true;
      } else trail.visible = false;
    });
    R.floorPoints = floorPoints;
    events._dispose = () => { trail.parent?.remove(trail); tg.dispose(); trail.material.dispose(); };
  }

  if (cls === 2 || cls === 4 || cls === 5) { // jetpack: plate on the back, two tanks, nozzles with flames
    const b = R.mount('Spine2'), a = new Bag(), g = new Bag(), nozzles = [];
    a.add(rbox(2.0, 2.3, 0.7, 0.2), { pos: [0, 0.1, -1.3], color: 0x6c7690 });
    for (const s of [-1, 1]) {
      a.add(new THREE.CylinderGeometry(0.42, 0.45, 2.0, 14), { pos: [s * 0.62, 0.2, -1.95], color: 0x8791aa }); a.add(new THREE.CylinderGeometry(0.3, 0.52, 0.6, 14, 1, true), { pos: [s * 0.62, -1.15, -1.95], color: 0x3a4152 });
      g.add(new THREE.TorusGeometry(0.43, 0.05, 6, 18), { pos: [s * 0.62, 0.7, -1.95], rot: [Math.PI / 2, 0, 0], color: team, k: 2.8 });
      const n = new THREE.Object3D(); n.position.set(s * 0.62, -1.45, -1.95); b.add(n); nozzles.push(n);
    }
    g.add(rbox(1.3, 0.12, 0.08, 0.02), { pos: [0, 0.75, -1.67], color: team, k: 2.8 });
    std(a, b, true); glow(g, b, true);
    const fl = nozzles.map((n) => { const f = new THREE.Mesh(new THREE.ConeGeometry(0.34, 2.0, 10, 1, true).rotateX(Math.PI).translate(0, -1.0, 0), flameM.clone()); f.material.color.copy(team).multiplyScalar(2.2); f.userData.core = true; f.userData.flame = true; n.add(f); f.visible = false; meshes.push(f); return f; });
    jet = { nozzles };
    dyn.push((t, inp) => { const on = !!inp.jetting; fl.forEach((f, i) => { f.visible = on; if (on) { const k = 0.8 + 0.25 * Math.sin(t * 40 + i * 2) + 0.1 * Math.sin(t * 71 + i); f.scale.set(0.9 + 0.1 * k, k * 1.3, 0.9 + 0.1 * k); } }); });
  }

  // ---- merge: one SkinnedMesh per (standard | glow) x (extra | core), bound to the robot's own skeleton
  const stdM = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.4, roughness: 0.42, envMapIntensity: 1.2 }), glowM = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const skinned = (arr, mat, shadow, core) => {
    if (!arr.length) return null; const geo = mergeGeometries(arr, false); arr.forEach((g) => g.dispose());
    const sm = new THREE.SkinnedMesh(geo, mat.clone()); sm.frustumCulled = false; sm.castShadow = false; sm.userData.core = core; sm.userData.small = true; sm.bind(R.skeleton, R.bindMatrix); R.skinParent.add(sm); meshes.push(sm); return sm; // gear is small on screen: no shadow, no mirror image
  };
  skinned(bag.std, stdM, true, false); skinned(bag.cstd, stdM, true, true);
  const g1 = skinned(bag.glow, glowM, false, false), g2 = skinned(bag.cglow, glowM, false, true); glowMats = [g1, g2].filter(Boolean).map((o) => o.material);

  return {
    jet, meshes, floorPoints,
    update(t, inp = {}, dt = 1 / 60) { const rd = inp.ready ?? 1; for (const gm of glowMats) gm.color.setScalar(0.62 + 0.55 * rd + 0.12 * Math.sin(t * 4)); for (const f of dyn) f(t, inp, dt); }, // class accent glow brightens as the ability becomes ready
    event(name) { events[name]?.(); },
    setDetail(on) { lodOn = !!on; fxMeshes.forEach((o) => { if (!o.userData.core) o.visible = lodOn; }); },
    dispose() { events._dispose?.(); meshes.forEach((m) => { m.parent?.remove(m); m.geometry?.dispose(); m.material?.dispose?.(); }); },
  };
}
