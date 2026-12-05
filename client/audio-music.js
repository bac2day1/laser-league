// Generative arena-electronic score: warm pads, sub bass, soft punchy kick, filtered plucks with echo + reverb, no square/saw leads.
// Modes (audio.musicMode): 'menu' calm and slow, 'laser' darker and tense, 'disc' driving four-on-the-floor. audio.tension (0..1) builds a shot-clock climax.
import { clamp, mtof, rnd } from './audio-voice.js';

const CT = { m: [0, 3, 7, 10], M: [0, 4, 7, 11], D: [0, 4, 7, 10] };
const BRIGHT = [
  [[0, 'm'], [8, 'M'], [3, 'M'], [10, 'M']], [[0, 'm'], [5, 'm'], [8, 'M'], [7, 'D']], [[0, 'm'], [3, 'M'], [10, 'M'], [8, 'M']], [[0, 'm'], [10, 'M'], [8, 'M'], [10, 'M']], [[8, 'M'], [10, 'M'], [0, 'm'], [0, 'm']],
];
const DARK = [
  [[0, 'm'], [1, 'M'], [0, 'm'], [8, 'M']], [[0, 'm'], [5, 'm'], [1, 'M'], [7, 'D']], [[0, 'm'], [3, 'M'], [5, 'm'], [7, 'D']], [[0, 'm'], [0, 'm'], [8, 'M'], [7, 'D']],
];
const FRANTIC = [[0, 'm'], [0, 'm'], [5, 'm'], [7, 'D']];
const ARPS = [
  [0, 2, 4, 2, 1, 3, 5, 3, 0, 2, 4, 6, 5, 3, 4, 2], [0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1, 0, 1], [0, 0, 4, 0, 2, 0, 4, 3, 0, 0, 4, 0, 5, 4, 3, 2], [0, 2, 1, 3, 2, 4, 3, 5, 4, 6, 5, 7, 6, 4, 2, 3],
];
const STABS = [[2, 6, 10, 14], [0, 3, 6, 10, 13], [3, 7, 11, 15], [0, 6, 12]];
const lay = (x, a, b) => clamp((x - a) / (b - a), 0, 1);

export class Music {
  constructor(a) {
    this.a = a; this.step = 0; this.next = 0; this.iSm = 0.2; this.timer = null; this.secStart = 0; this.sec = null; this.nodes = []; this.lastMode = null;
    const ctx = a.ctx, mk = (g = 1) => { const n = ctx.createGain(); n.gain.value = g; this.nodes.push(n); return n; };
    this.padBus = mk(); this.padBus.connect(a.mDry); this.bassBus = mk(); this.bassBus.connect(a.mDry);
    this.sends = { lo: mk(0.16), mid: mk(0.34), hi: mk(0.6) }; for (const s of Object.values(this.sends)) s.connect(a.mWet);
    this.dly = ctx.createDelay(1); this.dly.delayTime.value = 0.32; const fb = mk(0.4), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2000;
    this.arpSend = mk(0.5); this.arpSend.connect(this.dly); this.dly.connect(lp); lp.connect(fb); fb.connect(this.dly); lp.connect(a.mDry); lp.connect(this.sends.hi);
    this.nodes.push(this.dly, lp);
  }

  start() { const ctx = this.a.ctx; this.step = 0; this.next = ctx.currentTime + 0.1; this.stop(); this.timer = setInterval(() => { try { this.schedule(ctx.currentTime + 0.25); } catch (e) { this.a.warnOnce?.('score', e); } }, 30); }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  // drop voices whose sources never reported ended (so the voice cap can never get stuck)
  sweep() { if (!this.live) return; const now = performance.now(); for (const e of this.live) if (now - e.t > 25000) { for (const n of e.nodes) { try { n.disconnect(); } catch { /* gone */ } } this.live.delete(e); } this.a.mvoices = this.live.size; }
  dispose() { this.stop(); for (const n of this.nodes) { try { n.disconnect(); } catch { /* gone */ } } this.nodes = []; }

  schedule(until) {
    const a = this.a, ctx = a.ctx;
    if (!a.offline && ctx.state !== 'running') return;
    if (!a.offline && this.next < ctx.currentTime - 0.3) this.next = ctx.currentTime + 0.05;
    while (this.next < until) {
      const mode = a.musicMode || 'laser', I = mode === 'menu' ? 0.12 : clamp(a.intensity || 0, 0, 1), tv = clamp(a.tension || 0, 0, 1);
      this.iSm += (I - this.iSm) * (I > this.iSm ? 0.14 : 0.05);
      const bpm = mode === 'menu' ? 84 : mode === 'disc' ? 118 + this.iSm * 14 + tv * 8 : 100 + this.iSm * 22, sp = 60 / bpm / 4;
      try { this.tick(this.next, sp, mode, tv); } catch (e) { a.warnOnce?.('music', e); } // one bad step must never stop the score
      this.next += sp; this.step++;
    }
  }

  newSection(bar, mode, frantic) {
    const bank = mode === 'laser' ? DARK : BRIGHT, last = this.sec?.prog; let prog = FRANTIC;
    if (!frantic) { do { prog = bank[Math.floor(Math.random() * bank.length)]; } while (prog === last && bank.length > 1); }
    const motif = Array.from({ length: 16 }, (_, i) => (i % 2 === 0 || Math.random() < 0.2) && Math.random() < 0.6 ? 4 + Math.floor(Math.random() * 4) : -1);
    this.sec = { prog, frantic, mode, arp: ARPS[Math.floor(Math.random() * ARPS.length)], stab: STABS[Math.floor(Math.random() * STABS.length)], rolling: Math.random() < 0.6, motif };
    this.secStart = bar;
  }

  tick(t, sp, mode, tv) {
    const a = this.a, I = mode === 'disc' ? Math.max(this.iSm, 0.45) : this.iSm, s = this.step % 16, bar = Math.floor(this.step / 16);
    if (s === 0) {
      const wantFrantic = mode === 'laser' && I >= 0.9 || tv > 0.7;
      if (!this.sec || this.sec.mode !== mode || bar - this.secStart >= 8 || (wantFrantic !== this.sec.frantic && (bar - this.secStart) % 2 === 0)) this.newSection(bar, mode, wantFrantic);
    }
    const sb = bar - this.secStart, sec = this.sec, [rel, q] = sec.prog[(sb >> 1) & 3], tones = CT[q];
    const rootBass = 33 + rel, tone = (i) => tones[i % 4] + 12 * Math.floor(i / 4);
    const menu = mode === 'menu', disc = mode === 'disc', full = menu ? 0 : lay(I, 0.45, 0.65), hot = menu ? 0 : lay(I, 0.8, 0.95), drums = !menu && (disc || I >= 0.3);
    this.dly.delayTime.setTargetAtTime(sp * 3, t, 0.05);

    // kick: punchy but soft; pad and bass duck against it
    const onBeat = drums ? s % 4 === 0 : menu ? s === 0 : s % 8 === 0;
    if (onBeat || (hot > 0 && s === 10)) {
      this.kick(t, !onBeat ? 0.35 : drums ? (disc ? 0.8 : 0.65) : 0.3);
      for (const b of [this.padBus, this.bassBus]) { b.gain.setValueAtTime(0.4, t); b.gain.linearRampToValueAtTime(1, t + sp * 3); }
    }
    if (drums && (s === 4 || s === 12)) { this.clap(t, 0.4 + 0.15 * full); if (full > 0 || disc) this.snare(t, 0.2 + 0.12 * full); }
    if (drums) {
      if (s % 4 === 2) this.hat(t, 0.18 + 0.06 * hot, 0.1);
      else if (s % 2 === 0) this.hat(t, 0.08 * (0.5 + full), 0.03);
      else if (full > 0 || tv > 0.3) this.hat(t, (0.04 + (s % 4 === 3 ? 0.03 : 0)) * Math.max(full, tv), 0.025);
    } else if (!menu && s % 2 === 0) this.hat(t, 0.05, 0.03);

    // bass: sub-heavy sine, never harsh
    if (menu || (!drums && s % 8 === 0)) { if (s === 0) this.bass(t, rootBass, sp * 15, 0.5, 180); }
    else if (sec.rolling && full > 0 && !disc) { if (s % 4 !== 0) this.bass(t, rootBass + (s % 8 === 6 ? 12 : 0), sp * 0.9, 0.5, 320 + hot * 300); }
    else if (s % 4 === 2 || (s === 3 && sb % 2 === 1)) this.bass(t, rootBass + (s === 14 ? 12 : 0), sp * 1.8, 0.55, 300);

    if (s === 0 && sb % 2 === 0) this.pad(t, rel, tones, sp * 32, I, mode);

    // soft plucked arp (triangle + sine through a closing lowpass), echoing into the reverb
    const arpOn = menu ? s % 4 === 0 : (full > 0 || disc) ? true : s % 2 === 0;
    if (arpOn) {
      const idx = sec.arp[s], n = 57 + rel + tone(idx), lpf = (menu ? 800 : 900) + I * 1800 + (s % 4 === 0 ? 400 : 0);
      this.arp(t, n, sp * 1.6, (menu ? 0.12 : 0.1 + I * 0.1) * (s % 4 === 0 ? 1 : 0.7), lpf);
    }
    if (!menu && (full > 0 || disc) && sec.stab.includes(s)) this.stab(t, 57 + rel, tones, sp * 1.5, 0.1 * Math.max(full, disc ? 0.6 : 0));
    if (hot > 0 && sec.motif[s] >= 0 && s % 2 === 0) this.lead(t, 81 + rel + tone(sec.motif[s] - 4), sp * 1.8, 0.09 * hot);

    // shot-clock / climax tension: pulsing tick, denser hats, snare roll and a rising sweep each bar
    if (tv > 0.05) {
      if (s % 4 === 0) this.play('sine', 900 + 700 * tv, 900 + 700 * tv, t, 0.05, 0.05 + 0.08 * tv, a.mDry, 'lo', { a: 0.003 });
      if (tv > 0.3 && s % 2 === 1) this.hat(t, 0.05 + 0.08 * tv, 0.025);
      if (tv > 0.6 && s % 2 === 0) this.snare(t, 0.1 + 0.2 * tv);
      if (s === 0) this.riser(t, sp * 16, 0.08 + 0.16 * tv);
    }

    if (s === 0 && sb === 0 && I >= 0.4 && !menu) this.crash(t, 0.22);
    if (s === 0 && sb === 7 && I >= 0.4 && !menu) this.riser(t, sp * 16, 0.14 + 0.08 * hot);
    try { a.crowd?.onStep(this.step, t, s, sb, sp); } catch (e) { a.warnOnce?.('crowd step', e); }
  }

  // --- instruments ------------------------------------------------------------------------
  voice(nodes, src, dry, wet) {
    const last = nodes[nodes.length - 1]; if (dry) last.connect(dry); if (wet) last.connect(this.sends[wet]);
    const e = { nodes, t: performance.now(), gen: this.a.gen }; (this.live || (this.live = new Set())).add(e);
    src.onended = () => { for (const n of nodes) { try { n.disconnect(); } catch { /* gone */ } } if (e.gen === this.a.gen) { this.live.delete(e); this.a.mvoices = this.live.size; } };
    this.a.mvoices = this.live.size;
  }

  osc(type, f0, f1, t, dur, vol, o = {}) {
    const ctx = this.a.ctx, os = ctx.createOscillator(), g = ctx.createGain(), nodes = [os], atk = o.a ?? 0.01, rel = o.rel ?? 0.08;
    os.type = type; os.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) os.frequency.exponentialRampToValueAtTime(f1, t + (o.glide ?? dur));
    if (o.det) os.detune.value = o.det;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + atk); g.gain.setValueAtTime(vol, t + Math.max(atk, dur)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + rel); g.gain.setValueAtTime(0, t + dur + rel + 0.005);
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = o.q ?? 0.8; f.frequency.setValueAtTime(o.lp, t); if (o.lpEnd) f.frequency.exponentialRampToValueAtTime(o.lpEnd, t + dur); os.connect(f); f.connect(g); nodes.push(f); } else os.connect(g);
    nodes.push(g); os.start(t); os.stop(t + dur + rel + 0.02);
    return { os, g, nodes };
  }

  play(type, f0, f1, t, dur, vol, dest, wet, o) { if (this.a.mvoices > 90) return; const v = this.osc(type, f0, f1, t, dur, vol, o); this.voice(v.nodes, v.os, dest, wet); return v; }

  noiseHit(t, ftype, freq, q, dur, vol, dest, wet, white = true, sweepTo) {
    if (this.a.mvoices > 90) return;
    const a = this.a, ctx = a.ctx, n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), buf = white ? a.whiteBuf : a.pinkBuf;
    n.buffer = buf; f.type = ftype; f.Q.value = q; f.frequency.setValueAtTime(freq, t); if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); g.gain.setValueAtTime(0, t + dur + 0.005);
    n.connect(f); f.connect(g); n.start(t, rnd(0, buf.duration - dur - 0.1)); n.stop(t + dur + 0.02);
    this.voice([n, f, g], n, dest || this.a.mDry, wet);
  }

  kick(t, v) {
    this.play('sine', 130, 46, t, 0.3, v * 0.9, this.a.mDry, null, { glide: 0.12, a: 0.003, rel: 0.06 });
    this.play('sine', 52, 48, t, 0.26, v * 0.5, this.a.mDry, null, { a: 0.005 });
    this.noiseHit(t, 'lowpass', 1800, 0.7, 0.02, v * 0.18);
  }
  clap(t, v) { for (let k = 0; k < 3; k++) this.noiseHit(t + k * 0.011, 'bandpass', 1400, 1, k === 2 ? 0.18 : 0.014, v * (k === 2 ? 0.7 : 0.5), this.a.mDry, 'mid'); }
  snare(t, v) { this.noiseHit(t, 'highpass', 1600, 0.7, 0.18, v * 0.6, this.a.mDry, 'mid'); this.play('sine', 200, 140, t, 0.08, v * 0.7, this.a.mDry, null, { a: 0.003 }); }
  hat(t, v, dur) { this.noiseHit(t, 'highpass', 7000, 0.7, dur, v * 0.7, this.a.mDry, dur > 0.05 ? 'lo' : null); }

  bass(t, midi, dur, v, lp) {
    const f = mtof(midi);
    this.play('sine', f, f, t, dur, v * 1.0, this.bassBus, null, { a: 0.008 });
    this.play('triangle', f, f, t, dur, v * 0.35, this.bassBus, null, { lp, lpEnd: lp * 0.5, q: 1.5, a: 0.008 });
    this.play('sine', f / 2, f / 2, t, dur, v * 0.3, this.bassBus, null, { a: 0.01 });
  }

  // warm pad: detuned triangles + a low sine, long attack, soft lowpass, lots of reverb
  pad(t, rel, tones, dur, I, mode) {
    const cut = (mode === 'menu' ? 500 : 650) + I * 1100;
    for (const iv of tones) {
      const m = 57 + rel + iv;
      for (const det of [-8, 8]) this.play('triangle', mtof(m), mtof(m), t, dur - 0.4, 0.05, this.padBus, 'hi', { a: 0.7, rel: 0.9, det, lp: cut, lpEnd: cut * 0.7, q: 0.5 });
      this.play('sine', mtof(m - 12), mtof(m - 12), t, dur - 0.4, 0.035, this.padBus, 'hi', { a: 0.8, rel: 0.9 });
    }
  }

  arp(t, midi, dur, v, lp) {
    const f = mtof(midi);
    this.play('triangle', f, f, t, dur, v, this.a.mDry, 'mid', { lp, lpEnd: lp * 0.4, q: 1.5, a: 0.008, det: 4 });
    this.play('sine', f * 2, f * 2, t, dur * 0.7, v * 0.35, this.a.mDry, 'lo', { a: 0.006 });
    this.play('sine', f, f, t, dur * 0.7, v * 0.45, this.arpSend, null, { a: 0.008 });
  }

  stab(t, base, tones, dur, v) {
    for (const iv of [tones[0], tones[1], tones[2]]) {
      const f = mtof(base + 12 + iv);
      this.play('triangle', f, f, t, dur, v * 0.6, this.a.mDry, 'mid', { lp: 1800, lpEnd: 700, q: 0.8, det: 6, a: 0.012 });
      this.play('sine', f * 2, f * 2, t, dur * 0.6, v * 0.2, this.a.mDry, 'hi', { a: 0.01 });
    }
  }

  lead(t, midi, dur, v) {
    const f = mtof(midi);
    this.play('sine', f, f, t, dur, v, this.a.mDry, 'hi', { a: 0.03, rel: 0.2 });
    this.play('triangle', f, f, t, dur, v * 0.45, this.a.mDry, 'hi', { lp: 2600, a: 0.03, det: 5, rel: 0.2 });
    this.play('sine', f, f, t, dur, v * 0.6, this.arpSend, null, { a: 0.03 });
  }

  crash(t, v) { this.noiseHit(t, 'highpass', 5000, 0.5, 1.4, v, this.a.mDry, 'mid'); this.noiseHit(t, 'bandpass', 9000, 0.6, 0.7, v * 0.5, this.a.mDry, 'hi'); }

  riser(t, dur, v) {
    const a = this.a, ctx = a.ctx, n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = a.pinkBuf; f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(6000, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + dur * 0.97); g.gain.linearRampToValueAtTime(0, t + dur);
    n.connect(f); f.connect(g); n.start(t, rnd(0, 1)); n.stop(t + dur + 0.02); this.voice([n, f, g], n, a.mDry, 'mid');
  }
}
