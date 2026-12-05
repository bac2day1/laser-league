// Animation system for the new robot: procedural gait + layered action clips on the 36-bone rig, blended by critically damped springs (no pops).
// update() allocates nothing: all state lives in preallocated typed arrays. ~50 named clips (see CLIPS), foot-phase locked to ground speed,
// lean into acceleration, spring secondary motion (antenna, pauldron lag, tail cables), head look-at toward the aim direction.
//
// ---- RIG API (createRobot in robot3d.js) ----
//   const rig = createRobot({ cls, skin, team (hex), quality (0 low mesh / 1 full+normal map / 2 +clearcoat) })
//   rig.root (Object3D: add to scene, set root.position.x/z; the rig sets root.rotation.y = smoothed facing), rig.mesh (SkinnedMesh, 1 draw call), rig.hands {l, r}, rig.head,
//   rig.update(dt, t, input), rig.play(name, { loop, once, speed, k, charge }), rig.setQuality(q), rig.setLook({cls, skin, team}), rig.dispose()
//   input (all optional): { vx, vz (world velocity, scene units/s), face (target facing yaw, rad, 0 = +Z), aim (aim yaw for the head), speed01 (0..1 of max run speed),
//     dashing, jetting, stunned, winding, charge (0..1), holding, alive, ability ('bash'|'phase'|'pulse'|'warp'|'hack'|'slash' - edge triggered), onGround, scale (root scale), spawn (0..1) }
//   Clip names: Idle IdleLook IdleShift Walk Run Sprint TurnInPlace Dash Skid JetHover JetBoost StunWindup StunSwing WhiffStagger HitF HitB HitL HitR Dizzy Recover
//     ThrowTap ThrowCharge ThrowRelease Catch HoldCarry StealGrab Tackle Guard CelebrateFist CelebrateJump DanceA DanceB Taunt Flex Wave ThumbsUp LoseSlump Victory SpawnIn
//     DeathElectro DeathLaunch DeathSlide DeathShatter Loadout AbilityBash AbilityPhase AbilityPulse AbilityWarp AbilityHack AbilitySlash
import { BONE_INDEX as B, NB, BONES } from './robotbag3d.js';

const PI = Math.PI, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t, wrap = (a) => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
const sstep = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const I = { root: B.root, pe: B.pelvis, s1: B.spine1, s2: B.spine2, ch: B.chest, nk: B.neck, hd: B.head, aA: B.antA, aB: B.antB, cl: [B.clavL, B.clavR], pa: [B.paulL, B.paulR], ua: [B.uarmL, B.uarmR], fa: [B.farmL, B.farmR], ha: [B.handL, B.handR], th: [B.thighL, B.thighR], sh: [B.shinL, B.shinR], ft: [B.footL, B.footR], to: [B.toeL, B.toeR], fA: [B.finAL, B.finAR], fB: [B.finBL, B.finBR], tm: [B.thumbL, B.thumbR], pk: B.pack, c1: B.cab1, c2: B.cab2 };

export class RobotAnim {
  constructor(rig) {
    this.rig = rig; this.bones = rig.bones; this.rx = new Float32Array(NB); this.ry = new Float32Array(NB); this.rz = new Float32Array(NB);
    this.ox = 0; this.oy = 0; this.oz = 0; this.rest = BONES.map((b) => b[3]); this.names = Object.keys(CLIPS); this.w = {}; this.wv = {}; this.t0 = {}; this.target = {}; this.once = {}; this.spd = {}; this.par = {};
    for (const n of this.names) { this.w[n] = 0; this.wv[n] = 0; this.t0[n] = 0; this.target[n] = 0; this.once[n] = 0; this.spd[n] = 1; this.par[n] = 0; }
    this.vx = 0; this.vz = 0; this.ax = 0; this.az = 0; this.sax = 0; this.saz = 0; this.speed = 0; this.vf = 0; this.vr = 0; this.sp01 = 0; this.run01 = 0; this.move = 0; this.mv = 0; this.rv = 0; this.mvv = 0;
    this.yaw = 0; this.yawV = 0; this.phase = 0; this.t = 0; this.headYaw = 0; this.headPitch = 0; this.breath = 0; this.idleT = 0; this.idleV = 0; this.lastAb = ''; this.inp = {}; this.full = 0; this.upper = 0; this.scale = 1; this.lastAlive = true; this.deathName = 'DeathSlide';
    this.sp = new Float32Array(16); this.spv = new Float32Array(16); // secondary springs: antA(x,z) antB(x,z) paulL(y) paulR(y) cab1(x,z) cab2(x,z) pk(x)
    this.prevOy = 0; this.oyv = 0; this.lean = 0; this.leanR = 0; this.spawnT = 0; this.curAct = '';
    this.q = bones0(rig.bones);
  }

  // clip control ---------------------------------------------------------------
  play(name, o = {}) {
    if (!(name in CLIPS)) return;
    const c = CLIPS[name]; this.t0[name] = this.t; this.spd[name] = o.speed || 1; this.par[name] = o.charge || 0;
    this.target[name] = o.k === undefined ? 1 : o.k; this.once[name] = o.loop || (o.once === false) ? 0 : (c.once ? c.dur : 0) / (o.speed || 1);
    if (o.once === true && !c.once) this.once[name] = 1 / (o.speed || 1);
    if (c.g === 'F') for (const n of this.names) if (n !== name && CLIPS[n].g === 'F' && !CLIPS[n].auto) this.target[n] = 0;
    if (c.g === 'U') for (const n of this.names) if (n !== name && CLIPS[n].g === 'U' && !CLIPS[n].auto && !CLIPS[n].hold) this.target[n] = 0;
  }
  stop(name) { this.target[name] = 0; this.once[name] = 0; }
  add(i, x, y, z, k) { this.rx[i] += x * k; this.ry[i] += y * k; this.rz[i] += z * k; }
  // arm / leg helpers: sg = +1 left, -1 right. out = abduction (away from body), fwd = swing forward (positive = raise forward), twist = inward roll
  arm(sg, fwd, out, fore, k, twist = 0) { const s = sg > 0 ? 0 : 1; this.add(I.ua[s], -fwd, twist * sg, out * sg, k); this.add(I.fa[s], -fore, 0, 0, k); }
  leg(sg, hip, knee, ankle, k, out = 0) { const s = sg > 0 ? 0 : 1; this.add(I.th[s], -hip, 0, out * sg, k); this.add(I.sh[s], knee, 0, 0, k); this.add(I.ft[s], ankle, 0, 0, k); }

  update(dt, t, inp = {}) {
    dt = clamp(dt, 0.0001, 0.05); this._dt = dt; this.t = t; this.inp = inp; const rig = this.rig;
    const sc = inp.scale || 1; this.scale = sc;
    // ---- kinematics from input
    const vx = inp.vx || 0, vz = inp.vz || 0, speed = Math.hypot(vx, vz), faceT = inp.face !== undefined ? inp.face : this.yaw;
    const ax = (vx - this.vx) / dt, az = (vz - this.vz) / dt; this.vx = vx; this.vz = vz;
    this.sax += (clamp(ax, -300, 300) - this.sax) * Math.min(1, dt * 10); this.saz += (clamp(az, -300, 300) - this.saz) * Math.min(1, dt * 10);
    // facing: critically damped turn toward the target, turn-in-place feel when standing
    const dy = wrap(faceT - this.yaw), om = speed > 1 ? 14 : 9; this.yawV += (om * om * dy - 2 * om * this.yawV) * dt; this.yawV = clamp(this.yawV, -9, 9); this.yaw += this.yawV * dt;
    rig.root.rotation.y = this.yaw;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    this.vf = vx * sy + vz * cy; this.vr = vx * cy - vz * sy; this.speed = speed;
    const sp01 = inp.speed01 !== undefined ? inp.speed01 : clamp(speed / (30 * sc), 0, 1);
    this.sp01 += (sp01 - this.sp01) * Math.min(1, dt * 12);
    const moving = this.sp01 > 0.03 ? 1 : 0, alive = inp.alive !== false;
    this.mv = spring1(this, 'mv', 'mvv', moving, 11, dt);
    this.run01 += (clamp((this.sp01 - 0.28) / 0.45, 0, 1) - this.run01) * Math.min(1, dt * 6);
    const sprint = clamp((this.sp01 - 0.8) / 0.2, 0, 1);

    // ---- state selection -> clip targets (auto clips)
    const T = this.target;
    let loco = 'Idle';
    if (!alive) { if (this.lastAlive) this.play(this.deathName, { loop: true }); }
    else if (!this.lastAlive) { for (const n of this.names) if (n.startsWith('Death')) T[n] = 0; this.play('SpawnIn'); this.spawnT = 0; }
    this.lastAlive = alive;
    const dashing = !!inp.dashing && alive, jet = !!inp.jetting && alive, stun = !!inp.stunned && alive, wind = !!inp.winding && alive;
    this.setAuto('Dash', dashing); this.setAuto('JetBoost', jet && !dashing && this.sp01 > 0.55); this.setAuto('JetHover', jet && !dashing && this.sp01 <= 0.55);
    this.setAuto('Dizzy', stun); this.setAuto('StunWindup', wind && !stun); this.setAuto('HoldCarry', !!inp.holding && alive && !stun);
    const ch = inp.charge || 0; this.par.ThrowCharge = ch; this.setAuto('ThrowCharge', ch > 0.02 && alive && !stun);
    this.setAuto('Guard', !!inp.guard && alive);
    // skid: sudden deceleration at speed
    const decel = -(this.sax * sy + this.saz * cy);
    if (alive && !dashing && !jet && this.sp01 > 0.4 && decel > 90 * sc && this.w.Skid < 0.3 && this.t - this.t0.Skid > 0.6) this.play('Skid', { speed: 1.2 });
    const ab = inp.ability || ''; if (ab !== this.lastAb) { if (ab && alive) { const nm = { bash: 'AbilityBash', phase: 'AbilityPhase', pulse: 'AbilityPulse', warp: 'AbilityWarp', hack: 'AbilityHack', slash: 'AbilitySlash' }[ab]; if (nm) this.play(nm); } this.lastAb = ab; }
    // idle variants rotate every few seconds while standing
    this.idleT += dt; if (this.idleT > 5.5 && this.mv < 0.1) { this.idleT = 0; this.idleV = (this.idleV + 1) % 3; }
    const standing = (this.mv < 0.15) && !dashing && !jet;
    const iv = this.idleV;
    this.setAuto('Idle', true); this.setAuto('IdleLook', standing && iv === 1); this.setAuto('IdleShift', standing && iv === 2);
    this.setAuto('Walk', this.mv > 0.5 && this.run01 < 0.5 && !jet && !dashing); this.setAuto('Run', this.mv > 0.5 && this.run01 >= 0.5 && sprint < 0.5 && !jet && !dashing); this.setAuto('Sprint', this.mv > 0.5 && sprint >= 0.5 && !jet && !dashing);
    this.setAuto('TurnInPlace', standing && Math.abs(dy) > 0.3 && alive);

    // ---- accumulate poses
    this.rx.fill(0); this.ry.fill(0); this.rz.fill(0); this.ox = this.oy = this.oz = 0;
    let full = 0, upper = 0;
    for (const n of this.names) { const c = CLIPS[n]; if (c.g === 'F') full += this.w[n]; else if (c.g === 'U') upper += this.w[n]; }
    this.full = clamp(full, 0, 1); this.upper = clamp(upper, 0, 1);
    for (let i = 0; i < this.names.length; i++) {
      const n = this.names[i], c = CLIPS[n];
      // critically damped weight spring
      const om = c.om || 13, tg = this.target[n]; this.wv[n] += (om * om * (tg - this.w[n]) - 2 * om * this.wv[n]) * dt; this.w[n] += this.wv[n] * dt;
      if (this.once[n] > 0 && this.t - this.t0[n] > this.once[n]) { this.target[n] = 0; this.once[n] = 0; if (n === 'SpawnIn') this.spawnT = 1; }
      const w = this.w[n]; if (w < 0.002 && tg === 0) { this.w[n] = 0; this.wv[n] = 0; continue; }
      let k = w; if (c.g === 'L') k *= 1 - this.full; if (c.loco) k *= 1 - this.full * 0.9;
      c.fn(this, (this.t - this.t0[n]) * this.spd[n], k, n);
    }
    this.secondary(dt, ax, az, sy, cy);
    this.look(dt, inp, alive);
    this.apply();
  }
  setAuto(n, on) { if (on) { if (this.target[n] === 0) { this.t0[n] = this.t; this.target[n] = 1; } } else if (this.target[n] === 1 && this.once[n] === 0) this.target[n] = 0; }

  secondary(dt, ax, az, sy, cy) {
    const s = this.sp, v = this.spv, lf = (ax * sy + az * cy) * 0.0015, lr = (ax * cy - az * sy) * 0.0015, vy = (this.oy - this.prevOy) / dt; this.prevOy = this.oy;
    const sub = (i, kk, cc, drive) => { v[i] += (-kk * s[i] - cc * v[i] + drive) * dt; s[i] += v[i] * dt; s[i] = clamp(s[i], -0.8, 0.8); };
    sub(0, 160, 7, -lf * 80); sub(1, 160, 7, lr * 80); sub(2, 210, 8, -lf * 100 + s[0] * 30); sub(3, 210, 8, lr * 100 + s[1] * 30);
    sub(4, 200, 9, -vy * 2.2); sub(5, 200, 9, -vy * 2.2);
    sub(6, 90, 5, -lf * 60); sub(7, 90, 5, lr * 60); sub(8, 110, 5, -lf * 90 + s[6] * 40); sub(9, 110, 5, lr * 90 + s[7] * 40);
    this.add(I.aA, s[0], 0, s[1], 1); this.add(I.aB, s[2], 0, s[3], 1);
    this.add(I.pa[0], 0, 0, s[4] * 0.6, 1); this.add(I.pa[1], 0, 0, -s[5] * 0.6, 1);
    this.add(I.c1, s[6], 0, s[7], 1); this.add(I.c2, s[8], 0, s[9], 1);
  }
  look(dt, inp, alive) {
    const aim = inp.aim !== undefined ? inp.aim : this.yaw, rel = clamp(wrap(aim - this.yaw), -0.95, 0.95), tgt = alive && !(this.full > 0.5) ? rel : 0;
    this.headYaw += (tgt - this.headYaw) * Math.min(1, dt * 9);
    this.add(I.hd, 0, this.headYaw * 0.6, 0, 1); this.add(I.nk, 0, this.headYaw * 0.3, 0, 1); this.add(I.ch, 0, this.headYaw * 0.1, 0, 1);
  }
  apply() {
    const b = this.bones, rx = this.rx, ry = this.ry, rz = this.rz;
    for (let i = 0; i < NB; i++) {
      const x = rx[i] * 0.5, y = ry[i] * 0.5, z = rz[i] * 0.5, c1 = Math.cos(x), c2 = Math.cos(y), c3 = Math.cos(z), s1 = Math.sin(x), s2 = Math.sin(y), s3 = Math.sin(z);
      b[i].quaternion.set(s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3);
    }
    b[I.pe].position.set(this.ox, 3.95 + this.oy, this.oz);
  }
}

function bones0(b) { return b; }
function spring1(o, key, vkey, target, om, dt) { o[vkey] += (om * om * (target - o[key]) - 2 * om * o[vkey]) * dt; o[key] += o[vkey] * dt; return o[key]; }

// ---------------------------------------------------------------- clip library
// fn(a, tt, k, name): a = RobotAnim (use a.add / a.arm / a.leg / a.ox..), tt = seconds since the clip started, k = blend weight.
// g: 'L' locomotion/idle layer, 'U' upper-body action (arms/spine), 'F' full-body action. once: auto-ends after dur seconds.
const S = Math.sin, C = Math.cos;
const cyc = (a, tt, f) => tt * f * 2 * PI;
function gaitLeg(a, sg, p, th, kn, k, run) { // p = phase of this leg: it swings forward while cos(p) > 0
  const hx = -th * S(p), swing = Math.max(0, C(p)), kb = kn * (0.18 + swing * swing * 0.9) * (0.5 + 0.5 * run), s = sg > 0 ? 0 : 1;
  a.add(I.th[s], hx, 0, 0, k); a.add(I.sh[s], kb, 0, 0, k); a.add(I.ft[s], -(hx * 0.6 + kb * 0.5), 0, 0, k);
  a.add(I.to[s], Math.max(0, S(p + 2.2)) * 0.25 * (0.4 + run), 0, 0, k);
}
function gait(a, k, run, spd) {
  const th = 0.3 + 0.52 * run, p = a.phase, lean = 0.04 + 0.22 * run * a.sp01, dir = a.vf < -0.5 ? -1 : 1;
  gaitLeg(a, 1, p * dir + PI, th, 0.7 + 0.5 * run, k, run); gaitLeg(a, -1, p * dir, th, 0.7 + 0.5 * run, k, run);
  const arms = (0.35 + 0.5 * run) * (1 - a.upper * 0.85) * k;
  a.add(I.ua[0], -S(p * dir) * -arms * -1, 0, 0.12 * k, 1); a.add(I.ua[1], S(p * dir) * arms * -1 * -1, 0, -0.12 * k, 1);
  a.add(I.fa[0], -(0.25 + 0.8 * run) * (1 - a.upper * 0.9) * k - Math.max(0, -S(p * dir + PI)) * 0.25 * run * k, 0, 0, 1); a.add(I.fa[1], -(0.25 + 0.8 * run) * (1 - a.upper * 0.9) * k - Math.max(0, -S(p * dir)) * 0.25 * run * k, 0, 0, 1);
  a.add(I.pe, 0.04 * k, S(p * dir) * 0.14 * (0.6 + run) * k, S(p * dir) * 0.06 * k, 1); a.add(I.s2, 0, -S(p * dir) * 0.2 * (0.6 + run) * k, -S(p * dir) * 0.05 * k, 1);
  a.add(I.s1, lean * k, 0, 0, 1); a.add(I.hd, -lean * 0.6 * k, 0, 0, 1);
  a.oy += -Math.abs(C(p)) * (0.06 + 0.14 * run) * a.scale * k + 0.04 * k;
  // strafe / lean into acceleration
  const nv = a.speed > 1 ? a.vr / a.speed : 0; a.add(I.pe, 0, 0, -nv * 0.14 * k, 1); a.add(I.s1, 0, 0, -nv * 0.1 * k, 1);
  a.add(I.pe, 0, 0, 0, 1); a.add(I.s1, -(a.sax * Math.sin(a.yaw) + a.saz * Math.cos(a.yaw)) * 0.0009 * k, 0, 0, 1);
}

const CLIPS = {
  // ---------------- idle / locomotion (layer L)
  Idle: { g: 'L', auto: 1, fn(a, tt, k) {
    const b = S(tt * 1.7), st = 1 - a.mv; a.add(I.ch, 0.025 * b * st * k, 0, 0, 1); a.add(I.s2, 0.012 * b * st * k, 0, 0, 1); a.add(I.hd, -0.02 * b * k, 0, 0, 1);
    a.add(I.pa[0], 0, 0, 0.03 * b * k, 1); a.add(I.pa[1], 0, 0, -0.03 * b * k, 1);
    a.arm(1, 0.1 + 0.02 * b, 0.16 + 0.015 * b, 0.28 + 0.04 * b, k * (1 - a.upper * 0.9) * st); a.arm(-1, 0.1 - 0.02 * b, 0.16 + 0.015 * b, 0.28 + 0.04 * b, k * (1 - a.upper * 0.9) * st);
    a.leg(1, 0.04, 0.08, 0.0, k * st, 0.03); a.leg(-1, 0.04, 0.08, 0.0, k * st, 0.03); a.oy += -0.03 * (0.5 + 0.5 * b) * st * k; a.add(I.pe, 0.02 * k * st, S(tt * 0.5) * 0.025 * k * st, 0, 1);
  } },
  IdleLook: { g: 'L', auto: 1, fn(a, tt, k) { const y = S(tt * 0.9) * 0.55 + S(tt * 2.3) * 0.15; a.add(I.hd, 0.05 * S(tt * 1.3), y * 0.7, 0, k); a.add(I.nk, 0, y * 0.35, 0, k); a.add(I.ch, 0, y * 0.12, 0, k); } },
  IdleShift: { g: 'L', auto: 1, fn(a, tt, k) { const s = S(tt * 0.8); a.add(I.pe, 0, 0.06 * s, 0.08 * s, k); a.add(I.s2, 0, -0.05 * s, -0.06 * s, k); a.oy += -0.05 * Math.abs(s) * k; a.add(I.th[0], 0.08 * Math.max(0, s), 0, 0, k); a.add(I.th[1], 0.08 * Math.max(0, -s), 0, 0, k); a.add(I.hd, 0, 0, 0.05 * s, k); } },
  Walk: { g: 'L', auto: 1, loco: 1, fn(a, tt, k) { advance(a, 0.0); gait(a, k, a.run01 * 0.4, 0); } },
  Run: { g: 'L', auto: 1, loco: 1, fn(a, tt, k) { advance(a, 1); gait(a, k, Math.max(0.55, a.run01), 0); } },
  Sprint: { g: 'L', auto: 1, loco: 1, fn(a, tt, k) { advance(a, 1); gait(a, k, 1, 0); a.add(I.s1, 0.2 * k, 0, 0, 1); a.add(I.ch, 0.1 * k, 0, 0, 1); a.add(I.hd, -0.18 * k, 0, 0, 1); a.arm(1, -0.5, 0, 0.9, k * 0.4); a.arm(-1, -0.5, 0, 0.9, k * 0.4); } },
  TurnInPlace: { g: 'L', auto: 1, fn(a, tt, k) { const s = S(tt * 9), d = Math.sign(a.yawV || 1); a.leg(1, 0.35 * Math.max(0, s), 0.5 * Math.max(0, s), 0, k); a.leg(-1, 0.35 * Math.max(0, -s), 0.5 * Math.max(0, -s), 0, k); a.add(I.s2, 0, -a.yawV * 0.06, 0, k); a.add(I.hd, 0, a.yawV * 0.05, 0, k); } },
  // ---------------- movement actions
  Dash: { g: 'F', auto: 1, om: 22, fn(a, tt, k) { const an = Math.max(0, 1 - tt / 0.09), st = sstep(tt / 0.14); a.oy += (-0.5 * an + 0.12 * st) * k; a.add(I.pe, (0.55 * st + 0.3 * an) * k, 0, 0, 1); a.add(I.s1, 0.3 * st * k, 0, 0, 1); a.add(I.hd, -0.4 * st * k, 0, 0, 1);
    a.arm(1, -0.9, 0.2, 0.1, k * st); a.arm(-1, -0.9, 0.2, 0.1, k * st); a.leg(1, 0.95, 0.15, 0.2, k * st); a.leg(-1, -0.45, 1.2, 0.0, k * st); a.add(I.s2, 0, 0.1 * st * k, 0, 1); a.oz += 0.1 * st * k; } },
  Skid: { g: 'F', once: 1, dur: 0.55, om: 16, fn(a, tt, k) { const e = Math.exp(-tt * 3) * k, s = S(Math.min(1, tt / 0.15) * PI * 0.5); a.add(I.pe, -0.35 * e * s, 0, 0, 1); a.add(I.s1, -0.28 * e * s, 0, 0, 1); a.leg(1, 0.7 * e, 0.55 * e, 0.3 * e, 1, 0.12 * e); a.leg(-1, -0.25 * e, 0.9 * e, 0.0, 1, 0.12 * e); a.arm(1, 0.4 * e, 0.6 * e, 0.4 * e, 1); a.arm(-1, 0.4 * e, 0.6 * e, 0.4 * e, 1); a.oy += -0.25 * e * s; a.add(I.hd, 0.2 * e, 0, 0, 1); } },
  JetHover: { g: 'F', auto: 1, om: 8, fn(a, tt, k) { const b = S(tt * 2.2), pv = clamp(a.vf * 0.012, -0.4, 0.5), rl = clamp(-a.vr * 0.012, -0.4, 0.4); a.oy += (0.25 + 0.08 * b) * k; a.add(I.pe, pv * k, 0, rl * k, 1); a.add(I.s1, 0.1 * k, 0, 0, 1);
    a.leg(1, -0.25 + 0.06 * b, 0.55, 0.45, k, 0.06); a.leg(-1, -0.18 - 0.06 * b, 0.65, 0.5, k, 0.06); a.arm(1, 0.15, 0.55 + 0.05 * b, 0.35, k); a.arm(-1, 0.15, 0.55 - 0.05 * b, 0.35, k); a.add(I.hd, -pv * 0.4 * k, 0, 0, 1); } },
  JetBoost: { g: 'F', auto: 1, om: 9, fn(a, tt, k) { const rl = clamp(-a.vr * 0.01, -0.5, 0.5); a.oy += 0.18 * k; a.add(I.pe, 0.75 * k, 0, rl * k, 1); a.add(I.s1, 0.28 * k, 0, 0, 1); a.add(I.hd, -0.55 * k, 0, 0, 1); a.leg(1, -0.55, 0.15, 0.55, k, 0.0); a.leg(-1, -0.5, 0.12, 0.5, k, 0.0); a.arm(1, 0.8, 0.12, 0.05, k); a.arm(-1, 0.8, 0.12, 0.05, k); a.add(I.c1, 0.4 * k, 0, 0, 1); } },
  // ---------------- combat
  StunWindup: { g: 'U', auto: 1, om: 10, fn(a, tt, k) { const p = sstep(tt / 0.35), sh = S(tt * 38) * 0.02 * p; a.arm(1, -1.5 * p, 0.7 * p, 0.5 * p, k); a.arm(-1, -1.5 * p, 0.7 * p, 0.5 * p, k); a.add(I.s2, -0.3 * p * k + sh, 0, 0, 1); a.add(I.hd, -0.25 * p * k, 0, 0, 1); a.oy += -0.08 * p * k; a.leg(1, 0.1, 0.3, 0, k * p); a.leg(-1, 0.1, 0.3, 0, k * p, 0); } },
  StunSwing: { g: 'F', once: 1, dur: 0.6, om: 22, fn(a, tt, k) { const w = sstep(tt / 0.1), r = sstep((tt - 0.28) / 0.3); a.arm(1, lerp(-1.7, 0.6, w) * (1 - r), 0.5 * (1 - r), 0.1, k); a.arm(-1, lerp(-1.7, 0.6, w) * (1 - r), 0.5 * (1 - r), 0.1, k); a.add(I.s1, (0.55 * w) * (1 - r) * k, 0, 0, 1); a.add(I.pe, 0.2 * w * (1 - r) * k, 0, 0, 1); a.oy += -0.35 * w * (1 - r) * k; a.leg(1, 0.6, 0.8, 0.2, k * w * (1 - r)); a.leg(-1, 0.6, 0.8, 0.2, k * w * (1 - r)); a.add(I.hd, 0.2 * w * (1 - r) * k, 0, 0, 1); } },
  WhiffStagger: { g: 'F', once: 1, dur: 0.8, fn(a, tt, k) { const e = Math.exp(-tt * 3.2), s = S(tt * 10); a.add(I.s1, 0.45 * e * k, 0, 0, 1); a.add(I.pe, 0.3 * e * k, 0, 0.1 * s * e * k, 1); a.arm(1, -0.9 * e + 0.4 * s * e, 0.5, 0.2, k); a.arm(-1, -0.6 * e, 0.5, 0.2, k); a.leg(1, 0.4 * e, 0.6 * e, 0, k); a.oy += -0.2 * e * k; } },
  HitF: hit(1, 0), HitB: hit(-1, 0), HitL: hit(0, 1), HitR: hit(0, -1),
  Dizzy: { g: 'F', auto: 1, om: 9, fn(a, tt, k) { const s = S(tt * 4.1), c = C(tt * 4.1); a.add(I.s1, 0.1 + 0.12 * s, 0, 0.14 * c, k); a.add(I.pe, 0, 0.1 * s, 0.05 * c, k); a.add(I.hd, 0.3 + 0.1 * c, 0.5 * s, 0.25 * c, k); a.add(I.nk, 0.1, 0.2 * s, 0.1 * c, k); a.arm(1, 0.2 + 0.3 * s, 0.6 + 0.2 * c, 0.5, k); a.arm(-1, 0.2 - 0.3 * s, 0.6 - 0.2 * c, 0.5, k); a.leg(1, 0.05, 0.2 + 0.1 * s, 0, k, 0.1); a.leg(-1, 0.05, 0.2 - 0.1 * s, 0, k, 0.1); a.oy += -0.1 * k; a.ox += 0.08 * s * k; } },
  Recover: { g: 'F', once: 1, dur: 0.7, fn(a, tt, k) { const e = Math.exp(-tt * 4) * (1 - tt * 0.3); a.add(I.s1, 0.35 * e * k, 0, 0, 1); a.add(I.hd, 0.3 * e * k, 0, 0, 1); a.arm(1, 0.5 * e, 0.6 * e, 0.5 * e, k); a.arm(-1, 0.5 * e, 0.6 * e, 0.5 * e, k); a.leg(1, 0.2 * e, 0.4 * e, 0, k); a.leg(-1, 0.2 * e, 0.4 * e, 0, k); a.oy += -0.2 * e * k; } },
  // ---------------- disc play
  ThrowTap: { g: 'U', once: 1, dur: 0.4, om: 24, fn(a, tt, k) { const p = Math.max(0, S(clamp(tt / 0.35, 0, 1) * PI)); a.arm(-1, -1.1 * p, 0.25, 0.1 + 0.5 * p, k); a.add(I.s2, 0, -0.35 * p * k, 0, 1); a.add(I.s1, 0.08 * p * k, 0, 0, 1); a.add(I.hd, 0, 0.15 * p * k, 0, 1); } },
  ThrowCharge: { g: 'U', auto: 1, om: 14, fn(a, tt, k) { const c = a.par.ThrowCharge; a.arm(-1, 0.5 + 0.9 * c, 0.5 + 0.5 * c, 0.9 + 0.4 * c, k); a.arm(1, -0.3, 0.3, 0.6, k * 0.8); a.add(I.s2, 0, 0.5 * c * k, 0, 1); a.add(I.s1, -0.05 * c * k, 0.25 * c * k, 0, 1); a.add(I.pe, 0, 0.2 * c * k, 0, 1); a.add(I.hd, 0, -0.35 * c * k, 0, 1); a.oy += -0.15 * c * k; a.leg(1, -0.2 * c, 0.3 * c, 0, k, 0.05); a.leg(-1, 0.35 * c, 0.5 * c, 0, k, 0.05); } },
  ThrowRelease: { g: 'U', once: 1, dur: 0.55, om: 26, fn(a, tt, k) { const w = sstep(tt / 0.12), r = sstep((tt - 0.2) / 0.35); a.arm(-1, lerp(0.9, -1.3, w) * (1 - r), 0.4 * (1 - r), 0.1 + 0.2 * (1 - r), k); a.add(I.s2, 0, lerp(0.5, -0.5, w) * (1 - r) * k, 0, 1); a.add(I.pe, 0.1 * w * (1 - r) * k, lerp(0.2, -0.25, w) * (1 - r) * k, 0, 1); a.add(I.hd, 0, -0.1 * (1 - r) * k, 0, 1); a.leg(-1, -0.3 * w * (1 - r), 0.1, 0, k); } },
  Catch: { g: 'U', once: 1, dur: 0.5, om: 24, fn(a, tt, k) { const w = Math.max(0, S(clamp(tt / 0.45, 0, 1) * PI)), a0 = Math.exp(-Math.max(0, tt - 0.12) * 5); a.arm(1, -1.3 + 0.3 * (1 - a0), 0.1, 0.5, k * w * 1.2); a.arm(-1, -1.3 + 0.3 * (1 - a0), 0.1, 0.5, k * w * 1.2); a.add(I.s1, -0.1 * w * k, 0, 0, 1); a.oy += -0.1 * w * (1 - a0) * k; a.add(I.hd, 0.1 * w * k, 0, 0, 1); } },
  HoldCarry: { g: 'U', auto: 1, hold: 1, om: 12, fn(a, tt, k) { const b = S(tt * 2); a.arm(1, -0.9, 0.18, 1.2 + 0.03 * b, k); a.arm(-1, -0.55, 0.25, 1.3, k * 0.9); a.add(I.s2, 0, 0.12 * k, 0, 1); a.add(I.hd, 0, 0, 0, 1); a.add(I.ch, -0.04 * k, 0, 0, 1); } },
  StealGrab: { g: 'U', once: 1, dur: 0.55, om: 24, fn(a, tt, k) { const w = sstep(tt / 0.15), r = sstep((tt - 0.3) / 0.25); a.arm(-1, -1.5 * w * (1 - r), 0.1, 0.1 + 0.9 * r * w, k); a.add(I.s1, 0.3 * w * (1 - r) * k, 0, 0, 1); a.add(I.s2, 0, -0.3 * w * (1 - r) * k, 0, 1); a.add(I.fA[1], 0.8 * (1 - w), 0, 0, k); a.add(I.fB[1], 0.8 * (1 - w), 0, 0, k); a.oy += -0.15 * w * (1 - r) * k; } },
  Tackle: { g: 'F', once: 1, dur: 0.7, om: 20, fn(a, tt, k) { const w = sstep(tt / 0.12), r = sstep((tt - 0.4) / 0.3); const e = w * (1 - r); a.add(I.pe, 0.9 * e * k, 0, 0, 1); a.add(I.s1, 0.5 * e * k, 0, 0, 1); a.add(I.hd, -0.6 * e * k, 0, 0, 1); a.arm(1, -1.1, 0.3, 0.2, k * e); a.arm(-1, -1.1, 0.3, 0.2, k * e); a.leg(1, 0.9, 0.2, 0.2, k * e); a.leg(-1, -0.7, 1.3, 0, k * e); a.oy += -0.3 * e * k; } },
  Guard: { g: 'U', auto: 1, hold: 1, om: 14, fn(a, tt, k) { a.arm(1, -1.2, 0.2, 1.7, k); a.arm(-1, -1.2, 0.2, 1.7, k); a.add(I.s1, 0.12 * k, 0, 0, 1); a.add(I.hd, 0.2 * k, 0, 0, 1); a.leg(1, 0.2, 0.4, 0, k * 0.5); a.leg(-1, -0.15, 0.4, 0, k * 0.5); a.oy += -0.1 * k; } },
  // ---------------- celebrations & emotes
  CelebrateFist: { g: 'F', fn(a, tt, k) { const f = tt * 7, p = Math.max(0, S(f)); a.arm(-1, -2.4 + 0.3 * p, 0.2, 1.2 - 0.5 * p, k); a.arm(1, 0.3, 0.4, 0.4, k); a.oy += (Math.abs(S(f * 0.5)) * 0.15 - 0.1) * k; a.add(I.s1, -0.15 * k, 0.15 * k, 0, 1); a.add(I.hd, -0.15 * k, 0.2 * k, 0, 1); a.leg(1, 0.1, 0.3, 0, k); a.leg(-1, 0.1, 0.3, 0, k); } },
  CelebrateJump: { g: 'F', fn(a, tt, k) { const f = tt * 5.5, up = Math.max(0, S(f)), cr = Math.max(0, -S(f)); a.oy += (up * 1.6 - cr * 0.45) * k; a.arm(1, -2.5 * up + 0.2, 0.5 + 0.8 * up, 0.3, k); a.arm(-1, -2.5 * up + 0.2, 0.5 + 0.8 * up, 0.3, k); a.leg(1, -0.3 * up + 0.5 * cr, 0.2 * up + 1.0 * cr, 0.3 * up, k, 0.1); a.leg(-1, -0.3 * up + 0.5 * cr, 0.2 * up + 1.0 * cr, 0.3 * up, k, 0.1); a.add(I.s1, -0.12 * up * k + 0.2 * cr * k, 0, 0, 1); a.add(I.hd, -0.2 * up * k, 0, 0, 1); } },
  DanceA: { g: 'F', fn(a, tt, k) { const f = tt * 6, s = S(f), c = C(f); a.oy += -Math.abs(s) * 0.25 * k; a.add(I.pe, 0, 0.3 * s * k, 0.12 * c * k, 1); a.add(I.s2, 0, -0.35 * s * k, -0.1 * c * k, 1); a.add(I.hd, 0.1 * Math.abs(s) * k, 0.3 * c * k, 0.12 * s * k, 1);
    a.arm(1, -1.0 + 0.9 * s, 0.7, 0.8 - 0.4 * s, k); a.arm(-1, -1.0 - 0.9 * s, 0.7, 0.8 + 0.4 * s, k); a.leg(1, 0.4 * Math.max(0, s), 0.6 * Math.max(0, s), 0, k, 0.1); a.leg(-1, 0.4 * Math.max(0, -s), 0.6 * Math.max(0, -s), 0, k, 0.1); a.add(I.c1, 0.2 * s, 0, 0.3 * c, k); } },
  DanceB: { g: 'F', fn(a, tt, k) { const f = tt * 4.2, s = S(f), c = C(f), s2 = S(f * 2); a.oy += (-Math.abs(s2) * 0.18) * k; a.add(I.pe, 0, 0, 0.18 * s * k, 1); a.add(I.s1, 0.1 * s2 * k, 0, -0.18 * s * k, 1); a.add(I.hd, 0, 0.25 * s * k, 0.2 * c * k, 1);
    a.arm(1, -1.6 * Math.max(0, s) - 0.2, 0.3 + 0.5 * Math.max(0, s), 0.5, k); a.arm(-1, -1.6 * Math.max(0, -s) - 0.2, 0.3 + 0.5 * Math.max(0, -s), 0.5, k); a.leg(1, 0.3 * s, 0.5 * Math.max(0, s), 0, k, 0.15 * c); a.leg(-1, -0.3 * s, 0.5 * Math.max(0, -s), 0, k, 0.15 * c); } },
  Taunt: { g: 'U', fn(a, tt, k) { const b = S(tt * 6); a.arm(-1, -1.45, 0.15, 0.05 + 0.04 * b, k); a.add(I.s2, 0, -0.25 * k, 0, 1); a.add(I.hd, 0.05 * b, -0.2 * k, 0.15 * k, 1); a.arm(1, 0.0, 0.2, 0.5, k * 0.5); a.add(I.fA[1], -0.5, 0, 0, k); } },
  Flex: { g: 'F', fn(a, tt, k) { const p = 0.5 + 0.5 * S(tt * 3); a.arm(1, -0.3, 1.3, 2.2 * p + 0.6, k); a.arm(-1, -0.3, 1.3, 2.2 * p + 0.6, k); a.add(I.ch, -0.08 * p * k, 0, 0, 1); a.add(I.s2, -0.1 * p * k, 0, 0, 1); a.add(I.hd, -0.05 * p * k, 0, 0, 1); a.leg(1, 0, 0.1, 0, k, 0.25); a.leg(-1, 0, 0.1, 0, k, 0.25); a.oy += 0.02 * p * k; } },
  Wave: { g: 'U', fn(a, tt, k) { const e = sstep(tt / 0.3), w = S(tt * 9); a.arm(-1, -0.4, 1.9 * e, 1.4 * e + 0.3 * w * e, k, 0.0); a.add(I.ua[1], 0, 0, -0.2 * w * e * k, 1); a.add(I.hd, 0, -0.15 * e * k, 0.12 * e * k, 1); a.add(I.s2, 0, -0.08 * e * k, 0, 1); } },
  ThumbsUp: { g: 'U', fn(a, tt, k) { const e = sstep(tt / 0.3), b = S(tt * 5) * 0.04; a.arm(-1, -1.3 * e, 0.25, 1.6 * e + b, k); a.add(I.s2, 0, -0.18 * e * k, 0, 1); a.add(I.hd, 0.08 * e * k, -0.2 * e * k, 0, 1); a.add(I.fA[1], 1.3 * e, 0, 0, k); a.add(I.fB[1], 1.3 * e, 0, 0, k); a.add(I.tm[1], -0.8 * e, 0, 0, k); a.oy += 0.02 * e * k; } },
  LoseSlump: { g: 'F', om: 6, fn(a, tt, k) { const b = S(tt * 1.3) * 0.02, e = sstep(tt / 0.8); a.add(I.s1, 0.35 * e * k + b, 0, 0, 1); a.add(I.s2, 0.2 * e * k, 0, 0, 1); a.add(I.hd, 0.5 * e * k, 0, 0, 1); a.add(I.nk, 0.2 * e * k, 0, 0, 1); a.arm(1, 0.1, 0.1, 0.1, k * e); a.arm(-1, 0.1, 0.1, 0.1, k * e); a.oy += -0.15 * e * k; a.leg(1, 0.1, 0.2, 0, k * e); a.leg(-1, 0.1, 0.2, 0, k * e); a.add(I.pa[0], 0, 0, 0.1 * k, 1); a.add(I.pa[1], 0, 0, -0.1 * k, 1); } },
  Victory: { g: 'F', om: 8, fn(a, tt, k) { const e = sstep(tt / 0.6), b = S(tt * 1.8) * 0.03; a.arm(-1, -2.7 * e, 0.3, 0.2, k); a.arm(1, 0.1, 0.55, 0.9, k * e); a.add(I.ch, -0.18 * e * k, 0, 0, 1); a.add(I.s2, -0.1 * e * k, 0.1 * e * k, 0, 1); a.add(I.hd, -0.25 * e * k, 0.18 * e * k, 0, 1); a.leg(1, 0.3 * e, 0.1, 0, k, 0.15); a.leg(-1, -0.25 * e, 0.45 * e, 0, k, 0.15); a.oy += b * k; a.add(I.pe, 0, 0.1 * e * k, 0, 1); } },
  SpawnIn: { g: 'F', once: 1, dur: 0.9, om: 14, fn(a, tt, k) { const e = Math.exp(-tt * 3.5), p = sstep(tt / 0.5); a.oy += -0.6 * e * k; a.add(I.s1, 0.4 * e * k, 0, 0, 1); a.add(I.hd, 0.3 * e * k, 0, 0, 1); a.arm(1, 0.3 * e, 0.8 * e, 0.8 * e, k); a.arm(-1, 0.3 * e, 0.8 * e, 0.8 * e, k); a.leg(1, 0.3 * e, 0.8 * e, 0, k); a.leg(-1, 0.3 * e, 0.8 * e, 0, k); } },
  // ---------------- death poses (the renderer drives the motion / dissolve; these are the pose layer)
  DeathElectro: { g: 'F', om: 30, fn(a, tt, k) { const j = S(tt * 62) * 0.5 + S(tt * 37) * 0.5, e = Math.exp(-tt * 0.8); a.arm(1, -0.6 + j * 0.35 * e, 0.8 + 0.2 * j, 0.7, k); a.arm(-1, -0.6 - j * 0.35 * e, 0.8 - 0.2 * j, 0.7, k); a.add(I.s1, 0.2 + 0.15 * j * e, 0.1 * j * e, 0.12 * j * e, k); a.add(I.hd, -0.3 + 0.3 * j * e, 0.3 * j * e, 0.2 * j, k); a.leg(1, 0.25 * j * e, 0.3, 0, k, 0.2); a.leg(-1, -0.25 * j * e, 0.3, 0, k, 0.2); a.oy += 0.05 * j * e * k; } },
  DeathLaunch: { g: 'F', om: 18, fn(a, tt, k) { const e = sstep(tt / 0.2); a.add(I.pe, -0.9 * e * k, 0, 0, 1); a.add(I.s1, -0.5 * e * k, 0, 0, 1); a.add(I.hd, -0.7 * e * k, 0, 0, 1); a.arm(1, -0.5 * e + tt * 0.5, 1.5 * e, 0.3, k); a.arm(-1, -0.5 * e - tt * 0.5, 1.5 * e, 0.3, k); a.leg(1, -0.4 * e, 0.8 * e, 0.4, k); a.leg(-1, 0.3 * e, 0.4 * e, 0, k); } },
  DeathSlide: { g: 'F', om: 10, fn(a, tt, k) { const e = sstep(tt / 0.5); a.add(I.s1, -0.35 * e * k, 0, 0, 1); a.add(I.pe, -0.2 * e * k, 0, 0, 1); a.add(I.hd, 0.35 * e * k, 0, 0.1 * e * k, 1); a.arm(1, 0.5 * e, 0.5 * e, 0.2, k); a.arm(-1, 0.5 * e, 0.5 * e, 0.2, k); a.leg(1, -0.9 * e, 0.3 * e, 0.3, k); a.leg(-1, -0.4 * e, 1.0 * e, 0, k); a.oy += -1.3 * e * k; } },
  DeathShatter: { g: 'F', om: 40, fn(a, tt, k) { a.arm(1, -1.4, 0.9, 0.4, k); a.arm(-1, -1.4, 0.9, 0.4, k); a.add(I.s1, -0.15 * k, 0, 0, 1); a.add(I.hd, -0.45 * k, 0, 0, 1); a.add(I.s2, -0.1 * k, 0, 0, 1); a.leg(1, 0.1, 0.1, 0, k, 0.2); a.leg(-1, 0.1, 0.1, 0, k, 0.2); } },
  // ---------------- showcase + abilities
  Loadout: { g: 'F', fn(a, tt, k) { const b = S(tt * 1.5), hp = S(tt * 0.5); a.add(I.ch, 0.03 * b * k, 0, 0, 1); a.add(I.hd, -0.04, 0.35 * hp * k, 0, 1); a.add(I.s2, 0, 0.12 * hp * k, 0, 1); a.arm(1, 0.12, 0.3, 0.45, k); a.arm(-1, 0.05, 0.28, 0.55 + 0.1 * Math.max(0, S(tt * 0.5 + 1.5)), k); a.leg(1, 0.0, 0.05, 0, k, 0.12); a.leg(-1, -0.1, 0.12, 0, k, 0.12); a.oy += -0.03 * (0.5 + 0.5 * b) * k; a.add(I.pe, 0, 0.1 * hp * k, 0, 1); a.add(I.pa[0], 0, 0, 0.03 * b * k, 1); a.add(I.pa[1], 0, 0, -0.03 * b * k, 1); } },
  AbilityBash: { g: 'F', once: 1, dur: 0.55, om: 24, fn(a, tt, k) { const w = sstep(tt / 0.1), r = sstep((tt - 0.3) / 0.25), e = w * (1 - r); a.add(I.pe, 0.55 * e * k, 0, 0, 1); a.add(I.s1, 0.35 * e * k, 0, 0, 1); a.arm(1, -1.5, 0.35, 1.2, k * e); a.arm(-1, -1.5, 0.35, 1.2, k * e); a.leg(1, 0.9 * e, 0.3, 0.2, k); a.leg(-1, -0.5 * e, 1.0 * e, 0, k); a.oy += -0.25 * e * k; a.oz += 0.2 * e * k; a.add(I.hd, -0.3 * e * k, 0, 0, 1); } },
  AbilityPhase: { g: 'F', once: 1, dur: 0.8, om: 16, fn(a, tt, k) { const e = S(clamp(tt / 0.8, 0, 1) * PI), sh = S(tt * 50) * 0.02; a.oy += -0.35 * e * k; a.add(I.s1, 0.3 * e * k + sh, 0, 0, 1); a.arm(1, 0.3 * e, 0.9 * e, 0.7 * e, k); a.arm(-1, 0.3 * e, 0.9 * e, 0.7 * e, k); a.leg(1, 0.4 * e, 0.8 * e, 0, k, 0.1); a.leg(-1, 0.4 * e, 0.8 * e, 0, k, 0.1); a.add(I.hd, 0.2 * e * k, 0, 0, 1); } },
  AbilityPulse: { g: 'F', once: 1, dur: 0.8, om: 22, fn(a, tt, k) { const ch = sstep(tt / 0.25), sl = sstep((tt - 0.25) / 0.08), r = sstep((tt - 0.5) / 0.3); const up = ch * (1 - sl), dn = sl * (1 - r); a.arm(1, -2.6 * up + 0.5 * dn, 0.4, 0.2, k); a.arm(-1, -2.6 * up + 0.5 * dn, 0.4, 0.2, k); a.add(I.s1, -0.3 * up * k + 0.5 * dn * k, 0, 0, 1); a.add(I.hd, -0.2 * up * k + 0.3 * dn * k, 0, 0, 1); a.oy += (0.1 * up - 0.4 * dn) * k; a.leg(1, 0.4 * dn, 0.8 * dn, 0.2 * dn, k, 0.1 * dn); a.leg(-1, 0.4 * dn, 0.8 * dn, 0.2 * dn, k, 0.1 * dn); } },
  AbilityWarp: { g: 'U', once: 1, dur: 0.6, om: 22, fn(a, tt, k) { const e = Math.max(0, S(clamp(tt / 0.55, 0, 1) * PI)); a.arm(-1, -1.5 * e, 0.1, 0.05, k); a.add(I.s2, 0, -0.25 * e * k, 0, 1); a.add(I.hd, 0.05 * e * k, -0.3 * e * k, 0, 1); a.arm(1, 0.0, 0.35, 0.6, k * 0.6); a.oy += -0.05 * e * k; } },
  AbilityHack: { g: 'U', once: 1, dur: 1.1, om: 16, fn(a, tt, k) { const e = sstep(tt / 0.2) * (1 - sstep((tt - 0.9) / 0.2)), t1 = S(tt * 30), t2 = S(tt * 23 + 1); a.arm(1, -1.15 * e + 0.08 * t1 * e, 0.12, 1.2 * e + 0.15 * t1 * e, k); a.arm(-1, -1.15 * e + 0.08 * t2 * e, 0.12, 1.2 * e + 0.15 * t2 * e, k); a.add(I.fA[0], 0.4 * t1 * e, 0, 0, k); a.add(I.fA[1], 0.4 * t2 * e, 0, 0, k); a.add(I.s1, 0.18 * e * k, 0, 0, 1); a.add(I.hd, 0.3 * e * k, 0.05 * t1 * e * k, 0, 1); } },
  AbilitySlash: { g: 'F', once: 1, dur: 0.5, om: 26, fn(a, tt, k) { const w = sstep(tt / 0.08), r = sstep((tt - 0.22) / 0.25), e = w * (1 - r), an = Math.max(0, 1 - tt / 0.1) * 0.5; a.arm(-1, lerp(-1.2, 1.0, w) * (1 - r) * 1.0, 1.1 * (1 - w) * (1 - r) + 0.3, 0.2, k); a.add(I.s2, 0, lerp(0.7, -0.9, w) * (1 - r) * k, 0, 1); a.add(I.pe, 0.4 * e * k + an * k, lerp(0.3, -0.35, w) * (1 - r) * k, 0, 1); a.add(I.s1, 0.3 * e * k, 0, 0, 1); a.arm(1, 0.7 * e, 0.8, 0.5, k * 0.7); a.leg(1, 0.9 * e, 0.4 * e, 0.1, k); a.leg(-1, -0.6 * e, 0.9 * e, 0, k); a.oy += -0.2 * e * k; a.oz += 0.3 * e * k; } },
};
function hit(f, s) { // staggers: f = +1 hit from the front (rock back), -1 from behind; s = +1 from the left side (+x)
  return { g: 'F', once: 1, dur: 0.65, om: 26, fn(a, tt, k) { const e = Math.exp(-tt * 4.5) * k, o = S(tt * 11) * Math.exp(-tt * 3) * k; a.add(I.pe, -0.35 * f * e, 0, -0.3 * s * e, 1); a.add(I.s1, -0.5 * f * e, 0.2 * s * e, -0.25 * s * e, 1); a.add(I.hd, -0.5 * f * e + 0.12 * o, 0.3 * s * e, -0.3 * s * e, 1); a.arm(1, 0.6 * f * e - 0.3 * o, 0.7 * e, 0.4 * e, 1); a.arm(-1, 0.6 * f * e + 0.3 * o, 0.7 * e, 0.4 * e, 1); a.leg(1, -0.3 * f * e, 0.3 * e, 0, 1); a.leg(-1, 0.3 * f * e, 0.3 * e, 0, 1); a.oy += -0.12 * e; a.oz += -0.12 * f * e; a.ox += -0.12 * s * e; } };
}
function advance(a, run) { // foot phase locked to ground speed (stride length from leg length and swing angle)
  const th = 0.3 + 0.52 * Math.max(a.run01, run * 0.55), stride = 2 * 3.4 * a.scale * Math.sin(th);
  a.phase += (PI * a.speed / stride) * a._dt;
}
export const CLIP_NAMES = Object.keys(CLIPS);
