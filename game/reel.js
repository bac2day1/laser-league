// Televised sports broadcast camera for the home-screen live match (NBA / NHL / SkyCam principles):
//  - Preserves the epic opening crane dolly from high above the 20 m stadium bowl straight into kickoff.
//  - Respects the 180-degree axis of action (never flips ends or whips around; Cyan stays down-screen, Orange up-screen).
//  - Uses weighted, speed-capped spring damping + a soft dead-zone so 45 m/s laser passes glide smoothly without nausea.
//  - Adapts framing to every court zone: midfield rail, side-tunnel window, Orange red-zone attack, Cyan corner crane,
//    behind-goal high angle, and a two-beat 5.4 s goal celebration hero orbit.

export function createReel(api) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

  const R = { cam: { x: 0, z: 0, y: 0, d: 2.65, tilt: 0.92, yaw: 0.72, k: 60 } };
  const cam = R.cam;
  const INTRO_T = 5.4;

  let curP = null, t = 0, goalT = 0, goalSide = -1, goalYaw0 = 0, goalDir = 1;
  let fx = 0, fz = 0, fvx = 0, fvz = 0; // critically damped broadcast crane focus
  let spread = 0, atkLead = 0, menuShift = 0, cornerSign = 1;

  // weighted crane pan: dead-zone ignores tiny carrier jukes, max speed prevents whip-pan nausea
  function panFocus(tx, tz, dt, freq = 3.2, maxV = 21, dead = 1.1) {
    const dx = tx - fx, dz = tz - fz, dist = Math.hypot(dx, dz);
    let ex = dx, ez = dz;
    if (dist < dead) { ex = 0; ez = 0; }
    else if (dist > 0.001) { const s = (dist - dead) / dist; ex = dx * s; ez = dz * s; }
    // critically damped spring: a = w^2 * err - 2 * w * v
    const w = freq;
    fvx += (w * w * ex - 2 * w * fvx) * dt;
    fvz += (w * w * ez - 2 * w * fvz) * dt;
    const sp = Math.hypot(fvx, fvz);
    if (sp > maxV) { fvx *= maxV / sp; fvz *= maxV / sp; }
    fx += fvx * dt; fz += fvz * dt;
  }

  // rate-limited ease for angle/zoom so yaw NEVER whips fast enough to feel dizzy
  function stepTo(cur, tgt, dt, rate, maxRate) {
    const step = (tgt - cur) * (1 - Math.exp(-dt * rate));
    const lim = maxRate * dt;
    return cur + clamp(step, -lim, lim);
  }

  function applyCam(T, dt, kPos = 4.2, kAng = 2.6, maxYaw = 0.65) {
    cam.x = stepTo(cam.x, T.x, dt, kPos, 24);
    cam.z = stepTo(cam.z, T.z, dt, kPos, 24);
    cam.y = stepTo(cam.y, T.y || 0, dt, 2.5, 4);
    cam.d = stepTo(cam.d, T.d, dt, 2.4, 0.9);
    cam.tilt = stepTo(cam.tilt, T.tilt, dt, 2.4, 0.45);
    cam.yaw = stepTo(cam.yaw, T.yaw, dt, kAng, maxYaw);
    cam.k = 60;
  }

  // where the broadcast eye wants to look: the play's centre of gravity (disc + attacking corridor + open teammates)
  function playFocus(dt) {
    const d = api.disc, h = d.holder, sp = Math.hypot(d.vx, d.vy);
    const team = h ? h.team : d.lastTeam;
    const wantAtk = team === 'A' ? -1 : team === 'B' ? 1 : 0; // A attacks -Z (Orange), B attacks +Z (Cyan)
    atkLead += (wantAtk - atkLead) * (1 - Math.exp(-dt * 1.8));

    let x = h ? h.x + h.vx * 0.28 : d.x + clamp(d.vx * 0.22, -7, 7);
    let z = h ? h.y + h.vy * 0.28 : d.y + clamp(d.vy * 0.22, -9, 9);

    // pull gently ahead toward the goal being attacked so receivers, force field and goalie appear BEFORE the throw
    z += atkLead * 4.2;

    // when a carrier has teammates upfield, gently blend a bit of their spread so passing lanes stay in frame
    if (h && api.P) {
      let mx = 0, mz = 0, n = 0;
      for (const q of api.P) if (q.team === h.team && q !== h && q.role !== 'goalie' && q.stun <= 0) { mx += q.x; mz += q.y; n++; }
      if (n) { x = lerp(x, mx / n, 0.14); z = lerp(z, mz / n, 0.12); }
    }

    // widen smoothly on blistering throws or spread-out plays so passer & receiver stay in the same shot
    const speedW = clamp((sp - 10) / 36, 0, 1);
    spread += (speedW - spread) * (1 - Math.exp(-dt * 2.2));
    return { x: clamp(x, -11, 11), z: clamp(z, -31, 31), sp };
  }

  R.update = (dt) => {
    if (!api.P || !api.G) return;
    api.setTS(1);
    if (api.P !== curP) {
      curP = api.P; t = 0; goalT = 0; fvx = fvz = 0;
      fx = 0; fz = 0; spread = 0; atkLead = 0;
      cam.x = 0; cam.z = 0; cam.y = 0; cam.d = 2.65; cam.tilt = 0.92; cam.yaw = 0.72;
    }
    t += dt;
    const G = api.G, d = api.disc;

    // menu-safe framing: when the home menu is open on the left, shift focus slightly left so live action sits in the open right ~68%
    const watching = !!document.querySelector('.fe.watch');
    const wantShift = watching ? 0 : -2.6;
    menuShift += (wantShift - menuShift) * (1 - Math.exp(-dt * 3.0));

    // ---- 0. Epic opening crane dolly: high colosseum establishing shot -> swoop straight into kickoff action
    if (t < INTRO_T) {
      const pf = playFocus(dt);
      panFocus(pf.x, pf.z, dt, 3.0, 20, 0.5);
      const u = smooth(0.35, INTRO_T, t);
      const tx = lerp(0, clamp(fx * 0.72 + menuShift, -10, 9), u);
      const tz = lerp(0, clamp(fz * 0.85, -28, 28), u);
      const tgt = {
        x: tx, z: tz, y: lerp(1.5, 0, u),
        d: lerp(2.65, 0.86, u),
        tilt: lerp(0.92, 0.54, u),
        yaw: lerp(0.72, -clamp(fx * 0.032, -0.35, 0.35), u),
      };
      if (t < 0.05) Object.assign(cam, tgt);
      else applyCam(tgt, dt, 3.6, 2.4, 0.75);
      return;
    }

    // ---- 6. Goal celebration (5.4 s): Beat 1 impact lock -> Beat 2 low dramatic hero orbit showcasing winners & 20 m crowd
    if (G.mode === 'goal') {
      if (goalT === 0) {
        goalSide = G.next < 0 ? -1 : 1; // -1 = top Orange goal, +1 = bottom Cyan goal
        goalDir = d.x >= 0 ? -1 : 1;
        // bottom goal starts from a clean corner crane so the near wall never blocks the celebration
        goalYaw0 = goalSide > 0 ? goalDir * 0.72 : clamp(-d.x * 0.05, -0.35, 0.35);
      }
      goalT += dt;
      const gy = goalSide * 34.8;
      const heroPhase = smooth(1.3, 2.6, goalT); // Beat 2 starts smoothly right around the light-show drop
      const orbit = goalYaw0 + goalDir * Math.min(0.55, Math.max(0, goalT - 0.8) * 0.14);
      const gx = clamp(d.x * 0.45 + menuShift * 0.4, -6, 6);
      fx = lerp(fx, gx, 1 - Math.exp(-dt * 4)); fz = lerp(fz, gy, 1 - Math.exp(-dt * 4)); fvx = fvz = 0;
      applyCam({
        x: fx, z: fz,
        y: lerp(0.4, 2.3, heroPhase),
        d: lerp(0.66, 0.56, heroPhase),
        tilt: lerp(0.46, 0.33, heroPhase),
        yaw: clamp(orbit, -1.05, 1.05),
      }, dt, 3.0, 2.2, 0.45);
      return;
    }
    goalT = 0;

    // ---- Live broadcast play: zone-aware framing across the entire 80 m × 32 m court
    const pf = playFocus(dt);
    panFocus(pf.x, pf.z, dt, 3.3, 21, 1.1);

    // keep corner-crane side sticky with hysteresis so bottom-end play never flip-flops left/right across x = 0
    if (fx > 3.0) cornerSign = -1;
    else if (fx < -3.0) cornerSign = 1;

    // zone weights (smoothly blended so transitions between zones are imperceptible)
    const topRed = smooth(-12, -26, fz);     // attacking Orange goal (-Z)
    const botRed = smooth(11, 25, fz);       // attacking Cyan goal (+Z)
    const behindGoal = smooth(30, 36, Math.abs(d.y)); // back-wall bounce / back-pocket action
    const inTunnel = smooth(8.5, 12.2, Math.abs(d.x)) * (1 - smooth(5, 11, Math.abs(d.y)));

    // 1. Broadcast yaw (strictly within [-0.95, +0.95] — never breaks the 180-degree line!)
    let yaw = -clamp(fx * 0.036, -0.44, 0.44) + 0.08 * Math.sin(t * 0.14); // midfield cross-court depth
    yaw = lerp(yaw, -clamp(fx * 0.038, -0.42, 0.42), topRed);              // Orange red zone: behind-the-shooter diagonal
    yaw = lerp(yaw, cornerSign * 0.88, botRed);                            // Cyan red zone: high corner crane across mouth & back pocket
    if (inTunnel > 0.05) yaw = lerp(yaw, Math.sign(d.x || 1) * 0.48, inTunnel * 0.75); // look cleanly through tunnel roof/window

    // 2. Broadcast elevation (tilt) — slightly lower in Orange red-zone drama, lifted slightly behind goals & in tunnels
    let tilt = 0.54;
    tilt = lerp(tilt, 0.46, topRed);
    tilt = lerp(tilt, 0.57, botRed);
    tilt += behindGoal * 0.11 + inTunnel * 0.08;

    // 3. Broadcast zoom (d) — breathes wider on fast passes & midfield, tightens slightly in the scoring red zone
    let zoom = 0.88 + spread * 0.18;
    zoom = lerp(zoom, 0.78 + spread * 0.14, topRed);
    zoom = lerp(zoom, 0.88 + spread * 0.12, botRed);
    zoom = lerp(zoom, 0.82, inTunnel * 0.6);

    // 4. Focus target: gently anchor toward goal mouth in deep red zones so the goalie + force field + back wall stay framed
    let tx = fx * 0.78 + menuShift * (1 - botRed * 0.4);
    let tz = fz * 0.86;
    if (topRed > 0.01) { tx = lerp(tx, clamp(fx * 0.55, -7, 7) + menuShift * 0.7, topRed * 0.6); tz = lerp(tz, clamp(fz * 0.9 - 2.2, -31, -14), topRed * 0.65); }
    if (botRed > 0.01) { tx = lerp(tx, clamp(fx * 0.5, -7, 7) + menuShift * 0.5, botRed * 0.6); tz = lerp(tz, clamp(fz * 0.9 + 1.5, 14, 31), botRed * 0.65); }

    applyCam({ x: clamp(tx, -10.5, 10.5), z: clamp(tz, -30, 30), y: 0, d: zoom, tilt, yaw }, dt, 4.6, 2.3, 0.58);
  };

  R.info = () => ({
    t: +t.toFixed(1),
    mode: api.G && api.G.mode,
    score: api.G && { ...api.G.score },
    cam: { x: +cam.x.toFixed(1), z: +cam.z.toFixed(1), d: +cam.d.toFixed(2), tilt: +cam.tilt.toFixed(2), yaw: +cam.yaw.toFixed(2) },
  });
  return R;
}
