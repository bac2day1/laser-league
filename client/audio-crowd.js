// Granular stadium crowd. No noise bed: hundreds of individually randomized short voices (claps, shouts, whoops, whistles,
// horns, stomps, babble) are scheduled in rate-controlled streams and played from grain buffers synthesized once at init.
// Event reactions raise per-side "channels" that swell fast and decay slowly, so the room ebbs and flows with the action.
import { rnd } from './audio-voice.js';

const TAU = Math.PI * 2;
const GAIN = 0.22; // overall voice level so a full stadium stays below SFX peaks
const VOW = { a: [800, 1150, 2900], o: [450, 800, 2830], e: [400, 1700, 2600], i: [270, 2140, 2950], u: [325, 700, 2700], ae: [660, 1720, 2410] };
const FG = [1, 0.55, 0.3];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// --- grain synthesis (plain sample loops: cheap, runs once) -----------------------------------
const bpCoef = (f, q, sr) => { const w = TAU * f / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al; return [al / a0, 0, -al / a0, -2 * Math.cos(w) / a0, (1 - al) / a0]; };
const newState = () => ({ x1: 0, x2: 0, y1: 0, y2: 0 });
const run = (s, c, x) => { const y = c[0] * x + c[2] * s.x2 - c[3] * s.y1 - c[4] * s.y2; s.x2 = s.x1; s.x1 = x; s.y2 = s.y1; s.y1 = y; return y; };

function finish(out, sr, fin = 0.003, fout = 0.008) {
  let pk = 1e-9; for (let i = 0; i < out.length; i++) pk = Math.max(pk, Math.abs(out[i]));
  const k = 0.9 / pk, a = Math.floor(fin * sr), b = Math.floor(fout * sr);
  for (let i = 0; i < out.length; i++) { let g = k; if (i < a) g *= i / a; if (out.length - i < b) g *= (out.length - i) / b; out[i] *= g; }
  return out;
}

// One "person": jittery sawtooth glottal source through three gliding formant filters, with vibrato and breath.
function voiceGrain(sr, o) {
  const n = Math.floor(sr * o.dur), out = new Float32Array(n), st = [newState(), newState(), newState()], Q = [8, 9, 10];
  const sh = o.female ? 1.16 : 1, att = Math.min(o.att, o.dur * 0.6), rel = Math.min(o.rel ?? 0.06, o.dur * 0.4), vib = rnd(4.8, 6), syl = o.syl || 0, ph0 = rnd(0, 6);
  let ph = Math.random(), jit = 0; const c = [null, null, null];
  for (let i = 0; i < n; i++) {
    const t = i / n, ts = i / sr;
    if (i % 32 === 0) for (let k = 0; k < 3; k++) c[k] = bpCoef((o.v0[k] + (o.v1[k] - o.v0[k]) * t) * sh, Q[k], sr);
    jit += (Math.random() - 0.5) * 0.0006; jit *= 0.998;
    ph += (o.f0 * Math.pow(o.f1 / o.f0, t) * (1 + 0.012 * Math.sin(TAU * vib * ts) + jit)) / sr; if (ph >= 1) ph -= 1;
    const x = (2 * ph - 1) * (1 - o.breath) + (Math.random() * 2 - 1) * o.breath * 1.5;
    let y = 0; for (let k = 0; k < 3; k++) y += FG[k] * run(st[k], c[k], x);
    let e = ts < att ? Math.sin((ts / att) * Math.PI / 2) : 1; const left = o.dur - ts; if (left < rel) e *= left / rel; else if (o.decay) e *= 1 - o.decay * ((ts - att) / o.dur);
    if (syl) e *= 0.35 + 0.65 * Math.pow(Math.sin(Math.PI * syl * t + ph0) ** 2, 0.8);
    out[i] = y * e;
  }
  return finish(out, sr);
}

function clapGrain(sr) {
  const n = Math.floor(sr * 0.1), out = new Float32Array(n), s = newState(), cf = bpCoef(rnd(1500, 3000), rnd(0.9, 1.7), sr), tau = rnd(0.005, 0.016) * sr;
  const flam = Math.random() < 0.3 ? Math.floor(rnd(0.004, 0.009) * sr) : 0;
  for (let i = 0; i < n; i++) { const x = run(s, cf, Math.random() * 2 - 1); out[i] = x * Math.exp(-i / tau) + (flam && i > flam ? 0.6 * x * Math.exp(-(i - flam) / tau) : 0); }
  return finish(out, sr, 0.0005, 0.01);
}

function stompGrain(sr) {
  const n = Math.floor(sr * 0.32), out = new Float32Array(n), f0 = rnd(65, 95); let lp = 0, ph = 0;
  for (let i = 0; i < n; i++) { const t = i / sr; ph += (f0 * (0.5 + 0.5 * Math.exp(-t / 0.05))) / sr; lp += 0.06 * ((Math.random() * 2 - 1) - lp); out[i] = Math.sin(TAU * ph) * Math.exp(-t / 0.07) + 1.6 * lp * Math.exp(-t / 0.025); }
  return finish(out, sr, 0.001, 0.03);
}

function whistleGrain(sr) {
  const dur = rnd(0.3, 0.9), n = Math.floor(sr * dur), out = new Float32Array(n), f0 = rnd(2300, 3500), glide = rnd(0.85, 1.3), vib = rnd(5, 7); let ph = 0, lp = 0;
  for (let i = 0; i < n; i++) { const t = i / n, ts = i / sr; ph += (f0 * Math.pow(glide, t) * (1 + 0.015 * Math.sin(TAU * vib * ts))) / sr; lp += 0.4 * ((Math.random() * 2 - 1) - lp); out[i] = (Math.sin(TAU * ph) + 0.12 * Math.sin(2 * TAU * ph) + 0.05 * lp) * Math.min(1, ts / 0.04); }
  return finish(out, sr, 0.01, 0.08);
}

function hornGrain(sr) {
  const dur = rnd(1, 1.6), n = Math.floor(sr * dur), out = new Float32Array(n), f = pick([233, 233, 466]); let p1 = 0, p2 = 0, l1 = 0, l2 = 0;
  for (let i = 0; i < n; i++) {
    const ts = i / sr; p1 = (p1 + f / sr) % 1; p2 = (p2 + (f * 1.004) / sr) % 1;
    const x = (2 * p1 - 1) + (2 * p2 - 1) + 0.6 * (p1 < 0.3 ? 1 : -1); l1 += 0.28 * (x - l1); l2 += 0.28 * (l1 - l2);
    out[i] = l2 * (1 + 0.15 * Math.sin(TAU * 31 * ts)) * Math.min(1, ts / 0.07);
  }
  return finish(out, sr, 0.005, 0.15);
}

// sharp in-breath: noise through a rising bandpass, swelling
function breathGrain(sr) {
  const dur = rnd(0.22, 0.38), n = Math.floor(sr * dur), out = new Float32Array(n), s = newState(); let c = null;
  const a = rnd(600, 900), b = rnd(2000, 2800);
  for (let i = 0; i < n; i++) { const t = i / n; if (i % 32 === 0) c = bpCoef(a * Math.pow(b / a, t), 1.4, sr); out[i] = run(s, c, Math.random() * 2 - 1) * Math.pow(t, 1.4) * (t > 0.85 ? (1 - t) / 0.15 : 1); }
  return finish(out, sr, 0.01, 0.02);
}

function makeBuf(ctx, data) { const b = ctx.createBuffer(1, data.length, ctx.sampleRate); b.copyToChannel(data, 0); return b; }

function makePools(ctx) {
  const sr = ctx.sampleRate, P = {};
  const person = (female) => (female ? rnd(200, 270) : rnd(110, 150));
  const make = (name, count, gen) => { P[name] = []; for (let i = 0; i < count; i++) P[name].push(makeBuf(ctx, gen(i % 2 === 1))); };
  make('hey', 18, (f) => voiceGrain(sr, { dur: rnd(0.15, 0.3), f0: person(f) * 1.4, f1: person(f) * 1.1, v0: VOW.ae, v1: VOW.i, att: 0.02, breath: 0.1, female: f, rel: 0.05 }));
  make('oh', 18, (f) => { const p = person(f) * 1.3; return voiceGrain(sr, { dur: rnd(0.2, 0.42), f0: p, f1: p * rnd(0.88, 1), v0: VOW.o, v1: VOW.o, att: 0.03, breath: 0.07, female: f }); });
  make('ahh', 14, (f) => { const p = person(f) * 1.3; return voiceGrain(sr, { dur: rnd(0.3, 0.6), f0: p, f1: p * rnd(0.9, 1.25), v0: VOW.a, v1: pick([VOW.a, VOW.o, VOW.e]), att: 0.05, breath: 0.08, female: f, decay: 0.4 }); });
  make('whoo', 14, (f) => { const p = person(f) * 1.2; return voiceGrain(sr, { dur: rnd(0.35, 0.65), f0: p, f1: p * rnd(1.25, 1.6), v0: VOW.u, v1: VOW.o, att: 0.08, breath: 0.06, female: f, rel: 0.12 }); });
  make('ooh', 12, (f) => { const p = person(f) * 1.25; return voiceGrain(sr, { dur: rnd(0.55, 0.95), f0: p * 1.08, f1: p * 0.86, v0: VOW.u, v1: VOW.o, att: rnd(0.16, 0.24), breath: 0.09, female: f, rel: 0.2 }); });
  make('aww', 12, (f) => { const p = person(f) * 1.1; return voiceGrain(sr, { dur: rnd(0.6, 1.0), f0: p * 1.05, f1: p * 0.72, v0: VOW.a, v1: VOW.o, att: 0.07, breath: 0.08, female: f, rel: 0.25, decay: 0.3 }); });
  make('babble', 30, (f) => { const p = person(f); return voiceGrain(sr, { dur: rnd(0.25, 0.55), f0: p, f1: p * rnd(0.85, 1.2), v0: pick(Object.values(VOW)), v1: pick(Object.values(VOW)), att: 0.04, breath: 0.12, female: f, syl: pick([2, 3, 4]), rel: 0.08 }); });
  make('clap', 28, () => clapGrain(sr)); make('stomp', 6, () => stompGrain(sr)); make('whistle', 8, () => whistleGrain(sr));
  make('horn', 3, () => hornGrain(sr)); make('breath', 8, () => breathGrain(sr));
  return P;
}

const chan = () => ({ v: 0, g: 0, rise: 1.5, tau: 4, hold: false });
const kick = (c, amt, rise, tau) => { c.g = Math.min(1.2, Math.max(c.g, amt) + amt * 0.25); c.rise = rise; c.tau = tau; c.hold = false; };
const poisson = (l) => { if (l <= 0) return 0; let n = -1, p = 1; const L = Math.exp(-Math.min(l, 30)); do { n++; p *= Math.random(); } while (p > L); return n; };

export class Crowd {
  constructor(a, live = true) {
    this.a = a; this.e = 0.3; this.el = 0.3; this.live = 0; this.cursor = 0; this.lastExt = -9; this.gridT = 0; this.gs = 0; this.sp = 0.125; this.lastChant = -99; this.wv = [1, 1]; this.wf = [1, 1]; this.real = false; this.bed = null; this.drift = 0;
    this.ch = { cheer: [chan(), chan()], clap: [chan(), chan()], groan: [chan(), chan()] }; this.tense = chan(); this.explicit = {}; this.timer = null; this.set = new Set(); this.nodes = [];
    this.pools = null; if (!live) return;
    const ctx = a.ctx, mix = this.mix = ctx.createGain(); mix.gain.value = 1; mix.connect(a.crowdBus);
    const wet = ctx.createGain(); wet.gain.value = 0.3; mix.connect(wet); wet.connect(a.crowdRev); this.nodes.push(mix, wet);
    this.lanes = Array.from({ length: 11 }, (_, i) => {
      if (!ctx.createStereoPanner) return mix;
      const p = ctx.createStereoPanner(); p.pan.value = (i / 10) * 2 - 1; p.connect(mix); this.nodes.push(p); return p;
    });
    this.pools = makePools(ctx);
    this.cursor = ctx.currentTime + 0.05; this.gridT = this.cursor;
    if (!a.offline) this.timer = setInterval(() => { try { if (a.ready()) this.schedule(ctx.currentTime + 0.2); } catch (e) { a.warnOnce?.('crowd', e); } }, 40);
  }

  setExcite(e) { this.e = clamp(e, 0, 1); }

  dispose() {
    clearInterval(this.timer); this.timer = null;
    for (const s of this.srcs || []) { try { s.stop(); } catch { /* ignore */ } }
    for (const n of this.nodes) { try { n.disconnect(); } catch { /* gone */ } }
    this.nodes = []; this.pools = null;
  }

  track(s, nodes) {
    const e = { nodes, t: performance.now() }; this.set.add(e); this.live = this.set.size;
    s.onended = () => { for (const n of nodes) { try { n.disconnect(); } catch { /* gone */ } } this.set.delete(e); this.live = this.set.size; };
  }
  sweep() { const now = performance.now(); for (const e of this.set) if (now - e.t > 25000) { for (const n of e.nodes) { try { n.disconnect(); } catch { /* gone */ } } this.set.delete(e); } this.live = this.set.size; }

  // --- voice playback ----------------------------------------------------------------------
  play(buf, t, gain, pan, rate = 1) {
    if (this.live > 110) return;
    const ctx = this.a.ctx, s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buf; s.playbackRate.value = rate; g.gain.value = gain * GAIN; s.connect(g); g.connect(this.lanes[Math.round((clamp(pan, -1, 1) + 1) * 5)]);
    s.start(Math.max(t, ctx.currentTime)); this.track(s, [s, g]);
  }

  // pan for a supporter on `side` (0 left, 1 right, -1 anywhere)
  panFor(side) { return side < 0 ? rnd(-1, 1) : (side ? 1 : -1) * rnd(0.05, 0.95); }

  // --- scheduling --------------------------------------------------------------------------
  schedule(until) {
    if (!this.pools) return;
    const now = this.a.ctx.currentTime;
    if (this.cursor < now) { this.cursor = now + 0.02; this.gridT = Math.max(this.gridT, this.cursor); }
    while (this.cursor < until) {
      const t0 = this.cursor, dt = Math.min(0.06, until - t0); this.cursor += dt;
      this.advance(dt); this.emit(t0, dt);
      if (now - this.lastExt > 0.5) while (this.gridT < this.cursor) { this.step(this.gridT, this.gs % 16, Math.floor(this.gs / 16), this.sp); this.gridT += this.sp; this.gs++; }
      else this.gridT = this.cursor;
    }
  }

  advance(dt) {
    const up = this.e > this.el;
    this.el += (this.e - this.el) * (1 - Math.exp(-dt / (up ? 0.7 : 4)));
    const upd = (c) => { if (!c.hold) c.g *= Math.exp(-dt / c.tau); c.v = c.v < c.g ? Math.min(c.g, c.v + c.rise * dt) : c.g; };
    for (const k of ['cheer', 'clap', 'groan']) for (const c of this.ch[k]) upd(c);
    upd(this.tense);
    if (this.real) this.updateBed(dt);
    // slow irregular swells and lulls, independent per side (Ornstein-Uhlenbeck around 1)
    for (let i = 0; i < 2; i++) this.wv[i] = clamp(this.wv[i] - (this.wv[i] - 1) * dt / 0.9 + (Math.random() + Math.random() + Math.random() - 1.5) * 1.7 * Math.sqrt(dt), 0.25, 1.8);
    for (let i = 0; i < 2; i++) this.wf[i] = clamp(this.wf[i] - (this.wf[i] - 1) * dt / 0.22 + (Math.random() + Math.random() + Math.random() - 1.5) * 1.6 * Math.sqrt(dt), 0.2, 2);
  }

  emit(t0, dt) {
    if (this.real) return this.emitReal(t0, dt);
    const P = this.pools, el = this.el, bs = Math.pow(clamp((el - 0.2) / 0.8), 1.1) * 0.6, bc = Math.pow(clamp((el - 0.4) / 0.6), 1.4) * 0.5, tv = this.tense.v;
    let act = tv * 0.6;
    for (let i = 0; i < 2; i++) {
      const w = this.wv[i] * this.wf[i], cheer = this.ch.cheer[i].v, clap = this.ch.clap[i].v, groan = this.ch.groan[i].v;
      const ls = clamp(bs + cheer + tv * 0.15), lc = clamp(bc + clap + cheer * 0.5), lg = clamp(groan); act = Math.max(act, ls, lc, lg);
      const at = () => t0 + Math.random() * dt;
      // voices arrive in small clusters (a few people reacting together) so the texture is bursty, not smooth
      for (let n = poisson(8 * Math.pow(ls, 1.2) * w * dt); n > 0; n--) {
        const t = at(), m = 1 + Math.floor(Math.random() * 6), r = Math.random(), name = r < 0.3 ? 'hey' : r < 0.55 ? 'oh' : r < 0.77 ? 'ahh' : ls > 0.4 ? 'whoo' : 'oh';
        for (let k = 0; k < m; k++) this.play(pick(P[name]), t + Math.random() * 0.15, (0.1 + 0.42 * Math.pow(ls, 0.8)) * rnd(0.5, 1), this.panFor(i), rnd(0.92, 1.1) * (1 + 0.1 * ls));
      }
      for (let n = poisson(7 * Math.pow(lc, 1.3) * w * w * dt); n > 0; n--) { const t = at(), m = 2 + Math.floor(Math.random() * 7); for (let k = 0; k < m; k++) this.play(pick(P.clap), t + Math.random() * 0.12, (0.05 + 0.2 * lc) * rnd(0.4, 1), this.panFor(i), rnd(0.88, 1.12)); }
      for (let n = poisson(1.6 * Math.pow(ls, 2.2) * dt); n > 0; n--) this.play(pick(P.whistle), at(), rnd(0.03, 0.07) * (0.5 + ls), this.panFor(i), rnd(0.95, 1.05));
      if (ls > 0.8) for (let n = poisson(0.05 * (ls - 0.7) / 0.3 * dt); n > 0; n--) this.play(pick(P.horn), at(), 0.12, this.panFor(i), 1);
      for (let n = poisson(14 * Math.pow(lg, 1.1) * dt); n > 0; n--) this.play(pick(P.aww), at(), (0.1 + 0.3 * lg) * rnd(0.5, 1), this.panFor(i), rnd(0.92, 1.08));
    }
    // quiet crowd babble: many overlapping voices whose density follows the action (never a continuous loop)
    for (let n = poisson((5 + 40 * Math.pow(el, 1.1) + 25 * act) * dt); n > 0; n--) {
      if (this.live > 70) break;
      this.play(pick(P.babble), t0 + Math.random() * dt, (0.045 + 0.1 * el + 0.1 * act) * rnd(0.4, 1.2), rnd(-1, 1), rnd(0.85, 1.15));
    }
  }

  // 16th-note grid: rhythmic claps, stomps and chants. Driven by the music clock when it runs, otherwise by our own (120 bpm).
  onStep(step, t, s, sb, sp) { this.lastExt = this.a.ctx.currentTime; this.sp = sp; if (this.pools) this.step(t, s, sb, sp); }

  group(name, t, n, gain, spread, side = -1, rate = 1) {
    for (let k = 0; k < n; k++) this.play(pick(this.pools[name]), t + Math.pow(Math.random(), 1.4) * spread, gain * rnd(0.5, 1), this.panFor(side < 0 ? (k & 1) : side), rate * rnd(0.92, 1.08));
  }

  step(t, s, sb, sp) {
    if (this.real) return this.stepReal(t, s, sb, sp);
    const el = this.el, tv = this.tense.v, cl = (this.ch.clap[0].v + this.ch.clap[1].v) / 2 + (this.ch.cheer[0].v + this.ch.cheer[1].v) / 4, L = Math.max(clamp((el - 0.45) / 0.55), cl);
    if ((s === 4 || s === 12) && L > 0.12) this.group('clap', t, 4 + Math.round(26 * L), 0.06 + 0.14 * L, 0.05);
    if (el >= 0.8 && (s === 0 || s === 2 || s === 8 || s === 10)) this.group('stomp', t, 2 + Math.round(2 * el), 0.2, 0.03);
    if (tv > 0.05) {
      if (s % 4 === 0) this.group('stomp', t, 1 + Math.round(3 * tv), 0.2, 0.025);
      if (s % 4 === 2 && tv > 0.25) this.group('clap', t, 3 + Math.round(12 * tv), 0.08 + 0.15 * tv, 0.03);
      if (tv > 0.7 && s % 2 === 1) this.group('clap', t, 4, 0.1, 0.02);
    }
    if (el > 0.7 && s === 0 && sb % 4 === 1 && t - this.lastChant > 8 && Math.random() < 0.55) this.chant(t, sp);
  }

  // rhythmic 2-3 syllable fan chant ("oh-oh-oh" / "de-fence") locked to the beat
  chant(t, sp) {
    this.lastChant = t; const hits = Math.random() < 0.5 ? [[0, 'oh'], [4, 'oh'], [8, 'oh']] : [[0, 'hey'], [2, 'hey'], [4, 'ahh']], el = this.el;
    for (const [pos, name] of hits) this.group(name, t + pos * sp, 6 + Math.round(18 * el), 0.12 + 0.22 * el, 0.03);
  }

  // --- real recordings (crowd_* samples): a distant all-around bed plus one-shots --------------------------------
  // Four decorrelated copies of the stereo bed sit left / right / front / back, darkened and delayed like distance.
  enableReal() {
    const a = this.a, ctx = a.ctx, buf = a.samples?.crowd_bed; if (this.real || !buf || !this.pools) return;
    const bus = this.bedBus = ctx.createGain(); bus.gain.value = 0; bus.connect(this.mix); const wet = ctx.createGain(); wet.gain.value = 0.5; bus.connect(wet); wet.connect(a.crowdRev); this.nodes.push(bus, wet);
    this.bedLp = [];
    for (const c of [{ pan: -0.9, lp: 4600, dl: 0.011, g: 0.5 }, { pan: 0.9, lp: 4800, dl: 0.029, g: 0.5 }, { pan: -0.25, lp: 5200, dl: 0, g: 0.32 }, { pan: 0.3, lp: 3000, dl: 0.058, g: 0.3 }]) {
      const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), d = ctx.createDelay(0.2), g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      s.buffer = buf; s.loop = true; s.playbackRate.value = rnd(0.985, 1.015); lp.type = 'lowpass'; lp.frequency.value = c.lp; lp.Q.value = 0.5; d.delayTime.value = c.dl; g.gain.value = c.g;
      s.connect(lp); lp.connect(d); d.connect(g); if (p) { p.pan.value = c.pan; g.connect(p); p.connect(bus); } else g.connect(bus);
      s.start(0, rnd(0, buf.duration)); this.srcs = this.srcs || []; this.srcs.push(s); this.nodes.push(s, lp, d, g); this.bedLp.push([lp, c.lp]);
    }
    this.real = true;
  }

  // slow, smooth swells (3-6 s) following excitement and reactions, with a slowly wandering random drift so it never wobbles periodically
  updateBed(dt) {
    const el = this.el, C = this.ch, lvl = Math.max(el, 0.8 * (C.cheer[0].v + C.cheer[1].v) / 2, 0.6 * (C.clap[0].v + C.clap[1].v) / 2);
    this.drift = clamp(this.drift - this.drift * dt / 4 + (Math.random() + Math.random() - 1) * 0.5 * Math.sqrt(dt), -0.4, 0.4);
    const t = this.a.ctx.currentTime, target = (0.03 + 0.36 * Math.pow(Math.min(1, lvl), 1.3)) * (1 + this.drift * 0.5);
    this.bedBus.gain.setTargetAtTime(target, t, 1.4);
    for (const [lp, f] of this.bedLp) lp.frequency.setTargetAtTime(f * (0.75 + 0.35 * Math.min(1, lvl)), t, 1.4);
  }

  // time at which the recording first reaches ~60% of its peak level (cached on the buffer)
  loudStart(buf) {
    if (buf._ls !== undefined) return buf._ls; const d = buf.getChannelData(0), w = Math.floor(buf.sampleRate * 0.1), r = []; let mx = 0;
    for (let s = 0; s + w <= d.length; s += w) { let q = 0; for (let i = s; i < s + w; i++) q += d[i] * d[i]; r.push(Math.sqrt(q / w)); mx = Math.max(mx, r[r.length - 1]); }
    const k = r.findIndex((x) => x >= 0.6 * mx); return (buf._ls = Math.max(0, (k - 3) * 0.1));
  }

  shot(id, gain, side = -1, rate = 1, delay = 0) {
    const a = this.a, ctx = a.ctx, buf = a.samples?.[id]; if (!buf || this.live > 110) return;
    const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), pan = side < 0 ? rnd(-0.35, 0.35) : (side ? 1 : -1) * rnd(0.55, 0.9);
    const off = id === 'crowd_applause' || id === 'crowd_chant' ? 0 : this.loudStart(buf);
    s.buffer = buf; s.playbackRate.value = rate; lp.type = 'lowpass'; lp.frequency.value = 5200; g.gain.value = gain * 0.38; s.connect(lp); lp.connect(g); g.connect(this.lanes[Math.round((pan + 1) * 5)]);
    s.start(ctx.currentTime + delay, off); this.track(s, [s, lp, g]);
  }

  realReact(kind, side, k) {
    const sup = side >= 0 ? side : -1, opp = side >= 0 ? 1 - side : -1;
    switch (kind) {
      case 'roundWin': this.shot('crowd_roar', 0.7 * k, sup); this.shot('crowd_applause', 0.45 * k, sup, 1, 0.5); if (side >= 0) this.shot('crowd_cheer_soft', 0.2 * k, opp, 1, 0.3); break;
      case 'matchWin': this.shot('crowd_roar', 0.9 * k, sup); this.shot('crowd_cheer_strong', 0.6 * k, sup, 1, 0.8); this.shot('crowd_applause', 0.5 * k, -1, 1, 1.2); if (side >= 0) this.shot('crowd_applause', 0.3 * k, opp, 1, 1.5); break;
      case 'node': this.shot('crowd_cheer_short', 0.45 * k, sup); break;
      case 'revive': this.shot('crowd_cheer_soft', 0.35 * k, sup); break;
      case 'kill': if (side >= 0) this.shot('crowd_cheer_soft', 0.25 * k, opp, 1, 0.25); break;
      case 'roundLose': this.shot('crowd_cheer_soft', 0.5 * k, opp); this.shot('crowd_applause', 0.35 * k, opp, 1, 0.6); break;
      case 'surge': case 'strike': this.shot('crowd_cheer_short', 0.25 * k, -1); break;
      case 'suddenDeath': this.shot('crowd_chant', 0.4, -1); break;
      default: break;
    }
  }

  // only the groan stream stays granular in real mode (no sourced groan/gasp recordings)
  emitReal(t0, dt) {
    const P = this.pools;
    for (let i = 0; i < 2; i++) {
      const lg = clamp(this.ch.groan[i].v);
      for (let n = poisson(14 * Math.pow(lg, 1.1) * dt); n > 0; n--) this.play(pick(P.aww), t0 + Math.random() * dt, (0.1 + 0.3 * lg) * rnd(0.5, 1), this.panFor(i), rnd(0.92, 1.08));
    }
  }

  stepReal(t, s, sb, sp) {
    const tv = this.tense.v, el = this.el;
    if (tv > 0.05 && s % 4 === 0) this.group('stomp', t, 1 + Math.round(3 * tv), 0.2, 0.025);
    if (el > 0.7 && s === 0 && sb % 8 === 1 && t - this.lastChant > 16 && Math.random() < 0.5) { this.lastChant = t; this.shot('crowd_chant', 0.3 * el, -1); }
  }

  chantNow(team = -1) { if (this.real) this.shot('crowd_chant', 0.4, team === 0 || team === 1 ? team : -1); }
  // --- reactions ---------------------------------------------------------------------------
  // kind: kill | node | revive | nearMiss | roundWin | roundLose | surge | strike | suddenDeath | matchWin
  // team: the side the event is about (kill: the victim's team; node/revive/roundWin/matchWin: the beneficiary; roundLose: the loser). 0 = left/cyan, 1 = right/magenta, -1 = both
  react(kind, team = -1, strength = 0.7) { this.explicit[kind] = performance.now(); this.doReact(kind, team, strength); }

  // fires a default reaction unless the UI sends an explicit crowdReact of the same kind around the same moment
  auto(kind, team, strength) {
    if (!this.pools) return;
    const t = performance.now();
    setTimeout(() => { if (this.pools && Math.abs((this.explicit[kind] || 0) - t) > 200) this.doReact(kind, team, strength); }, 80);
  }

  doReact(kind, team, strength) {
    if (!this.pools) return;
    const k = clamp(strength, 0, 1.2), side = team === 0 || team === 1 ? team : -1, sup = side >= 0 ? [side] : [0, 1], opp = side >= 0 ? [1 - side] : [], C = this.ch;
    const on = (list, name, amt, rise, tau) => list.forEach((i) => kick(C[name][i], amt, rise, tau));
    if (this.real) this.realReact(kind, side, k);
    switch (kind) {
      case 'kill':
        if (side >= 0) { on(sup, 'groan', 0.8 * k, 3, 3.5); on(opp, 'cheer', 0.5 * k, 2.5, 3); this.gasp(side, 0.35 * k); } else { on([0, 1], 'groan', 0.4 * k, 3, 3); on([0, 1], 'cheer', 0.4 * k, 2.5, 3); }
        break;
      case 'node': on(sup, 'cheer', 0.8 * k, 1.8, 3.5); on(sup, 'clap', 0.5 * k, 2, 3.5); on(opp, 'groan', 0.2 * k, 2, 2.5); break;
      case 'revive': on(sup, 'cheer', 0.5 * k, 2, 3); on(sup, 'clap', 0.3 * k, 2, 3); break;
      case 'nearMiss': this.gasp(side, k); break;
      case 'roundWin': on(sup, 'cheer', k, 1, 5.5); on(sup, 'clap', 1.1 * k, 1.2, 6); on(opp, 'clap', 0.5 * k, 1, 4); on(opp, 'groan', 0.4 * k, 1.5, 4); break;
      case 'roundLose': on(sup, 'groan', k, 1.5, 4.5); on(opp, 'cheer', 0.9 * k, 1.2, 5); on(opp, 'clap', 0.9 * k, 1.2, 5); break;
      case 'surge': this.gasp(-1, 0.6 * k); on([0, 1], 'cheer', 0.3 * k, 2, 3); break;
      case 'strike': this.gasp(-1, 0.5 * k); on([0, 1], 'cheer', 0.4 * k, 3, 2.5); break;
      case 'suddenDeath': this.setTense(true); on([0, 1], 'cheer', 0.5 * k, 1, 6); break;
      case 'matchWin': {
        on(sup, 'cheer', 1.2 * k, 0.6, 9); on(sup, 'clap', 1.2 * k, 0.7, 10); on(opp, 'clap', 0.7 * k, 0.8, 7);
        const now = this.a.ctx.currentTime; for (let i = 0; i < 4; i++) this.play(pick(this.pools.horn), now + 0.3 + i * rnd(0.6, 1.3), 0.12, this.panFor(side), 1);
        break;
      }
      default: break;
    }
  }

  setTense(on) { const c = this.tense; if (on) { c.g = 1; c.rise = 0.12; c.hold = true; } else { c.hold = false; c.tau = 1.5; } }

  // crowd "ooh": sharp in-breaths followed by one swelling, slightly falling vowel from many voices
  gasp(side = -1, k = 0.8) {
    if (!this.pools) return;
    const now = this.a.ctx.currentTime, N = Math.round(10 + 22 * clamp(k, 0, 1.2));
    for (let i = 0; i < N / 3; i++) this.play(pick(this.pools.breath), now + 0.02 + Math.random() * 0.1, (0.05 + 0.12 * k) * rnd(0.5, 1), this.panFor(side), rnd(0.9, 1.1));
    for (let i = 0; i < N; i++) this.play(pick(this.pools.ooh), now + 0.16 + Math.random() * 0.22, (0.07 + 0.25 * k) * rnd(0.5, 1), this.panFor(side), rnd(0.93, 1.07));
  }

  // thin wrappers kept for the older API
  cheer(amount = 0.6, pan = 0) { const k = clamp(amount, 0, 1.2); if (this.real) this.shot(k > 0.5 ? 'crowd_cheer_short' : 'crowd_cheer_soft', 0.5 * k, pan < -0.3 ? 0 : pan > 0.3 ? 1 : -1); kick(this.ch.cheer[0], k * 0.6 * (pan > 0 ? 1 - pan * 0.6 : 1), 2.5, 3); kick(this.ch.cheer[1], k * 0.6 * (pan < 0 ? 1 + pan * 0.6 : 1), 2.5, 3); }
  roar(amount = 0.8, pan = 0) {
    if (!this.pools) return; const k = clamp(amount, 0, 1.2), wl = pan > 0 ? 1 - pan * 0.6 : 1, wr = pan < 0 ? 1 + pan * 0.6 : 1;
    if (this.real) this.shot('crowd_roar', 0.7 * k, pan < -0.3 ? 0 : pan > 0.3 ? 1 : -1);
    kick(this.ch.cheer[0], k * wl, 1.4, 4.5); kick(this.ch.cheer[1], k * wr, 1.4, 4.5); kick(this.ch.clap[0], 0.7 * k * wl, 1.4, 4.5); kick(this.ch.clap[1], 0.7 * k * wr, 1.4, 4.5);
  }
  gaspPan(pan = 0) { this.gasp(pan < -0.3 ? 0 : pan > 0.3 ? 1 : -1, 0.8); }
  groan(pan = 0) { const k = 0.8; kick(this.ch.groan[0], k * (pan > 0 ? 1 - pan * 0.6 : 1), 3, 3.5); kick(this.ch.groan[1], k * (pan < 0 ? 1 + pan * 0.6 : 1), 3, 3.5); }
}
