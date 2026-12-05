import { Game, PHASE, TICK, EV } from '../shared/sim.js';
import { createBot } from '../shared/bots.js';

const map = process.argv[2] || 'disc1', tA = Number(process.argv[3] ?? 2), tB = Number(process.argv[4] ?? 2), CAP = Number(process.argv[5] ?? 300), size = Number(process.argv[6] ?? 4);
const g = new Game({ mapId: map, mode: 'disc', seed: 7, winRounds: 1 });
const infos = [];
for (let t = 0; t < 2; t++) for (let i = 0; i < size; i++) infos.push({ team: t, name: 'b', bot: createBot(t ? tB : tA, 'disc') });
g.setupMatch(infos);
const cnt = {}; let n = 0, ownerTicks = 0, looseTicks = 0, t0 = performance.now();
while (g.phase !== PHASE.LOBBY && n++ < CAP * TICK) {
  g.step();
  for (const e of g.events) cnt[e.type] = (cnt[e.type] || 0) + 1;
  if (g.disc.owner >= 0) ownerTicks++; else looseTicks++;
}
console.log('END', g.phase, 'score', g.score.join('-'), `${(n / TICK).toFixed(0)}s`, 'events', JSON.stringify(cnt), 'held%', ((100 * ownerTicks) / n).toFixed(0), 'ms/tick', ((performance.now() - t0) / n).toFixed(2));
console.log('EV', JSON.stringify({ GOAL: EV.GOAL, THROW: EV.THROW, CATCH: EV.CATCH, STEAL: EV.STEAL, BOUNCE: EV.BOUNCE, DROP: EV.DROP }));
