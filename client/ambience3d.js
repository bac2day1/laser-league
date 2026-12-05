// Overhead atmosphere that is not part of the audience: two slow haze layers above the stands and three patrolling camera drones.
import * as THREE from 'three';
import { HX, HZ } from './venue3d.js';
import { newCanvas } from './atlas.js';

const rnd = (a, b) => a + Math.random() * (b - a);

export class Ambience {
  constructor(R) {
    this.R = R; this.group = new THREE.Group(); R.scene.add(this.group);
    const [c, g] = newCanvas(256, 256);
    for (let i = 0; i < 90; i++) { const x = rnd(0, 256), y = rnd(0, 256), r = rnd(30, 90); const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2);
    this.haze = [];
    for (const [y, k, col] of [[13, 0.04, 0x5a78c8], [22, 0.03, 0x8a60c8]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry((HX + 30) * 2, (HZ + 30) * 2), new THREE.MeshBasicMaterial({ map: t.clone(), color: col, transparent: true, opacity: k, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.material.map.needsUpdate = true; m.material.map.wrapS = m.material.map.wrapT = THREE.RepeatWrapping; m.material.map.repeat.set(3, 2);
      m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = 9; this.group.add(m); this.haze.push(m);
    }
    this.drones = [];
    for (let i = 0; i < 3; i++) {
      const d = new THREE.Group();
      d.add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.35, 1.2), new THREE.MeshStandardMaterial({ color: 0x1a1e2a, roughness: 0.4, metalness: 0.8 })));
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(i % 2 ? 0xff4a3d : 0x2f7bff).multiplyScalar(3), toneMapped: false })); eye.position.y = -0.3; d.add(eye);
      this.group.add(d); this.drones.push({ g: d, ph: i * 2.1, rx: HX + 25 + i * 6, rz: HZ + 17 + i * 5, y: 16 + i * 3, sp: 0.12 + i * 0.03 });
    }
  }

  setQuality(q) { for (const h of this.haze) h.visible = q >= 2; for (const d of this.drones) d.g.visible = q >= 2; }

  update(t) {
    for (const h of this.haze) { h.material.map.offset.x = (t * 0.004) % 1; h.material.map.offset.y = (t * 0.002) % 1; }
    for (const d of this.drones) {
      if (!d.g.visible) continue;
      const a = t * d.sp + d.ph; d.g.position.set(Math.cos(a) * d.rx, d.y + Math.sin(t * 0.9 + d.ph) * 0.8, Math.sin(a) * d.rz); d.g.rotation.y = -a;
    }
  }

  dispose() {
    this.R.scene.remove(this.group);
    this.group.traverse((o) => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } });
  }
}
