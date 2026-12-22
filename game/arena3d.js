// 3D view of the Vyro Disc League arena. The sim stays in docs/index.html; this file only reads it (P, disc, G, blocks, walls...) and draws it.
// World mapping: three X = sim x, three Z = sim y, three Y = up. Team A (cyan) sits at +Z, nearest the camera.
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createHero, TEAM_STYLE } from '../client/kaykit3d.js';
import { createCrowd } from './crowd3d.js';
import { ATHLETE_SCALE, bankAngle, DISC_RADIUS, GRIP_OFFSET, matchDisc as makeDisc } from './match-disc.js';
import { advanceMove, bearing, catchTurn, liveDive, incomingDisc, isReceive, isThrow, outletStance, pressureSide, releasePoint, runningTurn, startMove, throwKind, trickDisc, tricks, useFlick } from './athlete-moves.js';
import { addAfterburnFrame, createWrap, paintBoard, prepareDisc, SURGE_SECONDS } from './goalwrap.js';
import { createFX, makeStun, makeCharm, STUNS, CHARMS } from './fx.js';

const [matchDisc] = await Promise.all([prepareDisc(), document.fonts.load('700 40px Rajdhani')]);
import { athleteInfo } from './athlete-profile.js';
import * as kits from './match-kits.js';
const trial = new URLSearchParams(location.search);
const finishId = trial.get('finish') || 'eclipse';
const studio = ['eclipse', 'daybreak'].includes(finishId)
  ? await import('./court-finishes.js') : null;
const cut = kits && Object.hasOwn(kits.builds, trial.get('cut')) ? trial.get('cut') : 'original';
const jersey = kits?.jerseys.includes(trial.get('jersey')) ? trial.get('jersey') : null;
const collection = kits?.collections.includes(trial.get('collection')) ? trial.get('collection') : 'flight';
const humanTrial = trial.get('practice') === 'ace' && collection === 'signal';
export const trialAthlete = jersey && (humanTrial || kits.athletes.includes(trial.get('practice'))) && !trial.has('join')
  ? trial.get('practice') : null;
export const exhibition = trialAthlete === 'ace' && ['watch', 'play'].includes(trial.get('match'))
  ? { teams: kits.exhibitionTeams, watch: trial.get('match') === 'watch' } : null;
const practicePlayer = trialAthlete === 'ace' && !exhibition
  ? Object.values(kits.exhibitionTeams).flat().find(p => p.name.toLowerCase() === trial.get('athlete')) : null;
const reviewTools = exhibition ? await import('./play-review.js') : null;

/* the three team colours are balanced to the same perceived brightness so cyan can't out-glow orange or violet */
const eqHex = (h, T = 0.36) => { const c = new THREE.Color(h); c.multiplyScalar(Math.min(1.3, T / (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b))); return c.getHex(); };
const CA = eqHex(0x19e3ff), CB = eqHex(0xff8a1f), VIO = eqHex(0x8f7bff);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const HERO_H = 2.1, WALL_H = 9, BLOCK_H = 1.7, ROOF_H = 4.4;

export function start(sim, host, graphicsStatus = () => {}) {
  const { OUT, WALLS, GATES, BARR, TW, LANES, GY, BUBBLE, BUBBLE_Y, SP, CFG, XS, HW } = sim;
  const XW = 2 * HW + 2, SHIFT = HW - 16; // the field is wider than the original 32 m: everything tied to the width follows
  TEAM_STYLE[0].hue = 192; TEAM_STYLE[1].hue = 26;

  // Graphics presets: static 2048 arena shadows are baked ONCE (0 ms/frame!); mirror skips non-reflective floor/sky meshes and disables 4x MSAA overhead!
  const GFX_PRESETS = {
    comp:  { dpr: 1.25, shadow: 2048, bloomDiv: 2, mirrorOn: false, mirrorMax: 512,  nanPass: false, directComp: true },
    high:  { dpr: 1.5,  shadow: 2048, bloomDiv: 2, mirrorOn: true,  mirrorMax: 768,  nanPass: false, directComp: false },
    ultra: { dpr: 2.0,  shadow: 2048, bloomDiv: 2, mirrorOn: true,  mirrorMax: 1024, nanPass: true,  directComp: false },
  };
  let gfxName = (() => { try { const v = localStorage.getItem('ll-gfx'); return GFX_PRESETS[v] ? v : 'high'; } catch { return 'high'; } })();
  let gfxCfg = GFX_PRESETS[gfxName];
  let vpW = 1280, vpH = 900;
  // Meshes that never reflect visibly in the floor mirror (flat floor decals, sky, stands, particles) — hidden during mirror.onBeforeRender to slash ~240 wasted draw calls/frame!
  const mirrorHide = [], blockMirrorHide = [], fieldMirrorHide = [], goalMirrorHide = [];

  // ------------------------------------------------------------ renderer, scene, post
  const canvas = document.createElement('canvas'); canvas.className = 'gl3d'; host.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const review = reviewTools?.createPlayReview(host, renderer);
  renderer.info.autoReset = false;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, gfxCfg.dpr));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xe6ebf7, 0.0042);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 900);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  // optional NaN-clamp pass (enabled on Ultra; skipped on High/144Hz MAX to save a full-screen 4K pass)
  const nanPass = new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); if (!(c.r == c.r) || !(c.g == c.g) || !(c.b == c.b)) c = vec4(0.0, 0.0, 0.0, 1.0); gl_FragColor = vec4(clamp(c.rgb, 0.0, 24.0), 1.0); }' });
  nanPass.enabled = gfxCfg.nanPass;
  composer.addPass(nanPass);
  // the disc drags a ripple in the air behind it: a screen-space heat-haze wake bent around the last few trail points
  const WAKE_N = 8;
  const wakePass = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uPts: { value: Array.from({ length: WAKE_N }, () => new THREE.Vector3()) }, uAsp: { value: 1 }, uT: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 uPts[${WAKE_N}]; uniform float uAsp, uT; varying vec2 vUv;
      void main(){
        vec2 off = vec2(0.0);
        for (int i = 0; i < ${WAKE_N}; i++) {
          vec3 p = uPts[i]; if (p.z <= 0.0) continue;
          vec2 d = (vUv - p.xy) * vec2(uAsp, 1.0); float r = length(d);
          float rad = 0.035 + 0.03 * float(i) / ${WAKE_N}.0;
          float env = exp(-(r * r) / (rad * rad)) * p.z;
          off += (d / (r + 0.0005)) * sin(r * 160.0 - uT * 26.0 - float(i)) * env * 0.0026 + vec2(sin(vUv.y * 90.0 + uT * 18.0), cos(vUv.x * 90.0 - uT * 15.0)) * env * 0.0009;
        }
        gl_FragColor = texture2D(tDiffuse, vUv + off * vec2(1.0 / uAsp, 1.0));
      }`,
  });
  wakePass.enabled = false; composer.addPass(wakePass);
  // the goal shockwave: a colourless ripple of pure distortion that races outward across the floor from where the disc scored. It bends the picture like heat or glass, so it reads as energy leaving the disc, not as a painted ring
  const shockPass = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uVP: { value: new THREE.Matrix4() }, uInv: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uC: { value: new THREE.Vector2() }, uC2: { value: new THREE.Vector2() }, uW0: { value: new THREE.Vector3() }, uW1: { value: new THREE.Vector3() }, uW2: { value: new THREE.Vector3() } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform mat4 uVP, uInv; uniform vec3 uCam, uW0, uW1, uW2; uniform vec2 uC, uC2; varying vec2 vUv;
      vec2 ring(vec3 P, vec3 w, vec2 c, inout float glow) {
        if (w.z <= 0.0) return vec2(0.0);
        vec2 d = P.xz - c; float r = length(d), x = (r - w.x) / w.y, env = exp(-x * x) * w.z;
        glow += env * exp(-pow(x + 0.7, 2.0) * 2.0);
        return d / max(r, 0.001) * sin(x * 2.4) * env * 1.1;
      }
      void main(){
        vec4 f = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 dir = normalize(f.xyz / f.w - uCam); vec2 uv = vUv; float glow = 0.0;
        if (dir.y < -0.02) {
          vec3 P = uCam + dir * ((0.1 - uCam.y) / dir.y); vec2 s = ring(P, uW0, uC, glow) + ring(P, uW1, uC, glow) + ring(P, uW2, uC2, glow);
          vec4 q = uVP * vec4(P + vec3(s.x, 0.0, s.y), 1.0); uv = clamp(q.xy / q.w * 0.5 + 0.5, 0.001, 0.999);
        }
        vec4 c = texture2D(tDiffuse, uv); c.rgb *= 1.0 + glow * 0.55; gl_FragColor = vec4(c.rgb, 1.0);
      }`,
  });
  shockPass.enabled = false; composer.addPass(shockPass);
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.3, 0.22, 1.1);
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
    // day: bright glossy white arena under a clear sky; the saturated team light does the talking
    light: { top: 0x3f86e6, mid: 0x9cc6fa, hor: 0xf4f9ff, fog: 0xdce8f8, fogD: 0.0034, hemi: 0.95, key: 2.0, bloom: 0.18, expo: 0.95, floor: 0xf7fbff, ground: 0xc9d6ea, sky: 0xe6f0ff, gnd: 0x8c9cba, dk: 0.9, fop: 0.9, bk: 0 },
    // night neon (Tron Legacy): black glossy surfaces, thin crisp cyan line-work, a dark blue haze
    dark: { top: 0x010208, mid: 0x050b22, hor: 0x0c1740, fog: 0x050a1e, fogD: 0.0058, hemi: 0.34, key: 0.8, bloom: 0.26, expo: 1.0, floor: 0x151c33, ground: 0x02040c, sky: 0x6f8fe0, gnd: 0x141a33, dk: 1, fop: 0.88, bk: 1 },
  };
      const mood = { top: new THREE.Color(), mid: new THREE.Color(), hor: new THREE.Color(), fog: new THREE.Color(), floor: new THREE.Color(), ground: new THREE.Color(), sky: new THREE.Color(), gnd: new THREE.Color(), fogD: 0, hemi: 0, key: 0, bloom: 0, expo: 0, dk: 0, fop: 0, bk: 0 };
  const tmpC = new THREE.Color();
  let inited = false;
  const tints = [], solids = [], haloMats = []; // materials whose colour or opacity follows the day/night mood
  const dropMats = (set) => {
    for (let i = tints.length - 1; i >= 0; i--) if (set.has(tints[i].mat)) tints.splice(i, 1);
    for (let i = solids.length - 1; i >= 0; i--) if (set.has(solids[i].mat)) solids.splice(i, 1);
    for (let i = haloMats.length - 1; i >= 0; i--) if (set.has(haloMats[i])) haloMats.splice(i, 1);
  };
  const disposeGroup = (grp, keepMats = new Set()) => {
    const deadMats = new Set();
    grp.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of ms) {
        if (!m || keepMats.has(m) || deadMats.has(m)) continue;
        deadMats.add(m);
        if (m.userData?.ownMap && m.map) m.map.dispose();
        m.dispose();
      }
    });
    dropMats(deadMats);
    grp.clear();
  };
  const stepMood = (dark, k) => {
    const T = dark ? MOODS.dark : MOODS.light;
    for (const n of ['top', 'mid', 'hor', 'fog', 'floor', 'ground', 'sky', 'gnd']) mood[n].lerp(tmpC.set(T[n]), k);
    for (const n of ['fogD', 'hemi', 'key', 'bloom', 'expo', 'dk', 'fop', 'bk']) mood[n] = lerp(mood[n], T[n], k);
    groundU.uBase.value.copy(mood.ground); groundU.uFog.value.copy(mood.fog); groundU.uFogD.value = mood.fogD; groundU.uDk.value = mood.dk; floorMat.opacity = floorOpacity(); floorMat.emissiveIntensity = mood.bk;
    for (const t of tints) t.mat.color.setHex(t.hex).multiplyScalar(lerp(t.kL, t.kD, mood.bk));
    for (const s of solids) s.mat.color.setHex(s.light).lerp(tmpC.setHex(s.dark), mood.bk);
    for (const h of haloMats) h.opacity = lerp(h.userData.l, h.userData.d, mood.bk);
    skyU.top.value.copy(mood.top); skyU.mid.value.copy(mood.mid); skyU.hor.value.copy(mood.hor);
    scene.fog.color.copy(mood.fog); scene.fog.density = mood.fogD;
    hemi.color.copy(mood.sky); hemi.groundColor.copy(mood.gnd); hemi.intensity = mood.hemi; key.intensity = mood.key;
    bloom.strength = mood.bloom; renderer.toneMappingExposure = mood.expo; floorMat.color.copy(mood.floor);
  };
  // a basic (unlit) team-colour material that is bright by day and a thin dim line by night
  const tint = (hex, kL, kD, extra = {}) => { const mat = new THREE.MeshBasicMaterial({ color: hex, toneMapped: false, ...extra }); tints.push({ mat, hex, kL, kD }); return mat; };
  // a neon studio for metal and glass to reflect: dark blue room, cyan/violet/orange light bars, a white horizon band. Without it dark metal just renders black
  const bakeTronEnv = () => {
    const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer);
    s.add(new THREE.Mesh(new THREE.BoxGeometry(70, 36, 70), new THREE.MeshBasicMaterial({ color: 0x16254f, side: THREE.BackSide })));
    const bar = (c, k, w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) })); m.position.set(x, y, z); s.add(m); };
    for (let i = -2; i <= 2; i++) bar(i % 2 ? 0x8f7bff : 0x59e6ff, 7, 1.4, 0.4, 56, i * 12, 17, 0);
    bar(CB, 6, 0.5, 6, 56, -34, 5, 0); bar(CA, 6, 0.5, 6, 56, 34, 5, 0);
    bar(0xffffff, 5, 56, 1.2, 0.5, 0, 2, -34); bar(0x8f7bff, 6, 56, 2.5, 0.5, 0, 9, 34); bar(0x59e6ff, 4, 56, 0.6, 0.5, 0, 13, -34);
    const tx = pm.fromScene(s, 0.03).texture; pm.dispose(); disposeGroup(s); return tx;
  };
  let tronEnv = bakeTronEnv();
  const finish = studio?.createCourtFinish(finishId, tronEnv);
  // a panel: faint seam lines and a thin glowing inset (a lit seam), tiled one per metre on slabs
  const panelTex = (glow) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = glow ? '#000' : '#fff'; g.fillRect(0, 0, 128, 128);
    if (glow) { g.strokeStyle = '#2d6dff'; g.lineWidth = 2; g.strokeRect(9, 9, 110, 110); g.strokeStyle = '#1b3f9a'; g.lineWidth = 1; g.beginPath(); g.moveTo(9, 64); g.lineTo(26, 64); g.moveTo(119, 64); g.lineTo(102, 64); g.stroke(); }
    else { g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 3; g.strokeRect(1, 1, 126, 126); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.strokeRect(5, 5, 118, 118); for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(${i & 1 ? '255,255,255' : '0,0,0'},.04)`; g.fillRect(Math.random() * 128, Math.random() * 128, 30 + Math.random() * 60, 1); } }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = glow ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t; };
  const panelMap = panelTex(false), panelGlow = panelTex(true);
  // a lit surface that is pale by day and black glossy by night
  const solid = (light, dark, opts = {}) => { const mat = new THREE.MeshStandardMaterial({ color: light, roughness: 0.4, envMap: tronEnv, envMapIntensity: 1, ...opts }); solids.push({ mat, light, dark }); return mat; };

  // ------------------------------------------------------------ lights
  const hemi = new THREE.HemisphereLight(0xeaf1ff, 0x98a3bd, 1); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff2e2, 2.6); key.castShadow = true;
  key.shadow.mapSize.set(gfxCfg.shadow, gfxCfg.shadow); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.04;
  Object.assign(key.shadow.camera, { left: -(HW + 6), right: HW + 6, top: 42, bottom: -42, near: 8, far: 130 });
  scene.add(key, key.target);
  const lA = new THREE.PointLight(CA, 2, 20, 1.6); lA.position.set(0, 5, GY - 3); scene.add(lA);
  const lB = new THREE.PointLight(CB, 2, 20, 1.6); lB.position.set(0, 5, -GY + 3); scene.add(lB);
  // Keep the light count fixed so the first catch doesn't compile another set of arena shaders.
  const carrierLight = new THREE.PointLight(CA, 0, 9.5, 1.5); scene.add(carrierLight);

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
        float d = sdBox(p, vec2(${(HW + 1).toFixed(2)}, 44.0)) - 3.0;
        vec3 team = mix(uCB, uCA, smoothstep(-0.5, 0.5, clamp(p.y / 50.0, -1.0, 1.0)));
        vec2 gp = p / 5.0; vec2 gl = abs(fract(gp - 0.5) - 0.5) / max(fwidth(gp), vec2(1e-4));
        float grid = 1.0 - clamp(min(gl.x, gl.y) / 1.5, 0.0, 1.0);
        float rp = d / 6.0; float rl = abs(fract(rp - 0.5) - 0.5) / max(fwidth(rp), 1e-4);
        float ring = (1.0 - clamp(rl / 2.2, 0.0, 1.0)) * step(0.0, d);
        float fade = exp(-max(d, 0.0) * 0.011);
        float pulse = 0.8;
        vec3 col = uBase;
        col += team * exp(-max(d, 0.0) * 0.12) * (0.02 - uDk * 0.014);
        float lines = clamp(grid * 0.2 * fade + ring * pulse * fade * 0.8, 0.0, 1.0);
        col = mix(col, team * (1.0 - uDk * 0.7), lines);
        float w = exp(-sq((d - uWave * 60.0) / 3.5)) * (1.0 - clamp(uWave, 0.0, 1.0)) * step(uWave, 1.0);
        col += uWaveC * w * (1.2 + uDk);
        float dist = length(vW - cameraPosition); col = mix(col, uFog, 1.0 - exp(-uFogD * uFogD * dist * dist));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), groundMat); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.06; scene.add(ground);

  // stands: chunky tiered terraces down both long sides, packed with a cheering crowd
  const envGroup = new THREE.Group(); scene.add(envGroup); // hidden while the floor mirror renders, so the crowd isn't drawn twice
  const crowd = createCrowd(envGroup, { CA, CB, VIO }, SHIFT);

  // dark glass pylons ringed with a thin line of team light (instanced: 3 draw calls instead of 36), and the identity discs drifting in the sky
  const discs = [];
  { const pyl = new RoundedBoxGeometry(1.8, 1, 1.8, 2, 0.2), bandGeo = new RoundedBoxGeometry(1.95, 0.16, 1.95, 2, 0.06), capGeo = new RoundedBoxGeometry(2.0, 0.22, 2.0, 2, 0.08), pm = solid(0xe9eef9, 0x2a3a62, { roughness: 0.26, metalness: 0.8 });
    const zs = [-58, -36, -12, 12, 36, 58], Np = zs.length * 2;
    const bodies = new THREE.InstancedMesh(pyl, pm, Np);
    const bands = new THREE.InstancedMesh(bandGeo, tint(0xffffff, 1.7, 1.5), Np);
    const caps = new THREE.InstancedMesh(capGeo, tint(0xffffff, 1.5, 1.7), Np);
    const dm = new THREE.Matrix4(), dq = new THREE.Quaternion(), dp = new THREE.Vector3(), ds = new THREE.Vector3(), dc = new THREE.Color();
    let idx = 0;
    for (const s of [-1, 1]) for (const z of zs) {
      const hex = z < -6 ? CB : z > 6 ? CA : VIO, h = 24 + ((z * 7 + s * 3) % 5 + 5) % 5 * 2.2, x = s * (56 + SHIFT);
      dc.setHex(hex);
      ds.set(1, h, 1); dp.set(x, h / 2, z); dm.compose(dp, dq, ds); bodies.setMatrixAt(idx, dm);
      ds.set(1, 1, 1); dp.set(x, h * 0.72, z); dm.compose(dp, dq, ds); bands.setMatrixAt(idx, dm); bands.setColorAt(idx, dc);
      dp.set(x, h + 0.11, z); dm.compose(dp, dq, ds); caps.setMatrixAt(idx, dm); caps.setColorAt(idx, dc);
      idx++;
    }
    bodies.instanceMatrix.needsUpdate = bands.instanceMatrix.needsUpdate = caps.instanceMatrix.needsUpdate = true;
    bands.instanceColor.needsUpdate = caps.instanceColor.needsUpdate = true;
    envGroup.add(bodies, bands, caps);
    for (let i = 0; i < 6; i++) { // Tron identity discs drifting in the sky (inside envGroup so floor mirror skips them!)
      const hex = [CA, CB, VIO][i % 3], r = 6 + (i % 3) * 2.5, g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.7, 36), solid(0x1b2440, 0x2a3a62, { roughness: 0.28, metalness: 0.75 })));
      const rimG = new THREE.TorusGeometry(r, 0.14, 8, 48).rotateX(Math.PI / 2);
      const innerG = new THREE.TorusGeometry(r * 0.55, 0.08, 8, 36).rotateX(Math.PI / 2).translate(0, 0.36, 0);
      g.add(new THREE.Mesh(mergeGeometries([rimG, innerG]), tint(hex, 1.7, 1.4)));
      g.position.set((i % 2 ? 1 : -1) * (78 + (i % 3) * 10), 22 + (i % 3) * 9, -70 + i * 28); g.userData = { ph: i * 1.3, sp: 0.25 + (i % 3) * 0.1 }; envGroup.add(g); discs.push(g);
    }
  }

  { // soft towers on the horizon (inside envGroup so floor mirror skips them!)
    const N = 70, box = new THREE.BoxGeometry(1, 1, 1), towers = new THREE.InstancedMesh(box, solid(0xdde4f4, 0x04070f, { roughness: 0.5 }), N);
    const strips = new THREE.InstancedMesh(box, tint(0xffffff, 1, 0.55), N);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + rnd() * 0.05, r = 150 + rnd() * 90, h = 14 + rnd() * rnd() * 90, w = 5 + rnd() * 9;
      p.set(Math.cos(a) * r, h / 2 - 0.5, Math.sin(a) * r * 1.25); s.set(w, h, w); m.compose(p, q, s); towers.setMatrixAt(i, m);
      p.y = h * 0.55; s.set(w * 0.16, h * 0.92, w * 1.04); m.compose(p, q, s); strips.setMatrixAt(i, m);
      strips.setColorAt(i, col.setHex([CA, CB, VIO, 0xffffff][i % 4]).multiplyScalar(1.5));
    }
    envGroup.add(towers, strips);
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
  // Smooth mid-court rail tint (avoids harsh >1.5 white bloom-cliff pulsing on either side of half court as the camera pans!)
  const sideColor = (k = 1.05) => (x, y) => { const c = new THREE.Color(), t = clamp(y / 36, -1, 1); c.setHex(CB).lerp(tmpC.setHex(0x88a8e6), clamp((t + 1) / 0.5, 0, 1)); if (t > 0) c.lerp(tmpC.setHex(CA), clamp((t - 0.35) / 0.4, 0, 1)); return c.multiplyScalar(k); };

  // ------------------------------------------------------------ floor: painted lines + a mirror under it (dynamically repaints per bespoke map!)
  const PPM = 30, FW = Math.round(XW * PPM), FH = 2490, fx = (x) => (x + HW + 1) * PPM, fy = (y) => (y + 41.5) * PPM;
  const floorCanvas = document.createElement('canvas'); floorCanvas.width = FW; floorCanvas.height = FH;
  const glowCanvas = document.createElement('canvas'); glowCanvas.width = FW; glowCanvas.height = FH;
  const floorTex = new THREE.CanvasTexture(floorCanvas); floorTex.flipY = false; floorTex.colorSpace = THREE.SRGBColorSpace; floorTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const glowTexF = new THREE.CanvasTexture(glowCanvas); glowTexF.flipY = false; glowTexF.colorSpace = THREE.SRGBColorSpace; glowTexF.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const paintFloorTextures = () => {
    const lanes = sim.LANES || [], hasTun = sim.CFG.tunnels !== false, gw = sim.GW;
    // Day texture
    const g = floorCanvas.getContext('2d');
    g.fillStyle = '#f6f9fe'; g.fillRect(0, 0, FW, FH);
    for (const [from, to, col] of [[0, 28 * PPM, '255,138,31'], [FH, FH - 28 * PPM, '25,227,255']]) {
      const gr = g.createLinearGradient(0, from, 0, to); gr.addColorStop(0, `rgba(${col},.08)`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(0, Math.min(from, to), FW, 28 * PPM);
    }
    g.lineWidth = 1; for (let x = -Math.floor(HW / 2) * 2; x <= HW; x += 2) { g.strokeStyle = x % 8 ? 'rgba(120,140,190,.16)' : 'rgba(120,140,190,.32)'; g.beginPath(); g.moveTo(fx(x), 0); g.lineTo(fx(x), FH); g.stroke(); }
    for (let y = -40; y <= 40; y += 2) { g.strokeStyle = y % 8 ? 'rgba(120,140,190,.16)' : 'rgba(120,140,190,.32)'; g.beginPath(); g.moveTo(0, fy(y)); g.lineTo(FW, fy(y)); g.stroke(); }
    g.strokeStyle = 'rgba(90,120,190,.7)'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, fy(0)); g.lineTo(FW, fy(0)); g.stroke(); g.beginPath(); g.arc(fx(0), fy(0), 4.5 * PPM, 0, 7); g.stroke();
    g.fillStyle = 'rgba(90,120,190,.7)'; g.beginPath(); g.arc(fx(0), fy(0), 7, 0, 7); g.fill();
    for (const s of [-1, 1]) {
      const col = s < 0 ? '255,138,31' : '25,227,255', by = s * BUBBLE_Y;
      g.fillStyle = `rgba(${col},.05)`; g.beginPath(); g.arc(fx(0), fy(by), BUBBLE * PPM, 0, 7); g.fill();
      g.setLineDash([22, 16]); g.strokeStyle = `rgba(${col},.85)`; g.lineWidth = 5; g.beginPath(); g.arc(fx(0), fy(by), BUBBLE * PPM, 0, 7); g.stroke(); g.setLineDash([]);
      g.strokeStyle = `rgba(${col},1)`; g.lineWidth = 9; g.beginPath(); g.moveTo(fx(-gw), fy(s * GY)); g.lineTo(fx(gw), fy(s * GY)); g.stroke();
    }
    for (const L of lanes) {
      g.fillStyle = 'rgba(80,120,220,.10)'; g.fillRect(fx(L.x0), fy(L.y0), (L.x1 - L.x0) * PPM, (L.y1 - L.y0) * PPM);
      g.strokeStyle = 'rgba(70,110,210,.75)'; g.lineWidth = 4; g.setLineDash([24, 18]); for (const x of [L.x0, L.x1]) { g.beginPath(); g.moveTo(fx(x), fy(L.y0)); g.lineTo(fx(x), fy(L.y1)); g.stroke(); } g.setLineDash([]);
      const cxL = (L.x0 + L.x1) * 0.5, span = L.x1 - L.x0, xs = span > 6.5 ? [cxL - 1.8, cxL, cxL + 1.8] : [cxL - 1.1, cxL + 1.1];
      g.fillStyle = 'rgba(70,110,210,.5)';
      for (let y = L.y0 + 2; y < L.y1 - 1; y += 2.6) for (const x of xs) { const px = fx(x), py = fy(y); g.beginPath(); g.moveTo(px - 12, py - L.dir * 8); g.lineTo(px, py + L.dir * 8); g.lineTo(px + 12, py - L.dir * 8); g.lineTo(px, py - L.dir * 2); g.closePath(); g.fill(); }
    }
    if (hasTun) for (const s of [-1, 1]) {
      const x0 = s > 0 ? TW.in + TW.thick : -TW.out, w = TW.out - TW.in - TW.thick;
      g.fillStyle = '#d6e0f2'; g.fillRect(fx(x0), fy(-TW.half), w * PPM, TW.half * 2 * PPM);
      g.fillStyle = 'rgba(80,115,190,.3)'; for (let y = -TW.half + 0.8; y < TW.half; y += 1.6) for (const x of [x0 + w * 0.32, x0 + w * 0.68]) g.fillRect(fx(x) - 5, fy(y) - 5, 10, 10);
    }
    floorTex.needsUpdate = true;
    // Night emissive texture
    const ng = glowCanvas.getContext('2d');
    ng.fillStyle = '#000'; ng.fillRect(0, 0, FW, FH); ng.lineJoin = 'round';
    const R = 1.3 * PPM, hw = R * 0.866;
    ng.strokeStyle = 'rgba(40,150,200,.36)'; ng.lineWidth = 1.6; ng.beginPath();
    for (let col = -1; col * 1.5 * R < FW + R; col++) for (let row = -1; row * 2 * hw < FH + 2 * hw; row++) {
      const cx = col * 1.5 * R, cy = row * 2 * hw + (col & 1 ? hw : 0);
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R; k ? ng.lineTo(x, y) : ng.moveTo(x, y); }
      ng.closePath();
    }
    ng.stroke();
    ng.save(); ng.shadowColor = 'rgba(70,210,255,.55)'; ng.shadowBlur = 6;
    ng.strokeStyle = 'rgba(105,220,255,.78)'; ng.lineWidth = 4.5; ng.beginPath(); ng.moveTo(0, fy(0)); ng.lineTo(FW, fy(0)); ng.stroke(); ng.beginPath(); ng.arc(fx(0), fy(0), 4.5 * PPM, 0, 7); ng.stroke();
    ng.restore();
    for (const s of [-1, 1]) {
      const col = s < 0 ? '255,138,31' : '25,227,255', by = s * BUBBLE_Y;
      ng.setLineDash([22, 16]); ng.strokeStyle = `rgba(${col},.9)`; ng.lineWidth = 3; ng.beginPath(); ng.arc(fx(0), fy(by), BUBBLE * PPM, 0, 7); ng.stroke(); ng.setLineDash([]);
      ng.strokeStyle = `rgba(${col},1)`; ng.lineWidth = 5; ng.beginPath(); ng.moveTo(fx(-gw), fy(s * GY)); ng.lineTo(fx(gw), fy(s * GY)); ng.stroke();
    }
    for (const L of lanes) {
      ng.strokeStyle = 'rgba(143,123,255,.85)'; ng.lineWidth = 2.5; ng.setLineDash([24, 18]); for (const x of [L.x0, L.x1]) { ng.beginPath(); ng.moveTo(fx(x), fy(L.y0)); ng.lineTo(fx(x), fy(L.y1)); ng.stroke(); } ng.setLineDash([]);
      const cxL = (L.x0 + L.x1) * 0.5, span = L.x1 - L.x0, xs = span > 6.5 ? [cxL - 1.8, cxL, cxL + 1.8] : [cxL - 1.1, cxL + 1.1];
      ng.strokeStyle = 'rgba(143,123,255,.75)'; ng.lineWidth = 2.2;
      for (let y = L.y0 + 2; y < L.y1 - 1; y += 2.6) for (const x of xs) { const px = fx(x), py = fy(y); ng.beginPath(); ng.moveTo(px - 12, py - L.dir * 8); ng.lineTo(px, py + L.dir * 8); ng.lineTo(px + 12, py - L.dir * 8); ng.stroke(); }
    }
    if (hasTun) for (const s of [-1, 1]) {
      const x0 = s > 0 ? TW.in + TW.thick : -TW.out, w = TW.out - TW.in - TW.thick; ng.strokeStyle = 'rgba(143,123,255,.7)'; ng.lineWidth = 2; ng.strokeRect(fx(x0) + 3, fy(-TW.half) + 3, w * PPM - 6, TW.half * 2 * PPM - 6);
    }
    glowTexF.needsUpdate = true;
  };
  paintFloorTextures();
  const floorGeo = flat(outPts);
  { const p = floorGeo.attributes.position, uv = floorGeo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + HW + 1) / XW, (p.getZ(i) + 41.5) / 83); }
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, color: 0xffffff, roughness: gfxCfg.mirrorOn ? 0.4 : 0.26, metalness: gfxCfg.mirrorOn ? 0 : 0.22, envMap: tronEnv, envMapIntensity: gfxCfg.mirrorOn ? 0 : 0.75, transparent: gfxCfg.mirrorOn, opacity: gfxCfg.mirrorOn ? 0.8 : 1, emissive: 0xffffff, emissiveMap: glowTexF, emissiveIntensity: 0 });
  const floor = new THREE.Mesh(floorGeo, floorMat); floor.position.y = 0.01; floor.receiveShadow = true; floor.renderOrder = -6; scene.add(floor);
  const mirror = new Reflector(new THREE.ShapeGeometry(shapeOf(outPts)), { textureWidth: 768, textureHeight: 768, color: 0xa8b0c4, clipBias: 0.003, multisample: 0 }); mirror.rotation.x = -Math.PI / 2; mirror.position.y = 0.005; mirror.visible = gfxCfg.mirrorOn; mirror.renderOrder = -7; scene.add(mirror);
  const finishes = {
    matte: { roughness: .94, metalness: 0, light: .12, reflection: 0 },
    satin: { roughness: .62, metalness: .06, light: .32, reflection: .23 },
    glass: { roughness: .4, metalness: .12, light: .6, reflection: 1 },
  };
  let surface = 'matte';
  try {
    const saved = trial.get('floor') || localStorage.getItem('ll-floor');
    if (Object.hasOwn(finishes, saved)) surface = saved;
  } catch (error) { console.warn('Could not read floor preference', error); }
  const floorOpacity = () => gfxCfg.mirrorOn ? 1 - (1 - mood.fop) * finishes[surface].reflection : 1;
  function applyFloor() {
    const f = finishes[surface];
    mirror.visible = gfxCfg.mirrorOn && f.reflection > 0;
    floorMat.transparent = mirror.visible;
    floorMat.opacity = floorOpacity();
    floorMat.roughness = f.roughness;
    floorMat.metalness = f.metalness;
    floorMat.envMapIntensity = f.light;
    floorMat.needsUpdate = true;
  }
  applyFloor();
  {
    const draw = mirror.onBeforeRender;
    const savedVis = [];
    mirror.onBeforeRender = function (...a) {
      if (!gfxCfg.mirrorOn) return;
      savedVis.length = 0;
      for (let i = 0; i < mirrorHide.length; i++) { const o = mirrorHide[i]; savedVis.push(o.visible); o.visible = false; }
      for (let i = 0; i < blockMirrorHide.length; i++) blockMirrorHide[i].visible = false;
      for (let i = 0; i < fieldMirrorHide.length; i++) fieldMirrorHide[i].visible = false;
      for (let i = 0; i < goalMirrorHide.length; i++) goalMirrorHide[i].visible = false;
      for (let i = 0; i < heroes.length; i++) {
        const H = heroes[i];
        H._rV = H.ring.visible; H._sV = H.shadow.visible; H.ring.visible = false; H.shadow.visible = false;
        if (H.marker) { H._mV = H.marker.visible; H.marker.visible = false; }
        if (H.chev) { H._cV = H.chev.visible; H.chev.visible = false; }
        if (H.cdArc) { H._cdV = H.cdArc.visible; H.cdArc.visible = false; }
        if (H.cdFlash) { H._cfV = H.cdFlash.visible; H.cdFlash.visible = false; }
        if (H.turboGrp) { H._tV = H.turboGrp.visible; H.turboGrp.visible = false; }
      }
      // The main render has already updated these transforms; only the reflection camera changes.
      const autoWorld = scene.matrixWorldAutoUpdate;
      scene.matrixWorldAutoUpdate = false;
      try { draw.apply(this, a); } finally {
        scene.matrixWorldAutoUpdate = autoWorld;
        for (let i = 0; i < mirrorHide.length; i++) mirrorHide[i].visible = savedVis[i];
        for (let i = 0; i < blockMirrorHide.length; i++) blockMirrorHide[i].visible = true;
        for (let i = 0; i < fieldMirrorHide.length; i++) fieldMirrorHide[i].visible = true;
        for (let i = 0; i < goalMirrorHide.length; i++) goalMirrorHide[i].visible = true;
        for (let i = 0; i < heroes.length; i++) {
          const H = heroes[i]; H.ring.visible = H._rV; H.shadow.visible = H._sV;
          if (H.marker) H.marker.visible = H._mV;
          if (H.chev) H.chev.visible = H._cV;
          if (H.cdArc) H.cdArc.visible = H._cdV;
          if (H.cdFlash) H.cdFlash.visible = H._cfV;
          if (H.turboGrp) H.turboGrp.visible = H._tV;
        }
      }
    };
  }
  mirrorHide.push(envGroup, sky, ground);

  // ------------------------------------------------------------ outer wall: a tall glass enclosure (Tron arena): low solid skirt, clear glass, dark pillars with a line of team light, a top beam and a faint glass roof
  // everything tall fades away near the camera so the near wall never blocks the view
  const skirtMat = solid(0xf1f4fb, 0x33466f, { roughness: 0.26, metalness: 0.8, side: THREE.DoubleSide });
  const beamMat = solid(0xdfe6f5, 0x3a4d7a, { roughness: 0.24, metalness: 0.85, side: THREE.DoubleSide });
  const railMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
  // a wall piece fades out when it sits between the camera and the action (nearer than the point the camera follows), so it tears away smoothly instead of blocking the field
  const seeU = { uOn: { value: 0 }, uFoc: { value: new THREE.Vector2() }, uHF: { value: new THREE.Vector2(0, -1) } };
  // measured along the ground (so a wall's height never matters): anything more than a few metres nearer the camera than the followed point is gone, not half-there
  const SEE_GLSL = 'uniform float uOn; uniform vec2 uFoc; uniform vec2 uHF; float seeBehind(vec3 w){ return mix(1.0, smoothstep(-8.0, -3.5, dot(w.xz - uFoc, uHF)), uOn); } float seeFade(vec3 w){ return seeBehind(w) * mix(1.0, smoothstep(6.0, 15.0, distance(w.xz, uFoc)), uOn); }'; // seeFade also clears the walls that stand beside the hero (side walls, pillars); seeBehind only the ones between camera and hero
  const NEAR_GLSL = SEE_GLSL + ' float nearFade(vec3 w, float a, float b){ return smoothstep(a, b, distance(w, cameraPosition)) * seeFade(w); }';
  const wallU = { uT: groundU.uT, uDk: groundU.uDk, uH: { value: WALL_H }, ...seeU };
  const tearAway = (mat, low) => { mat.transparent = true; mat.depthWrite = false; mat.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, seeU); sh.vertexShader = 'varying vec3 vWf;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWf = (modelMatrix * vec4(transformed, 1.0)).xyz;'); sh.fragmentShader = 'varying vec3 vWf;\n' + SEE_GLSL + '\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor.a *= ' + (low ? 'seeBehind' : 'seeFade') + '(vWf); if (gl_FragColor.a < 0.01) discard;'); }; return mat; };
  tearAway(skirtMat, true); tearAway(beamMat); tearAway(railMat);
  const glassWallMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, uniforms: wallU,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; uniform float uT, uDk, uH; ${NEAR_GLSL}
      float sq(float x){ return x * x; }
      void main(){
        float s = (vW.x + vW.z) * 0.5;
        float band = exp(-sq((fract(s * 0.06 + vW.y * 0.015 - uT * 0.012) - 0.5) * 6.0));
        float top = smoothstep(uH - 3.0, uH, vW.y), low = 1.0 - smoothstep(1.0, 3.2, vW.y);
        vec3 col = mix(vec3(0.62, 0.82, 1.0), vec3(0.8, 0.62, 1.0), top);
        float a = (0.035 + band * 0.07 + top * 0.07 + low * 0.05) * nearFade(vW, 9.0, 24.0) * (1.0 - uDk * 0.25);
        gl_FragColor = vec4(col, a);
      }`,
  });
  const roofMat2 = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, uniforms: wallU,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; uniform float uT, uDk; ${NEAR_GLSL}
      void main(){
        vec2 q = vW.xz * 0.16;
        vec3 v = vec3(q.y, q.x * 0.866 + q.y * 0.5, -q.x * 0.866 + q.y * 0.5), dd = 0.5 - abs(fract(v) - 0.5), fv = fwidth(v) * 1.2 + 0.004;
        vec3 ln = 1.0 - smoothstep(vec3(0.0), fv, dd); float lat = max(ln.x, max(ln.y, ln.z));
        float a = (0.006 + lat * 0.035) * nearFade(vW, 10.0, 26.0);
        gl_FragColor = vec4(mix(vec3(0.6, 0.8, 1.0), vec3(0.8, 0.6, 1.0), 0.5), a);
      }`,
  });
  const roof2 = new THREE.Mesh(flat(outPts), roofMat2); roof2.position.y = WALL_H; roof2.renderOrder = -1; scene.add(roof2); mirrorHide.push(roof2);
  const pillarMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, uniforms: wallU,
    vertexShader: 'attribute vec4 aC; varying vec3 vW; varying vec4 vC; void main(){ vC = aC; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; varying vec4 vC; uniform float uDk; ${NEAR_GLSL}
      void main(){
        vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); float lit = 0.5 + 0.5 * abs(n.y) * 0.6 + 0.35 * abs(n.x);
        vec3 body = mix(vec3(0.82, 0.86, 0.94), vec3(0.035, 0.05, 0.1), uDk) * lit;
        vec3 col = mix(body, vC.rgb, vC.a);
        float a = nearFade(vW, 11.0, 24.0);
        if (a < 0.02) discard;
        gl_FragColor = vec4(col, a);
      }`,
  });
  { // pillars every ~7 m along the outline, each with a thin neon strip on its inner face
    const P = [], C = [], I = [], sc = sideColor(1.5);
    const box = (cx, cy, cz, sx, sy, sz, ang, col, em) => {
      const ca = Math.cos(ang), sa = Math.sin(ang), b = P.length / 3;
      for (const [x, y, z] of [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]) { const lx = x * sx / 2, lz = z * sz / 2; P.push(cx + lx * ca + lz * sa, cy + y * sy / 2, cz - lx * sa + lz * ca); C.push(col.r, col.g, col.b, em); }
      for (const f of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]]) I.push(b + f[0], b + f[1], b + f[2], b + f[0], b + f[2], b + f[3]);
    };
    const nOut = outPts.length, placed = [];
    for (let i = 0; i < nOut; i++) {
      const [ax, ay] = outPts[i], [bx, by] = outPts[(i + 1) % nOut], len = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(len / 7)), ex = (bx - ax) / len, ey = (by - ay) / len, ang = Math.atan2(ey, ex);
      let nx = -ey, nz = ex; if (nx * -ax + nz * -ay < 0) { nx = -nx; nz = -nz; } // face the arena centre
      for (let k = 0; k < n; k++) {
        const x = ax + ex * len * k / n, z = ay + ey * len * k / n, col = sc(x, z), white = new THREE.Color(0xffffff);
        if (placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 5)) continue; // short jogs in the outline don't get a crowd of pillars
        placed.push([x, z]);
        box(x, WALL_H / 2, z, 0.55, WALL_H, 0.55, -ang, white, 0);
        box(x + nx * 0.29, WALL_H / 2 + 0.2, z + nz * 0.29, 0.07, WALL_H - 1.2, 0.05, -ang, col, 1);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I);
    const pm = new THREE.Mesh(g, pillarMat); pm.renderOrder = -2; scene.add(pm);
  }
  {
    const wSkirt = new THREE.Mesh(ribbon(outPts, 0, 1.0), skirtMat); wSkirt.renderOrder = -4;
    const wGlass = new THREE.Mesh(ribbon(outPts, 1.0, WALL_H), glassWallMat); wGlass.renderOrder = -3;
    const wRail0 = new THREE.Mesh(ribbon(outPts, 0.92, 1.14, sideColor(1.02)), railMat); wRail0.renderOrder = -3;
    const wRail1 = new THREE.Mesh(ribbon(outPts, WALL_H - 0.18, WALL_H, sideColor(0.95)), railMat); wRail1.renderOrder = -3;
    const wBeam = new THREE.Mesh(ribbon(outPts, WALL_H - 0.75, WALL_H - 0.18), beamMat); wBeam.renderOrder = -3;
    scene.add(wGlass, wRail1, wBeam);
    if (finish) {
      const boards = finish.boards(outPts);
      for (const panel of boards.children) {
        tearAway(panel.material, true);
        panel.renderOrder = -4;
      }
      scene.add(boards);
    } else scene.add(wSkirt, wRail0);
  }

  // ------------------------------------------------------------ blocks (monoliths with a belt of team light)
  const blockGroup = new THREE.Group(); scene.add(blockGroup);
  const stone = solid(0xeef2fa, 0x2b3c66, { roughness: 0.3, metalness: 0.75, map: panelMap, emissive: 0x6a9bff, emissiveMap: panelGlow, emissiveIntensity: 0.5 });
  let blockList = null; const plinthMat = solid(0x6f82b4, 0x141c34, { roughness: 0.3, metalness: 0.9 });
  const veilMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const veil = (poly, sc, y0, y1, hex, k) => { // an open prism that glows at the bottom and fades to nothing at the top
    let cx = 0, cz = 0; for (const [x, z] of poly) { cx += x; cz += z; } cx /= poly.length; cz /= poly.length;
    const c = new THREE.Color(hex).multiplyScalar(k), pos = [], col = [], idx = [], n = poly.length;
    poly.forEach(([x, z]) => { const px = cx + (x - cx) * sc, pz = cz + (z - cz) * sc; pos.push(px, y0, pz, px, y1, pz); col.push(c.r, c.g, c.b, 0, 0, 0); });
    for (let i = 0; i < n; i++) { const a = i * 2, b = ((i + 1) % n) * 2; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
  };
  // each block keeps its collision footprint but is dressed as one of four dark-slab pillars: slab, frustum, crate stack or hex block (navy panels, a clean team-colour outline, a curtain of light aimed up from the top)
  const PIL_H = { slab: 2.5, frus: 2.3 }, PIL_PANEL = { [CA]: 0x123454, [CB]: 0x452814, [VIO]: 0x2c1f5c };
  const pilBase = (hex) => new THREE.MeshStandardMaterial({ color: PIL_PANEL[hex], roughness: 0.34, metalness: 0.55, envMap: tronEnv, envMapIntensity: 0.7, map: panelMap, emissive: hex, emissiveMap: panelGlow, emissiveIntensity: 0.55, transparent: true });
  const pilBases = new Map(), pilFades = [], objTmp = new THREE.Object3D(), vY = new THREE.Vector3(0, 1, 0);
  const pilShape = (b) => { // which pillar a footprint becomes (mirrored blocks match)
    const w = b.bb[2] - b.bb[0], d = b.bb[3] - b.bb[1], cz = Math.abs((b.bb[1] + b.bb[3]) / 2);
    if (b.team === 'm' && Math.abs(b.bb[0] + b.bb[2]) > 4 && cz < 3) return 'frus';
    if (Math.abs(w - d) < 0.3 && w > 2.5) return 'frus';
    return w * d > 5.5 ? (w > d + 0.5 ? 'slab' : 'frus') : 'slab';
  };
  const blockFrame = (b) => { // the real hitbox outline: centre, side lengths and turn (many obstacles are diamonds), so what you see is exactly what blocks you
    const p = b.poly, ex = p[1][0] - p[0][0], ey = p[1][1] - p[0][1], fx = p[2][0] - p[1][0], fy = p[2][1] - p[1][1];
    let th = Math.atan2((ey + p[2][1] - p[3][1]) / 2, (ex + p[2][0] - p[3][0]) / 2); const q = Math.round(th / (Math.PI / 4)) * (Math.PI / 4); if (Math.abs(th - q) < 0.09) th = q;
    return { cx: (p[0][0] + p[1][0] + p[2][0] + p[3][0]) / 4, cz: (p[0][1] + p[1][1] + p[2][1] + p[3][1]) / 4, w: (Math.hypot(ex, ey) + Math.hypot(p[2][0] - p[3][0], p[2][1] - p[3][1])) / 2, d: (Math.hypot(fx, fy) + Math.hypot(p[3][0] - p[0][0], p[3][1] - p[0][1])) / 2, rot: -th };
  };
  const framePoly = (f) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => [f.cx + Math.cos(-f.rot) * sx * f.w / 2 - Math.sin(-f.rot) * sz * f.d / 2, f.cz + Math.sin(-f.rot) * sx * f.w / 2 + Math.cos(-f.rot) * sz * f.d / 2]); // the same outline the pillar stands on, so the base, glow and pillar can never disagree
  const pilTiers = (kind, cx, cz, w, d, rot) => {
    const H = PIL_H[kind];
    return [{ k: 'box', cx, cz, w, d, y: 0.2, h: H, top: kind === 'frus' ? .85 : 1, rot }];
  };
  const tierRing = (t, up, grow = 1) => { // the corners of one tier's bottom or top outline, in the same turn the solid itself has
    const s = (up ? t.top : 1) * grow, pts = [], rot = t.rot || 0, y = t.y + (up ? t.h : 0);
    if (t.k === 'hex') for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; pts.push(new THREE.Vector3(Math.sin(a) * t.w * s / 1.732, y, Math.cos(a) * t.d * s / 2)); }
    else for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push(new THREE.Vector3(sx * t.w * s / 2, y, sz * t.d * s / 2));
    return pts.map((p) => { p.applyAxisAngle(vY, rot); p.x += t.cx; p.z += t.cz; return p; });
  };
  const tierBody = (t) => {
    let g;
    if (t.k === 'hex') { g = new THREE.CylinderGeometry(1, 1, t.h, 6); g.scale(t.w / 1.732, 1, t.d / 2); }
    else if (t.top === 1) g = new THREE.BoxGeometry(t.w, t.h, t.d);
    else { g = new THREE.CylinderGeometry(0.7071 * t.top, 0.7071, t.h, 4, 1, false, Math.PI / 4); g.scale(t.w, 1, t.d); }
    g.rotateY(t.rot || 0); g.translate(t.cx, t.y + t.h / 2, t.cz); return g;
  };
  const edgeSeg = (a, b, th) => { const L = a.distanceTo(b), g = new THREE.BoxGeometry(th, th, L + th); objTmp.position.copy(a).add(b).multiplyScalar(0.5); objTmp.lookAt(b); objTmp.updateMatrix(); g.applyMatrix4(objTmp.matrix); return g; };
  const blockKeep = new Set([plinthMat]);
  const buildBlocks = (list) => {
    disposeGroup(blockGroup, blockKeep); blockList = list; pilFades.length = 0; blockMirrorHide.length = 0;
    // Batch all static non-fading plinths (1 mesh) and team-colored halos/feet (1 mesh per team color) instead of 60 separate meshes
    const plinthGeos = [], haloByHex = new Map(), footByHex = new Map();
    for (const b of list) {
      const hex = b.team === 'o' ? CB : b.team === 'b' ? CA : VIO;
      const w = b.bb[2] - b.bb[0], d = b.bb[3] - b.bb[1], cx = (b.bb[0] + b.bb[2]) / 2, cz = (b.bb[1] + b.bb[3]) / 2, kind = pilShape(b), fr = blockFrame(b), fpoly = framePoly(fr), tiers = pilTiers(kind, fr.cx, fr.cz, fr.w, fr.d, fr.rot), topT = tiers[tiers.length - 1], H = topT.y + topT.h;
      if (finish) {
        const pylon = finish.pylon(tiers, b.team);
        const mats = pylon.children.map(mesh => {
          mesh.material.transparent = true;
          return [mesh.material, 0.2];
        });
        blockGroup.add(pylon);
        pilFades.push({ cx, cz, hw: w / 2, hd: d / 2, H, v: 1, mats });
        continue;
      }
      if (!pilBases.has(hex)) pilBases.set(hex, pilBase(hex));
      const bodyMat = pilBases.get(hex).clone(), lit = tint(hex, 2.2, 1.7), vm = veilMat.clone();
      const body = new THREE.Mesh(mergeGeometries(tiers.map(tierBody)), bodyMat); body.castShadow = body.receiveShadow = true; blockGroup.add(body);
      const segs = [];
      for (const t of tiers) {
        const lo = tierRing(t, false, 1.012), hi = tierRing(t, true, 1.012), n = lo.length;
        for (let i = 0; i < n; i++) segs.push(edgeSeg(lo[i], lo[(i + 1) % n], 0.07), edgeSeg(hi[i], hi[(i + 1) % n], 0.07), edgeSeg(lo[i], hi[i], 0.09));
      }
      blockGroup.add(new THREE.Mesh(mergeGeometries(segs), lit));
      const topRing = tierRing(topT, true).map((p) => [p.x, p.z]);
      const vMesh = new THREE.Mesh(veil(topRing, 0.93, H + 0.04, H + 2.4, hex, 0.6), vm);
      vMesh.renderOrder = 5; // always draw block light veils AFTER floor (-6) and outer arena walls (-4..-1)!
      blockGroup.add(vMesh); blockMirrorHide.push(vMesh);
      const hg = flat(fpoly, 1.12); hg.translate(0, 0.03, 0);
      if (!haloByHex.has(hex)) haloByHex.set(hex, []); haloByHex.get(hex).push(hg);
      plinthGeos.push(slab(fpoly, 1.04, 0.2, 0.05));
      const fg = slab(fpoly, 1.052, 0.03); fg.translate(0, 0.2, 0);
      if (!footByHex.has(hex)) footByHex.set(hex, []); footByHex.get(hex).push(fg);
      pilFades.push({ cx, cz, hw: w / 2, hd: d / 2, H, v: 1, mats: [[bodyMat, 0.25], [lit, 0.38], [vm, 0.2]] });
    }
    if (plinthGeos.length) {
      const pl = new THREE.Mesh(mergeGeometries(plinthGeos), plinthMat); pl.castShadow = pl.receiveShadow = true; blockGroup.add(pl);
    }
    for (const [hex, gs] of haloByHex) {
      const mat = addMat(hex, 0.16, 1.0); mat.userData = { l: 0.16, d: 0.035 }; haloMats.push(mat);
      const hm = new THREE.Mesh(mergeGeometries(gs), mat); hm.renderOrder = 2; blockGroup.add(hm); blockMirrorHide.push(hm);
    }
    for (const [hex, gs] of footByHex) blockGroup.add(new THREE.Mesh(mergeGeometries(gs), tint(hex, 1.9, 1.5)));
    renderer.shadowMap.needsUpdate = true; // re-bake static 2048 arena shadows once for the new map layout
  };
  buildBlocks(sim.BLK);

  // ------------------------------------------------------------ tunnels: walls, glass roofs (grouped so open-sideline maps hide them cleanly!)
  const tunnelGroup = new THREE.Group(); scene.add(tunnelGroup);
  const wallBase = solid(0xe3e9f6, 0x2b3c66, { roughness: 0.3, metalness: 0.75, map: panelMap, emissive: 0x6a9bff, emissiveMap: panelGlow, emissiveIntensity: 0.5 });
  const wallFades = [];
  for (const w of WALLS) {
    const [x0, y0, x1, y1] = w.bb, cx = (x0 + x1) / 2, cz = (y0 + y1) / 2, hw = (x1 - x0) / 2, hd = (y1 - y0) / 2;
    const wm = wallBase.clone(); wm.transparent = true;
    const tm = basic(VIO, 1.5); tm.transparent = true;
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 3.2, y1 - y0), wm); m.position.set(cx, 1.6, cz); m.castShadow = m.receiveShadow = true; tunnelGroup.add(m);
    const t = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 0.04, 0.1, y1 - y0 + 0.04), tm); t.position.set(cx, 3.25, cz); tunnelGroup.add(t);
    wallFades.push({ cx, cz, hw, hd, H: 3.3, v: 1, mats: [[wm, 0.22], [tm, 0.35]] });
  }
  const roofMat = tint(0xbcd0f4, 1, 0.4, { transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false });
  {
    const roofGeos = [], barGeos = [];
    for (const s of [-1, 1]) {
      const x0 = s > 0 ? TW.in + TW.thick : -TW.out, w = TW.out - TW.in - TW.thick, cx = x0 + w / 2;
      roofGeos.push(new THREE.PlaneGeometry(w, TW.half * 2).rotateX(-Math.PI / 2).translate(cx, ROOF_H, 0));
      for (const z of [-TW.half, TW.half]) barGeos.push(new THREE.BoxGeometry(w, 0.14, 0.14).translate(cx, ROOF_H, z));
      for (const x of [x0, x0 + w]) barGeos.push(new THREE.BoxGeometry(0.14, 0.14, TW.half * 2).translate(x, ROOF_H, 0));
    }
    const rMesh = new THREE.Mesh(mergeGeometries(roofGeos), roofMat);
    const bMesh = new THREE.Mesh(mergeGeometries(barGeos), basic(0x88b4ff, .95, { transparent: true, opacity: .5, depthWrite: false }));
    tunnelGroup.add(rMesh, bMesh);
    mirrorHide.push(rMesh);
  }
  tunnelGroup.visible = sim.CFG.tunnels !== false;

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
  // a force field is a pane of clear violet glass in a chunky dark frame: you see straight through it, with a faint triangle lattice, a slow sheen and a lit edge
  const fieldMat = (hex, along, half) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, uniforms: { ...fieldU, uView: { value: 1 }, uC: { value: new THREE.Color(hex) }, uAlong: { value: new THREE.Vector2(...along) }, uHalf: { value: new THREE.Vector2(...half) } },
    vertexShader: 'varying vec3 vW; varying vec2 vL; void main(){ vL = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; varying vec2 vL; uniform vec3 uC; uniform float uView; uniform vec2 uAlong, uHalf; ${FIELD_GLSL}
      void main(){
        vec2 q = vec2(dot(vW.xz, uAlong), vW.y) * 0.75;
        vec3 v = vec3(q.y, q.x * 0.866 + q.y * 0.5, -q.x * 0.866 + q.y * 0.5), dd = 0.5 - abs(fract(v) - 0.5), fv = fwidth(v) * 1.3 + 0.01;
        vec3 ln = 1.0 - smoothstep(vec3(0.0), fv, dd); float lat = max(ln.x, max(ln.y, ln.z));
        vec2 e2 = vec2(uHalf.x - abs(vL.x), uHalf.y - vL.y); float edge = exp(-min(e2.x, e2.y) * 5.0);
        float sheen = exp(-sq((fract(q.x * 0.35 + q.y * 0.2 - uT * 0.07) - 0.5) * 5.0));
        vec2 tc = touch(vW);
        vec3 tint = mix(uC, vec3(0.78, 0.42, 1.0), 0.6);
        float foot = exp(-vW.y * 2.2), fwY = max(fwidth(vW.y) * 1.5, 0.08), seat = exp(-vW.y / fwY * 0.6) * (0.08 / fwY); // energy-conserving anti-aliased base glow (no sub-pixel camera pulsing!)
        float a = 0.1 + sheen * 0.09 + lat * 0.24 + edge * 0.28 + foot * 0.28 + seat * 0.25 + tc.x * (0.3 + lat * 0.5) + tc.y * (0.75 + lat * 0.6);
        vec3 col = tint * (0.68 + lat * 0.8 + edge * 0.55 + foot * 0.65 + seat * 0.65) + vec3(1.0) * (tc.y * 0.45 + tc.x * 0.1 + seat * 0.16);
        gl_FragColor = vec4(col, clamp(a, 0.0, 0.92) * uView);
      }`,
  });
  // panes stand open at the bottom: the frame is an upside-down U and the glass runs straight into the floor (no bar on the ground)
  const uRing = (ox, oy, oc, ix, iy, ic, yb) => { const s = new THREE.Shape(); s.moveTo(-ox, yb); s.lineTo(-ox, oy - oc); s.lineTo(-ox + oc, oy); s.lineTo(ox - oc, oy); s.lineTo(ox, oy - oc); s.lineTo(ox, yb); s.lineTo(ix, yb); s.lineTo(ix, iy - ic); s.lineTo(ix - ic, iy); s.lineTo(-ix + ic, iy); s.lineTo(-ix, iy - ic); s.lineTo(-ix, yb); s.closePath(); return s; };
  const uGlass = (ix, iy, ic, yb) => { const s = new THREE.Shape(); s.moveTo(-ix, yb); s.lineTo(ix, yb); s.lineTo(ix, iy - ic); s.lineTo(ix - ic, iy); s.lineTo(-ix + ic, iy); s.lineTo(-ix, iy - ic); s.closePath(); return s; };
  const frameMetal = new THREE.MeshStandardMaterial({ color: 0x4a5e92, roughness: 0.24, metalness: 0.9, envMap: tronEnv, envMapIntensity: 1.3 });
  const poolMat = (hex) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { ...fieldU, uC: { value: new THREE.Color(hex) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform vec3 uC; uniform float uT; void main(){
      float d = abs(vUv.y - 0.5) * 4.4, ex = min(vUv.x, 1.0 - vUv.x), ay = abs(vUv.y - 0.5);
      // Energy-conserving screen-space anti-aliasing + smooth elliptical fade-to-zero so NO rectangular plane edges ever show!
      float fw = max(fwidth(d) * 1.8, 0.11);
      float rail = exp(-d / fw * 0.85) * (0.11 / fw);
      float spill = exp(-d * 1.45) * 0.34;
      float fadeY = smoothstep(0.50, 0.06, ay);
      float fadeX = smoothstep(0.0, 0.22, ex);
      float edgeMask = fadeX * fadeY * fadeY;
      vec3 c = uC * (rail * 0.88 * fadeX + spill * edgeMask) + vec3(1.0) * rail * 0.20 * fadeX;
      gl_FragColor = vec4(c, 1.0);
    }`,
  });
  const fieldGroup = new THREE.Group(); scene.add(fieldGroup);
  const fields = [];
  const fieldKeep = new Set([frameMetal]);
  const buildFields = () => {
    disposeGroup(fieldGroup, fieldKeep); fields.length = 0; fieldMirrorHide.length = 0;
    const list = sim.FIELDS || [...BARR, ...GATES];
    for (const f of list) {
      const { width: W, depth: dep, rail: ft, bevel, alongX } = f;
      const hex = !f.t ? VIO : f.t === 'o' ? CB : CA, h = 3.4, fc = 0.55, pane = new THREE.Group();
      const ix = W / 2 - ft, iy = h / 2 - ft, ic = fc * 0.6, yb = -h / 2;
      const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(uRing(W / 2, h / 2, fc, ix, iy, ic, yb), { depth: dep, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 }).translate(0, 0, -dep / 2), frameMetal); pane.add(frame);
      const lipS = uRing(ix + 0.05, iy + 0.05, ic + 0.04, ix - 0.01, iy - 0.01, ic, yb);
      const lipGeo = mergeGeometries([new THREE.ShapeGeometry(lipS).translate(0, 0, dep / 2 + 0.06), new THREE.ShapeGeometry(lipS).translate(0, 0, -dep / 2 - 0.06)]);
      pane.add(new THREE.Mesh(lipGeo, basic(hex, 1.5)));
      const glass = new THREE.Mesh(new THREE.ShapeGeometry(uGlass(ix, iy, ic, yb)), fieldMat(hex, alongX ? [1, 0] : [0, 1], [ix, iy])); glass.renderOrder = 4; pane.add(glass);
      pane.position.set(f.cx, h / 2, f.cy); pane.rotation.y = alongX ? 0 : Math.PI / 2; fieldGroup.add(pane);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.6, 4.4), poolMat(hex)); pool.rotation.x = -Math.PI / 2; pool.position.y = -h / 2 + 0.035; pool.renderOrder = 3; pane.add(pool); fieldMirrorHide.push(pool);
      fields.push({ bb: f.bb, pIn: new Map(), glass, side: f.key.startsWith('goalfield') ? Math.sign(f.cy) : 0 });
    }
  };
  buildFields();

  // ------------------------------------------------------------ goals: posts, crossbar, net, mouth glow, scoring beam
  const gridTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 3); return t; })();
  const beams = [], membranes = [], pulses = [];
  const wraps = ['orange', 'cyan'].map(team => createWrap('afterburn', tronEnv, team, matchDisc));
  const board = document.createElement('canvas'); board.width = 1024; board.height = 212;
  const boardTexture = new THREE.CanvasTexture(board); boardTexture.colorSpace = THREE.SRGBColorSpace; boardTexture.anisotropy = 8;
  let boardKey = '';
  const drawLintels = () => {
    const sa = sim.G.score.A, sb = sim.G.score.B, ck = Math.floor(sim.G.clock), key = sa + ':' + sb + ':' + ck;
    if (key === boardKey) return;
    paintBoard(board, sa, sb, Math.floor(ck / 60) + ':' + String(ck % 60).padStart(2, '0'), 'afterburn');
    boardTexture.needsUpdate = true;
    boardKey = key;
  };
  const goalMem = (hex, GW, MH) => new THREE.ShaderMaterial({
    // a goal is a dark open doorway: a deep void that darkens what is behind it, team light only on the rim and spiralling inward
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, uniforms: { ...fieldU, uC: { value: new THREE.Color(hex) }, uView: { value: 1 }, uFlash: { value: 0 }, uW: { value: GW }, uH: { value: MH } },
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform vec3 uC; uniform float uView, uFlash, uW, uH; ${FIELD_GLSL}
      void main(){
        vec2 q = (vUv - 0.5) * vec2(uW * 2.0, uH);
        float ex = min(vUv.x, 1.0 - vUv.x) * uW * 2.0, ey = min(vUv.y, 1.0 - vUv.y) * uH;
        float rim = exp(-min(ex, ey) * 6.0);
        float r = length(q * vec2(0.62, 1.0)), ang = atan(q.y, q.x);
        float swirl = 0.5 + 0.5 * sin(r * 5.0 - uT * 2.6 + ang * 2.0);
        float depth = smoothstep(0.0, 2.6, r);
        float core = (1.0 - depth) * (0.25 + 0.75 * swirl) * 0.35;
        vec2 tc = touch(vW);
        vec3 glow = uC * (rim * 1.1 + core + tc.x * 0.5 + tc.y * 1.2 + uFlash * (0.8 + rim)) + vec3(1.0) * (tc.y * 0.25 + uFlash * 0.5);
        float a = clamp(0.55 + rim * 0.2 + uFlash * 0.3, 0.0, 0.9);
        gl_FragColor = vec4(mix(vec3(0.0, 0.01, 0.03), vec3(0.0), 0.5) + glow, a * uView);
      }`,
  });
  // chevrons on the floor that flow toward the goal line from BOTH sides: this is the "open both ways" cue
  const laneMat = (hex, gy, GW) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { ...fieldU, uC: { value: new THREE.Color(hex) }, uGy: { value: gy }, uW: { value: GW } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; uniform vec3 uC; uniform float uGy, uW; ${FIELD_GLSL}
      void main(){
        float d = abs(vW.z - uGy), x = vW.x;
        float isBack = step(0.0, (vW.z - uGy) * uGy);
        float maxD = mix(5.0, 2.5, isBack);
        float inX = 1.0 - smoothstep(uW - 0.5, uW + 0.3, abs(x));
        float ph = fract((d - abs(x) * 0.5) * 0.5 + uT * 0.75);
        float band = smoothstep(0.0, 0.1, ph) * (1.0 - smoothstep(0.1, 0.26, ph));
        float fade = (1.0 - smoothstep(0.0, maxD, d)) * smoothstep(0.3, 1.0, d);
        float lineG = exp(-sq(d / 0.3));
        vec2 tc = touch(vec3(vW.x, 1.0, vW.z));
        float a = (band * fade * 0.85 + lineG * 1.0) * inX + tc.y * 0.5 * inX;
        gl_FragColor = vec4(uC * a * 1.0, 1.0);
      }`,
  });
  const goalGroup = new THREE.Group(); scene.add(goalGroup);
  const fadeSets = [], footMat = new THREE.MeshStandardMaterial({ color: 0x4a5e92, roughness: 0.28, metalness: 0.85, envMap: tronEnv });
  const MH = 3.95, PW = 1.2;
  const goalKeep = new Set([footMat, ...wraps.map(w => w.material)]);
  const buildGoals = () => {
    disposeGroup(goalGroup, goalKeep); fadeSets.length = 0; beams.length = 0; membranes.length = 0; pulses.length = 0; goalMirrorHide.length = 0;
    const allFootGeos = [];
    for (const s of [-1, 1]) {
      const hex = s < 0 ? CB : CA, gy = s * GY, GW = sim.GW, lit = tint(hex, 2.2, 1.7), cx = GW + PW / 2;
      const wrap = wraps[s < 0 ? 0 : 1], ringGeos = [];
      const boardFace = new THREE.MeshBasicMaterial({ map: boardTexture, toneMapped: false });
      addAfterburnFrame(goalGroup, wrap, boardFace, lit, GW, gy);
      const mats = [wrap.material, lit, boardFace];
      for (const m of mats) m.transparent = true;
      for (const x of [-cx, cx]) {
        allFootGeos.push(new RoundedBoxGeometry(1.5, 0.22, 1.6, 2, 0.08).translate(x, 0.11, gy));
        ringGeos.push(new THREE.RingGeometry(0.95, 1.05, 36).rotateX(-Math.PI / 2).translate(x, 0.06, gy));
      }
      const frMesh = new THREE.Mesh(mergeGeometries(ringGeos), addMat(hex, 0.7, 1.6)); goalGroup.add(frMesh); goalMirrorHide.push(frMesh);
      const mouth = new THREE.Mesh(new THREE.PlaneGeometry(GW * 2, MH), goalMem(hex, GW, MH)); mouth.position.set(0, MH / 2, gy); mouth.renderOrder = 5; goalGroup.add(mouth); membranes.push(mouth);
      const lane = new THREE.Mesh(new THREE.PlaneGeometry(GW * 2 + 2, 10.4).rotateX(-Math.PI / 2), laneMat(hex, gy, GW)); lane.position.set(0, 0.055, gy); lane.renderOrder = 4; goalGroup.add(lane); goalMirrorHide.push(lane);
      const pulseGeo = mergeGeometries([
        new THREE.BoxGeometry(GW * 2 - 0.1, 0.1, 0.1).translate(0, MH - 0.05, 0),
        new THREE.BoxGeometry(GW * 2 - 0.1, 0.1, 0.1).translate(0, 0.12, 0),
        new THREE.BoxGeometry(0.1, MH - 0.1, 0.1).translate(-GW + 0.05, MH / 2, 0),
        new THREE.BoxGeometry(0.1, MH - 0.1, 0.1).translate(GW - 0.05, MH / 2, 0),
      ]);
      for (const dir of [-1, 1]) for (const off of [0, 0.5]) {
        const m = addMat(hex, 0, 1.2), g = new THREE.Mesh(pulseGeo, m); g.userData = { dir, off, gy, m }; g.renderOrder = 5;
        goalGroup.add(g); pulses.push(g); goalMirrorHide.push(g);
      }
      const nm = new THREE.MeshBasicMaterial({ map: gridTex, color: new THREE.Color(hex).multiplyScalar(0.9), transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      const net = new THREE.Mesh(new THREE.BoxGeometry(GW * 2, MH, 2.2), nm); net.position.set(0, MH / 2, gy + s * 1.1); net.renderOrder = 4; goalGroup.add(net);
      fadeSets.push({ s, v: 1, lit, wrap, mats, mouth, net });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(GW * 0.95, GW * 1.15, 34, 28, 1, true), addMat(hex, 0, 1.6)); beam.position.set(0, 17, gy); beam.visible = false; beam.renderOrder = 6; goalGroup.add(beam); beams.push(beam);
    }
    const fm = new THREE.Mesh(mergeGeometries(allFootGeos), footMat); fm.castShadow = true; goalGroup.add(fm);
  };
  buildGoals();
  let lastMapVer = sim.mapVer || 0;
  const rebuildCourt = () => {
    lastMapVer = sim.mapVer || 0;
    tunnelGroup.visible = sim.CFG.tunnels !== false;
    paintFloorTextures();
    buildBlocks(sim.BLK);
    buildFields();
    buildGoals();
    inited = false; // re-apply dark/light tint to newly created goal/field materials immediately!
    renderer.shadowMap.needsUpdate = true;
  };

  // ------------------------------------------------------------ disc, trail, glow
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  const discG = new THREE.Group(); scene.add(discG);
  const stripPose = { point: new THREE.Vector3(), rotation: new THREE.Quaternion() };
  function carrierGrip() {
    discTilt.getWorldPosition(stripPose.point);
    discTilt.getWorldQuaternion(stripPose.rotation);
    return stripPose;
  }
  const discRingMat = basic(0x9aa7bd, 1.5), discTilt = makeDisc(tronEnv, discRingMat);
  discG.add(discTilt);
  const sbC = document.createElement('canvas'); sbC.width = 1024; sbC.height = 460; const sbX = sbC.getContext('2d'), sbTex = new THREE.CanvasTexture(sbC); sbTex.colorSpace = THREE.SRGBColorSpace; sbTex.anisotropy = 8; let sbKey = '';
  const sbMesh = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 3.82).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: sbTex, transparent: true, opacity: 0.84, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); sbMesh.position.y = 0.07; sbMesh.renderOrder = 3; scene.add(sbMesh); mirrorHide.push(sbMesh);
  const leagueMark = new Image();
  leagueMark.onload = () => { sbKey = ''; };
  leagueMark.onerror = () => console.warn('Could not load the VDL court mark');
  leagueMark.src = '/assets/brand/vdl.svg';
  const drawScoreboard = () => {
    const sc = sim.G.score, timed = sim.CFG?.matchMode === 'time' && !sim.MENU && !sim.TRAIN;
    const ck = timed ? Math.max(0, Math.ceil(sim.G.rem ?? 0)) : Math.floor(sim.G.clock);
    const clkStr = timed && sim.G.ot ? 'OT' : `${Math.floor(ck / 60)}:${String(ck % 60).padStart(2, '0')}`;
    const key = `${sc.A}:${sc.B}:${clkStr}`; if (key === sbKey) return; sbKey = key;
    const x = sbX; x.clearRect(0, 0, 1024, 460); x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '700 250px Fredoka, sans-serif'; x.shadowBlur = 34; x.shadowColor = '#12b8e6'; x.fillStyle = '#7fe6ff'; x.fillText(sc.A, 220, 152); x.shadowColor = '#ff8a1f'; x.fillStyle = '#ffc07a'; x.fillText(sc.B, 804, 152);
    x.shadowBlur = 0;
    if (leagueMark.naturalWidth) x.drawImage(leagueMark, 402, 94, 220, 116);
    else { x.fillStyle = '#9fb3d4'; x.fillRect(472, 150, 80, 12); }
    x.font = '700 112px Fredoka, sans-serif'; x.shadowBlur = 16; x.shadowColor = timed && sim.G.ot ? '#ff5a36' : '#5ea8ff'; x.fillStyle = timed && sim.G.ot ? '#ffd66b' : '#d2e2ff'; x.fillText(clkStr, 512, 362);
    sbTex.needsUpdate = true;
  };
  // (the goal shockwave is the screen-space shockPass further up)
  let spinY = 0, pSpin = 0, pSpinX = 0, pSpinZ = 0; const qWild = new THREE.Quaternion(), qFlat = new THREE.Quaternion(); const pEul = new THREE.Euler(), vDir = new THREE.Vector3(); const handV = new THREE.Vector3();
  // ---- goal party: when the disc scores it becomes a dance-club laser rig. Thin light beams shoot out of it across the arena and bounce off the walls and blocks, flipping colour on the beat
  let partyT = 0, partyTot = 5, partyFresh = false, partyFire = false, dropPend = false; const BORD = [0, 6, 3, 9], BAT = [0, 0.35, 1.1, 1.8]; // which rim beams exist, and when each one switches on after the drop
  const partyDur = 5, REPORT_LEN = 6, DROP = 1.6, BOOM_AT = 1.3, PB = 4, MAXB = 5, MAXSEG = PB * MAXB, BEAM_LEN = 190; // REPORT_LEN matches the sim's recap card time: the show runs under the card
  const rayWalls = []; // every vertical surface a beam can bounce off, with how tall it really is and how much light it throws back
  const buildRayWalls = () => {
    rayWalls.length = 0;
    const add = (poly, h, k) => { for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; rayWalls.push([a[0], a[1], b[0], b[1], h, k]); } };
    add(OUT, WALL_H, 0.96);
    if (CFG.tunnels) WALLS.forEach((w) => add(w.poly, 3.3, 0.94));
    sim.BLK.forEach((b) => add(b.poly, BLOCK_H + 0.2, 0.94));
    for (const f of sim.FIELDS) add(f.poly, 3.4, 0.6); // force-field glass: throws back less than metal
  };
  // nearest real surface along the ray: a wall edge (only if the beam is at or below the wall's top where it arrives), else null; beams sail over a monolith but not over a tunnel wall
  const castRay = (ox, oy, dx, dy, y, s) => {
    let best = 1e9, nx = 0, ny = 0, k = 1;
    for (const [ax, ay, bx, by, h, kk] of rayWalls) {
      const ex = bx - ax, ey = by - ay, den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue;
      const t = ((ax - ox) * ey - (ay - oy) * ex) / den, u = ((ax - ox) * dy - (ay - oy) * dx) / den;
      if (t > 0.02 && t < best && u >= 0 && u <= 1) { const yh = y + s * t; if (yh > h || yh < 0.05) continue; best = t; const l = Math.hypot(ex, ey) || 1; nx = -ey / l; ny = ex / l; k = kk; }
    }
    return [best, nx, ny, k];
  };
  // the tunnel roofs are real glass lids at ROOF_H over each side lane: a beam crossing that height inside a lane bounces off it
  const roofHit = (ox, oy, dx, dy, y, s) => {
    if (!CFG.tunnels || Math.abs(s) < 1e-4) return 1e9;
    const tt = (ROOF_H - y) / s; if (tt <= 0.01) return 1e9;
    const px = ox + dx * tt, pz = oy + dy * tt;
    for (const sg of [-1, 1]) { const x0 = sg > 0 ? TW.in + TW.thick : -TW.out, x1 = x0 + TW.out - TW.in - TW.thick; if (px >= x0 && px <= x1 && Math.abs(pz) <= TW.half) return tt; }
    return 1e9;
  };
  const rb = { aP: new Float32Array(MAXSEG * 12), aQ: new Float32Array(MAXSEG * 12), aC: new Float32Array(MAXSEG * 12), aBB: new Float32Array(MAXSEG * 8), aL: new Float32Array(MAXSEG * 8), aE: new Float32Array(MAXSEG * 4), aS: new Float32Array(MAXSEG * 4) };
  const rbIdx = new Uint16Array(MAXSEG * 6), rbGeo = new THREE.BufferGeometry();
  for (let s = 0; s < MAXSEG; s++) {
    for (let v = 0; v < 4; v++) { rb.aE[s * 4 + v] = v >> 1; rb.aS[s * 4 + v] = v & 1 ? 1 : -1; }
    rbIdx.set([s * 4, s * 4 + 1, s * 4 + 2, s * 4 + 1, s * 4 + 3, s * 4 + 2], s * 6);
  }
  rbGeo.setIndex(new THREE.BufferAttribute(rbIdx, 1));
  for (const [k, n] of [['aP', 3], ['aQ', 3], ['aC', 3], ['aBB', 2], ['aL', 2], ['aE', 1], ['aS', 1]]) rbGeo.setAttribute(k, new THREE.BufferAttribute(rb[k], n));
  rbGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXSEG * 12), 3));
  const rayMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { uAsp: { value: 1 }, uW: { value: 0.34 }, uT: { value: 0 } },
    vertexShader: `attribute vec3 aP; attribute vec3 aQ; attribute vec3 aC; attribute vec2 aBB; attribute vec2 aL; attribute float aE; attribute float aS; uniform float uAsp; uniform float uW;
      varying float vS; varying vec3 vC; varying float vB; varying float vL;
      void main(){
        vec4 cp = projectionMatrix * viewMatrix * vec4(aP, 1.0), cq = projectionMatrix * viewMatrix * vec4(aQ, 1.0);
        vec2 d = (cq.xy / max(cq.w, 0.01) - cp.xy / max(cp.w, 0.01)) * vec2(uAsp, 1.0); float l = length(d); d = l > 1e-5 ? d / l : vec2(1.0, 0.0);
        vec2 n = vec2(-d.y, d.x), off = (n * aS + d * (aE * 2.0 - 1.0) * 0.9) * uW * projectionMatrix[1][1] / vec2(uAsp, 1.0); // a fixed width in metres, so a beam is thick near the camera and thins into the distance
        vec4 c = aE > 0.5 ? cq : cp; c.xy += off; vS = aS; vC = aC; vB = mix(aBB.x, aBB.y, aE); vL = mix(aL.x, aL.y, aE); gl_Position = c;
      }`,
    fragmentShader: 'uniform float uT; varying float vS; varying vec3 vC; varying float vB; varying float vL; void main(){ float a = abs(vS), core = exp(-a * a * 70.0), body = exp(-a * a * 9.0), haze = exp(-a * 2.4) * 0.16, dust = 0.84 + 0.16 * sin(vL * 1.9 - uT * 16.0) * sin(vL * 0.55 + uT * 5.0), edge = 1.0 - smoothstep(0.86, 1.0, a); vec3 hot = mix(vC, vec3(1.0), 0.8); gl_FragColor = vec4(min((vC * (body * 1.5 + haze) + hot * core * 1.7) * vB * dust * edge, vec3(12.0)), 1.0); }',
  });
  const rayMesh = new THREE.Mesh(rbGeo, rayMat); rayMesh.frustumCulled = false; rayMesh.visible = false; rayMesh.renderOrder = 7; scene.add(rayMesh);
  const haze = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false })); haze.visible = false; haze.position.y = 0.12; haze.renderOrder = 5; scene.add(haze);
  const pTmp = new THREE.Color();
  const discHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.22 })); discHalo.scale.setScalar(1.4); discHalo.renderOrder = 6; discG.add(discHalo);
  const discShadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), new THREE.MeshBasicMaterial({ color: 0x1d2433, transparent: true, opacity: 0.3, depthWrite: false })); discShadow.rotation.x = -Math.PI / 2; discShadow.position.y = 0.03; scene.add(discShadow); mirrorHide.push(discShadow);
  const TRAIL = 18, trailPos = new Float32Array(TRAIL * 2 * 3), trailCol = new Float32Array(TRAIL * 2 * 3), trailGeo = new THREE.BufferGeometry();
  const rimTrail = [];
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3)); trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3));
  { const idx = []; for (let i = 0; i < TRAIL - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } trailGeo.setIndex(idx); }
  const trail = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); trail.frustumCulled = false; trail.renderOrder = 6; scene.add(trail); mirrorHide.push(trail);

  // ------------------------------------------------------------ dust: soft round puffs kicked up by dives and sprints (batched into 1 GPU Points draw call instead of 96 Sprites)
  const PUFF_N = 96, PUFFS = []; window.__puffs = PUFFS;
  const pPos = new Float32Array(PUFF_N * 3), pCol = new Float32Array(PUFF_N * 3), pSz = new Float32Array(PUFF_N), pAl = new Float32Array(PUFF_N);
  const pGeo = new THREE.BufferGeometry();
  const apPos = new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage);
  const apCol = new THREE.BufferAttribute(pCol, 3).setUsage(THREE.DynamicDrawUsage);
  const apSz = new THREE.BufferAttribute(pSz, 1).setUsage(THREE.DynamicDrawUsage);
  const apAl = new THREE.BufferAttribute(pAl, 1).setUsage(THREE.DynamicDrawUsage);
  pGeo.setAttribute('position', apPos); pGeo.setAttribute('aCol', apCol); pGeo.setAttribute('aSize', apSz); pGeo.setAttribute('aAlpha', apAl);
  const pVp = new THREE.Vector2(), pCtmp = new THREE.Color();
  const pMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 600 } },
    transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 aCol; attribute float aSize; attribute float aAlpha; uniform float uScale; varying vec3 vCol; varying float vAlpha;
      void main(){ vCol = aCol; vAlpha = aAlpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(aSize * (uScale / max(0.5, -mv.z)), 1.0, 220.0); }`,
    fragmentShader: `varying vec3 vCol; varying float vAlpha;
      void main(){ vec2 p = (gl_PointCoord - 0.5) * 2.0; float r = length(p); if (r > 1.0) discard; float a = exp(-r * r * 3.2) * (1.0 - r) * vAlpha; if (a < 0.003) discard; gl_FragColor = vec4(vCol, a); }`,
  });
  const pPts = new THREE.Points(pGeo, pMat); pPts.frustumCulled = false; pPts.visible = false;
  pPts.onBeforeRender = (r, _sc, cam) => { r.getDrawingBufferSize(pVp); pMat.uniforms.uScale.value = (pVp.y || 720) / (2 * Math.tan(((cam.fov || 40) * Math.PI) / 360)); };
  scene.add(pPts); mirrorHide.push(pPts);
  for (let i = 0; i < PUFF_N; i++) PUFFS.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1, r: 1, g: 1, b: 1 });
  let puffI = 0;
  const puff = (x, z, vx, vz, size, life, team, col) => {
    const q = PUFFS[puffI++ % PUFFS.length]; q.life = q.max = life * (0.8 + Math.random() * 0.4); q.vx = vx + (Math.random() - 0.5) * 0.8; q.vz = vz + (Math.random() - 0.5) * 0.8; q.vy = 0.5 + Math.random() * 0.8; q.size = size;
    q.x = x + (Math.random() - 0.5) * 0.4; q.y = 0.2; q.z = z + (Math.random() - 0.5) * 0.4;
    pCtmp.setHex(col ?? (team === 'A' ? 0xa8f0ff : 0xffd2a0)); q.r = pCtmp.r; q.g = pCtmp.g; q.b = pCtmp.b;
  };
  const puffBurst = (x, z, dx, dz, n, speed, team) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, k = 0.4 + Math.random() * 0.6; puff(x, z, Math.cos(a) * speed * k + dx * 1.5, Math.sin(a) * speed * k + dz * 1.5, 0.8 + Math.random() * 0.8, 0.5, team); } };
  const FX = createFX(scene, 0.06); window.__fx = FX;
  let stunsWarmed = false;
  const warmStuns = () => {
    if (stunsWarmed) return; stunsWarmed = true;
    for (const s of STUNS) { const w = makeStun(s.id); w.group.visible = false; scene.add(w.group); } // hidden, so the warm-up pass compiles every stun object before play
    for (const c of CHARMS) { const w = makeCharm(c.id, CA); w.group.visible = false; scene.add(w.group); }
  };
  const stepPuffs = (dt) => {
    let n = 0;
    for (const q of PUFFS) {
      if (q.life <= 0) continue; q.life -= dt; if (q.life <= 0) continue;
      const u = 1 - q.life / q.max; q.x += q.vx * dt; q.z += q.vz * dt; q.y += q.vy * dt; q.vx *= 0.94; q.vz *= 0.94;
      const i3 = n * 3;
      pPos[i3] = q.x; pPos[i3 + 1] = q.y; pPos[i3 + 2] = q.z;
      pCol[i3] = q.r; pCol[i3 + 1] = q.g; pCol[i3 + 2] = q.b;
      pSz[n] = q.size * (0.7 + u * 1.5); pAl[n] = 0.42 * (1 - u) * (1 - u);
      n++;
    }
    pPts.visible = n > 0;
    if (n > 0) { pGeo.setDrawRange(0, n); apPos.needsUpdate = apCol.needsUpdate = apSz.needsUpdate = apAl.needsUpdate = true; }
  };

  // ------------------------------------------------------------ heroes
  // a pure, ultra-soft cubic pool of colored light on the floor — zero ring hump, zero hard circle boundary
  const softRingTex = (() => { const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    for (let i = 0; i <= 24; i++) {
      const r = i / 24;
      const k = r >= 0.96 ? 0 : Math.pow(1 - r / 0.96, 2.8) * 0.94;
      gr.addColorStop(r, `rgba(255,255,255,${k.toFixed(4)})`);
    }
    g.fillStyle = gr; g.fillRect(0, 0, S, S); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const arcCache = [], arcGeo = (v) => arcCache[v] || (arcCache[v] = new THREE.RingGeometry(1.05, 1.26, 48, 1, Math.PI / 2, -Math.PI * 2 * (v / 48 || 0.001)).rotateX(-Math.PI / 2)), arcMat = { A: basic(CA, 1.5, { side: THREE.DoubleSide }), B: basic(CB, 1.5, { side: THREE.DoubleSide }), fire: basic(0xffa62b, 2.5, { side: THREE.DoubleSide }) }; // charge arcs are built once per step and shared, so charging never allocates
  let hudMode = (() => { try { return localStorage.getItem('ll-hud') || 'compact'; } catch { return 'compact'; } })();
  const setHudMode = (m) => { hudMode = (m === 'bar' || m === 'min') ? m : 'compact'; try { localStorage.setItem('ll-hud', hudMode); } catch { /* ignore */ } };
  const getHudMode = () => hudMode;
  for (const k of ['A', 'B', 'fire']) { const w = new THREE.Mesh(arcGeo(1), arcMat[k]); w.visible = false; scene.add(w); } // hidden, so the warm-up pass compiles the arc shader before play
  const ringGeo = new THREE.CircleGeometry(2.45, 48).rotateX(-Math.PI / 2);
  const markerGeo = new THREE.ConeGeometry(0.28, 0.5, 4).rotateX(Math.PI);
  const crownRing = new THREE.RingGeometry(1.1, 1.42, 48).rotateX(-Math.PI / 2);
  const crownDashesGeo = mergeGeometries([0, 1, 2, 3].map((i) => new THREE.RingGeometry(1.62, 1.78, 12, 1, i * Math.PI / 2, 0.55).rotateX(-Math.PI / 2)));
  const pillarGeo = new THREE.CylinderGeometry(1.1, 1, 11, 32, 1, true).translate(0, 5.5, 0);
  const bubbleMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide, uniforms: { uC: { value: new THREE.Color(VIO) } }, vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }', fragmentShader: 'varying vec3 vN; varying vec3 vV; uniform vec3 uC; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.2); gl_FragColor = vec4(uC * (0.25 + f * 1.8), 1.0); }' });
  // heroes get bounced studio light (a soft room environment on their own materials only), lazily built during prewarm so start() stays fast
  let heroEnv = null;
  const getHeroEnv = () => (heroEnv ||= (() => { const room = new RoomEnvironment(), pm = new THREE.PMREMGenerator(renderer), tx = pm.fromScene(room, 0.04).texture; pm.dispose(); room.dispose(); return tx; })());
  const neonSkin = (R) => { // costume-colour tiles also feed the emissive channel, so the team glow comes from the character itself
    const envTex = getHeroEnv();
    if (R.hero?.custom) {
      for (const m of R.materials?.() || []) {
        if (!m || m.transparent) continue;
        m.envMap = envTex; m.envMapIntensity = R.hero.motion ? .72 : .28; m.needsUpdate = true;
      }
      return;
    }
    const m = R.mesh?.material; if (!m?.map?.image) return;
    const im = m.map.image, S = im.width, T = S / 8, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    for (const ti of R.hero.teams?.[R.kit] || R.hero.team) { const x = (ti % 8) * T, y = Math.floor(ti / 8) * T; g.drawImage(im, x, y, T, T, x, y, T, T); }
    const tex = new THREE.CanvasTexture(c); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
    m.emissiveMap = tex; m.emissive.set(0xffffff); m.emissiveIntensity = 0.26; m.envMap = envTex; m.envMapIntensity = 0.26; m.roughness = 0.78; m.needsUpdate = true;
  };
  const DANCE_WIN = ['Cheering', 'Jump_Full_Short', 'Ranged_Magic_Raise', 'Skeletons_Taunt', 'Melee_2H_Attack_Spin', 'Ranged_Magic_Summon', 'Waving'], SAD = [['Idle_B', 0.7], ['Hit_B', 0.45], ['Crouching', 0.5], ['Lie_Idle', 0.8], ['Push_Ups', 0.9], ['Lie_Down', 0.6]]; // the team that conceded sulks: a slumped idle, a slow flinch, a crouch, flopping down, or penalty push-ups
  let heroes = [], lastP = null, lastN = 0, danceT = 0;
  const isMe = (p) => p.me ?? p.human; // in an online match only your own hero gets the marker and aim line
  const nameplate = (name, col) => { // a glowing name tag that floats over a player's head
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'); g.font = '700 34px Rajdhani, Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 8; g.strokeStyle = '#05080dcc'; g.lineJoin = 'round'; g.strokeText(name.toUpperCase(), 128, 34); g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 8; g.fillText(name.toUpperCase(), 128, 34);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false, toneMapped: false })); s.scale.set(3.2, 0.8, 1); s.position.y = HERO_H + 0.85; s.renderOrder = 20; return s;
  };
  const shadowGeo = new THREE.CircleGeometry(1.15, 32).rotateX(-Math.PI / 2), shadowMat = new THREE.MeshBasicMaterial({ color: 0x0a101d, map: softRingTex, transparent: true, opacity: 0.34, depthWrite: false });
  const auraGeo = new THREE.CircleGeometry(1.5, 32).rotateX(-Math.PI / 2), bubbleGeo = new THREE.SphereGeometry(1, 28, 18);
  const syncHeroes = () => {
    // heroes whose player is still in the game stay as they are (a training bot can join or leave without rebuilding everyone)
    const keep = (h) => sim.P.includes(h.p) && (!sim.ONLINE || (h.id === h.p.hero && h.kit === h.p.kit && h.name === h.p.name && h.charmId === h.p.charm && !!h.marker === !!isMe(h.p)));
    for (const h of heroes) if (!keep(h)) {
      h.R.dispose(); h.stun?.dispose(); h.charm?.dispose();
      h.ring.material.dispose(); h.aura.material.dispose();
      h.crown.children[0].material.dispose(); h.pillar.material.dispose();
      if (h.marker) h.marker.material.dispose();
      if (h.plate) { h.plate.material.map?.dispose(); h.plate.material.dispose(); }
      for (const f of fields) f.pIn.delete(h.p);
      scene.remove(h.g);
    }
    heroes = heroes.filter(keep); lastP = sim.P; lastN = sim.P.length;
    for (const p of sim.P) {
      if (heroes.some((h) => h.p === p)) continue;
      const mine = !sim.MENU && !sim.SPECTATING && isMe(p);
      const id = p.hero || (mine ? sim.PICK.hero : 'ace'), kit = p.kit || 0;
      const profile = athleteInfo(id);
      const fitting = !sim.ONLINE && mine && trialAthlete === id && kits.athletes.includes(id);
      const squad = kits.exhibitionTeams[p.team];
      const athlete = fitting ? null : profile ? kits.customPlayer(profile)
        : (id === 'ace' && mine && practicePlayer) || squad[p.slot % squad.length];
      const R = createHero({ hero: kits.trialHero(fitting ? id : 'ace', athlete), team: p.team === 'A' ? 0 : 1, scale: 1 });
      const g = new THREE.Group(); g.add(R.root); scene.add(g);
      R.whenReady(() => {
        if (!R.ready) return;
        const home = jersey || 'slipstream';
        if (athlete) kits.dressExhibition(R, athlete.design || (p.team === 'A' ? home : home === 'relay' ? 'slipstream' : 'relay'), athlete);
        else kits.dress(R, jersey, collection, cut);
      });
      p.hero = id; p.kit = kit; // sync actual 3D hero & outfit back onto sim player so Post-Match Recap box scores show the exact hero!
      let plate = null; if (p.name) { plate = nameplate(p.name, p.team === 'A' ? '#19e3ff' : '#ff8a1f'); g.add(plate); }
      const hex = teamHex(p.team), ringM = addMat(hex, 0.62, 1.38); ringM.map = softRingTex; const ring = new THREE.Mesh(ringGeo, ringM); ring.position.y = 0.03; ring.renderOrder = 1; g.add(ring);
      const shadow = new THREE.Mesh(shadowGeo, shadowMat); shadow.position.y = 0.045; shadow.renderOrder = 2; g.add(shadow);
      const aura = new THREE.Mesh(auraGeo, addMat(hex, 0.12, 1.0)); aura.position.y = 0.04; g.add(aura);
      const bubble = new THREE.Mesh(bubbleGeo, bubbleMat); bubble.visible = false; bubble.position.y = 1; g.add(bubble);
      const crown = new THREE.Group(), cMat = addMat(hex, 1, 2.4), cRing = new THREE.Mesh(crownRing, cMat), dashes = new THREE.Mesh(crownDashesGeo, cMat);
      const charmId = p.charm || (mine ? pk.charm : null) || 'arrow';
      const charm = makeCharm(charmId, hex, getHeroEnv(), true), chev = charm.group;
      chev.scale.setScalar(1.0);
      const pillar = new THREE.Mesh(pillarGeo, new THREE.ShaderMaterial({
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide,
        uniforms: { light: { value: new THREE.Color(hex) }, power: { value: .5 } },
        vertexShader: `varying float height; varying vec3 n, eye;
          void main(){ vec4 view = modelViewMatrix * vec4(position,1.);
            height = uv.y; n = normalMatrix * normal; eye = view.xyz; gl_Position = projectionMatrix * view; }`,
        fragmentShader: `varying float height; varying vec3 n, eye; uniform vec3 light; uniform float power;
          void main(){ float path = max(0., dot(normalize(n), normalize(eye)));
            float fade = smoothstep(0.,.21,height) * (1. - smoothstep(.06,1.,height));
            gl_FragColor = vec4(light, power * path * path * fade); }`,
      }));
      pillar.renderOrder = 6; // always draw the carrier spotlight AFTER outer enclosure walls so far wall panels/pillars never slice across the beam!
      cRing.position.y = dashes.position.y = 0.06; crown.add(cRing, dashes, chev, pillar); crown.visible = false; g.add(crown);
      if (athlete) {
        cRing.visible = dashes.visible = false;
        chev.scale.setScalar(.5);
      }
      let marker = null;
      if (isMe(p) || (sim.G.exhibition && p === sim.P[0])) {
        marker = new THREE.Mesh(markerGeo, basic(0xffffff, 1.5)); g.add(marker);
      }
      R.root.rotation.order = 'YXZ'; // yaw first, then the forward tip used by the dive
      const H = { p, id, kit, name: p.name, charmId, R, g, ring, shadow, aura, bubble, crown, pillar, chev, charm, dashes, stun: null, stunId: '', fxc: {}, marker, plate, seed: sim.P.indexOf(p) * 5 + 1, spin: 0, face: p.team === 'A' ? Math.PI : 0, pitch: 0, acc: 0, wasAir: false, wasSlip: false, arc: null, arcV: -1 };
      H.height = (athlete?.height ?? HERO_H) * (R.hero.motion ? ATHLETE_SCALE : 1);
      if (plate) plate.position.y = H.height + .85;
      R.whenReady(() => { R.root.scale.setScalar(H.height / R.height); R.root.traverse((o) => { if (o.isMesh) o.castShadow = false; }); neonSkin(R); R.root.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(R.root); H.beam = clamp((Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2 + 0.3) / 1.0, 0.85, 1.7); }); // heroes use their own smooth dive-reactive floor shadow (H.shadow) so we never re-skin 60k tris in the shadow pass!
      H.fitting = fitting;
      heroes.push(H);
    }
  };
  // 3 sleek 3D aim/intensity styles (DOTS | BRACKETS | RAIL) switchable live in Settings — zero solid stick, properly forward-oriented, curves smoothly with spin!
  const AIM_N = 6;
  const aimDotGeo = new THREE.CircleGeometry(0.24, 24).rotateX(-Math.PI / 2);
  const aimRingDotGeo = new THREE.RingGeometry(0.16, 0.28, 24).rotateX(-Math.PI / 2);
  // Properly forward-pointing (+Z) razor-thin bracket (note: +Y in 2D maps to +Z under rotateX(+PI/2)!)
  const aimBrkGeo = (() => {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0.34); sh.lineTo(0.42, -0.06); sh.lineTo(0.32, -0.15); sh.lineTo(0, 0.16); sh.lineTo(-0.32, -0.15); sh.lineTo(-0.42, -0.06); sh.closePath();
    return new THREE.ShapeGeometry(sh).rotateX(Math.PI / 2);
  })();
  const aimRailGeo = new THREE.PlaneGeometry(0.08, 0.62).rotateX(-Math.PI / 2);
  let aimStyle = (() => { try { return localStorage.getItem('ll-aim') || 'dots'; } catch { return 'dots'; } })();
  const setAimStyle = (s) => { aimStyle = (s === 'brackets' || s === 'rail') ? s : 'dots'; try { localStorage.setItem('ll-aim', aimStyle); } catch { /* ignore */ } };
  const getAimStyle = () => aimStyle;
  const aimGrp = new THREE.Group(); aimGrp.visible = false; scene.add(aimGrp); mirrorHide.push(aimGrp);
  const aimNodes = Array.from({ length: AIM_N }, () => {
    const m = new THREE.Mesh(aimDotGeo, addMat(0xffffff, 0.88, 1.8));
    m.renderOrder = 6; m.visible = false; aimGrp.add(m); return m;
  });
  let lastAimStyle = 'dots';

  // ------------------------------------------------------------ camera, pick, resize
  const camS = { x: 0, z: 22, d: 34, tD: 34 }, ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.5), pt = new THREE.Vector3(), ndc = new THREE.Vector2();
  // The follow camera never shows more than about two thirds of the arena. ?cam=wide is a debug-only whole-arena view.
  let view = new URLSearchParams(location.search).get('cam') === 'wide' ? 1 : 0;
  const DBG_CHEER = /[?&]cheer\b/.test(location.search); // debug: keep the crowd cheering for screenshots
  const DBG_AT = ((a) => (a.length >= 3 && a.every(Number.isFinite) ? a : null))((new URLSearchParams(location.search).get('at') || '').split(',').map(Number)); // debug: ?at=x,z,distance[,tilt] pins the camera
  const ZOOMS = [26, 34, 42];
  addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'v' && document.activeElement === document.getElementById('game')) camS.tD = ZOOMS.find((z) => z > camS.tD + 1) || ZOOMS[0]; });
  addEventListener('wheel', (e) => {
    if (!document.body.classList.contains('v3d') || sim.MENU) return;
    const me = sim.ME?.();
    if (me?.human && me.charging && sim.disc?.holder === me) return; // never zoom camera while scrolling to curve a charged throw!
    if (e.target && e.target.closest?.('.fe, .mg-wrap, .setov, .fe-tr')) return;
    camS.tD = clamp(camS.tD * (1 + Math.sign(e.deltaY) * 0.08), 18, 42);
  }, { passive: true });
  const pick = (cx, cy) => { const r = canvas.getBoundingClientRect(); ndc.set(((cx - r.left) / r.width) * 2 - 1, -(((cy - r.top) / r.height) * 2 - 1)); ray.setFromCamera(ndc, camera); return ray.ray.intersectPlane(plane, pt) ? [pt.x, pt.z] : null; };
  const resize = (w, h) => {
    vpW = w; vpH = h;
    const dprUse = Math.min(devicePixelRatio || 1, gfxCfg.dpr);
    if (renderer.getPixelRatio() !== dprUse) { renderer.setPixelRatio(dprUse); composer.setPixelRatio(dprUse); }
    renderer.setSize(w, h, false);
    composer.setSize(w, h); bloom.setSize(Math.ceil(w / gfxCfg.bloomDiv), Math.ceil(h / gfxCfg.bloomDiv));
    // Dynamically scale the floor mirror RT so tiny browser windows never render a giant 1024x1024 mirror!
    const mSz = Math.min(gfxCfg.mirrorMax, Math.max(256, Math.round(Math.max(w, h) * 0.65)));
    const mRT = mirror.getRenderTarget?.();
    if (mRT && (mRT.width !== mSz || mRT.height !== mSz)) mRT.setSize(mSz, mSz);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  const setQuality = (q) => {
    if (!GFX_PRESETS[q]) return gfxName;
    gfxName = q; gfxCfg = GFX_PRESETS[q];
    try { localStorage.setItem('ll-gfx', q); } catch { /* ignore */ }
    nanPass.enabled = gfxCfg.nanPass;
    applyFloor();
    if (key.shadow.mapSize.width !== gfxCfg.shadow) {
      key.shadow.mapSize.set(gfxCfg.shadow, gfxCfg.shadow);
      if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
      renderer.shadowMap.needsUpdate = true;
    }
    resize(vpW, vpH);
    return gfxName;
  };
  const getQuality = () => gfxName;
  let graphicsLost = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); graphicsLost = true; stats.lost = (stats.lost || 0) + 1;
    graphicsStatus('Display interrupted. Waiting for the graphics device to reconnect.');
    console.warn('webgl context lost');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    try {
      // Three restores uploaded images, but light probes and the baked shadow only ever lived on the GPU.
      const oldTron = tronEnv, oldHero = heroEnv;
      tronEnv = bakeTronEnv(); heroEnv = null;
      if (oldHero) getHeroEnv();
      const restore = (m) => {
        if (m?.envMap === oldTron) m.envMap = tronEnv;
        else if (oldHero && m?.envMap === oldHero) m.envMap = heroEnv;
      };
      scene.traverse(o => Array.isArray(o.material) ? o.material.forEach(restore) : restore(o.material));
      for (const { mat } of solids) restore(mat);
      for (const mat of pilBases.values()) restore(mat);
      renderer.shadowMap.needsUpdate = true;
      graphicsLost = false; graphicsStatus('');
    } catch (e) {
      console.error('Restoring arena lighting failed', e);
      graphicsStatus('The graphics device could not restore the arena. Reload to rejoin.');
    }
  });

  // ------------------------------------------------------------ per frame
  const stats = { ms: 0, avg: 0 };
  const hazeC = new THREE.Color(0xffffff), hazeD = new THREE.Color(0xffffff);
  let warmed = false, scoreSum = 0, boomT = 9, flashT = 0, cheerT = 0, excite = 0.12, flashSide = 0, lastT = 0, waveT = 9, lastDiscY = 0, zoneEv = 0, zoneT = 9, zoneC = [0, 0];
  let wrapStart = -Infinity, wrapSide = 0;
  // the home-zone warning: while an opponent loiters in a guarded area its dashed line burns hot and fills with the countdown
  const zoneRings = ['A', 'B'].map((T) => { const m = new THREE.Mesh(new THREE.RingGeometry(sim.BUBBLE - 0.2, sim.BUBBLE + 0.2, 96), new THREE.MeshBasicMaterial({ color: 0xff5a30, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.set(0, 0.07, T === 'A' ? sim.BUBBLE_Y : -sim.BUBBLE_Y); m.visible = false; scene.add(m); return m; });
  const trailV = new THREE.Vector3(), wakeV = new THREE.Vector3(), wakeOn = /[?&]wake\b/.test(location.search); // the screen ripple is opt-in (?wake): its fast wobble read as flicker on every hard throw
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  function render(t, dark) {
    if (graphicsLost) return;
    const t0 = performance.now(), dt = clamp(t - lastT, 0, 0.05); lastT = t; renderer.info.reset();
    if (sim.P !== lastP || sim.P.length !== lastN) syncHeroes();
    if ((sim.mapVer || 0) !== lastMapVer) rebuildCourt();
    else if (sim.BLK !== blockList) buildBlocks(sim.BLK);
    if (!warmed) { // build every shader once, up front: stun stars, crowns, dust, the score ring and the heat-haze pass all stay hidden until the first dive, steal or goal, and compiling them mid-play freezes or flickers the picture
      warmed = true; const hid = []; scene.traverse((o) => { if (!o.visible) { hid.push(o); o.visible = true; } });
      const ghosted = []; for (const F of pilFades) for (const [m] of F.mats) { ghosted.push([m, m.opacity]); m.opacity = 0.5; } for (const F of fadeSets) for (const m of F.mats) { ghosted.push([m, m.opacity]); m.opacity = 0.5; } // ghosted pillars and goals cast a different shadow shader
      wakePass.enabled = shockPass.enabled = true; try { composer.render(0.016); } catch (e) { console.warn('warm-up', e); } wakePass.enabled = shockPass.enabled = false; hid.forEach((o) => { o.visible = false; }); ghosted.forEach(([m, o]) => { m.opacity = o; });
      renderer.shadowMap.needsUpdate = true; // bake clean static 2048 arena shadows once after warm-up restores full opacity!
    }
    stepMood(dark, inited ? 1 - Math.exp(-dt * 3) : 1); inited = true;
    fieldU.uT.value = t;
    { // field contact: the disc and players light the panels they touch, and every new touch sends a ripple across the field
      const dsc = sim.disc; let pi = 0;
      pres[pi++].set(dsc.x, 1.0, dsc.y, 1.0);
      for (const p of sim.P) if (pi < 9) pres[pi++].set(p.x, 1.1, p.y, p.stun > 0 ? 0.2 : 0.55);
      while (pi < 9) pres[pi++].w = 0;
      for (const f of fields) {
        const [x0, y0, x1, y1] = f.bb;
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
      for (const g of pulses) {
        const { dir, off, gy, m } = g.userData, ph = (t * 0.45 + off) % 1;
        // Back side of the goal (toward the end wall) is half as deep so suction rings never clip through the back wall!
        const isBack = dir * gy > 0;
        const span = isBack ? 3.0 : 6.5, baseOff = isBack ? 0.2 : 0.3;
        g.position.z = gy + dir * (baseOff + (1 - ph) * span);
        m.opacity = Math.sin(ph * Math.PI) * (0.05 + prox * 0.2);
      }
    }
    const { disc, G } = sim, hu = sim.ME ? sim.ME() : sim.P[0], broadcast = G.exhibition && !hu.human && G.mode !== 'final';
    const cine = sim.MENU || sim.SPECTATING || G.mode === 'final';
    // From inside the defensive arc the crossbar sits between the camera
    // and the keeper. Preserve the goal line and the opposite goal.
    for (const F of fadeSets) {
      const defending = !cine && !broadcast && !DBG_AT && (hu.team === 'A' ? 1 : -1) === F.s;
      const near = defending ? 1 - smooth(6, 12, Math.hypot(hu.x, hu.y - F.s * GY)) : 0;
      F.v = lerp(F.v, 1 - near * .91, 1 - Math.exp(-dt * 16));
      for (const m of F.mats) { m.opacity = F.v; m.depthWrite = F.v > .97; }
      F.net.material.opacity = .4 * F.v;
      F.mouth.material.uniforms.uView.value = F.v;
      for (const field of fields) if (field.side === F.s) field.glass.material.uniforms.uView.value = .18 + .82 * F.v;
    }
    let foX = hu.x, foY = hu.y;
    if (sim.MENU || sim.SPECTATING) { foX = disc.x; foY = disc.y; }
    else if (G.mode === 'final') { const wt = G.score.B > G.score.A ? 'B' : 'A'; let sx = 0, sy = 0, cnt = 0; for (const e of sim.P) if (e.team === wt) { sx += e.x; sy += e.y; cnt++; } if (cnt) { foX = sx / cnt; foY = sy / cnt; } }

    // camera
    // Keep a consistent court depth across displays. Widen for narrow screens.
    const flipB = !sim.MENU && !sim.SPECTATING && hu?.team === 'B' && G.mode !== 'final';
    const vis = Math.max(26, 24 / camera.aspect), camDist = vis / (2 * Math.tan(THREE.MathUtils.degToRad(20))) * (camS.d / 34), lead = clamp(vis / 24.8, 0.6, 1.4);
    const wide = view === 1; let tx = DBG_AT ? DBG_AT[0] : wide ? 0 : clamp(hu.x * 0.9 + clamp(hu.vx, -7, 7) * 0.2, -9 - SHIFT * 0.8, 9 + SHIFT * 0.8); let tz = DBG_AT ? DBG_AT[1] : wide ? 0 : flipB ? clamp(hu.y + 4 * lead + clamp(hu.vy, -7, 7) * 0.25 * lead, -33, 29) : clamp(hu.y - 4 * lead + clamp(hu.vy, -7, 7) * 0.25 * lead, -29, 33); let dist = DBG_AT ? DBG_AT[2] : wide ? 98 : camDist, tilt = DBG_AT && DBG_AT[3] ? DBG_AT[3] : wide ? 1.2 : 0.8;
    // menu and match-end shots: the camera eases off the hero and drifts around the action (the attract match follows the disc, the winners' dance is framed up close)
    const opening = !cine && !DBG_AT && G.mode === 'count';
    if (opening) camS.c = 0;
    camS.c = (camS.c || 0) + ((cine && !DBG_AT ? 1 : 0) - (camS.c || 0)) * (1 - Math.exp(-dt * 2.2)); const cs = smooth(0, 1, camS.c); let yawC = 0;
    if (cs > 0.001) { const fin = G.mode === 'final'; tx = lerp(tx, clamp(foX * 0.7, -8, 8), cs); tz = lerp(tz, clamp(fin ? foY - 3 : foY * 0.85, -28, 30), cs); dist = lerp(dist, camDist * (fin ? 0.62 : 0.95), cs); tilt = lerp(tilt, fin ? 0.5 : 0.6, cs); yawC = cs * Math.sin(t * 0.17) * (fin ? 0.6 : 0.42); }
    const rc = cs > 0.5 && !DBG_AT && G.mode !== 'final' ? sim.reelCam() : null; // the highlight reel directs its own camera
    if (rc) { tx = rc.x; tz = rc.z; dist = camDist * rc.d; tilt = rc.tilt; yawC = rc.yaw; }
    if (broadcast) {
      const focus = disc.holder || disc;
      yawC = Math.PI / 2;
      tilt = wide ? 1.18 : .63;
      dist = wide ? Math.max(77, 135 / camera.aspect) : camDist * .71;
      tx = wide ? 0 : clamp(focus.x * .88 + clamp(focus.vx * .1, -3, 3), -17, 17);
      tz = wide ? 0 : clamp(focus.y + clamp(focus.vy * .14, -5, 5), -36, 36);
      // Frame the race to a stationary opening disc, not an empty midfield.
      if (!wide && (G.mode === 'count' || (G.mode === 'play' && !disc.holder && !disc.lastTeam && !disc.vx && !disc.vy))) {
        const team = disc.y < 0 ? 'B' : 'A';
        let gap = Infinity;
        for (const p of sim.P) {
          if (p.team === team && p.role !== 'goalie') gap = Math.min(gap, Math.abs(p.y - disc.y));
        }
        const neutral = Math.abs(disc.y) < .01;
        const span = gap * (neutral ? 1 : .5) * smooth(2, 14, gap);
        tz = neutral ? 0 : disc.y + (team === 'A' ? span : -span);
        const formation = neutral ? smooth(13, 24, gap) : 0;
        dist = Math.max(dist, (span + 6 + formation * 8) / (.32 * camera.aspect), 39 * formation);
        tilt += .36 * smooth(6, 18, span);
      }
      aimGrp.visible = false;
    }
    if (camS.broadcast !== !!broadcast) {
      camS.broadcast = !!broadcast;
      if (G.exhibition) { camS.x = tx; camS.z = tz; }
    }
    camS.lineup = opening && !broadcast && !wide ? 1 : (camS.lineup || 0) * Math.exp(-dt * 5);
    if (!broadcast && !wide && !cine && !DBG_AT) {
      tilt += .24 * camS.lineup;
      dist = lerp(dist, Math.max(dist, 34), camS.lineup);
    }
    if (opening && !broadcast && !wide) {
      tx = 0;
      tz = flipB ? -24 : 24;
    }
    if (opening && (!camS.count || camS.game !== G)) {
      camS.x = tx; camS.z = tz;
      camS.game = G;
    }
    camS.count = opening;
    if (rc && rc.snap) { camS.x = tx; camS.z = tz; rc.snap = false; } // crisp TV broadcast cut: jump straight to the new camera with zero dizzying spin
    else { const k = 1 - Math.exp(-dt * (rc ? rc.k : lerp(wide ? 3 : 5, 2.4, cs))); camS.x += (tx - camS.x) * k; camS.z += (tz - camS.z) * k; }
    camS.d += (camS.tD - camS.d) * (1 - Math.exp(-dt * 6));
    const wantFov = wide ? 38 : 40; if (camera.fov !== wantFov) { camera.fov = wantFov; camera.updateProjectionMatrix(); }
    const dyaw = (DBG_AT && DBG_AT[4] ? DBG_AT[4] : 0) + yawC + (flipB ? Math.PI : 0), dy0 = (DBG_AT && DBG_AT[5] ? DBG_AT[5] : 0) + (rc && rc.y ? rc.y : 0);
    const czRaw = camS.z + Math.cos(dyaw) * Math.cos(tilt) * dist;
    const czPos = wide || Math.abs(yawC) > 1e-3 ? czRaw : flipB ? Math.max(-60, czRaw) : Math.min(60, czRaw);
    const eye = dy0 + (cine ? 0 : 1.2);
    camera.position.set(camS.x + Math.sin(dyaw) * Math.cos(tilt) * dist, Math.sin(tilt) * dist + eye, czPos); camera.lookAt(camS.x, eye, camS.z);
    // Orient the center-court floor scoreboard cleanly for Cyan (0°), Orange (180°), or Spectator/Homepage right-sideline broadcast (always +90°).
    sbMesh.rotation.y = (sim.MENU || sim.SPECTATING || broadcast) ? Math.PI / 2 : flipB ? Math.PI : 0;
    { // true 3D camera-ray obstacle cutaway: ONLY fades an obstacle when a player or the disc is genuinely BEHIND it from the camera (never when merely touching its front face!), with silky smooth fade-out & fade-in
      const cx0 = camera.position.x, cy0 = camera.position.y, cz0 = camera.position.z;
      const blocksRay = (F, sx, sy, sz) => {
        const dx = sx - cx0, dy = sy - cy0, dz = sz - cz0;
        const pad = 0.24;
        let t0 = 0.02, t1 = 0.988; // catches heroes/disc standing right behind the back face without ever firing when touching the front face (t > 1)
        const slabTest = (o, d, lo, hi) => {
          if (Math.abs(d) < 1e-5) return o >= lo && o <= hi;
          let a = (lo - o) / d, b = (hi - o) / d; if (a > b) { const tmp = a; a = b; b = tmp; }
          if (a > t0) t0 = a; if (b < t1) t1 = b; return t0 <= t1;
        };
        return slabTest(cx0, dx, F.cx - F.hw - pad, F.cx + F.hw + pad)
          && slabTest(cy0, dy, 0.0, F.H + 0.45)
          && slabTest(cz0, dz, F.cz - F.hd - pad, F.cz + F.hd + pad);
      };
      const stepFade = (F) => {
        let hit = blocksRay(F, disc.x, 0.55, disc.y);
        if (!hit) for (const q of sim.P) {
          if (Math.abs(q.x - F.cx) > F.hw + 16 || Math.abs(q.y - F.cz) > F.hd + 16) continue;
          if (blocksRay(F, q.x, 0.35, q.y) || blocksRay(F, q.x, 1.15, q.y)) { hit = true; break; }
        }
        F.v += ((hit ? 0 : 1) - F.v) * (1 - Math.exp(-dt * (hit ? 7.5 : 5.0)));
        for (const [m, lo] of F.mats) { m.opacity = lo + (1 - lo) * F.v; m.depthWrite = F.v > 0.97 && m.blending !== THREE.AdditiveBlending; }
      };
      for (const F of pilFades) stepFade(F);
      for (const F of wallFades) stepFade(F);
    }
    { const hx = camS.x - camera.position.x, hz = camS.z - camera.position.z, hl = Math.hypot(hx, hz) || 1; seeU.uOn.value = wide || DBG_AT ? 0 : 1; seeU.uFoc.value.set(camS.x, camS.z); seeU.uHF.value.set(hx / hl, hz / hl); }
    key.position.set(-14, 44, 20); key.target.position.set(0, 0, 0); // fixed light: a light that slides with the camera makes every shadow edge crawl

    // heroes
    // the score show runs on one clock: pAge counts seconds since the disc stopped (0 impact, 1.25 drop). It keeps going under the recap card and pOut eases everything back to calm over the last second
    if (G.mode === 'report') partyT = Math.min(partyT, G.t); else if (G.mode !== 'goal') partyT = Math.min(partyT, 1); // the card's own timer ends the show; leaving early (skip, final screen) just fades it
    const pOn = !!disc.frozen && partyT > 0, pAge = DBG_CHEER ? t % partyDur : partyTot - partyT, pOut = pOn ? smooth(0, 1, partyT) : 0, pCharge = pOn ? smooth(0.25, DROP, pAge) : 0;
    const celebrating = (G.mode === 'goal' && pOn && pAge >= DROP - .05) || G.mode === 'report';
    const win = G.mode === 'final' ? (G.score.A > G.score.B ? 'A' : G.score.B > G.score.A ? 'B' : null)
      : celebrating ? (G.goalBanner?.team || (G.next < 0 ? 'A' : G.next > 0 ? 'B' : null)) : null;
    const watch = G.mode === 'goal' && !win;
    danceT = win ? danceT + dt : 0;
    let releaseActor = null, receiver = null, closest = Infinity;
    for (const H of heroes) {
      const { p, R } = H, sp = Math.hypot(p.vx, p.vy), g = H.g;
      g.position.set(p.x, 0, p.y);
      // heroes look where they aim (so they can run one way and face another); a dive points them along the leap; a juke keeps them upright with a crisp athletic cut
      const air = p.boostT > 0, slide = p.recT > 0, dive = air || slide, juke = (p.jukeT || 0) > 0;
      const fx = dive ? p.dvx : watch ? disc.x - p.x : p.aimx, fz = dive ? p.dvy : watch ? disc.y - p.y : p.aimy;
      const athlete = !!R.hero.motion;
      const pLefty = !!(p.lefty ?? (isMe(p) && sim.PICK?.lefty));
      const approach = athlete && G.mode === 'play' ? incomingDisc(p, disc, CFG.diveReach) : null;
      const aim = H.move?.releaseAim != null && H.move.u < .42 ? H.move.releaseAim : Math.atan2(fx, fz);
      const running = athlete && !dive && !juke && !approach && sp > 1.4 && G.mode === 'play' && p.stun <= 0;
      const travel = running ? Math.atan2(p.vx, p.vy) : 0;
      // Let the first steps after a release continue along the same run.
      // The cursor often remains on the receiver, behind the thrower.
      if (athlete) {
        if (!running || Math.cos(aim - travel) > .5) H.runOut = false;
        else if (isThrow(H.move?.kind)) H.runOut = true;
      }
      const runningPlay = running && (disc.holder === p || isThrow(H.move?.kind) || H.runOut);
      if (athlete) {
        if (approach) {
          H.low = approach.low;
          const relative = bearing(approach.angle - H.face);
          H.receiving = H.receiving == null ? relative : H.receiving + bearing(relative - H.receiving);
        } else { H.receiving = null; H.low = false; }
        if (disc.holder !== p || H.stance == null || (!p.charging && sp > 1.4 && !isReceive(H.move?.kind))) {
          H.stance = sp > 1.4 ? Math.atan2(p.vx, p.vy) : H.face;
        }
        if (disc.holder === p) H.flick = useFlick(aim - H.stance, pLefty, H.flick);
        else H.flick = false;
      }
      if (p.stun <= 0 && (!approach || dive) && fx * fx + fz * fz > 0.01) {
        const gathering = athlete && isReceive(H.move?.kind) && !p.charging;
        const rate = dive ? 30 : isMe(p) ? 22 : 13;
        let facing = aim;
        if (runningPlay) {
          const load = isThrow(H.move?.kind) ? 1 - smooth(.38, .92, H.move.u) : (p.charge || 0) / .62;
          facing = travel + runningTurn(aim - travel, load);
        }
        const turn = wrap(facing - H.face) * (1 - Math.exp(-dt * rate));
        H.face += gathering ? turn * smooth(.18, .75, H.move.u) : turn;
      }
      // Airborne parabolic dive: launch high into the air horizontally, then fall cleanly back down to the court as the dive trails off; juke stays an upright lateral hop!
      const rt = slide ? p.recT / (p.recMax || CFG.diveRec) : 0;
      const airPhase = air ? clamp(1 - p.boostT / SP.boostT, 0, 1) : 1;
      const pitchT = air ? (1.38 - airPhase * 0.12) : slide ? (p.recMax < 0.3 ? 0.35 : 1.48) * smooth(0, 0.48, rt) : juke ? 0.14 : 0;
      H.pitch += (pitchT - H.pitch) * (1 - Math.exp(-dt * (air || juke ? 26 : 14)));
      const jukePhase = juke ? clamp(1 - (p.jukeT || 0) / (SP.jukeT || 0.16), 0, 1) : 0;
      const sPitch = Math.sin(H.pitch);
      const diveArcY = air
        ? Math.sin(Math.PI * Math.pow(airPhase, 0.62) * 0.88 + 0.08) * 1.28
        : (slide && rt > 0.72 ? smooth(0.72, 1.0, rt) * 0.37 : 0);
      const arcY = dive ? diveArcY : juke ? Math.sin(Math.PI * jukePhase) * 0.82 : 0;
      if (juke && !H.wasJuke) { FX.burst('hit', p.x, p.y, 10, 1.25); puffBurst(p.x, p.y, -p.dvx, -p.dvy, 7, 2.8, p.team); }
      if (juke && !H.wasJuke) H.cutSide = Math.sign(Math.cos(H.face) * p.dvx - Math.sin(H.face) * p.dvy) || 1;
      H.wasJuke = juke;
      const slip = G.mode === 'play' && p.slipT > 0;
      if (slip && !H.wasSlip) { FX.burst('hit', p.x, p.y, 10, 1.1); puffBurst(p.x, p.y, p.vx * 0.25, p.vy * 0.25, 6, 2.2, p.team); }
      H.wasSlip = slip;
      // goal party: nobody steers any more, everybody dances (a new routine every ~1.5 s, scorers bigger with hops and twirls)
      let dance = null, danceRate = 1, hop = 0, lean = juke ? -Math.sin(Math.PI * jukePhase) * 0.38 * H.cutSide : slip ? Math.sin(t * 28) * 0.28 : 0;
      if (win) {
        const mine = win === p.team, pool = DANCE_WIN, seg = Math.floor((danceT + H.seed * 0.23) / 1.5), env = Math.min(1, danceT / 0.3);
        if (mine) { dance = pool[(H.seed + seg * (pool.length - 2)) % pool.length]; danceRate = 0.9 + (H.seed % 4) * 0.12; } else { if (!H.sad) H.sad = SAD[Math.floor(Math.random() * SAD.length)]; dance = H.sad[0]; danceRate = H.sad[1]; }
        const beat = (danceT * 2.13 + H.seed * 0.31) * Math.PI; hop = mine ? env * (0.2 + 0.1 * Math.sin(seg + H.seed)) * Math.abs(Math.sin(beat)) : 0; lean = mine ? env * Math.sin(beat * 0.5) * 0.12 : 0;
        if (mine && seg % 3 === 1) H.spin += dt * (5 + (H.seed % 3)); else H.spin += (Math.round(H.spin / 6.2832) * 6.2832 - H.spin) * (1 - Math.exp(-dt * 8)); // a twirl finishes on a whole turn
      } else { H.sad = null; H.spin += (Math.round(H.spin / 6.2832) * 6.2832 - H.spin) * (1 - Math.exp(-dt * 8)); }
      const contact = H.move?.kind === 'diveCatch' || H.move?.kind === 'strip' || H.move?.kind === 'tackle';
      // A successful dive releases controls early. Finish the slide visually
      // only while the player hasn't interrupted it with another action.
      const recover = contact && !H.move.onSlide && !air && !juke && !p.charging && !p.stun && H.move.u < .91;
      const recovery = recover ? 1 - clamp((H.move.u - .09) / .82, 0, 1) : rt;
      const flight = athlete ? liveDive(H, dt, air, airPhase, recovery, recover || p.recMax < .3) : null;
      H.flight = flight;
      const pitch = flight ? flight.pitch : athlete && !juke ? 0 : H.pitch;
      if (athlete) H.pitch = pitch;
      const tip = Math.sin(pitch);
      const incoming = H.receiving ?? H.move?.incoming ?? 0;
      if (athlete) {
        const receiving = isReceive(H.move?.kind) && !p.charging && !juke;
        if (flight) H.turn = 0;
        else if (approach) H.turn = catchTurn(incoming, approach.progress);
        else if (receiving) {
          const pivot = catchTurn(incoming, 1);
          const target = pivot + bearing(H.move.face - H.face);
          H.turn = target * (1 - smooth(.3, 1, H.move.u));
        }
        else H.turn = dive ? 0 : (H.turn || 0) * Math.exp(-dt * 19);
      }
      let bodyFace = H.face + (H.turn || 0);
      if (athlete) {
        const last = H.bodyFace ?? bodyFace;
        const limit = dt * (flight ? 9 : 13);
        H.bodyFace = bodyFace = last + clamp(bearing(bodyFace - last), -limit, limit);
      }
      R.root.rotation.set(pitch, bodyFace + H.spin, lean);
      const diveScale = flight ? H.height / HERO_H : 1;
      R.root.position.set(-Math.sin(bodyFace) * tip * diveScale, (flight ? flight.lift * diveScale : arcY + .3 * tip) + hop, -Math.cos(bodyFace) * tip * diveScale);
      // Grounded shadow scales down subtly as the hero soars higher in the air so elevation reads cleanly!
      H.shadow.scale.setScalar(Math.max(0.55, 1 + sPitch * 0.42 - arcY * 0.18));
      const tr = p.trail && p.trail !== 'team' ? p.trail : null, dl = Math.hypot(p.dvx, p.dvy) || 1;
      if (air && !H.wasAir) { if (tr) FX.burst(tr, p.x, p.y, 7, 1.15); else puffBurst(p.x, p.y, p.dvx, p.dvy, 5, 3.0, H.p.team); }
      if (!air && H.wasAir) { if (tr) FX.burst(tr, p.x, p.y, 9, 0.95); else puffBurst(p.x, p.y, p.dvx, p.dvy, 7, 2.0, H.p.team); }
      H.wasAir = air;
      if (tr) { // styled dive trail follows the hero's airborne height as they soar and descend to the court!
        if (dive) FX.trail(tr, H.fxc, p.x, p.y, p.dvx / dl, p.dvy / dl, air ? 0.88 : 0.25 + 0.45 * rt, dt, Math.max(0.22, arcY + 0.24));
        else FX.trailEnd(H.fxc);
      }
      if (!tr && slide && rt > 0.3) { H.acc += dt * 55; while (H.acc >= 1) { H.acc -= 1; puff(p.x - p.dvx * 0.6, p.y - p.dvy * 0.6, 0, 0, 0.5 + Math.random() * 0.5, 0.45, H.p.team); } } else H.acc = 0;
      if (sp > 4.5 && !win) { H.aAcc = (H.aAcc || 0) + dt * (p.inTurbo ? 28 : sp > 6 ? 16 : 9); while (H.aAcc >= 1) { H.aAcc -= 1; puff(p.x - p.dvx * 0.35, p.y - p.dvy * 0.35, -p.vx * 0.1, -p.vy * 0.1, (p.inTurbo ? 0.55 : 0.35) + Math.random() * 0.4, 0.55, p.team, p.inTurbo ? 0xc09bff : null); } } // team sprint ribbon — turns bright electric purple when riding a slingshot lane toward centre!
      const rk = clamp((clamp(sp / 6, 0, 1.55) * 0.74 - 0.3) / 0.3, 0, 1), stride = 1.15 + 0.95 * rk * rk * (3 - 2 * rk), gait = sp > 0.15 ? clamp(sp / stride, 0.5, 3.2) : 0.9; // stride loops/s = ground speed / distance one loop covers (about 1.15 walking, 2.1 sprinting), so planted feet don't skate
      if (athlete && (disc.holder !== p || p.charging || juke || p.stun > 0 || (sp >= 1.85 && H.idleTrk?.kind !== 'summon'))) {
        H.idleHoldT = 0; H.idleTrk = null;
      }
      const activeTrk = disc.holder === p && H.idleTrk ? { kind: H.idleTrk.kind, u: clamp(H.idleTrk.t / H.idleTrk.dur, 0, 1) } : null;
      if (athlete) H.trickPhase = activeTrk?.u ?? 0;
      // Keep holding=true during tricks (only pause on waistOrbit/bootStall/summon) so the hand NEVER snaps/jerks at start or end!
      const holdAnim = disc.holder === p && (athlete || !activeTrk || activeTrk.kind === 'spinAir' || activeTrk.kind === 'flip' || activeTrk.kind === 'boomerang');
      if (athlete && win) dance = win === p.team ? 'Dance_Loop' : null;
      const step = dt * (sim.TS || 1);
      const securing = isReceive(H.move?.kind) && H.move.u < .48 && holdAnim;
      const pumping = H.move?.kind === 'fake' && H.move.u < .68;
      const move = athlete ? advanceMove(H, step, win || p.stun > 0 || juke || activeTrk || (p.charging && !securing && !pumping), dive) : null;
      if (R.ready && approach && approach.remaining < closest) {
        receiver = H;
        closest = approach.remaining;
      }
      if (R.ready && athlete && disc.thrower === p && isThrow(move?.kind)) releaseActor = H;
      const carrier = disc.holder;
      const reaching = athlete && air && carrier && carrier.team !== p.team && carrier.imm <= 0 && !(carrier.jukeT > .03)
        && (carrier.x - p.x) * p.dvx + (carrier.y - p.y) * p.dvy > 0
        && Math.hypot(p.x - carrier.x, p.y - carrier.y) < 3.5;
      const stripTarget = reaching ? carrierGrip() : move?.stripTarget;
      R.update(step, t, { x: p.x, y: p.y, vx: p.vx, vy: p.vy, face: bodyFace, speed01: clamp(sp / 6, 0, 1.55) * 0.74, cadence: gait, alive: true, jetting: dive && pitch > .5, stunned: p.stun > 0, holding: holdAnim, lefty: pLefty, charge: p.charge || 0, celebrate: win === p.team, lose: !!win && win !== p.team, dance, danceRate, trick: activeTrk,
        move, approach, flight, stripTarget, spin: p.spin, freeSolar: p.freeSolar, slip, juke: jukePhase, arenaScale: ATHLETE_SCALE, runningPlay,
        winding: p.windT > 0, defending: carrier && carrier.team !== p.team && Math.hypot(carrier.x - p.x, carrier.y - p.y) < 5,
        redirect: isReceive(move?.kind) && p.charging && (p.freeSolar || G.clock - (p.oneTimerAt ?? -9) < .48),
        pressure: athlete && holdAnim ? pressureSide(p, sim.P, bodyFace) : 0,
        look: athlete && G.mode === 'play' ? bearing(Math.atan2(disc.x - p.x, disc.y - p.y) - bodyFace) : 0,
        incoming: Math.sin(incoming) * .79, aim: runningPlay ? clamp(bearing(aim - bodyFace), -1.35, 1.35) : clamp(bearing(aim - bodyFace), -.6, .6), flick: H.flick,
        cutSide: H.cutSide || 1 });
      if (H.fitting && R.ready) kits.fitBuild(R, cut);
      if (athlete && R.ready) R.ground();
      if (p.tpFx) { puffBurst(p.tpFx[0], p.tpFx[1], 0, 0, 14, 4, p.team); puffBurst(p.x, p.y, 0, 0, 14, 4, p.team); p.tpFx = null; } // a reset jump: a puff where they were, and they pop in at their start spot
      { const x = p.tpT > 0 ? 1 - p.tpT / 0.5 - 1 : 0; g.scale.setScalar(p.tpT > 0 ? Math.max(0.02, 1 + 2.70158 * x * x * x + 1.70158 * x * x) : 1); }
      { // everyone who isn't holding the disc wears a clear ring in their team colour; the carrier trades it for a gold crown; a lone defender holding the 2-pt box gets a subtle clutch pulse
        const carrier = disc.holder === p;
        const ownBy = p.team === 'A' ? BUBBLE_Y : -BUBBLE_Y;
        const loneCrease = !carrier && p.stun <= 0 && Math.hypot(p.x, p.y - ownBy) < BUBBLE && !sim.P.some((q) => q !== p && q.team === p.team && q.stun <= 0 && Math.hypot(q.x, q.y - ownBy) < BUBBLE);
        const pulse = loneCrease ? 0.5 + 0.5 * Math.sin(t * 9) : 0;
        H.ring.material.opacity = p.stun > 0 ? 0.24 : carrier ? 0.42 : loneCrease ? 0.78 + 0.22 * pulse : isMe(p) ? 0.84 : 0.68;
        H.ring.scale.setScalar(carrier ? .84 : loneCrease ? .86 + .05 * pulse : isMe(p) && !broadcast ? .86 : .62);
        if (!carrier) H.ring.material.opacity *= isMe(p) && !broadcast ? .74 : .56;
        H.aura.visible = false;
        H.crown.visible = carrier;
        if (carrier) {
          const pu = .5 + .5 * Math.sin(t * 6), bs = H.beam || 1;
          H.dashes.rotation.y = t * 2.2; H.crown.children[0].scale.setScalar(1 + .06 * pu);
          H.chev.position.y = H.height + .88 + Math.sin(t * 5) * .1; H.charm?.update(t, pu);
          H.pillar.material.uniforms.power.value = .84 + .1 * pu;
          H.pillar.scale.set(bs, 1, bs);
          carrierLight.color.setHex(teamHex(p.team)); carrierLight.intensity = 12 + pu * 1.8;
          carrierLight.position.set(p.x + .85, H.chev.position.y + .95, p.y + .95);
        }
      }
      if (p.stun > 0) { // whatever the attacker picked circles the victim's head
        const sid = p.stunFx || 'stars';
        if (H.stunId !== sid) { if (H.stun) { g.remove(H.stun.group); H.stun.dispose(); } H.stun = makeStun(sid, H.height); H.stunId = sid; g.add(H.stun.group); }
        H.stun.group.visible = true; H.stun.update(t);
      } else if (H.stun) H.stun.group.visible = false;
      H.bubble.visible = p.blockT > 0; if (p.blockT > 0) { H.bubble.scale.setScalar(p.r + 0.7); H.bubble.position.y = 1; }
      if (H.marker) { H.marker.visible = !sim.MENU && !sim.SPECTATING && !broadcast && disc.holder !== p; H.marker.position.y = H.height + 0.75 + Math.sin(t * 4) * 0.12; H.marker.rotation.y = t * 2; }
      if ((p.ovAbsorbT || 0) > 0) { p.ovAbsorbT = Math.max(0, p.ovAbsorbT - dt); if (Math.random() < 0.7) FX.burst('solar', p.x, p.y, 2, 0.85); }
      if ((p.ovHitT || 0) > 0 && Math.random() < 0.7) FX.burst('ember', p.x, p.y, 2, 0.9);
      if ((p.fakeT || 0) > 0.22) { FX.burst('sparkle', p.x, p.y, 3, 1.0); }
      if ((p.trickBoostT || 0) > 0 && Math.random() < 0.45) puff(p.x - p.vx * 0.05, p.y - p.vy * 0.05, 0, 0, 0.45, 0.35, p.team, 0xffe27a);
      if (p.freeSolar && disc.holder === p && Math.random() < 0.45) FX.burst('solar', p.x, p.y, 1, 0.55);
      if (p.charging && p.charge > 0.02 && disc.holder === p) { // charge arc around the holder + fiery Solar Overcharge pulse!
        const v = Math.round(p.charge * 48), ov = (p.overT || 0) > 0;
        if (v !== H.arcV) { H.arcV = v; if (!H.arc) { H.arc = new THREE.Mesh(arcGeo(v), arcMat[p.team]); H.arc.position.y = 0.08; g.add(H.arc); } else H.arc.geometry = arcGeo(v); }
        if (H.arc) {
          H.arc.material = ov ? arcMat.fire : arcMat[p.team];
          if (ov) {
            const fl = 0.5 + 0.5 * Math.sin(t * 34);
            arcMat.fire.color.setHex(0xff5a0a).lerp(tmpC.setHex(0xfff08a), fl).multiplyScalar(2.6);
            H.arc.scale.setScalar(1.06 + 0.16 * fl);
            if (Math.random() < 0.7) FX.burst('solar', disc.x, disc.y, 2, 0.85);
          } else H.arc.scale.setScalar(1);
        }
        if (isMe(p)) {
          if (aimStyle !== lastAimStyle) {
            lastAimStyle = aimStyle;
            const geo = aimStyle === 'brackets' ? aimBrkGeo : aimStyle === 'rail' ? aimRailGeo : aimDotGeo;
            for (const m of aimNodes) m.geometry = geo;
          }
          const sp = ov ? 70 : p.charge < 0.12 ? 8 : 14 + 38 * Math.pow(p.charge, 1.2);
          const rawS = p.charge >= 0.12 ? (p.spin || 0) : 0, spin0 = Math.abs(rawS) >= 0.1 ? rawS : 0;
          const curved = Math.abs(spin0) > 0.1, ck = sim.CURVE_K || 1.38;
          const litN = ov ? AIM_N : Math.max(1, Math.min(AIM_N, Math.ceil(p.charge * AIM_N)));
          const nodeHex = ov ? 0xffa62b : Math.abs(spin0) > 0.65 ? 0xff5cf4 : curved ? 0x26ecff : p.charge > 0.72 ? 0xffe066 : 0x56dcff;
          let ax = p.x, az = p.y, vx = p.aimx * sp, vz = p.aimy * sp, s = spin0;
          const stepT = 0.055;
          const phase = (t * (2.6 + p.charge * 3.8)) % 1;
          for (let i = 0; i < AIM_N; i++) {
            const subSteps = 3, dtS = stepT / subSteps;
            for (let k = 0; k < subSteps; k++) {
              if (Math.abs(s) > 0.02) { const a = s * ck * Math.min(1, sp / 24) * dtS, c = Math.cos(a), sn = Math.sin(a), nvx = vx * c - vz * sn; vz = vx * sn + vz * c; vx = nvx; s *= Math.exp(-0.55 * dtS); }
              const stepDist = (i === 0 ? 1.45 : 1.0) / subSteps, vl = Math.hypot(vx, vz) || 1;
              ax += (vx / vl) * stepDist; az += (vz / vl) * stepDist;
            }
            const nd = aimNodes[i];
            nd.visible = i < litN;
            if (nd.visible) {
              const vl = Math.hypot(vx, vz) || 1;
              nd.position.set(ax + (vx / vl) * phase * 0.35, 0.14, az + (vz / vl) * phase * 0.35);
              nd.rotation.y = Math.atan2(vx, vz);
              const baseSc = aimStyle === 'dots' ? (0.55 + (i / AIM_N) * 0.55) : (0.72 + (i / AIM_N) * 0.22);
              nd.scale.setScalar(baseSc * (ov ? 1.22 : 1));
              nd.material.color.setHex(nodeHex).multiplyScalar(ov ? 2.5 : 1.8);
              nd.material.opacity = (0.94 - (i / AIM_N) * 0.36) * (ov ? 1 : 0.88);
            }
          }
          aimGrp.visible = true;
        }
      } else if (H.arc) { g.remove(H.arc); H.arc = null; H.arcV = -1; if (isMe(p)) aimGrp.visible = false; }
    }

    stepPuffs(dt); FX.step(dt);
    // disc
    // Pin the rim to the hand until release, then follow the simulated disc.
    const held = !!disc.holder, athleteFlight = !trialAthlete || trialAthlete === 'ace';
    const dy = athleteFlight && (held || disc.thrower || disc.vx || disc.vy) ? 1.22 * ATHLETE_SCALE : held ? 1.15 : .95;
    if (!held) carrierLight.intensity = 0;
    else if (G.exhibition) carrierLight.intensity *= .46;
    let dtx = disc.x, dty = dy, dtz = disc.y, tiltT = 0;
    const HH = held ? heroes.find((h) => h.p === disc.holder) : null;
    const hLefty = !!(HH && (HH.p.lefty ?? (isMe(HH.p) && sim.PICK?.lefty)));
    const hand = HH ? (hLefty ? (HH.R.hands.l || HH.R.hands.r) : HH.R.hands.r) : null;
    const sideS = hLefty ? -1 : 1;
    // Living 3D Idle Disc-Holder Tricks (5 crisp, zero-jerk flourishes + quick Summon Disc snap!) — instant frame-0 cancel on move/charge/throw!
    const IDLE_TRICKS = ['spinAir', 'flip', 'boomerang', 'waistOrbit', 'bootStall'];
    let athleteTrick;
    let trkAct = null, trkU = 0;
    if (HH && hand) {
      const hp = HH.p, hSp = Math.hypot(hp.vx, hp.vy);
      const isSummon = HH.idleTrk?.kind === 'summon';
      const calm = G.mode === 'play' && !hp.charging && !(hp.jukeT > 0) && hp.stun <= 0 && !hp.freeSolar && (isSummon || hSp < 1.85);
      if (calm) {
        HH.idleHoldT = (HH.idleHoldT || 0) + dt;
        if (!HH.idleTrk && HH.idleHoldT >= 1.55) {
          const pool = IDLE_TRICKS.filter((k) => k !== HH.lastTrk);
          const pick = pool[(Math.random() * pool.length) | 0];
          HH.idleTrk = { kind: pick, t: 0, dur: tricks[pick] };
          HH.lastTrk = pick;
        }
        if (HH.idleTrk) {
          HH.idleTrk.t += dt;
          if (HH.idleTrk.t >= HH.idleTrk.dur) { HH.idleTrk = null; HH.idleHoldT = -0.35; }
          else { trkAct = HH.idleTrk.kind; trkU = HH.idleTrk.t / HH.idleTrk.dur; }
        }
      } else {
        HH.idleHoldT = 0;
        HH.idleTrk = null;
      }
      const socket = HH.R.discSocket?.visible ? HH.R.discSocket : null;
      (socket || hand).getWorldPosition(handV);
      const fa = HH.face, ch = hp.charge || 0;
      const fx = Math.sin(fa), fz = Math.cos(fa), rx = Math.cos(fa), rz = -Math.sin(fa);
      const grip = socket ? 0 : HH.R.hero.motion ? GRIP_OFFSET * ATHLETE_SCALE : .22;
      const baseX = handV.x + fx * grip, baseZ = handV.z + fz * grip, baseY = Math.max(.18, handV.y);
      dtx = baseX; dtz = baseZ; dty = baseY;
      tiltT = socket ? socket.rotation.z : bankAngle(ch, hLefty);
      if (HH.R.hero.motion && trkAct && trkAct !== 'summon') {
        const local = v => {
          const x = (v.x - hp.x) / ATHLETE_SCALE, z = (v.z - hp.y) / ATHLETE_SCALE;
          return { x: x * rx + z * rz, y: v.y / ATHLETE_SCALE, z: x * fx + z * fz };
        };
        const toe = hLefty ? HH.R.bones.toeL : HH.R.bones.toeR;
        athleteTrick = trickDisc(trkAct, HH.trickPhase, hLefty, local(handV.set(baseX, baseY, baseZ)), local(toe.getWorldPosition(vDir)));
        dtx = hp.x + (fx * athleteTrick.z + rx * athleteTrick.x) * ATHLETE_SCALE;
        dtz = hp.y + (fz * athleteTrick.z + rz * athleteTrick.x) * ATHLETE_SCALE;
        dty = athleteTrick.y * ATHLETE_SCALE;
      } else if (trkAct === 'spinAir') {
        // Lock horizontal hover offset on frame 1 so the spinning disc sits rock-solid straight above the raised palm (ZERO sideways jerk!)
        if (HH.idleTrk.bx == null) { HH.idleTrk.bx = baseX - hp.x; HH.idleTrk.bz = baseZ - hp.y; }
        const env = smooth(0, 0.18, trkU) * smooth(1, 0.82, trkU);
        dtx = lerp(baseX, hp.x + HH.idleTrk.bx, env * 0.7);
        dtz = lerp(baseZ, hp.y + HH.idleTrk.bz, env * 0.7);
        dty = baseY + 0.38 * env + Math.sin(t * 10) * 0.025 * env;
        if (Math.random() < 0.24 * env) puff(dtx, dtz, 0, 0, 0.2, 0.2, hp.team, 0xffffff);
      } else if (trkAct === 'flip') {
        // Fast pure-gravity coin flip (always moving up or down, NEVER hovers!) — 2 clean flips right back into palm!
        const arc = 4 * trkU * (1 - trkU);
        dtx = baseX + fx * arc * 0.12;
        dtz = baseZ + fz * arc * 0.12;
        dty = baseY + arc * 1.18;
      } else if (trkAct === 'boomerang') {
        // Lock launch anchor & face on frame 1 so arm motion never tugs the mid-air disc!
        if (HH.idleTrk.bx == null) { HH.idleTrk.bx = baseX - hp.x; HH.idleTrk.bz = baseZ - hp.y; HH.idleTrk.by = baseY; HH.idleTrk.fx = fx; HH.idleTrk.fz = fz; HH.idleTrk.rx = rx; HH.idleTrk.rz = rz; }
        const out = Math.sin(trkU * Math.PI);
        const curve = Math.sin(trkU * Math.PI * 2) * 0.30 * sideS * out;
        const ax = hp.x + HH.idleTrk.bx, az = hp.y + HH.idleTrk.bz, ay = HH.idleTrk.by;
        const fx0 = HH.idleTrk.fx, fz0 = HH.idleTrk.fz, rx0 = HH.idleTrk.rx, rz0 = HH.idleTrk.rz;
        dtx = lerp(baseX, ax + fx0 * (out * 2.55) + rx0 * curve, out);
        dtz = lerp(baseZ, az + fz0 * (out * 2.55) + rz0 * curve, out);
        dty = lerp(baseY, ay + out * 0.22, out);
        if (out > 0.25 && Math.random() < 0.35) puff(dtx, dtz, 0, 0, 0.24, 0.22, hp.team);
      } else if (trkAct === 'waistOrbit') {
        // Capture exact start angle ONCE on frame 1 so swinging arms never yank the orbit mid-loop!
        if (HH.idleTrk.startAng == null) {
          const hdx = baseX - hp.x, hdz = baseZ - hp.y;
          HH.idleTrk.startAng = Math.atan2(hdz, hdx);
          HH.idleTrk.startRad = Math.max(0.55, Math.hypot(hdx, hdz));
          HH.idleTrk.startY = baseY;
        }
        const env = smooth(0, 0.14, trkU) * smooth(1, 0.86, trkU);
        const ang = HH.idleTrk.startAng + trkU * Math.PI * 2 * sideS;
        const rad = lerp(HH.idleTrk.startRad, 0.86, env);
        dtx = hp.x + Math.cos(ang) * rad;
        dtz = hp.y + Math.sin(ang) * rad;
        dty = lerp(HH.idleTrk.startY, 1.04 + Math.sin(trkU * Math.PI * 2) * 0.16, env);
        if (Math.random() < 0.25) puff(dtx, dtz, 0, 0, 0.22, 0.2, hp.team);
      } else if (trkAct === 'bootStall') {
        // Kicked cleanly OUT IN FRONT & lifted clear above the toes (ZERO body or toe clipping!)
        let footX = hp.x + fx * 0.84 + rx * (0.20 * sideS), footZ = hp.y + fz * 0.84 + rz * (0.20 * sideS), footY = 0.54;
        const domFoot = hLefty ? HH.R.bones?.footL : HH.R.bones?.footR;
        if (domFoot) {
          domFoot.getWorldPosition(vDir);
          const fProj = (vDir.x - hp.x) * fx + (vDir.z - hp.y) * fz;
          const push = Math.max(0.24, 0.84 - fProj);
          footX = vDir.x + fx * push; footZ = vDir.z + fz * push; footY = Math.max(0.42, vDir.y + 0.26);
        }
        if (trkU < 0.22) {
          const k = trkU / 0.22, e = k * k;
          dtx = lerp(baseX, footX, e); dtz = lerp(baseZ, footZ, e); dty = lerp(baseY, footY, e);
        } else if (trkU < 0.58) {
          dtx = footX; dtz = footZ; dty = footY + Math.sin(t * 14) * 0.02;
          if (Math.random() < 0.28) puff(dtx, dtz, 0, 0, 0.2, 0.18, hp.team, 0xffffff);
        } else {
          const k = (trkU - 0.58) / 0.42;
          const arc = 4 * k * (1 - k) * 0.92;
          dtx = lerp(footX, baseX, k); dtz = lerp(footZ, baseZ, k); dty = lerp(footY, baseY, k) + arc;
          if (k < 0.14) FX.burst('sparkle', footX, footZ, 2, 0.8);
        }
      } else if (trkAct === 'summon') {
        if (trkU >= 0.44 && !HH.idleTrk.popped) {
          HH.idleTrk.popped = true;
          FX.burst('sparkle', dtx, dtz, 7, 1.3);
          puffBurst(dtx, dtz, 0, 0, 5, 1.8, hp.team);
        }
      }
    }
    let releaseGrip = null;
    if (hand) discG.position.set(dtx, dty, dtz);
    else {
      discG.position.set(disc.x, lerp(discG.position.y || dty, dty, 1 - Math.exp(-dt * 14)), disc.y);
      if (!disc.frozen && !disc.bank && releaseActor?.R.discSocket.visible) {
        const release = releaseActor.move;
        if (release.u < releasePoint) {
          releaseGrip = releaseActor.R.discSocket;
          releaseGrip.getWorldPosition(discG.position);
        }
        else {
          // Preserve flight velocity. Blending from a stationary hand to
          // a receding target used to double the speed mid-pass.
          if (!release.offset) {
            release.offset = releaseActor.R.discSocket.getWorldPosition(new THREE.Vector3()).sub(discG.position);
            release.offset.y = 0;
            release.at = disc.throwT;
          }
          discG.position.addScaledVector(release.offset, Math.max(0, 1 - (disc.throwT - release.at) / .15));
        }
      }
      // A receiver can start preparing before the disc even leaves the
      // thrower's hand. Only draw it into the catch for the final approach.
      if (!disc.frozen && receiver?.R.discSocket.visible && closest < .09) {
        const catchWeight = 1 - smooth(0, .09, closest);
        discG.position.lerp(receiver.R.discSocket.getWorldPosition(handV), catchWeight);
      }
    }
    if (trkAct === 'summon') {
      const k = clamp((trkU - 0.44) / 0.34, 0, 1);
      const popSc = k <= 0 ? 0.001 : k < 0.65 ? (k / 0.65) * 1.16 : 1.16 - ((k - 0.65) / 0.35) * 0.16;
      discG.scale.setScalar(popSc);
    } else if (!disc.frozen) {
      discG.scale.setScalar(1);
    }
    if (disc.frozen) { // a scored disc tumbles in place in every direction, faster and faster during the charge, then settles flat and slow
      { const x = G.discPop > 0 ? -G.discPop / 0.5 : 0; discG.scale.setScalar(G.discPop > 0 ? Math.max(0.02, 1 + 2.70158 * x * x * x + 1.70158 * x * x) : 1); }
      const w = pOn ? (3 + 40 * pCharge * pCharge) * (0.1 + 0.9 * pOut) : 1.2, wild = pOn ? smooth(0.1, 0.6, pOut) * smooth(0.15, 0.9, pAge) : 0, wv = Math.min(w, 20); // once the show starts the disc tumbles fast around all three axes at once, then settles flat
      pSpin += dt * w; pSpinX += dt * wv * 0.78 * wild; pSpinZ += dt * wv * 0.53 * wild;
      qFlat.setFromAxisAngle(vDir.set(0, 1, 0), pSpin); qWild.setFromEuler(pEul.set(pSpinX, pSpin, pSpinZ, 'XYZ')); discTilt.quaternion.copy(qFlat).slerp(qWild, wild); discG.rotation.y = 0;
    } else if (releaseGrip || (held && HH?.R.discSocket?.visible && !trkAct)) {
      discG.rotation.y = 0;
      (releaseGrip || HH.R.discSocket).getWorldQuaternion(discTilt.quaternion);
    } else if (trkAct) {
      discG.rotation.y = HH ? HH.face : 0;
      if (athleteTrick) {
        discTilt.rotation.set(athleteTrick.pitch, 0, athleteTrick.tilt);
        discTilt.rotateY(athleteTrick.spin);
        if (athleteTrick.grip && HH.R.discSocket.visible) {
          qFlat.setFromAxisAngle(vDir.set(0, 1, 0), -discG.rotation.y);
          discTilt.quaternion.slerp(HH.R.discSocket.getWorldQuaternion(qWild).premultiply(qFlat), athleteTrick.grip);
        }
      }
      else if (trkAct === 'spinAir') { discTilt.rotation.set(0.14, (spinY += dt * 28), 0.08); }
      else if (trkAct === 'flip') { discTilt.rotation.set(trkU * Math.PI * 4, 0, 0.18); } // exactly 2 clean flips!
      else if (trkAct === 'boomerang') { discTilt.rotation.set(0.12, (spinY -= dt * 30), 0.10); }
      else if (trkAct === 'bootStall') { discTilt.rotation.set(trkU > 0.58 ? ((trkU - 0.58) / 0.42) * Math.PI * 4 : 0.04, (spinY += dt * 24), 0.05); }
      else { discTilt.rotation.set(0.24, (spinY += dt * 18), 0.20); }
    } else {
      const spCurv = held ? 0 : (disc.spin || 0), fSpd = Math.hypot(disc.vx, disc.vy);
      if (!held && Math.abs(spCurv) > 0.04 && fSpd > 6) {
        // physically bank the disc into its curve (hyzer/anhyzer tilt) and spin it faster so the curve reads cleanly in flight
        discG.rotation.y = Math.atan2(disc.vx, disc.vy);
        discTilt.rotation.z = lerp(discTilt.rotation.z, -spCurv * 0.48, 1 - Math.exp(-dt * 16));
        discTilt.rotation.x = 0;
        discTilt.rotation.y = (spinY += dt * (11 + Math.abs(spCurv) * 16) * Math.sign(spCurv));
      } else {
        discG.rotation.y = held ? (HH ? HH.face : 0) : (spinY = t * 9);
        discTilt.rotation.z = held ? tiltT : lerp(discTilt.rotation.z, 0, 1 - Math.exp(-dt * 12)); discTilt.rotation.x = 0;
        discTilt.rotation.y = 0;
      }
    }
    const lt = disc.lastTeam, isOvHold = held && ((disc.holder.overT || 0) > 0 || !!disc.holder.freeSolar), isOvFly = !held && (disc.overcharge || 0) > 0;
    const isGoalFire = pOn && (partyFire || (disc.frozen && (disc.overcharge || 0) > 0));
    const fSpdNow = Math.hypot(disc.vx, disc.vy);
    const ovStage = isOvFly ? (disc.overcharge >= 2 ? 1.0 : 0.78) : 0;
    const ovHeat = (isOvHold || isGoalFire) ? 1 : isOvFly ? clamp((fSpdNow - 30) / 26, 0.25, 1) * ovStage : 0;
    const baseHex = lt === 'A' ? CA : lt === 'B' ? CB : 0xb9c4da;
    if (ovHeat > 0.02) {
      // Smoothly cool from fiery solar gold-orange back into crisp team color as it slows/bounces (no bloated size or wobble!)
      const fireCol = tmpC.setHex(0xff6b1a).lerp(hazeC.setHex(0xffe888), 0.35);
      discRingMat.color.setHex(baseHex).lerp(fireCol, ovHeat).multiplyScalar((1.6 + ovHeat * 1.35) + 3 * pCharge * pOut);
      discHalo.material.color.setHex(lt === 'A' ? CA : lt === 'B' ? CB : 0xdfe6f5).lerp(fireCol, ovHeat);
      if ((held && disc.holder?.freeSolar) || isGoalFire) {
        // Keep fiery discs visibly burning with live ember & solar sparks (both in Goalie hands and spinning inside the goal!)
        const rate = isGoalFire ? 0.92 : 0.72;
        if (Math.random() < rate) FX.burst('ember', discG.position.x, discG.position.z, isGoalFire ? 2 : 1, isGoalFire ? 1.05 : 0.75);
        if (Math.random() < (isGoalFire ? 0.75 : 0.45)) FX.burst('solar', discG.position.x, discG.position.z, isGoalFire ? 2 : 1, isGoalFire ? 0.95 : 0.55);
      }
    } else {
      discRingMat.color.setHex(baseHex).multiplyScalar(1.6 + 3 * pCharge * pOut);
      discHalo.material.color.setHex(lt === 'A' ? CA : lt === 'B' ? CB : 0xdfe6f5);
    }
    { // the score show: the disc stops dead and floats up, spins faster and faster with no light at all, then a few beams switch on, then a few more, then the full fan; if scored while fiery, ALL beams blaze in yellows, oranges and reds!
      const other = lt === 'A' ? CB : CA, team = lt === 'A' ? CA : lt === 'B' ? CB : 0xffffff;
      const pal = isGoalFire
        ? [0xfff078, 0xffc82e, 0xff8a1f, 0xff5114, 0xff2200, 0xffaa22, 0xffe45e, 0xff3b0f]
        : [team, 0xff2bd6, 0x00f5ff, 0x8bff1f, 0xfff200, 0xb44cff, 0xff8a1f, other];
      const env = pOn && pAge >= DROP ? pOut : 0, beat = Math.max(0, pAge - DROP) * 2.13, bi = Math.floor(beat), kick = pOn && pAge > DROP ? Math.pow(1 - (beat - bi), 2) * Math.min(1, (beat - bi) * 12 + 0.35) : 0, ci = bi; // kick: a flash at the start of every beat
      if (pOn && !DBG_CHEER) partyT = Math.max(0, partyT - dt); // &cheer holds the show for screenshots
      if (dropPend && pOn && pAge >= DROP) { dropPend = false; flashT = 1.6; cheerT = 4; waveT = 0; crowd.burst(flashSide); } // the drop: second shockwave, the floor ripples, the crowd erupts
      rayMesh.visible = env > 0.01; haze.visible = false;
      if (rayMesh.visible) {
        if (!rayWalls.length || partyFresh) { buildRayWalls(); partyFresh = false; }
        rayMat.uniforms.uAsp.value = camera.aspect; rayMat.uniforms.uT.value = t;
        const y0 = discG.position.y;
        let seg = 0;
        for (let kk = 0; kk < BORD.length; kk++) { // light is instant: a beam simply switches on at full length. Like a CD catching a lamp: a few glints, then a few more, then the full fan
          const k = BORD[kk], t0 = DROP + BAT[kk], lk = smooth(t0, t0 + 0.16, pAge);
          if (lk < 0.001) continue;
          vDir.set(Math.cos(k * 0.5236), 0, Math.sin(k * 0.5236)).applyQuaternion(discTilt.quaternion);
          const h = Math.hypot(vDir.x, vDir.z), lev = lk;
          let ox = disc.x, oy = disc.y, y = y0, dx = h > 1e-3 ? vDir.x / h : 1, dy = h > 1e-3 ? vDir.z / h : 0, s = clamp(vDir.y / Math.max(h, 1e-3), -(y0 - 0.1) / 9, 0.3), pw = 1, left = BEAM_LEN; // beams run nearly level: a downward one meets the floor far from the disc, an upward one sails out over the walls, so every bounce is on something real
          pTmp.setHex(pal[(kk + ci) % pal.length]);
          for (let b = 0; b < MAXB && left > 0.3; b++) {
            const [d, nx, ny, kr] = castRay(ox, oy, dx, dy, y, s), tf = s < 0 ? (0.1 - y) / s : 1e9, tc = 1e9, tr = roofHit(ox, oy, dx, dy, y, s), tv = Math.min(tf, tc, tr), vert = tv < d; // tv: plan distance to the floor, glass roof or tunnel lid
            const len = Math.min(vert ? tv : d, left), ex = ox + dx * len, ey = oy + dy * len, y1 = y + s * len;
            const p = seg * 12, q = seg * 8, i0 = pw * env * lev * (((bi + kk) & 1) === 0 ? 1 + 0.7 * kick : 0.5 + 0.35 * kick), i1 = i0 * 0.97;
            for (let v = 0; v < 4; v++) { rb.aP.set([ox, y, oy], p + v * 3); rb.aQ.set([ex, y1, ey], p + v * 3); rb.aC.set([pTmp.r, pTmp.g, pTmp.b], p + v * 3); rb.aBB.set([i0, i1], q + v * 2); rb.aL.set([BEAM_LEN - left, BEAM_LEN - left + len], q + v * 2); }
            seg++; left -= len;
            if (len < (vert ? tv : d) - 1e-6) break;
            if (vert) { s = -s; ox = ex; oy = ey; y = y1; pw *= tv === tr ? 0.7 : 0.9; }
            else { const dn = dx * nx + dy * ny; dx -= 2 * dn * nx; dy -= 2 * dn * ny; ox = ex + dx * 0.03; oy = ey + dy * 0.03; y = y1; pw *= kr; }
          }
        }
        for (let s = seg; s < MAXSEG; s++) { const p = s * 12; rb.aBB.fill(0, s * 8, s * 8 + 8); rb.aP.fill(0, p, p + 12); rb.aQ.fill(0, p, p + 12); }
        for (const key2 of ['aP', 'aQ', 'aC', 'aBB', 'aL']) rbGeo.attributes[key2].needsUpdate = true;
      }
      bloom.strength = mood.bloom * (1 - 0.82 * env); // keep celebration laser beams razor-sharp!
      if (pOn) { discHalo.scale.setScalar(1.2 + 0.7 * pCharge * pOut + 0.4 * kick * env); pTmp.setHex(pal[pAge < DROP ? 0 : (bi + 1) % pal.length]); hazeD.lerp(pTmp, 1 - Math.exp(-dt * 10)); discHalo.material.color.copy(hazeD); }
      else discHalo.scale.setScalar(disc.frozen ? lerp(discHalo.scale.x, 1.6, 1 - Math.exp(-dt * 3)) : 3.5 * DISC_RADIUS);
    }
    drawScoreboard(); drawLintels();
    discShadow.position.set(discG.position.x, 0.03, discG.position.z);
    discShadow.scale.setScalar(2.5 * DISC_RADIUS * Math.max(.2, 1 - (discG.position.y / (athleteFlight ? ATHLETE_SCALE : 1) - .9) * .2));
    { discHalo.material.opacity = disc.frozen ? (pOn ? 0.16 : 0.4) : 0.22; }
    const rim = discG.position;
    if (athleteFlight) {
      if (held || releaseGrip || G.mode !== 'play') rimTrail.length = 0;
      const sample = rimTrail.length === TRAIL ? rimTrail.shift() : [];
      sample[0] = rim.x; sample[1] = rim.z; sample[2] = rim.y;
      rimTrail.push(sample);
    }
    const tr = athleteFlight ? rimTrail : disc.trail, spd = Math.hypot(disc.vx, disc.vy), show = !held && !releaseGrip && spd > 5 && tr.length > 2, wakeShow = show && (spd > 30 || !!disc.overcharge);
    const isOT = !!disc.oneTimer && show, isOV = !!disc.overcharge && show;
    if (isOT && !render._wasOT) { FX.burst('hit', rim.x, rim.z, 9, 1.45); crowd.hype(disc.y, 0.95); }
    if (isOV && !render._wasOV) {
      FX.burst('solar', rim.x, rim.z, 20, 1.8); FX.burst('ember', rim.x, rim.z, 14, 1.5);
      crowd.hype(disc.y, 1.0);
      // Localized crisp 6.5 m heat-wave pop right around the release point (never washing across the whole stadium!)
      render._ovShockT = 0.001; render._ovShockC = [rim.x, rim.z];
    }
    if (isOV) {
      const dl = Math.max(0.1, spd);
      FX.trail('fire', render._ovFx || (render._ovFx = {}), rim.x, rim.z, -disc.vx / dl, -disc.vy / dl, 1.0, dt);
      if (Math.random() < 0.75) FX.burst('solar', rim.x, rim.z, 3, 1.1);
    }
    render._wasOT = isOT; render._wasOV = isOV;
    // Detect big stuns & clutch goalie saves to ripple the outer stadium stands (never distracting on the court!)
    let stunCount = 0;
    for (const q of sim.P) if (q.stun > 0) stunCount++;
    if (stunCount > (render._stuns || 0)) crowd.hype(disc.y, 0.78);
    render._stuns = stunCount;
    if (!held && render._prevSpd > 24 && spd < 10 && Math.abs(disc.y) > 25) crowd.hype(disc.y, 0.85); // clutch save / deflection near goal!
    render._prevSpd = spd;
    trail.visible = show;
    if (show) {
      const n = tr.length, c = tmpC.setHex(lt === 'A' ? CA : lt === 'B' ? CB : 0xdfe6f5);
      if (isOT && !isOV) c.lerp(hazeC.setHex(0xffe066), 0.72);
      // Sleek, precise flame ribbon (no bloated width or wobble!) that cools smoothly into normal team color as speed drops
      const heat = isOV ? clamp((spd - 30) / 26, 0.25, 1) * (disc.overcharge >= 2 ? 1.0 : 0.78) : 0;
      const wMul = isOV ? (1 + 0.28 * heat) : isOT ? 1.24 : 1, bMul = isOV ? (1.6 + 1.35 * heat) : isOT ? 2.2 : 1.6;
      for (let i = 0; i < TRAIL; i++) {
        const j = Math.min(n - 1, Math.max(0, i - (TRAIL - n))), q = tr[j], q2 = tr[Math.min(n - 1, j + 1)], q0 = tr[Math.max(0, j - 1)];
        trailV.set(q2[0] - q0[0], 0, q2[1] - q0[1]); const l = Math.hypot(trailV.x, trailV.z) || 1, nx = -trailV.z / l, nz = trailV.x / l, f = i / (TRAIL - 1);
        const w = DISC_RADIUS * (.1 + .8 * f) * wMul, y = q[2] ?? rim.y;
        const o = i * 6;
        trailPos[o] = q[0] + nx * w; trailPos[o + 1] = y; trailPos[o + 2] = q[1] + nz * w;
        trailPos[o + 3] = q[0] - nx * w; trailPos[o + 4] = y; trailPos[o + 5] = q[1] - nz * w;
        const b = f * f * bMul;
        if (heat > 0.02) {
          const rF = f > 0.72 ? 1.0 : f > 0.35 ? 1.0 : 0.78;
          const gF = f > 0.76 ? 0.92 : f > 0.4 ? 0.48 + (f - 0.4) * 1.05 : 0.16 + f * 0.7;
          const bF = f > 0.8 ? 0.58 : f > 0.48 ? 0.1 : 0.02;
          trailCol[o] = trailCol[o + 3] = lerp(c.r, rF, heat) * b;
          trailCol[o + 1] = trailCol[o + 4] = lerp(c.g, gF, heat) * b;
          trailCol[o + 2] = trailCol[o + 5] = lerp(c.b, bF, heat) * b;
        } else {
          trailCol[o] = trailCol[o + 3] = c.r * b; trailCol[o + 1] = trailCol[o + 4] = c.g * b; trailCol[o + 2] = trailCol[o + 5] = c.b * b;
        }
      }
      trailGeo.attributes.position.needsUpdate = true; trailGeo.attributes.color.needsUpdate = true;
    }
    // feed the wake: subtle, crisp heat-haze distortion around fast / flaming discs (no heavy wobble)
    wakePass.enabled = wakeShow && (wakeOn || isOV);
    if (wakePass.enabled) {
      const pts = wakePass.uniforms.uPts.value, n = tr.length, fade = isOV ? 1.25 * clamp((spd - 36) / 22, 0.25, 1) : clamp((spd - 30) / 14, 0, 1);
      for (let i = 0; i < WAKE_N; i++) {
        const q = tr[n - 1 - i * 2];
        if (!q) { pts[i].z = 0; continue; }
        wakeV.set(q[0], q[2] ?? .5, q[1]).project(camera);
        pts[i].set(wakeV.x * 0.5 + 0.5, wakeV.y * 0.5 + 0.5, (1 - i / WAKE_N) * fade);
      }
      wakePass.uniforms.uAsp.value = camera.aspect; wakePass.uniforms.uT.value = t;
    }

    // goal flash
    const sum = G.score.A + G.score.B;
    if (sum !== scoreSum) {
      if (sum > scoreSum && G.mode === 'goal') {
        wrapStart = t; wrapSide = G.next;
        flashT = 1.6; partyTot = (sim.MENU ? 5.4 : partyDur) + (G.rep ? REPORT_LEN : 0); partyT = partyTot; partyFresh = true; partyFire = Boolean(disc.overcharge || render._wasOV); dropPend = true; boomT = -BOOM_AT; flashSide = G.next < 0 ? 0 : 1;
      } else wrapStart = -Infinity;
      scoreSum = sum;
    }
    for (const { s, wrap, lit } of fadeSets) {
      const surge = s === wrapSide ? clamp(1 - (t - wrapStart) / SURGE_SECONDS, 0, 1) : 0;
      wrap.setSurge(surge);
      if (surge) lit.color.multiplyScalar(1 + surge * 1.6);
    }
    beams.forEach((b, i) => { const on = false; b.visible = on; if (on) { b.material.opacity = Math.min(0.8, flashT * 0.7); b.scale.set(1 + (1.6 - flashT) * 0.3, 1, 1 + (1.6 - flashT) * 0.3); } });
    flashT = Math.max(0, flashT - dt); cheerT = Math.max(0, cheerT - dt); if (DBG_CHEER) { cheerT = 4; flashSide = 0; }
    membranes.forEach((m, i) => { m.material.uniforms.uFlash.value = i === flashSide ? 0.5 * Math.max(0, flashT) / 1.6 : 0; });
    groundU.uT.value = t;
    waveT += dt; groundU.uWave.value = waveT < 1.5 ? waveT / 1.5 : 2;
    // the crowd gets louder the closer the disc is to a goal and the faster it flies
    const exTarget = clamp(0.12 + smooth(24, 35, Math.abs(disc.y)) * 0.55 + clamp(Math.hypot(disc.vx, disc.vy) / 28, 0, 1) * 0.3, 0, 1);
    excite = lerp(excite, exTarget, 1 - Math.exp(-dt * 2.5));
    crowd.update(t, dt, { cheerSide: flashSide, cheer: Math.min(1, cheerT * 0.9), excite, dim: lerp(1, 0.55, mood.dk), vh: canvas.height });
    for (const d of discs) { d.rotation.y += dt * d.userData.sp; d.rotation.z = Math.sin(t * 0.4 + d.userData.ph) * 0.35; d.rotation.x = 0.5 + Math.cos(t * 0.3 + d.userData.ph) * 0.2; }

    { boomT += dt; const age = Math.max(0, boomT), on1 = !!disc.frozen && boomT >= 0 && boomT < 1.6, on2 = waveT < 1.5 && !!disc.frozen, U = shockPass.uniforms; // first ripple at the instant of impact, a bigger one at the drop
      shockPass.enabled = on1 || on2;
      if (shockPass.enabled) { camera.updateMatrixWorld(); U.uVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); U.uInv.value.copy(U.uVP.value).invert(); U.uCam.value.copy(camera.position); U.uC.value.set(disc.x, disc.y); U.uW0.value.set(1.5 + age * 24, 1.3 + age * 2.2, on1 ? Math.pow(Math.max(0, 1 - age / 1.6), 1.4) : 0); U.uW1.value.set(waveT * 30, 2 + waveT * 3, on2 ? Math.pow(Math.max(0, 1 - waveT / 1.5), 1.2) * 1.15 : 0); } }
    { const Z = sim.ZN; // zone warning ring + the colourless energy wave that throws opponents out of the area
      if (Z) {
        if (Z.ev.id !== zoneEv) { zoneEv = Z.ev.id; zoneT = 0; zoneC = [0, Z.ev.T === 'A' ? GY : -GY]; }
        ['A', 'B'].forEach((T, i) => { const m = zoneRings[i], f = G.mode === 'play' ? clamp(Z[T].t / 3, 0, 1) : 0, hot = f > 0 || (Z[T].lock && G.mode === 'play'); m.visible = hot; if (hot) m.material.opacity = f > 0 ? 0.25 + f * 0.5 * (0.6 + 0.4 * Math.sin(t * (10 + f * 14))) : 0.18; });
      }
      zoneT += dt; const U = shockPass.uniforms, zon = zoneT < 1, was = shockPass.enabled;
      if (render._ovShockT > 0) render._ovShockT += dt;
      const ovOn = render._ovShockT > 0 && render._ovShockT < 0.36;
      if (!ovOn) render._ovShockT = 0;
      shockPass.enabled = was || zon || ovOn;
      if (zon) { if (!was) { camera.updateMatrixWorld(); U.uVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); U.uInv.value.copy(U.uVP.value).invert(); U.uCam.value.copy(camera.position); U.uW0.value.z = U.uW1.value.z = 0; } U.uC2.value.set(zoneC[0], zoneC[1]); U.uW2.value.set(zoneT * 26, 1.8 + zoneT * 2, Math.pow(1 - zoneT, 1.1) * 1.25); }
      else if (ovOn) { const f = render._ovShockT / 0.36; if (!was) { camera.updateMatrixWorld(); U.uVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); U.uInv.value.copy(U.uVP.value).invert(); U.uCam.value.copy(camera.position); U.uW0.value.z = U.uW1.value.z = 0; } U.uC2.value.set(render._ovShockC[0], render._ovShockC[1]); U.uW2.value.set(0.8 + f * 5.8, 0.9 + f * 0.9, Math.pow(1 - f, 1.3) * 0.95); }
      else U.uW2.value.z = 0;
    }
    // In 144Hz MAX (comp) mode, bypass EffectComposer + 13 UnrealBloomPass render targets whenever no screen shockwave is active -> pure raw 200-400+ FPS!
    try {
      if (gfxCfg.directComp && !shockPass.enabled && !wakePass.enabled) renderer.render(scene, camera);
      else composer.render();
    } catch (e) { stats.err = (stats.err || 0) + 1; if (stats.err < 3) console.error('render', e); }
    review?.capture(G, heroes, discTilt, discRingMat.color);
    stats.ms = performance.now() - t0; stats.avg = lerp(stats.avg, stats.ms, 0.05);
  }
  const pv = new THREE.Vector3(); const project = (x, y, z) => { pv.set(x, y, z).project(camera); return [(pv.x + 1) / 2, (1 - pv.y) / 2]; }; // world point to 0..1 screen position
  async function prewarm(onStep = () => {}) {
    const yieldTick = () => new Promise((r) => setTimeout(r, 16));
    onStep(0.28, 'Preparing arena lighting…');
    await yieldTick();
    getHeroEnv();
    warmStuns();
    await yieldTick();
    syncHeroes();
    const list = heroes.slice(), total = Math.max(1, list.length);
    let done = 0;
    onStep(0.34, `Loading team heroes (0/${total})…`);
    await Promise.all(list.map((H) => new Promise((res) => {
      let settled = false;
      const fin = () => { if (settled) return; settled = true; done++; onStep(0.34 + (done / total) * 0.40, `Loading team heroes (${done}/${total})…`); res(); };
      H.R.whenReady(fin);
      setTimeout(fin, 4500);
    })));
    // Unhide all latent FX/stuns/ghosts and warm up shaders in small per-frame batches so the main thread stays responsive for disc drags & UI
    onStep(0.74, 'Compiling 3D shaders…');
    await yieldTick();
    const hid = [], ghosted = [];
    if (!warmed) {
      scene.traverse((o) => { if (!o.visible && o !== mirror) { hid.push(o); o.visible = true; } });
      for (const F of pilFades) for (const [m] of F.mats) { ghosted.push([m, m.opacity]); m.opacity = 0.5; }
      for (const F of fadeSets) for (const m of F.mats) { ghosted.push([m, m.opacity]); m.opacity = 0.5; }
    }
    const warmRT = gfxCfg.directComp ? null : composer.readBuffer;
    const prevMirror = mirror.visible;
    mirror.visible = false;
    try {
      renderer.setRenderTarget(warmRT);
      if (typeof renderer.compileAsync === 'function') await renderer.compileAsync(scene, camera);
      else renderer.compile(scene, camera);
      // Warm D3D11/ANGLE draw-time pipelines in small batches (10 unique material/mesh variants per tick) with shadow map off
      const leaves = [];
      scene.traverse((o) => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o !== mirror) leaves.push(o); });
      const seenKey = new Set(), reps = [];
      const defaultCompile = THREE.Material.prototype.onBeforeCompile;
      for (const o of leaves) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        const mk = ms.map((m) => {
          if (!m) return '0';
          if (m.isShaderMaterial || (m.onBeforeCompile && m.onBeforeCompile !== defaultCompile)) return `${m.type}:${m.id}`;
          return `${m.type}|${m.map ? 1 : 0}${m.emissiveMap ? 1 : 0}${m.envMap ? 1 : 0}${m.transparent ? 1 : 0}${m.vertexColors ? 1 : 0}${m.fog ? 1 : 0}${m.blending}${m.side}${m.toneMapped ? 1 : 0}${m.alphaTest > 0 ? 1 : 0}`;
        }).join(',');
        const key = `${mk}|${o.isSkinnedMesh ? 1 : 0}|${o.isInstancedMesh ? 1 : 0}`;
        if (!seenKey.has(key)) { seenKey.add(key); reps.push(o); }
      }
      const prevShadowEn = renderer.shadowMap.enabled;
      const prevShadowUpd = renderer.shadowMap.needsUpdate;
      renderer.shadowMap.enabled = false;
      for (const o of leaves) o.visible = false;
      const BATCH = 6;
      for (let i = 0; i < reps.length; i += BATCH) {
        const slice = reps.slice(i, i + BATCH);
        for (const o of slice) o.visible = true;
        try { renderer.render(scene, camera); } catch { /* ignore */ }
        for (const o of slice) o.visible = false;
        const frac = Math.min(1, (i + slice.length) / Math.max(1, reps.length));
        onStep(0.74 + frac * 0.14, `Compiling 3D shaders (${Math.round(frac * 100)}%)…`);
        await yieldTick();
      }
      for (const o of leaves) o.visible = true;
      renderer.shadowMap.enabled = prevShadowEn;
      renderer.shadowMap.needsUpdate = prevShadowUpd;
      renderer.setRenderTarget(null);
    } catch {
      renderer.setRenderTarget(null);
    }
    onStep(0.90, 'Warming post-processing & effects…');
    await yieldTick();
    if (!warmed) {
      warmed = true;
      wakePass.enabled = shockPass.enabled = true;
      try { composer.render(0.016); } catch (e) { console.warn('warm-up', e); }
      wakePass.enabled = shockPass.enabled = false;
      mirror.visible = prevMirror;
      hid.forEach((o) => { o.visible = false; });
      ghosted.forEach(([m, o]) => { m.opacity = o; });
      renderer.shadowMap.needsUpdate = true;
    } else {
      mirror.visible = prevMirror;
    }
    onStep(0.96, 'Baking arena shadows & reflections…');
    await yieldTick();
    render(performance.now() / 1000, true);
    onStep(1, 'Ready!');
  }
  const playTrick = (kind) => {
    const H = heroes.find((h) => h.p === sim.disc.holder) || heroes.find((h) => isMe(h.p));
    if (!H) return;
    const k = tricks[kind] ? kind : 'spinAir';
    H.idleHoldT = 0;
    H.idleTrk = { kind: k, t: 0, dur: tricks[k], popped: false };
    H.lastTrk = k;
  };
  const getGpuStats = () => ({ geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length || 0, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles });
  const fieldImpact = (x, y, speed) => addImpact(x, 1.0, y, clamp(0.7 + speed / 40, 0.7, 1.5));
  function playerMove(p, kind, shot) {
    const actor = heroes.find(h => h.p === p);
    if (actor?.R.hero.motion) {
      startMove(actor, shot ? throwKind(shot) : kind, shot?.spin, shot?.charge ?? p.charge);
      if (kind === 'diveCatch' && p.recT > 0) actor.move.onSlide = true;
      if (kind === 'strip') {
        const grip = carrierGrip();
        actor.move.stripTarget = { point: grip.point.clone(), rotation: grip.rotation.clone() };
      }
      if (shot) {
        actor.move.releaseAim = shot.aim ?? Math.atan2(p.aimx, p.aimy);
        const reference = outletStance(actor);
        const lefty = !!(p.lefty ?? sim.PICK?.lefty);
        actor.move.flick = useFlick(actor.move.releaseAim - reference, lefty, actor.flick);
      } else if (isReceive(kind)) {
        actor.move.face = actor.face;
        actor.move.low = !!(actor.low || sim.disc.dropPass);
        actor.move.incoming = actor.receiving ?? (kind === 'brace' ? 0 : bearing(Math.atan2(sim.disc.x - p.x, sim.disc.y - p.y) - actor.face));
        actor.stance = actor.face + catchTurn(actor.move.incoming, 1);
      }
    }
  }
  return { render, resize, pick, project, prewarm, syncHeroes, playTrick, playerMove, stats, getGpuStats, fields, fieldImpact, crowd, setQuality, getQuality, setHudMode, getHudMode, setAimStyle, getAimStyle, cheer: (side) => { cheerT = 4; flashSide = side; crowd.burst(side); }, get view() { return view; }, set view(v) { view = v; }, renderer, scene, camera, get heroes() { return heroes; },
    review,
    getFloor: () => surface,
    setFloor(value) {
      if (!Object.hasOwn(finishes, value)) throw Error('Unknown floor finish');
      surface = value;
      applyFloor();
      try { localStorage.setItem('ll-floor', value); } catch (error) { console.warn('Could not save floor preference', error); }
    },
    get sideline() { return camS.broadcast ? { x: camS.x, y: camS.z } : null; },
  };
}
