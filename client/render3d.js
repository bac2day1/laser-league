// Real-time 3D renderer (Three.js). 1 sim unit = 0.1 world units. Sim x -> world X, sim y -> world Z, Y is up.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { glowCanvas, ringCanvas, contactShadowCanvas, concreteCanvas, newCanvas } from './atlas.js';
import { computeBeams, PHASE, EV, PICKUP, insetAt } from '../shared/sim.js';
import { mapById } from '../shared/maps.js';
import { mutatorById, FX } from '../shared/mutators.js';
import { buildVenue, setArenaDims, HX, HZ } from './venue3d.js';
import { CrowdView } from './crowdview3d.js';
import { Ambience } from './ambience3d.js';
import * as venueLayout from './venue3d.js';
import { applySkin, holoUniforms } from './skins3d.js';
import { buildGear, gearHandPos } from './classgear3d.js';
import { loadTripoRobot, createRobot } from './tripobot3d.js';
import { loadKayKit, createHero, heroAt } from './kaykit3d.js';
import { WORLDS } from './worlds.js';

// vertical sky gradient (screen-space background) with optional stars
function skyGradient(e) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256), hex = (h) => '#' + h.toString(16).padStart(6, '0');
  gr.addColorStop(0, hex(e.sky)); gr.addColorStop(1, hex(e.sky2)); g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const noMergeAnc = (o) => { for (let p = o.parent; p; p = p.parent) if (p.userData.noMerge) return true; return false; };
import { buildArena, tagRefl } from './arena3d.js';
import { createPreview } from './preview3d.js';
import { FastPost } from './post3d.js';
import { DiscView } from './disc3d.js';
import { Sparks, Confetti, Arcs, BeamFx, Frags, DIM, setDims, distSeg, K, TAU, BEAM_Y, wx, wz, hdr, rnd, CA, CB, CN, teamHex, beamHex, beamGain, VERT } from './fx3d.js';
import { Smoke } from './classfx3d.js';
import { classById } from '../shared/classes.js';

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerpAngle = (a, b, f) => { const d = ((b - a + Math.PI * 3) % TAU) - Math.PI; return a + d * f; };
const tex = (c, srgb = false) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const _v2d = new THREE.Vector2(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v1 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _dir = new THREE.Vector3();
const pickOf = (a) => a[(Math.random() * a.length) | 0];
const smooth01 = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const POWER_COL = { 8: 0x7fd8ff, 9: 0xbfe8ff, 10: 0x66ff99, 11: 0xffe14a, 12: 0xff5a4a, 13: 0xd0b0ff, 14: 0x66ffe0 };

export class Renderer3D {
  static async create(host) {
    const r = new Renderer3D();
    await r.init(host);
    return r;
  }

  async init(host) {
    this.host = host; this.t = 0; this.frameAvg = 16; this.slow = 0; this.frameNo = 0;
    this.ft = new Float32Array(240); this.ftN = 0; // recent frame times (ms) for the p50/p95/worst readout
    this.camSpring = { p: new THREE.Vector3(), v: new THREE.Vector3(), r: 0, vr: 0 }; this._shkSeen = 0; this._kick = null;
    this.pinned = false;
    this.ex = [0.3, 0.3, 0.3]; this.exBoost = 0; this.shake = 0; this.punch = 0; this.slowT = 0; this.intro = 1; this.closest = 999;
    this.onSfx = null; this.celebrate = -1; this.waveT = 0; this.blackout = 0; this.surgeWarn = 0; this.surgeFlash = 0; this.revAngle = 0; this.revFlip = 0; this.hackFlash = {};
    this.robotFill = { value: 0.45 }; this.thumbs = new Map(); this.nearCool = 0; this.prevNear = 999; this.prevRev = false; this.prevEm = null; this.swapT = 0;
    const gl = this.gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); // native MSAA covers the direct (q0) path; the composer targets are multisampled below
    gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap;
    gl.info.autoReset = false; // reset once per frame (see frame()), so draw-call and triangle counts cover every pass
    gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.1;
    host.appendChild(gl.domElement);
    gl.domElement.addEventListener('webglcontextlost', () => this.dbgNote('CONTEXT LOST'));
    gl.domElement.addEventListener('webglcontextrestored', () => this.dbgNote('CONTEXT RESTORED'));
    // detect an integrated GPU: it starts at q1 instead of q2
    try { const ext = gl.getContext().getExtension('WEBGL_debug_renderer_info'); this.gpuInfo = ext ? gl.getContext().getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown'; } catch { this.gpuInfo = 'unknown'; }
    this.igpu = /intel/i.test(this.gpuInfo) && !/arc|rtx|nvidia|radeon/i.test(this.gpuInfo);
    const qp = new URLSearchParams(location.search).get('q');
    this.quality = qp !== null ? Number(qp) : this.igpu ? 1 : 2;
    this.labels = document.createElement('div'); this.labels.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:1;overflow:hidden';
    document.body.appendChild(this.labels);
    const ov = (css) => { const d = document.createElement('div'); d.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:1;${css}`; document.body.appendChild(d); return d; };
    this.vigEl = ov('background:radial-gradient(ellipse 78% 74% at 50% 50%,rgba(0,0,6,0) 55%,rgba(0,0,6,.8) 100%)');
    this.warnEl = ov('opacity:0;background:radial-gradient(ellipse 70% 65% at 50% 50%,rgba(255,120,0,0) 45%,rgba(255,120,20,.75) 100%)');
    this.flashEl = ov('opacity:0;background:#fff;mix-blend-mode:screen');

    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x03040a);
    scene.fog = new THREE.FogExp2(0x03040a, 0.0035);
    const pm = new THREE.PMREMGenerator(gl);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.28;
    this.camera = new THREE.PerspectiveCamera(38, 1, 1, 900);

    this.post = new FastPost(gl, scene, this.camera); // one-pass-composite bloom + tone mapping + FXAA (see post3d.js)

    this.glowTex = tex(glowCanvas()); this.ringTex = tex(ringCanvas(), true); this.shadowTex = tex(contactShadowCanvas());
    // Mixamo-rigged chibi robot (tripobot3d.js) is the default; ?robot=old keeps the previous Quaternius robot as a fallback
    const oldBot = new URLSearchParams(location.search).get('robot') === 'old';
    this.kk = !oldBot && new URLSearchParams(location.search).get('chars') !== 'old'; // KayKit heroes (kaykit3d.js); ?chars=old keeps the Mixamo robot for comparison
    if (this.kk) { await loadKayKit(); this.tripo = true; this.robot = null; this.robotH = 8.6; this.robotScale = 1; this.robotFloor = 0; }
    else if (!oldBot) { try { await loadTripoRobot(); this.tripo = true; } catch (err) { console.warn('tripo robot failed, using the old robot', err); this.tripo = false; } }
    if (this.tripo) { this.robot = null; this.robotH = 8.6; this.robotScale = 1; this.robotFloor = 0; } else {
      const gltf = this.robot = await new GLTFLoader().loadAsync('assets/RobotExpressive.glb');
      const box = new THREE.Box3().setFromObject(gltf.scene);
      this.robotH = box.max.y - box.min.y;
      this.robotScale = 8.6 / this.robotH;
      this.robotFloor = -box.min.y * this.robotScale;
    }

    // planar reflection of the layer-2 objects (players, beams, hubs) into a half-res target
    this.refl = { tex: { value: null }, matrix: { value: new THREE.Matrix4() }, k: { value: 0.55 }, rt: new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType }), cam: new THREE.PerspectiveCamera() };
    this.refl.cam.layers.set(2); this.refl.tex.value = this.refl.rt.texture;

    this.venue = buildVenue(scene, this);
    this.buildLights();
    this.crowd = new CrowdView(this); this.crowd.build(venueLayout); this.amb = new Ambience(this);
    this._hx = HX; this._hz = HZ;
    this.sparks = new Sparks(scene, 2600); this.smoke = new Smoke(scene, 260);
    this.confetti = new Confetti(scene, 700);
    this.frags = new Frags(scene, 96);
    this.arcs = new Arcs(scene, 40, 9);
    this.beamFx = new BeamFx(scene, this.glowTex, this.sparks, this.arcs, this);
    this.beamAudio = [];
    this.rings = [];
    for (let i = 0; i < 20; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.ringTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 6; scene.add(m); this.rings.push({ m, life: 0, max: 1, size: 10 });
    }
    this.flashes = [];
    for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffffff, 0, 60, 2); scene.add(l); this.flashes.push({ l, life: 0, peak: 0 }); }
    this.buildSqueeze(); this.buildCannons(); this.buildSlash(); this.buildBlast(); this.buildPortals();
    this.freezeStatic();
    scene.traverse((o) => { if (o.isLight) o.layers.enable(2); });
    // optional disc-mode view (client/disc3d.js, owned by another module)
    try { if (typeof DiscView === 'function') { this.discView = new DiscView(this); this.discView.onSfx = (n, x, z, s) => this.onSfx?.(n, x, z, s); } } catch (err) { console.warn('DiscView unavailable', err); this.discView = null; }

    window.addEventListener('resize', () => this.resize());
    this.lastQ = -99; this.rs = 1; this.rsLast = 0; this.rsDrop = -99; this.rsWait = 12; this.rsTry = 0; this.applyQuality(); this._doResize();
  }

  // Smallest camera distance (and look-at depth) at which the arena corners plus margin fit the screen, solved through the real
  // tilted perspective camera: bottom corners keep `mb` margin, the top keeps `mt` (room for the HUD), sides keep `mx`.
  fitDist(aspect, tilt, { mx = 0.02, mb = 0.035, mt = 0.06, pad = 2 } = {}) {
    const cam = this._fc ||= new THREE.PerspectiveCamera(38, 1, 1, 900);
    cam.aspect = aspect; cam.fov = 38; cam.updateProjectionMatrix();
    const pts = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => new THREE.Vector3(a * (HX + pad), 0, b * (HZ + pad)));
    const bounds = (d, fz) => {
      cam.position.set(0, d * Math.sin(tilt), fz + d * Math.cos(tilt)); cam.lookAt(0, 0, fz); cam.updateMatrixWorld();
      let ax = 0, lo = 9, hi = -9;
      for (const p of pts) { const v = p.clone().project(cam); ax = Math.max(ax, Math.abs(v.x)); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); }
      return { ax, lo, hi };
    };
    let fz = 2, d = 100;
    for (let it = 0; it < 7; it++) {
      let a = 30, b = 700;
      for (let i = 0; i < 24; i++) { const m = (a + b) / 2, r = bounds(m, fz); if (r.ax <= 1 - mx && r.lo >= -(1 - mb) && r.hi <= 1 - mt) b = m; else a = m; }
      d = b;
      const r = bounds(d, fz), err = (r.hi + r.lo) / 2 - ((1 - mt) - (1 - mb)) / 2;
      fz = Math.max(-25, Math.min(25, fz - err * 22));
    }
    return { d, fz };
  }

  // Debug probe (renderer.dbgStart()): samples 9 pixels of every drawn frame and logs dark frames next to every resize/quality/map/context event.
  dbgNote(ev) { if (this.dbg) this.dbg.log.push([+(this.t || 0).toFixed(2), this.frameNo, ev]); }
  dbgStart() { this.dbg = { log: [], dark: 0, n: 0, buf: new Uint8Array(4), minL: 999, sum: 0, hitch: 0, nan: 0 }; this.dbgNote('start'); return this.dbg; }
  dbgProbe(dt) {
    const D = this.dbg, g = this.gl.getContext(), W = g.drawingBufferWidth, H = g.drawingBufferHeight; let L = 0;
    for (let i = 0; i < 9; i++) { g.readPixels(Math.floor(W * (0.15 + 0.35 * (i % 3))), Math.floor(H * (0.2 + 0.3 * Math.floor(i / 3))), 1, 1, g.RGBA, g.UNSIGNED_BYTE, D.buf); L += (D.buf[0] + D.buf[1] + D.buf[2]) / 3; }
    L /= 9; D.n++; D.sum += L; D.minL = Math.min(D.minL, L);
    D.ema = D.n < 3 ? L : D.ema * 0.9 + L * 0.1; if (D.n > 20 && L < D.ema * 0.6) { D.dip = (D.dip | 0) + 1; D.log.push([+this.t.toFixed(2), this.frameNo, 'DIP ' + L.toFixed(1) + ' vs ' + D.ema.toFixed(1)]); }
    if (L < 6) { D.dark++; D.log.push([+this.t.toFixed(2), this.frameNo, 'DARK ' + L.toFixed(1)]); }
    if (dt > 0.09) { D.hitch++; D.log.push([+this.t.toFixed(2), this.frameNo, 'hitch ' + Math.round(dt * 1000) + 'ms']); }
  }

  // Resizes are deferred to the start of the next frame: resizing a canvas clears it, and outside the frame loop the browser could
  // composite that empty canvas (a black flash). Inside frame() the new size is drawn in the same task.
  resize() { this._rs = true; }
  _doResize() {
    this._rs = false;
    const w = window.innerWidth, h = window.innerHeight, pr = (this.pr || Math.min(window.devicePixelRatio || 1, 1.25)) * this.rs, bs = this.quality >= 2 ? 0.5 : 0.25;
    const key = `${w}x${h}@${pr}|${bs}|${this.map?.w}x${this.map?.h}`;
    if (key === this._rsKey) return;
    this._rsKey = key; this.dbgNote('resize ' + key + ' q' + this.quality);
    if (pr !== this.gl.getPixelRatio()) this.gl.setPixelRatio(pr);
    this.gl.setSize(w, h); this.post.d1 = this.quality >= 2 ? 3 : 4; this.post.d2 = this.quality >= 2 ? 6 : 8; this.gl.getDrawingBufferSize(_v2d); this.post.setSize(_v2d.x, _v2d.y);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.tilt = 0.93;
    const fit = this.fitDist(w / h, this.tilt);
    this.dist = fit.d * 1.005; this.fz = fit.fz;
    const f = this.quality >= 2 ? 0.4 : 0.28;
    this.refl.rt.setSize(Math.max(8, Math.floor(w * f)), Math.max(8, Math.floor(h * f)));
  }

  applyQuality() {
    const q = this.quality; this.dbgNote('applyQuality ' + q);
    this.gl.shadowMap.enabled = q >= 2;
    this.keyLight.castShadow = q >= 2; if (this.keyLight.shadow.mapSize.x !== 1536) this.keyLight.shadow.mapSize.set(1536, 1536);
    this.post.bloom = q >= 1; this.post.strength = q >= 2 ? 0.55 : 0.45; this.post.fxaa = q >= 1; // MSAA 2x + FXAA at q2, FXAA at q1
    this.pr = q === 0 ? 0.75 : q === 1 ? 1 : Math.min(window.devicePixelRatio || 1, 1.25);
    this.refl.k.value = q >= 2 ? 0.55 : 0;
    this.post.setSamples(q >= 2 ? 2 : 0); // q2: 2x MSAA (4x cost ~6 ms on an iGPU at 1080p) + FXAA on top for the thin bright lines
    this.crowd.setQuality(q); this.amb?.setQuality(q);
    for (const s of this.spots || []) s.cone.visible = q >= 1;
    this.beamFx.low = q === 0; this.beamFx.mid = q <= 1;
    this.applyLightTier();
    for (const v of this.pv || []) this.applyDetail(v);
    this.resize();
    this.warm();
  }

  // Compile every program now (all materials, visible or not) so shaders never compile in the middle of a round.
  warm() { try { this.gl.compile(this.scene, this.camera); } catch (e) { console.warn('shader warm-up failed', e); } this.dbgNote('warm'); }
  // q0 keeps only the hemisphere and key light and swaps the floor for a baked, unlit material (this is an iGPU-class tier).
  applyLightTier() {
    const lo = this.quality === 0;
    this.scene.traverse((o) => { if (o.isLight && o !== this.hemi && o !== this.keyLight) o.visible = !lo; });
    if (this.quality === 1) { (this.spots || []).forEach((s, i) => { if (i > 1) s.l.visible = false; }); (this.pools || []).forEach((p, i) => { if (i > 0) p.visible = false; }); } // q1: fewer lights (every light multiplies fragment cost on an iGPU)
    const fl = this.arena?.floor;
    if (fl) {
      if (!fl.userData.std) { fl.userData.std = fl.material; fl.userData.basic = new THREE.MeshBasicMaterial({ map: fl.material.map, color: 0x7a7e92 }); }
      fl.material = lo ? fl.userData.basic : fl.userData.std;
    }
  }

  buildLights() {
    const s = this.scene, V = this.venue;
    this.hemi = new THREE.HemisphereLight(0xa8b8e8, 0x2a3040, 1.0); s.add(this.hemi);
    const key = this.keyLight = new THREE.DirectionalLight(0xfff4e6, 1.6);
    key.position.set(-30, 90, 40); key.castShadow = true;
    Object.assign(key.shadow.camera, { left: -95, right: 95, top: 60, bottom: -60, near: 10, far: 200 });
    key.shadow.bias = -0.0005; key.shadow.normalBias = 0.05; key.shadow.radius = 3;
    s.add(key); s.add(key.target);
    this.buildSpots();
  }

  buildSpots() {
    const s = this.scene, V = this.venue;
    this.spots = [];
    V.fixtures.forEach((fx, i) => {
      const col = i % 2 ? CB : CA;
      const l = new THREE.SpotLight(col, 14000, 260, 0.34, 0.7, 1.6); l.position.copy(fx.pos); l.target = new THREE.Object3D();
      s.add(l, l.target);
      const g = new THREE.Group(); g.position.copy(fx.pos);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(14, 100, 28, 1, true).translate(0, -50, 0), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uColor: { value: new THREE.Color(col) }, uA: { value: 0.2 } },
        vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vH; void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=-mv.xyz; vH=clamp(-position.y/100.0,0.0,1.0); gl_Position=projectionMatrix*mv; }',
        fragmentShader: 'uniform vec3 uColor; uniform float uA; varying vec3 vN; varying vec3 vV; varying float vH; void main(){ float f=pow(abs(dot(normalize(vN),normalize(vV))),1.3); float a=f*uA*(1.0-vH*0.75)*smoothstep(0.0,0.06,vH); gl_FragColor=vec4(uColor*a*1.6,a); }',
      }));
      cone.rotation.x = -Math.PI / 2; g.add(cone); s.add(g);
      this.spots.push({ l, g, cone, fx, ph: i * 1.7, sp: 0.35 + i * 0.07, base: new THREE.Vector3(Math.sign(fx.pos.x) * 16, 0, Math.sign(fx.pos.z) * 8) });
    });
    // broad overhead stadium fill: soft white pools down the length of the pitch so it is always clearly lit
    this.pools = [];
    const longZ = HZ > HX, n = longZ ? 3 : 2, span = (longZ ? HZ : HX) * 0.55;
    for (let i = 0; i < n; i++) {
      const o = n === 1 ? 0 : ((i / (n - 1)) * 2 - 1) * span;
      const l = new THREE.SpotLight(0xfff1dc, 650, 0, 1.05, 1, 1.6); l.position.set(longZ ? 0 : o, 42, longZ ? o : 0); l.target.position.set(l.position.x, 0, l.position.z);
      s.add(l, l.target); this.pools.push(l);
    }
  }

  // static content never recomputes its world matrices (the traversal itself was a measurable per-frame cost)
  freezeStatic() {
    for (const o of [this.venue.group, this.crowd.group, ...this.cannons.map((c) => c.g)]) { o.updateMatrixWorld(true); o.matrixWorldAutoUpdate = false; }
  }

  // Rebuild everything that depends on the arena size (stands, ribbon, crowd, lights, portals, cannons) when the map's size changes.
  rebuildStadium(map) {
    const w = map.w || 1600, h = map.h || 900, hx = (w * K) / 2, hz = (h * K) / 2;
    setDims(w, h);
    if (hx === this._hx && hz === this._hz) return;
    const dispose = (g) => { this.scene.remove(g); g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); };
    dispose(this.venue.group); this.crowd.dispose(); this.amb.dispose();
    for (const s of this.spots || []) { this.scene.remove(s.l, s.l.target, s.g); }
    for (const p of this.pools || []) this.scene.remove(p, p.target);
    for (const p of this.portals || []) this.scene.remove(p);
    for (const c of this.cannons || []) this.scene.remove(c.g);
    setArenaDims(hx, hz); this._hx = hx; this._hz = hz;
    this.venue = buildVenue(this.scene, this);
    this.buildSpots();
    this.crowd = new CrowdView(this); this.crowd.build(venueLayout); this.amb = new Ambience(this);
    this.buildCannons(); this.buildPortals(); this.freezeStatic();
    const sc = this.keyLight.shadow.camera, f = hx / 80;
    Object.assign(sc, { left: -95 * f, right: 95 * f, top: 60 * Math.max(1, hz / 45), bottom: -60 * Math.max(1, hz / 45), far: 200 + 90 * f }); sc.updateProjectionMatrix();
    this.keyLight.position.set(-30 * f, 90, 40 * (hz / 45));
    this.beamFx.setDims();
    this.crowd.setQuality(this.quality); this.amb?.setQuality(this.quality);
    this.scene.traverse((o) => { if (o.isLight) o.layers.enable(2); });
    this.resize();
  }

  // Daylight toy look for a themed KayKit arena (key = WORLDS id) or back to the stadium (null): sky, fog, lights, tone curve; hides the stadium, crowd and neon floor.
  applyWorld(key) {
    const W = key ? WORLDS[key] : null; this.wspec = W; const on = !!W, e = W?.env;
    this.venue.group.visible = !on; this.crowd.group.visible = !on; if (this.amb) this.amb.group.visible = !on;
    if (this.arena?.floor) this.arena.floor.visible = !on;
    for (const s of this.spots || []) { s.l.visible = !on; s.g.visible = !on; s.cone.visible = !on && this.quality >= 1; }
    for (const p of this.pools || []) p.visible = !on;
    if (this.vigEl) this.vigEl.style.opacity = on ? 0.35 : 1;
    for (const v of this.pv || []) { // team rings and arrows: solid colour on a daylight floor instead of additive glow
      for (const m of [v.ring.material, v.arrow.children[0].material]) { m.blending = on ? THREE.NormalBlending : THREE.AdditiveBlending; m.needsUpdate = true; }
      v.ring.material.opacity = on ? 0.9 : 1; if (v.pad) v.pad.visible = !on && this.quality > 0;
    }
    this.post.tone = on ? 1 : 0; this.post.thresh = on ? 1.6 : 1.15;
    if (on) {
      this.skyTex?.dispose(); this.scene.background = this.skyTex = skyGradient(e); this.scene.fog = new THREE.FogExp2(e.fog, e.fogD);
      this.hemi.color.setHex(e.hemi[0]); this.hemi.groundColor.setHex(e.hemi[1]); this.keyLight.color.setHex(e.key[0]);
    } else { this.skyTex?.dispose(); this.skyTex = null; this.scene.background = new THREE.Color(0x03040a); this.scene.fog = new THREE.FogExp2(0x03040a, 0.0035); this.hemi.groundColor.setHex(0x2a3040); this.keyLight.color.setHex(0xfff4e6); }
  }

  simToWorld(x, y) { return { x: wx(x), z: wz(y) }; }

  // Mouse aiming: raycast a screen point onto the floor plane through the real camera. Returns sim units or null.
  screenToField(clientX, clientY) {
    const el = this.gl.domElement, r = el.getBoundingClientRect(); if (!r.width || !this.map) return null;
    const nx = ((clientX - r.left) / r.width) * 2 - 1, ny = -(((clientY - r.top) / r.height) * 2 - 1);
    const o = this.camera.position, d = _v2.set(nx, ny, 0.5).unproject(this.camera).sub(o);
    if (d.y > -1e-6) return null;
    const t = -o.y / d.y;
    return { x: (o.x + d.x * t) / K + DIM.w / 2, y: (o.z + d.z * t) / K + DIM.h / 2 };
  }

  // Project a field point (sim units, floor level) to CSS pixels through the camera.
  worldToScreen(simX, simY) {
    const p = _v3.set(wx(simX), 0, wz(simY)).project(this.camera), el = this.gl.domElement, r = el.getBoundingClientRect();
    return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height, behind: p.z > 1 };
  }

  buildCannons() {
    this.cannons = [];
    const mat = new THREE.MeshStandardMaterial({ color: 0x59627a, roughness: 0.4, metalness: 0.85, envMapIntensity: 1.8 }), tip = new THREE.MeshBasicMaterial({ color: hdr(0xffe14a, 2), toneMapped: false });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const g = new THREE.Group(); g.position.set(sx * (HX + 1.9), 4.9, sz * 22); this.scene.add(g);
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 1.4), mat); base.position.y = 0.25;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 2.2, 12), mat); barrel.position.y = 1.2; barrel.rotation.z = sx * 0.5;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.08, 6, 14), tip); rim.position.set(-sx * 0.55, 2.2, 0); rim.rotation.set(0, Math.PI / 2, 0); rim.rotation.z = -sx * 0.5; rim.rotation.set(Math.PI / 2 - sx * 0.5 * 0, 0, 0);
      g.add(base, barrel, rim); this.cannons.push({ g, sx, sz });
    }
  }

  fireCannons(team) {
    const cols = team === 0 ? [CA, 0xffffff, 0x8ff3ff, 0xffe14a] : team === 1 ? [CB, 0xffffff, 0xffa0f6, 0xffe14a] : [CA, CB, 0xffe14a, 0xffffff];
    const n = this.quality >= 2 ? 90 : 40;
    for (const c of this.cannons) {
      const x = c.g.position.x - c.sx * 0.5, y = 6.8, z = c.g.position.z;
      this.burst(x, z, 0xffe14a, 14, 10, y);
      for (let i = 0; i < n; i++) {
        const stream = i % 6 === 0;
        this.confetti.spawn(x, y, z, -c.sx * rnd(10, 28) + rnd(-4, 4), rnd(16, 34), rnd(-8, 8) - c.sz * 2, stream ? rnd(3.5, 5.5) : rnd(2.5, 4.5), stream ? 0.14 : rnd(0.35, 0.6), stream ? rnd(2.5, 4.5) : rnd(0.3, 0.55), hdr(cols[i % cols.length], 2.2), stream ? 1.4 : 2.4);
      }
    }
    this.crowd.react('surge', 0, 0.8);
  }

  buildBlast() {
    this.fire = []; this.scorches = [];
    for (let i = 0; i < 4; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: hdr(0xff7a2a, 3), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false })); s.visible = false; this.scene.add(s); this.fire.push({ s, life: 0 }); }
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, opacity: 0, depthWrite: false, color: 0x050505 })); m.rotation.x = -Math.PI / 2; m.position.y = 0.085; m.renderOrder = 2; m.visible = false; this.scene.add(m); this.scorches.push({ m, life: 0 }); }
  }

  // Meteor strike detonation: fireball, shockwave, debris, scorch decal, shake.
  explode(x, z) {
    const f = this.fire.find((q) => q.life <= 0) || this.fire[0]; f.life = f.max = 0.7; f.s.position.set(x, 3, z); f.s.visible = true;
    this.ring(x, z, 0xff7a2a, 40, 0.8); this.ring(x, z, 0xffe0a0, 22, 0.45); this.ring(x, z, 0xff3a10, 56, 1.1);
    this.flashLight(x, 6, z, 0xff7a2a, 3500); this.shake = Math.max(this.shake, 2.2); this.exBoost = 0.7; this.crowd.react('strike', 0, 1);
    const n = this.quality >= 2 ? 1 : 0.5;
    for (let i = 0; i < 90 * n; i++) { const a = rnd(0, TAU), sp = rnd(8, 42); this.sparks.spawn(x + Math.cos(a) * 1.5, 1.5, z + Math.sin(a) * 1.5, Math.cos(a) * sp, rnd(10, 40), Math.sin(a) * sp, rnd(0.8, 2.0), rnd(0.5, 1.2), hdr(Math.random() < 0.5 ? 0xff7a2a : 0xffd080, rnd(2, 4)), 0.5); }
    for (let i = 0; i < 26 * n; i++) { const a = rnd(0, TAU), sp = rnd(5, 24); this.sparks.spawn(x, 1, z, Math.cos(a) * sp, rnd(14, 34), Math.sin(a) * sp, rnd(1.2, 2.4), rnd(0.9, 1.6), hdr(0x3a2a20, 1.2), 0.35); } // dark debris chunks
    const s = this.scorches.reduce((a, b) => (a.life < b.life ? a : b)); s.life = 14; s.m.position.set(x, 0.085, z); s.m.scale.setScalar(19); s.m.visible = true;
    this.slowT = Math.max(this.slowT, 0.12); this.slowScale = 0.5;
  }

  buildSlash() {
    this.slashes = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.62, 1, 32, 1, -1.0, 2.0), new THREE.MeshBasicMaterial({ color: hdr(0xff4f6d, 3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 7; this.scene.add(m); this.slashes.push({ m, life: 0, ang: 0 });
    }
  }

  // Sudden death: hazard barriers close in from all four edges.
  buildSqueeze() {
    const [c, g] = newCanvas(128, 64);
    g.fillStyle = '#d9a514'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#16120a';
    for (let k = -64; k < 192; k += 32) { g.beginPath(); g.moveTo(k, 64); g.lineTo(k + 16, 64); g.lineTo(k + 48, 0); g.lineTo(k + 32, 0); g.fill(); }
    const stripe = (len) => { const t = tex(c, true); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(len / 6, 1); t.anisotropy = 4; return t; };
    const bandMat = () => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uSize: { value: new THREE.Vector2(1, 1) } }, vertexShader: VERT,
      fragmentShader: `uniform float uTime; uniform vec2 uSize; varying vec2 vUv;
        void main(){ vec2 p=vUv*uSize; float st=step(0.5,fract((p.x+p.y)*0.11-uTime*0.5)); float flick=0.8+0.2*sin(uTime*18.0+p.x*0.4);
          vec3 c=vec3(1.0,0.28,0.06)*(0.06+0.14*st)*flick; gl_FragColor=vec4(c,0.8); }`,
    });
    this.squeeze = ['L', 'R', 'T', 'B'].map((side) => {
      const long = side === 'L' || side === 'R';
      const band = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), bandMat()); band.rotation.x = -Math.PI / 2; band.position.y = 0.2; band.renderOrder = 6; band.visible = false;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: stripe(long ? 90 : 160), roughness: 0.5, metalness: 0.5, emissive: 0x3a1a00, emissiveIntensity: 0.6 })); wall.visible = false;
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: hdr(0xff6a1a, 3), toneMapped: false })); lamp.visible = false;
      this.scene.add(band, wall, lamp);
      return { side, band, wall, lamp };
    });
  }

  updateSqueeze(inset, t) {
    const d = inset * K;
    this.sqOn = d > 0.01;
    for (const s of this.squeeze) {
      const on = this.sqOn; s.band.visible = s.wall.visible = s.lamp.visible = on;
      if (!on) continue;
      s.band.material.uniforms.uTime.value = t;
      const H = 3.4;
      if (s.side === 'L' || s.side === 'R') {
        const sg = s.side === 'L' ? -1 : 1;
        s.band.scale.set(d, 2 * HZ, 1); s.band.position.set(sg * (HX - d / 2), 0.2, 0); s.band.material.uniforms.uSize.value.set(d, 2 * HZ);
        s.wall.scale.set(0.9, H, 2 * HZ); s.wall.position.set(sg * (HX - d), H / 2, 0);
        s.lamp.scale.set(0.5, 0.25, 2 * HZ); s.lamp.position.set(sg * (HX - d), H + 0.1, 0);
        if (this.frameNo % 2 === 0) this.sparks.spawn(sg * (HX - d) - sg * 0.6, rnd(0.4, H), rnd(-HZ, HZ), -sg * rnd(2, 9), rnd(1, 9), rnd(-3, 3), rnd(0.25, 0.6), 0.4, hdr(0xff8a30, 4));
      } else {
        const sg = s.side === 'T' ? -1 : 1;
        s.band.scale.set(2 * HX, d, 1); s.band.position.set(0, 0.2, sg * (HZ - d / 2)); s.band.material.uniforms.uSize.value.set(2 * HX, d);
        s.wall.scale.set(2 * HX, H, 0.9); s.wall.position.set(0, H / 2, sg * (HZ - d));
        s.lamp.scale.set(2 * HX, 0.25, 0.5); s.lamp.position.set(0, H + 0.1, sg * (HZ - d));
        if (this.frameNo % 2 === 0) this.sparks.spawn(rnd(-HX, HX), rnd(0.4, H), sg * (HZ - d) - sg * 0.6, rnd(-3, 3), rnd(1, 9), -sg * rnd(2, 9), rnd(0.25, 0.6), 0.4, hdr(0xff8a30, 4));
      }
    }
  }

  setMap(map, meta, you) {
    this.dbgNote('setMap ' + map.id);
    this.map = map; this.meta = meta; this.you = you;
    this.rebuildStadium(map);
    this.isDisc = map.kind === 'disc'; this.dcam = null; this.dz = null; this.camZoom = 1;
    try { this.discView?.dispose?.(); } catch (err) { console.warn(err); }
    if (this.mapGroup) { this.scene.remove(this.mapGroup); this.mapGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material?.map && o.material.map.isCanvasTexture) o.material.map.dispose(); }); }
    for (const v of this.pv || []) { this.scene.remove(v.root); v.label.remove(); if (v.gc) { this.scene.remove(v.gc.root); v.gc.R?.dispose(); } v.R?.dispose(); }
    for (const [, o] of this.pickups || []) this.scene.remove(o.g);
    const G = this.mapGroup = new THREE.Group(); this.scene.add(G);
    const A = this.arena = buildArena(map, G, this, this.refl);
    this.hubs = A.hubs; this.pads = A.pads; this.emKinds = (map.emitters || []).map((e) => e.kind); this.applyLightTier();
    for (const o of [A.floor, ...A.walls]) { o.updateMatrixWorld(true); o.matrixWorldAutoUpdate = false; }
    // reverse-mutator chevrons around spinning hubs
    this.chevrons = [];
    const cs = new THREE.Shape(); cs.moveTo(0, 0.9); cs.lineTo(0.9, 0); cs.lineTo(0.9, -0.55); cs.lineTo(0, 0.35); cs.lineTo(-0.9, -0.55); cs.lineTo(-0.9, 0); cs.closePath();
    const cgeo = new THREE.ShapeGeometry(cs);
    this.hubs.forEach((h) => {
      if (h.kind !== 'spin') return;
      const g = new THREE.Group(); g.position.copy(h.g.position); g.visible = false;
      for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU, m = new THREE.Mesh(cgeo, new THREE.MeshBasicMaterial({ color: hdr(0xb684ff, 3), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); m.rotation.x = -Math.PI / 2; m.position.set(Math.cos(a) * 5.4, 0.13, Math.sin(a) * 5.4); m.rotation.z = a + Math.PI / 2; m.scale.setScalar(0.9); g.add(m); }
      G.add(g); this.chevrons.push({ g, dir: h.e.dir || 1 });
    });
    this.pickups = new Map();
    this.vis = map.kind === 'disc' ? 1.35 : 1;
    this.pv = meta.map((m) => this.makePlayer(m, you));
    this.venue.noJumbo = map.kind === 'disc'; this.venue.setTheme(map); this.crowd.setTheme(map);
    try { this.discView?.setMap?.(map); } catch (err) { console.warn('DiscView.setMap failed', err); }
    this.hemiBase = map.theme;
    this.camTarget = new THREE.Vector3();
    this.prevEm = null;
    this.scene.traverse((o) => { if (o.isLight) o.layers.enable(2); });
    this.warm();
  }

  makeArrow(team) {
    const s = new THREE.Shape(); s.moveTo(0, 1.0); s.lineTo(0.95, -0.15); s.lineTo(0.5, -0.15); s.lineTo(0, 0.45); s.lineTo(-0.5, -0.15); s.lineTo(-0.95, -0.15); s.closePath();
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: hdr(team, 2.6), transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    m.position.y = 0.12; m.scale.setScalar(1.15); m.renderOrder = 4;
    const g = new THREE.Group(); g.add(m); m.position.z = 5.1; return g;
  }

  makePlayer(m, you) {
    const root = new THREE.Group(); this.scene.add(root);
    const team = teamHex(m.team);
    let obj, look, gear, dis, mixer = null, actions = {}, R = null;
    if (this.kk) {
      R = createHero({ hero: heroAt(m.skin | 0), team: m.team });
      obj = R.root; dis = this.patchDissolve(obj, team);
      look = { get mats() { return R.materials(); }, update() {}, hat: null };
      gear = { hands: [], pose() {}, update() {}, setDetail() {} };
      R.whenReady(() => { obj.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; } }); this.patchDissolve(obj, team, dis); tagRefl(obj); });
    } else if (this.tripo) {
      R = createRobot({ cls: m.cls | 0, skin: m.skin | 0, face: m.fid, fc: m.fc, fs: m.fs, team, quality: Math.min(this.quality, 1), height: 8.6 });
      obj = R.root; obj.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = !o.userData.flame && !o.userData.small; o.receiveShadow = true; } });
      look = { mats: [], update() {}, get hat() { const h = R.hat; return h ? { g: { set visible(b) { h.meshes.forEach((q) => { q.visible = b; }); }, get visible() { return h.meshes[0]?.visible ?? false; } } } : null; } };
      Object.defineProperty(look, 'mats', { get: () => R.materials() });
      gear = { hands: [], pose() {}, update() {}, setDetail() {} };
      dis = this.patchDissolve(obj, team);
    } else {
      obj = skClone(this.robot.scene);
      obj.scale.setScalar(this.robotScale); obj.position.y = this.robotFloor;
      obj.traverse((o) => { if (!o.isMesh) return; o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; o.material = o.material.clone(); });
      look = applySkin(obj, m.skin | 0, team);
      gear = buildGear(obj, m.cls | 0, team);
      this.mergeRobot(obj);
      this.pruneSmall(obj);
      dis = this.patchDissolve(obj, team);
      mixer = new THREE.AnimationMixer(obj);
      for (const c of this.robot.animations) actions[c.name] = mixer.clipAction(c);
    }
    const vis = this.vis || 1; root.scale.setScalar(vis);
    const pivot = new THREE.Group(); pivot.add(obj); root.add(pivot);
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: this.ringTex, color: hdr(team, 3.0), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.09; root.add(ring);
    const arrow = this.makeArrow(team); root.add(arrow);
    const cs = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 7.5), new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, opacity: 0.8, depthWrite: false }));
    cs.rotation.x = -Math.PI / 2; cs.position.y = 0.075; cs.renderOrder = 2; root.add(cs);
    const pad = new THREE.Mesh(new THREE.CircleGeometry(4.3, 28), new THREE.MeshBasicMaterial({ color: 0x04060c, transparent: true, opacity: 0.4, depthWrite: false }));
    pad.rotation.x = -Math.PI / 2; pad.position.y = 0.08; pad.renderOrder = 2; root.add(pad);
    const shield = new THREE.Mesh(new THREE.IcosahedronGeometry(4.2, 2), new THREE.MeshBasicMaterial({ color: hdr(0xaaf0ff, 1.6), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, wireframe: true, toneMapped: false }));
    shield.position.y = 3.4; shield.visible = false; root.add(shield);
    // stun stars
    const stars = new THREE.Group(); stars.position.y = 9.9; stars.visible = false;
    for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), new THREE.MeshBasicMaterial({ color: hdr(0xffe14a, 3), toneMapped: false })); s.scale.y = 1.4; stars.add(s); }
    root.add(stars);
    // phase afterimages
    const after = [];
    for (let i = 0; i < 5; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: hdr(0xb9a8ff, 1.2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false })); sp.scale.set(4.4, 8.6, 1); sp.visible = false; this.scene.add(sp); after.push(sp); }
    let marker = null;
    if (m.id === you) {
      marker = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.1, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: hdr(0xffffff, 4), toneMapped: false })); marker.position.y = 10.8; root.add(marker);
    }
    const label = document.createElement('div');
    label.textContent = m.name;
    label.style.cssText = `position:absolute;left:0;top:0;transform:translate(-50%,-100%);padding:1px 7px;border-radius:9px;background:rgba(4,8,18,.55);box-shadow:0 0 0 1px ${m.team === 0 ? '#2f7bff88' : '#ff4a3d88'};font:800 12px "Segoe UI",sans-serif;color:${m.id === you ? '#fff' : m.team === 0 ? '#bcd6ff' : '#ffc4bd'};text-shadow:0 0 6px #000,0 1px 3px #000;white-space:nowrap`;
    this.labels.appendChild(label);
    tagRefl(root); obj.traverse((o) => { if (o.userData.small) o.layers.disable(2); });
    const v = { root, dis, gear, pad, arrow, holdK: 0, vxw: 0, vzw: 0, death: null, pendingDeath: null, lastDeath: '', freezeAnim: false, pivot, obj, mixer, actions, cur: null, curName: '', ring, shield, stars, after, trail: [], trailT: 0, look, marker, label, face: 0, px: 0, pz: 0, init: false, alive: true, deadT: 0, lean: 0, m, ghost: false, bashT: 0, stunned: false,
      R, inp: { stance: 'ready' }, knockT: 0, hackT: 0 };
    if (!R) this.play(v, 'Idle'); this.applyDetail(v);
    if (m.cls === 2) this.setGhost(v, false);
    return v;
  }

  // ---- varied, cause-matched deaths: electrocute, vaporize, launch, slide, shatter ----
  patchDissolve(obj, team = 0xffffff, uniIn = null) {
    const seen = new Set(), list = [], uni = uniIn || { value: 0 }, rim = { value: new THREE.Color(team).multiplyScalar(0.9) };
    obj.traverse((o) => { if (o.isMesh && o.material && !seen.has(o.material) && !o.material.userData.disP) { seen.add(o.material); list.push(o.material); } });
    const head = `uniform float uDis; uniform float uFill; uniform vec3 uRim; varying vec3 vDisP;
      float dh(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      float dn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(dh(i), dh(i + vec3(1,0,0)), f.x), mix(dh(i + vec3(0,1,0)), dh(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(dh(i + vec3(0,0,1)), dh(i + vec3(1,0,1)), f.x), mix(dh(i + vec3(0,1,1)), dh(i + vec3(1,1,1)), f.x), f.y), f.z); }\n`;
    for (const m of list) {
      m.userData.disP = true;
      const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null;
      m.onBeforeCompile = (sh, r) => {
        prev?.call(m, sh, r); sh.uniforms.uDis = uni; sh.uniforms.uRim = rim; sh.uniforms.uFill = this.robotFill;
        sh.vertexShader = 'varying vec3 vDisP;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vDisP = transformed;');
        sh.fragmentShader = head + sh.fragmentShader
          .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n float disN = 0.0; if (uDis > 0.0) { disN = dn(vDisP * 1.5) * 0.65 + dn(vDisP * 4.0) * 0.35; if (disN < uDis) discard; }')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uFill;\n totalEmissiveRadiance += uRim * pow(max(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 0.0), 3.0) * 1.5;\n if (uDis > 0.0) totalEmissiveRadiance += vec3(1.0, 0.5, 0.12) * (1.0 - smoothstep(uDis, uDis + 0.1, disN)) * 5.0;');
      };
      m.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|dis2';
      m.needsUpdate = true;
    }
    return uni;
  }

  planDeath(v, e, x, z) {
    if (!v) return;
    const nb = this.nbLast || 0; let best = null, bd = 1e9;
    for (let i = 0; i < nb; i++) { const dd = distSeg(e.x, e.y, this.beams[i]); if (dd < bd) { bd = dd; best = this.beams[i]; } }
    let bx = 0, bz = 0, nx = 0, nz = 0;
    if (best && bd < 90) {
      const x1 = wx(best.x1), z1 = wz(best.y1), dx = wx(best.x2) - x1, dz = wz(best.y2) - z1, l2 = dx * dx + dz * dz || 1, l = Math.sqrt(l2);
      bx = dx / l; bz = dz / l;
      const tt = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / l2)); nx = x - (x1 + dx * tt); nz = z - (z1 + dz * tt);
      const nl = Math.hypot(nx, nz); if (nl < 0.05) { nx = -bz; nz = bx; } else { nx /= nl; nz /= nl; }
    } else { const a = rnd(0, TAU); nx = Math.cos(a); nz = Math.sin(a); bx = -nz; bz = nx; }
    const spd = Math.hypot(v.vxw || 0, v.vzw || 0) / K, src = e.b | 0;
    const w = { electrocute: 3, vaporize: 2.4, shatter: 2, launch: 1, slide: 1 };
    if (src === 2) { w.launch = 4; w.shatter = 3; w.vaporize = 2; w.electrocute = 1.5; w.slide = 1; }
    if (spd > 380) { w.slide += 4; w.launch += 2; w.electrocute = Math.max(0.5, w.electrocute - 1.5); }
    if (v.lastDeath) w[v.lastDeath] = 0; // never the same variant twice in a row for a player
    let sum = 0; for (const k in w) sum += w[k]; let r = Math.random() * sum, type = 'electrocute';
    for (const k in w) { r -= w[k]; if (r <= 0) { type = k; break; } }
    v.lastDeath = type; v.pendingDeath = { type, bx, bz, nx, nz, spd, src, power: bd < 90 ? 1 : 0.6 };
    this.onSfx?.('death', type, x, z);
  }

  beginDeath(v, X, Z) {
    const p = v.pendingDeath || { type: pickOf(['electrocute', 'slide', 'vaporize']), bx: 1, bz: 0, nx: 0, nz: 1, spd: 0, power: 0.6 }; v.pendingDeath = null;
    const d = v.death = { ...p, t: 0, px: X, py: 0, pz: Z, vx: 0, vy: 0, vz: 0, ax: 0, az: 0, rest: false, hide: 2.4 };
    v.freezeAnim = false;
    const col = teamHex(v.m.team);
    switch (p.type) {
      case 'electrocute': if (v.R) v.R.anim.setDeath('electrocute', 1); else v.freezeAnim = true; d.hide = 2.2; break;
      case 'vaporize': this.play(v, 'Death', { once: true, fade: 0.1, ts: 0.35 }); d.hide = 1.1; break;
      case 'launch': {
        const hs = rnd(20, 36) * (0.6 + 0.4 * p.power);
        d.vx = p.nx * hs + (v.vxw || 0) * 0.35; d.vz = p.nz * hs + (v.vzw || 0) * 0.35; d.vy = rnd(11, 22); d.ax = rnd(-10, 10); d.az = rnd(-10, 10);
        this.play(v, 'Death', { once: true, fade: 0.05, ts: rnd(0.8, 1.2) }); this.burst(X, Z, col, 40, 26, 2); this.ring(X, Z, 0xffffff, 18, 0.4); d.hide = 3.4; break;
      }
      case 'slide': {
        const sp = Math.min(70, Math.hypot(v.vxw || 0, v.vzw || 0)); d.vx = v.vxw || 0; d.vz = v.vzw || 0; d.sp = sp;
        this.play(v, 'Death', { once: true, fade: 0.05, ts: 0.9 + Math.min(0.9, sp / 60) }); d.hide = 3; break;
      }
      case 'shatter': {
        v.obj.visible = false; d.hide = 0.12;
        const n = 8 + ((Math.random() * 3) | 0);
        for (let i = 0; i < n; i++) {
          const a = rnd(0, TAU), up = rnd(8, 24), sp = rnd(6, 20);
          this.frags.spawn(X + rnd(-1, 1), rnd(0.6, 7.5), Z + rnd(-1, 1), Math.cos(a) * sp + p.bx * rnd(6, 18), up, Math.sin(a) * sp + p.bz * rnd(6, 18), rnd(0.5, 1.0), col);
        }
        this.burst(X, Z, 0xffffff, 40, 28, 3); this.ring(X, Z, col, 22, 0.5); break;
      }
    }
    // impact intensity follows the beam
    this.shake = Math.max(this.shake, 0.6 + 0.8 * p.power); this.flashLight(X, 4, Z, p.type === 'vaporize' ? 0xff8a30 : col, 1200 + 2400 * p.power);
  }

  updateDeath(v, dt, vdt, X, Z) {
    const d = v.death; if (!d) return;
    d.t += dt;
    const root = v.root, piv = v.pivot, mats = v.look.mats;
    switch (d.type) {
      case 'electrocute': {
        if (d.t < 0.28) {
          const k = 1 - d.t / 0.28, j = 0.16 * k + 0.04;
          piv.rotation.x = rnd(-j, j); piv.rotation.z = rnd(-j, j); root.position.set(X + rnd(-0.4, 0.4) * k, rnd(0, 0.3) * k, Z + rnd(-0.4, 0.4) * k);
          const f = (0.6 + 0.4 * Math.sin(d.t * 90)) * 1.8;
          for (const m of mats) { m.userData.em0 ||= m.emissive.clone(); m.emissive.setRGB(0.55 * f, 0.8 * f, 1.0 * f); m.emissiveIntensity = 1; }
          if (this.frameNo % 2 === 0) { this.bolt(X, Z, X + rnd(-3.5, 3.5), Z + rnd(-3.5, 3.5), new THREE.Color(0x9fd8ff), rnd(1, 7), 2, 0.12, 1.2); this.sparks.spawn(X + rnd(-1, 1), rnd(1, 7), Z + rnd(-1, 1), rnd(-12, 12), rnd(2, 12), rnd(-12, 12), 0.4, 0.5, hdr(0xbfe8ff, 5)); }
        } else if (v.freezeAnim || (v.R && !d.eDone)) {
          d.eDone = true; v.freezeAnim = false; for (const m of mats) if (m.userData.em0) m.emissive.copy(m.userData.em0);
          this.play(v, 'Death', { once: true, fade: 0.04, ts: rnd(0.8, 1.4) });
        }
        break;
      }
      case 'vaporize': {
        const k = Math.min(1, d.t / 0.95); v.dis.value = k * k * (3 - 2 * k) * 1.02;
        root.position.set(X, 0.7 * d.t, Z); if (k > 0.45 && v.look.hat) v.look.hat.g.visible = false;
        for (let i = 0; i < 3; i++) this.sparks.spawn(X + rnd(-1.2, 1.2), rnd(0.5, 8) * (1 - k * 0.4), Z + rnd(-1.2, 1.2), d.bx * rnd(8, 26) + rnd(-3, 3), rnd(1, 8), d.bz * rnd(8, 26) + rnd(-3, 3), rnd(0.5, 1.1), 0.5, hdr(i ? 0xff9a40 : 0xffd080, 4), 0.1, 3);
        break;
      }
      case 'launch': {
        if (!d.rest) {
          d.vy -= 56 * dt; d.px += d.vx * dt; d.py += d.vy * dt; d.pz += d.vz * dt;
          const bx = HX - 1.8, bz = HZ - 1.8;
          if (Math.abs(d.px) > bx) { d.px = Math.sign(d.px) * bx; d.vx *= -0.5; } if (Math.abs(d.pz) > bz) { d.pz = Math.sign(d.pz) * bz; d.vz *= -0.5; }
          d.rx = (d.rx || 0) + d.ax * dt; d.rz = (d.rz || 0) + d.az * dt;
          if (d.py <= 0) {
            d.py = 0;
            if (d.vy < -4) { const imp = -d.vy; d.vy = imp * 0.42; this.burst(d.px, d.pz, teamHex(v.m.team), 10, 14, 0.5); this.sparks.spawn(d.px, 0.3, d.pz, rnd(-6, 6), rnd(4, 10), rnd(-6, 6), 0.5, 0.6, hdr(0xffffff, 4)); if (imp > 14) this.shake = Math.max(this.shake, 0.3); }
            else d.vy = 0;
            const f = Math.exp(-2.8 * dt); d.vx *= f; d.vz *= f; d.ax *= Math.exp(-4 * dt); d.az *= Math.exp(-4 * dt);
            if (Math.hypot(d.vx, d.vz) < 1.6 && Math.abs(d.vy) < 0.5) d.rest = true;
          }
        } else { d.rx = (d.rx || 0) + (1.35 - (d.rx || 0)) * Math.min(1, dt * 6); d.rz = (d.rz || 0) * (1 - Math.min(1, dt * 6)); }
        piv.rotation.x = d.rx || 0; piv.rotation.z = d.rz || 0; root.position.set(d.px, d.py, d.pz);
        break;
      }
      case 'slide': {
        d.sp = Math.max(0, d.sp - 18 * dt); const l = Math.hypot(d.vx, d.vz) || 1, f = d.sp / l;
        d.px += d.vx * f * dt; d.pz += d.vz * f * dt;
        d.px = Math.max(-HX + 1.8, Math.min(HX - 1.8, d.px)); d.pz = Math.max(-HZ + 1.8, Math.min(HZ - 1.8, d.pz));
        d.rx = (d.rx || 0) + (0.5 - (d.rx || 0)) * Math.min(1, dt * 3); piv.rotation.x = d.rx; piv.rotation.z = 0;
        root.position.set(d.px, 0, d.pz);
        if (d.sp > 4 && this.frameNo % 2 === 0) this.sparks.spawn(d.px, 0.3, d.pz, -d.vx * 0.05 + rnd(-3, 3), rnd(1, 5), -d.vz * 0.05 + rnd(-3, 3), 0.4, 0.5, hdr(0xffc890, 3));
        break;
      }
    }
  }

  resetDeath(v) {
    if (!v.death && !v.freezeAnim) return;
    v.death = null; v.freezeAnim = false; if (v.dis) v.dis.value = 0;
    for (const m of v.look.mats) if (m.userData.em0) m.emissive.copy(m.userData.em0);
    if (v.look.hat) v.look.hat.g.visible = this.quality > 0;
    v.obj.visible = true;
  }

  play(v, name, { fade = 0.18, ts = 1, once = false } = {}) {
    if (v.R) { // tripo robot: 'Death' picks a death pose (the animator owns every other state from the per-frame input)
      if (name === 'Death') v.R.anim.setDeath(Math.random() < 0.5 ? 'death_back' : 'death_forward', Math.max(1.2, 1.8 * ts));
      return;
    }
    const a = v.actions[name]; if (!a) return;
    if (v.curName !== name) {
      const prev = v.cur;
      a.reset(); a.enabled = true; a.setEffectiveWeight(1);
      a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = once;
      if (prev) a.crossFadeFrom(prev, fade, false);
      a.play(); v.cur = a; v.curName = name;
    }
    a.timeScale = ts;
  }

  // Fold the robot's ~15 rigid bone-attached parts into one skinned mesh per material (weight 1 to the owning bone): 3 draw calls
  // instead of 15 in every pass. The merged mesh has its own skeleton over the same animated bones.
  mergeRobot(obj) {
    obj.updateMatrixWorld(true);
    const bones = []; obj.traverse((o) => { if (o.isBone) bones.push(o); });
    if (!bones.length) return;
    const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert(), rel = new THREE.Matrix4();
    const groups = new Map();
    const rigid = []; obj.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && o.geometry?.attributes.position && !noMergeAnc(o)) rigid.push(o); });
    for (const m of rigid) {
      let b = m.parent; while (b && !b.isBone) b = b.parent;
      if (!b || Object.keys(m.geometry.morphAttributes || {}).length) continue; // face morph targets stay on their own mesh
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
      g.applyMatrix4(rel.multiplyMatrices(inv, m.matrixWorld));
      const n = g.attributes.position.count, bi = bones.indexOf(b);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
      (groups.get(m.material.name) || groups.set(m.material.name, []).get(m.material.name)).push({ g, m });
    }
    if (!groups.size) return;
    const skel = new THREE.Skeleton(bones);
    for (const [name, list] of groups) {
      const geo = mergeGeometries(list.map((x) => x.g)); if (!geo) continue;
      const mesh = new THREE.SkinnedMesh(geo, list[0].m.material);
      mesh.name = 'merged_' + name; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
      obj.add(mesh); mesh.updateMatrixWorld(true); mesh.bind(skel);
      for (const { m } of list) m.parent.remove(m);
    }
  }

  // Fingers, palms and other tiny parts do not need to cast shadows or be mirrored: marks them so the shadow and reflection passes skip them.
  pruneSmall(obj) {
    obj.updateMatrixWorld(true);
    const b = new THREE.Box3(), s = new THREE.Vector3();
    obj.traverse((o) => {
      if (!o.isMesh) return;
      b.setFromObject(o); b.getSize(s);
      if (Math.max(s.x, s.y, s.z) < 1.2) { o.castShadow = false; o.userData.small = true; }
    });
  }

  // Draw-call budget: on this class of machine every draw costs ~45 us of CPU, so q0 drops small parts (hands, shoulders, hat).
  applyDetail(v) {
    if (v.R) { // budget (draw calls): q0 low mesh and no accessories, q1 accessories on the local player only, q2 on everyone
      const full = this.quality >= 2 || (this.quality === 1 && v.m.id === this.you), q = Math.min(this.quality, 1);
      if (v.R.quality !== q) { v.R.setQuality(q); this.patchDissolve(v.obj, teamHex(v.m.team), v.dis); v.R.setGhost(v.ghost); }
      v.R.setDetail({ hat: full, gear: this.quality >= 1 }); if (v.pad) v.pad.visible = this.quality > 0 && !this.wspec;
      return;
    }
    // Robot draw-call budget (every robot part is one draw call on the CPU): full gear/hat/hands everywhere at q2, only on the local player at q1, nothing at q0.
    const full = this.quality >= 2 || (this.quality === 1 && v.m.id === this.you);
    v.obj.traverse((o) => { if (o.isMesh && (o.userData.small || /^Hand/.test(o.name)) && !noMergeAnc(o)) o.visible = full; });
    if (v.look.hat) v.look.hat.g.visible = full;
    v.gear?.setDetail(!full); if (v.pad) v.pad.visible = this.quality > 0 && !this.wspec;
  }
  setGhost(v, on) {
    v.ghost = on;
    if (v.R) { v.R.setGhost(on); return; }
    v.obj.traverse((o) => { if (o.isMesh && o.material) { const sh = v.m.cls === 2 && !o.userData.noFade; o.material.transparent = on || sh; o.material.opacity = on ? 0.3 : sh ? 0.8 : 1; o.material.depthWrite = !on; } });
  }

  // ---- effects ----
  burst(x, z, color, n, speed, y = 1.4) {
    n = Math.ceil(n * (this.quality >= 2 ? 1 : this.quality === 1 ? 0.6 : 0.3));
    for (let i = 0; i < n; i++) {
      const a = rnd(0, TAU), up = rnd(4, 26), sp = speed * rnd(0.2, 1);
      this.sparks.spawn(x, y, z, Math.cos(a) * sp, up, Math.sin(a) * sp, rnd(0.7, 1.9), rnd(0.35, 0.9), hdr(color, rnd(1.8, 3.6)));
    }
  }

  ring(x, z, color, size = 24, life = 0.7) {
    const r = this.rings.find((q) => q.life <= 0) || this.rings[0];
    r.life = r.max = life; r.size = size; r.m.position.set(x, 0.12, z); r.m.material.color.copy(hdr(color, 2.0)); r.m.visible = true;
  }

  flashLight(x, y, z, color, power) {
    const f = this.flashes.find((q) => q.life <= 0) || this.flashes[0];
    f.l.position.set(x, y, z); f.l.color.set(color); f.peak = power; f.life = 0.35;
  }

  slash(x, z, face, color = 0xff4f6d) {
    const s = this.slashes.find((q) => q.life <= 0) || this.slashes[0];
    s.life = 0.28; s.ang = face; s.m.position.set(x, 2.6, z); s.m.material.color.copy(hdr(color, 3.2)); s.m.visible = true;
  }

  bolt(x, z, tx, tz, color, y = 2, n = 1, life = 0.25, jag = 0.9, blocky = false) {
    for (let i = 0; i < n; i++) this.arcs.spawn([x, y, z], [tx, y + rnd(-0.5, 0.5), tz], color, life, jag, blocky);
  }

  // gameplay events -> robot reactions (tripo robot): knock-downs, throws, catches, steals, whiffs, abilities
  robotEvent(e, v) {
    const A = v?.R?.anim, vic = (this.pv?.[e.b])?.R?.anim;
    switch (e.type) {
      case EV.STUN: { const s = e.b | 0; if (A) { if (s === 9) A.event('whiff'); else if (s === 1 || s === 6 || s === 8) v.knockT = s === 6 ? 1.4 : s === 1 ? 1.0 : 1.2; else if (s === 4) A.hit(0.5, 0, -0.3); } break; }
      case EV.THROW: A?.release((e.b * 8) <= 560 ? 0 : (e.b * 8) < 1150 ? 1 : 2); break;
      case EV.CATCH: A?.event(e.b ? 'catch_high' : 'catch'); break;
      case EV.STEAL: A?.event('tackle'); vic?.hit(0.7, 0, -0.5); break;
    }
  }

  handle(e, cl) {
    this._kick = { x: wx(e.x), z: wz(e.y), t: performance.now() }; // where the next camera kick comes from
    try { this.discView?.handle?.(e, cl); } catch (err) { if (!this._dvErr2) { this._dvErr2 = 1; console.warn('DiscView.handle failed', err); } }
    const meta = this.meta?.[e.a], x = wx(e.x), z = wz(e.y), v = this.pv?.[e.a];
    if (this.tripo) this.robotEvent(e, v);
    switch (e.type) {
      case EV.KILL: {
        this.planDeath(v, e, x, z);
        const col = meta ? teamHex(meta.team) : 0xffffff, mine = e.a === cl.you;
        this.burst(x, z, col, 120, 34); this.burst(x, z, 0xffffff, 40, 22);
        this.ring(x, z, col, 26, 0.75); this.ring(x, z, 0xffffff, 14, 0.4);
        this.flashLight(x, 4, z, col, 2200);
        this.shake = Math.max(this.shake, mine ? 1.6 : 0.8); this.punch = mine ? 1 : 0.5;
        this.slowT = mine ? 0.45 : 0.2; this.slowScale = mine ? 0.22 : 0.45;
        this.exBoost = 0.5; this.ex[2] = Math.min(1.2, this.ex[2] + 0.2); this.crowd.react('kill', meta ? 1 - meta.team : 0, 0.8, e.x, e.y);
        if (meta) this.ex[1 - meta.team] = Math.min(1.4, this.ex[1 - meta.team] + 0.45);
        break;
      }
      case EV.SHIELD: this.burst(x, z, 0xaaf0ff, 60, 26); this.ring(x, z, 0xaaf0ff, 18, 0.5); this.shake = Math.max(this.shake, 0.4); break;
      case EV.CAPTURE: { const col = teamHex(e.b); this.ring(x, z, col, 32, 0.9); this.burst(x, z, col, 50, 18, 0.4); this.flashLight(x, 5, z, col, 1200); this.ex[e.b] = Math.min(1.4, this.ex[e.b] + 0.35); break; }
      case EV.NODE: this.crowd.react('node', 0, 0.6, e.x, e.y); this.ring(x, z, 0xbfd4ff, 26, 0.7); this.burst(x, z, 0xbfd4ff, 24, 16, 0.4); break;
      case EV.REVIVE: { const col = meta ? teamHex(meta.team) : 0xffffff; this.ring(x, z, col, 32, 0.9); this.ring(x, z, 0xffffff, 16, 0.5); this.burst(x, z, col, 80, 28); this.flashLight(x, 4, z, col, 1800); this.shake = Math.max(this.shake, 0.5); if (meta) this.ex[meta.team] = Math.min(1.4, this.ex[meta.team] + 0.4); break; }
      case EV.PICKUP: { const pc = POWER_COL[e.b] ?? 0xffffff; this.burst(x, z, pc, 40, 20); this.ring(x, z, pc, 16, 0.5); if (e.b >= 8) { this.ring(x, z, 0xffffff, 28, 0.7); this.flashLight(x, 4, z, pc, 1400); } break; }
      case EV.WRAP: { // portal flash + streak at the entry point and at the mirrored exit point
        const ox = v ? v.px : x, oz = v ? v.pz : z;
        for (const [px, pz] of [[ox, oz], [x, z]]) {
          this.ring(px, pz, 0xb684ff, 18, 0.5); this.burst(px, pz, 0xb684ff, 26, 18, 2); this.flashLight(px, 4, pz, 0xb684ff, 1300);
          const dx = Math.abs(px) > HX - 6 ? -Math.sign(px) : 0, dz = dx ? 0 : -Math.sign(pz);
          for (let i = 0; i < 14; i++) this.sparks.spawn(px, rnd(0.6, 5), pz + rnd(-2, 2) * (dx ? 1 : 0), dx * rnd(10, 30) + rnd(-2, 2), rnd(0, 3), dz * rnd(10, 30) + rnd(-2, 2), rnd(0.25, 0.5), 0.5, hdr(0xd0b8ff, 4), 0.2, 4);
        }
        if (v) { v.trail.length = 0; v.px = x; v.pz = z; }
        break;
      }
      case EV.DASH: if (meta && !v?.jetting) this.burst(x, z, teamHex(meta.team), 16, 16, 0.3); break;
      case EV.PRISM: this.ring(x, z, 0xffffff, 80, 1.1); this.shake = Math.max(this.shake, 0.9); break;
      case EV.ROUND_START: this.ring(0, 0, 0xffffff, 90, 1.0); this.exBoost = 0.6; this.shake = 0.5; break;
      case EV.COUNT: this.intro = 0; break;
      case EV.POINTS: this.crowd.react((e.b | 0) === 3 ? 'goal3' : 'goal', e.a | 0, 1, e.x, e.y); break;
      case EV.ROUND_END: case EV.MATCH_END: if (e.a < 2) { this.ex[e.a] = 1.5; this.celebrate = e.a; this.waveT = 7; this.crowd.react(e.type === EV.MATCH_END ? 'matchWin' : 'roundWin', e.a, 1); this.fireCannons(e.a); this.confetti2(e.a); } break;
      case EV.OVERTIME: if (this.isDisc) break; this.crowd.react('suddenDeath', 0, 1); this.shake = 1.4; this.flashLight(0, 8, 0, CN, 3500); this.flashEl.style.opacity = 0.35; this.surgeFlash = 0.35; break;
      case EV.ABILITY: this.abilityFx(e, v, x, z, meta); break;
      case EV.STUN: {
        const src = e.b | 0;
        this.burst(x, z, 0xffe14a, 30, 16, 4); this.ring(x, z, 0xffe14a, 12, 0.4); this.shake = Math.max(this.shake, 0.5);
        if (src === 3) { this.ring(x, z, 0xffe14a, 24, 0.6); this.bolt(x, z, x + rnd(-6, 6), z + rnd(-6, 6), new THREE.Color(0xffe14a), 3, 3, 0.35, 1.4); }
        if (src === 1) { this.burst(x, z, 0xff7a3d, 26, 22, 2); this.ring(x, z, 0xff7a3d, 18, 0.45); }
        if (v) this.bolt(v.px, v.pz, v.px + rnd(-3, 3), v.pz + rnd(-3, 3), new THREE.Color(0xffe14a), 6, 4, 0.3, 1.2);
        break;
      }
      case EV.MUTATOR: { const m = mutatorById(e.a), c = new THREE.Color(m.color); this.ring(0, 0, c.getHex(), 120, 1.2); this.ring(0, 0, 0xffffff, 60, 0.8); this.flashEl.style.opacity = 0.25; this.surgeFlash = 0.25; this.shake = Math.max(this.shake, 0.6); break; }
      case EV.SURGE:
        if (e.a === 1) this.surgeWarn = 2.2;
        else if (e.a === 2) { this.surgeWarn = 0; this.flashEl.style.opacity = 0.7; this.surgeFlash = 0.7; this.shake = Math.max(this.shake, 1.1); this.ring(0, 0, CN, 140, 0.9); this.exBoost = 0.6; this.crowd.react('surge', 0, 1); }
        break;
      case EV.HACK: {
        const col = new THREE.Color(0x66ff99);
        const ux = v ? v.px : x, uz = v ? v.pz : z;
        this.bolt(ux, uz, x, z, col, 2.6, 7, 0.55, 1.4, true); this.bolt(ux, uz, x, z, new THREE.Color(0xffffff), 2.6, 2, 0.35, 0.4, true);
        for (let i = 0; i < 18; i++) { const f = i / 18; this.sparks.spawn(ux + (x - ux) * f, 2.4, uz + (z - uz) * f, rnd(-4, 4), rnd(2, 8), rnd(-4, 4), rnd(0.4, 0.9), 0.4, hdr(0x66ff99, 4)); }
        this.ring(x, z, 0x66ff99, 30, 0.8); this.ring(ux, uz, 0x66ff99, 14, 0.5); this.hackFlash[e.b] = 1; this.shake = Math.max(this.shake, 0.5);
        break;
      }
      case EV.STRIKE:
        if (e.a === 1) this.explode(x, z);
        break;
      case EV.WARP:
        if (e.b === 1) { this.ring(x, z, 0x5ee7ff, 20, 0.8); this.burst(x, z, 0x5ee7ff, 24, 10, 1); }
        else {
          const ox = v ? v.px : x, oz = v ? v.pz : z;
          for (const [px, pz] of [[ox, oz], [x, z]]) { this.ring(px, pz, 0x5ee7ff, 26, 0.6); this.ring(px, pz, 0xffffff, 12, 0.4); this.burst(px, pz, 0x5ee7ff, 50, 24, 2); this.flashLight(px, 4, pz, 0x5ee7ff, 1500); for (let i = 0; i < 14; i++) this.sparks.spawn(px + rnd(-1, 1), 0.3, pz + rnd(-1, 1), 0, rnd(18, 34), 0, rnd(0.4, 0.8), 0.7, hdr(0x5ee7ff, 4), 0.1); }
          this.bolt(ox, oz, x, z, new THREE.Color(0x5ee7ff), 3, 2, 0.25, 1);
          if (v) { v.px = x; v.pz = z; v.trail.length = 0; }
        }
        break;
    }
  }

  abilityFx(e, v, x, z, meta) {
    const cls = e.b | 0, col = meta ? teamHex(meta.team) : 0xffffff, RA = v?.R?.anim;
    if (RA) { const ab = { 1: 'tackle', 2: 'phase', 3: 'slam', 4: 'aim', 6: 'slash' }[cls]; if (ab) RA.play(ab); if (cls === 5) v.hackT = 1.4; }
    if (v) { v.abAt = this.t; if (cls === 4 || cls === 6) { v.fxT = 0.5; v.fxName = cls === 4 ? 'snipe' : 'blade'; } v.R?.gearEvent({ 1: 'bash', 3: 'pulse', 4: 'aim', 6: 'slash' }[cls]); }
    switch (cls) {
      case 1: // Bash: shield-charge streak + shockwave + dust
        if (v) v.bashT = 0.28;
        this.ring(x, z, 0xff7a3d, 26, 0.5); this.ring(x, z, 0xffd2a8, 15, 0.35); this.burst(x, z, 0xff7a3d, 36, 24, 1.6); this.shake = Math.max(this.shake, 0.7); this.flashLight(x, 4, z, 0xff7a3d, 1400);
        for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; this.smoke.puff(x + Math.cos(a) * 1.5, 0.6, z + Math.sin(a) * 1.5, 0xb4a392, rnd(2.6, 4), rnd(0.7, 1.2), rnd(0.5, 1.2), 0, 0.6); this.smoke.v[((this.smoke.i + this.smoke.n - 1) % this.smoke.n) * 3] = Math.cos(a) * 9; this.smoke.v[((this.smoke.i + this.smoke.n - 1) % this.smoke.n) * 3 + 2] = Math.sin(a) * 9; }
        break;
      case 2: this.ring(x, z, 0xb9a8ff, 22, 0.7); this.burst(x, z, 0xb9a8ff, 36, 14, 3); for (let i = 0; i < 14; i++) this.smoke.puff(x + rnd(-1.8, 1.8), rnd(0.8, 7.5), z + rnd(-1.8, 1.8), 0xa898ff, rnd(3, 5), rnd(1, 1.8), rnd(1, 3), 4); break;
      case 3: { // Pulse: expanding electric ring + arcs
        this.ring(x, z, 0xffe14a, 32, 0.6); this.ring(x, z, 0xffffff, 18, 0.35); this.ring(x, z, 0xffe14a, 26, 0.9); this.ring(x, z, 0xffe14a, 48, 1.1);
        const c = new THREE.Color(0xffe14a);
        for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU + rnd(-0.2, 0.2), r = rnd(7, 15); this.bolt(x, z, x + Math.cos(a) * r, z + Math.sin(a) * r, c, 2.2, 1, rnd(0.25, 0.5), 1.4); }
        this.burst(x, z, 0xffe14a, 80, 34, 2); this.flashLight(x, 5, z, 0xffe14a, 3200); this.shake = Math.max(this.shake, 1.1);
        break;
      }
      case 4: this.ring(x, z, 0x5ee7ff, 18, 0.5); this.ring(x, z, 0xffffff, 10, 0.3); break;
      case 5: this.ring(x, z, 0x66ff99, 20, 0.5); break;
      case 6: this.slash(x, z, v ? v.face : 0); this.burst(x, z, 0xff4f6d, 40, 30, 2); this.shake = Math.max(this.shake, 0.5); this.flashLight(x, 4, z, 0xff4f6d, 1200); break;
    }
    if (col && cls === 0) this.ring(x, z, col, 14, 0.4);
  }

  confetti2() {}

  resetCrowdMood() { this.ex = [0.3, 0.3, 0.3]; this.celebrate = -1; this.waveT = 0; }

  // Camera impact spring. Events still raise `this.shake` (many call sites); a rise is turned into a directional kick away from the event,
  // so hits shove the view with mass and settle with one soft overshoot instead of random per-frame jitter.
  shakeScale() { const s = this.settings; return s && s.shake === false ? 0 : s && s.reduced ? 0.35 : 1; }

  camSpringStep(dt, scale) {
    const cs = this.camSpring, cam = this.camera;
    const rise = this.shake - this._shkSeen;
    if (rise > 0.02 && scale > 0) {
      const m = rise * scale, k = this._kick;
      if (k && Number.isFinite(k.x + k.z) && performance.now() - k.t < 120) {
        cam.getWorldDirection(_dir);
        const tg = _dir.y < -0.01 ? -cam.position.y / _dir.y : 0;
        let dx = cam.position.x + _dir.x * tg - k.x, dz = cam.position.z + _dir.z * tg - k.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
        cs.v.x += dx * m * 26; cs.v.z += dz * m * 26; cs.v.y -= m * 9; cs.vr += (dx >= 0 ? 1 : -1) * m * 0.12;
      } else { cs.v.y -= m * 26; cs.vr += m * 0.05; } // global events (round start, surge): the whole view dips
    }
    this._kick = null;
    // semi-implicit integration in two substeps; zeta ~0.5 (position) and ~0.45 (roll)
    const h = Math.min(dt, 1 / 30) / 2;
    for (let i = 0; i < 2; i++) {
      cs.v.addScaledVector(cs.p, -170 * h).multiplyScalar(1 - 13 * h); cs.p.addScaledVector(cs.v, h);
      cs.vr += -220 * cs.r * h; cs.vr *= 1 - 13.4 * h; cs.r += cs.vr * h;
    }
    if (!Number.isFinite(cs.p.x + cs.p.y + cs.p.z + cs.r)) { cs.p.set(0, 0, 0); cs.v.set(0, 0, 0); cs.r = cs.vr = 0; } // never let a bad event poison the camera
    if (this.camTrace) this.camTrace.push([this.t, cs.p.x, cs.p.y, cs.p.z, cs.r]);
  }

  // ---- per frame ----
  // Frame-time percentiles over the last ~4 s plus last-frame draw cost. Averages hide the spikes players feel, so this reports the tail.
  perf() {
    const n = Math.min(this.ftN, 240); if (n < 10) return null;
    const a = Array.from(this.ft.subarray(0, n)).sort((x, y) => x - y), r = this.gl.info.render;
    return { p50: a[n >> 1], p95: a[Math.floor(n * 0.95)], worst: a[n - 1], hitches: a.filter((v) => v > 33.4).length, calls: r.calls, tris: r.triangles, rs: this.rs, q: this.quality };
  }

  frame(cl, now, dt) {
    this.rawDt = dt; dt = Math.min(dt, 0.05);
    this.frameAvg = this.frameAvg * 0.95 + dt * 1000 * 0.05; this.frameNo++;
    this.ft[this.ftN++ % 240] = this.rawDt * 1000; this.gl.info.reset();
    if (this._rs) this._doResize();
    // Auto: dynamic resolution first (render scale 0.5-1.0 in 0.1 steps, evaluated every 2 s with hysteresis), the quality tier only when the scale
    // is already at its floor (at most one tier change per 10-20 s; mid-round only when clearly below 50 fps). Every change happens inside the frame, so it can never flash.
    if (!this.pinned && this.t - this.rsLast >= 2 && this.frameNo > 90) {
      this.rsLast = this.t; const avg = this.frameAvg;
      if (avg > 17.6) { // below ~57 fps
        const rsMin = this.quality > 0 ? 0.7 : 0.5; // a tier is a better trade than a blurry picture: High / Medium stop at 0.7 scale, then drop a tier
        if (this.rs > rsMin + 0.01) { this.rs = Math.max(rsMin, +(this.rs - 0.1).toFixed(2)); this.rsDrop = this.t; this.resize(); this.dbgNote('renderScale ' + this.rs); }
        else if (this.quality > 0 && (cl.phase !== PHASE.ROUND || avg > 20) && this.t - this.lastQ >= (cl.phase !== PHASE.ROUND ? 20 : 10)) { this.quality--; this.lastQ = this.t; this.rs = 1; this.frameAvg = 16; this.applyQuality(); this._doResize(); this.onQuality?.(this.quality); }
      } else if (avg < 17.0 && this.rs < 0.99 && this.t - this.rsDrop > this.rsWait) { // vsync-capped and stable: try a notch up, back off for longer if it does not hold
        this.rs = Math.min(1, +(this.rs + 0.1).toFixed(2)); this.rsTry = this.t; this.resize(); this.dbgNote('renderScale ' + this.rs);
      }
      if (this.rsTry && this.t - this.rsTry < 4 && avg > 18.5) { this.rsWait = Math.min(120, this.rsWait * 2); this.rsDrop = this.t; }
    }    if (this.frameAvg < 22) this.slow = Math.max(0, this.slow - 1);
    if (!this.map) return;
    this.t += dt;
    let vdt = dt;
    if (this.slowT > 0) { this.slowT -= dt; vdt = dt * this.slowScale; }
    const t = this.t, snap = cl.latest, phase = cl.phase, armed = phase !== PHASE.COUNT;
    const beamT = cl.beamTime();
    const em = snap ? snap.em : (this.map.emitters || []).map((e) => e.color);
    this.beams = this.beams || [];
    const nb = this.map.emitters?.length ? computeBeams(this.map, beamT, em, this.beams) : 0;
    this.nbLast = nb;
    const myTeam = cl.you >= 0 && cl.meta[cl.you] ? cl.meta[cl.you].team : -1;
    const me = cl.you >= 0 && cl.me && cl.me.alive ? cl.selfPos() : null;
    const mut = snap?.mut ?? 0, fxb = snap?.fx ?? 0, rev = !!(fxb & FX.REVERSED);
    this.mutId = mut;

    // mutator state
    this.blackout += ((mut === 4 ? 1 : 0) - this.blackout) * Math.min(1, dt * 2.5);
    if (this.surgeWarn > 0) this.surgeWarn -= dt;
    const warn = !!(fxb & FX.SURGE_WARN) || this.surgeWarn > 0;
    this.surgeFlash *= Math.pow(0.02, dt);
    const warnA = warn ? 0.35 + 0.35 * Math.sin(t * 16) : (fxb & FX.SURGE_ON ? 0.22 : 0);
    this.warnEl.style.opacity = Math.max(0, warnA).toFixed(3); this.flashEl.style.opacity = this.surgeFlash.toFixed(3);
    if (mut === 2 && rev !== this.prevRev) { this.revFlip = 1; this.ring(0, 0, 0xb684ff, 140, 0.9); this.shake = Math.max(this.shake, 0.5); }
    this.prevRev = rev;
    if (this.prevEm && mut === 5 && snap) {
      let swaps = 0; for (let i = 0; i < em.length; i++) if (em[i] < 2 && this.prevEm[i] < 2 && em[i] !== this.prevEm[i]) swaps++;
      if (swaps >= 2) { this.ring(0, 0, CA, 150, 1.0); this.ring(0, 0, CB, 110, 1.3); this.flashEl.style.opacity = 0.3; this.surgeFlash = 0.3; this.exBoost = 0.7; this.shake = Math.max(this.shake, 0.8); }
    }
    if (this.prevEm && mut === 9 && snap) { // Short Fuse: a captured laser burns out; show it dying along its length
      for (let i = 0; i < em.length; i++) if (this.prevEm[i] < 2 && em[i] === 3) {
        for (let k = 0; k < nb; k++) { const b = this.beams[k]; if (b.e !== i) continue; for (let s = 0; s < 18; s++) { const f = Math.random(); this.sparks.spawn(wx(b.x1 + (b.x2 - b.x1) * f), BEAM_Y, wz(b.y1 + (b.y2 - b.y1) * f), rnd(-6, 6), rnd(3, 12), rnd(-6, 6), rnd(0.5, 1.2), 0.5, hdr(0xff8a30, 4)); } }
        const em0 = this.map.emitters[i]; if (em0) { this.ring(wx(em0.x), wz(em0.y), 0xff8a30, 22, 0.6); this.flashLight(wx(em0.x), 4, wz(em0.y), 0xff8a30, 900); }
      }
    }
    this.prevEm = snap ? Array.from(em) : null;

    // beams
    const closest = { d: 9999 };
    const frost = !!(fxb & (FX.FREEZE | FX.SLOW)), divide = !!(fxb & FX.DIVIDE);
    this.beamFx.update(this.beams, nb, { t, armed, myTeam, blackout: this.blackout, surgeWarn: warn, me, closest, audio: this.beamAudio, kinds: this.emKinds, frost, divide, fuse: mut === 9, onSfx: (...a) => this.onSfx?.(...a) }, dt);
    const lockBits = snap?.fx2 ?? 0;
    this.updatePortals(!!(fxb & FX.WRAP), !!(fxb & FX.LOCK) && !!(lockBits & 1), !!(fxb & FX.LOCK) && !!(lockBits & 2), t, dt);
    this.closest = closest.d;
    if (me) {
      const X = wx(me.x), Z = wz(me.y);
      if (closest.d < 35 && closest.d > 17 && this.prevNear >= 35 && t > this.nearCool && phase === PHASE.ROUND) { this.nearCool = t + 1; this.onSfx?.('nearMiss', X, Z); }
      this.prevNear = closest.d;
    }
    const ot = (snap?.ot ?? 45) * 60;
    const inset = insetAt(beamT * 60, ot);
    this.updateSqueeze(!this.isDisc && (phase === PHASE.ROUND || phase === PHASE.ROUND_END) ? inset : 0, t); // disc maps never have sudden death

    // hubs
    this.hubs.forEach((h, i) => {
      const dormant = !!h.e.appear && beamT < h.e.appear;
      if (dormant) { // not online yet: dark hub and a power-up countdown hologram
        for (const [mt] of h.tint) mt.color.setRGB(0.02, 0.03, 0.05);
        if (h.light) h.light.intensity = 0;
        if (h.pod) h.pod.visible = false;
        if (h.holo) { h.holo.visible = true; h.setCount(Math.ceil(h.e.appear - beamT)); h.holo.material.opacity = 0.7 + 0.3 * Math.sin(t * 6); }
        h.wasDormant = true; return;
      }
      if (h.wasDormant) { // startup flash and shockwave when the emitter comes online
        h.wasDormant = false; if (h.holo) h.holo.visible = false; if (h.pod) h.pod.visible = true;
        const px = h.kind === 'orbit' || h.kind === 'lissa' || h.kind === 'sweep' ? wx(h.e.x) : h.g.position.x, pz = h.kind === 'orbit' || h.kind === 'lissa' || h.kind === 'sweep' ? wz(h.e.y) : h.g.position.z;
        this.ring(px, pz, 0xffffff, 60, 0.9); this.ring(px, pz, beamHex(em[i]), 90, 1.2); this.burst(px, pz, beamHex(em[i]), 60, 26, 2); this.flashLight(px, 5, pz, beamHex(em[i]), 3000); this.shake = Math.max(this.shake, 0.9);
      }
      const c = beamHex(em[i]), hf = this.hackFlash[i] || 0;
      for (const [mt, k] of h.tint) mt.color.copy(hdr(c, k * (1 + hf * 0.8) * beamGain(em[i])));
      if (h.kind === 'burst') { // barrel swings to the next shot, charge glow builds during the telegraph, flash on fire
        const e = h.e, spd = em.spd || 1, u = (beamT * spd) / e.period + e.phase, k = Math.floor(u), f = u - k, fire = e.fire || 0.3, tele = e.tele || 0.28;
        let ang, ch = 0, shot = 0;
        if (f < fire) { ang = e.ang0 + k * e.step; shot = 1 - f / fire; }
        else if (f > 1 - tele) { ang = e.ang0 + (k + 1) * e.step; ch = (f - (1 - tele)) / tele; }
        else { const s = (f - fire) / Math.max(0.001, 1 - tele - fire); ang = e.ang0 + (k + s * s * (3 - 2 * s)) * e.step; }
        h.head.rotation.y = -ang;
        h.charge.scale.setScalar(0.4 + 4.5 * ch * ch + 6 * shot); h.charge.material.color.copy(hdr(shot > 0 ? 0xffffff : 0xff6a3a, 1 + 3 * ch + 3 * shot));
        h.muzzle.material.color.copy(hdr(ch > 0 ? 0xff6a3a : c, 1.5 + 4 * ch + 4 * shot));
        if (h.light) { h.light.color.set(shot > 0 ? 0xffffff : 0xff6a3a); h.light.intensity = (ch * 500 + shot * 1500) * (1 - this.blackout * 0.4); }
      } else if (h.light) { h.light.color.set(c); h.light.intensity = (130 + 45 * Math.sin(t * 6 + i)) * (1 + hf * 3) * (1 - this.blackout * 0.5); }
      if (h.collar && h.kind === 'spin') h.collar.rotation.z = beamT * 2.4 * (h.e.dir || 1);
      if (h.kind === 'spin' || h.kind === 'ring') { const s = 1 + 0.06 * Math.sin(t * 8 + i) + hf * 0.5 + (warn ? 0.2 * Math.sin(t * 40) : 0); h.core.scale.setScalar(s); if (hf > 0.05) h.core.position.x = rnd(-hf, hf) * 0.4; else h.core.position.x = 0; }
      if (h.crown) h.crown.rotation.z = t * 1.2;
      if (h.gimbal) { h.gimbal.rotation.y = t * 1.6; h.gimbal.children[0].rotation.x = t * 2.3; h.gimbal.children[1].rotation.z = -t * 1.9; }
      if (h.pod) {
        const b = this.beams.slice(0, nb).find((q) => q.e === i);
        if (b) {
          const mx = wx((b.x1 + b.x2) / 2), mz = wz((b.y1 + b.y2) / 2);
          h.pod.position.x = mx; h.pod.position.z = mz; h.pod.position.y = BEAM_Y + (h.kind === 'orbit' ? 0.25 * Math.sin(t * 3 + i) : 0);
          h.pod.rotation.y = -Math.atan2(wz(b.y2) - wz(b.y1), wx(b.x2) - wx(b.x1)) + t * 0.0;
          if (h.spot) { h.spot.position.x = mx; h.spot.position.z = mz; }
          if (h.prop) h.prop.rotation.z = t * 6;
        }
      }
    });
    for (const k of Object.keys(this.hackFlash)) { this.hackFlash[k] -= dt * 1.6; if (this.hackFlash[k] <= 0) delete this.hackFlash[k]; }
    // reverse chevrons
    this.revFlip = Math.max(0, this.revFlip - dt * 2);
    const tgt = rev ? Math.PI : 0; this.revAngle += (tgt - this.revAngle) * Math.min(1, dt * 7);
    for (const c of this.chevrons) {
      c.g.visible = mut === 2; if (mut !== 2) continue;
      c.g.rotation.y = -t * 1.4 * c.dir * (rev ? -1 : 1); c.g.rotation.x = this.revAngle;
      c.g.children.forEach((m) => { m.material.opacity = 0.5 + 0.35 * Math.sin(t * 5 + m.position.x); });
    }
    // nodes
    this.pads.forEach((p, i) => {
      const st = snap?.pads ? snap.pads[i] : null, on = !!(st && st.active);
      if (on && !p.on) p.t = 0;
      p.on = on; p.g.visible = on;
      if (!on) return;
      p.t = Math.min(1, p.t + dt * 2.6);
      const pop = 1 - Math.pow(1 - p.t, 3) * Math.cos(p.t * 9), hot = st.prog > 0.02;
      const tint = hot ? teamHex(st.team) : 0xbfd4ff;
      p.mat.uniforms.uV.value = (st.team === 0 ? -1 : 1) * st.prog; p.mat.uniforms.uTime.value = t + i; p.mat.uniforms.uBase.value.set(tint);
      p.gem.scale.setScalar(pop * (1 + st.prog * 0.5)); p.gem.rotation.y = t * 2.2; p.gem.rotation.x = Math.sin(t * 1.3 + i) * 0.3; p.gem.position.y = 3.2 + Math.sin(t * 3 + i) * 0.35;
      p.cage.scale.setScalar(pop); p.cage.rotation.y = -t * 1.1; p.cage.rotation.z = t * 0.7; p.cage.position.y = p.gem.position.y; p.cage.material.color.copy(hdr(tint, 1.4));
      p.gem.material.color.copy(hdr(tint, 2.2)); p.halo.material.color.copy(hdr(tint, 1.2)); p.halo.position.y = p.gem.position.y; p.halo.scale.setScalar(9 * pop);
      { const ps = Math.max(0.05, Math.min(1.15, pop)); p.plat.scale.y = ps; p.plat.position.y = 0.35 * ps; p.platRing.position.y = 0.72 * ps; p.platRing.material.color.copy(hdr(tint, 2.2 + 0.8 * Math.sin(t * 6 + i))); }
      p.col.scale.set(1, Math.max(0.01, pop), 1); p.col.material.color.copy(hdr(tint, 1.2));
      p.lines.forEach((l, j) => { l.material.color.copy(hdr(beamHex(em[p.link[j]]), 1.5)); l.material.opacity = 0.22 + 0.14 * Math.sin(t * 5 + j); });
    });
    this.updatePickups(snap, t);
    for (const p of this.arena.props || []) p.update(t);
    this.updatePlayers(cl, snap, now, dt, vdt, t, phase);
    if (this.discView && (cl.latest || this.isDisc)) { try { this.discView.frame(cl, now, dt); } catch (err) { if (!this._dvErr) { this._dvErr = 1; console.warn('DiscView.frame failed', err); } } }

    this.sparks.update(vdt); this.smoke.update(vdt, this.camera.quaternion); this.confetti.update(vdt); this.frags.update(vdt); this.arcs.update(dt);
    for (const r of this.rings) {
      if (r.life <= 0) { r.m.visible = false; continue; }
      r.life -= vdt; const k = 1 - Math.max(0, r.life) / r.max;
      r.m.scale.setScalar(r.size * (0.15 + Math.pow(k, 0.55))); r.m.material.opacity = (1 - k);
    }
    for (const s of this.slashes) {
      if (s.life <= 0) { s.m.visible = false; continue; }
      s.life -= dt; const k = 1 - s.life / 0.28;
      s.m.rotation.z = s.ang - Math.PI / 2 * 0 + 0; s.m.rotation.set(-Math.PI / 2, 0, -s.ang + k * 0.8 - 0.4); s.m.scale.setScalar(4 + k * 5); s.m.material.opacity = 1 - k;
    }
    for (const f of this.fire) {
      if (f.life <= 0) { f.s.visible = false; continue; }
      f.life -= vdt; const k = 1 - Math.max(0, f.life) / f.max;
      f.s.scale.setScalar(10 + 24 * Math.pow(k, 0.5)); f.s.material.opacity = Math.pow(1 - k, 1.5); f.s.position.y = 3 + 4 * k;
    }
    for (const s of this.scorches) {
      if (s.life <= 0) { s.m.visible = false; continue; }
      s.life -= dt; s.m.material.opacity = Math.min(0.85, s.life / 4);
    }
    if (this.mutId === 7 && phase === PHASE.ROUND && this.frameNo % 7 === 0) { const x = rnd(-HX, HX), z = rnd(-HZ, HZ); this.sparks.spawn(x + 20, 45, z - 10, -26, -52, 13, 0.7, 1.6, hdr(0xff8a3a, 3), 0, 0); }
    for (const f of this.flashes) { if (f.life <= 0) { f.l.intensity = 0; continue; } f.life -= dt; f.l.intensity = f.peak * Math.pow(Math.max(0, f.life / 0.35), 2); }

    // mutator ambience: rush speed lines, shield rain
    if (mut === 3 && phase === PHASE.ROUND) for (let i = 0; i < 2; i++) { const d = Math.random() < 0.5 ? 1 : -1; this.sparks.spawn(-d * (HX + 4), rnd(0.6, 7), rnd(-HZ, HZ), d * rnd(110, 170), 0, 0, rnd(0.45, 0.8), 1.4, hdr(Math.random() < 0.5 ? 0xffa060 : 0xffffff, 2.2), 0, 0); }
    if (mut === 6 && phase === PHASE.ROUND && this.frameNo % 2 === 0) this.confetti.spawn(rnd(-HX, HX), 36, rnd(-HZ, HZ), 0, -16, 0, 3, 0.6, 1.0, hdr(0x8ff0ff, 2.4), 0.1);

    // crowd mood: brightens with excitement, backs the leading team
    this.exBoost *= Math.pow(0.2, dt);
    this.waveT = Math.max(0, this.waveT - dt);
    const base = phase === PHASE.ROUND ? 0.5 : phase === PHASE.COUNT ? 0.55 : 0.4;
    const sc = snap?.score || cl.score || [0, 0];
    for (let i = 0; i < 3; i++) this.ex[i] += ((base + (i < 2 && sc[i] > sc[1 - i] ? 0.1 : 0)) - this.ex[i]) * Math.min(1, dt * 0.7);
    const exv = this.ex.map((e) => Math.min(1.4, e + this.exBoost * 0.4));
    const avgEx = (exv[0] + exv[1] + exv[2]) / 3;
    const wave = this.waveT > 0 ? Math.min(1, this.waveT) : avgEx > 0.95 ? 0.7 : 0;
    this.crowd.setExcite(avgEx * 0.8); this.crowd.setBrightness(0.45 * (1 - this.blackout * 0.7)); this.crowd.update(t, dt, this.camera); this.amb.update(t);
    if (this.waveT > 0 && !this._wv) { this._wv = true; this.crowd.startWave(this.celebrate >= 0 ? this.celebrate : 0, 1, 2); } else if (this.waveT <= 0) this._wv = false;
    holoUniforms.uTime.value = t;
    for (const p of this.players() ) p.look.update(t);

    // lights: blackout dims the house, beams get brighter
    const dim = 1 - this.blackout * 0.88;
    this.robotFill.value = (this.kk ? 0.08 : 0.45) * (1 - this.blackout * 0.9); // self-lit fill keeps robots readable at every quality tier and on every map; Blackout still dims it
    const we = this.wspec?.env; this.hemi.intensity = (we ? we.hemi[2] : 1.0) * dim; this.keyLight.intensity = (we ? we.key[1] : 1.6) * dim;
    for (const p of this.pools || []) p.intensity = 650 * dim; // overhead fill dims only in Blackout
    const flr = this.arena?.floor;
    if (flr) { // the pitch stays lit by its own emissive floor fill; only Blackout lowers it
      const fk = 1 - this.blackout * 0.88, std = flr.userData.std || flr.material;
      if (std.emissiveIntensity !== undefined) std.emissiveIntensity = 0.26 * fk;
      if (flr.userData.basic) flr.userData.basic.color.setRGB(0.6 * fk, 0.62 * fk, 0.69 * fk);
    } this.scene.environmentIntensity = (we ? 0.55 : 0.28) * (1 - this.blackout * 0.8);
    this.gl.toneMappingExposure = (we ? we.expo : 1.1) * (1 - this.blackout * 0.2);
    const sirenOn = this.sqOn ? 1 : 0;
    if (sirenOn) { this.hemi.color.setRGB(0.35 + 0.6 * Math.max(0, Math.sin(t * 9)), 0.25, 0.3); } else if (!we) this.hemi.color.setHex(this.isDisc ? 0x9ea8c0 : 0x5a78c8);
    for (const s of this.spots) {
      s.l.target.position.set(s.base.x + Math.sin(t * s.sp + s.ph) * 55, 0, s.base.z + Math.cos(t * s.sp * 0.8 + s.ph) * 30);
      s.l.intensity = (800 + 500 * (0.5 + 0.5 * Math.sin(t * 1.7 + s.ph)) + this.exBoost * 900) * dim * (this.isDisc ? 0.2 : 1);
      s.g.lookAt(s.l.target.position); const d = s.g.position.distanceTo(s.l.target.position); s.cone.scale.set(1, d / 100, 1);
      s.cone.material.uniforms.uA.value = (0.05 + this.exBoost * 0.08) * dim;
      s.fx.can.lookAt(s.l.target.position); s.fx.can.updateMatrixWorld(true);
      const c = Math.sin(t * 0.25 + s.ph) > 0 ? this.map.theme.accent : this.map.theme.accent2; s.l.color.set(c); s.cone.material.uniforms.uColor.value.set(c); s.fx.lensMat.color.set(c).multiplyScalar(4 * dim + 0.3);
    }
    this.venue.update(t, dt, { siren: sirenOn, camY: this.camera.position.y });
    if (this.frameNo % 30 === 0) { this.venue.board.wrap = !!(fxb & (FX.WRAP ?? 8)); this.venue.board.lock = !!(fxb & (FX.LOCKDOWN ?? 16)); this.venue.setScore(sc, cl.round || snap?.round || 1, phase === PHASE.MATCH_END ? 'MATCH OVER' : mut ? mutatorById(mut).name.toUpperCase() : ''); }

    // camera: cinematic intro swoop, subtle follow, punch + shake
    const ssc = this.shakeScale(); // honours the Camera shake / Reduced effects settings
    this.punch *= Math.pow(0.02, dt);
    this.camSpringStep(dt, ssc);
    this.shake *= Math.pow(0.004, dt); this._shkSeen = this.shake;
    const cam = this.camera, d = this.dist, tilt = this.tilt;
    if (this.isDisc && cl.latest) this.discCamera(cl, snap, dt);
    else {
    const camP = this.camP || (this.camP = new THREE.Vector3()); camP.set(0, 0, 0); let camN = 0;
    for (const v of this.pv) if (v.m.id === cl.you && v.alive && v.root.visible) { camP.set(v.px, 0, v.pz); camN = 1; }
    const follow = camN ? camP.multiplyScalar(0.1) : _v.set(0, 0, 0);
    this.camTarget.lerp(follow, 1 - Math.exp(-dt * 3));
    let px = this.camTarget.x, py = d * Math.sin(tilt), pz = this.camTarget.z + d * Math.cos(tilt) + this.fz;
    if (!cl.latest) { const a = t * 0.12; px = Math.sin(a) * d * 0.55; pz = Math.cos(a) * d * 0.62 + 10; py = d * 0.62; }
    if (this.intro < 1) {
      this.intro = Math.min(1, this.intro + dt / 2.8); const e = ease(this.intro);
      px += (-d * 0.5 - px) * (1 - e); py += (18 - py) * (1 - e); pz += (d * 0.42 - pz) * (1 - e);
    }
    const so = this.camSpring.p;
    cam.position.set(px + so.x, py + so.y, pz + so.z);
    cam.lookAt(this.camTarget.x * 0.6, 0, this.camTarget.z * 0.6 + this.fz);
    cam.rotateZ(this.camSpring.r);
    }
    cam.fov = 38 - this.punch * 3.5 + (mut === 3 ? 2 : 0); cam.updateProjectionMatrix();
    if (this.dbgCam) { cam.position.set(...this.dbgCam.p); cam.lookAt(...this.dbgCam.t); cam.fov = this.dbgCam.fov || 38; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); } // test hook: ?dbg camera pose

    if (this.quality >= 2 && this.frameNo % 3 === 0) this.renderReflection();
    if (this.quality === 0) this.gl.render(this.scene, this.camera); else this.post.render();
    if (this.dbg) this.dbgProbe(this.rawDt);
  }

  players() { return this.pv || []; }

  // Disc mode: the field is larger than the screen, so the camera follows the local player (or the disc when spectating) with critically
  // damped smoothing, leans toward the aim direction and the disc, rolls slightly on fast moves, and never leaves the stands.
  discCamera(cl, snap, dt) {
    const cam = this.camera, aspect = cam.aspect, base = 67.5; // 1350 sim units of field width at 1.0x
    const me = cl.you >= 0 && cl.me && cl.me.alive ? cl.selfPos() : null;
    const dsc = snap?.disc && Number.isFinite(snap.disc.x) ? snap.disc : null;
    // zoom out when the disc is far from the player: low-passed distance, damped zoom (no pumping), 1.0x while holding the disc
    const holding = !!(dsc && me && dsc.owner === cl.you);
    const distSim = me && dsc ? Math.hypot(dsc.x - me.x, dsc.y - me.y) : 0;
    const Z = (this.dz ||= { d: distSim, zoom: 1 });
    Z.d += (distSim - Z.d) * (1 - Math.exp(-dt / 0.6));
    const zt = holding || !me || !dsc ? 1 : 1 + 0.6 * smooth01((Z.d - 700) / 1300);
    Z.zoom += (zt - Z.zoom) * (1 - Math.exp(-dt / 0.6));
    this.camZoom = Z.zoom;
    const zn = Math.max(0, Math.min(1, (Z.zoom - 1) / 0.6));
    const halfW = base * Z.zoom, dist = (2 * halfW) / (2 * Math.tan(THREE.MathUtils.degToRad(19)) * aspect);
    let tx = 0, tz = 0;
    if (me) {
      tx = wx(me.x); tz = wz(me.y);
      if (dsc && !holding) { const dx = wx(dsc.x) - tx, dz = wz(dsc.y) - tz, dN = Math.min(1, distSim / 2000), f = Math.min(0.3, dN * (0.1 + 0.2 * zn)); tx += dx * f; tz += dz * f; }
    } else if (dsc) { tx = wx(dsc.x); tz = wz(dsc.y); }
    const halfH = (halfW / aspect) * 1.25;
    const cx = Math.max(0, HX + 14 - halfW), cz = Math.max(0, HZ + 14 - halfH);
    tx = Math.max(-cx, Math.min(cx, tx)); tz = Math.max(-cz, Math.min(cz, tz));
    const S = (this.dcam ||= { x: tx, z: tz, vx: 0, vz: 0 });
    // critically damped spring, ~0.25 s settling
    const w = 2 / 0.25, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    for (const [p, v] of [['x', 'vx'], ['z', 'vz']]) {
      const tgt = p === 'x' ? tx : tz, ch = S[p] - tgt, tmp = (S[v] + w * ch) * dt;
      S[v] = (S[v] - w * tmp) * e; S[p] = tgt + (ch + tmp) * e;
    }
    const tilt = 0.98, roll = 0; // the camera depends only on the player position and the disc: no aim, mouse, tilt or roll reaction
    const place = (ox, oz) => { cam.position.set(S.x + ox, Math.max(dist * Math.sin(tilt), 56), S.z + oz + dist * Math.cos(tilt)); cam.lookAt(S.x + ox, 0, S.z + oz); cam.rotateZ(roll); cam.updateMatrixWorld(true); };
    let ox = 0, oz = 0; place(0, 0);
    // HARD RULE: the local player is always inside a safe box (>= ~16% margin, clear of the HUD bands), applied after follow, aim lean,
    // disc bias, zoom-out and roll. The box is checked at the predicted position and 0.15 s ahead, and the camera is shifted to satisfy it.
    if (me) {
      const H = window.innerHeight || 720, xLim = 0.68, yTop = 1 - 2 * Math.max(0.175, 100 / H), yBot = -(1 - 2 * Math.max(0.175, 110 / H));
      const vx = cl.me?.vx || 0, vy = cl.me?.vy || 0, P = this._safePts || (this._safePts = [new THREE.Vector3(), new THREE.Vector3()]);
      P[0].set(wx(me.x), 0, wz(me.y)); P[1].set(wx(me.x + vx * 0.15), 0, wz(me.y + vy * 0.15));
      for (let it = 0; it < 5; it++) {
        let moved = false;
        for (const pt of P) {
          _v3.copy(pt).project(cam);
          const cxn = Math.max(-xLim, Math.min(xLim, _v3.x)), cyn = Math.max(yBot, Math.min(yTop, _v3.y));
          if (cxn !== _v3.x || cyn !== _v3.y) {
            const a = this.floorAtNdc(_v3.x, _v3.y, _v1), b = this.floorAtNdc(cxn, cyn, _v2);
            if (a && b) { ox += a.x - b.x; oz += a.z - b.z; moved = true; place(ox, oz); }
          }
        }
        if (!moved) break;
      }
    }
    const so = this.camSpring.p;
    cam.position.x += so.x; cam.position.y += so.y; cam.position.z += so.z;
    cam.rotateZ(this.camSpring.r);
  }

  // Floor-plane point under a normalized-device screen position (through the real camera); null if the ray misses the floor.
  floorAtNdc(nx, ny, out) {
    const cam = this.camera, o = cam.position, d = _v4.set(nx, ny, 0.5).unproject(cam).sub(o);
    if (d.y > -1e-6) return null;
    const t = -o.y / d.y; return out.set(o.x + d.x * t, 0, o.z + d.z * t);
  }

  // Mirror the camera about the floor plane and render only layer-2 objects into the half-res target.
  renderReflection() {
    const R = this.refl, cam = this.camera, rc = R.cam;
    cam.updateMatrixWorld();
    const p = cam.position, look = _v.set(0, 0, -1).applyQuaternion(cam.quaternion).add(p);
    rc.position.set(p.x, -p.y, p.z);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion); up.y = -up.y; rc.up.copy(up);
    rc.lookAt(look.x, -look.y, look.z);
    rc.fov = cam.fov; rc.aspect = cam.aspect; rc.near = cam.near; rc.far = cam.far; rc.updateProjectionMatrix(); rc.updateMatrixWorld();
    R.matrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(rc.projectionMatrix).multiply(rc.matrixWorldInverse);
    const gl = this.gl, bg = this.scene.background, auto = gl.shadowMap.autoUpdate;
    this.scene.background = null; gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(R.rt); gl.setClearColor(0x000000, 1); gl.clear();
    gl.render(this.scene, rc);
    gl.setRenderTarget(null); this.scene.background = bg; gl.shadowMap.autoUpdate = auto;
  }

  // Distinct 3D icons for the power-ups of kinds 8..14.
  powerIcon(kind) {
    const G = new THREE.Group(), col = POWER_COL[kind] ?? 0xffffff;
    const m = (c = col, k = 3) => new THREE.MeshBasicMaterial({ color: hdr(c, k), toneMapped: false });
    const add = (geo, mat, x = 0, y = 0, z = 0) => { const q = new THREE.Mesh(geo, mat); q.position.set(x, y, z); G.add(q); return q; };
    const shape = (pts, depth) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2); return g; };
    switch (kind) {
      case 8: { // slowdown: hourglass
        add(new THREE.ConeGeometry(0.95, 1.3, 6), m(), 0, 0.68).rotation.x = Math.PI; add(new THREE.ConeGeometry(0.95, 1.3, 6), m(), 0, -0.68);
        for (const y of [-1.4, 1.4]) add(new THREE.CylinderGeometry(1.15, 1.15, 0.14, 6), m(0xffffff, 2.2), 0, y);
        add(new THREE.SphereGeometry(0.16, 8, 6), m(0xffffff, 3), 0, -0.1); break;
      }
      case 9: // pause: twin bars in a ring
        add(new THREE.BoxGeometry(0.5, 2.0, 0.5), m(), -0.55); add(new THREE.BoxGeometry(0.5, 2.0, 0.5), m(), 0.55); add(new THREE.TorusGeometry(1.7, 0.08, 8, 32), m(0xffffff, 2.2)); break;
      case 10: // divide: two blades splitting apart
        for (const sg of [-1, 1]) { const b = add(new THREE.BoxGeometry(0.42, 2.5, 0.3), m(), sg * 0.7, 0); b.rotation.z = -sg * 0.35; } add(new THREE.BoxGeometry(0.1, 2.8, 0.1), m(0xffffff, 3)); break;
      case 11: // stun: lightning bolt
        add(shape([[0.35, 1.5], [-0.8, -0.1], [-0.05, -0.1], [-0.4, -1.5], [0.85, 0.3], [0.1, 0.3]], 0.45), m()); break;
      case 12: { // lockdown: padlock
        add(new THREE.BoxGeometry(1.7, 1.25, 0.8), m(), 0, -0.4); add(new THREE.TorusGeometry(0.55, 0.15, 8, 18, Math.PI), m(), 0, 0.22);
        add(new THREE.CylinderGeometry(0.16, 0.16, 0.2, 10), new THREE.MeshBasicMaterial({ color: 0x1a0505 }), 0, -0.4, 0.42).rotation.x = Math.PI / 2; break;
      }
      case 13: // reset: two circular arrows
        for (const r0 of [0, Math.PI]) { const a = add(new THREE.TorusGeometry(1.15, 0.17, 8, 20, Math.PI * 1.25), m()); a.rotation.z = r0; const ang = r0 + Math.PI * 1.25; const h = add(new THREE.ConeGeometry(0.42, 0.8, 8), m(0xffffff, 3), Math.cos(ang) * 1.15, Math.sin(ang) * 1.15); h.rotation.z = ang - Math.PI / 2 + Math.PI; }
        break;
      case 14: // grace: team shield with an aura
        add(shape([[0, 1.5], [1.2, 0.9], [1.1, -0.3], [0, -1.5], [-1.1, -0.3], [-1.2, 0.9]], 0.4), m()); add(new THREE.IcosahedronGeometry(1.9, 1), new THREE.MeshBasicMaterial({ color: hdr(col, 1.4), wireframe: true, transparent: true, opacity: 0.35, toneMapped: false })); break;
      default: add(new THREE.OctahedronGeometry(1.2, 0), m());
    }
    G.scale.setScalar(0.9);
    return G;
  }

  // Wall-wrap portals: glowing chevron sheets on all four arena edges while FX.WRAP; red hazard on a locked team's side.
  buildPortals() {
    this.portalOn = 0; this.portals = [];
    const mat = (len) => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uLen: { value: len }, uOn: { value: 0 }, uA: { value: new THREE.Color(CA) }, uB: { value: new THREE.Color(CB) }, uLock: { value: new THREE.Vector2() } },
      vertexShader: 'varying vec2 vUv; varying float vX; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.0); vX=w.x; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `uniform float uTime,uLen,uOn; uniform vec3 uA,uB; uniform vec2 uLock; varying vec2 vUv; varying float vX;
        void main(){ float y=vUv.y; float fade=pow(max(1.0-y,0.0),1.5);
          float c=fract(vUv.x*uLen/6.0-uTime*0.7+y*0.9); float chev=smoothstep(0.42,0.5,c)*smoothstep(0.64,0.55,c);
          float left=step(vX,0.0); float lock=mix(uLock.y,uLock.x,left);
          vec3 col=mix(mix(uB,uA,left),vec3(1.0,0.18,0.08),lock);
          float hz=lock>0.5?step(0.5,fract((vUv.x*uLen+y*8.0)/3.0-uTime*0.5)):1.0;
          float a=(fade*0.5+chev*fade*1.1)*(0.75+0.25*sin(uTime*4.0+vUv.x*20.0))*hz*uOn; gl_FragColor=vec4(col*a*1.6,a); }`,
    });
    for (const [len, x, z, ry] of [[2 * HX, 0, -HZ + 0.3, 0], [2 * HX, 0, HZ - 0.3, 0], [2 * HZ, -HX + 0.3, 0, Math.PI / 2], [2 * HZ, HX - 0.3, 0, Math.PI / 2]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 6), mat(len)); m.position.set(x, 3, z); m.rotation.y = ry; m.renderOrder = 8; m.visible = false; this.scene.add(m); this.portals.push(m);
    }
  }

  updatePortals(on, lock0, lock1, t, dt) {
    this.portalOn += ((on ? 1 : 0) - this.portalOn) * Math.min(1, dt * 4);
    for (const p of this.portals) {
      p.visible = this.portalOn > 0.01; if (!p.visible) continue;
      const u = p.material.uniforms; u.uTime.value = t; u.uOn.value = this.portalOn; u.uLock.value.set(lock0 ? 1 : 0, lock1 ? 1 : 0);
      u.uA.value.set(this.map.theme.accent); u.uB.value.set(this.map.theme.accent2);
    }
  }

  // A second copy of a wrapping robot on the opposite edge so it looks continuous while crossing.
  ghostCopy(v) {
    if (v.gc) return v.gc;
    const root = new THREE.Group(); this.scene.add(root);
    if (v.R) {
      const R = this.kk ? createHero({ hero: heroAt(v.m.skin | 0), team: v.m.team }) : createRobot({ cls: v.m.cls | 0, skin: v.m.skin | 0, face: v.m.fid, fc: v.m.fc, fs: v.m.fs, team: teamHex(v.m.team), quality: 0, height: 8.6 });
      R.root.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } });
      R.whenReady?.(() => R.root.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } }));
      const pivot = new THREE.Group(); pivot.add(R.root); root.add(pivot); root.scale.setScalar(this.vis || 1);
      v.gc = { root, pivot, obj: R.root, R }; return v.gc;
    }
    const obj = skClone(this.robot.scene); obj.scale.setScalar(this.robotScale); obj.position.y = this.robotFloor;
    obj.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; o.material = o.material.clone(); } });
    applySkin(obj, v.m.skin | 0, teamHex(v.m.team));
    const pivot = new THREE.Group(); pivot.add(obj); root.add(pivot);
    const mixer = new THREE.AnimationMixer(obj), actions = {};
    for (const c of this.robot.animations) actions[c.name] = mixer.clipAction(c);
    v.gc = { root, pivot, obj, mixer, actions, cur: null, curName: '' };
    return v.gc;
  }

  updatePickups(snap, t) {
    const seen = new Set();
    if (snap) for (const k of snap.pickups || []) {
      seen.add(k.id);
      let o = this.pickups.get(k.id);
      if (k.kind === 7) { // Meteor Shower telegraph: hazard disc, converging ring, rising warning light (1.3 s)
        if (!o) {
          const R = 8.5, g = new THREE.Group(); g.position.set(wx(k.x), 0, wz(k.y));
          const mat = (c, a) => new THREE.MeshBasicMaterial({ color: hdr(c, 1.7), transparent: true, opacity: a, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
          const mk = (geo, m, y) => { const q = new THREE.Mesh(geo, m); q.rotation.x = -Math.PI / 2; q.position.y = y; q.renderOrder = 4; g.add(q); return q; };
          const disc = mk(new THREE.CircleGeometry(R, 40), mat(0xff2a10, 0.2), 0.1), edge = mk(new THREE.RingGeometry(R - 0.35, R, 56), mat(0xff5a2a, 1), 0.11), conv = mk(new THREE.RingGeometry(R - 0.25, R, 56), mat(0xffd080, 1), 0.12);
          const hatch = mk(new THREE.RingGeometry(R * 0.55, R * 0.6, 40, 1), mat(0xff4a1a, 0.5), 0.1);
          const col = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.5, R * 0.5, 1, 20, 1, true), new THREE.MeshBasicMaterial({ color: hdr(0xff4a1a, 1.6), transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
          const lamp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: hdr(0xff3a10, 3), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); lamp.scale.setScalar(6);
          g.add(col, lamp); tagRefl(g); this.scene.add(g); o = { g, strike: true, born: t, disc, edge, conv, hatch, col, lamp, gem: lamp, halo: lamp, r: edge }; this.pickups.set(k.id, o);
        }
        const kk = Math.min(1, (t - o.born) / 1.3), pulse = 0.5 + 0.5 * Math.sin(t * (8 + kk * 34));
        o.conv.scale.setScalar(2.0 - 1.0 * kk); o.conv.material.opacity = 0.3 + 0.7 * kk; o.hatch.rotation.z = t * 2; o.hatch.scale.setScalar(0.7 + 0.5 * kk); o.disc.material.opacity = 0.1 + 0.2 * pulse * (0.4 + kk); o.edge.material.opacity = 0.6 + 0.4 * pulse;
        const h = 2 + 22 * kk * kk; o.col.scale.set(1, h, 1); o.col.position.y = h / 2; o.lamp.position.y = h; o.lamp.scale.setScalar(5 + 6 * pulse);
        continue;
      }
      if (!o) {
        const revive = k.kind === 3 || k.kind === 4, beacon = k.kind === 5 || k.kind === 6;
        const col = revive ? teamHex(k.kind - 3) : beacon ? teamHex(k.kind - 5) : k.kind >= 8 ? (POWER_COL[k.kind] ?? 0xffffff) : k.kind === PICKUP.SHIELD ? 0x8ff0ff : k.kind === PICKUP.HASTE ? 0xffe14a : 0xff8cf0;
        const g = new THREE.Group(); g.position.set(wx(k.x), 0, wz(k.y));
        let gem;
        const glowMat = new THREE.MeshBasicMaterial({ color: hdr(col, 3), toneMapped: false });
        if (revive) {
          gem = new THREE.Group();
          gem.add(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.7, 0.7), glowMat), new THREE.Mesh(new THREE.BoxGeometry(0.7, 2.6, 0.7), glowMat));
          const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 9, 16, 1, true), new THREE.MeshBasicMaterial({ color: hdr(col, 1.4), transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
          pillar.position.y = 4.5; g.add(pillar);
        } else if (beacon) {
          gem = new THREE.Group();
          const dia = new THREE.Mesh(new THREE.OctahedronGeometry(1.0, 0), glowMat); dia.scale.y = 1.5; gem.add(dia);
          for (const [y, r] of [[-0.9, 1.1], [0, 1.5], [0.9, 1.1]]) { const tr = new THREE.Mesh(new THREE.TorusGeometry(r, 0.07, 6, 24), glowMat); tr.rotation.x = Math.PI / 2; tr.position.y = y; gem.add(tr); }
          const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 12, 8, 1, true), new THREE.MeshBasicMaterial({ color: hdr(col, 1.6), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); beam.position.y = 6; g.add(beam);
        } else if (k.kind >= 8) {
          gem = this.powerIcon(k.kind);
        } else {
          const geo = k.kind === PICKUP.SHIELD ? new THREE.IcosahedronGeometry(1.1, 0) : k.kind === PICKUP.HASTE ? new THREE.OctahedronGeometry(1.2, 0).scale(0.7, 1.4, 0.7) : new THREE.OctahedronGeometry(1.3, 0);
          gem = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: hdr(col, 3.5), toneMapped: false }));
        }
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.7, 0.45, 20), new THREE.MeshStandardMaterial({ color: 0x1b2238, roughness: 0.35, metalness: 0.85 })); ped.position.y = 0.22;
        const pr = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.06, 6, 28), glowMat); pr.rotation.x = Math.PI / 2; pr.position.y = 0.46;
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: hdr(col, 2.0), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); halo.scale.setScalar(7);
        const r = new THREE.Mesh(new THREE.PlaneGeometry(revive ? 8 : 5, revive ? 8 : 5), new THREE.MeshBasicMaterial({ map: this.ringTex, color: hdr(col, 3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); r.rotation.x = -Math.PI / 2; r.position.y = 0.1;
        if (!revive) g.add(ped, pr);
        g.add(gem, halo, r); tagRefl(g); this.scene.add(g); o = { g, gem, halo, r, revive, beacon }; this.pickups.set(k.id, o);
      }
      o.gem.position.y = 2.4 + Math.sin(t * 3 + k.id) * 0.3; o.gem.rotation.y = t * 1.8; o.halo.position.y = o.gem.position.y;
      if (o.revive || o.beacon) o.r.scale.setScalar(1 + 0.15 * Math.sin(t * 6));
    }
    for (const [id, o] of this.pickups) if (!seen.has(id)) { this.scene.remove(o.g); this.pickups.delete(id); }
  }

  updatePlayers(cl, snap, now, dt, vdt, t, phase) {
    for (const m of cl.meta) {
      const v = this.pv[m.id]; if (!v) continue;
      const st = m.id === cl.you ? { ...snap?.players[m.id], ...cl.me, ...cl.selfPos(), dashing: cl.me.dashT > 0, stunned: snap?.players[m.id]?.stunned, ghost: snap?.players[m.id]?.ghost } : cl.remote(m.id, now);
      if (!st) { v.root.visible = false; continue; }
      const X = wx(st.x), Z = wz(st.y);
      if (!v.init) { v.px = X; v.pz = Z; v.init = true; v.face = st.face; }
      const spd = Math.hypot(X - v.px, Z - v.pz) / Math.max(dt, 0.001) / K;
      if (st.alive) { const kk = Math.min(1, dt * 12); v.vxw += ((X - v.px) / Math.max(dt, 0.001) - v.vxw) * kk; v.vzw += ((Z - v.pz) / Math.max(dt, 0.001) - v.vzw) * kk; }
      const moving = spd > 30;
      const jumped = Math.hypot(X - v.px, Z - v.pz) / K > 150; // respawn / teleport: not a movement
      if (phase === PHASE.COUNT || jumped || !st.alive || !v.alive) { if (st.face != null) v.face = st.face; } // round start, respawn, dead: take the sim facing (toward the enemy side) with no easing
      else if (v.R && this.isDisc) v.face = lerpAngle(v.face, st.face ?? v.face, Math.min(1, dt * 14)); // sport: body faces the aim, so the 8-direction strafe set shows
      else if (moving) v.face = lerpAngle(v.face, Math.atan2(Z - v.pz, X - v.px), Math.min(1, dt * 16));
      else if (st.face != null) v.face = lerpAngle(v.face, st.face, Math.min(1, dt * 6)); // standing still: settle onto the sim facing instead of keeping a stale heading
      const tcol = teamHex(m.team); v.jetting = !!st.jetting; const hold = snap?.disc?.owner === m.id;
      if (st.dashing && !st.jetting && st.alive && this.frameNo % 2 === 0) this.sparks.spawn(X, 1.2, Z, rnd(-3, 3), rnd(1, 5), rnd(-3, 3), 0.5, 0.6, hdr(tcol, 4));
      if (st.haste > 0 && st.alive && this.frameNo % 3 === 0) this.sparks.spawn(X + rnd(-1, 1), rnd(0.3, 2.5), Z + rnd(-1, 1), rnd(-2, 2), rnd(2, 6), rnd(-2, 2), 0.5, 0.5, hdr(CN, 4));
      // ice: a fan of frost kicked up behind a skater (the faster you slide, the more spray)
      if (this.map.slip && st.alive && spd > 170 && this.frameNo % 2 === 0 && this.quality > 0) {
        const bx = (v.px - X) / Math.max(1e-3, Math.hypot(X - v.px, Z - v.pz)), bz = (v.pz - Z) / Math.max(1e-3, Math.hypot(X - v.px, Z - v.pz)), f = Math.min(1, spd / 420);
        this.sparks.spawn(X + bx * 2, 0.5, Z + bz * 2, bx * rnd(4, 12) * f + rnd(-3, 3), rnd(2, 6) * f, bz * rnd(4, 12) * f + rnd(-3, 3), 0.45, 0.4, hdr(0xbfe8ff, 3), 0.3, 18);
      }
      v.px = X; v.pz = Z;
      v.root.visible = true; v.root.position.set(X, 0, Z);
      v.pivot.rotation.y = Math.PI / 2 - v.face;
      v.lean += ((moving ? Math.min(0.28, spd / 1500) : 0) - v.lean) * Math.min(1, dt * 10); v.pivot.rotation.x = v.R ? 0 : v.lean;
      v.ring.rotation.z = t * 1.2;
      const stunned = !!st.stunned && st.alive, ghost = !!st.ghost && st.alive;
      if (!st.alive) {
        if (v.alive) { v.alive = false; v.deadT = 0; if (v.ghost) this.setGhost(v, false); this.beginDeath(v, X, Z); }
        v.deadT += dt; this.updateDeath(v, dt, vdt, X, Z); v.ring.visible = false; v.arrow.visible = false; v.shield.visible = false; v.stars.visible = false; v.after.forEach((s) => { s.visible = false; });
        if (v.deadT > (v.death?.hide ?? 2.4)) v.root.visible = false;
        if (v.deadT < 1.4 && this.frameNo % 4 === 0) this.sparks.spawn(X, 1.5, Z, rnd(-3, 3), rnd(3, 8), rnd(-3, 3), 0.9, 0.5, hdr(0x667799, 1.5), 0.2);
        v.label.style.display = 'none';
        if (v.marker) v.marker.visible = false;
      } else {
        if (!v.alive) { v.alive = true; v.curName = ''; v.obj.visible = true; this.resetDeath(v); }
        v.ring.visible = true; v.label.style.display = '';
        const win = this.celebrate === v.m.team, round = phase === PHASE.ROUND_END || phase === PHASE.MATCH_END;
        if (v.R) {
          const I = v.inp, sp = spd / 340 * 0.74; // normal run = 0.74, haste ~0.96, jets above 1
          I.vx = v.vxw; I.vy = v.vzw; I.face = Math.PI / 2 - v.face; I.aim = Math.PI / 2 - (st.face ?? v.face); I.speed01 = moving ? sp : 0; I.alive = true;
          v.knockT = Math.max(0, v.knockT - dt); v.hackT = Math.max(0, v.hackT - dt);
          I.stance = st.crease ? 'gk' : 'ready'; I.dashing = !!st.dashing && !st.jetting; I.jetting = !!st.jetting; I.knocked = v.knockT > 0 && !round; I.stunned = stunned && !I.knocked && !round;
          I.winding = !!st.winding; I.charge = hold ? (st.charge || 0) : 0; I.holding = hold; I.ability = v.hackT > 0 ? 'thief' : null; I.celebrate = round && win; I.lose = round && !win && this.celebrate >= 0;
          if (round) { I.vx = I.vy = 0; I.speed01 = 0; I.dashing = I.jetting = I.winding = false; I.holding = false; I.charge = 0; }
          // class FX inputs: ability readiness (local player: real cooldown, others: time since their last cast), phasing, short "casting" window for the blade / scope
          { const cd = classById(v.m.cls)?.cd || 6; I.ready = v.m.id === this.you && st.abCd !== undefined ? Math.max(0, Math.min(1, 1 - st.abCd / cd)) : Math.max(0, Math.min(1, (t - (v.abAt ?? -99)) / cd)); I.phasing = ghost; v.fxT = Math.max(0, (v.fxT || 0) - dt); I.fx = v.fxT > 0 ? v.fxName : null;
            // telegraph: when the ability comes off cooldown the robot pulses a ring + sparkle in its class colour (readable for opponents too)
            if (v.rdPrev === undefined) v.rdPrev = I.ready; if (v.rdPrev < 1 && I.ready >= 1 && v.m.cls > 0 && this.quality > 0 && !round) { const cc = new THREE.Color(classById(v.m.cls).color).getHex(); this.ring(X, Z, cc, 12, 0.45); this.burst(X, Z, cc, 12, 10, 1); } v.rdPrev = I.ready; }
        } else if (phase === PHASE.ROUND_END || phase === PHASE.MATCH_END) { if (win) this.play(v, 'Dance', { ts: 1.3 }); else this.play(v, 'Idle'); }
        else if (stunned) this.play(v, 'No', { ts: 1.6, fade: 0.1 });
        else if (st.dashing && !st.jetting) this.play(v, 'Jump', { fade: 0.06, ts: 2.4 });
        else if (moving) this.play(v, 'Running', { ts: Math.max(0.7, Math.min(1.7, spd / 230)) });
        else this.play(v, 'Idle');
        v.shield.visible = !!st.shield || !!st.grace; v.shield.rotation.y = t * 2; v.shield.material.opacity = 0.18 + 0.1 * Math.sin(t * 10);
        v.ring.material.color.copy(hdr(tcol, this.wspec ? 1 : 1.8 + (st.haste > 0 ? 1.2 : 0) + (st.dashing ? 1.8 : 0)));
        v.arrow.visible = true; v.arrow.rotation.y = Math.PI / 2 - v.face; v.arrow.children[0].material.color.copy(hdr(tcol, this.wspec ? 1 : hold ? 3.6 : 2.0));
        if (st.dashing && !v.wasDash) v.sq = 1; v.wasDash = !!st.dashing; v.sq = Math.max(0, (v.sq || 0) - dt * 4.5);
        const sqk = v.sq * v.sq; if (v.R) v.pivot.scale.set(1, 1, 1); else v.pivot.scale.set(1 + 0.12 * sqk, 1 - 0.2 * sqk, 1 + 0.12 * sqk);
        v.holdK += ((hold ? 1 : 0) - v.holdK) * Math.min(1, dt * 14);
        v.gear?.update(t, { jet: v.jetting });
        if (v.R && v.m.cls === 3 && this.quality > 0 && this.frameNo % 7 === v.m.id % 7 && v.R.hands.l && (v.inp.ready ?? 1) > 0.9) { v.R.hands.l.getWorldPosition(_v2); this.sparks.spawn(_v2.x, _v2.y, _v2.z, rnd(-6, 6), rnd(2, 9), rnd(-6, 6), 0.25, 0.3, hdr(0xffe14a, 4), 0.1); }
        if (v.gear?.hands.length && this.quality > 0 && this.frameNo % 5 === v.m.id % 5) { const hp = gearHandPos(v.gear, Math.random() < 0.5 ? 0 : 1, _v2); if (hp) this.sparks.spawn(hp.x, hp.y, hp.z, rnd(-6, 6), rnd(2, 9), rnd(-6, 6), 0.25, 0.3, hdr(0xffe14a, 4), 0.1); }
        if (v.m.cls === 2 && moving && this.frameNo % 3 === 0) { this.sparks.spawn(X - Math.cos(v.face) * 2 + rnd(-0.8, 0.8), rnd(1, 7), Z - Math.sin(v.face) * 2 + rnd(-0.8, 0.8), rnd(-1, 1), rnd(1, 3), rnd(-1, 1), 0.7, 0.4, hdr(0xb9a8ff, 2.4), 0.1); if (this.quality > 0) this.smoke.puff(X - Math.cos(v.face) * 2.2 + rnd(-0.8, 0.8), rnd(1, 6), Z - Math.sin(v.face) * 2.2 + rnd(-0.8, 0.8), 0xa898ff, rnd(2, 3.4), rnd(0.7, 1.2), rnd(0.6, 1.6), 1.5, 0.45); }
        if (v.marker) { v.marker.visible = true; v.marker.position.y = 10.8 + Math.sin(t * 5) * 0.35; v.marker.rotation.y = t * 2.5; }
        // stun: orbiting stars + dizzy sway
        v.stars.visible = stunned;
        if (stunned) {
          v.stars.children.forEach((s, i) => { const a = t * 5 + (i / 3) * TAU; s.position.set(Math.cos(a) * 1.7, Math.sin(t * 7 + i) * 0.25, Math.sin(a) * 1.7); s.rotation.y = t * 6; });
          v.pivot.rotation.z = v.R ? 0 : Math.sin(t * 6) * 0.14;
          if (this.frameNo % 4 === 0) this.sparks.spawn(X + rnd(-1.5, 1.5), 9.5, Z + rnd(-1.5, 1.5), rnd(-4, 4), rnd(3, 8), rnd(-4, 4), 0.5, 0.45, hdr(0xffe14a, 4));
        } else v.pivot.rotation.z = 0;
        // phase: translucent robot with afterimage trail
        if (ghost !== v.ghost) { this.setGhost(v, ghost); if (this.quality > 0) for (let i = 0; i < 12; i++) this.smoke.puff(X + rnd(-1.6, 1.6), rnd(0.8, 7.5), Z + rnd(-1.6, 1.6), 0xa898ff, rnd(2.6, 4.6), rnd(0.8, 1.5), rnd(1, 3), 3); } // entry / exit puffs
        if (ghost) {
          v.trailT -= dt; if (v.trailT <= 0) { v.trailT = 0.055; v.trail.unshift({ x: X, z: Z, a: 1 }); if (v.trail.length > 5) v.trail.pop(); }
          if (this.frameNo % 2 === 0 && this.quality > 0) this.smoke.puff(X + rnd(-1.5, 1.5), rnd(0.8, 7.5), Z + rnd(-1.5, 1.5), 0x9b8cff, rnd(2.4, 4.2), rnd(0.9, 1.6), rnd(0.8, 2.2), 1.2, 0.5);
          if (this.frameNo % 4 === 0) this.sparks.spawn(X + rnd(-1.2, 1.2), rnd(1, 8), Z + rnd(-1.2, 1.2), rnd(-2, 2), rnd(1, 5), rnd(-2, 2), 0.6, 0.35, hdr(0xb9a8ff, 3), 0.2, 4);
        } else v.trail.length = 0;
        v.after.forEach((s, i) => {
          const q = ghost ? v.trail[i] : null; s.visible = !!q;
          if (q) { s.position.set(q.x, 4.3, q.z); s.material.opacity = 0.75 * (1 - (i + 1) / 6); s.material.color.copy(hdr(0xb9a8ff, 1.3 * (1 - i / 6))); }
        });
        // bash: shield-charge streak
        if (v.bashT > 0) {
          v.bashT -= dt;
          const fx = Math.cos(v.face), fz = Math.sin(v.face);
          for (let k = 0; k < 2; k++) this.sparks.spawn(X - fx * rnd(0.5, 3), rnd(0.6, 5), Z - fz * rnd(0.5, 3), -fx * rnd(6, 16), rnd(0, 3), -fz * rnd(6, 16), rnd(0.2, 0.45), 0.55, hdr(0xff7a3d, 4), 0.2, 0);
          if (this.frameNo % 2 === 0 && this.quality > 0) this.smoke.puff(X - fx * rnd(0.5, 3), rnd(0.3, 1.2), Z - fz * rnd(0.5, 3), 0xb4a392, rnd(2.2, 3.6), rnd(0.5, 0.9), rnd(0.6, 1.6), 3, 0.5);
          if (v.bashT > 0.1) this.ring(X + fx * 3, Z + fz * 3, 0xff9a5a, 10, 0.25);
        }
      }
      if (v.R) { if (!st.alive) { v.inp.alive = false; v.inp.vx = v.inp.vy = 0; v.inp.speed01 = 0; } v.R.update(vdt, t, v.inp);
        if ((this.frameNo + v.m.id) % 8 === 0) { // distance LOD: small on screen -> 4k-triangle mesh (a full 19k mesh is wasted below ~110 px)
          const d = this.camera.position.distanceTo(v.root.position), px = (8.6 * v.root.scale.y) / (2 * Math.max(1, d) * Math.tan(this.camera.fov * Math.PI / 360)) * (this.host.clientHeight || 800), low = px < (v.lodLow ? 125 : 105);
          if (low !== !!v.lodLow) { v.lodLow = low; v.R.setLod(low); this.patchDissolve(v.obj, teamHex(v.m.team), v.dis); v.R.setGhost(v.ghost); }
        } } else if (!v.freezeAnim) v.mixer.update(vdt);
      if (v.holdK > 0.01 && st.alive) v.gear?.pose(v.holdK);
      // wall wrap: while crossing an edge, a second copy of the robot stands on the opposite side
      const nearX = st.x < 40 ? 1 : st.x > DIM.w - 40 ? -1 : 0, nearY = st.y < 40 ? 1 : st.y > DIM.h - 40 ? -1 : 0;
      if (st.wrapping && st.alive && (nearX || nearY)) {
        const gc = this.ghostCopy(v); gc.root.visible = true;
        gc.root.position.set(X + nearX * 2 * HX, 0, Z + nearY * 2 * HZ); gc.pivot.rotation.copy(v.pivot.rotation);
        if (v.gc.R) v.gc.R.update(vdt, t, v.inp); else { if (gc.curName !== v.curName) this.play(gc, v.curName, { fade: 0.1 }); gc.mixer.update(vdt); }
      } else if (v.gc) v.gc.root.visible = false;
      this.project(v, X, Z);
    }
    this.layoutLabels();
    this.celebrate = (phase === PHASE.ROUND_END || phase === PHASE.MATCH_END) ? this.celebrate : -1;
  }

  project(v, X, Z) {
    const p = _v.set(X, 9.4 * (this.vis || 1) + 0.6, Z).project(this.camera);
    const w = window.innerWidth, h = window.innerHeight;
    v._sx = ((p.x + 1) / 2) * w; v._sy = ((1 - p.y) / 2) * h;
  }

  // Name tags that would overlap are nudged apart (yours stays put, others lift just enough), so every name stays readable in a scrum.
  layoutLabels() {
    const L = [];
    for (const v of this.pv || []) { if (v.label.style.display === 'none' || v._sx === undefined) continue; v._ly = v._sy; v._lw = (v.m.name || '').length * 8 + 16; L.push(v); }
    L.sort((a, b) => b._sy - a._sy);
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
        const a = L[i], b = L[j];
        if (Math.abs(a._sx - b._sx) >= (a._lw + b._lw) / 2 || Math.abs(a._ly - b._ly) >= 19) continue;
        const mover = a.m.id === this.you ? b : b.m.id === this.you ? a : a._ly < b._ly ? a : b, other = mover === a ? b : a;
        mover._ly = other._ly - 20;
      }
    }
    for (const v of L) v.label.style.transform = `translate(${v._sx}px,${v._ly}px) translate(-50%,-100%)`;
  }

  createPreview(canvas) { return createPreview(this, canvas); }

  // ---- map thumbnails: a real offscreen render of the arena in its own scene/context; cached per map ----
  thumbnail(mapId, w = 320, h = 180) {
    const key = `${mapId}|${w}x${h}`;
    if (this.thumbs.has(key)) return this.thumbs.get(key);
    const p = new Promise((resolve) => requestAnimationFrame(() => resolve(this.renderThumb(mapById(mapId), w, h))));
    this.thumbs.set(key, p);
    return p;
  }

  thumbContext() {
    if (this._tc) return this._tc;
    const canvas = document.createElement('canvas');
    const gl = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15;
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x03040a); scene.fog = new THREE.FogExp2(0x03040a, 0.003);
    const pm = new THREE.PMREMGenerator(gl); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.5;
    scene.add(new THREE.HemisphereLight(0x7a98e8, 0x161a2a, 0.9));
    const key = new THREE.DirectionalLight(0xdfe9ff, 1.5); key.position.set(-30, 90, 40); scene.add(key);
    const venue = buildVenue(scene, this);
    const spots = [[-1, -1, CA], [1, -1, CB], [-1, 1, CA], [1, 1, CB]].map(([sx, sz, c]) => { const l = new THREE.SpotLight(c, 9000, 260, 0.4, 0.7, 1.6); l.position.set(sx * venue.IRX, venue.TY - 3, sz * venue.IRZ); l.target.position.set(sx * 20, 0, sz * 10); scene.add(l, l.target); return l; });
    const composer = new EffectComposer(gl, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    const cam = new THREE.PerspectiveCamera(38, 1, 1, 900);
    composer.addPass(new RenderPass(scene, cam)); const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.4, 1.25); composer.addPass(bloom); composer.addPass(new OutputPass());
    this._tc = { canvas, gl, scene, venue, composer, bloom, cam, group: null, beamFx: null, spots, hx: HX, hz: HZ };
    return this._tc;
  }

  renderThumb(map, w, h) {
    const T = this.thumbContext();
    const prev = { w: DIM.w, h: DIM.h, hx: HX, hz: HZ }, mw = map.w || 1600, mh = map.h || 900, hx = (mw * K) / 2, hz = (mh * K) / 2;
    setDims(mw, mh); setArenaDims(hx, hz);
    try {
      if (T.hx !== hx || T.hz !== hz) { // the arena size changed: rebuild the thumbnail stands for it
        T.scene.remove(T.venue.group); T.venue.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
        T.venue = buildVenue(T.scene, this); T.hx = hx; T.hz = hz;
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz], i) => { T.spots[i].position.set(sx * T.venue.IRX, T.venue.TY - 3, sz * T.venue.IRZ); T.spots[i].target.position.set(sx * 20, 0, sz * 10); });
      }
      if (T.group) { T.scene.remove(T.group); T.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
      const G = T.group = new THREE.Group(); T.scene.add(G);
      const refl = { tex: { value: null }, matrix: { value: new THREE.Matrix4() }, k: { value: 0 } };
      buildArena(map, G, this, refl, { lights: false });
      T.venue.setTheme(map); T.venue.setScore([0, 0], 1, '');
      // dummy sparks/arcs sinks: thumbnails are static
      const sink = { spawn() {} };
      T.beamFx?.group.parent?.remove(T.beamFx.group);
      T.beamFx = new BeamFx(G, this.glowTex, sink, sink, this);
      const beams = [], em = (map.emitters || []).map((e) => e.color);
      const nb = map.emitters?.length ? computeBeams(map, 3.6, em, beams) : 0;
      T.beamFx.update(beams, nb, { t: 3.6, armed: true, myTeam: -1, blackout: 0, surgeWarn: false, me: null, closest: { d: 999 }, onSfx: null }, 0.016);
      T.beamFx.heat.visible = false;
      for (const s of T.spots) s.color.set(map.theme.accent);
      T.spots[1].color.set(map.theme.accent2); T.spots[3].color.set(map.theme.accent2);
      const dpr = 1; T.gl.setPixelRatio(dpr); T.gl.setSize(w, h, false); T.composer.setSize(w, h); T.bloom.setSize(w, h);
      T.cam.aspect = w / h; T.cam.updateProjectionMatrix();
      const tilt = hz > hx * 1.4 ? 1.3 : 1.0, fit = this.fitDist(w / h, tilt, { mx: 0.03, mb: 0.04, mt: 0.03, pad: 1.5 }), d = fit.d;
      T.cam.position.set(0, d * Math.sin(tilt), fit.fz + d * Math.cos(tilt)); T.cam.lookAt(0, 0, fit.fz);
      T.venue.update(1, 0.016, { siren: 0, camY: 999, showNear: false });
      T.venue.near.visible = false;
      T.composer.render(0.016); T.composer.render(0.016);
      return T.canvas.toDataURL('image/jpeg', 0.9);
    } finally { setArenaDims(prev.hx, prev.hz); setDims(prev.w, prev.h); }
  }
}

