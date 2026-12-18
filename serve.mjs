// Dedicated Vyro Disc League Web + Authoritative Game Server.
//   node serve.mjs                 ->  http://localhost:5177/
// Match physics & AI run on the server independently of each room's network update rate.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createSim } from './game/sim.js';
import { createAuthSystem } from './server/auth.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.LL_DATA_DIR ? path.resolve(process.env.LL_DATA_DIR) : path.join(root, 'data');
if (process.env.LL_DATA_DIR) {
  const rel = path.relative(root, DATA_DIR);
  if (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep)) throw new Error('LL_DATA_DIR must be outside the game checkout.');
}
const ARENA_DATA = JSON.parse(fs.readFileSync(path.join(root, 'game', 'arena.json'), 'utf8'));
let PORT = Number(process.env.PORT || 5177);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.webm': 'audio/webm' };
const SEC_HDRS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' ws: wss: blob: data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
};
const publicPages = new Set([
  'index.html', 'audit-report.html', 'charms-direction.html', 'charms-lighting-lab.html',
  'goal-wrap-pitch.html', 'goals-pitch.html', 'lan-readiness.html', 'pitches.html',
]);
// Case-insensitive allowlist: NEVER serve server sim, runtime score files, dotfiles, or private Hero Foundry assets/manifests
const open = (p) => {
  const l = p.toLowerCase();
  if (l.startsWith('/docs/')) return publicPages.has(l.slice('/docs/'.length));
  if (l.startsWith('/assets/hero-foundry/')) return false;
  if (l === '/game/minigame-scores.json' || l === '/game/sim.js') return false;
  return /^\/(game|assets|client|shared)\//.test(l) || l.startsWith('/node_modules/three/');
};

const isLanClient = (addr) => {
  const ip = String(addr || '').replace(/^::ffff:/, '');
  if (!ip || ip === '127.0.0.1' || ip === '::1') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.')) return true;
  const m = /^172\.(\d+)\./.exec(ip);
  return Boolean(m && Number(m[1]) >= 16 && Number(m[1]) <= 31);
};
const lanIps = () => Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
const json = (res, o, status = 200) => { res.writeHead(status, { ...SEC_HDRS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };

const MUSIC_DIR = path.join(root, 'assets', 'audio', 'music');
const musicList = () => { try { return fs.readdirSync(MUSIC_DIR).filter((f) => /\.(mp3|ogg|m4a|wav|webm)$/i.test(f) && !f.startsWith('.')).sort().map((f) => `/assets/audio/music/${encodeURIComponent(f)}`); } catch { return []; } };

// ---------------------------------------------------------------- mini-games: live LAN ghosts + persistent friend leaderboards (stored in data/, never inside served game/)
const LEGACY_MG_FILE = path.join(root, 'game', 'minigame-scores.json');
const MG_FILE = path.join(DATA_DIR, 'minigame-scores.json');
fs.mkdirSync(DATA_DIR, { recursive: true });
if (!process.env.LL_DATA_DIR && !fs.existsSync(MG_FILE) && fs.existsSync(LEGACY_MG_FILE)) {
  try { fs.copyFileSync(LEGACY_MG_FILE, MG_FILE); fs.unlinkSync(LEGACY_MG_FILE); } catch { /* ignore */ }
} else if (!process.env.LL_DATA_DIR && fs.existsSync(MG_FILE) && fs.existsSync(LEGACY_MG_FILE)) {
  try { fs.unlinkSync(LEGACY_MG_FILE); } catch { /* ignore */ }
}
const MG_IDS = ['golf', 'drones', 'juke', 'onetimer', 'keeper'];
const DEFAULT_BOARDS = () => ({
  golf: [
    { name: 'APEX · GOD', score: 5400, meta: '7/9 🥇', bot: true, color: '#ffd23f' },
    { name: 'KAI · LEGEND', score: 3900, meta: '4/9 🥇', bot: true, color: '#ff8a1f' },
    { name: 'NOVA · PRO', score: 2650, meta: '2/9 🥇', bot: true, color: '#9a7bff' },
  ],
  drones: [
    { name: 'APEX · GOD', score: 6200, meta: '×12', bot: true, color: '#ffd23f' },
    { name: 'KAI · LEGEND', score: 3800, meta: '×8', bot: true, color: '#ff8a1f' },
    { name: 'NOVA · PRO', score: 1950, meta: '×5', bot: true, color: '#9a7bff' },
  ],
  juke: [
    { name: 'APEX · GOD', score: 4800, meta: '65s · 9 JUKE', bot: true, color: '#ffd23f' },
    { name: 'KAI · LEGEND', score: 3100, meta: '44s · 6 JUKE', bot: true, color: '#ff8a1f' },
    { name: 'NOVA · PRO', score: 1750, meta: '26s · 3 JUKE', bot: true, color: '#9a7bff' },
  ],
  onetimer: [
    { name: 'APEX · GOD', score: 5100, meta: '11 GOALS', bot: true, color: '#ffd23f' },
    { name: 'KAI · LEGEND', score: 3400, meta: '8 GOALS', bot: true, color: '#ff8a1f' },
    { name: 'NOVA · PRO', score: 1900, meta: '5 GOALS', bot: true, color: '#9a7bff' },
  ],
  keeper: [
    { name: 'APEX · GOD', score: 4950, meta: '16 SAVES', bot: true, color: '#ffd23f' },
    { name: 'KAI · LEGEND', score: 3200, meta: '11 SAVES', bot: true, color: '#ff8a1f' },
    { name: 'NOVA · PRO', score: 1800, meta: '7 SAVES', bot: true, color: '#9a7bff' },
  ],
});
let mgBoards = DEFAULT_BOARDS();
try {
  if (fs.existsSync(MG_FILE)) {
    const parsed = JSON.parse(fs.readFileSync(MG_FILE, 'utf8'));
    for (const id of MG_IDS) if (Array.isArray(parsed[id])) mgBoards[id] = parsed[id].slice(0, 20);
  }
} catch { /* start from defaults */ }
let mgSaveT = null, mgWriting = false, mgDirty = false;
async function flushMgBoards() {
  if (mgWriting) { mgDirty = true; return; }
  mgWriting = true;
  try {
    do {
      mgDirty = false;
      const tmp = `${MG_FILE}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
      await fs.promises.writeFile(tmp, JSON.stringify(mgBoards));
      await fs.promises.rename(tmp, MG_FILE);
    } while (mgDirty);
  } catch { /* ignore transient write errors */ } finally {
    mgWriting = false;
  }
}
const saveMgBoards = () => {
  if (mgSaveT) return;
  mgSaveT = setTimeout(() => { mgSaveT = null; flushMgBoards(); }, 400);
};
const mgRooms = new Map(MG_IDS.map((id) => [id, new Map()])); // gameId -> Map(gid -> { ws, gid })
let nextGid = 1;
const mgCounts = () => { const c = {}; for (const id of MG_IDS) c[id] = mgRooms.get(id).size; return c; };
const mgBoardPublic = (id) => (mgBoards[id] || []).map(({ ghost, memberId, ...rest }) => rest);
const mgAllBoards = () => { const o = {}; for (const id of MG_IDS) o[id] = mgBoardPublic(id); return o; };
function broadcastMgCounts() {
  const raw = JSON.stringify({ t: 'mgCounts', counts: mgCounts() });
  for (const client of wss.clients) if (client.readyState === 1 && client.mgWatch) client.send(raw);
}
function mgLeave(ws) {
  const g = ws.mg; if (!g) return; ws.mg = null;
  const rm = mgRooms.get(g.game);
  if (rm && rm.delete(g.gid)) { broadcastMgCounts(); scheduleIdleUpdate?.(); }
}

// ---------------------------------------------------------------- rooms
const rooms = new Map(); // code -> { rid, code, name, hostName, hostMemberId, locked, host, peers: Map(id -> ws), spectators: Map(id -> ws), max, listed, nid, cfg, roster, createdAt }
const roomsByRid = new Map();
const MAX_ROOMS = 40, MAX_PEERS = 7, MAX_SPEC = 2; // a host plus seven makes eight people; up to 2 spectators
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => {
  for (let i = 0; i < 200; i++) {
    const b = crypto.randomBytes(4);
    let c = '';
    for (let j = 0; j < 4; j++) c += LETTERS[b[j] % LETTERS.length];
    if (!rooms.has(c)) return c;
  }
  return null;
};
const newRid = () => 'r' + crypto.randomBytes(5).toString('hex');
const joinFails = new Map(); // ip -> number[] timestamps
const checkJoinRate = (ip) => {
  const now = Date.now(), list = (joinFails.get(ip) || []).filter((t) => now - t < 60000);
  if (list.length) joinFails.set(ip, list); else joinFails.delete(ip);
  return list.length < 8;
};
const recordJoinFail = (ip) => {
  const now = Date.now();
  if (joinFails.size > 1000 && !joinFails.has(ip)) { const first = joinFails.keys().next().value; if (first !== undefined) joinFails.delete(first); }
  const list = (joinFails.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); joinFails.set(ip, list);
};
const clean = (s, n) => typeof s === 'string' ? s.replace(/[^\w .\-!?]/g, '').slice(0, n) : '';
const numberOf = (v) => typeof v === 'number' || typeof v === 'string' ? Number(v) : NaN;
const send = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
const humanCountOf = (r) => (r.host ? 1 : 0) + r.peers.size;
const publicRooms = () => [...rooms.values()].filter((r) => r.listed).map((r) => {
  const players = humanCountOf(r), spectators = r.spectators.size;
  return {
    rid: r.rid,
    name: r.name,
    hostName: r.hostName || 'HOST',
    players,
    max: r.max,
    spectators,
    maxSpectators: MAX_SPEC,
    state: r.sim ? 'IN MATCH' : 'LOBBY',
    locked: Boolean(r.locked),
    canJoin: players < r.max || (Boolean(r.sim) && spectators < MAX_SPEC),
    cfg: r.cfg || sanitizeCfg(),
    createdAt: r.createdAt || Date.now(),
  };
});

function stopRoomMatch(r) {
  if (!r) return;
  if (r.loop) { clearInterval(r.loop); r.loop = null; }
  r.sim = null;
  r.roster = null;
}
const MAX_SNAP_BUF = 65536; // drop volatile snapshot frames on slow sockets so lag never spirals into seconds
function broadcastAll(r, raw) {
  if (r.host && r.host.readyState === 1) r.host.send(raw);
  for (const p of r.peers.values()) if (p.readyState === 1) p.send(raw);
  for (const s of r.spectators.values()) if (s.readyState === 1) s.send(raw);
}
function broadcastSnap(r, raw) {
  if (r.host && r.host.readyState === 1 && r.host.bufferedAmount < MAX_SNAP_BUF) r.host.send(raw);
  for (const p of r.peers.values()) if (p.readyState === 1 && p.bufferedAmount < MAX_SNAP_BUF) p.send(raw);
  for (const s of r.spectators.values()) if (s.readyState === 1 && s.bufferedAmount < MAX_SNAP_BUF) s.send(raw);
}
const TICK_HZ = Math.min(120, Math.max(30, Number(process.env.TICK_HZ) || 120));
const SNAP_HZ = Math.min(TICK_HZ, Math.max(30, Number(process.env.SNAP_HZ) || 60));
const VALID_MAPS = new Set(['classic', 'colosseum', 'ricochet', 'hyperlane', 'horizon', 'pinball']);
const sanitizeRoster = (raw, room, teamSize) => {
  if (!Array.isArray(raw) || raw.length !== teamSize * 2) return null;
  const seats = new Set(), remaining = new Set([room.host.pid, ...room.peers.keys()]);
  const out = [];
  for (const r of raw) {
    if (!r || (r.team !== 'A' && r.team !== 'B') || !Number.isInteger(r.slot) || r.slot < 0 || r.slot >= teamSize) return null;
    const { team, slot, pid = null } = r, seat = team + slot;
    if (seats.has(seat) || (pid !== null && !remaining.delete(pid))) return null;
    seats.add(seat);
    const pick = cleanJoinPick(r, (pid === room.host.pid ? room.host : room.peers.get(pid))?.authUser?.name);
    out.push({ team, slot, pid, ...pick, name: pid === null ? null : pick.name });
  }
  return remaining.size ? null : out;
};
const sanitizeCfg = (raw = {}) => ({
  network: raw.network === 'lan' ? 'lan' : 'web',
  map: VALID_MAPS.has(raw.map) ? raw.map : 'classic',
  matchMode: raw.matchMode === 'time' ? 'time' : 'score',
  target: [5, 10, 15, 20, 30].includes(numberOf(raw.target)) ? Number(raw.target) : 10,
  timeSec: [120, 180, 300, 480].includes(numberOf(raw.timeSec)) ? Number(raw.timeSec) : 180,
  teamSize: Math.max(1, Math.min(4, numberOf(raw.teamSize) | 0 || 4)),
  skill: [-0.35, 0, 0.5, 1, 2].includes(numberOf(raw.skill)) ? Number(raw.skill) : 0,
});
function startRoomMatch(r, rawRoster, rawCfg) {
  const cfg = sanitizeCfg({ ...r.cfg, ...rawCfg });
  const roster = sanitizeRoster(rawRoster, r, cfg.teamSize);
  if (!roster) { send(r.host, { t: 'err', msg: 'Seats changed. Check both teams and start again.' }); return; }
  r.cfg = cfg;
  stopRoomMatch(r);
  r.roster = roster;
  const sim = createSim(ARENA_DATA);
  sim.startDedicated({ roster, map: cfg.map, matchMode: cfg.matchMode, target: cfg.target, timeSec: cfg.timeSec, teamSize: cfg.teamSize, skill: cfg.skill });
  r.sim = sim;
  broadcastAll(r, JSON.stringify({ t: 'srvBegin', roster, cfg }));
  let last = performance.now(), acc = 0, snapAcc = 0, wantSnap = false;
  const STEP = 1 / TICK_HZ;
  const SNAP_DT = 1 / (cfg.network === 'lan' ? SNAP_HZ : 30);
  const tickMs = Math.max(4, Math.floor(1000 / TICK_HZ));
  // Event-triggered inputs flag the very next authoritative tick (~8ms) for an instant snapshot without out-of-band physics drift
  r.pushNow = () => { if (r.sim) wantSnap = true; };
  r.loop = setInterval(() => {
    if (!r.sim) return;
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 4) { r.sim.stepSim(STEP); acc -= STEP; steps++; }
    if (steps > 0) {
      snapAcc += steps * STEP;
      if (wantSnap || snapAcc >= SNAP_DT) {
        snapAcc %= SNAP_DT; wantSnap = false;
        broadcastSnap(r, JSON.stringify({ t: 'srvSnap', d: r.sim.snapOut() }));
      }
    }
  }, tickMs);
}
function pickBotSeatIdx(r) {
  if (!r || !Array.isArray(r.roster)) return -1;
  const botsA = [], botsB = [];
  let humA = 0, humB = 0;
  r.roster.forEach((slot, idx) => {
    if (slot.pid == null) (slot.team === 'A' ? botsA : botsB).push(idx);
    else if (slot.team === 'A') humA++; else humB++;
  });
  const pref = humA <= humB ? [botsA, botsB] : [botsB, botsA];
  // Prefer field skater seats (slot !== 0) before goalie (slot === 0)
  for (const list of pref) {
    const field = list.find((idx) => r.roster[idx].slot !== 0);
    if (field != null) return field;
    if (list.length) return list[0];
  }
  return -1;
}
function cleanJoinPick(raw = {}, authName = null) {
  const name = clean(authName || raw.name, 16) || 'PLAYER';
  const hero = typeof raw.hero === 'string' && /^[a-z0-9-]+$/i.test(raw.hero) ? raw.hero.slice(0, 40) : 'protagonist-a';
  const kit = Math.max(0, Math.min(8, numberOf(raw.kit) | 0));
  const trail = typeof raw.trail === 'string' && /^[a-z0-9-]+$/i.test(raw.trail) ? raw.trail.slice(0, 20) : 'team';
  const stunfx = typeof raw.stunfx === 'string' && /^[a-z0-9-]+$/i.test(raw.stunfx) ? raw.stunfx.slice(0, 20) : 'stars';
  const charm = typeof raw.charm === 'string' && /^[a-z0-9-]+$/i.test(raw.charm) ? raw.charm.slice(0, 20) : 'arrow';
  return { name, hero, kit, trail, stunfx, charm };
}
function assignLiveSeat(r, ws, rawPick) {
  const idx = pickBotSeatIdx(r);
  if (idx < 0 || !r.sim) return -1;
  const pid = r.nid++;
  const pick = cleanJoinPick(rawPick, ws.authUser?.name);
  const slot = r.roster[idx];
  Object.assign(slot, { pid, ...pick });
  ws.pid = pid; ws.spectator = false; ws.room = r;
  ws.playerName = pick.name;
  ws.joinOrder = ++r.joinSeq;
  r.peers.set(pid, ws);
  r.sim.takeOverBot(idx, pid, pick);
  broadcastAll(r, JSON.stringify({ t: 'srvRoster', roster: r.roster }));
  send(r.host, { t: 'peerMid', id: pid, team: slot.team, pick });
  notifySpectatorsSeats(r);
  return pid;
}
function notifySpectatorsSeats(r) {
  if (!r || !r.spectators.size || !r.sim || !Array.isArray(r.roster)) return;
  const freeSeats = r.roster.filter((s) => s.pid == null).length;
  for (const s of r.spectators.values()) send(s, { t: 'seatOpen', freeSeats });
}
function closeRoomEmpty(r, why = 'empty') {
  stopRoomMatch(r);
  for (const p of r.peers.values()) { send(p, { t: 'closed', why }); p.room = null; }
  for (const s of r.spectators.values()) { send(s, { t: 'closed', why }); s.room = null; }
  r.peers.clear(); r.spectators.clear();
  rooms.delete(r.code); roomsByRid.delete(r.rid);
  scheduleIdleUpdate?.();
}
function leave(ws) {
  const r = ws.room; if (!r) return; ws.room = null;
  if (r.host === ws) {
    const oldHostPid = ws.pid;
    // Drop the departing host's active seat back to a bot so the match continues seamlessly if other humans remain
    if (r.sim) {
      r.sim.dropPlayer(oldHostPid);
      if (Array.isArray(r.roster)) {
        const sl = r.roster.find((x) => x.pid === oldHostPid);
        if (sl) { sl.pid = null; sl.name = null; }
      }
    }
    // Promote the human player who has been in the lobby the longest (lowest joinOrder); if none left, close the room!
    if (r.peers.size === 0) {
      closeRoomEmpty(r, 'empty');
      return;
    }
    let nextHost = null;
    for (const p of r.peers.values()) {
      if (!nextHost || (p.joinOrder || 0) < (nextHost.joinOrder || 0)) nextHost = p;
    }
    r.peers.delete(nextHost.pid);
    r.host = nextHost;
    r.hostMemberId = nextHost.authUser?.id || null;
    const rosterSlot = Array.isArray(r.roster) ? r.roster.find((x) => x.pid === nextHost.pid) : null;
    r.hostName = clean(rosterSlot?.name || nextHost.playerName || nextHost.authUser?.name, 16) || 'HOST';
    if (r.sim && Array.isArray(r.roster)) {
      broadcastAll(r, JSON.stringify({ t: 'srvRoster', roster: r.roster }));
      notifySpectatorsSeats(r);
    }
    send(nextHost, {
      t: 'hostPromoted',
      hostPid: nextHost.pid,
      oldHostPid,
      rid: r.rid,
      code: r.code,
      name: r.name,
      hostName: r.hostName,
      locked: Boolean(r.locked),
      listed: r.listed !== false,
      cfg: r.cfg,
      lan: isLanClient(nextHost.ip) ? lanIps() : [],
      port: PORT,
      inMatch: Boolean(r.sim),
      roster: r.roster,
    });
    const chMsg = JSON.stringify({ t: 'hostChanged', hostPid: nextHost.pid, oldHostPid, hostName: r.hostName });
    for (const p of r.peers.values()) if (p.readyState === 1) p.send(chMsg);
    for (const s of r.spectators.values()) if (s.readyState === 1) s.send(chMsg);
  } else if (ws.spectator) {
    r.spectators.delete(ws.specId);
    ws.spectator = false;
  } else if (r.peers.delete(ws.pid)) {
    if (r.sim) {
      r.sim.dropPlayer(ws.pid);
      if (Array.isArray(r.roster)) {
        const sl = r.roster.find((x) => x.pid === ws.pid);
        if (sl) { sl.pid = null; sl.name = null; }
        broadcastAll(r, JSON.stringify({ t: 'srvRoster', roster: r.roster }));
      }
      notifySpectatorsSeats(r);
    }
    if (!r.host && r.peers.size === 0) { closeRoomEmpty(r, 'empty'); return; }
    send(r.host, { t: 'gone', id: ws.pid });
  }
}

const authSys = createAuthSystem({
  dataDir: DATA_DIR,
  arenaAdmin: {
    getStats: () => ({
      liveRooms: rooms.size,
      wsClients: wss.clients.size,
      mgPlayers: Object.values(mgCounts()).reduce((a, b) => a + b, 0),
    }),
    onRevokeMember: (memberId) => {
      for (const client of wss.clients) {
        if (client.authUser?.id === memberId) client.authUser = null;
      }
    },
    resetBoards: () => {
      mgBoards = DEFAULT_BOARDS();
      saveMgBoards();
      const raw = JSON.stringify({ t: 'mgInit', boards: mgAllBoards(), counts: mgCounts() });
      for (const client of wss.clients) if (client.readyState === 1 && client.mgWatch) client.send(raw);
    },
    closeRooms: () => {
      const n = rooms.size;
      for (const r of [...rooms.values()]) {
        stopRoomMatch(r);
        if (r.host) { send(r.host, { t: 'closed', why: 'admin' }); r.host.room = null; }
        for (const p of r.peers.values()) { send(p, { t: 'closed', why: 'admin' }); p.room = null; }
        for (const s of r.spectators.values()) { send(s, { t: 'closed', why: 'admin' }); s.room = null; }
        rooms.delete(r.code); roomsByRid.delete(r.rid);
      }
      return n;
    },
  },
});

const server = http.createServer(async (req, res) => {
  let url; try { url = new URL(req.url || '/', 'http://x'); } catch { res.writeHead(400, SEC_HDRS).end('bad request'); return; }
  if (url.pathname === '/' || url.pathname === '/index.html' || url.pathname === '/pitch/echo-research/index.html') { res.writeHead(302, { ...SEC_HDRS, Location: '/game/?view=3d' }).end(); return; }
  if (await authSys.handle(req, res, url)) return;
  if (url.pathname === '/api/lan') return json(res, { ips: isLanClient(authSys.clientIp(req)) ? lanIps() : [], port: PORT });
  if (url.pathname === '/api/ping') return json(res, { ok: true, t: Date.now() });
  if (url.pathname === '/api/rooms') return json(res, publicRooms());
  if (url.pathname === '/api/music') return json(res, musicList()); // drop a file into assets/audio/music and it joins the playlist
  if (url.pathname === '/api/minigames') return json(res, { boards: mgAllBoards(), counts: mgCounts() });
  let p; try { p = decodeURIComponent(url.pathname); } catch { res.writeHead(400, SEC_HDRS).end('bad request'); return; }
  if (p.includes('\0') || p.includes('\\')) { res.writeHead(404, SEC_HDRS).end('not found'); return; }
  p = p.replace(/^\/(?:game|docs)\/(assets\/)/, '/$1'); // shared hero loader uses page-relative assets
  if (p.endsWith('/')) p += 'index.html';
  // Keep game launches, invitations and existing preview bookmarks on their original URLs.
  if (p.startsWith('/game/') && publicPages.has(p.slice('/game/'.length))) p = '/docs/' + p.slice('/game/'.length);
  let file = path.resolve(root, '.' + p);
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const norm = '/' + rel;
  const hiddenSeg = rel.split('/').some((seg) => !seg || seg.startsWith('.') || /[. ]$|:/.test(seg));
  if (!file.startsWith(root + path.sep) || hiddenSeg || !open(norm)) { res.writeHead(404, SEC_HDRS).end('not found'); return; }
  let stat; try {
    file = await fs.promises.realpath(file);
    const canonical = path.relative(root, file).replace(/\\/g, '/');
    if (!file.startsWith(root + path.sep) || canonical.split('/').some(seg => seg.startsWith('.')) || !open('/' + canonical)) {
      res.writeHead(404, SEC_HDRS).end('not found'); return;
    }
    stat = await fs.promises.stat(file);
  } catch (err) {
    if (err.code !== 'ENOENT' && err.code !== 'ENOTDIR') { console.error('Static file stat failed:', err.code); res.writeHead(500, SEC_HDRS).end(); return; }
    res.writeHead(404, SEC_HDRS).end('not found'); return;
  }
  if (stat.isDirectory()) { res.writeHead(404, SEC_HDRS).end('not found'); return; }
  const immutable = /\.(glb|gltf|mp3|ogg|wav|png|jpg|jpeg|webp|woff2)$/i.test(file) || norm.startsWith('/node_modules/three/');
  const cacheHdr = immutable ? 'public, max-age=86400' : 'no-store';
  const type = types[path.extname(file).toLowerCase()] || 'application/octet-stream', size = stat.size, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  const pipeSafe = (opts) => {
    const st = fs.createReadStream(file, opts);
    res.once('close', () => st.destroy());
    st.on('error', () => { if (!res.headersSent) res.writeHead(500, SEC_HDRS).end(); else res.destroy(); });
    st.pipe(res);
  };
  if (m && (m[1] || m[2])) { // byte ranges let the browser stream and seek long music files
    let a = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), b = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (a > b || a >= size) { res.writeHead(416, { ...SEC_HDRS, 'Content-Range': `bytes */${size}` }).end(); return; }
    res.writeHead(206, { ...SEC_HDRS, 'Content-Type': type, 'Cache-Control': cacheHdr, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${a}-${b}/${size}`, 'Content-Length': b - a + 1 });
    pipeSafe({ start: a, end: b }); return;
  }
  res.writeHead(200, { ...SEC_HDRS, 'Content-Type': type, 'Cache-Control': cacheHdr, 'Accept-Ranges': 'bytes', 'Content-Length': size });
  pipeSafe();
});

const MAX_CLIENTS = 120, MAX_PER_IP = 12;
const ipConns = new Map();
const wss = new WebSocketServer({
  server, path: '/ws', maxPayload: 32 * 1024, perMessageDeflate: false,
  verifyClient(info) {
    if (wss.clients.size >= MAX_CLIENTS) return false;
    const ip = String(authSys.clientIp(info.req) || 'local');
    if ((ipConns.get(ip) || 0) >= MAX_PER_IP) return false;
    const orig = info.origin;
    if (!orig) return isLanClient(ip);
    try { return new URL(orig).host === info.req.headers.host; } catch { return false; }
  },
});
wss.on('connection', (ws, req) => {
  try { req?.socket?.setNoDelay?.(true); ws._socket?.setNoDelay?.(true); } catch { /* ignore */ }
  const ip = String(authSys.clientIp(req) || 'local');
  ws.ip = ip;
  ipConns.set(ip, (ipConns.get(ip) || 0) + 1);
  ws.cookieHeader = String(req?.headers?.cookie || '');
  const getLiveAuth = () => {
    let info;
    try { info = authSys.getAuth({ headers: { cookie: ws.cookieHeader } }); }
    catch (err) {
      if (err.status !== 503) throw err;
      ws.authUser = null; ws.close(1011, 'Account service unavailable'); return null;
    }
    ws.authUser = info?.member || null;
    return ws.authUser;
  };
  getLiveAuth();
  ws.room = null; ws.pid = 0; ws.alive = true; ws.win = Date.now(); ws.cnt = 0; ws.lastScoreAt = 0;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', (buf) => {
    const now = Date.now(); if (now - ws.win > 1000) { ws.win = now; ws.cnt = 0; } if (++ws.cnt > 180) return; // plenty for 120 Hz input while blocking spam floods
    let m; try { m = JSON.parse(buf.toString()); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    const r = ws.room;
    switch (m.t) {
      case 'ping': send(ws, { t: 'pong', n: m.n }); break;
      case 'host': {
        if (r) break;
        const member = getLiveAuth();
        if (!member || member.passwordResetRequired) { send(ws, { t: 'err', needAuth: true, msg: 'Sign in with a Passkey account to host an online game.' }); break; }
        for (const existing of rooms.values()) {
          if (existing.hostMemberId === member.id) { send(ws, { t: 'err', msg: 'You already have an active room open.' }); return; }
        }
        if (rooms.size >= MAX_ROOMS) { send(ws, { t: 'err', msg: 'The server is full right now. Try again in a minute.' }); break; }
        const code = newCode(); if (!code) { send(ws, { t: 'err', msg: 'Could not make a room.' }); break; }
        const rid = newRid();
        const cfg = sanitizeCfg(m.cfg || {});
        const max = Math.min(8, Math.max(2, Math.floor(numberOf(m.max)) || cfg.teamSize * 2));
        const hostName = clean(member.name || m.hostName || m.name, 16) || 'HOST';
        const roomName = clean(m.roomName || m.name, 24) || `${hostName}'s Arena`;
        const locked = !!m.locked;
        const room = { rid, code, name: roomName, hostName, hostMemberId: member.id, locked, host: ws, peers: new Map(), spectators: new Map(), max, listed: m.listed !== false, nid: 1, joinSeq: 0, cfg, roster: null, createdAt: Date.now() };
        rooms.set(code, room); roomsByRid.set(rid, room); ws.room = room; ws.pid = 0; ws.playerName = hostName; ws.joinOrder = 0;
        send(ws, { t: 'hosted', rid, code, name: room.name, hostName: room.hostName, locked: room.locked, lan: isLanClient(ip) ? lanIps() : [], port: PORT });
        break;
      }
      case 'join': {
        if (r) break;
        if (!checkJoinRate(ip)) { send(ws, { t: 'err', msg: 'Too many join attempts. Wait a minute and try again.' }); break; }
        const codeIn = clean(m.code || '', 4).toUpperCase();
        const ridIn = clean(m.rid || '', 16);
        let room = ridIn ? roomsByRid.get(ridIn) : rooms.get(codeIn);
        // Unlisted ("private") rooms can ONLY be joined by their 4-letter Room Code, never by rid!
        if (ridIn && room && !room.listed) room = null;
        if (!room) {
          recordJoinFail(ip);
          send(ws, { t: 'err', msg: ridIn ? 'That room is no longer available.' : 'No game with that code. Check the letters and try again.' });
          break;
        }
        // If room is LOCKED, caller MUST provide the matching 4-letter room code!
        if (room.locked && codeIn !== room.code) {
          if (codeIn) recordJoinFail(ip);
          send(ws, { t: 'err', needCode: true, rid: room.rid, name: room.name, msg: codeIn ? 'Incorrect room code. Ask the host and try again.' : 'This room is locked. Enter the 4-letter Room Code to join.' });
          break;
        }
        // Live match in progress: join an open bot seat, OR take 1 of 2 spectator seats!
        if (room.sim && Array.isArray(room.roster)) {
          const botIdx = pickBotSeatIdx(room);
          if (botIdx >= 0) {
            const pid = assignLiveSeat(room, ws, m.pick || {});
            send(ws, { t: 'joined', id: pid, rid: room.rid, code: room.locked ? room.code : '', name: room.name, hostName: room.hostName, locked: room.locked, cfg: room.cfg, inMatch: true });
            send(ws, { t: 'srvBegin', roster: room.roster, cfg: room.cfg });
            break;
          }
          if (room.spectators.size < MAX_SPEC) {
            const specId = room.nid++;
            ws.specId = specId; ws.spectator = true; ws.room = room; ws.pid = -1;
            room.spectators.set(specId, ws);
            send(ws, { t: 'spectating', rid: room.rid, name: room.name, hostName: room.hostName, locked: room.locked, cfg: room.cfg, freeSeats: 0 });
            send(ws, { t: 'srvBegin', roster: room.roster, cfg: room.cfg, spectator: true });
            break;
          }
          send(ws, { t: 'err', msg: 'That match and its 2 spectator seats are full.' });
          break;
        }
        if (room.peers.size + 1 >= Math.min(MAX_PEERS + 1, room.max)) { send(ws, { t: 'err', msg: 'That lobby is full.' }); break; }
        ws.pid = room.nid++; ws.room = room; ws.joinOrder = ++room.joinSeq; ws.playerName = clean(ws.authUser?.name || m.name, 16) || '';
        room.peers.set(ws.pid, ws);
        send(ws, { t: 'joined', id: ws.pid, hostPid: room.host ? room.host.pid : 0, rid: room.rid, code: room.locked ? room.code : '', name: room.name, hostName: room.hostName, locked: room.locked, cfg: room.cfg });
        send(room.host, { t: 'peer', id: ws.pid }); break;
      }
      case 'claimSeat': {
        if (!r || !ws.spectator || !r.sim) break;
        const botIdx = pickBotSeatIdx(r);
        if (botIdx < 0) { send(ws, { t: 'seatOpen', freeSeats: 0 }); break; }
        r.spectators.delete(ws.specId);
        const pid = assignLiveSeat(r, ws, m.pick || {});
        send(ws, { t: 'seatClaimed', id: pid, roster: r.roster, cfg: r.cfg });
        break;
      }
      case 'listed': if (r && r.host === ws) r.listed = !!m.v; break;
      case 'roomMeta': {
        if (!r || r.host !== ws) break;
        if (typeof m.name === 'string') r.name = clean(m.name, 24) || `${r.hostName}'s Arena`;
        if (typeof m.locked === 'boolean') r.locked = m.locked;
        if (typeof m.listed === 'boolean') r.listed = m.listed;
        if (m.cfg && typeof m.cfg === 'object') { r.cfg = sanitizeCfg(m.cfg); r.max = Math.min(8, Math.max(2, r.cfg.teamSize * 2)); }
        break;
      }
      case 'srvStart': if (r && r.host === ws && (!r.sim || r.sim.G.mode === 'final') && Array.isArray(m.roster)) startRoomMatch(r, m.roster, m.cfg || {}); break;
      case 'srvLobby': if (r && r.host === ws) { stopRoomMatch(r); broadcastAll(r, JSON.stringify({ t: 'srvLobby' })); } break;
      case 'srvIn': if (r && r.sim && !ws.spectator) { const rep = r.sim.applyInput(ws.pid, m.d); if (rep) send(ws, { t: 'srvSnap', d: rep }); else if (m.d && m.d.t === 'ev' && r.pushNow) r.pushNow(); } break;
      case 'up': if (r && r.host !== ws && !ws.spectator) { if (m.d && m.d.t === 'hello' && typeof m.d.name === 'string') ws.playerName = clean(m.d.name, 16) || ws.playerName; send(r.host, { t: 'from', id: ws.pid, d: m.d }); } break;
      case 'to': if (r && r.host === ws) { const p = r.peers.get(m.id); if (p) send(p, { t: 'msg', d: m.d }); } break;
      case 'all': if (r && r.host === ws && r.peers.size) { const raw = JSON.stringify({ t: 'msg', d: m.d }); for (const p of r.peers.values()) if (p.readyState === 1) p.send(raw); } break;
      case 'kick': if (r && r.host === ws) { const p = r.peers.get(m.id); if (p) { send(p, { t: 'closed', why: 'kicked' }); leave(p); } } break;
      case 'leave': leave(ws); break;
      case 'mgWatch': ws.mgWatch = true; send(ws, { t: 'mgInit', boards: mgAllBoards(), counts: mgCounts() }); break;
      case 'mgJoin': {
        mgLeave(ws);
        const game = MG_IDS.includes(m.game) ? m.game : null; if (!game) break;
        const gid = nextGid++, entry = { ws, gid, game };
        ws.mg = entry; ws.mgWatch = true;
        mgRooms.get(game).set(gid, entry);
        send(ws, { t: 'mgJoined', gid, game, board: mgBoardPublic(game), counts: mgCounts() });
        broadcastMgCounts();
        break;
      }
      case 'mgScore': {
        if (now - ws.lastScoreAt < 2500) break; // prevent leaderboard write spam
        const game = ws.mg?.game; if (!game || m.game !== game) break;
        const member = getLiveAuth();
        if (ws.readyState !== 1) break;
        const memberId = member?.id || null;
        const name = clean(member?.name || m.name, 16) || 'PLAYER', score = Math.max(0, Math.min(25000, Math.round(numberOf(m.score) || 0)));
        if (score <= 0) break;
        ws.lastScoreAt = now;
        const meta = clean(m.meta, 24), color = typeof m.color === 'string' && /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : '#19e3ff';
        const list = mgBoards[game] || (mgBoards[game] = []);
        const existing = memberId
          ? list.find((e) => !e.bot && (e.memberId === memberId || (!e.memberId && e.name.toLowerCase() === name.toLowerCase())))
          : list.find((e) => !e.bot && e.name.toLowerCase() === name.toLowerCase());
        if (existing) {
          // Never let an unauthenticated guest overwrite a signed-in member's leaderboard row!
          if (existing.memberId && existing.memberId !== memberId) break;
          if (score >= existing.score) { existing.name = name; existing.score = score; existing.meta = meta; existing.color = color; existing.at = Date.now(); if (memberId) existing.memberId = memberId; delete existing.ghost; }
        } else {
          const row = { name, score, meta, color, bot: false, at: Date.now() };
          if (memberId) row.memberId = memberId;
          list.push(row);
        }
        list.sort((a, b) => b.score - a.score);
        if (list.length > 20) list.length = 20;
        saveMgBoards();
        const raw = JSON.stringify({ t: 'mgBoard', game, board: mgBoardPublic(game) });
        for (const client of wss.clients) if (client.readyState === 1 && client.mgWatch) client.send(raw);
        break;
      }
      case 'mgLeave': mgLeave(ws); break;
      default:
    }
  });
  let releasedIp = false;
  const releaseIp = () => {
    if (releasedIp) return;
    releasedIp = true;
    const n = (ipConns.get(ip) || 1) - 1;
    if (n <= 0) ipConns.delete(ip); else ipConns.set(ip, n);
  };
  ws.on('close', () => { releaseIp(); leave(ws); mgLeave(ws); });
  ws.on('error', () => { releaseIp(); leave(ws); mgLeave(ws); });
});
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; try { ws.ping(); } catch { /* the close handler tidies up */ } } }, 15000).unref();

// ---------------------------------------------------------------- GitHub Auto-Updater (runs ONLY when AUTO_UPDATE=1 and ZERO active games/lobbies/arcade rooms exist)
const AUTO_UPDATE = process.env.AUTO_UPDATE === '1';
const UPDATE_CHECK_MS = Math.max(20, Number(process.env.UPDATE_CHECK_SEC) || 60) * 1000;
const RESTART_EXIT_CODE = 75;
let updatePending = false, updateBusy = false, updateTimer = null;

const runCmd = (bin, args, timeout = 30000) =>
  new Promise((resolve, reject) => {
    execFile(bin, args, { cwd: root, timeout, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(err, { stdout, stderr }));
      else resolve({ stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim() });
    });
  });

const isServerIdle = () => {
  if (rooms.size > 0) return false;
  for (const rm of mgRooms.values()) if (rm.size > 0) return false;
  return true;
};

async function tryApplyUpdate() {
  if (!AUTO_UPDATE || !updatePending || updateBusy || !isServerIdle()) return;
  updateBusy = true;
  try {
    const branch = (await runCmd('git', ['rev-parse', '--abbrev-ref', 'HEAD'])).stdout || 'main';
    const dirty = (await runCmd('git', ['status', '--porcelain', '--untracked-files=no'])).stdout;
    if (dirty) {
      console.log('[auto-update] Skipping auto-pull because tracked local files are modified.');
      updatePending = false;
      return;
    }
    const diffFiles = (await runCmd('git', ['diff', '--name-only', `HEAD..origin/${branch}`])).stdout;
    console.log(`[auto-update] Server is idle — pulling latest updates from origin/${branch}...`);
    await runCmd('git', ['pull', '--ff-only', 'origin', branch], 45000);
    if (/(^|\n)package(-lock)?\.json(\r|$)/.test(diffFiles)) {
      console.log('[auto-update] Dependencies changed — installing locked packages (install scripts disabled)...');
      if (process.platform === 'win32') {
        await runCmd(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm ci --omit=dev --ignore-scripts'], 120000);
      } else {
        await runCmd('npm', ['ci', '--omit=dev', '--ignore-scripts'], 120000);
      }
    }
    console.log('[auto-update] Update complete! Restarting server cleanly...');
    try { wss.close(); } catch { /* ignore */ }
    try { server.close(); } catch { /* ignore */ }
    setTimeout(() => process.exit(RESTART_EXIT_CODE), 200);
  } catch (err) {
    console.error('[auto-update] Update failed (will retry later):', err.message || err);
  } finally {
    updateBusy = false;
  }
}

function scheduleIdleUpdate() {
  if (!AUTO_UPDATE || !updatePending || updateBusy || !isServerIdle()) return;
  clearTimeout(updateTimer);
  updateTimer = setTimeout(() => { tryApplyUpdate(); }, 1500);
}

async function checkGithubUpdates() {
  if (!AUTO_UPDATE || updateBusy) return;
  try {
    const branch = (await runCmd('git', ['rev-parse', '--abbrev-ref', 'HEAD'])).stdout;
    if (!branch || branch === 'HEAD') return;
    await runCmd('git', ['fetch', '--quiet', 'origin', branch], 25000);
    const behind = Number((await runCmd('git', ['rev-list', '--count', `HEAD..origin/${branch}`])).stdout) || 0;
    if (behind > 0) {
      if (!updatePending) console.log(`[auto-update] Found ${behind} new commit${behind === 1 ? '' : 's'} on GitHub (origin/${branch}).`);
      updatePending = true;
      if (isServerIdle()) await tryApplyUpdate();
      else console.log('[auto-update] Active game or lobby in progress — will update & restart automatically once idle.');
    }
  } catch { /* offline or transient git fetch error — retry next cycle */ }
}

if (AUTO_UPDATE) {
  setInterval(checkGithubUpdates, UPDATE_CHECK_MS).unref();
  setTimeout(checkGithubUpdates, 8000).unref();
}

server.listen(PORT, process.env.LL_BIND_ADDRESS || '0.0.0.0', () => {
  PORT = server.address().port;
  console.log(`Vyro Disc League server on http://localhost:${PORT}/`);
  if (!process.env.LL_BIND_ADDRESS || process.env.LL_BIND_ADDRESS === '0.0.0.0') for (const ip of lanIps()) console.log(`  friends on your network: http://${ip}:${PORT}/`);
  if (AUTO_UPDATE) console.log(`  auto-update: ON (checking GitHub every ${Math.round(UPDATE_CHECK_MS / 1000)}s; restarts only when idle)`);
});
