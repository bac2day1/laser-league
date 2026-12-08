// The home-screen highlight reel: a cold-open kickoff with a swooping camera, then plain continuous bot play (top level) filmed by a follow camera.
// Nothing is staged, scripted or captioned: every pass, steal, dive and shot is the bots playing the real game.

export function createReel(api) {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const R = { cam: { x: 0, z: 0, d: 0.8, tilt: 0.58, yaw: 0, k: 60 } };
  const cam = R.cam, INTRO_T = 11;
  let curP = null, t = 0, goalT = 0, fx = 0, fz = 0, spread = 0;

  function ease(T, dt, k) {
    const e = 1 - Math.exp(-dt * k);
    cam.x += (T.x - cam.x) * e; cam.z += (T.z - cam.z) * e; cam.d += (T.d - cam.d) * e; cam.tilt += (T.tilt - cam.tilt) * e; cam.yaw += (T.yaw - cam.yaw) * e; cam.k = 60; // the director eases the numbers; the renderer just follows
  }
  // the framing point: the carrier (or the disc in the air), pulled a little toward where the play is going
  function focus() {
    const d = api.disc, h = d.holder, f = h || d, sp = Math.hypot(d.vx, d.vy);
    let x = f.x + f.vx * (h ? 0.25 : 0.12), y = f.y + f.vy * (h ? 0.25 : 0.12);
    if (!h && sp > 6) { x += d.vx * 0.18; y += d.vy * 0.18; } // a pass or shot in flight: look where it lands
    return [x, y, sp];
  }

  R.update = (dt) => {
    if (!api.P || !api.G) return;
    api.setTS(1);
    if (api.P !== curP) { curP = api.P; t = 0; goalT = 0; const [x, y] = focus(); fx = x; fz = y; }
    t += dt;
    const G = api.G, d = api.disc;
    if (t < INTRO_T) { // starts high above the whole court, then sinks into the follow view as the players burst off their marks
      const u = clamp(t / 4.2, 0, 1), e = u * u * (3 - 2 * u), [x, y] = focus(), tx = clamp(x * 0.72, -9, 9), tz = clamp(y * 0.86, -28, 30);
      const mix = (a, b) => a + (b - a) * e;
      const c = { x: mix(0, tx), z: mix(0, tz), d: mix(2.7, 0.74), tilt: mix(0.95, 0.55), yaw: mix(0.8, 0.3 * Math.sin(t * 0.35)) };
      if (t < 0.05) { cam.x = c.x; cam.z = c.z; cam.d = c.d; cam.tilt = c.tilt; cam.yaw = c.yaw; }
      ease(c, dt, 3.2); return;
    }
    if (G.mode === 'goal') { // after a goal, hold on the scoring end while the celebration plays
      goalT += dt; const gy = (G.next < 0 ? -1 : 1) * 36; fx = d.x; fz = gy; // G.next is the goal's side (+1 bottom, -1 top): stay at the end where it went in, and resume the follow from there
      ease({ x: clamp(d.x * 0.5, -6, 6), z: gy * 0.8, d: 0.55, tilt: 0.5, yaw: 0.3 * Math.sin(t * 0.8) }, dt, 2.2); return;
    }
    goalT = 0;
    const [x, y, sp] = focus(), k = 1 - Math.exp(-dt * 4.5); fx += (x - fx) * k; fz += (y - fz) * k; // the smoothed point the camera rides on
    spread += (clamp((sp - 8) / 40, 0, 1) - spread) * (1 - Math.exp(-dt * 2)); // pull back a touch when the disc is flying
    ease({ x: clamp(fx * 0.72, -9, 9), z: clamp(fz * 0.86, -28, 30), d: 0.74 + spread * 0.14, tilt: 0.55, yaw: 0.22 * Math.sin(t * 0.12) }, dt, 3.4);
  };
  R.info = () => ({ t: +t.toFixed(1), mode: api.G && api.G.mode, score: api.G && { ...api.G.score }, holder: api.disc && api.disc.holder ? api.disc.holder.team + api.disc.holder.slot : null });
  return R;
}
