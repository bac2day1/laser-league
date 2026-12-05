// Compact binary wire format. Control traffic (lobby, join, start) is JSON; the hot path is binary.
import { PHASE, REVERSE_EVERY, RUSH } from './sim.js';
import { DISC } from './disc.js';

export const MSG_INPUT = 1;
export const MSG_SNAP = 2;

export function encodeInput(seq, ax, ay, btn, aim = 0) {
  const b = new ArrayBuffer(7);
  const v = new DataView(b);
  v.setUint8(0, MSG_INPUT); v.setUint16(1, seq & 0xffff); v.setInt8(3, ax); v.setInt8(4, ay); v.setUint8(5, btn); v.setUint8(6, aim & 255);
  return b;
}

export function decodeInput(v) {
  return { seq: v.getUint16(1), ax: v.getInt8(3), ay: v.getInt8(4), btn: v.getUint8(5), aim: v.byteLength > 6 ? v.getUint8(6) : 0 };
}

const q8 = (x) => Math.max(-32768, Math.min(32767, Math.round(x * 8)));

// Returns a Buffer-ready Uint8Array. `ackOffset` lets the server patch the per-client ack without re-encoding.
export function encodeSnapshot(game, ackSeq = 0) {
  const n = game.players.length;
  const size = 1 + 4 + 4 + 2 + 1 + 2 + 3 + 5 + 1 + n * 21 + 1 + game.emColor.length + 1 + game.nodeS.length + 1 + game.pickups.length * 6 + 1 + game.events.length * 7 + 1 + (game.disc ? 15 : 0);
  const buf = new Uint8Array(size);
  const v = new DataView(buf.buffer);
  let o = 0;
  v.setUint8(o++, MSG_SNAP);
  v.setUint32(o, game.tick); o += 4;
  v.setUint32(o, game.roundTicks); o += 4;
  v.setUint16(o, ackSeq); o += 2;
  v.setUint8(o++, game.phase);
  v.setUint8(o++, game.score[0]); v.setUint8(o++, game.score[1]);
  v.setUint8(o++, game.mutator); v.setUint8(o++, game.fx); v.setUint8(o++, game.disc ? 255 : Math.min(255, Math.round(game.otTicks / 60)));
  v.setUint8(o++, game.fx2); v.setFloat32(o, game.emColor.lag || 0); o += 4;
  v.setUint8(o++, n);
  for (const p of game.players) {
    v.setUint8(o++, p.id);
    v.setInt16(o, q8(p.x)); o += 2;
    v.setInt16(o, q8(p.y)); o += 2;
    v.setInt16(o, Math.round(p.vx * 4)); o += 2;
    v.setInt16(o, Math.round(p.vy * 4)); o += 2;
    v.setUint8(o++, (p.alive ? 1 : 0) | (p.shield ? 2 : 0) | (p.haste > 0 ? 4 : 0) | (p.dashT > 0 ? 8 : 0) | (p.grace > 0 ? 16 : 0) | (p.stun > 0 ? 32 : 0) | (p.ghost > 0 ? 64 : 0) | (p.wrap ? 128 : 0));
    v.setUint8(o++, Math.min(255, Math.round(p.dashCd * 100)));
    v.setUint8(o++, Math.min(255, Math.round(p.dashT * 1000)));
    v.setUint8(o++, Math.min(255, Math.round(p.haste * 40)));
    v.setUint8(o++, Math.round(((p.face + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * 255));
    v.setUint8(o++, Math.min(255, Math.round(p.abCd * 20)));
    v.setUint8(o++, Math.min(255, Math.round(p.stun * 50)));
    v.setUint8(o++, Math.min(255, Math.round((p.charge || 0) / DISC.CHARGE_T * 255)));
    v.setUint8(o++, ((Math.round(((p.aim || 0) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2) * 256)) & 255));
    v.setUint8(o++, Math.min(255, Math.round((p.stCd || 0) * 25)));
    v.setUint8(o++, Math.round(Math.max(0, Math.min(1, p.fuel ?? 1)) * 127) | (p.jetting ? 128 : 0));
    v.setUint8(o++, (p.stWind > 0 ? 1 : 0) | (p.stunImm > 0 ? 2 : 0) | (p.crease ? 4 : 0));
  }
  v.setUint8(o++, game.emColor.length);
  for (const c of game.emColor) v.setUint8(o++, c);
  v.setUint8(o++, game.nodeS.length);
  for (let i = 0; i < game.nodeS.length; i++) v.setUint8(o++, game.nodeS[i]);
  v.setUint8(o++, game.pickups.length);
  for (const k of game.pickups) {
    v.setUint8(o++, k.id); v.setUint8(o++, k.kind);
    v.setInt16(o, q8(k.x)); o += 2; v.setInt16(o, q8(k.y)); o += 2;
  }
  v.setUint8(o++, game.events.length);
  for (const e of game.events) {
    v.setUint8(o++, e.type); v.setUint8(o++, e.a & 255); v.setUint8(o++, e.b & 255);
    v.setInt16(o, q8(e.x)); o += 2; v.setInt16(o, q8(e.y)); o += 2;
  }
  const dd = game.disc;
  v.setUint8(o++, dd ? 1 : 0);
  if (dd) {
    v.setInt16(o, q8(dd.x)); o += 2; v.setInt16(o, q8(dd.y)); o += 2;
    v.setInt16(o, Math.round(dd.vx * 4)); o += 2; v.setInt16(o, Math.round(dd.vy * 4)); o += 2;
    v.setUint8(o++, dd.owner < 0 ? 255 : dd.owner); v.setUint8(o++, Math.min(255, Math.round(dd.hold * 20)));
    // league: team possession clock (tenths of a second), controlling team, clock left (tenths) and golden-goal flag
    v.setUint8(o++, dd.tcTeam < 0 ? 255 : dd.tcTeam); v.setUint8(o++, Math.min(255, Math.round(dd.tcT * 10)));
    v.setUint16(o, game.mode.league ? Math.max(0, Math.round((DISC.LEAGUE_SECONDS - game.leagueTicks / 60) * 10)) : 0); o += 2; v.setUint8(o++, game.golden ? 1 : 0);
  }
  return buf;
}

export const ACK_OFFSET = 9;
export function patchAck(buf, ack) {
  new DataView(buf.buffer, buf.byteOffset, buf.byteLength).setUint16(ACK_OFFSET, ack);
}

export function decodeSnapshot(ab) {
  const v = new DataView(ab);
  let o = 1;
  const s = {};
  s.tick = v.getUint32(o); o += 4;
  s.roundTicks = v.getUint32(o); o += 4;
  s.ack = v.getUint16(o); o += 2;
  s.phase = v.getUint8(o++);
  s.score = [v.getUint8(o++), v.getUint8(o++)];
  s.mut = v.getUint8(o++); s.fx = v.getUint8(o++); s.ot = v.getUint8(o++);
  s.fx2 = v.getUint8(o++); s.lag = v.getFloat32(o); o += 4;
  const n = v.getUint8(o++);
  s.players = [];
  for (let i = 0; i < n; i++) {
    const p = {};
    p.id = v.getUint8(o++);
    p.x = v.getInt16(o) / 8; o += 2;
    p.y = v.getInt16(o) / 8; o += 2;
    p.vx = v.getInt16(o) / 4; o += 2;
    p.vy = v.getInt16(o) / 4; o += 2;
    const f = v.getUint8(o++);
    p.alive = !!(f & 1); p.shield = !!(f & 2); p.haste = (f & 4) ? 1 : 0; p.dashing = !!(f & 8); p.grace = (f & 16) ? 1 : 0; p.stunned = !!(f & 32); p.ghost = !!(f & 64); p.wrapping = !!(f & 128);
    p.dashCd = v.getUint8(o++) / 100;
    p.dashT = v.getUint8(o++) / 1000;
    const h = v.getUint8(o++) / 40;
    if (p.haste) p.haste = Math.max(h, 0.02); else p.haste = 0;
    p.face = (v.getUint8(o++) / 255) * Math.PI * 2;
    p.abCd = v.getUint8(o++) / 20;
    p.stun = v.getUint8(o++) / 50;
    p.charge = v.getUint8(o++) / 255;
    p.aimA = (v.getUint8(o++) / 256) * Math.PI * 2;
    p.stCd = v.getUint8(o++) / 25;
    const fu = v.getUint8(o++); p.fuel = (fu & 127) / 127; p.jetting = !!(fu & 128);
    const df = v.getUint8(o++); p.winding = !!(df & 1); p.immune = !!(df & 2); p.crease = !!(df & 4);
    s.players.push(p);
  }
  const ne = v.getUint8(o++);
  s.em = [];
  for (let i = 0; i < ne; i++) s.em.push(v.getUint8(o++));
  s.em.rev = s.mut === 2 ? REVERSE_EVERY : 0; s.em.spd = s.mut === 3 ? RUSH : 1; // computeBeams reads these
  s.em.lag = s.lag; s.em.frz = s.fx & 16 ? 1 : s.fx & 32 ? 0.5 : 0; s.em.tNow = s.roundTicks / 60; s.em.gap = s.fx & 64 ? 1 : 0;
  const np = v.getUint8(o++);
  s.pads = [];
  for (let i = 0; i < np; i++) { const b = v.getUint8(o++); s.pads.push({ active: !!(b & 128), team: (b >> 6) & 1, prog: (b & 63) / 63 }); }
  const nk = v.getUint8(o++);
  s.pickups = [];
  for (let i = 0; i < nk; i++) {
    const k = { id: v.getUint8(o++), kind: v.getUint8(o++) };
    k.x = v.getInt16(o) / 8; o += 2; k.y = v.getInt16(o) / 8; o += 2;
    s.pickups.push(k);
  }
  const nv = v.getUint8(o++);
  s.events = [];
  for (let i = 0; i < nv; i++) {
    const e = { type: v.getUint8(o++), a: v.getUint8(o++), b: v.getUint8(o++) };
    e.x = v.getInt16(o) / 8; o += 2; e.y = v.getInt16(o) / 8; o += 2;
    s.events.push(e);
  }
  s.disc = null;
  if (v.getUint8(o++)) {
    const d = {};
    d.x = v.getInt16(o) / 8; o += 2; d.y = v.getInt16(o) / 8; o += 2;
    d.vx = v.getInt16(o) / 4; o += 2; d.vy = v.getInt16(o) / 4; o += 2;
    const ow = v.getUint8(o++); d.owner = ow === 255 ? -1 : ow; d.hold = v.getUint8(o++) / 20;
    const tt = v.getUint8(o++); d.tcTeam = tt === 255 ? -1 : tt; d.tc = v.getUint8(o++) / 10;
    d.left = v.getUint16(o) / 10; o += 2; d.golden = v.getUint8(o++) === 1;
    s.disc = d;
  }
  return s;
}

export { PHASE };
