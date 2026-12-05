// The audience, built to disappear into the dark: ONE instanced low-poly silhouette mesh (no per-fan animation sync), lit only by faint
// arena-colour rim light, slow global sway fields and rare standing "pops", sparse tiny phone/wristband/glow-stick lights, a black fade
// volume that swallows the far rows so the stands seem to go on forever, haze and a few drones.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tierOff, tierTop, AISLES, AISLE_W, SIDES, HX, HZ } from './venue3d.js';
import { newCanvas } from './atlas.js';

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[(Math.random() * a.length) | 0];
const CROWD_TIERS = 7;
// near-black everyday clothing; a minority wear (muted) team colours
const CLOTH = [0x15171f, 0x1d212c, 0x262b38, 0x2f3a4a, 0x3b2f2a, 0x4a3b30, 0x23302a, 0x3a2330, 0x5b6270, 0x8d93a0, 0x1a2540, 0x402020, 0x101216, 0x2a2a30];
const SKIN = [0xf0c8a8, 0xd9a77f, 0xb07a54, 0x8a5a3a, 0x6a4228, 0x4a2e1c, 0xf5d5bd];
const TEAMC = [[0x1a6f86, 0x14566a, 0x3a8fa4], [0x7a1c6d, 0x5e1654, 0xa04892], [0x7a6a30, 0x5a6070, 0x3a4690]];
const clothFor = (a) => (Math.random() < 0.18 ? pick(TEAMC[a]) : pick(CLOTH));

export class Crowd {
  constructor(R, venue) {
    this.R = R; this.venue = venue;
    this.u = {
      uTime: { value: 0 }, uEx: { value: new THREE.Vector3(0.3, 0.3, 0.3) }, uWave: { value: 0 }, uBounce: { value: 0 }, uBright: { value: 0 },
      uRimA: { value: new THREE.Color(0x2f7bff) }, uRimB: { value: new THREE.Color(0xff4a3d) }, uRimK: { value: 0.35 }, uHalf: { value: new THREE.Vector2(HX, HZ) },
    };
    this.waveAmt = 0; this.bounce = 0; this.group = new THREE.Group(); R.scene.add(this.group);
    this.buildSeats(); this.buildFans(); this.buildFlashes(); this.buildFade(); this.buildHaze(); this.buildDrones();
  }

  buildSeats() {
    const seats = this.seats = [];
    const A = 1.6;
    const inAisle = (lat, side) => AISLES.some(([k, l]) => k === side && Math.abs(lat - l) < AISLE_W + 0.9);
    for (let t = 0; t < CROWD_TIERS; t++) {
      const off = tierOff(t), y = tierTop(t) + 0.05;
      for (const k of ['N', 'S', 'E', 'W']) {
        const s = SIDES[k], half = k === 'N' || k === 'S' ? HX + off - 1.4 : HZ + off - 3.4;
        const n = Math.floor((2 * half) / A);
        for (let i = 0; i < n; i++) {
          if (Math.random() < 0.05 + t * 0.04) continue; // empty seats, more of them further back
          const lat = -half + (i + 0.5) * A;
          if (inAisle(lat, k)) continue;
          const x = s.pos[0] + s.out[0] * (off - 0.2) + (k === 'N' || k === 'S' ? lat : 0), z = s.pos[1] + s.out[1] * (off - 0.2) + (k === 'E' || k === 'W' ? lat : 0);
          seats.push({ x, y, z, tier: t, side: k });
        }
      }
    }
  }

  allegiance(s) { return s.x < -HX * 0.33 ? (Math.random() < 0.8 ? 0 : 2) : s.x > HX * 0.33 ? (Math.random() < 0.8 ? 1 : 2) : pick([0, 1, 2]); }

  // One merged silhouette: torso, two arms (raised by a "pop"), head, and optional cap / hood parts shown per instance.
  buildFans() {
    const part = (g, tone, id) => {
      g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); g.deleteAttribute('normal'); g.computeVertexNormals();
      const n = g.attributes.position.count;
      g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(id), 1)); g.setAttribute('aTone', new THREE.BufferAttribute(new Float32Array(n).fill(tone), 1));
      return g;
    };
    const geo = mergeGeometries([
      part(new THREE.CylinderGeometry(0.5, 0.62, 1.05, 5).translate(0, 0.5, 0), 0, 0),
      part(new THREE.BoxGeometry(0.22, 0.85, 0.22).translate(-0.62, 0.5, 0), 1, 1),
      part(new THREE.BoxGeometry(0.22, 0.85, 0.22).translate(0.62, 0.5, 0), 1, 2),
      part(new THREE.SphereGeometry(0.4, 5, 4).translate(0, 1.38, 0), 1, 0),
      part(new THREE.SphereGeometry(0.44, 5, 3, 0, TAU, 0, Math.PI * 0.5).scale(1, 0.75, 1.05).translate(0, 1.48, 0), 2, 3),
      part(new THREE.SphereGeometry(0.58, 5, 4).scale(1, 0.9, 1).translate(0, 1.2, -0.2), 2, 4),
    ]);
    const n = this.fanTotal = this.seats.length;
    for (let i = n - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [this.seats[i], this.seats[j]] = [this.seats[j], this.seats[i]]; } // so reduced counts thin out evenly
    const seats = this.seats, u = this.u, hxs = HX.toFixed(1);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = `attribute float aPart; attribute float aTone; attribute vec4 aInst; attribute vec4 aStyle; attribute vec3 aShirt; attribute vec3 aSkin;
        uniform float uTime, uWave, uBounce; uniform vec3 uEx; varying vec3 vCol; varying float vSide;\n` + sh.vertexShader.replace('#include <begin_vertex>', `
          vec3 transformed = vec3(position);
          bool show = true;
          if (aPart > 2.5 && aPart < 3.5) show = aStyle.x > 0.6;
          if (aPart > 3.5) show = aStyle.y > 0.8 && aStyle.x <= 0.6;
          if (!show) transformed = vec3(0.0);
          vec3 wp = instanceMatrix[3].xyz;
          float exT = aInst.z < 0.5 ? uEx.x : (aInst.z < 1.5 ? uEx.y : uEx.z);
          float sw = sin(wp.x * 0.043 + uTime * 0.33 + sin(wp.z * 0.057 + uTime * 0.19) * 2.1) * (0.5 + 0.5 * sin(wp.z * 0.046 - uTime * 0.27 + wp.x * 0.02));
          transformed.x += sw * 0.09 * transformed.y;
          float ph = fract(aInst.x + uTime * (0.018 + 0.04 * aInst.y));
          float rate = clamp(exT - 0.32, 0.0, 1.0) * 0.2 + uWave * 0.1;
          float pop = smoothstep(1.0 - rate, 1.0 - rate + 0.04, ph) * (1.0 - smoothstep(0.985, 1.0, ph));
          float wv = uWave * pow(max(0.0, sin(atan(wp.z, wp.x) * 3.0 - uTime * 1.2)), 4.0);
          pop = max(pop, wv * 0.9);
          transformed.y += pop * 0.55 + uBounce * 0.3 * aInst.y * max(0.0, sin(uTime * 7.0 + aInst.x * 30.0));
          if (aPart > 0.5 && aPart < 2.5) {
            vec3 pv = vec3(aPart < 1.5 ? -0.55 : 0.55, 0.9, 0.0); float ang = (aPart < 1.5 ? -1.0 : 1.0) * (pop * 2.6 + sw * 0.1); float c = cos(ang), s = sin(ang);
            vec3 d = transformed - pv; transformed = pv + vec3(c * d.x - s * d.y, s * d.x + c * d.y, d.z);
          }
          vCol = aTone < 0.5 ? aShirt : (aTone < 1.5 ? aSkin : aShirt * 0.8);
          vSide = smoothstep(-${hxs} * 0.4, ${hxs} * 0.4, wp.x);`);
      sh.fragmentShader = 'varying vec3 vCol; varying float vSide; uniform float uBright, uRimK; uniform vec3 uRimA, uRimB;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vCol;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float rimF = pow(max(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 0.0), 2.6);
          totalEmissiveRadiance += vCol * 0.02 + mix(uRimA, uRimB, vSide) * rimF * uRimK * (0.6 + 0.8 * uBright);`);
    };
    const mesh = this.fans = new THREE.InstancedMesh(geo, mat, n); mesh.frustumCulled = false;
    const inst = new Float32Array(n * 4), style = new Float32Array(n * 4), shirt = new Float32Array(n * 3), skin = new Float32Array(n * 3);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
    seats.forEach((s, i) => {
      const a = this.allegiance(s);
      inst.set([Math.random(), rnd(0, 1), a, 0], i * 4); style.set([Math.random(), Math.random(), Math.random(), 0], i * 4);
      q.setFromAxisAngle(up, Math.atan2(-s.x, -s.z) + rnd(-0.3, 0.3));
      const k = rnd(0.82, 1.22); sc.set(k * rnd(0.85, 1.25), k * rnd(0.82, 1.22), k * rnd(0.85, 1.25)); pos.set(s.x + rnd(-0.2, 0.2), s.y, s.z + rnd(-0.2, 0.2));
      m4.compose(pos, q, sc); mesh.setMatrixAt(i, m4);
      const dim = [0.55, 0.45, 0.36, 0.28, 0.22, 0.17, 0.13][s.tier] ?? 0.12; // rows darken fast
      col.setHex(clothFor(a)).multiplyScalar(dim * 1.1); shirt.set([col.r, col.g, col.b], i * 3);
      col.setHex(pick(SKIN)).multiplyScalar(dim * 0.9); skin.set([col.r, col.g, col.b], i * 3);
    });
    geo.setAttribute('aInst', new THREE.InstancedBufferAttribute(inst, 4)); geo.setAttribute('aStyle', new THREE.InstancedBufferAttribute(style, 4));
    geo.setAttribute('aShirt', new THREE.InstancedBufferAttribute(shirt, 3)); geo.setAttribute('aSkin', new THREE.InstancedBufferAttribute(skin, 3));
    this.group.add(mesh);
  }

  // sparse tiny lights only: phone screens, LED wristbands, glow sticks, the odd camera flash
  buildFlashes() {
    const pn = 520, pp = new Float32Array(pn * 3), ph = new Float32Array(pn), kd = new Float32Array(pn), seats = this.seats.filter((s) => s.tier < 5);
    for (let i = 0; i < pn; i++) {
      const s = seats[(Math.random() * seats.length) | 0], r = Math.random();
      pp.set([s.x + rnd(-0.4, 0.4), s.y + (r < 0.55 ? rnd(2.0, 2.6) : rnd(1.3, 2.3)), s.z + rnd(-0.4, 0.4)], i * 3); ph[i] = rnd(0, 100);
      kd[i] = r < 0.55 ? 0 : r < 0.7 ? 1 : r < 0.84 ? 2 : r < 0.94 ? 3 : 4;
    }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('aPh', new THREE.BufferAttribute(ph, 1)); pg.setAttribute('aKind', new THREE.BufferAttribute(kd, 1));
    this.flashMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uBurst: { value: 0 }, uEx: this.u.uEx },
      vertexShader: `attribute float aPh; attribute float aKind; uniform float uTime, uBurst; uniform vec3 uEx; varying vec3 vC; varying float vA;
        void main(){
          float ex = (uEx.x + uEx.y + uEx.z) / 3.0; vec3 p = position;
          if (aKind > 0.5 && aKind < 3.5) { p.y += sin(uTime * (1.6 + ex * 2.4) + aPh) * 0.3; p.x += cos(uTime * 1.9 + aPh * 1.7) * 0.25; }
          float blink = 0.5 + 0.5 * sin(uTime * (0.7 + fract(aPh * 0.13) * 1.8) + aPh * 6.1);
          float f = fract(uTime * (0.22 + uBurst * 0.8) + aPh * 0.37); float fl = smoothstep(0.0, 0.03, f) * smoothstep(0.09, 0.03, f);
          vec3 c = aKind < 0.5 ? vec3(0.6, 0.78, 1.0) * 0.5 : (aKind < 1.5 ? vec3(0.2, 0.9, 1.0) : (aKind < 2.5 ? vec3(1.0, 0.25, 0.9) : (aKind < 3.5 ? vec3(1.0, 0.7, 0.2) : vec3(1.0))));
          float fire = aKind > 3.5 ? fl * 3.0 : 0.0;
          vA = (aKind < 0.5 ? 0.35 + 0.35 * blink : 0.25 + 0.7 * blink * (0.4 + ex)) + fire; vC = c;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = min(9.0, (30.0 + fire * 40.0) / (-mv.z) * 14.0); gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'varying vec3 vC; varying float vA; void main(){ vec2 p=gl_PointCoord*2.0-1.0; float a=smoothstep(1.0,0.0,length(p)); gl_FragColor=vec4(vC*a*vA,a); }',
    });
    const pts = this.flashPts = new THREE.Points(pg, this.flashMat); pts.frustumCulled = false; this.group.add(pts);
  }

  // A black volume above the stands: opaque beyond ~25 world units of the field, clear near the parapet. The look-through depth is
  // evaluated at crowd height along the view ray, so the fade is correct from the high gameplay camera.
  buildFade() {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uHalf: this.u.uHalf },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform vec2 uHalf; varying vec3 vW;
        void main(){
          float t = (cameraPosition.y - 6.0) / max(cameraPosition.y - vW.y, 0.001);
          vec3 p = cameraPosition + (vW - cameraPosition) * t;
          float d = max(max(abs(p.x) - uHalf.x, abs(p.z) - uHalf.y), 0.0);
          float a = smoothstep(7.0, 23.0, d); gl_FragColor = vec4(0.0, 0.0, 0.02, a * a * (3.0 - 2.0 * a) * 0.96);
        }`,
    });
    const big = Math.max(HX, HZ) * 4 + 200;
    this.fade = new THREE.Mesh(new THREE.PlaneGeometry(big, big), mat); this.fade.rotation.x = -Math.PI / 2; this.fade.position.y = 19.5; this.fade.renderOrder = 10; this.group.add(this.fade);
  }

  buildHaze() {
    const [c, g] = newCanvas(256, 256);
    for (let i = 0; i < 90; i++) { const x = rnd(0, 256), y = rnd(0, 256), r = rnd(30, 90); const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2);
    this.haze = [];
    for (const [y, k, col] of [[13, 0.04, 0x5a78c8], [22, 0.03, 0x8a60c8]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry((HX + 30) * 2, (HZ + 30) * 2), new THREE.MeshBasicMaterial({ map: t.clone(), color: col, transparent: true, opacity: k, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.material.map.needsUpdate = true; m.material.map.wrapS = m.material.map.wrapT = THREE.RepeatWrapping; m.material.map.repeat.set(3, 2);
      m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = 9; this.group.add(m); this.haze.push(m);
    }
  }

  buildDrones() {
    this.drones = [];
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.35, 1.2), new THREE.MeshStandardMaterial({ color: 0x1a1e2a, roughness: 0.4, metalness: 0.8 })));
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(i % 2 ? 0xff4a3d : 0x2f7bff).multiplyScalar(3), toneMapped: false })); eye.position.y = -0.3; g.add(eye);
      this.group.add(g); this.drones.push({ g, ph: i * 2.1, rx: HX + 25 + i * 6, rz: HZ + 17 + i * 5, y: 16 + i * 3, sp: 0.12 + i * 0.03 });
    }
  }

  setTheme(map) { this.u.uRimA.value.set(map.theme.accent); this.u.uRimB.value.set(map.theme.accent2); }

  applyQuality(q) {
    for (const h of this.haze || []) h.visible = q >= 2;
    for (const d of this.drones || []) d.g.visible = q >= 1;
    this.fans.count = Math.floor(this.fanTotal * (q >= 2 ? 1 : q === 1 ? 0.6 : 0.3));
    if (this.flashPts) this.flashPts.geometry.setDrawRange(0, q >= 2 ? 520 : q === 1 ? 300 : 140);
  }

  kick(strength) { this.bounce = Math.max(this.bounce, strength * 0.6); this.flashMat.uniforms.uBurst.value = 1; }

  // ex: per-team excitement [A, B, neutral]; wave: 0..1 stadium wave strength
  update(t, dt, ex, wave, bright) {
    const u = this.u;
    u.uTime.value = t; u.uEx.value.set(ex[0], ex[1], ex[2]);
    this.waveAmt += (wave - this.waveAmt) * Math.min(1, dt * 1.5); u.uWave.value = this.waveAmt;
    this.bounce *= Math.pow(0.08, dt); u.uBounce.value = this.bounce;
    u.uBright.value = bright;
    this.flashMat.uniforms.uTime.value = t; this.flashMat.uniforms.uBurst.value *= Math.pow(0.1, dt);
    for (const h of this.haze) { h.material.map.offset.x = (t * 0.004) % 1; h.material.map.offset.y = (t * 0.002) % 1; }
    for (const d of this.drones) {
      const a = t * d.sp + d.ph; d.g.position.set(Math.cos(a) * d.rx, d.y + Math.sin(t * 0.9 + d.ph) * 0.8, Math.sin(a) * d.rz); d.g.rotation.y = -a; d.g.updateMatrixWorld(true);
    }
  }
}
