// Disc Arena mode: a top-down, Echo Arena style team game. A physics disc, throwing, passing, stealing, stunning and goals.
// No lasers in this mode. Everything here runs on the authoritative sim (server or offline) and is deterministic.
//
// CONTRACT (renderer / UI / audio read this):
//   Field is UP/DOWN: map.w (x, short) x map.h (y, long). Team 0 (cyan) is at the bottom, defends the bottom goal and attacks the top goal (smaller y).
//   Goals are recessed like ice hockey: goal line at y = map.goalLine (top) and map.h - map.goalLine (bottom), mouth map.goalW wide centered on x = w/2,
//   a cage map.goalDepth deep behind the line. The disc scores when it is FREE and its centre is inside the mouth past the goal line.
//   map.solids = capsules { t:'k', x1,y1,x2,y2, r, kind, e }. kind 'gate' blocks players only (the goal mouth), the rest block players and the disc.
//   Throwing has NO aim assist: the disc leaves exactly along the aim angle. Tap = soft pass (PASS_SPEED), hold = charged shot up to THROW_MAX.
//   snapshot: s.disc = { x, y, vx, vy, owner (-1 free), hold (seconds held) }, per player p.charge (0..1 of CHARGE_T), p.aimA, p.stCd, p.fuel, p.jetting.
//   input: btn bit0 = dash (or JET thrust for classes in JET_CLASSES), bit1 = class special, bit2 = THROW (hold to charge, release to throw), bit3 = STUN.
//   Scoring: a goal is worth NEAR_PTS (2) or FAR_PTS (3) when the disc was released more than BUBBLE units from the goal line it scored in (ricochets count). First to GOALS[winRounds] points.
//   Stun: press = 0.3 s wind-up (p.winding, slowed), then a narrow frontal shock (+-0.6 rad, reach 100); dashing/jetting players dodge it; a MISS staggers the attacker (EV.STUN b=9); long cooldown (STUN_CD hit / STUN_MISS_CD miss); victims become stun-immune afterwards (p.immune); a blindside (victim facing away) stuns longer.
//   Crease: only one defender per team may stand in their own goal crease (CREASE_R) at full speed, extras are slowed (p.crease). Goal barriers (kind 'barrier') block the disc but not players.
//   events: POINTS (30) a=team b=points (just before GOAL) | STUN b: 7 stun, 8 blindside stun |  GOAL a=team b=scorer | THROW a=thrower b=speed/8 | CATCH a=player b=1 if intercepted | STEAL a=stealer b=victim | BOUNCE a=0 wall 1 bumper 2 post 3 player 4 cage, b=speed/8 |
//           DROP a=holder b=1 if shot clock | DSTUN (29) a=stunner b=hits (swing direction = that player's aim) | STUN b: 4 tackle, 7 disc stun
import { EV, PHASE, TICK, DT, PLAYER_R, stepPlayer } from './sim.js';
import { ABILITY } from './classes.js';

export const DISC = {
  R: 18, MAX: 2000,
  PASS_SPEED: 520, THROW_MIN: 760, THROW_MAX: 1850, CHARGE_T: 0.85, TAP_T: 0.18,
  DRAG: 0.16, PLAYER_E: 0.5, TANGENT_KEEP: 0.96, MIN_BOUNCE: 30,
  HOLD_OFF: 30, HOLD_SLOW: 0.88, CATCH_PAD: 10, GRACE_T: 0.3, PROTECT_T: 0.55,
  STEAL_R: 52, STEAL_CD: 1.3, STEAL_STUN: 0.45, DASH_KNOCK: 560, HOLD_LIMIT: 10, HOLD_WARN: 7,
  STUN_REACH: 100, STUN_HALF: 0.6, STUN_T: 1.6, STUN_CD: 9, STUN_MISS_CD: 4, STUN_KNOCK: 320, STUN_WINDUP: 0.3, WHIFF_STAGGER: 0.8, STUN_WIND_SLOW: 0.35, STUN_IMMUNE: 2.5, BLIND_ANGLE: 1.9, BLIND_MULT: 1.4,
  BUBBLE: 900, NEAR_PTS: 2, FAR_PTS: 3, PASS_BOOST_DIST: 700, PASS_BOOST_T: 1.2, CREASE_R: 300, CREASE_SLOW: 0.6,
  JET_CLASSES: [2, 4, 5], JET_SPEED: 1.6, JET_DRAIN: 0.8, JET_REGEN: 0.3, JET_DELAY: 0.5, JET_RELOCK: 0.25,
  POST_R: 13, GOAL_DEPTH: 130,
  GOALS: { 1: 7, 3: 11, 5: 15 }, // points to win (a close goal is 2 points, a long shot from outside the bubble is 3)
  // League rules (mode 'league'): timed match, a team possession clock and a golden goal on a tie.
  LEAGUE_SECONDS: 360, TEAM_CLOCK: 16, TEAM_BLOCK: 1.0,
};
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const KIND = { wall: 0, bumper: 1, post: 2, cage: 4, barrier: 1 };

export const hasJet = (cls) => DISC.JET_CLASSES.includes(cls);
// Release speed for a charge time in seconds: a tap is a flat soft pass, holding ramps up to a hard shot.
export const throwSpeed = (c) => (c < DISC.TAP_T ? DISC.PASS_SPEED : DISC.THROW_MIN + (DISC.THROW_MAX - DISC.THROW_MIN) * Math.pow(clamp((c - DISC.TAP_T) / (DISC.CHARGE_T - DISC.TAP_T), 0, 1), 1.2));
// Kept so old callers do not crash; there is no assist any more.
export const throwSolution = (g, p, aim, f, tap) => ({ angle: aim, power: throwSpeed(tap ? 0 : f * DISC.CHARGE_T), target: -1, goal: false });

// ---------- physics shared by the sim and by bots ----------
// Resolves a free disc {x,y,vx,vy} against the field solids. Bounces lose energy (per-solid restitution e, tangential friction). Returns the first bounce kind or -1.
export function discCollide(map, d, hits) {
  const R = DISC.R, w = map.w, h = map.h;
  let kind = -1;
  const hit = (k, e, nx, ny) => {
    const vn = d.vx * nx + d.vy * ny;
    if (vn >= 0) return;
    const tx = d.vx - vn * nx, ty = d.vy - vn * ny, keep = DISC.TANGENT_KEEP;
    d.vx = tx * keep - e * vn * nx; d.vy = ty * keep - e * vn * ny;
    if (-vn < DISC.MIN_BOUNCE) return;
    if (kind < 0) kind = k;
    if (hits) hits.push({ k, x: d.x, y: d.y, s: -vn });
  };
  if (d.x < R) { d.x = R; hit(0, 0.7, 1, 0); } else if (d.x > w - R) { d.x = w - R; hit(0, 0.7, -1, 0); }
  if (d.y < R) { d.y = R; hit(0, 0.7, 0, 1); } else if (d.y > h - R) { d.y = h - R; hit(0, 0.7, 0, -1); }
  const solids = map.solids;
  if (!solids) return kind;
  for (let i = 0; i < solids.length; i++) {
    const s = solids[i];
    if (s.kind === 'gate') continue;
    const dx = s.x2 - s.x1, dy = s.y2 - s.y1, l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? clamp(((d.x - s.x1) * dx + (d.y - s.y1) * dy) / l2, 0, 1) : 0;
    let nx = d.x - (s.x1 + dx * t), ny = d.y - (s.y1 + dy * t);
    const rr = s.r + R;
    let dd = nx * nx + ny * ny;
    if (dd >= rr * rr) continue;
    dd = Math.sqrt(dd);
    if (dd < 0.001) { nx = -dy; ny = dx; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; dd = 0; } else { nx /= dd; ny /= dd; }
    d.x += nx * (rr - dd); d.y += ny * (rr - dd);
    hit(KIND[s.kind] ?? 1, s.e ?? 0.7, nx, ny);
  }
  return kind;
}

// Moves the disc for dt seconds in small sub-steps (no tunnelling at full speed), applying drag once.
export function moveDisc(map, d, dt, hits) {
  const sp = Math.hypot(d.vx, d.vy);
  const n = Math.max(1, Math.min(8, Math.ceil((sp * dt) / 8))), h = dt / n;
  for (let i = 0; i < n; i++) { d.x += d.vx * h; d.y += d.vy * h; discCollide(map, d, hits); }
  const f = Math.max(0, 1 - DISC.DRAG * dt); d.vx *= f; d.vy *= f;
}

// Pure prediction of the disc path (used by bots): returns points [x,y,...] including ricochets.
export function predictDisc(map, x, y, vx, vy, seconds = 1.4, step = 1 / 30) {
  const d = { x, y, vx, vy }, pts = [x, y];
  for (let t = 0; t < seconds; t += step) { moveDisc(map, d, step); pts.push(d.x, d.y); }
  return pts;
}

// ---------- game flow ----------
export function initDisc(g) {
  g.disc = { x: g.map.w / 2, y: g.map.h / 2, vx: 0, vy: 0, owner: -1, last: -1, lastTeam: -1, noCatch: -1, noCatchT: 0, hold: 0, settle: 0, relX: g.map.w / 2, relY: g.map.h / 2, bounced: false, tcTeam: -1, tcT: 0, blockTeam: -1, blockT: 0 };
}

export function resetDiscRound(g) {
  const map = g.map;
  initDisc(g);
  g.pickups = []; g.overtime = false;
  for (const p of g.players) {
    const sp = map.spawns[p.team][p.slot % map.spawns[p.team].length];
    const up = p.team === 0;
    Object.assign(p, {
      x: sp[0], y: sp[1], vx: 0, vy: 0, face: up ? -Math.PI / 2 : Math.PI / 2, alive: true, shield: false, haste: 0, dashT: 0, dashCd: 0, grace: 0,
      reviveUsed: false, abCd: 0, stun: 0, ghost: 0, bashT: 0, slashT: 0, beacon: null, abHeld: false, sm: 1, charge: 0, chargeOn: false, aim: up ? -Math.PI / 2 : Math.PI / 2, prot: 0, wrap: false,
      stCd: 0, fuel: 1, jetting: false, jetLock: false, jetIdle: 0, stHeld: false, stWind: 0, stunImm: 0, wasStun: false, crease: false, whiff: false, hasDisc: false,
    });
    p.q.length = 0; p.inp.ax = 0; p.inp.ay = 0; p.inp.btn = 0; p.inp.aim = up ? 192 : 64;
    if (p.bot) p.bot.reset(g, p);
  }
}

const holder = (g) => (g.disc.owner >= 0 ? g.players[g.disc.owner] : null);

function dropDisc(g, p, vx, vy, flag = 0) {
  const d = g.disc;
  if (d.owner !== p.id) return;
  d.owner = -1; d.vx = vx; d.vy = vy; d.noCatch = p.id; d.noCatchT = Math.round(0.35 * TICK); d.hold = 0; d.relX = d.x; d.relY = d.y; d.bounced = false;
  g.emit(EV.DROP, p.id, flag, d.x, d.y);
}

function doThrow(g, p, charge) {
  const d = g.disc; if (d.owner !== p.id) return;
  const power = throwSpeed(charge), a = p.aim;
  d.owner = -1; d.hold = 0;
  d.x = p.x + Math.cos(a) * DISC.HOLD_OFF; d.y = p.y + Math.sin(a) * DISC.HOLD_OFF;
  d.vx = Math.cos(a) * power + p.vx * 0.3; d.vy = Math.sin(a) * power + p.vy * 0.3;
  d.noCatch = p.id; d.noCatchT = Math.round(DISC.GRACE_T * TICK); d.last = p.id; d.lastTeam = p.team; d.relX = d.x; d.relY = d.y; d.bounced = false;
  g.emit(EV.THROW, p.id, Math.min(255, Math.round(power / 8)), d.x, d.y);
}

function catchDisc(g, p, intercept) {
  const d = g.disc;
  // a long pass that reaches a teammate gives a short speed boost, so spreading out and passing is rewarded
  if (!intercept && d.last >= 0 && d.last !== p.id && d.lastTeam === p.team && Math.hypot(d.relX - p.x, d.relY - p.y) > DISC.PASS_BOOST_DIST) p.haste = Math.max(p.haste, DISC.PASS_BOOST_T);
  d.owner = p.id; d.hold = 0; d.vx = d.vy = 0; p.prot = DISC.PROTECT_T; p.charge = 0; p.chargeOn = false;
  g.emit(EV.CATCH, p.id, intercept ? 1 : 0, d.x, d.y);
  d.last = p.id; d.lastTeam = p.team;
}

const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

// Right mouse: a committed frontal shock. It has a short wind-up (slowed, visible, cancelled if you get stunned), a long cooldown, and a miss costs time too.
// A stunned player is immune to stuns for a while after recovering, so nobody can be chain-stunned. Hitting someone who is looking away (a blindside) stuns longer.
function startStun(g, p) {
  if (p.stCd > 0 || p.stun > 0 || p.stWind > 0) return;
  p.stWind = DISC.STUN_WINDUP;
}

function resolveStun(g, p) {
  let hits = 0;
  const d = g.disc;
  for (const q of g.players) {
    if (q.team === p.team || !q.alive || q.ghost > 0 || q.stunImm > 0 || q.stun > 0) continue;
    if (q.dashT > 0 || q.jetting) continue; // dashing or jetting dodges a stun
    const dx = q.x - p.x, dy = q.y - p.y, dist = Math.hypot(dx, dy);
    if (dist > DISC.STUN_REACH + PLAYER_R) continue;
    if (dist > PLAYER_R * 2 && Math.abs(angDiff(Math.atan2(dy, dx), p.aim)) > DISC.STUN_HALF) continue;
    const blind = Math.abs(angDiff(Math.atan2(-dy, -dx), q.aim)) > DISC.BLIND_ANGLE; // the victim is facing away from the attacker
    if (q.prot > 0 && d.owner === q.id && !blind) continue;
    q.stun = Math.max(q.stun, DISC.STUN_T * (blind ? DISC.BLIND_MULT : 1)); hits++;
    g.emit(EV.STUN, q.id, blind ? 8 : 7, q.x, q.y);
    if (d.owner === q.id) dropDisc(g, q, q.vx * 0.4 + Math.cos(p.aim) * DISC.STUN_KNOCK, q.vy * 0.4 + Math.sin(p.aim) * DISC.STUN_KNOCK);
  }
  p.stCd = hits ? DISC.STUN_CD : DISC.STUN_MISS_CD;
  if (!hits) { p.stun = DISC.WHIFF_STAGGER; p.whiff = true; g.emit(EV.STUN, p.id, 9, p.x, p.y); } // a miss leaves you staggered
  g.emit(EV.DSTUN, p.id, hits, p.x, p.y);
}
function discAbility(g, p) {
  if (p.abCd > 0 || p.stun > 0) return;
  const d = g.disc, h = holder(g);
  if (p.cls === 0) { // Runner: tackle / steal
    if (h && h.team !== p.team && h.prot <= 0 && h.ghost <= 0 && Math.hypot(h.x - p.x, h.y - p.y) < DISC.STEAL_R) {
      if (h.stunImm <= 0) { h.stun = DISC.STEAL_STUN; g.emit(EV.STUN, h.id, 4, h.x, h.y); }
      d.owner = -1; catchDisc(g, p, true); g.emit(EV.STEAL, p.id, h.id, p.x, p.y);
      p.abCd = DISC.STEAL_CD;
    } else p.abCd = 0.4;
    return;
  }
  const n0 = g.events.length;
  if (p.cls === 5 && h && h.team !== p.team && h.ghost <= 0 && Math.hypot(h.x - p.x, h.y - p.y) < ABILITY.HACK_RANGE) { // Thief: pull the disc from a distance
    if (h.stunImm <= 0) { h.stun = 0.3; g.emit(EV.STUN, h.id, 4, h.x, h.y); } d.owner = -1; catchDisc(g, p, true); g.emit(EV.STEAL, p.id, h.id, p.x, p.y);
    p.abCd = 9; g.emit(EV.ABILITY, p.id, p.cls, p.x, p.y); return;
  }
  g.useAbility(p);
  // anything that stunned the holder makes them drop the disc
  for (let i = n0; i < g.events.length; i++) {
    const e = g.events[i];
    if (e.type === EV.STUN) { const v = g.players[e.a]; if (v && v.stunImm > 0) { v.stun = 0; continue; } if (v && v.id === d.owner) dropDisc(g, v, v.vx * 0.5 + Math.cos(p.face) * 240, v.vy * 0.5 + Math.sin(p.face) * 240); }
  }
}

// One movement tick for a disc-mode player (jetpack fuel, holder slowdown, dash). Used by the server and by client prediction so they agree.
export function discMove(p, ax, ay, btn, map, isHolder) {
  p.sm = isHolder ? DISC.HOLD_SLOW : 1;
  p.hasDisc = isHolder; // a holder cannot carry the disc through goal barriers
  if (p.crease) p.sm *= DISC.CREASE_SLOW;
  if (p.stWind > 0) p.sm *= DISC.STUN_WIND_SLOW;
  const jet = hasJet(p.cls);
  if (jet) {
    const want = (btn & 1) !== 0 && p.stun <= 0 && !p.jetLock && p.fuel > 0;
    p.jetting = want;
    if (want) { p.fuel = Math.max(0, p.fuel - DISC.JET_DRAIN * DT); p.jetIdle = DISC.JET_DELAY; p.sm *= DISC.JET_SPEED; if (p.fuel <= 0) p.jetLock = true; }
    else { if (p.jetIdle > 0) p.jetIdle -= DT; else p.fuel = Math.min(1, p.fuel + DISC.JET_REGEN * DT); if (p.jetLock && p.fuel >= DISC.JET_RELOCK) p.jetLock = false; }
  } else p.jetting = false;
  return stepPlayer(p, ax, ay, jet ? 0 : btn & 1, map);
}

// Players are solid: two bodies cannot overlap. A dashing player is heavier, so it shoves the other one. Deterministic (fixed pair order).
const massOf = (p) => (p.dashT > 0 ? 2.5 : 1);
function pushApart(a, b, movB = true) {
  const dx = b.x - a.x, dy = b.y - a.y, min = PLAYER_R * 2;
  let d2 = dx * dx + dy * dy;
  if (d2 >= min * min) return;
  let d = Math.sqrt(d2), nx, ny;
  if (d < 0.001) { nx = 1; ny = 0; d = 0; } else { nx = dx / d; ny = dy / d; }
  const ma = massOf(a), mb = massOf(b), pen = min - d;
  const fa = mb / (ma + mb), fb = ma / (ma + mb);
  a.x -= nx * pen * fa; a.y -= ny * pen * fa;
  if (movB) { b.x += nx * pen * fb; b.y += ny * pen * fb; }
  const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (vn < 0) {
    const j = (-(1 + 0.2) * vn) / (1 / ma + 1 / mb);
    a.vx -= (j / ma) * nx; a.vy -= (j / ma) * ny;
    if (movB) { b.vx += (j / mb) * nx; b.vy += (j / mb) * ny; }
  }
}
function separatePlayers(g) {
  const ps = g.players;
  for (let it = 0; it < 2; it++) for (let i = 0; i < ps.length; i++) { if (!ps[i].alive) continue; for (let j = i + 1; j < ps.length; j++) if (ps[j].alive) pushApart(ps[i], ps[j]); }
}
// Client prediction: keep the local player out of the other players' last known positions.
export function separateFromOthers(me, others) {
  for (const o of others) if (o.alive && o.id !== me.id) pushApart(me, { x: o.x, y: o.y, vx: o.vx, vy: o.vy, dashT: o.dashT || 0 }, false);
}

// Only one defender may stand in their own goal crease at full speed (like Echo's single goalie): extra defenders inside it are slowed, so nobody camps the goal as a clump.
function updateCrease(g) {
  const map = g.map, cx = map.w / 2, gl = map.goalLine || 300;
  for (let t = 0; t < 2; t++) {
    const gy = t === 0 ? map.h - gl : gl, inside = [];
    for (const p of g.players) { p.crease = false; if (p.team === t && p.alive) { const dd = Math.hypot(p.x - cx, p.y - gy); if (dd < DISC.CREASE_R) inside.push({ p, dd }); } }
    inside.sort((a, b) => a.dd - b.dd || a.p.id - b.p.id);
    for (let i = 1; i < inside.length; i++) inside[i].p.crease = true;
  }
}

function consume(g, move) {
  const d = g.disc;
  for (const p of g.players) {
    if (p.bot) {
      if (move && g.phase === PHASE.ROUND) p.bot.think(g, p);
      else { p.inp.ax = 0; p.inp.ay = 0; p.inp.btn = 0; }
    } else {
      while (p.q.length > 3) p.ackSeq = p.q.shift().seq;
      const inp = p.q.shift();
      if (inp) { p.inp.ax = inp.ax; p.inp.ay = inp.ay; p.inp.btn = inp.btn; p.inp.aim = inp.aim | 0; p.ackSeq = inp.seq; }
    }
    if (!move) { p.charge = 0; p.chargeOn = false; p.jetting = false; continue; }
    p.aim = (((p.inp.aim | 0) & 255) / 256) * TAU;
    const isHolder = d.owner === p.id, btn = p.inp.btn;
    p.wrap = false;
    if (discMove(p, p.inp.ax, p.inp.ay, btn, g.map, isHolder)) g.emit(EV.DASH, p.id, 0, p.x, p.y);
    if (p.stun > 0) p.wasStun = true; else if (p.wasStun) { p.wasStun = false; if (p.whiff) p.whiff = false; else p.stunImm = DISC.STUN_IMMUNE; }
    if (p.stunImm > 0) p.stunImm = Math.max(0, p.stunImm - DT);
    if (p.stWind > 0) { if (p.stun > 0) { p.stWind = 0; p.stCd = DISC.STUN_MISS_CD / 2; } else { p.stWind -= DT; if (p.stWind <= 0) { p.stWind = 0; resolveStun(g, p); } } }
    if (p.prot > 0) p.prot = Math.max(0, p.prot - DT);
    if (p.abCd > 0) p.abCd = Math.max(0, p.abCd - DT);
    if (p.stCd > 0) p.stCd = Math.max(0, p.stCd - DT);
    if (p.ghost > 0) p.ghost = Math.max(0, p.ghost - DT);
    if (p.bashT > 0) { p.bashT = Math.max(0, p.bashT - DT); g.bashHit(p); }
    if (p.slashT > 0) { p.slashT = Math.max(0, p.slashT - DT); g.slashHit(p); }
    // charge and release
    const want = (btn & 4) !== 0;
    if (isHolder && p.stun <= 0) {
      if (want) { p.charge = Math.min(DISC.CHARGE_T, p.charge + DT); p.chargeOn = true; }
      else if (p.chargeOn) { doThrow(g, p, p.charge); p.charge = 0; p.chargeOn = false; }
    } else { p.charge = 0; p.chargeOn = false; }
    const ab = (btn & 2) !== 0;
    if (ab && !p.abHeld) discAbility(g, p);
    p.abHeld = ab;
    const st = (btn & 8) !== 0;
    if (st && !p.stHeld) startStun(g, p);
    p.stHeld = st;
    // a dashing enemy that hits the holder knocks the disc loose
    if (p.dashT > 0 && d.owner >= 0 && g.players[d.owner].team !== p.team) {
      const h = g.players[d.owner];
      if (h.prot <= 0 && h.ghost <= 0 && Math.hypot(h.x - p.x, h.y - p.y) < PLAYER_R * 2 + 6) {
        const a = Math.atan2(p.vy, p.vx);
        if (h.stunImm <= 0) { h.stun = 0.45; g.emit(EV.STUN, h.id, 5, h.x, h.y); }
        dropDisc(g, h, Math.cos(a) * DISC.DASH_KNOCK, Math.sin(a) * DISC.DASH_KNOCK);
        g.emit(EV.STEAL, p.id, h.id, h.x, h.y);
      }
    }
  }
  if (move) { separatePlayers(g); updateCrease(g); }
}

// League rules: a team has TEAM_CLOCK seconds from first control. Passes and rebounds do not refresh it. On expiry the disc pops loose, the
// other team is awarded control and the team that ran out cannot touch it for TEAM_BLOCK seconds, so stalling gives the ball away.
function teamClock(g) {
  const d = g.disc, h = holder(g), ctl = h ? h.team : d.lastTeam;
  if (d.blockT > 0) d.blockT--;
  if (ctl < 0) return;
  if (ctl !== d.tcTeam) { d.tcTeam = ctl; d.tcT = 0; }
  d.tcT += DT;
  if (d.tcT < DISC.TEAM_CLOCK) return;
  if (h) dropDisc(g, h, h.vx * 0.5, h.vy * 0.5, 2); else g.emit(EV.DROP, 255, 2, d.x, d.y);
  d.blockTeam = ctl; d.blockT = Math.round(DISC.TEAM_BLOCK * TICK);
  d.lastTeam = 1 - ctl; d.tcTeam = 1 - ctl; d.tcT = 0;
}

function updateDisc(g, live) {
  const d = g.disc, map = g.map;
  if (live && g.mode.league) teamClock(g);
  const h = holder(g);
  if (h) {
    const a = h.aim;
    d.x = h.x + Math.cos(a) * DISC.HOLD_OFF; d.y = h.y + Math.sin(a) * DISC.HOLD_OFF; d.vx = h.vx; d.vy = h.vy;
    const hp = { x: d.x, y: d.y, vx: 0, vy: 0 }; discCollide(map, hp, null); d.x = hp.x; d.y = hp.y; // a held disc never pokes through walls or barriers
    if (live) {
      d.hold += DT;
      if (d.hold >= DISC.HOLD_LIMIT) { // shot clock: the disc overheats and pops out
        const a2 = h.aim + (g.rng() - 0.5) * 0.8;
        h.stun = 0.5; g.emit(EV.STUN, h.id, 6, h.x, h.y);
        dropDisc(g, h, Math.cos(a2) * 420, Math.sin(a2) * 420, 1);
      }
    }
    return;
  }
  if (d.noCatchT > 0) d.noCatchT--;
  const prevY = d.y;
  const hits = [];
  moveDisc(map, d, DT, hits);
  const sp = Math.hypot(d.vx, d.vy);
  if (sp > DISC.MAX) { d.vx *= DISC.MAX / sp; d.vy *= DISC.MAX / sp; }
  if (hits.length) d.bounced = true;
  for (const hh of hits) g.emit(EV.BOUNCE, hh.k, Math.min(255, Math.round(hh.s / 8)), hh.x, hh.y);
  if (!live) { d.vx *= 0.94; d.vy *= 0.94; return; }
  // players: catch or bounce off
  for (const p of g.players) {
    if (!p.alive) continue;
    const dx = d.x - p.x, dy = d.y - p.y, dist = Math.hypot(dx, dy);
    if (p.stun > 0) {
      const rr = PLAYER_R + DISC.R;
      if (dist < rr && dist > 0.001) { const nx = dx / dist, ny = dy / dist; d.x = p.x + nx * rr; d.y = p.y + ny * rr; const vn = d.vx * nx + d.vy * ny; if (vn < 0) { d.vx -= (1 + DISC.PLAYER_E) * vn * nx; d.vy -= (1 + DISC.PLAYER_E) * vn * ny; g.emit(EV.BOUNCE, 3, Math.min(255, Math.round(sp / 8)), d.x, d.y); } }
      continue;
    }
    if (dist > PLAYER_R + DISC.R + DISC.CATCH_PAD) continue;
    if (d.noCatch === p.id && d.noCatchT > 0) continue;
    if (d.blockT > 0 && d.blockTeam === p.team) continue; // league: the team whose clock ran out cannot take it straight back
    catchDisc(g, p, d.lastTeam >= 0 && d.lastTeam !== p.team);
    return;
  }
  // goals: the disc must CROSS the goal line from the front (field side) inside the mouth. Entering from the side or the back never scores.
  const cx = map.w / 2, hw = (map.goalW || 320) / 2, gl = map.goalLine || 300;
  if (Math.abs(d.x - cx) < hw) {
    let scorer = -1;
    if (prevY > gl && d.y <= gl) scorer = 0; else if (prevY < map.h - gl && d.y >= map.h - gl) scorer = 1;
    if (scorer >= 0) {
      const goalY = scorer === 0 ? gl : map.h - gl, pts = Math.abs(d.relY - goalY) > DISC.BUBBLE ? DISC.FAR_PTS : DISC.NEAR_PTS;
      g.score[scorer] += pts; g.winner = scorer; g.phaseTick = g.tick;
      g.emit(EV.POINTS, scorer, pts, d.x, d.y);
      g.emit(EV.GOAL, scorer, d.last >= 0 && g.players[d.last] && g.players[d.last].team === scorer ? d.last : 255, d.x, d.y);
      d.vx *= 0.25; d.vy *= 0.25;
      for (const p of g.players) { p.charge = 0; p.chargeOn = false; }
      if (g.mode.league ? g.golden : g.score[scorer] >= g.winRounds) { g.phase = PHASE.MATCH_END; g.matchWinner = scorer; g.emit(EV.MATCH_END, scorer); }
      else { g.phase = PHASE.ROUND_END; g.emit(EV.ROUND_END, scorer); }
    }
  }
}

// Called from Game.step() for disc mode.
export function stepDisc(g) {
  g.tick++;
  g.events.length = 0;
  const phase = g.phase;
  if (phase === PHASE.LOBBY) return;
  if (phase === PHASE.COUNT) {
    g.roundTicks = 0;
    consume(g, false);
    updateDisc(g, false);
    if (g.tick - g.phaseTick >= 2 * TICK) { g.phase = PHASE.ROUND; g.phaseTick = g.tick; g.emit(EV.ROUND_START, g.round); }
    return;
  }
  g.roundTicks++;
  const live = phase === PHASE.ROUND;
  consume(g, true);
  updateDisc(g, live);
  if (live && g.mode.league && g.phase === PHASE.ROUND && ++g.leagueTicks >= DISC.LEAGUE_SECONDS * TICK) {
    const lead = g.score[0] === g.score[1] ? -1 : g.score[0] > g.score[1] ? 0 : 1;
    if (lead >= 0) { g.phase = PHASE.MATCH_END; g.winner = g.matchWinner = lead; g.phaseTick = g.tick; g.emit(EV.MATCH_END, lead); }
    else if (!g.golden) { g.golden = true; g.emit(EV.OVERTIME); } // tied at the buzzer: next goal wins
  }
  if (!live) {
    const len = phase === PHASE.ROUND_END ? 3 * TICK : 10 * TICK;
    if (g.tick - g.phaseTick >= len) {
      if (phase === PHASE.ROUND_END) g.startCountdown();
      else { g.phase = PHASE.LOBBY; g.phaseTick = g.tick; }
    }
  }
}
