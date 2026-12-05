import { Game, PHASE, TICK } from '../shared/sim.js';
import { Bot } from '../shared/bots.js';

const id = process.argv[2] || 'core', tier = Number(process.argv[3] ?? 2), CAP = Number(process.argv[4] ?? 240);
const g = new Game({ mapId: id, seed: 5, winRounds: 3 });
const infos = [];
for (let t = 0; t < 2; t++) for (let i = 0; i < 4; i++) infos.push({ team: t, name: 'b', bot: new Bot(tier) });
g.setupMatch(infos);
let n = 0, kills = 0, revs = 0, caps = 0, lastLog = 0;
while (g.phase !== PHASE.LOBBY && n++ < CAP * TICK) {
  g.step();
  for (const e of g.events) { if (e.type === 1) kills++; if (e.type === 14) revs++; if (e.type === 3) caps++; }
  if (n - lastLog >= 20 * TICK) {
    lastLog = n;
    console.log(`t=${(n / TICK).toFixed(0)}s round ${g.round} rt=${(g.roundTicks / TICK).toFixed(0)}s OT=${g.overtime} score ${g.score} kills ${kills} rev ${revs} caps ${caps} alive ${g.players.filter((p) => p.alive).map((p) => p.team).join('')} nodes ${g.nodeOn.map((x) => (x ? 1 : 0)).join('')} tokens ${g.pickups.filter((k) => k.kind >= 3).length}`);
  }
}
console.log('END phase', g.phase, 'score', g.score.join('-'), `${(n / TICK).toFixed(0)}s`);
