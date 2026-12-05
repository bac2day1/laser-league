// Reads each hero's palette (an 8x8 grid of 128px vertical-gradient tiles) and its surface area per tile, then picks the tiles that carry the
// costume colour (chromatic, not skin tone) so the client can rotate exactly those to a team colour at runtime.
import { NodeIO } from '@gltf-transform/core';
import sharp from 'sharp';

export const rgb2hsv = (r, g, b) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, mx ? d / mx : 0, mx]; };
const isSkin = ([h, s, v]) => (h < 40 || h > 350) && s > 0.2 && s < 0.7 && v > 0.45;

export async function tileArea(glbPath) {
  const doc = await new NodeIO().read(glbPath), area = new Float64Array(64); let tot = 0, ymin = 1e9, ymax = -1e9;
  const P = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], q = [0, 0];
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
    const uv = p.getAttribute('TEXCOORD_0'), pos = p.getAttribute('POSITION'), ind = p.getIndices(); if (!uv || !pos) continue;
    const n = ind ? ind.getCount() : pos.getCount(), at = (i) => (ind ? ind.getScalar(i) : i);
    for (let t = 0; t + 2 < n; t += 3) {
      let cu = 0, cv = 0; for (let k = 0; k < 3; k++) { const i = at(t + k); pos.getElement(i, P[k]); uv.getElement(i, q); cu += q[0] / 3; cv += q[1] / 3; ymin = Math.min(ymin, P[k][1]); ymax = Math.max(ymax, P[k][1]); }
      const a = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], b = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
      const ar = 0.5 * Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
      area[Math.min(7, Math.max(0, Math.floor(cv * 8))) * 8 + Math.min(7, Math.max(0, Math.floor(cu * 8)))] += ar; tot += ar;
    }
  }
  return { area, tot, height: ymax - ymin };
}

export async function teamTiles(palettePng, area, tot) {
  const { data, info } = await sharp(palettePng).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), T = info.width / 8;
  const hsv = Array.from({ length: 64 }, (_, i) => { const o = (Math.floor((Math.floor(i / 8) + 0.5) * T) * info.width + Math.floor((i % 8) * T + T * 0.3)) * 4; return rgb2hsv(data[o], data[o + 1], data[o + 2]); }); // left 60% of a tile = the gradient
  const used = [...area].map((a, i) => ({ i, share: a / tot, hsv: hsv[i] })).filter((u) => u.share > 0.015 && u.hsv[1] >= 0.35 && u.hsv[2] >= 0.3 && !isSkin(u.hsv)).sort((a, b) => b.share - a.share).slice(0, 5);
  return { tiles: used.map((u) => u.i), cover: used.reduce((a, u) => a + u.share, 0), hue: used[0]?.hsv[0] ?? 0 };
}
