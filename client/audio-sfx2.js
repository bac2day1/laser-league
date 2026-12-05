// Sample-based sound effects. Each SFX2 entry returns true when it played from real samples; otherwise the synthesized
// version in audio-sfx.js is used (samples not loaded). SFXNEW holds sounds that only exist in this layer (each with a synth fallback).
import { Voice, rnd } from './audio-voice.js';
import { has, layer } from './audio-assets.js';
import { SFX } from './audio-sfx.js';

const vox = (a, o, prio = 0) => (a.canPlay(prio) ? new Voice(a, o) : null);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const sub = (v, f0, f1, at, dur, vol) => v.osc('sine', f0, f1, { at, dur, vol, a: 0.004 });
const chime = (v, f, at, vol, dur = 0.6) => { v.osc('sine', f, f, { at, dur, vol, a: 0.004 }); v.osc('sine', f * 2.76, f * 2.76, { at, dur: dur * 0.4, vol: vol * 0.25, a: 0.003 }); };
// run `fn(v, a, ...args)` on a fresh voice when all needed samples exist
const S = (ids, o, fn, prio = 0) => (a, ...args) => {
  if (!has(a, ...ids)) return false; const v = vox(a, typeof o === 'function' ? o(...args) : o, prio); if (!v) return true;
  fn(v, a, ...args); v.go(); return true;
};

const DEATHS = {
  electrocute: (v) => { layer(v, 'crackle_loop', { gain: 0.55, rate: 0.9 }); layer(v, 'crackle_loop', { gain: 0.45, rate: 1.1, at: 0.1 }); layer(v, 'spark', { gain: 0.6 }); layer(v, 'death_1', { gain: 0.32, dur: 0.8, lp: 3500 }); layer(v, 'groundhit', { gain: 0.5, at: 0.35 }); layer(v, 'k_impactSoft_heavy_000', { gain: 0.4, at: 0.33 }); sub(v, 90, 40, 0.3, 0.3, 0.5); },
  vaporize: (v) => { layer(v, 'continuousspark', { gain: 0.5, rate: 0.8 }); layer(v, 'swish-11', { gain: 0.5, rate: 0.6 }); layer(v, 'whoosh_air', { gain: 0.35, rate: 1.3, dur: 0.9, hp: 500 }); layer(v, 'shieldhit', { gain: 0.3, rate: 0.7, at: 0.05 }); v.noise('highpass', 6000, 6000, 0.7, { at: 0.2, dur: 0.9, a: 0.1, vol: 0.06, white: true }); v.noise('bandpass', 400, 3500, 1.2, { dur: 0.7, a: 0.15, vol: 0.18 }); },
  launch: (v) => { layer(v, 'swish-3', { gain: 0.5, rate: 0.9 }); layer(v, 'k_impactPunch_heavy_000', { gain: 0.6, at: 0.12 }); layer(v, 'k_impactMetal_heavy_003', { gain: 0.5, at: 0.3, rate: 0.9 }); layer(v, 'k_impactMetal_medium_000', { gain: 0.4, at: 0.5, rate: 1.1 }); layer(v, 'k_impactMetal_light_000', { gain: 0.3, at: 0.66, rate: 1.2 }); layer(v, 'groundhit', { gain: 0.4, at: 0.8 }); sub(v, 100, 40, 0.12, 0.3, 0.5); },
  slide: (v) => { layer(v, 'k_scratch_002', { gain: 0.5, rate: 0.6, dur: 0.3 }); v.noise('bandpass', 1800, 700, 2, { dur: 0.35, vol: 0.14 }); layer(v, 'k_impactMetal_light_000', { gain: 0.35, at: 0.15, rate: 0.8 }); layer(v, 'k_impactSoft_heavy_000', { gain: 0.5, at: 0.35 }); layer(v, 'groundhit', { gain: 0.4, at: 0.36 }); },
  shatter: (v) => { layer(v, 'k_impactGlass_heavy_000', { gain: 0.6 }); layer(v, 'k_impactGlass_medium_001', { gain: 0.45, at: 0.12 }); for (let i = 0; i < 4; i++) layer(v, pick(['k_impactMetal_light_000', 'k_impactGlass_medium_001']), { gain: 0.18, at: 0.1 + i * 0.09 + rnd(0, 0.05), rate: rnd(1, 1.5) }); layer(v, 'bang_03', { gain: 0.3, rate: 0.7 }); layer(v, 'k_lowFrequency_explosion_000', { gain: 0.35, at: 0.05, dur: 1.2 }); },
};
const VARIANTS = Object.keys(DEATHS);

export const SFX2 = {
  dash: S(['swish-5'], { wet: 0.12 }, (v) => { layer(v, 'swish-5', { gain: 0.5, rate: rnd(0.9, 1.05) }); layer(v, 'whoosh_air', { gain: 0.22, dur: 0.25, hp: 600 }); v.osc('sine', 280, 650, { dur: 0.2, vol: 0.05 }); }),
  shield: S(['k_forceField_000'], { wet: 0.3 }, (v) => { layer(v, 'k_forceField_000', { gain: 0.45 }); layer(v, 'shieldhit', { gain: 0.25, rate: 1.2 }); }),
  pickup: S(['k_confirmation_001'], { wet: 0.3 }, (v) => { layer(v, 'k_confirmation_001', { gain: 0.3, rate: 1.25 }); chime(v, 1318, 0.04, 0.1); chime(v, 1760, 0.1, 0.07); }),
  capture: S(['powerup', 'powerdown'], { wet: 0.3 }, (v, a, own) => { layer(v, own ? 'powerup' : 'powerdown', { gain: 0.35, dur: 0.7 }); layer(v, 'k_doorClose_000', { gain: 0.3, at: 0.05, rate: own ? 1.2 : 0.8 }); sub(v, 110, 60, 0, 0.3, 0.3); }),
  prism: S(['teleport', 'k_forceField_000'], { wet: 0.35 }, (v) => { layer(v, 'teleport', { gain: 0.45 }); layer(v, 'k_forceField_000', { gain: 0.3, rate: 0.8 }); }, 1),
  beep: S(['k_select_001', 'powerup'], (go) => ({ wet: go ? 0.3 : 0.15 }), (v, a, go) => { if (go) { layer(v, 'powerup', { gain: 0.42, dur: 0.8, rate: 1.1 }); layer(v, 'k_impactBell_heavy_000', { gain: 0.35, rate: 1.1, dur: 0.8 }); sub(v, 120, 55, 0, 0.5, 0.5); } else { layer(v, 'k_select_001', { gain: 1.6, rate: 0.9 }); layer(v, 'k_impactPlate_light_001', { gain: 0.14, rate: 1.3, dur: 0.15 }); sub(v, 110, 90, 0, 0.12, 0.18); } }, 1),
  countdownTick: (a, i, pan) => { if (i <= 0) return SFX2.beep(a, true, pan); if (!has(a, 'k_select_001')) return false; const v = vox(a, { pan, wet: 0.2 }, 1); if (!v) return true; layer(v, 'k_select_001', { gain: 1.6, rate: [0, 1.25, 1.1, 0.95][Math.min(3, i)] }); layer(v, 'k_impactPlate_light_001', { gain: 0.15, rate: 1.4, dur: 0.15 }); sub(v, 110, 90, 0, 0.14, 0.2); v.go(); return true; },
  win: (a, pan) => { if (!has(a, 'powerup', 'k_impactBell_heavy_000')) return false; const v = vox(a, { pan, wet: 0.35 }, 1); if (!v) return true; layer(v, 'powerup', { gain: 0.4 }); layer(v, 'k_impactBell_heavy_000', { gain: 0.5, rate: 1.25, at: 0.3 }); layer(v, 'k_impactBell_heavy_000', { gain: 0.3, rate: 1.9, at: 0.4 }); sub(v, 130, 65, 0.3, 0.8, 0.5); v.go(); a.duckMusic(0.3, 1.6, 1.0); a.crowd?.auto('roundWin', -1, 1); return true; },
  lose: (a, pan) => { if (!has(a, 'powerdown')) return false; const v = vox(a, { pan, wet: 0.4 }, 1); if (!v) return true; layer(v, 'powerdown', { gain: 0.5 }); layer(v, 'k_impactSoft_heavy_000', { gain: 0.4, at: 0.2, rate: 0.7 }); sub(v, 110, 35, 0.2, 0.9, 0.5); v.go(); a.duckMusic(0.25, 1.8, 1.0); a.crowd?.auto('roundLose', -1, 0.8); return true; },
  overtime: S(['cannon_01', 'alarm_blip'], { wet: 0.3 }, (v) => { layer(v, 'cannon_01', { gain: 0.5, rate: 0.8 }); layer(v, 'k_lowFrequency_explosion_000', { gain: 0.4 }); layer(v, 'alarm_blip', { gain: 0.35, at: 0.3, dur: 0.4, rate: 0.9 }); layer(v, 'alarm_blip', { gain: 0.35, at: 0.9, dur: 0.4, rate: 0.9 }); sub(v, 70, 30, 0, 0.8, 0.5); }, 1),
  click: S(['k_click_001'], { wet: 0.04 }, (v) => { layer(v, 'k_click_001', { gain: 1.6 }); }),
  uiHover: S(['k_tick_002'], { wet: 0 }, (v) => { layer(v, 'k_tick_002', { gain: 0.9, rate: 1.2 }); }),
  uiBack: S(['k_back_001'], { wet: 0.06 }, (v) => { layer(v, 'k_back_001', { gain: 0.8 }); }),
  bash: S(['k_impactMetal_heavy_000', 'k_impactPunch_heavy_000'], { wet: 0.2 }, (v) => { layer(v, 'k_impactMetal_heavy_000', { gain: 0.6 }); layer(v, 'k_impactPunch_heavy_000', { gain: 0.5 }); sub(v, 110, 40, 0, 0.4, 0.7); }, 1),
  phase: S(['k_forceField_000', 'whoosh_air'], { wet: 0.4 }, (v) => { layer(v, 'k_forceField_000', { gain: 0.35, rate: 1.4 }); layer(v, 'whoosh_air', { gain: 0.25, hp: 2500, dur: 0.5 }); chime(v, 2093, 0.35, 0.05, 0.5); }),
  pulse: S(['spark', 'shieldhit'], { wet: 0.2 }, (v) => { layer(v, 'spark', { gain: 0.6 }); layer(v, 'shieldhit', { gain: 0.35, rate: 1.3 }); sub(v, 100, 45, 0, 0.2, 0.4); }),
  warpPlace: S(['teleport_1'], { wet: 0.4 }, (v) => { layer(v, 'teleport_1', { gain: 0.35, rate: 1.4, dur: 0.35 }); }),
  warpGo: S(['teleport'], { wet: 0.3 }, (v) => { layer(v, 'teleport', { gain: 0.55 }); layer(v, 'swish-9', { gain: 0.3, rate: 0.8 }); sub(v, 200, 50, 0.3, 0.2, 0.4); }, 1),
  hack: S(['k_glitch_001', 'k_glitch_003'], { wet: 0.1 }, (v) => { for (let i = 0; i < 7; i++) layer(v, i % 2 ? 'k_glitch_001' : 'k_glitch_003', { gain: rnd(0.4, 0.7), at: i * 0.045 + rnd(0, 0.015), rate: rnd(0.6, 1.8) }); layer(v, 'k_scratch_002', { gain: 0.25, at: 0.05, rate: 1.6 }); layer(v, 'continuousspark', { gain: 0.15, hp: 3000, at: 0.1 }); }),
  slash: S(['swish-7', 'k_impactMetal_light_000'], { wet: 0.15 }, (v) => { layer(v, 'swish-7', { gain: 0.6, rate: 1.1 }); layer(v, 'k_impactMetal_light_000', { gain: 0.3, at: 0.08, hp: 1500, rate: 1.2 }); }),
  stun: S(['spark', 'buzz'], { wet: 0.2 }, (v) => { layer(v, 'spark', { gain: 0.5 }); layer(v, 'crackle_loop', { gain: 0.4 }); layer(v, 'buzz', { gain: 0.3, dur: 0.4, rate: 0.9 }); sub(v, 100, 45, 0, 0.2, 0.45); }),
  nodeSpawn: S(['chargestart'], { wet: 0.3 }, (v) => { layer(v, 'chargestart', { gain: 0.3, dur: 0.6, rate: 1.3 }); layer(v, 'k_toggle_001', { gain: 0.3, at: 0.3 }); sub(v, 100, 60, 0.1, 0.12, 0.25); }),
  nodeCapture: S(['powerup', 'powerdown', 'k_doorClose_000'], { wet: 0.3 }, (v, a, own) => { if (own) { layer(v, 'powerup', { gain: 0.45, dur: 0.9 }); layer(v, 'k_doorClose_000', { gain: 0.5, at: 0.05 }); chime(v, 1568, 0.15, 0.07); a.crowd?.auto('node', -1, 0.6); } else { layer(v, 'powerdown', { gain: 0.45, dur: 0.9 }); layer(v, 'k_doorClose_000', { gain: 0.45, at: 0.05, rate: 0.8 }); } sub(v, 98, 50, 0, 0.5, 0.45); }, 1),
  revive: S(['recharge'], { wet: 0.4 }, (v) => { layer(v, 'recharge', { gain: 0.4, dur: 1.3 }); sub(v, 70, 45, 0, 0.12, 0.45); sub(v, 65, 42, 0.16, 0.12, 0.35); chime(v, 1047, 0.4, 0.07); }),
  strikeWarn: S(['alarm_blip'], { wet: 0.2 }, (v) => { layer(v, 'alarm_blip', { gain: 0.4, dur: 0.35, rate: rnd(1.1, 1.3) }); }),
  strikeBoom: (a, pan) => { if (!has(a, 'explosion_far', 'bang_01')) return false; const v = vox(a, { pan, wet: 0.45 }, 1); if (!v) return true; layer(v, 'explosion_far', { gain: 0.5 }); layer(v, 'bang_01', { gain: 0.5 }); layer(v, 'k_lowFrequency_explosion_000', { gain: 0.5 }); layer(v, 'k_impactMetal_light_000', { gain: 0.2, at: 0.5, rate: 1.4 }); layer(v, 'k_impactPlate_light_001', { gain: 0.15, at: 0.75, rate: 1.3 }); sub(v, 95, 26, 0, 0.95, 0.6); v.go(); a.duckMusic(0.6, 0.25, 0.6); a.crowd?.auto('strike', -1, 0.5); return true; },
  wrap: S(['swish-9'], { wet: 0.25 }, (v) => { layer(v, 'swish-9', { gain: 0.5, rate: 1.2 }); layer(v, 'teleport_1', { gain: 0.2, dur: 0.25 }); }),
  // subtle: soft fizzy crackle, ~-18 dB under impacts, rate-limited
  crossZap: (a, pan) => { if (!has(a, 'spark')) return false; const now = a.ctx.currentTime; if (now - (a.zapAt || -1) < 0.1) return true; a.zapAt = now; const v = vox(a, { pan, wet: 0.1 }); if (!v) return true; layer(v, 'spark', { gain: 0.1, rate: rnd(1, 1.4), hp: 800, lp: 5500 }); layer(v, 'continuousspark', { gain: 0.07, rate: rnd(0.9, 1.2), at: rnd(0, 0.04), lp: 6000 }); v.go(); return true; },
  mutator: (a, id, pan) => {
    const combos = { 1: ['powerup', 'spark'], 2: ['teleport', 'swish-3'], 3: ['swish-3', 'swish-5', 'swish-7'], 4: ['powerdown', 'k_lowFrequency_explosion_000'], 5: ['teleport_1', 'teleport'], 6: ['shield_loop', 'k_impactBell_heavy_000'], 7: ['explosion_far', 'whoosh_air'], 8: ['teleport', 'whoosh_air'], 9: ['continuousspark', 'bang_01', 'spark'] };
    const ids = combos[id]; if (!ids || !has(a, ...ids)) return false; const v = vox(a, { pan, wet: 0.35 }, 1); if (!v) return true;
    switch (id) {
      case 1: layer(v, 'powerup', { gain: 0.45 }); layer(v, 'spark', { gain: 0.5, at: 0.5 }); sub(v, 90, 40, 0.5, 0.5, 0.6); break;
      case 2: layer(v, 'teleport', { gain: 0.45, rate: 0.8 }); layer(v, 'swish-3', { gain: 0.4, at: 0.35, rate: 0.7 }); break;
      case 3: ids.forEach((n, i) => layer(v, n, { gain: 0.4, at: i * 0.12, rate: 1 + i * 0.15 })); sub(v, 110, 55, 0.35, 0.3, 0.5); break;
      case 4: layer(v, 'powerdown', { gain: 0.5 }); layer(v, 'k_lowFrequency_explosion_000', { gain: 0.45, at: 0.2 }); sub(v, 120, 28, 0, 1.3, 0.6); break;
      case 5: layer(v, 'teleport_1', { gain: 0.4 }); layer(v, 'teleport', { gain: 0.4, at: 0.25, rate: 1.2 }); break;
      case 6: layer(v, 'shield_loop', { gain: 0.3, dur: 0.9 }); for (let i = 0; i < 7; i++) layer(v, 'k_impactBell_heavy_000', { gain: rnd(0.07, 0.14), at: i * 0.1 + rnd(0, 0.05), rate: rnd(1.5, 2.6), dur: 0.5 }); break;
      case 7: layer(v, 'whoosh_air', { gain: 0.3, rate: 0.7, dur: 0.8, hp: 800 }); layer(v, 'explosion_far', { gain: 0.5, at: 0.7 }); sub(v, 80, 26, 0.7, 0.9, 0.7); break;
      case 8: layer(v, 'whoosh_air', { gain: 0.35, dur: 0.8, rate: 0.9 }); layer(v, 'teleport', { gain: 0.45, at: 0.5 }); break;
      default: layer(v, 'continuousspark', { gain: 0.3, rate: 0.6 }); for (let i = 0; i < 9; i++) layer(v, 'spark', { gain: rnd(0.1, 0.25), at: Math.pow(i / 9, 0.7) * 0.85, rate: rnd(1, 1.8), hp: 1500 }); layer(v, 'bang_01', { gain: 0.5, at: 0.95 });
    }
    v.go(); return true;
  },
};

// powerup kinds 8-14 reuse the sample combos
SFX2.powerup = (a, kind, pan) => {
  const need = { 8: ['powerdown'], 9: ['k_impactGlass_medium_001', 'k_forceField_000'], 10: ['swish-3', 'k_impactMetal_light_000'], 11: ['spark', 'shieldhit'], 12: ['k_doorClose_000', 'k_impactMetal_heavy_003', 'alarm_blip'], 13: ['whoosh_air', 'k_confirmation_001'], 14: ['recharge'] }[kind];
  if (!need || !has(a, ...need)) return false; const v = vox(a, { pan, wet: 0.3 }, 1); if (!v) return true;
  switch (kind) {
    case 8: layer(v, 'powerdown', { gain: 0.45, rate: 0.9, dur: 0.8 }); { const w = v.osc('triangle', 600, 200, { dur: 0.6, vol: 0.1 }); v.lfo(9, 130, w.o.detune, 0, 0.7); } break;
    case 9: layer(v, 'k_impactGlass_medium_001', { gain: 0.45, rate: 1.4 }); layer(v, 'k_forceField_000', { gain: 0.3, rate: 1.6 }); sub(v, 70, 38, 0.02, 0.35, 0.6); break;
    case 10: layer(v, 'swish-3', { gain: 0.5, rate: 1.3 }); layer(v, 'k_impactMetal_light_000', { gain: 0.4, at: 0.05, rate: 1.6, hp: 1500 }); sub(v, 90, 50, 0, 0.12, 0.3); break;
    case 11: layer(v, 'spark', { gain: 0.6 }); layer(v, 'shieldhit', { gain: 0.4, rate: 1.4 }); sub(v, 100, 45, 0, 0.2, 0.45); break;
    case 12: layer(v, 'k_doorClose_000', { gain: 0.5, rate: 0.7 }); layer(v, 'k_impactMetal_heavy_003', { gain: 0.55, at: 0.13, rate: 0.8 }); layer(v, 'alarm_blip', { gain: 0.3, at: 0.3, dur: 0.2, rate: 1.4 }); sub(v, 140, 48, 0, 0.3, 0.7); break;
    case 13: layer(v, 'whoosh_air', { gain: 0.3, dur: 0.35, rate: 1.4 }); layer(v, 'k_confirmation_001', { gain: 0.35, at: 0.33, rate: 1.3 }); chime(v, 1568, 0.34, 0.12); chime(v, 2349, 0.37, 0.08); break;
    default: layer(v, 'recharge', { gain: 0.35, dur: 1.0, rate: 1.1 }); chime(v, 784, 0.1, 0.06, 0.8); chime(v, 988, 0.15, 0.05, 0.8);
  }
  v.go(); return true;
};

// --- sounds that only exist in this layer (each has a synthesized fallback) ---------------------
export const SFXNEW = {
  // variant: 'electrocute' | 'vaporize' | 'launch' | 'slide' | 'shatter' (anything else picks one at random)
  death(a, variant, pan) {
    const name = DEATHS[variant] ? variant : pick(VARIANTS), real = has(a, 'spark', 'k_impactMetal_heavy_003', 'k_impactGlass_heavy_000', 'swish-3');
    if (!real) return SFX.kill(a, false, pan);
    const v = vox(a, { pan, wet: 0.3 }, 1); if (!v) return; DEATHS[name](v); v.go(); a.duckMusic(0.55, 0.35, 0.6); a.crowd?.auto('kill', -1, 0.6);
  },
  kill(a, mine, pan) { SFXNEW.death(a, null, pan); },

  // tap (strength < ~0.4): a light, short flick. charged: a long deep whoosh with a release boom and a rising energy hum
  discThrow(a, strength = 0.6, pan) {
    const s = Math.max(0, Math.min(1, strength)), v = vox(a, { pan, wet: 0.2 }); if (!v) return;
    if (s < 0.4) {
      if (has(a, 'swish-5')) layer(v, 'swish-5', { gain: 0.3 + 0.3 * s, rate: 1.5 + 0.3 * (0.4 - s), dur: 0.14 }); else v.noise('bandpass', 1500, 5000, 1.5, { dur: 0.12, vol: 0.25 });
      v.osc('sine', 500, 800, { dur: 0.1, vol: 0.05 });
    } else {
      const c = (s - 0.4) / 0.6;
      if (has(a, 'swish-7')) { layer(v, 'swish-7', { gain: 0.4 + 0.3 * c, rate: 0.95 - 0.35 * c }); layer(v, 'whoosh_air', { gain: 0.2 + 0.3 * c, dur: 0.35 + 0.4 * c, hp: 400, rate: 0.9 - 0.25 * c }); } else v.noise('bandpass', 400, 3000, 1, { dur: 0.35 + 0.4 * c, a: 0.08, vol: 0.35 });
      v.osc('sine', 140 + 100 * c, 380 + 300 * c, { dur: 0.35 + 0.35 * c, a: 0.08, vol: 0.14 }); sub(v, 90, 40, 0, 0.25 + 0.2 * c, 0.3 + 0.3 * c);
      if (c > 0.5) layer(v, 'k_impactSoft_heavy_000', { gain: 0.3 * c, rate: 0.6, at: 0.02 });
    }
    v.go();
  },
  // rising charge for the stun wind-up
  discStunWind(a, pan) {
    const v = vox(a, { pan, wet: 0.2 }); if (!v) return;
    if (has(a, 'chargestart')) layer(v, 'chargestart', { gain: 0.35, rate: 1.5, dur: 0.5 }); else v.noise('bandpass', 300, 3000, 1.5, { dur: 0.45, a: 0.3, vol: 0.2 });
    v.osc('sine', 200, 900, { dur: 0.45, a: 0.1, vol: 0.1 }); v.osc('triangle', 100, 450, { dur: 0.45, a: 0.1, vol: 0.08 }); v.go();
  },  discCatch(a, pan) {
    const v = vox(a, { pan, wet: 0.2 }); if (!v) return;
    if (has(a, 'k_impactSoft_heavy_000')) { layer(v, 'k_impactSoft_heavy_000', { gain: 0.55 }); layer(v, 'k_doorClose_000', { gain: 0.3, at: 0.04, rate: 1.3 }); } else v.noise('lowpass', 900, 200, 0.7, { dur: 0.12, vol: 0.4 });
    sub(v, 100, 50, 0, 0.2, 0.5); v.osc('sine', 800, 1400, { at: 0.05, dur: 0.15, vol: 0.06 }); v.go();
  },
  // kind: 0 wall, 1 bumper, 2 post, 3 player
  discBounce(a, kind = 0, strength = 0.6, pan) {
    const s = Math.max(0, Math.min(1, strength)), g = 0.3 + 0.7 * s, v = vox(a, { pan, wet: kind === 2 ? 0.35 : 0.2 }); if (!v) return; const r = rnd(0.95, 1.08);
    if (kind === 2) { if (has(a, 'k_impactPlate_light_001')) { layer(v, 'k_impactPlate_light_001', { gain: 1.3 * g, rate: r }); layer(v, 'k_impactBell_heavy_000', { gain: 0.9 * g, rate: 1.4 * r, dur: 0.8 }); } else v.osc('sine', 880, 870, { dur: 0.6, vol: 0.2 * g }); }
    else if (kind === 1) { v.osc('sine', 180, 900, { dur: 0.09, vol: 0.25 * g, a: 0.003 }); v.osc('sine', 900, 260, { at: 0.09, dur: 0.22, vol: 0.2 * g, a: 0.003 }); if (has(a, 'spark')) layer(v, 'spark', { gain: 0.4 * g, rate: 1.2 }); layer(v, 'k_impactSoft_heavy_000', { gain: 0.25 * g, rate: 1.4 }); }
    else if (kind === 3) { layer(v, 'k_impactPunch_heavy_000', { gain: 0.45 * g, rate: 1.2 }); layer(v, 'k_impactMetal_medium_000', { gain: 0.25 * g, at: 0.03 }); sub(v, 110, 50, 0, 0.15, 0.3 * g); }
    else if (kind === 4) { layer(v, 'k_impactSoft_heavy_000', { gain: 0.6 * g, rate: 0.7 * r, lp: 700 }); sub(v, 70, 38, 0, 0.25, 0.5 * g); v.noise('lowpass', 500, 150, 0.7, { dur: 0.18, vol: 0.3 * g }); }
    else { const w = Math.pow(s, 1.2) * 0.8 + 0.2; layer(v, 'k_impactWood_heavy_000', { gain: 0.6 * w, rate: 0.7 * r, lp: 900, dur: 0.14 }); sub(v, 85, 45, 0, 0.1, 0.4 * w); if (!has(a, 'k_impactWood_heavy_000')) v.noise('lowpass', 900, 200, 0.7, { dur: 0.1, vol: 0.4 * w }); }
    v.go();
  },
  // swing of the stun: whoosh + electric snap; hits > 0 adds a heavier impact + zap
  discStun(a, hits = 0, pan, blind = false) {
    const v = vox(a, { pan, wet: 0.2 }, hits > 0 ? 1 : 0); if (!v) return;
    if (has(a, 'swish-5')) { layer(v, 'swish-5', { gain: 0.5, rate: 1.25 }); layer(v, 'spark', { gain: 0.5, at: 0.05, rate: 1.3 }); } else { v.noise('bandpass', 800, 4500, 1.5, { dur: 0.15, vol: 0.35 }); v.noise('highpass', 3000, 3000, 0.7, { at: 0.05, dur: 0.08, vol: 0.3, white: true }); }
    if (hits > 0) { layer(v, 'k_impactPunch_heavy_000', { gain: 0.55, at: 0.08 }); layer(v, 'shieldhit', { gain: 0.4, at: 0.08, rate: 1.1 }); layer(v, 'crackle_loop', { gain: 0.3, at: 0.1 }); sub(v, 100, 40, 0.08, 0.3, 0.5); }
    if (blind && hits > 0) { layer(v, 'k_impactMetal_heavy_003', { gain: 0.5, at: 0.1, rate: 0.8 }); layer(v, 'bang_03', { gain: 0.25, at: 0.1, rate: 0.9 }); sub(v, 70, 30, 0.1, 0.5, 0.6); a.duckMusic(0.5, 0.3, 0.5); a.crowd?.react('nearMiss', -1, 0.6); }
    v.go();
  },
  discSteal(a, pan) {
    const v = vox(a, { pan, wet: 0.25 }); if (!v) return;
    if (has(a, 'swish-9')) { layer(v, 'swish-9', { gain: 0.45, rate: 1.1 }); layer(v, 'k_impactMetal_light_000', { gain: 0.3, at: 0.08, rate: 1.3 }); } else v.noise('bandpass', 800, 3000, 1.5, { dur: 0.2, vol: 0.3 });
    chime(v, 1175, 0.1, 0.1, 0.4); chime(v, 1568, 0.17, 0.08, 0.4); v.go();
  },
  // quiet = true when discPoints() is also called, so the two do not stack
  discGoal(a, team = -1, pan, quiet = false) {
    const k = quiet ? 0.55 : 1, v = vox(a, { pan, wet: 0.4 }, 1);
    if (v) { if (has(a, 'cannon_01')) { layer(v, 'cannon_01', { gain: 0.4 * k, rate: 0.9 }); layer(v, 'k_impactBell_heavy_000', { gain: 0.3 * k, at: 0.05, rate: 0.8 }); } sub(v, 120, 45, 0, 0.7, 0.5 * k); v.go(); }
    a.duckMusic(0.35, 1.2, 0.9);
    const c = a.crowd;
    if (c?.pools) { for (let i = 0; i < (quiet ? 1 : 3); i++) c.play(c.pools.horn[Math.floor(Math.random() * c.pools.horn.length)], a.ctx.currentTime + 0.05 + i * rnd(0.5, 0.9), 0.14 * k, c.panFor(team === 0 || team === 1 ? team : -1), 1); c.react('roundWin', team, quiet ? 0.7 : 1); if (!quiet) c.chantNow?.(team); }
  },
  // flourish for the points of a goal: 2 = a bright two-note rise, 3 = a bigger fanfare with a crowd roar
  discPoints(a, points = 2, team = -1, pan) {
    const v = vox(a, { pan, wet: 0.4 }, 1); if (!v) return; const big = points >= 3;
    chime(v, 1047, 0.1, 0.16, 0.8); chime(v, 1568, 0.22, 0.16, 0.9);
    if (big) { chime(v, 2093, 0.34, 0.16, 1.1); chime(v, 1319, 0.34, 0.1, 1.1); if (has(a, 'powerup')) layer(v, 'powerup', { gain: 0.4, at: 0.1, dur: 1.0 }); if (has(a, 'k_impactBell_heavy_000')) layer(v, 'k_impactBell_heavy_000', { gain: 0.45, rate: 1.5, at: 0.34, dur: 1.2 }); sub(v, 100, 55, 0.3, 0.8, 0.45); }
    else if (has(a, 'k_impactBell_heavy_000')) layer(v, 'k_impactBell_heavy_000', { gain: 0.3, rate: 1.3, at: 0.22, dur: 0.8 });
    v.go(); if (big) { a.duckMusic(0.3, 1.6, 1.0); a.crowd?.react('matchWin', team, 0.7); }
  },
  // slow-down in the crease: low, sludgy, short
  discCrease(a, pan) {
    const v = vox(a, { pan, wet: 0.2 }); if (!v) return;
    if (has(a, 'powerdown')) layer(v, 'powerdown', { gain: 0.3, rate: 0.7, dur: 0.5, lp: 900 }); else v.noise('lowpass', 600, 150, 0.7, { dur: 0.4, vol: 0.25 });
    sub(v, 80, 40, 0, 0.35, 0.35); v.go();
  },  discHoldWarn(a, pan) {
    const v = vox(a, { pan, wet: 0.1 }); if (!v) return;
    if (has(a, 'alarm_blip')) layer(v, 'alarm_blip', { gain: 0.9, dur: 0.12, rate: 1.5 }); else v.osc('triangle', 1200, 1200, { dur: 0.08, vol: 0.2 });
    layer(v, 'k_tick_001', { gain: 1.2 }); v.go();
  },
};
