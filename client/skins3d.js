// Robot skins: finishes + surface patterns painted on the real robot, plus a designed head accessory per skin.
// Rule: the body is ALWAYS the team colour family (so teammates with different skins still read as one team); skins change finish, pattern,
// small trim accents and the head accessory. Eyes/visor glow in the team colour on every skin.
import * as THREE from 'three';
import { skinById } from '../shared/skins.js';
import { profile, mount, Bag, stdMat, glowMat, wrapBand, taperTube, tint } from './robotkit3d.js';

export const holoUniforms = { uTime: { value: 0 } };


// ---- surface shaders: positions are the robot's own bind-pose coordinates (robot is ~8.3 tall), so patterns stay put on the body while it animates ----
// uBind maps a rigid mesh's local vertices into robot space; merged body parts already store robot space. The skinned hand/forearm meshes carry a baked rest-pose attribute (aRP).
const GLSL_HEAD = `uniform float uTime; uniform vec3 uDark, uLight, uTeam, uTrim, uA, uB; varying vec3 vSkP;
float skH(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float skN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(skH(i), skH(i + vec3(1,0,0)), f.x), mix(skH(i + vec3(0,1,0)), skH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(skH(i + vec3(0,0,1)), skH(i + vec3(1,0,1)), f.x), mix(skH(i + vec3(0,1,1)), skH(i + vec3(1,1,1)), f.x), f.y), f.z); }
vec2 skPlane(vec3 p) { vec3 an = abs(normalize(cross(dFdx(p), dFdy(p)))); return an.y > max(an.x, an.z) ? p.xz : (an.x > an.z ? p.zy : p.xy); }
`;
const BODIES = {
  weave: `vec2 q = skPlane(vSkP) / 0.5; vec2 c = floor(q), f = fract(q); float chk = mod(c.x + c.y, 2.0);
    float strand = chk < 0.5 ? sin(f.y * 3.14159) : sin(f.x * 3.14159); float seam = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
    diffuseColor.rgb = mix(uDark, uLight, strand * 0.85) * smoothstep(0.0, 0.12, seam);
    roughnessFactor = mix(0.55, 0.22, strand); totalEmissiveRadiance += uTeam * (0.02 + 0.05 * strand);`,
  chevrons: `vec2 q = skPlane(vSkP); float v = q.y * 1.15 + abs(q.x) * 0.55; float cv = fract(v);
    diffuseColor.rgb *= mix(0.7, 1.08, step(0.5, cv)); float tl = smoothstep(0.0, 0.03, cv) * (1.0 - smoothstep(0.075, 0.105, cv));
    diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, tl); metalnessFactor = mix(metalnessFactor, 1.0, tl); roughnessFactor = mix(roughnessFactor, 0.25, tl); totalEmissiveRadiance += uTrim * tl * 0.12;`,
  cracks: `vec3 sp = vSkP * 1.7; float n = skN(sp) * 0.62 + skN(sp * 2.3 + 7.0) * 0.38; float ck = 1.0 - smoothstep(0.0, 0.022, abs(n - 0.5)); float ck2 = 1.0 - smoothstep(0.0, 0.04, abs(skN(sp * 0.6 + 3.1) - 0.5));
    float pulse = 0.5 + 0.5 * sin(uTime * 2.2 + vSkP.y * 0.9 + n * 6.0); float heat = max(ck, ck2 * 0.4);
    diffuseColor.rgb = mix(uDark * (0.7 + 0.6 * n), uTeam * 0.35, heat * 0.5); roughnessFactor = mix(0.7, 0.4, heat);
    totalEmissiveRadiance += uTeam * heat * (0.8 + 1.3 * pulse) + uTeam * 0.04;`,
  grid: `vec2 q = skPlane(vSkP); vec2 g = abs(fract(q * vec2(0.8, 0.95)) - 0.5); float ln = max(1.0 - smoothstep(0.0, 0.04, g.y), (1.0 - smoothstep(0.0, 0.035, g.x)) * 0.7);
    float of = pow(max(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 0.0), 3.0); totalEmissiveRadiance += uTeam * (ln * 1.7 + of * 1.8 + 0.03);`,
  chrome: `vec3 rv = reflect(-normalize(vViewPosition), normal); float sky = smoothstep(-0.2, 0.45, rv.y);
    float strip = smoothstep(0.62, 0.72, sin(rv.x * 4.0 + rv.y * 2.2) * 0.5 + 0.5) * smoothstep(-0.1, 0.3, rv.y);
    totalEmissiveRadiance += (mix(uDark, uLight, sky) * (0.45 + 0.8 * sky) + uLight * strip * 0.9) * 0.8;`,
  frost: `vec3 sp = vSkP * 2.4; float fr = skN(sp) * 0.55 + skN(sp * 2.7) * 0.3 + skN(sp * 6.0) * 0.15; float of = pow(max(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 0.0), 2.2);
    diffuseColor.rgb = mix(uLight, uDark, smoothstep(0.35, 0.8, fr) * 0.75 + of * 0.45); float sp2 = step(0.92, skN(vSkP * 22.0 + floor(uTime * 0.7) * 3.1));
    roughnessFactor = mix(0.7, 0.45, fr); totalEmissiveRadiance += uTeam * of * 0.35 + vec3(1.0) * sp2 * 0.55;`,
  holo: `float hf = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
    float hk = 0.5 + 0.5 * sin(6.28318 * (hf * 1.1 + vSkP.y * 0.12 + vSkP.x * 0.05 + uTime * 0.12)); vec3 hue = mix(uA, uB, hk);
    diffuseColor.rgb = mix(diffuseColor.rgb, hue * 0.8, 0.85); totalEmissiveRadiance += hue * (0.06 + hf * 0.4);`,
};
function patternize(mat, kind, mesh, obj, o, look) {
  const u = {
    uTime: { value: 0 }, uDark: { value: o.dark || new THREE.Color(0) }, uLight: { value: o.light || new THREE.Color(1) }, uTeam: { value: o.team },
    uTrim: { value: o.trim || new THREE.Color(1) }, uA: { value: o.a || new THREE.Color(1) }, uB: { value: o.b || new THREE.Color(1) },
    uBind: { value: new THREE.Matrix4() }, uHand: { value: mesh.isSkinnedMesh ? 1 : 0 },
  };
  u.uBind.value.copy(obj.matrixWorld).invert().multiply(mesh.matrixWorld);
  if (mesh.isSkinnedMesh && !mesh.geometry.attributes.aRP) { // bake the rest pose once per (shared) geometry
    const g = mesh.geometry, n = g.attributes.position.count, a = new Float32Array(n * 3), v = new THREE.Vector3(), m = new THREE.Matrix4().copy(obj.matrixWorld).invert().multiply(mesh.matrixWorld);
    for (let i = 0; i < n; i++) { mesh.getVertexPosition(i, v).applyMatrix4(m); a[i * 3] = v.x; a[i * 3 + 1] = v.y; a[i * 3 + 2] = v.z; }
    g.setAttribute('aRP', new THREE.BufferAttribute(a, 3));
  }
  look.anim.push((t) => { u.uTime.value = t; });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'uniform mat4 uBind; uniform float uHand; attribute vec3 aRP; varying vec3 vSkP;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_SKINNING
        vSkP = uHand > 0.5 ? aRP : transformed;
      #else
        vSkP = (uBind * vec4(transformed, 1.0)).xyz;
      #endif`);
    sh.fragmentShader = GLSL_HEAD + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + BODIES[kind]);
  };
  mat.customProgramCacheKey = () => 'skin3-' + kind;
  mat.needsUpdate = true;
}

// ---- finishes ----
// Dress a freshly cloned robot (every mesh must own its material). Returns { hat: { g, update } | null, mats, update(t), skin }.
export function applySkin(obj, skinId, teamHex) {
  const skin = skinById(skinId), team = new THREE.Color(teamHex);
  obj.updateMatrixWorld(true);
  const mats = [], meshes = { Main: [], Grey: [], Black: [] };
  obj.traverse((o) => { if (o.isMesh) { mats.push(o.material); (meshes[o.material.name] ||= []).push(o); } });
  const look = { skin, mats, anim: [], hat: null };
  const each = (name, fn) => (meshes[name] || []).forEach((m) => fn(m.material, m));
  const pat = (name, kind, o) => each(name, (m, mesh) => patternize(m, kind, mesh, obj, { team, ...o }, look));
  const eyeC = tint(teamHex, 0.5);
  const eyes = (k) => each('Black', (m) => { m.color.set(0x040608); m.emissive = eyeC.clone().multiplyScalar(k * 0.38); m.roughness = 0.8; m.metalness = 0; m.envMapIntensity = 0.1; });
  const trim = skin.trim ? new THREE.Color(skin.trim) : null;
  const set = (m, p) => { for (const k in p) { if (k === 'color' || k === 'emissive') { m[k] = (m[k] && m[k].isColor ? m[k] : new THREE.Color()).copy(p[k]); } else m[k] = p[k]; } };
  switch (skin.finish) {
    case 'matte': // team-colour armour; Champion adds chevrons with gold trim on the joint bands
      each('Main', (m) => set(m, { color: tint(teamHex, 0.4), emissive: team.clone().multiplyScalar(0.12), roughness: 0.55, metalness: 0.15 }));
      if (skin.pattern === 'chevrons') pat('Main', 'chevrons', { trim });
      if (trim) each('Grey', (m) => set(m, { color: trim.clone(), emissive: trim.clone().multiplyScalar(0.18), metalness: 0.8, roughness: 0.3 }));
      else each('Grey', (m) => set(m, { color: tint(teamHex, 0.17, 0.7), metalness: 0.4, roughness: 0.4 }));
      eyes(1.2);
      break;
    case 'chrome': // mirror metal: a painted studio reflection (independent of the scene lighting) tinted by the team colour
      pat('Main', 'chrome', { dark: tint(teamHex, 0.1), light: tint(teamHex, 0.72) });
      each('Main', (m) => set(m, { color: tint(teamHex, 0.45), metalness: 0.85, roughness: 0.14 }));
      pat('Grey', 'chrome', { dark: tint(teamHex, 0.05), light: tint(teamHex, 0.4) });
      each('Grey', (m) => set(m, { color: tint(teamHex, 0.3), metalness: 0.85, roughness: 0.2 }));
      eyes(1.2);
      break;
    case 'carbon': // woven carbon in deep shades of the team colour, bright team trim
      pat('Main', 'weave', { dark: tint(teamHex, 0.06), light: tint(teamHex, 0.26) });
      each('Main', (m) => set(m, { color: new THREE.Color(0xffffff), metalness: 0.3, roughness: 0.35 }));
      each('Grey', (m) => set(m, { color: tint(teamHex, 0.3), emissive: team.clone().multiplyScalar(0.45), metalness: 0.4, roughness: 0.3 }));
      eyes(1.4);
      break;
    case 'frost': // frosted pale tint of the team colour with icy sparkle
      pat('Main', 'frost', { light: tint(teamHex, 0.7, 0.9), dark: tint(teamHex, 0.45) });
      each('Main', (m) => set(m, { color: new THREE.Color(0xffffff), metalness: 0.05, roughness: 0.55 }));
      each('Grey', (m) => set(m, { color: new THREE.Color(0xf4f9ff), metalness: 0.2, roughness: 0.35 }));
      eyes(1.2);
      break;
    case 'neon': // near-black armour traced with glowing team-colour lines
      pat('Main', 'grid', {});
      each('Main', (m) => set(m, { color: tint(teamHex, 0.04), metalness: 0.4, roughness: 0.3 }));
      each('Grey', (m) => set(m, { color: tint(teamHex, 0.03), emissive: team.clone().multiplyScalar(0.3), metalness: 0.4, roughness: 0.3 }));
      eyes(1.5);
      break;
    case 'ember': // scorched armour, cracks glow and pulse in the team colour
      pat('Main', 'cracks', { dark: tint(teamHex, 0.07, 0.55) });
      each('Main', (m) => set(m, { color: new THREE.Color(0xffffff), metalness: 0.35, roughness: 0.6 }));
      each('Grey', (m) => set(m, { color: tint(teamHex, 0.09, 0.4), metalness: 0.4, roughness: 0.5, emissive: team.clone().multiplyScalar(0.05) }));
      eyes(1.5);
      break;
    case 'holo': // iridescence confined to +-25 degrees of the team hue
      pat('Main', 'holo', { a: tint(teamHex, 0.5, 1, -25), b: tint(teamHex, 0.5, 1, 25) });
      each('Main', (m) => set(m, { color: tint(teamHex, 0.5), metalness: 0.35, roughness: 0.25 }));
      each('Grey', (m) => set(m, { color: tint(teamHex, 0.3), metalness: 0.6, roughness: 0.25 }));
      eyes(1.2);
      break;
    default: // finishes of the newer skins only exist on the new robot: the stock model shows them as plain team armour
      each('Main', (m) => set(m, { color: tint(teamHex, 0.4), emissive: team.clone().multiplyScalar(0.12), roughness: 0.55, metalness: 0.15 }));
      each('Grey', (m) => set(m, { color: tint(teamHex, 0.17, 0.7), metalness: 0.4, roughness: 0.4 }));
      eyes(1.2);
      break;
  }
  if (skin.hat === 'visor') each('Black', (m) => { m.visible = false; }); // the visor replaces the eyes
  look.hat = buildHat(obj, skin.hat, team, trim);
  obj.userData.hatKind = skin.hat; obj.userData.hatGroup = look.hat?.g || null;
  look.update = (t) => { for (const f of look.anim) f(t); };
  return look;
}

// ---- head accessories: measured on the real head, parented to the Head bone, sized from the head's own proportions ----
function buildHat(obj, kind, team, trim) {
  if (kind === 'none') return null;
  const mt = mount(obj, 'Head'), hp = profile(obj, 'Head', ['Main']); if (!mt || !hp) return null;
  const g = mt; g.name = 'hat'; // look.hat.g is hidden at low quality / on death
  const yt = hp.top;
  const dark = new Bag(), glow = new Bag(), metal = new Bag();
  const gold = new THREE.Color(0xffc23d);
  const res = { g, update: null };
  const finish = (m, gm, dm) => ({ metal: metal.list.length ? metal.mesh(m, g) : null, glow: glow.list.length ? glow.mesh(gm, g) : null, dark: dark.list.length ? dark.mesh(dm, g) : null });

  if (kind === 'crown') {
    // seated on the top: the band follows the dome's slope, five spikes with gems, a team gem on the front
    const y0 = yt - 0.95, h = 0.5, r0 = hp.at(y0).r + 0.1, r1 = hp.at(y0 + h).r + 0.14;
    metal.add(new THREE.CylinderGeometry(r1, r0, h, 20, 1, true), { pos: [hp.cx, y0 + h / 2, hp.cz], color: gold });
    metal.add(new THREE.TorusGeometry(r0, 0.07, 6, 28), { pos: [hp.cx, y0, hp.cz], rot: [Math.PI / 2, 0, 0], color: gold });
    metal.add(new THREE.TorusGeometry(r1, 0.07, 6, 28), { pos: [hp.cx, y0 + h, hp.cz], rot: [Math.PI / 2, 0, 0], color: gold });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2, rs = r1 - 0.05;
      const px = hp.cx + Math.sin(a) * rs, pz = hp.cz + Math.cos(a) * rs;
      metal.add(new THREE.ConeGeometry(0.27, 0.8, 5), { pos: [px, y0 + h + 0.38, pz], rot: [Math.cos(a) * 0.12, 0, -Math.sin(a) * 0.12], color: gold });
      glow.add(new THREE.SphereGeometry(0.1, 8, 6), { pos: [px * 1.02, y0 + h + 0.8, pz * 1.02], color: 0xffffff, k: 2.6 });
    }
    glow.add(new THREE.SphereGeometry(0.17, 10, 8), { pos: [hp.cx, y0 + h * 0.5, hp.cz + r0 + 0.1], scl: [1, 1.1, 0.5], color: team, k: 2.8 });
    glow.add(new THREE.CylinderGeometry(r1 - 0.12, r0 - 0.12, 0.08, 20, 1, true), { pos: [hp.cx, y0 + h * 0.5, hp.cz], color: team, k: 1.6 }); // inner team glow
    finish(stdMat({ metalness: 0.8, roughness: 0.28, side: THREE.DoubleSide, emissive: 0x4a3000 }), glowMat({ side: THREE.DoubleSide }), null);
  } else if (kind === 'antenna') {
    // short mast on a collar fused into the top of the head, small pulsing bulb on the tip
    const pale = 0xdfeaf8, base = yt - 0.2;
    metal.add(new THREE.CylinderGeometry(0.34, 0.52, 0.4, 14), { pos: [hp.cx, base + 0.1, hp.cz], color: pale });
    metal.add(new THREE.TorusGeometry(0.42, 0.07, 6, 18), { pos: [hp.cx, base + 0.32, hp.cz], rot: [Math.PI / 2, 0, 0], color: 0xffffff });
    const tilt = -0.14, top = 1.55;
    metal.add(new THREE.CylinderGeometry(0.06, 0.1, top, 8), { pos: [hp.cx, base + 0.3 + top / 2 * Math.cos(tilt), hp.cz + (top / 2) * Math.sin(tilt)], rot: [tilt, 0, 0], color: pale });
    for (const d of [0.55, 1.0]) metal.add(new THREE.TorusGeometry(0.13, 0.035, 5, 12), { pos: [hp.cx, base + 0.3 + d * Math.cos(tilt), hp.cz + d * Math.sin(tilt)], rot: [Math.PI / 2 + tilt, 0, 0], color: 0xffffff });
    glow.add(new THREE.SphereGeometry(0.2, 12, 10), { pos: [hp.cx, base + 0.3 + (top + 0.08) * Math.cos(tilt), hp.cz + (top + 0.08) * Math.sin(tilt)], color: team, k: 2.6 });
    const gm = finish(stdMat({ metalness: 0.7, roughness: 0.3, envMapIntensity: 2.5 }), glowMat(), null).glow;
    res.update = (t) => { gm?.material.color.setScalar(0.55 + 0.9 * (0.5 + 0.5 * Math.sin(t * 5))); };
  } else if (kind === 'halo') {
    // slim ring hovering about a quarter of the head height over the crown, team glow with a white-hot core
    const R = hp.at(yt - 0.6).r + 0.2, y = yt + 0.72;
    glow.add(new THREE.TorusGeometry(R, 0.1, 8, 40), { pos: [hp.cx, 0, hp.cz], rot: [Math.PI / 2, 0, 0], color: team, k: 2.3 });
    glow.add(new THREE.TorusGeometry(R, 0.045, 6, 40), { pos: [hp.cx, 0, hp.cz], rot: [Math.PI / 2, 0, 0], color: 0xffffff, k: 2.2 });
    const h = finish(null, glowMat(), null).glow; h.position.y = y; h.rotation.x = 0.06;
    res.update = (t) => { h.position.y = y + 0.07 * Math.sin(t * 2.3); h.rotation.z = 0.05 * Math.sin(t * 1.7); };
  } else if (kind === 'horns') {
    // two short tapered horns growing out of the dome's upper sides, glowing tips
    const y0 = yt - 1.05, rr = hp.at(y0).r;
    for (const sg of [-1, 1]) {
      const c = new THREE.CubicBezierCurve3(new THREE.Vector3(sg * (rr - 0.25), y0 - 0.05, hp.cz - 0.1), new THREE.Vector3(sg * (rr + 0.75), y0 + 0.3, hp.cz - 0.12), new THREE.Vector3(sg * (rr + 0.9), y0 + 1.1, hp.cz - 0.05), new THREE.Vector3(sg * (rr + 0.2), y0 + 1.75, hp.cz + 0.12));
      const pts = c.getSpacedPoints(24), body = new THREE.CatmullRomCurve3(pts.slice(0, 17)), tip = new THREE.CatmullRomCurve3(pts.slice(15));
      dark.add(taperTube(body, 0.34, 0.17, 16, 9), { color: 0xffffff });
      dark.add(new THREE.SphereGeometry(0.4, 10, 8), { pos: pts[0].clone().add(new THREE.Vector3(sg * 0.05, 0, 0)), scl: [1, 0.8, 1], color: 0xffffff });
      glow.add(taperTube(tip, 0.17, 0.0, 8, 9), { color: team, k: 2.6 });
    }
    const hornTint = tint(team, 0.1, 0.6);
    dark.list.forEach((gg) => { const n = gg.attributes.position.count; for (let i = 0; i < n; i++) gg.attributes.color.setXYZ(i, hornTint.r, hornTint.g, hornTint.b); });
    const { dark: dm, glow: gm } = finish(null, glowMat(), stdMat({ metalness: 0.6, roughness: 0.5, emissive: team.clone().multiplyScalar(0.12), envMapIntensity: 1 }));
    res.update = (t) => { const k = 0.7 + 0.45 * Math.sin(t * 3); gm?.material.color.setScalar(k); dm?.material.emissive.copy(team).multiplyScalar(0.06 + 0.1 * k); };
  } else if (kind === 'visor') {
    // curved visor strip wrapped round the front of the face at eye height; glowing slit in the team colour
    const yc = 1.2, hh = 0.42, A = 1.12, cfg = { prof: hp, a0: -A, a1: A, seg: 22, cx: 0, rows: 4 };
    dark.add(wrapBand(hp, { ...cfg, y0: yc - hh, y1: yc + hh, off: (a) => 0.13 + 0.1 * Math.cos(a * 1.4) ** 2, tuck: 0.2 }), { color: 0x0a0d14 });
    glow.add(wrapBand(hp, { ...cfg, a0: -A * 0.86, a1: A * 0.86, y0: yc - 0.1, y1: yc + 0.1, rows: 3, off: (a) => 0.185 + 0.1 * Math.cos(a * 1.4) ** 2, tuck: 0.05, bevel: 0.2 }), { color: team, k: 2.8 });
    for (const sg of [-1, 1]) metal.add(new THREE.BoxGeometry(0.16, hh * 2.1, 0.22), { pos: [sg * (hp.at(yc).r * Math.sin(A) + 0.02), yc, hp.cz + hp.at(yc).r * Math.cos(A) * 0.98], rot: [0, sg * A * 0.9, 0], color: 0x1c2230 });
    finish(stdMat({ metalness: 0.7, roughness: 0.4, envMapIntensity: 1.6, side: THREE.DoubleSide }), glowMat({ side: THREE.DoubleSide }), stdMat({ metalness: 0.95, roughness: 0.12, envMapIntensity: 3, side: THREE.DoubleSide }));
  }
  return res;
}
