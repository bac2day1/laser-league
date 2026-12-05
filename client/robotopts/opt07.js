// opt07 - Holo Avatar / Energy Being: a Tron-like body of translucent glowing energy over a minimal inner skeleton and a bright core.
// One alpha-blended skinned shell (fresnel rim, scan lines, circuit pulses, light trails and motes all live in that single shader mesh) + one tiny opaque glow mesh = 2 draw calls.
import * as THREE from 'three';
import { Rig, G, T, Spring, Chain, Drive, Motion, IDLE, skinSpec, glowMaterial, smooth, clamp, mix, Q } from './_c_kit.js';

export const meta = {
  id: 'opt07', name: 'Holo Avatar / Energy Being',
  pitch: 'A Tron-like athlete made of translucent glowing energy: a fresnel-lit shell with flowing circuit pulses over a bright inner skeleton and core, leaving light trails and drifting motes.',
  refs: 'Tron: Legacy programs, Overwatch holo-skins and Sombra, Rocket League boost trails, Destiny Light/Darkness shaders, Hi-Fi Rush Peppermint glow',
  tris: 3300, drawCalls: 2,
  strengths: ['Team colour is the whole figure: unmistakable at any distance and on any floor, with no paint to wash out', 'Cheapest on the GPU: 2 draw calls, 3k tris, no textures; trails/motes are bones in the same mesh', 'Most dramatic states: dash/jet light trails, stun glitch, orb charge for throws, celebration light fountain', 'Class identity is shape language: blocky hex Smash, spiky Shock, tailed Ghost, ring-scope Snipe, hooded Thief, blade-armed Blade'],
  risks: ['Translucency can look thin on very bright floors (it darkens/glows but has no solid body)', 'Skins read as shader variants (pattern/glow) rather than different materials', 'Needs alpha sorting care when many robots overlap'],
};

const CP = [
  { sx: 0.85, sz: 0.85, limb: 0.85, hexa: 0, lean: 1.3, hover: 0.0 },    // runner
  { sx: 1.35, sz: 1.3, limb: 1.4, hexa: 1, lean: 0.8, hover: 0.0 },      // smash
  { sx: 0.95, sz: 0.95, limb: 0.9, hexa: 0, lean: 1.0, hover: 1 },       // ghost
  { sx: 1.0, sz: 1.0, limb: 0.95, hexa: 1, lean: 1.0, hover: 0.0 },      // shock
  { sx: 0.8, sz: 0.8, limb: 0.8, hexa: 0, lean: 0.9, hover: 1 },         // snipe
  { sx: 0.9, sz: 0.9, limb: 0.85, hexa: 0, lean: 1.5, hover: 1 },        // thief
  { sx: 1.0, sz: 1.0, limb: 0.95, hexa: 1, lean: 1.15, hover: 0.0 },     // blade
];
const JET = [false, false, true, false, true, true, false];
const HY = 0.47;
const WHITE = new THREE.Color(1, 1, 1), GREY = new THREE.Color(0.5, 0.5, 0.5);

const VERT = /* glsl */`
attribute vec3 aux;
uniform float uTime, uGlitch;
varying vec3 vN; varying vec3 vVP; varying vec2 vUv; varying vec3 vAux; varying vec3 vCol; varying float vWY;
#include <common>
#include <skinning_pars_vertex>
float h11(float p){ p = fract(p*.1031); p *= p+33.33; p *= p+p; return fract(p); }
void main(){
  #include <skinbase_vertex>
  #include <beginnormal_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  float row = floor(transformed.y*34.0) + floor(uTime*16.0)*7.0;
  transformed.x += (h11(row)-0.5) * 0.05 * uGlitch * step(0.55, h11(row+3.0));
  vec4 wp = modelMatrix * vec4(transformed, 1.0);
  vec4 mv = viewMatrix * wp;
  vN = normalize(normalMatrix * objectNormal);
  vVP = mv.xyz; vUv = uv; vAux = aux; vCol = color; vWY = wp.y;
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */`
uniform float uTime, uAmp, uGlitch, uSkin, uFacet;
uniform vec3 uTeam, uHot, uTrim;
varying vec3 vN; varying vec3 vVP; varying vec2 vUv; varying vec3 vAux; varying vec3 vCol; varying float vWY;
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
vec3 hueShift(vec3 c, float a){ const vec3 k = vec3(0.57735); float ca = cos(a); return c*ca + cross(k,c)*sin(a) + k*dot(k,c)*(1.0-ca); }
void main(){
  vec3 V = normalize(-vVP);
  vec3 N = normalize(vN);
  if (uFacet > 0.5) N = normalize(cross(dFdx(vVP), dFdy(vVP)));
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float fres = pow(1.0 - ndv, 2.2);
  float kind = vAux.y, fade = vAux.x, seed = vAux.z;
  vec3 tint = mix(uTeam, uTrim, step(vCol.r, 0.75));
  vec3 hot = mix(tint, vec3(1.0), 0.4);
  vec3 emit; float a;
  if (kind > 2.5) {                                   // mote
    emit = mix(tint, hot, 0.6) * 1.1; a = 0.9;
  } else if (kind > 1.5) {                            // light trail / streamer: fades towards its tip
    float f = clamp(fade, 0.0, 1.0);
    emit = mix(tint, hot, f * f * 0.35) * (0.25 + 0.7 * f) * (0.55 + 0.7 * fres + 0.2 * ndv); a = f * f * 0.6;
  } else {
    float scan = smoothstep(0.7, 1.0, sin(vWY * 46.0 - uTime * 2.4) * 0.5 + 0.5) * 0.55;
    float ln = smoothstep(0.93, 1.0, abs(sin(vUv.x * 12.566)));
    float rg = smoothstep(0.94, 1.0, abs(sin(fade * 18.0 + seed * 9.0)));
    float pulse = pow(sin(fade * 9.4 - uTime * 3.0 + seed * 40.0) * 0.5 + 0.5, 6.0);
    float circuit = (ln * 0.7 + rg * 0.5) * (0.18 + 1.6 * pulse);
    float body = kind > 0.5 ? 0.34 : 0.12;
    vec3 rim = tint; float pat = circuit + scan; float baseA = body; float rimK = 1.7; float lineK = 1.0;
    if (uSkin < 0.5) { }
    else if (uSkin < 1.5) { float sp = pow(max(dot(N, normalize(vec3(-0.35, 0.75, 0.55))), 0.0), 18.0); pat = circuit * 0.5 + sp * 2.4 + scan * 0.3; rim = mix(tint, vec3(1.0), 0.35 * fres); baseA = body + 0.14; rimK = 2.1; }
    else if (uSkin < 2.5) { float w = mod(step(0.5, fract(vUv.x * 26.0)) + step(0.5, fract(vUv.y * 26.0)), 2.0); pat = circuit * 1.3 + scan * 0.3; baseA = body + 0.3 + 0.12 * w; lineK = 1.4; rimK = 1.3; }
    else if (uSkin < 3.5) { float ch = smoothstep(0.82, 1.0, abs(sin((fade * 11.0 + abs(vUv.x - 0.5) * 3.6) * 3.1416))); rim = mix(tint, uTrim, clamp(fres * 1.3, 0.0, 1.0)); pat = circuit * 0.8 + ch * 0.8 + scan * 0.3; }
    else if (uSkin < 4.5) { float sp = pow(h21(floor(vUv * vec2(22.0, 30.0)) + floor(uTime * 3.0) + seed * 7.0), 14.0) * 1.6; rim = mix(tint, vec3(1.0), 0.18); pat = circuit * 0.6 + sp + scan * 0.2; baseA = body + 0.04; rimK = 1.4; }
    else if (uSkin < 5.5) { baseA = body * 0.45; rimK = 3.4; pat = circuit * 1.6 + scan; lineK = 1.5; }
    else if (uSkin < 6.5) { float cr = abs(sin(vUv.x * 20.0 + sin(vUv.y * 17.0 + seed * 30.0) * 2.6)); float crack = smoothstep(0.09, 0.0, cr) + smoothstep(0.07, 0.0, abs(sin(vUv.y * 24.0 + sin(vUv.x * 11.0) * 2.0))); pat = crack * 2.8 + scan * 0.1; baseA = body + 0.32; rimK = 0.9; }
    else { rim = hueShift(tint, sin(vWY * 7.0 + uTime * 0.9 + fres * 2.5) * 0.6); pat = circuit * 0.9 + scan * 0.6 + 0.35 * sin(vWY * 13.0 - uTime * 1.6) * 0.5 + 0.2; }
    emit = rim * (0.1 + rimK * fres * 0.75 + pat * lineK * 0.55);
    emit = mix(emit, hot * (0.25 + 1.0 * pat) * (0.4 + fres), clamp(pat * 0.22, 0.0, 0.4));
    a = clamp(baseA * 0.85 + 0.45 * fres + pat * 0.16, 0.0, 0.92);
    if (!gl_FrontFacing) { emit *= 0.55; a *= 0.7; }
  }
  float sl = h21(vec2(floor(vWY * 42.0), floor(uTime * 18.0)));
  if (sl < uGlitch * 0.42) { emit *= 0.15; a *= 0.2; } else if (sl > 1.0 - uGlitch * 0.3) { emit = emit.bgr * 2.0; }
  emit *= uAmp; float mx = max(emit.r, max(emit.g, emit.b)); emit *= 1.0 / (1.0 + 0.6 * max(0.0, mx - 0.8)); a = clamp(a * (0.75 + 0.25 * uAmp), 0.0, 0.97);
  gl_FragColor = vec4(emit, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function makeShell(S, facet) {
  const hot = S.team.clone().lerp(WHITE, 0.55);
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAmp: { value: 1 }, uGlitch: { value: 0 }, uSkin: { value: S.id }, uFacet: { value: facet ? 1 : 0 }, uTeam: { value: S.team.clone() }, uHot: { value: hot }, uTrim: { value: S.trim ? S.trim.clone() : new THREE.Color('#ffd25a') } },
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexColors: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}
const lp = (prof, seg) => { // prof: [[y, r], ...] top to bottom -> closed lathe
  const a = prof[0], b = prof[prof.length - 1], pts = [[0, b[0] - b[1] * 0.7]];
  for (let i = prof.length - 1; i >= 0; i--) pts.push([prof[i][1], prof[i][0]]);
  pts.push([0, a[0] + a[1] * 0.7]); return G.lathe(pts, seg);
};
const sc = (g, x, y, z) => { g.scale(x, y, z); return g; };

export function build({ cls = 0, skin = 0, team = '#39e6ff', quality = 2 } = {}) {
  const q = quality | 0, c = CP[cls] || CP[0], S = skinSpec(skin, team), rig = new Rig(), jet = JET[cls];
  const seg = c.hexa ? 6 : Q(q, 8, 10, 14), NM = Q(q, 6, 9, 12), NS = Q(q, 4, 5, 6);
  const SH = (b, g, k = 0, col = WHITE, ax = -1) => rig.add(b, 'shell', g, col, 1, k, ax);
  const GL = (b, g, col = S.glow, k = 1) => rig.add(b, 'glow', g, col, k);
  const skel = S.team.clone().lerp(WHITE, 0.25).multiplyScalar(1.05 * S.glowK), core = S.team.clone().lerp(WHITE, 0.7).multiplyScalar(2.2 * S.glowK);
  const trimC = S.trim ? S.trim.clone().multiplyScalar(1.3) : null;

  // ---- skeleton
  rig.bone('hips', null, 0, HY, 0); rig.bone('chest', 'hips', 0, 0.1, 0); rig.bone('head', 'chest', 0, 0.25, 0);
  for (const [s, x] of [['L', 0.14], ['R', -0.14]]) { rig.bone('arm' + s, 'chest', x, 0.13, 0); rig.bone('fore' + s, 'arm' + s, 0, -0.15, 0); rig.bone('hand' + s, 'fore' + s, 0, -0.14, 0); }
  for (const [s, x] of [['L', 0.06], ['R', -0.06]]) { rig.bone('thigh' + s, 'hips', x, -0.03, 0); rig.bone('shin' + s, 'thigh' + s, 0, -0.22, 0); rig.bone('foot' + s, 'shin' + s, 0, -0.2, 0); }
  rig.bone('eyeL', 'head', 0.03, 0.075, 0.062); rig.bone('eyeR', 'head', -0.03, 0.075, 0.062);
  rig.bone('core', 'chest', 0, 0.02, 0.03); rig.bone('orb', 'chest', 0, 0.06, 0.27); rig.bone('hat', 'head', 0, 0.12, 0); rig.bone('ret', 'head', 0, 0.07, -0.14);
  rig.bone('t1', 'hips', 0, -0.04, 0); rig.bone('t2', 't1', 0, -0.13, 0); rig.bone('t3', 't2', 0, -0.13, 0);
  rig.bone('m1', 'head', 0, 0.07, -0.06); rig.bone('m2', 'm1', 0, -0.14, 0); rig.bone('m3', 'm2', 0, -0.14, 0);
  rig.bone('jet1', 'chest', 0.05, -0.04, -0.1); rig.bone('jet2', 'chest', -0.05, -0.04, -0.1); rig.bone('arc1', 'chest', 0.2, 0.08, 0); rig.bone('arc2', 'chest', -0.2, 0.08, 0);
  rig.bone('fx', null, 0, 0, 0); rig.bone('ringB', 'fx', 0, 0.01, 0);
  for (let i = 0; i < NM; i++) rig.bone('mt' + i, 'fx', 0, 0, 0);
  for (let k = 0; k < 3; k++) for (let i = 0; i < NS; i++) rig.bone('tr' + k + i, 'fx', 0, 0, 0);
  rig.bone('w1', 'fx', 0, 0, 0); rig.bone('w2', 'fx', 0, 0, 0);
  for (let i = 0; i < 3; i++) rig.bone('star' + i, 'head', 0, 0.2, 0);

  // ---- shell (translucent energy skin). Limbs are chain-skinned along y so joints bend smoothly.
  const L = c.limb, SX = c.sx, SZ = c.sz;
  const torso = lp([[0.77, 0.03], [0.755, 0.06], [0.72, 0.115 * SX], [0.67, 0.124 * SX], [0.6, 0.095 * SX], [0.53, 0.07 * SX], [0.48, 0.075], [0.44, 0.068], [0.41, 0.04]], seg + 2);
  sc(torso, 1, 1, 0.75 * (SZ / SX > 1 ? 1 : 1)); // slimmer depth than width
  rig.chain('shell', torso, WHITE, ['hips', 'chest'], [0.52], 0.06, 1, 0, -1);
  const legProf = [[0.46, 0.062 * L], [0.4, 0.06 * L], [0.3, 0.05 * L], [0.22, 0.042 * L], [0.14, 0.036 * L], [0.07, 0.026 * L], [0.03, 0.016 * L]];
  const armProf = [[0.73, 0.045 * L], [0.69, 0.04 * L], [0.62, 0.034 * L], [0.55, 0.031 * L], [0.47, 0.028 * L], [0.41, 0.03 * L], [0.37, 0.03 * L]];
  if (cls !== 2) for (const x of [0.06, -0.06]) rig.chain('shell', T(lp(legProf, seg), x, 0, 0), WHITE, [x > 0 ? 'thighL' : 'thighR', x > 0 ? 'shinL' : 'shinR', x > 0 ? 'footL' : 'footR'], [0.22, 0.07], 0.045, 1, 0, -1);
  for (const x of [0.14, -0.14]) rig.chain('shell', T(lp(armProf, seg), x, 0, 0), WHITE, [x > 0 ? 'armL' : 'armR', x > 0 ? 'foreL' : 'foreR', x > 0 ? 'handL' : 'handR'], [0.55, 0.41], 0.04, 1, 0, -1);
  if (cls === 2) { // ghost tail: tapering spectral wisp instead of legs
    rig.chain('shell', lp([[0.47, 0.075], [0.4, 0.085], [0.32, 0.075], [0.22, 0.055], [0.13, 0.035], [0.06, 0.02], [0.025, 0.008]], seg + 2), WHITE, ['hips', 't1', 't2', 't3'], [0.42, 0.3, 0.17], 0.05, 1, 0, -1);
  }
  // head
  const headG = G.sph(0.07, seg + 6, 9); T(headG, 0, 0.065, 0, 0, 0, 0, cls === 1 ? 1.18 : 1, cls === 4 ? 1.28 : 1.1, cls === 0 ? 1.2 : 1.05);
  SH('head', headG, 0);
  SH('chest', T(G.cyl(0.028, 0.034, 0.07, 8), 0, 0.2, 0), 0);
  // ---- inner skeleton (opaque glow) + core
  const bone = (g) => g;
  rig.chain('glow', G.taper(0.45, 0.76, 0.008, 0.008, 6, 8, true), skel, ['hips', 'chest'], [0.57], 0.06, 1);
  for (const x of [0.06, -0.06]) rig.chain('glow', T(G.taper(0.03, 0.44, 0.007, 0.01, 6, 14, true), x, 0, 0), skel, [x > 0 ? 'thighL' : 'thighR', x > 0 ? 'shinL' : 'shinR', x > 0 ? 'footL' : 'footR'], [0.22, 0.07], 0.03, 1);
  for (const x of [0.14, -0.14]) rig.chain('glow', T(G.taper(0.39, 0.72, 0.006, 0.008, 6, 12, true), x, 0, 0), skel, [x > 0 ? 'armL' : 'armR', x > 0 ? 'foreL' : 'foreR', x > 0 ? 'handL' : 'handR'], [0.55, 0.41], 0.03, 1);
  if (cls === 2) rig.chain('glow', G.taper(0.05, 0.45, 0.004, 0.008, 6, 12, true), skel, ['hips', 't1', 't2', 't3'], [0.42, 0.3, 0.17], 0.04, 1);
  for (const s of ['L', 'R']) { const x = s === 'L' ? 0.14 : -0.14; GL('arm' + s, T(G.sph(0.019, 8, 6), 0, 0, 0), skel); GL('fore' + s, T(G.sph(0.016, 8, 6), 0, 0, 0), skel); GL('hand' + s, T(G.sph(0.02 * (cls === 1 ? 1.5 : 1), 8, 6), 0, -0.02, 0), core, 0.8); void x; if (cls !== 2) { GL('thigh' + s, T(G.sph(0.02, 8, 6), 0, 0, 0), skel); GL('shin' + s, T(G.sph(0.017, 8, 6), 0, 0, 0), skel); } }
  GL('hips', T(G.sph(0.026, 8, 6), 0, 0.02, 0), skel); for (const y of [0.0, 0.07, 0.14]) GL('chest', T(G.sph(0.012, 6, 5), 0, y - 0.02, -0.01), skel);
  GL('core', T(G.sph(0.045, 12, 9), 0, 0, 0), core, 1); SH('core', T(G.sph(0.075, 10, 8), 0, 0, 0), 1);
  for (const s of [-1, 1]) GL('eye' + (s > 0 ? 'L' : 'R'), T(G.box(0.036, 0.012, 0.01, 0.004, 1), 0, 0, 0), core, 1);
  GL('head', T(G.sph(0.016, 8, 6), 0, 0.03, 0), skel, 1);
  void bone;

  // ---- skins (hats)
  const hat = S.hat;
  if (hat === 'visor') GL('head', T(G.box(0.15, 0.018, 0.01, 0.004, 1), 0, 0.075, 0.076), core, 1);
  if (hat === 'crown') for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283; GL('hat', T(G.cone(0.012, 0.055, 4), Math.cos(a) * 0.055, 0, Math.sin(a) * 0.055), trimC || core, 1); }
  if (hat === 'antenna') { GL('hat', T(G.cyl(0.003, 0.003, 0.15, 5), 0.03, 0.06, -0.02, 0, 0, -0.25), skel); GL('hat', T(G.sph(0.016, 8, 6), 0.062, 0.135, -0.02), core); }
  if (hat === 'halo') SH('hat', T(G.tor(0.12, 0.007, Math.PI * 2, 5, 34), 0, 0.06, 0, Math.PI / 2 - 0.15), 1);
  if (hat === 'horns') for (const sx of [-1, 1]) SH('hat', T(G.cone(0.02, 0.13, 6), sx * 0.07, 0.02, 0.0, 0, 0, -sx * 0.5), 1);

  // ---- class shape language
  const hand = (s) => 'hand' + s;
  if (cls === 0) { // runner: swept aero fin + streaming mane + back fins
    SH('head', T(G.box(0.012, 0.2, 0.3, 0.004, 1), 0, 0.15, -0.14, -0.7), 1);
    const r = rig.rest.m1; const g = G.plane(0.07, 0.4, 1, 6); T(g, 0, r.y - 0.2, r.z); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = (r.y - p.getY(i)) / 0.4; p.setX(i, p.getX(i) * (1 - 0.9 * f)); } g.computeVertexNormals();
    rig.chain('shell', g, WHITE, ['m1', 'm2', 'm3'], [r.y - 0.14, r.y - 0.28], 0.04, 1, 2, -1);
    for (const sx of [-1, 1]) SH('chest', T(G.box(0.01, 0.15, 0.22, 0.003, 1), sx * 0.1, 0.12, -0.12, 0.7, 0, sx * 0.2), 1);
    for (const sx of [-1, 1]) GL('shin' + (sx > 0 ? 'L' : 'R'), T(G.cone(0.016, 0.1, 4), sx * 0.0, -0.04, -0.045, -2.5), skel);
    GL('chest', T(G.cone(0.04, 0.05, 3), 0, 0.12, 0.085, Math.PI / 2 + 0.0), core, 1);
  } else if (cls === 1) { // smash: blocky shoulder blocks, cube fists, chest slab, horns
    for (const sx of [-1, 1]) { SH('arm' + (sx > 0 ? 'L' : 'R'), T(G.box(0.16, 0.1, 0.16, 0.02, 1), sx * 0.05, 0.05, 0), 1); GL('arm' + (sx > 0 ? 'L' : 'R'), T(G.box(0.17, 0.012, 0.17, 0.004, 1), sx * 0.05, 0.0, 0), skel); }
    for (const s of ['L', 'R']) { SH(hand(s), T(G.box(0.11, 0.11, 0.11, 0.02, 1), 0, -0.04, 0), 1); GL(hand(s), T(G.box(0.05, 0.05, 0.05, 0.005, 1), 0, -0.04, 0), core); }
    SH('chest', T(G.box(0.26, 0.2, 0.05, 0.015, 1), 0, 0.07, 0.1), 1);
    for (const sx of [-1, 1]) SH('head', T(G.cone(0.03, 0.14, 4), sx * 0.09, 0.15, 0.0, 0, 0, -sx * 0.6), 1);
  } else if (cls === 2) { // ghost: hood peak, hollow eyes, wisps, hover ring
    SH('head', T(G.cone(0.075, 0.2, 6), 0, 0.14, -0.06, -1.2), 0);
    SH('w1', T(G.sph(0.04, 10, 8), 0, 0, 0), 3); SH('w2', T(G.sph(0.04, 10, 8), 0, 0, 0), 3); GL('w1', T(G.sph(0.014, 6, 5), 0, 0, 0), core); GL('w2', T(G.sph(0.014, 6, 5), 0, 0, 0), core);
    SH('t3', T(G.tor(0.12, 0.007, Math.PI * 2, 5, 32), 0, 0.0, 0, Math.PI / 2), 2, WHITE, 0.6);
  } else if (cls === 3) { // shock: spiked, jagged: shoulder shards, head crown, coil rings, arcs
    for (const s of ['L', 'R']) { const sx = s === 'L' ? 1 : -1; for (let i = 0; i < 2; i++) SH('arm' + s, T(G.cone(0.025, 0.13, 4), sx * (0.04 + i * 0.04), 0.07 - i * 0.03, 0, 0, 0, -sx * (1.0 + i * 0.5)), 1); for (let i = 0; i < 3; i++) GL('fore' + s, T(G.tor(0.04, 0.006, Math.PI * 2, 4, 14), 0, -0.04 - i * 0.035, 0, Math.PI / 2), core, 0.9); }
    for (let i = 0; i < 3; i++) SH('head', T(G.cone(0.018, 0.12 - Math.abs(i - 1) * 0.04, 4), (i - 1) * 0.05, 0.19 - Math.abs(i - 1) * 0.02, -0.01, 0, 0, (i - 1) * -0.35), 1);
    const zz = [[0, 0, 0], [0.03, 0.05, 0], [-0.02, 0.09, 0], [0.04, 0.14, 0], [0.0, 0.18, 0]];
    GL('arc1', T(G.tube(zz, 0.0035, 10, 3), 0, 0, 0), core); GL('arc2', T(G.tube(zz, 0.0035, 10, 3), 0, 0, 0, 0, 0, 0, -1, 1, 1), core);
  } else if (cls === 4) { // snipe: tall + thin, ring scope, rail rod, reticle halo
    GL('head', T(G.tor(0.032, 0.005, Math.PI * 2, 5, 18), 0, 0.075, 0.07), core); SH('ret', T(G.tor(0.17, 0.004, Math.PI * 2, 4, 40), 0, 0.0, 0, 0), 2, WHITE, 0.55);
    for (const a of [0, 1.5708]) SH('ret', T(G.box(0.34, 0.004, 0.004, 0.001, 1), 0, 0, 0, 0, 0, a), 2, WHITE, 0.5);
    SH('handR', T(G.cyl(0.011, 0.016, 0.62, 6), 0, -0.34, 0), 1); GL('handR', T(G.cyl(0.004, 0.004, 0.6, 4), 0, -0.34, 0), core, 0.9);
    SH('chest', T(G.cone(0.04, 0.18, 4), 0.0, 0.2, -0.14, 0.4), 1);
  } else if (cls === 5) { // thief: cowl, crescent blade on the back, long scarf, asymmetric shoulder
    SH('head', T(G.cone(0.08, 0.22, 5), 0, 0.12, -0.06, -1.5), 0);
    SH('head', T(G.sph(0.082, 10, 8), 0, 0.075, -0.012, 0, 0, 0, 1, 1.0, 1.1), 1);
    SH('chest', T(G.tor(0.16, 0.012, Math.PI * 1.1, 4, 24), 0, 0.05, -0.1, 0.2, 0, 0.6), 1);
    const r = rig.rest.m1; const g = G.plane(0.1, 0.5, 1, 6); T(g, 0, r.y - 0.25, r.z); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = (r.y - p.getY(i)) / 0.5; p.setX(i, p.getX(i) * (1 - 0.8 * f)); } g.computeVertexNormals();
    rig.chain('shell', g, WHITE, ['m1', 'm2', 'm3'], [r.y - 0.17, r.y - 0.34], 0.05, 1, 2, -1);
    SH('armR', T(G.cone(0.03, 0.15, 4), -0.05, 0.08, 0, 0, 0, 0.9), 1);
  } else if (cls === 6) { // blade: plasma blade arm, swept forward crest, angular shoulders
    const bl = G.cone(0.03, 0.62, 4); T(bl, 0, 0, 0, 0, Math.PI / 4, 0, 0.5, 1, 1.6); T(bl, 0, -0.35, 0, Math.PI); SH('handR', bl, 1); GL('handR', T(G.box(0.005, 0.5, 0.004, 0.001, 1), 0, -0.34, 0), core, 1);
    SH('head', T(G.box(0.014, 0.17, 0.26, 0.004, 1), 0, 0.17, 0.05, 0.75), 1);
    for (const sx of [-1, 1]) SH('arm' + (sx > 0 ? 'L' : 'R'), T(G.cone(0.04, 0.16, 4), sx * 0.06, 0.07, 0.0, 0, 0, -sx * 1.15), 1);
    GL('chest', T(G.box(0.014, 0.17, 0.006, 0.002, 1), -0.03, 0.08, 0.085, 0, 0, 0.7), core); GL('chest', T(G.box(0.014, 0.17, 0.006, 0.002, 1), 0.03, 0.08, 0.085, 0, 0, -0.7), core);
  }
  if (jet) {
    if (cls === 2) {} else if (cls === 4) { SH('chest', T(G.tor(0.09, 0.008, Math.PI * 2, 4, 22), 0, 0.02, -0.12, 0.0, Math.PI / 2), 1, WHITE); }
    for (const n of ['jet1', 'jet2']) SH(n, T(G.cone(cls === 2 ? 0.045 : 0.03, 0.34, 8), 0, -0.17, 0, Math.PI), 2, WHITE, 0.85);
  }
  // ground ring, streaks, motes
  SH('ringB', T(G.tor(0.2, 0.005, Math.PI * 2, 4, 40), 0, 0, 0, Math.PI / 2), 2, WHITE, 0.55);
  for (let k = 0; k < 3; k++) for (let i = 0; i < NS; i++) { const f = 1 - i / NS; SH('tr' + k + i, T(G.oct(1, 0), 0, 0, 0, 0, 0, 0, 0.016 * (0.4 + f), 0.006 * (0.4 + f), 0.075), 2, WHITE, f); }
  for (let i = 0; i < NM; i++) SH('mt' + i, T(G.oct(0.011 + (i % 3) * 0.004, 0), 0, 0, 0), 3);

  const shellMat = makeShell(S, c.hexa);
  rig.finish({ shell: shellMat, glow: glowMaterial() });
  const by = rig.by, root = rig.root; root.name = 'opt07-' + cls;
  const hips = by.hips, chest = by.chest, head = by.head, arms = [by.armL, by.armR], fores = [by.foreL, by.foreR], thighs = [by.thighL, by.thighR], shins = [by.shinL, by.shinR], feet = [by.footL, by.footR];
  const eyes = [by.eyeL, by.eyeR], coreB = by.core, orb = by.orb, hatB = by.hat, ret = by.ret, tail = [by.t1, by.t2, by.t3], mane = [by.m1, by.m2, by.m3], jets = [by.jet1, by.jet2], arcs = [by.arc1, by.arc2], ring = by.ringB, stars = [by.star0, by.star1, by.star2];
  const mt = [], tr = [[], [], []]; for (let i = 0; i < NM; i++) mt.push(by['mt' + i]); for (let k = 0; k < 3; k++) for (let i = 0; i < NS; i++) tr[k].push(by['tr' + k + i]);
  const w1 = by.w1, w2 = by.w2, handB = [by.handL, by.handR];
  const TA = [[0.15, 0.68, -0.04], [-0.15, 0.68, -0.04], [0, 0.5, -0.1]];
  const tailC = new Chain(3, 2.6, 0.3), maneC = new Chain(3, 3.0, 0.3), D = new Drive(), Mo = new Motion();
  const seed = (cls * 17 + skin * 5) % 13, OFF = 1e-4, u = shellMat.uniforms, hs = new Spring(), ampS = new Spring(1), ringS = new Spring(0);
  let blinkT = 0, nextBlink = 1.2, rnd = 0.3 + seed * 0.05, relPulse = 0, catchPulse = 0, dashPulse = 0;
  const rifle = cls === 4 || cls === 6;

  function update(dt, t, st) {
    dt = clamp(dt || 0.016, 1 / 240, 1 / 20); st = st || IDLE; D.update(st, dt, t); Mo.track(root, dt); u.uTime.value = D.t;
    const spd = D.spd, dash = D.dash, jt = D.jet, stun = D.stun, wind = D.wind, hold = D.hold, cel = D.cel, lose = D.lose, rel = D.rel.x, cat = D.catchK, ph = D.phase, tt = D.t;
    if (D.take('relEdge')) relPulse = 1; if (D.take('catchEdge')) catchPulse = 1; if (D.take('dashEdge')) { dashPulse = 1; tailC.kick(1.5, 0); maneC.kick(1.5, 0); }
    relPulse = smooth(relPulse, 0, 2.6, dt); catchPulse = smooth(catchPulse, 0, 3, dt); dashPulse = smooth(dashPulse, 0, 2.2, dt);
    const sw = Math.sin(ph), co = Math.cos(ph), br = Math.sin(tt * 1.7 + seed);
    // ---- glide, hover, lean (floaty: continuous sines, nothing steps or stomps)
    const hov = 0.035 + c.hover * 0.04 + 0.014 * Math.sin(tt * 1.9 + seed) + jt * 0.2 + spd * 0.025 + cel * (0.12 + 0.05 * Math.sin(tt * 4)) + dash * 0.02;
    const lean = c.lean * (0.14 * spd + 0.34 * dash) + 0.12 * jt + 0.06 * wind + 0.2 * lose + (cls === 5 ? 0.1 : 0);
    hips.position.y = HY + hov - lose * 0.2 - stun * 0.02 * Math.abs(Math.sin(tt * 9));
    hips.position.x = 0.012 * Math.sin(tt * 0.8 + seed) * (1 - spd) + stun * 0.03 * Math.sin(tt * 11);
    hips.rotation.set(lean, cel * tt * 3.2 + 0.14 * spd * co + 0.2 * stun * Math.sin(tt * 6), 0.05 * spd * sw + 0.012 * Math.sin(tt * 1.1) + 0.16 * stun * Math.sin(tt * 7.5) - Mo.turn * 0.02);
    const st1 = 1 + 0.012 * br + 0.12 * dash; chest.scale.set((1 - 0.08 * dash) * (1 + 0.012 * br), 1 + 0.012 * br - 0.05 * dash, st1 * (1 + 0.15 * dash));
    chest.rotation.set(0.02 * br + 0.15 * lose, -0.45 * wind - 0.4 * rel + 0.1 * spd * co, -0.03 * spd * sw);
    // ---- legs: long soft strides, toes trailing; Ghost has its tail instead
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, ps = i ? -sw : sw;
      let tx = -0.5 * ps * spd + 0.1 * Math.sin(tt * 1.4 + i * 1.7) * (1 - spd) + 0.12 * (1 - spd), kx = 0.25 + 0.45 * spd * (0.5 + 0.5 * Math.sin(ph + (i ? 3.1 : 0) + 1.5));
      tx = mix(tx, 1.05 - 0.15 * i, dash); kx = mix(kx, 0.25, dash);
      tx = mix(tx, 0.1 + 0.06 * Math.sin(tt * 3 + i * 2), jt); kx = mix(kx, 0.5, jt);
      tx = mix(tx, 0.25 * Math.sin(tt * 8 + i * 2), stun); kx = mix(kx, 0.6, stun);
      tx = mix(tx, -0.4 + 0.5 * Math.sin(tt * 5 + i * 3), cel * 0.6); kx = mix(kx, 0.6, cel * 0.6);
      tx = mix(tx, i ? -1.25 : -1.1, lose); kx = mix(kx, i ? 2.1 : 1.9, lose);
      thighs[i].rotation.set(tx, 0, s * (0.03 + 0.08 * jt)); shins[i].rotation.x = kx; feet[i].rotation.x = 0.4 + 0.2 * jt;
    }
    // ---- arms: drift, sweep back, gather energy for throws
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, ps = i ? -sw : sw;
      let ax = 0.5 * ps * spd + 0.08 * Math.sin(tt * 1.5 + i * 2 + seed), az = s * (0.13 + 0.04 * Math.sin(tt * 1.2 + i)), fx = -(0.2 + 0.4 * spd);
      if (rifle && i === 1) { ax = -0.5 + 0.3 * ax; fx = -1.0; az = -0.08; }
      ax = mix(ax, 0.25, jt); az = mix(az, s * 0.5, jt); fx = mix(fx, -0.2, jt);
      ax = mix(ax, 1.35, dash); az = mix(az, s * 0.12, dash); fx = mix(fx, -0.05, dash);
      ax = mix(ax, -1.1, hold); az = mix(az, -s * 0.25, hold); fx = mix(fx, -0.8, hold);
      ax -= cat * 0.6; az += s * cat * 0.5;
      const wv = Math.min(1, wind * 2.5);
      if (i === 1) { ax = mix(ax, -1.2, wv) + 2.4 * rel; az = mix(az, -0.15, wv); fx = mix(fx, -0.4, wv) + 0.4 * rel; } else { ax = mix(ax, -1.25, wv); az = mix(az, 0.15, wv); fx = mix(fx, -0.4, wv); }
      ax = mix(ax, -2.75 + 0.3 * Math.sin(tt * 7 + i * 2), cel); az = mix(az, s * 0.6, cel); fx = mix(fx, -0.2, cel);
      ax = mix(ax, -0.2, lose); az = mix(az, s * 0.1, lose); fx = mix(fx, -0.5, lose);
      ax = mix(ax, 0.6 * Math.sin(tt * 7 + i * 2.4), stun); az = mix(az, s * 0.5, stun); fx = mix(fx, -0.5 + 0.3 * Math.sin(tt * 6.5 + i), stun);
      arms[i].rotation.set(ax, 0, az); fores[i].rotation.x = fx;
    }
    // ---- head, eyes
    hs.to(D.look * 0.8, dt, 5, 0.6);
    head.rotation.set(0.04 * spd - 0.12 * jt + 0.5 * lose - 0.12 * cel - 0.25 * lean + 0.04 * br, hs.x + 0.1 * Math.sin(tt * 0.6 + seed) * (1 - spd), 0.2 * stun * Math.sin(tt * 8));
    blinkT -= dt; if (tt >= nextBlink) { blinkT = 0.12; rnd = (rnd * 9301 + 49297) % 233280; nextBlink = tt + 2 + (rnd / 233280) * 3.5; } if (tt < nextBlink - 9) nextBlink = tt + 1;
    const open = 1 - (blinkT > 0 ? Math.sin(3.1416 * (1 - blinkT / 0.12)) : 0);
    for (let i = 0; i < 2; i++) { const s = i ? -1 : 1; const e = eyes[i]; const hide = cls === 4; e.scale.set(hide ? OFF : (1 + 0.5 * dash + 0.3 * cat) * (cls === 2 ? 1.2 : 1), hide ? OFF : Math.max(0.1, open * mix(1, 0.4, dash) * mix(1, 0.15, lose) * (cls === 2 ? 2.2 : 1) * (1 + 0.4 * cat)), 1); e.rotation.z = s * (0.2 + 0.2 * dash) * (1 - cel) + stun * Math.sin(tt * 9 + i * 3) * 0.6 - s * 0.3 * cel; }
    // ---- cloth-like extras
    const trail = 0.15 + 0.9 * spd + 1.3 * dash + 0.3 * jt;
    tailC.update(dt, trail * (1 - lose * 0.6) + (cls === 2 ? 0.1 : 0), clamp(Mo.side * 0.06 + Mo.turn * 0.05, -0.5, 0.5), 0.08 + 0.12 * spd + 0.03 * Math.sin(tt), tt, seed, 3.2);
    if (cls === 2) tailC.apply(tail);
    if (cls === 0 || cls === 5) { maneC.update(dt, trail * (cls === 5 ? 1.3 : 1.1) + 0.2, clamp(Mo.side * 0.06 + Mo.turn * 0.06, -0.5, 0.5), 0.1 + 0.15 * spd, tt, seed + 1, 6); maneC.apply(mane); }
    // ---- energy: core, orb, ring, glow level, glitch
    const flare = 1 + 0.12 * Math.sin(tt * 3 + seed) + 0.8 * wind * D.charge + 0.9 * catchPulse + 0.5 * relPulse + 0.4 * cel + 0.6 * dash;
    coreB.scale.setScalar(Math.max(0.2, flare * (1 - 0.6 * lose)));
    orb.scale.setScalar(wind > 0.05 ? 0.4 + 2.0 * D.charge * wind + 0.3 * Math.sin(tt * 20) * wind : relPulse > 0.05 ? 1.2 * relPulse : hold > 0.5 ? 0.7 : OFF);
    orb.position.set(0, 0.06, 0.2 + 0.1 * (1 - wind) + 0.6 * relPulse); // the released orb flies forward
    ampS.to(1 + 0.45 * dash + 0.3 * cel + 0.35 * catchPulse + 0.2 * jt - 0.55 * lose + 0.15 * wind * D.charge, dt, 6, 0.8); u.uAmp.value = Math.max(0.2, ampS.x * (1 + 0.15 * stun * Math.sin(tt * 40)));
    u.uGlitch.value = stun * 0.85 + lose * 0.25 * (0.5 + 0.5 * Math.sin(tt * 2.1)) + 0.0;
    ringS.to(1 + 0.3 * dash + 0.6 * relPulse + 0.5 * catchPulse + 0.2 * cel * Math.sin(tt * 6) + 0.4 * jt + 0.06 * Math.sin(tt * 2), dt, 6, 0.5);
    ring.scale.set(ringS.x, 1, ringS.x); ring.position.y = 0.01 + 0.0 * jt; if (cls === 2) ring.position.y = 0.0;
    // ---- motes
    for (let i = 0; i < NM; i++) {
      const f = i / NM, a = tt * (0.55 + 0.35 * (i % 3)) + i * 2.399 + seed, r = 0.2 + 0.07 * (i % 4) - 0.06 * dash;
      let x = Math.cos(a) * r, y = 0.12 + f * 0.75 + 0.05 * Math.sin(tt * 1.3 + i), z = Math.sin(a) * r;
      z -= (spd * 0.18 + dash * 0.5) * (0.4 + f);  // streams backwards when moving
      const fy = (tt * 0.5 + f * 3.1) % 1; x = mix(x, Math.cos(i * 1.9) * 0.18 * fy * (1 + fy), cel); y = mix(y, 0.1 + fy * 1.0, cel); z = mix(z, Math.sin(i * 1.9) * 0.18 * fy, cel);
      x = mix(x, orb.position.x + Math.cos(a * 3) * 0.08, wind * 0.85); y = mix(y, 0.63 + Math.sin(a * 3) * 0.08, wind * 0.85); z = mix(z, 0.27 + Math.sin(a * 2) * 0.05, wind * 0.85);
      y = mix(y, y * 0.25 + 0.03, lose); const jit = stun * (Math.sin(tt * 31 + i * 5) * 0.05); x += jit; y += stun * Math.cos(tt * 27 + i * 3) * 0.05;
      mt[i].position.set(x, y, z); mt[i].scale.setScalar(Math.max(OFF, (0.6 + 0.6 * ((i * 7) % 5) / 5) * (1 - 0.7 * lose) * (cel ? 1 - Math.abs(2 * fy - 1) * 0.6 : 1)));
    }
    // ---- light trails (dash / jet / run streaks), flame cones
    const tk = clamp(dash * 1.0 + jt * 0.6 + (spd - 0.55) * 0.9, 0, 1);
    for (let k = 0; k < 3; k++) for (let i = 0; i < NS; i++) {
      const b = tr[k][i], f = i / NS, on = tk > 0.04 && !(k === 2 && jt > 0.5);
      b.position.set(TA[k][0] + Math.sin(tt * 9 - i * 0.9 + k * 2) * 0.012 * i, TA[k][1] - 0.02 * i * (k === 2 ? 0 : 1) + (k === 2 ? 0.0 : 0), TA[k][2] - (i + 0.6) * 0.1 * (0.5 + tk));
      const sz = on ? tk * (1.0 - f * 0.4) : OFF; b.scale.set(sz, sz, on ? tk * (0.7 + 0.5 * tk) : OFF);
    }
    const fj = jt + dash * 0.5 + c.hover * 0.1 + spd * 0.1;
    for (let i = 0; i < 2; i++) { jets[i].scale.set(jet ? 1 + 0.2 * fj : OFF, jet ? 0.25 + 1.2 * fj + 0.15 * Math.sin(tt * 40 + i * 2) : OFF, jet ? 1 + 0.2 * fj : OFF); }
    if (cls === 2 && jet) { jets[0].position.set(0.0, -0.38, 0.0); jets[1].scale.setScalar(OFF); jets[0].scale.set(1.1, 0.25 + 0.9 * fj + 0.1 * Math.sin(tt * 40), 1.1); }
    if (cls === 3) for (let i = 0; i < 2; i++) { const on = Math.sin(tt * 23 + i * 4) * Math.sin(tt * 37 + i) > -0.2 ? 1 : 0; arcs[i].scale.setScalar(on * (0.7 + 0.3 * Math.sin(tt * 50)) + OFF); arcs[i].rotation.z = (i ? 1 : -1) * (0.6 + 0.2 * Math.sin(tt * 17 + i)); }
    else { arcs[0].scale.setScalar(OFF); arcs[1].scale.setScalar(OFF); }
    if (cls === 2) { const a = tt * 1.8; w1.position.set(Math.cos(a) * 0.3, 0.55 + 0.08 * Math.sin(tt * 2.3), Math.sin(a) * 0.3); w2.position.set(Math.cos(a + 3.14) * 0.3, 0.45 + 0.08 * Math.sin(tt * 2.3 + 2), Math.sin(a + 3.14) * 0.3); w1.scale.setScalar(1 + 0.2 * Math.sin(tt * 6)); w2.scale.setScalar(1 + 0.2 * Math.sin(tt * 6 + 1)); } else { w1.scale.setScalar(OFF); w2.scale.setScalar(OFF); }
    if (cls === 4) { ret.rotation.z = tt * 0.6 + 0.8 * wind; ret.rotation.y = 0.0; ret.scale.setScalar(1 + 0.3 * wind + 0.1 * Math.sin(tt * 2)); } else ret.scale.setScalar(OFF);
    hatB.position.y = 0.12 + 0.01 * Math.sin(tt * 2.4); hatB.rotation.y = tt * 0.9;
    for (let i = 0; i < 3; i++) { const a = tt * 4.5 + i * 2.094; stars[i].position.set(Math.cos(a) * 0.12, 0.22, Math.sin(a) * 0.12); stars[i].scale.setScalar(OFF); }
    void handB;
  }
  update(0.016, 0, IDLE);
  return { root, update, dispose() { rig.dispose(); shellMat.dispose(); } };
}
