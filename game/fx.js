// Cosmetic effects shared by the arena and the locker preview, so what you pick is exactly what you get:
//  - dive trails: soft light glows (fire, frost, rainbow ribbons) and solid pieces (confetti, ice, petals, sparks) that fall, bounce and settle on the floor
//  - stun objects: the little things that orbit a stunned hero's head (stars, hearts, birds, planets, donuts, notes)
import * as THREE from 'three';

import { TRAILS, STUNS, CHARMS } from './cosmetics.js';
export { TRAILS, STUNS, CHARMS };

const TAU = Math.PI * 2;
const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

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
    trail(id, c, x, z, dx, dz, k, dt, y = 0.22) {
      const r = RATE[id]; if (!r) return;
      if (c.lx == null) { c.lx = x; c.lz = z; }
      c.acc = (c.acc || 0) + r * k * dt; const n = Math.floor(c.acc); c.acc -= n;
      for (let i = 1; i <= n; i++) { const f = i / n; emit(id, c, lerp(c.lx, x, f), lerp(c.lz, z, f), dx, dz, 1, y); }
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
let heartGeo = null, starGeo = null, boltGeo = null, flameOutGeo = null, flameInGeo = null;
const heart = () => {
  if (heartGeo) return heartGeo;
  const s = new THREE.Shape(); s.moveTo(0, -0.5); s.bezierCurveTo(-0.95, 0.1, -0.5, 0.8, 0, 0.35); s.bezierCurveTo(0.5, 0.8, 0.95, 0.1, 0, -0.5);
  heartGeo = new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08, bevelSegments: 3, curveSegments: 14 }).center().scale(0.32, 0.32, 0.32); return heartGeo;
};
const star5 = () => {
  if (starGeo) return starGeo;
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2, r = i % 2 === 0 ? 0.165 : 0.074;
    if (i === 0) s.moveTo(Math.cos(a) * r, -Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, -Math.sin(a) * r);
  }
  s.closePath();
  starGeo = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.014, bevelSegments: 2 }).center();
  return starGeo;
};
const boltShape = () => {
  if (boltGeo) return boltGeo;
  const s = new THREE.Shape();
  s.moveTo(0.035, 0.18); s.lineTo(-0.075, 0.015); s.lineTo(-0.005, 0.015); s.lineTo(-0.048, -0.18);
  s.lineTo(0.082, -0.005); s.lineTo(0.012, -0.005); s.closePath();
  boltGeo = new THREE.ExtrudeGeometry(s, { depth: 0.036, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.008, bevelSegments: 2 }).center();
  return boltGeo;
};
const flameGeos = () => {
  if (flameOutGeo) return [flameOutGeo, flameInGeo];
  const mkF = (w, h, d) => {
    const s = new THREE.Shape();
    s.moveTo(0, -h * 0.45);
    s.bezierCurveTo(-w, -h * 0.35, -w * 0.95, h * 0.25, 0, h * 0.6);
    s.bezierCurveTo(w * 0.95, h * 0.25, w, -h * 0.35, 0, -h * 0.45);
    return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: d * 0.45, bevelSize: w * 0.12, bevelSegments: 2, curveSegments: 12 }).center();
  };
  flameOutGeo = mkF(0.115, 0.28, 0.045);
  flameInGeo = mkF(0.064, 0.17, 0.056);
  return [flameOutGeo, flameInGeo];
};
const MK = {
  stars: {
    n: 3, make: () => new THREE.Mesh(star5(), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd633).multiplyScalar(1.45), toneMapped: false })),
    anim: (o, t, i, a) => { o.rotation.y = -a + Math.PI / 2 + Math.sin(t * 4 + i) * 0.45; o.rotation.z = Math.sin(t * 6 + i * 2) * 0.22; o.scale.setScalar(1 + Math.sin(t * 8 + i) * 0.1); },
  },
  hearts: {
    n: 3,
    make: () => new THREE.Mesh(heart(), mat(0xff3b78, 0.78)),
    anim: (o, t, i, a) => {
      o.rotation.y = -a + Math.PI / 2 + Math.sin(t * 2.6 + i) * 0.25;
      // Rhythmic double lub-dub heartbeat pulse!
      const cy = (t * 1.35 + i * 0.33) % 1;
      const b1 = Math.exp(-Math.pow((cy - 0.12) / 0.055, 2)) * 0.26;
      const b2 = Math.exp(-Math.pow((cy - 0.28) / 0.065, 2)) * 0.17;
      o.scale.setScalar(1 + b1 + b2);
    },
  },
  birds: {
    n: 3, make: () => {
      const g = new THREE.Group(), b = mat(0x4fc3ff, 0.55), body = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10).scale(1, 0.92, 1.25), b), head = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), b), beak = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.088, 8).rotateX(Math.PI / 2), mat(0xffc83a, 0.65));
      head.position.set(0, 0.075, 0.115); beak.position.set(0, 0.07, 0.2);
      const eyeM = new THREE.MeshBasicMaterial({ color: 0x0b1020 });
      const eL = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), eyeM); eL.position.set(0.044, 0.092, 0.155);
      const eR = eL.clone(); eR.position.x = -0.044;
      const wing = () => { const p = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.018, 0.11).translate(0.09, 0, 0), mat(0x2f9fe0, 0.5)); p.add(m); return p; };
      const wl = wing(), wr = wing(); wr.rotation.y = Math.PI; wl.position.set(0.055, 0.03, 0); wr.position.set(-0.055, 0.03, 0); g.add(body, head, beak, eL, eR, wl, wr); g.userData = { wl, wr }; return g;
    },
    anim: (o, t, i, a) => { o.rotation.y = -a; const f = Math.sin(t * 24 + i * 1.7) * 0.9; o.userData.wl.rotation.z = f; o.userData.wr.rotation.z = -f; },
  },
  planets: {
    n: 3, make: (i) => { const g = new THREE.Group(), c = [0xff9b5e, 0x7fd0ff, 0xd9a6ff][i % 3], p = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), mat(c, 0.62)), r = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.022, 8, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe6a8).multiplyScalar(1.35), toneMapped: false })); r.rotation.x = Math.PI / 2 - 0.35; g.add(p, r); return g; },
    anim: (o, t, i) => { o.rotation.y = t * (1.6 + i * 0.3); o.rotation.z = 0.25 * Math.sin(t * 2 + i); },
  },
  donuts: {
    n: 3, make: (i) => {
      const g = new THREE.Group(), dough = mat(0xdc9a4c, 0.45), ice = mat([0xff6ac2, 0x5cf2c8, 0xffd23f][i % 3], 0.68);
      const base = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.048, 12, 22), dough);
      const glaze = new THREE.Mesh(new THREE.TorusGeometry(0.096, 0.042, 10, 22), ice); glaze.position.z = 0.016;
      g.add(base, glaze);
      const spCols = [0xffffff, 0xffd23f, 0x19e3ff, 0xff4fa3];
      for (let k = 0; k < 6; k++) {
        const an = (k / 6) * TAU, sp = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.012, 0.012), new THREE.MeshBasicMaterial({ color: spCols[k % 4], toneMapped: false }));
        sp.position.set(Math.cos(an) * 0.096, Math.sin(an) * 0.096, 0.056); sp.rotation.z = an + 0.6; g.add(sp);
      }
      return g;
    },
    anim: (o, t, i, a) => { o.rotation.y = -a + Math.PI / 2 + Math.sin(t * 3 + i) * 0.45; o.rotation.z = t * 2.2 + i; },
  },
  notes: {
    n: 3, make: (i) => {
      const g = new THREE.Group(), col = [0x6dff9a, 0xffd23f, 0xff6ac2][i % 3];
      const c = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.35), toneMapped: false });
      const h1 = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10).scale(1.3, 1, 0.8), c); h1.position.set(-0.065, -0.075, 0);
      const h2 = h1.clone(); h2.position.set(0.065, -0.05, 0);
      const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.22, 0.024), c); s1.position.set(-0.015, 0.03, 0);
      const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.22, 0.024), c); s2.position.set(0.115, 0.055, 0);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.044, 0.028), c); beam.position.set(0.05, 0.145, 0); beam.rotation.z = 0.18;
      g.add(h1, h2, s1, s2, beam); return g;
    },
    anim: (o, t, i, a) => { o.rotation.y = -a + Math.PI / 2; o.rotation.z = Math.sin(t * 6 + i * 2) * 0.22; },
  },
  bolts: {
    n: 3, make: () => new THREE.Mesh(boltShape(), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff04a).multiplyScalar(1.65), toneMapped: false })),
    anim: (o, t, i, a) => { o.rotation.y = -a + Math.PI / 2; o.scale.setScalar(0.95 + 0.16 * Math.sin(t * 24 + i * 2)); },
  },
  crowns: {
    n: 3, make: () => {
      const g = new THREE.Group(), gold = mat(0xffd23f, 0.78), gemC = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x19e3ff).multiplyScalar(1.6), toneMapped: false }), gemR = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3f7a).multiplyScalar(1.5), toneMapped: false });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.105, 0.08, 14), gold); g.add(base);
      for (let k = 0; k < 5; k++) {
        const ang = (k / 5) * TAU, sp = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.105, 5), gold);
        sp.position.set(Math.cos(ang) * 0.102, 0.08, Math.sin(ang) * 0.102); g.add(sp);
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), k % 2 ? gemC : gemR);
        orb.position.set(Math.cos(ang) * 0.102, 0.135, Math.sin(ang) * 0.102); g.add(orb);
      }
      return g;
    },
    anim: (o, t, i) => { o.rotation.y = t * 2.8 + i; o.rotation.z = Math.sin(t * 4 + i) * 0.18; },
  },
  diamonds: {
    n: 3, make: () => {
      const g = new THREE.Group();
      const crystal = new THREE.MeshStandardMaterial({ color: 0xeef9ff, emissive: 0x9ce2ff, emissiveIntensity: 0.62, roughness: 0.08, metalness: 0.22, flatShading: true });
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.135, 0.06, 8), crystal); top.position.y = 0.056;
      const bot = new THREE.Mesh(new THREE.ConeGeometry(0.135, 0.165, 8).rotateX(Math.PI), crystal); bot.position.y = -0.052;
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.082, 0.018, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffffff).multiplyScalar(1.35), toneMapped: false })); crown.position.y = 0.092;
      const spM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffffff).multiplyScalar(1.8), toneMapped: false });
      const glints = [[-0.12, 0.11, 0.06], [0.13, 0.06, -0.05], [0.02, -0.11, 0.1]].map(([x, y, z]) => {
        const sg = new THREE.Group();
        sg.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.026, 0).scale(0.32, 1.5, 0.32), spM), new THREE.Mesh(new THREE.OctahedronGeometry(0.026, 0).scale(1.5, 0.32, 0.32), spM));
        sg.position.set(x, y, z); g.add(sg); return sg;
      });
      g.add(top, bot, crown); g.userData = { glints }; return g;
    },
    anim: (o, t, i) => {
      o.rotation.y = t * 3.4 + i; o.rotation.z = Math.sin(t * 2.6 + i) * 0.14;
      o.userData.glints.forEach((sg, k) => {
        const ph = (t * 2.1 + i * 0.7 + k * 0.37) % 1;
        const flash = ph < 0.24 ? Math.sin((ph / 0.24) * Math.PI) : 0;
        sg.scale.setScalar(0.01 + flash * 1.25);
        sg.rotation.z = t * 3 + k;
      });
    },
  },
  flames: {
    n: 3, make: () => {
      const [fo, fi] = flameGeos(), g = new THREE.Group();
      const body = new THREE.Group();
      const outer = new THREE.Mesh(fo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff5a12).multiplyScalar(1.45), toneMapped: false }));
      const inner = new THREE.Mesh(fi, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff199).multiplyScalar(1.7), toneMapped: false }));
      inner.position.set(0, -0.03, 0.008);
      body.add(outer, inner); g.add(body);
      const spM1 = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc940).multiplyScalar(1.75), toneMapped: false });
      const spM2 = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff6b1a).multiplyScalar(1.6), toneMapped: false });
      const sparks = Array.from({ length: 4 }, (_, k) => {
        const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.017, 0).scale(0.8, 1.5, 0.8), k % 2 ? spM1 : spM2);
        g.add(m); return { m, off: k * 0.25, side: (k % 2 ? 1 : -1) * (0.045 + k * 0.012), z: ((k % 3) - 1) * 0.03 };
      });
      g.userData = { body, sparks }; return g;
    },
    anim: (o, t, i, a) => {
      o.rotation.y = -a + Math.PI / 2;
      const f = 0.92 + 0.18 * Math.sin(t * 18 + i * 2.1);
      o.userData.body.scale.set(1 / Math.sqrt(f), f, 1);
      o.userData.body.rotation.z = Math.sin(t * 13 + i) * 0.12;
      for (const s of o.userData.sparks) {
        const u = (t * 1.45 + s.off + i * 0.31) % 1;
        s.m.position.set(s.side * Math.sin(u * Math.PI * 1.5) + Math.sin(t * 9 + s.off * 8) * 0.02, 0.08 + u * 0.34, s.z);
        s.m.scale.setScalar(Math.max(0.01, Math.sin(u * Math.PI) * (1 - u * 0.45)));
      }
    },
  },
  ghosts: {
    n: 3, make: () => {
      const g = new THREE.Group(), bm = mat(0xe6f8ff, 0.78), em = new THREE.MeshBasicMaterial({ color: 0x091224 });
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), bm); head.position.y = 0.055;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.103, 0.12, 0.145, 14), bm); body.position.y = -0.025;
      const eL = new THREE.Mesh(new THREE.SphereGeometry(0.023, 8, 6), em); eL.position.set(-0.038, 0.068, 0.092);
      const eR = eL.clone(); eR.position.x = 0.038;
      g.add(head, body, eL, eR); return g;
    },
    anim: (o, t, i, a) => { o.rotation.y = -a + Math.PI / 2; o.position.y += Math.sin(t * 10 + i * 2) * 0.025; },
  },
  porkchops: {
    n: 3, make: () => {
      const g = new THREE.Group(), chop = new THREE.Group();
      const meat = mat(0xc85d38, 0.56), fat = mat(0xfff0d4, 0.62), bone = mat(0xf6f2e8, 0.68), char = new THREE.MeshBasicMaterial({ color: 0x3a160c });
      const cut = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.055, 12).scale(1.18, 1, 0.88), meat);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.026, 8, 16, Math.PI * 1.25).rotateX(Math.PI / 2).scale(1.18, 1, 0.88), fat);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.145, 8).rotateZ(Math.PI / 2), bone); stem.position.set(-0.15, 0, -0.02);
      const k1 = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), bone); k1.position.set(-0.22, 0, -0.046);
      const k2 = k1.clone(); k2.position.z = 0.0;
      chop.add(cut, rim, stem, k1, k2);
      for (let k = -1; k <= 1; k++) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.059, 0.017).rotateY(0.45), char);
        stripe.position.set(0.01, 0, k * 0.044); chop.add(stripe);
      }
      chop.rotation.x = 0.72;
      const spM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe566).multiplyScalar(1.7), toneMapped: false });
      const s1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.02, 0), spM), s2 = s1.clone();
      s1.position.set(0.055, 0.09, 0.03); s2.position.set(-0.045, 0.10, -0.03);
      g.add(chop, s1, s2); g.userData = { s1, s2 }; return g;
    },
    anim: (o, t, i, a) => {
      o.rotation.y = -a + Math.PI / 2 + Math.sin(t * 4 + i) * 0.35; o.rotation.z = Math.sin(t * 14 + i) * 0.12;
      const p1 = (t * 4.5 + i * 0.7) % 1, p2 = (t * 4.5 + i * 0.7 + 0.5) % 1;
      o.userData.s1.position.y = 0.06 + p1 * 0.08; o.userData.s1.scale.setScalar(1 - p1);
      o.userData.s2.position.y = 0.06 + p2 * 0.08; o.userData.s2.scale.setScalar(1 - p2);
    },
  },
  ducks: {
    n: 3, make: () => {
      // Classic Mallard drake matching the locker card: emerald head, crisp white neck ring, chestnut breast, slate-brown wings & golden bill!
      const g = new THREE.Group();
      const green = mat(0x168049, 0.56), ringW = mat(0xf5f8ff, 0.7), chest = mat(0x8a4224, 0.52), grey = mat(0x9ca3af, 0.52), wingM = mat(0x5b4a3f, 0.48), spec = mat(0x2563eb, 0.65), billM = mat(0xf5bd28, 0.7), blk = new THREE.MeshBasicMaterial({ color: 0x0e1116 });
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.112, 14, 10).scale(1, 0.78, 1.24), grey);
      const breast = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 8).scale(0.95, 0.76, 0.8), chest); breast.position.set(0, 0.01, 0.068);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.026, 12), ringW); collar.position.set(0, 0.078, 0.088);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.074, 12, 10), green); head.position.set(0, 0.132, 0.09);
      const bill = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.024, 0.072), billM); bill.position.set(0, 0.12, 0.172);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.1, 6).rotateX(-2.05), blk); tail.position.set(0, 0.062, -0.138);
      const e1 = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), blk); e1.position.set(0.044, 0.152, 0.145);
      const e2 = e1.clone(); e2.position.x = -0.044;
      const wing = () => {
        const p = new THREE.Group();
        p.add(new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.02, 0.074).translate(0.052, 0, 0), wingM));
        const patch = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.023, 0.032).translate(0.055, 0, -0.01), spec); p.add(patch);
        return p;
      };
      const wl = wing(), wr = wing(); wr.rotation.y = Math.PI; wl.position.set(0.095, 0.022, -0.01); wr.position.set(-0.095, 0.022, -0.01);
      g.add(body, breast, collar, head, bill, tail, e1, e2, wl, wr); g.userData = { wl, wr }; return g;
    },
    anim: (o, t, i, a) => { o.rotation.y = -a + Math.PI / 2; o.rotation.z = Math.sin(t * 7 + i) * 0.14; const f = Math.sin(t * 20 + i) * 0.55; o.userData.wl.rotation.z = f; o.userData.wr.rotation.z = -f; },
  },
  pizzas: {
    n: 3, make: () => {
      const g = new THREE.Group(), slice = new THREE.Group();
      const wedge = (w, back, tip, y, depth, m) => {
        const s = new THREE.Shape(); s.moveTo(-w, -back); s.quadraticCurveTo(0, -back + 0.028, w, -back); s.lineTo(0, -tip); s.closePath();
        const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 1, curveSegments: 5 }).rotateX(-Math.PI / 2), m);
        mesh.position.y = y; slice.add(mesh);
      };
      wedge(0.115, -0.088, 0.145, -0.022, 0.015, mat(0xbc662c, 0.5));
      wedge(0.105, -0.082, 0.135, -0.006, 0.016, mat(0xffd442, 0.72));
      const crust = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 7).scale(0.125, 0.03, 0.032), mat(0xec9838, 0.6)); crust.position.set(0, 0.011, -0.09); slice.add(crust);
      const red = mat(0xe62929, 0.7);
      for (const [x, z, r] of [[-0.045, -0.048, 0.025], [0.045, -0.034, 0.023], [0.002, 0.038, 0.022]]) {
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r, 0.013, 10), red); disc.position.set(x, 0.019, z); slice.add(disc);
      }
      slice.rotation.x = Math.PI * 0.42;
      g.add(slice); return g;
    },
    anim: (o, t, i, a) => { o.rotation.y = -a + Math.PI / 2 + Math.sin(t * 3.5 + i) * 0.35; o.rotation.z = Math.sin(t * 7 + i * 2) * 0.16; },
  },
  skulls: {
    n: 3, make: (i) => {
      const g = new THREE.Group();
      const shell = mat(0xf0eeff, 0.64), teeth = mat(0xffffff, 0.76), dark = new THREE.MeshBasicMaterial({ color: 0x140a24, toneMapped: false });
      const neon = new THREE.MeshBasicMaterial({ color: new THREE.Color([0x32faff, 0xff4ebc, 0x9fff54][i % 3]).multiplyScalar(1.65), toneMapped: false });
      const add = (geo, m, x, y, z) => { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); g.add(mesh); };
      add(new THREE.SphereGeometry(1, 10, 7).scale(0.105, 0.098, 0.082), shell, 0, 0.028, 0);
      add(new THREE.BoxGeometry(0.112, 0.056, 0.082), shell, 0, -0.07, 0.014);
      for (const x of [-1, 1]) {
        add(new THREE.DodecahedronGeometry(0.038, 0).scale(1.1, 0.67, 0.88), shell, x * 0.07, -0.028, 0.036);
        add(new THREE.SphereGeometry(1, 8, 5).scale(0.037, 0.032, 0.016), dark, x * 0.044, 0.026, 0.072);
        add(new THREE.OctahedronGeometry(0.022, 0).scale(1.05, 0.85, 0.42), neon, x * 0.044, 0.026, 0.086);
      }
      add(new THREE.ConeGeometry(0.016, 0.028, 3).scale(1, 1, 0.42), dark, 0, -0.016, 0.078);
      for (let k = 0; k < 4; k++) add(new THREE.BoxGeometry(0.019, 0.03, 0.02), teeth, (k - 1.5) * 0.025, -0.068, 0.056);
      return g;
    },
    anim: (o, t, i, a) => { o.rotation.y = -a + Math.PI / 2 + Math.sin(t * 4 + i) * 0.35; o.rotation.z = Math.sin(t * 7 + i * 2) * 0.14; },
  },
  ufos: {
    n: 3, make: (i) => {
      const g = new THREE.Group(), metal = new THREE.MeshStandardMaterial({ color: 0xb8c4d6, emissive: 0x334455, emissiveIntensity: 0.58, roughness: 0.25, metalness: 0.78 });
      const bm = (hex, k = 1.65) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), toneMapped: false });
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.085, 0.055, 16), metal);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.082, 14, 8, 0, TAU, 0, Math.PI / 2), bm(i % 2 ? 0x19e3ff : 0x5dff7a, 1.45)); dome.position.y = 0.026;
      const beam = new THREE.Mesh(new THREE.ConeGeometry(0.135, 0.26, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0x7affc8, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); beam.position.y = -0.155;
      const lights = [];
      for (let k = 0; k < 6; k++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.019, 6, 6), bm(0xffe066, 1.8)); const an = k / 6 * TAU; l.position.set(Math.cos(an) * 0.165, 0, Math.sin(an) * 0.165); g.add(l); lights.push(l); }
      g.add(disc, dome, beam); g.userData = { lights, beam }; return g;
    },
    anim: (o, t, i) => { o.rotation.y = t * 2.4; o.rotation.z = Math.sin(t * 5 + i) * 0.14; const L = o.userData.lights; for (let k = 0; k < 6; k++) L[k].scale.setScalar(((Math.floor(t * 8) + k) % 2) ? 1.3 : 0.5); o.userData.beam.scale.set(1 + Math.sin(t * 12 + i) * 0.12, 1, 1 + Math.sin(t * 12 + i) * 0.12); },
  },
  swords: {
    n: 3, make: () => {
      // Crossed twin medieval steel & gold swords matching the ⚔️ Locker card!
      const g = new THREE.Group();
      const silver = new THREE.MeshStandardMaterial({ color: 0xe6f0ff, emissive: 0x9ec5ff, emissiveIntensity: 0.42, roughness: 0.22, metalness: 0.72, flatShading: true });
      const spine = mat(0x7c93b8, 0.35), gold = mat(0xf5c038, 0.7), gripM = mat(0x5c361e, 0.35);
      const oneSword = (tilt) => {
        const sw = new THREE.Group();
        const s = new THREE.Shape(); s.moveTo(-0.022, -0.05); s.lineTo(-0.022, 0.125); s.lineTo(0, 0.178); s.lineTo(0.022, 0.125); s.lineTo(0.022, -0.05); s.closePath();
        const bl = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: false }), silver); bl.position.z = -0.007;
        const rid = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.17, 0.018), spine); rid.position.y = 0.04;
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.022, 0.024), gold); guard.position.y = -0.052;
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.058, 8), gripM); grip.position.y = -0.092;
        const pom = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), gold); pom.position.y = -0.128;
        sw.add(bl, rid, guard, grip, pom);
        sw.rotation.z = tilt;
        sw.position.z = tilt > 0 ? 0.01 : -0.01;
        return sw;
      };
      g.add(oneSword(0.62), oneSword(-0.62));
      return g;
    },
    anim: (o, t, i, a) => { o.rotation.y = -a + Math.PI / 2 + Math.sin(t * 4.5 + i) * 0.35; o.rotation.z = Math.sin(t * 6 + i * 2) * 0.14; },
  },
};

function disposeStunGroup(group) {
  const shared = new Set([heartGeo, starGeo, boltGeo, flameOutGeo, flameInGeo].filter(Boolean));
  const geos = new Set(), mats = new Set();
  group.traverse((o) => {
    if (o.geometry && !shared.has(o.geometry)) geos.add(o.geometry);
    if (o.material) {
      if (Array.isArray(o.material)) o.material.forEach((m) => m && mats.add(m));
      else mats.add(o.material);
    }
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
}

// Mythic 8-Planet Solar System orbiting the hero like the Sun!
function makeSolarSystemStun(headY) {
  const group = new THREE.Group();
  const y0 = headY - 0.14;
  // Subtle silver-starlight orbital tracks wrapping around the hero's head
  for (const rad of [0.74, 1.04, 1.34]) {
    const tr = new THREE.Mesh(
      new THREE.TorusGeometry(rad, 0.008, 6, 56).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.18, depthWrite: false, toneMapped: false })
    );
    tr.position.y = y0; group.add(tr);
  }
  const mkBand = (r, c1, c2, c3, em = 0.5) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat(c1, em)));
    const b1 = new THREE.Mesh(new THREE.TorusGeometry(r * 0.94, r * 0.14, 6, 22).rotateX(Math.PI / 2), mat(c2, em)); b1.position.y = r * 0.28;
    const b2 = new THREE.Mesh(new THREE.TorusGeometry(r * 0.98, r * 0.15, 6, 22).rotateX(Math.PI / 2), mat(c3, em)); b2.position.y = -r * 0.16;
    g.add(b1, b2); return g;
  };
  const mkEarth = (r) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat(0x2196f3, 0.62)));
    const land = mat(0x2dd46f, 0.56);
    for (const [x, y, z, s] of [[0.6, 0.3, 0.6, 0.45], [-0.5, 0.1, 0.7, 0.4], [0.2, -0.4, -0.7, 0.48], [-0.6, 0.4, -0.4, 0.36]]) {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r * s, 0), land);
      m.position.set(x, y, z).normalize().multiplyScalar(r * 0.86); g.add(m);
    }
    const moon = new THREE.Mesh(new THREE.SphereGeometry(r * 0.28, 8, 6), mat(0xe2e8f0, 0.65));
    moon.position.set(r * 1.85, r * 0.25, 0); g.add(moon); g.userData.moon = moon;
    return g;
  };
  const mkRinged = (r, col, ringCol, ringIn, ringOut, tiltX, tiltZ) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat(col, 0.52)));
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(ringIn, ringOut, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(ringCol).multiplyScalar(1.15), side: THREE.DoubleSide, transparent: true, opacity: 0.84, toneMapped: false })
    );
    ring.rotation.set(tiltX, 0, tiltZ); g.add(ring); return g;
  };
  const PLANETS = [
    { mesh: new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), mat(0x9ca3af, 0.48)), rad: 0.68, sp: 5.0, ph: 0.2, dy: 0.10, tilt: 0.16 },  // Mercury
    { mesh: mkBand(0.070, 0xc4956a, 0xd9b894, 0xa3744c, 0.40),                           rad: 0.78, sp: 4.2, ph: 1.5, dy: -0.06, tilt: -0.12 }, // Venus (creamy-tan clouds, never sun-like)
    { mesh: mkEarth(0.082),                                                               rad: 0.88, sp: 3.6, ph: 2.8, dy: 0.05, tilt: 0.10 },   // Earth + Moon
    { mesh: new THREE.Mesh(new THREE.SphereGeometry(0.066, 12, 8), mat(0xd94b28, 0.58)), rad: 0.98, sp: 3.0, ph: 4.1, dy: -0.08, tilt: -0.14 }, // Mars
    { mesh: mkBand(0.126, 0xd8a878, 0xb85e32, 0xe8d0b0, 0.48),                           rad: 1.12, sp: 2.3, ph: 0.9, dy: 0.07, tilt: 0.08 },   // Jupiter
    { mesh: mkRinged(0.104, 0xd4b072, 0xe8d5b0, 0.142, 0.23, 0.42, 0.25),                rad: 1.26, sp: 1.8, ph: 3.7, dy: -0.05, tilt: -0.10 }, // Saturn
    { mesh: mkRinged(0.086, 0x7aefff, 0xc8fbff, 0.118, 0.145, 1.38, 0.2),                rad: 1.36, sp: 1.5, ph: 5.2, dy: 0.10, tilt: 0.12 },   // Uranus
    { mesh: new THREE.Mesh(new THREE.SphereGeometry(0.084, 12, 10), mat(0x2d64ff, 0.68)), rad: 1.44, sp: 1.2, ph: 2.1, dy: -0.07, tilt: -0.10 }, // Neptune
  ];
  for (const p of PLANETS) group.add(p.mesh);
  return {
    group,
    update(t) {
      for (const p of PLANETS) {
        const a = t * p.sp + p.ph;
        p.mesh.position.set(Math.cos(a) * p.rad, y0 + p.dy + Math.sin(a) * p.rad * p.tilt, Math.sin(a) * p.rad);
        p.mesh.rotation.y = t * (1.8 + p.sp * 0.25);
        if (p.mesh.userData.moon) {
          const ma = t * 9.5;
          p.mesh.userData.moon.position.set(Math.cos(ma) * 0.15, 0.025, Math.sin(ma) * 0.15);
        }
      }
    },
    dispose() { disposeStunGroup(group); },
  };
}

// returns { group, update(t) }; the group sits at the hero's feet and the objects circle at headY inside a subtle glowing halo ring (matching the Locker art!)
export function makeStun(id, headY = 2.1) {
  if (id === 'planets') return makeSolarSystemStun(headY);
  const M = MK[id] || MK.stars, group = new THREE.Group(), items = [];
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.68, 0.016, 8, 44).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x5eeeff).multiplyScalar(1.25), transparent: true, opacity: 0.48, depthWrite: false, toneMapped: false })
  );
  halo.position.y = headY + 0.34;
  group.add(halo);
  for (let i = 0; i < M.n; i++) {
    const pivot = new THREE.Group();
    const o = M.make(i);
    pivot.scale.setScalar(1.38);
    pivot.add(o);
    group.add(pivot);
    items.push({ pivot, o });
  }
  return {
    group,
    update(t) {
      halo.rotation.z = Math.sin(t * 3.5) * 0.08;
      items.forEach(({ pivot, o }, i) => {
        const a = t * 5.2 + i * TAU / M.n;
        pivot.position.set(Math.cos(a) * 0.68, headY + 0.34 + Math.sin(t * 9 + i) * 0.07, Math.sin(a) * 0.68);
        M.anim(o, t, i, a);
      });
    },
    dispose() { disposeStunGroup(group); },
  };
}

// ---------------------------------------------------------------- Disc Holder Charms (11 classic low-poly 1–2 color KayKit-style 3D emblems with real light & shadow depth)
export function makeCharm(id, hex = 0x19e3ff, envMap = null, inGame = false) {
  const group = new THREE.Group();
  const rig = new THREE.Group();
  group.add(rig);
  const geos = [], mats = [];
  const hsl = {};
  const boostSat = (col, mul) => {
    const out = col.clone();
    out.getHSL(hsl, THREE.SRGBColorSpace);
    out.setHSL(hsl.h, Math.min(1, hsl.s * mul), hsl.l, THREE.SRGBColorSpace);
    return out;
  };
  const team = inGame ? boostSat(new THREE.Color(hex), 1.8) : new THREE.Color(hex);
  const white = new THREE.Color(0xffffff);
  const light = team.clone().lerp(white, 0.55);
  const deep = team.clone().multiplyScalar(0.55);
  const rimCol = team.clone().lerp(white, 0.35);

  const baseEm = inGame ? 2.40 : 0.24;
  const mat = (color, o = {}) => {
    const raw = new THREE.Color(color);
    const c = inGame ? boostSat(raw, 1.8) : raw;
    const em = o.emissiveIntensity !== undefined ? (inGame ? (o.emissiveIntensity > 0 ? Math.max(o.emissiveIntensity, baseEm * 0.85) : 0) : o.emissiveIntensity) : baseEm;
    const m = new THREE.MeshStandardMaterial({
      color: c, flatShading: true, roughness: inGame ? 0.38 : 0.46, metalness: 0.06,
      emissive: c, envMap, envMapIntensity: inGame ? 0.45 : 0.32, ...o, emissiveIntensity: em,
    });
    if (inGame && em > 0) {
      const prev = m.onBeforeCompile;
      m.onBeforeCompile = (sh, r) => {
        prev?.call(m, sh, r);
        sh.uniforms.uRim = { value: 1.50 };
        sh.uniforms.uRimCol = { value: rimCol };
        sh.fragmentShader = 'uniform float uRim; uniform vec3 uRimCol;\n' + sh.fragmentShader.replace(
          '#include <opaque_fragment>',
          'float rimF = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 2.4);\noutgoingLight += uRimCol * rimF * uRim * 1.8;\n#include <opaque_fragment>'
        );
      };
      m.customProgramCacheKey = () => 'charm-ingame-rim-150';
    }
    mats.push(m); return m;
  };
  const geo = (g) => { geos.push(g); return g; };
  const mesh = (g, m, parent = rig) => {
    const me = new THREE.Mesh(g, m);
    me.castShadow = true; me.receiveShadow = true;
    parent.add(me); return me;
  };

  let update = () => {};

  switch (id) {
    // 1 ─ ARROW
    case 'arrow': {
      const s = new THREE.Shape();
      s.moveTo(-0.09, 0.36); s.lineTo(0.09, 0.36); s.lineTo(0.09, 0.0);
      s.lineTo(0.25, 0.0); s.lineTo(0, -0.36); s.lineTo(-0.25, 0.0);
      s.lineTo(-0.09, 0.0); s.closePath();
      const g = geo(new THREE.ExtrudeGeometry(s, {
        depth: 0.14, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelSegments: 1,
      }));
      g.center();
      mesh(g, mat(team));
      update = (t) => { rig.rotation.y = t * 1.4; rig.position.y = Math.sin(t * 2.2) * 0.04; };
      break;
    }

    // 2 ─ CROWN (classic simple 1-piece low-poly 5-point crown, no pearls/rims/ornamentation)
    case 'crown': {
      const N = 5, segs = N * 2, rBot = 0.25, rMid = 0.30, rTop = 0.33, yBot = -0.22, yVal = 0.02, yPeak = 0.25, thick = 0.055;
      const pos = [];
      const ringPts = (r, y) => Array.from({ length: segs }, (_, i) => {
        const a = (i / segs) * TAU;
        return [Math.cos(a) * r, y, Math.sin(a) * r];
      });
      const oBot = ringPts(rBot, yBot);
      const iBot = ringPts(rBot - thick, yBot);
      const oTop = Array.from({ length: segs }, (_, i) => {
        const a = (i / segs) * TAU, pk = i % 2 === 0;
        const r = pk ? rTop : rMid, y = pk ? yPeak : yVal;
        return [Math.cos(a) * r, y, Math.sin(a) * r];
      });
      const iTop = Array.from({ length: segs }, (_, i) => {
        const a = (i / segs) * TAU, pk = i % 2 === 0;
        const r = (pk ? rTop : rMid) - thick, y = pk ? yPeak : yVal;
        return [Math.cos(a) * r, y, Math.sin(a) * r];
      });
      const tri = (a, b, c) => { pos.push(...a, ...b, ...c); };
      const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
      const botC = [0, yBot, 0], botCi = [0, yBot + 0.04, 0];
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % segs;
        quad(oBot[i], oBot[j], oTop[j], oTop[i]); // outer faceted crown wall
        quad(iBot[j], iBot[i], iTop[i], iTop[j]); // inner wall
        quad(oTop[i], oTop[j], iTop[j], iTop[i]); // crisp beveled top rim
        quad(oBot[j], oBot[i], iBot[i], iBot[j]); // bottom thickness
        tri(botC, oBot[i], oBot[j]);              // sealed underside
        tri(botCi, iBot[j], iBot[i]);             // clean solid interior floor
      }
      const g = geo(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      mesh(g, mat(team, { roughness: 0.44, metalness: 0.10, side: THREE.DoubleSide }));
      update = (t) => { rig.rotation.y = t * 0.9; rig.position.y = Math.sin(t * 2) * 0.03; };
      break;
    }

    // 3 ─ EARTH (reference-grade low-poly faceted bright-team ocean + crisp raised dark-team extruded continent slabs!)
    case 'earth': {
      const tiltG = new THREE.Group(); tiltG.rotation.z = 0.36; rig.add(tiltG);
      const spin = new THREE.Group(); tiltG.add(spin);
      const R = 0.345;
      // Bold low-poly faceted ocean sphere (bright team color)
      const oceanCol = team.clone().lerp(white, 0.24);
      const landCol = team.clone().multiplyScalar(0.36);
      mesh(geo(new THREE.IcosahedronGeometry(R, 2)), mat(oceanCol, { roughness: 0.40, metalness: 0.06, emissiveIntensity: 0.12 }), spin);
      const landM = mat(landCol, { roughness: 0.56, metalness: 0.06, emissiveIntensity: 0.05, side: THREE.DoubleSide });

      const toV = (lat, lon, r) => {
        const la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
        return new THREE.Vector3(Math.cos(la) * Math.sin(lo) * r, Math.sin(la) * r, Math.cos(la) * Math.cos(lo) * r);
      };
      // Extrude exact concave continent polygon cleanly onto the sphere with crisp raised cliff walls!
      const addSlab = (coords, rOut = R + 0.032) => {
        const contour = coords.map(([la, lo]) => new THREE.Vector2(lo, la));
        // Ensure CCW winding in (lon, lat) so outward sphere normals face cleanly out
        if (THREE.ShapeUtils.isClockWise(contour)) contour.reverse();
        const tris = THREE.ShapeUtils.triangulateShape(contour, []);
        // Insert an interior centroid subdiv helper for big spans so continent caps hug sphere curvature cleanly
        const top = contour.map((p) => toV(p.y, p.x, rOut));
        const bot = contour.map((p) => toV(p.y, p.x, R - 0.012));
        const pos = [];
        const pushTri = (a, b, c) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        for (const [i0, i1, i2] of tris) {
          const a = top[i0], b = top[i1], c = top[i2];
          // Subdivide long triangles once onto the sphere so large continents stay rounded instead of cutting flat chords
          if (a.distanceTo(b) > 0.16 || b.distanceTo(c) > 0.16 || c.distanceTo(a) > 0.16) {
            const ab = a.clone().add(b).normalize().multiplyScalar(rOut);
            const bc = b.clone().add(c).normalize().multiplyScalar(rOut);
            const ca = c.clone().add(a).normalize().multiplyScalar(rOut);
            pushTri(a, ab, ca); pushTri(ab, b, bc); pushTri(ca, bc, c); pushTri(ab, bc, ca);
          } else {
            pushTri(a, b, c);
          }
        }
        // Crisp raised vertical coastline cliff skirts all the way around each continent
        const n = contour.length;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          pushTri(top[i], bot[i], bot[j]);
          pushTri(top[i], bot[j], top[j]);
        }
        const g = geo(new THREE.BufferGeometry());
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.computeVertexNormals();
        mesh(g, landM, spin);
      };

      // North & Central America
      addSlab([[69,-162],[70,-134],[63,-92],[58,-64],[46,-62],[38,-75],[29,-81],[25,-81],[28,-89],[24,-97],[16,-92],[10,-83],[8,-78],[14,-89],[21,-105],[32,-117],[46,-124],[58,-138]]);
      // Caribbean island
      addSlab([[23,-84],[21,-75],[19,-77],[21,-83]], R + 0.028);
      // Greenland
      addSlab([[81,-46],[77,-18],[61,-42],[67,-54]]);
      // South America
      addSlab([[11,-74],[10,-62],[2,-50],[-6,-35],[-22,-42],[-38,-57],[-54,-69],[-48,-75],[-18,-71],[-4,-81]]);
      // Africa
      addSlab([[35,-6],[37,10],[31,32],[12,50],[-12,41],[-35,20],[-20,12],[4,9],[5,-9],[16,-17]]);
      // Europe
      addSlab([[37,-9],[43,-9],[49,-2],[55,8],[61,5],[70,24],[67,44],[50,42],[44,28],[38,23],[44,12],[43,4]]);
      // UK
      addSlab([[58,-5],[58,1],[51,1],[51,-5]], R + 0.028);
      // Asia
      addSlab([[67,44],[72,110],[65,168],[50,141],[35,129],[22,114],[9,104],[18,95],[22,88],[8,77],[25,66],[13,44],[29,34],[42,42]]);
      // Australia
      addSlab([[-12,130],[-16,146],[-37,149],[-35,116],[-21,114]]);
      // Antarctica cap
      addSlab([[-72,-160],[-72,-80],[-72,0],[-72,80],[-72,160]], R + 0.028);

      // Start facing the classic Americas + Atlantic + Africa view (just like the reference image!)
      spin.rotation.y = 0.92;
      update = (t) => { spin.rotation.y = 0.92 + t * 0.78; rig.position.y = Math.sin(t * 1.8) * 0.03; };
      break;
    }

    // 4 ─ SIMS DIAMOND (Plumbob)
    case 'diamond': {
      const pts = [
        new THREE.Vector2(0, -0.38), new THREE.Vector2(0.19, -0.02),
        new THREE.Vector2(0.19, 0.02), new THREE.Vector2(0, 0.38),
      ];
      mesh(geo(new THREE.LatheGeometry(pts, 6)), mat(team, { roughness: 0.24, metalness: 0.14, emissiveIntensity: 0.12, side: THREE.DoubleSide }));
      update = (t) => { rig.rotation.y = t * 1.6; rig.position.y = Math.sin(t * 2.2) * 0.04; };
      break;
    }

    // 5 ─ MAP PIN
    case 'mappin': {
      const cy = 0.12, r = 0.2, tipY = -0.36;
      const c = Math.acos(r / (cy - tipY));
      const s = new THREE.Shape();
      s.moveTo(0, tipY);
      s.lineTo(Math.cos(-Math.PI / 2 + c) * r, cy + Math.sin(-Math.PI / 2 + c) * r);
      s.absarc(0, cy, r, -Math.PI / 2 + c, 1.5 * Math.PI - c, false);
      s.closePath();
      const g = geo(new THREE.ExtrudeGeometry(s, {
        depth: 0.12, curveSegments: 16, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 3,
      }));
      g.translate(0, 0.02, -0.06);
      mesh(g, mat(team));
      const dotG = geo(new THREE.CylinderGeometry(0.085, 0.085, 0.03, 14));
      const dotM = mat(0xfafafa, { emissiveIntensity: 0.12 });
      for (const sgn of [1, -1]) {
        const d = mesh(dotG, dotM);
        d.rotation.x = Math.PI / 2; d.position.set(0, cy + 0.02, sgn * 0.11);
      }
      update = (t) => { rig.rotation.y = t * 1.3; rig.position.y = Math.sin(t * 2.4) * 0.04; };
      break;
    }

    // 6 ─ PLUNGER (fully team blue/orange mono-color shades!)
    case 'plunger': {
      const tiltG = new THREE.Group(); tiltG.rotation.z = 0.24; rig.add(tiltG);
      const cupPts = [
        [0, -0.12], [0.10, -0.15], [0.16, -0.22], [0.175, -0.30],
        [0.21, -0.325], [0.245, -0.30], [0.235, -0.24], [0.195, -0.15], [0.115, -0.08], [0, -0.055],
      ].map(([x, y]) => new THREE.Vector2(x, y));
      mesh(geo(new THREE.LatheGeometry(cupPts, 10)), mat(team, { roughness: 0.46, side: THREE.DoubleSide }), tiltG);
      const handleM = mat(team.clone().lerp(white, 0.34), { roughness: 0.56 });
      const collar = mesh(geo(new THREE.CylinderGeometry(0.068, 0.08, 0.06, 8)), mat(deep, { roughness: 0.5 }), tiltG);
      collar.position.y = -0.05;
      const handle = mesh(geo(new THREE.CylinderGeometry(0.042, 0.048, 0.46, 7)), handleM, tiltG);
      handle.position.y = 0.19;
      const cap = mesh(geo(new THREE.SphereGeometry(0.042, 7, 4, 0, TAU, 0, Math.PI / 2)), handleM, tiltG);
      cap.position.y = 0.42;
      tiltG.position.y = -0.05;
      update = (t) => { rig.rotation.y = t * 1.1; rig.position.y = Math.sin(t * 2) * 0.035; };
      break;
    }

    // 7 ─ CACTUS
    case 'cactus': {
      const green = mat(team);
      const pot = mesh(geo(new THREE.CylinderGeometry(0.16, 0.12, 0.14, 8)), mat(deep, { roughness: 0.7 }));
      pot.position.y = -0.30;
      const potRim = mesh(geo(new THREE.TorusGeometry(0.16, 0.025, 4, 8)), pot.material);
      potRim.rotation.x = Math.PI / 2; potRim.position.y = -0.23;
      const trunk = mesh(geo(new THREE.CylinderGeometry(0.1, 0.11, 0.5, 7)), green);
      trunk.position.y = 0.0;
      const domeG = geo(new THREE.SphereGeometry(0.1, 7, 4, 0, TAU, 0, Math.PI / 2));
      mesh(domeG, green).position.y = 0.25;
      const armR = 0.06;
      const elbowG = geo(new THREE.SphereGeometry(armR, 7, 5));
      const tipDomeG = geo(new THREE.SphereGeometry(armR, 7, 3, 0, TAU, 0, Math.PI / 2));
      const arm = (side, y, len, up) => {
        const h = mesh(geo(new THREE.CylinderGeometry(armR, armR, len, 7)), green);
        h.rotation.z = Math.PI / 2; h.position.set(side * (0.09 + len / 2), y, 0);
        mesh(elbowG, green).position.set(side * (0.09 + len), y, 0);
        const v = mesh(geo(new THREE.CylinderGeometry(armR, armR, up, 7)), green);
        v.position.set(side * (0.09 + len), y + up / 2, 0);
        mesh(tipDomeG, green).position.set(side * (0.09 + len), y + up, 0);
      };
      arm(-1, 0.03, 0.14, 0.19);
      arm(1, -0.07, 0.12, 0.16);
      update = (t) => { rig.rotation.y = t * 1.0; rig.position.y = Math.sin(t * 2) * 0.03; };
      break;
    }

    // 8 ─ HEART
    case 'heart': {
      const s = new THREE.Shape();
      s.moveTo(0, -0.25);
      s.bezierCurveTo(-0.06, -0.17, -0.26, -0.06, -0.26, 0.08);
      s.bezierCurveTo(-0.26, 0.20, -0.19, 0.25, -0.13, 0.25);
      s.bezierCurveTo(-0.06, 0.25, -0.01, 0.20, 0, 0.14);
      s.bezierCurveTo(0.01, 0.20, 0.06, 0.25, 0.13, 0.25);
      s.bezierCurveTo(0.19, 0.25, 0.26, 0.20, 0.26, 0.08);
      s.bezierCurveTo(0.26, -0.06, 0.06, -0.17, 0, -0.25);
      const g = geo(new THREE.ExtrudeGeometry(s, {
        depth: 0.08, curveSegments: 8, bevelEnabled: true, bevelThickness: 0.11, bevelSize: 0.09, bevelSegments: 2,
      }));
      g.center();
      mesh(g, mat(team));
      update = (t) => {
        rig.rotation.y = t * 1.1;
        const ph = (t * 1.3) % 1;
        const beat = Math.exp(-ph * 9) * 0.08 + Math.exp(-Math.max(0, ph - 0.18) * 9) * (ph > 0.18 ? 0.05 : 0);
        rig.scale.setScalar(1 + beat);
        rig.position.y = Math.sin(t * 1.8) * 0.03;
      };
      break;
    }

    // 9 ─ SPARKLING STAR (rotates smoothly while 6 crisp white sparkles twinkle!)
    case 'star': {
      const R = 0.38, r = 0.16, D = 0.15, ring = [];
      for (let i = 0; i < 10; i++) {
        const a = Math.PI / 2 + (i / 10) * TAU, rr = i % 2 ? r : R;
        ring.push([Math.cos(a) * rr, Math.sin(a) * rr]);
      }
      const pos = [];
      for (let i = 0; i < 10; i++) {
        const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % 10];
        pos.push(0, 0, D, ax, ay, 0, bx, by, 0);
        pos.push(0, 0, -D, bx, by, 0, ax, ay, 0);
      }
      const g = geo(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      const starSpin = new THREE.Group(); rig.add(starSpin);
      mesh(g, mat(team), starSpin);
      const spM = mat(0xffffff, { emissiveIntensity: 0.65, roughness: 0.3 });
      const spG = geo(new THREE.OctahedronGeometry(0.045, 0));
      const sparkles = [];
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 2 + Math.PI / 5 + (i / 6) * TAU;
        const sp = new THREE.Group();
        sp.position.set(Math.cos(a) * 0.37, Math.sin(a) * 0.37, 0.05);
        const v = mesh(spG, spM, sp); v.scale.set(0.45, 1.9, 0.45);
        const h = mesh(spG, spM, sp); h.scale.set(1.9, 0.45, 0.45);
        v.castShadow = h.castShadow = false;
        rig.add(sp); sparkles.push(sp);
      }
      update = (t) => {
        starSpin.rotation.y = t * 1.15;
        rig.position.y = Math.sin(t * 1.8) * 0.03;
        sparkles.forEach((sp, i) => {
          const k = Math.max(0, Math.sin(t * 2.6 + i * 1.7));
          const s = Math.pow(k, 2) * (1 + 0.25 * Math.sin(t * 12 + i));
          sp.scale.setScalar(Math.max(0.001, s));
          sp.rotation.z = Math.sin(t + i) * 0.3;
        });
      };
      break;
    }

    // 10 ─ DIALED-IN SLEEK ROTATING FLAME + REAL RISING FLAME EMBER SPARKS!
    case 'fire': {
      const outer = new THREE.Shape();
      outer.moveTo(0, -0.36);
      outer.bezierCurveTo(0.19, -0.36, 0.25, -0.20, 0.23, -0.06);
      outer.bezierCurveTo(0.25, 0.04, 0.24, 0.12, 0.19, 0.19);
      outer.quadraticCurveTo(0.14, 0.08, 0.08, 0.06);
      outer.bezierCurveTo(0.12, 0.17, 0.06, 0.29, -0.05, 0.39);
      outer.bezierCurveTo(-0.06, 0.28, -0.13, 0.18, -0.12, 0.04);
      outer.quadraticCurveTo(-0.16, 0.07, -0.22, 0.10);
      outer.bezierCurveTo(-0.27, -0.06, -0.20, -0.36, 0, -0.36);
      const inner = new THREE.Shape();
      inner.moveTo(0, -0.29);
      inner.bezierCurveTo(0.12, -0.29, 0.14, -0.14, 0.09, -0.03);
      inner.bezierCurveTo(0.05, 0.05, 0.04, 0.10, 0.01, 0.17);
      inner.bezierCurveTo(-0.02, 0.07, -0.07, 0.02, -0.10, -0.06);
      inner.bezierCurveTo(-0.13, -0.20, -0.09, -0.29, 0, -0.29);

      // Sleeker, sharper tapered bevels (less chunky/blobby!)
      const sleek = (shape, depth, bt, bs) => {
        const g = geo(new THREE.ExtrudeGeometry(shape, {
          depth, bevelEnabled: true, bevelThickness: bt, bevelSize: bs,
          bevelSegments: 2, curveSegments: 9, steps: 1,
        }));
        g.translate(0, 0, -depth / 2);
        g.scale(0.84, 0.92, 0.72);
        g.translate(0, -0.04, 0);
        return g;
      };
      const outerG = sleek(outer, 0.042, 0.046, 0.022);
      const innerG = sleek(inner, 0.092, 0.030, 0.012);

      const hot = team.clone().lerp(white, 0.72);
      const outerM = mat(team, { emissiveIntensity: 0.24, roughness: 0.46 });
      const innerM = mat(hot, { emissiveIntensity: 0.72, roughness: 0.36 });

      const flame = new THREE.Group(); rig.add(flame);
      const outerMesh = mesh(outerG, outerM, flame);
      const innerMesh = mesh(innerG, innerM, flame);
      innerMesh.castShadow = false;

      const prep = (g) => ({ pos: g.attributes.position, base: g.attributes.position.array.slice() });
      const layers = [prep(outerG), prep(innerG)];
      const Y0 = -0.37, YH = 0.72;
      const deform = (L, t) => {
        const a = L.pos.array, b = L.base;
        for (let i = 0; i < a.length; i += 3) {
          const x = b[i], y = b[i + 1], z = b[i + 2];
          let k = (y - Y0) / YH; k = k < 0 ? 0 : k > 1 ? 1 : k; k = k * k;
          const sway = Math.sin(t * 3.6 - y * 7.5) * 0.055 + Math.sin(t * 6.4 + y * 3.2) * 0.016;
          const stretch = 1 + k * (Math.sin(t * 4.8) * 0.065 + Math.sin(t * 8.1) * 0.025);
          const breathe = 1 + Math.sin(t * 2.9 + y * 2.0) * 0.03 * (1 - k);
          a[i] = x * breathe + k * sway;
          a[i + 1] = Y0 + (y - Y0) * stretch;
          a[i + 2] = z * breathe + k * Math.sin(t * 2.7 - y * 5.5) * 0.02;
        }
        L.pos.needsUpdate = true;
      };

      // 10 tiny hot rising flame sparks (slender embers curling upward on warm air currents & flickering out!)
      const emberG = geo(new THREE.OctahedronGeometry(0.015, 0));
      emberG.scale(0.65, 1.85, 0.65);
      const sparkM1 = mat(hot, { emissiveIntensity: 1.25, roughness: 0.25 });
      const sparkM2 = mat(team, { emissiveIntensity: 0.95, roughness: 0.3 });
      const sparks = Array.from({ length: 10 }, (_, i) => {
        const s = mesh(emberG, i % 3 === 0 ? sparkM2 : sparkM1, rig);
        s.castShadow = false;
        return {
          s,
          off: i / 10,
          speed: 0.68 + (i % 4) * 0.14,
          rad: 0.03 + (i % 5) * 0.032,
          ang0: (i / 10) * TAU + (i % 2) * 0.6,
          drift: (i % 2 ? 1 : -1) * (0.04 + (i % 3) * 0.025),
          flick: 14 + (i % 5) * 4,
        };
      });

      update = (t) => {
        deform(layers[0], t);
        deform(layers[1], t * 1.15 + 0.4);
        innerM.emissiveIntensity = 0.72 + Math.sin(t * 9.5) * 0.16 + Math.sin(t * 14.2) * 0.1;
        innerMesh.scale.set(1 + Math.sin(t * 8.3) * 0.03, 1 + Math.sin(t * 6.1) * 0.05, 1);
        outerMesh.scale.set(1, 1, 1);
        flame.rotation.y = t * 1.05; // smooth flame rotation!
        rig.position.y = Math.sin(t * 2.0) * 0.025;
        for (const p of sparks) {
          const u = (t * p.speed + p.off) % 1;
          const swirlA = p.ang0 + u * 2.6 + Math.sin(t * 3 + p.off * 9) * 0.5;
          const r = p.rad * (0.45 + u * 1.35);
          p.s.position.set(
            Math.cos(swirlA) * r + Math.sin(u * TAU + p.ang0) * p.drift,
            0.12 + u * 0.46,
            Math.sin(swirlA) * r,
          );
          const env = Math.sin(Math.min(u * 5, 1) * Math.PI * 0.5) * Math.pow(1 - u, 0.75);
          const flick = 0.75 + 0.25 * Math.sin(t * p.flick + p.off * 12);
          const sc = Math.max(0.0001, env * flick);
          p.s.scale.set(sc * 0.9, sc * (1.2 + (1 - u) * 0.5), sc * 0.9);
          p.s.rotation.set(0.2 * Math.sin(t * 5 + p.off * 7), swirlA, p.drift * 2.5);
        }
      };
      break;
    }

    // 11 ─ ICONIC 💩 POO EMOJI (360° plump rounded soft-serve coils — zero flat back, smooth curved friendly smile, 7 playful random expressions!)
    case 'poo': {
      const pooM = mat(team, { flatShading: false, roughness: 0.38, metalness: 0.04 });
      const body = new THREE.Group(); rig.add(body);
      // Full 360° rounded bottom coil first (u: 0..0.34 stays flat at base level so front, sides & BACK are 100% plump & rounded!), then spirals up smoothly into a cozy Hershey-kiss peak!
      const steps = 84, radial = 16;
      const spine = [];
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const ang = u * TAU * 3.15 - Math.PI * 0.5;
        // Full first turn stays wide & grounded; upper turns taper smoothly into the centered top peak
        const rise = Math.max(0, (u - 0.28) / 0.72);
        const envR = u < 0.28
          ? 0.225
          : rise < 0.86
            ? 0.225 * Math.pow(1 - rise / 0.90, 0.78)
            : 0.012 * Math.sin(((rise - 0.86) / 0.14) * Math.PI);
        const y = -0.175 + Math.pow(rise, 0.96) * 0.42 + (rise > 0.84 ? Math.pow((rise - 0.84) / 0.16, 1.3) * 0.045 : 0);
        const x = Math.cos(ang) * envR + (rise > 0.84 ? ((rise - 0.84) / 0.16) * 0.025 : 0);
        const z = Math.sin(ang) * envR;
        spine.push(new THREE.Vector3(x, y, z));
      }
      const curve = new THREE.CatmullRomCurve3(spine);
      const frames = curve.computeFrenetFrames(steps, false);
      const verts = [], idx = [];
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const rise = Math.max(0, (u - 0.28) / 0.72);
        const pt = curve.getPointAt(u);
        const rad = u < 0.04 ? 0.132 * (0.55 + 0.45 * (u / 0.04))
          : rise > 0.78 ? Math.max(0.010, 0.122 * Math.pow(1 - (rise - 0.78) / 0.22, 0.85))
          : 0.138 - rise * 0.022;
        const N = frames.normals[i], B = frames.binormals[i];
        for (let j = 0; j <= radial; j++) {
          const a = (j / radial) * TAU, ca = Math.cos(a), sa = Math.sin(a);
          const vx = pt.x + (N.x * ca + B.x * sa) * rad;
          let vy = pt.y + (N.y * ca + B.y * sa) * rad * 0.82;
          // Softly flatten ONLY the very bottom contact patch while preserving full rounded outer sides 360°!
          if (vy < -0.255) vy = -0.255 + (vy + 0.255) * 0.22;
          const vz = pt.z + (N.z * ca + B.z * sa) * rad;
          verts.push(vx, vy, vz);
        }
      }
      const stride = radial + 1;
      for (let i = 0; i < steps; i++) {
        for (let j = 0; j < radial; j++) {
          const a = i * stride + j, b = a + 1, c = (i + 1) * stride + j + 1, d = (i + 1) * stride + j;
          idx.push(a, b, c, a, c, d);
        }
      }
      const swirlG = geo(new THREE.BufferGeometry());
      swirlG.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      swirlG.setIndex(idx);
      swirlG.computeVertexNormals();
      mesh(swirlG, pooM, body);
      // Tucked inner filler cone (strictly smaller than outer coils so it NEVER pokes through the back!)
      const fill = mesh(geo(new THREE.ConeGeometry(0.21, 0.44, 16)), pooM, body);
      fill.position.y = -0.02;

      // Huge adorable glossy oval white eyes + big dark pupils + bright white specular catchlights!
      const eyeM = mat(0xffffff, { flatShading: false, emissiveIntensity: 0.18, roughness: 0.22 });
      const pupM = mat(0x11141e, { flatShading: false, emissiveIntensity: 0.0, roughness: 0.14, metalness: 0.08 });
      const glintM = mat(0xffffff, { flatShading: false, emissiveIntensity: 0.85, roughness: 0.1 });
      const eyeG = geo(new THREE.SphereGeometry(0.090, 14, 10));
      const pupG = geo(new THREE.SphereGeometry(0.054, 12, 9));
      const glintG = geo(new THREE.SphereGeometry(0.017, 8, 6));
      const eyes = [];
      for (const sx of [-1, 1]) {
        const ep = new THREE.Group();
        ep.position.set(sx * 0.114, 0.015, 0.275);
        ep.rotation.y = sx * 0.22;
        const wMesh = mesh(eyeG, eyeM, ep);
        wMesh.scale.set(0.92, 1.12, 0.48);
        const pupGrp = new THREE.Group();
        pupGrp.position.set(0, 0, 0.030);
        const pMesh = mesh(pupG, pupM, pupGrp);
        pMesh.scale.set(0.95, 1.08, 0.52);
        const g1 = mesh(glintG, glintM, pupGrp);
        g1.position.set(-0.019, 0.024, 0.023); g1.castShadow = false;
        const g2 = mesh(glintG, glintM, pupGrp);
        g2.position.set(0.015, -0.018, 0.023); g2.scale.setScalar(0.55); g2.castShadow = false;
        ep.add(pupGrp);
        body.add(ep);
        eyes.push({ ep, pupGrp, pMesh, sx });
      }

      // Friendly curved crescent smile hugging the rounded front coil cleanly (zero clipping, zero protruding corners!)
      const mouthGrp = new THREE.Group();
      mouthGrp.position.set(0, -0.145, 0);
      const smCurve = new THREE.CatmullRomCurve3(
        Array.from({ length: 9 }, (_, i) => {
          const u = (i / 8) * 2 - 1; // -1 .. +1
          const a = u * 0.34;
          const rM = 0.358;
          return new THREE.Vector3(Math.sin(a) * rM, (u * u - 1) * 0.048, Math.cos(a) * rM);
        }),
      );
      const smileMesh = mesh(geo(new THREE.TubeGeometry(smCurve, 16, 0.020, 8, false)), eyeM, mouthGrp);
      smileMesh.castShadow = false;
      // Rounded end caps on both smile corners for extra warmth!
      const capG = geo(new THREE.SphereGeometry(0.020, 8, 6));
      for (const endU of [0, 1]) {
        const pt = smCurve.getPointAt(endU);
        const c = mesh(capG, eyeM, mouthGrp); c.position.copy(pt); c.castShadow = false;
      }
      body.add(mouthGrp);
      body.position.y = 0.02;

      // Playful randomized expression state machine:
      // blink, doubleBlink, winkL, winkR, curious, wide, happySquint, sideEye!
      const EXPRS = ['blink', 'doubleBlink', 'winkL', 'curious', 'wide', 'happySquint', 'sideEye', 'winkR'];
      const st = { cur: 'idle', start: 0, dur: 0.2, nextAt: 1.6, idx: (Math.random() * EXPRS.length) | 0 };
      const pickNext = (t) => {
        st.idx = (st.idx + 1 + ((Math.random() * 3) | 0)) % EXPRS.length;
        st.cur = EXPRS[st.idx];
        st.start = t;
        st.dur = st.cur === 'blink' ? 0.18
          : st.cur === 'doubleBlink' ? 0.42
          : st.cur === 'winkL' || st.cur === 'winkR' ? 0.72
          : st.cur === 'wide' ? 1.15
          : st.cur === 'happySquint' ? 1.05
          : 1.45;
        st.nextAt = t + st.dur + 1.4 + Math.random() * 1.9;
      };

      update = (t) => {
        rig.rotation.y = t * 0.92;
        rig.position.y = Math.sin(t * 2.1) * 0.04;
        if (t >= st.nextAt) pickNext(t);
        const age = t - st.start;
        const active = st.cur !== 'idle' && age >= 0 && age <= st.dur;
        const u = active ? age / st.dur : 0;
        const env = active ? Math.sin(u * Math.PI) : 0;

        let lSy = 1, rSy = 1, lSx = 1, rSx = 1;
        let pDx = 0, pDy = 0, pSc = 1;
        let mSx = 1, mSy = 1;

        if (active) {
          if (st.cur === 'blink') {
            lSy = rSy = Math.max(0.07, 1 - env * 0.94);
          } else if (st.cur === 'doubleBlink') {
            const b1 = u < 0.44 ? Math.sin((u / 0.44) * Math.PI) : 0;
            const b2 = u > 0.56 ? Math.sin(((u - 0.56) / 0.44) * Math.PI) : 0;
            lSy = rSy = Math.max(0.07, 1 - Math.max(b1, b2) * 0.94);
          } else if (st.cur === 'winkL') {
            const hold = Math.min(1, env * 2.2);
            lSy = Math.max(0.08, 1 - hold * 0.92);
            rSx = 1 + hold * 0.08; rSy = 1 + hold * 0.08;
            mSx = 1 + hold * 0.14;
          } else if (st.cur === 'winkR') {
            const hold = Math.min(1, env * 2.2);
            rSy = Math.max(0.08, 1 - hold * 0.92);
            lSx = 1 + hold * 0.08; lSy = 1 + hold * 0.08;
            mSx = 1 + hold * 0.14;
          } else if (st.cur === 'curious') {
            const look = Math.sin(u * TAU);
            pDx = look * 0.026; pDy = Math.abs(look) * 0.012;
            lSy = 1 + Math.max(0, look) * 0.16;
            rSy = 1 - Math.max(0, look) * 0.18 + Math.max(0, -look) * 0.16;
            mSx = 1 - Math.abs(look) * 0.16; mSy = 1 - Math.abs(look) * 0.12;
          } else if (st.cur === 'wide') {
            const pop = Math.min(1, env * 2.4);
            lSx = rSx = 1 + pop * 0.24;
            lSy = rSy = 1 + pop * 0.26;
            pSc = 1 - pop * 0.24;
            mSx = 1 - pop * 0.22; mSy = 1 + pop * 0.28;
          } else if (st.cur === 'happySquint') {
            const sq = Math.min(1, env * 2.2);
            lSy = rSy = 1 - sq * 0.56;
            lSx = rSx = 1 + sq * 0.12;
            mSx = 1 + sq * 0.16; mSy = 1 + sq * 0.18;
          } else if (st.cur === 'sideEye') {
            const hold = Math.min(1, env * 2.4);
            pDx = hold * 0.028;
            lSy = rSy = 1 - hold * 0.28;
            mSx = 1 - hold * 0.12;
          }
        }

        eyes[0].ep.scale.set(lSx, lSy, 1);
        eyes[1].ep.scale.set(rSx, rSy, 1);
        for (const e of eyes) {
          e.pupGrp.position.x = pDx;
          e.pupGrp.position.y = pDy;
          e.pMesh.scale.set(0.95 * pSc, 1.08 * pSc, 0.52);
        }
        mouthGrp.scale.set(mSx, mSy, 1);
      };
      break;
    }

    // 15 ─ BOW ARROW (fully team blue/orange mono-color shades, spinning like the regular arrow!)
    case 'bowarrow': {
      const shaftM = mat(deep, { roughness: 0.52 });
      const teamM = mat(team, { roughness: 0.42, metalness: 0.10 });
      const fletchM = mat(team.clone().lerp(white, 0.32), { roughness: 0.50 });
      const shaft = mesh(geo(new THREE.CylinderGeometry(0.032, 0.032, 0.54, 6)), shaftM);
      shaft.position.y = 0.04;
      const tipS = new THREE.Shape();
      tipS.moveTo(0, -0.22); tipS.lineTo(0.145, 0.04); tipS.lineTo(0.042, -0.02);
      tipS.lineTo(-0.042, -0.02); tipS.lineTo(-0.145, 0.04); tipS.closePath();
      const tipG = geo(new THREE.ExtrudeGeometry(tipS, { depth: 0.032, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.010, bevelSegments: 1 }));
      tipG.translate(0, 0, -0.016);
      const tip1 = mesh(tipG, teamM); tip1.position.y = -0.18;
      const tip2 = mesh(tipG, teamM); tip2.position.y = -0.18; tip2.rotation.y = Math.PI / 2;
      const vaneS = new THREE.Shape();
      vaneS.moveTo(0.02, -0.10); vaneS.lineTo(0.15, 0.02); vaneS.lineTo(0.13, 0.14); vaneS.lineTo(0.02, 0.06); vaneS.closePath();
      const vaneG = geo(new THREE.ExtrudeGeometry(vaneS, { depth: 0.016, bevelEnabled: false }));
      vaneG.translate(0, 0, -0.008);
      for (let i = 0; i < 3; i++) {
        const pv = new THREE.Group(); pv.rotation.y = (i / 3) * TAU; rig.add(pv);
        const v = mesh(vaneG, i === 0 ? teamM : fletchM, pv);
        v.position.y = 0.24;
      }
      update = (t) => { rig.rotation.y = t * 1.45; rig.position.y = Math.sin(t * 2.2) * 0.04; };
      break;
    }

    // 16 ─ SHINY SPARKLING ROTATING DIAMOND (brilliant-cut octagonal gemstone + twinkling sparkles!)
    case 'gem': {
      const gemPts = [
        new THREE.Vector2(0, -0.34),
        new THREE.Vector2(0.32, 0.08),
        new THREE.Vector2(0.21, 0.24),
        new THREE.Vector2(0, 0.24),
      ];
      const gemSpin = new THREE.Group(); rig.add(gemSpin);
      const gemM = mat(team, { roughness: 0.14, metalness: 0.28, emissiveIntensity: 0.16, side: THREE.DoubleSide });
      mesh(geo(new THREE.LatheGeometry(gemPts, 8)), gemM, gemSpin);
      const spM = mat(0xffffff, { emissiveIntensity: 0.7, roughness: 0.25 });
      const spG = geo(new THREE.OctahedronGeometry(0.04, 0));
      const sparkles = [
        [0.34, 0.18, 0.08], [-0.34, 0.12, 0.06], [0.22, -0.22, 0.08], [-0.20, 0.30, 0.06], [0.06, 0.34, 0.08],
      ].map(([x, y, z]) => {
        const sp = new THREE.Group(); sp.position.set(x, y, z);
        const v = mesh(spG, spM, sp); v.scale.set(0.42, 1.85, 0.42);
        const h = mesh(spG, spM, sp); h.scale.set(1.85, 0.42, 0.42);
        v.castShadow = h.castShadow = false;
        rig.add(sp); return sp;
      });
      update = (t) => {
        gemSpin.rotation.y = t * 1.4;
        rig.position.y = Math.sin(t * 2.0) * 0.035;
        sparkles.forEach((sp, i) => {
          const k = Math.max(0, Math.sin(t * 3.1 + i * 1.55));
          sp.scale.setScalar(Math.max(0.001, Math.pow(k, 2.2) * 1.15));
          sp.rotation.z = Math.sin(t + i) * 0.25;
        });
      };
      break;
    }

    // 17 ─ WINGED HALO (jauntily angled team halo + team blue/orange flapping angel wings!)
    case 'angel': {
      const haloM = mat(team, { roughness: 0.34, metalness: 0.14 });
      const wingM = mat(team.clone().lerp(deep, 0.18), { roughness: 0.48 });
      const ring = mesh(geo(new THREE.TorusGeometry(0.23, 0.048, 7, 16)), haloM);
      ring.rotation.set(Math.PI / 2 + 0.24, 0, -0.22);
      ring.position.set(0.02, 0.16, 0);
      const wingS = new THREE.Shape();
      wingS.moveTo(0, 0.02);
      wingS.lineTo(0.28, 0.18); wingS.lineTo(0.24, 0.05);
      wingS.lineTo(0.29, -0.02); wingS.lineTo(0.18, -0.07);
      wingS.lineTo(0.21, -0.14); wingS.lineTo(0.03, -0.09);
      wingS.closePath();
      const wingG = geo(new THREE.ExtrudeGeometry(wingS, { depth: 0.038, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 1 }));
      wingG.translate(0, 0, -0.019);
      const wings = [-1, 1].map((sd) => {
        const pv = new THREE.Group(); pv.position.set(sd * 0.17, -0.04, 0);
        const w = mesh(wingG, wingM, pv); if (sd < 0) w.scale.x = -1;
        rig.add(pv); return [pv, sd];
      });
      update = (t) => {
        rig.rotation.y = t * 0.75;
        ring.rotation.z = -0.22 + Math.sin(t * 2.4) * 0.06;
        const fl = 0.15 + Math.sin(t * 5.2) * 0.34;
        wings.forEach(([pv, sd]) => { pv.rotation.y = sd * fl; pv.rotation.z = sd * (0.1 + Math.sin(t * 5.2) * 0.14); });
        rig.position.y = Math.sin(t * 2.2) * 0.04;
      };
      break;
    }

    // 18 ─ SPINNING TRIDENT (classic Poseidon 3-pronged low-poly trident!)
    case 'trident': {
      const triM = mat(team, { roughness: 0.36, metalness: 0.16 });
      // Vertical shaft
      const shaft = mesh(geo(new THREE.CylinderGeometry(0.034, 0.038, 0.58, 6)), triM);
      shaft.position.y = -0.10;
      // Crossbar collar
      const collar = mesh(geo(new THREE.CylinderGeometry(0.062, 0.052, 0.055, 6)), mat(light, { roughness: 0.35 }));
      collar.position.y = 0.04;
      const bar = mesh(geo(new THREE.BoxGeometry(0.38, 0.058, 0.058)), triM);
      bar.position.y = 0.04;
      // Tall barbed center prong + 2 outer prongs
      const prong = (x, h, tipH) => {
        const st = mesh(geo(new THREE.CylinderGeometry(0.028, 0.032, h, 6)), triM);
        st.position.set(x, 0.04 + h / 2, 0);
        const hd = mesh(geo(new THREE.ConeGeometry(0.068, tipH, 4)), triM);
        hd.rotation.y = Math.PI / 4;
        hd.position.set(x, 0.04 + h + tipH * 0.42, 0);
      };
      prong(0, 0.24, 0.16);
      prong(-0.18, 0.18, 0.13);
      prong(0.18, 0.18, 0.13);
      update = (t) => { rig.rotation.y = t * 1.45; rig.position.y = Math.sin(t * 2.1) * 0.035; };
      break;
    }

    // 12 ─ LIGHTNING BOLT (pure chunky bolt + 6 crisp jagged mini-lightning sparks crackling off the bolt!)
    case 'bolt': {
      const s = new THREE.Shape();
      s.moveTo(0.06, 0.39); s.lineTo(-0.22, 0.02); s.lineTo(-0.02, 0.02);
      s.lineTo(-0.14, -0.39); s.lineTo(0.24, -0.02); s.lineTo(0.04, -0.02);
      s.lineTo(0.14, 0.39); s.closePath();
      const g = geo(new THREE.ExtrudeGeometry(s, {
        depth: 0.11, bevelEnabled: true, bevelThickness: 0.032, bevelSize: 0.026, bevelSegments: 1,
      }));
      g.center();
      const boltSpin = new THREE.Group(); rig.add(boltSpin);
      mesh(g, mat(team, { roughness: 0.40, metalness: 0.12 }), boltSpin);
      // 6 crisp tiny jagged mini-lightning spark zaps bursting outward from the bolt!
      const mkZapGeo = (flip) => {
        const z = new THREE.Shape();
        const k = flip ? -1 : 1;
        z.moveTo(0, -0.008);
        z.lineTo(0.065, 0.022 * k);
        z.lineTo(0.055, -0.004 * k);
        z.lineTo(0.135, 0.018 * k);
        z.lineTo(0.062, -0.020 * k);
        z.lineTo(0.070, 0.006 * k);
        z.lineTo(0, 0.008);
        z.closePath();
        return geo(new THREE.ExtrudeGeometry(z, { depth: 0.014, bevelEnabled: false }));
      };
      const zapA = mkZapGeo(false), zapB = mkZapGeo(true);
      const zapM = mat(team.clone().lerp(white, 0.78), { emissiveIntensity: 1.35, roughness: 0.2 });
      const anchors = [
        [0.14, 0.20, 0.02, 0.55], [-0.15, 0.16, 0.02, 2.55],
        [0.16, -0.04, -0.02, -0.18], [-0.14, -0.16, 0.02, -2.55],
        [0.08, -0.26, 0.01, -0.95], [-0.04, 0.28, -0.02, 1.85],
      ];
      const zaps = anchors.map(([ax, ay, az, ang], i) => {
        const pv = new THREE.Group();
        const m = mesh(i % 2 ? zapB : zapA, zapM, pv);
        m.castShadow = false;
        pv.rotation.z = ang;
        pv.userData = { ax, ay, az, ang, seed: i * 0.173 };
        rig.add(pv);
        return pv;
      });
      update = (t) => {
        boltSpin.rotation.y = t * 1.45;
        rig.position.y = Math.sin(t * 2.4) * 0.035;
        zaps.forEach((pv, i) => {
          const ph = (t * 2.4 + pv.userData.seed) % 1;
          // Sharp electric snap-in, brief crackle travel outward, instant snap-off!
          const live = ph < 0.52;
          const u = live ? ph / 0.52 : 0;
          const travel = u * 0.14;
          const a = pv.userData.ang;
          pv.position.set(
            pv.userData.ax + Math.cos(a) * travel,
            pv.userData.ay + Math.sin(a) * travel,
            pv.userData.az,
          );
          const sc = live ? Math.sin(u * Math.PI) * (0.85 + 0.3 * Math.sin(t * 36 + i * 5)) : 0.0001;
          pv.scale.set(Math.max(0.0001, sc * 1.15), Math.max(0.0001, sc), Math.max(0.0001, sc));
          pv.rotation.y = Math.sin(t * 18 + i * 2) * 0.45;
        });
      };
      break;
    }

    // 13 ─ HALO (stripped clean: pure classic floating low-poly ring, ZERO brackets/cages!)
    case 'halo': {
      const ring = mesh(geo(new THREE.TorusGeometry(0.32, 0.068, 7, 16)), mat(team, { roughness: 0.38, metalness: 0.12 }));
      ring.rotation.x = Math.PI / 2;
      const tiltG = new THREE.Group(); tiltG.rotation.z = 0.16; tiltG.add(ring); rig.add(tiltG);
      update = (t) => {
        rig.rotation.y = t * 1.1;
        tiltG.rotation.z = 0.14 + Math.sin(t * 2.4) * 0.08;
        rig.position.y = Math.sin(t * 2.1) * 0.04;
      };
      break;
    }

    // 14 ─ WINGS (stripped clean: pure sculpted 1–2 color low-poly wings, ZERO armor box!)
    case 'wings': {
      const s = new THREE.Shape();
      s.moveTo(0, 0.03);
      s.lineTo(0.38, 0.24); s.lineTo(0.30, 0.06);
      s.lineTo(0.35, -0.02); s.lineTo(0.22, -0.08);
      s.lineTo(0.26, -0.17); s.lineTo(0.04, -0.12);
      s.closePath();
      const wg = geo(new THREE.ExtrudeGeometry(s, {
        depth: 0.05, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.015, bevelSegments: 1,
      }));
      wg.translate(0, 0, -0.025);
      const wm = mat(team, { roughness: 0.48 });
      const pivs = [-1, 1].map((sd) => {
        const pv = new THREE.Group(); pv.position.set(sd * 0.04, 0, 0);
        const m = mesh(wg, wm, pv); if (sd < 0) m.scale.x = -1;
        rig.add(pv); return [pv, sd];
      });
      update = (t) => {
        rig.rotation.y = t * 0.95;
        const fl = 0.18 + Math.sin(t * 4.5) * 0.26;
        pivs.forEach(([pv, sd]) => { pv.rotation.y = sd * fl; });
        rig.position.y = Math.sin(t * 2.2) * 0.035;
      };
      break;
    }

    default: {
      mesh(geo(new THREE.IcosahedronGeometry(0.3, 0)), mat(team));
      update = (t) => { rig.rotation.y = t; };
    }
  }

  return {
    id,
    group,
    update(t) { update(t); },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      group.removeFromParent();
    },
  };
}
