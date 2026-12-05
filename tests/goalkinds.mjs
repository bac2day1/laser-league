import { Game, PHASE } from '../shared/sim.js';
import { Bot } from '../shared/bots.js';

const g = new Game({ mapId: 'core', seed: 7, winRounds: 99 });
const infos = [];
for (let t = 0; t < 2; t++) for (let i = 0; i < 4; i++) infos.push({ team: t, name: 'b', bot: new Bot(2) });
g.setupMatch(infos);
const by = {}; let n = 0;
while (g.round < 3 && n++ < 20000) {
  g.step();
  if (g.phase !== PHASE.ROUND) continue;
  for (const p of g.players) {
    if (!p.alive) continue;
    const k = (p.bot.goal ? p.bot.goal.kind : 'none') + (Math.hypot(p.vx, p.vy) < 25 ? ' STILL' : ' moving');
    by[k] = (by[k] || 0) + 1;
  }
}
console.log(by);
