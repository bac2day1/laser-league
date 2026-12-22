import { bankAngle, GRIP_OFFSET } from './match-disc.js';
import { contactWindow } from './disc-possession.js';

export const tricks = { spinAir: 1.75, flip: 1.05, boomerang: 1.35, waistOrbit: 1.45, bootStall: 1.75, summon: .54 };
export const durations = {
  pass: .32, throw: .46, curve: .46, solar: .55, chain: .32, counter: .55,
  fake: .28, drop: .35, catch: .33, intercept: .34, perfect: .46, parry: .34, brace: .22,
  tackle: .55, strip: .55, diveCatch: .55,
};

export function throwKind({ counter, solar, chain, spin, charge, pass }) {
  if (counter) return 'counter';
  if (solar) return 'solar';
  if (chain) return 'chain';
  if (spin) return 'curve';
  return charge < .16 || (pass && charge < .58) ? 'pass' : 'throw';
}

// The live simulation releases immediately. Compress the visual stroke
// into the first few frames rather than skipping straight to follow-through.
export const releasePoint = .22;
export const liveStroke = .045;
const throws = new Set(['pass', 'throw', 'curve', 'solar', 'chain', 'counter']);
export const isThrow = kind => throws.has(kind);

// Bearings are relative to the player's stance, not the camera. In the
// athlete's +Z-forward frame positive X is the player's left.
export const bearing = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

// Full left-to-left stride, in court units. The native walk covers .74
// body heights; lengthen the stride before asking for more steps per second.
export function strideLength(speed, height) {
  const pace = speed / height;
  return height * (.74 + .69 * smooth((pace - .65) / 1.05) + .56 * smooth((pace - 1.7) / 1.25)
    + .32 * smooth((pace - 2.55) / 1.1));
}

// The native running clips compress stance into ~15% of a loop. Map
// each support interval to distance at the ball of the shoe, recovering
// the remaining time during flight. The sprint's right strike is later.
export function runningPhase(phase, stride, sprint) {
  const half = Math.round(phase * 2);
  const offset = phase - half * .5;
  const center = sprint ? (half === 1 ? .157 : .104) : .095;
  const slope = stride / (sprint ? 6.05 : 5.45);
  const flight = smooth((Math.abs(offset) - .14) / .11);
  const shift = sprint ? .0265 * (half === 1 ? -1 : 1) : 0;
  return (1 + half * .5 + center + offset * slope + flight * (shift + offset * (1 - slope))) % 1;
}

// Reserve the full turn for the plant. Until then look over the shoulder
// without steering a running stride into a backpedal.
export function runningTurn(angle, load) {
  const limit = .55 + 1.26 * smooth(load);
  return Math.max(-limit, Math.min(limit, bearing(angle)));
}

export function useFlick(angle, lefty, wasFlick = false) {
  const side = Math.sin(angle) * (lefty ? 1 : -1);
  return side > (wasFlick ? .17 : .36);
}

export const isReceive = kind => ['catch', 'perfect', 'intercept', 'parry', 'brace'].includes(kind);

export function catchTurn(angle, progress) {
  // Let the feet pivot underneath a rear catch; leave some reach for the
  // shoulder and head rather than spinning the entire body at the disc.
  return (angle - Math.sin(angle) * .79) * smooth(progress);
}

// Stay on the planted catch stance for a quick outlet, even if aiming
// or charging has already interrupted the receiving animation.
export function outletStance(actor) {
  if (actor.receiving != null) return actor.face + catchTurn(actor.receiving, 1);
  return actor.stance ?? actor.face;
}

export function pressureSide(player, players, face) {
  let nearest = 3.6, side = 0;
  for (const other of players) {
    if (other === player || other.team === player.team || other.stun > 0) continue;
    const x = other.x - player.x, y = other.y - player.y;
    const distance = Math.hypot(x, y);
    if (distance >= nearest) continue;
    nearest = distance;
    const cross = x * Math.cos(face) - y * Math.sin(face);
    side = Math.max(-1, Math.min(1, cross / .9)) * smooth((3.6 - distance) / 2);
  }
  return side;
}

// Only anticipate an incoming disc whose current path reaches this player.
export function incomingDisc(p, disc, diveReach = 0) {
  const contact = contactWindow(p, disc, diveReach);
  if (!contact) return null;
  const { angle, remaining, miss, radius, speed2 } = contact;
  const high = disc.overcharge > 0 && disc.lastTeam !== p.team;
  const low = !high && (disc.dropPass || Math.hypot(disc.vx, disc.vy) < 4 || (miss > radius * .78 && speed2 < 24 * 24));
  return { angle, remaining, progress: 1 - smooth((remaining - .02) / .34), high, low: !!low, one: !high && !!disc.lastTeam && disc.lastTeam !== p.team };
}

export function startMove(actor, kind, spin = 0, charge = 0) {
  actor.idleTrk = null;
  actor.idleHoldT = 0;
  actor.move = { kind, spin, charge, u: 0 };
}

export function advanceMove(actor, dt, interrupted, diving = false) {
  const move = actor.move;
  if (!move) return null;
  const diveContact = move.kind === 'tackle' || move.kind === 'strip' || move.kind === 'diveCatch';
  if (interrupted || (diving && !diveContact) || move.u >= 1) {
    actor.move = null;
    return null;
  }
  if (isThrow(move.kind) && move.u < releasePoint) {
    // A tap pass starts with the rim vertical at the hip. Allow one
    // extra roll into the slot; charged throws and redirects are ready.
    const duration = liveStroke + (move.kind === 'pass' ? .033 * (1 - smooth((move.charge || 0) / .18)) : 0);
    const stroke = Math.min(dt, (1 - move.u / releasePoint) * duration);
    move.u += stroke * releasePoint / duration;
    dt -= stroke;
  }
  move.u = Math.min(1, move.u + dt / durations[move.kind]);
  return move;
}

function smooth(x) {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
}
export const pulse = (u, peak = .35) => smooth(u < peak ? u / peak : (1 - u) / (1 - peak));

export function divePose(air, phase, recovery, quick) {
  const landing = air ? 0 : 1 - recovery;
  const extend = air ? smooth(phase / .76) : smooth(recovery / (quick ? .88 : .78));
  const pitch = 1.49 * extend;
  // Rotate about the hips, rather than vaulting the head over fixed toes.
  const hip = air ? 1 - .85 * phase * phase : .15 + .85 * smooth((landing - .19) / .76);
  return {
    pitch,
    lift: hip - Math.cos(pitch),
    reach: air ? smooth(phase / .63) : extend,
    brace: smooth(landing / .28) * extend,
    push: air ? 0 : pulse(landing, .58),
    landing,
  };
}

// Contact shortens the physics timer to 50 ms. Don't skip the rest of
// takeoff, or stand straight up when an immediate outlet cancels the slide.
export function liveDive(actor, dt, air, phase, recovery, quick) {
  const previous = actor.flight;
  if (!air && !recovery && !previous) return null;
  const next = divePose(air, phase, recovery, quick);
  const step = (from, to, rate) => from + Math.max(-rate * dt, Math.min(rate * dt, to - from));
  const hip = (previous?.lift ?? 0) + Math.cos(previous?.pitch ?? 0);
  const targetHip = next.lift + Math.cos(next.pitch);
  next.pitch = step(previous?.pitch ?? 0, next.pitch, air ? 10 : 9);
  next.lift = step(hip, targetHip, 5.8) - Math.cos(next.pitch);
  next.reach = step(previous?.reach ?? 0, next.reach, 8);
  if (!air && !recovery && !next.pitch && !next.reach && !next.lift) return null;
  return next;
}

// Work in the player's facing coordinates, so the studio and arena use the
// same hand/boot contact and arc even when the camera is orbiting.
export function trickDisc(kind, u, lefty, hand, toe) {
  const side = lefty ? -1 : 1, arc = Math.sin(Math.PI * u);
  const env = smooth(u / .18) * smooth((1 - u) / .18);
  let { x, y, z } = hand;
  let tilt = bankAngle(0, lefty), pitch = 0, scale = 1, spin = 0;
  if (kind === 'spinAir') {
    y += .07 * env;
    z -= GRIP_OFFSET * env;
    tilt *= 1 - env;
    spin = side * 16 * Math.PI * u;
  } else if (kind === 'flip') {
    y += .88 * 4 * u * (1 - u);
    pitch = u * Math.PI * 4;
  } else if (kind === 'boomerang') {
    x += Math.sin(u * Math.PI * 2) * .42 * side;
    z += 2.55 * arc;
    y += .22 * arc;
    tilt -= .22 * arc;
    spin = -side * 12 * Math.PI * u;
  } else if (kind === 'waistOrbit') {
    const a = Math.atan2(z, x) + Math.PI * 2 * u * side;
    const r = Math.hypot(x, z) * (1 - env) + .65 * env;
    x = Math.cos(a) * r; z = Math.sin(a) * r;
    y += (1.16 - y) * env;
    tilt *= 1 - env;
    spin = side * 8 * Math.PI * u;
  } else if (kind === 'bootStall') {
    const foot = smooth(u / .22) * smooth((1 - u) / .42);
    const kick = Math.max(0, (u - .58) / .42);
    x += (toe.x - x) * foot;
    y += (toe.y + .12 - y) * foot + Math.sin(kick * Math.PI) * .94;
    z += (toe.z + .1 - z) * foot;
    pitch = kick * Math.PI * 4; tilt *= 1 - foot;
  } else if (kind === 'summon') {
    scale = smooth((u - .44) / .25);
  }
  return { x, y, z, tilt, pitch, scale, spin, grip: 1 - env };
}
