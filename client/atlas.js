// Procedural canvas art (no engine dependencies): floor paint, bump and roughness maps, LED board, small sprites.
export const COL = { a: 0x2f7bff, b: 0xff4a3d, n: 0xffe14a, off: 0x56627a };
export const CSS = { a: '#2f7bff', b: '#ff4a3d', n: '#ffe14a' };

const mk = (w, h) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')];
};
export const hexA = (hex, a) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
const radial = (ctx, x, y, r, stops) => {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
};
// Small deterministic PRNG so a map always gets the same scuffs.
const rng = (seed) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

export function glowCanvas() {
  const [c, g] = mk(128, 128);
  g.fillStyle = radial(g, 64, 64, 64, [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,.5)'], [0.6, 'rgba(255,255,255,.1)'], [1, 'rgba(255,255,255,0)']]);
  g.fillRect(0, 0, 128, 128);
  return c;
}
export function ringCanvas() {
  const [c, g] = mk(128, 128);
  g.fillStyle = radial(g, 64, 64, 62, [[0, 'rgba(255,255,255,0)'], [0.7, 'rgba(255,255,255,.9)'], [0.85, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']]);
  g.fillRect(0, 0, 128, 128);
  return c;
}
export function contactShadowCanvas() {
  const [c, g] = mk(64, 64);
  g.fillStyle = radial(g, 32, 32, 32, [[0, 'rgba(0,0,0,.92)'], [0.55, 'rgba(0,0,0,.72)'], [0.85, 'rgba(0,0,0,.28)'], [1, 'rgba(0,0,0,0)']]);
  g.fillRect(0, 0, 64, 64);
  return c;
}

// LED ribbon: a long strip of messages that scrolls. words = [[text, color], ...]
export function ledCanvas(items) {
  const [c, g] = mk(4096, 256);
  g.fillStyle = '#05070f'; g.fillRect(0, 0, 4096, 256);
  let fs = 200, total = 0;
  do { g.font = `900 ${fs}px "Segoe UI", Arial, sans-serif`; total = items.reduce((a, it) => a + g.measureText(it[0]).width, 0); fs -= 8; } while (total + items.length * 160 > 4096 && fs > 70);
  g.textBaseline = 'middle';
  const gap = (4096 - total) / items.length;
  let x = gap / 2;
  for (const [t, col] of items) {
    const w = g.measureText(t).width;
    g.shadowColor = col; g.shadowBlur = 18; g.fillStyle = col; g.fillText(t, x, 138); g.shadowBlur = 0;
    const sx = x + w + gap / 2; g.fillStyle = col; g.beginPath(); g.moveTo(sx, 108); g.lineTo(sx + 16, 138); g.lineTo(sx, 168); g.lineTo(sx - 16, 138); g.closePath(); g.fill();
    x += w + gap;
  }
  g.fillStyle = 'rgba(0,0,0,.42)'; // LED diode mask: darker gaps between 8px cells
  for (let y = 0; y < 256; y += 8) g.fillRect(0, y, 4096, 2);
  for (let xx = 0; xx < 4096; xx += 8) g.fillRect(xx, 0, 2, 256);
  return c;
}

export function concreteCanvas(base = '#2a3040', size = 256) {
  const [c, g] = mk(size, size);
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  const img = g.getImageData(0, 0, size, size), d = img.data, r = rng(7);
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 34; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; g.strokeRect(1, 1, size - 2, size - 2);
  return c;
}

// Floor: colour, bump and roughness canvases for an arena map (1600x900 world units painted at 1.28 px/unit).
export function floorMaps(map) {
  const disc = map.kind === 'disc', MW = map.w || 1600, MH = map.h || 900, S = (disc ? 0.5 : 1) * Math.min(2048 / MW, 4096 / MH), W = Math.round(MW * S), H = Math.round(MH * S);
  const [c, g] = mk(W, H), [b, bg] = mk(W, H), [q, qg] = mk(W, H);
  const th = map.theme, r = rng(hash(map.id));
  for (const ctx of [g, bg, qg]) ctx.scale(S, S);
  const lift = (h) => { if (disc) return 'rgb(84,94,114)'; const n = parseInt(h.slice(1), 16), m = (a, b) => Math.round(a * 0.35 + b * 0.65); return `rgb(${m(n >> 16, 112)},${m((n >> 8) & 255, 122)},${m(n & 255, 142)})`; }; // lit court: theme tint at a readable mid-tone
  g.fillStyle = lift(th.floor); g.fillRect(0, 0, MW, MH);
  bg.fillStyle = '#9a9a9a'; bg.fillRect(0, 0, MW, MH);
  qg.fillStyle = '#3a3a3a'; qg.fillRect(0, 0, MW, MH);
  g.fillStyle = radial(g, (MW / 2), (MH / 2), MH, [[0, 'rgba(255,255,255,.08)'], [1, 'rgba(0,0,0,.18)']]); g.fillRect(0, 0, MW, MH);
  // team zones: tinted end bands with chevrons pointing at the centre
  for (const [x0, col, dir] of disc ? [] : [[0, th.accent, 1], [MW, th.accent2, -1]]) {
    g.fillStyle = radial(g, x0, (MH / 2), 760, [[0, hexA(col, 0.34)], [1, 'rgba(0,0,0,0)']]); g.fillRect(0, 0, MW, MH);
    g.fillStyle = hexA(col, 0.07); g.fillRect(x0 === 0 ? 0 : (MW - 260), 0, 260, MH);
    g.strokeStyle = hexA(col, 0.22); g.lineWidth = 10; g.lineJoin = 'miter';
    for (let k = 0; k < 4; k++) { const cx = x0 + dir * (150 + k * 22); g.beginPath(); g.moveTo(cx - dir * 40, (MH / 2) - 70); g.lineTo(cx, (MH / 2)); g.lineTo(cx - dir * 40, (MH / 2) + 70); g.stroke(); }
  }
  // panel seams + rivets
  const PN = 100;
  const seam = (x1, y1, x2, y2, ox, oy) => {
    g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    g.strokeStyle = 'rgba(170,200,255,.11)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x1 + ox, y1 + oy); g.lineTo(x2 + ox, y2 + oy); g.stroke();
    bg.strokeStyle = '#262626'; bg.lineWidth = 3; bg.beginPath(); bg.moveTo(x1, y1); bg.lineTo(x2, y2); bg.stroke();
  };
  for (let x = 0; x <= MW; x += PN) seam(x, 0, x, MH, 2, 0);
  for (let y = 0; y <= MH; y += PN) seam(0, y, MW, y, 0, 2);
  if (map.slip) { // ice: frosted sheen and long skate scratches over the panels
    g.fillStyle = radial(g, MW / 2, MH / 2, MH * 0.9, [[0, 'rgba(210,235,255,.22)'], [1, 'rgba(120,170,220,.06)']]); g.fillRect(0, 0, MW, MH);
    for (let i = 0; i < 160; i++) {
      const x = r() * MW, y = r() * MH, a = r() * 6.283, L = 90 + r() * 330, bend = (r() - 0.5) * 120;
      g.strokeStyle = `rgba(225,242,255,${0.05 + r() * 0.16})`; g.lineWidth = 0.8 + r() * 1.6;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * L / 2 + bend, y + Math.sin(a) * L / 2 + bend, x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke();
    }
  }
  for (let x = 0; x < MW; x += PN) for (let y = 0; y < MH; y += PN) {
    const v = r();
    qg.fillStyle = v < 0.25 ? 'rgba(255,255,255,.18)' : v < 0.5 ? 'rgba(0,0,0,.22)' : 'rgba(0,0,0,0)'; qg.fillRect(x + 3, y + 3, PN - 6, PN - 6);
    g.fillStyle = v < 0.25 ? 'rgba(255,255,255,.025)' : v < 0.5 ? 'rgba(0,0,0,.12)' : 'rgba(0,0,0,0)'; g.fillRect(x + 3, y + 3, PN - 6, PN - 6);
    for (const [ox, oy] of [[8, 8], [PN - 8, 8], [8, PN - 8], [PN - 8, PN - 8]]) {
      g.fillStyle = 'rgba(190,210,255,.16)'; g.beginPath(); g.arc(x + ox, y + oy, 1.8, 0, 7); g.fill();
      bg.fillStyle = '#c8c8c8'; bg.beginPath(); bg.arc(x + ox, y + oy, 2, 0, 7); bg.fill();
    }
  }
  // painted lanes + centre logo (laser maps only: disc maps draw their own markings)
  if (!disc) {
  g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 3; g.setLineDash([36, 26]);
  for (const y of [MH / 6, MH * 5 / 6]) { g.beginPath(); g.moveTo(260, y); g.lineTo((MW - 260), y); g.stroke(); }
  g.setLineDash([]);
  g.lineWidth = 4; g.beginPath(); g.moveTo((MW / 2), 0); g.lineTo((MW / 2), MH); g.stroke();
  g.beginPath(); g.arc((MW / 2), (MH / 2), 170, 0, 7); g.stroke(); g.lineWidth = 1.5; g.beginPath(); g.arc((MW / 2), (MH / 2), 192, 0, 7); g.stroke();
  g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.arc((MW / 2), (MH / 2), 168, 0, 7); g.fill();
  g.save(); g.translate((MW / 2), (MH / 2)); g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 6;
  g.beginPath(); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + 0.52; g.lineTo(Math.cos(a) * 118, Math.sin(a) * 118); } g.closePath(); g.stroke();
  g.fillStyle = 'rgba(255,255,255,.3)'; g.font = '800 64px "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('LL', 0, 4);
  g.restore();
  }
  // node slots: dim sockets where nodes pop up
  for (const p of map.pads || []) {
    g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.arc(p.x, p.y, 40, 0, 7); g.fill();
    g.strokeStyle = 'rgba(190,210,255,.35)'; g.lineWidth = 2.4; g.beginPath(); g.arc(p.x, p.y, 38, 0, 7); g.stroke();
    g.lineWidth = 1.4; g.beginPath(); g.arc(p.x, p.y, 24, 0, 7); g.stroke();
    for (let k = 0; k < 4; k++) { const a = (k / 4) * 6.283 + 0.78; g.beginPath(); g.moveTo(p.x + Math.cos(a) * 38, p.y + Math.sin(a) * 38); g.lineTo(p.x + Math.cos(a) * 48, p.y + Math.sin(a) * 48); g.stroke(); }
    bg.fillStyle = '#4a4a4a'; bg.beginPath(); bg.arc(p.x, p.y, 36, 0, 7); bg.fill();
    qg.fillStyle = '#707070'; qg.beginPath(); qg.arc(p.x, p.y, 36, 0, 7); qg.fill();
  }
  // hazard-striped aprons under solids and emitters
  const apron = (x, y, rad) => {
    g.save(); g.beginPath(); g.arc(x, y, rad, 0, 7); g.clip();
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    g.strokeStyle = 'rgba(255,200,40,.4)'; g.lineWidth = 7;
    for (let k = -rad * 2; k < rad * 2; k += 22) { g.beginPath(); g.moveTo(x + k, y - rad); g.lineTo(x + k + rad, y + rad); g.stroke(); }
    g.restore();
    g.strokeStyle = 'rgba(255,200,40,.6)'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, rad, 0, 7); g.stroke();
  };
  for (const w of map.walls || []) {
    if (w.t === 'c') apron(w.x, w.y, w.r + 14);
    else { g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(w.x - w.w / 2 - 12, w.y - w.h / 2 - 12, w.w + 24, w.h + 24); g.strokeStyle = 'rgba(255,200,40,.5)'; g.lineWidth = 2; g.strokeRect(w.x - w.w / 2 - 12, w.y - w.h / 2 - 12, w.w + 24, w.h + 24); }
  }
  for (const e of map.emitters || []) {
    if (e.kind === 'spin' || e.kind === 'ring' || e.kind === 'orbit') apron(e.x, e.y, 46);
    if (e.kind === 'sweep') {
      g.save(); g.translate(e.x, e.y); g.rotate(Math.atan2(e.ay, e.ax));
      const L = Math.hypot(e.ax, e.ay);
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(-L - 8, -9, 2 * L + 16, 18);
      if (map.id === 'gauntlet') { g.save(); g.beginPath(); g.rect(-L - 8, -9, 2 * L + 16, 18); g.clip(); g.strokeStyle = 'rgba(255,200,40,.38)'; g.lineWidth = 6; for (let k = -L - 20; k < L + 20; k += 16) { g.beginPath(); g.moveTo(k, 9); g.lineTo(k + 14, -9); g.stroke(); } g.restore(); }
      g.strokeStyle = 'rgba(190,210,255,.45)'; g.lineWidth = 1.6; g.strokeRect(-L - 8, -9, 2 * L + 16, 18);
      g.strokeStyle = 'rgba(190,210,255,.25)'; g.lineWidth = 1; for (let k = -L; k <= L; k += 20) { g.beginPath(); g.moveTo(k, -6); g.lineTo(k, 6); g.stroke(); }
      g.restore();
    }
  }
  // scuffs and scorch marks, deterministic per map
  for (let i = 0; i < 70; i++) {
    const x = r() * MW, y = r() * MH, a = r() * 6.283, l = 14 + r() * 50;
    g.strokeStyle = `rgba(210,225,255,${0.04 + r() * 0.07})`; g.lineWidth = 0.8 + r() * 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    qg.strokeStyle = `rgba(255,255,255,${0.1 + r() * 0.15})`; qg.lineWidth = 2 + r() * 2; qg.beginPath(); qg.moveTo(x, y); qg.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); qg.stroke();
  }
  for (let i = 0; i < 14; i++) {
    const x = 80 + r() * (MW - 160), y = 60 + r() * (MH - 120), rad = 16 + r() * 34;
    g.fillStyle = radial(g, x, y, rad, [[0, 'rgba(0,0,0,.4)'], [0.6, 'rgba(0,0,0,.16)'], [1, 'rgba(0,0,0,0)']]); g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    qg.fillStyle = radial(qg, x, y, rad, [[0, 'rgba(255,255,255,.4)'], [1, 'rgba(255,255,255,0)']]); qg.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // fine noise so large flat areas never look CG-smooth
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (!disc) {
    const img = g.getImageData(0, 0, W, H), d = img.data, nr = rng(99);
    for (let i = 0; i < d.length; i += 4) { const n = (nr() - 0.5) * 8; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(img, 0, 0);
  }
  // glowing perimeter curb strips
  g.scale(S, S);
  const edge = (x1, y1, x2, y2, col, w = 5) => { g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 20; g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  if (!disc) {
    edge(2, 0, 2, MH, th.accent); edge((MW - 2), 0, (MW - 2), MH, th.accent2);
    edge(0, 2, MW, 2, 'rgba(150,180,255,.7)', 4); edge(0, (MH - 2), MW, (MH - 2), 'rgba(150,180,255,.7)', 4);
  }
  g.shadowBlur = 0;
  return { color: c, bump: b, rough: q };
}

// Back-compat: the plain colour canvas.
export const floorCanvas = (map) => floorMaps(map).color;
export const newCanvas = mk;
export const rngOf = rng;
export const hashOf = hash;
