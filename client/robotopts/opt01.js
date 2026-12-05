// Option 01 - Sleek Android: smooth sculpted athletic chassis, almost no panel lines, glowing seams, gloss clear-coated paint.
import * as THREE from 'three';
import { G, createOptionRobot } from './common.js';

export const meta = {
  id: 'opt01', name: 'Sleek Android',
  pitch: 'A clean, athletic android with one smooth glossy shell, a glowing visor line and a few light seams - confident shapes instead of clutter.',
  refs: 'Tron Legacy suits, Apex Legends / Overwatch hero silhouettes, Apple-style gloss',
  tris: 21000, drawCalls: 1,
  strengths: ['Looks expensive and calm: big smooth shapes, almost no noise', 'Team colour reads instantly as one glossy shell', 'Best fit for the premium skins (chrome, holo, neon)', 'Slim silhouette is easy to read in a crowd'],
  risks: ['Less personality than a mascot', 'Needs good lighting to look glossy (we already have it)', 'Skins have fewer surfaces to show off patterns'],
};

const L = (n, p, x, y, z) => [n, p, x, y, z];
const BONES = [L('root', null, 0, 0, 0), L('pelvis', 'root', 0, 0.5, 0), L('spine', 'pelvis', 0, 0.55, 0), L('chest', 'spine', 0, 0.66, 0), L('neck', 'chest', 0, 0.84, 0), L('head', 'neck', 0, 0.88, 0),
  L('shoL', 'chest', 0.135, 0.8, 0), L('shoR', 'chest', -0.135, 0.8, 0), L('elbL', 'shoL', 0.145, 0.63, 0), L('elbR', 'elbL' && 'shoR', -0.145, 0.63, 0), L('handL', 'elbL', 0.15, 0.46, 0.01), L('handR', 'elbR', -0.15, 0.46, 0.01),
  L('hipL', 'pelvis', 0.055, 0.5, 0), L('hipR', 'pelvis', -0.055, 0.5, 0), L('kneeL', 'hipL', 0.06, 0.27, 0), L('kneeR', 'hipR', -0.06, 0.27, 0), L('footL', 'kneeL', 0.06, 0.065, 0), L('footR', 'kneeR', -0.06, 0.065, 0)];

function parts(b, ctx) {
  const P = (g, o) => b.add(g, o), pi = Math.PI, hi = !ctx.lod ? 1 : 0.6;
  // --- torso: one sculpted lathe (V-taper, narrow waist), flattened front-to-back
  const prof = [[0.001, 0.545], [0.04, 0.55], [0.058, 0.585], [0.085, 0.64], [0.112, 0.72], [0.125, 0.78], [0.118, 0.825], [0.085, 0.855], [0.04, 0.87], [0.001, 0.875]];
  P(G.lathe(prof, Math.round(40 * hi)), { bone: 'chest', scl: [1, 1, 0.66], mat: 'paint' });
  P(G.limb(0.036, 0.04, 0.07, 20), { bone: 'spine', pos: [0, 0.5, 0], mat: 'dark' });
  P(G.sph(0.088, 32, 20), { bone: 'pelvis', pos: [0, 0.49, 0], scl: [1, 0.72, 0.8], mat: 'paint' });
  P(G.tor(0.047, 0.0032, 40), { bone: 'spine', pos: [0, 0.585, 0], scl: [1, 1, 0.66], rot: [pi / 2, 0, 0], mat: 'emit' });
  P(G.tor(0.092, 0.0032, 48), { bone: 'chest', pos: [0, 0.705, 0], scl: [1, 1, 0.66], rot: [pi / 2, 0, 0], mat: 'emit' });
  P(G.cyl(0.018, 0.018, 0.008, 28), { bone: 'chest', pos: [0, 0.73, 0.073], rot: [pi / 2, 0, 0], mat: 'emit' });
  P(G.tor(0.026, 0.0035, 32), { bone: 'chest', pos: [0, 0.73, 0.072], mat: 'trim' });
  for (const sg of [-1, 1]) P(G.limb(0.0028, 0.0028, 0.15, 8), { bone: 'chest', pos: [sg * 0.092, 0.6, 0.032], rot: [0, 0, sg * 0.07], mat: 'emit' });
  P(G.limb(0.019, 0.026, 0.04, 20), { bone: 'neck', pos: [0, 0.83, 0], mat: 'dark' });
  // --- head: smooth ovoid helmet, dark glass visor wrap with a single glowing line eye, ear discs
  P(G.sph(0.066, 40, 28), { bone: 'head', pos: [0, 0.925, 0], scl: [1, 1.12, 1.06], mat: 'paint' });
  P(G.sph(0.058, 32, 22), { bone: 'head', pos: [0, 0.926, 0.027], scl: [1.0, 0.56, 0.72], mat: 'glass' });
  P(G.cap(0.0045, 0.062, 12), { bone: 'head', pos: [0, 0.928, 0.0745], rot: [0, 0, pi / 2], mat: 'emit' });
  for (const sg of [-1, 1]) { P(G.cyl(0.02, 0.02, 0.012, 24), { bone: 'head', pos: [sg * 0.066, 0.92, 0], rot: [0, 0, pi / 2], mat: 'dark' }); P(G.tor(0.014, 0.0022, 24), { bone: 'head', pos: [sg * 0.073, 0.92, 0], rot: [0, pi / 2, 0], mat: 'emit' }); }
  // --- arms: slim tapered limbs, soft shoulder caps, glowing elbow rings, mitten hands
  for (const sg of [-1, 1]) {
    const S = sg > 0 ? 'L' : 'R', top = 0.8, ex = sg * 0.145;
    P(G.sph(0.043, 28, 18), { bone: 'sho' + S, pos: [sg * 0.138, top, 0], scl: [1, 0.85, 1.02], mat: 'paint' });
    P(G.sph(0.029, 22, 14), { bone: 'sho' + S, pos: [sg * 0.138, top - 0.012, 0], mat: 'dark' });
    P(G.limb(0.025, 0.02, 0.145, 24), { bone: 'sho' + S, pos: [ex, 0.79, 0], rot: [pi, 0, 0], mat: 'paint' });
    P(G.sph(0.021, 20, 14), { bone: 'elb' + S, pos: [ex, 0.63, 0], mat: 'dark' });
    P(G.tor(0.0205, 0.0028, 28), { bone: 'elb' + S, pos: [ex, 0.63, 0], rot: [0, pi / 2, 0], mat: 'emit' });
    P(G.limb(0.022, 0.017, 0.15, 24), { bone: 'elb' + S, pos: [ex + sg * 0.004, 0.625, 0], rot: [pi, 0, 0], mat: 'paint' });
    P(G.sph(0.03, 24, 16), { bone: 'hand' + S, pos: [sg * 0.151, 0.443, 0.012], scl: [0.8, 1.2, 0.95], mat: 'dark' });
    P(G.cap(0.0095, 0.028, 10), { bone: 'hand' + S, pos: [sg * 0.138, 0.452, 0.034], rot: [0.4, 0, sg * 0.1], mat: 'dark' });
    // --- legs: long tapered thighs/shins, knee ring, sculpted boot with a glowing sole line
    const hx = sg * 0.058, kx = sg * 0.06;
    P(G.limb(0.05, 0.037, 0.22, 28), { bone: 'hip' + S, pos: [hx, 0.5, 0], rot: [pi, 0, 0], mat: 'paint' });
    P(G.sph(0.036, 22, 14), { bone: 'knee' + S, pos: [kx, 0.27, 0.002], mat: 'dark' });
    P(G.tor(0.0365, 0.0028, 28), { bone: 'knee' + S, pos: [kx, 0.27, 0.002], rot: [0, pi / 2, 0], mat: 'emit' });
    P(G.limb(0.037, 0.026, 0.205, 28), { bone: 'knee' + S, pos: [kx, 0.27, 0], rot: [pi, 0, 0], mat: 'paint' });
    P(G.sph(0.034, 24, 16), { bone: 'foot' + S, pos: [kx, 0.058, 0.0], mat: 'dark' });
    P(G.sph(0.034, 28, 18), { bone: 'foot' + S, pos: [kx, 0.036, 0.024], scl: [0.98, 0.8, 2.15], mat: 'paint' });
    P(G.box(0.062, 0.006, 0.15, 0.003), { bone: 'foot' + S, pos: [kx, 0.0085, 0.025], mat: 'dark' });
    P(G.box(0.05, 0.004, 0.12, 0.002), { bone: 'foot' + S, pos: [kx, 0.003, 0.025], mat: 'emit' });
  }
  return { unit: 1, head: { bone: 'head', cx: 0, cy: 0.925, cz: 0, rx: 0.066, ry: 0.074, rz: 0.07 }, back: { bone: 'chest', y: 0.71, z: -0.07, w: 0.2 }, sho: { L: 'shoL', R: 'shoR', x: 0.138, y: 0.8, r: 0.043 }, arm: { L: 'elbL', R: 'elbR', x: 0.145, y: 0.63, len: 0.15, r: 0.022 }, chest: { bone: 'chest', y: 0.72, z: 0.07, w: 0.2 } };
}
const def = { bones: BONES, parts, style: { stride: 0.78, arm: 0.85, bounce: 0.03, lean: 0.22, knee: 1.05, sway: 0.1, armOut: 0.1, unit: 1 }, paintL: 0.5 };
export function build(o) { return createOptionRobot(o, def); }
