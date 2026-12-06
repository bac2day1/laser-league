// Arena venue: a bright, adult esports hall built from chunky chamfered low-poly modules, in the same design language as the KayKit
// world kits (white panels, graphite trim, orange hazard bands, glass strips, strapped crates). Everything static is merged per material.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;

function makeKit(root) {
  const buckets = new Map(), stack = [new THREE.Matrix4()], cache = new Map();
  const tmp = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const geo = (key, f) => { let g = cache.get(key); if (!g) cache.set(key, (g = f())); return g; };
  const put = (mat, g, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) => {
    const c = g.index ? g.toNonIndexed() : g.clone(); tmp.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), s.set(1, 1, 1)); c.applyMatrix4(tmp.premultiply(stack[stack.length - 1]));
    let a = buckets.get(mat); if (!a) buckets.set(mat, (a = [])); a.push(c);
  };
  return {
    box(mat, w, h, d, x, y, z, o = {}) {
      const r = o.r === 0 ? 0 : Math.min(o.r ?? 0.08, Math.min(w, h, d) * 0.45);
      put(mat, geo(`b${w}|${h}|${d}|${r}`, () => (r ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d))), x, y, z, o.ry, o.rx, o.rz);
    },
    cyl(mat, rt, rb, h, x, y, z, o = {}) { put(mat, geo(`c${rt}|${rb}|${h}|${o.seg ?? 12}`, () => new THREE.CylinderGeometry(rt, rb, h, o.seg ?? 12)), x, y, z, o.ry, o.rx, o.rz); },
    push(x = 0, y = 0, z = 0, ry = 0) { tmp.compose(p.set(x, y, z), q.setFromEuler(e.set(0, ry, 0)), s.set(1, 1, 1)); stack.push(tmp.clone().premultiply(stack[stack.length - 1])); },
    pop() { stack.pop(); },
    finish() {
      for (const [mat, arr] of buckets) {
        const m = new THREE.Mesh(mergeGeometries(arr, false), mat);
        const shade = !mat.isMeshBasicMaterial && !mat.userData.noShadow; m.castShadow = shade; m.receiveShadow = shade; root.add(m);
        arr.forEach((g) => g.dispose());
      }
      buckets.clear();
    },
  };
}

const canvasTex = (size, draw, rx = 1, ry = 1) => {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; draw(cv.getContext('2d'), size);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.repeat.set(rx, ry); return t;
};

export function buildVenue({ world, far, scene, renderer, NEON, neonBase }) {
  const std = (color, r = 0.5, m = 0.05, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: r, metalness: m, flatShading: true, ...extra });
  const M = {
    white: std(0xf4f6fa, 0.5, 0.04), pearl: std(0xd8dee8, 0.5, 0.08), steel: std(0xb9c3d1, 0.26, 0.9), graphite: std(0x3b424f, 0.55, 0.25),
    dark: std(0x1b2029, 0.6, 0.2), orange: std(0xff8a1f, 0.55, 0.04), rubber: std(0x23272e, 0.85, 0.05),
    glass: std(0x9fe0ff, 0.06, 0.3, { transparent: true, opacity: 0.2, depthWrite: false, flatShading: false }),
    paintA: std(0x19e3ff, 0.5, 0.05), paintB: std(0xff3df0, 0.5, 0.05),
  };
  M.glass.userData.noShadow = true;
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc060).multiplyScalar(1.6), toneMapped: false });
  const N = { a: NEON.a, b: NEON.b, acc: NEON.acc, w: NEON.white, o: lamp };

  // image based light: chrome and glass need something to reflect
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.5; pm.dispose();

  // animated screens: flowing LED ribbons and chevron panels, coloured by the team palette
  const U = { t: { value: 0 }, ca: { value: neonBase.a.clone() }, cb: { value: neonBase.b.clone() } };
  const shaderMat = (frag, extra = {}) => new THREE.ShaderMaterial({ uniforms: { ...U, ...extra }, toneMapped: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }', fragmentShader: `varying vec2 vUv; uniform float t; uniform vec3 ca, cb; ${frag}` });
  const ribbonMat = shaderMat(`void main(){
    float seg = step(0.14, fract(vUv.x * 90.0)) * step(0.12, vUv.y) * step(vUv.y, 0.88);
    float w = 0.55 + 0.45 * sin(vUv.x * 46.0 - t * 3.2);
    vec3 c = mix(ca, cb, smoothstep(0.15, 0.85, vUv.x));
    gl_FragColor = vec4(mix(vec3(0.05, 0.07, 0.1), c * (0.7 + 0.9 * w), seg), 1.0);
  }`);
  const screenMat = (col) => shaderMat(`uniform vec3 col; void main(){
    vec2 uv = vUv; float g = abs(uv.x - 0.5) * 2.0;
    float ch = step(0.5, fract((uv.y + g * 0.35) * 5.0 - t * 0.9));
    vec3 c = mix(vec3(0.04, 0.06, 0.09), col * 1.3, ch * 0.85);
    c += col * smoothstep(0.92, 1.0, max(g, abs(uv.y - 0.5) * 2.0)) * 1.5;
    gl_FragColor = vec4(c, 1.0);
  }`, { col: { value: col.clone() } });
  const screenA = screenMat(neonBase.a), screenB = screenMat(neonBase.b), screenC = screenMat(neonBase.acc);

  const k = makeKit(world);

  // ---------------------------------------------------------------- the ground and podium
  const GY = -3;
  const groundTex = canvasTex(512, (g, S) => {
    g.fillStyle = '#e4e9f1'; g.fillRect(0, 0, S, S);
    g.strokeStyle = '#b7c0d0'; g.lineWidth = 6; g.strokeRect(3, 3, S - 6, S - 6);
    g.lineWidth = 2; g.strokeStyle = '#c9d0dd'; g.beginPath(); g.moveTo(S / 2, 0); g.lineTo(S / 2, S); g.moveTo(0, S / 2); g.lineTo(S, S / 2); g.stroke();
    g.fillStyle = '#aab3c4'; for (const [x, y] of [[18, 18], [S - 18, 18], [18, S - 18], [S - 18, S - 18]]) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
  }, 70, 70);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.6, metalness: 0.05 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = GY; ground.receiveShadow = true; world.add(ground);

  // podium: the deck, a wide back deck behind the far side, gate pockets at both ends, and a lower step all round
  k.box(M.white, 57, 3, 31, 0, -1.5, 0, { r: 0.3 });
  k.box(M.white, 80, 3, 21, 0, -1.5, -26, { r: 0.3 });
  k.box(M.pearl, 61, 1.1, 35, 0, GY + 0.55, 0, { r: 0.3 });
  k.box(M.pearl, 84, 1.1, 25, 0, GY + 0.55, -26, { r: 0.3 });
  for (const sx of [-1, 1]) k.box(M.white, 7, 3, 13, sx * 31.5, -1.5, 0, { r: 0.3 });

  const seamFace = (len, step = 4) => { // panel seams, hazard band, vents and an under-glow along one podium face, drawn facing +z
    for (let x = -len / 2 + step / 2; x <= len / 2; x += step) k.box(M.graphite, 0.1, 2.5, 0.08, x, -1.5, 0.02, { r: 0 });
    for (let x = -len / 2 + 0.5; x < len / 2; x += 1) k.box((Math.round(x - 0.5) & 1) ? M.orange : M.graphite, 0.98, 0.28, 0.12, x, -0.45, 0.04, { r: 0.03 });
    for (let x = -len / 2 + step; x < len / 2 - 3; x += step * 2) { k.box(M.dark, 3.2, 1.1, 0.14, x + 1.6, -1.45, 0.06, { r: 0.04 }); for (let i = 0; i < 5; i++) k.box(M.pearl, 3, 0.08, 0.1, x + 1.6, -1.8 + i * 0.22, 0.11, { r: 0.02 }); }
    k.box(N.acc, len - 1, 0.08, 0.08, 0, -2.2, 0.06, { r: 0 });
  };
  k.push(0, 0, 15.5, 0); seamFace(54); k.pop();
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) { k.push(sx * 28.5, 0, sz * 11, sx < 0 ? -Math.PI / 2 : Math.PI / 2); seamFace(8, 4); k.pop(); }
    k.push(sx * 35, 0, 0, sx < 0 ? -Math.PI / 2 : Math.PI / 2); seamFace(12, 4); k.pop();
  }
  for (const x of [-30, -15, 0, 15, 30]) { k.cyl(M.graphite, 0.34, 0.4, 1.3, x, GY + 1.45, 17.6, { seg: 8 }); k.cyl(N.o, 0.28, 0.28, 0.16, x, GY + 2.15, 17.6, { seg: 8 }); }
  for (const x of [-14, 14]) for (let i = 0; i < 4; i++) { k.box(M.pearl, 7, 0.75, 1, x, GY + 0.375 + i * 0.75 + 1.1, 19.6 - i * 0.9 - 1.3 + 0.9, { r: 0.06 }); }

  // ---------------------------------------------------------------- the court deck
  const floorTex = canvasTex(1024, (g, S) => {
    const T = S / 4, r = seeded(7);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const v = 238 + Math.floor(r() * 12); g.fillStyle = `rgb(${v - 4},${v},${v + 6})`; g.fillRect(i * T, j * T, T, T);
      const gr = g.createLinearGradient(i * T, j * T, (i + 1) * T, (j + 1) * T); gr.addColorStop(0, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(120,140,180,0.16)'); g.fillStyle = gr; g.fillRect(i * T, j * T, T, T);
      g.strokeStyle = 'rgba(110,125,160,0.75)'; g.lineWidth = 5; g.strokeRect(i * T + 2.5, j * T + 2.5, T - 5, T - 5);
      g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 3; g.strokeRect(i * T + 9, j * T + 9, T - 18, T - 18);
      g.fillStyle = 'rgba(90,105,140,0.55)'; for (const [x, y] of [[20, 20], [T - 20, 20], [20, T - 20], [T - 20, T - 20]]) { g.beginPath(); g.arc(i * T + x, j * T + y, 4.5, 0, 7); g.fill(); }
    }
  }, 6.5, 3.375);
  const floorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: floorTex, roughness: 0.3, metalness: 0.06, transparent: true, opacity: 0.82 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(52, 27), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.y = 0.02; floor.receiveShadow = true; world.add(floor);

  const flat = (geom, mat, x, z, y = 0.04) => { const m = new THREE.Mesh(geom, mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); world.add(m); return m; };
  const stripF = (x1, z1, x2, z2, w, mat, y = 0.04) => { const len = Math.hypot(x2 - x1, z2 - z1), m = flat(new THREE.PlaneGeometry(len, w), mat, (x1 + x2) / 2, (z1 + z2) / 2, y); m.rotation.z = -Math.atan2(z2 - z1, x2 - x1); return m; };
  const ringF = (r, w, mat, x, z, y = 0.045, seg = 96) => flat(new THREE.RingGeometry(r - w / 2, r + w / 2, seg), mat, x, z, y);
  stripF(0, -13.5, 0, 13.5, 0.14, N.acc); ringF(5.2, 0.14, N.acc, 0, 0); ringF(1.2, 0.2, N.w, 0, 0, 0.05, 48); ringF(0.5, 0.5, N.acc, 0, 0, 0.05, 6);
  stripF(-26, -13.4, 26, -13.4, 0.12, N.acc); stripF(-26, 13.4, 26, 13.4, 0.12, N.acc);
  const zoneTex = canvasTex(128, (g, S) => { const gr = g.createLinearGradient(0, 0, S, 0); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); });
  const zoneMats = [0, 1].map(() => new THREE.MeshBasicMaterial({ color: 0xffffff, map: zoneTex, transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false }));
  const chev = new THREE.Shape(); chev.moveTo(-0.5, -1); chev.lineTo(0.3, 0); chev.lineTo(-0.5, 1); chev.lineTo(-0.1, 1); chev.lineTo(0.7, 0); chev.lineTo(-0.1, -1); chev.closePath();
  const chevGeo = new THREE.ShapeGeometry(chev);
  for (const [i, sx, mat] of [[0, -1, N.a], [1, 1, N.b]]) {
    const z = flat(new THREE.PlaneGeometry(9, 18), zoneMats[i], sx * 21.5, 0, 0.034); z.scale.x = -sx; // the colour fades toward the centre line
    stripF(sx * 26, -13.4, sx * 26, 13.4, 0.26, mat); stripF(sx * 26, -9, sx * 17, -9, 0.14, mat); stripF(sx * 26, 9, sx * 17, 9, 0.14, mat); stripF(sx * 17, -9, sx * 17, 9, 0.14, mat);
    ringF(5, 0.14, mat, sx * 26, 0, 0.045, 64);
    for (let c = 0; c < 3; c++) { const m = flat(chevGeo, mat, sx * (9 + c * 1.6), 0, 0.045); m.scale.set(-sx * 0.5, 0.5, 1); }
    ringF(2.4, 0.12, mat, sx * 21, 0, 0.045, 6); ringF(1.3, 0.5, mat, sx * 21, 0, 0.045, 6);
  }

  // ---------------------------------------------------------------- rim: LED ribbon board + glass on the far side, a low padded edge on the near side
  const rimEdge = 13.5;
  k.box(M.white, 55, 0.8, 1.4, 0, 0.4, rimEdge + 0.7, { r: 0.12 }); k.box(M.steel, 55, 0.12, 1.7, 0, 0.86, rimEdge + 0.7, { r: 0.05 }); k.box(N.acc, 54.4, 0.06, 0.08, 0, 0.7, rimEdge - 0.02, { r: 0 });
  for (let x = -26; x <= 26; x += 4.5) k.box(M.graphite, 0.12, 0.6, 0.06, x, 0.4, rimEdge - 0.02, { r: 0 });
  k.box(M.white, 55, 1.2, 1.4, 0, 0.6, -rimEdge - 0.7, { r: 0.12 }); k.box(M.steel, 55, 0.12, 1.7, 0, 1.26, -rimEdge - 0.7, { r: 0.05 });
  for (let x = -27; x <= 27; x += 4.5) { k.box(M.steel, 0.2, 1.7, 0.2, x, 2.1, -rimEdge - 0.2, { r: 0.04 }); k.box(M.graphite, 0.34, 0.2, 0.34, x, 1.35, -rimEdge - 0.2, { r: 0.05 }); }
  k.box(M.glass, 54, 1.5, 0.06, 0, 2.1, -rimEdge - 0.2, { r: 0 }); k.box(N.w, 54, 0.05, 0.06, 0, 2.93, -rimEdge - 0.2, { r: 0 }); k.box(M.steel, 55, 0.1, 0.3, 0, 2.95, -rimEdge - 0.2, { r: 0.03 });
  const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(54, 0.7), ribbonMat); ribbon.position.set(0, 0.68, -rimEdge + 0.03); world.add(ribbon);

  // ---------------------------------------------------------------- end gates: team portals (and the Disc goals)
  const gates = [];
  for (const sx of [-1, 1]) {
    const neon = sx < 0 ? N.a : N.b, paint = sx < 0 ? M.paintA : M.paintB, scr = sx < 0 ? screenA : screenB, yaw = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
    for (const sz of [-1, 1]) { // end wall segments left and right of the gate
      k.box(M.white, 1.6, 1.4, 8.7, sx * 27.3, 0.7, sz * 9.85, { r: 0.12 }); k.box(M.steel, 1.9, 0.12, 8.9, sx * 27.3, 1.46, sz * 9.85, { r: 0.05 });
      k.box(paint, 0.12, 0.32, 8.2, sx * 26.48, 0.75, sz * 9.85, { r: 0.03 }); k.box(neon, 0.08, 0.06, 8.2, sx * 26.46, 1.12, sz * 9.85, { r: 0 });
    }
    k.push(sx * 27.3, 0, 0, yaw); // local +z points into the court, local x runs across the gate
    for (const px of [-1, 1]) {
      k.box(M.white, 1.7, 7.4, 2.5, px * 5.75, 3.7, 0, { r: 0.14 });
      k.box(paint, 0.34, 5.6, 0.2, px * 5.75, 3.7, 1.3, { r: 0.04 }); k.box(M.steel, 1.9, 0.3, 2.7, px * 5.75, 7.45, 0, { r: 0.06 }); k.box(M.steel, 1.9, 0.3, 2.7, px * 5.75, 0.2, 0, { r: 0.06 });
      k.box(neon, 0.12, 5.6, 0.1, px * 4.82, 3.2, 1.2, { r: 0 }); k.box(M.graphite, 0.5, 5.2, 2.2, px * 4.75, 3.2, 0, { r: 0.05 });
      for (let i = 0; i < 5; i++) k.box(i % 2 ? M.orange : M.graphite, 1.3, 0.3, 0.1, px * 5.75, 0.7 + i * 0.32, 1.28, { r: 0.03 });
    }
    k.box(M.white, 13.6, 1.4, 2.5, 0, 7.15, 0, { r: 0.14 }); k.box(M.steel, 13.8, 0.2, 2.7, 0, 7.9, 0, { r: 0.05 }); k.box(M.graphite, 9, 0.5, 2.2, 0, 6.35, 0, { r: 0.05 });
    for (let i = -3; i <= 3; i++) { k.cyl(M.dark, 0.22, 0.26, 0.4, i * 1.2, 6.0, 0.6, { seg: 8 }); k.cyl(N.w, 0.16, 0.16, 0.06, i * 1.2, 5.78, 0.6, { seg: 8 }); }
    k.box(M.dark, 5.6, 0.9, 0.14, 0, 7.15, 1.3, { r: 0.04 });
    k.box(M.dark, 12.4, 6.6, 0.5, 0, 3.3, -5.4, { r: 0.05 }); k.box(M.graphite, 0.6, 6.6, 6, -6.2, 3.3, -2.6, { r: 0.05 }); k.box(M.graphite, 0.6, 6.6, 6, 6.2, 3.3, -2.6, { r: 0.05 });
    k.box(M.graphite, 12.8, 0.6, 6, 0, 6.9, -2.6, { r: 0.05 }); k.box(M.pearl, 12.4, 0.2, 6.2, 0, 0.1, -2.6, { r: 0.05 });
    for (let i = -4; i <= 4; i++) k.box(neon, 0.14, 4.4, 0.08, i * 1.2, 3.2, -5.1, { r: 0 });
    for (let i = 0; i < 3; i++) k.box(neon, 11.4, 0.08, 0.08, 0, 0.25, -1 - i * 1.6, { r: 0 });
    k.pop();
    const g = new THREE.Group(); g.position.set(sx * 27.3, 0, 0); g.rotation.y = yaw; world.add(g);
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 0.7), scr); sc.position.set(0, 7.15, 1.38); g.add(sc);
    const portal = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    portal.position.set(0, 3.1, 0.2); portal.userData.gate = sx < 0 ? 'a' : 'b'; g.add(portal); gates.push(portal);
  }

  // ---------------------------------------------------------------- corner light masts with spotlight heads
  const cones = [];
  const coneGeo = new THREE.ConeGeometry(5, 18, 20, 1, true); coneGeo.translate(0, -9, 0); coneGeo.rotateX(-Math.PI / 2);
  for (const [x, z, h, y0] of [[-29.5, -16.6, 14, 0], [29.5, -16.6, 14, 0], [-29.5, 16.6, 6, -1.9], [29.5, 16.6, 6, -1.9]]) {
    const yaw = Math.atan2(-x, -z), top = y0 + 0.9 + h;
    k.cyl(M.graphite, 0.9, 1.1, 0.9, x, y0 + 0.45, z, { seg: 8 }); k.cyl(M.steel, 0.28, 0.42, h, x, y0 + 0.9 + h / 2, z, { seg: 8 });
    for (let i = 0; i < 4; i++) k.box(i % 2 ? M.orange : M.graphite, 1.5, 0.28, 1.5, x, y0 + 0.7 + i * 0.28 + 0.14, z, { r: 0.04 });
    k.push(x, top, z, yaw);
    k.box(M.dark, 2.8, 1.5, 1.2, 0, 0.6, 0, { r: 0.1 }); k.box(M.steel, 3.1, 0.12, 1.4, 0, 1.4, 0, { r: 0.04 });
    for (let i = -1; i <= 1; i++) for (let j = 0; j < 2; j++) k.box(N.w, 0.62, 0.5, 0.1, i * 0.9, 0.35 + j * 0.62, 0.62, { r: 0 });
    k.pop();
    if (h > 10) { const c = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.055, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); c.position.set(x * 0.98, top + 0.4, z * 0.98); c.lookAt(x * 0.2, 0, z * 0.2); world.add(c); cones.push(c); }
  }

  // ---------------------------------------------------------------- production deck behind the far side: server racks, lounge pods, crates, tall LED wall
  const R = seeded(11);
  for (let i = 0; i < 17; i++) { // server rack wall
    const x = -27 + i * 3.4, z = -18.3, h = 4.2 + (i % 3) * 0.3;
    k.box(M.dark, 2.6, h, 1.8, x, h / 2, z, { r: 0.12 }); k.box(M.steel, 2.8, 0.2, 2, x, h + 0.1, z, { r: 0.05 }); k.box(M.graphite, 2.8, 0.3, 2, x, 0.15, z, { r: 0.05 });
    k.box(M.glass, 2.2, h - 0.8, 0.05, x, h / 2 + 0.1, z + 0.92, { r: 0 });
    for (let u = 0; u < 12; u++) { const yy = 0.7 + u * ((h - 1.2) / 12); k.box(M.graphite, 2.3, 0.2, 0.06, x, yy, z + 0.9, { r: 0.02 }); for (let l = 0; l < 6; l++) { const r = R(); k.box(r < 0.45 ? N.a : r < 0.8 ? N.b : r < 0.93 ? N.w : N.o, 0.09, 0.09, 0.06, x - 0.95 + l * 0.17, yy, z + 0.95, { r: 0 }); } }
    if (i % 3 === 1) k.box(i % 2 ? M.paintA : M.paintB, 2.6, 0.6, 1.84, x, h - 0.5, z, { r: 0.04 });
  }
  for (const zz of [-17.6, -19]) k.box(M.graphite, 58, 0.16, 0.5, 0, 4.85 - (zz === -19 ? 0.4 : 0), zz - 0.3, { r: 0.03 }); // cable trays across the tops
  for (let i = 0; i < 6; i++) for (const zz of [-17.8, -18.8]) k.box(M.rubber, 0.3, 0.3, 0.5, -26 + i * 10.4 + 2, 4.7, zz - 0.3, { r: 0.1 });
  for (let i = 0; i < 5; i++) { // lounge pods
    const x = -24 + i * 12, z = -25;
    k.cyl(M.white, 2.9, 3.1, 1.2, x, 0.6, z, { seg: 14 }); k.cyl(M.steel, 3.1, 3.1, 0.14, x, 1.25, z, { seg: 14 }); k.cyl(M.glass, 2.7, 2.7, 1.6, x, 2.1, z, { seg: 14 }); k.cyl(M.white, 2.95, 2.7, 0.4, x, 3.1, z, { seg: 14 });
    k.cyl(i % 2 ? M.paintA : M.paintB, 3.0, 3.0, 0.24, x, 0.55, z, { seg: 14 }); k.cyl(i % 2 ? N.a : N.b, 3.14, 3.14, 0.05, x, 0.98, z, { seg: 14 });
    for (let s = 0; s < 3; s++) k.box(M.graphite, 1.1, 0.5, 0.8, x - 1.2 + s * 1.2, 1.5, z + 0.4, { r: 0.12 });
    k.cyl(M.steel, 0.18, 0.18, 1.6, x, 3.9, z, { seg: 6 }); k.cyl(N.o, 0.26, 0.26, 0.2, x, 4.8, z, { seg: 8 });
  }
  const crate = (x, y, z, s = 1.2, ry = 0) => { k.box(M.orange, s, s, s, x, y + s / 2, z, { r: 0.1, ry }); for (const o of [-0.28, 0.28]) k.box(M.rubber, s * 1.04, s * 0.14, s * 1.04, x, y + s / 2 + o * s, z, { r: 0.04, ry }); k.box(M.steel, s * 0.9, 0.06, 0.2, x, y + s + 0.03, z, { r: 0.02, ry }); };
  for (const [x, z] of [[-31, -21], [-33, -22.4], [-30.4, -23], [32, -20], [33.5, -21.5], [31, -22.6]]) crate(x, 0, z, 1.1 + (Math.abs(x) % 1) * 0.5, x);
  crate(-32, 1.2, -21.7, 0.9); crate(32.6, 1.2, -20.7, 0.9);
  for (const x of [-35, 35]) for (let i = 0; i < 3; i++) k.cyl(i % 2 ? M.graphite : M.steel, 0.55, 0.55, 1.3, x + (i - 1) * 1.15, 0.65, -17, { seg: 10 });

  for (let i = 0; i < 9; i++) { // tall facade pylons around a big LED wall and a halo ring
    const x = -34 + i * 8.5, z = -33, h = 16 + (i % 3) * 2;
    k.box(M.white, 3, h, 3, x, h / 2, z, { r: 0.2 }); k.box(M.steel, 3.3, 0.4, 3.3, x, h + 0.2, z, { r: 0.06 });
    k.box(i % 2 ? N.a : N.b, 0.16, 13, 0.1, x, 8.2, z + 1.55, { r: 0 }); k.box(M.graphite, 3.2, 0.6, 3.2, x, 0.3, z, { r: 0.08 });
    for (let w = 0; w < 6; w++) k.box(M.dark, 1.5, 0.5, 0.06, x, 3 + w * 2, z + 1.52, { r: 0.02 });
  }
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 11), screenC); wall.position.set(0, 7, -34.4); world.add(wall);
  k.box(M.dark, 32, 13, 0.8, 0, 7, -35, { r: 0.1 }); k.box(M.steel, 32.4, 0.5, 1.2, 0, 13.7, -35, { r: 0.05 });
  const ring = new THREE.Group(); ring.position.set(0, 16, -38); ring.rotation.x = -0.12; world.add(ring);
  for (const [r, t, m] of [[12, 0.5, N.a], [14.5, 0.22, N.w], [9.2, 0.22, N.b]]) ring.add(new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 72), m));

  // ---------------------------------------------------------------- team garages beyond each gate
  for (const sx of [-1, 1]) {
    const neon = sx < 0 ? N.a : N.b, paint = sx < 0 ? M.paintA : M.paintB;
    k.push(sx * 36, 0, 0, sx < 0 ? Math.PI / 2 : -Math.PI / 2);
    k.box(M.white, 22, 9, 4, 0, 4.5 + GY + 3, -2, { r: 0.2 }); k.box(M.graphite, 22.6, 0.6, 4.4, 0, GY + 3.3, -2, { r: 0.05 });
    k.box(paint, 22, 1.4, 4.05, 0, 5.8, -2, { r: 0.05 }); k.box(neon, 20, 0.12, 0.1, 0, 5.2, 0.05, { r: 0 }); k.box(neon, 20, 0.12, 0.1, 0, 6.4, 0.05, { r: 0 });
    for (let i = -4; i <= 4; i++) k.box(M.dark, 1.6, 2.4, 0.1, i * 2.3, 2.2, 0.05, { r: 0.04 });
    k.pop();
  }

  // ---------------------------------------------------------------- hovering camera drones
  const drones = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group(), mat = i % 2 ? M.paintA : M.paintB, rot = [];
    const body = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.5, 1.2, 1, 0.2), M.white); body.castShadow = true; g.add(body);
    const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 12), N.w); eye.rotation.x = Math.PI / 2; eye.position.set(0, -0.05, 0.6); g.add(eye);
    for (const [x, z] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.2), M.graphite); arm.position.set(x / 2, 0, z / 2); arm.rotation.y = Math.atan2(x, z); g.add(arm);
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 14), M.glass); r.position.set(x, 0.18, z); g.add(r); rot.push(r);
    }
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.1, 1.0), mat); stripe.position.y = 0.3; g.add(stripe);
    world.add(g); drones.push({ g, rot, ph: i * 2.1, r: 15 + i * 3 });
  }

  // distant skyline in pale haze (does not turn with the venue)
  const skyline = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), 80);
  const sm = new THREE.Matrix4(), sq = new THREE.Quaternion(), sp = new THREE.Vector3(), ss = new THREE.Vector3();
  for (let i = 0; i < 80; i++) {
    const a = (i / 80) * Math.PI * 2 + rnd(-0.03, 0.03), r = rnd(170, 260), w = rnd(9, 24), h = rnd(30, 110);
    sp.set(Math.cos(a) * r, h / 2 + GY, Math.sin(a) * r); sq.setFromEuler(new THREE.Euler(0, -a + rnd(-0.3, 0.3), 0)); ss.set(w, h, w);
    skyline.setMatrixAt(i, sm.compose(sp, sq, ss)); skyline.setColorAt(i, new THREE.Color(0xdfe6f0).lerp(new THREE.Color(0xa9b8d0), Math.random()));
  }
  far.add(skyline);

  k.finish();

  const tmpC = new THREE.Color();
  return {
    stoneMat: M.pearl, floorMat, gates, zoneMats,
    update(t) {
      U.t.value = t; U.ca.value.copy(neonBase.a); U.cb.value.copy(neonBase.b);
      screenA.uniforms.col.value.copy(neonBase.a); screenB.uniforms.col.value.copy(neonBase.b); screenC.uniforms.col.value.copy(neonBase.acc);
      M.paintA.color.copy(tmpC.copy(neonBase.a).multiplyScalar(0.62)); M.paintB.color.copy(tmpC.copy(neonBase.b).multiplyScalar(0.62));
      zoneMats[0].color.copy(neonBase.a); zoneMats[1].color.copy(neonBase.b);
      ring.children.forEach((o, i) => (o.rotation.z = t * (0.1 + i * 0.07)));
      for (const d of drones) { const a = t * 0.13 + d.ph; d.g.position.set(Math.cos(a) * d.r * 1.8, 8 + Math.sin(t * 0.9 + d.ph) * 0.5, -23 + Math.sin(a) * 6); d.g.rotation.y = -a + 1.6; d.rot.forEach((r) => (r.rotation.y = t * 40)); }
      cones.forEach((c, i) => { c.material.opacity = 0.05 + Math.sin(t * 0.7 + i) * 0.012; });
    },
  };
}
