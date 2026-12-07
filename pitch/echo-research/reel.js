// The home-screen highlight reel: scripted, directed moments played by the real game physics.
// Every shot is written once for "cyan attacks the top goal"; the same script is replayed mirrored, and with the teams swapped, so it never looks repeated.
// Actors follow step lists (go, dive, pass, shoot...). Passes and shots are aimed by flying ghost discs through the real walls, so they always do what the script says.

export function createReel(api) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), TAU = Math.PI * 2;
  const VARIANTS = [{ sx: 1, sy: 1 }, { sx: -1, sy: -1 }]; // the arena is the same after a half turn, but not when mirrored
  const R = { cam: { x: 0, z: 0, d: 0.8, tilt: 0.58, yaw: 0, k: 3 }, hold: false, shots: null };
  let S = null, curP = null, seq = 0, ts = 1, slowTo = 1, slowUntil = 0, rt = 0, grid = null;

  // ---------------------------------------------------------------- path finding (static blocks only)
  const CS = 0.8, X0 = -22, Y0 = -41, NX = Math.ceil(44 / CS), NY = Math.ceil(82 / CS);
  const cellPt = (i, j) => [X0 + (i + 0.5) * CS, Y0 + (j + 0.5) * CS];
  const ensureGrid = () => { if (grid) return; grid = new Uint8Array(NX * NY); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const [x, y] = cellPt(i, j); grid[j * NX + i] = api.free(x, y, 0.95) ? 0 : 1; } };
  const cellOf = (x, y) => [clamp(Math.floor((x - X0) / CS), 0, NX - 1), clamp(Math.floor((y - Y0) / CS), 0, NY - 1)];
  const nearestFree = (i, j) => { if (!grid[j * NX + i]) return [i, j]; for (let r = 1; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < NX && b < NY && !grid[b * NX + a]) return [a, b]; } return [i, j]; };
  const los = (a, b) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / 0.4); for (let k = 1; k < n; k++) { const t = k / n; if (!api.free(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.8)) return false; } return true; };
  function findPath(from, to) {
    ensureGrid();
    if (los(from, to)) return [to];
    const [si, sj] = nearestFree(...cellOf(...from)), [gi, gj] = nearestFree(...cellOf(...to));
    const g = new Float32Array(NX * NY).fill(1e9), par = new Int32Array(NX * NY).fill(-1), closed = new Uint8Array(NX * NY), heap = [];
    const h = (i, j) => Math.hypot(i - gi, j - gj);
    const push = (n, f) => { heap.push([f, n]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top[1]; };
    g[sj * NX + si] = 0; push(sj * NX + si, h(si, sj));
    while (heap.length) {
      const n = pop(); if (closed[n]) continue; closed[n] = 1; const i = n % NX, j = (n / NX) | 0;
      if (i === gi && j === gj) break;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= NX || b >= NY || grid[b * NX + a]) continue;
        if (di && dj && (grid[j * NX + a] || grid[b * NX + i])) continue;
        const m = b * NX + a, c = g[n] + (di && dj ? 1.414 : 1); if (c < g[m]) { g[m] = c; par[m] = n; push(m, c + h(a, b)); }
      }
    }
    let n = gj * NX + gi; if (par[n] < 0 && !(gi === si && gj === sj)) return [to];
    const cells = []; while (n >= 0) { cells.push(cellPt(n % NX, (n / NX) | 0)); n = par[n]; } cells.reverse();
    const out = []; let at = from, k = 0; // string pulling: skip waypoints that can be walked straight to
    while (k < cells.length) { let best = k; for (let m = cells.length - 1; m > k; m--) if (los(at, cells[m])) { best = m; break; } out.push(cells[best]); at = cells[best]; k = best + 1; }
    out.push(to); return out;
  }

  // ---------------------------------------------------------------- aiming: fly ghost discs through the real arena
  const dseg = (px, py, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? clamp(((px - ax) * dx + (py - ay) * dy) / l, 0, 1) : 0; return Math.hypot(px - ax - dx * t, py - ay - dy * t); };
  const launch = (p, ang, c, vscale = 0.8) => { const dx = Math.cos(ang), dy = Math.sin(ang), sp = api.throwSpeed(c), o = p.r + api.disc.r + 0.15; return [p.x + dx * o, p.y + dy * o, p.vx * vscale + dx * sp, p.vy * vscale + dy * sp]; };
  const clearOf = (res, p, ignore, until) => { // does the ghost disc keep clear of everyone who could snatch or flatten it?
    for (const q of api.P) { if (q === p || q === ignore) continue; for (let i = 0; i + 1 < res.path.length; i += 2) { if (i / 2 * 0.025 > until) break; if (Math.hypot(res.path[i] - q.x, res.path[i + 1] - q.y) < 1.6) return false; } }
    return true;
  };
  function scanGoal(p, c, o, a0 = 0, a1 = TAU, step = 2 * Math.PI / 180) {
    const want = p.team === 'A' ? -1 : 1, hits = [];
    for (let a = a0; a < a1; a += step) {
      const [x, y, vx, vy] = launch(p, a, c), res = api.probe(x, y, vx, vy, 2.8);
      if (res.goal !== want) continue; if (o.bank != null && res.bank !== o.bank) continue; if (o.bankMin != null && res.bank < o.bankMin) continue; if (o.bank == null && o.bankMin == null && res.bank > (o.bankMax ?? 0)) continue;
      if (o.avoid !== false && !clearOf(res, p, null, res.t)) continue;
      hits.push({ a, res });
    }
    let best = null, run = [];
    const flush = () => { if (run.length && (!best || run.length > best.length)) best = run; run = []; };
    for (const h of hits) { if (run.length && h.a - run[run.length - 1].a > step * 1.01) flush(); run.push(h); } flush();
    if (!best) return null; const m = best[(best.length - 1) >> 1]; return { ang: m.a, run: best.length, bank: m.res.bank, t: m.res.t, gx: m.res.gx };
  }
  const solveGoal = (p, c, o) => { const s = scanGoal(p, c, o); if (!s) return null; const f = scanGoal(p, c, o, s.ang - 0.06, s.ang + 0.06, 0.004); return f || s; };
  function solvePass(p, at, c, o) {
    let best = null;
    for (let a = 0; a < TAU; a += 2 * Math.PI / 180) {
      const [x, y, vx, vy] = launch(p, a, c), res = api.probe(x, y, vx, vy, 2.6); let reach = -1;
      for (let i = 0; i + 3 < res.path.length; i += 2) if (dseg(at[0], at[1], res.path[i], res.path[i + 1], res.path[i + 2], res.path[i + 3]) < 0.9) { reach = i / 2 * 0.025; break; }
      if (reach < 0) continue;
      const rr = api.probe(x, y, vx, vy, reach + 0.03); if (o.bank != null ? rr.bank !== o.bank : rr.bank > (o.bankMax ?? 0)) continue;
      if (rr.goal) continue; if (o.avoid !== false && !clearOf(res, p, o.to, reach)) continue;
      const score = reach + rr.bank * 0.1; if (!best || score < best.score) best = { a, score, t: reach, bank: rr.bank };
    }
    return best;
  }

  // ---------------------------------------------------------------- actors
  const wid = (M, raw) => (M.sy < 0 ? (raw[0] === 'A' ? 'B' : 'A') : raw[0]) + raw[1];
  const getP = (id) => api.P.find((p) => p.team === id[0] && p.slot === +id[1]);
  const mp = (M, pt) => [pt[0] * M.sx, pt[1] * M.sy];
  const pos = (A, t) => { // a place in the world: [x,y] in the script's frame, 'disc', an actor id, or a function
    if (typeof t === 'function') return t(A); if (t === 'disc') return [api.disc.x, api.disc.y];
    if (typeof t === 'string') { const q = getP(wid(A.M, t)); return [q.x, q.y]; } return mp(A.M, t);
  };
  const steerIn = (p, tx, ty, maxV, k = 2.6) => {
    const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1, sv = Math.min(maxV, d * k), dvx = dx / d * sv - p.vx, dvy = dy / d * sv - p.vy, m = Math.hypot(dvx, dvy);
    if (m < 0.2) { p.inx = p.iny = 0; return; } const f = Math.min(1, m / 3); p.inx = dvx / m * f; p.iny = dvy / m * f;
  };
  const turn = (p, ang, dt, rate = 16) => { const cur = Math.atan2(p.aimy, p.aimx); let d = ang - cur; d = Math.atan2(Math.sin(d), Math.cos(d)); const s = clamp(d, -rate * dt, rate * dt); p.aimx = Math.cos(cur + s); p.aimy = Math.sin(cur + s); };
  function runActor(A, dt) {
    const p = A.p; p.inx = p.iny = 0; A.want = null; A.snap = false;
    if (!A.cur) { A.cur = A.q.shift() || null; A.t = 0; if (A.cur && A.cur.init) A.cur.init(A); }
    let done = false; A.t += dt;
    if (A.cur) done = A.cur.tick(A, dt) === true; else idle(A, dt);
    if (done) A.cur = null;
    if (A.lock != null) { p.aimx = Math.cos(A.lock); p.aimy = Math.sin(A.lock); return; }
    let ang = null; if (A.want) ang = Math.atan2(A.want[1], A.want[0]); else if (Math.hypot(p.vx, p.vy) > 0.8 && p.boostT <= 0 && p.recT <= 0) ang = Math.atan2(p.vy, p.vx);
    if (ang != null) { if (A.snap) { p.aimx = Math.cos(ang); p.aimy = Math.sin(ang); } else turn(p, ang, dt); }
  }
  function idle(A, dt) { // standing around: goalies shadow the disc along their line, everyone else watches it
    const p = A.p, d = api.disc, dir = p.team === 'A' ? 1 : -1;
    if (p.slot === 0 && !A.noGuard && d.holder !== p) steerIn(p, clamp(d.x * 0.3, -2.3, 2.3), dir * 33.4, 6);
    A.want = d.holder === p ? [0, -dir] : [d.x - p.x, d.y - p.y];
  }

  // ---------------------------------------------------------------- steps
  const wait = (t) => ({ tick: (A) => A.t >= t });
  const until = (fn, max = 6) => ({ tick: (A) => fn(A) || A.t >= max });
  const holds = (id) => (A) => api.disc.holder === getP(wid(A.M, id));
  const say = (title, sub) => ({ tick: () => { emit(title, sub); return true; } });
  const slow = (f, s) => ({ tick: () => { slowFor(f, s); return true; } });
  const noGuard = { tick: (A) => { A.noGuard = true; return true; } };
  const go = (tgt, o = {}) => ({
    init(A) { A.dest = pos(A, tgt); A.path = findPath([A.p.x, A.p.y], A.dest); A.wp = 0; A.re = 0; A.still = 0; },
    tick(A, dt) {
      const p = A.p, moving = typeof tgt === 'function' || tgt === 'disc' || typeof tgt === 'string';
      if (moving) { A.re += dt; if (A.re > 0.3) { A.re = 0; A.dest = pos(A, tgt); A.path = findPath([p.x, p.y], A.dest); A.wp = 0; } }
      let tx = A.path[A.wp][0], ty = A.path[A.wp][1]; const last = A.wp === A.path.length - 1, d = Math.hypot(tx - p.x, ty - p.y);
      if (!last && d < 1) { A.wp++; tx = A.path[A.wp][0]; ty = A.path[A.wp][1]; }
      const fin = Math.hypot(A.dest[0] - p.x, A.dest[1] - p.y), V = o.v ?? (api.disc.holder === p ? 7.4 : 9);
      if (last) steerIn(p, tx, ty, V); else { const dx = tx - p.x, dy = ty - p.y, m = Math.hypot(dx, dy) || 1; const dvx = dx / m * V - p.vx, dvy = dy / m * V - p.vy, q = Math.hypot(dvx, dvy) || 1, f = Math.min(1, q / 3); p.inx = dvx / q * f; p.iny = dvy / q * f; }
      if (o.face) A.want = (() => { const f = pos(A, o.face); return [f[0] - p.x, f[1] - p.y]; })();
      A.still = Math.hypot(p.vx, p.vy) < 0.3 ? A.still + dt : 0;
      if (o.until && o.until(A)) return true;
      return (!moving && fin < (o.tol ?? 0.5)) || (A.t > 1 && A.still > 0.6) || A.t > (o.max ?? 9) || (moving && o.stop != null && fin < o.stop);
    },
  });
  const dive = (tgt) => ({
    init(A) { const t = pos(A, tgt), p = A.p; A.want = [t[0] - p.x, t[1] - p.y]; const l = Math.hypot(...A.want) || 1; p.aimx = A.want[0] / l; p.aimy = A.want[1] / l; p.boostReq = true; A.went = false; },
    tick(A) { const p = A.p; A.snap = true; if (p.boostT > 0) A.went = true; return (A.went && p.boostT <= 0 && p.recT <= 0) || A.t > 1.8; },
  });
  const upright = { tick: (A) => A.p.stun <= 0 && A.p.recT <= 0 && A.p.boostT <= 0 };
  function release(A, p, sol, c) {
    p.throwReq = true; A.lock = null; A.t1 = A.t;
    if (sol.goalShot) slowFor(0.3, Math.min(2.4, sol.t + 0.4));
  }
  const shoot = (o = {}) => ({
    init(A) { A.ph = 0; },
    tick(A, dt) {
      const p = A.p; let c = A.c ?? o.c ?? 0.85;
      if (A.ph === 0) {
        if (api.disc.holder !== p) return A.t > (o.wait ?? 2.5);
        if (p.recT > 0 || p.boostT > 0 || p.stun > 0) return false;
        if (Math.hypot(p.vx, p.vy) > 1.2) { p.inx = p.iny = 0; return false; } // let the slide settle so the aim stays true
        let s = null; // the planned shot first, then other charges and an extra bounce if the lane is shut
        for (const [cc, bm] of [[c, o.bankMax ?? 2], [0.95, 2], [0.75, 2], [0.6, 2], [1, 3], [0.85, 3]]) { s = solveGoal(p, cc + 0.02, { ...o, bankMax: bm }); if (s) { A.c = c = cc; break; } }
        if (!s) { A.ph = 3; return false; }
        A.sol = { ...s, goalShot: true }; A.lock = s.ang; p.charging = true; A.ph = 1; A.t0 = A.t;
      } else if (A.ph === 1) {
        p.inx = p.iny = 0; if (api.disc.holder !== p) { A.lock = null; return true; }
        if (p.charge >= c - 0.001) { const f = scanGoal(p, p.charge + dt, { ...o, bankMax: 3 }, A.sol.ang - 0.05, A.sol.ang + 0.05, 0.004); if (f) A.lock = f.ang; release(A, p, A.sol, c); A.ph = 2; }
      } else if (A.ph === 2) { p.inx = p.iny = 0; if (A.t - A.t1 > 0.15) { A.lock = null; return true; } }
      else return true;
      return false;
    },
  });
  const pass = (to_, at, o = {}) => ({
    init(A) { A.ph = 0; },
    tick(A, dt) {
      const p = A.p; let c = A.c ?? o.c ?? 0.3;
      if (A.ph === 0) {
        if (api.disc.holder !== p) return A.t > (o.wait ?? 2.5);
        if (p.recT > 0 || p.boostT > 0 || p.stun > 0) return false;
        if (Math.hypot(p.vx, p.vy) > 1.2) { p.inx = p.iny = 0; return false; } // let the slide settle so the aim stays true
        const spot = pos(A, at), to = getP(wid(A.M, to_)); let s = null;
        for (const [cc, bm] of [[c, o.bankMax ?? 0], [c, 1], [0.5, 0], [0.6, 1], [0.25, 0], [0.4, 2]]) { s = solvePass(p, spot, cc + 0.02, { ...o, bankMax: bm, to }); if (s) { A.c = c = cc; break; } }
        if (!s) { A.ph = 3; return false; }
        A.sol = s; A.lock = s.a; p.charging = true; A.ph = 1;
      } else if (A.ph === 1) {
        p.inx = p.iny = 0; if (api.disc.holder !== p) { A.lock = null; return true; }
        if (p.charge >= c - 0.001) { release(A, p, A.sol, c); A.ph = 2; }
      } else if (A.ph === 2) { p.inx = p.iny = 0; if (A.t - A.t1 > 0.12) { A.lock = null; return true; } }
      else return true;
      return false;
    },
  });
  // a goalie's read of a shot in the air: leaps to where it will cross the line
  const save = (shooter, o = {}) => ({
    tick(A) {
      const p = A.p, s = getP(wid(A.M, shooter)), d = api.disc;
      if (A.t > (o.max ?? 5)) return true;
      if (A.saw == null) { if (d.holder || d.thrower !== s || d.throwT > 0.25) return false; const r = api.probe(d.x, d.y, d.vx, d.vy, 2.8); A.saw = r.goal ? r : 0; if (A.saw) A.tg = A.t; }
      if (!A.saw) return d.holder === p;
      const gy = (p.team === 'A' ? 1 : -1) * 34.6;
      steerIn(p, clamp(A.saw.gx, -4, 4), gy, 9);
      if (!A.dived && A.t - A.tg >= A.saw.t - (o.lead ?? 0.27)) { A.dived = true; const dx = A.saw.gx - p.x, dy = (p.team === 'A' ? 36 : -36) - p.y, l = Math.hypot(dx, dy) || 1; p.aimx = dx / l; p.aimy = dy / l; p.boostReq = true; }
      return d.holder === p && p.boostT <= 0 && p.recT <= 0;
    },
  });
  // a runner snatches a pass out of the air with a flying catch
  const leap = (o = {}) => ({
    tick(A) {
      const p = A.p, d = api.disc; if (A.t > (o.max ?? 4)) return true;
      if (d.holder === p) return p.boostT <= 0 && p.recT <= 0;
      if (!A.leapt && !d.holder && d.lastTeam === p.team && d.thrower !== p) { const r = Math.hypot(d.x - p.x, d.y - p.y); if (r < (o.reach ?? 7.5)) { A.leapt = true; const l = r || 1; p.aimx = (d.x + d.vx * 0.12 - p.x) / l; p.aimy = (d.y + d.vy * 0.12 - p.y) / l; p.boostReq = true; } }
      return false;
    },
  });
  const shove = (target, o = {}) => ({ // a dive timed on the carrier: leaps when in range, aimed a touch ahead of them
    tick(A) {
      const p = A.p, q = getP(wid(A.M, target)); if (A.t > (o.max ?? 5)) return true;
      if (!A.go) { const d = Math.hypot(q.x - p.x, q.y - p.y); steerIn(p, q.x + q.vx * 0.4, q.y + q.vy * 0.4, 9.2); A.want = [q.x - p.x, q.y - p.y]; if (d < (o.range ?? 5.5)) { A.go = true; p.aimx = (q.x + q.vx * (o.lead ?? 0.22) - p.x) / (d || 1); p.aimy = (q.y + q.vy * (o.lead ?? 0.22) - p.y) / (d || 1); const l = Math.hypot(p.aimx, p.aimy) || 1; p.aimx /= l; p.aimy /= l; p.boostReq = true; } return false; }
      A.snap = true; return p.boostT <= 0 && p.recT <= 0 && A.t > 0.3;
    },
  });

  // ---------------------------------------------------------------- slow motion, captions, camera
  function slowFor(f, secs) { slowTo = Math.min(slowTo, f); slowUntil = Math.max(slowUntil, rt + secs); }
  function emit(title, sub) { try { window.dispatchEvent(new CustomEvent('reel-cap', { detail: { title, sub } })); } catch { /* captions are optional */ } }
  const cam = R.cam;
  function setCam(c, M, k) { cam.target = { x: c.x * M.sx, z: c.z * M.sy, d: c.d, tilt: c.tilt, yaw: (c.yaw || 0) * M.sx, k: k ?? c.k ?? 3 }; }
  function directCam(dt) {
    if (!S) return; const sh = S.shot, M = S.M, d = api.disc, h = d.holder, G = api.G;
    let c;
    if (S.intro) { // starts high above the whole court, then sinks into the follow-the-disc view as the players burst off their marks
      const u = clamp(S.t / 4.2, 0, 1), e = u * u * (3 - 2 * u), f = h || d, fx = clamp((f.x + f.vx * 0.1) * 0.72, -9, 9), fz = clamp((f.y + f.vy * 0.1) * 0.86, -28, 30);
      const mix = (a, b) => a + (b - a) * e;
      c = { x: mix(0, fx), z: mix(0, fz), d: mix(2.7, 0.74), tilt: mix(0.95, 0.55), yaw: mix(0.8, 0.3 * Math.sin(S.t * 0.35)) };
      if (S.t < 0.05) { cam.x = c.x; cam.z = c.z; cam.d = c.d; cam.tilt = c.tilt; cam.yaw = c.yaw; }
      setCam(c, { sx: 1, sy: 1 }, 3.2);
    } else if (S.scored) { const gy = (S.scoredSide) * 36; c = { x: clamp(d.x * 0.5, -6, 6), z: gy * 0.82, d: 0.5, tilt: 0.46, yaw: 0.35 * Math.sin(S.t * 0.8) }; setCam(c, { sx: 1, sy: 1 }, 2.6); }
    else {
      c = sh.cam ? sh.cam({ t: S.t, disc: d, holder: h, scored: false, pl: (id) => getP(wid(M, id)), M }) : null;
      if (c) setCam(c, { sx: 1, sy: 1 }, c.k);
      else { const f = h || d, lead = h ? 0.15 : 0.05; const x = (f.x + f.vx * lead) * 0.72, z = (f.y + f.vy * lead) * 0.86; setCam({ x: clamp(x, -9, 9), z: clamp(z, -28, 30), d: 0.74, tilt: 0.55, yaw: 0.3 * Math.sin(S.t * 0.35) * M.sx }, { sx: 1, sy: 1 }, 3.4); }
    }
    const T = cam.target, k = S.t < 0.35 ? 18 : T.k, e = 1 - Math.exp(-dt * k);
    cam.x += (T.x - cam.x) * e; cam.z += (T.z - cam.z) * e; cam.d += (T.d - cam.d) * e; cam.tilt += (T.tilt - cam.tilt) * e; cam.yaw += (T.yaw - cam.yaw) * e; cam.k = 60; // the director eases the numbers; the renderer just follows
  }

  // ---------------------------------------------------------------- the shots (cyan attacks the top goal, y < 0; x runs left to right)
  const FORM = { A: [[0, 33.4], [-6, 22], [6, 22], [0, 12]], B: [[0, -33.4], [6, -22], [-6, -22], [0, -12]] };
  const form = (over = {}) => ({ A: FORM.A.map((p, i) => over.A?.[i] || p), B: FORM.B.map((p, i) => over.B?.[i] || p) });
  const SHOTS = [
    { name: 'opener', cap: ['BANK SHOT', 'Off the wall and in'], dur: 13, score: [2, 2], holder: ['A', 1],
      pos: form({ A: [null, [-14, -6], [9, 4], [-4, 12]], B: [null, [5, -14], [-8, -12], [3, -4]] }),
      tracks: { A1: [wait(0.9), shoot({ bank: 1, c: 0.9 })], B1: [wait(0.6), go([3, -19])] } },
    { name: 'steal', cap: ['THE STEAL', 'Picked off, gone the other way'], dur: 17, score: [3, 4], holder: ['B', 1],
      pos: form({ A: [null, [15, -2], [8, 19], [-6, 22]], B: [null, [13, -6], [-4, -20], [-8, -8]] }),
      tracks: {
        B1: [go([13, 14], { v: 7 })], A2: [shove('B1', { range: 6 }), upright, go('disc', { until: holds('A2'), max: 3 }), pass('A1', [15, -12], { c: 0.4, wait: 3 })],
        A1: [until(holds('A2'), 4), go([15, -18], { v: 9, until: holds('A1') }), shoot({ c: 0.85, wait: 8 })],
      } },
    { name: 'save', cap: ['THE SAVE', 'Denied, then the counter-attack'], dur: 18, score: [4, 4], holder: ['A', 1],
      pos: form({ A: [null, [12, -14], [-13, -24], [13, -24]], B: [[-3, -33.4], [4, -14], [-12, -16], [0, -8]] }),
      tracks: { A0: [noGuard, wait(14)], A1: [wait(1.1), shoot({ c: 0.5, bank: 1 })], B0: [save('A1', { lead: 0.6 }), wait(0.4), upright, go([1, -32], { v: 6, max: 2.5 }), pass('B1', [4, -14], { c: 0.45, wait: 3 })], B1: [until(holds('B1'), 8), go([-6, 6], { v: 7.4, max: 3.5 }), shoot({ c: 0.95, bankMax: 1, wait: 6 })] } },
    { name: 'zone', cap: ['ENERGY WAVE', 'Camp their zone and get blasted out'], dur: 18, score: [3, 3], holder: ['B', 2],
      pos: form({ A: [null, [-5, -30], [5, -30], [0, 12]], B: [[-3, -34.5], [13, -14], [0, -29], [-12, -10]] }),
      tracks: { B2: [until(() => getP('A1').stun > 0 || getP('B1').stun > 0 ? false : false, 3.9), wait(0.9), pass('B1', [13, -14], { c: 0.3, wait: 4 })], B1: [wait(4.5), shoot({ c: 1, bankMax: 3, wait: 6 })] } },
    { name: 'triangle', cap: ['TRIANGLE', 'Three touches, one goal'], dur: 15, score: [1, 1], holder: ['A', 1],
      pos: form({ A: [null, [-9, -16], [9, -18], [0, -26]], B: [null, [4, -12], [-12, -26], [12, -8]] }),
      tracks: { A1: [wait(0.6), pass('A3', [0, -26], { c: 0.3 })], A3: [pass('A2', [9, -18], { c: 0.3, wait: 4 })], A2: [shoot({ c: 0.8, wait: 6 })] } },
    { name: 'onetimer', cap: ['ONE-TIMER', 'Caught and fired in the same breath'], dur: 13, score: [2, 3], holder: ['A', 1],
      pos: form({ A: [null, [-12, -14], [5, -26], [0, 10]], B: [null, [-4, -22], [10, -12], [2, -9]] }),
      tracks: { A1: [wait(0.7), pass('A2', [5, -26], { c: 0.35 })], A2: [shoot({ c: 0.5, wait: 4 })], B0: [noGuard, wait(9)] } },
    { name: 'sidestep', cap: ['SIDESTEP', 'He dives. She is already gone'], dur: 16, score: [5, 5], holder: ['A', 1],
      pos: form({ A: [null, [-5, 17], [8, 12], [0, 24]], B: [null, [-2, -1], [9, -12], [-9, -14]] }),
      tracks: {
        A1: [go([-5, 0], { v: 7.4, until: () => getP('B1').boostT > 0 }), dive((A) => [A.p.x + 7 * (A.M.sx), A.p.y]), upright, shoot({ c: 0.85, wait: 4 })],
        B1: [wait(0.5), shove('A1', { range: 6.5, lead: 0.2 })],
      } },
    { name: 'catch', cap: ['FLYING CATCH', 'Snatched out of the air'], dur: 15, score: [6, 5], holder: ['A', 2],
      pos: form({ A: [null, [6, -21], [-10, -24], [-2, 10]], B: [null, [-4, -18], [-10, -14], [3, -10]] }),
      tracks: { A2: [wait(0.8), pass('A1', [6, -24], { c: 0.5 })], A1: [leap(), shoot({ c: 0.75, wait: 4 })], B0: [noGuard, wait(9)] } },
    { name: 'endtoend', cap: ['END TO END', 'From the goalie to the goal'], dur: 18, score: [7, 6], holder: ['A', 0],
      pos: form({ A: [[0, 33.4], [-14, 14], [-14, -8], [3, 22]], B: [null, [-3, -22], [4, -6], [10, -14]] }),
      tracks: { A0: [noGuard, wait(0.8), pass('A1', [-14, 14], { c: 0.35 })], A1: [pass('A2', [-14, -8], { c: 0.5, wait: 5 })], A2: [shoot({ c: 0.85, wait: 7 })] } },
  ];
  R.shots = SHOTS;

  // ---------------------------------------------------------------- running a shot
  function startShot(i, v) {
    const sh = SHOTS[i], M = VARIANTS[v % 2]; api.setTS(ts = 1); slowTo = 1; slowUntil = 0;
    const place = {}; for (const t of ['A', 'B']) place[M.sy < 0 ? (t === 'A' ? 'B' : 'A') : t] = sh.pos[t].map((p) => mp(M, p));
    const hold = sh.holder ? [M.sy < 0 ? (sh.holder[0] === 'A' ? 'B' : 'A') : sh.holder[0], sh.holder[1]] : null;
    api.stage({ score: M.sy < 0 ? [sh.score[1], sh.score[0]] : sh.score, pos: place, holder: hold, disc: hold ? null : { x: sh.disc[0] * M.sx, y: sh.disc[1] * M.sy, vx: 0, vy: 0, team: null } });
    curP = api.P; S = { shot: sh, M, i, v, t: 0, scored: false, actors: {}, done: false };
    for (const id of ['A0', 'A1', 'A2', 'A3', 'B0', 'B1', 'B2', 'B3']) {
      const p = getP(wid(M, id)); if (!p) continue; const A = { p, M, q: [], cur: null, t: 0 }; S.actors[wid(M, id)] = A;
      A.q = (sh.tracks[id] || []).slice(); p.script = (pl, dt) => runActor(A, dt);
    }
    emit(sh.cap[0], sh.cap[1]);
  }
  // the cold open: a real kickoff played by the bots while the camera swoops down from above, then the highlights begin
  const INTRO_T = 11;
  function startIntro() { curP = api.P; api.setTS(ts = 1); slowTo = 1; slowUntil = 0; S = { intro: true, t: 0, i: -1, M: VARIANTS[0], scored: false, actors: {}, done: false }; emit('KICKOFF', 'Eight heroes. One disc.'); }
  function nextShot() {
    const n = SHOTS.length, k = seq++, pass = Math.floor(k / n), i = (k % n + pass * 3) % n; startShot(i, pass % 2);
  }
  R.update = (dt) => {
    rt += dt / Math.max(0.05, ts);
    if (!api.P || !api.G) return;
    if (api.P !== curP) { if (!R.hold) { seq = 0; startIntro(); } else curP = api.P; }
    if (!S) return;
    S.t += dt / Math.max(0.05, ts);
    if (S.intro) { if (S.t > INTRO_T && !R.hold) nextShot(); else directCam(dt); return; }
    const G = api.G;
    for (const p of api.P) { if (p.stun > 0 && !p._ws) { p._ws = true; slowFor(0.4, 0.5); } else if (p.stun <= 0) p._ws = false; }
    if (!S.scored && G.mode === 'goal') { S.scored = true; S.tScore = S.t; S.scoredSide = G.next; slowFor(0.4, 1.4); }
    if (!S.done && ((S.scored && S.t - S.tScore > (S.shot.tail ?? 4.2)) || S.t > S.shot.dur + 4)) S.done = true;
    if (S.done && !R.hold) { nextShot(); }
    const want = rt < slowUntil ? slowTo : 1; if (rt >= slowUntil) slowTo = 1;
    ts += (want - ts) * (1 - Math.exp(-9 * (dt / Math.max(0.05, ts)))); api.setTS(ts);
    directCam(dt / Math.max(0.05, ts));
  };

  // ---------------------------------------------------------------- tools for building and checking shots
  R.test = (i, v = 0) => { R.hold = true; startShot(i, v); };
  R.info = () => S && ({ i: S.i, v: S.v, t: +S.t.toFixed(2), scored: S.scored, tScore: S.tScore, side: S.scoredSide, mode: api.G.mode, score: { ...api.G.score }, ts: +ts.toFixed(2), holder: api.disc.holder ? api.disc.holder.team + api.disc.holder.slot : null, queue: Object.fromEntries(Object.entries(S.actors).map(([k, a]) => [k, a.q.length + (a.cur ? 1 : 0)])) });
  R.scan = (x, y, c = 0.85, o = {}) => { const p = api.P.find((q) => q.team === 'A' && q.slot === 1), px = p.x, py = p.y, pvx = p.vx, pvy = p.vy; p.x = x; p.y = y; p.vx = p.vy = 0; const r = solveGoal(p, c, o); p.x = px; p.y = py; p.vx = pvx; p.vy = pvy; return r; };
  R.free = api.free;
  R.solvePass = (from, to, spot, c, o = {}) => solvePass(getP(from), spot, c, { bankMax: 0, ...o, to: getP(to) });
  R.trace = (i, v, secs, every = 1) => { // actor snapshots, to see who is stuck where
    R.test(i, v); const out = [];
    for (let k = 1; k <= secs * 20; k++) { window.__game.sim(0.05); if (k % (every * 20) === 0) out.push({ t: k / 20, d: [api.disc.x, api.disc.y, api.disc.vx, api.disc.vy].map((n) => +n.toFixed(1)).join(','), h: api.disc.holder ? api.disc.holder.team + api.disc.holder.slot : '-', a: Object.entries(S.actors).filter(([, A]) => A.q.length || A.cur).map(([id, A]) => `${id}@${A.p.x.toFixed(1)},${A.p.y.toFixed(1)} q${A.q.length}${A.cur ? '*' : ''} t${A.t.toFixed(1)} ph${A.ph ?? ''} st${A.p.stun > 0 ? 'S' : ''}`).join(' | ') }); }
    return out;
  };
  R.run = (i, v = 0, max = 30) => { // plays one shot to its end without drawing, and reports what happened
    R.test(i, v); const log = []; let lastH = null; const P = () => api.P;
    for (let k = 0; k < max * 20; k++) {
      window.__game.sim(0.05); const h = api.disc.holder ? api.disc.holder.team + api.disc.holder.slot : null, f = R.info();
      if (h !== lastH) { log.push(`${f.t}:${h || 'free'}`); lastH = h; }
      for (const p of P()) if (p.stun > 0 && !p._lg) { p._lg = 1; log.push(`${f.t}:stun ${p.team}${p.slot}`); } else if (p.stun <= 0) p._lg = 0;
      if (f.scored && f.t - f.tScore > 1.2) break; if (f.t > max) break;
    }
    const f = R.info(); return { ok: f.scored, t: f.t, tScore: f.tScore, score: f.score, nan: api.P.some((p) => !isFinite(p.x + p.y)), log: log.join(' ') };
  };
  return R;
}
