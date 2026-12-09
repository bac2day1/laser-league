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
let animsP = null;
export const loadKayKit = () => (animsP ||= loader.loadAsync(BASE + 'anims.glb').then((g) => {
  const clips = new Map();
  for (const c of g.animations) { c.tracks = c.tracks.filter((t) => !/^root\.position/.test(t.name)); clips.set(c.name, c); } // the sim moves the character, never the clip
  return clips;
}));
const heroCache = new Map();
const loadHero = (id) => { let p = heroCache.get(id); if (!p) heroCache.set(id, p = loader.loadAsync(`${BASE}c/${id}.glb`)); return p; };

const rgb2hsv = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, mx ? d / mx : 0, mx]; };
const hsv2rgb = (h, s, v) => { h = ((h % 360) + 360) % 360; const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c, k = Math.floor(h / 60), t = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][k]; return [(t[0] + m) * 255, (t[1] + m) * 255, (t[2] + m) * 255]; };
const imageCache = new Map(), palCache = new Map();
const loadImage = (file) => { let p = imageCache.get(file); if (!p) imageCache.set(file, p = new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = `${BASE}p/${file}.png`; })); return p; };

// Palette texture for (hero, team, kit). The palette is an 8x8 grid of tiles; the tiles that carry the costume colour (hero.teams[kit]) take the team hue.
// team -1 keeps the outfit's own colours (the locker shows an outfit exactly as the artist painted it).
export const skinCount = (id) => heroById.get(id)?.skins || 1;
const skinOf = (hero, kit) => Math.min(Math.max(0, kit | 0), (hero.skins || 1) - 1);
export function palette(id, team, kit = 0) {
  const hero = heroById.get(id); kit = skinOf(hero, kit); const key = `${id}|${team}|${kit}`; let p = palCache.get(key);
  if (!p) palCache.set(key, p = loadImage(kit ? `${id}_${kit}` : id).then((im) => {
    const S = im.width, T = S / 8, cv = document.createElement('canvas'); cv.width = cv.height = S; const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0);
    const tiles = hero.teams?.[kit] || hero.team, teamTiles = new Set(tiles);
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
    if (alive && !want && i.dance && clips.has(i.dance)) { want = i.dance; rate = i.danceRate || 1; } // victory dances: any full-body clip, looped
    if (alive && !want && i.stunned) { want = 'Hit_B'; rate = 0.55; }
    if (alive && !want && i.dashing) { want = Math.abs(lat) > Math.abs(fwd) ? (lat > 0 ? 'Dodge_Left' : 'Dodge_Right') : fwd < -0.3 ? 'Dodge_Backward' : 'Dodge_Forward'; rate = 1.6; loop = false; }
    if (alive && !want && i.jetting) want = 'Jump_Idle';
    if (alive && !want && i.celebrate) want = 'Cheering';
    if (alive && !want && i.lose) want = 'Idle_B';
    if (want !== S.fullName) { S.fullName = want; S.fullT = 0; }
    if (want) S.fullT += dt * rate;
    let F = 0;
    for (const [n, b] of base) {
      if (!FULL.includes(n)) continue;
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
    for (const n of FULL) { const b = L.get(n); if (b) b.a.setEffectiveWeight(b.w / Math.max(1, F)); }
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

// The roster's h is a build-time estimate that is far off for a few heroes (Paladin, Superhero, Skeleton Rogue read 3.3+ but stand about 2.3 tall), so the standing height is measured once per hero from the real posed mesh.
const heightCache = new Map(), _box = new THREE.Box3(), _size = new THREE.Vector3();
function heightOf(id, rig, A) {
  let h = heightCache.get(id);
  if (!h) { A.update(0, { alive: true }); rig.updateWorldMatrix(true, true); h = _box.setFromObject(rig).getSize(_size).y / rig.scale.y; if (!(h > 0.5)) h = heroById.get(id).h; heightCache.set(id, h); }
  return h;
}

// ---------------------------------------------------------------- hero
export function createHero({ hero, team = 0, kit = 0, scale = 5.4 } = {}) {
  const info = typeof hero === 'string' ? heroById.get(hero) : hero, root = new THREE.Group(), holder = new THREE.Group(); root.add(holder);
  const R = { root, holder, hero: info, team, quality: 1, ready: false, hands: { l: null, r: null }, mesh: null, anim: null, uniforms: {} };
  const waiters = []; R.whenReady = (fn) => { if (R.ready) fn(R); else waiters.push(fn); };
  let ghost = false, disposed = false, A = null;
  let mats = [];
  R.materials = () => mats;
  R.setQuality = (q) => { R.quality = q; };
  R.setLod = R.setDetail = R.setSkin = () => {};
  R.gearEvent = () => {};
  R.setGhost = (on) => { ghost = on; for (const m of mats) { m.transparent = on; m.opacity = on ? 0.4 : 1; m.depthWrite = !on; } };
  R.setTeam = async (t) => { R.team = t; if (!R.mesh) return; const tex = await palette(info.id, t, kit); if (!disposed) { R.mesh.material.map = tex; R.mesh.material.needsUpdate = true; } };
  R.dispose = () => {
    disposed = true; A?.dispose();
    for (const m of mats) {
      if (m.emissiveMap) { m.emissiveMap.dispose(); m.emissiveMap = null; } // free per-instance neon CanvasTexture without touching shared palette cache!
      m.dispose();
    }
    root.parent?.remove(root);
  };
  const outfit = skinOf(info, kit), extras = Object.entries(info.extra || {});
  R.kit = outfit;
  Promise.all([loadHero(info.id), loadKayKit(), palette(info.id, team, outfit), Promise.all(extras.map(([, list]) => extraTexture(list[outfit])))]).then(([g, clips, tex, extraTex]) => {
    if (disposed) return;
    const rig = skClone(g.scene); rig.scale.setScalar(scale); holder.add(rig);
    rig.traverse((o) => { if (o.isBone) { if (/^handslot.?r$/i.test(o.name)) R.hands.r = o; else if (/^handslot.?l$/i.test(o.name)) R.hands.l = o; } });
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0 }), own = new Map(extras.map(([name], i) => [name, new THREE.MeshStandardMaterial({ map: extraTex[i], roughness: 0.9, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.5 })]));
    mats = [mat, ...own.values()];
    rig.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; o.material = own.get(o.material.name) || mat; if (o.isSkinnedMesh && o.material === mat) R.mesh = o; } }); // each part wears its own texture; bone-parented props share the palette
    A = createAnimator(rig, fitClips(clips, rig)); R.rig = rig; R.height = heightOf(info.id, rig, A) * scale;
    R.anim = { has: A.has, stopAll: A.stopAll, setDeath: A.setDeath, hit: A.hit, release: A.release, event: A.event, play: A.play, dispose: A.dispose };
    R.ready = true; if (ghost) R.setGhost(true); for (const fn of waiters.splice(0)) fn(R);
  }).catch((e) => { console.warn('hero failed', info.id, e); R.failed = true; for (const fn of waiters.splice(0)) fn(R); });
  R.anim = { has: () => false, stopAll() {}, setDeath() {}, hit() {}, release() {}, event() {}, play() {}, dispose() {} };
  R.update = (dt, t, input = {}) => {
    if (!R.ready) return;
    const S = A.update(dt, input), sq = S.sq * S.sq;
    holder.scale.set(1 + 0.12 * sq, 1 - 0.2 * sq, 1 + 0.12 * sq); holder.rotation.x = S.lean;
  };
  return R;
}
