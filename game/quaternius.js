import * as THREE from 'three';
import { bearing, isReceive, isThrow, pulse, releasePoint, runningPhase, strideLength } from './athlete-moves.js';
import { createDiscContact, strideContact } from './disc-contact.js';
import { rimDepth } from './match-disc.js';

const { smoothstep, lerp, clamp } = THREE.MathUtils;

// Blending two planted poses can push the support shoe through the floor.
// Use the actual outsole vertices in ankle space, not the ankle pivot height.
function floorContact(rig) {
  const shoes = [];
  const landing = [];
  const transform = new THREE.Matrix4(), local = new THREE.Matrix4();
  rig.traverse(mesh => {
    if (!mesh.isSkinnedMesh || mesh.material.name !== 'Outsole') return;
    const { position, skinIndex } = mesh.geometry.attributes;
    const index = skinIndex.getX(0), bone = mesh.skeleton.bones[index];
    transform.multiplyMatrices(mesh.skeleton.boneInverses[index], mesh.bindMatrix);
    const sole = [];
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) < .03) sole.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(transform));
    }
    shoes.push({ bone, sole });
  });
  // During a slide the support hand and bent knee can be lower than either
  // shoe. Test those contacts in the same frame as the soles.
  for (const side of ['l', 'r']) {
    for (const digit of ['index', 'middle', 'ring', 'pinky']) {
      landing.push({ bone: rig.getObjectByName(`${digit}_03_${side}`), sole: [new THREE.Vector3(0, .023, 0)], pad: .018 });
    }
    for (const [part, pad] of [['calf', .073], ['hand', .035], ['lowerarm', .047]]) {
      landing.push({ bone: rig.getObjectByName(`${part}_${side}`), sole: [new THREE.Vector3()], pad });
    }
  }
  const contacts = shoes.concat(landing);
  return (grounded, sliding, heldRim) => {
    const root = rig.parent.parent;
    let min = .03 * grounded;
    for (const { bone, sole, pad = 0 } of sliding ? contacts : shoes) {
      local.identity();
      for (let o = bone; o !== root.parent; o = o.parent) {
        o.updateMatrix();
        local.premultiply(o.matrix);
      }
      const m = local.elements;
      for (const p of sole) min = Math.min(min, m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13] - pad * root.scale.x);
    }
    if (sliding && heldRim?.visible) {
      // The tilted rim can touch before a fingertip. Keep the whole grip
      // together rather than lifting just the disc away from the hand.
      local.identity();
      for (let o = heldRim; o !== root.parent; o = o.parent) {
        o.updateMatrix();
        local.premultiply(o.matrix);
      }
      const m = local.elements;
      const depth = rimDepth(heldRim.userData.radius * root.scale.x, Math.hypot(m[1], m[9]) / root.scale.x);
      min = Math.min(min, m[13] - depth - .006);
    }
    root.position.y -= min;
  };
}

// Aim a limb in the athlete's frame, independent of camera yaw and dive pitch.
function sportPoses(target) {
  const v = new THREE.Vector3(), axis = new THREE.Vector3(0, 1, 0);
  const parent = new THREE.Quaternion(), turn = new THREE.Quaternion(), desired = new THREE.Quaternion();
  const chest = target('spine_03'), spine = target('spine_02'), head = target('Head');
  const arms = ['r', 'l'].map(side => ({
    side, upper: target('upperarm_' + side), fore: target('lowerarm_' + side),
    hand: target('hand_' + side), thigh: target('thigh_' + side), calf: target('calf_' + side),
  }));
  function point(bone, x, y, z, weight) {
    parent.identity();
    for (let p = bone.parent; p && p.isBone; p = p.parent) parent.premultiply(p.quaternion);
    v.set(x, y, z).normalize().applyQuaternion(parent.invert()).applyQuaternion(desired.copy(bone.quaternion).invert());
    turn.setFromUnitVectors(axis, v);
    desired.copy(bone.quaternion).multiply(turn);
    bone.quaternion.slerp(desired, weight);
  }
  let carry = 0, gaze = 0, guard = 0, mark = 0, launch = 0;
  return (input, dt) => {
    const { move, trick, flight, lefty, holding, juke = 0, cutSide = 1 } = input;
    const kind = move?.kind, u = clamp(move?.u || 0, 0, 1);
    const dominant = lefty ? 1 : -1;
    const drive = pulse(u, .28), side = Math.sin(juke * Math.PI) * cutSide;
    const throwing = isThrow(kind);
    const fake = kind === 'fake' ? (move.charge || .68) * (1 - smoothstep(u, .06, .58)) : 0;
    const load = throwing ? move.charge * (1 - smoothstep(u, 0, releasePoint)) : fake || input.charge || 0;
    const follow = throwing ? pulse(u, .38) * (kind === 'pass' ? .46 : 1) : 0;
    const watching = !holding && !trick && !flight && !input.stunned && !isReceive(kind);
    const free = watching && !move && !input.approach && !input.slip;
    mark = lerp(mark, free && input.defending ? 1 : 0, 1 - Math.exp(-dt * 17));
    launch = lerp(launch, free && input.winding ? 1 : 0, 1 - Math.exp(-dt * 29));
    spine.rotateX(.12 * mark + .34 * launch);
    head.rotateX(-.09 * mark - .25 * launch);
    const scan = throwing ? smoothstep(u, .42, .91) : 1 - (input.approach?.progress || 0);
    const look = watching ? clamp(input.look || 0, -1.04, 1.04) * scan : 0;
    gaze = lerp(gaze, look, 1 - Math.exp(-dt * 15));
    guard = lerp(guard, holding && !move && !trick && !load ? input.pressure || 0 : 0, 1 - Math.exp(-dt * 14));
    chest.rotateY(gaze * .2);
    head.rotateY(gaze * .8);
    carry += ((holding && !input.stunned ? 1 : 0) - carry) * (1 - Math.exp(-dt * 25));
    const twist = kind === 'drop' ? dominant * drive * .65 : 0;
    spine.rotateY(twist * .42);
    chest.rotateY(twist * .58);
    head.rotateY(-twist * .8);
    chest.rotateZ(-.23 * side);
    if (flight) {
      head.rotateX(-.79 * flight.reach);
      chest.rotateX(-.16 * flight.reach + .24 * flight.push);
      chest.rotateY(-dominant * .22 * flight.reach);
      spine.rotateZ(-dominant * .1 * flight.reach);
    }
    const tu = trick?.u || 0, toss = Math.sin(tu * Math.PI);
    if (trick) {
      head.rotateX((trick.kind === 'bootStall' ? .45 : -.35) * toss);
      if (trick.kind === 'waistOrbit') {
        chest.rotateY(.4 * dominant * Math.sin(tu * Math.PI * 2));
        head.rotateY(.45 * dominant * Math.sin(tu * Math.PI * 2));
      }
    }
    for (const { upper, fore, hand, thigh, calf, side: limb } of arms) {
      const sign = limb === 'l' ? 1 : -1, main = sign === dominant;
      const reach = (x, y, z, fx, fy, fz, weight) => {
        point(upper, x, y, z, weight);
        point(fore, fx, fy, fz, weight);
        point(hand, fx, fy, fz, weight);
      };
      if (mark > .01) reach(sign * .87, -.52, .25, sign * .42, .24, .78, mark * .74);
      if (launch > .01) {
        reach(sign * .34, -.54, -.82, sign * .12, -.87, .42, launch);
        point(thigh, sign * .22, -.76, main ? .74 : .16, launch * .58);
        point(calf, sign * .14, -.73, -.68, launch * .58);
      }
      if (main && carry > .001 && (trick || juke)) reach(sign * .64, -.81, -.22, sign * .34, .18, .84, carry * (trick ? 1 : Math.abs(side)));
      if (!main && !trick && !flight && (load || follow)) {
        if (move?.flick ?? input.flick) {
          reach(sign * .55, -.75, .63 * load - .56 * follow,
            -sign * .53, .18 - .59 * follow, .86, Math.min(1, load + follow));
        } else {
          reach(sign * .78, -.66 + .32 * load, -.26 - .68 * follow,
            sign * .44, -.42, .58 - 1.3 * follow, Math.min(1, load + follow));
        }
      }
      if (!main && guard) reach(sign * .9, -.8, .26, -sign * .34, .56, .8, Math.abs(guard));
      if (kind === 'drop' && main) reach(sign * .35, -.54, -.9, sign * .18, -.43, -1, drive);
      if (juke > 0) {
        const hop = Math.abs(side);
        point(thigh, sign * .55, -.55, sign === cutSide ? .78 : -.33, hop);
        point(calf, sign * .24, -.87, -.52, hop);
        if (!main) reach(sign * .85, -.16, -.2, sign * .65, -.38, .34, hop);
      }
      if (flight) {
        const { reach: stretch, brace, push } = flight;
        const impact = kind === 'tackle' || kind === 'strip' ? drive : 0;
        const tuck = (main ? .47 : 1.13) * push * smoothstep(flight.landing, .2, .52);
        const legs = Math.max(stretch, push);
        point(thigh, sign * (.17 + tuck * .32), -1 + tuck, (main ? -.13 : .07) + tuck, legs);
        point(calf, sign * .08, -.85, (main ? -.42 : -.78) - tuck, legs);
        if (main) {
          reach(sign * (.24 + impact * .74), 1 - impact, .1 - impact * .19,
            -sign * (.16 + impact * .48), 1 - impact, .04 + impact * .06, stretch);
        } else {
          reach(sign * (.62 + impact * .34), .46 - brace, .03 + brace * .05,
            -sign * .36, .87 - brace, .24 + brace * .08, stretch);
        }
      }
      if (!trick) continue;
      const env = smoothstep(tu, 0, .18) * (1 - smoothstep(tu, .82, 1));
      if (trick.kind === 'waistOrbit') {
        reach(sign, .27, .06, sign, .32, .3, env);
      } else if (trick.kind === 'bootStall') {
        const lift = smoothstep(tu, 0, .22) * (1 - smoothstep(tu, .68, .94));
        const kick = pulse(clamp((tu - .58) / .26, 0, 1));
        if (main) {
          point(thigh, sign * .1, -.27 + kick * .46, 1, lift);
          point(calf, 0, -.54 + kick * .56, 1, lift);
        }
        reach(sign, .05, -.22, sign, -.34, .31, env);
      } else if (main) {
        if (trick.kind === 'spinAir') reach(sign * .65, .85, .2, sign * .16, 1, .28, env);
        if (trick.kind === 'flip') reach(sign * .42, -.27, 1, sign * .3, .94, .51, pulse(tu, .17));
        if (trick.kind === 'boomerang') reach(sign * .46, .05, 1, sign * .12, .12, 1, env);
        if (trick.kind === 'summon') reach(sign * .45, -.1, 1, 0, .42, 1, env);
      }
    }
  };
}

// Live inputs can replace a catch with a throw between two frames. Limit
// only impossible joint jumps, keeping the rim in the same hand-local grip.
function liveTransitions(target) {
  const joints = [];
  for (const [name, rate] of [['pelvis', 11], ['spine_02', 12], ['spine_03', 14], ['Head', 16],
    ['upperarm_l', 18], ['upperarm_r', 18], ['lowerarm_l', 21], ['lowerarm_r', 21],
    ['hand_l', 14], ['hand_r', 14], ['thigh_l', 18], ['thigh_r', 18], ['calf_l', 21], ['calf_r', 21]]) {
    const bone = target(name);
    joints.push({ bone, rate, leg: /^(thigh|calf)_/.test(name), last: bone.quaternion.clone() });
  }
  let initialized = false;
  const frame = new THREE.Matrix4(), delta = new THREE.Matrix4(), turn = new THREE.Quaternion();
  const wrist = hand => {
    frame.identity();
    for (let node = hand; node.isBone; node = node.parent) {
      node.updateMatrix();
      frame.premultiply(node.matrix);
    }
    return frame;
  };
  const hands = { l: target('hand_l'), r: target('hand_r') };
  return (socket, dt, stride, tapPass) => {
    const hand = socket.visible && hands[socket.userData.side];
    if (hand) delta.copy(wrist(hand)).invert();
    for (const { bone, last, rate, leg } of joints) {
      // A speed limit after foot planting would force the sole below the
      // floor at toe-off, lifting the entire runner on the next frame.
      // Generate the quick stroke at the shoulder and elbow, not the wrist.
      const speed = tapPass && hand ? (bone === hand.parent ? 29 : bone === hand.parent.parent ? 26 : rate) : rate;
      if (initialized && !(leg && stride)) bone.quaternion.copy(last.rotateTowards(bone.quaternion, speed * dt));
      else last.copy(bone.quaternion);
    }
    initialized = true;
    if (hand) {
      delta.premultiply(wrist(hand));
      socket.position.applyMatrix4(delta);
      socket.quaternion.premultiply(turn.setFromRotationMatrix(delta));
    }
  };
}

// SkeletonUtils clones one palette per skinned primitive. Share a single
// upload across the kit and body, but never between different players.
export function shareAthleteSkeleton(rig) {
  let skeleton;
  rig.traverse(node => {
    if (!node.isSkinnedMesh) return;
    const current = node.skeleton;
    if (!skeleton) skeleton = current;
    else if (current.boneInverses === skeleton.boneInverses &&
      current.bones.length === skeleton.bones.length && current.bones.every((bone, i) => bone === skeleton.bones[i])) {
      node.skeleton = skeleton;
    }
  });
}

function motion(rig, source, native) {
  shareAthleteSkeleton(rig);
  const jet = !!rig.getObjectByName('Superhero_Female');
  const height = jet ? 1.78 : 1.84;
  rig.getObjectByName(jet ? 'Hair_BuzzedFemale' : 'Hair_Buzzed').visible = false;
  const driver = source.clone();
  const gait = native.scene.clone();
  const mixer = new THREE.AnimationMixer(gait);
  const [idle, walk, jog, sprint, crouch, hit, stumble, dance, land, defeat] = [
    'Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Crouch_Idle_Loop',
    'Hit_Chest', 'Hit_Head', 'Dance_Loop', 'Jump_Land', 'Idle_No_Loop',
  ].map(name => {
    const clip = THREE.AnimationClip.findByName(native.animations, name);
    const action = mixer.clipAction(clip);
    action.paused = true;
    return action.play();
  });
  const target = name => rig.getObjectByName(name);
  const pose = sportPoses(target), settle = floorContact(rig), contact = createDiscContact(rig);
  const transition = liveTransitions(target);
  let grounded = 0, sliding = false, heldRim;
  const ground = () => settle(grounded, sliding, heldRim);
  const leftPlant = strideContact(rig, 'l'), rightPlant = strideContact(rig, 'r');
  const from = name => driver.getObjectByName(name);
  const rotation = (bone, root) => {
    const q = new THREE.Quaternion();
    for (let node = bone; node !== root; node = node.parent) q.premultiply(node.quaternion);
    return q.normalize();
  };
  const links = [];
  function link(src, dest, first = src) {
    const joint = target(dest);
    const pre = rotation(joint.parent, rig).invert().multiply(rotation(from(first).parent, driver));
    const post = rotation(from(src), driver).invert().multiply(rotation(joint, rig));
    const chain = [];
    for (let node = from(src); node !== from(first).parent; node = node.parent) chain.unshift(node);
    links.push({ joint, chain, pre, post });
  }
  link('root', 'root');
  link('hips', 'pelvis');
  link('spine', 'spine_01');
  link('chest', 'spine_03');
  link('head', 'Head');
  const hands = {}, fingers = [];
  for (const side of ['l', 'r']) {
    link('upperarm' + side, 'upperarm_' + side);
    link('lowerarm' + side, 'lowerarm_' + side);
    link('hand' + side, 'hand_' + side, 'wrist' + side);
    link('upperleg' + side, 'thigh_' + side);
    link('lowerleg' + side, 'calf_' + side);
    link('foot' + side, 'foot_' + side);
    link('toes' + side, 'ball_' + side);
    const grip = new THREE.Object3D();
    grip.position.set(0, target('index_01_' + side).position.y - .022, 0);
    target('hand_' + side).add(grip);
    hands[side] = grip;
    for (const digit of ['index', 'middle', 'ring', 'pinky']) {
      for (const joint of [1, 2, 3]) {
        const bone = target(`${digit}_0${joint}_${side}`);
        fingers.push({ bone, side, rest: bone.quaternion.clone(), bend: joint === 2 ? .76 : .42 });
      }
    }
  }
  const hips = from('hips'), hipRest = hips.position.clone();
  const pelvis = target('pelvis'), rest = pelvis.position.clone();
  const axes = rotation(pelvis.parent, rig).invert();
  const vertical = new THREE.Vector3(0, 1, 0).applyQuaternion(axes), turnHips = new THREE.Quaternion();
  const nativeHips = gait.getObjectByName('pelvis'), waist = target('spine_02');
  const joints = [];
  rig.traverse(bone => {
    if (!bone.isBone) return;
    const sample = gait.getObjectByName(bone.name);
    if (!sample) throw new Error(`Missing Ace motion joint: ${bone.name}`);
    const lower = /^(root|pelvis|thigh_|calf_|foot_|ball_)/.test(bone.name);
    joints.push({ bone, sample, lower, rest: bone.quaternion.clone() });
  });
  const actions = [crouch, hit, stumble, dance, land, defeat];
  for (const action of actions) action.setEffectiveWeight(0);
  let influence = 1, move = 0, fast = 0, running = 0, time = 0, turnAngle = 0;
  let active = null, actionTime = 0;
  let lastFace, lastX, lastY, lean = 0, pitch = 0, pivot = 0, stepping = 0, phase = 0, reverse = false, turnRate = 0;
  let previousX, previousY, stopped = 0;
  function sync(input, state, dt) {
    const face = input.face || 0;
    const forward = (input.vx || 0) * Math.sin(face) + (input.vy || 0) * Math.cos(face);
    const lateral = (input.vx || 0) * Math.cos(face) - (input.vy || 0) * Math.sin(face);
    const strafe = smoothstep(Math.abs(lateral) - Math.abs(forward), .1, 1);
    const nativeDance = input.dance === 'Dance_Loop';
    const nativeWeight = state.fullName && !input.stunned && !input.flight && !input.lose && !nativeDance ? 0 : 1;
    const blend = 1 - Math.exp(-dt * 18);
    influence += (nativeWeight - influence) * blend;
    const scale = rig.parent.parent.scale.x;
    const velocity = Math.hypot(forward, lateral);
    const distance = input.x == null || previousX == null ? velocity * dt
      : Math.hypot(input.x - previousX, input.y - previousY);
    previousX = input.x; previousY = input.y;
    // Render frames may repeat a simulation sample. Settle only when
    // genuinely blocked, rather than freezing in the middle of a step.
    stopped = distance < .0001 ? stopped + dt : 0;
    const speed = stopped > .07 ? 0 : input.speed01 || 0;
    const travel = input.flight ? speed * (1 - input.flight.reach) : input.juke ? 0 : speed;
    move += (smoothstep(travel, .03, .12) - move) * blend;
    const pace = velocity / (height * scale);
    fast += (smoothstep(pace, .65, 1.7) - fast) * blend;
    // A diagonal backpedal needs the opposite hip turn to a forward cut.
    // Don't change the leading foot every time a strafe crosses 90 degrees.
    const runningPlay = input.runningPlay || input.holding || isThrow(input.move?.kind);
    if (runningPlay) reverse = false;
    else if (Math.abs(forward) > velocity * .26 || !travel) reverse = forward < 0 && !!travel;
    const direction = reverse ? -1 : 1;
    const heading = clamp(Math.atan2(lateral * direction, forward * direction), -1.3, 1.3);
    turnAngle = lerp(turnAngle, heading * smoothstep(travel, .02, .12), blend);
    time = input.studioTime ?? (time + dt);
    const next = input.stunned ? hit : input.slip ? stumble : nativeDance ? dance : input.lose ? defeat
      : input.flight?.landing > .55 ? land : input.juke ? crouch : null;
    if (next !== active) { active = next; actionTime = 0; }
    actionTime += dt;
    if (input.studioTime != null && next) {
      actionTime = Math.max(0, input.studioTime - (next === hit || next === stumble ? .4 : next === crouch ? .6 : 0));
    }
    let room = 1;
    for (const action of actions) {
      const weight = lerp(action.weight, action === active ? 1 : 0, blend);
      action.setEffectiveWeight(weight); room -= weight;
      if (action !== active) continue;
      const duration = action.getClip().duration;
      if (action === land) action.time = input.flight.landing * (duration - .001);
      else if (action === hit || action === stumble) action.time = Math.min(actionTime, duration - .001);
      else action.time = actionTime % duration;
    }
    room = Math.max(0, room);
    idle.time = time % idle.getClip().duration;
    idle.setEffectiveWeight((1 - move) * room);
    // Use the distance actually covered, not requested velocity at a wall.
    // Reject discontinuities (respawn, replay seek) rather than cycling feet.
    const stride = strideLength(velocity, height * scale);
    const advance = !dt || distance > height * scale * .45 ? 0 : distance / Math.max(stride, velocity / 1.82);
    phase = input.stridePhase != null ? THREE.MathUtils.euclideanModulo(input.stridePhase, 1) : (phase + advance * direction + 1) % 1;
    walk.time = ((phase + .22) % 1) * walk.getClip().duration;
    jog.time = runningPhase(phase, stride / scale, false) * jog.getClip().duration;
    sprint.time = runningPhase(phase, stride / scale, true) * sprint.getClip().duration;
    const sprintWeight = forward < 0 || strafe > 0 ? 0 : smoothstep(pace, 1.55, 2.4) * (input.holding ? .45 : 1);
    running = Math.min(fast, lerp(running, sprintWeight, blend));
    walk.setEffectiveWeight(room * move * (1 - fast));
    jog.setEffectiveWeight(room * move * (fast - running));
    sprint.setEffectiveWeight(room * move * running);
    mixer.update(0);
    for (const j of joints) j.bone.quaternion.copy(j.rest);
    for (const { joint, chain, pre, post } of links) {
      joint.quaternion.copy(pre);
      for (const node of chain) joint.quaternion.multiply(node.quaternion);
      joint.quaternion.multiply(post).normalize();
    }
    pelvis.position.copy(hips.position).sub(hipRest).applyQuaternion(axes).add(rest);
    rig.position.y = -.026 * (1 - influence);
    pelvis.position.lerp(nativeHips.position, influence);
    const upperWeight = state.shots.length ? 0 : influence;
    for (const { bone, sample, lower } of joints) bone.quaternion.slerp(sample.quaternion, lower ? influence : upperWeight);
    pelvis.quaternion.premultiply(turnHips.setFromAxisAngle(vertical, turnAngle * influence));
    waist.rotateY(-turnAngle * influence * .76);
    const vx = input.vx || 0, vy = input.vy || 0;
    const dx = vx - (lastX ?? vx), dy = vy - (lastY ?? vy);
    const turn = bearing(face - (lastFace ?? face));
    lastX = vx; lastY = vy; lastFace = face;
    const rate = 1 / Math.max(dt, .008);
    turnRate = lerp(turnRate, clamp(turn * rate, -8, 8), 1 - Math.exp(-dt * 12));
    const activeStride = !next && !input.flight && !input.juke && !input.trick && !input.dance;
    sliding = !!input.flight;
    heldRim = input.holding ? contact.socket : null;
    // Remove most of the authored running hop, then let each knee take up
    // the difference while the support foot stays on its original mark.
    const rise = activeStride ? ((jet ? .833 : .85) - pelvis.position.dot(vertical)) * .88 * fast * move * room * influence : 0;
    pelvis.position.addScaledVector(vertical, rise);
    grounded = activeStride ? 1 - smoothstep(speed, .02, .12) : 0;
    const lateralForce = (dx * Math.cos(face) - dy * Math.sin(face)) * rate;
    const drive = (dx * Math.sin(face) + dy * Math.cos(face)) * rate;
    lean = lerp(lean, activeStride ? clamp(-lateralForce * .012, -.29, .29) : 0, blend);
    pitch = lerp(pitch, activeStride ? clamp(drive * .009, -.17, .22) : 0, blend);
    const gather = input.approach?.progress || (isReceive(input.move?.kind) ? 1 - smoothstep(input.move.u, .23, .91) : 0);
    const low = input.low || input.approach?.low || input.move?.low;
    const sink = (Math.abs(lean) + Math.abs(pitch)) * .16 + gather * (low ? .105 : .045 * move)
      + (input.winding ? .065 : input.defending ? .028 : 0);
    pelvis.position.addScaledVector(vertical, -sink);
    waist.rotateZ(lean);
    waist.rotateX(pitch);
    const turning = activeStride && speed < .1 && !input.charge && !isThrow(input.move?.kind);
    stepping = lerp(stepping, turning ? smoothstep(Math.abs(turn) * rate, .8, 4) : 0, blend);
    pivot += Math.min(.42, Math.abs(turn)) * 2.5;
    pose(input, dt);
    for (const { bone, side, rest, bend } of fingers) {
      if (input.holding || input.flight || input.move || input.trick) {
        const gripping = input.holding && side === (input.lefty ? 'l' : 'r');
        bone.quaternion.copy(rest);
        bone.rotateX(bend * (gripping ? 1.25 : .32));
      }
    }
    contact.update(input, dt, turnRate, drive);
    const step = .083 * stepping * Math.sin(pivot);
    const settling = stopped > .07 && move > .01;
    leftPlant(input, Math.max(0, step), rise - sink, settling);
    rightPlant(input, Math.max(0, -step), rise - sink, settling);
    transition(contact.socket, dt, activeStride && speed >= .16, input.move?.kind === 'pass' && input.move.u < .32);
  }
  return { driver, sync, ground, hands, discSocket: contact.socket, feet: { footL: target('foot_l'), footR: target('foot_r'), toeL: target('ball_l'), toeR: target('ball_r') }, height,
    dispose() { mixer.stopAllAction(); mixer.uncacheRoot(gait); } };
}

export const ace = { id: 'ace', name: 'Ace', custom: true, skins: 1, ver: 4, skinGlbs: ['trial/ace.glb'],
  motion, motionFile: 'trial/ace-motion.glb' };
export const jet = { id: 'jet', name: 'Jet', custom: true, skins: 1, ver: 3, skinGlbs: ['trial/jet.glb'],
  motion, motionFile: 'trial/jet-motion.glb' };

export function uniform(R, kit, shirt, shorts) {
  shirt.wrapS = THREE.RepeatWrapping;
  shirt.flipY = shorts.flipY = false;
  const colors = { Sleeve: kit.sleeve, Binding: kit.trim, Compression: kit.tights, Sneaker: kit.shoe, Outsole: kit.sole };
  for (const m of R.materials()) {
    if (m.name.startsWith('MI_Hair_')) m.color.set('#34232a');
    else if (m.name === 'Jersey' || m.name === 'Shorts') {
      m.roughness = .82;
      m.color.set(0xffffff);
      m.map = m.name === 'Jersey' ? shirt : shorts;
      const texture = m.map;
      m.addEventListener('dispose', () => texture.dispose());
    } else if (colors[m.name]) m.color.set(colors[m.name]);
  }
}
