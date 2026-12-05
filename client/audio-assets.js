// Sample bank: preloads assets/audio/*.wav with fetch + decodeAudioData (never blocking), and plays them as Voice layers.
import { Voice, clamp, rnd } from './audio-voice.js';

export const SAMPLE_FILES = [
  'crowd_bed', 'crowd_roar', 'crowd_cheer_strong', 'crowd_cheer_short', 'crowd_cheer_soft', 'crowd_chant', 'crowd_applause',
  'saber_a', 'saber_b', 'crackle_loop', 'shield_loop', 'death_1', 'deathboom', 'groundhit', 'powerup', 'powerdown', 'recharge', 'chargestart', 'shieldhit', 'teleport_1',
  'spark', 'continuousspark', 'buzz', 'swish-1', 'swish-3', 'swish-5', 'swish-7', 'swish-9', 'swish-11', 'whoosh_air', 'siren_loop', 'alarm_blip', 'explosion_far',
  'bang_01', 'bang_03', 'cannon_01', 'energy_loop', 'teleport',
  'k_forceField_000', 'k_spaceEngineLow_000', 'k_lowFrequency_explosion_000', 'k_explosionCrunch_001', 'k_doorClose_000',
  'k_impactMetal_heavy_000', 'k_impactMetal_heavy_003', 'k_impactMetal_medium_000', 'k_impactMetal_light_000', 'k_impactPunch_heavy_000', 'k_impactGlass_heavy_000', 'k_impactGlass_medium_001',
  'k_impactPlate_heavy_000', 'k_impactPlate_light_001', 'k_impactBell_heavy_000', 'k_impactSoft_heavy_000', 'k_impactWood_heavy_000', 'k_impactWood_light_000',
  'k_click_001', 'k_tick_001', 'k_tick_002', 'k_back_001', 'k_confirmation_001', 'k_glitch_001', 'k_glitch_003', 'k_scratch_002', 'k_drop_001', 'k_toggle_001', 'k_switch_001', 'k_select_001',
];

export async function loadSamples(a, base = 'assets/audio/') {
  a.samples = a.samples || {}; a.loaded = 0; let done = 0; const gen = a.gen;
  const one = async (n) => {
    try {
      let bytes = a.sampleBytes?.[n];
      if (!bytes) { const r = await fetch(base + n + '.wav'); if (!r.ok) throw new Error(r.status); bytes = await r.arrayBuffer(); (a.sampleBytes || (a.sampleBytes = {}))[n] = bytes; }
      const buf = await a.ctx.decodeAudioData(bytes.slice(0)); // decode a copy: the cached bytes can rebuild after a context loss
      if (a.gen === gen) a.samples[n] = buf;
    } catch { /* missing sample: that sound keeps its synthesized fallback */ }
    a.loaded = ++done / SAMPLE_FILES.length;
  };
  await Promise.all(SAMPLE_FILES.map(one));
  a.onSamples?.();
}

export const has = (a, ...ids) => !!a.samples && ids.every((i) => a.samples[i]);

// Add a sample layer to a Voice. o: at, gain, rate, offset, dur, lp, hp, loop
export function layer(v, id, o = {}) {
  const a = v.a, ctx = v.ctx, buf = a.samples[id]; if (!buf) return null;
  const at = v.t0 + (o.at || 0), rate = o.rate || 1, off = Math.min(o.offset || 0, Math.max(0, buf.duration - 0.05));
  const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate; src.loop = !!o.loop;
  const g = v.add(ctx.createGain()); g.gain.value = o.gain ?? 1;
  let n = src;
  if (o.hp) { const f = v.add(ctx.createBiquadFilter()); f.type = 'highpass'; f.frequency.value = o.hp; n.connect(f); n = f; }
  if (o.lp) { const f = v.add(ctx.createBiquadFilter()); f.type = 'lowpass'; f.frequency.value = o.lp; n.connect(f); n = f; }
  n.connect(g); g.connect(o.dest || v.out);
  const natural = (buf.duration - off) / rate, len = Math.min(o.dur ?? natural, natural);
  if (o.dur != null && o.dur < natural) { g.gain.setValueAtTime(o.gain ?? 1, at + len - 0.03); g.gain.linearRampToValueAtTime(0, at + len); }
  src.start(at, off); src.stop(at + len + 0.02); v.srcs.push(src); v.nodes.push(src);
  return { src, g, len };
}
