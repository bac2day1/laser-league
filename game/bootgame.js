// Clean original loading screen: click-draggable bouncing Tron disc in a neon room with centered loading UI.
// Uses a same-origin OffscreenCanvas Web Worker (game/boot-worker.js) so heavy 3D/WebGL startup can NEVER freeze the disc,
// with an automatic 220 ms first-frame watchdog that transparently swaps to main-thread 2D canvas if a browser blocks workers/OffscreenCanvas.

export function mountBootGame(parent = document.body) {
  const el = document.createElement('div');
  el.id = 'll-boot';
  el.innerHTML = `
    <canvas class="boot-cv"></canvas>
    <div class="boot-ui">
      <img class="boot-title" src="/assets/brand/vyro-disc-league.svg" width="586" height="166" alt="Vyro Disc League">
      <div class="boot-tag">STEAL THE SUN.</div>
      <div class="boot-bar"><div class="boot-fill"></div></div>
      <div class="boot-sub">Warming up disc…</div>
      <div class="boot-tip">Click, drag &amp; throw the disc to bounce!</div>
      <div class="boot-meta"><span class="boot-bnc">BOUNCES: 0</span></div>
      <button class="boot-go">ENTER ARENA</button>
    </div>
  `;
  parent.appendChild(el);

  let bcv = el.querySelector('.boot-cv');
  const fill = el.querySelector('.boot-fill');
  const sub = el.querySelector('.boot-sub');
  const bncEl = el.querySelector('.boot-bnc');
  const goBtn = el.querySelector('.boot-go');

  const startedAt = performance.now(), MIN_SHOW_MS = 2200;
  let hidden = false, readyToHide = false, interacted = false, autoTimer = 0;
  let dragOn = false, dragPid = -1;

  const getDims = () => ({
    w: Math.max(320, el.clientWidth || innerWidth || document.documentElement.clientWidth || 1280),
    h: Math.max(240, el.clientHeight || innerHeight || document.documentElement.clientHeight || 720),
    dpr: Math.min(devicePixelRatio || 1, 2),
  });

  let resolveMoving;
  let movedResolved = false;
  const movingP = new Promise((res) => { resolveMoving = res; });
  const markMoved = () => {
    if (movedResolved) return;
    movedResolved = true;
    clearTimeout(movingFallback);
    resolveMoving();
  };
  const movingFallback = setTimeout(markMoved, 950);

  let worker = null, stopLocal = null, onResize = null, ro = null, watchdog = 0, localStarted = false;

  const startLocalFallback = () => {
    if (localStarted || hidden) return;
    localStarted = true;
    clearTimeout(watchdog);
    if (worker) { try { worker.terminate(); } catch { /* ignore */ } worker = null; }
    // Replace canvas if transferControlToOffscreen already detached it
    const fresh = document.createElement('canvas');
    fresh.className = 'boot-cv';
    bcv.replaceWith(fresh);
    bcv = fresh;

    const bg = bcv.getContext('2d');
    if (!bg) { markMoved(); return; }
    const COLORS = ['#19e3ff', '#ff8a1f', '#9a7bff', '#ffd23f'];
    let bw = 800, bh = 600, bdpr = 1, alive = true, raf = 0, lastT = performance.now(), colI = 0, spin = 0, bounces = 0;
    let frames = 0, travel = 0;
    const discB = { x: 240, y: 180, vx: -460, vy: -420, r: 26, trail: [] };
    const sparks = [], rings = [], drag = { x: 0, y: 0, hist: [] };
    const bumpers = () => [
      { x: bw * 0.19, y: bh * 0.25, r: 30 }, { x: bw * 0.81, y: bh * 0.25, r: 30 },
      { x: bw * 0.19, y: bh * 0.75, r: 30 }, { x: bw * 0.81, y: bh * 0.75, r: 30 },
    ];
    const fitLocal = () => {
      const d = getDims();
      bw = d.w; bh = d.h; bdpr = d.dpr;
      bcv.width = Math.round(bw * bdpr); bcv.height = Math.round(bh * bdpr);
      discB.x = Math.max(40, Math.min(bw - 40, discB.x));
      discB.y = Math.max(40, Math.min(bh - 40, discB.y));
    };
    fitLocal();
    discB.x = bw * 0.30; discB.y = bh * 0.38;
    { const tx = bw * 0.19 + 26, ty = bh * 0.25 - 10, dx = tx - discB.x, dy = ty - discB.y, d = Math.hypot(dx, dy) || 1; discB.vx = (dx / d) * 600; discB.vy = (dy / d) * 600; }
    if (onResize) removeEventListener('resize', onResize);
    onResize = fitLocal;
    addEventListener('resize', onResize);

    const burst = (x, y, col, n = 14) => {
      rings.push({ x, y, r: 10, max: 110, a: 1, col });
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, s = 100 + Math.random() * 320;
        sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.45 + Math.random() * 0.3, max: 0.75, col });
      }
    };
    bcv.addEventListener('pointerdown', (e) => {
      dragOn = true; dragPid = e.pointerId; drag.x = e.clientX; drag.y = e.clientY;
      drag.hist = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
      discB.x = e.clientX; discB.y = e.clientY; discB.vx = 0; discB.vy = 0;
      interacted = true; clearTimeout(autoTimer);
      bcv.classList.add('grab');
      try { bcv.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });
    bcv.addEventListener('pointermove', (e) => {
      if (!dragOn || e.pointerId !== dragPid) return;
      const now = performance.now();
      drag.x = e.clientX; drag.y = e.clientY;
      drag.hist.push({ x: e.clientX, y: e.clientY, t: now });
      while (drag.hist.length > 2 && now - drag.hist[0].t > 75) drag.hist.shift();
      discB.x = e.clientX; discB.y = e.clientY;
    });
    const releaseDrag = (e) => {
      if (!dragOn || (e && e.pointerId !== dragPid)) return;
      dragOn = false; bcv.classList.remove('grab');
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
      const prevX = discB.x, prevY = discB.y;
      const curSp = Math.hypot(discB.vx, discB.vy);
      spin += dt * (dragOn ? 14 : 6 + curSp * 0.012);
      if (!dragOn) {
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
      bg.shadowColor = col; bg.shadowBlur = dragOn ? 34 : 24;
      bg.fillStyle = '#091122'; bg.beginPath(); bg.arc(0, 0, discB.r, 0, 6.283); bg.fill();
      bg.strokeStyle = col; bg.lineWidth = 4.5; bg.beginPath(); bg.arc(0, 0, discB.r - 2, 0, 6.283); bg.stroke();
      bg.lineWidth = 2.2; bg.strokeStyle = '#ffffffdd';
      for (let k = 0; k < 3; k++) { bg.beginPath(); bg.arc(0, 0, discB.r * 0.56, k * 2.094, k * 2.094 + 1.05); bg.stroke(); }
      bg.fillStyle = '#040812'; bg.beginPath(); bg.arc(0, 0, discB.r * 0.3, 0, 6.283); bg.fill();
      bg.restore();

      if (!movedResolved && frames >= 6 && travel >= 70 && (bounces >= 1 || (now - startedAt) >= 380)) markMoved();
    };
    drawBoot(performance.now());
    stopLocal = () => { alive = false; cancelAnimationFrame(raf); };
  };

  let useWorker = typeof Worker === 'function' && typeof bcv.transferControlToOffscreen === 'function';
  if (useWorker) {
    try {
      const off = bcv.transferControlToOffscreen();
      worker = new Worker(new URL('./boot-worker.js', import.meta.url));
      let acked = false;
      watchdog = setTimeout(() => { if (!acked) startLocalFallback(); }, 260);
      worker.onmessage = (e) => {
        const m = e.data;
        if (!m) return;
        if (m.type === 'firstFrame') { acked = true; clearTimeout(watchdog); }
        else if (m.type === 'failed') startLocalFallback();
        else if (m.type === 'bounce') bncEl.textContent = `BOUNCES: ${m.bounces}`;
        else if (m.type === 'moved') { acked = true; clearTimeout(watchdog); markMoved(); }
      };
      worker.onerror = () => startLocalFallback();
      const d = getDims();
      worker.postMessage({ type: 'init', canvas: off, w: d.w, h: d.h, dpr: d.dpr }, [off]);
      onResize = () => {
        if (!worker) return;
        const nd = getDims();
        worker.postMessage({ type: 'resize', w: nd.w, h: nd.h, dpr: nd.dpr });
      };
      addEventListener('resize', onResize);
      if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(onResize); ro.observe(el); }

      bcv.addEventListener('pointerdown', (e) => {
        dragOn = true; dragPid = e.pointerId;
        interacted = true; clearTimeout(autoTimer);
        bcv.classList.add('grab');
        try { bcv.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        worker?.postMessage({ type: 'down', x: e.clientX, y: e.clientY, t: performance.now() });
      });
      bcv.addEventListener('pointermove', (e) => {
        if (!dragOn || e.pointerId !== dragPid) return;
        worker?.postMessage({ type: 'move', x: e.clientX, y: e.clientY, t: performance.now() });
      });
      const releaseDrag = (e) => {
        if (!dragOn || (e && e.pointerId !== dragPid)) return;
        dragOn = false; bcv.classList.remove('grab');
        worker?.postMessage({ type: 'up', t: performance.now() });
        if (readyToHide) { clearTimeout(autoTimer); autoTimer = setTimeout(hide, 2200); }
      };
      bcv.addEventListener('pointerup', releaseDrag);
      bcv.addEventListener('pointercancel', releaseDrag);
    } catch {
      startLocalFallback();
    }
  } else {
    startLocalFallback();
  }

  const hide = () => {
    if (hidden) return; hidden = true;
    clearTimeout(autoTimer);
    clearTimeout(movingFallback);
    clearTimeout(watchdog);
    el.classList.add('done');
    setTimeout(() => {
      if (stopLocal) stopLocal();
      if (worker) { try { worker.postMessage({ type: 'stop' }); } catch { /* ignore */ } worker.terminate(); worker = null; }
      if (onResize) removeEventListener('resize', onResize);
      if (ro) ro.disconnect();
      el.remove();
    }, 420);
  };
  goBtn.addEventListener('click', hide);
  const safety = setTimeout(hide, 20000);

  return {
    whenMoving: () => movingP,
    step(p, msg) { fill.style.width = `${Math.max(8, Math.min(100, Math.round(p * 100)))}%`; if (msg) sub.textContent = msg; },
    done() {
      clearTimeout(safety);
      readyToHide = true;
      fill.style.width = '100%';
      sub.textContent = 'Arena Ready!';
      goBtn.classList.add('show');
      const remain = Math.max(400, MIN_SHOW_MS - (performance.now() - startedAt));
      if (!dragOn) autoTimer = setTimeout(() => { if (!dragOn) hide(); }, interacted ? Math.max(remain, 1600) : remain);
    },
  };
}
