const ink = '#09162c', pearl = '#f5faff';
const teams = [
  { core: '#00d9f1', deep: '#007bbd', light: '#9affef' },
  { core: '#ff721c', deep: '#d62e19', light: '#ffda76' },
];

function field(g, top, bottom) {
  const dye = g.createLinearGradient(0, 100, 0, 768);
  dye.addColorStop(0, top);
  dye.addColorStop(1, bottom);
  g.fillStyle = dye;
  g.fillRect(0, 0, 768, 768);
}

function panel(g, color, outline) {
  g.fillStyle = color;
  g.fill(new Path2D(outline));
}

// Staggered knit eyelets confined to the ventilation panels.
function mesh(g, outline) {
  g.save();
  g.clip(new Path2D(outline));
  g.fillStyle = '#02102336';
  g.beginPath();
  for (let y = 6; y < 768; y += 12) {
    for (let x = y % 24; x < 768; x += 24) {
      g.moveTo(x + 3, y);
      g.ellipse(x, y, 3, 4, .45, 0, Math.PI * 2);
    }
  }
  g.fill();
  g.restore();
}

function digits(g, number, color, back) {
  const text = String(number);
  g.save();
  g.font = '700 320px Rajdhani, sans-serif';
  const m = g.measureText(text);
  const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  const height = back ? 238 : 168;
  const width = text.length === 1 ? height * .57 : back ? 220 : 180;
  // Fit the actual ink, including the slight forward rake, inside the flat reading zone.
  g.translate(back ? 1152 : 384, back ? 369 : 351);
  g.transform(1, 0, -.06, 1, 0, 0);
  g.scale(width / w, height / h);
  g.fillStyle = color;
  g.fillText(text, m.actualBoundingBoxLeft - w / 2, h / 2 - m.actualBoundingBoxDescent);
  g.restore();
}

function wrap(paint, palette, number, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 768;
  const g = canvas.getContext('2d');
  paint(g, palette);
  // Reverse the pattern pieces at the side seams, but print each number face-on.
  g.save();
  g.translate(1536, 0);
  g.scale(-1, 1);
  g.drawImage(canvas, 0, 0, 768, 768, 0, 0, 768, 768);
  g.restore();
  if (number !== undefined) {
    digits(g, number, color, false);
    digits(g, number, color, true);
  }
  return canvas;
}

// Relay: two offset banks, with the lower one opening into the dark shorts.
function relayShirt(g, { core, deep, light }) {
  field(g, core, deep);
  panel(g, core, 'M0 0H768V212L547 485L0 699Z');
  panel(g, deep, 'M0 0H294L226 108L0 366Z');
  mesh(g, 'M0 0H294L226 108L0 366Z');
  panel(g, ink, 'M0 0H272L198 92L0 257ZM768 0H558L768 150Z');
  panel(g, light, 'M0 257L198 92L106 191L0 279Z');
  panel(g, light, 'M768 190L533 495L312 611L518 483Z');
  panel(g, ink, 'M768 228L554 510L302 647L0 745V768H768Z');
  panel(g, deep, 'M768 378L596 551L430 625L578 537Z');
}

function relayShorts(g, { core, deep, light }) {
  field(g, '#182c47', ink);
  panel(g, deep, 'M0 54L199 380L256 768H0ZM768 54L612 291L526 768H768Z');
  panel(g, core, 'M0 108L156 388L222 768H0ZM768 108L644 316L556 768H768Z');
  panel(g, light, 'M0 108L156 388L202 651L137 401ZM768 108L644 316L590 591L662 326Z');
}

// Apogee: a continuous team-color shoulder saddle and an inverted arc at the hips.
function apogeeShirt(g, { core, deep, light }) {
  field(g, pearl, '#d6e5ef');
  panel(g, '#b9cfdc', 'M0 372Q182 502 219 768H0ZM768 372Q586 502 549 768H768Z');
  mesh(g, 'M0 372Q182 502 219 768H0ZM768 372Q586 502 549 768H768Z');
  panel(g, deep, 'M0 0H768V479C574 440 576 182 384 182S194 440 0 479Z');
  panel(g, core, 'M0 0H768V407C588 360 565 166 384 166S180 360 0 407Z');
  panel(g, light, 'M0 407C146 369 196 234 296 186C204 247 149 396 0 421Z M768 407C622 369 572 234 472 186C564 247 619 396 768 421Z');
  panel(g, core, 'M0 494Q136 566 180 768H0ZM768 494Q632 566 588 768H768Z');
}

function apogeeShorts(g, { core, deep }) {
  field(g, core, deep);
  panel(g, ink, 'M0 73C149 203 128 605 324 768H0ZM768 73C619 203 640 605 444 768H768Z');
  panel(g, pearl, 'M0 108C113 236 97 602 270 768H0ZM768 108C655 236 671 602 498 768H768Z');
}

// Slipstream: one long off-axis lane carries over the waist onto the same thigh.
function slipstreamShirt(g, { core, deep, light }) {
  field(g, '#152944', '#060f20');
  panel(g, deep, 'M99 0H335Q60 240 272 768H83Q-22 338 99 0Z');
  panel(g, core, 'M150 0H308Q49 308 249 768H137Q-19 333 150 0Z');
  panel(g, light, 'M282 0H308Q145 194 169 453Q119 194 282 0Z');
  panel(g, deep, 'M768 130C595 315 541 525 508 768H768Z');
  mesh(g, 'M768 130C595 315 541 525 508 768H768Z');
  panel(g, core, 'M768 188Q594 427 548 768H768Z');
  panel(g, ink, 'M768 320Q658 550 631 768H768Z');
}

function slipstreamShorts(g, { core, deep, light }) {
  field(g, ink, '#192d49');
  panel(g, deep, 'M83 0H272Q341 315 116 768H0V607Q125 286 83 0Z');
  panel(g, core, 'M137 0H249Q302 338 74 768H0V694Q169 330 137 0Z');
  panel(g, light, 'M74 768H44Q207 462 241 232Q208 525 74 768Z');
  panel(g, deep, 'M508 0H768V495Q611 326 508 0Z');
  panel(g, core, 'M548 0H631Q678 235 768 359V431Q610 252 548 0Z');
}

export function vectorKit(team, number, design) {
  const palette = teams[team];
  const { core } = palette;
  const away = design === 'apogee', dark = design === 'slipstream';
  return {
    shirt: wrap(away ? apogeeShirt : dark ? slipstreamShirt : relayShirt, palette, number, dark ? pearl : ink),
    shorts: wrap(away ? apogeeShorts : dark ? slipstreamShorts : relayShorts, palette),
    trim: dark ? core : ink,
    sleeve: away ? core : ink,
    tights: '#080b12',
    shoe: away ? ink : dark ? core : pearl,
    sole: dark ? pearl : core,
  };
}
