import { Game, PHASE, TICK, EV, PICKUP, stepPlayer, newPlayerState } from '../shared/sim.js';
import { Bot } from '../shared/bots.js';
import { MAPS, mapById } from '../shared/maps.js';
import { encodeSnapshot, decodeSnapshot } from '../shared/protocol.js';
import { MUTATORS } from '../shared/mutators.js';

// 1. wrapping moves a player to the opposite edge, and is off when the flag is off
{
  const m = mapById('wrap');
  const p = newPlayerState(0, 0); p.x = 3; p.y = 450; p.wrap = true; p.vx = -200;
  stepPlayer(p, -127, 0, 0, m);
  if (!(p.x > 1500) || !p.wrapped) throw new Error('wrap failed ' + p.x);
  const q = newPlayerState(1, 0); q.x = 20; q.y = 450; q.wrap = false;
  for (let i = 0; i < 30; i++) stepPlayer(q, -127, 0, 0, m);
  if (q.x < 10) throw new Error('clamp failed');
  console.log('wrap ok');
}

// 2. every map, every mutator forced: runs, snapshot round-trips, pickups of every kind can be applied
const kinds = {}, evs = {};
for (const map of MAPS.filter((m) => m.kind !== 'disc')) {
  for (const mut of MUTATORS.map((x) => x.id)) {
    const g = new Game({ mapId: map.id, seed: 5 + mut, winRounds: 9, mode: 'classic' });
    const infos = [];
    for (let t = 0; t < 2; t++) for (let i = 0; i < 3; i++) infos.push({ team: t, name: 'b', bot: new Bot(1), cls: 1 + ((i + t) % 6), skin: i });
    g.setupMatch(infos);
    g.pickM = function () { this.mutator = mut; this.lastMutator = mut; this.mfx = 0; this.surgeSaved = null; this.slowUntil = this.freezeUntil = this.divideUntil = 0; this.lockUntil = [0, 0]; this.emTime = this.map.emitters.map(() => 0); this.emColor.spd = mut === 3 ? 1.25 : 1; this.emColor.rev = mut === 2 ? 8 : 0; this.emColor.lag = 0; this.emColor.frz = 0; this.emColor.tNow = 0; this.emColor.gap = 0; };
    g.startCountdown();
    for (let n = 0; n < 60 * 25; n++) {
      g.step();
      if (n % 7 === 0) {
        const d = decodeSnapshot(encodeSnapshot(g, 3).buffer);
        if (d.mut !== g.mutator || d.players.length !== 6 || d.fx !== g.fx || d.fx2 !== g.fx2) throw new Error(`snapshot mismatch ${map.id} mut ${mut}`);
      }
      for (const e of g.events) evs[e.type] = (evs[e.type] || 0) + 1;
      // force every power-up kind to be collected once
      if (n === 600) for (const k of [8, 9, 10, 11, 12, 13, 14]) { g.applyPower(g.players[0], { kind: k, x: 0, y: 0 }); kinds[k] = 1; }
    }
  }
}
console.log('power-up kinds applied', Object.keys(kinds).join(','));
console.log('events', evs);
