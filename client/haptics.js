// Controller rumble through the Gamepad haptics API (Chromium). A silent no-op on pads or browsers without it.
// Presets are [strong motor, weak motor, ms, priority]. A weaker effect never cuts off a stronger one that is still playing.
const PRESETS = {
  dash: [0, 0.35, 70, 1],
  whiff: [0.2, 0.3, 120, 1],
  catch: [0.5, 0.7, 90, 2],
  ability: [0.55, 0.6, 160, 2],
  shield: [0.4, 0.6, 140, 2],
  stolen: [0.7, 0.7, 200, 3],
  stun: [0.6, 0.8, 260, 3],
  steal: [0.8, 0.4, 160, 3],
  goalAgainst: [0.8, 0.2, 520, 4],
  roundLose: [0.7, 0.3, 380, 4],
  kill: [0.9, 0.5, 420, 5],
  roundWin: [0.5, 0.9, 300, 4],
};

export class Haptics {
  constructor() { this.enabled = true; this.scale = 1; this.until = 0; this.prio = 0; }

  // Same pad choice as Input.read(): the first connected one.
  pad() { const pads = navigator.getGamepads ? navigator.getGamepads() : []; return [...pads].find((g) => g && g.connected && g.vibrationActuator) || null; }

  play(name, k = 1) {
    if (!this.enabled) return;
    const p = PRESETS[name]; if (!p) return;
    const now = performance.now();
    if (now < this.until && p[3] < this.prio) return;
    const pad = this.pad(); if (!pad) return;
    const m = Math.min(1, k * this.scale);
    this.until = now + p[2]; this.prio = p[3];
    try { pad.vibrationActuator.playEffect('dual-rumble', { startDelay: 0, duration: p[2], strongMagnitude: Math.min(1, p[0] * m), weakMagnitude: Math.min(1, p[1] * m) })?.catch?.(() => {}); } catch { /* unsupported */ }
  }
}
