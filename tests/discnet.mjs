import { Game, TICK } from '../shared/sim.js';
import { createBot } from '../shared/bots.js';
import { encodeSnapshot, decodeSnapshot } from '../shared/protocol.js';

let bad = 0;
for (const map of ['disc1', 'disc2']) {
  const g = new Game({ mapId: map, mode: 'disc', seed: 3, winRounds: 1 });
  const infos = [];
  for (let t = 0; t < 2; t++) for (let i = 0; i < 4; i++) infos.push({ team: t, name: 'b', bot: createBot(2, 'disc') });
  g.setupMatch(infos);
  for (let n = 0; n < 60 * TICK; n++) {
    g.step();
    if (n % 7) continue;
    const b = encodeSnapshot(g, 5), s = decodeSnapshot(b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b);
    const d = s.disc || s.d;
    if (!d) { bad++; if (bad < 3) console.log('no disc in snapshot', Object.keys(s)); continue; }
    const err = Math.hypot(d.x - g.disc.x, d.y - g.disc.y), own = d.owner === undefined ? null : d.owner;
    if (err > 1.5 || (own !== null && own !== g.disc.owner && !(own === 255 && g.disc.owner < 0) && !(own < 0 && g.disc.owner < 0))) { bad++; if (bad < 5) console.log('mismatch', map, n, err, own, g.disc.owner); }
  }
}
console.log('roundtrip mismatches:', bad);
