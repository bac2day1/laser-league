// Goal wraps, designed like a team-kit livery: real VDL artwork (logo, Solar Cut, slashes, tagline, team name) laid out per surface, then printed on the posts and the scoreboard bar.
// Each surface has a colour print and a matching "glow" print (only the lit inks). The glow print is the emissive map, so gold, white and team inks read as backlit vinyl.
// Still most of the time. On a goal surge goes 1 -> 0: every ink flares and a light band climbs the frame.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const GOLD = '#ffbf32', RAD = Math.PI / 180, sk = (d) => Math.tan(d * RAD);
export const TEAM_INK = { cyan: { name: 'CYAN', hex: '#19e3ff' }, orange: { name: 'ORANGE', hex: '#ff8a1f' } };
const NAVY = '#080e1c', PEARL = '#eef4ff';
const disc = new Image();
disc.src = '/assets/brand/match-disc.jpg';

// Feather the edge of the Solar Cup poster crop in the plane of the tilted disc.
export async function prepareDisc() {
  await disc.decode();
  const cv = document.createElement('canvas');
  cv.width = disc.width; cv.height = disc.height;
  const x = cv.getContext('2d');
  x.drawImage(disc, 0, 0);
  x.translate(429, 310); x.rotate(-20 * RAD); x.scale(388, 190);
  const mask = x.createRadialGradient(0, 0, 0, 0, 0, 1.15);
  mask.addColorStop(0.88, '#fff'); mask.addColorStop(1, 'transparent');
  x.globalCompositeOperation = 'destination-in';
  x.fillStyle = mask; x.fillRect(-2, -3, 4, 6);
  return cv;
}

// brand artwork, taken straight from assets/brand/*.svg so the logo is always the real one
const RING = 'M-69 -4C-67 -37 -40 -57 1 -57Q57 -57 68 -16L26 -13Q19 -26 0 -26Q-21 -26 -26 -8ZM69 4C67 37 40 57 -1 57Q-57 57 -68 16L-26 13Q-19 26 0 26Q21 26 26 8Z';
const LETTERS = ['M0 0H12L18 6V18L12 24H0ZM5 5V19H10L13 16V8L10 5Z', 'M0 0H5V24H0Z', 'M18 0V5H5V9H14L18 13V20L14 24H0V19H13V14H4L0 10V4L4 0Z', 'M18 0V5H6L5 6V18L6 19H18V24H4L0 20V4L4 0Z', 'M0 0H5V19H17V24H0Z', 'M0 0H17V5H5V9H15V14H5V19H17V24H0Z', 'M0 24L6 0H14L20 24H15L14 19H6L5 24ZM7 14H13L10 4Z', 'M18 0V5H6L5 6V18L6 19H13V14H9V10H18V24H4L0 20V4L4 0Z', 'M0 0H5V18L6 19H12L13 18V0H18V20L14 24H4L0 20Z', 'M0 0H17V5H5V9H15V14H5V19H17V24H0Z'];
const LOFF = [0, 29, 45, 74, 129, 158, 187, 218, 247, 276];
const P = {
  vyr: new Path2D('M0 0H46L68 69 91 0H135L93 108H43ZM142 0H188L210 38 232 0H274L231 71V108H188V71ZM282 0H374Q413 0 413 35Q413 62 386 68L418 108H365L333 61H353Q370 61 370 45Q370 30 353 30H323V108H282Z'),
  ring: new Path2D(RING), blade: new Path2D('M-94 8Q-20 -5 86 -10Q79 1 49 3Z'),
  bars: new Path2D('M23 132H42L25 162H6ZM49 132H68L51 162H32ZM75 132H94L77 162H58ZM504 132H570L553 162H487Z'),
  vdlW: new Path2D('M1 1H17L25 27 34 1H50L33 43H16ZM51 1H82L93 12V32L82 43H51ZM65 13V31H75L79 27V17L75 13ZM97 1H111V31H132V43H97Z'),
  vdlG: new Path2D('M27 2H148L145 11H11ZM1 66H90L84 76ZM95 66H108L102 76H89ZM113 66H126L120 76H107ZM131 66H144L138 76H125Z'),
  letters: LETTERS.map((d) => new Path2D(d)),
};

// the full VYRO DISC LEAGUE lockup (586 x 166 units), centred on cx, cy
function lockup(x, cx, cy, s, white = '#fff', gold = GOLD) {
  x.save(); x.translate(cx, cy); x.scale(s, s); x.translate(-293, -83);
  x.save(); x.translate(27, 5); x.transform(1, 0, sk(-12), 1, 0, 0); x.fillStyle = white; x.fill(P.vyr, 'evenodd');
  x.translate(489, 54); x.rotate(-14 * RAD); x.fillStyle = gold; x.fill(P.ring, 'evenodd'); x.fillStyle = white; x.fill(P.blade); x.restore();
  x.save(); x.transform(1, 0, sk(-10), 1, 0, 0); x.translate(129, 132); x.scale(1.2653, 1.23); x.fillStyle = white;
  P.letters.forEach((p, i) => { x.save(); x.translate(LOFF[i], 0); x.fill(p, 'evenodd'); x.restore(); }); x.restore();
  x.fillStyle = gold; x.fill(P.bars); x.restore();
}
// the VDL mark (150 x 79 units)
function vdl(x, cx, cy, s, white = '#fff', gold = GOLD) {
  x.save(); x.translate(cx, cy); x.scale(s, s); x.translate(-75, -39.5);
  x.save(); x.translate(15, 17); x.transform(1, 0, sk(-13), 1, 0, 0); x.fillStyle = white; x.fill(P.vdlW, 'evenodd'); x.restore();
  x.fillStyle = gold; x.fill(P.vdlG); x.restore();
}
// the Solar Cut: split gold ring with the white blade
function solar(x, cx, cy, size, ring = GOLD, blade = '#fff') {
  x.save(); x.translate(cx, cy); x.scale(size / 140, size / 140); x.transform(1, 0, sk(-12), 1, 0, 0); x.rotate(-14 * RAD);
  x.fillStyle = ring; x.fill(P.ring, 'evenodd'); x.fillStyle = blade; x.fill(P.blade); x.restore();
}
const poly = (x, pts, c) => { x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fillStyle = c; x.fill(); };
const para = (x, X, Y, W, H, slant, c) => poly(x, [[X + slant, Y], [X + W + slant, Y], [X + W, Y + H], [X, Y + H]], c);
function text(x, str, cx, cy, size, c, { skew = -12, spacing = 0, fit = 0 } = {}) {
  x.save(); x.font = `700 ${size}px Rajdhani, Fredoka, sans-serif`; x.letterSpacing = spacing + 'px'; x.textAlign = 'center'; x.textBaseline = 'middle';
  if (fit) { const w = x.measureText(str).width; if (w > fit) { size *= fit / w; x.font = `700 ${size}px Rajdhani, Fredoka, sans-serif`; } }
  x.translate(cx, cy); x.transform(1, 0, sk(skew), 1, 0, 0); x.fillStyle = c; x.fillText(str, 0, 0); x.restore();
}
const slashes = (x, X, Y, h, c, n = 3, gap = 0.62, w = 0.28) => { for (let i = 0; i < n; i++) para(x, X + i * h * gap * 0.5, Y, h * w, h, h * 0.21, c); };

// Pack each team's prints into one colour and one glow texture, not 18 draws per frame.
const TILES = {
  postFront: [10, 10, 360, 1200], postRight: [390, 10, 360, 1200],
  postLeftBack: [770, 10, 360, 1200], postRightBack: [1150, 10, 360, 1200],
  postSide: [1530, 10, 390, 1200], postLeftSide: [1940, 10, 390, 1200],
  postTop: [2350, 10, 390, 360], barSide: [2350, 390, 390, 570],
  barFront: [10, 1230, 2370, 570], barTop: [10, 1820, 2370, 390], barBottom: [10, 2230, 2370, 390],
};
const PRINT_W = 2750, PRINT_H = 2630;
export const SURGE_SECONDS = 2.6;

// The campaign headline is set to the width of the print, like a trackside banner.
function headline(x, copy, cx, cy, width, height, colour) {
  x.save();
  x.font = '700 200px Rajdhani';
  const m = x.measureText(copy);
  x.translate(cx, cy); x.transform(1, 0, -0.18, 1, 0, 0);
  x.scale(width / m.width, height / m.actualBoundingBoxAscent);
  x.fillStyle = colour; x.fillText(copy, -m.width / 2, m.actualBoundingBoxAscent / 2);
  x.restore();
}

function flight(x, image, ink, cx, cy, width, vertical = false) {
  x.save(); x.translate(cx, cy); x.scale(width / 870, width / 870);
  const glow = x.createRadialGradient(0, 0, 70, 0, 0, 520);
  glow.addColorStop(0, '#ff91009c'); glow.addColorStop(1, '#ff700000');
  x.fillStyle = glow; x.fillRect(-520, -520, 1040, 1040);
  x.save(); x.rotate((vertical ? -61 : -6) * RAD);
  for (let i = 0; i < 15; i++) {
    const y = i * 21 - 135;
    const beam = x.createLinearGradient(-1480, 0, -120, 0);
    beam.addColorStop(0, ink + '00'); beam.addColorStop(0.55, i < 8 ? ink : GOLD);
    beam.addColorStop(1, '#fff8d6');
    x.beginPath(); x.moveTo(-1660, 210 + y * 2.6);
    x.bezierCurveTo(-1000, 700 + y, -610, 310 + y, 0, y);
    x.strokeStyle = beam; x.lineWidth = i === 7 ? 36 : i % 4 === 0 ? 14 : 3; x.stroke();
  }
  x.restore(); x.rotate((vertical ? -13 : -6) * RAD);
  x.drawImage(image, -429, -310); x.restore();
}

// A 3:1 arena billboard and a perforated match ticket share the printed goal's inks.
export function paintCampaign(cv, dir, teamKey, image) {
  const x = cv.getContext('2d'), { name, hex } = TEAM_INK[teamKey];
  const light = dir === 'first', fg = light ? NAVY : PEARL;
  const ticket = cv.dataset.print === 'ticket';
  cv.width = 1440; cv.height = ticket ? 360 : 480;
  x.fillStyle = light ? PEARL : NAVY; x.fillRect(0, 0, cv.width, cv.height);
  if (!ticket) {
    if (light) {
      para(x, 876, 0, 650, 480, 98, hex);
      headline(x, 'STEAL', 335, 153, 498, 150, fg);
      headline(x, 'THE SUN.', 422, 324, 702, 150, fg);
      x.save(); x.translate(1186, 236); x.rotate(-0.32); x.drawImage(image, -451, -322, 902, 644); x.restore();
      vdl(x, 818, 112, 1.15, NAVY);
    } else {
      flight(x, image, hex, 1084, 230, 790);
      lockup(x, 361, 206, 1.04);
      text(x, 'STEAL THE SUN.', 322, 363, 62, GOLD, { spacing: 10 });
    }
    text(x, 'SOLAR CUP    /    SEASON 01', 243, 43, 27, fg, { spacing: 4, skew: 0 });
    para(x, 66, 436, 80, 8, 5, light ? GOLD : hex);
    return;
  }
  para(x, -74, 0, 382, 360, 74, hex);
  headline(x, name, 170, 167, 259, 86, NAVY);
  text(x, 'SUPPORTER', 166, 259, 28, NAVY, { spacing: 5 });
  text(x, 'SOLAR CUP    /    01', 566, 66, 30, fg, { spacing: 5 });
  headline(x, 'COURTSIDE', 719, 177, 608, 122, fg);
  text(x, 'GATE  04       ROW  07       SEAT  12', 705, 298, 33, fg, { spacing: 4 });
  x.fillStyle = light ? NAVY : '#19253e'; x.fillRect(1100, 0, 340, 360);
  x.setLineDash([8, 9]); x.strokeStyle = '#7987a4'; x.lineWidth = 3;
  x.beginPath(); x.moveTo(1100, 0); x.lineTo(1100, 360); x.stroke(); x.setLineDash([]);
  vdl(x, 1270, 95, 1.4);
  x.fillStyle = PEARL;
  for (let i = 0; i < 47; i++) x.fillRect(1154 + i * 5, 201, 1 + (i * i % 7) % 4, 74);
  text(x, 'SC01 / 04-07-12', 1270, 312, 23, GOLD, { skew: 0, spacing: 4 });
  x.globalCompositeOperation = 'destination-out';
  for (const y of [0, 360]) { x.beginPath(); x.arc(1100, y, 24, 0, Math.PI * 2); x.fill(); }
}

function campaignPrint(x, surface, dir, team, glow, image) {
  const { width: w, height: h } = x.canvas, ink = team.hex;
  const light = dir === 'first', dark = glow ? '#000' : NAVY;
  const paper = light ? (glow ? '#8392ab' : PEARL) : dark;
  x.fillStyle = paper; x.fillRect(0, 0, w, h);
  if (surface.startsWith('post') && surface !== 'postTop') {
    const right = surface === 'postRight' || surface === 'postLeftBack';
    const side = surface === 'postSide' || surface === 'postLeftSide';
    const leftPost = surface === 'postFront' || surface === 'postLeftBack' || surface === 'postLeftSide';
    if (!light && right) {
      flight(x, image, ink, 184, 265, 393, true);
    } else {
      x.save(); x.translate(w / 2, 461); x.rotate(-Math.PI / 2);
      if (side) {
        text(x, 'SOLAR CUP   /   SEASON 01', 0, 0, 46, light ? dark : PEARL, { spacing: 7 });
        const lowerEnd = light ? -390 : -320;
        para(x, lowerEnd, 78, 390 - lowerEnd, 6, 3, GOLD);
      } else if (light) {
        headline(x, right ? 'THE SUN.' : 'STEAL', 0, 0, 706, 206, dark);
      } else {
        lockup(x, 0, -8, 1.17);
      }
      x.restore();
    }
    // Mirror only the footer, alternating its slope on the side faces to join each corner.
    const [left, rightEdge] = !light && (side !== leftPost) ? [840, 906] : [906, 840];
    poly(x, [[0, left], [w, rightEdge], [w, h], [0, h]], ink);
    poly(x, [[0, left - 31], [w, rightEdge - 31], [w, rightEdge - 16], [0, left - 16]], GOLD);
    if (side) slashes(x, w / 2 - 81, 960, 125, dark, 3, 0.84, 0.23);
    else headline(x, team.name, w / 2, 1006, 268, 90, dark);
    return;
  }
  const capTop = 270, capBottom = 140;
  if (surface === 'barFront') {
    for (const flip of [false, true]) {
      x.save();
      if (flip) { x.translate(w, 0); x.scale(-1, 1); }
      poly(x, [[0, 0], [capTop, 0], [capBottom, h], [0, h]], ink);
      para(x, capBottom + 33, 0, 20, h, capTop - capBottom, GOLD);
      x.restore();
      slashes(x, flip ? w - 165 : 40, 230, 99, dark, 3, 0.86, 0.2);
    }
    return;
  }
  if (surface === 'barTop' || surface === 'barBottom') {
    const cap = light ? 148 : surface === 'barTop' ? capTop : capBottom;
    text(x, light ? 'VYRO DISC LEAGUE' : 'STEAL THE SUN.', w / 2, h / 2, 198, light ? dark : PEARL, { spacing: 27, fit: Math.min(1890, w - 2 * cap - 100) });
    x.fillStyle = ink;
    for (const left of [0, w - cap]) x.fillRect(left, 0, cap, h);
  } else {
    const endCap = surface === 'barSide' && dir === 'afterburn';
    if (endCap) { x.fillStyle = ink; x.fillRect(0, 0, w, h); }
    slashes(x, w / 2 - 96, h / 2 - 77, 154, light || endCap ? dark : GOLD, 3, 0.82, 0.22);
  }
}

// mode 'color' paints the whole print; 'glow' paints only the lit inks onto black
function paint(surface, dir, team, mode, image) {
  const [, , W, H] = TILES[surface], cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d'), C = mode === 'color', warm = dir === 'flare';
  if (dir === 'afterburn' || dir === 'first') {
    campaignPrint(x, surface, dir, team, !C, image);
    return cv;
  }
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  if (C) { // printed body: deep navy, fine skewed hairlines
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0f1832'); g.addColorStop(1, warm ? '#2a1409' : '#070b16'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    if (warm) { const r = x.createRadialGradient(W / 2, H * 0.9, 10, W / 2, H * 0.9, Math.max(W, H) * 0.7); r.addColorStop(0, 'rgba(255,150,40,.42)'); r.addColorStop(1, 'rgba(255,150,40,0)'); x.fillStyle = r; x.fillRect(0, 0, W, H); }
    x.strokeStyle = 'rgba(255,255,255,.04)'; x.lineWidth = 2; for (let i = -H; i < W + H; i += 16) { x.beginPath(); x.moveTo(i, H); x.lineTo(i + H * sk(12), 0); x.stroke(); }
  }
  const ink = team.hex, dark = C ? '#05101c' : '#000', white = C ? '#fff' : '#cfd8ec';
  const band = (hz, rise) => [[0, hz], [W, hz - rise], [W, H], [0, H]];

  if (surface === 'postFront') {
    if (!warm) {
      poly(x, band(930, 70), ink); poly(x, [[0, 904], [W, 834], [W, 850], [0, 920]], GOLD);
      text(x, team.name, W / 2, 1060, 140, dark, { fit: 290, spacing: 2 }); text(x, 'DEFENDERS', W / 2, 1140, 28, dark, { spacing: 8 });
      solar(x, W / 2, 150, 215); slashes(x, 118, 290, 92, GOLD);
      x.save(); x.translate(W / 2 - 10, 590); x.rotate(-Math.PI / 2); lockup(x, 0, 0, 0.74, white); x.restore();
      x.save(); x.translate(322, 590); x.rotate(-Math.PI / 2); text(x, 'STEAL THE SUN.', 0, 0, 24, GOLD, { skew: 0, spacing: 7 }); x.restore();
      para(x, 22, 60, 3, 770, 0, 'rgba(255,191,50,.55)'); para(x, 335, 60, 3, 770, 0, 'rgba(255,191,50,.55)');
    } else {
      solar(x, W / 2, 690, 310, GOLD, white); slashes(x, 96, 360, 150, GOLD, 3, 0.9, 0.2);
      vdl(x, W / 2, 175, 2.3, white); text(x, 'STEAL THE SUN.', W / 2, 300, 26, GOLD, { skew: 0, spacing: 8 });
      x.fillStyle = dark; x.fillRect(0, 1062, W, 138); poly(x, [[0, 1062], [W, 1062], [W, 1074], [0, 1074]], ink);
      text(x, team.name, W / 2, 1136, 96, white, { fit: 290, spacing: 4 });
      para(x, 4, 0, 9, H, 0, ink); para(x, W - 13, 0, 9, H, 0, ink);
    }
  } else if (surface === 'postSide') {
    if (!warm) {
      poly(x, band(960, 60), ink); poly(x, [[0, 936], [W, 876], [W, 890], [0, 950]], GOLD); para(x, W / 2 - 8, 40, 16, 800, 0, ink);
      for (let i = 0; i < 6; i++) { para(x, 52, 300 + i * 100, 46, 14, 8, GOLD); para(x, W - 98, 300 + i * 100, 46, 14, 8, GOLD); }
      vdl(x, W / 2, 160, 1.5, white); text(x, 'VDL · S01', W / 2, 1090, 34, dark, { spacing: 6 });
    } else {
      para(x, 70, 0, 80, H, 200, GOLD);
      x.save(); x.translate(W / 2, 560); x.rotate(-Math.PI / 2); lockup(x, 0, 0, 0.7, white); x.restore();
      para(x, 4, 0, 9, H, 0, ink); para(x, W - 13, 0, 9, H, 0, ink); poly(x, [[0, 1100], [W, 1060], [W, H], [0, H]], ink);
    }
  } else if (surface === 'postTop') {
    para(x, 14, 14, W - 28, 5, 0, GOLD); para(x, 14, H - 19, W - 28, 5, 0, GOLD); solar(x, W / 2, H / 2, 150, GOLD, white);
  } else if (surface === 'barFront') {
    const wx = 495, wy = 142, ww = 1380, wh = 285; // the scoreboard window
    if (C) { x.fillStyle = '#04070e'; x.fillRect(wx - 10, wy - 10, ww + 20, wh + 20); }
    para(x, wx - 14, wy - 14, ww + 28, 5, 0, GOLD); para(x, wx - 14, wy + wh + 9, ww + 28, 5, 0, GOLD);
    if (!warm) {
      solar(x, 247, 285, 330, GOLD, white); poly(x, [[0, 0], [64, 0], [38, H], [0, H]], ink);
      vdl(x, 2123, 285, 2.7, white); para(x, W - 38, 0, 38, H, 0, ink);
      slashes(x, 540, 36, 74, GOLD); text(x, 'STEAL THE SUN.', W / 2 + 140, 72, 44, GOLD, { skew: 0, spacing: 18 });
      para(x, wx, 462, ww, 34, 0, ink); text(x, team.name + ' DEFENCE', W / 2, 479, 28, dark, { spacing: 12 });
      for (let i = 0; i < 4; i++) para(x, 1580 + i * 70, 510, 44, 18, 14, GOLD);
    } else {
      if (C) solar(x, W / 2, 285, 640, 'rgba(255,191,50,.10)', 'rgba(255,255,255,.07)');
      lockup(x, 247, 285, 0.8, white); text(x, team.name, 2123, 262, 150, white, { fit: 420, spacing: 4 }); para(x, 1925, 356, 396, 14, 0, ink); text(x, 'DEFENDERS', 2123, 410, 32, GOLD, { spacing: 12 });
      para(x, wx, 36, ww, 70, 0, GOLD); slashes(x, wx + 20, 36, 70, dark, 5, 0.9, 0.22); text(x, 'VYRO DISC LEAGUE · STEAL THE SUN', W / 2 + 160, 72, 40, dark, { skew: 0, spacing: 12 });
      for (let i = 0; i < 6; i++) para(x, wx + i * 232, 480, 190, 46, 26, i % 2 ? GOLD : ink);
    }
  } else if (surface === 'barSide') {
    para(x, 0, 470, W, 44, 0, ink); for (let i = 0; i < 3; i++) para(x, 60 + i * 80, 120, 40, 200, 40, GOLD); vdl(x, W / 2, 60, 0.9, white);
  } else if (surface === 'barTop') {
    para(x, 20, 20, W - 40, 6, 0, GOLD); para(x, 20, H - 26, W - 40, 6, 0, ink); slashes(x, 100, 90, 210, GOLD, 5);
  }
  return cv;
}

// The scoreboard is part of the livery: team panels with skewed numerals, a Solar Cut crest over the clock, gold hairlines. 1024 x 212.
export function paintBoard(cv, a, b, clock, dir = 'kit') {
  const x = cv.getContext('2d'), warm = dir === 'flare', ca = '#19e3ff', cb = '#ff8a1f';
  x.clearRect(0, 0, 1024, 212);
  if (dir === 'afterburn' || dir === 'first') {
    x.fillStyle = NAVY; x.fillRect(0, 0, 1024, 212);
    for (const [name, score, colour, cx] of [['CYAN', a, ca, 180], ['ORANGE', b, cb, 844]]) {
      const panel = x.createLinearGradient(0, 0, 0, 212);
      panel.addColorStop(0, colour + '10'); panel.addColorStop(1, colour + '52');
      para(x, cx - 192, 0, 344, 212, 40, panel);
      para(x, cx - 192, 204, 344, 8, 2, colour);
      text(x, name, cx, 36, 41, colour, { spacing: 8 });
      const digits = String(score);
      headline(x, digits, cx - 6, 125, Math.min(282, digits.length * 95), 114, PEARL);
    }
    if (dir === 'first') vdl(x, 512, 48, 0.78);
    else text(x, 'SOLAR CUP', 512, 53, 32, GOLD, { spacing: 5 });
    text(x, clock, 512, 134, 110, PEARL, { fit: 264 });
    if (dir === 'afterburn') {
      // Reveal the gold trim beneath both corners without stretching the score graphics.
      x.save();
      x.globalCompositeOperation = 'destination-out';
      for (const edge of [0, cv.width]) {
        const inset = edge === 0 ? 19 : -19;
        poly(x, [[edge, 0], [edge + inset, 0], [edge, 74]], '#fff');
      }
      x.restore();
    }
    return;
  }
  const g = x.createLinearGradient(0, 0, 0, 212); g.addColorStop(0, '#0d1530'); g.addColorStop(1, warm ? '#2a1409' : '#050913'); x.fillStyle = g; x.fillRect(0, 0, 1024, 212);
  x.strokeStyle = 'rgba(255,255,255,.035)'; x.lineWidth = 2; for (let i = -212; i < 1024; i += 14) { x.beginPath(); x.moveTo(i, 212); x.lineTo(i + 212 * sk(12), 0); x.stroke(); }
  para(x, 0, 0, 1024, 5, 0, GOLD); para(x, 0, 207, 1024, 5, 0, GOLD);
  const side = (X0, X1, c, name, n, flip) => {
    const sl = 26, edge = flip ? X1 : X0;
    poly(x, [[X0 + sl, 14], [X1 + sl, 14], [X1, 198], [X0, 198]], c + '26');
    para(x, edge - (flip ? 8 : 0), 14, 8, 184, 0, c); x.save(); x.shadowColor = c; x.shadowBlur = 16; para(x, edge - (flip ? 8 : 0), 14, 8, 184, 0, c); x.restore();
    text(x, name, (X0 + X1) / 2 + 13, 38, 30, c, { spacing: 9 });
    x.save(); x.shadowColor = c; x.shadowBlur = 24; text(x, String(n), (X0 + X1) / 2 + 13, 127, 150, c, { fit: 300 }); x.restore();
  };
  side(22, 392, ca, 'CYAN', a, false); side(632, 1002, cb, 'ORANGE', b, true);
  solar(x, 512, 48, 66);
  text(x, clock, 512, 132, 74, '#ffffff', { spacing: 2 });
  for (let i = 0; i < 4; i++) para(x, 462 + i * 28, 176, 20, 8, 8, GOLD);
}

// Materials: print = colour map, glow = emissive map. uSurge flares the inks and runs a light band up the frame.
export function createWrap(dir, env, teamKey, image, preview = false) {
  const surge = { value: 0 }, art = {};
  const surfaces = ['postFront', 'postSide', 'postTop', 'barFront', 'barSide', 'barTop'];
  if (dir === 'afterburn' || dir === 'first') surfaces.push('postRight');
  if (dir === 'afterburn') surfaces.push('barBottom', 'postLeftBack', 'postRightBack', 'postLeftSide');
  const atlas = () => {
    const canvas = document.createElement('canvas');
    canvas.width = PRINT_W / 2; canvas.height = PRINT_H / 2;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    return tex;
  };
  const mk = (map, glow) => {
    const m = new THREE.MeshStandardMaterial({ color: '#ffffff', map, emissive: '#ffffff', emissiveMap: glow, emissiveIntensity: 0.38, roughness: 0.4, metalness: 0.5, envMap: env, envMapIntensity: 0.75 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uSurge = surge;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWy;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWy = (modelMatrix * vec4(position, 1.0)).y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWy; uniform float uSurge;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float sAge = 1.0 - uSurge, dist = (vWy - (sAge * 9.5 - 1.5)) / 0.7;
        float sw = exp(-dist * dist) * step(0.001, uSurge);
        float lum = dot(totalEmissiveRadiance, vec3(0.333));
        totalEmissiveRadiance *= 1.0 + uSurge * uSurge * 4.5 + sw * 6.0;
        totalEmissiveRadiance += vec3(1.0, 0.86, 0.55) * sw * (0.05 + lum * 1.2);`);
    };
    m.customProgramCacheKey = () => 'goalwrap-print';
    return m;
  };
  const material = mk(atlas(), atlas());
  const draw = (key) => {
    for (const [mode, texture] of [['color', material.map], ['glow', material.emissiveMap]]) {
      const ctx = texture.image.getContext('2d');
      ctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
      for (const surface of surfaces) {
        const [x, y, w, h] = TILES[surface];
        const print = paint(surface, dir, TEAM_INK[key], mode, image);
        if (preview && mode === 'color') art[surface] = print;
        // Bleed past the edges so distant mip levels don't leave dark seams.
        ctx.drawImage(print, x - 10, y - 10, w + 20, h + 20);
        ctx.drawImage(print, x, y, w, h);
      }
      texture.needsUpdate = true;
    }
  };
  draw(teamKey);
  function mapFaces(geometry, faces) {
    const uv = geometry.attributes.uv;
    for (const { start, count, materialIndex } of geometry.groups) {
      const [x, y, w, h] = TILES[faces[materialIndex]];
      for (let i = start; i < start + count; i++) {
        uv.setXY(i, (x + uv.getX(i) * w) / PRINT_W, 1 - (y + (1 - uv.getY(i)) * h) / PRINT_H);
      }
    }
    geometry.clearGroups();
    return geometry;
  }
  return {
    material, art, setTeam: draw, setSurge: (v) => { surge.value = v; },
    post: (geometry, right) => {
      const side = !right && dir === 'afterburn' ? 'postLeftSide' : 'postSide';
      const rightFace = surfaces.includes('postRight') ? 'postRight' : 'postFront';
      const back = dir === 'afterburn' ? (right ? 'postRightBack' : 'postLeftBack') : (right ? 'postFront' : rightFace);
      return mapFaces(geometry, [side, side, 'postTop', 'postTop', right ? rightFace : 'postFront', back]);
    },
    bar: geometry => mapFaces(geometry, ['barSide', 'barSide', 'barTop', dir === 'afterburn' ? 'barBottom' : 'barTop', 'barFront', 'barFront']),
  };
}

export function addAfterburnFrame(group, wrap, face, lit, goalWidth, z) {
  const half = goalWidth + 1.2, parts = [], screens = [], lights = [];
  for (const sign of [-1, 1]) {
    const post = new RoundedBoxGeometry(1.2, 4, 1.3, 3, 0.14);
    parts.push(wrap.post(post, sign > 0).translate(sign * (goalWidth + 0.6), 2, z));
    const screen = new THREE.PlaneGeometry(5.95 * half / 3.95, 1.38);
    if (sign < 0) screen.rotateY(Math.PI);
    screens.push(screen.translate(0, 4.95, z + sign * 0.66));
    lights.push(new THREE.BoxGeometry(half * 2 - 0.07, 0.07, 0.07).translate(0, 3.98, z + sign * 0.65));
    lights.push(new THREE.BoxGeometry(0.07, 0.07, 1.37).translate(sign * half, 3.98, z));
  }
  parts.push(wrap.bar(new RoundedBoxGeometry(half * 2, 1.9, 1.3, 3, 0.1)).translate(0, 4.95, z));
  const frame = new THREE.Mesh(mergeGeometries(parts), wrap.material);
  frame.castShadow = true;
  face.alphaTest = 0.5;
  group.add(frame, new THREE.Mesh(mergeGeometries(screens), face), new THREE.Mesh(mergeGeometries(lights), lit));
}
