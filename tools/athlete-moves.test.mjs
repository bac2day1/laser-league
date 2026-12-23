import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Box3, Object3D, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { ace, jet } from '../game/quaternius.js';
import { advanceMove, bearing, catchTurn, divePose, incomingDisc, isThrow, liveDive, outletStance, pressureSide, releasePoint, startMove, throwKind, useFlick } from '../game/athlete-moves.js';
import { ATHLETE_SCALE, STUDIO_RADIUS, matchDisc } from '../game/match-disc.js';
import { diveTiming, groups, sampleMove, showMove } from '../game/move-studio.js';
import { sampleRally } from '../game/rally-studio.js';
import { athleteInfo, decodeLook, encodeLook, initialLook, stars } from '../game/athlete-profile.js';
import { customPlayer } from '../game/match-kits.js';
import { playerMotion } from '../game/player-motion.js';
import { hydrateRecords, isHeroUnlocked, PASS_TIERS, passProgress, recordLabResult, XP_PER_TIER } from '../game/records.js';

test('saved athlete keeps the selected uniform, number and equipment across the lobby wire format', () => {
  const look = { ...decodeLook(initialLook), body: 1, cut: 3, print: 3, pattern: 2, number: 92, gear: 4 };
  const id = encodeLook(look);
  assert.match(id, /^[a-z0-9-]{1,40}$/);
  assert.deepEqual(decodeLook(id), look);
  const player = customPlayer(athleteInfo(id));
  assert.deepEqual([player.body, player.print, player.design, player.number, player.gear], ['jet', 'orbit', 'apogee', 92, 'puglin']);
  assert.equal(customPlayer(athleteInfo(initialLook)).gear, 'none');
  for (const invalid of [{ number: 0 }, { cut: 0 }, { beard: 1 }, { gear: 14 }, { cut: 14 }, { body: 0 }]) {
    assert.equal(athleteInfo(encodeLook({ ...look, ...invalid })), null);
  }
});

test('new cuts and gear keep one slot each; the two shirt collections unlock per print', async () => {
  const records = await import('../game/records.js?circuit-shirts');
  const look = { ...decodeLook(initialLook), cut: 10, gear: 10, print: 4, pattern: 1, number: 55 };
  const id = encodeLook(look);
  assert.deepEqual(decodeLook(id), look);
  assert.equal(customPlayer(athleteInfo(id)).design, 'decibel');
  records.hydrateRecords({ xp: 7 * XP_PER_TIER });
  assert.ok(records.isHeroUnlocked(id));
  assert.equal(records.isHeroUnlocked(encodeLook({ ...look, pattern: 2 })), false);
  const floral = encodeLook({ ...look, print: 5 });
  assert.equal(records.isHeroUnlocked(floral), false);
  records.hydrateRecords({ xp: 22 * XP_PER_TIER });
  assert.ok(records.isHeroUnlocked(floral));
  assert.equal(customPlayer(athleteInfo(floral)).design, 'hanami');
});

test('a mixed personal look needs every earned part, not just the first one', async () => {
  const records = await import('../game/records.js?mixed-look');
  const look = { ...decodeLook(initialLook), cut: 4, beard: 2, gear: 6 };
  const id = encodeLook(look);
  assert.deepEqual(decodeLook(id), look);
  records.hydrateRecords({ xp: XP_PER_TIER, freePlay: false });
  assert.ok(records.isHeroUnlocked(encodeLook({ ...look, beard: 0, gear: 5 })));
  assert.equal(records.isHeroUnlocked(id), false);
  records.hydrateRecords({ xp: 2 * XP_PER_TIER });
  assert.ok(records.isHeroUnlocked(id));
});

test('returning players unlock each wearable Icon at its original reward threshold', () => {
  for (const star of stars) {
    const tier = PASS_TIERS.find(t => t.id === star.reward).tier;
    const xp = (tier - 1) * XP_PER_TIER;
    hydrateRecords({ xp: xp - 1, freePlay: false });
    assert.equal(isHeroUnlocked(star.id), false, star.name);
    if (tier === 40) {
      const { unlocks } = recordLabResult({ score9: 1 });
      assert.deepEqual(unlocks.map(u => u.id), ['apex', 'jade-dragon']);
      assert.equal(passProgress().maxTier, 40);
    } else hydrateRecords({ xp });
    assert.equal(isHeroUnlocked(star.id), true, star.name);
    assert.equal(encodeLook(athleteInfo(star.id).look), star.look);
  }
});

// Exercise the shipped skeletons and clips without requiring a DOM for textures.
async function athlete(hero, height = 3.5) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(parser => ({
    name: 'skipTextures',
    beforeRoot() {
      for (const material of parser.json.materials ?? []) delete material.pbrMetallicRoughness;
    },
  }));
  const [body, driver, motion] = await Promise.all([hero.skinGlbs[0], 'anims.glb', hero.motionFile].map(async file => {
    const bytes = await readFile(new URL('../assets/kk/' + file, import.meta.url));
    return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  }));
  const rig = body.scene, root = new Object3D(), holder = new Object3D();
  root.add(holder);
  holder.add(rig);
  const actor = hero.motion(rig, driver.scene, motion);
  root.scale.setScalar(height / actor.height);
  function update(input, dt = 1 / 120) {
    root.position.set(input.x ?? 0, 0, input.y ?? 0);
    root.rotation.y = input.face;
    actor.sync({ ...input, arenaScale: ATHLETE_SCALE }, { shots: [] }, dt);
    actor.ground();
  }
  return { ...actor, rig, root, update };
}

for (const hero of [ace, jet]) {
  test(`${hero.name} covers the court in measured strides and plants the ball of each shoe`, async t => {
    const actor = await athlete(hero);
    t.after(actor.dispose);
    const point = new Vector3();
    function steps(vy, holding, height) {
      actor.root.scale.setScalar(height / actor.height);
      const feet = [actor.feet.toeL, actor.feet.toeR].map(ball => ({ ball, strikes: [], slip: 0, contact: 0 }));
      const input = { x: 0, vx: 0, vy, speed01: vy * .74 / 6, face: 0, holding };
      for (let frame = 0; frame < 480; frame++) {
        actor.update({ ...input, y: vy * frame / 120 });
        if (frame < 90) continue;
        for (const foot of feet) {
          foot.ball.getWorldPosition(point);
          if (point.y > .11 * actor.root.scale.x) foot.swing = true;
          if (point.y >= .05 * actor.root.scale.x) {
            foot.last = null;
            continue;
          }
          if (foot.swing) {
            foot.strikes.push(frame);
            foot.swing = false;
          }
          if (foot.last != null) {
            foot.slip += Math.abs(point.z - foot.last);
            foot.contact += vy / 120;
          }
          foot.last = point.z;
        }
      }
      for (const { slip, contact, strikes } of feet) {
        assert.ok(strikes.length >= 2 && contact > 1, `missing support at ${vy}`);
        assert.ok(slip / contact < .18, `support drift at ${vy}: ${slip / contact}`);
      }
      const { strikes } = feet[0];
      return (strikes.length - 1) * 2 * 60 * 120 / (strikes.at(-1) - strikes[0]);
    }
    const walk = steps(2.4, false, 3.5), jog = steps(6, false, 3.5), sprint = steps(playerMotion.cap, true, 3.5);
    assert.ok(walk > 90 && walk < 120 && jog > walk && jog < 160 && sprint > jog && sprint < 185);
    assert.ok(steps(6, true, 3.3) > steps(6, true, 3.7), 'taller players cover more ground per stride');
    const blocked = { x: 0, y: 2, vx: 0, vy: 6, speed01: .74, face: 0 };
    for (let i = 0; i < 120; i++) actor.update(blocked);
    const pose = actor.feet.toeL.getWorldPosition(point.clone());
    for (let i = 0; i < 30; i++) actor.update(blocked);
    assert.ok(pose.distanceTo(actor.feet.toeL.getWorldPosition(point)) < .001, 'no ground covered, no stride');
  });

  test(`${hero.name} carries twist in the forearm and releases between the thumb and fingertips`, async t => {
    const actor = await athlete(hero);
    t.after(actor.dispose);
    for (const lefty of [false, true]) for (const flick of [false, true]) {
      const side = lefty ? 'l' : 'r';
      const bone = name => actor.rig.getObjectByName(`${name}_${side}`);
      const hand = bone('hand'), fore = hand.position.clone().normalize();
      const palm = bone('middle_01').position.clone().add(bone('ring_01').position).normalize();
      const depth = digit => actor.discSocket.worldToLocal(bone(`${digit}_03`).getWorldPosition(new Vector3())).y;
      for (const name of ['pass', 'throw', 'chain', 'stridePass']) {
        const at = name === 'stridePass' ? 3.35 : .99;
        const label = `${name} ${side} ${flick ? 'forehand' : 'backhand'}`;
        for (let frame = -110; frame <= 54; frame++) {
          const { input } = sampleMove(name, at + frame / 120, lefty, flick ? (lefty ? 1 : -1) : 0);
          actor.update(input);
          if (!frame) {
            assert.ok(actor.discSocket.visible && input.flick === flick, label);
            assert.ok(depth('thumb') > 0 && depth('index') < 0 && depth('middle') < 0, label);
          }
          if (!isThrow(input.move?.kind)) continue;
          const q = hand.quaternion;
          assert.ok(fore.angleTo(palm.clone().applyQuaternion(q)) < .46, `${label} wrist bend`);
          assert.ok(2 * Math.atan2(Math.abs(q.y), Math.abs(q.w)) < .22, `${label} wrist twist`);
        }
      }
    }
  });

  test(`${hero.name} rolls a hip carry into a live tap pass while still running`, async t => {
    const actor = await athlete(hero);
    t.after(actor.dispose);
    for (const fps of [30, 60, 120]) for (const lefty of [false, true]) for (const flick of [false, true]) {
      const player = {}, up = new Vector3(0, 1, 0);
      const input = { x: 0, vx: 0, vy: 6, face: 0, speed01: .74, lefty, flick, aim: flick ? (lefty ? .5 : -.5) : 0 };
      for (let frame = -fps; frame < fps * .12; frame++) {
        if (frame === 0) startMove(player, 'pass');
        const move = advanceMove(player, 1 / fps, false);
        actor.update({ ...input, y: 6 * (frame + 1) / fps, holding: frame < 0, move }, 1 / fps);
        if (move?.u >= releasePoint) break;
      }
      assert.ok(player.move.u >= releasePoint);
      const bank = up.angleTo(up.clone().applyQuaternion(actor.discSocket.quaternion));
      assert.ok(bank < .55, `${fps} fps: rim still tilted ${bank} radians at release`);
    }
  });
}

test('a dive interrupts a drop-pass, but keeps the diving catch through landing', () => {
  const actor = { idleTrk: { kind: 'flip' } };
  startMove(actor, 'drop');
  assert.equal(actor.idleTrk, null);
  assert.equal(advanceMove(actor, .016, false, true), null);
  startMove(actor, 'diveCatch');
  assert.equal(advanceMove(actor, .08, false, true).kind, 'diveCatch');
  assert.equal(advanceMove(actor, .08, true), null);
  for (const quick of [true, false]) {
    const air = divePose(true, 1, 0, quick), landing = divePose(false, 1, 1, quick);
    assert.ok(Math.abs(air.lift - landing.lift) < 1e-6);
    assert.equal(air.pitch, landing.pitch);
  }
});

test('an early dive hit and immediate outlet cannot skip takeoff or snap upright', () => {
  for (const fps of [30, 60, 120]) {
    const actor = {};
    for (let i = 0; i < fps / 2; i++) {
      const t = i / fps, last = actor.flight;
      actor.flight = liveDive(actor, 1 / fps, t < .08, t < .03 ? t / .34 : .92, t < .2 ? .9 : 0, true);
      assert.ok(Math.abs((actor.flight?.pitch ?? 0) - (last?.pitch ?? 0)) <= 11 / fps);
      if (t > .15 && t < .2) assert.ok(actor.flight.pitch > 1);
    }
    assert.equal(actor.flight, null);
  }
});

test('chain releases distinguish quick redirects, ignition and keeper returns', () => {
  assert.equal(throwKind({ pass: true, charge: .4 }), 'pass');
  assert.equal(throwKind({ charge: .4 }), 'throw');
  assert.equal(throwKind({ charge: 0, chain: 2 }), 'chain');
  assert.equal(throwKind({ charge: 0, chain: 3, solar: true }), 'solar');
  assert.equal(throwKind({ charge: 0, solar: true, counter: true }), 'counter');
  assert.equal(throwKind({ charge: .5, spin: -.4 }), 'curve');
});

test('the strip transfers possession on contact; both contact plays stun the opponent', () => {
  const { contact, land } = diveTiming;
  for (const lefty of [false, true]) {
    const before = sampleMove('strip', contact - .02, lefty);
    assert.ok(before.opponent.holding && !before.input.holding);
    for (const play of ['strip', 'tackle']) {
      assert.ok(!sampleMove(play, contact - .02, lefty).opponent.stunned);
      for (const t of [contact, land, land + .24, land + .6]) {
        const { opponent, input } = sampleMove(play, t, lefty);
        assert.ok(opponent.stunned && !opponent.holding);
        assert.equal(input.holding, play === 'strip');
      }
      assert.ok(!sampleMove(play, contact + 1.12, lefty).opponent.stunned);
    }
    assert.ok(!sampleMove('diveCatch', contact - .02, lefty).input.holding);
    for (const t of [contact, land, land + .24, land + .6]) {
      assert.ok(sampleMove('diveCatch', t, lefty).input.holding);
    }
    const actor = {};
    startMove(actor, 'strip');
    assert.equal(advanceMove(actor, .02, false, true).kind, 'strip');
  }
});

test('a live throw shows the forward stroke before follow-through, independent of frame rate', () => {
  const actor = {};
  startMove(actor, 'throw');
  const first = advanceMove(actor, 1 / 60, false).u;
  assert.ok(first > 0 && first < releasePoint);
  advanceMove(actor, 1 / 60, false);
  const third = advanceMove(actor, 1 / 60, false).u;
  assert.ok(third > releasePoint);
  startMove(actor, 'throw');
  assert.ok(Math.abs(advanceMove(actor, .05, false).u - third) < 1e-6);
});

test('prepare the catch before contact, but not for misses or the player’s own release', () => {
  const player = { x: 0, y: 0, vx: 0, vy: 0, r: .7, team: 'A' };
  const disc = { x: 0, y: -4, vx: 0, vy: 20, r: .4, lastTeam: 'A' };
  const approach = incomingDisc(player, disc);
  assert.ok(approach.progress > 0 && approach.progress < 1);
  assert.equal(incomingDisc(player, { ...disc, x: 2 }), null);
  assert.equal(incomingDisc(player, { ...disc, vy: -20 }), null);
  assert.equal(incomingDisc(player, { ...disc, thrower: player, throwT: .1 }), null);
  assert.equal(incomingDisc(player, { ...disc, overcharge: 2, lastTeam: 'B' }).high, true);
});

test('a released disc stays on its own line when the wrist follows through', () => {
  const disc = new Object3D(), socket = new Object3D();
  const actor = { root: new Object3D(), hands: {}, discSocket: socket, ground() {} };
  actor.root.add(socket);
  socket.position.set(-.2, 1.4, .6);
  socket.rotation.set(.34, -.12, .15);
  showMove(actor, disc, sampleMove('throw', .99, false), 0);
  const release = disc.position.clone();
  assert.ok(disc.quaternion.angleTo(socket.quaternion) < 1e-6, 'retain pitch and bank at release');
  const up = new Vector3(0, 1, 0), normal = up.clone().applyQuaternion(disc.quaternion);
  socket.position.set(-.8, .87, -.12);
  socket.rotation.set(1.2, .7, 0);
  showMove(actor, disc, sampleMove('throw', .99, false), .4);
  assert.ok(up.clone().applyQuaternion(disc.quaternion).distanceTo(normal.applyAxisAngle(up, .4)) < 1e-6);
  showMove(actor, disc, sampleMove('throw', 1.04, false), 0);
  assert.equal(disc.position.x, release.x);
  assert.ok(disc.position.z > release.z && Math.abs(disc.position.y - release.y) < .01);
});

test('throw selection mirrors the open side and stays stable near the changeover', () => {
  for (const left of [true, false]) {
    const side = left ? 1 : -1;
    assert.ok(useFlick(side * 1.1, left));
    assert.ok(!useFlick(-side * 1.1, left));
    assert.ok(!useFlick(0, left));
    assert.ok(useFlick(side * .25, left, true));
    assert.ok(!useFlick(side * .25, left, false));
  }
});

test('a moving receiver meets passes from a full circle and turns back out of the catch', () => {
  const player = { x: 2, y: -1, vx: 3, vy: 1, r: .7, team: 'A' };
  for (let degrees = -180; degrees <= 180; degrees += 5) {
    const angle = degrees * Math.PI / 180;
    const dx = Math.sin(angle), dy = Math.cos(angle);
    const disc = { x: 2 + dx * 4, y: -1 + dy * 4, vx: 3 - dx * 20, vy: 1 - dy * 20, r: .4 };
    const approach = incomingDisc(player, disc);
    assert.ok(Math.abs(bearing(approach.angle - angle)) < 1e-6);
    const contact = sampleMove('catch', .64, false, 0, angle);
    assert.ok(Math.abs(bearing(contact.pivot + contact.input.incoming - angle)) < 1e-6);
    assert.equal(sampleMove('catch', 1.3, false, 0, angle).pivot, 0);
    assert.equal(contact.pivot, catchTurn(angle, 1));
  }
});

test('a quick outlet uses the catch pivot instead of the old running direction', () => {
  for (const lefty of [true, false]) {
    const sign = lefty ? 1 : -1;
    const actor = { face: Math.PI, stance: Math.PI, receiving: -sign * 2.2 };
    const aim = actor.face;
    assert.equal(useFlick(aim - outletStance(actor), lefty), true);
    actor.stance = outletStance(actor);
    actor.receiving = null;
    assert.equal(useFlick(aim - outletStance(actor), lefty), true);
    assert.equal(sampleMove('chain', .99, lefty, 0, -sign * 2.2).input.flick, true);
  }
});

test('shielding responds to the nearest active opponent in the carrier’s frame', () => {
  const carrier = { x: 0, y: 0, team: 'A' };
  const marker = { x: 1.6, y: 0, team: 'B' };
  const others = [{ ...carrier, x: -.5 }, { ...marker, x: -.8, stun: .2 }, { ...marker, x: -5 }];
  assert.equal(pressureSide(carrier, others, 0), 0);
  others.push(marker, { ...marker, x: -2 });
  assert.ok(pressureSide(carrier, others, 0) > 0);
  assert.ok(pressureSide(carrier, others, Math.PI) < 0);
});

test('rally loops without a cut, keeps players apart and transfers possession only through flight', () => {
  let last = sampleRally(0, false);
  const contacts = new Set(), techniques = new Set();
  for (let frame = 1; frame <= 30 * 60; frame++) {
    const play = sampleRally(frame / 60, false);
    const { players, holder, flight } = play;
    assert.equal(players.filter(p => p.input.holding).length, flight == null ? 1 : 0);
    for (const [i, p] of players.entries()) {
      const prev = last.players[i];
      assert.ok(Math.hypot(p.x - prev.x, p.y - prev.y) < .1);
      assert.ok(Math.abs(bearing(p.input.face - prev.input.face)) < .15);
      for (const other of players.slice(i + 1)) assert.ok(Math.hypot(p.x - other.x, p.y - other.y) >= 1.4);
    }
    if (holder !== last.holder) {
      if (holder == null) {
        const hand = players[last.holder].input;
        assert.ok(isThrow(hand.move.kind));
        assert.equal(hand.flick, last.players[last.holder].input.flick);
        techniques.add(hand.flick);
      } else {
        assert.equal(holder, last.last.to);
        contacts.add(players[holder].input.move.kind);
      }
    }
    last = play;
  }
  assert.deepEqual(techniques, new Set([true, false]));
  assert.deepEqual(contacts, new Set(['catch', 'intercept', 'perfect', 'diveCatch']));
  assert.deepEqual(last, sampleRally(0, false));
});

test('the reduced visual rim has the same proportions in the arena and studio', () => {
  const size = disc => new Box3().setFromObject(disc, true).getSize(new Vector3());
  const arena = size(matchDisc(null));
  const studio = size(matchDisc(null, undefined, STUDIO_RADIUS));
  assert.ok(Math.abs(arena.x - .72) < 1e-6 && Math.abs(arena.z - .72) < 1e-6);
  assert.ok(studio.multiplyScalar(ATHLETE_SCALE).distanceTo(arena) < 1e-6);
});

test('a moving catch can lead into a carry, a planted turn, or a quick outlet without resetting the stride', () => {
  for (const lefty of [false, true]) {
    for (const name of Object.keys(groups.Sequences)) {
      const frame = t => sampleMove(name, t, lefty, lefty ? 1 : -1, 0);
      assert.ok(frame(.7).input.approach.progress > 0);
      const hit = frame(.82);
      assert.ok(hit.input.holding && hit.input.vy > 0);
      assert.equal(hit.input.move.kind, 'catch');
      const after = frame(1.45);
      if (name === 'touchPass') {
        assert.equal(hit.input.high, true);
        assert.ok(after.outgoing && after.input.vy > 0);
      } else {
        assert.ok(after.input.holding && !after.input.charge);
        assert.equal(after.input.vy === 0, name === 'plantPass');
      }
      const release = frame(name === 'touchPass' ? 1.29 : name === 'plantPass' ? 2.39 : 3.35);
      assert.ok(release.input.flick && release.outgoing && !release.input.holding);
    }
  }
});

test('a rear outlet plants before turning, then resumes the original run without reversing the stride', () => {
  for (const degrees of [-180, -130, 130, 180]) {
    const aim = degrees * Math.PI / 180, feed = -Math.sign(aim) * 70 * Math.PI / 180;
    const frame = t => sampleMove('stridePass', t, aim > 0, aim, feed);
    const release = frame(3.35);
    assert.equal(release.input.vy, 0);
    assert.ok(Math.abs(bearing(release.pivot + release.input.aim - aim)) < 1e-6);
    let phase = 0;
    for (let i = 100; i < 440; i++) {
      const { input, pivot } = frame(i / 100);
      assert.ok(input.stridePhase >= phase - 1e-6);
      if (input.vy > .75) assert.ok(Math.cos(pivot) > 0);
      phase = input.stridePhase;
    }
    assert.ok(frame(4.3).input.vy > 4.9);
  }
});

test('each trick returns a full-size disc to the selected palm, including after rotation', () => {
  const disc = matchDisc(null, undefined, STUDIO_RADIUS);
  const hand = new Vector3();
  const actor = {
    root: new Object3D(), ground() {},
    hands: { l: new Object3D(), r: new Object3D() },
    bones: { toeL: new Object3D(), toeR: new Object3D() },
  };
  actor.hands.l.position.set(.31, 1.1, .3);
  actor.hands.r.position.set(-.31, 1.1, .3);
  actor.root.add(...Object.values(actor.hands), ...Object.values(actor.bones));
  for (const left of [false, true]) {
    for (const key of Object.keys(groups.Tricks)) {
      const sample = sampleMove(key, .5, left);
      sample.input.trick.u = 1;
      showMove(actor, disc, sample, .8);
      actor.hands[left ? 'l' : 'r'].getWorldPosition(hand);
      const distance = disc.position.distanceTo(hand);
      assert.ok(distance < STUDIO_RADIUS && distance > STUDIO_RADIUS * .75, `${key}: ${distance}`);
      assert.ok(Math.abs(disc.scale.x - 1) < 1e-6);
    }
  }
});
