// Effects: spark physics, confetti, lightning arcs, beams (visuals + crossings + wall impacts + heat trail).
import * as THREE from 'three';
import { lethalTo, EV } from '../shared/sim.js';

export const K = 0.1, TAU = Math.PI * 2, BEAM_Y = 1.5;
export const DIM = { w: 1600, h: 900 }; // current map size in sim units; world x = (simX - w/2) * K
export const setDims = (w, h) => { DIM.w = w; DIM.h = h; };
export const wx = (x) => (x - DIM.w / 2) * K, wz = (y) => (y - DIM.h / 2) * K;
export const hdr = (hex, m = 1) => new THREE.Color(hex).multiplyScalar(m);
export const rnd = (a, b) => a + Math.random() * (b - a);
export const CA = 0x39e6ff, CB = 0xff3df0, CN = 0xffe14a, COFF = 0x56627a;
// Beams use a deeper cyan-blue than the UI/team accent: a pale cyan has two channels above 1.0 after the HDR boost and ACES/bloom whiten it,
// while a blue with a single dominant channel stays blue. Its luminance (~0.35) matches the magenta beam (~0.31).
export const BEAM_A = 0x2ab4ff;
export const beamGain = (c) => (c === 0 ? BEAM_GAIN_A : 1); // blue's luminance weight is low, so it gets more energy to look as bright as yellow/magenta
export let BEAM_GAIN_A = 1.6; export const setBeamGain = (v) => { BEAM_GAIN_A = v; };
export const beamHex = (c) => (c === 0 ? BEAM_A : c === 1 ? CB : c === 2 ? CN : COFF);
export const teamHex = (t) => (t === 0 ? CA : CB);
export const FROST = new THREE.Color(0xaee8ff);

const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }';
export { VERT };

const beamMat = (floor) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { uColor: { value: new THREE.Color() }, uLen: { value: 10 }, uTime: { value: 0 }, uPow: { value: 1 }, uFloor: { value: floor ? 1 : 0 }, uHot: { value: 0 }, uDash: { value: 0 } },
  vertexShader: VERT,
  fragmentShader: `uniform vec3 uColor; uniform float uLen,uTime,uPow,uFloor,uHot,uDash; varying vec2 vUv;
    void main(){ float d=abs(vUv.y*2.0-1.0); float core=exp(-d*d*(uFloor>0.5?3.0:(9.0+uHot*5.0))); float halo=exp(-d*d*(uFloor>0.5?1.2:2.4));
      float w=0.62+0.38*sin(vUv.x*uLen*0.4-uTime*24.0)*sin(vUv.x*uLen*0.13+uTime*9.0);
      float endFade=smoothstep(0.0,0.015,vUv.x)*smoothstep(1.0,0.985,vUv.x);
      float dash=mix(1.0,step(0.5,fract(vUv.x*uLen*0.28-uTime*1.5)),uDash);
      // Lethal-to-you beams carry marching hazard ticks in the halo, so threat reads by pattern and not only by hue (colour-blind safe).
      float ph=fract(vUv.x*uLen*0.22-uTime*0.8+d*0.9);
      float teeth=uHot*smoothstep(0.0,0.1,ph)*(1.0-smoothstep(0.3,0.44,ph))*smoothstep(0.05,0.16,d)*(1.0-smoothstep(0.32,0.5,d));
      float a=(halo*0.46*w+core*0.5+teeth*0.7)*endFade*uPow*dash; gl_FragColor=vec4(uColor*a*1.25,a); }`,
});

// Instanced sparks with real physics: gravity, floor bounce, velocity-aligned streaks.
export class Sparks {
  constructor(scene, n) {
    this.n = n; this.i = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n);
    this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.layers.enable(2);
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n); this.size = new Float32Array(n); this.bounce = new Float32Array(n); this.grav = new Float32Array(n);
    const m = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let k = 0; k < n; k++) { this.mesh.setMatrixAt(k, m); this.mesh.setColorAt(k, new THREE.Color(0, 0, 0)); }
    scene.add(this.mesh);
    this._q = new THREE.Quaternion(); this._m = new THREE.Matrix4(); this._s = new THREE.Vector3(); this._pos = new THREE.Vector3(); this._d = new THREE.Vector3(); this._x = new THREE.Vector3(1, 0, 0); this._c = new THREE.Color();
  }

  spawn(x, y, z, vx, vy, vz, life, size, color, bounce = 0.45, grav = 34) {
    const k = this.i; this.i = (this.i + 1) % this.n;
    this.p.set([x, y, z], k * 3); this.v.set([vx, vy, vz], k * 3);
    this.life[k] = this.max[k] = life; this.size[k] = size; this.bounce[k] = bounce; this.grav[k] = grav;
    this.mesh.setColorAt(k, this._c.copy(color));
    this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt) {
    const { p, v, life, max, size, mesh, _q, _m, _s, _pos, _d, _x } = this;
    for (let k = 0; k < this.n; k++) {
      if (life[k] <= 0) continue;
      life[k] -= dt;
      const o = k * 3;
      if (life[k] <= 0) { _m.makeScale(0, 0, 0); mesh.setMatrixAt(k, _m); continue; }
      v[o + 1] -= this.grav[k] * dt;
      p[o] += v[o] * dt; p[o + 1] += v[o + 1] * dt; p[o + 2] += v[o + 2] * dt;
      if (p[o + 1] < 0.12) { p[o + 1] = 0.12; if (v[o + 1] < 0) v[o + 1] *= -this.bounce[k]; v[o] *= 0.8; v[o + 2] *= 0.8; }
      _d.set(v[o], v[o + 1], v[o + 2]);
      const sp = _d.length();
      if (sp > 0.01) _q.setFromUnitVectors(_x, _d.multiplyScalar(1 / sp)); else _q.identity();
      const f = Math.min(1, (life[k] / max[k]) * 1.8);
      const len = size[k] * (0.5 + Math.min(2.5, sp * 0.06)) * f, th = size[k] * 0.28 * f;
      _s.set(len, th, th); _pos.set(p[o], p[o + 1], p[o + 2]);
      _m.compose(_pos, _q, _s); mesh.setMatrixAt(k, _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}

// Flat fluttering flakes: confetti, streamers and falling shield shards.
export class Confetti {
  constructor(scene, n) {
    this.n = n; this.i = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, side: THREE.DoubleSide }), n);
    this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.life = new Float32Array(n); this.rot = new Float32Array(n * 3); this.spin = new Float32Array(n * 3); this.sz = new Float32Array(n * 2); this.drag = new Float32Array(n);
    const m = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let k = 0; k < n; k++) { this.mesh.setMatrixAt(k, m); this.mesh.setColorAt(k, new THREE.Color(0, 0, 0)); }
    scene.add(this.mesh);
    this._m = new THREE.Matrix4(); this._e = new THREE.Euler(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3(); this._c = new THREE.Color();
  }

  spawn(x, y, z, vx, vy, vz, life, w, h, color, drag = 2.2) {
    const k = this.i; this.i = (this.i + 1) % this.n;
    this.p.set([x, y, z], k * 3); this.v.set([vx, vy, vz], k * 3); this.life[k] = life; this.sz.set([w, h], k * 2); this.drag[k] = drag;
    this.rot.set([rnd(0, TAU), rnd(0, TAU), rnd(0, TAU)], k * 3); this.spin.set([rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)], k * 3);
    this.mesh.setColorAt(k, this._c.copy(color)); this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt) {
    const { p, v, life, rot, spin, sz, mesh, _m, _e, _q, _s, _p } = this;
    for (let k = 0; k < this.n; k++) {
      if (life[k] <= 0) continue;
      life[k] -= dt; const o = k * 3;
      if (life[k] <= 0 || p[o + 1] < 0.05) { life[k] = 0; _m.makeScale(0, 0, 0); mesh.setMatrixAt(k, _m); continue; }
      const dr = Math.exp(-this.drag[k] * dt);
      v[o] *= dr; v[o + 2] *= dr; v[o + 1] = v[o + 1] * dr - 5.5 * dt; // light flakes: terminal velocity is low
      p[o] += v[o] * dt + Math.sin(life[k] * 7 + k) * 0.05; p[o + 1] += v[o + 1] * dt; p[o + 2] += v[o + 2] * dt;
      rot[o] += spin[o] * dt; rot[o + 1] += spin[o + 1] * dt; rot[o + 2] += spin[o + 2] * dt;
      _q.setFromEuler(_e.set(rot[o], rot[o + 1], rot[o + 2])); _s.set(sz[k * 2], sz[k * 2 + 1], 1); _p.set(p[o], p[o + 1], p[o + 2]);
      mesh.setMatrixAt(k, _m.compose(_p, _q, _s));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}

// Pool of jagged additive lightning polylines (ability arcs, beam crackle, hack data-streams).
export class Arcs {
  constructor(scene, n, segs = 10) {
    this.n = n; this.segs = segs; this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.pos = new Float32Array(n * segs * 2 * 3); this.col = new Float32Array(n * segs * 2 * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.line = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }));
    this.line.frustumCulled = false; this.line.layers.enable(2); scene.add(this.line); this.i = 0; this.meta = [];
    for (let k = 0; k < n; k++) this.meta.push({ ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, jag: 1, color: new THREE.Color(), blocky: false });
  }

  spawn(a, b, color, life = 0.3, jag = 1.2, blocky = false) {
    const k = this.i; this.i = (this.i + 1) % this.n; const m = this.meta[k];
    m.ax = a[0]; m.ay = a[1]; m.az = a[2]; m.bx = b[0]; m.by = b[1]; m.bz = b[2]; m.jag = jag; m.color.copy(color); m.blocky = blocky;
    this.life[k] = this.max[k] = life;
  }

  update(dt, rebuild = true) {
    const { pos, col, segs } = this;
    for (let k = 0; k < this.n; k++) {
      const base = k * segs * 6;
      if (this.life[k] <= 0) { if (this.life[k] === 0) continue; this.life[k] = 0; pos.fill(0, base, base + segs * 6); continue; }
      this.life[k] -= dt; const a = Math.max(0, this.life[k] / this.max[k]), m = this.meta[k];
      if (this.life[k] <= 0) { pos.fill(0, base, base + segs * 6); continue; }
      let px = m.ax, py = m.ay, pz = m.az;
      for (let s = 0; s < segs; s++) {
        const f = (s + 1) / segs, last = s === segs - 1, env = Math.sin(f * Math.PI);
        let nx = m.ax + (m.bx - m.ax) * f, ny = m.ay + (m.by - m.ay) * f, nz = m.az + (m.bz - m.az) * f;
        if (!last) { const j = m.jag * env; nx += rnd(-j, j); nz += rnd(-j, j); ny += rnd(-j, j) * 0.5; if (m.blocky) { nx = Math.round(nx * 2) / 2; nz = Math.round(nz * 2) / 2; } }
        const o = base + s * 6; pos[o] = px; pos[o + 1] = py; pos[o + 2] = pz; pos[o + 3] = nx; pos[o + 4] = ny; pos[o + 5] = nz;
        for (let c = 0; c < 2; c++) { col[o + c * 3] = m.color.r * a * 2.2; col[o + c * 3 + 1] = m.color.g * a * 2.2; col[o + c * 3 + 2] = m.color.b * a * 2.2; }
        px = nx; py = ny; pz = nz;
      }
    }
    this.line.geometry.attributes.position.needsUpdate = true; this.line.geometry.attributes.color.needsUpdate = true;
  }
}

// Hot fragments (shatter deaths): instanced cubes with floor bounce, friction and a white-to-dark cooling colour.
export class Frags {
  constructor(scene, n) {
    this.n = n; this.i = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), n);
    this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.rot = new Float32Array(n * 3); this.spin = new Float32Array(n * 3);
    this.life = new Float32Array(n); this.heat = new Float32Array(n); this.size = new Float32Array(n); this.base = Array.from({ length: n }, () => new THREE.Color());
    const m = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let k = 0; k < n; k++) { this.mesh.setMatrixAt(k, m); this.mesh.setColorAt(k, new THREE.Color(0, 0, 0)); }
    scene.add(this.mesh); this.mesh.layers.enable(2);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._s = new THREE.Vector3(); this._pp = new THREE.Vector3(); this._c = new THREE.Color();
  }

  spawn(x, y, z, vx, vy, vz, size, color) {
    const k = this.i; this.i = (this.i + 1) % this.n;
    this.p.set([x, y, z], k * 3); this.v.set([vx, vy, vz], k * 3); this.rot.set([rnd(0, TAU), rnd(0, TAU), rnd(0, TAU)], k * 3); this.spin.set([rnd(-14, 14), rnd(-14, 14), rnd(-14, 14)], k * 3);
    this.life[k] = rnd(2.4, 3.4); this.heat[k] = 1; this.size[k] = size; this.base[k].set(color);
  }

  update(dt) {
    const { p, v, rot, spin, life, heat, size, mesh, _m, _q, _e, _s, _pp, _c } = this;
    for (let k = 0; k < this.n; k++) {
      if (life[k] <= 0) continue;
      life[k] -= dt; const o = k * 3;
      if (life[k] <= 0) { mesh.setMatrixAt(k, _m.makeScale(0, 0, 0)); continue; }
      v[o + 1] -= 42 * dt; p[o] += v[o] * dt; p[o + 1] += v[o + 1] * dt; p[o + 2] += v[o + 2] * dt;
      const h = size[k] * 0.5;
      if (p[o + 1] < h) { p[o + 1] = h; if (v[o + 1] < 0) v[o + 1] *= -0.38; const f = Math.exp(-5 * dt); v[o] *= f; v[o + 2] *= f; spin[o] *= 0.9; spin[o + 1] *= 0.9; spin[o + 2] *= 0.9; }
      rot[o] += spin[o] * dt; rot[o + 1] += spin[o + 1] * dt; rot[o + 2] += spin[o + 2] * dt;
      heat[k] *= Math.exp(-1.15 * dt);
      _c.copy(this.base[k]).multiplyScalar(0.12).lerp((this._hot ||= new THREE.Color()).setRGB(3.2, 2.2, 1.2), heat[k] * heat[k]);
      mesh.setColorAt(k, _c);
      const fade = Math.min(1, life[k] * 2);
      _q.setFromEuler(_e.set(rot[o], rot[o + 1], rot[o + 2])); _s.setScalar(size[k] * fade); _pp.set(p[o], p[o + 1], p[o + 2]);
      mesh.setMatrixAt(k, _m.compose(_pp, _q, _s));
    }
    mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}

const segHit = (a, b) => {
  const r = a.x2 - a.x1, s = a.y2 - a.y1, q = b.x2 - b.x1, w = b.y2 - b.y1;
  const den = r * w - s * q; if (Math.abs(den) < 1e-6) return null;
  const t = ((b.x1 - a.x1) * w - (b.y1 - a.y1) * q) / den, u = ((b.x1 - a.x1) * s - (b.y1 - a.y1) * r) / den;
  if (t < 0.02 || t > 0.98 || u < 0.02 || u > 0.98) return null;
  return [a.x1 + r * t, a.y1 + s * t];
};

// The laser visuals. `update` consumes computeBeams() output.
export class BeamFx {
  constructor(parent, tex, sparks, arcs, owner) {
    this.parent = parent; this.glowTex = tex; this.sparks = sparks; this.arcs = arcs; this.o = owner;
    this.group = new THREE.Group(); parent.add(this.group); this.vis = [];
    this.flares = []; this.decals = [];
    const sm = () => new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true });
    for (let i = 0; i < 12; i++) { const s = new THREE.Sprite(sm()); s.visible = false; s.renderOrder = 8; parent.add(s); this.flares.push(s); }
    const dm = () => new THREE.MeshBasicMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true });
    for (let i = 0; i < 20; i++) {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), dm()), floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), dm());
      floor.rotation.x = -Math.PI / 2; floor.position.y = 0.09; wall.visible = floor.visible = false; wall.renderOrder = floor.renderOrder = 5;
      parent.add(wall, floor); this.decals.push({ wall, floor });
    }
    // floor heat trail: a fading canvas painted with beam positions
    this.heatCv = document.createElement('canvas'); this.heatCv.width = 512; this.heatCv.height = 288; this.heatCtx = this.heatCv.getContext('2d');
    this.heatTex = new THREE.CanvasTexture(this.heatCv); this.heatTex.colorSpace = THREE.SRGBColorSpace;
    this.heat = new THREE.Mesh(new THREE.PlaneGeometry(160, 90), new THREE.MeshBasicMaterial({ map: this.heatTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.8 }));
    this.heat.rotation.x = -Math.PI / 2; this.heat.position.y = 0.07; this.heat.renderOrder = 2; parent.add(this.heat);
    this.prevCross = new Set(); this.crossCool = 0; this.nearCool = 0; this.prevNear = 999; this.frame = 0; this.crossN = 0;
    this.cx = new Float32Array(24); this.cy = new Float32Array(24);
  }

  get(i) {
    let v = this.vis[i]; if (v) return v;
    const g = new THREE.Group();
    const haze = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), beamMat(false)); haze.position.y = BEAM_Y; haze.renderOrder = 4;
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), beamMat(true)); fl.rotation.x = -Math.PI / 2; fl.position.y = 0.08; fl.renderOrder = 3;
    const core = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })); core.position.y = BEAM_Y; core.renderOrder = 5;
    const tipA = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })), tipB = tipA.clone(); tipB.material = tipA.material.clone();
    tipA.position.y = tipB.position.y = BEAM_Y;
    for (const o of [haze, fl, core, tipA, tipB]) o.layers.enable(2);
    g.add(haze, fl, core, tipA, tipB); this.group.add(g);
    v = { g, haze, fl, core, tipA, tipB, skip: false }; this.vis[i] = v; return v;
  }

  // ctx: { t, armed, myTeam, nb, beams, blackout, surgeWarn, me, onSfx }
  update(beams, nb, ctx, dt) {
    const { t, armed, myTeam } = ctx;
    this.frame++;
    if (!this._dArr) { this._dArr = new Float32Array(256).fill(9999); this._pArr = new Float32Array(256); this._pdArr = new Float32Array(256).fill(9999); }
    this._dArr.fill(9999, 0, Math.min(256, Math.max(nb, this.vis.length)));
    const hot = new THREE.Color(0xffffff);
    const lethal = new Array(nb);
    for (let i = 0; i < nb; i++) {
      const b = beams[i], V = this.get(i);
      const x1 = wx(b.x1), z1 = wz(b.y1), x2 = wx(b.x2), z2 = wz(b.y2);
      const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz), ang = Math.atan2(-dz, dx);
      V.skip = len < 0.6; V.g.visible = !V.skip; lethal[i] = false;
      V.fl.visible = !this.mid;
      if (V.skip) continue;
      const deadly = armed && lethalTo(b.c, myTeam < 0 ? 2 : myTeam), friendly = armed && b.c < 2 && b.c === myTeam, off = !armed || b.c === 3;
      lethal[i] = armed && b.c !== 3 && b.c !== undefined;
      const tele = b.c === 3 && ctx.kinds?.[b.e] === 'burst'; // a burst turret's telegraphed (harmless) next shot
      // weight: lethal beams are thick and hot, friendly beams thin and soft
      const power = tele ? 0.9 : off ? 0.25 : friendly ? 0.8 : 1.05, thick = tele ? 0.3 : off ? 0.5 : friendly ? 0.95 : 1.12;
      const bo = (1 + ctx.blackout * 0.7) * beamGain(b.c);
      const flick = ctx.surgeWarn ? (Math.sin(t * 38 + i) > 0 ? 1 : 0.25) : 1;
      const col = new THREE.Color(tele ? 0xff6a3a : beamHex(b.c));
      if (ctx.frost && !tele) col.lerp(FROST, 0.5);
      const fl = (0.96 + 0.04 * Math.sin(t * 2.2 + i * 1.7)) * flick; // slow breathing only: fast flicker aliases with the frame rate into a visible strobe
      V.g.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2); V.g.rotation.y = ang;
      V.haze.scale.set(len, 6.2 * thick, 1); const hm = V.haze.material.uniforms; hm.uColor.value.copy(col); hm.uLen.value = len; hm.uTime.value = t * (i % 2 ? 1 : -1); hm.uPow.value = power * fl * bo; hm.uHot.value = deadly ? 1 : 0; hm.uDash.value = tele ? 1 : 0;
      V.fl.scale.set(len, 13 * thick, 1); const fm = V.fl.material.uniforms; fm.uColor.value.copy(col); fm.uLen.value = len; fm.uTime.value = t; fm.uPow.value = 0.13 * power * bo; fm.uDash.value = tele ? 1 : 0;
      V.core.scale.set(len, 0.38 * thick, 0.38 * thick); V.core.visible = !tele;
      V.core.material.color.copy(deadly ? col.clone().lerp(hot, 0.2).multiplyScalar(2.5 * bo) : col.clone().multiplyScalar(off ? 0.4 : friendly ? 1.3 : 2.0)).multiplyScalar(flick);
      V.tipA.position.x = -len / 2; V.tipB.position.x = len / 2;
      const pulse = 0.5 + 0.5 * Math.sin(t * 22);
      const tipS = (tele ? 2.6 + 3.2 * pulse : (deadly ? 3.4 : 2.4) * thick) * (ctx.divide ? 1.5 : 1);
      V.tipA.scale.setScalar(tele ? 1 : tipS); V.tipB.scale.setScalar(tipS);
      for (const tp of [V.tipA, V.tipB]) tp.material.color.copy(col).multiplyScalar((tele ? 2.2 : 1.3) * power * bo);
      // frozen shimmer and short-fuse crackle ride along the beam
      if (!this.low && this.frame % 3 === 0) {
        if (ctx.frost && Math.random() < 0.5) { const f = Math.random(); this.sparks.spawn(x1 + dx * f, BEAM_Y + rnd(-0.8, 0.8), z1 + dz * f, rnd(-1, 1), rnd(0.5, 2), rnd(-1, 1), rnd(0.6, 1.2), 0.3, hdr(0xaee8ff, 4), 0.2, 2); }
        if (ctx.fuse && b.c < 2) { const f = Math.random(); this.sparks.spawn(x1 + dx * f, BEAM_Y, z1 + dz * f, rnd(-5, 5), rnd(2, 9), rnd(-5, 5), rnd(0.2, 0.5), 0.4, hdr(0xff8a30, 4.5)); }
      }
      // wall impacts (beam end clipped to the arena boundary)
      for (const end of [0, 1]) {
        const ex = end ? b.x2 : b.x1, ey = end ? b.y2 : b.y1;
        const wallX = ex < 1.5 ? 0 : ex > DIM.w - 1.5 ? 1 : -1, wallY = ey < 1.5 ? 0 : ey > DIM.h - 1.5 ? 1 : -1;
        if ((wallX < 0 && wallY < 0) || off) continue;
        this.impact(ex, ey, wallX, wallY, col, deadly ? 1 : friendly ? 0.4 : 0.7, t, i);
      }
      if (ctx.me && deadly) {
        const d = distSeg(ctx.me.x, ctx.me.y, b); if (d < ctx.closest.d) ctx.closest.d = d;
        if (i < 256) { this._dArr[i] = d; const ddx = b.x2 - b.x1, ddy = b.y2 - b.y1, l2 = ddx * ddx + ddy * ddy, tt = l2 > 0 ? Math.max(0, Math.min(1, ((ctx.me.x - b.x1) * ddx + (ctx.me.y - b.y1) * ddy) / l2)) : 0; this._pArr[i] = b.x1 + ddx * tt; }
      }
    }
    for (let i = nb; i < this.vis.length; i++) this.vis[i].g.visible = false;
    for (const d of this.decals) { d.wall.visible = d.floor.visible = false; }
    this.impactN = 0; this._imp?.forEach(() => 0);
    this._applyImpacts();
    this.crossings(beams, nb, ctx, lethal);
    this.audioPick(ctx, nb, dt);
    this.heatTrail(beams, nb, ctx, dt);
  }

  impact(ex, ey, wallX, wallY, col, k, t, i) {
    (this._imp ||= []); this._queue ||= [];
    this._queue.push({ ex, ey, wallX, wallY, col, k, t, i });
  }

  _applyImpacts() {
    const q = this._queue || []; let n = 0;
    for (const im of q) {
      if (n >= this.decals.length) break;
      const d = this.decals[n++];
      const x = wx(im.ex), z = wz(im.ey), fl = 0.8 + 0.2 * Math.sin(im.t * 50 + im.i * 3);
      d.floor.visible = d.wall.visible = true;
      d.floor.position.set(x, 0.09, z); d.floor.scale.setScalar(7 * im.k * fl); d.floor.material.color.copy(im.col).multiplyScalar(1.5 * im.k);
      // vertical decal on the wall face, facing into the arena
      const nx = im.wallX === 0 ? 1 : im.wallX === 1 ? -1 : 0, nz = im.wallY === 0 ? 1 : im.wallY === 1 ? -1 : 0;
      d.wall.position.set(x + nx * 0.06, BEAM_Y, z + nz * 0.06); d.wall.rotation.set(0, Math.atan2(nx, nz), 0); d.wall.scale.set(4.5 * im.k * fl, 6 * im.k * fl, 1); d.wall.material.color.copy(im.col).multiplyScalar(2 * im.k);
      if (this.frame % 2 === 0 && Math.random() < 0.7 * im.k) {
        const sp = rnd(8, 22), a = rnd(-1.2, 1.2);
        const vx = (nx ? nx * Math.cos(a) : Math.sin(a)) * sp, vz = (nz ? nz * Math.cos(a) : Math.sin(a)) * sp;
        this.sparks.spawn(x + nx * 0.2, BEAM_Y + rnd(-0.6, 0.6), z + nz * 0.2, vx, rnd(2, 14), vz, rnd(0.25, 0.7), 0.45, im.col.clone().multiplyScalar(4.5));
      }
    }
    q.length = 0;
  }

  crossings(beams, nb, ctx, lethal) {
    const found = new Set(); let n = 0;
    for (let i = 0; i < nb && n < 12; i++) {
      if (!lethal[i]) continue;
      for (let j = i + 1; j < nb && n < 12; j++) {
        if (!lethal[j] || beams[i].e === beams[j].e) continue;
        const h = segHit(beams[i], beams[j]); if (!h) continue;
        const x = wx(h[0]), z = wz(h[1]), f = this.flares[n++];
        found.add(i * 64 + j);
        const col = new THREE.Color(beamHex(beams[i].c)).lerp(new THREE.Color(beamHex(beams[j].c)), 0.5).lerp(new THREE.Color(0xffffff), 0.55);
        const pulse = 0.75 + 0.25 * Math.sin(ctx.t * 55 + i * 5 + j);
        f.visible = true; f.position.set(x, BEAM_Y, z); f.scale.setScalar(5.5 * pulse); f.material.color.copy(col).multiplyScalar(1.7);
        this.cx[n - 1] = x; this.cy[n - 1] = z;
        if (this.frame % 2 === 0) {
          for (let s = 0; s < 2; s++) { const a = rnd(0, TAU), sp = rnd(5, 18); this.sparks.spawn(x, BEAM_Y, z, Math.cos(a) * sp, rnd(2, 12), Math.sin(a) * sp, rnd(0.25, 0.6), 0.4, col.clone().multiplyScalar(4)); }
          if (Math.random() < 0.6) { const a = rnd(0, TAU), r = rnd(1.5, 3.4); this.arcs.spawn([x, BEAM_Y, z], [x + Math.cos(a) * r, BEAM_Y + rnd(-0.6, 0.6), z + Math.sin(a) * r], col, 0.12, 0.5); }
        }
        if (!this.prevCross.has(i * 64 + j) && ctx.t > this.crossCool) { this.crossCool = ctx.t + 0.25; ctx.onSfx?.('cross', x, z); }
      }
    }
    for (let k = n; k < 12; k++) this.flares[k].visible = false;
    this.prevCross = found; this.crossN = n;
  }

  setDims() {
    const s = 512 / DIM.w; this.heatCv.height = Math.max(64, Math.round(DIM.h * s));
    this.heat.geometry.dispose(); this.heat.geometry = new THREE.PlaneGeometry(DIM.w * K, DIM.h * K); this.heatTex.dispose(); this.heatTex.needsUpdate = true; // storage size changed: force a fresh upload
  }

  heatTrail(beams, nb, ctx, dt) {
    if (this.frame % 2) return;
    const s = 512 / DIM.w, g = this.heatCtx; g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(0, 0, 512, this.heatCv.height);
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    if (ctx.armed) for (let i = 0; i < nb; i++) {
      const b = beams[i]; if (b.c === 3 || this.vis[i].skip) continue;
      const c = new THREE.Color(beamHex(b.c)); g.strokeStyle = `rgba(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0},0.07)`; g.lineWidth = 3.5;
      g.beginPath(); g.moveTo(b.x1 * s, b.y1 * s); g.lineTo(b.x2 * s, b.y2 * s); g.stroke();
    }
    if ((this._hf = (this._hf | 0) + 1) % 2 === 0) this.heatTex.needsUpdate = true; // upload every other frame
  }

  // Fills ctx.audio with up to 3 nearest lethal beams: { d (sim units), pan -1..1, v closing speed 0..1 } without allocating.
  audioPick(ctx, nb, dt) {
    const A = ctx.audio; if (!A) return; A.length = 0;
    const pool = (this._ap ||= [{ d: 0, pan: 0, v: 0 }, { d: 0, pan: 0, v: 0 }, { d: 0, pan: 0, v: 0 }]);
    const D = (this._dArr ||= new Float32Array(256).fill(9999)), P = (this._pArr ||= new Float32Array(256)), PD = (this._pdArr ||= new Float32Array(256).fill(9999));
    const n = Math.min(nb, 256); let u0 = -1, u1 = -1;
    for (let k = 0; k < 3; k++) {
      let bi = -1, bd = 9000;
      for (let i = 0; i < n; i++) if (D[i] < bd && i !== u0 && i !== u1) { bd = D[i]; bi = i; }
      if (bi < 0) break;
      if (k === 0) u0 = bi; else u1 = bi;
      const o = pool[k]; o.d = bd; o.pan = Math.max(-1, Math.min(1, (P[bi] - DIM.w / 2) / (DIM.w / 2))); o.v = PD[bi] < 9000 ? Math.max(0, Math.min(1, (PD[bi] - bd) / Math.max(dt, 0.001) / 700)) : 0;
      A.push(o);
    }
    PD.set(D.subarray(0, n));
  }
}

export function distSeg(px, py, b) {
  const dx = b.x2 - b.x1, dy = b.y2 - b.y1, l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - b.x1) * dx + (py - b.y1) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(b.x1 + dx * t - px, b.y1 + dy * t - py);
}
