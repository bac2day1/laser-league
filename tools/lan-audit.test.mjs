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
  const saved = await request('/api/account/profile', guest, { records: { xp: 400, freePlay: true } }, 'PUT');
  assert.equal(saved.status, 200); guest = cookies(saved);
  assert.equal((await toggle(admin, false)).status, 200);
  assert.equal((await status(guest)).serverUnlocks, false);
  const records = (await status(guest)).profile.records;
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
  const { cy } = sim.BARR[0], edge = 1.85 - 0.25 - 0.04 - r;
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

test('online defenders recover from a juke and never carry the stumble into the next round', async () => {
  const sim = createSim(JSON.parse(await readFile(new URL('../game/arena.json', import.meta.url))));
  sim.startDedicated({ map: 'classic', teamSize: 1, roster: [
    { pid: 7, team: 'A', slot: 0 }, { pid: 8, team: 'B', slot: 0 },
  ] });
  const [carrier, defender] = sim.P;
  sim.G.mode = 'play';
  Object.assign(carrier, { x: 1, y: 12 });
  Object.assign(defender, { x: 4, y: 12 });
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
