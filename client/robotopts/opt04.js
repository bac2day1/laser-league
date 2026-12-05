// OPT 04 - HOVER POD. No legs: a glossy team-colour pod with a dark faceplate and glowing eyes, floating hands + shoulder pods on springs, antigrav ring below.
import { G, makeOption, stdBody, fxMat, put, Spr3, Spr, clamp, TAU, addHat, animHat, addStars, animStars, shade } from './_b_common.js';

export const meta = {
  id: 'opt04', name: 'Hover Pod',
  pitch: 'A legless floating pod with glowing eyes, detached spring-trailing hands and shoulder pods over an antigrav ring: the cheapest, smoothest and most readable robot.',
  refs: 'Echo VR avatars, Rayman limbs, Wall-E/EVE hover drones, Overwatch Zenyatta, Astro Bot',
  tris: 4500, drawCalls: 3,
  strengths: ['Reads instantly at 40px: one big team-colour orb + glowing eyes', 'Everything floats, so every animation is buttery (springs, lag, follow-through)', 'Cheapest geometry, big faces = personality and expressions', 'Class silhouettes via pod shape + attachments (ears, tail, scope, crest)'],
  risks: ['No legs: reads as a drone, less "athletic" than a humanoid', 'Hands are tiny at match distance: pose reads mostly from the pod lean + ring', 'Chrome/neon skins rely on the environment map being present'],
};

// per class: pod radii [x,y,z], exponent, shoulder-pod size, hand scale, hand spread
const CP = [
  { rx: 0.19, ry: 0.185, rz: 0.225, e: 0.82, sh: 0.062, hand: 1.0, hx: 0.34 }, // Runner: long streamlined egg
  { rx: 0.275, ry: 0.2, rz: 0.235, e: 0.62, sh: 0.105, hand: 1.5, hx: 0.42 }, // Smash: wide armoured block
  { rx: 0.165, ry: 0.225, rz: 0.175, e: 0.88, sh: 0.05, hand: 0.82, hx: 0.31 }, // Ghost: tall teardrop
  { rx: 0.205, ry: 0.195, rz: 0.2, e: 0.85, sh: 0.07, hand: 1.0, hx: 0.36 }, // Shock
  { rx: 0.185, ry: 0.19, rz: 0.21, e: 0.85, sh: 0.06, hand: 0.95, hx: 0.34 }, // Snipe
  { rx: 0.18, ry: 0.17, rz: 0.19, e: 0.88, sh: 0.055, hand: 0.9, hx: 0.31 }, // Thief: small and slim
  { rx: 0.2, ry: 0.18, rz: 0.22, e: 0.55, sh: 0.06, hand: 0.95, hx: 0.36 }, // Blade: sharper
];
const PY = 0.5;
const sg = (q, a, b, c) => (q <= 0 ? a : q === 1 ? b : c);

function parts(m, { cls, q }) {
  const c = CP[cls], ws = sg(q, 12, 16, 20), hs = sg(q, 8, 11, 13), top = PY + c.ry, fz = c.rz * 0.93, eyeW = cls === 5 ? 0.04 : 0.036;
  m.bone('pod', 0, PY, 0); m.bone('eng', 0, 0.28, 0); m.bone('ring', 0, 0.17, 0); m.bone('halo', 0, 0.012, 0); m.bone('streak', 0, 0.014, 0);
  m.bone('eye0', -0.058, PY + 0.035, fz, 'pod'); m.bone('eye1', 0.058, PY + 0.035, fz, 'pod');
  m.bone('sh0', -(c.hx - 0.05), PY + 0.02, -0.01); m.bone('sh1', c.hx - 0.05, PY + 0.02, -0.01);
  m.bone('h0', -c.hx, 0.37, 0.07); m.bone('h1', c.hx, 0.37, 0.07);
  m.bone('fl0', -0.04, 0.37, -0.235); m.bone('fl1', 0.04, 0.37, -0.235);
  m.bone('bl0', -c.hx, 0.37, 0.07, 'h0'); m.bone('bl1', c.hx, 0.37, 0.07, 'h1');

  // pod + faceplate + eyes
  m.add('body', G.sq(c.rx, c.ry, c.rz, c.e, 0.86, ws, hs), 'pod', { p: [0, PY, 0], c: 'base', ao: 0.3, split: [PY - 0.36 * c.ry, 'mid', 0.03] });
  m.add('body', G.sq(c.rx * 0.74, c.ry * 0.46, 0.05, 0.6, 0.8, ws, 8), 'pod', { p: [0, PY + 0.03, c.rz * 0.84], r: [-0.04, 0, 0], c: 'deep', ao: 0 });
  const eyeX = cls === 5 ? 0.062 : 0.058, eyeH = cls === 5 ? 0.034 : cls === 2 ? 0.05 : 0.046;
  m.add('glow', G.sq(eyeW, eyeH, 0.018, 0.7, 0.7, 10, 8), 'eye0', { p: [-eyeX, PY + 0.035, fz + 0.03], c: 'eye' });
  m.add('glow', G.sq(cls === 4 ? 0.05 : eyeW, cls === 4 ? 0.058 : eyeH, 0.018, 0.7, 0.7, 10, 8), 'eye1', { p: [eyeX, PY + 0.035, fz + 0.03], c: 'eye' });
  // ear discs with a glow dot
  m.pair('body', G.cyl(0.055, 0.055, 0.035, 14), 'pod', 'pod', { p: [c.rx * 0.98, PY - 0.01, -0.02], r: [0, 0, Math.PI / 2], c: 'light', ao: 0 });
  m.pair('glow', G.cyl(0.026, 0.026, 0.045, 10), 'pod', 'pod', { p: [c.rx * 1.0, PY - 0.01, -0.02], r: [0, 0, Math.PI / 2], c: 'glow' });

  // antigrav engine, ring + ground pool
  if (cls !== 2) m.add('body', G.cyl(0.115, 0.065, 0.1, 18), 'eng', { p: [0, 0.285, 0], c: 'dark', ao: 0.2 });
  m.add('glow', G.cyl(0.06, 0.06, 0.012, 14), 'eng', { p: [0, 0.232, 0], c: 'glow' });
  m.add('glow', G.tor(0.175, 0.016, 6, sg(q, 24, 32, 40)), 'ring', { p: [0, 0.17, 0], r: [Math.PI / 2, 0, 0], c: 'glow' });
  m.add('glow', G.tor(0.125, 0.007, 4, sg(q, 20, 26, 32)), 'ring', { p: [0, 0.17, 0], r: [Math.PI / 2, 0, 0], c: 'eye' });
  for (let i = 0; i < 6; i++) { const a = TAU * i / 6; m.add('glow', G.sph(0.021, 6, 5), 'ring', { p: [Math.cos(a) * 0.175, 0.17, Math.sin(a) * 0.175], c: 'eye' }); }
  m.add('fx', G.halo(0.04, 0.36, 0.5, 0, sg(q, 20, 28, 36)), 'halo', { p: [0, 0.012, 0], c: 'glow', a: 0.85 });
  m.add('fx', G.halo(0.155, 0.19, 0.55, 0.0, sg(q, 20, 28, 36)), 'halo', { p: [0, 0.013, 0], c: 'eye', a: 0.8 });
  m.add('fx', G.streak(0.55, 0.12), 'streak', { p: [0, 0, -0.08], c: 'glow', a: 0.8 });

  // shoulder pods + hands
  const sh = c.sh, hsz = c.hand;
  if (cls === 6) {
    m.pair('body', G.sq(0.035, 0.12, 0.075, 0.5, 0.6, 10, 8), 'sh1', 'sh0', { p: [c.hx - 0.05, PY + 0.02, -0.01], r: [-0.5, 0, 0.35], c: 'base' });
    m.pair('glow', G.box(0.01, 0.17, 0.02), 'sh1', 'sh0', { p: [c.hx - 0.05 + 0.03, PY + 0.02, -0.03], r: [-0.5, 0, 0.35], c: 'glow' });
  } else if (cls === 2) {
    m.pair('body', G.sq(sh, sh * 1.05, sh, 0.8, 0.85, 12, 8), 'sh1', 'sh0', { p: [c.hx - 0.05, PY + 0.02, -0.01], c: 'base' });
    m.pair('body', G.cone(sh * 0.7, 0.2, 10), 'sh1', 'sh0', { p: [c.hx - 0.05, PY - 0.12, -0.02], r: [Math.PI, 0, 0], c: 'mid', ao: 0 });
  } else {
    m.pair('body', G.sq(sh, sh * 1.05, sh, 0.75, 0.8, 12, 9), 'sh1', 'sh0', { p: [c.hx - 0.05, PY + 0.02, -0.01], c: 'base' });
    m.pair('glow', G.tor(sh * 0.96, 0.008, 4, 20), 'sh1', 'sh0', { p: [c.hx - 0.05 + sh * 0.2, PY + 0.02, -0.01], r: [0, Math.PI / 2, 0], c: 'glow' });
  }
  const fx = c.hx;
  m.pair('body', G.sq(0.058 * hsz, 0.054 * hsz, 0.066 * hsz, 0.7, 0.75, 12, 9), 'h1', 'h0', { p: [fx, 0.37, 0.07], c: 'base' });
  m.pair('body', G.cap(0.021 * hsz, 0.03 * hsz, 3, 6), 'h1', 'h0', { p: [fx - 0.05 * hsz, 0.385, 0.085], r: [0, 0, 0.5], c: 'base', ao: 0 });
  m.pair('body', G.cyl(0.05 * hsz, 0.05 * hsz, 0.024, 14), 'h1', 'h0', { p: [fx, 0.37, 0.07 - 0.075 * hsz], r: [Math.PI / 2, 0, 0], c: 'dark', ao: 0 });
  m.pair('glow', G.tor(0.047 * hsz, 0.007, 4, 18), 'h1', 'h0', { p: [fx, 0.37, 0.07 - 0.063 * hsz], c: 'glow' });

  // class attachments
  switch (cls) {
    case 0: m.pair('body', G.cone(0.03, 0.22, 6), 'pod', 'pod', { p: [0.1, top - 0.02, -0.15], r: [-1.2, 0, -0.12], c: 'light' });
      m.pair('glow', G.sph(0.016, 6, 5), 'pod', 'pod', { p: [0.1, top - 0.1, -0.27], c: 'glow' }); break;
    case 1:
      m.pair('body', G.sq(0.075, 0.016, 0.03, 0.5, 0.5, 10, 4), 'pod', 'pod', { p: [0.075, PY + 0.115, fz - 0.02], r: [0, 0, 0.33], c: 'dark', ao: 0 });
      m.add('body', G.sq(c.rx * 1.08, 0.04, c.rz * 1.05, 0.5, 0.7, 20, 6), 'pod', { p: [0, PY - c.ry * 0.62, 0], c: 'dark', ao: 0 });
      m.pair('body', G.cone(0.032, 0.1, 7), 'sh1', 'sh0', { p: [c.hx - 0.01, PY + 0.1, -0.01], r: [0, 0, -0.65], c: 'light', ao: 0 });
      m.pair('body', G.cone(0.032, 0.1, 7), 'sh1', 'sh0', { p: [c.hx - 0.01, PY + 0.02, -0.1], r: [-1.2, 0, -0.3], c: 'light', ao: 0 }); break;
    case 2:
      m.add('body', G.cone(0.125, 0.24, sg(q, 14, 18, 22)), 'pod', { p: [0, 0.18, 0], r: [Math.PI, 0, 0], c: 'mid', ao: 0 });
      m.add('body', G.cone(0.1, 0.15, 12), 'pod', { p: [0, top + 0.02, -0.05], r: [-0.55, 0, 0], c: 'base', ao: 0 });
      m.add('glow', G.tor(0.17, 0.012, 5, 28), 'pod', { p: [0, PY + 0.02, -0.215], c: 'glow' });
      m.add('glow', G.tor(0.12, 0.008, 4, 24), 'pod', { p: [0, PY + 0.02, -0.215], c: 'eye' }); break;
    case 3: {
      m.add('body', G.cone(0.028, 0.15, 6), 'pod', { p: [0, top + 0.05, -0.02], c: 'light' });
      m.pair('body', G.cone(0.024, 0.12, 6), 'pod', 'pod', { p: [0.075, top + 0.0, -0.02], r: [0, 0, -0.55], c: 'light' });
      m.add('glow', G.sph(0.026, 8, 6), 'pod', { p: [0, top + 0.14, -0.02], c: 'eye' }); m.pair('glow', G.sph(0.021, 8, 6), 'pod', 'pod', { p: [0.14, top + 0.055, -0.02], c: 'eye' });
      m.pair('glow', G.tor(0.078, 0.012, 5, 20), 'sh1', 'sh0', { p: [c.hx - 0.05 + 0.04, PY + 0.02, -0.01], r: [0, Math.PI / 2, 0], c: 'eye' });
      m.pair('glow', G.sph(0.03, 8, 6), 'h1', 'h0', { p: [fx, 0.37, 0.07 + 0.075], c: 'eye' }); break;
    }
    case 4:
      m.pair('body', G.tor(0.058, 0.012, 6, 20), 'pod', 'pod', { p: [0.058, PY + 0.035, fz + 0.03], c: 'light', ao: 0 });
      m.add('body', G.cyl(0.02, 0.026, 0.36, 10), 'pod', { p: [0.12, top - 0.03, 0.04], r: [Math.PI / 2, 0, 0], c: 'dark', ao: 0 });
      m.add('glow', G.tor(0.026, 0.006, 4, 12), 'pod', { p: [0.12, top - 0.03, 0.222], c: 'glow' });
      m.add('body', G.box(0.04, 0.05, 0.05), 'pod', { p: [0.12, top - 0.06, 0.04], c: 'mid', ao: 0 });
      m.add('body', G.sq(0.085, 0.1, 0.045, 0.6, 0.7, 12, 8), 'pod', { p: [0, 0.5, -0.215], c: 'dark', ao: 0.2 });
      m.pair('body', G.cyl(0.026, 0.034, 0.05, 10), 'pod', 'pod', { p: [0.04, 0.4, -0.235], c: 'mid', ao: 0 }); break;
    case 5:
      m.pair('body', G.cone(0.048, 0.14, 4), 'pod', 'pod', { p: [0.115, top - 0.01, 0.0], r: [0, 0.4, -0.33], c: 'base', ao: 0.1 });
      m.add('body', G.sq(c.rx * 1.015, 0.035, c.rz * 1.015, 0.55, 0.9, ws, 6), 'pod', { p: [0, PY + 0.035, 0], c: 'deep', ao: 0 });
      m.add('body', G.sph(0.075, 10, 8), 'pod', { p: [0.03, 0.46, -0.2], c: 'dark', ao: 0.3 });
      m.pair('body', G.cyl(0.024, 0.032, 0.05, 10), 'pod', 'pod', { p: [0.04, 0.4, -0.215], c: 'mid', ao: 0 }); break;
    default: {
      m.add('body', G.cone(0.055, 0.3, 4), 'pod', { p: [0, top - 0.01, -0.12], r: [-1.2, Math.PI / 4, 0], c: 'base', ao: 0.1 });
      m.add('glow', G.box(0.012, 0.012, 0.2), 'pod', { p: [0, top + 0.0, -0.1], r: [0.25, 0, 0], c: 'glow' });
      m.pair('glow', G.box(0.016, 0.016, 0.34), 'bl1', 'bl0', { p: [fx, 0.37, 0.07 + 0.2], c: 'eye' });
      m.pair('body', G.box(0.03, 0.03, 0.04), 'bl1', 'bl0', { p: [fx, 0.37, 0.07 + 0.045], c: 'dark', ao: 0 });
    }
  }
  if (cls === 2 || cls === 4 || cls === 5) {
    const fy = cls === 2 ? 0.0 : 0.0;
    m.pair('fx', G.cone(0.03, 0.2, 8), 'fl1', 'fl0', { p: [0.04, 0.37 - 0.1 + fy, -0.235], r: [Math.PI, 0, 0], c: 'glow', a: 0.85 });
    m.pair('fx', G.cone(0.016, 0.13, 6), 'fl1', 'fl0', { p: [0.04, 0.37 - 0.065 + fy, -0.235], r: [Math.PI, 0, 0], c: 'eye', a: 0.95 });
  }
  addHat(m, 'pod', 0, top, 0, c.rx);
  addStars(m, 0, top + 0.06, 0);
}

function init() {
  const a = () => new Spr3(10, 0.42);
  return { h0: a(), h1: a(), sh0: new Spr3(8, 0.4), sh1: new Spr3(8, 0.4), ph: Math.random() * 20, firstH: true, eyeL: new Spr(1, 22, 0.6), eyeR: new Spr(1, 22, 0.6), blinkT: 1.5 + Math.random() * 2, blink: 0 };
}

function animate(ctx, dt, t, s) {
  const B = ctx.B, m = ctx.mood, S = ctx.S, cls = ctx.cls, c = CP[cls], tt = t + S.ph;
  const { spd, dash, jet, stun, wind, cel, lose, hold } = m, cat = m.catchW, rel = m.relK.v, catK = m.catK.v;
  const breath = Math.sin(tt * 2.2);
  const bob = (Math.sin(tt * 1.9) * 0.016 * (1 - spd * 0.6) + Math.sin(tt * 3.1) * 0.004) * (1 - lose * 0.6) + Math.sin(m.ph * 2) * 0.007 * spd;
  const lift = jet * 0.13 + cel * (0.04 + 0.05 * Math.abs(Math.sin(tt * 6.5))) - lose * 0.09 - dash * 0.015 + rel * 0.012 + catK * 0.012;
  const y = bob + lift;
  const pitch = spd * 0.2 + dash * 0.4 - wind * 0.3 + rel * 0.07 + lose * 0.42 - cat * 0.1 + jet * 0.1 - cel * 0.1 + (cls === 1 ? 0.05 * spd : 0);
  const roll = m.bank + Math.sin(tt * 1.3) * 0.025 + stun * Math.sin(tt * 8.5) * 0.2 + cel * Math.sin(tt * 5) * 0.15 + wind * 0.08 + Math.sin(m.ph) * 0.03 * spd;
  const yaw = m.aimRel * 0.4 + stun * Math.sin(tt * 6) * 0.35 + cel * Math.sin(tt * 3.2) * 0.5 + lose * 0.15 * Math.sin(tt * 0.8);
  const sy = 1 + breath * 0.018 - dash * 0.12 - wind * 0.07 + catK * 0.05 - lose * 0.05, sz = 1 + dash * 0.2 + rel * 0.05 + wind * 0.03, sx = 1 + wind * 0.05 - dash * 0.06 + catK * 0.03 + lose * 0.05;
  put(B.pod, 0, y, 0, pitch, yaw, roll, sx, sy, sz);
  put(B.eng, 0, y * 0.85, 0, pitch * 0.3, 0, roll * 0.3);
  const spin = tt * (1.5 + 3 * (spd + jet) + dash * 3), rs = 1 + Math.sin(tt * 4.2) * 0.05 + jet * 0.2 + spd * 0.05 - lose * 0.2 + dash * 0.1;
  put(B.ring, 0, y * 0.5, 0, -pitch * 0.3 + Math.sin(tt * 1.7) * 0.03, spin, roll * 0.25, rs, 1, rs);
  const flick = stun * (0.35 + 0.65 * Math.abs(Math.sin(tt * 23)));
  ctx.gk = 1 + jet * 0.35 + dash * 0.3 + spd * 0.1 - lose * 0.55 - flick * 0.55 + Math.sin(tt * 4.2) * 0.07 + cel * 0.2 + catK * 0.1;
  const hsc = (1 + y * 2.2) * (1 - flick * 0.3) * (1 - lose * 0.25) + jet * 0.15;
  put(B.halo, 0, 0, 0, 0, 0, 0, hsc, 1, hsc);
  put(B.streak, 0, 0, 0, 0, 0, 0, 0.0001 + dash * 1, 1, 0.0001 + dash * (1 + 0.15 * Math.sin(tt * 30)));

  // hands + shoulder pods: spring-follow world-space targets (rig space) so they lag, overshoot and settle
  for (let k = 0; k < 2; k++) {
    const sgn = k ? 1 : -1, hand = B['h' + k], sp = S['h' + k], u = hand.userData, throwing = k === 1;
    let bx = sgn * c.hx, by = 0.37 + y * 0.7, bz = 0.07;
    by += Math.sin(tt * 1.6 + k * 1.9) * 0.018; bz += Math.cos(tt * 1.3 + k) * 0.012;
    const sw = Math.sin(m.ph + (k ? 0 : Math.PI)); bz += sw * 0.07 * spd - 0.05 * spd; by += (0.02 + 0.03 * Math.cos(m.ph * 2 + k)) * spd;
    bz -= 0.2 * dash; bx *= 1 - 0.22 * dash; by -= 0.02 * dash;
    bx += sgn * 0.07 * jet; by += 0.1 * jet; bz += 0.03 * jet;
    if (throwing) { bz += -0.2 * wind + 0.5 * rel; by += 0.24 * wind - 0.1 * rel; bx += 0.05 * wind; } else { bz += 0.16 * wind; by += 0.1 * wind; bx = sgn * (Math.abs(bx) - 0.12 * wind); }
    bz += 0.2 * cat + 0.05 * catK; bx *= 1 - 0.45 * cat; by += 0.02 * cat;
    bz += 0.12 * hold; bx *= 1 - 0.3 * hold; by -= 0.02 * hold;
    bx += sgn * 0.08 * stun; by += (-0.1 + Math.sin(tt * 7 + k * 2) * 0.05) * stun; bz += Math.sin(tt * 6 + k) * 0.05 * stun;
    by += (0.3 + 0.05 * Math.sin(tt * 8 + k * 3)) * cel; bx += sgn * 0.06 * cel;
    by -= 0.2 * lose; bz -= 0.04 * lose; bx *= 1 - 0.15 * lose;
    sp.step(dt, bx, by, bz);
    const rx = clamp(-sp.dy * 0.12, -0.6, 0.6) - 0.2 * spd - (throwing ? wind * 0.6 : 0) + cat * 0.5 + (throwing ? rel * 0.5 : 0), rz = clamp(sp.dx * 0.2, -0.5, 0.5) + sgn * stun * 0.5 * Math.sin(tt * 8) + sgn * cel * 0.5;
    const hs = 1 + catK * 0.18 + cat * 0.12 + rel * 0.1 + cel * 0.05;
    put(hand, sp.x - u.rx, sp.y - u.ry, sp.z - u.rz, rx, 0, rz, hs, hs, hs);
    if (cls === 6) { const bl = B['bl' + k]; const bs = 0.0001 + (0.35 + 0.65 * Math.max(dash, wind, rel > 0.1 ? 1 : 0, cel * 0.5)); put(bl, 0, 0, 0, 0, 0, 0, 1, 1, bs); }

    const sh = B['sh' + k], ss = S['sh' + k], su = sh.userData;
    let tx = sgn * (c.hx - 0.05), ty = PY + 0.02 + y * 0.95, tz = -0.01;
    ty += Math.sin(tt * 1.9 + 1 + k) * 0.012; tz -= pitch * 0.12 + 0.05 * spd + 0.12 * dash; tx *= 1 + 0.05 * spd - 0.1 * dash;
    ty += 0.06 * jet + 0.1 * cel - 0.1 * lose; tx *= 1 - 0.1 * lose; tx += sgn * 0.05 * stun * Math.sin(tt * 6 + k); tz += 0.05 * wind * (throwing ? -1 : 1) + 0.03 * cat;
    ss.step(dt, tx, ty, tz);
    put(sh, ss.x - su.rx, ss.y - su.ry, ss.z - su.rz, clamp(-ss.dz * 0.1, -0.4, 0.4), 0, clamp(ss.dx * 0.15, -0.4, 0.4) + roll * 0.5);
  }

  // jet module flames
  if (B.fl0.userData.rx !== 0 || cls === 2 || cls === 4 || cls === 5) {
    const f = 0.0001 + (jet * (0.85 + 0.3 * Math.sin(tt * 41)) + 0.1 * spd + dash * 0.4);
    put(B.fl0, 0, y * 0.9, 0, pitch, 0, roll, 1, f, 1); put(B.fl1, 0, y * 0.9, 0, pitch, 0, roll, 1, f * (0.9 + 0.1 * Math.sin(tt * 37)), 1);
  }

  // eyes: blink + expression
  S.blinkT -= dt; if (S.blinkT < 0) { S.blinkT = 2.2 + Math.random() * 3; S.blink = 0.13; }
  S.blink = Math.max(0, S.blink - dt);
  const bl = S.blink > 0 ? 1 : 0;
  let ew = 1, eh = 1, ey = 0, er = 0;
  ew += 0.1 * dash + 0.2 * cat; eh *= 1 - 0.4 * dash - 0.3 * wind + 0.25 * cat - 0.55 * cel - 0.5 * lose; ey += 0.012 * cel - 0.01 * lose;
  if (cls === 1) er = 0.38; else if (cls === 5 || cls === 6) er = 0.25; else if (cls === 2) er = 0.2; else er = 0;
  er = er * (1 - cel) * (1 - lose * 0.5) - lose * 0.3;
  const dz = stun * Math.sin(tt * 14) * 0.5;
  const gx = m.aimRel * 0.025;
  for (let k = 0; k < 2; k++) {
    const e = B['eye' + k], sgn = k ? 1 : -1, bs = (1 - 0.9 * bl) * (1 - stun * 0.35 * (k ? 1 : 0.5));
    put(e, gx, ey, 0, 0, 0, sgn * (er + (cel > 0.5 ? 0 : 0)) + dz * sgn * 1.5 + stun * tt * 6 * sgn * 0, ew * (1 + (k && cls === 4 ? 0.1 : 0)) * (1 + stun * 0.3 * Math.sin(tt * 9 + k * 3)), Math.max(0.06, eh * bs), 1);
  }
  animHat(B, ctx.hat, t, pitch, roll);
  animStars(B, stun, tt, 0, 0, 0, 0.2);
}

const def = {
  id: 'opt04', parts, init, animate,
  tune(pal) { if ([0, 1, 3, 7].includes(pal.id)) { shade(pal.base, -0.05, 0.08); shade(pal.mid, -0.05); } shade(pal.light, -0.06); },
  mats: (pal) => ({ body: stdBody(pal), fx: fxMat() }),
  dummies: ['hat', 'fl0', 'fl1', 'bl0', 'bl1'],
};
export const build = makeOption(def);
