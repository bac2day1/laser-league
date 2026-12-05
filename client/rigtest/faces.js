// Face atlas viewer (dev): every face x the 7 expressions as drawn on the screen (R -> face colour, G -> accent).  ?team=ff3df0&scale=1&t=1.3&faces=0,3,5
import { FACES } from '../../shared/faces.js';
import { drawFace } from '../faceart3d.js';

const Q = new URLSearchParams(location.search), col = Q.get('team') || '39e6ff', sc = +(Q.get('scale') || 1), tt = +(Q.get('t') || 1.3), pick = (Q.get('faces') || '').split(',').filter(Boolean).map(Number);
const hex = (h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)], tc = hex(col);
document.body.style.cssText = 'margin:0;background:#0a0e1c;color:#9fe;font:11px monospace';
for (const f of FACES) {
  if (pick.length && !pick.includes(f.id)) continue;
  const row = document.createElement('div'); row.style.cssText = 'display:flex;align-items:center;gap:2px;margin:2px'; row.append(Object.assign(document.createElement('span'), { textContent: f.key.padEnd(10), style: 'width:80px' }));
  for (let e = 0; e < 7; e++) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 96; c.style.width = 128 * sc + 'px';
    const g = c.getContext('2d'); drawFace(g, f.key, { t: tt, lx: 0, ly: 0, talk: 0, expr: e });
    const im = g.getImageData(0, 0, 128, 96), d = im.data;
    for (let i = 0; i < d.length; i += 4) { const r = d[i] / 255, gg = d[i + 1] / 255; d[i] = Math.min(255, 4 + tc[0] * r + 255 * gg * 0.8); d[i + 1] = Math.min(255, 6 + tc[1] * r + 150 * gg * 0.8); d[i + 2] = Math.min(255, 10 + tc[2] * r + 200 * gg * 0.8); d[i + 3] = 255; }
    g.putImageData(im, 0, 0); row.append(c);
  }
  document.body.append(row);
}
window.__done = true;
