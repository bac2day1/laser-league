// Deterministic game simulation shared by the server, the browser (prediction + offline mode) and the bots.
import { W, H, HUB_R, TAU, mapById } from './maps.js';
import { CLASSES, ABILITY } from './classes.js';
import { modeByKey } from './modes.js';
import { FX, MUT } from './mutators.js';
import { stepDisc, resetDiscRound, initDisc, DISC } from './disc.js';

export const TICK = 60;
export const DT = 1 / TICK;
export const PLAYER_R = 14;
export const BEAM_HALF = 6.5;
export const SPEED = 340;
export const ACCEL = 3200;
export const DECEL = 4200;
export const DASH_T = 0.16;
export const DASH_CD = 1.8;
export const RUNNER_DASH_CD = 1.1;
export const DASH_SPEED = 900;
export const PAD_R = 48;
export const RAMP = 1.1;
export const RAMP_T = 35;
export const OVERTIME_TICKS = 45 * TICK;
export const SQUEEZE_SPEED = 24; // sudden death: deadly walls close in at this many units per second
export const insetAt = (rt, ot = OVERTIME_TICKS) => (rt < ot ? 0 : ((rt - ot) / TICK) * SQUEEZE_SPEED);
export const COUNT_TICKS = 3 * TICK;
export const ROUND_END_TICKS = 3.5 * TICK;
export const MATCH_END_TICKS = 10 * TICK;
export const SHIELD_GRACE = 0.8;
export const SURGE_PERIOD = MUT.SURGE_PERIOD; // seconds: warning, then flare, then the cycle repeats
export const REVERSE_EVERY = MUT.REVERSE_EVERY;
export const RUSH = MUT.RUSH;

export const PHASE = { LOBBY: 0, COUNT: 1, ROUND: 2, ROUND_END: 3, MATCH_END: 4 };
export const EV = {
  KILL: 1, SHIELD: 2, CAPTURE: 3, PICKUP: 4, DASH: 5, ROUND_START: 6, ROUND_END: 7,
  SPAWN_PICKUP: 8, PRISM: 9, OVERTIME: 10, COUNT: 11, MATCH_END: 12, NODE: 13, REVIVE: 14,
  ABILITY: 15, STUN: 16, MUTATOR: 17, SURGE: 18, HACK: 19, WARP: 20, STRIKE: 21, WRAP: 22,
  GOAL: 23, THROW: 24, CATCH: 25, STEAL: 26, BOUNCE: 27, DROP: 28, DSTUN: 29, POINTS: 30,
};
// Kinds 0-2 are power-ups; 3/4 revive markers for team A/B; 5/6 Snipe warp beacons for team A/B.
export const PICKUP = { SHIELD: 0, HASTE: 1, PRISM: 2, REVIVE_A: 3, REVIVE_B: 4, BEACON_A: 5, BEACON_B: 6, STRIKE: 7,
  SLOW: 8, FREEZE: 9, DIVIDE: 10, STUN: 11, LOCK: 12, RESET: 13, GRACE: 14 };
// Power-ups (collectable effects): shield, haste, prism(switch) and the kinds from 8 up. 3-7 are markers/beacons/strikes.
export const isPower = (k) => k.kind < 3 || k.kind >= 8;
export const SLOW_TICKS = 6 * TICK, FREEZE_TICKS = 4 * TICK, DIVIDE_TICKS = 9 * TICK, LOCK_TICKS = 9 * TICK, FUSE_TICKS = MUT.FUSE_S * TICK;
export const POWER_NAMES = { 0: 'Shield', 1: 'Haste', 2: 'Switch', 8: 'Slowdown', 9: 'Pause', 10: 'Divide', 11: 'Stun', 12: 'Lockdown', 13: 'Reset', 14: 'Grace' };
export const STRIKE_R = 85, STRIKE_DELAY = 78; // Meteor Shower: a warning marker (pickup kind 7) detonates after STRIKE_DELAY ticks
const isRevive = (k) => k.kind === 3 || k.kind === 4;
const isBeacon = (k) => k.kind === 5 || k.kind === 6;
export const NODE_HOLD = 0.22;
export const NODE_RESPAWN_TICKS = 2 * TICK;
export const NODE_LIFE_TICKS = 12 * TICK;
export const REVIVE_TICKS = 8 * TICK;
export const REVIVE_GRACE = 1.4;

export function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Integral of the speed multiplier so beams accelerate during a round with a closed form (no drift).
export function warp(t) {
  const k = 1.3; // global laser speed scale
  if (t <= RAMP_T) return k * (t + (RAMP * t * t) / (2 * RAMP_T));
  return k * (RAMP_T + (RAMP * RAMP_T) / 2 + (1 + RAMP) * (t - RAMP_T));
}

export function solidsOf(map) {
  if (map._solids) return map._solids;
  if (map.kind === 'disc') { map._solids = map.solids; return map.solids; }
  const s = map.walls.map((w) => ({ ...w }));
  for (const e of map.emitters) if (e.kind === 'spin') s.push({ t: 'c', x: e.x, y: e.y, r: HUB_R });
  map._solids = s;
  return s;
}

// Lasers stop at the arena wall (Liang-Barsky). A beam fully outside collapses to a zero-length point.
function clipToArena(b) {
  const dx = b.x2 - b.x1, dy = b.y2 - b.y1;
  const p = [-dx, dx, -dy, dy], q = [b.x1, W - b.x1, b.y1, H - b.y1];
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) { t0 = 1; t1 = 0; break; } continue; }
    const r = q[i] / p[i];
    if (p[i] < 0) { if (r > t1) { t0 = 1; t1 = 0; break; } if (r > t0) t0 = r; } else { if (r < t0) { t0 = 1; t1 = 0; break; } if (r < t1) t1 = r; }
  }
  if (t0 >= t1) { b.x1 = b.x2 = Math.max(0, Math.min(W, b.x1)); b.y1 = b.y2 = Math.max(0, Math.min(H, b.y1)); return; }
  const x1 = b.x1, y1 = b.y1;
  b.x1 = x1 + dx * t0; b.y1 = y1 + dy * t0; b.x2 = x1 + dx * t1; b.y2 = y1 + dy * t1;
}

// Effective laser phase at time t. The beam-state object `colors` (the emitter color array) also carries rule flags so every caller stays in sync:
// spd (Rush Hour), rev (Reverse), lag/frz/tNow (Pause and Slowdown power-ups: phase lost so far and how fast it is being lost), gap (Divide).
export function rawPhase(t, colors) {
  const spd = colors.spd || 1;
  let w = warp(t) * spd;
  const rev = colors.rev;
  if (rev) for (let T = rev; T <= t; T += rev) w = 2 * warp(T) * spd - w;
  return w;
}
export function effWarp(t, colors) {
  let w = rawPhase(t, colors);
  if (colors.lag) w -= colors.lag;
  if (colors.frz && t > colors.tNow) w -= (w - (rawPhase(colors.tNow, colors) - (colors.lag || 0))) * colors.frz;
  return w;
}

const newBeam = () => ({ x1: 0, y1: 0, x2: 0, y2: 0, c: 0, e: 0 });
const fract = (x) => x - Math.floor(x);

// Fills `out` with beam segments for time t (seconds into the round). Returns beam count.
export function computeBeams(map, t, colors, out) {
  let n = 0;
  const wt = effWarp(t, colors);
  for (let i = 0; i < map.emitters.length; i++) {
    const e = map.emitters[i];
    if (e.appear && t < e.appear) continue; // escalation: this emitter switches on later in the round
    const c = colors[i];
    if (e.kind === 'spin') {
      const base = e.phase + e.dir * e.w * wt;
      const len = e.breath ? Math.max(HUB_R + 30, e.len * (1 - e.breath * (0.5 + 0.5 * Math.sin((e.bw || 0.8) * wt + (e.bph || 0))))) : e.len;
      for (let k = 0; k < e.arms; k++) {
        const a = base + (k * TAU) / e.arms;
        const cx = Math.cos(a), cy = Math.sin(a);
        const b = out[n] || (out[n] = newBeam());
        b.x1 = e.x + cx * HUB_R; b.y1 = e.y + cy * HUB_R;
        b.x2 = e.x + cx * len; b.y2 = e.y + cy * len;
        b.c = c; b.e = i; clipToArena(b); n++;
      }
    } else if (e.kind === 'orbit') {
      // a beam whose center travels around a circle while the beam itself spins
      const oa = e.phase + e.w * wt, ba = e.ang0 + e.spin * wt;
      const cx = e.x + Math.cos(oa) * e.R, cy = e.y + Math.sin(oa) * e.R;
      const dx = Math.cos(ba) * e.len, dy = Math.sin(ba) * e.len;
      const b = out[n] || (out[n] = newBeam());
      b.x1 = cx - dx; b.y1 = cy - dy; b.x2 = cx + dx; b.y2 = cy + dy; b.c = c; b.e = i; clipToArena(b); n++;
    } else if (e.kind === 'lissa') {
      // figure-eight (Lissajous) path: the node swoops in a lemniscate while its beam turns
      const cx = e.x + e.ax * Math.sin(e.w * wt + e.phase), cy = e.y + e.ay * Math.sin(2 * (e.w * wt + e.phase));
      const ba = e.ang0 + e.spin * wt, dx = Math.cos(ba) * e.len, dy = Math.sin(ba) * e.len;
      const b = out[n] || (out[n] = newBeam());
      b.x1 = cx - dx; b.y1 = cy - dy; b.x2 = cx + dx; b.y2 = cy + dy; b.c = c; b.e = i; clipToArena(b); n++;
    } else if (e.kind === 'burst') {
      // turret: fires a lethal beam in short bursts, each at a new angle; the next shot is telegraphed as a dim (harmless) line
      const u = ((t * (colors.spd || 1)) / e.period + e.phase), k = Math.floor(u), f = u - k;
      const fire = e.fire || 0.3, tele = e.tele || 0.28;
      let ang, col;
      if (f < fire) { ang = e.ang0 + k * e.step; col = c; }
      else if (f > 1 - tele) { ang = e.ang0 + (k + 1) * e.step; col = 3; }
      else continue;
      const b = out[n] || (out[n] = newBeam());
      b.x1 = e.x + Math.cos(ang) * HUB_R; b.y1 = e.y + Math.sin(ang) * HUB_R; b.x2 = e.x + Math.cos(ang) * e.len; b.y2 = e.y + Math.sin(ang) * e.len;
      b.c = col; b.e = i; clipToArena(b); n++;
    } else if (e.kind === 'ring') {
      // an expanding laser ring approximated by segments, with gaps you can slip through
      const spd = colors.spd || 1;
      const f = (((t * spd) / e.period + e.phase) % 1 + 1) % 1;
      const r = e.r0 + (e.r1 - e.r0) * f;
      const N = e.segs || 24, gapEvery = e.gapEvery || 8, rot = (e.rot || 0.25) * wt;
      for (let k = 0; k < N; k++) {
        if (k % gapEvery === 0) continue;
        const a0 = rot + (k / N) * TAU, a1 = rot + ((k + 1) / N) * TAU;
        const b = out[n] || (out[n] = newBeam());
        b.x1 = e.x + Math.cos(a0) * r; b.y1 = e.y + Math.sin(a0) * r; b.x2 = e.x + Math.cos(a1) * r; b.y2 = e.y + Math.sin(a1) * r;
        b.c = c; b.e = i; clipToArena(b); n++;
      }
    } else {
      const s = Math.sin(e.w * wt + e.phase);
      const cx = e.x + e.ax * s, cy = e.y + e.ay * s;
      const dx = Math.cos(e.ang) * e.len, dy = Math.sin(e.ang) * e.len;
      const b = out[n] || (out[n] = newBeam());
      b.x1 = cx - dx; b.y1 = cy - dy; b.x2 = cx + dx; b.y2 = cy + dy; b.c = c; b.e = i; clipToArena(b); n++;
    }
  }
  if (colors.gap) n = divideBeams(out, n, t);
  out.length = n; // lesson from the first build: an idle turret used to leave its last beam behind as an invisible killer
  return n;
}

// Divide power-up: every long beam gets a sliding gap you can slip through.
function divideBeams(out, n, t) {
  const GAP = 150, n0 = n;
  for (let i = 0; i < n0; i++) {
    const b = out[i], dx = b.x2 - b.x1, dy = b.y2 - b.y1, L = Math.hypot(dx, dy);
    if (L < 260) continue;
    const u = 0.5 + 0.28 * Math.sin(t * 1.4 + i * 1.9), a = Math.max(0.12, u - GAP / 2 / L), z = Math.min(0.88, u + GAP / 2 / L);
    const c = out[n] || (out[n] = newBeam());
    c.x1 = b.x1 + dx * z; c.y1 = b.y1 + dy * z; c.x2 = b.x2; c.y2 = b.y2; c.c = b.c; c.e = b.e;
    b.x2 = b.x1 + dx * a; b.y2 = b.y1 + dy * a;
    n++;
  }
  return n;
}
export function distToSeg(px, py, b) {
  const dx = b.x2 - b.x1, dy = b.y2 - b.y1;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - b.x1) * dx + (py - b.y1) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = b.x1 + dx * t - px, y = b.y1 + dy * t - py;
  return Math.sqrt(x * x + y * y);
}

// A beam of color c kills team `team` when c is the other team's color or neutral.
export const lethalTo = (c, team) => c === 2 || (c < 2 && c !== team);

export function newPlayerState(id, team) {
  return {
    id, team, x: 0, y: 0, vx: 0, vy: 0, face: 0, alive: true, shield: false, haste: 0,
    dashT: 0, dashCd: 0, grace: 0, cls: 0, skin: 0, abCd: 0, stun: 0, ghost: 0, sm: 1, bashT: 0, slashT: 0, beacon: null, abHeld: false, wrap: false, wrapped: false, charge: 0, chargeOn: false, aim: 0, prot: 0, stCd: 0, fuel: 1, jetting: false, jetLock: false, jetIdle: 0, stHeld: false, stWind: 0, stunImm: 0, wasStun: false, crease: false, whiff: false, hasDisc: false,
  };
}

// One 1/60s movement step. Shared by server and client prediction; must stay deterministic.
export function stepPlayer(p, ax, ay, btn, map) {
  const stunned = p.stun > 0;
  if (stunned) { ax = 0; ay = 0; btn = 0; p.stun = Math.max(0, p.stun - DT); }
  let mx = ax / 127, my = ay / 127;
  let m = Math.hypot(mx, my);
  if (m > 1) { mx /= m; my /= m; m = 1; }
  const speed = SPEED * (p.haste > 0 ? 1.3 : 1) * (p.sm || 1);
  if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - DT);
  if (p.haste > 0) p.haste = Math.max(0, p.haste - DT);
  if (p.grace > 0) p.grace = Math.max(0, p.grace - DT);
  let dashed = false;
  if ((btn & 1) && p.dashCd <= 0 && p.dashT <= 0) {
    let dx, dy;
    if (m > 0.1) { dx = mx / m; dy = my / m; } else { dx = Math.cos(p.face); dy = Math.sin(p.face); }
    p.dashT = DASH_T; p.dashCd = p.cls === 0 ? RUNNER_DASH_CD : DASH_CD; p.vx = dx * DASH_SPEED; p.vy = dy * DASH_SPEED;
    dashed = true;
  }
  if (p.dashT > 0) {
    p.dashT -= DT;
    if (p.dashT <= 0) {
      p.dashT = 0;
      const s = Math.hypot(p.vx, p.vy);
      if (s > speed) { p.vx *= speed / s; p.vy *= speed / s; }
    }
  } else {
    const tvx = mx * speed, tvy = my * speed;
    // map.slip (ice): scales how fast velocity changes, so you glide into turns and keep sliding when you let go
    const sl = map && map.slip ? (m > 0.05 ? map.slip.accel : map.slip.decel) : 1;
    const a = (m > 0.05 ? ACCEL : DECEL) * DT * (p.jetting ? 1.7 : 1) * sl;
    const dvx = tvx - p.vx, dvy = tvy - p.vy;
    const d = Math.hypot(dvx, dvy);
    if (d <= a) { p.vx = tvx; p.vy = tvy; } else { p.vx += (dvx / d) * a; p.vy += (dvy / d) * a; }
  }
  p.x += p.vx * DT; p.y += p.vy * DT;
  if (p.wrap) {
    // wall wrap: leave one side, arrive on the opposite side (position-only; velocity carries on)
    let w = false;
    if (p.x < 0) { p.x += W; w = true; } else if (p.x > W) { p.x -= W; w = true; }
    if (p.y < 0) { p.y += H; w = true; } else if (p.y > H) { p.y -= H; w = true; }
    if (w) p.wrapped = true;
  }
  collide(p, map);
  if (m > 0.1) p.face = Math.atan2(my, mx);
  return dashed;
}

function collide(p, map) {
  const R = PLAYER_R;
  if (!p.wrap) {
    const mw = map.w || W, mh = map.h || H;
    if (p.x < R) { p.x = R; if (p.vx < 0) p.vx = 0; }
    if (p.x > mw - R) { p.x = mw - R; if (p.vx > 0) p.vx = 0; }
    if (p.y < R) { p.y = R; if (p.vy < 0) p.vy = 0; }
    if (p.y > mh - R) { p.y = mh - R; if (p.vy > 0) p.vy = 0; }
  }
  for (const s of solidsOf(map)) {
    let nx, ny, pen;
    if (s.t === 'k') {
      if (s.kind === 'barrier' && !p.hasDisc) continue; // goal barriers block the disc, so they also stop a player who is carrying it
      const dx = s.x2 - s.x1, dy = s.y2 - s.y1, l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / l2)) : 0;
      nx = p.x - (s.x1 + dx * t); ny = p.y - (s.y1 + dy * t);
      const d = Math.hypot(nx, ny) || 0.0001;
      pen = s.r + R - d;
      if (pen <= 0) continue;
      nx /= d; ny /= d;
    } else if (s.t === 'c') {
      nx = p.x - s.x; ny = p.y - s.y;
      const d = Math.hypot(nx, ny) || 0.0001;
      pen = s.r + R - d;
      if (pen <= 0) continue;
      nx /= d; ny /= d;
    } else {
      const cx = Math.max(s.x - s.w / 2, Math.min(p.x, s.x + s.w / 2));
      const cy = Math.max(s.y - s.h / 2, Math.min(p.y, s.y + s.h / 2));
      nx = p.x - cx; ny = p.y - cy;
      let d = Math.hypot(nx, ny);
      if (d === 0) { nx = 1; ny = 0; d = 1; pen = R; } else { pen = R - d; if (pen <= 0) continue; nx /= d; ny /= d; }
    }
    p.x += nx * pen; p.y += ny * pen;
    const vn = p.vx * nx + p.vy * ny;
    if (vn < 0) { p.vx -= vn * nx; p.vy -= vn * ny; }
  }
}

export class Game {
  constructor({ mapId = 'core', seed = 1, winRounds = 3, mode = 'classic' } = {}) {
    this.map = mapById(mapId);
    this.rng = mulberry32(seed);
    this.mode = modeByKey(mode);
    this.winRounds = this.mode.league ? 999 : this.mode.disc ? (DISC.GOALS[winRounds] || 5) : winRounds; // league ends on the clock, not on a score
    this.leagueTicks = 0; this.golden = false;
    this.otTicks = this.mode.squeezeAt * TICK;
    this.mutator = 0; this.mfx = 0; this.lastMutator = 0; this.surgeSaved = null;
    this.slowUntil = 0; this.freezeUntil = 0; this.divideUntil = 0; this.lockUntil = [0, 0]; this.emTime = [];
    this.tick = 0;
    this.phase = PHASE.LOBBY;
    this.phaseTick = 0;
    this.roundTicks = 0;
    this.round = 0;
    this.score = [0, 0];
    this.players = [];
    this.events = [];
    this.beams = [];
    this.pickups = [];
    this.nextPickupId = 1;
    this.pickupTimer = 0;
    this.emColor = this.map.emitters.map((e) => e.color);
    this.nodeOn = []; this.nodeS = []; this.nodeProg = []; this.nodeTeam = []; this.nodeAge = []; this.nodeTimer = 0; this.nodeWant = 2; this.lastNode = -1;
    this.winner = 2;
    this.matchWinner = 2;
    this.overtime = false;
  }

  emit(type, a = 0, b = 0, x = 0, y = 0) { this.events.push({ type, a, b, x, y }); }

  wrapOn() { return !!(this.map.wrap || this.mutator === 8); }
  // fx flags for the snapshot: mutator bits plus whatever power-up effects are running
  get fx() {
    let f = this.mfx;
    if (this.wrapOn() && !this.overtime) f |= FX.WRAP;
    if (this.phase === PHASE.ROUND) { if (this.tick < this.freezeUntil) f |= FX.FREEZE; else if (this.tick < this.slowUntil) f |= FX.SLOW; if (this.tick < this.divideUntil) f |= FX.DIVIDE; }
    if (this.tick < this.lockUntil[0] || this.tick < this.lockUntil[1]) f |= FX.LOCK;
    return f;
  }
  get fx2() { return (this.tick < this.lockUntil[0] ? 1 : 0) | (this.tick < this.lockUntil[1] ? 2 : 0); }
  setEm(i, c) { this.emColor[i] = c; this.emTime[i] = this.roundTicks; }

  // infos: [{team, name, bot: Bot|null}] in slot order per team
  setupMatch(infos) {
    this.players = [];
    const slotCount = [0, 0];
    infos.forEach((info, i) => {
      const p = newPlayerState(i, info.team);
      p.name = info.name; p.bot = info.bot || null; p.human = !info.bot;
      p.slot = slotCount[info.team]++;
      p.q = []; p.ackSeq = 0; p.inp = { ax: 0, ay: 0, btn: 0 };
      p.cls = info.cls | 0; p.skin = info.skin | 0;
      p.kills = 0; p.deaths = 0;
      this.players.push(p);
    });
    this.score = [0, 0]; this.round = 0; this.matchWinner = 2; this.leagueTicks = 0; this.golden = false;
    this.startCountdown();
  }

  resetRound() {
    if (this.mode.disc) { this.emColor = []; resetDiscRound(this); return; }
    this.emColor = this.map.emitters.map((e) => e.color);
    this.pickM();
    this.pickups = []; this.pickupTimer = 6 * TICK; this.overtime = false;
    this.initNodes();
    for (const p of this.players) {
      const sp = this.map.spawns[p.team][p.slot % this.map.spawns[p.team].length];
      Object.assign(p, {
        x: sp[0], y: sp[1], vx: 0, vy: 0, face: p.team === 0 ? 0 : Math.PI, alive: true,
        shield: false, haste: 0, dashT: 0, dashCd: 0, grace: 0, reviveUsed: false,
        abCd: 0, stun: 0, ghost: 0, bashT: 0, slashT: 0, beacon: null, abHeld: false, sm: this.mutator === 3 ? RUSH : 1,
      });
      p.q.length = 0; p.inp.ax = 0; p.inp.ay = 0; p.inp.btn = 0;
      if (p.bot) p.bot.reset(this, p);
    }
  }

  // Chooses this round's mutator (Chaos picks a random one that differs from the last) and tags the beam colors array with it.
  pickM() {
    let m = 0;
    if (this.mode.mutator === 'random') { do m = 1 + Math.floor(this.rng() * 9); while (m === this.lastMutator); }
    this.mutator = m; this.lastMutator = m; this.mfx = 0; this.surgeSaved = null;
    this.slowUntil = this.freezeUntil = this.divideUntil = 0; this.lockUntil = [0, 0]; this.emTime = this.map.emitters.map(() => 0);
    this.emColor.lag = 0; this.emColor.frz = 0; this.emColor.tNow = 0; this.emColor.gap = 0;
    this.emColor.spd = m === 3 ? RUSH : 1;
    this.emColor.rev = m === 2 ? REVERSE_EVERY : 0;
  }

  updateMutator() {
    const m = this.mutator, rt = this.roundTicks, sec = rt / TICK;
    if (m === 1) {
      const ph = sec % SURGE_PERIOD, warn = ph >= MUT.SURGE_WARN_AT && ph < MUT.SURGE_ON_AT, on = ph >= MUT.SURGE_ON_AT;
      const pw = !!(this.mfx & FX.SURGE_WARN), po = !!(this.mfx & FX.SURGE_ON);
      this.mfx = (warn ? FX.SURGE_WARN : 0) | (on ? FX.SURGE_ON : 0);
      if (warn && !pw) this.emit(EV.SURGE, 1);
      if (on && !po) { this.surgeSaved = [...this.emColor]; this.emColor.fill(2); this.emit(EV.SURGE, 2); }
      if (!on && po) { if (this.surgeSaved && !this.overtime) this.surgeSaved.forEach((c, i) => { this.emColor[i] = c; }); this.surgeSaved = null; this.emit(EV.SURGE, 0); }
    } else if (m === 2) {
      this.mfx = Math.floor(sec / REVERSE_EVERY) % 2 === 1 ? FX.REVERSED : 0;
    } else if (m === 9 && rt % 6 === 0) {
      for (let i = 0; i < this.emColor.length; i++) if (this.emColor[i] < 2 && this.emTime[i] > 0 && rt - this.emTime[i] >= FUSE_TICKS) this.emColor[i] = 3;
    } else if (m === 5 && rt === MUT.SWAP_AT_S * TICK) {
      for (let e = 0; e < this.emColor.length; e++) if (this.emColor[e] < 2) this.emColor[e] ^= 1;
      this.emit(EV.PRISM, 255, 0, W / 2, H / 2);
    } else if (m === 7 && rt % 96 === 0 && this.pickups.filter((k) => k.kind === PICKUP.STRIKE).length < 3) {
      const alive = this.players.filter((p) => p.alive);
      let x = 120 + this.rng() * (W - 240), y = 100 + this.rng() * (H - 200);
      if (alive.length && this.rng() < 0.55) { const v = alive[Math.floor(this.rng() * alive.length)]; x = Math.max(80, Math.min(W - 80, v.x + (this.rng() - 0.5) * 120)); y = Math.max(80, Math.min(H - 80, v.y + (this.rng() - 0.5) * 120)); }
      this.pickups.push({ id: this.nextPickupId = (this.nextPickupId % 250) + 1, kind: PICKUP.STRIKE, x, y, life: STRIKE_DELAY });
      this.emit(EV.STRIKE, 0, 0, x, y);
    } else if (m === 6 && rt % (4 * TICK) === 0 && this.pickups.filter((k) => k.kind === PICKUP.SHIELD).length < 3) {
      const s = this.map.pickups[Math.floor(this.rng() * this.map.pickups.length)];
      if (!this.pickups.some((k) => k.x === s[0] && k.y === s[1])) {
        this.pickups.push({ id: this.nextPickupId = (this.nextPickupId % 250) + 1, kind: PICKUP.SHIELD, x: s[0], y: s[1] });
        this.emit(EV.SPAWN_PICKUP, PICKUP.SHIELD, 0, s[0], s[1]);
      }
    }
  }

  // Nodes pop up at map slots; running over one recolors its linked lasers to your team, then it relocates.
  initNodes() {
    const n = this.map.pads.length;
    this.nodeOn = new Array(n).fill(false); this.nodeProg = new Array(n).fill(0); this.nodeTeam = new Array(n).fill(-1); this.nodeAge = new Array(n).fill(0);
    this.nodeS = new Array(n).fill(0); this.nodeTimer = NODE_RESPAWN_TICKS; this.lastNode = -1;
    const want = Math.max(2, Math.ceil(n / 2));
    const order = [...Array(n).keys()].sort(() => this.rng() - 0.5);
    const left = order.find((i) => this.map.pads[i].x < W / 2), right = order.find((i) => this.map.pads[i].x >= W / 2);
    for (const i of [left, right]) if (i !== undefined) this.nodeOn[i] = true;
    for (const i of order) { if (this.nodeOn.filter(Boolean).length >= want) break; this.nodeOn[i] = true; }
    this.nodeWant = want;
    this.syncNodeState();
  }

  syncNodeState() {
    for (let i = 0; i < this.nodeOn.length; i++) this.nodeS[i] = this.nodeOn[i] ? 128 | (Math.max(0, this.nodeTeam[i]) << 6) | Math.min(63, Math.floor(this.nodeProg[i] * 63)) : 0;
  }

  startCountdown() {
    this.round++;
    this.resetRound();
    this.phase = PHASE.COUNT; this.phaseTick = this.tick; this.roundTicks = 0;
    this.emit(EV.COUNT, this.round);
    if (this.mutator) this.emit(EV.MUTATOR, this.mutator);
  }

  queueInput(id, seq, ax, ay, btn, aim = 0) {
    const p = this.players[id];
    if (!p || p.bot) return;
    const last = p.q.length ? p.q[p.q.length - 1].seq : p.ackSeq;
    if (((seq - last) & 0xffff) === 0 || ((seq - last) & 0xffff) > 0x8000) return; // stale or duplicate
    p.q.push({ seq, ax, ay, btn, aim });
  }

  step() {
    if (this.mode.disc) return stepDisc(this);
    this.tick++;
    this.events.length = 0;
    const phase = this.phase;
    if (phase === PHASE.LOBBY) return;
    if (phase === PHASE.COUNT) {
      this.roundTicks = 0;
      this.consumeInputs(false);
      if (this.tick - this.phaseTick >= COUNT_TICKS) {
        this.phase = PHASE.ROUND; this.phaseTick = this.tick;
        this.emit(EV.ROUND_START, this.round);
      }
      return;
    }
    this.roundTicks++;
    const t = this.roundTicks * DT;
    if (phase === PHASE.ROUND) this.updateMutator();
    this.beamState(t, phase);
    computeBeams(this.map, t, this.emColor, this.beams);
    const live = phase === PHASE.ROUND;
    this.consumeInputs(true);
    if (live) {
      this.updateNodes();
      this.updatePickups();
      this.updateOvertime();
      this.killCheck();
      this.checkRoundEnd();
    } else if (this.tick - this.phaseTick >= (phase === PHASE.ROUND_END ? ROUND_END_TICKS : MATCH_END_TICKS)) {
      if (phase === PHASE.ROUND_END) this.startCountdown();
      else { this.phase = PHASE.LOBBY; this.phaseTick = this.tick; }
    }
  }

  // Tags the beam-state object with the active laser effects. lag accumulates the phase lost to Pause/Slowdown so the closed-form laser motion stays exact.
  beamState(t, phase) {
    const cc = this.emColor;
    const live = phase === PHASE.ROUND && !this.overtime;
    const frz = live ? (this.tick < this.freezeUntil ? 1 : this.tick < this.slowUntil ? 0.5 : 0) : 0;
    if (frz) cc.lag = (cc.lag || 0) + frz * (rawPhase(t, cc) - rawPhase(t - DT, cc));
    cc.frz = frz; cc.tNow = t; cc.gap = live && this.tick < this.divideUntil ? 1 : 0;
  }

  consumeInputs(move) {
    for (const p of this.players) {
      if (p.bot) {
        if (move && p.alive && this.phase === PHASE.ROUND) p.bot.think(this, p);
        else { p.inp.ax = 0; p.inp.ay = 0; p.inp.btn = 0; }
      } else {
        while (p.q.length > 3) { p.ackSeq = p.q.shift().seq; } // catch up if the queue backs up
        const inp = p.q.shift();
        if (inp) { p.inp.ax = inp.ax; p.inp.ay = inp.ay; p.inp.btn = inp.btn; p.ackSeq = inp.seq; }
      }
      if (!p.alive || !move) continue;
      p.wrap = this.wrapOn() && !this.overtime && this.tick >= this.lockUntil[p.team];
      if (stepPlayer(p, p.inp.ax, p.inp.ay, p.inp.btn, this.map)) this.emit(EV.DASH, p.id, 0, p.x, p.y);
      if (p.wrapped) { p.wrapped = false; this.emit(EV.WRAP, p.id, 0, p.x, p.y); }
      const want = (p.inp.btn & 2) !== 0;
      if (want && !p.abHeld) this.useAbility(p);
      p.abHeld = want;
      if (p.abCd > 0) p.abCd = Math.max(0, p.abCd - DT);
      if (p.ghost > 0) p.ghost = Math.max(0, p.ghost - DT);
      if (p.bashT > 0) { p.bashT = Math.max(0, p.bashT - DT); this.bashHit(p); }
      if (p.slashT > 0) { p.slashT = Math.max(0, p.slashT - DT); this.slashHit(p); }
      p.sm = this.mutator === 3 ? RUSH : 1;
    }
  }

  // Class abilities. All resolved here on the authoritative sim; clients only see the results (and the ABILITY event for effects).
  useAbility(p) {
    const c = CLASSES[p.cls] || CLASSES[0];
    if (!c.ability || p.abCd > 0 || p.stun > 0 || this.phase !== PHASE.ROUND) return;
    const fx = Math.cos(p.face), fy = Math.sin(p.face);
    switch (p.cls) {
      case 1: p.dashT = 0.22; p.vx = fx * 800; p.vy = fy * 800; p.bashT = 0.22; p.abCd = c.cd; break;
      case 2: p.ghost = ABILITY.GHOST_TIME; p.abCd = c.cd; break;
      case 3:
        for (const q of this.players) {
          if (!q.alive || q.team === p.team || Math.hypot(q.x - p.x, q.y - p.y) > ABILITY.SHOCK_RADIUS) continue;
          q.stun = ABILITY.SHOCK_STUN; this.emit(EV.STUN, q.id, 0, q.x, q.y);
        }
        p.abCd = c.cd; break;
      case 4: {
        if (!p.beacon) {
          const id = this.nextPickupId = (this.nextPickupId % 250) + 1;
          this.pickups.push({ id, kind: PICKUP.BEACON_A + p.team, x: p.x, y: p.y, team: p.team, pid: p.id, life: ABILITY.WARP_WINDOW * TICK });
          p.beacon = id; p.abCd = ABILITY.WARP_PLACE_CD; this.emit(EV.WARP, p.id, 1, p.x, p.y);
        } else {
          const bi = this.pickups.findIndex((k) => k.id === p.beacon);
          if (bi >= 0) {
            const b = this.pickups[bi];
            this.emit(EV.WARP, p.id, 2, b.x, b.y);
            p.x = b.x; p.y = b.y; p.vx = p.vy = 0; p.dashT = 0; p.grace = Math.max(p.grace, 1.0); this.pickups.splice(bi, 1);
          }
          p.beacon = null; p.abCd = c.cd;
        }
        break;
      }
      case 5: {
        let best = -1, bd = 1e9;
        this.map.emitters.forEach((e, i) => {
          const col = this.emColor[i];
          if ((col === 3 && this.mutator !== 9) || col === p.team) return;
          const d = Math.hypot(e.x - p.x, e.y - p.y);
          if (d < bd) { bd = d; best = i; }
        });
        if (best < 0 || bd > ABILITY.HACK_RANGE) return;
        const e = this.map.emitters[best];
        this.setEm(best, p.team); this.emit(EV.HACK, p.id, best, e.x, e.y); p.abCd = c.cd;
        break;
      }
      case 6: p.dashT = ABILITY.SLASH_DASH; p.vx = fx * ABILITY.SLASH_SPEED; p.vy = fy * ABILITY.SLASH_SPEED; p.slashT = ABILITY.SLASH_DASH; p.abCd = c.cd; break;
      default: return;
    }
    this.emit(EV.ABILITY, p.id, p.cls, p.x, p.y);
  }

  bashHit(p) {
    const fx = Math.cos(p.face), fy = Math.sin(p.face);
    for (const q of this.players) {
      if (!q.alive || q.team === p.team || q.stun > 0) continue;
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
      if (d > ABILITY.BASH_RANGE || dx * fx + dy * fy <= 0) continue;
      q.vx = (dx / (d || 1)) * ABILITY.BASH_PUSH; q.vy = (dy / (d || 1)) * ABILITY.BASH_PUSH; q.dashT = 0.3; q.stun = ABILITY.BASH_STUN;
      this.emit(EV.STUN, q.id, 1, q.x, q.y);
    }
  }

  slashHit(p) {
    for (const q of this.players) {
      if (!q.alive || q.team === p.team || q.stun > 0) continue;
      if (Math.hypot(q.x - p.x, q.y - p.y) > PLAYER_R * 2 + 16) continue;
      if (q.shield) { q.shield = false; q.grace = SHIELD_GRACE; this.emit(EV.SHIELD, q.id, 2, q.x, q.y); }
      q.stun = ABILITY.SLASH_STUN; this.emit(EV.STUN, q.id, 2, q.x, q.y);
      p.slashT = 0; break;
    }
  }

  updateNodes() {
    const pads = this.map.pads;
    if (this.overtime) { this.nodeOn.fill(false); this.syncNodeState(); return; }
    if (this.mfx & FX.SURGE_ON) return; // nodes freeze while the surge flares
    for (let i = 0; i < pads.length; i++) {
      if (!this.nodeOn[i]) continue;
      const pd = pads[i];
      this.nodeAge[i]++;
      let ca = 0, cb = 0;
      for (const p of this.players) {
        if (!p.alive) continue;
        const dx = p.x - pd.x, dy = p.y - pd.y;
        if (dx * dx + dy * dy < PAD_R * PAD_R) { if (p.team === 0) ca++; else cb++; }
      }
      if ((ca > 0) !== (cb > 0)) {
        const team = ca > 0 ? 0 : 1;
        if (this.nodeTeam[i] !== team) { this.nodeTeam[i] = team; this.nodeProg[i] = 0; }
        this.nodeProg[i] += DT / NODE_HOLD;
        if (this.nodeProg[i] >= 1) {
          for (const ei of pd.link) if (this.emColor[ei] !== 3 || this.mutator === 9) this.setEm(ei, team);
          this.nodeOn[i] = false; this.nodeProg[i] = 0; this.nodeTeam[i] = -1; this.lastNode = i;
          this.emit(EV.CAPTURE, i, team, pd.x, pd.y);
        }
      } else this.nodeProg[i] = Math.max(0, this.nodeProg[i] - DT * 3);
      if (this.nodeOn[i] && this.nodeAge[i] > NODE_LIFE_TICKS) { this.nodeOn[i] = false; this.nodeAge[i] = 0; this.nodeProg[i] = 0; }
    }
    // keep the board lively: when a node is used up, another pops up elsewhere a moment later
    if (this.nodeOn.filter(Boolean).length < this.nodeWant && --this.nodeTimer <= 0) {
      this.nodeTimer = NODE_RESPAWN_TICKS;
      const free = [...pads.keys()].filter((i) => !this.nodeOn[i] && i !== this.lastNode);
      if (free.length) {
        const i = free[Math.floor(this.rng() * free.length)];
        this.nodeOn[i] = true; this.nodeAge[i] = 0; this.nodeProg[i] = 0; this.nodeTeam[i] = -1;
        this.emit(EV.NODE, i, 0, pads[i].x, pads[i].y);
      }
    }
    this.syncNodeState();
  }

  updatePickups() {
    if (--this.pickupTimer <= 0) {
      this.pickupTimer = 9 * TICK;
      if (this.pickups.filter(isPower).length < 2) {
        const spots = this.map.pickups.filter((s) => !this.pickups.some((k) => k.x === s[0] && k.y === s[1]));
        if (spots.length) {
          const s = spots[Math.floor(this.rng() * spots.length)];
          const pool = [0, 0, 1, 1, 2, 8, 9, 10, 11, 13, 14];
          if (this.wrapOn()) pool.push(12, 12);
          const kind = pool[Math.floor(this.rng() * pool.length)];
          this.pickups.push({ id: this.nextPickupId = (this.nextPickupId % 250) + 1, kind, x: s[0], y: s[1] });
          this.emit(EV.SPAWN_PICKUP, kind, 0, s[0], s[1]);
        }
      }
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const k = this.pickups[i];
      if (k.kind >= 3 && --k.life <= 0) {
        if (k.kind === PICKUP.STRIKE) this.detonate(k);
        if (isBeacon(k)) { const o = this.players[k.pid]; if (o) { o.beacon = null; o.abCd = Math.max(o.abCd, 3); } }
        this.pickups.splice(i, 1); continue;
      }
      if (isBeacon(k) || k.kind === PICKUP.STRIKE) continue;
      for (const p of this.players) {
        if (!p.alive) continue;
        if (isRevive(k) && p.team !== k.team) continue; // revive markers only answer to the fallen player's team
        const dx = p.x - k.x, dy = p.y - k.y;
        if (dx * dx + dy * dy > (isRevive(k) ? 38 : 34) ** 2) continue;
        if (isRevive(k)) {
          const v = this.players[k.pid];
          Object.assign(v, { alive: true, x: k.x, y: k.y, vx: 0, vy: 0, shield: false, grace: REVIVE_GRACE, haste: 0, dashT: 0, dashCd: 0, reviveUsed: true });
          this.emit(EV.REVIVE, v.id, p.id, k.x, k.y);
          this.pickups.splice(i, 1);
          break;
        }
        this.applyPower(p, k);
        this.emit(EV.PICKUP, p.id, k.kind, k.x, k.y);
        this.pickups.splice(i, 1);
        break;
      }
    }
  }

  applyPower(p, k) {
    const foes = this.players.filter((q) => q.alive && q.team !== p.team), allies = this.players.filter((q) => q.alive && q.team === p.team);
    switch (k.kind) {
      case PICKUP.SHIELD: p.shield = true; break;
      case PICKUP.HASTE: p.haste = 5; break;
      case PICKUP.PRISM:
        for (let e = 0; e < this.emColor.length; e++) if (this.emColor[e] < 2) this.setEm(e, this.emColor[e] ^ 1);
        this.emit(EV.PRISM, p.id, 0, k.x, k.y); break;
      case PICKUP.SLOW: this.slowUntil = this.tick + SLOW_TICKS; break;
      case PICKUP.FREEZE: this.freezeUntil = this.tick + FREEZE_TICKS; break;
      case PICKUP.DIVIDE: this.divideUntil = this.tick + DIVIDE_TICKS; break;
      case PICKUP.STUN: for (const q of foes) { q.stun = 1.6; this.emit(EV.STUN, q.id, 3, q.x, q.y); } break;
      case PICKUP.LOCK: this.lockUntil[1 - p.team] = this.tick + LOCK_TICKS; break;
      case PICKUP.RESET: if (!this.overtime) this.map.emitters.forEach((e, i) => { this.emColor[i] = e.color; this.emTime[i] = 0; }); break;
      case PICKUP.GRACE: for (const q of allies) q.shield = true; break;
    }
  }

  detonate(k) {
    this.emit(EV.STRIKE, 1, 0, k.x, k.y);
    for (const p of this.players) {
      if (!p.alive || Math.hypot(p.x - k.x, p.y - k.y) > STRIKE_R + PLAYER_R * 0.5) continue;
      if (p.grace > 0) continue;
      if (p.shield) { p.shield = false; p.grace = SHIELD_GRACE; this.emit(EV.SHIELD, p.id, 2, p.x, p.y); continue; }
      p.alive = false; p.deaths++; p.dashT = 0; p.stun = 0;
      this.emit(EV.KILL, p.id, 2, p.x, p.y);
      if (!p.reviveUsed && this.mode.revive) this.pickups.push({ id: this.nextPickupId = (this.nextPickupId % 250) + 1, kind: PICKUP.REVIVE_A + p.team, x: p.x, y: p.y, team: p.team, pid: p.id, life: REVIVE_TICKS });
    }
  }

  updateOvertime() {
    if (!this.overtime && this.roundTicks >= this.otTicks) {
      this.overtime = true; this.mfx = 0; this.surgeSaved = null;
      for (let i = 0; i < this.emColor.length; i++) this.emColor[i] = 2;
      this.emit(EV.OVERTIME);
    }
  }

  killCheck() {
    const beams = this.beams;
    const inset = insetAt(this.roundTicks, this.otTicks);
    for (const p of this.players) {
      if (!p.alive) continue;
      if (inset > 0 && (p.x < inset || p.x > W - inset || p.y < inset || p.y > H - inset)) {
        p.alive = false; p.deaths++; p.dashT = 0;
        this.emit(EV.KILL, p.id, 2, p.x, p.y);
        continue;
      }
      if (p.ghost > 0) continue; // Ghost phase: lasers pass through (the closing walls still kill)
      for (let i = 0; i < beams.length; i++) {
        const b = beams[i];
        if (!lethalTo(b.c, p.team)) continue;
        if (distToSeg(p.x, p.y, b) > PLAYER_R * 0.8 + BEAM_HALF) continue;
        if (p.grace > 0) break;
        if (p.shield) {
          p.shield = false; p.grace = SHIELD_GRACE;
          this.emit(EV.SHIELD, p.id, b.c, p.x, p.y);
          break;
        }
        p.alive = false; p.deaths++; p.dashT = 0; p.stun = 0;
        this.emit(EV.KILL, p.id, b.c, p.x, p.y);
        if (!p.reviveUsed && this.mode.revive) this.pickups.push({ id: this.nextPickupId = (this.nextPickupId % 250) + 1, kind: PICKUP.REVIVE_A + p.team, x: p.x, y: p.y, team: p.team, pid: p.id, life: REVIVE_TICKS });
        break;
      }
    }
  }

  checkRoundEnd() {
    let a = 0, b = 0;
    for (const p of this.players) if (p.alive) { if (p.team === 0) a++; else b++; }
    if (a > 0 && b > 0) return;
    this.winner = a > 0 ? 0 : b > 0 ? 1 : 2;
    if (this.winner < 2) this.score[this.winner]++;
    this.phaseTick = this.tick;
    if (this.winner < 2 && this.score[this.winner] >= this.winRounds) {
      this.phase = PHASE.MATCH_END; this.matchWinner = this.winner;
      this.emit(EV.MATCH_END, this.winner);
    } else {
      this.phase = PHASE.ROUND_END;
      this.emit(EV.ROUND_END, this.winner);
    }
  }
}
