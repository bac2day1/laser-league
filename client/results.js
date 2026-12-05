// Match statistics (collected client-side from the event stream and snapshots) plus the round card and the full results experience.
// Everything is drawn once (SVG/canvas + CSS animation). Colours come from CSS variables so both themes work.
import { EV, PHASE, TICK } from '../shared/sim.js';
import { classById } from '../shared/classes.js';
import { skinById } from '../shared/skins.js';
import { modeByKey } from '../shared/modes.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtT = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
const CAUSE = { beam: 'Enemy lasers', neutral: 'Yellow beams', wall: 'Closing walls', strike: 'Meteor strike', surge: 'Surge' };
const TEAMN = ['Cyan', 'Magenta'];

// ---------------------------------------------------------------- statistics
export class MatchStats {
  constructor() { this.reset([], null, 'classic'); }

  blank() {
    return {
      dist: 0, dash: 0, abil: 0, deaths: 0, alive: 0, caps: 0, firstCaps: 0, revives: 0, revived: 0, stunned: 0, clutch: 0, picks: 0, byCause: {},
      pts: 0, goals: 0, threes: 0, assists: 0, throws: 0, passes: 0, steals: 0, lost: 0, stuns: 0, whiffs: 0, intercepts: 0, poss: 0, longest: 0, jet: 0,
    };
  }

  reset(meta, map, mode) {
    this.meta = meta || []; this.map = map; this.disc = !!modeByKey(mode).disc; this.mode = mode;
    this.gw = this.disc ? 9 : 16; this.gh = this.disc ? 17 : 9;
    this.heat = [new Float32Array(this.gw * this.gh), new Float32Array(this.gw * this.gh)];
    this.p = this.meta.map(() => this.blank());
    this.T = 0; this.rounds = []; this.cur = null; this.timeline = []; this.kills = []; this.goals = []; this.shots = [];
    this.lastThrow = null; this.assist = null; this.pend = null; this.strikeAt = -9;
    this.sc = [0, 0]; this.poss = [0, 0]; this.possTl = []; this.lastTick = -1; this.pos = []; this.lastRT = 0; this.lastSampleT = -9; this.lastPossT = -9;
    this.last = null; this.res = null; this.lastRound = null; this.lastGoal = null;
  }

  newRound() { this.cur = { n: this.rounds.length + 1, start: this.T, caps: [0, 0], deaths: [] }; }

  team(i) { return this.meta[i] ? this.meta[i].team : 0; }
  name(i) { return this.meta[i] ? this.meta[i].name : '?'; }

  cause(e, s) {
    if (e.b < 2) return 'beam';
    if (this.T - this.strikeAt < 0.3) return 'strike';
    if (s && (s.fx & 2)) return 'surge';
    if (s && s.ot && s.roundTicks >= s.ot * TICK) return 'wall';
    return 'neutral';
  }

  onEvents(batch, snap) {
    const s = snap || this.last, P = this.p, T = this.T;
    for (const e of batch) {
      const v = P[e.a];
      switch (e.type) {
        case EV.COUNT: if (!this.disc) this.newRound(); break;
        case EV.KILL: {
          if (!v) break;
          const c = this.cause(e, s), rt = s ? s.roundTicks / TICK : 0;
          v.deaths++; v.byCause[c] = (v.byCause[c] || 0) + 1;
          this.kills.push({ t: T, team: this.team(e.a), id: e.a, cause: c });
          if (this.cur) this.cur.deaths.push({ id: e.a, t: rt, cause: c });
          break;
        }
        case EV.STRIKE: if (e.a === 1) this.strikeAt = T; break;
        case EV.CAPTURE: {
          const team = e.b; let best = -1, bd = 1e9;
          if (s) s.players.forEach((q, i) => { if (q.alive && this.team(i) === team) { const d = Math.hypot(q.x - e.x, q.y - e.y); if (d < bd) { bd = d; best = i; } } });
          if (best >= 0) { P[best].caps++; if (this.cur && this.cur.caps[team] === 0) P[best].firstCaps++; }
          if (this.cur) this.cur.caps[team]++;
          break;
        }
        case EV.REVIVE: if (v) v.revived++; if (P[e.b]) P[e.b].revives++; break;
        case EV.ABILITY: if (v) v.abil++; break;
        case EV.DASH: if (v) v.dash++; break;
        case EV.PICKUP: if (v) v.picks++; break;
        case EV.STUN: if (v) { if (e.b === 9) v.whiffs++; else if (!this.disc || e.b >= 7) v.stunned++; } break;
        case EV.THROW:
          if (v) { v.throws++; this.lastThrow = { id: e.a, t: T }; this.shots.push({ x: e.x, y: e.y, team: this.team(e.a), id: e.a, goal: false, t: T }); }
          break;
        case EV.CATCH:
          if (v) {
            const lt = this.lastThrow;
            if (lt && lt.id !== e.a && T - lt.t < 4) {
              if (this.team(lt.id) === this.team(e.a) && e.b === 0) { P[lt.id].passes++; this.assist = { from: lt.id, to: e.a, t: T }; }
              else if (e.b === 1) { v.intercepts++; P[lt.id].lost++; }
            }
            this.lastThrow = null;
          }
          break;
        case EV.STEAL: if (v) { v.steals++; if (P[e.b]) P[e.b].lost++; } this.assist = null; break;
        case EV.DSTUN: if (v && e.b > 0) v.stuns += e.b; break;
        case EV.POINTS: this.pend = { team: e.a, pts: e.b }; break;
        case EV.GOAL: {
          const pts = this.pend && this.pend.team === e.a ? this.pend.pts : 2; this.pend = null;
          const sc = e.b < 255 && P[e.b] ? e.b : -1;
          let ast = -1;
          if (sc >= 0) {
            P[sc].pts += pts; P[sc].goals++; if (pts === 3) P[sc].threes++;
            if (this.assist && this.assist.to === sc && T - this.assist.t < 4 && this.assist.from !== sc) { ast = this.assist.from; P[ast].assists++; }
            for (let k = this.shots.length - 1; k >= 0; k--) if (this.shots[k].id === sc) { this.shots[k].goal = true; break; }
          }
          this.sc[e.a] += pts;
          this.lastGoal = { t: T, team: e.a, scorer: sc, pts, assist: ast, score: [...this.sc] };
          this.goals.push(this.lastGoal); this.assist = null; this.lastThrow = null;
          break;
        }
        case EV.ROUND_END: case EV.MATCH_END: if (!this.disc) this.endRound(e, s); break;
        default: break;
      }
    }
  }

  sample(s) {
    if (!s) return;
    this.last = s;
    if (s.tick === this.lastTick) return;
    const dt = this.lastTick < 0 ? 0 : Math.min(0.2, Math.max(0, (s.tick - this.lastTick) / TICK)); this.lastTick = s.tick;
    const play = s.phase === PHASE.ROUND;
    if (play && !this.disc && !this.cur) this.newRound();
    if (play) { this.T += dt; this.lastRT = s.roundTicks / TICK; }
    const w = (this.map && this.map.w) || 1600, h = (this.map && this.map.h) || 900;
    s.players.forEach((q, i) => {
      const P = this.p[i]; if (!P) return;
      const pr = this.pos[i];
      if (play && q.alive) {
        if (pr) { const d = Math.hypot(q.x - pr.x, q.y - pr.y); if (d < 260) P.dist += d; }
        P.alive += dt; if (q.jetting) P.jet += dt;
        const gx = Math.max(0, Math.min(this.gw - 1, Math.floor((q.x / w) * this.gw))), gy = Math.max(0, Math.min(this.gh - 1, Math.floor((q.y / h) * this.gh)));
        this.heat[this.team(i)][gy * this.gw + gx] += 1;
      }
      this.pos[i] = { x: q.x, y: q.y };
    });
    if (this.disc && s.disc && play && s.disc.owner >= 0 && this.p[s.disc.owner]) {
      const o = s.disc.owner, P = this.p[o];
      P.poss += dt; this.poss[this.team(o)] += dt; P.longest = Math.max(P.longest, s.disc.hold || 0);
    }
    if (play && this.T - this.lastSampleT >= 1) {
      this.lastSampleT = this.T;
      if (!this.disc && s.em) {
        let a = 0, b = 0, n = 0; for (const c of s.em) { if (c === 0) a++; else if (c === 1) b++; else if (c === 2) n++; }
        this.timeline.push({ t: this.T, r: this.cur ? this.cur.n : 1, a, b, n });
      }
    }
    if (this.disc && play && this.T - this.lastPossT >= 2) this.possTl.push({ t: (this.lastPossT = this.T), p0: this.poss[0], p1: this.poss[1] });
  }

  endRound(e, s) {
    if (!this.cur) return;
    const c = this.cur; this.cur = null;
    c.winner = e.a; c.dur = this.lastRT || 1; c.end = this.T;
    const alive = s ? s.players.map((q, i) => (q.alive ? i : -1)).filter((i) => i >= 0) : [];
    const winTeam = c.winner;
    const losersDead = c.deaths.filter((d) => this.team(d.id) !== winTeam);
    const lastLoser = losersDead[losersDead.length - 1];
    c.how = lastLoser ? CAUSE[lastLoser.cause] : 'Draw';
    const aw = alive.filter((i) => this.team(i) === winTeam);
    const teamSize = this.meta.filter((m) => m.team === winTeam).length;
    c.lastId = aw.length ? aw[0] : -1;
    if (winTeam < 2 && aw.length === 1 && teamSize > 1) { c.clutchId = aw[0]; this.p[aw[0]].clutch++; } else c.clutchId = -1;
    this.rounds.push(c); this.lastRound = c;
  }

  // ---- MVP, ranking and awards
  terms(i) {
    const p = this.p[i], T = Math.max(1, this.T), out = [];
    const add = (label, val, w, txt, icon) => { if (val) out.push({ label, val, score: val * w, txt, icon }); };
    if (this.disc) {
      const tp = Math.max(1, this.poss[0] + this.poss[1]);
      add('Points', p.pts, 3, `${p.pts} points`, 'target'); add('Assists', p.assists, 2, `${p.assists} assists`, 'pass');
      add('Steals', p.steals, 1.5, `${p.steals} steals`, 'hand'); add('Stuns', p.stuns, 1.5, `${p.stuns} stuns`, 'shock');
      add('Intercepts', p.intercepts, 1, `${p.intercepts} intercepts`, 'wall'); add('Passes', p.passes, 0.5, `${p.passes} passes`, 'pass');
      add('Possession', p.poss / tp, 4, `${pct(p.poss, tp)}% of the disc`, 'disc');
      add('Whiffs', -p.whiffs, 0.5, '', 'skull'); add('Turnovers', -p.lost, 0.3, '', 'skull');
    } else {
      add('Captures', p.caps, 3, `${p.caps} captures`, 'node'); add('Revives', p.revives, 4, `${p.revives} revives`, 'medic');
      add('Survival', p.alive / T, 6, `${pct(p.alive, T)}% survival`, 'shield'); add('Clutch', p.clutch, 5, `${p.clutch} clutch ${p.clutch === 1 ? 'win' : 'wins'}`, 'bolt');
      add('First captures', p.firstCaps, 1, `${p.firstCaps} first captures`, 'bird'); add('Falls', -p.deaths, 1.5, '', 'skull');
    }
    return out;
  }

  finish(winner) {
    const rows = this.p.map((_, i) => {
      const terms = this.terms(i); let total = terms.reduce((a, t) => a + t.score, 0);
      if (winner < 2 && this.team(i) === winner) total += 2;
      return { id: i, total, terms, why: terms.filter((t) => t.score > 0 && t.txt).sort((a, b) => b.score - a.score).slice(0, 3) };
    });
    const rank = [...rows].sort((a, b) => b.total - a.total);
    const defs = this.disc
      ? [['Sharpshooter', 'target', (p) => p.pts, (v) => `${v} points`], ['Playmaker', 'pass', (p) => p.assists, (v) => `${v} assists`], ['Thief', 'hand', (p) => p.steals, (v) => `${v} steals`],
        ['Enforcer', 'shock', (p) => p.stuns, (v) => `${v} stuns landed`], ['Iron Wall', 'wall', (p) => p.intercepts, (v) => `${v} intercepts`], ['Long Shot', 'star', (p) => p.threes, (v) => `${v} three-pointers`],
        ['Disc Hog', 'disc', (p) => p.poss, (v) => `${Math.round(v)} s with the disc`]]
      : [['Node Master', 'node', (p) => p.caps, (v) => `${v} captures`], ['Medic', 'medic', (p) => p.revives, (v) => `${v} revives`], ['Survivor', 'shield', (p) => p.alive, (v) => `${Math.round(v)} s alive`],
        ['Clutch King', 'bolt', (p) => p.clutch, (v) => `${v} solo ${v === 1 ? 'win' : 'wins'}`], ['Early Bird', 'bird', (p) => p.firstCaps, (v) => `${v} first captures`], ['Marathon', 'run', (p) => p.dist / 20, (v) => `${Math.round(v)} m run`],
        ['Crash Test', 'skull', (p) => (p.deaths >= 2 ? p.deaths : 0), (v) => `fell ${v} times`], ['Power Hungry', 'star', (p) => p.picks, (v) => `${v} power-ups`]];
    const awards = [];
    for (const [name, icon, fn, fmt] of defs) {
      let best = -1, bv = 0, tie = false;
      this.p.forEach((p, i) => { const v = fn(p); if (v > bv) { bv = v; best = i; tie = false; } else if (v === bv && v > 0) tie = true; });
      if (best >= 0 && bv > 0 && !(tie && awards.filter((a) => a.id === best).length)) awards.push({ name, icon, id: best, value: bv, text: fmt(Math.round(bv * 10) / 10) });
    }
    this.res = { winner, rows, rank, mvp: rank[0] || null, awards };
    return this.res;
  }
}

// ---------------------------------------------------------------- tiny helpers
const IC = {
  node: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.2"/>', medic: '<path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5z"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.4 8-8 9-4.6-1-8-4-8-9V6z"/>', bolt: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>',
  bird: '<path d="M3 17c5 0 8-3 9-8 1 2 3 3 5 3-1 4-5 8-10 8"/><path d="M17 12l4-1"/>', skull: '<circle cx="12" cy="11" r="7"/><path d="M9 11h.01M15 11h.01M9 18v3M15 18v3"/>',
  run: '<path d="M5 6l6 6-6 6M12 6l6 6-6 6"/>', target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  pass: '<circle cx="6" cy="12" r="3"/><circle cx="18" cy="12" r="3"/><path d="M9 12h6M13 9l3 3-3 3"/>', hand: '<path d="M8 12a4 4 0 1 1 4 4M4 12h4M12 16v4"/>',
  shock: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>', wall: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 12h16M12 5v7M8 12v7M16 12v7"/>',
  star: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>', disc: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/>',
  crown: '<path d="M4.5 18.5h15M5.5 18.5L4 8l5 4 3-6 3 6 5-4-1.5 10.5z"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
};
const ico = (k, c = 'ico') => `<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true">${IC[k] || IC.star}</svg>`;
const tcls = (t) => (t ? 'tb' : 'ta');

function countUp(node, to, ms = 800, suffix = '', reduced = false) {
  if (reduced || to <= 0) { node.textContent = to + suffix; return; }
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
    node.textContent = Math.round(to * e) + suffix;
    if (k < 1 && node.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Hatch + dot patterns make teams distinguishable without colour.
const DEFS = '<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2" height="6" fill="rgba(255,255,255,.35)"/></pattern></defs>';

function mapOutline(map, W, H) {
  if (!map) return '';
  const mw = map.w || 1600, mh = map.h || 900, sx = W / mw, sy = H / mh; let g = '';
  if (map.kind === 'disc') {
    const pts = (map.outline || [[0, 0], [map.w, 0], [map.w, map.h], [0, map.h]]).map(([x, y]) => `${(x * sx).toFixed(1)},${(y * sy).toFixed(1)}`).join(' ');
    g += `<polygon class="mo" points="${pts}"/>`;
    for (const s of map.solids || []) if (s.kind === 'bumper') g += `<circle class="mb" cx="${(s.x1 * sx).toFixed(1)}" cy="${(s.y1 * sy).toFixed(1)}" r="${Math.max(2, s.r * sx).toFixed(1)}"/>`;
    const gw = (map.goalW || 320) * sx, gl = (map.goalLine || 300) * sy;
    g += `<rect class="mg1" x="${(W / 2 - gw / 2).toFixed(1)}" y="${(gl - 3).toFixed(1)}" width="${gw.toFixed(1)}" height="4"/><rect class="mg0" x="${(W / 2 - gw / 2).toFixed(1)}" y="${(H - gl - 1).toFixed(1)}" width="${gw.toFixed(1)}" height="4"/>`;
  } else {
    g += `<rect class="mo" x="1" y="1" width="${W - 2}" height="${H - 2}" rx="4"/>`;
    for (const w of map.walls || []) g += w.t === 'c' ? `<circle class="mb" cx="${w.x * sx}" cy="${w.y * sy}" r="${w.r * sx}"/>` : `<rect class="mb" x="${(w.x - w.w / 2) * sx}" y="${(w.y - w.h / 2) * sy}" width="${w.w * sx}" height="${w.h * sy}"/>`;
    for (const e of map.emitters || []) g += `<circle class="me" cx="${e.x * sx}" cy="${e.y * sy}" r="${Math.max(3, (e.len || e.R || e.r1 || 120) * sx * 0.5)}"/><circle class="mh" cx="${e.x * sx}" cy="${e.y * sy}" r="3"/>`;
  }
  return g;
}

// ---------------------------------------------------------------- charts
function momentumLaser(st) {
  const W = 440, H = 180, L = 36, R = 8, Tp = 10, B = 32, pw = W - L - R, ph = H - Tp - B, tl = st.timeline, Tt = Math.max(1, st.T);
  if (tl.length < 2) return '<p class="empty">Not enough data yet.</p>';
  const X = (t) => (L + (t / Tt) * pw).toFixed(1), Y = (f) => (Tp + (1 - f) * ph).toFixed(1);
  const tot = (d) => Math.max(1, d.a + d.b + d.n);
  const top = (fn) => tl.map((d) => `${X(d.t)},${Y(fn(d))}`);
  const band = (lo, hi) => [...top(hi), ...top(lo).reverse()].join(' ');
  const ca = (d) => d.a / tot(d), cn = (d) => (d.a + d.n) / tot(d);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Laser control over time">${DEFS}<clipPath id="rv"><rect class="rvr" x="${L}" y="0" width="${pw}" height="${H}"/></clipPath>`;
  for (const f of [0, 0.5, 1]) s += `<line class="gl" x1="${L}" x2="${W - R}" y1="${Y(f)}" y2="${Y(f)}"/><text class="ax" x="${L - 5}" y="${+Y(f) + 4}" text-anchor="end">${f * 100}%</text>`;
  s += `<g clip-path="url(#rv)"><polygon class="fa" points="${band(() => 0, ca)}"/><polygon class="fn" points="${band(ca, cn)}"/><polygon class="fb" points="${band(cn, () => 1)}"/><polygon class="fb" fill="url(#hatch)" points="${band(cn, () => 1)}"/></g>`;
  for (const r of st.rounds) { const x = X(r.start); s += `<line class="rm" x1="${x}" x2="${x}" y1="${Tp}" y2="${H - B}"/><text class="ax" x="${+x + 4}" y="${Tp + 10}">R${r.n}</text>`; }
  for (const k of st.kills) {
    const x = X(k.t), y = H - 10, tip = `${esc(st.name(k.id))} fell: ${CAUSE[k.cause]} (${fmtT(k.t)})`;
    s += k.team ? `<path class="kt kb" tabindex="0" data-tip="${tip}" d="M${+x - 4} ${y + 4}h8l-4 -8z"/>` : `<circle class="kt ka" tabindex="0" data-tip="${tip}" cx="${x}" cy="${y}" r="3.6"/>`;
  }
  for (const f of [0, 0.5, 1]) s += `<text class="ax" x="${X(f * Tt)}" y="${H - 1}" text-anchor="${f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}">${fmtT(f * Tt)}</text>`;
  return s + '</svg>';
}

function momentumDisc(st) {
  const W = 720, H = 220, L = 36, R = 10, Tp = 12, B = 48, pw = W - L - R, ph = H - Tp - B, Tt = Math.max(1, st.T);
  const maxS = Math.max(6, st.sc[0], st.sc[1]), X = (t) => L + (t / Tt) * pw, Y = (v) => Tp + (1 - v / maxS) * ph;
  const line = (team) => { let sc = 0, d = `M${X(0).toFixed(1)} ${Y(0).toFixed(1)}`; for (const g of st.goals) { if (g.team !== team) continue; d += `H${X(g.t).toFixed(1)}V${Y(sc).toFixed(1)}`; sc += g.pts; d += `V${Y(sc).toFixed(1)}`; } return d + `H${X(Tt).toFixed(1)}`; };
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Score and possession over time">${DEFS}`;
  for (let v = 0; v <= maxS; v += maxS > 12 ? 5 : 2) s += `<line class="gl" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ax" x="${L - 5}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
  s += `<path class="ln la" pathLength="1" d="${line(0)}"/><path class="ln lb" pathLength="1" d="${line(1)}"/>`;
  for (const g of st.goals) {
    const x = X(g.t), y = Y(g.score[g.team]), tip = `${g.scorer >= 0 ? esc(st.name(g.scorer)) : TEAMN[g.team]} +${g.pts} at ${fmtT(g.t)}${g.assist >= 0 ? ' (assist ' + esc(st.name(g.assist)) + ')' : ''}`;
    s += g.pts === 3 ? `<path class="gm g3" tabindex="0" data-tip="${tip}" d="M${x} ${y - 7}l2.2 4.6 5 .6-3.7 3.4 1 5-4.5-2.5-4.5 2.5 1-5-3.7-3.4 5-.6z"/>` : `<circle class="gm ${tcls(g.team)}" tabindex="0" data-tip="${tip}" cx="${x}" cy="${y}" r="4.5"/>`;
  }
  // possession band (share of disc time per 2 s bucket)
  const by = H - B + 14;
  s += `<text class="ax" x="${L - 5}" y="${by + 9}" text-anchor="end">Disc</text>`;
  let prev = { t: 0, p0: 0, p1: 0 };
  for (const d of st.possTl) {
    const a = d.p0 - prev.p0, b = d.p1 - prev.p1, tt = a + b, x0 = X(prev.t), x1 = X(d.t);
    if (tt > 0.01) s += `<rect class="pwa" x="${x0.toFixed(1)}" y="${by}" width="${(x1 - x0).toFixed(1)}" height="12" style="opacity:${0.25 + 0.75 * (a / tt)}"/><rect class="pwb" x="${x0.toFixed(1)}" y="${by + 14}" width="${(x1 - x0).toFixed(1)}" height="6" style="opacity:${0.25 + 0.75 * (b / tt)}"/>`;
    prev = d;
  }
  for (const f of [0, 0.5, 1]) s += `<text class="ax" x="${X(f * Tt)}" y="${H - 1}" text-anchor="${f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}">${fmtT(f * Tt)}</text>`;
  return s + '</svg>';
}

function ganttLaser(st) {
  if (!st.rounds.length) return '<p class="empty">No rounds finished.</p>';
  const W = 440, LBL = 78, gap = 10, rowH = 19, hd = 20, n = st.meta.length, H = hd + n * rowH + 4, tot = st.rounds.reduce((a, r) => a + r.dur, 0), avail = W - LBL - gap * (st.rounds.length - 1) - 6;
  const order = st.meta.map((m, i) => i).sort((a, b) => st.team(a) - st.team(b));
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Survival per round">${DEFS}`;
  order.forEach((i, row) => {
    const y = hd + row * rowH; s += `<text class="ax rl ${tcls(st.team(i))}" x="${LBL - 6}" y="${y + 12}" text-anchor="end">    ${esc(st.name(i).slice(0, 10))}</text>`;
  });
  let x0 = LBL;
  st.rounds.forEach((r) => {
    const w = Math.max(24, (r.dur / tot) * avail);
    s += `<text class="ax" x="${x0}" y="12">${w > 130 ? `R${r.n} · ${r.winner < 2 ? TEAMN[r.winner] : 'Draw'} · ${fmtT(r.dur)}` : `R${r.n} · ${fmtT(r.dur)}`}</text>`;
    order.forEach((i, row) => {
      const y = hd + row * rowH, d = r.deaths.find((q) => q.id === i), end = d ? d.t : r.dur, bw = Math.max(3, (end / r.dur) * w);
      s += `<rect class="gb" x="${x0}" y="${y}" width="${w}" height="14" rx="3"/><rect class="gbar ${tcls(st.team(i))}" style="--w:${bw}px;animation-delay:${row * 40}ms" x="${x0}" y="${y}" width="${bw.toFixed(1)}" height="14" rx="3"/>`;
      if (st.team(i)) s += `<rect fill="url(#hatch)" x="${x0}" y="${y}" width="${bw.toFixed(1)}" height="14" rx="3" pointer-events="none"/>`;
      if (d) s += `<g class="gx" tabindex="0" data-tip="${esc(st.name(i))} fell at ${fmtT(d.t)}: ${CAUSE[d.cause]}"><circle cx="${(x0 + bw).toFixed(1)}" cy="${y + 7}" r="7"/><path d="M${x0 + bw - 2.5} ${y + 4.5}l5 5M${x0 + bw + 2.5} ${y + 4.5}l-5 5"/></g>`;
    });
    x0 += w + gap;
  });
  return s + '</svg>';
}

function heatmap(st, team) {
  const W = st.disc ? 120 : 230, H = st.disc ? 226 : 130, cw = W / st.gw, ch = H / st.gh, g = st.heat[team];
  let mx = 0; for (const v of g) mx = Math.max(mx, v);
  let s = `<svg class="heat" viewBox="0 0 ${W} ${H}" role="img" aria-label="${TEAMN[team]} heatmap">${DEFS}`;
  for (let y = 0; y < st.gh; y++) for (let x = 0; x < st.gw; x++) {
    const v = mx ? g[y * st.gw + x] / mx : 0; if (v < 0.03) continue;
    s += `<rect class="hc ${tcls(team)}" x="${(x * cw).toFixed(1)}" y="${(y * ch).toFixed(1)}" width="${cw.toFixed(1)}" height="${ch.toFixed(1)}" style="opacity:${(0.12 + v * 0.85).toFixed(2)}"/>`;
    if (team) s += `<rect fill="url(#hatch)" x="${(x * cw).toFixed(1)}" y="${(y * ch).toFixed(1)}" width="${cw.toFixed(1)}" height="${ch.toFixed(1)}" style="opacity:${(0.2 + v * 0.6).toFixed(2)}"/>`;
  }
  return s + mapOutline(st.map, W, H) + '</svg>';
}

function shotMap(st) {
  const W = 120, H = 226, sx = W / st.map.w, sy = H / st.map.h;
  let s = `<svg class="heat" viewBox="0 0 ${W} ${H}" role="img" aria-label="Shot map">` + mapOutline(st.map, W, H);
  for (const q of st.shots) {
    const x = q.x * sx, y = q.y * sy, tip = `${esc(st.name(q.id))}${q.goal ? ' scored' : ' threw'} (${fmtT(q.t)})`;
    if (q.goal) s += `<path class="sh g3" tabindex="0" data-tip="${tip}" d="M${x} ${y - 5}l1.6 3.3 3.6.4-2.7 2.4.8 3.6-3.3-1.8-3.3 1.8.8-3.6-2.7-2.4 3.6-.4z"/>`;
    else s += q.team ? `<path class="sh tb" tabindex="0" data-tip="${tip}" d="M${x} ${y - 3}l3 3-3 3-3-3z"/>` : `<circle class="sh ta" tabindex="0" data-tip="${tip}" cx="${x}" cy="${y}" r="2.6"/>`;
  }
  return s + '</svg>';
}

function donut(st) {
  const t = Math.max(0.01, st.poss[0] + st.poss[1]), a = (st.poss[0] / t) * 100;
  return `<svg class="donut" viewBox="0 0 120 120" role="img" aria-label="Possession"><circle class="dn0" cx="60" cy="60" r="44" pathLength="100"/><circle class="dn1" cx="60" cy="60" r="44" pathLength="100" stroke-dasharray="${100 - a} ${a}" stroke-dashoffset="${-a}"/><circle class="dn2" cx="60" cy="60" r="44" pathLength="100" stroke-dasharray="${a} ${100 - a}"/><text x="60" y="58" text-anchor="middle" class="dnv">${Math.round(a)}%</text><text x="60" y="74" text-anchor="middle" class="dnl">Cyan disc time</text></svg>`;
}

// ---------------------------------------------------------------- round card (overlay during the match)
export function buildRoundCard(ctx) {
  const { el, tx, st, kind } = ctx;
  const c = el('div', 'rc2 ' + (ctx.team === 1 ? 'b' : ctx.team === 0 ? 'a' : 'n'));
  const av = el('div', 'rcav'); if (ctx.avatar) av.appendChild(ctx.avatar);
  const body = el('div', 'rcbody');
  const sc = el('div', 'rcscore', `<b class="ca">0</b><i>-</i><b class="cb">0</b>`);
  body.append(tx('small', 'rckick', ctx.kicker), tx('h3', '', ctx.title));
  for (const line of ctx.lines) body.appendChild(tx('p', '', line));
  c.append(av, body, sc);
  const spark = sparkline(st, kind, ctx.round);
  if (spark) c.appendChild(el('div', 'rcspark', spark));
  const [a, b] = ctx.score;
  countUp(sc.querySelector('.ca'), a, 700, '', ctx.reduced); countUp(sc.querySelector('.cb'), b, 700, '', ctx.reduced);
  return c;
}

function sparkline(st, kind, round) {
  const W = 120, H = 34;
  if (kind === 'laser') {
    const tl = st.timeline.filter((d) => d.r === round); if (tl.length < 2) return '';
    const t0 = tl[0].t, t1 = tl[tl.length - 1].t || 1, X = (t) => ((t - t0) / Math.max(1, t1 - t0)) * W;
    const pts = (fn) => tl.map((d) => `${X(d.t).toFixed(1)},${(H - fn(d) * H).toFixed(1)}`);
    const f = (d) => d.a / Math.max(1, d.a + d.b + d.n), g = (d) => (d.a + d.n) / Math.max(1, d.a + d.b + d.n);
    return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><polygon class="fa" points="${pts(f).join(' ')} ${W},${H} 0,${H}"/><polygon class="fb" points="${pts(g).join(' ')} ${pts(f).reverse().join(' ')}" style="opacity:.0"/><polyline class="ln la" fill="none" points="${pts(f).join(' ')}"/><polyline class="ln lb" fill="none" points="${pts(g).join(' ')}"/></svg>`;
  }
  if (st.goals.length < 1) return '';
  const Tt = Math.max(1, st.T), mx = Math.max(6, st.sc[0], st.sc[1]);
  const line = (team) => { let sc = 0, d = `M0 ${H}`; for (const g of st.goals) { if (g.team !== team) continue; d += `H${(g.t / Tt * W).toFixed(1)}V${(H - sc / mx * H).toFixed(1)}`; sc += g.pts; d += `V${(H - sc / mx * H).toFixed(1)}`; } return d + `H${W}`; };
  return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><path class="ln la" fill="none" d="${line(0)}"/><path class="ln lb" fill="none" d="${line(1)}"/></svg>`;
}

// ---------------------------------------------------------------- full results
export function buildResults(ctx) {
  const { el, tx, st, meta } = ctx, res = st.res, disc = st.disc, reduced = ctx.reduced;
  const dispose = [];
  const root = el('div', 'rres');
  const w = res.winner, you = ctx.you, myTeam = you >= 0 && meta[you] ? meta[you].team : -1;
  const verdict = w > 1 ? 'DRAW' : myTeam < 0 ? TEAMN[w].toUpperCase() + ' WINS' : myTeam === w ? 'VICTORY' : 'DEFEAT';
  const side = w > 1 ? 'n' : w ? 'b' : 'a';

  // ---- banner
  const ban = el('header', 'rban ' + side + (myTeam === w ? ' win' : ' lose'));
  const left = el('div', 'rbl');
  left.append(tx('small', 'kicker', `${ctx.mapName} | ${ctx.modeName} | ${ctx.sizeText}`), tx('h1', 'rverdict', verdict));
  const sc = el('div', 'rbscore');
  for (const t of [0, 1]) {
    const box = el('div', 'rbs ' + tcls(t) + (w === t ? ' won' : ''));
    box.append(tx('span', 'rbn', TEAMN[t].toUpperCase()), tx('b', 'rbv', '0'));
    sc.appendChild(box); if (!t) sc.appendChild(tx('i', 'rbd', '-'));
  }
  ban.append(left, sc, el('i', 'sweep'));
  const spot = el('i', 'spot'); ban.appendChild(spot);
  root.appendChild(ban);
  const unit = disc ? ' pts' : '';
  setTimeout(() => sc.querySelectorAll('.rbv').forEach((n, i) => countUp(n, ctx.score[i], 900, '', reduced)), 250);

  // ---- tabs
  const tabs = el('div', 'seg rtabs three'); tabs.setAttribute('role', 'radiogroup'); tabs.setAttribute('aria-label', 'Results view');
  const panes = {};
  const names = [['sum', 'Summary'], ['graphs', 'Graphs'], ['players', 'Players']];
  const btns = names.map(([k, label]) => {
    const b = el('button', 'opt', `<span class="ol">${label}</span>`); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.k = 'rt-' + k;
    b.onclick = () => show(k); return b;
  });
  tabs.append(...btns); ban.appendChild(tabs);
  const stage = el('div', 'rstage');
  const built = {};
  const show = (k) => {
    btns.forEach((b, i) => { const on = names[i][0] === k; b.classList.toggle('sel', on); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
    if (!built[k]) { built[k] = true; panes[k] = k === 'sum' ? paneSummary() : k === 'graphs' ? paneGraphs() : panePlayers(); panes[k].classList.add('rpane'); stage.appendChild(panes[k]); }
    for (const [kk, p] of Object.entries(panes)) { p.classList.toggle('hidden', kk !== k); if (kk === k) { p.classList.remove('in'); void p.offsetWidth; p.classList.add('in'); } }
    ctx.onTab?.(k);
  };

  // ---- shared bits
  const pl = (i) => meta[i];
  const av = (i, size, cls = '') => { const a = ctx.avatar(pl(i).cls ?? 0, pl(i), pl(i).team, size); if (cls) a.classList.add(cls); return a; };
  const nameOf = (i) => (i === you ? 'You' : pl(i).name);
  const vs = (label, a, b, fmt = (x) => x) => {
    const tot = Math.max(0.0001, a + b), r = el('div', 'vs');
    r.innerHTML = `<b class="ca">${esc(fmt(a))}</b><span class="vl">${esc(label)}</span><b class="cb">${esc(fmt(b))}</b><i class="vbar"><u class="ta" style="--w:${(a / tot) * 100}%"></u><u class="tb" style="--w:${(b / tot) * 100}%"></u></i>`;
    return r;
  };
  const tsum = (fn) => [0, 1].map((t) => st.p.reduce((acc, p, i) => acc + (st.team(i) === t ? fn(p) : 0), 0));

  // ---------------- summary
  function paneSummary() {
    const pane = el('section', 'rsum');
    const m = res.mvp;
    const card = el('div', 'mvpcard ' + (m && pl(m.id).team ? 'b' : 'a'));
    if (m) {
      const p = pl(m.id), cls = classById(p.cls ?? 0), skin = skinById(p.skin ?? 0);
      const stage3 = el('div', 'mvp3d'); const cv = el('canvas', 'mvpcv'); let pv = null;
      if (ctx.createPreview) { try { pv = ctx.createPreview(cv); } catch { pv = null; } }
      if (pv) {
        const win = p.team === w && w < 2, mine = myTeam >= 0 && myTeam === w;
        pv.set({ cls: p.cls ?? 0, skin: p.skin ?? 0, face: p.fid, fc: p.fc ?? -1, fs: p.fs ?? 0, team: p.team, spin: false, yaw: 0.45, clip: 'Idle' });
        // winners cheer once, then dance; losing or drawn teams stay idle
        if (win) setTimeout(() => { try { pv.set({ clipOnce: myTeam < 0 || mine ? 'ThumbsUp' : 'Wave', clip: 'Dance' }); } catch { /* clips optional */ } }, 350);
        stage3.appendChild(cv);
        let vis = true; const onVis = () => { vis = !document.hidden; };
        document.addEventListener('visibilitychange', onVis);
        const t = setInterval(() => { if (vis) { try { pv.resize(); } catch { /* ignore */ } } }, 1500);
        dispose.push(() => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); try { pv.dispose(); } catch { /* gone */ } });
        setTimeout(() => { try { pv.resize(); } catch { /* ignore */ } }, 60);
      }
      else stage3.appendChild(av(m.id, 384, 'big'));
      const crown = el('span', 'mvpk', `${ico('crown')}<b>MVP</b>`);
      const info = el('div', 'mvpi');
      const nm = tx('h2', '', nameOf(m.id)); info.appendChild(nm);
      info.appendChild(el('div', 'mvpsub', `<span class="gtile" style="--c:${cls.color}">${ctx.glyph(cls.id)}</span><span>${esc(cls.name)}</span><span class="dim">${esc(skin.name)}</span>${pl(m.id).bot ? '<span class="tag">Bot</span>' : ''}`));
      const why = el('div', 'why');
      for (const t of m.why) why.appendChild(el('span', 'chip2', `${ico(t.icon)}<b>${esc(t.txt)}</b>`));
      if (!m.why.length) why.appendChild(el('span', 'chip2', `${ico('star')}<b>Team player</b>`));
      info.appendChild(why);
      const tip = el('span', 'info', `<i>i</i>`); tip.tabIndex = 0;
      tip.dataset.tip = disc ? 'MVP score: 3 per point, 2 per assist, 1.5 per steal or stun landed, 1 per intercept, 0.5 per completed pass, plus disc share and a +2 team win bonus. Whiffs and turnovers cost a little.' : 'MVP score: 3 per capture, 4 per revive, up to 6 for survival share, 5 per clutch win, 1 per first capture, minus 1.5 per fall, plus a +2 team win bonus.';
      info.appendChild(tip);
      card.append(crown, stage3, info);
    } else card.appendChild(tx('p', 'empty', 'No MVP this time.'));
    // podium + awards + versus
    const right = el('div', 'rrt');
    const pod = el('div', 'podium');
    [1, 0, 2].forEach((ri) => {
      const r = res.rank[ri]; if (!r) return;
      const col = el('div', `pc p${ri + 1} ${tcls(pl(r.id).team)}`);
      col.append(av(r.id, 192), tx('b', 'pn', nameOf(r.id)), tx('small', '', `${Math.round(r.total * 10) / 10} pts`), el('span', 'pb', `<em>${ri + 1}</em>`));
      pod.appendChild(col);
    });
    right.appendChild(pod);
    const aw = el('div', 'awards');
    for (const a of res.awards.slice(0, 8)) {
      const c = el('div', 'award ' + tcls(pl(a.id).team), `<span class="ai">${ico(a.icon)}</span><span class="at"><b>${esc(a.name)}</b><small></small></span>`);
      c.querySelector('small').textContent = `${nameOf(a.id)} | ${a.text}`; aw.appendChild(c);
    }
    right.appendChild(aw);
    const vsbox = el('div', 'vsbox');
    if (disc) {
      const tp = Math.max(1, st.poss[0] + st.poss[1]);
      vsbox.append(vs('Points', ...st.sc), vs('Disc time', pct(st.poss[0], tp), pct(st.poss[1], tp), (x) => x + '%'), vs('Steals', ...tsum((p) => p.steals)), vs('Stuns', ...tsum((p) => p.stuns)), vs('Passes', ...tsum((p) => p.passes)));
    } else {
      const ctl = st.timeline.length ? [0, 1].map((t) => Math.round(st.timeline.reduce((a, d) => a + (t ? d.b : d.a) / Math.max(1, d.a + d.b + d.n), 0) / st.timeline.length * 100)) : [0, 0];
      vsbox.append(vs('Rounds', ...ctx.score), vs('Lasers owned', ctl[0], ctl[1], (x) => x + '%'), vs('Captures', ...tsum((p) => p.caps)), vs('Revives', ...tsum((p) => p.revives)), vs('Falls', ...tsum((p) => p.deaths)));
    }
    right.appendChild(vsbox);
    pane.append(card, right);
    return pane;
  }

  // ---------------- graphs
  function paneGraphs() {
    const pane = el('section', 'rgraphs');
    const gc = (title, legend, html, cls = '') => { const c = el('div', 'gc2 ' + cls); c.innerHTML = `<header><h3>${esc(title)}</h3><span class="lg">${legend}</span></header>`; const b = el('div', 'gbody'); b.innerHTML = html; c.appendChild(b); return c; };
    const LEG = '<i class="k ka"></i>Cyan <i class="k kb"></i>Magenta';
    if (disc) {
      pane.appendChild(gc('Score and possession', LEG + ' <i class="k kg"></i>+3', momentumDisc(st), 'wide'));
      const tp = Math.max(0.01, st.poss[0] + st.poss[1]);
      const bars = st.meta.map((m, i) => ({ i, v: st.p[i].poss })).sort((a, b) => b.v - a.v).map(({ i, v }) => `<div class="pbar ${tcls(st.team(i))}"><span>${esc(st.name(i).slice(0, 12))}</span><i style="--w:${(v / Math.max(0.01, Math.max(...st.p.map((p) => p.poss)))) * 100}%"></i><em>${Math.round(v)} s</em></div>`).join('');
      pane.appendChild(gc('Disc possession', '', `<div class="poss">${donut(st)}<div class="pbars">${bars}</div></div>`));
      pane.appendChild(gc('Shot map', '<i class="k ka"></i>Cyan <i class="k kb"></i>Magenta <i class="k kg"></i>Goal', st.shots.length ? shotMap(st) : '<p class="empty">No throws.</p>', 'tall'));
      pane.appendChild(gc('Where teams played', LEG, `<div class="heats">${heatmap(st, 0)}${heatmap(st, 1)}</div>`, 'tall'));
      const log = st.goals.map((g) => `<li class="${tcls(g.team)}"><b>${fmtT(g.t)}</b><span>${g.scorer >= 0 ? esc(st.name(g.scorer)) : TEAMN[g.team]} +${g.pts}${g.assist >= 0 ? ' <small>assist ' + esc(st.name(g.assist)) + '</small>' : ''}</span><em>${g.score[0]}-${g.score[1]}</em></li>`).join('');
      pane.appendChild(gc('Scoring log', '', log ? `<ol class="slog">${log}</ol>` : '<p class="empty">No goals.</p>'));
    } else {
      pane.appendChild(gc('Laser control', LEG + ' <i class="k kn"></i>Yellow', momentumLaser(st)));
      const strip = st.rounds.map((r) => `<li class="${r.winner > 1 ? '' : tcls(r.winner)}"><b>R${r.n}</b><span>${r.winner < 2 ? TEAMN[r.winner] : 'Draw'}</span><small>${fmtT(r.dur)} | ${esc(r.how)}${r.clutchId >= 0 ? ' | solo: ' + esc(st.name(r.clutchId)) : ''}</small></li>`).join('');
      pane.appendChild(gc('Rounds', '', strip ? `<ol class="rstrip">${strip}</ol>` : '<p class="empty">No rounds finished.</p>'));
      pane.appendChild(gc('Survival', LEG + ' <i class="k kx"></i>Fell', ganttLaser(st)));
      pane.appendChild(gc('Where teams played', LEG, `<div class="heats w">${heatmap(st, 0)}${heatmap(st, 1)}</div>`));
    }
    return pane;
  }

  // ---------------- players table
  function panePlayers() {
    const pane = el('section', 'rplayers');
    const cols = disc
      ? [['pts', 'Pts', (p) => p.pts], ['goals', 'Goals', (p) => p.goals], ['ast', 'Ast', (p) => p.assists], ['pass', 'Pass', (p) => p.passes], ['stl', 'Steal', (p) => p.steals], ['stn', 'Stun', (p) => p.stuns], ['int', 'Int', (p) => p.intercepts, 1], ['pos', 'Disc s', (p) => Math.round(p.poss), 1], ['dst', 'Dist m', (p) => Math.round(p.dist / 20), 1]]
      : [['cap', 'Capt', (p) => p.caps], ['rev', 'Rev', (p) => p.revives], ['fall', 'Falls', (p) => p.deaths], ['alv', 'Alive s', (p) => Math.round(p.alive)], ['cl', 'Clutch', (p) => p.clutch, 1], ['fc', 'First', (p) => p.firstCaps, 1], ['ab', 'Abil', (p) => p.abil, 1], ['dst', 'Dist m', (p) => Math.round(p.dist / 20), 1]];
    const rowsData = st.meta.map((m, i) => ({ i, score: Math.round(res.rows[i].total * 10) / 10, v: cols.map((c) => c[2](st.p[i])) }));
    const mx = cols.map((_, k) => Math.max(1, ...rowsData.map((r) => r.v[k])));
    const table = el('table', 'ptab');
    const head = el('thead'); const hr = el('tr'); hr.appendChild(el('th', 'pl', '<span>Player</span>'));
    let sortK = -1, sortDir = -1;
    const mkTh = (label, k, lo) => { const th = el('th', lo ? 'lo' : ''); const b = el('button', 'sortb', `${esc(label)}<i></i>`); b.type = 'button'; b.onclick = () => { if (sortK === k) sortDir = -sortDir; else { sortK = k; sortDir = -1; } hr.querySelectorAll('th').forEach((t) => t.removeAttribute('aria-sort')); th.setAttribute('aria-sort', sortDir < 0 ? 'descending' : 'ascending'); renderRows(); }; th.appendChild(b); return th; };
    cols.forEach((c, k) => hr.appendChild(mkTh(c[1], k, c[3])));
    const sth = mkTh('MVP', -2, 0); sth.classList.add('mvpc'); hr.appendChild(sth);
    head.appendChild(hr); table.appendChild(head);
    const body = el('tbody'); table.appendChild(body);
    const cells = new Map();
    rowsData.forEach((r) => {
      const m = meta[r.i], cls = classById(m.cls ?? 0), tr = el('tr', tcls(m.team) + (r.i === you ? ' you' : ''));
      const td = el('td', 'pl'); const wrap = el('div', 'pcell'); wrap.appendChild(el('i', 'tbar')); wrap.appendChild(av(r.i, 96, 'tiny'));
      const nt = el('div', 'pnm'); nt.appendChild(tx('b', '', r.i === you ? `${m.name} (you)` : m.name));
      nt.appendChild(el('small', '', `<span style="color:var(--c)">${ctx.glyph(cls.id)}</span>${esc(cls.name)} | ${esc(skinById(m.skin ?? 0).name)}${m.bot ? ' | Bot' + (m.tier >= 0 && ctx.tierName ? ' ' + esc(ctx.tierName(m.tier)) : '') : ''}`));
      nt.style.setProperty('--c', cls.color); wrap.appendChild(nt);
      if (res.mvp && res.mvp.id === r.i) wrap.appendChild(el('span', 'pcrown', ico('crown')));
      td.appendChild(wrap); tr.appendChild(td);
      cols.forEach((c, k) => { const t = el('td', c[3] ? 'lo' : ''); t.innerHTML = `<i class="cbar" style="--w:${(r.v[k] / mx[k]) * 100}%"></i><b>${r.v[k]}</b>`; tr.appendChild(t); });
      const ts = el('td', 'mvpc'); ts.innerHTML = `<b>${r.score}</b>`; tr.appendChild(ts);
      cells.set(r.i, tr);
    });
    const renderRows = () => {
      const arr = [...rowsData];
      if (sortK === -2) arr.sort((a, b) => sortDir * (a.score - b.score)); else if (sortK >= 0) arr.sort((a, b) => sortDir * (a.v[sortK] - b.v[sortK])); else arr.sort((a, b) => b.score - a.score);
      body.replaceChildren(...arr.map((r) => cells.get(r.i)));
    };
    renderRows();
    pane.appendChild(table);
    return pane;
  }

  // tooltip (one shared element, delegated)
  const tip = el('div', 'rtip'); root.appendChild(tip);
  const showTip = (e) => {
    const t = e.target.closest ? e.target.closest('[data-tip]') : null; if (!t) { tip.classList.remove('on'); return; }
    tip.textContent = t.getAttribute('data-tip');
    const r = t.getBoundingClientRect(), rr = root.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(rr.width - 230, r.left - rr.left + r.width / 2 - 110)) + 'px'; tip.style.top = (r.top - rr.top - 8) + 'px'; tip.classList.add('on');
  };
  root.addEventListener('pointerover', showTip); root.addEventListener('focusin', showTip); root.addEventListener('pointerleave', () => tip.classList.remove('on')); root.addEventListener('focusout', () => tip.classList.remove('on'));

  root.appendChild(stage);
  const foot = el('footer', 'pfoot rfoot'); root.appendChild(foot);
  show('sum');

  // calm confetti for the winning side (capped, short, skipped with reduced effects)
  if (!reduced && w < 2 && (myTeam === w || myTeam < 0)) {
    const cv = el('canvas', 'confetti'); ban.appendChild(cv);
    const rect = ban.getBoundingClientRect(); cv.width = Math.max(300, rect.width | 0); cv.height = Math.max(120, rect.height | 0);
    const g = cv.getContext('2d'), cols2 = w ? ['#ff4a3d', '#ffd0fb', '#ffe14a', '#ffffff'] : ['#2f7bff', '#c6f6ff', '#ffe14a', '#ffffff'];
    const ps = Array.from({ length: 110 }, () => ({ x: Math.random() * cv.width, y: -Math.random() * cv.height, vx: (Math.random() - 0.5) * 22, vy: 30 + Math.random() * 50, s: 2 + Math.random() * 3, c: cols2[(Math.random() * cols2.length) | 0], ph: Math.random() * 6 }));
    const t0 = performance.now(); let last = t0, raf = 0;
    const step = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; const el2 = (now - t0) / 1000;
      g.clearRect(0, 0, cv.width, cv.height);
      for (const p of ps) { p.x += (p.vx + Math.sin(el2 * 2 + p.ph) * 14) * dt; p.y += p.vy * dt; g.globalAlpha = Math.max(0, 1 - el2 / 4.2); g.fillStyle = p.c; g.fillRect(p.x, p.y, p.s, p.s * 1.6); }
      if (el2 < 4.2 && cv.isConnected) raf = requestAnimationFrame(step); else cv.remove();
    };
    raf = requestAnimationFrame(step); dispose.push(() => cancelAnimationFrame(raf));
  }
  return { node: root, footer: foot, dispose: () => dispose.forEach((f) => f()) };
}
