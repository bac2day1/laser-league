// Procedural sound for the Disc Arena: cinematic sci-fi SFX with stereo placement, a roaring crowd bed, and an adaptive
// layered score (pads, bass, drums, arp, horn lead) that builds with the action. Everything is synthesised with WebAudio,
// so there are no sample files. The page owns one instance; the lab leaves it null so simulations stay silent.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

const BPM = 108, STEP = 60 / BPM / 4;
// A minor epic loop: Am - F - C - G, two bars each
const CHORDS = [{ r: 57, q: [0, 3, 7] }, { r: 53, q: [0, 4, 7] }, { r: 60, q: [0, 4, 7] }, { r: 55, q: [0, 4, 7] }];
const LEAD = [[0, 2, 6], [6, 1, 2], [8, 0, 6], [16, 1, 4], [20, 2, 4], [24, 3, 8]]; // [step in 2 bars, chord-tone index, length in steps]
const TONES = (c) => [c.q[0], c.q[1], c.q[2], 12, 12 + c.q[1], 12 + c.q[2]];

export function createAudio() {
  let ctx = null, master, meter, comp, sfxBus, musBus, sfxSend, musSend, noiseBuf, delay, delayIn;
  const L = {}; // music layer gains
  const S = { muted: false, vol: 0.85 };
  try { S.muted = localStorage.getItem('ll-mute') === '1'; } catch { /* storage may be blocked */ }
  const st = { intensity: 0.2, heat: 0, lx: 0, ly: 0, duck: 0 };
  let voices = 0, nextStep = 0, stepN = 0, timer = 0, lastLayerSet = 0, padFilter, bassFilter, crowdGain, crowdFilter, crowdLfo;
  const lastPlay = {};

  // ---------------------------------------------------------------- building blocks
  const gainNode = (v = 1, dest) => { const g = ctx.createGain(); g.gain.value = v; if (dest) g.connect(dest); return g; };
  const env = (g, t, a, peak, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
  const osc = (type, f, t, dur, dest, f2, det = 0) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur); o.detune.value = det; o.connect(dest); o.start(t); o.stop(t + dur + 0.1); return o;
  };
  const noise = (t, dur, dest, type = 'bandpass', f = 1000, f2 = 0, q = 1) => {
    const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(); s.buffer = noiseBuf; fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t);
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur); s.connect(fl).connect(dest); s.start(t, Math.random() * 1.5, dur + 0.1); return fl;
  };
  const voice = (t, dur, peak, a, dest, build) => { const g = gainNode(0, dest); env(g, t, a, peak, dur); build(g); };

  // ---------------------------------------------------------------- setup
  function unlock() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); { const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    master = gainNode(S.muted ? 0 : S.vol, ctx.destination);
    meter = ctx.createAnalyser(); meter.fftSize = 2048; master.connect(meter);
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22; comp.connect(master);
    sfxBus = gainNode(0.9, comp); musBus = gainNode(0.5, comp);
    // arena reverb: decaying stereo noise
    const len = ctx.sampleRate * 2.2, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    const rev = ctx.createConvolver(); rev.buffer = ir; const revLp = ctx.createBiquadFilter(); revLp.type = 'lowpass'; revLp.frequency.value = 5200; rev.connect(revLp).connect(comp);
    sfxSend = gainNode(0.22, rev); musSend = gainNode(0.26, rev);
    musBus.connect(musSend);
    // dotted-eighth echo for the arp and lead
    delay = ctx.createDelay(1); delay.delayTime.value = STEP * 3; const fb = gainNode(0.38, delay), dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2600;
    delayIn = gainNode(1); delayIn.connect(delay); delay.connect(dlp).connect(fb); dlp.connect(musBus);
    for (const n of ['pad', 'bass', 'kick', 'snare', 'hat', 'arp', 'lead']) L[n] = gainNode(0, musBus);
    padFilter = ctx.createBiquadFilter(); padFilter.type = 'lowpass'; padFilter.frequency.value = 700; padFilter.connect(L.pad);
    bassFilter = ctx.createBiquadFilter(); bassFilter.type = 'lowpass'; bassFilter.frequency.value = 500; bassFilter.Q.value = 3; bassFilter.connect(L.bass);
    // crowd bed: two band-passed noise layers that swell with the action
    crowdGain = gainNode(0, comp); crowdFilter = ctx.createBiquadFilter(); crowdFilter.type = 'bandpass'; crowdFilter.frequency.value = 700; crowdFilter.Q.value = 0.55;
    const cs = ctx.createBufferSource(); cs.buffer = noiseBuf; cs.loop = true; cs.connect(crowdFilter).connect(crowdGain); cs.start();
    crowdLfo = ctx.createOscillator(); crowdLfo.frequency.value = 0.23; const lg = gainNode(160); crowdLfo.connect(lg).connect(crowdFilter.frequency); crowdLfo.start();
    nextStep = ctx.currentTime + 0.15; timer = setInterval(schedule, 40);
  }

  // ---------------------------------------------------------------- sound effects
  // each effect receives its start time, an intensity-ish value v and the destination node
  const FX = {
    throw: (t, c, out) => {
      c = clamp(c, 0, 1);
      voice(t, 0.3, 0.55, 0.012, out, (g) => noise(t, 0.3, g, 'bandpass', 500, 2600 * (0.7 + c), 1.3));
      voice(t, 0.22, 0.16 + c * 0.1, 0.006, out, (g) => { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; lp.connect(g); osc('sawtooth', 320 + c * 400, t, 0.2, lp, 1400 + c * 1500); });
      voice(t, 0.2, 0.5 + c * 0.35, 0.003, out, (g) => osc('sine', 150, t, 0.18, g, 48));
    },
    grab: (t, v, out) => {
      voice(t, 0.06, 0.4, 0.002, out, (g) => noise(t, 0.06, g, 'bandpass', 3200, 0, 2.5));
      voice(t, 0.3, 0.14, 0.003, out, (g) => { osc('sine', 880, t, 0.3, g); osc('sine', 1330, t, 0.3, g); osc('sine', 2430, t, 0.3, g); });
      voice(t, 0.16, 0.45, 0.003, out, (g) => osc('sine', 230, t, 0.15, g, 110));
    },
    boost: (t, v, out) => {
      voice(t, 0.34, 0.42, 0.04, out, (g) => noise(t, 0.34, g, 'bandpass', 300, 3200, 1.1));
      voice(t, 0.3, 0.2, 0.05, out, (g) => { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800; lp.connect(g); osc('sawtooth', 110, t, 0.3, lp, 520); osc('sawtooth', 110, t, 0.3, lp, 524); });
    },
    block: (t, v, out) => {
      voice(t, 0.34, 0.2, 0.02, out, (g) => { osc('sawtooth', 420, t, 0.3, g, 1700, -8); osc('sawtooth', 420, t, 0.3, g, 1700, 8); });
      voice(t, 0.4, 0.14, 0.06, out, (g) => noise(t, 0.4, g, 'highpass', 5200));
    },
    parry: (t, v, out) => {
      voice(t, 0.6, 0.22, 0.002, out, (g) => { osc('sine', 1200, t, 0.6, g); osc('sine', 1810, t, 0.6, g); osc('sine', 2720, t, 0.6, g); osc('sine', 3590, t, 0.4, g); });
      voice(t, 0.14, 0.34, 0.002, out, (g) => noise(t, 0.14, g, 'highpass', 6000));
      voice(t, 0.2, 0.5, 0.003, out, (g) => osc('sine', 200, t, 0.18, g, 70));
    },
    stun: (t, v, out) => { // body slam: sub drop, crack and an electric zap
      voice(t, 0.5, 0.85, 0.004, out, (g) => osc('sine', 120, t, 0.45, g, 32));
      voice(t, 0.2, 0.6, 0.002, out, (g) => noise(t, 0.2, g, 'lowpass', 1400, 200));
      voice(t, 0.3, 0.14, 0.004, out, (g) => { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2; bp.frequency.value = 1400; bp.connect(g); osc('square', 1900, t, 0.28, bp, 180); });
      voice(t, 0.45, 0.07, 0.004, out, (g) => { osc('sine', 2400, t, 0.4, g); osc('sine', 3150, t, 0.4, g); });
    },
    discHit: (t, v, out) => { // the disc smacks someone: sharper, metallic
      voice(t, 0.15, 0.7, 0.002, out, (g) => noise(t, 0.15, g, 'highpass', 2400));
      voice(t, 0.5, 0.2, 0.002, out, (g) => { osc('sine', 660, t, 0.5, g); osc('sine', 1050, t, 0.5, g); osc('sine', 1780, t, 0.4, g); });
      voice(t, 0.5, 0.75, 0.004, out, (g) => osc('sine', 140, t, 0.45, g, 36));
    },
    counter: (t, v, out) => { FX.stun(t, v, out); FX.parry(t + 0.02, v, out); },
    wall: (t, v, out) => { const k = clamp(v / 22, 0.15, 1); voice(t, 0.18, 0.5 * k, 0.003, out, (g) => osc('triangle', 280, t, 0.16, g, 100)); voice(t, 0.07, 0.5 * k, 0.002, out, (g) => noise(t, 0.07, g, 'lowpass', 1800)); },
    thud: (t, v, out) => { const k = clamp(v / 14, 0.2, 1); voice(t, 0.16, 0.35 * k, 0.003, out, (g) => osc('sine', 100, t, 0.14, g, 48)); },
    field: (t, v, out) => { // bzzt off the energy field
      voice(t, 0.26, 0.26, 0.003, out, (g) => { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3600; lp.connect(g); osc('sawtooth', 1100, t, 0.24, lp, 2800); osc('square', 760, t, 0.24, lp, 190); });
      voice(t, 0.22, 0.16, 0.003, out, (g) => noise(t, 0.22, g, 'highpass', 4200));
      voice(t, 0.14, 0.3, 0.003, out, (g) => osc('sine', 180, t, 0.12, g, 80));
    },
    goal: (t, v, out) => {
      voice(t, 1.6, 1.0, 0.005, out, (g) => osc('sine', 95, t, 1.4, g, 28));
      voice(t, 1.3, 0.75, 0.004, out, (g) => noise(t, 1.3, g, 'lowpass', 2800, 180));
      const brass = (t0, notes, dur, peak) => voice(t0, dur, peak, 0.1, out, (g) => {
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.2; lp.frequency.setValueAtTime(500, t0); lp.frequency.exponentialRampToValueAtTime(4200, t0 + 0.28); lp.connect(g);
        for (const m of notes) for (const d of [-7, 7]) osc('sawtooth', mtof(m), t0, dur, lp, 0, d);
      });
      brass(t + 0.0, [57, 64, 69, 73, 76], 1.5, 0.12); brass(t + 0.52, [62, 69, 74, 78], 1.3, 0.11); brass(t + 1.04, [57, 64, 69, 73, 76, 81], 2.4, 0.13);
      voice(t + 0.1, 2.4, 0.4, 0.7, out, (g) => noise(t + 0.1, 2.4, g, 'highpass', 5200));
      voice(t + 0.1, 3.6, 0.55, 0.35, out, (g) => { noise(t + 0.1, 3.6, g, 'bandpass', 520, 0, 0.6); noise(t + 0.1, 3.6, g, 'bandpass', 1500, 0, 0.8); });
    },
  };
  const COOL = { wall: 0.05, thud: 0.07, field: 0.06, grab: 0.05, stun: 0.04, discHit: 0.04, throw: 0.03, boost: 0.05, block: 0.05, parry: 0.05, counter: 0.1, goal: 1.5 };

  // play a named effect at a world position; panned and softened by distance from the human player
  function play(name, x = 0, y = 0, v = 0) {
    if (!ctx || S.muted || !FX[name] || voices > 26) return;
    const t = ctx.currentTime;
    if (lastPlay[name] && t - lastPlay[name] < (COOL[name] || 0.03)) return; lastPlay[name] = t;
    const dx = x - st.lx, dy = y - st.ly, d = Math.hypot(dx, dy), big = name === 'goal';
    const vol = big ? 1 : 0.3 + 0.7 / (1 + (d / 18) ** 2), pan = big ? 0 : clamp(dx / 16, -1, 1) * 0.85;
    const g = gainNode(vol), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (p) { p.pan.value = pan; g.connect(p); p.connect(sfxBus); p.connect(sfxSend); } else { g.connect(sfxBus); g.connect(sfxSend); }
    voices++; setTimeout(() => { voices--; }, name === 'goal' ? 4200 : 900);
    FX[name](t + 0.005, v, g);
    if (name === 'goal') { st.heat = 1.4; st.duck = 1; }
    else if (name === 'stun' || name === 'discHit' || name === 'counter') st.heat = Math.min(1.2, st.heat + 0.22);
    else if (name === 'parry') st.heat = Math.min(1.2, st.heat + 0.12);
  }

  // ---------------------------------------------------------------- music
  const kick = (t, k) => { const o = ctx.createGain(); o.connect(L.kick); env(o, t, 0.002, 0.95 * k, 0.28); osc('sine', 165, t, 0.12, o, 42); const c = gainNode(0, L.kick); env(c, t, 0.001, 0.25 * k, 0.02); noise(t, 0.02, c, 'highpass', 3000); };
  const snare = (t, k) => { const o = gainNode(0, L.snare); env(o, t, 0.002, 0.5 * k, 0.2); noise(t, 0.2, o, 'bandpass', 1900, 0, 0.8); const b = gainNode(0, L.snare); env(b, t, 0.002, 0.3 * k, 0.14); osc('triangle', 190, t, 0.12, b, 120); };
  const hat = (t, k, open) => { const o = gainNode(0, L.hat); env(o, t, 0.001, 0.22 * k, open ? 0.22 : 0.045); noise(t, open ? 0.22 : 0.05, o, 'highpass', 8200); };
  const timpani = (t, k) => { const o = gainNode(0, L.kick); env(o, t, 0.004, 0.7 * k, 0.9); osc('sine', 62, t, 0.8, o, 46); osc('triangle', 124, t, 0.4, o, 92); };
  const padChord = (t, c, dur) => {
    for (const oct of [-12, 0]) for (const iv of c.q) {
      const m = c.r + oct + iv, g = gainNode(0, padFilter), e = dur;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.1, t + 1.3); g.gain.setValueAtTime(0.1, t + e - 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + e + 0.7);
      for (const d of [-9, 0, 9]) osc('sawtooth', mtof(m), t, e + 0.7, g, 0, d);
    }
  };
  const bassNote = (t, c, m, dur) => {
    const g = gainNode(0, bassFilter); env(g, t, 0.006, 0.5, dur); osc('sawtooth', mtof(m), t, dur, g); osc('sine', mtof(m), t, dur, g);
  };
  const arpNote = (t, m) => {
    const g = gainNode(0, L.arp); env(g, t, 0.003, 0.13, 0.17); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 4; lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(500, t + 0.16); lp.connect(g); g.connect(delayIn);
    osc('sawtooth', mtof(m), t, 0.18, lp); osc('square', mtof(m) * 1.003, t, 0.18, lp);
  };
  const leadNote = (t, m, len) => {
    const dur = len * STEP, g = gainNode(0, L.lead); env(g, t, 0.05, 0.2, dur); g.connect(delayIn);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400; lp.Q.value = 1.4; lp.connect(g);
    const vib = ctx.createOscillator(); vib.frequency.value = 5.2; const vg = gainNode(14); vib.connect(vg); vib.start(t); vib.stop(t + dur + 0.2);
    for (const d of [-8, 8]) { const o = osc('sawtooth', mtof(m), t, dur, lp, 0, d); vg.connect(o.detune); }
    osc('square', mtof(m - 12), t, dur, lp);
  };

  function schedule() {
    if (!ctx || S.muted) { if (ctx) nextStep = Math.max(nextStep, ctx.currentTime); return; }
    const I = st.intensity;
    while (nextStep < ctx.currentTime + 0.2) {
      const t = nextStep, n = stepN, bar = Math.floor(n / 16) % 8, s = n % 16, c = CHORDS[Math.floor(bar / 2)], s32 = n % 32;
      if (s32 === 0) padChord(t, c, STEP * 32);
      // bass: driving eighths, lifting an octave on the off-beats at high intensity
      if (L.bass.gain.value > 0.02 && s % 2 === 0) { let m = c.r - 24; if (m < 31) m += 12; if (s === 6 || s === 14) m += c.q[2]; else if (s === 10 && I > 0.6) m += 12; bassNote(t, c, m, STEP * 1.8); }
      if (L.kick.gain.value > 0.02) { if (s === 0 || s === 8 || (I > 0.62 && (s === 4 || s === 12)) || (I > 0.85 && s === 14)) kick(t, s === 0 ? 1 : 0.85); if (s === 0 && bar % 2 === 0 && I > 0.55) timpani(t, 0.8); }
      if (L.snare.gain.value > 0.02 && (s === 4 || s === 12)) snare(t, 1);
      if (L.hat.gain.value > 0.02) { if (s % 2 === 0) hat(t, s % 4 === 2 ? 1 : 0.6, s === 14 && I > 0.6); else if (I > 0.7) hat(t, 0.35, false); }
      if (L.arp.gain.value > 0.02) { const tones = TONES(c), idx = [0, 1, 2, 3, 2, 1, 4, 3][s % 8]; arpNote(t, c.r + 12 + tones[idx % tones.length] + (s >= 8 ? 12 : 0)); }
      if (L.lead.gain.value > 0.02) for (const [ls, ti, len] of LEAD) if (ls === s32) leadNote(t, c.r + 24 + TONES(c)[ti], len);
      nextStep += STEP; stepN++;
    }
  }

  // ---------------------------------------------------------------- per-frame update
  // s: { discX, discY, discSpeed, hx, hy, play (round live), mode }
  function update(dt, s) {
    if (!ctx) return;
    st.lx = s.hx || 0; st.ly = s.hy || 0;
    st.heat = Math.max(0, st.heat - dt * (st.heat > 1 ? 0.25 : 0.08)); st.duck = Math.max(0, st.duck - dt * 0.5);
    const prox = smooth(22, 36, Math.abs(s.discY || 0)), sp = clamp((s.discSpeed || 0) / 28, 0, 1);
    const target = clamp((s.play ? 0.27 : 0.3) + prox * 0.4 + sp * 0.18 + st.heat * 0.45, 0, 1);
    st.intensity += (target - st.intensity) * (1 - Math.exp(-dt * 1.6));
    const t = ctx.currentTime, I = st.intensity;
    if (t - lastLayerSet > 0.2) {
      lastLayerSet = t; const k = 0.9;
      L.pad.gain.setTargetAtTime(0.5 + I * 0.35, t, k); padFilter.frequency.setTargetAtTime(450 + I * 2600, t, 0.6);
      L.bass.gain.setTargetAtTime(smooth(0.18, 0.34, I) * 0.9, t, k); bassFilter.frequency.setTargetAtTime(300 + I * 900, t, 0.5);
      L.kick.gain.setTargetAtTime(smooth(0.3, 0.46, I) * 0.9, t, k); L.hat.gain.setTargetAtTime(smooth(0.38, 0.55, I) * 0.8, t, k);
      L.snare.gain.setTargetAtTime(smooth(0.48, 0.64, I) * 0.8, t, k); L.arp.gain.setTargetAtTime(smooth(0.42, 0.6, I) * 0.8, t, k);
      L.lead.gain.setTargetAtTime(smooth(0.72, 0.86, I) * 0.75, t, k);
      musBus.gain.setTargetAtTime(S.muted ? 0 : 0.5 * (1 - 0.7 * smooth(0, 0.7, st.duck)), t, 0.12);
      crowdGain.gain.setTargetAtTime(S.muted ? 0 : 0.03 + 0.16 * I * I + (st.duck > 0.2 ? 0.0 : 0), t, 0.4);
      crowdFilter.frequency.setTargetAtTime(520 + I * 700, t, 0.5);
    }
  }

  function setMuted(m) { S.muted = m; try { localStorage.setItem('ll-mute', m ? '1' : '0'); } catch { /* ignore */ } if (ctx) master.gain.setTargetAtTime(m ? 0 : S.vol, ctx.currentTime, 0.05); }
  // peak and RMS of what is actually leaving the speakers (diagnostics)
  function level() { if (!meter) return { peak: 0, rms: 0 }; const d = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(d); let pk = 0, sq = 0; for (const v of d) { pk = Math.max(pk, Math.abs(v)); sq += v * v; } return { peak: pk, rms: Math.sqrt(sq / d.length) }; }
  return { unlock, play, update, setMuted, level, get muted() { return S.muted; }, get ready() { return !!ctx; }, get intensity() { return st.intensity; }, get ctx() { return ctx; }, get layers() { return L; } };
}
