// Class FX helpers for the renderer: soft billboard smoke / dust puffs (Ghost phase wisps, Smash dust, ...). One instanced mesh, additive soft sprites, colour fades with the puff's life.
import * as THREE from 'three';

let TEX = null;
const softTexture = () => {
  if (TEX) return TEX;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.06})`; g.beginPath(); g.arc(16 + Math.random() * 32, 16 + Math.random() * 32, 4 + Math.random() * 8, 0, 6.3); g.fill(); }
  return (TEX = new THREE.CanvasTexture(c));
};

export class Smoke {
  constructor(scene, n = 240) {
    this.n = n; this.i = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: softTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), n);
    this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.renderOrder = 7;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n); this.size = new Float32Array(n); this.grow = new Float32Array(n); this.rot = new Float32Array(n); this.col = new Float32Array(n * 3);
    const m = new THREE.Matrix4().makeScale(0, 0, 0); for (let k = 0; k < n; k++) { this.mesh.setMatrixAt(k, m); this.mesh.setColorAt(k, new THREE.Color(0, 0, 0)); }
    scene.add(this.mesh);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3(); this._c = new THREE.Color(); this._z = new THREE.Quaternion(); this._ax = new THREE.Vector3(0, 0, 1);
  }
  // colour: hex | THREE.Color; intensity scales the glow (additive); rise/spread in world units per second
  puff(x, y, z, color, size = 3, life = 1, rise = 1.5, spread = 1, intensity = 0.55, grow = 1.9) {
    const k = this.i, o = k * 3; this.i = (this.i + 1) % this.n;
    this.p.set([x, y, z], o); this.v.set([(Math.random() - 0.5) * spread, rise * (0.6 + Math.random() * 0.8), (Math.random() - 0.5) * spread], o);
    this.life[k] = this.max[k] = life; this.size[k] = size; this.grow[k] = grow; this.rot[k] = Math.random() * 6.28;
    this._c.set(color).multiplyScalar(intensity); this.col.set([this._c.r, this._c.g, this._c.b], o);
  }
  update(dt, camQuat) {
    const { p, v, life, max, size, grow, rot, col, mesh, _m, _q, _s, _p, _c, _z, _ax } = this;
    for (let k = 0; k < this.n; k++) {
      if (life[k] <= 0) continue; life[k] -= dt; const o = k * 3;
      if (life[k] <= 0) { _m.makeScale(0, 0, 0); mesh.setMatrixAt(k, _m); _c.setRGB(0, 0, 0); mesh.setColorAt(k, _c); continue; }
      const f = life[k] / max[k]; v[o] *= 1 - dt * 1.2; v[o + 2] *= 1 - dt * 1.2; p[o] += v[o] * dt; p[o + 1] += v[o + 1] * dt; p[o + 2] += v[o + 2] * dt;
      const sz = size[k] * (1 + (1 - f) * (grow[k] - 1)); _z.setFromAxisAngle(_ax, rot[k] + (1 - f) * 0.8); _q.copy(camQuat).multiply(_z);
      _m.compose(_p.set(p[o], p[o + 1], p[o + 2]), _q, _s.set(sz, sz, 1)); mesh.setMatrixAt(k, _m);
      const a = f * f * (3 - 2 * f); _c.setRGB(col[o] * a, col[o + 1] * a, col[o + 2] * a); mesh.setColorAt(k, _c);
    }
    mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}
