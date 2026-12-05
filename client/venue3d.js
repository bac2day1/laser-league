// The stadium shell: parapet + LED ribbon board, glass, posts, tiered stands with stairs and rails, back wall with tunnels,
// roof truss, columns, cables, hanging light fixtures and a jumbotron. Everything is physically supported.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { concreteCanvas, ledCanvas, newCanvas, hexA } from './atlas.js';

// Arena half-extents in world units. Live bindings: setArenaDims() rebuilds the tables below; call it before buildVenue.
export let HX = 80, HZ = 45;
export const TIERS = 9; // the outermost rows are only geometry: the fade volume swallows them
export const tierOff = (t) => 7 + t * 2.3;
export const tierTop = (t) => 0.9 + t * 1.5;
// Aisle stairs: [side, lateral position]. Seats are skipped within AISLE_W of these.
export let AISLES = [];
export const AISLE_W = 2.0;
export let SIDES = {};
export function setArenaDims(hx, hz) {
  HX = hx; HZ = hz;
  AISLES = [];
  for (const k of ['N', 'S']) for (const f of [-0.65, -0.21, 0.21, 0.65]) AISLES.push([k, Math.round(f * hx)]);
  for (const k of ['E', 'W']) for (const f of hz > 60 ? [-0.6, -0.2, 0.2, 0.6] : [-0.49, 0.49]) AISLES.push([k, Math.round(f * hz)]);
  SIDES = {
    N: { pos: [0, -HZ], rot: Math.PI / 2, half: HX, out: [0, -1] },
    S: { pos: [0, HZ], rot: -Math.PI / 2, half: HX, out: [0, 1] },
    E: { pos: [HX, 0], rot: 0, half: HZ, out: [1, 0] },
    W: { pos: [-HX, 0], rot: Math.PI, half: HZ, out: [-1, 0] },
  };
}
setArenaDims(80, 45);
const hdr = (hex, m = 1) => new THREE.Color(hex).multiplyScalar(m);

// Collects many boxes/tubes per material and merges them into one draw call each.
class Batch {
  constructor() { this.by = new Map(); this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3(1, 1, 1); this.p = new THREE.Vector3(); }
  _push(key, geo, uvScale) {
    if (uvScale) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uvScale, uv.getY(i) * uvScale); }
    (this.by.get(key) || this.by.set(key, []).get(key)).push(geo);
  }
  box(key, w, h, d, x, y, z, ry = 0, uv = 0) {
    const g = new THREE.BoxGeometry(w, h, d); g.rotateY(ry); g.translate(x, y, z); this._push(key, g, uv || Math.max(w, h, d) / 4);
  }
  cyl(key, r, h, x, y, z, seg = 8) { const g = new THREE.CylinderGeometry(r, r, h, seg); g.translate(x, y, z); this._push(key, g, 0.3); }
  tube(key, a, b, r, seg = 6) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    g.applyMatrix4(this.m4.compose(this.p.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), this.q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), this.s.set(1, 1, 1)));
    this._push(key, g, 0.3);
  }
  build(parent, mats) {
    for (const [key, list] of this.by) {
      const g = mergeGeometries(list); list.forEach((l) => l.dispose());
      const m = new THREE.Mesh(g, mats[key]); m.receiveShadow = false; m.matrixAutoUpdate = false; parent.add(m);
    }
  }

  // Move this batch's geometry into another batch (baked through a matrix) so everything merges into few draw calls.
  flush(target, matrix) {
    for (const [key, list] of this.by) for (const g of list) { g.applyMatrix4(matrix); (target.by.get(key) || target.by.set(key, []).get(key)).push(g); }
    this.by.clear();
  }
}

export function buildVenue(scene, res, { crowd = true } = {}) {
  const V = { group: new THREE.Group(), near: new THREE.Group(), roof: new THREE.Group(), beacons: [] };
  scene.add(V.group); V.group.add(V.near, V.roof);
  const conTex = new THREE.CanvasTexture(concreteCanvas('#2c3347')); conTex.wrapS = conTex.wrapT = THREE.RepeatWrapping; conTex.colorSpace = THREE.SRGBColorSpace; conTex.anisotropy = 4;
  const mats = {
    con: new THREE.MeshStandardMaterial({ map: conTex, color: 0xb8c0d8, roughness: 0.88, metalness: 0.08 }),
    conLight: new THREE.MeshStandardMaterial({ map: conTex, color: 0xe0e6f8, roughness: 0.8, metalness: 0.05 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x6a7490, roughness: 0.38, metalness: 0.85, envMapIntensity: 1.8 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x14182a, roughness: 0.6, metalness: 0.5, envMapIntensity: 1.2 }),
    seat: new THREE.MeshStandardMaterial({ color: 0x1b2442, roughness: 0.55, metalness: 0.2 }),
    hazard: new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.55, metalness: 0.3 }),
    black: new THREE.MeshBasicMaterial({ color: 0x010208 }),
    nose: new THREE.MeshBasicMaterial({ color: hdr(0x6f8cff, 1.1), toneMapped: false }),
    white: new THREE.MeshBasicMaterial({ color: hdr(0xdfe9ff, 1.6), toneMapped: false }),
    exit: new THREE.MeshBasicMaterial({ color: hdr(0x39ff8a, 2.2), toneMapped: false }),
  };
  V.mats = mats;
  const bt = new Batch(), btN = new Batch();
  const side = (k) => SIDES[k];
  const sideGroup = (k, parent = V.group) => { const s = side(k), g = new THREE.Group(); g.position.set(s.pos[0], 0, s.pos[1]); g.rotation.y = s.rot; parent.add(g); return g; };

  // ground apron between the field and the stands
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(2 * (HX + 30), 2 * (HZ + 30)), new THREE.MeshStandardMaterial({ map: conTex, color: 0x6a7288, roughness: 0.92, metalness: 0.05 }));
  conTex.repeat.set(30, 18); apron.rotation.x = -Math.PI / 2; apron.position.y = -0.04; V.group.add(apron);
  const conTexB = conTex.clone(); conTexB.needsUpdate = true; conTexB.repeat.set(1, 1);
  mats.con.map = conTexB; mats.conLight.map = conTexB;

  // ---- parapet: plinth, wall, cap, posts, glass ----
  const PE = 1.9; // parapet centre offset from the arena edge
  const PTOP = 4.8; // parapet top: tall enough to carry a 4-unit LED ribbon
  const rings = [[HX + PE, HZ + PE]];
  for (const [px, pz] of rings) {
    // plinth footing under the wall
    for (const [w, d, x, z] of [[2 * px + 1.6, 1.8, 0, -pz], [2 * px + 1.6, 1.8, 0, pz], [1.8, 2 * pz + 1.6, -px, 0], [1.8, 2 * pz + 1.6, px, 0]]) {
      bt.box('con', w, 0.5, d, x, 0.22, z);
      bt.box('con', w - 0.2, PTOP - 0.5, d - 0.8, x, (0.4 + PTOP - 0.1) / 2, z);
      bt.box('dark', w + 0.06, 0.16, d - 0.4, x, PTOP, z);
    }
  }
  // glowing kerb light strip at the foot of the field side of the wall, held by brackets
  V.kerb = [];
  const kerbMat = (c) => new THREE.MeshBasicMaterial({ color: hdr(c, 2.2), toneMapped: false });
  V.kerbMats = [kerbMat(0xaac8ff), kerbMat(0x39e6ff), kerbMat(0xff3df0)];
  const mkKerb = (w, d, x, z, mi) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, d), V.kerbMats[mi]); m.position.set(x, 0.34, z); V.group.add(m);
  };
  mkKerb(2 * HX + 1, 0.3, 0, -HZ - 0.55, 0); mkKerb(2 * HX + 1, 0.3, 0, HZ + 0.55, 0); mkKerb(0.3, 2 * HZ + 1, -HX - 0.55, 0, 1); mkKerb(0.3, 2 * HZ + 1, HX + 0.55, 0, 2);
  for (let i = -HX; i <= HX; i += 8) { bt.box('steel', 0.22, 0.3, 0.7, i, 0.28, -HZ - 0.55); bt.box('steel', 0.22, 0.3, 0.7, i, 0.28, HZ + 0.55); }
  for (let i = -HZ; i <= HZ; i += 8) { bt.box('steel', 0.7, 0.3, 0.22, -HX - 0.55, 0.28, i); bt.box('steel', 0.7, 0.3, 0.22, HX + 0.55, 0.28, i); }

  // LED ribbon: ONE continuous strip around the whole field-side face of the parapet (four mitred panels sharing a single scrolling
  // texture, so text flows round the corners), plus an outward-facing board on the near wall so every side reads from the gameplay camera.
  const SLOGANS = { core: ['REACTOR ONLINE', 'FIRST TO 3'], cross: ['HOLD THE CENTRE', 'FOUR CORNERS'], twin: ['TWIN REACTORS', 'TIME THE GAP'], sweep: ['KEEP MOVING', 'GRID LIVE'], orbit: ['ORBITAL DEFENSE', 'WATCH THE SKY'], pulse: ['PULSE CORE', 'MIND THE GAPS'], gauntlet: ['RUN THE GAUNTLET', 'LANES OPEN'], rink: ['ICE TIME', 'NO BRAKES'], bunker: ['HOLD THE LANE', 'MIND THE GAP'], lattice: ['FIND COVER', 'FIGURE EIGHTS'] };
  const LED_H = 4.0, LED_Y0 = 0.55, LED_Y1 = LED_Y0 + LED_H;
  const X0 = HX + PE - 0.52, Z0 = HZ + PE - 0.52, PERIM = 4 * (X0 + Z0);
  V.board = { score: [0, 0], mapName: 'ARENA', slogan: ['LASER LEAGUE', 'DODGE'], mut: '', wrap: false, lock: false, accent: ['#39e6ff', '#ff3df0'] };
  const boardItems = () => {
    const b = V.board, items = [[`CYAN ${b.score[0]}`, '#39e6ff'], [`MAGENTA ${b.score[1]}`, '#ff3df0'], [b.mapName, b.accent[0]], [b.slogan[0], '#ffffff']];
    if (b.mut) items.push([b.mut, '#ffe14a']);
    if (b.wrap) items.push(['WRAP ACTIVE', '#b684ff']);
    if (b.lock) items.push(['LOCKDOWN', '#ff4a3a']);
    if (items.length < 6) items.push(['LASER LEAGUE', '#ffffff']);
    return items;
  };
  V.ledTex = new THREE.CanvasTexture(ledCanvas(boardItems())); V.ledTex.wrapS = V.ledTex.wrapT = THREE.RepeatWrapping; V.ledTex.colorSpace = THREE.SRGBColorSpace; V.ledTex.anisotropy = 8;
  const ledMat = new THREE.MeshBasicMaterial({ map: V.ledTex, color: hdr(0xffffff, 1.45), toneMapped: false });
  {
    const pts = [[-X0, -Z0, X0, -Z0], [X0, -Z0, X0, Z0], [X0, Z0, -X0, Z0], [-X0, Z0, -X0, -Z0]];
    const pos = [], uv = [], idx = []; let u = 0;
    pts.forEach(([ax, az, bx, bz], i) => {
      const len = Math.hypot(bx - ax, bz - az), u1 = u + (len / PERIM) * 8;
      pos.push(ax, LED_Y0, az, bx, LED_Y0, bz, bx, LED_Y1, bz, ax, LED_Y1, az); uv.push(u, 0, u1, 0, u1, 1, u, 1);
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); u = u1;
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    V.group.add(new THREE.Mesh(g, ledMat));
    // outward-facing board on the near (south) wall: visible from the gameplay camera
    const og = new THREE.PlaneGeometry(2 * X0, LED_H), ou = og.attributes.uv; for (let i = 0; i < ou.count; i++) ou.setX(i, ou.getX(i) * ((2 * X0) / PERIM) * 8);
    const om = new THREE.Mesh(og, ledMat); om.position.set(0, (LED_Y0 + LED_Y1) / 2, HZ + PE + 0.52); V.group.add(om);
    // aluminium frame rails, corner posts and brackets
    for (const [cx, cz, lx, lz] of [[0, -Z0, 2 * X0 + 0.5, 0.3], [0, Z0, 2 * X0 + 0.5, 0.3], [-X0, 0, 0.3, 2 * Z0 + 0.5], [X0, 0, 0.3, 2 * Z0 + 0.5]]) {
      bt.box('steel', lx, 0.22, lz, cx, LED_Y1 + 0.1, cz); bt.box('steel', lx, 0.22, lz, cx, LED_Y0 - 0.1, cz);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bt.box('steel', 0.55, LED_H + 0.5, 0.55, sx * X0, (LED_Y0 + LED_Y1) / 2, sz * Z0);
    for (let i = -X0 + 8; i < X0; i += 12) for (const sz of [-1, 1]) for (const y of [LED_Y0 + 0.3, LED_Y1 - 0.3]) bt.box('steel', 0.35, 0.3, 0.5, i, y, sz * (Z0 + 0.05));
    for (let i = -Z0 + 8; i < Z0; i += 12) for (const sx of [-1, 1]) for (const y of [LED_Y0 + 0.3, LED_Y1 - 0.3]) bt.box('steel', 0.5, 0.3, 0.35, sx * (X0 + 0.05), y, i);
  }
  V.refreshBoard = () => { const key = JSON.stringify(boardItems()); if (key === V._boardKey) return; V._boardKey = key; V.ledTex.image = ledCanvas(boardItems()); V.ledTex.needsUpdate = true; };
  V._boardKey = JSON.stringify(boardItems());
  // glass safety panel above the wall, held by steel posts with base plates
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fc8ff, roughness: 0.04, metalness: 0.0, transparent: true, opacity: 0.1, depthWrite: false, envMapIntensity: 2.2 });
  for (const k of ['N', 'S', 'E', 'W']) {
    const g = sideGroup(k, k === 'S' ? V.near : V.group), half = side(k).half + (k === 'N' || k === 'S' ? PE : PE);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(2 * half, 2.5), glassMat); gl.rotation.y = -Math.PI / 2; gl.position.set(PE, PTOP + 1.5, 0); gl.renderOrder = 7; g.add(gl);
    const gl2 = gl.clone(); gl2.rotation.y = Math.PI / 2; g.add(gl2);
    const lb = new Batch();
    const n = Math.round(half / 6);
    for (let i = -n; i <= n; i++) {
      const z = (i / n) * half;
      lb.box('steel', 0.28, 3.1, 0.28, PE, PTOP + 1.55, z); lb.box('steel', 0.7, 0.14, 0.7, PE, PTOP + 0.05, z);
      lb.box('dark', 0.5, 0.3, 0.12, PE - 0.28, PTOP + 0.4, z); // bracket
      for (const dz of [-0.22, 0.22]) lb.cyl('white', 0.04, 0.3, PE, PTOP + 0.12, z + dz, 5);
    }
    lb.box('steel', 0.2, 0.2, 2 * half, PE, PTOP + 3.05, 0);
    lb.flush(k === 'S' ? btN : bt, (g.updateMatrix(), g.matrix));
  }
  // team-colour trim line on top of the parapet cap
  const capL = new THREE.Mesh(new THREE.BoxGeometry(2 * HX + 2 * PE, 0.1, 0.14), new THREE.MeshBasicMaterial({ color: hdr(0xaac8ff, 1.6), toneMapped: false }));
  for (const z of [-(HZ + PE - 0.4), HZ + PE - 0.4]) { const m = capL.clone(); m.position.set(0, PTOP + 0.06, z); (z > 0 ? V.near : V.group).add(m); }

  // ---- stands: terraced steps with nosing light, benches, aisle stairs and handrails ----
  const ringBoxes = (key, off, y0, y1, thick) => {
    const px = HX + off, pz = HZ + off, h = y1 - y0, cy = (y0 + y1) / 2;
    bt.box(key, 2 * px + thick, h, thick, 0, cy, -pz); bt.box(key, 2 * px + thick, h, thick, 0, cy, pz);
    bt.box(key, thick, h, 2 * pz - thick, -px, cy, 0); bt.box(key, thick, h, 2 * pz - thick, px, cy, 0);
  };
  for (let t = 0; t < TIERS; t++) {
    const off = tierOff(t), top = tierTop(t);
    ringBoxes('con', off, -0.4, top, 2.3);
    ringBoxes('nose', off - 1.1, top - 0.1, top + 0.01, 0.1);
    ringBoxes('seat', off + 0.85, top, top + 0.55, 0.3); // bench back
  }
  // aisle stairs
  const aisleGroups = [];
  for (const [k, lat] of AISLES) {
    const g = sideGroup(k), lb = new Batch();
    for (let t = 0; t < TIERS; t++) {
      const off = tierOff(t), top = tierTop(t);
      lb.box('conLight', 2.3, 0.14, 2 * AISLE_W, off, top + 0.04, lat);
      lb.box('nose', 0.12, 0.08, 2 * AISLE_W, off - 1.08, top + 0.12, lat);
      for (const sg of [-1, 1]) {
        const z = lat + sg * (AISLE_W + 0.1);
        lb.cyl('steel', 0.07, 1.25, off, top + 0.7, z, 6);
        if (t < TIERS - 1) lb.tube('steel', [off, top + 1.28, z], [tierOff(t + 1), tierTop(t + 1) + 1.28, z], 0.06);
      }
    }
    for (const sg of [-1, 1]) lb.tube('steel', [tierOff(0) - 1.6, tierTop(0) + 1.28, lat + sg * (AISLE_W + 0.1)], [tierOff(0), tierTop(0) + 1.28, lat + sg * (AISLE_W + 0.1)], 0.06);
    lb.flush(bt, (g.updateMatrix(), g.matrix)); aisleGroups.push(g);
  }
  // back wall with tunnel entrances (vomitories), exit signs and wall washers
  const BW = tierOff(TIERS - 1) + 2.6, BH = 19;
  ringBoxes('con', BW, -0.4, BH, 1.4);
  ringBoxes('dark', BW - 0.78, tierTop(TIERS - 1) + 0.6, tierTop(TIERS - 1) + 0.75, 0.1);
  for (const [k, lat] of AISLES) {
    const g = sideGroup(k, V.group), lb = new Batch(), top = tierTop(TIERS - 1);
    lb.box('black', 0.5, 5.2, 7.0, BW - 0.55, top + 2.7, lat);
    lb.box('steel', 0.3, 0.3, 7.6, BW - 0.62, top + 5.4, lat);
    for (const sg of [-1, 1]) lb.box('steel', 0.3, 5.5, 0.3, BW - 0.62, top + 2.7, lat + sg * 3.7);
    lb.box('exit', 0.1, 0.6, 2.2, BW - 0.8, top + 6.1, lat);
    lb.box('hazard', 0.1, 0.18, 7.0, BW - 0.8, top + 0.12, lat);
    lb.flush(bt, (g.updateMatrix(), g.matrix));
  }
  for (const k of ['N', 'S', 'E', 'W']) {
    const g = sideGroup(k, V.group), s = side(k), half = s.half + BW, lb = new Batch();
    // roof support: slim steel ribs standing on the back wall
    for (let z = -half + 6; z <= half - 6; z += 12) lb.box('steel', 0.5, 1.2, 0.9, BW - 0.3, BH + 0.5, z);
    lb.flush(bt, (g.updateMatrix(), g.matrix));
  }
  bt.build(V.group, mats); btN.build(V.near, mats);

  // ---- roof canopy (underside only: invisible from the high gameplay camera, seen in the intro and thumbnails) ----
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x0a0e1c, roughness: 0.8, metalness: 0.5, side: THREE.FrontSide });
  const roofGlow = new THREE.MeshBasicMaterial({ color: hdr(0xbfd4ff, 1.4), toneMapped: false, side: THREE.FrontSide });
  const RIN = 10, ROUT = BW + 0.6, RY0 = BH + 1.2, RY1 = BH + 8;
  for (const k of ['N', 'S', 'E', 'W']) {
    const g = sideGroup(k, V.roof), s = side(k), half = s.half + ROUT - (k === 'N' || k === 'S' ? 0 : 6);
    const len = ROUT - RIN, ang = Math.atan2(RY1 - RY0, len), rl = Math.hypot(len, RY1 - RY0);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(rl, 2 * half), roofMat);
    // basis: plane x along the slope (inward and up), plane y lateral, plane normal pointing down so only the underside renders
    const ux = new THREE.Vector3(-Math.cos(ang), Math.sin(ang), 0), uy = new THREE.Vector3(0, 0, -1);
    p.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ux, uy, new THREE.Vector3().crossVectors(ux, uy)));
    p.position.set((ROUT + RIN) / 2, (RY0 + RY1) / 2, 0);
    g.add(p);
    // lit panels on the underside
    for (let z = -half + 10; z <= half - 10; z += 14) {
      const ly = RY0 + (RY1 - RY0) * 0.45 - 0.2;
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(5, 0.1, 1.2), roofGlow); lamp.position.set((ROUT + RIN) / 2 + 0.2, ly, z); lamp.rotation.z = -ang * 0; g.add(lamp);
    }
  }

  // ---- truss ring on columns, with suspension cables from masts ----
  const TY = 36, TRX = HX + BW + 1.2, TRZ = HZ + BW + 1.2; // outer ring above the back wall columns
  const IRX = HX + 12, IRZ = HZ + 9; // inner light ring
  const tbF = new Batch(), tbN = new Batch();
  const pickB = (z) => (z > 1 ? tbN : tbF); // near-side (z>0) steel is cut away during gameplay
  const tb = {
    tube: (k, a, b, r, s) => pickB((a[2] + b[2]) / 2).tube(k, a, b, r, s),
    cyl: (k, r, h, x, y, z, s) => pickB(z).cyl(k, r, h, x, y, z, s),
    box: (k, w, h, d, x, y, z, ...rest) => pickB(z).box(k, w, h, d, x, y, z, ...rest),
  };
  const truss = (ax, ay, az, bx, by, bz, w = 0.9) => {
    // box-truss: two chords + zig-zag diagonals
    for (const dy of [-w / 2, w / 2]) tb.tube('steel', [ax, ay + dy, az], [bx, by + dy, bz], 0.13);
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.round(len / w)), ux = (bx - ax) / n, uz = (bz - az) / n, uy = (by - ay) / n;
    for (let i = 0; i < n; i++) {
      const x0 = ax + ux * i, z0 = az + uz * i, y0 = ay + uy * i;
      tb.tube('steel', [x0, y0 + (i % 2 ? w / 2 : -w / 2), z0], [x0 + ux, y0 + uy + (i % 2 ? -w / 2 : w / 2), z0 + uz], 0.06, 4);
    }
  };
  const ringTruss = (rx, rz, y) => { truss(-rx, y, -rz, rx, y, -rz); truss(rx, y, -rz, rx, y, rz); truss(rx, y, rz, -rx, y, rz); truss(-rx, y, rz, -rx, y, -rz); };
  ringTruss(TRX, TRZ, TY); ringTruss(IRX, IRZ, TY);
  // spokes joining the rings, columns, masts, cables
  const spokes = [[-IRX, -IRZ], [IRX, -IRZ], [IRX, IRZ], [-IRX, IRZ], [0, -IRZ], [0, IRZ], [-IRX, 0], [IRX, 0]];
  for (const [ix, iz] of spokes) {
    const ox = ix === 0 ? 0 : Math.sign(ix) * TRX, oz = iz === 0 ? 0 : Math.sign(iz) * TRZ;
    truss(ix, TY, iz, ox, TY, oz, 1.0);
  }
  const columns = [[-TRX, -TRZ], [TRX, -TRZ], [TRX, TRZ], [-TRX, TRZ], [0, -TRZ], [0, TRZ], [-TRX, 0], [TRX, 0], [-TRX / 2, -TRZ], [TRX / 2, -TRZ], [-TRX / 2, TRZ], [TRX / 2, TRZ]];
  for (const [x, z] of columns) {
    tb.cyl('steel', 0.55, TY + 0.5, x, (TY - 0.5) / 2, z, 10); tb.box('con', 2.2, 0.7, 2.2, x, 0.0, z); tb.cyl('dark', 0.85, 0.5, x, 0.55, z, 10);
    tb.box('steel', 1.5, 0.3, 1.5, x, TY + 0.1, z);
  }
  // masts above the inner ring corners with diagonal suspension cables
  for (const [ix, iz] of spokes.slice(0, 4)) {
    const ox = Math.sign(ix) * TRX, oz = Math.sign(iz) * TRZ;
    tb.tube('steel', [ox, TY, oz], [ix, TY + 9, iz], 0.1); tb.tube('steel', [ox, TY + 9.5, oz], [ix, TY + 9, iz], 0.07);
    tb.cyl('steel', 0.3, 9, ix, TY + 4.5, iz, 6);
    tb.tube('steel', [ox, TY + 12, oz], [ix, TY + 9, iz], 0.06);
  }
  tbF.build(V.group, mats); tbN.build(V.near, mats);

  // spotlight fixtures hanging from the inner truss corners (visible yokes + housings); light cones start at the lens
  V.fixtures = [];
  const hang = (parent, x, z, y0) => {
    const g = new THREE.Group(); g.position.set(x, y0, z); parent.add(g);
    for (const dx of [-0.5, 0.5]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 4), mats.dark); c.position.set(dx, 1.3, 0); g.add(c); }
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.3, 0.7), mats.steel); clamp.position.y = 0.1; g.add(clamp);
    const yoke = new THREE.Group(); yoke.position.y = -0.4; g.add(yoke);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.18, 0.18), mats.steel); arm.position.y = 0.1; yoke.add(arm);
    const can = new THREE.Group(); yoke.add(can);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.55, 1.7, 14), mats.dark); body.rotation.x = Math.PI / 2; can.add(body);
    const fins = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.5, 14), mats.steel); fins.rotation.x = Math.PI / 2; fins.position.z = -0.9; can.add(fins);
    const lensMat = new THREE.MeshBasicMaterial({ color: hdr(0xffffff, 4), toneMapped: false });
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.7, 16), lensMat); lens.position.z = 0.86; can.add(lens);
    return { g, yoke, can, lensMat };
  };
  for (const [fx, fz, nearSide] of [[-IRX, -IRZ, false], [IRX, -IRZ, false], [-IRX, IRZ, true], [IRX, IRZ, true]]) V.fixtures.push({ ...hang(nearSide ? V.near : V.group, fx, fz, TY - 0.5), pos: new THREE.Vector3(fx, TY - 3.4, fz) });
  // PAR can strip along the inner ring (small coloured wash lights, instanced)
  const parN = 56, par = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.34, 0.28, 0.6, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), parN);
  par.frustumCulled = false; const m4 = new THREE.Matrix4(); let pi = 0; const pcol = new THREE.Color();
  const place = (x, z) => { if (pi >= parN) return; m4.makeTranslation(x, TY - 0.8, z); par.setMatrixAt(pi, m4); par.setColorAt(pi, pcol.setHex(pi % 4 === 0 ? 0x39e6ff : pi % 4 === 2 ? 0xff3df0 : 0xfff2dc).multiplyScalar(2.6)); pi++; };
  for (let x = -IRX + 8; x <= IRX - 8; x += 12) place(x, -IRZ);
  for (let z = -IRZ + 6; z <= IRZ - 6; z += 12) { place(-IRX, z); place(IRX, z); }
  par.count = pi; V.par = par; V.group.add(par);
  // static supports for the PAR cans
  const pb = new Batch();
  for (let i = 0; i < pi; i++) { par.getMatrixAt(i, m4); const p = new THREE.Vector3().setFromMatrixPosition(m4); pb.cyl('steel', 0.04, 0.5, p.x, p.y + 0.5, p.z, 4); }
  pb.build(V.group, mats);

  // ---- jumbotron: a cube hung by cables from a cross truss, showing the live score ----
  const JY = 58, JS = 13;
  const jg = V.jumbo = new THREE.Group(); jg.position.set(0, JY, 0); V.group.add(jg);
  const [jc, jx] = newCanvas(512, 256); V.jumboCanvas = jc; V.jumboCtx = jx;
  V.jumboTex = new THREE.CanvasTexture(jc); V.jumboTex.colorSpace = THREE.SRGBColorSpace; V.jumboTex.anisotropy = 4;
  const screenMat = new THREE.MeshBasicMaterial({ map: V.jumboTex, color: hdr(0xffffff, 1.3), toneMapped: false });
  const body = new THREE.Mesh(new THREE.BoxGeometry(JS, 6.4, JS), mats.dark); jg.add(body);
  for (let i = 0; i < 4; i++) {
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(JS - 0.8, 5.6), screenMat); const a = (i * Math.PI) / 2;
    sc.position.set(Math.sin(a) * (JS / 2 + 0.03), 0, Math.cos(a) * (JS / 2 + 0.03)); sc.rotation.y = a; jg.add(sc);
  }
  const under = new THREE.Mesh(new THREE.PlaneGeometry(JS - 1, JS - 1), new THREE.MeshBasicMaterial({ color: hdr(0x9ec0ff, 0.9), toneMapped: false })); under.rotation.x = Math.PI / 2; under.position.y = -3.22; jg.add(under);
  const jb = new Batch();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    jb.box('steel', 0.8, 0.6, 0.8, sx * (JS / 2 - 0.3), 3.5, sz * (JS / 2 - 0.3));
    jb.tube('steel', [sx * (JS / 2 - 0.3), 3.7, sz * (JS / 2 - 0.3)], [0, 16, 0], 0.08);
  }
  jb.box('steel', 1.4, 1.0, 1.4, 0, 16.4, 0);
  jb.build(jg, mats);
  // cross truss that carries the jumbotron
  const jt = new THREE.Group(); V.group.add(jt);
  V.jumboTruss = jt;
  const mkTruss = (ax, az, bx, bz) => {
    const b = new Batch();
    const w = 1.2, len = Math.hypot(bx - ax, bz - az), n = Math.round(len / w), ux = (bx - ax) / n, uz = (bz - az) / n, y = JY + 17;
    for (const dy of [-w / 2, w / 2]) b.tube('steel', [ax, y + dy, az], [bx, y + dy, bz], 0.15);
    for (let i = 0; i < n; i++) b.tube('steel', [ax + ux * i, y + (i % 2 ? w / 2 : -w / 2), az + uz * i], [ax + ux * (i + 1), y + (i % 2 ? -w / 2 : w / 2), az + uz * (i + 1)], 0.06, 4);
    b.build(jt, mats);
  };
  mkTruss(-IRX, 0, IRX, 0);
  // columns hold the long truss up: a pair of masts with guy cables
  for (const sx of [-1, 1]) {
    const b = new Batch(); b.cyl('steel', 0.4, JY + 18, sx * IRX, (JY + 17) / 2, 0, 8);
    b.tube('steel', [sx * IRX, JY + 17, 0], [sx * TRX, TY + 0.2, 0], 0.1); b.build(jt, mats);
  }

  V.setScore = (score, round, label = '') => {
    V.board.score = [score[0], score[1]]; V.board.mut = label === 'MATCH OVER' ? '' : label; V.refreshBoard();
    const key = `${score[0]}|${score[1]}|${round}|${label}`;
    if (key === V._scoreKey) return; V._scoreKey = key;
    const g = V.jumboCtx; g.clearRect(0, 0, 512, 256);
    const gr = g.createLinearGradient(0, 0, 512, 0); gr.addColorStop(0, '#04222c'); gr.addColorStop(0.5, '#0a0a1c'); gr.addColorStop(1, '#2a0626'); g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
    g.fillStyle = hexA('#39e6ff', 0.25); g.fillRect(0, 0, 200, 256); g.fillStyle = hexA('#ff3df0', 0.25); g.fillRect(312, 0, 200, 256);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowBlur = 14;
    g.font = '900 150px "Segoe UI", sans-serif';
    g.fillStyle = '#39e6ff'; g.shadowColor = '#39e6ff'; g.fillText(String(score[0]), 105, 120);
    g.fillStyle = '#ff3df0'; g.shadowColor = '#ff3df0'; g.fillText(String(score[1]), 407, 120);
    g.shadowBlur = 8; g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.font = '800 34px "Segoe UI", sans-serif'; g.fillText(`ROUND ${round}`, 256, 70);
    g.font = '800 26px "Segoe UI", sans-serif'; g.fillStyle = '#ffe14a'; g.shadowColor = '#ffe14a'; g.fillText(label || 'LASER LEAGUE', 256, 150);
    g.shadowBlur = 0; g.fillStyle = 'rgba(0,0,0,.35)'; for (let y = 0; y < 256; y += 4) g.fillRect(0, y, 512, 1.4);
    V.jumboTex.needsUpdate = true;
  };
  V.setScore([0, 0], 1);

  // ---- siren beacons at the four parapet corners (flash during sudden death) ----
  V.sirenMats = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const g = new THREE.Group(); g.position.set(sx * (HX + PE), PTOP + 0.15, sz * (HZ + PE)); (sz > 0 ? V.near : V.group).add(g);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.35, 10), mats.steel); g.add(base);
    const mat = new THREE.MeshBasicMaterial({ color: hdr(0x551111, 1), toneMapped: false });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat); dome.position.y = 0.17; g.add(dome);
    V.sirenMats.push(mat);
  }

  // ---- per-frame update ----
  V.nearOn = true;
  V.update = (t, dt, st) => {
    V.ledTex.offset.x = (t * 0.1) % 1;
    const siren = st.siren || 0;
    for (let i = 0; i < V.sirenMats.length; i++) {
      const ph = Math.sin(t * 9 + i * 1.57), on = siren > 0 ? Math.max(0, ph) : 0;
      V.sirenMats[i].color.setRGB(0.3 + 5 * on * siren, 0.06 + 0.4 * on * siren, 0.05 + 0.2 * on * siren);
    }
    V.near.visible = (st.camY ?? 0) < 50; // near-side rig is cut away while the high gameplay camera looks over it
    V.roof.visible = V.near.visible; // the roof is only an underside: visible in the intro swoop only
    V.jumbo.visible = V.jumboTruss.visible = !V.noJumbo; // disc maps hide the scoreboard cube so it never blocks the pitch
  };
  V.setTheme = (map) => {
    V.board.mapName = map.kind === 'disc' ? 'DISC ARENA' : map.name.toUpperCase(); V.board.slogan = map.kind === 'disc' ? ['TEAM DISC', 'GOALS'] : (SLOGANS[map.id] || ['LASER LEAGUE', 'DODGE']); V.board.accent = [map.theme.accent, map.theme.accent2]; V.refreshBoard();
    V.kerbMats[1].color.set(map.theme.accent).multiplyScalar(2.2); V.kerbMats[2].color.set(map.theme.accent2).multiplyScalar(2.2);
    V.parTint = [map.theme.accent, map.theme.accent2];
    for (let i = 0; i < V.par.count; i++) V.par.setColorAt(i, (i % 4 === 0 ? pcol.set(V.parTint[0]) : i % 4 === 2 ? pcol.set(V.parTint[1]) : pcol.setHex(0xfff2dc)).multiplyScalar(2.6));
    V.par.instanceColor.needsUpdate = true;
  };
  V.TY = TY; V.IRX = IRX; V.IRZ = IRZ;
  return V;
}
