// ORBIT — a premium sleeveless kit built around one signature motif: the path, shadow and
// spin of a flying disc, rendered as a single tapering ribbon that crosses the torso on an
// asymmetric diagonal, trailing two fading echoes, and completing its arc on the back panel
// as a literal orbit ring threaded through the numeral. Panel format and export contract
// mirror flight-kit.js exactly (2x1 panels per garment, team 0 cyan / 1 orange).
const PANEL = 768;
const INK = '#0b1220';
const PEARL = '#f3f7fa';
const TEAMS = [
  { core: '#14d8ff', deep: '#07425c', pop: '#c9f7ff', glow: 'rgba(20,216,255,0.6)' }, // 0: Cyan
  { core: '#ff8a2e', deep: '#7c2d10', pop: '#ffdcb0', glow: 'rgba(255,138,46,0.6)' }, // 1: Orange
];

function makeCanvas() {
  const c = document.createElement('canvas');
  c.width = PANEL * 2; c.height = PANEL;
  return c;
}
function fillRect(g, color) { g.fillStyle = color; g.fillRect(0, 0, PANEL, PANEL); }
function fillD(g, d, color, alpha = 1) {
  g.save(); g.globalAlpha = alpha; g.fillStyle = color; g.fill(new Path2D(d)); g.restore();
}
function fillShape(g, path, color, alpha = 1) {
  g.save(); g.globalAlpha = alpha; g.fillStyle = color; g.fill(path); g.restore();
}
function strokeShape(g, path, color, width, alpha = 1) {
  g.save(); g.globalAlpha = alpha; g.lineWidth = width; g.strokeStyle = color; g.stroke(path); g.restore();
}

// Builds the tapering ribbon that traces a flying disc's path across a panel: wide at the
// launch point, narrowing to a vanishing point, so the silhouette alone reads as flight.
function discPath(curve, w0, w1, steps = 26) {
  const [x0, y0, x1, y1, x2, y2] = curve;
  const left = [], right = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, mt = 1 - t;
    const px = mt * mt * x0 + 2 * mt * t * x1 + t * t * x2;
    const py = mt * mt * y0 + 2 * mt * t * y1 + t * t * y2;
    let tx = 2 * mt * (x1 - x0) + 2 * t * (x2 - x1);
    let ty = 2 * mt * (y1 - y0) + 2 * t * (y2 - y1);
    const len = Math.hypot(tx, ty) || 1; tx /= len; ty /= len;
    const w = (w0 + (w1 - w0) * t) / 2;
    left.push([px - ty * w, py + tx * w]);
    right.push([px + ty * w, py - tx * w]);
  }
  const pts = left.concat(right.reverse());
  const path = new Path2D();
  path.moveTo(pts[0][0], pts[0][1]);
  for (const [x, y] of pts.slice(1)) path.lineTo(x, y);
  path.closePath();
  return path;
}
// Front crosses the right shoulder to the left hip; back answers from the left shoulder to
// the right hip, so the two panels read as one wraparound flight line at the side seams.
const FRONT_FLIGHT = [742, -40, 520, 270, 46, 748];
const BACK_FLIGHT = [26, -40, 248, 270, 722, 748];

// One leading edge of the ribbon, traced as an open polyline so it can be stroked on its own —
// used for the rim highlight and for the thin trailing echoes beside the band.
function discEdge(curve, side, w0, w1, steps = 26) {
  const [x0, y0, x1, y1, x2, y2] = curve;
  const path = new Path2D();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, mt = 1 - t;
    const px = mt * mt * x0 + 2 * mt * t * x1 + t * t * x2;
    const py = mt * mt * y0 + 2 * mt * t * y1 + t * t * y2;
    let tx = 2 * mt * (x1 - x0) + 2 * t * (x2 - x1);
    let ty = 2 * mt * (y1 - y0) + 2 * t * (y2 - y1);
    const len = Math.hypot(tx, ty) || 1; tx /= len; ty /= len;
    const w = (w0 + (w1 - w0) * t) / 2 * side;
    const x = px - ty * w, y = py + tx * w;
    if (i === 0) path.moveTo(x, y); else path.lineTo(x, y);
  }
  return path;
}
// Shadow-of-spin: two thin, fading lines riding just outside the ribbon's leading edge — a
// trailing blur, the way a spinning disc smears in a long-exposure photograph.
function echoTrails(g, curve, color) {
  strokeShape(g, discEdge(curve, 1, 300, 30, 30), color, 3, 0.4);
  strokeShape(g, discEdge(curve, 1, 348, 50, 30), color, 2, 0.22);
}
// Fine diagonal knit, angled to the flight line itself, so the shimmer reads as texture up
// close and disappears from the stands — never a repeating stripe.
function weave(g, color, angle) {
  g.save();
  g.beginPath(); g.rect(0, 0, PANEL, PANEL); g.clip();
  g.strokeStyle = color; g.lineWidth = 2;
  g.translate(PANEL / 2, PANEL / 2); g.rotate(angle);
  for (let i = -18; i <= 18; i++) { g.beginPath(); g.moveTo(i * 34, -PANEL); g.lineTo(i * 34, PANEL); g.stroke(); }
  g.restore();
}
// The orbit ring: a flattened, tilted ellipse threaded through the back numeral — drawn in
// two passes so it visibly passes behind the glyph on one side and in front on the other.
function ringArc(g, color, width, a0, a1, alpha = 1) {
  g.save(); g.globalAlpha = alpha; g.lineWidth = width; g.strokeStyle = color; g.lineCap = 'round';
  g.beginPath(); g.ellipse(384, 432, 304, 94, -0.2, a0, a1); g.stroke(); g.restore();
}
function orbitRingBehind(g, color, width, alpha) { ringArc(g, color, width, Math.PI * 0.08, Math.PI * 1.02, alpha); }
function orbitRingFront(g, color, width, alpha) { ringArc(g, color, width, Math.PI * 1.02, Math.PI * 2.08, alpha); }

function numeralFont(g, size) {
  g.font = `800 ${size}px Rajdhani, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
}
// Shared custom letterform: a condensed, forward-leaning numeral with its upper-right corner
// sheared away, as if clipped mid-flight by the disc's own leading edge — the one detail all
// three ORBIT designs share underneath their different finishes.
function chamferDigit(g, text, cx, cy, size, base, cut, keyline) {
  numeralFont(g, size);
  g.save();
  g.translate(cx, cy);
  g.scale(0.88, 1.05);
  g.transform(1, 0, -0.08, 1, 0, 0);
  if (keyline) { g.lineWidth = size * 0.065; g.strokeStyle = keyline; g.strokeText(text, 0, 0); }
  g.fillStyle = base; g.fillText(text, 0, 0);
  g.beginPath();
  g.moveTo(size * 0.16, -size * 0.94); g.lineTo(size * 0.88, -size * 0.94); g.lineTo(size * 0.88, -size * 0.28);
  g.closePath(); g.clip();
  g.fillStyle = cut; g.fillText(text, 0, 0);
  g.restore();
}
// relay — signature team color: pearl numeral, ink chamfer, pop keyline and underline tick.
function relayNumeral(g, text, cx, cy, size, t) {
  chamferDigit(g, text, cx, cy, size, PEARL, INK, t.deep);
  g.save(); g.globalAlpha = 0.9; g.fillStyle = t.pop;
  g.fillRect(cx - size * 0.46, cy + size * 0.58, size * 0.92, size * 0.045);
  g.restore();
}
// apogee — pearl alternate: ink numeral, team-core chamfer, pearl keyline.
function apogeeNumeral(g, text, cx, cy, size, t) {
  chamferDigit(g, text, cx, cy, size, INK, t.core, PEARL);
}
// slipstream — night special: pearl numeral glowing softly, team-core chamfer, deep keyline for
// definition over the ribbon (a bright-on-bright core fill would vanish against the sash).
function slipstreamNumeral(g, text, cx, cy, size, t) {
  g.save(); g.shadowColor = t.glow; g.shadowBlur = size * 0.1;
  chamferDigit(g, text, cx, cy, size, PEARL, t.core, t.deep);
  g.restore();
}

function relayShirtBody(g, t, back) {
  fillRect(g, t.core);
  const curve = back ? BACK_FLIGHT : FRONT_FLIGHT;
  echoTrails(g, curve, t.pop);
  const main = discPath(curve, 260, 18);
  fillShape(g, main, INK);
  strokeShape(g, main, t.pop, 3, 0.8);
  weave(g, 'rgba(8,16,28,0.07)', back ? 0.46 : -0.46);
  if (back) {
    orbitRingBehind(g, t.pop, 7, 0.5);
    orbitRingBehind(g, INK, 16, 0.22);
  }
  fillD(g, 'M0 726H768V768H0Z', INK);
  fillD(g, 'M0 718H768V726H0Z', t.pop, 0.85);
}
function apogeeShirtBody(g, t, back) {
  fillRect(g, PEARL);
  const curve = back ? BACK_FLIGHT : FRONT_FLIGHT;
  echoTrails(g, curve, t.core);
  const main = discPath(curve, 240, 16);
  fillShape(g, main, t.core, 0.94);
  strokeShape(g, main, INK, 2.5, 0.4);
  weave(g, 'rgba(11,18,32,0.05)', back ? 0.46 : -0.46);
  if (back) {
    orbitRingBehind(g, t.deep, 6, 0.55);
    orbitRingBehind(g, t.core, 14, 0.2);
  }
  fillD(g, 'M0 740H768V768H0Z', INK, 0.88);
}
function slipstreamShirtBody(g, t, back) {
  fillRect(g, INK);
  const curve = back ? BACK_FLIGHT : FRONT_FLIGHT;
  g.save(); g.shadowColor = t.glow; g.shadowBlur = 30;
  echoTrails(g, curve, t.core);
  const main = discPath(curve, 260, 18);
  fillShape(g, main, t.core, 0.9);
  g.restore();
  strokeShape(g, main, PEARL, 2.5, 0.4);
  weave(g, 'rgba(255,255,255,0.04)', back ? 0.46 : -0.46);
  if (back) {
    g.save(); g.shadowColor = t.glow; g.shadowBlur = 18;
    orbitRingBehind(g, t.core, 6, 0.65);
    g.restore();
  }
  fillD(g, 'M0 748H768V768H0Z', PEARL, 0.85);
}

function relayShortsBody(g, t, back) {
  fillRect(g, t.core);
  fillD(g, 'M0 0H768V30H0Z', INK);
  const curve = back ? [240, 0, 150, 360, 268, 768] : [520, 0, 606, 360, 494, 768];
  fillShape(g, discPath(curve, 180, 34), INK);
  strokeShape(g, discPath(curve, 180, 34), t.pop, 3, 0.6);
  weave(g, 'rgba(8,16,28,0.06)', back ? 0.3 : -0.3);
  fillD(g, 'M0 726H768V768H0Z', INK);
}
function apogeeShortsBody(g, t, back) {
  fillRect(g, PEARL);
  fillD(g, 'M0 0H768V34H0Z', t.core);
  const curve = back ? [240, 0, 150, 360, 268, 768] : [520, 0, 606, 360, 494, 768];
  fillShape(g, discPath(curve, 164, 30), t.core, 0.9);
  weave(g, 'rgba(11,18,32,0.05)', back ? 0.3 : -0.3);
  fillD(g, 'M0 742H768V768H0Z', INK, 0.85);
}
function slipstreamShortsBody(g, t, back) {
  fillRect(g, INK);
  const curve = back ? [240, 0, 150, 360, 268, 768] : [520, 0, 606, 360, 494, 768];
  g.save(); g.shadowColor = t.glow; g.shadowBlur = 22;
  fillShape(g, discPath(curve, 150, 26), t.core, 0.85);
  g.restore();
  weave(g, 'rgba(255,255,255,0.03)', back ? 0.3 : -0.3);
  fillD(g, 'M0 750H768V768H0Z', PEARL, 0.8);
}

function shirtCanvas(t, number, design) {
  const num = String(number).padStart(2, '0');
  const c = makeCanvas(); const g = c.getContext('2d');
  for (let back = 0; back <= 1; back++) {
    g.save(); g.translate(PANEL * back, 0);
    g.beginPath(); g.rect(0, 0, PANEL, PANEL); g.clip();
    const cy = back ? 432 : 470, size = back ? 342 : 220;
    if (design === 'apogee') { apogeeShirtBody(g, t, back); apogeeNumeral(g, num, 384, cy, size, t); }
    else if (design === 'slipstream') { slipstreamShirtBody(g, t, back); slipstreamNumeral(g, num, 384, cy, size, t); }
    else { relayShirtBody(g, t, back); relayNumeral(g, num, 384, cy, size, t); }
    if (back) {
      const ring = design === 'apogee' ? t.deep : t.core;
      if (design === 'slipstream') { g.save(); g.shadowColor = t.glow; g.shadowBlur = 16; orbitRingFront(g, ring, 6, 0.75); g.restore(); }
      else orbitRingFront(g, design === 'relay' ? t.pop : ring, design === 'relay' ? 7 : 6, design === 'relay' ? 0.6 : 0.55);
    }
    g.restore();
  }
  return c;
}
function shortsCanvas(t, design) {
  const c = makeCanvas(); const g = c.getContext('2d');
  for (let back = 0; back <= 1; back++) {
    g.save(); g.translate(PANEL * back, 0);
    g.beginPath(); g.rect(0, 0, PANEL, PANEL); g.clip();
    if (design === 'apogee') apogeeShortsBody(g, t, back);
    else if (design === 'slipstream') slipstreamShortsBody(g, t, back);
    else relayShortsBody(g, t, back);
    g.restore();
  }
  return c;
}
function gear(design, t) {
  if (design === 'apogee') return { trim: t.core, sock: PEARL, shoe: INK, sole: t.core };
  if (design === 'slipstream') return { trim: t.core, sock: INK, shoe: t.core, sole: PEARL };
  return { trim: INK, sock: INK, shoe: PEARL, sole: t.core };
}

export function orbitKit(team, number, design) {
  const t = TEAMS[team];
  return {
    shirt: shirtCanvas(t, number, design),
    shorts: shortsCanvas(t, design),
    ...gear(design, t),
  };
}
