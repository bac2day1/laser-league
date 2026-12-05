import { Game, PHASE } from '../shared/sim.js';
import { DISC, throwSpeed, moveDisc } from '../shared/disc.js';
import { createBot } from '../shared/bots.js';

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
const g = new Game({ mapId: 'disc1', mode: 'disc', seed: 1, winRounds: 1 });
g.setupMatch([0, 1].map((t) => ({ team: t, name: 'b', bot: createBot(0, 'disc') })));
const map = g.map;
// 1. tap vs hold speeds
ok(throwSpeed(0.05) === DISC.PASS_SPEED, 'tap = pass speed ' + throwSpeed(0.05));
ok(throwSpeed(DISC.CHARGE_T) === DISC.THROW_MAX, 'full charge = max ' + throwSpeed(DISC.CHARGE_T));
ok(throwSpeed(0.4) > DISC.THROW_MIN && throwSpeed(0.4) < DISC.THROW_MAX, 'mid charge between ' + throwSpeed(0.4).toFixed(0));
// 2. wall bounce loses energy
const d = { x: 900, y: 1700, vx: 0, vy: 0 };
d.x = 40; d.y = 1700; d.vx = -1000; d.vy = 0; // into the left wall region
const before = Math.hypot(d.vx, d.vy);
for (let i = 0; i < 20; i++) moveDisc(map, d, 1 / 60);
ok(Math.hypot(d.vx, d.vy) < before * 0.8 && d.vx > 0, 'wall bounce keeps ~70% energy: ' + Math.hypot(d.vx, d.vy).toFixed(0) + ' from ' + before);
// 3. no tunnelling at max speed through a bar (disc1 flank bar near x=430, y=1700)
const t = { x: 100, y: 1200, vx: 2000, vy: 0 };
let crossed = false;
for (let i = 0; i < 90; i++) { moveDisc(map, t, 1 / 60); if (t.x > 520) crossed = true; }
ok(!crossed, 'bar blocks a max-speed disc (x=' + t.x.toFixed(0) + ')');
// 4. goal mouth scores, behind the net does not
const cx = map.w / 2, hwTest = map.goalW / 2;
const shoot = (x, y, vx, vy) => { g.setupMatch([0, 1].map((tm) => ({ team: tm, name: 'b', bot: createBot(0, 'disc') }))); g.phase = PHASE.ROUND; g.disc.x = x; g.disc.y = y; g.disc.vx = vx; g.disc.vy = vy; g.disc.owner = -1; for (const p of g.players) { p.x = 100; p.y = 1700; p.stun = 99; } const tr = []; for (let i = 0; i < 240; i++) { g.step(); if (i % 12 === 0) tr.push(g.disc.x.toFixed(0) + ',' + g.disc.y.toFixed(0)); } if (process.env.TRACE) console.log(tr.join(' ')); return g.score.slice(); };
let s = shoot(cx + 250, 700, -450, -1200);
ok(s[0] >= 2 && s[1] === 0, 'shot up the middle scores for team 0: ' + s);
s = shoot(cx - 250, 2700, 450, 1200);
ok(s[1] >= 2 && s[0] === 0, 'shot down the middle scores for team 1: ' + s);
s = shoot(cx + 400, 1000, 0, -1200);
ok(s[0] === 0 && s[1] === 0, 'wide shot does not score: ' + s);
s = shoot(cx + 400, 120, 0, 600);
ok(s[0] === 0 && s[1] === 0, 'disc behind the net does not score: ' + s);
// 5. bodies are solid
{ g.setupMatch([0, 0, 1, 1].map((tm) => ({ team: tm, name: 'b', bot: createBot(0, 'disc') }))); g.phase = PHASE.ROUND; for (const p of g.players) { p.x = 900; p.y = 1700; } g.players[0].x = 880; for (let i = 0; i < 5; i++) g.step(); let min = 1e9; const ps = g.players; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) min = Math.min(min, Math.hypot(ps[i].x - ps[j].x, ps[i].y - ps[j].y)); ok(min > 26, 'stacked players are pushed apart, min gap ' + min.toFixed(1)); }
// 6. the goal barrier blocks a straight shot but a player walks through it
s = shoot(cx, 1000, 0, -1200);
ok(s[0] === 0 && s[1] === 0, 'barrier stops a dead-centre shot: ' + s);
{ g.setupMatch([0, 1].map((tm) => ({ team: tm, name: 'b', bot: createBot(0, 'disc') }))); g.phase = PHASE.ROUND; for (const o of g.players) { o.x = 100; o.y = 1700; o.stun = 99; } const p = g.players[0]; p.stun = 0; p.x = cx; p.y = 700; p.stun = 0; p.vx = 0; p.vy = -300; p.bot = { think(g2, q) { q.inp.ax = 0; q.inp.ay = -127; q.inp.btn = 0; }, reset() {} }; for (let i = 0; i < 60; i++) g.step(); ok(p.y < 600, 'player passes through the barrier, y=' + p.y.toFixed(0)); }
// 7. only the front of the goal scores
s = shoot(cx, 100, 0, 0);
ok(s[0] === 0 && s[1] === 0, 'a disc sitting behind the net does not score: ' + s);
s = shoot(cx, 100, 0, 300);
ok(s[0] === 0 && s[1] === 0, 'a disc pushed at the net from behind does not score: ' + s);
s = shoot(cx + hwTest + 40, 250, -400, 0);
ok(s[0] === 0 && s[1] === 0, 'a disc hitting the side of the cage does not score: ' + s);
s = shoot(cx, 3300, 0, -300);
ok(s[0] === 0 && s[1] === 0, 'a disc behind the bottom net does not score: ' + s);
console.log(fails ? 'FAILED ' + fails : 'ALL OK');
