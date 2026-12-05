// Headless LASER-mode bot harness: every mode x map x tier, with behaviour metrics, death causes, ladder win rates and tick cost.
//   node tests/lasermodes.mjs [matrix|ladder|mutators|perf|all] [--rounds N] [--tier 0..3] [--maps a,b] [--modes classic,elim]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { Game, PHASE, TICK, EV, STRIKE_R, insetAt, mulberry32 } from '../shared/sim.js';
import { MAPS } from '../shared/maps.js';
import { MUTATORS } from '../shared/mutators.js';
// LASER_BOTS=../shared/_bots_baseline.js runs the harness against another bot brain for before/after comparisons.
const { Bot, TIERS } = await import(process.env.LASER_BOTS || '../shared/bots.js');

const LASER_MAPS = MAPS.filter((m) => m.kind !== 'disc').map((m) => m.id);
const STUN_DUR = [1.0, 0.5, 2.0, 1.6];

const blank = () => ({
  rounds: 0, secs: 0, ot: 0, aWins: 0, bWins: 0, draws: 0, ticks: 0, still: 0, stack: 0,
  kBeamNeutral: 0, kBeamEnemy: 0, kSqueeze: 0, kStrike: 0, kStunned: 0, kills: 0, deaths: [0, 0],
  caps: [0, 0], revives: 0, markers: 0, spaceSum: 0, spaceN: 0, nodeBots: 0, nodeShared: 0, owned: [0, 0], ownedN: 0,
  stunT: 0, stillBy: {}, cz: [{}, {}], thinkMs: 0, thinkN: 0, stepMs: 0, stepN: 0, abil: 0, dashes: 0, firstDeath: 0, firstDeathN: 0,
});

export function runJob(job) {
  const { mode = 'classic', map = 'core', tiers = [2, 2], size = 4, rounds = 2, seed = 1, mut = 0 } = job;
  const rnd = mulberry32(seed * 7919 + 13);
  const realRandom = Math.random;
  Math.random = rnd;
  const S = blank();
  try {
    const g = new Game({ mapId: map, seed: seed * 31 + 5, winRounds: 99, mode });
    if (mut) {
      g.pickM = function () {
        this.mutator = mut; this.lastMutator = mut; this.mfx = 0; this.surgeSaved = null;
        this.slowUntil = this.freezeUntil = this.divideUntil = 0; this.lockUntil = [0, 0]; this.emTime = this.map.emitters.map(() => 0);
        this.emColor.spd = mut === 3 ? 1.25 : 1; this.emColor.rev = mut === 2 ? 8 : 0; this.emColor.lag = 0; this.emColor.frz = 0; this.emColor.tNow = 0; this.emColor.gap = 0;
      };
    }
    const infos = [];
    for (let t = 0; t < 2; t++) for (let i = 0; i < size; i++) infos.push({ team: t, name: 'b', bot: new Bot(tiers[t]), cls: job.cls ?? ((i * 2 + seed) % 7) });
    for (const inf of infos) {
      const b = inf.bot, think = b.think.bind(b);
      b.think = (game, p) => { const t0 = performance.now(); think(game, p); S.thinkMs += performance.now() - t0; S.thinkN++; };
    }
    g.setupMatch(infos);
    const stunEnd = new Array(infos.length).fill(0), seenMarkers = new Set();
    for (let r = 0; r < rounds; r++) {
      const start = g.round; let n = 0, first = false, mx = 0;
      while (g.round === start && g.phase !== PHASE.LOBBY && n++ < 24000) {
        const t0 = performance.now();
        g.step();
        if (g.roundTicks > mx) mx = g.roundTicks;
        S.stepMs += performance.now() - t0; S.stepN++;
        if (g.phase !== PHASE.ROUND) continue;
        const strikes = [];
        for (const e of g.events) if (e.type === EV.STRIKE && e.a === 1) strikes.push(e);
        for (const e of g.events) {
          if (e.type === EV.CAPTURE) S.caps[e.b]++;
          else if (e.type === EV.REVIVE) S.revives++;
          else if (e.type === EV.ABILITY) S.abil++;
          else if (e.type === EV.DASH) S.dashes++;
          else if (e.type === EV.STUN) stunEnd[e.a] = g.tick + (STUN_DUR[e.b] ?? 1) * TICK;
          else if (e.type === EV.KILL) {
            const v = g.players[e.a];
            S.kills++; S.deaths[v.team]++;
            if (!first) { first = true; S.firstDeath += g.roundTicks / TICK; S.firstDeathN++; }
            const ins = insetAt(g.roundTicks, g.otTicks);
            if (strikes.some((s) => Math.hypot(s.x - e.x, s.y - e.y) < STRIKE_R + 8)) S.kStrike++;
            else if (e.b === 2 && ins > 0 && (e.x < ins + 20 || e.x > 1600 - ins - 20 || e.y < ins + 20 || e.y > 900 - ins - 20)) S.kSqueeze++;
            else if (e.b === 2) S.kBeamNeutral++; else S.kBeamEnemy++;
            if (stunEnd[e.a] > g.tick - 30) S.kStunned++;
            const cz = (strikes.some((s) => Math.hypot(s.x - e.x, s.y - e.y) < STRIKE_R + 8) ? 'strike' : e.b === 2 ? (ins > 0 ? 'neutral/squeeze' : g.overtime ? 'neutral/OT' : 'neutral') : 'foe') + (stunEnd[e.a] > g.tick - 30 ? '+stun' : '') + (v.bot.die >= 0 ? '+trapped' : '');
            S.cz[v.team][cz] = (S.cz[v.team][cz] || 0) + 1;
          }
        }
        for (const k of g.pickups) if ((k.kind === 3 || k.kind === 4) && !seenMarkers.has(k.id + ':' + g.round)) { seenMarkers.add(k.id + ':' + g.round); S.markers++; }
        if (g.tick % 3) continue;
        for (let t = 0; t < 2; t++) {
          const al = g.players.filter((p) => p.team === t && p.alive);
          for (const p of al) {
            S.ticks++;
            if (p.stun > 0) S.stunT++; else if (Math.hypot(p.vx, p.vy) < 25) { S.still++; const gk = p.bot.goal ? p.bot.goal.kind : 'none'; S.stillBy[gk] = (S.stillBy[gk] || 0) + 1; }
            if (al.some((q) => q !== p && Math.hypot(q.x - p.x, q.y - p.y) < 40)) S.stack++;
          }
          for (let i = 0; i < al.length; i++) for (let j = i + 1; j < al.length; j++) { S.spaceSum += Math.hypot(al[i].x - al[j].x, al[i].y - al[j].y); S.spaceN++; }
          const seen = {};
          for (const p of al) { const gl = p.bot.goal; if (gl && gl.kind === 'node') { S.nodeBots++; if (seen[gl.idx]) S.nodeShared++; seen[gl.idx] = 1; } }
          let own = 0; for (const c of g.emColor) if (c === t) own++;
          S.owned[t] += own;
        }
        S.ownedN++;
      }
      S.rounds++; S.secs += mx / TICK; if (mx > g.otTicks) S.ot++;
      if (g.winner === 0) S.aWins++; else if (g.winner === 1) S.bWins++; else S.draws++;
      if (g.phase === PHASE.LOBBY) break;
    }
  } finally { Math.random = realRandom; }
  return S;
}

const merge = (a, b) => {
  for (const k of Object.keys(b)) { if (k === 'cz') { for (let t = 0; t < 2; t++) for (const g of Object.keys(b.cz[t])) a.cz[t][g] = (a.cz[t][g] || 0) + b.cz[t][g]; } else if (k === 'stillBy') { for (const g of Object.keys(b[k])) a[k][g] = (a[k][g] || 0) + b[k][g]; } else if (Array.isArray(b[k])) b[k].forEach((v, i) => { a[k][i] += v; }); else a[k] += b[k]; }
  return a;
};

async function runAll(jobs) {
  const os = await import('node:os');
  const results = new Array(jobs.length);
  let next = 0;
  const nWorkers = Math.min(jobs.length, Math.max(1, os.cpus().length - 2));
  await Promise.all(Array.from({ length: nWorkers }, () => new Promise((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { worker: true } });
    const feed = () => { if (next >= jobs.length) { w.terminate(); resolve(); return; } const i = next++; w.postMessage({ i, job: jobs[i] }); };
    w.on('message', (m) => { results[m.i] = m.res; feed(); });
    w.on('error', reject);
    feed();
  })));
  return results;
}

if (!isMainThread && workerData?.worker) {
  parentPort.on('message', ({ i, job }) => parentPort.postMessage({ i, res: runJob(job) }));
} else if (process.argv[1]?.endsWith('lasermodes.mjs')) {
  const args = process.argv.slice(2);
  const opt = (name, d) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : d; };
  const what = args[0] && !args[0].startsWith('--') ? args[0] : 'all';
  const rounds = Number(opt('rounds', 2)), seeds = Number(opt('seeds', 2));
  const maps = opt('maps', LASER_MAPS.join(',')).split(',');
  const modes = opt('modes', 'classic,chaos,elim,sudden').split(',');
  const tierList = opt('tier', '0,1,2,3').split(',').map(Number);
  const f1 = (x) => x.toFixed(1), pct = (a, b) => (b ? (100 * a / b).toFixed(0) + '%' : '-');
  const row = (label, S) => {
    const r = S.rounds || 1, ko = S.kills || 1;
    return `${label.padEnd(20)} len ${f1(S.secs / r).padStart(5)}s OT ${pct(S.ot, S.rounds).padStart(4)} 1stDeath ${f1(S.firstDeath / (S.firstDeathN || 1)).padStart(5)}s kills/rd ${f1(S.kills / r).padStart(4)}`
      + ` [neut ${pct(S.kBeamNeutral, ko).padStart(4)} foe ${pct(S.kBeamEnemy, ko).padStart(4)} sq ${pct(S.kSqueeze, ko).padStart(4)} strk ${pct(S.kStrike, ko).padStart(4)} stunned ${pct(S.kStunned, ko).padStart(4)}]`
      + ` caps/rd ${f1((S.caps[0] + S.caps[1]) / r).padStart(4)} own ${f1((S.owned[0] + S.owned[1]) / 2 / (S.ownedN || 1)).padStart(3)} rev ${S.revives}/${S.markers} space ${(S.spaceSum / (S.spaceN || 1)).toFixed(0).padStart(4)} stack ${pct(S.stack, S.ticks).padStart(3)} still ${pct(S.still, S.ticks).padStart(3)} stun ${pct(S.stunT, S.ticks).padStart(3)} (still: ${Object.entries(S.stillBy).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => k + ' ' + pct(v, S.still)).join(', ')}) nodeShare ${pct(S.nodeShared, S.nodeBots).padStart(3)}`
      + ` think ${(S.thinkMs / (S.stepN || 1)).toFixed(2)}ms/tick`;
  };
  const t00 = Date.now();
  if (what === 'matrix' || what === 'all') {
    // mirror matches: where do bots die and how do they behave in each mode and tier
    for (const tier of tierList) {
      console.log(`\n== ${TIERS[tier].name} mirror, 4v4 ==`);
      const jobs = [];
      for (const mode of modes) for (const map of maps) for (let s = 1; s <= seeds; s++) jobs.push({ mode, map, tiers: [tier, tier], rounds, seed: s, key: mode });
      const res = await runAll(jobs);
      const byMode = {}, byMap = {}, all = blank();
      jobs.forEach((j, i) => { merge(byMode[j.mode] ||= blank(), res[i]); merge(byMap[j.map] ||= blank(), res[i]); merge(all, res[i]); });
      for (const m of modes) console.log(row(m, byMode[m]));
      if (opt('bymap', '')) for (const m of maps) console.log(row('  ' + m, byMap[m]));
      console.log(row('ALL', all));
    }
  }
  if (what === 'mutators' || what === 'all') {
    const tier = Number(opt('mtier', 3));
    console.log(`\n== Mutators (${TIERS[tier].name} mirror, classic, forced) ==`);
    const jobs = [];
    for (const mu of MUTATORS.slice(1)) for (const map of maps) for (let s = 1; s <= seeds; s++) jobs.push({ mode: 'classic', map, tiers: [tier, tier], rounds, seed: s, mut: mu.id });
    const res = await runAll(jobs);
    const by = {};
    jobs.forEach((j, i) => merge(by[j.mut] ||= blank(), res[i]));
    for (const mu of MUTATORS.slice(1)) console.log(row(mu.name, by[mu.id]));
  }
  if (what === 'ladder' || what === 'all') {
    const lr = Number(opt('lrounds', 3)), ls = Number(opt('lseeds', 2));
    console.log('\n== Ladder (round wins, every map, both sides swapped; modes: ' + modes.join('+') + ') ==');
    for (const [hi, lo] of [[1, 0], [2, 1], [3, 2], [3, 0]]) {
      const jobs = [];
      for (const mode of modes) for (const map of maps) for (let s = 1; s <= ls; s++) { jobs.push({ mode, map, tiers: [hi, lo], rounds: lr, seed: s }); jobs.push({ mode, map, tiers: [lo, hi], rounds: lr, seed: s + 50 }); }
      const res = await runAll(jobs);
      let hw = 0, lw = 0, dr = 0, dh = 0, dl = 0;
      jobs.forEach((j, i) => { const r = res[i], hiIsA = j.tiers[0] === hi; hw += hiIsA ? r.aWins : r.bWins; lw += hiIsA ? r.bWins : r.aWins; dr += r.draws; dh += r.deaths[hiIsA ? 0 : 1]; dl += r.deaths[hiIsA ? 1 : 0]; });
      console.log(`${TIERS[hi].name.padEnd(8)} vs ${TIERS[lo].name.padEnd(8)} ${hw}-${lw} (${(100 * hw / Math.max(1, hw + lw)).toFixed(0)}%)  draws ${dr}  deaths ${dh}/${dl}`);
    }
  }
  if (what === 'duel') { // experiment: Legend with overrides (--over '{"coord":1}') against another tier (--vs 2)
    const over = Object.fromEntries(opt('over', '').split(',').filter(Boolean).map((kv) => kv.split('=')).map(([k, v]) => [k, Number(v)])), vs = Number(opt('vs', 2)), lr = Number(opt('lrounds', 2)), ls = Number(opt('lseeds', 1));
    const hiT = { ...TIERS[Number(opt('base', 3))], ...over };
    const jobs = [];
    for (const mode of modes) for (const map of maps) for (let s = 1; s <= ls; s++) { jobs.push({ mode, map, tiers: [hiT, vs], rounds: lr, seed: s }); jobs.push({ mode, map, tiers: [vs, hiT], rounds: lr, seed: s + 50 }); }
    const res = await runAll(jobs);
    let hw = 0, lw = 0, dh = 0, dl = 0, caps = 0, capsL = 0, ownH = 0, ownL = 0, ownN = 0, rnd = 0; const czH = {}, czL = {};
    jobs.forEach((j, i) => { const r = res[i], hiIsA = j.tiers[0] === hiT; hw += hiIsA ? r.aWins : r.bWins; lw += hiIsA ? r.bWins : r.aWins; dh += r.deaths[hiIsA ? 0 : 1]; dl += r.deaths[hiIsA ? 1 : 0]; caps += r.caps[hiIsA ? 0 : 1]; capsL += r.caps[hiIsA ? 1 : 0]; ownH += r.owned[hiIsA ? 0 : 1]; ownL += r.owned[hiIsA ? 1 : 0]; ownN += r.ownedN; rnd += r.rounds; for (const [k, v] of Object.entries(r.cz[hiIsA ? 0 : 1])) czH[k] = (czH[k] || 0) + v; for (const [k, v] of Object.entries(r.cz[hiIsA ? 1 : 0])) czL[k] = (czL[k] || 0) + v; });
    console.log(`${JSON.stringify(over)} vs ${TIERS[vs].name}: ${hw}-${lw} (${(100 * hw / Math.max(1, hw + lw)).toFixed(0)}%) deaths ${dh}/${dl} caps/rd ${(caps / rnd).toFixed(1)} vs ${(capsL / rnd).toFixed(1)}  owned lasers ${(ownH / ownN).toFixed(2)} vs ${(ownL / ownN).toFixed(2)}`);
    const fmt = (c) => Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + v).join(', ');
    console.log('  deaths of tested side:', fmt(czH));
    console.log('  deaths of opponent   :', fmt(czL));
  }
  if (what === 'perf') {
    const jobs = ['core', 'orbit', 'warzone', 'gauntlet'].map((map) => ({ mode: 'classic', map, tiers: [3, 3], rounds: 2, seed: 3 }));
    const res = await runAll(jobs);
    res.forEach((S, i) => console.log(jobs[i].map.padEnd(9), `think ${(S.thinkMs / S.stepN).toFixed(2)} ms/tick  step total ${(S.stepMs / S.stepN).toFixed(2)} ms/tick`));
  }
  console.log(`\n(${((Date.now() - t00) / 1000).toFixed(0)}s wall)`);
}
