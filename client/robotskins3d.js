// Skin shaders for the new robot. The atlas gives every texel an ID (team paint / trim / other); skins re-tint the paint and trim layers and add
// procedural patterns in robot space (stable on the body while it animates). Team colour always stays dominant; metal/rubber/glass layers are untouched.
import * as THREE from 'three';
import { skinById } from '../shared/skins.js';
import { tint } from './robotkit3d.js';

const HEAD = `uniform float uTime; uniform vec3 uPaint, uTrim, uTeam, uA, uB, uDark, uLight; uniform float uEm; varying vec3 vSkP;
float skH(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float skN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(skH(i), skH(i + vec3(1,0,0)), f.x), mix(skH(i + vec3(0,1,0)), skH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(skH(i + vec3(0,0,1)), skH(i + vec3(1,0,1)), f.x), mix(skH(i + vec3(0,1,1)), skH(i + vec3(1,1,1)), f.x), f.y), f.z); }
vec2 skPlane(vec3 p) { vec3 an = abs(normalize(cross(dFdx(p), dFdy(p)))); return an.y > max(an.x, an.z) ? p.xz : (an.x > an.z ? p.zy : p.xy); }
`;
// one snippet per look; available: tmask (team paint 0..1), trimm (trim layer 0..1), pl (panel-line shading), vSkP (robot-space position), uniforms above
const MODES = {
  classic: ``,
  chrome: `vec3 rv = reflect(-normalize(vViewPosition), normal); float sky = smoothstep(-0.2, 0.45, rv.y);
    float strip = smoothstep(0.62, 0.72, sin(rv.x * 4.0 + rv.y * 2.2) * 0.5 + 0.5) * smoothstep(-0.1, 0.3, rv.y);
    float ch = max(tmask, trimm); metalnessFactor = mix(metalnessFactor, 0.95, ch); roughnessFactor = mix(roughnessFactor, 0.12, ch);
    totalEmissiveRadiance += (mix(uDark, uLight, sky) * (0.4 + 0.9 * sky) + uLight * strip * 0.9) * 0.75 * ch * pl;`,
  carbon: `vec2 q = skPlane(vSkP) / 0.3; vec2 c = floor(q), f = fract(q); float chk = mod(c.x + c.y, 2.0);
    float strand = chk < 0.5 ? sin(f.y * 3.14159) : sin(f.x * 3.14159); float seam = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
    vec3 cw = mix(uDark, uLight, strand * 0.85) * smoothstep(0.0, 0.12, seam) * pl;
    diffuseColor.rgb = mix(diffuseColor.rgb, cw, tmask); roughnessFactor = mix(roughnessFactor, mix(0.5, 0.2, strand), tmask); metalnessFactor = mix(metalnessFactor, 0.3, tmask);
    totalEmissiveRadiance += uTeam * trimm * 0.9;`,
  champion: `vec2 q = skPlane(vSkP); float v = q.y * 1.1 + abs(q.x) * 0.55; float cv = fract(v);
    vec3 cp = diffuseColor.rgb * mix(0.72, 1.08, step(0.5, cv)); float tl = smoothstep(0.0, 0.03, cv) * (1.0 - smoothstep(0.075, 0.105, cv));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(cp, uTrim * pl, tl), tmask); metalnessFactor = mix(metalnessFactor, 1.0, tmask * tl); roughnessFactor = mix(roughnessFactor, 0.25, tmask * tl);`,
  frost: `vec3 sp = vSkP * 1.4; float fr = skN(sp) * 0.55 + skN(sp * 2.7) * 0.3 + skN(sp * 6.0) * 0.15; float of = pow(max(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 0.0), 2.2);
    vec3 fc = mix(uLight, uDark, smoothstep(0.35, 0.8, fr) * 0.75 + of * 0.45) * pl; float sp2 = step(0.93, skN(vSkP * 14.0 + floor(uTime * 0.7) * 3.1));
    diffuseColor.rgb = mix(diffuseColor.rgb, fc, tmask); roughnessFactor = mix(roughnessFactor, mix(0.7, 0.45, fr), tmask); metalnessFactor = mix(metalnessFactor, 0.05, tmask);
    totalEmissiveRadiance += (uTeam * of * 0.3 + vec3(1.0) * sp2 * 0.5) * tmask;`,
  neon: `vec2 q = skPlane(vSkP); vec2 g = abs(fract(q * vec2(0.9, 1.05)) - 0.5); float ln = max(1.0 - smoothstep(0.0, 0.04, g.y), (1.0 - smoothstep(0.0, 0.035, g.x)) * 0.7);
    float of = pow(max(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 0.0), 3.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, uDark * pl, tmask); totalEmissiveRadiance += uTeam * (ln * 1.6 + of * 1.6 + 0.03) * tmask + uTeam * trimm * 0.8;`,
  ember: `vec3 sp = vSkP * 1.5; float n = skN(sp) * 0.62 + skN(sp * 2.3 + 7.0) * 0.38; float ck = 1.0 - smoothstep(0.0, 0.022, abs(n - 0.5)); float ck2 = 1.0 - smoothstep(0.0, 0.04, abs(skN(sp * 0.6 + 3.1) - 0.5));
    float pulse = 0.5 + 0.5 * sin(uTime * 2.2 + vSkP.y * 0.9 + n * 6.0); float heat = max(ck, ck2 * 0.4);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(uDark * (0.7 + 0.6 * n), uTeam * 0.3, heat * 0.5) * pl, tmask); roughnessFactor = mix(roughnessFactor, mix(0.7, 0.4, heat), tmask);
    totalEmissiveRadiance += uTeam * heat * (0.8 + 1.3 * pulse) * tmask;`,
  holo: `float hf = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
    float hk = 0.5 + 0.5 * sin(6.28318 * (hf * 1.1 + vSkP.y * 0.12 + vSkP.x * 0.05 + uTime * 0.12)); vec3 hue = mix(uA, uB, hk);
    diffuseColor.rgb = mix(diffuseColor.rgb, hue * 0.8 * pl, tmask * 0.9); metalnessFactor = mix(metalnessFactor, 0.5, tmask); roughnessFactor = mix(roughnessFactor, 0.2, tmask);
    totalEmissiveRadiance += hue * (0.06 + hf * 0.4) * tmask;`,
  camo: `vec3 sp = floor(vSkP * vec3(2.6, 2.6, 2.6)) ; float a = skH(sp), b2 = skH(sp + 17.0 + floor(vSkP.y * 1.3)); vec3 cc = a < 0.34 ? uDark : (a < 0.68 ? uPaint : uLight); cc = b2 > 0.86 ? uDark * 0.6 : cc;
    diffuseColor.rgb = mix(diffuseColor.rgb, cc * pl, tmask); roughnessFactor = mix(roughnessFactor, 0.75, tmask); metalnessFactor = mix(metalnessFactor, 0.05, tmask);`,
  circuit: `vec2 q = skPlane(vSkP) * 3.2; vec2 c = floor(q), f = fract(q); float h = skH(vec3(c, 3.0)); float trace = 0.0;
    if (h < 0.4) trace = 1.0 - smoothstep(0.0, 0.07, abs(f.y - 0.5)); else if (h < 0.8) trace = 1.0 - smoothstep(0.0, 0.07, abs(f.x - 0.5)); else trace = 1.0 - smoothstep(0.1, 0.2, length(f - 0.5));
    float flow = 0.6 + 0.4 * sin(uTime * 3.0 + (q.x + q.y) * 1.3 + h * 9.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, uDark * pl, tmask); roughnessFactor = mix(roughnessFactor, 0.35, tmask);
    totalEmissiveRadiance += uTeam * trace * flow * 1.5 * tmask + uTeam * trimm * 0.8;`,
  hex: `vec2 q = skPlane(vSkP) * 2.4; q.x *= 0.866; vec2 r = vec2(1.0, 1.732), h1 = mod(q, r) - r * 0.5, h2 = mod(q - r * 0.5, r) - r * 0.5;
    vec2 gv = dot(h1, h1) < dot(h2, h2) ? h1 : h2; vec2 ag = abs(gv); float hd = max(dot(ag, normalize(vec2(1.0, 1.732))), ag.x); float edge = smoothstep(0.42, 0.5, hd);
    float cell = skH(vec3(floor(q * 1.0), 1.0)); vec3 hc = mix(uPaint * 0.7, uPaint * 1.15, cell);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(hc, uDark, edge) * pl, tmask); totalEmissiveRadiance += uTeam * edge * 0.5 * tmask; roughnessFactor = mix(roughnessFactor, 0.4, tmask);`,
  racing: `float x = abs(vSkP.x); float s1 = 1.0 - smoothstep(0.17, 0.2, x), s2 = smoothstep(0.3, 0.33, x) * (1.0 - smoothstep(0.42, 0.45, x)); float zone = step(3.9, vSkP.y);
    float stripe = max(s1, s2) * zone; diffuseColor.rgb = mix(diffuseColor.rgb, uTrim * pl, tmask * stripe); roughnessFactor = mix(roughnessFactor, 0.18, tmask);
    float chk = mod(floor(vSkP.z * 3.0) + floor(vSkP.y * 3.0), 2.0); diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(0.02), chk), tmask * step(vSkP.y, 1.6));`,
  stealth: `float of = pow(max(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 0.0), 2.6);
    diffuseColor.rgb = mix(diffuseColor.rgb, uDark * pl, tmask); roughnessFactor = mix(roughnessFactor, 0.85, tmask); metalnessFactor = mix(metalnessFactor, 0.2, tmask);
    totalEmissiveRadiance += uTeam * of * 1.8 * tmask + uTeam * trimm * 1.2;`,
  royal: `vec2 q = skPlane(vSkP) * 2.2; float fl = sin(q.x * 3.0 + sin(q.y * 4.0) * 1.3) * sin(q.y * 3.0 + sin(q.x * 3.0) * 1.1); float gold = smoothstep(0.55, 0.62, abs(fl));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(uPaint, uTrim, gold) * pl, tmask); metalnessFactor = mix(metalnessFactor, mix(0.2, 1.0, gold), tmask); roughnessFactor = mix(roughnessFactor, mix(0.2, 0.28, gold), tmask);`,
  magma: `vec3 sp = vSkP * vec3(1.3, 1.1, 1.3); float n = skN(sp) * 0.6 + skN(sp * 2.1 + 4.0) * 0.4; float vein = 1.0 - smoothstep(0.0, 0.07, abs(n - 0.52)); float rise = smoothstep(0.0, 6.5, vSkP.y);
    float pulse = 0.6 + 0.4 * sin(uTime * 1.6 + n * 8.0 - vSkP.y); diffuseColor.rgb = mix(diffuseColor.rgb, uDark * (0.6 + 0.8 * n) * pl, tmask); roughnessFactor = mix(roughnessFactor, 0.8, tmask);
    totalEmissiveRadiance += uTeam * (vein * (1.0 + 1.6 * pulse) + (1.0 - rise) * 0.35) * tmask;`,
  glitch: `float band = floor(vSkP.y * 7.0 + floor(uTime * 6.0) * 1.7); float gh = skH(vec3(band, 2.0, floor(uTime * 6.0))); float shift = step(0.82, gh);
    vec3 ca = mix(uA, uB, step(0.5, skH(vec3(band, 5.0, 1.0)))); vec3 base = mix(uPaint, ca, shift) * pl; float scan = 0.85 + 0.15 * sin(vSkP.y * 90.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, base * scan, tmask); totalEmissiveRadiance += uTeam * shift * 1.2 * tmask + uTeam * trimm * (0.5 + 0.6 * step(0.5, fract(uTime * 3.0)));`,
  gladiator: `float plate = fract(vSkP.y * 1.6); float pl2 = smoothstep(0.0, 0.05, plate) * (1.0 - smoothstep(0.93, 1.0, plate)); float rv = skN(vSkP * 9.0);
    vec3 pc = diffuseColor.rgb * (0.85 + 0.3 * rv) * mix(0.55, 1.0, pl2); diffuseColor.rgb = mix(diffuseColor.rgb, mix(pc, uTrim * 0.9, 1.0 - pl2) * pl, tmask);
    metalnessFactor = mix(metalnessFactor, mix(0.25, 0.9, 1.0 - pl2), tmask); roughnessFactor = mix(roughnessFactor, 0.5, tmask);`,
  samurai: `float lace = fract(vSkP.y * 2.4); float ls = smoothstep(0.0, 0.06, lace) * (1.0 - smoothstep(0.12, 0.2, lace)); float kv = abs(fract(vSkP.x * 2.2 + vSkP.z * 0.3) - 0.5);
    vec3 pc = diffuseColor.rgb; diffuseColor.rgb = mix(pc, mix(pc, uTrim * pl, ls * 0.9), tmask); roughnessFactor = mix(roughnessFactor, 0.12, tmask); metalnessFactor = mix(metalnessFactor, 0.2, tmask);
    totalEmissiveRadiance += uTeam * (1.0 - smoothstep(0.0, 0.03, kv)) * 0.25 * tmask;`,
};

// per-look colours: paint lightness, extra tones, trim, emissive multiplier
function palette(mode, team, trimHex) {
  const T = new THREE.Color(team);
  const P = { paint: tint(team, 0.46), dark: tint(team, 0.1), light: tint(team, 0.7), trim: trimHex ? new THREE.Color(trimHex) : tint(team, 0.78, 0.25), a: tint(team, 0.5, 1, -25), b: tint(team, 0.5, 1, 25), em: 1.6, team: T.clone() };
  switch (mode) {
    case 'carbon': P.dark = tint(team, 0.06); P.light = tint(team, 0.28); P.paint = tint(team, 0.2); P.trim = tint(team, 0.5); break;
    case 'frost': P.light = tint(team, 0.82, 0.8); P.dark = tint(team, 0.5, 0.9); P.paint = P.light; P.trim = new THREE.Color(0xf4f9ff); break;
    case 'neon': P.dark = tint(team, 0.035); P.paint = P.dark; break;
    case 'ember': P.dark = tint(team, 0.07, 0.55); P.paint = P.dark; break;
    case 'chrome': P.dark = tint(team, 0.12); P.light = tint(team, 0.76); P.paint = tint(team, 0.55); break;
    case 'camo': P.dark = tint(team, 0.17, 0.8); P.paint = tint(team, 0.4); P.light = tint(team, 0.62); break;
    case 'circuit': P.dark = tint(team, 0.045); P.paint = P.dark; break;
    case 'hex': P.dark = tint(team, 0.08); P.paint = tint(team, 0.4); break;
    case 'racing': P.paint = tint(team, 0.5); P.trim = new THREE.Color(0xf6f6f6); break;
    case 'stealth': P.dark = tint(team, 0.03, 0.7); P.paint = P.dark; P.trim = tint(team, 0.3); break;
    case 'royal': P.paint = tint(team, 0.22); break;
    case 'magma': P.dark = tint(team, 0.06, 0.5); P.paint = P.dark; break;
    case 'glitch': P.paint = tint(team, 0.42); break;
    case 'gladiator': P.paint = tint(team, 0.4); break;
    case 'samurai': P.paint = tint(team, 0.3); break;
    case 'champion': P.paint = tint(team, 0.42); break;
    case 'classic': P.paint = tint(team, 0.5); break;
  }
  return P;
}
export const modeOf = (skin) => (skin.pattern === 'chevrons' ? 'champion' : skin.finish === 'matte' ? 'classic' : MODES[skin.finish] !== undefined ? skin.finish : 'classic');

// Build the robot's material: atlas maps + team tint + the skin's pattern code. quality 0: no normal/ORM maps; 2: clear-coat.
export function makeSkinMaterial(atlas, skinId, team, quality = 1) {
  const skin = skinById(skinId), mode = modeOf(skin), P = palette(mode, team, skin.trim);
  const mat = quality >= 2 ? new THREE.MeshPhysicalMaterial({ clearcoat: 0.55, clearcoatRoughness: 0.22 }) : new THREE.MeshStandardMaterial();
  mat.map = atlas.map; mat.vertexColors = true; mat.emissive = P.team.clone(); mat.emissiveMap = atlas.emit; mat.emissiveIntensity = P.em * (mode === 'stealth' ? 0.7 : 1);
  if (quality >= 1) { mat.normalMap = atlas.normal; mat.normalScale.set(1, 1); mat.aoMap = atlas.orm; mat.roughnessMap = atlas.orm; mat.metalnessMap = atlas.orm; mat.roughness = 1; mat.metalness = 1; mat.aoMapIntensity = 0.9; }
  else { mat.roughness = 0.55; mat.metalness = 0.3; }
  const u = { uTime: { value: 0 }, uPaint: { value: P.paint }, uTrim: { value: P.trim }, uTeam: { value: P.team }, uA: { value: P.a }, uB: { value: P.b }, uDark: { value: P.dark }, uLight: { value: P.light }, uEm: { value: 1 } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'varying vec3 vSkP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSkP = transformed;');
    sh.fragmentShader = HEAD + sh.fragmentShader
      .replace('#include <map_fragment>', `vec4 sc = texture2D(map, vMapUv); float tmask = smoothstep(0.8, 0.95, sc.a), trimm = smoothstep(0.4, 0.5, sc.a) * (1.0 - smoothstep(0.7, 0.8, sc.a));
        float pl = clamp(dot(sc.rgb, vec3(0.3333)) / 0.62, 0.25, 1.25); vec3 lum = sc.rgb;
        diffuseColor.rgb *= mix(mix(lum, lum * uTrim, trimm), lum * uPaint, tmask);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + MODES[mode]);
  };
  mat.customProgramCacheKey = () => `rob-${mode}-${quality >= 1 ? 1 : 0}-${quality >= 2 ? 'p' : 's'}`;
  return { material: mat, mode, update(t) { u.uTime.value = t; } };
}
