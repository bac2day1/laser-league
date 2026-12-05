// Calm guidance for Disc Arena:
//  * a MINIMAP docked at the left edge (vertically centred): outline, solids, goals, 3-pt arcs, all players, the disc and the camera viewport.
//    Redrawn at ~15 Hz, fixed position, toggle with setMinimap(on) / localStorage 'll_minimap' ('0' = off).
//  * ONE fixed-position disc compass chip: only its arrow rotates (smoothed, shortest arc), distance in 5 m steps (4x/s). It fades out while the
//    disc is comfortably on screen (hide inside the central 70%, show outside 85%, 1 s dwell) and is placed in the first free spot below the
//    scorebar / possession chip, computed from the real DOM rects of the HUD (never over other HUD).
// DiscView calls apply() right after the renderer places the camera, so everything uses the camera the frame is rendered with.
import * as THREE from 'three';
import { K } from './fx3d.js';

const CSS_A = '#39e6ff', CSS_B = '#ff3df0', CSS_N = '#dfe6f5', GOLD = '#ffd24a';
const teamCss = (t) => (t === 0 ? CSS_A : t === 1 ? CSS_B : CSS_N);
const M_PER = 20, DWELL = 1000, CHIP_W = 92, CHIP_H = 30;

const STYLE = `.d3k{position:absolute;left:0;top:0;width:${CHIP_W}px;height:${CHIP_H}px;display:flex;align-items:center;gap:8px;padding:0 10px 0 8px;box-sizing:border-box;border-radius:15px;background:rgba(6,10,24,.72);border:1px solid color-mix(in srgb,var(--c) 55%,transparent);color:#fff;font:700 12px/1 system-ui,Segoe UI,sans-serif;letter-spacing:.03em;opacity:0;transition:opacity .4s ease,border-color .4s ease;text-shadow:0 1px 2px #000;pointer-events:none}
.d3k .ar{width:18px;height:18px;flex:none;color:var(--c);transition:color .4s ease}
.d3k .ar svg{width:18px;height:18px;display:block;fill:currentColor;stroke:rgba(0,0,0,.6);stroke-width:1.4;stroke-linejoin:round}
.d3k .tx{flex:1;text-align:right;font-variant-numeric:tabular-nums}
.d3mm{position:absolute;left:10px;top:50%;border-radius:10px;background:rgba(8,12,26,.5);border:1px solid rgba(190,215,255,.28);box-shadow:0 4px 18px rgba(0,0,0,.28);pointer-events:none}`;

const ARROW = '<svg viewBox="0 0 24 24"><path d="M3 4l19 8-19 8 5-8z"/></svg>';
const TAU = Math.PI * 2;
const wrap = (a) => { a %= TAU; if (a > Math.PI) a -= TAU; if (a < -Math.PI) a += TAU; return a; };
const m5 = (sim) => Math.round(sim / M_PER / 5) * 5;

function damp(x, v, smooth, dt) {
  const om = 2 / smooth, k = om * dt, e = 1 / (1 + k + 0.48 * k * k + 0.235 * k * k * k), t = (v + om * x) * dt;
  return [(x + t) * e, (v - om * t) * e];
}
const stored = () => { try { return localStorage.getItem('ll_minimap') !== '0'; } catch { return true; } };

export class DiscHud {
  constructor(renderer, dv) {
    this.r = renderer; this.dv = dv; this.root = null; this.map = null; this.lastTeam = -1; this.v = new THREE.Vector3(); this.W = 0; this.H = 0;
    this.pending = false; this.q = { cl: null, snap: null, dx: 0, dy: 0 }; this.last = 0; this.p = { x: 0, y: 0, behind: false };
    this.k = { show: false, t0: -1e9, ang: 0, vel: 0, tgt: 0, init: false, txtT: 0, txt: '', col: '', want: false, dist: 0 };
    this.stats = { toggles: [] }; this.log = null; this.mmOn = stored(); this.mm = null; this.mmT = 0; this.layoutT = -1e9; this.rects = []; this.chipPos = { x: -1, y: -1 };
    this.onResize = () => { this.layoutT = -1e9; this.mmStatic = null; };
  }

  setMinimap(on) { this.mmOn = !!on; try { localStorage.setItem('ll_minimap', on ? '1' : '0'); } catch { /* ignore */ } if (this.mm) this.mm.style.display = on && this.map ? 'block' : 'none'; this.layoutT = -1e9; }

  build() {
    const root = this.root = document.createElement('div');
    root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:1;overflow:hidden;display:none';
    const st = document.createElement('style'); st.textContent = STYLE; root.appendChild(st);
    const k = this.chip = document.createElement('div'); k.className = 'd3k'; k.style.setProperty('--c', CSS_N);
    k.innerHTML = `<div class="ar">${ARROW}</div><div class="tx"></div>`; root.appendChild(k); this.chipAr = k.firstChild; this.chipTx = this.chipAr.nextSibling;
    const mm = this.mm = document.createElement('canvas'); mm.className = 'd3mm'; root.appendChild(mm); this.mmx = mm.getContext('2d');
    document.body.appendChild(root);
    window.addEventListener('resize', this.onResize);
  }

  setMap(map) {
    this.map = map; this.pending = false; this.mmStatic = null;
    if (map) {
      if (!this.root) this.build(); this.root.style.display = 'block'; this.mm.style.display = this.mmOn ? 'block' : 'none';
      Object.assign(this.k, { show: false, t0: -1e9, init: false, want: false }); this.chip.style.opacity = 0; this.layoutT = -1e9; this.chipPos.x = -1;
    } else if (this.root) this.root.style.display = 'none';
  }

  queue(cl, snap, dx, dy) { const q = this.q; q.cl = cl; q.snap = snap; q.dx = dx; q.dy = dy; this.pending = true; }

  project(x, y, out) {
    const dv = this.dv, v = this.v.set(dv.wx(x), 0, dv.wz(y)).project(this.r.camera);
    out.behind = v.z > 1; out.x = (v.x * 0.5 + 0.5) * this.W; out.y = (-v.y * 0.5 + 0.5) * this.H;
    return out;
  }

  // ---------------------------------------------------------------- layout: minimap size + avoid rects + compass spot
  layout(now) {
    if (now - this.layoutT < 500) return;
    this.layoutT = now;
    const W = this.W, H = this.H, map = this.map; if (!map) return;
    // minimap: tall panel, at most 14% of the width and 46% of the height
    let mh = Math.min(H * 0.46, W * 0.14 * map.h / map.w, 250), mw = mh * map.w / map.h;
    mw = Math.round(mw + 12); mh = Math.round(mh + 12);
    const mm = this.mm, dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (mm.dataset.s !== `${mw}x${mh}x${dpr}`) { mm.dataset.s = `${mw}x${mh}x${dpr}`; mm.width = Math.round(mw * dpr); mm.height = Math.round(mh * dpr); mm.style.width = mw + 'px'; mm.style.height = mh + 'px'; mm.style.marginTop = -Math.round(mh / 2) + 'px'; this.mmStatic = null; this.mmDpr = dpr; this.mmW = mw; this.mmH = mh; }
    const rects = this.rects; rects.length = 0;
    for (const el of document.querySelectorAll('#hud > *')) {
      if (el === this.root) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || r.width * r.height > W * H * 0.3) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity < 0.05) continue;
      rects.push(r);
    }
    if (this.mmOn) rects.push(mm.getBoundingClientRect());
    const sb = document.getElementById('scorebar'), top = sb ? sb.getBoundingClientRect().bottom : 70;
    const cx = Math.round(W / 2 - CHIP_W / 2); let y = Math.round(top + 6);
    const hit = (yy) => rects.some((r) => r.left < cx + CHIP_W + 4 && r.right > cx - 4 && r.top < yy + CHIP_H + 4 && r.bottom > yy - 4);
    while (y < H * 0.45 && hit(y)) y += 6;
    if (cx !== this.chipPos.x || y !== this.chipPos.y) { this.chipPos.x = cx; this.chipPos.y = y; this.chip.style.transform = `translate(${cx}px,${y}px)`; }
  }

  // ---------------------------------------------------------------- minimap
  mmBuildStatic() {
    const map = this.map, W = this.mmW, H = this.mmH, dpr = this.mmDpr, c = document.createElement('canvas'); c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    const g = c.getContext('2d'); g.scale(dpr, dpr);
    const pad = 6, s = Math.min((W - 2 * pad) / map.w, (H - 2 * pad) / map.h), ox = (W - map.w * s) / 2, oy = (H - map.h * s) / 2;
    this.mmS = s; this.mmOx = ox; this.mmOy = oy;
    const X = (x) => ox + x * s, Y = (y) => oy + y * s;
    const path = () => { g.beginPath(); (map.outline || [[0, 0], [map.w, 0], [map.w, map.h], [0, map.h]]).forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.closePath(); };
    path(); g.fillStyle = 'rgba(210,225,255,0.07)'; g.fill();
    g.save(); path(); g.clip();
    g.fillStyle = 'rgba(255,61,240,0.14)'; g.fillRect(0, 0, W, Y(map.h * 0.3)); g.fillStyle = 'rgba(57,230,255,0.14)'; g.fillRect(0, Y(map.h * 0.7), W, H);
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(0), Y(map.h / 2)); g.lineTo(X(map.w), Y(map.h / 2)); g.stroke();
    // 3-point arcs, faint
    const gl = map.goalLine || 300, bub = map.bubble || 900, cx = map.w / 2;
    g.strokeStyle = 'rgba(235,242,255,0.28)'; g.setLineDash([3, 3]);
    for (const top of [true, false]) { const gy = top ? gl : map.h - gl; g.beginPath(); g.arc(X(cx), Y(gy), bub * s, top ? 0 : Math.PI, top ? Math.PI : TAU, false); g.stroke(); }
    g.setLineDash([]); g.restore();
    path(); g.strokeStyle = 'rgba(200,220,255,0.75)'; g.lineWidth = 1.5; g.lineJoin = 'round'; g.stroke();
    // solids
    const acc = (map.theme && map.theme.accent) || '#4fd8ff';
    for (const so of map.solids || []) {
      if (so.kind === 'bumper') {
        const pillar = Math.abs(so.x1 - so.x2) < 1 && Math.abs(so.y1 - so.y2) < 1;
        g.fillStyle = acc; g.strokeStyle = acc; g.globalAlpha = 0.85;
        if (pillar) { g.beginPath(); g.arc(X(so.x1), Y(so.y1), Math.max(1.8, so.r * s), 0, TAU); g.fill(); }
        else { g.lineWidth = Math.max(2, so.r * 2 * s); g.lineCap = 'round'; g.beginPath(); g.moveTo(X(so.x1), Y(so.y1)); g.lineTo(X(so.x2), Y(so.y2)); g.stroke(); }
        g.globalAlpha = 1;
      } else if (so.kind === 'barrier') {
        g.strokeStyle = 'rgba(180,150,255,0.9)'; g.lineWidth = 1.5; g.setLineDash([2, 2]); g.beginPath(); g.moveTo(X(so.x1), Y(so.y1)); g.lineTo(X(so.x2), Y(so.y2)); g.stroke(); g.setLineDash([]);
      }
    }
    // goals: team coloured mouth ticks
    for (const top of [true, false]) { const gy = top ? gl : map.h - gl, hw = (map.goalW || 320) / 2; g.strokeStyle = top ? CSS_B : CSS_A; g.lineWidth = 3; g.lineCap = 'butt'; g.beginPath(); g.moveTo(X(cx - hw), Y(gy)); g.lineTo(X(cx + hw), Y(gy)); g.stroke(); }
    this.mmStatic = c;
  }

  mmDraw(cl, snap, now) {
    const map = this.map, g = this.mmx, dpr = this.mmDpr, W = this.mmW, H = this.mmH;
    if (!this.mmStatic) this.mmBuildStatic();
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.mm.width, this.mm.height); g.drawImage(this.mmStatic, 0, 0); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const s = this.mmS, ox = this.mmOx, oy = this.mmOy, X = (x) => ox + x * s, Y = (y) => oy + y * s;
    // camera viewport (ground rectangle seen by the camera)
    const cam = this.r.camera, dv = this.dv; g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1; g.beginPath();
    for (let i = 0; i < 4; i++) {
      const nx = i === 0 || i === 3 ? -1 : 1, ny = i < 2 ? -1 : 1, v = this.v.set(nx, ny, 0.5).unproject(cam), px = cam.position.x, py = cam.position.y, pz = cam.position.z;
      let dx = v.x - px, dy = v.y - py, dz = v.z - pz, t = dy < -1e-4 ? -py / dy : 4000 / Math.hypot(dx, dz); t = Math.min(t, 4000 / Math.max(1, Math.hypot(dx, dz)));
      const sx = Math.max(0, Math.min(map.w, (px + dx * t - dv.gx) / K + dv.cx)), sy = Math.max(0, Math.min(map.h, (pz + dz * t - dv.gz) / K + dv.cy));
      i ? g.lineTo(X(sx), Y(sy)) : g.moveTo(X(sx), Y(sy));
    }
    g.closePath(); g.stroke();
    if (!snap) return;
    const you = cl.you, d = snap.disc, pulse = 0.5 + 0.5 * Math.sin(now * 0.004);
    for (let i = 0; i < snap.players.length; i++) {
      const p = snap.players[i], team = cl.meta[i] ? cl.meta[i].team : 0; if (!p.alive) continue;
      let x = p.x, y = p.y; if (i === you && cl.me) { const sp = cl.selfPos(); x = sp.x; y = sp.y; }
      const col = teamCss(team), r = i === you ? 3.6 : 2.7, px = X(x), py = Y(y);
      if (d && d.owner === i) { g.strokeStyle = GOLD; g.lineWidth = 1.5; g.beginPath(); g.arc(px, py, r + 2.6, 0, TAU); g.stroke(); }
      g.beginPath(); g.arc(px, py, r, 0, TAU);
      if (p.stunned || p.stun > 0) { g.strokeStyle = col; g.lineWidth = 1.4; g.stroke(); } else { g.fillStyle = col; g.fill(); }
      if (i === you) { g.strokeStyle = '#fff'; g.lineWidth = 1; g.beginPath(); g.arc(px, py, r + 1.4, 0, TAU); g.stroke(); }
    }
    if (d) {
      const dx = this.q.dx, dy = this.q.dy, px = X(dx), py = Y(dy), held = d.owner >= 0, team = held && cl.meta[d.owner] ? cl.meta[d.owner].team : -1;
      if (!held) { g.strokeStyle = `rgba(255,255,255,${0.25 + 0.3 * pulse})`; g.lineWidth = 1.2; g.beginPath(); g.arc(px, py, 4.5 + 1.6 * pulse, 0, TAU); g.stroke(); }
      else { g.strokeStyle = teamCss(team); g.lineWidth = 1.6; g.beginPath(); g.arc(px, py, 4.6, 0, TAU); g.stroke(); }
      g.fillStyle = '#fff'; g.beginPath(); g.arc(px, py, 2.6, 0, TAU); g.fill();
    }
    void H; void W;
  }

  // ---------------------------------------------------------------- per frame
  apply() {
    this.pending = false;
    if (!this.root || !this.map) return;
    const now = performance.now(), dt = Math.min(0.1, Math.max(0.001, (now - (this.last || now - 16)) / 1000)); this.last = now;
    const { cl, snap, dx, dy } = this.q;
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.r.camera.updateMatrixWorld(true);
    this.layout(now);
    const live = !!(snap && snap.disc);
    if (live) this.update(cl, snap, dx, dy); else this.k.want = false;
    this.compass(live, now, dt);
    if (this.mmOn && now - this.mmT >= 66) { this.mmT = now; this.mmDraw(cl, snap, now); }
    if (this.log && this.log.length < 4000) { const r = this.chip.getBoundingClientRect(); this.log.push([now, this.k.show ? 1 : 0, r.left, r.top, this.k.ang]); }
  }

  update(cl, snap, dx, dy) {
    const map = this.map, you = cl.you, myTeam = you >= 0 && cl.meta[you] ? cl.meta[you].team : 0, d = snap.disc;
    const sp = you >= 0 && cl.me ? cl.selfPos() : { x: map.w / 2, y: map.h / 2 };
    const holdMe = you >= 0 && d.owner === you, owner = d.owner, ht = owner >= 0 && cl.meta[owner] ? cl.meta[owner].team : -1;
    const k = this.k, p = this.project(dx, dy, this.p), ax = Math.abs(p.x - this.W / 2) / this.W, ay = Math.abs(p.y - this.H / 2) / this.H;
    const inside70 = !p.behind && ax < 0.35 && ay < 0.35, outside85 = p.behind || ax > 0.425 || ay > 0.425;
    k.want = !holdMe && (k.show ? !inside70 : outside85);
    const ddx = dx - sp.x, ddy = dy - sp.y, ang = Math.atan2(ddy, ddx);
    if (!k.init) { k.init = true; k.tgt = ang; k.ang = ang; k.vel = 0; }
    else if (Math.abs(wrap(ang - k.tgt)) >= 3 * Math.PI / 180) k.tgt = ang;
    k.col = holdMe ? teamCss(myTeam) : owner >= 0 ? teamCss(ht) : CSS_N;
    k.dist = Math.hypot(ddx, ddy);
  }

  compass(live, now, dt) {
    const k = this.k, chip = this.chip;
    if (!live) k.want = false;
    if (k.want !== k.show && now - k.t0 >= DWELL) { k.show = k.want; k.t0 = now; chip.style.opacity = k.show ? 0.85 : 0; this.stats.toggles.push(now); }
    if (!k.show) return;
    if (k.col !== this.chipCol) { this.chipCol = k.col; chip.style.setProperty('--c', k.col); }
    const [x, v] = damp(wrap(k.ang - k.tgt), k.vel, 0.3, dt); k.ang = k.tgt + x; k.vel = v;
    this.chipAr.style.transform = `rotate(${k.ang.toFixed(3)}rad)`;
    if (now - k.txtT >= 250) { k.txtT = now; const t = `${m5(k.dist || 0)} m`; if (t !== k.txt) { k.txt = t; this.chipTx.textContent = t; } }
  }

  dispose() {
    window.removeEventListener('resize', this.onResize);
    if (this.root) { this.root.remove(); this.root = null; }
    this.pending = false; this.mm = null;
  }
}
