// Pure zero-DOM authoritative simulation engine for Laser League Disc Arena.
// Runs identically in Node.js (serve.mjs dedicated server + Monte Carlo lab) and in the browser (Solo, Training, Home Demo, Client Prediction).
import { randTrail, randStun, randCharm, trailOk, stunOk, charmOk } from './cosmetics.js';

const NM = { '08': 'Nest', '09': 'Nest', 14: 'Pac-Man', 15: 'Pac-Man', 16: 'Pac-Man', 17: 'Pac-Man', 25: 'Station', 37: 'Satellite', 38: 'Double Diamonds', 39: 'Double Diamonds', 20: 'Bow-Tie', 23: 'Bow-Tie', '04': 'Boot', '05': 'Boot', '01': 'Shoulder', '02': 'Shoulder', 21: 'Cloud', 22: 'Cloud' };
const nameOf = (id) => NM[id.slice(1)] || '';

// ---------------------------------------------------------------- geometry helpers
const segPt = (px, py, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy; let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; return [ax + dx * t, ay + dy * t]; };
const inPoly = (px, py, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c; } return c; };
const nearest = (poly, px, py) => { let best = 1e18, bx = 0, by = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [cx, cy] = segPt(px, py, poly[j][0], poly[j][1], poly[i][0], poly[i][1]), d = (px - cx) ** 2 + (py - cy) ** 2; if (d < best) { best = d; bx = cx; by = cy; } } return [Math.sqrt(best), bx, by]; };
const norm = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l, l]; };
const hitSolid = (poly, px, py, r) => { const [d, cx, cy] = nearest(poly, px, py); if (inPoly(px, py, poly)) { const [nx, ny] = norm(cx - px, cy - py); return [nx, ny, d + r]; } if (d < r) { const [nx, ny] = norm(px - cx, py - cy); return [nx, ny, r - d]; } return null; };
const hitContainer = (poly, px, py, r) => { const [d, cx, cy] = nearest(poly, px, py); if (inPoly(px, py, poly)) { if (d >= r) return null; const [nx, ny] = norm(px - cx, py - cy); return [nx, ny, r - d]; } const [nx, ny] = norm(cx - px, cy - py); return [nx, ny, d + r]; };
const bbox = (poly) => { const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const segX = (ax, ay, bx, by, cx, cy, dx, dy) => { const d1x = bx - ax, d1y = by - ay, d2x = dx - cx, d2y = dy - cy, den = d1x * d2y - d1y * d2x; if (!den) return false; const t = ((cx - ax) * d2y - (cy - ay) * d2x) / den, u = ((cx - ax) * d1y - (cy - ay) * d1x) / den; return t > 0 && t < 1 && u > 0 && u < 1; };
function clearLine(ax, ay, bx, by, solidsL) {
  const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), y0 = Math.min(ay, by), y1 = Math.max(ay, by);
  for (const b of solidsL) { if (b.bb[2] < x0 || b.bb[0] > x1 || b.bb[3] < y0 || b.bb[1] > y1) continue; const q = b.poly; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (segX(ax, ay, bx, by, q[j][0], q[j][1], q[i][0], q[i][1])) return false; }
  return true;
}
const area = (poly) => { let a = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]; return Math.abs(a / 2); };


export function createSim(A, hooks = {}) {
  const onSfx = hooks.onSfx || (() => {});
  const onHumanInput = hooks.humanInput || (() => {});
  const getMyName = hooks.myName || (() => 'PLAYER');
  const onReelUpdate = hooks.reelUpdate || null;
  let MENU = !!hooks.menu;
  let PICK = hooks.pick || { hero: 'protagonist-a', kit: 0, trail: 'team', stunfx: 'stars' };
  let TRAIN = null;
  let TS = 1;
  let ZN = null, ZEV = 0;
  const mkZN = () => ({ A: { t: 0, lock: false }, B: { t: 0, lock: false }, ev: { id: ZEV, T: 'A' } });
  let P = [], disc = null, G = null, AUTO = !!hooks.auto;
  let ONLINE = null, meP = null;
  const ME = () => meP || P[0];
  const evQueue = [];
  const sfx = (name, x, y, v) => {
    if (ONLINE && ONLINE.role === 'host' && evQueue.length < 60) evQueue.push([name, Math.round(x * 10) / 10, Math.round(y * 10) / 10, v == null ? 0 : Math.round(v * 100) / 100]);
    onSfx(name, x, y, v);
  };
  const cam = { x: 0, y: 28 };
  const r2 = (v) => Math.round(v * 100) / 100;
  const fin = (v, d = 0) => (Number.isFinite(v) ? v : d);

const XS = 1.3, HW = 16 * XS; // the field is stretched sideways: the outline and the gaps between blocks grow, the blocks themselves keep their size, so every route gets more room to breathe
const T = (pts) => pts.map(([x, y]) => [y * XS, x]);
const Tb = (pts) => { const q = pts.map(([x, y]) => [y, x]), sh = ((Math.min(...q.map((a) => a[0])) + Math.max(...q.map((a) => a[0]))) / 2) * (XS - 1); return q.map(([x, y]) => [x + sh, y]); };
const OUT = T(A.outline);
const GY = 36.04, BUBBLE = 11, BUBBLE_Y = 36.74;
const footprints = new Map();
for (const s of A.islands) {
  const poly = Tb(s.top), bb = bbox(poly), key = bb.map((v) => Math.round(v * 5)).join(',');
  let b = footprints.get(key);
  if (!b) { b = { poly, bb, ids: [], team: s.t, name: '', h: [s.h[0], s.h[1]] }; footprints.set(key, b); }
  b.ids.push(s.id); b.name = b.name || nameOf(s.id); b.h = [Math.min(b.h[0], s.h[0]), Math.max(b.h[1], s.h[1])];
}
const ALL = [...footprints.values()];
ALL.forEach((b) => { const cx = Math.abs((b.bb[0] + b.bb[2]) / 2), cz = (b.bb[1] + b.bb[3]) / 2; if (cx < 2) b.team = Math.abs(cz) > 12 ? (cz > 0 ? 'b' : 'o') : 'm'; else if (cx > 6.5 && cx < 10 && Math.abs(cz) > 7 && Math.abs(cz) < 12) b.team = 'm'; }); // the centre line is neutral except the two linked diamonds at each end (their end's colour); the mid-field wing blocks are neutral too
ALL.forEach((b, i) => (b.key = 'b' + i));
const CURATED = ALL.filter((b) => b.name);
// Slice: Echo is 3D, so only blocks whose height range crosses the middle plane (z = 0) really block a flat arena. The Nests float above it, so the goal mouth stays open: the force field gives sight without a shot
const SLICE = ALL.filter((b) => b.h[0] <= 0.2 && b.h[1] >= -0.2);
const LAYOUTS = [['slice', 'mid-plane slice', SLICE], ['named', 'named blocks', CURATED], ['full', 'full Echo', ALL]];
// Extra courts. Every obstacle is mirrored left/right and top/bottom, so both teams always get the identical court. Cyan owns y > 0 blocks, orange y < 0, and the centre line is neutral.
const mirrorSet = (spec) => {
  const out = [];
  for (const [kind, cx, cy, a, b, ang = 0] of spec) for (const sx of cx === 0 ? [1] : [-1, 1]) for (const sy of cy === 0 ? [1] : [-1, 1]) {
    const x = cx * sx, y = cy * sy;
    let poly;
    if (kind === 'dia') poly = [[x, y - a], [x + a, y], [x, y + a], [x - a, y]];
    else if (kind === 'rot') {
      const th = ang * sx * sy, ca = Math.cos(th), sa = Math.sin(th), hw = a / 2, hh = b / 2;
      poly = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([px, py]) => [x + px * ca - py * sa, y + px * sa + py * ca]);
    } else poly = [[x - a / 2, y - b / 2], [x + a / 2, y - b / 2], [x + a / 2, y + b / 2], [x - a / 2, y + b / 2]];
    out.push({ poly, bb: bbox(poly), team: y === 0 ? 'm' : y < 0 ? 'o' : 'b', name: '', ids: [], h: [0, 3], key: `m${out.length}` });
  }
  return out;
};
// Bespoke directional purple boost zones: { x0, x1, y0, y1, dir } (dir = -1 boosts toward -y, +1 toward +y)
const mkLanes = (specs) => {
  const out = [];
  for (const [x0, x1, y0, y1] of specs) {
    out.push({ x0, x1, y0: -y1, y1: -y0, dir: 1 }); // top half points DOWN toward center (+y)
    out.push({ x0, x1, y0, y1, dir: -1 });           // bottom half points UP toward center (-y)
  }
  return out;
};
const STD_LANES = mkLanes([[-4, 4, 10.2, 21.8]]);
const MAPS = [
  { id: 'classic',   name: 'CLASSIC',   tip: 'Balanced arena. Mid-wing tunnels, wide goal shields, center boost pads.', gw: 2.75, tunnels: true,  barrMode: 'std',     barrW: 4.6, lanes: STD_LANES, blocks: SLICE },
  { id: 'colosseum', name: 'COLOSSEUM', tip: 'Esports showcase. Wider goals, open sidelines, dual wing turbo highways.', gw: 3.25, tunnels: false, barrMode: 'std',     barrW: 3.9, lanes: mkLanes([[-15.5, -9.5, 7, 24], [9.5, 15.5, 7, 24]]), blocks: mirrorSet([['dia', 8.2, 11, 2.1], ['box', 12.8, 24, 2.1, 2.1]]) },
  { id: 'ricochet',  name: 'RICOCHET',  tip: 'Split goal shields open a center sniper slot; 32° wing walls feed bank shots.', gw: 2.75, tunnels: true,  barrMode: 'split',   barrW: 6.4, lanes: STD_LANES, blocks: mirrorSet([['rot', 13.0, 18.5, 5.2, 1.3, 0.55], ['rot', 14.5, 6.5, 4.4, 1.2, -0.45]]) },
  { id: 'hyperlane', name: 'HYPERLANE', tip: 'Mid-court force-field divider + outer turbo expressways. Pure wing speed!', gw: 3.0,  tunnels: false, barrMode: 'midgate', barrW: 4.4, lanes: mkLanes([[-18.5, -13.0, 5, 27], [13.0, 18.5, 5, 27]]), blocks: mirrorSet([['box', 9.0, 16, 2.0, 3.6], ['dia', 11.5, 26, 1.7]]) },
  { id: 'fortress',  name: 'FORTRESS',  tip: 'Tight sniper goals guarded by fortress walls & wide shields. Out-pass them.', gw: 2.45, tunnels: true,  barrMode: 'std',     barrW: 5.1, lanes: STD_LANES, blocks: mirrorSet([['box', 7.2, 22.8, 5.8, 1.4], ['box', 15, 13, 1.6, 5], ['box', 6, 0, 1.4, 4.5]]) },
  { id: 'pinball',   name: 'PINBALL',   tip: 'Wide open goals, 4 quadrant turbo pads & diamond bumpers everywhere.', gw: 3.15, tunnels: false, barrMode: 'std',     barrW: 3.9, lanes: mkLanes([[-11.5, -5.5, 10, 21], [5.5, 11.5, 10, 21]]), blocks: mirrorSet([['dia', 10, 12, 2.0], ['dia', 16, 24, 1.6], ['dia', 0, 19, 1.9]]) },
];
let MAP = null, mapVer = 0;
let layIdx = 0, BLK = SLICE;
const layLabel = () => `Layout: ${LAYOUTS[layIdx][1]} (${LAYOUTS[layIdx][2].length} blocks)`;
// Mid-wing tunnels (real footprint |across| 8.61 to 15.33, |along| under 4.95): inner wall with a force-field window, open at both ends
const TW = { in: 8.4 * XS, thick: 0.5, out: 15.33 * XS, half: 4.95, win: 3.2 };
const rect = (x0, y0, x1, y1) => { const poly = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; return { poly, bb: [x0, y0, x1, y1] }; };
const WALLS = [], GATES = [];
for (const s of [-1, 1]) {
  const a = s * TW.in, b = s * (TW.in + TW.thick), c = s * TW.out, d = s * (TW.out + 1.2);
  const xs = (u, v) => [Math.min(u, v), Math.max(u, v)];
  for (const [y0, y1] of [[-TW.half, -TW.win], [TW.win, TW.half]]) { const [x0, x1] = xs(a, b); WALLS.push(rect(x0, y0, x1, y1)); }
  { const [x0, x1] = xs(c, d); WALLS.push(rect(x0, -TW.half, x1, TW.half)); }
  { const [x0, x1] = xs(a, b); GATES.push(rect(x0, -TW.win, x1, TW.win)); }
}
const BARR_REF = A.barriers.map((b) => { const p = Tb(b.top), bb0 = bbox(p); return { y0: bb0[1], y1: bb0[3], t: b.t }; });
const BARR_Y = Math.abs((BARR_REF[0].y0 + BARR_REF[0].y1) / 2); // ~28.94 m from centre
const BARR = [], FIELD_POSTS = [], FIELDS = [], POSTS = [];
let LANES = STD_LANES;
let GW = 2.75;
const POST_W = 1.2, POST_D = 1.3;
const setGoalW = (w) => { GW = w; POSTS.length = 0; for (const s of [-1, 1]) for (const k of [-1, 1]) { const x0 = k * GW, x1 = k * (GW + POST_W), b = rect(Math.min(x0, x1), s * GY - POST_D / 2, Math.max(x0, x1), s * GY + POST_D / 2); b.key = 'post'; POSTS.push(b); } };
WALLS.forEach((b, i) => (b.key = 'wall' + i)); GATES.forEach((b, i) => (b.key = 'gate' + i));
function rebuildCourtFields(m) {
  BARR.length = 0; FIELD_POSTS.length = 0; FIELDS.length = 0;
  const w = m.barrW || 4.6;
  for (const r of BARR_REF) {
    if (m.barrMode === 'split') {
      // Split twin shields: 3.6 m central sniper slot between two angled-defense goal shields!
      for (const [x0, x1] of [[-w, -1.85], [1.85, w]]) {
        const b = rect(x0, r.y0, x1, r.y1); b.t = r.t; b.key = 'goalfield' + BARR.length; BARR.push(b);
      }
    } else {
      const b = rect(-w, r.y0, w, r.y1); b.t = r.t; b.key = 'goalfield' + BARR.length; BARR.push(b);
    }
  }
  if (m.barrMode === 'midgate') {
    // Mid-court neon force-field divider: players sprint straight through center, discs bounce!
    const mg = rect(-6.5, -0.22, 6.5, 0.22); mg.t = ''; mg.key = 'midgate'; BARR.push(mg);
  }
  for (const f of BARR) {
    const [x0, y0, x1, y1] = f.bb, wx = x1 - x0, wz = y1 - y0, W = Math.max(wx, wz) + 0.5, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, dep = Math.min(Math.min(wx, wz), 0.45) + 0.08;
    for (const s of [-1, 1]) {
      const a = cx + s * (W / 2 + 0.04), b = cx + s * (W / 2 - 0.34);
      const p = rect(Math.min(a, b), cy - dep / 2, Math.max(a, b), cy + dep / 2); p.key = 'fieldpost'; FIELD_POSTS.push(p);
    }
  }
  FIELDS.push(...BARR);
  if (m.tunnels !== false) FIELDS.push(...GATES);
}
const setMap = (id) => {
  const m = MAPS.find((q) => q.id === id) || MAPS[0];
  if (MAP === m.id && layIdx === 0 && BLK === m.blocks && GW === m.gw && CFG.tunnels === m.tunnels) return;
  MAP = m.id; layIdx = 0; BLK = m.blocks;
  CFG.tunnels = m.tunnels !== false;
  LANES = m.lanes || STD_LANES;
  setGoalW(m.gw || 2.75);
  rebuildCourtFields(m);
  mapVer++;
};
const TUBE_X = [-2.66, -0.01, 2.63];

const SP = { thrust: 20, accel: 95, coast: 80, cap: 9.6, capHold: 9.12, dive: 14, boostT: 0.34, juke: 17.5, jukeT: 0.22, boostCd: 1.1, drag: 1.3, pr: 0.7, dr: 0.4, slide: 6.5 };
const CFG = { // every tunable the Monte Carlo lab flips
  stun: 0.8, // helpless time: long enough to loosen a nearby player and make space
  counterStun: 1.0, // the attacker's stun when you block in time
  imm: 0.5, // stun immunity after waking up, so nobody gets chain-stunned
  diveRecHit: 0.12, // the same beat after a dive that tackled someone or caught the disc: a quick hop back up
  diveRec: 0.45, // after a dive lands: a beat sliding and getting back up, when you can't move or throw
  diveReach: 1.1, // a diving player can snatch a loose disc this much farther away
  faceDot: 0.3, // a fast disc only stuns someone it hits from outside this view cone (1 = dead ahead)
  faceDeflect: true, // a foe who faces a fast disc knocks it away instead of catching it
  discStunSpeed: 26, blockT: 0.45, blockCd: 1.6, block: false,
  wallRest: 0.38, // every wall, block and field bounce keeps 38% of the disc's speed
  tunnels: true, gates: true, lanes: true,
  boostCd: 2.2, // seconds before you can dive (and so ram) again
  jukeCd: 4.0, // higher cooldown for the carrier's upright sidestep juke (no fall, keeps disc safely in hand)
  ramWait: 1.3, // bots: average pause between lunges at the carrier (a lunge also needs the dive to be ready)
  grabImm: 1.5, // a fresh catch is protected for a moment, so a pass always gets its first look
  dodge: true, // ball carriers can sidestep a rush with a quick juke
  diveDrop: false, // carriers now perform a dedicated upright Juke (no stun, 4.0s CD) instead of a dive-fumble
  passLane: 1.4, passOpen: 2.5, // bots: how clear a teammate must be before the carrier throws to them
  lgLane: 1.1, lgOpen: 2.0, lgIcpt: 0.5, lgBank: true, lgPressScore: -99, lgHold: [1.4, 1.2], lgDelay: [0.1, 0.2], lgGo: 6, // Legend bots: the same, plus how often a defender reads a thrown disc in time to dive at it, whether they bank passes round covered lanes, the worst pass a pressed carrier will still throw, and how long a carrier holds before moving the disc on (longest hold, wait before a pass, score a pass needs to go at once)
  threatR: 9, // bots: how far away they notice a rushing boost
  teamSize: 4, // players per team, goalie included
  passK: 1.6, passMin: 20, passMax: 44, // bots: pass speed is distance × passK, clamped
  tossMax: 4.5, // bots: only passes shorter than this are a gentle toss (a slow disc is easy to miss and easy to steal)
  legendTeam: null, legendRole: null, lgOff: 'ram', tune: null, lgP: null, // lab only: legendTeam ('A'/'B') plays at LEGEND level (legendRole 'goalie'/'field' narrows it, lgOff lists behaviours to switch off); tune sets raw bot fields per team
  skillUp: 0, // 0 = average bots, 0.5 = sharp, quick-reacting bots (the difficulty setting)
  target: 0, // first to this many points wins the match (0 = endless, which is what the lab and the attract screen use)
  matchMode: 'score', // 'score' (first to target) or 'time' (countdown clock + sudden-death overtime)
  timeSec: 180, // match length in seconds when matchMode === 'time'
  aggrScale: 2, // bots: scales how often a lunge is actually taken (1 = every ready presser lunges)
  chaseBoost: 0.25, // bots: chance a loose-disc chaser spends its boost on the chase
  windup: 0.3, // bots: visible plant-and-stare before a rush, so the target can block or sidestep
  standoff: 2.8, // bots: a presser marks the carrier from this far away until a lunge is available
  standGoal: false, // bots: stand on the goal side of the carrier (blocks shots) instead of wherever they arrive
  contest: true, // bots: when the disc is loose and not ours, the two nearest players go for it
  hang: 0.15, // bots: everyone else drops back this fraction of the way from the disc toward our goal
  bank: true, // bots: may bank shots and passes off walls and blocks when the straight line is blocked
  dangerR: 6.5, // bots: a ready foe this close (or winding up at us) means expect a stun: pass early, shoot quicker, keep moving
};
setMap('classic');
let ST = null; // stats collector (only set by the lab)
const TOSS = 8; // a click is a light toss
const CURVE_K = 1.38; // Magnus lateral curve rate for a spinning disc (full spin bends ~4.5-5.5 m around a block or force field)
const throwSpeed = (c) => (c < 0.12 ? TOSS : 14 + 38 * Math.pow(c, 1.2)); // hold to charge: up to 52 m/s
function mkPlayer(team, role, slot, human) {
  return { team, role, slot, human, trail: human ? PICK.trail : randTrail(), stunfx: human ? PICK.stunfx : randStun(), stunFx: null, x: 0, y: 0, vx: 0, vy: 0, r: SP.pr, inx: 0, iny: 0, aimx: 0, aimy: -1, spin: 0, boostReq: false, boostCd: 0, boostT: 0, recT: 0, dvx: 0, dvy: -1, persona: null, lock: null, pushT: 0, stun: 0, imm: 0, blockT: 0, blockCd: 0, blockReq: false, threatT: 0, react: (0.12 + Math.random() * 0.18) * (1 - Math.min(CFG.skillUp, 0.5)), skill: Math.min(1, 0.5 + Math.random() * 0.45 + CFG.skillUp), skillRoll: true, aggr: 0.3 + Math.random() * 0.5, dodgePref: Math.random() < 0.85, lg: false, ramWait: 0, windT: 0, windV: null, ramGo: true, chaseGo: true, holdT: 0, planT: 0, pass: null, spot: null, spotT: 0, shootSet: false, grabCd: 0, charging: false, charge: 0, chargeGoal: 0.7, throwReq: false, shootDelay: 0, noise: 0 };
}
// LEGEND: a ten-thousand-hour player. Sees the play almost at once, reads shots cleanly, passes early and ahead of runners, and goes for every steal; still human (it can be out-run, out-juked and out-banked)
// GOD-MODE HIVE-MIND: cohesive 4-bot unit playing 100% within the laws of physics and abilities, zero hesitation, unified team brain!
const applyGod = (p) => { p.god = true; p.lg = true; p.lgCaps = null; p.react = 0.035 + Math.random() * 0.015; p.skill = 1.0; p.aggr = 1.0; p.dodgePref = true; if (CFG.lgP) Object.assign(p, typeof CFG.lgP === 'function' ? CFG.lgP() : CFG.lgP); };
const applyLegend = (p) => { p.god = false; p.lg = true; p.lgCaps = null; p.react = 0.17 + Math.random() * 0.06; p.skill = 0.95; p.aggr = 0.95; p.dodgePref = true; if (CFG.lgP) Object.assign(p, typeof CFG.lgP === 'function' ? CFG.lgP() : CFG.lgP); }; // a player with 10,000 hours: reads the game early and plays it cleanly, but still has human reflexes (about a fifth of a second) and the odd slip
const applyTier = (p) => { // smooth ladder from Rookie -> Pro -> All-Star -> Legend -> God
  p.god = false; p.lg = false;
  if (CFG.skillUp >= 0.5) { p.lgCaps = 'spot,mate,pass'; p.react = 0.21 + Math.random() * 0.06; p.skill = 0.85; p.aggr = 0.72; }
  else if (CFG.skillUp >= 0) { p.lgCaps = 'spot'; p.react = 0.26 + Math.random() * 0.08; p.skill = 0.68; p.aggr = 0.52; }
  else { p.lgCaps = ''; p.react = 0.36 + Math.random() * 0.12; p.skill = 0.38; p.aggr = 0.28; }
};
const LG = (p, k) => (p.lg || (p.lgCaps && p.lgCaps.includes(k))) && !(CFG.lgOff || '').includes(k);
function spawnOf(p) { if (TRAIN) return p.human ? [0, 24] : p.role === 'goalie' ? [0, p.team === 'A' ? 37.6 : -37.6] : [(p.slot - 1.5) * 5, p.team === 'A' ? 26 : -26]; const n = P.filter((q) => q.team === p.team).length; return [(p.slot - (n - 1) / 2) * 2.65, p.team === 'A' ? 37.6 : -37.6]; }
function resetPlayers() {
  P.forEach((p) => {
    const down = p.team === 'A'; // A (cyan) starts at the bottom
    [p.x, p.y] = spawnOf(p); p.vx = p.vy = 0; p.stun = 0; p.imm = 0; p.lock = null; p.pushT = 0; p.blockT = 0; p.blockCd = 0; p.blockReq = false; p.threatT = 0; p.boostCd = 0; p.boostT = 0; p.recT = 0; p.grabCd = 0; p.charging = false; p.charge = 0; p.throwReq = false; p.shootDelay = 0.4 + Math.random() * 0.6; p.aimx = 0; p.aimy = down ? -1 : 1;
  });
}
const MT = { pass: { A: 0, B: 0 }, steal: { A: 0, B: 0 }, save: { A: 0, B: 0 }, block: { A: 0, B: 0 }, long: { A: 0, B: 0 }, stun: { A: 0, B: 0 }, juke: { A: 0, B: 0 }, poss: { A: 0, B: 0 }, longest: { A: 0, B: 0 }, fastest: { A: 0, B: 0 }, dur: 0, pStats: [] }; // running team + per-hero box score
function ensurePStat(p) {
  if (!p) return null;
  let ps = MT.pStats.find((x) => x.p === p);
  if (!ps) { ps = { p, pts: 0, goals: 0, ast: 0, passes: 0, steals: 0, saves: 0, blocks: 0, stuns: 0, jukes: 0, longs: 0, fastest: 0, longest: 0 }; MT.pStats.push(ps); }
  return ps;
}
function newGame() {
  for (const k in MT) if (MT[k] && typeof MT[k] === 'object' && 'A' in MT[k]) MT[k].A = MT[k].B = 0;
  MT.dur = 0; MT.pStats = [];
  if (TRAIN) { newTraining(); return; }
  P = []; if (!ONLINE) meP = null;
  if (ONLINE) P = onlineRoster(ONLINE.roster, ONLINE.me);
  else {
    const huSlot = CFG.teamSize === 1 ? 0 : 1;
    for (const t of ['A', 'B']) for (let i = 0; i < CFG.teamSize; i++) {
      const isHu = !MENU && t === 'A' && i === huSlot;
      const role = CFG.teamSize === 1 ? (isHu ? 'human' : 'striker') : i === 0 ? 'goalie' : isHu ? 'human' : 'striker';
      P.push(mkPlayer(t, role, i, isHu));
    }
    if (!MENU) P.unshift(P.splice(P.findIndex((p) => p.human), 1)[0]); // the input handlers and camera read the human as P[0]
  }
  for (const t of ['A', 'B']) { // every field bot gets a motive, so a team plays like a team instead of three copies: one hunts, the rest ambush, flank or lurk
    const pool = ['flanker', 'ambusher', 'lurker'].sort(() => Math.random() - 0.5); let k = 0;
    for (const p of P) if (p.team === t && p.role !== 'goalie') p.persona = p.human ? 'flanker' : k++ === 0 ? 'hunter' : pool.shift() || 'lurker';
  }
  disc = { x: 0, y: 0, vx: 0, vy: 0, r: SP.dr, holder: null, lastTeam: null, thrower: null, throwT: 9, fromX: 0, fromY: 0, trail: [], bank: 0, spin: 0 };
  G = { mode: 'count', t: 1.6, score: { A: 0, B: 0 }, msg: 'READY', msgT: 1.6, clock: 0, next: null, rem: CFG.matchMode === 'time' ? (CFG.timeSec || 180) : 0, ot: false };
  nameBots();
  for (const p of P) ensurePStat(p);
  for (const p of P) if (!p.human || AUTO) {
    if ((CFG.skillUp >= 2 || MENU || CFG.godTeam === p.team) && (!CFG.legendRole || (CFG.legendRole === 'goalie') === (p.role === 'goalie'))) applyGod(p);
    else if ((CFG.skillUp >= 1 || CFG.legendTeam === p.team) && (!CFG.legendRole || (CFG.legendRole === 'goalie') === (p.role === 'goalie'))) applyLegend(p);
    else applyTier(p);
  }
  for (const p of P) if ((!p.human || AUTO) && CFG.tune) Object.assign(p, CFG.tune[p.team] || {}); // lab only
  ZN = mkZN(); resetPlayers(); cam.x = 0; cam.y = 28; rpNew();
}

// ---------------------------------------------------------------- training room: an empty arena, a disc on demand, and practice bots that each play one role at one level
const TLEVELS = { rookie: { react: 0.5, skill: 0.3, aggr: 0.2 }, regular: { react: 0.3, skill: 0.55, aggr: 0.45 }, pro: { react: 0.16, skill: 0.85, aggr: 0.7 }, legend: { react: 0.08, skill: 0.98, aggr: 0.9 } };
function mkTrainBot(b) {
  const p = mkPlayer(b.team, b.role === 'goalie' ? 'goalie' : 'striker', b.slot, false), L = TLEVELS[b.lvl] || TLEVELS.regular;
  p.react = L.react; p.skill = L.skill; p.aggr = L.aggr; if (b.lvl === 'legend') applyLegend(p); p.persona = b.role === 'goalie' ? null : b.role === 'shadow' ? 'lurker' : 'hunter'; p.train = b; p.trT = 0; return p;
}
function trainDisc() { // a fresh disc appears in the player's hands and the old one is gone
  if (!TRAIN) return; const h = P[0];
  disc.frozen = false; disc.vx = disc.vy = 0; disc.thrower = null; disc.throwT = 9; disc.bank = 0; disc.kind = 'free'; disc.trail.length = 0; disc.holder = h; disc.lastTeam = h.team; disc.x = h.x; disc.y = h.y; disc.fromX = h.x; disc.fromY = h.y;
  h.charging = false; h.charge = 0; h.throwReq = false; h.stun = 0; h.grabCd = 0;
  for (const p of P) if (p.train) { p.trT = 0; p.charging = false; p.charge = 0; p.windT = 0; }
  G.mode = 'play'; G.msg = ''; G.msgT = 0; G.rep = null; G.discPop = 0.5; ZN = mkZN(); sfx('grab', h.x, h.y);
}
function newTraining() {
  P = [mkPlayer('A', 'human', 1, true)]; P[0].persona = 'flanker';
  for (const b of TRAIN.bots) P.push(mkTrainBot(b));
  disc = { x: 0, y: 0, vx: 0, vy: 0, r: SP.dr, holder: null, lastTeam: null, thrower: null, throwT: 9, fromX: 0, fromY: 0, trail: [], bank: 0, spin: 0 };
  G = { mode: 'play', t: 0, score: { A: 0, B: 0 }, msg: '', msgT: 0, clock: 0, next: null };
  ZN = mkZN(); resetPlayers(); cam.x = 0; cam.y = 28; RP = null; trainDisc();
}
function trainAdd(o, id) {
  if (!TRAIN || P.length >= 8) return null;
  const team = o.team === 'A' ? 'A' : 'B', taken = new Set(P.filter((q) => q.team === team).map((q) => q.slot)), slot = o.role === 'goalie' ? 0 : [1, 2, 3].find((s) => !taken.has(s));
  if (slot == null || taken.has(slot)) return null;
  const b = { id: id || TRAIN.nid++, team, role: o.role, lvl: o.lvl, slot }; TRAIN.bots.push(b);
  const p = mkTrainBot(b); [p.x, p.y] = spawnOf(p); p.aimy = team === 'A' ? -1 : 1; P.push(p); return b;
}
function trainRemove(id) {
  if (!TRAIN) return; const i = P.findIndex((q) => q.train && q.train.id === id); if (i < 0) return;
  if (disc.holder === P[i]) { disc.holder = null; disc.vx = disc.vy = 0; disc.throwT = 9; }
  P.splice(i, 1); TRAIN.bots = TRAIN.bots.filter((b) => b.id !== id);
}
function trainSet(id, o) { // change a bot's role, level or side without losing its place in the list
  const b = TRAIN && TRAIN.bots.find((x) => x.id === id); if (!b) return false; const n = { team: b.team, role: b.role, lvl: b.lvl, ...o };
  if (n.team === b.team && (n.role === b.role)) { b.lvl = n.lvl; const q = P.find((p) => p.train === b), L = TLEVELS[b.lvl]; q.react = L.react; q.skill = L.skill; q.aggr = L.aggr; q.lg = false; if (b.lvl === 'legend') applyLegend(q); return true; }
  const keep = TRAIN.bots.indexOf(b); trainRemove(id); const nb = trainAdd(n, id); if (!nb) { trainAdd(b, id); return false; }
  TRAIN.bots.splice(keep, 0, TRAIN.bots.pop()); return true;
}
// a practice bot that steals the disc stops for a second, looks at you, then hands it back with an easy pass; a SHADOW bot sags back toward its goal and only pounces when you come close
function trainBot(p, dt, ownY) {
  if (disc.holder === p) {
    const h = P[0]; p.charging = false;
    if (p.role === 'goalie' && Math.abs(p.y) > BARR_Y - 1 && !clearLine(p.x, p.y, h.x, h.y, sight())) { // step out around the force-field pole first, never through the field
      p.trT = 0; const side = h.x === 0 ? (p.x < 0 ? -1 : 1) : Math.sign(h.x), wx = side * 6.8, wy = Math.sign(ownY) * (Math.abs(p.x) < 5.8 ? BARR_Y + 2.2 : BARR_Y - 3);
      steer(p, wx, wy, 9); aimAt(p, wx, wy); return true;
    }
    aimAt(p, h.x, h.y);
    p.trT += dt; p.inx = p.iny = 0;
    if (p.trT >= 1) { aimLead(p, h.x, h.y, throwSpeed(0.25)); p.charge = 0.25; p.throwReq = true; p.trT = 0; }
    return true;
  }
  p.trT = 0; const holder = disc.holder;
  if (p.persona !== 'lurker' || p.role === 'goalie') return false;
  if (holder && holder.team !== p.team) { p.act = 'shadow'; const [ux, uy] = norm(-holder.x, ownY - holder.y); steer(p, holder.x + ux * 8, holder.y + uy * 8, 9); aimAt(p, holder.x, holder.y); if (Math.hypot(holder.x - p.x, holder.y - p.y) < 5.5) ramTarget(p, holder); return true; }
  if (!holder && (Math.hypot(disc.x - p.x, disc.y - p.y) > 10 || disc.lastTeam === p.team)) { p.act = 'hang'; steer(p, disc.x * 0.5, disc.y + (ownY - disc.y) * 0.45, 8); aimAt(p, disc.x, disc.y); return true; }
  return false;
}
// ---------------------------------------------------------------- physics
const applyCurve = (e, dt) => {
  const s = e.spin || 0; if (Math.abs(s) < 0.02) return;
  const sp = Math.hypot(e.vx, e.vy); if (sp < 4) return;
  const ang = s * CURVE_K * Math.min(1, sp / 24) * dt, c = Math.cos(ang), sn = Math.sin(ang);
  const vx = e.vx * c - e.vy * sn, vy = e.vx * sn + e.vy * c; e.vx = vx; e.vy = vy;
  e.spin = s * Math.exp(-0.55 * dt);
};
const bounce = (e, h, rest) => {
  e.x += h[0] * h[2]; e.y += h[1] * h[2];
  const vn = e.vx * h[0] + e.vy * h[1];
  if (vn < 0) {
    e.vx -= (1 + rest) * vn * h[0]; e.vy -= (1 + rest) * vn * h[1];
    if (e.spin && Math.abs(e.spin) > 0.02) { // wall "English": spin kicks the disc along the wall tangent and loses half its spin
      const tx = -h[1], ty = h[0], kick = e.spin * 4.2; e.vx += tx * kick; e.vy += ty * kick; e.spin *= 0.45;
    }
    return -vn;
  }
  return 0;
};
function solids(list, e, rest, isDisc) {
  let hit = 0;
  for (const b of list) {
    if (e.x < b.bb[0] - e.r || e.x > b.bb[2] + e.r || e.y < b.bb[1] - e.r || e.y > b.bb[3] + e.r) continue;
    const h = hitSolid(b.poly, e.x, e.y, e.r); if (!h) continue;
    const s = bounce(e, h, rest); hit = Math.max(hit, s);
    if (isDisc && e === disc && ST && s > 3) { ST.bounce[b.key] = (ST.bounce[b.key] || 0) + 1; disc.bank++; if (disc.bank === 1 && b.key.startsWith('goalfield') && (disc.kind === 'shot' || disc.kind === 'bank')) ST.fieldShots++; }
  }
  return hit;
}
function collideStatic(e, rest, isDisc) {
  let hit = 0, h = hitContainer(OUT, e.x, e.y, e.r);
  if (h) { const s = bounce(e, h, rest); hit = s; if (isDisc && e === disc && ST && s > 3) { ST.bounce.shell = (ST.bounce.shell || 0) + 1; disc.bank++; } }
  hit = Math.max(hit, solids(BLK, e, rest, isDisc));
  if (CFG.tunnels) hit = Math.max(hit, solids(WALLS, e, rest, isDisc));
  if (isDisc) {
    hit = Math.max(hit, solids(BARR, e, rest, true));
    if (CFG.tunnels && CFG.gates) hit = Math.max(hit, solids(GATES, e, rest, true));
  }
  hit = Math.max(hit, solids(POSTS, e, isDisc ? 0.8 : rest, isDisc));
  hit = Math.max(hit, solids(FIELD_POSTS, e, isDisc ? 0.8 : rest, isDisc));
  return hit;
}
const laneAt = (e) => (CFG.lanes ? LANES.find((L) => e.x > L.x0 && e.x < L.x1 && e.y > L.y0 && e.y < L.y1) : null);
const inLane = (e) => !!laneAt(e);
const laneDir = (e) => { const L = laneAt(e); return L ? L.dir : 0; }; // directional purple arrows point toward centre court!
// force fields block the disc in BOTH directions (in and out) while players phase straight through the glass (the side poles are solid)
function fieldHit(e) {
  for (const b of (CFG.tunnels && CFG.gates ? FIELDS : BARR)) {
    if (e.x < b.bb[0] - e.r || e.x > b.bb[2] + e.r || e.y < b.bb[1] - e.r || e.y > b.bb[3] + e.r) continue;
    const h = hitSolid(b.poly, e.x, e.y, e.r); if (h) return h;
  }
  return null;
}
// returns the force field (and true near-side normal) if a disc overlaps it or crossed it from (ox, oy) to (nx, ny)
function fieldCross(ox, oy, nx, ny, r) {
  const list = CFG.tunnels && CFG.gates ? FIELDS : BARR;
  for (const b of list) {
    const [x0, y0, x1, y1] = b.bb, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, horiz = (x1 - x0) >= (y1 - y0);
    const hit = nx >= x0 - r && nx <= x1 + r && ny >= y0 - r && ny <= y1 + r ? hitSolid(b.poly, nx, ny, r) : null;
    let crossed = false;
    if (!hit) {
      if (horiz) {
        if ((oy - my) * (ny - my) < 0) { const t = (my - oy) / (ny - oy), cx = ox + (nx - ox) * t; if (cx >= x0 - r && cx <= x1 + r) crossed = true; }
      } else if ((ox - mx) * (nx - mx) < 0) { const t = (mx - ox) / (nx - ox), cy = oy + (ny - oy) * t; if (cy >= y0 - r && cy <= y1 + r) crossed = true; }
    }
    if (!hit && !crossed) continue;
    if (horiz) { const sy = oy < my ? -1 : 1; return { b, nx: 0, ny: sy, px: nx, py: sy < 0 ? y0 - r - 0.02 : y1 + r + 0.02 }; }
    const sx = ox < mx ? -1 : 1; return { b, nx: sx, ny: 0, px: sx < 0 ? x0 - r - 0.02 : x1 + r + 0.02, py: ny };
  }
  return null;
}

// a dive (empty-handed): a committed leap along the ground that stuns whoever it slams into and reaches farther for a loose disc.
// a juke (holding the disc): a crisp upright sidestep dash in any direction — keeps the disc safely in hand, no fall/skid, does not stun, longer 4.0 s cooldown.
function doBoost(p) {
  if (p.boostCd > 0 || p.stun > 0 || (p.slipT || 0) > 0 || p.blockT > 0 || p.recT > 0 || p.boostT > 0 || (p.jukeT || 0) > 0) return;
  let dx = p.aimx, dy = p.aimy; if (p.human && !AUTO && (p.inx || p.iny)) [dx, dy] = norm(p.inx, p.iny);
  if (disc.holder === p) {
    if (p.jukeDir) { dx = p.jukeDir[0]; dy = p.jukeDir[1]; p.jukeDir = null; }
    else if (p.human && !AUTO && !p.inx && !p.iny) [dx, dy] = [-p.aimy, p.aimx];
    p.dvx = dx; p.dvy = dy; p.vx = dx * SP.juke; p.vy = dy * SP.juke;
    p.jukeT = SP.jukeT; p.charging = false; p.charge = 0; p.overT = 0; p.overFired = false;
    let brokeClutch = false;
    for (const q of P) {
      if (q.team === p.team || q.stun > 0) continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < 5.0) {
        const rushing = q.boostT > 0 || q.windT > 0;
        if (rushing) {
          brokeClutch = true;
          q.jukePenalty = Math.max(q.jukePenalty || 0, 0.65); // whiffed tackler eats a longer floor recovery skid!
        }
        q.windT = 0; q.slipT = Math.max(q.slipT || 0, rushing ? 0.95 : 0.48);
        if (!MENU && !TRAIN) { MT.juke[p.team] = (MT.juke[p.team] || 0) + 1; const ps = ensurePStat(p); if (ps) ps.jukes++; }
        if (rushing) {
          const sp = Math.hypot(q.vx, q.vy);
          if (sp > 2) { q.vx *= 0.85; q.vy *= 0.85; }
        } else {
          q.vx *= 0.35; q.vy *= 0.35;
        }
      }
    }
    if (brokeClutch) p.trickBoostT = Math.max(p.trickBoostT || 0, 1.25); // counter-juke speed surge for the juker!
    const cd = brokeClutch ? CFG.jukeCd * 0.6 : CFG.jukeCd;
    p.boostCd = cd; p.boostCdMax = cd;
    sfx('juke', p.x, p.y); if (ST) ST.boosts++;
    return;
  }
  p.jukeDir = null;
  const lone = inZone(p, p.team) && !P.some((q) => q !== p && q.team === p.team && q.stun <= 0 && inZone(q, p.team));
  const cd = lone ? CFG.boostCd * 0.6 : CFG.boostCd;
  p.dvx = dx; p.dvy = dy; p.vx = dx * SP.dive + p.vx * 0.1; p.vy = dy * SP.dive + p.vy * 0.1; p.boostT = SP.boostT; p.boostCd = cd; p.boostCdMax = cd; p.charging = false; p.charge = 0; sfx('boost', p.x, p.y); if (ST) ST.boosts++;
}
function doCancelCharge(p) {
  if (disc.holder !== p || !p.charging || p.charge < 0.16) return false;
  p.charging = false; p.charge = 0; p.overT = 0; p.overFired = false; p.throwReq = false;
  p.fakeT = 0.28; // crisp Fake-Pump flash & audio cue to bait lunging defenders/goalies!
  sfx('overcharge', p.x, p.y);
  return true;
}
function doDropPass(p) {
  if (disc.holder !== p || p.stun > 0 || p.boostT > 0 || (p.jukeT || 0) > 0) return false;
  const pSp = Math.hypot(p.vx, p.vy);
  // Drop gently behind movement stride (or opposite aim when standing still) primed for a teammate's One-Timer!
  const [bx, by] = pSp > 1.2 ? [-p.vx / pSp, -p.vy / pSp] : [-p.aimx, -p.aimy];
  const ox = disc.x, oy = disc.y;
  const sx = p.x + bx * (p.r + disc.r + 0.18), sy = p.y + by * (p.r + disc.r + 0.18);
  p.charging = false; p.charge = 0; p.overT = 0; p.overFired = false; p.freeSolar = false; p.freeSolarSp = 0;
  p.oneTimerAt = -9; p.chainCount = 0; p.throwReq = false;
  disc.holder = null; disc.kind = 'drop'; disc.dropPass = p.team; disc.rcv = null;
  disc.x = sx; disc.y = sy; disc.vx = bx * 2.2; disc.vy = by * 2.2; disc.spin = 0; disc.bank = 0;
  const fc = fieldCross(ox, oy, sx, sy, disc.r);
  if (fc) { disc.x = fc.px; disc.y = fc.py; disc.vx = fc.nx * 2.4; disc.vy = fc.ny * 2.4; }
  disc.lastTeam = p.team; disc.thrower = p; disc.throwT = 0; disc.fromX = p.x; disc.fromY = p.y; disc.chain = 0; disc.oneTimer = 0; disc.overcharge = 0; p.grabCd = 0.5;
  sfx('throw', p.x, p.y, 0.08); rpThrow(p);
  return true;
}
function doBlock(p) {
  if (disc.holder === p) { if (p.charging) doCancelCharge(p); else doDropPass(p); return; }
  // Goalie Perfect-Catch window inside your own 2-pt box (no purple block shields anywhere on court — Juke is the dive counter!)
  if (!CFG.block) {
    if (!inZone(p, p.team) || p.blockCd > 0 || p.stun > 0 || p.recT > 0 || p.boostT > 0) return;
    p.catchAt = G.clock; p.blockCd = 0.65;
    return;
  }
  if (p.blockCd > 0 || p.blockT > 0 || p.stun > 0 || p.recT > 0 || p.boostT > 0) return;
  p.blockT = CFG.blockT; p.blockAt = G.clock; p.blockCd = CFG.blockCd; sfx('block', p.x, p.y); if (ST) ST.blocks++;
}
function throwDisc(p) {
  if (disc.holder !== p) return;
  const c = p.charge, hot = G.clock - (p.oneTimerAt || -9) < 0.48, chainN = hot ? Math.max(1, p.chainCount || 1) : 0;
  const freeSol = !!p.freeSolar && inZone(p, p.team);
  const ov = freeSol || (!hot && (p.overT || 0) > 0) || chainN >= 3;
  // Escalating CHAIN SHOT: every chained redirect GAINS speed (x1 ~44, x2 ~54, x3+ auto-ignites 66-72 m/s blazing Solar Comet!)
  const chainSp = Math.min(72, Math.max(42 + (chainN - 1) * 9, (p.oneTimerSp || 28) + 9 + c * 6));
  const sp = freeSol ? Math.max(66, p.freeSolarSp || 70) : hot ? Math.max(throwSpeed(c), chainSp) : ov ? 70 : throwSpeed(c), ox = disc.x, oy = disc.y;
  p.oneTimerAt = -9; p.chainCount = 0; p.overT = 0; p.overFired = false; p.freeSolar = false; p.freeSolarSp = 0;
  disc.holder = null; disc.kind = p.kind || 'free'; disc.dropPass = null; disc.rcv = !p.human && p.pass && /pass/.test(disc.kind) ? p.pass.m : null; if (/pass/.test(disc.kind)) { p.passedAt = G.clock; p.passedY = p.y; } p.kind = null;
  const sx = p.x + p.aimx * (p.r + disc.r + 0.15), sy = p.y + p.aimy * (p.r + disc.r + 0.15);
  disc.x = sx; disc.y = sy; disc.vx = p.vx * 0.8 + p.aimx * sp; disc.vy = p.vy * 0.8 + p.aimy * sp;
  const rawSpin = c >= 0.12 ? (p.spin || 0) : 0;
  disc.spin = Math.abs(rawSpin) >= 0.12 ? Math.max(-1, Math.min(1, rawSpin)) : 0; p.spin = 0;
  const fc = fieldCross(ox, oy, sx, sy, disc.r); // never spawn a thrown disc on the far side of a force field
  if (fc) { disc.x = fc.px; disc.y = fc.py; const vn = disc.vx * fc.nx + disc.vy * fc.ny; if (vn < 0) { disc.vx -= (1 + CFG.wallRest) * vn * fc.nx; disc.vy -= (1 + CFG.wallRest) * vn * fc.ny; } disc.spin *= 0.45; disc.bank = 1; sfx('field', disc.x, disc.y); }
  else disc.bank = 0;
  disc.lastTeam = p.team; disc.thrower = p; disc.throwT = 0; disc.fromX = p.x; disc.fromY = p.y; disc.chain = chainN; disc.oneTimer = chainN; disc.overcharge = ov ? 2 : 0; p.grabCd = 0.45;
  { const outSp = Math.round(Math.hypot(disc.vx, disc.vy)); if (outSp > MT.fastest[p.team]) MT.fastest[p.team] = outSp; const ps = ensurePStat(p); if (ps && outSp > ps.fastest) ps.fastest = outSp; }
  p.vx -= p.aimx * (0.6 + c * 1.6); p.vy -= p.aimy * (0.6 + c * 1.6); sfx('throw', p.x, p.y, ov ? 1.8 : hot ? Math.min(1.75, 1.25 + chainN * 0.18) : c); rpThrow(p);
  if (ST) { ST.throws++; ST.kinds[disc.kind] = (ST.kinds[disc.kind] || 0) + 1; const gy = p.team === 'A' ? -GY : GY, gx = -p.x, gd = Math.hypot(gx, gy - p.y) || 1, shot = (p.aimx * gx + p.aimy * (gy - p.y)) / gd > 0.94 && gd < 30; ST.lastRel = shot ? 'shot' : 'pass'; if (shot) ST.shots++; if (sp > CFG.discStunSpeed) ST.hardThrows++; }
}
function atHome(v) { return disc.holder === v && Math.hypot(v.x, v.y - (v.team === 'A' ? BUBBLE_Y : -BUBBLE_Y)) < BUBBLE; } // goalie rule: inside your own 3-point area nobody can ram the disc off the carrier (off-ball defenders camping the paint CAN be dive-tackled!)
// home-zone rule: a defender who holds the disc inside their own 3-point area clears it. Opponents inside get 3 s to walk out; then the goal's energy wave throws every one of them out of the area and stuns them,
// and the ones it moved cannot come back in until the disc has left the area. When everyone is already out there is no wave.
const ZONE_T = 3, ZONE_STUN = 1.3, zoneY = (T) => (T === 'A' ? BUBBLE_Y : -BUBBLE_Y);
const inZone = (e, T, pad = 0) => Math.hypot(e.x, e.y - zoneY(T)) < BUBBLE + pad;
const zoneGuard = (T) => !!disc.holder && disc.holder.team === T && inZone(disc.holder, T);
function zoneStep(dt) {
  for (const T of ['A', 'B']) {
    const Z = ZN[T];
    if (Z.lock && !inZone(disc, T)) { Z.lock = false; for (const q of P) if (q.lock === T) q.lock = null; }
    if (zoneGuard(T) && P.some((q) => q.team !== T && inZone(q, T))) { Z.t += dt; if (Z.t >= ZONE_T) { Z.t = 0; zoneFire(T); } } else Z.t = 0;
  }
}
function zoneFire(T) {
  const cy = zoneY(T); let n = 0;
  for (const q of P) {
    if (q.team === T || !inZone(q, T)) continue;
    let ax = q.x, ay = q.y - cy; const d = Math.hypot(ax, ay); if (d < 0.01) { ax = 0; ay = -Math.sign(cy); } else { ax /= d; ay /= d; }
    const R = BUBBLE + q.r + 0.9, a0 = Math.atan2(ay, ax); let ex = q.x, ey = q.y;
    for (const da of [0, 0.2, -0.2, 0.4, -0.4, 0.65, -0.65, 0.9, -0.9, 1.2, -1.2]) { const x = Math.cos(a0 + da) * R, y = cy + Math.sin(a0 + da) * R; if (inPoly(x, y, OUT) && !sight().some((b) => hitSolid(b.poly, x, y, q.r + 0.15))) { ex = x; ey = y; break; } }
    q.imm = 0; q.stun = 0; stunPlayer(q, ZONE_STUN, ax, ay, 'wave');
    q.lock = T; q.pushT = 0.4; q.px0 = q.x; q.py0 = q.y; q.px1 = ex; q.py1 = ey; q.pvx = ax * 5; q.pvy = ay * 5; n++;
  }
  if (n) { ZN[T].lock = true; ZN.ev = { id: ++ZEV, T }; sfx('field', 0, T === 'A' ? GY : -GY, 24); }
}
function stunPlayer(v, dur, kx, ky, kind, by) {
  if (v.stun > 0 || v.imm > 0 || (kind === 'ram' && atHome(v))) return false; const wasHolder = disc.holder === v; v.stun = dur; v.stunFx = by && by.stunfx || null; v.charging = false; v.charge = 0; v.grabCd = dur; v.blockT = 0; v.boostT = 0; v.recT = 0;
  if (by && by.team) { MT.stun[by.team]++; const ps = ensurePStat(by); if (ps) ps.stuns++; }
  if (disc.holder === v) { disc.holder = null; disc.vx = v.vx + kx * 3 + (Math.random() - 0.5) * 3; disc.vy = v.vy + ky * 3 + (Math.random() - 0.5) * 3; disc.throwT = 9; if (ST) { ST.drops++; ST.lastRel = 'stun'; } }
  v.vx = v.vy = 0; sfx(kind === 'disc' ? 'discHit' : kind === 'counter' ? 'counter' : 'stun', v.x, v.y);
  if (ST) { ST.stuns[kind] = (ST.stuns[kind] || 0) + 1; ST.stunOn[v.team]++; if (wasHolder) ST.holderStuns++; }
  return true;
}
// 360-degree obstacle-, force-field-, and defender-safe Ankle-Breaker Juke solver for carriers
function bestJukeDir(p, foes, threat, atkY, ownY) {
  const solidsL = sight(), dirY = Math.sign(atkY);
  let best = null;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, jx = Math.cos(a), jy = Math.sin(a);
    const m1x = p.x + jx * 1.9, m1y = p.y + jy * 1.9, ex = p.x + jx * 3.85, ey = p.y + jy * 3.85;
    if (!reelFree(m1x, m1y, p.r + 0.35, true, ownY) || !reelFree(ex, ey, p.r + 0.35, true, ownY)) continue;
    if (fieldCross(p.x, p.y, ex, ey, disc.r + 0.18) || diveCrossesOwnGoal(p, jx, jy, ownY)) continue;
    let minF = 14, crossPen = 0;
    for (const q of foes) {
      const fx = q.x + q.vx * 0.24, fy = q.y + q.vy * 0.24;
      minF = Math.min(minF, Math.hypot(fx - ex, fy - ey));
      const qs = Math.hypot(q.vx, q.vy);
      if (q.boostT > 0 || qs > 8) {
        for (const tm of [0.08, 0.16, 0.24]) {
          const px = p.x + jx * SP.juke * tm, py = p.y + jy * SP.juke * tm;
          const qx = q.x + q.vx * tm, qy = q.y + q.vy * tm;
          const dc = Math.hypot(px - qx, py - qy);
          if (dc < 2.2) crossPen += (2.2 - dc) * 5.0;
        }
      }
    }
    let sc = Math.min(minF, 10.5) * 2.4 - crossPen;
    if (threat) {
      const [tx, ty] = norm(p.x - threat.x, p.y - threat.y);
      const dot = jx * tx + jy * ty;
      const perp = Math.abs(jx * -ty + jy * tx);
      sc += perp * 2.8 + Math.max(-0.3, dot) * 1.8;
    }
    if (Math.abs(ex) < HW - 3.6) sc += 1.6;
    sc += (ey - p.y) * dirY * 0.32;
    if (Math.abs(ey - atkY) < 26 && clearBand(ex, ey, 0, atkY, solidsL, 0.45)) sc += 2.0;
    if (!best || sc > best.sc) best = { jx, jy, sc };
  }
  return best;
}
// bots read the same threats a human can see: a boosting enemy rushing in, or a hard disc coming at them, then react after a human-ish delay
function botBlock(p, dt) {
  if (p.stun > 0 || p.boostT > 0 || p.recT > 0) { p.threatT = 0; return; }
  // GOD Face-Deflect & Surgical Reflexes: NEVER waste a block on thin air — verify exact closest-approach impact before raising shield!
  if (p.god) {
    const ownY = p.team === 'A' ? GY : -GY, atkY = -ownY;
    // 1. Incoming fast/fiery enemy disc: snap aim to face it; raise Block Shield ONLY if disc is genuinely on a collision course (perpDist < 1.35m) right at arrival!
    if (disc.holder !== p && !disc.holder && disc.lastTeam && disc.lastTeam !== p.team) {
      const dx = p.x - disc.x, dy = p.y - disc.y, d = Math.hypot(dx, dy) || 1, s = Math.hypot(disc.vx, disc.vy) || 1;
      const along = (disc.vx * dx + disc.vy * dy) / s;
      const perp = Math.abs(disc.vx * dy - disc.vy * dx) / s;
      if (s > 20 && along > 0 && d < 13 && perp < 2.2) {
        aimAt(p, disc.x, disc.y);
        const tArr = Math.max(0, (along - p.r - disc.r) / s);
        const goalieFireCatch = p.role === 'goalie' && inZone(p, p.team) && (disc.overcharge || 0) > 0;
        if (goalieFireCatch && p.blockCd <= 0 && perp < p.r + disc.r + 0.18 && tArr <= 0.14 && d < 10.5) {
          p.blockReq = true;
          return;
        }
      }
    }
    // 2. Incoming enemy dive tackler: Counter-Juke when holding the disc!
    if (disc.holder === p && CFG.dodge && !CFG.diveDrop && p.boostCd <= 0 && !atHome(p)) {
      let closeRam = null, bestT = 9;
      for (const q of P) {
        if (q.team === p.team || q.stun > 0) continue;
        const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) || 1;
        if (q.boostT > 0) {
          const qs = Math.hypot(q.vx, q.vy) || 1;
          const along = (q.vx * dx + q.vy * dy) / qs;
          const perp = Math.abs(q.vx * dy - q.vy * dx) / qs;
          const tImp = Math.max(0, (along - p.r - q.r) / qs);
          if (along > 0 && perp < p.r + q.r + 0.30 && d < 5.2 && q.boostT >= tImp - 0.01 && tImp < bestT) { bestT = tImp; closeRam = q; }
        } else if (q.windT > 0 && q.windT <= 0.08 && d < 4.4) {
          const dot = (q.aimx * dx + q.aimy * dy) / d;
          if (dot > 0.85 && 0.16 < bestT) { bestT = 0.16; closeRam = q; }
        }
      }
      if (closeRam && bestT <= 0.24) {
        const foes = P.filter((q) => q.team !== p.team && q.stun <= 0);
        const best = bestJukeDir(p, foes, closeRam, atkY, ownY);
        if (best) { p.jukeDir = [best.jx, best.jy]; p.aimx = best.jx; p.aimy = best.jy; p.boostReq = true; p.charging = false; p.charge = 0; p.throwReq = false; return; }
      }
    }
    return;
  }
  let threat = false, rammer = null;
  if (CFG.block && p.blockCd <= 0 && p.blockT <= 0 || CFG.dodge && !CFG.diveDrop && disc.holder === p && p.boostCd <= 0) {
    for (const q of P) { if (q.team === p.team || (q.boostT <= 0 && q.windT <= 0)) continue; const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) || 1; if (d < CFG.threatR && (q.windT > 0 ? (q.aimx * dx + q.aimy * dy) / d > 0.72 && d < 5.5 : (q.vx * dx + q.vy * dy) / d > 2.6 && d < 6.5)) { threat = true; rammer = q; } }
    if (!disc.holder && disc.lastTeam && disc.lastTeam !== p.team) { const dx = p.x - disc.x, dy = p.y - disc.y, d = Math.hypot(dx, dy) || 1, s = Math.hypot(disc.vx, disc.vy) || 1; if (s > CFG.discStunSpeed && d < 7.5 && (disc.vx * dx + disc.vy * dy) / (d * s) > 0.85) threat = true; }
  }
  if (!threat) { p.threatT = 0; p.skillRoll = Math.random() < p.skill; return; }
  p.threatT += dt;
  if (!p.skillRoll || p.threatT <= p.react) return;
  if (rammer && CFG.dodge && disc.holder === p && p.boostCd <= 0 && p.dodgePref && !atHome(p)) { // crisp upright juke sidestep across the rammer's line!
    const ownY = p.team === 'A' ? GY : -GY;
    const dx = p.x - rammer.x, dy = p.y - rammer.y, d = Math.hypot(dx, dy) || 1, side = Math.sign(rammer.vx * dy - rammer.vy * dx) || 1;
    const jx = -dy / d * side, jy = dx / d * side;
    if (!diveCrossesOwnGoal(p, jx, jy, ownY)) { p.jukeDir = [jx, jy]; p.aimx = jx; p.aimy = jy; p.boostReq = true; return; }
  }
  if (disc.holder !== p && CFG.block && p.blockCd <= 0 && p.blockT <= 0) p.blockReq = true;
}
const humanInput = (p, dt) => onHumanInput(p, dt);
function controls(p, dt) {
  if (p.remote) { const n = p.net; p.inx = n.ix; p.iny = n.iy; p.aimx = n.ax; p.aimy = n.ay; p.spin = n.sp || 0; } // a player on another machine: their last stick, aim and curve spin
  else if (p.human && !AUTO) humanInput(p, dt);
  else if (G.mode === 'play') { ai(p, dt); botBlock(p, dt); p.guarding = false; if (disc.holder === p) { guardCarry(p); if (p.throwReq && flightIntoOwnGoal(p, p.aimx, p.aimy, throwSpeed(p.charge), p.spin || 0)) { p.throwReq = false; p.charging = false; p.charge = 0; p.spin = 0; p.pass = null; p.shot = null; p.planT = 0; } } const k = p.guarding ? 1 : 1 - Math.exp(-14 * dt); p.sx = (p.sx || 0) + (p.inx - (p.sx || 0)) * k; p.sy = (p.sy || 0) + (p.iny - (p.sy || 0)) * k; p.inx = p.sx; p.iny = p.sy; } else { p.inx = p.iny = 0; p.sx = p.sy = 0; } // bots ease their stick like a thumb would, except when braking off their own goal line
  if (p.stun > 0 || G.mode !== 'play') { p.charging = false; p.charge = 0; p.throwReq = false; p.boostReq = false; p.blockReq = false; return; }
  if (p.boostT > 0 || p.recT > 0) { p.charging = false; p.charge = 0; p.throwReq = false; p.blockReq = false; p.boostReq = false; p.windT = 0; return; } // mid-dive: committed, nothing else works
  if (p.windT > 0) { // bot rush wind-up: plant, stare at the target, then launch; cancelled if we caught the disc or target gets protected
    const v = p.windV; p.windT -= dt; p.vx *= Math.exp(-5 * dt); p.vy *= Math.exp(-5 * dt); p.inx = p.iny = 0;
    if (disc.holder === p || !v || v.stun > 0 || v.blockT > 0 || v.imm > 0 || p.blockT > 0 || atHome(v)) p.windT = 0;
    else { const [lx, ly] = lungePoint(p, v); aimAt(p, lx, ly); if (p.windT <= 0) p.boostReq = true; }
  }
  if (CFG.diveDrop && disc.holder === p && (!p.human || AUTO)) p.boostReq = false; // bots never deliberately dive-fumble the disc they just caught
  if (p.blockReq) { doBlock(p); p.blockReq = false; }
  if (p.boostReq) { doBoost(p); p.boostReq = false; }
  if (p.charging && disc.holder === p) {
    const prevC = p.charge;
    p.charge = Math.min(1, p.charge + dt);
    if (p.charge >= 1 && !p.overFired) { p.overFired = true; p.overT = 0.28; if (prevC < 1) sfx('overcharge', p.x, p.y); }
    else if (p.overT > 0) p.overT = Math.max(0, p.overT - dt);
  } else { p.overT = 0; p.overFired = false; }
  if (p.throwReq) { throwDisc(p); p.throwReq = false; p.charging = false; p.charge = 0; p.overT = 0; p.overFired = false; }
}

function movePlayer(p, dt) {
  p.ox = p.x; p.oy = p.y;
  p.boostCd = Math.max(0, p.boostCd - dt);
  p.slipT = Math.max(0, (p.slipT || 0) - dt);
  p.trickBoostT = Math.max(0, (p.trickBoostT || 0) - dt);
  p.fakeT = Math.max(0, (p.fakeT || 0) - dt);
  if (p.freeSolar && (disc.holder !== p || !inZone(p, p.team))) p.freeSolar = false;
  { const wasJ = (p.jukeT || 0) > 0; p.jukeT = Math.max(0, (p.jukeT || 0) - dt); if (wasJ && p.jukeT <= 0) { p.vx *= 0.65; p.vy *= 0.65; } } // crisp landing brake after hop so juke is a snappy sidestep, never a lingering speed boost!
  { const air = p.boostT > 0; p.boostT = Math.max(0, p.boostT - dt); if (air && p.boostT <= 0) { p.recMax = (p.diveHit ? CFG.diveRecHit : CFG.diveRec) + (p.jukePenalty || 0); p.recT = p.recMax; p.diveHit = false; p.jukePenalty = 0; } p.recT = Math.max(0, p.recT - dt); } p.grabCd = Math.max(0, p.grabCd - dt); p.blockT = Math.max(0, p.blockT - dt);   p.blockCd = Math.max(0, p.blockCd - dt); p.imm = Math.max(0, p.imm - dt); p.ramWait = Math.max(0, p.ramWait - dt);
  const wasStunned = p.stun > 0; p.stun = Math.max(0, p.stun - dt); if (wasStunned && p.stun <= 0) p.imm = CFG.imm;
  const ld = laneDir(p), withLane = ld !== 0 && p.stun <= 0 && p.blockT <= 0 && p.recT <= 0 && (p.iny * ld > 0.25 || p.vy * ld > 2.5);
  p.inTurbo = withLane;
  if (withLane) p.turboHold = 0.28; else if ((p.turboHold || 0) > 0) p.turboHold = Math.max(0, p.turboHold - dt);
  const live = p.stun <= 0 && G.mode === 'play' && p.blockT <= 0 && p.boostT <= 0 && p.recT <= 0 && p.jukeT <= 0;
  const turboAdd = withLane ? 3.8 : (p.turboHold || 0) > 0 ? 3.8 * (p.turboHold / 0.28) : 0;
  const trickMul = (p.trickBoostT || 0) > 0 ? 1.22 : 1;
  const cap = ((disc.holder === p ? SP.capHold : SP.cap) + turboAdd) * trickMul * ((p.slipT || 0) > 0 ? 0.45 : 1);
  if (p.stun > 0 && p.pushT <= 0) {
    if ((p.ovHitT || 0) > 0) { p.ovHitT = Math.max(0, p.ovHitT - dt); const f = Math.exp(-5.5 * dt); p.vx *= f; p.vy *= f; }
    else { p.vx = p.vy = 0; }
    p.jukeT = 0;
  }
  if (p.blockT > 0) { const f = Math.exp(-2 * dt); p.vx *= f; p.vy *= f; }
  if (p.recT > 0) { const f = Math.exp(-SP.slide * dt); p.vx *= f; p.vy *= f; } // skidding along the floor after the leap
  if ((G.mode === 'goal' || G.mode === 'report' || G.mode === 'final') && p.stun <= 0) { const f = Math.exp(-9 * dt); p.vx *= f; p.vy *= f; p.boostT = Math.min(p.boostT, 0.01); p.jukeT = 0; } // after a goal everyone plants their feet (and dances), no sliding
  if (live) {
    const os = Math.hypot(p.vx, p.vy);
    // Pure grippy direct steering on AND off purple turbo lanes (only recoil pushback > cap + 0.6 uses brief momentum decay!)
    if (os <= cap + 0.6 || withLane || (p.turboHold || 0) > 0) {
      const tx = p.inx * cap, ty = p.iny * cap, dx = tx - p.vx, dy = ty - p.vy, d = Math.hypot(dx, dy), step = (p.inx || p.iny ? (withLane ? 125 : SP.accel) : SP.coast) * dt;
      if (d <= step) { p.vx = tx; p.vy = ty; } else { p.vx += dx / d * step; p.vy += dy / d * step; }
    } else {
      const nvx = p.vx + p.inx * SP.thrust * dt, nvy = p.vy + p.iny * SP.thrust * dt, ns = Math.hypot(nvx, nvy);
      if (ns > os) { const k = os / ns; p.vx = nvx * k; p.vy = nvy * k; } else { p.vx = nvx; p.vy = nvy; }
    }
  }
  const sp = Math.hypot(p.vx, p.vy);
  if (sp > cap && p.boostT <= 0 && p.jukeT <= 0) { const ns = cap + (sp - cap) * Math.exp(-SP.drag * dt); p.vx *= ns / sp; p.vy *= ns / sp; }
  p.x += p.vx * dt; p.y += p.vy * dt;
  const hit = collideStatic(p, 0.35, false); if (hit > 8) sfx('thud', p.x, p.y, hit);
  if (p.pushT > 0) { p.pushT = Math.max(0, p.pushT - dt); const u = 1 - p.pushT / 0.4, e = 1 - (1 - u) ** 3; p.x = p.px0 + (p.px1 - p.px0) * e; p.y = p.py0 + (p.py1 - p.py0) * e; if (p.pushT <= 0) { p.vx = p.pvx; p.vy = p.pvy; } else p.vx = p.vy = 0; }
  else if (p.lock && ZN[p.lock].lock) { const cy = zoneY(p.lock), R = BUBBLE + p.r, d = Math.hypot(p.x, p.y - cy); if (d < R) { const nx = d > 0.01 ? p.x / d : 0, ny = d > 0.01 ? (p.y - cy) / d : -Math.sign(cy), vn = p.vx * nx + p.vy * ny; p.x = nx * R; p.y = cy + ny * R; if (vn < 0) { p.vx -= vn * nx; p.vy -= vn * ny; } } } // a player the wave threw out meets a wall at the line until the disc leaves
}
function collidePlayers() {
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    const a = P[i], b = P[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), rr = a.r + b.r;
    if (d >= rr || d === 0) continue;
    const nx = dx / d, ny = dy / d, ov = rr - d;
    a.x -= nx * ov / 2; a.y -= ny * ov / 2; b.x += nx * ov / 2; b.y += ny * ov / 2;
    const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (rv < 0) { const j2 = -(1.6) * rv / 2; a.vx -= j2 * nx; a.vy -= j2 * ny; b.vx += j2 * nx; b.vy += j2 * ny; }
    if (a.team !== b.team) {
      const ram = (att, def, ax, ay) => {
        if ((def.jukeT || 0) > 0.03) return;
        if (stunPlayer(def, CFG.stun, -ax, -ay, 'ram', att)) { att.diveHit = true; att.boostT = Math.min(att.boostT, 0.05); } // a dive that lands a tackle pops straight back up
      };
      if (a.boostT > 0 && b.boostT <= 0) ram(a, b, -nx, -ny);
      else if (b.boostT > 0 && a.boostT <= 0) ram(b, a, nx, ny);
    }
  }
}

// per-drive stats for the score report (off in the lab, which only needs the sim)
let RP = null;
function rpNew() { RP = AUTO || MENU ? null : { t: 0, acc: 0, pacc: 0, poss: P.map(() => 0), throws: P.map(() => 0), passes: P.map(() => 0), tl: [], path: [], chain: [], ev: [], lastSteal: -9, bounces: 0, last: -1, prev: -1 }; }
function rpEv(k, p, extra) { if (MT[k]) MT[k][p.team]++; RP.ev.push({ k, t: RP.t, x: p.x, y: p.y, team: p.team, ...extra }); if (RP.ev.length > 80) RP.ev.shift(); } // throw, pass (a teammate catches it) or steal (the other team takes it), for the recap map
function rpTouch(p) { if (!RP) return; const i = P.indexOf(p); if (i === RP.last) return; if (RP.last >= 0 && P[RP.last].team === p.team) { RP.prev = RP.last; RP.passes[RP.last]++; rpEv('pass', p); const ps = ensurePStat(P[RP.last]); if (ps) ps.passes++; } else { RP.prev = -1; if (RP.last >= 0 && RP.t - RP.lastSteal >= 0.7) { rpEv('steal', p); RP.lastSteal = RP.t; const ps = ensurePStat(p); if (ps) ps.steals++; } } RP.last = i; RP.chain.push(i); if (RP.chain.length > 24) RP.chain.shift(); }
function rpThrow(p) { if (!RP) return; rpTouch(p); RP.throws[P.indexOf(p)]++; rpEv('throw', p, { ax: p.aimx, ay: p.aimy }); }
function rpTick(dt) {
  if (!RP) return; RP.t += dt; const h = disc.holder ? P.indexOf(disc.holder) : -1;
  if (h >= 0) RP.poss[h] += dt; RP.pacc += dt;
  if (RP.pacc >= 0.12) { RP.pacc -= 0.12; RP.path.push([disc.x, disc.y, h >= 0 ? P[h].team : disc.lastTeam || '-', h >= 0 ? 1 : 0]); if (RP.path.length > 300) RP.path.shift(); } // the 4th value: 1 while a player carries the disc, 0 while it is in flight (a pass or a loose disc)
}
const BOT_NAMES = ['BLAZE', 'NOVA', 'VEX', 'ZIP', 'ORBIT', 'ECHO', 'PIXEL', 'RIFT', 'COMET', 'FLUX', 'GLITCH', 'HALO', 'JOLT', 'KIRA', 'LUMEN', 'MOXIE', 'NEON', 'ONYX', 'PULSE', 'QUARK', 'RUNE', 'SPARK', 'TURBO', 'VOLT', 'WISP', 'ZEPHYR'];
function nameBots() { // every bot gets its own callsign, so the recap can say who actually did it
  const pool = BOT_NAMES.slice().sort(() => Math.random() - 0.5), used = new Set(P.map((p) => p.name && p.name.toUpperCase()));
  for (const p of P) if (!p.human && !p.name) { let n = pool.shift() || 'BOT' + (P.indexOf(p) + 1); while (used.has(n) && pool.length) n = pool.shift(); used.add(n); p.callsign = n; }
}
const myName = () => { try { return (localStorage.getItem('ll-name') || '').trim().toUpperCase().slice(0, 14) || 'YOU'; } catch { return 'YOU'; } };
const repName = (p) => p.name ? p.name.toUpperCase() : p.human ? myName() : p.callsign || (p.role === 'goalie' ? 'GOALIE' : (p.persona || 'STRIKER').toUpperCase());
function mkReport(team, pts, far, own) {
  const r = RP, sc = r.last, ok = sc >= 0 && P[sc].team === team, as = ok && r.prev >= 0 && P[r.prev].team === team ? r.prev : -1, chain = [];
  for (let k = r.chain.length - 1; k >= 0 && chain.length < 4 && P[r.chain[k]].team === P[sc >= 0 ? sc : 0].team; k--) chain.unshift(r.chain[k]);
  const path = [...r.path, [disc.x, disc.y, team, 0]]; let carried = 0, passed = 0;
  for (let i = 1; i < path.length; i++) { const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]); if (path[i][3]) carried += d; else passed += d; }
  return { team, pts, far, own, bank: disc.bank > 0, scorer: sc, assist: as, chain, t: r.t, passes: r.passes.reduce((s, v, i) => s + (P[i].team === team ? v : 0), 0), carried, passed, path, ev: r.ev.filter((e) => r.t - e.t <= 35), bounces: r.bounces, names: P.map(repName), teams: P.map((p) => p.team), score: { ...G.score } };
}

function scoreGoal(side, cx = 0) { // side +1: disc went through the bottom goal (orange scores); -1: top goal (cyan scores); cx: where on the line it crossed
  const team = side < 0 ? 'A' : 'B', gy = side * BUBBLE_Y, own = !!disc.lastTeam && disc.lastTeam !== team, far = !own && Math.hypot(disc.fromX, disc.fromY - gy) > BUBBLE, pts = far ? 3 : 2; // the goal counts from either side, and an own goal still scores for the other team
  if (own) (MT.ownLog = MT.ownLog || []).push({ t: +G.clock.toFixed(1), cause: disc.holder ? 'carry' : G.clock - (disc.fieldAt || -9) < 1.5 ? 'field' : disc.kind || 'loose', who: (disc.holder || disc.thrower || {}).role, team: disc.lastTeam, x: +disc.x.toFixed(1), y: +disc.y.toFixed(1) });
  G.score[team] += pts; if (far) MT.long[team]++; if (!own) { const sd = Math.hypot(disc.fromX - cx, disc.fromY - side * GY); if (sd > MT.longest[team]) MT.longest[team] = +sd.toFixed(1); }
  const scorer = (!own && disc.thrower && disc.thrower.team === team) ? disc.thrower : (RP && RP.last >= 0 && P[RP.last]?.team === team ? P[RP.last] : P.find((q) => q.team === team && q.human) || P.find((q) => q.team === team));
  const teamNm = team === 'A' ? 'CYAN' : 'ORANGE', scNm = scorer ? repName(scorer) : teamNm;
  const gTags = []; if (far) gTags.push('LONG SHOT'); if (disc.overcharge) gTags.push('🔥 SOLAR'); if (disc.bank > 0 && !own) gTags.push('BANK SHOT'); if (own) gTags.push('OWN GOAL');
  G.mode = 'goal'; G.t = AUTO ? 1.85 : MENU ? 3.2 : TRAIN ? 1.8 : 1.75;
  G.msg = own ? `${teamNm} +${pts} OWN GOAL` : `${scNm} (${teamNm}) SCORES +${pts}${gTags.length ? ' · ' + gTags.join(' · ') : ''}`;
  G.msgT = G.t; G.next = side; G.rep = RP ? mkReport(team, pts, far, own) : null; sfx('goal', 0, side * GY, pts);
  if (!MENU && !TRAIN && !own) {
    const ps = ensurePStat(scorer);
    if (ps) { ps.goals++; ps.pts += pts; if (far) ps.longs++; const sd = +Math.hypot(disc.fromX - cx, disc.fromY - side * GY).toFixed(1); if (sd > ps.longest) ps.longest = sd; }
    if (RP && RP.prev >= 0 && P[RP.prev]?.team === team && P[RP.prev] !== scorer) { const aps = ensurePStat(P[RP.prev]); if (aps) aps.ast++; }
  }
  if (ST) { ST.goals++; ST.goalPts += pts; ST.pts[team] += pts; ST.goalsBy[team]++; if (far) ST.longGoals++; if (disc.bank > 0) ST.bankGoals++; ST.goalTimes.push(ST.playT); }
  disc.holder = null; disc.vx = disc.vy = 0; disc.x = cx; disc.y = side * GY; disc.frozen = true; // the disc stops dead on the line where it scored and stays put until the next round
}

function moveDisc(dt) {
  if (disc.frozen) return;
  if (disc.holder) {
    const p = disc.holder, fresh = disc.hp !== p, grabX = disc.x, grabY = disc.y; let py0 = disc.y, px0 = disc.x; disc.hp = p; disc.x = p.x + p.aimx * (p.r + disc.r - 0.05); disc.y = p.y + p.aimy * (p.r + disc.r - 0.05); disc.vx = p.vx; disc.vy = p.vy; disc.fromX = p.x; disc.fromY = p.y;
    if (fresh) { py0 = disc.y; px0 = disc.x; } // picking the disc up snaps it in front of the carrier: that jump is not a goal-line crossing
    // carrying the disc through either goal scores immediately in BOTH directions (front-to-back or back-to-front), own goals included — ONLY when the disc itself crosses the goal line, with no invisible walls
    if (G.mode === 'play') for (const s of [-1, 1]) { const gy = s * GY;
      if ((py0 - gy) * (disc.y - gy) < 0 && py0 !== disc.y) { const x = px0 + (disc.x - px0) * ((gy - py0) / (disc.y - py0)); if (Math.abs(x) < GW - 0.1) { disc.lastTeam = p.team; disc.fromX = x; disc.fromY = gy; scoreGoal(s, x); return; } } }
    // force fields let the player glide through but block a carried disc in BOTH directions — checked against grabX/grabY too so a rapid hand-off or grab snap can NEVER pull the disc through glass
    const fc = G.mode === 'play' ? (fieldCross(grabX, grabY, disc.x, disc.y, disc.r) || fieldCross(p.x, p.y, disc.x, disc.y, disc.r)) : null;
    if (fc) {
      disc.x = fc.px; disc.y = fc.py;
      const vn = disc.vx * fc.nx + disc.vy * fc.ny;
      if (vn < 0) { disc.vx -= (1 + CFG.wallRest) * vn * fc.nx; disc.vy -= (1 + CFG.wallRest) * vn * fc.ny; }
      const vn2 = disc.vx * fc.nx + disc.vy * fc.ny; if (vn2 < 4) { disc.vx += (4 - vn2) * fc.nx; disc.vy += (4 - vn2) * fc.ny; }
      disc.holder = null; disc.lastTeam = p.team; disc.thrower = p; disc.throwT = 0; disc.fromX = p.x; disc.fromY = p.y; disc.bank = 0; p.charging = false; p.charge = 0; p.grabCd = 0.25; disc.fieldAt = G.clock;
      if (ST) { ST.drops++; ST.lastRel = 'field'; }
      sfx('field', disc.x, disc.y);
    }
  } else {
    disc.throwT += dt; disc.hp = null;
    const f = Math.exp(-0.03 * dt); disc.vx *= f; disc.vy *= f;
    const sp = Math.hypot(disc.vx, disc.vy), maxSp = disc.overcharge ? 74 : 60; if (sp > maxSp) { disc.vx *= maxSp / sp; disc.vy *= maxSp / sp; }
    // sub-step fast discs so a hard throw can never tunnel through a thin force field or pole in either direction
    const sub = Math.min(5, Math.max(1, Math.ceil(Math.hypot(disc.vx, disc.vy) * dt / 0.2))), sdt = dt / sub;
    let maxHit = 0;
    for (let k = 0; k < sub; k++) {
      applyCurve(disc, sdt);
      const py = disc.y; disc.x += disc.vx * sdt; disc.y += disc.vy * sdt;
      if (G.mode === 'play') for (const s of [-1, 1]) { const gy = s * GY; if ((py - gy) * (disc.y - gy) < 0 && py !== disc.y) { const t = (gy - py) / (disc.y - py), x = disc.x - disc.vx * sdt * (1 - t); if (Math.abs(x) < GW - 0.1) { scoreGoal(s, x); return; } } }
      maxHit = Math.max(maxHit, collideStatic(disc, disc.overcharge >= 2 ? 0.84 : CFG.wallRest, true));
    }
    if (maxHit > 4) { if (disc.overcharge > 1) disc.overcharge = 1; sfx('wall', disc.x, disc.y, maxHit); if (RP) RP.bounces++; }
    if (disc.overcharge && Math.hypot(disc.vx, disc.vy) <= throwSpeed(1)) disc.overcharge = 0;
  }
  if (G.mode === 'play' && !disc.holder) {
    const sp = Math.hypot(disc.vx, disc.vy);
    for (const p of P) {
      const d = Math.hypot(p.x - disc.x, p.y - disc.y);
      if (d > p.r + disc.r + 0.12 + (p.boostT > 0 ? CFG.diveReach : 0)) continue; // a diver reaches farther
      if (fieldCross(p.x, p.y, disc.x, disc.y, 0.05)) continue; // cannot reach through a force field to grab a disc on the other side!
      const [nx, ny] = norm(disc.x - p.x, disc.y - p.y);
      if (p.stun > 0) { const vn = disc.vx * nx + disc.vy * ny; if (vn < 0) { disc.vx -= 1.5 * vn * nx; disc.vy -= 1.5 * vn * ny; } continue; }
      const ownThrow = disc.thrower === p && disc.throwT < 0.6;
      if (ownThrow || p.grabCd > 0) continue;
      const facing = p.aimx * nx + p.aimy * ny > CFG.faceDot;
      // GOALIE PERFECT-CATCH COUNTER-LAUNCH: ONLY on opposing team's FIERY shot inside your 2-pt box within 0.16s (no block shield needed!)
      if (p.team !== disc.lastTeam && disc.overcharge > 0 && inZone(p, p.team) && (G.clock - (p.catchAt ?? -9)) <= 0.16) {
        p.catchAt = -9; p.freeSolar = true; p.freeSolarSp = Math.max(66, Math.min(74, Math.round(sp)));
        if (!MENU && !TRAIN) { const ps = ensurePStat(p); MT.save[p.team]++; if (ps) ps.saves++; }
        disc.holder = p; disc.lastTeam = p.team; disc.thrower = null; disc.spin = 0; disc.chain = 0; disc.oneTimer = 0; disc.overcharge = 0; disc.dropPass = null;
        p.charge = 0; p.overT = 0; p.overFired = false; p.spin = 0; p.imm = Math.max(p.imm, CFG.grabImm);
        sfx('parry', p.x, p.y); sfx('overcharge', p.x, p.y); rpTouch(p);
        if (ST) ST.parries++;
        break;
      }
      if (sp > CFG.discStunSpeed && p.team !== disc.lastTeam && (p.blockT > 0 || (!facing && p.boostT <= 0))) { // a fast disc flattens anyone who isn't looking at it
        const vn = disc.vx * nx + disc.vy * ny;
        if (p.blockT > 0) {
          const ownY = p.team === 'A' ? GY : -GY, onTarget = !!goalForecast(ownY, -Math.sign(ownY), 1.6);
          if (!MENU && !TRAIN) { const ps = ensurePStat(p); if (onTarget) { MT.save[p.team]++; if (ps) ps.saves++; } else { MT.block[p.team]++; if (ps) ps.blocks++; } }
          // GOALIE PERFECT-CATCH COUNTER-LAUNCH: ONLY on opposing team's FIERY shot at goal! Absorbs that exact fiery speed while staying inside your 2-pt box!
          if (disc.overcharge > 0 && inZone(p, p.team) && (G.clock - (p.blockAt ?? -9)) <= 0.16) {
            p.blockT = 0; p.freeSolar = true; p.freeSolarSp = Math.max(66, Math.min(74, Math.round(sp)));
            disc.holder = p; disc.lastTeam = p.team; disc.thrower = null; disc.spin = 0; disc.chain = 0; disc.oneTimer = 0; disc.overcharge = 0; disc.dropPass = null;
            p.charge = 0; p.overT = 0; p.overFired = false; p.spin = 0; p.imm = Math.max(p.imm, CFG.grabImm);
            sfx('parry', p.x, p.y); sfx('overcharge', p.x, p.y); rpTouch(p);
            if (ST) ST.parries++;
            break;
          }
          if (vn < 0) { disc.vx -= 1.9 * vn * nx; disc.vy -= 1.9 * vn * ny; } disc.lastTeam = p.team; disc.thrower = null; if (ST) ST.parries++; sfx('parry', p.x, p.y); continue;
        } // a parry sends it back as yours
        const wasOv = !!disc.overcharge;
        const stunDur = wasOv ? CFG.stun * 1.38 : CFG.stun;
        stunPlayer(p, stunDur, -nx, -ny, 'disc', disc.thrower);
        if (wasOv) {
          // Heavy fiery impact knockback skid (~1.6 m) without flying wildly across the court
          const [ux, uy] = norm(disc.vx, disc.vy);
          p.vx = ux * 10.2; p.vy = uy * 10.2; p.ovHitT = 0.32;
          disc.overcharge = 0;
        }
        if (vn < 0) { disc.vx -= 1.6 * vn * nx; disc.vy -= 1.6 * vn * ny; } disc.lastTeam = null; continue;
      }
      if (sp > CFG.discStunSpeed && facing && p.team !== disc.lastTeam && p.boostT <= 0 && CFG.faceDeflect) { // looking at a fast enemy disc lets you knock it away, but not hold it
        const ownY = p.team === 'A' ? GY : -GY, onTarget = !!goalForecast(ownY, -Math.sign(ownY), 1.6);
        if (!MENU && !TRAIN) { const ps = ensurePStat(p); if (onTarget) { MT.save[p.team]++; if (ps) ps.saves++; } else { MT.block[p.team]++; if (ps) ps.blocks++; } }
        const vn = disc.vx * nx + disc.vy * ny; if (vn < 0) { disc.vx -= 1.7 * vn * nx; disc.vy -= 1.7 * vn * ny; } disc.lastTeam = null; disc.thrower = null; p.grabCd = 0.25; sfx('parry', p.x, p.y); continue;
      }
      if (!MENU && !TRAIN && disc.lastTeam && disc.lastTeam !== p.team && sp > 9) {
        const ownY = p.team === 'A' ? GY : -GY, onTarget = !!goalForecast(ownY, -Math.sign(ownY), 1.6);
        const ps = ensurePStat(p);
        if (onTarget) { MT.save[p.team]++; if (ps) ps.saves++; }
        else if (sp > 14 && (disc.throwT || 0) < 1.35) { MT.block[p.team]++; if (ps) ps.blocks++; }
      }
      if (p.boostT > 0) { p.diveHit = true; p.boostT = Math.min(p.boostT, 0.05); p.vx *= 0.42; p.vy *= 0.42; p.trickBoostT = Math.max(p.trickBoostT || 0, 0.55); } // dive catch pops straight up with a crisp breakaway micro-boost!
      // Fiery Overcharge Energy Absorption: catching face-on pushes you back cleanly (~1.5 m), catching in-stride carries you smoothly (~12-13.8 m/s)!
      if (disc.overcharge && sp > 36) {
        const [ux, uy] = norm(disc.vx, disc.vy), heat = Math.max(0.25, Math.min(1, (sp - 38) / 32));
        const pSp = Math.hypot(p.vx, p.vy), dot = pSp > 0.8 ? (p.vx * ux + p.vy * uy) / pSp : 0;
        const creaseSafe = inZone(p, p.team) ? 0.42 : 1.0; // never shove a keeper behind their own goal line
        if (dot > 0.25) {
          const carrySp = (SP.capHold + 2.4 + 2.8 * heat) * (creaseSafe < 1 ? 0.85 : 1);
          p.vx = p.vx * 0.35 + ux * carrySp * 0.85; p.vy = p.vy * 0.35 + uy * carrySp * 0.85;
        } else {
          const push = (6.2 + 5.2 * heat) * creaseSafe;
          p.vx = p.vx * 0.25 + ux * push; p.vy = p.vy * 0.25 + uy * push;
        }
        p.ovAbsorbT = 0.3;
      }
      p.windT = 0; p.boostReq = false; // catching the disc cancels any pending tackle lunge!
      p.gotFrom = disc.thrower && disc.thrower.team === p.team && disc.thrower !== p ? disc.thrower : null; p.chain = p.gotFrom ? (p.gotFrom.chain || 0) + 1 : 0; // who threw it to me, and how many passes this possession
      // catching a fast teammate pass (>= 20 m/s) primes an escalating CHAIN SHOT redirect for 0.48 s — every chain GAINS speed!
      const gotDrop = disc.dropPass === p.team && disc.thrower && disc.thrower !== p;
      if ((p.gotFrom && sp >= 20) || gotDrop) { p.oneTimerAt = G.clock; p.oneTimerSp = gotDrop ? 44 : Math.min(64, sp); p.chainCount = (disc.chain || 0) + 1; } else { p.oneTimerAt = -9; p.chainCount = 0; }
      p.stealAt = disc.lastTeam && disc.lastTeam !== p.team ? G.clock : -9;
      disc.holder = p; disc.lastTeam = p.team; disc.thrower = null; disc.spin = 0; disc.chain = 0; disc.oneTimer = 0; disc.overcharge = 0; disc.dropPass = null; p.charge = 0; p.overT = 0; p.overFired = false; p.fakedGoalie = false; p.spin = 0; p.imm = Math.max(p.imm, CFG.grabImm); sfx('grab', p.x, p.y); rpTouch(p);
      if (ST) {
        ST.grabs++; { let nr = 99; for (const q of P) if (q.team !== p.team) nr = Math.min(nr, Math.hypot(q.x - p.x, q.y - p.y)); ST.grabNear.push(nr); }
        if (ST.lastHolderTeam !== p.team) { if (ST.lastHolderTeam) { ST.turnovers++; ST.ends[ST.lastRel] = (ST.ends[ST.lastRel] || 0) + 1; ST.possLens.push(ST.playT - ST.possStart); ST.possPasses.push(ST.curPasses); } ST.poss++; ST.possStart = ST.playT; ST.curPasses = 0; }
        else if (ST.lastHolder && ST.lastHolder !== p) { ST.passes++; ST.curPasses++; }
        ST.lastHolderTeam = p.team; ST.lastHolder = p;
      }
      break;
    }
  }
}

// ---------------------------------------------------------------- bots
// bots look a few metres ahead and bend wide around anything solid (and around force fields and their own goal mouth when carrying the disc)
function rayClear(x, y, a, len, r, carry = false, ownY = 0) { const c = Math.cos(a), s = Math.sin(a); for (let d = 0.75; d <= len + 0.01; d += 0.75) if (!reelFree(x + c * d, y + s * d, r, carry, ownY)) return false; return true; }
function detour(p, tx, ty) {
  const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy); if (d < 1.4 || p.boostT > 0 || p.recT > 0) return [tx, ty];
  const a0 = Math.atan2(dy, dx), len0 = Math.min(d, 7), carry = disc.holder === p, ownY = carry ? (p.team === 'A' ? GY : -GY) : 0, r = p.r + (carry ? 0.55 : 0.35);
  if (p.dvT === undefined || G.clock - p.dvT > (p.god ? 0.14 : 0.16) || G.clock < p.dvT || p.dvC !== carry) {
    p.dvT = G.clock; p.dvC = carry; p.dvLen = len0;
    if (rayClear(p.x, p.y, a0, len0, r, carry, ownY)) { p.dvO = 0; }
    else {
      const first = p.dvO > 0 ? 1 : p.dvO < 0 ? -1 : (p.vx * -dy + p.vy * dx) >= 0 ? 1 : -1;
      let pick = null, pickLen = len0;
      for (const rTry of [r, p.r + 0.08]) {
        for (const tryLen of [len0, Math.min(d, 3.6), Math.min(d, 2.0)]) {
          for (let o = 0.28; o <= 3.1 && pick === null; o += 0.28) {
            for (const sg of [first, -first]) {
              if (rayClear(p.x, p.y, a0 + sg * o, tryLen, rTry, carry, ownY)) { pick = sg * o; pickLen = tryLen; break; }
            }
          }
          if (pick !== null) break;
        }
        if (pick !== null) break;
      }
      p.dvO = pick === null ? 0 : pick; p.dvLen = pickLen;
    }
  }
  if (!p.dvO) return [tx, ty];
  const a = a0 + p.dvO, L = p.dvLen || len0; return [p.x + Math.cos(a) * L, p.y + Math.sin(a) * L];
}
function steer(p, tx, ty, maxV = 9, k = 2.4) {
  const carry = disc.holder === p, ownY = carry ? (p.team === 'A' ? GY : -GY) : 0, mr = p.r + (carry ? 0.42 : 0.18);
  // Committed stuck-escape glide: smoothly clear block/wall corners for 0.32s instead of oscillating back in 1 frame later!
  if ((p.escT || 0) > 0 && p.escPt) {
    p.escT -= 1 / 60;
    if (Math.hypot(p.escPt[0] - p.x, p.escPt[1] - p.y) > 0.7 && reelFree(p.escPt[0], p.escPt[1], mr, carry, ownY)) {
      tx = p.escPt[0]; ty = p.escPt[1];
    } else { p.escT = 0; p.escPt = null; }
  }
  if (!reelFree(tx, ty, mr, carry, ownY)) for (const f of [0.8, 0.6, 0.4, 0.2]) { const x = p.x + (tx - p.x) * f, y = p.y + (ty - p.y) * f; if (reelFree(x, y, mr, carry, ownY)) { tx = x; ty = y; break; } } // never aim into a wall, block, or (while carrying) a force field or own goal mouth
  [tx, ty] = detour(p, tx, ty);
  // Subtle dynamic body-separation so GOD teammates never jam chest-to-chest in pillar gaps!
  if (p.god && Math.hypot(tx - p.x, ty - p.y) > 1.4 && p.role !== 'goalie') {
    const [ux, uy] = norm(tx - p.x, ty - p.y);
    for (const q of P) {
      if (q === p || q.team !== p.team || q.stun > 0) continue;
      const qx = q.x - p.x, qy = q.y - p.y, qd = Math.hypot(qx, qy);
      if (qd > 0.2 && qd < 2.2 && (qx * ux + qy * uy) / qd > 0.78) {
        const sd = Math.sign(ux * qy - uy * qx) || 1;
        const nx = tx - uy * sd * 1.4, ny = ty + ux * sd * 1.4;
        if (reelFree(nx, ny, mr, carry, ownY)) { tx = nx; ty = ny; }
        break;
      }
    }
  }
  const tryingToMove = Math.hypot(tx - p.x, ty - p.y) > 0.85;
  if (tryingToMove && Math.hypot(p.vx, p.vy) < 1.75 && p.stun <= 0 && p.boostT <= 0 && p.recT <= 0 && p.windT <= 0 && p.blockT <= 0) {
    p.stuckT = (p.stuckT || 0) + 1 / 60;
    if (p.stuckT > 0.16) {
      const wantA = Math.atan2(ty - p.y, tx - p.x);
      let bestA = null, bestScore = -99;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        let clr = 0;
        for (let step = 0.7; step <= 5.6; step += 0.7) { if (reelFree(p.x + Math.cos(a) * step, p.y + Math.sin(a) * step, mr + 0.08, carry, ownY)) clr = step; else break; }
        if (clr < 1.4) continue;
        const align = Math.cos(a - wantA);
        const sc = clr * 1.4 + align * 1.8;
        if (sc > bestScore) { bestScore = sc; bestA = a; }
      }
      if (bestA !== null) {
        const ex = p.x + Math.cos(bestA) * 4.0, ey = p.y + Math.sin(bestA) * 4.0;
        p.escPt = [ex, ey]; p.escT = 0.32; p.stuckT = 0; p.dvO = 0; p.dvT = G.clock;
        tx = ex; ty = ey;
      }
    }
  } else { p.stuckT = 0; }
  const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1, sv = Math.min(maxV, d * k), cap = disc.holder === p ? SP.capHold : SP.cap; // the stick is a target speed (a share of the runner's top speed), so asking for 9 m/s really means running flat out
  if (d < 0.12) { p.inx = p.iny = 0; return; } const f = Math.min(1, sv / cap); p.inx = (dx / d) * f; p.iny = (dy / d) * f;
}
function aimAt(p, tx, ty) { const [x, y] = norm(tx - p.x, ty - p.y); p.aimx = x; p.aimy = y; }
// Obstacle-safe dive check: never slam face-first into a wall or solid block!
const divePathClear = (p, ax, ay, len = 3.4) => {
  for (let d = 0.85; d <= len; d += 0.85) if (!reelFree(p.x + ax * d, p.y + ay * d, p.r + 0.05, false, 0)) return false;
  return true;
};
// nobody rams a raised shield or a freshly woken player; each bot also waits between attempts and only goes for some of them
// where a lunge should land: the carrier's path a moment ahead, off by a miss that gets smaller with skill, so a lunge is a guess a sharp carrier can beat
function lungePoint(p, v) {
  const d = Math.hypot(v.x - p.x, v.y - p.y), t = Math.max(0.08, Math.min(0.32, d / SP.dive)), [ux, uy] = norm(v.x - p.x, v.y - p.y), off = p.god ? 0 : (p.lungeOff || 0);
  return [v.x + v.vx * t * 0.92 - uy * off, v.y + v.vy * t * 0.92 + ux * off];
}
function ramTarget(p, v) {
  const d = Math.hypot(v.x - p.x, v.y - p.y); if (p.windT <= 0) { const [lx, ly] = lungePoint(p, v); aimAt(p, lx, ly); }
  if (d < (p.god ? 5.2 : 5.5) && p.boostCd <= 0 && p.ramWait <= 0 && p.windT <= 0 && v.blockT <= 0 && v.imm <= 0 && !atHome(v)) {
    const sharp = LG(p, 'ram'), ownY = p.team === 'A' ? GY : -GY;
    const [lx, ly] = lungePoint(p, v), [lax, lay] = norm(lx - p.x, ly - p.y);
    if (p.god && (!divePathClear(p, lax, lay, Math.min(3.8, d + 0.5)) || diveCrossesOwnGoal(p, lax, lay, ownY))) return;
    // GOD bots NEVER blindly dive into a carrier with Juke up at medium range (bait/close to 3.0m first, or pounce instantly when juke is on CD, charging, cornered, or double-teamed!)
    const jukeUp = disc.holder === v && v.boostCd <= 0 && v.dodgePref;
    const cornered = Math.abs(v.x) > HW - 3.6 || Math.hypot(v.vx, v.vy) < 3.0;
    const trapped = p.god
      ? (!jukeUp || v.charging || cornered || d < 3.1 || Math.abs(v.y - ownY) < 15)
      : ((CFG.diveDrop && disc.holder === v) || v.boostCd > 0.25 || v.charging || Math.hypot(v.vx, v.vy) < 2);
    if (sharp ? trapped : p.ramGo) {
      p.lungeOff = p.god ? 0 : (Math.random() - 0.5) * 2 * (sharp ? 0.3 : 0.35 + (1 - p.skill) * 1.5);
      if (CFG.windup > 0) { p.windT = p.god ? 0.10 : sharp ? 0.2 : CFG.windup; p.windV = v; if (ST) ST.lunges++; }
      else p.boostReq = true;
    }
    p.ramWait = CFG.ramWait * (p.god ? (0.20 + Math.random() * 0.12) : (0.7 + Math.random() * 0.6) * (sharp ? 0.5 : 1));
    p.ramGo = Math.random() < p.aggr * CFG.aggrScale;
  }
}
function shoot(p, gx, gy, minCharge, noise = p.noise, kind = 'shot', spin = 0, overcharge = false) { // hold the throw until charged, then release
  const n = p.god ? 0 : noise;
  const freeSol = !!p.freeSolar && inZone(p, p.team);
  let need = freeSol ? 0 : overcharge ? 1.0 : minCharge;
  const hot = G.clock - (p.oneTimerAt || -9) < 0.45;
  if (p.god && !freeSol && !overcharge && minCharge > 0.12 && !spin && !hot) {
    // Compensate for backward carrier drift on direct/bank shots (keep exact charge on spin shots so curve matches simThrow!)
    const [dx, dy] = norm(gx - p.x, gy - p.y), along = (p.vx * dx + p.vy * dy) * 0.8;
    const wantAir = throwSpeed(minCharge);
    const reqThrow = Math.max(wantAir, Math.min(50, wantAir - along * 0.75));
    need = Math.min(0.92, Math.pow(Math.max(0, (reqThrow - 14) / 38), 1 / 1.2));
  }
  const cEff = Math.max(p.charge, need);
  const aimSp = freeSol ? Math.max(66, p.freeSolarSp || 70) : hot ? Math.max(throwSpeed(cEff), Math.max(44, Math.min(72, (p.oneTimerSp || 30) + 10 + cEff * 6))) : overcharge ? 70 : throwSpeed(cEff);
  p.charging = !freeSol; p.spin = spin; aimLead(p, gx + n, gy, aimSp);
  if (freeSol || (overcharge ? (p.charge >= 1 && (p.overT || 0) > 0) : p.charge >= need)) { p.throwReq = true; p.kind = kind; }
}
// a bot never gifts a goal. flightIntoOwnGoal follows a throw through its bounces (stopping at a teammate who would catch it); guardCarry stops the carrier walking the disc across his own goal line
function flightIntoOwnGoal(p, ax, ay, sp, spin = 0) {
  const ownY = p.team === 'A' ? GY : -GY, sg = Math.sign(ownY), mates = P.filter((q) => q !== p && q.team === p.team && q.stun <= 0), dt = 1 / 60;
  const towardOwn = ay * sg > 0.2 && Math.abs(p.y - ownY) < 26; // never gamble on a teammate catching a pass aimed straight back toward your own goal
  const catchR = Math.abs(p.y - ownY) < 14 ? 0.2 : 0.55;
  const sx = p.x + ax * (p.r + disc.r + 0.15), sy = p.y + ay * (p.r + disc.r + 0.15);
  const e = { x: sx, y: sy, vx: p.vx * 0.8 + ax * sp, vy: p.vy * 0.8 + ay * sp, r: disc.r, spin };
  const fc = fieldCross(disc.x, disc.y, sx, sy, disc.r);
  if (fc) { e.x = fc.px; e.y = fc.py; const vn = e.vx * fc.nx + e.vy * fc.ny; if (vn < 0) { e.vx -= (1 + CFG.wallRest) * vn * fc.nx; e.vy -= (1 + CFG.wallRest) * vn * fc.ny; } e.spin *= 0.45; }
  for (let t = 0; t < 2.6; t += dt) {
    const sub = Math.min(5, Math.max(1, Math.ceil(Math.hypot(e.vx, e.vy) * dt / 0.2))), sdt = dt / sub;
    for (let k = 0; k < sub; k++) {
      applyCurve(e, sdt);
      const py = e.y; e.x += e.vx * sdt; e.y += e.vy * sdt;
      if (py !== e.y && (py - ownY) * (e.y - ownY) < 0 && Math.abs(e.x - e.vx * sdt * ((e.y - ownY) / (e.y - py))) < GW + 0.15) return true;
      collideStatic(e, CFG.wallRest, true);
    }
    if (!towardOwn) for (const q of mates) if (Math.hypot(q.x + q.vx * t - e.x, q.y + q.vy * t - e.y) < q.r + disc.r + catchR) return false;
    const f = Math.exp(-0.03 * dt); e.vx *= f; e.vy *= f;
  }
  return false;
}
function passIntoOwnGoal(p, np) {
  const { m, d, bank } = np, toss = d < CFG.tossMax && !bank, sp = toss ? TOSS : Math.max(CFG.passMin, Math.min(CFG.passMax, d * CFG.passK * (bank ? 1.25 : 1)));
  const [tx, ty] = bank ? [bank.bx, bank.by] : interceptPt(p, m, sp), [ax, ay] = norm(tx - p.x, ty - p.y);
  return flightIntoOwnGoal(p, ax, ay, sp);
}
// would a dive along (ax, ay) carry p across his own goal line (risking an own-goal carry slide)?
const diveCrossesOwnGoal = (p, ax, ay, ownY) => {
  const ex = p.x + ax * 4.5, ey = p.y + ay * 4.5;
  if ((p.y - ownY) * (ey - ownY) > 0 && Math.abs(ey - ownY) > 1.2) return false;
  const t = ey === p.y ? 0.5 : Math.max(0, Math.min(1, (ownY - p.y) / (ey - p.y))), cx = p.x + (ex - p.x) * t;
  return Math.abs(cx) < GW + 1.3;
};
function guardCarry(p) {
  const ownY = p.team === 'A' ? GY : -GY, sg = Math.sign(ownY), front = (y) => (ownY - y) * sg; // positive = in front of own goal line, negative = behind it in the back pocket
  // never walk or swing a carried disc into the back of your own goal force field (it strips the disc straight back toward your own goal)
  if (Math.sign(p.y) === sg && Math.abs(p.y) > BARR_Y - 0.1 && Math.abs(p.y) < BARR_Y + 2.6 && Math.abs(p.x) < 5.8 && (p.iny * sg < 0 || p.vy * sg < -1 || p.aimy * sg < -0.35)) {
    const side = p.x < 0 ? -1 : 1;
    p.inx = side; p.iny = sg * 0.25; p.guarding = true;
    if (p.aimy * sg < -0.2 && Math.abs(p.y) < BARR_Y + 1.45) { p.aimx = side; p.aimy = 0; p.charging = false; p.charge = 0; p.throwReq = false; }
  }
  const bx = p.x + p.vx * 0.45, by = p.y + p.vy * 0.45, dx = bx + p.aimx * (p.r + disc.r), dy = by + p.aimy * (p.r + disc.r);
  const discInPocket = front(disc.y) <= 0, bodyInPocket = front(p.y) < 0;
  // if the DISC (or body) is on the back-pocket side of our own goal line, NEVER pull the disc across the goal line!
  if ((discInPocket || bodyInPocket) && Math.abs(p.x) < GW + POST_W + 1.3) {
    const side = p.x < 0 ? -1 : 1;
    p.guarding = true; p.charging = false; p.charge = 0; p.throwReq = false;
    if (front(p.y) > -0.6) { // body is still in front of the line while disc is behind it: step into the pocket keeping aim straight back so disc stays behind the line
      p.inx = 0; p.iny = sg; p.aimx = 0; p.aimy = sg;
    } else { // safely inside the back pocket: walk sideways around the goal post
      p.inx = side; p.iny = Math.abs(p.y - ownY) < 2.2 ? sg * 0.7 : 0;
      const [ax, ay] = norm(side, sg * 0.4); p.aimx = ax; p.aimy = ay;
    }
    if (p.boostReq && p.aimy * sg < 0) p.boostReq = false;
    return;
  }
  if (!discInPocket && !bodyInPocket && (Math.min(front(by), front(dy)) <= 2.6 || front(p.y) <= 2.6) && (Math.abs(bx) < GW + 2.0 || Math.abs(dx) < GW + 2.0 || Math.abs(p.x) < GW + 2.0)) {
    // standing IN FRONT of own goal line with the disc in front: brake away from the mouth and never swing the held disc across the line
    p.inx = Math.abs(p.x) < 1 ? (p.x < 0 ? -0.5 : 0.5) : Math.sign(p.x) * 0.4; p.iny = -sg; p.guarding = true;
    if (p.aimy * sg > -0.1 && front(p.y) < 3.0) { const [ax, ay] = norm(p.x < 0 ? -0.6 : 0.6, -sg); p.aimx = ax; p.aimy = ay; p.charging = false; p.charge = 0; p.throwReq = false; }
    if (p.boostReq && p.aimy * sg > 0) p.boostReq = false;
  }
}
function ai(p, dt) { aiCore(p, dt); if (p.lg && p.role !== 'goalie' && !p.boostReq && disc.holder !== p && !zoneOf(p)) lgIntercept(p); }
function aiCore(p, dt) {
  p.boostReq = false; p.offRole = null;
  if (p.role !== 'goalie' || !disc.holder || disc.holder !== p) { const T = zoneOf(p); if (T) { zoneAI(p, T); return; } }  const holder = disc.holder, atkY = p.team === 'A' ? -GY : GY, ownY = -atkY, dirY = Math.sign(atkY);
  if (p.train && trainBot(p, dt, ownY)) return;
  if (p.role === 'goalie') {
    const sg = Math.sign(ownY), dsp = Math.hypot(disc.vx, disc.vy);
    // goalie stays HOME behind the force field (never baited out in front of BARR_Y, leaving the goal wide open)
    const discInCrease = Math.sign(disc.y) === sg && Math.abs(disc.y) > BARR_Y + 0.4 && Math.hypot(disc.x, disc.y - sg * BUBBLE_Y) < (p.god ? 9.4 : 10.6);
    const foeInCrease = holder && holder.team !== p.team && Math.sign(holder.y) === sg && Math.abs(holder.y) > BARR_Y + 0.8 && Math.hypot(holder.x, holder.y - ownY) < 8.5;
    // GOD Goalie anti-dive sidestep: never let an empty-handed enforcer dive-stun our goalie in the crease!
    if (p.god && holder !== p && !(!holder && dsp > 8 && goalForecast(ownY, dirY, 1.5))) {
      for (const q of P) {
        if (q.team === p.team || (q.boostT <= 0 && !(q.windT > 0 && q.windV === p))) continue;
        const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy);
        const qx = q.boostT > 0 ? q.vx : q.aimx, qy = q.boostT > 0 ? q.vy : q.aimy, ql = Math.hypot(qx, qy) || 1;
        if (d > 0.4 && d < 5.4 && (qx * dx + qy * dy) / (d * ql) > 0.82) {
          const sd = Math.sign(qx * dy - qy * dx) || 1, [ux, uy] = norm(-dy * sd, dx * sd);
          steer(p, Math.max(-GW - 1.5, Math.min(GW + 1.5, p.x + ux * 3.2)), sg * Math.max(BARR_Y + 1.8, Math.min(GY - 1.6, Math.abs(p.y + uy * 2.5))), 10.5);
          aimAt(p, disc.x, disc.y); return;
        }
      }
    }
    // where a free disc heading for our goal will cross a line 3 m in front of it
    // (the path is followed through every bounce, so a shot that rebounds off a wall or block is read too)
    const iy = ownY + dirY * 3, pr = !holder && dsp > 3 && disc.lastTeam !== p.team ? predictCross(iy, dirY, 1.7) : null, tI = pr ? pr.t : -1, ix = pr ? pr.x : 0;
    const shotOn = !!pr && tI < (p.lg ? 2 : 1.6) && Math.abs(ix) < GW + 5 && disc.throwT >= p.react * 0.7; if (!shotOn) p.gOn = false; // a goalie needs a moment to see the shot leave the thrower's hand
    if (holder === p) holderAI(p, dt, atkY, dirY);
    else if (p.lg && lgGoalie(p, ownY, dirY, holder)) { /* handled: a shot, a bank or a bounce from behind is on its way */ }
    else if (shotOn) {
      if (!p.gOn) { p.gOn = true; p.gErr = (Math.random() - 0.5) * 2 * (p.lg ? 0.6 : 0.5 + (1 - p.skill) * 2.2); } // each new shot is read a little off
      const gx = Math.max(-5, Math.min(5, ix + p.gErr)), dist = Math.hypot(gx - p.x, iy - p.y);
      steer(p, gx, iy, 11); aimAt(p, disc.x, disc.y);
      if (p.boostCd <= 0 && dist > 2.5 && dist / 6 > tI * (p.lg ? 1.05 : 0.8)) { p.boostReq = true; p.aimx = (gx - p.x) / dist; p.aimy = (iy - p.y) / dist; }
    }
    else if (!holder && discInCrease && dsp < 14) {
      const nearMouth = Math.abs(disc.y - ownY) < 3.6 && Math.abs(disc.x) < GW + 2;
      const dd = Math.hypot(disc.x - p.x, disc.y - p.y);
      const foeNear = P.some((q) => q.team !== p.team && q.stun <= 0 && Math.hypot(q.x - disc.x, q.y - disc.y) < Math.max(5.5, dd + 2.5));
      steer(p, disc.x + disc.vx * 0.2, disc.y + disc.vy * 0.2, nearMouth ? 5.5 : 10); aimAt(p, disc.x, disc.y);
      // only dive for a loose crease disc if an attacker is actually contesting it (and never dive through your own force field!)
      if (foeNear && dd < 6 && dd > 1.6 && p.boostCd <= 0 && !diveCrossesOwnGoal(p, p.aimx, p.aimy, ownY) && !fieldCross(p.x, p.y, p.x + p.aimx * 4.5, p.y + p.aimy * 4.5, 0.25)) p.boostReq = true;
    }
    else if (foeInCrease) { steer(p, holder.x, holder.y, 10); ramTarget(p, holder); }
    else {
      const gs = guardSpot(p, holder, ownY, dirY); // stay anchored inside the crease behind the force field
      if (gs) { const gy = sg * Math.max(BARR_Y + 1.8, Math.abs(gs[1])); steer(p, gs[0], gy, 9.5); aimAt(p, disc.x, disc.y); }
      else { const [ux, uy] = norm(disc.x, disc.y - ownY); const gy = sg * Math.max(BARR_Y + 1.8, Math.abs(ownY + uy * 4.5)); steer(p, Math.max(-4.2, Math.min(4.2, ux * 4.2)), gy, 9); aimAt(p, disc.x, disc.y); }
    }
    return;
  }
  if (holder === p) { holderAI(p, dt, atkY, dirY); return; }
  p.shootSet = false; p.charging = false; p.markTarget = null;
  const mates = P.filter((q) => q.team === p.team && q.role !== 'goalie' && q.stun <= 0);
  // Goal-Line Emergency Sweep + Front/Back Goal Split:
  // 1) If our goalie is out of play, nearest defender sweeps the mouth.
  // 2) On a live enemy shot coming from the back wall, the nearest defender helps cover the back pocket straight through the force field / goal.
  if (p.lg && Math.abs(disc.y - ownY) < 26 && (!holder || holder.team !== p.team)) {
    const gl = P.find((q) => q.team === p.team && q.role === 'goalie');
    const sweeper = mates.reduce((a, q) => (!a || Math.hypot(q.x, q.y - ownY) < Math.hypot(a.x, a.y - ownY) ? q : a), null);
    if (!gl || gl.stun > 0 || Math.hypot(gl.x, gl.y - ownY) > 12.5) {
      if (sweeper === p) {
        p.act = 'sweep';
        if (!holder && lgGoalie(p, ownY, dirY, null)) return;
        const sx = Math.max(-GW, Math.min(GW, disc.x * 0.45)), sy = ownY + dirY * 2.2;
        steer(p, sx, sy, 10); aimAt(p, disc.x, disc.y); return;
      }
    } else if (!holder && disc.lastTeam !== p.team && sweeper === p) {
      const fc = goalForecast(ownY, dirY, 2.4);
      if (fc && fc.back && Math.hypot(gl.x - fc.x, gl.y - (ownY - dirY * 1.9)) > 3.2) {
        p.act = 'backcover';
        if (lgGoalie(p, ownY, dirY, null)) return;
      }
    }
  }
  // Enforcer Sidestep: if an enemy diver (or winding-up tackler) is targeting this Legend/God off-ball player, sidestep perpendicular instead of eating the tackle
  if (p.lg && (!holder || holder.team !== p.team)) {
    for (const q of P) {
      if (q.team === p.team || (q.boostT <= 0 && !(p.god && q.windT > 0 && q.windV === p))) continue;
      const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy);
      const qx = q.boostT > 0 ? q.vx : q.aimx, qy = q.boostT > 0 ? q.vy : q.aimy, ql = Math.hypot(qx, qy) || 1;
      if (d > 0.5 && d < 6.0 && (qx * dx + qy * dy) / (d * ql) > 0.80) {
        const sd = Math.sign(qx * dy - qy * dx) || 1, [ux, uy] = norm(-dy * sd, dx * sd);
        p.act = 'juke'; steer(p, p.x + ux * 5.2, p.y + uy * 5.2, 10); aimAt(p, disc.x, disc.y); return;
      }
    }
  }
  if (!holder) {
    // whoever can reach the disc's path soonest goes for it; the rest keep their shape
    const lead = (q) => Math.hypot(q.x - (disc.x + disc.vx * 0.4), q.y - (disc.y + disc.vy * 0.4));
    const rcv = disc.rcv && disc.lastTeam === p.team && disc.throwT < 2.5 && mates.includes(disc.rcv) ? disc.rcv : null; // the pass is for somebody: he goes to meet it, the rest make room
    const chaser = rcv || mates.reduce((a, q) => (lead(q) < lead(a) ? q : a), mates[0]);
    const second = mates.filter((q) => q !== chaser).reduce((a, q) => (!a || lead(q) < lead(a) ? q : a), null);
    if (chaser === p || !mates.length) {
      p.act = 'chase';
      const dsp2 = disc.vx * disc.vx + disc.vy * disc.vy, dsp = Math.sqrt(dsp2);
      if (rcv === p && dsp > 6) { // meet an incoming teammate pass cleanly on its flight line, and dive if it is stretched wide
        const t = Math.max(0, Math.min(0.55, ((p.x - disc.x) * disc.vx + (p.y - disc.y) * disc.vy) / dsp2));
        const ix = disc.x + disc.vx * t, iy = disc.y + disc.vy * t, md = Math.hypot(ix - p.x, iy - p.y);
        steer(p, ix, iy, 10); aimAt(p, disc.x, disc.y);
        if (p.lg && p.boostCd <= 0 && t > 0.04 && t < 0.34 && md > 1.25 && md <= SP.dive * Math.min(t, SP.boostT) + CFG.diveReach + 0.3 && md / SP.cap > t * 0.95) {
          p.boostReq = true; p.aimx = (ix - p.x) / md; p.aimy = (iy - p.y) / md;
        }
      } else {
        const nearOwnMouth = Math.abs(disc.y - ownY) < 3.8 && Math.abs(disc.x) < GW + 2.2;
        const dd = Math.hypot(disc.x - p.x, disc.y - p.y);
        const foeNear = P.some((q) => q.team !== p.team && q.stun <= 0 && Math.hypot(q.x - disc.x, q.y - disc.y) < dd + 3.5);
        steer(p, disc.x + disc.vx * 0.25, disc.y + disc.vy * 0.25, nearOwnMouth ? 5.2 : 10); aimAt(p, disc.x, disc.y);
        // only dive for a loose disc when an opponent is contesting it (don't dive short of a wide-open post-goal kickoff disc and skid to a pause!)
        if (foeNear && dd < 4.4 && dd > 1.8 && p.boostCd <= 0 && dsp < 16 && p.chaseGo && !diveCrossesOwnGoal(p, p.aimx, p.aimy, ownY)) { p.boostReq = true; p.chaseGo = Math.random() < CFG.chaseBoost; }
      }
    }
    else if (disc.lastTeam === p.team) { p.act = 'space'; const s = openSpot(p, disc, atkY, dirY); steer(p, s[0], s[1], p.lg ? 9.6 : 8.5); aimAt(p, disc.x, disc.y); }
    else if (p.lg && chaser && lead(chaser) + 3.5 < lead(p)) { p.act = 'space'; const s = openSpot(p, disc, atkY, dirY); steer(p, s[0], s[1], 9.6); aimAt(p, disc.x, disc.y); } // don't pile onto a loose disc a teammate already has: get wide for the instant outlet pass
    else if (p.persona === 'ambusher' && CFG.contest) { p.act = 'contest'; steer(p, disc.x + disc.vx * 0.9, disc.y + disc.vy * 0.9, 9.5); aimAt(p, disc.x, disc.y); } // waits where the disc is going
    else if (CFG.contest && second === p && p.persona !== 'lurker') { p.act = 'contest'; steer(p, disc.x + disc.vx * 0.3, disc.y + disc.vy * 0.3 + dirY * 2, 9.5); aimAt(p, disc.x, disc.y); }
    else { p.act = 'hang'; steer(p, disc.x * 0.5, disc.y + (ownY - disc.y) * CFG.hang, 8); aimAt(p, disc.x, disc.y); }
  } else if (holder.team !== p.team) {
    // every defender has its own motive, like the arcade ghosts: the hunter hits head-on, the ambusher waits where the carrier is heading, the flanker comes in from the far side, the lurker sits on the pass lane until the carrier drifts close
    const rank = mates.slice().sort((a, b) => Math.hypot(a.x - holder.x, a.y - holder.y) - Math.hypot(b.x - holder.x, b.y - holder.y));
    const hunter = mates.find((q) => q.persona === 'hunter') || rank[0], hd = Math.hypot(holder.x - p.x, holder.y - p.y), hx = holder.x + holder.vx * 0.3, hy = holder.y + holder.vy * 0.3;
    const th = threatFor(p.team, holder, ownY), blk = p !== hunter && th.lines.length ? blockSpots(th, p.team, mates, hunter, holder).get(p) : null;
    // Keep the goalie ALONE inside the 2-pt bubble so they get the 50% faster dive cooldown; only collapse if a shooter gets right on top of the crease (< 11 m)
    const gl = P.find((q) => q.team === p.team && q.role === 'goalie' && q.stun <= 0);
    const goalPartner = p.lg && Math.abs(holder.y - ownY) < 11.5 && gl ? mates.filter((q) => q !== hunter).reduce((a, q) => (!a || Math.hypot(q.x, q.y - ownY) < Math.hypot(a.x, a.y - ownY) ? q : a), null) : null;
    if (p === hunter || !rank.length) {
      p.act = 'press';
      const [ux, uy] = (CFG.standGoal || p.god) ? (th.main ? norm(th.main[0] - holder.x, th.main[1] - holder.y) : norm(0 - holder.x, ownY - holder.y)) : norm(p.x - holder.x, p.y - holder.y);
      const sw = Math.sin(G.clock * 2.1 + p.slot * 1.7) * (p.god ? 0.35 : 0.75), cs = Math.cos(sw), sn = Math.sin(sw), wx = ux * cs - uy * sn, wy = ux * sn + uy * cs;
      const stOff = p.god ? 1.8 : CFG.standoff;
      steer(p, hx + wx * stOff, hy + wy * stOff, 9.6); aimAt(p, holder.x, holder.y);
      if (p.windT > 0) steer(p, hx, hy, 10);
      ramTarget(p, holder);
    }
    else if (goalPartner === p && (Math.abs(holder.x) > 4.2 || Math.hypot(holder.x, holder.y - ownY) < 13)) {
      const sg = Math.sign(ownY), glInFront = (ownY - gl.y) * sg > 0.2;
      if (Math.hypot(holder.x, holder.y - ownY) < 12.5 && hd < 9) { // shooter is right on top of the goal: collapse on the shooter!
        p.act = 'collapse'; steer(p, hx, hy, 10); aimAt(p, holder.x, holder.y); ramTarget(p, holder);
      } else if (glInFront) { // goalie holds the front -> partner sprints straight through force field & goal to lock down the back-wall bounce pocket!
        p.act = 'backcover'; steer(p, Math.max(-3.2, Math.min(3.2, holder.x * 0.4)), ownY + sg * 1.9, 10); aimAt(p, holder.x, holder.y);
      } else { // goalie holds the back pocket -> partner sprints straight through the force field to lock down the front mouth!
        p.act = 'frontcover'; steer(p, Math.max(-2.6, Math.min(2.6, holder.x * 0.35)), ownY - sg * 2.1, 10); aimAt(p, holder.x, holder.y);
      }
    }
    else if (blk) { p.act = 'block'; steer(p, blk[0], blk[1], 10); aimAt(p, holder.x, holder.y); if (p.windT > 0) steer(p, hx, hy, 10); if (hd < 4) ramTarget(p, holder); }
    else if (p.lg && LG(p, 'trap') && rank.find((q) => q !== hunter) === p && Math.hypot(holder.x - p.x, holder.y - p.y) < 14) { // the second defender closes the trap — even tighter when the carrier drifts into a side-wall corner
      p.act = 'trap';
      const corner = Math.abs(holder.x) > 10.5;
      const [gx, gy] = norm(0 - holder.x, ownY - holder.y), hs = Math.sign(gx * (hunter.y - holder.y) - gy * (hunter.x - holder.x)) || 1;
      const dPinch = corner ? 2.6 : 3.4, sidePinch = corner ? -Math.sign(holder.x) * 1.4 : gy * hs * 1.6;
      steer(p, holder.x + gx * dPinch + (corner ? sidePinch : gy * hs * 1.6), holder.y + gy * dPinch - (corner ? 0 : gx * hs * 1.6), 10); aimAt(p, holder.x, holder.y);
      if (p.windT > 0) steer(p, hx, hy, 10); if (hd < (corner ? 4.8 : 4.2)) ramTarget(p, holder);
    }
    else {
      // only the hunter squeezes the carrier; everyone else takes a receiver and sits on the pass lane to him (goal side), so a quick toss has nowhere to go. Each motive still has its own flavour
      const mk = markFor(p, holder, mates, hunter, ownY);
      p.markTarget = mk;
      if (mk) {
        p.act = p.persona === 'ambusher' ? 'ambush' : p.persona === 'flanker' ? 'flank' : 'shadow';
        const t = p.persona === 'flanker' ? 0.45 : p.persona === 'ambusher' ? 0.72 : 0.6, rx = mk.x + mk.vx * 0.35, ry = mk.y + mk.vy * 0.35;
        let lx = holder.x + (rx - holder.x) * t, ly = holder.y + (ry - holder.y) * t;
        const gs = norm(0 - lx, ownY - ly); lx += gs[0] * 0.9; ly += gs[1] * 0.9; // stay a step on the goal side
        steer(p, lx, ly, 9.5); aimAt(p, holder.x, holder.y);
      } else { // nobody left to cover: sag toward our goal behind the play and pounce if the carrier drives at us
        p.act = 'shadow';
        const [ux, uy] = norm(0 - holder.x, ownY - holder.y); steer(p, holder.x + ux * 8, holder.y + uy * 8, 9); aimAt(p, holder.x, holder.y);
      }
      if (p.windT > 0) steer(p, hx, hy, 10);
      if (hd < (p.persona === 'lurker' ? 5.5 : 4.2)) ramTarget(p, holder);
    }
  } else if (doubleTeamSupport(p, holder, atkY, dirY)) { /* flashing bailout outlet or weak-side combo dagger */ }
  else if (p.lg && LG(p, 'spot')) lgOffense(p, holder, atkY, dirY);
  else { p.act = 'support'; const s = openSpot(p, holder, atkY, dirY); steer(p, s[0], s[1], 8.6); aimAt(p, holder.x, holder.y); }
}
// home-zone rule, bot side: which area (if any) this bot must stay out of right now
function zoneOf(p) { for (const T of ['A', 'B']) if (T !== p.team && (zoneGuard(T) || (ZN[T].lock && p.lock === T))) return T; return null; }
// leave at once (the 3 s are a last resort) and cover a receiver from just outside the line, standing between him and the carrier
function zoneAI(p, T) {
  p.shootSet = false; p.charging = false; p.act = 'zone';
  const h = disc.holder, cy = zoneY(T), Ro = BUBBLE + p.r + 1.5;
  const foes = P.filter((q) => q.team === p.team && q.role !== 'goalie' && q.stun <= 0).sort((a, b) => a.slot - b.slot);
  const recv = h ? P.filter((q) => q.team === T && q !== h && q.stun <= 0).sort((a, b) => a.x - b.x) : [];
  const mk = recv.length ? recv[Math.max(0, foes.indexOf(p)) % recv.length] : null;
  let tx, ty;
  if (mk) { tx = h.x + (mk.x - h.x) * 0.6; ty = h.y + (mk.y - h.y) * 0.6; } else { tx = disc.x; ty = disc.y; }
  let ax = tx, ay = ty - cy, d = Math.hypot(ax, ay); if (d < 0.01) { ax = 0; ay = -Math.sign(cy); d = 1; }
  let a = Math.atan2(ay, ax), r = Ro;
  if (d > Ro) r = d; // the cover spot may lie outside the line already
  const dp = Math.hypot(p.x, p.y - cy);
  if (dp < Ro + 6) { // close to the line: walk round it, never through it
    const pa = Math.atan2(p.y - cy, p.x), df = Math.atan2(Math.sin(a - pa), Math.cos(a - pa)), st = pa + Math.max(-0.55, Math.min(0.55, df));
    tx = Math.cos(st) * Math.max(Ro, Math.min(dp, Ro + 2)); ty = cy + Math.sin(st) * Math.max(Ro, Math.min(dp, Ro + 2));
    if (dp < BUBBLE + p.r) { tx = Math.cos(pa) * Ro; ty = cy + Math.sin(pa) * Ro; } // still inside: straight out
  } else { tx = Math.cos(a) * r; ty = cy + Math.sin(a) * r; }
  steer(p, tx, ty, 11); aimAt(p, disc.x, disc.y);
  if (dp < BUBBLE + p.r && p.boostCd <= 0 && ZN[T].t > 1) { const [ux, uy] = norm(tx - p.x, ty - p.y); p.aimx = ux; p.aimy = uy; p.boostReq = true; } // a last-second dive goes OUT, not toward the disc
}
// one receiver per covering defender, re-planned twice a second so nobody flips between two marks
const marks = { A: null, B: null };
function markFor(p, holder, mates, hunter, ownY) {
  let plan = marks[p.team];
  const bad = plan && [...plan.m.values()].some((r) => r.stun > 0 || r === holder || r.team === p.team);
  if (!plan || plan.holder !== holder || G.clock - plan.t > 0.5 || bad) {
    const recv = P.filter((q) => q.team !== p.team && q !== holder && q.stun <= 0).sort((a, b) => Math.abs(a.y - ownY) - Math.abs(b.y - ownY) + (a.role === 'goalie' ? 14 : 0) - (b.role === 'goalie' ? 14 : 0));
    const order = mates.filter((q) => q !== hunter).sort((a, b) => ['ambusher', 'flanker', 'lurker'].indexOf(a.persona) - ['ambusher', 'flanker', 'lurker'].indexOf(b.persona));
    const m = new Map(), left = recv.slice();
    for (const d of order) { if (!left.length) break; let r; if (d === order[0]) r = left[0]; else r = left.reduce((a, q) => (Math.hypot(q.x - d.x, q.y - d.y) < Math.hypot(a.x - d.x, a.y - d.y) ? q : a)); left.splice(left.indexOf(r), 1); m.set(d, r); }
    plan = marks[p.team] = { holder, t: G.clock, m };
  }
  return plan.m.get(p) || null;
}

// ---- shot lines: every way the carrier could score on us, straight or banked, so the goalie and defenders cover all of them
// follow a free disc through its bounces until it crosses the line iy heading for our goal (null if it never does within maxT)
function predictCross(iy, dirY, maxT) {
  if (predictCross.k === iy && G.clock - (predictCross.at || -9) < 0.05 && Math.abs(disc.vx - (predictCross.vx || 0)) < 0.6 && Math.abs(disc.vy - (predictCross.vy || 0)) < 0.6) return predictCross.r;
  const e = { x: disc.x, y: disc.y, vx: disc.vx, vy: disc.vy, r: disc.r, spin: disc.spin || 0 }, dt = 1 / 30; let r = null;
  for (let t = 0; t < maxT; t += dt) {
    applyCurve(e, dt);
    const py = e.y; e.x += e.vx * dt; e.y += e.vy * dt;
    if (py !== e.y && (py - iy) * (e.y - iy) <= 0 && e.vy * -dirY > 0) { r = { t: t + dt, x: e.x }; break; }
    collideStatic(e, CFG.wallRest, true);
  }
  predictCross.at = G.clock; predictCross.k = iy; predictCross.vx = disc.vx; predictCross.vy = disc.vy; predictCross.r = r; return r;
}
// like predictCross, but reads the goal LINE itself from either side: a shot that skips past the post, bounces off the back wall and comes back through the mouth scores too.
// back = true means it re-enters from the pocket behind the goal
function goalForecast(ownY, dirY, maxT) {
  if (goalForecast.k === ownY && G.clock - (goalForecast.at || -9) < 0.05 && Math.abs(disc.vx - (goalForecast.vx || 0)) < 0.6 && Math.abs(disc.vy - (goalForecast.vy || 0)) < 0.6) return goalForecast.r;
  const e = { x: disc.x, y: disc.y, vx: disc.vx, vy: disc.vy, r: disc.r, spin: disc.spin || 0 }, dt = 1 / 30; let r = null;
  for (let t = 0; t < maxT && !r; t += dt) {
    const sub = Math.min(3, Math.max(1, Math.ceil(Math.hypot(e.vx, e.vy) * dt / 0.35))), sdt = dt / sub;
    for (let k = 0; k < sub; k++) {
      applyCurve(e, sdt);
      const py = e.y; e.x += e.vx * sdt; e.y += e.vy * sdt;
      if (py !== e.y && (py - ownY) * (e.y - ownY) < 0) { const f = (ownY - py) / (e.y - py), x = e.x - e.vx * sdt * (1 - f); if (Math.abs(x) < GW + 0.35) { r = { t: t + sdt * (k + 1), x, back: e.vy * dirY > 0 }; break; } }
      collideStatic(e, CFG.wallRest, true);
    }
    const f = Math.exp(-0.03 * dt); e.vx *= f; e.vy *= f;
  }
  goalForecast.at = G.clock; goalForecast.k = ownY; goalForecast.vx = disc.vx; goalForecast.vy = disc.vy; goalForecast.r = r; return r;
}
// the Legend / God goalie: reads every way in (straight, curved, banked, or round the back)
function lgGoalie(p, ownY, dirY, holder) {
  const dsp = Math.hypot(disc.vx, disc.vy), fc = !holder && dsp > 3 ? goalForecast(ownY, dirY, 2.8) : null;
  if (!fc) { p.gSeen = -9; return false; }
  const tricky = disc.oneTimer || Math.abs(disc.spin || 0) > 0.3 || disc.overcharge;
  if (p.gSeen < 0 || p.gSeen === undefined) {
    p.gSeen = G.clock;
    p.gErr = (Math.random() - 0.5) * (p.god ? (fc.back ? 0.20 : tricky ? 0.36 : 0.10) : (fc.back ? 2.1 : tricky ? 2.3 : 1.65));
  }
  if (G.clock - p.gSeen < p.react * (p.god ? (fc.back ? 0.35 : tricky ? 0.65 : 0.3) : (fc.back ? 1.15 : dsp > 28 ? 1.18 : 1.0))) return false;
  const tx = Math.max(-GW - 0.4, Math.min(GW + 0.4, fc.x + p.gErr)), ty = fc.back ? ownY - dirY * 1.9 : ownY + dirY * 2.0, dist = Math.hypot(tx - p.x, ty - p.y), left = fc.t;
  steer(p, tx, ty, 10.5);
  // ALWAYS face directly toward the incoming disc so close wing shots can never catch the goalie looking sideways and stun them!
  aimAt(p, disc.x, disc.y);
  const need = dist / 14;
  const dax = (tx - p.x) / (dist || 1), day = (ty - p.y) / (dist || 1);
  // empty-handed goalie CAN dive straight through the open goal mouth to reach a back-wall bounce before the disc arrives!
  const safeDive = fc.back ? (Math.hypot(disc.x - p.x, disc.y - p.y) > 2.2) : !diveCrossesOwnGoal(p, dax, day, ownY);
  if (p.boostCd <= 0 && dist > (p.god ? 1.25 : 1.8) && dist < 9.0 && left <= need + (p.god ? 0.18 : 0.08) && dist / 9.5 > left - 0.12 && safeDive) { p.boostReq = true; p.aimx = dax; p.aimy = day; }
  return true;
}
const thr = { A: null, B: null };
function threatFor(team, origin, ownY) {
  let th = thr[team];
  if (th && th.o === origin && G.clock - th.t < 0.2) return th;
  th = thr[team] = { o: origin, t: G.clock, lines: [], main: null, assign: null };
  if (Math.abs(origin.y - ownY) > 33) return th;
  const solidsL = sight(), direct = [];
  for (const f of [-1, -0.5, 0, 0.5, 1]) { const gx = f * (GW - 0.7); if (clearBand(origin.x, origin.y, gx, ownY, solidsL, 0.45)) direct.push({ pts: [[origin.x, origin.y], [gx, ownY]], len: Math.hypot(gx - origin.x, ownY - origin.y), bank: false }); }
  th.lines.push(...direct);
  if (CFG.bank) for (const gx of [0, -1.2, 1.2]) { const bk = bankPath(origin.x, origin.y, gx, ownY, [], 0, 34); if (bk) th.lines.push({ pts: [[origin.x, origin.y], [bk.bx, bk.by], [gx, ownY]], len: bk.len, bank: true }); }
  if (th.lines.length) { const best = th.lines.reduce((a, l) => (l.len < a.len ? l : a)); th.main = best.pts[1]; }
  return th;
}
// the goalie's spot: where the open lines cross a ring 4 m in front of the goal, nearer lines count more
function guardSpot(p, holder, ownY, dirY) {
  const origin = holder && holder.team !== p.team ? holder : !holder && disc.lastTeam !== p.team ? disc : null; if (!origin) return null;
  const th = threatFor(p.team, origin, ownY); if (!th.lines.length) return null;
  // when a Legend/God goalie faces a threat, hold tight near the mouth so front corners and back-wall bounces are within instant diving reach
  const wingThreat = p.god || (p.lg && Math.abs(origin.y - ownY) < 22 && Math.abs(origin.x) > 4.2);
  let sx = 0, sy = 0, sw = 0;
  for (const l of th.lines) {
    const [gx, gy] = l.pts[l.pts.length - 1], [qx, qy] = l.pts[l.pts.length - 2], [ux, uy] = norm(qx - gx, qy - gy), w = (l.bank ? 0.7 : 1) * 10 / Math.max(6, l.len);
    sx += (gx + ux * (p.god ? 2.1 : wingThreat ? 2.2 : 4)) * w; sy += (gy + uy * (p.god ? 2.1 : wingThreat ? 2.2 : 4)) * w; sw += w;
  }
  return [Math.max(-GW - 1.5, Math.min(GW + 1.5, sx / sw)), ownY + dirY * Math.max(p.god ? 1.8 : wingThreat ? 1.5 : 2, Math.min(p.god ? 2.5 : wingThreat ? 2.8 : 6, Math.abs(sy / sw - ownY)))];
}
// one blocker per uncovered open line (the straight shot first): the nearest free defender stands on it
function blockSpots(th, team, mates, hunter, holder) {
  if (th.assign && th.assign.holder === holder) return th.assign.map;
  const map = new Map(), mine = P.filter((q) => q.team === team && q.stun <= 0), free = mates.filter((q) => q !== hunter);
  const covered = (l) => l.pts.slice(1).some((b, i) => mine.some((q) => segDist(q.x, q.y, l.pts[i][0], l.pts[i][1], b[0], b[1]) < 1.7 && (q === hunter ? i === 0 : true)));
  const dir = th.lines.filter((l) => !l.bank), cands = [...(dir.length ? [dir[dir.length >> 1]] : []), ...th.lines.filter((l) => l.bank)].filter((l) => !covered(l)).sort((a, b) => a.len - b.len);
  for (const l of cands) {
    if (!free.length || map.size >= 2) break;
    const a = l.pts[l.pts.length - 2], g = l.pts[l.pts.length - 1], [ux, uy] = norm(a[0] - g[0], a[1] - g[1]), L = Math.hypot(a[0] - g[0], a[1] - g[1]), dist = Math.min(L * 0.6, l.bank ? 7 : Math.max(5, L * 0.55));
    const spot = [g[0] + ux * dist, g[1] + uy * dist];
    const q = free.filter((m) => !map.has(m)).reduce((b, m) => (!b || Math.hypot(m.x - spot[0], m.y - spot[1]) < Math.hypot(b.x - spot[0], b.y - spot[1]) ? m : b), null);
    if (q && Math.hypot(q.x - spot[0], q.y - spot[1]) < 22) map.set(q, spot);
  }
  th.assign = { holder, map }; return map;
}
// ---- team play: the ball carrier looks for an open teammate, everyone else finds open ground with a clear line
let sightKey = null, sightList = [];
const sight = () => { const k = BLK; if (sightKey !== k || sightList.tunnels !== CFG.tunnels || sightList.gates !== CFG.gates) { sightKey = k; sightList = CFG.tunnels ? (CFG.gates ? [...BLK, ...WALLS, ...GATES, ...BARR, ...FIELD_POSTS, ...POSTS] : [...BLK, ...WALLS, ...BARR, ...FIELD_POSTS, ...POSTS]) : [...BLK, ...BARR, ...FIELD_POSTS, ...POSTS]; sightList.tunnels = CFG.tunnels; sightList.gates = CFG.gates; } return sightList; };
const segDist = (px, py, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)); return Math.hypot(px - (ax + t * dx), py - (ay + t * dy)); };
// bank paths: mirror the target across a wall or block edge; the straight line to the mirror image crosses the edge where the disc should hit
let mirrorKey = null, mirrorTun = null, mirrorEdges = [];
function mirrors() {
  if (mirrorKey !== BLK || mirrorTun !== CFG.tunnels) {
    mirrorKey = BLK; mirrorTun = CFG.tunnels; mirrorEdges = [];
    for (const poly of [OUT, ...BLK.map((b) => b.poly), ...(CFG.tunnels ? WALLS.map((b) => b.poly) : [])]) for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [x0, y0] = poly[j], [x1, y1] = poly[i], L = Math.hypot(x1 - x0, y1 - y0); if (L < 3) continue;
      mirrorEdges.push({ x0, y0, L, ex: (x1 - x0) / L, ey: (y1 - y0) / L });
    }
  }
  return mirrorEdges;
}
const laneOf = (foes, ax, ay, bx, by) => { let l = 9; for (const q of foes) l = Math.min(l, segDist(q.x, q.y, ax, ay, bx, by)); return l; };
// exact inelastic bank point: with wallRest = r, normal speed drops to r while tangential speed stays, so the reflection point mirrors T by (1 + 1/r) instead of 2
function bankPath(ax, ay, tx, ty, foes, clr, maxLen) {
  const solidsL = sight(), kRef = 1 + 1 / Math.max(0.15, CFG.wallRest); let best = null;
  for (const e of mirrors()) {
    const nx = -e.ey, ny = e.ex, sa = (ax - e.x0) * nx + (ay - e.y0) * ny, st = (tx - e.x0) * nx + (ty - e.y0) * ny;
    if (sa * st <= 0 || Math.abs(sa) < 0.9 || Math.abs(st) < 0.9) continue;
    const dx = tx - kRef * st * nx - ax, dy = ty - kRef * st * ny - ay, den = dx * nx + dy * ny; if (Math.abs(den) < 1e-6) continue;
    const t = -sa / den; if (t <= 0 || t >= 1) continue;
    const bx = ax + dx * t, by = ay + dy * t, u = (bx - e.x0) * e.ex + (by - e.y0) * e.ey; if (u < 0.85 || u > e.L - 0.85) continue;
    const l1 = Math.hypot(bx - ax, by - ay), l2 = Math.hypot(tx - bx, ty - by), len = l1 + l2; if (len > maxLen || (best && len >= best.len)) continue;
    const c1x = bx - (bx - ax) / l1 * 0.45, c1y = by - (by - ay) / l1 * 0.45, c2x = bx + (tx - bx) / l2 * 0.45, c2y = by + (ty - by) / l2 * 0.45;
    if (!clearBand(ax, ay, c1x, c1y, solidsL, 0.42) || !clearBand(c2x, c2y, tx, ty, solidsL, 0.42)) continue;
    if (laneOf(foes, ax, ay, bx, by) < clr || laneOf(foes, bx, by, tx, ty) < clr) continue;
    best = { bx, by, len, l1, l2 };
  }
  return best;
}
const clearBand = (ax, ay, bx, by, solidsL, w) => { const [ux, uy] = norm(bx - ax, by - ay); return clearLine(ax, ay, bx, by, solidsL) && clearLine(ax - uy * w, ay + ux * w, bx - uy * w, by + ux * w, solidsL) && clearLine(ax + uy * w, ay - ux * w, bx + uy * w, by - ux * w, solidsL); };
// forward-simulate a candidate throw through real bounces (30 Hz step = 3x faster with no frame-time spikes!)
function simThrow(p, ax, ay, sp, atkY, foes, maxT = 1.65, spin = 0, padScale = 1) {
  const sx = p.x + ax * (p.r + disc.r + 0.15), sy = p.y + ay * (p.r + disc.r + 0.15);
  if (fieldCross(disc.x, disc.y, sx, sy, disc.r)) return { scored: false, bounces: 0, hitFoe: true, t: 0, endX: sx, endY: sy };
  const e = { x: sx, y: sy, vx: p.vx * 0.8 + ax * sp, vy: p.vy * 0.8 + ay * sp, r: disc.r, spin }, dt = 1 / 30;
  let bounces = 0, hitFoe = false;
  for (let t = 0; t < maxT; t += dt) {
    const sub = Math.min(3, Math.max(1, Math.ceil(Math.hypot(e.vx, e.vy) * dt / 0.35))), sdt = dt / sub;
    for (let k = 0; k < sub; k++) {
      applyCurve(e, sdt);
      const py = e.y; e.x += e.vx * sdt; e.y += e.vy * sdt;
      if (py !== e.y && (py - atkY) * (e.y - atkY) < 0) {
        const f = (atkY - py) / (e.y - py), gx = e.x - e.vx * sdt * (1 - f);
        if (Math.abs(gx) < GW - 0.35) return { scored: true, bounces, hitFoe, t: t + sdt * (k + 1), gx };
      }
      if (collideStatic(e, CFG.wallRest, true) > 1.5) bounces++;
    }
    for (const q of foes) if (Math.hypot(q.x + q.vx * Math.min(t, 0.45) * 0.65 - e.x, q.y + q.vy * Math.min(t, 0.45) * 0.65 - e.y) < q.r + disc.r + (q.role === 'goalie' ? 0.55 : 0.75) * padScale) { hitFoe = true; return { scored: false, bounces, hitFoe, t }; }
    const f = Math.exp(-0.03 * dt); e.vx *= f; e.vy *= f;
    if (Math.hypot(e.vx, e.vy) < 4) break;
  }
  return { scored: false, bounces, hitFoe, t: maxT };
}
// verify a bank pass actually arrives near the moving receiver without hitting a defender
function simBankPass(p, bx, by, m, sp, foes) {
  const [dx, dy] = norm(bx - p.x, by - p.y), vx0 = p.vx * 0.8, vy0 = p.vy * 0.8;
  const along = vx0 * dx + vy0 * dy, px = vx0 - along * dx, py = vy0 - along * dy, r = Math.min(0.95, Math.hypot(px, py) / sp), k = Math.sqrt(1 - r * r);
  const ax = -px / sp + k * dx, ay = -py / sp + k * dy;
  const sx = p.x + ax * (p.r + disc.r + 0.15), sy = p.y + ay * (p.r + disc.r + 0.15);
  if (fieldCross(disc.x, disc.y, sx, sy, disc.r)) return false;
  const e = { x: sx, y: sy, vx: p.vx * 0.8 + ax * sp, vy: p.vy * 0.8 + ay * sp, r: disc.r }, dt = 1 / 30;
  let bounced = false;
  for (let t = 0; t < 1.35; t += dt) {
    const sub = Math.min(3, Math.max(1, Math.ceil(Math.hypot(e.vx, e.vy) * dt / 0.35))), sdt = dt / sub;
    for (let i = 0; i < sub; i++) { e.x += e.vx * sdt; e.y += e.vy * sdt; if (collideStatic(e, CFG.wallRest, true) > 1.5) bounced = true; }
    for (const q of foes) if (Math.hypot(q.x + q.vx * Math.min(t, 0.5) * 0.65 - e.x, q.y + q.vy * Math.min(t, 0.5) * 0.65 - e.y) < q.r + disc.r + 0.65) return false;
    if (bounced) {
      let mx = m.x + m.vx * t, my = m.y + m.vy * t;
      if (m.spot) { const sdx = m.spot[0] - m.x, sdy = m.spot[1] - m.y; if ((m.vx * sdx + m.vy * sdy) > 0 && Math.hypot(m.vx, m.vy) * t > Math.hypot(sdx, sdy)) { mx = m.spot[0]; my = m.spot[1]; } }
      if (Math.hypot(mx - e.x, my - e.y) < 1.9) return true;
    }
    const f = Math.exp(-0.03 * dt); e.vx *= f; e.vy *= f;
    if (Math.hypot(e.vx, e.vy) < 4) break;
  }
  return false;
}
// pick a goal point the disc can actually reach: clear straight shot, whipped banana curve, physics-verified 1-bounce bank, double-bounce geometry shot, or 70 m/s Solar Overcharge snipe
function findShot(p, atkY, foes) {
  const solidsL = sight(), dirY = Math.sign(atkY), gl = foes.find((q) => q.role === 'goalie'), fieldFoes = foes.filter((q) => q !== gl); let best = null;
  const hotOT = G.clock - (p.oneTimerAt || -9) < 0.45;
  let nearFoe = 99; for (const q of fieldFoes) nearFoe = Math.min(nearFoe, Math.hypot(q.x - p.x, q.y - p.y));
  const estSp = hotOT ? Math.max(44, (p.oneTimerSp || 32) + 11) : throwSpeed(p.god ? 0.78 : 0.68);
  const edgePad = p.god ? 0.42 : 0.52;
  const pts = p.god ? [-1, -0.72, -0.44, 0, 0.44, 0.72, 1] : [-1, -0.5, 0, 0.5, 1];
  const goalieCanSave = (gx, flightT) => {
    if (!gl || gl.stun > 0) return false;
    const glAt = gl.x + gl.vx * Math.min(flightT, 0.22);
    const glGap = Math.abs(gx - glAt);
    // Only reject truly savable slow center-mass shots; sharp corners, curves, one-timers & 70 m/s Solar shots fire cleanly!
    const glReach = gl.r + disc.r + 0.30 + Math.max(0, flightT - 0.16) * 4.4;
    return glGap < glReach;
  };
  for (const f of pts) {
    const gx = f * (GW - edgePad), l = Math.hypot(gx - p.x, atkY - p.y);
    if (p.god && (atkY - p.y) * dirY < 1.2) continue;
    if (!clearBand(p.x, p.y, gx, atkY, solidsL, p.god ? 0.42 : 0.48)) continue;
    const lane = p.god ? dynLane(fieldFoes, p.x, p.y, gx, atkY, estSp) : laneOf(fieldFoes, p.x, p.y, gx, atkY);
    if (lane < (p.god ? 1.15 : 1.25)) continue;
    const glPx = gl ? gl.x + gl.vx * 0.22 : 0, glPy = gl ? gl.y + gl.vy * 0.16 : 0;
    const glLane = gl ? Math.min(segDist(gl.x, gl.y, p.x, p.y, gx, atkY), segDist(glPx, glPy, p.x, p.y, gx, atkY)) : 9;
    if (glLane < (p.god ? (hotOT ? 0.88 : 1.32) : 0.85)) continue;
    const glGap = gl ? Math.abs(gx - glPx) : 3.8;
    if (p.god && !hotOT && gl && gl.stun <= 0 && glGap < 1.25) continue;
    const overcharge = p.god && !hotOT && nearFoe > 5.4 && l >= 10 && l <= 31 && glGap >= 1.15;
    const testSp = overcharge ? 70 : estSp;
    let flightT = l / Math.max(20, testSp);
    if (p.god) {
      const [dx, dy] = norm(gx - p.x, atkY - p.y), vx0 = p.vx * 0.8, vy0 = p.vy * 0.8;
      const along = vx0 * dx + vy0 * dy, px = vx0 - along * dx, py = vy0 - along * dy;
      const reqSp = Math.max(testSp, Math.min(overcharge ? 70 : 52, testSp - along * 0.75));
      const r = Math.min(0.95, Math.hypot(px, py) / reqSp), k = Math.sqrt(1 - r * r);
      const res = simThrow(p, -px / reqSp + k * dx, -py / reqSp + k * dy, reqSp, atkY, fieldFoes, 1.35, 0, 0.28);
      if (!res.scored || res.hitFoe) continue;
      flightT = res.t;
      if (!hotOT && !overcharge && goalieCanSave(res.gx ?? gx, flightT)) continue;
    }
    const awayFromGoalie = Math.min(4.4, glGap) * (p.god ? 2.25 : 1.15);
    const wrongFoot = p.god && gl && (gx - gl.x) * gl.vx < -0.9 ? 2.8 : 0;
    const farBonus = p.god && l > BUBBLE + 1.2 ? 1.4 : 0;
    const score = Math.min(lane, 4) + awayFromGoalie + wrongFoot + farBonus + Math.min(glLane, 3) * 0.75 - l * 0.02 + (overcharge ? 3.2 : 0) + (hotOT ? 2.6 : 0);
    if (!best || score > best.score) best = { ax: gx, ay: atkY, len: l, bank: false, dbl: false, overcharge, score };
  }
  if (p.god && Math.abs(p.y - atkY) >= 7.0 && Math.abs(p.y - atkY) <= 29) {
    const spCurv = throwSpeed(0.78);
    for (const s of [-1, 1]) for (const spMag of [0.76, 0.98]) for (const off of [4.2, 6.8, 9.6]) {
      const tx = s * off, ty = atkY, spin = s * dirY * spMag;
      const [dx, dy] = norm(tx - p.x, ty - p.y), vx0 = p.vx * 0.8, vy0 = p.vy * 0.8;
      const along = vx0 * dx + vy0 * dy, px = vx0 - along * dx, py = vy0 - along * dy, r = Math.min(0.95, Math.hypot(px, py) / spCurv), k = Math.sqrt(1 - r * r);
      const res = simThrow(p, -px / spCurv + k * dx, -py / spCurv + k * dy, spCurv, atkY, fieldFoes, 1.4, spin, 0.25);
      if (res.scored && !res.hitFoe && res.bounces === 0) {
        const gGap = gl ? Math.abs((res.gx ?? 0) - gl.x) : 3.5;
        if (gGap < 1.15) continue;
        const cScore = 5.2 + Math.min(4.4, gGap) * 2.25 + (Math.abs(p.y - atkY) > BUBBLE ? 1.5 : 0) - res.t * 0.75;
        if (!best || cScore > best.score) best = { ax: tx, ay: ty, len: Math.hypot(tx - p.x, ty - p.y), bank: false, dbl: false, spin, score: cScore };
      }
    }
  }
  if (best && (!p.god || best.score >= 8.2)) return best;
  if (!CFG.bank) return best;
  const spBank = throwSpeed(0.86);
  for (const gx of [0, -1.6, 1.6]) {
    const bk = bankPath(p.x, p.y, gx, atkY, fieldFoes, p.god ? 1.0 : 1.3, 35);
    if (!bk) continue;
    const [dx, dy] = norm(bk.bx - p.x, bk.by - p.y), vx0 = p.vx * 0.8, vy0 = p.vy * 0.8;
    const along = vx0 * dx + vy0 * dy, px = vx0 - along * dx, py = vy0 - along * dy, r = Math.min(0.95, Math.hypot(px, py) / spBank), k = Math.sqrt(1 - r * r);
    const res = simThrow(p, -px / spBank + k * dx, -py / spBank + k * dy, spBank, atkY, fieldFoes, 1.65, 0, p.god ? 0.3 : 1);
    if (res.scored && !res.hitFoe) {
      const gGap = gl ? Math.abs((res.gx ?? gx) - gl.x) : 3.5;
      if (p.god && gl && gl.stun <= 0 && gGap < 1.30) continue;
      const bScore = p.god ? 4.6 + Math.min(4.2, gGap) * 2.0 - res.t * 0.55 : 1;
      if (!best || (p.god ? bScore > best.score : bk.len < best.len)) best = { ax: bk.bx, ay: bk.by, len: bk.len, bank: true, dbl: res.bounces >= 2, score: bScore };
    }
  }
  if (best || !LG(p, 'shoot') || Math.abs(p.y - atkY) > 26) return best;
  p.trickFlip = !p.trickFlip;
  if (p.trickFlip && !p.god) {
    const spCurv = throwSpeed(0.78);
    for (const s of [-1, 1]) for (const off of [4.8, 7.4]) {
      const tx = s * off, ty = atkY, spin = s * dirY * 0.92;
      const [dx, dy] = norm(tx - p.x, ty - p.y), vx0 = p.vx * 0.8, vy0 = p.vy * 0.8;
      const along = vx0 * dx + vy0 * dy, px = vx0 - along * dx, py = vy0 - along * dy, r = Math.min(0.95, Math.hypot(px, py) / spCurv), k = Math.sqrt(1 - r * r);
      const res = simThrow(p, -px / spCurv + k * dx, -py / spCurv + k * dy, spCurv, atkY, foes, 1.4, spin);
      if (res.scored && !res.hitFoe && res.bounces === 0) {
        return { ax: tx, ay: ty, len: Math.hypot(tx - p.x, ty - p.y), bank: false, dbl: false, spin, score: 0.9 };
      }
    }
  } else {
    const spDbl = throwSpeed(0.92);
    const targets = [];
    for (const s of [-1, 1]) targets.push([s * (HW - 0.4), atkY - dirY * 2.5], [s * (HW - 0.4), atkY - dirY * 7.5], [s * 8.5, atkY + dirY * 3.1]);
    for (const [tx, ty] of targets) {
      const [dx, dy] = norm(tx - p.x, ty - p.y), vx0 = p.vx * 0.8, vy0 = p.vy * 0.8;
      const along = vx0 * dx + vy0 * dy, px = vx0 - along * dx, py = vy0 - along * dy, r = Math.min(0.95, Math.hypot(px, py) / spDbl), k = Math.sqrt(1 - r * r);
      const res = simThrow(p, -px / spDbl + k * dx, -py / spDbl + k * dy, spDbl, atkY, fieldFoes, 1.75, 0, p.god ? 0.3 : 1);
      if (res.scored && !res.hitFoe && res.bounces >= 2) {
        const gGap = gl ? Math.abs((res.gx ?? 0) - gl.x) : 3.5;
        if (p.god && gl && gl.stun <= 0 && gGap < 1.35) continue;
        const len = Math.hypot(tx - p.x, ty - p.y) + 8;
        if (!best || res.t < best.t) best = { ax: tx, ay: ty, len, bank: true, dbl: true, t: res.t, score: 3.5 + gGap };
      }
    }
  }
  return best;
}
// a throw inherits 80% of our own drift, so aim to cancel the sideways part
function aimLead(p, tx, ty, sp) {
  const [dx, dy] = norm(tx - p.x, ty - p.y), vx = p.vx * 0.8, vy = p.vy * 0.8, along = vx * dx + vy * dy, px = vx - along * dx, py = vy - along * dy, r = Math.min(0.95, Math.hypot(px, py) / sp), k = Math.sqrt(1 - r * r);
  p.aimx = -px / sp + k * dx; p.aimy = -py / sp + k * dy;
}
// keep moving while winding up a throw: actively dodge away from nearby defenders in 360° (never brake to a stop!)
function evade(p, foes, dt) {
  if (p.god) {
    const ownY = p.team === 'A' ? GY : -GY;
    for (const q of foes) {
      if (q.boostT <= 0) continue;
      const dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy);
      const qsp = Math.hypot(q.vx, q.vy) || 1;
      if (d > 0.4 && d < 6.4 && (q.vx * dx + q.vy * dy) / (d * qsp) > 0.72) {
        const perp = Math.sign(q.vx * dy - q.vy * dx) || (p.x >= 0 ? -1 : 1);
        const [ux, uy] = norm(-q.vy * perp, q.vx * perp);
        const tx = p.x + ux * 5.2, ty = p.y + uy * 5.2;
        if (reelFree(tx, ty, p.r + 0.4, true, ownY)) { steer(p, tx, ty, 9.6); return; }
        const tx2 = p.x - ux * 5.2, ty2 = p.y - uy * 5.2;
        if (reelFree(tx2, ty2, p.r + 0.4, true, ownY)) { steer(p, tx2, ty2, 9.6); return; }
      }
    }
  }
  let f = null, fd = 99; for (const q of foes) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < fd) { fd = d; f = q; } }
  const atkY = p.team === 'A' ? -GY : GY, ownY = -atkY, dirY = Math.sign(atkY);
  if (!f || fd > 10) { drive(p, foes, atkY, dirY); return; } // nobody close: keep running upfield at full pace while the throw charges
  p.evT -= dt; if (!(p.evT > 0)) { p.evT = 0.45 + Math.random() * 0.4; p.evSign = Math.random() < 0.5 ? 1 : -1; }
  const [ux, uy] = norm(p.x - f.x, p.y - f.y), baseA = Math.atan2(uy, ux), solidsL = sight();
  let best = null;
  for (const len of [5.5, 3.4]) {
    for (const da of [0, 0.55 * p.evSign, -0.55 * p.evSign, 1.15 * p.evSign, -1.15 * p.evSign, 1.75 * p.evSign, -1.75 * p.evSign, Math.PI]) {
      const a = baseA + da, tx = p.x + Math.cos(a) * len, ty = p.y + Math.sin(a) * len;
      if (!reelFree(tx, ty, p.r + 0.45, true, ownY) || !clearLine(p.x, p.y, tx, ty, solidsL)) continue;
      let minF = 12; for (const q of foes) minF = Math.min(minF, Math.hypot(q.x + q.vx * 0.45 - tx, q.y + q.vy * 0.45 - ty), segDist(q.x, q.y, p.x, p.y, tx, ty) + 1.5);
      const sc = Math.min(minF, 9) * 1.8 - Math.abs(da) * 0.4 + (ty - p.y) * dirY * 0.15 + len * 0.15;
      if (!best || sc > best.sc) best = { tx, ty, sc };
    }
    if (best && best.sc > 4) break;
  }
  if (best) steer(p, best.tx, best.ty, 9.5);
  else steer(p, p.x + ux * 5, p.y + uy * 5, 9.5);
}
// where the receiver will be when the disc gets there (not where he is now): follow his velocity, but he stops at the spot he is running to
function interceptPt(p, m, sp) {
  let t = Math.hypot(m.x - p.x, m.y - p.y) / sp, x = m.x, y = m.y;
  for (let k = 0; k < 3; k++) {
    x = m.x + m.vx * t; y = m.y + m.vy * t;
    if (m.spot) { const dx = m.spot[0] - m.x, dy = m.spot[1] - m.y; if ((m.vx * dx + m.vy * dy) > 0 && Math.hypot(m.vx, m.vy) * t > Math.hypot(dx, dy)) { x = m.spot[0]; y = m.spot[1]; } }
    t = Math.hypot(x - p.x, y - p.y) / sp;
  }
  return inPoly(x, y, OUT) ? [x, y] : [m.x + m.vx * t * 0.5, m.y + m.vy * t * 0.5];
}
const dynLane = (foes, ax, ay, bx, by, sp) => {
  const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, tf = L / Math.max(8, sp);
  let l = 9;
  for (const q of foes) {
    l = Math.min(l, segDist(q.x, q.y, ax, ay, bx, by));
    const u = Math.max(0, Math.min(1, ((q.x - ax) * dx + (q.y - ay) * dy) / (L * L)));
    const tq = Math.min(0.65, u * tf);
    l = Math.min(l, segDist(q.x + q.vx * tq * 0.7, q.y + q.vy * tq * 0.7, ax, ay, bx, by));
  }
  return l;
};
function bestMate(p, foes, dirY) {
  let best = null, cur = null; // the current target is kept unless another is clearly better, so the aim and the charge don't flip every re-plan
  const solidsL = sight();
  for (const m of P) {
    if (m === p || m.team !== p.team || m.stun > 0) continue;
    const d = Math.hypot(m.x - p.x, m.y - p.y); if (d < 3 || d > 36) continue;
    const fwd = (m.y - p.y) * dirY; if (fwd < -14) continue;
    const lg = LG(p, 'mate');
    // alley-oop lead lob: when a Legend sees a teammate sprinting upfield into open space, drop a touch lob (16.5 m/s) ahead of their stride so they scoop it at full speed
    const sprinting = lg && m.role !== 'goalie' && m.vy * dirY > 5.2 && d >= 8 && d <= 17 && fwd > 3;
    // foosball rocket chain pass: crisp 28-36 m/s laser pass (quick 0.35 s charge so carriers don't pump-fake into tackles!)
    const atkY = dirY * GY;
    const canOneTimer = (p.god && m.role !== 'goalie' && d >= 5.5 && d <= 28 && fwd > -3) || (lg && m.role !== 'goalie' && Math.abs(m.y - atkY) < 25 && d >= 6 && d <= 26 && clearBand(m.x, m.y, 0, atkY, solidsL, 0.45));
    let lob = false, rocket = false;
    let sp0 = d < CFG.tossMax ? TOSS : Math.max(CFG.passMin, Math.min(CFG.passMax, d * CFG.passK));
    if (canOneTimer) { rocket = true; sp0 = Math.max(p.god ? 31 : 28, Math.min(p.god ? 38 : 36, d * (p.god ? 2.0 : 1.9))); }
    else if (sprinting && !p.god) {
      const lobSp = 16.5, [lx, ly] = interceptPt(p, m, lobSp);
      if (inPoly(lx, ly, OUT) && !solidsL.some((b) => hitSolid(b.poly, lx, ly, 0.8)) && clearBand(p.x, p.y, lx, ly, solidsL, disc.r + 0.08)) {
        const lLane = dynLane(foes, p.x, p.y, lx, ly, lobSp);
        let lOpen = 12; for (const q of foes) lOpen = Math.min(lOpen, Math.hypot(q.x + q.vx * 0.55 - lx, q.y + q.vy * 0.55 - ly));
        if (lLane >= CFG.lgLane + 0.8 && lOpen >= 4.2) { lob = true; sp0 = lobSp; }
      }
    }
    const [tx, ty] = lg ? interceptPt(p, m, sp0) : [m.x, m.y];
    const td = Math.hypot(tx - p.x, ty - p.y), tf = Math.min(0.75, td / Math.max(8, sp0));
    let bank = null, lane = 9, open = 9;
    for (const q of foes) open = Math.min(open, Math.hypot(q.x - m.x, q.y - m.y), lg ? Math.hypot(q.x + q.vx * tf * 0.6 - tx, q.y + q.vy * tf * 0.6 - ty) : 99);
    // check full disc width (0.48 m) on direct passes so throws stop clipping block corners
    const direct = (lg ? clearBand(p.x, p.y, tx, ty, solidsL, disc.r + 0.08) : clearLine(p.x, p.y, tx, ty, solidsL)) && (!lg || !solidsL.some((b) => hitSolid(b.poly, tx, ty, 0.55)));
    if (direct) {
      lane = lg ? dynLane(foes, p.x, p.y, tx, ty, sp0) : laneOf(foes, p.x, p.y, tx, ty);
      // Never zip a pass right across the enemy goalie's gloves in the crease!
      if (p.god) { const glF = foes.find((q) => q.role === 'goalie'); if (glF && segDist(glF.x, glF.y, p.x, p.y, tx, ty) < 2.6) lane = Math.min(lane, 0.5); }
    }
    if (!direct || (lg && CFG.bank && CFG.lgBank && lane < CFG.passLane + 0.8)) { // a legend also banks the disc round a covered lane, verified with real inelastic bounce physics
      const bsp = Math.min(CFG.passMax, Math.max(32, d * 2.2));
      const [bx0, by0] = lg ? interceptPt(p, m, bsp * 0.55) : [m.x, m.y];
      const bk = CFG.bank && (lg ? CFG.lgBank : Math.hypot(m.vx, m.vy) < 4) ? bankPath(p.x, p.y, bx0, by0, foes, CFG.passLane, 32) : null;
      if (bk) {
        const bt = bk.l1 / bsp + bk.l2 / (bsp * CFG.wallRest);
        if (!lg || (bt < 1.35 && simBankPass(p, bk.bx, bk.by, m, bsp, foes))) { bank = bk; lob = false; rocket = false; lane = (lg ? CFG.lgLane : CFG.passLane) + 2; }
      }
      if (!bank && !direct) { if (ST) ST.rej.los++; continue; }
    }
    const minLane = p.god ? CFG.lgLane + 1.05 : lg ? CFG.lgLane + 0.35 : CFG.passLane;
    const minOpen = p.god ? CFG.lgOpen + 0.65 : lg ? CFG.lgOpen + 0.35 : CFG.passOpen;
    if (lane < minLane || open < minOpen) { if (ST) ST.rej.cov++; continue; }
    let score = fwd * (lg ? 0.85 : 0.5) + (lg && m.role !== 'goalie' ? Math.max(0, Math.min(4, m.vy * dirY * 0.5)) : 0) + Math.min(open, 9) + Math.min(lane, 5) * 1.65 - (m.role === 'goalie' ? 5 : 0) - (bank ? (lg ? 1.2 : 3) : 0) + (lob ? 2.4 : 0) + (rocket ? 2.6 : 0);
    if (lg && p.role !== 'goalie') {
      let nf = 99; for (const q of foes) nf = Math.min(nf, Math.hypot(q.x - p.x, q.y - p.y));
      if (d < 7 && nf > 2.8 && !rocket) continue; // no tap passes unless pressed or firing a rocket one-timer setup
      if (m.role === 'goalie' && Math.abs(p.y + dirY * GY) > 20) continue; // the goalie is only an outlet when I am deep in my own end
      if (m === p.gotFrom) {
        // Give-and-Go: reward an instant return pass only when the passer genuinely broke 7.5+ m upfield behind the defense; otherwise block ping-pong
        const surged = (m.y - (m.passedY ?? m.y)) * dirY >= 7.5 && G.clock - (m.passedAt || -9) < 1.8;
        score += surged ? 2.0 : -7;
      }
      if (d < 9 && !rocket) score -= (9 - d) * 0.8; // short taps are what make passing look twitchy
      // cross-crease one-timer: huge bonus for a teammate open on the opposite side of the attacking goal from the goalie!
      const glFoe = foes.find((q) => q.role === 'goalie');
      if (Math.abs(m.y - atkY) < 20 && glFoe && m.x * glFoe.x < 0 && Math.abs(m.x - glFoe.x) > 3.5) score += 3.2;
      score += m.offRole === 'sniper' ? 3.8 : m.offRole === 'givego' ? 1.8 : m.offRole === 'roll' ? 2.5 : m.offRole === 'cut' ? 2.2 : m.offRole === 'enforcer' ? -4 : 0;
    }
    const c = { m, d: bank ? bank.len : td, score, bank, lob, rocket };
    if (p.pass && p.pass.m === m) cur = c;
    if (!best || score > best.score) best = c;
  }
  return cur && best && cur.score + (p.role === 'goalie' ? 5 : 2.5) >= best.score ? cur : best;
}
function openSpot(p, anchor, atkY, dirY, wing = 0) {
  const foes = P.filter((q) => q.team !== p.team && q.stun <= 0), mates = P.filter((q) => q.team === p.team && q !== p && q.role !== 'goalie');
  const lgS = LG(p, 'spot'), solids = sight();
  // lead the carrier slightly so teammates step into the lane that is opening up, not the one already behind him
  let ax = anchor.x, ay = anchor.y;
  if (lgS) { const lx = anchor.x + anchor.vx * 0.35, ly = anchor.y + anchor.vy * 0.35; if (inPoly(lx, ly, OUT) && !solids.some((b) => hitSolid(b.poly, lx, ly, 0.8))) { ax = lx; ay = ly; } }
  p.spotT -= 1 / 60;
  if (p.spot && p.spotT > 0) {
    if (!lgS) return p.spot;
    // bail out early if a defender stepped onto our lane, a teammate bunched into our space, or we drifted off our assigned wing
    const sl = laneOf(foes, ax, ay, p.spot[0], p.spot[1]);
    let so = 12; for (const q of foes) so = Math.min(so, Math.hypot(q.x - p.spot[0], q.y - p.spot[1]));
    let mt = 12; for (const q of mates) mt = Math.min(mt, Math.hypot(q.x - p.spot[0], q.y - p.spot[1]));
    if ((!wing || p.spot[0] * wing > 0.5) && sl >= CFG.lgLane + 0.25 && so >= CFG.lgOpen + 0.3 && mt >= 8.5 && clearBand(ax, ay, p.spot[0], p.spot[1], solids, disc.r + 0.05)) return p.spot;
  }
  p.spotT = (lgS ? 0.28 + Math.random() * 0.16 : 0.42 + Math.random() * 0.28) + (p.slot || 0) * 0.04;
  const rate = (sx, sy) => { // a good outlet: disc-wide pass lane, true left/right wing spacing away from carrier and teammates, far from defenders
    if (!inPoly(sx, sy, OUT) || solids.some((b) => hitSolid(b.poly, sx, sy, 1.1))) return -99;
    if (!(lgS ? clearBand(ax, ay, sx, sy, solids, disc.r + 0.05) : clearLine(ax, ay, sx, sy, solids))) return -99;
    const dc = Math.hypot(sx - ax, sy - ay); if (dc < 3.5 || dc > 33) return -99;
    let open = 12; for (const q of foes) open = Math.min(open, Math.hypot(q.x + q.vx * 0.35 - sx, q.y + q.vy * 0.35 - sy));
    let crowd = 0;
    for (const q of mates) {
      const md = Math.hypot(q.x - sx, q.y - sy);
      if (md < (lgS ? 11.5 : 6)) crowd += lgS ? (11.5 - md) * 1.6 : 5;
      if (lgS && q.spot) { const sd = Math.hypot(q.spot[0] - sx, q.spot[1] - sy); if (sd < 12) crowd += (12 - sd) * 1.5; }
    }
    const lane = laneOf(foes, ax, ay, sx, sy);
    let bonus = 0;
    if (lgS) {
      if (wing && sx * wing < 1.5) bonus -= 9; // stay on your assigned side of the court so the two teammates stretch both wings
      if (lane < CFG.lgLane + 0.35) bonus -= 8 + (CFG.lgLane + 0.35 - lane) * 4;
      if (open < CFG.lgOpen + 0.45) bonus -= 7 + (CFG.lgOpen + 0.45 - open) * 3;
      if (dc < 9.5) bonus -= (9.5 - dc) * 1.6; // spread wide from the carrier: never clump on top of the disc
      const gd = Math.hypot(sx, sy - atkY); if (gd < 24 && clearBand(sx, sy, 0, atkY, solids, 0.45)) bonus += 2.8 - gd * 0.05;
      bonus += Math.min(Math.abs(sx - ax), 13) * 0.28; // stretch the court horizontally to pry lanes open
      const fwd = (sy - ay) * dirY; if (fwd > 3 && fwd < 22) bonus += Math.min(fwd, 16) * 0.16;
      if (anchor.role === 'goalie' && Math.abs(sx) >= 7 && fwd > 6) bonus += 2.2; // fast-break wing leak when our goalie grabs a save
      if (CFG.tunnels && Math.abs(ay) < 18 && Math.abs(sx) > TW.in + 1.2 && Math.abs(sy) < TW.half + 2) bonus += 1.4; // tunnel flank: slip through a side tunnel to pop out open
      for (const q of foes) if (q.role !== 'goalie' && (q.y - sy) * dirY > 0 && Math.abs(q.x - sx) < 3) bonus += 0.8;
    }
    return Math.min(open, 9.5) * 1.05 + Math.min(lane, 5) * (lgS ? 2.2 : 1.2) + bonus - crowd - Math.hypot(sx - p.x, sy - p.y) * 0.10 - Math.abs(sy - (atkY - dirY * 14)) * 0.07;
  };
  let best = null;
  const dys = lgS ? (Math.abs(ay) > BARR_Y - 1 && Math.abs(ax) < 6 ? [-2, 1, 5, 10, 15, 21] : [-2, 3, 7, 12, 17, 23]) : [4, 9, 14];
  const xs = (lgS ? (wing < 0 ? [-14, -11, -7.5, -4, 4] : wing > 0 ? [-4, 4, 7.5, 11, 14] : [-13.5, -9.5, -5.5, -1.5, 1.5, 5.5, 9.5, 13.5]) : [-11, -6, -2, 2, 6, 11]).map((v) => v * XS);
  for (const dy of dys) for (const x of xs) {
    const sx = x, sy = Math.max(-33, Math.min(33, ay + dirY * dy)), score = rate(sx, sy);
    if (score > -90 && (!best || score > best.score)) best = { sx, sy, score };
  }
  const keep = p.spot ? rate(p.spot[0], p.spot[1]) : -99; // only change plans for a clearly better spot, so nobody twitches between two
  if (best && !(keep > -90 && keep + 1.6 >= best.score)) p.spot = [best.sx, best.sy];
  else if (!p.spot || keep <= -90) p.spot = best ? [best.sx, best.sy] : [(wing || -Math.sign(ax || 1)) * 9, Math.max(-30, Math.min(30, ay + dirY * 10))];
  return p.spot;
}
// ---- Legend team offence: while a teammate carries, everyone has a job. Roles are re-planned about twice a second and kept while they still make sense.
// enforcer: if you're too close to the carrier to be a useful outlet, dive-tackle the nearest hunter to stun them and open space, then immediately roll wide; cut: attacking-zone threat; open: wide high-value passing outlet
const offPlan = { A: null, B: null };
function lgPlan(team, holder, atkY, dirY) {
  const old = offPlan[team];
  if (old && old.h === holder && G.clock - old.t < 0.35) return old;
  const prev = old && old.h === holder ? old.roles : new Map(), pl = offPlan[team] = { h: holder, t: G.clock, roles: new Map(), wings: new Map(), hunter: null };
  const mates = P.filter((q) => q.team === team && q !== holder && q.role !== 'goalie' && q.stun <= 0), foes = P.filter((q) => q.team !== team && q.role !== 'goalie' && q.stun <= 0);
  // split off-ball teammates cleanly to LEFT (-1) and RIGHT (+1) wings to prevent clumping and stretch the whole court
  if (mates.length === 2) {
    const [a, b] = mates, keep = Math.abs(a.x - (-9)) + Math.abs(b.x - 9) <= Math.abs(a.x - 9) + Math.abs(b.x - (-9));
    pl.wings.set(a, keep ? -1 : 1); pl.wings.set(b, keep ? 1 : -1);
  } else if (mates.length === 1) {
    pl.wings.set(mates[0], holder.x >= 0 ? -1 : 1);
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const hunter = foes.reduce((a, q) => (!a || dist(q, holder) < dist(a, holder) ? q : a), null); pl.hunter = hunter;
  const left = mates.slice(), give = (q, role, since) => { pl.roles.set(q, { role, since: since === undefined ? G.clock : since }); left.splice(left.indexOf(q), 1); };
  const hd = hunter ? dist(hunter, holder) : 99;
  for (const [q, r] of prev) { // after an offensive tackle (or if dive went on cooldown), immediately roll out into wide open space instead of lingering
    if (!left.includes(q) || (r.role !== 'enforcer' && r.role !== 'roll')) continue;
    const age = G.clock - r.since;
    if (r.role === 'enforcer' && hunter && hd < 9.5 && !atHome(hunter) && hunter.stun <= 0 && hunter.imm <= 0 && q.boostCd <= 0 && age < 1.1) give(q, 'enforcer', r.since);
    else if (r.role === 'enforcer') { q.screenCd = G.clock + 3.5; give(q, 'roll'); }
    else if (age < 1.6) give(q, 'roll', r.since);
  }
  // offensive enforcer: stun the hunter pressing the carrier — or in the attacking zone, clear out a defender blocking the shot lane (keeping the other teammate open)
  const nearAtk = Math.abs(holder.y - atkY) < 22;
  const blocker = nearAtk ? foes.filter((q) => !atHome(q) && q.stun <= 0 && q.imm <= 0 && segDist(q.x, q.y, holder.x, holder.y, 0, atkY) < 3.5).sort((a, b) => dist(a, holder) - dist(b, holder))[0] : null;
  const enfTarget = (hunter && hd < 9.5 && !atHome(hunter) && hunter.stun <= 0 && hunter.imm <= 0) ? hunter : blocker;
  pl.enfTarget = enfTarget;
  if (enfTarget && !pl.roles.size && left.length >= 2) {
    const q = left.filter((m) => !(m.screenCd > G.clock) && m.boostCd <= 0 && dist(m, holder) < 11 && dist(m, enfTarget) < 8.5).reduce((a, m) => (!a || dist(m, enfTarget) < dist(a, enfTarget) ? m : a), null);
    if (q) give(q, 'enforcer');
  }
  // Give-and-Go: if a teammate just passed to the carrier within the last 1.5 s, sprint upfield behind the defense for the return one-two!
  for (const q of left.slice()) {
    if (q === holder.gotFrom && G.clock - (q.passedAt || -9) < 1.5) { give(q, 'givego'); break; }
  }
  // God-Mode Hive-Mind: once past midfield (within 40 m of target goal), assign a dedicated weak-side 'sniper' opposite the goalie for rocket one-timers!
  const isGodTeam = holder && holder.god && Math.abs(holder.y - atkY) < 40;
  if (isGodTeam && left.length) {
    const glFoe = foes.find((q) => q.role === 'goalie');
    const weakSide = glFoe && Math.abs(glFoe.x) > 0.6 ? -Math.sign(glFoe.x) : -Math.sign(holder.x || 1);
    const sn = left.reduce((a, m) => {
      const sa = (a.x * weakSide > 0 ? 0 : 8) + Math.abs(a.y - atkY);
      const sm = (m.x * weakSide > 0 ? 0 : 8) + Math.abs(m.y - atkY);
      return sm < sa ? m : a;
    });
    give(sn, 'sniper');
    pl.wings.set(sn, weakSide);
  }
  const near = Math.abs(holder.y - atkY) < 32;
  if (near && left.length && !pl.roles.size) { // when nobody is enforcing/rolling/give-and-go, the closest attacker cuts for a shot while the other finds wide space
    const q = left.reduce((a, m) => (Math.abs(m.y - atkY) < Math.abs(a.y - atkY) ? m : a));
    const r = prev.get(q); give(q, 'cut', r && r.role === 'cut' ? r.since : undefined);
  }
  for (const q of left.slice()) give(q, 'open'); // always keep an active open outlet searching for wide, clear pass lanes
  return pl;
}
function doubleTeamSupport(p, holder, atkY, dirY) {
  const foes = P.filter((q) => q.team !== p.team && q.stun <= 0);
  const pressers = foes.filter((q) => {
    const d = Math.hypot(q.x - holder.x, q.y - holder.y);
    return d < 9.2 || (q.boostT > 0 && d < 11.5) || (q.windT > 0 && q.windV === holder && d < 10.5);
  });
  const urgent = pressers.length >= 2 || pressers.some((q) => Math.hypot(q.x - holder.x, q.y - holder.y) < 4.8 || q.boostT > 0);
  if (!urgent) return false;
  const fieldMates = P.filter((q) => q.team === p.team && q !== holder && q.role !== 'goalie' && q.stun <= 0)
    .sort((a, b) => Math.hypot(a.x - holder.x, a.y - holder.y) - Math.hypot(b.x - holder.x, b.y - holder.y));
  if (!fieldMates.length) return false;
  const solids = sight();
  const ok = (x, y) => inPoly(x, y, OUT) && !solids.some((b) => hitSolid(b.poly, x, y, 1.05));
  const clampX = (x) => Math.max(-HW + 2.2, Math.min(HW - 2.2, x));
  const clampY = (y) => Math.max(-33, Math.min(33, y));

  if (fieldMates[0] === p) {
    let pcx = 0, pcy = 0;
    for (const q of pressers) { pcx += q.x; pcy += q.y; }
    pcx /= pressers.length; pcy /= pressers.length;
    const [ex, ey] = norm(holder.x - pcx, holder.y - pcy);
    let best = null;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, ux = Math.cos(a), uy = Math.sin(a);
      for (const dist of [7.0, 9.6, 12.2]) {
        const sx = clampX(holder.x + ux * dist), sy = clampY(holder.y + uy * dist);
        if (!ok(sx, sy) || !clearBand(holder.x, holder.y, sx, sy, solids, disc.r + 0.08)) continue;
        const lane = laneOf(foes, holder.x, holder.y, sx, sy);
        if (lane < 1.35) continue;
        let open = 14; for (const q of foes) open = Math.min(open, Math.hypot(q.x + q.vx * 0.28 - sx, q.y + q.vy * 0.28 - sy));
        if (open < 3.2) continue;
        const awayDot = ux * ex + uy * ey;
        const fwd = (sy - holder.y) * dirY;
        const upOpen = clearBand(sx, sy, 0, atkY, solids, 0.45) ? 2.4 : 0;
        const sc = Math.min(lane, 5) * 2.5 + Math.min(open, 9) * 1.4 + awayDot * 2.6 + (fwd > -3 ? Math.min(fwd + 3, 12) * 0.22 : -2.5) + upOpen - Math.hypot(sx - p.x, sy - p.y) * 0.22;
        if (!best || sc > best.sc) best = { sx, sy, sc };
      }
    }
    if (best) {
      p.act = 'bailout'; p.offRole = 'bailout'; p.spot = [best.sx, best.sy];
      steer(p, best.sx, best.sy, 10); aimAt(p, holder.x, holder.y);
      return true;
    }
  }

  if (fieldMates.length >= 2 && fieldMates[1] === p) {
    const bail = fieldMates[0];
    const weakSide = Math.abs(holder.x) > 2.5 ? -Math.sign(holder.x) : (p.x >= 0 ? 1 : -1);
    const cands = [
      [clampX(weakSide * 7.8), clampY(atkY - dirY * 12.5)],
      [clampX(weakSide * 10.5), clampY(atkY - dirY * 15.5)],
      [clampX(weakSide * 5.2), clampY(atkY - dirY * 10.5)],
      [clampX(weakSide * 9.5), clampY(holder.y + dirY * 15)],
      [clampX(weakSide * 12.2), clampY(holder.y + dirY * 11)],
    ];
    let best = null;
    for (const [sx, sy] of cands) {
      if (!ok(sx, sy)) continue;
      let open = 14; for (const q of foes) open = Math.min(open, Math.hypot(q.x + q.vx * 0.32 - sx, q.y + q.vy * 0.32 - sy));
      if (open < 3.4) continue;
      const fromHolder = clearBand(holder.x, holder.y, sx, sy, solids, disc.r + 0.05) ? laneOf(foes, holder.x, holder.y, sx, sy) : 0;
      const fromBail = bail && clearBand(bail.x, bail.y, sx, sy, solids, disc.r + 0.05) ? laneOf(foes, bail.x, bail.y, sx, sy) : 0;
      const bestLane = Math.max(fromHolder, fromBail);
      if (bestLane < 1.3) continue;
      const shotLine = clearBand(sx, sy, 0, atkY, solids, 0.45) ? 4.5 : 0;
      const sc = Math.min(open, 10) * 1.4 + Math.min(bestLane, 5) * 2.0 + shotLine - Math.hypot(sx - p.x, sy - p.y) * 0.14;
      if (!best || sc > best.sc) best = { sx, sy, sc };
    }
    if (best) {
      p.act = 'combo'; p.offRole = 'combo'; p.spot = [best.sx, best.sy];
      steer(p, best.sx, best.sy, 10); aimAt(p, holder.x, holder.y);
      return true;
    }
  }
  return false;
}

function lgOffense(p, holder, atkY, dirY) {
  const pl = lgPlan(p.team, holder, atkY, dirY), r = pl.roles.get(p), wing = pl.wings.get(p) || 0, solids = sight();
  const foes = P.filter((q) => q.team !== p.team && q.stun <= 0);
  const mates = P.filter((q) => q.team === p.team && q !== p && q !== holder && q.role !== 'goalie' && q.stun <= 0);
  const ok = (x, y) => inPoly(x, y, OUT) && !solids.some((b) => hitSolid(b.poly, x, y, 1.1));
  const bestCand = (cands) => {
    let best = null;
    for (const [cx, cy] of cands) {
      if (!ok(cx, cy) || !clearBand(holder.x, holder.y, cx, cy, solids, disc.r + 0.05)) continue;
      const d = Math.hypot(cx - holder.x, cy - holder.y); if (d < (p.god ? 7.5 : 9.0) || d > 30) continue;
      const lane = laneOf(foes, holder.x, holder.y, cx, cy);
      let open = 12; for (const q of foes) open = Math.min(open, Math.hypot(q.x + q.vx * 0.3 - cx, q.y + q.vy * 0.3 - cy));
      if (lane < CFG.lgLane + 0.35 || open < CFG.lgOpen + 0.3) continue;
      let crowd = 0; for (const m of mates) { const md = Math.hypot(m.x - cx, m.y - cy); if (md < 11) crowd += (11 - md) * 1.5; }
      const gd = Math.hypot(cx, cy - atkY), shotB = gd < 22 && clearBand(cx, cy, 0, atkY, solids, 0.45) ? 3.2 : 0;
      const sc = Math.min(lane, 5) * 2.0 + Math.min(open, 9) + shotB - crowd - Math.hypot(cx - p.x, cy - p.y) * 0.1;
      if (!best || sc > best.sc) best = { pt: [cx, cy], sc };
    }
    return best ? best.pt : null;
  };
  p.offRole = r ? r.role : 'open'; let s = null; p.act = 'support';
  const et = pl.enfTarget || pl.hunter;
  const clampY = (y) => Math.max(-33, Math.min(33, y));
  if (r && r.role === 'enforcer' && et && et.stun <= 0 && !atHome(et) && p.boostCd <= 0) {
    const h = et, [lx, ly] = lungePoint(p, h), d = Math.hypot(lx - p.x, ly - p.y);
    p.act = 'enforcer'; p.spot = [lx, ly];
    steer(p, lx, ly, 9.6); aimAt(p, lx, ly);
    if (d < 5.2 && segDist(holder.x, holder.y, p.x, p.y, lx, ly) > 1.3 && h.imm <= 0 && h.blockT <= 0) { p.boostReq = true; }
    return;
  } else if (r && r.role === 'givego') { // sprint straight past the defense upfield on our wing for the one-two return pass
    const side = wing || (p.x >= 0 ? 1 : -1), clampX = (x) => Math.max(-13.5, Math.min(13.5, x));
    s = bestCand([[clampX(p.x + side * 3), clampY(p.y + dirY * 14)], [clampX(side * 9), clampY(p.y + dirY * 12)], [clampX(side * 6), clampY(atkY - dirY * 13)]]);
    p.act = 'givego';
  } else if (r && r.role === 'roll') { // sprint wide off the block into our assigned wing
    const side = wing || (p.x >= 0 ? 1 : -1), clampX = (x) => Math.max(-13.5, Math.min(13.5, x));
    s = bestCand([[clampX(side * 10.5), clampY(p.y + dirY * 10)], [clampX(side * 13), clampY(p.y + dirY * 6)], [clampX(side * 8), clampY(p.y + dirY * 14)]]);
    p.act = 'roll';
  } else if (r && r.role === 'sniper') { // God-Mode Hive-Mind: weak-side one-timer pocket opposite goalie, with close triangle fallback so carrier ALWAYS has a clean pass!
    const side = wing || -Math.sign(holder.x || 1);
    s = bestCand([[side * 7.8, clampY(atkY - dirY * 13.5)], [side * 10.5, clampY(atkY - dirY * 16)], [side * 5.2, clampY(atkY - dirY * 11)], [side * 9.5, clampY(holder.y + dirY * 10)], [side * 8.0, clampY(holder.y + dirY * 6)]]);
    p.act = 'sniper';
  } else if (r && r.role === 'cut') {
    const side = wing || -Math.sign(holder.x || 1);
    s = bestCand([[side * 6.5, clampY(atkY - dirY * 13)], [side * 11.5, clampY(atkY - dirY * 15)], [side * 4.5, clampY(atkY - dirY * 18)], [side * 10, clampY(holder.y + dirY * 11)]]);
    p.act = 'cut';
  } else if (p.god) {
    // Dedicated near-support triangle vertex so God carriers ALWAYS have a high-percentage 10-14 m outlet!
    const side = wing || -Math.sign(holder.x || 1);
    s = bestCand([[side * 9.5, clampY(holder.y + dirY * 11)], [side * 12.5, clampY(holder.y + dirY * 8)], [side * 6.5, clampY(holder.y + dirY * 13)], [side * 10.5, clampY(holder.y + dirY * 4)]]);
    p.act = 'triangle';
  }
  if (s) { p.spot = s; steer(p, s[0], s[1], 9.6); aimAt(p, holder.x, holder.y); return; }
  const o = openSpot(p, holder, atkY, dirY, wing); steer(p, o[0], o[1], 9.6); aimAt(p, holder.x, holder.y);
}
// a Legend / God defender who can reach a thrown disc by diving does it (reads curves & bounces too for God!)
function lgIntercept(p) {
  const bait = disc.rcv && p.markTarget === disc.rcv;
  if (disc.holder || disc.lastTeam === p.team || !disc.thrower || p.boostCd > 0 || p.recT > 0 || p.boostT > 0 || p.stun > 0 || disc.throwT < p.react * (p.god ? (bait ? 0.15 : 0.25) : (bait ? 0.35 : 0.5))) return false;
  const sp = Math.hypot(disc.vx, disc.vy); if (sp < 10) return false;
  const stamp = Math.round((G.clock - disc.throwT) * 20); if (p.icptStamp !== stamp) { p.icptStamp = stamp; p.icptGo = Math.random() < (p.god ? (bait ? 0.96 : 0.90) : Math.min(0.85, CFG.lgIcpt + (bait ? 0.25 : 0))); }
  if (!p.icptGo) return false;
  const ownY = p.team === 'A' ? GY : -GY;
  if (p.god) {
    const e = { x: disc.x, y: disc.y, vx: disc.vx, vy: disc.vy, r: disc.r, spin: disc.spin || 0 }, dtS = 0.05;
    for (let t = dtS; t <= 0.55; t += dtS) {
      applyCurve(e, dtS); e.x += e.vx * dtS; e.y += e.vy * dtS;
      collideStatic(e, CFG.wallRest, true);
      if (!inPoly(e.x, e.y, OUT)) break;
      const d = Math.hypot(e.x - p.x, e.y - p.y), reach = SP.dive * Math.min(t, SP.boostT) + CFG.diveReach + 0.55;
      if (d <= reach && d > 1.5 && d / SP.dive <= t + 0.05) {
        const dax = (e.x - p.x) / d, day = (e.y - p.y) / d;
        if (divePathClear(p, dax, day, Math.min(3.5, d)) && !diveCrossesOwnGoal(p, dax, day, ownY)) { p.boostReq = true; p.aimx = dax; p.aimy = day; return true; }
      }
    }
    return false;
  }
  for (let t = 0.08; t <= 0.5; t += 0.06) {
    const x = disc.x + disc.vx * t, y = disc.y + disc.vy * t, d = Math.hypot(x - p.x, y - p.y), reach = SP.dive * Math.min(t, SP.boostT) + CFG.diveReach + 0.5;
    if (!inPoly(x, y, OUT)) break;
    if (d <= reach && d > 1.6 && d / SP.dive <= t + 0.05 && !diveCrossesOwnGoal(p, (x - p.x) / d, (y - p.y) / d, ownY)) { p.boostReq = true; p.aimx = (x - p.x) / d; p.aimy = (y - p.y) / d; return true; }
  }
  return false;
}
// the carrier keeps the disc moving toward goal and slips defenders: pick a point a few strides away that is clear, away from every foe's path and still heads upfield; re-pick quickly when someone is close (a juke)
function drive(p, foes, atkY, dirY) {
  const ownY = -atkY;
  let near = 99, nearF = null; for (const q of foes) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < near) { near = d; nearF = q; } }
  const arrived = p.drive && Math.hypot(p.drive[0] - p.x, p.drive[1] - p.y) < 2.2;
  const blocked = p.drive && foes.some((q) => Math.hypot(q.x + q.vx * 0.3 - p.drive[0], q.y + q.vy * 0.3 - p.drive[1]) < 3.4);
  p.driveT -= 1 / 60;
  // GOD-MODE GOALIE-BAIT LATERAL DRAG: when in the attacking slot with space and a set goalie blocking the mouth, drag laterally across the arc to pull the goalie off center & open the far corner / cross-crease sniper!
  const dGoal = Math.hypot(p.x, p.y - atkY);
  const gl = foes.find((q) => q.role === 'goalie');
  // Smooth attacking force-field flank: approaching the enemy barrier head-on? Immediately whip wide around the cleaner pole at full speed (zero stutter!)
  const atkBarrY = Math.sign(atkY) * BARR_Y;
  const approachingAtkField = Math.sign(p.y) === Math.sign(atkY) && (atkBarrY - p.y) * dirY > -1.5 && (atkBarrY - p.y) * dirY < 9.5 && Math.abs(p.x) < 5.6;
  if (approachingAtkField) {
    const scoreFlank = (s) => {
      const fx = s * 7.6, fy = atkBarrY + dirY * 1.4;
      let mf = 12; for (const q of foes) mf = Math.min(mf, Math.hypot(q.x + q.vx * 0.35 - fx, q.y + q.vy * 0.35 - fy));
      return mf - Math.abs(p.x - fx) * 0.35;
    };
    const side = Math.abs(p.x) > 1.8 ? Math.sign(p.x) : (scoreFlank(1) >= scoreFlank(-1) ? 1 : -1);
    const fx = side * 7.6, fy = atkBarrY + dirY * 1.4;
    if (reelFree(fx, fy, p.r + 0.45, true, ownY)) { p.drive = [fx, fy]; p.driveT = 0.25; steer(p, fx, fy, 9.6); return; }
  }
  if (p.god && dGoal < 22 && dGoal > 7.5 && near > 4.2 && gl && gl.stun <= 0 && !p.shot) {
    if (!(p.baitT > 0)) { p.baitSide = p.x >= 0 ? -1 : 1; p.baitT = 0.55; }
    p.baitT -= 1 / 60;
    const bx = p.baitSide * Math.min(11.5, Math.max(7.5, Math.abs(p.x) + 4.5));
    const by = atkY - dirY * Math.max(11.5, Math.min(16.5, Math.abs(p.y - atkY)));
    if (reelFree(bx, by, p.r + 0.5, true, ownY) && clearLine(p.x, p.y, bx, by, sight())) {
      steer(p, bx, by, 9.6); return;
    }
  }
  // never slow down at a reached waypoint or blindly hold an old route when a defender closes in
  if (p.driveT > 0 && p.drive && !arrived && !blocked && !(near < 5.5 && p.driveT > 0.15)) { steer(p, p.drive[0], p.drive[1], 9.5); return; }
  const [gx, gy] = norm(-p.x * 0.35, atkY - p.y), solidsL = sight(); let best = null;
  const angles = near < 7.5 ? [-2.6, -2.0, -1.4, -0.85, -0.4, 0, 0.4, 0.85, 1.4, 2.0, 2.6, Math.PI] : [-1.25, -0.8, -0.4, 0, 0.4, 0.8, 1.25];
  for (const len of near < 6 ? [6.0, 3.8] : [7.5, 4.8]) {
    for (const a of angles) {
      const c = Math.cos(a), s = Math.sin(a), dx = gx * c - gy * s, dy = gx * s + gy * c, px = p.x + dx * len, py = p.y + dy * len;
      if (!reelFree(px, py, p.r + 0.5, true, ownY) || !clearLine(p.x, p.y, px, py, solidsL)) continue;
      let fd = 12; for (const q of foes) fd = Math.min(fd, Math.hypot(q.x + q.vx * 0.55 - px, q.y + q.vy * 0.55 - py), segDist(q.x, q.y, p.x, p.y, px, py) + 1.8);
      const fastBreak = p.god || (p.lg && G.clock - (p.stealAt || -9) < 3.0);
      const laneBonus = fastBreak && laneDir({ x: px, y: py }) === dirY ? (p.god ? 5.0 : 3.2) : 0; // Slingshot Breakaway: aggressively ride YOUR OWN purple arrow lane toward center court!
      const tunnelBonus = p.god && CFG.tunnels && near < 7.5 && Math.abs(py) < TW.half + 1 && Math.abs(px) > TW.in + 0.8 ? 2.6 : 0; // Slice into a side tunnel to break a heavy midfield press!
      const wallAvoid = p.god && !tunnelBonus && Math.abs(px) > HW - 3.0 ? -2.2 : 0;
      const score = Math.min(fd, 9.5) * (near < 6 ? 2.1 : 0.9) - Math.abs(a) * (near < 6 ? 0.25 : 1.4) - Math.max(Math.abs(atkY - py), 8) * (near < 6 ? 0.12 : 0.3) + laneBonus + tunnelBonus + wallAvoid + (p.drive && Math.sign(a) === p.driveSign ? 0.45 : 0);
      if (!best || score > best.score) best = { px, py, score, a };
    }
    if (best) break;
  }
  p.driveT = near < 6 ? 0.18 + Math.random() * 0.14 : 0.42 + Math.random() * 0.3;
  if (best) { p.drive = [best.px, best.py]; p.driveSign = Math.sign(best.a); steer(p, best.px, best.py, 9.5); }
  else if (Math.abs(p.y) > BARR_Y - 1.5 && Math.abs(p.x) < 6.2) { const side = p.x < 0 ? -1 : 1; p.drive = null; steer(p, side * 7, p.y, 9.5); }
  else if (nearF) { const [ux, uy] = norm(p.x - nearF.x, p.y - nearF.y); p.drive = null; steer(p, p.x + ux * 5, p.y + uy * 5, 9.5); }
  else { p.drive = null; steer(p, p.x * 0.4, atkY - dirY * 13, 8.5); }
}
// keep a goalie holding the disc strictly inside his own 11 m safe immunity bubble (max 9.3 m from bubble center)
function clampGoalieInBox(tx, ty, ownY) {
  const cy = Math.sign(ownY) * BUBBLE_Y, dx = tx, dy = ty - cy, d = Math.hypot(dx, dy);
  const maxR = BUBBLE - 1.7;
  return d <= maxR ? [tx, ty] : [(dx / d) * maxR, cy + (dy / d) * maxR];
}
// exit waypoint around the left or right goal post (if in the back pocket) and around the goal force-field poles, so a carrier never walks through the goal mouth or the glass
function exitBarrier(p, ownY, dirY, foes, stayInBox = false) {
  const sg = Math.sign(ownY), scoreSide = (s) => {
    let minF = 12; for (const q of foes) minF = Math.min(minF, Math.hypot(q.x - s * 6.4, q.y - sg * (BARR_Y + 1.8)));
    return minF - Math.abs(p.x - s * 6.4) * 0.4;
  };
  const side = Math.abs(p.x) > 1.2 ? Math.sign(p.x) : (scoreSide(1) >= scoreSide(-1) ? 1 : -1);
  if ((ownY - p.y) * sg < 0 && Math.abs(p.x) < GW + POST_W + 1.0) {
    const pt = [side * (GW + POST_W + 1.5), sg * Math.max(GY + 1.6, Math.abs(p.y))];
    return stayInBox ? clampGoalieInBox(pt[0], pt[1], ownY) : pt;
  }
  if (stayInBox) {
    return clampGoalieInBox(side * 6.3, sg * (BARR_Y + 1.8), ownY);
  }
  return Math.abs(p.x) < 5.9 ? [side * 7.0, sg * Math.max(BARR_Y + 2.3, Math.min(GY - 2.6, Math.abs(p.y)))] : [side * 7.0, sg * (BARR_Y - 3.2)];
}
function holderAI(p, dt, atkY, dirY) {
  const ownY = -atkY, foes = P.filter((q) => q.team !== p.team && q.stun <= 0);
  if (!p.shootSet) { p.shootSet = true; p.holdT = 0; p.planT = 0; p.pass = null; p.shot = null; p.shootDelay = 0.3 + Math.random() * 0.7; p.noise = (Math.random() - 0.5) * 1.8; p.chargeGoal = 0.45 + Math.random() * 0.5; p.holdMax = 3 + Math.random() * 3; p.passDelay = 0.9 + Math.random() * 0.9;
    if (p.god) { p.holdMax = 1.2 + Math.random() * 0.45; p.passDelay = 0.03; p.shootDelay = 0.02; p.noise = 0; p.chargeGoal = 0.62 + Math.random() * 0.16; }
    else {
      if (LG(p, 'pass')) { p.holdMax = CFG.lgHold[0] + Math.random() * CFG.lgHold[1]; p.passDelay = CFG.lgDelay[0] + Math.random() * CFG.lgDelay[1]; if (G.clock - (p.stealAt || -9) < 0.6) p.passDelay = 0.08; }
      if (LG(p, 'shoot')) { p.shootDelay = 0.12 + Math.random() * 0.2; p.noise *= 0.5; p.chargeGoal = 0.6 + Math.random() * 0.3; }
    }
    p.driveT = 0; p.drive = null; }
  let near = 99, nearF = null; for (const q of foes) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < near) { near = d; nearF = q; } }
  const dGoal = Math.hypot(p.x, p.y - atkY), goalie = p.role === 'goalie';
  p.holdT += dt; p.planT -= dt;
  if (p.planT <= 0) {
    p.planT = p.god ? 0.04 : (near < 5.5 ? 0.1 : 0.18);
    let np = bestMate(p, foes, dirY);
    if (np && passIntoOwnGoal(p, np)) np = null;
    if (np) { p.pass = np; p.passMiss = 0; }
    else if (goalie && p.pass && (p.passMiss = (p.passMiss || 0) + 0.2) < 0.8) { /* ride out brief flicker */ }
    else p.pass = null;
    p.shot = goalie || dGoal > (p.god ? 31 : 30) ? null : findShot(p, atkY, foes);
  }
  const lgp = LG(p, 'pass') && !goalie, pressed = lgp ? (near < (p.god ? (p.boostCd > 0.15 ? 5.2 : 3.6) : 3.3) && p.holdT > (p.god ? 0.06 : 0.3)) || p.holdT > p.holdMax : near < 4.5 || p.holdT > p.holdMax;
  const shotOpen = !!p.shot && (p.shot.bank ? p.shot.len < 32 : dGoal < (p.god ? 30 : lgp ? (p.shot.score > 4.5 || p.chain >= 1 ? 28 : 24) : 22));
  const danger = foes.some((q) => (q.windT > 0 && q.windV === p) || (q.boostT > 0 && Math.hypot(q.x - p.x, q.y - p.y) < 6.4) || (q.boostCd <= 0 && q.ramWait <= 0 && Math.hypot(q.x - p.x, q.y - p.y) < CFG.dangerR));
  const canDodge = CFG.dodge && !CFG.diveDrop && p.boostCd <= 0 && p.dodgePref;
  const behindOwn = Math.sign(p.y) === Math.sign(ownY) && Math.abs(p.y) > BARR_Y - 1.5 && Math.abs(p.x) < 6.0;
  const hotOneTimer = G.clock - (p.oneTimerAt || -9) < 0.45 && LG(p, 'shoot');
  // GOD GOALIE FREE SOLAR COUNTER-LAUNCH: if we just Perfect-Caught an enemy fiery shot inside our 2-pt box, immediately look for a blistering 70 m/s full-court Solar snipe or laser outlet pass!
  if (p.god && goalie && p.freeSolar && inZone(p, p.team)) {
    const solidsL = sight(), glF = foes.find((q) => q.role === 'goalie');
    const goalPts = glF && glF.x >= 0 ? [-GW + 0.55, 0, GW - 0.55] : [GW - 0.55, 0, -GW + 0.55];
    for (const gx of goalPts) {
      if (clearBand(p.x, p.y, gx, atkY, solidsL, 0.45) && dynLane(foes, p.x, p.y, gx, atkY, 70) >= 1.35) {
        shoot(p, gx, atkY, 0, 0, 'shot', 0, false);
        return;
      }
    }
    if (p.pass && p.pass.m.stun <= 0 && !p.pass.bank) {
      const [ix, iy] = interceptPt(p, p.pass.m, 68);
      if (clearBand(p.x, p.y, ix, iy, solidsL, disc.r + 0.08)) { shoot(p, ix, iy, 0, 0, 'pass', 0, false); return; }
    }
  }
  // GOD DROP-PASS GIVE-AND-GO: ONLY drop when a trailing teammate is clearly closer to the drop spot than EVERY opponent (near-100% completion!)
  if (p.god && !goalie && !hotOneTimer && !atHome(p) && nearF && near < 4.2 && (nearF.y - p.y) * dirY > -0.2 && Math.abs(p.y - ownY) > 15) {
    const pSp = Math.hypot(p.vx, p.vy);
    const [bx, by] = pSp > 1.2 ? [-p.vx / pSp, -p.vy / pSp] : [0, -dirY];
    const dropX = p.x + bx * 1.4, dropY = p.y + by * 1.4;
    let minFoeDrop = 99;
    for (const q of foes) minFoeDrop = Math.min(minFoeDrop, Math.hypot(q.x + q.vx * 0.18 - dropX, q.y + q.vy * 0.18 - dropY));
    const trailer = P.find((m) => {
      if (m === p || m.team !== p.team || m.role === 'goalie' || m.stun > 0) return false;
      const dx = m.x - p.x, dy = m.y - p.y, d = Math.hypot(dx, dy);
      if (d < 2.2 || d > 6.4) return false;
      if ((dx * bx + dy * by) / d < 0.60) return false;
      if (Math.hypot(m.x - dropX, m.y - dropY) >= minFoeDrop - 1.4) return false;
      return clearBand(p.x, p.y, m.x, m.y, sight(), 0.45);
    });
    if (trailer && !flightIntoOwnGoal(p, bx, by, 4, 0)) {
      doDropPass(p);
      steer(p, Math.max(-HW + 3, Math.min(HW - 3, p.x + (p.x >= 0 ? -5.5 : 5.5))), p.y + dirY * 4.5, 9.6);
      return;
    }
  }
  if (p.god && !goalie && !hotOneTimer && !atHome(p) && p.boostCd <= 0 && (p.jukeT || 0) <= 0 && nearF) {
    const imminent = near < 2.8 || (nearF.boostT > 0 && near < 5.6) || (nearF.windT > 0 && nearF.windV === p && nearF.windT <= 0.12 && near < 5.0);
    if (imminent && !(shotOpen && p.charge >= 0.48 && near > 2.3)) {
      const best = bestJukeDir(p, foes, nearF, atkY, ownY);
      if (best) { p.jukeDir = [best.jx, best.jy]; p.aimx = best.jx; p.aimy = best.jy; p.boostReq = true; p.charging = false; p.charge = 0; p.throwReq = false; return; }
    }
  }
  const fh = fieldHit({ x: p.x + p.vx * 0.20 + p.aimx * 0.95, y: p.y + p.vy * 0.20 + p.aimy * 0.95, r: disc.r + 0.22 });
  const wantFireNow = p.god && (hotOneTimer || (shotOpen && !fieldCross(p.x, p.y, p.x + p.aimx * (p.r + disc.r + 0.2), p.y + p.aimy * (p.r + disc.r + 0.2), disc.r)));
  if (fh && !wantFireNow) {
    if (behindOwn || (Math.sign(p.y) === Math.sign(ownY) && Math.abs(p.y) > BARR_Y - 2.5 && Math.abs(p.x) < 6.2)) {
      const [ex, ey] = exitBarrier(p, ownY, dirY, foes, goalie);
      steer(p, ex, ey, goalie ? 8.5 : 9.5); aimAt(p, ex, ey);
    } else if (Math.sign(p.y) === Math.sign(atkY) && Math.abs(p.y) > BARR_Y - 3.5 && Math.abs(p.x) < 6.4) {
      const side = Math.abs(p.x) > 1.2 ? Math.sign(p.x) : (p.vx >= 0 ? 1 : -1);
      const wx = side * 7.5, wy = Math.sign(atkY) * (BARR_Y + 1.2);
      steer(p, wx, wy, 9.6); aimAt(p, wx, wy);
    } else {
      const side = p.x >= 0 ? 1 : -1;
      const sx = p.x + fh[0] * 2.2 + side * (Math.abs(fh[1]) > 0.5 ? 3.5 : 0), sy = p.y + fh[1] * 2.2 + dirY * (Math.abs(fh[0]) > 0.5 ? 3.5 : 0);
      steer(p, sx, sy, 9.2); aimAt(p, sx, sy);
    }
    p.charging = false; p.charge = 0;
    return;
  }
  if (ST) { ST.hFrames++; if (p.pass) ST.hPass++; if (near < 4.5) ST.hPressed++; }
  const glFoe = foes.find((q) => q.role === 'goalie');
  const crossCreaseOpen = p.god && p.pass && !p.pass.bank && p.pass.m.role !== 'goalie' && Math.abs(p.pass.m.y - atkY) < 22 && glFoe && Math.abs(p.pass.m.x - glFoe.x) > 3.0 && p.pass.m.x * glFoe.x <= 0 && p.pass.score > 10.5 && !hotOneTimer;
  const godSetup = crossCreaseOpen && (!p.shot || (!p.shot.overcharge && !p.shot.spin && p.shot.score < 8.4));
  // GOD Tiki-Taka Fiery Chain Setup: on a x1/x2 hot catch outside deadly snipe range, zip an instant chain redirect to ignite a x3 🔥 SOLAR COMET!
  const godChainBoost = p.god && hotOneTimer && (p.chainCount || 0) < 3 && p.pass && !p.pass.bank && !p.pass.lob && p.pass.m !== p.gotFrom && p.pass.m.role !== 'goalie' && p.pass.score > 8.0 && (!shotOpen || (dGoal > 17 && p.shot && p.shot.score < 9.2));
  // GOD Proactive Goalie Fake-Pump: when in the attacking slot (< 20m) with a set goalie blocking our straight shot, pump-charge 0.24s -> Fake-Pump Cancel -> burst sideways to pull the goalie off post!
  if (p.god && !goalie && !hotOneTimer && !shotOpen && !p.fakedGoalie && dGoal < 20 && dGoal > 7.5 && near > 3.6 && glFoe && glFoe.stun <= 0 && clearBand(p.x, p.y, glFoe.x, atkY, sight(), 0.42)) {
    p.charging = true; aimAt(p, glFoe.x, atkY);
    if (p.charge >= 0.24) {
      p.fakedGoalie = true; doCancelCharge(p); p.planT = 0.04;
      const cutSide = p.x >= glFoe.x ? 1 : -1;
      p.drive = [Math.max(-HW + 3, Math.min(HW - 3, p.x + cutSide * 6.0)), p.y + dirY * 2.5]; p.driveT = 0.35;
      steer(p, p.drive[0], p.drive[1], 9.6);
      return;
    }
    evade(p, foes, dt);
    return;
  }
  if (!godSetup && !godChainBoost && shotOpen && (hotOneTimer || p.holdT > p.shootDelay) && (!pressed || !p.pass || dGoal < 21 || hotOneTimer) && !(danger && p.pass && dGoal > 15 && !hotOneTimer)) {
    const s = p.shot;
    const shieldBait = p.god && nearF && nearF.blockT > 0 && near < 6.5 && p.charge >= 0.22 && !p.fakedGoalie;
    if (shieldBait) {
      p.fakedGoalie = true; doCancelCharge(p); p.shot = null; p.planT = 0.16;
      const cutSide = p.x >= nearF.x ? 1 : -1;
      steer(p, Math.max(-HW + 3, Math.min(HW - 3, p.x + cutSide * 5.5)), p.y + dirY * 2.4, 9.6);
      return;
    }
    const useOv = !!s.overcharge && near > 5.0 && !danger;
    const quickSnap = p.god && (near < 4.4 || danger) && !s.bank && !s.spin;
    const cg = hotOneTimer && !s.bank && !s.spin ? 0.04 : useOv ? 1.0 : s.dbl ? 0.92 : s.bank ? 0.86 : s.spin ? 0.78 : quickSnap ? 0.64 : p.god ? Math.max(0.74, p.chargeGoal) : dGoal < 14 ? Math.min(p.chargeGoal, 0.56) : (danger && !p.god) ? Math.min(p.chargeGoal, 0.4) : p.chargeGoal;
    evade(p, foes, dt);
    shoot(p, s.ax, s.ay, cg, s.bank || s.spin ? 0 : p.noise * (hotOneTimer ? 0.12 : 0.45), s.bank ? 'bank' : 'shot', s.spin || 0, useOv);
    if (p.throwReq && p.god && !s.bank && !s.spin && !clearBand(p.x, p.y, s.ax, s.ay, sight(), 0.42)) {
      const alt = findShot(p, atkY, foes);
      if (alt && (alt.spin || alt.bank)) { p.shot = alt; p.throwReq = false; }
      else { p.throwReq = false; p.shot = null; p.planT = 0; }
    }
    return;
  }
  const chainHot = godChainBoost || (hotOneTimer && p.holdT >= (p.god ? 0.02 : 0.06) && p.pass && !p.pass.bank && !p.pass.lob && p.pass.m !== p.gotFrom && (p.pass.m.y - p.y) * dirY > (p.god ? -2 : 5) && p.pass.score > (p.god ? 7.2 : 14.5));
  if (p.pass && p.pass.m.stun <= 0 && (godSetup || chainHot || (pressed && (!lgp || p.pass.score > (p.god ? 3.5 : CFG.lgPressScore) || p.holdT > p.holdMax)) || (danger && !canDodge) || (goalie && p.holdT > (p.god ? 0.10 : p.lg ? 0.25 : 0.5)) || (p.pass.score > (G.clock - (p.stealAt || -9) < 0.8 ? 7.5 : p.god ? 6.5 : lgp ? CFG.lgGo : 12) && p.holdT > p.passDelay))) {
    const { m, d, bank, lob, rocket } = p.pass, toss = !p.god && d < CFG.tossMax && !bank && !lob && !rocket && !chainHot;
    const targetSp = toss ? TOSS : chainHot ? Math.min(64, Math.max(42, (p.oneTimerSp || 32) + 9)) : lob ? 16.5 : rocket ? Math.max(p.god ? 32 : 30, Math.min(p.god ? 39 : 37, d * 2.0)) : bank ? Math.min(CFG.passMax, Math.max(34, d * 2.2)) : Math.max(p.god ? 31 : CFG.passMin, Math.min(p.god ? 38 : CFG.passMax, d * (p.god ? 1.9 : CFG.passK)));
    let ix = 0, iy = 0;
    if (bank) { ix = bank.bx; iy = bank.by; } else { [ix, iy] = interceptPt(p, m, targetSp); }
    const [pdx, pdy] = norm(ix - p.x, iy - p.y);
    const alongDrift = (p.vx * pdx + p.vy * pdy) * 0.8;
    const throwSpReq = toss || chainHot ? targetSp : Math.max(18, Math.min(48, targetSp - alongDrift));
    const need = toss || chainHot ? 0 : Math.pow(Math.max(0, (throwSpReq - 14) / 38), 1 / 1.2); p.spin = 0;
    if (goalie) {
      const [ex, ey] = exitBarrier(p, ownY, dirY, foes, true);
      if (behindOwn || !atHome(p)) steer(p, ex, ey, 8.5);
      else { p.inx = p.iny = 0; }
    } else if (behindOwn) { const [ex, ey] = exitBarrier(p, ownY, dirY, foes, false); steer(p, ex, ey, 8.8); }
    else evade(p, foes, dt);
    aimLead(p, ix, iy, throwSpReq);
    if (need <= 0.02) { p.charge = Math.max(p.charge, need); p.throwReq = true; } else { p.charging = true; if (p.charge >= need) p.throwReq = true; }
    if (p.throwReq && flightIntoOwnGoal(p, p.aimx, p.aimy, throwSpReq, 0)) { p.throwReq = false; p.charging = false; p.charge = 0; p.pass = null; p.planT = 0; return; }
    if (p.throwReq && lgp && !bank && p.holdT <= p.holdMax && near >= 2.6) {
      if (!clearBand(p.x, p.y, ix, iy, sight(), disc.r + 0.05) || dynLane(foes, p.x, p.y, ix, iy, targetSp) < (p.god ? 0.95 : CFG.lgLane * 0.75)) { p.throwReq = false; p.pass = null; p.planT = 0; return; }
    }
    if (p.throwReq) p.kind = bank ? 'passBank' : lob ? 'passLob' : 'pass';
    return;
  }
  p.charging = false; p.charge = 0;
  if (behindOwn) {
    const [ex, ey] = exitBarrier(p, ownY, dirY, foes, goalie);
    steer(p, ex, ey, goalie ? 8.5 : 9.4); aimAt(p, ex, ey);
    return;
  }
  if (goalie) {
    const [gx, gy] = exitBarrier(p, ownY, dirY, foes, true);
    steer(p, gx, gy, 8.5); aimAt(p, Math.sign(gx || 1) * 14, atkY * 0.25);
    if (p.holdT > (p.god ? 0.85 : 2.0)) {
      const side = Math.sign(gx || p.x || 1), solidsL = sight();
      const cands = [[side * 15, Math.sign(ownY) * 6], [side * 12, atkY * 0.3], [-side * 15, Math.sign(ownY) * 6]];
      for (const [tx, ty] of cands) {
        const [ax, ay] = norm(tx - p.x, ty - p.y);
        if (clearBand(p.x, p.y, tx, ty, solidsL, disc.r + 0.08) && !fieldCross(p.x, p.y, p.x + ax * 2.5, p.y + ay * 2.5, disc.r) && !flightIntoOwnGoal(p, ax, ay, throwSpeed(0.68), 0)) {
          shoot(p, tx, ty, 0.68, 0, 'pass');
          break;
        }
      }
    }
    return;
  }
  if (p.god && !goalie && near < 3.6 && p.boostCd <= 0 && (p.jukeT || 0) <= 0 && !atHome(p) && nearF) {
    const best = bestJukeDir(p, foes, nearF, atkY, ownY);
    if (best) { p.jukeDir = [best.jx, best.jy]; p.aimx = best.jx; p.aimy = best.jy; p.boostReq = true; return; }
  }
  aimAt(p, 0, atkY); drive(p, foes, atkY, dirY);
}

// ---------------------------------------------------------------- flow
function reelFree(x, y, r, carry = false, ownY = 0) { // can a player's body stand here? (outline, blocks, tunnel walls, goal posts, force-field poles; plus force fields and own goal mouth when carrying the disc)
  if (hitContainer(OUT, x, y, r)) return false;
  const lists = CFG.tunnels ? [BLK, WALLS, POSTS, FIELD_POSTS] : [BLK, POSTS, FIELD_POSTS];
  for (const list of lists) for (const b of list) { if (x < b.bb[0] - r || x > b.bb[2] + r || y < b.bb[1] - r || y > b.bb[3] + r) continue; if (hitSolid(b.poly, x, y, r)) return false; }
  if (carry) {
    const cr = r + disc.r + 0.35;
    for (const b of (CFG.tunnels && CFG.gates ? FIELDS : BARR)) { if (x < b.bb[0] - cr || x > b.bb[2] + cr || y < b.bb[1] - cr || y > b.bb[3] + cr) continue; if (hitSolid(b.poly, x, y, cr)) return false; }
    if (ownY && Math.abs(x) < GW + cr && Math.abs(y - ownY) < 0.7 + cr) return false; // carriers treat their own goal mouth as impassable from BOTH sides
  }
  return true;
}
const reelApi = { get P() { return P; }, get disc() { return disc; }, get G() { return G; }, setTS(v) { TS = v; } };
// pick a clean open spawn point for the disc after a goal (never inside a Bow-Tie or other map block!)
function safeDiscSpawn(side) {
  if (side == null) return [0, 0];
  const tryPts = [
    [(Math.random() - 0.5) * 4, side * 12.2],
    [side * (Math.random() < 0.5 ? -5.0 : 5.0), side * 15.5],
    [0, side * 10.5],
    [0, side * 22.5],
  ];
  for (const [x, y] of tryPts) if (reelFree(x, y, 1.35)) return [x, y];
  return [0, side * 11];
}
function resetRound(side) {
  ZN = mkZN(); resetPlayers(); disc.holder = null; disc.frozen = false; disc.vx = disc.vy = 0; disc.spin = 0; disc.overcharge = 0; disc.oneTimer = 0; disc.trail.length = 0;
  const [sx, sy] = G.discTo ? G.discTo : safeDiscSpawn(side);
  disc.x = sx; disc.y = sy; disc.lastTeam = null; disc.thrower = null; G.discTo = null; G.rep = null;
  G.mode = 'count'; G.t = MENU ? 0.32 : 1.4; G.msg = 'READY'; G.msgT = G.t; rpNew();
}
const REPORT_T = 6, GLIDE_T = 2.2;
function startGlide() { // the defenders who are already close walk calmly back to their start spots; the scorers and anyone far away jump there instead of being dragged across the screen
  const side = G.next, scorers = side < 0 ? 'A' : 'B';
  for (const p of P) {
    const [sx, sy] = spawnOf(p); p.stun = 0; p.boostT = 0; p.recT = 0; p.blockT = 0;
    if (p.team === scorers || Math.hypot(sx - p.x, sy - p.y) > 10 * 1.25) { p.tpFx = [p.x, p.y]; p.tpT = 0.5; p.x = sx; p.y = sy; p.vx = p.vy = 0; p.aimx = 0; p.aimy = p.team === 'A' ? -1 : 1; }
    p.gx = p.x; p.gy = p.y; p.tx = sx; p.ty = sy;
  }
  G.dgx = disc.x; G.dgy = disc.y; G.discTo = safeDiscSpawn(side);
  if (Math.hypot(G.discTo[0] - disc.x, G.discTo[1] - disc.y) > 10 * 1.25) { disc.x = G.dgx = G.discTo[0]; disc.y = G.dgy = G.discTo[1]; G.discPop = 0.5; }
  G.mode = 'glide'; G.t = GLIDE_T; G.msgT = 0;
}
function skipReport() { if (!ONLINE && G.mode === 'report' && G.rt > 1.2) startGlide(); }
function glideStep(dt) {
  const u = 1 - Math.max(0, G.t) / GLIDE_T, e = u * u * (3 - 2 * u), de = 6 * u * (1 - u) / GLIDE_T;
  for (const p of P) { if (p.tpT > 0) p.tpT -= dt; const dx = p.tx - p.gx, dy = p.ty - p.gy; p.x = p.gx + dx * e; p.y = p.gy + dy * e; p.vx = dx * de; p.vy = dy * de; const d = Math.hypot(dx, dy); if (d > 0.5) { p.aimx = dx / d; p.aimy = dy / d; } }
  if (G.discPop > 0) G.discPop -= dt;
  disc.x = G.dgx + (G.discTo[0] - G.dgx) * e; disc.y = G.dgy + (G.discTo[1] - G.dgy) * e;
}
function stepSim(dt) {
  if (onReelUpdate && MENU) onReelUpdate(dt); else if (TS !== 1) TS = 1;
  G.clock += dt; if (G.msgT > 0) G.msgT -= dt; if (G.discPop > 0 && G.mode !== 'glide') G.discPop -= dt;
  if (G.mode === 'count') { G.t -= dt; if (G.t <= 0) { G.mode = 'play'; G.msg = 'GO!'; G.msgT = 0.7; for (const p of P) { const s = p.team === 'A' ? -1 : 1; p.vy = s * 10; } } }
  else if (G.mode === 'final') return; // the match is over: the winners dance until the result card sends you on
  else if (G.mode === 'goal') { G.t -= dt; if (G.t <= 0) { if (TRAIN) trainDisc(); else if (!AUTO && ((CFG.matchMode === 'time' && G.ot && G.score.A !== G.score.B) || (CFG.matchMode !== 'time' && CFG.target && Math.max(G.score.A, G.score.B) >= CFG.target))) { G.mode = 'final'; G.t = 0; G.rep = null; G.msgT = 0; } else if (MENU && Math.max(G.score.A, G.score.B) >= 9) { G.score.A = G.score.B = 0; resetRound(G.next); } else if (G.rep) { G.mode = 'report'; G.t = REPORT_T; G.rt = 0; } else resetRound(G.next); } }
  else if (G.mode === 'report') { G.t -= dt; G.rt += dt; if (G.t <= 0) startGlide(); }
  else if (G.mode === 'glide') { G.t -= dt; if (G.t <= 0) { resetRound(G.next); return; } glideStep(dt); return; }
  if (G.mode === 'play' && !MENU && !TRAIN && !AUTO && CFG.matchMode === 'time') {
    if (!G.ot) {
      G.rem = Math.max(0, (G.rem ?? CFG.timeSec ?? 180) - dt);
      if (G.rem <= 0) {
        if (G.score.A !== G.score.B) { G.mode = 'final'; G.t = 0; G.rep = null; G.msgT = 0; return; }
        G.ot = true; G.msg = 'OVERTIME · NEXT GOAL WINS!'; G.msgT = 2.2;
      }
    }
  }
  const n = Math.max(2, Math.min(4, Math.ceil(dt * 240))), h = dt / n; // 240–288 Hz physics whether on 60 Hz or 144+ Hz monitors
  if (G.mode === 'play') {
    zoneStep(dt);
    if (!MENU && !TRAIN) { MT.dur += dt; if (disc.holder) MT.poss[disc.holder.team] += dt; }
  }
  for (const p of P) controls(p, dt);
  for (let i = 0; i < n; i++) { for (const p of P) movePlayer(p, h); collidePlayers(); moveDisc(h); }
  if (ST && G.mode === 'play') collect(dt);
  if (G.mode === 'play') rpTick(dt);
  if (!disc.frozen) { disc.trail.push([disc.x, disc.y]); if (disc.trail.length > 16) disc.trail.shift(); }
}

// ---------------------------------------------------------------- render
// the radar is big enough to read on a wide screen; the sound button sits right beside it

  // ---- Dedicated Server / Online Match helpers
  function onlineRoster(roster, mePid) {
    const out = []; meP = null;
    for (const r of roster) {
      const role = r.slot === 0 ? 'goalie' : 'striker', isHuman = r.pid != null, isMe = isHuman && r.pid === mePid;
      const p = mkPlayer(r.team, role, r.slot, isHuman);
      p.name = r.name || null; p.hero = r.hero; p.kit = r.kit || 0; p.trail = trailOk(r.trail) ? r.trail : 'team'; p.stunfx = stunOk(r.stunfx) ? r.stunfx : 'stars'; p.charm = charmOk(r.charm) ? r.charm : 'arrow';
      p.me = isMe; p.remote = isHuman && !isMe; p.pid = r.pid; p.net = p.remote ? { ix: 0, iy: 0, ax: 0, ay: r.team === 'A' ? -1 : 1, sp: 0 } : null;
      if (isMe) meP = p; out.push(p);
    }
    return out;
  }
  let pidMap = new Map();
  const rebuildPidMap = () => {
    pidMap.clear();
    for (const p of P) if (p.remote && p.pid != null) pidMap.set(p.pid, p);
  };
  function startDedicated(o) {
    ONLINE = { role: 'host', me: -1, roster: o.roster, n: 0, sentRep: undefined };
    MENU = false; TRAIN = null; AUTO = false;
    setMap(o.map || 'classic');
    CFG.matchMode = o.matchMode === 'time' ? 'time' : 'score';
    CFG.target = Number(o.target) || 10;
    CFG.timeSec = Number(o.timeSec) || 180;
    CFG.teamSize = Math.max(1, Math.min(4, Number(o.teamSize) | 0 || 4));
    CFG.skillUp = Number(o.skill) || 0;
    evQueue.length = 0;
    newGame();
    rebuildPidMap();
  }
  function applyInput(pid, d) {
    if (!ONLINE || ONLINE.role !== 'host' || !d) return null;
    const p = pidMap.get(pid);
    if (d.t === 'in' && p) {
      const ix = Math.max(-1, Math.min(1, fin(d.ix))), iy = Math.max(-1, Math.min(1, fin(d.iy)));
      const length = Math.max(1, Math.hypot(ix, iy));
      p.net.ix = ix / length; p.net.iy = iy / length;
      const [ax, ay] = norm(fin(d.ax), fin(d.ay, -1)); p.net.ax = ax; p.net.ay = ay;
      p.net.sp = Math.max(-1, Math.min(1, fin(d.sp)));
    } else if (d.t === 'ev' && p) {
      if (d.k === 'down') { if (G.mode === 'play' && p.stun <= 0) p.charging = true; }
      else if (d.k === 'up') { if (p.charging) { if (disc.holder === p) p.throwReq = true; else { p.charging = false; p.charge = 0; } } }
      else if (d.k === 'boost') p.boostReq = true;
      else if (d.k === 'block') p.blockReq = true;
      else if (d.k === 'cancel') doCancelCharge(p);
      else if (d.k === 'drop') doDropPass(p);
    } else if (d.t === 'p') return { t: 'q', n: d.n };
    return null;
  }
  function dropPlayer(pid) {
    const p = pidMap.get(pid) || P.find((q) => q.remote && q.pid === pid); if (!p) return;
    pidMap.delete(pid);
    p.human = p.remote = p.me = false; p.net = null; p.charging = false; p.charge = 0; p.throwReq = false; p.boostReq = false; p.pid = null; p.name = null;
    if (p.role !== 'goalie') p.persona = 'flanker';
    if (CFG.skillUp >= 2) applyGod(p);
    else if (CFG.skillUp >= 1) applyLegend(p);
    else applyTier(p);
  }
  function takeOverBot(rosterIdx, pid, pick = {}) {
    const p = P[rosterIdx]; if (!p) return false;
    p.pid = pid; p.human = true; p.remote = true; p.me = false;
    p.name = pick.name || 'PLAYER';
    if (pick.hero) p.hero = pick.hero;
    p.kit = pick.kit || 0;
    if (pick.trail && trailOk(pick.trail)) p.trail = pick.trail;
    if (pick.stunfx && stunOk(pick.stunfx)) p.stunfx = pick.stunfx;
    if (pick.charm && charmOk(pick.charm)) p.charm = pick.charm;
    p.net = { ix: 0, iy: 0, ax: p.aimx || 0, ay: p.aimy || (p.team === 'A' ? -1 : 1), sp: 0 };
    p.charging = false; p.charge = 0; p.throwReq = false; p.boostReq = false;
    pidMap.set(pid, p);
    return true;
  }
  function snapOut() {
    const O = ONLINE, s = {
      t: 's', n: ++O.n, g: [G.mode, r2(G.t), G.score.A, G.score.B, G.msg, r2(G.msgT), r2(G.clock), r2(G.discPop || 0), G.next == null ? null : G.next, r2(G.rt || 0), r2(G.rem || 0), G.ot ? 1 : 0],
      d: [r2(disc.x), r2(disc.y), r2(disc.vx), r2(disc.vy), P.indexOf(disc.holder), disc.lastTeam, disc.frozen ? 1 : 0, r2(disc.spin || 0), disc.oneTimer ? 1 : 0, disc.overcharge || 0],
      p: P.map((p) => [r2(p.x), r2(p.y), r2(p.vx), r2(p.vy), r2(p.aimx), r2(p.aimy), r2(p.stun), r2(p.imm), r2(p.boostT), r2(p.boostCd), r2(p.recT), r2(p.recMax || 0), r2(p.blockT), r2(p.charge), p.charging ? 1 : 0, r2(p.tpT || 0), p.stunFx, p.lock, r2(p.dvx), r2(p.dvy), r2(p.jukeT || 0), r2(p.overT || 0), G.clock - (p.oneTimerAt || -9) < 0.48 ? Math.max(1, p.chainCount || 1) : 0, p.freeSolar ? 1 : 0]),
      z: [r2(ZN.A.t), ZN.A.lock ? 1 : 0, r2(ZN.B.t), ZN.B.lock ? 1 : 0, ZN.ev.id, ZN.ev.T],
      m: [MT.pass.A, MT.pass.B, MT.steal.A, MT.steal.B, MT.long.A, MT.long.B, MT.stun.A, MT.stun.B, MT.longest.A, MT.longest.B, MT.fastest.A, MT.fastest.B, MT.save.A, MT.save.B, MT.block.A, MT.block.B, r2(MT.poss.A), r2(MT.poss.B), r2(MT.dur)],
      ps: P.map((p) => { const q = ensurePStat(p); return [q.pts, q.goals, q.ast, q.passes, q.steals, q.saves, q.blocks, q.stuns, q.jukes, q.longs, q.fastest, q.longest]; }),
      e: evQueue.splice(0),
    };
    if (G.rep !== O.sentRep) { O.sentRep = G.rep; s.rep = G.rep && JSON.stringify(G.rep).length < 40000 ? G.rep : null; }
    return s;
  }

  // ---- Built-in headless Monte Carlo runner (runs natively in Node at ~500x realtime!)
  const newStats = () => ({ pts: { A: 0, B: 0 }, stunOn: { A: 0, B: 0 }, holdBy: { A: 0, B: 0 }, jam: 0, playT: 0, goals: 0, goalPts: 0, goalsBy: { A: 0, B: 0 }, longGoals: 0, bankGoals: 0, goalTimes: [], stuns: {}, counters: 0, blocks: 0, parries: 0, boosts: 0, throws: 0, hardThrows: 0, grabs: 0, turnovers: 0, drops: 0, shots: 0, lastRel: 'pass', ends: {}, rej: { los: 0, cov: 0 }, hFrames: 0, hPass: 0, hPressed: 0, grabNear: [], holderStuns: 0, lastHolderTeam: null, lastHolder: null, poss: 0, possStart: 0, curPasses: 0, possLens: [], possPasses: [], passes: 0, idle: 0, act: {}, lunges: 0, contactT: 0, tunnelP: 0, tunnelD: 0, discSpeedSum: 0, holdT: 0, bounce: {}, kinds: {}, fieldShots: 0, chargeT: 0, stillT: 0, jitSum: 0, jitN: 0, swarmSum: 0, swarmN: 0 });
  function collect(dt) {
    ST.playT += dt;
    for (const p of P) { if (p.role !== 'goalie' && p.stun <= 0 && Math.hypot(p.vx, p.vy) < 0.4) ST.idle += dt; if (!p.human && p.stun <= 0 && p.boostT <= 0 && p.recT <= 0 && Math.hypot(p.inx, p.iny) > 0.6 && Math.hypot(p.vx, p.vy) < 1.2) ST.jam += dt; }
    if (disc.holder) { ST.holdT += dt; if (disc.holder.charging) { ST.chargeT += dt; if (Math.hypot(disc.holder.vx, disc.holder.vy) < 2) ST.stillT += dt; } }
    else ST.discSpeedSum += Math.hypot(disc.vx, disc.vy) * dt;
  }
  function runGames(over, n = 4, secs = 120, mapId = null) {
    const saved = { ...CFG }, savedMap = MAP, savedMenu = MENU;
    Object.assign(CFG, over || {}); MENU = false; AUTO = true;
    if (mapId) setMap(mapId);
    const out = [];
    for (let g = 0; g < n; g++) { ST = newStats(); newGame(); for (let i = 0; ST.playT < secs && i < secs * 60 * 3; i++) stepSim(1 / 60); out.push(ST); }
    ST = null; AUTO = false; MENU = savedMenu; Object.assign(CFG, saved); setMap(savedMap); newGame();
    return out;
  }

  return {
    OUT, XS, HW, GY, BUBBLE, BUBBLE_Y, TW, CURVE_K, SP, CFG, MAPS, SLICE, ALL, LAYOUTS, MT,
    get WALLS() { return WALLS; }, get GATES() { return GATES; }, get BARR() { return BARR; }, get FIELDS() { return FIELDS; }, get FIELD_POSTS() { return FIELD_POSTS; }, get POSTS() { return POSTS; }, get LANES() { return LANES; },
    get GW() { return GW; }, get BLK() { return BLK; }, get MAP() { return MAP; }, get mapVer() { return mapVer; },
    get P() { return P; }, get disc() { return disc; }, get G() { return G; }, get ZN() { return ZN; },
    get MENU() { return MENU; }, set MENU(v) { MENU = !!v; },
    get AUTO() { return AUTO; }, set AUTO(v) { AUTO = !!v; },
    get TS() { return TS; }, set TS(v) { TS = v; },
    get PICK() { return PICK; }, set PICK(v) { PICK = v; },
    get TRAIN() { return TRAIN; }, set TRAIN(v) { TRAIN = v; },
    get ONLINE() { return ONLINE; }, set ONLINE(v) { ONLINE = v; },
    get meP() { return meP; }, set meP(v) { meP = v; },
    ME, setMap, setGoalW, newGame, resetRound, stepSim, movePlayer, doBoost, throwDisc, reelFree,
    trainDisc, trainAdd, trainSet, trainRemove,
    startDedicated, applyInput, dropPlayer, takeOverBot, snapOut, onlineRoster, runGames,
  };
}
