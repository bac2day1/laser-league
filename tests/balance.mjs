import { Game, PHASE } from '../shared/sim.js';
const { Bot } = await import(process.env.LASER_BOTS || '../shared/bots.js'); // LASER_BOTS=../shared/_bots_baseline.js compares against another brain
import { CLASSES } from '../shared/classes.js';

// Team of 3 with class X (team 0) vs 3 Runners (team 1), Pro bots, several maps and seeds. Round win rate for class X.
const maps = ['core', 'cross', 'orbit', 'pulse'];
for (const c of CLASSES.slice(1)) {
  let w = 0, l = 0;
  for (const mapId of maps) for (let seed = 1; seed <= 2; seed++) {
    const g = new Game({ mapId, seed: seed * 31, winRounds: 99 });
    const infos = [];
    for (let i = 0; i < 3; i++) infos.push({ team: 0, name: 'x', bot: new Bot(2), cls: c.id });
    for (let i = 0; i < 3; i++) infos.push({ team: 1, name: 'r', bot: new Bot(2), cls: 0 });
    g.setupMatch(infos);
    for (let r = 0; r < 3; r++) {
      const start = g.round; let n = 0;
      while (g.round === start && n++ < 20000) g.step();
      if (g.winner === 0) w++; else if (g.winner === 1) l++;
    }
  }
  console.log(c.name.padEnd(7), `${w}-${l}`, `(${((100 * w) / Math.max(1, w + l)).toFixed(0)}%)`);
}
