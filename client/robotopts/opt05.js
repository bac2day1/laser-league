// OPT 05 - CEL-SHADED ANIME MECH. Toon ramp + stable inverted-hull outlines (screen-space width, clamped to 1-3.3 px), bold colour blocking,
// small body / huge head, gauntlets and boots, expressive visor eyes, springy scarf + ahoge.
import * as THREE from 'three';
import { G, makeOption, patchBody, cached, put, Spr, Spr3, clamp, addHat, animHat, addStars, animStars, shade } from './_b_common.js';

export const meta = {
  id: 'opt05', name: 'Cel Mech',
  pitch: 'A chibi anime sports-mecha with a big head, huge gauntlets and boots, thick stable ink outlines, hard cel shading and a flowing scarf.',
  refs: 'Jet Set Radio, Guilty Gear Strive, Overwatch hero splash art, Astro Bot, Splatoon inklings',
  tris: 11000, drawCalls: 3,
  strengths: ['Most "illustrated" and iconic: outline + flat colour blocks read perfectly at 40px', 'Exaggerated hands/boots make every pose and the throw/catch readable from the high camera', 'Distinct from every other game: strong brand look', 'Humanoid athletic animation (stride, wind-up, whip, celebrate) with squash and stretch'],
  risks: ['Outlines double the vertex count (still small) and read the renderer size in onBeforeRender', 'Toon ignores the PMREM environment: chrome/holo skins are faked with banded highlights', 'Hard shading fights bloom/fog if the arena uses heavy post-processing'],
};

let _ramp = null;
const ramp = () => _ramp || (() => { const t = new THREE.DataTexture(new Uint8Array([88, 150, 214, 255]), 4, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return (_ramp = t); })();
const TOON_X = 'vec3 nn = normalize(normal); totalEmissiveRadiance += uTeam * step(0.5, fres) * 0.35 + step(0.86, nn.y) * 0.5 * uTeam + vec3(0.07) * step(0.86, nn.y);\n';
const CHROME_X = 'float cv = nn.y * 1.7 + nn.x * 0.9; totalEmissiveRadiance += vec3(0.34, 0.36, 0.4) * step(0.55, fract(cv)) + vec3(0.5) * step(0.94, fract(cv + 0.4));\n';
const OL = { uRes: { value: new THREE.Vector2(1000, 700) }, uW: { value: 0.0075 }, uMin: { value: 1.05 }, uMax: { value: 3.3 } };
const _vs = new THREE.Vector2();
const olBefore = (renderer) => { renderer.getDrawingBufferSize(_vs); OL.uRes.value.copy(_vs); };
function outlineMat(pal) {
  return cached('ol|' + pal.team.getHexString(), () => {
    const m = new THREE.MeshBasicMaterial({ color: pal.deep.clone().multiplyScalar(0.28), side: THREE.BackSide });
    m.customProgramCacheKey = () => 'cel-ol';
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, OL);
      sh.vertexShader = 'uniform vec2 uRes; uniform float uW, uMin, uMax;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vec2 nd = (projectionMatrix * vec4(normalize(transformedNormal), 0.0)).xy;
        #ifdef FLIP_SIDED
          nd = -nd;
        #endif
        vec2 dr = normalize(nd * uRes + 1e-5);
        float ppu = projectionMatrix[1][1] * uRes.y * 0.5 / max(gl_Position.w, 0.001);
        gl_Position.xy += dr * (clamp(uW * ppu, uMin, uMax) * 2.0 / uRes) * gl_Position.w;`);
    };
    return m;
  });
}
function bodyMat(pal) {
  return cached(`toon|${pal.id}|${pal.team.getHexString()}`, () => patchBody(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp() }), pal, false, TOON_X + (pal.finish === 'chrome' ? CHROME_X : '')));
}

const sg = (q, a, b, c) => (q <= 0 ? a : q === 1 ? b : c);
// per class: head [rx, ry, rz], torso scale, fist scale, boot scale, scarf kind
const CP = [
  { hd: [0.145, 0.125, 0.14], ts: 1, fist: 0.9, boot: 1, sc: 'scarf' }, // Runner
  { hd: [0.175, 0.12, 0.145], ts: 1.3, fist: 1.5, boot: 1.2, sc: 'none' }, // Smash
  { hd: [0.135, 0.13, 0.135], ts: 0.9, fist: 0.8, boot: 0.8, sc: 'cloak' }, // Ghost
  { hd: [0.15, 0.125, 0.14], ts: 1, fist: 1.05, boot: 1, sc: 'none' }, // Shock
  { hd: [0.14, 0.125, 0.14], ts: 1, fist: 0.95, boot: 0.95, sc: 'coat' }, // Snipe
  { hd: [0.13, 0.12, 0.13], ts: 0.92, fist: 0.85, boot: 0.9, sc: 'bandana' }, // Thief
  { hd: [0.14, 0.125, 0.14], ts: 0.95, fist: 0.95, boot: 1, sc: 'tail' }, // Blade
];
const HY = 0.665;

function parts(m, { cls, q }) {
  const c = CP[cls], ws = sg(q, 8, 11, 14), hs = sg(q, 5, 7, 9), [hx, hy, hz] = c.hd, top = HY + hy;
  const sq = (x, y, z, e = 0.6, e2 = e) => { const k = Math.sqrt(Math.max(x, y, z) / 0.12); return G.sq(x, y, z, e, e2, Math.max(7, Math.min(ws, Math.round(ws * k))), Math.max(5, Math.min(hs, Math.round(hs * k)))); };
  m.bone('hip', 0, 0.36, 0); m.bone('torso', 0, 0.43, 0, 'hip'); m.bone('head', 0, 0.58, 0, 'torso');
  m.bone('arm0', -0.16, 0.54, 0, 'torso'); m.bone('arm1', 0.16, 0.54, 0, 'torso'); m.bone('fore0', -0.19, 0.455, 0, 'arm0'); m.bone('fore1', 0.19, 0.455, 0, 'arm1');
  m.bone('thigh0', -0.07, 0.34, 0, 'hip'); m.bone('thigh1', 0.07, 0.34, 0, 'hip'); m.bone('shin0', -0.07, 0.21, 0, 'thigh0'); m.bone('shin1', 0.07, 0.21, 0, 'thigh1');
  m.bone('eye0', -0.052, HY - 0.005, hz * 0.9, 'head'); m.bone('eye1', 0.052, HY - 0.005, hz * 0.9, 'head'); m.bone('ant', 0, top - 0.01, 0, 'head');
  const sp = c.sc === 'tail' ? 'head' : 'torso', sy = c.sc === 'tail' ? 0.7 : 0.52, sz0 = c.sc === 'tail' ? -hz * 0.8 : -0.07;
  m.bone('s0', 0, sy, sz0, sp); m.bone('s1', 0, sy, sz0 - 0.1, 's0'); m.bone('s2', 0, sy, sz0 - 0.2, 's1');
  m.bone('fl0', -0.035, 0.38, -0.115, 'torso'); m.bone('fl1', 0.035, 0.38, -0.115, 'torso'); m.bone('bl', 0.19, 0.4, 0.1, 'fore1'); m.bone('halo', 0, 0.012, 0); m.bone('streak', 0, 0.014, 0);
  m.add('glow', G.tor(0.23, 0.007, 4, sg(q, 20, 28, 36)), 'halo', { p: [0, 0.011, 0], r: [Math.PI / 2, 0, 0], c: 'glow' });
  m.add('glow', G.streak(0.5, 0.1), 'streak', { p: [0, 0.004, -0.08], c: 'glow' });

  // ---- head: helmet, visor, ear cups, crest ----
  m.add('body', sq(hx, hy, hz, 0.72, 0.8), 'head', { p: [0, HY, 0], c: 'base', ao: 0.28 });
  m.add('body', sq(hx * 0.8, hy * 0.62, 0.05, 0.55, 0.7), 'head', { p: [0, HY - 0.005, hz * 0.8], r: [-0.05, 0, 0], c: 'deep', ao: 0 });
  m.add('body', sq(hx * 0.45, 0.012, hz * 0.55, 0.5, 0.6), 'head', { p: [0, top - 0.004, hz * 0.28], c: 'light', ao: 0 });
  m.add('body', sq(hx * 0.5, 0.028, 0.03, 0.5, 0.6), 'head', { p: [0, HY - hy * 0.72, hz * 0.7], c: 'dark', ao: 0 });
  m.pair('body', G.cyl(0.05, 0.05, 0.045, 14), 'head', 'head', { p: [hx * 0.98, HY - 0.005, 0], r: [0, 0, Math.PI / 2], c: 'light', ao: 0 });
  m.pair('glow', G.cyl(0.024, 0.024, 0.05, 10), 'head', 'head', { p: [hx * 1.0, HY - 0.005, 0], r: [0, 0, Math.PI / 2], c: 'glow' });
  const ew = cls === 5 ? 0.036 : 0.032, eh = cls === 5 ? 0.025 : cls === 2 ? 0.04 : 0.036;
  m.add('glow', sq(ew, eh, 0.012, 0.8), 'eye0', { p: [-0.052, HY - 0.005, hz * 0.9 + 0.03], c: 'eye' });
  m.add('glow', sq(cls === 4 ? 0.042 : ew, cls === 4 ? 0.046 : eh, 0.012, 0.8), 'eye1', { p: [0.052, HY - 0.005, hz * 0.9 + 0.03], c: 'eye' });
  m.add('glow', G.sph(0.008, 5, 4), 'ant', { p: [0, top + 0.095, 0], c: 'eye' });
  m.add('body', G.cyl(0.012, 0.016, 0.11, 6), 'ant', { p: [0, top + 0.04, 0], c: 'light', ao: 0 });

  // ---- torso, neck, belt ----
  const ts = c.ts;
  m.add('body', G.cyl(0.04, 0.05, 0.05, 10), 'torso', { p: [0, 0.545, 0], c: 'dark', ao: 0 });
  m.add('body', sq(0.1 * ts, 0.095, 0.085, 0.62), 'torso', { p: [0, 0.465, 0], c: 'base', ao: 0.3 });
  m.add('body', sq(0.068 * ts, 0.045, 0.03, 0.5), 'torso', { p: [0, 0.49, 0.072], c: 'light', ao: 0 });
  m.add('glow', G.sph(0.016, 8, 6), 'torso', { p: [0, 0.49, 0.1], c: 'eye' });
  m.add('body', sq(0.098 * ts, 0.022, 0.08, 0.5), 'hip', { p: [0, 0.385, 0], c: 'dark', ao: 0 });
  m.add('body', sq(0.085, 0.05, 0.07, 0.6), 'hip', { p: [0, 0.35, 0], c: 'mid', ao: 0.2 });
  m.pair('body', sq(0.068 * Math.sqrt(ts), 0.058, 0.07, 0.65), 'torso', 'torso', { p: [0.15 * Math.sqrt(ts), 0.545, 0], c: 'base', ao: 0.25 });
  m.pair('body', sq(0.07 * Math.sqrt(ts), 0.012, 0.072, 0.5, 0.6), 'torso', 'torso', { p: [0.15 * Math.sqrt(ts), 0.578, 0], c: 'light', ao: 0 });

  // ---- arms + giant gauntlets ----
  const fs = c.fist;
  m.pair('body', G.cap(0.027, 0.055, 3, 8), 'arm1', 'arm0', { p: [0.16, 0.5, 0], c: 'dark', ao: 0 });
  m.pair('body', sq(0.062 * fs, 0.07 * fs, 0.066 * fs, 0.6), 'fore1', 'fore0', { p: [0.19, 0.395, 0.022], c: 'base', ao: 0.3 });
  m.pair('body', G.cyl(0.058 * fs, 0.062 * fs, 0.03, 14), 'fore1', 'fore0', { p: [0.19, 0.452, 0.012], c: 'light', ao: 0 });
  m.pair('body', sq(0.05 * fs, 0.034 * fs, 0.03 * fs, 0.55), 'fore1', 'fore0', { p: [0.19, 0.372, 0.075 * fs], c: 'dark', ao: 0 });
  m.pair('glow', G.box(0.075 * fs, 0.01, 0.01), 'fore1', 'fore0', { p: [0.19, 0.4, 0.077 * fs], c: 'glow' });
  m.pair('body', G.sph(0.02, 7, 5), 'fore1', 'fore0', { p: [0.19 - 0.04 * fs, 0.425, 0.06 * fs], c: 'light', ao: 0 });

  // ---- legs + big boots ----
  const bs = c.boot;
  m.pair('body', G.cap(0.03, 0.06, 3, 8), 'thigh1', 'thigh0', { p: [0.07, 0.285, 0], c: 'dark', ao: 0 });
  m.pair('body', G.cyl(0.03, 0.036, 0.07, 10), 'shin1', 'shin0', { p: [0.07, 0.18, 0], c: 'mid', ao: 0 });
  m.pair('body', sq(0.07 * bs, 0.075 * bs, 0.1 * bs, 0.55), 'shin1', 'shin0', { p: [0.07, 0.085, 0.022], c: 'base', ao: 0.35 });
  m.pair('body', sq(0.055 * bs, 0.03 * bs, 0.042 * bs, 0.5), 'shin1', 'shin0', { p: [0.07, 0.085, 0.092 * bs], c: 'light', ao: 0 });
  m.pair('body', sq(0.076 * bs, 0.015, 0.108 * bs, 0.45, 0.6), 'shin1', 'shin0', { p: [0.07, 0.014, 0.022], c: 'dark', ao: 0 });
  m.pair('body', G.cyl(0.062 * bs, 0.064 * bs, 0.025, 14), 'shin1', 'shin0', { p: [0.07, 0.155, 0.0], c: 'light', ao: 0 });

  // ---- class kit ----
  const T = m.pal.trim || m.pal.light;
  switch (cls) {
    case 0:
      m.pair('body', G.cone(0.03, 0.2, 5), 'head', 'head', { p: [0.1, top - 0.02, -0.12], r: [-1.25, 0, -0.25], c: 'light', ao: 0 });
      m.pair('body', G.sq(0.02, 0.05, 0.06, 0.5, 0.5, 6, 4), 'shin1', 'shin0', { p: [0.07 + 0.07, 0.07, -0.05], r: [0.4, 0, 0.3], c: 'light', ao: 0 });
      m.add('body', sq(0.1, 0.007, 0.011, 0.5), 'head', { p: [0, HY + 0.045, hz * 0.88], c: 'light', ao: 0 }); break;
    case 1:
      m.pair('body', G.cone(0.035, 0.11, 6), 'torso', 'torso', { p: [0.17, 0.62, 0], r: [0, 0, -0.5], c: 'light', ao: 0 });
      m.pair('body', G.cone(0.035, 0.12, 6), 'head', 'head', { p: [0.1, top + 0.02, 0.06], r: [0.55, 0, -0.35], c: 'light', ao: 0 });
      m.add('body', sq(0.06, 0.03, 0.03, 0.5), 'hip', { p: [0, 0.385, 0.075], c: T, ao: 0 });
      m.add('body', sq(0.09, 0.012, 0.012, 0.5), 'head', { p: [0, HY + 0.065, hz * 0.85], c: 'dark', ao: 0 }); break;
    case 2:
      m.add('body', G.cone(0.115, 0.26, sg(q, 12, 16, 20)), 'head', { p: [0, top + 0.07, -0.05], r: [-0.55, 0, 0], c: 'base', ao: 0.15 });
      m.add('body', G.cone(0.095, 0.19, sg(q, 12, 16, 20)), 'hip', { p: [0, 0.2, -0.015], r: [Math.PI, 0, 0], c: 'mid', ao: 0 });
      m.add('glow', G.tor(0.15, 0.011, 5, 28), 'torso', { p: [0, 0.5, -0.1], c: 'glow' });
      m.add('glow', G.tor(0.105, 0.007, 4, 24), 'torso', { p: [0, 0.5, -0.1], c: 'eye' }); break;
    case 3:
      for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.4; m.add('body', G.cone(0.028, 0.15 - Math.abs(i - 2) * 0.025, 4), 'head', { p: [Math.sin(a) * 0.1, top + 0.045, Math.cos(a) * 0.015 - 0.02], r: [0, 0.7, -a * 1.3], c: i % 2 ? 'light' : 'base', ao: 0 }); }
      m.pair('body', G.tor(0.06, 0.016, 5, 16), 'head', 'head', { p: [hx + 0.03, HY - 0.005, 0], r: [0, Math.PI / 2, 0], c: 'light', ao: 0 });
      m.add('glow', G.box(0.026, 0.07, 0.01), 'torso', { p: [0, 0.465, 0.082], r: [0, 0, 0.35], c: 'eye' });
      m.pair('glow', G.tor(0.052 * fs, 0.01, 4, 16), 'fore1', 'fore0', { p: [0.19, 0.4, 0.01], r: [Math.PI / 2, 0, 0], c: 'eye' }); break;
    case 4:
      m.add('body', G.cyl(hx * 1.4, hx * 1.4, 0.012, 22), 'head', { p: [0, top - 0.04, 0.03], r: [0.18, 0, 0], c: 'dark', ao: 0 });
      m.add('body', G.cyl(hx * 0.8, hx * 0.88, 0.05, 18), 'head', { p: [0, top - 0.02, 0], c: 'dark', ao: 0 });
      m.add('body', G.tor(0.056, 0.012, 6, 20), 'head', { p: [0.052, HY - 0.005, hz * 0.9 + 0.03], c: 'light', ao: 0 });
      m.add('body', G.cyl(0.018, 0.022, 0.3, 10), 'fore1', { p: [0.19, 0.372, 0.2], r: [Math.PI / 2, 0, 0], c: 'dark', ao: 0 });
      m.add('glow', G.tor(0.02, 0.005, 4, 12), 'fore1', { p: [0.19, 0.372, 0.352], c: 'glow' });
      m.add('body', sq(0.075, 0.1, 0.045, 0.6), 'torso', { p: [0, 0.47, -0.105], c: 'dark', ao: 0.2 });
      m.pair('body', G.cyl(0.024, 0.032, 0.05, 10), 'torso', 'torso', { p: [0.035, 0.405, -0.11], c: 'mid', ao: 0 }); break;
    case 5:
      m.pair('body', G.cone(0.048, 0.13, 4), 'head', 'head', { p: [0.095, top - 0.0, 0.0], r: [0, 0.4, -0.3], c: 'base', ao: 0.1 });
      m.add('body', sq(hx * 1.03, 0.036, hz * 1.0, 0.55, 0.9), 'head', { p: [0, HY - 0.004, 0.003], c: 'deep', ao: 0 });
      m.pair('body', sq(0.04, 0.045, 0.035, 0.6), 'thigh1', 'thigh0', { p: [0.13, 0.31, 0.0], c: 'dark', ao: 0.2 });
      m.add('body', sq(0.07, 0.085, 0.045, 0.6), 'torso', { p: [0.0, 0.46, -0.1], c: 'dark', ao: 0.2 });
      m.pair('body', G.cyl(0.022, 0.03, 0.05, 10), 'torso', 'torso', { p: [0.035, 0.405, -0.115], c: 'mid', ao: 0 }); break;
    default:
      m.add('body', G.cone(0.045, 0.16, 4), 'head', { p: [0, top + 0.06, 0.04], r: [-0.2, Math.PI / 4, 0], c: 'light', ao: 0 });
      m.pair('body', G.cone(0.028, 0.15, 5), 'head', 'head', { p: [0.075, top + 0.045, 0.05], r: [0.3, 0, -0.75], c: 'base', ao: 0 });
      m.add('glow', G.box(0.014, 0.014, 0.36), 'bl', { p: [0.19, 0.4, 0.1 + 0.25], c: 'eye' });
      m.add('body', G.box(0.028, 0.034, 0.05), 'bl', { p: [0.19, 0.4, 0.1 + 0.06], c: 'dark', ao: 0 });
      m.pair('body', G.cone(0.032, 0.11, 5), 'torso', 'torso', { p: [0.19, 0.58, 0.0], r: [0, 0, -1.1], c: 'light', ao: 0 }); break;
  }
  // scarf / cloak / ponytail chain (3 segments, springy)
  const sw = c.sc === 'cloak' ? 0.1 : c.sc === 'coat' ? 0.075 : c.sc === 'tail' ? 0.018 : c.sc === 'bandana' ? 0.04 : 0.045, len = c.sc === 'tail' ? 0.12 : c.sc === 'bandana' ? 0.075 : 0.1;
  if (c.sc !== 'none') for (let i = 0; i < 3; i++) {
    const w = sw * (1 - i * 0.18), z = c.sc === 'tail' ? sz0 - 0.06 - i * 0.12 : sz0 - 0.05 - i * 0.1;
    m.add('body', G.sq(w, c.sc === 'tail' ? 0.02 : 0.012, len * 0.58, 0.55, 0.7, 10, 4), `s${i}`, { p: [0, sy, z], c: c.sc === 'cloak' ? 'mid' : 'light', ao: 0 });
  }
  if (cls === 2 || cls === 4 || cls === 5) {
    m.pair('glow', G.cone(0.028, 0.2, 8), 'fl1', 'fl0', { p: [0.035, 0.38 - 0.1, -0.115], r: [Math.PI, 0, 0], c: 'glow' });
    m.pair('glow', G.cone(0.014, 0.12, 6), 'fl1', 'fl0', { p: [0.035, 0.38 - 0.06, -0.115], r: [Math.PI, 0, 0], c: 'eye' });
  }
  addHat(m, 'head', 0, top, 0, hx);
  addStars(m, 0, top + 0.07, 0);
}

function init() {
  const s = () => new Spr(0, 11, 0.38);
  return { ph: 0, t: Math.random() * 20, s0: s(), s1: s(), s2: s(), ant: new Spr3(14, 0.3), blinkT: 1 + Math.random() * 3, blink: 0, torsoP: new Spr(0, 13, 0.5), headP: new Spr(0, 12, 0.5), armW: [new Spr(0, 16, 0.4), new Spr(0, 16, 0.4)], foreW: [new Spr(0, 16, 0.4), new Spr(0, 16, 0.4)] };
}

function animate(ctx, dt, t, s) {
  const B = ctx.B, m = ctx.mood, S = ctx.S, cls = ctx.cls, c = CP[cls];
  const { spd, dash, jet, stun, wind, cel, lose, hold } = m, cat = m.catchW, rel = m.relK.v, catK = m.catK.v;
  S.ph += dt * (spd * 15 + dash * 6); const ph = S.ph, tt = t + S.t, run = Math.max(spd - dash * 0.4, 0);
  const idle = 1 - Math.min(1, spd * 2 + dash + jet + stun + cel + lose);
  const breath = Math.sin(tt * 2.3);
  const sqy = 1 - dash * 0.1 - wind * 0.05 + catK * 0.04 + breath * 0.008 - lose * 0.05, sqx = 1 + dash * 0.06 + wind * 0.04, crouch = dash * 0.05 + wind * 0.035 + lose * 0.08 + stun * 0.04;
  const hop = Math.abs(Math.sin(tt * 7.5)) * 0.14 * cel + jet * (0.13 + 0.01 * Math.sin(tt * 5)) + Math.abs(Math.cos(ph)) * 0.026 * run;
  put(B.hip, 0, 0.36 * (sqy - 1) - crouch + hop + breath * 0.004 * idle, 0, 0, 0, 0, sqx, sqy, 1 + dash * 0.18);
  const lean = run * 0.2 + dash * 0.7 - wind * 0.28 + rel * 0.28 + lose * 0.48 - cat * 0.1 - catK * 0.08 + jet * 0.12 - cel * 0.08 + Math.sin(tt * 1.4) * 0.02 * idle;
  const twist = -wind * 0.5 + rel * 0.55 + Math.sin(ph) * 0.18 * run + stun * Math.sin(tt * 6) * 0.3 + cel * Math.sin(tt * 5) * 0.25;
  const roll = m.bank + stun * Math.sin(tt * 9) * 0.24 + Math.sin(tt * 1.1) * 0.018 * idle;
  put(B.torso, 0, 0, 0, S.torsoP.step(dt, lean), twist, roll);
  const nod = -lean * 0.6 + lose * 0.55 + stun * Math.sin(tt * 7) * 0.2 + Math.sin(tt * 1.7) * 0.025 * idle - cel * 0.12 + wind * 0.15 - 0.1 * jet;
  put(B.head, 0, 0, 0, S.headP.step(dt, nod), -twist * 0.6 + m.aimRel * 0.7 + stun * Math.sin(tt * 5) * 0.3, -roll * 0.5 + stun * 0.2 * Math.sin(tt * 4.5) + lose * 0.12);
  for (let k = 0; k < 2; k++) {
    const sgn = k ? 1 : -1, sw = Math.sin(ph + k * Math.PI), th = B['thigh' + k], sh = B['shin' + k];
    let tx = sw * 0.85 * run + dash * (k ? -0.9 : 0.35) + jet * (0.25 + 0.15 * k) + stun * Math.sin(tt * 8 + k * 2) * 0.2 + wind * (k ? 0.3 : -0.35) + lose * (k ? 0.5 : 0.7) + cat * 0.15;
    const kn = Math.max(0, Math.sin(ph + k * Math.PI + 1.3)) * 1.1 * run + dash * (k ? 0.2 : 1.3) + jet * 0.7 + lose * 0.9 + hop * 2.2 * cel + stun * 0.35 + wind * 0.2;
    tx += (k ? 0.04 : -0.04) * Math.sin(tt * 0.9) * idle;
    put(th, 0, 0, 0, tx, 0, sgn * (0.05 + jet * 0.1 + stun * 0.1 + lose * 0.1));
    put(sh, 0, 0, 0, kn, 0, 0);
  }
  for (let k = 0; k < 2; k++) {
    const sgn = k ? 1 : -1, arm = B['arm' + k], fore = B['fore' + k], th = k === 1;
    let ax = Math.sin(ph + (k ? 0 : Math.PI)) * 0.9 * run - dash * 1.2 - cat * 1.35 - hold * 0.9 - lose * 0.35 + (th ? wind * 1.95 - rel * 2.9 : -wind * 0.9) + Math.sin(tt * 1.6 + k) * 0.05 * idle + stun * Math.sin(tt * 7 + k * 2) * 0.6 - catK * 0.4;
    const az = sgn * (0.08 + jet * 1.0 + stun * 0.5 + cel * (Math.PI - 0.5 + 0.2 * Math.sin(tt * 9 + k * 2)) + lose * 0.08 + dash * 0.1 + (th ? wind * 0.2 : 0));
    ax *= 1 - cel * 0.8;
    const fx = -(0.25 + run * 0.8 * Math.max(0, Math.sin(ph + (k ? 0 : Math.PI) + 0.6)) + cat * 0.4 + hold * 0.7 + (th ? -wind * 0.5 + rel * 1.0 : wind * 0.3) + lose * 0.1 + cel * 0.3 + dash * 0.3);
    put(arm, 0, 0, 0, S.armW[k].step(dt, ax), 0, az);
    const gs = 1 + catK * 0.22 + cat * 0.1 + rel * 0.12 + (th ? wind * 0.06 : 0);
    put(fore, 0, 0, 0, S.foreW[k].step(dt, fx), 0, 0, gs, gs, gs);
  }
  put(B.bl, 0, 0, 0, 0, 0, 0, 1, 1, 0.0001 + 0.3 + 0.7 * Math.max(dash, wind, rel > 0.1 ? 1 : 0, cel * 0.6));
  const wave = Math.sin(tt * 9 + ph * 0.5) * (0.08 + 0.12 * run + 0.1 * dash), flap = c.sc === 'tail' ? 1.0 : 0.65;
  const base = -(0.95 - run * 0.55 - dash * 0.9 - jet * 0.4 - stun * 0.2) * flap - lean * 0.2 - rel * 0.2;
  for (let i = 0; i < 3; i++) { const sp = S['s' + i]; sp.step(dt, base / 2.2 + wave * (i ? 1 : 0.4) * (i % 2 ? -1 : 1)); put(B['s' + i], 0, 0, 0, sp.v, Math.sin(tt * 5 + i) * 0.05 * (run + dash), m.bank * 0.5); }
  S.ant.step(dt, clamp(-m.bank * 1.5, -0.6, 0.6) + Math.sin(tt * 2.1) * 0.06, -0.15 - lean * 0.5 - run * 0.25 - dash * 0.4, 0);
  put(B.ant, 0, 0, 0, S.ant.y, 0, S.ant.x);
  const f = 0.0001 + jet * (0.85 + 0.3 * Math.sin(tt * 41)) + 0.08 * spd + dash * 0.35;
  put(B.fl0, 0, 0, 0, 0, 0, 0, 1, f, 1); put(B.fl1, 0, 0, 0, 0, 0, 0, 1, f * (0.9 + 0.1 * Math.sin(tt * 37)), 1);
  const hsc = 1 + hop * 2 + jet * 0.2 - lose * 0.2; put(B.halo, 0, 0, 0, 0, 0, 0, hsc, 1, hsc);
  put(B.streak, 0, 0, 0, 0, 0, 0, 0.0001 + dash * 1, 1, 0.0001 + dash * (1 + 0.15 * Math.sin(tt * 30)));
  ctx.gk = 1 + jet * 0.3 + dash * 0.3 + catK * 0.15 - lose * 0.45 - stun * 0.4 * Math.abs(Math.sin(tt * 21)) + cel * 0.15 + Math.sin(tt * 3) * 0.04;
  S.blinkT -= dt; if (S.blinkT < 0) { S.blinkT = 2 + Math.random() * 3.5; S.blink = 0.12; } S.blink = Math.max(0, S.blink - dt);
  const bl = S.blink > 0 ? 1 : 0, ew = 1 + 0.12 * dash + 0.2 * cat + 0.05 * wind, eh = 1 - 0.3 * dash - 0.25 * wind + 0.25 * cat - 0.62 * cel - 0.5 * lose;
  let er = cls === 1 ? 0.35 : cls === 6 || cls === 5 ? 0.28 : cls === 2 ? 0.18 : 0.04;
  er = er * (1 - cel) * (1 - lose) - lose * 0.3 + wind * 0.15;
  for (let k = 0; k < 2; k++) {
    const sgn = k ? 1 : -1, sp = stun * Math.sin(tt * 12 + k * 3);
    put(B['eye' + k], m.aimRel * 0.02, 0.01 * cel - 0.008 * lose, 0, 0, 0, sgn * er + sp * 0.6, ew * (1 + sp * 0.35), Math.max(0.06, eh * (1 - 0.92 * bl)), 1);
  }
  animHat(B, ctx.hat, t, lean * 0.3, roll);
  animStars(B, stun, tt, 0, 0, 0, 0.19);
}

const def = {
  id: 'opt05', parts, init, animate, outline: { onBeforeRender: olBefore },
  tune(pal) { if ([0, 1, 3, 7].includes(pal.id)) { shade(pal.base, -0.07, 0.1); shade(pal.mid, -0.06); shade(pal.light, -0.14, 0.05); } shade(pal.dark, -0.04); },
  mats: (pal) => ({ body: bodyMat(pal), outline: outlineMat(pal) }),
  dummies: ['hat'],
};
export const build = makeOption(def);
