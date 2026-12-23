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

function digits(g, number, color, back, piping) {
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
  if (piping) {
    g.lineJoin = 'round';
    for (const [lineWidth, strokeStyle] of [[28, ink], [19, piping], [11, ink]]) {
      g.lineWidth = lineWidth;
      g.strokeStyle = strokeStyle;
      g.strokeText(text, m.actualBoundingBoxLeft - w / 2, h / 2 - m.actualBoundingBoxDescent);
    }
  }
  g.fillStyle = color;
  g.fillText(text, m.actualBoundingBoxLeft - w / 2, h / 2 - m.actualBoundingBoxDescent);
  g.restore();
}

function wrap(paint, palette, number, color, piping) {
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
    digits(g, number, color, false, piping);
    digits(g, number, color, true, piping);
  }
  return canvas;
}

const gilt = '#ffce70';

function mirrored(g, draw) {
  for (const sign of [-1, 1]) {
    g.save();
    g.translate(384, 0);
    g.scale(sign, 1);
    draw();
    g.restore();
  }
}

function rally(g, { core, deep, light }, shorts) {
  field(g, core, deep);
  if (shorts) {
    mirrored(g, () => {
      panel(g, ink, 'M215 0H384V768H273L185 571 252 480Z');
      panel(g, '#ff4059', 'M202 0H214L189 424 158 503Z');
      for (let i = 0; i < 11; i++) {
        g.fillStyle = pearl;
        g.fillRect(254 + i % 2 * 45, i * 72, 45, 72);
      }
    });
    return;
  }
  g.save();
  g.transform(1, -.48, 0, 1, 0, 472);
  panel(g, ink, 'M0 -126H768V153H0Z');
  panel(g, light, 'M0 -104H768V-92H0Z M0 138H768V142H0Z');
  panel(g, '#ff4059', 'M0 164H768V188H0Z');
  for (let y = 0; y < 4; y++) for (let x = y % 2; x < 16; x += 2) {
    g.fillStyle = pearl;
    g.globalAlpha = x >= 5 && x <= 10 ? .23 : 1;
    g.fillRect(x * 48, y * 48 - 80, 48, 48);
  }
  g.restore();
  panel(g, ink, 'M0 0H144L0 291Z M768 768H620L768 455Z');
  mesh(g, 'M0 0H144L0 291Z M768 768H620L768 455Z');
}

function decibel(g, { core, light }, shorts) {
  field(g, '#16112e', '#260e4b');
  const spectrum = g.createLinearGradient(0, 218, 0, 740);
  spectrum.addColorStop(0, light);
  spectrum.addColorStop(.43, core);
  spectrum.addColorStop(.82, '#bf48e6');
  spectrum.addColorStop(1, '#ff5485');
  mirrored(g, () => {
    if (!shorts) {
      panel(g, core, 'M28 0H384V207L208 134 112 154Z');
      panel(g, ink, 'M104 0H271L384 122 187 65Z');
    }
    for (let i = 0; i < 16; i++) {
      const h = Math.round(7 + i * .84 + Math.sin(i * 1.32) * 4 + (shorts ? 4 : 0));
      g.fillStyle = spectrum;
      for (let j = 0; j < h; j++) g.fillRect(i * 24 + 2, 753 - j * 24, 20, 19);
      g.fillStyle = pearl;
      g.fillRect(i * 24 + 2, 734 - h * 24, 20, 6);
    }
  });
}

function voltage(g, { core, deep, light }) {
  field(g, '#242447', '#0c0d24');
  mirrored(g, () => {
    panel(g, deep, 'M114 0H384V768H35L230 402 116 461 214 203Z');
    panel(g, core, 'M149 0H380L252 284 356 231 95 768 214 386 107 432 233 123Z');
    panel(g, light, 'M282 0H319L175 363 283 313 95 768 235 365 130 408Z');
    panel(g, '#b88aff', 'M57 0H127L189 174 71 395 144 172Z M195 768L384 378V487L290 650 340 623 274 768Z');
    mesh(g, 'M199 768L384 408V768Z');
  });
}

function undertow(g, { core, deep, light }, shorts) {
  field(g, '#0d2445', '#12275a');
  mirrored(g, () => {
    for (let y = 0; y < 7; y++) {
      g.save();
      g.translate(0, y * 96 + (shorts ? 105 : 314));
      panel(g, y % 2 ? deep : core, 'M0 248C158 258 164 71 271 38Q370 5 384 122V420H0Z');
      panel(g, light, 'M0 248C158 258 164 71 271 38Q370 5 384 122Q322 63 289 113Q303 70 344 75C223 24 208 269 0 248');
      panel(g, pearl, 'M232 86C302 -16 388 27 369 93Q352 56 331 60L326 78Q307 54 285 88Q288 60 232 86');
      for (let i = 0; i < 4; i++) {
        g.translate(0, 14);
        panel(g, '#12244f99', 'M29 249Q125 260 205 134Q129 266 29 249');
      }
      g.restore();
    }
    panel(g, core, 'M149 0H384V241Q268 231 149 0');
    panel(g, '#ff94a1', 'M129 0Q228 225 384 259Q209 238 115 0');
  });
}

function hanami(g, { deep, core }, shorts) {
  field(g, '#fff7e8', '#f3d4de');
  panel(g, core, 'M0 0H286L0 579Z M768 214Q631 531 262 768H768Z');
  panel(g, deep, 'M0 0H158L0 524Z M768 380Q680 637 360 768H768Z');
  g.save();
  if (shorts) g.transform(.66, 0, 0, 1, 270, 0);
  panel(g, '#48253e', 'M768 704Q633 649 518 582L383 562 492 561 324 499 417 523 374 473 426 531 558 560 567 307 486 234 571 289 627 112 586 328 585 561Z');
  for (const [x, y, r] of [[552,542,67],[429,493,30],[578,343,43],[607,205,37],[510,258,21],
    [370,552,27],[322,501,38],[656,590,28],[192,153,44],[128,239,26],[98,91,23]]) {
    if (shorts && x < 300) continue;
    g.save();
    g.translate(x, y);
    g.rotate(y);
    g.scale(r / 50, r / 50);
    for (let i = 0; i < 5; i++) {
      g.rotate(Math.PI * .4);
      panel(g, i % 2 ? '#fc6d97' : '#ffadca', 'M0 3Q-38 -33 -9 -54L0 -46 10 -54Q34 -27 0 3');
      panel(g, '#a11f55', 'M0 0L-6 -32 6 -11Z');
    }
    g.fillStyle = gilt;
    g.beginPath(); g.arc(0, 0, 9, 0, 7); g.fill();
    g.restore();
  }
  g.restore();
  if (shorts) panel(g, ink, 'M0 0H768V48H0Z');
}

function regalia(g, { core, deep }, shorts) {
  field(g, '#241a38', '#090c1d');
  mirrored(g, () => {
    panel(g, deep, 'M143 0H384V768H236L155 568 277 332Z');
    panel(g, core, 'M219 0H384V768H327L211 588 324 314Z');
    for (let i = 0; i < 5; i++) {
      g.save();
      g.translate(28 * i, -12 * i);
      panel(g, i % 2 ? '#e3a54f' : '#ffedb1', 'M88 0L201 267 135 170 191 330 89 116 172 229Z M47 768L212 397 156 591 217 519 96 768 174 574 132 635 155 535Z');
      g.restore();
    }
    if (!shorts) panel(g, gilt, 'M0 709L117 546 0 768Z M0 129L116 0H144L0 160Z');
  });
}

const circuitPrints = { rally, decibel, voltage, undertow, hanami, gilt: regalia };

export function circuitKit(team, number, design) {
  const palette = teams[team], paint = circuitPrints[design];
  const trim = design === 'gilt' ? gilt : design === 'hanami' ? '#ff86a1' : palette.light;
  return {
    shirt: wrap(paint, palette, number, pearl, trim),
    shorts: wrap((g, p) => paint(g, p, true), palette),
    trim, sleeve: palette.core, tights: ink, shoe: ink, sole: trim,
  };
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

// The animal panels mirror over the side seams, leaving the chest clear for
// numbers. The same artwork runs down the outside of each short leg.
export function beastKit(team, number, reward) {
  const palette = teams[team];
  const wolf = reward === 'moon-wolf', falcon = reward === 'sun-falcon', stag = reward === 'crowned-stag';
  const metal = wolf ? '#c8eaff' : '#ffca68';
  const base = wolf ? '#25365c' : falcon ? '#471835' : stag ? '#183f3c' : '#073441';
  function paint(g, { core, deep, light }, shorts) {
    field(g, shorts ? ink : base, shorts ? base : ink);
    for (const side of [-1, 1]) {
      g.save();
      g.translate(384, 0);
      g.scale(side, 1);
      if (shorts) g.transform(.8, 0, .09, 1, 27, 0);
      panel(g, deep, 'M81 0H400V768H144L210 506 182 187Z');
      if (wolf) {
        panel(g, core, 'M91 0H400V768H230L319 471 184 551 281 283 189 347Z');
        for (let i = 0; i < 3; i++) {
          panel(g, i === 0 ? metal : light, 'M280 84L313 125 145 306 230 163Z');
          g.translate(38, 56);
        }
      } else if (falcon) {
        for (let i = 0; i < 8; i++) {
          panel(g, i % 2 ? core : light, 'M402 0Q331 108 120 177Q284 32 402 -21Z');
          panel(g, i % 2 ? ink : metal, 'M402 0Q261 78 153 149Q262 50 402 0Z');
          g.translate(11, 93);
        }
      } else if (stag) {
        panel(g, core, 'M121 0H400V768H228L294 498 202 191Z');
        panel(g, base, 'M303 0H400V768H267L324 498 246 191Z');
        panel(g, metal, 'M150 742L261 516 192 377 261 448 251 335 165 201 237 272 182 26 262 183 321 63 273 240 286 366 362 246 287 444 282 539Z');
      } else {
        panel(g, core, 'M84 0H400V768H130Q304 438 84 0Z');
        for (let j = 0; j < 10; j++) for (let i = 0; i < 3; i++) {
          g.save();
          g.translate(186+i*78+j%2*39, j*84-32);
          panel(g, j % 3 === 0 ? metal : light, 'M-38 0Q0 -37 38 0Q36 56 0 81Q-36 56 -38 0');
          panel(g, base, 'M-36 -5Q0 -41 36 -5Q32 42 0 67Q-32 42 -36 -5');
          g.restore();
        }
      }
      g.restore();
    }
  }
  return {
    shirt: wrap(paint, palette, number, pearl),
    shorts: wrap((g, p) => paint(g, p, true), palette),
    sleeve: palette.core, tights: base, trim: metal, shoe: base, sole: metal,
  };
}
