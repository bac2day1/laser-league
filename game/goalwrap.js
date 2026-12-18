// Goal wraps, designed like a team-kit livery: real VDL artwork (logo, Solar Cut, slashes, tagline, team name) laid out per surface, then printed on the posts and the scoreboard bar.
// Each surface has a colour print and a matching "glow" print (only the lit inks). The glow print is the emissive map, so gold, white and team inks read as backlit vinyl.
// Still most of the time. On a goal surge goes 1 -> 0: every ink flares and a light band climbs the frame.

const GOLD = '#ffbf32', RAD = Math.PI / 180, sk = (d) => Math.tan(d * RAD);
export const TEAM_INK = { cyan: { name: 'CYAN', hex: '#19e3ff' }, orange: { name: 'ORANGE', hex: '#ff8a1f' } };
export const WRAP_DIRS = { kit: 'Team Kit', flare: 'Solar Flare' };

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

const SIZES = { postFront: [360, 1200], postSide: [390, 1200], postTop: [390, 360], barFront: [2370, 570], barSide: [390, 570], barTop: [2370, 390] };
const SURFACES = Object.keys(SIZES);

// mode 'color' paints the whole print; 'glow' paints only the lit inks onto black
function paint(surface, dir, team, mode) {
  const [W, H] = SIZES[surface], cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d'), C = mode === 'color', warm = dir === 'flare';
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
export function createWrap(THREE, dir, env, teamKey = 'cyan') {
  const surge = { value: 0 }, mats = {}, tex = {}, art = {};
  const mk = (map, glow) => {
    const m = new THREE.MeshStandardMaterial({ color: '#ffffff', map, emissive: '#ffffff', emissiveMap: glow, emissiveIntensity: 0.38, roughness: 0.4, metalness: 0.5, envMap: env, envMapIntensity: 0.75 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uSurge = surge;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWy;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWy = (modelMatrix * vec4(position, 1.0)).y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWy; uniform float uSurge;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float sAge = 1.0 - uSurge, sw = exp(-pow((vWy - (sAge * 9.5 - 1.5)) / 0.7, 2.0)) * step(0.001, uSurge);
        float lum = dot(totalEmissiveRadiance, vec3(0.333));
        totalEmissiveRadiance *= 1.0 + uSurge * uSurge * 4.5 + sw * 6.0;
        totalEmissiveRadiance += vec3(1.0, 0.86, 0.55) * sw * (0.05 + lum * 1.2);`);
    };
    m.customProgramCacheKey = () => 'goalwrap-print';
    return m;
  };
  const draw = (key) => {
    const t = TEAM_INK[key];
    for (const s of SURFACES) {
      const c = paint(s, dir, t, 'color'), g = paint(s, dir, t, 'glow'); art[s] = c;
      if (!tex[s]) {
        const tc = new THREE.CanvasTexture(c), tg = new THREE.CanvasTexture(g);
        for (const q of [tc, tg]) { q.colorSpace = THREE.SRGBColorSpace; q.anisotropy = 8; }
        tex[s] = { c: tc, g: tg }; mats[s] = mk(tc, tg);
      } else { tex[s].c.image = c; tex[s].g.image = g; tex[s].c.needsUpdate = tex[s].g.needsUpdate = true; }
    }
  };
  draw(teamKey);
  // BoxGeometry material order: +x, -x, +y, -y, +z, -z
  return {
    postMats: () => [mats.postSide, mats.postSide, mats.postTop, mats.postTop, mats.postFront, mats.postFront],
    barMats: () => [mats.barSide, mats.barSide, mats.barTop, mats.barTop, mats.barFront, mats.barFront],
    setTeam: draw, setSurge: (v) => { surge.value = v; }, art, mats,
    dispose: () => { for (const s of SURFACES) { tex[s].c.dispose(); tex[s].g.dispose(); mats[s].dispose(); } },
  };
}
export { SURFACES, SIZES };
