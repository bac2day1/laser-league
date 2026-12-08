// Bank Shot Lab — Loading-Screen Neon Disc Playground:
// 1) Curve / Spin Shots (Q/E, Mouse Wheel, or on-screen Curve L/R pills + live curved laser preview!)
// 2) 9-Hole Par & Medal Challenge (Gold / Silver / Bronze scorecard saved straight to Records!)
// 3) Moving Catch Drones (Pass-and-Catch rhythm mode: bank/curve/lead-pass into a sprinting teammate drone!)
// Stays open after 3D arena/shaders finish pre-warming until the player clicks ENTER ARENA.

import { recordLabResult, loadRecords } from './records.js';

const COLORS = ['#19e3ff', '#ff8a1f', '#9a7bff', '#ffd23f'];
const NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
const LAB_CURVE_K = 2.05; // crisp visual Magnus banana-bend in px-space (mirrors real 3D game curve feel)

function makeSynth() {
  let ctx = null;
  const ensure = () => {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) try { ctx = new AC(); } catch { /* ignore */ }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  };
  const tone = (freq, dur = 0.09, type = 'triangle', vol = 0.08, slide = 1) => {
    const c = ensure(); if (!c) return;
    const now = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, now);
    if (slide !== 1) o.frequency.exponentialRampToValueAtTime(Math.max(60, freq * slide), now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g); g.connect(c.destination);
    o.start(now); o.stop(now + dur + 0.02);
  };
  return {
    unlock: ensure,
    launch(p, curved) { tone(curved ? 260 + p * 220 : 190 + p * 180, 0.12, curved ? 'sine' : 'sawtooth', 0.065, curved ? 1.95 : 1.75); },
    bounce(n, boost = false) {
      const f = NOTES[Math.min(NOTES.length - 1, n)] * (boost ? 1.25 : 1);
      tone(f, 0.1, 'triangle', 0.09, 1.06);
    },
    star() { tone(987.77, 0.08, 'sine', 0.08, 1.33); },
    catch() { tone(440, 0.07, 'sine', 0.07, 1.5); },
    droneCatch(combo) {
      const base = NOTES[Math.min(NOTES.length - 1, Math.max(0, combo - 1))];
      tone(base, 0.1, 'triangle', 0.09, 1.15);
      setTimeout(() => tone(base * 1.5, 0.14, 'sine', 0.08, 1.04), 55);
    },
    boost() { tone(330, 0.14, 'sawtooth', 0.07, 2.1); },
    goal(banks, gold) {
      const chord = gold ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : banks >= 2 ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99];
      chord.forEach((f, i) => setTimeout(() => tone(f, 0.28, 'triangle', 0.09, 1.02), i * 52));
    },
  };
}

function segClosest(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  const cx = ax + dx * t, cy = ay + dy * t;
  return { cx, cy, d: Math.hypot(px - cx, py - cy), t };
}

export function mountBootGame(parent = document.body) {
  const el = document.createElement('div');
  el.id = 'll-boot';
  el.innerHTML = `
    <canvas class="boot-cv"></canvas>
    <div class="boot-top">
      <div class="boot-brand">
        <span class="boot-logo">LASER LEAGUE</span>
        <span class="boot-hole">WARM-UP · SINGLE BANK</span>
      </div>
      <div class="boot-stats">
        <span class="boot-chip" data-k="score">SCORE <b>0</b></span>
        <span class="boot-chip" data-k="streak">STREAK <b>0</b></span>
        <span class="boot-chip" data-k="try">TRY <b>1/2</b></span>
        <span class="boot-curve" title="Curve spin: Q / E, Scroll Wheel, or click L/R">
          <button class="boot-cbtn" data-spin="-1">⟲ L</button>
          <button class="boot-cbtn mid" data-spin="0">CURVE 0%</button>
          <button class="boot-cbtn" data-spin="1">R ⟳</button>
        </span>
        <button class="boot-pill" data-act="recall" title="Instant Recall (Space)">RECALL</button>
        <button class="boot-pill" data-act="next" title="Next Hole (N)">NEXT</button>
      </div>
      <div class="boot-load">
        <div class="boot-prog">
          <div class="boot-sub">Loading 3D arena…</div>
          <div class="boot-bar"><div class="boot-fill"></div></div>
        </div>
        <button class="boot-pill boot-mg" data-act="arcade" hidden>MINI-GAMES</button>
        <button class="boot-go">ENTER ARENA</button>
      </div>
    </div>
    <div class="boot-card" aria-label="9-Hole Scorecard"></div>
    <div class="boot-round" hidden>
      <div class="br-kicker">9-HOLE CHALLENGE COMPLETE</div>
      <div class="br-score">0</div>
      <div class="br-medals"></div>
      <div class="br-rec"></div>
      <div class="br-btns">
        <button class="br-again">PLAY 9 AGAIN</button>
        <button class="br-drones">TRY CATCH DRONES</button>
      </div>
    </div>
    <div class="boot-hint">Pull back to aim · <b>Q / E</b> or <b>Scroll Wheel</b> to curve · Click or <b>SPACE</b> for instant recall</div>
  `;
  parent.appendChild(el);

  const bcv = el.querySelector('.boot-cv');
  const bg = bcv.getContext('2d');
  const topBar = el.querySelector('.boot-top');
  const fill = el.querySelector('.boot-fill');
  const sub = el.querySelector('.boot-sub');
  const holeEl = el.querySelector('.boot-hole');
  const scoreEl = el.querySelector('[data-k="score"] b');
  const streakEl = el.querySelector('[data-k="streak"] b');
  const tryChip = el.querySelector('[data-k="try"]');
  const spinMid = el.querySelector('.boot-cbtn.mid');
  const cardEl = el.querySelector('.boot-card');
  const roundEl = el.querySelector('.boot-round');
  const goBtn = el.querySelector('.boot-go');
  const mgBtn = el.querySelector('.boot-mg');
  const progBox = el.querySelector('.boot-prog');
  const hintEl = el.querySelector('.boot-hint');
  const sfx = makeSynth();

  let bw = 0, bh = 0, bdpr = 1, alive = true, hidden = false, raf = 0, lastT = performance.now();
  let pad = { x: 40, y: 84, w: 800, h: 500 };
  let mode = 'puzzle'; // 'puzzle' | 'drones' | 'free'
  let ready = false;

  // 9-Hole Challenge state
  let holeIdx = 0, roundScore = 0, streak = 0, tries = 1, shotBanks = 0, shotUsedCurve = false;
  let medals = Array(9).fill(null); // null | 'gold' | 'silver' | 'bronze'
  // Catch Drones state
  let droneScore = 0, droneCombo = 0, droneBest = loadRecords().labDroneCombo || 0;
  let drone = null, droneCourse = null, returnPass = null;
  // Shared physics/visual state
  let dialSpin = 0; // -1..+1 player-selected curve spin (persists on tee until changed!)
  let spin = 0, colI = 0, idleSlowT = 0, nextHoleTimer = 0;
  const heldKeys = new Set();

  // Disc state: 'tee' | 'aim' | 'fly' | 'recall' | 'scored' | 'return'
  const disc = { x: 200, y: 300, vx: 0, vy: 0, spin: 0, r: 19, state: 'tee', trail: [] };
  const drag = { on: false, pid: -1, sx: 0, sy: 0, x: 0, y: 0, hist: [], mode: 'sling' };
  const sparks = [], rings = [], pops = [];
  let course = null;

  const burst = (x, y, col, n = 16, maxR = 95) => {
    rings.push({ x, y, r: 10, max: maxR, a: 1, col });
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, s = 90 + Math.random() * 340;
      sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.35 + Math.random() * 0.35, max: 0.7, col });
    }
  };
  const popText = (x, y, text, col = '#ffd23f', big = false) => {
    pops.push({ x, y, text, col, life: big ? 1.3 : 0.9, max: big ? 1.3 : 0.9, big });
  };

  function setSpin(val) {
    dialSpin = Math.max(-1, Math.min(1, Math.round(val * 100) / 100));
    const pct = Math.round(Math.abs(dialSpin) * 100);
    const dir = dialSpin < -0.05 ? '⟲ ' : dialSpin > 0.05 ? '⟳ ' : '';
    spinMid.textContent = pct ? `${dir}${pct}%` : 'CURVE 0%';
    spinMid.classList.toggle('hot', pct >= 15);
  }

  function renderScorecard() {
    cardEl.hidden = mode !== 'puzzle';
    if (mode !== 'puzzle') return;
    cardEl.innerHTML = medals.map((m, i) => {
      const cur = i === holeIdx ? ' cur' : '';
      const cls = m ? ` ${m}` : '';
      const sym = m === 'gold' ? '🥇' : m === 'silver' ? '🥈' : m === 'bronze' ? '🥉' : String(i + 1);
      return `<span class="bc-pip${cur}${cls}" title="Hole ${i + 1}">${sym}</span>`;
    }).join('');
  }

  // 9 distinct escalating procedural geometry + curve holes!
  function buildCourse(idx) {
    const { x, y, w, h } = pad;
    const cx = x + w * 0.5, cy = y + h * 0.5;
    const flip = idx % 2 === 1 ? -1 : 1;
    const seg = (x1, y1, x2, y2, kind = 'wall') => ({ x1, y1, x2, y2, kind, flash: 0 });
    const bmp = (bx, by, r, moving = null) => ({ x: bx, y: by, bx, by, r, flash: 0, moving });
    const star = (sx, sy) => ({ x: sx, y: sy, r: 13, got: false, pulse: Math.random() * 6.28 });
    const boost = (bx, by, bw0, bh0, dx, dy) => ({ x: bx, y: by, w: bw0, h: bh0, dx, dy, flash: 0 });

    const rDisc = Math.max(15, Math.min(20, Math.min(w, h) * 0.031));
    disc.r = rDisc;

    const tee = { x: x + w * 0.13, y: cy, r: rDisc * 1.9 };
    const goal = { x: x + w * 0.87, y: cy, r: rDisc * 1.65, pulse: 0 };
    const walls = [], bumpers = [], stars = [], pads = [];
    let name = 'SINGLE BANK', par = 2, curveHint = 0;

    const hNum = idx % 9;
    if (hNum === 0) {
      name = 'SINGLE BANK'; par = 2;
      tee.y = cy + h * 0.12; goal.y = cy + h * 0.12;
      walls.push(seg(cx, cy - h * 0.25, cx, cy + h * 0.27, 'field'));
      stars.push(star(cx, y + h * 0.12));
    } else if (hNum === 1) {
      // Dedicated Curve-Shot Showcase Hole! Bend right around the force field into the goal!
      name = 'BANANA CURVE'; par = 2; curveHint = 0.72;
      tee.y = cy + h * 0.06; goal.y = cy + h * 0.06;
      walls.push(seg(cx + w * 0.02, cy - h * 0.16, cx + w * 0.02, cy + h * 0.28, 'field'));
      bumpers.push(bmp(x + w * 0.72, cy + h * 0.26, rDisc * 1.25));
      stars.push(star(cx + w * 0.02, cy - h * 0.28));
    } else if (hNum === 2) {
      name = 'PRISM RICOCHET'; par = 2;
      tee.y = cy + h * 0.22; goal.y = cy - h * 0.22;
      walls.push(seg(cx - w * 0.06, cy - h * 0.18, cx - w * 0.06, cy + h * 0.18, 'field'));
      walls.push(seg(cx - w * 0.15, y + h * 0.2, cx + w * 0.15, y + h * 0.09, 'prism'));
      bumpers.push(bmp(x + w * 0.68, cy + h * 0.04, rDisc * 1.35));
      stars.push(star(cx + w * 0.05, y + h * 0.23));
    } else if (hNum === 3) {
      name = 'THE CHICANE'; par = 3;
      tee.y = cy - h * 0.24; goal.y = cy + h * 0.24;
      walls.push(seg(x + w * 0.38, y, x + w * 0.38, y + h * 0.64, 'wall'));
      walls.push(seg(x + w * 0.64, y + h * 0.36, x + w * 0.64, y + h, 'wall'));
      stars.push(star(x + w * 0.51, cy));
    } else if (hNum === 4) {
      name = 'TURBO SLINGSHOT'; par = 2;
      tee.y = cy + h * 0.25; goal.y = cy - h * 0.22;
      walls.push(seg(x + w * 0.48, cy - h * 0.06, x + w * 0.48, cy + h * 0.34, 'field'));
      pads.push(boost(cx - w * 0.13, cy - h * 0.28, w * 0.26, h * 0.14, 1, 0));
      bumpers.push(bmp(x + w * 0.66, cy + h * 0.08, rDisc * 1.25));
      stars.push(star(cx + w * 0.11, cy - h * 0.21));
    } else if (hNum === 5) {
      name = 'GOAL SHIELD WRAP'; par = 3;
      tee.y = cy; goal.x = x + w * 0.83; goal.y = cy;
      walls.push(seg(x + w * 0.71, cy - h * 0.24, x + w * 0.71, cy + h * 0.24, 'field'));
      bumpers.push(bmp(x + w * 0.43, cy - h * 0.19, rDisc * 1.2));
      bumpers.push(bmp(x + w * 0.43, cy + h * 0.19, rDisc * 1.2));
      stars.push(star(x + w * 0.83, y + h * 0.14));
      stars.push(star(x + w * 0.83, y + h * 0.86));
    } else if (hNum === 6) {
      name = 'KEEPER DRONE'; par = 2;
      tee.y = cy; goal.y = cy;
      bumpers.push(bmp(x + w * 0.71, cy, rDisc * 1.45, { amp: h * 0.26, speed: 1.85, phase: 0.4 }));
      walls.push(seg(x + w * 0.4, y + h * 0.05, x + w * 0.54, y + h * 0.2, 'prism'));
      walls.push(seg(x + w * 0.4, y + h * 0.95, x + w * 0.54, y + h * 0.8, 'prism'));
      stars.push(star(x + w * 0.56, y + h * 0.14));
    } else if (hNum === 7) {
      name = 'S-CURVE SLALOM'; par = 3; curveHint = -0.68;
      tee.y = cy - h * 0.18; goal.y = cy - h * 0.12;
      walls.push(seg(x + w * 0.4, cy - h * 0.36, x + w * 0.4, cy + h * 0.08, 'field'));
      walls.push(seg(x + w * 0.66, cy - h * 0.08, x + w * 0.66, cy + h * 0.36, 'field'));
      stars.push(star(x + w * 0.4, cy + h * 0.24));
      stars.push(star(x + w * 0.66, cy - h * 0.24));
    } else {
      name = 'FINALE LABYRINTH'; par = 3;
      tee.y = cy + flip * h * 0.2; goal.y = cy - flip * h * 0.16;
      walls.push(seg(x + w * 0.34, cy - h * 0.18, x + w * 0.46, cy + h * 0.16, 'prism'));
      walls.push(seg(x + w * 0.62, cy + h * 0.22, x + w * 0.72, cy - h * 0.14, 'prism'));
      bumpers.push(bmp(x + w * 0.52, cy - h * 0.25, rDisc * 1.15));
      bumpers.push(bmp(x + w * 0.52, cy + h * 0.25, rDisc * 1.15));
      bumpers.push(bmp(x + w * 0.78, cy, rDisc * 1.2, { amp: h * 0.22, speed: 2.1, phase: 1.5 }));
      stars.push(star(x + w * 0.52, cy));
      stars.push(star(x + w * 0.78, cy + flip * h * 0.26));
    }

    return { name, par, curveHint, tee, goal, walls, bumpers, stars, pads };
  }

  // Build Moving Catch Drones Arena (teammate runner sprints through dynamic open lanes!)
  function buildDroneCourse() {
    const { x, y, w, h } = pad;
    const cx = x + w * 0.5, cy = y + h * 0.5;
    const rDisc = Math.max(15, Math.min(20, Math.min(w, h) * 0.031));
    disc.r = rDisc;
    const tee = { x: x + w * 0.14, y: cy, r: rDisc * 1.9 };
    const walls = [
      { x1: cx - w * 0.04, y1: cy - h * 0.2, x2: cx - w * 0.04, y2: cy + h * 0.2, kind: 'field', flash: 0 },
    ];
    const bumpers = [
      { x: cx + w * 0.12, y: cy - h * 0.28, r: rDisc * 1.15, flash: 0 },
      { x: cx + w * 0.12, y: cy + h * 0.28, r: rDisc * 1.15, flash: 0 },
    ];
    droneCourse = { tee, walls, bumpers };
    spawnDrone();
  }

  function spawnDrone() {
    const { x, y, w, h } = pad;
    const laneX = x + w * (0.66 + Math.random() * 0.22);
    const dir = Math.random() < 0.5 ? 1 : -1;
    const topY = y + h * 0.14, botY = y + h * 0.86;
    const speed = Math.min(260, 125 + droneCombo * 14);
    drone = {
      x: laneX, y: dir > 0 ? topY : botY,
      vx: (Math.random() - 0.5) * 40, vy: dir * speed,
      r: disc.r * 1.55, speed, pulse: 0, flash: 0,
      minX: x + w * 0.58, maxX: x + w * 0.9, minY: topY, maxY: botY,
    };
  }

  function activeTee() {
    return mode === 'drones' && droneCourse ? droneCourse.tee : course ? course.tee : { x: pad.x + 80, y: pad.y + pad.h * 0.5, r: 32 };
  }

  function resetToTee(newHole = false) {
    clearTimeout(nextHoleTimer);
    roundEl.hidden = true;
    if (mode === 'puzzle') {
      if (newHole || !course) {
        course = buildCourse(holeIdx);
        tries = 1;
        // Pre-hint a gentle curve on dedicated curve holes so the player immediately sees the curved laser!
        setSpin(course.curveHint || 0);
      } else {
        for (const s of course.stars) s.got = false;
      }
    } else if (mode === 'drones') {
      if (newHole || !droneCourse) buildDroneCourse();
    }
    const tee = activeTee();
    disc.x = tee.x; disc.y = tee.y;
    disc.vx = 0; disc.vy = 0; disc.spin = 0; disc.state = 'tee'; disc.trail.length = 0;
    shotBanks = 0; shotUsedCurve = false; idleSlowT = 0; returnPass = null;
    updateHUD();
  }

  function startRecall(caught = false) {
    if (mode === 'free') return;
    if (disc.state === 'tee' || disc.state === 'aim') return;
    if (disc.state === 'scored') { advanceHole(); return; }
    disc.state = 'recall';
    disc.vx = 0; disc.vy = 0; disc.spin = 0;
    if (mode === 'puzzle') tries++;
    else if (mode === 'drones' && !caught) { droneCombo = 0; }
    if (caught) {
      sfx.catch();
      burst(disc.x, disc.y, '#19e3ff', 14, 70);
      popText(disc.x, disc.y - 24, 'SNATCH CATCH!', '#19e3ff');
    }
    updateHUD();
  }

  function advanceHole() {
    if (holeIdx >= 8) {
      // Show 9-Hole Challenge completion summary & save straight to Records!
      const golds = medals.filter((m) => m === 'gold').length;
      const silvers = medals.filter((m) => m === 'silver').length;
      const bronzes = medals.filter((m) => m === 'bronze').length;
      const res = recordLabResult({ score9: roundScore, golds });
      roundEl.querySelector('.br-score').textContent = `${roundScore.toLocaleString()} PTS`;
      roundEl.querySelector('.br-medals').textContent = `🥇 ${golds} GOLD  ·  🥈 ${silvers} SILVER  ·  🥉 ${bronzes} BRONZE`;
      roundEl.querySelector('.br-rec').textContent = res.newBest9 ? '★ NEW 9-HOLE RECORD SAVED TO RECORDS!' : `PERSONAL BEST: ${res.best9.toLocaleString()} PTS`;
      roundEl.hidden = false;
      return;
    }
    holeIdx++;
    resetToTee(true);
  }

  function startNew9() {
    holeIdx = 0; roundScore = 0; streak = 0;
    medals = Array(9).fill(null);
    resetToTee(true);
  }

  function updateHUD() {
    el.querySelectorAll('.boot-tab').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    if (mode === 'puzzle') {
      scoreEl.textContent = String(roundScore);
      streakEl.textContent = String(streak);
      tryChip.innerHTML = `TRY <b>${tries}/${course ? course.par : 2}</b>`;
      holeEl.textContent = `HOLE ${holeIdx + 1}/9 · ${course ? course.name : ''} · PAR ${course ? course.par : 2}`;
      hintEl.innerHTML = course && course.curveHint
        ? '<b>CURVE HOLE!</b> Pull back to see the bend · Adjust with <b>Q/E</b> or <b>Scroll Wheel</b>'
        : 'Pull back to aim · <b>Q/E</b> or <b>Scroll</b> to curve · <b>SPACE</b> to recall';
    } else if (mode === 'drones') {
      scoreEl.textContent = String(droneScore);
      streakEl.textContent = `×${Math.max(1, droneCombo)}`;
      tryChip.innerHTML = `BEST <b>×${droneBest}</b>`;
      holeEl.textContent = 'CATCH DRONES · LEAD, BANK OR CURVE TO YOUR RUNNER!';
      hintEl.innerHTML = 'Lead your pass ahead of the cyan runner drone! Bank off walls or curve around the shield for <b>2×–3× STYLE BONUS</b>';
    } else {
      scoreEl.textContent = String(roundScore);
      streakEl.textContent = String(streak);
      tryChip.innerHTML = 'TRY <b>∞</b>';
      holeEl.textContent = 'FREE BOUNCE SANDBOX';
      hintEl.innerHTML = 'Grab anywhere &amp; whip-throw the disc · Set <b>CURVE L / R</b> or <b>Scroll Wheel</b> to bend bounces!';
    }
    renderScorecard();
  }

  const fit = () => {
    bdpr = Math.min(devicePixelRatio || 1, 2);
    bw = innerWidth; bh = innerHeight;
    bcv.width = bw * bdpr; bcv.height = bh * bdpr;
    const mX = Math.max(18, Math.min(54, bw * 0.04));
    const topRect = topBar ? topBar.getBoundingClientRect() : null;
    const hintRect = hintEl ? hintEl.getBoundingClientRect() : null;
    const topBase = Math.max(66, Math.ceil((topRect ? topRect.bottom : 62) + 8));
    if (cardEl) cardEl.style.top = `${topBase}px`;
    const cardH = mode === 'puzzle' && cardEl ? 36 : 0;
    const topY = topBase + cardH + 6;
    const botPad = Math.max(44, Math.ceil((hintRect ? (bh - hintRect.top) : 32) + 12));
    pad = { x: mX, y: topY, w: Math.max(260, bw - mX * 2), h: Math.max(220, bh - topY - botPad) };
    if (mode === 'puzzle') resetToTee(true);
    else if (mode === 'drones') { buildDroneCourse(); resetToTee(false); }
    else {
      disc.x = Math.max(pad.x + disc.r, Math.min(pad.x + pad.w - disc.r, disc.x || bw * 0.35));
      disc.y = Math.max(pad.y + disc.r, Math.min(pad.y + pad.h - disc.r, disc.y || bh * 0.45));
    }
  };
  fit();
  requestAnimationFrame(fit);
  addEventListener('resize', fit);
  const topRO = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (!hidden) fit(); }) : null;
  if (topRO && topBar) topRO.observe(topBar);

  // Mode tab switches
  el.querySelectorAll('.boot-tab').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation(); sfx.unlock();
      mode = btn.dataset.mode;
      roundEl.hidden = true;
      if (mode === 'free') {
        disc.state = 'fly'; disc.vx = 560; disc.vy = 340; disc.spin = dialSpin; disc.trail.length = 0;
        updateHUD();
      } else if (mode === 'drones') {
        droneCombo = 0; buildDroneCourse(); resetToTee(false);
      } else {
        resetToTee(true);
      }
    });
  });

  // Curve dial buttons (⟲ L | CURVE 0% | R ⟳)
  el.querySelectorAll('.boot-cbtn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation(); sfx.unlock();
      const s = Number(btn.dataset.spin);
      if (s === 0) setSpin(0);
      else setSpin(dialSpin + s * 0.35);
    });
  });

  el.querySelector('[data-act="recall"]').addEventListener('click', (e) => { e.stopPropagation(); sfx.unlock(); startRecall(false); });
  el.querySelector('[data-act="next"]').addEventListener('click', (e) => {
    e.stopPropagation(); sfx.unlock();
    if (mode === 'puzzle') {
      if (holeIdx >= 8) startNew9();
      else { holeIdx++; streak = 0; resetToTee(true); }
    } else if (mode === 'drones') {
      spawnDrone(); resetToTee(false);
    } else {
      mode = 'puzzle'; resetToTee(true);
    }
  });
  roundEl.querySelector('.br-again').addEventListener('click', (e) => { e.stopPropagation(); sfx.unlock(); startNew9(); });
  roundEl.querySelector('.br-drones').addEventListener('click', (e) => { e.stopPropagation(); sfx.unlock(); mode = 'drones'; roundEl.hidden = true; droneCombo = 0; buildDroneCourse(); resetToTee(false); });

  // Scroll wheel dials curve spin smoothly!
  const onWheel = (e) => {
    if (hidden) return;
    e.preventDefault();
    sfx.unlock();
    setSpin(dialSpin + Math.sign(e.deltaY) * 0.22);
  };
  el.addEventListener('wheel', onWheel, { passive: false });

  // Keyboard shortcuts: Q/E curve spin, Space/R instant recall, N next hole, Enter when ready
  const onKeyDown = (e) => {
    if (hidden) return;
    const k = e.key.toLowerCase();
    heldKeys.add(k);
    if (e.code === 'Space' || e.code === 'KeyR') { e.preventDefault(); sfx.unlock(); startRecall(false); }
    else if (e.code === 'KeyN') { e.preventDefault(); sfx.unlock(); if (mode === 'puzzle') { holeIdx = (holeIdx + 1) % 9; streak = 0; resetToTee(true); } else if (mode === 'drones') { spawnDrone(); resetToTee(false); } }
    else if (e.code === 'Enter' && ready) { e.preventDefault(); hide(); }
  };
  const onKeyUp = (e) => heldKeys.delete(e.key.toLowerCase());
  addEventListener('keydown', onKeyDown);
  addEventListener('keyup', onKeyUp);

  // Pointer interaction: Pull-back Slingshot (with curved 1st-bounce preview!) OR mid-air Snatch-Catch / Recall!
  bcv.addEventListener('pointerdown', (e) => {
    sfx.unlock();
    const px = e.clientX, py = e.clientY;
    if (mode === 'free') {
      drag.on = true; drag.pid = e.pointerId; drag.sx = px; drag.sy = py; drag.x = px; drag.y = py;
      drag.hist = [{ x: px, y: py, t: performance.now() }]; drag.mode = 'whip';
      disc.x = px; disc.y = py; disc.vx = 0; disc.vy = 0; disc.spin = 0;
      bcv.classList.add('grab');
      try { bcv.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      return;
    }
    if (disc.state === 'scored') { advanceHole(); return; }
    if (disc.state === 'fly') {
      const caught = Math.hypot(px - disc.x, py - disc.y) < disc.r * 3.8;
      startRecall(caught);
      return;
    }
    if (disc.state === 'recall' || disc.state === 'return') {
      const tee = activeTee();
      disc.x = tee.x; disc.y = tee.y; disc.state = 'tee';
    }
    drag.on = true; drag.pid = e.pointerId; drag.sx = px; drag.sy = py; drag.x = px; drag.y = py;
    drag.mode = 'sling'; disc.state = 'aim';
    bcv.classList.add('grab');
    try { bcv.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  });

  bcv.addEventListener('pointermove', (e) => {
    if (!drag.on || e.pointerId !== drag.pid) return;
    const now = performance.now();
    drag.x = e.clientX; drag.y = e.clientY;
    if (drag.mode === 'whip') {
      drag.hist.push({ x: drag.x, y: drag.y, t: now });
      while (drag.hist.length > 2 && now - drag.hist[0].t > 75) drag.hist.shift();
      disc.x = drag.x; disc.y = drag.y;
    }
  });

  const releaseDrag = (e) => {
    if (!drag.on || (e && e.pointerId !== drag.pid)) return;
    drag.on = false; bcv.classList.remove('grab');
    if (drag.mode === 'whip') {
      const now = performance.now(), first = drag.hist[0] || { x: drag.x, y: drag.y, t: now - 16 };
      const dtS = Math.max(0.016, (now - first.t) / 1000);
      let tvx = (drag.x - first.x) / dtS, tvy = (drag.y - first.y) / dtS;
      const tsp = Math.hypot(tvx, tvy);
      if (tsp < 180) { const a = Math.random() * 6.283; tvx = Math.cos(a) * 760; tvy = Math.sin(a) * 760; }
      else if (tsp > 1800) { tvx *= 1800 / tsp; tvy *= 1800 / tsp; }
      disc.vx = tvx; disc.vy = tvy; disc.spin = dialSpin;
      colI = (colI + 1) % COLORS.length;
      sfx.launch(Math.min(1, tsp / 1200), Math.abs(dialSpin) > 0.15);
      burst(disc.x, disc.y, COLORS[colI], 16);
      return;
    }
    const pullX = drag.sx - drag.x, pullY = drag.sy - drag.y;
    const pullLen = Math.hypot(pullX, pullY);
    if (pullLen < 14) { disc.state = 'tee'; return; }
    const power = Math.min(1, pullLen / 210);
    const sp = 520 + power * 1080;
    disc.vx = (pullX / pullLen) * sp;
    disc.vy = (pullY / pullLen) * sp;
    disc.spin = Math.abs(dialSpin) >= 0.08 ? dialSpin : 0;
    shotUsedCurve = Math.abs(disc.spin) >= 0.25;
    disc.state = 'fly';
    disc.trail.length = 0;
    shotBanks = 0; idleSlowT = 0;
    colI = shotUsedCurve ? 2 : 0;
    sfx.launch(power, shotUsedCurve);
    burst(disc.x, disc.y, shotUsedCurve ? '#ff5cf4' : '#19e3ff', 14, 72);
  };
  bcv.addEventListener('pointerup', releaseDrag);
  bcv.addEventListener('pointercancel', releaseDrag);

  // Physics-accurate 1-bounce CURVED laser sightline! Uses exact same Magnus curve as live flight.
  function tracePreview(ux, uy, sp, spin0) {
    const pts = [[disc.x, disc.y]];
    const walls = mode === 'drones' ? (droneCourse?.walls || []) : (course?.walls || []);
    const bumpers = mode === 'drones' ? (droneCourse?.bumpers || []) : (course?.bumpers || []);
    let x = disc.x, y = disc.y, vx = ux * sp, vy = uy * sp, s = Math.abs(spin0) >= 0.08 ? spin0 : 0;
    let remT = 0.56, bounces = 0;
    const dt = 0.008;
    while (remT > 0 && bounces <= 1) {
      if (Math.abs(s) > 0.02) {
        const ang = s * LAB_CURVE_K * dt, c = Math.cos(ang), sn = Math.sin(ang);
        const nvx = vx * c - vy * sn; vy = vx * sn + vy * c; vx = nvx;
        s *= Math.exp(-0.55 * dt);
      }
      x += vx * dt; y += vy * dt; remT -= dt;
      let hit = false;
      if (x < pad.x + disc.r) { x = pad.x + disc.r; vx = Math.abs(vx) * 0.94; hit = true; }
      else if (x > pad.x + pad.w - disc.r) { x = pad.x + pad.w - disc.r; vx = -Math.abs(vx) * 0.94; hit = true; }
      if (y < pad.y + disc.r) { y = pad.y + disc.r; vy = Math.abs(vy) * 0.94; hit = true; }
      else if (y > pad.y + pad.h - disc.r) { y = pad.y + pad.h - disc.r; vy = -Math.abs(vy) * 0.94; hit = true; }
      if (!hit) {
        for (const w of walls) {
          const cl = segClosest(x, y, w.x1, w.y1, w.x2, w.y2);
          if (cl.d < disc.r + 5) {
            const nx = (x - cl.cx) / (cl.d || 1), ny = (y - cl.cy) / (cl.d || 1), vn = vx * nx + vy * ny;
            if (vn < 0) { vx -= 2 * vn * nx; vy -= 2 * vn * ny; x = cl.cx + nx * (disc.r + 5); y = cl.cy + ny * (disc.r + 5); hit = true; break; }
          }
        }
      }
      if (!hit) {
        for (const b of bumpers) {
          const d = Math.hypot(x - b.x, y - b.y);
          if (d < disc.r + b.r) {
            const nx = (x - b.x) / (d || 1), ny = (y - b.y) / (d || 1), vn = vx * nx + vy * ny;
            if (vn < 0) { vx -= 2 * vn * nx; vy -= 2 * vn * ny; x = b.x + nx * (disc.r + b.r); y = b.y + ny * (disc.r + b.r); hit = true; break; }
          }
        }
      }
      pts.push([x, y]);
      if (hit) { bounces++; s *= 0.5; remT = Math.min(remT, 0.16); }
    }
    return pts;
  }

  const drawLoop = (now) => {
    if (!alive) return;
    raf = requestAnimationFrame(drawLoop);
    const dt = Math.min(0.04, (now - lastT) / 1000 || 0.016);
    lastT = now;
    const tSec = now * 0.001;

    // Smooth Q / E curve dialing while on the loading screen!
    const q = heldKeys.has('q') ? -1 : 0, e = heldKeys.has('e') ? 1 : 0;
    if (q + e !== 0) setSpin(dialSpin + (q + e) * 1.9 * dt);

    // Animate obstacles / moving drones
    if (mode === 'puzzle' && course) {
      course.goal.pulse += dt * 3.2;
      for (const w of course.walls) if (w.flash > 0) w.flash = Math.max(0, w.flash - dt * 3.5);
      for (const p of course.pads) if (p.flash > 0) p.flash = Math.max(0, p.flash - dt * 3.0);
      for (const b of course.bumpers) {
        if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 4);
        if (b.moving) b.y = b.by + Math.sin(tSec * b.moving.speed + b.moving.phase) * b.moving.amp;
      }
      for (const s of course.stars) s.pulse += dt * 4;
    } else if (mode === 'drones' && droneCourse && drone) {
      for (const w of droneCourse.walls) if (w.flash > 0) w.flash = Math.max(0, w.flash - dt * 3.5);
      for (const b of droneCourse.bumpers) if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 4);
      drone.pulse += dt * 5;
      if (drone.flash > 0) drone.flash = Math.max(0, drone.flash - dt * 3.5);
      drone.x += drone.vx * dt; drone.y += drone.vy * dt;
      if (drone.y < drone.minY) { drone.y = drone.minY; drone.vy = Math.abs(drone.vy); }
      else if (drone.y > drone.maxY) { drone.y = drone.maxY; drone.vy = -Math.abs(drone.vy); }
      if (drone.x < drone.minX) { drone.x = drone.minX; drone.vx = Math.abs(drone.vx); }
      else if (drone.x > drone.maxX) { drone.x = drone.maxX; drone.vx = -Math.abs(drone.vx); }
    }

    const curSp = Math.hypot(disc.vx, disc.vy);
    const activeSpin = disc.state === 'fly' ? disc.spin : dialSpin;
    spin += dt * ((disc.state === 'aim' || drag.on ? 12 : 4 + curSp * 0.012) + Math.abs(activeSpin) * 14) * (activeSpin < -0.05 ? -1 : 1);

    // Magnetic Recall OR Drone Return-Pass back to the Tee!
    if (disc.state === 'recall' || disc.state === 'return') {
      const tee = activeTee();
      const dx = tee.x - disc.x, dy = tee.y - disc.y, d = Math.hypot(dx, dy);
      const step = Math.min(d, Math.max(960, d * 13) * dt);
      if (d <= 14) {
        disc.x = tee.x; disc.y = tee.y; disc.state = 'tee'; disc.trail.length = 0; disc.spin = 0;
        burst(disc.x, disc.y, '#19e3ff', 10, 52);
        if (returnPass) { returnPass = null; spawnDrone(); }
      } else {
        disc.x += (dx / d) * step; disc.y += (dy / d) * step;
      }
    } else if (disc.state === 'fly' && !drag.on) {
      const sub = Math.min(6, Math.max(1, Math.ceil(curSp * dt / 12))), sdt = dt / sub;
      let hit = false, hitBoost = false;
      const walls = mode === 'drones' ? (droneCourse?.walls || []) : mode === 'puzzle' ? (course?.walls || []) : [];
      const bumpers = mode === 'drones' ? (droneCourse?.bumpers || []) : mode === 'puzzle' ? (course?.bumpers || []) : [];
      for (let k = 0; k < sub; k++) {
        // Real Magnus curve bend in flight!
        if (Math.abs(disc.spin) > 0.02) {
          const spNow = Math.hypot(disc.vx, disc.vy);
          if (spNow > 120) {
            const ang = disc.spin * LAB_CURVE_K * Math.min(1, spNow / 500) * sdt, c = Math.cos(ang), sn = Math.sin(ang);
            const nvx = disc.vx * c - disc.vy * sn; disc.vy = disc.vx * sn + disc.vy * c; disc.vx = nvx;
            disc.spin *= Math.exp(-0.55 * sdt);
          }
        }
        disc.x += disc.vx * sdt; disc.y += disc.vy * sdt;

        if (disc.x < pad.x + disc.r) { disc.x = pad.x + disc.r; disc.vx = Math.abs(disc.vx) * 0.94; disc.spin *= 0.5; hit = true; }
        else if (disc.x > pad.x + pad.w - disc.r) { disc.x = pad.x + pad.w - disc.r; disc.vx = -Math.abs(disc.vx) * 0.94; disc.spin *= 0.5; hit = true; }
        if (disc.y < pad.y + disc.r) { disc.y = pad.y + disc.r; disc.vy = Math.abs(disc.vy) * 0.94; disc.spin *= 0.5; hit = true; }
        else if (disc.y > pad.y + pad.h - disc.r) { disc.y = pad.y + pad.h - disc.r; disc.vy = -Math.abs(disc.vy) * 0.94; disc.spin *= 0.5; hit = true; }

        if (mode === 'puzzle' && course) {
          for (const p of course.pads) {
            if (disc.x > p.x && disc.x < p.x + p.w && disc.y > p.y && disc.y < p.y + p.h) {
              if (disc.vx * p.dx + disc.vy * p.dy > -80) {
                disc.vx += p.dx * 1650 * sdt; disc.vy += p.dy * 1650 * sdt;
                const s2 = Math.hypot(disc.vx, disc.vy); if (s2 > 1650) { disc.vx *= 1650 / s2; disc.vy *= 1650 / s2; }
                if (p.flash < 0.4) { sfx.boost(); popText(disc.x, disc.y - 22, 'BOOST!', '#b388ff'); }
                p.flash = 1;
              }
            }
          }
        }

        for (const w of walls) {
          const cl = segClosest(disc.x, disc.y, w.x1, w.y1, w.x2, w.y2);
          const rr = disc.r + 5;
          if (cl.d < rr) {
            const nx = (disc.x - cl.cx) / (cl.d || 1), ny = (disc.y - cl.cy) / (cl.d || 1);
            const vn = disc.vx * nx + disc.vy * ny;
            disc.x = cl.cx + nx * rr; disc.y = cl.cy + ny * rr;
            if (vn < 0) {
              const rest = w.kind === 'prism' ? 1.04 : w.kind === 'field' ? 0.96 : 0.94;
              disc.vx -= (1 + rest) * vn * nx; disc.vy -= (1 + rest) * vn * ny;
              disc.spin *= 0.5; w.flash = 1; hit = true; if (w.kind === 'prism') hitBoost = true;
            }
          }
        }
        for (const b of bumpers) {
          const dx = disc.x - b.x, dy = disc.y - b.y, d = Math.hypot(dx, dy) || 1, rr = disc.r + b.r;
          if (d < rr) {
            const nx = dx / d, ny = dy / d, vn = disc.vx * nx + disc.vy * ny;
            disc.x = b.x + nx * rr; disc.y = b.y + ny * rr;
            if (vn < 0) { disc.vx -= 2.08 * vn * nx; disc.vy -= 2.08 * vn * ny; disc.spin *= 0.5; b.flash = 1; hit = true; hitBoost = true; }
          }
        }

        if (mode === 'puzzle' && course) {
          for (const s of course.stars) {
            if (!s.got && Math.hypot(disc.x - s.x, disc.y - s.y) < disc.r + s.r + 4) {
              s.got = true; roundScore += 100; sfx.star();
              burst(s.x, s.y, '#ffd23f', 18, 85); popText(s.x, s.y - 20, '+100 ★', '#ffd23f');
              updateHUD();
            }
          }
          const g = course.goal;
          if (Math.hypot(disc.x - g.x, disc.y - g.y) < g.r + disc.r * 0.35) {
            disc.state = 'scored'; disc.x = g.x; disc.y = g.y; disc.vx = 0; disc.vy = 0; disc.spin = 0;
            streak++;
            const medal = tries === 1 ? 'gold' : tries <= course.par ? 'silver' : 'bronze';
            medals[holeIdx] = medal;
            const bankBonus = shotBanks * 150;
            const curveBonus = shotUsedCurve ? 200 : 0;
            const medalBonus = medal === 'gold' ? 300 : medal === 'silver' ? 150 : 50;
            const gained = 200 + bankBonus + curveBonus + medalBonus;
            roundScore += gained;
            sfx.goal(shotBanks, medal === 'gold');
            burst(g.x, g.y, medal === 'gold' ? '#ffd23f' : '#19e3ff', 28, 165);
            burst(g.x, g.y, shotUsedCurve ? '#ff5cf4' : '#ff8a1f', 18, 120);
            const tag = shotUsedCurve && shotBanks >= 1 ? `CURVE BANK! +${gained}`
              : shotUsedCurve ? `BANANA CURVE! +${gained}`
              : shotBanks >= 2 ? `${shotBanks}x BANK! +${gained}`
              : medal === 'gold' ? `🥇 GOLD · HOLE IN ONE! +${gained}`
              : medal === 'silver' ? `🥈 PAR! +${gained}`
              : `🥉 GOAL! +${gained}`;
            popText(g.x, g.y - 34, tag, medal === 'gold' ? '#ffd23f' : '#19e3ff', true);
            updateHUD();
            clearTimeout(nextHoleTimer);
            nextHoleTimer = setTimeout(() => { if (!hidden && mode === 'puzzle' && disc.state === 'scored') advanceHole(); }, 1250);
            break;
          }
        } else if (mode === 'drones' && drone) {
          if (Math.hypot(disc.x - drone.x, disc.y - drone.y) < drone.r + disc.r * 0.75) {
            droneCombo++;
            drone.flash = 1;
            const mult = Math.min(5, 1 + Math.floor((droneCombo - 1) / 2));
            const base = shotBanks > 0 && shotUsedCurve ? 350 : shotUsedCurve ? 280 : shotBanks > 0 ? 250 : 150;
            const gained = base * mult;
            droneScore += gained;
            if (droneCombo > droneBest) {
              droneBest = droneCombo;
              recordLabResult({ droneCombo: droneBest });
            }
            sfx.droneCatch(droneCombo);
            burst(drone.x, drone.y, '#19e3ff', 24, 130);
            const tag = shotBanks > 0 && shotUsedCurve ? `CURVE BANK DIME! ×${mult}`
              : shotUsedCurve ? `CURVE DIME! +${gained}`
              : shotBanks > 0 ? `BANK ASSIST! +${gained}`
              : `CLEAN LEAD! +${gained}`;
            popText(drone.x, drone.y - 32, tag, '#19e3ff', true);
            // Drone zips an instant return pass back to your Tee!
            disc.state = 'return'; disc.vx = 0; disc.vy = 0; disc.spin = 0; returnPass = true;
            updateHUD();
            break;
          }
        } else if (mode === 'free') {
          const bmps = [
            { x: pad.x + pad.w * 0.22, y: pad.y + pad.h * 0.28, r: 28 },
            { x: pad.x + pad.w * 0.78, y: pad.y + pad.h * 0.28, r: 28 },
            { x: pad.x + pad.w * 0.22, y: pad.y + pad.h * 0.72, r: 28 },
            { x: pad.x + pad.w * 0.78, y: pad.y + pad.h * 0.72, r: 28 },
          ];
          for (const b of bmps) {
            const dx = disc.x - b.x, dy = disc.y - b.y, d = Math.hypot(dx, dy) || 1, rr = disc.r + b.r;
            if (d < rr) { const nx = dx / d, ny = dy / d, vn = disc.vx * nx + disc.vy * ny; disc.x = b.x + nx * rr; disc.y = b.y + ny * rr; if (vn < 0) { disc.vx -= 2.04 * vn * nx; disc.vy -= 2.04 * vn * ny; hit = true; } }
          }
        }
      }
      if (hit) {
        shotBanks++; colI = (colI + 1) % COLORS.length;
        sfx.bounce(shotBanks - 1, hitBoost);
        burst(disc.x, disc.y, COLORS[colI], 14, 80);
        if (mode !== 'free' && shotBanks >= 2) popText(disc.x, disc.y - 20, `${shotBanks}x BANK`, COLORS[colI]);
      }
      if (mode === 'free') {
        const sp = Math.hypot(disc.vx, disc.vy) || 1;
        const tgt = sp > 580 ? 580 + (sp - 580) * Math.exp(-dt * 0.65) : 560;
        const sc = (sp + (tgt - sp) * Math.min(1, dt * 3)) / sp;
        disc.vx *= sc; disc.vy *= sc;
      } else if (disc.state === 'fly') {
        const damp = Math.exp(-0.42 * dt);
        disc.vx *= damp; disc.vy *= damp;
        if (Math.hypot(disc.vx, disc.vy) < 120) {
          idleSlowT += dt;
          if (idleSlowT > 0.42) startRecall(false);
        } else idleSlowT = 0;
      }
    }

    const col = Math.abs(activeSpin) > 0.25 && disc.state !== 'recall' ? '#ff5cf4' : COLORS[colI];
    if (disc.state === 'fly' || disc.state === 'recall' || disc.state === 'return' || mode === 'free') {
      disc.trail.push([disc.x, disc.y, disc.state === 'recall' || disc.state === 'return' ? '#19e3ff' : col]);
      if (disc.trail.length > 30) disc.trail.shift();
    } else if (disc.trail.length) disc.trail.shift();

    // ---- RENDER ----
    bg.setTransform(bdpr, 0, 0, bdpr, 0, 0);
    bg.clearRect(0, 0, bw, bh);

    bg.fillStyle = 'rgba(7,15,32,0.72)';
    bg.strokeStyle = '#1f4a7c'; bg.lineWidth = 2.5;
    bg.beginPath(); bg.roundRect(pad.x, pad.y, pad.w, pad.h, 18); bg.fill(); bg.stroke();

    bg.save();
    bg.beginPath(); bg.roundRect(pad.x, pad.y, pad.w, pad.h, 18); bg.clip();
    bg.strokeStyle = 'rgba(42,88,150,.15)'; bg.lineWidth = 1;
    for (let gx = pad.x + 56; gx < pad.x + pad.w; gx += 56) { bg.beginPath(); bg.moveTo(gx, pad.y); bg.lineTo(gx, pad.y + pad.h); bg.stroke(); }
    for (let gy = pad.y + 56; gy < pad.y + pad.h; gy += 56) { bg.beginPath(); bg.moveTo(pad.x, gy); bg.lineTo(pad.x + pad.w, gy); bg.stroke(); }

    const drawWallsAndBumpers = (walls, bumpers) => {
      for (const w of walls) {
        const wCol = w.kind === 'prism' ? '#19e3ff' : w.kind === 'field' ? '#ff5ca8' : '#7ea8e8';
        bg.save(); bg.lineCap = 'round';
        bg.shadowColor = wCol; bg.shadowBlur = 12 + w.flash * 22;
        bg.strokeStyle = w.flash > 0.05 ? '#ffffff' : wCol;
        bg.lineWidth = w.kind === 'field' ? 7 : 10;
        bg.beginPath(); bg.moveTo(w.x1, w.y1); bg.lineTo(w.x2, w.y2); bg.stroke();
        bg.fillStyle = '#eaf4ff';
        bg.beginPath(); bg.arc(w.x1, w.y1, 5.5, 0, 6.283); bg.arc(w.x2, w.y2, 5.5, 0, 6.283); bg.fill();
        bg.restore();
      }
      for (const b of bumpers) {
        const sc = 1 + b.flash * 0.16;
        const bCol = b.moving ? '#ff6a3d' : '#9a7bff';
        bg.save(); bg.translate(b.x, b.y); bg.scale(sc, sc);
        bg.shadowColor = bCol; bg.shadowBlur = 14 + b.flash * 20;
        bg.fillStyle = '#0d1936'; bg.strokeStyle = b.flash > 0.1 ? '#ffffff' : bCol; bg.lineWidth = 3;
        bg.beginPath(); bg.arc(0, 0, b.r, 0, 6.283); bg.fill(); bg.stroke();
        bg.strokeStyle = 'rgba(255,255,255,0.45)'; bg.lineWidth = 1.6;
        bg.beginPath(); bg.arc(0, 0, b.r * 0.52, 0, 6.283); bg.stroke();
        bg.restore();
      }
    };

    if (mode === 'puzzle' && course) {
      for (const p of course.pads) {
        bg.fillStyle = `rgba(154,123,255,${0.14 + p.flash * 0.25})`;
        bg.strokeStyle = `rgba(182,148,255,${0.6 + p.flash * 0.4})`; bg.lineWidth = 2;
        bg.beginPath(); bg.roundRect(p.x, p.y, p.w, p.h, 10); bg.fill(); bg.stroke();
        bg.strokeStyle = 'rgba(218,195,255,0.85)'; bg.lineWidth = 2.5;
        const phase = (tSec * 70) % 34;
        for (let cx0 = p.x + 16 + phase; cx0 < p.x + p.w - 14; cx0 += 34) {
          const cy0 = p.y + p.h * 0.5;
          bg.beginPath(); bg.moveTo(cx0 - 8, cy0 - 11); bg.lineTo(cx0 + 5, cy0); bg.lineTo(cx0 - 8, cy0 + 11); bg.stroke();
        }
      }
      const g = course.goal, gPulse = 0.5 + 0.5 * Math.sin(g.pulse);
      const grad = bg.createRadialGradient(g.x, g.y, 4, g.x, g.y, g.r * 1.9);
      grad.addColorStop(0, 'rgba(255,154,31,0.55)'); grad.addColorStop(0.55, 'rgba(255,138,31,0.22)'); grad.addColorStop(1, 'rgba(255,138,31,0)');
      bg.fillStyle = grad; bg.beginPath(); bg.arc(g.x, g.y, g.r * 1.9, 0, 6.283); bg.fill();
      bg.fillStyle = '#070f20'; bg.strokeStyle = '#ff9d2e'; bg.lineWidth = 3.5;
      bg.beginPath(); bg.arc(g.x, g.y, g.r, 0, 6.283); bg.stroke(); bg.fill();
      bg.strokeStyle = `rgba(255,210,63,${0.4 + gPulse * 0.5})`; bg.lineWidth = 2;
      bg.beginPath(); bg.arc(g.x, g.y, g.r * (0.58 + gPulse * 0.12), 0, 6.283); bg.stroke();
      bg.fillStyle = '#ffd23f'; bg.font = '700 11px Rajdhani, system-ui, sans-serif';
      bg.textAlign = 'center'; bg.textBaseline = 'middle'; bg.fillText('GOAL', g.x, g.y + 1);

      drawWallsAndBumpers(course.walls, course.bumpers);

      for (const s of course.stars) {
        if (s.got) continue;
        const r = s.r * (0.92 + 0.12 * Math.sin(s.pulse));
        bg.save(); bg.translate(s.x, s.y); bg.rotate(s.pulse * 0.25);
        bg.shadowColor = '#ffd23f'; bg.shadowBlur = 14;
        bg.fillStyle = '#ffd23f'; bg.strokeStyle = '#fff6cc'; bg.lineWidth = 1.5;
        bg.beginPath();
        for (let i = 0; i < 10; i++) {
          const ang = (i * Math.PI) / 5 - Math.PI / 2, rr = i % 2 === 0 ? r : r * 0.44;
          if (i === 0) bg.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
          else bg.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        }
        bg.closePath(); bg.fill(); bg.stroke(); bg.restore();
      }
    } else if (mode === 'drones' && droneCourse) {
      drawWallsAndBumpers(droneCourse.walls, droneCourse.bumpers);
      if (drone) {
        // Sprinting Cyan Teammate Catch Drone with velocity lead chevron!
        const dp = 0.5 + 0.5 * Math.sin(drone.pulse);
        bg.save(); bg.translate(drone.x, drone.y);
        const dirA = Math.atan2(drone.vy, drone.vx);
        // Subtle dashed lead target ring ahead of runner!
        bg.strokeStyle = 'rgba(25,227,255,0.28)'; bg.lineWidth = 1.8; bg.setLineDash([5, 5]);
        bg.beginPath(); bg.arc(drone.vx * 0.25, drone.vy * 0.25, drone.r * 0.7, 0, 6.283); bg.stroke();
        bg.setLineDash([]);
        // Runner glow & hull
        bg.shadowColor = '#19e3ff'; bg.shadowBlur = 18 + drone.flash * 20;
        bg.fillStyle = 'rgba(25,227,255,0.16)'; bg.strokeStyle = drone.flash > 0.1 ? '#ffffff' : '#19e3ff'; bg.lineWidth = 3;
        bg.beginPath(); bg.arc(0, 0, drone.r * (0.95 + dp * 0.08), 0, 6.283); bg.fill(); bg.stroke();
        bg.rotate(dirA);
        bg.fillStyle = '#eaf8ff';
        bg.beginPath(); bg.moveTo(drone.r * 0.55, 0); bg.lineTo(-drone.r * 0.35, -drone.r * 0.38); bg.lineTo(-drone.r * 0.18, 0); bg.lineTo(-drone.r * 0.35, drone.r * 0.38); bg.closePath(); bg.fill();
        bg.restore();
      }
    } else if (mode === 'free') {
      const bmps = [
        { x: pad.x + pad.w * 0.22, y: pad.y + pad.h * 0.28 },
        { x: pad.x + pad.w * 0.78, y: pad.y + pad.h * 0.28 },
        { x: pad.x + pad.w * 0.22, y: pad.y + pad.h * 0.72 },
        { x: pad.x + pad.w * 0.78, y: pad.y + pad.h * 0.72 },
      ];
      for (const b of bmps) {
        bg.save(); bg.translate(b.x, b.y); bg.rotate(Math.PI / 4);
        bg.fillStyle = '#0c1832'; bg.strokeStyle = '#9a7bffbb'; bg.lineWidth = 2.5;
        bg.fillRect(-20, -20, 40, 40); bg.strokeRect(-20, -20, 40, 40); bg.restore();
      }
    }

    if (mode !== 'free') {
      const tee = activeTee();
      bg.strokeStyle = 'rgba(25,227,255,0.45)'; bg.lineWidth = 2;
      bg.setLineDash([6, 6]); bg.beginPath(); bg.arc(tee.x, tee.y, tee.r, 0, 6.283); bg.stroke(); bg.setLineDash([]);
      bg.fillStyle = 'rgba(25,227,255,0.08)'; bg.beginPath(); bg.arc(tee.x, tee.y, tee.r, 0, 6.283); bg.fill();

      if (disc.state === 'recall' || disc.state === 'return') {
        bg.strokeStyle = 'rgba(25,227,255,0.78)'; bg.lineWidth = 2.5; bg.setLineDash([8, 6]);
        bg.beginPath(); bg.moveTo(tee.x, tee.y); bg.lineTo(disc.x, disc.y); bg.stroke(); bg.setLineDash([]);
      }

      // Live Slingshot Aim Sightline (NOW WITH REAL-TIME CURVED BEND PREVIEW!)
      if (disc.state === 'aim' && drag.on) {
        const pullX = drag.sx - drag.x, pullY = drag.sy - drag.y, pullLen = Math.hypot(pullX, pullY);
        if (pullLen > 12) {
          const ux = pullX / pullLen, uy = pullY / pullLen, power = Math.min(1, pullLen / 210);
          const sp = 520 + power * 1080;
          const pts = tracePreview(ux, uy, sp, dialSpin);
          const curved = Math.abs(dialSpin) >= 0.08;
          bg.save();
          bg.strokeStyle = curved ? '#ff5cf4' : power > 0.78 ? '#ffd23f' : '#19e3ff';
          bg.shadowColor = curved ? '#ff5cf4' : '#19e3ff'; bg.shadowBlur = curved ? 12 : 6;
          bg.lineWidth = curved ? 3 : 2.5; bg.setLineDash([8, 7]);
          bg.beginPath(); bg.moveTo(pts[0][0], pts[0][1]);
          for (let i = 1; i < pts.length; i++) bg.lineTo(pts[i][0], pts[i][1]);
          bg.stroke(); bg.setLineDash([]);
          bg.shadowBlur = 0;
          bg.strokeStyle = 'rgba(255,255,255,0.35)'; bg.lineWidth = 2;
          bg.beginPath(); bg.moveTo(disc.x, disc.y); bg.lineTo(disc.x - ux * Math.min(110, pullLen * 0.55), disc.y - uy * Math.min(110, pullLen * 0.55)); bg.stroke();
          bg.strokeStyle = curved ? '#ff5cf4' : power > 0.8 ? '#ff8a1f' : '#19e3ff'; bg.lineWidth = 4;
          bg.beginPath(); bg.arc(disc.x, disc.y, disc.r + 10, -Math.PI / 2, -Math.PI / 2 + power * 6.283); bg.stroke();
          bg.restore();
        }
      }
    }

    // Shockwaves, Ribbon Trail, Sparks, Disc, Callouts
    for (let i = rings.length - 1; i >= 0; i--) {
      const rg = rings[i]; rg.r += dt * 290; rg.a -= dt * 2.2;
      if (rg.a <= 0) { rings.splice(i, 1); continue; }
      bg.strokeStyle = rg.col; bg.globalAlpha = rg.a * 0.72; bg.lineWidth = 2.5;
      bg.beginPath(); bg.arc(rg.x, rg.y, rg.r, 0, 6.283); bg.stroke();
    }
    bg.globalAlpha = 1;

    for (let i = 1; i < disc.trail.length; i++) {
      const f = i / disc.trail.length, a = disc.trail[i - 1], b = disc.trail[i];
      bg.strokeStyle = b[2]; bg.globalAlpha = f * f * 0.65; bg.lineWidth = 3 + f * (disc.r * 0.85); bg.lineCap = 'round';
      bg.beginPath(); bg.moveTo(a[0], a[1]); bg.lineTo(b[0], b[1]); bg.stroke();
    }
    bg.globalAlpha = 1;

    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]; s.life -= dt; if (s.life <= 0) { sparks.splice(i, 1); continue; }
      s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.93; s.vy *= 0.93;
      bg.fillStyle = s.col; bg.globalAlpha = s.life / s.max;
      bg.beginPath(); bg.arc(s.x, s.y, 2.5, 0, 6.283); bg.fill();
    }
    bg.globalAlpha = 1;

    // Spinning Tron Identity Disc (+ visual curve swirl arc when spin is dialed!)
    bg.save(); bg.translate(disc.x, disc.y); bg.rotate(spin);
    bg.shadowColor = col; bg.shadowBlur = disc.state === 'aim' ? 28 : 20;
    bg.fillStyle = '#091122'; bg.beginPath(); bg.arc(0, 0, disc.r, 0, 6.283); bg.fill();
    bg.strokeStyle = col; bg.lineWidth = 4; bg.beginPath(); bg.arc(0, 0, disc.r - 2, 0, 6.283); bg.stroke();
    bg.lineWidth = 2; bg.strokeStyle = '#ffffffcc';
    for (let k = 0; k < 3; k++) { bg.beginPath(); bg.arc(0, 0, disc.r * 0.56, k * 2.094, k * 2.094 + 1.05); bg.stroke(); }
    bg.fillStyle = '#040812'; bg.beginPath(); bg.arc(0, 0, disc.r * 0.28, 0, 6.283); bg.fill();
    bg.restore();

    for (let i = pops.length - 1; i >= 0; i--) {
      const p = pops[i]; p.life -= dt; if (p.life <= 0) { pops.splice(i, 1); continue; }
      p.y -= dt * (p.big ? 38 : 28);
      const px = Math.max(pad.x + (p.big ? 145 : 76), Math.min(pad.x + pad.w - (p.big ? 145 : 76), p.x));
      const py = Math.max(pad.y + 36, p.y);
      bg.save(); bg.globalAlpha = Math.min(1, p.life / (p.max * 0.4));
      bg.font = `700 ${p.big ? 26 : 16}px Rajdhani, system-ui, sans-serif`;
      bg.textAlign = 'center'; bg.fillStyle = p.col;
      bg.shadowColor = p.col; bg.shadowBlur = 12;
      bg.fillText(p.text, px, py); bg.restore();
    }
    bg.restore();
  };

  raf = requestAnimationFrame(drawLoop);

  const hide = () => {
    if (hidden) return; hidden = true;
    clearTimeout(nextHoleTimer);
    if (topRO) topRO.disconnect();
    removeEventListener('keydown', onKeyDown);
    removeEventListener('keyup', onKeyUp);
    removeEventListener('resize', fit);
    el.classList.add('done');
    setTimeout(() => { alive = false; cancelAnimationFrame(raf); el.remove(); }, 420);
  };
  goBtn.addEventListener('click', (e) => { e.stopPropagation(); hide(); });
  if (mgBtn) mgBtn.addEventListener('click', (e) => { e.stopPropagation(); hide(); setTimeout(() => window.__openMiniGames?.(), 120); });

  return {
    step(p, msg) {
      fill.style.width = `${Math.max(8, Math.min(100, Math.round(p * 100)))}%`;
      if (msg) sub.textContent = msg;
    },
    done() {
      ready = true;
      fill.style.width = '100%';
      sub.textContent = 'Arena Ready!';
      progBox.classList.add('ready');
      if (mgBtn) mgBtn.hidden = false;
      goBtn.classList.add('show');
    },
  };
}
