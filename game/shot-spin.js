export function acceptAimSample(net, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const length = Math.hypot(x, y);
  if (!length || !Number.isFinite(length)) return;
  net.ax = x / length; net.ay = y / length; net.aimSample = true;
}

export function beginRemoteCharge(p) {
  if (p.charging) return;
  p.charging = true;
  p.prevAimA = Math.atan2(p.net.ay, p.net.ax);
  p.spin = p.spinHold = p.spinSampleTime = 0;
}

export function updateShotSpin(p, active, dt, sampled = true) {
  const a = Math.atan2(p.aimy, p.aimx);
  if (!active) {
    p.spin = p.spinHold = p.spinSampleTime = 0;
    p.prevAimA = a;
    return;
  }

  // Measure turns over the simulation time between samples, not the length of one packet or tick.
  const elapsed = (p.spinSampleTime || 0) + dt;
  p.spinSampleTime = sampled ? 0 : elapsed;
  if (sampled) {
    const delta = a - (p.prevAimA ?? a);
    p.prevAimA = a;
    const da = Math.atan2(Math.sin(delta), Math.cos(delta)), omega = da / Math.max(0.004, elapsed);
    if (Math.abs(omega) > 0.18) {
      const target = Math.max(-1, Math.min(1, (omega - Math.sign(omega) * 0.18) / 1.15));
      const spin = p.spin || 0;
      p.spin = Math.max(-1, Math.min(1, spin + (target - spin) * (1 - Math.exp(-10 * elapsed)) + da * 1.65));
      p.spinHold = 0.55;
      return;
    }
  }
  if (p.spinHold > 0) p.spinHold = Math.max(0, p.spinHold - dt);
  else {
    p.spin = (p.spin || 0) * Math.exp(-2 * dt);
    if (Math.abs(p.spin) < 0.04) p.spin = 0;
  }
}
