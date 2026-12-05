// Clip library for the Mixamo robot: maps logical clip names onto mocap clips (assets/tripo/robo_anims.glb + robo_anims_extra.glb) or the procedural fallbacks (tripoclips3d.js), splits every
// clip into upper / lower body channels, aligns the foot phase of all locomotion cycles, mirrors clips (turn_right = mirrored turn_l) and finds the action window / wind-up / release moments
// of one-shot actions by forward-kinematics motion analysis. Everything is computed once, lazily, per clip. Names:
//   * a MOCAP name (file clip name, e.g. 'gk_catch_b') can be used directly everywhere;  * a LOGICAL name (ALIAS / DEFS key, e.g. 'run_fast', 'hover') resolves to the first existing mocap alias,
//     else the procedural clip of that name, else its FALLBACK;  * a VARIANT group (e.g. 'catch') is a list of clips of which pickVariant() chooses one at random (never the same twice in a row).
import * as THREE from 'three';
import { DEFS, buildRigInfo, Solver, bakeClip } from './tripoclips3d.js';

export const ALIAS = { // logical clip -> mocap clip names to look for (first match wins); extend / rename freely
  idle_breathe: ['idle_breathe', 'idle'], idle_ready: ['ready_idle'], walk: ['walk'], jog: ['jog'], run: ['run'], run_fast: ['sprint', 'run_fast'], run_back: ['run_back'], strafe_left: ['strafe_left'], strafe_right: ['strafe_right'],
  jump: ['jump'], jump_run: ['jump_run'], land: ['land'], land_hard: ['hard_land'], skid: ['run_stop'], roll: ['roll', 'fall_roll'], dash: ['flying'], fly: ['flying'], hover: ['hover_water'], hover_alt: ['falling_idle'], turn_left: ['turn_l'], turn_right: ['turn_r'],
  throw_soft: ['throw_soft'], throw_hard: ['throw_hard'], catch: ['receive'], stun_swing: ['kick_a'], slash: ['scissor_kick'], guard: ['gk_block_a'], whiff: ['gk_miss'], stagger: ['gk_miss'], fallen: ['fallen_idle'], getup: ['stand_up'], trip: ['trip'],
  phase: ['cast_e'], slam: ['cast_d'], aim: ['cast_c'], zap: ['cast_b'], conjure: ['cast_a'], powerup: ['charge'], juke: ['change_dir'],
  hit_light: ['hit_light'], hit_heavy: ['reaction'], death_back: ['death_back'], death_forward: ['death_forward'], defeated: ['defeated'],
  celebrate_fist: ['cheer'], cheer: ['cheer'], rally: ['rally'], victory: ['victory'], wave: ['wave_gesture', 'wave'], wave_fast: ['wave'],
  dance_c: ['dance_d'],
};
export const MIRROR = { turn_right: 'turn_l' }; // logical -> mocap clip that is mirrored left <-> right (used only when the real clip is missing)
export const FALLBACK = { // when neither mocap nor procedural exists
  idle_ready: 'idle_breathe', jog_fwd: 'jog', jog_fwd_diag_a: 'jog', jog_fwd_diag_b: 'jog', jog_strafe_l: 'strafe_left', jog_strafe_r: 'strafe_right', jog_back: 'run_back', jog_back_diag_a: 'run_back', jog_back_diag_b: 'run_back', walk_back: 'run_back',
  gk_idle_a: 'idle_ready', gk_idle_b: 'idle_ready', land_hard: 'land', fallen: 'dizzy', getup: 'land', hover_alt: 'hover', juke: 'skid', zap: 'slam', conjure: 'type',
};
// random variant groups (sport clips); every entry must be a mocap or logical name. pickVariant(group) skips names that do not exist and the previous pick.
export const VARIANTS = {
  idle_menu: ['idle_b', 'idle_breathe', 'ready_idle'], idle_gk: ['gk_idle_a', 'gk_idle_b'], hover: ['hover', 'hover_alt'], // idle_a/c/d/e (turned away, bent over, crouched) read as glitches in menus
  catch: ['receive', 'gk_catch_a', 'gk_catch_b', 'gk_catch_c', 'gk_catch_d'], catch_high: ['gk_catch_a', 'gk_catch_c', 'gk_catch_d'], catch_low: ['receive', 'gk_catch_b'],
  throw_tap: ['gk_pass', 'throw_soft', 'toss'], throw_mid: ['throw_in', 'throw_soft'], throw_far: ['gk_overhand', 'throw_hard'], pickup: ['gk_scoop', 'gk_place_a', 'gk_place_b'],
  tackle: ['tackle_a', 'tackle_b', 'tackle_c'], dodge: ['gk_sidestep_a', 'gk_sidestep_b', 'change_dir'], dive: ['gk_dive_a', 'gk_dive_b'], block: ['gk_block_a', 'gk_block_b', 'gk_block_c'],
  kick: ['kick_a', 'kick_b', 'strike_jog', 'knee_a', 'knee_b'], taunt: ['taunt', 'gk_direct_a', 'gk_direct_b'], juggle: ['stall_a', 'stall_b', 'stall_c', 'stall_d'], header: ['header_a', 'header_b'], hit: ['hit_light', 'hit_heavy', 'hit_react2'], hit_soft: ['hit_light', 'hit_react2'],
  celebrate: ['cheer', 'rally', 'victory', 'dance_a', 'dance_b', 'dance_d', 'dance_house', 'dance_salsa', 'dance_salsa2', 'dance_silly', 'dance_silly2', 'dance_swing', 'stall_a', 'stall_b', 'stall_c', 'stall_d', 'gk_direct_a', 'gk_direct_b', 'taunt', 'flex', 'celebrate_fist', 'celebrate_jump'],
  dance: ['dance_a', 'dance_b', 'dance_d', 'dance_house', 'dance_salsa', 'dance_salsa2', 'dance_silly', 'dance_silly2', 'dance_swing'],
};
export const CELEBRATE = VARIANTS.celebrate;
export const DANCES = VARIANTS.dance;

// Clip behaviour: chan 'u' upper-body only / 'f' full body; fade seconds; hold = freeze on the last frame; rnd = start at a random time (long loops)
export const META = {
  idle_breathe: { chan: 'f' }, idle_ready: { chan: 'f' }, crouch_idle: { chan: 'f', fade: 0.2 }, skid: { chan: 'f', fade: 0.06 }, hover: { chan: 'f', fade: 0.2 }, dash: { chan: 'f', fade: 0.06 }, roll: { chan: 'f', fade: 0.08 },
  jump: { chan: 'f', fade: 0.08 }, jump_run: { chan: 'f', fade: 0.08 }, land: { chan: 'f', fade: 0.06 }, land_hard: { chan: 'f', fade: 0.06 },
  throw_wind: { chan: 'u', fade: 0.1 }, throw_release: { chan: 'u', fade: 0.04 }, hold_carry: { chan: 'u', fade: 0.15 }, punch: { chan: 'u', fade: 0.05 }, stun_swing: { chan: 'f', fade: 0.06 }, guard: { chan: 'f', fade: 0.12 },
  hit_light: { chan: 'f', fade: 0.05 }, hit_heavy: { chan: 'f', fade: 0.05 }, stagger: { chan: 'f', fade: 0.06 }, dizzy: { chan: 'f', fade: 0.15 }, whiff: { chan: 'f', fade: 0.06 }, fallen: { chan: 'f', fade: 0.08 }, getup: { chan: 'f', fade: 0.08 },
  death_back: { chan: 'f', fade: 0.08, hold: true }, death_forward: { chan: 'f', fade: 0.08, hold: true }, electrocute: { chan: 'f', fade: 0.04 },
  wave: { chan: 'u', fade: 0.2 }, wave_fast: { chan: 'u', fade: 0.2 }, thumbs_up: { chan: 'u', fade: 0.15 }, clap: { chan: 'u', fade: 0.15 },
  phase: { chan: 'u', fade: 0.1 }, slam: { chan: 'u', fade: 0.08 }, aim: { chan: 'u', fade: 0.1 }, zap: { chan: 'u', fade: 0.08 }, conjure: { chan: 'u', fade: 0.1 }, juke: { chan: 'f', fade: 0.05 }, powerup: { chan: 'f', fade: 0.15 }, flex: { chan: 'f', fade: 0.2 }, point: { chan: 'u', fade: 0.15 }, taunt: { chan: 'u', fade: 0.15 }, hover_alt: { chan: 'f', fade: 0.2 },
  defeated: { chan: 'f', fade: 0.4 }, victory_idle: { chan: 'f', fade: 0.3 }, spawn: { chan: 'f', fade: 0.05 }, type: { chan: 'u', fade: 0.15 }, slash: { chan: 'f', fade: 0.05 },
};
const UPPER_RE = /^(throw|toss|gk_pass|gk_overhand|gk_scoop|gk_place|gk_catch|receive|gk_direct|wave|clap|hold|cast_)/;
const metaOf = (name) => META[name] || (UPPER_RE.test(name) ? { chan: 'u', fade: 0.08 } : /^(dance|cheer|rally|victory|stall|idle|gk_idle|ready)/.test(name) ? { chan: 'f', fade: 0.3 } : { chan: 'f', fade: 0.1 });
const RND_RE = /^(dance_a|dance_b|dance_d|dance_house|dance_swing|ready_idle|idle_b|dance_c|gk_direct|flying|hover_water|electrocute|charge|flex|taunt)/;
// mocap clips that are loops, and long one-shots that are trimmed to the action window found by motion analysis
const LOOPS = new Set(['idle_breathe', 'walk', 'jog', 'run', 'run_fast', 'run_back', 'strafe_left', 'strafe_right', 'defeated', 'victory', 'victory_idle', 'wave', 'wave_fast', 'dance_a', 'dance_b', 'dance_c', 'dance_d', 'dance_house', 'dance_salsa', 'dance_salsa2', 'dance_silly', 'dance_silly2', 'dance_swing', 'cheer', 'rally',
  'ready_idle', 'idle_ready', 'gk_idle_a', 'gk_idle_b', 'idle_a', 'idle_b', 'idle_c', 'idle_d', 'idle_e', 'fallen', 'fallen_idle', 'falling_idle', 'hover', 'stall_a', 'stall_b', 'stall_c', 'stall_d', 'gk_direct_a', 'gk_direct_b', 'taunt', 'turn_l', 'turn_left', 'turn_right',
  'jog_fwd', 'jog_fwd_diag_a', 'jog_fwd_diag_b', 'jog_strafe_l', 'jog_strafe_r', 'jog_back', 'jog_back_diag_a', 'jog_back_diag_b', 'walk_back', 'sneak_l', 'sneak_r', 'flying', 'dash', 'fly', 'hover_water', 'falling_idle', 'electrocute', 'flex', 'point', 'powerup', 'charge', 'strafe_loop_a', 'strafe_loop_b']);
export const TRIM = new Set(['throw_soft', 'throw_hard', 'toss', 'hit_light', 'hit_heavy', 'hit_react2', 'reaction', 'gk_pass', 'throw_in', 'gk_overhand', 'gk_scoop', 'gk_place_a', 'gk_place_b', 'gk_dropkick', 'receive', 'catch', 'gk_catch_a', 'gk_catch_b', 'gk_catch_c', 'gk_catch_d',
  'phase', 'slam', 'aim', 'zap', 'conjure', 'cast_a', 'cast_b', 'cast_c', 'cast_d', 'cast_e', 'juke', 'change_dir', 'turn45_r',
  'tackle_a', 'tackle_b', 'tackle_c', 'trip', 'gk_sidestep_a', 'gk_sidestep_b', 'gk_dive_a', 'gk_dive_b', 'gk_block_a', 'gk_block_b', 'gk_block_c', 'guard', 'gk_miss', 'whiff', 'stagger', 'kick_a', 'kick_b', 'kick_up', 'knee_a', 'knee_b', 'header_a', 'header_b', 'scissor_kick', 'slash', 'stun_swing', 'strike_jog', 'penalty_kick',
  'stand_up', 'getup', 'fall_roll', 'roll', 'hard_land', 'land_hard', 'run_stop', 'skid', 'transition', 'jump_up']);
const NOTRIM_LOGICAL = new Set(['guard']); // guard = a held pose: keep whole clip window but not looping
const FOOT_RE = /kick|knee|tackle|strike|penalty|scissor|trip|slash|stun_swing|header/;
export const CYCLES = ['walk', 'jog', 'run', 'run_fast', 'run_back', 'strafe_left', 'strafe_right', 'walk_back', 'jog_fwd', 'jog_fwd_diag_a', 'jog_fwd_diag_b', 'jog_strafe_l', 'jog_strafe_r', 'jog_back', 'jog_back_diag_a', 'jog_back_diag_b'];

const LOWER = /^(Hips|(Left|Right)(UpLeg|Leg|Foot|ToeBase))$/;
export const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const shortOf = (trackName) => trackName.split('.')[0].replace(/^mixamorig:?/, '');

// mocap -> strictly in place: the Hips X/Z translation is flattened to the rest column for EVERY frame (rolls, dives, tackles, jumps...), only the vertical bob is kept. The sim owns the position.
function prepMocap(clip) {
  for (const t of clip.tracks) if (/Hips\.position$/.test(t.name)) { const v = t.values; for (let i = 0; i < v.length; i += 3) { v[i] = 0; v[i + 2] = 0; } }
  return clip;
}
function splitClip(clip, name, lower) {
  const tracks = clip.tracks.filter((t) => LOWER.test(shortOf(t.name)) === lower);
  return tracks.length ? new THREE.AnimationClip(name, clip.duration, tracks) : null;
}

export function makeLibrary(scene, mocapClips) {
  const info = buildRigInfo(scene), solver = new Solver(info), lib = { info, solver, cache: new Map(), mocap: new Map(), version: 0, lastPick: {} };
  if (mocapClips) for (const c of mocapClips) lib.mocap.set(norm(c.name), c);
  const byTrack = new Map(); info.bones.forEach((b, i) => byTrack.set(b.name, i));
  const _v = new THREE.Vector3();
  // forward kinematics of a clip at time t on the source skeleton -> world position of the given bones (native units); restores the rest pose afterwards
  const fk = (clip, t, names, out) => {
    const ivs = clip._fk || (clip._fk = clip.tracks.map((tr) => ({ bi: byTrack.get(tr.name.split('.')[0]), q: tr.name.endsWith('.quaternion'), p: tr.name.endsWith('.position'), it: tr.createInterpolant() })));
    for (const iv of ivs) { if (iv.bi === undefined) continue; const b = info.bones[iv.bi]; iv.it.evaluate(t); const r = iv.it.resultBuffer; if (iv.q) b.quaternion.set(r[0], r[1], r[2], r[3]); else if (iv.p) b.position.set(r[0], r[1], r[2]); }
    scene.updateMatrixWorld(true);
    names.forEach((n, k) => { info.bones[info.index[n]].getWorldPosition(_v); out[k * 3] = _v.x; out[k * 3 + 1] = _v.y; out[k * 3 + 2] = _v.z; });
    info.bones.forEach((b, i) => { b.quaternion.copy(info.rl[i]); b.position.copy(info.rp[i]); });
    scene.updateMatrixWorld(true);
  };
  lib.fk = fk;
  const footCurve = (clip, N = 24) => { const o = new Float32Array(3), c = new Float32Array(N); for (let i = 0; i < N; i++) { fk(clip, (i / N) * clip.duration, ['LeftFoot'], o); c[i] = o[1]; } return c; };
  const alignPhase = (curve, ref) => { // phase offset (0..1) s.t. curve(phase + off) ~ ref(phase)
    const N = ref.length, mean = (a) => a.reduce((s, x) => s + x, 0) / a.length, mr = mean(ref), mc = mean(curve); let best = 0, bs = -1e9;
    for (let s = 0; s < N; s++) { let sc = 0; for (let i = 0; i < N; i++) sc += (ref[i] - mr) * (curve[(i + s) % N] - mc); if (sc > bs) { bs = sc; best = s; } }
    return best / N;
  };
  // motion analysis (30 fps FK of the end effectors): action window [tIn, tOut], peak of the hand / foot swing (tRel) and the last quiet moment before it (tWind = cocked pose)
  const analyze = (clip, foot) => {
    const N = Math.max(8, Math.round(clip.duration * 30)), names = ['LeftHand', 'RightHand', 'LeftFoot', 'RightFoot', 'Head', 'Hips'], o = new Float32Array(18), prev = new Float32Array(18), E = new Float32Array(N), Sw = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      fk(clip, (i / (N - 1)) * clip.duration, names, o);
      if (i > 0) { let e = 0, sw = 0; for (let k = 0; k < 6; k++) { const d = Math.hypot(o[k * 3] - prev[k * 3], o[k * 3 + 1] - prev[k * 3 + 1], o[k * 3 + 2] - prev[k * 3 + 2]); e += d; if (foot ? (k === 2 || k === 3) : (k === 0 || k === 1)) sw += d; } E[i] = e; Sw[i] = sw; }
      prev.set(o);
    }
    for (let i = 2; i < N - 1; i++) { E[i] = (E[i - 1] + E[i] * 2 + E[i + 1]) / 4; Sw[i] = (Sw[i - 1] + Sw[i] * 2 + Sw[i + 1]) / 4; }
    let me = 0, ms = 0, pi = 1; for (let i = 1; i < N; i++) { me = Math.max(me, E[i]); if (Sw[i] > ms) { ms = Sw[i]; pi = i; } }
    let a = 1, b = N - 1; while (a < N - 1 && E[a] < me * 0.14) a++; while (b > a && E[b] < me * 0.14) b--;
    let w = pi; while (w > 1 && Sw[w] > ms * 0.18) w--;
    const T = (i) => (i / (N - 1)) * clip.duration;
    return { tIn: Math.max(0, T(a) - 0.14), tOut: Math.min(clip.duration, T(b) + 0.22), tRel: T(pi), tWind: T(w) };
  };
  // mirror a clip left <-> right (world-space deltas relative to the rest pose are reflected through the YZ plane)
  const mirrorClip = (clip, name) => {
    const n = info.n, N = Math.max(2, Math.round(clip.duration * 30) + 1), times = new Float32Array(N), inter = new Map();
    for (const tr of clip.tracks) inter.set(tr.name, tr.createInterpolant());
    const mir = info.short.map((s) => (s.startsWith('Left') ? info.index['Right' + s.slice(4)] : s.startsWith('Right') ? info.index['Left' + s.slice(5)] : info.index[s]));
    const W = Array.from({ length: n }, () => new THREE.Quaternion()), Wm = Array.from({ length: n }, () => new THREE.Quaternion()), qv = info.bones.map(() => new Float32Array(N * 4)), hv = new Float32Array(N * 3), prev = info.bones.map(() => new THREE.Quaternion());
    const L = new THREE.Quaternion(), d = new THREE.Quaternion(), hipsName = info.bones[info.index.Hips].name;
    for (let k = 0; k < N; k++) {
      const t = (k / (N - 1)) * clip.duration; times[k] = t;
      for (let i = 0; i < n; i++) { const it = inter.get(info.bones[i].name + '.quaternion'); if (it) { it.evaluate(t); const r = it.resultBuffer; L.set(r[0], r[1], r[2], r[3]); } else L.copy(info.rl[i]); W[i].copy(info.parent[i] >= 0 ? W[info.parent[i]] : d.identity()).multiply(L); }
      for (let i = 0; i < n; i++) { d.copy(W[i]).multiply(info.rwInv[i]); d.set(d.x, -d.y, -d.z, d.w); Wm[mir[i]].copy(d).multiply(info.rw[mir[i]]); }
      for (let i = 0; i < n; i++) { const q = info.parent[i] >= 0 ? L.copy(Wm[info.parent[i]]).invert().multiply(Wm[i]) : L.copy(Wm[i]); if (k > 0 && q.dot(prev[i]) < 0) q.set(-q.x, -q.y, -q.z, -q.w); prev[i].copy(q); qv[i].set([q.x, q.y, q.z, q.w], k * 4); }
      const ph = inter.get(hipsName + '.position'); if (ph) { ph.evaluate(t); const r = ph.resultBuffer; hv.set([-r[0], r[1], r[2]], k * 3); } else hv.set([info.rp[info.index.Hips].x, info.rp[info.index.Hips].y, info.rp[info.index.Hips].z], k * 3);
    }
    const tracks = info.bones.map((b, i) => new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, qv[i]));
    tracks.push(new THREE.VectorKeyframeTrack(hipsName + '.position', times, hv));
    return new THREE.AnimationClip(name, clip.duration, tracks);
  };
  const findMocap = (name) => { for (const cand of ALIAS[name] || [name]) { const c = lib.mocap.get(norm(cand)); if (c) return c; } return null; };
  lib.get = (name) => {
    let e = lib.cache.get(name); if (e !== undefined) return e;
    let clip = null, mocap = false;
    if (!clip) { const c = findMocap(name); if (c) { clip = prepMocap(c.clone()); mocap = true; } }
    if (!clip && MIRROR[name]) { const c = lib.mocap.get(norm(MIRROR[name])); if (c) { clip = mirrorClip(prepMocap(c.clone()), name); mocap = true; } }
    const def = DEFS[name];
    if (!clip && def) clip = bakeClip(info, solver, name, def);
    if (!clip && FALLBACK[name]) { e = lib.get(FALLBACK[name]); lib.cache.set(name, e); return e; }
    if (!clip) { lib.cache.set(name, null); return null; }
    const meta = metaOf(name), isLoop = mocap ? (LOOPS.has(name) || LOOPS.has(MIRROR[name]) ? true : !!(def && def.loop && !TRIM.has(name))) : def.loop;
    const trim = mocap && !isLoop && (TRIM.has(name) || TRIM.has(norm(name))) && !(NOTRIM_LOGICAL.has(name) && false);
    const srcName = mocap ? (ALIAS[name] || [name]).find((c) => lib.mocap.has(norm(c))) || MIRROR[name] || name : name;
    e = { name, clip, up: splitClip(clip, name + '#u', false), lo: splitClip(clip, name + '#l', true), dur: clip.duration, loop: !!isLoop, chan: meta.chan, fade: meta.fade ?? 0.12, hold: !!meta.hold, mocap, phase: 0, rnd: RND_RE.test(srcName) && isLoop && name !== 'dash', tIn: 0, tOut: clip.duration, tWind: 0, tRel: 0, trimmed: false };
    lib.cache.set(name, e);
    if (CYCLES.includes(name) && name !== 'run') { // foot phase alignment against the run cycle
      if (!lib._ref) { const rc = lib.get('run'); lib._ref = rc ? footCurve(rc.clip) : null; }
      if (lib._ref) e.phase = alignPhase(footCurve(clip), lib._ref);
    }
    if (trim || (mocap && (name === 'throw_soft' || name === 'throw_hard'))) { Object.assign(e, analyze(clip, FOOT_RE.test(srcName))); e.trimmed = trim; }
    return e;
  };
  lib.addMocap = (clips) => { for (const c of clips) lib.mocap.set(norm(c.name), c); lib.cache.clear(); lib._ref = null; lib.version++; };
  lib.has = (name) => !!(DEFS[name] || MIRROR[name] && lib.mocap.has(norm(MIRROR[name])) || (ALIAS[name] || [name]).some((n) => lib.mocap.has(norm(n))) || (FALLBACK[name] && lib.has(FALLBACK[name])));
  lib.pickVariant = (group, avoid) => {
    const pool = (VARIANTS[group] || [group]).filter((n) => lib.has(n)); if (!pool.length) return null;
    const last = lib.lastPick[group]; const cand = pool.length > 1 ? pool.filter((n) => n !== last && n !== avoid) : pool, pick = cand[(Math.random() * cand.length) | 0]; lib.lastPick[group] = pick; return pick;
  };
  lib.clipNames = () => [...new Set([...Object.keys(DEFS), ...Object.keys(ALIAS), ...[...lib.mocap.values()].map((c) => c.name)])].filter((n) => lib.has(n));
  return lib;
}
