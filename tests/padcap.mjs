// Pad-capture diagnostics: for every bot whose goal is a node, follows each "arrival" (bot within 2x the capture radius of its pad) and records
// whether it converts into a capture, how long it takes and, when it fails, why.
//   node tests/padcap.mjs [--tiers 0,1,2,3] [--maps core,cross] [--modes classic,elim] [--rounds 2] [--seeds 1] [--verbose]
import { Game, PHASE, EV, PAD_R, TICK, mulberry32 } from '../shared/sim.js';
const { Bot, TIERS } = await import(process.env.LASER_BOTS || '../shared/bots.js');

export function padRun({ mode = 'classic', map = 'core', tier = 2, rounds = 2, seed = 1 }) {
  const real = Math.random; Math.random = mulberry32(seed * 977 + 3);
  const R = { arrivals: 0, ok1s: 0, okAny: 0, ttc: [], caps: [0, 0], rounds: 0, why: {}, enteredFail: 0, failN: 0 };
  try {
    const g = new Game({ mapId: map, seed: seed * 31 + 5, winRounds: 99, mode });
    const infos = [];
    for (let t = 0; t < 2; t++) for (let i = 0; i < 4; i++) infos.push({ team: t, name: 'b', bot: new Bot(tier), cls: (i * 2 + seed) % 7 });
    g.setupMatch(infos);
    const open = new Map(); // `${botId}:${idx}` -> episode
    const why = (k) => { R.why[k] = (R.why[k] || 0) + 1; };
    const close = (key, ep, outcome) => {
      open.delete(key);
      R.arrivals++;
      if (outcome === 'cap') { R.okAny++; if (ep.ticks <= TICK) R.ok1s++; R.ttc.push(ep.ticks); return; }
      R.failN++; if (ep.entered) R.enteredFail++;
      let w = outcome;
      if (outcome === 'goal-changed') { const gl = ep.bot.goal; w = (ep.entered ? 'goal-changed after entering' : 'goal-changed before entering') + ' -> ' + (gl ? gl.kind : 'none'); }
      if (outcome === 'timeout') w = ep.entered ? 'timeout inside radius' : ep.stall > 20 ? 'timeout stalled outside radius' : 'timeout wandering outside';
      if (ep.exits > 0 && ep.entered) w += ' [left radius ' + ep.exits + 'x]';
      why(w + (ep.contested ? ' (enemy on pad)' : ''));
    };
    for (let r = 0; r < rounds; r++) {
      const start = g.round; let n = 0;
      while (g.round === start && g.phase !== PHASE.LOBBY && n++ < 24000) {
        g.step();
        if (g.phase !== PHASE.ROUND) { open.clear(); continue; }
        const capNow = {};
        for (const e of g.events) if (e.type === EV.CAPTURE) { capNow[e.a] = e.b; R.caps[e.b]++; }
        for (const p of g.players) {
          const gl = p.bot.goal, idx = gl && gl.kind === 'node' ? gl.idx : -1;
          if (p.alive && idx >= 0 && (g.nodeOn[idx] || capNow[idx] !== undefined)) {
            const pd = g.map.pads[idx], d = Math.hypot(p.x - pd.x, p.y - pd.y), key = p.id + ':' + idx;
            if (d < PAD_R * 2 && !open.has(key)) open.set(key, { ticks: 0, entered: false, inRad: 0, minD: d, stall: 0, contested: false, away: 0, wasIn: false, exits: 0, bot: p });
          }
        }
        for (const [key, ep] of [...open]) {
          const p = ep.bot, idx = Number(key.split(':')[1]), pd = g.map.pads[idx];
          const d = Math.hypot(p.x - pd.x, p.y - pd.y);
          ep.ticks++; ep.minD = Math.min(ep.minD, d);
          if (d < PAD_R) { ep.entered = true; ep.inRad++; ep.wasIn = true; } else if (ep.wasIn) { ep.wasIn = false; ep.exits++; }
          if (d >= PAD_R && Math.hypot(p.vx, p.vy) < 25) ep.stall++;
          for (const q of g.players) if (q.alive && q.team !== p.team && Math.hypot(q.x - pd.x, q.y - pd.y) < PAD_R) ep.contested = true;
          if (capNow[idx] !== undefined) { close(key, ep, capNow[idx] === p.team ? 'cap' : 'taken by enemy'); continue; }
          if (!g.nodeOn[idx]) { close(key, ep, 'pad expired'); continue; }
          if (!p.alive) { close(key, ep, 'died'); continue; }
          const gl = p.bot.goal;
          if (!(gl && gl.kind === 'node' && gl.idx === idx)) { if (++ep.away > 8) close(key, ep, 'goal-changed'); } else ep.away = 0;
          if (open.has(key) && d > PAD_R * 3.2) close(key, ep, 'left area');
          else if (open.has(key) && ep.ticks > 180) close(key, ep, 'timeout');
        }
      }
      R.rounds++;
      open.clear();
    }
  } finally { Math.random = real; }
  return R;
}

if (process.argv[1]?.endsWith('padcap.mjs')) {
  const args = process.argv.slice(2);
  const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
  const tiers = opt('tiers', '0,1,2,3').split(',').map(Number), rounds = Number(opt('rounds', 2)), seeds = Number(opt('seeds', 1));
  const maps = opt('maps', 'core,cross,twin,orbit,gauntlet,wrap').split(','), modes = opt('modes', 'classic,elim').split(',');
  for (const tier of tiers) {
    const A = { arrivals: 0, ok1s: 0, okAny: 0, ttc: [], caps: 0, rounds: 0, why: {}, enteredFail: 0, failN: 0 };
    for (const mode of modes) for (const map of maps) for (let s = 1; s <= seeds; s++) {
      const r = padRun({ mode, map, tier, rounds, seed: s });
      A.arrivals += r.arrivals; A.ok1s += r.ok1s; A.okAny += r.okAny; A.ttc.push(...r.ttc); A.caps += r.caps[0] + r.caps[1]; A.rounds += r.rounds; A.enteredFail += r.enteredFail; A.failN += r.failN;
      for (const [k, v] of Object.entries(r.why)) A.why[k] = (A.why[k] || 0) + v;
    }
    const avg = A.ttc.length ? A.ttc.reduce((a, b) => a + b, 0) / A.ttc.length / TICK : 0;
    console.log(`${TIERS[tier].name.padEnd(8)} caps/round(both teams) ${(A.caps / A.rounds).toFixed(1)}  arrivals ${A.arrivals}  converted<=1s ${(100 * A.ok1s / Math.max(1, A.arrivals)).toFixed(0)}%  converted any ${(100 * A.okAny / Math.max(1, A.arrivals)).toFixed(0)}%  avg time-to-capture ${avg.toFixed(2)}s  failures that entered the radius ${A.enteredFail}/${A.failN}`);
    if (args.includes('--verbose')) console.log('   ' + Object.entries(A.why).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${v}`).join('\n   '));
  }
}
