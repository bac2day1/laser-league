// Mixamo-rigged chibi robot: loader / cache, team-colour material, quality levels and the createRobot() API.
//
//   await loadTripoRobot()                   -> parses assets/tripo/robo_game.glb (+ robo_low.glb, + optional robo_anims.glb) once; tripoReady() tells when createRobot may be called
//   const r = createRobot({ cls, skin, team /* 0x39e6ff cyan | 0xff3df0 magenta (hex) or 0/1 */, quality /* 0 low | 1 full | 2 +clearcoat/env */, height /* world units, default 8.6 */ })
//     r.root        THREE.Group, origin at the robot's feet, +Z forward, height = r.height (add to the scene, position/rotate it like any object)
//     r.mesh        the SkinnedMesh (one draw call);  r.skeleton
//     r.hands       { l, r }  mounts at the hand bones (robot-aligned axes, world units): parent props here
//     r.head        mount at the head bone;  r.headTop  mount on top of the head (antenna base);  r.back  mount on the upper back (jetpack);  r.mount(boneName, offset?) -> custom mount
//     r.setQuality(q), r.setTeam(hex), r.setSkin(id|key)  (paint job + face + back decal from shared/skins.js, see client/skinart3d.js + triposhader3d.js), r.update(dt, t, input), r.play(name, opts), r.stop(name), r.kick(dx, dz, power), r.dispose()
//     r.anim        the AnimationController (see tripoanim3d.js for INPUT / clip names); r.uniforms  { uTeam, uGlow, uExpr (face expression 0..6, driven by the animator), uSway, ... }
//   Mounts: axes are the robot's own (world-aligned at bind pose), unit = world unit, origin on the bone, so props measured in robot space follow the animation 1:1.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { makeLibrary } from './tripolib3d.js';
import { createAnimator } from './tripoanim3d.js';
import { buildHat, buildGear } from './tripogear3d.js';
import { SKIN_FS_HEAD, SKIN_FS_MAP } from './triposhader3d.js';
import { makeSkinUniforms, packSkin } from './skinart3d.js';
import { createFaceAnimator, FACE_DEFAULT_ACCENT } from './faceart3d.js';
import { faceById, faceIndex } from '../shared/faces.js';
import { SKINS, skinById } from '../shared/skins.js';
import { classById } from '../shared/classes.js';

const TIME = { value: 0 };

export const TEAM_HEX = [0x39e6ff, 0xff3df0];
export const ROBOT_HEIGHT = 8.6;
const URL_FULL = 'assets/tripo/robo_game.glb', URL_LOW = 'assets/tripo/robo_low.glb', URL_ANIMS = 'assets/tripo/robo_anims.glb', URL_EXTRA = 'assets/tripo/robo_anims_extra.glb';
export const tripoExtraReady = () => (SRC ? SRC.extraP : Promise.resolve(false));

let SRC = null, SRC_P = null;
export const tripoReady = () => !!SRC;
export const tripoSource = () => SRC;

const GROUPS = [/^(Head|Neck)$/, /^(Hips|Spine\d?)$/, /^(Left|Right)(Shoulder|Arm|ForeArm|Hand.*)$/, /^(Left|Right)(UpLeg|Leg|Foot|ToeBase)$/];
// per-vertex region weights (head, torso, arms, legs) from the skin weights; drives the "paint the shell with the team colour" mask
function addRegions(geo, jointNames) {
  const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, n = si.count, reg = new Float32Array(n * 4);
  const grp = jointNames.map((nm) => GROUPS.findIndex((re) => re.test(nm.replace(/^mixamorig:?/, ''))));
  for (let v = 0; v < n; v++) for (let k = 0; k < 4; k++) { const g = grp[si.getComponent(v, k)]; if (g >= 0) reg[v * 4 + g] += sw.getComponent(v, k); }
  geo.setAttribute('aReg', new THREE.BufferAttribute(reg, 4));
}
const skinnedOf = (scene) => { let m = null; scene.traverse((o) => { if (o.isSkinnedMesh) m = o; }); return m; };

export function loadTripoRobot(urls = {}) {
  return (SRC_P ||= (async () => {
    const loader = new GLTFLoader();
    const [full, low, anims] = await Promise.all([
      loader.loadAsync(urls.full || URL_FULL),
      loader.loadAsync(urls.low || URL_LOW).catch(() => null),
      loader.loadAsync(urls.anims || URL_ANIMS).catch(() => null),
    ]);
    const mesh = skinnedOf(full.scene), lowMesh = low ? skinnedOf(low.scene) : null;
    const names = mesh.skeleton.bones.map((b) => b.name);
    addRegions(mesh.geometry, names); if (lowMesh) addRegions(lowMesh.geometry, lowMesh.skeleton.bones.map((b) => b.name));
    mesh.geometry.computeBoundingBox();
    const bb = mesh.geometry.boundingBox, rawH = bb.max.y - bb.min.y;
    const lib = makeLibrary(full.scene, anims ? anims.animations : null);
    // torso depth (bind pose) for mounts: back-most torso vertex
    const pos = mesh.geometry.attributes.position, reg = mesh.geometry.attributes.aReg; let backZ = 0, frontZ = 0;
    for (let i = 0; i < pos.count; i++) if (reg.getY(i) > 0.9) { backZ = Math.min(backZ, pos.getZ(i)); frontZ = Math.max(frontZ, pos.getZ(i)); }
    SRC = { scene: full.scene, mesh, lowMesh, rawH, bb, lib, hasMocap: !!anims, backZ, frontZ, mat: mesh.material, lowMat: lowMesh ? lowMesh.material : null, anims: anims ? anims.animations : [], cache: new Map() };
    { // farthest-point sample of the bind-pose vertices: the floor clamp skins just these every frame
      const cand = []; for (let i = 0; i < pos.count; i += 3) cand.push(i);
      const d = new Float32Array(cand.length).fill(1e9), pick = [cand[0]];
      for (let k = 1; k < 84; k++) { const p = pick[k - 1]; let best = 0, bi = 0; for (let j = 0; j < cand.length; j++) { const q = cand[j], dx = pos.getX(q) - pos.getX(p), dy = pos.getY(q) - pos.getY(p), dz = pos.getZ(q) - pos.getZ(p), dd = dx * dx + dy * dy + dz * dz; if (dd < d[j]) d[j] = dd; if (d[j] > best) { best = d[j]; bi = j; } } pick.push(cand[bi]); }
      SRC.floorIdx = Int32Array.from(pick);
    }
    const sk = mesh.skeleton, si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight, dom = new Int16Array(pos.count);
    for (let i = 0; i < pos.count; i++) { let b = 0, bw = -1; for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > bw) { bw = sw.getComponent(i, k); b = si.getComponent(i, k); } dom[i] = b; }
    // bind-pose bounding box (native units, relative to the bone origin) of the vertices dominated by the given bones; cached
    SRC.measure = (names, minW = 0) => {
      const key = names.join() + '|' + minW; let m = SRC.cache.get(key); if (m) return m;
      const set = new Set(names.map((n) => sk.bones.findIndex((b) => b.name.replace(/^mixamorig:?/, '') === n))), o = lib.info.wp[lib.info.index[names[0]]];
      m = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] };
      for (let i = 0; i < pos.count; i++) if (set.has(dom[i])) for (let d = 0; d < 3; d++) { const v = pos.getComponent(i, d) - o.getComponent(d); if (v < m.min[d]) m.min[d] = v; if (v > m.max[d]) m.max[d] = v; }
      SRC.cache.set(key, m); return m;
    };
    SRC.extraP = (urls.extra === false ? Promise.resolve(false) : loader.loadAsync(urls.extra || URL_EXTRA).then((g) => { lib.addMocap(g.animations); SRC.hasExtra = true; return true; }).catch(() => false)); // sport clips load after first paint
    return SRC;
  })());
}

// ---------------------------------------------------------------- material
const VS_HEAD = 'attribute vec4 aReg; varying vec3 vBind; varying vec4 vReg; uniform vec2 uSway; uniform vec3 uAnt;\n';
const FS_HEAD = SKIN_FS_HEAD;
const FS_MAP = SKIN_FS_MAP;

function patchMaterial(mat, U) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = VS_HEAD + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vBind = position; vReg = aReg;
      float antH = smoothstep(uAnt.x, uAnt.y, position.y); transformed.x += uSway.x * antH * uAnt.z; transformed.z += uSway.y * antH * uAnt.z;`);
    sh.fragmentShader = FS_HEAD + sh.fragmentShader
      .replace('#include <map_fragment>', FS_MAP)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, skRou, paintM); roughnessFactor = mix(roughnessFactor, 0.12, scr);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor * (1.0 - 0.85 * paintM), skMet, paintM); metalnessFactor = mix(metalnessFactor, 0.0, scr);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += uTeam * tealM * uGlow + teamFill;');
  };
  mat.customProgramCacheKey = () => 'tripo-paint-3';
  mat.needsUpdate = true;
  return mat;
}
function makeMaterial(base, U, quality) {
  let m;
  if (quality >= 2) { m = new THREE.MeshPhysicalMaterial(); m.copy(base); m.clearcoat = 0.45; m.clearcoatRoughness = 0.25; m.envMapIntensity = 1.4; } else m = base.clone();
  if (quality <= 0) m.normalMap = null;
  return patchMaterial(m, U);
}

// ---------------------------------------------------------------- createRobot
export function createRobot({ cls = 0, skin = 0, team = 0, quality = 1, height = ROBOT_HEIGHT, face, fc = -1, fs = 0 } = {}) {
  if (!SRC) throw new Error('createRobot: call loadTripoRobot() first');
  const S = height / SRC.rawH, info = SRC.lib.info;
  const rig = skClone(SRC.scene); rig.scale.setScalar(S);
  const root = new THREE.Group(); root.add(rig);
  const mesh = skinnedOf(rig); mesh.frustumCulled = false;
  const skeleton = mesh.skeleton;
  const boneBy = {}; rig.traverse((o) => { if (o.isBone) { o.userData.short = o.name.replace(/^mixamorig:?/, ''); boneBy[o.userData.short] = o; } });
  const hex = typeof team === 'number' && team > 1 ? team : TEAM_HEX[team | 0] ?? TEAM_HEX[0];
  const uniforms = { uTeam: { value: new THREE.Color(hex) }, uPaint: { value: new THREE.Vector4(0.7, 0.9, 0.9, 0.9) }, uGlow: { value: 1.6 }, uBlink: { value: 1 }, uSway: { value: new THREE.Vector2() }, uAnt: { value: new THREE.Vector3(0.918 * SRC.rawH, 0.99 * SRC.rawH, 0.05 * SRC.rawH) },
    uTime: TIME, ...makeSkinUniforms() };
  let q = -1, lowMesh = null, matHi = null, matLo = null;
  const R = { root, rig, mesh, skeleton, height, scale: S, cls, skin, team: hex, uniforms, quality: 1 };
  const mount = (boneName, off) => {
    const b = boneBy[boneName]; if (!b) return null;
    const i = info.index[boneName], g = new THREE.Group(); g.name = 'mount_' + boneName;
    g.scale.setScalar(1 / S); g.quaternion.copy(info.rwInv[i]); b.add(g);
    if (off) { const o = new THREE.Object3D(); o.position.set(off[0], off[1], off[2]); g.add(o); return o; }
    return g;
  };
  R.mount = mount;
  // bounding box of a bone's skin in that bone's mount space (robot world units): { min: [x,y,z], max: [x,y,z] }; names may list several bones (first = origin)
  R.measure = (names) => { const m = SRC.measure(Array.isArray(names) ? names : [names]); return { min: m.min.map((v) => v * S), max: m.max.map((v) => v * S) }; };
  R.hands = { l: mount('LeftHand'), r: mount('RightHand') };
  R.head = mount('Head');
  R.headTop = mount('Head', [0, (SRC.bb.max.y - info.wp[info.index.Head].y) * S - 0.05, 0]);
  R.back = mount('Spine2', [0, 0.1, (SRC.backZ - info.wp[info.index.Spine2].z) * S - 0.05]);
  R.setQuality = (lv) => {
    lv = Math.max(0, Math.min(2, lv | 0)); if (lv === q) return; q = lv; R.quality = lv;
    if ((lv === 0 || R.lod) && SRC.lowMesh) { ensureLow(); lowMesh.visible = true; mesh.visible = false; R.mesh = lowMesh; }
    else {
      if (!matHi || matHi.userData.q !== lv) { matHi?.dispose(); matHi = makeMaterial(SRC.mat, uniforms, lv); matHi.userData.q = lv; mesh.material = matHi; }
      mesh.visible = true; if (lowMesh) lowMesh.visible = false; R.mesh = mesh;
    }
  };
  const ensureLow = () => {
    if (lowMesh) return; matLo = makeMaterial(SRC.lowMat, uniforms, 0); lowMesh = new THREE.SkinnedMesh(SRC.lowMesh.geometry, matLo); lowMesh.frustumCulled = false; mesh.parent.add(lowMesh); lowMesh.bind(skeleton, mesh.bindMatrix);
    lowMesh.castShadow = mesh.castShadow; lowMesh.receiveShadow = mesh.receiveShadow; lowMesh.layers.mask = mesh.layers.mask; Object.assign(lowMesh.userData, mesh.userData);
  };
  // distance LOD: the 4k-triangle mesh (no normal map) when the robot is small on screen, the 19k one when it is close; independent of the quality level
  R.lod = 0;
  R.setLod = (low) => {
    low = low ? 1 : 0; if (low === R.lod || !SRC.lowMesh) return; R.lod = low;
    if (low || q === 0) { ensureLow(); lowMesh.visible = true; mesh.visible = false; R.mesh = lowMesh; } else { mesh.visible = true; if (lowMesh) lowMesh.visible = false; R.mesh = mesh; }
  };
  R.gearBone = (name) => ({ i: skeleton.bones.findIndex((b) => b.userData.short === name), p: info.wp[info.index[name]] });
  R.skinParent = mesh.parent; R.bindMatrix = mesh.bindMatrix;
  R.setTeam = (h) => { R.team = typeof h === 'number' && h <= 1 ? TEAM_HEX[h] : h; uniforms.uTeam.value.set(R.team); if (R.fc < 0) uniforms.uFaceCol.value.copy(uniforms.uTeam.value); };
  R.setPaint = (o = {}) => { const v = uniforms.uPaint.value; if (o.head !== undefined) v.x = o.head; if (o.torso !== undefined) v.y = o.torso; if (o.arms !== undefined) v.z = o.arms; if (o.legs !== undefined) v.w = o.legs; };
  let hat = null, gear = null;
  R.setSkin = (id) => {
    const sk = skinById(typeof id === 'string' ? Math.max(0, SKINS.findIndex((s) => s.key === id)) : id | 0); R.skin = sk.id; R.skinSpec = sk;
    packSkin(uniforms, sk);
    hat?.dispose(); hat = null; R.hat = null; // skins are paint jobs: no pasted-on hats
  };
  R.setClass = (c) => { R.cls = c | 0; gear?.dispose(); gear = buildGear(R, R.cls, R.team, classById(R.cls).color); R.gear = gear; R.jet = gear.jet; };
  const baseSetTeam = R.setTeam;
  R.setTeam = (h) => { baseSetTeam(h); R.setSkin(R.skin); R.setClass(R.cls); }; // accessories carry the team colour in their vertex colours
  const anim = createAnimator(SRC.lib, rig, uniforms, { height, maxSpeed: 60, mesh, floorIdx: SRC.floorIdx, extra: () => R.floorPoints }); R.anim = anim; R._phaseT = 0;
  R.update = (dt, t, input = {}) => {
    TIME.value = t; anim.update(dt, t, input); faceAnim.update(dt, t, uniforms.uExpr.value, q); hat?.update(t); gear?.update(t, input, dt);
    const pv = uniforms.uPhase.value, pt = R._phaseT; if (pv !== pt) uniforms.uPhase.value = Math.abs(pt - pv) < 0.01 ? pt : pv + (pt - pv) * Math.min(1, dt * 7);
  };
  R.play = (name, o) => anim.play(name, o);
  R.stop = (name) => anim.stop(name);
  R.kick = (dx, dz, p) => anim.kick(dx, dz, p);
  R.hit = (power, dx, dz) => anim.hit(power, dx, dz);
  R.celebrate = (name) => anim.celebrate(name);
  R.setQuality(quality);
  // face: glyph set (own canvas texture, animated) + colour (-1 = follow the team) + style (shader palette)
  const faceAnim = createFaceAnimator('smile'); uniforms.uFaceTex.value = faceAnim.tex; R.face = faceAnim;
  R.setFace = (id) => { const f = faceById(typeof id === 'string' ? faceIndex(id) : id | 0); R.faceId = f.id; faceAnim.setFace(f.key); uniforms.uFaceAcc.value.set(FACE_DEFAULT_ACCENT[f.key] || FACE_DEFAULT_ACCENT.default); };
  R.setFaceStyle = (fcol = -1, sty = 0) => { R.fc = fcol; R.fs = sty | 0; uniforms.uFaceSty.value = R.fs; if (fcol < 0) uniforms.uFaceCol.value.copy(uniforms.uTeam.value); else uniforms.uFaceCol.value.set(fcol); };
  R.setFaceStyle(fc, fs); R.setFace(face === undefined ? faceIndex(skinById(skin).face) : face);
  R.setSkin(skin); R.setClass(cls);
  R.materials = () => [R.mesh.material];
  // detail: hat / class gear visibility (the jetpack is 'core' and stays on while gear is off); renderer budget: q0 none, q1 local player only, q2 everyone
  R.setDetail = ({ hat: h = true, gear: g = true } = {}) => { R.hat?.meshes.forEach((m) => { m.visible = h; }); R.gear?.meshes.forEach((m) => { if (!m.userData.flame) m.visible = g || !!m.userData.core; }); R.gear?.setDetail(g); };
  R.gearEvent = (name) => gear?.event(name);
  // ghost look (Phase ability: the paint shader dissolves the body into smoke at its edges (uPhase) + 0.35 opacity; Ghost class = 0.85 baseline); every material of the robot incl. gear
  R.setGhost = (on) => {
    R._phaseT = on ? 0.55 : (R.cls === 2 ? 0.14 : 0);
    R.root.traverse((o) => {
      if (!o.isMesh || !o.material || o.userData.flame) return; const m = o.material, base = o.userData.baseOp ??= (o.isSkinnedMesh ? (R.cls === 2 ? 0.85 : 1) : m.opacity), baseT = o.userData.baseTr ??= (m.transparent || (o.isSkinnedMesh && R.cls === 2));
      m.transparent = on || baseT; m.opacity = on ? base * 0.55 : base; m.depthWrite = !on;
    });
  };
  R.dispose = () => { anim.dispose(); faceAnim.dispose(); hat?.dispose(); gear?.dispose(); matHi?.dispose(); matLo?.dispose(); skeleton.dispose(); root.parent?.remove(root); };
  R.setGhost(false); const _sc = R.setClass; R.setClass = (c) => { _sc(c); R.setGhost(R._phaseT > 0.4); };
  return R;
}
