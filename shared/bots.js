// Tiered bots for the LASER modes. Every tier uses the same movement rules as a human (no cheating: same speed, dash, abilities).
// Tiers differ in reaction time, lookahead, steering precision, ability use and teamwork:
//   coord 0: every bot for itself, 1: team planner gives each bot its own task, 2: planner also reads timing/exposure and keeps roles apart.
// Movement is a rollout search: each decision simulates ~25 candidate headings with the real movement code against exact future
// beam positions (closed form), the squeeze walls, meteor markers and the overtime laser switch, then picks the best.
import { DT, TICK, PLAYER_R, BEAM_HALF, PAD_R, computeBeams, distToSeg, lethalTo, stepPlayer, insetAt, PICKUP, SURGE_PERIOD, STRIKE_R, solidsOf, mulberry32 } from './sim.js';
import { ABILITY } from './classes.js';
import { W, H } from './maps.js';
import { DiscBot } from './discbot.js';
import { randomLook } from './faces.js';
import { modeByKey } from './modes.js';

// Picks the right bot brain for the mode.
export const createBot = (tier, mode) => (modeByKey(mode).disc ? new DiscBot(tier) : new Bot(tier));

// react = ticks between decisions (60 ticks = 1 s), horizon = rollout length in ticks, stepTicks = beam sample spacing (>1 = stale, imprecise),
// noise = steering noise, margin = how far from a beam it likes to stay, blind = chance to skip a decision (a lapse),
// jitter = log-spread of the time between decisions (human timing is never a metronome).
export const TIERS = [
  { name: 'Rookie', react: 22, horizon: 14, stepTicks: 3, dirs: 8, noise: 0.9, dash: 0, nodes: 0.3, pickups: 0.1, revive: 0, ability: 0, coord: 0, margin: 0, blind: 0.12, aware: 0, caution: 0, contest: 0, threat: 0, padReact: 10, jitter: 0.35 },
  { name: 'Regular', react: 13, horizon: 22, stepTicks: 2, dirs: 12, noise: 0.55, dash: 0.3, nodes: 0.65, pickups: 0.4, revive: 0.45, ability: 0.3, coord: 1, margin: 4, blind: 0.06, aware: 0.4, caution: 0.5, contest: 0, threat: 0.2, padReact: 7, jitter: 0.3 },
  { name: 'Pro', react: 11, horizon: 34, stepTicks: 1, dirs: 24, noise: 0.5, dash: 0.5, nodes: 0.95, pickups: 0.8, revive: 0.85, ability: 0.8, coord: 1, margin: 10, blind: 0.02, aware: 0.8, caution: 0.5, contest: 0, threat: 0.5, padReact: 6, jitter: 0.25 },
  { name: 'Legend', react: 5, horizon: 22, stepTicks: 1, dirs: 24, noise: 0.35, dash: 1, nodes: 1, pickups: 1, revive: 1, ability: 1, coord: 2, margin: 10, blind: 0.02, aware: 1, caution: 0.5, contest: 0, threat: 1, padReact: 3, jitter: 0.2 },
];

const ghost = { x: 0, y: 0, vx: 0, vy: 0, face: 0, haste: 0, dashT: 0, dashCd: 0, grace: 0 };
const vic = { x: 0, y: 0, vx: 0, vy: 0, face: 0, haste: 0, dashT: 0, dashCd: 0, grace: 0 };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const HIT = PLAYER_R * 0.8 + BEAM_HALF;
const dirTables = {};
const dirTable = (n) => dirTables[n] || (dirTables[n] = Array.from({ length: n }, (_, d) => { const a = (d / n) * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; }));

// distance that respects wall wrap (the shorter way round) while players can wrap
const wrapping = (game) => (game._wrapTick === game.tick ? game._wrapNow : ((game._wrapTick = game.tick), (game._wrapNow = game.wrapOn() && !game.overtime)));
function wdist(game, ax, ay, bx, by) {
  let dx = Math.abs(ax - bx), dy = Math.abs(ay - by);
  if (wrapping(game)) { if (dx > W / 2) dx = W - dx; if (dy > H / 2) dy = H - dy; }
  return Math.hypot(dx, dy);
}

// Surge mutator: from 10s to 12s of every 12s cycle all lasers burn everyone. Bots plan around it.
const surgeAt = (game, rt) => game.mutator === 1 && ((rt / TICK) % SURGE_PERIOD) >= 10;
function neutralColors(game) {
  if (!game._neutral || game._neutral.length !== game.emColor.length) game._neutral = game.emColor.map(() => 2);
  const n = game._neutral, c = game.emColor;
  n.spd = c.spd; n.rev = c.rev; n.lag = c.lag; n.frz = c.frz; n.tNow = c.tNow; n.gap = c.gap;
  return n;
}
// Laser colours as they will be `rt` ticks into the round: the sudden-death switch to neutral and the Color Swap mutator are known in advance.
function colorsAt(game, rt) {
  const c = game.emColor;
  if (!game.overtime && rt > game.otTicks) return neutralColors(game);
  if (game.mutator === 5 && rt >= 1200 && game.roundTicks < 1200 && !game.overtime) {
    const s = game._swap && game._swap.tick === game.tick ? game._swap : (game._swap = c.map((v) => (v < 2 ? v ^ 1 : v)));
    s.tick = game.tick; s.spd = c.spd; s.rev = c.rev; s.lag = c.lag; s.frz = c.frz; s.tNow = c.tNow; s.gap = c.gap;
    return s;
  }
  return surgeAt(game, rt) ? neutralColors(game) : c;
}

// Beam frames for the next H ticks, computed once per game tick and shared by every bot, then filtered per team.
function lethalFrames(game, S, H_, team) {
  const cache = game._bf || (game._bf = {});
  const key = S + '_' + H_;
  let c = cache[key];
  if (!c || c.tick !== game.tick) {
    c = cache[key] = { tick: game.tick, raw: c ? c.raw : [], lethal: [null, null] };
    for (let k = 1; k <= H_; k += S) {
      const arr = c.raw[k] || (c.raw[k] = []);
      const rt = game.roundTicks + k - 1; // the beams the sim uses on the k-th tick from now (this tick counts as k=1: bots move before the kill check)
      arr.n = computeBeams(game.map, rt * DT, colorsAt(game, rt), arr);
    }
  }
  if (!c.lethal[team]) {
    c.lethal[team] = [];
    for (let k = 1; k <= H_; k += S) {
      const out = []; const fr = c.raw[k];
      for (let i = 0; i < fr.n; i++) if (lethalTo(fr[i].c, team)) { const b = fr[i]; b.minx = Math.min(b.x1, b.x2); b.maxx = Math.max(b.x1, b.x2); b.miny = Math.min(b.y1, b.y2); b.maxy = Math.max(b.y1, b.y2); out.push(b); }
      c.lethal[team][k] = out;
    }
  }
  return c.lethal[team];
}

// ---- shared team knowledge: beams at a few moments ahead, used to judge how exposed a spot will be when someone gets there ----
const AHEAD = [6, 14, 24, 36, 54];
function planFrames(game) {
  if (game._pf && game._pf.tick === game.tick) return game._pf;
  const pf = game._pf || (game._pf = { frames: AHEAD.map(() => []), n: [] });
  pf.tick = game.tick;
  AHEAD.forEach((a, i) => { const rt = game.roundTicks + a - 1; pf.n[i] = computeBeams(game.map, rt * DT, colorsAt(game, rt), pf.frames[i]); });
  return pf;
}
// distance from (x,y) to the nearest beam that kills `team`, `ticks` from now (nearest sampled moment)
function exposure(game, team, x, y, ticks = 18) {
  const pf = planFrames(game);
  let bi = 0;
  for (let i = 1; i < AHEAD.length; i++) if (Math.abs(AHEAD[i] - ticks) < Math.abs(AHEAD[bi] - ticks)) bi = i;
  let m = 999;
  const arr = pf.frames[bi];
  for (let i = 0; i < pf.n[bi]; i++) { const b = arr[i]; if (lethalTo(b.c, team)) { const d = distToSeg(x, y, b); if (d < m) m = d; } }
  return m;
}
// worst (smallest) exposure over the moments around an arrival time
const arrivalExposure = (game, team, x, y, ticks) => Math.min(exposure(game, team, x, y, ticks * 0.8), exposure(game, team, x, y, ticks * 1.15 + 6));

const inSolid = (map, x, y, r) => {
  for (const s of solidsOf(map)) {
    if (s.t === 'c') { if (Math.hypot(x - s.x, y - s.y) < s.r + r) return true; }
    else if (s.t === 'r') { if (Math.abs(x - s.x) < s.w / 2 + r && Math.abs(y - s.y) < s.h / 2 + r) return true; }
  }
  return false;
};

// The tasks a team can work on right now, each with a value. Captures flip lasers (what wins rounds), revives bring a player back, power-ups help.
function tasksFor(game, team) {
  const out = [];
  const foes = game.players.filter((q) => q.alive && q.team !== team);
  let ours = 0, hostile = 0, enemyCol = 0;
  game.emColor.forEach((c) => { if (c === 3) return; if (c === team) ours++; else { hostile++; if (c < 2) enemyCol++; } });
  const behind = hostile > ours;
  if (!game.overtime) game.nodeOn.forEach((on, i) => {
    if (!on) return;
    const pd = game.map.pads[i];
    let gain = 0, deny = 0;
    for (const e of pd.link) {
      const c = game.emColor[e];
      if (c === 3 && game.mutator !== 9) continue;
      if (c === team) { deny += 18; continue; }
      gain += c < 2 ? 85 : lethalTo(c, team) ? 65 : 40; // flipping an enemy beam both removes a threat and makes a weapon
    }
    let v = gain > 0 ? 150 + gain : -1;
    if (gain === 0 && deny > 0 && foes.length) { // nothing to gain: only worth standing on if an enemy is about to take our lasers
      const near = foes.reduce((m, q) => Math.min(m, wdist(game, q.x, q.y, pd.x, pd.y)), 999);
      if (near < 260) v = 90 + deny;
    }
    if (v > 0) out.push({ key: 'n' + i, kind: 'node', x: pd.x, y: pd.y, idx: i, value: v });
  });
  for (const k of game.pickups) {
    if (k.kind >= 3 && k.kind <= 7) {
      if (k.kind === 3 || k.kind === 4) { if (k.kind - 3 === team) out.push({ key: 'k' + k.id, kind: 'revive', x: k.x, y: k.y, value: 480, life: k.life }); }
      continue;
    }
    let v;
    if (k.kind >= 8) {
      const nf = foes.length;
      v = { 8: behind ? 150 : 50, 9: behind ? 175 : 40, 10: behind ? 160 : 60, 11: nf >= 2 ? 200 : nf === 1 ? 150 : 40, 12: game.wrapOn() ? 90 : -1, 13: behind ? 70 + (hostile - ours) * 55 : -1, 14: 170 }[k.kind] ?? 100;
      if (game.overtime && (k.kind === 13 || k.kind === 12)) v = -1;
    } else if (k.kind === PICKUP.SHIELD) v = game.mutator === 6 ? 260 : 230;
    else if (k.kind === PICKUP.HASTE) v = 160;
    else v = enemyCol > ours ? 140 + (enemyCol - ours) * 70 : -1; // prism swaps team colours: only good when the enemy owns more lasers
    if (v > 0) out.push({ key: 'k' + k.id, kind: 'pickup', x: k.x, y: k.y, value: v });
  }
  return out;
}

// Safe stand-by spot for a bot with nothing to capture: out of the beams, away from mates and their goals, near the middle when the walls close.
function station(game, p, bot, taken) {
  const T = bot.tier, rnd = bot.rnd;
  const ins = Math.min(insetAt(game.roundTicks + 60, game.otTicks), 380);
  const x0 = ins + 90, x1 = W - ins - 90, y0 = ins + 80, y1 = H - ins - 80;
  const squeezing = game.overtime || game.roundTicks + 300 > game.otTicks;
  let bs = -1e9, bx = W / 2, by = H / 2;
  const n = T.coord >= 1 ? 12 : 6;
  for (let i = 0; i < n; i++) {
    const x = x0 < x1 ? x0 + rnd() * (x1 - x0) : W / 2, y = y0 < y1 ? y0 + rnd() * (y1 - y0) : H / 2;
    if (inSolid(game.map, x, y, 34)) continue;
    let near = 500;
    for (const a of taken) near = Math.min(near, wdist(game, a.x, a.y, x, y));
    let s = near * 0.5 - wdist(game, p.x, p.y, x, y) * 0.25 + rnd() * 40;
    if (T.coord >= 1) s += Math.min(arrivalExposure(game, p.team, x, y, Math.max(10, wdist(game, p.x, p.y, x, y) / 5.6)), 200) * 0.6;
    if (squeezing && T.aware > 0) s -= Math.hypot(x - W / 2, (y - H / 2) * 1.6) * (game.overtime ? 0.7 : 0.25) * T.aware;
    if (s > bs) { bs = s; bx = x; by = y; }
  }
  return { x: bx, y: by, kind: 'patrol', key: 'w' + ((bx / 50) | 0) + '_' + ((by / 50) | 0) };
}

function teamPlan(game, team, bots) {
  const cache = game._plan || (game._plan = [null, null]);
  const c = cache[team];
  const mask = bots.reduce((m, b) => m * 31 + b.id + 1, 7) + '|' + game.pickups.length + '|' + game.nodeOn.map((x) => +x).join('');
  const ttl = bots[0] && bots[0].bot.tier.coord >= 2 ? 8 : 16;
  if (c && c.mask === mask && game.tick - c.tick < ttl) return c;
  const tasks = tasksFor(game, team);
  const hasEnemy = game.players.some((q) => q.alive && q.team !== team);
  const pairs = [];
  for (const b of bots) {
    const T = b.bot.tier;
    for (const t of tasks) {
      if ((b.bot.ban[t.key] || 0) > game.roundTicks) continue;
      const d = wdist(game, b.x, b.y, t.x, t.y);
      if (t.kind === 'revive' && d / 5.6 + 8 > t.life) continue; // the marker would be gone before we get there
      let s = t.value - d * 0.35;
      const held = b.bot.goal && b.bot.goal.key === t.key;
      const committed = held && t.kind === 'node' && d < 150;
      if (held) s += committed ? 300 : 45; // stick with a goal instead of dithering between two; a bot closing in on a pad keeps it
      const e = arrivalExposure(game, team, t.x, t.y, Math.max(6, d / 5.6));
      const mult = committed ? 0 : T.caution;
      if (t.kind === 'revive') { if (e < 20) s -= 260 * mult; else if (e < 50) s -= 80 * mult; } // the reviver must not die on the marker
      else s -= (e < 30 ? 200 : e < 80 ? 60 : 0) * mult * (t.kind === 'node' ? 0.75 : 1);
      if (hasEnemy && t.kind === 'node' && T.aware >= 0.8 && !committed) { // do not walk into a race an enemy is already winning (unless it is a pad we must deny anyway)
        let ed = 999;
        for (const q of game.players) if (q.alive && q.team !== team) ed = Math.min(ed, wdist(game, q.x, q.y, t.x, t.y));
        if (ed < d - 80) s -= 70;
      }
      if (T.coord >= 2 && hasEnemy && t.kind === 'node') { // contested node: do not walk alone into three enemies
        let foesNear = 0;
        for (const q of game.players) if (q.alive && q.team !== team && wdist(game, q.x, q.y, t.x, t.y) < d - 80) foesNear++;
        s -= foesNear * T.contest;
      }
      if (!committed) {
        const bb = b.bot;
        if (t.kind === 'node' && !bb.roll(t.key, T.nodes)) continue;
        if (t.kind === 'revive' && !bb.roll(t.key, T.revive)) continue;
        if (t.kind === 'pickup' && !bb.roll(t.key, T.pickups)) continue;
      }
      pairs.push({ b, t, s });
    }
  }
  pairs.sort((x, y) => y.s - x.s);
  const assign = {}, used = new Set();
  for (const { b, t, s } of pairs) {
    if (assign[b.id] || used.has(t.key) || s < -60) continue;
    assign[b.id] = t; used.add(t.key);
  }
  // Bots left without a task become holders/flankers: each gets its own stand-by spot, away from the others and their goals.
  const taken = bots.map((b) => (assign[b.id] ? assign[b.id] : b));
  const spots = {};
  for (const b of bots) if (!assign[b.id]) { const st = station(game, b, b.bot, taken); spots[b.id] = st; taken.push(st); }
  const res = { tick: game.tick, mask, assign, spots };
  cache[team] = res;
  return res;
}

// Random class and skin for a bot (classes weighted so the lineup stays varied).
export function botLoadout() {
  const r = Math.random();
  const cls = r < 0.1 ? 0 : 1 + Math.floor(Math.random() * 6);
  return { cls, ...randomLook() };
}

let botSerial = 0;

export class Bot {
  constructor(tier) {
    this.tier = typeof tier === 'object' ? tier : TIERS[Math.max(0, Math.min(3, tier))];
    this.tierIndex = Math.max(0, TIERS.indexOf(this.tier));
    this.frames = [];
    this.rnd = mulberry32(0x9e3779b1 * ++botSerial + this.tierIndex); // own random stream: runs are reproducible and bots never touch the sim's rng
    this.seeded = false;
    this.reset();
  }

  reset(game, p) {
    if (game && p && !this.seeded) { this.seeded = true; this.rnd = mulberry32(((game.rng() * 4294967296) >>> 0) ^ Math.imul(p.id + 1, 0x85ebca6b)); }
    this.tempo = 0.88 + 0.24 * this.rnd(); // personal pace: some bots are a little quicker, some a little slower, within the tier
    this.cool = Math.floor(this.rnd() * this.tier.react) + 6; this.ax = 0; this.ay = 0; this.btn = 0; this.ab = 0;
    this.goal = null; this.goalCool = 0; this.ban = {}; this.rolls = {}; this.nearPad = false; this.stillT = 0; this.prevD = -1; this.noiseV = []; this.noiseT = 0;
    this.die = -1;
  }

  think(game, p) {
    const T = this.tier;
    this.watchdog(game, p);
    p.inp.ax = this.ax; p.inp.ay = this.ay; p.inp.btn = 0;
    if (this.btn) { p.inp.btn |= 1; this.btn = 0; }
    if (this.ab) { p.inp.btn |= 2; this.ab = 0; }
    if (--this.cool > 0) return;
    // Human timing: the gap to the next decision varies around the tier's reaction time (lognormal, same mean) and each bot has its own tempo.
    this.cool = Math.max(2, Math.round((this.nearPad ? Math.min(T.react, T.padReact) : T.react) * this.tempo * this.lognormal(T.jitter ?? 0.25))); // fine control while closing in on a pad
    this.decide(game, p);
    p.inp.ax = this.ax; p.inp.ay = this.ay;
    if (this.btn) { p.inp.btn |= 1; this.btn = 0; }
    if (this.ab) { p.inp.btn |= 2; this.ab = 0; }
  }

  // Multiplier with mean 1 and log-spread `sigma`, clamped so one unlucky roll never freezes or machine-guns a bot.
  lognormal(sigma) {
    const u1 = Math.max(1e-9, this.rnd()), u2 = this.rnd();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return Math.min(2.4, Math.max(0.45, Math.exp(sigma * z - (sigma * sigma) / 2)));
  }

  // Drops goals that vanished or that the bot has been stuck on, and bans them for a few seconds.
  watchdog(game, p) {
    const g = this.goal;
    if (!g) return;
    const gone = (g.kind === 'node' && !game.nodeOn[g.idx]) || ((g.kind === 'pickup' || g.kind === 'revive') && !game.pickups.some((k) => 'k' + k.id === g.key))
      || (g.kind === 'patrol' && dist(p, g) < 50);
    this.stillT = Math.hypot(p.vx, p.vy) < 25 && p.stun <= 0 ? this.stillT + 1 : 0;
    // Waiting beside (or on) a pad for a beam to pass, or holding a pad an enemy also stands on, is purposeful: give it much longer before calling it stuck.
    const nearPad = g.kind === 'node' && game.nodeOn[g.idx] && dist(p, g) < PAD_R * 2.5;
    if (this.stillT > (nearPad && dist(p, g) < PAD_R + 12 ? 150 : nearPad ? 60 : 36)) { this.ban[g.key] = game.roundTicks + 200; this.goal = null; this.stillT = 0; return; }
    if (gone) { this.goal = null; this.stillT = 0; }
  }

  // A bot's "do I bother with this task" coin flip is made once per task, not every re-plan (re-rolling made it drop and retake pads every few ticks).
  roll(key, prob) {
    if (prob >= 1) return true;
    const r = this.rolls[key];
    return r !== undefined ? r : (this.rolls[key] = this.rnd() < prob);
  }

  pickGoal(game, p) {
    const T = this.tier;
    // Committed: once close to a live pad, keep it until it is captured, expires or the bot gets banned off it (no re-planning mid-approach).
    const cg = this.goal;
    if (cg && cg.kind === 'node' && game.nodeOn[cg.idx] && dist(p, cg) < 150 && (this.ban[cg.key] || 0) <= game.roundTicks) return;
    if (this.goal && --this.goalCool > 0) return;
    this.goalCool = T.coord >= 1 ? 8 : 25 + Math.floor(this.rnd() * 25);
    const team = p.team, rnd = this.rnd;
    let task = null;
    if (T.coord >= 1) {
      const mates = game.players.filter((q) => q.team === team && q.alive && q.bot);
      const plan = teamPlan(game, team, mates);
      task = plan.assign[p.id] || null;
      if (!task && plan.spots[p.id]) {
        const st = plan.spots[p.id];
        if (!(this.goal && this.goal.kind === 'patrol' && dist(p, this.goal) >= 50 && dist(this.goal, st) < 150)) this.goal = st; // keep walking to the old spot if the new one is about the same
        return;
      }
    } else {
      let bs = 0;
      for (const t of tasksFor(game, team)) {
        if ((this.ban[t.key] || 0) > game.roundTicks) continue;
        if ((t.kind === 'node' && !this.roll(t.key, T.nodes)) || (t.kind === 'pickup' && !this.roll(t.key, T.pickups)) || (t.kind === 'revive' && !this.roll(t.key, T.revive))) continue;
        const s = t.value - dist(p, t) * 0.35;
        if (s > bs) { bs = s; task = t; }
      }
    }
    if (task) { this.goal = { x: task.x, y: task.y, kind: task.kind, key: task.key, idx: task.idx }; return; }
    const allies = game.players.filter((q) => q !== p && q.team === team && q.alive);
    this.goal = station(game, p, this, allies);
  }

  // Would a victim at `q` die if shoved/stunned like this? Simulates its movement against the beams that kill its team and the closing walls.
  doomed(game, q, vx, vy, dashT, stun, ticks, LFq, S) {
    if (q.shield || q.grace > 0 || q.ghost > 0) return false;
    Object.assign(vic, { x: q.x, y: q.y, vx, vy, face: q.face, haste: 0, dashT, dashCd: 1, grace: 0, sm: 1, cls: q.cls, stun, wrap: q.wrap, wrapped: false });
    for (let k = 1; k <= ticks; k++) {
      stepPlayer(vic, 0, 0, 0, game.map);
      const ins = insetAt(game.roundTicks + k - 1, game.otTicks);
      if (ins > 0 && (vic.x < ins + 2 || vic.x > W - ins - 2 || vic.y < ins + 2 || vic.y > H - ins - 2)) return true;
      const fr = LFq[1 + Math.floor((k - 1) / S) * S];
      if (fr) for (let i = 0; i < fr.length; i++) if (distToSeg(vic.x, vic.y, fr[i]) < HIT) return true;
    }
    return false;
  }

  // A dash-like move of ours (bash/slash) along our facing: does it stay clear of beams that kill us?
  moveSafe(game, p, speed, dashT, LF, S, ticks) {
    if (p.ghost > 0) return true;
    Object.assign(ghost, { x: p.x, y: p.y, vx: Math.cos(p.face) * speed, vy: Math.sin(p.face) * speed, face: p.face, haste: p.haste, dashT, dashCd: 1, grace: 0, sm: p.sm || 1, cls: p.cls, stun: 0, wrap: p.wrap, wrapped: false });
    const ax = Math.round(Math.cos(p.face) * 127), ay = Math.round(Math.sin(p.face) * 127);
    for (let k = 1; k <= ticks; k++) {
      stepPlayer(ghost, ax, ay, 0, game.map);
      const ins = insetAt(game.roundTicks + k - 1, game.otTicks);
      if (ins > 0 && (ghost.x < ins + 6 || ghost.x > W - ins - 6 || ghost.y < ins + 6 || ghost.y > H - ins - 6)) return false;
      if (k <= p.grace * TICK) continue;
      const fr = LF[1 + Math.floor((k - 1) / S) * S];
      if (fr) for (let i = 0; i < fr.length; i++) if (distToSeg(ghost.x, ghost.y, fr[i]) < HIT + 6) return false;
    }
    return true;
  }

  // Will a stationary enemy at q be hit by a beam that kills it (or a closing wall) within `secs`? Sampled; used for the stuns.
  stunnedAndHit(game, q, secs) {
    if (q.shield || q.grace > 0 || q.ghost > 0) return false;
    const arr = this._tmp || (this._tmp = []);
    for (let s = 0.3; s <= secs + 0.01; s += 0.3) {
      const rt = game.roundTicks + Math.round(s * TICK);
      const n = computeBeams(game.map, rt * DT, colorsAt(game, rt), arr);
      for (let i = 0; i < n; i++) if (lethalTo(arr[i].c, q.team) && distToSeg(q.x, q.y, arr[i]) < HIT + 4) return true;
      const ins = insetAt(rt, game.otTicks);
      if (ins > 0 && (q.x < ins + 4 || q.x > W - ins - 4 || q.y < ins + 4 || q.y > H - ins - 4)) return true;
    }
    return false;
  }

  spotSafe(game, x, y, LF, S, k0, k1) {
    for (let k = k0; k <= k1; k += 4) {
      const fr = LF[1 + Math.floor((k - 1) / S) * S];
      if (fr) for (let i = 0; i < fr.length; i++) if (distToSeg(x, y, fr[i]) < HIT + 14) return false;
      const ins = insetAt(game.roundTicks + k - 1, game.otTicks);
      if (ins > 0 && (x < ins + 20 || x > W - ins - 20 || y < ins + 20 || y > H - ins - 20)) return false;
    }
    return true;
  }

  // Decides whether to trigger the class ability this decision. `die` is the tick at which the best planned move still kills us (-1 = safe).
  chooseAbility(game, p, die, LF, S, H_) {
    const T = this.tier, rnd = this.rnd;
    if (p.cls === 0 || p.abCd > 0 || p.stun > 0) return false;
    if (rnd() > T.ability) return false;
    const foes = game.players.filter((q) => q.alive && q.team !== p.team);
    const fx = Math.cos(p.face), fy = Math.sin(p.face);
    const smart = T.aware >= 0.8;
    const front = (q, range, cone) => { const d = dist(p, q); return d < range && ((q.x - p.x) * fx + (q.y - p.y) * fy) / (d || 1) > cone; };
    switch (p.cls) {
      case 1: { // bash: shove an enemy into a beam
        for (const q of foes) {
          if (q.stun > 0 || !front(q, ABILITY.BASH_RANGE - 8, 0.6)) continue;
          if (!smart) return true;
          const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1;
          const LFq = lethalFrames(game, S, H_, q.team);
          if (this.doomed(game, q, (dx / d) * ABILITY.BASH_PUSH, (dy / d) * ABILITY.BASH_PUSH, 0.3, ABILITY.BASH_STUN, 40, LFq, S) && this.moveSafe(game, p, 800, 0.22, LF, S, 14)) return true;
          const g = this.goal;
          if (g && g.kind === 'node' && dist(q, g) < PAD_R + 10 && dist(p, g) < PAD_R + 70 && this.moveSafe(game, p, 800, 0.22, LF, S, 14)) return true; // shove an enemy off our pad
        }
        return false;
      }
      case 6: { // slash: a 2 s stun is a death sentence if one of our beams reaches the victim, and it also shuts down a node contest
        for (const q of foes) {
          if (q.stun > 0 || !front(q, smart ? 140 : 95, smart ? 0.95 : 0.5)) continue;
          if (!smart) return true;
          if (!this.moveSafe(game, p, ABILITY.SLASH_SPEED, ABILITY.SLASH_DASH, LF, S, 16)) continue;
          const g = this.goal;
          if (this.stunnedAndHit(game, q, ABILITY.SLASH_STUN) && (!g || g.kind !== 'node' || dist(p, g) > 120 || dist(q, g) < 160)) return true;
          if (g && g.kind === 'node' && dist(q, g) < PAD_R + 10 && dist(p, g) < PAD_R + 70) return true; // an enemy is sitting on our pad: knock him off
        }
        return false;
      }
      case 2: { // ghost: phase when about to be hit, or to run a node that sits in the beams
        if (die >= 0 && die < (smart ? 34 : 26)) return true;
        const g = this.goal;
        if (smart && g && g.kind === 'node' && die < 0) { const d = dist(p, g); if (d < 330 && d > 120 && arrivalExposure(game, p.team, g.x, g.y, d / 5.6) < 22) return true; }
        return false;
      }
      case 3: { // shock: stun everyone close, when that matters
        const near = foes.filter((q) => dist(p, q) < ABILITY.SHOCK_RADIUS - 10);
        if (near.length >= 2) return die < 0 || smart;
        if (near.length === 1 && T.coord >= 1) return die < 0 && (!smart || this.stunnedAndHit(game, near[0], ABILITY.SHOCK_STUN) || (!!this.goal && this.goal.kind === 'node' && dist(near[0], this.goal) < 150));
        return false;
      }
      case 5: { // hack: the sim recolours the NEAREST hostile emitter, so fire when that one is worth taking
        let bd = 1e9, bc = -1;
        game.map.emitters.forEach((e, i) => {
          const c = game.emColor[i];
          if ((c === 3 && game.mutator !== 9) || c === p.team) return;
          if (e.appear && game.roundTicks < e.appear * TICK) return;
          const d = Math.hypot(e.x - p.x, e.y - p.y);
          if (d < bd) { bd = d; bc = c; }
        });
        if (bc < 0 || bd > ABILITY.HACK_RANGE - 30) return false;
        if (!smart) return true;
        const val = bc < 2 ? 3 : bc === 2 ? 2 : 1;
        return val >= 2 && (game.overtime || game.roundTicks > 60);
      }
      case 4: { // warp: drop a beacon in a safe spot before going out, jump back when in trouble
        const b = p.beacon ? game.pickups.find((k) => k.id === p.beacon) : null;
        if (!b) {
          if (p.beacon || die >= 0) return false;
          if (!smart) return rnd() < 0.15;
          const g = this.goal;
          return rnd() < 0.08 || (!!g && (g.kind === 'node' || g.kind === 'revive') && dist(p, g) > 220 && arrivalExposure(game, p.team, p.x, p.y, 30) > 70);
        }
        if (die >= 0 && die < (smart ? 50 : 40)) return true; // arrival comes with a second of laser immunity, so the spot only needs to be a spot
        if (!this.spotSafe(game, b.x, b.y, LF, S, 6, 50)) return false;
        const g = this.goal;
        if (!smart) return !!g && dist(b, g) + 280 < dist(p, g);
        if (g && (g.kind === 'node' || g.kind === 'revive') && dist(p, g) < 60) return false;
        return (b.life < 40 && dist(p, b) > 160) || (!!g && g.kind === 'node' && dist(p, g) > 180 && dist(b, g) + 300 < dist(p, g));
      }
      default: return false;
    }
  }

  // Ability-driven goals: a Thief walks into range of a good emitter, melee classes close in on an enemy they can wreck.
  offenceGoal(game, p) {
    const T = this.tier;
    if (T.aware < 0.8 || p.abCd > 0 || p.stun > 0 || (this.goal && this.goal.kind === 'revive')) return null;
    if (p.cls === 5) {
      let bd = 1e9, bi = -1;
      game.map.emitters.forEach((e, i) => {
        const c = game.emColor[i];
        if ((c === 3 && game.mutator !== 9) || c === p.team) return;
        if (e.appear && game.roundTicks < e.appear * TICK) return;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d < bd) { bd = d; bi = i; }
      });
      if (bi < 0 || bd < ABILITY.HACK_RANGE - 45 || bd > 760) return null;
      const e = game.map.emitters[bi], a = Math.atan2(p.y - e.y, p.x - e.x), r = ABILITY.HACK_RANGE - 90;
      return { x: Math.max(60, Math.min(W - 60, e.x + Math.cos(a) * r)), y: Math.max(60, Math.min(H - 60, e.y + Math.sin(a) * r)), kind: 'hack', key: 'h' + bi };
    }
    if (p.cls === 1 || p.cls === 6 || p.cls === 3) {
      let best = null, bs = 200;
      for (const q of game.players) {
        if (!q.alive || q.team === p.team) continue;
        const d = dist(p, q);
        if (d > 300 || q.stun > 0 || q.shield) continue;
        let s = 300 - d;
        if (this.stunnedAndHit(game, q, 1.2) || arrivalExposure(game, q.team, q.x, q.y, 18) < 40) s += 160;
        if (s > bs) { bs = s; best = q; }
      }
      if (best) return { x: best.x, y: best.y, kind: 'hunt', key: 'x' + best.id };
    }
    return null;
  }

  decide(game, p) {
    const T = this.tier, rnd = this.rnd;
    this.pickGoal(game, p);
    const ng = this.goal && this.goal.kind === 'node' && game.nodeOn[this.goal.idx] ? this.goal : null; // the pad we are going for
    const dpad = ng ? wdist(game, p.x, p.y, ng.x, ng.y) : 1e9;
    this.nearPad = dpad < 170;
    const S = T.stepTicks, H_ = this.nearPad ? Math.min(T.horizon, 22) : T.horizon; // the last stretch to a pad only needs the next third of a second
    const t0 = game.roundTicks;
    // Beam positions are sampled every S ticks (high tiers S=1 = exact; Rookie reacts to stale positions), computed once per game tick
    // for the whole table and pre-filtered to the beams that can hurt this team.
    const LF = lethalFrames(game, S, H_, p.team);
    const goal = (dpad < 150 ? null : this.offenceGoal(game, p)) || this.goal;
    const nz = dpad < 150 ? 0.15 : 1; // close to a pad: steer precisely, no random wobble
    const mates = game.players.filter((q) => q !== p && q.alive && q.team === p.team);
    const strikes = game.pickups.filter((k) => k.kind === PICKUP.STRIKE);
    const wrapOn = wrapping(game);
    const nd = T.dirs, dirs = dirTable(nd);
    const invul = Math.ceil(Math.max(p.grace, p.ghost) * TICK); // ticks in which lasers cannot hurt us (shield grace, Ghost phase, warp arrival)
    const ins1 = insetAt(t0 + H_ - 1, game.otTicks);
    const closing = ins1 > 0;
    const dscale = H_ > 32 ? 32 / H_ : 1; // near-miss costs add up per tick, so a longer horizon must not make a bot more timid
    const threats = [];
    if (T.threat > 0 && goal.kind !== 'hunt') for (const q of game.players) if (q.alive && q.team !== p.team && q.abCd <= 0.6 && q.stun <= 0 && (q.cls === 3 || q.cls === 1 || q.cls === 6)) threats.push({ x: q.x, y: q.y, R: q.cls === 3 ? ABILITY.SHOCK_RADIUS + 25 : q.cls === 1 ? ABILITY.BASH_RANGE + 30 : 190 });
    let bestScore = -1e9, bestAx = 0, bestAy = 0, bestDash = 0, bestD = -1, bestDie = -1, stayRes = -1;
    const margin = T.margin + 16, wantMargin = HIT + margin;
    const gx = goal.x, gy = goal.y, patrol = goal.kind === 'patrol';
    if (--this.noiseT <= 0 || this.noiseV.length !== nd * 2 + 2) { this.noiseT = Math.max(2, Math.round(14 / T.react)); this.noiseV = Array.from({ length: nd * 2 + 2 }, () => rnd() - 0.5); }

    const rollout = (dx, dy, dash, tag, oi) => {
      Object.assign(ghost, { x: p.x, y: p.y, vx: p.vx, vy: p.vy, face: p.face, haste: p.haste, dashT: p.dashT, dashCd: p.dashCd, grace: p.grace, sm: p.sm || 1, cls: p.cls, stun: 0, wrap: p.wrap, wrapped: false });
      const ax = Math.round(dx * 127), ay = Math.round(dy * 127);
      let danger = 0, dieAt = -1, shield = p.shield, shieldEnd = -1;
      for (let k = 1; k <= H_ && dieAt < 0; k++) {
        const fr = LF[1 + Math.floor((k - 1) / S) * S];
        stepPlayer(ghost, ax, ay, dash && k === 1 ? 1 : 0, game.map);
        const safe = k <= invul || k <= shieldEnd;
        for (let i = 0; i < strikes.length; i++) { const st = strikes[i]; if (k >= st.life && k <= st.life + 1 && !shield && p.grace <= 0 && Math.hypot(ghost.x - st.x, ghost.y - st.y) < STRIKE_R + PLAYER_R * 0.5) { dieAt = k; danger += 13; } }
        if (closing) {
          const ins = insetAt(t0 + k - 1, game.otTicks);
          if (ins > 0 && (ghost.x < ins + 4 || ghost.x > W - ins - 4 || ghost.y < ins + 4 || ghost.y > H - ins - 4)) { dieAt = k; danger += 13; }
        }
        for (let i = 0; i < fr.length; i++) {
          const b = fr[i];
          if (ghost.x < b.minx - wantMargin || ghost.x > b.maxx + wantMargin || ghost.y < b.miny - wantMargin || ghost.y > b.maxy + wantMargin) continue; // far from this beam
          const dd = distToSeg(ghost.x, ghost.y, b);
          if (dd < HIT) {
            if (safe) danger += 2;
            else if (shield) { shield = false; shieldEnd = k + 48; danger += 24; } // a shield eats one hit, then a short grace
            else { dieAt = k; danger += 13; }
          } else if (dd < wantMargin) danger += (wantMargin - dd) / margin;
        }
      }
      let score = 0;
      if (tag === -2) stayRes = dieAt;
      for (let i = 0; i < threats.length; i++) { const th = threats[i], d = Math.hypot(th.x - ghost.x, th.y - ghost.y); if (d < th.R) score -= ((th.R - d) / th.R) * 70 * T.threat; }
      if (dieAt >= 0) score -= dieAt <= 20 ? 4000 - dieAt * 13 : 3740 - (dieAt - 20) * 150; // a far-off hit can still be dodged later, so it counts for less
      score -= danger * 4 * dscale;
      let gd;
      if (wrapOn) { let ddx = Math.abs(gx - ghost.x), ddy = Math.abs(gy - ghost.y); if (ddx > W / 2) ddx = W - ddx; if (ddy > H / 2) ddy = H - ddy; gd = Math.hypot(ddx, ddy); } else gd = Math.hypot(gx - ghost.x, gy - ghost.y);
      score -= gd * (patrol ? 0.35 : 0.6);
      if (dash) score -= 25;
      if (closing) { // walls closing in: stay away from them
        const w = Math.min(ghost.x - ins1, W - ins1 - ghost.x, ghost.y - ins1, H - ins1 - ghost.y);
        if (w < 150) score -= (150 - w) * 0.8 * T.aware;
      }
      for (let i = 0; i < mates.length; i++) { const m = mates[i]; if (Math.hypot(m.x - ghost.x, m.y - ghost.y) < 55) score -= patrol ? 30 : 12; } // personal space
      if (tag === this.prevD) score += 18; // momentum
      if (T.noise > 0) score += this.noiseV[oi] * 120 * T.noise * nz;
      if (score > bestScore) { bestScore = score; bestAx = ax; bestAy = ay; bestDash = dash; bestD = tag; bestDie = dieAt; }
    };
    for (let d = 0; d < nd; d++) rollout(dirs[d][0], dirs[d][1], 0, d, d);
    rollout(0, 0, 0, -2, nd);
    const stayDie = stayRes;
    // Dash: considered at random by tier, and always when every plain move dies. Not for the last stretch to a pad (it would overshoot).
    if (p.dashCd <= 0 && p.stun <= 0 && (bestDie >= 0 || (dpad > 130 && rnd() < T.dash))) for (let d = 0; d < nd; d += 2) rollout(dirs[d][0], dirs[d][1], 1, 100 + d, nd + 1 + d);
    this.die = bestDie;
    // Standing on the pad: hold still until it flips, unless staying put is lethal.
    if (ng && dpad < PAD_R - 12 && stayDie < 0 && p.stun <= 0) { bestAx = 0; bestAy = 0; bestDash = 0; bestD = -2; }
    this.ab = this.chooseAbility(game, p, bestDie, LF, S, H_) ? 1 : 0;
    if (T.blind > 0 && rnd() < T.blind) return;
    this.ax = bestAx; this.ay = bestAy; this.btn = bestDash; this.prevD = bestD < 100 ? bestD : this.prevD;
  }
}
