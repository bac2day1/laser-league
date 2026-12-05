import { Game, PHASE, TICK, EV } from '../shared/sim.js';
import { createBot } from '../shared/bots.js';

// Checks stun pacing: no victim is stunned twice within the immunity window, and measures how clumped players are.
const map = process.argv[2] || 'disc1', tier = Number(process.argv[3] ?? 2), CAP = Number(process.argv[4] ?? 240);
const g = new Game({ mapId: map, mode: 'disc', seed: 11, winRounds: 5 });
const infos = [];
for (let t = 0; t < 2; t++) for (let i = 0; i < 4; i++) infos.push({ team: t, name: 'b', bot: createBot(tier, 'disc') });
g.setupMatch(infos);
const last = {}; let minGap = 1e9, stuns = 0, swings = 0, hitSwings = 0, n = 0, clump = 0, samples = 0, points = [];
while (g.phase !== PHASE.LOBBY && n++ < CAP * TICK) {
  g.step();
  for (const e of g.events) {
    if (e.type === EV.STUN && (e.b === 7 || e.b === 8)) { stuns++; const t = n / TICK; if (last[e.a] !== undefined) minGap = Math.min(minGap, t - last[e.a]); last[e.a] = t; }
    if (e.type === EV.DSTUN) { swings++; if (e.b > 0) hitSwings++; }
    if (e.type === EV.POINTS) points.push(e.b);
  }
  if (g.phase === PHASE.ROUND && n % 30 === 0) { // fraction of players with 2+ other players within 250 units
    let c = 0; for (const p of g.players) { let k = 0; for (const q of g.players) if (q !== p && Math.hypot(p.x - q.x, p.y - q.y) < 250) k++; if (k >= 2) c++; }
    clump += c / g.players.length; samples++;
  }
}
console.log(map, 'tier', tier, `${(n / TICK) | 0}s`, 'score', g.score.join('-'), 'stuns', stuns, 'swings', swings, 'hit%', swings ? ((100 * hitSwings) / swings) | 0 : 0, 'min gap between stuns on one player', minGap.toFixed(1) + 's', 'clumped%', ((100 * clump) / Math.max(1, samples)) | 0, 'points', points.join(''));
