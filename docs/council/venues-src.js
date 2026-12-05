import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// Venues: each changes pitch SHAPE, floor MATERIAL, palette, light mood and props. Gameplay positions are identical.
const V = {
  neon:   { name: 'Neon Core',      shape: 'rect',    tex: 'tech',   tile: 17, floor: '#1a2030', line: '#3a4766', rough: 0.35, bg: 0x03040a, A: 0x22e6ff, B: 0xff2fe0, hz: 0xffe14a, paint: 0x6a7a99, key: [0x9fb4ff, 2.4], amb: 0.32, bloom: [0.55, 0.5, 0.9], pl: 380, wall: 0x2a3140, props: 'stands' },
  velo:   { name: 'Velodrome',      shape: 'stadium', tex: 'concrete', tile: 20, floor: '#2b2f35', line: '#1a1d22', rough: 0.7, bg: 0x0b0d10, A: 0x1f7bff, B: 0xff4a1f, hz: 0xffb800, paint: 0xe9edf2, key: [0xfff0dc, 2.6], amb: 0.35, bloom: [0.55, 0.5, 0.9], pl: 900, wall: 0x9aa3ad, props: 'stands' },
  day:    { name: 'Daylight Studio', shape: 'rect',   tex: 'tech',   tile: 17, floor: '#cfd6dd', line: '#9aa5b1', rough: 0.55, bg: 0xdfe5ea, A: 0x0a63ff, B: 0xff2d4a, hz: 0xffa800, paint: 0x39424d, key: [0xffffff, 2.4], amb: 0.9, bloom: [0.55, 0.5, 0.9], pl: 350, wall: 0x7d8792, props: 'none', day: true },
  wood:   { name: 'Hardwood Court', shape: 'rect',    tex: 'wood',   tile: 20, floor: '#b8793a', line: '#5a3515', rough: 0.4, bg: 0x120c08, A: 0x12c9b6, B: 0xe8344f, hz: 0xffd24a, paint: 0xd9d4ca, key: [0xffe2b8, 1.9], amb: 0.3, bloom: [0.4, 0.5, 0.96], pl: 700, wall: 0x3a2616, props: 'stands', pbr: 'tex/WoodFloor051/WoodFloor051_1K-JPG', pbrTile: 34, ao: true },
  ice:    { name: 'Frozen Rink',    shape: 'stadium', tex: 'ice',    tile: 40, floor: '#cfe6f5', line: '#9ec3dc', rough: 0.1, bg: 0x0a1118, A: 0x1f6bff, B: 0xff7a1a, hz: 0xff3b3b, paint: 0xd23a3a, key: [0xdcefff, 1.5], amb: 0.25, bloom: [0.3, 0.5, 0.97], pl: 300, wall: 0xa9b8c6, props: 'snow', pbr: 'tex/Ice003/Ice003_1K-JPG', pbrTile: 60 },
  turf:   { name: 'Turf Pitch',     shape: 'rect',    tex: 'turf',   tile: 16, floor: '#2f8a3c', line: '#fff', rough: 0.95, bg: 0x0c1410, A: 0xff7a18, B: 0x8a3dff, hz: 0xfff04a, paint: 0xe8e8e8, key: [0xfff4d6, 2.0], amb: 0.35, bloom: [0.35, 0.5, 0.97], pl: 450, wall: 0xf2f2f2, props: 'boards', pbr: 'tex/Grass004/Grass004_1K-JPG', pbrTile: 30, ao: true },
  hex:    { name: 'Hex Foundry',    shape: 'hex',     tex: 'hex',    tile: 14, floor: '#23262c', line: '#ff7a1a', rough: 0.3, bg: 0x0a0605, A: 0x20e0ff, B: 0xff2f7d, hz: 0xff8a1a, paint: 0xff9a3a, key: [0xffb27a, 1.8], amb: 0.25, bloom: [0.7, 0.55, 0.8], pl: 520, wall: 0x3b3f46, props: 'lava' },
  ruins:  { name: 'Desert Ruins',   shape: 'oct',     tex: 'sand',   tile: 24, floor: '#d3b27a', line: '#a98650', rough: 0.9, bg: 0x2a1a14, A: 0x14c9b8, B: 0xd6314a, hz: 0xffcf4a, paint: 0x6e5636, key: [0xffc58a, 3.2], amb: 0.5, bloom: [0.4, 0.5, 0.95], pl: 450, wall: 0x8d6f45, props: 'pillars' },
};

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const PROC = new URLSearchParams(location.search).get('proc') === '1'; // ?proc=1 shows the old procedural textures
const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const cam = new THREE.PerspectiveCamera(38, 16 / 9, 1, 500);
cam.position.set(0, 128, 104); cam.lookAt(0, 0, 6);

const rnd = (a, b) => a + Math.random() * (b - a);
function tex(kind, v) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = v.floor; g.fillRect(0, 0, S, S);
  const speck = (n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * a})`; g.fillRect(Math.random() * S, Math.random() * S, 2, 2); } };
  if (kind === 'tech' || kind === 'concrete') { speck(5000, 0.03); g.strokeStyle = v.line; g.lineWidth = 3; g.strokeRect(1, 1, S - 2, S - 2); if (kind === 'concrete') { g.lineWidth = 1; g.beginPath(); g.moveTo(S / 2, 0); g.lineTo(S / 2, S); g.stroke(); } }
  if (kind === 'wood') { const n = 8; for (let i = 0; i < n; i++) { const t = rnd(-18, 18); g.fillStyle = `rgba(${t > 0 ? '255,230,190' : '60,25,0'},${Math.abs(t) / 90})`; g.fillRect(i * S / n, 0, S / n, S); g.strokeStyle = 'rgba(40,18,0,.7)'; g.lineWidth = 2; g.strokeRect(i * S / n, ((i * 97) % 5) * 40, S / n, S * 0.6); for (let k = 0; k < 14; k++) { g.strokeStyle = 'rgba(70,35,10,.12)'; g.beginPath(); const x = i * S / n + rnd(4, S / n - 4); g.moveTo(x, 0); g.bezierCurveTo(x + rnd(-6, 6), S * 0.3, x + rnd(-6, 6), S * 0.6, x, S); g.stroke(); } } }
  if (kind === 'ice') { const gr = g.createLinearGradient(0, 0, S, S); gr.addColorStop(0, '#e8f6ff'); gr.addColorStop(1, '#b9d8ec'); g.fillStyle = gr; g.fillRect(0, 0, S, S); for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(255,255,255,${rnd(0.15, 0.5)})`; g.lineWidth = rnd(0.6, 1.6); g.beginPath(); const x = rnd(0, S), y = rnd(0, S); g.moveTo(x, y); g.quadraticCurveTo(x + rnd(-120, 120), y + rnd(-40, 40), x + rnd(-200, 200), y + rnd(-60, 60)); g.stroke(); } for (let i = 0; i < 8; i++) { g.strokeStyle = 'rgba(120,160,190,.35)'; g.lineWidth = 1; g.beginPath(); let x = rnd(0, S), y = rnd(0, S); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += rnd(-40, 40); y += rnd(-40, 40); g.lineTo(x, y); } g.stroke(); } }
  if (kind === 'turf') { for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#2a8036' : '#379846'; g.fillRect(0, i * S / 4, S, S / 4); } for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '190,255,170' : '10,50,10'},${Math.random() * 0.12})`; g.fillRect(Math.random() * S, Math.random() * S, 1, rnd(2, 5)); } }
  if (kind === 'hex') { const r = 40, h = r * Math.sqrt(3); g.strokeStyle = v.line; g.lineWidth = 2.5; for (let row = -1; row < S / h + 1; row++) for (let col = -1; col < S / (r * 1.5) + 1; col++) { const x = col * r * 1.5, y = row * h + (col % 2 ? h / 2 : 0); g.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k; g.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); } g.closePath(); g.globalAlpha = 0.55; g.stroke(); g.globalAlpha = 1; if ((row * 7 + col * 3) % 5 === 0) { g.fillStyle = 'rgba(255,122,26,.10)'; g.fill(); } } speck(3000, 0.04); }
  if (kind === 'sand') { speck(9000, 0.07); g.strokeStyle = 'rgba(110,80,40,.5)'; g.lineWidth = 3; const n = 2; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.strokeRect(i * S / n + 4, j * S / n + 4, S / n - 8, S / n - 8); g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,235,190' : '90,60,25'},0.06)`; g.fillRect(i * S / n + 4, j * S / n + 4, S / n - 8, S / n - 8); } for (let i = 0; i < 14; i++) { g.strokeStyle = 'rgba(80,55,25,.35)'; g.lineWidth = 1.2; g.beginPath(); let x = rnd(0, S), y = rnd(0, S); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += rnd(-30, 30); y += rnd(-30, 30); g.lineTo(x, y); } g.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t;
}

function outline(kind) {
  const pts = [];
  if (kind === 'rect') pts.push([-85, -55], [85, -55], [85, 55], [-85, 55]);
  if (kind === 'stadium') { const R = 42, cx = 85 - R, cz = 55 - R; for (const [sx, sz, a0] of [[1, -1, -90], [1, 1, 0], [-1, 1, 90], [-1, -1, 180]]) for (let k = 0; k <= 10; k++) { const a = (a0 + k * 9) * Math.PI / 180; pts.push([sx * cx + Math.cos(a) * R, sz * cz + Math.sin(a) * R]); } }
  if (kind === 'hex') for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k; pts.push([Math.cos(a) * 96, Math.sin(a) * 66 * 1.25 * 0.95]); }
  if (kind === 'oct') for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + Math.PI / 4 * k; pts.push([Math.cos(a) * 98, Math.sin(a) * 70]); }
  return pts;
}

const root = new THREE.Group(); scene.add(root);
const emit = (hex, k) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: new THREE.Color(hex), emissiveIntensity: k });
const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; root.add(m); return m; };

function build(v) {
  root.clear(); const day = !!v.day;
  scene.background = new THREE.Color(v.bg); scene.fog = new THREE.Fog(v.bg, 160, 320);
  const key = new THREE.DirectionalLight(v.key[0], v.key[1]); key.position.set(-40, 110, 50); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -110, right: 110, top: 80, bottom: -80, near: 10, far: 280 }); key.shadow.bias = -0.0005; key.shadow.radius = 4;
  root.add(key, new THREE.AmbientLight(0xffffff, v.amb), new THREE.HemisphereLight(v.A, v.B, v.amb * 0.4));
  const pts = outline(v.shape), shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  let floorMat, tile = v.tile;
  if (v.pbr && !PROC) {
    // real scanned PBR set (CC0, ambientCG): colour + normal + roughness (+ AO), lit by an image-based environment
    const L = new THREE.TextureLoader(), mk = (suffix, srgb) => { const t = L.load(`${v.pbr}_${suffix}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    tile = v.pbrTile;
    floorMat = new THREE.MeshStandardMaterial({ map: mk('Color', true), normalMap: mk('NormalGL'), roughnessMap: mk('Roughness'), aoMap: v.ao ? mk('AmbientOcclusion') : null, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1.2, 1.2) });
    for (const k of ['map', 'normalMap', 'roughnessMap', 'aoMap']) floorMat[k]?.repeat.set(1 / tile, 1 / tile);
    scene.environment = env; scene.environmentIntensity = 0.55;
  } else { const t = tex(v.tex, v); t.repeat.set(1 / tile, 1 / tile); floorMat = new THREE.MeshStandardMaterial({ map: t, roughness: v.rough, metalness: v.tex === 'ice' ? 0.0 : 0.12 }); scene.environment = null; }
  const floorGeo = new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false });
  const floor = new THREE.Mesh(floorGeo, [floorMat, new THREE.MeshStandardMaterial({ color: v.wall, roughness: 0.6 })]);
  floor.rotation.x = -Math.PI / 2; floor.position.y = -3; floor.receiveShadow = true; root.add(floor);
  // outer ground
  if (v.tex === 'turf' && v.pbr && !PROC) for (let i = 0; i < 10; i++) { const st = new THREE.Mesh(new THREE.PlaneGeometry(170, 11), new THREE.MeshBasicMaterial({ color: i % 2 ? 0x0a2a08 : 0xffffff, transparent: true, opacity: i % 2 ? 0.2 : 0.07, depthWrite: false })); st.rotation.x = -Math.PI / 2; st.position.set(0, 0.03, -55 + 11 * i + 5.5); root.add(st); }
  const gm = new THREE.Mesh(new THREE.PlaneGeometry(700, 500), new THREE.MeshStandardMaterial({ color: new THREE.Color(v.bg).multiplyScalar(day ? 0.97 : 1.6), roughness: 1 })); gm.rotation.x = -Math.PI / 2; gm.position.y = -3.2; gm.receiveShadow = true; root.add(gm);
  const paint = new THREE.MeshStandardMaterial({ color: v.paint, roughness: 0.18 });
  const lineBox = (x, z, w, l) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, l), paint); m.position.set(x, 0.06, z); m.receiveShadow = true; root.add(m); };
  const hw = v.shape === 'hex' ? 80 : v.shape === 'oct' ? 82 : 83; lineBox(0, 0, hw * 2, 1.2); lineBox(-40, 0, 1.2, 100); lineBox(40, 0, 1.2, 100);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(16, 0.55, 12, 96), paint); ring.rotation.x = Math.PI / 2; ring.position.y = 0.2; root.add(ring);
  for (const [sx, col] of [[-1, v.A], [1, v.B]]) { const z = new THREE.Mesh(new THREE.BoxGeometry(22, 0.1, 80), new THREE.MeshStandardMaterial({ color: col, roughness: 0.5, transparent: true, opacity: day ? 0.16 : 0.24 })); z.position.set(sx * 66, 0.08, 0); root.add(z); }
  // perimeter wall from the outline
  const wallMat = new THREE.MeshStandardMaterial({ color: v.wall, roughness: 0.3, metalness: v.tex === 'ice' ? 0.0 : 0.8 });
  const edges = pts.length > 40 ? 1 : 1;
  for (let i = 0; i < pts.length; i++) { const [x1, z1] = pts[i], [x2, z2] = pts[(i + 1) % pts.length]; const dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz); const m = new THREE.Mesh(new THREE.BoxGeometry(L + 0.6, 5, 2.4), wallMat); m.position.set((x1 + x2) / 2, 2.5, (z1 + z2) / 2); m.rotation.y = -Math.atan2(dz, dx); m.castShadow = m.receiveShadow = true; root.add(m); }
  void edges;
  // hubs + beams
  const hz = new THREE.MeshStandardMaterial({ color: v.hz, roughness: 0.5 });
  [[-40, -20, v.A, 0.5], [40, 20, v.B, Math.PI + 0.45], [0, 0, v.hz, Math.PI / 2]].forEach(([x, z, col, ang], i) => {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(6, 7.5, 3, 40), new THREE.MeshStandardMaterial({ color: 0x20252b, roughness: 0.4, metalness: 0.8 })); base.position.set(x, 1.5, z); base.castShadow = true; root.add(base);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(6.1, 6.1, 0.5, 40), hz); band.position.set(x, 0.7, z); root.add(band);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 3.6, 32), emit(col, 6)); lens.position.set(x, 4.2, z); root.add(lens);
    const L = new THREE.PointLight(col, v.pl, 70, 2); L.position.set(x, 8, z); root.add(L);
    const len = 70, bm = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, len, 12), emit(col, day ? 6 : 7));
    bm.rotation.z = Math.PI / 2; const pv = new THREE.Group(); pv.position.set(x, 4.2, z); pv.rotation.y = ang; bm.position.x = len / 2; pv.add(bm); root.add(pv);
    const halo = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, len, 16, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.16, blending: day ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false }));
    halo.rotation.z = Math.PI / 2; halo.position.x = len / 2; pv.add(halo);
    const sc = new THREE.Mesh(new THREE.CircleGeometry(4, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3 })); sc.rotation.x = -Math.PI / 2; sc.position.set(x + Math.cos(ang) * 24, 0.1, z - Math.sin(ang) * 24); root.add(sc);
    void i;
  });
  // robots
  const robots = [[-60, 18, v.A], [-52, -4, v.A], [-30, 30, v.A], [-12, -26, v.A], [62, -14, v.B], [50, 6, v.B], [28, -30, v.B], [14, 24, v.B]];
  for (const [x, z, col] of robots) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(2.8, 3.2, 8, 20), new THREE.MeshStandardMaterial({ color: 0xe9edf2, roughness: 0.4, metalness: 0.25 })); body.position.y = 4.4; body.castShadow = true;
    const visor = new THREE.Mesh(new THREE.SphereGeometry(2.1, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0a0d12, roughness: 0.1, metalness: 0.6 })); visor.position.set(0, 6.4, 1.4); visor.rotation.x = 1.2;
    const rg = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.35, 10, 40), emit(col, day ? 1.6 : 3.2)); rg.rotation.x = Math.PI / 2; rg.position.y = 0.4;
    const st = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.9, 5.6), new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 })); st.position.y = 3.1;
    g.add(body, visor, rg, st); root.add(g);
  }
  // props per venue
  const dark = new THREE.MeshStandardMaterial({ color: new THREE.Color(v.bg).multiplyScalar(day ? 0.85 : 3), roughness: 0.95 });
  if (v.props === 'stands') for (const sz of [-1, 1]) for (let k = 0; k < 5; k++) box(210, 6, 10, dark, 0, 3 + k * 5, sz * (72 + k * 9));
  if (v.props === 'snow') { const sm = new THREE.MeshStandardMaterial({ color: 0xc9d6e0, roughness: 1 }); for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2, s = new THREE.Mesh(new THREE.SphereGeometry(rnd(5, 9), 12, 8), sm); s.scale.y = 0.45; s.position.set(Math.cos(a) * 122, 0, Math.sin(a) * 84); s.castShadow = true; root.add(s); } for (const sz of [-1, 1]) for (let k = 0; k < 3; k++) box(210, 6, 10, dark, 0, 3 + k * 5, sz * (86 + k * 9)); }
  if (v.props === 'boards') for (let i = 0; i < 12; i++) { const m = emit([v.A, v.B, v.hz][i % 3], 0.5); box(24, 5, 1.5, m, -110 + i * 20, 2.5, -62); box(24, 5, 1.5, m, -110 + i * 20, 2.5, 62); }
  if (v.props === 'lava') { const ring = new THREE.Mesh(new THREE.TorusGeometry(128, 1.2, 8, 6), emit(0xff6a10, 0.9)); ring.rotation.x = Math.PI / 2; ring.scale.set(1, 0.74, 1); ring.position.y = -2.8; root.add(ring); const ll = new THREE.PointLight(0xff5a10, 220, 80, 2); ll.position.set(0, 3, 84); root.add(ll); const l2 = ll.clone(); l2.position.z = -84; root.add(l2); }
  if (v.props === 'pillars') { const st = new THREE.MeshStandardMaterial({ color: 0xb59468, roughness: 0.95 }); for (const [x, z] of [[-96, -62], [96, -62], [-96, 62], [96, 62], [0, -78], [0, 78]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(5, 6.5, rnd(26, 38), 10), st); p.position.set(x, 12, z); p.castShadow = p.receiveShadow = true; root.add(p); const cap = new THREE.Mesh(new THREE.BoxGeometry(14, 3, 14), st); cap.position.set(x, 26, z); cap.castShadow = true; root.add(cap); } }
  renderer.toneMappingExposure = day ? 0.95 : 1.0;
  bloom.strength = v.bloom[0]; bloom.radius = v.bloom[1]; bloom.threshold = v.bloom[2];
}

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, cam));
const bloom = new UnrealBloomPass(new THREE.Vector2(1280, 720), 0.6, 0.5, 0.9); composer.addPass(bloom);
composer.addPass(new OutputPass());
function size() {
  const w = canvas.parentElement.clientWidth, h = Math.round(w * 9 / 16);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.setSize(w, h, false); composer.setSize(w, h); canvas.style.height = h + 'px'; cam.aspect = w / h; cam.updateProjectionMatrix();
}
addEventListener('resize', size);
const bar = document.getElementById('bar');
for (const k of Object.keys(V)) { const b = document.createElement('button'); b.dataset.d = k; b.textContent = V[k].name; b.onclick = () => setV(k); bar.appendChild(b); }
function setV(k) { build(V[k]); bar.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.d === k)); document.getElementById('dn').textContent = V[k].name; }
const fpsEl = document.getElementById('fps'); let last = performance.now(), acc = 0, n = 0;
function frame(now) { composer.render(); acc += now - last; last = now; if (++n === 30) { fpsEl.textContent = (acc / 30).toFixed(1) + ' ms/frame'; acc = 0; n = 0; } requestAnimationFrame(frame); }
size(); setV(new URLSearchParams(location.search).get('v') || 'velo'); requestAnimationFrame(frame);
window.__setV = setV; window.__keys = Object.keys(V);
