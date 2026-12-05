// Layered animation controller for the Mixamo-rigged robot (disc-sport flavour).
//
// Clips: mocap from assets/tripo/robo_anims.glb (+ robo_anims_extra.glb, loaded lazily) matched through ALIAS / VARIANTS in tripolib3d.js, with procedural fallbacks (tripoclips3d.js) for what
// the mocap set lacks (dash, abilities, electrocute, ...). Every clip is split into an UPPER (spine/neck/head/arms/fingers) and a LOWER (hips/legs/feet) channel.
// Blending: each clip slot has a weight following its target with a critically damped spring; per channel the weights resolve in three tiers so the pose never dips to the T-pose:
//     tier 2  one-shots / emotes started with play()   (hits, throws, catches, tackles, celebrations)   take what they need first,
//     tier 1  state overlays chosen from the input     (dash, hover, dizzy, fallen, hold, abilities, death) fill the rest,
//     tier 0  locomotion                                (stance idles, 8-direction jog set + walk / run / sprint) gets what is left.
// Slot clock: this controller drives every action time itself (timeScale 0): locomotion cycles share ONE foot phase that advances with ground speed (foot lock), wind-ups are scrubbed by the
// charge, one-shots advance at their own rate inside their motion-analysed action window. Procedural layers are added on top of the mixer output (rest-axis rotations): lean into
// acceleration + turning, hips counter-roll, head look-at toward the aim, hit wobble spring, hover tilt, antenna sway + blink (shader uniforms), per-clip arm clearance for the big head.
//
// INPUT (any subset; missing fields are 0/false):
//   vx, vy   world velocity on the ground plane (vx -> +X, vy -> +Z); face = heading in radians (forward = (sin face, cos face), left = (cos face, -sin face)); speed (optional world speed)
//   speed01  ground speed / base run speed (1 = full run; jets / haste go above 1);   aim = aim angle (same convention as face) -> head look-at
//   stance   'ready' (default: sport ready-stance idle) | 'gk' (crease defender) | 'menu' (random lobby idles) | 'plain' (relaxed breathing)
//   dashing, jetting, stunned (dizzy after a hit), knocked (on the ground: falls, lies, stands up when it ends), electrocuted (beam shock loop), winding (kick wind-up), charge (0..1 throw charge: scrubs the wind-up pose),
//   holding (carries the disc), alive, onGround (default true), ability 'smash'|'ghost'|'shock'|'snipe'|'thief'|'blade'|null (rising edge: tackle / cast_e / cast_d / cast_c / scissor kick; thief types while active),
//   celebrate = true | clipName (random dance / cheer while true)
// API fx hooks (read every frame): anim.state.dash01 (0..1 dash pose weight) and anim.state.dashYaw (dash direction relative to facing) -> spawn motion lines along the dash while dash01 > 0.5
// API: play(name | variantGroup, { from, until, timeScale, fade, hold, keep, layer }) -> slot  (variant groups: catch, catch_high, catch_low, throw_tap, throw_mid, throw_far, pickup, tackle, dodge, dive,
//      block, kick, taunt, juggle, header, hit, celebrate, dance, hover, idle_menu, idle_gk)  | event('whiff'|'catch'|'tackle'|'dodge'|'dive'|'block'|'trip'|'roll'|'juke'|'cast'|'conjure'|'powerup'|'flex'|'point'|'taunt', opts)
//      stop(name) | stopAll() | hit(power 0..1, dx, dz) | kick(dx, dz, power) | celebrate(name?) | has(name) | setDeath(name)
import * as THREE from 'three';
import { CELEBRATE, CYCLES, VARIANTS } from './tripolib3d.js';

const D = Math.PI / 180;
// extra arm-away (shoulder abduction, degrees) per clip: mocap arm poses clip into the wide chibi torso / head. Tuned by contact sheets.
export const ARM_AWAY = { idle_breathe: 4, walk: 6, jog: 8, run: 10, run_fast: 12, run_back: 8, strafe_left: 8, strafe_right: 8, jog_fwd: 6, jog_fwd_diag_a: 6, jog_fwd_diag_b: 6, jog_strafe_l: 6, jog_strafe_r: 6, jog_back: 6, jog_back_diag_a: 6, jog_back_diag_b: 6, ready_idle: 4 };
// speed01 at which each locomotion clip plays at its native cadence (the foot phase advances faster / slower in proportion)
const NATIVE = { walk: 0.2, walk_back: 0.2, jog: 0.42, run: 0.72, run_fast: 1.0, run_back: 0.45, strafe_left: 0.42, strafe_right: 0.42 };
const KNOT_SPEED = [0.18, 0.4, 0.75, 1.0];
const KNOT_CLIP = ['walk', 'jog_fwd', 'run', 'run_fast'];

const wrapPi = (a) => { a %= 2 * Math.PI; return a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a; };
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const pos = (x) => (x > 0 ? x : 0);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const _a = new THREE.Quaternion(), _b = new THREE.Quaternion(), _e = new THREE.Euler(), _fv = new THREE.Vector3();
function smoothDamp(cur, target, vel, i, smooth, dt) { // critically damped spring (Unity SmoothDamp)
  const om = 2 / Math.max(1e-4, smooth), x = om * dt, ex = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), ch = cur - target, tmp = (vel[i] + om * ch) * dt;
  vel[i] = (vel[i] - om * tmp) * ex; return target + (ch + tmp) * ex;
}
// direction wheel: index 0 forward, +1 forward-left, 2 left, 3 back-left, 4 back, 5 back-right, 6 right, 7 forward-right
const WD = new Float32Array(8);
const WHEEL = ['jog_fwd', 'jog_fwd_diag_b', 'jog_strafe_l', 'jog_back_diag_b', 'jog_back', 'jog_back_diag_a', 'jog_strafe_r', 'jog_fwd_diag_a'];

class Slot {
  constructor(name, entry, mixer, root, tier) {
    this.name = name; this.e = entry; this.w = 0; this.v = 0; this.want = 0; this.prevWant = 0; this.manual = 0; this.tier = tier; this.time = 0; this.rate = 1; this.scrub = -1; this.until = -1; this.hold = entry.hold; this.fade = entry.fade;
    this.uw = 0; this.lw = 0; this.cyc = CYCLES.includes(name);
    const mk = (clip) => { if (!clip) return null; const a = mixer.clipAction(clip, root); a.setLoop(THREE.LoopRepeat, Infinity); a.timeScale = 0; a.enabled = true; a.setEffectiveWeight(0); a.play(); return a; };
    this.up = mk(entry.up); this.lo = entry.chan === 'u' ? null : mk(entry.lo);
  }
}

export function createAnimator(lib, rig, uniforms, opts = {}) {
  const info = lib.info, mixer = new THREE.AnimationMixer(rig), idx = info.index;
  const maxSpeed = opts.maxSpeed || 60, slots = new Map(), miss = new Set(), active = [], baseS = rig.scale.x;
  const S = {
    phase: Math.random(), prevVx: 0, prevVz: 0, ax: 0, az: 0, yawRate: 0, init: false, sp: 0, prevFace: 0, idleName: null, idleT: 0, stance: '', t: 0, ver: lib.version,
    blinkT: 2 + Math.random() * 3, blinkP: -1, emote: 1, hurtT: 0, floorReq: 0, floorLift: 0, prevWinding: false, prevCharge: 0, prevStunned: false, prevKnocked: false, prevHolding: false, prevAbility: null, airT: 0, wobble: [0, 0, 0, 0], wobV: [0, 0, 0, 0], windT: 0,
    head: 0, lean: 0, roll: 0, tilt: 0, tiltR: 0, antX: 0, antZ: 0, antVX: 0, antVZ: 0, deathName: 'death_back', celeb: null, windClip: null, kickClip: null,
  };
  const vel = new Float32Array(8);
  const slotOf = (name, tier = 1) => {
    let s = slots.get(name); if (s) return s;
    if (miss.has(name)) return null;
    const e = lib.get(name); if (!e) { miss.add(name); return null; }
    if (e.name !== name) { s = slotOf(e.name, tier); if (s) slots.set(name, s); return s; } // fallback entry: share the slot of the clip that really plays
    s = new Slot(name, e, mixer, rig, tier); slots.set(name, s); active.push(s); return s;
  };
  const refresh = () => { // extra clips arrived: procedural stand-ins are rebuilt from the mocap on next use
    S.ver = lib.version; miss.clear();
    for (const [n, s] of [...slots]) if (!s.e.mocap || s.name !== n) { slots.delete(n); const i = active.indexOf(s); if (i >= 0) { active.splice(i, 1); for (const a of [s.up, s.lo]) if (a) { a.stop(); mixer.uncacheAction(a.getClip(), rig); } } }
  };
  const addRot = (name, x, y, z) => { // bone.quaternion *= rwInv * E * rw : euler (YXZ) about the bone's rest-aligned axes
    const i = idx[name]; if (i === undefined || (x === 0 && y === 0 && z === 0)) return;
    _a.setFromEuler(_e.set(x * D, y * D, z * D, 'YXZ')); _b.copy(info.rwInv[i]).multiply(_a).multiply(info.rw[i]); info.bones[i].quaternion.multiply(_b);
  };
  const api = { lib, mixer, state: S, slots };
  const resetSlot = (s, from = 0) => { s.time = from; s.v = 0; };
  const resolve = (name) => (VARIANTS[name] ? lib.pickVariant(name) || name : name);

  // ---- one-shots / emotes (tier 2). Trimmed mocap actions default to their action window [tIn, tOut]; until: stop at this clip time; hold: keep the last pose until stop()
  api.play = (name, o = {}) => {
    const s = slotOf(o.exact ? name : resolve(name), 2); if (!s) return null;
    const e = s.e;
    if (!e.loop && !o.keep) for (const t of active) if (t !== s && t.manual && !t.e.loop && t.tier === 2) t.manual = 0; // a new one-shot replaces the previous one
    if (e.loop && !o.keep && !o.layer) for (const t of active) if (t !== s && t.manual && t.e.loop && t.tier === 2) t.manual = 0;
    s.tier = 2; s.manual = 1; s.rate = o.timeScale ?? 1; s.fade = o.fade ?? e.fade; s.hold = o.hold ?? e.hold; s.scrub = -1;
    s.until = o.until ?? (e.trimmed ? e.tOut : -1);
    resetSlot(s, o.from ?? (e.trimmed ? e.tIn : e.rnd ? Math.random() * e.dur : 0)); return s;
  };
  api.stop = (name) => { const s = slots.get(name); if (s) { s.manual = 0; s.scrub = -1; } };
  api.stopAll = () => { for (const s of active) { s.manual = 0; s.scrub = -1; } S.celeb = null; };
  api.has = (name) => lib.has(name);
  api.kick = (dx, dz, power = 1) => { S.wobV[0] += -dz * 220 * power; S.wobV[1] += dx * 200 * power; S.wobV[2] += dx * 120 * power; S.wobV[3] += -dz * 90 * power; };
  api.hit = (power = 0.5, dx = 0, dz = 0) => { S.hurtT = 0.9; api.kick(dx, dz, 0.5 + power); api.play(power > 0.55 ? 'hit_heavy' : 'hit_soft', { fade: 0.05 }); };
  api.setDeath = (name, rate = 1) => { S.deathName = name; S.deathRate = rate; };
  api.release = (speedLevel) => { // throw released by the game (event): plays the matching throw unless the charge edge already did; speedLevel 0 tap, 1 mid, 2 hard
    if (S.t - (S.lastRel ?? -9) < 0.35) return; S.lastRel = S.t;
    const nm = speedLevel <= 0 ? lib.pickVariant('throw_tap') : speedLevel === 1 ? lib.pickVariant('throw_mid') : (S.windClip || lib.pickVariant('throw_far')); if (nm) releaseAt(nm);
  };
  api.celebrate = (name) => { const pick = name || lib.pickVariant('celebrate', S.celeb); if (!pick) return null; S.celeb = pick; api.play(pick, { exact: true, fade: 0.3 }); return pick; };
  // named gameplay events -> a random variant of the matching group
  const EVENTS = { whiff: 'whiff', catch: 'catch', catch_high: 'catch_high', catch_low: 'catch_low', tackle: 'tackle', dodge: 'dodge', dive: 'dive', block: 'block', trip: 'trip', roll: 'roll', taunt: 'taunt', pickup: 'pickup', header: 'header', juggle: 'juggle', kick: 'kick', land: 'land_hard',
    juke: 'juke', cast: 'zap', conjure: 'conjure', powerup: 'powerup', flex: 'flex', point: 'point', victory: 'victory_idle' };
  api.event = (name, o = {}) => (name === 'dive' && o.dir && lib.has('gk_dive_a') ? api.play(o.dir > 0 ? 'gk_dive_a' : 'gk_dive_b', { exact: true, ...o }) : api.play(EVENTS[name] || name, o)); // dive_a goes to the robot's left (+x), dive_b to the right

  const tierSum = (t, ch) => { let s = 0; for (let i = 0; i < active.length; i++) { const a = active[i]; if (a.tier === t && (ch === 0 ? a.up : a.lo)) s += a.w; } return s; };
  const wantTier = (name, v = 1, tier = 1) => { const s = slotOf(name, tier); if (s) { s.want += v; if (tier === 1 && !s.manual && s.tier !== 1) s.tier = 1; } return s; };
  const windPose = (s, k) => { if (!s) return; const e = s.e; s.scrub = e.mocap && e.trimmed ? e.tIn + (e.tWind - e.tIn) * k : 0.36 * e.dur * k; };
  const releaseAt = (name, fastest = 0.14) => { const s = slotOf(name, 2); if (!s) return; const e = s.e; if (e.mocap && e.trimmed) api.play(name, { exact: true, from: Math.max(0, e.tWind - 0.03), timeScale: clamp((e.tRel - e.tWind) / fastest, 1, 8), fade: 0.05 }); else api.play(name, { exact: true, from: 0.36 * e.dur, fade: 0.04 }); };

  api.update = (dt, t, inp) => {
    dt = Math.min(dt, 0.05); S.t += dt;
    if (lib.version !== S.ver) refresh();
    const alive = inp.alive !== false, vx = inp.vx || 0, vz = inp.vy || 0, face = inp.face || 0, sin = Math.sin(face), cos = Math.cos(face);
    const speedW = inp.speed ?? Math.hypot(vx, vz), sp01 = Math.min(1.8, inp.speed01 ?? speedW / maxSpeed);
    const fwd = vx * sin + vz * cos, left = vx * cos - vz * sin;
    if (!S.init) { S.prevVx = vx; S.prevVz = vz; S.prevFace = face; S.init = true; }
    const ax = (vx - S.prevVx) / Math.max(dt, 1e-3), az = (vz - S.prevVz) / Math.max(dt, 1e-3); S.prevVx = vx; S.prevVz = vz;
    const k = Math.min(1, dt * 8); S.ax += (ax - S.ax) * k; S.az += (az - S.az) * k;
    const accF = (S.ax * sin + S.az * cos) / (maxSpeed * 6), accL = (S.ax * cos - S.az * sin) / (maxSpeed * 6);
    const yr = wrapPi(face - S.prevFace) / Math.max(dt, 1e-3); S.prevFace = face; S.yawRate += (yr - S.yawRate) * k;
    const onGround = inp.onGround !== false, stance = inp.stance || 'ready';
    for (const s of active) { s.prevWant = s.want; s.want = 0; }

    // ---- state -> wants
    let sm = 0;
    if (!alive) { const s = wantTier(S.deathName); if (s) s.rate = S.deathRate || 1; }
    else {
      const stunned = !!inp.stunned, knocked = !!inp.knocked, dashing = !!inp.dashing, jetting = !!inp.jetting && !dashing, busy = stunned || knocked || dashing || jetting;
      if (knocked) wantTier(lib.has('fallen') ? 'fallen' : 'dizzy');
      else if (S.prevKnocked) api.play('getup', { fade: 0.08, timeScale: 1.6 });
      if (!knocked) {
        if (inp.electrocuted) wantTier('electrocute');
        else if (stunned) { wantTier('dizzy'); if (!S.prevStunned) api.hit(0.9, 0, -0.3); } else if (dashing) wantTier('dash');
        else if (jetting) { // sustained hover pose (water-tread / falling), leaning into the superhero 'flying' pose as speed rises
          if (!S.prevJet) S.hoverClip = lib.pickVariant('hover') || 'hover';
          const fl = smoothstep(0.25, 1.3, sp01) * 0.6; wantTier(S.hoverClip || 'hover', 1 - fl); if (fl > 0.01) wantTier('fly', fl);
        }
        else if (!onGround && S.airT > 0.12) wantTier(sp01 > 0.35 ? 'jump_run' : 'jump');
        if (S.prevDash && !dashing && !stunned) api.play(S.dashT > 0.12 && Math.random() < 0.7 ? 'roll' : 'land', { timeScale: 1.6, fade: 0.06 }); // snap back with a roll / land recovery
      }
      S.prevStunned = stunned; S.prevKnocked = knocked; S.prevJet = jetting; S.prevDash = dashing; S.dashT = dashing ? S.dashT + dt : 0;
      // abilities: a cast / tackle / scissor kick on the rising edge, typing is held while active
      if (inp.ability !== S.prevAbility && inp.ability && !busy) { const ab = { smash: 'tackle', blade: 'slash', ghost: 'phase', shock: 'slam', snipe: 'aim' }[inp.ability]; if (ab) api.play(ab); }
      if (inp.ability === 'thief' && !busy) wantTier('type');
      S.prevAbility = inp.ability || null;
      if (!busy) {
        const charging = inp.charge > 0.02;
        if (inp.holding && !S.prevHolding && !charging) api.play('pickup');
        if (inp.holding && !charging) wantTier('hold_carry');
        if (charging) { if (!S.windClip || S.prevCharge <= 0.02) S.windClip = lib.pickVariant('throw_far') || 'throw_wind'; const s = wantTier(S.windClip); if (s) windPose(s, Math.min(1, inp.charge)); } else if (S.windClip) { const s = slots.get(S.windClip); if (s) s.scrub = -1; }
        if (S.prevCharge > 0.02 && !charging) { // release: tap = soft pass, mid = two-handed, full = the clip the wind-up showed
          const c = S.prevCharge; S.lastRel = S.t; releaseAt(c < 0.28 ? lib.pickVariant('throw_tap') || 'throw_soft' : c < 0.62 ? lib.pickVariant('throw_mid') || 'throw_soft' : S.windClip || 'throw_hard'); S.windClip = null;
        }
        if (inp.winding) { if (!S.kickClip || !S.prevWinding) S.kickClip = lib.pickVariant('kick') || 'stun_swing'; S.windT = Math.min(1, S.windT + dt / 0.32); const s = wantTier(S.kickClip); windPose(s, S.windT); }
        else { S.windT = 0; if (S.kickClip) { const s = slots.get(S.kickClip); if (s) s.scrub = -1; } if (S.prevWinding && S.kickClip) { releaseAt(S.kickClip, 0.1); S.kickClip = null; } }
      }
      S.prevHolding = !!inp.holding;
      if (inp.celebrate && !S.celeb && !busy) api.celebrate(typeof inp.celebrate === 'string' ? inp.celebrate : undefined);
      if (!inp.celebrate && S.celeb) { api.stop(S.celeb); S.celeb = null; }
      if (inp.lose && !busy && !inp.celebrate) wantTier('defeated');
      // ---- locomotion: 8-direction jog wheel + walk / run / sprint for the forward speed range
      sm = smoothstep(0.03, 0.12, sp01) * (knocked ? 0 : 1);
      const ang = Math.atan2(left, fwd), u = (((ang / (Math.PI / 4)) % 8) + 8) % 8, i0 = Math.floor(u), fr = u - i0, i1 = (i0 + 1) % 8;
      const wd = WD; wd.fill(0); wd[i0] = 1 - fr; wd[i1] += fr;
      const hs = smoothstep(0.5, 0.78, sp01); // the forward diagonals hand over to the run / sprint clips at speed
      const w0 = sp01 <= KNOT_SPEED[0] ? 1 : pos(1 - (sp01 - KNOT_SPEED[0]) / (KNOT_SPEED[1] - KNOT_SPEED[0]));
      const w1 = sp01 <= KNOT_SPEED[0] ? 0 : sp01 < KNOT_SPEED[1] ? (sp01 - KNOT_SPEED[0]) / (KNOT_SPEED[1] - KNOT_SPEED[0]) : pos(1 - (sp01 - KNOT_SPEED[1]) / (KNOT_SPEED[2] - KNOT_SPEED[1]));
      const w2 = sp01 < KNOT_SPEED[1] ? 0 : sp01 < KNOT_SPEED[2] ? (sp01 - KNOT_SPEED[1]) / (KNOT_SPEED[2] - KNOT_SPEED[1]) : pos(1 - (sp01 - KNOT_SPEED[2]) / (KNOT_SPEED[3] - KNOT_SPEED[2]));
      const w3 = sp01 < KNOT_SPEED[2] ? 0 : sp01 < KNOT_SPEED[3] ? (sp01 - KNOT_SPEED[2]) / (KNOT_SPEED[3] - KNOT_SPEED[2]) : 1;
      for (let d = 0; d < 8; d++) {
        const w = wd[d] * sm; if (w <= 0) continue;
        if (d === 0) { wantTier('walk', w * w0, 0); wantTier('jog_fwd', w * w1, 0); wantTier('run', w * w2, 0); wantTier('run_fast', w * w3, 0); }
        else if (d >= 3 && d <= 5) { wantTier('walk_back', w * w0, 0); wantTier(WHEEL[d], w * (1 - w0), 0); } // slow backpedal uses the walk-back clip
        else wantTier(WHEEL[d], w * (d === 1 || d === 7 ? 1 - 0.55 * hs : 1), 0);
      }
      if (hs > 0 && sm > 0) { const rf = (wd[1] + wd[7]) * 0.55 * hs * sm; wantTier('run', rf * (1 - w3), 0); wantTier('run_fast', rf * w3, 0); }
      // turn in place
      const turnW = Math.min(0.9, pos(Math.abs(S.yawRate) - 1.2) / 5) * (1 - sm) * (knocked ? 0 : 1);
      if (turnW > 0.02) wantTier(S.yawRate > 0 ? 'turn_left' : 'turn_right', turnW, 0);
      // stance idle
      if (S.stance !== stance || !S.idleName) { S.stance = stance; S.idleName = null; S.idleT = 0; }
      S.idleT -= dt * (sm < 0.05 ? 1 : 0);
      if (S.idleT <= 0 || !S.idleName) {
        const prevIdle = S.idleName; S.idleT = stance === 'menu' ? 4 + Math.random() * 4 : 6 + Math.random() * 6;
        S.idleName = stance === 'gk' ? lib.pickVariant('idle_gk', prevIdle) : stance === 'menu' ? lib.pickVariant('idle_menu', prevIdle) : stance === 'plain' ? 'idle_breathe' : (lib.has('idle_ready') ? 'idle_ready' : 'idle_breathe');
        if (!S.idleName) S.idleName = 'idle_breathe';
      }
      if (!knocked) wantTier(S.idleName, (1 - sm) * (1 - turnW * 0.8), 0);
      // foot phase rate (cycles / s): proportional to speed relative to the native speed of each blended clip
      let hz = 0, ws = 0;
      for (const s of active) if (s.tier === 0 && s.cyc && s.want > 0) { const nat = NATIVE[s.name] ?? 0.42; hz += s.want * clamp(sp01 / nat, 0.45, 1.7) / s.e.dur; ws += s.want; }
      if (ws > 0) S.phase = (S.phase + (hz / ws) * dt) % 1;
      if (S.sp > 0.6 && sp01 < S.sp - 0.015 && accF < -0.6 && !slots.get('skid')?.manual) api.play('skid', { fade: 0.06 }); // hard braking from a sprint
    }
    S.sp += (sp01 - S.sp) * Math.min(1, dt * 6);
    if (!onGround) S.airT += dt; else { if (S.airT > 0.2 && alive) api.play(S.airT > 0.7 ? 'land_hard' : 'land'); S.airT = 0; }
    S.prevWinding = !!inp.winding; S.prevCharge = inp.charge || 0;

    // ---- slot clocks + weights
    for (const s of active) {
      if (!(s.want > 0 || s.manual > 0 || s.w > 0.002)) continue;
      const e = s.e;
      if (s.want > 0 && s.prevWant === 0 && s.w < 0.05 && !s.manual && !(s.cyc && s.tier === 0)) resetSlot(s, e.trimmed ? e.tIn : e.rnd ? Math.random() * e.dur : 0); // overlays (re)start from their first frame
      if (s.cyc && s.tier === 0) s.time = ((S.phase + e.phase) % 1) * e.dur;
      else if (s.scrub >= 0) s.time = s.scrub;
      else { s.time += dt * s.rate; if (e.loop) s.time %= e.dur; else if (s.time >= e.dur) s.time = e.dur - 1e-3; }
      if (s.manual && s.until >= 0 && s.time >= s.until) s.manual = 0;
      else if (s.manual && !e.loop && !s.hold && s.time >= e.dur - 0.01) s.manual = 0;
      if (s.want > 0 && !s.manual && e.trimmed && !e.loop && s.time >= e.tOut) s.time = e.tOut; // wanted trimmed action holds its end pose
      const target = s.manual ? 1 : clamp(s.want, 0, 1);
      const om = 2 / Math.max(0.02, s.fade * (s.tier === 0 ? 0.6 : 0.5)), x = om * dt, ex = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), ch = s.w - target, tmp = (s.v + om * ch) * dt;
      s.v = (s.v - om * tmp) * ex; const w = clamp(target + (ch + tmp) * ex, 0, 1); s.w = w < 0.002 && target === 0 ? 0 : w;
      if (s.w === 0 && s.manual === 0 && s.tier === 2) s.tier = 1;
      if (s.up) s.up.time = s.time; if (s.lo) s.lo.time = s.time;
    }
    for (let ch = 0; ch < 2; ch++) { // ch 0 upper, 1 lower
      const s2 = tierSum(2, ch), s1 = tierSum(1, ch), t2 = Math.min(1, s2), t1 = Math.min(1 - t2, s1), t0 = 1 - t2 - t1; let s0 = 0; for (const s of active) if (s.tier === 0 && (ch === 0 ? s.up : s.lo)) s0 += s.w;
      for (const s of active) {
        const a = ch === 0 ? s.up : s.lo; if (!a) continue;
        const w = s.tier === 2 ? s.w * (s2 > 1 ? 1 / s2 : 1) : s.tier === 1 ? (s1 > 0 ? s.w * Math.min(1, t1 / s1) : 0) : (s0 > 1e-4 ? s.w * t0 / s0 : 0);
        a.setEffectiveWeight(w); if (ch === 0) s.uw = w; else s.lw = w;
      }
    }
    mixer.update(0);

    // ---- dash: superhero pose follows the dash direction (not the facing), with a small stretch along it; fx hooks for the renderer (motion lines)
    const dsl = slots.get('dash'), d01 = dsl ? dsl.w : 0, dTarget = inp.dashing && Math.hypot(vx, vz) > 1 ? wrapPi(Math.atan2(vx, vz) - face) : 0;
    S.dashYaw = S.dashYaw === undefined ? dTarget : S.dashYaw + wrapPi(dTarget - S.dashYaw) * Math.min(1, dt * 24);
    S.dash01 = d01; rig.rotation.y = S.dashYaw * d01;
    rig.scale.set(baseS * (1 - 0.05 * d01), baseS * (1 - 0.05 * d01), baseS * (1 + 0.14 * d01));

    // ---- procedural layers on the mixer output
    const spd = S.sp, alv = (alive ? 1 : 0) * (1 - 0.85 * d01);
    const leanT = clamp(accF * 16, -14, 14) + (fwd > 0 ? spd * 3 : -spd * 2), rollT = clamp(-accL * 14 - S.yawRate * 0.9 * spd * 3.5, -12, 12);
    S.lean = smoothDamp(S.lean, leanT, vel, 0, 0.12, dt); S.roll = smoothDamp(S.roll, rollT, vel, 1, 0.14, dt);
    for (let i = 0; i < 4; i++) { S.wobV[i] += (-160 * S.wobble[i] - 9 * S.wobV[i]) * dt; S.wobble[i] += S.wobV[i] * dt; }
    const wob = S.wobble, grounded = inp.knocked ? 0 : 1;
    addRot('Spine', (S.lean * 0.3 + wob[0] * 0.4) * alv * grounded, 0, (S.roll * 0.3 + wob[1] * 0.4) * alv * grounded);
    addRot('Spine1', (S.lean * 0.4 + wob[0] * 0.35) * alv * grounded, 0, (S.roll * 0.4 + wob[1] * 0.35) * alv * grounded);
    addRot('Spine2', (S.lean * 0.3 + wob[0] * 0.25) * alv * grounded, 0, (S.roll * 0.3 + wob[1] * 0.25) * alv * grounded);
    addRot('Hips', -S.lean * 0.3 * alv * grounded, 0, -S.roll * 0.35 * alv * grounded);
    if (inp.jetting && alive) { S.tilt = smoothDamp(S.tilt, clamp((fwd / maxSpeed) * 30, -25, 25), vel, 2, 0.22, dt); S.tiltR = smoothDamp(S.tiltR, clamp((-left / maxSpeed) * 24, -25, 25), vel, 3, 0.22, dt); } else { S.tilt = smoothDamp(S.tilt, 0, vel, 2, 0.18, dt); S.tiltR = smoothDamp(S.tiltR, 0, vel, 3, 0.18, dt); }
    if (Math.abs(S.tilt) + Math.abs(S.tiltR) > 0.05) { addRot('Hips', S.tilt, 0, S.tiltR); addRot('LeftUpLeg', -S.tilt * 0.7, 0, -S.tiltR * 0.5); addRot('RightUpLeg', -S.tilt * 0.7, 0, -S.tiltR * 0.5); }
    const rel = inp.aim !== undefined && alive && !inp.stunned && !inp.knocked ? clamp(wrapPi(inp.aim - face), -75 * D, 75 * D) : 0;
    S.head = smoothDamp(S.head, rel / D, vel, 4, 0.16, dt);
    addRot('Spine2', 0, S.head * 0.15, 0); addRot('Neck', wob[2] * 0.3, S.head * 0.3, 0); addRot('Head', wob[3] * 0.3 - 1.5, S.head * 0.55, 0);
    for (const s of active) { if (s.w < 0.02) continue; const aw = ARM_AWAY[s.name]; if (aw) { addRot('LeftArm', 0, 0, aw * s.w); addRot('RightArm', 0, 0, -aw * s.w); } }
    const fx = -accL * 2.4 - S.yawRate * 0.02 + wob[1] * 0.02, fz = accF * 2.4 + wob[0] * 0.02;
    S.antVX += ((fx - S.antX) * 140 - 7 * S.antVX) * dt; S.antX += S.antVX * dt; S.antVZ += ((fz - S.antZ) * 140 - 7 * S.antVZ) * dt; S.antZ += S.antVZ * dt;
    uniforms.uSway.value.set(clamp(S.antX, -0.6, 0.6) * 0.5, clamp(S.antZ, -0.6, 0.6) * 0.5);
    S.blinkT -= dt; if (S.blinkT <= 0 && S.blinkP < 0) { S.blinkP = 0; S.blinkT = 2.4 + Math.random() * 3.6; if (Math.random() < 0.2) S.blinkT = 0.35; }
    let blink = false; if (S.blinkP >= 0) { S.blinkP += dt / 0.16; blink = S.blinkP < 0.75; if (S.blinkP >= 1) S.blinkP = -1; }
    // face expression cell (see EXPR in skinart3d.js): 0 neutral, 1 blink, 2 happy, 3 hurt, 4 dizzy, 5 joy, 6 determined
    S.hurtT = Math.max(0, S.hurtT - dt);
    let ex = 0;
    if (!alive) ex = 4; else if (inp.electrocuted || inp.stunned || inp.knocked) ex = 4; else if (S.hurtT > 0) ex = 3; else if (inp.celebrate) ex = 5; else if (inp.lose) ex = 3;
    else if (inp.dashing || inp.jetting || inp.winding || (inp.charge || 0) > 0.25 || inp.ability) ex = 6; else if (S.celeb) ex = 2;
    if (blink && (ex === 0 || ex === 6)) ex = 1;
    uniforms.uExpr.value = ex;
    uniforms.uBlink.value = 1;
    // animated skins: per-robot phase runs faster with speed, flare on dash, flash on hit, flicker while stunned / down
    { const fl = clamp(inp.speed01 || 0, 0, 1.6); uniforms.uFlow.value += (fl - uniforms.uFlow.value) * Math.min(1, dt * 6); uniforms.uPh.value += dt * (1 + uniforms.uFlow.value * 2.2); uniforms.uFlare.value = S.dash01 || 0; uniforms.uHit.value = clamp(S.hurtT / 0.9, 0, 1); uniforms.uFlick.value = (inp.stunned || inp.knocked || inp.electrocuted || !alive) ? 1 : 0; }
    // ---- floor clamp: sample ~80 skinned vertices (farthest-point set picked at load); whatever dips below the floor lifts the rig (instant), then settles back smoothly
    if (opts.mesh && opts.floorIdx) {
      rig.position.y = 0; rig.updateMatrix(); rig.updateMatrixWorld(true);
      const m = opts.mesh, idx = opts.floorIdx; let minY = 1e9;
      for (let i = 0; i < idx.length; i++) { m.getVertexPosition(idx[i], _fv); _fv.applyMatrix4(m.matrix).applyMatrix4(rig.matrix); if (_fv.y < minY) minY = _fv.y; }
      const ex2 = opts.extra?.(); if (ex2) { rig.parent?.updateWorldMatrix(true, false); for (const o of ex2) { o.updateWorldMatrix(true, false); _fv.setFromMatrixPosition(o.matrixWorld); rig.parent.worldToLocal(_fv); if (_fv.y - rig.position.y < minY) minY = _fv.y - rig.position.y; } }
      const req = Math.max(0, -minY + 0.03);
      S.floorReq = req;
      S.floorLift = req > S.floorLift ? req : S.floorLift + (req - S.floorLift) * Math.min(1, dt * 9);
      rig.position.y = S.floorLift; rig.updateMatrix();
    }
  };

  // contact sheets: pose the skeleton straight from a clip (full body, weight 1, no procedural layers); f is a fraction of the clip's action window
  api.poseClip = (name, f) => {
    const e = lib.get(name); if (!e) return false;
    for (const s of active) { if (s.up) s.up.setEffectiveWeight(0); if (s.lo) s.lo.setEffectiveWeight(0); }
    const s = slotOf(name, 1); const tm = e.trimmed ? e.tIn + f * (e.tOut - e.tIn) : f * e.dur; if (s.up) { s.up.time = tm; s.up.setEffectiveWeight(1); } if (s.lo) { s.lo.time = tm; s.lo.setEffectiveWeight(1); }
    mixer.update(0); return true;
  };
  api.dispose = () => { mixer.stopAllAction(); mixer.uncacheRoot(rig); };
  return api;
}
