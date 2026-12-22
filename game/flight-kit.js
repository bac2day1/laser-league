const PANEL = 768;
const INK = '#0a1420';
const PEARL = '#f2f6f8';
const TEAMS = [
  { core: '#19e3ff', deep: '#065b79', pop: '#bdf6ff' }, // 0: Cyan
  { core: '#ff8a1f', deep: '#9b3816', pop: '#ffd9ad' }, // 1: Orange
];

function makeCanvas() {
  const c = document.createElement('canvas');
  c.width = PANEL * 2; c.height = PANEL;
  return c;
}

function fillPath(g, d, color, alpha = 1) {
  g.save(); g.globalAlpha = alpha; g.fillStyle = color; g.fill(new Path2D(d)); g.restore();
}
function strokePath(g, d, color, width, alpha = 1) {
  g.save(); g.globalAlpha = alpha; g.lineWidth = width; g.strokeStyle = color; g.stroke(new Path2D(d)); g.restore();
}
// Mirrors whatever `draw` paints across the local panel's own vertical centre (x=384).
function mirrored(g, draw) {
  g.save(); g.translate(PANEL, 0); g.scale(-1, 1); draw(); g.restore();
}
// Faint concentric arcs read as a woven knit sheen up close and vanish from the stands.
function sheen(g, color) {
  for (let i = 0; i < 9; i++) {
    g.beginPath(); g.ellipse(40, 820, 560 + i * 26, 420 + i * 24, -0.5, 0, Math.PI * 2);
    g.lineWidth = 2; g.strokeStyle = color; g.stroke();
  }
}
function setNumeralFont(g, size) {
  g.font = `700 ${size}px Rajdhani, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
}

// relay — broad, forward-leaning bold numeral (the "classic court number", sped up).
function relayNumeral(g, text, cx, cy, size, fill, keyline) {
  g.save(); g.translate(cx, cy); g.scale(1.1, 1); g.transform(1, 0, -0.12, 1, 0, 0);
  setNumeralFont(g, size);
  g.lineWidth = size * 0.07; g.strokeStyle = keyline; g.strokeText(text, 0, 0);
  g.fillStyle = fill; g.fillText(text, 0, 0);
  g.restore();
}
// apogee — the numeral splits at its apex: ink above the peak, team-deep below, pearl keyline.
function apogeeNumeral(g, text, cx, cy, size, ink, deep, pearl) {
  setNumeralFont(g, size);
  g.lineWidth = size * 0.05; g.strokeStyle = ink; g.strokeText(text, cx, cy);
  g.fillStyle = deep; g.fillText(text, cx, cy);
  g.save(); g.beginPath(); g.rect(cx - size, cy - size, size * 2, size * 0.5); g.clip();
  g.fillStyle = ink; g.fillText(text, cx, cy);
  g.restore();
  // Overshoot is invisible: apogee's field is pearl, same tone as this keyline.
  g.fillStyle = pearl; g.fillRect(cx - size * 0.56, cy - size * 0.018, size * 1.12, size * 0.036);
}
// slipstream — hollow vector numeral: pearl body traced in team-core, fast and technical.
function slipstreamNumeral(g, text, cx, cy, size, pearl, core) {
  setNumeralFont(g, size);
  g.lineWidth = size * 0.1; g.strokeStyle = core; g.strokeText(text, cx, cy);
  g.fillStyle = pearl; g.fillText(text, cx, cy);
}

function relayShirtBody(g, t) {
  fillPath(g, 'M0 0H768V768H0Z', t.core);
  const shoulder = 'M480 0L768 0L768 170L220 340Z';
  fillPath(g, shoulder, INK); strokePath(g, shoulder, t.pop, 5);
  const heel = 'M0 768L0 598L228 480L300 596L118 768Z';
  fillPath(g, heel, INK); strokePath(g, heel, t.pop, 5);
  sheen(g, 'rgba(10,20,32,0.06)');
  fillPath(g, 'M0 700H768V708H0Z', t.pop);
  fillPath(g, 'M0 708H768V768H0Z', INK);
}
function apogeeShirtBody(g, t) {
  fillPath(g, 'M0 0H768V768H0Z', PEARL);
  const yoke = 'M0 0H768V130Q384 230 0 130Z';
  fillPath(g, yoke, t.core); strokePath(g, 'M0 130Q384 230 768 130', INK, 3, 0.5);
  const heelWedge = 'M0 768L0 660L92 706L62 768Z';
  fillPath(g, heelWedge, t.core); mirrored(g, () => fillPath(g, heelWedge, t.core));
  fillPath(g, 'M0 745H768V768H0Z', INK, 0.9);
  sheen(g, 'rgba(242,246,248,0.4)');
}
function slipstreamShirtBody(g, t) {
  fillPath(g, 'M0 0H768V768H0Z', INK);
  for (let i = 0; i < 3; i++) {
    strokePath(g, `M${40 + i * 26} 40Q320 ${160 + i * 40} 700 ${360 + i * 70}`, t.core, 6 - i, 0.85 - i * 0.18);
  }
  fillPath(g, 'M0 748Q384 762 768 748L768 768L0 768Z', PEARL, 0.9);
  sheen(g, 'rgba(255,255,255,0.05)');
}

function relayShortsBody(g, t) {
  fillPath(g, 'M0 0H768V768H0Z', t.core);
  fillPath(g, 'M0 0H768V32H0Z', INK);
  const panel = 'M0 285L150 285L120 650L58 768L0 768Z';
  fillPath(g, panel, INK); strokePath(g, panel, t.pop, 4);
  mirrored(g, () => { fillPath(g, panel, INK); strokePath(g, panel, t.pop, 4); });
  strokePath(g, 'M384 285Q402 500 384 768', 'rgba(10,20,32,0.3)', 3);
  fillPath(g, 'M0 726H768V768H0Z', INK);
  sheen(g, 'rgba(10,20,32,0.06)');
}
function apogeeShortsBody(g, t) {
  fillPath(g, 'M0 0H768V768H0Z', PEARL);
  fillPath(g, 'M0 0H768V150Q384 210 0 150Z', t.core);
  strokePath(g, 'M0 150Q384 210 768 150', INK, 3, 0.5);
  strokePath(g, 'M384 285Q402 500 384 768', 'rgba(10,20,32,0.18)', 2);
  fillPath(g, 'M0 745H768V768H0Z', INK, 0.9);
  sheen(g, 'rgba(242,246,248,0.4)');
}
function slipstreamShortsBody(g, t) {
  fillPath(g, 'M0 0H768V768H0Z', INK);
  fillPath(g, 'M40 285L170 285L230 768L96 768Z', t.core);
  strokePath(g, 'M384 285Q402 500 384 768', 'rgba(242,246,248,0.15)', 2);
  fillPath(g, 'M0 748Q384 762 768 748L768 768L0 768Z', PEARL, 0.9);
  sheen(g, 'rgba(255,255,255,0.05)');
}

function shirtCanvas(t, number, design) {
  const num = String(number).padStart(2, '0');
  const c = makeCanvas(); const g = c.getContext('2d');
  for (let back = 0; back <= 1; back++) {
    g.save(); g.translate(PANEL * back, 0);
    g.beginPath(); g.rect(0, 0, PANEL, PANEL); g.clip();
    const cy = back ? 430 : 468, size = back ? 352 : 232;
    if (design === 'apogee') { apogeeShirtBody(g, t); apogeeNumeral(g, num, 384, cy, size, INK, t.deep, PEARL); }
    else if (design === 'slipstream') { slipstreamShirtBody(g, t); slipstreamNumeral(g, num, 384, cy, size, PEARL, t.core); }
    else { relayShirtBody(g, t); relayNumeral(g, num, 384, cy, size, INK, t.pop); }
    g.restore();
  }
  return c;
}
function shortsCanvas(t, design) {
  const c = makeCanvas(); const g = c.getContext('2d');
  for (let back = 0; back <= 1; back++) {
    g.save(); g.translate(PANEL * back, 0);
    g.beginPath(); g.rect(0, 0, PANEL, PANEL); g.clip();
    if (design === 'apogee') apogeeShortsBody(g, t);
    else if (design === 'slipstream') slipstreamShortsBody(g, t);
    else relayShortsBody(g, t);
    g.restore();
  }
  return c;
}
function gear(design, t) {
  if (design === 'apogee') return { trim: t.core, sock: PEARL, shoe: INK, sole: t.core };
  if (design === 'slipstream') return { trim: t.core, sock: INK, shoe: t.core, sole: PEARL };
  return { trim: INK, sock: INK, shoe: PEARL, sole: t.core };
}

export function flightKit(team, number, design) {
  const t = TEAMS[team];
  return {
    shirt: shirtCanvas(t, number, design),
    shorts: shortsCanvas(t, design),
    ...gear(design, t),
  };
}
