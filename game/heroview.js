// The studio: a small private WebGL stage that shows one hero (drag to spin, click to cheer), the portrait tiles for the locker, and a hover viewer that brings a tile's hero to life.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createHero as createRig } from '../client/kaykit3d.js';
import { athleteInfo } from './athlete-profile.js';
import { customPlayer, dressExhibition, trialHero } from './match-kits.js';
import { HEROES } from '../shared/kkroster.js';
import { makeCharm, makeStun, createFX } from './fx.js';

const heroVer = (id) => athleteInfo(id) ? 'circuit3' : HEROES.find((h) => h.id === id)?.ver || 0;
function createHero(options) {
  const profile = athleteInfo(options.hero);
  if (!profile) return createRig(options);
  const player = customPlayer(profile);
  const R = createRig({ ...options, hero: trialHero('ace', player), team: options.team === 1 ? 1 : 0 });
  R.whenReady(() => { if (R.ready) dressExhibition(R, player.design, player); });
  return R;
}
const H = 2.1, CYAN = 0x19e3ff, ORANGE = 0xff8a1f;
const env = new Map();
const envFor = (r) => { let t = env.get(r); if (!t) { const pm = new THREE.PMREMGenerator(r); t = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); env.set(r, t); } return t; };

// the locker shows every outfit in its own painted colours (team -1: no team tint)
// costume-colour tiles also feed the emissive channel, so the team glow comes from the character itself (same look as in the arena)
function neon(R, r) {
  if (R.hero?.custom) {
    for (const m of R.materials?.() || []) {
      if (!m || m.transparent) continue;
      m.envMap = envFor(r); m.envMapIntensity = 0.25; m.needsUpdate = true;
    }
    return;
  }
  const m = R.mesh?.material; if (!m?.map?.image) return;
  const im = m.map.image, S = im.width, T = S / 8, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  for (const ti of R.hero.teams?.[R.kit] || R.hero.team) { const x = (ti % 8) * T, y = Math.floor(ti / 8) * T; g.drawImage(im, x, y, T, T, x, y, T, T); }
  const tex = new THREE.CanvasTexture(c); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  m.emissiveMap = tex; m.emissive.set(0xffffff); m.emissiveIntensity = 0.22; m.envMap = envFor(r); m.envMapIntensity = 0.22; m.roughness = 0.78; m.needsUpdate = true;
}

// A strong warm key, a cool fill, and cyan/orange rim lights from behind, with very little flat ambient: the colours stay rich and the shapes get shadow and edge light instead of looking washed out
function rig(r) {
  const scene = new THREE.Scene(); scene.environment = envFor(r); scene.environmentIntensity = 0.35;
  scene.add(new THREE.HemisphereLight(0xb9ceff, 0x0a1020, 0.32));
  const key = new THREE.DirectionalLight(0xfff0dc, 3.1); key.position.set(2.8, 4.6, 4.2);
  key.castShadow = true; key.shadow.mapSize.set(512, 512); key.shadow.bias = -0.002;
  key.shadow.camera.near = 1; key.shadow.camera.far = 16;
  key.shadow.camera.left = -2.2; key.shadow.camera.right = 2.2; key.shadow.camera.top = 3.8; key.shadow.camera.bottom = -0.5;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x6f9bff, 0.7); fill.position.set(-4, 1.6, 3.2); scene.add(fill);
  const rimA = new THREE.DirectionalLight(CYAN, 4.2); rimA.position.set(-4, 2.5, -3); scene.add(rimA);
  const rimB = new THREE.DirectionalLight(ORANGE, 2.6); rimB.position.set(4, 1.5, -3); scene.add(rimB);
  const top = new THREE.DirectionalLight(0xffffff, 0.9); top.position.set(0, 6, -1); scene.add(top);
  return scene;
}
const setup = (r) => { r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1; r.setClearColor(0x000000, 0); };

const ready = (R) => new Promise((res) => R.whenReady(res));
const pose = (R, t = 0) => { for (let i = 0; i < 14; i++) R.update(0.05, t + i * 0.05, { stance: 'menu', alive: true }); };
// every hero is scaled uniformly by their skeleton body/face height (ignoring tall hair/ponytails/hats!) and centered on their hips so asymmetric hair never shifts their spin pivot off-center!
const _hipPos = new THREE.Vector3();
function fit(R) {
  R.root.scale.setScalar(H / (R.height || H)); R.root.position.set(0, 0, 0); R.root.updateMatrixWorld(true);
  const bx = new THREE.Box3().setFromObject(R.root);
  const hips = R.rig?.getObjectByName?.('hips');
  let cx = (bx.min.x + bx.max.x) * 0.5, cz = (bx.min.z + bx.max.z) * 0.5;
  if (hips) {
    hips.getWorldPosition(_hipPos);
    cx = _hipPos.x; cz = _hipPos.z;
  }
  R.root.position.set(-cx, -bx.min.y, -cz);
  R.root.updateMatrixWorld(true);
}

// ---------------------------------------------------------------- the big stage (lazy WebGL init so Setup/Locker never slow down initial boot)
export function createStage(canvas) {
  let r = null, scene = null, cam = null, spinG = null, ringA = null, ringB = null, ringC = null, pad = null, ro = null, charmLight = null;
  let trailGroup = null, trailFX = null, trailScratch = { col: [0.15, 1.35, 1.5] }, trailZ = 0, trailId = null;
  const _hipsW = new THREE.Vector3(), _headW = new THREE.Vector3(), _spineW = new THREE.Vector3(), _fL = new THREE.Vector3(), _fR = new THREE.Vector3(), _fitV = new THREE.Vector3();
  const _stageSt = { stance: 'menu', alive: true, jetting: false, stunned: false, celebrate: false, dance: null };
  let stunObj = null, stunId = null;
  let R = null, charmObj = null, charmId = null, token = 0, yaw = 0, vyaw = 0, drag = null, cheerT = 0, cheerD = null, t = 0, run = false, raf = 0, last = 0, idleT = 0, kind = null, loadedKey = '';
  const size = () => {
    if (!r) return;
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    const tn = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), dv = (H * 1.48) / 2 / tn, dh = 3.2 / 2 / (tn * cam.aspect), d0 = Math.max(dv, dh), v = _fitV;
    // pull the camera back until the hero's head (plus tall hair & overhead disc-holder charm headroom), the ring's near edge and both ring sides all sit cleanly inside the frame
    const head = [[0, H + 1.15, 0]], feet = [[0, 0.02, 1.45], [1.45, 0.02, 0], [-1.45, 0.02, 0]];
    let ly = H * 0.58 + 0.1, d = d0;
    for (let n = 0; n < 60; n++) {
      let top = -9, bot = 9, side = 0;
      for (let k = 0; k < 3; k++) {
        cam.position.set(0, ly + 0.35 + d * 0.1, d); cam.lookAt(0, ly, 0); cam.updateMatrixWorld(); top = -9; bot = 9; side = 0;
        for (const q of head) { v.set(q[0], q[1], q[2]).project(cam); top = Math.max(top, v.y); }
        for (const q of feet) { v.set(q[0], q[1], q[2]).project(cam); bot = Math.min(bot, v.y); side = Math.max(side, Math.abs(v.x)); }
        ly += ((top + bot) / 2) * d * tn; // sliding the look-at height up moves the picture down
      }
      if (top <= 0.95 && bot >= -0.95 && side <= 0.96) break; d *= 1.02;
    }
    const close = R?.hero.motion && !trailId && !stunId && !charmId;
    const baseDist = d, zoomMul = trailId ? 1.34 : close ? .74 : 1, dFinal = baseDist * zoomMul;
    const lx = trailId ? -0.05 : 0, lyFinal = trailId ? ly + .04 : close ? 1.05 : ly;
    cam.position.set(lx, lyFinal + 0.35 + dFinal * 0.1, dFinal); cam.lookAt(lx, lyFinal, 0); cam.updateProjectionMatrix();
  };
  const ensure = () => {
    if (r) return;
    r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5)); setup(r);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    scene = rig(r); cam = new THREE.PerspectiveCamera(24, 1, 0.1, 60);
    spinG = new THREE.Group(); scene.add(spinG);
    const mk = (a, b, col, op) => { const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); m.position.y = 0.02; scene.add(m); return m; };
    ringA = mk(1.05, 1.13, CYAN, 0.95); ringB = mk(1.2, 1.24, CYAN, 0.5); ringC = mk(1.36, 1.4, 0x9a7bff, 0.3);
    pad = new THREE.Mesh(new THREE.CircleGeometry(1.1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); pad.position.y = 0.015; scene.add(pad);
    charmLight = new THREE.PointLight(CYAN, 0, 4.8, 1.5); charmLight.position.set(0, H + 0.72, 0.25); charmLight.visible = false; scene.add(charmLight);
    trailGroup = new THREE.Group();
    trailGroup.rotation.order = 'ZYX';
    trailGroup.rotation.set(Math.PI / 2, 0, -0.76);
    trailGroup.visible = false;
    scene.add(trailGroup);
    trailFX = createFX(trailGroup, -40, 1.32);
    ro = new ResizeObserver(size); ro.observe(canvas); size();
    const down = (e) => { drag = { x: e.clientX, moved: 0 }; idleT = 0; canvas.setPointerCapture(e.pointerId); };
    const move = (e) => { if (!drag) return; const dx = e.clientX - drag.x; drag.x = e.clientX; drag.moved += Math.abs(dx); yaw += dx * 0.012; vyaw = dx * 0.012 * 60; };
    const up = () => { if (drag && drag.moved < 6 && R) { cheerT = 1.9; cheerD = null; } drag = null; };
    canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', () => { drag = null; });
  };
  function setCharm(id) {
    if (charmId === (id || null)) return;
    charmId = id || null;
    if (charmObj && scene) { scene.remove(charmObj.group); charmObj.dispose(); charmObj = null; }
    if (charmId && scene) {
      charmObj = makeCharm(charmId, CYAN, envFor(r));
      charmObj.group.position.set(0, H + 0.62, 0);
      scene.add(charmObj.group);
    }
    if (charmLight) { charmLight.visible = !!charmObj; charmLight.intensity = charmObj ? 4.2 : 0; }
    size();
  }
  const trailOrigin = () => {
    if (R?.ready) {
      spinG.updateMatrixWorld(true);
      const hips = R.rig.getObjectByName('pelvis') || R.bones?.hips;
      const head = R.rig.getObjectByName('Head') || R.bones?.head;
      const footL = R.bones?.footL, footR = R.bones?.footR;
      if (hips && head) {
        hips.getWorldPosition(_hipsW);
        head.getWorldPosition(_headW);
        _spineW.subVectors(_headW, _hipsW).normalize();
        // Project flight axis cleanly in XY screen plane so trail streams straight back along the hero's body centerline!
        const ang = Math.atan2(_spineW.x, Math.max(0.2, _spineW.y));
        let ox = _hipsW.x - _spineW.x * 0.46;
        let oy = _hipsW.y - _spineW.y * 0.46;
        let oz = _hipsW.z - _spineW.z * 0.46;
        if (footL && footR) {
          footL.getWorldPosition(_fL); footR.getWorldPosition(_fR);
          ox = (_fL.x + _fR.x) * 0.5;
          oy = (_fL.y + _fR.y) * 0.5;
          oz = (_fL.z + _fR.z) * 0.5;
        }
        // Compensate -0.22 in world Z for fx.js's local y=+0.22 emission height under Rx(+90°) so there is ZERO perspective offset!
        return { ox, oy, oz: oz - 0.22, ang };
      }
    }
    return { ox: 0.56, oy: 1.48, oz: -0.22, ang: 0.72 };
  };
  function setTrail(id) {
    const next = id || null;
    const changed = trailId !== next;
    trailId = next;
    ensure();
    const on = !!trailId;
    if (ringA) ringA.visible = !on;
    if (ringB) ringB.visible = !on;
    if (ringC) ringC.visible = !on;
    if (pad) pad.visible = !on;
    if (trailGroup) trailGroup.visible = on;
    if (changed && trailFX) {
      trailFX.clear();
      trailFX.trailEnd(trailScratch);
      trailZ = 0;
      size();
      if (on) {
        // Right-facing 3/4 side profile (matching producer reference!) rocketing cleanly up-right!
        yaw = 1.36; vyaw = 0; idleT = 0;
        if (R?.base) {
          spinG.position.set(0.66, 0.26, 0);
          spinG.rotation.y = yaw;
          R.root.rotation.order = 'YXZ';
          R.root.position.set(R.base.x, R.base.y + 0.92, R.base.z);
          R.root.rotation.set(0.68, 0, 0);
        }
        const o = trailOrigin();
        trailGroup.rotation.set(Math.PI / 2, 0, -o.ang);
        const dxD = Math.sin(o.ang), dyD = Math.cos(o.ang);
        // Pre-warm a compact, dense diagonal trail directly behind both boots!
        for (let i = 0; i < 24; i++) {
          trailZ -= 2.85 * 0.024;
          trailGroup.position.set(o.ox + dxD * trailZ, o.oy + dyD * trailZ, o.oz);
          trailFX.trail(trailId, trailScratch, 0, trailZ, 0, -1, 1.35, 0.024);
          trailFX.step(0.024);
        }
      } else {
        yaw = 0; vyaw = 0; idleT = 0;
        spinG.position.set(0, 0, 0);
        if (R?.base) { R.root.position.copy(R.base); R.root.rotation.set(0, 0, 0); }
      }
    }
  }
  function setStun(id) {
    const next = id || null;
    if (stunId === next) return;
    stunId = next;
    ensure();
    if (stunObj && scene) { scene.remove(stunObj.group); stunObj.dispose(); stunObj = null; }
    if (stunId && scene) {
      stunObj = makeStun(stunId, H + 0.14);
      scene.add(stunObj.group);
      yaw = 0; vyaw = 0; idleT = 0;
    } else if (R?.base) {
      R.root.position.copy(R.base); R.root.rotation.set(0, 0, 0);
    }
    size();
  }
  async function show(id, kit = 0, team = -1) {
    ensure();
    const wantKey = `${id}|${kit}|${team}`;
    if (R && loadedKey === wantKey) { token++; size(); r.render(scene, cam); return; }
    const my = ++token, N = createHero({ hero: id, team, kit, scale: 1 }); await ready(N);
    if (my !== token) { N.dispose(); return; }
    neon(N, r); pose(N); fit(N);
    if (R) { spinG.remove(R.root); R.dispose(); }
    if (!R || trailId || !N.hero.motion) yaw = trailId ? Math.PI : 0;
    R = N; spinG.add(R.root); kind = id + kit; loadedKey = wantKey; vyaw = 0; idleT = 0;
    R.baseS = R.root.scale.y; R.base = R.root.position.clone();
    // Synchronously size to final layout, settle idle pose, and paint 1 crisp frame so the hero NEVER appears flat or stretched on reveal!
    size();
    R.update(0.016, t, { stance: 'menu', alive: true, jetting: !!trailId, stunned: !!stunId });
    if (charmId && !charmObj) { const c = charmId; charmId = null; setCharm(c); }
    r.render(scene, cam);
  }
  function tick(now) {
    raf = requestAnimationFrame(tick); const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; t += dt;
    if ((canvas.clientWidth || 0) < 12 || (canvas.clientHeight || 0) < 12) return;
    if (!drag) {
      idleT += dt; yaw += vyaw * dt; vyaw *= Math.pow(0.04, dt);
      if (trailId) {
        // Right-facing 3/4 side profile rocketing diagonally up-right (still freely draggable to inspect!)
        if (Math.abs(vyaw) < 0.2 && idleT > 1.8) {
          const targetYaw = 1.36 + Math.sin(t * 1.1) * 0.06;
          const diff = Math.atan2(Math.sin(targetYaw - yaw), Math.cos(targetYaw - yaw));
          yaw += diff * Math.min(1, dt * 3.2);
        }
      } else if (!R?.hero.motion && Math.abs(vyaw) < 0.2 && idleT > 2.2) yaw += dt * 0.4;
    } else idleT = 0;
    spinG.rotation.y = yaw;
    if (R?.ready) {
      cheerT = Math.max(0, cheerT - dt);
      _stageSt.jetting = Boolean(trailId);
      _stageSt.stunned = !trailId && Boolean(stunId);
      _stageSt.celebrate = !trailId && !stunId && cheerT > 0;
      _stageSt.dance = _stageSt.celebrate ? (R.hero.motion ? 'Dance_Loop' : cheerD) : null;
      R.update(dt, t, _stageSt);
      if (R.base) {
        if (trailId) {
          const bob = Math.sin(t * 3.8) * 0.05;
          spinG.position.set(0.66, 0.26, 0);
          R.root.rotation.order = 'YXZ';
          R.root.position.set(R.base.x, R.base.y + 0.92 + bob, R.base.z);
          R.root.rotation.set(0.68 + Math.sin(t * 2.6) * 0.04, 0, Math.sin(t * 2.0) * 0.03);
        } else if (stunId) {
          spinG.position.set(0, 0, 0);
          R.root.position.copy(R.base);
          R.root.rotation.set(Math.cos(t * 2.6) * 0.05, 0, Math.sin(t * 3.1) * 0.08);
        } else {
          spinG.position.set(0, 0, 0);
          R.root.position.copy(R.base);
          R.root.rotation.set(0, 0, 0);
        }
      }
    }
    if (!trailId) {
      const b = 0.5 + 0.5 * Math.sin(t * 2.2); ringA.material.opacity = 0.7 + b * 0.3; ringB.scale.setScalar(1 + b * 0.05); ringB.material.opacity = 0.35 + b * 0.2; ringC.rotation.y = t * 0.2; pad.material.opacity = 0.1 + b * 0.08;
    } else if (trailFX && trailGroup) {
      const o = trailOrigin();
      trailGroup.rotation.set(Math.PI / 2, 0, -o.ang);
      trailZ -= 2.85 * dt;
      const dxD = Math.sin(o.ang), dyD = Math.cos(o.ang);
      trailGroup.position.set(o.ox + dxD * trailZ, o.oy + dyD * trailZ, o.oz);
      trailFX.trail(trailId, trailScratch, 0, trailZ, 0, -1, 1.35, dt);
      trailFX.step(dt);
    }
    if (stunObj) stunObj.update(t);
    if (charmObj) {
      const pu = 0.5 + 0.5 * Math.sin(t * 6);
      charmObj.group.position.y = H + 0.62 + Math.sin(t * 4.2) * 0.06;
      charmObj.update(t, pu);
      if (charmLight) { charmLight.position.y = charmObj.group.position.y - 0.1; charmLight.intensity = 3.8 + pu * 1.4; }
    }
    r.render(scene, cam);
  }
  function unload() {
    token++; run = false; cancelAnimationFrame(raf);
    if (R && spinG) { spinG.remove(R.root); R.dispose(); R = null; loadedKey = ''; kind = null; }
    if (charmObj && scene) { scene.remove(charmObj.group); charmObj.dispose(); charmObj = null; }
    if (stunObj && scene) { scene.remove(stunObj.group); stunObj.dispose(); stunObj = null; }
    if (trailFX) { trailFX.clear(); trailFX.trailEnd(trailScratch); }
    trailId = null; stunId = null;
    if (r) r.clear();
  }
  function destroy() {
    unload();
    ro?.disconnect(); ro = null;
    for (const m of [ringA, ringB, ringC, pad]) { if (m) { m.geometry?.dispose?.(); m.material?.dispose?.(); } }
    if (r) { try { env.get(r)?.dispose(); env.delete(r); r.dispose(); } catch { /* ignore */ } r = null; scene = null; cam = null; }
  }
  return {
    show, setCharm, setTrail, setStun, unload, destroy, get kind() { return kind; }, get loadedKey() { return loadedKey; }, size,
    start() { ensure(); if (run) return; run = true; last = performance.now(); size(); raf = requestAnimationFrame(tick); },
    stop() { run = false; cancelAnimationFrame(raf); },
    cheer(dance = null) { cheerD = dance; cheerT = dance ? 2.6 : 1.9; },
  };
}

// ---------------------------------------------------------------- portraits (one at a time, cached in RAM + persistent IndexedDB so reloads are instant!)
const PW = 260, PH = 310;
const frame = (cam, distMul = 1, lookY = 1.08) => { cam.fov = 24; cam.aspect = PW / PH; cam.position.set(0.38 * distMul, lookY + 0.28, 6.25 * distMul); cam.lookAt(0, lookY, 0); cam.updateProjectionMatrix(); };
let pr = null, prScene = null, prCam = null, busy = false;
const cache = new Map(), jobs = [];
const idbOpen = (() => {
  let p = null;
  return () => p || (p = new Promise((res) => {
    try {
      const req = indexedDB.open('ll-portraits-v7', 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('p')) req.result.createObjectStore('p'); };
      req.onsuccess = () => res(req.result);
      req.onerror = () => res(null);
    } catch { res(null); }
  }));
})();
const idbGet = async (k) => {
  const db = await idbOpen(); if (!db) return null;
  return new Promise((res) => { try { const r = db.transaction('p').objectStore('p').get(k); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); } catch { res(null); } });
};
const idbPut = async (k, v) => {
  const db = await idbOpen(); if (!db || !v) return;
  try { db.transaction('p', 'readwrite').objectStore('p').put(v, k); } catch { /* ignore quota */ }
};
// Keep the skull and hairline intact, but smooth the facial features out
// of the fitting head. GLB geometry is shared with the live stage.
function fittingHead(mesh, jet) {
  const shape = mesh.geometry.clone(), { position, normal } = shape.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i) + (jet ? .04 : 0), z = position.getZ(i);
    if (y < 1.57 || y > 1.75 || z < .02) continue;
    const blend = THREE.MathUtils.smoothstep(z, .02, .065) * THREE.MathUtils.smoothstep(y, 1.57, 1.60) * (1 - THREE.MathUtils.smoothstep(y, 1.715, 1.75));
    const dy = Math.min(0, y - 1.695);
    const front = (jet ? .087 : .091) - 6.3 * x * x - 1.15 * dy * dy;
    position.setZ(i, THREE.MathUtils.lerp(z, front, blend));
    const n = new THREE.Vector3().fromBufferAttribute(normal, i).lerp(new THREE.Vector3(12.6 * x, 2.3 * dy, 1).normalize(), blend).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  mesh.geometry = shape;
  mesh.material.addEventListener('dispose', () => shape.dispose());
}

// Photograph only the item being compared, on a disposable copy of the
// match rig. Fitting visible vertices excludes hidden skin and accessories.
function frameItem(R, part, cam) {
  const accessory = part === 'gear' && R.rig.getObjectByName('CircuitAccessory');
  const hair = part === 'cut' || part === 'beard' || accessory, shoes = part === 'accent';
  R.root.rotation.y = part === 'cut' ? -.79 : hair ? -.36 : shoes ? 1.03 : part === 'pattern' ? .06 : -.22;
  R.root.updateMatrixWorld(true);
  const box = new THREE.Box3(), v = new THREE.Vector3();
  const head = R.rig.getObjectByName('Head').getWorldPosition(new THREE.Vector3());
  const trainer = R.rig.getObjectByName('Trainer');
  const pieces = [];
  R.rig.traverse(mesh => {
    if (!mesh.isMesh || !mesh.visible) return;
    const m = mesh.material;
    if (hair || part === 'body') {
      const skin = m.name.startsWith('MI_Superhero_');
      mesh.visible = skin || (hair ? mesh === accessory || mesh.name.startsWith('Hair_') : ['Jersey', 'Sleeve', 'Binding', 'Shorts'].includes(m.name));
      if (skin) fittingHead(mesh, R.hero.id === 'jet');
      if (mesh.visible && (skin || !hair)) {
        m.color.set(skin ? '#93989e' : m.name === 'Shorts' ? '#35455b' : '#65849c');
        m.map = null;
        m.roughness = 1;
        m.needsUpdate = true;
      }
    } else if (shoes) mesh.visible = mesh.parent === trainer;
    else if (part === 'gear') {
      mesh.visible = mesh.name.startsWith('Signature_') && mesh.name.endsWith('_l');
      if (mesh.visible) {
        pieces.push(mesh);
        m.side = THREE.DoubleSide;
      }
      return;
    } else {
      mesh.visible = ['Jersey', 'Sleeve', 'Binding'].includes(m.name);
      if (mesh.visible) m.side = THREE.DoubleSide;
    }
    if (!mesh.visible) return;
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
      if (hair && m.name.startsWith('MI_Superhero_') && v.y < head.y - .015) continue;
      box.expandByPoint(v);
    }
  });
  // Lay the matching pieces out together instead of leaving empty space
  // between shoulder, wrist and knee.
  for (const [i, piece] of pieces.entries()) {
    R.root.attach(piece);
    const bounds = new THREE.Box3().setFromObject(piece, true);
    const s = bounds.getSize(v);
    piece.scale.multiplyScalar(.3 / Math.max(s.x, s.y, s.z));
    const center = bounds.setFromObject(piece, true).getCenter(v);
    const x = i === 2 ? 0 : i === 0 ? -.145 : .145, y = i === 2 ? -.17 : .15;
    piece.position.add(R.root.worldToLocal(new THREE.Vector3(x, y, 0)).sub(R.root.worldToLocal(center)));
    box.expandByObject(piece, true);
  }
  if (box.isEmpty()) throw new Error(`Missing ${part} product mesh on ${R.hero.id}`);
  const size = box.getSize(v), center = box.getCenter(new THREE.Vector3());
  const span = Math.max(size.y, size.x * PH / PW) * (part === 'body' ? .72 : 1.1);
  if (part === 'body') center.y = box.max.y - span * .44;
  const distance = span / (2 * Math.tan(THREE.MathUtils.degToRad(12)));
  cam.position.copy(center);
  cam.position.z += distance;
  cam.position.y += distance * (hair && part === 'cut' ? .27 : shoes ? .34 : .08);
  cam.lookAt(center);
}
async function render(id, kit, part) {
  const ver = heroVer(id);
  const key = ver ? `${id}|${kit}|${ver}` : `${id}|${kit}`;
  const hit = !part && await idbGet(key);
  if (hit) return hit;
  if (!pr) {
    const cv = document.createElement('canvas'); cv.width = PW; cv.height = PH;
    pr = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true }); setup(pr);
    prScene = rig(pr); prCam = new THREE.PerspectiveCamera(); frame(prCam);
  }
  const R = createHero({ hero: id, team: part ? kit : -1, kit: part ? 0 : kit, scale: 1 });
  try {
    await ready(R);
    if (!pr || R.failed || !R.ready) return '';
    neon(R, pr); pose(R); fit(R); R.root.rotation.y = -0.24; prScene.add(R.root);
    if (part) frameItem(R, part, prCam);
    else if (R.hero.motion) {
      const head = R.rig.getObjectByName('Head').getWorldPosition(_hipPos);
      R.root.rotation.y = .32;
      const star = athleteInfo(id)?.star;
      frame(prCam, star?.beast ? .44 : star ? .38 : .47, head.y - (star ? .04 : .25));
    } else {
      const topY = new THREE.Box3().setFromObject(R.root).max.y;
      frame(prCam, Math.min(1.12, Math.max(1, topY / 2.65)), topY > 2.38 ? 1.14 : 1.06);
    }
    pr.render(prScene, prCam);
    const url = pr.domElement.toDataURL('image/webp', .94);
    if (!part) idbPut(key, url);
    return url;
  } finally { R.root.removeFromParent(); R.dispose(); }
}
async function pump() {
  if (busy) return; busy = true;
  while (jobs.length) {
    const j = jobs.shift();
    try { j.res(await render(j.id, j.kit, j.part)); } catch (e) { console.warn('portrait', j.id, e); j.res(''); }
    await new Promise((r) => setTimeout(r, 12)); // yield one frame between portrait toDataURL() encodes so scrolling/hovering stays silky!
  }
  busy = false;
}
// one at a time, cached; urgent ones (the picked hero's skins) jump the queue
export function portrait(id, kit = 0, urgent = false, part = '') {
  const key = id + '|' + kit + '|' + part; let p = cache.get(key);
  if (!p) { let res; p = new Promise((r) => { res = r; }); cache.set(key, p); const j = { id, kit, res, p, part }; if (urgent) jobs.unshift(j); else jobs.push(j); pump(); }
  else if (urgent) { const i = jobs.findIndex((j) => j.p === p); if (i > 0) jobs.unshift(jobs.splice(i, 1)[0]); }
  return p;
}
// Real 3D studio-lit thumbnail portraits for Disc Holder Charms (renders the exact low-poly 3D mesh with directional light & shadows!)
const charmCache = new Map();
let cr = null, crScene = null, crCam = null;
export function charmPortrait(id, hex = CYAN) {
  const key = `${id}|${hex}`;
  if (charmCache.has(key)) return charmCache.get(key);
  if (!cr) {
    const cv = document.createElement('canvas'); cv.width = 252; cv.height = 104;
    cr = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
    setup(cr);
    cr.shadowMap.enabled = true;
    cr.shadowMap.type = THREE.PCFShadowMap;
    crScene = new THREE.Scene();
    crScene.environment = envFor(cr);
    crScene.environmentIntensity = 0.22;
    crScene.add(new THREE.HemisphereLight(0xd2e4ff, 0x060b18, 0.28));
    const keyL = new THREE.DirectionalLight(0xfff4e2, 3.4);
    keyL.position.set(2.4, 3.8, 3.2);
    keyL.castShadow = true;
    keyL.shadow.mapSize.set(256, 256);
    keyL.shadow.camera.near = 0.5; keyL.shadow.camera.far = 12;
    keyL.shadow.camera.left = -1.2; keyL.shadow.camera.right = 1.2;
    keyL.shadow.camera.top = 1.2; keyL.shadow.camera.bottom = -1.2;
    keyL.shadow.bias = -0.002;
    crScene.add(keyL);
    const fillL = new THREE.DirectionalLight(0x4b74b8, 0.45); fillL.position.set(-3.2, -0.6, 2.2); crScene.add(fillL);
    const rimL = new THREE.DirectionalLight(CYAN, 1.8); rimL.position.set(-2.5, 2.2, -3.5); crScene.add(rimL);
    crCam = new THREE.PerspectiveCamera(26, 252 / 104, 0.1, 20);
  }
  const ch = makeCharm(id, hex, envFor(cr));
  ch.update(id === 'star' || id === 'fire' || id === 'poo' ? 0.35 : 0.42);
  crScene.add(ch.group);
  ch.group.updateMatrixWorld(true);
  const bx = new THREE.Box3().setFromObject(ch.group);
  const sz = bx.getSize(new THREE.Vector3()), ct = bx.getCenter(new THREE.Vector3());
  const spanY = Math.max(0.45, sz.y), spanX = Math.max(0.45, sz.x);
  const tn = Math.tan(THREE.MathUtils.degToRad(crCam.fov / 2));
  const dist = Math.max((spanY * 1.48) / (2 * tn), (spanX * 1.42) / (2 * tn * crCam.aspect));
  crCam.position.set(ct.x + dist * 0.14, ct.y + dist * 0.20, ct.z + dist);
  crCam.lookAt(ct.x, ct.y, ct.z);
  crCam.updateProjectionMatrix();
  cr.render(crScene, crCam);
  const url = cr.domElement.toDataURL('image/webp', 0.92) || cr.domElement.toDataURL('image/png');
  crScene.remove(ch.group);
  ch.dispose();
  charmCache.set(key, url);
  return url;
}
// Free the offscreen portrait WebGL renderer + in-memory data-URL map before launching a match/arcade/training (disk IndexedDB stays intact for fast reloads!)
export function releasePortraits() {
  while (jobs.length) { const j = jobs.shift(); try { j.res(''); } catch { /* ignore */ } }
  cache.clear();
  charmCache.clear();
  if (pr) {
    try { env.get(pr)?.dispose(); env.delete(pr); pr.dispose(); } catch { /* ignore */ }
    pr = null; prScene = null; prCam = null;
  }
  if (cr) {
    try { env.get(cr)?.dispose(); env.delete(cr); cr.dispose(); } catch { /* ignore */ }
    cr = null; crScene = null; crCam = null;
  }
}
// ---------------------------------------------------------------- hover: the tile under the cursor comes alive (lazy WebGL init on first hover)
const LIVE = ['Waving', 'Idle_B'];
export function createHover() {
  let cv = null, r = null, scene = null, cam = null;
  let R = null, token = 0, raf = 0, last = 0, t = 0, on = false, seed = 0;
  const ensure = () => {
    if (r) return;
    cv = document.createElement('canvas'); cv.className = 'fe-hov';
    r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); r.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5)); setup(r);
    scene = rig(r); cam = new THREE.PerspectiveCamera(); frame(cam);
  };
  const tick = (now) => {
    raf = requestAnimationFrame(tick); const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; t += dt;
    if (R?.ready) { R.update(dt, t, { stance: 'menu', alive: true, dance: LIVE[(Math.floor(t / 2.4) + seed) % LIVE.length], danceRate: 0.9 }); R.root.rotation.y = -0.26 + Math.sin(t * 0.9) * 0.06; cv.classList.add('in'); r.render(scene, cam); }
  };
  async function attach(tile, id, kit) {
    ensure();
    const my = ++token; cv.classList.remove('in'); tile.querySelector('.ph').appendChild(cv);
    const w = cv.parentElement.clientWidth || PW, h = cv.parentElement.clientHeight || PH; r.setSize(w, h, false);
    const N = createHero({ hero: id, team: -1, kit, scale: 1 }); await ready(N);
    if (my !== token) { N.dispose(); return; }
    neon(N, r); pose(N); fit(N); if (R) { scene.remove(R.root); R.dispose(); }
    R = N; scene.add(R.root);
    const bx = new THREE.Box3().setFromObject(R.root), topY = bx.max.y;
    frame(cam, Math.min(1.12, Math.max(1, topY / 2.65)), topY > 2.38 ? 1.14 : 1.06); cam.aspect = w / h; cam.updateProjectionMatrix();
    seed = (id.length * 7) % 2; t = 0;
    if (!on) { on = true; last = performance.now(); raf = requestAnimationFrame(tick); }
  }
  function detach() { token++; on = false; cancelAnimationFrame(raf); if (cv) { cv.classList.remove('in'); cv.remove(); } if (R && scene) { scene.remove(R.root); R.dispose(); R = null; } }
  function unload() {
    detach();
    if (r) { try { env.get(r)?.dispose(); env.delete(r); r.dispose(); } catch { /* ignore */ } r = null; scene = null; cam = null; cv = null; }
  }
  return { attach, detach, unload };
}

// ---------------------------------------------------------------- the home screen peek: your hero, shoulders up, rises from behind the PLAY button and waves now and then (lazy WebGL init)
const PEEK_SEQ = [null, 'Waving', null, 'Cheering', 'Idle_B', null, 'Waving', 'Cheering']; // upper-body friendly moves, with calm beats between
export function createPeek(canvas) {
  let r = null, scene = null, cam = null, ro = null;
  const BOT = 0.58, SPAN = 2.3;
  let R = null, token = 0, raf = 0, last = 0, t = 0, run = false, rise = 0, k = 1;
  const size = () => {
    if (!r) return;
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1; r.setSize(w, h, false); cam.aspect = w / h;
    const span = SPAN * k, look = BOT + span / 2; // broad heroes pull the camera back so nothing touches the edge
    const d = span / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)); cam.position.set(0, look + 0.08, d); cam.lookAt(0, look, 0); cam.updateProjectionMatrix();
  };
  const ensure = () => {
    if (r) return;
    r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5)); setup(r);
    scene = rig(r); cam = new THREE.PerspectiveCamera(22, 1, 0.1, 60);
    ro = new ResizeObserver(size); ro.observe(canvas); size();
  };
  const ease = (k) => { const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); }; // rises past its spot and settles, like it has weight
  async function show(id, kit = 0) {
    ensure();
    const my = ++token, N = createHero({ hero: id, team: -1, kit, scale: 1 }); await ready(N);
    if (my !== token) { N.dispose(); return; }
    neon(N, r); pose(N); fit(N); N.root.rotation.y = -0.22; N.baseY = N.root.position.y;
    const b = new THREE.Box3().setFromObject(N.root), hw = Math.max(Math.abs(b.min.x), Math.abs(b.max.x)); k = Math.max(1, hw / 0.78); size();
    if (R) { scene.remove(R.root); R.dispose(); }
    R = N; scene.add(R.root); rise = 0; t = 0;
  }
  function step(dt) {
    t += dt;
    if (!R?.ready || !r) return;
    rise = Math.min(1, rise + dt / 0.95); R.root.position.y = R.baseY - 1.3 * (1 - ease(rise));
    const slot = rise >= 1 ? Math.floor((t - 1.2) / 3.3) : -1, want = slot >= 0 ? PEEK_SEQ[slot % PEEK_SEQ.length] : null;
    R.update(dt, t, want ? { stance: 'menu', alive: true, dance: R.hero.motion ? 'Dance_Loop' : want, danceRate: 0.9 } : { stance: 'menu', alive: true });
    R.root.rotation.y = -0.22 + Math.sin(t * 0.7) * 0.05;
    canvas.classList.add('in'); r.render(scene, cam);
  }
  function tick(now) {
    raf = requestAnimationFrame(tick);
    if (now - last < 30) return; // 30 FPS is silky for the tiny home peek widget without competing with the 144 Hz live arena
    const dt = Math.min(0.05, (now - last) / 1000 || 0.033); last = now; step(dt);
  }
  return {
    show,
    start() { ensure(); if (run) return; run = true; last = performance.now(); size(); raf = requestAnimationFrame(tick); },
    stop() { run = false; cancelAnimationFrame(raf); canvas.classList.remove('in'); },
    replay() { rise = 0; t = 0; },
    destroy() {
      run = false; cancelAnimationFrame(raf);
      ro?.disconnect(); ro = null;
      if (R && scene) { scene.remove(R.root); R.dispose(); R = null; }
      if (r) { try { env.get(r)?.dispose(); env.delete(r); r.dispose(); } catch { /* ignore */ } r = null; scene = null; cam = null; }
    },
  };
}
