// Laser League — Mini-Games Skill Arcade Hub + Live LAN Ghosts & Recorded Friend Ghost Racing!
// 5 core-skill mini-games: DISC GOLF (Shooting), DRONE PASS (Passing), JUKE RUSH (Juking), ONE-TIMER BLITZ (One-Timers), KEEPER WALL (Goaltending).

import { recordLabResult } from './records.js';

const COLORS = ['#19e3ff', '#ff8a1f', '#9a7bff', '#ffd23f', '#ff5cf4', '#4df29c'];
const NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
const LAB_CURVE_K = 2.05;
const LOCAL_SCORES_KEY = 'll-mg-local-v1';

export const GAMES = [
  { id: 'golf',     name: 'DISC GOLF',    skill: 'SHOOTING',    ico: '⛳', accent: '#ffd23f', desc: '9-hole trick-shot course. Bank off walls & bend banana curves around shields for Gold medals.', keys: ['DRAG AIM', 'Q/E CURVE', 'SPACE RECALL'] },
  { id: 'drones',   name: 'DRONE PASS',   skill: 'PASSING',     ico: '🎯', accent: '#19e3ff', desc: '45s rhythm blitz. Lead-pass, bank-pass or curve-pass into sprinting cyan runners to stack ×5 combos.', keys: ['DRAG PASS', 'Q/E CURVE', 'SPACE RECALL'] },
  { id: 'juke',     name: 'JUKE RUSH',    skill: 'JUKING',      ico: '⚡', accent: '#9a7bff', desc: 'Carry the disc & sidestep-hop past waves of lunging tacklers. Scoop gold orbs & break ankles.', keys: ['WASD MOVE', 'SPACE HOP JUKE'] },
  { id: 'onetimer', name: 'CHAIN BLITZ',  skill: 'CHAIN SHOTS', ico: '💥', accent: '#ff8a1f', desc: '10 rapid slot feeds. Click in your catch ring to chain faster & faster rockets into bonus corners!', keys: ['MOUSE AIM', 'CLICK IN RING'] },
  { id: 'keeper',   name: 'KEEPER WALL',  skill: 'GOALTENDING', ico: '🛡', accent: '#4df29c', desc: 'Defend your goal against 12 escalating rockets, wall banks & banana curves with clutch dive saves.', keys: ['WASD MOVE', 'SPACE DIVE'] },
];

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
    g.gain.linearRampToValueAtTime(vol, now + 0.007);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g); g.connect(c.destination);
    o.start(now); o.stop(now + dur + 0.02);
  };
  return {
    unlock: ensure,
    launch(p, curved) { tone(curved ? 260 + p * 220 : 190 + p * 180, 0.12, curved ? 'sine' : 'sawtooth', 0.065, curved ? 1.95 : 1.75); },
    bounce(n, boost = false) { tone(NOTES[Math.min(NOTES.length - 1, n)] * (boost ? 1.25 : 1), 0.1, 'triangle', 0.09, 1.06); },
    star() { tone(987.77, 0.08, 'sine', 0.08, 1.33); },
    catch() { tone(440, 0.07, 'sine', 0.07, 1.5); },
    juke() { tone(360, 0.1, 'sine', 0.08, 2.2); },
    hit() { tone(160, 0.18, 'sawtooth', 0.09, 0.45); },
    pass() { [587.33, 880, 1174.66].forEach((f, i) => setTimeout(() => tone(f, 0.14, 'triangle', 0.08, 1.03), i * 42)); },
    save(n) { const f = NOTES[Math.min(NOTES.length - 1, Math.max(0, n))]; tone(f, 0.1, 'triangle', 0.09, 1.2); setTimeout(() => tone(f * 1.5, 0.13, 'sine', 0.08, 1.05), 48); },
    goal(gold) { (gold ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [523.25, 659.25, 783.99, 1046.5]).forEach((f, i) => setTimeout(() => tone(f, 0.26, 'triangle', 0.09, 1.02), i * 50)); },
  };
}

function segClosest(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  const cx = ax + dx * t, cy = ay + dy * t;
  return { cx, cy, d: Math.hypot(px - cx, py - cy), t };
}

function loadLocalScores() {
  try { return JSON.parse(localStorage.getItem(LOCAL_SCORES_KEY) || '{}'); } catch { return {}; }
}
function saveLocalScore(gameId, name, score, meta, ghost) {
  const all = loadLocalScores();
  const prev = all[gameId];
  if (!prev || score >= prev.score) {
    all[gameId] = { name, score, meta, ghost: ghost ? ghost.slice(0, 220) : null, at: Date.now() };
    try { localStorage.setItem(LOCAL_SCORES_KEY, JSON.stringify(all)); } catch { /* ignore */ }
  }
}

// ---------------------------------------------------------------- Live WebSocket Ghost + Leaderboard Client
function createGhostNet(onUpdate) {
  let ws = null, reconnectT = 0, alive = true, activeJoin = null;
  const peers = new Map(); // gid -> { gid, name, color, hole, score, x, y, dx, dy, tx, ty, tdx, tdy, trail, seen }
  let boards = {}, counts = {}, myGid = 0;

  const send = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
  const connect = () => {
    if (!alive || ws) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    try {
      const s = new WebSocket(`${proto}//${location.host}/ws`);
      ws = s;
      s.onopen = () => {
        send({ t: 'mgWatch' });
        if (activeJoin) send({ t: 'mgJoin', ...activeJoin });
      };
      s.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === 'mgInit') { boards = m.boards || {}; counts = m.counts || {}; onUpdate('init'); }
        else if (m.t === 'mgCounts') { counts = m.counts || {}; onUpdate('counts'); }
        else if (m.t === 'mgBoard') { boards[m.game] = m.board || []; onUpdate('board'); }
        else if (m.t === 'mgJoined') {
          myGid = m.gid; peers.clear();
          if (m.board) boards[m.game] = m.board;
          if (m.counts) counts = m.counts;
          for (const p of (m.peers || [])) peers.set(p.gid, { ...p, tx: p.x, ty: p.y, tdx: p.dx, tdy: p.dy, trail: [], seen: performance.now() });
          onUpdate('joined');
        } else if (m.t === 'mgPeer') {
          peers.set(m.gid, { ...m, tx: m.x, ty: m.y, tdx: m.dx, tdy: m.dy, trail: [], seen: performance.now() });
          onUpdate('peer');
        } else if (m.t === 'mgGhost') {
          let p = peers.get(m.gid);
          if (!p) { p = { gid: m.gid, name: m.name, color: m.color, x: m.x, y: m.y, dx: m.dx, dy: m.dy, tx: m.x, ty: m.y, tdx: m.dx, tdy: m.dy, trail: [] }; peers.set(m.gid, p); }
          p.name = m.name; p.color = m.color; p.hole = m.hole; p.score = m.score;
          p.tx = m.x; p.ty = m.y; p.tdx = m.dx; p.tdy = m.dy; p.st = m.st; p.seen = performance.now();
        } else if (m.t === 'mgGone') {
          peers.delete(m.gid);
          onUpdate('peer');
        }
      };
      s.onclose = () => {
        ws = null;
        if (alive) { clearTimeout(reconnectT); reconnectT = setTimeout(connect, 2500); }
      };
      s.onerror = () => { try { s.close(); } catch { /* ignore */ } };
    } catch { /* offline mode works gracefully via localStorage */ }
  };

  // Fetch initial snapshot over HTTP immediately for instant Hub rendering
  fetch('/api/minigames').then((r) => r.ok ? r.json() : null).then((d) => {
    if (d) { boards = d.boards || {}; counts = d.counts || {}; onUpdate('init'); }
  }).catch(() => {});
  connect();

  return {
    get boards() { return boards; },
    get counts() { return counts; },
    get peers() { return peers; },
    get myGid() { return myGid; },
    join(game, name, color, hole = 0) { activeJoin = { game, name, color, hole }; peers.clear(); send({ t: 'mgJoin', ...activeJoin }); },
    leave() { activeJoin = null; peers.clear(); send({ t: 'mgLeave' }); },
    pushGhost(data) { if (activeJoin) send({ t: 'mgGhost', ...data }); },
    submitScore(game, name, score, meta, color, ghost) {
      saveLocalScore(game, name, score, meta, ghost);
      send({ t: 'mgScore', game, name, score, meta, color, ghost });
    },
    async fetchGhost(game, name) {
      try {
        const r = await fetch(`/api/minigames/ghost?game=${encodeURIComponent(game)}&name=${encodeURIComponent(name)}`);
        if (r.ok) { const d = await r.json(); if (d.ghost) return d; }
      } catch { /* fallback to local */ }
      const loc = loadLocalScores()[game];
      if (loc && loc.ghost) return { ghost: loc.ghost, name: loc.name, score: loc.score, color: '#19e3ff' };
      return null;
    },
    destroy() { alive = false; clearTimeout(reconnectT); if (ws) try { ws.close(); } catch { /* ignore */ } },
  };
}

// Crystal-clear, 100% faithful live mini-sim preview for each of the 5 Skill Arcade games (guaranteed clean plays with real heroes, targets & callouts!)
function createMiniDemoSim(id, w, h) {
  const cy = h * 0.54;
  const s = { id, w, h, t: 0, u: 0, cycle: 0, trail: [], rings: [], sparks: [], note: '', noteCol: '#19e3ff', hitDone: false, hit2Done: false };
  const burst = (x, y, col, n = 12) => {
    s.rings.push({ x, y, r: 4, a: 1, col });
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + Math.random() * 0.3, sp = 42 + Math.random() * 95; s.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.42, max: 0.42, col }); }
  };
  const quad = (t, ax, ay, bx, by, cx, cy2) => { const i = 1 - t; return [i * i * ax + 2 * i * t * bx + t * t * cx, i * i * ay + 2 * i * t * by + t * t * cy2]; };
  return {
    step(dt) {
      s.t += dt;
      const dur = 2.4;
      s.u += dt / dur;
      if (s.u >= 1) { s.u -= 1; s.cycle++; s.trail.length = 0; s.hitDone = false; s.hit2Done = false; }
      for (let i = s.rings.length - 1; i >= 0; i--) { const rg = s.rings[i]; rg.r += dt * 95; rg.a -= dt * 2.2; if (rg.a <= 0) s.rings.splice(i, 1); }
      for (let i = s.sparks.length - 1; i >= 0; i--) { const sp = s.sparks[i]; sp.life -= dt; if (sp.life <= 0) { s.sparks.splice(i, 1); continue; } sp.x += sp.vx * dt; sp.y += sp.vy * dt; }
    },
    draw(cv) {
      const g = cv.getContext('2d'), u = s.u;
      g.clearRect(0, 0, w, h); g.fillStyle = '#071124'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(42,90,156,0.16)'; g.lineWidth = 1;
      for (let x = 28; x < w; x += 28) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (let y = 24; y < h; y += 24) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      const drawHero = (x, y, col, rad = 9.5) => {
        g.save(); g.shadowColor = col; g.shadowBlur = 10; g.fillStyle = '#0b152b'; g.strokeStyle = col; g.lineWidth = 2.8;
        g.beginPath(); g.arc(x, y, rad, 0, 6.283); g.fill(); g.stroke(); g.restore();
      };
      const drawTronDisc = (x, y, rad, col) => {
        g.save(); g.translate(x, y); g.rotate(s.t * 10); g.shadowColor = col; g.shadowBlur = 12;
        g.fillStyle = '#091122'; g.beginPath(); g.arc(0, 0, rad, 0, 6.283); g.fill();
        g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, rad - 1.3, 0, 6.283); g.stroke();
        g.strokeStyle = '#ffffffcc'; g.lineWidth = 1.2; for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(0, 0, rad * 0.54, k * 2.094, k * 2.094 + 1.0); g.stroke(); }
        g.restore();
      };
      const label = (txt, col) => { g.fillStyle = col; g.font = '700 11px Rajdhani, sans-serif'; g.textAlign = 'center'; g.fillText(txt, w * 0.5, 16); };

      if (id === 'golf') {
        // True bank-shot geometry: pink shield blocks the direct lane -> shot fires cleanly ABOVE the shield, BOUNCES off the top neon wall with a spark burst, and drops straight into the glowing gold HOLE!
        const tx = w * 0.14, ty = h * 0.68, bx = w * 0.5, by = 14, gx = w * 0.86, gy = h * 0.68;
        // Top neon bounce wall highlight
        g.strokeStyle = 'rgba(25,227,255,0.65)'; g.lineWidth = 3; g.beginPath(); g.moveTo(10, 10); g.lineTo(w - 10, 10); g.stroke();
        // Pink shield strictly below the bounce apex (y = 0.44..0.88) — zero clipping!
        g.strokeStyle = '#ff5ca8'; g.lineWidth = 5; g.lineCap = 'round'; g.shadowColor = '#ff5ca8'; g.shadowBlur = 8;
        g.beginPath(); g.moveTo(bx, h * 0.44); g.lineTo(bx, h * 0.88); g.stroke(); g.shadowBlur = 0;
        // Glowing gold hole
        g.fillStyle = 'rgba(255,210,63,0.14)'; g.strokeStyle = '#ffd23f'; g.lineWidth = 2.5; g.beginPath(); g.arc(gx, gy, 13, 0, 6.283); g.fill(); g.stroke();
        drawHero(tx, ty, '#19e3ff', 9);
        // Clean dotted bank path preview (leg 1: tee -> top wall, leg 2: top wall -> hole)
        g.strokeStyle = 'rgba(25,227,255,0.34)'; g.lineWidth = 1.8; g.setLineDash([4, 4]);
        g.beginPath(); g.moveTo(tx, ty); g.lineTo(bx, by); g.lineTo(gx, gy); g.stroke(); g.setLineDash([]);
        const f = Math.min(1, u / 0.76);
        let dx, dy;
        if (f < 0.5) { const p = f / 0.5; dx = tx + (bx - tx) * p; dy = ty + (by - ty) * p; }
        else {
          if (!s.hitDone) { s.hitDone = true; burst(bx, by, '#19e3ff', 14); }
          const p = (f - 0.5) / 0.5; dx = bx + (gx - bx) * p; dy = by + (gy - by) * p;
        }
        if (f >= 0.99 && !s.hit2Done) { s.hit2Done = true; burst(gx, gy, '#ffd23f', 18); }
        if (f < 0.99) { s.trail.push([dx, dy, f >= 0.5 ? '#ffd23f' : '#19e3ff']); if (s.trail.length > 18) s.trail.shift(); }
        for (let i = 1; i < s.trail.length; i++) { const k = i / s.trail.length; g.strokeStyle = s.trail[i][2]; g.globalAlpha = k * 0.7; g.lineWidth = 2 + k * 6; g.beginPath(); g.moveTo(s.trail[i - 1][0], s.trail[i - 1][1]); g.lineTo(s.trail[i][0], s.trail[i][1]); g.stroke(); }
        g.globalAlpha = 1;
        drawTronDisc(dx, dy, 7.5, f >= 0.5 ? '#ffd23f' : '#19e3ff');
        label(f >= 0.99 ? '🥇 BANK HOLE IN 1!' : f >= 0.5 ? 'WALL BANK → INTO THE HOLE!' : 'BANK OFF WALL AROUND SHIELD', f >= 0.5 ? '#ffd23f' : '#19e3ff');
      } else if (id === 'drones') {
        // Hero on left leads a moving cyan runner drone gliding up the right lane -> clean intercept catch!
        const tx = w * 0.15, ty = cy + 6;
        const drX = w * 0.8, drY0 = h * 0.82, drY1 = h * 0.24;
        const hitU = 0.68, drY = drY0 + (drY1 - drY0) * Math.min(1, u * 1.1);
        const targetY = drY0 + (drY1 - drY0) * (hitU * 1.1);
        // Drone path track
        g.strokeStyle = 'rgba(25,227,255,0.22)'; g.lineWidth = 2; g.setLineDash([4, 4]);
        g.beginPath(); g.moveTo(drX, drY0); g.lineTo(drX, drY1); g.stroke(); g.setLineDash([]);
        drawHero(tx, ty, '#19e3ff', 9);
        // Moving cyan teammate drone with pulsing catch ring
        g.strokeStyle = 'rgba(25,227,255,0.5)'; g.lineWidth = 1.8; g.beginPath(); g.arc(drX, drY, 15, 0, 6.283); g.stroke();
        drawHero(drX, drY, '#4df29c', 9.5);
        const f = Math.min(1, u / hitU);
        const dx = tx + 10 + (drX - (tx + 10)) * f, dy = ty + (targetY - ty) * f;
        if (f >= 0.99 && !s.hitDone) { s.hitDone = true; burst(drX, targetY, '#19e3ff', 15); }
        if (f < 0.99) {
          g.strokeStyle = 'rgba(25,227,255,0.6)'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(Math.max(tx + 10, dx - 50), ty + (targetY - ty) * Math.max(0, f - 0.25)); g.lineTo(dx, dy); g.stroke();
          drawTronDisc(dx, dy, 7, '#19e3ff');
        }
        label(f >= 0.99 ? '🎯 CLEAN LEAD PASS +1!' : 'LEAD YOUR PASS INTO THE MOVING DRONE', '#19e3ff');
      } else if (id === 'juke') {
        // Carrier holds disc in center -> Orange defender rushes straight left -> Carrier sidesteps cleanly down out of lane!
        const laneY = cy - 6, px = w * 0.44;
        g.strokeStyle = 'rgba(255,106,61,0.24)'; g.lineWidth = 16; g.lineCap = 'round';
        g.beginPath(); g.moveTo(w * 0.88, laneY); g.lineTo(w * 0.14, laneY); g.stroke();
        const fx = w * (0.88 - u * 0.72);
        const step = u < 0.34 ? 0 : Math.min(1, (u - 0.34) / 0.22);
        const py = laneY + step * 34;
        if (u >= 0.35 && !s.hitDone) { s.hitDone = true; burst(px, laneY, '#ffd23f', 12); }
        g.strokeStyle = 'rgba(154,123,255,0.7)'; g.lineWidth = 2; g.setLineDash([4, 4]);
        g.beginPath(); g.moveTo(px, laneY); g.lineTo(px, laneY + 34); g.stroke(); g.setLineDash([]);
        drawHero(fx, laneY, u > 0.52 ? '#ff5c5c' : '#ff8a1f', 9.5);
        drawHero(px, py, step > 0 && u < 0.65 ? '#ffd23f' : '#9a7bff', 10);
        drawTronDisc(px + 10, py - 5, 5.5, '#19e3ff');
        label(step > 0.5 ? '⚡ ANKLE BREAKER +220!' : 'SIDESTEP OUT OF THE TACKLER’S LANE', step > 0.5 ? '#ffd23f' : '#c7a6ff');
      } else if (id === 'onetimer') {
        // Cyan feeder passes to Cyan striker in slot -> Striker CHAINS it faster (fiery gold-orange rocket!) into corner of orange goal!
        const fx = w * 0.14, fy = h * 0.78, sx = w * 0.45, sy = cy + 4, gx = w * 0.88, gy = h * 0.34;
        g.strokeStyle = '#ff8a1f'; g.lineWidth = 4; g.beginPath(); g.moveTo(gx, h * 0.22); g.lineTo(gx, h * 0.84); g.stroke();
        g.fillStyle = 'rgba(255,210,63,0.28)'; g.fillRect(gx - 8, h * 0.22, 8, h * 0.28);
        drawHero(fx, fy, '#19e3ff', 8.5);
        // Catch ring around striker
        g.strokeStyle = u >= 0.38 && u <= 0.56 ? '#ffd23f' : 'rgba(25,227,255,0.5)'; g.lineWidth = 2; g.beginPath(); g.arc(sx, sy, 16, 0, 6.283); g.stroke();
        drawHero(sx, sy, '#19e3ff', 9.5);
        // Orange keeper sliding lower
        drawHero(gx - 14, h * 0.66, '#ff6a3d', 8.5);
        if (u < 0.46) {
          const p = u / 0.46, dx = fx + (sx - fx) * p, dy = fy + (sy - fy) * p;
          g.strokeStyle = 'rgba(25,227,255,0.55)'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(fx, fy); g.lineTo(dx, dy); g.stroke();
          drawTronDisc(dx, dy, 6.5, '#19e3ff');
          label('1. FAST PASS TO CATCH RING...', '#19e3ff');
        } else {
          if (!s.hitDone) { s.hitDone = true; burst(sx, sy, '#ffd23f', 14); }
          const p = Math.min(1, (u - 0.46) / 0.3);
          const dx = sx + (gx - sx) * p, dy = sy + (gy - sy) * p;
          if (p >= 0.99 && !s.hit2Done) { s.hit2Done = true; burst(gx, gy, '#ff8a1f', 18); }
          const gr = g.createLinearGradient(sx, sy, dx, dy); gr.addColorStop(0, '#ff4d0033'); gr.addColorStop(0.55, '#ff8a1fcc'); gr.addColorStop(1, '#fff5b8');
          g.strokeStyle = gr; g.lineWidth = 8; g.lineCap = 'round'; g.beginPath(); g.moveTo(sx, sy); g.lineTo(dx, dy); g.stroke();
          drawTronDisc(dx, dy, 7.5, '#ff9d2e');
          label(p >= 0.99 ? '🔥 CHAIN SHOT SNIPE! FASTER EVERY CHAIN!' : '⚡ CLICK IN RING → ACCELERATE INTO CORNER!', '#ffd23f');
        }
      } else if (id === 'keeper') {
        // Cyan keeper guards left cyan goal -> Orange cannon fires corner rocket -> Keeper dives sideways for a clean block!
        const gx = w * 0.12, kx = w * 0.22, shotTop = s.cycle % 2 === 0;
        const sy = h * 0.54, ty = shotTop ? h * 0.3 : h * 0.76, sx = w * 0.86;
        g.strokeStyle = '#19e3ff'; g.lineWidth = 4; g.beginPath(); g.moveTo(gx, h * 0.22); g.lineTo(gx, h * 0.84); g.stroke();
        drawHero(sx, sy, '#ff6a3d', 9);
        const hitU = 0.58;
        const diveP = u < 0.25 ? 0 : Math.min(1, (u - 0.25) / 0.3);
        const ky = cy + (ty - cy) * diveP;
        drawHero(kx, ky, diveP > 0.2 ? '#4df29c' : '#19e3ff', 10);
        if (u < hitU) {
          const p = u / hitU, dx = sx + (kx + 8 - sx) * p, dy = sy + (ty - sy) * p;
          g.strokeStyle = 'rgba(255,138,31,0.55)'; g.lineWidth = 4; g.beginPath(); g.moveTo(sx, sy); g.lineTo(dx, dy); g.stroke();
          drawTronDisc(dx, dy, 7, '#ff8a1f');
          label('READ THE SHOT → SPACE TO DIVE!', '#ff9d2e');
        } else {
          if (!s.hitDone) { s.hitDone = true; burst(kx + 8, ty, '#4df29c', 16); }
          const p = (u - hitU) / (1 - hitU), dx = kx + 8 + p * 85, dy = ty + (shotTop ? -1 : 1) * p * 42;
          drawTronDisc(dx, dy, 7, '#4df29c');
          label('🛡 DIVING SAVE +320!', '#4df29c');
        }
      }
      for (const rg of s.rings) { g.strokeStyle = rg.col; g.globalAlpha = rg.a * 0.75; g.lineWidth = 2; g.beginPath(); g.arc(rg.x, rg.y, rg.r, 0, 6.283); g.stroke(); }
      for (const sp of s.sparks) { g.fillStyle = sp.col; g.globalAlpha = sp.life / sp.max; g.beginPath(); g.arc(sp.x, sp.y, 2, 0, 6.283); g.fill(); }
      g.globalAlpha = 1;
    },
  };
}

// ---------------------------------------------------------------- Mount Full Mini-Games Hub & Playable Arena
export function mountMiniGames(host, { onClose, getPlayerName, setPlayerName } = {}) {
  const el = document.createElement('div');
  el.className = 'mg-wrap';
  el.hidden = true;
  el.innerHTML = `
    <div class="mg-hub">
      <div class="mg-head">
        <div class="mg-hleft">
          <button class="mg-back" data-a="close">← HOME</button>
          <div>
            <h2>SKILL ARCADE</h2>
            <div class="mg-sub">5 CORE MATCH SKILLS · COMPARE FRIEND LEADERBOARDS · CLAIM THE CROWN</div>
          </div>
        </div>
        <div class="mg-hright">
          <label class="mg-name-box"><span>YOU</span><input class="mg-name" maxlength="14" placeholder="PLAYER"></label>
          <button class="mg-toggle" data-a="invite" title="Copy LAN link so friends can compete on the leaderboard">INVITE FRIENDS</button>
        </div>
      </div>
      <div class="mg-mastery" aria-label="Skill Mastery"></div>

      <div class="mg-split">
        <nav class="mg-rail" aria-label="Skill games"></nav>
        <div class="mg-stage">
          <div class="mg-hero-panel"></div>
          <div class="mg-board-box">
            <div class="mg-bhead">
              <div class="mg-btitle">LEADERBOARD</div>
              <div class="mg-blive"></div>
            </div>
            <div class="mg-table"></div>
          </div>
        </div>
      </div>
    </div>

    <div class="mg-play" hidden>
      <canvas class="mg-cv"></canvas>
      <div class="mg-hud">
        <div class="mg-hud-l">
          <button class="mg-hbtn" data-a="hub">← HUB</button>
          <span class="mg-gtitle">DISC GOLF</span>
          <span class="mg-stage">HOLE 1/9</span>
        </div>
        <div class="mg-hud-c">
          <span class="mg-stat" data-s="score">SCORE <b>0</b></span>
          <span class="mg-stat" data-s="combo">COMBO <b>0</b></span>
          <span class="mg-stat" data-s="extra">TRY <b>1/2</b></span>
          <span class="mg-curve" hidden>
            <button class="mg-cbtn" data-spin="-1">⟲ L</button>
            <button class="mg-cbtn mid" data-spin="0">0%</button>
            <button class="mg-cbtn" data-spin="1">R ⟳</button>
          </span>
          <div class="mg-chase" hidden>
            <span class="mg-chase-lbl">BEAT NOVA · 1,800</span>
            <div class="mg-chase-bar"><div class="mg-chase-fill"></div></div>
          </div>
        </div>
        <div class="mg-hud-r">
          <button class="mg-hbtn hot" data-a="retry">RETRY</button>
        </div>
      </div>
      <div class="mg-scorecard" hidden></div>
      <div class="mg-keys"></div>
      <div class="mg-over" hidden>
        <div class="mo-kicker">ROUND COMPLETE</div>
        <div class="mo-score">0</div>
        <div class="mo-meta"></div>
        <div class="mo-rec"></div>
        <div class="mo-acts">
          <button class="mo-btn hot" data-a="retry">PLAY AGAIN</button>
          <button class="mo-btn" data-a="hub">SKILL HUB</button>
        </div>
      </div>
    </div>
  `;
  host.appendChild(el);

  const hubEl = el.querySelector('.mg-hub');
  const playEl = el.querySelector('.mg-play');
  const railEl = el.querySelector('.mg-rail');
  const heroPanel = el.querySelector('.mg-hero-panel');
  const bTitleEl = el.querySelector('.mg-btitle');
  const masteryEl = el.querySelector('.mg-mastery');
  const inviteBtn = el.querySelector('[data-a="invite"]');
  const bliveEl = el.querySelector('.mg-blive');
  const tableEl = el.querySelector('.mg-table');
  const nameInp = el.querySelector('.mg-name');
  const ghostBtnHub = el.querySelector('[data-a="ghosts"]');
  const cv = el.querySelector('.mg-cv');
  const g = cv.getContext('2d');
  const hudBar = el.querySelector('.mg-hud');
  const titleEl = el.querySelector('.mg-gtitle');
  const stageEl = el.querySelector('.mg-stage');
  const scoreEl = el.querySelector('[data-s="score"] b');
  const comboEl = el.querySelector('[data-s="combo"] b');
  const extraEl = el.querySelector('[data-s="extra"]');
  const curveBox = el.querySelector('.mg-curve');
  const curveMid = el.querySelector('.mg-cbtn.mid');
  const chaseBox = el.querySelector('.mg-chase');
  const chaseLbl = el.querySelector('.mg-chase-lbl');
  const chaseFill = el.querySelector('.mg-chase-fill');
  const gCountEl = el.querySelector('.mg-gcount b');
  const gTogglePlay = el.querySelector('[data-a="ghostToggle"]');
  const cardEl = el.querySelector('.mg-scorecard');
  const keysEl = el.querySelector('.mg-keys');
  const overEl = el.querySelector('.mg-over');
  const sfx = makeSynth();

  let visible = false, activeGame = null, selectedId = 'golf', demoRunning = false, demoSim = null, ghostsOn = false;
  let myColor = COLORS[Math.floor(Math.random() * COLORS.length)];
  let playerName = (getPlayerName ? getPlayerName() : '') || localStorage.getItem('ll-name') || 'PLAYER';
  nameInp.value = playerName;
  nameInp.addEventListener('change', () => {
    playerName = (nameInp.value || 'PLAYER').replace(/[^\w .\-]/g, '').trim().slice(0, 14) || 'PLAYER';
    nameInp.value = playerName;
    try { localStorage.setItem('ll-name', playerName); } catch { /* ignore */ }
    if (setPlayerName) setPlayerName(playerName);
    renderHub();
  });

  const net = createGhostNet(() => {
    if (visible && !activeGame) renderHub();
    if (visible && activeGame) updateGhostCount();
  });

  // ---------------------------------------------------------------- Hub Rendering (2-Column Master-Detail: Calm Left Picker + Rich Right Explainer & Full Leaderboard!)
  let hubRaf = 0;

  function boardFor(id) {
    const srv = net.boards[id] ? net.boards[id].slice() : [];
    const loc = loadLocalScores()[id];
    if (loc && !srv.some((x) => !x.bot && x.name.toLowerCase() === (loc.name || '').toLowerCase() && x.score >= loc.score)) {
      srv.push({ name: loc.name || playerName, score: loc.score, meta: loc.meta || '', color: myColor, hasGhost: !!loc.ghost });
    }
    srv.sort((a, b) => b.score - a.score);
    return srv;
  }

  function renderHub() {
    const totalLive = Object.values(net.counts || {}).reduce((a, b) => a + b, 0);
    bliveEl.textContent = totalLive ? `● ${totalLive} ONLINE IN ARCADE` : 'LAN LEADERBOARD LIVE';
    bliveEl.classList.toggle('hot', totalLive > 0);

    if (masteryEl) {
      masteryEl.innerHTML = GAMES.map((gm) => {
        const list = boardFor(gm.id), mine = list.find((r) => !r.bot && r.name.toLowerCase() === playerName.toLowerCase()), sc = mine ? mine.score : 0;
        const bots = list.filter((r) => r.bot).sort((a, b) => a.score - b.score);
        const tier = bots.length >= 3 && sc >= bots[2].score ? 'gold' : bots.length >= 2 && sc >= bots[1].score ? 'silver' : bots.length >= 1 && sc >= bots[0].score ? 'bronze' : '';
        const sym = tier === 'gold' ? '🥇' : tier === 'silver' ? '🥈' : tier === 'bronze' ? '🥉' : '◇';
        return `<span class="mm-pill${tier ? ' ' + tier : ''}" style="--ac:${gm.accent}"><i>${sym}</i><b>${gm.skill}</b></span>`;
      }).join('');
    }

    // Left Rail: Clean, calm static selector (no nauseating looping mini-videos!)
    railEl.innerHTML = GAMES.map((gm) => {
      const list = boardFor(gm.id), mine = list.find((r) => !r.bot && r.name.toLowerCase() === playerName.toLowerCase());
      const liveN = (net.counts || {})[gm.id] || 0;
      return `<button class="mg-nav${selectedId === gm.id ? ' on' : ''}" data-sel="${gm.id}" style="--ac:${gm.accent}">
        <span class="mn-ico">${gm.ico}</span>
        <span class="mn-mid"><b>${gm.name}</b><small>${gm.skill}${mine ? ' · BEST ' + mine.score.toLocaleString() : ''}</small></span>
        ${liveN > 0 ? `<em class="mn-live">● ${liveN}</em>` : ''}
      </button>`;
    }).join('') + `<button class="mg-nav crowns${selectedId === 'all' ? ' on' : ''}" data-sel="all" style="--ac:#ffd23f">
      <span class="mn-ico">👑</span>
      <span class="mn-mid"><b>OVERALL CROWNS</b><small>ALL 5 SKILLS COMBINED</small></span>
    </button>`;

    // Right Stage: Selected Game Explainer + Static Blueprint (opt-in Demo toggle!) + Full-Width Visual Leaderboard
    if (selectedId === 'all') {
      heroPanel.innerHTML = `
        <div class="mh-all">
          <div class="mh-badge" style="--ac:#ffd23f">OVERALL STANDINGS</div>
          <h3>ARCADE CROWN LEADERBOARD</h3>
          <p>Combined best scores across all 5 Laser League skill games. Pick any game on the left to practice &amp; climb the friend board!</p>
        </div>`;
      bTitleEl.textContent = '👑 COMBINED FRIEND STANDINGS';
      const agg = new Map();
      for (const gm of GAMES) {
        boardFor(gm.id).forEach((r, idx) => {
          const k = r.name.toLowerCase();
          const cur = agg.get(k) || { name: r.name, total: 0, crowns: 0, games: 0, color: r.color || '#19e3ff', bot: r.bot };
          cur.total += r.score; cur.games++; if (idx === 0) cur.crowns++;
          agg.set(k, cur);
        });
      }
      const ranked = [...agg.values()].sort((a, b) => b.total - a.total).slice(0, 10);
      const topSc = Math.max(1, ranked[0]?.total || 1);
      tableEl.innerHTML = ranked.map((r, i) => `
        <div class="mt-row${r.name.toLowerCase() === playerName.toLowerCase() ? ' me' : ''}">
          <span class="mt-rk">${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`}</span>
          <span class="mt-nm"><i style="background:${r.color}"></i><b>${r.name}</b>${r.bot ? '<em>PACE</em>' : ''}</span>
          <span class="mt-mt">${r.crowns ? `👑 ${r.crowns} CROWN${r.crowns > 1 ? 'S' : ''}` : `${r.games}/5 GAMES`}</span>
          <div class="mt-bar"><i style="width:${Math.max(6, Math.round((r.total / topSc) * 100))}%;background:${r.color}"></i></div>
          <span class="mt-sc">${r.total.toLocaleString()}</span>
        </div>`).join('');
    } else {
      const gm = GAMES.find((x) => x.id === selectedId) || GAMES[0];
      const list = boardFor(gm.id).slice(0, 10);
      const topSc = Math.max(1, list[0]?.score || 1);
      const mine = list.find((r) => !r.bot && r.name.toLowerCase() === playerName.toLowerCase());
      heroPanel.innerHTML = `
        <div class="mh-card" style="--ac:${gm.accent}">
          <div class="mh-info">
            <div class="mh-top">
              <span class="mh-badge">${gm.skill}</span>
              ${mine ? `<span class="mh-best">YOUR BEST: <b>${mine.score.toLocaleString()}</b></span>` : ''}
            </div>
            <h3>${gm.ico} ${gm.name}</h3>
            <p>${gm.desc}</p>
            <div class="mh-keys">${gm.keys.map((k) => `<span>${k}</span>`).join('')}</div>
            <div class="mh-acts">
              <button class="mh-play" data-gid="${gm.id}">▶ PLAY ${gm.name}</button>
              <button class="mh-demo" data-a="demo">${demoRunning ? '⏸ STOP SIM' : '▶ LIVE SIM PREVIEW'}</button>
            </div>
          </div>
          <div class="mh-viz"><canvas class="mh-cv" width="320" height="168"></canvas></div>
        </div>`;
      const mcv = heroPanel.querySelector('.mh-cv');
      if (mcv) {
        demoSim = createMiniDemoSim(gm.id, mcv.width, mcv.height);
        for (let i = 0; i < 36; i++) demoSim.step(1 / 60); // advance 0.6s into real physics flight for a crisp preview frame!
        demoSim.draw(mcv);
      }
      bTitleEl.textContent = `${gm.ico} ${gm.name} LEADERBOARD`;
      tableEl.innerHTML = list.map((r, i) => `
        <div class="mt-row${r.name.toLowerCase() === playerName.toLowerCase() ? ' me' : ''}">
          <span class="mt-rk">${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`}</span>
          <span class="mt-nm"><i style="background:${r.color || '#19e3ff'}"></i><b>${r.name}</b>${r.bot ? '<em>PACE</em>' : ''}</span>
          <span class="mt-mt">${r.meta || '—'}</span>
          <div class="mt-bar"><i style="width:${Math.max(6, Math.round((r.score / topSc) * 100))}%;background:${r.color || gm.accent}"></i></div>
          <span class="mt-sc">${r.score.toLocaleString()}</span>
        </div>`).join('');
    }
  }

  function startHubAnim() {
    cancelAnimationFrame(hubRaf);
    if (!demoRunning) return;
    let last = performance.now();
    const tick = (now) => {
      if (!visible || activeGame || !demoRunning) return;
      hubRaf = requestAnimationFrame(tick);
      const dt = Math.min(0.04, (now - last) / 1000 || 0.016); last = now;
      const mcv = heroPanel.querySelector('.mh-cv');
      if (mcv && demoSim) { demoSim.step(dt); demoSim.draw(mcv); }
    };
    hubRaf = requestAnimationFrame(tick);
  }

  // ---------------------------------------------------------------- Play Engine (All 5 Skill Mini-Games + Live Ghosts!)
  let bw = 0, bh = 0, bdpr = 1, playRaf = 0, lastT = performance.now(), ghostSendT = 0;
  let pad = { x: 24, y: 80, w: 800, h: 500 };
  const keys = new Set(), mouse = { x: 400, y: 300 };
  const sparks = [], rings = [], pops = [];
  let runRec = [], runT = 0, replayGhost = null, nextTarget = null, passedNames = new Set();
  let dialSpin = 0;
  let st = null; // current mini-game state object

  const burst = (x, y, col, n = 16, maxR = 90) => {
    rings.push({ x, y, r: 8, max: maxR, a: 1, col });
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, s = 90 + Math.random() * 340;
      sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.32 + Math.random() * 0.32, max: 0.65, col });
    }
  };
  const pop = (x, y, text, col = '#ffd23f', big = false) => {
    pops.push({ x, y, text, col, life: big ? 1.25 : 0.85, max: big ? 1.25 : 0.85, big });
  };

  function setSpin(v) {
    // Snap cleanly on exact 10% increments (-100%..0%..+100%) so Q/E and Scroll Wheel ALWAYS land back on exact 0%!
    dialSpin = Math.max(-1, Math.min(1, Math.round(v * 10) / 10));
    if (Math.abs(dialSpin) < 0.05) dialSpin = 0;
    const pct = Math.round(Math.abs(dialSpin) * 100);
    curveMid.textContent = pct ? `${dialSpin < 0 ? '⟲ ' : '⟳ '}${pct}%` : '0%';
    curveMid.classList.toggle('hot', pct >= 10);
  }

  function updateGhostCount() {
    // Ghost feature intentionally disabled per producer preference
  }

  function updateChase(curScore) {
    if (!activeGame) return;
    const list = boardFor(activeGame).filter((r) => r.name.toLowerCase() !== playerName.toLowerCase());
    // Find lowest friend/pace score still above curScore
    const above = list.filter((r) => r.score > curScore).sort((a, b) => a.score - b.score);
    // Celebrate passing any rival!
    for (const r of list) {
      if (curScore >= r.score && r.score > 0 && !passedNames.has(r.name)) {
        passedNames.add(r.name);
        sfx.pass();
        pop(pad.x + pad.w * 0.5, pad.y + 46, `★ PASSED ${r.name.split(' ')[0]}!`, '#ffd23f', true);
      }
    }
    nextTarget = above[0] || null;
    if (nextTarget) {
      chaseBox.hidden = false;
      chaseLbl.textContent = `BEAT ${nextTarget.name.split(' ')[0]} · ${nextTarget.score.toLocaleString()}`;
      chaseFill.style.width = `${Math.max(4, Math.min(100, Math.round((curScore / nextTarget.score) * 100)))}%`;
    } else if (curScore > 0) {
      chaseBox.hidden = false;
      chaseLbl.textContent = '👑 #1 ON BOARD!';
      chaseFill.style.width = '100%';
    } else {
      chaseBox.hidden = true;
    }
  }

  function finishRound(score, meta, extraLab = {}) {
    if (!st || st.done) return;
    st.done = true;
    const prevBest = (boardFor(activeGame).find((r) => !r.bot && r.name.toLowerCase() === playerName.toLowerCase()) || { score: 0 }).score;
    net.submitScore(activeGame, playerName, score, meta, myColor, runRec);
    if (activeGame === 'golf') recordLabResult({ score9: score, golds: extraLab.golds || 0 });
    else if (activeGame === 'drones') recordLabResult({ droneCombo: extraLab.maxCombo || 0 });
    sfx.goal(score > prevBest);
    overEl.querySelector('.mo-kicker').textContent = `${GAMES.find((x) => x.id === activeGame)?.name || ''} COMPLETE`;
    overEl.querySelector('.mo-score').textContent = `${score.toLocaleString()} PTS`;
    overEl.querySelector('.mo-meta').textContent = meta;
    overEl.querySelector('.mo-rec').textContent = score > prevBest ? '★ NEW PERSONAL BEST — SAVED TO FRIEND LEADERBOARD!' : `PERSONAL BEST: ${prevBest.toLocaleString()} PTS`;
    overEl.hidden = false;
  }

  // ---- Course builders for Disc Golf (9 holes)
  function buildGolfHole(idx) {
    const { x, y, w, h } = pad, cx = x + w * 0.5, cy = y + h * 0.5, flip = idx % 2 === 1 ? -1 : 1;
    const r = Math.max(14, Math.min(19, Math.min(w, h) * 0.031));
    const seg = (x1, y1, x2, y2, kind = 'wall') => ({ x1, y1, x2, y2, kind, flash: 0 });
    const bmp = (bx, by, br, moving = null) => ({ x: bx, y: by, bx, by, r: br, flash: 0, moving });
    const star = (sx, sy) => ({ x: sx, y: sy, r: 12, got: false, pulse: Math.random() * 6.28 });
    const boost = (bx, by, bw0, bh0, dx, dy) => ({ x: bx, y: by, w: bw0, h: bh0, dx, dy, flash: 0 });
    const tee = { x: x + w * 0.13, y: cy, r: r * 1.9 }, goal = { x: x + w * 0.87, y: cy, r: r * 1.65, pulse: 0 };
    const walls = [], bumpers = [], stars = [], pads = [];
    let name = 'SINGLE BANK', par = 2, curveHint = 0;
    const k = idx % 9;
    if (k === 0) { name = 'SINGLE BANK'; par = 2; tee.y = cy + h * 0.12; goal.y = cy + h * 0.12; walls.push(seg(cx, cy - h * 0.25, cx, cy + h * 0.27, 'field')); stars.push(star(cx, y + h * 0.12)); }
    else if (k === 1) { name = 'BANANA CURVE'; par = 2; curveHint = 0.72; tee.y = cy + h * 0.06; goal.y = cy + h * 0.06; walls.push(seg(cx + w * 0.02, cy - h * 0.16, cx + w * 0.02, cy + h * 0.28, 'field')); bumpers.push(bmp(x + w * 0.72, cy + h * 0.26, r * 1.2)); stars.push(star(cx + w * 0.02, cy - h * 0.28)); }
    else if (k === 2) { name = 'PRISM RICOCHET'; par = 2; tee.y = cy + h * 0.22; goal.y = cy - h * 0.22; walls.push(seg(cx - w * 0.06, cy - h * 0.18, cx - w * 0.06, cy + h * 0.18, 'field')); walls.push(seg(cx - w * 0.15, y + h * 0.2, cx + w * 0.15, y + h * 0.09, 'prism')); bumpers.push(bmp(x + w * 0.68, cy + h * 0.04, r * 1.3)); stars.push(star(cx + w * 0.05, y + h * 0.23)); }
    else if (k === 3) { name = 'THE CHICANE'; par = 3; tee.y = cy - h * 0.24; goal.y = cy + h * 0.24; walls.push(seg(x + w * 0.38, y, x + w * 0.38, y + h * 0.64, 'wall')); walls.push(seg(x + w * 0.64, y + h * 0.36, x + w * 0.64, y + h, 'wall')); stars.push(star(x + w * 0.51, cy)); }
    else if (k === 4) { name = 'TURBO SLINGSHOT'; par = 2; tee.y = cy + h * 0.25; goal.y = cy - h * 0.22; walls.push(seg(x + w * 0.48, cy - h * 0.06, x + w * 0.48, cy + h * 0.34, 'field')); pads.push(boost(cx - w * 0.13, cy - h * 0.28, w * 0.26, h * 0.14, 1, 0)); bumpers.push(bmp(x + w * 0.66, cy + h * 0.08, r * 1.2)); stars.push(star(cx + w * 0.11, cy - h * 0.21)); }
    else if (k === 5) { name = 'GOAL SHIELD WRAP'; par = 3; goal.x = x + w * 0.83; walls.push(seg(x + w * 0.71, cy - h * 0.24, x + w * 0.71, cy + h * 0.24, 'field')); bumpers.push(bmp(x + w * 0.43, cy - h * 0.19, r * 1.15), bmp(x + w * 0.43, cy + h * 0.19, r * 1.15)); stars.push(star(x + w * 0.83, y + h * 0.14), star(x + w * 0.83, y + h * 0.86)); }
    else if (k === 6) { name = 'KEEPER DRONE'; par = 2; bumpers.push(bmp(x + w * 0.71, cy, r * 1.4, { amp: h * 0.26, speed: 1.85, phase: 0.4 })); walls.push(seg(x + w * 0.4, y + h * 0.05, x + w * 0.54, y + h * 0.2, 'prism'), seg(x + w * 0.4, y + h * 0.95, x + w * 0.54, y + h * 0.8, 'prism')); stars.push(star(x + w * 0.56, y + h * 0.14)); }
    else if (k === 7) { name = 'S-CURVE SLALOM'; par = 3; curveHint = -0.68; tee.y = cy - h * 0.18; goal.y = cy - h * 0.12; walls.push(seg(x + w * 0.4, cy - h * 0.36, x + w * 0.4, cy + h * 0.08, 'field'), seg(x + w * 0.66, cy - h * 0.08, x + w * 0.66, cy + h * 0.36, 'field')); stars.push(star(x + w * 0.4, cy + h * 0.24), star(x + w * 0.66, cy - h * 0.24)); }
    else { name = 'FINALE LABYRINTH'; par = 3; tee.y = cy + flip * h * 0.2; goal.y = cy - flip * h * 0.16; walls.push(seg(x + w * 0.34, cy - h * 0.18, x + w * 0.46, cy + h * 0.16, 'prism'), seg(x + w * 0.62, cy + h * 0.22, x + w * 0.72, cy - h * 0.14, 'prism')); bumpers.push(bmp(x + w * 0.52, cy - h * 0.25, r * 1.1), bmp(x + w * 0.52, cy + h * 0.25, r * 1.1), bmp(x + w * 0.78, cy, r * 1.15, { amp: h * 0.22, speed: 2.1, phase: 1.5 })); stars.push(star(x + w * 0.52, cy)); }
    return { name, par, curveHint, r, tee, goal, walls, bumpers, stars, pads };
  }

  function initGame(id) {
    overEl.hidden = true;
    sparks.length = 0; rings.length = 0; pops.length = 0;
    runRec = []; runT = 0; passedNames = new Set();
    const gm = GAMES.find((x) => x.id === id);
    titleEl.textContent = gm.name;
    titleEl.style.color = gm.accent;
    keysEl.innerHTML = gm.keys.map((k) => `<span class="mk-pill">${k}</span>`).join('');
    curveBox.hidden = !(id === 'golf' || id === 'drones');
    cardEl.hidden = id !== 'golf';

    const { x, y, w, h } = pad, cx = x + w * 0.5, cy = y + h * 0.5;
    const r = Math.max(14, Math.min(19, Math.min(w, h) * 0.031));

    if (id === 'golf') {
      const hole = buildGolfHole(0);
      setSpin(hole.curveHint || 0);
      st = { id, holeIdx: 0, hole, medals: Array(9).fill(null), score: 0, streak: 0, tries: 1, banks: 0, curved: false, slowT: 0, nextT: 0, done: false, disc: { x: hole.tee.x, y: hole.tee.y, vx: 0, vy: 0, spin: 0, r: hole.r, state: 'tee', trail: [] }, drag: { on: false, pid: -1, sx: 0, sy: 0, x: 0, y: 0 } };
    } else if (id === 'drones') {
      setSpin(0);
      const tee = { x: x + w * 0.14, y: cy, r: r * 1.9 };
      const walls = [{ x1: cx - w * 0.04, y1: cy - h * 0.2, x2: cx - w * 0.04, y2: cy + h * 0.2, kind: 'field', flash: 0 }];
      const bumpers = [{ x: cx + w * 0.12, y: cy - h * 0.28, r: r * 1.15, flash: 0 }, { x: cx + w * 0.12, y: cy + h * 0.28, r: r * 1.15, flash: 0 }];
      st = { id, tee, walls, bumpers, score: 0, combo: 0, maxCombo: 0, catches: 0, timeLeft: 45, banks: 0, curved: false, slowT: 0, done: false, disc: { x: tee.x, y: tee.y, vx: 0, vy: 0, spin: 0, r, state: 'tee', trail: [] }, drag: { on: false, pid: -1, sx: 0, sy: 0, x: 0, y: 0 }, drone: null };
      spawnDrone(st);
    } else if (id === 'juke') {
      const orbs = Array.from({ length: 5 }, () => ({ x: x + w * (0.15 + Math.random() * 0.7), y: y + h * (0.15 + Math.random() * 0.7), r: 11, pulse: Math.random() * 6 }));
      st = { id, score: 0, jukes: 0, shields: 3, time: 0, waveT: 0.4, done: false, orbs, foes: [], p: { x: cx, y: cy, vx: 0, vy: 0, r: 17, jukeT: 0, jukeCd: 0, imm: 0, trail: [] } };
    } else if (id === 'onetimer') {
      st = { id, shotNum: 0, maxShots: 10, goals: 0, perfects: 0, streak: 0, score: 0, done: false, phase: 'feed', phaseT: 0.6,
        spot: { x: x + w * 0.44, y: cy, r: 28 },
        goal: { x: x + w * 0.89, y0: cy - h * 0.26, y1: cy + h * 0.26, hotTop: true },
        keeper: { x: x + w * 0.83, y: cy, vy: 170, r: 19, flash: 0 },
        disc: { x: x + w * 0.12, y: y + h * 0.82, vx: 0, vy: 0, r: 14, trail: [] },
      };
      launchOneTimerFeed(st);
    } else if (id === 'keeper') {
      st = { id, shotNum: 0, maxShots: 12, saves: 0, streak: 0, maxStreak: 0, score: 0, done: false, waitT: 0.85,
        goal: { x: x + w * 0.11, y0: cy - h * 0.28, y1: cy + h * 0.28 },
        p: { x: x + w * 0.19, y: cy, vx: 0, vy: 0, r: 18, diveT: 0, diveCd: 0, dx: 0, dy: 0, trail: [] },
        shooter: { x: x + w * 0.85, y: cy, warn: '', warnT: 0, col: '#ff8a1f' },
        disc: null,
      };
    }
    syncPlayHud();
    updateChase(0);
    updateGhostCount();
  }

  function spawnDrone(s) {
    const { x, y, w, h } = pad, dir = Math.random() < 0.5 ? 1 : -1;
    const sp = Math.min(260, 125 + s.combo * 14);
    s.drone = { x: x + w * (0.64 + Math.random() * 0.24), y: dir > 0 ? y + h * 0.14 : y + h * 0.86, vx: (Math.random() - 0.5) * 40, vy: dir * sp, r: s.disc.r * 1.55, pulse: 0, flash: 0, minX: x + w * 0.56, maxX: x + w * 0.9, minY: y + h * 0.14, maxY: y + h * 0.86 };
  }

  function launchOneTimerFeed(s) {
    const { x, y, w, h } = pad;
    s.shotNum++;
    s.goal.hotTop = Math.random() < 0.5;
    s.spot.y = y + h * (0.3 + Math.random() * 0.4);
    const fromTop = Math.random() < 0.5;
    const fx = x + w * 0.12, fy = fromTop ? y + h * 0.16 : y + h * 0.84;
    const dx = s.spot.x - fx, dy = s.spot.y - fy, d = Math.hypot(dx, dy) || 1;
    const sp = 360 + s.shotNum * 26;
    s.disc = { x: fx, y: fy, vx: (dx / d) * sp, vy: (dy / d) * sp, r: 14, trail: [], fired: false };
    s.phase = 'feed';
    sfx.launch(0.5, false);
  }

  function launchKeeperShot(s) {
    const { x, y, w, h } = pad, cy = y + h * 0.5;
    s.shotNum++;
    const sy = y + h * (0.2 + Math.random() * 0.6), sx = x + w * 0.86;
    s.shooter.x = sx; s.shooter.y = sy;
    const kind = s.shotNum <= 2 ? 'rocket' : ['rocket', 'curve', 'bank', 'curve', 'rocket'][Math.floor(Math.random() * 5)];
    const targetY = s.goal.y0 + 26 + Math.random() * (s.goal.y1 - s.goal.y0 - 52);
    let vx = 0, vy = 0, spin = 0;
    const sp = Math.min(760, 460 + s.shotNum * 26);
    if (kind === 'bank') {
      const top = Math.random() < 0.5, mirrorY = top ? (2 * (pad.y + 15) - targetY) : (2 * (pad.y + pad.h - 15) - targetY);
      const dx = s.goal.x - sx, dy = mirrorY - sy, d = Math.hypot(dx, dy) || 1;
      vx = (dx / d) * sp * 1.06; vy = (dy / d) * sp * 1.06;
      s.shooter.warn = 'BANK SHOT!'; s.shooter.col = '#19e3ff';
    } else if (kind === 'curve') {
      const sign = Math.random() < 0.5 ? 1 : -1;
      spin = sign * 0.82;
      const aimY = Math.max(y + 40, Math.min(y + h - 40, targetY - sign * h * 0.24));
      const dx = s.goal.x - sx, dy = aimY - sy, d = Math.hypot(dx, dy) || 1;
      vx = (dx / d) * sp * 0.96; vy = (dy / d) * sp * 0.96;
      s.shooter.warn = 'BANANA CURVE!'; s.shooter.col = '#ff5cf4';
    } else {
      const dx = s.goal.x - sx, dy = targetY - sy, d = Math.hypot(dx, dy) || 1;
      vx = (dx / d) * sp; vy = (dy / d) * sp;
      s.shooter.warn = 'ROCKET!'; s.shooter.col = '#ff8a1f';
    }
    s.shooter.warnT = 0.75;
    s.disc = { x: sx, y: sy, vx, vy, spin, r: 14, kind, trail: [] };
    sfx.launch(0.85, kind === 'curve');
    burst(sx, sy, s.shooter.col, 14, 70);
  }

  function syncPlayHud() {
    if (!st) return;
    scoreEl.textContent = st.score.toLocaleString();
    if (st.id === 'golf') {
      stageEl.textContent = `HOLE ${st.holeIdx + 1}/9 · ${st.hole.name} · PAR ${st.hole.par}`;
      comboEl.textContent = String(st.streak);
      extraEl.innerHTML = `TRY <b>${st.tries}/${st.hole.par}</b>`;
      cardEl.innerHTML = st.medals.map((m, i) => `<span class="bc-pip${i === st.holeIdx ? ' cur' : ''}${m ? ' ' + m : ''}">${m === 'gold' ? '🥇' : m === 'silver' ? '🥈' : m === 'bronze' ? '🥉' : i + 1}</span>`).join('');
    } else if (st.id === 'drones') {
      stageEl.textContent = `${Math.ceil(Math.max(0, st.timeLeft))}s LEFT · ${st.catches} CATCHES`;
      comboEl.textContent = `×${Math.max(1, st.combo)}`;
      extraEl.innerHTML = `BEST <b>×${st.maxCombo}</b>`;
    } else if (st.id === 'juke') {
      stageEl.textContent = `${st.time.toFixed(1)}s · ${'🛡'.repeat(Math.max(0, st.shields))}`;
      comboEl.textContent = `${st.jukes} JUKES`;
      extraEl.innerHTML = `CD <b>${st.p.jukeCd > 0 ? st.p.jukeCd.toFixed(1) + 's' : 'RDY'}</b>`;
    } else if (st.id === 'onetimer') {
      stageEl.textContent = `SHOT ${Math.min(st.shotNum, st.maxShots)}/${st.maxShots} · ${st.goals} GOALS`;
      comboEl.textContent = `×${Math.max(1, st.streak)}`;
      extraEl.innerHTML = `PERFECT <b>${st.perfects}</b>`;
    } else if (st.id === 'keeper') {
      stageEl.textContent = `SHOT ${Math.min(st.shotNum, st.maxShots)}/${st.maxShots} · ${st.saves} SAVES`;
      comboEl.textContent = `×${Math.max(1, st.streak)}`;
      extraEl.innerHTML = `DIVE <b>${st.p.diveCd > 0 ? st.p.diveCd.toFixed(1) + 's' : 'RDY'}</b>`;
    }
    updateChase(st.score);
  }

  function traceCurved(disc, walls, bumpers, ux, uy, sp, spin0) {
    const pts = [[disc.x, disc.y]];
    let x = disc.x, y = disc.y, vx = ux * sp, vy = uy * sp, s = Math.abs(spin0) >= 0.08 ? spin0 : 0;
    let remT = 0.56, bnc = 0; const dt = 0.008;
    while (remT > 0 && bnc <= 1) {
      if (Math.abs(s) > 0.02) { const a = s * LAB_CURVE_K * dt, c = Math.cos(a), sn = Math.sin(a), nv = vx * c - vy * sn; vy = vx * sn + vy * c; vx = nv; s *= Math.exp(-0.55 * dt); }
      x += vx * dt; y += vy * dt; remT -= dt;
      let hit = false;
      if (x < pad.x + disc.r) { x = pad.x + disc.r; vx = Math.abs(vx) * 0.94; hit = true; }
      else if (x > pad.x + pad.w - disc.r) { x = pad.x + pad.w - disc.r; vx = -Math.abs(vx) * 0.94; hit = true; }
      if (y < pad.y + disc.r) { y = pad.y + disc.r; vy = Math.abs(vy) * 0.94; hit = true; }
      else if (y > pad.y + pad.h - disc.r) { y = pad.y + pad.h - disc.r; vy = -Math.abs(vy) * 0.94; hit = true; }
      if (!hit) for (const w of walls) { const cl = segClosest(x, y, w.x1, w.y1, w.x2, w.y2); if (cl.d < disc.r + 5) { const nx = (x - cl.cx) / (cl.d || 1), ny = (y - cl.cy) / (cl.d || 1), vn = vx * nx + vy * ny; if (vn < 0) { vx -= 2 * vn * nx; vy -= 2 * vn * ny; x = cl.cx + nx * (disc.r + 5); y = cl.cy + ny * (disc.r + 5); hit = true; break; } } }
      if (!hit) for (const b of bumpers) { const d = Math.hypot(x - b.x, y - b.y); if (d < disc.r + b.r) { const nx = (x - b.x) / (d || 1), ny = (y - b.y) / (d || 1), vn = vx * nx + vy * ny; if (vn < 0) { vx -= 2 * vn * nx; vy -= 2 * vn * ny; x = b.x + nx * (disc.r + b.r); y = b.y + ny * (disc.r + b.r); hit = true; break; } } }
      pts.push([x, y]);
      if (hit) { bnc++; s *= 0.5; remT = Math.min(remT, 0.16); }
    }
    return pts;
  }

  function stepSlingGame(s, dt, tSec) {
    const isGolf = s.id === 'golf';
    const d = s.disc, tee = isGolf ? s.hole.tee : s.tee;
    const walls = isGolf ? s.hole.walls : s.walls, bumpers = isGolf ? s.hole.bumpers : s.bumpers;
    if (!isGolf && !s.done) {
      s.timeLeft -= dt;
      if (s.timeLeft <= 0) { s.timeLeft = 0; finishRound(s.score, `${s.catches} CATCHES · ×${s.maxCombo}`, { maxCombo: s.maxCombo }); return; }
      s.drone.pulse += dt * 5; if (s.drone.flash > 0) s.drone.flash = Math.max(0, s.drone.flash - dt * 3.5);
      s.drone.x += s.drone.vx * dt; s.drone.y += s.drone.vy * dt;
      if (s.drone.y < s.drone.minY) { s.drone.y = s.drone.minY; s.drone.vy = Math.abs(s.drone.vy); } else if (s.drone.y > s.drone.maxY) { s.drone.y = s.drone.maxY; s.drone.vy = -Math.abs(s.drone.vy); }
      if (s.drone.x < s.drone.minX) { s.drone.x = s.drone.minX; s.drone.vx = Math.abs(s.drone.vx); } else if (s.drone.x > s.drone.maxX) { s.drone.x = s.drone.maxX; s.drone.vx = -Math.abs(s.drone.vx); }
    } else if (isGolf) {
      s.hole.goal.pulse += dt * 3.2;
      for (const p of s.hole.pads) if (p.flash > 0) p.flash = Math.max(0, p.flash - dt * 3);
      for (const b of bumpers) if (b.moving) b.y = b.by + Math.sin(tSec * b.moving.speed + b.moving.phase) * b.moving.amp;
      for (const sr of s.hole.stars) sr.pulse += dt * 4;
    }
    for (const w of walls) if (w.flash > 0) w.flash = Math.max(0, w.flash - dt * 3.5);
    for (const b of bumpers) if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 4);

    if (d.state === 'recall' || d.state === 'return') {
      const dx = tee.x - d.x, dy = tee.y - d.y, dist = Math.hypot(dx, dy);
      // 2x faster instant magnetic recall (~0.07s zip-back!)
      const step = Math.min(dist, Math.max(2600, dist * 26) * dt);
      if (dist <= 22) {
        d.x = tee.x; d.y = tee.y; d.state = 'tee'; d.trail.length = 0; d.spin = 0;
        burst(d.x, d.y, '#19e3ff', 10, 50);
        if (!isGolf && s.respawnDrone) { s.respawnDrone = false; spawnDrone(s); }
      } else { d.x += (dx / dist) * step; d.y += (dy / dist) * step; }
    } else if (d.state === 'fly') {
      const curSp = Math.hypot(d.vx, d.vy), sub = Math.min(6, Math.max(1, Math.ceil(curSp * dt / 12))), sdt = dt / sub;
      let hit = false, boostHit = false;
      for (let k = 0; k < sub; k++) {
        if (Math.abs(d.spin) > 0.02) {
          const sp0 = Math.hypot(d.vx, d.vy);
          if (sp0 > 120) { const a = d.spin * LAB_CURVE_K * Math.min(1, sp0 / 500) * sdt, c = Math.cos(a), sn = Math.sin(a), nv = d.vx * c - d.vy * sn; d.vy = d.vx * sn + d.vy * c; d.vx = nv; d.spin *= Math.exp(-0.55 * sdt); }
        }
        d.x += d.vx * sdt; d.y += d.vy * sdt;
        if (d.x < pad.x + d.r) { d.x = pad.x + d.r; d.vx = Math.abs(d.vx) * 0.94; d.spin *= 0.5; hit = true; }
        else if (d.x > pad.x + pad.w - d.r) { d.x = pad.x + pad.w - d.r; d.vx = -Math.abs(d.vx) * 0.94; d.spin *= 0.5; hit = true; }
        if (d.y < pad.y + d.r) { d.y = pad.y + d.r; d.vy = Math.abs(d.vy) * 0.94; d.spin *= 0.5; hit = true; }
        else if (d.y > pad.y + pad.h - d.r) { d.y = pad.y + pad.h - d.r; d.vy = -Math.abs(d.vy) * 0.94; d.spin *= 0.5; hit = true; }
        if (isGolf) {
          for (const p of s.hole.pads) if (d.x > p.x && d.x < p.x + p.w && d.y > p.y && d.y < p.y + p.h && d.vx * p.dx + d.vy * p.dy > -80) {
            d.vx += p.dx * 1650 * sdt; d.vy += p.dy * 1650 * sdt;
            const s2 = Math.hypot(d.vx, d.vy); if (s2 > 1650) { d.vx *= 1650 / s2; d.vy *= 1650 / s2; }
            if (p.flash < 0.4) { sfx.bounce(4, true); pop(d.x, d.y - 20, 'BOOST!', '#b388ff'); } p.flash = 1;
          }
        }
        for (const w of walls) {
          const cl = segClosest(d.x, d.y, w.x1, w.y1, w.x2, w.y2), rr = d.r + 5;
          if (cl.d < rr) {
            const nx = (d.x - cl.cx) / (cl.d || 1), ny = (d.y - cl.cy) / (cl.d || 1), vn = d.vx * nx + d.vy * ny;
            d.x = cl.cx + nx * rr; d.y = cl.cy + ny * rr;
            if (vn < 0) { const rest = w.kind === 'prism' ? 1.04 : 0.95; d.vx -= (1 + rest) * vn * nx; d.vy -= (1 + rest) * vn * ny; d.spin *= 0.5; w.flash = 1; hit = true; if (w.kind === 'prism') boostHit = true; }
          }
        }
        for (const b of bumpers) {
          const dx = d.x - b.x, dy = d.y - b.y, dist = Math.hypot(dx, dy) || 1, rr = d.r + b.r;
          if (dist < rr) { const nx = dx / dist, ny = dy / dist, vn = d.vx * nx + d.vy * ny; d.x = b.x + nx * rr; d.y = b.y + ny * rr; if (vn < 0) { d.vx -= 2.08 * vn * nx; d.vy -= 2.08 * vn * ny; d.spin *= 0.5; b.flash = 1; hit = true; boostHit = true; } }
        }
        if (isGolf) {
          for (const sr of s.hole.stars) if (!sr.got && Math.hypot(d.x - sr.x, d.y - sr.y) < d.r + sr.r + 4) { sr.got = true; s.score += 100; sfx.star(); burst(sr.x, sr.y, '#ffd23f', 16, 80); pop(sr.x, sr.y - 18, '+100 ★', '#ffd23f'); syncPlayHud(); }
          const gl = s.hole.goal;
          if (Math.hypot(d.x - gl.x, d.y - gl.y) < gl.r + d.r * 0.35) {
            d.state = 'scored'; d.x = gl.x; d.y = gl.y; d.vx = d.vy = d.spin = 0; s.streak++;
            const medal = s.tries === 1 ? 'gold' : s.tries <= s.hole.par ? 'silver' : 'bronze';
            s.medals[s.holeIdx] = medal;
            const gained = 200 + s.banks * 150 + (s.curved ? 200 : 0) + (medal === 'gold' ? 300 : medal === 'silver' ? 150 : 50);
            s.score += gained; sfx.goal(medal === 'gold');
            burst(gl.x, gl.y, medal === 'gold' ? '#ffd23f' : '#19e3ff', 26, 155);
            pop(gl.x, gl.y - 32, medal === 'gold' ? `🥇 GOLD +${gained}` : s.curved ? `CURVE +${gained}` : `GOAL +${gained}`, medal === 'gold' ? '#ffd23f' : '#19e3ff', true);
            syncPlayHud();
            s.nextT = 1.1; break;
          }
        } else if (Math.hypot(d.x - s.drone.x, d.y - s.drone.y) < s.drone.r + d.r * 0.75) {
          s.combo++; s.catches++; s.maxCombo = Math.max(s.maxCombo, s.combo); s.drone.flash = 1;
          const mult = Math.min(5, 1 + Math.floor((s.combo - 1) / 2));
          const gained = (s.banks > 0 && s.curved ? 350 : s.curved ? 280 : s.banks > 0 ? 250 : 150) * mult;
          s.score += gained; sfx.save(s.combo); burst(s.drone.x, s.drone.y, '#19e3ff', 22, 125);
          pop(s.drone.x, s.drone.y - 28, s.curved ? `CURVE DIME +${gained}` : s.banks > 0 ? `BANK ASSIST +${gained}` : `CLEAN LEAD +${gained}`, '#19e3ff', true);
          d.state = 'return'; d.vx = d.vy = d.spin = 0; s.respawnDrone = true;
          syncPlayHud(); break;
        }
      }
      if (hit) { s.banks++; sfx.bounce(s.banks - 1, boostHit); burst(d.x, d.y, COLORS[s.banks % COLORS.length], 12, 75); }
      const damp = Math.exp(-0.42 * dt); d.vx *= damp; d.vy *= damp;
      if (d.state === 'fly' && Math.hypot(d.vx, d.vy) < 130) {
        s.slowT += dt;
        if (s.slowT > 0.22) { d.state = 'recall'; d.vx = d.vy = d.spin = 0; if (isGolf) s.tries++; else s.combo = 0; syncPlayHud(); }
      } else s.slowT = 0;
    } else if (isGolf && d.state === 'scored' && s.nextT > 0) {
      s.nextT -= dt;
      if (s.nextT <= 0) {
        if (s.holeIdx >= 8) {
          const golds = s.medals.filter((m) => m === 'gold').length;
          finishRound(s.score, `${golds}/9 🥇 GOLD`, { golds });
        } else {
          s.holeIdx++; s.hole = buildGolfHole(s.holeIdx); s.tries = 1; s.banks = 0; s.curved = false;
          setSpin(s.hole.curveHint || 0);
          d.x = s.hole.tee.x; d.y = s.hole.tee.y; d.state = 'tee'; d.trail.length = 0; syncPlayHud();
        }
      }
    }
    const c = Math.abs(d.spin) > 0.2 ? '#ff5cf4' : '#19e3ff';
    if (d.state === 'fly' || d.state === 'recall' || d.state === 'return') { d.trail.push([d.x, d.y, c]); if (d.trail.length > 26) d.trail.shift(); }
    else if (d.trail.length) d.trail.shift();
  }

  function stepJukeGame(s, dt) {
    if (s.done) return;
    s.time += dt; s.score += Math.round(dt * 40);
    const p = s.p;
    if (p.jukeT > 0) p.jukeT = Math.max(0, p.jukeT - dt);
    if (p.jukeCd > 0) p.jukeCd = Math.max(0, p.jukeCd - dt);
    if (p.imm > 0) p.imm = Math.max(0, p.imm - dt);
    let ix = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    let iy = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
    const il = Math.hypot(ix, iy); if (il > 1) { ix /= il; iy /= il; }
    if (p.jukeT <= 0) {
      const sp = 310;
      p.vx += (ix * sp - p.vx) * (1 - Math.exp(-12 * dt));
      p.vy += (iy * sp - p.vy) * (1 - Math.exp(-12 * dt));
    }
    p.x = Math.max(pad.x + p.r, Math.min(pad.x + pad.w - p.r, p.x + p.vx * dt));
    p.y = Math.max(pad.y + p.r, Math.min(pad.y + pad.h - p.r, p.y + p.vy * dt));
    p.trail.push([p.x, p.y, p.jukeT > 0 ? '#ffd23f' : '#9a7bff']); if (p.trail.length > 20) p.trail.shift();

    for (const o of s.orbs) {
      o.pulse += dt * 4.5;
      if (Math.hypot(p.x - o.x, p.y - o.y) < p.r + o.r + 4) {
        s.score += 120; sfx.star(); burst(o.x, o.y, '#ffd23f', 14, 70); pop(o.x, o.y - 16, '+120 ★', '#ffd23f');
        o.x = pad.x + pad.w * (0.1 + Math.random() * 0.8); o.y = pad.y + pad.h * (0.12 + Math.random() * 0.76);
      }
    }

    s.waveT -= dt;
    if (s.waveT <= 0 && s.foes.length < Math.min(9, 3 + Math.floor(s.time / 8))) {
      s.waveT = Math.max(0.75, 1.8 - s.time * 0.02);
      const edge = Math.floor(Math.random() * 4);
      const fx = edge === 0 ? pad.x + 20 : edge === 1 ? pad.x + pad.w - 20 : pad.x + Math.random() * pad.w;
      const fy = edge === 2 ? pad.y + 20 : edge === 3 ? pad.y + pad.h - 20 : pad.y + Math.random() * pad.h;
      s.foes.push({ x: fx, y: fy, vx: 0, vy: 0, r: 16, state: 'chase', t: 0, lx: 0, ly: 0, dodged: false });
    }

    for (let i = s.foes.length - 1; i >= 0; i--) {
      const f = s.foes[i];
      const dx = p.x - f.x, dy = p.y - f.y, d = Math.hypot(dx, dy) || 1;
      if (f.state === 'chase') {
        const sp = Math.min(255, 165 + s.time * 2.2);
        f.vx += ((dx / d) * sp - f.vx) * (1 - Math.exp(-6 * dt));
        f.vy += ((dy / d) * sp - f.vy) * (1 - Math.exp(-6 * dt));
        f.x += f.vx * dt; f.y += f.vy * dt;
        if (d < 155) { f.state = 'wind'; f.t = 0.36; f.lx = dx / d; f.ly = dy / d; f.dodged = false; }
      } else if (f.state === 'wind') {
        f.vx *= 0.85; f.vy *= 0.85; f.t -= dt;
        if (f.t <= 0) { f.state = 'lunge'; f.t = 0.42; f.vx = f.lx * 540; f.vy = f.ly * 540; }
      } else if (f.state === 'lunge') {
        f.x += f.vx * dt; f.y += f.vy * dt; f.t -= dt;
        if (!f.dodged && p.jukeT > 0 && d < 88) {
          f.dodged = true; s.jukes++; s.score += 220; sfx.juke();
          burst(p.x, p.y, '#ffd23f', 18, 95); pop(p.x, p.y - 26, 'CLOSE JUKE! +220', '#ffd23f', true);
        }
        if (f.t <= 0 || f.x < pad.x + f.r || f.x > pad.x + pad.w - f.r || f.y < pad.y + f.r || f.y > pad.y + pad.h - f.r) {
          f.state = 'rec'; f.t = 0.6; f.vx *= 0.2; f.vy *= 0.2;
        }
      } else { f.t -= dt; if (f.t <= 0) f.state = 'chase'; }
      f.x = Math.max(pad.x + f.r, Math.min(pad.x + pad.w - f.r, f.x));
      f.y = Math.max(pad.y + f.r, Math.min(pad.y + pad.h - f.r, f.y));
      if (p.imm <= 0 && p.jukeT <= 0 && Math.hypot(p.x - f.x, p.y - f.y) < p.r + f.r - 3) {
        s.shields--; p.imm = 1.25; sfx.hit(); burst(p.x, p.y, '#ff5c5c', 22, 110); pop(p.x, p.y - 24, 'TACKLED!', '#ff5c5c', true);
        s.foes.splice(i, 1);
        if (s.shields <= 0) { finishRound(s.score, `${Math.round(s.time)}s · ${s.jukes} JUKES`); return; }
      }
    }
    syncPlayHud();
  }

  function stepOneTimerGame(s, dt) {
    if (s.done) return;
    const kp = s.keeper, gl = s.goal, d = s.disc;
    kp.y += kp.vy * dt; if (kp.flash > 0) kp.flash = Math.max(0, kp.flash - dt * 4);
    if (kp.y < gl.y0 + kp.r) { kp.y = gl.y0 + kp.r; kp.vy = Math.abs(kp.vy); }
    else if (kp.y > gl.y1 - kp.r) { kp.y = gl.y1 - kp.r; kp.vy = -Math.abs(kp.vy); }
    if (s.phase === 'wait') {
      s.phaseT -= dt;
      if (s.phaseT <= 0) {
        if (s.shotNum >= s.maxShots) finishRound(s.score, `${s.goals}/${s.maxShots} GOALS · ${s.perfects} PERFECT`);
        else launchOneTimerFeed(s);
      }
      return;
    }
    d.x += d.vx * dt; d.y += d.vy * dt;
    d.trail.push([d.x, d.y, d.fired ? '#ffd23f' : '#19e3ff']); if (d.trail.length > 22) d.trail.shift();
    if (d.fired) {
      if (Math.hypot(d.x - kp.x, d.y - kp.y) < d.r + kp.r) {
        kp.flash = 1; s.streak = 0; sfx.hit(); burst(d.x, d.y, '#ff6a3d', 16, 85); pop(d.x, d.y - 20, 'SAVED!', '#ff6a3d');
        s.phase = 'wait'; s.phaseT = 0.7; syncPlayHud(); return;
      }
      if (d.x >= gl.x) {
        if (d.y >= gl.y0 && d.y <= gl.y1) {
          s.goals++; s.streak++;
          const inHot = gl.hotTop ? d.y < (gl.y0 + gl.y1) * 0.5 : d.y > (gl.y0 + gl.y1) * 0.5;
          const gained = (d.perfect ? 350 : 200) + (inHot ? 180 : 0) + s.streak * 40;
          s.score += gained; sfx.goal(inHot);
          burst(gl.x, d.y, inHot ? '#ffd23f' : '#19e3ff', 26, 145);
          pop(gl.x - 90, d.y - 20, inHot ? `CORNER SNIPE! +${gained}` : `CHAIN x${s.streak}! +${gained}`, inHot ? '#ffd23f' : '#19e3ff', true);
        } else { s.streak = 0; sfx.hit(); pop(gl.x - 60, d.y, 'WIDE!', '#ff8a5c'); }
        s.phase = 'wait'; s.phaseT = 0.75; syncPlayHud(); return;
      }
    } else if (d.x > pad.x + pad.w || d.y < pad.y || d.y > pad.y + pad.h) {
      s.streak = 0; pop(s.spot.x, s.spot.y - 24, 'MISSED TIMING', '#ff8a5c');
      s.phase = 'wait'; s.phaseT = 0.65; syncPlayHud();
    }
  }

  function stepKeeperGame(s, dt) {
    if (s.done) return;
    const p = s.p, gl = s.goal;
    if (p.diveT > 0) p.diveT = Math.max(0, p.diveT - dt);
    if (p.diveCd > 0) p.diveCd = Math.max(0, p.diveCd - dt);
    if (s.shooter.warnT > 0) s.shooter.warnT = Math.max(0, s.shooter.warnT - dt);
    let ix = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    let iy = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
    const il = Math.hypot(ix, iy); if (il > 1) { ix /= il; iy /= il; }
    if (p.diveT <= 0) {
      p.vx += (ix * 300 - p.vx) * (1 - Math.exp(-13 * dt));
      p.vy += (iy * 340 - p.vy) * (1 - Math.exp(-13 * dt));
    }
    p.x = Math.max(gl.x + p.r + 4, Math.min(pad.x + pad.w * 0.42, p.x + p.vx * dt));
    p.y = Math.max(pad.y + p.r, Math.min(pad.y + pad.h - p.r, p.y + p.vy * dt));
    p.trail.push([p.x, p.y, p.diveT > 0 ? '#ffd23f' : '#4df29c']); if (p.trail.length > 18) p.trail.shift();

    if (!s.disc) {
      s.waitT -= dt;
      if (s.waitT <= 0) {
        if (s.shotNum >= s.maxShots) finishRound(s.score, `${s.saves}/${s.maxShots} SAVES · ×${s.maxStreak}`);
        else launchKeeperShot(s);
      }
      syncPlayHud(); return;
    }
    const d = s.disc, sub = 4, sdt = dt / sub;
    for (let k = 0; k < sub; k++) {
      if (Math.abs(d.spin) > 0.02) { const a = d.spin * LAB_CURVE_K * sdt, c = Math.cos(a), sn = Math.sin(a), nv = d.vx * c - d.vy * sn; d.vy = d.vx * sn + d.vy * c; d.vx = nv; d.spin *= Math.exp(-0.4 * sdt); }
      d.x += d.vx * sdt; d.y += d.vy * sdt;
      if (d.y < pad.y + d.r) { d.y = pad.y + d.r; d.vy = Math.abs(d.vy); sfx.bounce(2); burst(d.x, d.y, '#19e3ff', 10, 55); }
      else if (d.y > pad.y + pad.h - d.r) { d.y = pad.y + pad.h - d.r; d.vy = -Math.abs(d.vy); sfx.bounce(2); burst(d.x, d.y, '#19e3ff', 10, 55); }
      if (Math.hypot(d.x - p.x, d.y - p.y) < d.r + p.r + (p.diveT > 0 ? 12 : 4)) {
        s.saves++; s.streak++; s.maxStreak = Math.max(s.maxStreak, s.streak);
        const gained = (p.diveT > 0 ? 320 : 200) + (d.kind === 'curve' ? 120 : d.kind === 'bank' ? 100 : 0) + s.streak * 35;
        s.score += gained; sfx.save(s.streak); burst(d.x, d.y, '#4df29c', 22, 120);
        pop(p.x + 70, p.y - 22, p.diveT > 0 ? `DIVING SAVE! +${gained}` : `SAVE! +${gained}`, '#4df29c', true);
        s.disc = null; s.waitT = 0.75; syncPlayHud(); return;
      }
      if (d.x <= gl.x) {
        if (d.y >= gl.y0 && d.y <= gl.y1) { s.streak = 0; sfx.hit(); burst(gl.x, d.y, '#ff5c5c', 20, 110); pop(gl.x + 80, d.y, 'SCORED ON!', '#ff5c5c', true); }
        else { pop(gl.x + 60, d.y, 'WIDE!', '#8fb0dc'); }
        s.disc = null; s.waitT = 0.8; syncPlayHud(); return;
      }
    }
    d.trail.push([d.x, d.y, d.kind === 'curve' ? '#ff5cf4' : d.kind === 'bank' ? '#19e3ff' : '#ff8a1f']); if (d.trail.length > 24) d.trail.shift();
    syncPlayHud();
  }

  // ---- Draw Star Wars Force-Ghost translucent glowing blue/colored discs (NO dotted travel lines!)
  function drawGhosts(dt) {
    if (!ghostsOn) return;
    const drawHoloGhost = (gx, gy, dx, dy, name, col) => {
      const tx = dx || gx, ty = dy || gy, holo = '#5cd6ff';
      g.save();
      // Ethereal Star Wars blue Force-Ghost outer aura
      const aura = g.createRadialGradient(tx, ty, 3, tx, ty, 28);
      aura.addColorStop(0, 'rgba(130, 232, 255, 0.42)');
      aura.addColorStop(0.55, 'rgba(38, 178, 255, 0.18)');
      aura.addColorStop(1, 'rgba(38, 178, 255, 0)');
      g.fillStyle = aura; g.beginPath(); g.arc(tx, ty, 28, 0, 6.283); g.fill();
      // Translucent holographic disc body (no solid fill, no dizzying dotted line!)
      g.globalAlpha = 0.55;
      g.shadowColor = holo; g.shadowBlur = 16;
      g.fillStyle = 'rgba(18, 56, 98, 0.35)'; g.beginPath(); g.arc(tx, ty, 15, 0, 6.283); g.fill();
      g.strokeStyle = holo; g.lineWidth = 3; g.beginPath(); g.arc(tx, ty, 14, 0, 6.283); g.stroke();
      g.strokeStyle = col || '#b8f2ff'; g.lineWidth = 1.6; g.beginPath(); g.arc(tx, ty, 8, 0, 6.283); g.stroke();
      g.shadowBlur = 0;
      // Clean subtle friend nameplate tucked neatly above the holo-disc
      g.globalAlpha = 0.72;
      g.font = '700 10px Rajdhani, system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#c2f2ff';
      g.fillText(name.split(' ')[0], tx, ty - 20);
      g.restore();
    };

    const now = performance.now();
    for (const p of net.peers.values()) {
      if (now - p.seen > 8000) continue;
      if (st.id === 'golf' && p.hole !== st.holeIdx) continue;
      p.x += (p.tx - p.x) * (1 - Math.exp(-14 * dt));
      p.y += (p.ty - p.y) * (1 - Math.exp(-14 * dt));
      p.dx += (p.tdx - p.dx) * (1 - Math.exp(-14 * dt));
      p.dy += (p.tdy - p.dy) * (1 - Math.exp(-14 * dt));
      drawHoloGhost(pad.x + p.x * pad.w, pad.y + p.y * pad.h, pad.x + p.dx * pad.w, pad.y + p.dy * pad.h, p.name, p.color);
    }
    if (replayGhost && replayGhost.ghost && replayGhost.ghost.length > 1) {
      const arr = replayGhost.ghost, tLoop = runT % Math.max(1, arr[arr.length - 1][0]);
      let fr = arr[0];
      for (let i = 1; i < arr.length; i++) { if (arr[i][0] >= tLoop) { fr = arr[i]; break; } }
      drawHoloGhost(pad.x + fr[1] * pad.w, pad.y + fr[2] * pad.h, pad.x + fr[3] * pad.w, pad.y + fr[4] * pad.h, replayGhost.name, replayGhost.color);
    }
  }

  function renderPlay(now) {
    if (!visible || !activeGame || !st) return;
    playRaf = requestAnimationFrame(renderPlay);
    const dt = Math.min(0.04, (now - lastT) / 1000 || 0.016); lastT = now;
    const tSec = now * 0.001;
    runT += dt;

    if (st.id === 'golf' || st.id === 'drones') stepSlingGame(st, dt, tSec);
    else if (st.id === 'juke') stepJukeGame(st, dt);
    else if (st.id === 'onetimer') stepOneTimerGame(st, dt);
    else if (st.id === 'keeper') stepKeeperGame(st, dt);

    // Stream 15 Hz normalized ghost state to LAN friends + record keyframes for our own saved ghost!
    ghostSendT += dt;
    if (ghostSendT >= 0.066 && !st.done) {
      ghostSendT = 0;
      const px = st.p ? st.p.x : st.spot ? st.spot.x : st.disc ? st.disc.x : pad.x + pad.w * 0.5;
      const py = st.p ? st.p.y : st.spot ? st.spot.y : st.disc ? st.disc.y : pad.y + pad.h * 0.5;
      const dx = st.disc ? st.disc.x : px, dy = st.disc ? st.disc.y : py;
      const nx = +((px - pad.x) / pad.w).toFixed(3), ny = +((py - pad.y) / pad.h).toFixed(3);
      const ndx = +((dx - pad.x) / pad.w).toFixed(3), ndy = +((dy - pad.y) / pad.h).toFixed(3);
      net.pushGhost({ x: nx, y: ny, dx: ndx, dy: ndy, score: st.score, hole: st.holeIdx || 0 });
      if (runRec.length < 240 && (runRec.length === 0 || runT - runRec[runRec.length - 1][0] >= 0.14)) runRec.push([+runT.toFixed(2), nx, ny, ndx, ndy]);
    }

    // ---- DRAW COURT ----
    g.setTransform(bdpr, 0, 0, bdpr, 0, 0);
    g.clearRect(0, 0, bw, bh);
    g.fillStyle = 'rgba(7,15,32,0.82)'; g.strokeStyle = '#1f4a7c'; g.lineWidth = 2.5;
    g.beginPath(); g.roundRect(pad.x, pad.y, pad.w, pad.h, 18); g.fill(); g.stroke();
    g.save(); g.beginPath(); g.roundRect(pad.x, pad.y, pad.w, pad.h, 18); g.clip();
    g.strokeStyle = 'rgba(42,88,150,.14)'; g.lineWidth = 1;
    for (let gx = pad.x + 56; gx < pad.x + pad.w; gx += 56) { g.beginPath(); g.moveTo(gx, pad.y); g.lineTo(gx, pad.y + pad.h); g.stroke(); }
    for (let gy = pad.y + 56; gy < pad.y + pad.h; gy += 56) { g.beginPath(); g.moveTo(pad.x, gy); g.lineTo(pad.x + pad.w, gy); g.stroke(); }

    drawGhosts(dt);

    const drawTrail = (tr, baseW = 14) => {
      for (let i = 1; i < tr.length; i++) {
        const f = i / tr.length, a = tr[i - 1], b = tr[i];
        g.strokeStyle = b[2]; g.globalAlpha = f * f * 0.6; g.lineWidth = 2.5 + f * baseW; g.lineCap = 'round';
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      }
      g.globalAlpha = 1;
    };
    const drawDisc = (x, y, r, col, spinAngle) => {
      g.save(); g.translate(x, y); g.rotate(spinAngle);
      g.shadowColor = col; g.shadowBlur = 20;
      g.fillStyle = '#091122'; g.beginPath(); g.arc(0, 0, r, 0, 6.283); g.fill();
      g.strokeStyle = col; g.lineWidth = 3.8; g.beginPath(); g.arc(0, 0, r - 2, 0, 6.283); g.stroke();
      g.lineWidth = 1.8; g.strokeStyle = '#ffffffcc';
      for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(0, 0, r * 0.54, k * 2.094, k * 2.094 + 1.05); g.stroke(); }
      g.restore();
    };

    if (st.id === 'golf' || st.id === 'drones') {
      const isGolf = st.id === 'golf', tee = isGolf ? st.hole.tee : st.tee, walls = isGolf ? st.hole.walls : st.walls, bumpers = isGolf ? st.hole.bumpers : st.bumpers;
      if (isGolf) {
        for (const p of st.hole.pads) {
          g.fillStyle = `rgba(154,123,255,${0.15 + p.flash * 0.25})`; g.strokeStyle = '#b694ff'; g.lineWidth = 2;
          g.beginPath(); g.roundRect(p.x, p.y, p.w, p.h, 10); g.fill(); g.stroke();
        }
        const gl = st.hole.goal, gp = 0.5 + 0.5 * Math.sin(gl.pulse);
        g.fillStyle = '#070f20'; g.strokeStyle = '#ff9d2e'; g.lineWidth = 3.5; g.shadowColor = '#ff9d2e'; g.shadowBlur = 18;
        g.beginPath(); g.arc(gl.x, gl.y, gl.r, 0, 6.283); g.fill(); g.stroke(); g.shadowBlur = 0;
        g.strokeStyle = `rgba(255,210,63,${0.4 + gp * 0.5})`; g.lineWidth = 2; g.beginPath(); g.arc(gl.x, gl.y, gl.r * 0.62, 0, 6.283); g.stroke();
        g.fillStyle = '#ffd23f'; g.font = '700 11px Rajdhani, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('GOAL', gl.x, gl.y + 1);
        for (const sr of st.hole.stars) if (!sr.got) { g.fillStyle = '#ffd23f'; g.shadowColor = '#ffd23f'; g.shadowBlur = 12; g.beginPath(); g.arc(sr.x, sr.y, sr.r * 0.72, 0, 6.283); g.fill(); g.shadowBlur = 0; }
      } else if (st.drone) {
        const dr = st.drone;
        g.strokeStyle = 'rgba(25,227,255,0.28)'; g.lineWidth = 1.8; g.setLineDash([5, 5]);
        g.beginPath(); g.arc(dr.x + dr.vx * 0.24, dr.y + dr.vy * 0.24, dr.r * 0.7, 0, 6.283); g.stroke(); g.setLineDash([]);
        g.fillStyle = 'rgba(25,227,255,0.18)'; g.strokeStyle = dr.flash > 0.1 ? '#fff' : '#19e3ff'; g.lineWidth = 3; g.shadowColor = '#19e3ff'; g.shadowBlur = 18;
        g.beginPath(); g.arc(dr.x, dr.y, dr.r, 0, 6.283); g.fill(); g.stroke(); g.shadowBlur = 0;
      }
      for (const w of walls) {
        const col = w.kind === 'prism' ? '#19e3ff' : w.kind === 'field' ? '#ff5ca8' : '#7ea8e8';
        g.strokeStyle = w.flash > 0.05 ? '#fff' : col; g.lineWidth = w.kind === 'field' ? 7 : 10; g.lineCap = 'round'; g.shadowColor = col; g.shadowBlur = 12 + w.flash * 18;
        g.beginPath(); g.moveTo(w.x1, w.y1); g.lineTo(w.x2, w.y2); g.stroke(); g.shadowBlur = 0;
      }
      for (const b of bumpers) {
        const col = b.moving ? '#ff6a3d' : '#9a7bff';
        g.fillStyle = '#0d1936'; g.strokeStyle = b.flash > 0.1 ? '#fff' : col; g.lineWidth = 3; g.shadowColor = col; g.shadowBlur = 12 + b.flash * 18;
        g.beginPath(); g.arc(b.x, b.y, b.r * (1 + b.flash * 0.15), 0, 6.283); g.fill(); g.stroke(); g.shadowBlur = 0;
      }
      g.strokeStyle = 'rgba(25,227,255,0.45)'; g.lineWidth = 2; g.setLineDash([6, 6]); g.beginPath(); g.arc(tee.x, tee.y, tee.r, 0, 6.283); g.stroke(); g.setLineDash([]);
      if (st.disc.state === 'aim' && st.drag.on) {
        const px = st.drag.sx - st.drag.x, py = st.drag.sy - st.drag.y, pl = Math.hypot(px, py);
        if (pl > 12) {
          const ux = px / pl, uy = py / pl, pw = Math.min(1, pl / 210), sp = 520 + pw * 1080, pts = traceCurved(st.disc, walls, bumpers, ux, uy, sp, dialSpin);
          const curved = Math.abs(dialSpin) >= 0.08;
          g.strokeStyle = curved ? '#ff5cf4' : '#19e3ff'; g.lineWidth = curved ? 3 : 2.5; g.setLineDash([8, 7]);
          g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.stroke(); g.setLineDash([]);
          g.strokeStyle = curved ? '#ff5cf4' : '#ffd23f'; g.lineWidth = 3.5; g.beginPath(); g.arc(st.disc.x, st.disc.y, st.disc.r + 9, -1.57, -1.57 + pw * 6.283); g.stroke();
        }
      }
      drawTrail(st.disc.trail, st.disc.r * 0.8);
      drawDisc(st.disc.x, st.disc.y, st.disc.r, Math.abs(st.disc.spin || dialSpin) > 0.2 ? '#ff5cf4' : '#19e3ff', tSec * 7);
    } else if (st.id === 'juke') {
      for (const o of st.orbs) { g.fillStyle = '#ffd23f'; g.shadowColor = '#ffd23f'; g.shadowBlur = 14; g.beginPath(); g.arc(o.x, o.y, o.r * (0.9 + 0.12 * Math.sin(o.pulse)), 0, 6.283); g.fill(); g.shadowBlur = 0; }
      for (const f of st.foes) {
        if (f.state === 'wind') { g.strokeStyle = 'rgba(255,92,92,0.75)'; g.lineWidth = 3; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(f.x, f.y); g.lineTo(f.x + f.lx * 130, f.y + f.ly * 130); g.stroke(); g.setLineDash([]); }
        g.fillStyle = f.state === 'lunge' ? '#ff3b3b' : '#ff8a1f'; g.shadowColor = '#ff6a3d'; g.shadowBlur = 14;
        g.beginPath(); g.arc(f.x, f.y, f.r, 0, 6.283); g.fill(); g.shadowBlur = 0;
      }
      drawTrail(st.p.trail, 16);
      const col = st.p.jukeT > 0 ? '#ffd23f' : '#9a7bff';
      g.fillStyle = '#0d1936'; g.strokeStyle = col; g.lineWidth = 4; g.shadowColor = col; g.shadowBlur = 20;
      g.beginPath(); g.arc(st.p.x, st.p.y, st.p.r, 0, 6.283); g.fill(); g.stroke(); g.shadowBlur = 0;
      drawDisc(st.p.x + 12, st.p.y - 8, 8, '#19e3ff', tSec * 10);
    } else if (st.id === 'onetimer') {
      const gl = st.goal, sp = st.spot, kp = st.keeper;
      // Goal mouth + flashing Gold Corner Bonus zone
      g.strokeStyle = '#ff8a1f'; g.lineWidth = 5; g.beginPath(); g.moveTo(gl.x, gl.y0); g.lineTo(gl.x, gl.y1); g.stroke();
      const hy = gl.hotTop ? gl.y0 : (gl.y0 + gl.y1) * 0.5, hh = (gl.y1 - gl.y0) * 0.5;
      g.fillStyle = 'rgba(255,210,63,0.22)'; g.strokeStyle = '#ffd23f'; g.lineWidth = 2; g.fillRect(gl.x - 16, hy, 16, hh); g.strokeRect(gl.x - 16, hy, 16, hh);
      // Timing Catch Ring (glows gold the instant the disc is inside!)
      const inRing = !st.disc.fired && Math.hypot(st.disc.x - sp.x, st.disc.y - sp.y) < sp.r + 16;
      g.strokeStyle = inRing ? '#ffd23f' : 'rgba(25,227,255,0.55)'; g.lineWidth = inRing ? 4 : 2.5;
      g.beginPath(); g.arc(sp.x, sp.y, sp.r, 0, 6.283); g.stroke();
      // Aim laser from catch ring toward mouse
      const ax = mouse.x - sp.x, ay = mouse.y - sp.y, al = Math.hypot(ax, ay) || 1;
      g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 2; g.setLineDash([6, 6]);
      g.beginPath(); g.moveTo(sp.x, sp.y); g.lineTo(sp.x + (ax / al) * 260, sp.y + (ay / al) * 260); g.stroke(); g.setLineDash([]);
      // Sliding Keeper
      g.fillStyle = '#0d1936'; g.strokeStyle = kp.flash > 0.1 ? '#fff' : '#ff6a3d'; g.lineWidth = 3.5; g.shadowColor = '#ff6a3d'; g.shadowBlur = 14;
      g.beginPath(); g.arc(kp.x, kp.y, kp.r, 0, 6.283); g.fill(); g.stroke(); g.shadowBlur = 0;
      drawTrail(st.disc.trail, 14);
      drawDisc(st.disc.x, st.disc.y, st.disc.r, st.disc.fired ? '#ffd23f' : '#19e3ff', tSec * 12);
    } else if (st.id === 'keeper') {
      const gl = st.goal, p = st.p;
      g.strokeStyle = '#19e3ff'; g.lineWidth = 6; g.shadowColor = '#19e3ff'; g.shadowBlur = 14;
      g.beginPath(); g.moveTo(gl.x, gl.y0); g.lineTo(gl.x, gl.y1); g.stroke(); g.shadowBlur = 0;
      g.strokeStyle = 'rgba(77,242,156,0.25)'; g.lineWidth = 2; g.setLineDash([6, 6]);
      g.beginPath(); g.arc(gl.x, (gl.y0 + gl.y1) * 0.5, (gl.y1 - gl.y0) * 0.56, -Math.PI / 2, Math.PI / 2); g.stroke(); g.setLineDash([]);
      if (st.shooter.warnT > 0) {
        g.font = '700 16px Rajdhani, system-ui, sans-serif'; g.fillStyle = st.shooter.col; g.textAlign = 'center';
        g.fillText(st.shooter.warn, st.shooter.x - 50, st.shooter.y - 26);
      }
      g.fillStyle = '#ff6a3d'; g.beginPath(); g.arc(st.shooter.x, st.shooter.y, 14, 0, 6.283); g.fill();
      drawTrail(p.trail, 16);
      const col = p.diveT > 0 ? '#ffd23f' : '#4df29c';
      g.fillStyle = '#0d1936'; g.strokeStyle = col; g.lineWidth = 4; g.shadowColor = col; g.shadowBlur = 18;
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill(); g.stroke(); g.shadowBlur = 0;
      if (st.disc) { drawTrail(st.disc.trail, 13); drawDisc(st.disc.x, st.disc.y, st.disc.r, st.disc.kind === 'curve' ? '#ff5cf4' : '#ff8a1f', tSec * 14); }
    }

    for (let i = rings.length - 1; i >= 0; i--) { const rg = rings[i]; rg.r += dt * 290; rg.a -= dt * 2.3; if (rg.a <= 0) { rings.splice(i, 1); continue; } g.strokeStyle = rg.col; g.globalAlpha = rg.a * 0.7; g.lineWidth = 2.5; g.beginPath(); g.arc(rg.x, rg.y, rg.r, 0, 6.283); g.stroke(); }
    g.globalAlpha = 1;
    for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i]; s.life -= dt; if (s.life <= 0) { sparks.splice(i, 1); continue; } s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.93; s.vy *= 0.93; g.fillStyle = s.col; g.globalAlpha = s.life / s.max; g.beginPath(); g.arc(s.x, s.y, 2.5, 0, 6.283); g.fill(); }
    g.globalAlpha = 1;
    for (let i = pops.length - 1; i >= 0; i--) {
      const p = pops[i]; p.life -= dt; if (p.life <= 0) { pops.splice(i, 1); continue; } p.y -= dt * 32;
      const px = Math.max(pad.x + 120, Math.min(pad.x + pad.w - 120, p.x)), py = Math.max(pad.y + 34, p.y);
      g.save(); g.globalAlpha = Math.min(1, p.life / (p.max * 0.4)); g.font = `700 ${p.big ? 24 : 15}px Rajdhani, system-ui, sans-serif`; g.textAlign = 'center'; g.fillStyle = p.col; g.shadowColor = p.col; g.shadowBlur = 10; g.fillText(p.text, px, py); g.restore();
    }
    g.restore();
  }

  function fitCanvas() {
    bdpr = Math.min(devicePixelRatio || 1, 2); bw = innerWidth; bh = innerHeight;
    cv.width = bw * bdpr; cv.height = bh * bdpr;
    const hr = hudBar.getBoundingClientRect(), topBase = Math.max(66, Math.ceil((hr.bottom || 58) + 8));
    cardEl.style.top = `${topBase}px`;
    const topY = topBase + (activeGame === 'golf' ? 34 : 0) + 6, mX = Math.max(18, Math.min(54, bw * 0.04));
    pad = { x: mX, y: topY, w: Math.max(280, bw - mX * 2), h: Math.max(220, bh - topY - 46) };
    if (st && (st.id === 'golf' || st.id === 'drones' || st.id === 'onetimer' || st.id === 'keeper')) initGame(activeGame);
  }

  // ---- Input handlers for Play canvas
  cv.addEventListener('pointerdown', (e) => {
    if (!st || st.done) return;
    sfx.unlock();
    const px = e.clientX, py = e.clientY; mouse.x = px; mouse.y = py;
    if (st.id === 'golf' || st.id === 'drones') {
      const d = st.disc;
      if (d.state === 'fly') {
        const caught = Math.hypot(px - d.x, py - d.y) < d.r * 3.8;
        d.state = 'recall'; d.vx = d.vy = d.spin = 0;
        if (st.id === 'golf') st.tries++; else if (!caught) st.combo = 0;
        if (caught) { sfx.catch(); burst(d.x, d.y, '#19e3ff', 14, 70); pop(d.x, d.y - 22, 'SNATCH!', '#19e3ff'); }
        syncPlayHud(); return;
      }
      if (d.state === 'recall' || d.state === 'return') { const tee = st.id === 'golf' ? st.hole.tee : st.tee; d.x = tee.x; d.y = tee.y; d.state = 'tee'; }
      st.drag = { on: true, pid: e.pointerId, sx: px, sy: py, x: px, y: py }; d.state = 'aim';
      try { cv.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    } else if (st.id === 'onetimer' && st.phase === 'feed' && !st.disc.fired) {
      const d = st.disc, dist = Math.hypot(d.x - st.spot.x, d.y - st.spot.y);
      if (dist <= st.spot.r + 36) {
        const perfect = dist <= st.spot.r + 6;
        if (perfect) st.perfects++;
        const ax = px - d.x, ay = py - d.y, al = Math.hypot(ax, ay) || 1;
        // Escalating chain speed: every consecutive chain adds velocity!
        const sp = (perfect ? 1020 : 800) + Math.min(5, st.streak) * 115;
        d.vx = (ax / al) * sp; d.vy = (ay / al) * sp; d.fired = true; d.perfect = perfect;
        sfx.launch(1, perfect); burst(d.x, d.y, st.streak >= 2 ? '#ff8a1f' : perfect ? '#ffd23f' : '#19e3ff', 18, 95);
        if (perfect) pop(d.x, d.y - 24, st.streak >= 2 ? `🔥 CHAIN x${st.streak + 1} ROCKET!` : '⚡ PERFECT CHAIN!', st.streak >= 2 ? '#ff9d2e' : '#ffd23f');
      } else {
        st.streak = 0; sfx.hit(); pop(st.spot.x, st.spot.y - 24, 'TOO EARLY!', '#ff8a5c');
      }
    }
  });
  cv.addEventListener('pointermove', (e) => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (st && st.drag && st.drag.on && e.pointerId === st.drag.pid) { st.drag.x = e.clientX; st.drag.y = e.clientY; }
  });
  const endDrag = (e) => {
    if (!st || !st.drag || !st.drag.on || (e && e.pointerId !== st.drag.pid)) return;
    st.drag.on = false;
    const px = st.drag.sx - st.drag.x, py = st.drag.sy - st.drag.y, pl = Math.hypot(px, py);
    if (pl < 14) { st.disc.state = 'tee'; return; }
    const pw = Math.min(1, pl / 210), sp = 520 + pw * 1080;
    st.disc.vx = (px / pl) * sp; st.disc.vy = (py / pl) * sp;
    st.disc.spin = Math.abs(dialSpin) >= 0.08 ? dialSpin : 0;
    st.curved = Math.abs(st.disc.spin) >= 0.25; st.banks = 0; st.slowT = 0; st.disc.state = 'fly'; st.disc.trail.length = 0;
    sfx.launch(pw, st.curved); burst(st.disc.x, st.disc.y, st.curved ? '#ff5cf4' : '#19e3ff', 14, 70);
  };
  cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
  el.addEventListener('wheel', (e) => { if (visible && activeGame && (activeGame === 'golf' || activeGame === 'drones')) { e.preventDefault(); setSpin(dialSpin + Math.sign(e.deltaY) * 0.1); } }, { passive: false });

  addEventListener('keydown', (e) => {
    if (!visible || !activeGame) return;
    const k = e.key.toLowerCase(); keys.add(k);
    if (k === 'escape') { leavePlay(); return; }
    if ((k === 'q' || k === 'e') && (activeGame === 'golf' || activeGame === 'drones')) {
      e.preventDefault(); setSpin(dialSpin + (k === 'q' ? -0.1 : 0.1)); return;
    }
    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault(); sfx.unlock();
      if (st.id === 'golf' || st.id === 'drones') {
        if (st.disc.state === 'fly') { st.disc.state = 'recall'; st.disc.vx = st.disc.vy = st.disc.spin = 0; if (st.id === 'golf') st.tries++; else st.combo = 0; syncPlayHud(); }
      } else if (st.id === 'juke' && st.p.jukeCd <= 0) {
        let ix = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
        let iy = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
        if (!ix && !iy) { ix = st.p.vx; iy = st.p.vy; }
        const l = Math.hypot(ix, iy) || 1;
        st.p.vx = (ix / l) * 680; st.p.vy = (iy / l) * 680; st.p.jukeT = 0.22; st.p.jukeCd = 1.65;
        sfx.juke(); burst(st.p.x, st.p.y, '#ffd23f', 12, 65);
      } else if (st.id === 'keeper' && st.p.diveCd <= 0) {
        let ix = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
        let iy = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
        if (!ix && !iy && st.disc) { ix = st.disc.x - st.p.x; iy = st.disc.y - st.p.y; }
        const l = Math.hypot(ix, iy) || 1;
        st.p.vx = (ix / l) * 640; st.p.vy = (iy / l) * 640; st.p.diveT = 0.24; st.p.diveCd = 1.1;
        sfx.juke(); burst(st.p.x, st.p.y, '#4df29c', 12, 65);
      }
    }
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  addEventListener('resize', () => { if (visible && activeGame) fitCanvas(); });

  // Procedural Pace Ghost trajectories so racing NOVA / KAI / APEX works live on-court even solo!
  function buildPaceGhost(gameId, row) {
    const spd = row.name.includes('APEX') ? 1.25 : row.name.includes('KAI') ? 1.0 : 0.78;
    const pts = [];
    for (let i = 0; i <= 60; i++) {
      const t = i * 0.14, u = (t * 0.48 * spd) % 1;
      let x = 0.5, y = 0.5, dx = 0.5, dy = 0.5;
      if (gameId === 'golf' || gameId === 'drones') {
        x = 0.13; y = 0.52;
        const inv = 1 - u;
        dx = inv * inv * 0.13 + 2 * inv * u * 0.52 + u * u * 0.87;
        dy = inv * inv * 0.52 + 2 * inv * u * 0.12 + u * u * 0.52;
      } else if (gameId === 'juke') {
        x = 0.5 + Math.cos(t * 1.45 * spd) * 0.3;
        y = 0.5 + Math.sin(t * 2.1 * spd) * 0.28;
        dx = x + 0.02; dy = y - 0.02;
      } else if (gameId === 'onetimer') {
        x = 0.44; y = 0.5 + Math.sin(t * 1.2 * spd) * 0.16;
        dx = 0.44 + u * 0.45; dy = y - Math.sin(u * Math.PI) * 0.14;
      } else if (gameId === 'keeper') {
        x = 0.19; y = 0.5 + Math.sin(t * 2.4 * spd) * 0.24;
        dx = x; dy = y;
      }
      pts.push([+t.toFixed(2), +x.toFixed(3), +y.toFixed(3), +dx.toFixed(3), +dy.toFixed(3)]);
    }
    return { name: row.name, score: row.score, color: row.color || '#ffd23f', ghost: pts };
  }

  // ---- Navigation & Click Handling
  async function launchGame(id, raceFriendName = '') {
    activeGame = id; replayGhost = null;
    hubEl.hidden = true; playEl.hidden = false;
    cancelAnimationFrame(hubRaf);
    fitCanvas();
    initGame(id);
    net.join(id, playerName, myColor, 0);
    const list = boardFor(id);
    if (raceFriendName) {
      const fetched = await net.fetchGhost(id, raceFriendName);
      if (fetched && fetched.ghost) replayGhost = fetched;
      else {
        const row = list.find((r) => r.name === raceFriendName);
        if (row) replayGhost = buildPaceGhost(id, row);
      }
    } else if (list.length) {
      // Auto-select the nearest pace-setter ghost so you always have a live ghost rival on court even solo!
      const pace = list.filter((r) => r.bot).sort((a, b) => a.score - b.score)[0] || list[0];
      if (pace) replayGhost = buildPaceGhost(id, pace);
    }
    updateGhostCount();
    lastT = performance.now();
    cancelAnimationFrame(playRaf);
    playRaf = requestAnimationFrame(renderPlay);
  }

  function leavePlay() {
    cancelAnimationFrame(playRaf);
    net.leave();
    activeGame = null; st = null; replayGhost = null;
    playEl.hidden = true; hubEl.hidden = false;
    renderHub(); startHubAnim();
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    sfx.unlock();
    if (b.dataset.sel) { selectedId = b.dataset.sel; demoRunning = false; cancelAnimationFrame(hubRaf); renderHub(); return; }
    if (b.dataset.gid) { launchGame(b.dataset.gid); return; }
    if (b.dataset.raceGame) { launchGame(b.dataset.raceGame, b.dataset.raceName || ''); return; }
    if (b.dataset.spin !== undefined) { const v = Number(b.dataset.spin); setSpin(v === 0 ? 0 : dialSpin + v * 0.2); return; }
    const a = b.dataset.a;
    if (a === 'close') { close(); }
    else if (a === 'demo') { demoRunning = !demoRunning; renderHub(); if (demoRunning) startHubAnim(); else cancelAnimationFrame(hubRaf); }
    else if (a === 'hub') { leavePlay(); }
    else if (a === 'retry' && activeGame) { initGame(activeGame); }
    else if (a === 'ghosts' || a === 'ghostToggle') { ghostsOn = !ghostsOn; updateGhostCount(); }
    else if (a === 'invite') {
      fetch('/api/lan').then((r) => r.ok ? r.json() : null).then((d) => {
        const ip = d && d.ips && d.ips[0] ? d.ips[0] : location.hostname;
        const port = d && d.port ? d.port : location.port;
        const url = `http://${ip}${port ? ':' + port : ''}/game/?view=3d`;
        navigator.clipboard?.writeText(url).catch(() => {});
        if (inviteBtn) { const old = inviteBtn.textContent; inviteBtn.textContent = `COPIED: ${ip}:${port || 80}`; inviteBtn.classList.add('on'); setTimeout(() => { inviteBtn.textContent = old; inviteBtn.classList.remove('on'); }, 2600); }
      }).catch(() => {});
    }
  });

  function open(directGame = null) {
    visible = true; el.hidden = false;
    if (directGame && GAMES.some((x) => x.id === directGame)) { launchGame(directGame); }
    else { activeGame = null; playEl.hidden = true; hubEl.hidden = false; renderHub(); startHubAnim(); }
  }
  function close() {
    if (activeGame) leavePlay();
    visible = false; el.hidden = true;
    cancelAnimationFrame(hubRaf); cancelAnimationFrame(playRaf);
    if (onClose) onClose();
  }

  return { open, close, get isOpen() { return visible; }, get liveCount() { return Object.values(net.counts || {}).reduce((a, b) => a + b, 0); } };
}
