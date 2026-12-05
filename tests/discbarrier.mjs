import { Game, PHASE, TICK } from '../shared/sim.js';
import { createBot } from '../shared/bots.js';

// Counts how long disc carriers spend pushed against a goal barrier (they should route around it).
let stuck = 0, carry = 0, n = 0;
for (const map of ['disc1', 'disc2']) for (const tier of [1, 3]) {
  const g = new Game({ mapId: map, mode: 'disc', seed: 21 + tier, winRounds: 5 });
  const infos = [];
  for (let t = 0; t < 2; t++) for (let i = 0; i < 4; i++) infos.push({ team: t, name: 'b', bot: createBot(tier, 'disc') });
  g.setupMatch(infos);
  const bars = g.map.solids.filter((s) => s.kind === 'barrier');
  let run = 0;
  for (let k = 0; k < 240 * TICK && g.phase !== PHASE.LOBBY; k++) {
    g.step(); n++;
    const h = g.disc.owner >= 0 ? g.players[g.disc.owner] : null;
    if (!h || g.phase !== PHASE.ROUND) { run = 0; continue; }
    carry++;
    const near = bars.some((s) => { const dx = s.x2 - s.x1, dy = s.y2 - s.y1, l2 = dx * dx + dy * dy, t = Math.max(0, Math.min(1, ((h.x - s.x1) * dx + (h.y - s.y1) * dy) / l2)); return Math.hypot(h.x - (s.x1 + dx * t), h.y - (s.y1 + dy * t)) < s.r + 14 + 10; });
    if (near && Math.hypot(h.vx, h.vy) < 60 && h.stun <= 0) { run++; if (run === 60) stuck++; } else run = 0;
  }
}
console.log('carrier ticks', carry, 'times a carrier was stuck against a barrier for 1s+:', stuck);
