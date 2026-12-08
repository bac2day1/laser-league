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

  let mode = (() => { try { const v = localStorage.getItem(CAM_KEY); return MODES.includes(v) ? v : 'sideline'; } catch { return 'sideline'; } })();
  let curP = null, t = 0, goalT = 0, goalSide = -1, goalYaw0 = 0, goalDir = 1;
  let fx = 0, fz = 0, fvx = 0, fvz = 0; // critically damped broadcast crane focus
  let spread = 0, wingZoom = 0, atkLead = 0, menuShift = 0;
  let possTeam = null, possT = 0;
  let activeShot = 'side'; // 'side' (yaw ~PI/2) | 'top' (yaw ~0, looking at Orange) | 'bot' (yaw ~PI, looking at Blue)
  let cutCd = 0; // minimum hold time between TV cuts so the director never cuts rapidly

  function panFocus(tx, tz, dt, freq = 3.0, maxV = 20, dead = 1.2) {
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

  // gentle, non-dizzy camera ease (yaw strictly capped to slow, calm drift — NEVER a fast spin!)
  function applyCam(T, dt, kPos = 4.0, maxYaw = 0.24) {
    cam.x = stepTo(cam.x, T.x, dt, kPos, 22);
    cam.z = stepTo(cam.z, T.z, dt, kPos, 22);
    cam.y = stepTo(cam.y, T.y || 0, dt, 2.4, 3.5);
    cam.d = stepTo(cam.d, T.d, dt, 2.0, 0.75);
    cam.tilt = stepTo(cam.tilt, T.tilt, dt, 2.0, 0.35);
    cam.yaw = stepAngle(cam.yaw, T.yaw, dt, 2.0, maxYaw);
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
    atkLead += (wantAtk - atkLead) * (1 - Math.exp(-dt * 1.8));

    let x = h ? h.x + h.vx * 0.25 : d.x + clamp(d.vx * 0.2, -6, 6);
    let z = h ? h.y + h.vy * 0.25 : d.y + clamp(d.vy * 0.2, -8, 8);
    z += atkLead * 4.8;

    // track widest flanking teammate so the camera stays far enough back to catch wing flanks & tunnel runs
    let maxFlank = 0;
    if (api.P && team) {
      let mx = 0, mz = 0, n = 0;
      for (const q of api.P) {
        if (q.team !== team || q === h || q.role === 'goalie' || q.stun > 0) continue;
        mx += q.x; mz += q.y; n++;
        maxFlank = Math.max(maxFlank, Math.abs(q.x - d.x) * 1.15, Math.hypot(q.x - d.x, q.y - d.y) * 0.72);
      }
      if (n) { x = lerp(x, mx / n, 0.15); z = lerp(z, mz / n, 0.12); }
    }

    wingZoom += (clamp((maxFlank - 8) / 14, 0, 1) - wingZoom) * (1 - Math.exp(-dt * 1.6));
    spread += (clamp((sp - 10) / 36, 0, 1) - spread) * (1 - Math.exp(-dt * 2.0));
    return { x: clamp(x, -11, 11), z: clamp(z, -31, 31), sp };
  }

  // compute exact framing for a given shot type ('side' | 'top' | 'bot')
  function frameShot(shot, d, msX, msZ) {
    const behindGoal = smooth(30, 36, Math.abs(d.y));
    const inTunnel = smooth(8.5, 12.2, Math.abs(d.x)) * (1 - smooth(5, 11, Math.abs(d.y)));
    const flankPad = wingZoom * 0.26 + spread * 0.18;

    if (shot === 'side') {
      // TV Sideline Broadcast (NHL / NBA left-to-right): rock-steady yaw near +PI/2 (±12° gentle lean toward the attacking goal)
      const lean = clamp(-fz * 0.0065, -0.21, 0.21);
      const yaw = Math.PI / 2 + lean;
      const redEnd = smooth(16, 30, Math.abs(fz));
      return {
        x: clamp(fx * 0.45 + msX * 0.5, -6.5, 6.5),
        z: clamp(fz * 0.84 + msZ, -26, 26),
        y: 0,
        d: lerp(1.04, 0.96, redEnd) + flankPad,
        tilt: 0.56 + behindGoal * 0.08 + inTunnel * 0.06,
        yaw,
      };
    }

    // Over-the-holder's-shoulder ('top' = looking toward Orange -Z, yaw ~0; 'bot' = looking toward Blue/Cyan +Z, yaw ~PI)
    const isTop = shot === 'top', base = isTop ? 0 : Math.PI, atkSign = isTop ? -1 : 1;
    const redZone = smooth(12, 27, fz * atkSign);
    const sideBias = (isTop ? -1 : 1) * clamp(fx * 0.025, -0.22, 0.22);
    const yaw = wrapA(base + sideBias);
    let tx = fx * 0.72 + msX, tz = fz * 0.85 + msZ * 0.6;
    if (redZone > 0.01) {
      tx = lerp(tx, clamp(fx * 0.55, -7, 7) + msX * 0.7, redZone * 0.55);
      tz = lerp(tz, clamp(fz * 0.9 + atkSign * 2.4, -31, 31), redZone * 0.6);
    }
    return {
      x: clamp(tx, -10, 10),
      z: clamp(tz, -30, 30),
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
    if (t >= INTRO_T && api.G && api.G.mode !== 'goal') {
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
    if (api.P !== curP) {
      curP = api.P; t = 0; goalT = 0; fvx = fvz = 0;
      fx = 0; fz = 0; spread = 0; wingZoom = 0; atkLead = 0; possTeam = null; possT = 0; cutCd = 0;
      activeShot = mode === 'cuts' ? 'top' : 'side';
      cam.x = 0; cam.z = 0; cam.y = 0; cam.d = 2.65; cam.tilt = 0.92; cam.yaw = 0.72; cam.snap = false;
    }
    t += dt; cutCd = Math.max(0, cutCd - dt);
    const G = api.G, d = api.disc;

    const watching = !!document.querySelector('.fe.watch');
    const wantShift = watching ? 0 : -2.6;
    menuShift += (wantShift - menuShift) * (1 - Math.exp(-dt * 3.0));
    const msX = Math.cos(cam.yaw) * menuShift, msZ = -Math.sin(cam.yaw) * menuShift;

    // ---- Epic opening crane dolly: swoops from high above the 20 m stadium bowl cleanly into the chosen broadcast mode
    if (t < INTRO_T) {
      const pf = playFocus(dt);
      panFocus(pf.x, pf.z, dt, 3.0, 20, 0.5);
      const u = smooth(0.35, INTRO_T, t);
      const endShot = mode === 'cuts' ? 'top' : 'side';
      activeShot = endShot;
      const endYaw = endShot === 'side' ? Math.PI / 2 : 0;
      const tgt = {
        x: lerp(0, clamp(fx * 0.55 + Math.cos(endYaw) * menuShift * 0.6, -9, 9), u),
        z: lerp(0, clamp(fz * 0.8 + -Math.sin(endYaw) * menuShift, -26, 26), u),
        y: lerp(1.5, 0, u),
        d: lerp(2.65, endShot === 'side' ? 1.06 : 1.10, u),
        tilt: lerp(0.92, 0.56, u),
        yaw: lerp(0.72, endYaw, u),
      };
      if (t < 0.05) Object.assign(cam, tgt);
      else applyCam(tgt, dt, 3.6, 0.55);
      return;
    }

    // ---- Goal celebration (5.4 s): crisp cut if needed to front of scoring goal -> slow low hero orbit showing winners & 20 m crowd
    if (G.mode === 'goal') {
      if (goalT === 0) {
        goalSide = G.next < 0 ? -1 : 1;
        goalDir = d.x >= 0 ? -1 : 1;
        const frontYaw = goalSide < 0 ? 0 : Math.PI;
        goalYaw0 = wrapA(frontYaw + clamp((goalSide < 0 ? -d.x : d.x) * 0.04, -0.28, 0.28));
        const gy = goalSide * 34.4, gx = clamp(d.x * 0.4, -6, 6);
        fx = gx; fz = gy;
        // if our current camera is more than ~75° away from the front of the scoring goal, do a clean TV cut instead of spinning!
        if (Math.abs(wrapA(goalYaw0 - cam.yaw)) > 1.3) {
          cutCam({ x: gx, z: gy, y: 0.4, d: 0.74, tilt: 0.46, yaw: goalYaw0 });
        }
        activeShot = mode === 'cuts' ? (goalSide < 0 ? 'top' : 'bot') : 'side';
        cutCd = 3.0;
      }
      goalT += dt;
      const gy = goalSide * 34.4;
      const heroPhase = smooth(1.3, 2.6, goalT);
      const orbit = wrapA(goalYaw0 + goalDir * Math.min(0.42, Math.max(0, goalT - 0.8) * 0.10));
      applyCam({
        x: clamp(d.x * 0.4 + Math.cos(orbit) * menuShift * 0.35, -6, 6),
        z: gy,
        y: lerp(0.4, 2.3, heroPhase),
        d: lerp(0.74, 0.62, heroPhase),
        tilt: lerp(0.46, 0.34, heroPhase),
        yaw: orbit,
      }, dt, 3.0, 0.22);
      return;
    }
    goalT = 0;

    // ---- Live broadcast play
    const pf = playFocus(dt);
    panFocus(pf.x, pf.z, dt, 3.0, 20, 1.2);

    // decide desired shot for current mode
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
      cutCd = mode === 'cuts' ? 5.5 : 5.0; // calm broadcast pacing — never rapid-fire cuts
      const yNew = wantShot === 'side' ? Math.PI / 2 : wantShot === 'top' ? 0 : Math.PI;
      cutCam(frameShot(activeShot, d, Math.cos(yNew) * menuShift, -Math.sin(yNew) * menuShift));
      return;
    }

    applyCam(frameShot(activeShot, d, msX, msZ), dt, 4.0, 0.22);
  };

  R.info = () => ({
    t: +t.toFixed(1),
    camMode: mode,
    shot: activeShot,
    mode: api.G && api.G.mode,
    score: api.G && { ...api.G.score },
    cam: { x: +cam.x.toFixed(1), z: +cam.z.toFixed(1), d: +cam.d.toFixed(2), tilt: +cam.tilt.toFixed(2), yaw: +cam.yaw.toFixed(2) },
  });
  return R;
}
