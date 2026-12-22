import * as THREE from 'three';
import { bearing, catchTurn, divePose, durations, isReceive, isThrow, releasePoint, runningTurn, strideLength, trickDisc, tricks, useFlick } from './athlete-moves.js';
import { ATHLETE_SCALE, bankAngle, GRIP_OFFSET } from './match-disc.js';
import { playerMotion } from './player-motion.js';

export const groups = {
  Footwork: { idle: 'Ready', walk: 'Walk', run: 'Sprint', backpedal: 'Backpedal', left: 'Strafe left', right: 'Strafe right', carry: 'Run with disc', cut: 'Plant & cut', mark: 'Close out & mark' },
  Sequences: { stridePass: 'Catch, carry & pass', plantPass: 'Low catch & pivot', touchPass: 'Give & go' },
  Attack: { pass: 'Quick pass', throw: 'Charged throw', curve: 'Curve shot', solar: 'Solar shot', chain: 'Chain redirect', fake: 'Pump fake', drop: 'Drop-pass', juke: 'Counter-juke' },
  Defense: { catch: 'Receive', pickup: 'Running pickup', intercept: 'Interception', brace: 'Keeper reach', parry: 'Deflection', perfect: 'Perfect catch', counter: 'Solar return', dive: 'Dive & slide', diveCatch: 'Diving catch', slip: 'Stumble', stun: 'Stun & recover' },
  'Vyro contact plays': { tackle: 'Dive tackle', strip: 'Diving strip' },
  Tricks: { summon: 'Summon', spinAir: 'Air spin', flip: 'Coin flip', boomerang: 'Boomerang', waistOrbit: 'Waist orbit', bootStall: 'Boot kick' },
  Result: { win: 'Celebrate', lose: 'Defeat' },
  Showcase: { rally: '30-second rally' },
};

const receives = ['catch', 'perfect', 'intercept', 'parry'];
const phase = (value, duration) => THREE.MathUtils.clamp(value / duration, 0, 1);
export const isSequence = name => Object.hasOwn(groups.Sequences, name);
export const isDuel = name => name === 'strip' || name === 'tackle';
export const isDive = name => name === 'dive' || name === 'diveCatch' || isDuel(name);
export const diveTiming = { launch: .56, contact: .56 + playerMotion.boostT * .76, land: .56 + playerMotion.boostT, duration: 2.25 };
export const sequenceFilm = {
  stridePass: { release: 3.35, label: 'New York at Atlanta · 3:26', url: 'https://www.youtube.com/watch?v=FO1eKPXcK2E&t=206s' },
  plantPass: { release: 2.39, label: 'Scandal vs. Brute Squad · 0:17', url: 'https://www.youtube.com/watch?v=a1HelzBNN-0&t=17s' },
  touchPass: { release: 1.29, label: 'USA vs. Japan · 20:20', url: 'https://www.youtube.com/watch?v=jCCQGsqVPrA&t=1220s' },
};
export const sequenceDuration = name => sequenceFilm[name].release + 1.06;
export function moveDuration(name) {
  if (isSequence(name)) return sequenceDuration(name);
  if (isDive(name)) return diveTiming.duration;
  return (tricks[name] || 1.35) + .9;
}

function sequence(name, time, lefty, target, source) {
  const step = THREE.MathUtils.smoothstep;
  const plant = name === 'plantPass', quick = name === 'touchPass';
  const contact = .82, release = sequenceFilm[name].release;
  const t = time % sequenceDuration(name);
  const shot = quick ? 'chain' : 'throw';
  const start = release - releasePoint * durations[shot];
  const gather = Math.min(.43, start - contact);
  const from = catchTurn(source, 1), to = target - Math.sin(target) * .35;
  const prep = step(t, contact - .36, contact - .02);
  const rear = Math.abs(bearing(target)) > Math.PI / 2;
  const runOut = step(t, release + .1, release + .68);
  const turn = step(t, contact + .09, quick ? release - .04 : plant ? 1.68 : 1.62);
  const windup = step(t, start - .58, start);
  const carry = runningTurn(to, 0);
  const heading = quick || plant ? to : THREE.MathUtils.lerp(carry, to, windup);
  const pivot = (from * prep + (heading - from) * turn) * (1 - runOut);
  const stopOnCatch = plant || (rear && quick);
  const brake = plant ? [.59, 1.17] : rear && quick ? [.6, 1.02] : [.53, .94];
  const accelerate = stopOnCatch ? [release + .46, release + .91] : [1.08, 1.6];
  const reduction = stopOnCatch ? 5 : quick ? 1.1 : 1.9;
  let speed = 5 - reduction * (step(t, ...brake) - step(t, ...accelerate));
  let distance = 5 * t - reduction * (ramp(t, ...brake) - ramp(t, ...accelerate));
  if (rear && !plant && !quick) {
    speed -= 5 * (step(t, start - .69, start - .23) - step(t, release + .46, release + .91));
    distance -= 5 * (ramp(t, start - .69, start - .23) - ramp(t, release + .46, release + .91));
  }
  const holding = t >= contact && t < release;
  const charge = quick ? 0 : .85 * windup;
  const input = {
    alive: true, face: pivot, lefty, holding, low: plant && t < contact + gather, high: quick && t < contact + gather,
    look: t < contact ? source : bearing(target - pivot), incoming: Math.sin(source) * .79,
    aim: Math.sin(target) * .35 * turn, flick: useFlick(target - from, lefty),
    x: 0, y: distance, vx: 0, vy: speed, speed01: speed * .148, stridePhase: distance / strideLength(5, 2.1), runningPlay: true,
    charge: holding ? charge : 0, redirect: quick && t >= contact && t < release,
  };
  if (t < contact) input.approach = { progress: prep, low: plant, high: quick };
  else if (t < contact + gather) input.move = { kind: 'catch', u: (t - contact) / gather };
  else if (t >= start && t < start + durations[shot]) input.move = { kind: shot, charge, u: (t - start) / durations[shot] };
  const away = t < contact ? (contact - t) * 9 : Math.max(0, t - release) * 9;
  const beat = t < contact ? 'Track the pass' : t < contact + gather ? 'Secure the catch'
    : t < start - .58 ? (plant ? 'Plant and turn' : 'Carry in stride')
    : rear && t < start ? 'Plant and turn' : t < release ? (input.flick ? 'Flick' : 'Backhand') : 'Follow through and cut';
  return { name, input, beat, lift: 0, pitch: 0, lean: 0, pivot, away, angle: t < contact ? source : target, outgoing: t >= release };
}

// Integral of smoothstep: a scrubbed stride lands on the same foot as playback.
function ramp(t, start, end) {
  const u = phase(t - start, end - start);
  return (end - start) * u ** 3 * (1 - u / 2) + Math.max(0, t - end);
}

function layout(name, time, lefty) {
  const { launch, contact, land, duration } = diveTiming;
  const t = time % duration, age = t - launch, after = t - contact;
  const duel = isDuel(name), catching = name === 'diveCatch';
  const recovery = .45;
  const step = THREE.MathUtils.smoothstep;
  const speed = 4.5 * (1 - step(t, launch, launch + .15)) + 3 * step(t, land + recovery, 1.63);
  const approach = 4.5 * (t - ramp(t, launch, launch + .15));
  const exit = 3 * ramp(t, land + recovery, 1.63);
  const input = { alive: true, lefty, face: 0, x: 0, y: approach + exit, vx: 0, vy: speed, speed01: speed * .148,
    holding: (catching || name === 'strip') && after >= 0, stridePhase: approach / strideLength(4.5, 2.1) + exit / strideLength(3, 2.1) };
  input.defending = duel && age < 0;
  input.winding = duel && age > -.13 && age < 0;
  if (age >= 0 && t < land + recovery) {
    input.flight = divePose(t < land, age / (land - launch), 1 - (t - land) / recovery, name !== 'dive');
    input.jetting = input.flight.pitch > .5;
  }
  if (name !== 'dive' && after >= 0 && after < durations[name]) input.move = { kind: name, u: after / durations[name] };
  if (catching && age > 0 && after < 0) input.approach = { progress: step(age, 0, .18) };
  const beat = t < launch ? 'Close the gap' : t < contact ? 'Full extension'
    : t < land ? (catching ? 'Secure the rim' : name === 'strip' ? 'Take possession' : 'Contact')
    : t < land + .2 ? 'Slide' : 'Recover';
  const travel = 2.12 * (step(t, .24, land + .29) - step(contact, .24, land + .29));
  const sample = { name, input, beat, t, after, lift: input.flight?.lift || 0, pitch: input.flight?.pitch || 0,
    lean: 0, pivot: 0, away: 0, angle: 0, outgoing: false, travel };
  if (duel) {
    const run = 2.6 * (1 - step(after, -.08, .08));
    sample.opponent = { alive: true, lefty: !lefty, face: 0, holding: name === 'strip' && after < 0,
      vx: 0, vy: run, speed01: run * .148, stridePhase: .18 + after * 1.36, stunned: after >= 0 && after < 1.1 };
  }
  return sample;
}

export function sampleMove(name, time, lefty, targetAngle = 0, sourceAngle = 0) {
  if (isDive(name)) return layout(name, time, lefty);
  if (isSequence(name)) return sequence(name, time, lefty, targetAngle, sourceAngle);
  const t = time % moveDuration(name);
  const input = { alive: true, lefty, face: 0, speed01: 0, vx: 0, vy: 0 };
  let away = 0, lift = 0, pitch = 0, lean = 0;
  function play(kind, age) {
    if (age >= 0 && age < durations[kind]) input.move = { kind, u: age / durations[kind], spin: input.spin };
  }
  function approach(remaining, high, one) {
    input.approach = { high, one, progress: 1 - THREE.MathUtils.smoothstep(remaining, .02, .36) };
    away = remaining * 8;
  }
  if (name === 'mark' || name === 'cut') {
    const mark = name === 'mark', side = lefty ? -1 : 1;
    const shift = THREE.MathUtils.smoothstep(t, .57, .92) - THREE.MathUtils.smoothstep(t, 1.63, 2.07);
    input.defending = mark;
    input.vx = side * (mark ? 3.4 : 5) * shift;
    input.vy = (mark ? 3.8 : 5) * (1 - shift);
    const cross = ramp(t, .57, .92) - ramp(t, 1.63, 2.07);
    input.x = side * (mark ? 3.4 : 5) * cross;
    input.y = (mark ? 3.8 : 5) * (t - cross);
    input.speed01 = Math.hypot(input.vx, input.vy) * .148;
    input.look = -side * .6 * shift;
  } else if (name === 'pickup') {
    const age = t - .81;
    input.vy = 4.8;
    input.speed01 = .71;
    input.holding = age >= 0;
    input.low = age < durations.catch;
    if (age < 0) { approach(-age, false, true); input.approach.low = true; }
    else play('catch', age);
  } else if (['run', 'walk', 'carry', 'backpedal', 'left', 'right'].includes(name)) {
    input.vx = name === 'left' ? -5 : name === 'right' ? 5 : 0;
    input.vy = input.vx ? 0 : name === 'backpedal' ? -4 : name === 'walk' ? 1.4
      : (name === 'carry' ? playerMotion.capHold : playerMotion.cap) / ATHLETE_SCALE;
    input.speed01 = Math.hypot(input.vx, input.vy) * .148;
    input.holding = name === 'carry';
  } else if (tricks[name]) {
    input.holding = true;
    const u = phase(t - .36, tricks[name]);
    if (u < 1 && (u > 0 || name === 'summon')) input.trick = { kind: name, u };
  } else if (isThrow(name) || name === 'drop' || name === 'fake') {
    const release = .99;
    const quick = name === 'pass' || name === 'chain' || name === 'drop' || name === 'counter';
    input.holding = t < release || name === 'fake';
    if (name === 'chain' || name === 'counter') {
      if (t < .65) { input.holding = false; approach(.65 - t, name === 'counter', false); }
      else if (t < release) {
        const receive = name === 'chain' ? 'catch' : 'perfect';
        play(receive, (t - .65) * durations[receive] / (release - .65 - releasePoint * durations[name]));
      }
    }
    const start = release - (name === 'fake' || name === 'drop' ? 0 : releasePoint * durations[name]);
    const charge = name === 'pass' ? .15 : quick ? 0 : name === 'solar' ? 1 : .82;
    const windup = name === 'pass' ? start - .21 : .22;
    input.charge = t >= release ? 0 : phase(t - windup, start - windup) * charge;
    input.freeSolar = name === 'counter' && input.holding;
    input.spin = name === 'curve' ? (lefty ? -1 : 1) : 0;
    if (t >= start) {
      play(name, t - start);
      if (input.move) input.move.charge = charge;
      if (!input.holding) away = (t - release) * (name === 'drop' ? -3 : 9);
    }
  } else if (receives.includes(name) || name === 'brace') {
    play(name, t - .64);
    input.holding = t >= .64 && name !== 'parry' && name !== 'brace';
    input.freeSolar = input.holding && name === 'perfect';
    if (t < .64) approach(.64 - t, name === 'perfect' || name === 'brace', name === 'intercept');
    if (name === 'brace') away = 0;
    if (t >= .64 && name === 'parry') away = (t - .64) * 8;
  } else if (name === 'juke') {
    input.holding = true;
    input.juke = t >= .6 && t < .82 ? phase(t - .6, .22) : 0;
    input.cutSide = lefty ? -1 : 1;
    lift = .82 * Math.sin(input.juke * Math.PI);
    lean = .38 * input.cutSide * Math.sin(input.juke * Math.PI);
  } else if (name === 'slip') input.slip = t > .4 && t < 1.14;
  else if (name === 'stun') input.stunned = t > .4 && t < 1.25;
  else if (name === 'win') { input.dance = 'Dance_Loop'; input.celebrate = true; }
  else if (name === 'lose') input.lose = true;
  const receiving = input.approach || isReceive(input.move?.kind);
  const relay = name === 'chain' || name === 'counter';
  const angle = receiving ? sourceAngle : targetAngle;
  let pivot = 0;
  if (receiving && !input.flight) {
    const prep = input.approach?.progress ?? 1 - THREE.MathUtils.smoothstep(input.move.u, .3, 1);
    pivot = catchTurn(angle, prep);
    input.incoming = Math.sin(angle) * .79;
  } else if (isThrow(name) || name === 'fake') {
    const turn = THREE.MathUtils.smoothstep(t, .10, .68) * (1 - THREE.MathUtils.smoothstep(t, 1.5, 2.15));
    input.flick = useFlick(angle, lefty);
    input.aim = Math.sin(angle) * .35 * turn;
    pivot = angle * turn - input.aim;
  }
  if (relay && !input.approach && t >= .65) {
    input.redirect = true;
    const redirect = THREE.MathUtils.smoothstep(t, .71, .98);
    const from = catchTurn(sourceAngle, 1);
    const to = targetAngle - Math.sin(targetAngle) * .35;
    pivot = (from + bearing(to - from) * redirect) * (1 - THREE.MathUtils.smoothstep(t, 1.5, 2.15));
    input.aim = Math.sin(targetAngle) * .35 * redirect;
    input.flick = useFlick(targetAngle - from, lefty);
  }
  input.face = pivot;
  input.studioTime = t;
  // Studio playback stays centered, but the shoe solver needs the same
  // court-space trajectory as a live athlete, even while scrubbing.
  input.x ??= input.vx * t;
  input.y ??= input.vy * t;
  if (input.speed01) {
    const speed = name === 'cut' ? 5 : name === 'mark' ? 3.8 : Math.hypot(input.vx, input.vy);
    const cycles = Math.round(speed * moveDuration(name) / strideLength(speed, 2.1));
    input.stridePhase = t * cycles / moveDuration(name) * (name === 'backpedal' ? -1 : 1);
  }
  return { input, lift, pitch, lean, away, name, pivot, angle: (receiving && !input.flight) || isThrow(name) ? angle : 0, outgoing: t >= .99 && isThrow(name) };
}

const up = new THREE.Vector3(0, 1, 0), target = new THREE.Vector3();
const stripPose = { point: new THREE.Vector3(), rotation: new THREE.Quaternion() };
export function showDive(models, disc, sample, yaw, dt) {
  const { name, input, opponent, pitch, lift, travel, t, after } = sample;
  if (dt > 1 / 60) {
    const steps = Math.ceil(dt * 60);
    dt /= steps;
    for (let i = steps - 1; i > 0; i--) {
      showDive(models, disc, layout(name, Math.max(0, t - i * dt), input.lefty), yaw, dt);
    }
  }
  const sign = input.lefty ? 1 : -1;
  const diver = models[0].R;
  const tip = Math.sin(pitch);
  const strip = name === 'strip';
  const step = THREE.MathUtils.smoothstep;
  disc.visible = false;
  disc.scale.setScalar(1);
  if (opponent) {
    const runner = models[1].R;
    const recoil = step(after, 0, .18);
    runner.root.position.set(sign * ((strip ? .42 : .21) + .44 * recoil), 0,
      (strip ? .63 : .48) + .65 * Math.min(0, after) + .64 * recoil).applyAxisAngle(up, yaw);
    runner.root.rotation.set(0, yaw + sign * .48 * recoil, -sign * .18 * Math.sin(Math.PI * recoil), 'YXZ');
    if (dt) runner.update(dt, t, opponent);
    runner.ground();
    if (strip && after < 0) {
      runner.discSocket.getWorldPosition(disc.position);
      runner.discSocket.getWorldQuaternion(disc.quaternion);
      disc.visible = true;
      if (input.flight) {
        const hit = disc.userData.strip ||= { point: new THREE.Vector3(), rotation: new THREE.Quaternion() };
        hit.point.copy(disc.position).applyAxisAngle(up, -yaw);
        hit.rotation.setFromAxisAngle(up, -yaw).multiply(disc.quaternion);
      } else disc.userData.strip = null;
    }
    if (strip && input.flight && disc.userData.strip && after < durations.strip * .25) {
      const hit = disc.userData.strip;
      stripPose.rotation.setFromAxisAngle(up, yaw).multiply(hit.rotation);
      stripPose.point.copy(hit.point).applyAxisAngle(up, yaw);
      input.stripTarget = stripPose;
    }
  }
  const x = opponent ? -sign * (strip ? .43 : .17) : 0;
  diver.root.position.set(x, lift, travel - tip - (opponent ? .52 : 0)).applyAxisAngle(up, yaw);
  diver.root.rotation.set(pitch, yaw, 0, 'YXZ');
  if (dt) diver.update(dt, t, input);
  diver.ground();
  if (!input.holding && name !== 'diveCatch') return;
  disc.visible = true;
  if (input.holding) {
    diver.discSocket.getWorldPosition(disc.position);
    diver.discSocket.getWorldQuaternion(disc.quaternion);
  } else {
    disc.position.set(sign * .14, .83 - .5 * after, 1.25 - 4.2 * after).applyAxisAngle(up, yaw);
    if (diver.discSocket.visible) disc.position.lerp(diver.discSocket.getWorldPosition(target), step(after, -.13, 0));
    disc.rotation.set(0, yaw - 10 * after, 0);
    disc.scale.setScalar(step(after, -.6, -.36));
  }
}

const toe = new THREE.Vector3(), gripPlane = new THREE.Quaternion();
export function showMove(R, disc, sample, yaw) {
  const { input, pitch, lean, lift, away, name } = sample;
  const tip = Math.sin(pitch), fx = Math.sin(yaw), fz = Math.cos(yaw);
  R.root.rotation.set(pitch, yaw + sample.pivot, lean, 'YXZ');
  R.root.position.set(-fx * tip, lift + .3 * tip, -fz * tip);
  R.ground();
  if (!sample.outgoing) disc.userData.flight = null;
  disc.visible = !!input.holding || (away !== 0 && Math.abs(away) < 3.5) || (away === 0 && sample.outgoing);
  if (!disc.visible) return;
  const hand = input.lefty ? R.hands.l : R.hands.r;
  const socket = R.discSocket?.visible ? R.discSocket : null;
  if (socket && !sample.outgoing && !away && !input.trick) {
    socket.getWorldPosition(disc.position);
    socket.getWorldQuaternion(disc.quaternion);
    disc.scale.setScalar(1);
    return;
  }
  (socket || hand).getWorldPosition(disc.position);
  const local = v => ({ x: v.x * fz - v.z * fx, y: v.y, z: v.x * fx + v.z * fz });
  const grip = local(disc.position);
  if (!socket) grip.z += GRIP_OFFSET;
  grip.y = Math.max(.18, grip.y);
  let point = { ...grip, pitch: 0, tilt: socket ? socket.rotation.z : bankAngle(input.charge || 0, input.lefty), scale: 1, spin: 0 };
  if (sample.outgoing) {
    // Capture the release plane once. The disc cannot follow a retreating
    // wrist, even when playback is paused and the athlete is rotated.
    const flight = disc.userData.flight;
    if (!flight || flight.name !== name || flight.lefty !== input.lefty || flight.angle !== sample.angle || away < flight.away) {
      const plane = socket && socket.getWorldQuaternion(new THREE.Quaternion())
        .premultiply(gripPlane.setFromAxisAngle(up, -yaw));
      disc.userData.flight = { ...point, name, angle: sample.angle, lefty: input.lefty, plane };
    }
    const start = disc.userData.flight;
    start.away = away;
    const lateral = (input.spin || 0) * away * away * .09;
    point.x = start.x + Math.sin(sample.angle) * away + Math.cos(sample.angle) * lateral;
    point.y = start.y - .01 * away * away;
    point.z = start.z + Math.cos(sample.angle) * away - Math.sin(sample.angle) * lateral;
    point.tilt = start.tilt;
    point.spin = away * (input.lefty !== input.flick ? -3 : 3);
    point.scale = 1 - THREE.MathUtils.smoothstep(away, 2.5, 3.5);
  } else if (input.trick) {
    const boot = input.lefty ? R.bones.toeL : R.bones.toeR;
    point = trickDisc(name, input.trick.u, input.lefty, grip, local(boot.getWorldPosition(toe)));
  } else if (away) {
    const travel = THREE.MathUtils.smoothstep(Math.abs(away), 0, 1);
    point.x = grip.x + Math.sin(sample.angle) * away;
    const targetY = name === 'drop' ? .7 : name === 'pickup' ? .57 : input.low ? 1 : name === 'diveCatch' ? 1.24 : input.approach?.high ? 1.67 : 1.46;
    point.y = THREE.MathUtils.lerp(grip.y, targetY, travel);
    point.z = grip.z + Math.cos(sample.angle) * away;
    point.spin = away * (input.lefty ? -3 : 3);
    point.scale = 1 - THREE.MathUtils.smoothstep(Math.abs(away), 2.5, 3.5);
  }
  disc.position.set(fz * point.x + fx * point.z, point.y, fx * -point.x + fz * point.z);
  disc.rotation.set(point.pitch, yaw, point.tilt, 'YXZ');
  const plane = disc.userData.flight?.plane;
  if (plane) {
    gripPlane.setFromAxisAngle(up, yaw).multiply(plane);
    disc.quaternion.slerp(gripPlane, 1 - THREE.MathUtils.smoothstep(away, 0, 1.1));
  }
  disc.rotateY(point.spin);
  if (point.grip && socket) disc.quaternion.slerp(socket.getWorldQuaternion(gripPlane), point.grip);
  disc.scale.setScalar(point.scale);
}
