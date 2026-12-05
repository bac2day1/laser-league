// Authoritative localhost game server: static files + WebSocket rooms, 60 Hz simulation, binary snapshots.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Game, PHASE, TICK } from '../shared/sim.js';
import { createBot, botLoadout } from '../shared/bots.js';
import { sanitizeLook } from '../shared/looks.js';
import { MODES } from '../shared/modes.js';
import { MAPS, mapById } from '../shared/maps.js';
import { encodeSnapshot, patchAck, decodeInput, MSG_INPUT } from '../shared/protocol.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const KAYKIT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets_src', 'kaykit', 'The Complete KayKit Collection v8');
const PORT = Number(process.env.PORT || 8080);
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.map': 'application/json',
  '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.jpeg': 'image/jpeg',
};

const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p.startsWith('/kaykit-assets/')) {
    const file = path.resolve(KAYKIT_ROOT, p.slice('/kaykit-assets/'.length));
    const relative = path.relative(KAYKIT_ROOT, file);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) { res.writeHead(403); return res.end(); }
    if (!['.gltf', '.glb', '.bin', '.png', '.jpg', '.jpeg', '.webp'].includes(path.extname(file).toLowerCase())) { res.writeHead(403); return res.end(); }
    return fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'public, max-age=3600' });
      res.end(data);
    });
  }
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, perMessageDeflate: false, maxPayload: 4096 });
const rooms = new Map();
const DEFAULT_CFG = { mapId: 'core', size: 4, tier: 2, winRounds: 3 };

const sanitizeCfg = (c = {}) => {
  const mode = MODES.some((m) => m.key === c.mode) ? c.mode : 'classic';
  const disc = MODES.find((m) => m.key === mode).disc;
  const ok = MAPS.some((m) => m.id === c.mapId && (m.kind === 'disc') === !!disc);
  return {
  mapId: ok ? c.mapId : disc ? 'disc1' : 'core',
  size: Math.max(1, Math.min(4, c.size | 0 || 4)),
  tier: Math.max(0, Math.min(3, c.tier == null ? 2 : c.tier | 0)),
  winRounds: [1, 3, 5].includes(c.winRounds | 0) ? c.winRounds | 0 : 3,
  mode,
  };
};
const sanitizeLoadout = (l = {}) => ({ cls: Math.max(0, Math.min(6, l.cls | 0)), ...sanitizeLook(l) });

const code = () => {
  let c;
  do c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('');
  while (rooms.has(c));
  return c;
};

class Room {
  constructor(cfg) {
    this.code = code(); this.cfg = cfg; this.members = new Set(); this.host = null; this.game = null; this.playing = false;
  }

  lobbyMsg() {
    return JSON.stringify({
      t: 'lobby', code: this.code, cfg: this.cfg, playing: this.playing,
      members: [...this.members].map((m) => ({ id: m.uid, name: m.name, team: m.team, host: m === this.host, cls: m.loadout.cls, skin: m.loadout.skin })),
    });
  }

  broadcast(msg) { for (const m of this.members) if (m.ws.readyState === 1) m.ws.send(msg); }
  sendLobby() { this.broadcast(this.lobbyMsg()); }

  add(m) {
    m.room = this; this.members.add(m);
    if (!this.host) this.host = m;
    const counts = [0, 0];
    for (const o of this.members) if (o !== m) counts[o.team]++;
    m.team = counts[0] <= counts[1] ? 0 : 1;
    this.sendLobby();
    if (this.playing) m.ws.send(this.matchMsg(-1));
  }

  remove(m) {
    this.members.delete(m);
    if (this.playing && m.pid >= 0) {
      const p = this.game.players[m.pid];
      if (p) { p.bot = createBot(this.cfg.tier, this.cfg.mode); p.human = false; p.name += ' (bot)'; }
    }
    if (this.host === m) this.host = [...this.members][0] || null;
    if (this.members.size === 0) { rooms.delete(this.code); return; }
    this.sendLobby();
  }

  matchMsg(you) {
    return JSON.stringify({
      t: 'match', you, map: this.cfg.mapId, winRounds: this.game.winRounds, mode: this.cfg.mode,
      players: this.game.players.map((p) => ({ id: p.id, team: p.team, name: p.name, bot: !!p.bot, tier: p.bot ? p.bot.tierIndex : -1, cls: p.cls, skin: p.skin })),
    });
  }

  start() {
    const humans = [[], []];
    for (const m of this.members) humans[m.team].push(m);
    const infos = [];
    for (let team = 0; team < 2; team++) {
      const size = Math.max(this.cfg.size, humans[team].length);
      for (let i = 0; i < size; i++) {
        const h = humans[team][i];
        infos.push({ team, name: h ? h.name : 'BOT ' + 'ABCDEFGH'[infos.length], bot: h ? null : createBot(this.cfg.tier, this.cfg.mode), human: h, ...(h ? h.loadout : botLoadout()) });
      }
    }
    // Interleave so teams alternate in id order.
    infos.sort((a, b) => a.team - b.team);
    this.game = new Game({ mapId: this.cfg.mapId, seed: (Math.random() * 1e9) | 0, winRounds: this.cfg.winRounds, mode: this.cfg.mode });
    this.game.setupMatch(infos);
    for (const m of this.members) m.pid = -1;
    infos.forEach((info, i) => { if (info.human) info.human.pid = i; });
    this.playing = true;
    for (const m of this.members) m.ws.send(this.matchMsg(m.pid));
    this.sendLobby();
  }

  tick() {
    const g = this.game;
    g.step();
    const snap = encodeSnapshot(g, 0);
    for (const m of this.members) {
      if (m.ws.readyState !== 1) continue;
      const out = Buffer.from(snap);
      if (m.pid >= 0) patchAck(out, g.players[m.pid].ackSeq);
      m.ws.send(out, { binary: true });
    }
    if (g.phase === PHASE.LOBBY) { this.playing = false; this.sendLobby(); }
  }
}

wss.on('connection', (ws, req) => {
  ws.binaryType = 'nodebuffer';
  const m = { ws, name: 'Player', team: 0, pid: -1, room: null, loadout: { cls: 0, skin: 0 }, uid: Math.random().toString(36).slice(2, 8) };
  ws.send(JSON.stringify({ t: 'hello', id: m.uid }));
  ws.on('message', (data, isBinary) => {
    if (isBinary) {
      if (!m.room || !m.room.playing || m.pid < 0 || data.length < 6 || data[0] !== MSG_INPUT) return;
      const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
      const i = decodeInput(v);
      m.room.game.queueInput(m.pid, i.seq, i.ax, i.ay, i.btn, i.aim);
      return;
    }
    let msg;
    try { msg = JSON.parse(data.toString()); } catch { return; }
    if (msg.loadout) m.loadout = sanitizeLoadout(msg.loadout);
    if (typeof msg.name === 'string') m.name = msg.name.replace(/[^\w \-]/g, '').slice(0, 14) || 'Player';
    switch (msg.t) {
      case 'quick': case 'create': {
        if (m.room) m.room.remove(m);
        const r = new Room(sanitizeCfg(msg.cfg || DEFAULT_CFG));
        rooms.set(r.code, r); r.add(m);
        if (msg.t === 'quick') r.start();
        break;
      }
      case 'join': {
        const r = rooms.get(String(msg.code || '').toUpperCase());
        if (!r) return ws.send(JSON.stringify({ t: 'error', msg: 'Room not found' }));
        if (m.room) m.room.remove(m);
        r.add(m);
        break;
      }
      case 'cfg': if (m.room && m.room.host === m && !m.room.playing) { m.room.cfg = sanitizeCfg(msg.cfg); m.room.sendLobby(); } break;
      case 'loadout': if (m.room) m.room.sendLobby(); break;
      case 'team': if (m.room && !m.room.playing) { m.team = msg.team === 1 ? 1 : 0; m.room.sendLobby(); } break;
      case 'start': if (m.room && m.room.host === m && !m.room.playing) m.room.start(); break;
      case 'leave': if (m.room) { m.room.remove(m); m.room = null; } break;
      case 'ping': ws.send(JSON.stringify({ t: 'pong', c: msg.c })); break;
    }
  });
  ws.on('close', () => { if (m.room) m.room.remove(m); });
  ws.on('error', () => {});
});

// Fixed 60 Hz loop. Windows timers only tick every ~15 ms, so active matches busy-wait with setImmediate for
// precise ticks (one core); with nothing running the loop sleeps. LL_SPIN=0 switches to plain timers.
const STEP = 1000 / TICK;
const SPIN = process.env.LL_SPIN !== '0';
let next = performance.now();
function loop() {
  const now = performance.now();
  let active = false;
  for (const r of rooms.values()) if (r.playing) { active = true; break; }
  if (!active) { next = now + STEP; return void setTimeout(loop, 50); }
  let n = 0;
  while (now >= next && n < 4) {
    for (const r of rooms.values()) if (r.playing) r.tick();
    next += STEP; n++;
  }
  if (now > next + 100) next = now;
  const wait = next - performance.now();
  if (SPIN) setImmediate(loop); else setTimeout(loop, Math.max(0, wait));
}
loop();

server.listen(PORT, () => console.log(`Laser League server on http://localhost:${PORT}`));
