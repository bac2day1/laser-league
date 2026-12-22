// SIGNAL: one disc, three moments of a throw. Artwork is laid out in millimetres of
// cloth, so a disc that leaves the jersey hem lands in the right place on the shorts.
const ink = '#0a1024', pearl = '#f7f5ee', gold = '#ffc53a';
const teams = [
  { core: '#00d3ee', deep: '#0068c4', light: '#a5f3ff' },
  { core: '#ff6b16', deep: '#c8260f', light: '#ffc98f' },
];

// GIRTH is optical: slightly under the true chest, so a circle still looks round once worn.
const GIRTH = 1500, BACK = GIRTH / 2, SHIRT = 603, WAIST = 595, SHORTS = 216, HIP = 660;
const TAU = Math.PI * 2, DISC = 17, COUNT = 28;

// Path, loose disc x and y, advance, then the stroke that replaces the disc after digit one.
// Each number throws a single disc: the terminal of its first digit has left the hand.
const glyphs = {
  0: ['M50 14.5A35.5 35.5 0 0 1 85.5 50V90A35.5 35.5 0 0 1 14.5 90V50A35.5 35.5 0 0 1 50 14.5Z', 50, 70, 100],
  1: ['M58 0V125.5M14 125.5H102', 22, 25, 102, 'M58 14L22 32'],
  2: ['M25 25A35.5 35.5 0 0 1 79 71L30 125.5H100', 14.5, 52, 100],
  3: ['M27 21C48 7 85 14 85 41C85 60 70 68 46 68C72 68 87 78 87 97C87 128 42 133 13 112', 14.5, 44, 102],
  4: ['M52 0L17 93.5H66M66 44V140', 101, 93.5, 116, 'M66 93.5H112'],
  5: ['M96 14.5H29L24 62C50 48 86 58 86 91C86 119 58 130 33 121', 14.5, 101, 102],
  6: ['M59 14.5C27 18 14.5 50 14.5 90A35.5 35.5 0 1 0 85.5 90A35.5 35.5 0 1 0 14.5 90', 86, 21, 101],
  7: ['M37 14.5H84L42 140', 14.5, 14.5, 102, 'M2 14.5H40'],
  8: ['M50 14.5C94 14.5 94 67 50 67C6 67 6 14.5 50 14.5ZM50 67C98 67 98 125.5 50 125.5C2 125.5 2 67 50 67Z', 50, 96, 100],
  9: ['M41 125.5C73 122 85.5 90 85.5 50A35.5 35.5 0 1 0 14.5 50A35.5 35.5 0 1 0 85.5 50', 14, 119, 100],
};

function dot(g, x, y, r) {
  g.moveTo(x + r, y);
  g.arc(x, y, r, 0, TAU);
}

function circle(g, x, y, r, color) {
  g.fillStyle = color;
  g.beginPath();
  dot(g, x, y, r);
  g.fill();
}

// The fine rings moulded into a real disc's shoulder, knitted tone on tone.
function grooves(g, x, y, r, color) {
  g.strokeStyle = color;
  g.lineWidth = 1.5;
  g.beginPath();
  for (let i = 1; i < 5; i++) dot(g, x, y, r - i * (5 + i * 2));
  g.stroke();
}

// Beads around the rim, 28 to a full turn. The wearer's number is how many are lit.
function count(g, x, y, r, number, lit, unlit, start, turn = TAU) {
  for (let i = 0; i < COUNT; i++) {
    const a = start + i * turn / COUNT, on = i < number;
    circle(g, x + Math.cos(a) * r, y + Math.sin(a) * r, on ? 4.6 : 2.4, on ? lit : unlit);
  }
}

function numeral(g, number, x, y, height, body, loose, line) {
  const set = [...String(number)].map(d => glyphs[d]);
  const gap = 13, width = set.reduce((w, d) => w + d[3], gap * (set.length - 1));
  g.save();
  g.translate(x, y);
  g.scale(height / 140, height / 140);
  g.translate(-width / 2, -70);
  for (const [i, [d, dx, dy, advance, joined = '']] of set.entries()) {
    const path = new Path2D(i ? d + joined : d);
    g.lineJoin = 'round';
    g.strokeStyle = body; g.lineWidth = DISC * 2; g.stroke(path);
    g.strokeStyle = line + '80'; g.lineWidth = 1.2; g.stroke(path);
    if (!i) {
      circle(g, dx, dy, DISC, loose);
      g.beginPath(); dot(g, dx, dy, DISC * .62); g.stroke();
    }
    g.translate(advance + gap, 0);
  }
  g.restore();
}

// Relay, the exchange: two discs overlap, and the catch between them turns gold.
function relay(g, { core, deep }, number) {
  const pass = (x, side, y, height, r, thigh) => {
    const px = x + side * 130, py = y + 45, dx = x - side * 175;
    circle(g, px, py, r, pearl);
    grooves(g, px, py, r, deep + '60');
    circle(g, dx, thigh, 290, deep);
    grooves(g, dx, thigh, 290, core + '90');
    g.save();
    g.beginPath(); dot(g, px, py, r); g.clip();
    circle(g, dx, thigh, 290, gold);
    g.restore();
    // The number stays ink, but its loose disc takes the opposite color of the cloth.
    numeral(g, number, x, y, height, ink, pearl, core);
    g.save();
    g.beginPath(); dot(g, px, py, r); g.clip();
    numeral(g, number, x, y, height, ink, core, pearl);
    g.restore();
  };
  pass(0, 1, 258, 185, 232, 655);
  count(g, 130, 303, 212, number, ink, deep, -2.3, 4.4);
  pass(BACK, -1, 285, 240, 262, 700);
}

// Apogee, the peak: a disc lifts off the horizon and hangs above its own echoes.
function apogee(g, { core, deep }, number) {
  const climb = (x, y, r, side, height) => {
    circle(g, x, 1000, 385, core);
    grooves(g, x, 1000, 385, deep);
    for (const [dx, dy, weight, color] of [[84, 110, 10, ink], [54, 78, 16, deep], [26, 42, 24, core]]) {
      circle(g, x + side * dx, y + dy, r, color);
      circle(g, x + side * (dx - weight * .5), y + dy - weight, r + 1, pearl);
    }
    circle(g, x, y, r, core);
    grooves(g, x, y, r, deep + '80');
    count(g, x, y, r - 13, number, ink, pearl, -Math.PI / 2);
    numeral(g, number, x, y, height, ink, pearl, core);
  };
  climb(0, 277, 188, -1, 168);
  climb(BACK, 264, 222, 1, 210);
}

// Slipstream, the stolen sun: total eclipse, with the corona knitted as a halftone.
function slipstream(g, { core, deep, light }, number) {
  const eclipse = (x, y, r, side) => {
    const sx = x - side * 42, sy = y + 34;
    for (let ring = 1; ring < 13; ring++) {
      g.fillStyle = ring < 5 ? core : deep;
      g.beginPath();
      for (let i = 0; i < 90; i++) {
        const a = (i + ring % 2 / 2) * TAU / 90;
        const lean = .5 + .5 * Math.cos(a - Math.atan2(34, -side * 42));
        const size = 8.4 * lean - ring * .56;
        if (size > .8) dot(g, sx + Math.cos(a) * (r + ring * 15), sy + Math.sin(a) * (r + ring * 15), size);
      }
      g.fill();
    }
    circle(g, sx, sy, r, core);
    grooves(g, sx, sy, r, light);
    circle(g, x, y, r - 4, ink);
  };
  // The light returns at the hem of the shorts, dot by dot.
  for (let row = 0; row < 9; row++) {
    g.fillStyle = row < 5 ? core : deep;
    g.beginPath();
    for (let i = -48; i < 144; i++) dot(g, (i + row % 2 / 2) * BACK / 48, 808 - row * 13.5, 8.6 - row * .92);
    g.fill();
  }
  eclipse(0, 285, 218, 1);
  count(g, 0, 285, 196, number, gold, '#53627f', 2);
  numeral(g, number, 0, 281, 185, pearl, gold, ink);
  eclipse(BACK, 290, 248, -1);
  numeral(g, number, BACK, 288, 240, pearl, gold, ink);
}

function sheet(width, height, color) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const g = canvas.getContext('2d');
  g.fillStyle = color;
  g.fillRect(0, 0, width, height);
  return [canvas, g];
}

function cutShirt(art, palette, number, color) {
  const [canvas, g] = sheet(2048, 1024, color);
  g.scale(2048 / GIRTH, 1024 / SHIRT);
  // Repeat once either side so artwork passes through the side seams.
  for (const turn of [-GIRTH, GIRTH, 0]) {
    g.save(); g.translate(BACK / 2 + turn, 0); art(g, palette, number); g.restore();
  }
  return canvas;
}

function cutShorts(art, palette, number, color) {
  const [canvas, g] = sheet(1024, 512, color);
  g.scale(1024 / (HIP * 2), 512 / SHORTS);
  for (const side of [0, 1]) {
    g.save();
    g.beginPath(); g.rect(side * HIP, 0, HIP, SHORTS); g.clip();
    g.translate((side + .5) * HIP - side * BACK, -WAIST);
    art(g, palette, number);
    g.restore();
  }
  return canvas;
}

export function signalKit(team, number, design) {
  const palette = teams[team], { core } = palette;
  const away = design === 'apogee', dark = design === 'slipstream';
  const art = away ? apogee : dark ? slipstream : relay;
  const cloth = away ? pearl : dark ? ink : core;
  return {
    shirt: cutShirt(art, palette, number, cloth),
    shorts: cutShorts(art, palette, number, cloth),
    trim: away || dark ? core : ink,
    sleeve: cloth,
    tights: ink,
    shoe: away || dark ? core : pearl,
    sole: gold,
  };
}
