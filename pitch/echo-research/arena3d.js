// 3D view of the Echo Disc arena. The sim stays in index.html; this file only reads it (P, disc, G, blocks, walls...) and draws it.
// World mapping: three X = sim x, three Z = sim y, three Y = up. Team A (cyan) sits at +Z, nearest the camera.
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createHero, TEAM_STYLE } from '../../client/kaykit3d.js';

const CA = 0x19e3ff, CB = 0xff8a1f, VIO = 0x8f7bff;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ROSTER = { A: ['protagonist-a', 'ranger', 'rogue', 'helper-a'], B: ['protagonist-b', 'mage', 'engineer', 'helper-b'] };
const HERO_H = 2.1, WALL_H = 3.4, BLOCK_H = 1.7, ROOF_H = 3.3;

export function start(sim, host) {
  const { OUT, WALLS, GATES, BARR, TW, LANES, GY, BUBBLE, BUBBLE_Y } = sim;
  TEAM_STYLE[0].hue = 192; TEAM_STYLE[1].hue = 26;

  // ------------------------------------------------------------ renderer, scene, post
  const canvas = document.createElement('canvas'); canvas.className = 'gl3d'; host.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.info.autoReset = false;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xe6ebf7, 0.0042);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 900);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.4, 0.38, 1.0);
  composer.addPass(bloom); composer.addPass(new OutputPass());

  const basic = (c, k = 1.6, extra = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), toneMapped: false, ...extra });
  const addMat = (c, op = 0.3, k = 1.4) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), toneMapped: false, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const teamHex = (t) => (t === 'A' ? CA : CB);

  // ------------------------------------------------------------ sky and mood
  const skyU = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, hor: { value: new THREE.Color() } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying vec3 vP; uniform vec3 top, mid, hor; void main(){ float y = clamp(vP.y, -0.1, 1.0); vec3 c = mix(hor, mid, smoothstep(0.0, 0.3, y)); c = mix(c, top, smoothstep(0.2, 0.9, y)); gl_FragColor = vec4(c, 1.0); }',
  }));
  scene.add(sky);
  const MOODS = {
    // day neon: saturated cobalt sky, hot horizon, deep plaza so the neon pops
    light: { top: 0x2547c4, mid: 0x5d86e8, hor: 0xffb5dc, fog: 0x7f9fe6, fogD: 0.0042, hemi: 0.8, key: 2.3, bloom: 0.62, expo: 0.9, floor: 0xcfdcf7, ground: 0x24408f, sky: 0xbcd0ff, gnd: 0x3a4a8a, dk: 0.55, fop: 0.5 },
    // night neon: near-black blue, everything that glows glows hard
    dark: { top: 0x02040e, mid: 0x0d1840, hor: 0x2a1f6a, fog: 0x0a1230, fogD: 0.0052, hemi: 0.42, key: 0.95, bloom: 0.68, expo: 1.0, floor: 0x7d89ad, ground: 0x050a1c, sky: 0x7f9ee6, gnd: 0x1e2644, dk: 1, fop: 0.56 },
  };
      const mood = { top: new THREE.Color(), mid: new THREE.Color(), hor: new THREE.Color(), fog: new THREE.Color(), floor: new THREE.Color(), ground: new THREE.Color(), sky: new THREE.Color(), gnd: new THREE.Color(), fogD: 0, hemi: 0, key: 0, bloom: 0, expo: 0, dk: 0, fop: 0 };
  const tmpC = new THREE.Color();
  let inited = false;
  const stepMood = (dark, k) => {
    const T = dark ? MOODS.dark : MOODS.light;
    for (const n of ['top', 'mid', 'hor', 'fog', 'floor', 'ground', 'sky', 'gnd']) mood[n].lerp(tmpC.set(T[n]), k);
    for (const n of ['fogD', 'hemi', 'key', 'bloom', 'expo', 'dk', 'fop']) mood[n] = lerp(mood[n], T[n], k);
    groundU.uBase.value.copy(mood.ground); groundU.uFog.value.copy(mood.fog); groundU.uFogD.value = mood.fogD; groundU.uDk.value = mood.dk; floorMat.opacity = mood.fop;
    skyU.top.value.copy(mood.top); skyU.mid.value.copy(mood.mid); skyU.hor.value.copy(mood.hor);
    scene.fog.color.copy(mood.fog); scene.fog.density = mood.fogD;
    hemi.color.copy(mood.sky); hemi.groundColor.copy(mood.gnd); hemi.intensity = mood.hemi; key.intensity = mood.key;
    bloom.strength = mood.bloom; renderer.toneMappingExposure = mood.expo; floorMat.color.copy(mood.floor);
  };

  // ------------------------------------------------------------ lights
  const hemi = new THREE.HemisphereLight(0xeaf1ff, 0x98a3bd, 1); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff2e2, 2.6); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.04;
  Object.assign(key.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 5, far: 140 });
  scene.add(key, key.target);
  const lA = new THREE.PointLight(CA, 2, 20, 1.6); lA.position.set(0, 5, GY - 3); scene.add(lA);
  const lB = new THREE.PointLight(CB, 2, 20, 1.6); lB.position.set(0, 5, -GY + 3); scene.add(lB);

  // ------------------------------------------------------------ ground outside the arena + skyline
  // Tron light-grid plaza: grid lines plus rings that echo the arena outline, pulsing outward; a goal sends a team-coloured shockwave across it
  const groundU = { uBase: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uCA: { value: new THREE.Color(CA) }, uCB: { value: new THREE.Color(CB) }, uWaveC: { value: new THREE.Color() }, uFogD: { value: 0.004 }, uDk: { value: 0 }, uT: { value: 0 }, uWave: { value: 2 } };
  const groundMat = new THREE.ShaderMaterial({
    uniforms: groundU,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; uniform vec3 uBase, uFog, uCA, uCB, uWaveC; uniform float uFogD, uDk, uT, uWave;
      float sq(float x){ return x * x; }
      float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
      void main(){
        vec2 p = vW.xz;
        float d = sdBox(p, vec2(17.0, 44.0)) - 3.0;
        vec3 team = mix(uCB, uCA, smoothstep(-0.5, 0.5, clamp(p.y / 50.0, -1.0, 1.0)));
        vec2 gp = p / 5.0; vec2 gl = abs(fract(gp - 0.5) - 0.5) / max(fwidth(gp), vec2(1e-4));
        float grid = 1.0 - clamp(min(gl.x, gl.y) / 1.5, 0.0, 1.0);
        float rp = d / 6.0; float rl = abs(fract(rp - 0.5) - 0.5) / max(fwidth(rp), 1e-4);
        float ring = (1.0 - clamp(rl / 2.2, 0.0, 1.0)) * step(0.0, d);
        float fade = exp(-max(d, 0.0) * 0.011);
        float pulse = 0.6 + 0.4 * sin(d * 0.22 - uT * 1.8);
        vec3 col = uBase;
        col += team * exp(-max(d, 0.0) * 0.1) * (0.18 + uDk * 0.35);
        float lines = clamp(grid * 0.3 * fade + ring * pulse * fade * 1.1, 0.0, 1.0);
        col = mix(col, team * (0.85 + uDk * 1.5), lines);
        float w = exp(-sq((d - uWave * 60.0) / 3.5)) * (1.0 - clamp(uWave, 0.0, 1.0)) * step(uWave, 1.0);
        col += uWaveC * w * (1.2 + uDk);
        float dist = length(vW - cameraPosition); col = mix(col, uFog, 1.0 - exp(-uFogD * uFogD * dist * dist));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), groundMat); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.06; scene.add(ground);

  // stands: chunky tiered terraces down both long sides, packed with a cheering crowd
  const envGroup = new THREE.Group(); scene.add(envGroup); // hidden while the floor mirror renders, so the crowd isn't drawn twice
  const crowdUpdate = (() => {
    const TIERS = 5, TD = 2.2, TH = 1.0, SX0 = 19.5, SL = 64, GAP = 1.8;
    const tierMat = new THREE.MeshStandardMaterial({ color: 0xe9eef9, roughness: 0.5 });
    const strips = [], seats = [];
    for (const s of [-1, 1]) for (let i = 0; i < TIERS; i++) {
      const len = SL - i * 4, h = TH * (i + 1), x = s * (SX0 + TD * i + TD / 2);
      const m = new THREE.Mesh(new RoundedBoxGeometry(TD, h, len, 2, 0.16), tierMat); m.position.set(x, h / 2, 0); m.receiveShadow = true; envGroup.add(m);
      for (const [z0, z1, hex] of [[-len / 2, -len / 6, CB], [-len / 6, len / 6, 0xffffff], [len / 6, len / 2, CA]]) strips.push({ x: s * (SX0 + TD * i + 0.1), y: h + 0.03, z: (z0 + z1) / 2, l: (z1 - z0) - 0.2, hex });
      for (let z = -len / 2 + 1.2; z <= len / 2 - 1.2; z += GAP) seats.push({ x: s * (SX0 + TD * i + TD * 0.66), y: h, z: z + (i % 2) * GAP * 0.5, side: s });
    }
    const sm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), strips.length), dm = new THREE.Matrix4(), c = new THREE.Color();
    strips.forEach((s, i) => { dm.makeScale(0.16, 0.12, s.l).setPosition(s.x, s.y, s.z); sm.setMatrixAt(i, dm);     sm.setColorAt(i, c.setHex(s.hex).multiplyScalar(1.7)); }); envGroup.add(sm);
        const bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.34, 0.5, 2, 7), new THREE.MeshBasicMaterial(), seats.length);
        const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 8, 6), new THREE.MeshBasicMaterial(), seats.length);
    const skins = [0xf2c9a5, 0xd9a273, 0x9c6b45, 0xf7dcc2, 0x6e4a2f], mid = [0xffffff, VIO];
    let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    seats.forEach((s, i) => {
      s.ph = rnd() * 6.28; s.sp = 1.6 + rnd() * 1.6; s.team = s.z > 6 ? 0 : s.z < -6 ? 1 : -1;
      const hex = s.team === 0 ? CA : s.team === 1 ? CB : mid[i % 2];
      bodies.setColorAt(i, c.setHex(hex).multiplyScalar(0.7 + rnd() * 0.5)); heads.setColorAt(i, c.setHex(skins[(rnd() * skins.length) | 0]));
    });
    envGroup.add(bodies, heads);
    return (t, cheerSide, cheer) => {
      seats.forEach((s, i) => {
        const base = Math.max(0, Math.sin(t * s.sp + s.ph)) * 0.05, jump = cheer > 0 ? Math.abs(Math.sin(t * 8 + s.ph)) * cheer * (s.team === cheerSide ? 0.9 : 0.25) : 0, y = s.y + 0.55 + base + jump;
        dm.makeTranslation(s.x, y, s.z); bodies.setMatrixAt(i, dm);
        dm.makeTranslation(s.x, y + 0.78, s.z); heads.setMatrixAt(i, dm);
      });
      bodies.instanceMatrix.needsUpdate = true; heads.instanceMatrix.needsUpdate = true;
    };
  })();

  // light pylons and floating identity discs around the plaza
  const discs = [];
  { const pyl = new RoundedBoxGeometry(1.8, 1, 1.8, 2, 0.2), pm = new THREE.MeshStandardMaterial({ color: 0xe9eef9, roughness: 0.45 });
    const beamMat = (hex) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(1.3), toneMapped: false, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    for (const s of [-1, 1]) for (const z of [-58, -36, -12, 12, 36, 58]) {
      const hex = z < -6 ? CB : z > 6 ? CA : VIO, h = 11 + ((z * 7 + s * 3) % 5 + 5) % 5 * 1.6, x = s * 47;
      const m = new THREE.Mesh(pyl, pm); m.scale.y = h; m.position.set(x, h / 2, z);       m.castShadow = true; envGroup.add(m);
            const band = new THREE.Mesh(new RoundedBoxGeometry(1.95, 0.5, 1.95, 2, 0.12), basic(hex, 1.7)); band.position.set(x, h * 0.72, z); envGroup.add(band);
            const cap = new THREE.Mesh(new RoundedBoxGeometry(2.2, 0.6, 2.2, 2, 0.2), basic(hex, 1.5)); cap.position.set(x, h + 0.3, z); envGroup.add(cap);
            const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.4, 90, 12, 1, true), beamMat(hex)); beam.position.set(x, h + 45, z); envGroup.add(beam);
    }
    for (let i = 0; i < 6; i++) { // Tron identity discs drifting in the sky
      const hex = [CA, CB, VIO][i % 3], r = 6 + (i % 3) * 2.5, g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.7, 48), new THREE.MeshStandardMaterial({ color: 0x1b2440, roughness: 0.35, metalness: 0.4 })));
      const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.28, 8, 64), basic(hex, 1.8)); rim.rotation.x = Math.PI / 2; g.add(rim);
      const inner = new THREE.Mesh(new THREE.TorusGeometry(r * 0.55, 0.14, 8, 48), basic(hex, 1.5)); inner.rotation.x = Math.PI / 2; inner.position.y = 0.36; g.add(inner);
      g.position.set((i % 2 ? 1 : -1) * (78 + (i % 3) * 10), 22 + (i % 3) * 9, -70 + i * 28); g.userData = { ph: i * 1.3, sp: 0.25 + (i % 3) * 0.1 }; scene.add(g); discs.push(g);
    }
  }

  { // soft towers on the horizon; fog melts them into the sky
    const N = 70, box = new THREE.BoxGeometry(1, 1, 1), towers = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0xdde4f4, roughness: 0.7 }), N);
    const strips = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), N);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + rnd() * 0.05, r = 150 + rnd() * 90, h = 14 + rnd() * rnd() * 90, w = 5 + rnd() * 9;
      p.set(Math.cos(a) * r, h / 2 - 0.5, Math.sin(a) * r * 1.25); s.set(w, h, w); m.compose(p, q, s); towers.setMatrixAt(i, m);
      p.y = h * 0.55; s.set(w * 0.16, h * 0.92, w * 1.04); m.compose(p, q, s); strips.setMatrixAt(i, m);
      strips.setColorAt(i, col.setHex([CA, CB, VIO, 0xffffff][i % 4]).multiplyScalar(1.5));
    }
    scene.add(towers, strips);
  }

  // ------------------------------------------------------------ geometry helpers
  const outPts = OUT.length > 2 && OUT[0][0] === OUT[OUT.length - 1][0] && OUT[0][1] === OUT[OUT.length - 1][1] ? OUT.slice(0, -1) : OUT;
  const ribbon = (pts, y0, y1, colorAt) => {
    const pos = [], col = [], idx = [], n = pts.length;
    pts.forEach(([x, y]) => { pos.push(x, y0, y, x, y1, y); if (colorAt) { const c = colorAt(x, y); col.push(c.r, c.g, c.b, c.r, c.g, c.b); } });
    for (let i = 0; i < n; i++) { const a = i * 2, b = ((i + 1) % n) * 2; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (colorAt) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  const shapeOf = (poly, sc = 1) => {
    let cx = 0, cy = 0; for (const [x, y] of poly) { cx += x; cy += y; } cx /= poly.length; cy /= poly.length;
    return new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(cx + (x - cx) * sc, -(cy + (y - cy) * sc))));
  };
  const flat = (poly, sc = 1) => { const g = new THREE.ShapeGeometry(shapeOf(poly, sc)); g.rotateX(-Math.PI / 2); return g; };
  const slab = (poly, sc, depth, bevel = 0) => {
    const g = new THREE.ExtrudeGeometry(shapeOf(poly, sc), bevel ? { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 1 } : { depth, bevelEnabled: false, curveSegments: 1 });
    g.rotateX(-Math.PI / 2); return g;
  };
  const sideColor = (k = 1.6) => (x, y) => { const c = new THREE.Color(), t = clamp(y / 36, -1, 1); c.setHex(CB).lerp(tmpC.setHex(0xe8f0ff), clamp((t + 1) / 0.5, 0, 1)); if (t > 0) c.lerp(tmpC.setHex(CA), clamp((t - 0.35) / 0.4, 0, 1)); return c.multiplyScalar(k); };

  // ------------------------------------------------------------ floor: painted lines + a mirror under it
  const FW = 1020, FH = 2490, PPM = 30, fx = (x) => (x + 17) * PPM, fy = (y) => (y + 41.5) * PPM;
  const floorTex = (() => {
    const c = document.createElement('canvas'); c.width = FW; c.height = FH; const g = c.getContext('2d');
    g.fillStyle = '#f6f9fe'; g.fillRect(0, 0, FW, FH);
    for (const [from, to, col] of [[0, 28 * PPM, '255,138,31'], [FH, FH - 28 * PPM, '25,227,255']]) { // team colour bleeds in from each end
      const gr = g.createLinearGradient(0, from, 0, to); gr.addColorStop(0, `rgba(${col},.08)`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(0, Math.min(from, to), FW, 28 * PPM);
    }
    g.lineWidth = 1; for (let x = -16; x <= 16; x += 2) { g.strokeStyle = x % 8 ? 'rgba(120,140,190,.16)' : 'rgba(120,140,190,.32)'; g.beginPath(); g.moveTo(fx(x), 0); g.lineTo(fx(x), FH); g.stroke(); }
    for (let y = -40; y <= 40; y += 2) { g.strokeStyle = y % 8 ? 'rgba(120,140,190,.16)' : 'rgba(120,140,190,.32)'; g.beginPath(); g.moveTo(0, fy(y)); g.lineTo(FW, fy(y)); g.stroke(); }
    g.strokeStyle = 'rgba(90,120,190,.7)'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, fy(0)); g.lineTo(FW, fy(0)); g.stroke(); g.beginPath(); g.arc(fx(0), fy(0), 4.5 * PPM, 0, 7); g.stroke();
    g.fillStyle = 'rgba(90,120,190,.7)'; g.beginPath(); g.arc(fx(0), fy(0), 7, 0, 7); g.fill();
    for (const s of [-1, 1]) { // three-point bubbles
      const col = s < 0 ? '255,138,31' : '25,227,255', by = s * BUBBLE_Y;
      g.fillStyle = `rgba(${col},.05)`; g.beginPath(); g.arc(fx(0), fy(by), BUBBLE * PPM, 0, 7); g.fill();
      g.setLineDash([22, 16]); g.strokeStyle = `rgba(${col},.85)`; g.lineWidth = 5; g.beginPath(); g.arc(fx(0), fy(by), BUBBLE * PPM, 0, 7); g.stroke(); g.setLineDash([]);
      g.strokeStyle = `rgba(${col},1)`; g.lineWidth = 9; g.beginPath(); g.moveTo(fx(-sim.GW), fy(s * GY)); g.lineTo(fx(sim.GW), fy(s * GY)); g.stroke();
    }
    for (const [a, b] of LANES) { // slingshot lanes
      g.fillStyle = 'rgba(80,120,220,.10)'; g.fillRect(fx(-4), fy(a), 8 * PPM, (b - a) * PPM);
      g.strokeStyle = 'rgba(70,110,210,.75)'; g.lineWidth = 4; g.setLineDash([24, 18]); for (const x of [-4, 4]) { g.beginPath(); g.moveTo(fx(x), fy(a)); g.lineTo(fx(x), fy(b)); g.stroke(); } g.setLineDash([]);
      const dir = a < 0 ? 1 : -1; g.fillStyle = 'rgba(70,110,210,.5)'; // chevrons point toward the middle line
      for (let y = a + 2; y < b - 1; y += 2.6) for (const x of [-1.6, 0, 1.6]) { const px = fx(x), py = fy(y); g.beginPath(); g.moveTo(px - 12, py - dir * 8); g.lineTo(px, py + dir * 8); g.lineTo(px + 12, py - dir * 8); g.lineTo(px, py - dir * 2); g.closePath(); g.fill(); }
    }
    for (const s of [-1, 1]) { // tunnel floors
      const x0 = s > 0 ? TW.in + TW.thick : -TW.out, w = TW.out - TW.in - TW.thick;
      g.fillStyle = '#d6e0f2'; g.fillRect(fx(x0), fy(-TW.half), w * PPM, TW.half * 2 * PPM);
      g.fillStyle = 'rgba(80,115,190,.3)'; for (let y = -TW.half + 0.8; y < TW.half; y += 1.6) for (const x of [x0 + w * 0.32, x0 + w * 0.68]) g.fillRect(fx(x) - 5, fy(y) - 5, 10, 10);
    }
    const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t;
  })();
  const floorGeo = flat(outPts);
  { const p = floorGeo.attributes.position, uv = floorGeo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + 17) / 34, (p.getZ(i) + 41.5) / 83); }
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, color: 0xffffff, roughness: 0.55, metalness: 0, transparent: true, opacity: 0.86 });
  const floor = new THREE.Mesh(floorGeo, floorMat); floor.position.y = 0.01; floor.receiveShadow = true; scene.add(floor);
  const mirror = new Reflector(new THREE.ShapeGeometry(shapeOf(outPts)), { textureWidth: 1536, textureHeight: 1536, color: 0xffffff, clipBias: 0.003 }); mirror.rotation.x = -Math.PI / 2; mirror.position.y = 0.005; scene.add(mirror); // Reflector wants a plane facing +Z that the mesh then lays flat
  { const draw = mirror.onBeforeRender; mirror.onBeforeRender = function (...a) { envGroup.visible = false; draw.apply(this, a); envGroup.visible = true; }; }

  // ------------------------------------------------------------ outer wall: solid skirt, glass, neon rail
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0xf1f4fb, roughness: 0.4, side: THREE.DoubleSide });
  const glassMat = new THREE.MeshBasicMaterial({ color: 0xcfe4ff, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
  const railMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
  scene.add(new THREE.Mesh(ribbon(outPts, 0, 1.0), skirtMat), new THREE.Mesh(ribbon(outPts, 1.0, WALL_H), glassMat), new THREE.Mesh(ribbon(outPts, 0.95, 1.12, sideColor(1.8)), railMat), new THREE.Mesh(ribbon(outPts, WALL_H - 0.12, WALL_H, sideColor(1.5)), railMat));

  // ------------------------------------------------------------ blocks (monoliths with a belt of team light)
  const blockGroup = new THREE.Group(); scene.add(blockGroup);
  const stone = new THREE.MeshStandardMaterial({ color: 0xeef2fa, roughness: 0.42, metalness: 0.05 });
  let blockList = null;
  const buildBlocks = (list) => {
    blockGroup.clear(); blockList = list;
    for (const b of list) {
      const hex = b.team === 'o' ? CB : b.team === 'b' ? CA : VIO;
      const body = new THREE.Mesh(slab(b.poly, 1, BLOCK_H, 0.1), stone); body.position.y = 0.1; body.castShadow = body.receiveShadow = true; blockGroup.add(body);
      const belt = new THREE.Mesh(slab(b.poly, 1.012, 0.14), basic(hex, 2.0)); belt.position.y = BLOCK_H * 0.5; blockGroup.add(belt);
      const cap = new THREE.Mesh(slab(b.poly, 0.78, 0.05), basic(hex, 1.25)); cap.position.y = BLOCK_H + 0.2; blockGroup.add(cap);
      const halo = new THREE.Mesh(flat(b.poly, 1.28), addMat(hex, 0.16, 1.0)); halo.position.y = 0.03; blockGroup.add(halo);
    }
  };
  buildBlocks(sim.BLK);

  // ------------------------------------------------------------ tunnels: walls, glass roofs
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe3e9f6, roughness: 0.45 });
  for (const w of WALLS) { const [x0, y0, x1, y1] = w.bb; const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 3.2, y1 - y0), wallMat); m.position.set((x0 + x1) / 2, 1.6, (y0 + y1) / 2); m.castShadow = m.receiveShadow = true; scene.add(m); const t = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 0.04, 0.1, y1 - y0 + 0.04), basic(VIO, 1.5)); t.position.set((x0 + x1) / 2, 3.25, (y0 + y1) / 2); scene.add(t); }
  const roofMat = new THREE.MeshBasicMaterial({ color: 0xbcd0f4, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false });
  for (const s of [-1, 1]) {
    const x0 = s > 0 ? TW.in + TW.thick : -TW.out, w = TW.out - TW.in - TW.thick, cx = x0 + w / 2;
    const r = new THREE.Mesh(new THREE.PlaneGeometry(w, TW.half * 2), roofMat); r.rotation.x = -Math.PI / 2; r.position.set(cx, ROOF_H, 0); scene.add(r);
    for (const z of [-TW.half, TW.half]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, 0.14), basic(0xcfe0ff, 1.5)); bar.position.set(cx, ROOF_H, z); scene.add(bar); }
    for (const x of [x0, x0 + w]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, TW.half * 2), basic(0xcfe0ff, 1.5)); bar.position.set(x, ROOF_H, 0); scene.add(bar); }
  }

  // ------------------------------------------------------------ force fields (shimmering hex-grid panels)
  const NIMP = 6, imps = Array.from({ length: NIMP }, () => new THREE.Vector4(0, 0, 0, -100)), impS = new Array(NIMP).fill(0), pres = Array.from({ length: 9 }, () => new THREE.Vector4(0, 0, 0, 0));
  const fieldU = { uT: { value: 0 }, uImp: { value: imps }, uImpS: { value: impS }, uPres: { value: pres } };
  let impI = 0;
  const addImpact = (x, y, z, s) => { imps[impI].set(x, y, z, fieldU.uT.value); impS[impI] = s; impI = (impI + 1) % NIMP; };
  // shared GLSL: hex cells, contact glow around the disc and players, and expanding ripples where something touched the field
  const FIELD_GLSL = `
    uniform float uT; uniform vec4 uImp[${NIMP}]; uniform float uImpS[${NIMP}]; uniform vec4 uPres[9];
    float sq(float x){ return x * x; }
    float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    vec4 hexGrid(vec2 p){ const vec2 s = vec2(1.7320508, 1.0); vec4 hC = floor(vec4(p, p - vec2(1.0, 0.5)) / s.xyxy) + 0.5; vec4 h = vec4(p - hC.xy * s, p - (hC.zw + 0.5) * s); return dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, hC.xy) : vec4(h.zw, hC.zw + 0.5); }
    float hexEdge(vec2 p){ p = abs(p); return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x); }
    vec2 touch(vec3 w){
      float glow = 0.0, ring = 0.0;
      for (int i = 0; i < 9; i++) { vec3 d = w - uPres[i].xyz; glow += uPres[i].w * exp(-dot(d, d) * 0.28); }
      for (int i = 0; i < ${NIMP}; i++) { float age = uT - uImp[i].w; if (age > 0.0 && age < 1.8) { float d = length(w - uImp[i].xyz); ring += uImpS[i] * (exp(-sq((d - age * 15.0) / 0.9)) * exp(-age * 2.0) + exp(-d * d * 0.12) * exp(-age * 7.0) * 1.6); } }
      return vec2(glow, ring);
    }`;
  const fieldMat = (hex, along, h) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { ...fieldU, uC: { value: new THREE.Color(hex) }, uAlong: { value: new THREE.Vector2(...along) }, uH: { value: h } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; uniform vec3 uC; uniform vec2 uAlong; uniform float uH; ${FIELD_GLSL}
      void main(){
        vec2 p = vec2(dot(vW.xz, uAlong), vW.y) * 1.25;
        vec4 hx = hexGrid(p); float e = hexEdge(hx.xy), fw = fwidth(e) * 1.4;
        float line = smoothstep(0.43 - fw, 0.5, e);
        float tw = 0.5 + 0.5 * sin(uT * 1.6 + hash21(hx.zw) * 6.283);
        float cell = (1.0 - smoothstep(0.0, 0.5, e)) * pow(tw, 5.0) * 0.45;
        float rail = smoothstep(uH - 0.22, uH - 0.08, vW.y) + (1.0 - smoothstep(0.05, 0.2, vW.y));
        float sweep = exp(-sq(fract(dot(vW.xz, uAlong) * 0.045 - uT * 0.16) - 0.5) * 90.0);
        vec2 tc = touch(vW);
        float a = 0.13 + line * 0.5 + cell + rail * 1.1 + sweep * 0.22 + tc.x * (0.5 + line * 1.4) + tc.y * (0.8 + line * 2.0);
        vec3 col = uC * a * 1.7 + vec3(1.0) * (tc.y * 0.35 + tc.x * 0.12 + rail * 0.1);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  // the floor footprint makes a field readable from straight above: border light, chevrons flowing along it, same touch glow
  const fieldFloorMat = (hex, rect, long) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { ...fieldU, uC: { value: new THREE.Color(hex) }, uRect: { value: new THREE.Vector4(...rect) }, uLong: { value: new THREE.Vector2(...long) } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; uniform vec3 uC; uniform vec4 uRect; uniform vec2 uLong; ${FIELD_GLSL}
      void main(){
        vec2 q = abs(vW.xz - uRect.xy) - uRect.zw; float dEdge = max(q.x, q.y);
        float border = exp(-sq(dEdge + 0.12) * 90.0);
        float fillA = 1.0 - smoothstep(-0.9, 0.0, dEdge);
        float al = dot(vW.xz - uRect.xy, uLong), ac = dot(vW.xz - uRect.xy, vec2(-uLong.y, uLong.x));
        float chev = smoothstep(0.35, 0.5, abs(fract((al + abs(ac) * 0.7) * 0.28 - uT * 0.35) - 0.5) * 2.0);
        vec4 hx = hexGrid(vW.xz * 1.25); float e = hexEdge(hx.xy);
        float hexL = smoothstep(0.43, 0.5, e) * fillA;
        vec2 tc = touch(vec3(vW.x, 1.2, vW.z));
        float a = border * 1.3 + fillA * (0.08 + chev * 0.12) + hexL * 0.2 + tc.x * 0.5 * fillA + tc.y * 0.7;
        gl_FragColor = vec4(uC * a * 1.6, 1.0);
      }`,
  });
  const fields = [];
  for (const f of [...BARR, ...GATES]) {
    const hex = !f.t ? VIO : f.t === 'o' ? CB : CA, [x0, y0, x1, y1] = f.bb, h = 3.4, wx = x1 - x0, wz = y1 - y0, alongX = wx >= wz;
    const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.1, wx), h, Math.max(0.1, wz)), fieldMat(hex, alongX ? [1, 0] : [0, 1], h)); m.position.set((x0 + x1) / 2, h / 2, (y0 + y1) / 2); scene.add(m);
    const fw = Math.max(wx, 1.8), fd = Math.max(wz, 1.8), fl = new THREE.Mesh(new THREE.PlaneGeometry(fw + 1.6, fd + 1.6).rotateX(-Math.PI / 2), fieldFloorMat(hex, [(x0 + x1) / 2, (y0 + y1) / 2, fw / 2, fd / 2], alongX ? [1, 0] : [0, 1])); fl.position.set((x0 + x1) / 2, 0.05, (y0 + y1) / 2); scene.add(fl);
    fields.push({ bb: [x0, y0, x1, y1], discIn: false, pIn: new Map() });
  }

  // ------------------------------------------------------------ goals: posts, crossbar, net, mouth glow, scoring beam
  const gridTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 3); return t; })();
  const beams = [], membranes = [], pulses = [];
  const goalMem = (hex, GW) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { ...fieldU, uC: { value: new THREE.Color(hex) }, uFlash: { value: 0 }, uW: { value: GW } },
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform vec3 uC; uniform float uFlash, uW; ${FIELD_GLSL}
      void main(){
        float ex = min(vUv.x, 1.0 - vUv.x) * uW * 2.0, ey = min(vUv.y, 1.0 - vUv.y) * 2.8;
        float edge = exp(-min(ex, ey) * 4.5);
        float flow = 0.5 + 0.5 * sin(vUv.y * 24.0 - uT * 4.0 + sin(vUv.x * 9.0 + uT) * 1.6);
        vec4 hx = hexGrid(vec2(vUv.x * uW * 2.0, vUv.y * 2.8) * 1.5); float line = smoothstep(0.44, 0.5, hexEdge(hx.xy));
        vec2 tc = touch(vW);
        float a = 0.12 + 0.1 * flow + edge * 0.8 + line * 0.16 + tc.x * 0.9 + tc.y * 1.6 + uFlash * (0.7 + edge);
        gl_FragColor = vec4(uC * a * 0.95 + vec3(1.0) * (tc.y * 0.3 + uFlash * 0.5), 1.0);
      }`,
  });
  // chevrons on the floor that flow toward the goal line from BOTH sides: this is the "open both ways" cue
  const laneMat = (hex, gy, GW) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { ...fieldU, uC: { value: new THREE.Color(hex) }, uGy: { value: gy }, uW: { value: GW } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; uniform vec3 uC; uniform float uGy, uW; ${FIELD_GLSL}
      void main(){
        float d = abs(vW.z - uGy), x = vW.x;
        float inX = 1.0 - smoothstep(uW - 0.5, uW + 0.3, abs(x));
        float ph = fract((d - abs(x) * 0.5) * 0.5 + uT * 0.75);
        float band = smoothstep(0.0, 0.1, ph) * (1.0 - smoothstep(0.1, 0.26, ph));
        float fade = (1.0 - smoothstep(0.0, 5.0, d)) * smoothstep(0.3, 1.0, d);
        float lineG = exp(-sq(d / 0.3));
        vec2 tc = touch(vec3(vW.x, 1.0, vW.z));
        float a = (band * fade * 0.85 + lineG * 1.0) * inX + tc.y * 0.5 * inX;
        gl_FragColor = vec4(uC * a * 1.0, 1.0);
      }`,
  });
  for (const s of [-1, 1]) {
    const hex = s < 0 ? CB : CA, gy = s * GY, GW = sim.GW, post = basic(hex, 1.2), pyl = new RoundedBoxGeometry(0.38, 3.05, 0.38, 2, 0.12);
    for (const x of [-GW, GW]) {
      const p = new THREE.Mesh(pyl, post); p.position.set(x, 1.52, gy); scene.add(p);
      const foot = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.22, 1.0, 2, 0.08), new THREE.MeshStandardMaterial({ color: 0xe9eef9, roughness: 0.4 })); foot.position.set(x, 0.11, gy); foot.castShadow = true; scene.add(foot);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 14), basic(0xffffff, 1.2)); ball.position.set(x, 3.2, gy); scene.add(ball);
    }
    const bar = new THREE.Mesh(new RoundedBoxGeometry(GW * 2 + 0.38, 0.38, 0.38, 2, 0.12), post); bar.position.set(0, 3.0, gy); scene.add(bar);
    const mouth = new THREE.Mesh(new THREE.PlaneGeometry(GW * 2, 2.8), goalMem(hex, GW)); mouth.position.set(0, 1.4, gy); scene.add(mouth); membranes.push(mouth);
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(GW * 2 + 2, 10.4).rotateX(-Math.PI / 2), laneMat(hex, gy, GW)); lane.position.set(0, 0.055, gy); scene.add(lane);
    for (const dir of [-1, 1]) for (const off of [0, 0.5]) { // portal rings converge on the goal from front and back
      const g = new THREE.Group(), m = addMat(hex, 0, 1.2); g.userData = { dir, off, gy, m };
      for (const [w, h, x, y] of [[GW * 2 + 0.5, 0.1, 0, 3.0], [GW * 2 + 0.5, 0.1, 0, 0.12], [0.1, 3.0, -GW - 0.2, 1.55], [0.1, 3.0, GW + 0.2, 1.55]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.1), m); b.position.set(x, y, 0); g.add(b); }
      scene.add(g); pulses.push(g);
    }
    const nm = new THREE.MeshBasicMaterial({ map: gridTex, color: new THREE.Color(hex).multiplyScalar(0.9), transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const net = new THREE.Mesh(new THREE.BoxGeometry(GW * 2, 2.8, 2.2), nm); net.position.set(0, 1.4, gy + s * 1.1); scene.add(net);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(GW * 0.95, GW * 1.15, 34, 28, 1, true), addMat(hex, 0, 1.6)); beam.position.set(0, 17, gy); beam.visible = false; scene.add(beam); beams.push(beam);
    // end-zone arch standing behind the goal
    const arch = new THREE.Mesh(new THREE.TorusGeometry(13, 0.32, 10, 64, Math.PI), basic(hex, 1.4)); arch.position.set(0, 0, s * 47); scene.add(arch);
    const arch2 = new THREE.Mesh(new THREE.TorusGeometry(10.4, 0.16, 8, 64, Math.PI), basic(0xffffff, 1.2)); arch2.position.set(0, 0, s * 47); scene.add(arch2);
  }

  // ------------------------------------------------------------ disc, trail, glow
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  const discG = new THREE.Group(); scene.add(discG);
  const discCore = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.07, 36), basic(0xffffff, 1.5)); discG.add(discCore);
  const discRingMat = basic(0x9aa7bd, 1.5), discRing = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.05, 8, 40), discRingMat); discRing.rotation.x = Math.PI / 2; discG.add(discRing);
  const discHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 })); discHalo.scale.setScalar(2.4); discG.add(discHalo);
  const discShadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), new THREE.MeshBasicMaterial({ color: 0x1d2433, transparent: true, opacity: 0.3, depthWrite: false })); discShadow.rotation.x = -Math.PI / 2; discShadow.position.y = 0.03; scene.add(discShadow);
  const TRAIL = 18, trailPos = new Float32Array(TRAIL * 2 * 3), trailCol = new Float32Array(TRAIL * 2 * 3), trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3)); trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3));
  { const idx = []; for (let i = 0; i < TRAIL - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } trailGeo.setIndex(idx); }
  const trail = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); trail.frustumCulled = false; scene.add(trail);

  // ------------------------------------------------------------ heroes
  const ringGeo = new THREE.RingGeometry(0.8, 0.95, 40).rotateX(-Math.PI / 2);
  const markerGeo = new THREE.ConeGeometry(0.28, 0.5, 4).rotateX(Math.PI);
  const bubbleMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide, uniforms: { uC: { value: new THREE.Color(VIO) } }, vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }', fragmentShader: 'varying vec3 vN; varying vec3 vV; uniform vec3 uC; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.2); gl_FragColor = vec4(uC * (0.25 + f * 1.8), 1.0); }' });
  const neonSkin = (R) => { // costume-colour tiles also feed the emissive channel, so the team glow comes from the character itself
    const m = R.mesh?.material; if (!m?.map?.image) return;
    const im = m.map.image, S = im.width, T = S / 8, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    for (const ti of R.hero.team) { const x = (ti % 8) * T, y = Math.floor(ti / 8) * T; g.drawImage(im, x, y, T, T, x, y, T, T); }
    const tex = new THREE.CanvasTexture(c); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
    m.emissiveMap = tex; m.emissive.set(0xffffff); m.emissiveIntensity = 0.55; m.needsUpdate = true;
  };
  let heroes = [], lastP = null;
  const syncHeroes = () => {
    for (const h of heroes) { h.R.dispose(); scene.remove(h.g); }
    heroes = []; lastP = sim.P; const n = { A: 0, B: 0 };
    for (const p of sim.P) {
      const id = ROSTER[p.team][n[p.team]++ % 4], R = createHero({ hero: id, team: p.team === 'A' ? 0 : 1, scale: 1 }), g = new THREE.Group(); g.add(R.root); scene.add(g);
      const hex = teamHex(p.team), ring = new THREE.Mesh(ringGeo, addMat(hex, 0.85, 1.4)); ring.position.y = 0.05; g.add(ring);
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.85, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1d2433, transparent: true, opacity: 0.22, depthWrite: false })); shadow.position.y = 0.03; g.add(shadow);
      const aura = new THREE.Mesh(new THREE.CircleGeometry(1.5, 32).rotateX(-Math.PI / 2), addMat(hex, 0.12, 1.0)); aura.position.y = 0.04; g.add(aura);
      const bubble = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), bubbleMat); bubble.visible = false; bubble.position.y = 1; g.add(bubble);
      const stars = new THREE.Group(); for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), basic(0xffd23f, 1.6)); stars.add(s); } stars.visible = false; g.add(stars);
      const boost = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 3.2).rotateX(-Math.PI / 2).translate(0, 0, 1.9), addMat(hex, 0.45, 1.5)); boost.position.y = 0.6; boost.visible = false; g.add(boost);
      let marker = null; if (p.human) { marker = new THREE.Mesh(markerGeo, basic(0xffffff, 1.5)); g.add(marker); }
      const H = { p, R, g, ring, shadow, aura, bubble, stars, boost, marker, face: p.team === 'A' ? Math.PI : 0, arc: null, arcV: -1 };
      R.whenReady(() => { R.root.scale.setScalar(HERO_H / R.height); neonSkin(R); });
      heroes.push(H);
    }
  };
  const aim = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5), addMat(0xffffff, 0.5, 1.2)); aim.position.y = 0.08; aim.visible = false; scene.add(aim);

  // ------------------------------------------------------------ camera, pick, resize
  const camS = { x: 0, z: 22, d: 34, tD: 34 }, ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.5), pt = new THREE.Vector3(), ndc = new THREE.Vector2();
  // The follow camera never shows more than about two thirds of the arena. ?cam=wide is a debug-only whole-arena view.
  let view = new URLSearchParams(location.search).get('cam') === 'wide' ? 1 : 0;
  const DBG_AT = ((a) => (a.length === 3 && a.every(Number.isFinite) ? a : null))((new URLSearchParams(location.search).get('at') || '').split(',').map(Number)); // debug: ?at=x,z,distance pins the camera
  const ZOOMS = [26, 34, 42];
  addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'v' && document.activeElement === document.getElementById('game')) camS.tD = ZOOMS.find((z) => z > camS.tD + 1) || ZOOMS[0]; });
  addEventListener('wheel', (e) => { if (document.body.classList.contains('v3d')) { camS.tD = clamp(camS.tD * (1 + Math.sign(e.deltaY) * 0.08), 18, 42); } }, { passive: true });
  const pick = (cx, cy) => { const r = canvas.getBoundingClientRect(); ndc.set(((cx - r.left) / r.width) * 2 - 1, -(((cy - r.top) / r.height) * 2 - 1)); ray.setFromCamera(ndc, camera); return ray.ray.intersectPlane(plane, pt) ? [pt.x, pt.z] : null; };
  const resize = (w, h) => { renderer.setSize(w, h, false); composer.setSize(w, h); bloom.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };

  // ------------------------------------------------------------ per frame
  const stats = { ms: 0, avg: 0 };
  let scoreSum = 0, flashT = 0, flashSide = 0, lastT = 0, waveT = 9, lastDiscY = 0;
  const trailV = new THREE.Vector3();
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  function render(t, dark) {
    const t0 = performance.now(), dt = clamp(t - lastT, 0, 0.05); lastT = t; renderer.info.reset();
    if (sim.P !== lastP) syncHeroes();
    if (sim.BLK !== blockList) buildBlocks(sim.BLK);
    stepMood(dark, inited ? 1 - Math.exp(-dt * 3) : 1); inited = true;
    fieldU.uT.value = t;
    { // field contact: the disc and players light the panels they touch, and every new touch sends a ripple across the field
      const dsc = sim.disc; let pi = 0;
      pres[pi++].set(dsc.x, 1.0, dsc.y, 1.0);
      for (const p of sim.P) if (pi < 9) pres[pi++].set(p.x, 1.1, p.y, p.stun > 0 ? 0.2 : 0.55);
      while (pi < 9) pres[pi++].w = 0;
      const dsp = Math.hypot(dsc.vx, dsc.vy);
      for (const f of fields) {
        const [x0, y0, x1, y1] = f.bb, e = dsc.r + 0.25, dIn = dsc.x > x0 - e && dsc.x < x1 + e && dsc.y > y0 - e && dsc.y < y1 + e;
        if (dIn && !f.discIn && dsp > 1) addImpact(dsc.x, 1.0, dsc.y, clamp(0.7 + dsp / 40, 0.7, 1.5));
        f.discIn = dIn;
        for (const p of sim.P) {
          const r = p.r * 0.5, pin = p.x > x0 - r && p.x < x1 + r && p.y > y0 - r && p.y < y1 + r;
          if (pin && !f.pIn.get(p)) addImpact(p.x, 1.1, p.y, 0.55);
          f.pIn.set(p, pin);
        }
      }
      for (const s of [-1, 1]) { const gy = s * GY; if ((lastDiscY - gy) * (dsc.y - gy) < 0 && Math.abs(dsc.x) < sim.GW) addImpact(dsc.x, 1.4, gy, 1.6); }
      lastDiscY = dsc.y;
      const near = Math.min(Math.abs(dsc.y - GY), Math.abs(dsc.y + GY));
      const prox = clamp(1 - near / 18, 0, 1);
      for (const g of pulses) { const { dir, off, gy, m } = g.userData, ph = (t * 0.45 + off) % 1; g.position.z = gy + dir * (0.3 + (1 - ph) * 6.5); m.opacity = Math.sin(ph * Math.PI) * (0.16 + prox * 0.4); }
    }
    const { disc, G } = sim, hu = sim.P[0];

    // camera
    const wide = view === 1, tx = DBG_AT ? DBG_AT[0] : wide ? 0 : clamp(hu.x * 0.9 + hu.vx * 0.2, -9, 9), tz = DBG_AT ? DBG_AT[1] : wide ? 0 : clamp(hu.y - 4 + hu.vy * 0.25, -29, 33), dist = DBG_AT ? DBG_AT[2] : wide ? 98 : camS.d, tilt = wide ? 1.2 : 0.8;
    const k = 1 - Math.exp(-dt * (wide ? 3 : 5)); camS.x += (tx - camS.x) * k; camS.z += (tz - camS.z) * k; camS.d += (camS.tD - camS.d) * (1 - Math.exp(-dt * 6));
    camera.fov = wide ? 38 : 40; camera.updateProjectionMatrix();
    camera.position.set(camS.x, Math.sin(tilt) * dist, wide ? camS.z + Math.cos(tilt) * dist : Math.min(60, camS.z + Math.cos(tilt) * dist)); camera.lookAt(camS.x, 0, camS.z);
    key.position.set(camS.x - 14, 44, camS.z + 20); key.target.position.set(camS.x, 0, camS.z);

    // heroes
    const win = G.mode === 'goal' ? (G.msg.startsWith('CYAN') ? 'A' : G.msg.startsWith('ORANGE') ? 'B' : null) : null;
    for (const H of heroes) {
      const { p, R } = H, sp = Math.hypot(p.vx, p.vy), g = H.g;
      g.position.set(p.x, 0, p.y);
      const busy = p.charging || p.windT > 0 || p.blockT > 0, fx = busy || sp < 1.2 ? p.aimx : p.vx, fz = busy || sp < 1.2 ? p.aimy : p.vy;
      if (fx * fx + fz * fz > 0.01) H.face += wrap(Math.atan2(fx, fz) - H.face) * (1 - Math.exp(-dt * 12));
      R.root.rotation.y = H.face;
      R.update(dt, t, { vx: p.vx, vy: p.vy, face: H.face, speed01: clamp(sp / 7.5, 0, 1.3) * 0.74, alive: true, dashing: p.boostT > 0, stunned: p.stun > 0, holding: disc.holder === p, charge: p.charge || 0, celebrate: win === p.team, lose: !!win && win !== p.team });
      H.ring.material.opacity = p.stun > 0 ? 0.25 : 0.85; H.aura.visible = p.stun <= 0;
      H.stars.visible = p.stun > 0; if (p.stun > 0) H.stars.children.forEach((s, i) => { const a = t * 6 + i * 2.09; s.position.set(Math.cos(a) * 0.55, HERO_H + 0.25 + Math.sin(t * 9 + i) * 0.06, Math.sin(a) * 0.55); });
      H.bubble.visible = p.blockT > 0; if (p.blockT > 0) { H.bubble.scale.setScalar(p.r + 0.7); H.bubble.position.y = 1; }
      H.boost.visible = p.boostT > 0; if (p.boostT > 0) { H.boost.rotation.y = H.face + Math.PI; H.boost.scale.set(1, 1, 0.8 + p.boostT * 2); }
      if (H.marker) { H.marker.position.y = HERO_H + 0.75 + Math.sin(t * 4) * 0.12; H.marker.rotation.y = t * 2; }
      if (p.charging && p.charge > 0.02 && disc.holder === p) { // charge arc around the holder
        const v = Math.round(p.charge * 48);
        if (v !== H.arcV) { H.arcV = v; if (H.arc) { g.remove(H.arc); H.arc.geometry.dispose(); } H.arc = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.28, 48, 1, Math.PI / 2, -Math.PI * 2 * (v / 48 || 0.001)).rotateX(-Math.PI / 2), basic(0xffd23f, 1.5, { side: THREE.DoubleSide })); H.arc.position.y = 0.08; g.add(H.arc); }
        if (p.human) { const len = 3 + p.charge * 12; aim.visible = true; aim.position.set(p.x, 0.08, p.y); aim.rotation.y = Math.atan2(p.aimx, p.aimy) + Math.PI; aim.scale.set(1, 1, len); }
      } else if (H.arc) { g.remove(H.arc); H.arc.geometry.dispose(); H.arc = null; H.arcV = -1; if (p.human) aim.visible = false; }
    }

    // disc
    const held = !!disc.holder, dy = held ? 1.15 : 0.95 + Math.sin(t * 5) * 0.04;
    discG.position.set(disc.x, lerp(discG.position.y || dy, dy, 1 - Math.exp(-dt * 14)), disc.y); discG.rotation.y = t * (held ? 3 : 9);
    const lt = disc.lastTeam; discRingMat.color.setHex(lt === 'A' ? CA : lt === 'B' ? CB : 0xb9c4da).multiplyScalar(1.6);
    discHalo.material.color.setHex(lt === 'A' ? CA : lt === 'B' ? CB : 0xdfe6f5);
    discShadow.position.set(disc.x, 0.03, disc.y); discShadow.scale.setScalar(1 - (discG.position.y - 0.9) * 0.2);
    const tr = disc.trail, spd = Math.hypot(disc.vx, disc.vy), show = !held && spd > 5 && tr.length > 2;
    trail.visible = show;
    if (show) {
      const n = tr.length, c = new THREE.Color(lt === 'A' ? CA : lt === 'B' ? CB : 0xdfe6f5);
      for (let i = 0; i < TRAIL; i++) {
        const j = Math.min(n - 1, Math.max(0, i - (TRAIL - n))), q = tr[j], q2 = tr[Math.min(n - 1, j + 1)], q0 = tr[Math.max(0, j - 1)];
        trailV.set(q2[0] - q0[0], 0, q2[1] - q0[1]); const l = Math.hypot(trailV.x, trailV.z) || 1, nx = -trailV.z / l, nz = trailV.x / l, f = i / (TRAIL - 1), w = 0.04 + 0.34 * f, y = discG.position.y;
        trailPos.set([q[0] + nx * w, y, q[1] + nz * w, q[0] - nx * w, y, q[1] - nz * w], i * 6);
        const b = f * f * 1.6; trailCol.set([c.r * b, c.g * b, c.b * b, c.r * b, c.g * b, c.b * b], i * 6);
      }
      trailGeo.attributes.position.needsUpdate = true; trailGeo.attributes.color.needsUpdate = true;
    }

    // goal flash
    const sum = G.score.A + G.score.B; if (sum !== scoreSum) { if (sum > scoreSum && G.mode === 'goal') { flashT = 1.6; waveT = 0; flashSide = G.msg.startsWith('CYAN') ? 0 : 1; groundU.uWaveC.value.setHex(flashSide === 0 ? CA : CB); } scoreSum = sum; }
    beams.forEach((b, i) => { const on = flashT > 0 && i === flashSide; b.visible = on; if (on) { b.material.opacity = Math.min(0.8, flashT * 0.7); b.scale.set(1 + (1.6 - flashT) * 0.3, 1, 1 + (1.6 - flashT) * 0.3); } });
    flashT = Math.max(0, flashT - dt);
    membranes.forEach((m, i) => { m.material.uniforms.uFlash.value = i === flashSide ? Math.max(0, flashT) / 1.6 : 0; });
    groundU.uT.value = t;
    waveT += dt; groundU.uWave.value = waveT < 1.5 ? waveT / 1.5 : 2;
    crowdUpdate(t, flashSide, flashT > 0 ? Math.min(1, flashT * 1.2) : 0);
    for (const d of discs) { d.rotation.y += dt * d.userData.sp; d.rotation.z = Math.sin(t * 0.4 + d.userData.ph) * 0.35; d.rotation.x = 0.5 + Math.cos(t * 0.3 + d.userData.ph) * 0.2; }

    composer.render();
    stats.ms = performance.now() - t0; stats.avg = lerp(stats.avg, stats.ms, 0.05);
  }
  return { render, resize, pick, stats, fields, get view() { return view; }, set view(v) { view = v; }, renderer, scene, camera, get heroes() { return heroes; } };
}
