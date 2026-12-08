// Bank Shot Lab — Interactive Neon Disc Geometry Putt-Putt & Trick-Shot Playground on the Loading Screen!
// Stays open after 3D arena/shaders finish pre-warming so players can practice bank angles & catches until clicking ENTER ARENA.

const COLORS = ['#19e3ff', '#ff8a1f', '#9a7bff', '#ffd23f'];
const NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];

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
    launch(p) { tone(190 + p * 180, 0.11, 'sawtooth', 0.06, 1.8); },
    bounce(n, boost = false) {
      const f = NOTES[Math.min(NOTES.length - 1, n)] * (boost ? 1.25 : 1);
      tone(f, 0.1, 'triangle', 0.09, 1.06);
    },
    star() { tone(987.77, 0.08, 'sine', 0.08, 1.33); },
    catch() { tone(440, 0.07, 'sine', 0.07, 1.5); },
    boost() { tone(330, 0.14, 'sawtooth', 0.07, 2.1); },
    goal(banks) {
      const chord = banks >= 2 ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [523.25, 659.25, 783.99, 1046.5];
      chord.forEach((f, i) => setTimeout(() => tone(f, 0.28, 'triangle', 0.09, 1.02), i * 55));
    },
  };
}

// Segment closest point & circle-segment collision helper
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
        <span class="boot-hole">HOLE 1 · SINGLE BANK</span>
      </div>
      <div class="boot-stats">
        <span class="boot-chip" data-k="score">SCORE <b>0</b></span>
        <span class="boot-chip" data-k="streak">STREAK <b>0</b></span>
        <span class="boot-chip" data-k="try">TRY <b>1</b></span>
        <button class="boot-pill" data-act="recall" title="Instant Recall (Space)">RECALL</button>
        <button class="boot-pill" data-act="next" title="New Course (N)">NEW HOLE</button>
        <button class="boot-pill" data-act="mode" title="Toggle Trick-Shot vs Free Bounce">FREE BOUNCE</button>
      </div>
      <div class="boot-load">
        <div class="boot-prog">
          <div class="boot-sub">Loading 3D arena…</div>
          <div class="boot-bar"><div class="boot-fill"></div></div>
        </div>
        <button class="boot-go">ENTER ARENA</button>
      </div>
    </div>
    <div class="boot-hint">Drag back on the disc to aim your bank shot · Click or press <b>SPACE</b> to snatch-recall instantly</div>
  `;
  parent.appendChild(el);

  const bcv = el.querySelector('.boot-cv');
  const bg = bcv.getContext('2d');
  const fill = el.querySelector('.boot-fill');
  const sub = el.querySelector('.boot-sub');
  const holeEl = el.querySelector('.boot-hole');
  const scoreEl = el.querySelector('[data-k="score"] b');
  const streakEl = el.querySelector('[data-k="streak"] b');
  const tryEl = el.querySelector('[data-k="try"] b');
  const modeBtn = el.querySelector('[data-act="mode"]');
  const goBtn = el.querySelector('.boot-go');
  const progBox = el.querySelector('.boot-prog');
  const hintEl = el.querySelector('.boot-hint');
  const sfx = makeSynth();

  let bw = 0, bh = 0, bdpr = 1, alive = true, hidden = false, raf = 0, lastT = performance.now();
  let pad = { x: 40, y: 84, w: 800, h: 500 }; // inner neon court rect
  let freeMode = false, ready = false;
  let holeIdx = 0, score = 0, streak = 0, bestScore = Number(localStorage.getItem('ll_boot_best') || 0);
  let tries = 1, shotBanks = 0, spin = 0, colI = 0, idleSlowT = 0, nextHoleTimer = 0;

  // Disc state: 'tee' | 'aim' | 'fly' | 'recall' | 'scored'
  const disc = { x: 200, y: 300, vx: 0, vy: 0, r: 19, state: 'tee', trail: [] };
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
    pops.push({ x, y, text, col, life: big ? 1.25 : 0.85, max: big ? 1.25 : 0.85, big });
  };

  // Build 7 escalating, guaranteed-solvable procedural geometry courses scaled to `pad`!
  function buildCourse(idx) {
    const { x, y, w, h } = pad;
    const cx = x + w * 0.5, cy = y + h * 0.5;
    const flip = (idx % 2 === 1 ? -1 : 1) * (Math.random() < 0.5 ? 1 : -1);
    const j = (amt) => (Math.random() - 0.5) * amt;
    const seg = (x1, y1, x2, y2, kind = 'wall') => ({ x1, y1, x2, y2, kind, flash: 0 });
    const bmp = (bx, by, r, moving = null) => ({ x: bx, y: by, bx, by, r, flash: 0, moving });
    const star = (sx, sy) => ({ x: sx, y: sy, r: 14, got: false, pulse: Math.random() * 6.28 });
    const boost = (bx, by, bw0, bh0, dx, dy) => ({ x: bx, y: by, w: bw0, h: bh0, dx, dy, flash: 0 });

    const rDisc = Math.max(15, Math.min(21, Math.min(w, h) * 0.032));
    disc.r = rDisc;

    const tee = { x: x + w * 0.14, y: cy + j(h * 0.22), r: rDisc * 1.9 };
    const goal = { x: x + w * 0.88, y: cy + j(h * 0.2), r: rDisc * 1.65, pulse: 0 };
    const walls = [], bumpers = [], stars = [], pads = [];
    const kindIdx = idx % 7;
    let name = 'SINGLE BANK';

    if (kindIdx === 0) {
      name = 'SINGLE BANK';
      tee.y = cy + flip * h * 0.12;
      goal.y = cy + flip * h * 0.12;
      // Central glowing force-field blocks straight shot; bank clean off the far wall!
      walls.push(seg(cx, cy - h * 0.26, cx, cy + h * 0.26, 'field'));
      stars.push(star(cx, flip > 0 ? y + h * 0.12 : y + h * 0.88));
    } else if (kindIdx === 1) {
      name = 'PRISM RICOCHET';
      tee.y = cy + flip * h * 0.22;
      goal.y = cy - flip * h * 0.22;
      // Diagonal 35° reflector prism on opposite rail + center bumper!
      walls.push(seg(cx - w * 0.06, cy - h * 0.18, cx - w * 0.06, cy + h * 0.18, 'field'));
      const py = flip > 0 ? y + h * 0.14 : y + h * 0.86;
      walls.push(seg(cx - w * 0.14, py + flip * h * 0.07, cx + w * 0.14, py - flip * h * 0.07, 'prism'));
      bumpers.push(bmp(x + w * 0.68, cy, rDisc * 1.35));
      stars.push(star(cx + w * 0.05, py + flip * h * 0.12));
    } else if (kindIdx === 2) {
      name = 'THE CHICANE';
      tee.y = cy - flip * h * 0.24;
      goal.y = cy + flip * h * 0.24;
      // Staggered double-bank corridor
      walls.push(seg(x + w * 0.38, flip > 0 ? y : y + h * 0.34, x + w * 0.38, flip > 0 ? y + h * 0.66 : y + h, 'wall'));
      walls.push(seg(x + w * 0.64, flip > 0 ? y + h * 0.34 : y, x + w * 0.64, flip > 0 ? y + h : y + h * 0.66, 'wall'));
      stars.push(star(x + w * 0.51, cy));
    } else if (kindIdx === 3) {
      name = 'TURBO SLINGSHOT';
      tee.y = cy + flip * h * 0.26;
      goal.y = cy - flip * h * 0.22;
      walls.push(seg(x + w * 0.48, cy - h * 0.08, x + w * 0.48, cy + h * 0.34 * flip, 'field'));
      // Purple one-way slingshot lane boosting diagonally across court!
      pads.push(boost(cx - w * 0.12, cy - flip * h * 0.28, w * 0.24, h * 0.14, 1, 0));
      bumpers.push(bmp(x + w * 0.66, cy + flip * h * 0.05, rDisc * 1.25));
      stars.push(star(cx + w * 0.1, cy - flip * h * 0.22));
    } else if (kindIdx === 4) {
      name = 'GOAL SHIELD WRAP';
      tee.y = cy;
      goal.x = x + w * 0.84; goal.y = cy;
      // Classic Laser League goal force field right in front of the goal — bank off top/bottom OR wrap off back wall!
      walls.push(seg(x + w * 0.72, cy - h * 0.24, x + w * 0.72, cy + h * 0.24, 'field'));
      bumpers.push(bmp(x + w * 0.44, cy - h * 0.18, rDisc * 1.2));
      bumpers.push(bmp(x + w * 0.44, cy + h * 0.18, rDisc * 1.2));
      stars.push(star(x + w * 0.84, y + h * 0.14));
      stars.push(star(x + w * 0.84, y + h * 0.86));
    } else if (kindIdx === 5) {
      name = 'KEEPER DRONE';
      tee.y = cy + j(h * 0.16);
      goal.y = cy;
      // Patrol keeper bumper sliding vertically in front of the goal + angled side prisms!
      bumpers.push(bmp(x + w * 0.72, cy, rDisc * 1.45, { amp: h * 0.26, speed: 1.7 + (idx % 3) * 0.3, phase: Math.random() * 6.28 }));
      walls.push(seg(x + w * 0.42, y + h * 0.04, x + w * 0.54, y + h * 0.2, 'prism'));
      walls.push(seg(x + w * 0.42, y + h * 0.96, x + w * 0.54, y + h * 0.8, 'prism'));
      stars.push(star(x + w * 0.56, y + h * 0.14));
    } else {
      name = 'STAR LABYRINTH';
      tee.y = cy + flip * h * 0.22;
      goal.y = cy - flip * h * 0.18;
      walls.push(seg(x + w * 0.34, cy - h * 0.18, x + w * 0.46, cy + h * 0.16, 'prism'));
      walls.push(seg(x + w * 0.62, cy + h * 0.22, x + w * 0.72, cy - h * 0.14, 'prism'));
      bumpers.push(bmp(x + w * 0.52, cy - h * 0.26, rDisc * 1.15));
      bumpers.push(bmp(x + w * 0.52, cy + h * 0.26, rDisc * 1.15));
      stars.push(star(x + w * 0.52, cy));
      stars.push(star(x + w * 0.78, cy + flip * h * 0.24));
    }

    return { name, tee, goal, walls, bumpers, stars, pads };
  }

  function resetToTee(newHole = false) {
    clearTimeout(nextHoleTimer);
    if (newHole || !course) {
      course = buildCourse(holeIdx);
      tries = 1;
    } else {
      for (const s of course.stars) s.got = false;
    }
    disc.x = course.tee.x; disc.y = course.tee.y;
    disc.vx = 0; disc.vy = 0; disc.state = 'tee'; disc.trail.length = 0;
    shotBanks = 0; idleSlowT = 0;
    updateHUD();
  }

  function startRecall(caught = false) {
    if (freeMode) return;
    if (disc.state === 'tee' || disc.state === 'aim') return;
    if (disc.state === 'scored') { holeIdx++; resetToTee(true); return; }
    disc.state = 'recall';
    disc.vx = 0; disc.vy = 0;
    tries++;
    if (caught) {
      sfx.catch();
      burst(disc.x, disc.y, '#19e3ff', 14, 70);
      popText(disc.x, disc.y - 24, 'SNATCH CATCH!', '#19e3ff');
    }
    updateHUD();
  }

  function updateHUD() {
    scoreEl.textContent = String(score);
    streakEl.textContent = String(streak);
    tryEl.textContent = freeMode ? '∞' : String(tries);
    holeEl.textContent = freeMode
      ? 'FREE BOUNCE SANDBOX'
      : `HOLE ${holeIdx + 1} · ${course ? course.name : ''}`;
    modeBtn.textContent = freeMode ? 'PUZZLE MODE' : 'FREE BOUNCE';
    hintEl.innerHTML = freeMode
      ? 'Grab anywhere &amp; whip-throw the disc! · Click <b>PUZZLE MODE</b> for geometry bank-shot holes'
      : 'Pull back from the disc to aim a bank shot · Click anywhere or press <b>SPACE</b> for instant recall';
  }

  const topBar = el.querySelector('.boot-top');
  const fit = () => {
    bdpr = Math.min(devicePixelRatio || 1, 2);
    bw = innerWidth; bh = innerHeight;
    bcv.width = bw * bdpr; bcv.height = bh * bdpr;
    const mX = Math.max(18, Math.min(54, bw * 0.04));
    const topRect = topBar ? topBar.getBoundingClientRect() : null;
    const hintRect = hintEl ? hintEl.getBoundingClientRect() : null;
    const topY = Math.max(74, Math.ceil((topRect ? topRect.bottom : 62) + 12));
    const botPad = Math.max(44, Math.ceil((hintRect ? (bh - hintRect.top) : 32) + 12));
    pad = { x: mX, y: topY, w: Math.max(260, bw - mX * 2), h: Math.max(220, bh - topY - botPad) };
    if (!freeMode) resetToTee(true);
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

  // Top bar button handlers
  el.querySelector('[data-act="recall"]').addEventListener('click', (e) => { e.stopPropagation(); sfx.unlock(); startRecall(false); });
  el.querySelector('[data-act="next"]').addEventListener('click', (e) => {
    e.stopPropagation(); sfx.unlock();
    if (freeMode) { freeMode = false; }
    holeIdx++; streak = 0; resetToTee(true);
  });
  modeBtn.addEventListener('click', (e) => {
    e.stopPropagation(); sfx.unlock();
    freeMode = !freeMode;
    if (freeMode) {
      disc.state = 'fly'; disc.vx = 560; disc.vy = 360; disc.trail.length = 0;
    } else {
      resetToTee(true);
    }
    updateHUD();
  });

  // Keyboard shortcuts while on loading screen: Space/R = instant recall, N = next hole, Enter = enter arena when ready
  const onKey = (e) => {
    if (hidden) return;
    if (e.code === 'Space' || e.code === 'KeyR') { e.preventDefault(); sfx.unlock(); startRecall(false); }
    else if (e.code === 'KeyN') { e.preventDefault(); sfx.unlock(); if (!freeMode) { holeIdx++; streak = 0; resetToTee(true); } }
    else if (e.code === 'Enter' && ready) { e.preventDefault(); hide(); }
  };
  addEventListener('keydown', onKey);

  // Pointer interaction: Pull-back Slingshot (with 1st-bounce preview!) OR mid-air Snatch-Catch / Recall!
  bcv.addEventListener('pointerdown', (e) => {
    sfx.unlock();
    const px = e.clientX, py = e.clientY;
    if (freeMode) {
      drag.on = true; drag.pid = e.pointerId; drag.sx = px; drag.sy = py; drag.x = px; drag.y = py;
      drag.hist = [{ x: px, y: py, t: performance.now() }]; drag.mode = 'whip';
      disc.x = px; disc.y = py; disc.vx = 0; disc.vy = 0;
      bcv.classList.add('grab');
      try { bcv.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      return;
    }
    if (disc.state === 'scored') { holeIdx++; resetToTee(true); return; }
    if (disc.state === 'fly') {
      const caught = Math.hypot(px - disc.x, py - disc.y) < disc.r * 3.8;
      startRecall(caught);
      return;
    }
    if (disc.state === 'recall') {
      // Snap instantly onto tee and start aiming!
      disc.x = course.tee.x; disc.y = course.tee.y; disc.state = 'tee';
    }
    // Start slingshot aim from anywhere on the court!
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
      disc.vx = tvx; disc.vy = tvy;
      colI = (colI + 1) % COLORS.length;
      sfx.launch(Math.min(1, tsp / 1200));
      burst(disc.x, disc.y, COLORS[colI], 16);
      return;
    }
    // Slingshot release: pull back from drag start (or disc center) -> fire opposite!
    const pullX = drag.sx - drag.x, pullY = drag.sy - drag.y;
    const pullLen = Math.hypot(pullX, pullY);
    if (pullLen < 14) { disc.state = 'tee'; return; }
    const power = Math.min(1, pullLen / 210);
    const sp = 520 + power * 1080;
    disc.vx = (pullX / pullLen) * sp;
    disc.vy = (pullY / pullLen) * sp;
    disc.state = 'fly';
    disc.trail.length = 0;
    shotBanks = 0; idleSlowT = 0;
    colI = 0;
    sfx.launch(power);
    burst(disc.x, disc.y, '#19e3ff', 14, 72);
  };
  bcv.addEventListener('pointerup', releaseDrag);
  bcv.addEventListener('pointercancel', releaseDrag);

  // Short 1-bounce geometry laser preview while aiming (teaches bank angles without giving away the whole labyrinth!)
  function tracePreview(ux, uy, maxDist = 420) {
    const pts = [[disc.x, disc.y]];
    let x = disc.x, y = disc.y, vx = ux, vy = uy, rem = maxDist, bounces = 0;
    const step = 6;
    while (rem > 0 && bounces <= 1) {
      x += vx * step; y += vy * step; rem -= step;
      let hit = false;
      if (x < pad.x + disc.r) { x = pad.x + disc.r; vx = Math.abs(vx); hit = true; }
      else if (x > pad.x + pad.w - disc.r) { x = pad.x + pad.w - disc.r; vx = -Math.abs(vx); hit = true; }
      if (y < pad.y + disc.r) { y = pad.y + disc.r; vy = Math.abs(vy); hit = true; }
      else if (y > pad.y + pad.h - disc.r) { y = pad.y + pad.h - disc.r; vy = -Math.abs(vy); hit = true; }
      if (!hit && course) {
        for (const w of course.walls) {
          const cl = segClosest(x, y, w.x1, w.y1, w.x2, w.y2);
          if (cl.d < disc.r + 5) {
            const nx = (x - cl.cx) / (cl.d || 1), ny = (y - cl.cy) / (cl.d || 1), vn = vx * nx + vy * ny;
            if (vn < 0) { vx -= 2 * vn * nx; vy -= 2 * vn * ny; x = cl.cx + nx * (disc.r + 5); y = cl.cy + ny * (disc.r + 5); hit = true; break; }
          }
        }
      }
      if (!hit && course) {
        for (const b of course.bumpers) {
          const d = Math.hypot(x - b.x, y - b.y);
          if (d < disc.r + b.r) {
            const nx = (x - b.x) / (d || 1), ny = (y - b.y) / (d || 1), vn = vx * nx + vy * ny;
            if (vn < 0) { vx -= 2 * vn * nx; vy -= 2 * vn * ny; x = b.x + nx * (disc.r + b.r); y = b.y + ny * (disc.r + b.r); hit = true; break; }
          }
        }
      }
      if (hit) { pts.push([x, y]); bounces++; rem = Math.min(rem, 150); }
    }
    pts.push([x, y]);
    return pts;
  }

  const drawLoop = (now) => {
    if (!alive) return;
    raf = requestAnimationFrame(drawLoop);
    const dt = Math.min(0.04, (now - lastT) / 1000 || 0.016);
    lastT = now;
    const tSec = now * 0.001;

    // Animate moving keeper drones & flash decay
    if (course && !freeMode) {
      course.goal.pulse += dt * 3.2;
      for (const w of course.walls) if (w.flash > 0) w.flash = Math.max(0, w.flash - dt * 3.5);
      for (const p of course.pads) if (p.flash > 0) p.flash = Math.max(0, p.flash - dt * 3.0);
      for (const b of course.bumpers) {
        if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 4);
        if (b.moving) b.y = b.by + Math.sin(tSec * b.moving.speed + b.moving.phase) * b.moving.amp;
      }
      for (const s of course.stars) s.pulse += dt * 4;
    }

    const curSp = Math.hypot(disc.vx, disc.vy);
    spin += dt * (disc.state === 'aim' || drag.on ? 13 : 4 + curSp * 0.012);

    // 0.15 s magnetic tether recall straight back to the Tee!
    if (disc.state === 'recall' && course) {
      const dx = course.tee.x - disc.x, dy = course.tee.y - disc.y, d = Math.hypot(dx, dy);
      const step = Math.min(d, Math.max(900, d * 12) * dt);
      if (d <= 12) {
        disc.x = course.tee.x; disc.y = course.tee.y; disc.state = 'tee'; disc.trail.length = 0;
        burst(disc.x, disc.y, '#19e3ff', 10, 52);
      } else {
        disc.x += (dx / d) * step; disc.y += (dy / d) * step;
      }
    } else if (disc.state === 'fly' && !drag.on) {
      const sub = Math.min(6, Math.max(1, Math.ceil(curSp * dt / 12))), sdt = dt / sub;
      let hit = false, hitBoost = false;
      for (let k = 0; k < sub; k++) {
        disc.x += disc.vx * sdt; disc.y += disc.vy * sdt;
        // Court outer walls
        if (disc.x < pad.x + disc.r) { disc.x = pad.x + disc.r; disc.vx = Math.abs(disc.vx) * 0.94; hit = true; }
        else if (disc.x > pad.x + pad.w - disc.r) { disc.x = pad.x + pad.w - disc.r; disc.vx = -Math.abs(disc.vx) * 0.94; hit = true; }
        if (disc.y < pad.y + disc.r) { disc.y = pad.y + disc.r; disc.vy = Math.abs(disc.vy) * 0.94; hit = true; }
        else if (disc.y > pad.y + pad.h - disc.r) { disc.y = pad.y + pad.h - disc.r; disc.vy = -Math.abs(disc.vy) * 0.94; hit = true; }

        if (!freeMode && course) {
          // Purple one-way speed pads
          for (const p of course.pads) {
            if (disc.x > p.x && disc.x < p.x + p.w && disc.y > p.y && disc.y < p.y + p.h) {
              const along = disc.vx * p.dx + disc.vy * p.dy;
              if (along > -80) {
                disc.vx += p.dx * 1650 * sdt; disc.vy += p.dy * 1650 * sdt;
                const s2 = Math.hypot(disc.vx, disc.vy);
                if (s2 > 1650) { disc.vx *= 1650 / s2; disc.vy *= 1650 / s2; }
                if (p.flash < 0.4) { sfx.boost(); popText(disc.x, disc.y - 22, 'BOOST!', '#b388ff'); }
                p.flash = 1;
              }
            }
          }
          // Walls / force fields / angled prisms
          for (const w of course.walls) {
            const cl = segClosest(disc.x, disc.y, w.x1, w.y1, w.x2, w.y2);
            const rr = disc.r + 5;
            if (cl.d < rr) {
              const nx = (disc.x - cl.cx) / (cl.d || 1), ny = (disc.y - cl.cy) / (cl.d || 1);
              const vn = disc.vx * nx + disc.vy * ny;
              disc.x = cl.cx + nx * rr; disc.y = cl.cy + ny * rr;
              if (vn < 0) {
                const rest = w.kind === 'prism' ? 1.04 : w.kind === 'field' ? 0.96 : 0.94;
                disc.vx -= (1 + rest) * vn * nx; disc.vy -= (1 + rest) * vn * ny;
                w.flash = 1; hit = true; if (w.kind === 'prism') hitBoost = true;
              }
            }
          }
          // Bumpers & patrol drones
          for (const b of course.bumpers) {
            const dx = disc.x - b.x, dy = disc.y - b.y, d = Math.hypot(dx, dy) || 1, rr = disc.r + b.r;
            if (d < rr) {
              const nx = dx / d, ny = dy / d, vn = disc.vx * nx + disc.vy * ny;
              disc.x = b.x + nx * rr; disc.y = b.y + ny * rr;
              if (vn < 0) {
                disc.vx -= 2.08 * vn * nx; disc.vy -= 2.08 * vn * ny;
                b.flash = 1; hit = true; hitBoost = true;
              }
            }
          }
          // Style stars
          for (const s of course.stars) {
            if (!s.got && Math.hypot(disc.x - s.x, disc.y - s.y) < disc.r + s.r + 4) {
              s.got = true; score += 100; sfx.star();
              burst(s.x, s.y, '#ffd23f', 18, 85);
              popText(s.x, s.y - 20, '+100 ★', '#ffd23f');
              updateHUD();
            }
          }
          // Goal pocket check!
          const g = course.goal;
          if (Math.hypot(disc.x - g.x, disc.y - g.y) < g.r + disc.r * 0.35) {
            disc.state = 'scored'; disc.x = g.x; disc.y = g.y; disc.vx = 0; disc.vy = 0;
            streak++;
            const bankBonus = shotBanks * 150;
            const holeOne = tries === 1 ? 250 : 0;
            const gained = 200 + bankBonus + holeOne;
            score += gained;
            if (score > bestScore) { bestScore = score; try { localStorage.setItem('ll_boot_best', String(bestScore)); } catch { /* ignore */ } }
            sfx.goal(shotBanks);
            burst(g.x, g.y, '#19e3ff', 28, 160);
            burst(g.x, g.y, '#ffd23f', 20, 120);
            const label = shotBanks >= 3 ? `TRIPLE BANK! +${gained}`
              : shotBanks === 2 ? `DOUBLE BANK! +${gained}`
              : tries === 1 ? `HOLE IN ONE! +${gained}`
              : `GOAL! +${gained}`;
            popText(g.x, g.y - 34, label, '#ffd23f', true);
            updateHUD();
            clearTimeout(nextHoleTimer);
            nextHoleTimer = setTimeout(() => { if (!hidden && !freeMode && disc.state === 'scored') { holeIdx++; resetToTee(true); } }, 1150);
            break;
          }
        } else {
          // Free-bounce mode 4 diamond bumpers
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
        if (!freeMode && shotBanks >= 2) popText(disc.x, disc.y - 20, `${shotBanks}x BANK`, COLORS[colI]);
      }
      if (freeMode) {
        const sp = Math.hypot(disc.vx, disc.vy) || 1;
        const tgt = sp > 580 ? 580 + (sp - 580) * Math.exp(-dt * 0.65) : 560;
        const sc = (sp + (tgt - sp) * Math.min(1, dt * 3)) / sp;
        disc.vx *= sc; disc.vy *= sc;
      } else if (disc.state === 'fly') {
        // Crisp low-friction air hockey glide; auto-recalls quickly if it slows to a crawl!
        const damp = Math.exp(-0.42 * dt);
        disc.vx *= damp; disc.vy *= damp;
        if (Math.hypot(disc.vx, disc.vy) < 115) {
          idleSlowT += dt;
          if (idleSlowT > 0.45) startRecall(false);
        } else idleSlowT = 0;
      }
    }

    const col = COLORS[colI];
    if (disc.state === 'fly' || disc.state === 'recall' || freeMode) {
      disc.trail.push([disc.x, disc.y, disc.state === 'recall' ? '#19e3ff' : col]);
      if (disc.trail.length > 28) disc.trail.shift();
    } else if (disc.trail.length) disc.trail.shift();

    // ---- RENDER ----
    bg.setTransform(bdpr, 0, 0, bdpr, 0, 0);
    bg.clearRect(0, 0, bw, bh);

    // Court glass border & subtle Tron grid
    bg.fillStyle = 'rgba(7,15,32,0.72)';
    bg.strokeStyle = '#1f4a7c';
    bg.lineWidth = 2.5;
    bg.beginPath(); bg.roundRect(pad.x, pad.y, pad.w, pad.h, 18); bg.fill(); bg.stroke();

    bg.save();
    bg.beginPath(); bg.roundRect(pad.x, pad.y, pad.w, pad.h, 18); bg.clip();
    bg.strokeStyle = 'rgba(42,88,150,.15)'; bg.lineWidth = 1;
    for (let gx = pad.x + 56; gx < pad.x + pad.w; gx += 56) { bg.beginPath(); bg.moveTo(gx, pad.y); bg.lineTo(gx, pad.y + pad.h); bg.stroke(); }
    for (let gy = pad.y + 56; gy < pad.y + pad.h; gy += 56) { bg.beginPath(); bg.moveTo(pad.x, gy); bg.lineTo(pad.x + pad.w, gy); bg.stroke(); }

    if (!freeMode && course) {
      // Purple One-Way Speed Pads
      for (const p of course.pads) {
        bg.fillStyle = `rgba(154,123,255,${0.14 + p.flash * 0.25})`;
        bg.strokeStyle = `rgba(182,148,255,${0.6 + p.flash * 0.4})`;
        bg.lineWidth = 2;
        bg.beginPath(); bg.roundRect(p.x, p.y, p.w, p.h, 10); bg.fill(); bg.stroke();
        // Animated directional chevrons
        bg.strokeStyle = 'rgba(218,195,255,0.85)'; bg.lineWidth = 2.5;
        const phase = (tSec * 70) % 34;
        for (let cx0 = p.x + 16 + phase; cx0 < p.x + p.w - 14; cx0 += 34) {
          const cy0 = p.y + p.h * 0.5;
          bg.beginPath(); bg.moveTo(cx0 - 8, cy0 - 11); bg.lineTo(cx0 + 5, cy0); bg.lineTo(cx0 - 8, cy0 + 11); bg.stroke();
        }
      }

      // Launch Tee Pad
      const tee = course.tee;
      bg.strokeStyle = 'rgba(25,227,255,0.45)'; bg.lineWidth = 2;
      bg.setLineDash([6, 6]);
      bg.beginPath(); bg.arc(tee.x, tee.y, tee.r, 0, 6.283); bg.stroke();
      bg.setLineDash([]);
      bg.fillStyle = 'rgba(25,227,255,0.08)';
      bg.beginPath(); bg.arc(tee.x, tee.y, tee.r, 0, 6.283); bg.fill();

      // Glowing Goal Pocket
      const g = course.goal, gPulse = 0.5 + 0.5 * Math.sin(g.pulse);
      const grad = bg.createRadialGradient(g.x, g.y, 4, g.x, g.y, g.r * 1.9);
      grad.addColorStop(0, 'rgba(255,154,31,0.55)');
      grad.addColorStop(0.55, 'rgba(255,138,31,0.22)');
      grad.addColorStop(1, 'rgba(255,138,31,0)');
      bg.fillStyle = grad; bg.beginPath(); bg.arc(g.x, g.y, g.r * 1.9, 0, 6.283); bg.fill();
      bg.fillStyle = '#070f20'; bg.strokeStyle = '#ff9d2e'; bg.lineWidth = 3.5;
      bg.beginPath(); bg.arc(g.x, g.y, g.r, 0, 6.283); bg.stroke(); bg.fill();
      bg.strokeStyle = `rgba(255,210,63,${0.4 + gPulse * 0.5})`; bg.lineWidth = 2;
      bg.beginPath(); bg.arc(g.x, g.y, g.r * (0.58 + gPulse * 0.12), 0, 6.283); bg.stroke();
      bg.fillStyle = '#ffd23f'; bg.font = '700 11px Rajdhani, system-ui, sans-serif';
      bg.textAlign = 'center'; bg.textBaseline = 'middle'; bg.fillText('GOAL', g.x, g.y + 1);

      // Walls, Force Fields & Angled Mirror Prisms
      for (const w of course.walls) {
        const wCol = w.kind === 'prism' ? '#19e3ff' : w.kind === 'field' ? '#ff5ca8' : '#7ea8e8';
        bg.save();
        bg.lineCap = 'round';
        bg.shadowColor = wCol; bg.shadowBlur = 12 + w.flash * 22;
        bg.strokeStyle = w.flash > 0.05 ? '#ffffff' : wCol;
        bg.lineWidth = w.kind === 'field' ? 7 : 10;
        bg.beginPath(); bg.moveTo(w.x1, w.y1); bg.lineTo(w.x2, w.y2); bg.stroke();
        // End-cap poles
        bg.fillStyle = '#eaf4ff';
        bg.beginPath(); bg.arc(w.x1, w.y1, 5.5, 0, 6.283); bg.arc(w.x2, w.y2, 5.5, 0, 6.283); bg.fill();
        bg.restore();
      }

      // Neon Bumpers & Patrol Keeper Drones
      for (const b of course.bumpers) {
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

      // Floating Gold Style Stars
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

      // Magnetic Recall tether line
      if (disc.state === 'recall') {
        bg.strokeStyle = 'rgba(25,227,255,0.75)'; bg.lineWidth = 2.5;
        bg.setLineDash([8, 6]);
        bg.beginPath(); bg.moveTo(tee.x, tee.y); bg.lineTo(disc.x, disc.y); bg.stroke();
        bg.setLineDash([]);
      }

      // Live Slingshot Aim Sightline (1st bounce preview + power ring!)
      if (disc.state === 'aim' && drag.on) {
        const pullX = drag.sx - drag.x, pullY = drag.sy - drag.y, pullLen = Math.hypot(pullX, pullY);
        if (pullLen > 12) {
          const ux = pullX / pullLen, uy = pullY / pullLen, power = Math.min(1, pullLen / 210);
          const pts = tracePreview(ux, uy, 220 + power * 260);
          bg.save();
          bg.strokeStyle = power > 0.78 ? '#ffd23f' : '#19e3ff';
          bg.lineWidth = 2.5; bg.setLineDash([8, 8]);
          bg.beginPath(); bg.moveTo(pts[0][0], pts[0][1]);
          for (let i = 1; i < pts.length; i++) bg.lineTo(pts[i][0], pts[i][1]);
          bg.stroke(); bg.setLineDash([]);
          // Pull-back rubber tension tether
          bg.strokeStyle = 'rgba(255,255,255,0.35)'; bg.lineWidth = 2;
          bg.beginPath(); bg.moveTo(disc.x, disc.y); bg.lineTo(disc.x - ux * Math.min(110, pullLen * 0.55), disc.y - uy * Math.min(110, pullLen * 0.55)); bg.stroke();
          // Power arc around disc
          bg.strokeStyle = power > 0.8 ? '#ff8a1f' : '#19e3ff'; bg.lineWidth = 4;
          bg.beginPath(); bg.arc(disc.x, disc.y, disc.r + 10, -Math.PI / 2, -Math.PI / 2 + power * 6.283); bg.stroke();
          bg.restore();
        }
      }
    } else if (freeMode) {
      // 4 glowing diamond bumpers in Free Bounce mode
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

    // Shockwave rings
    for (let i = rings.length - 1; i >= 0; i--) {
      const rg = rings[i]; rg.r += dt * 290; rg.a -= dt * 2.2;
      if (rg.a <= 0) { rings.splice(i, 1); continue; }
      bg.strokeStyle = rg.col; bg.globalAlpha = rg.a * 0.72; bg.lineWidth = 2.5;
      bg.beginPath(); bg.arc(rg.x, rg.y, rg.r, 0, 6.283); bg.stroke();
    }
    bg.globalAlpha = 1;

    // Motion ribbon trail
    for (let i = 1; i < disc.trail.length; i++) {
      const f = i / disc.trail.length, a = disc.trail[i - 1], b = disc.trail[i];
      bg.strokeStyle = b[2]; bg.globalAlpha = f * f * 0.65; bg.lineWidth = 3 + f * (disc.r * 0.85); bg.lineCap = 'round';
      bg.beginPath(); bg.moveTo(a[0], a[1]); bg.lineTo(b[0], b[1]); bg.stroke();
    }
    bg.globalAlpha = 1;

    // Sparks
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]; s.life -= dt; if (s.life <= 0) { sparks.splice(i, 1); continue; }
      s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.93; s.vy *= 0.93;
      bg.fillStyle = s.col; bg.globalAlpha = s.life / s.max;
      bg.beginPath(); bg.arc(s.x, s.y, 2.5, 0, 6.283); bg.fill();
    }
    bg.globalAlpha = 1;

    // Tron Identity Disc
    bg.save(); bg.translate(disc.x, disc.y); bg.rotate(spin);
    bg.shadowColor = col; bg.shadowBlur = disc.state === 'aim' ? 28 : 20;
    bg.fillStyle = '#091122'; bg.beginPath(); bg.arc(0, 0, disc.r, 0, 6.283); bg.fill();
    bg.strokeStyle = col; bg.lineWidth = 4; bg.beginPath(); bg.arc(0, 0, disc.r - 2, 0, 6.283); bg.stroke();
    bg.lineWidth = 2; bg.strokeStyle = '#ffffffcc';
    for (let k = 0; k < 3; k++) { bg.beginPath(); bg.arc(0, 0, disc.r * 0.56, k * 2.094, k * 2.094 + 1.05); bg.stroke(); }
    bg.fillStyle = '#040812'; bg.beginPath(); bg.arc(0, 0, disc.r * 0.28, 0, 6.283); bg.fill();
    bg.restore();

    // Floating callout text (clamped cleanly inside the court so big callouts never clip!)
    for (let i = pops.length - 1; i >= 0; i--) {
      const p = pops[i]; p.life -= dt; if (p.life <= 0) { pops.splice(i, 1); continue; }
      p.y -= dt * (p.big ? 38 : 28);
      const px = Math.max(pad.x + (p.big ? 130 : 72), Math.min(pad.x + pad.w - (p.big ? 130 : 72), p.x));
      const py = Math.max(pad.y + 34, p.y);
      bg.save(); bg.globalAlpha = Math.min(1, p.life / (p.max * 0.4));
      bg.font = `700 ${p.big ? 28 : 16}px Rajdhani, system-ui, sans-serif`;
      bg.textAlign = 'center'; bg.fillStyle = p.col;
      bg.shadowColor = p.col; bg.shadowBlur = 12;
      bg.fillText(p.text, px, py); bg.restore();
    }
    bg.restore(); // end court clip
  };

  raf = requestAnimationFrame(drawLoop);

  const hide = () => {
    if (hidden) return; hidden = true;
    clearTimeout(nextHoleTimer);
    if (topRO) topRO.disconnect();
    removeEventListener('keydown', onKey);
    removeEventListener('resize', fit);
    el.classList.add('done');
    setTimeout(() => { alive = false; cancelAnimationFrame(raf); el.remove(); }, 420);
  };
  goBtn.addEventListener('click', (e) => { e.stopPropagation(); hide(); });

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
      goBtn.classList.add('show');
      // Stay open! Let the player practice bank shots & trick plays as long as they want until clicking ENTER ARENA.
    },
  };
}
