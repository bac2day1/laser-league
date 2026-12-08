// Televised sports broadcast camera for the home-screen live match (SkyCam / NBA / Echo VR broadcast):
//  - Preserves the epic opening crane dolly from high above the 20 m stadium bowl straight into kickoff.
//  - Frames from OVER THE HOLDER'S SHOULDER looking into the defending goal at BOTH ends (never stuck behind the Blue goal!).
//  - Stays wide enough to keep flanking wings and tunnel runners in frame alongside the carrier.
//  - Uses critically damped spring focus + soft dead-zone + smooth rate-limited sideline arcs so transitions feel silky, never nauseous.

export function createReel(api) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  const R = { cam: { x: 0, z: 0, y: 0, d: 2.65, tilt: 0.92, yaw: 0.72, k: 60 } };
  const cam = R.cam;
  const INTRO_T = 5.4;

  let curP = null, t = 0, goalT = 0, goalSide = -1, goalYaw0 = 0, goalDir = 1;
  let fx = 0, fz = 0, fvx = 0, fvz = 0; // critically damped broadcast crane focus
  let spread = 0, wingZoom = 0, atkLead = 0, menuShift = 0;
  let possTeam = null, possT = 0, baseYaw = 0; // 0 = behind Cyan attacking Orange (-Z); PI = behind Orange attacking Blue/Cyan (+Z)

  // weighted crane pan: dead-zone ignores tiny carrier jukes, max speed prevents whip-pan nausea
  function panFocus(tx, tz, dt, freq = 3.2, maxV = 22, dead = 1.1) {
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
    const lim = maxRate * dt;
    return cur + clamp(step, -lim, lim);
  }

  function stepAngle(cur, tgt, dt, rate, maxRate) {
    const diff = wrapA(tgt - cur);
    const step = diff * (1 - Math.exp(-dt * rate));
    const lim = maxRate * dt;
    return wrapA(cur + clamp(step, -lim, lim));
  }

  function applyCam(T, dt, kPos = 4.2, kAng = 2.2, maxYaw = 1.15) {
    cam.x = stepTo(cam.x, T.x, dt, kPos, 24);
    cam.z = stepTo(cam.z, T.z, dt, kPos, 24);
    cam.y = stepTo(cam.y, T.y || 0, dt, 2.5, 4);
    cam.d = stepTo(cam.d, T.d, dt, 2.2, 0.85);
    cam.tilt = stepTo(cam.tilt, T.tilt, dt, 2.2, 0.45);
    cam.yaw = stepAngle(cam.yaw, T.yaw, dt, kAng, maxYaw);
    cam.k = 60;
  }

  // where the broadcast eye wants to look: carrier + attacking corridor + live wing-flank spread
  function playFocus(dt) {
    const d = api.disc, h = d.holder, sp = Math.hypot(d.vx, d.vy);
    const team = h ? h.team : d.lastTeam;

    // debounce possession so brief 0.2 s scrums don't whip the camera around; sustained possession or deep-zone play swings smoothly over the holder's shoulder
    if (team && team === possTeam) possT += dt;
    else if (team) { possTeam = team; possT = 0; }
    if (d.y < -12 || (possTeam === 'A' && possT > 0.35 && d.y < 14)) baseYaw = 0;
    else if (d.y > 12 || (possTeam === 'B' && possT > 0.35 && d.y > -14)) baseYaw = Math.PI;

    const wantAtk = team === 'A' ? -1 : team === 'B' ? 1 : 0; // A attacks -Z (Orange), B attacks +Z (Blue/Cyan)
    atkLead += (wantAtk - atkLead) * (1 - Math.exp(-dt * 2.0));

    let x = h ? h.x + h.vx * 0.26 : d.x + clamp(d.vx * 0.22, -7, 7);
    let z = h ? h.y + h.vy * 0.26 : d.y + clamp(d.vy * 0.22, -9, 9);

    // lead ahead toward the goal being attacked so the defenders, force field and goalie appear clearly in front of the holder
    z += atkLead * 5.2;

    // measure how wide the flanking teammates are so we stay back enough to keep wing flanks & tunnel runners in frame
    let maxFlank = 0;
    if (api.P && team) {
      let mx = 0, mz = 0, n = 0;
      for (const q of api.P) {
        if (q.team !== team || q === h || q.role === 'goalie' || q.stun > 0) continue;
        mx += q.x; mz += q.y; n++;
        maxFlank = Math.max(maxFlank, Math.abs(q.x - d.x) * 1.15, Math.hypot(q.x - d.x, q.y - d.y) * 0.72);
      }
      if (n) { x = lerp(x, mx / n, 0.16); z = lerp(z, mz / n, 0.12); }
    }

    const wantWing = clamp((maxFlank - 8) / 14, 0, 1);
    wingZoom += (wantWing - wingZoom) * (1 - Math.exp(-dt * 1.8));
    const speedW = clamp((sp - 10) / 36, 0, 1);
    spread += (speedW - spread) * (1 - Math.exp(-dt * 2.2));
    return { x: clamp(x, -11, 11), z: clamp(z, -31, 31), sp };
  }

  R.update = (dt) => {
    if (!api.P || !api.G) return;
    api.setTS(1);
    if (api.P !== curP) {
      curP = api.P; t = 0; goalT = 0; fvx = fvz = 0;
      fx = 0; fz = 0; spread = 0; wingZoom = 0; atkLead = 0; possTeam = null; possT = 0; baseYaw = 0;
      cam.x = 0; cam.z = 0; cam.y = 0; cam.d = 2.65; cam.tilt = 0.92; cam.yaw = 0.72;
    }
    t += dt;
    const G = api.G, d = api.disc;

    // menu-safe framing: keep live action centered in the open right side when the home menu is visible, dead-center in Watch mode
    const watching = !!document.querySelector('.fe.watch');
    const wantShift = watching ? 0 : -2.6;
    menuShift += (wantShift - menuShift) * (1 - Math.exp(-dt * 3.0));
    const msX = Math.cos(cam.yaw) * menuShift, msZ = -Math.sin(cam.yaw) * menuShift;

    // ---- 0. Epic opening crane dolly: high colosseum establishing shot -> swoop straight into kickoff action
    if (t < INTRO_T) {
      const pf = playFocus(dt);
      panFocus(pf.x, pf.z, dt, 3.0, 20, 0.5);
      const u = smooth(0.35, INTRO_T, t);
      const tx = lerp(0, clamp(fx * 0.72 + msX, -10, 10), u);
      const tz = lerp(0, clamp(fz * 0.85 + msZ, -28, 28), u);
      const tgt = {
        x: tx, z: tz, y: lerp(1.5, 0, u),
        d: lerp(2.65, 1.08, u),
        tilt: lerp(0.92, 0.54, u),
        yaw: lerp(0.72, -clamp(fx * 0.032, -0.35, 0.35), u),
      };
      if (t < 0.05) Object.assign(cam, tgt);
      else applyCam(tgt, dt, 3.6, 2.4, 0.85);
      return;
    }

    // ---- Goal celebration (5.4 s): ALWAYS framed from the FRONT of the scoring goal looking over the scorers into the net & 20 m crowd
    if (G.mode === 'goal') {
      if (goalT === 0) {
        goalSide = G.next < 0 ? -1 : 1; // -1 = top Orange goal (front is yaw ~0), +1 = bottom Blue/Cyan goal (front is yaw ~PI)
        goalDir = d.x >= 0 ? -1 : 1;
        const frontYaw = goalSide < 0 ? 0 : Math.PI;
        goalYaw0 = wrapA(frontYaw + clamp((goalSide < 0 ? -d.x : d.x) * 0.045, -0.32, 0.32));
        baseYaw = frontYaw;
      }
      goalT += dt;
      const gy = goalSide * 34.4;
      const heroPhase = smooth(1.3, 2.6, goalT);
      const orbit = wrapA(goalYaw0 + goalDir * Math.min(0.5, Math.max(0, goalT - 0.8) * 0.13));
      const gx = clamp(d.x * 0.45 + msX * 0.4, -6, 6);
      fx = lerp(fx, gx, 1 - Math.exp(-dt * 4)); fz = lerp(fz, gy, 1 - Math.exp(-dt * 4)); fvx = fvz = 0;
      applyCam({
        x: fx, z: fz,
        y: lerp(0.4, 2.3, heroPhase),
        d: lerp(0.74, 0.62, heroPhase),
        tilt: lerp(0.46, 0.34, heroPhase),
        yaw: orbit,
      }, dt, 3.0, 2.2, 0.85);
      return;
    }
    goalT = 0;

    // ---- Live broadcast play: over the holder's shoulder at BOTH ends, pulled back enough to catch wide wing flanks
    const pf = playFocus(dt);
    panFocus(pf.x, pf.z, dt, 3.3, 22, 1.1);

    // attack depth into whichever goal we are currently facing (0 at midfield, 1 deep in red zone)
    const atkSign = baseYaw === 0 ? -1 : 1;
    const redZone = smooth(12, 27, fz * atkSign);
    const behindGoal = smooth(30, 36, Math.abs(d.y));
    const inTunnel = smooth(8.5, 12.2, Math.abs(d.x)) * (1 - smooth(5, 11, Math.abs(d.y)));

    // 1. Over-the-holder's-shoulder yaw: gentle opposite-wing diagonal so the court opens up in 3D, smoothly arcing via the sideline when possession flips ends
    const sideBias = (baseYaw === 0 ? -1 : 1) * clamp(fx * 0.032, -0.36, 0.36);
    let yaw = wrapA(baseYaw + sideBias + 0.06 * Math.sin(t * 0.14));
    if (inTunnel > 0.05) {
      const tunOff = (baseYaw === 0 ? 1 : -1) * Math.sign(d.x || 1) * 0.45;
      yaw = wrapA(baseYaw + lerp(sideBias, tunOff, inTunnel * 0.7));
    }

    // 2. Elevation (tilt): crisp over-the-shoulder angle in the red zone, lifted slightly behind goals & in tunnels
    let tilt = lerp(0.55, 0.47, redZone) + behindGoal * 0.11 + inTunnel * 0.07;

    // 3. Zoom (d): stays wide enough to catch both wing flanks and tunnel runs alongside the carrier
    const flankPad = wingZoom * 0.28 + spread * 0.18;
    let zoom = lerp(1.06, 0.96, redZone) + flankPad;
    if (inTunnel > 0.05) zoom = lerp(zoom, 0.98, inTunnel * 0.45);

    // 4. Focus target: pull slightly toward the defending goal mouth in the red zone so carrier + defenders + force field + goalie all stay in frame
    let tx = fx * 0.76 + msX;
    let tz = fz * 0.85 + msZ * 0.6;
    if (redZone > 0.01) {
      tx = lerp(tx, clamp(fx * 0.55, -7, 7) + msX * 0.7, redZone * 0.55);
      tz = lerp(tz, clamp(fz * 0.9 + atkSign * 2.4, -31, 31), redZone * 0.6);
    }

    applyCam({ x: clamp(tx, -10.5, 10.5), z: clamp(tz, -30, 30), y: 0, d: zoom, tilt, yaw }, dt, 4.4, 2.1, 1.1);
  };

  R.info = () => ({
    t: +t.toFixed(1),
    mode: api.G && api.G.mode,
    score: api.G && { ...api.G.score },
    cam: { x: +cam.x.toFixed(1), z: +cam.z.toFixed(1), d: +cam.d.toFixed(2), tilt: +cam.tilt.toFixed(2), yaw: +cam.yaw.toFixed(2) },
  });
  return R;
}
