// Dedicated same-origin OffscreenCanvas worker for the Laser League loading screen.
// Runs physics + 2D neon rendering off the main thread so heavy 3D/WebGL startup can never hang the disc.
const COLORS = ['#19e3ff', '#ff8a1f', '#9a7bff', '#ffd23f'];
let canvas = null, bg = null, bw = 800, bh = 600, bdpr = 1;
let alive = false, raf = 0, lastT = 0, colI = 0, spin = 0, bounces = 0;
let frames = 0, travel = 0, startMs = 0, movedSent = false, firstFrameSent = false;
const discB = { x: 240, y: 180, vx: -460, vy: -420, r: 26, trail: [] };
const sparks = [], rings = [];
const drag = { on: false, x: 0, y: 0, hist: [] };

const bumpers = () => [
  { x: bw * 0.19, y: bh * 0.25, r: 30 }, { x: bw * 0.81, y: bh * 0.25, r: 30 },
  { x: bw * 0.19, y: bh * 0.75, r: 30 }, { x: bw * 0.81, y: bh * 0.75, r: 30 },
];

const aimInitialShot = () => {
  discB.x = bw * 0.30;
  discB.y = bh * 0.38;
  const tx = bw * 0.19 + 26, ty = bh * 0.25 - 10;
  const dx = tx - discB.x, dy = ty - discB.y, d = Math.hypot(dx, dy) || 1;
  discB.vx = (dx / d) * 600;
  discB.vy = (dy / d) * 600;
};

const burst = (x, y, col, n = 14) => {
  rings.push({ x, y, r: 10, max: 110, a: 1, col });
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, s = 100 + Math.random() * 320;
    sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.45 + Math.random() * 0.3, max: 0.75, col });
  }
};

const stepAndDraw = (now) => {
  if (!alive || !bg) return;
  raf = self.requestAnimationFrame(stepAndDraw);
  const dt = Math.min(0.04, (now - lastT) / 1000 || 0.016);
  lastT = now;
  const prevX = discB.x, prevY = discB.y;
  const curSp = Math.hypot(discB.vx, discB.vy);
  spin += dt * (drag.on ? 14 : 6 + curSp * 0.012);
  if (!drag.on) {
    const subN = Math.min(4, Math.max(1, Math.ceil(curSp * dt / 18))), sdt = dt / subN;
    let hit = false;
    const bmps = bumpers();
    for (let k = 0; k < subN; k++) {
      discB.x += discB.vx * sdt; discB.y += discB.vy * sdt;
      if (discB.x < discB.r) { discB.x = discB.r; discB.vx = Math.abs(discB.vx) * 0.96; hit = true; }
      else if (discB.x > bw - discB.r) { discB.x = bw - discB.r; discB.vx = -Math.abs(discB.vx) * 0.96; hit = true; }
      if (discB.y < discB.r) { discB.y = discB.r; discB.vy = Math.abs(discB.vy) * 0.96; hit = true; }
      else if (discB.y > bh - discB.r) { discB.y = bh - discB.r; discB.vy = -Math.abs(discB.vy) * 0.96; hit = true; }
      for (const b of bmps) {
        const dx = discB.x - b.x, dy = discB.y - b.y, d = Math.hypot(dx, dy) || 1, rr = discB.r + b.r;
        if (d < rr) {
          const nx = dx / d, ny = dy / d, vn = discB.vx * nx + discB.vy * ny;
          discB.x = b.x + nx * rr; discB.y = b.y + ny * rr;
          if (vn < 0) { discB.vx -= 2.04 * vn * nx; discB.vy -= 2.04 * vn * ny; hit = true; }
        }
      }
    }
    const sp = Math.hypot(discB.vx, discB.vy) || 1;
    const targetSp = sp > 560 ? 560 + (sp - 560) * Math.exp(-dt * 0.65) : 540;
    discB.vx *= (sp + (targetSp - sp) * Math.min(1, dt * 3)) / sp;
    discB.vy *= (sp + (targetSp - sp) * Math.min(1, dt * 3)) / sp;
    if (hit) {
      bounces++;
      colI = (colI + 1) % COLORS.length;
      burst(discB.x, discB.y, COLORS[colI]);
      self.postMessage({ type: 'bounce', bounces });
    }
  }
  frames++;
  travel += Math.hypot(discB.x - prevX, discB.y - prevY);

  const col = COLORS[colI];
  discB.trail.push([discB.x, discB.y, col]); if (discB.trail.length > 30) discB.trail.shift();
  bg.setTransform(bdpr, 0, 0, bdpr, 0, 0);
  bg.clearRect(0, 0, bw, bh);
  bg.strokeStyle = 'rgba(40,82,148,.22)'; bg.lineWidth = 1;
  for (let x = 0; x < bw; x += 64) { bg.beginPath(); bg.moveTo(x, 0); bg.lineTo(x, bh); bg.stroke(); }
  for (let y = 0; y < bh; y += 64) { bg.beginPath(); bg.moveTo(0, y); bg.lineTo(bw, y); bg.stroke(); }
  for (const b of bumpers()) {
    bg.save(); bg.translate(b.x, b.y); bg.rotate(Math.PI / 4);
    bg.shadowColor = '#9a7bff'; bg.shadowBlur = 16;
    bg.fillStyle = '#122248'; bg.strokeStyle = '#b49aff'; bg.lineWidth = 3;
    bg.fillRect(-22, -22, 44, 44); bg.strokeRect(-22, -22, 44, 44);
    bg.shadowBlur = 0; bg.strokeStyle = 'rgba(25,227,255,.55)'; bg.lineWidth = 1.5;
    bg.strokeRect(-12, -12, 24, 24);
    bg.restore();
  }
  for (let i = rings.length - 1; i >= 0; i--) {
    const rg = rings[i]; rg.r += dt * 280; rg.a -= dt * 2.1;
    if (rg.a <= 0) { rings.splice(i, 1); continue; }
    bg.strokeStyle = rg.col; bg.globalAlpha = rg.a * 0.78; bg.lineWidth = 2.8;
    bg.beginPath(); bg.arc(rg.x, rg.y, rg.r, 0, 6.283); bg.stroke();
  }
  bg.globalAlpha = 1;
  for (let i = 1; i < discB.trail.length; i++) {
    const f = i / discB.trail.length, a = discB.trail[i - 1], b = discB.trail[i];
    bg.strokeStyle = b[2]; bg.globalAlpha = f * f * 0.72; bg.lineWidth = 4 + f * 20; bg.lineCap = 'round';
    bg.beginPath(); bg.moveTo(a[0], a[1]); bg.lineTo(b[0], b[1]); bg.stroke();
  }
  bg.globalAlpha = 1;
  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i]; s.life -= dt; if (s.life <= 0) { sparks.splice(i, 1); continue; }
    s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.94; s.vy *= 0.94;
    bg.fillStyle = s.col; bg.globalAlpha = s.life / s.max;
    bg.beginPath(); bg.arc(s.x, s.y, 2.8, 0, 6.283); bg.fill();
  }
  bg.globalAlpha = 1;
  bg.save(); bg.translate(discB.x, discB.y); bg.rotate(spin);
  bg.shadowColor = col; bg.shadowBlur = drag.on ? 34 : 24;
  bg.fillStyle = '#091122'; bg.beginPath(); bg.arc(0, 0, discB.r, 0, 6.283); bg.fill();
  bg.strokeStyle = col; bg.lineWidth = 4.5; bg.beginPath(); bg.arc(0, 0, discB.r - 2, 0, 6.283); bg.stroke();
  bg.lineWidth = 2.2; bg.strokeStyle = '#ffffffdd';
  for (let k = 0; k < 3; k++) { bg.beginPath(); bg.arc(0, 0, discB.r * 0.56, k * 2.094, k * 2.094 + 1.05); bg.stroke(); }
  bg.fillStyle = '#040812'; bg.beginPath(); bg.arc(0, 0, discB.r * 0.3, 0, 6.283); bg.fill();
  bg.restore();

  if (!firstFrameSent) { firstFrameSent = true; self.postMessage({ type: 'firstFrame' }); }
  if (!movedSent && frames >= 6 && travel >= 70 && (bounces >= 1 || (now - startMs) >= 380)) {
    movedSent = true;
    self.postMessage({ type: 'moved', frames, bounces, travel });
  }
};

self.onmessage = (e) => {
  const m = e.data;
  if (!m) return;
  if (m.type === 'init') {
    canvas = m.canvas; bw = Math.max(320, m.w || 800); bh = Math.max(240, m.h || 600); bdpr = m.dpr || 1;
    canvas.width = Math.max(1, Math.round(bw * bdpr));
    canvas.height = Math.max(1, Math.round(bh * bdpr));
    bg = canvas.getContext('2d');
    if (!bg) { self.postMessage({ type: 'failed' }); return; }
    aimInitialShot();
    alive = true;
    startMs = lastT = performance.now();
    stepAndDraw(startMs); // draw frame 0 immediately without waiting
  } else if (m.type === 'resize') {
    const nw = Math.max(320, m.w || bw), nh = Math.max(240, m.h || bh);
    const wasTiny = bw < 100 || bh < 100;
    bw = nw; bh = nh; bdpr = m.dpr || 1;
    if (canvas) {
      canvas.width = Math.max(1, Math.round(bw * bdpr));
      canvas.height = Math.max(1, Math.round(bh * bdpr));
    }
    if (wasTiny) aimInitialShot();
    else {
      discB.x = Math.max(40, Math.min(bw - 40, discB.x));
      discB.y = Math.max(40, Math.min(bh - 40, discB.y));
    }
  } else if (m.type === 'down') {
    drag.on = true; drag.x = m.x; drag.y = m.y;
    drag.hist = [{ x: m.x, y: m.y, t: m.t }];
    discB.x = m.x; discB.y = m.y; discB.vx = 0; discB.vy = 0;
  } else if (m.type === 'move') {
    if (!drag.on) return;
    drag.x = m.x; drag.y = m.y;
    drag.hist.push({ x: m.x, y: m.y, t: m.t });
    while (drag.hist.length > 2 && m.t - drag.hist[0].t > 75) drag.hist.shift();
    discB.x = m.x; discB.y = m.y;
  } else if (m.type === 'up') {
    if (!drag.on) return;
    drag.on = false;
    const first = drag.hist[0] || { x: drag.x, y: drag.y, t: m.t - 16 };
    const dtS = Math.max(0.016, (m.t - first.t) / 1000);
    let tvx = (drag.x - first.x) / dtS, tvy = (drag.y - first.y) / dtS;
    const tsp = Math.hypot(tvx, tvy);
    if (tsp < 180) { const a = Math.random() * 6.283; tvx = Math.cos(a) * 720; tvy = Math.sin(a) * 720; }
    else if (tsp > 1800) { tvx *= 1800 / tsp; tvy *= 1800 / tsp; }
    discB.vx = tvx; discB.vy = tvy;
    colI = (colI + 1) % COLORS.length;
    burst(discB.x, discB.y, COLORS[colI], 18);
  } else if (m.type === 'stop') {
    alive = false;
    self.cancelAnimationFrame(raf);
  }
};
