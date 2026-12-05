// Client-side game state: input sampling, local prediction with server reconciliation, remote interpolation.
import { stepPlayer, newPlayerState, PHASE, TICK } from '../shared/sim.js';
import { mapById } from '../shared/maps.js';
import { modeByKey } from '../shared/modes.js';
import { discMove, separateFromOthers } from '../shared/disc.js';
import { JET_CLASS_IDS } from '../shared/classes.js';

const STEP = 1000 / TICK;
const DASH_BUFFER_MS = 100;

export class Input {
  constructor() {
    this.keys = new Set();
    this.disc = false; this.me = null; this.screenToField = null; this.lastAim = 0; this.mouse = { x: 0, y: 0, down: false, right: false, t: -1e9 };
    this.dashHeld = false; this.dashBufUntil = 0;
    addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT') return; this.keys.add(e.code); if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.down = false; this.mouse.right = false; });
    addEventListener('pointermove', (e) => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.t = performance.now(); });
    addEventListener('pointerdown', (e) => { if (e.button === 0 || e.button === 2) { if (e.button === 0) this.mouse.down = true; else this.mouse.right = true; this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.t = performance.now(); } });
    addEventListener('pointerup', (e) => { if (e.button === 0) this.mouse.down = false; else if (e.button === 2) this.mouse.right = false; });
  }

  // Aim angle in radians (sim space): gamepad right stick > mouse (when it moved recently) > last movement direction.
  aimAngle(pad, x, y) {
    const me = this.me;
    if (pad) { const rx = pad.axes[2] || 0, ry = pad.axes[3] || 0; if (Math.hypot(rx, ry) > 0.3) return (this.lastAim = Math.atan2(ry, rx)); }
    if (me && this.screenToField && performance.now() - this.mouse.t < 4000) {
      const f = this.screenToField(this.mouse.x, this.mouse.y);
      if (f) return (this.lastAim = Math.atan2(f.y - me.y, f.x - me.x));
    }
    if (Math.hypot(x, y) > 0.2) this.lastAim = Math.atan2(y, x);
    return this.lastAim;
  }

  read() {
    const k = this.keys;
    let x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let y = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    let btn = k.has('Space') ? 1 : 0;
    if (k.has('KeyE') || k.has('ShiftLeft') || k.has('ShiftRight') || k.has('KeyF')) btn |= 2; // class ability
    if (this.disc && (this.mouse.down || k.has('KeyK') || k.has('Enter'))) btn |= 4; // hold to charge a throw, release to throw
    if (this.disc && (this.mouse.right || k.has('KeyL'))) btn |= 8; // stun
    const pad = navigator.getGamepads ? [...navigator.getGamepads()].find((g) => g && g.connected) : null;
    if (pad) {
      const gx = pad.axes[0] || 0, gy = pad.axes[1] || 0;
      if (Math.hypot(gx, gy) > 0.18) { x = gx; y = gy; }
      if (this.disc) {
        if (pad.buttons[0]?.pressed || pad.buttons[4]?.pressed) btn |= 1;
        if (pad.buttons[2]?.pressed || pad.buttons[1]?.pressed) btn |= 2;
        if (pad.buttons[7]?.pressed || pad.buttons[5]?.pressed) btn |= 4;
        if (pad.buttons[6]?.pressed || pad.buttons[3]?.pressed) btn |= 8;
      } else {
        if (pad.buttons[0]?.pressed || pad.buttons[5]?.pressed || pad.buttons[7]?.pressed) btn |= 1;
        if (pad.buttons[2]?.pressed || pad.buttons[1]?.pressed || pad.buttons[4]?.pressed) btn |= 2;
      }
    }
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    // Dash buffer: a press that lands just before the cooldown ends still fires (the sim triggers on the held bit).
    // Not for jetpack classes in Disc Arena, where the same button is a hold-to-hover control.
    const nowT = performance.now(), jet = this.disc && JET_CLASS_IDS.has(this.me?.cls);
    if (btn & 1) { if (!this.dashHeld) this.dashBufUntil = nowT + DASH_BUFFER_MS; this.dashHeld = true; } else this.dashHeld = false;
    if (!jet && !(btn & 1) && nowT < this.dashBufUntil) btn |= 1;
    const aim = this.aimAngle(pad, x, y);
    return { ax: Math.round(x * 127), ay: Math.round(y * 127), btn, aim: Math.round((((aim % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * 256) & 255 };
  }
}
export class GameClient {
  constructor(transport, input) {
    this.t = transport; this.input = input;
    this.reset();
  }

  reset() {
    this.you = -1; this.meta = []; this.map = null; this.snaps = []; this.pending = []; this.seq = 0;
    this.me = null; this.err = { x: 0, y: 0 }; this.acc = 0; this.last = performance.now();
    this.phase = PHASE.LOBBY; this.score = [0, 0]; this.round = 1; this.events = []; this.prev = { x: 0, y: 0 };
    this.latest = null; this.winRounds = 3;
  }

  onMatch(m) {
    this.reset();
    this.you = m.you; this.meta = m.players; this.map = mapById(m.map); this.winRounds = m.winRounds;
    this.input.disc = !!modeByKey(m.mode).disc; this.input.screenToField = this.screenToField || null;
    this.me = newPlayerState(m.you, m.you >= 0 ? m.players[m.you].team : 0);
    if (m.you >= 0) { this.me.cls = m.players[m.you].cls | 0; this.me.skin = m.players[m.you].skin | 0; }
    this.mode = m.mode || 'classic';
    this.initialized = false;
  }

  onSnap(s) {
    s.recv = performance.now();
    this.snaps.push(s); if (this.snaps.length > 12) this.snaps.shift();
    this.latest = s; this.phase = s.phase; this.score = s.score;
    for (const e of s.events) this.events.push(e);
    const mine = this.you >= 0 ? s.players[this.you] : null;
    if (!mine || !this.me) return;
    const me = this.me;
    const ox = me.x + this.err.x, oy = me.y + this.err.y;
    me.x = mine.x; me.y = mine.y; me.vx = mine.vx; me.vy = mine.vy; me.alive = mine.alive;
    me.dashT = mine.dashT; me.dashCd = mine.dashCd; me.haste = mine.haste; me.face = mine.face; me.shield = mine.shield;
    me.stun = mine.stun; me.abCd = mine.abCd; me.fuel = mine.fuel; me.jetting = mine.jetting; me.jetLock = mine.fuel < 0.25 && !mine.jetting; me.crease = mine.crease; me.stWind = mine.winding ? 0.1 : 0; me.ghost = mine.ghost ? 1 : 0; me.wrap = !!mine.wrapping;
    this.input.me = me; me.sm = s.mut === 3 ? 1.25 : (s.disc && s.disc.owner === this.you ? 0.92 : 1);
    this.pending = this.pending.filter((p) => { const d = (p.seq - s.ack) & 0xffff; return d > 0 && d < 0x8000; });
    if (me.alive && s.phase !== PHASE.COUNT && s.phase !== PHASE.LOBBY) for (const p of this.pending) this.stepMe(me, p.ax, p.ay, p.btn, s.disc && s.disc.owner === this.you);
    if (!this.initialized) { this.initialized = true; this.err.x = this.err.y = 0; this.prev.x = me.x; this.prev.y = me.y; }
    else {
      const ex = ox - me.x, ey = oy - me.y;
      if (Math.hypot(ex, ey) > 80) { this.err.x = this.err.y = 0; } else { this.err.x = ex; this.err.y = ey; }
    }
  }

  update(now) {
    this.t.pump(now);
    const dt = Math.min(now - this.last, 100); this.last = now;
    this.acc += dt;
    while (this.acc >= STEP) { this.acc -= STEP; this.inputStep(); }
    // Prediction error fades by elapsed time, so 30, 60 and 144 fps screens correct at the same speed.
    const d = Math.pow(0.82, dt / STEP);
    this.err.x *= d; this.err.y *= d;
  }

  inputStep() {
    if (this.you < 0 || !this.latest) return;
    this.input.me = this.me;
    const { ax, ay, btn, aim } = this.input.read();
    const seq = (this.seq = (this.seq + 1) & 0xffff);
    this.t.sendInput(seq, ax, ay, btn, aim);
    this.pending.push({ seq, ax, ay, btn });
    if (this.pending.length > 90) this.pending.shift();
    const me = this.me;
    this.prev.x = me.x; this.prev.y = me.y;
    if (me.alive && this.phase !== PHASE.COUNT && this.phase !== PHASE.LOBBY) this.stepMe(me, ax, ay, btn, this.latest.disc && this.latest.disc.owner === this.you);
  }

  stepMe(me, ax, ay, btn, holds) {
    if (!this.input.disc) return stepPlayer(me, ax, ay, btn, this.map);
    const r = discMove(me, ax, ay, btn, this.map, holds);
    if (this.latest) separateFromOthers(me, this.latest.players);
    return r;
  }

  drainEvents() { const e = this.events; this.events = []; return e; }

  // Seconds into the round to draw beams at, aligned with where the predicted local player is simulated.
  beamTime() {
    const s = this.latest;
    if (!s || s.phase === PHASE.COUNT) return 0;
    return (s.roundTicks + Math.min(this.pending.length, 8) + this.acc / STEP) / TICK;
  }

  remote(id, now) {
    const sn = this.snaps;
    if (!sn.length) return null;
    const last = sn[sn.length - 1];
    const target = last.tick + Math.min(2, (now - last.recv) / STEP) - 2;
    let a = null, b = null;
    for (let i = sn.length - 1; i >= 0; i--) { if (sn[i].tick <= target) { a = sn[i]; b = sn[i + 1] || null; break; } }
    const pl = last.players[id];
    if (!a || !b) return { ...pl, ...(a ? a.players[id] : {}), alive: pl.alive, shield: pl.shield, haste: pl.haste, dashing: pl.dashing, grace: pl.grace };
    const f = (target - a.tick) / Math.max(1, b.tick - a.tick);
    const pa = a.players[id], pb = b.players[id];
    return { ...pb, x: pa.x + (pb.x - pa.x) * f, y: pa.y + (pb.y - pa.y) * f, vx: pb.vx, vy: pb.vy, alive: pl.alive };
  }

  selfPos() {
    const me = this.me, f = this.acc / STEP;
    return { x: this.prev.x + (me.x - this.prev.x) * f + this.err.x, y: this.prev.y + (me.y - this.prev.y) * f + this.err.y };
  }
}
