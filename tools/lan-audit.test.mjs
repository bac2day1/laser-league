import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';
import { createSim } from '../game/sim.js';
import { createAuthSystem } from '../server/auth.mjs';

test('eight players share one match, migrate host and promote a spectator', { timeout: process.env.LL_FRAME_AUDIT === '1' ? 240000 : 30000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'disc-lan-'));
  const child = spawn(process.execPath, ['serve.mjs'], {
    cwd: new URL('../', import.meta.url), stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, PORT: '0', LL_BIND_ADDRESS: '127.0.0.1', LL_DATA_DIR: dir, AUTO_UPDATE: '0', PUBLIC_ORIGIN: '', TRUST_PROXY: '0' },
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
  const begins = Promise.all(clients.map(ws => next(ws, 'srvBegin')));
  send(host, { t: 'srvStart', cfg, roster });
  for (const m of await begins) assert.deepEqual(m.roster.map(s => [s.pid, s.charm]), ids.map(pid => [pid, 'diamond']));
  const seats = clients.slice(), samples = seats.map(() => []);
  const positions = seats.map(() => new Set());
  seats.forEach((ws, i) => ws.on('message', buf => {
    const m = JSON.parse(buf);
    if (m.t !== 'srvSnap' || m.d.t !== 's') return;
    assert.equal(m.d.p.length, 8);
    positions[i].add(m.d.p[i].slice(0, 2).join(','));
    samples[i].push([m.d.n, performance.now()]);
  }));
  const input = setInterval(() => seats.forEach((ws, i) => send(ws, { t: 'srvIn', d: { t: 'in', ix: 0, iy: i < 4 ? -1 : 1, ax: 0, ay: -1 } })), 1000 / 60);
  try { await sleep(4000); } finally { clearInterval(input); }
  for (const [i, rows] of samples.entries()) {
    assert.ok(rows.length > 0 && positions[i].size > 1, 'seat did not receive movement');
    assert.ok(rows.slice(1).every(([n], j) => n === rows[j][0] + 1), 'gap in local snapshot stream');
  }
  const gaps = samples.flatMap(rows => rows.slice(1).map(([, time], i) => time - rows[i][1])).sort((a, b) => a - b);
  t.diagnostic(`4s loopback: snapshots/seat ${samples.map(s => s.length)}; p99 arrival gap ${gaps[Math.ceil(gaps.length * .99) - 1].toFixed(1)} ms`);
  const watcher = await connect();
  await request(watcher, { t: 'join', code }, 'spectating');
  const promoted = next(seats[1], 'hostPromoted'), open = next(watcher, 'seatOpen');
  host.close();
  assert.equal((await promoted).hostPid, ids[1]);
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
  sim.setMap('fortress');
  assert.equal(sim.MAP, 'fortress');
  assert.notEqual(sim.mapVer, first);
  const width = sim.GW;
  sim.setGoalW(width + 1);
  sim.setMap('fortress');
  assert.equal(sim.GW, width);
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
