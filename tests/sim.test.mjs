import assert from 'node:assert/strict';
import { Game, PHASE, TICK } from '../shared/sim.js';
import { Bot } from '../shared/bots.js';
import { encodeSnapshot, decodeSnapshot } from '../shared/protocol.js';
import { MAPS } from '../shared/maps.js';

function playMatch(mapId, tierA, tierB, size = 4, seed = 1, maxTicks = 60 * TICK * 20) {
  const g = new Game({ mapId, seed, winRounds: 3 });
  const infos = [];
  for (let i = 0; i < size; i++) infos.push({ team: 0, name: 'A' + i, bot: new Bot(tierA) });
  for (let i = 0; i < size; i++) infos.push({ team: 1, name: 'B' + i, bot: new Bot(tierB) });
  g.setupMatch(infos);
  let n = 0;
  while (g.phase !== PHASE.LOBBY && n++ < maxTicks) g.step();
  return { g, ticks: n };
}

// Snapshot round trip
{
  const { g } = playMatch('core', 2, 2, 4, 3, 600);
  const s = decodeSnapshot(encodeSnapshot(g, 77).buffer);
  assert.equal(s.ack, 77);
  assert.equal(s.players.length, 8);
  assert.equal(s.em.length, g.emColor.length);
  assert.ok(Math.abs(s.players[0].x - g.players[0].x) < 0.2);
}

// Every map plays to completion without throwing
for (const m of MAPS) {
  const { g, ticks } = playMatch(m.id, 2, 2, 4, 5);
  assert.equal(g.phase, PHASE.LOBBY, `${m.id} did not finish (${ticks} ticks)`);
  console.log(`map ${m.id.padEnd(6)} finished in ${(ticks / TICK).toFixed(0)}s sim, score ${g.score}`);
}

// Bot skill ladder is checked separately (slow): node tests/ladder.mjs
console.log('ok');
