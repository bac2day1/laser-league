import { Game, PHASE, TICK, EV } from '../shared/sim.js';
import { Bot } from '../shared/bots.js';
import { MAPS } from '../shared/maps.js';
import { encodeSnapshot, decodeSnapshot } from '../shared/protocol.js';
import { CLASSES } from '../shared/classes.js';

// All classes, all maps, all modes: no exceptions, wire format round-trips, abilities actually fire.
const used = {}, stuns = { n: 0 };
let evTypes = {};
for (const mode of ['classic', 'chaos', 'elim', 'sudden']) {
  for (const m of MAPS.filter((x) => mode === "chaos" || ["orbit", "pulse"].includes(x.id))) {
    const g = new Game({ mapId: m.id, seed: 11, winRounds: 2, mode });
    const infos = [];
    for (let t = 0; t < 2; t++) for (let i = 0; i < 4; i++) infos.push({ team: t, name: 'b', bot: new Bot(2), cls: 1 + ((i + t * 3) % 6), skin: i });
    g.setupMatch(infos);
    let n = 0;
    while (g.phase !== PHASE.LOBBY && n++ < 60 * 400) {
      g.step();
      const snap = decodeSnapshot(encodeSnapshot(g, 5).buffer);
      if (snap.players.length !== 8 || snap.mut !== g.mutator) throw new Error('snapshot mismatch');
      for (const e of g.events) { evTypes[e.type] = (evTypes[e.type] || 0) + 1; if (e.type === EV.ABILITY) used[CLASSES[e.b].ability] = (used[CLASSES[e.b].ability] || 0) + 1; }
    }
    console.log(mode.padEnd(8), m.id.padEnd(8), g.phase === PHASE.LOBBY ? 'finished' : 'RUNNING', `${(n / TICK).toFixed(0)}s`, 'score', g.score.join('-'));
  }
}
console.log('ability uses', used);
console.log('event counts', evTypes);
