// Audio engine (samples + synthesis): master chain, reverb, crowd, beams, SFX and a generative score.
// Built to survive: self-healing context (resume / rebuild), isolated failures, bounded voices, watchdogs and a truthful status().
import { clamp, noiseBuffer, reverbIR, softClipCurve, Voice } from './audio-voice.js';
import { SFX } from './audio-sfx.js';
import { SFX2, SFXNEW } from './audio-sfx2.js';
import { loadSamples, SAMPLE_FILES } from './audio-assets.js';
export { SAMPLE_FILES, Voice };
import { Beams } from './audio-beams.js';
import { Music } from './audio-music.js';
import { Crowd } from './audio-crowd.js';

const MAX_VOICES = 56;
const MUSIC_TRIM = 0.1; // music bus gain per unit of the user's music slider
const CROWD_TRIM = 1; // crowd bus gain per unit of the crowd slider
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Audio {
  constructor() {
    this.ctx = null; this.sfxVol = 0.8; this.musicVol = 0.5; this.crowdLevel = 0.7; this.excite = 0.3; this.intensity = 0; this.musicMode = 'laser'; this.tension = 0;
    this.voices = 0; this.mvoices = 0; this.graceUntil = 0; this.offline = false; this.sirenState = null; this.gen = 0; this.vseq = 0; this.live = new Set();
    this.prox = { t: 0, d: 999, v: 0 }; this.samples = {}; this.sampleBytes = {}; this.loaded = 0; this.beams = null;
    this.muted = false; this.lastError = null; this.warnAt = {}; this.rebuilds = 0; this.resumeFails = 0; this.zeroSecs = 0; this.frozenSecs = 0; this.duckUntil = 0; this.lastRestore = 0; this.lastRebuild = 0;
    this.sirenOn = false; this.jetOn = false; this.jetPan = 0; this.stalled = false;
    if (typeof window !== 'undefined') {
      // any gesture / focus / visibility event tries to heal a silent engine; cheap when everything is running
      const gesture = () => { try { this.heal(true); } catch (e) { this.warnOnce('heal', e); } };
      const soft = () => { try { this.heal(false); } catch (e) { this.warnOnce('heal', e); } };
      for (const ev of ['pointerdown', 'mousedown', 'keydown', 'touchend']) window.addEventListener(ev, gesture, { passive: true, capture: true });
      window.addEventListener('focus', soft); window.addEventListener('pageshow', soft); window.addEventListener('online', soft);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) soft(); });
    }
  }

  // rate-limited console.warn + lastError for status()
  warnOnce(tag, e) {
    const now = performance.now(); this.lastError = { tag, message: String(e && e.message || e), at: Date.now() };
    if (now - (this.warnAt[tag] || -1e9) > 5000) { this.warnAt[tag] = now; console.warn('audio:' + tag, e); }
  }

  // Safe to call repeatedly (every click does). `override` lets tests pass an OfflineAudioContext; opts.ambient=false skips crowd/buzz/music.
  init(override, opts = {}) {
    if (this.ctx) { if (!this.offline) this.heal(false); return; }
    try { this.opts = opts; this.create(override); } catch (e) { this.warnOnce('init', e); this.ctx = null; this.failed = true; this.onStatus?.(this.status()); }
  }

  create(override) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!override && !AC) throw new Error('no AudioContext');
    const opts = this.opts || {}, ctx = this.ctx = override || new AC({ latencyHint: 'interactive' });
    this.offline = !!override; this.failed = false;
    this.buildGraph();
    if (opts.ambient !== false) {
      this.crowd = new Crowd(this, true); this.startBuzz();
      this.score = new Music(this); if (!this.offline) this.score.start();
      this.beams = new Beams(this);
      this.onSamples = () => { this.crowd?.enableReal(); this.beams?.upgrade(); };
    } else this.crowd = new Crowd(this, false);
    ctx.onstatechange = () => {
      if (this.ctx !== ctx) return;
      if (ctx.state === 'running') { this.graceUntil = 0; this.resumeFails = 0; this.restoreGains(); }
      else if (ctx.state === 'closed') this.rebuild('context closed');
      else if (!document.hidden) this.resumeCtx(false); // suspended / interrupted: try to come back (a later gesture retries if the browser refuses)
      this.onStatus?.(this.status());
    };
    globalThis.__audioDebug = this;
    if (!this.offline) { this.watchStatus(); if (!opts.noSamples) this.loadAssets(); this.resumeCtx(false); }
    this.setVolumes(); this.setMuted(this.muted);
  }

  loadAssets() { loadSamples(this).then(() => { this.onStatus?.(this.status()); }).catch((e) => this.warnOnce('samples', e)); }

  // ---- context lifecycle -----------------------------------------------------------------------
  resume() { return this.resumeCtx(false); }

  // await ctx.resume() with a timeout; two failed gesture-driven attempts rebuild the whole context
  resumeCtx(gesture) {
    const ctx = this.ctx; if (!ctx || this.offline) return Promise.resolve();
    if (ctx.state === 'running') return Promise.resolve();
    if (this.resuming) return this.resuming;
    this.graceUntil = performance.now() + 1200;
    this.resuming = (async () => {
      try { await Promise.race([ctx.resume(), sleep(1500)]); } catch (e) { this.warnOnce('resume', e); }
      if (this.ctx === ctx && ctx.state !== 'running') {
        if (gesture && !document.hidden && ++this.resumeFails >= 2) { this.resumeFails = 0; await this.rebuild('resume failed twice'); }
      } else this.resumeFails = 0;
      this.resuming = null; this.onStatus?.(this.status());
    })();
    return this.resuming;
  }

  // gesture = true when called from a user gesture (the only time browsers let a blocked context start)
  heal(gesture) {
    if (this.offline) return;
    if (!this.ctx) { if (gesture) this.init(); return; }
    const st = this.ctx.state;
    if (st === 'closed') { this.rebuild('context closed'); return; }
    if (st !== 'running') { this.resumeCtx(gesture); return; }
    if (gesture) this.restoreGains();
  }

  // Throw away the whole graph and context and build a fresh one; decoded buffers come back from the cached bytes.
  async rebuild(reason) {
    if (this.offline || this.rebuilding) return; this.rebuilding = true;
    try {
      console.warn('audio: rebuilding (' + reason + ')'); this.rebuilds++; this.lastRebuild = performance.now(); this.zeroSecs = 0; this.frozenSecs = 0;
      const old = this.ctx; this.teardown(); this.gen++; this.voices = 0; this.mvoices = 0; this.live.clear(); this.sirenState = null; this.samples = {}; this.loaded = 0; this.ctx = null;
      try { old?.close?.()?.catch?.(() => {}); } catch { /* already closed */ }
      this.create(null);
      if (this.sirenOn) this.siren(true);
      if (this.jetOn) this.setJet(true, this.jetPan);
    } catch (e) { this.warnOnce('rebuild', e); this.ctx = null; this.failed = true; }
    finally { this.rebuilding = false; this.onStatus?.(this.status()); }
  }

  teardown() {
    for (const f of [() => this.score?.dispose(), () => this.crowd?.dispose(), () => this.beams?.dispose(), () => SFX.siren(this, false), () => { for (const o of [...(this.buzzOsc || []), ...(this.buzzLfos || [])]) { try { o.stop(); } catch { /* ignore */ } } }]) { try { f(); } catch { /* best effort */ } }
    this.score = null; this.crowd = null; this.beams = null; this.buzzOsc = null; this.buzzLfos = null; this.sirenState = null;
  }

  // A single idempotent call that fixes everything: init, rebuild if dead, resume, restore gains, restart the score.
  enable() {
    if (this.offline) return Promise.resolve(this.status());
    if (this.enabling) return this.enabling;
    this.enabling = (async () => {
      try {
        this.init();
        if (this.ctx?.state === 'closed') await this.rebuild('context closed');
        await this.resumeCtx(true);
        if (this.ctx && this.ctx.state !== 'running') { await this.rebuild('enable: still not running'); await this.resumeCtx(true); }
        if (this.ctx) {
          try { const s = this.ctx.createBufferSource(); s.buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate); s.connect(this.ctx.destination); s.start(0); } catch { /* ignore */ }
          this.restoreGains(true); if (this.score && !this.score.timer) this.score.start(); this.zeroSecs = 0;
        }
      } catch (e) { this.warnOnce('enable', e); }
      finally { this.enabling = null; this.onStatus?.(this.status()); }
      return this.status();
    })();
    return this.enabling;
  }

  unlock() { return this.enable(); }

  // clear any stuck automation and put every gain back to its target (ducks, mute node, master)
  restoreGains(force) {
    const ctx = this.ctx; if (!ctx || !this.master) return; const now = performance.now();
    if (!force && now - this.lastRestore < 400) return; this.lastRestore = now;
    const t = ctx.currentTime;
    if (now > this.duckUntil) for (const p of [this.mDry.gain, this.mWet.gain]) { p.cancelScheduledValues(t); p.setTargetAtTime(1, t, 0.05); }
    for (const [n, v] of [[this.master, 0.9], [this.out, 0.95], [this.muteNode, this.muted ? 0 : 1]]) { n.gain.cancelScheduledValues(t); n.gain.setTargetAtTime(v, t, 0.03); }
    this.setVolumes();
  }

  // mute switch independent of the volume sliders: toggling restores everything exactly
  setMuted(v) {
    this.muted = !!v;
    if (this.ctx && this.muteNode) { const t = this.ctx.currentTime; this.muteNode.gain.cancelScheduledValues(t); this.muteNode.gain.setTargetAtTime(this.muted ? 0 : 1, t, 0.02); }
    if (!this.muted && this.ctx && !this.offline) this.enable();
    this.onStatus?.(this.status());
  }

  // ---- status (truthful) -------------------------------------------------------------------------
  // state: none | suspended | running | stalled (running but clock frozen) | error
  status() {
    const ctx = this.ctx, volumeMuted = this.sfxVol + this.musicVol + this.crowdLevel === 0;
    const base = { muted: this.muted, volumeMuted, voices: this.voices, musicVoices: this.mvoices, lastError: this.lastError, rebuilds: this.rebuilds, loaded: this.loaded, silentSecs: this.zeroSecs };
    if (!ctx) return { ...base, state: this.failed ? 'error' : 'none', clock: false };
    const state = ctx.state === 'running' && this.stalled ? 'stalled' : ctx.state === 'closed' ? 'error' : ctx.state;
    return { ...base, state, clock: !this.stalled };
  }

  watchStatus() {
    if (this.watch || this.offline) return;
    let last = -1, lastState = '';
    this.watch = setInterval(() => {
      try {
        const ctx = this.ctx; if (!ctx) return; const t = ctx.currentTime;
        this.stalled = ctx.state === 'running' && t === last && !document.hidden; last = t;
        this.frozenSecs = this.stalled ? this.frozenSecs + 1 : 0;
        this.guard();
        const s = this.status().state; if (s !== lastState) { lastState = s; this.onStatus?.(this.status()); }
      } catch (e) { this.warnOnce('watch', e); }
    }, 1000);
  }

  // one watchdog pass (also callable from tests): frozen clock, stuck gains, leaked voices, dead scheduler, silent output
  guard() {
    const ctx = this.ctx; if (!ctx || this.offline) return; const now = performance.now();
    if (ctx.state === 'running' && this.frozenSecs >= 4 && now - this.lastRebuild > 15000) { this.rebuild('audio clock frozen'); return; }
    if (this.live.size !== this.voices) this.voices = this.live.size;
    for (const v of [...this.live]) if (now - v.born > (v.persistent ? 70000 : 25000)) v.free();
    this.score?.sweep(); this.crowd?.sweep?.();
    if (now - this.lastRestore > 2000 && now > this.duckUntil + 500) this.restoreGains();
    if (this.score && !this.score.timer && ctx.state === 'running') this.score.start();
    // silent-output watchdog: a running, unmuted engine with music active must not stay at exact zero
    if (ctx.state === 'running' && !document.hidden && !this.muted && this.musicVol > 0 && this.analyser && this.score?.timer) {
      this.analyser.getFloatTimeDomainData(this.abuf); let any = false; for (let i = 0; i < this.abuf.length; i++) if (this.abuf[i] !== 0) { any = true; break; }
      this.zeroSecs = any ? 0 : this.zeroSecs + 1;
      if (this.zeroSecs > 3 && now - this.lastRebuild > 8000) { console.warn('audio: output silent for', this.zeroSecs, 's, rebuilding'); this.rebuild('silent output'); }
    } else this.zeroSecs = 0;
  }

  // Short audible test: a soft chime plus a real pickup sound.
  test() {
    return this.enable().then(() => {
      if (!this.ctx) return this.status();
      [523.25, 659.25, 783.99].forEach((f, i) => this.tone?.('triangle', f, f, 0.35, 0.3, i * 0.12));
      this.pickup?.();
      return this.status();
    });
  }

  // Sounds are only scheduled while the context runs (or has just been asked to), so nothing piles up while suspended.
  ready() { return !!this.ctx && (this.offline || this.ctx.state === 'running' || performance.now() < this.graceUntil); }

  canPlay(prio = 0) { return this.voices < (prio ? MAX_VOICES + 20 : MAX_VOICES); }

  buildGraph() {
    const ctx = this.ctx, g = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    const biq = (type, f, gain = 0, q = 0.7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.gain.value = gain; n.Q.value = q; return n; };
    const dyn = (thr, knee, ratio, atk, rel) => { const c = ctx.createDynamicsCompressor(); c.threshold.value = thr; c.knee.value = knee; c.ratio.value = ratio; c.attack.value = atk; c.release.value = rel; return c; };
    // master chain: highpass -> low shelf -> air shelf -> glue compressor -> peak limiter -> soft clip -> trim -> mute switch
    this.master = g(0.9);
    const hp = biq('highpass', 28), low = biq('lowshelf', 100, 2.5), air = biq('highshelf', 9000, 1.5);
    this.comp = dyn(-16, 12, 3.5, 0.01, 0.22); this.limiter = dyn(-3, 0, 20, 0.002, 0.09);
    const clip = ctx.createWaveShaper(); clip.curve = softClipCurve(); clip.oversample = '2x';
    this.out = g(0.95); this.muteNode = g(this.muted ? 0 : 1);
    this.master.connect(hp); hp.connect(low); low.connect(air); air.connect(this.comp); this.comp.connect(this.limiter); this.limiter.connect(clip); clip.connect(this.out); this.out.connect(this.muteNode); this.muteNode.connect(ctx.destination);
    this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 512; this.abuf = new Float32Array(512); this.out.connect(this.analyser);
    // shared arena reverb
    this.rvIn = g(1); const rvHp = biq('highpass', 180), rv = ctx.createConvolver(), rvOut = g(0.75);
    rv.buffer = reverbIR(ctx, 2.6); this.rvIn.connect(rvHp); rvHp.connect(rv); rv.connect(rvOut); rvOut.connect(this.master);
    // buses: each has a dry gain (volume) and a wet send gain into the reverb
    this.sfx = g(this.sfxVol); this.sfxRev = g(this.sfxVol); this.sfx.connect(this.master); this.sfxRev.connect(this.rvIn);
    this.crowdBus = g(this.crowdLevel * CROWD_TRIM); this.crowdRev = g(this.crowdLevel * CROWD_TRIM); this.crowdBus.connect(this.master); this.crowdRev.connect(this.rvIn);
    this.music = g(this.musicVol * MUSIC_TRIM); this.musicRev = g(this.musicVol * MUSIC_TRIM); this.music.connect(this.master); this.musicRev.connect(this.rvIn);
    this.mDry = g(1); this.mWet = g(1); this.mDry.connect(this.music); this.mWet.connect(this.musicRev); // duckable music inputs
    this.buses = { sfx: { dry: this.sfx, wet: this.sfxRev }, crowd: { dry: this.crowdBus, wet: this.crowdRev }, music: { dry: this.mDry, wet: this.mWet } };
    this.pinkBuf = noiseBuffer(ctx, 4, true); this.whiteBuf = noiseBuffer(ctx, 2, false); this.noiseBuf = this.pinkBuf;
  }

  bus(name) { return this.buses[name]; }

  noise(loop = true) { const s = this.ctx.createBufferSource(); s.buffer = this.pinkBuf; s.loop = loop; return s; }

  get crowdVol() { return this.crowdLevel; }

  // crowd is optional so existing 2-argument calls leave it unchanged; calling with no arguments re-applies the stored volumes
  setVolumes(sfx, music, crowd) {
    if (Number.isFinite(crowd)) this.crowdLevel = clamp(crowd, 0, 1);
    if (Number.isFinite(sfx)) this.sfxVol = clamp(sfx, 0, 1.5);
    if (Number.isFinite(music)) this.musicVol = clamp(music, 0, 1.5);
    if (!this.ctx || !this.sfx) return;
    const t = this.ctx.currentTime;
    const set = (ps, v) => { for (const p of ps) { p.cancelScheduledValues(t); p.setTargetAtTime(v, t, 0.015); } };
    set([this.sfx.gain, this.sfxRev.gain], this.sfxVol); set([this.music.gain, this.musicRev.gain], this.musicVol * MUSIC_TRIM); set([this.crowdBus.gain, this.crowdRev.gain], this.crowdLevel * CROWD_TRIM);
  }

  // temporarily lower the music (stingers, big moments); the guard() watchdog forces it back up if a restore ever gets lost
  duckMusic(depth = 0.35, hold = 1.2, release = 0.8) {
    if (!this.ctx || !this.mDry) return;
    const t = this.ctx.currentTime; depth = clamp(Number.isFinite(depth) ? depth : 0.35, 0, 1); hold = Math.max(0, hold || 0); release = Math.max(0.05, release || 0.8);
    this.duckUntil = Math.max(this.duckUntil, performance.now() + (hold + release * 3 + 0.3) * 1000);
    for (const p of [this.mDry.gain, this.mWet.gain]) { p.cancelScheduledValues(t); p.setTargetAtTime(depth, t, 0.04); p.setTargetAtTime(1, t + hold, release / 3); }
  }

  startBuzz() {
    const ctx = this.ctx, g = (v = 0) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.Q.value = 1.2; this.buzzLP = lp;
    const trem = g(0.85); this.buzzGain = g(0); this.buzzPan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const base = this.buzzBase = [55, 110.7, 165, 221.5], lev = [0.5, 0.3, 0.15, 0.1];
    this.buzzOsc = base.map((f, i) => { const o = ctx.createOscillator(); o.type = i ? 'sawtooth' : 'square'; o.frequency.value = f; const og = g(lev[i]); o.connect(og); og.connect(lp); o.start(); return o; });
    const n = this.noise(), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3000; bp.Q.value = 1.2; this.crackle = g(0);
    n.connect(bp); bp.connect(this.crackle); this.crackle.connect(this.buzzGain); n.start(0, Math.random() * 3);
    lp.connect(trem); trem.connect(this.buzzGain);
    const l1 = ctx.createOscillator(), l1g = this.tremDepth = g(0); l1.frequency.value = 11; l1.connect(l1g); l1g.connect(trem.gain); l1.start();
    this.buzzLfos = [l1, n];
    if (this.buzzPan) {
      const l2 = ctx.createOscillator(), l2g = this.driftDepth = g(0); l2.frequency.value = 0.27; l2.connect(l2g); l2g.connect(this.buzzPan.pan); l2.start(); this.buzzLfos.push(l2);
      this.buzzGain.connect(this.buzzPan); this.buzzPan.connect(this.sfx);
    } else this.buzzGain.connect(this.sfx);
  }

  // closest = distance in px from the local player to the nearest deadly beam; speed = relative beam speed
  setProximity(closest, speed = 1) {
    if (!this.ctx || !this.buzzGain) return;
    closest = Number.isFinite(closest) ? closest : 999; speed = Number.isFinite(speed) ? speed : 1;
    const now = performance.now(), p = this.prox, dt = (now - p.t) / 1000;
    if (dt < 0.03) return;
    const near = Math.max(0, 1 - closest / 220), t = this.ctx.currentTime;
    const v = p.t && dt < 0.5 && p.d < 400 ? clamp((p.d - closest) / dt, -1500, 1500) : 0;
    p.v += (v - p.v) * 0.35; p.t = now; p.d = closest;
    const cents = near > 0.02 ? clamp(p.v / 1500, -1, 1) * (p.v > 0 ? 320 : 220) : 0;
    this.buzzGain.gain.setTargetAtTime(near * near * 0.12, t, 0.04);
    this.buzzLP.frequency.setTargetAtTime(500 + near * 3000, t, 0.05);
    this.crackle.gain.setTargetAtTime(near * near * near * 0.5, t, 0.05);
    this.tremDepth.gain.setTargetAtTime(near * 0.15, t, 0.05);
    if (this.driftDepth) this.driftDepth.gain.setTargetAtTime(near * 0.45, t, 0.1);
    this.buzzOsc.forEach((o, i) => { o.frequency.setTargetAtTime(this.buzzBase[i] * (0.8 + speed * 0.35 + near * 0.6), t, 0.08); o.detune.setTargetAtTime(cents, t, 0.06); });
  }

  // tests / offline use: inject decoded AudioBuffers by name (same names as assets/audio/*.wav)
  setSamples(map) { Object.assign(this.samples, map); this.loaded = 1; this.onSamples?.(); }

  // beams: [{ d, pan, v }] x3, every frame. disc: speed01, pan, visible, every frame
  setBeams(list) { if (this.ctx && this.beams) this.beams.update(list); }
  setJet(on, pan = 0) { this.jetOn = !!on; this.jetPan = Number.isFinite(pan) ? pan : 0; if (this.ctx && this.beams && (on || this.beams.jet)) this.beams.setJet(!!on, this.jetPan); }
  setDisc(speed = 0, pan = 0, visible = true) { if (this.ctx && this.beams) this.beams.setDisc(Number.isFinite(speed) ? speed : 0, Number.isFinite(pan) ? pan : 0, visible); }

  // 'menu' (calm), 'laser' (dark, tense) or 'disc' (driving four-on-the-floor); tension 0..1 builds a shot-clock climax
  setMusicMode(mode) { this.musicMode = mode === 'menu' || mode === 'disc' ? mode : 'laser'; }
  setTension(t) { this.tension = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0)); }

  setExcite(e) {
    this.excite = Number.isFinite(e) ? e : 0.3;
    if (this.ctx && this.crowd) this.crowd.setExcite(this.excite);
  }

  // Simple enveloped tone / noise burst helpers (kept for callers).
  tone(type, f0, f1, dur, vol, when = 0, dest) {
    if (!this.ready() || !this.canPlay()) return;
    const v = new Voice(this, { when, wet: dest ? 0 : 0.12 });
    v.osc(type, f0, f1, { dur, vol }); if (dest) { v.out.disconnect(); v.out.connect(dest); } v.go();
  }

  burst(freq, q, dur, vol, sweepTo, when = 0, type = 'bandpass') {
    if (!this.ready() || !this.canPlay()) return;
    const v = new Voice(this, { when, wet: 0.12 }); v.noise(type, freq, sweepTo, q, { dur, vol, a: 0.008 }); v.go();
  }

  dispose() {
    clearInterval(this.watch); this.watch = null; this.teardown();
    if (this.ctx && !this.offline) this.ctx.close?.()?.catch?.(() => {});
    this.ctx = null;
  }
}

// An exception in any public call is contained: logged (rate limited) and recorded in status().lastError, never thrown into the game.
for (const n of ['setVolumes', 'duckMusic', 'setProximity', 'setBeams', 'setJet', 'setDisc', 'setMusicMode', 'setTension', 'setExcite', 'setSamples', 'tone', 'burst', 'setMuted', 'restoreGains', 'guard', 'heal']) {
  const f = Audio.prototype[n];
  Audio.prototype[n] = function (...args) { try { return f.apply(this, args); } catch (e) { this.warnOnce(n, e); } };
}

// Every sound effect is a plain function. SFX2 (real samples) is tried first and returns false when its samples are not loaded: then the synthesized version plays.
// A failing call frees whatever voices it had already created so the voice cap can never get stuck.
for (const name of new Set([...Object.keys(SFX), ...Object.keys(SFX2), ...Object.keys(SFXNEW)])) {
  const base = SFXNEW[name] || SFX[name], real = SFX2[name];
  Audio.prototype[name] = function (...args) {
    if (name === 'siren') this.sirenOn = !!args[0];
    if (!this.ready() && !(name === 'siren' && args[0] === false)) return;
    const seq = this.vseq; args = args.map((x) => (typeof x === 'number' && !Number.isFinite(x) ? undefined : x)); // NaN/Infinity would throw inside AudioParams
    try { if (real && real(this, ...args)) return; if (base) base(this, ...args); } catch (e) {
      this.warnOnce(name, e); for (const v of [...this.live]) if (v.id > seq && !v.persistent) v.free();
    }
  };
}
