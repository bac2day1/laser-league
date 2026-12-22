// The browser and the dedicated server use the same movement envelope.
export const playerMotion = {
  thrust: 20, accel: 150, laneAccel: 180, coast: 125, cap: 12, capHold: 11.4,
  dive: 15.8, boostT: .30, juke: 17.5, jukeT: .22,
  drag: 1.3, pr: .7, dr: .4, slide: 6.5,
};

export const recovery = {
  diveRecHit: .12, diveRec: .45,
  boostCd: playerMotion.boostT + .45 + .55,
  jukeCd: playerMotion.jukeT + .30,
  ramWait: .85, grabImm: .95,
};

export function landDive(p, dt, carrying, cfg) {
  const airborne = p.boostT > 0;
  p.boostT = Math.max(0, p.boostT - dt);
  if (airborne && !p.boostT) {
    p.recMax = (p.diveHit ? cfg.diveRecHit : cfg.diveRec) + (p.jukePenalty || 0);
    p.recT = p.recMax;
    // A successful steal or diving catch leads straight into footwork.
    if (p.diveHit && carrying) {
      p.boostCd = Math.min(p.boostCd, p.recT + cfg.jukeCd - playerMotion.jukeT);
      p.boostCdMax = p.boostCd;
    }
    p.diveHit = false;
    p.jukePenalty = 0;
  }
  p.recT = Math.max(0, p.recT - dt);
}

// The outside foot drives a lateral cut. Repeatedly tapping straight
// ahead is not a faster way to sprint.
export function cutSpeed(p, dx, dy) {
  const forward = Math.max(0, (p.vx * dx + p.vy * dy) / Math.max(1, Math.hypot(p.vx, p.vy)));
  return playerMotion.juke - (playerMotion.juke - playerMotion.capHold) * forward ** 4;
}

// Only a committed lunge aimed at this runner can be wrong-footed.
export function counterStep(p, q, dx, dy) {
  if (q.team === p.team || q.stun > 0 || q.slipT > 0) return false;
  const diving = q.boostT > 0;
  if (!diving && !(q.windT > 0 && q.windT <= .14 && q.windV === p)) return false;
  const x = p.x - q.x, y = p.y - q.y, dist = Math.hypot(x, y);
  const vx = diving ? q.vx : q.aimx, vy = diving ? q.vy : q.aimy;
  const speed = Math.hypot(vx, vy);
  if (dist > 5 || !speed || x * vx + y * vy <= 0 || Math.abs(x * vy - y * vx) > 1.7 * speed) return false;
  return Math.abs(dx * vy - dy * vx) > .45 * speed;
}

// Bot plays use 9.6 as full stick. Preserve their approach distances
// and relative speeds while using the same new top speeds as humans.
export function steerTo(p, x, y, maxV, gain, carrying) {
  const dx = x - p.x, dy = y - p.y, distance = Math.hypot(dx, dy);
  if (distance < .12) { p.inx = p.iny = 0; return; }
  const fullStick = 9.6 * (carrying ? playerMotion.capHold / playerMotion.cap : 1);
  const pressure = Math.min(1, Math.min(maxV, distance * gain) / fullStick);
  p.inx = dx / distance * pressure;
  p.iny = dy / distance * pressure;
}
