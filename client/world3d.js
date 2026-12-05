// Themed Disc Arena dressing built from KayKit props (see worlds.js): walls, obstacles, goals and scenery are merged into a few static meshes;
// round obstacles stay individual so they squash when the disc hits them.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WORLDS, GOAL } from './worlds.js';
import { K } from './fx3d.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const loads = new Map();

// non-indexed float geometry with the node's matrix baked in (meshopt-quantised attributes cannot be merged as they are)
function floatGeo(src, m) {
  const g = src.index ? src.toNonIndexed() : src, n = g.attributes.position.count, out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const a = g.attributes[name]; if (!a) continue;
    const f = new Float32Array(n * size); for (let i = 0; i < n; i++) { f[i * size] = a.getX(i); f[i * size + 1] = a.getY(i); if (size > 2) f[i * size + 2] = a.getZ(i); }
    out.setAttribute(name, new THREE.BufferAttribute(f, size));
  }
  out.applyMatrix4(m); return out;
}
// props: name -> { parts: [{ geo, mat }], size, h }  geometry is centred on x/z with its base at y = 0
function indexProps(gltf, into) {
  gltf.scene.updateMatrixWorld(true);
  for (const node of gltf.scene.children) {
    const parts = []; node.traverse((o) => { if (o.isMesh) parts.push({ geo: floatGeo(o.geometry, o.matrixWorld), mat: o.material }); });
    const box = new THREE.Box3(); for (const p of parts) { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox); }
    const c = box.getCenter(new THREE.Vector3()); for (const p of parts) p.geo.translate(-c.x, -box.min.y, -c.z);
    into.set(node.name, { parts, size: box.getSize(new THREE.Vector3()) });
  }
}
export function loadWorld(key) {
  let p = loads.get(key);
  if (!p) loads.set(key, p = Promise.all([loader.loadAsync(`assets/kk/w/${WORLDS[key].glb}.glb`), loader.loadAsync(`assets/kk/w/${GOAL.glb}.glb`)]).then(([w, g]) => { const props = new Map(); indexProps(w, props); indexProps(g, props); return props; }));
  return p;
}

const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const CELL = 110, _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- floor (flat, toy-like markings)
export function toyFloorTexture(map, spec) {
  const w = map.w, h = map.h, cx = w / 2, line = map.goalLine || 300, hw = (map.goalW || 320) / 2, depth = map.goalDepth || 130, bub = map.bubble || 900, pad = 70, H = 2048, s = H / (h + 2 * pad), W = Math.round((w + 2 * pad) * s);
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const X = (x) => (x + pad) * s, Y = (y) => (y + pad) * s, F = spec.floor, BLUE = '47,123,255', RED = '255,74,61';
  const outline = map.outline || [[0, 0], [w, 0], [w, h], [0, h]], path = (pts) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.closePath(); };
  g.save(); path(outline); g.clip();
  g.fillStyle = F.a; g.fillRect(0, 0, W, H);
  g.fillStyle = F.b;
  if (F.pattern === 'tiles') { for (let y = 0; y < h; y += 100) for (let x = 0; x < w; x += 100) if (((x + y) / 100) % 2) g.fillRect(X(x), Y(y), 100 * s, 100 * s); }
  else if (F.pattern === 'stripes') { for (let y = 0; y < h; y += 200) if ((y / 200) % 2) g.fillRect(X(0), Y(y), w * s, 200 * s); }
  else { g.strokeStyle = 'rgba(40,60,90,0.28)'; g.lineWidth = Math.max(3, 8 * s); for (let y = 0; y <= h; y += 200) { g.beginPath(); g.moveTo(X(0), Y(y)); g.lineTo(X(w), Y(y)); g.stroke(); } for (let x = 0; x <= w; x += 200) { g.beginPath(); g.moveTo(X(x), Y(0)); g.lineTo(X(x), Y(h)); g.stroke(); } for (let y = 100; y < h; y += 200) for (let x = 100; x < w; x += 200) g.fillRect(X(x) - 3, Y(y) - 3, 6, 6); }
  for (const t of [1, 0]) { // team zones
    const y0 = t === 1 ? 0 : h, y1 = t === 1 ? 900 : h - 900, col = t === 0 ? BLUE : RED, gr = g.createLinearGradient(0, Y(y0), 0, Y(y1));
    gr.addColorStop(0, `rgba(${col},0.42)`); gr.addColorStop(0.6, `rgba(${col},0.18)`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(X(0), Math.min(Y(y0), Y(y1)), w * s, Math.abs(Y(y1) - Y(y0)));
  }
  g.restore();
  const stroke = (col, lw, fn, dash) => { g.strokeStyle = col; g.lineWidth = Math.max(4, lw * s); g.lineCap = 'round'; g.lineJoin = 'round'; g.setLineDash(dash || []); g.beginPath(); fn(); g.stroke(); g.setLineDash([]); };
  const cy = h / 2, L = F.line;
  stroke(L, 10, () => { const ins = outline.map((p) => [cx + (p[0] - cx) * (1 - 70 / (w / 2)), cy + (p[1] - cy) * (1 - 70 / (h / 2))]); ins.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.closePath(); });
  stroke(L, 10, () => { g.moveTo(X(60), Y(cy)); g.lineTo(X(w - 60), Y(cy)); });
  stroke(`rgb(${RED})`, 10, () => g.arc(X(cx), Y(cy), 260 * s, Math.PI, Math.PI * 2)); stroke(`rgb(${BLUE})`, 10, () => g.arc(X(cx), Y(cy), 260 * s, 0, Math.PI));
  g.fillStyle = L; g.beginPath(); g.arc(X(cx), Y(cy), 18 * s, 0, Math.PI * 2); g.fill();
  for (const fx of [0.27, 0.73]) for (const fy of [0.3, 0.7]) { const col = fy < 0.5 ? RED : BLUE; stroke(`rgba(${col},0.9)`, 7, () => g.arc(X(w * fx), Y(h * fy), 70 * s, 0, Math.PI * 2)); g.fillStyle = `rgb(${col})`; g.beginPath(); g.arc(X(w * fx), Y(h * fy), 9 * s, 0, Math.PI * 2); g.fill(); }
  for (const top of [true, false]) {
    const gy = top ? line : h - line, sg = top ? 1 : -1, col = top ? RED : BLUE, rad = 300, back = gy - sg * depth;
    g.save(); path(outline); g.clip(); g.beginPath(); g.rect(0, top ? Y(gy) : 0, W, top ? H : Y(gy)); g.clip();
    stroke('rgba(255,255,255,0.9)', 7, () => g.arc(X(cx), Y(gy), bub * s, 0, Math.PI * 2), [26 * s, 22 * s]);
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.font = `800 ${Math.round(34 * s)}px system-ui, Segoe UI, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('3 PT', X(cx + 70), Y(gy + sg * (bub - 46)));
    g.fillStyle = `rgba(${col},0.4)`; g.beginPath(); g.arc(X(cx), Y(gy), rad * s, 0, Math.PI * 2); g.fill(); g.restore();
    stroke(`rgb(${col})`, 12, () => g.arc(X(cx), Y(gy), rad * s, top ? 0 : Math.PI, top ? Math.PI : Math.PI * 2));
    stroke(`rgb(${col})`, 12, () => { g.moveTo(X(40), Y(gy)); g.lineTo(X(cx - hw), Y(gy)); g.moveTo(X(cx + hw), Y(gy)); g.lineTo(X(w - 40), Y(gy)); }); stroke('#fff', 10, () => { g.moveTo(X(cx - hw), Y(gy)); g.lineTo(X(cx + hw), Y(gy)); });
    g.fillStyle = `rgba(${col},0.55)`; g.fillRect(X(cx - hw), Math.min(Y(gy), Y(back)), 2 * hw * s, depth * s);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  return { tex, pad };
}

// ---------------------------------------------------------------- the world
export function buildWorld(map, key, props, parent) {
  const spec = WORLDS[key], rand = rng(hash(map.id)), cx = map.w / 2, cy = map.h / 2, lx = (x) => (x - cx) * K, lz = (y) => (y - cy) * K;
  const group = new THREE.Group(); group.name = 'world'; parent.add(group);
  const lists = new Map(), geos = [], pillars = []; let mat0 = null;
  const P = (n) => { const p = props.get(n); if (!p) throw new Error('world prop missing: ' + n); return p; };
  // merged static placement: position (x, y, z), yaw, per-axis scale
  const put = (name, x, y, z, yaw, sx, sy = sx, sz = sx) => {
    const p = P(name); _q.setFromAxisAngle(_y, yaw); _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    for (const part of p.parts) { const g = part.geo.clone().applyMatrix4(_m), k = part.mat.uuid + '|' + Math.floor(x / CELL) + ',' + Math.floor(z / CELL); mat0 ||= part.mat; (lists.get(k) || lists.set(k, { mat: part.mat, g: [] }).get(k)).g.push(g); }
  };
  const wallP = P(spec.wall.prop), wallS = spec.wall.s, wallDepth = wallP.size.z * wallS;
  const fit = (name, dia) => dia / Math.max(P(name).size.x, P(name).size.z);

  // --- the solids of the map
  const list = map.solids || [];
  list.forEach((s, i) => {
    const x1 = lx(s.x1), z1 = lz(s.y1), x2 = lx(s.x2), z2 = lz(s.y2), rw = s.r * K, dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz), a = Math.atan2(dz, dx);
    if (s.kind === 'wall') { // thick blocks laid outside the outline, inner face on the line
      const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2; let nx = -dz / L, nz = dx / L; if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; }
      const len = wallP.size.x * wallS, n = Math.max(1, Math.ceil(L / len)), step = L / n; let yaw = -a; if (Math.sin(yaw) * nx + Math.cos(yaw) * nz < 0) yaw += Math.PI; if (spec.wall.flip) yaw += Math.PI;
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) * step, off = wallDepth / 2 - 0.4 + (spec.wall.jitter ? (rand() - 0.5) * 2 : 0), jy = spec.wall.jitter ? (rand() - 0.5) * 0.9 : 0;
        put(spec.wall.prop, x1 + (dx / L) * t + nx * off, 0, z1 + (dz / L) * t + nz * off, yaw + jy, (step * 1.12) / wallP.size.x, wallS * (spec.wall.hy || 1), wallS * (spec.wall.jitter ? 0.85 + rand() * 0.4 : 1));
      }
    } else if (s.kind === 'bumper' && L < 0.01) { // round obstacle: one prop fitted to the collision circle, squashes when hit
      const big = rw >= 4.5, pool = spec.pillar.byHalf ? spec.pillar.big.concat() : (big ? spec.pillar.big : spec.pillar.small);
      const name = spec.pillar.byHalf ? (big ? spec.pillar.big[z1 < 0 ? 1 : 0] : spec.pillar.small[i % spec.pillar.small.length]) : pool[i % pool.length], sc = fit(name, 2 * rw * spec.pillar.fit);
      const g = new THREE.Group(); g.position.set(x1, 0, z1); g.rotation.y = rand() * Math.PI * 2; g.scale.setScalar(sc); group.add(g);
      for (const part of P(name).parts) { const m = new THREE.Mesh(part.geo, part.mat); m.castShadow = m.receiveShadow = true; g.add(m); }
      pillars.push({ g, sc, id: -1, solid: i });
    } else if (s.kind === 'bumper') { // long obstacle: modules laid end to end
      const names = spec.rail.props, lenAx = spec.rail.long === 'z' ? 'z' : 'x', e0 = P(names[0]).size, sc = (2 * rw * spec.rail.fit) / (lenAx === 'z' ? e0.x : e0.z), Lt = L + rw * 1.6, mlen = (lenAx === 'z' ? e0.z : e0.x) * sc, n = Math.max(1, Math.round(Lt / mlen)), step = Lt / n;
      for (let k = 0; k < n; k++) {
        const nm = names[(i + k) % names.length], pz = P(nm).size, t = -rw * 0.8 + (k + 0.5) * step, len = lenAx === 'z' ? pz.z : pz.x, wid = lenAx === 'z' ? pz.x : pz.z, scw = (2 * rw * spec.rail.fit) / wid;
        const yaw = lenAx === 'z' ? Math.atan2(dx, dz) + (rand() < 0.5 ? 0 : Math.PI) : -a;
        const sl = step / len, px = x1 + (dx / L) * t, pzz = z1 + (dz / L) * t;
        const hy = scw * (spec.rail.hy || 1); if (lenAx === 'z') put(nm, px, 0, pzz, yaw, scw, hy, sl); else put(nm, px, 0, pzz, yaw, sl, hy, scw);
      }
    } else if (s.kind === 'barrier') { // goal barrier (blocks the disc, players walk through): a line of cones
      const n = Math.max(2, Math.round(L / 6)); for (let k = 0; k <= n; k++) put(GOAL.cone, x1 + (dx * k) / n, 0, z1 + (dz * k) / n, rand() * 6, 8);
    }
  });

  // --- goals: team arch, padded cage, flags
  const goalLine = map.goalLine || 300, hwk = ((map.goalW || 320) / 2) * K, dk = (map.goalDepth || 130) * K;
  for (const top of [true, false]) {
    const t = top ? 1 : 0, zl = lz(top ? goalLine : map.h - goalLine), dz = top ? -1 : 1, zb = zl + dz * dk, back = GOAL.back[t], bs = 2.7, bl = P(back).size.x * bs, bd = P(back).size.z * bs;
    put(GOAL.arch[t], 0, 0, zl, 0, (2 * hwk + 2) / P(GOAL.arch[t]).size.x, 3.1, 2.6);
    const n = Math.ceil((2 * hwk + 2) / bl); for (let k = 0; k < n; k++) put(back, -hwk - 1 + (k + 0.5) * ((2 * hwk + 2) / n), 0, zb + dz * (bd / 2 - 0.2), 0, (2 * hwk + 2) / n / P(back).size.x, bs, bs);
    const ns = Math.max(1, Math.round(dk / bl)); for (const sx of [-1, 1]) for (let k = 0; k < ns; k++) put(back, sx * (hwk + bd / 2 - 0.2), 0, zl + dz * (k + 0.5) * (dk / ns), Math.PI / 2, dk / ns / P(back).size.x, bs, bs);
    for (const sx of [-1, 1]) put(GOAL.flag[t], sx * (hwk + 1.2), 0, zb + dz * 1.2, 0, 3);
  }

  // --- scenery bands outside the walls
  const out = map.outline || [[0, 0], [map.w, 0], [map.w, map.h], [0, map.h]];
  const HX = Math.max(...out.map((p) => Math.abs(lx(p[0])))), HZ = Math.max(...out.map((p) => Math.abs(lz(p[1])))), cut = Math.abs(lx(out[0][0]) - (-HX));
  const clear = wallDepth + 2;
  for (const band of spec.ring) {
    const rx = HX + clear + band.d, rz = HZ + clear + band.d, per = 4 * (rx + rz); let t = rand() * 20;
    while (t < per) {
      const nm = band.names[Math.floor(rand() * band.names.length)], sc = band.s[0] + rand() * (band.s[1] - band.s[0]), p = P(nm), fp = Math.max(p.size.x, p.size.z) * sc;
      let u = (t + fp / 2) % per, side = 0, x, z, nx, nz; const sl = [2 * rx, 2 * rz, 2 * rx, 2 * rz];
      while (u > sl[side]) { u -= sl[side]; side++; }
      if (side === 0) { x = -rx + u; z = -rz; nx = 0; nz = -1; } else if (side === 1) { x = rx; z = -rz + u; nx = 1; nz = 0; } else if (side === 2) { x = rx - u; z = rz; nx = 0; nz = 1; } else { x = -rx; z = rz - u; nx = -1; nz = 0; }
      t += fp * ((side === 1 || side === 3) && band.sideGap ? band.sideGap : band.gap || 1);
      if (band.sides === 'ends' && side !== 0 && side !== 2) continue;
      const yaw = band.face ? Math.atan2(-nx, -nz) + (rand() - 0.5) * 0.1 : rand() * Math.PI * 2; // props face the field
      put(nm, x + nx * (rand() * 2), 0, z + nz * (rand() * 2), yaw, sc);
    }
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { // chamfered corners
    const nm = spec.corner[Math.floor(rand() * spec.corner.length)], p = P(nm), sc = (cut * 0.8) / Math.max(p.size.x, p.size.z);
    put(nm, sx * (HX - cut * 0.22), 0, sz * (HZ - cut * 0.22), rand() * 6.28, sc);
  }
  if (spec.ends) for (const top of [true, false]) { // a team castle behind each end
    const nm = spec.ends[top ? 1 : 0][0], p = P(nm), sc = 17; put(nm, 0, 0, (top ? -1 : 1) * (HZ + clear + 38), top ? 0 : Math.PI, sc);
  }

  // --- merge each material's placements into one static mesh
  for (const { mat, g } of lists.values()) {
    const merged = mergeGeometries(g, false); g.forEach((x) => x.dispose()); geos.push(merged);
    const m = new THREE.Mesh(merged, mat); merged.computeBoundingBox(); const bc = merged.boundingBox.getCenter(_p); m.castShadow = Math.abs(bc.x) < HX + 40 && Math.abs(bc.z) < HZ + 40; m.receiveShadow = true; group.add(m); // chunked by area so off-screen scenery is frustum culled
  }
  // --- ground
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: spec.ground })); ground.position.y = -0.06; ground.receiveShadow = true; group.add(ground); geos.push(ground.geometry);
  void mat0;
  const world = {
    group, spec, pillars,
    // pulse[id] of the map's solids drives the squash; `pids` maps solid index -> pulse id
    update(pulse, pids) { for (const p of pillars) { const k = Math.min(1.3, pulse[pids[p.solid]] || 0); p.g.scale.set(p.sc * (1 + 0.16 * k), p.sc * (1 - 0.24 * k), p.sc * (1 + 0.16 * k)); } },
    dispose() { parent.remove(group); geos.forEach((g) => g.dispose()); ground.material.dispose(); },
  };
  return world;
}
