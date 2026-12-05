// Skin art: per-skin decal canvas (torso-back plate) shared by every robot wearing that skin, and the packing of the paint spec into material uniforms.
// Faces are NOT part of a skin any more: see faceart3d.js (glyphs, per robot) and the face uniforms below (colour / style).
import * as THREE from 'three';
import { star, heart, ell } from './faceart3d.js';

export const PATTERN = { solid: 0, stripes: 1, cstripe: 2, checker: 3, hazard: 4, camo: 5, flames: 6, galaxy: 7, rainbow: 8, hex: 9, circuit: 10, grad: 11, panels: 12, splat: 13, dots: 14, wood: 15, candy: 16, chev: 17, weave: 18, glitch: 19,
  storm: 20, lava: 21, toxic: 22, aurora: 23, ocean: 24, glacier: 25, code: 26, rift: 27, vein: 28, tokyo: 29, sakura: 30, plasma: 31, flow: 32, embers: 33, heart: 34 };

function drawDecals(g, d, accent) {
  if (!d) return;
  g.clearRect(0, 0, 256, 128); g.textAlign = 'center'; g.textBaseline = 'middle';
  const emblem = (id, cx, cy, s, col) => {
    g.fillStyle = col; g.strokeStyle = col; g.lineWidth = s * 0.16; g.lineJoin = 'round';
    if (id === 'star') star(g, cx, cy, s, col);
    else if (id === 'bolt') { g.beginPath(); g.moveTo(cx + s * 0.2, cy - s); g.lineTo(cx - s * 0.6, cy + s * 0.1); g.lineTo(cx - s * 0.05, cy + s * 0.1); g.lineTo(cx - s * 0.25, cy + s); g.lineTo(cx + s * 0.6, cy - s * 0.2); g.lineTo(cx + s * 0.05, cy - s * 0.2); g.closePath(); g.fill(); }
    else if (id === 'flame') { g.beginPath(); g.moveTo(cx, cy - s); g.bezierCurveTo(cx + s * 1.1, cy - s * 0.1, cx + s * 0.8, cy + s, cx, cy + s); g.bezierCurveTo(cx - s * 0.9, cy + s, cx - s * 0.9, cy, cx - s * 0.2, cy - s * 0.35); g.bezierCurveTo(cx - s * 0.1, cy - s * 0.6, cx - s * 0.05, cy - s * 0.8, cx, cy - s); g.fill(); }
    else if (id === 'skull') { ell(g, cx, cy - s * 0.15, s * 0.85, s * 0.75, col); g.fillRect(cx - s * 0.45, cy + s * 0.3, s * 0.9, s * 0.6); g.globalCompositeOperation = 'destination-out'; ell(g, cx - s * 0.35, cy - s * 0.1, s * 0.22, s * 0.25, '#000'); ell(g, cx + s * 0.35, cy - s * 0.1, s * 0.22, s * 0.25, '#000'); g.fillRect(cx - s * 0.2, cy + s * 0.35, s * 0.1, s * 0.5); g.fillRect(cx + s * 0.1, cy + s * 0.35, s * 0.1, s * 0.5); g.globalCompositeOperation = 'source-over'; }
    else if (id === 'crown') { g.beginPath(); g.moveTo(cx - s, cy + s * 0.7); g.lineTo(cx - s, cy - s * 0.6); g.lineTo(cx - s * 0.45, cy); g.lineTo(cx, cy - s * 0.8); g.lineTo(cx + s * 0.45, cy); g.lineTo(cx + s, cy - s * 0.6); g.lineTo(cx + s, cy + s * 0.7); g.closePath(); g.fill(); }
    else if (id === 'heart') heart(g, cx, cy, s * 0.8, col);
    else if (id === 'ring') { g.beginPath(); g.arc(cx, cy, s * 0.8, 0, Math.PI * 2); g.stroke(); ell(g, cx, cy, s * 0.3, s * 0.3, col); }
  };
  if (d.back) {
    if (/^[0-9A-Z]{1,3}$/.test(d.back)) { g.font = '900 104px "Arial Black", Impact, sans-serif'; g.fillStyle = accent; g.strokeStyle = d.outline || '#000'; g.lineWidth = 6; g.strokeText(d.back, 128, 66); g.fillText(d.back, 128, 66); }
    else emblem(d.back, 128, 64, 52, accent);
  }
}

const ART = new Map();
export function skinTexture(skin) {
  let t = ART.get(skin.key); if (t) return t;
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
  drawDecals(cv.getContext('2d'), skin.decals, skin.accent || '#ffffff');
  t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  ART.set(skin.key, t);
  return t;
}

export const makeSkinUniforms = () => ({
  uRC: { value: Array.from({ length: 12 }, () => new THREE.Color(1, 1, 1)) }, uRP: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, uRS: { value: Array.from({ length: 4 }, () => new THREE.Vector2(0.1, 0.5)) },
  uTint: { value: 0 }, uSkRim: { value: 0.3 }, uPhase: { value: 0 }, uHit: { value: 0 }, uFlare: { value: 0 }, uFlow: { value: 0 }, uFlick: { value: 0 }, uPh: { value: Math.random() * 20 }, uExpr: { value: 0 }, uSkinTex: { value: null }, uDecal: { value: new THREE.Vector2(1, 0) }, uFaceBox: { value: new THREE.Vector4(0, 6.17, 1.5, 1.1) },
  uFaceTex: { value: null }, uFaceCol: { value: new THREE.Color(0x39e6ff) }, uFaceSty: { value: 0 }, uFaceAcc: { value: new THREE.Color(1, 1, 1) },
});
export function packSkin(U, skin) {
  ['head', 'torso', 'arms', 'legs'].forEach((r, i) => {
    const p = skin.paint?.[r] || skin.paint?.torso || { p: 'solid', c: ['#eef3f8'] }, c = p.c;
    for (let k = 0; k < 3; k++) U.uRC.value[i * 3 + k].set(c[k] || c[c.length - 1]);
    U.uRP.value[i].set(PATTERN[p.p] ?? 0, p.s ?? 1, (p.a ?? 0) * (Math.PI / 180), p.e ?? 0);
    U.uRS.value[i].set(p.m ?? 0.1, p.r ?? 0.5);
  });
  U.uTint.value = skin.tint ?? 0; U.uSkRim.value = skin.rim ?? 0.3;
  U.uSkinTex.value = skinTexture(skin); U.uDecal.value.set(skin.decals?.back ? 1 : 0, 0);
}
