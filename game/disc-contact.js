import * as THREE from 'three';
import { STUDIO_RADIUS, GRIP_OFFSET } from './match-disc.js';
import { isReceive, isThrow, pulse, releasePoint } from './athlete-moves.js';

const { clamp, smoothstep, lerp } = THREE.MathUtils;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 1).normalize(), Math.PI);

// Solve in the unscaled athlete frame, so a studio turn or camera change
// can't change the bend direction of a planted knee or a reaching elbow.
function parentFrame(bone, rig, frame) {
  frame.identity();
  for (let node = bone.parent; node !== rig; node = node.parent) {
    node.updateMatrix();
    frame.premultiply(node.matrix);
  }
  return frame;
}

function hinge(line, pole, a, b, joint) {
  const length = clamp(line.length(), Math.abs(a - b) + .001, a + b - .002);
  line.normalize();
  const along = (a * a - b * b + length * length) / (2 * length);
  pole.addScaledVector(line, -pole.dot(line)).normalize();
  joint.copy(line).multiplyScalar(along).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)));
  return length;
}

// Keep the support shoe fixed in court space through the contact portion
// of a stride. Preserve the clip's knee plane and ankle orientation.
export function strideContact(rig, side) {
  const thigh = rig.getObjectByName('thigh_' + side), calf = rig.getObjectByName('calf_' + side);
  const foot = rig.getObjectByName('foot_' + side), ball = rig.getObjectByName('ball_' + side);
  const toe = new THREE.Vector3();
  const frame = new THREE.Matrix4(), parent = new THREE.Quaternion(), turn = new THREE.Quaternion();
  const hip = new THREE.Vector3(), knee = new THREE.Vector3(), ankle = new THREE.Vector3();
  const anchor = new THREE.Vector3(), target = new THREE.Vector3(), bend = new THREE.Vector3();
  const delta = new THREE.Vector3(), axis = new THREE.Vector3(), old = new THREE.Quaternion();
  const a = calf.position.length(), b = foot.position.length();
  let locked = false;
  function swing(bone, line) {
    axis.copy(Y).applyQuaternion(bone.quaternion);
    line.normalize().applyQuaternion(turn.copy(parent).invert());
    bone.quaternion.premultiply(turn.setFromUnitVectors(axis, line));
    parent.multiply(bone.quaternion);
  }
  return (input, lift, rise, settling) => {
    if ((input.x == null && !rise) || input.flight || input.stunned || input.juke || input.dance || input.lose) {
      locked = false;
      return;
    }
    const scale = rig.parent.parent.scale.x;
    parentFrame(thigh, rig, frame);
    parent.setFromRotationMatrix(frame).normalize();
    hip.copy(thigh.position).applyMatrix4(frame);
    thigh.updateMatrix(); frame.multiply(thigh.matrix);
    knee.copy(calf.position).applyMatrix4(frame);
    calf.updateMatrix(); frame.multiply(calf.matrix);
    ankle.copy(foot.position).applyMatrix4(frame);
    foot.updateMatrix(); frame.multiply(foot.matrix);
    old.setFromRotationMatrix(frame).normalize();
    // At toe-off the heel is already in the air. Lock the ball, letting
    // the animated ankle rotate around it rather than dragging the toe.
    toe.copy(ball.position).applyMatrix4(frame);
    const height = toe.y - rise;
    const contact = input.x == null ? 0 : 1 - smoothstep(height + lift, .046, .092);
    delta.set(input.x ?? 0, 0, input.y ?? 0);
    // Let the final stretched stride return to a balanced idle stance.
    if (!locked || settling) anchor.copy(toe).multiplyScalar(scale).applyAxisAngle(Y, input.face).add(delta);
    target.copy(anchor).sub(delta).applyAxisAngle(Y, -input.face).divideScalar(scale);
    target.y = toe.y;
    const distance = target.distanceTo(toe);
    locked = contact > .05 && distance < .4;
    // Roll out of support instead of snapping back to the gait sample.
    if (distance > .11) {
      target.sub(toe).setLength(.11).add(toe);
      anchor.copy(target).multiplyScalar(scale).applyAxisAngle(Y, input.face).add(delta);
    }
    const pin = locked ? contact : 0;
    if ((!pin || distance < .0001) && !lift && !rise) return;
    target.sub(toe).multiplyScalar(pin).add(ankle);
    target.y += lift - rise * (1 - smoothstep(height, .055, .18));
    if (rise) target.y -= Math.min(.095, Math.max(0, target.y - .19) * .6) * smoothstep(input.speed01, .3, .6);
    target.sub(hip);
    const length = hinge(target, knee.sub(hip), a, b, bend);
    target.multiplyScalar(length).sub(bend);
    swing(thigh, bend);
    swing(calf, target);
    foot.quaternion.copy(parent).invert().multiply(old);
  };
}

function plantLeg(rig, side, sign) {
  const thigh = rig.getObjectByName('thigh_' + side), calf = rig.getObjectByName('calf_' + side);
  const foot = rig.getObjectByName('foot_' + side);
  const a = calf.position.length(), b = foot.position.length();
  const frame = new THREE.Matrix4(), q = new THREE.Quaternion(), parent = new THREE.Quaternion();
  const hip = new THREE.Vector3(), knee = new THREE.Vector3(), stance = new THREE.Vector3();
  const axis = new THREE.Vector3(), pole = new THREE.Vector3(), normal = new THREE.Vector3();
  function orient(bone, vector) {
    axis.copy(vector).normalize();
    normal.crossVectors(pole, axis).normalize();
    q.setFromRotationMatrix(frame.makeBasis(pole, axis, normal));
    bone.quaternion.copy(parent).invert().multiply(q);
    parent.copy(q);
  }
  const initial = new THREE.Vector3(), footHeading = new THREE.Quaternion();
  return (step, lift, turn, heel, weight, lateral) => {
    parentFrame(thigh, rig, frame);
    hip.copy(thigh.position).applyMatrix4(frame);
    parent.setFromRotationMatrix(frame).normalize();
    for (const bone of [thigh, calf, foot]) {
      bone.updateMatrix();
      frame.multiply(bone.matrix);
    }
    initial.setFromMatrixPosition(frame);
    footHeading.setFromRotationMatrix(frame);
    // Preserve the animated foot's rest heading. Roll about the ball of
    // the back foot instead of rotating the ankle through the ground.
    axis.copy(Y).applyQuaternion(footHeading);
    const old = Math.atan2(axis.x, axis.z);
    const heading = old + Math.atan2(Math.sin(turn - old), Math.cos(turn - old)) * step;
    const toeRoll = .33 * heel;
    const pivot = .20 * (1 - Math.cos(toeRoll)) + .076 * Math.sin(toeRoll);
    stance.set(lerp(sign < 0 ? -.169 : .237, sign * (.26 + .16 * lateral), step) + pivot * Math.sin(heading),
      .081 + lift + .20 * Math.sin(toeRoll), lerp(sign < 0 ? -.329 : .094, .305 - .17 * lateral, step) + pivot * Math.cos(heading));
    stance.lerp(initial, 1 - smoothstep(weight, 0, .55));
    stance.sub(hip);
    pole.set(Math.sin(heading * .72), 0, Math.cos(heading * .72));
    const length = hinge(stance, pole, a, b, knee);
    stance.multiplyScalar(length).sub(knee);
    pole.crossVectors(knee, stance).normalize();
    orient(thigh, knee);
    orient(calf, stance);
    foot.quaternion.copy(parent).invert().multiply(q.setFromAxisAngle(Y, heading))
      .multiply(q.setFromAxisAngle(X, 2.035 + toeRoll));
  };
}

function footwork(rig) {
  const pelvis = rig.getObjectByName('pelvis');
  const right = plantLeg(rig, 'r', -1), left = plantLeg(rig, 'l', 1);
  const root = pelvis.parent, inv = new THREE.Quaternion(), delta = new THREE.Vector3();
  const rotate = new THREE.Quaternion();
  return (sign, load, drive, receive, give, planted, flick, side) => {
    if (planted < .001) return;
    const lunge = smoothstep(Math.abs(side), .38, .78) * receive;
    const step = smoothstep(load + drive + lunge, .08, .82);
    const rise = .085 * Math.sin(Math.PI * step);
    const sink = .102 * load + .075 * drive + .075 * receive + .053 * give;
    const shift = lerp(-.05, .09, flick) * load + .124 * drive + .14 * lunge;
    inv.copy(root.quaternion).invert();
    delta.set(sign * shift, -sink, .066 * load + .158 * drive + .045 * receive - .065 * give);
    pelvis.position.addScaledVector(delta.applyQuaternion(inv), planted);
    const angle = -sign * (lerp(.62, -.3, flick) * load + .17 * drive);
    pelvis.quaternion.premultiply(rotate.setFromAxisAngle(Y, angle * planted)
      .premultiply(inv).multiply(root.quaternion));
    const lead = sign < 0 ? right : left, trail = sign < 0 ? left : right;
    const lateral = Math.max(lunge, flick);
    lead(step, rise, sign * (.34 + .25 * lateral), 0, planted, lateral);
    trail(0, 0, 0, drive, planted, 0);
  };
}

// Both rigs point down local Y, with the thumb on the +Z edge. Measure
// the palm from the middle metacarpals: the two rigs have different hands.
function armSolver(rig, side, sign) {
  const upper = rig.getObjectByName('upperarm_' + side);
  const fore = rig.getObjectByName('lowerarm_' + side);
  const hand = rig.getObjectByName('hand_' + side);
  const knuckle = rig.getObjectByName('index_01_' + side).position.y;
  const palm = rig.getObjectByName('middle_01_' + side).position.clone()
    .add(rig.getObjectByName('ring_01_' + side).position).normalize();
  const foreAxis = hand.position.clone().normalize();
  const jet = !!rig.getObjectByName('Superhero_Female');
  const pinchDepth = jet ? .023 : .031;
  const a = fore.position.length(), b = hand.position.length();
  const shoulder = new THREE.Vector3(), line = new THREE.Vector3(), elbow = new THREE.Vector3();
  const upperPath = new THREE.Vector3(), forePath = new THREE.Vector3();
  const pole = new THREE.Vector3(), axis = new THREE.Vector3(), normal = new THREE.Vector3();
  const wrist = new THREE.Vector3(), offset = new THREE.Vector3(), contact = new THREE.Vector3();
  const bend = new THREE.Vector3(), rotationLimit = new THREE.Quaternion(), turn = new THREE.Quaternion();
  const frame = new THREE.Matrix4(), basis = new THREE.Matrix4();
  const parent = new THREE.Quaternion(), rotation = new THREE.Quaternion();
  const grip = new THREE.Quaternion(), local = new THREE.Quaternion(), roll = new THREE.Quaternion();
  const low = new THREE.Quaternion(), plane = new THREE.Quaternion();
  const lowOffset = new THREE.Vector3();
  const fingers = [];
  for (const digit of ['thumb', 'index', 'middle', 'ring', 'pinky']) {
    for (let joint = 1; joint <= 3; joint++) {
      const bone = rig.getObjectByName(`${digit}_0${joint}_${side}`);
      const curled = bone.quaternion.clone(), open = curled.clone(), flick = curled.clone(), carry = curled.clone();
      if (digit === 'thumb') {
        if (joint === 1) {
          curled.multiply(roll.setFromAxisAngle(X, .24));
          open.multiply(roll.setFromAxisAngle(Z, -.69 * sign));
          flick.multiply(roll.setFromAxisAngle(Z, .39 * sign));
        }
        if (joint === 1) {
          carry.multiply(roll.setFromAxisAngle(X, .63));
          carry.multiply(roll.setFromAxisAngle(Z, .27 * sign));
        }
        if (joint === 2) {
          flick.multiply(roll.setFromAxisAngle(Z, -.92 * sign));
          carry.multiply(roll.setFromAxisAngle(Z, -.62 * sign));
        }
      } else {
        carry.multiply(roll.setFromAxisAngle(X, [-.09, .11, .12][joint - 1]));
        curled.multiply(roll.setFromAxisAngle(X, [.85, 1.18, .94][joint - 1]));
        if (joint === 1 && digit === 'index') curled.multiply(roll.setFromAxisAngle(Z, -.53 * sign));
        const extended = digit === 'index' || digit === 'middle';
        flick.multiply(roll.setFromAxisAngle(X, extended ? [.06, .085, .08][joint - 1] : [.77, 1.13, .9][joint - 1]));
        if (extended && joint === 1) flick.multiply(roll.setFromAxisAngle(Z, sign * (digit === 'middle' ? .54 : .36)));
      }
      fingers.push({ bone, curled, open, flick, carry, outside: digit === 'ring' || digit === 'pinky' });
    }
  }

  function aim(bone, direction, weight) {
    axis.copy(direction).normalize();
    normal.crossVectors(pole, axis).normalize();
    rotation.setFromRotationMatrix(basis.makeBasis(pole, axis, normal));
    local.copy(parent).invert().multiply(rotation);
    bone.quaternion.slerp(local, weight);
    parent.multiply(bone.quaternion);
  }

  // Two fixed bone lengths and an outward elbow pole give exactly one
  // solution for a reachable wrist. Clamp outside the arc, never stretch.
  return function solve(radius, center, yaw, bank, clap, gap, weight, close, leading, socket, trick, flick = 0, twoHands = false, pitch = 0, action) {
    if (weight <= 0) return;
    parentFrame(upper, rig, frame);
    shoulder.copy(upper.position).applyMatrix4(frame);
    parent.setFromRotationMatrix(frame).normalize();
    plane.setFromAxisAngle(Z, bank);
    if (pitch) plane.premultiply(roll.setFromAxisAngle(X, -pitch));
    grip.copy(plane).multiply(roll.setFromAxisAngle(Y, yaw)).multiply(flat);
    if (clap) grip.multiply(roll.setFromAxisAngle(Y, -clap * Math.PI / 2));
    if (flick) grip.multiply(roll.setFromAxisAngle(Y, -sign * flick * Math.PI / 2));
    // Jet's thumb is set farther back. Keep the pad above the plate as
    // the grip rolls from the thumb edge (+Z) onto the palm (±X).
    const thumbEdge = jet ? .028 : .04;
    offset.set(sign * (radius + .028 + gap), knuckle - .008, thumbEdge);
    if (clap) {
      offset.x = sign * lerp(radius + .028, .037 + gap, Math.abs(clap));
      offset.z = lerp(thumbEdge, .038, Math.abs(clap));
    }
    if (flick) {
      offset.x = sign * lerp(radius + .028, jet ? .017 : .036, flick);
      offset.y += .003 * flick;
      offset.z = lerp(thumbEdge, radius + .024, flick);
    }
    if (action?.swipe) {
      // Rotate the grabbed rim around the fingertips, not through the palm.
      line.set(0, 0, radius * .93).applyQuaternion(action.stripRotation);
      low.setFromUnitVectors(Y, wrist.copy(center).sub(line).sub(shoulder).normalize());
      lowOffset.copy(line).applyQuaternion(roll.copy(low).invert());
      lowOffset.y += knuckle + .058;
      const span = lerp(offset.length(), lowOffset.length(), action.swipe);
      grip.slerp(low, action.swipe);
      plane.slerp(action.stripRotation, action.swipe);
      offset.lerp(lowOffset, action.swipe).setLength(span);
    }
    contact.copy(offset);
    if (!clap) contact.x -= sign * gap;
    offset.applyQuaternion(grip);
    wrist.copy(center).sub(offset);
    line.subVectors(wrist, shoulder);
    pole.set(sign * lerp(.95, -.27, flick), -1.16 + leading * .73, .02 + leading * .77 - .36 * flick);
    const length = hinge(line, pole, a, b, elbow);
    wrist.copy(line).multiplyScalar(length).sub(elbow);
    // A carry and a sidearm throw are driven by the arm. In a catch the
    // opposite is true: solve both hands to the incoming disc instead.
    if (action) {
      const { carry, swing, cock, drive, whip, follow, aim } = action;
      // Lead with the elbow. Let the arm run through release instead of
      // pulling the wrist back to an ever-closer virtual disc target.
      if (action.stroke && flick < 1) {
        upperPath.set(sign * (.44 + .56 * follow), -.32 - .15 * follow, .94 - .78 * follow);
        forePath.set(sign * (.06 + .69 * follow), -.09 - .28 * follow, 1 - .35 * follow);
        const blend = action.stroke * (1 - flick);
        elbow.lerp(upperPath.applyAxisAngle(Y, aim).setLength(a), blend).setLength(a);
        wrist.lerp(forePath.applyAxisAngle(Y, aim).setLength(b), blend).setLength(b);
      }
      if (flick) {
        upperPath.set(sign * (.32 + .23 * cock - .28 * drive), -1 + .42 * drive, .25 + .79 * drive);
        forePath.set(sign * (1 - .81 * whip - .51 * follow), .35 * cock - .09 * drive - .23 * follow,
          lerp(-.22, .56, action.quick) * (1 - whip) + 1.05 * whip);
        elbow.lerp(upperPath.applyAxisAngle(Y, aim).setLength(a), flick).setLength(a);
        wrist.lerp(forePath.applyAxisAngle(Y, aim).setLength(b), flick).setLength(b);
      }
      if (carry) {
        const out = clamp(.41 - sign * shoulder.x + action.shield + .035 * action.flare, .095, .38);
        upperPath.set(sign * out * 2.45, -1, -.32 + .53 * swing);
        forePath.set(sign * out * 1.6, -.79 + .24 * swing, .46 + .44 * action.lag);
        elbow.lerp(upperPath.setLength(a), carry).setLength(a);
        wrist.lerp(forePath.setLength(b), carry).setLength(b);
        // Pinch the top edge with the thumb inside and four fingers outside.
        // Aiming alone must not rotate a relaxed wrist into a throwing grip.
        const swingAngle = .43 + .4 * action.lag - .18 * (swing - action.lag);
        low.setFromAxisAngle(X, -swingAngle).multiply(roll.setFromAxisAngle(Z, Math.PI + sign * (.06 + .13 * action.flare)));
        lowOffset.set(sign * pinchDepth, radius + knuckle - .036, .01);
        const span = lerp(contact.length(), lowOffset.length(), carry);
        contact.lerp(lowOffset, carry).setLength(span);
        plane.premultiply(roll.copy(grip).invert());
        plane.slerp(roll.setFromAxisAngle(Z, -sign * Math.PI / 2), carry);
        grip.slerp(low, carry);
        plane.premultiply(grip);
      }
    }
    pole.crossVectors(elbow, wrist).normalize();
    aim(upper, elbow, weight);
    aim(fore, wrist, weight);
    // In a running stride the shoulder can move past a fixed carry target.
    // Keep the palm inside the wrist's bend limit and let the rim move with it.
    bend.copy(palm).applyQuaternion(grip);
    axis.copy(foreAxis).applyQuaternion(parent);
    const angle = bend.angleTo(axis);
    const limit = lerp(.83, .42, action?.throwing || 0);
    if (angle > limit && !clap && !twoHands && !action?.swipe) {
      rotationLimit.setFromUnitVectors(bend, axis);
      turn.identity().slerp(rotationLimit, 1 - limit / angle);
      grip.premultiply(turn);
    } else turn.identity();
    local.copy(parent).invert().multiply(grip);
    if (action?.throwing) {
      // Supination belongs to the forearm, not the wrist. Transfer twist
      // around the elbow-to-wrist axis without moving the grip or the rim.
      const twist = 2 * Math.atan2(local.y * (local.w < 0 ? -1 : 1), Math.abs(local.w));
      const transfer = clamp(twist, -1.52, 1.52) * action.throwing;
      const excess = (twist - clamp(twist, -1.68, 1.68)) * action.throwing;
      roll.setFromAxisAngle(foreAxis, transfer * weight);
      fore.quaternion.multiply(roll);
      local.premultiply(roll.setFromAxisAngle(foreAxis, -transfer - excess));
      turn.premultiply(roll.setFromAxisAngle(axis, -excess));
    }
    hand.quaternion.slerp(local, weight);
    for (const digit of fingers) {
      rotation.copy(digit.curled).slerp(digit.flick, flick);
      if (action?.carry) {
        // The two outside fingers curl only once the edge has passed them.
        const delay = digit.outside ? flick : 0;
        rotation.slerp(digit.carry, lerp(action.carry, smoothstep(action.carry, 0, .16), delay));
      }
      digit.bone.quaternion.slerp(local.copy(digit.open).slerp(rotation, close), weight);
    }
    if (socket) {
      socket.userData.side = side;
      socket.userData.radius = radius;
      // Use the evaluated hand, including partial blends and the actual
      // elbow offsets, rather than an unattainable ideal wrist target.
      for (const bone of [upper, fore, hand]) {
        bone.updateMatrix();
        frame.multiply(bone.matrix);
      }
      socket.position.copy(contact).applyMatrix4(frame);
      if (trick) {
        offset.set(0, knuckle - .022, 0).applyMatrix4(frame);
        offset.z += radius * GRIP_OFFSET / STUDIO_RADIUS;
        socket.position.lerp(offset, 1 - weight);
      }
      socket.quaternion.copy(plane).premultiply(turn);
      socket.visible = true;
    }
  };
}

export function createDiscContact(rig) {
  const solve = { r: armSolver(rig, 'r', -1), l: armSolver(rig, 'l', 1) };
  const socket = new THREE.Object3D();
  socket.visible = false;
  rig.add(socket);
  const center = new THREE.Vector3(), meet = new THREE.Vector3();
  const waist = rig.getObjectByName('spine_02'), chest = rig.getObjectByName('spine_03');
  const head = rig.getObjectByName('Head');
  const plant = footwork(rig);
  const action = { swing: 0, lag: 0, flare: 0, stripRotation: new THREE.Quaternion() };
  const arms = { l: rig.getObjectByName('hand_l'), r: rig.getObjectByName('hand_r') };
  const frame = new THREE.Matrix4(), sample = new THREE.Vector3();
  let flickWeight = 0, guard = 0;
  function update(input, dt, turnRate, acceleration) {
    socket.visible = false;
    const { lefty, move, holding, approach, trick, flight } = input;
    const radius = STUDIO_RADIUS * (input.arenaScale ?? 1) / rig.parent.parent.scale.x;
    const kind = move?.kind, u = clamp(move?.u || 0, 0, 1);
    const main = lefty ? 'l' : 'r', other = lefty ? 'r' : 'l', sign = lefty ? 1 : -1;
    const releasing = isThrow(kind);
    const catching = isReceive(kind);
    action.throwing = flight || trick || approach || !(holding || releasing) ? 0 : catching ? smoothstep(u, .37, .79) : 1;
    action.stroke = releasing ? smoothstep(u, .025, .2) : 0;
    // Sample the actual gait before replacing the throwing arm. The hand
    // trails the shoulder through a cut, then settles over the next step.
    const hand = arms[main];
    sample.copy(hand.position).applyMatrix4(parentFrame(hand, rig, frame));
    const pace = smoothstep(input.speed01 || 0, .05, .8);
    const pump = Math.tanh((sample.z - .095) * 3.6) * Math.sqrt(pace);
    const trailing = clamp(sign * turnRate * .11, -.58, .58);
    action.swing = lerp(action.swing, clamp(pump - trailing - clamp(acceleration * .003, -.26, .26), -1, 1), 1 - Math.exp(-dt * 24));
    action.lag = lerp(action.lag, action.swing, 1 - Math.exp(-dt * 11));
    // The rim trails the elbow on the way forward and rolls outward on a cut.
    action.flare = lerp(action.flare, clamp(1.45 * (action.swing - action.lag) + trailing, -1, 1), 1 - Math.exp(-dt * 18));
    const wantsFlick = (move?.flick ?? input.flick) && !approach && !trick && !flight?.reach && (holding || releasing);
    if (catching) flickWeight = wantsFlick && input.redirect ? smoothstep(u, .54, 1) : 0;
    else if (releasing) flickWeight = Number(!!wantsFlick);
    else flickWeight = lerp(flickWeight, wantsFlick ? 1 : 0, 1 - Math.exp(-dt * 24));
    guard = lerp(guard, holding && !move && !trick && !input.juke ? input.pressure || 0 : 0, 1 - Math.exp(-dt * 14));
    // A nearby carrier isn't a reason to pose the hands during the run-up.
    const target = flight?.reach && input.stripTarget;
    if (!releasing && !catching && !holding && !approach && !target && kind !== 'fake') return;
    if (input.stunned || kind === 'drop') return;
    const stripping = kind === 'strip';
    action.swipe = target ? (stripping ? 1 - smoothstep(u, 0, .25) : 1) : 0;
    if (flight?.reach && (target || holding || approach)) {
      const secure = holding ? smoothstep(flight.landing, 0, .64) : 0;
      const extend = flight.reach;
      center.set(sign * .065, 1.14, .30);
      const protect = stripping ? .23 * secure : 0;
      center.lerp(meet.set(sign * (.12 + .13 * secure + protect), 2.025 - .18 * secure, -.065 - .085 * secure), extend);
      center.z += .29 * Math.sin(Math.PI * extend);
      if (action.swipe) {
        rig.getWorldQuaternion(action.stripRotation).invert().multiply(target.rotation);
        meet.copy(target.point);
        rig.worldToLocal(meet);
        center.lerp(meet, extend * action.swipe);
      }
      const closed = holding ? (stripping || kind === 'diveCatch' ? smoothstep(u, 0, .1) : 1) : 0;
      const gap = target ? 0 : .032 * (1 - closed) * (1 - smoothstep(extend, .72, 1));
      const weight = holding ? 1 : extend * (approach?.progress ?? 1);
      action.carry = holding ? smoothstep(flight.landing, .62, 1) : 0;
      action.shield = 0;
      solve[main](radius, center, -sign * .54 * (1 - extend), 0, 0, gap,
        weight, closed, 0, socket, null, 0, false, flight.pitch, action);
      return;
    }

    const release = releasing ? smoothstep(u, 0, releasePoint) : 0;
    const finish = releasing ? smoothstep(u, releasePoint, .68) : 0;
    const power = kind === 'solar' || kind === 'counter';
    const fake = kind === 'fake' ? pulse(u, .38) : 0;
    const charge = releasing ? move.charge : kind === 'fake' ? (move.charge || .68) * (1 - smoothstep(u, .06, .58)) : input.charge || 0;
    const lift = Math.max(smoothstep(charge, 0, .21), kind === 'pass' ? smoothstep(u, 0, releasePoint * .6) : release, fake);
    const flick = approach || trick ? 0 : flickWeight;
    const stand = stripping || kind === 'diveCatch' ? smoothstep(u, .22, .75) : 1;
    const tuck = (holding || releasing) && !flight?.reach && !input.redirect ? (1 - lift) * stand : 0;
    const effort = power ? 1 : kind === 'chain' ? .78 : .4 + .6 * charge;
    const load = smoothstep(charge, 0, 1);
    const pull = load * (1 - release);
    const reach = release * (1 - smoothstep(u, .45, 1)) * (.67 + .33 * effort);
    const stride = smoothstep(input.speed01 || 0, .03, .12);
    const stepWeight = input.juke || trick ? 0 : 1 - stride;
    const planted = stepWeight * (releasing ? lerp(load, effort, release) * (1 - smoothstep(u, .48, .92)) : load + .32 * fake);
    const shift = releasing ? smoothstep(u, .02, .32) : 0;
    const ready = catching ? 1 - smoothstep(u, .38, 1) : approach?.progress || 0;
    const absorb = catching ? pulse(u, .36) : 0;
    const base = Math.max(planted, stepWeight * Math.max(ready, absorb));
    const drive = (shift * effort * (1 - smoothstep(u, .43, .95)) + .48 * fake) * (1 - .23 * flick);
    const coil = planted * (1 - shift) * (1 - .3 * flick);
    const source = input.incoming || 0;
    const lowCatch = input.low || move?.low || approach?.low;
    plant(ready && Math.abs(source) > .38 ? Math.sign(source) : sign, coil, drive, ready, absorb, base, flick, source);
    const hips = (lerp(.62, -.3, flick) * coil + .17 * drive) * base;
    const aim = input.aim || 0;
    const shield = guard * (1 - smoothstep(charge, 0, .45)) * (holding && !catching ? 1 : 0);
    const recover = releasing ? 1 - smoothstep(u, .65, 1) : 1;
    const twist = -sign * (lerp(1.12 * pull + .56 * reach - .97 * finish * recover * effort,
      -.52 * pull + .28 * reach + .38 * finish * recover, flick) - hips - .33 * fake) - .38 * shield;
    waist.rotateY(.44 * twist);
    chest.rotateY(.56 * twist);
    chest.rotateY(source * ready * .55 + aim * .36 * recover - sign * action.swing * tuck * .13);
    chest.rotateZ(.16 * shield - .22 * source * ready - sign * (.12 * fake + flick * (.1 * pull + .26 * reach)));
    head.rotateY(-.91 * (twist - sign * hips) + source * ready * .41 + aim * .58 * recover);
    const high = kind === 'perfect' || kind === 'brace' || input.high || approach?.high;
    waist.rotateX(.15 * reach + (high ? .04 : lowCatch ? .38 : .12) * ready - .06 * absorb);
    head.rotateX(high ? -.32 * ready : (lowCatch ? .2 : .1) * ready + .15 * absorb);
    const carryX = .065 + .145 * stride;
    center.set(sign * lerp(carryX, -.235, pull), 1.14 + .17 * pull, .30 - .076 * pull);
    center.z += stride * .245 + .12 * planted;
    center.y -= .052 * planted;
    center.y += stride * .09;
    if (input.juke) {
      const hop = Math.sin(input.juke * Math.PI);
      center.x += sign * .18 * hop;
      center.y -= .17 * hop;
    }
    center.x += sign * (.13 * reach + .45 * finish * effort + .13 * fake);
    center.y += (power ? .29 : .18) * reach + .09 * fake - .08 * finish;
    center.z += .47 * reach - .34 * finish * effort + .18 * fake;
    const snap = releasing ? smoothstep(u, .055, .26) : 0;
    let yaw = -sign * (.54 + .61 * pull - .81 * snap - .53 * finish);
    let bank = sign * (.018 + .105 * pull) + (move?.spin || input.spin || 0) * .32;
    action.aim = aim * recover;
    action.quick = input.redirect || kind === 'chain' || kind === 'counter' ? 1 : 1 - smoothstep(charge, .04, .48);
    action.cock = (.28 + .72 * load) * (releasing ? 1 - smoothstep(u, .035, .17) : 1) * (1 - fake);
    action.drive = releasing ? smoothstep(u, 0, .15) : .64 * fake;
    action.whip = releasing ? smoothstep(u, .085, .27) : .52 * fake;
    action.follow = releasing ? smoothstep(u, .22, .49) : 0;
    action.shield = .065 * Math.max(0, -sign * shield) + .1 * Math.sin((input.juke || 0) * Math.PI) + .05 * Math.abs(trailing);
    if (flick) {
      yaw = lerp(yaw, sign * (1.46 + .17 * action.cock - 1.53 * action.whip - .31 * action.follow - .62 * action.quick * (1 - action.whip)), flick);
      bank = lerp(bank, sign * (.12 * action.cock + .2 * action.follow) + (move?.spin || input.spin || 0) * .32, flick);
    }
    center.x -= .215 * shield;
    center.z -= .065 * Math.abs(shield);
    center.y -= .095 * Math.abs(shield);
    center.applyAxisAngle(Y, aim * recover);
    yaw += aim * recover;
    let clap = 0, gap = 0, support = 0, handoff = false;
    action.carry = tuck * (catching ? smoothstep(u, .6, 1) : 1);
    let weight = releasing ? 1 - smoothstep(u, .56, 1) : 1;
    if (trick) {
      weight = 1 - smoothstep(Math.min(trick.u, 1 - trick.u), 0, .16);
      if (!weight) return;
      action.carry *= weight;
    }

    if (catching || approach) {
      const one = kind === 'intercept' || approach?.one || lowCatch || Math.abs(source) > .51;
      const prep = catching ? 1 : approach.progress;
      const close = catching ? smoothstep(u, 0, .14) : 0;
      const give = catching ? smoothstep(u, .07, .68) : 0;
      const transfer = catching ? smoothstep(u, .46, .96) : 0;
      const near = Math.abs(source) > .33 ? Math.sign(source) : sign;
      const lateral = one ? near * (.26 + .24 * Math.abs(Math.sin(source))) : .18 * Math.sin(source);
      center.lerp(meet.set(lateral, (high ? 1.46 : lowCatch ? .91 : 1.28) - (high ? .20 : lowCatch ? -.14 : .14) * give,
        (high ? .379 : .445) - .095 * give - .11 * Math.abs(Math.sin(source)) + .12 * stride * (1 - give)), 1 - transfer);
      weight = prep;
      support = one ? 0 : prep * (1 - smoothstep(u, .49, .87));
      clap = high || one ? 0 : (lefty ? -1 : 1) * (1 - smoothstep(u, .34, .67));
      gap = (high || one ? .062 : .105) * (1 - close);
      bank *= transfer;
      yaw = lerp(-sign * .32, yaw, transfer);
      if (kind === 'brace' || kind === 'parry') weight *= 1 - smoothstep(u, .48, 1);
      if (kind === 'parry') center.x += sign * .19 * pulse(u);
      head.rotateX(.12 * give * (1 - transfer));
      if (one && near !== sign) {
        weight *= smoothstep(u, .25, .61);
        center.x = lerp(lerp(lateral, 0, smoothstep(u, .19, .61)), center.x, smoothstep(u, .57, 1));
        handoff = u < .63;
        solve[other](radius, center, sign * .32, bank, 0, gap, prep * (1 - smoothstep(u, .65, .93)), close, 0, handoff ? socket : null, null, 0, true);
      }
    }
    const pinch = (1 - Math.abs(clap)) * (1 - smoothstep(u, releasePoint - .035, .34) * release) * (1 - clamp(gap / .062, 0, 1));
    solve[main](radius, center, yaw, bank, clap, gap, weight, pinch, (pull + reach) * (1 - flick), handoff ? null : socket, trick, flick, support > .2 || handoff, 0, action);
    if (support) solve[other](radius, center, -yaw, bank, clap, gap, Math.min(weight, support), pinch, 0, null, null, 0, true);
  }
  return { socket, update };
}
