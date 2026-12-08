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
// only the game's own folders are public, so exposing this to a network never exposes source control, notes or the rest of the repo
const open = (p) => /^\/(game|assets|client|shared)\//.test(p) || p.startsWith('/node_modules/three/');

const lanIps = () => Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
const json = (res, o) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(o)); };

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
const saveMgBoards = () => { try { fs.writeFileSync(MG_FILE, JSON.stringify(mgBoards)); } catch { /* ignore */ } };
const mgRooms = new Map(MG_IDS.map((id) => [id, new Map()])); // gameId -> Map(gid -> { ws, gid, name, color, hole, score, x, y, dx, dy })
let nextGid = 1;
const mgCounts = () => { const c = {}; for (const id of MG_IDS) c[id] = mgRooms.get(id).size; return c; };
const mgBoardPublic = (id) => (mgBoards[id] || []).map(({ ghost, ...rest }) => ({ ...rest, hasGhost: Array.isArray(ghost) && ghost.length > 2 }));
const mgAllBoards = () => { const o = {}; for (const id of MG_IDS) o[id] = mgBoardPublic(id); return o; };
function broadcastMgCounts() {
  const raw = JSON.stringify({ t: 'mgCounts', counts: mgCounts() });
  for (const client of wss.clients) if (client.readyState === 1 && client.mgWatch) client.send(raw);
}
function mgLeave(ws) {
  const g = ws.mg; if (!g) return; ws.mg = null;
  const rm = mgRooms.get(g.game);
  if (rm && rm.delete(g.gid)) {
    const raw = JSON.stringify({ t: 'mgGone', gid: g.gid });
    for (const peer of rm.values()) if (peer.ws.readyState === 1) peer.ws.send(raw);
    broadcastMgCounts();
  }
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
function startRoomMatch(r, roster, cfg) {
  stopRoomMatch(r);
  const sim = createSim(ARENA_DATA);
  sim.startDedicated({ roster, map: cfg.map, target: cfg.target, skill: cfg.skill });
  r.sim = sim;
  broadcastAll(r, JSON.stringify({ t: 'srvBegin', roster, cfg }));
  let last = performance.now(), acc = 0;
  const STEP = 1 / TICK_HZ;
  const tickMs = Math.max(4, Math.floor(1000 / TICK_HZ));
  r.pushNow = () => {
    if (!r.sim) return;
    const now = performance.now(), dt = Math.min(0.03, Math.max(0.001, (now - last) / 1000));
    last = now; acc = 0;
    r.sim.stepSim(dt);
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
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/' || url.pathname === '/index.html' || url.pathname === '/pitch/echo-research/index.html') { res.writeHead(302, { Location: '/game/?view=3d' }).end(); return; }
  if (url.pathname === '/api/lan') return json(res, { ips: lanIps(), port: PORT });
  if (url.pathname === '/api/rooms') return json(res, publicRooms());
  if (url.pathname === '/api/music') return json(res, musicList()); // drop a file into assets/audio/music and it joins the playlist
  if (url.pathname === '/api/minigames') return json(res, { boards: mgAllBoards(), counts: mgCounts() });
  if (url.pathname === '/api/minigames/ghost') {
    const g = url.searchParams.get('game') || '', nm = url.searchParams.get('name') || '';
    const row = (mgBoards[g] || []).find((x) => x.name === nm && Array.isArray(x.ghost));
    return json(res, { ghost: row ? row.ghost : null, name: nm, score: row ? row.score : 0, color: row ? row.color : '#19e3ff' });
  }
  let p; try { p = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end('bad request'); return; }
  p = p.replace(/^\/game\/(assets\/)/, '/$1'); // game pages reuse the repo-level assets folder
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(root, p);
  if (p.includes('\0') || !open(p) || !file.startsWith(root + path.sep) || path.basename(file).startsWith('.') || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end('not found'); return; }
  const immutable = /\.(glb|gltf|mp3|ogg|wav|png|jpg|jpeg|webp|woff2)$/i.test(file) || url.pathname.startsWith('/node_modules/three/');
  const cacheHdr = immutable ? 'public, max-age=86400' : 'no-store';
  const type = types[path.extname(file).toLowerCase()] || 'application/octet-stream', size = fs.statSync(file).size, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m && (m[1] || m[2])) { // byte ranges let the browser stream and seek long music files
    let a = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), b = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (a > b || a >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return; }
    res.writeHead(206, { 'Content-Type': type, 'Cache-Control': cacheHdr, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${a}-${b}/${size}`, 'Content-Length': b - a + 1 });
    fs.createReadStream(file, { start: a, end: b }).pipe(res); return;
  }
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cacheHdr, 'Accept-Ranges': 'bytes', 'Content-Length': size });
  fs.createReadStream(file).pipe(res);
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024, perMessageDeflate: false });
wss.on('connection', (ws, req) => {
  try { req?.socket?.setNoDelay?.(true); ws._socket?.setNoDelay?.(true); } catch { /* ignore */ }
  ws.room = null; ws.pid = 0; ws.alive = true; ws.win = Date.now(); ws.cnt = 0;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', (buf) => {
    const now = Date.now(); if (now - ws.win > 1000) { ws.win = now; ws.cnt = 0; } if (++ws.cnt > 1000) return; // generous 120 Hz 8-player LAN ceiling; still blocks runaway spam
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
      case 'srvIn': if (r && r.sim) { const rep = r.sim.applyInput(ws.pid, m.d); if (rep) send(ws, { t: 'srvSnap', d: rep }); else if (m.d && m.d.t === 'ev' && r.pushNow) r.pushNow(); } break; // instant event push on throw/dive/juke!
      case 'up': if (r && r.host !== ws) send(r.host, { t: 'from', id: ws.pid, d: m.d }); break; // lobby messages player -> leader
      case 'to': if (r && r.host === ws) { const p = r.peers.get(m.id); if (p) send(p, { t: 'msg', d: m.d }); } break; // leader -> one player
      case 'all': if (r && r.host === ws && r.peers.size) { const raw = JSON.stringify({ t: 'msg', d: m.d }); for (const p of r.peers.values()) if (p.readyState === 1) p.send(raw); } break; // encode ONCE and blast to all LAN players
      case 'kick': if (r && r.host === ws) { const p = r.peers.get(m.id); if (p) { send(p, { t: 'closed', why: 'kicked' }); leave(p); } } break;
      case 'leave': leave(ws); break;
      case 'mgWatch': ws.mgWatch = true; send(ws, { t: 'mgInit', boards: mgAllBoards(), counts: mgCounts() }); break;
      case 'mgJoin': {
        mgLeave(ws);
        const game = MG_IDS.includes(m.game) ? m.game : null; if (!game) break;
        const gid = nextGid++, name = clean(m.name, 16) || `PLAYER ${gid}`, color = /^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : '#19e3ff';
        const entry = { ws, gid, game, name, color, hole: Number(m.hole) || 0, score: 0, x: 0.5, y: 0.5, dx: 0.5, dy: 0.5 };
        ws.mg = entry; ws.mgWatch = true;
        const rm = mgRooms.get(game);
        const peers = [...rm.values()].map((p) => ({ gid: p.gid, name: p.name, color: p.color, hole: p.hole, score: p.score, x: p.x, y: p.y, dx: p.dx, dy: p.dy }));
        rm.set(gid, entry);
        send(ws, { t: 'mgJoined', gid, game, peers, board: mgBoardPublic(game), counts: mgCounts() });
        const joinRaw = JSON.stringify({ t: 'mgPeer', gid, name, color, hole: entry.hole, score: 0, x: entry.x, y: entry.y, dx: entry.dx, dy: entry.dy });
        for (const p of rm.values()) if (p.ws !== ws && p.ws.readyState === 1) p.ws.send(joinRaw);
        broadcastMgCounts();
        break;
      }
      case 'mgGhost': {
        const g = ws.mg; if (!g) break;
        g.x = Number(m.x) || 0; g.y = Number(m.y) || 0; g.dx = Number(m.dx) || 0; g.dy = Number(m.dy) || 0;
        g.score = Number(m.score) || 0; g.hole = Number(m.hole) || 0;
        const rm = mgRooms.get(g.game); if (!rm || rm.size < 2) break;
        const raw = JSON.stringify({ t: 'mgGhost', gid: g.gid, name: g.name, color: g.color, hole: g.hole, score: g.score, x: g.x, y: g.y, dx: g.dx, dy: g.dy, st: m.st || '' });
        for (const p of rm.values()) if (p.ws !== ws && p.ws.readyState === 1) p.ws.send(raw);
        break;
      }
      case 'mgScore': {
        const game = MG_IDS.includes(m.game) ? m.game : null; if (!game) break;
        const name = clean(m.name, 16) || 'PLAYER', score = Math.max(0, Math.min(999999, Math.round(Number(m.score) || 0)));
        if (score <= 0) break;
        const meta = clean(m.meta, 24), color = /^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : '#19e3ff';
        const ghost = Array.isArray(m.ghost) ? m.ghost.slice(0, 260) : null;
        const list = mgBoards[game] || (mgBoards[game] = []);
        const existing = list.find((e) => !e.bot && e.name.toLowerCase() === name.toLowerCase());
        if (existing) {
          if (score >= existing.score) { existing.score = score; existing.meta = meta; existing.color = color; existing.at = Date.now(); if (ghost) existing.ghost = ghost; }
        } else {
          list.push({ name, score, meta, color, bot: false, at: Date.now(), ghost });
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
