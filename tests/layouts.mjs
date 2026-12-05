// Layout health check: bots play full matches on each map; reports finish rate, round length, deaths per round and team balance.
//   node tests/layouts.mjs [maps,comma] [seeds] [tier]
import { Game, PHASE, TICK } from '../shared/sim.js';
import { Bot } from '../shared/bots.js';
import { MAPS } from '../shared/maps.js';

const want = (process.argv[2] || 'rink,bunker,lattice').split(','), seeds = Number(process.argv[3] || 6), tier = Number(process.argv[4] || 2);
console.log('map'.padEnd(9), 'finished', 'rounds', 'avg round s', 'deaths/round', 'team A wins', 'team B wins', 'draws');
for (const id of want) {
  if (!MAPS.some((m) => m.id === id)) { console.log(id, 'not found'); continue; }
  let fin = 0, rounds = 0, ticks = 0, deaths = 0, a = 0, b = 0, d = 0;
  for (let s = 1; s <= seeds; s++) {
    const g = new Game({ mapId: id, seed: s * 13 + 5, winRounds: 3 });
    const infos = [];
    for (let t = 0; t < 2; t++) for (let i = 0; i < 4; i++) infos.push({ team: t, name: 'B', bot: new Bot(tier) });
    g.setupMatch(infos);
    let n = 0, lastRound = g.round, rt = 0;
    while (g.phase !== PHASE.LOBBY && n++ < TICK * 60 * 20) {
      g.step();
      if (g.phase === PHASE.ROUND) rt++;
      if (g.round !== lastRound) { rounds++; ticks += rt; rt = 0; lastRound = g.round; if (g.winner === 0) a++; else if (g.winner === 1) b++; else d++; }
    }
    if (g.phase === PHASE.LOBBY) fin++;
    for (const p of g.players) deaths += p.deaths;
  }
  console.log(id.padEnd(9), `${fin}/${seeds}`.padEnd(8), String(rounds).padEnd(6), (ticks / Math.max(1, rounds) / TICK).toFixed(1).padEnd(11), (deaths / Math.max(1, rounds)).toFixed(1).padEnd(12), String(a).padEnd(11), String(b).padEnd(11), d);
}
