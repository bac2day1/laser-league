// KayKit heroes: loading, team colourways and the animation state machine, behind the small character API the renderer uses.
//   const R = createHero({ hero, team, kit, scale })   kit = the outfit index (0 = the model's own, 1.. = the pack's alternates; hero.skins counts them)   returns at once; the hero mesh streams in (R.ready, R.whenReady(fn))
//   R.root (Group, feet at the origin, +Z forward) · R.update(dt, t, input) · R.setGhost(on) · R.hands.{l,r} · R.anim.{event, hit, release, setDeath, stopAll, has, dispose} · R.dispose()
// Every hero shares one skeleton (Rig_Medium), so all of them play the same clips from one animation file (assets/kk/anims.glb).
// Team identity is the hero's own outfit: the tiles of its palette that carry the costume colour are rotated to the team hue (see tools/kaykit/palette.mjs).
//
// INPUT (any subset): vx, vy (world velocity), face (heading, forward = (sin, cos)), speed01 (1 = base run speed; 0.74 = normal run in this game), alive, dashing, jetting, stunned, knocked,
//   holding, charge (0..1 throw wind-up), celebrate, lose, stance ('menu' = relaxed idles), ability ('thief')
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as skClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { HEROES } from '../shared/kkroster.js';

export const TEAM_STYLE = [{ hue: 212, hex: 0x2f7bff }, { hue: 6, hex: 0xff4a3d }]; // blue, red: far apart in hue and value so a team reads at a glance
const BASE = 'assets/kk/';
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const heroById = new Map(HEROES.map((h, i) => [h.id, { ...h, index: i }]));


// ---------------------------------------------------------------- loading
let animsP = null, animationRig;
export const loadKayKit = () => (animsP ||= loader.loadAsync(BASE + 'anims.glb').then((g) => {
  animationRig = g.scene;
  const clips = new Map();
  for (const c of g.animations) { c.tracks = c.tracks.filter((t) => !/^root\.position/.test(t.name)); clips.set(c.name, c); } // the sim moves the character, never the clip
  return clips;
}));
const heroCache = new Map();
const loadHero = (id) => { let p = heroCache.get(id); if (!p) heroCache.set(id, p = loader.loadAsync(`${BASE}c/${id}.glb`)); return p; };
const loadCustomHero = (relPath, ver = 1) => {
  const key = `${relPath}?v=${ver}`;
  let p = heroCache.get(key);
  if (!p) heroCache.set(key, p = loader.loadAsync(`${BASE}${key}`));
  return p;
};

const rgb2hsv = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, mx ? d / mx : 0, mx]; };
const hsv2rgb = (h, s, v) => { h = ((h % 360) + 360) % 360; const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c, k = Math.floor(h / 60), t = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][k]; return [(t[0] + m) * 255, (t[1] + m) * 255, (t[2] + m) * 255]; };
const imageCache = new Map(), palCache = new Map();
const loadImage = (file) => { let p = imageCache.get(file); if (!p) imageCache.set(file, p = new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = `${BASE}p/${file}.png`; })); return p; };

// Palette texture for (hero, team, kit). The palette is an 8x8 grid of tiles; the tiles that carry the costume colour (hero.teams[kit]) take the team hue.
// team -1 keeps the outfit's own colours (the locker shows an outfit exactly as the artist painted it).
export const skinCount = (id) => heroById.get(id)?.skins || 1;
const skinOf = (hero, kit) => Math.min(Math.max(0, kit | 0), (hero.skins || 1) - 1);
export function palette(id, team, kit = 0) {
  const hero = heroById.get(id); kit = skinOf(hero, kit);
  const spec = hero?.skinSpecs?.[kit];
  const palId = spec?.model || id, palKit = spec ? (spec.kit || 0) : kit;
  const key = `${id}|${team}|${kit}`; let p = palCache.get(key);
  if (!p) palCache.set(key, p = loadImage(palKit ? `${palId}_${palKit}` : palId).then((im) => {
    const S = im.width, T = S / 8, cv = document.createElement('canvas'); cv.width = cv.height = S; const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0);
    const tiles = spec?.team || hero.teams?.[kit] || hero.team || [], teamTiles = new Set(tiles);
    if (team >= 0 && tiles.length) {
      const base = cx.getImageData(Math.floor((tiles[0] % 8) * T + T * 0.3), Math.floor((Math.floor(tiles[0] / 8) + 0.5) * T), 1, 1).data, bh = rgb2hsv(base[0] / 255, base[1] / 255, base[2] / 255)[0], th = TEAM_STYLE[team & 1].hue;
      for (let ti = 0; ti < 64; ti++) {
        if (!teamTiles.has(ti)) continue;
        const x0 = (ti % 8) * T, y0 = Math.floor(ti / 8) * T, img = cx.getImageData(x0, y0, T, T), d = img.data;
        for (let i = 0; i < d.length; i += 4) {
          const [h, s, v] = rgb2hsv(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255);
          let r, g, b;
          const dh = ((h - bh + 540) % 360) - 180; [r, g, b] = hsv2rgb(th + dh * 0.08, s < 0.3 ? s : Math.min(1, Math.max(s, 0.55)), v);
          d[i] = r; d[i + 1] = g; d[i + 2] = b;
        }
        cx.putImageData(img, x0, y0);
      }
    }
    const tex = new THREE.CanvasTexture(cv); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; // tiles are flat gradients: mipmaps would bleed neighbours together
    return tex;
  }));
  return p;
}


// Textures that belong to a single material (the Marksman's ghillie foliage and face net, the Action Figure's faces): shown as painted, never team-tinted.
const extraCache = new Map();
const extraTexture = (file) => { let p = extraCache.get(file); if (!p) extraCache.set(file, p = loadImage(file).then((im) => { const t = new THREE.Texture(im); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; })); return p; };


// ---------------------------------------------------------------- animation
const UPPER = /^(spine|chest|head|upperarm|lowerarm|wrist|hand)/;
const LOCO = ['Idle_A', 'Walking_A', 'Running_A', 'Walking_Back', 'Running_Back', 'Running_Strafe_Left', 'Running_Strafe_Right'];
const REVERSED = { Walking_Back: 'Walking_A', Running_Back: 'Running_A' }; // backpedal = the forward gait played in reverse, so the planted foot slides back at the true ground speed (the authored backwards walk only covers about a third of it)
const FULL = ['Death_A', 'Death_B', 'Lie_Idle', 'Lie_StandUp', 'Hit_B', 'Dodge_Forward', 'Dodge_Backward', 'Dodge_Left', 'Dodge_Right', 'Jump_Idle', 'Cheering', 'Waving', 'Idle_B', 'Skeletons_Taunt', 'Jump_Full_Short', 'Melee_2H_Attack_Spin', 'Ranged_Magic_Summon', 'Ranged_Magic_Raise', 'Interact', 'Running_B', 'Crouching', 'Lie_Down', 'Push_Ups'];
const sm = (cur, tgt, k, dt) => cur + (tgt - cur) * Math.min(1, k * dt);
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

const BASE_HIPS = 0.406; // hips height of the rig the shared clips were authored on
function fitClips(clips, rig) { // big heroes keep the same bones but taller offsets: stretch the clips' bone positions to match, or they squash into the small rig's pose
  const hips = rig.getObjectByName('hips'), r = hips ? hips.position.y / BASE_HIPS : 1;
  if (Math.abs(r - 1) < 0.03) return clips;
  const out = new Map();
  for (const [n, c] of clips) out.set(n, new THREE.AnimationClip(n, c.duration, c.tracks.map((t) => {
    if (!/\.position$/.test(t.name)) return t;
    const k = t.clone(); for (let i = 0; i < k.values.length; i++) k.values[i] *= r; return k;
  })));
  return out;
}

function createAnimator(rig, clips) {
  const mixer = new THREE.AnimationMixer(rig), base = new Map(), over = [], upperClips = new Map();
  const act = (clip) => { const a = mixer.clipAction(clip); a.setLoop(THREE.LoopRepeat, Infinity); a.timeScale = 0; a.enabled = true; a.setEffectiveWeight(0); a.play(); return a; };
  for (const n of [...LOCO, ...FULL]) {
    const src = REVERSED[n] || n; if (!clips.has(src)) continue;
    const c = clips.get(src); base.set(n, { a: act(REVERSED[n] ? new THREE.AnimationClip(n, c.duration, c.tracks) : c), w: 0, dur: c.duration });
  }
  const upper = (name) => { // the arms/spine/head tracks of a clip, so it can play over the running legs
    let u = upperClips.get(name); if (u) return u;
    const c = clips.get(name); if (!c) return null;
    const cl = new THREE.AnimationClip(name + '_up', c.duration, c.tracks.filter((t) => UPPER.test(t.name))); u = { a: act(cl), dur: c.duration, u: 0 }; upperClips.set(name, u); over.push(u); return u;
  };
  const S = { phase: 0, shots: [], fullName: null, fullT: 0, standUp: 0, deadName: null, knockT: 0, wasKnocked: false, wasDash: false, sq: 0, lean: 0, deathPick: null, deathDur: 1.5, held: 0, hitK: 0, hitX: 0, hitZ: 0, throwT: 0 };
  const api = {
    has: (n) => clips.has(n),
    stopAll() { S.shots.length = 0; },
    setDeath(name) { S.deathPick = name === 'death_forward' ? 'Death_B' : name === 'electrocute' ? 'Hit_B' : 'Death_A'; },
    hit(power = 0.5, dx = 0, dz = 0) { S.hitK = Math.max(S.hitK, power); S.hitX = dx; S.hitZ = dz; api.shot(Math.random() < 0.5 ? 'Hit_A' : 'Hit_B', { upper: true, rate: 1.3 }); },
    release() { api.shot('Throw', { upper: true, from: 0.42, rate: 1.7 }); },
    event(name) {
      if (name === 'whiff') api.shot('Melee_Unarmed_Attack_Punch_A', { upper: true, rate: 1.7 });
      else if (name === 'catch' || name === 'catch_high') api.shot('Use_Item', { upper: true, rate: 2.4 });
      else if (name === 'tackle') api.shot('Melee_Unarmed_Attack_Kick', { upper: true, rate: 1.8 });
    },
    play(name) { // class-ability cues from the renderer
      const clip = { tackle: 'Melee_Unarmed_Attack_Kick', slam: 'Ranged_Magic_Spellcasting', aim: 'Ranged_1H_Aiming', slash: 'Melee_1H_Attack_Slice_Horizontal' }[name];
      if (clip) api.shot(clip, { upper: true, rate: 1.5 });
    },
    shot(name, o = {}) { // a one-shot clip: fades in, plays through, fades out
      const u = o.upper ? upper(name) : null; if (o.upper && !u) return;
      S.shots = S.shots.filter((s) => s.name !== name); S.shots.push({ name, u, t: (o.from || 0) * (u ? u.dur : 1), rate: o.rate || 1, w: 0, dur: u ? u.dur : 1 });
    },
    dispose() { mixer.stopAllAction(); mixer.uncacheRoot(rig); },
  };
  api.update = (dt, i) => {
    const sp = i.speed01 || 0, alive = i.alive !== false, vx = i.vx || 0, vy = i.vy || 0, f = i.face || 0, sf = Math.sin(f), cf = Math.cos(f), vl = Math.hypot(vx, vy) || 1;
    const fwd = (vx * sf + vy * cf) / vl, lat = (vx * cf - vy * sf) / vl; // lat > 0: moving to the character's left
    // ---- full-body state
    let want = null, rate = 1, loop = true;
    if (!alive) { want = S.deathPick || 'Death_A'; loop = false; S.wasKnocked = false; }
    else if (i.knocked) { want = S.knockT < 0.7 ? 'Death_A' : 'Lie_Idle'; loop = want === 'Lie_Idle'; S.knockT += dt; rate = 1.4; S.wasKnocked = true; }
    else if (S.wasKnocked) { S.wasKnocked = false; S.knockT = 0; S.standUp = 1.0; }
    else S.knockT = 0;
    if (alive && !want && S.standUp > 0) { want = 'Lie_StandUp'; rate = 2.3; loop = false; S.standUp -= dt; }
    if (alive && !want && i.dance && clips.has(i.dance)) {
      // A requested clip may not be one of the preloaded game actions.
      want = FULL.includes(i.dance) ? i.dance : 'full:' + i.dance;
      if (!base.has(want)) {
        const clip = clips.get(i.dance).clone();
        base.set(want, { a: act(clip), w: 0, dur: clip.duration });
      }
      rate = i.danceRate || 1;
    }
    if (alive && !want && i.stunned) { want = 'Hit_B'; rate = 0.55; }
    if (alive && !want && i.dashing) { want = Math.abs(lat) > Math.abs(fwd) ? (lat > 0 ? 'Dodge_Left' : 'Dodge_Right') : fwd < -0.3 ? 'Dodge_Backward' : 'Dodge_Forward'; rate = 1.6; loop = false; }
    if (alive && !want && i.jetting) want = 'Jump_Idle';
    if (alive && !want && i.celebrate) want = 'Cheering';
    if (alive && !want && i.lose) want = 'Idle_B';
    if (want !== S.fullName) { S.fullName = want; S.fullT = 0; }
    if (want) S.fullT += dt * rate;
    let F = 0;
    for (const [n, b] of base) {
      if (LOCO.includes(n)) continue;
      b.w = sm(b.w, n === want ? 1 : 0, n === want ? 16 : 11, dt); F += b.w;
      if (b.w > 0.002) b.a.time = loop ? (S.fullT % b.dur) : Math.min(S.fullT, b.dur - 0.001); // one-shots hold their last pose
    }
    // ---- locomotion blend space over the remaining weight
    const moveK = smoothstep(0.03, 0.12, sp), runK = smoothstep(0.3, 0.6, sp), L = base;
    S.phase = (S.phase + dt * (i.cadence != null ? i.cadence : clamp(sp / 0.74, 0.35, 1.7) * (sp > 0.04 ? 1 : 0.6))) % 1; // i.cadence: stride loops per second, for games whose top speed outruns the clips
    const dir = { f: Math.max(0, fwd), b: Math.max(0, -fwd), l: Math.max(0, lat), r: Math.max(0, -lat) }, ds = dir.f + dir.b + dir.l + dir.r || 1;
    const idleName = 'Idle_A';
    const tgt = { [idleName]: 1 - moveK, Walking_A: moveK * (1 - runK) * dir.f / ds, Running_A: moveK * runK * dir.f / ds, Walking_Back: moveK * (1 - runK) * dir.b / ds, Running_Back: moveK * runK * dir.b / ds, Running_Strafe_Left: moveK * dir.l / ds, Running_Strafe_Right: moveK * dir.r / ds };
    const room = Math.max(0, 1 - Math.min(1, F));
    let tw = 0; for (const n of LOCO) tw += tgt[n] || 0;
    for (const n of LOCO) { const b = L.get(n); if (!b) continue; b.w = sm(b.w, (tgt[n] || 0) / (tw || 1), 12, dt); b.a.time = (n === 'Idle_A' ? (S.idleT = ((S.idleT || 0) + dt) % b.dur) : REVERSED[n] ? (1 - S.phase) * b.dur - 0.0005 : S.phase * b.dur); b.a.setEffectiveWeight(b.w * room); }
    for (const [n, b] of base) if (!LOCO.includes(n)) b.a.setEffectiveWeight(b.w / Math.max(1, F));
    // ---- upper-body overlays: carrying / charging the disc, then one-shots
    const holdTarget = alive && i.holding && !i.knocked && !i.stunned && !i.dashing ? 1 : 0;
    S.held = sm(S.held, holdTarget, 12, dt);
    const th = upper('Throw'); if (th) { th.u = S.held; S.throwT = sm(S.throwT, (0.04 + 0.34 * clamp(i.charge || 0, 0, 1)) * th.dur, 18, dt); th.a.time = S.throwT; }
    for (const u of over) if (u !== th) u.u = 0;
    for (let k = S.shots.length - 1; k >= 0; k--) {
      const s = S.shots[k]; s.t += dt * s.rate; const left = s.dur - s.t;
      if (left <= 0) { S.shots.splice(k, 1); continue; }
      s.w = Math.min(1, s.w + dt * 14); const out = clamp(left / 0.12, 0, 1); s.u.u = Math.max(s.u.u, s.w * out); s.u.a.time = Math.min(s.t, s.dur - 0.001);
    }
    let cum = 1; // overlays are mixed after the base clips, in creation order: W = u(1 + sum)/(1 - u) makes each end up with exactly u of the result
    for (const u of over) { const k = Math.min(0.97, u.u); if (k <= 0.001) { u.a.setEffectiveWeight(0); continue; } const W = k * cum / (1 - k); u.a.setEffectiveWeight(W); cum += W; }
    mixer.update(0);
    // ---- procedural: lean into the run, squash on dash, flinch on hit
    const dashNow = !!i.dashing; if (dashNow && !S.wasDash) S.sq = 1; S.wasDash = dashNow; S.sq = Math.max(0, S.sq - dt * 4.5); S.hitK = Math.max(0, S.hitK - dt * 3);
    S.lean = sm(S.lean, alive && !i.knocked ? clamp(sp * 0.16 * fwd, -0.12, 0.2) : 0, 8, dt);
    return S;
  };
  return api;
}

// Measure uniform standing BODY height from the skeleton (feet -> head bone) so tall hair, ponytails, dreads, or hats never shrink a hero's face & body proportions!
const heightCache = new Map(), _box = new THREE.Box3(), _size = new THREE.Vector3(), _vHead = new THREE.Vector3();
function heightOf(id, rig, A) {
  let h = heightCache.get(id);
  if (!h) {
    A.update(0, { alive: true });
    rig.updateWorldMatrix(true, true);
    _box.setFromObject(rig);
    const meshH = _box.getSize(_size).y / rig.scale.y;
    const headBone = rig.getObjectByName('head');
    const hipsBone = rig.getObjectByName('hips');
    if (headBone) {
      headBone.getWorldPosition(_vHead);
      const headH = (_vHead.y - _box.min.y) / rig.scale.y;
      const isLargeRig = hipsBone && hipsBone.position.y > 0.75;
      // Rig_Medium (humanoids, hipsY~0.406, headY~1.24): body+skull height without tall hair/hats is ~2.22 (headH * 1.79).
      // Rig_Large (4GTN, Black Knight, Clanker, Frost/Skeleton Golem, Orc Brute, Monstrosity, hipsY~1.041, headY~3.32): body+head height is ~3.91 (headH * 1.18).
      const skelH = headH * (isLargeRig ? 1.18 : 1.79);
      h = (skelH > 0.8 && skelH < 6) ? Math.min(meshH, skelH) : meshH;
    } else {
      h = meshH;
    }
    if (!(h > 0.5)) h = heroById.get(id)?.h || 2.2;
    heightCache.set(id, h);
  }
  return h;
}

// Soft radial spark/mist sprite for 3D hero elemental auras (Frost Golem mist, Fire Golem sparks, Earth Golem motes)
let _auraTex = null;
const auraTex = () => _auraTex || (_auraTex = (() => {
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.28, 'rgba(255,255,255,0.82)');
  gr.addColorStop(0.62, 'rgba(255,255,255,0.22)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})());

// True 3D world-space elemental particles anchored to the Golem's shoulder & back crystal chunks!
function attachGolemAura(rig, outfit) {
  const kind = outfit === 1 ? 'fire' : outfit === 2 ? 'earth' : 'frost';
  const N = kind === 'fire' ? 28 : 22;
  // Crystal cluster spawn anchors in glTF Y-up local space (+Y up, -Z back: left/right shoulder spikes, upper back crystal cluster, forearm crystals)
  const anchors = [
    [-0.95, 3.05, -0.18], [0.95, 3.05, -0.18],
    [-0.48, 3.35, -0.58], [0.48, 3.35, -0.58], [0.0, 3.55, -0.66],
    [-1.45, 2.68, -0.05], [1.45, 2.68, -0.05],
  ];
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const pState = Array.from({ length: N }, (_, i) => ({
    age: (i / N) * (kind === 'fire' ? 1.15 : 1.7),
    max: (kind === 'fire' ? 0.75 + (i % 5) * 0.12 : 1.35 + (i % 5) * 0.18),
    ax: 0, ay: 0, az: 0, vx: 0, vy: 0, vz: 0, ph: i * 1.7,
    c0: kind === 'fire' ? [1.0, 0.92, 0.45] : kind === 'earth' ? [0.65, 1.0, 0.72] : [0.82, 0.97, 1.0],
    c1: kind === 'fire' ? [1.0, 0.26, 0.03] : kind === 'earth' ? [0.15, 0.78, 0.36] : [0.22, 0.76, 1.0],
  }));
  const respawn = (q, i) => {
    const a = anchors[(i + Math.floor(Math.random() * anchors.length)) % anchors.length];
    q.ax = a[0] + (Math.random() - 0.5) * 0.48;
    q.ay = a[1] + (Math.random() - 0.5) * 0.36;
    q.az = a[2] + (Math.random() - 0.5) * 0.38;
    if (kind === 'fire') {
      q.vx = (Math.random() - 0.5) * 0.55;
      q.vy = 1.15 + Math.random() * 1.1;
      q.vz = (Math.random() - 0.5) * 0.55;
    } else if (kind === 'frost') {
      q.vx = (Math.random() - 0.5) * 0.42;
      q.vy = 0.28 + Math.random() * 0.45;
      q.vz = (Math.random() - 0.5) * 0.42;
    } else {
      q.vx = (Math.random() - 0.5) * 0.36;
      q.vy = 0.45 + Math.random() * 0.55;
      q.vz = (Math.random() - 0.5) * 0.36;
    }
    q.age = 0;
  };
  pState.forEach((q, i) => { respawn(q, i); q.age = (i / N) * q.max; });

  const geo = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3), aCol = new THREE.BufferAttribute(col, 3);
  geo.setAttribute('position', aPos); geo.setAttribute('color', aCol);
  const pMat = new THREE.PointsMaterial({
    size: kind === 'frost' ? 0.34 : kind === 'fire' ? 0.22 : 0.20,
    map: auraTex(),
    vertexColors: true,
    transparent: true,
    opacity: kind === 'frost' ? 0.55 : kind === 'fire' ? 0.92 : 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, pMat);
  pts.frustumCulled = false;
  pts.renderOrder = 8;
  rig.add(pts);

  return {
    update(dt, t) {
      for (let i = 0; i < N; i++) {
        const q = pState[i];
        q.age += dt;
        if (q.age >= q.max) respawn(q, i);
        const u = q.age / q.max;
        const fade = Math.min(1, u / 0.14) * (1 - u) * (1 - u);
        const curl = kind === 'fire' ? 0.22 : 0.16;
        const px = q.ax + q.vx * q.age + Math.sin(t * 5.2 + q.ph + u * 4) * curl * u;
        const py = q.ay + q.vy * q.age;
        const pz = q.az + q.vz * q.age + Math.cos(t * 4.7 + q.ph + u * 4) * curl * u;
        const i3 = i * 3;
        pos[i3] = px; pos[i3 + 1] = py; pos[i3 + 2] = pz;
        const gain = kind === 'fire' ? 1.55 : kind === 'frost' ? 1.15 : 1.25;
        col[i3]     = (q.c0[0] + (q.c1[0] - q.c0[0]) * u) * fade * gain;
        col[i3 + 1] = (q.c0[1] + (q.c1[1] - q.c0[1]) * u) * fade * gain;
        col[i3 + 2] = (q.c0[2] + (q.c1[2] - q.c0[2]) * u) * fade * gain;
      }
      aPos.needsUpdate = true;
      aCol.needsUpdate = true;
    },
    dispose() {
      pts.parent?.remove(pts);
      geo.dispose();
      pMat.dispose();
    },
  };
}

// ---------------------------------------------------------------- hero
export function createHero({ hero, team = 0, kit = 0, scale = 5.4 } = {}) {
  const info = typeof hero === 'string' ? heroById.get(hero) : hero, root = new THREE.Group(), holder = new THREE.Group(); root.add(holder);
  const R = { root, holder, hero: info, team, quality: 1, ready: false, hands: { l: null, r: null }, bones: {}, mesh: null, anim: null, uniforms: {} };
  const bindBones = (rig) => {
    const map = {};
    rig.traverse((o) => {
      if (!o.isBone && !motion) return;
      const k = o.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      map[k] = o;
      if (/^handslot.?r$/i.test(o.name)) R.hands.r = o;
      else if (/^handslot.?l$/i.test(o.name)) R.hands.l = o;
    });
    R.bones = {
      hips: map.hips, spine: map.spine, chest: map.chest, head: map.head,
      armL: map.upperarml, foreL: map.lowerarml, armR: map.upperarmr, foreR: map.lowerarmr,
      legL: map.upperlegl, shinL: map.lowerlegl, footL: map.footl,
      legR: map.upperlegr, shinR: map.lowerlegr, footR: map.footr,
    };
  };
  const _qDelta = new THREE.Quaternion(), _eDelta = new THREE.Euler(0, 0, 0, 'XYZ');
  const applyTrickBones = (tr, lefty = false) => {
    if (!tr || !R.bones) return;
    const raw = R.bones, u = tr.u, sgn = lefty ? -1 : 1;
    const b = lefty ? {
      hips: raw.hips, spine: raw.spine, chest: raw.chest, head: raw.head,
      armR: raw.armL, foreR: raw.foreL, armL: raw.armR, foreL: raw.foreR,
      legR: raw.legL, shinR: raw.shinL, footR: raw.footL,
      legL: raw.legR, shinL: raw.shinR, footL: raw.footR,
    } : raw;
    // Pure local Quaternion multiplication (ZERO Euler gimbal lock or 180° arm snap at any angle!)
    const add = (bone, x = 0, y = 0, z = 0) => {
      if (!bone) return;
      _eDelta.set(x, y * sgn, z * sgn, 'XYZ');
      _qDelta.setFromEuler(_eDelta);
      bone.quaternion.multiply(_qDelta);
    };
    if (tr.kind === 'spinAir') {
      // Smooth raise & hold dominant arm cleanly above shoulder, head tilts up watching the fast-spinning disc!
      const k = Math.min(1, u / 0.18) * Math.min(1, (1 - u) / 0.18);
      const sm = k * k * (3 - 2 * k);
      add(b.armR, -1.15 * sm, 0, -0.22 * sm); add(b.foreR, -0.32 * sm, 0, 0);
      add(b.head, -0.34 * sm, -0.12 * sm, 0);
      add(b.chest, -0.05 * sm, 0.08 * sm, 0.04 * sm);
    } else if (tr.kind === 'flip') {
      // Crisp, quick coin-flip flick up & snatch!
      const flick = u < 0.22 ? Math.sin((u / 0.22) * Math.PI) : 0;
      const catchK = u > 0.78 ? Math.sin(((u - 0.78) / 0.22) * Math.PI) : 0;
      add(b.armR, (-0.78 * flick - 0.85 * catchK), 0, -0.14 * (flick + catchK));
      add(b.foreR, (-0.48 * flick - 0.32 * catchK), 0, 0);
      add(b.head, -0.50 * Math.sin(u * Math.PI), 0, 0);
    } else if (tr.kind === 'boomerang') {
      // Single continuous smooth flick & palm-out catch (zero piecewise discontinuity!)
      const env = Math.sin(u * Math.PI);
      const flick = Math.sin(Math.min(1, u / 0.35) * Math.PI) * (1 - u * 0.6);
      add(b.armR, -0.72 * env - 0.38 * flick, 0, -0.14 * env);
      add(b.chest, 0.06 * flick, -0.26 * flick + 0.10 * env, 0);
    } else if (tr.kind === 'waistOrbit') {
      const k = Math.min(1, u / 0.16) * Math.min(1, (1 - u) / 0.16);
      const sm = k * k * (3 - 2 * k), sw = Math.sin(u * Math.PI * 2);
      add(b.armL, -0.24 * sm, 0, 0.92 * sm + sw * 0.10);
      add(b.armR, -0.24 * sm, 0, -0.92 * sm + sw * 0.10);
      add(b.hips, 0, sw * 0.16, sw * 0.05);
      add(b.chest, 0, -sw * 0.20, -sw * 0.04);
      add(b.head, 0.10 * sm, Math.cos(u * Math.PI * 2) * 0.24, 0);
    } else if (tr.kind === 'bootStall') {
      // Leg extended cleanly STRAIGHT FORWARD well clear of torso -> brief toe stall -> crisp upward kick-up catch!
      const hold = u < 0.18 ? (u / 0.18) : u < 0.62 ? 1 : Math.max(0, 1 - (u - 0.62) / 0.38);
      const kick = u > 0.58 && u < 0.84 ? Math.sin(((u - 0.58) / 0.26) * Math.PI) : 0;
      const catchUp = u > 0.68 ? Math.sin(((u - 0.68) / 0.32) * Math.PI) : 0;
      add(b.legR, -1.18 * hold - 0.48 * kick, 0, -0.12 * hold);
      add(b.shinR, 0.12 * hold - 0.12 * kick, 0, 0);
      add(b.footR, -0.28 * hold - 0.35 * kick, 0, 0);
      add(b.armL, -0.12 * hold, 0, 0.72 * hold);
      add(b.armR, -0.12 * hold - 0.95 * catchUp, 0, -0.66 * hold + 0.44 * catchUp);
      add(b.chest, -0.12 * hold - 0.08 * kick, 0, -0.06 * hold);
      add(b.head, 0.42 * hold - 0.78 * catchUp, 0, 0);
    } else if (tr.kind === 'summon') {
      // Quick Summon Disc animation: hold throwing hand straight out -> crisp snap -> disc materializes in palm!
      const reach = u < 0.38 ? (u / 0.38) : u < 0.72 ? 1 : Math.max(0, 1 - (u - 0.72) / 0.28);
      const snap = u > 0.36 && u < 0.58 ? Math.sin(((u - 0.36) / 0.22) * Math.PI) : 0;
      add(b.armR, -1.12 * reach - 0.24 * snap, 0, -0.18 * reach + 0.26 * snap);
      add(b.foreR, -0.32 * reach + 0.48 * snap, 0, 0);
      add(b.chest, 0.05 * reach, -0.20 * reach + 0.12 * snap, 0);
      add(b.head, 0.08 * reach, 0.10 * reach, 0);
    }
  };
  const waiters = []; R.whenReady = (fn) => { if (R.ready) fn(R); else waiters.push(fn); };
  let ghost = false, disposed = false, A = null, auraFx = null, motion = null;
  let mats = [];
  R.materials = () => mats;
  R.setQuality = (q) => { R.quality = q; };
  R.setLod = R.setDetail = R.setSkin = () => {};
  R.gearEvent = () => {};
  R.setGhost = (on) => {
    ghost = on;
    for (const m of mats) {
      const baseOp = m.userData._baseOpacity ?? 1;
      const baseTr = m.userData._baseTransparent ?? false;
      m.transparent = on || baseTr;
      m.opacity = on ? Math.min(0.4, baseOp) : baseOp;
      m.depthWrite = !(on || baseTr);
    }
  };
  R.setTeam = async (t) => {
    R.team = t;
    if (!R.mesh || info.custom) return;
    const tex = await palette(info.id, t, kit);
    if (!disposed) { R.mesh.material.map = tex; R.mesh.material.needsUpdate = true; }
  };
  R.dispose = () => {
    disposed = true; A?.dispose(); motion?.dispose(); auraFx?.dispose?.(); auraFx = null;
    R.rig?.traverse(o => { if (o.isSkinnedMesh) o.skeleton.dispose(); });
    for (const m of mats) {
      if (m.emissiveMap && !info.custom) { m.emissiveMap.dispose(); m.emissiveMap = null; } // free per-instance neon CanvasTexture without touching shared palette cache!
      m.dispose();
    }
    root.parent?.remove(root);
  };
  const outfit = skinOf(info, kit), extras = Object.entries(info.extra || {});
  R.kit = outfit;
  if (info.custom && info.skinGlbs?.length) {
    const glbRel = info.skinGlbs[outfit] || info.skinGlbs[0];
    const native = info.motionFile && loadCustomHero(info.motionFile, info.ver || 1);
    Promise.all([loadCustomHero(glbRel, info.ver || 1), loadKayKit(), native]).then(([g, clips, nativeClips]) => {
      if (disposed) return;
      const rig = skClone(g.scene); rig.scale.setScalar(scale); holder.add(rig);
      motion = info.motion?.(rig, animationRig, nativeClips);
      const driver = motion?.driver || rig;
      bindBones(driver);
      if (motion) {
        R.hands = motion.hands;
        R.discSocket = motion.discSocket;
        R.ground = motion.ground;
        Object.assign(R.bones, motion.feet);
      }
      const seen = new Map();
      const cloneMat = (m) => {
        if (!m) return m;
        if (seen.has(m)) return seen.get(m);
        const cm = m.clone();
        cm.userData._baseOpacity = cm.opacity;
        cm.userData._baseTransparent = !!cm.transparent;
        if (cm.transparent) { cm.depthWrite = false; cm.side = THREE.FrontSide; }
        seen.set(m, cm);
        return cm;
      };
      rig.traverse((o) => {
        if (o.isMesh) {
          o.frustumCulled = false;
          o.receiveShadow = true;
          o.material = Array.isArray(o.material) ? o.material.map(cloneMat) : cloneMat(o.material);
          const isTrans = !Array.isArray(o.material) && o.material?.transparent;
          o.castShadow = !isTrans;
          if (o.isSkinnedMesh && !R.mesh) R.mesh = o;
        }
      });
      mats = [...seen.values()];
      A = createAnimator(driver, fitClips(clips, driver)); R.rig = rig;
      R.height = (motion?.height ?? heightOf(`${info.id}:${outfit}:${info.ver || 0}`, rig, A)) * scale;
      if (info.id === 'frostgolem') auraFx = attachGolemAura(rig, outfit);
      R.anim = { has: A.has, stopAll: A.stopAll, setDeath: A.setDeath, hit: A.hit, release: A.release, event: A.event, play: A.play, dispose: A.dispose };
      R.ready = true; if (ghost) R.setGhost(true); for (const fn of waiters.splice(0)) fn(R);
    }).catch((e) => { console.warn('custom hero failed', info.id, e); R.failed = true; for (const fn of waiters.splice(0)) fn(R); });
  } else {
    const spec = info.skinSpecs?.[outfit];
    const modelId = spec?.model || info.id;
    Promise.all([loadHero(modelId), loadKayKit(), palette(info.id, team, outfit), Promise.all(extras.map(([, list]) => extraTexture(list[outfit] || list[0])))]).then(([g, clips, tex, extraTex]) => {
      if (disposed) return;
      const rig = skClone(g.scene); rig.scale.setScalar(scale); holder.add(rig);
      bindBones(rig);
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0 }), own = new Map(extras.map(([name], i) => [name, new THREE.MeshStandardMaterial({ map: extraTex[i], roughness: 0.9, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.5 })]));
      const glassMat = new THREE.MeshStandardMaterial({ color: 0xe6f6ff, transparent: true, opacity: 0.24, roughness: 0.12, metalness: 0.15, depthWrite: false });
      glassMat.userData._baseOpacity = 0.24; glassMat.userData._baseTransparent = true;
      mats = [mat, ...own.values()];
      let usedGlass = false;
      const pickMat = (src) => {
        if (!src) return mat;
        if (own.has(src.name)) return own.get(src.name);
        if (/glass|lens|visor/i.test(src.name || '') || src.transparent) { usedGlass = true; return glassMat; }
        return mat;
      };
      rig.traverse((o) => {
        if (o.isMesh) {
          o.frustumCulled = false;
          const nextM = Array.isArray(o.material) ? o.material.map(pickMat) : pickMat(o.material);
          o.material = nextM;
          const isOnlyGlass = nextM === glassMat;
          o.castShadow = !isOnlyGlass; o.receiveShadow = !isOnlyGlass;
          if (o.isSkinnedMesh && !R.mesh && (nextM === mat || (Array.isArray(nextM) && nextM.includes(mat)))) R.mesh = o;
        }
      });
      if (usedGlass) mats.push(glassMat);
      A = createAnimator(rig, fitClips(clips, rig)); R.rig = rig; R.height = heightOf(modelId, rig, A) * scale;
      R.anim = { has: A.has, stopAll: A.stopAll, setDeath: A.setDeath, hit: A.hit, release: A.release, event: A.event, play: A.play, dispose: A.dispose };
      R.ready = true; if (ghost) R.setGhost(true); for (const fn of waiters.splice(0)) fn(R);
    }).catch((e) => { console.warn('hero failed', info.id, e); R.failed = true; for (const fn of waiters.splice(0)) fn(R); });
  }
  R.anim = { has: () => false, stopAll() {}, setDeath() {}, hit() {}, release() {}, event() {}, play() {}, dispose() {} };
  R.update = (dt, t, input = {}) => {
    if (!R.ready) return;
    const S = A.update(dt, input), sq = S.sq * S.sq;
    if (input.trick && !motion) applyTrickBones(input.trick, !!input.lefty);
    else if (input.holding && input.lefty && R.bones && !motion) {
      // Mirror natural throwing/carrying arm to the left hand when dominant hand = LEFT (quaternion-safe)!
      const ch = clamp(input.charge || 0, 0, 1);
      const mulQ = (bn, x, y, z) => { if (!bn) return; _eDelta.set(x, y, z, 'XYZ'); _qDelta.setFromEuler(_eDelta); bn.quaternion.multiply(_qDelta); };
      mulQ(R.bones.armR, 0.55 + ch * 0.45, 0, 0);
      mulQ(R.bones.armL, -(0.75 + ch * 0.55), 0, 0.22 + ch * 0.25);
      mulQ(R.bones.foreL, -(0.45 + ch * 0.35), 0, 0);
    }
    motion?.sync(input, S, dt);
    holder.scale.set(1 + 0.12 * sq, 1 - 0.2 * sq, 1 + 0.12 * sq); holder.rotation.x = motion ? 0 : S.lean;
    if (auraFx) auraFx.update(dt, t);
  };
  return R;
}
