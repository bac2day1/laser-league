// OPT 06 - CRYSTAL GOLEM. Faceted, flat-shaded team-colour crystal plates with strong specular facets, a pulsing energy core (it charges during the throw wind-up),
// glowing cracks, floating shoulder shards and fists, crystal head with slit eyes.
import { G, makeOption, stdBody, fxMat, put, Spr, Spr3, clamp, TAU, addHat, animHat, addStars, animStars, shade } from './_b_common.js';

export const meta = {
  id: 'opt06', name: 'Crystal Golem',
  pitch: 'A faceted gem-armoured guardian: flat-shaded team-colour crystal plates, a glowing chest core that charges with each throw, glowing cracks and floating shard shoulders and fists.',
  refs: 'Monument Valley, Hades (Elysium crystal guardians), Overwatch Orisa/Zarya crystal skins, Steven Universe gems, low-poly Dota arcana',
  tris: 700, drawCalls: 3,
  strengths: ['Premium low-poly gem look, cheapest geometry of the humanoids, and facets catch the studio light beautifully', 'The core is a built-in readability + gameplay signal (charges on wind-up, flashes on release/catch)', 'Floating shard shoulders/fists give silhouette and animation follow-through for free', 'Skins map naturally onto crystal finishes (chrome, ember cracks, holo, frost)'],
  risks: ['Flat shading needs a strong environment map: dull in flat-lit arenas', 'Very geometric: less "cute" than the pod or the cel mech', 'Thin shards shimmer (aliasing) at 40px without MSAA'],
};

const sg = (q, a, b, c) => (q <= 0 ? a : q === 1 ? b : c);
// per class: torso scale [x,y], head scale, shoulder scale, fist scale, shard count
const CP = [
  { ts: [0.85, 1], hs: 1, ss: 0.9, fs: 0.9, n: 2 }, // Runner
  { ts: [1.4, 1.12], hs: 0.85, ss: 1.7, fs: 1.6, n: 4 }, // Smash
  { ts: [0.85, 1.05], hs: 1.05, ss: 0.8, fs: 0.8, n: 2 }, // Ghost
  { ts: [1, 1], hs: 1, ss: 1, fs: 1, n: 3 }, // Shock
  { ts: [0.95, 1], hs: 0.95, ss: 0.9, fs: 0.9, n: 2 }, // Snipe
  { ts: [0.85, 0.95], hs: 0.95, ss: 0.8, fs: 0.85, n: 2 }, // Thief
  { ts: [0.9, 1], hs: 1, ss: 1, fs: 0.95, n: 2 }, // Blade
];

function parts(m, { cls, q }) {
  const c = CP[cls], F = { flat: true }, [tx, ty] = c.ts, hs = c.hs, ghost = cls === 2;
  m.bone('hip', 0, 0.37, 0); m.bone('torso', 0, 0.5, 0, 'hip'); m.bone('head', 0, 0.72, 0, 'torso'); m.bone('core', 0, 0.52, 0.09, 'torso');
  m.bone('thigh0', -0.07, 0.34, 0, 'hip'); m.bone('thigh1', 0.07, 0.34, 0, 'hip'); m.bone('shin0', -0.07, 0.2, 0, 'thigh0'); m.bone('shin1', 0.07, 0.2, 0, 'thigh1');
  m.bone('sh0', -0.25 * tx ** 0.5, 0.62, -0.02); m.bone('sh1', 0.25 * tx ** 0.5, 0.62, -0.02); m.bone('h0', -0.32 * tx ** 0.5, 0.42, 0.06); m.bone('h1', 0.32 * tx ** 0.5, 0.42, 0.06);
  m.bone('bl0', -0.32, 0.42, 0.06, 'h0'); m.bone('bl1', 0.32, 0.42, 0.06, 'h1');
  m.bone('eye0', -0.04, 0.725, 0.085, 'head'); m.bone('eye1', 0.04, 0.725, 0.085, 'head');
  for (let i = 0; i < 3; i++) m.bone('o' + i, 0, 0.55, 0);
  m.bone('fl0', -0.04, 0.4, -0.12, 'torso'); m.bone('fl1', 0.04, 0.4, -0.12, 'torso'); m.bone('halo', 0, 0.012, 0); m.bone('streak', 0, 0.014, 0);
  m.add('fx', G.halo(0.04, 0.3, 0.4, 0, sg(q, 18, 24, 30)), 'halo', { p: [0, 0.012, 0], c: 'glow', a: 0.5 });
  m.add('fx', G.streak(0.5, 0.1), 'streak', { p: [0, 0, -0.08], c: 'glow', a: 0.7 });

  // ---- head: hex crystal + dark front facet + slit eyes ----
  m.add('body', G.bip(0.108 * hs, 6, 0.15 * hs, 0.075 * hs, 0.52), 'head', { ...F, p: [0, 0.74, 0], s: [1.05, 1, 0.95], c: 'base', ao: 0.5, split: [0.7, 'mid', 0.02] });
  m.add('body', G.cyl(0.082 * hs, 0.082 * hs, 0.03, 6), 'head', { ...F, p: [0, 0.735, 0.088 * hs], r: [Math.PI / 2 - 0.1, 0, 0], s: [1.4, 1, 0.78], c: 'deep', ao: 0, jit: 0.04 });
  m.add('glow', G.bip(0.026, 4, 0.052, 0.052, 0), 'eye0', { ...F, p: [-0.04, 0.737, 0.112 * hs], s: [0.75, 1, 0.5], r: [0, 0, 0.18], c: 'eye', jit: 0.03 });
  m.add('glow', G.bip(0.026, 4, 0.052, 0.052, 0), 'eye1', { ...F, p: [0.04, 0.737, 0.112 * hs], s: [0.75, 1, 0.5], r: [0, 0, -0.18], c: 'eye', jit: 0.03 });
  // ---- torso: inverted hex chest, chest plate, core in a socket, glowing cracks ----
  m.add('body', G.cyl(0.15 * tx, 0.06 * tx, 0.27 * ty, 6), 'torso', { ...F, p: [0, 0.52, 0], r: [0, 0.52, 0], s: [1, 1, 0.8], c: 'base', ao: 0.35, split: [0.5, 'mid', 0.02] });
  m.pair('body', G.bip(0.06 * tx, 4, 0.14, 0.0, 0.78), 'torso', 'torso', { ...F, p: [0.115 * tx, 0.5, 0.045], r: [0.25, 0, -0.35], s: [1, 1, 0.5], c: 'light', ao: 0.2 });
  m.add('body', G.cyl(0.095 * tx, 0.09 * tx, 0.028, 6), 'torso', { ...F, p: [0, 0.43, 0], r: [0, 0.52, 0], s: [1, 1, 0.8], c: 'dark', ao: 0 });
  m.add('body', G.cyl(0.062, 0.062, 0.03, 6), 'torso', { ...F, p: [0, 0.525, 0.082], r: [Math.PI / 2, 0, 0], c: 'deep', ao: 0 });
  m.add('glow', G.ico(0.05), 'core', { ...F, p: [0, 0.52, 0.095], c: 'glow', jit: 0.18 });
  m.add('glow', G.ico(0.026), 'core', { ...F, p: [0, 0.52, 0.105], c: 'eye', jit: 0.05 });
  for (const sg of [-1, 1]) for (let i = 0; i < 2; i++) m.add('glow', G.bip(0.011, 3, 0.0, 0.1 - i * 0.03, 0), 'torso', { ...F, p: [sg * (0.045 + i * 0.03) * tx, 0.49 - i * 0.01, 0.086], r: [0, 0, sg * (0.35 + i * 0.5)], s: [1, 1, 0.3], c: 'glow', jit: 0 });
  if (!ghost) {
    m.add('body', G.bip(0.085, 6, 0.0, 0.07, 0.52), 'hip', { ...F, p: [0, 0.38, 0], s: [tx > 1 ? 1.3 : 1, 1, 0.9], c: 'mid', ao: 0.3 });
    // legs: tapered hex thigh, floating knee gem, boot with toe wedge
    m.pair('body', G.cyl(0.047, 0.035, 0.13, 6), 'thigh1', 'thigh0', { ...F, p: [0.07, 0.27, 0], c: 'mid', ao: 0.3 });
    m.pair('glow', G.oct(0.018), 'shin1', 'shin0', { ...F, p: [0.07, 0.2, 0.025], c: 'glow' });
    m.pair('body', G.cyl(0.06, 0.077, 0.115, 6), 'shin1', 'shin0', { ...F, p: [0.07, 0.075, 0.0], c: 'base', ao: 0.4 });
    m.pair('body', G.cone(0.056, 0.115, 4), 'shin1', 'shin0', { ...F, p: [0.07, 0.04, 0.095], r: [Math.PI / 2, 0, Math.PI / 4], s: [1, 1, 0.55], c: 'light', ao: 0 });
  } else {
    m.add('body', G.cone(0.1 * tx, 0.34, 6), 'hip', { ...F, p: [0, 0.2, 0], r: [Math.PI, 0, 0], c: 'mid', ao: 0 });
    for (let i = 0; i < 3; i++) { const a = TAU * i / 3; m.add('glow', G.oct(0.022), `o${i}`, { ...F, p: [Math.cos(a) * 0.01, 0.55, Math.sin(a) * 0.01], c: 'glow' }); }
  }
  // ---- floating shoulder shard clusters + fists ----
  const ss = c.ss, fs = c.fs, sx = 0.25 * Math.sqrt(tx), hx = 0.32 * Math.sqrt(tx);
  m.pair('body', G.bip(0.042 * ss, 4, 0.14 * ss, 0.03 * ss, 0.78), 'sh1', 'sh0', { ...F, p: [sx, 0.62, -0.02], r: [-0.15, 0, -0.55], c: 'base', ao: 0.4 });
  m.pair('body', G.bip(0.03 * ss, 4, 0.1 * ss, 0.02 * ss, 0.78), 'sh1', 'sh0', { ...F, p: [sx + 0.045 * ss, 0.6, 0.03], r: [0.3, 0, -1.05], c: 'light', ao: 0.3 });
  m.pair('body', G.bip(0.03 * ss, 4, 0.08 * ss, 0.02 * ss, 0.78), 'sh1', 'sh0', { ...F, p: [sx - 0.02 * ss, 0.57, -0.05], r: [-0.6, 0, -0.2], c: 'mid', ao: 0.3 });
  if (c.n >= 3) m.pair('body', G.bip(0.028 * ss, 4, 0.09 * ss, 0.02 * ss, 0.78), 'sh1', 'sh0', { ...F, p: [sx + 0.05 * ss, 0.66, -0.04], r: [-0.4, 0, -0.9], c: 'light', ao: 0.3 });
  if (c.n >= 4) m.pair('body', G.bip(0.034 * ss, 4, 0.1 * ss, 0.02 * ss, 0.78), 'sh1', 'sh0', { ...F, p: [sx + 0.06 * ss, 0.55, 0.0], r: [0.5, 0, -0.5], c: 'base', ao: 0.3 });
  m.pair('glow', G.oct(0.014 * ss), 'sh1', 'sh0', { ...F, p: [sx + 0.0, 0.6, 0.0], c: 'glow' });
  m.pair('body', G.bip(0.064 * fs, 6, 0.045 * fs, 0.055 * fs, 0.52), 'h1', 'h0', { ...F, p: [hx, 0.42, 0.06], r: [Math.PI / 2, 0, 0], c: 'base', ao: 0.4 });
  m.pair('body', G.cyl(0.05 * fs, 0.05 * fs, 0.02, 6), 'h1', 'h0', { ...F, p: [hx, 0.42, 0.06 - 0.075 * fs], r: [Math.PI / 2, 0, 0], c: 'deep', ao: 0 });
  m.pair('glow', G.cyl(0.04 * fs, 0.04 * fs, 0.01, 6), 'h1', 'h0', { ...F, p: [hx, 0.42, 0.06 - 0.088 * fs], r: [Math.PI / 2, 0, 0], c: 'glow' });
  for (let i = 0; i < 3; i++) m.add('body', G.bip(0.017, 4, 0.05, 0.01, 0.78), `o${i}`, { ...F, p: [0, 0.55, 0], s: 1 + 0.4 * (i === 1), c: i === 1 ? 'light' : 'base', ao: 0.2 });

  // ---- class kit ----
  switch (cls) {
    case 0:
      m.add('body', G.bip(0.04, 4, 0.2, 0.02, 0.78), 'head', { ...F, p: [0, 0.78, -0.09], r: [-1.25, 0, 0], c: 'light', ao: 0.3 });
      m.pair('body', G.cone(0.03, 0.11, 4), 'shin1', 'shin0', { ...F, p: [0.07, 0.08, -0.08], r: [-1.3, 0, 0], c: 'light', ao: 0 }); break;
    case 1:
      m.pair('body', G.bip(0.05, 4, 0.1, 0.0, 0.78), 'head', 'head', { ...F, p: [0.065, 0.83, 0.02], r: [0.2, 0, -0.5], c: 'light', ao: 0 });
      m.add('body', G.cyl(0.19, 0.19, 0.03, 6), 'hip', { ...F, p: [0, 0.4, 0], r: [0, 0.52, 0], s: [1, 1, 0.8], c: 'dark', ao: 0 }); break;
    case 2:
      m.add('body', G.bip(0.05, 4, 0.2, 0.0, 0.78), 'head', { ...F, p: [0, 0.8, -0.02], r: [-0.3, 0, 0], c: 'light', ao: 0.3 });
      m.add('glow', G.tor(0.15, 0.01, 4, 6), 'torso', { ...F, p: [0, 0.52, -0.12], c: 'glow' }); break;
    case 3:
      for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.45; m.add('body', G.bip(0.022, 4, 0.14 - Math.abs(i - 2) * 0.025, 0.0, 0.78), 'head', { ...F, p: [Math.sin(a) * 0.11, 0.82, -0.01], r: [0, 0, -a], c: i % 2 ? 'light' : 'base', ao: 0.2 }); }
      m.pair('glow', G.ico(0.03), 'h1', 'h0', { ...F, p: [hx, 0.42, 0.14], c: 'eye' });
      m.add('glow', G.box(0.02, 0.15, 0.006), 'torso', { ...F, p: [0, 0.52, 0.086], r: [0, 0, 0.5], c: 'eye' }); break;
    case 4:
      m.add('body', G.cyl(0.058, 0.058, 0.012, 6), 'head', { ...F, p: [0.04, 0.728, 0.108 * hs], r: [Math.PI / 2, 0, 0], c: 'light', ao: 0 });
      m.add('glow', G.ico(0.02), 'head', { ...F, p: [0.04, 0.728, 0.122 * hs], c: 'eye' });
      m.add('body', G.bip(0.022, 4, 0.34, 0.12, 0.78), 'torso', { ...F, p: [0.0, 0.62, -0.13], r: [0.4, 0, 0.5], c: 'light', ao: 0.3 });
      m.add('body', G.bip(0.12, 4, 0.0, 0.1, 0.78), 'torso', { ...F, p: [0, 0.5, -0.11], s: [1, 1, 0.3], r: [0, 0, 0], c: 'dark', ao: 0 }); break;
    case 5:
      m.pair('body', G.bip(0.04, 4, 0.17, 0.0, 0.78), 'head', 'head', { ...F, p: [0.075, 0.8, -0.005], r: [0, 0, -0.35], c: 'base', ao: 0.2 });
      m.add('body', G.box(0.2 * hs, 0.035, 0.1), 'head', { ...F, p: [0, 0.73, 0.03], r: [0, 0, 0], c: 'deep', ao: 0 });
      m.pair('body', G.bip(0.022, 4, 0.1, 0.02, 0.78), 'hip', 'hip', { ...F, p: [0.12, 0.34, 0], r: [Math.PI, 0, 0.3], c: 'light', ao: 0 }); break;
    default:
      m.pair('body', G.bip(0.024, 4, 0.2, 0.0, 0.78), 'head', 'head', { ...F, p: [0.075, 0.82, -0.03], r: [-0.5, 0, -0.9], c: 'light', ao: 0.2 });
      m.pair('glow', G.box(0.014, 0.014, 0.34), 'bl1', 'bl0', { p: [hx, 0.42, 0.06 + 0.26], c: 'eye' });
      m.pair('body', G.bip(0.016, 4, 0.09, 0.0, 0.78), 'sh1', 'sh0', { ...F, p: [sx + 0.03, 0.66, -0.12], r: [-1.35, 0, -0.5], s: [1, 1.8, 1], c: 'light', ao: 0 }); break;
  }
  if (cls === 2 || cls === 4 || cls === 5) {
    m.pair('fx', G.cone(0.028, 0.2, 8), 'fl1', 'fl0', { p: [0.04, 0.3, -0.12], r: [Math.PI, 0, 0], c: 'glow', a: 0.85 });
    m.pair('fx', G.cone(0.014, 0.12, 6), 'fl1', 'fl0', { p: [0.04, 0.34, -0.12], r: [Math.PI, 0, 0], c: 'eye', a: 0.95 });
    m.add('body', G.bip(0.07, 4, 0.0, 0.1, 0.78), 'torso', { ...F, p: [0, 0.46, -0.1], s: [1.1, 1, 0.5], c: 'dark', ao: 0 });
  }
  addHat(m, 'head', 0, 0.73 + 0.14 * hs * (cls === 3 ? 0 : 0), 0, 0.085 * hs);
  addStars(m, 0, 0.98, 0);
}

function init(ctx) {
  const sp = () => new Spr3(9, 0.4);
  return { ph: 0, t: Math.random() * 20, h0: sp(), h1: sp(), sh0: new Spr3(7, 0.38), sh1: new Spr3(7, 0.38), headP: new Spr(0, 12, 0.5), torsoP: new Spr(0, 12, 0.5), blinkT: 1 + Math.random() * 3, blink: 0, core: new Spr(0, 18, 0.35), orb: Math.random() * 6, hipY: new Spr(0, 20, 0.45) };
}

function animate(ctx, dt, t, s) {
  const B = ctx.B, m = ctx.mood, S = ctx.S, cls = ctx.cls, c = CP[cls], ghost = cls === 2;
  const { spd, dash, jet, stun, wind, cel, lose, hold } = m, cat = m.catchW, rel = m.relK.v, catK = m.catK.v;
  S.ph += dt * (spd * 13 + dash * 5); const ph = S.ph, tt = t + S.t, run = Math.max(spd - dash * 0.4, 0), idle = 1 - Math.min(1, spd * 2 + dash + jet + stun + cel + lose), breath = Math.sin(tt * 2);
  const stomp = Math.pow(Math.abs(Math.sin(ph)), 3) * (cls === 1 ? 0.03 : 0.015) * run;
  const hop = Math.abs(Math.sin(tt * 7)) * 0.13 * cel + jet * (0.14 + 0.01 * Math.sin(tt * 5)) + (ghost ? 0.05 + Math.sin(tt * 1.7) * 0.015 : 0) + Math.abs(Math.cos(ph)) * 0.02 * run;
  const hy = S.hipY.step(dt, hop - stomp - dash * 0.05 - wind * 0.03 - lose * 0.07 - stun * 0.03 + rel * 0.02);
  put(B.hip, 0, hy, 0, 0, 0, 0, 1, 1 + breath * 0.006, 1 + dash * 0.1);
  const lean = run * 0.17 + dash * 0.6 - wind * 0.22 + rel * 0.25 + lose * 0.4 - cat * 0.1 - catK * 0.1 + jet * 0.12 - cel * 0.1 + Math.sin(tt * 1.4) * 0.015 * idle;
  const twist = -wind * 0.45 + rel * 0.5 + Math.sin(ph) * 0.14 * run + stun * Math.sin(tt * 6) * 0.3 + cel * Math.sin(tt * 4) * 0.4;
  const roll = m.bank + stun * Math.sin(tt * 9) * 0.22 + Math.sin(tt * 1.1) * 0.015 * idle;
  put(B.torso, 0, 0.01 * breath * idle + Math.sin(tt * 2.1) * 0.006, 0, S.torsoP.step(dt, lean), twist, roll, 1 + 0.01 * breath, 1 - 0.006 * breath, 1);
  const nod = -lean * 0.6 + lose * 0.5 + stun * Math.sin(tt * 7) * 0.2 + Math.sin(tt * 1.7) * 0.02 * idle - cel * 0.15 + wind * 0.12;
  put(B.head, 0, 0.012 * Math.sin(tt * 2.6 + 1) + 0.02 * cel * Math.abs(Math.sin(tt * 7)) - 0.02 * lose, 0, S.headP.step(dt, nod), -twist * 0.5 + m.aimRel * 0.6 + stun * Math.sin(tt * 5) * 0.3 + cel * Math.sin(tt * 4) * 0.2, -roll * 0.6 + lose * 0.1 + stun * 0.25 * Math.sin(tt * 4.4));
  if (!ghost) for (let k = 0; k < 2; k++) {
    const sgn = k ? 1 : -1, sw = Math.sin(ph + k * Math.PI);
    const tx = sw * 0.75 * run + dash * (k ? -0.8 : 0.3) + jet * (0.2 + 0.2 * k) + stun * Math.sin(tt * 8 + k * 2) * 0.2 + wind * (k ? 0.25 : -0.3) + lose * (k ? 0.45 : 0.6) + cat * 0.12 + (k ? 0.03 : -0.03) * Math.sin(tt * 0.9) * idle;
    const kn = Math.max(0, Math.sin(ph + k * Math.PI + 1.2)) * 1.0 * run + dash * (k ? 0.2 : 1.2) + jet * 0.6 + lose * 0.8 + stun * 0.35 + wind * 0.2 + cel * 0.5 * Math.abs(Math.sin(tt * 7));
    put(B['thigh' + k], 0, 0, 0, tx, 0, sgn * (0.04 + jet * 0.1 + stun * 0.1 + lose * 0.08)); put(B['shin' + k], 0, 0, 0, kn, 0, 0);
  }
  // floating hands + shoulder shards (spring-followed, rig space)
  for (let k = 0; k < 2; k++) {
    const sgn = k ? 1 : -1, hand = B['h' + k], sp = S['h' + k], u = hand.userData, th = k === 1, base = hand.userData;
    let bx = sgn * 0.32 * Math.sqrt(c.ts[0]), by = 0.42 + hy * 0.9, bz = 0.06;
    by += Math.sin(tt * 1.7 + k * 1.9) * 0.014 * (1 - run); bz += Math.cos(tt * 1.3 + k) * 0.01;
    const sw = Math.sin(ph + (k ? 0 : Math.PI)); bz += sw * 0.09 * run - 0.04 * run; by += (0.02 + 0.03 * Math.cos(ph * 2 + k)) * run;
    bz -= 0.2 * dash; bx *= 1 - 0.2 * dash; by -= 0.02 * dash;
    bx += sgn * 0.08 * jet; by += 0.1 * jet; bz += 0.03 * jet;
    if (th) { bz += -0.2 * wind + 0.5 * rel; by += 0.26 * wind - 0.1 * rel; bx += 0.05 * wind; } else { bz += 0.16 * wind; by += 0.08 * wind; bx = sgn * (Math.abs(bx) - 0.13 * wind); }
    bz += 0.2 * cat + 0.05 * catK; bx *= 1 - 0.45 * cat; bz += 0.12 * hold; bx *= 1 - 0.3 * hold;
    bx += sgn * 0.08 * stun; by += (-0.1 + Math.sin(tt * 7 + k * 2) * 0.05) * stun; bz += Math.sin(tt * 6 + k) * 0.05 * stun;
    by += (0.3 + 0.05 * Math.sin(tt * 8 + k * 3)) * cel; bx += sgn * 0.06 * cel; by -= 0.2 * lose; bz -= 0.04 * lose; bx *= 1 - 0.15 * lose;
    sp.step(dt, bx, by, bz);
    const hsz = 1 + catK * 0.2 + cat * 0.1 + rel * 0.12;
    put(hand, sp.x - u.rx, sp.y - u.ry, sp.z - u.rz, clamp(-sp.dy * 0.1, -0.5, 0.5) - 0.2 * run - (th ? wind * 0.6 : 0) + cat * 0.5, t * 0 + Math.sin(tt * 1.2 + k) * 0.1 * idle + sgn * stun * 0.5 * Math.sin(tt * 8), clamp(sp.dx * 0.15, -0.5, 0.5), hsz, hsz, hsz);
    put(B['bl' + k], 0, 0, 0, 0, 0, 0, 1, 1, cls === 6 ? 0.0001 + 0.3 + 0.7 * Math.max(dash, wind, rel > 0.1 ? 1 : 0, cel * 0.6) : 1);
    const sh = B['sh' + k], ss = S['sh' + k], su = sh.userData;
    let tx2 = sgn * 0.25 * Math.sqrt(c.ts[0]), ty2 = 0.62 + hy * 0.9 + Math.sin(tt * 1.9 + 1 + k) * 0.012, tz2 = -0.02 - 0.05 * run - 0.12 * dash;
    tx2 *= 1 + 0.05 * run - 0.1 * dash - 0.1 * lose; ty2 += 0.06 * jet + 0.1 * cel - 0.1 * lose; tx2 += sgn * 0.05 * stun * Math.sin(tt * 6 + k); tz2 += 0.05 * wind * (th ? -1 : 1) + 0.03 * cat;
    ss.step(dt, tx2, ty2, tz2);
    put(sh, ss.x - su.rx, ss.y - su.ry, ss.z - su.rz, clamp(-ss.dz * 0.1, -0.4, 0.4), 0, clamp(ss.dx * 0.15, -0.4, 0.4) + roll * 0.5);
  }
  // orbiting shards
  S.orb += dt * (1.1 + spd * 1.2 + dash * 2 + wind * 2.5 + stun * 3 + jet * 1.4);
  for (let i = 0; i < 3; i++) {
    const a = S.orb + i * TAU / 3, r = 0.27 + 0.02 * Math.sin(tt * 2 + i) + wind * 0.04, o = B['o' + i], u = o.userData;
    const vis = ghost ? 1 : (cls === 1 ? 0.0001 : 1) * 1;
    put(o, Math.cos(a) * r, hy * 0.5 + Math.sin(a * 1.3 + i) * 0.05 + (ghost ? -0.38 + 0.03 * i : 0.0), Math.sin(a) * r * 0.8, t * 2 + i, a, 0, vis, vis, vis);
  }
  // core: breathes, charges on wind-up, flashes on release/catch
  const core = 1 + 0.07 * Math.sin(tt * 3) + wind * 0.55 + rel * 0.5 + catK * 0.4 + dash * 0.15 + jet * 0.2;
  put(B.core, 0, 0, 0, tt * (0.6 + wind * 4), tt * 0.9, 0, core * (1 - lose * 0.35), core * (1 - lose * 0.35), core * (1 - lose * 0.35));
  ctx.gk = 1 + wind * 0.6 + rel * 0.5 + catK * 0.4 + jet * 0.3 + dash * 0.3 + cel * 0.2 - lose * 0.5 - stun * 0.4 * Math.abs(Math.sin(tt * 19)) + Math.sin(tt * 3) * 0.08;
  const f = 0.0001 + jet * (0.85 + 0.3 * Math.sin(tt * 41)) + 0.08 * spd + dash * 0.35;
  put(B.fl0, 0, 0, 0, 0, 0, 0, 1, f, 1); put(B.fl1, 0, 0, 0, 0, 0, 0, 1, f * (0.9 + 0.1 * Math.sin(tt * 37)), 1);
  const hsc = 1 + hop * 2 + jet * 0.2 - lose * 0.2; put(B.halo, 0, 0, 0, 0, 0, 0, hsc, 1, hsc);
  put(B.streak, 0, 0, 0, 0, 0, 0, 0.0001 + dash, 1, 0.0001 + dash * (1 + 0.15 * Math.sin(tt * 30)));
  // eyes: angular slits
  S.blinkT -= dt; if (S.blinkT < 0) { S.blinkT = 2.5 + Math.random() * 3.5; S.blink = 0.12; } S.blink = Math.max(0, S.blink - dt);
  const bl = S.blink > 0 ? 1 : 0, ew = 1 + 0.15 * dash + 0.2 * cat, eh = 1 - 0.3 * dash - 0.3 * wind + 0.3 * cat - 0.6 * cel - 0.5 * lose;
  for (let k = 0; k < 2; k++) {
    const sgn = k ? 1 : -1, sp = stun * Math.sin(tt * 12 + k * 3);
    put(B['eye' + k], m.aimRel * 0.015, 0.006 * cel - 0.006 * lose, 0, 0, 0, sgn * (-0.15 * cel + 0.1 * lose + sp * 0.7 + (cls === 1 || cls === 6 ? 0.2 : 0)), ew, Math.max(0.06, eh * (1 - 0.92 * bl)), 1);
  }
  animHat(B, ctx.hat, t, lean * 0.3, roll);
  animStars(B, stun, tt, 0, 0, 0, 0.17);
}

const def = {
  id: 'opt06', parts, init, animate,
  tune(pal) { pal.rim = Math.max(pal.rim, 0.45); pal.rough = Math.min(pal.rough, 0.3); pal.metal = Math.max(pal.metal, pal.id === 0 ? 0.35 : 0); pal.env = Math.max(pal.env, 1.5); shade(pal.deep, 0, 0.25); shade(pal.light, -0.1); if (pal.id === 0) shade(pal.base, -0.03, 0.05); },
  mats: (pal) => ({ body: stdBody(pal), fx: fxMat() }),
  dummies: ['hat'],
};
export const build = makeOption(def);
