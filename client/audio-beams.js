// Persistent looping voices: up to 3 saber-like beam hums that swell and Doppler-swing as beams sweep past, and a disc whirr.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

const smooth = (x) => x * x * (3 - 2 * x);

export class Beams {
  constructor(a) {
    this.a = a; const ctx = a.ctx; this.voices = []; this.t = [0, 0, 0]; this.lastD = [999, 999, 999]; this.vs = [0, 0, 0]; this.upgraded = false;
    for (let i = 0; i < 3; i++) this.voices.push(this.build(ctx, i));
    this.disc = this.buildDisc(ctx);
  }

  build(ctx, i) {
    const g = (v = 0) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    const out = g(0), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 800; lp.Q.value = 0.8;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const trg = g(1); lp.connect(trg); trg.connect(out); if (pan) { out.connect(pan); pan.connect(this.a.sfx); } else out.connect(this.a.sfx);
    // synthesized saber core: low harmonic drone (~110-140 Hz) with slow beating, bright buzz and a faint sizzle
    const base = [118, 124, 131][i], oscs = [[base, 'sawtooth', 0.5], [base * 1.006, 'sawtooth', 0.4], [base * 2.003, 'sawtooth', 0.12], [base / 2, 'sine', 0.35], [base * 3.01, 'square', 0.05]].map(([f, t, lv]) => {
      const o = ctx.createOscillator(); o.type = t; o.frequency.value = f; const og = g(lv); o.connect(og); og.connect(lp); o.start(); return { o, f };
    });
    const trem = ctx.createOscillator(), tg = g(0.1); trem.frequency.value = 0.35 + i * 0.13; trem.connect(tg); tg.connect(trg.gain); trem.start();
    const nz = ctx.createBufferSource(); nz.buffer = this.a.pinkBuf; nz.loop = true; const nb = ctx.createBiquadFilter(); nb.type = 'bandpass'; nb.frequency.value = 3200; nb.Q.value = 2;
    const ng = g(0.05); nz.connect(nb); nb.connect(ng); ng.connect(lp); nz.start(0, i * 0.7);
    return { out, lp, pan, oscs, trem, nz, sample: null };
  }

  // attach the real saber loops once they have been decoded
  upgrade() {
    const a = this.a, ctx = a.ctx; if (this.upgraded || !a.samples?.saber_a) return; this.upgraded = true;
    this.voices.forEach((v, i) => {
      const buf = a.samples[i === 1 && a.samples.saber_b ? 'saber_b' : 'saber_a']; if (!buf) return;
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = [1, 0.97, 1.04][i]; const g = ctx.createGain(); g.gain.value = 0.9;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 70; s.connect(hp); hp.connect(g); g.connect(v.lp); s.start(0, (i * 0.9) % Math.max(0.1, buf.duration - 0.1)); v.sample = s;
    });
  }

  buildDisc(ctx) {
    const out = ctx.createGain(); out.gain.value = 0; const lp = ctx.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 500; lp.Q.value = 1.2;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null; lp.connect(out); if (pan) { out.connect(pan); pan.connect(this.a.sfx); } else out.connect(this.a.sfx);
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), og = ctx.createGain(); o1.type = 'sawtooth'; o2.type = 'sine'; o1.frequency.value = 140; o2.frequency.value = 280; og.gain.value = 0.35; o1.connect(og); o2.connect(og); og.connect(lp); o1.start(); o2.start();
    const nz = ctx.createBufferSource(); nz.buffer = this.a.pinkBuf; nz.loop = true; const ng = ctx.createGain(); ng.gain.value = 0.6; nz.connect(ng); ng.connect(lp); nz.start(0, 1.3);
    return { out, lp, pan, o1, o2, nz, sample: null };
  }

  // list: [{ d: distance (sim units) to the local player, pan -1..1, v: closing speed 0..1 }], at most 3
  update(list) {
    const ctx = this.a.ctx, t = ctx.currentTime, now = performance.now();
    if (!this.upgraded && this.a.samples?.saber_a) this.upgrade();
    for (let i = 0; i < 3; i++) {
      const e = list && list[i], v = this.voices[i], d = e && Number.isFinite(e.d) ? e.d : 999;
      const lvl = smooth(clamp((500 - d) / 380)), near = clamp((220 - d) / 120);
      const dt = Math.max(0.001, (now - this.t[i]) / 1000); let dd = 0;
      if (this.t[i] && dt < 0.25 && this.lastD[i] < 600 && d < 600) dd = clamp((this.lastD[i] - d) / dt / 700, -1, 1);
      this.vs[i] += (dd - this.vs[i]) * 0.35; this.t[i] = now; this.lastD[i] = d;
      const sp = e ? clamp(e.v || 0) : 0, cents = this.vs[i] * 260 + sp * 70, ratio = Math.pow(2, cents / 1200);
      v.out.gain.setTargetAtTime(Math.pow(lvl, 1.5) * 0.14, t, 0.05);
      v.lp.frequency.setTargetAtTime(500 + lvl * 3000 + near * 2200, t, 0.06);
      if (v.pan) v.pan.pan.setTargetAtTime(clamp(e ? e.pan || 0 : 0, -1, 1), t, 0.05);
      for (const o of v.oscs) o.o.frequency.setTargetAtTime(o.f * ratio, t, 0.05);
      if (v.sample) v.sample.playbackRate.setTargetAtTime([1, 0.97, 1.04][i] * ratio, t, 0.05);
    }
  }

  setDisc(speed = 0, pan = 0, visible = true) {
    const a = this.a, ctx = a.ctx, t = ctx.currentTime, d = this.disc, s = clamp(speed);
    if (!d.sample && a.samples?.k_spaceEngineLow_000) { const src = ctx.createBufferSource(); src.buffer = a.samples.k_spaceEngineLow_000; src.loop = true; const g = ctx.createGain(); g.gain.value = 0.7; src.connect(g); g.connect(d.lp); src.start(0, 0.3); d.sample = src; }
    d.out.gain.setTargetAtTime(visible ? 0.03 + 0.15 * s * s : 0, t, 0.08);
    d.lp.frequency.setTargetAtTime(350 + s * 2200, t, 0.06);
    d.o1.frequency.setTargetAtTime(90 + s * 260, t, 0.06); d.o2.frequency.setTargetAtTime(180 + s * 520, t, 0.06);
    if (d.sample) d.sample.playbackRate.setTargetAtTime(0.55 + s * 1.1, t, 0.06);
    if (d.pan) d.pan.pan.setTargetAtTime(clamp(pan, -1, 1), t, 0.05);
  }

  // jetpack thrust for the local player: filtered noise roar + low rumble + slight whine; fade in 60 ms, out 150 ms
  setJet(on, pan = 0) {
    const a = this.a, ctx = a.ctx, t = ctx.currentTime;
    if (!this.jet) {
      if (!on) return;
      const out = ctx.createGain(); out.gain.value = 0; const pn = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (pn) { out.connect(pn); pn.connect(a.sfx); } else out.connect(a.sfx);
      const nz = ctx.createBufferSource(); nz.buffer = a.pinkBuf; nz.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.7; const ng = ctx.createGain(); ng.gain.value = 0.55; nz.connect(bp); bp.connect(ng); ng.connect(out); nz.start(0, 0.4);
      const rb = ctx.createOscillator(), rg = ctx.createGain(); rb.type = 'sawtooth'; rb.frequency.value = 52; rg.gain.value = 0.16; const rl = ctx.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 160; rb.connect(rl); rl.connect(rg); rg.connect(out); rb.start();
      const wh = ctx.createOscillator(), wg = ctx.createGain(); wh.type = 'sine'; wh.frequency.value = 780; wg.gain.value = 0.012; wh.connect(wg); wg.connect(out); wh.start();
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 9; lg.gain.value = 60; lfo.connect(lg); lg.connect(wh.frequency); lfo.start();
      let sample = null; if (a.samples?.k_spaceEngineLow_000) { sample = ctx.createBufferSource(); sample.buffer = a.samples.k_spaceEngineLow_000; sample.loop = true; sample.playbackRate.value = 1.5; const sg = ctx.createGain(); sg.gain.value = 0.18; const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 250; sample.connect(hp); hp.connect(sg); sg.connect(out); sample.start(0, 0.5); }
      this.jet = { out, pn, srcs: [nz, rb, wh, lfo, sample].filter(Boolean) };
    }
    const j = this.jet; if (j.pn) j.pn.pan.setTargetAtTime(clamp(pan, -1, 1), t, 0.03);
    j.out.gain.cancelScheduledValues(t); j.out.gain.setTargetAtTime(on ? 0.22 : 0, t, on ? 0.02 : 0.05);
  }

  dispose() {
    for (const s of this.jet?.srcs || []) { try { s.stop(); } catch { /* ignore */ } }
    for (const v of this.voices) for (const o of [...v.oscs.map((x) => x.o), v.trem, v.nz, v.sample]) { try { o?.stop(); } catch { /* ignore */ } }
    for (const o of [this.disc.o1, this.disc.o2, this.disc.nz, this.disc.sample]) { try { o?.stop(); } catch { /* ignore */ } }
  }
}
