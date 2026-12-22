// Procedural sound for the Disc Arena: punchy electro-house in the Daft Punk spirit (four-on-the-floor kick that pumps the
// bass and chords, funky bass, filtered chord stabs, a robot-voice lead) that builds with the action, plus hard electronic
// SFX with stereo placement and a crowd bed. WebAudio mixes the studio samples and procedural effects.
// The page owns one instance; the lab leaves it null so simulations stay silent.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

const BPM = 126, STEP = 60 / BPM / 4;
// D minor loop: Dm7 - Bbmaj7 - Fmaj7 - C7, two bars each. r = root (stab register), q = chord tones
const CHORDS = [{ r: 62, q: [0, 3, 7, 10] }, { r: 58, q: [0, 4, 7, 11] }, { r: 65, q: [0, 4, 7, 11] }, { r: 60, q: [0, 4, 7, 10] }];
// robot lead, per two bars: [step, chord-tone index (0-7 over two octaves), length in steps, vowel 0/1]
const LEAD = [[0, 4, 2, 0], [2, 5, 1, 1], [3, 6, 1, 0], [4, 7, 3, 1], [8, 6, 2, 0], [10, 5, 2, 1], [12, 4, 1, 0], [14, 6, 2, 1], [16, 4, 2, 0], [18, 7, 1, 1], [20, 6, 2, 0], [22, 5, 1, 1], [24, 4, 3, 1], [28, 3, 2, 0]];
const TONES = (c) => [c.q[0], c.q[1], c.q[2], c.q[3], 12 + c.q[0], 12 + c.q[1], 12 + c.q[2], 12 + c.q[3]];

// A second redirect reaches 1.61. Only ignition and keeper returns send 1.8.
const solarThrow = power => power >= 1.8;

export function createAudio() {
  let ctx = null, master, meter, comp, sfxBus, crowdBus, musBus, musLp, sideBus, sfxSend, musSend, noiseBuf, delay, delayIn, fileBus;
  const L = {}; // music layer gains
  // Sound effects and music each have their own switch and level (0..1), remembered between visits.
  // Sound effects start off (quiet menus) and are switched on automatically in matches until the player flips the switch themselves (sfxTouched).
  // Both volumes start at 20% until the player moves a slider (volTouched); after that their own levels are saved and synced to the profile.
  const DEF_VOL = 0.2;
  const S = { muted: false, vol: 0.9, sfxOn: false, sfxVol: DEF_VOL, musOn: true, musVol: DEF_VOL, sfxTouched: false, volTouched: false };
  try { if (localStorage.getItem('ll-mute2') === '1') S.sfxOn = S.musOn = false; const o = JSON.parse(localStorage.getItem('ll-audio3') || '{}'); for (const k of Object.keys(S)) if (k in o && typeof o[k] === typeof S[k] && k !== 'muted') S[k] = o[k]; if (!S.sfxTouched) S.sfxOn = false; if (!S.volTouched) S.sfxVol = S.musVol = DEF_VOL; } catch { /* storage may be blocked */ }
  const st = { intensity: 0.3, heat: 0, redzone: 0, lx: 0, ly: 0, duck: 0, goalRoarT: 0 };
  let voices = 0, nextStep = 0, stepN = 0, timer = 0, lastLayerSet = 0, padFilter;
  const lastPlay = {};

  // ---------------------------------------------------------------- studio SFX pack (assets/audio/sfx/sfx-manifest.json)
  const SFX_BASE = '/assets/audio/sfx/';
  const pack = { ready: false, loading: false, defs: {}, buffers: new Map() };
  const loops = { humSrc: null, humGain: null, windSrc: null, windGain: null, windLp: null, discPan: null, bedSrc: null, bedGain: null, hypeSrc: null, hypeGain: null };

  function startFlightLoops() {
    if (!ctx || !sfxBus || !loops.discPan) return;
    if (!loops.humSrc) {
      const def = pack.defs.disc_flight_hum, buf = def?.file ? pack.buffers.get(def.file) : null;
      if (buf) {
        const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
        const g = gainNode(0, loops.discPan);
        src.connect(g); src.start(ctx.currentTime + 0.02);
        loops.humSrc = src; loops.humGain = g;
      }
    }
    if (!loops.windSrc) {
      const def = pack.defs.disc_flight_wind, buf = def?.file ? pack.buffers.get(def.file) : null;
      if (buf) {
        const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800; lp.Q.value = 0.7;
        const g = gainNode(0, loops.discPan);
        src.connect(lp).connect(g); src.start(ctx.currentTime + 0.02);
        loops.windSrc = src; loops.windLp = lp; loops.windGain = g;
      }
    }
  }

  function startCrowdLoops() {
    if (!ctx || !crowdBus) return;
    if (!loops.bedSrc) {
      const def = pack.defs.crowd_bed, buf = def?.file ? pack.buffers.get(def.file) : null;
      if (buf) {
        const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
        const g = gainNode(0, crowdBus);
        src.connect(g); src.start(ctx.currentTime + 0.02);
        loops.bedSrc = src; loops.bedGain = g;
      }
    }
    if (!loops.hypeSrc) {
      const def = pack.defs.crowd_hype, buf = def?.file ? pack.buffers.get(def.file) : null;
      if (buf) {
        const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
        const g = gainNode(0, crowdBus);
        src.connect(g); src.start(ctx.currentTime + 0.02);
        loops.hypeSrc = src; loops.hypeGain = g;
      }
    }
  }

  async function loadSfxPack() {
    if (!ctx || pack.loading || pack.ready) return;
    pack.loading = true;
    try {
      const res = await fetch(`${SFX_BASE}sfx-manifest.json`, { cache: 'no-store' });
      if (!res.ok) return;
      const manifest = await res.json();
      pack.defs = manifest.sounds || {};
      const files = new Set();
      for (const def of Object.values(pack.defs)) {
        if (def.type === 'combo' && Array.isArray(def.layers)) {
          for (const l of def.layers) if (l.file) files.add(l.file);
        } else if (def.file) files.add(def.file);
      }
      const trimLeadingSilence = (buf) => {
        const ch = buf.numberOfChannels, len = buf.length, sr = buf.sampleRate;
        const maxScan = Math.min(len, Math.floor(sr * 0.45));
        let first = 0;
        scan: for (let i = 0; i < maxScan; i++) {
          for (let c = 0; c < ch; c++) {
            if (Math.abs(buf.getChannelData(c)[i]) > 0.015) { first = i; break scan; }
          }
        }
        const lead = Math.max(0, first - Math.floor(sr * 0.002));
        if (lead < Math.floor(sr * 0.008) || lead >= len - 64) return buf;
        const out = ctx.createBuffer(ch, len - lead, sr);
        for (let c = 0; c < ch; c++) out.getChannelData(c).set(buf.getChannelData(c).subarray(lead));
        return out;
      };
      const loopFiles = new Set();
      for (const def of Object.values(pack.defs)) {
        if (def.loop && def.file) loopFiles.add(def.file);
      }
      const ver = manifest.exportedAt ? `?v=${encodeURIComponent(manifest.exportedAt)}` : '';
      await Promise.all([...files].map(async (f) => {
        try {
          const r = await fetch(`${SFX_BASE}${encodeURIComponent(f)}${ver}`, { cache: 'no-store' });
          if (!r.ok) return;
          const arr = await r.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr);
          pack.buffers.set(f, loopFiles.has(f) ? decoded : trimLeadingSilence(decoded));
        } catch { /* fallback to synth for missing file */ }
      }));
      pack.ready = true;
      startFlightLoops();
      startCrowdLoops();
    } catch { /* fallback to procedural synth */ } finally {
      pack.loading = false;
    }
  }

  function playSampleDef(key, t, dest, { gainScale = 1, pitchMul = 1, delaySec = 0 } = {}) {
    const def = pack.defs[key];
    if (!def) return false;
    let played = false;
    if (def.type === 'combo' && Array.isArray(def.layers) && def.layers.length) {
      const norm = def.layers.length > 1 ? 1 / Math.sqrt(def.layers.length * 0.72) : 1;
      for (const lay of def.layers) {
        const buf = pack.buffers.get(lay.file);
        if (!buf) continue;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const semiRate = Math.pow(2, Number(lay.pitchSemitones || 0) / 12);
        src.playbackRate.value = clamp(semiRate * pitchMul, 0.35, 2.5);
        const g = gainNode(Math.max(0, Number(lay.gain ?? 1) * gainScale * norm), dest);
        src.connect(g);
        src.onended = () => { try { src.disconnect(); g.disconnect(); } catch { /* ignore */ } };
        src.start(t + delaySec + Math.max(0, Number(lay.delayMs || 0) / 1000));
        played = true;
      }
      return played;
    }
    const buf = def.file ? pack.buffers.get(def.file) : null;
    if (!buf) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = clamp(pitchMul, 0.35, 2.5);
    const g = gainNode(Math.max(0, Number(def.gain ?? 1) * gainScale), dest);
    src.connect(g);
    src.onended = () => { try { src.disconnect(); g.disconnect(); } catch { /* ignore */ } };
    src.start(t + delaySec);
    return true;
  }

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
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(e => console.warn('Audio resume failed', e));
      if (mf.blocked && musicEnabled()) {
        const tr = mf.nxt || mf.cur;
        if (tr?.el.paused) playTrack(tr);
      }
      return;
    }
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); { const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    master = gainNode(S.muted ? 0 : S.vol, ctx.destination);
    meter = ctx.createAnalyser(); meter.fftSize = 2048; master.connect(meter);
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.16; comp.connect(master);
    // a gentle soft clipper on effects adds weight while keeping studio samples clean; stadium crowd gets its own clean bus
    const drive = ctx.createWaveShaper(), curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 1.45) / Math.tanh(1.45); } drive.curve = curve;
    sfxBus = gainNode(1, drive); drive.connect(comp);
    crowdBus = gainNode(1, comp);
    musBus = gainNode(0.8, null); musLp = ctx.createBiquadFilter(); musLp.type = 'lowpass'; musLp.frequency.value = 9000; musLp.Q.value = 0.7; musBus.connect(musLp); musLp.connect(comp);
    // arena reverb: decaying stereo noise
    const len = ctx.sampleRate * 1.6, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    const rev = ctx.createConvolver(); rev.buffer = ir; const revLp = ctx.createBiquadFilter(); revLp.type = 'lowpass'; revLp.frequency.value = 4600; rev.connect(revLp).connect(comp);
    sfxSend = gainNode(0.12, rev); musSend = gainNode(0.12, rev);
    musBus.connect(musSend);
    loops.discPan = ctx.createStereoPanner ? ctx.createStereoPanner() : gainNode(1);
    loops.discPan.connect(sfxBus); loops.discPan.connect(sfxSend);
    // dotted-eighth echo for the arp and lead
    delay = ctx.createDelay(1); delay.delayTime.value = STEP * 3; const fb = gainNode(0.32, delay), dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 3000;
    delayIn = gainNode(1); delayIn.connect(delay); delay.connect(dlp).connect(fb); dlp.connect(musBus);
    // bass, chords, pad and arp share one bus that every kick ducks, so the groove pumps
    sideBus = gainNode(1, musBus);
    for (const n of ['pad', 'bass', 'stab', 'arp']) L[n] = gainNode(0, sideBus);
    for (const n of ['kick', 'clap', 'hat', 'lead']) L[n] = gainNode(0, musBus);
    padFilter = ctx.createBiquadFilter(); padFilter.type = 'lowpass'; padFilter.frequency.value = 900; padFilter.connect(L.pad);
    nextStep = ctx.currentTime + 0.12;
    fileBus = gainNode(0, comp); mf.timer = setInterval(fileTick, 200);
    ctx.addEventListener('statechange', fileTick);
    if (ctx.state === 'suspended') { mf.blocked = true; announceChange(); }
    loadSfxPack();
    loadList().then(() => { syncSynthTimer(); fileTick(); });
    play('start');
  }
  const syncSynthTimer = () => {
    const need = !!ctx && !fileMode();
    if (need && !timer) { nextStep = ctx.currentTime + 0.12; timer = setInterval(schedule, 30); }
    else if (!need && timer) { clearInterval(timer); timer = 0; }
  };

  // ---------------------------------------------------------------- music files
  // Every audio file in assets/audio/music plays in a shuffled loop with no repeats until all have played. Each song fades out while the next
  // fades in (equal-power), so the music never stops. New files are picked up each time a song starts; with no files the synthesised music plays instead.
  const XF = 6;
  const mf = { list: [], bag: [], cur: null, nxt: null, last: '', busy: false, blocked: false, off: 0, fails: 0, retryAt: 0, timer: 0, credits: null, now: null };
  const musicEnabled = () => !S.muted && S.musOn && S.musVol >= 0.01;
  const fileMode = () => mf.list.length > 0;
  // assets/audio/music/credits.json maps a file name to { title, by, tool, url } so the game can credit each song when it starts
  const trackInfo = (url) => {
    const file = decodeURIComponent(String(url).split('/').pop() || ''), c = mf.credits?.[file] || {};
    return { file, title: c.title || file.replace(/\.[^.]+$/, ''), by: c.by || '', tool: c.tool || '', url: c.url || '' };
  };
  function announce(url) {
    mf.now = trackInfo(url);
    try { window.dispatchEvent(new CustomEvent('ll-music', { detail: mf.now })); } catch { /* no window events */ }
  }
  async function loadList() {
    if (!mf.credits) { try { const c = await fetch('/assets/audio/music/credits.json', { cache: 'no-store' }); mf.credits = c.ok ? await c.json() : {}; } catch { mf.credits = {}; } }
    let a = []; try { const r = await fetch('/api/music', { cache: 'no-store' }); if (r.ok) a = await r.json(); } catch { /* no server list: synthesised music */ }
    if (!Array.isArray(a)) a = [];
    const known = new Set(mf.list); mf.list = a;
    mf.bag = mf.bag.filter((u) => a.includes(u));
    for (const u of a) if (!known.has(u) && !mf.bag.includes(u) && u !== mf.last) mf.bag.splice(Math.floor(Math.random() * (mf.bag.length + 1)), 0, u);
  }
  function pickTrack() {
    if (!mf.opened) { // a fresh page load always opens with the credit entry marked "first": true (Kawaii House 10)
      mf.opened = true;
      const first = mf.list.find((u) => mf.credits?.[decodeURIComponent(u.split('/').pop() || '')]?.first);
      if (first) { mf.bag = mf.bag.filter((u) => u !== first); return first; }
    }
    if (!mf.bag.length) {
      mf.bag = mf.list.slice();
      for (let i = mf.bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [mf.bag[i], mf.bag[j]] = [mf.bag[j], mf.bag[i]]; }
      const n = mf.bag.length; if (n > 1 && mf.bag[n - 1] === mf.last) [mf.bag[n - 1], mf.bag[0]] = [mf.bag[0], mf.bag[n - 1]]; // never the same song twice in a row
    }
    return mf.bag.pop();
  }
  function killTrack(tr) {
    if (!tr || tr.dead) return; tr.dead = true; tr.el.onended = tr.el.onerror = tr.el.onplaying = null;
    try { tr.el.pause(); tr.el.removeAttribute('src'); tr.el.load(); tr.src.disconnect(); tr.g.disconnect(); } catch { /* already gone */ }
  }
  const curve = (fn) => Float32Array.from({ length: 48 }, (_, i) => fn(i / 47));
  function playTrack(tr) {
    tr.el.play().catch(e => {
      if (tr.dead || e.name === 'AbortError') return;
      if (e.name === 'NotAllowedError') { mf.blocked = true; announceChange(); }
      else console.warn('Music playback failed', e);
    });
  }
  async function advance() {
    if (mf.busy || !fileMode()) return; mf.busy = true;
    try {
      if (mf.opened) await loadList();
      if (!musicEnabled() || !fileMode()) return;
      const url = pickTrack();
      const el = new Audio(); el.preload = 'auto'; el.src = url;
      const tr = { el, url, dead: false, src: ctx.createMediaElementSource(el), g: gainNode(0), fadeEnd: 0 }; tr.src.connect(tr.g); tr.g.connect(fileBus);
      const t = ctx.currentTime, old = mf.cur, dur = old ? Math.max(0.5, Math.min(XF, (old.el.duration || XF) - old.el.currentTime)) : 1.5;
      tr.g.gain.setValueCurveAtTime(curve((x) => Math.sin(x * Math.PI / 2)), t, dur);
      if (old) { old.g.gain.cancelScheduledValues(t); old.g.gain.setValueCurveAtTime(curve((x) => Math.cos(x * Math.PI / 2)), t, dur); tr.fadeEnd = t + dur; mf.nxt = tr; } else mf.cur = tr;
      el.onplaying = () => {
        mf.fails = 0;
        if (mf.blocked) { mf.blocked = false; announceChange(); }
        if (!tr.announced) { tr.announced = true; announce(url); }
      };
      el.onended = () => { if (mf.cur === tr) { killTrack(tr); mf.cur = null; } };
      el.onerror = () => { mf.fails++; mf.retryAt = ctx.currentTime + Math.min(30, mf.fails * 2); if (mf.nxt === tr) { mf.nxt = null; if (old && !old.dead) { old.g.gain.cancelScheduledValues(ctx.currentTime); old.g.gain.value = 1; } } else if (mf.cur === tr) mf.cur = null; killTrack(tr); };
      mf.last = url;
      if (ctx.state === 'running') playTrack(tr);
    } finally { mf.busy = false; }
  }
  function fileTick() {
    if (!ctx || !fileBus) return;
    // Prepare the opener even when autoplay is blocked, so the gesture can play it synchronously.
    if (fileMode() && musicEnabled() && !mf.opened) advance();
    const now = ctx.currentTime, want = fileMode() && musicEnabled() && ctx.state === 'running';
    fileBus.gain.setTargetAtTime(want ? 0.8 * S.musVol * (1 - 0.45 * smooth(0, 0.7, st.duck)) : 0, now, 0.12);
    const live = [mf.cur, mf.nxt].filter(Boolean);
    if (!want) { if (!mf.off) mf.off = now; else if (now - mf.off > 0.7) for (const tr of live) if (!tr.el.paused) tr.el.pause(); return; }
    if (mf.off) mf.off = 0;
    if (mf.blocked) return;
    for (const tr of live) if (tr.el.paused && !tr.el.ended) playTrack(tr);
    if (mf.nxt && now >= mf.nxt.fadeEnd) { killTrack(mf.cur); mf.cur = mf.nxt; mf.nxt = null; }
    else if (!mf.cur && !mf.nxt && now >= mf.retryAt) advance();
    else if (mf.cur && !mf.nxt && Number.isFinite(mf.cur.el.duration) && mf.cur.el.duration - mf.cur.el.currentTime <= XF && now >= mf.retryAt) advance();
  }

  // ---------------------------------------------------------------- sound effects
  // each effect receives its start time, an intensity-ish value v and the destination node
  const FX = {
    start: (t, v, out) => { // power-up sting so you know the sound is live
      voice(t, 0.9, 0.5, 0.01, out, (g) => noise(t, 0.9, g, 'bandpass', 200, 5000, 1.4));
      voice(t + 0.55, 0.9, 0.9, 0.004, out, (g) => osc('sine', 110, t + 0.55, 0.8, g, 36));
      voice(t + 0.55, 0.7, 0.22, 0.004, out, (g) => { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3600; lp.connect(g); for (const m of [62, 65, 69, 72]) osc('sawtooth', mtof(m), t + 0.55, 0.7, lp, 0, 6); });
    },
    throw: (t, c, out) => {
      const ov = solarThrow(c), ot = !ov && c > 1.05;
      c = clamp(c, 0, 1);
      voice(t, 0.3, 0.5, 0.01, out, (g) => noise(t, 0.3, g, 'bandpass', 500, 3200 * (0.7 + c), 1.5));
      voice(t, 0.34, 0.3, 0.004, out, (g) => { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200; lp.connect(g); osc('sawtooth', 2600 + c * 1200, t, 0.3, lp, 260); osc('square', 1300 + c * 600, t, 0.3, lp, 130); });
      voice(t, 0.22, 0.7 + c * 0.35, 0.002, out, (g) => osc('sine', 170, t, 0.2, g, 44));
      if (ot) voice(t, 0.18, 0.42, 0.002, out, (g) => { osc('triangle', 1760, t, 0.16, g, 880); osc('sine', 2640, t, 0.12, g, 1320); }); // electric snap on a foosball one-timer rocket!
      if (ov) { // blazing Solar Overcharge thunder-crackle boom!
        voice(t, 0.38, 0.78, 0.002, out, (g) => osc('sine', 135, t, 0.36, g, 32));
        voice(t, 0.26, 0.5, 0.003, out, (g) => { osc('sawtooth', 1480, t, 0.24, g, 420); osc('triangle', 2220, t, 0.18, g, 880); });
        voice(t, 0.34, 0.45, 0.006, out, (g) => noise(t, 0.34, g, 'bandpass', 900, 4800, 1.1));
      }
    },
    overcharge: (t, v, out) => { // crisp rising ignition ping when the 0.28s fiery sweet-spot opens!
      voice(t, 0.18, 0.34, 0.004, out, (g) => { osc('sine', 880, t, 0.16, g, 1760); osc('triangle', 1320, t, 0.14, g, 2640); });
    },
    shoe: (t, speed, out) => {
      const pitch = 930 + Math.random() * 350, force = clamp(speed / 10, .5, 1);
      voice(t, .095, .105 * force, .004, out, g => noise(t, .1, g, 'bandpass', pitch, pitch * 1.45, 12));
      voice(t + .022, .078, .055 * force, .006, out, g => osc('sine', pitch * 1.18, t + .022, .08, g, pitch * .86));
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
    juke: (t, v, out) => {
      voice(t, 0.16, 0.42, 0.004, out, (g) => noise(t, 0.16, g, 'bandpass', 750, 2800, 1.8));
      voice(t, 0.15, 0.34, 0.003, out, (g) => osc('triangle', 360, t, 0.14, g, 980));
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
  const COOL = { shoe: .42, wall: 0.05, thud: 0.07, field: 0.06, grab: 0.05, stun: 0.04, discHit: 0.04, throw: 0.03, overcharge: 0.18, boost: 0.05, juke: 0.05, block: 0.05, parry: 0.05, counter: 0.1, goal: 1.5, start: 3.5, crowd_ooh: 3.2, ui_click: 0.03, ui_confirm: 0.2, countdown: 0.15, mg_star: 0.04, mg_save: 0.06 };
  const CENTER_SOUNDS = new Set(['goal', 'start', 'crowd_roar', 'crowd_ooh', 'ui_click', 'ui_confirm', 'countdown', 'mg_star', 'mg_save']);
  const VARIANCE_SOUNDS = new Set(['throw', 'grab', 'wall', 'thud', 'field', 'juke', 'boost', 'discHit']);

  // play a named effect at a world position; panned and softened by distance from the human player
  function play(name, x = 0, y = 0, v = 0) {
    if (!ctx || S.muted || !S.sfxOn || S.sfxVol < 0.01 || voices > 28) return;
    const hasSample = Boolean(pack.defs[name]);
    if (!hasSample && !FX[name]) return;
    const t = ctx.currentTime;
    if (lastPlay[name] && t - lastPlay[name] < (COOL[name] || 0.03)) return; lastPlay[name] = t;
    const dx = x - st.lx, dy = y - st.ly, d = Math.hypot(dx, dy), big = CENTER_SOUNDS.has(name);
    const vol = big ? 1 : 0.34 + 0.66 / (1 + (d / 18) ** 2), pan = big ? 0 : clamp((st.sideline ? -dy : dx) / 16, -1, 1) * 0.85;
    const isCrowd = name === 'crowd_roar' || name === 'crowd_ooh';
    const g = gainNode(vol * S.sfxVol);
    const p = !big && ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (p) { p.pan.value = pan; g.connect(p); p.connect(isCrowd ? crowdBus : sfxBus); if (!isCrowd) p.connect(sfxSend); }
    else { g.connect(isCrowd ? crowdBus : sfxBus); if (!isCrowd && name !== 'ui_click') g.connect(sfxSend); }
    voices++;
    setTimeout(() => { voices--; try { g.disconnect(); p?.disconnect(); } catch { /* already disconnected */ } }, name === 'goal' || isCrowd ? 4500 : 1400);

    const t0 = t + 0.004;
    const jitter = VARIANCE_SOUNDS.has(name) ? (0.97 + Math.random() * 0.06) : 1;
    let handled = false;

    if (pack.ready) {
      if (name === 'throw') {
        const ov = solarThrow(v), ot = !ov && v > 1.05;
        const okRel = playSampleDef('throw', t0, g, { gainScale: 0.92, pitchMul: jitter * (0.96 + clamp(v, 0, 1) * 0.1) });
        if (ov) handled = playSampleDef('throw_overcharge', t0, g, { gainScale: 0.95, delaySec: 0.015 }) || okRel;
        else if (ot) handled = playSampleDef('throw_onetimer', t0, g, { gainScale: 0.92, delaySec: 0.015 }) || okRel;
        else handled = okRel;
      } else if (name === 'goal') {
        const okHorn = playSampleDef('goal', t0, g, { gainScale: 0.92 });
        const cg = gainNode(0.48 * S.sfxVol, crowdBus);
        const okCrowd = playSampleDef('crowd_roar', t0, cg, { gainScale: 1, delaySec: 0.1 });
        setTimeout(() => { try { cg.disconnect(); } catch { /* ignore */ } }, 4600);
        if (okCrowd) st.goalRoarT = 3.4;
        handled = okHorn || okCrowd;
      } else if (name === 'grab' && v > 0) {
        const force = clamp(v / 35, 0, 1);
        handled = playSampleDef('grab', t0, g, { gainScale: .64 + force * .4, pitchMul: jitter * (1.06 - force * .14) });
      } else if (name === 'wall') {
        const k = clamp(v > 0 ? v / 22 : 0.7, 0.28, 1.05);
        handled = playSampleDef('wall', t0, g, { gainScale: k, pitchMul: jitter * (0.94 + k * 0.12) });
      } else if (name === 'thud') {
        const k = clamp(v > 0 ? v / 14 : 0.65, 0.25, 0.95);
        handled = playSampleDef('thud', t0, g, { gainScale: k, pitchMul: jitter });
      } else if (name === 'ui_click') {
        handled = playSampleDef('ui_click', t0, g, { gainScale: clamp(v > 0 ? v : 0.55, 0.25, 0.85) });
      } else if (name === 'mg_star' || name === 'mg_save' || name === 'countdown') {
        const stepPitch = v > 0 ? Math.pow(2, Math.min(8, v) / 12) : 1;
        handled = playSampleDef(name, t0, g, { gainScale: 0.82, pitchMul: stepPitch });
      } else {
        handled = playSampleDef(name, t0, g, { gainScale: 0.9, pitchMul: jitter });
      }
    }

    if (!handled && FX[name]) FX[name](t0, v, g);

    // Reactive AAA crowd gasp ("OHHHH!") when a clutch parry, counter-stun, or force-field block breaks redzone tension!
    if ((name === 'parry' || name === 'counter' || (name === 'field' && Math.abs(y) > 22)) && (Math.abs(y) > 19 || st.redzone > 0.35)) {
      if (pack.ready && (!lastPlay.crowd_ooh || t - lastPlay.crowd_ooh >= COOL.crowd_ooh)) {
        lastPlay.crowd_ooh = t;
        const og = gainNode(0.36 * S.sfxVol, crowdBus);
        playSampleDef('crowd_ooh', t0, og, { gainScale: 1, delaySec: 0.08 });
        setTimeout(() => { try { og.disconnect(); } catch { /* ignore */ } }, 3200);
      }
    }

    if (name === 'goal') { st.heat = 1.4; st.duck = 1; st.redzone = 0; }
    else if (name === 'stun' || name === 'discHit' || name === 'counter') st.heat = Math.min(1.2, st.heat + 0.22);
    else if (name === 'parry') st.heat = Math.min(1.2, st.heat + 0.12);
  }

  // ---------------------------------------------------------------- music
  // the kick also pumps the bass/chord bus (sidechain), which is what makes the groove breathe
  const pump = (t, depth = 0.22) => { const g = sideBus.gain; g.setValueAtTime(depth, t); g.linearRampToValueAtTime(1, t + STEP * 3.4); };
  const kick = (t, k) => {
    const o = gainNode(0, L.kick); env(o, t, 0.001, 1.0 * k, 0.3); osc('sine', 190, t, 0.1, o, 46);
    const c = gainNode(0, L.kick); env(c, t, 0.0008, 0.38 * k, 0.014); noise(t, 0.016, c, 'highpass', 2600);
    pump(t);
  };
  const clap = (t, k) => { for (const dt of [0, 0.011, 0.022]) { const o = gainNode(0, L.clap); env(o, t + dt, 0.001, 0.4 * k, dt === 0.022 ? 0.17 : 0.025); noise(t + dt, 0.18, o, 'bandpass', 1500, 0, 1.1); } };
  const hat = (t, k, open) => { const o = gainNode(0, L.hat); env(o, t, 0.001, 0.2 * k, open ? 0.2 : 0.04); noise(t, open ? 0.2 : 0.05, o, 'highpass', open ? 7000 : 9000); };
  const padChord = (t, c, dur) => {
    for (const iv of c.q) {
      const m = c.r - 12 + iv, g = gainNode(0, padFilter);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06, t + 0.8); g.gain.setValueAtTime(0.06, t + dur - 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.4);
      for (const d of [-8, 8]) osc('sawtooth', mtof(m), t, dur + 0.5, g, 0, d);
    }
  };
  // funky bass: a sine sub under a snarling filtered saw whose filter snaps open on every note
  const bassNote = (t, m, dur) => {
    const sub = gainNode(0, L.bass); env(sub, t, 0.004, 0.55, dur); osc('sine', mtof(m), t, dur, sub);
    const g = gainNode(0, L.bass); env(g, t, 0.003, 0.34, dur);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 6; lp.frequency.setValueAtTime(2600, t); lp.frequency.exponentialRampToValueAtTime(260, t + dur); lp.connect(g);
    osc('sawtooth', mtof(m + 12), t, dur, lp); osc('square', mtof(m + 12), t, dur, lp, 0, 6);
  };
  // chord stab: a short, bright, filter-chopped chord
  const stab = (t, c, vel) => {
    const g = gainNode(0, L.stab); env(g, t, 0.002, 0.11 * vel, STEP * 1.5); g.connect(delayIn);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 3; lp.frequency.setValueAtTime(4800, t); lp.frequency.exponentialRampToValueAtTime(700, t + STEP * 1.4); lp.connect(g);
    for (const iv of c.q) for (const d of [-10, 10]) osc('sawtooth', mtof(c.r + iv), t, STEP * 1.6, lp, 0, d);
  };
  const arpNote = (t, m) => {
    const g = gainNode(0, L.arp); env(g, t, 0.002, 0.1, 0.13); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 5; lp.frequency.setValueAtTime(3800, t); lp.frequency.exponentialRampToValueAtTime(600, t + 0.12); lp.connect(g); g.connect(delayIn);
    osc('square', mtof(m), t, 0.14, lp); osc('sawtooth', mtof(m) * 1.004, t, 0.14, lp);
  };
  // robot-voice lead: a saw pushed through two vowel-like band filters, stepping between "ah" and "oh"
  const VOWELS = [[780, 1250], [420, 880]];
  const leadNote = (t, m, len, vowel) => {
    const dur = len * STEP * 0.92, g = gainNode(0, L.lead); env(g, t, 0.01, 0.22, dur); g.connect(delayIn);
    for (const [fc, q] of [[VOWELS[vowel][0], 6], [VOWELS[vowel][1], 7]]) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fc; bp.Q.value = q; bp.connect(g);
      for (const d of [-6, 6]) osc('sawtooth', mtof(m), t, dur, bp, 0, d);
    }
    const body = gainNode(0.5, g), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800; lp.connect(body); osc('square', mtof(m), t, dur, lp);
  };

  function schedule() {
    if (!ctx || S.muted || !S.musOn || S.musVol < 0.01 || fileMode()) { if (ctx) nextStep = Math.max(nextStep, ctx.currentTime); return; }
    if (ctx.state !== 'running') { nextStep = Math.max(nextStep, ctx.currentTime); return; }
    const I = st.intensity;
    while (nextStep < ctx.currentTime + 0.2) {
      const t = nextStep, n = stepN, bar = Math.floor(n / 16) % 8, s = n % 16, c = CHORDS[Math.floor(bar / 2)], s32 = n % 32;
      if (s32 === 0) padChord(t, c, STEP * 32);
      // four on the floor
      if (L.kick.gain.value > 0.02 && s % 4 === 0) kick(t, s === 0 ? 1 : 0.9);
      else if (s % 4 === 0) pump(t, 0.5);
      if (L.clap.gain.value > 0.02 && (s === 4 || s === 12)) clap(t, 1);
      if (L.hat.gain.value > 0.02) { if (s % 4 === 2) hat(t, 1, true); else if (s % 2 === 1 && I > 0.55) hat(t, 0.4, false); else if (s % 4 === 0 && I > 0.4) hat(t, 0.25, false); }
      // bass: root on the one, then bounce between octave and fifth
      if (L.bass.gain.value > 0.02) {
        const r = c.r - 24, notes = { 0: r, 3: r + 12, 6: r, 8: r + 7, 10: r + 12, 12: r, 14: r + 5 };
        if (s in notes && (s < 12 || I > 0.3)) bassNote(t, notes[s] < 31 ? notes[s] + 12 : notes[s], STEP * (s === 0 ? 2.6 : 1.7));
      }
      if (L.stab.gain.value > 0.02 && (s === 2 || s === 6 || s === 10 || (I > 0.7 && s === 13))) stab(t, c, s === 2 ? 1 : 0.8);
      if (L.arp.gain.value > 0.02) { const tones = TONES(c), idx = [0, 2, 4, 2, 1, 3, 5, 3][s % 8]; arpNote(t, c.r + 12 + tones[idx]); }
      if (L.lead.gain.value > 0.02) for (const [ls, ti, len, vw] of LEAD) if (ls === s32) leadNote(t, c.r + 12 + TONES(c)[ti], len, vw);
      // snare-roll riser into the last bar of a phrase when the action is hot
      if (bar === 7 && s >= 8 && I > 0.5 && L.clap.gain.value > 0.02 && s % 2 === 0) clap(t, 0.3 + (s - 8) * 0.06);
      nextStep += STEP; stepN++;
    }
  }

  // ---------------------------------------------------------------- per-frame update
  // s: { discX, discY, discVx, discVy, discSpeed, discSpin, discAirborne, hx, hy, play (round live), menu }
  function update(dt, s) {
    if (!ctx) return;
    st.lx = s.hx || 0; st.ly = s.hy || 0; st.sideline = s.sideline;
    st.heat = Math.max(0, st.heat - dt * (st.heat > 1 ? 0.25 : 0.08));
    st.duck = Math.max(0, st.duck - dt * 0.5);
    st.goalRoarT = Math.max(0, st.goalRoarT - dt);
    const prox = smooth(19, 35, Math.abs(s.discY || 0)), sp = clamp((s.discSpeed || 0) / 30, 0, 1);
    const rzTarget = s.play && !s.menu ? clamp(prox * (0.65 + sp * 0.35), 0, 1) : 0;
    st.redzone += (rzTarget - st.redzone) * (1 - Math.exp(-dt * (rzTarget > st.redzone ? 2.4 : 1.5)));
    const target = clamp((s.play ? 0.3 : 0.34) + prox * 0.36 + sp * 0.16 + st.heat * 0.45, 0, 1);
    st.intensity += (target - st.intensity) * (1 - Math.exp(-dt * 1.6));
    const t = ctx.currentTime, I = st.intensity;
    const sfxLive = !S.muted && S.sfxOn && S.sfxVol >= 0.01 && ctx.state === 'running';

    // 3-part physical Disc Flight loops: spinning core hum + aerodynamic air disruption slice (with real Doppler + stereo pan!)
    const airborne = sfxLive && s.play && !s.menu && s.discAirborne && (s.discSpeed || 0) > 1.5;
    if (loops.humGain || loops.windGain) {
      if (airborne) {
        const dx = (s.discX || 0) - st.lx, dy = (s.discY || 0) - st.ly, dist = Math.hypot(dx, dy);
        const att = 0.24 + 0.76 / (1 + (dist / 16) ** 2);
        const pan = clamp((st.sideline ? -dy : dx) / 15, -1, 1) * 0.86;
        const vRad = dist > 0.4 ? (dx * (s.discVx || 0) + dy * (s.discVy || 0)) / dist : 0;
        const doppler = clamp(1 - vRad / 115, 0.84, 1.18); // pitches up approaching, drops passing!
        const spin = clamp(Math.abs(s.discSpin || 0) / 7, 0, 1);
        if (loops.discPan?.pan) loops.discPan.pan.setTargetAtTime(pan, t, 0.03);
        if (loops.humSrc && loops.humGain) {
          loops.humSrc.playbackRate.setTargetAtTime((0.76 + sp * 0.66) * doppler, t, 0.04);
          loops.humGain.gain.setTargetAtTime((0.12 + sp * 0.32) * att * S.sfxVol, t, 0.045);
        }
        if (loops.windSrc && loops.windGain && loops.windLp) {
          loops.windSrc.playbackRate.setTargetAtTime((0.82 + sp * 0.54 + spin * 0.14) * doppler, t, 0.04);
          loops.windLp.frequency.setTargetAtTime(680 + clamp(sp * 0.85 + spin * 0.25, 0, 1) * 6400, t, 0.045);
          loops.windGain.gain.setTargetAtTime(smooth(0.16, 0.95, sp + spin * 0.2) * 0.42 * att * S.sfxVol, t, 0.045);
        }
      } else {
        if (loops.humGain) loops.humGain.gain.setTargetAtTime(0, t, 0.035);
        if (loops.windGain) loops.windGain.gain.setTargetAtTime(0, t, 0.035);
      }
    }

    // 4-piece Reactive AAA Stadium Crowd loops: subtle ambient bed + smooth Redzone Tension swell (completely silent whenever menu UI is visible!)
    if (loops.bedGain || loops.hypeGain) {
      const roarDuck = st.goalRoarT > 0 ? 0.35 : 1;
      const bedLvl = sfxLive && !s.menu ? 0.075 * S.sfxVol * roarDuck * (1 - st.redzone * 0.35) : 0;
      const hypeLvl = sfxLive && s.play && !s.menu ? st.redzone * 0.18 * S.sfxVol * roarDuck : 0;
      if (loops.bedGain) loops.bedGain.gain.setTargetAtTime(bedLvl, t, 0.18);
      if (loops.hypeGain) loops.hypeGain.gain.setTargetAtTime(hypeLvl, t, 0.16);
    }

    if (t - lastLayerSet > 0.2) {
      lastLayerSet = t; const k = 0.5;
      L.pad.gain.setTargetAtTime(0.7 + I * 0.4, t, k); padFilter.frequency.setTargetAtTime(500 + I * 2600, t, 0.6);
      L.kick.gain.setTargetAtTime(0.7 + 0.3 * smooth(0.2, 0.45, I), t, k); L.hat.gain.setTargetAtTime(smooth(0.22, 0.4, I) * 0.9, t, k);
      L.clap.gain.setTargetAtTime(smooth(0.38, 0.54, I) * 0.9, t, k); L.bass.gain.setTargetAtTime(smooth(0.12, 0.3, I) * 1.0, t, k);
      L.stab.gain.setTargetAtTime(smooth(0.34, 0.5, I), t, k); L.arp.gain.setTargetAtTime(smooth(0.5, 0.66, I) * 0.9, t, k);
      L.lead.gain.setTargetAtTime(smooth(0.74, 0.88, I) * 0.9, t, k);
      // calm play is slightly muffled; the filter opens as the action heats up
      musLp.frequency.setTargetAtTime(S.muted ? 400 : 2400 + 14000 * smooth(0.2, 0.8, I) - 1800 * smooth(0, 0.7, st.duck), t, 0.35);
      musBus.gain.setTargetAtTime(S.muted || !S.musOn || fileMode() ? 0 : 0.8 * S.musVol * (1 - 0.6 * smooth(0, 0.7, st.duck)), t, 0.12);
    }
  }

  function setMuted(m) { S.muted = m; try { localStorage.setItem('ll-mute2', m ? '1' : '0'); } catch { /* ignore */ } if (ctx) master.gain.setTargetAtTime(m ? 0 : S.vol, ctx.currentTime, 0.05); try { window.dispatchEvent(new Event('ll-audio')); } catch { /* no window events */ } }
  // the app switches effects on for matches / watch mode without touching the player's own choice
  const announceChange = () => { try { window.dispatchEvent(new Event('ll-audio')); } catch { /* no window events */ } };
  function setSfxAuto(on) { if (S.sfxTouched || S.sfxOn === !!on) return; S.sfxOn = !!on; lastLayerSet = 0; announceChange(); }
  function setting(k, v) { if (!(k in S) || k === 'muted' || typeof v !== typeof S[k]) return; S[k] = v; if (k === 'sfxOn') S.sfxTouched = true; if (k === 'sfxVol' || k === 'musVol') S.volTouched = true; try { localStorage.setItem('ll-audio3', JSON.stringify(S)); } catch { /* ignore */ } lastLayerSet = 0; announceChange(); } // lastLayerSet = 0 re-applies the levels on the very next frame
  // peak and RMS of what is actually leaving the speakers (diagnostics)
  function level() { if (!meter) return { peak: 0, rms: 0 }; const d = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(d); let pk = 0, sq = 0; for (const v of d) { pk = Math.max(pk, Math.abs(v)); sq += v * v; } return { peak: pk, rms: Math.sqrt(sq / d.length) }; }
  return { unlock, play, update, setMuted, setting, setSfxAuto, get settings() { return { ...S }; }, get music() { return mf; }, get pack() { return pack; }, level, get muted() { return S.muted; }, get ready() { return !!ctx; }, get running() { return !!ctx && ctx.state === 'running'; }, get intensity() { return st.intensity; }, get ctx() { return ctx; }, get layers() { return L; } };
}
