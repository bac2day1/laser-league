// Clean original loading screen: simple click-draggable bouncing Tron disc in a nearly-empty neon room with centered loading UI.
// All 5 full skill mini-games live on the main menu under MINI-GAMES.

export function mountBootGame(parent = document.body) {
  const el = document.createElement('div');
  el.id = 'll-boot';
  el.innerHTML = `
    <canvas class="boot-cv"></canvas>
    <div class="boot-ui">
      <div class="boot-title">LASER LEAGUE</div>
      <div class="boot-bar"><div class="boot-fill"></div></div>
      <div class="boot-sub">Loading 3D engine…</div>
      <div class="boot-tip">Click, drag &amp; throw the disc to bounce!</div>
      <div class="boot-meta"><span class="boot-bnc">BOUNCES: 0</span></div>
      <button class="boot-go">ENTER ARENA</button>
    </div>
  `;
  parent.appendChild(el);

  const bcv = el.querySelector('.boot-cv');
  const bg = bcv.getContext('2d');
  const fill = el.querySelector('.boot-fill');
  const sub = el.querySelector('.boot-sub');
  const bncEl = el.querySelector('.boot-bnc');
  const goBtn = el.querySelector('.boot-go');
  const COLORS = ['#19e3ff', '#ff8a1f', '#9a7bff', '#ffd23f'];

  let bw = 0, bh = 0, bdpr = 1, alive = true, hidden = false, raf = 0, lastT = performance.now(), colI = 0, spin = 0, bounces = 0;
  const startedAt = performance.now(), MIN_SHOW_MS = 2200;
  let readyToHide = false, interacted = false, autoTimer = 0;

  const discB = { x: 240, y: 180, vx: 520, vy: 340, r: 26, trail: [] };
  const sparks = [], rings = [], drag = { on: false, pid: -1, x: 0, y: 0, hist: [] };
  const bumpers = () => [
    { x: bw * 0.19, y: bh * 0.25, r: 30 }, { x: bw * 0.81, y: bh * 0.25, r: 30 },
    { x: bw * 0.19, y: bh * 0.75, r: 30 }, { x: bw * 0.81, y: bh * 0.75, r: 30 },
  ];

  const fitB = () => {
    bdpr = Math.min(devicePixelRatio || 1, 2); bw = innerWidth; bh = innerHeight;
    bcv.width = bw * bdpr; bcv.height = bh * bdpr;
    discB.x = Math.max(40, Math.min(bw - 40, discB.x));
    discB.y = Math.max(40, Math.min(bh - 40, discB.y));
  };
  fitB(); discB.x = bw * 0.28; discB.y = bh * 0.34;
  addEventListener('resize', fitB);

  const burst = (x, y, col, n = 14) => {
    rings.push({ x, y, r: 10, max: 110, a: 1, col });
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, s = 100 + Math.random() * 320;
      sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.45 + Math.random() * 0.3, max: 0.75, col });
    }
  };

  bcv.addEventListener('pointerdown', (e) => {
    drag.on = true; drag.pid = e.pointerId; drag.x = e.clientX; drag.y = e.clientY;
    drag.hist = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
    discB.x = e.clientX; discB.y = e.clientY; discB.vx = 0; discB.vy = 0;
    interacted = true; clearTimeout(autoTimer);
    bcv.classList.add('grab');
    try { bcv.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  });
  bcv.addEventListener('pointermove', (e) => {
    if (!drag.on || e.pointerId !== drag.pid) return;
    const now = performance.now();
    drag.x = e.clientX; drag.y = e.clientY;
    drag.hist.push({ x: e.clientX, y: e.clientY, t: now });
    while (drag.hist.length > 2 && now - drag.hist[0].t > 75) drag.hist.shift();
    discB.x = e.clientX; discB.y = e.clientY;
  });
  const releaseDrag = (e) => {
    if (!drag.on || (e && e.pointerId !== drag.pid)) return;
    drag.on = false; bcv.classList.remove('grab');
    const now = performance.now(), first = drag.hist[0] || { x: drag.x, y: drag.y, t: now - 16 };
    const dtS = Math.max(0.016, (now - first.t) / 1000);
    let tvx = (drag.x - first.x) / dtS, tvy = (drag.y - first.y) / dtS;
    const tsp = Math.hypot(tvx, tvy);
    if (tsp < 180) { const a = Math.random() * 6.283; tvx = Math.cos(a) * 720; tvy = Math.sin(a) * 720; }
    else if (tsp > 1800) { tvx *= 1800 / tsp; tvy *= 1800 / tsp; }
    discB.vx = tvx; discB.vy = tvy;
    colI = (colI + 1) % COLORS.length;
    burst(discB.x, discB.y, COLORS[colI], 18);
    if (readyToHide) { clearTimeout(autoTimer); autoTimer = setTimeout(hide, 2200); }
  };
  bcv.addEventListener('pointerup', releaseDrag);
  bcv.addEventListener('pointercancel', releaseDrag);

  const drawBoot = (now) => {
    if (!alive) return;
    raf = requestAnimationFrame(drawBoot);
    const dt = Math.min(0.04, (now - lastT) / 1000 || 0.016); lastT = now;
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
          if (d < rr) { const nx = dx / d, ny = dy / d, vn = discB.vx * nx + discB.vy * ny; discB.x = b.x + nx * rr; discB.y = b.y + ny * rr; if (vn < 0) { discB.vx -= 2.04 * vn * nx; discB.vy -= 2.04 * vn * ny; hit = true; } }
        }
      }
      const sp = Math.hypot(discB.vx, discB.vy) || 1;
      const targetSp = sp > 560 ? 560 + (sp - 560) * Math.exp(-dt * 0.65) : 540;
      discB.vx *= (sp + (targetSp - sp) * Math.min(1, dt * 3)) / sp;
      discB.vy *= (sp + (targetSp - sp) * Math.min(1, dt * 3)) / sp;
      if (hit) { bounces++; bncEl.textContent = `BOUNCES: ${bounces}`; colI = (colI + 1) % COLORS.length; burst(discB.x, discB.y, COLORS[colI]); }
    }
    const col = COLORS[colI];
    discB.trail.push([discB.x, discB.y, col]); if (discB.trail.length > 30) discB.trail.shift();
    bg.setTransform(bdpr, 0, 0, bdpr, 0, 0);
    bg.clearRect(0, 0, bw, bh);
    bg.strokeStyle = 'rgba(35,66,115,.16)'; bg.lineWidth = 1;
    for (let x = 0; x < bw; x += 64) { bg.beginPath(); bg.moveTo(x, 0); bg.lineTo(x, bh); bg.stroke(); }
    for (let y = 0; y < bh; y += 64) { bg.beginPath(); bg.moveTo(0, y); bg.lineTo(bw, y); bg.stroke(); }
    for (const b of bumpers()) {
      bg.save(); bg.translate(b.x, b.y); bg.rotate(Math.PI / 4);
      bg.fillStyle = '#0c1832'; bg.strokeStyle = '#9a7bffbb'; bg.lineWidth = 2.5;
      bg.fillRect(-21, -21, 42, 42); bg.strokeRect(-21, -21, 42, 42); bg.restore();
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const rg = rings[i]; rg.r += dt * 280; rg.a -= dt * 2.1;
      if (rg.a <= 0) { rings.splice(i, 1); continue; }
      bg.strokeStyle = rg.col; bg.globalAlpha = rg.a * 0.72; bg.lineWidth = 2.5;
      bg.beginPath(); bg.arc(rg.x, rg.y, rg.r, 0, 6.283); bg.stroke();
    }
    bg.globalAlpha = 1;
    for (let i = 1; i < discB.trail.length; i++) {
      const f = i / discB.trail.length, a = discB.trail[i - 1], b = discB.trail[i];
      bg.strokeStyle = b[2]; bg.globalAlpha = f * f * 0.68; bg.lineWidth = 4 + f * 20; bg.lineCap = 'round';
      bg.beginPath(); bg.moveTo(a[0], a[1]); bg.lineTo(b[0], b[1]); bg.stroke();
    }
    bg.globalAlpha = 1;
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]; s.life -= dt; if (s.life <= 0) { sparks.splice(i, 1); continue; }
      s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.94; s.vy *= 0.94;
      bg.fillStyle = s.col; bg.globalAlpha = s.life / s.max;
      bg.beginPath(); bg.arc(s.x, s.y, 2.6, 0, 6.283); bg.fill();
    }
    bg.globalAlpha = 1;
    bg.save(); bg.translate(discB.x, discB.y); bg.rotate(spin);
    bg.shadowColor = col; bg.shadowBlur = drag.on ? 32 : 22;
    bg.fillStyle = '#091122'; bg.beginPath(); bg.arc(0, 0, discB.r, 0, 6.283); bg.fill();
    bg.strokeStyle = col; bg.lineWidth = 4.5; bg.beginPath(); bg.arc(0, 0, discB.r - 2, 0, 6.283); bg.stroke();
    bg.lineWidth = 2.2; bg.strokeStyle = '#ffffffcc';
    for (let k = 0; k < 3; k++) { bg.beginPath(); bg.arc(0, 0, discB.r * 0.56, k * 2.094, k * 2.094 + 1.05); bg.stroke(); }
    bg.fillStyle = '#040812'; bg.beginPath(); bg.arc(0, 0, discB.r * 0.3, 0, 6.283); bg.fill();
    bg.restore();
  };
  raf = requestAnimationFrame(drawBoot);

  const hide = () => {
    if (hidden) return; hidden = true;
    clearTimeout(autoTimer);
    el.classList.add('done');
    setTimeout(() => { alive = false; cancelAnimationFrame(raf); removeEventListener('resize', fitB); el.remove(); }, 420);
  };
  goBtn.addEventListener('click', hide);
  const safety = setTimeout(hide, 12000);

  return {
    step(p, msg) { fill.style.width = `${Math.max(8, Math.min(100, Math.round(p * 100)))}%`; if (msg) sub.textContent = msg; },
    done() {
      clearTimeout(safety);
      readyToHide = true;
      fill.style.width = '100%';
      sub.textContent = 'Arena Ready!';
      goBtn.classList.add('show');
      const remain = Math.max(400, MIN_SHOW_MS - (performance.now() - startedAt));
      if (!drag.on) autoTimer = setTimeout(() => { if (!drag.on) hide(); }, interacted ? Math.max(remain, 1600) : remain);
    },
  };
}
