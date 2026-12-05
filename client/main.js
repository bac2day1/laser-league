import { Renderer3D } from './render3d.js';
import { Audio } from './audio.js';
import { Input, GameClient } from './game.js';
import { WsTransport, LocalTransport } from './net.js';
import { MAPS, mapById } from '../shared/maps.js';
import { TIERS } from '../shared/bots.js';
import { EV, PHASE, OVERTIME_TICKS, TICK, DASH_CD, POWER_NAMES } from '../shared/sim.js';
import { CLASSES, classById, ABILITY } from '../shared/classes.js';
import { SKINS, skinById } from '../shared/skins.js';
import { FACES, FACE_STYLES, FACE_COLORS, faceById, sanitizeLook, migrateSkinId } from '../shared/faces.js';
import { mutatorById, MUTATORS, FX } from '../shared/mutators.js';
import { MODES, modeByKey } from '../shared/modes.js';
import { DISC } from '../shared/disc.js';
import * as P3 from './preview3d.js';
import { MatchStats, buildResults, buildRoundCard } from './results.js';
import { Haptics } from './haptics.js';

const CSS = { a: '#39e6ff', b: '#ff3df0', n: '#ffe14a' };
const isDisc = (k) => !!modeByKey(k).disc;
const mapsFor = (mode) => MAPS.filter((m) => (m.kind === 'disc') === isDisc(mode));
let lastLaser = 'classic';
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
const $ = (id) => document.getElementById(id);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const tx = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; return e; };
// Every audio call goes through this guard: an exception in one call never breaks the frame loop or later calls.
const audio = (() => {
  const raw = new Audio();
  return new Proxy(raw, {
    get(t, k) {
      const v = t[k];
      if (typeof v !== 'function') return v;
      return (...a) => { try { return v.apply(t, a); } catch (e) { return undefined; } };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
})();
const input = new Input();

// ---------- settings ----------
const readSaved = () => { try { return JSON.parse(localStorage.getItem('ll-settings') || '{}') || {}; } catch { return {}; } };
const saved = readSaved();
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(0, Math.min(1, +v)) : d);
const int = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, Math.round(+v))) : d);
const cfg0 = { mapId: 'core', size: 4, tier: 2, winRounds: 3, mode: 'classic', ...(saved.cfg || {}) };
const lo0 = saved.loadout || {};
// loadout = class + look (skin, face, face colour fc (-1 = team), face style fs); lv 2 = paint-job skins; older saves carry the old 18 skin ids and no face
function loadoutFromSaved(o) {
  const v2 = o.lv === 2, skin = v2 ? o.skin : migrateSkinId(o.skin);
  return { cls: int(o.cls, 0, CLASSES.length - 1, 0), ...sanitizeLook({ ...o, skin: int(skin, 0, SKINS.length - 1, 0), fid: v2 ? o.fid : undefined }), lv: 2 };
}
const S = {
  name: typeof saved.name === 'string' ? saved.name : 'Player',
  cfg: { mapId: mapById(cfg0.mapId).id, size: int(cfg0.size, 1, 4, 4), tier: int(cfg0.tier, 0, 3, 2), winRounds: [1, 3, 5].includes(cfg0.winRounds) ? cfg0.winRounds : 3, mode: modeByKey(cfg0.mode).key },
  loadout: loadoutFromSaved(lo0),
  theme: saved.theme === 'light' ? 'light' : 'dark',
  sfx: num(saved.sfx, 0.8), music: num(saved.music, 0.5),
  quality: ['auto', 'high', 'medium', 'low'].includes(saved.quality) ? saved.quality : 'auto',
  stats: saved.stats !== false,
  shake: saved.shake !== false, reduced: saved.reduced === true, muted: saved.muted === true, rumble: saved.rumble !== false,
  crowd: num(saved.crowd, 0.7),
};
const minimapOn = () => { try { const v = localStorage.getItem('ll_minimap'); return v === null || (v !== '0' && v !== 'false'); } catch { return true; } };
const persist = () => { try { localStorage.setItem('ll-settings', JSON.stringify(S)); } catch { /* storage unavailable */ } };
const haptics = new Haptics(); haptics.enabled = S.rumble; haptics.scale = S.reduced ? 0.6 : 1;
const fixMap = (cfg) => { const list = mapsFor(cfg.mode); if (!list.some((m) => m.id === cfg.mapId)) cfg.mapId = list[0].id; };
fixMap(S.cfg); if (!isDisc(S.cfg.mode)) lastLaser = S.cfg.mode;
const applyTheme = () => { document.body.classList.remove('dark', 'light'); document.body.classList.add(S.theme); };
applyTheme();

const myName = () => (S.name || '').trim() || 'Player';
const TEAM = ['Cyan', 'Magenta'];
const TIER_BLURB = [
  'Slow to react. A gentle way to learn the arenas.',
  'Dodges well and grabs the odd node or power-up.',
  'Fast reflexes. Dashes, captures nodes, hunts power-ups.',
  'Near-perfect play. Bring your best.',
];
const QUALITY = { high: 2, medium: 1, low: 0 };
const QUALITY_NOTE = {
  auto: 'Lowers detail on its own if the game starts to stutter.',
  high: 'Best visuals. Needs a capable graphics card.',
  medium: 'Balanced look and smoothness.',
  low: 'Fastest. Simplified lighting and effects.',
};

// ---------- icons ----------
const svg = (body, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const ICON = {
  play: svg('<path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/>'),
  online: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.2 3.2 3.2 14.8 0 18M12 3c-3.2 3.2-3.2 14.8 0 18"/>'),
  sliders: svg('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.4"/><circle cx="8" cy="17" r="2.4"/>'),
  help: svg('<circle cx="12" cy="12" r="9"/><path d="M9.4 9.4a2.7 2.7 0 1 1 3.8 2.5c-.8.4-1.2.9-1.2 1.8M12 17h.01"/>'),
  left: svg('<path d="M15 5l-7 7 7 7"/>'),
  right: svg('<path d="M9 5l7 7-7 7"/>'),
  copy: svg('<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H16"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>'),
  moon: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'),
  crown: svg('<path d="M4.5 18.5h15M5.5 18.5L4 8l5 4 3-6 3 6 5-4-1.5 10.5z"/>'),
  bot: svg('<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9.2 13.2h.01M14.8 13.2h.01"/>'),
  shield: svg('<path d="M12 3l8 3v6c0 5-3.4 8-8 9-4.6-1-8-4-8-9V6z"/>'),
  haste: svg('<path d="M5 6l6 6-6 6M12 6l6 6-6 6"/>'),
  prism: svg('<path d="M12 3.5l9 15.5H3z"/><path d="M12 3.5V19M7.5 11.2L16.5 14"/>'),
  dash: svg('<path d="M3 8h7M2 12h9M3 16h7"/><path d="M13.5 6l7 6-7 6z"/>'),
};

// Icon grid: 24x24, 2px round stroke. `a2` paths are the secondary tone (accent color at lower weight).
const a2 = (d) => `<path class="a2" d="${d}"/>`;
const GLYPH = {
  runner: '<path d="M5 6l6 6-6 6"/>' + a2('M12 6l6 6-6 6'),
  smash: '<path d="M3 12h10M9 7l5 5-5 5"/>' + a2('M19 5v14'),
  ghost: '<path d="M6 20V11a6 6 0 0 1 12 0v9l-3-2-3 2-3-2z"/>' + a2('M10 11h.01M14 11h.01'),
  shock: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>' + a2('M3.5 9a9 9 0 0 1 3-4M20.5 15a9 9 0 0 1-3 4'),
  snipe: '<circle cx="12" cy="12" r="6"/>' + a2('M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5'),
  thief: '<rect x="5" y="11" width="14" height="9" rx="2.5"/>' + a2('M8 11V8a4 4 0 0 1 7.6-1.7'),
  blade: '<path d="M20 4L9.5 14.5"/>' + a2('M6.5 11.5l6 6M9.5 14.5L5 19'),
};
const ACT = {
  stun: GLYPH.shock,
  jet: '<path d="M12 3c3.4 3.2 4 6.6 0 12-4-5.4-3.4-8.8 0-12z"/>' + a2('M9.5 18l-1 3M14.5 18l1 3M12 17v4'),
  dash: '<path d="M13.5 6l7 6-7 6z"/>' + a2('M3 8h7M2 12h9M3 16h7'),
  throw: '<circle cx="17" cy="7" r="3.5"/>' + a2('M3 19l8-8M7 11.5l4-.5-.5 4'),
  steal: '<path d="M8 12a4 4 0 1 1 4 4"/>' + a2('M4 12h4M12 16v4'),
};
const POWER_ICON = {
  0: '<path d="M12 3l8 3v6c0 5-3.4 8-8 9-4.6-1-8-4-8-9V6z"/>',
  1: '<path d="M5 6l6 6-6 6"/>' + a2('M12 6l6 6-6 6'),
  2: '<path d="M4 8h13M13 4l4 4-4 4"/>' + a2('M20 16H7M11 12l-4 4 4 4'),
  8: '<path d="M7 4h10M7 20h10M8 4c0 5 8 5 8 10M16 20c0-5-8-5-8-10"/>',
  9: '<circle cx="12" cy="12" r="9"/>' + a2('M10 9v6M14 9v6'),
  10: '<path d="M4 12h16"/>' + a2('M8 5l4 7M16 19l-4-7M16 5l-4 7M8 19l4-7'),
  11: GLYPH.shock,
  12: '<rect x="5" y="11" width="14" height="9" rx="2.5"/>' + a2('M8 11V8a4 4 0 0 1 8 0v3'),
  13: '<path d="M4 12a8 8 0 1 0 3-6.2"/>' + a2('M4 4v5h5'),
  14: '<path d="M12 3l8 3v6c0 5-3.4 8-8 9-4.6-1-8-4-8-9V6z"/>' + a2('M12 9v6M9 12h6'),
};
const MUT_ICON = {
  1: GLYPH.shock,
  2: '<path d="M7 7h8a4 4 0 0 1 0 8H8"/>' + a2('M10 4L7 7l3 3M11 12l-3 3 3 3'),
  3: GLYPH.runner,
  4: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  5: '<circle cx="9" cy="12" r="5.5"/>' + a2('M15 6.6a5.5 5.5 0 1 1 0 10.8'),
  6: POWER_ICON[0],
  7: '<circle cx="15" cy="9" r="4"/>' + a2('M12 12L4 20M9 8L3 14M16 15l-6 6'),
  8: POWER_ICON[2],
  9: '<path d="M12 3c4 4 5 8 0 15-5-7-4-11 0-15z"/>' + a2('M9 21h6'),
};
const CLASS_STATS = { 0: [2, 2, 5], 1: [5, 3, 2], 2: [1, 3, 5], 3: [3, 5, 2], 4: [2, 3, 4], 5: [3, 4, 3], 6: [5, 3, 3] };
const glyph = (clsId, c = 'ico') => svg(GLYPH[classById(clsId).key] || GLYPH.runner, c);
const picon = (k, c = 'ico') => svg(POWER_ICON[k] || POWER_ICON[0], c);
const micon = (id, c = 'ico') => svg(MUT_ICON[id] || MUT_ICON[1], c);
const aicon = (k, c = 'ico') => svg(ACT[k], c);
const MODE_ICON = {
  classic: svg('<path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z"/><circle cx="12" cy="12" r="2.6"/>'),
  chaos: svg('<path d="M3 7h4c4 0 6 10 10 10h4M3 17h4c1.5 0 2.7-1 3.7-2.4M13.3 9.4C14.3 8 15.5 7 17 7h4M18 4l3 3-3 3M18 14l3 3-3 3"/>'),
  disc: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/><path d="M12 3.5v3M12 17.5v3"/>'),
  elim: svg('<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>'),
  sudden: svg('<path d="M4 4l5 5M9 5v4H5M20 4l-5 5M15 5v4h4M4 20l5-5M9 19v-4H5M20 20l-5-5M15 19v-4h4"/>'),
};
const FACT_ICON = {
  laser: svg('<path d="M4 20L20 4M4 12l8-8M12 20l8-8"/>'),
  yellow: svg('<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>'),
  node: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.2"/>'),
  block: svg('<rect x="4.5" y="4.5" width="15" height="15" rx="2.5"/><path d="M4.5 12h15M12 4.5v15"/>'),
  power: svg('<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>'),
  late: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>'),
  wrap: svg('<path d="M3 8h13M13 4l4 4-4 4M21 16H8M11 12l-4 4 4 4"/>'),
  ice: svg('<path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9M9 4l3 2 3-2M9 20l3-2 3 2"/>'),
  field: svg('<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M12 6v12"/><circle cx="12" cy="12" r="2.4"/>'),
  goal: svg('<path d="M4 7h4v10H4M20 7h-4v10h4"/><circle cx="12" cy="12" r="2"/>'),
  bump: svg('<circle cx="8" cy="9" r="3.5"/><circle cx="16.5" cy="15" r="3.5"/><path d="M11 12h2"/>'),
  nolaser: svg('<path d="M4 20L20 4M6 6l12 12" opacity=".0"/><path d="M5 19L19 5"/><circle cx="12" cy="12" r="9"/>'),
  bubble: svg('<path d="M4 20a8 8 0 0 1 16 0"/><circle cx="12" cy="9" r="2.4"/><path d="M12 11.4V20"/>'),
};

// ---------- robot art (skin swatches and the live loadout preview) ----------
const TEAM_COL = ['#39e6ff', '#ff3df0'];
// Lighten ('w') or darken ('k') a hex colour by amount 0..1.
function shade(hex, a, to) {
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255], tgt = to === 'w' ? 255 : 0;
  return 'rgb(' + c.map((v) => Math.round(v + (tgt - v) * a)).join(',') + ')';
}
function paintBot(cv, skinId, { team = 0, clsId = 0, t = 0 } = {}) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, k = Math.min(W / 100, H / 120);
  const sk = skinById(skinId), cl = classById(clsId), tc = TEAM_COL[team] || TEAM_COL[0];
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
  g.setTransform(k, 0, 0, k, (W - 100 * k) / 2, (H - 120 * k) / 2);
  const bob = Math.sin(t * 2.2) * 1.6;
  const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  const glow = (c, b) => { g.shadowColor = c; g.shadowBlur = b; };
  const noGlow = () => { g.shadowBlur = 0; g.shadowColor = 'transparent'; };
  const lin = (x0, y0, x1, y1, stops) => { const gr = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, c]) => gr.addColorStop(o, c)); return gr; };
  const hue = (o) => shade(tc, 0.1 + 0.3 * (0.5 + 0.5 * Math.sin(t * 1.6 + o / 60)), 'w');
  // Every finish is a lighting of the TEAM colour: lighten/darken it, never swap to another hue.
  const fills = {
    matte: (y0, y1) => lin(0, y0, 0, y1, [[0, shade(tc, 0.18, 'w')], [0.5, tc], [1, shade(tc, 0.35, 'k')]]),
    chrome: (y0, y1) => lin(20, y0, 80, y1, [[0, shade(tc, 0.8, 'w')], [0.22, shade(tc, 0.35, 'k')], [0.48, shade(tc, 0.55, 'w')], [0.74, shade(tc, 0.5, 'k')], [1, shade(tc, 0.35, 'w')]]),
    carbon: (y0, y1) => lin(0, y0, 0, y1, [[0, shade(tc, 0.62, 'k')], [1, shade(tc, 0.84, 'k')]]),
    frost: (y0, y1) => lin(0, y0, 0, y1, [[0, shade(tc, 0.82, 'w')], [0.55, shade(tc, 0.62, 'w')], [1, shade(tc, 0.35, 'w')]]),
    neon: (y0, y1) => lin(0, y0, 0, y1, [[0, shade(tc, 0.78, 'k')], [1, shade(tc, 0.9, 'k')]]),
    ember: (y0, y1) => lin(0, y0, 0, y1, [[0, shade(tc, 0.72, 'k')], [1, shade(tc, 0.88, 'k')]]),
    holo: (y0, y1) => lin(10, y0, 90, y1, [[0, hue(0)], [0.35, shade(tc, 0.3, 'k')], [0.7, hue(200)], [1, shade(tc, 0.15, 'k')]]),
  };
  const fill = fills[sk.finish] || fills.matte;
  const trim = sk.finish === 'neon' || sk.finish === 'carbon' ? tc : sk.finish === 'ember' ? shade(tc, 0.4, 'w') : null;
  const finish = (x, y, w, h, r) => {
    rr(x, y, w, h, r); g.fillStyle = fill(y, y + h); g.fill();
    g.save(); rr(x, y, w, h, r); g.clip();
    if (sk.pattern === 'weave') {
      g.strokeStyle = shade(tc, 0.3, 'w'); g.globalAlpha = 0.22; g.lineWidth = 1.2;
      for (let i = -60; i < 120; i += 5) { g.beginPath(); g.moveTo(x + i, y); g.lineTo(x + i + h, y + h); g.stroke(); g.beginPath(); g.moveTo(x + i + h, y); g.lineTo(x + i, y + h); g.stroke(); }
      g.globalAlpha = 1;
    }
    if (sk.pattern === 'chevrons') {
      g.strokeStyle = shade(tc, 0.45, 'k'); g.globalAlpha = 0.6; g.lineWidth = 2;
      for (let yy = y + 4; yy < y + h + 8; yy += 8) { g.beginPath(); g.moveTo(x, yy + 5); g.lineTo(x + w / 2, yy - 2); g.lineTo(x + w, yy + 5); g.stroke(); }
      g.globalAlpha = 1;
    }
    if (sk.pattern === 'cracks') {
      g.strokeStyle = shade(tc, 0.35, 'w'); g.lineWidth = 1.3; glow(tc, 6);
      g.beginPath(); g.moveTo(x + w * 0.2, y + h); g.lineTo(x + w * 0.4, y + h * 0.55); g.lineTo(x + w * 0.3, y + h * 0.3); g.moveTo(x + w * 0.7, y + h); g.lineTo(x + w * 0.62, y + h * 0.6); g.lineTo(x + w * 0.8, y + h * 0.35); g.stroke(); noGlow();
    }
    if (sk.finish === 'chrome') { g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(x + w * 0.14, y, 3, h); }
    if (sk.finish === 'matte' || sk.finish === 'frost') { g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x, y, w, h * 0.3); }
    if (sk.finish === 'holo') { const sx = x + ((t * 30) % (w + 40)) - 20; g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(sx, y, 7, h); }
    g.restore();
    if (trim) { glow(trim, 8); rr(x, y, w, h, r); g.strokeStyle = trim; g.lineWidth = 1.4; g.stroke(); noGlow(); }
    else { rr(x, y, w, h, r); g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 1; g.stroke(); }
    if (sk.trim) { g.strokeStyle = sk.trim; g.lineWidth = 2; g.beginPath(); g.moveTo(x + r, y + h - 0.5); g.lineTo(x + w - r, y + h - 0.5); g.stroke(); }
  };
  // ground shadow
  g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(50, 112, 28, 4.5, 0, 0, 7); g.fill();
  g.translate(0, bob);
  // arms and shoulder rings in the class color
  for (const sx of [21, 79]) {
    finish(sx - 7, 66, 14, 30, 7);
    g.beginPath(); g.arc(sx, 70, 8.5, 0, 7); g.fillStyle = fill(62, 80); g.fill();
    glow(cl.color, 6); g.strokeStyle = cl.color; g.lineWidth = 2; g.stroke(); noGlow();
  }
  finish(28, 62, 44, 44, 12);
  glow(tc, 10); g.fillStyle = tc; g.beginPath(); g.arc(50, 84, 4.4, 0, 7); g.fill(); noGlow();
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(44, 55, 12, 9);
  // hats that sit behind the head
  if (sk.hat === 'horns') {
    glow(tc, 10); g.fillStyle = shade(tc, 0.3, 'w');
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(50 + s * 15, 28); g.quadraticCurveTo(50 + s * 30, 24, 50 + s * 27, 4); g.quadraticCurveTo(50 + s * 22, 18, 50 + s * 9, 22); g.fill(); }
    noGlow();
  }
  finish(30, 20, 40, 38, 14);
  rr(35, 31, 30, 17, 7); g.fillStyle = '#080c1a'; g.fill();
  const blink = Math.sin(t * 1.3) > 0.96 ? 0.2 : 1;
  glow(tc, 9); g.fillStyle = tc;
  for (const ex of [42.5, 57.5]) { rr(ex - 4, 36.5 - (blink < 1 ? -3 : 0), 8, 6 * blink + 1, 3); g.fill(); }
  noGlow();
  // hats that sit on top
  if (sk.hat === 'visor') {
    glow(tc, 10); g.fillStyle = tc; rr(32, 33, 36, 3.2, 1.6); g.fill(); noGlow();
    g.fillStyle = 'rgba(8,12,26,.85)'; rr(32, 36, 36, 9, 2); g.fill();
    glow(tc, 8); g.fillStyle = tc; rr(36, 39, 28, 3, 1.5); g.fill(); noGlow();
  } else if (sk.hat === 'crown') {
    g.fillStyle = sk.trim || '#ffcf4a'; glow(sk.trim || '#ffcf4a', 8);
    g.beginPath(); g.moveTo(34, 21); g.lineTo(32, 6); g.lineTo(42, 13); g.lineTo(50, 3); g.lineTo(58, 13); g.lineTo(68, 6); g.lineTo(66, 21); g.closePath(); g.fill(); noGlow();
    g.fillStyle = tc; for (const x of [32, 50, 68]) { g.beginPath(); g.arc(x, x === 50 ? 5 : 8, 1.8, 0, 7); g.fill(); }
  } else if (sk.hat === 'antenna') {
    g.strokeStyle = sk.trim || shade(tc, 0.7, 'w'); g.lineWidth = 2; g.beginPath(); g.moveTo(50, 21); g.lineTo(50, 6); g.stroke();
    const on = Math.sin(t * 5) > 0; glow(tc, on ? 14 : 3); g.fillStyle = on ? tc : shade(tc, 0.5, 'k'); g.beginPath(); g.arc(50, 5, 3.6, 0, 7); g.fill(); noGlow();
  } else if (sk.hat === 'halo') {
    glow(tc, 14); g.strokeStyle = shade(tc, 0.5, 'w'); g.lineWidth = 2.6; g.beginPath(); g.ellipse(50, 10 + Math.sin(t * 2) * 1.2, 20, 5.2, 0, 0, 7); g.stroke(); noGlow();
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
}

function botCanvas(w, h, skinId, opts) {
  const cv = el('canvas', 'botcv'); cv.width = w; cv.height = h; cv.setAttribute('aria-hidden', 'true');
  paintBot(cv, skinId, opts);
  return cv;
}

// ---------- real 3D robot thumbnails (client/preview3d.js) ----------
const lookOf = (s) => (s && typeof s === 'object' ? { skin: s.skin ?? 0, face: s.fid, fc: s.fc ?? -1, fs: s.fs ?? 0 } : { skin: s ?? 0 });
const thumbOf = (o) => {
  try {
    if (o.kind === 'face') return P3.renderFaceThumb({ face: o.face, team: o.team, skin: 0, fc: -1, fs: 0, size: 112 });
    return o.kind === 'class' ? P3.renderClassThumb({ cls: o.cls, team: o.team, skin: o.skin || 0 }) : P3.renderSkinThumb({ skin: o.skin, team: o.team, cls: o.cls ?? -1, face: o.face, fc: o.fc ?? -1, fs: o.fs || 0 });
  } catch { return ''; }
};

// A tile that shows `placeholder` until the real render is available, then fades the picture in. Never blocks.
function rthumb(placeholder) {
  const box = el('span', 'rthumb'), img = el('img'); img.alt = ''; img.draggable = false;
  if (placeholder) box.appendChild(placeholder);
  box.appendChild(img);
  img.onload = () => box.classList.add('ready');
  box.set = (o) => { const u = thumbOf(o); if (u && img.dataset.u !== u) { img.dataset.u = u; img.src = u; } return !!u; };
  return box;
}

// Progressive preload per team. loadedN[team] = how many of the THUMB_N renders (all skins, then all classes) are cached.
const THUMB_N = SKINS.length + CLASSES.length;
const loadedN = [0, 0], loadWait = [null, null];
function loadThumbs(team, cb) {
  if (loadedN[team] >= THUMB_N) { cb(); return; }
  if (!loadWait[team]) {
    loadWait[team] = (async () => {
      try { await P3.preloadRobotThumbs(team, { onProgress: (f) => { loadedN[team] = Math.round(f * THUMB_N); loadCbs.forEach((fn) => fn()); } }); loadedN[team] = THUMB_N; } catch { loadedN[team] = 0; loadWait[team] = null; }
      loadCbs.forEach((fn) => fn());
    })();
  }
  loadCbs.add(cb); loadWait[team]?.then(() => loadCbs.delete(cb));
}
const loadCbs = new Set();

// Small class+skin picture for chips and rosters, rendered one at a time so menus never hitch.
const miniQ = []; let miniBusy = false;
function avatarThumb(clsId, skinId, team, size = 96, glyphHtml = '') {
  const lk = lookOf(skinId);
  const box = rthumb(glyphHtml ? el('span', 'mph', glyphHtml) : null); box.classList.add('mini');
  miniQ.push(() => { try { const u = P3.renderRobotThumb({ cls: clsId, ...lk, team, frame: 'bust', size }); if (u) { box.querySelector('img').src = u; } } catch { /* keep the placeholder */ } });
  if (!miniBusy) { miniBusy = true; P3.thumbsReady().catch(() => {}).then(function pump() { const f = miniQ.shift(); if (!f) { miniBusy = false; return; } f(); setTimeout(pump, 40); }); }
  return box;
}
const miniThumb = (clsId, skinId, team, glyphHtml) => avatarThumb(clsId, skinId, team, 96, glyphHtml);

// ---------- arena thumbnails ----------
const thumbUrl = new Map(), thumbPending = new Map();
let thumbQ = Promise.resolve();

// Flat schematic used only when the 3D thumbnail is unavailable.
function schematic(map, w, h) {
  const cv = el('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'), tc = map.theme;
  if (map.kind === 'disc') {
    const k = Math.min(w / map.w, h / map.h), ox = (w - map.w * k) / 2, oy = (h - map.h * k) / 2;
    g.fillStyle = '#05070f'; g.fillRect(0, 0, w, h);
    g.fillStyle = tc.floor; g.fillRect(ox, oy, map.w * k, map.h * k);
    g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = 2; g.strokeRect(ox, oy, map.w * k, map.h * k);
    g.beginPath(); g.moveTo(ox, h / 2); g.lineTo(ox + map.w * k, h / 2); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.35)';
    for (const s of map.solids || []) if (s.kind === 'bumper') { g.beginPath(); g.arc(ox + s.x1 * k, oy + s.y1 * k, Math.max(3, s.r * k), 0, 7); g.fill(); }
    g.fillStyle = tc.accent2; g.fillRect(ox + (map.w / 2 - (map.goalW || 320) / 2) * k, oy, (map.goalW || 320) * k, 5);
    g.fillStyle = tc.accent; g.fillRect(ox + (map.w / 2 - (map.goalW || 320) / 2) * k, oy + map.h * k - 5, (map.goalW || 320) * k, 5);
    return cv.toDataURL('image/png');
  }
  const k = w / 1600;
  g.fillStyle = tc.floor; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 1;
  for (let x = 0; x <= 1600; x += 100) { g.beginPath(); g.moveTo(x * k, 0); g.lineTo(x * k, h); g.stroke(); }
  for (let y = 0; y <= 900; y += 100) { g.beginPath(); g.moveTo(0, y * k); g.lineTo(w, y * k); g.stroke(); }
  g.fillStyle = 'rgba(255,255,255,.18)';
  for (const p of map.pads) { g.beginPath(); g.arc(p.x * k, p.y * k, 18 * k, 0, 7); g.fill(); }
  g.fillStyle = '#39465f';
  for (const wl of map.walls) { if (wl.t === 'c') { g.beginPath(); g.arc(wl.x * k, wl.y * k, wl.r * k, 0, 7); g.fill(); } else g.fillRect((wl.x - wl.w / 2) * k, (wl.y - wl.h / 2) * k, wl.w * k, wl.h * k); }
  g.lineCap = 'round'; g.lineWidth = Math.max(2, 7 * k);
  for (const e of map.emitters) {
    g.strokeStyle = [CSS.a, CSS.b, CSS.n][e.color] || CSS.n; g.shadowColor = g.strokeStyle; g.shadowBlur = 8;
    if (e.kind === 'spin') for (let i = 0; i < e.arms; i++) { const a = e.phase + (i * Math.PI * 2) / e.arms; g.beginPath(); g.moveTo(e.x * k, e.y * k); g.lineTo((e.x + Math.cos(a) * e.len) * k, (e.y + Math.sin(a) * e.len) * k); g.stroke(); }
    else if (e.kind === 'orbit') { g.beginPath(); g.arc(e.x * k, e.y * k, e.R * k, 0, 7); g.globalAlpha = 0.5; g.stroke(); g.globalAlpha = 1; }
    else if (e.kind === 'ring') { g.beginPath(); g.arc(e.x * k, e.y * k, ((e.r0 + e.r1) / 2) * k, 0, 7); g.stroke(); }
    else if (e.kind === 'sweep') { const dx = Math.cos(e.ang) * e.len, dy = Math.sin(e.ang) * e.len; g.beginPath(); g.moveTo((e.x - dx) * k, (e.y - dy) * k); g.lineTo((e.x + dx) * k, (e.y + dy) * k); g.stroke(); }
    else if (e.kind === 'lissa') { g.beginPath(); g.ellipse(e.x * k, e.y * k, e.ax * k, e.ay * k, 0, 0, 7); g.globalAlpha = 0.5; g.stroke(); g.globalAlpha = 1; }
    else if (e.kind === 'burst') { g.beginPath(); g.arc(e.x * k, e.y * k, 8 * k, 0, 7); g.stroke(); }
    g.shadowBlur = 0;
  }
  return cv.toDataURL('image/png');
}

function getThumb(id) {
  if (thumbUrl.has(id)) return Promise.resolve(thumbUrl.get(id));
  if (!thumbPending.has(id)) {
    const job = thumbQ.then(async () => {
      let url = null;
      if (renderer && typeof renderer.thumbnail === 'function' && !inMatch) {
        try { url = await Promise.race([renderer.thumbnail(id, 640, 360), new Promise((r) => setTimeout(r, 4000))]); } catch { url = null; }
      }
      const real = !!url;
      if (!url) url = schematic(mapById(id), 640, 360);
      if (real) thumbUrl.set(id, url);
      thumbPending.delete(id);
      return url;
    });
    thumbQ = job.catch(() => {});
    thumbPending.set(id, job);
  }
  return thumbPending.get(id);
}

function thumbBox(cls = '') {
  const box = el('div', 'timg loading ' + cls), img = el('img'); img.alt = ''; img.draggable = false; box.appendChild(img);
  box.set = (id) => {
    box.dataset.m = id; box.classList.toggle('tall', mapById(id).kind === 'disc');
    if (thumbUrl.has(id)) { img.src = thumbUrl.get(id); box.classList.remove('loading'); return; }
    box.classList.add('loading');
    getThumb(id).then((u) => { if (box.dataset.m === id) { img.src = u; box.classList.remove('loading'); } });
  };
  return box;
}

// ---------- state ----------
let renderer, client, transport, lobby = null;
let screen = 'title', setupMode = 'quick', settingsFrom = 'title', setupStep = 1, loadoutFrom = 'title', loadoutTab = 'class', previewTeam = 0, setupBack = () => {};
let inMatch = false, paused = false, connecting = false, pendingQuick = false, lastWinner = -1;
let matchMode = 'classic', dashMax = 0, warpUntil = 0, mutTimer = 0, lastMut = -1, matchEndAt = 0, lastRound = '', hintTimer = 0;
let timers = [], rosterEls = [], rosterState = [], previewTimer = 0, toastTimer = 0;
let lastFrame = performance.now(), lastStatus = 0;

const isOffline = () => transport instanceof LocalTransport;

// ---------- sound status ----------
let gestured = false, sndDismissed = false, sndCheck = 0, lastUnlock = 0;
const speaker = (on) => svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/>' + (on ? '<path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>' : '<path d="M16 9.5l5 5M21 9.5l-5 5"/>'));

function applyVolumes() {
  try { audio.setVolumes(S.muted ? 0 : S.sfx, S.muted ? 0 : S.music, S.muted ? 0 : S.crowd); } catch { /* audio not started yet */ }
}

function soundInfo() {
  if (S.muted) return { k: 'muted', text: 'Sound muted', ok: false };
  const st = audio.status ? audio.status() : null;
  if (!st) return gestured ? { k: 'on', text: 'Sound on', ok: true } : { k: 'wait', text: 'Click anywhere to enable sound', ok: false };
  if (st.state === 'error') return { k: 'error', text: 'No audio output detected', ok: false };
  if (st.state === 'none') return { k: 'wait', text: 'Click anywhere to enable sound', ok: false };
  if (st.state === 'running') {
    if (st.clock === false) return { k: 'paused', text: 'Sound paused: click to resume', ok: false };
    if (st.volumeMuted) return { k: 'low', text: 'Volume is off', ok: false };
    return { k: 'on', text: 'Sound on', ok: true };
  }
  return { k: 'paused', text: 'Sound paused: click to resume', ok: false };
}

function paintSound() {
  const i = soundInfo();
  document.querySelectorAll('.sndchip').forEach((b) => {
    b.dataset.state = i.k;
    const label = i.k === 'muted' ? 'Sound muted. Click to unmute' : i.ok ? 'Sound on. Click to test' : i.text;
    if (b.dataset.painted !== i.k) { b.innerHTML = speaker(i.ok) + `<span>${i.text}</span>`; b.dataset.painted = i.k; }
    b.title = label; b.setAttribute('aria-label', label);
  });
}

function soundChip() {
  const b = el('button', 'sndchip'); b.type = 'button'; b.dataset.k = 'sound';
  b.onclick = soundClick; paintSound(); setTimeout(paintSound, 0);
  return b;
}

// Turning sound ON always revives the audio context first; turning it OFF only mutes.
function reviveAudio() {
  audio.init(); audio.enable?.(); audio.unlock?.();
}

function soundClick() {
  gestured = true; reviveAudio();
  if (S.muted) setMuted(false); else applyVolumes();
  (audio.test || audio.click).call(audio);
  paintSound(); scheduleSoundCheck();
  if (document.activeElement && document.activeElement.id === 'sndchip') document.activeElement.blur();
}

function setMuted(v) {
  if (!v) { reviveAudio(); }
  S.muted = v; persist(); applyVolumes(); paintSound(); scheduleSoundCheck();
}

function scheduleSoundCheck() { clearTimeout(sndCheck); sndCheck = setTimeout(checkSound, 700); }
function checkSound() {
  paintSound();
  const st = audio.status ? audio.status() : null;
  const bad = !!st && st.state !== 'running' && st.state !== 'none' && st.state !== 'error';
  const box = $('sndtoast');
  if (bad && gestured && !sndDismissed && !S.muted) box.classList.add('show');
  else { box.classList.remove('show'); if (!bad) sndDismissed = false; }
}

function unlockAudio() {
  const st = audio.status ? audio.status() : null;
  if (gestured && st && st.state === 'running') return;
  const n = performance.now();
  if (gestured && n - lastUnlock < 300) return;
  lastUnlock = n; gestured = true;
  reviveAudio(); applyVolumes(); scheduleSoundCheck();
}
addEventListener('pointerdown', unlockAudio, true);
addEventListener('keydown', unlockAudio, true);
const refocus = () => { if (document.hidden || !gestured) return; audio.enable?.(); applyVolumes(); scheduleSoundCheck(); };
document.addEventListener('visibilitychange', refocus);
addEventListener('focus', refocus);
audio.onStatus = () => checkSound();
audio.watchStatus?.();
setInterval(paintSound, 1500);
$('sndchip').onclick = soundClick;
$('sndtoast').querySelector('.go').onclick = () => { soundClick(); $('sndtoast').classList.remove('show'); };
$('sndtoast').querySelector('.x').onclick = () => { sndDismissed = true; $('sndtoast').classList.remove('show'); };

function toast(m) {
  const t = $('toast'); t.textContent = m; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

function banner(text, color = '#fff', long = false, sub = '') {
  const b = $('banner'); b.textContent = text; b.style.setProperty('--c', color);
  if (sub) b.appendChild(tx('small', '', sub));
  b.className = ''; void b.offsetWidth; b.className = 'show' + (long ? ' long' : '');
}

// ---------- renderer helpers ----------
function applyGraphics(explicitAuto = false) {
  if (!renderer) return;
  if (S.quality === 'auto') {
    renderer.pinned = false;
    if (explicitAuto && renderer.quality < 2) { renderer.quality = 2; renderer.slow = 0; renderer.applyQuality?.(); }
    return;
  }
  renderer.quality = QUALITY[S.quality]; renderer.pinned = true; renderer.applyQuality?.();
}

function idleArena(mapId) {
  if (!renderer || inMatch) return;
  renderer.setMap(mapById(mapId), [], -1);
  renderer.resetCrowdMood?.();
}

// Show the chosen arena behind the menus (debounced so flicking through the carousel stays smooth).
function previewMap(mapId) {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => {
    if (!renderer || inMatch) return;
    if (renderer.map && renderer.map.id === mapId && !(renderer.meta && renderer.meta.length)) return;
    idleArena(mapId);
  }, 160);
}

// ---------- menu plumbing ----------
function setMenu(node, key = '', kind = 'panel') {
  const m = $('menu');
  const focusK = document.activeElement && m.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  const same = !!node && m.dataset.screen === key;
  m.innerHTML = '';
  m.classList.toggle('hidden', !node);
  m.dataset.screen = node ? key : '';
  m.dataset.kind = kind;
  if (!node) { killResults(); if (inMatch && screen === 'playing') setMusic(discNow() ? 'disc' : 'laser'); return; }
  node.classList.add('screen');
  if (key !== 'results') killResults();
  setMusic(inMatch && screen !== 'results' ? (discNow() ? 'disc' : 'laser') : 'menu');
  if (!same) node.classList.add('enter');
  m.appendChild(node);
  let f = focusK && same ? m.querySelector(`[data-k="${focusK}"]`) : null;
  if (!f && !(same && focusK)) f = node.querySelector('[data-autofocus]');
  if (f) f.focus({ preventScroll: true });
}

function panelHead(title, sub, onBack, backLabel = 'Back') {
  const h = el('header', 'phead');
  if (onBack) { const b = el('button', 'back', ICON.left + `<span>${backLabel}</span>`); b.type = 'button'; b.dataset.k = 'back'; b.onclick = onBack; h.appendChild(b); }
  const t = el('div', 'ptitle'); t.append(tx('h1', '', title)); if (sub) t.append(tx('p', 'psub', sub));
  h.appendChild(t);
  return h;
}

function button(label, cls, onClick, k) {
  const b = el('button', 'btn ' + (cls || ''), label); b.type = 'button';
  if (k) b.dataset.k = k;
  if (onClick) b.onclick = onClick;
  return b;
}

function seg(opts, value, onPick, k, cls = '') {
  const g = el('div', 'seg ' + cls); g.setAttribute('role', 'radiogroup');
  const btns = opts.map(([v, label, sub]) => {
    const b = el('button', 'opt', `<span class="ol">${label}</span>` + (sub ? `<span class="os">${sub}</span>` : ''));
    b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.k = `${k}-${v}`;
    return b;
  });
  const paint = (val) => btns.forEach((b, i) => {
    const on = String(opts[i][0]) === String(val);
    b.classList.toggle('sel', on); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1;
  });
  btns.forEach((b, i) => { b.onclick = () => { paint(opts[i][0]); onPick(opts[i][0]); }; });
  g.append(...btns); paint(value);
  return g;
}

function toggle(label, value, onChange, k) {
  const row = el('div', 'switchrow');
  const b = el('button', 'switch'); b.type = 'button'; b.setAttribute('role', 'switch'); b.setAttribute('aria-label', label); b.dataset.k = k;
  b.innerHTML = '<i></i>';
  const paint = (v) => b.setAttribute('aria-checked', String(v));
  paint(value);
  b.onclick = () => { value = !value; paint(value); onChange(value); };
  row.append(tx('span', '', label), b);
  return row;
}

function slider(label, value, onInput, onCommit, k) {
  const f = el('div', 'slider');
  const head = el('div', 'shead'); const out = tx('output', '', Math.round(value * 100) + '%');
  head.append(tx('label', '', label), out);
  const r = el('input'); r.type = 'range'; r.min = 0; r.max = 100; r.step = 1; r.value = Math.round(value * 100); r.dataset.k = k;
  r.setAttribute('aria-label', label);
  const paint = () => { r.style.setProperty('--p', r.value + '%'); out.textContent = r.value + '%'; };
  r.oninput = () => { paint(); onInput(+r.value / 100); };
  r.onchange = () => onCommit?.();
  paint();
  f.append(head, r);
  return f;
}

function field(label, node, note) {
  const f = el('div', 'field');
  f.append(tx('div', 'flabel', label), node);
  if (note) f.append(note);
  return f;
}

function nameField(k = 'name') {
  const w = el('label', 'namefield');
  w.append(tx('span', 'flabel', 'Your name'));
  const i = el('input'); i.type = 'text'; i.value = S.name; i.maxLength = 14; i.placeholder = 'Player'; i.dataset.k = k;
  i.autocomplete = 'off'; i.spellcheck = false;
  i.oninput = () => { S.name = i.value; persist(); };
  i.onblur = () => { if (!i.value.trim()) { i.value = ''; } };
  i._onEnter = () => i.blur();
  w.append(i);
  return w;
}

function arenaFacts(m) {
  if (m.kind === 'disc') {
    const meters = (v) => Math.round(v / 20);
    const bumpers = (m.solids || []).filter((s) => s.kind === 'bumper').length;
    const pl = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`;
    const rows = [
      ['field', `${meters(m.w)} m x ${meters(m.h)} m`, 'A long field. No lasers'],
      ['goal', `Goals ${meters(m.goalW || m.goalH || 320)} m wide`, 'Recessed, with barriers that stop the disc'],
      ['bump', bumpers ? pl(bumpers, 'obstacle') : 'No obstacles', m.id === 'disc1' ? 'Centre corridor + side tunnels' : 'The disc ricochets off them'],
      ['bubble', `3-point bubble ${meters(m.bubble || 900)} m`, 'Shoot from outside it for 3 points'],
    ];
    return rows;
  }
  const n = (k) => m.emitters.filter((e) => e.kind === k).length;
  const yel = m.emitters.filter((e) => e.color === 2).length;
  const late = m.emitters.filter((e) => e.appear > 0).length;
  const pl = (c, w, p = w + 's') => `${c} ${c === 1 ? w : p}`;
  const known = { spin: ['spinner'], sweep: ['sweeper'], orbit: ['orbiter'], ring: ['pulse ring'], lissa: ['figure-eight'], burst: ['turret'] };
  const kinds = Object.entries(known).filter(([k]) => n(k)).map(([k, [w]]) => pl(n(k), w)).join(', ');
  const rows = [['laser', pl(m.emitters.length, 'laser'), kinds]];
  if (yel) rows.push(['yellow', pl(yel, 'yellow beam'), 'Burns both teams']);
  if (late) rows.push(['late', pl(late, 'late-starting laser'), 'Escalates as the round goes on']);
  if (m.wrap) rows.push(['wrap', 'Wall wrap', 'Leave one edge, arrive on the other']);
  if (m.slip) rows.push(['ice', 'Ice floor', 'You slide: brake early and plan turns']);
  rows.push(['node', pl(m.pads.length, 'node spot'), 'Capture them to claim lasers']);
  rows.push(['block', m.walls.length ? pl(m.walls.length, 'solid block') : 'No obstacles', m.walls.length ? 'Cannot be crossed' : 'Open floor']);
  rows.push(['power', pl(m.pickups.length, 'power-up spot'), 'Power-ups appear here']);
  return rows;
}

function arenaInfo(m, i, total) {
  const box = el('div', 'ainfo');
  const head = el('div', 'ahead');
  const t = el('div'); t.append(tx('b', '', m.name), tx('p', '', m.blurb));
  head.appendChild(t);
  if (total > 1) head.appendChild(tx('span', 'acount', `${i + 1} / ${total}`));
  box.appendChild(head);
  const list = el('ul', 'facts');
  for (const [ic, title, sub] of arenaFacts(m)) {
    const li = el('li', 'fact', `<span class="fi">${FACT_ICON[ic]}</span>`);
    const txt = el('div'); txt.append(tx('b', '', title), tx('small', '', sub)); li.appendChild(txt); list.appendChild(li);
  }
  box.appendChild(list);
  const pal = el('div', 'palette'); pal.append(tx('span', 'flabel', 'Colors'));
  for (const [c, n] of [[m.theme.floor, 'Floor'], [m.theme.accent, 'Primary'], [m.theme.accent2, 'Secondary']]) { const s = el('i', 'dot'); s.style.background = c; s.title = n; pal.appendChild(s); }
  box.appendChild(pal);
  return box;
}

// ---------- arena picker + match options ----------
function arenaPicker({ cfg, editable, compact, onPick }) {
  const maps = mapsFor(cfg.mode);
  const root = el('div', 'arena' + (compact ? ' compact' : '') + (editable ? '' : ' static'));
  const view = el('div', 'aview'), img = thumbBox();
  view.appendChild(img);
  const name = el('b'), blurb = el('p'), count = el('span', 'acount');
  const cap = el('div', 'acap'); const capTxt = el('div'); capTxt.append(name, blurb); cap.append(capTxt, count);
  const stage = el('div', 'astage'); stage.append(view);
  if (compact) stage.append(cap);
  root.appendChild(stage);
  const info = el('div', 'ainfowrap');
  if (!compact) root.appendChild(info);
  let idx = Math.max(0, maps.findIndex((m) => m.id === cfg.mapId));
  const thumbRow = el('div', 'athumbs');
  const PER = 4;
  const paintThumbs = () => {
    const start = clampN(idx - 1, 0, Math.max(0, maps.length - PER));
    thumbRow.replaceChildren(...maps.slice(start, start + PER).map((m, k) => {
      const i = start + k;
      const t = el('button', 'thumb' + (i === idx ? ' sel' : '')); t.type = 'button'; t.tabIndex = -1; t.id = 'arena-' + m.id; t.setAttribute('role', 'option'); t.setAttribute('aria-selected', String(i === idx));
      const c = thumbBox(); c.set(m.id); t.append(c, tx('span', '', m.name));
      t.onclick = () => { pick(i, i > idx ? 1 : -1); root.focus({ preventScroll: true }); };
      return t;
    }));
  };
  const paint = (dir = 0) => {
    const m = maps[idx];
    img.set(m.id);
    root.style.setProperty('--ma', m.theme.accent); root.style.setProperty('--mb', m.theme.accent2);
    name.textContent = m.name; blurb.textContent = m.blurb; count.textContent = `${idx + 1} / ${maps.length}`;
    if (!compact) { info.replaceChildren(arenaInfo(m, idx, maps.length)); if (editable) paintThumbs(); }
    root.setAttribute('aria-activedescendant', 'arena-' + m.id);
    if (dir) { stage.classList.remove('swap'); stage.style.setProperty('--dir', dir); void stage.offsetWidth; stage.classList.add('swap'); if (!compact) { info.classList.remove('swap'); void info.offsetWidth; info.classList.add('swap'); } }
  };
  const pick = (i, dir) => {
    idx = (i + maps.length) % maps.length;
    paint(dir);
    onPick?.(maps[idx]);
  };
  if (editable) {
    root.tabIndex = 0; root.dataset.k = 'arena'; root.setAttribute('role', 'listbox'); root.setAttribute('aria-label', 'Arena');
    const nav = el('div', 'anav');
    for (const [d, ico, lab] of [[-1, ICON.left, 'Previous arena'], [1, ICON.right, 'Next arena']]) {
      const b = el('button', 'navbtn', ico); b.type = 'button'; b.tabIndex = -1; b.setAttribute('aria-label', lab);
      b.onclick = () => { pick(idx + d, d); root.focus({ preventScroll: true }); };
      nav.appendChild(b);
    }
    if (maps.length > 1) view.appendChild(nav);
    root._step = (d) => pick(idx + d, d);
    if (!compact && maps.length > 1) stage.appendChild(thumbRow);
  }
  paint();
  return root;
}

const GAME_ART = {
  laser: `<svg class="ill" viewBox="0 0 160 90" aria-hidden="true">
    <g class="bm" style="color:#39e6ff"><line class="flow" x1="12" y1="22" x2="92" y2="22"/></g>
    <g class="bm" style="color:#ff3df0"><line class="flow" x1="12" y1="68" x2="92" y2="68"/></g>
    <g class="spin" style="transform-origin:122px 45px"><line class="arm" x1="122" y1="45" x2="150" y2="45"/><line class="arm" x1="122" y1="45" x2="108" y2="69"/><line class="arm" x1="122" y1="45" x2="108" y2="21"/></g>
    <circle cx="122" cy="45" r="7" fill="#0b1226" stroke="#fff" stroke-width="2"/>
    <circle cx="100" cy="22" r="7" fill="#ff3df0"/><circle cx="100" cy="68" r="7" fill="#39e6ff"/>
  </svg>`,
  disc: `<svg class="ill" viewBox="0 0 160 90" aria-hidden="true">
    <rect x="52" y="5" width="56" height="80" rx="5" fill="none" stroke="rgba(255,255,255,.2)" stroke-width="1.5"/>
    <path d="M52 45h56" stroke="rgba(255,255,255,.14)"/><circle cx="80" cy="45" r="9" fill="none" stroke="rgba(255,255,255,.14)"/>
    <path d="M68 85h24" stroke="#39e6ff" stroke-width="4" stroke-linecap="round"/>
    <path d="M68 5h24" stroke="#ff3df0" stroke-width="4" stroke-linecap="round"/>
    <path class="flow" d="M70 72L88 46L80 20" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2" stroke-linecap="round"/>
    <circle cx="68" cy="74" r="6" fill="#39e6ff"/><circle cx="80" cy="16" r="6" fill="#ff3df0"/>
    <circle class="pulse" cx="88" cy="46" r="4.5" fill="#ffe14a"/>
  </svg>`,
};

function gamePicker(cfg, onChange) {
  const wrap = el('div', 'gamepick');
  const cur = isDisc(cfg.mode) ? 'disc' : 'laser';
  const g = el('div', 'gcards'); g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', 'Game type'); g.dataset.grid = '';
  const cards = [['laser', 'Laser Arena', 'Dodge the beams, capture nodes and outlast the other team.'], ['disc', 'Disc Arena', 'Grab the disc, pass and throw it into the other goal. No lasers.']].map(([k, title, text]) => {
    const b = el('button', 'gcard', `<span class="gart">${GAME_ART[k]}</span><span class="gtxt"><b>${title}</b><small>${text}</small></span>`);
    b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.k = 'game-' + k; b.setAttribute('aria-checked', String(k === cur)); b.tabIndex = k === cur ? 0 : -1;
    b.classList.toggle('sel', k === cur);
    b.onclick = () => { if (k !== cur) onChange({ mode: k === 'disc' ? 'disc' : lastLaser }); };
    return b;
  });
  g.append(...cards); wrap.appendChild(g);
  if (cur === 'laser') wrap.appendChild(modePicker(cfg, { compact: false, onChange }));
  else {
    const rn = tx('p', 'fnote', modeByKey(cfg.mode).desc);
    wrap.append(field('Rules', seg([['disc', 'Arcade'], ['league', 'League']], cfg.mode, (v) => { rn.textContent = modeByKey(v).desc; onChange({ mode: v }); }, 'discrules'), rn));
    const how = el('div', 'discsteps');
    for (const [t, d] of [['Grab', 'Touch the disc to pick it up'], ['Pass', 'Tap to pass. Long passes give a speed boost'], ['Stun', 'Right mouse. Aim it: a miss staggers you'], ['Score', '2 points, or 3 from outside the bubble']]) how.append(el('div', 'ds', `<b>${t}</b><small>${d}</small>`));
    wrap.append(field('How it works', how));
  }
  return wrap;
}

function modePicker(cfg, { compact, onChange }) {
  const laserModes = MODES.filter((m) => !m.disc);
  if (compact) {
    const disc = isDisc(cfg.mode);
    const note = tx('p', 'fnote', modeByKey(cfg.mode).desc);
    const box = el('div', 'modebox');
    const type = seg([['laser', 'Laser Arena'], ['disc', 'Disc Arena']], disc ? 'disc' : 'laser', (v) => onChange({ mode: v === 'disc' ? 'disc' : lastLaser }), 'game', 'two compact');
    box.appendChild(type);
    if (!disc) box.appendChild(seg(laserModes.map((m) => [m.key, m.name]), cfg.mode, (v) => { note.textContent = modeByKey(v).desc; onChange({ mode: v }); }, 'mode', 'grid2 compact'));
    else box.appendChild(seg([['disc', 'Arcade'], ['league', 'League']], cfg.mode, (v) => { note.textContent = modeByKey(v).desc; onChange({ mode: v }); }, 'discrules', 'two compact'));
    return field('Game', box, note);
  }
  const g = el('div', 'modes'); g.setAttribute('role', 'radiogroup'); g.dataset.grid = '';
  const cards = laserModes.map((m) => {
    const b = el('button', 'mode', `<span class="mi">${MODE_ICON[m.key]}</span><b>${m.name}</b><small>${m.desc}</small>`);
    b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.k = 'mode-' + m.key;
    return b;
  });
  const paint = (v) => cards.forEach((b, i) => { const on = laserModes[i].key === v; b.classList.toggle('sel', on); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
  cards.forEach((b, i) => { b.onclick = () => { paint(laserModes[i].key); onChange({ mode: laserModes[i].key }); }; });
  g.append(...cards); paint(cfg.mode);
  return field('Mode', g);
}

function optionGroups(cfg, { compact, onChange }) {
  const box = el('div', 'options' + (compact ? ' compact' : ' row'));
  const disc = isDisc(cfg.mode);
  const tierNote = tx('p', 'fnote', TIER_BLURB[cfg.tier]);
  const goals = [[1, '7', 'Quick'], [3, '11', 'Standard'], [5, '15', 'Marathon']];
  const goalsC = [[1, '7'], [3, '11'], [5, '15']];
  box.append(
    field('Team size', seg([[1, '1v1'], [2, '2v2'], [3, '3v3'], [4, '4v4']], cfg.size, (v) => onChange({ size: v }), 'size')),
    field('Bot skill', seg(TIERS.map((t, i) => [i, t.name]), cfg.tier, (v) => { tierNote.textContent = TIER_BLURB[v]; onChange({ tier: v }); }, 'tier'), tierNote),
    ...(cfg.mode === 'league' ? [] : [field(disc ? 'First to (points)' : 'Rounds to win', seg(disc ? (compact ? goalsC : goals) : compact ? [[1, '1'], [3, '3'], [5, '5']] : [[1, '1', 'Quick'], [3, '3', 'Standard'], [5, '5', 'Marathon']], cfg.winRounds, (v) => onChange({ winRounds: v }), 'rounds'))]),
  );
  return box;
}

function setCfg(patch) {
  Object.assign(S.cfg, patch);
  if ('mode' in patch) { if (!isDisc(patch.mode)) lastLaser = patch.mode; fixMap(S.cfg); }
  persist();
  if (screen === 'lobby' && transport) transport.send({ t: 'cfg', cfg: S.cfg });
}

function sendLoadout() {
  if (transport && !isOffline() && lobby && !inMatch) transport.send({ t: 'loadout', loadout: S.loadout });
}

function loadoutChip(from) {
  const c = classById(S.loadout.cls), s = skinById(S.loadout.skin);
  const b = el('button', 'lchip', `<span class="lt"><b>${c.name}</b><small>${s.name} skin</small></span><span class="lc">Change</span>`);
  b.insertBefore(miniThumb(c.id, S.loadout, 0, `<span class="gtile" style="--c:${c.color}">${glyph(c.id)}</span>`), b.firstChild);
  b.type = 'button'; b.dataset.k = 'loadout'; b.setAttribute('aria-label', `Loadout: ${c.name}, ${s.name}. Change`);
  b.onclick = () => showLoadout(from);
  return b;
}

// ---------- screens ----------
const tbtn = (icon, label, sub, onClick, k, auto) => {
  const b = el('button', 'tbtn', `<span class="ti">${icon}</span><span class="tt"><b>${label}</b><small>${sub}</small></span><span class="tarr">${ICON.right}</span>`);
  b.type = 'button'; b.dataset.k = k; b.onclick = onClick; if (auto) b.dataset.autofocus = '';
  return b;
};

function themeButton(extra = '') {
  const b = el('button', 'iconbtn corner ' + extra, S.theme === 'dark' ? ICON.sun : ICON.moon); b.type = 'button'; b.dataset.k = 'theme';
  b.setAttribute('aria-label', S.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  b.title = S.theme === 'dark' ? 'Light theme' : 'Dark theme';
  b.onclick = () => { S.theme = S.theme === 'dark' ? 'light' : 'dark'; applyTheme(); persist(); showTitle(); };
  return b;
}

function showTitle() {
  screen = 'title';
  const root = el('div', 's-title');
  const col = el('div', 'title-col');
  col.append(
    el('div', 'logo', `<svg class="emblem" viewBox="0 0 100 100" aria-hidden="true"><circle class="er" cx="50" cy="50" r="33"/><g class="espin"><line x1="50" y1="50" x2="92" y2="50" stroke="#39e6ff"/><line x1="50" y1="50" x2="29" y2="86.4" stroke="#ff3df0"/><line x1="50" y1="50" x2="29" y2="13.6" stroke="#ffe14a"/></g><circle class="ec" cx="50" cy="50" r="13"/><circle cx="50" cy="50" r="5" fill="currentColor"/></svg><span class="l1">LASER</span><span class="l2">LEAGUE</span><i class="beam"></i>`),
    tx('p', 'tagline', 'Two teams. One arena. Stay out of the beams.'),
  );
  const list = el('div', 'tlist'); list.dataset.nav = 'v';
  const cl = classById(S.loadout.cls);
  const lo = tbtn('', 'Loadout', `${cl.name} class, ${skinById(S.loadout.skin).name} skin`, () => showLoadout('title'), 'loadout');
  lo.querySelector('.ti').replaceChildren(miniThumb(cl.id, S.loadout, 0, `<span class="gl" style="--c:${cl.color}">${glyph(cl.id)}</span>`));
  const pair = el('div', 'tpair');
  for (const [ic, label, fn, k] of [[ICON.sliders, 'Settings', () => showSettings('title'), 'settings'], [ICON.help, 'How to play', showHow, 'how']]) {
    const b = el('button', 'tbtn small', `<span class="ti">${ic}</span><span class="tt"><b>${label}</b></span>`); b.type = 'button'; b.dataset.k = k; b.onclick = fn; pair.appendChild(b);
  }
  list.append(
    tbtn(ICON.play, 'Play', 'Quick match against bots', () => { setupStep = 1; showSetup('quick'); }, 'play', true),
    tbtn(ICON.online, 'Online', 'Host, join or test a connection', showOnline, 'online'),
    lo, pair,
  );
  col.append(list, nameField(), tx('p', 'foot', 'Press Esc during a match for the menu.'));
  root.append(col, themeButton(), soundChip());
  setMenu(root, 'title', 'title');
}

function showOnline() {
  screen = 'online';
  const root = el('div'); const p = el('section', 'panel wide');
  p.appendChild(panelHead('Online', 'Play with friends on your network', showTitle));
  const grid = el('div', 'cards3');
  const card = (icon, title, text) => { const c = el('div', 'card'); c.append(el('div', 'cico', icon), tx('h2', '', title), tx('p', '', text)); return c; };

  const host = card(ICON.crown, 'Host a room', 'Pick an arena, then share a 4-letter code with your friends.');
  host.append(button('Set up room', 'primary', () => { setupStep = 1; showSetup('host'); }, 'host'));
  host.querySelector('button').dataset.autofocus = '';

  const join = card(ICON.online, 'Join a room', 'Enter the 4-letter code from your host.');
  const code = el('input', 'code-input'); code.type = 'text'; code.maxLength = 4; code.placeholder = 'ABCD'; code.dataset.k = 'code';
  code.autocomplete = 'off'; code.spellcheck = false; code.setAttribute('aria-label', 'Room code'); code.autocapitalize = 'characters';
  const go = button('Join', '', () => { if (code.value.length === 4) goOnline('join', code.value); }, 'join'); go.disabled = true;
  code.oninput = () => { code.value = code.value.replace(/[^a-zA-Z]/g, '').toUpperCase(); go.disabled = code.value.length !== 4; };
  code._onEnter = () => go.click();
  const jr = el('div', 'joinrow'); jr.append(code, go); join.append(jr);

  const test = card(ICON.dash, 'Connection test', 'A solo match on the server, to check your connection speed.');
  test.append(button('Start test', '', () => goOnline('quick'), 'test'));

  grid.append(host, join, test);
  p.appendChild(grid);
  root.appendChild(p);
  setMenu(root, 'online');
}

function stepper(steps, cur, onGo) {
  const bar = el('nav', 'stepper'); bar.setAttribute('aria-label', 'Setup steps');
  steps.forEach((label, i) => {
    const b = el('button', 'stp' + (i + 1 === cur ? ' on' : ''), `<span class="n">${i + 1}</span><span>${label}</span>`);
    b.type = 'button'; b.dataset.k = 'step' + (i + 1); if (i + 1 === cur) b.setAttribute('aria-current', 'step');
    b.onclick = () => onGo(i + 1); bar.appendChild(b);
    if (i < steps.length - 1) bar.appendChild(el('i', 'stl'));
  });
  return bar;
}

function showSetup(mode) {
  screen = 'setup'; setupMode = mode;
  fixMap(S.cfg);
  previewMap(S.cfg.mapId);
  const root = el('div'); const p = el('section', 'panel setup');
  const back = () => (setupStep > 1 ? (setupStep--, showSetup(mode)) : mode === 'host' ? showOnline() : showTitle());
  setupBack = back;
  const head = panelHead('Match setup', mode === 'quick' ? 'Quick match against bots' : 'Create an online room', back);
  head.appendChild(stepper(['Game', 'Arena', 'Rules'], setupStep, (n) => { setupStep = n; showSetup(mode); }));
  p.appendChild(head);
  const body = el('div', 'setupbody');
  const foot = el('footer', 'pfoot split');
  foot.appendChild(loadoutChip('setup'));
  if (setupStep === 1) {
    const gp = gamePicker(S.cfg, (patch) => { setCfg(patch); showSetup(mode); });
    gp.querySelector('.gcard.sel').dataset.autofocus = '';
    body.appendChild(gp);
    foot.appendChild(button('Next', 'primary lg', () => { setupStep = 2; showSetup(mode); }, 'next'));
  } else if (setupStep === 2) {
    const arena = arenaPicker({ cfg: S.cfg, editable: true, compact: false, onPick: (m) => { setCfg({ mapId: m.id }); previewMap(m.id); } });
    arena.dataset.autofocus = '';
    body.appendChild(arena);
    foot.appendChild(button('Next', 'primary lg', () => { setupStep = 3; showSetup(mode); }, 'next'));
  } else {
    body.append(optionGroups(S.cfg, { compact: false, onChange: (patch) => { setCfg(patch); if ('winRounds' in patch || 'size' in patch) paintSummary(); } }));
    const sum = el('div', 'recap'); body.appendChild(sum);
    const paintSummary = () => {
      const c = S.cfg, m = mapById(c.mapId), d = isDisc(c.mode);
      sum.innerHTML = '';
      for (const t of [modeByKey(c.mode).name, m.name, `${c.size}v${c.size}`, c.mode === 'league' ? '6:00 + golden goal' : d ? `First to ${DISC.GOALS[c.winRounds] || 11} points` : `First to ${c.winRounds} rounds`]) sum.appendChild(tx('span', 'rc', t));
    };
    paintSummary();
    const go = button(mode === 'quick' ? 'Start match' : 'Create room', 'primary lg', () => (mode === 'quick' ? startSolo() : goOnline('create')), 'start');
    go.dataset.autofocus = ''; foot.appendChild(go);
  }
  p.append(body, foot);
  root.appendChild(p);
  setMenu(root, 'setup' + setupStep);
}

function humanSlot(m, team) {
  const mine = m.id === lobby.me;
  const s = el('div', 'slot human ' + (team ? 'b' : 'a') + (mine ? ' me' : ''));
  const av = tx('span', 'avatar', (m.name || '?').trim().charAt(0).toUpperCase() || '?');
  const nm = tx('span', 'sname', m.name);
  const top = el('div', 'srow'); top.append(nm);
  if (mine) top.append(tx('span', 'tag', 'You'));
  if (m.host) top.append(el('span', 'tag host', ICON.crown + 'Host'));
  const ld = mine ? S.loadout : { cls: m.cls, skin: m.skin, fid: m.fid, fc: m.fc, fs: m.fs };
  const info = el('div', 'sinfo'); info.appendChild(top);
  const hasLd = Number.isInteger(ld.cls) && Number.isInteger(ld.skin);
  if (hasLd) {
    const c = classById(ld.cls);
    const chips = el('div', 'schips', `<span class="cchip" style="--c:${c.color}">${glyph(c.id)}${c.name}</span><span class="cchip skin">${skinById(ld.skin).name}</span>`);
    info.appendChild(chips);
  }
  if (hasLd) { const mt = miniThumb(ld.cls, ld, team, av.outerHTML); mt.classList.add('onslot'); s.append(mt, info); } else s.append(av, info);
  return s;
}

function showLobby() {
  screen = 'lobby';
  const me = lobby.members.find((m) => m.id === lobby.me);
  const host = !!(me && me.host);
  if (host) { S.cfg = { ...S.cfg, ...lobby.cfg }; fixMap(S.cfg); }
  const cfg = host ? S.cfg : lobby.cfg;
  previewMap(cfg.mapId);

  const root = el('div'); const p = el('section', 'panel lobby');
  const head = el('header', 'phead lobbyhead');
  const code = el('div', 'roomcode');
  code.append(tx('span', 'flabel', 'Room code'));
  const tiles = el('div', 'tiles'); tiles.setAttribute('aria-label', 'Room code ' + lobby.code.split('').join(' '));
  for (const ch of lobby.code) tiles.appendChild(tx('span', 'tile', ch));
  code.append(tiles);
  const copy = el('button', 'btn copy', ICON.copy + '<span>Copy code</span>'); copy.type = 'button'; copy.dataset.k = 'copy';
  copy.onclick = async () => {
    const ok = await copyText(lobby.code);
    copy.innerHTML = ICON.check + `<span>${ok ? 'Copied' : 'Select and copy'}</span>`; copy.focus({ preventScroll: true });
    setTimeout(() => { if (copy.isConnected) copy.innerHTML = ICON.copy + '<span>Copy code</span>'; }, 1600);
  };
  head.append(code, copy, el('span', 'modechip', `${MODE_ICON[modeByKey(cfg.mode).key] || ''}<b>${modeByKey(cfg.mode).name}</b>`), tx('p', 'psub share', 'Friends enter this code under Online, then Join.'));
  p.appendChild(head);

  const body = el('div', 'lobbygrid');
  const teams = el('div', 'teams');
  for (let t = 0; t < 2; t++) {
    const col = el('div', 'tcol ' + (t ? 'b' : 'a'));
    const humans = lobby.members.filter((x) => x.team === t);
    const slots = Math.max(cfg.size, humans.length);
    const th = el('div', 'thead'); th.append(tx('h3', '', TEAM[t].toUpperCase()), tx('span', 'tcount', `${humans.length} / ${slots}`));
    col.appendChild(th);
    const list = el('div', 'slots');
    for (let i = 0; i < slots; i++) list.appendChild(humans[i] ? humanSlot(humans[i], t) : el('div', 'slot bot', `<span class="avatar">${ICON.bot}</span><span class="sname">+ Bot</span>`));
    col.appendChild(list);
    const here = me && me.team === t;
    const jb = button(here ? 'Your team' : 'Join ' + TEAM[t], here ? 'ghost' : '', () => transport.send({ t: 'team', team: t }), 'join' + t);
    if (here) jb.disabled = true;
    col.appendChild(jb); teams.appendChild(col);
  }
  const side = el('div', 'lside');
  side.appendChild(field('Arena', arenaPicker({ cfg, editable: host, compact: true, onPick: (m) => setCfg({ mapId: m.id }) })));
  if (host) {
    side.append(modePicker(cfg, { compact: true, onChange: setCfg }), optionGroups(cfg, { compact: true, onChange: setCfg }));
  } else {
    const sum = el('dl', 'summary');
    const dsc = isDisc(cfg.mode);
    for (const [k, v] of [['Mode', modeByKey(cfg.mode).name], ['Team size', `${cfg.size}v${cfg.size}`], ['Bot skill', TIERS[cfg.tier].name], [dsc ? 'Points to win' : 'Rounds to win', String(dsc ? (DISC.GOALS[cfg.winRounds] || 11) : cfg.winRounds)]]) sum.append(tx('dt', '', k), tx('dd', '', v));
    side.appendChild(sum);
  }
  body.append(teams, side);
  p.appendChild(body);

  const foot = el('footer', 'pfoot split');
  const fl = el('div', 'footl'); fl.append(button('Leave', 'ghost', leaveAll, 'leave'), loadoutChip('lobby'));
  foot.append(fl);
  if (host) { const go = button('Start match', 'primary lg', () => { audio.init(); audio.unlock?.(); transport.send({ t: 'start' }); }, 'start'); go.dataset.autofocus = ''; foot.append(go); }
  else foot.append(el('span', 'waiting', 'Waiting for the host to start<i>.</i><i>.</i><i>.</i>'));
  p.appendChild(foot);
  root.appendChild(p);
  setMenu(root, 'lobby');
}

async function copyText(s) {
  try { await navigator.clipboard.writeText(s); return true; } catch {
    const ta = el('textarea'); ta.value = s; ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* ignore */ }
    ta.remove(); return ok;
  }
}

function showSettings(from) {
  screen = 'settings'; settingsFrom = from;
  const root = el('div'); const p = el('section', 'panel settings');
  p.appendChild(panelHead('Settings', null, settingsBack));
  const done = button('Done', 'primary', settingsBack, 'done'); done.dataset.autofocus = ''; done.classList.add('endbtn');
  p.firstChild.appendChild(done);
  const grid = el('div', 'setgrid');
  const card = (title, ...kids) => { const c = el('section', 'card'); c.append(tx('h2', '', title), ...kids); return c; };
  const sound = () => { audio.init(); applyVolumes(); };

  const themeSeg = seg([['dark', `<i class="sw dark"></i>Dark`], ['light', `<i class="sw light"></i>Light`]], S.theme, (v) => { S.theme = v; applyTheme(); persist(); }, 'theme', 'two');
  const appearance = card('Profile and look', nameField('set-name'), field('Theme', themeSeg));

  const testRow = el('div', 'sndrow');
  const testBtn = button('Test sound', '', soundClick, 'test'); testRow.append(testBtn, soundChip());
  const audioCard = card('Sound',
    slider('Music', S.music, (v) => { S.music = v; sound(); persist(); }, null, 'music'),
    slider('Effects', S.sfx, (v) => { S.sfx = v; sound(); persist(); }, () => audio.click(), 'sfx'),
    slider('Crowd', S.crowd, (v) => { S.crowd = v; sound(); persist(); }, () => audio.crowdReact?.('kill', 0, 0.6), 'crowd'),
    toggle('Mute all sound (M in a match)', S.muted, (v) => { setMuted(v); }, 'mute'),
    testRow);

  const note = tx('p', 'fnote', QUALITY_NOTE[S.quality]);
  const gfx = card('Graphics',
    field('Quality', seg([['auto', 'Auto'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']], S.quality, (v) => { S.quality = v; note.textContent = QUALITY_NOTE[v]; persist(); applyGraphics(v === 'auto'); }, 'quality'), note),
    toggle('Camera shake', S.shake, (v) => { S.shake = v; persist(); applyFx(); }, 'shake'),
    toggle('Reduced effects', S.reduced, (v) => { S.reduced = v; persist(); applyFx(); }, 'reduced'),
    toggle('Minimap (Disc Arena)', minimapOn(), (v) => { try { localStorage.setItem('ll_minimap', v ? '1' : '0'); } catch { /* storage unavailable */ } renderer?.discView?.setMinimap?.(v); }, 'minimap'),
    toggle('Show ping and FPS in match', S.stats, (v) => { S.stats = v; persist(); applyStats(); }, 'stats'));

  const row = (label, keys) => { const r = el('div', 'krow'); r.append(tx('span', '', label)); const k = el('span', 'keys'); k.innerHTML = keys.map((x) => `<kbd>${x}</kbd>`).join(''); r.append(k); return r; };
  const controls = card('Controls', row('Move', ['W A S D', 'Arrows', 'Left stick']), row('Aim (disc)', ['Mouse', 'Right stick']), row('Throw (disc)', ['Left Mouse', 'K', 'RT']), row('Stun (disc)', ['Right Mouse', 'L', 'LT']), row('Dash / Jet', ['Space', 'Gamepad A']), row('Special', ['E', 'Shift', 'Gamepad X']), row('Menu', ['Esc']), toggle('Controller rumble', S.rumble, (v) => { S.rumble = v; haptics.enabled = v; persist(); if (v) haptics.play('catch'); }, 'rumble'));
  const note2 = tx('p', 'fnote', 'Disc: tap throw for a soft pass, hold for a hard shot. Spread out: long passes give a speed boost, and only one defender per team may stand in the goal crease at full speed. Ghost, Snipe and Thief hold Space to jet.'); controls.appendChild(note2);
    const credits = card('Credits', tx('p', 'muted', 'Crowd recordings: Gregor Quendel (gregorquendel.com), CC BY 4.0. Sound effects: Kenney and OpenGameArt contributors (CC0). Robot model: Quaternius (CC0). Full list in assets/audio/CREDITS.txt.'));

  const left = el('div', 'setcol'), right = el('div', 'setcol');
  left.append(appearance, audioCard); right.append(gfx, controls, credits);
  grid.append(left, right);
  p.appendChild(grid);
  root.appendChild(p);
  setMenu(root, 'settings', from === 'pause' ? 'pause' : 'panel');
}
const settingsBack = () => (settingsFrom === 'pause' ? showPause() : showTitle());

function showHow() {
  screen = 'how';
  const root = el('div'); const p = el('section', 'panel how');
  p.appendChild(panelHead('How to play', 'Be the last team standing. Win rounds to win the match.', showTitle));
  const steps = el('div', 'steps');
  const step = (n, title, ill, text, cls = '') => {
    const s = el('article', 'step ' + cls);
    s.append(el('div', 'illbox ' + cls, ill), el('div', 'stephead', `<span class="n">${n}</span>`));
    if (text) s.append(el('p', '', text));
    s.querySelector('.stephead').append(tx('h2', '', title));
    return s;
  };
  const beams = `<svg class="ill" viewBox="0 0 160 90" aria-hidden="true">
    <g class="bm" style="color:#39e6ff"><line class="flow" x1="8" y1="17" x2="104" y2="17"/></g>
    <g class="bm" style="color:#ff3df0"><line class="flow" x1="8" y1="45" x2="104" y2="45"/></g>
    <g class="bm" style="color:#ffe14a"><line class="flow" x1="8" y1="73" x2="92" y2="73"/></g>
    <circle cx="124" cy="17" r="8" fill="#ff3df0"/><circle cx="124" cy="45" r="8" fill="#39e6ff"/>
    <circle cx="106" cy="73" r="8" fill="#39e6ff"/><circle cx="132" cy="73" r="8" fill="#ff3df0"/>
    <g stroke="#fff" stroke-width="2" stroke-linecap="round" class="spark"><path d="M108 8l-4-4M140 8l4-4M108 27l-4 4M140 27l4 4M108 36l-4-4M140 36l4-4M108 55l-4 4M140 55l4 4M92 64l-4-4M118 64l4-4M92 83l-4 4M144 83l4 4"/></g>
  </svg>`;
  const nodes = `<svg class="ill" viewBox="0 0 160 90" aria-hidden="true">
    <g class="spin"><line class="arm" x1="80" y1="45" x2="136" y2="45"/><line class="arm" x1="80" y1="45" x2="52" y2="93.5"/><line class="arm" x1="80" y1="45" x2="52" y2="-3.5"/></g>
    <circle class="pulse" cx="80" cy="45" r="20" fill="none" stroke="#39e6ff" stroke-width="2"/>
    <circle cx="80" cy="45" r="15" fill="#0b1226" stroke="#fff" stroke-width="2.5"/>
    <circle cx="80" cy="45" r="7" fill="#39e6ff"/>
  </svg>`;
  const revive = `<svg class="ill" viewBox="0 0 160 90" aria-hidden="true">
    <circle cx="30" cy="45" r="8" fill="#39e6ff"/>
    <path class="flow" d="M44 45h40" stroke="#39e6ff" stroke-width="3" stroke-linecap="round" fill="none"/>
    <circle class="pulse" cx="118" cy="40" r="20" fill="none" stroke="#39e6ff" stroke-width="2" stroke-dasharray="5 4"/>
    <circle cx="118" cy="40" r="9" fill="none" stroke="#39e6ff" stroke-opacity=".5" stroke-width="2"/>
    <path d="M114 36l8 8M122 36l-8 8" stroke="#39e6ff" stroke-opacity=".6" stroke-width="2" stroke-linecap="round"/>
    <text x="118" y="78" text-anchor="middle" font-size="9" font-weight="800" letter-spacing="1.5" fill="#39e6ff">REVIVE</text>
  </svg>`;
  const POWER_DESC = { 0: 'Blocks one hit', 1: 'Move faster', 2: 'Flips colors', 8: 'Slows lasers', 9: 'Freezes lasers', 10: 'Cuts beam gaps', 11: 'Stuns foes 1.6 s', 12: 'Blocks enemy wrap', 13: 'Resets colors', 14: 'Shields team' };
  const power = `<ul class="plist2">${Object.keys(POWER_NAMES).map((k) => `<li style="--c:${POWER_COLOR[k]}"><span class="pi">${picon(k)}</span><b>${POWER_NAMES[k]}</b><span>${POWER_DESC[k] || ''}</span></li>`).join('')}</ul>`;
  const wrapIll = `<svg class="ill" viewBox="0 0 160 90" aria-hidden="true">
    <rect x="10" y="8" width="140" height="74" rx="6" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="1.5"/>
    <circle cx="132" cy="45" r="6" fill="#39e6ff"/><path class="flow" d="M140 45h16" stroke="#7dff9a" stroke-width="3" stroke-linecap="round" fill="none"/>
    <circle cx="28" cy="45" r="6" fill="#39e6ff" fill-opacity=".45"/><path class="flow" d="M4 45h14" stroke="#7dff9a" stroke-width="3" stroke-linecap="round" fill="none"/>
    <circle cx="80" cy="18" r="4" fill="#ff6a2a"/><line x1="80" y1="22" x2="80" y2="74" stroke="#ff6a2a" stroke-opacity=".5" stroke-width="2" stroke-dasharray="3 4"/>
  </svg>`;
  const classes = `<div class="cgrid">${CLASSES.map((c) => `<span class="cg" style="--c:${c.color}" title="${c.name}">${glyph(c.id)}</span>`).join('')}<kbd>E</kbd></div>`;
  const twists = `<div class="mgrid">${MUTATORS.filter((m) => m.id).map((m) => `<span class="mg" style="--c:${m.color}" title="${m.desc}"><span class="pi">${micon(m.id)}</span>${m.name}</span>`).join('')}</div>`;
  const sudden = `<svg class="ill" viewBox="0 0 160 90" aria-hidden="true">
    <rect x="12" y="8" width="136" height="74" rx="6" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="1.5"/>
    <rect class="squeeze" x="12" y="8" width="136" height="74" rx="6" fill="rgba(255,106,42,.06)" stroke="#ff6a2a" stroke-width="4"/>
    <circle cx="72" cy="46" r="6" fill="#39e6ff"/><circle cx="92" cy="40" r="6" fill="#ff3df0"/>
  </svg>`;
  const keys = `<div class="keysill"><div class="wasd"><kbd class="w">W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></div><div class="kcol"><div class="kk"><kbd>Space</kbd><small>Dash</small></div><div class="kk"><kbd>E</kbd><small>Ability</small></div></div></div>`;
  steps.append(
    step(1, 'Dodge the beams', beams, '<b class="c-cyan">Cyan</b> beams burn <b class="c-mag">Magenta</b>, and the reverse. <b class="c-yel">Yellow</b> beams burn everyone.'),
    step(2, 'Capture nodes', nodes, 'Run over a glowing node to turn the lasers around it to your team color.'),
    step(3, 'Revive allies', revive, 'Touch a fallen teammate\'s marker before it fades to bring them back.'),
    step(4, 'Choose a class', classes, 'Each class has one ability. Press <kbd>E</kbd> to use it. Pick yours in Loadout.'),
    step(5, 'Power-ups', power, '', 'wide'),
    step(6, 'Rule twists', twists, 'Chaos mode changes the rules every round. Hover a chip for details.', 'wide'),
    step(7, 'Sudden death', sudden, 'When a round drags on, deadly walls close in. Last team standing scores.'),
    step(8, 'Wall wrap and new lasers', wrapIll, 'On wrap arenas, leave one edge and arrive on the other. Turrets show a dim line before they fire, figure-eights loop, and some lasers switch on later.', 'wide'),
    step(9, 'Controls', keys, 'WASD or arrows to move. Space dashes, E uses your ability, M mutes, Esc opens the menu.'),
    step(10, 'Disc Arena', GAME_ART.disc, 'Grab the disc and aim with the mouse. Left mouse: tap for a soft pass, hold to charge a hard shot. A goal is 2 points, or 3 if you shoot from outside the 3-point bubble (45 m from the goal). First to 7, 11 or 15 points wins; there is no overtime. Stun: aim it. A miss staggers you. Dashing or jetting dodges it. Nobody can be chain-stunned. Space dashes, or thrusts a jetpack for Ghost, Snipe and Thief. E is your class special; Runner steals. Spread out: long passes that reach a teammate give a short speed boost. Only one defender per team may stand in their goal crease at full speed. Goal barriers stop the disc but not players, and goals are recessed so you can play behind the net. In Echo Hall the centre corridor and wing tunnels force you to spread out. Hold the disc for 10 seconds and it overheats. Bounces lose some energy.', 'full'),
  );
  p.appendChild(steps);
  const foot = el('footer', 'pfoot'); const ok = button('Got it', 'primary', showTitle, 'ok'); ok.dataset.autofocus = ''; foot.append(ok);
  p.appendChild(foot);
  root.appendChild(p);
  setMenu(root, 'how');
}

const loadoutBack = () => {
  if (loadoutFrom === 'setup') showSetup(setupMode);
  else if (loadoutFrom === 'lobby' && lobby && transport && !isOffline()) showLobby();
  else showTitle();
};

function showLoadout(from) {
  screen = 'loadout'; if (from) loadoutFrom = from;
  const root = el('div'); const p = el('section', 'panel loadout');
  const head = panelHead('Loadout', 'Choose a class and a look. Skins are cosmetic only.', loadoutBack);
  const done = button('Done', 'primary', loadoutBack, 'done'); done.dataset.autofocus = ''; done.classList.add('endbtn');
  head.appendChild(done); p.appendChild(head);
  const grid = el('div', 'lgrid');

  const prev = el('aside', 'lprev');
  const stage = el('div', 'lstage'); const cv = el('canvas', 'botlive'); cv.width = 260; cv.height = 300; cv.setAttribute('aria-hidden', 'true');
  let pv = null, cv3 = null;
  if (typeof renderer?.createPreview === 'function') {
    try { cv3 = el('canvas', 'botlive'); cv3.setAttribute('aria-hidden', 'true'); stage.appendChild(cv3); pv = renderer.createPreview(cv3); } catch { pv = null; }
  }
  if (!pv) { cv3?.remove(); stage.appendChild(cv); }
  const cname = el('div', 'lname'), cdesc = tx('p', 'ldesc', ''), meta = el('div', 'lmeta');
  const teamSeg = seg([[0, '<i class="sw tA"></i>Cyan'], [1, '<i class="sw tB"></i>Magenta']], previewTeam, (v) => { previewTeam = +v; repaintSwatches(); pv?.set(lookSet()); refreshFaces(); }, 'pteam', 'two compact');
  const lookSet = () => ({ cls: S.loadout.cls, skin: S.loadout.skin, face: S.loadout.fid, fc: S.loadout.fc, fs: S.loadout.fs, team: previewTeam });
  const statsBox = el('div', 'lstats');
  prev.append(stage, cname, cdesc, statsBox, meta, teamSeg);

  const right = el('div', 'lright');
  const tabs = seg([['class', 'Class'], ['skin', 'Skin'], ['face', 'Face']], loadoutTab, (v) => { loadoutTab = v; paintTab(); if (v === 'face') refreshFaces(); }, 'ltab', 'three');
  const classGrid = el('div', 'picks'); classGrid.setAttribute('role', 'radiogroup'); classGrid.setAttribute('aria-label', 'Class'); classGrid.dataset.grid = '';
  const skinGrid = el('div', 'picks skins'); skinGrid.setAttribute('role', 'radiogroup'); skinGrid.setAttribute('aria-label', 'Skin'); skinGrid.dataset.grid = '';
  const faceWrap = el('div', 'fwrap'); faceWrap.style.cssText = 'display:flex;flex-direction:column;gap:12px';
  const faceGrid = el('div', 'picks faces'); faceGrid.setAttribute('role', 'radiogroup'); faceGrid.setAttribute('aria-label', 'Face'); faceGrid.dataset.grid = '';
  const cThumbs = [], sThumbs = [], fThumbs = [];
  const cBtns = CLASSES.map((c) => {
    const b = el('button', 'pick ccard');
    const tile = el('span', 'rtile');
    const rt = rthumb(el('span', 'mph big', glyph(c.id))); cThumbs.push(rt);
    tile.append(rt, el('span', 'gbadge', glyph(c.id)));
    b.append(tile, tx('b', '', c.name), el('span', 'ab', c.ability || 'Fast dash'), tx('small', '', c.blurb));
    b.querySelector('.ab').style.setProperty('--c', c.color); tile.style.setProperty('--c', c.color);
    b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.k = 'cls-' + c.id; b.style.setProperty('--c', c.color);
    b.onclick = () => { S.loadout.cls = c.id; persist(); sendLoadout(); mark(); update(); repaintSwatches(); };
    return b;
  });
  const sCanvas = [];
  const sBtns = SKINS.map((s) => {
    const b = el('button', 'pick scard'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.k = 'skin-' + s.id;
    const rt = rthumb(null); sThumbs.push(rt);
    const wrap = el('span', 'rtile swatch'); wrap.appendChild(rt);
    b.append(wrap, tx('b', '', s.name), tx('small', '', s.blurb));
    if (s.swatch) { const tc2 = el('i', 'trimchip'); tc2.style.setProperty('--t', s.swatch[1]); tc2.title = 'Livery'; wrap.appendChild(tc2); }
    b.onclick = () => { S.loadout.skin = s.id; persist(); sendLoadout(); mark(); update(); };
    return b;
  });
  // ---- faces: independent of the skin; colour (team / preset / custom hue) and an animated style
  const fBtns = FACES.map((f) => {
    const b = el('button', 'pick fcard'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.k = 'face-' + f.id;
    const tile = el('span', 'rtile'); const rt = rthumb(null); fThumbs.push(rt); tile.appendChild(rt); b.append(tile, tx('b', '', f.name));
    b.onclick = () => { S.loadout.fid = f.id; persist(); sendLoadout(); mark(); update(); };
    return b;
  });
  faceGrid.append(...fBtns);
  const ftools = el('div', 'ftools'); const colRow = el('div', 'fsw'), styRow = el('div', 'fsty');
  const hex2css = (n) => '#' + n.toString(16).padStart(6, '0');
  const setFaceCol = (fc) => { S.loadout.fc = fc; persist(); sendLoadout(); mark(); update(); };
  const teamBtn = el('button', 'sw1 team', 'Team'); teamBtn.type = 'button'; teamBtn.title = 'Follow the team colour'; teamBtn.onclick = () => setFaceCol(-1);
  const colBtns = FACE_COLORS.map((c) => { const b = el('button', 'sw1'); b.type = 'button'; b.title = c.name; b.style.setProperty('--c', hex2css(c.hex)); b.onclick = () => setFaceCol(c.hex); b.dataset.hex = c.hex; return b; });
  const hue = el('input', 'fhue'); hue.type = 'range'; hue.min = 0; hue.max = 360; hue.value = 180; hue.setAttribute('aria-label', 'Custom face hue'); hue.title = 'Custom hue';
  const hsl2int = (h) => { const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (0.6 - 0.4 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return (f(0) << 16) | (f(8) << 8) | f(4); };
  hue.oninput = () => setFaceCol(hsl2int(+hue.value));
  colRow.append(teamBtn, ...colBtns, hue);
  const STY_G = ['', 'linear-gradient(90deg,#b8860b,#ffe27a)', 'linear-gradient(90deg,#7a8794,#fff)', 'linear-gradient(90deg,#fff,#39e6ff,#fff)', 'linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#f0f)', 'linear-gradient(90deg,#39e6ff,#ff3df0)', 'linear-gradient(90deg,#39e6ff,#fff)', 'linear-gradient(90deg,#bfe,#fbe,#ebf)', 'linear-gradient(90deg,#f10,#f90,#ff6)', 'linear-gradient(90deg,#7cf,#fff)', 'linear-gradient(90deg,#63f,#f4c)', 'linear-gradient(90deg,#0a3,#7f9)', 'linear-gradient(90deg,#f0f,#0ff,#ff0)'];
  const styBtns = FACE_STYLES.map((s) => { const b = el('button', '', s.name); b.type = 'button'; b.style.setProperty('--g', STY_G[s.id] || 'transparent'); if (STY_G[s.id]) b.appendChild(el('i')); b.onclick = () => { S.loadout.fs = s.id; persist(); sendLoadout(); mark(); update(); }; return b; });
  styRow.append(...styBtns);
  ftools.append(tx('h4', '', 'Face colour'), colRow, tx('h4', '', 'Style (animated)'), styRow);
  faceWrap.append(ftools, faceGrid);
  classGrid.append(...cBtns, el('div', 'picknote', '<kbd>E</kbd><span>Press E or Shift in a match to use your ability.</span>')); skinGrid.append(...sBtns);
  right.append(tabs, classGrid, skinGrid, faceWrap);
  grid.append(prev, right); p.appendChild(grid);
  let faceQ = 0;
  const refreshFaces = () => {
    if (!root.isConnected || loadoutTab !== 'face') return;
    clearTimeout(faceQ); let i = 0;
    const step = () => { if (!root.isConnected) return; for (let k = 0; k < 3 && i < fThumbs.length; k++, i++) fThumbs[i].set({ kind: 'face', face: i, team: previewTeam }); if (i < fThumbs.length) faceQ = setTimeout(step, 24); };
    P3.thumbsReady().then(step).catch(() => {});
  };

  const refreshThumbs = () => {
    if (!root.isConnected) return;
    const n = loadedN[previewTeam];
    sThumbs.forEach((b, i) => { if (i < n) b.set({ kind: 'skin', skin: i, team: previewTeam }); });
    cThumbs.forEach((b, i) => { if (i < n - SKINS.length) b.set({ kind: 'class', cls: i, team: previewTeam }); });
  };
  const repaintSwatches = () => { sCanvas.forEach((c) => paintBot(c, +c.dataset.skin, { team: previewTeam, clsId: S.loadout.cls })); loadThumbs(previewTeam, refreshThumbs); refreshThumbs(); };
  setTimeout(() => { try { P3.useRobotSource?.(renderer); } catch { /* optional */ } loadThumbs(previewTeam, refreshThumbs); loadThumbs(1 - previewTeam, () => {}); refreshThumbs(); }, 60);
  const paintTab = () => { classGrid.classList.toggle('hidden', loadoutTab !== 'class'); skinGrid.classList.toggle('hidden', loadoutTab !== 'skin'); faceWrap.classList.toggle('hidden', loadoutTab !== 'face'); };
  const mark = () => {
    cBtns.forEach((b, i) => { const on = i === S.loadout.cls; b.classList.toggle('sel', on); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
    sBtns.forEach((b, i) => { const on = i === S.loadout.skin; b.classList.toggle('sel', on); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
    fBtns.forEach((b, i) => { const on = i === S.loadout.fid; b.classList.toggle('sel', on); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
    teamBtn.classList.toggle('sel', S.loadout.fc < 0); colBtns.forEach((b) => b.classList.toggle('sel', +b.dataset.hex === S.loadout.fc));
    styBtns.forEach((b, i) => b.classList.toggle('sel', i === S.loadout.fs));
    ftools.classList.toggle('dim', false);
  };
  const update = () => {
    const c = classById(S.loadout.cls), s = skinById(S.loadout.skin);
    stage.style.setProperty('--c', c.color);
    cname.innerHTML = `<span class="gtile" style="--c:${c.color}">${glyph(c.id)}</span><div><b>${c.name}</b><small>${c.ability ? c.ability : 'No ability'}</small></div>`;
    cdesc.textContent = c.desc;
    const st = CLASS_STATS[c.id] || [3, 3, 3];
    statsBox.innerHTML = ['Attack', 'Control', 'Mobility'].map((n, i) => `<div class="stat"><span>${n}</span><i class="bar">${[0, 1, 2, 3, 4].map((k) => `<b class="${k < st[i] ? 'on' : ''}"></b>`).join('')}</i></div>`).join('');
    statsBox.style.setProperty('--c', c.color);
    pv?.set(lookSet());
    meta.innerHTML = (c.ability ? `<span class="mchip"><kbd>E</kbd>${c.ability}</span><span class="mchip">${c.cd} s cooldown</span>` : '<span class="mchip">Shorter dash cooldown</span>') + `<span class="mchip">${s.name} skin</span><span class="mchip">${faceById(S.loadout.fid).name} face</span>`;
  };
  paintTab(); mark(); update();
  let lw = 0, lh = 0;
  const tick = (now) => {
    if (!(pv ? cv3 : cv).isConnected) { try { pv?.dispose(); } catch { /* already gone */ } return; }
    if (pv) { if (cv3.clientWidth !== lw || cv3.clientHeight !== lh) { lw = cv3.clientWidth; lh = cv3.clientHeight; try { pv.resize(); } catch { /* ignore */ } } }
    else paintBot(cv, S.loadout.skin, { team: previewTeam, clsId: S.loadout.cls, t: now / 1000 });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  root.appendChild(p);
  setMenu(root, 'loadout');
}

function showPause() {
  screen = 'pause';
  const offline = isOffline();
  const root = el('div'); const p = el('section', 'panel narrow');
  p.appendChild(panelHead(offline ? 'Paused' : 'Menu', null, null));
  const s = client?.latest?.score || client?.score || [0, 0];
  const sc = el('div', 'miniscore', `<span class="a">${s[0]}</span><i>Cyan vs Magenta</i><span class="b">${s[1]}</span>`);
  p.append(sc, tx('p', 'psub center', offline ? 'The match is on hold.' : 'The match keeps running while this menu is open.'));
  const list = el('div', 'plist'); list.dataset.nav = 'v';
  const resume = button('Resume', 'primary lg', resumeMatch, 'resume'); resume.dataset.autofocus = '';
  list.append(resume, button('Settings', '', () => showSettings('pause'), 'settings'), button('Leave match', 'danger', showLeaveConfirm, 'leave'));
  p.appendChild(list);
  p.appendChild(el('p', 'fnote center hintrow', '<kbd>Esc</kbd> resume &nbsp; <kbd>M</kbd> mute'));
  root.appendChild(p);
  setMenu(root, 'pause', 'pause');
}

function showLeaveConfirm() {
  screen = 'leave';
  const root = el('div'); const p = el('section', 'panel narrow');
  p.append(panelHead('Leave match?', null, null), tx('p', 'psub center', isOffline() ? 'Your progress in this match will be lost.' : 'A bot will take your place.'));
  const list = el('div', 'plist'); list.dataset.nav = 'v';
  const stay = button('Stay in match', 'primary lg', showPause, 'stay'); stay.dataset.autofocus = '';
  list.append(stay, button('Leave', 'danger', leaveAll, 'confirm'));
  p.appendChild(list); root.appendChild(p);
  setMenu(root, 'leave', 'pause');
}

function openPause() {
  if (!inMatch || screen !== 'playing') return;
  paused = true; input.keys.clear();
  showPause();
}

function resumeMatch() {
  paused = false; screen = 'playing'; input.keys.clear();
  if (isOffline()) { const n = performance.now(); transport.last = n; client.last = n; }
  setMenu(null);
}

let resultsDispose = null, resultsBack = null;
const killResults = () => { if (resultsDispose) { try { resultsDispose(); } catch { /* ignore */ } resultsDispose = null; } resultsBack = null; $('stage').style.transform = ''; };

function showResults() {
  killResults();
  screen = 'results'; paused = false; hud(false);
  let [a, b] = client.score;
  const dsc = isDisc(matchMode);
  if (!dsc) { // the last snapshot can lag the final round win
    a = Math.max(a, stats.rounds.filter((r) => r.winner === 0).length); b = Math.max(b, stats.rounds.filter((r) => r.winner === 1).length);
  }
  const w = lastWinner === 0 || lastWinner === 1 ? lastWinner : a === b ? 2 : a > b ? 0 : 1;
  stats.finish(w);
  const n0 = client.meta.filter((m) => m.team === 0).length, n1 = client.meta.filter((m) => m.team === 1).length;
  const built = buildResults({
    el, tx, st: stats, meta: client.meta, you: client.you, score: [a, b], reduced: S.reduced,
    mapName: client.map ? client.map.name : '', modeName: modeByKey(matchMode).name,
    sizeText: `${n0}v${n1}  |  ${modeByKey(matchMode).league ? '6:00 + golden goal' : `First to ${client.winRounds}${dsc ? ' pts' : ''}`}`,
    glyph, tierName: (t) => (TIERS[t] ? TIERS[t].name : ''),
    avatar: (c, s, t, size) => avatarThumb(c, s, t, size),
    createPreview: typeof renderer?.createPreview === 'function' ? (cv) => renderer.createPreview(cv) : null,
    onTab: () => {},
  });
  const row = el('div', 'rrow');
  if (isOffline()) {
    const again = button('Play again', 'primary lg', startSolo, 'again'); again.dataset.autofocus = '';
    row.append(again, button('Change setup', '', () => { leaveTransport(); toIdle(); showSetup('quick'); }, 'setup'), button('Main menu', 'ghost', leaveAll, 'menu'));
  } else {
    const ready = !!lobby && !lobby.playing;
    const back = button(ready ? 'Back to room' : 'Returning to room...', 'primary lg', () => { toIdle(); showLobby(); }, 'room');
    back.disabled = !ready; back.dataset.autofocus = ''; resultsBack = back;
    row.append(back, button('Leave room', 'ghost', leaveAll, 'menu'));
  }
  built.footer.appendChild(row);
  const root = el('div'); const p = el('section', 'panel rpanel'); p.appendChild(built.node); root.appendChild(p);
  setMenu(root, 'results', 'results');
  resultsDispose = built.dispose; // setMenu runs killResults for other screens only
}

// ---------- connection flow ----------
function bindTransport(t) {
  transport = t;
  client = new GameClient(t, input);
  client.screenToField = (x, y) => renderer?.screenToField?.(x, y);
  t.onSnap = (s) => client.onSnap(s);
  t.onJSON = onJSON;
}

function toIdle() {
  inMatch = false; paused = false; hud(false);
  idleArena((lobby && !isOffline() && transport ? lobby.cfg : S.cfg).mapId);
}

function matchFinished() {
  paused = false;
  const shown = screen === 'results';
  inMatch = false;
  if (shown) { idleArena(S.cfg.mapId); return; }
  const wait = matchEndAt + 4600 - performance.now();
  if (wait > 0 && wait < 4600) setTimeout(() => { if (screen !== 'results' && !inMatch) showResults(); }, wait);
  else { hud(false); showResults(); }
  idleArena(S.cfg.mapId);
}

function onJSON(m) {
  if (m.t === 'lobby') {
    if (m.local) { if (inMatch) matchFinished(); return; }
    lobby = m; lobby.me = transport.myId;
    if (screen === 'loadout' && !inMatch && !pendingQuick && !m.playing) return;
    if (pendingQuick) return;
    if (!m.playing && inMatch) { matchFinished(); return; }
    if (screen === 'results') { if (resultsBack && lobby && !lobby.playing) { resultsBack.disabled = false; resultsBack.textContent = 'Back to room'; } return; }
    if (!inMatch) showLobby();
  } else if (m.t === 'match') {
    pendingQuick = false;
    startMatch(m);
  } else if (m.t === 'error') toast(m.msg);
}

function startMatch(m) {
  audio.init(); audio.unlock?.(); applyVolumes();
  clearTimeout(previewTimer);
  client.onMatch(m);
  matchMode = modeByKey(m.mode || (isOffline() ? S.cfg.mode : lobby?.cfg?.mode)).key;
  renderer.setMap(client.map, client.meta, client.you);
  renderer.resetCrowdMood();
  applyFx();
  inMatch = true; paused = false; screen = 'playing'; lastWinner = -1; setMenu(null); hud(true);
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  $('feed').innerHTML = '';
  $('round').textContent = discNow() ? 'FIRST TO ' + client.winRounds : 'ROUND 1';
  document.body.classList.toggle('disc-play', discNow()); $('hud').classList.toggle('disc', discNow());
  setMusic(discNow() ? 'disc' : 'laser'); windWas = []; creaseWas = false;
  $('chargebar').classList.remove('show'); lastRound = '';
  showDiscHint();
  dashMax = 0; warpUntil = 0; lastMut = -1; clearTimeout(mutTimer); stats.reset(client.meta, client.map, matchMode); pendingPts = null; $('rcard').className = '';
  $('mutcard').className = ''; $('mutchip').className = ''; $('fxchips').replaceChildren(); $('fxchips').dataset.key = '';
  buildPips(); buildRoster(); buildAbility();
}

function startSolo() {
  audio.init(); audio.unlock?.();
  leaveTransport();
  bindTransport(new LocalTransport());
  transport.send({ t: 'quick', name: myName(), cfg: S.cfg, loadout: S.loadout });
}

async function goOnline(kind, code) {
  if (connecting) return;
  audio.init(); audio.unlock?.();
  leaveTransport();
  connecting = true; toast('Connecting...');
  const t = new WsTransport(`ws://${location.host || 'localhost:8080'}`);
  try { await t.connect(); } catch { connecting = false; toast('Could not reach the online server.'); return; }
  connecting = false; $('toast').classList.remove('show');
  bindTransport(t);
  pendingQuick = kind === 'quick';
  t.onClose = () => { toast('Disconnected from the server.'); leaveAll(); };
  if (kind === 'join') t.send({ t: 'join', name: myName(), code, loadout: S.loadout });
  else t.send({ t: kind, name: myName(), cfg: S.cfg, loadout: S.loadout });
}

function leaveTransport() { if (transport) { transport.onClose = null; transport.close(); transport = null; } timers.forEach(clearTimeout); timers = []; pendingQuick = false; }
function leaveAll() {
  leaveTransport(); inMatch = false; paused = false; lobby = null; hud(false);
  idleArena(S.cfg.mapId);
  showTitle();
}
function hud(on) { $('hud').classList.toggle('hidden', !on); if (!on) { $('rcard').className = ''; audio.siren?.(false); audio.setTension?.(0); windWas = []; creaseWas = false; if (screen !== 'pause' && screen !== 'settings') setMusic('menu'); if (jetWas) { jetWas = false; audio.setJet?.(false, 0); } $('stunfx').classList.remove('on'); document.body.classList.remove('disc-play'); $('dischint').classList.remove('show'); } }
const discNow = () => isDisc(matchMode);
function applyStats() { $('hud').classList.toggle('nostats', !S.stats); }
function applyFx() { if (renderer) renderer.settings = { shake: S.shake, reduced: S.reduced }; haptics.scale = S.reduced ? 0.6 : 1; }

function buildPips() {
  for (const id of ['pipsA', 'pipsB']) { const p = $(id); p.innerHTML = ''; for (let i = 0; i < client.winRounds; i++) p.appendChild(el('span', 'pip')); }
}

const metaCls = (i) => {
  const m = client.meta[i];
  return m && Number.isInteger(m.cls) ? m.cls : i === client.you ? S.loadout.cls : 0;
};

function buildRoster() {
  const boxes = [$('rosterA'), $('rosterB')];
  boxes.forEach((b) => { b.innerHTML = ''; });
  rosterEls = []; rosterState = [];
  client.meta.forEach((m, i) => {
    const c = classById(metaCls(i));
    const s = el('span', 'rp' + (i === client.you ? ' you' : ''));
    const skin = Number.isInteger(m.skin) ? m.skin : i === client.you ? S.loadout.skin : 0;
    s.append(avatarThumb(c.id, { ...(i === client.you && !Number.isInteger(m.skin) ? S.loadout : m), skin }, m.team ? 1 : 0, 64, glyph(c.id)), el('i', 'cg', glyph(c.id)));
    s.title = `${m.name}${i === client.you ? ' (you)' : ''}, ${c.name}, ${skinById(skin).name}`;
    boxes[m.team ? 1 : 0].appendChild(s); rosterEls[i] = s;
  });
  const mine = client.you >= 0 && client.meta[client.you] ? client.meta[client.you].team : -1;
  document.querySelector('#scorebar .team.a').classList.toggle('mine', mine === 0);
  document.querySelector('#scorebar .team.b').classList.toggle('mine', mine === 1);
}

// Ability button next to the dash meter. Runner has no ability, so only the class name shows.
function buildAbility() {
  const box = $('abil');
  if (client.you < 0) { box.classList.add('hidden'); return; }
  const c = classById(metaCls(client.you));
  const name = abilityName(c.id);
  box.classList.remove('hidden', 'noab');
  box.classList.toggle('noab', !name);
  box.style.setProperty('--c', c.color);
  $('abglyph').innerHTML = glyph(c.id);
  $('abclass').textContent = c.name;
  $('abname').textContent = name || 'Fast dash';
  box.dataset.cd = (discNow() && c.id === 0 ? DISC.STEAL_CD : c.cd) || 0;
  const jet = discNow() && JET_CLASSES.has(c.id);
  $('dashbar').classList.toggle('jet', jet); $('dashbar').dataset.jet = jet ? '1' : '';
  $('dashbar').querySelector('span').textContent = jet ? 'JET' : 'DASH';
}
const JET_CLASSES = new Set([2, 4, 5]);
let jetWas = false, jetPanT = 0, pendingPts = null, batchBlind = false, windWas = [], creaseWas = false, creaseT = 0, musicMode = '';
const setMusic = (m) => { if (m !== musicMode) { musicMode = m; try { audio.setMusicMode?.(m); } catch { /* audio not started yet */ } } };

function abilityName(clsId) {
  const c = classById(clsId);
  return discNow() && c.id === 0 ? 'Steal' : c.ability;
}

// ---------- input ----------
const STEP_KEYS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

function onEscape() {
  switch (screen) {
    case 'playing': openPause(); break;
    case 'pause': resumeMatch(); break;
    case 'leave': showPause(); break;
    case 'settings': settingsBack(); break;
    case 'loadout': loadoutBack(); break;
    case 'how': case 'online': showTitle(); break;
    case 'setup': setupBack(); break;
    case 'lobby': break;
    default: break;
  }
}

// Captured first so menu keys never leak into game input (and Esc always opens the menu in a match).
addEventListener('keydown', (e) => {
  if (e.code === 'Escape') { if (!e.repeat) onEscape(); e.preventDefault(); e.stopPropagation(); return; }
  if ($('menu').classList.contains('hidden')) return;
  const t = e.target;
  if (t.tagName === 'INPUT' && t.type !== 'range') {
    if (e.code === 'Enter' || e.code === 'NumpadEnter') t._onEnter?.();
    e.stopPropagation(); return;
  }
  const d = STEP_KEYS[e.code];
  if (d && t.closest) {
    const sg = t.matches('.opt') ? t.closest('.seg') : null, ar = t.closest('.arena'), gr = t.matches('[role=radio]') ? t.closest('[data-grid]') : null;
    const list = t.closest('[data-nav]');
    if (sg) {
      const opts = [...sg.querySelectorAll('.opt')], i = opts.indexOf(t), n = opts[Math.max(0, Math.min(opts.length - 1, i + d))];
      if (n && n !== t) { n.click(); n.focus({ preventScroll: true }); }
      e.preventDefault();
    } else if (gr) {
      const items = [...gr.querySelectorAll('[role=radio]')], i = items.indexOf(t);
      const cols = Math.max(1, items.filter((x) => x.offsetTop === items[0].offsetTop).length);
      const step = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : e.code === 'ArrowDown' ? cols : -cols;
      const n = items[i + step];
      if (n) { n.click(); n.focus({ preventScroll: true }); }
      e.preventDefault();
    } else if (ar && ar._step && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { ar._step(d); e.preventDefault(); }
    else if (list && (e.code === 'ArrowUp' || e.code === 'ArrowDown' || t.closest('.tpair'))) {
      const items = [...list.querySelectorAll('button:not(:disabled)')], i = items.indexOf(t);
      if (i >= 0) { items[(i + d + items.length) % items.length].focus({ preventScroll: true }); e.preventDefault(); }
    } else if (t.type === 'range') return e.stopPropagation();
  }
  e.stopPropagation();
}, true);

addEventListener('keydown', (e) => {
  if (e.code !== 'KeyM' || e.repeat || !inMatch || e.target.tagName === 'INPUT') return;
  setMuted(!S.muted); toast(S.muted ? 'Sound muted. Press M to unmute.' : 'Sound on');
});
// F3: frame-budget readout (frame-time tail, hitches, draw calls, triangles). Also on with ?perf=1.
let perfView = new URLSearchParams(location.search).get('perf') === '1';
addEventListener('keydown', (e) => {
  if (e.code !== 'F3' || e.repeat) return;
  e.preventDefault(); perfView = !perfView; lastStatus = 0; if (!S.stats) { S.stats = true; applyStats(); }
  toast(perfView ? 'Frame-budget readout on (F3)' : 'Frame-budget readout off');
});
document.addEventListener('visibilitychange', () => { if (document.hidden && isOffline()) openPause(); });
$('menu').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !b.disabled) audio.init(); });
$('menubtn').addEventListener('click', openPause);

// ---------- game loop ----------
function feedLine(idx, text) {
  const meta = client.meta[idx]; if (!meta) return;
  const f = el('div', 'feed');
  const n = tx('span', 'fn', idx === client.you ? 'You' : meta.name); n.style.color = meta.team ? CSS.b : CSS.a;
  f.append(n, document.createTextNode(' ' + text.replace('%', idx === client.you ? 'were' : 'was')));
  const feed = $('feed'); feed.appendChild(f);
  setTimeout(() => f.remove(), 4000);
  while (feed.children.length > 5) feed.firstChild.remove();
}

function showMutator(id) {
  const m = mutatorById(id);
  if (!id || !m.desc) return;
  const c = $('mutcard');
  c.style.setProperty('--c', m.color);
  c.innerHTML = `<small>Rule twist</small><b>${m.name}</b><p>${m.desc}</p>`;
  c.className = ''; void c.offsetWidth; c.className = 'show';
  clearTimeout(mutTimer); mutTimer = setTimeout(() => { c.className = ''; }, 4600);
}

const POWER_COLOR = { 0: '#5ee7ff', 1: '#7dffa8', 2: '#ff9bf5', 8: '#8fb4ff', 9: '#ffffff', 10: '#ffb347', 11: '#ffe14a', 12: '#ff6a6a', 13: '#b684ff', 14: '#8ff0ff' };

function feedPower(idx, kind) {
  const meta = client.meta[idx]; if (!meta) return;
  const f = el('div', 'feed');
  const n = tx('span', 'fn', idx === client.you ? 'You' : meta.name); n.style.color = meta.team ? CSS.b : CSS.a;
  const p = el('span', 'fp', `<span class="pi">${picon(kind)}</span>${POWER_NAMES[kind]}`); p.style.setProperty('--c', POWER_COLOR[kind] || '#fff');
  f.append(n, document.createTextNode(' grabbed '), p);
  const feed = $('feed'); feed.appendChild(f);
  setTimeout(() => f.remove(), 4000);
  while (feed.children.length > 5) feed.firstChild.remove();
}

const panOf = (e) => (((e.x ?? 800) / (client.map?.w || 1600)) * 2 - 1) * 0.7;
const nameOf = (i) => (i === client.you ? 'You' : client.meta[i] ? client.meta[i].name : 'Someone');
const colOf = (i) => (client.meta[i] && client.meta[i].team ? CSS.b : CSS.a);

// A feed line made of [text, color?] parts.
function feedParts(parts) {
  const f = el('div', 'feed');
  for (const [t, c] of parts) { if (c) { const n = tx('span', 'fn', t); n.style.color = c; f.appendChild(n); } else f.appendChild(document.createTextNode(t)); }
  const feed = $('feed'); feed.appendChild(f);
  setTimeout(() => f.remove(), 4000);
  while (feed.children.length > 5) feed.firstChild.remove();
}

function updateFxChips(s) {
  const fx = s.fx | 0, fx2 = s.fx2 | 0, myTeam = client.you >= 0 && client.meta[client.you] ? client.meta[client.you].team : -1;
  const chips = [];
  if (discNow()) {
    const d = s.disc;
    if (d) {
      if (d.owner >= 0 && client.meta[d.owner]) chips.push([`${d.owner === client.you ? 'You have' : client.meta[d.owner].name + ' has'} the disc`, colOf(d.owner)]);
      else chips.push(['Loose disc', '#ffffff']);
      if (d.hold > DISC.HOLD_WARN) chips.push(['Disc overheating', '#ff6a2a', true, 'pulse']);
    }
    const me0 = pl0(s);
    if (me0 && me0.crease) chips.push(['Crease: slowed', '#ffb347', true]);
  } else {
    if ((fx & FX.WRAP) && (s.mut | 0) !== 8) chips.push(['WRAP', '#7dff9a']);
    if (fx & FX.FREEZE) chips.push(['Lasers paused', '#ffffff']);
    if (fx & FX.SLOW) chips.push(['Lasers slowed', '#8fb4ff']);
    if (fx & FX.DIVIDE) chips.push(['Divided', '#ffb347']);
    if ((fx & FX.LOCK) || fx2) {
      if (myTeam >= 0 && (fx2 >> myTeam) & 1) chips.push(['Lockdown: you cannot wrap', '#ff6a6a', true]);
      else if (fx2) chips.push(['Lockdown: enemy cannot wrap', '#7dff9a']);
      else chips.push(['Lockdown', '#ff6a6a']);
    }
  }
  const key = chips.map((c) => c[0]).join('|');
  const box = $('fxchips');
  if (box.dataset.key === key) return;
  box.dataset.key = key; box.replaceChildren();
  for (const [t, c, bad, extra] of chips) { const d = el('div', 'fxc' + (bad ? ' bad' : '') + (extra ? ' ' + extra : ''), '<i></i>'); d.append(t); d.style.setProperty('--c', c); box.appendChild(d); }
}

const ABILITY_SFX = { 1: 'bash', 2: 'phase', 3: 'pulse', 5: 'hack', 6: 'slash' };

function showDiscHint() {
  const h = $('dischint'); clearTimeout(hintTimer); h.classList.remove('show');
  if (!discNow()) return;
  let seen = false; try { seen = localStorage.getItem('ll-disc-hint') === '1'; } catch { /* storage unavailable */ }
  if (seen) return;
  h.classList.add('show');
  hintTimer = setTimeout(hideDiscHint, 9000);
}
function hideDiscHint() {
  $('dischint').classList.remove('show'); clearTimeout(hintTimer);
  try { localStorage.setItem('ll-disc-hint', '1'); } catch { /* storage unavailable */ }
}
$('dischint').querySelector('.x').onclick = hideDiscHint;
$('stage').addEventListener('contextmenu', (e) => { if (inMatch) e.preventDefault(); });
const evIs = (e, k) => EV[k] !== undefined && e.type === EV[k];

// Events added with the classes update. Guarded so older sims keep working.
function handleExtraEvent(e, now) {
  if (evIs(e, 'REVIVE')) { feedLine(e.a, '% revived'); audio.revive ? audio.revive() : audio.pickup(); audio.crowdReact?.('revive', client.meta[e.a] ? client.meta[e.a].team : -1, 0.6); } else if (evIs(e, 'ABILITY')) {
    const k = ABILITY_SFX[e.b]; if (k) audio[k]?.();
  } else if (evIs(e, 'STUN')) { if (discNow() && e.b === 9) { feedLine(e.a, 'missed a stun'); } else { audio.stun?.(); if (!(discNow() && e.b === 4)) feedLine(e.a, '% stunned'); } } else if (evIs(e, 'MUTATOR')) { audio.mutator?.(e.a); showMutator(e.a); } else if (evIs(e, 'SURGE')) {
    audio.surge?.(e.a); if (e.a === 1) banner('SURGE', '#ffe14a'); else if (e.a === 2) audio.crowdReact?.('surge', -1, 0.6);
  } else if (evIs(e, 'HACK')) { if (client.meta[e.a]) feedLine(e.a, 'hacked a laser'); } else if (evIs(e, 'STRIKE')) {
    if (e.a === 0) audio.strikeWarn?.(); else { audio.strikeBoom?.(); audio.crowdReact?.('strike', -1, 0.8); }
  } else if (evIs(e, 'WRAP')) { audio.wrap?.(panOf(e)); } else if (evIs(e, 'DSTUN')) { audio.discStun?.(e.b, panOf(e), batchBlind); } else if (evIs(e, 'POINTS')) { pendingPts = { team: e.a, pts: e.b }; audio.discPoints?.(e.b, e.a, panOf(e)); } else if (evIs(e, 'GOAL')) {
    const c = e.a ? CSS.b : CSS.a, pt = pendingPts && pendingPts.team === e.a ? pendingPts.pts : 0; pendingPts = null;
    if (e.b < 255 && client.meta[e.b]) { /* stats are tracked in results.js */ }
    const who = e.b < 255 && client.meta[e.b] ? (e.b === client.you ? 'You scored' : client.meta[e.b].name + ' scored') : TEAM[e.a] + ' scored';
    if (pt === 3) banner('LONG SHOT +3', '#ffd34a', true, who);
    else banner(pt ? 'GOAL +' + pt : 'GOAL!', c, true, who);
    feedParts((e.b < 255 && client.meta[e.b] ? [[nameOf(e.b), colOf(e.b)], [' scored']] : [[TEAM[e.a], c], [' scored']]).concat(pt ? [[' +' + pt, pt === 3 ? '#ffd34a' : null]] : []));
    if (audio.discPoints) audio.discGoal?.(e.a, panOf(e), true); else audio.discGoal?.(e.a, panOf(e));
    if (pt === 3) audio.crowdReact?.('roundWin', e.a, 1);
    showRoundCard('disc');
  } else if (evIs(e, 'STEAL')) {
    feedParts([[nameOf(e.a), colOf(e.a)], [' stole it from '], [nameOf(e.b), colOf(e.b)]]); audio.discSteal?.(panOf(e));
  } else if (evIs(e, 'THROW')) { audio.discThrow?.(Math.min(1, e.b / 190), panOf(e)); } else if (evIs(e, 'CATCH')) { audio.discCatch?.(e.b, panOf(e)); } else if (evIs(e, 'BOUNCE')) { audio.discBounce?.(e.a, e.b / 255, panOf(e)); } else if (evIs(e, 'WARP')) {
    if (e.b === 1) { audio.warpPlace?.(); if (e.a === client.you) warpUntil = now + ABILITY.WARP_WINDOW * 1000; } else if (e.b === 2) { audio.warpGo?.(); if (e.a === client.you) warpUntil = 0; }
  }
}

const countTick = (i) => (audio.countdownTick ? audio.countdownTick(i) : audio.beep(false));

const stats = new MatchStats();
let rcTimer = 0;

// Compact card shown between rounds (laser) and after each goal (disc). Auto-hides before the next countdown ends.
function showRoundCard(kind) {
  const box = $('rcard'); if (!box) return;
  const s = client.latest, name = (i) => (i === client.you ? 'You' : client.meta[i] ? client.meta[i].name : '?');
  let team = 2, title = '', kicker = '', lines = [], pid = -1, round = 1;
  if (kind === 'disc') {
    const g = stats.lastGoal; if (!g) return;
    team = g.team; pid = g.scorer; kicker = g.pts === 3 ? 'Long shot' : 'Goal';
    title = `${g.pts === 3 ? 'LONG SHOT' : 'GOAL'} +${g.pts}`;
    lines.push(`${g.scorer >= 0 ? name(g.scorer) : TEAM[g.team]} scored${g.assist >= 0 ? ', assist ' + name(g.assist) : ''}`);
    const tp = Math.max(1, stats.poss[0] + stats.poss[1]);
    lines.push(`Disc time: Cyan ${Math.round((stats.poss[0] / tp) * 100)}% | Magenta ${Math.round((stats.poss[1] / tp) * 100)}%`);
  } else {
    const r = stats.lastRound; if (!r) return;
    team = r.winner; round = r.n; pid = r.clutchId >= 0 ? r.clutchId : r.lastId;
    kicker = `Round ${r.n}`; title = r.winner > 1 ? 'DRAW' : `${TEAM[r.winner].toUpperCase()} WINS THE ROUND`;
    if (r.clutchId >= 0) lines.push(`Last alive: ${name(r.clutchId)} after ${Math.round(r.dur)} s`);
    else lines.push(`${Math.round(r.dur)} s | ${r.how}`);
    if (r.caps[0] + r.caps[1] > 0) lines.push(`Nodes: Cyan ${r.caps[0]} | Magenta ${r.caps[1]}`);
  }
  const m = client.meta[pid];
  const avatar = m ? avatarThumb(m.cls ?? 0, m, m.team, 192) : null;
  const card = buildRoundCard({ el, tx, st: stats, kind, team, title, kicker, lines, avatar, score: s ? s.score : [0, 0], round, reduced: S.reduced });
  box.replaceChildren(card); box.className = ''; void box.offsetWidth; box.className = 'show';
  clearTimeout(rcTimer); rcTimer = setTimeout(() => { box.className = ''; }, 4600);
}

function rumbleFor(e) {
  const me = client.you; if (me < 0) return;
  const mineTeam = client.meta[me]?.team;
  switch (e.type) {
    case EV.KILL: if (e.a === me) haptics.play('kill'); break;
    case EV.DASH: if (e.a === me) haptics.play('dash'); break;
    case EV.SHIELD: if (e.a === me) haptics.play('shield'); break;
    case EV.ABILITY: if (e.a === me) haptics.play('ability'); break;
    case EV.STUN: if (e.a === me) haptics.play(e.b === 9 ? 'whiff' : 'stun'); break;
    case EV.CATCH: if (e.a === me) haptics.play('catch'); break;
    case EV.THROW: if (e.a === me) haptics.play('dash', 1.4); break;
    case EV.STEAL: if (e.a === me) haptics.play('steal'); else if (e.b === me) haptics.play('stolen'); break;
    case EV.GOAL: haptics.play(e.a === mineTeam ? 'roundWin' : 'goalAgainst'); break;
    case EV.ROUND_END: if (e.a < 2 && !discNow()) haptics.play(e.a === mineTeam ? 'roundWin' : 'roundLose'); break;
    default: break;
  }
}

function handleEvents(now) {
  const batch = client.drainEvents();
  batchBlind = EV.STUN !== undefined && batch.some((x) => x.type === EV.STUN && x.b === 8);
  stats.onEvents(batch, client.latest);
  for (const e of batch) {
    renderer.handle(e, client);
    rumbleFor(e);
    switch (e.type) {
      case EV.COUNT:
        banner(discNow() ? 'KICKOFF' : 'ROUND ' + e.a, '#9db0ff'); if (!discNow()) $('round').textContent = 'ROUND ' + e.a; countTick(0); audio.siren?.(false); warpUntil = 0;
        for (const [i, n] of [[1, '3'], [2, '2'], [3, '1']]) timers.push(setTimeout(() => { if (inMatch && !paused) { banner(n, '#ffe14a'); countTick(i); } }, i * 800 - 200));
        break;
      case EV.ROUND_START: banner('GO!', '#ffffff'); audio.beep(true); break;
      case EV.KILL:
        audio.kill(e.a === client.you); audio.roar?.(0.4);
        audio.crowdReact?.('kill', client.meta[e.a] ? client.meta[e.a].team : -1, e.a === client.you ? 1 : 0.6);
        feedLine(e.a, '% zapped');
        break;
      case EV.SHIELD: audio.shield(); break;
      case EV.CAPTURE: { const own = client.you >= 0 && client.meta[client.you].team === e.b; if (audio.nodeCapture) audio.nodeCapture(own); else audio.capture(own); audio.crowdReact?.('node', e.b, 0.6); break; }
      case EV.PICKUP:
        if (e.b >= 8 && audio.powerup) audio.powerup(e.b, panOf(e)); else audio.pickup();
        if (POWER_NAMES[e.b] && client.meta[e.a]) feedPower(e.a, e.b);
        break;
      case EV.DASH: if (e.a === client.you) audio.dash(); break;
      case EV.PRISM: audio.prism(); banner('PRISM!', '#ffffff'); break;
      case EV.OVERTIME:
        if (discNow()) { if (modeByKey(matchMode).league) { audio.overtime(); audio.siren?.(true); audio.crowdReact?.('suddenDeath', -1, 0.8); banner('GOLDEN GOAL', '#ffe14a'); } break; }
        audio.overtime(); audio.siren?.(true); audio.crowdReact?.('suddenDeath', -1, 0.8); banner('SUDDEN DEATH', '#ff6a2a'); break;
      case EV.NODE: audio.nodeSpawn ? audio.nodeSpawn() : audio.click(); break;
      case EV.ROUND_END: case EV.MATCH_END: {
        const w = e.a, mine = client.you >= 0 ? client.meta[client.you].team : -1;
        audio.siren?.(false);
        if (!discNow() || e.type === EV.MATCH_END) banner(w > 1 ? 'DRAW' : (w ? 'MAGENTA' : 'CYAN') + (e.type === EV.MATCH_END ? ' WINS THE MATCH' : ' SCORES'), w > 1 ? '#fff' : w ? '#ff3df0' : '#39e6ff', true);
        if (w < 2) {
          if (!discNow() || e.type === EV.MATCH_END) (mine === w ? audio.win() : audio.lose());
          audio.crowdReact?.(e.type === EV.MATCH_END ? 'matchWin' : 'roundWin', w, 1);
          audio.crowdReact?.('roundLose', 1 - w, 0.6);
        } else audio.click();
        if (e.type === EV.MATCH_END) {
          lastWinner = w; matchEndAt = performance.now();
          timers.push(setTimeout(() => { if (inMatch && screen === 'playing') showResults(); }, 4600));
        } else if (!discNow()) showRoundCard('laser');
        break;
      }
      case EV.DROP: if (e.b === 2 && client.meta[e.a]) feedLine(e.a, '% ran out the clock'); break;
      default: handleExtraEvent(e, now); break;
    }
  }
}

const pl0 = (s) => (client.you >= 0 ? s.players[client.you] : null);

function updateHud(now) {
  const s = client.latest; if (!s) return;
  document.querySelectorAll('#pipsA .pip').forEach((p, i) => p.classList.toggle('on', i < s.score[0]));
  document.querySelectorAll('#pipsB .pip').forEach((p, i) => p.classList.toggle('on', i < s.score[1]));
  const tEl = $('time');
  if (discNow()) {
    tEl.textContent = `${s.score[0]} - ${s.score[1]}`;
    const league = !!modeByKey(matchMode).league, ds = s.disc;
    tEl.classList.toggle('ot', league && !!(ds && ds.golden));
    const fmt = (sec) => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');
    const rl = s.phase === PHASE.COUNT ? 'KICKOFF' : league ? (ds && ds.golden ? 'GOLDEN GOAL' : fmt(ds ? ds.left : 0)) : 'FIRST TO ' + client.winRounds;
    $('clock').classList.toggle('league', league);
    if (rl !== lastRound) { lastRound = rl; $('round').textContent = rl; }
    const tc = $('tclock'), live = league && ds && s.phase === PHASE.ROUND && ds.tcTeam >= 0;
    tc.classList.toggle('show', !!live);
    if (live) {
      const left = Math.max(0, DISC.TEAM_CLOCK - ds.tc);
      tc.style.setProperty('--c', ds.tcTeam === 0 ? '#39e6ff' : '#ff3df0');
      $('tcnum').textContent = String(Math.ceil(left));
      $('tcfill').style.transform = `scaleX(${(left / DISC.TEAM_CLOCK).toFixed(3)})`;
      tc.classList.toggle('low', left < 5);
    }
    const ch = pl0(s);
    const cg = ch ? Math.max(0, Math.min(1, ch.charge || 0)) : 0;
    $('chargebar').classList.toggle('show', cg > 0.02); $('chargebar').classList.toggle('shot', cg > 0.25);
    $('chargefill').style.width = (cg * 100).toFixed(0) + '%';
  } else {
    const ot0 = otTicks(s);
    const left = Math.max(0, (ot0 - s.roundTicks) / TICK);
    const ot = s.phase === PHASE.ROUND && s.roundTicks >= ot0;
    tEl.textContent = ot ? 'SUDDEN DEATH' : s.phase === PHASE.COUNT ? '0:' + String(Math.round(ot0 / TICK)).padStart(2, '0') : Math.floor(left / 60) + ':' + String(Math.floor(left % 60)).padStart(2, '0');
    tEl.classList.toggle('ot', ot);
  }
  for (let i = 0; i < rosterEls.length; i++) {
    const alive = !!(s.players[i] && s.players[i].alive);
    if (rosterState[i] !== alive) { rosterState[i] = alive; rosterEls[i].classList.toggle('dead', !alive); }
  }
  const me = client.me, pl = client.you >= 0 ? s.players[client.you] : null;
  if (me && client.you >= 0) {
    if ($('dashbar').dataset.jet) {
      const fu = Math.max(0, Math.min(1, pl && pl.fuel != null ? pl.fuel : 1));
      $('dashfill').style.width = (fu * 100).toFixed(0) + '%'; $('dashfill').classList.toggle('cd', fu < 0.12);
      $('dashbar').classList.toggle('ready', fu >= 0.12); $('dashbar').classList.toggle('jetting', !!(pl && pl.jetting));
    } else {
      dashMax = Math.max(dashMax, me.dashCd);
      const f = me.dashCd > 0 ? 1 - me.dashCd / (dashMax || DASH_CD) : 1;
      $('dashfill').style.width = (f * 100).toFixed(0) + '%'; $('dashfill').classList.toggle('cd', me.dashCd > 0);
      $('dashbar').classList.toggle('ready', me.dashCd <= 0); $('dashbar').classList.remove('jetting');
    }
  }
  if (discNow()) {
    const sc = pl && pl.stCd > 0 ? pl.stCd : 0;
    $('starc').style.strokeDashoffset = String(100 - (sc > 0 ? Math.max(0, Math.min(1, 1 - sc / DISC.STUN_CD)) : 1) * 100);
    $('sttime').textContent = sc > 0.05 ? String(Math.ceil(sc)) : '';
    const wind = !!(pl && pl.winding), imm = !!(pl && pl.immune);
    $('stchip').classList.toggle('cd', sc > 0.05); $('stchip').classList.toggle('wind', wind); $('stchip').classList.toggle('imm', imm);
    const stl = wind ? 'Winding up' : imm ? 'Immune' : 'Right mouse';
    if ($('stsub').textContent !== stl) $('stsub').textContent = stl;
    const jt = !!(pl && pl.jetting && pl.alive !== false);
    const mw = client.map?.w || 1800;
    s.players.forEach((q, i) => { const w = !!q.winding; if (w && !windWas[i]) audio.discStunWind?.(((q.x / mw) * 2 - 1) * 0.7); windWas[i] = w; });
    const cr = !!(pl && pl.crease);
    if (cr && !creaseWas && now - creaseT > 2000) { creaseT = now; audio.discCrease?.((((pl.x ?? mw / 2) / mw) * 2 - 1) * 0.7); }
    creaseWas = cr;
    if (jt !== jetWas || (jt && now - jetPanT > 250)) {
      jetWas = jt; jetPanT = now;
      const sp = client.selfPos?.();
      audio.setJet?.(jt, sp ? ((sp.x / (client.map?.w || 1800)) * 2 - 1) * 0.7 : 0);
    }
  }
  updateAbility(pl, now);
  $('stunfx').classList.toggle('on', !!(pl && pl.alive && pl.stunned));
  const mid = s.mut | 0;
  if (mid !== lastMut) {
    lastMut = mid;
    const m = mutatorById(mid), chip = $('mutchip');
    chip.style.setProperty('--c', m.color); chip.innerHTML = mid ? `<span class="pi">${micon(mid)}</span>${m.name}` : ''; chip.classList.toggle('show', !!mid);
  }
  const fx = s.fx | 0;
  $('mutchip').classList.toggle('warn', !!(fx & FX.SURGE_WARN)); $('mutchip').classList.toggle('hot', !!(fx & FX.SURGE_ON));
  updateFxChips(s);
  if (S.stats && now - lastStatus > 500) {
    lastStatus = now;
    const ping = transport instanceof WsTransport ? Math.round(transport.rtt) + ' ms ping' : 'Offline';
    const pf = perfView ? renderer.perf() : null;
    $('status').textContent = pf
      ? `${ping}   ${pf.p50.toFixed(1)} / ${pf.p95.toFixed(1)} / ${pf.worst.toFixed(0)} ms (p50/p95/worst)   ${pf.hitches} hitches   ${pf.calls} calls   ${(pf.tris / 1000).toFixed(0)}k tris   ${['Low', 'Medium', 'High'][pf.q] || ''} x${pf.rs.toFixed(1)}`
      : `${ping}   ${Math.round(1000 / Math.max(1, renderer.frameAvg))} fps   ${['Low', 'Medium', 'High'][renderer.quality] || ''}`;
  }
}

function updateAbility(pl, now) {
  const box = $('abil');
  if (box.classList.contains('hidden') || box.classList.contains('noab')) return;
  const cd = +box.dataset.cd || 1, left = pl && pl.abCd > 0 ? pl.abCd : 0;
  const warp = warpUntil > now, active = warp || !!(pl && pl.ghost);
  $('abarc').style.strokeDashoffset = String(100 - (left > 0 ? Math.max(0, Math.min(1, 1 - left / cd)) : 1) * 100);
  $('abtime').textContent = left > 0.05 ? String(Math.ceil(left)) : '';
  box.classList.toggle('ready', left <= 0.05);
  box.classList.toggle('active', active);
  const label = warp ? 'Return' : abilityName(metaCls(client.you));
  if ($('abname').textContent !== label) $('abname').textContent = label;
}

const otTicks = (s) => (s && s.ot > 0 ? s.ot : modeByKey(matchMode).squeezeAt || OVERTIME_TICKS / TICK) * TICK;

function loop(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000); lastFrame = now;
  if (client && inMatch) {
    if (!(paused && isOffline())) { client.update(now); handleEvents(now); stats.sample(client.latest); }
    renderer.frame(client, now, dt);
    updateHud(now);
    const alive = client.latest ? client.latest.players.filter((p) => p.alive).length / Math.max(1, client.latest.players.length) : 1;
    audio.intensity = client.phase === PHASE.ROUND ? (!discNow() && client.latest.roundTicks >= otTicks(client.latest) ? 1 : 0.35 + (1 - alive) * 0.5) : 0.2;
    audio.setExcite(Math.min(1, (renderer.ex[0] + renderer.ex[1] + renderer.ex[2]) / 2.4));
    audio.setProximity(renderer.closest ?? 999, 1 + (client.latest?.roundTicks || 0) / 3600);
    audio.setBeams?.(renderer.beamAudio);
    const dd = discNow() ? client.latest?.disc : null;
    audio.setTension?.(dd && dd.owner >= 0 ? clampN((dd.hold - DISC.HOLD_WARN) / (DISC.HOLD_LIMIT - DISC.HOLD_WARN), 0, 1) : 0);
  } else if (renderer) {
    renderer.frame({ latest: null, phase: PHASE.LOBBY, beamTime: () => now / 1000 * 0.9, you: -1, meta: [], me: null, remote: () => null, selfPos: () => null }, now, dt);
  }
  requestAnimationFrame(loop);
}

async function boot() {
  renderer = await Renderer3D.create($('stage'));
  renderer.setMap(mapById(S.cfg.mapId), [], -1);
  renderer.onSfx = (name, a, b, c) => {
    if (name === 'cross') audio.crossZap?.();
    else if (name === 'nearMiss') { audio.gasp?.(); audio.crowdReact?.('nearMiss', -1, 0.6); } else if (name === 'discHoldWarn') audio.discHoldWarn?.(0);
    else if (name === 'death') audio.death?.(a, clampN((b ?? 0) / 60, -1, 1) * 0.7);
  };
  applyFx();
  if (S.quality !== 'auto') applyGraphics();
  applyStats();
  applyVolumes();
  showTitle();
  setTimeout(async () => { for (const m of MAPS) { if (inMatch) break; await getThumb(m.id); await new Promise((r) => setTimeout(r, 350)); } }, 1500);
  window.__ll = { get client() { return client; }, get renderer() { return renderer; }, S, startSolo, stats, showResults: (w) => { lastWinner = w; showResults(); }, set matchMode(v) { matchMode = v; } };
  let px = 0, py = 0, pf = 0;
  addEventListener('pointermove', (e) => {
    if (screen !== 'results' || pf) return;
    px = (e.clientX / innerWidth - 0.5) * -10; py = (e.clientY / innerHeight - 0.5) * -6;
    pf = requestAnimationFrame(() => { pf = 0; if (screen === 'results' && !S.reduced) $('stage').style.transform = `translate3d(${px.toFixed(1)}px,${py.toFixed(1)}px,0) scale(1.02)`; });
  });
  requestAnimationFrame(loop);
}
boot();
