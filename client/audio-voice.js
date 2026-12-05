// Shared Web Audio plumbing: noise/impulse generators and a self-cleaning Voice (osc/noise layers with envelopes).
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const rnd = (a, b) => a + Math.random() * (b - a);
export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Looping noise buffers. Pink is warm (crowd, whooshes); white is bright (hats, crackle).
export function noiseBuffer(ctx, sec, pink) {
  const sr = ctx.sampleRate, xf = Math.floor(sr * 0.05), len = Math.floor(sr * sec);
  const raw = new Float32Array(len + xf);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, peak = 0;
  for (let i = 0; i < raw.length; i++) {
    const w = Math.random() * 2 - 1;
    if (pink) {
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      raw[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926;
    } else raw[i] = w;
    peak = Math.max(peak, Math.abs(raw[i]));
  }
  const buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0), k = (pink ? 0.9 : 0.8) / peak;
  for (let i = 0; i < len; i++) d[i] = raw[i] * k;
  // equal-power crossfade of the tail into the head so loops are seamless
  for (let i = 0; i < xf; i++) { const p = (i / xf) * Math.PI / 2; d[i] = d[i] * Math.sin(p) + raw[len + i] * k * Math.cos(p); }
  return buf;
}

// Stereo exponential-decay impulse response that darkens as it decays: a big hall / arena tail.
export function reverbIR(ctx, sec = 2.6, pre = 0.018) {
  const sr = ctx.sampleRate, len = Math.floor(sr * sec), b = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr; if (t < pre) continue;
      const ramp = Math.min(1, (t - pre) / 0.035), env = Math.pow(1 - i / len, 2.8) * ramp;
      lp += (0.6 - 0.5 * Math.sqrt(t / sec)) * ((Math.random() * 2 - 1) - lp);
      d[i] = lp * env * 1.6;
    }
  }
  return b;
}

// Unity below the knee, smooth saturation toward 0.97: a last-resort guard so nothing can ever clip.
export function softClipCurve() {
  const n = 2048, c = new Float32Array(n), a = 0.62, m = 0.97;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1, ax = Math.abs(x);
    c[i] = ax <= a ? x : Math.sign(x) * (a + (m - a) * Math.tanh((ax - a) / (m - a)));
  }
  return c;
}

export function crushCurve(levels = 12) {
  const n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.round(x * levels) / levels; }
  return c;
}

export function env(g, at, a, hold, dur, vol) {
  const p = g.gain;
  p.setValueAtTime(0, at); p.linearRampToValueAtTime(vol, at + a);
  if (hold > 0) p.setValueAtTime(vol, at + a + hold);
  p.exponentialRampToValueAtTime(0.001, at + a + hold + dur); p.setValueAtTime(0, at + a + hold + dur + 0.005);
}

export class Voice {
  // o: { when, vol, pan -1..1, wet (reverb send), bus 'sfx' | 'crowd' | 'music' }
  constructor(a, o = {}) {
    const ctx = this.ctx = a.ctx; this.a = a; this.t0 = ctx.currentTime + (o.when || 0);
    this.srcs = []; this.nodes = []; this.freed = false;
    const out = this.out = ctx.createGain(); out.gain.value = o.vol ?? 1; this.nodes.push(out);
    let tail = out;
    if (o.pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(o.pan, -1, 1); out.connect(p); tail = p; this.nodes.push(p); }
    const bus = a.bus(o.bus || 'sfx'); tail.connect(bus.dry);
    const wet = o.wet ?? 0.15;
    if (wet > 0) { const w = ctx.createGain(); w.gain.value = wet; tail.connect(w); w.connect(bus.wet); this.nodes.push(w); }
    this.gen = a.gen | 0; this.born = performance.now(); this.persistent = false; this.id = a.vseq = (a.vseq | 0) + 1; (a.live || (a.live = new Set())).add(this); a.voices++;
  }

  add(n) { this.nodes.push(n); return n; }

  start(src, at, end) { src.start(at); src.stop(end); this.srcs.push(src); this.nodes.push(src); return src; }

  filter(type, f0, f1, q, at, dur) {
    const f = this.ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, at);
    if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + dur);
    return this.add(f);
  }

  // o: at, dur, a (attack), hold, vol, glide, det, lin, lp [f0,f1,q], hp [f0,f1], dest
  osc(type, f0, f1, o = {}) {
    const ctx = this.ctx, at = this.t0 + (o.at || 0), dur = o.dur ?? 0.2, a = o.a ?? 0.004, hold = o.hold || 0;
    const os = ctx.createOscillator(); os.type = type; os.frequency.setValueAtTime(f0, at);
    if (f1 && f1 !== f0) os.frequency[o.lin ? 'linearRampToValueAtTime' : 'exponentialRampToValueAtTime'](Math.max(10, f1), at + (o.glide ?? (a + hold + dur)));
    if (o.det) os.detune.value = o.det;
    const g = this.add(ctx.createGain()); env(g, at, a, hold, dur, o.vol ?? 0.3);
    let n = os;
    if (o.lp) n = n.connect(this.filter('lowpass', o.lp[0], o.lp[1], o.lp[2] ?? 0.7, at, a + hold + dur));
    if (o.hp) n = n.connect(this.filter('highpass', o.hp[0], o.hp[1], 0.7, at, a + hold + dur));
    n.connect(g); g.connect(o.dest || this.out);
    this.start(os, at, at + a + hold + dur + 0.03);
    return { o: os, g };
  }

  noise(type, f0, f1, q, o = {}) {
    const ctx = this.ctx, at = this.t0 + (o.at || 0), dur = o.dur ?? 0.2, a = o.a ?? 0.006, hold = o.hold || 0, total = a + hold + dur;
    const s = ctx.createBufferSource(), buf = o.white ? this.a.whiteBuf : this.a.pinkBuf; s.buffer = buf; s.playbackRate.value = o.rate || 1;
    const need = (total + 0.05) * (o.rate || 1);
    s.loop = need > buf.duration - 0.1; const off = s.loop ? rnd(0, buf.duration) : rnd(0, buf.duration - need - 0.05);
    const f = this.filter(type, f0, f1, q, at, o.glide ?? total), g = this.add(ctx.createGain()); env(g, at, a, hold, dur, o.vol ?? 0.3);
    s.connect(f); f.connect(g); g.connect(o.dest || this.out);
    s.start(at, off); s.stop(at + total + 0.03); this.srcs.push(s); this.nodes.push(s);
    return { s, f, g };
  }

  // low-frequency modulator driving an AudioParam
  lfo(freq, depth, param, at, dur, type = 'sine') {
    const o = this.ctx.createOscillator(), g = this.add(this.ctx.createGain()); o.type = type; o.frequency.value = freq; g.gain.value = depth;
    o.connect(g); g.connect(param); this.start(o, this.t0 + at, this.t0 + at + dur); return o;
  }

  go() {
    let live = this.srcs.length;
    if (!live) return this.free();
    for (const s of this.srcs) s.onended = () => { if (--live === 0) this.free(); };
  }

  free() {
    if (this.freed) return; this.freed = true;
    for (const n of this.nodes) { try { n.disconnect(); } catch { /* already gone */ } }
    if (this.a.gen === this.gen) { this.a.voices = Math.max(0, this.a.voices - 1); this.a.live?.delete(this); }
  }
}
