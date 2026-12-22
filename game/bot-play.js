import { playerMotion } from './player-motion.js';

export const levels = [
  { id: -.35, name: 'CHILL', tone: 'chill', bars: 1, tag: 'Relaxed warm-up', tip: 'More time to react. Simple cuts and short passes.' },
  { id: 0, name: 'PRO', tone: 'pro', bars: 2, tag: 'Balanced team play', tip: 'Lead passes, moving receivers and counterattacks.' },
  { id: .5, name: 'LEGEND', tone: 'legend', bars: 3, tag: 'Fast bank shots', tip: 'Give-and-go cuts, diving catches and bank-shot finishes.' },
  { id: 2, name: 'GOD', tone: 'god', bars: 4, tag: 'Hive-mind elite AI', tip: 'Weak-side runs, instant redirects and Solar counters.' },
];

// Face the disc with a central runner and two staggered wings. The
// keeper starts in front of the goal line, still behind the glass.
export function kickoff(team, slot, count, map) {
  const side = team === 'A' ? 1 : -1;
  if (count > 1 && slot === 0) return [0, side * 33.1];
  if (count === 3) return [side * (slot === 1 ? -4.5 : 4.5), side * 24];
  if (map === 'classic' || map === 'pinball') {
    const x = slot === 2 ? 4.5 : slot === 3 ? -9 : -4.5;
    return [side * x, side * (slot >= 2 ? 26 : 24)];
  }

  if (slot >= 2) return [side * (slot === 2 ? -1 : 1) * (map === 'hyperlane' ? 5.5 : 7), side * 26];
  return [0, side * 24];
}

// A mirrored opening can put both teams in reach in the same physics tick.
// Toss for simultaneous checks only; never change roster indices or speed.
export function faceoffOrder(players, disc, map) {
  // Hyperlane has glass across the center spot. Start outside either
  // upright, still on the halfway line and equally reachable from both ends.
  if (map === 'hyperlane') disc.x = Math.random() < .5 ? -9 : 9;
  const first = Math.random() < .5 ? 'A' : 'B';
  return players.filter(p => p.team === first).concat(players.filter(p => p.team !== first));
}

// Include the outside uprights and the carried rim, not just the pane.
export function goalClearance(fields) {
  let edge = 0;
  for (const f of fields) {
    if (f.key.startsWith('goalfield')) edge = Math.max(edge, -f.bounds[0], f.bounds[2]);
  }
  return Math.max(6, edge + 1.7);
}

// Break the press by running through the tunnel, not by repeatedly
// selecting its protected middle as the safest possible destination.
export function tunnelCut(p, tunnel, dirY, ownY, clear) {
  if (Math.abs(p.x) < tunnel.in + tunnel.thick || Math.abs(p.y) > tunnel.half + 3.5) return null;
  const side = Math.sign(p.x), r = p.r + .55;
  const exit = dirY * (tunnel.half + 4);
  for (const x of [p.x, side * (tunnel.out - r - .63), side * (tunnel.in + 2.6)]) {
    let open = true;
    for (let y = 0; y <= Math.abs(exit); y += .5) {
      if (!clear(x, y * dirY, r, true, ownY)) { open = false; break; }
    }
    if (!open) continue;
    if (x === p.x) return [x, exit];
    // Enter the same clearance envelope the obstacle solver uses.
    // Aim just past it to avoid braking at the joystick dead zone.
    return [x + Math.sign(x - p.x) * .13, Math.max(-3, Math.min(3, p.y))];
  }
  return null;
}

// An outlet starts at the rim, not the thrower's feet. Only the time
// after release inherits the runner's momentum.
export function leadPass(p, receiver, speed, radius) {
  const start = p.r + radius + .15;
  const dx = receiver.x - p.x, dy = receiver.y - p.y;
  const vx = receiver.vx - .8 * p.vx, vy = receiver.vy - .8 * p.vy;
  let time = 0;
  for (let i = 0; i < 4; i++) {
    time = Math.max(0, (Math.hypot(dx + vx * time, dy + vy * time) - start) / speed);
  }
  const x = dx + vx * time, y = dy + vy * time;
  const length = Math.hypot(x, y);
  if (length < .01 || time > 1.5) return null;
  return { ax: x / length, ay: y / length, x: receiver.x + receiver.vx * time, y: receiver.y + receiver.vy * time };
}

export function chainSpeed(p, charge, chain) {
  return Math.min(72, Math.max(42 + (chain - 1) * 9, (p.oneTimerSp || 28) + 9 + charge * 6));
}

// Last check at the actual release speed. Predicting a catch is not a
// reason to risk an own goal if the intended receiver suddenly cuts away.
export function risksOwnGoal(p, disc, ax, ay, speed, spin, solar, court) {
  const { goalY, halfWidth, rest, applyCurve, collideStatic, fieldCross } = court;
  const reach = p.r + disc.r + .15;
  const e = {
    x: p.x + ax * reach, y: p.y + ay * reach, r: disc.r, spin,
    vx: p.vx * .8 + ax * speed, vy: p.vy * .8 + ay * speed,
  };
  if (fieldCross(disc.x, disc.y, e.x, e.y, e.r)) return true;
  const dt = Math.max(1 / 600, p.thinkStep / Math.max(2, Math.min(4, Math.ceil(p.thinkStep * 240))));
  const friction = Math.exp(-.03 * dt);
  let hot = solar, firstBounce = solar;
  for (let t = 0; t < 2.6; t += dt) {
    const velocity = Math.hypot(e.vx, e.vy);
    if (Math.abs(e.y - goalY) > velocity * (2.6 - t) + 2) return false;
    const decay = Math.min(friction, (hot ? 74 : 60) / (velocity || 1));
    e.vx *= decay; e.vy *= decay;
    const steps = Math.min(5, Math.max(1, Math.ceil(velocity * decay * dt / .2)));
    const step = dt / steps;
    for (let i = 0; i < steps; i++) {
      applyCurve(e, step);
      const y = e.y;
      e.x += e.vx * step; e.y += e.vy * step;
      if (Math.abs(e.y) >= Math.abs(goalY) || Math.abs(y) >= Math.abs(goalY)) {
        const line = Math.sign(e.y) * Math.abs(goalY);
        if ((y - line) * (e.y - line) < 0) {
          const x = e.x - e.vx * step * (e.y - line) / (e.y - y);
          if (Math.abs(x) < halfWidth - .1) return line === goalY;
        }
      }

      if (collideStatic(e, firstBounce ? .84 : rest, true, step) > 4) firstBounce = false;
    }
    if (hot && Math.hypot(e.vx, e.vy) <= 52) firstBounce = hot = false;
  }
  return false;
}

// A stunned player still deflects the disc. Treat them like a temporary
// obstacle, and don't lead a receiver into a tackle that's already under way.
export function unsafeOutlet(p, mate, players, x, y, speed, radius) {
  const dx = x - p.x, dy = y - p.y, distance = Math.hypot(dx, dy);
  const arrival = Math.max(0, (distance - p.r - radius - .15) / speed);
  for (const q of players) {
    if (q === p || q === mate) continue;
    if (q.stun > 0) {
      const u = Math.min(1, Math.max(0, ((q.x - p.x) * dx + (q.y - p.y) * dy) / (distance * distance || 1)));
      if (q.stun > arrival * u && Math.hypot(q.x - p.x - dx * u, q.y - p.y - dy * u) < q.r + radius + .15) return true;
    } else if (q.team !== p.team && q.boostT > 0 && mate.imm < arrival) {
      const t = Math.min(arrival, q.boostT);
      if (Math.hypot(mate.x - q.x + (mate.vx - q.vx) * t, mate.y - q.y + (mate.vy - q.vy) * t) < mate.r + q.r + .35) return true;
    } else if (p.role === 'goalie' && q.team !== p.team && mate.imm < arrival && q.boostCd <= 0 && q.recT <= 0) {
      // A fast cross-crease pass is still a giveaway if a defender can
      // arrive at the receiving shoulder before the disc.
      const read = Math.max(0, arrival - q.react);
      if (Math.hypot(q.x - x, q.y - y) < mate.r + q.r + Math.min(4.75, 14 * read)) return true;
    }
  }
  return false;
}

export function passRelease(p, pass, chainHot, clock, dt, radius, cfg, throwSpeed) {
  const { m, d, bank, lob, rocket } = pass;
  const quick = !bank && !lob && (chainHot || (p.skill >= .68 && clock - p.oneTimerAt < .43 && m !== p.gotFrom));
  const target = lob ? 16.5 : bank ? Math.min(cfg.passMax, Math.max(34, d * 2.2))
    : rocket ? Math.max(p.god ? 32 : 30, Math.min(p.god ? 39 : 37, d * 2))
    : Math.max(p.god ? 31 : cfg.passMin, Math.min(p.god ? 38 : cfg.passMax, d * (p.god ? 1.9 : cfg.passK)));
  const dx = (bank ? bank.bx : m.x) - p.x, dy = (bank ? bank.by : m.y) - p.y;
  const drift = .8 * (p.vx * dx + p.vy * dy) / (Math.hypot(dx, dy) || 1);
  // Below .12 the rules produce a soft 8 m/s toss, which a sprinting
  // receiver can outrun. Charge through that threshold even on short feeds.
  const need = quick ? 0 : Math.max(.12, Math.pow((Math.max(18, Math.min(48, target - drift)) - 14) / 38, 1 / 1.2));
  const charge = Math.min(1, Math.max(need, p.charge + (quick ? 0 : dt)));
  const speed = p.freeSolar ? Math.max(66, p.freeSolarSp || 70)
    : clock - p.oneTimerAt < .48 ? Math.max(throwSpeed(charge), chainSpeed(p, charge, p.chainCount || 1))
    : p.overT > 0 || (charge >= 1 && !p.overFired) ? 70 : throwSpeed(charge);
  const lead = bank ? null : leadPass(p, m, speed, radius);
  return { speed, need, lead };
}

// Steer through the catch, preserving the receiver's cut when already on
// line. A point projected from the current feet makes the runner brake.
export function meetPass(p, disc) {
  const vx = disc.vx - p.vx, vy = disc.vy - p.vy;
  const dx = p.x - disc.x, dy = p.y - disc.y;
  const t = Math.min(.65, (vx * dx + vy * dy) / (vx * vx + vy * vy || 1));
  if (t <= 0) return null;
  const x = disc.x + disc.vx * t, y = disc.y + disc.vy * t;
  const onLine = Math.hypot(dx - vx * t, dy - vy * t) < p.r + disc.r;
  const stride = onLine ? Math.max(0, .46 - t) : 0;
  return { x, y, t, onLine, runX: x + stride * p.vx, runY: y + stride * p.vy };
}

// After the second redirect, make the defense turn or attack the goal.
// Don't trade the same lateral Solar pass until somebody misses.
export function productiveOutlet(p, mate, dirY, clock, goalY) {
  if (!(p.chainCount >= 2) || clock - p.oneTimerAt >= .48) return true;
  const gain = (mate.y - p.y) * dirY;
  if (p.chainCount === 2 && mate !== p.gotFrom && gain > -2 && mate.vy * dirY > 3) return true;
  if (gain > 3 || (Math.abs(mate.y - goalY) < 19 && p.x * mate.x < 0 && mate !== p.gotFrom)) return true;
  return p.imm < .35;
}

// On a turnover one player contains the ball. The others win the race
// back to the middle and the deepest runner before matching up again.
export function transitionDefense(game, disc, players, goalY) {
  const holder = disc.holder;
  if (holder && holder.team !== game.possession) {
    game.breakUntil = game.possession ? game.clock + 2.2 : 0;
    game.possession = holder.team;
    game.press = null;
  }
  const attacking = game.possession;
  if (!attacking || game.clock >= game.breakUntil) return;
  const ball = holder || disc;
  const sign = attacking === 'A' ? -1 : 1;
  const depth = goalY - sign * ball.y;
  if (depth < 12) { game.breakUntil = 0; return; }
  const defenders = players.filter(p => p.team !== attacking && p.role !== 'goalie' && p.stun <= 0);
  if (defenders.length < 2) { game.press = null; return; }
  const distance = p => Math.hypot(p.x - ball.x, p.y - ball.y) + 10 * (p.recT + p.boostT);
  if (!defenders.includes(game.press) || game.pressTarget !== holder) {
    game.press = defenders.reduce((a, b) => distance(a) < distance(b) ? a : b);
    game.pressTarget = holder;
  }
  const back = defenders.filter(p => p !== game.press).sort((a, b) => sign * (b.y - a.y));
  if (!back.includes(game.safety)) game.safety = back[0];
  let runner;
  for (const q of players) {
    if (q.team !== attacking || q.role === 'goalie' || q === holder || q.stun > 0) continue;
    if (!runner || sign * (q.y + q.vy * .35 - runner.y - runner.vy * .35) > 0) runner = q;
  }
  for (const p of back) {
    const middle = p === game.safety;
    const side = Math.sign(runner?.x || -ball.x) || 1;
    const wingX = runner ? runner.x + runner.vx * .3 : side * 9;
    const x = middle ? Math.max(-3, Math.min(3, ball.x * .24)) : side * Math.min(14, Math.max(5, Math.abs(wingX)));
    const forward = Math.max(sign * ball.y + 11, runner ? sign * runner.y + 3 : 0);
    const lane = p.recoverLane ||= {};
    lane.x = x;
    lane.y = sign * Math.min(goalY - 9, Math.max(forward, middle ? goalY - 16 : 3));
    lane.mark = middle ? null : runner;
    lane.clock = game.clock;
  }
}

export function closestPresser(mates, holder) {
  const cost = p => Math.hypot(p.x - holder.x - holder.vx * .14, p.y - holder.y - holder.vy * .14)
    + 12 * (p.boostT + p.recT) + Math.min(2, p.boostCd * 2) - (p.persona === 'hunter' ? 1.6 : 0);
  return mates.reduce((a, p) => !a || cost(p) < cost(a) ? p : a, null);
}

// Give one teammate the pick, leaving the other as an outlet. Carry a
// completed screen into a roll even when the defense starts a double team.
export function planScreen(plan, previous, available, hunter, blocker, clock, give) {
  const holder = plan.h;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  for (const [q, r] of previous) {
    if (!available.includes(q) || q.human) continue;
    const age = clock - r.since;
    if (r.role === 'roll' && age < 1.25) { give(q, 'roll', r.since); return; }
    if (r.role !== 'enforcer') continue;
    const target = r.target;
    if (r.set || (target.stun > 0 && distance(q, target) < 3)) {
      q.screenCd = clock + (q.god ? 2.1 : q.skill > .8 ? 2.5 : 3.2);
      give(q, 'roll');
      return;
    }
    if (age < .82 && target.stun <= 0 && distance(target, holder) < 11) {
      give(q, r.role, r.since);
      plan.roles.set(q, r);
      return;
    }
  }
  const target = hunter && distance(hunter, holder) < 8 ? hunter : blocker;
  if (!target || holder.role === 'goalie' || target.imm > .25) return;
  let best, cost = 12;
  for (const q of available) {
    if (q.human || q.screenCd > clock || q.recT > 0 || q.boostT > 0 || q === holder.gotFrom) continue;
    if (available.length === 1 && distance(target, holder) > 6) continue;
    const d = distance(q, target);
    if (d < cost && d < (q.god ? 12 : q.skill > .6 ? 10 : 7) && distance(q, holder) < 15) {
      best = q; cost = d;
    }
  }
  if (!best) return;
  give(best, 'enforcer');
  plan.roles.get(best).target = target;
}

export function screenAction(p, holder, role, clock, steer, aimAt, clear, crosses, ownY) {
  const q = role.target;
  const dx = holder.x - q.x, dy = holder.y - q.y, gap = Math.hypot(dx, dy) || 1;
  const d = Math.hypot(q.x - p.x, q.y - p.y);
  const contact = gap < (p.god ? 6.2 : p.skill >= .8 ? 5.5 : 4.6) || q.windT > 0 || q.boostT > 0;
  const lead = Math.min(.21, d / playerMotion.dive);
  const x = q.x + q.vx * lead, y = q.y + q.vy * lead;
  const reach = Math.hypot(x - p.x, y - p.y) || 1;
  const ax = (x - p.x) / reach, ay = (y - p.y) / reach;
  const lane = Math.max(0, Math.min(reach, (holder.x - p.x) * ax + (holder.y - p.y) * ay));
  const safe = Math.hypot(p.x + ax * lane - holder.x, p.y + ay * lane - holder.y) > 1.6;
  p.act = 'screen';
  if (contact && safe && q.stun <= 0 && q.imm <= 0 && q.blockT <= 0 && p.boostCd <= 0 && p.recT <= 0 && p.slipT <= 0 &&
      reach <= 5 && !crosses(p, ax, ay, ownY) && clear(p, ax, ay, reach)) {
    p.aimx = ax; p.aimy = ay; p.boostReq = true;
    role.set = true; p.act = 'enforcer';
    return;
  }
  const step = Math.min(1.6, gap * .35);
  steer(p, q.x + dx / gap * step, q.y + dy / gap * step, 10, 6);
  aimAt(p, q.x, q.y);
  if (d < 2.1 && clock - role.since > .1) {
    p.inx = p.iny = 0;
    role.set = true;
  }
}

export function denyCut(p, mark, holder, ownY) {
  if (mark.role === 'goalie' || mark.imm > 0 || mark.stun > 0 || p.boostCd > 0) return false;
  const range = Math.hypot(mark.x - p.x, mark.y - p.y);
  if (range > (p.god ? 5.1 : p.skill >= .8 ? 4.4 : 3.6)) return false;
  const attacking = Math.sign(ownY) * mark.vy > 2 || mark.offRole === 'roll';
  return Math.abs(mark.y - ownY) < 16 || (attacking && Math.hypot(mark.x - holder.x, mark.y - holder.y) < 20);
}

// Move to the shot's path in front of the line, not the point on the
// line itself. A diagonal shot can be several steps away from that point.
export function defendShot(p, disc, forecast, clock, ownY, dir, width, steer, aimAt) {
  if (!forecast) { p.gSeen = -9; return false; }
  const fc = forecast, tricky = disc.oneTimer || Math.abs(disc.spin) > .3 || disc.overcharge;
  const bank = disc.bank || 0;
  if (p.gSeen == null || p.gSeen < 0 || p.gShot !== disc.thrower || p.gBack !== fc.back || p.gBank !== bank) {
    p.gSeen = clock;
    p.gShot = disc.thrower; p.gBack = fc.back; p.gBank = bank;
    const error = p.god ? .12 : p.skill >= .85 ? .57 : p.skill >= .6 ? .98 : 1.55;
    p.gErr = (Math.random() * 2 - 1) * error * (tricky ? 1.15 : 1);
  }
  aimAt(p, disc.x, disc.y);
  // First square up to the release. A late redirect or a rebound must
  // still be able to wrong-foot a keeper who committed to the first shot.
  const reaction = (p.god ? .13 : Math.max(.16, p.react * .7)) + (disc.oneTimer ? .085 : tricky ? .04 : 0);
  if (clock - p.gSeen < reaction) {
    // Stay set on a deflection instead of sprinting toward a stale read.
    if (bank) { p.inx = p.iny = 0; }
    else steer(p, Math.max(-width, Math.min(width, disc.x * .09)), ownY + dir * 2, 8);
    return true;
  }
  const side = fc.back ? -dir : dir;
  const offset = Math.min(.12, 1.85 / Math.max(1, Math.abs(fc.vy)), Math.max(0, fc.t - .015));
  const x = Math.max(-width, Math.min(width, fc.x - fc.vx * offset + p.gErr));
  const y = ownY + side * Math.max(1.35, Math.abs(fc.vy) * offset);
  const dx = x - p.x, dy = y - p.y, dist = Math.hypot(dx, dy), left = fc.t - offset;
  p.act = 'save';
  steer(p, x, y, 10, 9);
  const closing = (dx * p.vx + dy * p.vy) / (dist || 1);
  const late = dist > 1.03 + Math.max(0, left - .06) * playerMotion.cap + .06 * closing;
  const reach = playerMotion.dive * playerMotion.boostT + 2.1;
  if (late && dist > 1.25 && dist < reach && p.boostCd <= 0 && left <= Math.min(.28, (dist + .45) / playerMotion.dive)) {
    p.boostReq = true;
    p.aimx = dx / dist; p.aimy = dy / dist;
  }
  return true;
}
