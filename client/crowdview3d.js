// CrowdView: the whole audience in TWO draw calls, with all animation in the vertex shader.
//   1) fans    : one instanced mesh of camera-facing impostor quads, sampling a procedural 1024x1024 sprite atlas
//                (8 body variants x 10 poses, painted on a canvas at startup, mipmapped, alpha-to-coverage edges, no external assets)
//   2) overlay : one instanced mesh holding a few dozen waving team flags AND a few hundred phone / camera-flash sparkles
// (An optional third mesh is the black "fade volume" plane that also swallows the concrete of the far rows; pass fade:false to skip it.)
//
// INTEGRATION (render3d.js)
//   import { CrowdView } from './crowdview3d.js';  import * as venueLayout from './venue3d.js';
//   construct : this.crowd = new CrowdView(this);                 // `this` = Render3D. Fields used: scene, quality, gl (optional: anisotropy, drawing-buffer height)
//   build     : this.crowd.build(venueLayout);                    // the venue3d module namespace IS the layout (live bindings: call AFTER setArenaDims + buildVenue)
//               layout fields read: HX, HZ, TIERS, tierOff(t), tierTop(t), AISLES [[side,lat]], AISLE_W, SIDES {N,S,E,W:{pos:[x,z],out:[x,z]}}
//               optional: layout.team0 = { axis: 'x'|'z', sign: -1|1 } (which stand holds team 0; default: 'x',-1 when the arena is wider than tall,
//               else 'z',+1 i.e. bottom of the screen in the disc view), layout.K (default 0.1: sim units -> world), layout.crowdTiers (rows used, default TIERS)
//               rebuildStadium(): call crowd.build(venueLayout) again (it disposes the previous crowd by itself) and re-apply freezeStatic to crowd.group.
//   per frame : this.crowd.update(t, dt, this.camera);            // only uniforms (~0.01 ms)
//   mood      : this.crowd.setExcite(x01); this.crowd.setBrightness(1 - this.blackout * 0.7);     // brightness scales the whole crowd
//   events    : this.crowd.react(kind, team, strength, simX, simY)  // kind: goal goal3 kill node nearMiss roundWin matchWin surge strike suddenDeath
//   quality   : this.crowd.setQuality(q)  (call from applyQuality; q0 = 40% fans, no flags/sparkles, q1 = 70%, q2 = 100%)
//   theme     : this.crowd.setTheme(map)  (map.theme.accent / accent2 colour the rim light; optional)
//   cleanup   : this.crowd.dispose()
// World mapping used by react(): worldX = simX * K - HX, worldZ = simY * K - HZ  ==  (simX - map.w/2) * K  (HX = map.w*K/2).
import * as THREE from 'three';

const TAU = Math.PI * 2;
const CELL_W = 128, CELL_H = 102, COLS = 8, ROWS = 10, QW = 1.9, QH = 2.6; // atlas cell grid and world size of one fan quad
const FADE_NEAR = 5, FADE_FAR = 29; // tier offset (world units from the arena edge) where the rows start / finish darkening
const NB = 4; // simultaneous localized bursts
let seed = 1;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const rr = (a, b) => a + rnd() * (b - a);
const pick = (a) => a[(rnd() * a.length) | 0];

// ---------------------------------------------------------------------------------------------------------------- sprite atlas
const css = (c, k = 1) => `rgb(${Math.min(255, c[0] * k * 255) | 0},${Math.min(255, c[1] * k * 255) | 0},${Math.min(255, c[2] * k * 255) | 0})`;
const SKIN = [0.95, 0.72, 0.56], GREY = (v) => [v, v, v];
const HAIR = { black: [0.16, 0.09, 0.05], brown: [0.38, 0.2, 0.09], blond: [0.92, 0.72, 0.3], red: [0.72, 0.26, 0.1], white: [0.78, 0.72, 0.64] };
// 8 silhouettes: hair/hat, top, shoulder half-width, neck item
const VARIANTS = [
  { hair: 'short', hc: 'black', top: 'hoodie', sh: 0.5 }, { hair: 'long', hc: 'brown', top: 'jacket', sh: 0.46 },
  { hair: 'cap', hc: 'black', top: 'tee', sh: 0.5 }, { hair: 'beanie', hc: 'brown', top: 'scarf', sh: 0.47 },
  { hair: 'bald', hc: 'black', top: 'jersey', sh: 0.58 }, { hair: 'bun', hc: 'blond', top: 'jacket', sh: 0.42 },
  { hair: 'hood', hc: 'brown', top: 'hoodie', sh: 0.5 }, { hair: 'afro', hc: 'black', top: 'tee', sh: 0.52 },
];
// arm targets relative to each shoulder, x measured OUTWARD: [elbowX, elbowY, handX, handY]
const IDLE = [0.1, -0.42, 0.05, -0.76], CLAP = [0.12, -0.38, -0.44, -0.3];
const POSES = [
  { l: IDLE, r: IDLE }, // 0 seated idle
  { l: IDLE, r: [0.3, -0.35, 0.1, -0.1], lean: 1 }, // 1 seated lean / chatting
  { l: CLAP, r: CLAP }, // 2 seated clap
  { l: IDLE, r: [0.28, -0.12, -0.2, 0.58], phone: 1 }, // 3 seated phone up
  { l: IDLE, r: IDLE }, // 4 standing idle
  { l: CLAP, r: CLAP }, // 5 standing clap
  { l: [0.2, 0.38, 0.2, 0.88], r: [0.2, 0.38, 0.2, 0.88], up: 1 }, // 6 both arms up
  { l: [0.22, -0.4, -0.1, -0.5], r: [0.12, 0.3, 0.0, 0.8], fist: 1 }, // 7 fist pump
  { l: IDLE, r: [0.38, 0.34, 0.3, 0.9], wave: 1 }, // 8 waving one arm
  { l: [0.12, 0.38, 0.0, 0.85], r: [0.12, 0.38, 0.0, 0.85], scarf: 1 }, // 9 holding a scarf up
];

function paintFan(g, V, f) {
  const P = POSES[f], seated = f < 4, oy = seated ? -0.4 : 0, sh = V.sh, shY = 1.5 + oy, G = 0.62;
  const grad = (x0, x1, c) => { const gr = g.createLinearGradient(x0, 0, x1, 0); gr.addColorStop(0, css(c, 1.18)); gr.addColorStop(1, css(c, 0.62)); return gr; };
  const ell = (x, y, rx, ry, c, rot = 0) => { g.fillStyle = grad(x - rx, x + rx, c); g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); g.fill(); };
  const limb = (x0, y0, x1, y1, w, c) => { g.strokeStyle = grad(Math.min(x0, x1) - w, Math.max(x0, x1) + w, c); g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  g.save();
  if (P.lean) g.rotate(-0.13); // hunched toward a neighbour
  // ---- back hair / hood behind the head
  const hx = 0, hy = 1.83 + oy - (P.lean ? 0.04 : 0), hr = 0.26;
  if (V.hair === 'long') ell(hx, hy - 0.1, 0.33, 0.4, HAIR[V.hc]);
  if (V.hair === 'hood') ell(hx, hy - 0.02, 0.36, 0.38, GREY(G * 0.7));
  if (V.hair === 'afro') ell(hx, hy + 0.06, 0.42, 0.4, HAIR.black);
  // ---- torso
  const t0 = GREY(G);
  g.fillStyle = grad(-sh, sh, t0);
  g.beginPath(); g.moveTo(-sh * 0.96, -0.05); g.lineTo(-sh * 1.02, shY - 0.3); g.quadraticCurveTo(-sh * 1.04, shY + 0.02, -sh * 0.62, shY + 0.05); g.lineTo(-0.13, shY + 0.1);
  g.lineTo(0.13, shY + 0.1); g.lineTo(sh * 0.62, shY + 0.05); g.quadraticCurveTo(sh * 1.04, shY + 0.02, sh * 1.02, shY - 0.3); g.lineTo(sh * 0.96, -0.05); g.closePath(); g.fill();
  if (V.top === 'hoodie') { ell(0, shY + 0.07, 0.3, 0.14, GREY(G * 0.72)); g.fillStyle = css(GREY(G * 0.55)); g.fillRect(-sh * 0.6, shY - 0.82, sh * 1.2, 0.26); }
  if (V.top === 'jacket') { g.fillStyle = css(GREY(0.3)); g.beginPath(); g.moveTo(-0.17, shY + 0.1); g.lineTo(0.17, shY + 0.1); g.lineTo(0.03, shY - 0.7); g.lineTo(-0.03, shY - 0.7); g.fill(); ell(-0.22, shY + 0.08, 0.14, 0.09, GREY(G * 1.2)); ell(0.22, shY + 0.08, 0.14, 0.09, GREY(G * 1.2)); }
  if (V.top === 'jersey') for (const [y0, hh] of [[shY - 0.5, 0.2], [shY - 0.95, 0.2]]) { g.fillStyle = css(GREY(0.95)); g.fillRect(-sh, y0, 2 * sh, hh); }
  if (V.top === 'tee') { g.fillStyle = css(SKIN, 0.9); g.beginPath(); g.moveTo(-0.15, shY + 0.1); g.lineTo(0.15, shY + 0.1); g.lineTo(0, shY - 0.14); g.fill(); }
  // ---- neck + head
  g.fillStyle = css(SKIN, 0.78); g.fillRect(-0.1, shY, 0.2, 0.24);
  if (V.top === 'scarf') { ell(0, shY + 0.1, 0.3, 0.15, GREY(0.95)); limb(0.1, shY, 0.16, shY - 0.5, 0.16, GREY(0.95)); }
  ell(hx, hy, hr * 0.95, hr * 1.12, SKIN);
  const hh = V.hair;
  if (hh === 'short') ell(hx, hy + 0.14, 0.27, 0.19, HAIR[V.hc]);
  if (hh === 'long') { ell(hx, hy + 0.15, 0.29, 0.17, HAIR[V.hc]); limb(-0.26, hy + 0.05, -0.28, hy - 0.45, 0.14, HAIR[V.hc]); limb(0.26, hy + 0.05, 0.28, hy - 0.45, 0.14, HAIR[V.hc]); }
  if (hh === 'bun') { ell(hx, hy + 0.15, 0.27, 0.17, HAIR[V.hc]); ell(0, hy + 0.37, 0.12, 0.11, HAIR[V.hc]); }
  if (hh === 'cap') { ell(hx, hy + 0.12, 0.29, 0.2, GREY(0.5)); ell(hx + 0.2, hy + 0.08, 0.2, 0.06, GREY(0.4), 0.1); }
  if (hh === 'beanie') { ell(hx, hy + 0.13, 0.3, 0.23, GREY(0.5)); ell(hx, hy + 0.04, 0.3, 0.07, GREY(0.85)); ell(hx, hy + 0.36, 0.07, 0.07, GREY(0.85)); }
  if (hh === 'hood') { g.fillStyle = css(GREY(0.12)); g.beginPath(); g.ellipse(hx, hy - 0.02, 0.2, 0.23, 0, 0, TAU); g.fill(); ell(hx, hy - 0.03, 0.17, 0.2, SKIN, 0); }
  if (hh === 'afro') ell(hx, hy + 0.2, 0.34, 0.2, HAIR.black);
  if (hh === 'bald') ell(hx - 0.07, hy + 0.1, 0.09, 0.07, [1, 0.85, 0.7]);
  // ---- arms
  const arm = (side, a) => {
    const sx = side * sh * 0.92, sy = shY - 0.08, ex = sx + side * a[0], ey = sy + a[1], hx2 = sx + side * a[2], hy2 = sy + a[3];
    limb(sx, sy, ex, ey, 0.26, GREY(G * 0.88)); limb(ex, ey, hx2, hy2, 0.23, GREY(G * 0.85));
    if (P.phone && side > 0) { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(hx2 - 0.1, hy2 - 0.02, 0.2, 0.3, 0.04); g.fill(); }
    ell(hx2, hy2, P.fist && side > 0 ? 0.15 : 0.12, P.fist && side > 0 ? 0.15 : 0.12, SKIN);
    return [hx2, hy2];
  };
  const hl = arm(-1, P.l), hrr = arm(1, P.r);
  if (P.scarf) { g.fillStyle = grad(-0.8, 0.8, GREY(0.95)); g.beginPath(); g.moveTo(hl[0] - 0.3, hl[1] - 0.38); g.quadraticCurveTo(0, hl[1] - 0.2, hrr[0] + 0.3, hrr[1] - 0.38); g.lineTo(hrr[0] + 0.3, hrr[1] + 0.12); g.quadraticCurveTo(0, hl[1] + 0.1, hl[0] - 0.3, hl[1] + 0.12); g.fill(); }
  g.restore();
}

function buildAtlas(maxAniso) {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d');
  const sx = CELL_W / QW, sy = CELL_H / QH;
  for (let v = 0; v < COLS; v++) for (let f = 0; f < ROWS; f++) {
    g.save(); g.setTransform(sx, 0, 0, -sy, v * CELL_W + CELL_W / 2, f * CELL_H + CELL_H);
    g.beginPath(); g.rect(-QW / 2 + 0.02, 0, QW - 0.04, QH - 0.02); g.clip();
    paintFan(g, VARIANTS[v], f);
    // the bottom of every figure melts into the dark bench in front of it
    g.globalCompositeOperation = 'destination-out'; const fd = g.createLinearGradient(0, 0, 0, 0.42); fd.addColorStop(0, 'rgba(0,0,0,1)'); fd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fd; g.fillRect(-QW, 0, 2 * QW, 0.42);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = Math.min(4, maxAniso || 4);
  t.premultiplyAlpha = true; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------------------------------------------------------- shaders
const GLSL_COMMON = `
  uniform float uTime, uEx, uBright, uPx, uFlash;
  uniform vec2 uCheer, uSlump, uHalf;
  uniform vec3 uWave;           // angle, strength, width
  uniform vec4 uBurst[${NB}];   // world x, world z, amplitude, radius
  float h11(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
  float h12(float a, float b) { return fract(sin(a * 12.9898 + b * 78.233) * 43758.5453); }
  // excitement of one fan: global mood + its team's cheer + nearby bursts + the travelling wave, minus its team's slump
  vec4 mood(vec3 p, float team, float thrJit) {
    float ch = team < 0.5 ? uCheer.x : team < 1.5 ? uCheer.y : 0.35 * (uCheer.x + uCheer.y);
    float sl = team < 0.5 ? uSlump.x : team < 1.5 ? uSlump.y : 0.0;
    float b = 0.0;
    for (int i = 0; i < ${NB}; i++) { vec2 d = p.xz - uBurst[i].xy; b += uBurst[i].z * exp(-dot(d, d) / (uBurst[i].w * uBurst[i].w)); }
    float th = atan(p.z / uHalf.y, p.x / uHalf.x);
    float dw = abs(mod(th - uWave.x + 3.14159265, 6.2831853) - 3.14159265);
    float wv = uWave.y * exp(-(dw * dw) / (uWave.z * uWave.z));
    return vec4(uEx + ch + b + wv * 1.4 - sl * 1.1, wv, sl, ch + b);
  }`;

const FAN_VS = `
  attribute vec3 iPos; attribute vec4 iA, iB, iC, iD;
  uniform float uLean;
  varying vec2 vUv; varying vec4 vShirt; varying float vLight, vShift, vRimK, vTeam, vGlow;
  ${GLSL_COMMON}
  void main() {
    float variant = iA.x, phase = iA.y, tempo = iA.z, amp = iA.w, behav = iC.x, thr = iC.y, team = iC.z, fade = iC.w, flip = iD.x, sc = iD.y;
    vec4 m = mood(iPos, team, 0.0);
    float eff = m.x, wv = m.y, slump = m.z;
    float stand = smoothstep(thr - 0.05, thr + 0.05, eff);
    float tm = uTime * tempo + phase * 600.0;
    float e01 = clamp(eff, 0.0, 1.3);
    // pose: a personal clock picks one of the frames allowed by the current state; calm = slow clock, excited = fast clock
    float rate = (behav > 2.5 ? 0.11 : 0.13) + 0.55 * smoothstep(0.1, 1.0, e01);
    float slot = floor(tm * rate + phase * 40.0);
    float r = h12(slot, phase * 91.7);
    float frame;
    if (stand < 0.5) {
      frame = r < 0.6 ? 0.0 : (r < 0.8 ? 1.0 : (behav > 2.5 ? 3.0 : (e01 > 0.45 ? 2.0 : 0.0)));
      if (behav > 2.5 && r > 0.3) frame = 3.0;
      if (slump > 0.3) frame = 1.0;
      if (behav < 2.5 && e01 > 0.5 && stand < 0.5 && r > 0.5) frame = 2.0;
    } else {
      float ee = clamp(eff - thr * 0.35, 0.0, 1.3);
      if (ee < 0.35) frame = r < 0.65 ? 4.0 : 5.0;
      else if (ee < 0.8) frame = 5.0 + floor(r * 4.0);
      else frame = 6.0 + floor(r * 4.0);
      if (wv > 0.45) frame = r < 0.5 ? 6.0 : 8.0;
    }
    // vertical motion: sit/stand transition lift, personal hop when excited, tiny breathing sway when calm
    float hop = stand > 0.5 ? smoothstep(0.55, 1.0, e01) * abs(sin(tm * 3.14159)) * 0.34 * amp : 0.0;
    float lift = sin(stand * 3.14159) * 0.22 + hop + wv * 0.12;
    float sway = sin(tm * 1.7 + phase * 40.0) * (0.03 + 0.05 * (1.0 - stand)) * amp;
    // camera-facing basis: cylindrical about Y, tilted toward the camera's up vector so figures keep their height from the high gameplay camera
    vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
    vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 up = normalize(vec3(0.0, 1.0, 0.0) + uLean * vec3(camUp.x, 0.0, camUp.z) / max(camUp.y, 0.2));
    vec2 cn = position.xy;                // 0..1 across the quad
    vec3 wp = iPos + right * ((cn.x - 0.5) * ${QW.toFixed(2)} * sc + sway) + up * (cn.y * ${QH.toFixed(2)} * sc + lift);
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
    float ux = flip > 0.0 ? cn.x : 1.0 - cn.x;
    vUv = vec2((variant + 0.004 + ux * 0.992) / ${COLS.toFixed(1)}, 1.0 - (frame + 1.0 - cn.y) * ${(CELL_H / 1024).toFixed(6)});
    // rim light from the pitch: on the screen side that faces the field centre
    vec3 toC = normalize(vec3(-iPos.x, 0.0, -iPos.z) + vec3(0.001));
    float rd = sign(dot(toC, right)); vShift = 0.0032 * rd * flip;
    vShirt = iB; vTeam = team;
    vLight = fade * uBright * (0.7 + 0.3 * smoothstep(0.1, 1.0, e01)) * (1.0 + 0.25 * m.w);
    vRimK = fade * uBright * (0.7 + 1.6 * clamp(m.w, 0.0, 1.0) + 0.5 * e01);
    vGlow = mix(0.45, 1.0, fade);
  }`;

const FAN_FS = `
  precision highp float;
  uniform sampler2D uAtlas; uniform vec3 uRimA, uRimB;
  varying vec2 vUv; varying vec4 vShirt; varying float vLight, vShift, vRimK, vTeam, vGlow;
  void main() {
    vec4 t = texture2D(uAtlas, vUv);
    if (t.a < 0.03) discard;
    vec3 c = t.rgb / t.a;
    float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
    float cloth = 1.0 - smoothstep(0.03, 0.09, sat);
    vec3 col = mix(c * vShirt.w, c * vShirt.rgb, cloth);
    float em = smoothstep(0.93, 0.99, min(c.r, min(c.g, c.b)));      // pure white = phone screen
    col *= vLight;
    float rim = clamp(t.a - texture2D(uAtlas, vUv + vec2(vShift, 0.0)).a, 0.0, 1.0);
    vec3 rc = vTeam < 0.5 ? uRimA : vTeam < 1.5 ? uRimB : vec3(0.55, 0.62, 0.8);
    col += rc * rim * vRimK * 0.5;
    col = mix(col, vec3(0.55, 0.75, 1.0) * 0.9 * vGlow, em * 0.85);
    gl_FragColor = vec4(col, t.a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const OV_VS = `
  attribute vec3 iPos; attribute vec4 iA, iB; attribute float aVert; // aVert: 0 sparkle corner, 1 flag vertex
  varying vec4 vC; varying vec2 vP; varying float vKind;
  ${GLSL_COMMON}
  void main() {
    float kind = iA.x;                                // 0 phone light, 1 wristband, 2 camera flash, 3 flag
    float team = iA.y, ph = iA.z, fade = iA.w;
    vKind = kind;
    vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
    vec4 m = mood(iPos, team, 0.0);
    float e01 = clamp(m.x, 0.0, 1.3);
    vec3 wp; vec4 col = vec4(0.0);
    if (kind < 2.5) {
      if (aVert < 0.5) {
        vec2 q = position.xy - 0.5; vP = q * 2.0;
        float t = uTime + ph * 50.0;
        float f1 = fract(t * (0.17 + 0.2 * uFlash + 0.2 * e01) + ph * 7.0);
        float flash = kind > 1.5 ? smoothstep(0.0, 0.015, f1) * (1.0 - smoothstep(0.015, 0.06, f1)) : 0.0;
        float blink = 0.55 + 0.45 * sin(t * (0.6 + ph * 1.4));
        float a = kind > 1.5 ? flash * (0.8 + 0.4 * uFlash) * 3.0 : (kind > 0.5 ? 0.8 * blink * smoothstep(0.1, 0.7, e01) : 0.5 * blink);
        vec3 c = kind > 1.5 ? vec3(1.0, 1.0, 0.95) : kind > 0.5 ? vec3(1.0, 0.5, 0.9) : vec3(0.55, 0.78, 1.0);
        if (kind > 0.5 && kind < 1.5 && team < 0.5) c = vec3(0.25, 0.9, 1.0);
        float pxPerUnit = uPx / max(-(viewMatrix * vec4(iPos, 1.0)).z, 1.0);
        float size = max(0.26, 2.6 / pxPerUnit);                      // never below ~2.6 px: no sub-pixel flicker
        a *= min(1.0, 0.26 / size * 2.0 + 0.25);
        vec3 pos = iPos + vec3(0.0, 2.2 + 0.25 * sin(t * 1.3 + ph * 20.0) * (kind < 1.5 ? 1.0 : 0.0), 0.0);
        wp = pos + right * q.x * size + vec3(0.0, 1.0, 0.0) * q.y * size;
        col = vec4(c * a * mix(0.4, 1.0, fade) * uBright, 0.0);
      } else { wp = vec3(0.0, -50.0, 0.0); }
    } else {
      if (aVert > 0.5) {
        vec2 q = position.xy;                         // q.x 0..1 along the cloth, q.y 0..1 up
        float thr = ph * 0.5 + 0.28;
        float vis = smoothstep(thr, thr + 0.12, e01 + 0.0 * m.y);
        float poleH = 1.7 + 1.4 * vis;
        float t = uTime * 3.1 + ph * 30.0;
        float w = sin(q.x * 6.0 - t) * 0.1 * q.x * (0.4 + e01) + sin(t * 0.7) * 0.06;
        vec3 fwd = vec3(-right.z, 0.0, right.x);
        wp = iPos + vec3(0.0, poleH - 0.25 + (q.y - 0.5) * 0.7 * vis + w, 0.0) + right * (0.1 + q.x * 1.1 * vis) + fwd * w;
        float stripe = step(0.34, q.y) * step(q.y, 0.66);
        vec3 base = team < 0.5 ? vec3(0.1, 0.62, 0.8) : team < 1.5 ? vec3(0.8, 0.15, 0.65) : vec3(0.8);
        col = vec4(mix(base, vec3(0.9), stripe * 0.8) * (0.55 + 0.45 * q.x) * mix(0.25, 0.8, fade) * uBright, 1.0);
        vP = q;
        if (vis < 0.02) wp = vec3(0.0, -50.0, 0.0);
      } else { wp = vec3(0.0, -50.0, 0.0); }
    }
    vC = col;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }`;

const OV_FS = `
  precision highp float;
  varying vec4 vC; varying vec2 vP; varying float vKind;
  void main() {
    if (vKind < 2.5) { float a = 1.0 - smoothstep(0.0, 1.0, length(vP)); gl_FragColor = vec4(vC.rgb * a * a, 0.0); }
    else { if (vP.x < 0.03) gl_FragColor = vec4(vC.rgb * 0.3, 1.0); else gl_FragColor = vC; }
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// ---------------------------------------------------------------------------------------------------------------- the class
export class CrowdView {
  constructor(renderer) {
    this.R = renderer; this.group = new THREE.Group(); this.group.name = 'crowd'; renderer.scene.add(this.group);
    this.quality = renderer.quality ?? 2;
    this.ex = 0.3; this.exT = 0.3; this.tense = 0; this.cheer = [0, 0]; this.slump = [0, 0]; this.waveLeft = 0; this.waveDir = 1; this.bright = 1; this.flash = 0;
    this.bi = 0; this.built = false;
    const bursts = Array.from({ length: NB }, () => new THREE.Vector4(0, 0, 0, 30));
    this.u = {
      uTime: { value: 0 }, uEx: { value: 0.3 }, uBright: { value: 1 }, uPx: { value: 800 }, uFlash: { value: 0 }, uLean: { value: 0.5 },
      uCheer: { value: new THREE.Vector2() }, uSlump: { value: new THREE.Vector2() }, uHalf: { value: new THREE.Vector2(80, 45) },
      uWave: { value: new THREE.Vector3(0, 0, 0.3) }, uBurst: { value: bursts },
      uRimA: { value: new THREE.Color(0x2f7bff) }, uRimB: { value: new THREE.Color(0xff4a3d) }, uAtlas: { value: null },
    };
    this._v2 = new THREE.Vector2(); this.sx = 1; this.sy = 1; this.K = 0.1; this.HX = 80; this.HZ = 45; this.t0 = { axis: 'x', sign: -1 };
  }

  // ------------------------------------------------------------------ build: seats from the venue's tier numbers
  build(L) {
    this.clear();
    const HX = this.HX = L.HX, HZ = this.HZ = L.HZ, K = this.K = L.K || 0.1, TIERS = L.crowdTiers || L.TIERS;
    this.t0 = L.team0 || (HX >= HZ ? { axis: 'x', sign: -1 } : { axis: 'z', sign: 1 });
    this.u.uHalf.value.set(HX, HZ);
    const tex = this.atlas = buildAtlas(this.R.gl?.capabilities?.getMaxAnisotropy?.());
    this.u.uAtlas.value = tex;
    seed = 12345 + ((HX * 7 + HZ * 13) | 0);
    const A = 0.98; // lateral seat pitch: shoulders overlap a little so every row reads as a packed row
    const aisles = L.AISLES || [], aw = L.AISLE_W ?? 2;
    const inAisle = (lat, side) => aisles.some(([k, l]) => k === side && Math.abs(lat - l) < aw + 0.5);
    const rows = [];
    for (let t = 0; t < TIERS; t++) {
      const off = L.tierOff(t), y = L.tierTop(t) + 0.02;
      for (const k of ['N', 'S', 'E', 'W']) {
        const s = L.SIDES[k], ns = k === 'N' || k === 'S', half = ns ? HX + off - 1.4 : HZ + off - 3.4, n = Math.floor((2 * half) / A);
        for (let i = 0; i < n; i++) {
          const lat = -half + (i + 0.5) * A;
          if (rnd() < 0.07 + t * 0.006 || inAisle(lat, k)) continue; // ~90% occupancy, a few empty seats
          rows.push({ x: s.pos[0] + s.out[0] * (off - 0.15) + (ns ? lat : 0) + rr(-0.12, 0.12), z: s.pos[1] + s.out[1] * (off - 0.15) + (ns ? 0 : lat) + rr(-0.08, 0.08), y, t, off });
        }
      }
    }
    for (let i = rows.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [rows[i], rows[j]] = [rows[j], rows[i]]; } // shuffled so a density cut thins evenly
    this.fanTotal = rows.length;
    this.buildFans(rows);
    this.buildOverlay(rows);
    this.buildFade();
    this.setQuality(this.quality);
    this.built = true;
    return this;
  }

  team(x, z) {
    const { axis, sign } = this.t0, u = (axis === 'x' ? x / this.HX : z / this.HZ) * sign; // +1 = deep in team 0's stand
    const r = rnd(); if (r < 0.1) return 2;
    return r < 0.5 + Math.max(-0.42, Math.min(0.42, u * 0.75)) ? 0 : 1;
  }

  buildFans(rows) {
    const n = rows.length, P = new Float32Array(n * 3), A = new Float32Array(n * 4), B = new Float32Array(n * 4), C = new Float32Array(n * 4), D = new Float32Array(n * 4);
    const NEUT = [[0.5, 0.52, 0.58], [0.34, 0.36, 0.44], [0.55, 0.45, 0.36], [0.28, 0.4, 0.34], [0.5, 0.3, 0.3], [0.24, 0.28, 0.42], [0.62, 0.6, 0.55], [0.2, 0.2, 0.24], [0.45, 0.33, 0.5], [0.58, 0.48, 0.28]];
    const TEAMC = [[[0.1, 0.55, 0.7], [0.18, 0.7, 0.8], [0.08, 0.4, 0.55]], [[0.7, 0.14, 0.6], [0.55, 0.1, 0.5], [0.82, 0.3, 0.7]]];
    rows.forEach((s, i) => {
      const team = this.team(s.x, s.z), behav = (() => { const r = rnd(); return r < 0.06 ? 2 : r < 0.3 ? 1 : r < 0.42 ? 3 : 0; })();
      P.set([s.x, s.y, s.z], i * 3);
      const dFade = Math.min(1, Math.max(0, (s.off - FADE_NEAR) / (FADE_FAR - FADE_NEAR))), s01 = dFade * dFade * (3 - 2 * dFade);
      const fade = 0.09 + 0.43 * Math.pow(1 - s01, 1.6); // rows far from the pitch go dark but stay occupied
      A.set([(rnd() * 8) | 0, rnd(), rr(0.5, 2.5), rr(0.6, 1.3)], i * 4);
      const col = team < 2 && rnd() < 0.4 ? pick(TEAMC[team]) : pick(NEUT), k = rr(0.85, 1.15);
      B.set([col[0] * k, col[1] * k, col[2] * k, rr(0.45, 1.05)], i * 4);
      const thr = behav === 2 ? -1 : behav === 1 ? rr(0.18, 0.55) : behav === 3 ? rr(0.7, 1.2) : rr(0.4, 1.15);
      C.set([behav, thr, team, fade], i * 4);
      D.set([rnd() < 0.5 ? 1 : -1, rr(0.92, 1.1), 0, 0], i * 4);
    });
    const geo = this.fanGeo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [nm, arr, sz] of [['iPos', P, 3], ['iA', A, 4], ['iB', B, 4], ['iC', C, 4], ['iD', D, 4]]) geo.setAttribute(nm, new THREE.InstancedBufferAttribute(arr, sz));
    geo.instanceCount = n;
    this.fanMat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: FAN_VS, fragmentShader: FAN_FS, alphaToCoverage: true, transparent: false, depthWrite: true, side: THREE.DoubleSide });
    const mesh = this.fans = new THREE.Mesh(geo, this.fanMat); mesh.frustumCulled = false; mesh.renderOrder = 1; this.group.add(mesh);
  }

  // flags and sparkles share one instanced mesh: geometry = [4 sparkle verts | 16 flag verts], each instance only shows its own half
  buildOverlay(rows) {
    const NF = 56, NS = 520, n = NF + NS, SEG = 7;
    const pos = [], aV = [], idx = [];
    for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(x, y, 0); aV.push(0); }
    idx.push(0, 1, 2, 0, 2, 3);
    for (let i = 0; i <= SEG; i++) for (const y of [0, 1]) { pos.push(i / SEG, y, 0); aV.push(1); }
    for (let i = 0; i < SEG; i++) { const b = 4 + i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    const P = new Float32Array(n * 3), A = new Float32Array(n * 4), B = new Float32Array(n * 4);
    const front = rows.filter((s) => s.t >= 1 && s.t <= 5), all = rows;
    for (let i = 0; i < n; i++) {
      const flag = i < NF, s = flag ? front[(rnd() * front.length) | 0] : (rnd() < 0.5 ? all[(rnd() * all.length) | 0] : front[(rnd() * front.length) | 0]);
      P.set([s.x, s.y, s.z], i * 3);
      const dFade = Math.min(1, Math.max(0, (s.off - FADE_NEAR) / (FADE_FAR - FADE_NEAR))), fade = 0.15 + 0.85 * (1 - dFade);
      const team = this.team(s.x, s.z);
      const kind = flag ? 3 : (() => { const r = rnd(); return r < 0.5 ? 0 : r < 0.68 ? 1 : 2; })();
      A.set([kind, team, rnd(), fade], i * 4);
    }
    const geo = this.ovGeo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aVert', new THREE.Float32BufferAttribute(aV, 1)); geo.setIndex(idx);
    geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(P, 3)); geo.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); geo.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4));
    geo.instanceCount = n; this.ovCount = n; this.ovFlags = NF;
    this.ovMat = new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: OV_VS, fragmentShader: OV_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const mesh = this.overlay = new THREE.Mesh(geo, this.ovMat); mesh.frustumCulled = false; mesh.renderOrder = 11; this.group.add(mesh);
  }

  // A black plane above the stands: the far rows (and the concrete of the stands) sink into darkness; sampled along the view ray at ~crowd height.
  buildFade() {
    const mat = this.fadeMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uHalf: this.u.uHalf },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform vec2 uHalf; varying vec3 vW;
        void main(){
          float t = (cameraPosition.y - 6.0) / max(cameraPosition.y - vW.y, 0.001);
          vec3 p = cameraPosition + (vW - cameraPosition) * t;
          float d = max(max(abs(p.x) - uHalf.x, abs(p.z) - uHalf.y), 0.0);
          float a = smoothstep(12.0, 40.0, d); gl_FragColor = vec4(0.0, 0.0, 0.02, a * a * (3.0 - 2.0 * a) * 0.8);
        }`,
    });
    const big = Math.max(this.HX, this.HZ) * 4 + 200;
    const m = this.fade = new THREE.Mesh(new THREE.PlaneGeometry(big, big), mat); m.rotation.x = -Math.PI / 2; m.position.y = 19.5; m.renderOrder = 10; this.group.add(m);
  }

  // ------------------------------------------------------------------ controls
  setTheme(map) { const th = map?.theme; if (th?.accent !== undefined) this.u.uRimA.value.set(th.accent); if (th?.accent2 !== undefined) this.u.uRimB.value.set(th.accent2); }
  setExcite(x01) { this.exT = Math.max(0, Math.min(1.2, x01)); }
  setBrightness(b) { this.bright = Math.max(0, b); }
  setQuality(q) {
    this.quality = q;
    if (!this.fans) return;
    this.fanGeo.instanceCount = Math.floor(this.fanTotal * (q >= 2 ? 1 : q === 1 ? 0.7 : 0.4));
    this.overlay.visible = q >= 1;
    this.ovGeo.instanceCount = q >= 2 ? this.ovCount : q === 1 ? this.ovFlags + 220 : 0;
    // q1 keeps a subset of sparkles by trimming the tail (flags come first in the buffer)
  }
  startWave(team = 0, dir = 1, laps = 2) {
    const { axis, sign } = this.t0, s = team === 0 ? 1 : -1;
    this.waveAng = axis === 'x' ? (sign * s > 0 ? 0 : Math.PI) : (sign * s > 0 ? Math.PI / 2 : -Math.PI / 2);
    this.waveDir = dir; this.waveLeft = laps * TAU / 0.55; this.waveOn = true;
  }
  _burst(wx, wz, amp, rad) {
    const b = this.u.uBurst.value[this.bi++ % NB]; b.set(wx, wz, amp, rad);
  }

  react(kind, team = 0, strength = 1, simX, simY) {
    const s = Math.max(0.2, Math.min(2, strength || 1)), o = team === 0 ? 1 : 0, T = team === 0 || team === 1 ? team : -1;
    const wx = simX === undefined ? undefined : simX * this.K - this.HX, wz = simY === undefined ? undefined : simY * this.K - this.HZ;
    const cheer = (a, b) => { if (T >= 0) { this.cheer[T] = Math.min(1.6, this.cheer[T] + a * s); this.slump[o] = Math.min(1, this.slump[o] + b * s); } };
    const pulse = (amp, rad) => { if (wx !== undefined) this._burst(wx, wz, amp * s, rad); };
    switch (kind) {
      case 'goal': cheer(0.9, 0.7); pulse(0.7, 34); this.flash = Math.min(1, this.flash + 0.8); this.ex = Math.min(1.1, this.ex + 0.2); break;
      case 'goal3': cheer(1.3, 0.9); pulse(1.0, 44); this.flash = 1; this.ex = Math.min(1.2, this.ex + 0.3); break;
      case 'kill': cheer(0.28, 0.12); pulse(0.3, 20); this.ex = Math.min(1.1, this.ex + 0.05); break;
      case 'node': cheer(0.2, 0); pulse(0.15, 18); break;
      case 'nearMiss': this.cheer[0] += 0.12 * s; this.cheer[1] += 0.12 * s; pulse(0.4, 26); this.ex = Math.min(1.1, this.ex + 0.08); break;
      case 'roundWin': cheer(1.2, 0.6); this.flash = 1; this.ex = Math.min(1.2, this.ex + 0.3); if (T >= 0) this.startWave(T, 1, 1.5); break;
      case 'matchWin': cheer(1.6, 0.9); this.flash = 1; this.ex = 1.2; if (T >= 0) this.startWave(T, 1, 2.5); break;
      case 'surge': this.cheer[0] += 0.3 * s; this.cheer[1] += 0.3 * s; this.ex = Math.min(1.1, this.ex + 0.25); this.flash = Math.min(1, this.flash + 0.4); break;
      case 'strike': pulse(0.6, 22); this.cheer[0] += 0.15; this.cheer[1] += 0.15; this.ex = Math.min(1.1, this.ex + 0.1); break;
      case 'suddenDeath': this.tense = 1; this.ex = Math.min(1.2, this.ex + 0.3); break;
    }
  }

  // ------------------------------------------------------------------ per frame: only uniforms
  update(t, dt, camera) {
    if (!this.built) return;
    const u = this.u;
    this.ex += (this.exT + this.tense * 0.3 - this.ex) * (1 - Math.exp(-dt / 1.6));
    const dc = Math.exp(-dt / 2.0), ds = Math.exp(-dt / 2.4);
    this.cheer[0] *= dc; this.cheer[1] *= dc; this.slump[0] *= ds; this.slump[1] *= ds; this.tense *= Math.exp(-dt / 25); this.flash *= Math.exp(-dt / 3);
    const bs = u.uBurst.value; for (let i = 0; i < NB; i++) bs[i].z *= Math.exp(-dt / 1.4);
    if (this.waveLeft > 0) { this.waveLeft -= dt; this.waveAng += this.waveDir * 0.55 * dt; }
    const ws = u.uWave.value, wt = this.waveLeft > 0 ? 1 : 0;
    ws.x = this.waveAng || 0; ws.y += (Math.min(1, this.waveLeft * 0.4) * wt - ws.y) * (1 - Math.exp(-dt / 0.6)); ws.z = 0.3;
    u.uTime.value = t % 1200; u.uEx.value = this.ex; u.uBright.value = this.bright; u.uFlash.value = this.flash;
    u.uCheer.value.set(this.cheer[0], this.cheer[1]); u.uSlump.value.set(this.slump[0], this.slump[1]);
    const gl = this.R.gl;
    if (camera && gl?.getDrawingBufferSize) { gl.getDrawingBufferSize(this._v2); u.uPx.value = camera.projectionMatrix.elements[5] * this._v2.y * 0.5; }
  }

  clear() {
    if (!this.built && !this.fans) return;
    for (const o of [this.fans, this.overlay, this.fade]) { if (o) { this.group.remove(o); o.geometry.dispose(); o.material.dispose(); } }
    this.atlas?.dispose(); this.fans = this.overlay = this.fade = this.atlas = null; this.built = false;
  }

  dispose() { this.clear(); this.R.scene.remove(this.group); }
}
