// Dedicated Laser League Web + Authoritative Game Server.
//   node serve.mjs                 ->  http://localhost:5177/
// Friends on the same Wi-Fi/LAN (or remote server) connect as thin high-FPS clients; all 60 Hz match physics & God-Mode AI run authoritatively here on the server!
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createSim } from './game/sim.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const ARENA_DATA = JSON.parse(fs.readFileSync(path.join(root, 'game', 'arena.json'), 'utf8'));
const PORT = Number(process.env.PORT) || 5177;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.webm': 'audio/webm' };
// only the game's own public assets and client scripts are served (never server sim, runtime score files, or dotfiles)
const open = (p) => (/^\/(game|assets|client|shared)\//.test(p) || p.startsWith('/node_modules/three/'))
  && p !== '/game/minigame-scores.json' && p !== '/game/sim.js';

const lanIps = () => Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
const json = (res, o) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };

const MUSIC_DIR = path.join(root, 'assets', 'audio', 'music');
const musicList = () => { try { return fs.readdirSync(MUSIC_DIR).filter((f) => /\.(mp3|ogg|m4a|wav|webm)$/i.test(f) && !f.startsWith('.')).sort().map((f) => `/assets/audio/music/${encodeURIComponent(f)}`); } catch { return []; } };

// ---------------------------------------------------------------- mini-games: live LAN ghosts + persistent friend leaderboards
const MG_FILE = path.join(root, 'game', 'minigame-scores.json');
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
let mgSaveT = null;
const saveMgBoards = () => {
  if (mgSaveT) return;
  mgSaveT = setTimeout(() => {
    mgSaveT = null;
    const tmp = `${MG_FILE}.tmp`;
    fs.promises.writeFile(tmp, JSON.stringify(mgBoards)).then(() => fs.promises.rename(tmp, MG_FILE)).catch(() => {});
  }, 400);
};
const mgRooms = new Map(MG_IDS.map((id) => [id, new Map()])); // gameId -> Map(gid -> { ws, gid })
let nextGid = 1;
const mgCounts = () => { const c = {}; for (const id of MG_IDS) c[id] = mgRooms.get(id).size; return c; };
const mgBoardPublic = (id) => (mgBoards[id] || []).map(({ ghost, ...rest }) => rest);
const mgAllBoards = () => { const o = {}; for (const id of MG_IDS) o[id] = mgBoardPublic(id); return o; };
function broadcastMgCounts() {
  const raw = JSON.stringify({ t: 'mgCounts', counts: mgCounts() });
  for (const client of wss.clients) if (client.readyState === 1 && client.mgWatch) client.send(raw);
}
function mgLeave(ws) {
  const g = ws.mg; if (!g) return; ws.mg = null;
  const rm = mgRooms.get(g.game);
  if (rm && rm.delete(g.gid)) broadcastMgCounts();
}

// ---------------------------------------------------------------- rooms
const rooms = new Map(); // code -> { code, name, host, peers: Map(id -> ws), max, listed, nid }
const MAX_ROOMS = 40, MAX_PEERS = 7; // a host plus seven makes eight people
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => { for (let i = 0; i < 200; i++) { const c = Array.from({ length: 4 }, () => LETTERS[(Math.random() * LETTERS.length) | 0]).join(''); if (!rooms.has(c)) return c; } return null; };
const clean = (s, n) => String(s ?? '').replace(/[^\w .\-!?]/g, '').slice(0, n);
const send = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
const publicRooms = () => [...rooms.values()].filter((r) => r.listed).map((r) => ({ code: r.code, name: r.name, players: r.peers.size + 1, max: r.max }));

function stopRoomMatch(r) {
  if (!r) return;
  if (r.loop) { clearInterval(r.loop); r.loop = null; }
  r.sim = null;
}
function broadcastAll(r, raw) {
  if (r.host && r.host.readyState === 1) r.host.send(raw);
  for (const p of r.peers.values()) if (p.readyState === 1) p.send(raw);
}
const TICK_HZ = Math.min(120, Math.max(30, Number(process.env.TICK_HZ) || 120));
const VALID_MAPS = new Set(['classic', 'colosseum', 'ricochet', 'hyperlane', 'fortress', 'pinball']);
const sanitizeRoster = (raw) => {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 8) return null;
  const out = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const team = r.team === 'B' ? 'B' : 'A';
    const slot = Math.max(0, Math.min(3, Number(r.slot) | 0));
    const pid = r.pid == null ? null : (Number(r.pid) | 0);
    const name = r.name == null ? null : (clean(r.name, 16) || 'PLAYER');
    const hero = typeof r.hero === 'string' && /^[a-z0-9-]+$/i.test(r.hero) ? r.hero.slice(0, 40) : 'protagonist-a';
    const kit = Math.max(0, Math.min(8, Number(r.kit) | 0));
    const trail = typeof r.trail === 'string' && /^[a-z0-9-]+$/i.test(r.trail) ? r.trail.slice(0, 20) : 'team';
    const stunfx = typeof r.stunfx === 'string' && /^[a-z0-9-]+$/i.test(r.stunfx) ? r.stunfx.slice(0, 20) : 'stars';
    out.push({ team, slot, pid, name, hero, kit, trail, stunfx });
  }
  return out.length ? out : null;
};
const sanitizeCfg = (raw = {}) => ({
  map: VALID_MAPS.has(raw.map) ? raw.map : 'classic',
  target: [10, 20, 30].includes(Number(raw.target)) ? Number(raw.target) : 10,
  skill: [-0.35, 0, 0.5, 1, 2].includes(Number(raw.skill)) ? Number(raw.skill) : 0,
});
function startRoomMatch(r, rawRoster, rawCfg) {
  const roster = sanitizeRoster(rawRoster); if (!roster) return;
  const cfg = sanitizeCfg(rawCfg || {});
  stopRoomMatch(r);
  const sim = createSim(ARENA_DATA);
  sim.startDedicated({ roster, map: cfg.map, target: cfg.target, skill: cfg.skill });
  r.sim = sim;
  broadcastAll(r, JSON.stringify({ t: 'srvBegin', roster, cfg }));
  let last = performance.now(), acc = 0, lastPush = 0;
  const STEP = 1 / TICK_HZ;
  const tickMs = Math.max(4, Math.floor(1000 / TICK_HZ));
  r.pushNow = () => {
    if (!r.sim) return;
    const now = performance.now();
    if (now - lastPush < 16) return; // cap event-driven broadcasts to <= 62 Hz & never force artificial sim time!
    lastPush = now;
    const dt = Math.min(0.03, Math.max(0, (now - last) / 1000));
    if (dt >= 0.002) { last = now; acc = 0; r.sim.stepSim(dt); }
    broadcastAll(r, JSON.stringify({ t: 'srvSnap', d: r.sim.snapOut() }));
  };
  r.loop = setInterval(() => {
    if (!r.sim) return;
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 4) { r.sim.stepSim(STEP); acc -= STEP; steps++; }
    if (steps > 0) broadcastAll(r, JSON.stringify({ t: 'srvSnap', d: r.sim.snapOut() }));
  }, tickMs);
}
function leave(ws) {
  const r = ws.room; if (!r) return; ws.room = null;
  if (r.host === ws) { stopRoomMatch(r); for (const p of r.peers.values()) { send(p, { t: 'closed' }); p.room = null; } rooms.delete(r.code); }
  else if (r.peers.delete(ws.pid)) { if (r.sim) r.sim.dropPlayer(ws.pid); send(r.host, { t: 'gone', id: ws.pid }); }
}

const server = http.createServer((req, res) => {
  let url; try { url = new URL(req.url || '/', 'http://x'); } catch { res.writeHead(400).end('bad request'); return; }
  if (url.pathname === '/' || url.pathname === '/index.html' || url.pathname === '/pitch/echo-research/index.html') { res.writeHead(302, { Location: '/game/?view=3d' }).end(); return; }
  if (url.pathname === '/api/lan') return json(res, { ips: lanIps(), port: PORT });
  if (url.pathname === '/api/rooms') return json(res, publicRooms());
  if (url.pathname === '/api/music') return json(res, musicList()); // drop a file into assets/audio/music and it joins the playlist
  if (url.pathname === '/api/minigames') return json(res, { boards: mgAllBoards(), counts: mgCounts() });
  let p; try { p = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end('bad request'); return; }
  if (p.includes('\0') || p.includes('\\')) { res.writeHead(404).end('not found'); return; }
  p = p.replace(/^\/game\/(assets\/)/, '/$1'); // game pages reuse the repo-level assets folder
  if (p.endsWith('/')) p += 'index.html';
  const file = path.resolve(root, '.' + p);
  const rel = path.relative(root, file).replace(/\\/g, '/');
  const norm = '/' + rel;
  const hiddenSeg = rel.split('/').some((seg) => !seg || seg === '..' || seg.startsWith('.'));
  if (!file.startsWith(root + path.sep) || hiddenSeg || !open(norm)) { res.writeHead(404).end('not found'); return; }
  let stat; try { stat = fs.statSync(file); } catch { res.writeHead(404).end('not found'); return; }
  if (stat.isDirectory()) { res.writeHead(404).end('not found'); return; }
  const immutable = /\.(glb|gltf|mp3|ogg|wav|png|jpg|jpeg|webp|woff2)$/i.test(file) || norm.startsWith('/node_modules/three/');
  const cacheHdr = immutable ? 'public, max-age=86400' : 'no-store';
  const type = types[path.extname(file).toLowerCase()] || 'application/octet-stream', size = stat.size, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  const pipeSafe = (opts) => {
    const st = fs.createReadStream(file, opts);
    st.on('error', () => { if (!res.headersSent) res.writeHead(500).end(); else res.destroy(); });
    st.pipe(res);
  };
  if (m && (m[1] || m[2])) { // byte ranges let the browser stream and seek long music files
    let a = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), b = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (a > b || a >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return; }
    res.writeHead(206, { 'Content-Type': type, 'Cache-Control': cacheHdr, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${a}-${b}/${size}`, 'Content-Length': b - a + 1 });
    pipeSafe({ start: a, end: b }); return;
  }
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cacheHdr, 'Accept-Ranges': 'bytes', 'Content-Length': size });
  pipeSafe();
});

const MAX_CLIENTS = 120;
const wss = new WebSocketServer({
  server, path: '/ws', maxPayload: 32 * 1024, perMessageDeflate: false,
  verifyClient(info) {
    if (wss.clients.size >= MAX_CLIENTS) return false;
    const orig = info.origin;
    if (!orig) return true;
    try { return new URL(orig).host === info.req.headers.host; } catch { return false; }
  },
});
wss.on('connection', (ws, req) => {
  try { req?.socket?.setNoDelay?.(true); ws._socket?.setNoDelay?.(true); } catch { /* ignore */ }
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
        if (r) break; if (rooms.size >= MAX_ROOMS) { send(ws, { t: 'err', msg: 'The server is full right now. Try again in a minute.' }); break; }
        const code = newCode(); if (!code) { send(ws, { t: 'err', msg: 'Could not make a room.' }); break; }
        const room = { code, name: clean(m.name, 20) || 'Game', host: ws, peers: new Map(), max: Math.min(8, Math.max(2, Number(m.max) || 8)), listed: !!m.listed, nid: 1 };
        rooms.set(code, room); ws.room = room; ws.pid = 0; send(ws, { t: 'hosted', code, lan: lanIps(), port: PORT }); break;
      }
      case 'join': {
        if (r) break; const room = rooms.get(clean(m.code, 4).toUpperCase());
        if (!room) { send(ws, { t: 'err', msg: 'No game with that code. Check the letters and try again.' }); break; }
        if (room.peers.size + 1 >= Math.min(MAX_PEERS + 1, room.max)) { send(ws, { t: 'err', msg: 'That game is full.' }); break; }
        ws.pid = room.nid++; ws.room = room; room.peers.set(ws.pid, ws);
        send(ws, { t: 'joined', id: ws.pid, code: room.code, name: room.name }); send(room.host, { t: 'peer', id: ws.pid }); break;
      }
      case 'listed': if (r && r.host === ws) r.listed = !!m.v; break;
      case 'srvStart': if (r && r.host === ws && Array.isArray(m.roster)) startRoomMatch(r, m.roster, m.cfg || {}); break;
      case 'srvLobby': if (r && r.host === ws) { stopRoomMatch(r); broadcastAll(r, JSON.stringify({ t: 'srvLobby' })); } break;
      case 'srvIn': if (r && r.sim) { const rep = r.sim.applyInput(ws.pid, m.d); if (rep) send(ws, { t: 'srvSnap', d: rep }); else if (m.d && m.d.t === 'ev' && r.pushNow) r.pushNow(); } break;
      case 'up': if (r && r.host !== ws) send(r.host, { t: 'from', id: ws.pid, d: m.d }); break;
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
        const game = MG_IDS.includes(m.game) ? m.game : null; if (!game) break;
        const name = clean(m.name, 16) || 'PLAYER', score = Math.max(0, Math.min(25000, Math.round(Number(m.score) || 0)));
        if (score <= 0) break;
        ws.lastScoreAt = now;
        const meta = clean(m.meta, 24), color = /^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : '#19e3ff';
        const list = mgBoards[game] || (mgBoards[game] = []);
        const existing = list.find((e) => !e.bot && e.name.toLowerCase() === name.toLowerCase());
        if (existing) {
          if (score >= existing.score) { existing.score = score; existing.meta = meta; existing.color = color; existing.at = Date.now(); delete existing.ghost; }
        } else {
          list.push({ name, score, meta, color, bot: false, at: Date.now() });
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
  ws.on('close', () => { leave(ws); mgLeave(ws); });
  ws.on('error', () => { leave(ws); mgLeave(ws); });
});
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; try { ws.ping(); } catch { /* the close handler tidies up */ } } }, 15000).unref();

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Laser League server on http://localhost:${PORT}/`);
  for (const ip of lanIps()) console.log(`  friends on your network: http://${ip}:${PORT}/`);
});
