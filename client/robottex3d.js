// Procedural PBR atlas for the robot: one 1024x1024 sheet of 16x16 tiles (64 px), painted once with canvas 2D calls and a few ImageData passes (~100 ms, cached).
// Maps: base colour (rgb = paint luminance / metal colour, alpha = material ID: 255 team paint, 150 trim, 0 everything else),
//       normal (panel seams, rivets, vents, ribs, scratches), ORM (r = AO, g = roughness, b = metalness), emissive (grey; tinted by the team colour in the material).
// Every part of the model picks a tile by style + variant, so panel lines / vents / rivets are texture detail, not geometry.
import * as THREE from 'three';

export const ATLAS = 1024, TILE = 64, COLS = ATLAS / TILE;
// style -> [first tile row, rows]
const STYLES = { paint: [0, 4], vent: [4, 2], metal: [6, 2], rubber: [8, 1], glass: [9, 1], emit: [10, 1], trim: [11, 1], cable: [12, 1], decal: [13, 2], carbon: [15, 1] };
export const styleVariants = (style) => STYLES[style][1] * COLS;

// uv rectangle of a tile (inset by 1.5 px against mip bleeding)
export function tileRect(style, variant) {
  const [row0, rows] = STYLES[style] || STYLES.paint, n = rows * COLS, v = ((variant % n) + n) % n, col = v % COLS, row = row0 + Math.floor(v / COLS), pad = 1.5 / ATLAS;
  return { u0: (col * TILE) / ATLAS + pad, v0: (row * TILE) / ATLAS + pad, du: TILE / ATLAS - 2 * pad, dv: TILE / ATLAS - 2 * pad };
}

function rngOf(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

let cache = null;
export function getAtlas() {
  if (cache) return cache;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = ATLAS; return c.getContext('2d', { willReadFrequently: true }); };
  const ctx = { b: mk(), m: mk(), h: mk(), r: mk(), t: mk(), e: mk(), a: mk() }; // base, mask, height, rough, metal, emit, ao
  const css = (k, v) => (k === 'b' ? `rgb(${v[0]},${v[1]},${v[2]})` : `rgb(${v},${v},${v})`);
  let ox = 0, oy = 0;
  const op = (vals, fn) => { for (const k in vals) { const c = ctx[k]; c.fillStyle = c.strokeStyle = css(k, vals[k]); fn(c); } };
  const rect = (x, y, w, h, v) => op(v, (c) => c.fillRect(ox + x, oy + y, w, h));
  const line = (x1, y1, x2, y2, lw, v) => op(v, (c) => { c.lineWidth = lw; c.beginPath(); c.moveTo(ox + x1, oy + y1); c.lineTo(ox + x2, oy + y2); c.stroke(); });
  const circ = (x, y, r, v) => op(v, (c) => { c.beginPath(); c.arc(ox + x, oy + y, r, 0, 6.2832); c.fill(); });
  const ring = (x, y, r, lw, v) => op(v, (c) => { c.lineWidth = lw; c.beginPath(); c.arc(ox + x, oy + y, r, 0, 6.2832); c.stroke(); });
  const T = TILE;
  const PAINT = { b: [178, 178, 178], m: 255, h: 128, r: 105, t: 25, e: 0, a: 255 };
  const METAL = { b: [82, 88, 100], m: 0, h: 128, r: 95, t: 225, e: 0, a: 255 };

  const rivets = (rnd, vals) => { for (const [x, y] of [[5, 5], [T - 5, 5], [5, T - 5], [T - 5, T - 5]]) { circ(x, y, 2.1, { h: 210, a: 170, b: vals.b || [150, 150, 150] }); circ(x - 0.5, y - 0.5, 0.8, { b: [245, 245, 245] }); } };
  const scuffs = (rnd, n, light) => { for (let i = 0; i < n; i++) { const x = rnd() * T, y = rnd() * T, l = 3 + rnd() * 9, a = rnd() * 6.28; line(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, 0.7, { b: light ? [244, 244, 244] : [96, 96, 96], r: 190, h: 150 }); } };
  const edgeWear = (w) => { for (const [x, y, ww, hh] of [[0, 0, T, w], [0, T - w, T, w], [0, 0, w, T], [T - w, 0, w, T]]) rect(x, y, ww, hh, { b: [236, 236, 236], r: 150, h: 160, a: 215 }); };
  const seam = (x1, y1, x2, y2) => { line(x1, y1, x2, y2, 1.6, { b: [96, 98, 104], h: 55, a: 90, r: 175 }); line(x1 + (y1 === y2 ? 0 : 1.6), y1 + (y1 === y2 ? 1.6 : 0), x2 + (y1 === y2 ? 0 : 1.6), y2 + (y1 === y2 ? 1.6 : 0), 0.8, { b: [244, 244, 244], h: 190 }); };

  const painters = {
    paint(v, rnd) { // panelled team paint
      rect(0, 0, T, T, PAINT);
      const kind = v % 6;
      if (kind === 0) { seam(0, 22, T, 22); seam(30, 22, 30, T); }
      else if (kind === 1) { seam(0, 32, T, 32); seam(18, 0, 18, 32); seam(46, 0, 46, 32); }
      else if (kind === 2) { seam(32, 0, 32, T); seam(0, 20, 32, 20); seam(32, 44, T, 44); }
      else if (kind === 3) { line(0, 14, T, 50, 1.6, { b: [96, 98, 104], h: 55, a: 90 }); seam(0, 50, T, 50); }
      else if (kind === 4) { seam(10, 0, 10, T); seam(54, 0, 54, T); seam(10, 32, 54, 32); }
      else { rect(8, 8, 48, 48, { b: [190, 190, 190], h: 110, a: 200 }); ring(32, 32, 20, 1.4, { b: [100, 102, 108], h: 60, a: 90 }); }
      rivets(rnd, {}); scuffs(rnd, 5 + (v % 4), true); scuffs(rnd, 3, false); edgeWear(1.6);
      if (v % 5 === 0) for (let i = 0; i < 3; i++) rect(40, 8 + i * 5, 16, 2.5, { b: [30, 32, 38], m: 0, h: 20, a: 40, r: 200 });
    },
    vent(v, rnd) { // paint with vent slits / grilles
      rect(0, 0, T, T, PAINT);
      const n = 4 + (v % 4), horizontal = v % 2 === 0;
      for (let i = 0; i < n; i++) { const p = 8 + (i * (T - 16)) / (n - 0.5); if (horizontal) rect(8, p, T - 16, 3.4, { b: [18, 20, 24], m: 0, h: 15, a: 30, r: 200 }); else rect(p, 8, 3.4, T - 16, { b: [18, 20, 24], m: 0, h: 15, a: 30, r: 200 }); }
      rect(6, 6, T - 12, 1.4, { b: [90, 92, 98], h: 70 }); rect(6, T - 7, T - 12, 1.4, { b: [90, 92, 98], h: 70 });
      rivets(rnd, {}); scuffs(rnd, 5, true); edgeWear(1.4);
    },
    metal(v, rnd) { // gunmetal with brushed grain, plates and screws
      rect(0, 0, T, T, METAL);
      for (let i = 0; i < 16; i++) { const y = rnd() * T; line(0, y, T, y + (rnd() - 0.5) * 3, 0.6, { b: [98 + rnd() * 30, 104 + rnd() * 30, 116 + rnd() * 30], h: 120 + rnd() * 20 }); }
      if (v % 2) { seam(0, 32, T, 32); seam(32, 0, 32, 32); } else { seam(21, 0, 21, T); seam(43, 0, 43, T); }
      rivets(rnd, { b: [170, 175, 190] }); scuffs(rnd, 8, true); edgeWear(1.2);
    },
    rubber(v) { // ribbed rubber / sleeve
      rect(0, 0, T, T, { b: [28, 30, 35], m: 0, h: 128, r: 215, t: 0, e: 0, a: 255 });
      const p = 5 + (v % 3);
      for (let y = 0; y < T; y += p) { line(0, y, T, y, 2.2, { h: 215, b: [44, 46, 52], a: 255 }); line(0, y + p / 2, T, y + p / 2, 2.4, { h: 50, a: 110, b: [14, 15, 18] }); }
    },
    glass() { // dark visor glass with a soft reflection streak
      rect(0, 0, T, T, { b: [6, 10, 20], m: 0, h: 128, r: 12, t: 20, e: 0, a: 255 });
      line(-4, 40, 40, -4, 6, { b: [34, 54, 88], r: 8 }); line(10, 62, 62, 10, 3, { b: [28, 44, 76], r: 8 });
      rect(0, 0, T, 2, { b: [30, 34, 44], r: 60 }); rect(0, T - 2, T, 2, { b: [30, 34, 44], r: 60 });
    },
    emit(v) { // glowing strips / dots / chevrons
      rect(0, 0, T, T, { b: [14, 16, 22], m: 0, h: 128, r: 70, t: 120, e: 0, a: 255 });
      const k = v % 4;
      if (k === 0) rect(5, 22, T - 10, 20, { b: [26, 28, 34], e: 255, h: 140, r: 30 });
      else if (k === 1) for (let i = 0; i < 3; i++) { line(8 + i * 18, 14, 20 + i * 18, 32, 5, { b: [26, 28, 34], e: 255 }); line(20 + i * 18, 32, 8 + i * 18, 50, 5, { b: [26, 28, 34], e: 255 }); }
      else if (k === 2) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) circ(10 + i * 15, 10 + j * 15, 3.6, { b: [26, 28, 34], e: 255 });
      else { ring(32, 32, 20, 6, { b: [26, 28, 34], e: 255 }); circ(32, 32, 7, { b: [26, 28, 34], e: 255 }); }
    },
    trim(v, rnd) { // accent metal (belts, rims): tinted by the skin's trim colour
      rect(0, 0, T, T, { b: [215, 215, 215], m: 150, h: 128, r: 55, t: 235, e: 0, a: 255 });
      for (let i = 0; i < 10; i++) { const y = rnd() * T; line(0, y, T, y, 0.6, { b: [240, 240, 240], h: 150 }); }
      seam(0, 32, T, 32); rivets(rnd, { b: [250, 250, 250] }); edgeWear(1.2);
    },
    cable(v) { // wound cable sheath
      rect(0, 0, T, T, { b: [24, 26, 30], m: 0, h: 128, r: 150, t: 90, e: 0, a: 255 });
      for (let i = -T; i < T * 2; i += 7) line(i, 0, i + 20, T, 2.4, { h: 200, b: [48, 52, 60] });
    },
    decal(v, rnd) { // paint with a printed decal (trim-ID stripes): chevrons, hazard, bars, numeral blocks
      rect(0, 0, T, T, PAINT);
      const k = v % 4, tr = { b: [230, 230, 230], m: 150, r: 70, t: 200 };
      if (k === 0) for (let i = 0; i < 3; i++) { line(6, 14 + i * 16, 32, 4 + i * 16, 5, tr); line(32, 4 + i * 16, 58, 14 + i * 16, 5, tr); }
      else if (k === 1) for (let i = -T; i < T; i += 12) line(i, T, i + T, 0, 5, tr);
      else if (k === 2) { rect(6, 20, T - 12, 6, tr); rect(6, 38, T - 12, 3, tr); }
      else { rect(14, 10, 36, 44, tr); rect(22, 18, 20, 28, { b: [208, 208, 208], m: 255, r: 105 }); rect(30, 18, 4, 28, tr); }
      seam(0, 58, T, 58); scuffs(rnd, 6, true); edgeWear(1.4);
    },
    carbon() {
      rect(0, 0, T, T, { b: [22, 24, 28], m: 0, h: 128, r: 70, t: 50, e: 0, a: 255 });
      for (let y = 0; y < T; y += 8) for (let x = 0; x < T; x += 8) { const o = ((x + y) / 8) % 2; rect(x, y + (o ? 0 : 4), 8, 4, { b: [46, 50, 58], h: 170 }); rect(x + (o ? 4 : 0), y, 4, 8, { b: [14, 16, 20], h: 90 }); }
    },
  };

  for (const style in STYLES) { const [row0, rows] = STYLES[style]; for (let i = 0; i < rows * COLS; i++) { ox = (i % COLS) * T; oy = (row0 + Math.floor(i / COLS)) * T; painters[style](i, rngOf(style.length * 977 + i * 131 + row0)); } }

  // ---- channel merge ----
  const img = (k) => ctx[k].getImageData(0, 0, ATLAS, ATLAS).data;
  const B = img('b'), M = img('m'), H = img('h'), R = img('r'), Mt = img('t'), E = img('e'), A = img('a');
  const N = ATLAS * ATLAS, base = new Uint8Array(N * 4), nrm = new Uint8Array(N * 4), orm = new Uint8Array(N * 4), emi = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) {
    const j = i * 4, x = i % ATLAS, y = (i / ATLAS) | 0, xl = (x ? i - 1 : i) * 4, xr = (x < ATLAS - 1 ? i + 1 : i) * 4, yu = (y ? i - ATLAS : i) * 4, yd = (y < ATLAS - 1 ? i + ATLAS : i) * 4;
    base[j] = B[j]; base[j + 1] = B[j + 1]; base[j + 2] = B[j + 2]; base[j + 3] = M[j];
    const dx = (H[xr] - H[xl]) * 0.085, dy = (H[yd] - H[yu]) * 0.085, l = 1 / Math.hypot(dx, dy, 1);
    nrm[j] = (-dx * l * 0.5 + 0.5) * 255; nrm[j + 1] = (-dy * l * 0.5 + 0.5) * 255; nrm[j + 2] = (l * 0.5 + 0.5) * 255; nrm[j + 3] = 255;
    orm[j] = A[j]; orm[j + 1] = R[j]; orm[j + 2] = Mt[j]; orm[j + 3] = 255;
    emi[j] = emi[j + 1] = emi[j + 2] = E[j]; emi[j + 3] = 255;
  }
  const tex = (data, cs) => { const t = new THREE.DataTexture(data, ATLAS, ATLAS, THREE.RGBAFormat); t.colorSpace = cs; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
  cache = { map: tex(base, THREE.SRGBColorSpace), normal: tex(nrm, THREE.NoColorSpace), orm: tex(orm, THREE.NoColorSpace), emit: tex(emi, THREE.NoColorSpace) };
  return cache;
}
