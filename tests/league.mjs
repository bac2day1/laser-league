// Disc League rules harness: bots play timed matches; reports goals, hard shots, clock expiries and the longest possession.
//   node tests/league.mjs [seeds] [tier]
import { Game, PHASE, EV, TICK } from '../shared/sim.js';
import { createBot } from '../shared/bots.js';
import { DISC } from '../shared/disc.js';

const seeds = Number(process.argv[2] || 3), tier = Number(process.argv[3] || 2);
const maps = ['disc1', 'disc2', 'disc3', 'disc4'];

function play(mapId, seed, size = 4) {
  const g = new Game({ mapId, seed: seed * 31 + 7, winRounds: 3, mode: 'league' });
  const infos = [];
  for (let t = 0; t < 2; t++) for (let i = 0; i < size; i++) infos.push({ team: t, name: 'P' + i, bot: createBot(tier, 'league') });
  g.setupMatch(infos);
  const m = { goals: 0, hard: 0, throws: 0, expiries: 0, longest: 0, golden: false, ticks: 0 };
  let spellTeam = -1, spell = 0, n = 0;
  while (g.phase !== PHASE.LOBBY && n++ < TICK * 60 * 12) {
    g.step();
    for (const e of g.events) {
      if (e.type === EV.GOAL) m.goals++;
      if (e.type === EV.THROW) { m.throws++; if (e.b * 8 >= DISC.THROW_MIN) m.hard++; }
      if (e.type === EV.DROP && e.b === 2) m.expiries++;
      if (e.type === EV.OVERTIME) m.golden = true;
    }
    if (g.phase === PHASE.ROUND) {
      const ctl = g.disc.owner >= 0 ? g.players[g.disc.owner].team : g.disc.lastTeam;
      if (ctl === spellTeam && ctl >= 0) spell++; else { spellTeam = ctl; spell = 0; }
      if (spell > m.longest) m.longest = spell;
    }
  }
  m.ticks = g.leagueTicks; m.score = g.score.join('-'); m.winner = g.matchWinner;
  return m;
}

const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const clocks = (process.argv[4] || '20,9999').split(',').map(Number);
for (const clock of clocks) {
  const label = clock >= 999 ? 'no clock' : `clock ${clock}s`;
  DISC.TEAM_CLOCK = clock;
  const rs = [];
  for (const map of maps) for (let s = 1; s <= seeds; s++) rs.push(play(map, s));
  const q = (k) => +avg(rs.map((r) => r[k])).toFixed(1);
  console.log(label.padEnd(10), 'matches', rs.length, '| goals', q('goals'), '| hard shots', q('hard'), '| throws', q('throws'), '| clock expiries', q('expiries'),
    '| longest possession s', +(Math.max(...rs.map((r) => r.longest)) / TICK).toFixed(1), '| golden', rs.filter((r) => r.golden).length, '| scores', rs.map((r) => r.score).join(' '));
}
