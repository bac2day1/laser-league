// Cosmetic effects shared by the arena and the locker preview, so what you pick is exactly what you get:
//  - dive trails: soft light glows (fire, frost, rainbow ribbons) and solid pieces (confetti, ice, petals, sparks) that fall, bounce and settle on the floor
//  - stun objects: the little things that orbit a stunned hero's head (stars, hearts, birds, planets, donuts, notes)
import * as THREE from 'three';

import { TRAILS, STUNS } from './cosmetics.js';
export { TRAILS, STUNS };

const TAU = Math.PI * 2;
const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const makeTex = (draw) => { const S = 128, c = document.createElement('canvas'); c.width = c.height = S; draw(c.getContext('2d'), S); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
const glowTex = () => makeTex((g, S) => { const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); });
const glintTex = () => makeTex((g, S) => { // a four-point glint with a soft core
  g.translate(S / 2, S / 2); const gr = g.createRadialGradient(0, 0, 0, 0, 0, S / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? S * 0.07 : S * 0.5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill();
});

// colours are above 1 on purpose: the arena's bloom turns them into light
const COL = {
  fire0: [2.2, 1.0, 0.2], fire1: [0.8, 0.07, 0.0], spark: [3.2, 1.9, 0.5],
  ice0: [0.8, 1.5, 1.9], ice1: [0.15, 0.55, 1.0], ice: [0.9, 1.7, 2.1], icy: [2.0, 2.2, 2.4],
  volt0: [2.6, 2.3, 0.6], volt1: [1.1, 0.6, 0.05], voltS: [3.0, 2.8, 1.2],
  gold: [2.4, 2.0, 0.9], gold1: [1.2, 0.8, 0.1], white: [2.4, 2.4, 2.4],
  void0: [0.7, 0.2, 1.3], void1: [0.12, 0.0, 0.35], voidS: [1.6, 0.9, 2.4],
  petal: [[1.8, 0.7, 1.1], [2.0, 1.5, 1.7], [1.6, 0.5, 0.95]], pink: [1.5, 0.55, 0.9], pink1: [0.6, 0.1, 0.3],
  conf: [[2.0, 0.45, 1.05], [2.2, 1.8, 0.3], [0.3, 1.7, 2.1], [0.9, 2.0, 0.5], [1.3, 0.8, 2.2], [2.2, 1.0, 0.25]],
  plas0: [2.4, 0.5, 2.1], plas1: [0.25, 1.7, 2.4], plasS: [2.8, 1.3, 2.6],
  mat0: [0.4, 2.5, 0.95], mat1: [0.08, 0.95, 0.35], matQ: [[0.35, 2.3, 0.8], [0.9, 2.6, 1.3], [0.15, 1.6, 0.55]],
  sol0: [2.8, 2.3, 1.1], sol1: [2.1, 0.55, 0.08], solS: [3.0, 2.6, 1.5],
  tox0: [1.5, 2.6, 0.3], tox1: [0.1, 1.4, 0.8], toxS: [1.8, 2.8, 0.5],
  gal0: [1.3, 0.55, 2.5], gal1: [0.15, 1.1, 2.2], galS: [2.7, 2.5, 1.9],
};
const pick = (l) => l[(Math.random() * l.length) | 0];

// how many particles per second a trail throws while a hero is diving (kept sleek and close to the floor)
const RATE = { ember: 78, frost: 72, volt: 85, rainbow: 95, confetti: 58, sparkle: 70, bloom: 48, void: 60, plasma: 82, matrix: 64, solar: 82, toxic: 74, galaxy: 78, team: 68, hit: 1 };

export function createFX(scene, floorY = 0.04, gain = 1) {
  // Single GPU Points draw call for all 400 dive-trail glows & 4-point star glints (was 400 separate Sprite draw calls!).
  const GN = 400, glows = [], tmp = new THREE.Color(), vpSize = new THREE.Vector2();
  const posArr = new Float32Array(GN * 3), colArr = new Float32Array(GN * 3);
  const sizeArr = new Float32Array(GN), alphaArr = new Float32Array(GN), starArr = new Float32Array(GN);
  const gGeo = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(posArr, 3).setUsage(THREE.DynamicDrawUsage);
  const aCol = new THREE.BufferAttribute(colArr, 3).setUsage(THREE.DynamicDrawUsage);
  const aSize = new THREE.BufferAttribute(sizeArr, 1).setUsage(THREE.DynamicDrawUsage);
  const aAlpha = new THREE.BufferAttribute(alphaArr, 1).setUsage(THREE.DynamicDrawUsage);
  const aStar = new THREE.BufferAttribute(starArr, 1).setUsage(THREE.DynamicDrawUsage);
  gGeo.setAttribute('position', aPos);
  gGeo.setAttribute('aCol', aCol);
  gGeo.setAttribute('aSize', aSize);
  gGeo.setAttribute('aAlpha', aAlpha);
  gGeo.setAttribute('aStar', aStar);
  const gMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 600 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `attribute vec3 aCol; attribute float aSize; attribute float aAlpha; attribute float aStar;
      uniform float uScale; varying vec3 vCol; varying float vAlpha; varying float vStar;
      void main() {
        vCol = aCol; vAlpha = aAlpha; vStar = aStar;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * (uScale / max(0.5, -mv.z)), 1.0, 256.0);
      }`,
    fragmentShader: `varying vec3 vCol; varying float vAlpha; varying float vStar;
      void main() {
        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float soft = exp(-r * r * 3.6) * (1.0 - r);
        float a = soft;
        if (vStar > 0.5) {
          vec2 ap = abs(p);
          float crossRay = max(exp(-ap.y * 14.0 - ap.x * 2.4), exp(-ap.x * 14.0 - ap.y * 2.4));
          a = clamp(soft * 0.9 + crossRay * (1.0 - r) * 0.95, 0.0, 1.0);
        }
        float outA = a * vAlpha;
        if (outA < 0.004) discard;
        gl_FragColor = vec4(vCol * outA, outA);
      }`,
  });
  const gPoints = new THREE.Points(gGeo, gMat);
  gPoints.frustumCulled = false; gPoints.visible = false;
  gPoints.onBeforeRender = (renderer, _sc, camera) => {
    renderer.getDrawingBufferSize(vpSize);
    const fov = (camera.fov || 40) * Math.PI / 180;
    gMat.uniforms.uScale.value = (vpSize.y || 720) / (2 * Math.tan(fov * 0.5));
  };
  scene.add(gPoints);
  for (let i = 0; i < GN; i++) {
    glows.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ay: 0, drag: 0, s0: 1, s1: 1, r0: 1, g0: 1, b0: 1, r1: 1, g1: 1, b1: 1, star: 0, ph: 0 });
  }
  let gi = 0;
  const glow = (x, y, z, vx, vy, vz, s0, s1, life, c0, c1, ay = 0, drag = 0, star = false) => {
    const q = glows[gi++ % GN]; q.life = q.max = life; q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz; q.ay = ay; q.drag = drag; q.s0 = s0; q.s1 = s1; q.star = star ? 1 : 0; q.ph = rnd(TAU);
    q.r0 = c0[0] * gain; q.g0 = c0[1] * gain; q.b0 = c0[2] * gain;
    q.r1 = c1[0] * gain; q.g1 = c1[1] * gain; q.b1 = c1[2] * gain;
  };

  // solid pieces share one instanced mesh per shape, so a thousand flakes cost two draw calls
  const KINDS = {
    quad: { n: 360, geo: new THREE.PlaneGeometry(1, 0.62), restX: -Math.PI / 2, restZ: 0 },
    shard: { n: 200, geo: new THREE.OctahedronGeometry(0.5, 0).scale(0.45, 1, 0.45), restX: 0, restZ: Math.PI / 2 },
  };
  const dummy = new THREE.Object3D(), white = new THREE.Color(1, 1, 1);
  for (const k in KINDS) {
    const K = KINDS[k]; K.list = Array.from({ length: K.n }, () => ({ life: 0, max: 1 })); K.i = 0; K.drawn = -1;
    K.mesh = new THREE.InstancedMesh(K.geo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false }), K.n);
    K.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); K.mesh.frustumCulled = false; K.mesh.count = 1; K.mesh.setColorAt(0, white);
    dummy.position.set(0, -50, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix(); K.mesh.setMatrixAt(0, dummy.matrix); scene.add(K.mesh);
  }
  const solid = (kind, x, y, z, vx, vy, vz, size, life, col, grav, spin, rest, flutter = 0) => {
    const K = KINDS[kind], q = K.list[K.i++ % K.n];
    q.life = q.max = life; q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz; q.size = size; q.g = grav; q.rest = rest; q.flutter = flutter; q.t = 0; q.ph = rnd(TAU); q.hits = 0; q.still = false;
    q.rx = rnd(TAU); q.ry = rnd(TAU); q.rz = rnd(TAU); q.wx = rnd(-spin, spin); q.wy = rnd(-spin, spin); q.wz = rnd(-spin, spin); q.r = col[0] * gain; q.gc = col[1] * gain; q.b = col[2] * gain;
  };

  function stepSolids(dt) {
    for (const k in KINDS) {
      const K = KINDS[k]; let n = 0;
      for (const q of K.list) {
        if (q.life <= 0) continue; q.life -= dt; if (q.life <= 0) continue; q.t += dt;
        if (!q.still) {
          q.vy -= q.g * dt;
          if (q.flutter) { q.vx += Math.sin(q.t * 7 + q.ph) * q.flutter * dt; q.vz += Math.cos(q.t * 6 + q.ph) * q.flutter * dt; if (q.vy < -1.3) q.vy = -1.3; }
          q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rx += q.wx * dt; q.ry += q.wy * dt; q.rz += q.wz * dt;
          const fl = floorY + q.size * 0.12;
          if (q.y < fl) { q.y = fl; if (q.vy < 0) { q.vy = -q.vy * q.rest; q.vx *= 0.6; q.vz *= 0.6; q.wx *= 0.5; q.wy *= 0.5; q.wz *= 0.5; q.hits++; if (Math.abs(q.vy) < 0.9 || q.hits > 3) { q.still = true; q.vx = q.vy = q.vz = 0; } } }
        } else { // landed: lie flat on the floor
          const e = 1 - Math.exp(-dt * 12); q.rx += wrapA(K.restX - q.rx) * e; q.rz += wrapA(K.restZ - q.rz) * e; q.ry += q.wy * dt * 0.2;
        }
        const u = q.t / q.max, sc = q.size * Math.min(1, q.t / 0.05) * clamp(q.life / (q.max * 0.3), 0, 1);
        dummy.position.set(q.x, q.y, q.z); dummy.rotation.set(q.rx, q.ry, q.rz); dummy.scale.setScalar(sc); dummy.updateMatrix(); K.mesh.setMatrixAt(n, dummy.matrix); tmp.setRGB(q.r, q.gc, q.b); K.mesh.setColorAt(n, tmp); n++;
      }
      if (n === 0 && K.drawn === 0) continue;
      if (n === 0) { dummy.position.set(0, -50, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix(); K.mesh.setMatrixAt(0, dummy.matrix); K.mesh.setColorAt(0, white); }
      K.drawn = n; K.mesh.count = Math.max(1, n); K.mesh.instanceMatrix.needsUpdate = true; K.mesh.instanceColor.needsUpdate = true;
    }
  }
  function stepGlows(dt) {
    let n = 0;
    for (const q of glows) {
      if (q.life <= 0) continue; q.life -= dt; if (q.life <= 0) continue;
      const u = 1 - q.life / q.max, f = Math.exp(-q.drag * dt);
      q.vy += q.ay * dt; q.vx *= f; q.vz *= f; if (q.drag) q.vy *= f;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      const a = Math.min(1, (1 - u) * 2) * Math.min(1, u / 0.08);
      const sz = q.star ? q.s0 * Math.sin(Math.PI * Math.min(1, u * 1.04)) * (0.82 + 0.18 * Math.sin(u * 40 + q.ph)) : lerp(q.s0, q.s1, u);
      const i3 = n * 3;
      posArr[i3] = q.x; posArr[i3 + 1] = q.y; posArr[i3 + 2] = q.z;
      colArr[i3] = lerp(q.r0, q.r1, u); colArr[i3 + 1] = lerp(q.g0, q.g1, u); colArr[i3 + 2] = lerp(q.b0, q.b1, u);
      sizeArr[n] = sz; alphaArr[n] = a; starArr[n] = q.star;
      n++;
    }
    gPoints.visible = n > 0;
    if (n > 0) {
      gGeo.setDrawRange(0, n);
      aPos.needsUpdate = aCol.needsUpdate = aSize.needsUpdate = aAlpha.needsUpdate = aStar.needsUpdate = true;
    }
  }

  // one unit of a trail: stays low and grounded along the court surface so dive flourishes never clutter the camera
  function emit(id, c, x, z, dx, dz, spd, jit) {
    const j = () => rnd(-jit, jit), bx = x - dx * 0.35 + j(), by = 0.08 + rnd(0.24), bz = z - dz * 0.35 + j();
    switch (id) {
      case 'ember':
        glow(bx, by, bz, (-dx * 0.7 + j()) * spd, rnd(0.35, 1.05) * spd, (-dz * 0.7 + j()) * spd, rnd(0.35, 0.65), 0.08, rnd(0.35, 0.65), COL.fire0, COL.fire1, 0.15);
        if (Math.random() < 0.24) solid('shard', bx, by, bz, (-dx * 1.6 + rnd(-1.4, 1.4)) * spd, rnd(0.6, 1.7) * spd, (-dz * 1.6 + rnd(-1.4, 1.4)) * spd, rnd(0.08, 0.15), rnd(0.6, 1.0), COL.spark, 13, 16, 0.35);
        break;
      case 'frost':
        glow(bx, by, bz, (-dx * 0.45 + j()) * spd, rnd(0.05, 0.35) * spd, (-dz * 0.45 + j()) * spd, rnd(0.3, 0.58), rnd(0.6, 0.95), rnd(0.45, 0.8), COL.ice0, COL.ice1, 0, 1.4);
        if (Math.random() < 0.3) solid('shard', bx, by + 0.08, bz, (-dx * 1.2 + rnd(-1.1, 1.1)) * spd, rnd(0.6, 1.6) * spd, (-dz * 1.2 + rnd(-1.1, 1.1)) * spd, rnd(0.12, 0.22), rnd(1.0, 1.5), COL.ice, 10, 9, 0.28);
        if (Math.random() < 0.24) glow(bx + j(), by + rnd(0.18), bz + j(), 0, rnd(0.08, 0.3), 0, rnd(0.22, 0.4), 0, rnd(0.35, 0.65), COL.icy, COL.icy, 0, 0, true);
        break;
      case 'volt':
        glow(bx, by, bz, (-dx * 0.45 + j() * 4) * spd, rnd(0.0, 0.85) * spd, (-dz * 0.45 + j() * 4) * spd, rnd(0.22, 0.4), 0.04, rnd(0.15, 0.28), COL.volt0, COL.volt1);
        if (Math.random() < 0.4) solid('shard', bx, by, bz, (-dx * 2.2 + rnd(-3, 3)) * spd, rnd(0.4, 1.6) * spd, (-dz * 2.2 + rnd(-3, 3)) * spd, rnd(0.07, 0.13), rnd(0.28, 0.5), COL.voltS, 15, 26, 0.4);
        break;
      case 'rainbow': {
        c.hue = ((c.hue || 0) + 0.035) % 1; tmp.setHSL(c.hue, 0.95, 0.55);
        const col = [tmp.r * 1.65 * gain, tmp.g * 1.65 * gain, tmp.b * 1.65 * gain]; glow(x - dx * 0.2 + j() * 0.3, 0.22 + rnd(-0.08, 0.08), z - dz * 0.2 + j() * 0.3, 0, rnd(0.02, 0.1), 0, 0.55, 0.32, 0.6, col, col);
        break;
      }
      case 'confetti':
        solid('quad', bx, by + 0.1, bz, (-dx * rnd(0.4, 2.2) + rnd(-1.6, 1.6)) * spd, rnd(1.1, 2.5) * spd, (-dz * rnd(0.4, 2.2) + rnd(-1.6, 1.6)) * spd, rnd(0.15, 0.25), rnd(1.2, 1.9), pick(COL.conf), 10, 12, 0.35);
        break;
      case 'sparkle':
        glow(bx + j(), by + rnd(0.16), bz + j(), j() * 1.1 * spd, rnd(0.1, 0.55) * spd, j() * 1.1 * spd, rnd(0.26, 0.55), 0, rnd(0.4, 0.75), Math.random() < 0.5 ? COL.gold : COL.white, COL.gold1, 0, 0.9, true);
        break;
      case 'bloom':
        solid('quad', bx, by + 0.1, bz, (-dx * rnd(0.25, 1.4) + rnd(-1.1, 1.1)) * spd, rnd(0.5, 1.4) * spd, (-dz * rnd(0.25, 1.4) + rnd(-1.1, 1.1)) * spd, rnd(0.16, 0.26), rnd(1.3, 2.0), pick(COL.petal), 3.2, 5, 0.25, 3.5);
        if (Math.random() < 0.28) glow(bx, by, bz, -dx * 0.35 * spd, rnd(0.08, 0.35), -dz * 0.35 * spd, rnd(0.3, 0.52), 0.62, rnd(0.4, 0.65), COL.pink, COL.pink1);
        break;
      case 'void':
        glow(bx, by, bz, (-dx * 0.35 + j()) * spd, rnd(0.08, 0.4) * spd, (-dz * 0.35 + j()) * spd, rnd(0.48, 0.75), rnd(0.75, 1.1), rnd(0.5, 0.85), COL.void0, COL.void1, 0.08, 0.8);
        if (Math.random() < 0.25) glow(bx + j(), by + rnd(0.2), bz + j(), 0, rnd(0.15, 0.45), 0, rnd(0.18, 0.36), 0, rnd(0.4, 0.7), COL.voidS, COL.void0, 0, 0, true);
        break;
      case 'plasma':
        glow(bx, by, bz, (-dx * 0.6 + j()) * spd, rnd(0.1, 0.6) * spd, (-dz * 0.6 + j()) * spd, rnd(0.36, 0.62), 0.12, rnd(0.35, 0.62), COL.plas0, COL.plas1, 0.1, 0.7);
        if (Math.random() < 0.32) solid('shard', bx, by, bz, (-dx * 1.9 + rnd(-1.5, 1.5)) * spd, rnd(0.6, 1.7) * spd, (-dz * 1.9 + rnd(-1.5, 1.5)) * spd, rnd(0.08, 0.15), rnd(0.45, 0.8), COL.plasS, 13, 18, 0.38);
        break;
      case 'matrix':
        solid('quad', bx, by + 0.08, bz, (-dx * rnd(0.3, 1.4) + rnd(-0.8, 0.8)) * spd, rnd(0.5, 1.5) * spd, (-dz * rnd(0.3, 1.4) + rnd(-0.8, 0.8)) * spd, rnd(0.11, 0.19), rnd(0.85, 1.4), pick(COL.matQ), 9, 10, 0.3);
        if (Math.random() < 0.34) glow(bx + j(), by + rnd(0.18), bz + j(), 0, rnd(0.1, 0.4), 0, rnd(0.22, 0.42), 0.05, rnd(0.3, 0.55), COL.mat0, COL.mat1, 0, 0.5, true);
        break;
      case 'solar':
        glow(bx, by, bz, (-dx * 0.65 + j()) * spd, rnd(0.2, 0.9) * spd, (-dz * 0.65 + j()) * spd, rnd(0.42, 0.72), 0.1, rnd(0.38, 0.68), COL.sol0, COL.sol1, 0.2, 0.5);
        if (Math.random() < 0.28) glow(bx + j(), by + rnd(0.2), bz + j(), (-dx * 0.8 + j()) * spd, rnd(0.2, 0.6) * spd, (-dz * 0.8 + j()) * spd, rnd(0.28, 0.52), 0, rnd(0.3, 0.55), COL.solS, COL.sol1, 0, 0.8, true);
        if (Math.random() < 0.25) solid('shard', bx, by, bz, (-dx * 1.7 + rnd(-1.4, 1.4)) * spd, rnd(0.7, 1.8) * spd, (-dz * 1.7 + rnd(-1.4, 1.4)) * spd, rnd(0.09, 0.16), rnd(0.55, 0.9), COL.solS, 12, 16, 0.35);
        break;
      case 'toxic':
        glow(bx, by, bz, (-dx * 0.45 + j()) * spd, rnd(0.12, 0.55) * spd, (-dz * 0.45 + j()) * spd, rnd(0.32, 0.62), rnd(0.55, 0.88), rnd(0.45, 0.8), COL.tox0, COL.tox1, 0.12, 1.2);
        if (Math.random() < 0.3) solid('shard', bx, by + 0.06, bz, (-dx * 1.3 + rnd(-1.2, 1.2)) * spd, rnd(0.7, 1.7) * spd, (-dz * 1.3 + rnd(-1.2, 1.2)) * spd, rnd(0.09, 0.16), rnd(0.7, 1.2), COL.toxS, 11, 14, 0.42);
        break;
      case 'galaxy':
        glow(bx, by, bz, (-dx * 0.4 + j()) * spd, rnd(0.08, 0.42) * spd, (-dz * 0.4 + j()) * spd, rnd(0.45, 0.72), rnd(0.65, 1.0), rnd(0.5, 0.85), COL.gal0, COL.gal1, 0.06, 0.9);
        if (Math.random() < 0.42) glow(bx + j() * 1.3, by + rnd(0.24), bz + j() * 1.3, 0, rnd(0.1, 0.35), 0, rnd(0.22, 0.46), 0, rnd(0.4, 0.75), COL.galS, COL.gal1, 0, 0.3, true);
        break;
      case 'team': {
        const k = c.col || COL.ice0;
        glow(bx, by * 0.7, bz, (-dx * 0.45 + j()) * spd, rnd(0.1, 0.45) * spd, (-dz * 0.45 + j()) * spd, rnd(0.35, 0.62), 0.08, rnd(0.32, 0.55), k, [k[0] * 0.2, k[1] * 0.2, k[2] * 0.2]);
        break;
      }
      case 'hit':
        glow(bx, by + 0.2, bz, (dx + j() * 1.6) * spd * 1.9, rnd(0.35, 1.5) * spd, (dz + j() * 1.6) * spd * 1.9, rnd(0.35, 0.65), 0, rnd(0.25, 0.45), Math.random() < 0.5 ? COL.white : COL.spark, COL.gold1, 0, 1.6, true);
        if (Math.random() < 0.45) solid('shard', bx, by + 0.2, bz, (dx * 2.4 + rnd(-2.2, 2.2)) * spd, rnd(1.0, 2.6) * spd, (dz * 2.4 + rnd(-2.2, 2.2)) * spd, rnd(0.08, 0.16), rnd(0.45, 0.75), COL.spark, 14, 22, 0.35);
        break;
      default:
    }
  }

  return {
    // call every frame while a hero dives; c is that hero's own scratch object
    trail(id, c, x, z, dx, dz, k, dt) {
      const r = RATE[id]; if (!r) return;
      if (c.lx == null) { c.lx = x; c.lz = z; }
      c.acc = (c.acc || 0) + r * k * dt; const n = Math.floor(c.acc); c.acc -= n;
      for (let i = 1; i <= n; i++) { const f = i / n; emit(id, c, lerp(c.lx, x, f), lerp(c.lz, z, f), dx, dz, 1, 0.22); }
      c.lx = x; c.lz = z;
    },
    trailEnd(c) { c.lx = null; c.acc = 0; },
    // a pop of the style in every direction: the take-off and the landing
    burst(id, x, z, n, spd = 1.6) { if (!RATE[id]) return; const c = { hue: rnd() }; for (let i = 0; i < n; i++) { const a = rnd(TAU); emit(id, c, x, z, Math.cos(a), Math.sin(a), spd, 0.3); } },
    step(dt) { stepGlows(dt); stepSolids(dt); },
    clear() { for (const q of glows) q.life = 0; gPoints.visible = false; for (const k in KINDS) for (const q of KINDS[k].list) q.life = 0; },
  };
}

// ---------------------------------------------------------------- stun objects: three little things circling a stunned hero's head
const mat = (hex, glow = 0.55) => new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: glow, roughness: 0.45, metalness: 0 });
let heartGeo = null;
const heart = () => {
  if (heartGeo) return heartGeo;
  const s = new THREE.Shape(); s.moveTo(0, -0.5); s.bezierCurveTo(-0.95, 0.1, -0.5, 0.8, 0, 0.35); s.bezierCurveTo(0.5, 0.8, 0.95, 0.1, 0, -0.5);
  heartGeo = new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08, bevelSegments: 3, curveSegments: 14 }).center().scale(0.3, 0.3, 0.3); return heartGeo;
};
const MK = {
  stars: { n: 3, make: () => new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd23f).multiplyScalar(1.6), toneMapped: false })), anim: (o, t) => { o.rotation.y = t * 4; o.rotation.x = t * 2.3; } },
  hearts: { n: 3, make: () => new THREE.Mesh(heart(), mat(0xff3f7a, 0.7)), anim: (o, t, i, a) => { o.rotation.y = -a + Math.PI / 2 + Math.sin(t * 3 + i) * 0.4; o.scale.setScalar(1 + Math.sin(t * 8 + i * 2) * 0.12); } },
  birds: {
    n: 3, make: () => {
      const g = new THREE.Group(), b = mat(0x4fc3ff, 0.45), body = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10).scale(1, 0.92, 1.25), b), head = new THREE.Mesh(new THREE.SphereGeometry(0.066, 12, 10), b), beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 8).rotateX(Math.PI / 2), mat(0xffc83a, 0.5));
      head.position.set(0, 0.07, 0.11); beak.position.set(0, 0.065, 0.19);
      const wing = () => { const p = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.014, 0.1).translate(0.085, 0, 0), mat(0x2f9fe0, 0.4)); p.add(m); return p; };
      const wl = wing(), wr = wing(); wr.rotation.y = Math.PI; wl.position.set(0.05, 0.03, 0); wr.position.set(-0.05, 0.03, 0); g.add(body, head, beak, wl, wr); g.userData = { wl, wr }; return g;
    },
    anim: (o, t, i, a) => { o.rotation.y = -a; const f = Math.sin(t * 24 + i * 1.7) * 0.9; o.userData.wl.rotation.z = f; o.userData.wr.rotation.z = -f; },
  },
  planets: {
    n: 3, make: (i) => { const g = new THREE.Group(), c = [0xff9b5e, 0x7fd0ff, 0xd9a6ff][i % 3], p = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), mat(c, 0.5)), r = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.016, 8, 32), mat(0xffe6a8, 0.7)); r.rotation.x = Math.PI / 2 - 0.35; g.add(p, r); return g; },
    anim: (o, t, i) => { o.rotation.y = t * (1.2 + i * 0.3); o.rotation.z = 0.25 * Math.sin(t * 2 + i); },
  },
  donuts: { n: 3, make: (i) => new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.05, 12, 22), mat([0xff7ac8, 0xffd23f, 0x7affc8][i % 3], 0.5)), anim: (o, t, i) => { o.rotation.x = t * 3 + i; o.rotation.y = t * 2.1; } },
  notes: {
    n: 3, make: (i) => { const g = new THREE.Group(), c = mat([0x7aff9a, 0xffd23f, 0xff7ac8][i % 3], 0.7), h = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10).scale(1.3, 1, 1), c), s = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 6).translate(0.07, 0.12, 0), c), f = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.012).translate(0.115, 0.23, 0), c); g.add(h, s, f); return g; },
    anim: (o, t, i, a) => { o.rotation.y = -a + Math.PI / 2; o.rotation.z = Math.sin(t * 6 + i * 2) * 0.25; },
  },
  bolts: {
    n: 3, make: () => {
      const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff04a).multiplyScalar(1.8), toneMapped: false });
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.16, 0.035).rotateZ(-0.45).translate(0.02, 0.09, 0), m);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.16, 0.035).rotateZ(0.45).translate(-0.02, -0.04, 0), m);
      g.add(a, b); return g;
    },
    anim: (o, t, i, a) => { o.rotation.y = -a + Math.PI / 2; o.scale.setScalar(0.95 + 0.18 * Math.sin(t * 28 + i * 2)); },
  },
  crowns: {
    n: 3, make: () => {
      const g = new THREE.Group(), gold = mat(0xffd23f, 0.7), gem = mat(0x19e3ff, 0.9);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.07, 12), gold);
      g.add(base);
      for (let k = 0; k < 5; k++) { const ang = (k / 5) * TAU; const sp = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.085, 5), gold); sp.position.set(Math.cos(ang) * 0.09, 0.065, Math.sin(ang) * 0.09); g.add(sp); }
      const jewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.03, 0), gem); jewel.position.set(0, 0.01, 0.105); g.add(jewel);
      return g;
    },
    anim: (o, t, i) => { o.rotation.y = t * 3 + i; o.rotation.z = Math.sin(t * 4 + i) * 0.2; },
  },
  diamonds: {
    n: 3, make: (i) => new THREE.Mesh(new THREE.OctahedronGeometry(0.125, 0).scale(0.78, 1.25, 0.78), mat([0x19e3ff, 0xff5ce1, 0xffe066][i % 3], 0.85)),
    anim: (o, t, i) => { o.rotation.y = t * 4.5 + i; o.rotation.x = Math.sin(t * 3 + i) * 0.35; },
  },
  flames: {
    n: 3, make: () => {
      const g = new THREE.Group();
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.24, 10), mat(0xff6b1a, 0.85));
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff08a).multiplyScalar(1.6), toneMapped: false }));
      inner.position.y = -0.02; g.add(outer, inner); return g;
    },
    anim: (o, t, i) => { const f = 0.88 + 0.22 * Math.sin(t * 18 + i * 2.1); o.scale.set(1 / Math.sqrt(f), f, 1 / Math.sqrt(f)); o.rotation.y = t * 3; },
  },
  ghosts: {
    n: 3, make: () => {
      const g = new THREE.Group(), bm = mat(0xd8f4ff, 0.7), em = new THREE.MeshBasicMaterial({ color: 0x091224 });
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), bm); head.position.y = 0.05;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.105, 0.13, 12), bm); body.position.y = -0.02;
      const eL = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), em); eL.position.set(-0.032, 0.06, 0.078);
      const eR = eL.clone(); eR.position.x = 0.032;
      g.add(head, body, eL, eR); return g;
    },
    anim: (o, t, i, a) => { o.rotation.y = -a + Math.PI / 2; o.position.y += Math.sin(t * 10 + i * 2) * 0.025; },
  },
};

// returns { group, update(t) }; the group sits at the hero's feet and the objects circle at headY
export function makeStun(id, headY = 2.1) {
  const M = MK[id] || MK.stars, group = new THREE.Group(), items = [];
  for (let i = 0; i < M.n; i++) { const o = M.make(i); group.add(o); items.push(o); }
  return {
    group,
    update(t) { items.forEach((o, i) => { const a = t * 5.5 + i * TAU / M.n; o.position.set(Math.cos(a) * 0.55, headY + 0.25 + Math.sin(t * 9 + i) * 0.06, Math.sin(a) * 0.55); M.anim(o, t, i, a); }); },
    dispose() { group.traverse((o) => { o.geometry?.dispose?.(); }); },
  };
}
