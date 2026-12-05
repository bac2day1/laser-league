// Sound effects. Every entry is (audio, ...args, pan) and builds one self-cleaning Voice of layered oscillators + noise.
import { Voice, crushCurve, env, rnd } from './audio-voice.js';

const vox = (a, o, prio = 0) => (a.canPlay(prio) ? new Voice(a, o) : null);
// inharmonic bell: fundamental plus 2.76x and 5.4x partials
const bell = (v, f, at, vol, dur = 0.5) => {
  v.osc('sine', f, f, { at, dur, vol, a: 0.003 }); v.osc('sine', f * 2.76, f * 2.76, { at, dur: dur * 0.45, vol: vol * 0.35, a: 0.002 });
  v.osc('sine', f * 5.4, f * 5.4, { at, dur: dur * 0.2, vol: vol * 0.12, a: 0.002 });
};
const chord = (v, type, freqs, at, gap, dur, vol, lp) => freqs.forEach((f, i) => v.osc(type, f, f, { at: at + i * gap, dur, vol, lp, a: 0.006, det: i % 2 ? 6 : -6 }));

export const SFX = {
  kill(a, mine, pan) {
    const v = vox(a, { pan, wet: 0.3 }, 1); if (!v) return;
    v.osc('sine', 150, 36, { dur: 0.55, vol: mine ? 0.85 : 0.55 });
    v.osc('sawtooth', 1200, 70, { dur: 0.4, vol: 0.26, lp: [5000, 300, 2] });
    v.noise('bandpass', 3500, 220, 0.7, { dur: 0.35, vol: 0.5 });
    v.noise('highpass', 6000, 6000, 0.7, { dur: 0.07, vol: 0.3, white: true });
    if (mine) { bell(v, 1318, 0.06, 0.16, 0.6); bell(v, 1760, 0.14, 0.14, 0.6); }
    v.go(); a.crowd?.auto('kill', -1, 0.5 + (mine ? 0.3 : 0));
  },

  shield(a, pan) {
    const v = vox(a, { pan, wet: 0.3 }); if (!v) return;
    v.noise('bandpass', 5000, 1200, 4, { dur: 0.3, vol: 0.45 });
    v.osc('triangle', 1600, 500, { dur: 0.25, vol: 0.3 });
    v.osc('sine', 2400, 2400, { at: 0.02, dur: 0.35, vol: 0.15 });
    v.osc('sine', 220, 330, { dur: 0.3, a: 0.08, vol: 0.2 });
    v.go();
  },

  dash(a, pan) {
    const v = vox(a, { pan, wet: 0.1, vol: 2 }); if (!v) return;
    v.noise('bandpass', 600, 3500, 1, { dur: 0.22, a: 0.06, vol: 0.35 });
    v.noise('highpass', 4000, 4000, 0.7, { dur: 0.12, a: 0.04, vol: 0.12, white: true });
    v.osc('sine', 100, 55, { dur: 0.14, vol: 0.35 });
    v.go();
  },

  pickup(a, pan) {
    const v = vox(a, { pan, wet: 0.3 }); if (!v) return;
    [660, 880, 1320].forEach((f, i) => bell(v, f, i * 0.06, 0.2, 0.45)); v.osc('sine', 2640, 2640, { at: 0.16, dur: 0.3, vol: 0.06 }); v.go();
  },

  capture(a, own, pan) {
    const v = vox(a, { pan, wet: 0.3 }); if (!v) return;
    const base = own ? 440 : 330, third = own ? 1.25 : 1.189;
    chord(v, 'square', [1, third, 1.5, 2].map((m) => base * m), 0, 0.05, 0.16, 0.12, [3000, 800, 1]);
    v.osc('sine', base / 2, base / 2, { dur: 0.45, vol: 0.32 }); v.noise('bandpass', 500, 4000, 1, { dur: 0.2, vol: 0.12 }); v.go();
  },

  prism(a, pan) {
    const v = vox(a, { pan, wet: 0.35 }, 1); if (!v) return;
    v.osc('sawtooth', 200, 1600, { dur: 0.5, vol: 0.22, lp: [800, 6000, 2] });
    v.osc('sawtooth', 1600, 200, { at: 0.25, dur: 0.5, vol: 0.22, lp: [6000, 700, 2] });
    for (const d of [-14, 0, 14]) v.osc('sine', 1200, 3600, { dur: 0.6, vol: 0.07, det: d, a: 0.1 });
    v.noise('bandpass', 400, 8000, 1.2, { dur: 0.5, a: 0.2, vol: 0.2 }); bell(v, 2093, 0.5, 0.1, 0.6); v.go();
  },

  beep(a, go, pan) {
    const v = vox(a, { pan, wet: go ? 0.3 : 0.18, vol: go ? 1 : 3.5 }, 1); if (!v) return;
    if (!go) {
      v.osc('square', 660, 660, { dur: 0.15, vol: 0.2, lp: [2500, 1500] }); v.osc('sine', 660, 660, { dur: 0.15, vol: 0.2 }); v.noise('highpass', 5000, 5000, 0.7, { dur: 0.02, vol: 0.1, white: true });
    } else {
      v.osc('square', 1320, 1320, { dur: 0.5, vol: 0.2, lp: [4000, 1800] }); v.osc('sawtooth', 330, 330, { dur: 0.5, vol: 0.2, lp: [2000, 900] });
      v.osc('sawtooth', 660, 660, { dur: 0.5, vol: 0.14, det: 8 }); v.osc('sine', 165, 165, { dur: 0.6, vol: 0.4 });
      v.noise('bandpass', 300, 8000, 0.8, { dur: 0.35, vol: 0.22 }); v.noise('highpass', 5000, 5000, 0.6, { dur: 0.8, vol: 0.12, white: true });
    }
    v.go();
  },

  // i = seconds left on the countdown (3, 2, 1); 0 = GO
  countdownTick(a, i, pan) {
    if (i <= 0) return SFX.beep(a, true, pan);
    const v = vox(a, { pan, wet: 0.2, vol: 2.5 }, 1); if (!v) return;
    const f = [783.99, 783.99, 659.25, 523.25][Math.min(3, i)];
    v.osc('triangle', f, f, { dur: 0.2, vol: 0.28 }); v.osc('sine', f * 2, f * 2, { dur: 0.12, vol: 0.1 }); v.osc('sine', f / 4, f / 4 * 0.9, { dur: 0.14, vol: 0.25 });
    v.noise('highpass', 6000, 6000, 0.7, { dur: 0.015, vol: 0.12, white: true }); v.go();
  },

  win(a, pan) {
    const v = vox(a, { pan, wet: 0.35 }, 1); if (!v) return;
    [523, 659, 784, 1047].forEach((f, i) => { v.osc('sawtooth', f, f, { at: i * 0.09, dur: 0.35, vol: 0.15, lp: [4000, 1500] }); v.osc('triangle', f / 2, f / 2, { at: i * 0.09, dur: 0.35, vol: 0.18 }); });
    chord(v, 'sawtooth', [523, 659, 784, 1047, 1318], 0.42, 0.012, 1.2, 0.1, [1500, 6000, 1]);
    v.osc('sine', 131, 131, { at: 0.42, dur: 1.2, vol: 0.4 }); v.noise('highpass', 5000, 5000, 0.5, { at: 0.42, dur: 1.4, vol: 0.2, white: true });
    bell(v, 2093, 0.55, 0.1, 0.9); bell(v, 2637, 0.65, 0.08, 0.9); v.go();
    a.duckMusic(0.3, 1.6, 1.0); a.crowd?.auto('roundWin', -1, 1);
  },

  lose(a, pan) {
    const v = vox(a, { pan, wet: 0.4 }, 1); if (!v) return;
    [392, 330, 262, 196].forEach((f, i) => { v.osc('sawtooth', f, f * 0.98, { at: i * 0.14, dur: 0.4, vol: 0.14, lp: [2500, 500] }); v.osc('triangle', f, f * 0.98, { at: i * 0.14, dur: 0.4, vol: 0.22 }); });
    v.osc('sine', 110, 35, { at: 0.5, dur: 0.9, vol: 0.5 }); v.osc('sawtooth', 98, 90, { at: 0.5, dur: 1.4, a: 0.1, vol: 0.1, lp: [600, 200] }); v.go();
    a.duckMusic(0.25, 1.8, 1.0); a.crowd?.auto('roundLose', -1, 0.8);
  },

  overtime(a, pan) {
    const v = vox(a, { pan, wet: 0.3 }, 1); if (!v) return;
    for (let i = 0; i < 4; i++) { v.osc('sawtooth', 220, 110, { at: i * 0.25, dur: 0.2, vol: 0.2, lp: [3000, 500, 2] }); v.osc('sine', 80, 40, { at: i * 0.25, dur: 0.2, vol: 0.4 }); }
    v.osc('square', 440, 880, { at: 0.05, dur: 1.0, a: 0.4, vol: 0.06, lp: [800, 2500] });
    v.noise('bandpass', 300, 6000, 1.2, { dur: 1.0, a: 0.8, vol: 0.2 }); v.noise('highpass', 5000, 5000, 0.5, { at: 1.0, dur: 0.9, vol: 0.2, white: true });
    v.osc('sine', 60, 30, { at: 1.0, dur: 0.8, vol: 0.5 }); v.go();
  },

  click(a, pan) {
    const v = vox(a, { pan, wet: 0.05, vol: 4.5 }); if (!v) return;
    v.osc('sine', 1800, 1100, { dur: 0.04, vol: 0.1 }); v.osc('square', 900, 700, { dur: 0.03, vol: 0.06, lp: [3000, 1500] }); v.noise('highpass', 5000, 5000, 0.7, { dur: 0.01, vol: 0.06, white: true }); v.go();
  },

  uiHover(a, pan) {
    const v = vox(a, { pan, wet: 0, vol: 5 }); if (!v) return;
    v.osc('sine', 2600, 3000, { dur: 0.035, vol: 0.045 }); v.go();
  },

  uiBack(a, pan) {
    const v = vox(a, { pan, wet: 0.08, vol: 2 }); if (!v) return;
    v.osc('triangle', 700, 420, { dur: 0.09, vol: 0.14 }); v.osc('sine', 350, 250, { at: 0.05, dur: 0.1, vol: 0.1 }); v.go();
  },

  cheer(a, amount = 0.6, pan) { a.crowd?.cheer(amount, pan); },
  roar(a, amount = 0.8, pan) { a.crowd?.roar(amount, pan); },
  gasp(a, pan) { a.crowd?.gaspPan(pan); },
  groan(a, pan) { a.crowd?.groan(pan); },
  // kind: kill | node | revive | nearMiss | roundWin | roundLose | surge | strike | suddenDeath | matchWin; team 0 = left/cyan, 1 = right/magenta, -1 = both
  crowdReact(a, kind, team = -1, strength = 0.7) { a.crowd?.react(kind, team, strength); },

  bash(a, pan) {
    const v = vox(a, { pan, wet: 0.2 }, 1); if (!v) return;
    v.osc('sine', 120, 38, { dur: 0.4, vol: 0.85 }); v.noise('lowpass', 900, 200, 0.7, { dur: 0.12, vol: 0.5 });
    [410, 673, 1107, 1743].forEach((f, i) => v.osc('sine', f, f * 0.995, { at: 0.005, dur: 0.5 - i * 0.08, vol: 0.2 / (1 + i * 0.5), a: 0.002 }));
    v.noise('bandpass', 2500, 1800, 1.5, { dur: 0.05, vol: 0.4, white: true }); v.go();
  },

  phase(a, pan) {
    const v = vox(a, { pan, wet: 0.4 }); if (!v) return;
    [-10, 0, 10].forEach((d) => v.osc('triangle', 400, 1600, { dur: 0.5, a: 0.12, vol: 0.12, det: d }));
    const sh = v.osc('sine', 1200, 2400, { dur: 0.5, a: 0.1, vol: 0.1 }); v.lfo(14, 0.05, sh.g.gain, 0, 0.7);
    v.noise('bandpass', 3000, 9000, 1.5, { dur: 0.5, a: 0.15, vol: 0.22 }); bell(v, 2637, 0.4, 0.1, 0.5); v.go();
  },

  // electric zap: sawtooth carrier ring-modulated by a sweeping sine
  pulse(a, pan) {
    const v = vox(a, { pan, wet: 0.2 }); if (!v) return;
    const ctx = a.ctx, at = v.t0, c = ctx.createOscillator(), m = ctx.createOscillator(), rm = v.add(ctx.createGain()), eg = v.add(ctx.createGain());
    c.type = 'sawtooth'; c.frequency.setValueAtTime(1400, at); c.frequency.exponentialRampToValueAtTime(180, at + 0.3);
    m.type = 'sine'; m.frequency.setValueAtTime(90, at); m.frequency.exponentialRampToValueAtTime(520, at + 0.3); rm.gain.value = 0;
    m.connect(rm.gain); c.connect(rm); rm.connect(eg); eg.connect(v.out); env(eg, at, 0.004, 0, 0.32, 0.6);
    v.start(c, at, at + 0.4); v.start(m, at, at + 0.4);
    v.noise('highpass', 2500, 2500, 0.7, { dur: 0.25, vol: 0.22, white: true }); v.osc('sine', 90, 45, { dur: 0.2, vol: 0.4 }); v.go();
  },

  warpPlace(a, pan) {
    const v = vox(a, { pan, wet: 0.4, vol: 1.5 }); if (!v) return;
    v.osc('sine', 800, 1175, { dur: 0.14, a: 0.01, vol: 0.18, glide: 0.08 }); bell(v, 1175, 0.02, 0.16, 0.4); v.osc('sine', 1760, 1760, { at: 0.04, dur: 0.3, a: 0.01, vol: 0.08 }); v.go();
  },

  // reversed whoosh builds into a pop
  warpGo(a, pan) {
    const v = vox(a, { pan, wet: 0.3 }, 1); if (!v) return;
    v.noise('bandpass', 200, 6000, 1.5, { dur: 0.04, a: 0.36, vol: 0.5, glide: 0.38 });
    v.osc('sine', 150, 1400, { dur: 0.03, a: 0.33, vol: 0.2, glide: 0.36 });
    v.osc('sine', 300, 60, { at: 0.37, dur: 0.14, vol: 0.55 }); v.noise('bandpass', 2000, 800, 1, { at: 0.37, dur: 0.05, vol: 0.4, white: true }); bell(v, 1760, 0.38, 0.12, 0.35); v.go();
  },

  // digital stutter: gated square arpeggio through a bit-crusher + data noise
  hack(a, pan) {
    const v = vox(a, { pan, wet: 0.12 }); if (!v) return;
    const ctx = a.ctx, at = v.t0, os = ctx.createOscillator(), g = v.add(ctx.createGain()), cr = v.add(ctx.createWaveShaper());
    a.crushCurve ||= crushCurve(7); cr.curve = a.crushCurve; os.type = 'square'; os.connect(cr); cr.connect(g); g.connect(v.out);
    const notes = [880, 1320, 1760, 2217, 1175, 2637, 1480, 988]; g.gain.setValueAtTime(0, at);
    for (let k = 0; k < 11; k++) { const t = at + k * 0.034; os.frequency.setValueAtTime(notes[(k * 3 + 1) % notes.length] * (k > 7 ? 0.5 : 1), t); g.gain.setValueAtTime(k % 3 === 2 ? 0 : 0.2, t); }
    g.gain.setValueAtTime(0, at + 0.38); v.start(os, at, at + 0.4);
    v.noise('highpass', 5000, 5000, 0.7, { dur: 0.3, vol: 0.07, white: true, a: 0.002 }); v.osc('square', 600, 3200, { at: 0.3, dur: 0.08, vol: 0.08, lp: [4000, 4000] }); v.go();
  },

  slash(a, pan) {
    const v = vox(a, { pan, wet: 0.15, vol: 2.5 }); if (!v) return;
    v.noise('bandpass', 1200, 6500, 2.5, { a: 0.04, dur: 0.08, vol: 0.5, glide: 0.12 });
    v.noise('bandpass', 6500, 2000, 2, { at: 0.1, a: 0.01, dur: 0.1, vol: 0.22 });
    v.noise('highpass', 8000, 8000, 0.7, { at: 0.02, dur: 0.12, vol: 0.14, white: true });
    v.osc('sine', 3100, 3100, { at: 0.08, dur: 0.3, vol: 0.07 }); v.osc('sine', 4650, 4650, { at: 0.08, dur: 0.22, vol: 0.05 }); v.go();
  },

  stun(a, pan) {
    const v = vox(a, { pan, wet: 0.2 }); if (!v) return;
    const am = v.add(a.ctx.createGain()); am.gain.value = 0.5; am.connect(v.out); v.lfo(40, 0.5, am.gain, 0, 0.6);
    v.osc('sawtooth', 100, 95, { dur: 0.5, vol: 0.3, lp: [800, 500], dest: am });
    v.osc('sine', 900, 150, { dur: 0.45, vol: 0.22 }); v.osc('sine', 90, 45, { dur: 0.2, vol: 0.5 });
    v.noise('highpass', 3000, 3000, 0.7, { dur: 0.3, vol: 0.2, white: true }); v.go();
  },

  nodeSpawn(a, pan) {
    const v = vox(a, { pan, wet: 0.3 }); if (!v) return;
    [600, 900, 1350].forEach((f, i) => v.osc('sine', f * 0.9, f, { at: i * 0.05, dur: 0.18, vol: 0.2, a: 0.01 }));
    v.noise('bandpass', 3000, 8000, 1.5, { dur: 0.25, a: 0.08, vol: 0.1 }); v.osc('sine', 100, 60, { at: 0.12, dur: 0.1, vol: 0.3 }); v.go();
  },

  nodeCapture(a, own, pan) {
    const v = vox(a, { pan, wet: 0.3 }, 1); if (!v) return; if (own) a.crowd?.auto('node', -1, 0.6);
    if (own) {
      chord(v, 'sawtooth', [392, 494, 587, 784], 0, 0.04, 0.5, 0.13, [3500, 1000, 1]); [392, 494, 587, 784].forEach((f, i) => v.osc('triangle', f, f, { at: i * 0.04, dur: 0.5, vol: 0.12 }));
      v.osc('sine', 98, 98, { dur: 0.6, vol: 0.45 }); v.noise('bandpass', 400, 6000, 1, { dur: 0.25, vol: 0.2 }); bell(v, 1568, 0.1, 0.1, 0.5); bell(v, 2349, 0.18, 0.08, 0.5);
    } else {
      v.osc('sawtooth', 330, 247, { dur: 0.5, vol: 0.22, lp: [1500, 300, 2] }); v.osc('sawtooth', 233, 175, { dur: 0.5, vol: 0.18, det: 10, lp: [1200, 300, 2] });
      v.osc('sine', 65, 40, { dur: 0.7, vol: 0.5 }); v.noise('bandpass', 2000, 200, 1, { dur: 0.4, vol: 0.3 });
    }
    v.go();
  },

  revive(a, pan) {
    const v = vox(a, { pan, wet: 0.4 }); if (!v) return;
    v.osc('sine', 70, 45, { dur: 0.12, vol: 0.5 }); v.osc('sine', 65, 42, { at: 0.16, dur: 0.12, vol: 0.38 });
    [523, 659, 784, 1047].forEach((f, i) => { bell(v, f, 0.3 + i * 0.08, 0.2, 0.55); v.osc('triangle', f / 2, f / 2, { at: 0.3 + i * 0.08, dur: 0.4, vol: 0.1 }); });
    v.noise('bandpass', 2000, 6000, 1, { at: 0.2, dur: 0.5, a: 0.3, vol: 0.08 }); v.go();
  },

  // short airy portal zip: quick rising filtered whoosh + a soft pitched blip
  wrap(a, pan) {
    const v = vox(a, { pan, wet: 0.25, vol: 1.5 }); if (!v) return;
    v.noise('bandpass', 400, 5000, 2, { dur: 0.1, a: 0.12, vol: 0.35, glide: 0.22 }); v.osc('sine', 900, 1500, { at: 0.12, dur: 0.13, vol: 0.14, a: 0.01 });
    v.osc('sine', 2400, 2400, { at: 0.14, dur: 0.12, vol: 0.04 }); v.go();
  },

  // pickup kinds: 8 Slowdown, 9 Pause, 10 Divide, 11 Stun, 12 Lockdown, 13 Reset, 14 Grace
  powerup(a, kind, pan) {
    const v = vox(a, { pan, wet: 0.3, vol: kind === 10 ? 1.8 : 1 }, 1); if (!v) return;
    switch (kind) {
      case 8: { // descending pitch-bend wobble
        const w = v.osc('triangle', 900, 220, { dur: 0.6, vol: 0.28 }); v.lfo(9, 130, w.o.detune, 0, 0.7);
        v.osc('sawtooth', 450, 110, { dur: 0.6, vol: 0.12, lp: [2500, 300] }); v.osc('sine', 90, 40, { at: 0.35, dur: 0.3, vol: 0.4 }); break;
      }
      case 9: // ice-crystal freeze shimmer + low thud
        v.osc('sine', 70, 38, { at: 0.02, dur: 0.35, vol: 0.65 });
        [2093, 2637, 3136, 3951, 2349].forEach((f, i) => bell(v, f, 0.03 + i * 0.05 + rnd(0, 0.02), 0.12, 0.7)); v.noise('highpass', 7000, 7000, 0.7, { dur: 0.4, vol: 0.1, white: true }); break;
      case 10: // blade-split zing
        v.noise('bandpass', 2000, 9000, 4, { dur: 0.1, vol: 0.4 }); v.osc('sine', 1200, 1900, { dur: 0.25, vol: 0.2, a: 0.005 }); v.osc('sine', 1200, 650, { dur: 0.25, vol: 0.2, a: 0.005 });
        v.osc('sine', 3100, 3100, { at: 0.06, dur: 0.35, vol: 0.07 }); v.osc('sine', 90, 50, { dur: 0.12, vol: 0.3 }); break;
      case 11: { // electric burst, ring-modulated
        const ctx = a.ctx, at = v.t0, c = ctx.createOscillator(), m = ctx.createOscillator(), rm = v.add(ctx.createGain()), eg = v.add(ctx.createGain());
        c.type = 'sawtooth'; c.frequency.setValueAtTime(1100, at); c.frequency.exponentialRampToValueAtTime(260, at + 0.35);
        m.type = 'square'; m.frequency.setValueAtTime(140, at); m.frequency.exponentialRampToValueAtTime(480, at + 0.35); rm.gain.value = 0;
        m.connect(rm.gain); c.connect(rm); rm.connect(eg); eg.connect(v.out); env(eg, at, 0.004, 0.05, 0.3, 0.5); v.start(c, at, at + 0.45); v.start(m, at, at + 0.45);
        v.noise('highpass', 2500, 2500, 0.7, { dur: 0.3, vol: 0.3, white: true }); v.osc('sine', 100, 45, { dur: 0.2, vol: 0.45 }); break;
      }
      case 12: // heavy metallic latch clunk + alarm blip
        v.osc('sine', 140, 48, { dur: 0.3, vol: 0.8 }); v.noise('bandpass', 1500, 900, 1.5, { dur: 0.04, vol: 0.5, white: true });
        [310, 520, 880].forEach((f, i) => v.osc('sine', f, f * 0.99, { at: 0.005, dur: 0.3 - i * 0.06, vol: 0.16 }));
        v.osc('sine', 120, 45, { at: 0.13, dur: 0.22, vol: 0.6 }); v.noise('bandpass', 2200, 1200, 2, { at: 0.13, dur: 0.03, vol: 0.4, white: true });
        [0.28, 0.4].forEach((t) => v.osc('square', 1000, 1000, { at: t, dur: 0.08, vol: 0.14, lp: [2800, 2800] })); break;
      case 13: // reverse swoosh into a clean chime
        v.noise('bandpass', 200, 6000, 1.5, { dur: 0.03, a: 0.3, vol: 0.4, glide: 0.32 }); v.osc('sine', 200, 1200, { dur: 0.03, a: 0.28, vol: 0.12, glide: 0.3 });
        bell(v, 1568, 0.33, 0.2, 0.7); bell(v, 2349, 0.36, 0.12, 0.7); v.osc('sine', 3136, 3136, { at: 0.38, dur: 0.4, vol: 0.04 }); break;
      case 14: // warm choir-ish shimmer
        [392, 494, 587, 784].forEach((f, i) => { const o = v.osc('triangle', f, f, { at: i * 0.03, dur: 0.8, a: 0.2, vol: 0.12, det: i % 2 ? 7 : -7 }); v.lfo(5.5, 10, o.o.detune, 0, 1.1); v.osc('sine', f * 2, f * 2, { at: i * 0.03, dur: 0.7, a: 0.25, vol: 0.04 }); });
        v.noise('bandpass', 1600, 2600, 1, { dur: 0.7, a: 0.3, vol: 0.06 }); v.osc('sine', 98, 98, { dur: 0.7, a: 0.15, vol: 0.25 }); break;
      default: v.osc('sine', 660, 990, { dur: 0.2, vol: 0.2 });
    }
    v.go();
  },

  // cheap: two sources, fired up to ~4 times a second
  crossZap(a, pan) {
    const now = a.ctx.currentTime; if (now - (a.zapAt || -1) < 0.05) return; a.zapAt = now;
    const v = vox(a, { pan, wet: 0.04, vol: 4 }); if (!v) return;
    const f = rnd(2500, 4500);
    v.noise('bandpass', f, f * 0.4, 3, { white: true, a: 0.002, dur: 0.07, vol: 0.35 });
    v.osc('square', rnd(1500, 2500), 500, { dur: 0.05, vol: 0.1, a: 0.001, lp: [4000, 1500] }); v.go();
  },

  mutator(a, id, pan) {
    const v = vox(a, { pan, wet: 0.35 }, 1); if (!v) return;
    switch (id) {
      case 1: // surge: rising charge + zap
        v.osc('sawtooth', 120, 1600, { dur: 0.5, a: 0.2, vol: 0.2, lp: [500, 6000, 2] }); v.noise('highpass', 2500, 2500, 0.7, { at: 0.45, dur: 0.25, vol: 0.3, white: true });
        v.osc('sine', 90, 40, { at: 0.5, dur: 0.5, vol: 0.6 }); v.osc('square', 880, 880, { at: 0.5, dur: 0.12, vol: 0.12, lp: [3000, 3000] }); break;
      case 2: // reverse: tape-stop down, rewind up
        v.osc('sawtooth', 1200, 200, { dur: 0.3, vol: 0.2, lp: [4000, 600] }); v.osc('sawtooth', 200, 1200, { at: 0.3, dur: 0.3, a: 0.2, vol: 0.2, lp: [600, 4000] });
        v.noise('bandpass', 500, 5000, 1.5, { at: 0.3, dur: 0.3, a: 0.25, vol: 0.2 }); v.osc('sine', 100, 50, { at: 0.6, dur: 0.2, vol: 0.4 }); break;
      case 3: // rush: fast ascending run + whoosh
        [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => v.osc('square', f, f, { at: i * 0.055, dur: 0.1, vol: 0.12, lp: [4000, 1500] }));
        v.noise('bandpass', 400, 7000, 1.2, { dur: 0.4, a: 0.2, vol: 0.3 }); v.osc('sine', 110, 55, { at: 0.33, dur: 0.3, vol: 0.5 }); break;
      case 4: // blackout: power-down
        v.osc('sawtooth', 600, 30, { dur: 1.2, vol: 0.25, lp: [3000, 100] }); v.osc('sine', 120, 28, { dur: 1.3, vol: 0.6 });
        v.noise('lowpass', 2000, 100, 0.7, { dur: 0.9, vol: 0.25 }); v.noise('highpass', 4000, 4000, 0.7, { dur: 0.04, vol: 0.2, white: true }); break;
      case 5: // colour swap: two-tone ping-pong
        [[1175, 1568], [1568, 1175]].forEach(([f, g], i) => { v.osc('sine', f, g, { at: i * 0.18, dur: 0.3, vol: 0.2, glide: 0.2 }); v.osc('triangle', f / 2, g / 2, { at: i * 0.18, dur: 0.3, vol: 0.14, glide: 0.2 }); });
        v.noise('bandpass', 1500, 6000, 2, { dur: 0.45, a: 0.1, vol: 0.12 }); break;
      case 6: // shield rain: shimmering pentatonic sprinkles
        for (let i = 0; i < 9; i++) bell(v, [1319, 1568, 1760, 2093, 2349][Math.floor(Math.random() * 5)], i * 0.09 + rnd(0, 0.04), rnd(0.06, 0.12), 0.45);
        v.noise('bandpass', 4000, 9000, 1.5, { dur: 0.9, a: 0.3, vol: 0.1 }); break;
      case 7: // meteor shower: falling whistle into a distant boom, ominous drone
        v.osc('sine', 2600, 320, { dur: 0.7, a: 0.1, vol: 0.14 }); v.noise('bandpass', 4000, 500, 2, { dur: 0.7, a: 0.3, vol: 0.2 });
        v.osc('sine', 80, 26, { at: 0.7, dur: 0.9, vol: 0.8 }); v.noise('lowpass', 1800, 120, 0.7, { at: 0.7, dur: 0.8, vol: 0.45 });
        v.osc('sawtooth', 55, 50, { at: 0.2, dur: 1.2, a: 0.4, vol: 0.1, lp: [300, 150] }); break;
      case 8: // portal swell: rising airy whoosh into a soft pitched blip
        v.noise('bandpass', 200, 3500, 1.5, { dur: 0.3, a: 0.5, vol: 0.3 }); v.osc('sine', 150, 700, { dur: 0.3, a: 0.5, vol: 0.2 });
        v.osc('sine', 300, 1400, { dur: 0.3, a: 0.5, vol: 0.08, det: 8 }); bell(v, 1568, 0.8, 0.14, 0.6); v.noise('highpass', 6000, 6000, 0.7, { at: 0.78, dur: 0.1, vol: 0.12, white: true }); break;
      case 9: { // fuse: hissing crackle that speeds up, then a pop
        v.noise('highpass', 4500, 4500, 0.7, { dur: 0.45, hold: 0.45, a: 0.05, vol: 0.1, white: true });
        for (let i = 0; i < 18; i++) v.noise('bandpass', rnd(2500, 6500), rnd(1500, 3000), 3, { at: Math.pow(i / 18, 0.7) * 0.85 + rnd(0, 0.03), dur: rnd(0.012, 0.03), vol: rnd(0.15, 0.4), white: true, a: 0.001 });
        v.osc('sine', 220, 50, { at: 0.95, dur: 0.18, vol: 0.7 }); v.noise('bandpass', 1500, 500, 1, { at: 0.95, dur: 0.1, vol: 0.55, white: true }); break;
      }
      default: v.osc('sine', 440, 660, { dur: 0.2, vol: 0.2 });
    }
    v.go();
  },

  // meteor strike marker appeared: rising alarm blip (cheap: 3 sources, pitch varies so a volley doesn't machine-gun)
  strikeWarn(a, pan) {
    const v = vox(a, { pan, wet: 0.2, vol: 2.2 }); if (!v) return;
    const f = rnd(880, 1040);
    v.osc('square', f, f * 1.5, { dur: 0.16, vol: 0.16, lp: [2500, 4500, 1] }); v.osc('triangle', f / 2, f * 0.75, { dur: 0.16, vol: 0.2 });
    v.osc('sine', f * 1.5, f * 2, { at: 0.1, dur: 0.14, vol: 0.08 }); v.go();
  },

  // meteor detonation: sub boom, fireball roar, crack, then scattered debris
  strikeBoom(a, pan) {
    const v = vox(a, { pan, wet: 0.45 }, 1); if (!v) return;
    v.osc('sine', 95, 26, { dur: 0.95, vol: 0.9 }); v.osc('sine', 48, 30, { at: 0.03, dur: 1.1, vol: 0.5 });
    v.noise('lowpass', 2600, 140, 0.7, { dur: 0.85, vol: 0.7 }); v.noise('lowpass', 160, 70, 0.7, { dur: 1.6, a: 0.05, vol: 0.6 });
    v.noise('highpass', 3500, 3500, 0.7, { dur: 0.07, vol: 0.4, white: true });
    v.noise('bandpass', 1800, 400, 0.8, { at: 0.1, dur: 1.3, a: 0.08, vol: 0.25 });
    for (let i = 0; i < 7; i++) v.noise('bandpass', rnd(1500, 5000), rnd(400, 900), 3, { at: rnd(0.25, 1.3), dur: rnd(0.03, 0.07), vol: rnd(0.12, 0.3), white: true });
    v.go(); a.duckMusic(0.6, 0.25, 0.6); a.crowd?.auto('strike', -1, 0.5);
  },

  // kind 1: warning pulses, 2: active zap burst, 0: end
  surge(a, kind, pan) {
    const v = vox(a, { pan, wet: 0.25, vol: kind === 0 ? 2 : 1 }, 1); if (!v) return;
    if (kind === 1) {
      [0, 0.14].forEach((t) => { v.osc('square', 880, 880, { at: t, dur: 0.09, vol: 0.18, lp: [3000, 3000] }); v.osc('triangle', 440, 440, { at: t, dur: 0.09, vol: 0.2 }); });
      v.osc('sine', 110, 80, { dur: 0.12, vol: 0.3 });
    } else if (kind === 2) {
      const ctx = a.ctx, at = v.t0, c = ctx.createOscillator(), m = ctx.createOscillator(), rm = v.add(ctx.createGain()), eg = v.add(ctx.createGain());
      c.type = 'sawtooth'; c.frequency.setValueAtTime(900, at); c.frequency.exponentialRampToValueAtTime(120, at + 0.5);
      m.type = 'sine'; m.frequency.setValueAtTime(60, at); m.frequency.exponentialRampToValueAtTime(400, at + 0.5); rm.gain.value = 0;
      m.connect(rm.gain); c.connect(rm); rm.connect(eg); eg.connect(v.out); env(eg, at, 0.004, 0.1, 0.4, 0.55); v.start(c, at, at + 0.7); v.start(m, at, at + 0.7);
      v.noise('highpass', 2000, 4000, 0.7, { dur: 0.5, vol: 0.45, white: true }); v.osc('sawtooth', 60, 55, { dur: 0.6, vol: 0.3, lp: [600, 300] }); v.osc('sine', 90, 35, { dur: 0.6, vol: 0.7 });
    } else {
      v.osc('sine', 700, 90, { dur: 0.4, vol: 0.25 }); v.noise('bandpass', 3000, 300, 1, { dur: 0.4, vol: 0.2 }); v.noise('highpass', 5000, 5000, 0.7, { dur: 0.01, vol: 0.12, white: true });
    }
    v.go();
  },

  // Looping urgent alarm + tension riser while the walls close in; fades out on false.
  siren(a, on, pan) {
    const ctx = a.ctx;
    a.crowd?.setTense(!!on);
    if (on) {
      clearTimeout(a.sirenTimer); a.sirenTimer = setTimeout(() => SFX.siren(a, false), 60000); // watchdog if the caller forgets to stop
      if (a.sirenState || !a.canPlay(1)) return;
      const v = new Voice(a, { pan, wet: 0.2, vol: 0 }), at = v.t0, srcs = []; v.persistent = true;
      const start = (n) => { n.start(at); v.srcs.push(n); v.nodes.push(n); srcs.push(n); };
      const mk = (type, f) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; return o; };
      v.out.gain.setValueAtTime(0, at); v.out.gain.linearRampToValueAtTime(0.5, at + 0.25);
      let wail = null, lf = null, gl = null, low = null;
      if (a.samples?.siren_loop) { // real alarm loop
        const sl = ctx.createBufferSource(), sg2 = v.add(ctx.createGain()); sl.buffer = a.samples.siren_loop; sl.loop = true; sg2.gain.value = 0.3; sl.connect(sg2); sg2.connect(v.out); start(sl);
      } else {
      // two-tone wail: sawtooth swept by a triangle LFO, pulsed by a slow gate
      wail = mk('sawtooth', 720); lf = mk('triangle', 1.1); const lfg = v.add(ctx.createGain()), lp = v.filter('lowpass', 1800, 0, 0.8, at, 1), gate = v.add(ctx.createGain()), sg = v.add(ctx.createGain());
      lfg.gain.value = 240; lf.connect(lfg); lfg.connect(wail.frequency); wail.connect(lp); lp.connect(gate); gate.gain.value = 0.7; sg.gain.value = 0.22; gate.connect(sg); sg.connect(v.out);
      gl = mk('sine', 2.2); const glg = v.add(ctx.createGain()); glg.gain.value = 0.25; gl.connect(glg); glg.connect(gate.gain);
      low = mk('square', 360); const lowLp = v.filter('lowpass', 700, 0, 0.7, at, 1), lowG = v.add(ctx.createGain()); lowG.gain.value = 0.06; lfg.connect(low.frequency); low.connect(lowLp); lowLp.connect(lowG); lowG.connect(v.out);
      }
      // riser: noise sweeping up and a sub rumble swelling
      const nz = ctx.createBufferSource(); nz.buffer = a.pinkBuf; nz.loop = true;
      const nf = v.add(ctx.createBiquadFilter()), ng = v.add(ctx.createGain()); nf.type = 'bandpass'; nf.Q.value = 1.4; nf.frequency.setValueAtTime(300, at); nf.frequency.setTargetAtTime(5000, at, 9);
      ng.gain.setValueAtTime(0.02, at); ng.gain.setTargetAtTime(0.28, at, 9); nz.connect(nf); nf.connect(ng); ng.connect(v.out);
      const sub = mk('sine', 45), sbg = v.add(ctx.createGain()); sub.frequency.setTargetAtTime(75, at, 10); sbg.gain.setValueAtTime(0.05, at); sbg.gain.setTargetAtTime(0.4, at, 8); sub.connect(sbg); sbg.connect(v.out);
      [wail, lf, gl, low, nz, sub].filter(Boolean).forEach(start);
      v.go(); a.sirenState = { v, srcs };
    } else {
      clearTimeout(a.sirenTimer); const s = a.sirenState; if (!s) return; a.sirenState = null;
      const t = ctx.currentTime; s.v.out.gain.cancelScheduledValues(t); s.v.out.gain.setTargetAtTime(0, t, 0.1);
      for (const n of s.srcs) { try { n.stop(t + 0.6); } catch { /* already stopped */ } }
    }
  },
};
