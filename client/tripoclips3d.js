// Procedural pose solver + clip library for the Mixamo-rigged robot (fallbacks that stand in for / sit beside the mocap clips).
//
// Authoring model: a pose is a flat parameter vector (degrees; see NAMES). The Solver turns it into local bone quaternions for ANY Mixamo-named skeleton with the T-pose rest the
// model ships with: every bone gets an absolute "world delta" relative to its rest orientation, so arms / legs are authored as directions in the chest / hips frame (no per-bone
// euler juggling) and rotations stay stable when the torso leans or twists. Clips are keyframed (Hermite through sparse keys) or generated (fn of phase), then baked ONCE into
// THREE.AnimationClips (30 fps) that the mixer plays, so crossfades, scrubbing and speed changes are handled by the same machinery as mocap clips.
//
// Conventions (character faces +Z, left = +X, up = +Y):  Lel/Lfw = arm elevation above horizontal (-90 hanging, +90 straight up) / azimuth towards the front;
// Lfl = elbow flex (forearm swings forward), Lbd = forearm bend inward; Lsw/Lab = thigh swing forward / abduction outward; Lkn = knee flex (foot goes back);
// Lfp = foot pitch in WORLD space (+ toe down: feet stay planted regardless of the leg); hips height auto-grounds the lower foot (gr = 1) unless airborne (gr = 0).
// Prefix A / G in a key means "both arms" / "both legs" (mirrored automatically); L / R address one side. hp/hyw/hr = hips pitch/yaw/roll, sp/sy/sr spine, np/ny/nr neck+head.
import * as THREE from 'three';

const D = Math.PI / 180;
const SIDE_ARM = ['el', 'fw', 'tw', 'fl', 'bd', 'wf', 'ws', 'ht', 'c1', 'c2', 'c3', 'c4', 'ct', 'sh'];
const SIDE_LEG = ['sw', 'ab', 'kn', 'fp', 'fy', 'tp'];
const GLOBAL = ['hx', 'hy', 'hz', 'hp', 'hyw', 'hr', 'sp', 'sy', 'sr', 'np', 'ny', 'nr', 'gr'];
export const NAMES = [...GLOBAL];
for (const s of ['L', 'R']) { SIDE_ARM.forEach((n) => NAMES.push(s + n)); SIDE_LEG.forEach((n) => NAMES.push(s + n)); }
export const IDX = Object.fromEntries(NAMES.map((n, i) => [n, i]));
export const NP = NAMES.length;

export const NEUTRAL = (() => {
  const p = new Float32Array(NP), set = (k, v) => { p[IDX[k]] = v; };
  set('gr', 1);
  for (const s of ['L', 'R']) { set(s + 'el', -74); set(s + 'fw', 8); set(s + 'fl', 14); set(s + 'c1', 0.28); set(s + 'c2', 0.32); set(s + 'c3', 0.36); set(s + 'c4', 0.4); set(s + 'ct', 0.2); set(s + 'ab', 2.5); set(s + 'fy', 3); }
  return p;
})();

// expand a sparse key object ({ Ael: -80, Lsw: 20, hy: 0.05 }) onto a parameter vector
export function applyKey(p, key) {
  for (const k in key) {
    if (k === 't') continue;
    const v = key[k];
    if (IDX[k] !== undefined) { p[IDX[k]] = v; continue; }
    const pre = k[0], rest = k.slice(1);
    if ((pre === 'A' || pre === 'G') && IDX['L' + rest] !== undefined) { p[IDX['L' + rest]] = v; p[IDX['R' + rest]] = v; } else console.warn('tripoclips: unknown param', k);
  }
  return p;
}

// ---------------------------------------------------------------- rig info + solver
export function buildRigInfo(scene) {
  scene.updateMatrixWorld(true);
  const bones = [];
  scene.traverse((o) => { if (o.isBone && /^mixamorig:?/.test(o.name)) { o.userData.short = o.name.replace(/^mixamorig:?/, ''); bones.push(o); } });
  const n = bones.length, short = bones.map((b) => b.userData.short), index = Object.fromEntries(short.map((s, i) => [s, i]));
  const parent = bones.map((b) => (b.parent && b.parent.isBone ? index[b.parent.userData.short] : -1));
  const rw = bones.map((b) => b.getWorldQuaternion(new THREE.Quaternion())), rwInv = rw.map((q) => q.clone().invert());
  const rl = bones.map((b) => b.quaternion.clone()), rp = bones.map((b) => b.position.clone()), wp = bones.map((b) => b.getWorldPosition(new THREE.Vector3()));
  const dirTo = (a, b) => (index[a] !== undefined && index[b] !== undefined ? wp[index[b]].clone().sub(wp[index[a]]).normalize() : new THREE.Vector3(0, -1, 0));
  const len = (a, b) => wp[index[a]].distanceTo(wp[index[b]]);
  const info = { bones, short, index, parent, n, rw, rwInv, rl, rp, wp };
  info.restDir = {};
  for (const S of ['Left', 'Right']) {
    info.restDir[S + 'Arm'] = dirTo(S + 'Arm', S + 'ForeArm'); info.restDir[S + 'ForeArm'] = dirTo(S + 'ForeArm', S + 'Hand');
    info.restDir[S + 'UpLeg'] = dirTo(S + 'UpLeg', S + 'Leg'); info.restDir[S + 'Leg'] = dirTo(S + 'Leg', S + 'Foot');
  }
  info.thigh = len('LeftUpLeg', 'LeftLeg'); info.shin = len('LeftLeg', 'LeftFoot');
  let minY = 1e9, maxY = -1e9;
  scene.traverse((o) => { if (o.isSkinnedMesh) { o.geometry.computeBoundingBox(); minY = Math.min(minY, o.geometry.boundingBox.min.y); maxY = Math.max(maxY, o.geometry.boundingBox.max.y); } });
  info.H = maxY - minY; info.floorY = minY;
  info.hipsRest = wp[index.Hips].clone();
  info.role = short.map((s) => {
    const side = s.startsWith('Left') ? 1 : s.startsWith('Right') ? -1 : 0, b = s.replace(/^(Left|Right)/, '');
    let m;
    if (b === 'Hips') return ['hips', 0, 0]; if (b === 'Spine') return ['spine', 0, 0]; if (b === 'Spine1') return ['spine', 0, 1]; if (b === 'Spine2') return ['spine', 0, 2];
    if (b === 'Neck') return ['neck', 0, 0]; if (b === 'Head') return ['head', 0, 0];
    if (b === 'Shoulder') return ['shoulder', side, 0]; if (b === 'Arm') return ['arm', side, 0]; if (b === 'ForeArm') return ['fore', side, 0]; if (b === 'Hand') return ['hand', side, 0];
    if ((m = /^Hand(Index|Middle|Ring|Pinky|Thumb)(\d)$/.exec(b))) return ['finger', side, ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb'].indexOf(m[1]) * 3 + (+m[2] - 1)];
    if (b === 'UpLeg') return ['upleg', side, 0]; if (b === 'Leg') return ['leg', side, 0]; if (b === 'Foot') return ['foot', side, 0]; if (b === 'ToeBase') return ['toe', side, 0];
    return ['none', side, 0];
  });
  return info;
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _h = new THREE.Vector3(), _ax = new THREE.Vector3();
const eul = (x, y, z, out) => out.setFromEuler(_e.set(x * D, y * D, z * D, 'YXZ'));
const SP_W = [0.35, 0.35, 0.3], FINGER_ANG = [62, 72, 52];

export class Solver {
  constructor(info) {
    this.info = info; const n = info.n, mk = () => Array.from({ length: n }, () => new THREE.Quaternion());
    this.delta = mk(); this.wq = mk(); this.local = mk(); this.hips = new THREE.Vector3();
    const v2 = () => [new THREE.Vector3(), new THREE.Vector3()];
    this.armDir = v2(); this.foreDir = v2(); this.legDir = v2(); this.shinDir = v2();
  }
  solve(P) {
    const { info, delta, wq, local } = this, g = (k) => P[IDX[k]];
    for (const si of [0, 1]) {
      const s = si === 0 ? 1 : -1, S = si === 0 ? 'L' : 'R', el = P[IDX[S + 'el']] * D, fw = P[IDX[S + 'fw']] * D, ce = Math.cos(el);
      const u = this.armDir[si].set(s * ce * Math.cos(fw), Math.sin(el), ce * Math.sin(fw)).normalize();
      _h.set(0, 0, 1); _h.addScaledVector(u, -_h.dot(u)); if (_h.lengthSq() < 1e-4) { _h.set(0, 1, 0); _h.addScaledVector(u, -u.y); } _h.normalize();
      _q.setFromAxisAngle(u, s * P[IDX[S + 'bd']] * D); _h.applyQuaternion(_q);
      const fl = P[IDX[S + 'fl']] * D; this.foreDir[si].copy(u).multiplyScalar(Math.cos(fl)).addScaledVector(_h, Math.sin(fl)).normalize();
      const sw = P[IDX[S + 'sw']] * D, ab = P[IDX[S + 'ab']] * D, kn = P[IDX[S + 'kn']] * D;
      const ld = this.legDir[si].set(0, -Math.cos(sw), Math.sin(sw)); _q.setFromAxisAngle(_ax.set(0, 0, 1), s * ab); ld.applyQuaternion(_q).normalize();
      this.shinDir[si].copy(ld).applyQuaternion(_q2.setFromAxisAngle(_ax.set(1, 0, 0), kn)).normalize();
    }
    // auto grounding: the lower foot stays on the floor
    const { thigh, shin } = info; let ext = 0;
    for (let si = 0; si < 2; si++) ext = Math.max(ext, thigh * -this.legDir[si].y + shin * -this.shinDir[si].y);
    const auto = (ext - (thigh + shin)) * g('gr');
    this.hips.set(info.hipsRest.x + g('hx') * info.H, info.hipsRest.y + auto + g('hy') * info.H, info.hipsRest.z + g('hz') * info.H);
    const iSp2 = info.index.Spine2, iHips = info.index.Hips;
    for (let i = 0; i < info.n; i++) {
      const [kind, s, sub] = info.role[i], par = info.parent[i], dq = delta[i], pd = par >= 0 ? delta[par] : null, si = s >= 0 ? 0 : 1, S = s >= 0 ? 'L' : 'R';
      switch (kind) {
        case 'hips': eul(g('hp'), g('hyw'), g('hr'), dq); break;
        case 'spine': eul(g('sp') * SP_W[sub], g('sy') * SP_W[sub], g('sr') * SP_W[sub], _q); dq.copy(pd).multiply(_q); break;
        case 'neck': eul(g('np') * 0.4, g('ny') * 0.4, g('nr') * 0.4, _q); dq.copy(pd).multiply(_q); break;
        case 'head': eul(g('np') * 0.6, g('ny') * 0.6, g('nr') * 0.6, _q); dq.copy(pd).multiply(_q); break;
        case 'shoulder': eul(0, 0, -s * P[IDX[S + 'sh']], _q); dq.copy(pd).multiply(_q); break;
        case 'arm': dq.copy(delta[iSp2]).multiply(_q.setFromAxisAngle(this.armDir[si], s * P[IDX[S + 'tw']] * D)).multiply(_q2.setFromUnitVectors(info.restDir[info.short[i]], this.armDir[si])); break;
        case 'fore': dq.copy(delta[iSp2]).multiply(_q2.setFromUnitVectors(info.restDir[info.short[i]], this.foreDir[si])); break;
        case 'hand': eul(s * P[IDX[S + 'ht']], -s * P[IDX[S + 'ws']], -s * P[IDX[S + 'wf']], _q); dq.copy(pd).multiply(_q); break;
        case 'finger': {
          const f = Math.floor(sub / 3), j = sub % 3, c = P[IDX[S + ['c1', 'c2', 'c3', 'c4', 'ct'][f]]];
          if (f === 4) eul(0, -s * c * (j === 0 ? 38 : 55), -s * c * (j === 0 ? 30 : 40), _q); else eul(0, 0, -s * c * FINGER_ANG[j], _q);
          dq.copy(pd).multiply(_q); break;
        }
        case 'upleg': dq.copy(delta[iHips]).multiply(_q2.setFromUnitVectors(info.restDir[info.short[i]], this.legDir[si])); break;
        case 'leg': dq.copy(delta[iHips]).multiply(_q2.setFromUnitVectors(info.restDir[info.short[i]], this.shinDir[si])); break;
        case 'foot': eul(P[IDX[S + 'fp']], s * P[IDX[S + 'fy']], 0, dq); break;
        case 'toe': eul(P[IDX[S + 'tp']], 0, 0, _q); dq.copy(pd).multiply(_q); break;
        default: if (pd) dq.copy(pd); else dq.identity();
      }
      wq[i].copy(dq).multiply(info.rw[i]);
      if (par >= 0) local[i].copy(wq[par]).invert().multiply(wq[i]); else local[i].copy(wq[i]);
    }
    return this;
  }
}

// ---------------------------------------------------------------- clip definitions
// def: { dur, loop, keys: [{t (0..1), ...params}] }  or  { dur, loop, gen(phase01) -> sparse params }
const TAU = Math.PI * 2, sn = Math.sin, cs = Math.cos;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const pos = (x) => Math.max(0, x);

function gait(f, o) { // locomotion cycle, phase f in [0,1): left leg at phase f, right at f + 0.5
  const k = {};
  for (const [S, off] of [['L', 0], ['R', 0.5]]) {
    const th = TAU * (f + off), c = cs(th), s = sn(th);
    k[S + 'sw'] = o.A * s * o.dir + o.fwd;
    k[S + 'kn'] = o.k0 + o.K * Math.pow(pos(c * o.dir), 1.4) + o.K2 * pos(-s * o.dir);
    k[S + 'fp'] = -o.heel * pos(s * o.dir) + o.toe * pos(-s * o.dir) + o.sw * pos(c * o.dir);
    k[S + 'ab'] = 3 + 1.5 * c * o.sway;
    k[S + 'tp'] = o.toeBend * pos(-s * o.dir);
    const as = sn(th + Math.PI); // arms swing opposite to the leg on the same side
    k[S + 'fw'] = 8 + o.armA * as * o.dir; k[S + 'el'] = o.armEl + o.armUp * pos(as * o.dir); k[S + 'fl'] = o.fl0 + o.flA * (1 + as * o.dir) * 0.5;
  }
  const th = TAU * f;
  k.hy = o.bounce * cs(2 * th) + o.hy0; k.hx = o.sway * 0.012 * sn(th); k.hyw = o.yaw * sn(th) * o.dir; k.hr = o.roll * sn(th); k.hp = o.hp;
  k.sy = -o.yaw * 1.5 * sn(th) * o.dir; k.sp = o.lean; k.sr = -o.roll * 0.8 * sn(th); k.ny = o.yaw * 0.7 * sn(th) * o.dir; k.np = -o.lean * 0.45;
  k.gr = o.air ? 1 - Math.min(1, o.air * pos(cs(2 * th))) : 1;
  return k;
}
const GAIT = {
  walk: { A: 26, fwd: 0, k0: 4, K: 38, K2: 8, heel: 14, toe: 22, sw: 6, sway: 1, toeBend: 18, armA: 24, armEl: -74, armUp: 6, fl0: 12, flA: 18, bounce: 0.006, hy0: 0, yaw: 5, roll: 2.5, hp: 0, lean: 3, air: 0, dir: 1 },
  run: { A: 46, fwd: 4, k0: 10, K: 95, K2: 20, heel: 10, toe: 30, sw: 14, sway: 1.2, toeBend: 24, armA: 44, armEl: -64, armUp: 14, fl0: 60, flA: 36, bounce: 0.02, hy0: 0.012, yaw: 9, roll: 3, hp: 0, lean: 11, air: 1, dir: 1 },
  sprint: { A: 54, fwd: 6, k0: 14, K: 110, K2: 28, heel: 6, toe: 36, sw: 20, sway: 1.2, toeBend: 30, armA: 54, armEl: -56, armUp: 18, fl0: 78, flA: 30, bounce: 0.03, hy0: 0.02, yaw: 11, roll: 3, hp: 0, lean: 20, air: 1.6, dir: 1 },
  back: { A: 30, fwd: -2, k0: 6, K: 55, K2: 10, heel: 18, toe: 14, sw: 10, sway: 1, toeBend: 12, armA: 22, armEl: -68, armUp: 6, fl0: 40, flA: 20, bounce: 0.012, hy0: 0.004, yaw: 6, roll: 2.5, hp: 0, lean: -5, air: 0.5, dir: -1 },
};
function strafe(f, side) { // side +1 = towards the character's left (+X)
  const k = {}, a = TAU * f;
  for (const [S, off] of [['L', 0], ['R', 0.5]]) {
    const th = a + off * TAU, s = sn(th), c = cs(th);
    k[S + 'ab'] = 6 + 20 * side * s + 10 * pos(side * s); k[S + 'kn'] = 8 + 30 * pos(side * c); k[S + 'sw'] = 6 * s; k[S + 'fp'] = 4 * pos(-side * s);
    k[S + 'fw'] = 12 + 10 * sn(th + 1.5); k[S + 'el'] = -64 + 8 * c; k[S + 'fl'] = 50 + 14 * s;
  }
  k.hy = 0.010 * cs(2 * a) + 0.004; k.hx = side * 0.004 * sn(a); k.hr = side * 4 * cs(a); k.sr = -side * 6 * cs(a); k.sp = 6; k.sy = side * 6; k.ny = -side * 10; k.hyw = side * 2;
  return k;
}

const K = (t, o) => ({ t, ...o });
const FIST = { Ac1: 1, Ac2: 1, Ac3: 1, Ac4: 1 };
export const DEFS = {
  // ----------------------------------------------------------------- idles
  idle_breathe: { dur: 3.4, loop: true, gen: (f) => ({ hy: -0.004 + 0.004 * sn(TAU * f), sp: 1.6 * sn(TAU * f - 0.4) - 1, np: -1 + sn(TAU * f - 0.9) * 1.2, ny: 3 * sn(TAU * f), nr: 1.5 * sn(TAU * f + 1), Ael: -74 + 1.5 * sn(TAU * f), Afl: 14 + 3 * sn(TAU * f - 0.5), hr: 0.8 * sn(TAU * f), Gkn: 1 + 1.2 * sn(TAU * f), Gsw: 0.6 * sn(TAU * f) }) },
  idle_happy: { dur: 2.4, loop: true, gen: (f) => { const b = pos(sn(TAU * f * 2 - 0.6)); return { hy: 0.012 * b - 0.004, Gkn: 6 * b + 2, Gsw: 3 * b, Gfp: -2 * b, sp: -1 + 2 * b, np: -3 * b, nr: 6 * sn(TAU * f), ny: 8 * sn(TAU * f + 1), hr: 4 * sn(TAU * f), hx: 0.01 * sn(TAU * f), Ael: -66 + 6 * b, Afl: 24 + 8 * b, Afw: 12 + 6 * sn(TAU * f * 2) }; } },
  idle_look: { dur: 6, loop: true, keys: [K(0, { ny: 0 }), K(0.15, { ny: 0 }), K(0.3, { ny: 38, np: -4, nr: -4, sy: 6 }), K(0.5, { ny: 38, np: -4, nr: -4, sy: 6 }), K(0.62, { ny: -34, np: -2, nr: 4, sy: -6 }), K(0.82, { ny: -34, np: -2, nr: 4, sy: -6 }), K(0.92, { ny: 0 }), K(1, { ny: 0 })] },
  idle_weight: { dur: 4.4, loop: true, gen: (f) => { const a = sn(TAU * f); return { hx: 0.022 * a, hr: 4 * a, sr: -3 * a, nr: 2.5 * a, hy: -0.005, Lab: 2.5 + 6 * pos(a), Rab: 2.5 + 6 * pos(-a), Lkn: 2 + 10 * pos(-a), Rkn: 2 + 10 * pos(a), sp: -1, Ael: -72, Afl: 16 + 6 * sn(TAU * f * 2) }; } },
  crouch_idle: { dur: 3, loop: true, gen: (f) => ({ Gsw: -48, Gkn: 96, Gfp: 8, Gab: 14, hp: 6, sp: 22, np: -12, Ael: -50, Afw: 40, Afl: 52, hy: -0.004 + 0.004 * sn(TAU * f), sy: 2 * sn(TAU * f) }) },
  // ----------------------------------------------------------------- locomotion (cyclic, sharing a phase)
  walk: { dur: 1.0, loop: true, gen: (f) => gait(f, GAIT.walk) },
  jog: { dur: 0.8, loop: true, gen: (f) => { const a = GAIT.walk, b = GAIT.run, o = {}; for (const k in a) o[k] = (a[k] + b[k]) / 2; return gait(f, o); } },
  run: { dur: 0.66, loop: true, gen: (f) => gait(f, GAIT.run) },
  run_fast: { dur: 0.52, loop: true, gen: (f) => gait(f, GAIT.sprint) },
  run_back: { dur: 0.8, loop: true, gen: (f) => gait(f, GAIT.back) },
  strafe_left: { dur: 0.72, loop: true, gen: (f) => strafe(f, 1) },
  strafe_right: { dur: 0.72, loop: true, gen: (f) => strafe(f, -1) },
  turn_left: { dur: 0.7, loop: true, gen: (f) => { const a = TAU * f; return { Lsw: 14 * sn(a), Rsw: -14 * sn(a), Lkn: 8 + 22 * pos(cs(a)), Rkn: 8 + 22 * pos(-cs(a)), hyw: 14 * sn(a), sy: -8 * sn(a), ny: 12, hr: 3 * sn(a), hy: 0.004, Afw: 14 * sn(a), Ael: -70 }; } },
  turn_right: { dur: 0.7, loop: true, gen: (f) => { const a = TAU * f; return { Lsw: 14 * sn(a), Rsw: -14 * sn(a), Lkn: 8 + 22 * pos(cs(a)), Rkn: 8 + 22 * pos(-cs(a)), hyw: -14 * sn(a), sy: 8 * sn(a), ny: -12, hr: -3 * sn(a), hy: 0.004, Afw: 14 * sn(a), Ael: -70 }; } },
  skid: { dur: 0.7, loop: false, keys: [K(0, { sp: 6 }), K(0.15, { sp: -16, hp: -10, Gsw: 18, Gkn: 12, Gfp: -14, Lab: 18, Rab: 18, Ael: -38, Afw: 24, Afl: 34, np: 8, hy: -0.01 }), K(0.6, { sp: -12, hp: -8, Gsw: 14, Gkn: 10, Gfp: -10, Gab: 14, Ael: -42, Afw: 22, Afl: 30, np: 6 }), K(1, { sp: 0 })] },
  // ----------------------------------------------------------------- air / movement abilities
  jump: { dur: 0.95, loop: false, keys: [K(0, {}), K(0.2, { hy: -0.07, Gsw: -40, Gkn: 80, Gfp: 12, sp: 20, np: -12, Ael: -20, Afw: -40, Afl: 20 }), K(0.38, { gr: 0, hy: 0.14, Gsw: -8, Gkn: 20, Gfp: 28, sp: -4, Ael: 70, Afw: 10, Afl: 10, np: -8 }), K(0.7, { gr: 0, hy: 0.16, Lsw: -34, Rsw: -20, Gkn: 70, Gfp: 18, Ael: 40, Afw: 10, Afl: 30, sp: 4 }), K(1, { gr: 0, hy: 0.1, Lsw: -10, Rsw: -4, Gkn: 20, Gfp: 22, Ael: 20, Afl: 20 })] },
  jump_run: { dur: 0.8, loop: false, keys: [K(0, { Lsw: 40, Rsw: -30, Lkn: 20, Rkn: 70, sp: 14, Ael: -50, Afl: 60 }), K(0.3, { gr: 0, hy: 0.12, Lsw: 56, Rsw: -42, Lkn: 28, Rkn: 100, Lfp: 10, Rfp: 22, sp: 16, Lel: 30, Rel: -20, Afl: 40, Lfw: -30, Rfw: 50 }), K(0.7, { gr: 0, hy: 0.13, Lsw: 18, Rsw: -26, Lkn: 40, Rkn: 70, sp: 12, Lel: 10, Rel: 20, Afl: 50 }), K(1, { gr: 0, hy: 0.06, Lsw: 36, Rsw: -20, Lkn: 30, Rkn: 40, sp: 12, Ael: -20, Afl: 40 })] },
  land: { dur: 0.55, loop: false, keys: [K(0, { gr: 0, hy: 0.06, Gkn: 12, Gfp: 18 }), K(0.22, { Gsw: -50, Gkn: 100, Gfp: 14, Gab: 12, sp: 28, np: -16, hp: 8, Ael: -48, Afw: 30, Afl: 34 }), K(0.6, { Gsw: -14, Gkn: 30, sp: 8, np: -4 }), K(1, {})] },
  hover: { dur: 1.8, loop: true, gen: (f) => { const a = TAU * f, w = sn(a); return { gr: 0, hy: 0.1 + 0.012 * w, Lsw: -16 + 10 * sn(a + 0.6), Rsw: -10 + 10 * sn(a + 2.4), Gkn: 34 + 8 * sn(a + 1.2), Gfp: 28, Gab: 8, sp: 8 + 2 * w, np: -6, nr: 3 * sn(a + 1), Ael: -52 + 5 * w, Afw: 14, Afl: 30, hr: 2 * sn(a + 0.3) }; } },
  dash: { dur: 0.5, loop: true, keys: [K(0, { hp: 38, sp: 14, np: -34, gr: 0, hy: -0.1, Lsw: -58, Rsw: -42, Lkn: 78, Rkn: 96, Gfp: 36, Lel: -28, Rel: -28, Afw: -62, Afl: 24 }), K(0.5, { hp: 40, sp: 14, np: -36, gr: 0, hy: -0.09, Lsw: -64, Rsw: -48, Lkn: 84, Rkn: 100, Gfp: 36, Lel: -30, Rel: -30, Afw: -66, Afl: 24 }), K(1, { hp: 38, sp: 14, np: -34, gr: 0, hy: -0.1, Lsw: -58, Rsw: -42, Lkn: 78, Rkn: 96, Gfp: 36, Lel: -28, Rel: -28, Afw: -62, Afl: 24 })] },
  roll: { dur: 0.8, loop: false, keys: [K(0, {}), K(0.15, { hp: 30, sp: 40, np: -10, gr: 0, hy: -0.06, Gsw: -60, Gkn: 110, Ael: -20, Afw: 60, Afl: 80 }), K(0.5, { hp: 200, sp: 40, np: -10, gr: 0, hy: 0.04, Gsw: -80, Gkn: 125, Ael: -10, Afw: 70, Afl: 90 }), K(0.82, { hp: 340, sp: 30, gr: 0, hy: -0.04, Gsw: -50, Gkn: 100, Ael: -30, Afw: 40, Afl: 50 }), K(1, { hp: 360, sp: 6 })] },
  // ----------------------------------------------------------------- combat
  throw_wind: { dur: 0.5, loop: false, keys: [K(0, {}), K(1, { Rel: 55, Rfw: -50, Rfl: 75, Rbd: 10, sy: 38, sp: -6, sr: 6, ny: -24, hyw: 8, Lel: 8, Lfw: 55, Lfl: 20, Lsw: 8, Rsw: -8, Gkn: 12, hy: -0.012 })] },
  throw_release: { dur: 0.6, loop: false, keys: [K(0, { Rel: 55, Rfw: -50, Rfl: 75, Rbd: 10, sy: 38, sp: -6, sr: 6, ny: -24, hyw: 8, Lel: 8, Lfw: 55, Lfl: 20, Lsw: 8, Rsw: -8, Gkn: 12, hy: -0.012 }), K(0.3, { Rel: 20, Rfw: 100, Rfl: 8, sy: -26, sp: 12, ny: 14, hyw: -10, Lel: -30, Lfw: -20, Lfl: 60, Lsw: -10, Rsw: 12, Gkn: 6, hy: 0.0 }), K(0.62, { Rel: -20, Rfw: 80, Rfl: 22, sy: -14, sp: 8, ny: 8, Lel: -50, Lfl: 40 }), K(1, {})] },
  throw_soft: { dur: 0.6, loop: false, keys: [K(0, {}), K(0.3, { Rel: 36, Rfw: -10, Rfl: 80, sy: 14, ny: -8 }), K(0.55, { Rel: 8, Rfw: 80, Rfl: 18, sy: -12, sp: 6, ny: 8, Lel: -50, Lfl: 40 }), K(1, {})] },
  throw_hard: { dur: 0.75, loop: false, keys: [K(0, {}), K(0.3, { Rel: 55, Rfw: -50, Rfl: 75, Rbd: 10, sy: 38, sp: -6, sr: 6, ny: -24, hyw: 8, Lel: 8, Lfw: 55, Lfl: 20, Gkn: 12, hy: -0.012 }), K(0.5, { Rel: 20, Rfw: 100, Rfl: 8, sy: -28, sp: 14, ny: 14, hyw: -10, Lel: -30, Lfw: -20, Lfl: 60, Lsw: -12, Rsw: 14, Lkn: 16, hy: 0.0 }), K(0.75, { Rel: -10, Rfw: 80, Rfl: 20, sy: -16, sp: 8, ny: 8 }), K(1, {})] },
  catch: { dur: 0.7, loop: false, keys: [K(0, {}), K(0.25, { Ael: 16, Afw: 70, Afl: 24, sp: 4, np: -4, Gkn: 14 }), K(0.45, { Ael: -8, Afw: 56, Afl: 54, Lbd: 40, Rbd: 40, sp: 8, np: 4, Gkn: 20, hy: -0.01 }), K(1, { Ael: -52, Afw: 30, Afl: 40 })] },
  hold_carry: { dur: 1.6, loop: true, gen: (f) => ({ Ael: -26 + 1.5 * sn(TAU * f), Afw: 56, Afl: 76, Lbd: 30, Rbd: 30, sp: 4, np: -3, hy: -0.003 + 0.003 * sn(TAU * f), Ac1: 0.7, Ac2: 0.7, Ac3: 0.7, Ac4: 0.7 }) },
  punch: { dur: 0.6, loop: false, keys: [K(0, {}), K(0.25, { Rel: 22, Rfw: -30, Rfl: 100, sy: 30, sp: 4, Lel: -20, Lfw: 40, Lfl: 70, Rsw: -14, Lsw: 12, Gkn: 20, hy: -0.02, ny: -16, Rc1: 1, Rc2: 1, Rc3: 1, Rc4: 1, Rct: 0.6 }), K(0.45, { Rel: 4, Rfw: 90, Rfl: 4, sy: -30, sp: 12, Lel: -30, Lfw: -10, Lfl: 90, Lsw: -16, Rsw: 14, Lkn: 28, hy: 0.01, ny: 20, Rc1: 1, Rc2: 1, Rc3: 1, Rc4: 1, Rct: 0.6 }), K(1, {})] },
  bash: { dur: 0.8, loop: false, keys: [K(0, {}), K(0.3, { hp: -6, sp: -14, Ael: 80, Afw: 50, Afl: 20, Gsw: -30, Gkn: 50, hy: -0.04, np: 10 }), K(0.5, { hp: 30, sp: 26, np: -20, Ael: -10, Afw: 90, Afl: 6, Lsw: 36, Rsw: -42, Lkn: 20, Rkn: 70, hy: -0.03, Lfp: -10 }), K(1, {})] },
  stun_swing: { dur: 0.95, loop: false, keys: [K(0, {}), K(0.35, { Lel: 40, Lfw: -30, Lfl: 90, Rel: -10, Rfw: 20, Rfl: 30, sy: 24, sp: -8, ny: -14, Rsw: -6, Gkn: 10, hy: -0.01, Lc1: 1, Lc2: 1, Lc3: 1, Lc4: 1 }), K(0.52, { Lel: 6, Lfw: 98, Lfl: 6, sy: -30, sp: 20, ny: 16, Lsw: 18, Rsw: -12, Lkn: 28, hy: -0.02, Lc1: 1, Lc2: 1, Lc3: 1, Lc4: 1 }), K(0.8, { Lel: -10, Lfw: 80, Lfl: 16, sy: -14, sp: 10, ny: 8 }), K(1, {})] },
  kick: { dur: 0.7, loop: false, keys: [K(0, {}), K(0.3, { Rsw: -46, Rkn: 104, Rfp: 40, Lsw: 6, Lkn: 8, sp: -8, hr: -3, Ael: -52, Afw: 40, Afl: 50 }), K(0.5, { Rsw: 74, Rkn: 8, Rfp: -20, sp: 16, hp: 6, Lkn: 14, Lel: -20, Rel: 40, Lfw: -10, Rfw: 40, Afl: 40, np: -4 }), K(1, {})] },
  guard: { dur: 1.2, loop: true, gen: (f) => ({ Ael: 44, Afw: 74, Afl: 98, Lbd: 40, Rbd: 40, sp: 10, np: 6, hy: -0.016 + 0.004 * sn(TAU * f), Gsw: -18, Gkn: 36, Gfp: 8, Gab: 10, ...FIST, ny: 2 * sn(TAU * f) }) },
  hit_light: { dur: 0.55, loop: false, keys: [K(0, {}), K(0.18, { sp: -14, hp: -6, np: 14, Ael: -40, Afw: 20, Afl: 30, hy: -0.01, Gkn: 12 }), K(0.5, { sp: 3, np: -2 }), K(1, {})] },
  hit_heavy: { dur: 0.95, loop: false, keys: [K(0, {}), K(0.15, { sp: -26, hp: -14, np: 22, hr: 6, Ael: -16, Afw: 6, Afl: 40, Gsw: 12, Gkn: 20, Gfp: -10, hy: -0.02, hz: -0.04 }), K(0.5, { sp: 14, hp: 8, np: -10, Ael: -60, Afl: 26, Gkn: 40, hy: -0.04, hz: -0.02 }), K(1, {})] },
  stagger: { dur: 1.3, loop: false, gen: (f) => { const a = TAU * f * 1.5, e = Math.sin(Math.PI * f); return { sp: -10 * e + 8 * sn(a) * e, sr: 12 * sn(a) * e, hr: 8 * sn(a + 1) * e, np: 10 * e, nr: -10 * sn(a) * e, Lsw: -14 * sn(a) * e, Rsw: 14 * sn(a) * e, Lkn: 8 + 20 * pos(sn(a)) * e, Rkn: 8 + 20 * pos(-sn(a)) * e, Lab: 12 * e, Rab: 12 * e, Ael: -40 + 20 * sn(a) * e, Afw: 24 * e, Afl: 30, hx: 0.02 * sn(a) * e, hy: -0.01 * e }; } },
  dizzy: { dur: 2.0, loop: true, gen: (f) => { const a = TAU * f; return { np: 8 + 6 * sn(a), nr: 14 * sn(a + 1.5), ny: 20 * sn(a), sr: 7 * sn(a + 0.6), sp: 6, hr: 5 * sn(a + 0.2), hx: 0.014 * sn(a), hy: -0.006, Gkn: 7, Gab: 7, Ael: -64 + 10 * sn(a * 2), Afw: 14 + 10 * sn(a + 1), Afl: 24 }; } },
  // ----------------------------------------------------------------- deaths (poses the renderer's physics / dissolve rides on)
  death_back: { dur: 1.5, loop: false, keys: [K(0, {}), K(0.25, { hp: -26, sp: -18, np: 24, gr: 0, hy: -0.03, Ael: 20, Afw: 30, Afl: 20, Lsw: 18, Rsw: 10, Lkn: 14 }), K(0.6, { hp: -86, sp: -6, np: 20, gr: 0, hy: -0.24, Ael: 46, Afw: 10, Afl: 18, Lsw: 4, Rsw: 14, Lkn: 30, Rkn: 20, Gfp: -12 }), K(1, { hp: -90, sp: -4, np: 12, gr: 0, hy: -0.26, Ael: 30, Afw: 24, Afl: 20, Lsw: 8, Rsw: 4, Lkn: 40, Rkn: 24, Gfp: -14 })] },
  death_forward: { dur: 1.5, loop: false, keys: [K(0, {}), K(0.25, { hp: 24, sp: 20, np: -10, gr: 0, hy: -0.03, Ael: 30, Afw: -20, Afl: 20 }), K(0.6, { hp: 84, sp: 8, np: -18, gr: 0, hy: -0.22, Ael: 60, Afw: 36, Afl: 24, Gkn: 30 }), K(1, { hp: 90, sp: 4, np: -22, gr: 0, hy: -0.25, Ael: 40, Afw: 40, Afl: 20, Gkn: 26 })] },
  electrocute: { dur: 0.3, loop: true, gen: (f) => { const j = (n, s) => sn(TAU * (f * n) + s); return { sp: 4 * j(3, 0), sr: 6 * j(2, 1), hr: 5 * j(4, 2), np: 8 * j(3, 3), nr: 10 * j(2, 4), ny: 8 * j(1, 5), Ael: -10 + 18 * j(2, 0), Afw: 24 * j(3, 1), Afl: 50 + 30 * j(2, 2), Gsw: 10 * j(3, 3), Gkn: 20 + 14 * j(2, 1), Gab: 14, hy: 0.02 * j(4, 0) + 0.01, ...FIST }; } },
  // ----------------------------------------------------------------- social
  celebrate_fist: { dur: 1.2, loop: true, gen: (f) => { const a = TAU * f, p = pos(sn(a)); return { Rel: 50 + 36 * p, Rfw: 30, Rfl: 110 - 80 * p, Rbd: 10, Lel: -62, Lfw: 20, Lfl: 40, Rc1: 1, Rc2: 1, Rc3: 1, Rc4: 1, Rct: 0.5, hy: 0.01 * p - 0.01 * (1 - p), Gkn: 6 + 8 * (1 - p), sp: -6 * p + 4, np: -10 * p, nr: -6 * sn(a), sr: 4 * sn(a), hr: 2 * sn(a) }; } },
  celebrate_jump: { dur: 1.1, loop: true, gen: (f) => { const a = TAU * f, j = pos(sn(a)), c = 1 - j; return { gr: j > 0.05 ? 0 : 1, hy: 0.13 * Math.pow(j, 0.8) - 0.01, Gsw: -10 * j - 36 * c * (1 - j), Gkn: 18 * j + 70 * c * c, Gfp: 22 * j, Gab: 6 + 8 * j, Ael: 40 + 40 * j - 50 * c, Afw: 12, Afl: 10 + 30 * c, sp: -4 * j + 12 * c, np: -10 * j, nr: 5 * sn(a * 2) }; } },
  dance_a: { dur: 2.0, loop: true, gen: (f) => { const a = TAU * f * 2, s = sn(a), sd = sn(a / 2); return { hx: 0.03 * sd, hr: 7 * sd, hy: 0.012 * cs(a * 2) - 0.012, sr: -8 * sd, nr: 9 * sd, ny: 6 * s, Lsw: 8 * sd, Rsw: -8 * sd, Lab: 10 + 8 * pos(sd), Rab: 10 + 8 * pos(-sd), Lkn: 18 + 20 * pos(-sd), Rkn: 18 + 20 * pos(sd), Lel: 8 + 55 * pos(s), Rel: 8 + 55 * pos(-s), Afw: 22, Lfl: 50 + 30 * sn(a + 1), Rfl: 50 + 30 * sn(a + 4), sp: 6 }; } },
  dance_b: { dur: 2.4, loop: true, gen: (f) => { const a = TAU * f * 2, s = sn(a), t = sn(a / 2); return { hr: 12 * s, hy: -0.016 + 0.014 * cs(a * 2), hyw: 18 * sn(a / 2 + 1), sy: -14 * sn(a / 2 + 1), sr: -10 * s, ny: 14 * sn(a / 2 + 1), nr: 10 * s, Lkn: 30 + 22 * pos(s), Rkn: 30 + 22 * pos(-s), Gsw: -20, Gab: 14, Lel: -10 + 60 * s, Rel: -10 - 60 * s, Lfw: 40 + 40 * t, Rfw: 40 - 40 * t, Afl: 50, sp: 14 }; } },
  dance_c: { dur: 2.8, loop: true, gen: (f) => { const a = TAU * f * 2, s = sn(a), t = sn(a / 2); return { hy: 0.014 * Math.abs(s) - 0.01, Gkn: 12 + 18 * (1 - Math.abs(s)), Gsw: -6, hx: 0.018 * t, hr: 5 * t, sr: 6 * t, nr: -9 * t, Lel: 70 + 26 * s, Rel: 70 - 26 * s, Lfw: 6 + 20 * s, Rfw: 6 - 20 * s, Lfl: 20 + 34 * sn(a * 2), Rfl: 20 + 34 * sn(a * 2 + 3), np: -4 * Math.abs(s), ny: 12 * t, sp: -4 }; } },
  wave: { dur: 1.7, loop: true, gen: (f) => { const a = TAU * f * 2.2; return { Rel: 64, Rfw: 22, Rfl: 44 + 40 * sn(a), Rbd: -20 + 12 * sn(a + 1.6), Rws: 14 * sn(a), Lel: -70, Lfl: 12, sy: -4, nr: 6, ny: -6, np: -3, Rc1: 0, Rc2: 0, Rc3: 0, Rc4: 0, Rct: 0, hy: -0.004, sr: 2 }; } },
  thumbs_up: { dur: 1.4, loop: true, gen: (f) => { const n = sn(TAU * f * 2); return { Rel: -6, Rfw: 64, Rfl: 70, Rbd: 22, Rc1: 1, Rc2: 1, Rc3: 1, Rc4: 1, Rct: 0, Rht: 90, Lel: -70, np: 6 + 6 * n, hy: -0.004 + 0.003 * n, sp: 4, ny: 6, nr: -4 }; } },
  point: { dur: 1.2, loop: true, gen: (f) => ({ Rel: 10, Rfw: 84, Rfl: 4, Rc1: 0, Rc2: 1, Rc3: 1, Rc4: 1, Rct: 0.8, Lel: -66, Lfl: 20, sy: -8, ny: 10, sp: 6, hy: -0.004 + 0.002 * sn(TAU * f), Lsw: 8, Rsw: -6, Gkn: 6 }) },
  aim: { dur: 1.4, loop: true, gen: (f) => ({ Rel: 14, Rfw: 88, Rfl: 8, Lel: 16, Lfw: 72, Lfl: 34, Lbd: 30, Lc1: 0.8, Lc2: 0.8, Lc3: 0.8, Lc4: 0.8, Rc2: 1, Rc3: 1, Rc4: 1, Rc1: 0.2, sp: 6, np: -2, ny: 6, sy: -6, Lsw: 14, Rsw: -10, Lkn: 8, Rkn: 8, hy: -0.014 + 0.002 * sn(TAU * f) }) },
  flex: { dur: 1.6, loop: true, gen: (f) => { const p = 0.5 + 0.5 * sn(TAU * f - 1.2); return { Ael: 54 + 6 * p, Afw: 6, Afl: 110 + 10 * p, Lbd: 10, Rbd: 10, ...FIST, Act: 0.6, sp: -8, np: -6 + 4 * p, Gab: 14, Gkn: 10 + 6 * p, hy: -0.01 - 0.006 * p, nr: 4 * sn(TAU * f) }; } },
  clap: { dur: 0.7, loop: true, gen: (f) => { const c = pos(sn(TAU * f)); return { Ael: -2, Afw: 64 + 8 * c, Afl: 54 - 10 * c, Lbd: 38 + 34 * c, Rbd: 38 + 34 * c, Aws: 10 * c, sp: 6, np: -2, hy: 0.006 * c - 0.004, Gkn: 6 }; } },
  defeated: { dur: 3.6, loop: true, gen: (f) => { const a = TAU * f; return { sp: 22 + 2 * sn(a), hp: 4, np: 28, nr: 5 * sn(a * 0.5), ny: 10 * sn(a * 0.5), hy: -0.03 + 0.004 * sn(a), Gkn: 14, Gsw: -4, Gab: 5, Ael: -88, Afw: -4, Afl: 4, Ac1: 0.1, Ac2: 0.1, Ac3: 0.1, Ac4: 0.1 }; } },
  victory_idle: { dur: 3.2, loop: true, gen: (f) => { const a = TAU * f; return { Ael: -32, Afw: 26, Afl: 112, Lbd: -30, Rbd: -30, sp: -9 + sn(a), np: -10, hy: -0.002 + 0.004 * sn(a), Gab: 12, Gkn: 3, hr: 2 * sn(a), nr: 6 * sn(a * 0.5), ny: 8 * sn(a * 0.5), Ac1: 0.6, Ac2: 0.6, Ac3: 0.6, Ac4: 0.6 }; } },
  taunt: { dur: 1.5, loop: true, gen: (f) => { const a = TAU * f * 2, b = pos(sn(a)); return { Rel: -10, Rfw: 70, Rfl: 40 + 30 * b, Rc1: 0.2 + 0.8 * b, Rc2: 0.2 + 0.8 * b, Rc3: 0.2 + 0.8 * b, Rc4: 0.2 + 0.8 * b, Rwf: -30 * b, Lel: -20, Lfw: 40, Lfl: 100, Lbd: -20, sp: -2 - 4 * b, np: -2 + 8 * b, hr: 5 * sn(a / 2), sr: 4 * sn(a / 2), Lsw: 10, Rsw: -4, Gab: 12, hy: -0.006 }; } },
  spawn: { dur: 1.3, loop: false, keys: [K(0, { Gsw: -62, Gkn: 128, Gfp: 12, hp: 10, sp: 40, np: -26, Ael: -40, Afw: -40, Afl: 120, Lbd: 40, Rbd: 40, hy: -0.04 }), K(0.35, { Gsw: -62, Gkn: 128, Gfp: 12, hp: 10, sp: 40, np: -26, Ael: -40, Afw: -40, Afl: 120, Lbd: 40, Rbd: 40, hy: -0.04 }), K(0.62, { Gsw: -14, Gkn: 20, sp: -10, np: -6, Ael: 36, Afw: 14, Afl: 10, Gab: 16, hy: 0 }), K(0.85, { Gsw: -4, Gkn: 10, sp: -4, np: 0, Ael: 12, Afw: 14, Afl: 12 }), K(1, {})] },
  // ----------------------------------------------------------------- ability poses
  phase: { dur: 1.6, loop: true, gen: (f) => ({ Gsw: -34, Gkn: 70, Gfp: 8, Gab: 12, hp: 6, sp: 24, np: -14, Ael: -20, Afw: 70, Afl: 90, Lbd: 54, Rbd: 54, hy: -0.004 + 0.004 * sn(TAU * f), sy: 4 * sn(TAU * f), ny: -4 * sn(TAU * f) }) },
  slam: { dur: 0.95, loop: false, keys: [K(0, {}), K(0.35, { Ael: 80, Afw: 70, Afl: 40, Lbd: 40, Rbd: 40, sp: -16, np: 12, Gkn: 24, hy: -0.02, hp: -4 }), K(0.5, { Ael: -30, Afw: 80, Afl: 12, Lbd: 30, Rbd: 30, sp: 30, np: -22, Gsw: -26, Gkn: 60, hy: -0.06, hp: 6 }), K(0.78, { Ael: -32, Afw: 80, Afl: 14, sp: 26, np: -20, Gsw: -24, Gkn: 56, hy: -0.055 }), K(1, {})] },
  type: { dur: 0.8, loop: true, gen: (f) => { const a = TAU * f * 3; return { Ael: -22, Afw: 64, Afl: 82, Lbd: 38, Rbd: 38, Lwf: 14 * sn(a), Rwf: 14 * sn(a + 3.1), Lc1: 0.5 + 0.4 * sn(a), Lc2: 0.5 + 0.4 * sn(a + 1.6), Lc3: 0.5 + 0.4 * sn(a + 3), Lc4: 0.5 + 0.4 * sn(a + 4.5), Rc1: 0.5 + 0.4 * sn(a + 2), Rc2: 0.5 + 0.4 * sn(a + 3.6), Rc3: 0.5 + 0.4 * sn(a + 5), Rc4: 0.5 + 0.4 * sn(a + 0.5), sp: 14, np: 14, hy: -0.01, Gkn: 12 }; } },
  slash: { dur: 0.75, loop: false, keys: [K(0, {}), K(0.25, { Rel: 70, Rfw: -30, Rfl: 70, sy: 32, sp: -6, ny: -18, Gsw: -10, Gkn: 20, hy: -0.014, Rc1: 1, Rc2: 1, Rc3: 1, Rc4: 1 }), K(0.5, { Rel: -26, Rfw: 100, Rfl: 8, sy: -34, sp: 20, ny: 20, Lsw: 22, Rsw: -14, Lkn: 30, hy: -0.026, Lel: -20, Lfw: 10, Rc1: 1, Rc2: 1, Rc3: 1, Rc4: 1 }), K(0.78, { Rel: -34, Rfw: 100, Rfl: 12, sy: -26, sp: 14, ny: 14, Lkn: 22 }), K(1, {})] },
};

// ---------------------------------------------------------------- sampling / baking
function sampleKeys(def, f, out) {
  const keys = def.keys, n = keys.length; let i = 0;
  while (i < n - 2 && f > keys[i + 1].t) i++;
  const k0 = keys[i], k1 = keys[Math.min(n - 1, i + 1)], span = Math.max(1e-5, k1.t - k0.t), u = clamp01((f - k0.t) / span);
  const P0 = k0._p, P1 = k1._p, Pm = i > 0 ? keys[i - 1]._p : P0, Pn = i + 2 < n ? keys[i + 2]._p : P1;
  const tm = i > 0 ? keys[i - 1].t : k0.t, tn = i + 2 < n ? keys[i + 2].t : k1.t;
  const u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  for (let p = 0; p < NP; p++) {
    let m0 = ((P1[p] - Pm[p]) / Math.max(1e-5, k1.t - tm)) * span, m1 = ((Pn[p] - P0[p]) / Math.max(1e-5, tn - k0.t)) * span;
    if (i === 0) m0 = 0; if (i + 2 >= n) m1 = 0; // ease in / out at the ends of the clip
    out[p] = h00 * P0[p] + h10 * m0 + h01 * P1[p] + h11 * m1;
  }
}
export function sampleDef(def, f, out) {
  if (def.keys) {
    if (!def.keys[0]._p) for (const k of def.keys) k._p = applyKey(NEUTRAL.slice(), k);
    sampleKeys(def, f, out);
  } else { out.set(NEUTRAL); applyKey(out, def.gen(f)); }
  return out;
}

const FPS = 30;
export function bakeClip(info, solver, name, def) {
  const nF = Math.max(2, Math.round(def.dur * FPS) + 1), P = new Float32Array(NP); // loops end on a copy of their first frame so the mixer wraps without a hold
  const times = new Float32Array(nF), qv = info.bones.map(() => new Float32Array(nF * 4)), hv = new Float32Array(nF * 3), prev = info.bones.map(() => new THREE.Quaternion(0, 0, 0, 1));
  for (let k = 0; k < nF; k++) {
    const f = k / (nF - 1); times[k] = f * def.dur;
    sampleDef(def, f, P); solver.solve(P);
    for (let b = 0; b < info.n; b++) {
      const q = solver.local[b]; if (k > 0 && q.dot(prev[b]) < 0) { q.x *= -1; q.y *= -1; q.z *= -1; q.w *= -1; } prev[b].copy(q);
      qv[b][k * 4] = q.x; qv[b][k * 4 + 1] = q.y; qv[b][k * 4 + 2] = q.z; qv[b][k * 4 + 3] = q.w;
    }
    hv[k * 3] = solver.hips.x; hv[k * 3 + 1] = solver.hips.y; hv[k * 3 + 2] = solver.hips.z;
  }
  const tracks = [];
  for (let b = 0; b < info.n; b++) tracks.push(new THREE.QuaternionKeyframeTrack(`${info.bones[b].name}.quaternion`, times, qv[b]));
  tracks.push(new THREE.VectorKeyframeTrack(`${info.bones[info.index.Hips].name}.position`, times, hv));
  const clip = new THREE.AnimationClip(name, def.dur, tracks); clip.userData = { loop: def.loop, procedural: true };
  return clip;
}
