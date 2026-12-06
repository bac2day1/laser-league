// Stands and the cheering crowd for the 3D arena: ~560 instanced fans (arms, glow sticks, eyes, hair and caps),
// a stadium wave, waving team flags and physical confetti. Excitement comes from the game; nothing here reads the sim.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const TIERS = 5, TD = 2.2, TH = 1.0, SX0 = 19.5, SL = 64, GAP = 1.15;
const SKINS = [0xf2c9a5, 0xd9a273, 0x9c6b45, 0xf7dcc2, 0x6e4a2f, 0x8a5a3a];
const HAIR = [0x2b1d14, 0x5a3720, 0xc9a227, 0xe8e2d0, 0x9a2d2d, 0x3a2a6a, 0x1a1a1a];
const GOLD = 0xffd23f;

// writes a TRS matrix straight into an InstancedMesh (far cheaper than Object3D.updateMatrix for thousands of fans)
const put = (m, i, x, y, z, qx, qy, qz, qw, sx, sy, sz) => {
  const e = m.instanceMatrix.array, o = i * 16;
  const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz, xx = qx * x2, xy = qx * y2, xz = qx * z2, yy = qy * y2, yz = qy * z2, zz = qz * z2, wx = qw * x2, wy = qw * y2, wz = qw * z2;
  e[o] = (1 - (yy + zz)) * sx; e[o + 1] = (xy + wz) * sx; e[o + 2] = (xz - wy) * sx; e[o + 3] = 0;
  e[o + 4] = (xy - wz) * sy; e[o + 5] = (1 - (xx + zz)) * sy; e[o + 6] = (yz + wx) * sy; e[o + 7] = 0;
  e[o + 8] = (xz + wy) * sz; e[o + 9] = (yz - wx) * sz; e[o + 10] = (1 - (xx + yy)) * sz; e[o + 11] = 0;
  e[o + 12] = x; e[o + 13] = y; e[o + 14] = z; e[o + 15] = 1;
};
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createCrowd(parent, { CA, CB, VIO }) {
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const col = new THREE.Color();
  const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); parent.add(m); return m; };

  // ---- terraces and the team-colour trim on each tier
  const tierMat = new THREE.MeshStandardMaterial({ color: 0xe9eef9, roughness: 0.5 });
  const strips = [], seats = [];
  for (const s of [-1, 1]) for (let i = 0; i < TIERS; i++) {
    const len = SL - i * 4, h = TH * (i + 1), x = s * (SX0 + TD * i + TD / 2);
    const m = new THREE.Mesh(new RoundedBoxGeometry(TD, h, len, 2, 0.16), tierMat); m.position.set(x, h / 2, 0); m.receiveShadow = true; parent.add(m);
    for (const [z0, z1, hex] of [[-len / 2, -len / 6, CB], [-len / 6, len / 6, 0xffffff], [len / 6, len / 2, CA]]) strips.push({ x: s * (SX0 + TD * i + 0.1), y: h + 0.03, z: (z0 + z1) / 2, l: (z1 - z0) - 0.2, hex });
    for (let z = -len / 2 + 0.9; z <= len / 2 - 0.9; z += GAP) seats.push({ x: s * (SX0 + TD * i + TD * 0.62), y: h, z: z + (i % 2) * GAP * 0.5, side: s });
  }
  const trim = inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), strips.length);
  strips.forEach((s, i) => { put(trim, i, s.x, s.y, s.z, 0, 0, 0, 1, 0.16, 0.12, s.l); trim.setColorAt(i, col.setHex(s.hex).multiplyScalar(1.35)); });

  // ---- fans
  const N = seats.length, fanMat = new THREE.MeshBasicMaterial();
  const body = inst(new THREE.CapsuleGeometry(0.34, 0.5, 2, 7), fanMat, N);
  const head = inst(new THREE.SphereGeometry(0.34, 10, 8), fanMat, N);
  const hat = inst(new THREE.SphereGeometry(0.37, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), fanMat, N);
  const armL = inst(new THREE.CapsuleGeometry(0.1, 0.42, 2, 5).translate(0, -0.31, 0), fanMat, N);
  const armR = inst(new THREE.CapsuleGeometry(0.1, 0.42, 2, 5).translate(0, -0.31, 0), fanMat, N);
  const stick = inst(new THREE.BoxGeometry(0.075, 1, 0.075).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ toneMapped: false }), N);
  const eyes = inst(new THREE.SphereGeometry(0.055, 6, 5), new THREE.MeshBasicMaterial({ color: 0x141a2b }), N * 2);
  const hatKind = new Uint8Array(N);
  seats.forEach((s, i) => {
    s.ph = rnd() * 6.283; s.sp = 1.7 + rnd() * 1.8; s.fire = 0.35 + rnd() * 0.65; s.big = 0.9 + rnd() * 0.22;
    s.team = s.z > 6 ? 0 : s.z < -6 ? 1 : -1; s.stick = rnd() < 0.62;
    const teamHex = s.team === 0 ? CA : s.team === 1 ? CB : rnd() < 0.5 ? 0xffffff : VIO;
    const shirt = rnd() < 0.22 ? 0xffffff : teamHex;
    s.stickHex = teamHex === 0xffffff ? GOLD : teamHex;
    hatKind[i] = rnd() < 0.34 ? 1 : rnd() < 0.5 ? 2 : 0; // 1 hair, 2 cap, 0 bare
    const tone = 0.72 + rnd() * 0.45, skin = SKINS[(rnd() * SKINS.length) | 0];
    body.setColorAt(i, col.setHex(shirt).multiplyScalar(tone)); armL.setColorAt(i, col); armR.setColorAt(i, col);
    head.setColorAt(i, col.setHex(skin));
    hat.setColorAt(i, hatKind[i] === 2 ? col.setHex(teamHex).multiplyScalar(0.9) : col.setHex(HAIR[(rnd() * HAIR.length) | 0]));
    stick.setColorAt(i, col.setHex(s.stickHex).multiplyScalar(2.4));
  });

  // ---- flags on tall poles behind the top tier
  const flagU = { uT: { value: 0 }, uAmp: { value: 0.3 }, uDim: { value: 1 } };
  const flagGeo = new THREE.PlaneGeometry(4.4, 2.5, 16, 6).translate(2.2, 0, 0);
  const flagMat = (hex) => new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: false, uniforms: { ...flagU, uC: { value: new THREE.Color(hex) }, uOff: { value: rnd() * 6 } },
    vertexShader: `uniform float uT, uAmp, uOff; varying vec2 vUv; varying float vS;
      void main(){ vUv = uv; vec3 p = position; float k = p.x / 4.4; float ph = p.x * 1.5 - uT * (4.0 + uAmp * 5.0) + uOff + p.y * 0.8;
        p.z += sin(ph) * (0.18 + uAmp * 0.5) * k; p.y -= (1.0 - cos(k * 1.2)) * 0.2; vS = cos(ph) * k;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform vec3 uC; uniform float uDim; varying vec2 vUv; varying float vS;
      void main(){ float band = step(0.36, vUv.y) * step(vUv.y, 0.64); float edge = smoothstep(0.0, 0.05, vUv.x) * smoothstep(1.0, 0.94, vUv.x);
        vec3 c = mix(uC, vec3(1.0), band * 0.92); c *= (0.82 + 0.3 * vS) * uDim * 1.25; gl_FragColor = vec4(c, 1.0); }`,
  });
  const poleGeo = new THREE.CylinderGeometry(0.1, 0.13, 1, 8), poleMat = new THREE.MeshBasicMaterial({ color: 0xc9d4ee });
  for (const s of [-1, 1]) for (const z of [-26, -9, 9, 26]) {
    const hex = z < 0 ? CB : CA, h = 6.5, x = s * (SX0 + TD * TIERS + 0.9), y0 = TH * TIERS;
    const pole = new THREE.Mesh(poleGeo, poleMat); pole.scale.y = h; pole.position.set(x, y0 + h / 2, z); parent.add(pole);
    const flag = new THREE.Mesh(flagGeo, flagMat(hex)); flag.rotation.y = z < 0 ? Math.PI / 2 : -Math.PI / 2; flag.position.set(x, y0 + h - 1.5, z); parent.add(flag);
  }

  // ---- confetti: little paper cards with gravity, drag and flutter
  const NC = 420, cm = inst(new THREE.PlaneGeometry(0.24, 0.38), new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide }), NC);
  const cp = new Float32Array(NC * 6), cr = new Float32Array(NC * 4), life = new Float32Array(NC), eul = new THREE.Euler(), qq = new THREE.Quaternion();
  let cursor = 0; for (let i = 0; i < NC; i++) { put(cm, i, 0, -50, 0, 0, 0, 0, 1, 0, 0, 0); cm.setColorAt(i, col.setHex(0xffffff)); }
  const burst = (team) => {
    const z0 = team === 0 ? 30 : -30, hues = [team === 0 ? CA : CB, 0xffffff, GOLD, VIO];
    for (let n = 0; n < 240; n++) {
      const i = cursor++ % NC, sd = n % 2 ? 1 : -1, o = i * 6;
      cp[o] = sd * (SX0 - 0.4); cp[o + 1] = 1.2 + rnd() * 2; cp[o + 2] = z0 + (rnd() - 0.5) * 14;
      cp[o + 3] = -sd * (4 + rnd() * 9); cp[o + 4] = 9 + rnd() * 9; cp[o + 5] = (rnd() - 0.5) * 8;
      cr[i * 4] = rnd() * 6.28; cr[i * 4 + 1] = rnd() * 6.28; cr[i * 4 + 2] = (rnd() - 0.5) * 14; cr[i * 4 + 3] = (rnd() - 0.5) * 14;
      life[i] = 3.2 + rnd() * 1.6; cm.setColorAt(i, col.setHex(hues[(rnd() * hues.length) | 0]).multiplyScalar(1.5));
    }
    cm.instanceColor.needsUpdate = true;
  };
  const stepConfetti = (dt) => {
    for (let i = 0; i < NC; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt; const o = i * 6;
      if (life[i] <= 0 || cp[o + 1] < 0.05) { life[i] = 0; put(cm, i, 0, -50, 0, 0, 0, 0, 1, 0, 0, 0); continue; }
      cp[o + 4] = Math.max(-2.6, cp[o + 4] - 9.8 * 0.55 * dt); const d = Math.exp(-1.3 * dt); cp[o + 3] *= d; cp[o + 5] *= d;
      cp[o] += cp[o + 3] * dt; cp[o + 1] += cp[o + 4] * dt; cp[o + 2] += cp[o + 5] * dt;
      cr[i * 4] += cr[i * 4 + 2] * dt; cr[i * 4 + 1] += cr[i * 4 + 3] * dt;
      qq.setFromEuler(eul.set(cr[i * 4], cr[i * 4 + 1], 0)); const f = Math.min(1, life[i] * 2);
      put(cm, i, cp[o], cp[o + 1], cp[o + 2], qq.x, qq.y, qq.z, qq.w, f, f, f);
    }
    cm.instanceMatrix.needsUpdate = true;
  };

  let waveClock = 0;
  const update = (t, dt, { cheerSide = 0, cheer = 0, excite = 0, dim = 1 } = {}) => {
    fanMat.color.setScalar(dim); flagU.uT.value = t; flagU.uAmp.value = 0.2 + excite * 0.5 + cheer * 0.6; flagU.uDim.value = dim;
    waveClock += dt; const cyc = waveClock % 26, wavePos = -42 + cyc * 9, waveOn = cyc < 10 ? 1 : 0;
    for (let i = 0; i < N; i++) {
      const s = seats[i], teamF = s.team === cheerSide ? 1 : s.team < 0 ? 0.7 : 0.3;
      const wv = waveOn * Math.exp(-(((s.z - wavePos) / 5.5) ** 2)), cheerAmt = cheer * teamF;
      const raise = Math.min(1, excite * 0.7 * s.fire + cheerAmt + wv), rate = s.sp * (1 + raise * 2.6);
      const bounce = Math.abs(Math.sin(t * (4 + s.sp * 1.6) + s.ph)), idle = Math.max(0, Math.sin(t * s.sp + s.ph)) * 0.05;
      const y = s.y + 0.55 + idle + bounce * (cheerAmt * 0.95 + wv * 0.7 + excite * 0.16 * s.fire);
      const sc = s.big;
      put(body, i, s.x, y, s.z, 0, 0, 0, 1, sc, sc, sc);
      const hy = y + 0.78 * sc, dx = -s.side;
      put(head, i, s.x, hy, s.z, 0, 0, 0, 1, 1, 1, 1);
      const hk = hatKind[i]; if (hk === 0) put(hat, i, s.x, hy, s.z, 0, 0, 0, 1, 0, 0, 0); else put(hat, i, s.x, hy + 0.05, s.z, 0, 0, 0, 1, 1, hk === 2 ? 0.55 : 0.95, 1);
      put(eyes, i * 2, s.x + dx * 0.3, hy + 0.04, s.z - 0.12, 0, 0, 0, 1, 1, 1, 1); put(eyes, i * 2 + 1, s.x + dx * 0.3, hy + 0.04, s.z + 0.12, 0, 0, 0, 1, 1, 1, 1);
      const sy = y + 0.34 * sc, fl = Math.sin(t * rate + s.ph), fr = Math.sin(t * rate + s.ph + 1.9), amp = 0.08 + raise * 0.3;
      const tl = Math.min(3.0, 0.22 + raise * 2.6 + fl * amp), tr = Math.min(3.0, 0.22 + raise * 2.6 + fr * amp);
      // arms swing about the facing axis (x): angle 0 hangs, ~PI points straight up
      const hl = Math.sin(-0.5 * tl), cl = Math.cos(-0.5 * tl); put(armL, i, s.x, sy, s.z - 0.4 * sc, hl * -1, 0, 0, cl, 1, 1, 1);
      const hr = Math.sin(0.5 * tr), cr2 = Math.cos(0.5 * tr); put(armR, i, s.x, sy, s.z + 0.4 * sc, hr * -1, 0, 0, cr2, 1, 1, 1);
      if (s.stick) {
        const len = 0.9 * Math.min(1, 0.12 + excite * 0.9 + cheerAmt + wv);
        put(stick, i, s.x, sy - Math.cos(tr) * 0.58, s.z + 0.4 * sc + Math.sin(tr) * 0.58, hr * -1, 0, 0, cr2, 1, len, 1);
      } else put(stick, i, s.x, y, s.z, 0, 0, 0, 1, 0, 0, 0);
    }
    for (const m of [body, head, hat, armL, armR, stick, eyes]) m.instanceMatrix.needsUpdate = true;
    stepConfetti(dt);
  };
  return { update, burst, fans: N };
}
