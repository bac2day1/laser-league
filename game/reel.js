// Televised sports broadcast camera for the home-screen live match — 3 zero-spin, anti-nausea modes:
//  1. 'sideline' : NHL / NBA left-to-right sideline broadcast (zero 180° spins; sees front of BOTH goals & both wing flanks).
//  2. 'cuts'     : Over-the-holder's-shoulder Cam 1 (Cyan->Orange) <-> Cam 2 (Orange->Blue) via crisp instant TV cuts (min 5.5 s hold, never spins).
//  3. 'hybrid'   : Steady sideline broadcast in midfield, crisp TV cut to over-the-shoulder when an attack drives deep into the red zone (min 5 s hold).
// All three keep the epic opening crane dolly and wide wing-flank framing.

const CAM_KEY = 'll-cam-mode';
const MODES = ['sideline', 'cuts', 'hybrid'];

export function createReel(api) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  const R = { cam: { x: 0, z: 0, y: 0, d: 2.65, tilt: 0.92, yaw: 0.72, k: 60, snap: false } };
  const cam = R.cam;
  const INTRO_T = 5.4;

  let mode = 'sideline';
  let curP = null, prevMode = '', t = 0, roundT = 0, goalT = 0, goalSide = -1, goalYaw0 = 0, goalDir = 1;
  let fx = 0, fz = 0, fvx = 0, fvz = 0; // critically damped broadcast crane focus
  let spread = 0, wingZoom = 0, atkLead = 0, menuShift = 0;
  let possTeam = null, possT = 0;
  let activeShot = 'side'; // 'side' (yaw ~PI/2) | 'top' (yaw ~0, looking at Orange) | 'bot' (yaw ~PI, looking at Blue)
  let cutCd = 0; // minimum hold time between TV cuts so the director never cuts rapidly
  // per-round flying dolly: starts high behind the restarting/disc-holding team, then smoothly glides (no cut) to sideline once they cross half court
  let inDolly = true, dollyTeam = 'A', dollyDur = 5.4, dollyStartYaw = 0.72, dollyStartD = 2.65;

  function startRoundDolly(d, isFirst) {
    inDolly = true; roundT = 0; fvx = fvz = 0; cutCd = 0;
    dollyTeam = d.y < -2 ? 'B' : 'A'; // A (Blue/Cyan) starts on +Z (or center), B (Orange) restarts on -Z
    dollyDur = isFirst ? 4.4 : 3.2;
    dollyStartD = isFirst ? 2.65 : 1.95;
    // start angled on the +PI/2 side of behind-the-team so the later transition to sideline (+PI/2) is a single smooth 90° glide, never a 180° spin
    dollyStartYaw = dollyTeam === 'A' ? 0.72 : Math.PI - 0.72;
    activeShot = mode === 'cuts' ? (dollyTeam === 'A' ? 'top' : 'bot') : 'side';
    fx = clamp(d.x * 0.5, -8, 8); fz = clamp(d.y * 0.85, -24, 24);
    cam.x = fx; cam.z = fz; cam.y = isFirst ? 1.5 : 0.9;
    cam.d = dollyStartD; cam.tilt = isFirst ? 0.92 : 0.78; cam.yaw = dollyStartYaw;
    cam.snap = !isFirst; // crisp transition from goal celebration into the next kickoff crane shot
  }

  function panFocus(tx, tz, dt, freq = 4.2, maxV = 34, dead = 0.9) {
    const dx = tx - fx, dz = tz - fz, dist = Math.hypot(dx, dz);
    let ex = dx, ez = dz;
    if (dist < dead) { ex = 0; ez = 0; }
    else if (dist > 0.001) { const s = (dist - dead) / dist; ex = dx * s; ez = dz * s; }
    const w = freq;
    fvx += (w * w * ex - 2 * w * fvx) * dt;
    fvz += (w * w * ez - 2 * w * fvz) * dt;
    const sp = Math.hypot(fvx, fvz);
    if (sp > maxV) { fvx *= maxV / sp; fvz *= maxV / sp; }
    fx += fvx * dt; fz += fvz * dt;
  }

  function stepTo(cur, tgt, dt, rate, maxRate) {
    const step = (tgt - cur) * (1 - Math.exp(-dt * rate));
    return cur + clamp(step, -maxRate * dt, maxRate * dt);
  }

  function stepAngle(cur, tgt, dt, rate, maxRate) {
    const diff = wrapA(tgt - cur);
    const step = diff * (1 - Math.exp(-dt * rate));
    return wrapA(cur + clamp(step, -maxRate * dt, maxRate * dt));
  }

  // responsive crane pan (fast enough to catch blistering back-wall breakaways) with calm, non-dizzy angular limits
  function applyCam(T, dt, kPos = 7.5, maxPos = 42, maxYaw = 0.28) {
    cam.x = stepTo(cam.x, T.x, dt, kPos, maxPos);
    cam.z = stepTo(cam.z, T.z, dt, kPos, maxPos);
    cam.y = stepTo(cam.y, T.y || 0, dt, 2.4, 3.5);
    cam.d = stepTo(cam.d, T.d, dt, 2.4, 0.9);
    cam.tilt = stepTo(cam.tilt, T.tilt, dt, 2.2, 0.38);
    cam.yaw = stepAngle(cam.yaw, T.yaw, dt, 2.2, maxYaw);
    cam.k = 60;
  }

  // crisp instant TV broadcast cut (zero rotational motion blur / zero vertigo)
  function cutCam(T) {
    cam.x = T.x; cam.z = T.z; cam.y = T.y || 0; cam.d = T.d; cam.tilt = T.tilt; cam.yaw = T.yaw; cam.snap = true;
    fvx = 0; fvz = 0;
  }

  function playFocus(dt) {
    const d = api.disc, h = d.holder, sp = Math.hypot(d.vx, d.vy);
    const team = h ? h.team : d.lastTeam;
    if (team && team === possTeam) possT += dt;
    else if (team) { possTeam = team; possT = 0; }

    const wantAtk = team === 'A' ? -1 : team === 'B' ? 1 : 0; // A attacks -Z (Orange), B attacks +Z (Blue/Cyan)
    atkLead += (wantAtk - atkLead) * (1 - Math.exp(-dt * 2.4));

    // strong velocity lead on fast throws/shots so the sideline camera arrives at the goal & back wall BEFORE the bounce!
    let x = h ? h.x + h.vx * 0.25 : d.x + clamp(d.vx * 0.28, -9, 9);
    let z = h ? h.y + h.vy * 0.30 : d.y + clamp(d.vy * 0.36, -15, 15);
    z += atkLead * (sp > 16 ? 7.2 : 5.4);

    // track widest flanking teammate so the camera stays far enough back to catch wing flanks & tunnel runs
    let maxFlank = 0;
    if (api.P && team) {
      let mx = 0, mz = 0, n = 0;
      for (const q of api.P) {
        if (q.team !== team || q === h || q.role === 'goalie' || q.stun > 0) continue;
        mx += q.x; mz += q.y; n++;
        maxFlank = Math.max(maxFlank, Math.abs(q.x - d.x) * 1.15, Math.hypot(q.x - d.x, q.y - d.y) * 0.72);
      }
      if (n) { x = lerp(x, mx / n, 0.14); z = lerp(z, mz / n, 0.12); }
    }

    wingZoom += (clamp((maxFlank - 8) / 14, 0, 1) - wingZoom) * (1 - Math.exp(-dt * 1.8));
    spread += (clamp((sp - 10) / 34, 0, 1) - spread) * (1 - Math.exp(-dt * 2.6));
    return { x: clamp(x, -12, 12), z: clamp(z, -35, 35), sp };
  }

  // compute exact framing for a given shot type ('side' | 'top' | 'bot')
  function frameShot(shot, d, msX, msZ) {
    const behindGoal = smooth(29, 36, Math.abs(d.y));
    const inTunnel = smooth(8.5, 12.2, Math.abs(d.x)) * (1 - smooth(5, 11, Math.abs(d.y)));
    const flankPad = wingZoom * 0.26 + spread * 0.20;

    if (shot === 'side') {
      // TV Sideline Broadcast (NHL / NBA left-to-right): reaches all the way to z = ±31.5 so fast-break back-wall bounces stay squarely in frame!
      const lean = clamp(-fz * 0.006, -0.20, 0.20);
      const yaw = Math.PI / 2 + lean;
      const redEnd = smooth(18, 33, Math.abs(fz));
      return {
        x: clamp(fx * 0.45 + msX * 0.5, -6.5, 6.5),
        z: clamp(fz * 0.92 + msZ, -31.5, 31.5),
        y: 0,
        d: lerp(1.06, 1.00, redEnd) + flankPad,
        tilt: 0.56 + behindGoal * 0.09 + inTunnel * 0.06,
        yaw,
      };
    }

    // Over-the-holder's-shoulder ('top' = looking toward Orange -Z, yaw ~0; 'bot' = looking toward Blue/Cyan +Z, yaw ~PI)
    const isTop = shot === 'top', base = isTop ? 0 : Math.PI, atkSign = isTop ? -1 : 1;
    const redZone = smooth(12, 27, fz * atkSign);
    const sideBias = (isTop ? -1 : 1) * clamp(fx * 0.025, -0.22, 0.22);
    const yaw = wrapA(base + sideBias);
    let tx = fx * 0.72 + msX, tz = fz * 0.88 + msZ * 0.6;
    if (redZone > 0.01) {
      tx = lerp(tx, clamp(fx * 0.55, -7, 7) + msX * 0.7, redZone * 0.55);
      tz = lerp(tz, clamp(fz * 0.92 + atkSign * 2.6, -32, 32), redZone * 0.6);
    }
    return {
      x: clamp(tx, -10, 10),
      z: clamp(tz, -32, 32),
      y: 0,
      d: lerp(1.10, 0.98, redZone) + flankPad,
      tilt: lerp(0.55, 0.48, redZone) + behindGoal * 0.1 + inTunnel * 0.06,
      yaw,
    };
  }

  R.setMode = (m) => {
    if (!MODES.includes(m)) return mode;
    mode = m;
    try { localStorage.setItem(CAM_KEY, m); } catch { /* ignore */ }
    cutCd = 0;
    if (!inDolly && api.G && api.G.mode !== 'goal') {
      activeShot = mode === 'cuts' ? (fz > 0 ? 'bot' : 'top') : 'side';
      const watching = !!document.querySelector('.fe.watch'), ms = watching ? 0 : -2.6;
      const y0 = activeShot === 'side' ? Math.PI / 2 : activeShot === 'top' ? 0 : Math.PI;
      cutCam(frameShot(activeShot, api.disc, Math.cos(y0) * ms, -Math.sin(y0) * ms));
    }
    return mode;
  };
  R.getMode = () => mode;
  R.cycleMode = () => R.setMode(MODES[(MODES.indexOf(mode) + 1) % MODES.length]);

  R.update = (dt) => {
    if (!api.P || !api.G) return;
    api.setTS(1);
    const G = api.G, d = api.disc, pv = api.PREVIEW;
    // Live Hero Locker Preview: crisp low broadcast close-up tracking the attacker's long dive trail right into the tackle & stun!
    if (pv) {
      const dMul = 0.44, distM = 34 * dMul, asp = Math.max(0.8, window.innerWidth / Math.max(1, window.innerHeight));
      const xShift = 0.275 * (2 * distM * Math.tan(20 * Math.PI / 180) * asp);
      // Track the diving hero smoothly across the runway so the full blazing trail streams across the viewport, then settle on the stunned rival!
      const focusX = pv.hitAt < 0 ? lerp(pv.atk.x + 1.2, pv.riv.x, 0.22) : (pv.atk.x + pv.riv.x) * 0.5;
      const focusZ = (pv.atk.y + pv.riv.y) * 0.5;
      const target = { x: focusX + xShift, z: focusZ + 1.4, y: 0.45, d: dMul, tilt: 0.44, yaw: 0 };
      if (curP !== api.P) { curP = api.P; cutCam(target); }
      else applyCam(target, dt, 10, 32, 1.5);
      return;
    }

    if (api.P !== curP) {
      curP = api.P; t = 0; goalT = 0; spread = 0; wingZoom = 0; atkLead = 0; possTeam = null; possT = 0; prevMode = G.mode;
      startRoundDolly(d, true);
    }
    // every fresh kickoff after a goal launches a clean flying dolly behind the restarting team!
    if (prevMode === 'goal' && G.mode !== 'goal') {
      startRoundDolly(d, false);
    }
    prevMode = G.mode;
    t += dt; roundT += dt; cutCd = Math.max(0, cutCd - dt);

    const watching = !!document.querySelector('.fe.watch');
    const wantShift = watching ? 0 : -2.6;
    menuShift += (wantShift - menuShift) * (1 - Math.exp(-dt * 3.0));
    const msX = Math.cos(cam.yaw) * menuShift, msZ = -Math.sin(cam.yaw) * menuShift;

    // ---- Goal celebration (5.4 s): SMOOTHLY move (no cut!) into the slow orbiting center shot around the scoring goal,
    // then fade to black in the last 0.45 s so the next round's flying dolly starts cleanly out of darkness
    if (G.mode === 'goal') {
      if (goalT === 0) {
        goalSide = G.next < 0 ? -1 : 1;
        goalDir = d.x >= 0 ? -1 : 1;
        const frontYaw = goalSide < 0 ? 0 : Math.PI;
        goalYaw0 = wrapA(frontYaw + clamp((goalSide < 0 ? -d.x : d.x) * 0.04, -0.28, 0.28));
        inDolly = false;
      }
      goalT += dt;
      const gy = goalSide * 34.4;
      const heroPhase = smooth(1.2, 2.5, goalT);
      const orbit = wrapA(goalYaw0 + goalDir * Math.min(0.48, Math.max(0, goalT - 0.9) * 0.11));
      fx = lerp(fx, 0, 1 - Math.exp(-dt * 2.8));
      fz = lerp(fz, gy, 1 - Math.exp(-dt * 2.8));
      fvx = fvz = 0;
      applyCam({
        x: clamp(fx + Math.cos(orbit) * menuShift * 0.35, -6, 6),
        z: fz,
        y: lerp(0.5, 2.3, heroPhase),
        d: lerp(0.84, 0.62, heroPhase),
        tilt: lerp(0.48, 0.34, heroPhase),
        yaw: orbit,
      }, dt, 2.8, 22, 0.82); // smooth glide from sideline into center hero orbit — NEVER cuts!
      return;
    }
    goalT = 0;

    // ---- Live focus tracking (fast enough to beat breakaway passes to the back wall!)
    const pf = playFocus(dt);
    const fastFlight = pf.sp > 14;
    panFocus(pf.x, pf.z, dt, fastFlight ? 5.2 : 3.8, fastFlight ? 44 : 28, fastFlight ? 0.35 : 0.9);

    // ---- Round-start Flying Dolly behind the Blue/restarting team -> smoothly glides into Sideline once past half court (NO cut!)
    if (inDolly) {
      const h = d.holder;
      // if the other team immediately steals before half court, follow whoever carries — and transition once play crosses half court!
      const leadTeam = h ? h.team : dollyTeam;
      const passedHalf = (leadTeam === 'A' ? d.y < -2.5 : d.y > 2.5) || Math.abs(d.y) > 26 || roundT > 7.5;
      if (roundT > 1.6 && passedHalf) {
        inDolly = false;
        activeShot = mode === 'cuts' ? (fz > 0 ? 'bot' : 'top') : 'side';
        cutCd = 4.0;
      } else {
        const u = smooth(0.2, dollyDur, roundT);
        const behindYaw = dollyTeam === 'A' ? 0.08 : Math.PI - 0.08;
        const tgt = {
          x: clamp(fx * 0.7 + msX, -10, 10),
          z: clamp(fz * 0.85 + msZ * 0.5, -26, 26),
          y: lerp(dollyStartD > 2.2 ? 1.5 : 0.9, 0, u),
          d: lerp(dollyStartD, 1.06, u),
          tilt: lerp(dollyStartD > 2.2 ? 0.92 : 0.78, 0.52, u),
          yaw: lerp(dollyStartYaw, behindYaw, u),
        };
        applyCam(tgt, dt, 4.2, 28, 0.62);
        return;
      }
    }

    // ---- Main broadcast play
    let wantShot = activeShot;
    if (mode === 'sideline') {
      wantShot = 'side';
    } else if (mode === 'cuts') {
      if (activeShot === 'side') wantShot = fz > 0 ? 'bot' : 'top';
      if (cutCd <= 0) {
        if (activeShot === 'top' && (fz > 10 || (possTeam === 'B' && possT > 0.65 && fz > -4))) wantShot = 'bot';
        else if (activeShot === 'bot' && (fz < -10 || (possTeam === 'A' && possT > 0.65 && fz < 4))) wantShot = 'top';
      }
    } else if (mode === 'hybrid') {
      if (cutCd <= 0) {
        if (activeShot === 'side') {
          if (fz < -19 && possTeam === 'A') wantShot = 'top';
          else if (fz > 19 && possTeam === 'B') wantShot = 'bot';
        } else if (activeShot === 'top') {
          if (fz > -10 || (possTeam === 'B' && possT > 0.5)) wantShot = 'side';
        } else if (activeShot === 'bot') {
          if (fz < 10 || (possTeam === 'A' && possT > 0.5)) wantShot = 'side';
        }
      }
    }

    if (wantShot !== activeShot) {
      activeShot = wantShot;
      cutCd = mode === 'cuts' ? 5.5 : 5.0;
      const yNew = wantShot === 'side' ? Math.PI / 2 : wantShot === 'top' ? 0 : Math.PI;
      cutCam(frameShot(activeShot, d, Math.cos(yNew) * menuShift, -Math.sin(yNew) * menuShift));
      return;
    }

    // smooth, unhurried 90° glide from the round-start dolly into Sideline (0.72 rad/s max until settled on sideline, then calm 0.26 rad/s drift)
    const target = frameShot(activeShot, d, msX, msZ);
    const yawGap = Math.abs(wrapA(target.yaw - cam.yaw));
    const maxYaw = yawGap > 0.25 ? 0.72 : 0.26;
    applyCam(target, dt, fastFlight ? 8.5 : 6.2, fastFlight ? 46 : 32, maxYaw);
  };

  R.info = () => ({
    t: +t.toFixed(1),
    camMode: mode,
    shot: inDolly ? 'dolly' : activeShot,
    mode: api.G && api.G.mode,
    score: api.G && { ...api.G.score },
    cam: { x: +cam.x.toFixed(1), z: +cam.z.toFixed(1), d: +cam.d.toFixed(2), tilt: +cam.tilt.toFixed(2), yaw: +cam.yaw.toFixed(2) },
  });
  return R;
}
