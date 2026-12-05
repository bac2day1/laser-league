// Face glyph drawing + per-robot face animation. Every robot owns one small canvas texture (128x96): channel R = glyph intensity (coloured in the shader by the face colour / style), channel G = accent (tongue, blush, glints).
// A face is a KEY from shared/faces.js. 'combo' faces = eye style + mouth style with the generic 7 expression states; 'icon' faces draw a whole animated picture and get the expressions as post-effects.
// Animation: eye darting, random "talking" mouth, blinks (from the animator's uExpr) and per-face micro animations; redrawn at ~12 Hz only while something moves (never at quality 0).
import * as THREE from 'three';
import { FACES } from '../shared/faces.js';

export const EXPR = { neutral: 0, blink: 1, happy: 2, hurt: 3, dizzy: 4, joy: 5, determined: 6 };
export const FACE_W = 128, FACE_H = 96;
const RED = '#ff0000', GRN = '#00ff00';
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- primitives (also used by the decal painter)
export function arc(g, x, y, r, a0, a1, lw, col = RED) { g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.beginPath(); g.arc(x, y, r, a0, a1); g.stroke(); }
export function line(g, x0, y0, x1, y1, lw, col = RED) { g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
export function ell(g, x, y, rx, ry, col = RED) { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), 0, 0, TAU); g.fill(); }
export function heart(g, x, y, s, col = RED) { g.fillStyle = col; g.beginPath(); g.moveTo(x, y + s * 0.9); g.bezierCurveTo(x - s * 1.5, y - s * 0.2, x - s * 0.7, y - s * 1.2, x, y - s * 0.4); g.bezierCurveTo(x + s * 0.7, y - s * 1.2, x + s * 1.5, y - s * 0.2, x, y + s * 0.9); g.fill(); }
export function star(g, x, y, r, col = RED, pts = 5, rot = 0) { g.fillStyle = col; g.beginPath(); for (let i = 0; i < pts * 2; i++) { const a = -Math.PI / 2 + rot + (i * Math.PI) / pts, rr = i % 2 ? r * 0.45 : r; g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.fill(); }
function spiral(g, x, y, r, lw, rot = 0) { g.strokeStyle = RED; g.lineWidth = lw * 0.62; g.lineCap = 'round'; g.beginPath(); for (let i = 0; i <= 70; i++) { const a = i * 0.32 + rot, rr = (r * 1.12 * i) / 70; g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.stroke(); }
function wavy(g, x, y, w, amp, lw, ph = 0) { g.strokeStyle = RED; g.lineWidth = lw; g.lineCap = 'round'; g.beginPath(); for (let i = 0; i <= 24; i++) { const px = x - w / 2 + (w * i) / 24, py = y + Math.sin((i / 24) * Math.PI * 4 + ph) * amp; g[i ? 'lineTo' : 'moveTo'](px, py); } g.stroke(); }
const cut = (g, fn) => { g.globalCompositeOperation = 'destination-out'; fn(); g.globalCompositeOperation = 'lighter'; };
const rr = (g, x, y, w, h, r, col = RED) => { g.fillStyle = col; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };

// ---------------------------------------------------------------- eyes / mouths (combo faces)
const eyePos = (c, single) => (single ? [[64 + c.lx * 5, 42 + c.ly * 3]] : [[40 + c.lx * 4, 40 + c.ly * 3], [88 + c.lx * 4, 40 + c.ly * 3]]);
const EYES = {
  round(g, c) { for (const [x, y] of eyePos(c)) { ell(g, x, y, 11, 13); cut(g, () => ell(g, x - 3, y - 5, 3.5, 3.5, '#000')); } },
  arcs(g, c) { for (const [x, y] of eyePos(c)) arc(g, x, y + 6, 11, 1.15 * Math.PI, 1.85 * Math.PI, 5); },
  cat(g, c) { for (const [x, y] of eyePos(c)) { ell(g, x, y, 11, 13); cut(g, () => ell(g, x, y, 2.5 + Math.sin(c.t * 0.9) * 0.6, 10, '#000')); } },
  cyclops(g, c) { const [[x, y]] = eyePos(c, true); ell(g, x, y, 21, 17); cut(g, () => ell(g, x, y, 8, 8, '#000')); ell(g, x + c.lx * 3, y + c.ly * 2, 4, 4); },
  visor(g, c) { rr(g, 18, 33, 92, 14, 7); const gx = 24 + ((c.t * 38) % 80); g.fillStyle = GRN; g.fillRect(gx, 37, 12, 6); },
  x(g, c) { for (const [x, y] of eyePos(c)) { line(g, x - 9, y - 9, x + 9, y + 9, 5); line(g, x + 9, y - 9, x - 9, y + 9, 5); } },
  heart(g, c) { const k = 1 + Math.sin(c.t * 5) * 0.08; for (const [x, y] of eyePos(c)) heart(g, x, y, 9 * k); },
  star(g, c) { for (const [x, y] of eyePos(c)) star(g, x, y, 14, RED, 5, Math.sin(c.t * 2) * 0.15); },
  spiral(g, c) { for (const [x, y] of eyePos(c)) spiral(g, x, y, 13, 3.2, c.t * 3); },
  angry(g, c) { eyePos(c).forEach(([x, y], i) => { const s = i ? -1 : 1; g.fillStyle = RED; g.beginPath(); g.moveTo(x - 13 * s, y - 9); g.lineTo(x + 13 * s, y - 2); g.lineTo(x + 11 * s, y + 12); g.lineTo(x - 11 * s, y + 10); g.closePath(); g.fill(); }); },
  evil(g, c) { eyePos(c).forEach(([x, y], i) => { const s = i ? -1 : 1; g.fillStyle = RED; g.beginPath(); g.moveTo(x - 14 * s, y - 8); g.quadraticCurveTo(x, y - 14, x + 14 * s, y + 4); g.quadraticCurveTo(x, y + 12, x - 14 * s, y - 8); g.fill(); cut(g, () => ell(g, x + 3 * s, y, 3, 5, '#000')); }); },
  sleepy(g, c) { for (const [x, y] of eyePos(c)) { g.fillStyle = RED; g.beginPath(); g.ellipse(x, y + 3, 12, 11, 0, 0, Math.PI); g.fill(); line(g, x - 13, y + 3, x + 13, y + 3, 3); } const k = (c.t * 0.5) % 1; g.globalAlpha = 1 - k; g.font = '700 ' + (10 + k * 8) + 'px sans-serif'; g.fillStyle = GRN; g.fillText('z', 100 + k * 8, 30 - k * 18); g.globalAlpha = 1; },
  wink(g, c) { const [a, b] = eyePos(c); ell(g, a[0], a[1], 11, 13); cut(g, () => ell(g, a[0] - 3, a[1] - 5, 3.5, 3.5, '#000')); line(g, b[0] - 10, b[1] - 8, b[0] + 8, b[1], 4.5); line(g, b[0] + 8, b[1], b[0] - 10, b[1] + 8, 4.5); },
  shades(g, c) { for (const [x, y] of eyePos(c)) rr(g, x - 18, y - 10, 36, 22, [4, 4, 14, 14]); line(g, 58, 36, 70, 36, 4); const k = (c.t * 0.35) % 1, gx = 14 + k * 100; g.fillStyle = GRN; g.globalAlpha = k < 0.5 ? 1 : 0; g.fillRect(gx, 31, 7, 3); g.globalAlpha = 1; g.fillRect(28, 34, 9, 3); g.fillRect(76, 34, 9, 3); },
  dots(g, c) { for (const [ex, ey] of eyePos(c)) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (Math.hypot(i, j) < 2.6) ell(g, ex + i * 6, ey + j * 6, 2.5, 2.5); },
  sockets(g, c) { for (const [x, y] of eyePos(c)) { ell(g, x, y, 14, 15); cut(g, () => ell(g, x, y + 1, 8, 9, '#000')); ell(g, x + c.lx * 2, y + 1 + c.ly * 2, 2.6, 2.6); } },
  hollow(g, c) { for (const [x, y] of eyePos(c)) { ell(g, x, y, 12, 15); cut(g, () => ell(g, x, y + 1, 7, 10, '#000')); } },
  dollar(g, c) { g.font = '900 30px "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = RED; const k = 1 + Math.sin(c.t * 4) * 0.07; for (const [x, y] of eyePos(c)) { g.save(); g.translate(x, y); g.scale(k, k); g.fillText('$', 0, 1); g.restore(); } },
  fireeyes(g, c) { for (const [x, y] of eyePos(c)) { const f = Math.sin(c.t * 14 + x) * 2; g.fillStyle = RED; g.beginPath(); g.moveTo(x, y - 16 - f); g.bezierCurveTo(x + 14, y - 4, x + 12, y + 12, x, y + 13); g.bezierCurveTo(x - 13, y + 12, x - 12, y - 2, x - 4, y - 8); g.bezierCurveTo(x - 3, y - 12, x - 1, y - 12 - f, x, y - 16 - f); g.fill(); cut(g, () => ell(g, x, y + 5, 4, 5, '#000')); } },
  uwu(g, c) { for (const [x, y] of eyePos(c)) arc(g, x, y - 2, 10, 0.05 * Math.PI, 0.95 * Math.PI, 5); },
  wow(g, c) { for (const [x, y] of eyePos(c)) { ell(g, x, y, 13, 15); cut(g, () => ell(g, x, y, 9, 11, '#000')); ell(g, x + c.lx * 3, y + c.ly * 3, 5, 5); } },
  tear(g, c) { eyePos(c).forEach(([x, y], i) => { ell(g, x, y + 2, 10, 12); cut(g, () => ell(g, x - 3, y - 2, 3.2, 3.2, '#000')); line(g, x - 12 * (i ? -1 : 1), y - 12, x + 10 * (i ? -1 : 1), y - 17, 3.5); const k = (c.t * 0.7 + i * 0.4) % 1; g.globalAlpha = 1 - k * k; ell(g, x + (i ? 8 : -8), y + 12 + k * 30, 3, 4.5, GRN); g.globalAlpha = 1; }); },
  diamond(g, c) { for (const [x, y] of eyePos(c)) { g.fillStyle = RED; g.beginPath(); g.moveTo(x, y - 15); g.lineTo(x + 11, y); g.lineTo(x, y + 15); g.lineTo(x - 11, y); g.closePath(); g.fill(); cut(g, () => { g.fillStyle = '#000'; g.beginPath(); g.moveTo(x - 3, y - 6); g.lineTo(x + 3, y - 6); g.lineTo(x, y - 1); g.closePath(); g.fill(); }); } },
};
const MOUTHS = {
  smile(g) { arc(g, 64, 50, 17, 0.2 * Math.PI, 0.8 * Math.PI, 4); },
  teeth(g) { rr(g, 34, 58, 60, 20, [2, 2, 14, 14]); cut(g, () => { for (let i = 0; i < 4; i++) g.fillRect(46 + i * 12, 58, 2.5, 20); g.fillRect(34, 66, 60, 2.5); }); },
  open(g) { g.fillStyle = RED; g.beginPath(); g.arc(64, 58, 15, 0, Math.PI); g.closePath(); g.fill(); ell(g, 28, 62, 8, 5, GRN); ell(g, 100, 62, 8, 5, GRN); },
  omega(g) { arc(g, 57, 62, 8, 0.05 * Math.PI, 0.95 * Math.PI, 3.5); arc(g, 71, 62, 8, 0.05 * Math.PI, 0.95 * Math.PI, 3.5); for (const s of [-1, 1]) for (const dy of [-5, 4]) line(g, 64 + s * 38, 64 + dy * 0.5, 64 + s * 58, 64 + dy * 1.6, 2.4, GRN); },
  omegasmall(g) { arc(g, 56, 62, 7, 0.1 * Math.PI, 0.95 * Math.PI, 3.5); arc(g, 72, 62, 7, 0.05 * Math.PI, 0.9 * Math.PI, 3.5); ell(g, 22, 62, 8, 5, GRN); ell(g, 106, 62, 8, 5, GRN); },
  flat(g, c) { line(g, 52, 72, 76, 72, 4); },
  wavy(g, c) { wavy(g, 64, 68, 38, 3.5, 3.5, c.t * 3); },
  frown(g) { arc(g, 64, 78, 17, 1.15 * Math.PI, 1.85 * Math.PI, 4.5); },
  tongue(g, c) { arc(g, 64, 52, 18, 0.15 * Math.PI, 0.85 * Math.PI, 4.5); const k = 1 + Math.sin(c.t * 5) * 0.12; g.fillStyle = GRN; g.beginPath(); g.roundRect(56, 62, 16, 14 * k, [1, 1, 8, 8]); g.fill(); },
  smalo(g) { ell(g, 64, 68, 5, 6); },
  eq(g, c) { for (let i = 0; i < 9; i++) { const h = 4 + (Math.sin(c.t * (6 + i * 1.7) + i * 2.1) * 0.5 + 0.5) * 16; rr(g, 30 + i * 8.5, 80 - h, 5, h, 2); } },
  jagged(g) { g.strokeStyle = RED; g.lineWidth = 4; g.lineJoin = 'round'; g.beginPath(); g.moveTo(30, 62); for (let i = 0; i < 8; i++) g.lineTo(30 + (i + 1) * 9.5, i % 2 ? 62 : 76); g.stroke(); },
  smirk(g) { arc(g, 66, 58, 16, 0.18 * Math.PI, 0.7 * Math.PI, 4.5); ell(g, 78, 72, 5, 6, GRN); },
  dotsmile(g) { for (let i = 0; i < 7; i++) ell(g, 40 + i * 8, 70 + [-4, -1, 1, 2, 1, -1, -4][i] * 1.8, 2.6, 2.6); },
  skullteeth(g) { rr(g, 40, 64, 48, 14, 3); cut(g, () => { for (let i = 1; i < 6; i++) g.fillRect(40 + i * 8, 64, 1.8, 14); }); },
  w(g) { arc(g, 58, 64, 6, 0.05 * Math.PI, 0.95 * Math.PI, 3.5); arc(g, 70, 64, 6, 0.05 * Math.PI, 0.95 * Math.PI, 3.5); ell(g, 24, 62, 7, 4.5, GRN); ell(g, 104, 62, 7, 4.5, GRN); },
  ghosto(g, c) { ell(g, 64, 70, 6 + Math.sin(c.t * 3) * 1.5, 8 + Math.sin(c.t * 3) * 2); },
  blushsmile(g) { arc(g, 64, 52, 15, 0.2 * Math.PI, 0.8 * Math.PI, 4); ell(g, 22, 56, 9, 5.5, GRN); ell(g, 106, 56, 9, 5.5, GRN); },
};
// face key -> [eyes, mouth, talkable]
const COMBO = {
  smile: ['round', 'smile', 1], grin: ['round', 'teeth'], happy: ['arcs', 'open'], cat: ['cat', 'omega', 1], cyclops: ['cyclops', 'flat', 1], visor: ['visor', 'flat'], x: ['x', 'wavy'], hearts: ['heart', 'omegasmall'],
  stars: ['star', 'smile', 1], spiral: ['spiral', 'wavy'], angry: ['angry', 'frown'], evil: ['evil', 'jagged'], sleepy: ['sleepy', 'smalo'], wink: ['wink', 'smirk', 1], tongue: ['round', 'tongue'],
  shades: ['shades', 'smirk', 1], matrix: ['dots', 'dotsmile'], skull: ['sockets', 'skullteeth'], ghost: ['hollow', 'ghosto'], dollar: ['dollar', 'teeth'], fire: ['fireeyes', 'smile', 1], uwu: ['uwu', 'w'],
  wow: ['wow', 'smalo'], sad: ['tear', 'frown'], blush: ['arcs', 'blushsmile', 1], eq: ['round', 'eq'], diamond: ['diamond', 'smile', 1],
};

// ---------------------------------------------------------------- icon faces
const INVADER = [['00100000100', '00010001000', '00111111100', '01101110110', '11111111111', '10111111101', '10100000101', '00011011000'], ['00100000100', '10010001001', '10111111101', '11101110111', '11111111111', '01111111110', '00100000100', '01000000010']];
const ICONS = {
  invader(g, c) { const f = INVADER[Math.floor(c.t * 2) % 2], s = 7, ox = 64 - 5.5 * s + Math.sin(c.t * 1.3) * 8, oy = 22; g.fillStyle = RED; f.forEach((row, y) => { for (let x = 0; x < 11; x++) if (row[x] === '1') g.fillRect(ox + x * s, oy + y * s, s - 0.8, s - 0.8); }); },
  loading(g, c) { arc(g, 64, 44, 21, c.t * 5, c.t * 5 + Math.PI * 1.5, 6); for (let i = 0; i < 3; i++) { g.globalAlpha = 0.35 + 0.65 * Math.max(0, Math.sin(c.t * 5 - i * 0.9)); ell(g, 50 + i * 14, 80, 4, 4); } g.globalAlpha = 1; },
  battery(g, c) { const lvl = (c.t * 0.6) % 1.25, n = Math.min(4, Math.floor(lvl * 4)), low = lvl > 1.0; g.strokeStyle = RED; g.lineWidth = 4; g.beginPath(); g.roundRect(24, 26, 74, 40, 8); g.stroke(); rr(g, 100, 38, 8, 16, 2); for (let i = 0; i < n; i++) rr(g, 31 + i * 16.5, 33, 13.5, 26, 3); if (low && Math.floor(c.t * 6) % 2) { g.globalAlpha = 0.5; } g.globalAlpha = 1; star(g, 64, 80, 0.01, RED, 4); },
  wifi(g, c) { const n = 1 + (Math.floor(c.t * 2.6) % 3); for (let i = 0; i < 3; i++) { g.globalAlpha = i < n ? 1 : 0.18; arc(g, 64, 70, 14 + i * 13, -0.75 * Math.PI, -0.25 * Math.PI, 5.5); } g.globalAlpha = 1; ell(g, 64, 70, 4.5, 4.5); },
  rain(g, c) { for (let i = 0; i < 12; i++) { const x = 8 + i * 10, sp = 30 + ((i * 37) % 23), off = (i * 53) % 96, head = (c.t * sp + off) % 130; for (let k = 0; k < 7; k++) { const y = head - k * 9; if (y < 0 || y > 96) continue; g.globalAlpha = 1 - k / 7; if (k === 0) g.fillStyle = GRN; else g.fillStyle = RED; g.fillRect(x, y, 5, 6); } } g.globalAlpha = 1; },
  cloud(g, c) { g.fillStyle = RED; g.beginPath(); g.arc(46, 34, 14, 0, TAU); g.arc(64, 26, 17, 0, TAU); g.arc(84, 34, 14, 0, TAU); g.rect(46, 34, 38, 14); g.fill(); cut(g, () => { ell(g, 56, 36, 2.6, 3.4, '#000'); ell(g, 74, 36, 2.6, 3.4, '#000'); }); for (let i = 0; i < 6; i++) { const k = (c.t * 0.9 + i * 0.173) % 1; ell(g, 38 + i * 11 + (i % 2) * 3, 54 + k * 38, 2.2, 4, GRN); } },
  ecg(g, c) { g.strokeStyle = RED; g.lineWidth = 4; g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath(); for (let x = 0; x <= 128; x += 2) { const p = ((x + c.t * 60) % 64) / 64, y = 48 + (p < 0.45 ? 0 : p < 0.5 ? -6 : p < 0.55 ? 26 : p < 0.6 ? -34 : p < 0.65 ? 12 : p < 0.7 ? 0 : p < 0.82 ? -5 * Math.sin((p - 0.7) / 0.12 * Math.PI) : 0); g[x ? 'lineTo' : 'moveTo'](x, y); } g.stroke(); ell(g, 118 - ((c.t * 60) % 4), 48, 0.01, 0.01); },
  binary(g, c) { g.font = '700 17px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) { const seed = Math.sin((i + 1) * 12.9898 + r * 78.233 + Math.floor(c.t * (2 + r)) * 3.7) * 43758.5453; const bit = seed - Math.floor(seed) > 0.5 ? '1' : '0'; g.fillStyle = (i + r) % 4 === 0 ? GRN : RED; g.fillText(bit, 14 + i * 12.5, 22 + r * 26); } },
};
export const ANIMATED = new Set(['invader', 'loading', 'battery', 'wifi', 'rain', 'cloud', 'ecg', 'binary', 'eq', 'sleepy', 'sad', 'visor', 'spiral', 'heart', 'star', 'fire', 'dollar', 'shades', 'ghost', 'tongue', 'cat']);

// ---------------------------------------------------------------- expression handling
function comboFace(g, key, c) {
  const [eyes, mouth, talk] = COMBO[key], e = c.expr, single = eyes === 'cyclops', P = eyePos(c, single), sgn = (i) => (i ? -1 : 1);
  if (e === EXPR.neutral || e === EXPR.determined) {
    EYES[eyes](g, c);
    if (e === EXPR.neutral && talk && c.talk > 0.15) { const o = 4 + 9 * c.talk; ell(g, 64, 66, 8 + o * 0.5, o * 0.6); } else MOUTHS[mouth](g, c);
    if (e === EXPR.determined) P.forEach(([x, y], i) => { const s = sgn(i); line(g, x - 16 * s, y - 15, x + 14 * s, y - 8, 5, GRN); });
  } else if (e === EXPR.blink) {
    for (const [x, y] of P) { if (eyes === 'visor') line(g, 18, 40, 110, 40, 4); else line(g, x - (single ? 21 : 11), y + 3, x + (single ? 21 : 11), y + 3, 4.5); }
    MOUTHS[mouth](g, c);
  } else if (e === EXPR.happy) {
    for (const [x, y] of P) arc(g, x, y + 7, single ? 20 : 11, 1.12 * Math.PI, 1.88 * Math.PI, 5.5);
    MOUTHS.open(g, c);
  } else if (e === EXPR.hurt) {
    P.forEach(([x, y], i) => { const s = sgn(i); line(g, x - 10 * s, y - 9, x + 9 * s, y, 5); line(g, x + 9 * s, y, x - 10 * s, y + 9, 5); });
    wavy(g, 64, 70, 30, 3, 3.5, c.t * 30); ell(g, 108, 28 + ((c.t * 30) % 10), 4, 6.5, GRN);
  } else if (e === EXPR.dizzy) {
    for (const [x, y] of P) spiral(g, x, y, single ? 20 : 12, 3.2, c.t * 6);
    wavy(g, 64, 70, 36, 4, 3.5, c.t * 6);
  } else { // joy
    for (const [x, y] of P) arc(g, x, y + 8, single ? 22 : 12, 1.1 * Math.PI, 1.9 * Math.PI, 6.5);
    g.fillStyle = RED; g.beginPath(); g.arc(64, 54, 20, 0, Math.PI); g.closePath(); g.fill();
    const k = c.t * 3; star(g, 14, 22, 8, GRN, 4, k); star(g, 114, 20, 8, GRN, 4, -k); star(g, 112, 70, 5, GRN, 4, k);
  }
}
function iconFace(g, key, c) {
  const e = c.expr; g.save();
  if (e === EXPR.hurt) { g.translate(Math.sin(c.t * 80) * 3, Math.cos(c.t * 70) * 2); g.globalAlpha = 0.6 + 0.4 * Math.sin(c.t * 50); }
  else if (e === EXPR.dizzy) { g.translate(64, 48); g.rotate(Math.sin(c.t * 5) * 0.22); g.translate(-64, -48); }
  else if (e === EXPR.joy) { g.translate(64, 48); const k = 1 + 0.07 * Math.sin(c.t * 14); g.scale(k, k); g.translate(-64, -48); }
  else if (e === EXPR.blink) g.globalAlpha = 0.28;
  ICONS[key](g, c); g.restore();
  if (e === EXPR.happy || e === EXPR.joy) { star(g, 14, 22, 7, GRN, 4, c.t * 3); star(g, 114, 74, 6, GRN, 4, -c.t * 3); }
  if (e === EXPR.determined) { line(g, 20, 12, 52, 18, 5, GRN); line(g, 108, 12, 76, 18, 5, GRN); }
}
export function drawFace(g, key, c) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.fillStyle = '#000'; g.fillRect(0, 0, FACE_W, FACE_H);
  g.globalCompositeOperation = 'lighter'; g.shadowColor = RED; g.shadowBlur = 2.5; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (COMBO[key]) comboFace(g, key, c); else if (ICONS[key]) iconFace(g, key, c); else comboFace(g, 'smile', c);
  g.shadowBlur = 0; g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
}
export const FACE_DEFAULT_ACCENT = { hearts: '#ff9ad8', blush: '#ff9ad8', happy: '#ff9ad8', wink: '#ff6f9a', tongue: '#ff6f9a', tear: '#7fd0ff', sad: '#7fd0ff', cloud: '#7fd0ff', visor: '#ffffff', shades: '#ffffff', default: '#ffffff' };

// ---------------------------------------------------------------- per-robot animator
export function createFaceAnimator(key = 'smile') {
  const cv = document.createElement('canvas'); cv.width = FACE_W; cv.height = FACE_H;
  const g = cv.getContext('2d', { willReadFrequently: false });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.NoColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
  const S = { key, lx: 0, ly: 0, tx: 0, ty: 0, nextLook: 1 + Math.random() * 2, talk: 0, talkT: 0, nextTalk: 3 + Math.random() * 5, last: -9, expr: -1, dirty: true, t0: Math.random() * 50 };
  const c = { t: 0, lx: 0, ly: 0, talk: 0, expr: 0 };
  const api = {
    tex, canvas: cv, get key() { return S.key; },
    setFace(k) { S.key = k; S.dirty = true; },
    draw(expr, t) { c.t = t + S.t0; c.lx = S.lx; c.ly = S.ly; c.talk = S.talk; c.expr = expr; drawFace(g, S.key, c); tex.needsUpdate = true; S.last = t; S.expr = expr; S.dirty = false; },
    // quality 0: static (redraw only when the expression changes); otherwise darting eyes, talking and the face's own animation at ~12 Hz
    update(dt, t, expr, quality = 1) {
      let moving = false;
      if (quality > 0) {
        S.nextLook -= dt; if (S.nextLook <= 0) { S.nextLook = 0.9 + Math.random() * 2.6; const r = Math.random(); S.tx = r < 0.3 ? 0 : (Math.random() - 0.5) * 2; S.ty = r < 0.3 ? 0 : (Math.random() - 0.5) * 1.2; }
        const dx = S.tx - S.lx, dy = S.ty - S.ly; if (Math.abs(dx) + Math.abs(dy) > 0.01) { const k = Math.min(1, dt * 14); S.lx += dx * k; S.ly += dy * k; moving = true; }
        S.nextTalk -= dt; if (S.nextTalk <= 0) { S.talkT = 0.9 + Math.random() * 1.4; S.nextTalk = 5 + Math.random() * 8; }
        if (S.talkT > 0) { S.talkT -= dt; S.talk = Math.max(0, 0.5 + 0.5 * Math.sin(t * 22)) * Math.min(1, S.talkT * 4); moving = true; } else if (S.talk !== 0) { S.talk = 0; moving = true; }
      }
      const anim = quality > 0 && (ANIMATED.has(S.key) || expr === EXPR.hurt || expr === EXPR.dizzy || expr === EXPR.joy || moving);
      if (S.dirty || expr !== S.expr || (anim && t - S.last > 0.083)) api.draw(expr, t);
    },
    dispose() { tex.dispose(); },
  };
  return api;
}
export const faceKeys = FACES.map((f) => f.key);
