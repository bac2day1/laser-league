import { Game, PHASE } from '../shared/sim.js';
import { Bot, TIERS } from '../shared/bots.js';
import { MAPS } from '../shared/maps.js';

// Win rate of a custom tier A against a reference tier B, rounds only.
export function duel(tierA, tierB, size = 3, seeds = 3, rounds = 3) {
  let a = 0, b = 0, da = 0, db = 0;
  for (const m of MAPS) for (let s = 1; s <= seeds; s++) {
    const g = new Game({ mapId: m.id, seed: s * 17, winRounds: 99 });
    const infos = [];
    for (let i = 0; i < size; i++) infos.push({ team: 0, name: 'A', bot: new Bot(tierA) });
    for (let i = 0; i < size; i++) infos.push({ team: 1, name: 'B', bot: new Bot(tierB) });
    g.setupMatch(infos);
    for (let r = 0; r < rounds; r++) {
      const start = g.round; let n = 0;
      while (g.round === start && n++ < 20000) g.step();
      if (g.winner === 0) a++; else if (g.winner === 1) b++;
    }
    for (const p of g.players) if (p.team === 0) da += p.deaths; else db += p.deaths;
  }
  return `A ${a}  B ${b}  (deaths A ${da} / B ${db})`;
}

const reg = TIERS[1], pro = TIERS[2];
const variants = {
  'Pro as-is': pro,
  'Pro dash=0': { ...pro, dash: 0 },
  'Pro margin=4': { ...pro, margin: 4 },
  'Pro react=9': { ...pro, react: 9 },
  'Pro pads=.55': { ...pro, pads: 0.55, pickups: 0.5 },
  'Pro noise=.45': { ...pro, noise: 0.45 },
  'Pro dirs=12': { ...pro, dirs: 12 },
  'Pro horizon=20': { ...pro, horizon: 20 },
};
if (process.argv[1]?.endsWith('experiment.mjs')) for (const [k, v] of Object.entries(variants)) console.log(k.padEnd(16), duel(v, reg));
