// Disc Arena visuals: the glowing disc (trail, hold, shot clock), charge ring, event juice, jet plumes, stun swings and goal/bumper reactions.
// Static field geometry lives in disc3d-field.js, the off-screen indicators in disc3d-hud.js. No aim aids: nothing shows where a throw will go.
import * as THREE from 'three';
import { DISC } from '../shared/disc.js';
import { EV, PHASE } from '../shared/sim.js';
import { K, TAU, rnd, CA, CB } from './fx3d.js';
import { DiscHud } from './disc3d-hud.js';
import { buildStatic, goalGeom, disposeFloorCache, GLSL_OUT, PULSE_N } from './disc3d-field.js';
import { loadWorld, buildWorld } from './world3d.js';
import { WORLDS } from './worlds.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

const cA = new THREE.Color(CA), cB = new THREE.Color(CB), cW = new THREE.Color(1, 1, 1), cHot = new THREE.Color(1, 0.62, 0.2), cRed = new THREE.Color(1, 0.18, 0.12), cK = new THREE.Color(0, 0, 0);
const cLoose = new THREE.Color(0.75, 0.95, 1);
const teamCol = (t) => (t === 0 ? cA : t === 1 ? cB : cW);
const QS = [0.3, 0.6, 1];
const DSTUN = EV.DSTUN ?? 29, POINTS = EV.POINTS ?? 30, STUN = EV.STUN ?? 16;

// floating in-world text (+2, +3 LONG SHOT, BLINDSIDE): a few pooled sprites with their own small canvas
class FloatText {
  constructor(group, n = 5) {
    this.items = [];
    for (let i = 0; i < n; i++) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 128;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
      const sp = new THREE.Sprite(mat); sp.visible = false; sp.renderOrder = 20; group.add(sp);
      this.items.push({ c, tex, mat, sp, life: 0, max: 1, x: 0, y: 0, z: 0, rise: 6, size: 14 });
    }
    this.i = 0;
  }
  spawn(text, x, y, z, css, size, life, rise = 7) {
    const it = this.items.find((q) => q.life <= 0) || this.items[this.i++ % this.items.length], g = it.c.getContext('2d');
    g.clearRect(0, 0, 512, 128); let fs = 78; g.font = `900 ${fs}px "Arial Black", Impact, system-ui, sans-serif`; const tw = g.measureText(text).width; if (tw > 470) { fs = Math.floor(fs * 470 / tw); g.font = `900 ${fs}px "Arial Black", Impact, system-ui, sans-serif`; } g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 12; g.strokeStyle = 'rgba(8,12,28,0.85)'; g.lineJoin = 'round'; g.strokeText(text, 256, 66); g.fillStyle = css; g.fillText(text, 256, 66);
    it.tex.needsUpdate = true; it.life = it.max = life; it.x = x; it.y = y; it.z = z; it.rise = rise; it.size = size; it.sp.visible = true;
  }
  update(dt) {
    for (const it of this.items) {
      if (it.life <= 0) continue;
      it.life -= dt; if (it.life <= 0) { it.sp.visible = false; continue; }
      const k = 1 - it.life / it.max, pop = k < 0.12 ? 0.6 + k / 0.12 * 0.5 : 1.1 - (k - 0.12) * 0.1;
      it.sp.position.set(it.x, it.y + it.rise * (1 - Math.pow(1 - k, 2)), it.z); it.sp.scale.set(it.size * 4 * pop, it.size, 1); it.mat.opacity = k > 0.7 ? (1 - k) / 0.3 : 1;
    }
  }
  dispose() { for (const it of this.items) { it.tex.dispose(); it.mat.dispose(); it.sp.removeFromParent(); } }
}

// ---------------------------------------------------------------- instanced procedural decals (rings, arcs, fans, bars...)
const QUAD_VS = `attribute vec4 aCol; attribute vec2 aSh; varying vec2 vUv; varying vec4 vCol; varying vec2 vSh;
void main(){ vUv=uv; vCol=aCol; vSh=aSh; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }`;
const QUAD_FS = `varying vec2 vUv; varying vec4 vCol; varying vec2 vSh;
void main(){
  vec2 p=(vUv-0.5)*2.0; float r=length(p); float a=0.0; int c=int(vSh.x+0.5); float prm=vSh.y;
  if(c==0){ a=exp(-r*r*3.4)*(1.0-smoothstep(0.8,1.0,r)); }
  else if(c==1){ float d=abs(r-0.86); a=exp(-d*d*1100.0)+0.3*exp(-d*d*70.0)*(1.0-smoothstep(0.86,1.0,r)); a*=1.0-smoothstep(0.93,1.0,r); }
  else if(c==3){ float d=abs(r-0.86); float ring=exp(-d*d*320.0); float an=abs(atan(p.y,p.x))/3.14159265; float on=step(an,prm); float hd=(an-prm)*16.0; float head=exp(-hd*hd);
    a=ring*(0.2+0.85*on)+ring*head*1.2*step(0.001,prm)+0.25*exp(-d*d*60.0)*on*(1.0-smoothstep(0.9,1.0,r)); a*=1.0-smoothstep(0.93,1.0,r); }
  else if(c==4){ float d=abs(r-0.78); float an=atan(p.y,p.x); float c0=-1.5+prm*3.0; float w=smoothstep(0.9,0.0,abs(an-c0)); a=exp(-d*d*260.0)*w*(1.0-prm*0.6)*2.0; }
  else if(c==6){ float ay=abs(p.y); a=(exp(-ay*ay*14.0)*0.55+exp(-ay*ay*220.0))*(1.0-smoothstep(0.92,1.0,abs(p.x))); }
  else if(c==7){ float an=atan(p.y,p.x); float sp=pow(abs(cos(an*2.0)),14.0)+pow(abs(cos(an*2.0+0.785)),30.0)*0.5; a=exp(-r*r*9.0)+sp*exp(-r*2.6)*(1.0-smoothstep(0.7,1.0,r))*0.9; }
  else if(c>=8){ float hf=c>=100?float(c-100)*0.01:0.86; float an=abs(atan(p.y,p.x)); float inside=1.0-smoothstep(hf-0.07,hf+0.07,an); float rr=prm; float front=exp(-pow((r-rr)*12.0,2.0));
    a=inside*(front*1.7+0.28*step(r,rr)*(1.0-prm)*smoothstep(0.0,0.6,r)); a*=1.0-smoothstep(0.95,1.0,r); }
  gl_FragColor=vec4(vCol.rgb,min(1.0,a*vCol.a)); ${GLSL_OUT}
}`;

class QuadPool {
  constructor(max, additive, order, nTrans = 80) {
    this.max = max; this.n = 0;
    const g = new THREE.PlaneGeometry(1, 1);
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.sh = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aCol', this.col); g.setAttribute('aSh', this.sh);
    this.mat = new THREE.ShaderMaterial({ vertexShader: QUAD_VS, fragmentShader: QUAD_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.mesh = new THREE.InstancedMesh(g, this.mat, max);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = order; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.count = 0;
    this.arr = this.mesh.instanceMatrix.array;
    this.tr = Array.from({ length: nTrans }, () => ({ life: 0, max: 1, cell: 0, x: 0, y: 0, z: 0, ang: 0, s0: 1, s1: 1, r: 1, g: 1, b: 1, a: 1, pw: 1, vert: false, p0: 0, p1: 0, rise: 0, asp: 1 }));
    this.ti = 0;
  }

  begin(dt) {
    this.n = 0;
    for (const t of this.tr) {
      if (t.life <= 0) continue;
      t.life -= dt; if (t.life <= 0) continue;
      const k = 1 - t.life / t.max, fade = Math.pow(1 - k, t.pw), s = lerp(t.s0, t.s1, 1 - Math.pow(1 - k, 2));
      this.put(t.cell, t.x, t.y + t.rise * k, t.z, t.ang, s, s * t.asp, t.r, t.g, t.b, t.a * fade, lerp(t.p0, t.p1, k), t.vert);
    }
  }

  spawn(cell, x, y, z, ang, s0, s1, life, c, mul, a, pw = 1.5, vert = false, p0 = 0, p1 = 0, rise = 0, asp = 1) {
    let t = null;
    for (let i = 0; i < this.tr.length; i++) { const q = this.tr[(this.ti + i) % this.tr.length]; if (q.life <= 0) { t = q; this.ti = (this.ti + i + 1) % this.tr.length; break; } }
    if (!t) { t = this.tr[this.ti]; this.ti = (this.ti + 1) % this.tr.length; }
    t.life = t.max = life; t.cell = cell; t.x = x; t.y = y; t.z = z; t.ang = ang; t.s0 = s0; t.s1 = s1; t.r = c.r * mul; t.g = c.g * mul; t.b = c.b * mul; t.a = a; t.pw = pw; t.vert = vert; t.p0 = p0; t.p1 = p1; t.rise = rise; t.asp = asp;
  }

  // immediate decal (flat on the floor, ang = sim angle of the local +x axis; or vertical facing the camera)
  put(cell, x, y, z, ang, sx, sz, r, g, b, a, prm = 0, vert = false) {
    if (this.n >= this.max) return;
    const i = this.n++, m = this.arr, o = i * 16, c = Math.cos(ang), s = Math.sin(ang);
    if (vert) { m[o] = c * sx; m[o + 1] = s * sx; m[o + 2] = 0; m[o + 4] = -s * sz; m[o + 5] = c * sz; m[o + 6] = 0; m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = 1; }
    else { m[o] = c * sx; m[o + 1] = 0; m[o + 2] = s * sx; m[o + 4] = s * sz; m[o + 5] = 0; m[o + 6] = -c * sz; m[o + 8] = 0; m[o + 9] = 1; m[o + 10] = 0; }
    m[o + 3] = 0; m[o + 7] = 0; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    const k = i * 4; this.col.array[k] = r; this.col.array[k + 1] = g; this.col.array[k + 2] = b; this.col.array[k + 3] = a;
    this.sh.array[i * 2] = cell; this.sh.array[i * 2 + 1] = prm;
  }

  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; this.col.needsUpdate = true; this.sh.needsUpdate = true; }
  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); this.mesh.dispose(); }
}

// ---------------------------------------------------------------- disc shaders
const TRAIL_VS = `attribute vec3 aT; varying vec3 vT; void main(){ vT=aT; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const TRAIL_FS = `uniform vec3 uCol; varying vec3 vT;
void main(){ float fade=pow(clamp(1.0-vT.x,0.0,1.0),1.4)*vT.y; float v=abs(vT.z); float soft=1.0-smoothstep(0.2,1.0,v);
  vec3 c=mix(vec3(0.7,0.85,1.0),uCol*1.15,smoothstep(0.0,0.2,vT.x))*(0.8+exp(-v*v*5.0)*0.5); gl_FragColor=vec4(c,min(1.0,fade*soft*0.75)); ${GLSL_OUT} }`;
const FACE_VS = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const FACE_FS = `uniform vec3 uCol; uniform float uSpin,uHot,uPulse; varying vec2 vUv;
void main(){
  vec2 p=(vUv-0.5)*2.0; float r=length(p); float an=atan(p.y,p.x);
  float core=exp(-r*r*5.0); float spokes=pow(abs(sin((an-uSpin)*3.0)),3.0)*smoothstep(0.2,0.65,r)*(1.0-smoothstep(0.82,1.0,r));
  float ring=exp(-pow((r-0.6)*9.0,2.0)); float rim=smoothstep(0.78,1.0,r)*(1.0-smoothstep(0.96,1.0,r));
  float ticks=smoothstep(0.55,0.9,abs(sin((an-uSpin)*6.0)))*smoothstep(0.66,0.74,r)*(1.0-smoothstep(0.8,0.86,r));
  float a=core*1.2+spokes*0.45+ring*0.5+rim*0.3+ticks*0.8+0.06; vec3 c=mix(uCol,vec3(1.0,0.15,0.08),uHot);
  c=c*(1.0+uPulse*0.9)+vec3(core*0.35);
  gl_FragColor=vec4(c,min(1.0,a*(1.0-smoothstep(0.96,1.0,r)))); ${GLSL_OUT}
}`;

const HALO_FS = `uniform vec3 uCol; uniform float uSpin,uAmp; varying vec2 vUv;
void main(){ vec2 p=(vUv-0.5)*2.0; float r=length(p); float an=atan(p.y,p.x);
  float ring=exp(-pow((r-0.8)*26.0,2.0)); float seg=0.45+0.55*smoothstep(-0.2,0.6,sin(an*5.0+uSpin)); float thin=exp(-pow((r-0.64)*34.0,2.0))*(0.5+0.5*sin(an*9.0-uSpin*0.7));
  float a=(ring*seg+thin*0.55)*uAmp*(1.0-smoothstep(0.92,1.0,r)); gl_FragColor=vec4(uCol*1.6,min(1.0,a)); ${GLSL_OUT} }`;
const radialTex = () => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};

const TN = 30;
const _cl = { x: 0, y: 0 };

// closest point on a capsule's centre segment
function segPoint(s, x, y, out) {
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1, l2 = dx * dx + dy * dy; let t = l2 > 0 ? ((x - s.x1) * dx + (y - s.y1) * dy) / l2 : 0; t = clamp(t, 0, 1);
  out.x = s.x1 + dx * t; out.y = s.y1 + dy * t;
}

// bounces a free disc {x,y,vx,vy} off the capsule solids (gates are players-only)
function collide(map, d) {
  const R = DISC.R, list = map.solids || []; let hit = -1;
  for (let i = 0; i < list.length; i++) {
    const s = list[i]; if (s.kind === 'gate') continue;
    segPoint(s, d.x, d.y, _cl);
    const dx = d.x - _cl.x, dy = d.y - _cl.y, rr = s.r + R, dd = Math.hypot(dx, dy);
    if (dd < rr && dd > 1e-3) {
      const nx = dx / dd, ny = dy / dd; d.x = _cl.x + nx * rr; d.y = _cl.y + ny * rr;
      const vn = d.vx * nx + d.vy * ny; if (vn < 0) { const e = s.e == null ? 0.8 : s.e; d.vx -= (1 + e) * vn * nx; d.vy -= (1 + e) * vn * ny; hit = i; }
    }
  }
  return hit;
}

export class DiscView {
  constructor(renderer) {
    this.r = renderer; this.on = false; this.map = null; this.st = null; this.clock = 0; this.fno = 0; this.gx = 0; this.gz = 0; this.cx = 0; this.cy = 0;
    this.onSfx = null; this.goal = null; this.barriers = []; this.barT = -9;
    const group = this.group = new THREE.Group(); group.visible = false; renderer.scene.add(group);
    this.fx = new QuadPool(200, true, 7); this.fxN = new QuadPool(48, false, 3, 40);
    group.add(this.fx.mesh, this.fxN.mesh);
    this._c = new THREE.Color(); this._rc = new THREE.Color(); this._hot = new THREE.Color(3.4, 0.6, 0.25); this.dc = new THREE.Color(1, 1, 1);
    // disc
    this.discG = new THREE.Group(); this.discIn = new THREE.Group(); this.discG.add(this.discIn); group.add(this.discG);
    // layered hover disc: dark bevelled metal body, emissive rim + inner ring, energized face, counter-rotating halo ring
    const prof = [[0.0, -0.22], [1.9, -0.22], [2.25, -0.08], [2.35, 0.04], [2.2, 0.2], [1.5, 0.27], [0.0, 0.27]].map((p) => new THREE.Vector2(p[0], p[1]));
    this.bodyMat = new THREE.MeshStandardMaterial({ color: 0x232a3c, metalness: 0.85, roughness: 0.32, envMapIntensity: 1.6 });
    this.body = new THREE.Mesh(new THREE.LatheGeometry(prof, 36), this.bodyMat);
    this.rimMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3, 3), toneMapped: false });
    this.rim = new THREE.Mesh(new THREE.TorusGeometry(2.08, 0.12, 6, 48), this.rimMat); this.rim.rotation.x = Math.PI / 2; this.rim.position.y = 0.14;
    this.inMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 2, 2), toneMapped: false });
    this.inner = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.07, 6, 40), this.inMat); this.inner.rotation.x = Math.PI / 2; this.inner.position.y = 0.29;
    this.faceMat = new THREE.ShaderMaterial({ vertexShader: FACE_VS, fragmentShader: FACE_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uCol: { value: new THREE.Color(1, 1, 1) }, uSpin: { value: 0 }, uHot: { value: 0 }, uPulse: { value: 0 } } });
    this.face = new THREE.Mesh(new THREE.CircleGeometry(2.0, 40), this.faceMat); this.face.rotation.x = -Math.PI / 2; this.face.position.y = 0.3;
    this.ringMat = new THREE.ShaderMaterial({ vertexShader: FACE_VS, fragmentShader: HALO_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uCol: { value: new THREE.Color(1, 1, 1) }, uSpin: { value: 0 }, uAmp: { value: 0.6 } } });
    this.ringM = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 7.2), this.ringMat); this.ringM.rotation.x = -Math.PI / 2; this.ringM.position.y = 0.1;
    this.haloTex = radialTex();
    this.haloMat = new THREE.SpriteMaterial({ map: this.haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, color: new THREE.Color(2, 2, 2) });
    this.halo = new THREE.Sprite(this.haloMat); this.halo.scale.set(9, 9, 1);
    this.discIn.add(this.body, this.rim, this.inner, this.face, this.ringM, this.halo); this.discIn.scale.setScalar(1.0);
    // trail ribbon
    const tg = this.trailGeo = new THREE.BufferGeometry();
    this.trP = new Float32Array(TN * 2 * 3); this.trT = new Float32Array(TN * 2 * 3);
    tg.setAttribute('position', new THREE.BufferAttribute(this.trP, 3).setUsage(THREE.DynamicDrawUsage)); tg.setAttribute('aT', new THREE.BufferAttribute(this.trT, 3).setUsage(THREE.DynamicDrawUsage));
    const ti = []; for (let i = 0; i < TN - 1; i++) { const a = i * 2; ti.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } tg.setIndex(ti);
    this.trailMat = new THREE.ShaderMaterial({ vertexShader: TRAIL_VS, fragmentShader: TRAIL_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uCol: { value: new THREE.Color(1, 1, 1) } } });
    this.trail = new THREE.Mesh(tg, this.trailMat); this.trail.frustumCulled = false; this.trail.renderOrder = 8; group.add(this.trail);
    this.tx = new Float32Array(TN); this.tz = new Float32Array(TN); this.tt = new Float32Array(TN); this.ts = new Float32Array(TN); this.tn = 0;
    this.ds = { x: 0, y: 0, vx: 0, vy: 0 };
    this.pred = { on: false, t: 0, x: 0, y: 0, vx: 0, vy: 0, acc: 0 }; this.corr = { x: 0, y: 0 }; this.fs = { x: 0, y: 0, vx: 0, vy: 0 };
    this.jetAcc = new Float32Array(16); this.windT = new Float32Array(16); this.immT = new Float32Array(16); this.lastPts = { pts: 2, t: -9 };
    this.txt = new FloatText(group);
    this.reset();
    this.hud = new DiscHud(renderer, this);
    // the indicators must use exactly the camera the frame is rendered with: the renderer calls this right after it places the camera
    const cam = renderer.camera, orig = cam.updateProjectionMatrix.bind(cam);
    cam.updateProjectionMatrix = () => { orig(); if (this.on && this.hud.pending) { cam.updateMatrixWorld(true); this.hud.apply(); } };
  }

  reset() {
    this.rx = 0; this.ry = 0; this.rInit = false; this.lastTeam = -1; this.tn = 0;
    this.stretch = 0; this.pop = 0; this.windup = 0; this.chStart = -1; this.localThrowAt = -9; this.fullAt = 0; this.warnPh = 0; this.heldH = 1.9; this.spin = 0; this.owner = -1;
    this.pred.on = false; this.corr.x = this.corr.y = 0; this.goalFlash = [0, 0]; this.bannerFlash = [0, 0]; this.impI = 0; this.chargeFx = 0; this.sparkAcc = 0; this.hitF = 0; this.corrPending = false;
    this.jetAcc.fill(0);
    if (this.st) { this.st.pulse.fill(0); const a = this.st.uniforms.uAmp.value; a[0] = a[1] = a[2] = 0; }
  }

  // -------------------------------------------------------------- map
  buildStatic(map, group) { return buildStatic(map, group); }

  setMap(map) {
    this.setMapScene();
    if (!map || map.kind !== 'disc') { this.deactivate(); return; }
    if (this.on && this.map && this.map.id === map.id && this.map.w === map.w && this.map.h === map.h) { this.map = map; this.group.visible = true; this.syncOrigin(); this.hideArena(); return; }
    this.deactivate();
    this.map = map; this.cx = map.w / 2; this.cy = map.h / 2; this.goal = goalGeom(map); this.barriers = (map.solids || []).filter((s) => s.kind === 'barrier');
    this.themed = !!(map.theme && WORLDS[map.theme.world]);
    this.st = buildStatic(map, this.group, this.themed);
    if (this.themed) { const key = map.theme.world; this.r.applyWorld(key); loadWorld(key).then((props) => { if (this.on && this.map === map && !this.world) this.world = buildWorld(map, key, props, this.group); }).catch((e) => console.warn('world failed', e)); } else this.r.applyWorld(null);
    this.on = true; this.group.visible = true; this.reset(); this.syncOrigin(); this.hideArena();
    this.hud.setMap(map);
  }

  hideArena() { const A = this.r.arena; if (A && A.walls) for (const g of A.walls) g.visible = false; }

  deactivate() {
    this.on = false; this.group.visible = false;
    if (this.st) { this.st.dispose(); this.st = null; }
    if (this.world) { this.world.dispose(); this.world = null; }
    this.fx.n = 0; this.fx.end(); this.fxN.n = 0; this.fxN.end(); this.map = null;
    for (const t of this.fx.tr) t.life = 0; for (const t of this.fxN.tr) t.life = 0;
    this.hud.setMap(null);
  }

  // The renderer calls dispose() before every setMap(): release the map content and detach, but stay reusable.
  dispose() { this.hud.dispose(); this.deactivate(); this.r.scene.remove(this.group); }
  setMapScene() { if (this.group.parent !== this.r.scene) this.r.scene.add(this.group); }
  destroy() {
    this.dispose(); this.txt.dispose(); this.fx.dispose(); this.fxN.dispose();
    for (const g of [this.body.geometry, this.rim.geometry, this.inner.geometry, this.face.geometry, this.ringM.geometry, this.trailGeo]) g.dispose();
    for (const m of [this.bodyMat, this.rimMat, this.inMat, this.faceMat, this.ringMat, this.haloMat, this.trailMat]) m.dispose();
    this.haloTex.dispose(); disposeFloorCache();
  }

  syncOrigin() {
    const r = this.r;
    if (r.simToWorld && this.map) { const p = r.simToWorld(this.cx, this.cy); this.gx = p.x; this.gz = p.z; } else { this.gx = 0; this.gz = 0; }
    this.group.position.set(this.gx, 0, this.gz);
  }

  lx(x) { return (x - this.cx) * K; }
  lz(y) { return (y - this.cy) * K; }
  wx(x) { return this.gx + (x - this.cx) * K; }
  wz(y) { return this.gz + (y - this.cy) * K; }
  sfx(name, x, y, s) { if (this.onSfx) this.onSfx(name, this.wx(x), this.wz(y), s); }
  slow(t, s) { const r = this.r; if ('slowT' in r && r.slowT < t) { r.slowT = t; r.slowScale = s; } }
  shake(v) { const r = this.r; r.shake = Math.max(r.shake || 0, v); }
  qs() { return QS[clamp(this.r.quality ?? 2, 0, 2)]; }
  spark(x, y, z, vx, vy, vz, life, size, col, mul, bounce = 0.4, grav = 34) { this._c.copy(col).multiplyScalar(mul); this.r.sparks.spawn(x, y, z, vx, vy, vz, life, size, this._c, bounce, grav); }
  light(x, z, col, power) { if (this.r.flashLight) this.r.flashLight(x, 4, z, col.getHex(), power); }
  wring(x, z, col, size, life) { if (this.r.ring) this.r.ring(x, z, col.getHex(), size, life); }
  teamOf(cl, id) { const m = cl && cl.meta && cl.meta[id]; return m ? m.team : -1; }
  pwx(id, x) { const v = this.r.pv && this.r.pv[id]; return v && v.root ? v.root.position.x : this.wx(x); }
  pwz(id, y) { const v = this.r.pv && this.r.pv[id]; return v && v.root ? v.root.position.z : this.wz(y); }

  // -------------------------------------------------------------- events
  handle(e, cl) {
    if (!this.on) return;
    const qs = this.qs();
    switch (e.type) {
      case EV.THROW: this.onThrow(e, cl); break;
      case EV.CATCH: {
        const t = this.teamOf(cl, e.a), col = teamCol(t), x = this.wx(e.x), z = this.wz(e.y), icp = e.b === 1;
        this.lastTeam = t; this.pop = 1;
        this.wring(x, z, col, icp ? 22 : 15, icp ? 0.55 : 0.4);
        this.fx.spawn(7, this.lx(e.x), 2.2, this.lz(e.y), 0, 4, icp ? 13 : 9, 0.22, cW, 2.4, 1, 1.5, true);
        this.fx.spawn(1, this.lx(e.x), 0.2, this.lz(e.y), 0, icp ? 16 : 11, 3, 0.2, col, 2.6, 1, 0.8);
        this.fx.spawn(1, this.lx(e.x), 0.2, this.lz(e.y), 0, 3, icp ? 16 : 10, 0.4, col, 2.2, 0.9);
        const n = Math.ceil((icp ? 30 : 12) * qs);
        for (let i = 0; i < n; i++) { const a = rnd(0, TAU), sp = rnd(8, icp ? 34 : 22); this.spark(x, 2, z, Math.cos(a) * sp, rnd(2, 10), Math.sin(a) * sp, rnd(0.25, 0.6), 0.5, i & 1 ? col : cW, 3); }
        if (icp) { this.wring(x, z, cW, 12, 0.35); this.shake(e.a === cl.you ? 0.7 : 0.35); this.slow(0.07, 0.3); this.light(x, z, col, 1800); } else this.shake(e.a === cl.you ? 0.25 : 0.1);
        this.sfx('discCatch', e.x, e.y, icp ? 1 : 0.4);
        break;
      }
      case EV.STEAL: {
        const ta = this.teamOf(cl, e.a), tb = this.teamOf(cl, e.b), col = teamCol(ta);
        const ax = this.pwx(e.a, e.x), az = this.pwz(e.a, e.y), vx = this.pwx(e.b, e.x), vz = this.pwz(e.b, e.y);
        const ang = Math.atan2(vz - az, vx - ax), mx = (ax + vx) / 2 - this.gx, mz = (az + vz) / 2 - this.gz;
        this.lastTeam = ta; this.pop = 1;
        this.fx.spawn(4, mx, 1.4, mz, ang - 0.5, 12, 15, 0.32, col, 3.2, 1, 1, false, 0, 1);
        this.fx.spawn(4, mx, 1.6, mz, ang + 0.4, 10, 13, 0.28, cW, 3, 0.8, 1, false, 0, 1);
        this.fx.spawn(7, vx - this.gx, 2.6, vz - this.gz, 0, 4, 12, 0.22, cW, 2.8, 1, 1.5, true);
        this.fx.spawn(6, mx, 2.2, mz, ang, Math.hypot(vx - ax, vz - az) * 1.05, Math.hypot(vx - ax, vz - az) * 1.05, 0.22, cW, 3.4, 1, 1.2, false, 0, 0, 0, 0.35);
        this.fx.spawn(6, mx, 2.0, mz, ang, Math.hypot(vx - ax, vz - az) * 1.05, Math.hypot(vx - ax, vz - az) * 1.05, 0.3, col, 3, 0.9, 1.4, false, 0, 0, 0, 0.7);
        if (this.r.bolt) this.r.bolt(ax, az, vx, vz, col.getHex(), 2.6, 2, 0.2, 0.7);
        const n = Math.ceil(34 * qs);
        for (let i = 0; i < n; i++) { const a = ang + rnd(-0.9, 0.9), sp = rnd(10, 36); this.spark(vx, 2.2, vz, Math.cos(a) * sp, rnd(2, 12), Math.sin(a) * sp, rnd(0.25, 0.7), 0.55, i % 3 ? col : cRed, 3.2); }
        this.wring(vx, vz, tb >= 0 ? teamCol(tb) : cW, 14, 0.4); this.light(vx, vz, col, 2200);
        this.shake(0.55); this.slow(0.09, 0.28);
        this.sfx('discSteal', e.x, e.y, 0.8);
        break;
      }
      case EV.DROP: {
        const x = this.wx(e.x), z = this.wz(e.y), over = e.b === 1;
        this.fx.spawn(1, this.lx(e.x), 0.2, this.lz(e.y), 0, 3, over ? 30 : 12, over ? 0.7 : 0.35, over ? cRed : cW, 2.6, 1);
        const n = Math.ceil((over ? 70 : 14) * qs);
        for (let i = 0; i < n; i++) { const a = rnd(0, TAU), sp = rnd(8, over ? 46 : 20); this.spark(x, 2, z, Math.cos(a) * sp, rnd(3, 16), Math.sin(a) * sp, rnd(0.3, 0.9), 0.55, over && i & 1 ? cHot : over ? cRed : cW, 3.4); }
        if (over) { this.wring(x, z, cRed, 40, 0.8); this.wring(x, z, cHot, 24, 0.5); this.light(x, z, cRed, 3500); this.shake(1.0); this.slow(0.1, 0.3); this.fx.spawn(7, this.lx(e.x), 2.5, this.lz(e.y), 0, 6, 22, 0.35, cHot, 3, 1, 1.5, true); }
        this.stretch = 0.5;
        break;
      }
      case EV.BOUNCE: this.onBounce(e, cl); break;
      case EV.GOAL: this.onGoal(e, cl); break;
      case DSTUN: this.onStun(e, cl); break;
      case STUN: if (e.b === 8) this.onBlindside(e, cl); else if (e.b === 9) this.onWhiff(e, cl); break;
      case POINTS: this.onPoints(e, cl); break;
      case EV.ROUND_START:
        this.tn = 0; this.lastTeam = -1; this.rInit = false; this.pred.on = false;
        this.fx.spawn(1, 0, 0.2, 0, 0, 8, 60, 0.9, cW, 1.8, 0.8);
        break;
      default: break;
    }
  }

  stunR() { return ((DISC.STUN_REACH || 115) + 14) * K; }
  fanCell() { return 100 + Math.round((DISC.STUN_HALF || 0.87) * 100); }

  // stunner a swings a narrow cone along its aim (DISC.STUN_HALF each side, DISC.STUN_REACH long); b = enemies hit
  onStun(e, cl) {
    const hit = e.b > 0, snap = cl.latest, pl = snap && snap.players[e.a], ang = pl ? pl.aimA : 0, team = this.teamOf(cl, e.a), col = teamCol(team);
    const px = this.pwx(e.a, e.x) - this.gx, pz = this.pwz(e.a, e.y) - this.gz, R = this.stunR(), half = DISC.STUN_HALF || 0.87, cell = this.fanCell();
    this.fx.spawn(cell, px, 1.6, pz, ang, R * 2.1, R * 2.1, hit ? 0.3 : 0.26, hit ? cW : col, hit ? 3 : 1.6, hit ? 1 : 0.45, 1.2, false, 0.15, 1);
    if (hit) {
      this.fx.spawn(cell, px, 1.7, pz, ang, R * 1.6, R * 2.2, 0.22, col, 3.4, 1, 1.2, false, 0.1, 1);
      const wx = px + this.gx + Math.cos(ang) * R * 0.8, wz = pz + this.gz + Math.sin(ang) * R * 0.8;
      this.fx.spawn(7, px + Math.cos(ang) * R * 0.8, 2.4, pz + Math.sin(ang) * R * 0.8, 0, 4, 12, 0.2, cW, 2.8, 1, 1.5, true);
      const n = Math.ceil(26 * this.qs());
      for (let i = 0; i < n; i++) { const a = ang + rnd(-half, half), sp = rnd(14, 40); this.spark(this.gx + px, 2.2, this.gz + pz, Math.cos(a) * sp, rnd(1, 8), Math.sin(a) * sp, rnd(0.2, 0.5), 0.5, i & 1 ? col : cW, 3.4); }
      this.wring(wx, wz, col, 14, 0.4); this.light(wx, wz, col, 1800);
      this.shake(e.a === cl.you ? 0.7 : 0.45);
    } else {
      this.shake(0.05);
      // a target that dashed or jetted through the swing is immune: tag it
      if (snap && pl) {
        const reach = (DISC.STUN_REACH || 115) + 30;
        for (let i = 0; i < snap.players.length; i++) {
          const q = snap.players[i]; if (i === e.a || !q.alive || this.teamOf(cl, i) === team || !(q.dashing || q.jetting)) continue;
          const dx = q.x - pl.x, dy = q.y - pl.y, dd = Math.hypot(dx, dy); if (dd > reach) continue;
          let da = Math.atan2(dy, dx) - ang; da = Math.abs(Math.atan2(Math.sin(da), Math.cos(da))); if (da > half + 0.35 && dd > 40) continue;
          const tx = this.pwx(i, q.x) - this.gx, tz = this.pwz(i, q.y) - this.gz;
          this.txt.spawn('DODGED', tx, 10, tz, '#9ff0ff', 4.2, 0.9, 4); this.fx.spawn(1, tx, 0.3, tz, 0, 3, 11, 0.3, cW, 2, 0.8); break;
        }
      }
    }
    this.sfx('discStun', e.x, e.y, hit ? 1 : 0.35);
  }

  // the attacker whiffed (a = attacker, staggered): small tag and a dizzy puff
  onWhiff(e, cl) {
    const x = this.pwx(e.a, e.x), z = this.pwz(e.a, e.y), lxp = x - this.gx, lzp = z - this.gz;
    this.txt.spawn('WHIFF', lxp, 10, lzp, '#ffd98a', 4, 1.0, 4);
    this.fx.spawn(1, lxp, 0.3, lzp, 0, 4, 12, 0.35, this._c.setRGB(1, 0.85, 0.4), 2, 0.8);
    const n = Math.ceil(10 * this.qs()); for (let i = 0; i < n; i++) { const a = (i / n) * TAU + rnd(0, 0.5); this.spark(x + Math.cos(a) * 1.6, 7.2, z + Math.sin(a) * 1.6, -Math.sin(a) * 5, rnd(0.5, 3), Math.cos(a) * 5, rnd(0.4, 0.8), 0.45, i & 1 ? cHot : cW, 2.6, 0.1, 1); }
  }

  // ripple on the barrier fields when a holder is pushed against one
  checkBarrier(d, clock) {
    const st = this.st; if (!st || clock - (this.barT || -9) < 0.7) return;
    for (const s of this.barriers) {
      const dx = s.x2 - s.x1, dy = s.y2 - s.y1, l2 = dx * dx + dy * dy, t = clamp(((d.x - s.x1) * dx + (d.y - s.y1) * dy) / (l2 || 1), 0, 1), px = s.x1 + dx * t, py = s.y1 + dy * t;
      if (Math.hypot(d.x - px, d.y - py) < s.r + DISC.R + 10) { this.barT = clock; st.barrierHit(this.lx(px), this.lz(py), 0.9, clock); this.fx.spawn(1, this.lx(px), 0.2, this.lz(py), 0, 3, 11, 0.3, this._c.setRGB(0.7, 0.55, 1), 2.2, 0.9); return; }
    }
  }

  setMinimap(on) { this.hud.setMinimap(on); }
  // victim a was hit from behind: stronger flash and a small floating tag
  onBlindside(e, cl) {
    const x = this.pwx(e.a, e.x), z = this.pwz(e.a, e.y), lxp = x - this.gx, lzp = z - this.gz;
    this.fx.spawn(7, lxp, 3, lzp, 0, 6, 18, 0.26, cW, 3.2, 1, 1.4, true);
    this.fx.spawn(1, lxp, 0.2, lzp, 0, 4, 20, 0.45, cHot, 3, 1);
    this.wring(x, z, cHot, 20, 0.5); this.light(x, z, cHot, 2400); this.shake(0.5); this.slow(0.06, 0.3);
    const n = Math.ceil(24 * this.qs()); for (let i = 0; i < n; i++) { const a = rnd(0, TAU), sp = rnd(10, 36); this.spark(x, 3, z, Math.cos(a) * sp, rnd(2, 14), Math.sin(a) * sp, rnd(0.25, 0.6), 0.55, i & 1 ? cHot : cW, 3.4); }
    this.txt.spawn('BLINDSIDE', lxp, 10, lzp, '#ffb347', 5, 1.2, 5);
  }

  // scored points (arrives just before GOAL): floating text at the goal, goal burst scaled by the points
  onPoints(e, cl) {
    const gg = this.goal, top = e.y < this.map.h / 2, gy = top ? gg.topY : gg.botY, pts = e.b || 2, big = pts >= 3, col = teamCol(e.a);
    this.lastPts.pts = pts; this.lastPts.t = this.clock;
    const z = this.lz(gy) + (top ? 7 : -7);
    if (big) { this.txt.spawn('+3 LONG SHOT', 0, 9, z, '#ffd24a', 9, 2.2, 10); this.fx.spawn(1, 0, 0.2, this.lz(gy), 0, 8, 90, 1.2, this._c.set('#ffd24a'), 2.8, 1); }
    else this.txt.spawn('+2', 0, 9, z, col === cA ? '#7fefff' : '#ff9af5', 7, 1.6, 8);
  }

  onThrow(e, cl) {
    const me = cl.you >= 0 && e.a === cl.you;
    if (me && this.clock - this.localThrowAt < 0.8) return;
    const sn = cl.latest, pl = sn && sn.players[e.a], d = sn && sn.disc;
    let ang = pl ? pl.aimA : 0;
    if (d && d.owner < 0 && d.vx * d.vx + d.vy * d.vy > 40000) ang = Math.atan2(d.vy, d.vx);
    this.throwFx(e.x, e.y, ang, clamp((e.b * 8 - DISC.THROW_MIN) / (DISC.THROW_MAX - DISC.THROW_MIN), 0, 1), me, this.teamOf(cl, e.a));
    this.lastTeam = this.teamOf(cl, e.a);
  }

  throwFx(x, y, ang, pw, me, team) {
    const col = teamCol(team), wx = this.wx(x), wz = this.wz(y), qs = this.qs();
    this.stretch = 0.6 + pw * 0.8; this.windup = 0;
    this.fx.spawn(7, this.lx(x), 2.3, this.lz(y), 0, 4, 10 + pw * 9, 0.2, cW, 2.6 + pw, 1, 1.5, true);
    this.fx.spawn(7, this.lx(x), 0.25, this.lz(y), ang, 5, 14 + pw * 10, 0.22, col, 2.4, 0.9);
    this.fx.spawn(1, this.lx(x), 0.2, this.lz(y), 0, 3, 9 + pw * 9, 0.38, col, 2.6, 1);
    this.wring(wx, wz, col, 10 + pw * 14, 0.45);
    const n = Math.ceil((8 + pw * 20) * qs);
    for (let i = 0; i < n; i++) { const a = ang + rnd(-0.45, 0.45), sp = rnd(14, 28 + pw * 46); this.spark(wx, 2, wz, Math.cos(a) * sp, rnd(0, 5), Math.sin(a) * sp, rnd(0.2, 0.5), 0.5, i & 1 ? col : cW, 3.4, 0.2, 6); }
    this.shake(me ? 0.18 + pw * 0.5 : 0.05 + pw * 0.15);
    if (me && pw > 0.75) this.slow(0.04, 0.3);
    if (pw > 0.6) this.light(wx, wz, col, 1200 + pw * 1400);
    this.sfx('discThrow', x, y, pw);
  }

  // nearest capsule of the given kinds to a contact point; returns index (or -1) and writes the outward normal into this.nrm
  nearest(x, y, kinds) {
    const list = this.map.solids || [], R = DISC.R; let best = -1, bd = 1e9;
    for (let i = 0; i < list.length; i++) {
      const s = list[i]; if (kinds.indexOf(s.kind) < 0) continue;
      segPoint(s, x, y, _cl); const dx = x - _cl.x, dy = y - _cl.y, d = Math.abs(Math.hypot(dx, dy) - s.r - R);
      if (d < bd) { bd = d; best = i; const l = Math.hypot(dx, dy) || 1; this.nx = dx / l; this.ny = dy / l; }
    }
    return best;
  }

  onBounce(e, cl) {
    const map = this.map, R = DISC.R, kind = e.a, sp = clamp(e.b * 8 / 1500, 0, 1), qs = this.qs(), st = this.st;
    this.nx = 0; this.ny = 1;
    let si = -1, pin = false;
    if (kind === 0) si = this.nearest(e.x, e.y, ['wall']);
    else if (kind === 1) si = this.nearest(e.x, e.y, ['bumper', 'barrier']);
    else if (kind === 2 || kind === 4) si = this.nearest(e.x, e.y, kind === 4 ? ['cage', 'post'] : ['post', 'cage']);
    else { const a = rnd(0, TAU); this.nx = Math.cos(a); this.ny = Math.sin(a); }
    const nx = this.nx, ny = this.ny, solid = si >= 0 ? map.solids[si] : null;
    if (solid) pin = (solid.e || 0) >= 1;
    if (solid && solid.kind === 'barrier' && st) { st.barrierHit(this.lx(e.x), this.lz(e.y), 0.7 + sp * 1.3, this.clock); this.fx.spawn(1, this.lx(e.x), 0.2, this.lz(e.y), 0, 3, 10 + sp * 8, 0.35, this._c.setRGB(0.7, 0.55, 1), 2.4, 1); }
    const hx = e.x - nx * R, hy = e.y - ny * R, col = this.dc, wxp = this.wx(e.x), wzp = this.wz(e.y);
    if (st && si >= 0) {
      const id = st.pids[si];
      if (id >= 0 && id < 38) st.pulse[id] = Math.max(st.pulse[id], kind === 1 ? (pin ? 0.9 + sp * 0.9 : 0.35 + sp * 0.4) : 0.5 + sp * 0.6);
      st.pulse[38] = Math.max(st.pulse[38], 0.12 + sp * 0.3);
    }
    const n = Math.ceil((3 + sp * 15) * qs * (kind === 1 ? (pin ? 1.5 : 1.0) : 1));
    const base = Math.atan2(ny, nx);
    for (let i = 0; i < n; i++) { const a = base + rnd(-1.15, 1.15), s2 = 6 + sp * 34 * Math.random() + rnd(0, 8); this.spark(this.wx(hx), 1.4 + rnd(0, 0.8), this.wz(hy), Math.cos(a) * s2, rnd(1, 9), Math.sin(a) * s2, rnd(0.2, 0.55), 0.45, i & 3 ? col : cW, 3.4); }
    this.fx.spawn(0, this.lx(hx), 0.9, this.lz(hy), 0, 3 + sp * 3, 6 + sp * 7, 0.2, kind === 1 ? cW : col, 3, 1, 2);
    if (sp > 0.3 || kind === 1) this.fx.spawn(7, this.lx(hx), 1.5, this.lz(hy), 0, 2.5, 4 + sp * 7, 0.15, cW, 2.8, 1, 1.5, true);
    if (kind === 0 && sp > 0.18) this.fxN.spawn(0, this.lx(hx) + nx * 0.4, 0.09, this.lz(hy) + ny * 0.4, 0, 2.2 + sp * 2.5, 2.2 + sp * 2.5, 7, cK, 1, 0.4 + sp * 0.25, 0.6);
    if (kind === 1) {
      const strong = pin ? 1 : 0.5;
      this.fx.spawn(1, this.lx(e.x), 0.2, this.lz(e.y), 0, 4, (12 + sp * 10) * (0.7 + strong * 0.5), 0.4, this._c.set(this.map.theme.accent), 2.6, 1);
      this.wring(wxp, wzp, cW, (12 + sp * 8) * (0.7 + strong * 0.5), 0.4); this.shake((0.12 + sp * 0.2) * strong * 1.3); this.hitF = 0.8 * strong;
      if (pin) this.light(wxp, wzp, col, 600 + sp * 900);
    } else if (kind === 2 || kind === 4) { this.wring(wxp, wzp, cW, 8, 0.3); this.shake(0.1 + sp * 0.15); if (kind === 4 && st) this.addImpact(this.lx(e.x), 1.9, this.lz(e.y), 0.5 + sp); }
    else if (kind === 0) this.shake(0.04 + sp * 0.18);
    this.stretch = Math.max(this.stretch, 0.15 + sp * 0.2);
    this.sfx(kind === 1 ? 'discBounceBumper' : kind === 2 || kind === 4 ? 'discBouncePost' : 'discBounceWall', e.x, e.y, sp);
  }

  addImpact(x, y, z, amp) {
    const u = this.st && this.st.uniforms; if (!u) return;
    const i = this.impI; this.impI = (i + 1) % 3;
    u.uImp.value[i].set(x, y, z, this.clock); u.uAmp.value[i] = amp;
  }

  onGoal(e, cl) {
    const gg = this.goal, top = e.y < this.map.h / 2, side = top ? 0 : 1, col = teamCol(e.a), qs = this.qs(), dz = top ? 1 : -1;
    const gy = top ? gg.topY : gg.botY, gl = this.lz(gy), wxp = this.wx(e.x), wzp = this.wz(e.y), hwk = gg.hw * K;
    this.goalFlash[side] = 1; this.bannerFlash[side] = 1;
    this.addImpact(this.lx(e.x), 1.9, this.lz(e.y), 2.2);
    this.fx.spawn(7, this.lx(e.x), 3, gl, 0, 8, 40, 0.5, col, 3.2, 1, 1.4, true);
    this.fx.spawn(1, 0, 0.2, gl, 0, 10, 70, 1.0, col, 2.6, 1);
    this.fx.spawn(1, 0, 0.22, gl, 0, 6, 40, 0.7, cW, 2.2, 1);
    this.wring(this.gx, this.gz + gl, col, 80, 1.0); this.wring(this.gx, this.gz + gl, cW, 40, 0.6);
    this.light(this.gx, this.gz + gl - dz * 6, col, 4500);
    const pm = this.clock - this.lastPts.t < 1.5 && this.lastPts.pts >= 3 ? 1.6 : 1;
    this.shake((e.b === cl.you ? 1.6 : 1.2) * (pm > 1 ? 1.3 : 1)); this.slow(0.5, 0.35);
    const conf = this.r.confetti, nc = Math.ceil(70 * qs * pm), tmp = this._c;
    for (let c = 0; c < 2; c++) {
      const sx = c ? 1 : -1;
      for (let i = 0; i < nc && conf; i++) {
        const pick = i % 3 === 0 ? cW : i % 3 === 1 ? col : (i & 1 ? cHot : col);
        tmp.copy(pick).multiplyScalar(rnd(1.8, 2.8));
        conf.spawn(this.gx + sx * hwk + rnd(-1, 1), 4.5, this.gz + gl, -sx * rnd(4, 18) + rnd(-3, 3), rnd(18, 38), dz * rnd(10, 30) + rnd(-4, 4), rnd(3.5, 5.5), rnd(0.35, 0.6), rnd(0.3, 0.55), tmp, 2.4);
      }
    }
    const ns = Math.ceil(90 * qs * pm);
    for (let i = 0; i < ns; i++) { const a = rnd(0, TAU), sp = rnd(10, 50); this.spark(wxp, 2.5, wzp, Math.cos(a) * sp, rnd(4, 24), Math.sin(a) * sp, rnd(0.5, 1.4), 0.6, i & 1 ? col : cW, 3.6); }
    this.sfx('discGoal', e.x, e.y, 1);
  }

  // -------------------------------------------------------------- per frame
  pressing(cl) {
    const i = cl.input; if (!i) return false;
    if (i.mouse && i.mouse.down) return true;
    const k = i.keys; if (k && (k.has('KeyK') || k.has('Enter'))) return true;
    if (navigator.getGamepads) { const gp = navigator.getGamepads(); for (let j = 0; j < gp.length; j++) { const g = gp[j]; if (g && g.connected && ((g.buttons[7] && g.buttons[7].pressed) || (g.buttons[5] && g.buttons[5].pressed))) return true; } }
    return false;
  }

  // one 1/60 s step of a free disc: drag then capsule bounces
  step(ds, h) {
    ds.x += ds.vx * h; ds.y += ds.vy * h; const k = Math.max(0, 1 - DISC.DRAG * h); ds.vx *= k; ds.vy *= k; collide(this.map, ds);
  }

  frame(cl, now, dt) {
    if (!this.on || !this.map) return;
    if (this.hud.pending) this.hud.apply(); // the camera hook did not fire last frame
    dt = this.debugFreeze ? 0 : Math.min(dt, 0.05); this.clock += dt;
    const r = this.r, st = this.st, map = this.map, gg = this.goal, q = r.quality == null ? 2 : r.quality, qs = QS[clamp(q, 0, 2)];
    if ((this.fno++ & 15) === 0) this.syncOrigin();
    const clock = this.clock, snap = cl.latest, d = snap && snap.disc, fx = this.fx, fxN = this.fxN;
    fx.begin(dt); fxN.begin(dt);
    st.uniforms.uTime.value = clock; st.update(clock); this.txt.update(dt);
    const P = st.pulse; for (let i = 0; i < PULSE_N; i++) P[i] *= Math.exp(-dt * 6);
    if (this.world) { this.world.update(P, st.pids); this.world.drift(clock); }
    // goal-line glow strips + banners (side 0 = top goal, 1 = bottom goal)
    for (let s = 0; s < 2; s++) {
      this.goalFlash[s] *= Math.exp(-dt * 2.2); this.bannerFlash[s] *= Math.exp(-dt * 1.6); st.uniforms.uFlash.value[s] = this.goalFlash[s]; st.eng.uFlash.value[s] = this.goalFlash[s];
      const col = s === 0 ? cB : cA, gf = this.goalFlash[s], zl = this.lz(s === 0 ? gg.topY : gg.botY), m = 1.5 + gf * 3;
      if (!this.themed) fx.put(6, 0, 0.14, zl, 0, gg.hw * K * 2.1, 3.5 + gf * 6, col.r * m, col.g * m, col.b * m, 0.75 + gf * 0.25);
      const bn = st.banners[s]; bn.material.color.setScalar(1.3 + this.bannerFlash[s] * 2.2 + Math.sin(clock * 1.2 + s) * 0.05); bn.scale.setScalar(1 + this.bannerFlash[s] * 0.12);
    }
    // bumper halos (pinball bumpers glow harder)
    const list = map.solids || [], th = map.theme || {};
    for (let i = 0; i < list.length; i++) {
      const s = list[i]; if (s.kind !== 'bumper' || this.themed) continue;
      const f = P[st.pids[i]], c = this._c.set(th.accent || '#4fd8ff'), pin = (s.e || 0) >= 1, sz = (s.r * 2 + Math.hypot(s.x2 - s.x1, s.y2 - s.y1)) * K * 1.5 + 3, b = (pin ? 0.55 : 0.35) + f * 1.6;
      fx.put(0, this.lx((s.x1 + s.x2) / 2), 0.12, this.lz((s.y1 + s.y2) / 2), 0, sz, sz, c.r * b, c.g * b, c.b * b, 0.45 + f * 0.5);
    }
    // jetpack plumes (p.jetting)
    if (snap && q > 0) for (let i = 0; i < snap.players.length; i++) {
      const p = snap.players[i]; if (!p.jetting || !p.alive) continue;
      const rx = this.pwx(i, p.x), rz = this.pwz(i, p.y), bx = -Math.cos(p.face), bz = -Math.sin(p.face);
      this.jetAcc[i] += dt * 55 * qs;
      while (this.jetAcc[i] >= 1) { this.jetAcc[i] -= 1; this.spark(rx + bx * 1.0 + rnd(-0.3, 0.3), 3.6 + rnd(-0.4, 0.4), rz + bz * 1.0 + rnd(-0.3, 0.3), bx * rnd(2, 6) + rnd(-2, 2), rnd(-12, -5), bz * rnd(2, 6) + rnd(-2, 2), rnd(0.18, 0.4), 0.55, Math.random() < 0.5 ? cHot : cW, 3.2, 0.1, 6); }
      const fl = 0.8 + 0.2 * Math.sin(clock * 47 + i * 3);
      fx.put(0, rx - this.gx + bx * 2.6, 1.8, rz - this.gz + bz * 2.6, Math.atan2(bz, bx), 9 * fl, 3.2, 3.0, 1.3, 0.35, 0.75);
      fx.put(0, rx - this.gx + bx * 1.4, 1.9, rz - this.gz + bz * 1.4, Math.atan2(bz, bx), 4.5, 2.0, 3.4, 3.0, 2.6, 0.9);
      fx.put(0, rx - this.gx, 0.15, rz - this.gz, 0, 5.5, 5.5, 1.6, 0.8, 0.3, 0.4);
    }
    // stun wind-up telegraph, stun immunity ring, goal-crease slow shimmer
    if (snap) for (let i = 0; i < snap.players.length && i < 16; i++) {
      const p = snap.players[i];
      if (!p.alive) { this.windT[i] = 0; this.immT[i] = 0; continue; }
      const rx = this.pwx(i, p.x) - this.gx, rz = this.pwz(i, p.y) - this.gz, tc = teamCol(this.teamOf(cl, i));
      if (p.winding) {
        this.windT[i] += dt; const k = clamp(this.windT[i] / (DISC.STUN_WINDUP || 0.3), 0, 1), a = i === cl.you && typeof cl.input.lastAim === 'number' ? cl.input.lastAim : p.aimA, Rr = this.stunR() * 2.1;
        fx.put(this.fanCell(), rx, 1.6, rz, a, Rr, Rr, tc.r * 2.4, tc.g * 2.4, tc.b * 2.4, 0.4 + 0.5 * k, 0.15 + 0.85 * k);
      } else this.windT[i] = 0;
      if (p.immune) { this.immT[i] += dt; const a = clamp(1 - this.immT[i] / 2.5, 0, 1) * 0.55; if (a > 0.03) fx.put(1, rx, 0.45, rz, 0, 8.4, 8.4, 1.2, 1.5, 2.0, a); } else this.immT[i] = 0;
      if (p.crease) { const ph = 0.5 + 0.5 * Math.sin(clock * 3 + i); fx.put(1, rx, 0.3, rz, 0, 8 + ph * 1.5, 8 + ph * 1.5, 1.1, 0.8, 2.0, 0.35 + ph * 0.2); fx.put(0, rx, 0.28, rz, 0, 9, 9, 0.5, 0.4, 1.0, 0.3); }
    }    if (!d) { this.discG.visible = false; this.trail.visible = false; fx.end(); fxN.end(); this.hud.queue(cl, null, 0, 0); return; }

    const pr = this.pred, youId = cl.you, mineHold = youId >= 0 && d.owner === youId, pl = snap.players;
    // ---- local charge tracking + predicted release (goes exactly along the aim)
    const press = mineHold && this.pressing(cl);
    if (press) { if (this.chStart < 0) this.chStart = clock; }
    else {
      if (this.chStart >= 0 && mineHold && cl.phase === PHASE.ROUND && cl.me && !(cl.me.stun > 0) && !pr.on) this.predictThrow(cl, Math.min(1, (clock - this.chStart) / DISC.CHARGE_T));
      this.chStart = -1;
    }
    if (pr.on && (d.owner !== youId || clock - pr.t > 0.45)) { if (d.owner === -1) this.corrPending = true; pr.on = false; }
    const holder = d.owner;
    const f = mineHold ? (this.chStart >= 0 ? Math.min(1, (clock - this.chStart) / DISC.CHARGE_T) : 0) : holder >= 0 && pl[holder] ? pl[holder].charge : 0;
    if (holder >= 0) this.lastTeam = this.teamOf(cl, holder);
    // ---- disc sim-space position
    let x, y, vx = 0, vy = 0, held = false, aim = 0;
    if (pr.on && mineHold) {
      pr.acc += dt; const ds = this.ds; ds.x = pr.x; ds.y = pr.y; ds.vx = pr.vx; ds.vy = pr.vy;
      while (pr.acc >= 1 / 60) { pr.acc -= 1 / 60; this.step(ds, 1 / 60); }
      pr.x = ds.x; pr.y = ds.y; pr.vx = ds.vx; pr.vy = ds.vy; x = pr.x; y = pr.y; vx = pr.vx; vy = pr.vy;
    } else if (holder >= 0) {
      held = true;
      if (holder === youId && cl.me) { const sp = cl.selfPos(); x = sp.x; y = sp.y; aim = typeof cl.input.lastAim === 'number' ? cl.input.lastAim : pl[holder].aimA; vx = cl.me.vx || 0; vy = cl.me.vy || 0; }
      else { const rp = cl.remote(holder, now) || pl[holder]; x = rp.x; y = rp.y; aim = pl[holder].aimA; vx = pl[holder].vx; vy = pl[holder].vy; }
    } else {
      const fs = this.fs; fs.x = d.x; fs.y = d.y; fs.vx = d.vx; fs.vy = d.vy;
      let el = clamp((performance.now() - (snap.recv || performance.now())) / 1000, 0, 0.1);
      while (el > 1e-4) { const h = Math.min(el, 1 / 60); el -= h; this.step(fs, h); }
      x = fs.x; y = fs.y; vx = fs.vx; vy = fs.vy;
    }
    if (this.corrPending) { this.corrPending = false; this.corr.x = this.rx - x; this.corr.y = this.ry - y; }
    this.corr.x *= Math.exp(-dt * 7); this.corr.y *= Math.exp(-dt * 7);
    if (!pr.on) { x += this.corr.x; y += this.corr.y; }
    if (!this.rInit || Math.abs(x - this.rx) + Math.abs(y - this.ry) > 200) { this.rx = x; this.ry = y; this.rInit = true; this.tn = 0; }
    else if (held) { this.rx = x; this.ry = y; } else { this.rx += (x - this.rx) * 0.7; this.ry += (y - this.ry) * 0.7; }
    this.owner = holder;
    let dx = this.rx, dy = this.ry;
    if (held) {
      this.windup += ((holder >= 0 ? f : 0) - this.windup) * Math.min(1, dt * 18);
      // the sim decides where a held disc sits (kept out of walls and barriers): use the snapshot offset from the holder, applied to the smooth holder position
      const hp = pl[holder]; let ox = d.x - hp.x, oy = d.y - hp.y; const ol = Math.hypot(ox, oy);
      if (ol < 1e-3 || ol > 90) { ox = Math.cos(aim) * DISC.HOLD_OFF; oy = Math.sin(aim) * DISC.HOLD_OFF; } else if (this.windup > 0.01) { const k = 1 - this.windup * 12 / ol; ox *= k; oy *= k; }
      const jit = f > 0.8 ? (f - 0.8) * 2.2 * Math.sin(clock * 55) : 0;
      dx = x + ox + jit; dy = y + oy - jit * 0.6;
      this.checkBarrier(d, clock);
      this.rx = dx; this.ry = dy;
    } else this.windup *= Math.exp(-dt * 10);
    const sp = Math.hypot(vx, vy), sp01 = clamp(sp / 1100, 0, 1), L = this.lx(dx), Zl = this.lz(dy);
    // ---- disc visuals
    const tgt = this.lastTeam < 0 ? cLoose : teamCol(this.lastTeam); this.dc.lerp(tgt, Math.min(1, dt * 12));
    const warn = held && d.hold > DISC.HOLD_WARN ? clamp((d.hold - DISC.HOLD_WARN) / (DISC.HOLD_LIMIT - DISC.HOLD_WARN), 0, 1) : 0;
    this.heldH += ((held ? 3.1 : 1.9 + Math.sin(clock * 3) * 0.28 * (1 - sp01)) - this.heldH) * Math.min(1, dt * 14);
    let pulse = 0;
    if (warn > 0) {
      const fr = 1.4 + warn * 4.6, ph = this.warnPh; this.warnPh += dt * fr; if (Math.floor(this.warnPh) !== Math.floor(ph)) this.sfx('discHoldWarn', dx, dy, warn);
      pulse = 0.5 + 0.5 * Math.sin(this.warnPh * TAU);
    }
    this.pop *= Math.exp(-dt * 7); this.stretch *= Math.exp(-dt * 9); this.hitF *= Math.exp(-dt * 8);
    this.spin += dt * (5 + sp * 0.014 + f * 16 + warn * 8);
    const col = this.dc, dg = this.discG;
    dg.visible = true; dg.position.set(L, this.heldH, Zl);
    const fl = held ? aim : Math.atan2(vy, vx), str = this.stretch * sp01 * 0.9 + this.stretch * 0.25;
    dg.rotation.y = -fl; dg.scale.set(1 + str + this.pop * 0.4 + f * 0.12, 1, 1 / (1 + str * 0.4) + this.pop * 0.2);
    this.discIn.rotation.set(Math.sin(clock * 5) * 0.04 * (1 - sp01), 0, sp01 * 0.11);
    const hot = warn * (0.4 + 0.6 * pulse);
    const rc = this._rc;
    rc.setRGB(col.r, col.g, col.b).multiplyScalar(1.7 + this.pop * 1.4 + f * 1.4 + pulse * 1.6).lerp(this._hot, warn * 0.75); this.rimMat.color.copy(rc);
    this.inMat.color.setRGB(col.r, col.g, col.b).multiplyScalar(1.3 + this.pop * 1.2 + f * 1.2).lerp(this._hot, warn * 0.6);
    const fu = this.faceMat.uniforms; fu.uCol.value.copy(col); fu.uSpin.value = this.spin; fu.uHot.value = hot; fu.uPulse.value = this.pop + f + pulse * 0.8;
    const ru = this.ringMat.uniforms; ru.uCol.value.copy(col).lerp(this._hot, warn * 0.6); ru.uSpin.value = -this.spin * 0.55; ru.uAmp.value = 0.55 + sp01 * 0.3 + this.pop * 0.5 + pulse * 0.4;
    this.ringM.scale.setScalar(1 + this.pop * 0.25 + warn * 0.12 * (1 + pulse));
    this.haloMat.color.setRGB(col.r, col.g, col.b).multiplyScalar(0.4 + sp01 * 0.35 + f * 0.5 + this.pop * 0.7 + pulse * 0.8).lerp(this._hot, warn * 0.5);
    this.halo.scale.setScalar(5.5 + this.pop * 3.5 + f * 2 + pulse * 2.5 + this.hitF * 1.2);
    this.discIn.position.y = Math.sin(clock * (2.2 + sp01 * 2)) * 0.12 * (held ? 0.3 : 1);    const gm = 1 + f * 1.4 + this.pop * 1.5 + pulse * 1.5;
    fx.put(0, L, 0.13, Zl, 0, 9 + f * 2, 9 + f * 2, col.r * 0.45 * gm, col.g * 0.45 * gm, col.b * 0.45 * gm, 0.5 + 0.3 * sp01);
    fxN.put(0, L, 0.09, Zl, 0, 5.2, 5.2, 0, 0, 0, 0.45);
    this.trail.visible = q > 0;
    if (q > 0) this.updateTrail(L, Zl, this.heldH - 0.25, sp01 > 0.12 && !held ? sp01 : 0, clock, col);
    if (!held && sp01 > 0.45 && q > 0) { this.sparkAcc += dt * 40 * sp01 * qs; while (this.sparkAcc >= 1) { this.sparkAcc -= 1; this.spark(this.gx + L + rnd(-0.6, 0.6), this.heldH - 0.5, this.gz + Zl + rnd(-0.6, 0.6), -vx * K * 0.05 + rnd(-3, 3), rnd(0, 3), -vy * K * 0.05 + rnd(-3, 3), rnd(0.25, 0.5), 0.35, col, 3, 0.2, 4); } }
    // ---- throw power ring around the holder (no direction information)
    if (held && cl.phase === PHASE.ROUND && pl[holder] && !pl[holder].stunned) this.chargeUi(cl, holder, x, y, f, warn, q, qs, dt, clock, pulse);
    else this.fullAt = 0;
    if (warn > 0 && held) {
      const hx = this.lx(x), hz = this.lz(y);
      fx.put(1, hx, 0.17, hz, 0, 12 + pulse * 3, 12 + pulse * 3, 3.2 * (0.5 + pulse), 0.4, 0.3, 0.5 + warn * 0.5);
      fx.put(3, hx, 0.18, hz, -Math.PI / 2, 15, 15, 3, 0.35, 0.25, 0.85, 1 - warn);
    }
    this.hud.lastTeam = this.lastTeam; this.hud.queue(cl, snap, dx, dy);
    fx.end(); fxN.end();
  }

  chargeUi(cl, holder, x, y, f, warn, q, qs, dt, clock) {
    const fx = this.fx, mine = holder === cl.you, tc = teamCol(this.teamOf(cl, holder)), hx = this.lx(x), hz = this.lz(y), c = this._c;
    if (f < 0.5) c.copy(cW).lerp(tc, f * 2); else c.copy(tc).lerp(cHot, (f - 0.5) * 2);
    const full = f >= 0.985, pp = full ? 0.75 + 0.25 * Math.sin(clock * 22) : 1, al = mine ? 1 : 0.45, m = (mine ? 1.9 : 1.2) * pp;
    // the arc fills from the bottom up around the player: it shows power only
    fx.put(3, hx, 0.19, hz, Math.PI / 2, 13.5, 13.5, c.r * m, c.g * m, c.b * m, al * (0.6 + f * 0.4), full ? 1 : f);
    if (full) { if (clock - this.fullAt > 0.35) { this.fullAt = clock; fx.spawn(1, hx, 0.2, hz, 0, 6, 17, 0.4, c, 3, 0.9); } } else this.fullAt = 0;
    if (mine && f > 0.1 && q > 0) {
      this.chargeFx += dt * (30 * f) * qs;
      while (this.chargeFx >= 1) { this.chargeFx -= 1; const a = rnd(0, TAU), rr = rnd(5, 8), cx = this.wx(x), cz = this.wz(y); this.spark(cx + Math.cos(a) * rr, 2.6, cz + Math.sin(a) * rr, -Math.cos(a) * rr * 5, 0, -Math.sin(a) * rr * 5, 0.18, 0.35, c, 3.5, 0, 0); }
    }
  }

  predictThrow(cl, f) {
    const aim = typeof cl.input.lastAim === 'number' ? cl.input.lastAim : 0, pr = this.pred, me = cl.me, sp = cl.selfPos();
    const power = DISC.THROW_MIN + (DISC.THROW_MAX - DISC.THROW_MIN) * Math.pow(clamp(f, 0, 1), 0.85), c = Math.cos(aim), s = Math.sin(aim);
    pr.on = true; pr.t = this.clock; pr.acc = 0; this.localThrowAt = this.clock;
    pr.x = sp.x + c * DISC.HOLD_OFF; pr.y = sp.y + s * DISC.HOLD_OFF; pr.vx = c * power + ((me && me.vx) || 0) * 0.3; pr.vy = s * power + ((me && me.vy) || 0) * 0.3;
    this.throwFx(pr.x, pr.y, aim, clamp((power - DISC.THROW_MIN) / (DISC.THROW_MAX - DISC.THROW_MIN), 0, 1), true, this.teamOf(cl, cl.you));
  }

  updateTrail(x, z, y, s01, clock, col) {
    const N = TN, LIFE = 0.34;
    if (!this.debugFreeze) {
      if (this.tn === 0 || (x - this.tx[0]) ** 2 + (z - this.tz[0]) ** 2 > 0.3) {
        this.tx.copyWithin(1, 0, N - 1); this.tz.copyWithin(1, 0, N - 1); this.tt.copyWithin(1, 0, N - 1); this.ts.copyWithin(1, 0, N - 1); this.tn = Math.min(N, this.tn + 1);
      }
      this.tx[0] = x; this.tz[0] = z; this.tt[0] = clock; this.ts[0] = s01;
    }
    const n = this.tn, P = this.trP, T = this.trT;
    for (let i = 0; i < N; i++) {
      const j = Math.min(i, n - 1), a = Math.max(j - 1, 0), b = Math.min(j + 1, n - 1);
      let dx = this.tx[a] - this.tx[b], dz = this.tz[a] - this.tz[b]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const age = i < n ? (clock - this.tt[j]) / LIFE : 1, amp = i < n ? this.ts[j] : 0, hw = (1.15 * Math.pow(1 - j / N, 0.75) * (0.3 + amp * 0.7));
      for (let sd = 0; sd < 2; sd++) {
        const o = (i * 2 + sd) * 3, sg = sd ? 1 : -1;
        P[o] = this.tx[j] - dz * hw * sg; P[o + 1] = y; P[o + 2] = this.tz[j] + dx * hw * sg;
        T[o] = clamp(age, 0, 1); T[o + 1] = amp; T[o + 2] = sg;
      }
    }
    this.trailGeo.attributes.position.needsUpdate = true; this.trailGeo.attributes.aT.needsUpdate = true;
    this.trailMat.uniforms.uCol.value.copy(col);
  }
}
