import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';
import { createSim } from '../game/sim.js';
import { leadPass, meetPass, productiveOutlet, unsafeOutlet } from '../game/bot-play.js';
import { createAuthSystem } from '../server/auth.mjs';
import { sweepFields } from '../game/force-fields.js';
import { isUnlocked, loadRecords, setFreePlay, setServerUnlocks } from '../game/records.js';

test('eight players share one match, migrate host and promote a spectator', { timeout: process.env.LL_FRAME_AUDIT === '1' ? 240000 : 30000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'disc-lan-'));
  const child = spawn(process.execPath, ['serve.mjs'], {
    cwd: new URL('../', import.meta.url), stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, PORT: '0', LL_BIND_ADDRESS: '127.0.0.1', LL_DATA_DIR: dir, AUTO_UPDATE: '0', PUBLIC_ORIGIN: '', TRUST_PROXY: '0', TICK_HZ: '120', SNAP_HZ: '60' },
  });
  const clients = [], exit = once(child, 'exit');
  t.after(async () => {
    for (const ws of clients) ws.terminate();
    child.kill(); await exit;
    await rm(dir, { recursive: true, force: true });
  });
  let base;
  for await (const line of createInterface({ input: child.stdout })) {
    const port = /server on http:\/\/localhost:(\d+)/.exec(line)?.[1];
    if (port) { base = `http://127.0.0.1:${port}`; break; }
  }
  assert.ok(base, 'server did not start');
  await t.test('game bookmarks and docs URLs serve the same pages without publishing the archive', async () => {
    for (const name of ['index', 'audit-report', 'charms-direction', 'charms-lighting-lab', 'goal-wrap-pitch', 'goals-pitch', 'lan-readiness', 'pitches']) {
      const page = await readFile(new URL(`../docs/${name}.html`, import.meta.url), 'utf8');
      for (const dir of ['game', 'docs']) {
        const url = `${base}/${dir}/${name}.html`;
        const res = await fetch(url);
        assert.equal(res.status, 200, url);
        assert.equal(await res.text(), page, url);
      }
    }
    const game = await fetch(base + '/game/?view=3d');
    assert.match(await game.text(), /\/game\/arena3d\.js/);
    assert.equal((await fetch(base + '/docs/assets/kk/anims.glb', { method: 'HEAD' })).status, 200);
    assert.equal((await fetch(base + '/docs/archive/props.html')).status, 404);
  });
  const arena = await fetch(base + '/game/arena.json');
  assert.equal(arena.status, 200); assert.equal((await arena.json()).goals.length, 2);
  const password = randomBytes(24).toString('base64url');
  const proxied = await fetch(base + '/api/auth/status', { headers: { 'X-Forwarded-Proto': 'https' } });
  assert.equal((await proxied.json()).canSetUp, false);
  const setup = await fetch(base + '/api/auth/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Practice host', password, confirmPassword: password }) });
  assert.equal(setup.status, 201);
  const cookie = setup.headers.getSetCookie().map(s => s.split(';')[0]).join('; ');
  async function connect(headers = {}) {
    const ws = new WebSocket(base.replace('http:', 'ws:') + '/ws', { origin: base, headers });
    clients.push(ws);
    await once(ws, 'open');
    return ws;
  }
  function next(ws, type) {
    return new Promise((resolve, reject) => {
      const stop = () => { clearTimeout(timer); ws.off('message', onMessage); ws.off('close', closed); };
      const closed = () => { stop(); reject(new Error('Disconnected waiting for ' + type)); };
      const onMessage = buf => { const m = JSON.parse(buf); if (m.t === type || m.t === 'err') { stop(); if (m.t === type) resolve(m); else reject(new Error(m.msg)); } };
      const timer = setTimeout(() => { stop(); reject(new Error('Timed out waiting for ' + type)); }, 5000);
      ws.on('message', onMessage); ws.once('close', closed);
    });
  }
  const send = (ws, m) => ws.send(JSON.stringify(m));
  const request = (ws, m, type) => { const result = next(ws, type); send(ws, m); return result; };
  const cfg = { teamSize: 4, map: 'classic', skill: 0.5 };
  const host = await connect({ Cookie: cookie });
  const { code } = await request(host, { t: 'host', cfg }, 'hosted');
  const ids = [0];
  for (let i = 1; i < 8; i++) ids.push((await request(await connect(), { t: 'join', code }, 'joined')).id);
  const roster = ids.map((pid, i) => ({ pid, slot: i % 4, team: i < 4 ? 'A' : 'B', hero: 'knight', charm: 'diamond' }));
  await request(host, { t: 'srvStart', cfg, roster: roster.slice(1) }, 'err');
  await t.test('new rooms default to Web and broadcast 30 updates per second', async () => {
    const begin = await request(host, { t: 'srvStart', cfg, roster }, 'srvBegin');
    assert.equal(begin.cfg.network, 'web');
    const first = (await next(host, 'srvSnap')).d;
    let last;
    do { last = (await next(host, 'srvSnap')).d; } while (last.n - first.n < 24);
    const hz = (last.n - first.n) / (last.g[6] - first.g[6]);
    assert.ok(Math.abs(hz - 30) < 3, `Web: ${hz} updates/sec`);
    await request(host, { t: 'srvLobby' }, 'srvLobby');
  });
  const begins = Promise.all(clients.map(ws => next(ws, 'srvBegin')));
  send(host, { t: 'srvStart', cfg: { ...cfg, network: 'lan', map: 'horizon' }, roster });
  for (const m of await begins) {
    assert.equal(m.cfg.network, 'lan');
    assert.equal(m.cfg.map, 'horizon');
    assert.deepEqual(m.roster.map(s => [s.pid, s.charm]), ids.map(pid => [pid, 'diamond']));
  }
  const seats = clients.slice(), samples = seats.map(() => []);
  const positions = seats.map(() => new Set());
  seats.forEach((ws, i) => ws.on('message', buf => {
    const m = JSON.parse(buf);
    if (m.t !== 'srvSnap' || m.d.t !== 's') return;
    assert.equal(m.d.p.length, 8);
    positions[i].add(m.d.p[i].slice(0, 2).join(','));
    samples[i].push([m.d.n, performance.now(), m.d.g[6]]);
  }));
  const input = setInterval(() => seats.forEach((ws, i) => send(ws, { t: 'srvIn', d: { t: 'in', ix: 0, iy: i < 4 ? -1 : 1, ax: 0, ay: -1 } })), 1000 / 60);
  try { await sleep(4000); } finally { clearInterval(input); }
  for (const [i, rows] of samples.entries()) {
    assert.ok(rows.length > 0 && positions[i].size > 1, 'seat did not receive movement');
    assert.ok(rows.slice(1).every(([n], j) => n === rows[j][0] + 1), 'gap in local snapshot stream');
    // Three 60 Hz intervals fit the centisecond clock exactly. The median ignores coalesced catch-up ticks.
    const spans = rows.slice(3).map((row, i) => row[2] - rows[i][2]).sort((a, b) => a - b);
    const hz = 3 / spans[Math.floor(spans.length / 2)];
    assert.ok(Math.abs(hz - 60) < 6, `LAN: ${hz} updates/sec`);
  }
  const gaps = samples.flatMap(rows => rows.slice(1).map(([, time], i) => time - rows[i][1])).sort((a, b) => a - b);
  t.diagnostic(`4s loopback: snapshots/seat ${samples.map(s => s.length)}; p99 arrival gap ${gaps[Math.ceil(gaps.length * .99) - 1].toFixed(1)} ms`);
  const watcher = await connect();
  await request(watcher, { t: 'join', code }, 'spectating');
  const promoted = next(seats[1], 'hostPromoted'), open = next(watcher, 'seatOpen');
  host.close();
  const promotion = await promoted;
  assert.equal(promotion.hostPid, ids[1]);
  assert.equal(promotion.cfg.network, 'lan');
  assert.equal((await open).freeSeats, 1);
  const claimed = await request(watcher, { t: 'claimSeat', pick: { name: 'Sub', charm: 'heart' } }, 'seatClaimed');
  assert.equal(claimed.roster.find(s => s.pid === claimed.id)?.charm, 'heart');
  assert.equal((await next(watcher, 'srvSnap')).d.p.length, 8);
  if (process.env.LL_FRAME_AUDIT === '1') {
    const release = next(seats[1], 'srvRoster');
    send(watcher, { t: 'leave' }); await release;
    let tick = 0;
    const move = setInterval(() => {
      tick++;
      for (let i = 1; i < seats.length; i++) {
        send(seats[i], { t: 'srvIn', d: { t: 'in', ix: Math.sin(tick * .009 + i) * .4, iy: i < 4 ? -.9 : .9, ax: 0, ay: i < 4 ? -1 : 1 } });
        if (tick % 120 === i) send(seats[i], { t: 'srvIn', d: { t: 'ev', k: 'down' } });
        if (tick % 120 === i + 52) send(seats[i], { t: 'srvIn', d: { t: 'ev', k: 'up' } });
        if (tick % 150 === i) send(seats[i], { t: 'srvIn', d: { t: 'ev', k: 'boost' } });
      }
    }, 1000 / 60);
    const probe = spawn(process.execPath, ['tools/frame-audit.mjs', base, '--uncapped', '--gate', '--room=' + code],
      { cwd: new URL('../', import.meta.url), stdio: 'inherit' });
    try { assert.equal((await once(probe, 'exit'))[0], 0, 'Live eight-seat Ultra frame gate'); }
    finally { clearInterval(move); probe.kill(); }
  }
});

test('rematch keeps the court; switching maps or resetting a custom goal rebuilds it', async () => {
  const sim = createSim(JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url))));
  const first = sim.mapVer;
  sim.setMap('classic');
  assert.equal(sim.mapVer, first);
  sim.setMap('horizon');
  assert.equal(sim.MAP, 'horizon');
  assert.notEqual(sim.mapVer, first);
  const width = sim.GW;
  sim.setGoalW(width + 1);
  sim.setMap('horizon');
  assert.equal(sim.GW, width);
});

test('Horizon clears the court and allows a direct shot through the former shield', async () => {
  const sim = createSim(JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url))));
  sim.TRAIN = { bots: [], nid: 1 };
  sim.setMap('horizon'); sim.newGame();
  assert.equal(sim.CFG.tunnels, false);
  assert.equal(sim.BLK.length + sim.FIELDS.length + sim.FIELD_POSTS.length + sim.LANES.length, 0);
  assert.equal(sim.POSTS.length, 4);
  Object.assign(sim.disc, { holder: null, x: sim.GW + 0.5, y: -33, vx: 0, vy: -48 });
  for (let i = 0; i < 10; i++) sim.stepSim(1 / 120);
  assert.ok(sim.disc.vy > 0, 'shot should bounce off the goalpost');
  Object.assign(sim.disc, { holder: null, x: 0, y: 0, vx: 0, vy: -48, fromX: 0, fromY: 0, lastTeam: 'A' });
  for (let i = 0; i < 120 && sim.G.mode === 'play'; i++) sim.stepSim(1 / 120);
  assert.equal(sim.G.score.A, 3);
  sim.setMap('classic');
  assert.ok(sim.FIELDS.length && sim.BLK.length && sim.LANES.length && sim.CFG.tunnels);
});

test('malformed account data stays intact and cannot reopen first-time setup', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'disc-store-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'auth.json'), fixture = '{"members":{}}';
  await writeFile(file, fixture);
  const auth = createAuthSystem({ dataDir: dir });
  assert.throws(() => auth.getAuth({ headers: {} }), { status: 503 });
  assert.equal(await readFile(file, 'utf8'), fixture);
  assert.deepEqual(await readdir(dir), ['auth.json']);
});

test('server unlocks include guests and late joiners, but never become profile grants', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'disc-unlocks-'));
  let auth = createAuthSystem({ dataDir: dir });
  const server = createServer((req, res) => auth.handle(req, res, new URL(req.url, 'http://localhost')));
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await rm(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (path, cookie, body, method = body ? 'POST' : 'GET') => fetch(base + path, {
    method, headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const cookies = r => r.headers.getSetCookie().map(s => s.split(';')[0]).join('; ');
  let guest = cookies(await request('/api/auth/status', ''));
  const password = randomBytes(24).toString('base64url');
  const setup = await request('/api/auth/setup', '', { name: 'Host', password, confirmPassword: password });
  assert.equal(setup.status, 201);
  const admin = cookies(setup), id = (await setup.json()).member.id;
  const toggle = (cookie, enabled) => request('/api/admin/arena/server-unlocks', cookie, { enabled });
  const status = async cookie => (await request('/api/auth/status', cookie)).json();
  assert.equal((await toggle(guest, true)).status, 403);
  assert.equal((await toggle(admin, 'false')).status, 400);
  assert.equal((await status(guest)).serverUnlocks, false);
  assert.equal((await request(`/api/auth/members/${id}/unlocks`, admin, { granted: true })).status, 200);
  assert.equal((await (await toggle(admin, true)).json()).serverUnlocks, true);
  assert.equal((await status('')).serverUnlocks, true);
  assert.equal((await (await request('/api/account/server-unlocks', guest)).json()).serverUnlocks, true);
  const loadout = { hero: 'star-mira', customLook: 'vyro-1b02051308b' };
  const saved = await request('/api/account/profile', guest, { loadout, records: { xp: 400, freePlay: true } }, 'PUT');
  assert.equal(saved.status, 200); guest = cookies(saved);
  assert.equal((await toggle(admin, false)).status, 200);
  assert.equal((await status(guest)).serverUnlocks, false);
  const { records, loadout: restored } = (await status(guest)).profile;
  assert.equal(restored.customLook, loadout.customLook);
  assert.equal(records.xp, 400); assert.equal(records.freePlay, false);
  assert.equal((await toggle(admin, true)).status, 200);
  auth = createAuthSystem({ dataDir: dir });
  const restarted = await status(admin);
  assert.equal(restarted.serverUnlocks, false);
  assert.equal(restarted.member.allUnlocksGranted, true);
});

test('server free play opens rewards without earning them or replacing a personal grant', t => {
  t.after(() => { setServerUnlocks(false); setFreePlay(false); });
  setFreePlay(false);
  assert.equal(isUnlocked('title', 'sniper'), false);
  setServerUnlocks(true);
  assert.equal(isUnlocked('title', 'sniper'), true);
  assert.equal(loadRecords().freePlay, false);
  setServerUnlocks(false);
  assert.equal(isUnlocked('title', 'sniper'), false);
  setFreePlay(true); setServerUnlocks(true); setServerUnlocks(false);
  assert.equal(isUnlocked('title', 'sniper'), true);
});

test('field contact matches the glass in both directions on every court, including side windows', async () => {
  const sim = createSim(JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url))));
  const r = sim.SP.dr;
  for (const map of sim.MAPS) {
    sim.setMap(map.id);
    for (const f of sim.FIELDS) {
      for (const sign of [-1, 1]) {
        const path = distance => f.alongX ? [f.cx, f.cy + sign * distance] : [f.cx + sign * distance, f.cy];
        const start = path(3);
        assert.equal(sweepFields(sim.FIELDS, ...start, ...path(r + 0.001), r), null, `${map.id}: early hit`);
        const hit = sweepFields(sim.FIELDS, ...start, ...path(-3), r);
        assert.equal(hit?.b, f, `${map.id}: missed glass`);
        assert.ok(Math.abs((f.alongX ? hit.py - f.cy : hit.px - f.cx) - sign * r) < 1e-8);
      }
    }
  }
  sim.setMap('ricochet');
  const { cy } = sim.BARR[0], edge = sim.BARR.find(f => f.cy === cy && f.cx > 0).bounds[0] - r;
  assert.ok(edge > 1.7, 'the carried rim has clearance between the split uprights');
  const throughSlot = x => sweepFields(sim.FIELDS, x, cy - 4, x, cy + 4, r);
  assert.equal(throughSlot(edge - 0.001), null);
  const clip = throughSlot(edge + 0.001);
  assert.equal(clip?.b.key, 'fieldpost');
  assert.ok(clip.nx < -0.9 && clip.ny < 0, 'glancing the rounded corner should not reverse the shot head-on');
});

test('a fast loose disc only bounces and ripples at the glass, not within the former padded hitbox', async () => {
  const contacts = [];
  const sim = createSim(JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url))), {
    onSfx: (name, x, y) => { if (name === 'fieldContact') contacts.push([x, y]); },
  });
  sim.setMap('hyperlane'); sim.newGame(); sim.G.mode = 'play';
  const glass = sim.BARR.find(f => f.key === 'midgate'), disc = sim.disc;
  assert.equal(sim.reelFree(3, glass.cy, sim.SP.pr), true);
  assert.equal(sim.reelFree(glass.width / 2, glass.cy, sim.SP.pr), false);
  Object.assign(disc, { x: 3, y: -0.95, vx: 0, vy: 60, frozen: false, holder: null });
  sim.stepSim(1 / 120);
  assert.ok(disc.vy > 0 && disc.y < -disc.r); assert.deepEqual(contacts, []);
  sim.stepSim(1 / 120);
  assert.ok(disc.vy < 0 && disc.y <= -disc.r);
  assert.deepEqual(contacts, [[3, 0]]);
});

test('a player can carry up to the pane, then cross it without taking the disc through', async () => {
  const sim = createSim(JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url))));
  sim.TRAIN = { bots: [], nid: 1 }; sim.setMap('hyperlane'); sim.newGame();
  const p = sim.ME(), d = sim.disc;
  Object.assign(p, { x: 2, y: -1.5, aimx: 0, aimy: 1, inx: 0, iny: 0 });
  Object.assign(d, { holder: p, x: p.x, y: p.y + p.r + d.r - 0.05 });
  sim.stepSim(1 / 120);
  assert.equal(d.holder, p, '5 cm of visible clearance must not strip the disc');
  p.iny = 1;
  for (let i = 0; i < 45; i++) sim.stepSim(1 / 120);
  assert.ok(p.y > 0, 'the player crossed the glass');
  assert.equal(d.holder, null); assert.ok(d.y <= -d.r && d.vy < 0);
});

test('remote stick preserves analog travel and cannot exceed unit length; sub inherits lobby difficulty', async () => {
  const sim = createSim(JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url))));
  const roster = Array.from({ length: 8 }, (_, i) => ({ pid: i === 1 ? 7 : null, slot: i % 4, team: i < 4 ? 'A' : 'B', hero: 'knight' }));
  sim.startDedicated({ roster, teamSize: 4, skill: 0.5 });
  const player = sim.P[1];
  for (const [x, y, length] of [[0.3, 0.4, 0.5], [1, 1, 1]]) {
    sim.applyInput(7, { t: 'in', ix: x, iy: y });
    sim.stepSim(1 / 120);
    assert.ok(Math.abs(Math.hypot(player.inx, player.iny) - length) < 1e-10);
  }
  sim.dropPlayer(7);
  assert.equal(player.skill, sim.P[2].skill);
  assert.equal(player.lg, sim.P[2].lg);
});

test('a full-stick sprint covers ground immediately and still brakes within one step', async () => {
  const arena = JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url)));
  for (const fps of [30, 60, 120]) for (const carry of [false, true]) {
    const sim = createSim(arena);
    sim.startDedicated({ map: 'horizon', teamSize: 1, roster: [
      { pid: 7, team: 'A', slot: 0 }, { pid: 8, team: 'B', slot: 0 },
    ] });
    sim.G.mode = 'play';
    sim.CFG.lanes = false;
    const p = sim.P[0], start = p.y;
    if (carry) Object.assign(sim.disc, { holder: p, x: p.x, y: p.y, lastTeam: p.team });
    sim.applyInput(7, { t: 'in', iy: -1, ay: -1 });
    for (let i = 0; i < fps; i++) sim.stepSim(1 / fps);
    const distance = start - p.y;
    assert.ok(Math.abs(distance - (carry ? 11 : 11.55)) < .1, `${fps} Hz: ${distance} traveled`);
    sim.applyInput(7, { t: 'in', iy: 1, ay: 1 });
    for (let i = 0; i < fps / 10; i++) sim.stepSim(1 / fps);
    assert.ok(p.vy > 0 && start - p.y - distance < .5, 'fast reversal without coasting');
  }
});

test('a solo bot contests the opening disc and recovers a loose disc in its own end', async () => {
  const arena = JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url)));
  for (const skill of [2, .5, 0, -.35]) {
    const sim = createSim(arena);
    sim.startDedicated({ map: 'horizon', skill, teamSize: 1, roster: [
      { pid: 7, team: 'A', slot: 0 }, { team: 'B', slot: 0 },
    ] });
    const bot = sim.P[1];
    for (let i = 0; i < 840 && !sim.disc.holder; i++) sim.stepSim(1 / 120);
    assert.equal(sim.disc.holder, bot, `opening rush: ${skill}`);
    Object.assign(sim.disc, { holder: null, x: 0, y: -18, vx: 0, vy: 0, lastTeam: null });
    for (let i = 0; i < 480 && !sim.disc.holder; i++) sim.stepSim(1 / 120);
    assert.equal(sim.disc.holder, bot, `defensive recovery: ${skill}`);
  }
});

test('kickoff leaves open running lanes and keeps everyone in front of the posts', async () => {
  const arena = JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url)));
  const sim = createSim(arena);
  for (const { id: map } of sim.MAPS) for (const teamSize of [1, 2, 3, 4]) {
    const roster = Array.from({ length: teamSize * 2 }, (_, i) => ({ team: i < teamSize ? 'A' : 'B', slot: i % teamSize }));
    sim.startDedicated({ map, teamSize, roster });
    for (const p of sim.P) {
      assert.ok(Math.abs(p.y) < sim.GY - 2 && sim.reelFree(p.x, p.y, 1.5), map);
      if (p.role !== 'goalie') {
        assert.ok(Math.abs(p.y) < 27, map);
        for (let d = 0; d <= 9; d += .25) assert.ok(sim.reelFree(p.x, p.y - Math.sign(p.y) * d, 1.15), `${map}: blocked lane for ${p.team}${p.slot}`);
      }
      const opposite = sim.P.find(q => q.team !== p.team && q.slot === p.slot);
      assert.ok(p.x + opposite.x === 0 && p.y + opposite.y === 0);
    }
    const startX = sim.disc.x;
    for (let i = 0; i < 103; i++) sim.stepSim(1 / 60);
    assert.equal(sim.disc.y, 0, `${map}: glass knocked the faceoff disc toward one side`);
    assert.equal(sim.disc.x, startX);
  }
});

test('a carrier clears both outer Ricochet posts without turning back into the shield', async () => {
  const arena = JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url)));
  for (const side of [-1, 1]) {
    const sim = createSim(arena);
    sim.startDedicated({ map: 'ricochet', skill: .5, teamSize: 2, roster: [
      { team: 'A', slot: 0, pid: 1 }, { team: 'A', slot: 1 },
      { team: 'B', slot: 0, pid: 2 }, { team: 'B', slot: 1, pid: 3 },
    ] });
    sim.G.mode = 'play';
    const p = sim.P[1];
    // Keep the goalkeeper out of passing range to isolate the carrier's route.
    Object.assign(sim.P[0], { x: 0, y: -12 });
    Object.assign(p, { x: side * 6.2, y: 31.05, aimx: side, aimy: 0 });
    Object.assign(sim.disc, { x: p.x + side, y: p.y, lastTeam: p.team, holder: p });
    for (let i = 0; i < 240 && p.y > 26; i++) sim.stepSim(1 / 120);
    assert.ok(p.y <= 26 && p.x * side > 6.7);
    assert.equal(sim.disc.holder, p);
  }
});

test('an unmarked carrier cuts around the Ricochet bumper instead of circling inside the tunnel', async () => {
  const arena = JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url)));
  const sim = createSim(arena);
  sim.startDedicated({ map: 'ricochet', skill: 2, teamSize: 2, roster: [
    { team: 'A', slot: 0, pid: 1 }, { team: 'A', slot: 1 },
    { team: 'B', slot: 0, pid: 2 }, { team: 'B', slot: 1, pid: 3 },
  ] });
  sim.G.mode = 'play';
  const p = sim.P[1];
  Object.assign(p, { x: 14, y: 0, aimx: 0, aimy: -1 });
  Object.assign(sim.disc, { x: 14, y: -1, holder: p, lastTeam: p.team });
  for (let i = 0; i < 300 && p.y > -8; i++) sim.stepSim(1 / 120);
  assert.ok(p.y <= -8);
  assert.equal(sim.disc.holder, p);
});

test('a keeper can complete a clearance when every field teammate is out of range', async () => {
  const arena = JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url)));
  for (const map of ['horizon', 'ricochet']) {
    const sim = createSim(arena);
    sim.startDedicated({ map, skill: 2, teamSize: 2, roster: [
      { team: 'A', slot: 0 }, { team: 'A', slot: 1, pid: 1 },
      { team: 'B', slot: 0, pid: 2 }, { team: 'B', slot: 1, pid: 3 },
    ] });
    sim.G.mode = 'play';
    const [keeper, mate] = sim.P;
    Object.assign(keeper, { x: 2, y: 33, aimx: 1, aimy: 0 });
    Object.assign(mate, { x: -12, y: -17 });
    Object.assign(sim.disc, { x: 3, y: 33, holder: keeper, lastTeam: 'A' });
    for (let i = 0; i < 360 && sim.disc.holder === keeper; i++) sim.stepSim(1 / 120);
    assert.equal(sim.disc.thrower, keeper, map);
    assert.ok(sim.disc.vy < -20, map);
    assert.equal(sim.disc.fieldAt, undefined, map);
  }
});

test('an elite keeper absorbs a Solar shot before countering, without skipping the catch', async () => {
  const arena = JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url)));
  for (const skill of [2, .5]) {
    const sim = createSim(arena);
    sim.startDedicated({ map: 'horizon', skill, teamSize: 2, roster: [
      { team: 'A', slot: 0 }, { team: 'A', slot: 1, pid: 1 },
      { team: 'B', slot: 0, pid: 2 }, { team: 'B', slot: 1, pid: 3 },
    ] });
    const [keeper, mate, opponent, shooter] = sim.P;
    Object.assign(keeper, { x: 0, y: 34, aimx: 0, aimy: -1 });
    Object.assign(mate, { x: 12, y: 19 });
    Object.assign(opponent, { x: 5, y: -32 });
    Object.assign(shooter, { x: -12, y: 5 });
    Object.assign(sim.disc, { x: 0, y: 16, vx: 0, vy: 68, overcharge: 2, lastTeam: 'B', thrower: shooter, throwT: .35 });
    sim.G.mode = 'play';
    for (let i = 0; i < 40; i++) sim.stepSim(1 / 120);
    assert.equal(sim.disc.holder, keeper);
    assert.equal(keeper.freeSolar, true);
    assert.equal(sim.MT.save.A, 1);
    for (let i = 0; i < 72 && sim.disc.holder; i++) sim.stepSim(1 / 120);
    assert.equal(sim.disc.thrower, keeper);
    assert.equal(sim.disc.overcharge, 2);
    assert.ok(sim.disc.vy < -60);
  }
});

test('a temporarily stunned player blocks the pass lane only while still down', () => {
  const p = { x: 0, y: 0, r: .7, team: 'A' }, mate = { x: 14, y: 0 };
  const other = { x: 8, y: .85, team: 'B', r: .7, stun: .4 };
  const blocked = () => unsafeOutlet(p, mate, [p, mate, other], mate.x, mate.y, 32, .4);
  assert.equal(blocked(), true);
  other.stun = .03;
  assert.equal(blocked(), false);
});

test('a cross-court lead meets the runner in stride despite opposing lateral momentum', () => {
  const p = { x: -8, y: 9, vx: 1, vy: 8, r: .7 };
  const runner = { x: 7, y: 7, vx: 0, vy: -8, r: .7 };
  for (const speed of [31, 54, 72]) {
    const { ax, ay } = leadPass(p, runner, speed, .4);
    const disc = { x: p.x + ax * 1.25, y: p.y + ay * 1.25, vx: p.vx * .8 + ax * speed, vy: p.vy * .8 + ay * speed, r: .4 };
    const meet = meetPass(runner, disc);
    assert.ok(meet.onLine && meet.runY < runner.y);
    const t = (runner.x - disc.x) / disc.vx;
    assert.ok(Math.abs(disc.y + disc.vy * t - runner.y - runner.vy * t) < .3);
    assert.equal(meetPass(runner, { ...disc, x: 18, y: -12 }), null);
  }
});

test('a hot possession favors a cut or a weak-side finish over repeated lateral returns', () => {
  const back = { x: -7, y: 0 };
  const p = { god: true, x: 5, y: 0, gotFrom: back, oneTimerAt: 2, chainCount: 3, imm: 1 };
  assert.equal(productiveOutlet(p, back, -1, 2.1, -36), false);
  assert.equal(productiveOutlet({ ...p, god: false }, back, -1, 2.1, -36), false);
  assert.equal(productiveOutlet(p, { x: -7, y: -6 }, -1, 2.1, -36), true);
  assert.equal(productiveOutlet({ ...p, y: -21 }, { x: -7, y: -20 }, -1, 2.1, -36), true);
  assert.equal(productiveOutlet(p, back, -1, 2.6, -36), true);
});

test('dedicated dive hits stun the target and transfer the disc only on a strip', async () => {
  const arena = JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url)));
  for (const outcome of ['strip', 'tackle', 'immune', 'juke', 'home']) {
    const sim = createSim(arena);
    sim.startDedicated({ map: 'horizon', teamSize: 1, roster: [
      { pid: 7, team: 'A', slot: 0 }, { pid: 8, team: 'B', slot: 0 },
    ] });
    const [diver, target] = sim.P;
    sim.G.mode = 'play';
    const y = outcome === 'home' ? -sim.BUBBLE_Y : 0;
    Object.assign(diver, { x: 0, y: y + 1.43, aimx: 0, aimy: -1 });
    Object.assign(target, { x: 0, y, aimx: 0, aimy: -1 });
    if (outcome === 'tackle') Object.assign(sim.disc, { x: 8, y: 0 });
    else {
      Object.assign(sim.disc, { x: 0, y: y - .6, holder: null });
      sim.stepSim(1 / 120);
      assert.equal(sim.disc.holder, target);
      target.imm = 0;
      sim.disc.chain = 2;
      if (outcome === 'immune') target.imm = .3;
      if (outcome === 'juke') target.jukeT = .16;
    }
    sim.doBoost(diver);
    sim.stepSim(1 / 120);
    const hit = outcome === 'strip' || outcome === 'tackle';
    const snapshot = sim.snapOut();
    assert.equal(snapshot.p[1][6] > 0, hit, outcome);
    assert.equal(snapshot.moves?.find(([i]) => i === 0)?.[1], hit ? outcome : undefined);
    assert.equal(snapshot.d[4], outcome === 'strip' ? 0 : outcome === 'tackle' ? -1 : 1, outcome);
    if (outcome === 'strip') {
      assert.equal(sim.disc.lastTeam, 'A');
      assert.equal(sim.disc.chain, 0);
      assert.ok(diver.imm > 0);
      assert.equal(sim.MT.steal.A, 1);
      assert.equal(snapshot.ps[0][4], 1);
      for (let i = 0; i < 30; i++) sim.stepSim(1 / 120);
      assert.equal(sim.disc.holder, diver);
      assert.equal(sim.MT.stun.A, 1);
      for (let i = 0; i < 30; i++) sim.stepSim(1 / 120);
      sim.doBoost(diver);
      assert.ok(diver.jukeT > 0, 'after a clean strip the next plant unlocks a cut');
    }
  }
});

test('online defenders recover from a juke and never carry the stumble into the next round', async () => {
  const sim = createSim(JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url))));
  sim.startDedicated({ map: 'classic', teamSize: 1, roster: [
    { pid: 7, team: 'A', slot: 0 }, { pid: 8, team: 'B', slot: 0 },
  ] });
  const [carrier, defender] = sim.P;
  sim.G.mode = 'play';
  Object.assign(carrier, { x: 1, y: 12, inx: 0, iny: -1 });
  Object.assign(defender, { x: 4, y: 12, vx: -15, vy: 0, boostT: .2 });
  Object.assign(sim.disc, { holder: carrier, x: 1, y: 11 });
  sim.doBoost(carrier);
  const remaining = () => sim.snapOut().p[1][24];
  assert.ok(remaining() > 0);
  for (let i = 0; i < 120; i++) sim.stepSim(1 / 120);
  assert.equal(remaining(), 0);
  defender.slipT = 0.5;
  sim.resetRound(1);
  assert.equal(remaining(), 0);
});

test('loaded runners have clearance around the shields and through both tunnel exits', async () => {
  const sim = createSim(JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url))));
  const roster = [{ team: 'A', slot: 0 }, { team: 'B', slot: 0 }];
  for (const { id: map, tunnels, barrW } of sim.MAPS) {
    sim.startDedicated({ map, roster, teamSize: 1 });
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      if (barrW) for (let y = 24; y <= 32; y += .25) {
        assert.ok(sim.reelFree(sx * (barrW + 2.6), sy * y, 1.15, true), `${map} shield`);
      }
      if (!tunnels) continue;
      for (let y = 0; y <= 12; y += .25) {
        assert.ok(sim.reelFree(sx * 20, sy * y, 1.15, true), `${map} tunnel at ${y}`);
      }
    }
  }
});

test('a clean cut needs a landing and plant, and cannot freeze a nearby stationary defender', async () => {
  const sim = createSim(JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url))));
  sim.startDedicated({ map: 'horizon', teamSize: 1, roster: [
    { team: 'A', slot: 0, pid: 1 }, { team: 'B', slot: 0, pid: 2 },
  ] });
  sim.G.mode = 'play';
  const [p, defender] = sim.P;
  Object.assign(p, { x: 0, y: 10, inx: 1, iny: 0 });
  Object.assign(defender, { x: 0, y: 7 });
  Object.assign(sim.disc, { holder: p, x: 0, y: 9 });
  sim.doBoost(p);
  assert.equal(defender.slipT, 0);
  for (let i = 0; i < 36; i++) sim.stepSim(1 / 120);
  sim.doBoost(p);
  assert.equal(p.jukeT, 0);
  for (let i = 0; i < 30; i++) sim.stepSim(1 / 120);
  sim.doBoost(p);
  assert.ok(p.jukeT > 0);
});

test('a midfield turnover sends two defenders goal-side on separate lanes, not after the disc', async () => {
  const arena = JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url)));
  for (const team of ['A', 'B']) {
    const sim = createSim(arena), sign = team === 'A' ? 1 : -1;
    const roster = Array.from({ length: 8 }, (_, i) => {
      const side = i < 4 ? 'A' : 'B';
      return { team: side, slot: i % 4, pid: side === team ? i + 1 : null };
    });
    sim.startDedicated({ map: 'horizon', teamSize: 4, skill: 2, roster });
    sim.G.mode = 'play';
    const attackers = sim.P.filter(p => p.team === team), defenders = sim.P.filter(p => p.team !== team);
    Object.assign(sim.disc, { holder: defenders[2], x: defenders[2].x, y: defenders[2].y });
    sim.stepSim(1 / 60);
    const spots = [[0, 33], [0, 0], [9, -9], [-9, 0], [0, -33], [-3, 1], [-6, -1], [7, 2]];
    [...attackers, ...defenders].forEach((p, i) => Object.assign(p, { x: spots[i][0], y: spots[i][1] * sign, vx: 0, vy: 0 }));
    Object.assign(sim.disc, { holder: attackers[1], lastTeam: team, x: 0, y: 0 });
    attackers[1].imm = .78;
    for (let i = 0; i < 42; i++) sim.stepSim(1 / 60);
    assert.ok(defenders[2].y * sign < -6 && defenders[3].y * sign < -4);
    assert.ok(defenders[3].x - defenders[2].x > 6);
    assert.ok(Math.hypot(defenders[1].x, defenders[1].y) < 4);
    assert.ok(defenders[0].y * sign < -30);
  }
});

test('a teammate tackles the on-ball defender and rolls into space for a return pass', async () => {
  const sim = createSim(JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url))));
  const roster = Array.from({ length: 8 }, (_, i) => ({ team: i < 4 ? 'A' : 'B', slot: i % 4, pid: i === 2 ? null : i+1 }));
  sim.startDedicated({ map: 'horizon', skill: 2, teamSize: 4, roster });
  sim.G.mode = 'play';
  const spots = [[0, 33], [0, 1], [3, -3], [-9, -12], [0, -33], [0, -3.5], [15, -10], [-15, -14]];
  sim.P.forEach((p, i) => Object.assign(p, { x: spots[i][0], y: spots[i][1] }));
  Object.assign(sim.disc, { holder: sim.P[1], lastTeam: 'A', x: 0, y: 0 });
  for (let i = 0; i < 60; i++) sim.stepSim(1 / 60);
  assert.ok(sim.P[5].stun > 0);
  assert.ok(sim.P[2].y < -6 && sim.P[2].vy < 0);
  assert.equal(sim.disc.holder, sim.P[1]);
});

test('keepers move early on diagonal long shots and stay home when the far team protects possession', async () => {
  const arena = JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url)));
  for (const side of [1, -1]) {
    const sim = createSim(arena);
    sim.startDedicated({ map: 'horizon', skill: 2, teamSize: 2, roster: [
      { team: 'A', slot: 0 }, { team: 'A', slot: 1, pid: 1 },
      { team: 'B', slot: 0, pid: 2 }, { team: 'B', slot: 1, pid: 3 },
    ] });
    sim.G.mode = 'play';
    const [keeper, mate, rival, shooter] = sim.P;
    Object.assign(mate, { x: -15, y: 10 });
    Object.assign(sim.disc, { holder: rival, x: rival.x, y: rival.y, lastTeam: 'B' });
    for (let i = 0; i < 120; i++) sim.stepSim(1 / 60);
    assert.ok(keeper.y > 30, 'opponent possession cannot pull the keeper out of goal');
    const speed = 52 / Math.hypot(26, 11.9);
    Object.assign(sim.disc, { holder: null, thrower: shooter, throwT: 0, x: 14 * side, y: sim.GY - 26, vx: -11.9 * speed * side, vy: 26 * speed });
    for (let i = 0; i < 16; i++) sim.stepSim(1 / 60);
    assert.ok(keeper.x * side > .5, 'keeper must move toward the flight path before the disc is close');
    for (let i = 0; i < 35; i++) sim.stepSim(1 / 60);
    assert.equal(sim.G.score.B, 0);
  }
});

test('dedicated throws use the charged aim sweep, not a spin value from the client', async () => {
  const arena = JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url)));
  function shoot(rate, intervals, { ticks = 60, settle = 0, legacySpin, cancel = false } = {}) {
    const sim = createSim(arena);
    sim.startDedicated({ map: 'hyperlane', teamSize: 1, roster: [
      { pid: 7, team: 'A', slot: 0 }, { pid: 8, team: 'B', slot: 0 },
    ] });
    const p = sim.P[0], d = sim.disc, dt = 1 / 120;
    const tick = () => sim.stepSim(dt);
    const event = k => sim.applyInput(7, { t: 'ev', k });
    const aim = a => sim.applyInput(7, { t: 'in', ax: +Math.cos(a).toFixed(3), ay: +Math.sin(a).toFixed(3), sp: legacySpin });
    sim.G.mode = 'play';
    Object.assign(p, { x: 2, y: 12, vx: 0, vy: 0 });
    Object.assign(d, { holder: p, x: p.x, y: p.y });
    const start = Math.PI - 0.05; // Cross the angle wrap during a rightward sweep.
    aim(start); tick(); event('down');
    let sample = 0, next = intervals[0];
    for (let i = 1; i <= ticks; i++) {
      if (i === next || i === ticks) {
        aim(start + rate * i * dt);
        next += intervals[++sample % intervals.length];
      }
      tick();
    }
    if (cancel) { event('cancel'); event('down'); }
    for (let i = 0; i < settle; i++) tick();
    assert.equal(d.holder, p);
    event('up'); tick();
    assert.equal(d.holder, null);
    const release = sim.snapOut().moves.find(([, kind]) => kind === 'throw');
    assert.equal(release[0], 0);
    assert.equal(release[2].aim, Math.atan2(p.aimx, p.aimy));
    assert.equal(sim.snapOut().moves, undefined, 'a release animation must not repeat on the next snapshot');
    return d.spin;
  }
  assert.equal(shoot(0, [2], { legacySpin: 0.8 }), 0, 'steady aim from an older client stays straight');
  const spin = shoot(0.55, [1]);
  assert.ok(spin > 0.3 && spin < 0.6, 'a gentle sweep produces a partial curve');
  assert.ok(Math.abs(spin + shoot(-0.55, [2])) < 0.02, 'opposite sweeps bend equally in opposite directions');
  assert.ok(Math.abs(spin - shoot(0.55, [2, 6, 4], { settle: 24 })) < 0.03, 'uneven input spacing and a short pause preserve the curve');
  assert.equal(shoot(1.5, [2], { ticks: 8 }), 0, 'a quick tap remains a straight toss');
  assert.equal(shoot(0.55, [2], { cancel: true, settle: 24 }), 0, 'a cancelled charge does not lend spin to the next throw');
});
