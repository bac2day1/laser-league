// The far crowd for the 3D arena, Tron Legacy style: huge black terraces that fall away into darkness, packed with thousands of
// tiny glowing points (lights, glow sticks, camera flashes). No cartoon fans. Excitement comes from the game; nothing here reads the sim.
import * as THREE from 'three';

const TIERS = 11, TD = 2.35, SX_BASE = 23, SL = 74, ZE0 = 49, ET = 10, GOLD = 0xffd23f;

const put = (m, i, x, y, z, qx, qy, qz, qw, sx, sy, sz) => {
  const e = m.instanceMatrix.array, o = i * 16;
  const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz, xx = qx * x2, xy = qx * y2, xz = qx * z2, yy = qy * y2, yz = qy * z2, zz = qz * z2, wx = qw * x2, wy = qw * y2, wz = qw * z2;
  e[o] = (1 - (yy + zz)) * sx; e[o + 1] = (xy + wz) * sx; e[o + 2] = (xz - wy) * sx; e[o + 3] = 0;
  e[o + 4] = (xy - wz) * sy; e[o + 5] = (1 - (xx + zz)) * sy; e[o + 6] = (yz + wx) * sy; e[o + 7] = 0;
  e[o + 8] = (xz + wy) * sz; e[o + 9] = (yz - wx) * sz; e[o + 10] = (1 - (xx + yy)) * sz; e[o + 11] = 0;
  e[o + 12] = x; e[o + 13] = y; e[o + 14] = z; e[o + 15] = 1;
};

export function createCrowd(parent, { CA, CB, VIO }, shift = 0) { // shift = how much wider the pitch is than the original, so the stands follow the walls
  const SX0 = SX_BASE + shift;
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const col = new THREE.Color();
  const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; parent.add(m); return m; };

  // ---- terraces: 42 black stepped blocks batched into 1 InstancedMesh (was 42 separate draw calls!)
  const tierMat = new THREE.MeshStandardMaterial({ color: 0x080d1c, roughness: 0.35 });
  const stands = [], lines = [], seats = [];
  const stand = (x, z, w, d, h) => stands.push({ x, y: h / 2, z, w, h, d });
  const place = (x, y, z, sx, sz, s, e) => { // one point of light
    const c = rnd(), zone = e ? (x > 6 ? 0 : x < -6 ? 1 : -1) : (z > 6 ? 0 : z < -6 ? 1 : -1), team = zone === 0 ? CA : zone === 1 ? CB : VIO;
    const hex = c < 0.34 ? 0xcfeaff : c < 0.72 ? team : c < 0.9 ? 0xffffff : GOLD;
    seats.push({ x, y, z, hex, ph: rnd() * 6.283, sp: 0.6 + rnd() * 1.8, size: 0.2 + rnd() * 0.22, base: 0.32 + rnd() * 0.5, zone, side: s });
  };
  for (const s of [-1, 1]) for (let i = 0; i < TIERS; i++) {
    // steep colosseum ramp: packed ~10,000+ fan stadium bowl (still 1 single GPU Points draw call!)
    const len = SL + i * 2.2, h = 1.3 + i * 1.45 + i * i * 0.045, x0 = s * (SX0 + TD * i);
    stand(s * (SX0 + TD * i + TD / 2), 0, TD, len, h);
    for (const [z0, z1, hex] of [[-len / 2, -len / 6, CB], [-len / 6, len / 6, VIO], [len / 6, len / 2, CA]]) lines.push({ x: x0 + 0.02 * s, y: h + 0.02, z: (z0 + z1) / 2, sx: 0.07, sz: (z1 - z0) - 0.4, hex });
    for (let z = -len / 2 + 0.5; z <= len / 2 - 0.5; z += 0.58) for (let r = 0; r < 4; r++) if (rnd() < 0.90) place(x0 + s * (0.28 + r * 0.54 + rnd() * 0.2), h + 0.48 + rnd() * 0.45, z + (rnd() - 0.5) * 0.32, 0, 0, s, false);
  }
  for (const e of [-1, 1]) for (let i = 0; i < ET; i++) {
    // end-zone stands packed equally full behind both goals
    const w = 46 + shift * 2 + i * 3.0, h = 1.1 + i * 1.62 + i * i * 0.048, z0 = e * (ZE0 + TD * i);
    stand(0, e * (ZE0 + TD * i + TD / 2), w, TD, h);
    for (const [x0, x1, hex] of [[-w / 2, -w / 6, CB], [-w / 6, w / 6, VIO], [w / 6, w / 2, CA]]) lines.push({ x: (x0 + x1) / 2, y: h + 0.02, z: z0 + 0.02 * e, sx: (x1 - x0) - 0.4, sz: 0.07, hex });
    for (let x = -w / 2 + 0.5; x <= w / 2 - 0.5; x += 0.58) for (let r = 0; r < 4; r++) if (rnd() < 0.90) place(x + (rnd() - 0.5) * 0.32, h + 0.48 + rnd() * 0.45, z0 + e * (0.28 + r * 0.54 + rnd() * 0.2), 0, 0, e, true);
  }
  const tierMesh = inst(new THREE.BoxGeometry(1, 1, 1), tierMat, stands.length);
  stands.forEach((b, i) => put(tierMesh, i, b.x, b.y, b.z, 0, 0, 0, 1, b.w, b.h, b.d));
  tierMesh.instanceMatrix.needsUpdate = true;
  const trim = inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), lines.length);
  lines.forEach((l, i) => { put(trim, i, l.x, l.y, l.z, 0, 0, 0, 1, l.sx, 0.07, l.sz); trim.setColorAt(i, col.setHex(l.hex).multiplyScalar(1.3)); });
  trim.instanceMatrix.needsUpdate = true;

  // ---- the lights themselves: one Points object, all animation in the shader
  const N = seats.length, pos = new Float32Array(N * 3), colr = new Float32Array(N * 3), att = new Float32Array(N * 4);
  seats.forEach((s, i) => {
    pos.set([s.x, s.y, s.z], i * 3); col.setHex(s.hex); colr.set([col.r, col.g, col.b], i * 3);
    att.set([s.ph, s.sp, s.size, s.base], i * 4);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(colr, 3)); geo.setAttribute('att', new THREE.BufferAttribute(att, 4));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 400);
  const U = { uT: { value: 0 }, uVH: { value: 768 }, uExcite: { value: 0 }, uCheer: { value: 0 }, uSide: { value: 0 }, uDark: { value: 1 }, uWave: { value: -99 }, uHotZ: { value: 0 }, uHotAmt: { value: 0 } };
  const pts = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: U,
    vertexShader: `attribute vec4 att; attribute vec3 color; uniform float uT, uVH, uExcite, uCheer, uSide, uDark, uWave, uHotZ, uHotAmt; varying vec3 vC; varying float vA;
      float h11(float x){ return fract(sin(x * 91.3458) * 47453.5453); }
      void main(){
        float zone = position.z > 6.0 ? 1.0 : position.z < -6.0 ? -1.0 : 0.0;
        float mine = (zone * (uSide < 0.5 ? 1.0 : -1.0)) > 0.5 ? 1.0 : 0.0;
        float wave = exp(-pow((position.z - uWave) / 6.5, 2.0));
        float localHot = uHotAmt * exp(-pow((position.z - uHotZ) / 14.0, 2.0));
        // Subtle living stadium bounce during waves, goals, and big plays (strictly outside the glass walls — electric atmosphere, zero court distraction!)
        float jump = abs(sin(uT * (4.0 + att.y * 1.4) + att.x)) * (0.28 * wave + 0.55 * localHot + 0.75 * uCheer * (0.35 + 0.65 * mine));
        vec3 wp = position + vec3(0.0, jump, 0.0);
        vec4 mv = modelViewMatrix * vec4(wp, 1.0); float tw = 0.5 + 0.5 * sin(uT * att.y + att.x);
        float flash = step(0.986 - uExcite * 0.025 - localHot * 0.055, h11(floor(uT * 2.5 + att.x * 3.0) + att.x)) * (1.0 - fract(uT * 2.5 + att.x * 3.0));
        float b = att.w * (0.58 + 0.42 * tw) * (1.0 + uExcite * 0.45 + localHot * 0.85) + flash * 2.1 + uCheer * mine * (0.5 + 0.5 * h11(floor(uT * 7.0) + att.x)) * 1.4 + wave * 0.95;
        float dist = length(mv.xyz); vA = b * exp(-dist * 0.0072) * mix(0.5, 1.0, uDark);
        vC = color; gl_Position = projectionMatrix * mv;
        gl_PointSize = max(1.6, att.z * (1.0 + flash * 0.65 + localHot * 0.25) * uVH * 0.5 * projectionMatrix[1][1] / dist);
      }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = clamp(1.0 - d, 0.0, 1.0); a *= a; gl_FragColor = vec4(vC * vA * a * 1.45, 1.0); }`,
  }));
  pts.frustumCulled = false; parent.add(pts);

  // ---- confetti: little light cards with gravity, drag and flutter (hidden & 0 GPU uploads between goals!)
  const NC = 420, cm = inst(new THREE.PlaneGeometry(0.24, 0.38), new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide }), NC);
  cm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); cm.visible = false;
  const cp = new Float32Array(NC * 6), cr = new Float32Array(NC * 4), life = new Float32Array(NC), eul = new THREE.Euler(), qq = new THREE.Quaternion();
  let cursor = 0, aliveConf = 0; for (let i = 0; i < NC; i++) { put(cm, i, 0, -50, 0, 0, 0, 0, 1, 0, 0, 0); cm.setColorAt(i, col.setHex(0xffffff)); }
  const burst = (team) => {
    const z0 = team === 0 ? 30 : -30, hues = [team === 0 ? CA : CB, 0xffffff, GOLD, VIO];
    for (let n = 0; n < 240; n++) {
      const i = cursor++ % NC, sd = n % 2 ? 1 : -1, o = i * 6;
      cp[o] = sd * (SX0 - 0.4); cp[o + 1] = 1.2 + rnd() * 2; cp[o + 2] = z0 + (rnd() - 0.5) * 14;
      cp[o + 3] = -sd * (4 + rnd() * 9); cp[o + 4] = 9 + rnd() * 9; cp[o + 5] = (rnd() - 0.5) * 8;
      cr[i * 4] = rnd() * 6.28; cr[i * 4 + 1] = rnd() * 6.28; cr[i * 4 + 2] = (rnd() - 0.5) * 14; cr[i * 4 + 3] = (rnd() - 0.5) * 14;
      life[i] = 3.2 + rnd() * 1.6; cm.setColorAt(i, col.setHex(hues[(rnd() * hues.length) | 0]).multiplyScalar(1.5));
    }
    aliveConf = NC; cm.visible = true; cm.instanceColor.needsUpdate = true;
  };
  const stepConfetti = (dt) => {
    if (aliveConf <= 0) return;
    let liveN = 0;
    for (let i = 0; i < NC; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt; const o = i * 6;
      if (life[i] <= 0 || cp[o + 1] < 0.05) { life[i] = 0; put(cm, i, 0, -50, 0, 0, 0, 0, 1, 0, 0, 0); continue; }
      liveN++;
      cp[o + 4] = Math.max(-2.6, cp[o + 4] - 9.8 * 0.55 * dt); const d = Math.exp(-1.3 * dt); cp[o + 3] *= d; cp[o + 5] *= d;
      cp[o] += cp[o + 3] * dt; cp[o + 1] += cp[o + 4] * dt; cp[o + 2] += cp[o + 5] * dt;
      cr[i * 4] += cr[i * 4 + 2] * dt; cr[i * 4 + 1] += cr[i * 4 + 3] * dt;
      qq.setFromEuler(eul.set(cr[i * 4], cr[i * 4 + 1], 0)); const f = Math.min(1, life[i] * 2);
      put(cm, i, cp[o], cp[o + 1], cp[o + 2], qq.x, qq.y, qq.z, qq.w, f, f, f);
    }
    aliveConf = liveN; cm.visible = liveN > 0;
    cm.instanceMatrix.needsUpdate = true;
  };

  let waveClock = 0, hotZ = 0, hotAmt = 0;
  const hype = (z = 0, amt = 0.8) => { hotZ = z; hotAmt = Math.min(1.2, Math.max(hotAmt, amt)); };
  const update = (t, dt, { cheerSide = 0, cheer = 0, excite = 0, dim = 1, vh = 768 } = {}) => {
    const dark = Math.min(1, Math.max(0, (1 - dim) / 0.45));
    hotAmt = Math.max(0, hotAmt - dt * 0.9);
    U.uT.value = t; U.uVH.value = vh; U.uExcite.value = excite; U.uCheer.value = cheer; U.uSide.value = cheerSide; U.uDark.value = dark;
    U.uHotZ.value = hotZ; U.uHotAmt.value = hotAmt;
    waveClock += dt; const cyc = waveClock % 20; U.uWave.value = cyc < 9 ? -44 + cyc * 10 : -99;
    tierMat.color.setHex(0xaab6d8).lerp(col.setHex(0x080d1c), dark);
    stepConfetti(dt);
  };
  return { update, burst, hype, fans: N };
}
