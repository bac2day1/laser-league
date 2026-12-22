// Animate and time the catch against the same moving contact circle.
export function contactWindow(p, disc, diveReach = 0) {
  if (disc.holder || disc.frozen || (disc.thrower === p && disc.throwT < .6) || p.stun > 0 || p.grabCd > 0) return null;
  const vx = disc.vx - p.vx, vy = disc.vy - p.vy;
  const dx = p.x - disc.x, dy = p.y - disc.y;
  const speed2 = vx * vx + vy * vy;
  if (speed2 < 16) return null;
  const time = (vx * dx + vy * dy) / speed2;
  if (time <= 0 || time > .55) return null;
  const radius = p.r + disc.r + .12 + (p.boostT > 0 ? diveReach : 0);
  const miss = Math.hypot(dx - vx * time, dy - vy * time);
  if (miss > radius) return null;
  const remaining = time - Math.sqrt(Math.max(0, radius * radius - miss * miss) / speed2);
  if (remaining > .36) return null;
  const angle = Math.atan2(vx * remaining - dx, vy * remaining - dy);
  return { angle, remaining, miss, radius, speed2 };
}

// A successful carrier tackle is a direct steal, not a loose-ball pickup.
// Keep the previous position for the normal field-crossing check in moveDisc.
export function takeStrip(disc, diver, clock, immunity) {
  disc.holder = diver;
  disc.lastTeam = diver.team;
  disc.kind = 'free';
  disc.thrower = disc.rcv = disc.dropPass = null;
  disc.spin = disc.chain = disc.oneTimer = disc.overcharge = disc.bank = 0;
  disc.throwT = 9;
  diver.gotFrom = null;
  diver.chain = diver.chainCount = diver.oneTimerSp = 0;
  diver.oneTimerAt = -9;
  diver.stealAt = clock;
  diver.charge = diver.spin = diver.overT = diver.freeSolarSp = diver.windT = diver.grabCd = 0;
  diver.charging = diver.throwReq = diver.boostReq = diver.overFired = diver.freeSolar = diver.fakedGoalie = false;
  diver.imm = Math.max(diver.imm, immunity);
}

export function recordPossession(stats, player, players) {
  stats.grabs++;
  let nearest = 99;
  for (const other of players) {
    if (other.team !== player.team && other.stun <= 0) {
      nearest = Math.min(nearest, Math.hypot(other.x - player.x, other.y - player.y));
    }
  }
  stats.grabNear.push(nearest);
  if (stats.lastHolderTeam !== player.team) {
    if (stats.lastHolderTeam) {
      stats.turnovers++;
      stats.ends[stats.lastRel] = (stats.ends[stats.lastRel] || 0) + 1;
      stats.possLens.push(stats.playT - stats.possStart);
      stats.possPasses.push(stats.curPasses);
    }
    stats.poss++;
    stats.possStart = stats.playT;
    stats.curPasses = 0;
  } else if (stats.lastHolder && stats.lastHolder !== player) {
    stats.passes++;
    stats.curPasses++;
  }
  stats.lastHolderTeam = player.team;
  stats.lastHolder = player;
}
