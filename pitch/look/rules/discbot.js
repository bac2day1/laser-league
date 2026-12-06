// Bots for Disc Arena (field is UP/DOWN: team 0 at the bottom attacks the top goal). Same interface as the laser Bot (think / reset / tier / tierIndex).
// Team play: once per tick each team gets a PLAN that assigns roles (carrier, chaser or presser, goalie, markers, supporters) so players spread out instead of piling
// on the disc. Throws get NO aim assist (same as humans): bots lead their targets, add tier-based aim error and pick tap vs charged power.
import { PLAYER_R, SPEED } from './sim.js';
import { DISC, predictDisc, hasJet } from './disc.js';

export const DISC_TIERS = [
  { name: 'Rookie', react: 14, aimErr: 0.16, shootRange: 950, steal: 0.25, dash: 0.1, pass: 0.45, ability: 0, lane: 30, intercept: 0.5, stun: 0.25, stunErr: 0.45 },
  { name: 'Regular', react: 9, aimErr: 0.08, shootRange: 1200, steal: 0.5, dash: 0.3, pass: 0.65, ability: 0.3, lane: 38, intercept: 0.75, stun: 0.45, stunErr: 0.28 },
  { name: 'Pro', react: 5, aimErr: 0.035, shootRange: 1500, steal: 0.8, dash: 0.55, pass: 0.85, ability: 0.6, lane: 46, intercept: 1, stun: 0.6, stunErr: 0.16 },
  { name: 'Legend', react: 3, aimErr: 0.012, shootRange: 1600, steal: 1, dash: 0.85, pass: 1, ability: 1, lane: 52, intercept: 1, stun: 0.75, stunErr: 0.09 },
];

const TAU = Math.PI * 2;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0; t = clamp(t, 0, 1);
  return Math.hypot(x1 + dx * t - px, y1 + dy * t - py);
}
// Is a straight disc lane blocked by an obstacle or goal barrier? (sampled along the lane)
function laneBlocked(map, x1, y1, x2, y2, pad) {
  const n = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 40));
  for (const s of map.solids) {
    if (s.kind !== 'bumper' && s.kind !== 'barrier') continue;
    const rr = s.r + DISC.R + pad;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (segDist(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, s.x1, s.y1, s.x2, s.y2) < rr) return true;
    }
  }
  return false;
}
// charge time (seconds) that produces a given release speed
function chargeFor(speed) {
  if (speed <= DISC.PASS_SPEED) return 0.08;
  const f = clamp((speed - DISC.THROW_MIN) / (DISC.THROW_MAX - DISC.THROW_MIN), 0, 1);
  return DISC.TAP_T + 0.02 + (DISC.CHARGE_T - DISC.TAP_T - 0.02) * Math.pow(f, 1 / 1.2);
}
function interceptFor(g, q) {
  const d = g.disc, pts = predictDisc(g.map, d.x, d.y, d.vx, d.vy, 2.2, 1 / 15);
  const sp = SPEED * 0.95 * (hasJet(q.cls) ? 1.3 : 1);
  for (let i = 1; i < pts.length / 2; i++) {
    const t = i / 15, x = pts[i * 2], y = pts[i * 2 + 1];
    if (Math.hypot(x - q.x, y - q.y) < sp * t + 36) return { x, y, t };
  }
  const n = pts.length / 2 - 1;
  return { x: pts[n * 2], y: pts[n * 2 + 1], t: 3 + Math.hypot(pts[n * 2] - q.x, pts[n * 2 + 1] - q.y) / sp };
}
const nudgeOffSolids = (map, x, y) => {
  for (const s of map.solids) {
    if (s.kind !== 'bumper') continue;
    const ex = s.x2 - s.x1, ey = s.y2 - s.y1, l2 = ex * ex + ey * ey;
    const t = l2 > 0 ? clamp(((x - s.x1) * ex + (y - s.y1) * ey) / l2, 0, 1) : 0;
    const ox = x - (s.x1 + ex * t), oy = y - (s.y1 + ey * t), od = Math.hypot(ox, oy) || 1, rr = s.r + PLAYER_R + 70;
    if (od < rr) { x += (ox / od) * (rr - od); y += (oy / od) * (rr - od); }
  }
  return [x, y];
};

// ---------- team plan (one per team per tick) ----------
function plan(g, team) {
  const c = g._dplan || (g._dplan = { tick: -1, t: [null, null] });
  if (c.tick !== g.tick) { c.tick = g.tick; c.t[0] = c.t[1] = null; }
  return c.t[team] || (c.t[team] = buildPlan(g, team));
}

function buildPlan(g, team) {
  const map = g.map, d = g.disc, atk = team === 0 ? -1 : 1;
  const cx = map.w / 2, gl = map.goalLine || 300, ownY = team === 0 ? map.h - gl : gl;
  const mates = g.players.filter((q) => q.team === team && q.alive);
  const foes = g.players.filter((q) => q.team !== team && q.alive);
  const holder = d.owner >= 0 ? g.players[d.owner] : null;
  const roles = new Map();
  const free = new Set(mates);
  const botFree = () => [...free].filter((q) => q.bot);
  const tier3 = mates.some((q) => q.bot && q.bot.tierIndex >= 3);
  let focus = { x: d.x, y: d.y }, mode = 'loose';
  let chaser = null, presser = null;

  if (holder && holder.team === team) { roles.set(holder.id, { role: 'carry' }); free.delete(holder); focus = holder; mode = 'offense'; }
  else if (holder) { // enemy has it: the nearest teammate presses (a human counts, so bots do not double up on a human who is already there)
    mode = 'defense'; focus = holder;
    presser = [...free].sort((a, b) => dist(a, holder) - dist(b, holder))[0] || null;
    if (presser) { free.delete(presser); if (presser.bot) roles.set(presser.id, { role: 'press' }); }
  } else { // loose disc: the fastest to reach it goes, everyone else keeps their spacing
    const times = [...free].map((q) => ({ q, t: interceptFor(g, q).t })).sort((a, b) => a.t - b.t);
    if (times.length) { chaser = times[0].q; free.delete(chaser); if (chaser.bot) roles.set(chaser.id, { role: 'chase' }); }
    focus = chaser ? interceptFor(g, chaser) : focus;
    mode = Math.abs(d.y - ownY) < map.h * 0.45 ? 'loose-defend' : 'loose';
  }

  // goalie: someone must guard the goal (a human who is already near it counts); if the human left, a bot takes over
  const teamSize = mates.length;
  if (teamSize >= 2 || (holder && holder.team !== team)) {
    const guarded = mates.some((q) => q !== chaser && q !== presser && !(holder && q === holder) && Math.hypot(q.x - cx, q.y - ownY) < 650);
    const humanNear = mates.some((q) => !q.bot && q !== chaser && q !== presser && Math.hypot(q.x - cx, q.y - ownY) < 650);
    const cand = botFree().filter((q) => teamSize >= 3 || mode === 'defense' || mode === 'loose-defend');
    if (!humanNear && cand.length && (teamSize >= 3 || !guarded)) {
      const g1 = cand.sort((a, b) => Math.hypot(a.x - cx, a.y - ownY) - Math.hypot(b.x - cx, b.y - ownY))[0];
      free.delete(g1); roles.set(g1.id, { role: 'goalie', deep: mode !== 'offense' && mode !== 'loose' });
    }
  }
  // second presser keeps a stand-off distance so there is never a pile on the holder
  if (mode === 'defense' && tier3 && teamSize >= 4) {
    const c2 = botFree().sort((a, b) => dist(a, holder) - dist(b, holder))[0];
    if (c2) { free.delete(c2); roles.set(c2.id, { role: 'standoff' }); }
  }

  const rest = [...free].filter((q) => q.bot).sort((a, b) => a.id - b.id);
  if (mode === 'defense') { // mark the open enemies goal-side so nobody is left alone
    const open = foes.filter((f) => f !== holder);
    const taken = new Set();
    for (const q of rest) {
      let best = null, bd = 1e9;
      for (const f of open) { if (taken.has(f)) continue; const dd = dist(q, f); if (dd < bd) { bd = dd; best = f; } }
      if (best) { taken.add(best); const dx = cx - best.x, dy = ownY - best.y, dl = Math.hypot(dx, dy) || 1; const [tx, ty] = nudgeOffSolids(map, best.x + (dx / dl) * 200, best.y + (dy / dl) * 200); roles.set(q.id, { role: 'mark', tx, ty, mark: best }); }
      else roles.set(q.id, { role: 'cover', tx: cx + (q.id % 2 ? 300 : -300), ty: ownY + atk * 700 });
    }
  } else { // spread across the width and depth around the play
    const spots = [[520, 520], [-520, 520], [0, 1050], [420, -480], [-420, -480]].map(([lx, fy]) => nudgeOffSolids(map, clamp(focus.x + lx, 180, map.w - 180), clamp(focus.y + atk * fy, 380, map.h - 380)));
    const used = new Set();
    for (const q of rest) {
      let bi = -1, bd = 1e9;
      spots.forEach((s, i) => { if (used.has(i)) return; const dd = Math.hypot(s[0] - q.x, s[1] - q.y); if (dd < bd) { bd = dd; bi = i; } });
      if (bi >= 0) { used.add(bi); roles.set(q.id, { role: 'support', tx: spots[bi][0], ty: spots[bi][1] }); }
    }
  }
  return { roles, mode, atk, cx, ownY, focus, chaser, presser, foes, mates };
}

export class DiscBot {
  static dashK = 0.6;
  constructor(tier) {
    this.tier = typeof tier === 'object' ? tier : DISC_TIERS[clamp(tier | 0, 0, 3)];
    this.tierIndex = Math.max(0, DISC_TIERS.indexOf(this.tier));
    this.reset();
  }

  reset() {
    this.cool = 8 + Math.floor(Math.random() * this.tier.react); this.ax = 0; this.ay = 0; this.aim = 0; this.charge = 0; this.dash = 0; this.ab = 0; this.stun = 0; this.jetOn = false;
    this.stunCool = 0; this.stunTarget = null; this.stunErr = 0; this.holdT = 0;
  }

  buttons(p) {
    p.inp.ax = this.ax; p.inp.ay = this.ay;
    p.inp.aim = Math.round((((this.aim % TAU) + TAU) % TAU) / TAU * 256) & 255;
    const mob = hasJet(p.cls) ? (this.jetOn && p.fuel > 0.05 ? 1 : 0) : this.dash;
    p.inp.btn = (mob ? 1 : 0) | (this.ab ? 2 : 0) | (this.charge > 0 ? 4 : 0) | (this.stun ? 8 : 0);
    this.dash = 0; this.ab = 0; this.stun = 0;
  }

  think(g, p) {
    if (this.stunCool > 0) this.stunCool--;
    if (p.stWind > 0 && this.stunTarget) { // keep the swing on the target (with this attempt's error) while winding up
      const q = this.stunTarget;
      this.aim = Math.atan2(q.y + q.vy * 0.12 - p.y, q.x + q.vx * 0.12 - p.x) + this.stunErr;
    }
    if (g.disc.owner === p.id) this.holdT++; else this.holdT = 0;
    this.buttons(p);
    if (this.charge > 0) { this.charge--; if (this.charge === 0) p.inp.btn &= ~4; }
    if (--this.cool > 0 || this.charge > 0) return;
    this.cool = this.tier.react;
    this.decide(g, p);
    this.buttons(p);
  }

  moveTo(g, p, tx, ty, slow = true) {
    let dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
    if (d < 12) { this.ax = this.ay = 0; this.jetOn = false; return; }
    dx /= d; dy /= d;
    const carrying = g.disc.owner === p.id;
    for (const s of g.map.solids) { // steer around obstacles, the goal cages and (when carrying the disc) the goal barriers
      if (s.kind === 'wall' || s.kind === 'post' || (s.kind === 'barrier' && !carrying)) continue;
      const ex = s.x2 - s.x1, ey = s.y2 - s.y1, l2 = ex * ex + ey * ey;
      const t = l2 > 0 ? clamp(((p.x - s.x1) * ex + (p.y - s.y1) * ey) / l2, 0, 1) : 0;
      const ox = p.x - (s.x1 + ex * t), oy = p.y - (s.y1 + ey * t), od = Math.hypot(ox, oy) || 1, rr = s.r + PLAYER_R + 60;
      if (od < rr) {
        const k = (1 - od / rr) * 1.8; dx += (ox / od) * k; dy += (oy / od) * k;
        // slide around it: a head-on approach would otherwise cancel out and the bot would stand still against the obstacle
        let qx = -dy, qy = dx; const dot = qx * ox + qy * oy;
        if (Math.abs(dot) < 0.2 * od ? p.id % 2 : dot < 0) { qx = -qx; qy = -qy; }
        dx += qx * k * 0.9; dy += qy * k * 0.9;
      }
    }
    const m = Math.hypot(dx, dy) || 1; dx /= m; dy /= m;
    const sp = slow ? clamp(d / 140, 0.25, 1) : 1;
    this.ax = Math.round(dx * 127 * sp); this.ay = Math.round(dy * 127 * sp);
    const far = d > 260 && !this.charge && p.stun <= 0;
    this.jetOn = far && p.fuel > (this.jetOn ? 0.08 : 0.3); // keep thrusting until nearly empty, restart once refuelled
    if (far && !hasJet(p.cls) && p.dashCd <= 0 && Math.random() < this.tier.dash * DiscBot.dashK) this.dash = 1; // burst across open ground
  }

  // A wind-up is visible for 0.3 s: dash/jet sideways out of the cone. Higher tiers see it more reliably.
  dodge(g, p, P) {
    if (p.stun > 0 || (hasJet(p.cls) ? p.fuel < 0.15 : p.dashCd > 0)) return false;
    for (const f of P.foes) {
      if (!(f.stWind > 0) || Math.random() > 0.25 + 0.7 * this.tier.dash) continue;
      const dx = p.x - f.x, dy = p.y - f.y, dd = Math.hypot(dx, dy);
      if (dd > DISC.STUN_REACH + 70 || dd < 1) continue;
      if (Math.abs(angDiff(Math.atan2(dy, dx), f.aim)) > 1.0) continue; // not aimed at us
      const side = (dx * Math.sin(f.aim) - dy * Math.cos(f.aim)) > 0 ? 1 : -1; // step out of the cone sideways
      this.ax = Math.round(-Math.sin(f.aim) * side * 127 * -1); this.ay = Math.round(Math.cos(f.aim) * side * 127 * -1);
      if (hasJet(p.cls)) this.jetOn = true; else this.dash = 1;
      return true;
    }
    return false;
  }

  decide(g, p) {
    const P = plan(g, p.team), r = P.roles.get(p.id) || { role: 'free' };
    this.aim = p.aim;
    if (this.dodge(g, p, P)) return;
    switch (r.role) {
      case 'carry': return this.withDisc(g, p, P);
      case 'chase': return this.chase(g, p, P);
      case 'press': return this.press(g, p, P);
      case 'goalie': return this.goalie(g, p, P, r);
      case 'standoff': { const h = g.disc.owner >= 0 ? g.players[g.disc.owner] : null; if (h) { const dx = P.cx - h.x, dy = P.ownY - h.y, dl = Math.hypot(dx, dy) || 1; this.moveTo(g, p, h.x + (dx / dl) * 300 + 120, h.y + (dy / dl) * 300); } return; }
      case 'mark': case 'cover': case 'support': this.moveTo(g, p, r.tx, r.ty); this.stunOpportunity(g, p, P); return;
      default: this.moveTo(g, p, P.cx, P.ownY + P.atk * 600);
    }
  }

  chase(g, p, P) {
    const t = interceptFor(g, p);
    this.moveTo(g, p, t.x, t.y, false);
    if (!hasJet(p.cls) && dist(p, t) > 380 && p.dashCd <= 0 && Math.random() < this.tier.dash * 0.5) this.dash = 1;
    this.stunOpportunity(g, p, P);
  }

  press(g, p, P) {
    const h = g.players[g.disc.owner];
    if (!h) return;
    const T = this.tier;
    this.moveTo(g, p, h.x + h.vx * 0.15, h.y + h.vy * 0.15, false);
    this.tryStun(g, p, h);
    this.maybeSteal(g, p, h);
    const dd = dist(p, h);
    if (!hasJet(p.cls) && dd < 190 && dd > 70 && p.dashCd <= 0 && Math.random() < T.dash) { this.dash = 1; this.ax = Math.round(((h.x - p.x) / dd) * 127); this.ay = Math.round(((h.y - p.y) / dd) * 127); }
    this.classAbility(g, p, h, P.foes);
  }

  goalie(g, p, P, r) {
    const d = g.disc, map = g.map, hw = (map.goalW || 320) / 2;
    const depth = r.deep ? 170 : 520;
    let tx = P.cx, ty = P.ownY + P.atk * depth;
    const holder = d.owner >= 0 ? g.players[d.owner] : null;
    if (holder && holder.team !== p.team) tx = P.cx + clamp(holder.x - P.cx, -hw * 0.85, hw * 0.85);
    else if (!holder) {
      // a shot on the way in: stand where it will cross the goal line (only the better tiers read it)
      if (this.tierIndex >= 2) {
      const pts = predictDisc(map, d.x, d.y, d.vx, d.vy, 1.1, 1 / 15);
      for (let i = 1; i < pts.length / 2; i++) if ((pts[i * 2 + 1] - P.ownY) * P.atk <= 0 && Math.abs(pts[i * 2] - P.cx) < hw + 80) { tx = pts[i * 2]; ty = P.ownY + P.atk * 60; break; }
      // goalies are not perfect: each shot gets a read error that shrinks with tier (a human can beat them by picking a corner)
      const key = d.relX * 7 + d.relY;
      if (this.gkKey !== key) { this.gkKey = key; this.gkNoise = (Math.random() * 2 - 1) * [420, 280, 170, 90][this.tierIndex]; }
      tx = P.cx + clamp(tx - P.cx + this.gkNoise, -hw * 0.95, hw * 0.95);
      }
      if (Math.abs(d.y - P.ownY) < 500 && Math.hypot(d.vx, d.vy) < 500) { this.moveTo(g, p, d.x, d.y, false); return; } // clear a slow loose disc
      tx = P.cx + clamp(d.x - P.cx, -hw * 0.8, hw * 0.8);
    }
    this.moveTo(g, p, tx, ty, false);
    this.jetOn = this.jetOn && Math.hypot(tx - p.x, ty - p.y) > 260;
    if (holder) this.tryStun(g, p, holder);
  }

  stunOpportunity(g, p, P) { // a stun is only thrown at someone who is really in front of us
    for (const f of P.foes) if (dist(p, f) < DISC.STUN_REACH * 0.8) { if (this.tryStun(g, p, f)) return; }
  }

  // Stun only when it is likely to land: target predicted inside the narrow cone, not dodging, not immune; bots also hold back between stuns so they cannot spam it.
  tryStun(g, p, q) {
    const T = this.tier;
    if (p.stCd > 0 || p.stun > 0 || p.stWind > 0 || this.stunCool > 0 || q.stunImm > 0 || q.stun > 0 || q.ghost > 0 || q.dashT > 0 || q.jetting) return false;
    const px = q.x + q.vx * 0.3, py = q.y + q.vy * 0.3, dd = Math.hypot(px - p.x, py - p.y);
    if (dd > DISC.STUN_REACH * 0.85) return false;
    const ang = Math.atan2(py - p.y, px - p.x);
    if (Math.abs(angDiff(ang, p.aim)) > 1.2 && dd > 40) { this.aim = ang; } // turn first; the swing happens on a later decision
    if (Math.random() > T.stun) return false;
    this.stunErr = (Math.random() * 2 - 1) * T.stunErr;
    this.aim = ang + this.stunErr; this.stunTarget = q; this.stun = 1; this.stunCool = 12 * 60;
    return true;
  }

  maybeSteal(g, p, holder) {
    if (!holder || holder.team === p.team || p.abCd > 0) return;
    if (p.cls !== 0 && p.cls !== 5) return;
    const reach = p.cls === 5 ? 300 : DISC.STEAL_R * 0.9;
    if (holder.prot <= 0 && holder.ghost <= 0 && dist(p, holder) < reach && Math.random() < this.tier.steal) this.ab = 1;
  }

  classAbility(g, p, holder, foes) {
    if (p.cls === 0 || p.cls === 5 || p.abCd > 0 || Math.random() > this.tier.ability) return;
    const d = dist(p, holder);
    if ((p.cls === 1 || p.cls === 6) && d < 100) this.ab = 1;
    else if (p.cls === 3 && foes.filter((q) => dist(p, q) < 100).length >= 1 && d < 105) this.ab = 1;
  }

  laneClear(g, x1, y1, x2, y2, foes, margin) {
    if (laneBlocked(g.map, x1, y1, x2, y2, 6)) return { ok: false, m: 0 };
    let m = 1e9;
    for (const f of foes) m = Math.min(m, segDist(f.x, f.y, x1, y1, x2, y2));
    return { ok: m > margin, m };
  }

  // The carrier: shoot when a clean lane exists (keep moving while charging), otherwise pass to the best open teammate, otherwise carry into space.
  withDisc(g, p, P) {
    const T = this.tier, { atk, cx, foes, mates } = P, map = g.map;
    const hw = (map.goalW || 320) / 2, gl = map.goalLine || 300, atkY = p.team === 0 ? gl : map.h - gl;
    const toGoal = Math.abs(atkY - p.y), hold = g.disc.hold;
    const err = () => (Math.random() * 2 - 1) * T.aimErr;
    const nearest = foes.reduce((m, f) => Math.min(m, dist(f, p)), 999);
    const attackingThird = toGoal < 1400;
    const pressure = nearest < (attackingThird ? 200 : 300);
    const clockLeft = g.mode.league && g.disc.tcTeam === p.team ? DISC.TEAM_CLOCK - g.disc.tcT : 99; // league: the team possession clock
    const force = hold > DISC.HOLD_WARN - 1.5 || clockLeft < 4;
    // stun a defender who is right in front of us (rarely: it is a gamble)
    if (nearest < DISC.STUN_REACH * 0.7) { const f = foes.reduce((a, b) => (dist(a, p) < dist(b, p) ? a : b)); if (this.tryStun(g, p, f)) return; }
    // shot: choose the mouth point with the biggest gap to defenders
    let bestShot = null;
    if (toGoal < T.shootRange && toGoal > 120) {
      for (const f of [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9]) {
        const tx = cx + f * (hw - DISC.R - 6), lane = this.laneClear(g, p.x, p.y, tx, atkY, foes, T.lane);
        if (lane.ok && (!bestShot || lane.m > bestShot.m)) bestShot = { tx, m: lane.m };
      }
    }
    // pass options with a lead on the receiver
    let bestPass = null;
    for (const q of mates) {
      if (q === p) continue;
      const dd = dist(p, q);
      if (dd < 240 || dd > 1800) continue;
      const speed = clamp(dd * 1.1 + 260, DISC.PASS_SPEED, 1500), t = dd / (speed * 0.93);
      const lx = clamp(q.x + q.vx * t * 0.8, 120, map.w - 120), ly = clamp(q.y + q.vy * t * 0.8, 120, map.h - 120);
      const lane = this.laneClear(g, p.x, p.y, lx, ly, foes, T.lane);
      if (!lane.ok) continue;
      const progress = (q.y - p.y) * atk; // positive when the receiver is further towards the goal we attack
      const open = foes.reduce((m, f) => Math.min(m, dist(f, q)), 999);
      const shotBonus = Math.abs(atkY - q.y) < 1100 && Math.abs(q.x - cx) < 500 ? 140 : 0;
      const score = progress * 0.8 + Math.min(open, 450) * 0.9 - dd * 0.1 + shotBonus - (q.stun > 0 ? 400 : 0);
      if (toGoal < 1300 && progress < 0 && !shotBonus && !(pressure && nearest < 140)) continue; // in the attacking third do not pass backwards unless we are about to lose the disc
      if (!bestPass || score > bestPass.score) bestPass = { q, score, lx, ly, speed };
    }
    const drift = () => { // keep moving sideways while the throw charges so we are never a standing target
      const side = p.x < cx ? 1 : -1; this.ax = Math.round(side * 70); this.ay = Math.round(atk * 60);
    };
    if (bestShot && (Math.random() < 0.9 || force)) {
      const speed = toGoal < 450 ? 1000 : toGoal < 900 ? 1450 : 1800 + 50 * Math.random(); // fast shots leave defenders little time to step into the lane
      this.aim = Math.atan2(atkY - p.y, bestShot.tx - p.x) + err();
      this.charge = Math.max(3, Math.round(chargeFor(speed) * 60)); drift(); return;
    }
    const wantPass = bestPass && (pressure || force || this.holdT > (attackingThird ? 160 : 70) || (bestPass.score > 120 && Math.random() < T.pass * 0.7));
    if (wantPass && Math.random() < 0.4 + 0.6 * T.pass) {
      this.aim = Math.atan2(bestPass.ly - p.y, bestPass.lx - p.x) + err();
      this.charge = Math.max(3, Math.round(chargeFor(bestPass.speed) * 60)); drift(); return;
    }
    if (force) { this.aim = Math.atan2(atkY - p.y, cx - p.x) + err(); this.charge = Math.round(chargeFor(1300) * 60); drift(); return; }
    // carry towards a SHOOTING SPOT off to one side of the goal barrier (the barrier stops a carried disc, so never run at it head-on):
    // from there a clean angled lane to the mouth opens up. Pick the side with the clearer lane and fewer defenders.
    const spotY = atkY - atk * 400;
    let best = null;
    for (const side of [-1, 1]) {
      const sx = cx + side * 380, lane = this.laneClear(g, sx, spotY, cx + side * -100, atkY, foes, T.lane * 0.5);
      const crowd = foes.reduce((m, f) => Math.min(m, dist(f, { x: sx, y: spotY })), 999);
      const score = (lane.ok ? 400 : 0) + Math.min(crowd, 500) - Math.abs(p.x - sx) * 0.3;
      if (!best || score > best.score) best = { sx, score };
    }
    let tx = best.sx;
    for (const f of foes) { const dd = dist(f, p); if (dd < 300 && dd > 1 && (f.y - p.y) * atk > -40) tx += ((p.x - f.x) / dd) * (300 - dd) * 2; }
    tx = clamp(tx, 160, map.w - 160);
    // if we are still on the field side of the barrier line and lined up with it, step sideways first
    const barY = atkY - atk * 340, onFieldSide = (p.y - barY) * -atk > -40;
    const ty = onFieldSide && Math.abs(p.x - cx) < 250 && Math.abs(tx - p.x) < 80 ? p.y : spotY;
    this.moveTo(g, p, tx, ty, false);
    this.aim = Math.atan2(ty - p.y, tx - p.x);    if (pressure && !hasJet(p.cls) && p.dashCd <= 0 && Math.random() < T.dash * 0.4) this.dash = 1;
  }
}
