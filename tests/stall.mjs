import { Game, PHASE, TICK } from '../shared/sim.js';
import { Bot, TIERS } from '../shared/bots.js';
import { MAPS } from '../shared/maps.js';

// Behaviour metrics over full rounds with 4v4 bots of one tier.
export function stall(tier, mapIds = ['core', 'cross'], rounds = 3, size = 4) {
  const S = { ticks: 0, still: 0, stack: 0, roundLen: [], firstDeath: [], overtime: 0, rounds: 0, caps: 0, byNeutral: 0, byEnemy: 0, padTicks: 0 };
  for (const id of mapIds) {
    const g = new Game({ mapId: id, seed: 7, winRounds: 99 });
    const infos = [];
    for (let t = 0; t < 2; t++) for (let i = 0; i < size; i++) infos.push({ team: t, name: 'b', bot: new Bot(tier) });
    g.setupMatch(infos);
    for (let r = 0; r < rounds; r++) {
      const start = g.round; let first = -1, n = 0, mx = 0;
      while (g.round === start && n++ < 30000) {
        g.step();
        if (g.roundTicks > mx) mx = g.roundTicks;
        if (g.phase !== PHASE.ROUND) continue;
        for (const e of g.events) { if (e.type === 3) S.caps++; if (e.type === 1) { e.b === 2 ? S.byNeutral++ : S.byEnemy++; if (first < 0) first = g.roundTicks / TICK; } }
        for (const p of g.players) {
          if (!p.alive) continue;
          S.ticks++;
          if (Math.hypot(p.vx, p.vy) < 25) S.still++;
          let st = false;
          for (const q of g.players) if (q !== p && q.alive && q.team === p.team && Math.hypot(q.x - p.x, q.y - p.y) < 40) { st = true; break; }
          if (st) S.stack++;
        }
      }
      S.rounds++; S.roundLen.push(mx / TICK); if (first >= 0) S.firstDeath.push(first); if (g.overtime) S.overtime++;
    }
  }
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  return `${(typeof tier === 'object' ? tier.name : TIERS[tier].name).padEnd(8)} still ${(100 * S.still / S.ticks).toFixed(0)}%  stacked ${(100 * S.stack / S.ticks).toFixed(0)}%  roundLen ${avg(S.roundLen).toFixed(0)}s  firstDeath ${avg(S.firstDeath).toFixed(0)}s  overtime ${S.overtime}/${S.rounds}  caps/round ${(S.caps / S.rounds).toFixed(1)}  kills neutral/enemy ${S.byNeutral}/${S.byEnemy}`;
}

if (process.argv[1]?.endsWith('stall.mjs')) for (const t of [1, 2, 3]) console.log(stall(t));
