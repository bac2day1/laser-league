import { Game, PHASE, TICK } from '../shared/sim.js';
import { Bot } from '../shared/bots.js';

// What were bots doing when they died? Legend (team 0) vs Pro (team 1).
const g = new Game({ mapId: 'core', seed: 11, winRounds: 99 });
const infos = [];
for (let t = 0; t < 2; t++) for (let i = 0; i < 3; i++) infos.push({ team: t, name: 'b', bot: new Bot(t === 0 ? 3 : 2) });
g.setupMatch(infos);
const rows = {}; let n = 0;
while (g.round < 7 && n++ < 60000) {
  g.step();
  for (const e of g.events) if (e.type === 1) {
    const p = g.players[e.a];
    const k = `${p.bot.tierIndex === 3 ? 'Legend' : 'Pro   '} goal=${p.bot.goal?.kind} beam=${e.b === 2 ? 'neutral' : 'enemy'} speed=${Math.hypot(p.vx, p.vy) < 60 ? 'slow' : 'fast'} t=${g.roundTicks < 600 ? 'early' : 'late'}`;
    rows[k] = (rows[k] || 0) + 1;
  }
}
console.log(Object.entries(rows).sort((a, b) => b[1] - a[1]).map(([k, v]) => v + '  ' + k).join('\n'));
