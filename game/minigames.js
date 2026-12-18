// Vyro Disc League · Skill Arcade
import { recordLabResult } from './records.js';
import { activeGamepad, moveSpatial } from './gamepad-nav.js';

const GOLD = '#ffbf32', CYAN = '#19e3ff', PINK = '#ff65a7', LILAC = '#bc9aff', MINT = '#4df2b0', ORANGE = '#ff8a42';
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const fmt = n => n.toLocaleString();
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const read = (key, fallback) => { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* Private browsing */ } };
const sfx = (key, value = 0) => window.__audio?.play?.(key, 0, 0, value);
const LOCAL_SCORES_KEY = 'll-mg-local-v1';
const FAVORITES = 'll-mg-favorites';
const readJSON = (key, fallback) => { try { return JSON.parse(read(key, '')) ?? fallback; } catch { return fallback; } };

export const GAMES = [
  { id: 'golf', name: 'DISC GOLF', skill: 'Shooting', accent: GOLD, length: '9 holes',
    desc: 'Bank around the pink shields into the gold cup. Sink your first throw for gold. Each bank adds 150; each star adds 100.' },
  { id: 'drones', name: 'DRONE PASS', skill: 'Passing', accent: CYAN, length: '45 sec',
    desc: 'Lead the moving cyan target. Bank or bend passes for bonus points. Every two catches raise your multiplier up to ×5. A recall breaks the streak.' },
  { id: 'juke', name: 'JUKE RUSH', skill: 'Juking', accent: LILAC, length: '3 shields',
    desc: 'Stay clear of tacklers. Cut across a red lane as they lunge for 220 points. Collect gold stars for 120 each.' },
  { id: 'onetimer', name: 'CHAIN BLITZ', skill: 'Chain shots', accent: ORANGE, length: '10 feeds',
    desc: 'Fire as the feed reaches the catch zone. Time it on gold for a perfect shot. Beat the keeper on the lit side for 180 extra.' },
  { id: 'keeper', name: 'KEEPER WALL', skill: 'Goaltending', accent: MINT, length: '12 shots',
    desc: 'Guard the cyan goal. Read the shot, then dive into its path. Diving saves earn 120 extra; consecutive stops build your streak.' },
];
const game = id => GAMES.find(gm => gm.id === id);

function createArcadeNet(onUpdate) {
  let ws, reconnectT, activeJoin = null, connected = false;
  let boards = {}, counts = {};
  const send = msg => { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); };
  const connect = () => {
    try {
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`);
      ws.onopen = () => {
        send({ t: 'mgWatch' });
        if (activeJoin) send({ t: 'mgJoin', game: activeJoin });
      };
      ws.onmessage = ev => {
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === 'mgInit') { boards = m.boards || {}; connected = true; }
        else if (m.t === 'mgBoard' || m.t === 'mgJoined') boards[m.game] = m.board || [];
        else if (m.t !== 'mgCounts') return;
        if (m.counts) counts = m.counts;
        onUpdate();
      };
      ws.onclose = () => {
        connected = false; counts = {}; onUpdate();
        clearTimeout(reconnectT); reconnectT = setTimeout(connect, 2500);
      };
    } catch { /* Local scores still work offline. */ }
  };
  fetch('/api/minigames').then(r => r.ok ? r.json() : null).then(d => {
    if (d && !connected) { boards = d.boards || {}; counts = d.counts || {}; onUpdate(); }
  }).catch(() => {});
  connect();
  return {
    get connected() { return connected; },
    get counts() { return counts; },
    get boards() { return boards; },
    join(game) { activeJoin = game; send({ t: 'mgJoin', game }); },
    leave() { activeJoin = null; send({ t: 'mgLeave' }); },
    submitScore(game, name, score, meta, color) {
      const all = readJSON(LOCAL_SCORES_KEY, {});
      if (score > 0 && (!all[game] || score >= all[game].score)) {
        all[game] = { name, score, meta, at: Date.now() };
        write(LOCAL_SCORES_KEY, JSON.stringify(all));
      }
      send({ t: 'mgScore', game, name, score, meta, color });
    },
  };
}

// A fixed court keeps travel times, hit boxes and scoring identical on phones and desktops.
const W = 1080, H = 600, STEP = 1 / 120, R = 18;
const point = (x, y) => ({ x, y });
const wall = (x1, y1, x2, y2, color = PINK) => ({ x1, y1, x2, y2, color });
const star = (x, y) => ({ x, y, r: 12 });
const bumper = (x, y, r, amp = 0, speed = 0) => ({ x, y, r, amp, speed, base: y });
const holes = [
  () => ({ name: 'Single bank', par: 2, tee: point(140, 372), cup: point(940, 372),
    walls: [wall(540, 150, 540, 462)], stars: [star(540, 72)] }),
  () => ({ name: 'Banana curve', par: 2, tee: point(140, 336), cup: point(940, 336),
    walls: [wall(562, 204, 562, 468)], bumpers: [bumper(778, 456, 22)], stars: [star(562, 132)] }),
  () => ({ name: 'Prism ricochet', par: 2, tee: point(140, 432), cup: point(940, 168),
    walls: [wall(475, 192, 475, 408), wall(378, 120, 702, 54, CYAN)], bumpers: [bumper(734, 324, 24)], stars: [star(594, 138)] }),
  () => ({ name: 'The chicane', par: 3, tee: point(140, 156), cup: point(940, 444),
    walls: [wall(410, 0, 410, 384, '#b2cced'), wall(691, 216, 691, H, '#b2cced')], stars: [star(551, 300)] }),
  () => ({ name: 'Turbo slingshot', par: 2, tee: point(140, 450), cup: point(940, 168),
    walls: [wall(518, 264, 518, 504)], boost: { x: 400, y: 132, w: 280, h: 84 }, bumpers: [bumper(713, 348, 22)], stars: [star(659, 174)] }),
  () => ({ name: 'Goal shield wrap', par: 3, tee: point(140, 300), cup: point(896, 300),
    walls: [wall(767, 156, 767, 444)], bumpers: [bumper(464, 186, 21), bumper(464, 414, 21)], stars: [star(896, 84), star(896, 516)] }),
  () => ({ name: 'Keeper drone', par: 2, tee: point(140, 300), cup: point(940, 300),
    walls: [wall(432, 30, 583, 120, CYAN), wall(432, 570, 583, 480, CYAN)], bumpers: [bumper(767, 300, 25, 156, 1.85)], stars: [star(605, 84)] }),
  () => ({ name: 'S-curve slalom', par: 3, tee: point(140, 192), cup: point(940, 228),
    walls: [wall(432, 84, 432, 348), wall(713, 252, 713, 516)], stars: [star(432, 444), star(713, 156)] }),
  () => ({ name: 'Finale labyrinth', par: 3, tee: point(140, 420), cup: point(940, 204),
    walls: [wall(367, 192, 497, 396, CYAN), wall(670, 432, 778, 216, CYAN)],
    bumpers: [bumper(562, 150, 20), bumper(562, 450, 20), bumper(842, 300, 21, 132, 2.1)], stars: [star(562, 300)] }),
];

function moveDisc(d, course, dt, time) {
  const speed = Math.hypot(d.vx, d.vy);
  if (Math.abs(d.spin) > .02) {
    const a = d.spin * 2.05 * Math.min(1, speed / 500) * dt, c = Math.cos(a), sn = Math.sin(a);
    [d.vx, d.vy] = [d.vx * c - d.vy * sn, d.vx * sn + d.vy * c];
    d.spin *= Math.exp(-.55 * dt);
  }
  d.x += d.vx * dt; d.y += d.vy * dt;
  let hit = null;
  function reflect(x, y, r, rest, color) {
    const dist = Math.hypot(d.x - x, d.y - y);
    if (!dist || dist >= r) return;
    const nx = (d.x - x) / dist, ny = (d.y - y) / dist, vn = d.vx * nx + d.vy * ny;
    d.x = x + nx * r; d.y = y + ny * r;
    if (vn >= 0) return;
    d.vx -= (1 + rest) * vn * nx; d.vy -= (1 + rest) * vn * ny;
    d.spin *= .5; hit = color;
  }
  if (d.x < R || d.x > W - R) { d.x = clamp(d.x, R, W - R); d.vx *= -.94; d.spin *= .5; hit = CYAN; }
  if (d.y < R || d.y > H - R) { d.y = clamp(d.y, R, H - R); d.vy *= -.94; d.spin *= .5; hit = CYAN; }
  for (const w of course.walls) {
    const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
    const t = clamp(((d.x - w.x1) * dx + (d.y - w.y1) * dy) / (dx * dx + dy * dy), 0, 1);
    reflect(w.x1 + t * dx, w.y1 + t * dy, R + 5, w.color === CYAN ? 1.04 : .95, w.color);
  }
  for (const b of course.bumpers || []) reflect(b.x, b.base + Math.sin(time * b.speed) * b.amp, R + b.r, 1.08, LILAC);
  const p = course.boost;
  if (p && d.x > p.x && d.x < p.x + p.w && d.y > p.y && d.y < p.y + p.h && d.vx > -80) d.vx += 1650 * dt;
  const damp = Math.exp(-.42 * dt) * Math.min(1, 1650 / (Math.hypot(d.vx, d.vy) || 1));
  d.vx *= damp; d.vy *= damp;
  return hit;
}

const solar = '<img class="mg-solar" src="/assets/brand/solar-cut.svg" alt="Vyro Disc League">';
const button = (action, label, cls = '') => `<button class="${cls}" data-a="${action}">${label}</button>`;
const swap = () => !!window.__flow?.gamepad?.swap;
function controls(id, device) {
  const pad = device === 'pad', touch = device === 'touch';
  const [move, aim, throwBtn, dash] = swap() ? ['RS', 'LS', 'LT', 'RT'] : ['LS', 'RS', 'RT', 'LT'];
  if (id === 'golf' || id === 'drones') {
    if (pad) return [`${aim} Aim`, `${move} Curve`, `${throwBtn} Hold & release`, 'X Recall'];
    return touch ? ['Pull back to throw', 'Sweep to curve', 'Tap to recall'] :
      ['Pull back & release', 'Sweep to curve', 'Space Recall'];
  }
  if (id === 'onetimer') return pad ? [`${aim} Aim`, `${throwBtn} / A Fire on gold`] :
    touch ? ['Tap your target on gold'] : ['Mouse Aim', 'Click on gold'];
  const action = id === 'juke' ? 'Juke' : 'Dive';
  return pad ? [`${move} Move`, `${dash} / A ${action}`] : touch ? ['Drag to move', `Tap ${action}`] : ['WASD Move', `Space ${action}`];
}
const hints = list => list.map(text => `<span>${text.replace(/^(LS|RS|LT|RT|X|A|B|☰|D-pad|LB \/ RB|WASD|P|Enter|Esc|Space)\s/, '<kbd>$1</kbd> ')}</span>`).join('');

export function mountMiniGames(host, { onClose, getPlayerName, setPlayerName } = {}) {
  if (!document.querySelector('link[href="/game/arcade.css"]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet'; link.href = '/game/arcade.css'; document.head.append(link);
  }
  const el = document.createElement('div');
  el.className = 'mg-wrap';
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Skill Arcade');
  el.innerHTML = `
    <section class="mg-hub">
      <div class="mg-shell">
        <header class="mg-head">
          <div class="mg-brand">${solar}<div><small>Vyro Disc League</small><h2>Skill Arcade</h2></div></div>
          <div class="mg-tools">${button('name', '')}${button('invite', 'Invite friends')}${button('close', '← Home')}</div>
        </header>
        <div class="mg-switch">
          <nav class="mg-tabs" aria-label="Arcade pages">${button('games', 'Games')}${button('boards', 'Leaderboards')}</nav>
          <span class="mg-live"></span>
        </div>
        <nav class="mg-cards" aria-label="Skill games">${GAMES.map((gm, i) => `
          <button class="mg-nav" data-gid="${gm.id}" style="--ac:${gm.accent};--i:${i}">
            <span class="mg-tag"><b>0${i + 1}</b>${gm.skill}<i></i></span>
            <canvas width="480" height="264" aria-hidden="true"></canvas>
            <strong>${gm.name}</strong><small></small>
          </button>`).join('')}
          ${button('all', 'Overall', 'mg-nav')}
        </nav>
        <article class="mg-detail mg-glass">
          <div class="mg-summary">
            <div class="mg-eyebrow"></div><h3></h3><p></p><div class="mg-hints"></div>
          </div>
          <div class="mg-go">
            <div class="mg-personal"></div>
            ${button('play', 'Play', 'mg-primary mh-play')}
            <div class="mg-actions">${button('favorite', '☆ Favorite')}${button('ranking', 'View board')}</div>
          </div>
        </article>
        <article class="mg-board mg-glass" hidden>
          <div class="mg-boardhead"><div><small></small><h3></h3></div>${button('play', 'Play', 'mg-primary')}</div>
          <div class="mg-table"></div>
        </article>
        <div class="mg-help"></div>
      </div>
    </section>
    <section class="mg-play" hidden>
      <header class="mg-hud mg-glass">
        <div class="mg-brand">${solar}<div><small class="mg-gtitle"></small><strong class="mg-stage"></strong></div></div>
        <div class="mg-stats">${['score', 'combo', 'extra'].map(key => `<div data-s="${key}"><small></small><b></b></div>`).join('')}</div>
        <div class="mg-tools">${button('pause', 'Ⅱ Pause')}${button('hub', 'Hub')}</div>
      </header>
      <div class="mg-progress"><div class="mg-scorecard"></div><div class="mg-chase"></div></div>
      <canvas class="mg-cv" tabindex="-1"></canvas>
      <div class="mg-foot"><div class="mg-keys mg-hints"></div>${button('dash', 'Juke', 'mg-primary')}</div>
    </section>
    <div class="mg-over" hidden><section class="mg-modal mg-glass"></section></div>`;
  host.append(el);
  const $ = (sel, root = el) => root.querySelector(sel);
  const hub = $('.mg-hub'), play = $('.mg-play'), overlay = $('.mg-over'), modal = $('.mg-modal');
  const cards = [...el.querySelectorAll('[data-gid]')], cv = $('.mg-cv'), ctx = cv.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const favorites = new Set(readJSON(FAVORITES, []));
  let name = 'PLAYER', selected = 'golf', board = false, overall = false, popup = '', device = 'keys';
  let state, raf, last, previousFocus, priorButtons = [], priorDirection = '', repeatAt = 0;
  let view, pointer = null, stick = point(0, 0), lastSwap = swap();
  const keys = new Set();
  const net = createArcadeNet(() => {
    if (el.hidden) return;
    if (state) state.rivals = rows(state.id).filter(r => !mine(r));
    else refreshScores();
  });
  const liveCount = () => Object.values(net.counts).reduce((a, b) => a + b, 0);
  const mine = row => !row.bot && row.name.toLowerCase() === name.toLowerCase();
  function rows(id) {
    const list = [...(net.boards[id] || [])], local = readJSON(LOCAL_SCORES_KEY, {})[id];
    if (local?.score > 0 && typeof local.name === 'string') {
      const i = list.findIndex(r => !r.bot && r.name.toLowerCase() === local.name.toLowerCase());
      if (i < 0) list.push(local);
      else if (list[i].score < local.score) list[i] = local;
    }
    return list.sort((a, b) => b.score - a.score);
  }
  function combined() {
    const totals = new Map();
    for (const gm of GAMES) rows(gm.id).forEach((row, i) => {
      const key = `${!!row.bot}:${row.name.toLowerCase()}`;
      const entry = totals.get(key) || { ...row, score: 0, games: 0, crowns: 0 };
      entry.score += row.score; entry.games++; if (!i) entry.crowns++;
      entry.meta = `${entry.games}/5 games · ${entry.crowns} wins`;
      totals.set(key, entry);
    });
    return [...totals.values()].sort((a, b) => b.score - a.score);
  }
  function refreshScores() {
    const n = liveCount();
    $('.mg-live').textContent = !net.connected ? 'Local scores' : n ? `${n} playing now` : 'LAN live';
    $('[data-a=name]').textContent = `✎ ${name}`;
    cards.forEach(card => {
      const id = card.dataset.gid, list = rows(id), best = list.find(mine)?.score || 0;
      const tier = ['', 'Bronze', 'Silver', 'Gold'][Math.min(3, list.filter(r => r.bot && r.score <= best).length)];
      $('small', card).textContent = best ? `${tier || 'Best'} · ${fmt(best)}` : game(id).length;
      $('i', card).textContent = favorites.has(id) ? '★' : net.counts[id] ? `● ${net.counts[id]}` : '';
    });
    const list = overall ? combined() : rows(selected);
    const best = list.find(mine)?.score;
    $('.mg-personal').textContent = best ? `Personal best · ${fmt(best)}` : list.length ? `First target · ${fmt(list.at(-1).score)}` : 'Set the first score';
    if (!board) return;
    $('.mg-boardhead small').textContent = overall ? 'Best scores combined' : best ? `Personal best · ${fmt(best)}` : 'Top scores';
    $('.mg-boardhead h3').textContent = overall ? 'Overall standings' : game(selected).name;
    $('.mg-boardhead button').hidden = overall;
    const table = $('.mg-table');
    // Keep the focused row mounted while live results arrive.
    const focused = document.activeElement;
    const index = [...table.children].indexOf(focused);
    table.innerHTML = list.map((row, i) => `
      <div class="mg-row${mine(row) ? ' me' : ''}" tabindex="0">
        <b>${String(i + 1).padStart(2, '0')}</b>
        <strong>${esc(row.name)} ${mine(row) ? '<small>You</small>' : ''}</strong>
        <span>${row.bot && !overall ? 'Pace setter' : esc(row.meta || '—')}</span>
        <div><i style="width:${100 * row.score / Math.max(1, list[0].score)}%"></i></div>
        <b>${fmt(row.score)}</b>
      </div>`).join('') || '<p>No scores yet. Play a round to set the pace.</p>';
    if (index >= 0) focus(table.children[index] || $('[data-a=boards]'));
  }
  function select(id) {
    selected = id; overall = false;
    const gm = game(id);
    el.style.setProperty('--ac', gm.accent);
    cards.forEach(card => card.setAttribute('aria-pressed', card.dataset.gid === id));
    $('[data-a=all]').setAttribute('aria-pressed', 'false');
    $('.mg-eyebrow').textContent = `${gm.skill}  /  ${gm.length}`;
    $('.mg-summary h3').textContent = gm.name;
    $('.mg-summary p').textContent = gm.desc;
    $('.mh-play').textContent = `▶ Play ${gm.name}`;
    $('[data-a=favorite]').textContent = favorites.has(id) ? '★ Saved' : '☆ Favorite';
    refreshScores(); prompts();
  }
  function showHub(showBoard = false) {
    if (state) net.leave();
    state = null; popup = ''; resetInput(); board = showBoard;
    play.hidden = true; overlay.hidden = true; hub.hidden = false;
    hub.classList.toggle('boards', board);
    $('.mg-detail').hidden = board; $('.mg-board').hidden = !board;
    $('[data-a=all]').hidden = !board;
    $('[data-a=boards]').setAttribute('aria-pressed', board);
    $('[data-a=games]').setAttribute('aria-pressed', !board);
    select(selected); hub.scrollTop = 0; focus($(`[data-gid="${selected}"]`));
  }
  function prompts() {
    const gp = device === 'pad';
    el.dataset.device = device;
    $('.mg-help').innerHTML = hints(gp ? ['D-pad Navigate', 'A Select', 'LB / RB Tabs', 'B Back'] :
      device === 'touch' ? [board ? 'Tap a game to see scores' : 'Tap a game to play'] : ['Arrows Navigate', 'Enter Select', 'Esc Back']);
    lastSwap = swap();
    const info = controls(selected, device);
    if (popup === 'pause') $('.mg-hints', modal).innerHTML = hints(info);
    $('.mg-summary .mg-hints').innerHTML = hints(info);
    $('.mg-keys').innerHTML = hints([...info, ...(gp ? ['☰ Pause', 'B Hub'] : device === 'keys' ? ['P Pause'] : [])]);
    $('[data-a=dash]').hidden = !state?.p || device !== 'touch';
    const hint = $('.mg-dialog-help');
    if (hint) hint.textContent = gp ? `D-pad Move  ·  A Select  ·  ${popup === 'name' ? 'X Delete  ·  ' : ''}B Back` : device === 'keys' ? 'Enter Select  ·  Esc Back' : '';
  }
  function useDevice(next) {
    if (device === next && lastSwap === swap()) return;
    device = next; prompts();
  }
  function focus(node) {
    if (!node) return;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function showPopup(kind, body) {
    resetInput(); popup = kind;
    modal.innerHTML = `${solar}${body}<small class="mg-dialog-help"></small>`;
    overlay.hidden = false; overlay.scrollTop = 0; prompts();
    focus($('button', modal));
  }
  function pause() {
    if (!state || state.done) return;
    if (popup) {
      overlay.hidden = true; popup = ''; last = performance.now(); focus(cv);
      return;
    }
    showPopup('pause', `<small>${game(state.id).name}</small><h2>Paused</h2><p>${game(state.id).desc}</p>
      <div class="mg-hints">${hints(controls(state.id, device))}</div>
      <div class="mg-actions">${button('pause', 'Resume', 'mg-primary')}${button('retry', 'Restart')}
      ${state.id === 'golf' && state.tries > 1 && !state.next ? button('skip', 'Skip hole') : ''}${button('hub', 'Skill hub')}</div>`);
  }
  function editName() {
    showPopup('name', `<h2>Leaderboard name</h2>
      <input class="mg-name" aria-label="Leaderboard name" maxlength="14" value="${esc(name)}" autocomplete="off" data-fresh>
      <div class="mg-letters">${[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'].map(c => button('letter', c)).join('')}</div>
      <div class="mg-actions">${button('erase', '⌫ Delete')}${button('space', 'Space')}${button('save', 'Save', 'mg-primary')}${button('cancel', 'Cancel')}</div>`);
    const input = $('.mg-name');
    input.addEventListener('input', () => delete input.dataset.fresh);
    if (device !== 'pad') { input.focus(); input.select(); }
  }
  function back() {
    if (popup === 'name') { popup = ''; overlay.hidden = true; focus($('[data-a=name]')); }
    else if (popup === 'pause') pause();
    else if (state || board) showHub();
    else close();
  }
  function finish(meta) {
    const s = state;
    if (s.done) return;
    s.done = true;
    const best = rows(s.id).find(mine)?.score || 0;
    net.submitScore(s.id, name, s.score, meta, game(s.id).accent);
    if (s.id === 'golf') recordLabResult({ score9: s.score, golds: s.medals.filter(m => m === 'Gold').length });
    if (s.id === 'drones') recordLabResult({ droneCombo: s.maxCombo });
    sfx(s.score > best ? 'ui_confirm' : 'goal', 1);
    showPopup('result', `<small class="mo-kicker">${game(s.id).name} · Complete</small>
      <h2 class="mo-score">${fmt(s.score)} <small>PTS</small></h2>
      <strong>${meta}</strong><p>${s.score > best ? 'New personal best' : `Personal best · ${fmt(best)}`} · ${esc(name)}</p>
      <div class="mg-actions">${button('retry', 'Play again', 'mg-primary')}${button('boards', 'Leaderboard')}${button('hub', 'Skill hub')}</div>`);
  }

  function launch(id) {
    resetInput(); selected = id; popup = '';
    overlay.hidden = true; hub.hidden = true; play.hidden = false;
    const gm = game(id);
    el.style.setProperty('--ac', gm.accent);
    $('.mg-gtitle').textContent = gm.name;
    $('.mg-scorecard').hidden = id !== 'golf';
    $('[data-a=dash]').textContent = id === 'juke' ? 'Juke' : 'Dive';
    const s = state = {
      id, score: 0, time: 0, remainder: 0, combo: 0, maxCombo: 0, wait: id === 'golf' ? 0 : 1.25,
      rivals: rows(id).filter(r => !mine(r)), effects: [], trail: [], shot: 0,
    };
    if (id === 'golf') {
      s.medals = []; nextHole(s);
    } else if (id === 'drones') {
      s.catches = 0;
      s.course = { tee: point(150, 300), walls: [wall(497, 180, 497, 420)],
        bumpers: [bumper(670, 132, 21), bumper(670, 468, 21)] };
      s.aim = -.66; s.spin = 0; spawnDrone(s);
    } else if (id === 'onetimer') {
      s.goals = s.perfects = 0;
      s.guard = { x: 896, y: 300, vy: 170 };
      s.goal = { x: 961, top: 144, bottom: 456 };
      feed(s);
    } else {
      s.p = { x: id === 'juke' ? 540 : 205, y: 300, vx: 0, vy: 0, cooldown: 0, dash: 0, immune: 0 };
      if (id === 'juke') {
        s.shields = 3; s.jukes = 0; s.wave = .4; s.foes = [];
        s.stars = [star(180, 140), star(410, 437), star(544, 109), star(782, 225), star(887, 492)];
      } else {
        s.goal = { x: 119, top: 132, bottom: 468 };
        s.saves = 0; prepareShot(s);
      }
    }
    net.join(id); prompts(); updateHud(s); focus(cv); last = performance.now();
  }
  function stat(key, title, value) {
    const node = $(`[data-s="${key}"]`);
    const label = $('small', node), number = $('b', node);
    if (label.textContent !== title) label.textContent = title;
    if (number.textContent !== String(value)) number.textContent = value;
  }
  function updateHud(s) {
    const stage = $('.mg-stage');
    stat('score', 'Score', fmt(s.score));
    let title;
    if (s.id === 'golf') {
      title = `${s.medals.length + 1}/9 · ${s.course.name}`;
      stat('combo', 'Throw', s.tries); stat('extra', 'Par', s.course.par);
    } else if (s.id === 'drones') {
      title = `${Math.ceil(45 - s.time)}s · ${s.catches} caught`;
      stat('combo', 'Streak', s.combo); stat('extra', 'Next', `×${multiplier(s.combo)}`);
    } else if (s.id === 'onetimer') {
      title = `Feed ${s.shot}/10 · ${s.goals} goals`;
      stat('combo', 'Streak', s.combo); stat('extra', 'Perfect', s.perfects);
    } else {
      const juke = s.id === 'juke';
      title = juke ? `${s.time.toFixed(1)}s · ${s.shields} shields` : `Shot ${s.shot}/12 · ${s.saves} saves`;
      stat('combo', juke ? 'Jukes' : 'Streak', juke ? s.jukes : s.combo);
      stat('extra', juke ? 'Juke' : 'Dive', s.p.cooldown > 0 ? `${s.p.cooldown.toFixed(1)}s` : 'Ready');
    }
    if (stage.textContent !== title) stage.textContent = title;
    const target = s.rivals.findLast(r => r.score > s.score);
    const chase = $('.mg-chase');
    const msg = target ? `Beat ${target.name} · ${fmt(target.score)}` : s.rivals.length ? 'Top score' : 'Free practice';
    if (chase.textContent !== msg) chase.textContent = msg;
    chase.style.setProperty('--fill', target ? `${100 * s.score / target.score}%` : '100%');
  }
  function impact(s, pos, color, text = '', size = 80) {
    if (reduced.matches && !text) return;
    s.effects.push({ ...point(pos.x, pos.y), color, text, size, age: 0 });
  }
  function streak(s) {
    s.combo++; s.maxCombo = Math.max(s.maxCombo, s.combo);
  }
  function nextHole(s) {
    s.course = holes[s.medals.length]();
    s.tries = 1; s.spin = 0; s.aim = s.medals.length ? 0 : -.74;
    s.disc = null; s.next = 0; s.trail.length = 0;
    $('.mg-scorecard').innerHTML = holes.map((_, i) =>
      `<span data-medal="${s.medals[i] || ''}" class="${i === s.medals.length ? 'current' : ''}" title="${s.medals[i] || `Hole ${i + 1}`}">${i + 1}</span>`).join('');
  }
  function completeHole(s, medal) {
    s.medals.push(medal);
    if (s.medals.length === 9) finish(`${s.medals.filter(m => m === 'Gold').length}/9 gold · ${s.medals.filter(m => m === 'Skip').length} skipped`);
    else nextHole(s);
  }
  function spawnDrone(s) {
    const dir = Math.random() < .5 ? 1 : -1;
    s.drone = { x: rand(748, 945), y: dir > 0 ? 84 : 516, vx: rand(-20, 20), vy: dir * Math.min(260, 125 + s.combo * 14) };
  }
  const multiplier = combo => Math.min(5, 1 + Math.floor(combo / 2));
  function release(s) {
    if (!s.charging || s.disc || s.next) return;
    s.charging = false;
    if (s.power >= .065) {
      s.disc = shot(s); s.curved = Math.abs(s.disc.spin) >= .25; s.wait = 0;
      sfx('throw', s.curved ? 1.25 : s.power);
      impact(s, s.disc, s.curved ? PINK : CYAN);
    }
    s.power = null; s.spin = 0;
  }
  function recall(s) {
    if (!s.disc || s.disc.returning || s.next) return;
    s.disc.returning = true;
    if (s.id === 'golf') s.tries++;
    else s.combo = 0;
  }
  function stepSling(s, dt) {
    const golf = s.id === 'golf', d = s.disc;
    if (!golf) {
      if (s.time >= 45) { finish(`${s.catches} catches · ${s.maxCombo} best streak`); return; }
      const dr = s.drone;
      dr.x += dr.vx * dt; dr.y += dr.vy * dt;
      if (dr.y < 84 || dr.y > 516) { dr.y = clamp(dr.y, 84, 516); dr.vy *= -1; }
      if (dr.x < 735 || dr.x > 972) { dr.x = clamp(dr.x, 735, 972); dr.vx *= -1; }
    }
    if (s.next) {
      if (s.time >= s.next) completeHole(s, s.medal);
      return;
    }
    if (!d) {
      if (s.charging && s.charging !== 'pointer') s.power = Math.min(1, s.power + dt * .95);
      if (device === 'keys' && !pointer) {
        s.aim += (Number(keys.has('arrowright')) - Number(keys.has('arrowleft'))) * dt * 1.45;
        s.spin = clamp(s.spin + (Number(keys.has('e')) - Number(keys.has('q'))) * dt * 1.35, -1, 1);
      }
      return;
    }
    if (d.returning) {
      const tee = s.course.tee, k = Math.min(1, dt * Math.max(26, 2600 / (distance(d, tee) || 1)));
      d.x += (tee.x - d.x) * k; d.y += (tee.y - d.y) * k;
      if (distance(d, tee) <= 20) {
        s.disc = null; s.trail.length = 0;
        if (d.caught) spawnDrone(s);
      }
      return;
    }
    d.age += dt;
    const hit = moveDisc(d, s.course, dt, s.time);
    if (hit) { d.banks++; sfx(hit === LILAC ? 'field' : 'wall', 12 + d.banks * 3); impact(s, d, hit); }
    if (golf) {
      for (const token of s.course.stars) if (!token.got && distance(d, token) < R + token.r + 4) {
        token.got = true; s.score += 100; sfx('mg_star'); impact(s, token, GOLD, '+100');
      }
      if (distance(d, s.course.cup) < 36) {
        s.medal = s.tries === 1 ? 'Gold' : s.tries <= s.course.par ? 'Silver' : 'Bronze';
        const gain = 200 + d.banks * 150 + (s.curved ? 200 : 0) + ({ Gold: 300, Silver: 150, Bronze: 50 })[s.medal];
        s.score += gain; s.next = s.time + 1;
        Object.assign(d, s.course.cup); sfx('goal', 1); impact(s, d, GOLD, `${s.medal} +${gain}`, 160);
        return;
      }
    } else if (distance(d, s.drone) < 42) {
      const gain = (s.curved ? (d.banks ? 350 : 280) : (d.banks ? 250 : 150)) * multiplier(s.combo);
      s.score += gain; s.catches++; streak(s);
      d.returning = d.caught = true;
      sfx('mg_save', s.combo); impact(s, d, CYAN, `${s.curved ? 'Curve' : d.banks ? 'Bank' : 'Catch'} +${gain}`, 130);
      return;
    }
    if (Math.hypot(d.vx, d.vy) < 120 || d.age > 7) recall(s);
  }

  function movePlayer(s, dt) {
    const p = s.p, keeper = s.id === 'keeper';
    p.cooldown = Math.max(0, p.cooldown - dt); p.dash = Math.max(0, p.dash - dt); p.immune = Math.max(0, p.immune - dt);
    if (!p.dash) {
      const dir = movement(), k = 1 - Math.exp(-12 * dt);
      p.vx += (dir.x * (keeper ? 300 : 310) - p.vx) * k;
      p.vy += (dir.y * (keeper ? 340 : 310) - p.vy) * k;
    }
    p.x = clamp(p.x + p.vx * dt, keeper ? s.goal.x + 22 : R, keeper ? 454 : W - R);
    p.y = clamp(p.y + p.vy * dt, R, H - R);
  }
  function dash(s) {
    const p = s.p, keeper = s.id === 'keeper';
    if (p.cooldown) return;
    let { x, y } = movement();
    if (!x && !y) {
      if (keeper && s.disc) { x = s.disc.x - p.x; y = s.disc.y - p.y; }
      else { x = p.vx; y = p.vy; }
    }
    const k = (keeper ? 640 : 680) / (Math.hypot(x, y) || 1);
    p.vx = x * k; p.vy = y * k; p.dash = keeper ? .24 : .22; p.cooldown = keeper ? 1.1 : 1.65;
    s.wait = 0; sfx('juke'); impact(s, p, game(s.id).accent);
  }
  function stepJuke(s, dt) {
    const p = s.p;
    s.score += Math.floor(s.time * 40) - Math.floor((s.time - dt) * 40);
    for (const token of s.stars) if (distance(p, token) < 33) {
      s.score += 120; sfx('mg_star'); impact(s, token, GOLD, '+120');
      do { token.x = rand(108, 972); token.y = rand(72, 528); } while (distance(p, token) < 86);
    }
    s.wave -= dt;
    if (s.wave <= 0 && s.foes.length < Math.min(9, 3 + Math.floor(s.time / 8))) {
      s.wave = Math.max(.75, 1.8 - s.time * .02);
      const edge = Math.floor(rand(0, 4));
      const f = { x: edge < 2 ? (edge ? W - 20 : 20) : rand(20, W - 20),
        y: edge >= 2 ? (edge === 2 ? 20 : H - 20) : rand(20, H - 20), vx: 0, vy: 0, phase: 'chase', t: 0 };
      if (distance(p, f) < 210) { f.x = W - f.x; f.y = H - f.y; }
      s.foes.push(f);
    }
    for (const f of s.foes) {
      f.t -= dt;
      const d = distance(f, p) || 1, dx = (p.x - f.x) / d, dy = (p.y - f.y) / d;
      if (f.phase === 'chase') {
        const speed = Math.min(255, 165 + s.time * 2.2), k = 1 - Math.exp(-6 * dt);
        f.vx += (dx * speed - f.vx) * k; f.vy += (dy * speed - f.vy) * k;
        f.x += f.vx * dt; f.y += f.vy * dt;
        if (d < 155) Object.assign(f, { phase: 'wind', t: .36, dx, dy, dodged: false });
      } else if (f.phase === 'wind' && f.t <= 0) {
        f.phase = 'lunge'; f.t = .42;
      } else if (f.phase === 'lunge') {
        f.x += f.dx * 540 * dt; f.y += f.dy * 540 * dt;
        if (!f.dodged && p.dash && d < 88) {
          f.dodged = true; s.jukes++; s.score += 220; sfx('mg_save', s.jukes); impact(s, p, GOLD, 'Close juke +220');
        }
        if (f.t <= 0 || f.x < 16 || f.x > W - 16 || f.y < 16 || f.y > H - 16) {
          Object.assign(f, { phase: 'recover', t: .6, vx: 0, vy: 0, x: clamp(f.x, 16, W - 16), y: clamp(f.y, 16, H - 16) });
        }
      } else if (f.phase === 'recover' && f.t <= 0) f.phase = 'chase';
      if (!p.immune && !p.dash && f.phase !== 'recover' && !f.dodged && distance(p, f) < 30) {
        p.immune = 1.25; s.shields--; sfx('discHit'); impact(s, p, PINK, 'Shield lost', 120);
        s.foes.splice(s.foes.indexOf(f), 1);
        if (!s.shields) finish(`${Math.round(s.time)}s · ${s.jukes} jukes`);
        break;
      }
    }
  }

  function feed(s) {
    s.shot++; s.hotTop = Math.random() < .5;
    s.spot = point(475, rand(180, 420));
    const d = s.disc = point(130, Math.random() < .5 ? 96 : 504);
    const k = (360 + s.shot * 26) / distance(s.spot, d);
    d.vx = (s.spot.x - d.x) * k; d.vy = (s.spot.y - d.y) * k;
    s.target = 300; s.trail.length = 0; s.resolved = false;
  }
  function fire(s) {
    const d = s.disc;
    if (s.wait > 0 || s.resolved || d.fired) return;
    const dist = distance(d, s.spot);
    if (dist > 64) {
      if (!d.early) { d.early = true; s.combo = 0; sfx('discHit'); impact(s, s.spot, ORANGE, 'Too early'); }
      return;
    }
    d.fired = true; d.perfect = dist <= 34;
    if (d.perfect) s.perfects++;
    const dx = s.goal.x - d.x, dy = s.target - d.y;
    const k = ((d.perfect ? 1020 : 800) + Math.min(5, s.combo) * 115) / Math.hypot(dx, dy);
    d.vx = dx * k; d.vy = dy * k;
    sfx('throw', 1); impact(s, d, d.perfect ? GOLD : CYAN, d.perfect ? 'Perfect' : '');
  }
  function stepChain(s, dt) {
    if (s.resolved) {
      if (s.time >= s.resolved) {
        if (s.shot >= 10) finish(`${s.goals}/10 goals · ${s.perfects} perfect`);
        else { feed(s); sfx('throw', .5); }
      }
      return;
    }
    const d = s.disc, g = s.guard;
    g.y += g.vy * dt;
    if (g.y < 163 || g.y > 437) g.vy *= -1;
    const step = Math.min(dt, (s.goal.x - d.x) / d.vx);
    d.x += d.vx * step; d.y += d.vy * step;
    let feedback;
    if (!d.fired && d.x > s.spot.x && distance(d, s.spot) > 64) feedback = 'Missed timing';
    else if (d.fired && distance(d, g) < 33) feedback = 'Saved';
    else if (d.x >= s.goal.x) {
      if (d.y < s.goal.top || d.y > s.goal.bottom) feedback = 'Wide';
      else {
        s.goals++; streak(s);
        const hot = s.hotTop ? d.y < 300 : d.y > 300;
        const gain = (d.perfect ? 350 : 200) + (hot ? 180 : 0) + s.combo * 40;
        s.score += gain; sfx('goal', 1); impact(s, d, GOLD, `${hot ? 'Corner' : 'Goal'} +${gain}`, 140);
        s.resolved = s.time + .75;
      }
    }
    if (feedback) {
      s.combo = 0; sfx('discHit'); impact(s, d, ORANGE, feedback); s.resolved = s.time + .7;
    }
  }

  function prepareShot(s) {
    s.shot++;
    const kind = s.shot <= 2 ? 'Rocket' : ['Bank', 'Curve', 'Rocket', 'Curve', 'Rocket'][(s.shot - 3) % 5];
    const from = point(928, rand(120, 480)), target = rand(158, 442);
    const bend = (Math.random() < .5 ? 1 : -1);
    const end = kind === 'Bank' ? 2 * (bend > 0 ? H - 14 : 14) - target : target;
    const speed = Math.min(760, 460 + s.shot * 26) * (kind === 'Bank' ? 1.06 : 1);
    s.launcher = { ...from, kind, end, bend, duration: Math.hypot(from.x - s.goal.x, from.y - end) / speed };
    s.trail.length = 0;
  }
  function stepKeeper(s, dt) {
    if (s.resolved) {
      if (s.time < s.resolved) return;
      if (s.shot >= 12) { finish(`${s.saves}/12 saves · ${s.maxCombo} best streak`); return; }
      s.resolved = false; prepareShot(s); s.wait = .48; return;
    }
    const a = s.launcher;
    if (!s.disc) { s.disc = { ...a, t: 0 }; sfx('throw', .85); impact(s, a, ORANGE); }
    const d = s.disc, p = s.p;
    // The curve ends on target, and mirrored banks reflect at the actual disc radius.
    const t = d.t = Math.min(1, d.t + dt / a.duration);
    d.x = a.x + (s.goal.x - a.x) * t;
    d.y = a.y + (a.end - a.y) * t;
    if (a.kind === 'Curve') d.y += a.bend * 96 * Math.sin(t * Math.PI);
    if (d.y < 14 || d.y > H - 14) {
      d.y = d.y < 14 ? 28 - d.y : 2 * (H - 14) - d.y;
      if (!d.banked) { d.banked = true; sfx('wall', 14); impact(s, d, CYAN); }
    }
    if (distance(d, p) < 32 + (p.dash ? 12 : 4)) {
      s.saves++; streak(s);
      const gain = (p.dash ? 320 : 200) + (a.kind === 'Curve' ? 120 : a.kind === 'Bank' ? 100 : 0) + s.combo * 35;
      s.score += gain; sfx('mg_save', s.combo); impact(s, p, MINT, `${p.dash ? 'Dive' : 'Save'} +${gain}`, 120);
    } else if (t >= 1) {
      s.combo = 0; sfx('discHit'); impact(s, d, PINK, 'Conceded', 110);
    } else return;
    s.disc = null; s.resolved = s.time + .35;
  }

  // Rotate the court, not the HUD, when the device is held upright.
  function fit() {
    const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
    if (!w || !h) return;
    const vertical = h > w, scale = vertical ? Math.min(w / H, h / W) : Math.min(w / W, h / H);
    view = { w, h, vertical, scale, dpr };
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  }
  new ResizeObserver(fit).observe(cv);
  function world(x, y) { return view?.vertical ? point(-y, x) : point(x, y); }
  function coords(e) {
    const rect = cv.getBoundingClientRect();
    const v = world((e.clientX - rect.left - rect.width / 2) / view.scale, (e.clientY - rect.top - rect.height / 2) / view.scale);
    return point(v.x + W / 2, v.y + H / 2);
  }
  function movement() {
    if (device === 'keys') {
      const key = (a, b) => Number(keys.has(a) || keys.has(b));
      const x = key('d', 'arrowright') - key('a', 'arrowleft'), y = key('s', 'arrowdown') - key('w', 'arrowup');
      const m = Math.max(1, Math.hypot(x, y));
      return world(x / m, y / m);
    }
    return stick;
  }
  function resetInput() {
    keys.clear(); stick = point(0, 0); pointer = null;
    if (state?.charging) { state.charging = false; state.power = null; state.spin = 0; }
  }
  function navigate(dx, dy) {
    const scope = popup ? modal : hub;
    const options = [...scope.querySelectorAll('button, input, .mg-row')].filter(b => b.offsetWidth && !b.disabled && !(device === 'pad' && b.tagName === 'INPUT'));
    const current = document.activeElement;
    const next = moveSpatial(options, current, dx, dy);
    focus(next);
    if (next && next !== current) sfx('ui_click');
  }
  function readButtons(pad) {
    return pad ? Array.from(pad.buttons, b => !!b?.pressed || b?.value > .28) : [];
  }
  function analog(pad, i) {
    const x = pad.axes[i] || 0, y = pad.axes[i + 1] || 0, m = Math.hypot(x, y);
    const k = m <= .18 ? 0 : Math.min(1, (m - .18) / .82) / m;
    return point(x * k, y * k);
  }
  function poll(now) {
    const pad = activeGamepad(), prev = priorButtons, buttons = priorButtons = readButtons(pad);
    if (!pad) {
      if (prev.length && device === 'pad') {
        if (state && !popup) pause();
        useDevice('keys'); resetInput();
      }
      return;
    }
    const pressed = n => buttons[n] && !prev[n];
    const move = analog(pad, swap() ? 2 : 0), aim = analog(pad, swap() ? 0 : 2);
    const dx = +buttons[15] - +buttons[14] || 0, dy = +buttons[13] - +buttons[12] || 0;
    if (move.x || move.y || aim.x || aim.y || buttons.some((b, i) => b && !prev[i]) || state?.charging === 'pad') useDevice('pad');
    if (pressed(1)) { back(); return; }
    if (pressed(9) && state && !state.done) { pause(); return; }
    if (!state || popup) {
      if (!popup && (pressed(4) || pressed(5))) { showHub(!board); return; }
      if (popup === 'name' && pressed(2)) $('[data-a=erase]').click();
      const horizontal = Math.abs(move.x) > Math.abs(move.y);
      const x = dx || (!dy && horizontal && Math.abs(move.x) > .46 ? Math.sign(move.x) : 0);
      const y = dy || (!dx && !horizontal && Math.abs(move.y) > .46 ? Math.sign(move.y) : 0);
      const dir = `${x},${y}`;
      if ((x || y) && (dir !== priorDirection || now > repeatAt)) {
        navigate(x, y); repeatAt = now + (dir !== priorDirection ? 320 : 130);
      }
      priorDirection = dir;
      if (pressed(0)) {
        const target = document.activeElement;
        if (target === $('.mg-name')) focus($('.mg-letters button'));
        else if (el.contains(target)) target.click();
        else focus(popup ? $('button', modal) : $(`[data-gid="${selected}"]`));
      }
      return;
    }
    if (device !== 'pad') return;
    const s = state;
    const norm = Math.max(1, Math.hypot(dx, dy));
    stick = dx || dy ? world(dx / norm, dy / norm) : world(move.x, move.y);
    const aimStick = world(aim.x, aim.y);
    const trigger = swap() ? 6 : 7, secondary = swap() ? 7 : 6;
    if (s.p) {
      if (pressed(0) || pressed(6) || pressed(7)) dash(s);
    } else if (s.course) {
      if (pressed(2) || pressed(secondary)) { recall(s); return; }
      if (s.disc || s.next) return;
      if (aimStick.x || aimStick.y) s.aim = Math.atan2(aimStick.y, aimStick.x);
      s.spin = move.x;
      if ((pressed(trigger) || pressed(0)) && !s.charging) { s.charging = 'pad'; s.power = .32; }
      if (s.charging === 'pad' && !buttons[trigger] && !buttons[0]) release(s);
    } else {
      if (aimStick.x || aimStick.y) s.target = 300 + aimStick.y * 145;
      if (pressed(trigger) || pressed(0)) fire(s);
    }
  }
  function pointerMove(e) {
    const s = state;
    if (!s || popup || !view) return;
    const pos = coords(e);
    if (s.id === 'onetimer') { s.target = clamp(pos.y, 0, H); return; }
    if (pointer?.id !== e.pointerId) return;
    const x = pointer.x - pos.x, y = pointer.y - pos.y, length = Math.hypot(x, y);
    if (s.p) {
      const scale = Math.max(length, 65); stick = point(-x / scale, -y / scale);
    } else if (s.charging === 'pointer') {
      s.power = Math.min(1, length / 210);
      if (length <= 18) return;
      s.aim = Math.atan2(y, x);
      if (pointer.prev != null) {
        const delta = s.aim - pointer.prev;
        s.spin = clamp(s.spin + Math.atan2(Math.sin(delta), Math.cos(delta)) * 1.45, -1, 1);
      }
      pointer.prev = s.aim;
    }
  }
  cv.addEventListener('pointerdown', e => {
    const s = state;
    if (!s || popup || pointer || !view) return;
    if (s.id === 'onetimer') { pointerMove(e); fire(s); return; }
    if (s.course) {
      if (s.disc) { recall(s); return; }
      if (s.next) return;
      s.charging = 'pointer'; s.power = 0; s.spin = 0;
    }
    pointer = { ...coords(e), id: e.pointerId }; cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', pointerMove);
  cv.addEventListener('pointerup', e => {
    if (pointer?.id !== e.pointerId) return;
    pointerMove(e);
    if (state.charging === 'pointer') release(state);
    stick = point(0, 0); pointer = null;
  });
  cv.addEventListener('pointercancel', e => { if (pointer?.id === e.pointerId) resetInput(); });
  for (const type of ['pointerdown', 'pointermove']) el.addEventListener(type, e => {
    if (type === 'pointerdown' || e.movementX || e.movementY) useDevice(e.pointerType === 'touch' ? 'touch' : 'keys');
  }, true);
  addEventListener('keydown', e => {
    if (el.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    e.stopPropagation(); useDevice('keys');
    const k = e.key.toLowerCase();
    if (k === 'escape') { e.preventDefault(); if (!e.repeat) back(); return; }
    if (e.target.tagName === 'INPUT') {
      if (k === 'enter') { e.preventDefault(); $('[data-a=save]').click(); }
      else if (k !== 'tab') return;
    }
    if (state && !state.done && k === 'p') { if (!e.repeat) pause(); return; }
    if (k === 'tab') {
      e.preventDefault();
      const scope = popup ? modal : state ? play : hub;
      const list = [...scope.querySelectorAll('button,input,.mg-row')].filter(b => b.offsetWidth);
      focus(list[(list.indexOf(document.activeElement) + list.length + (e.shiftKey ? -1 : 1)) % list.length]);
      return;
    }
    if (!state || popup) {
      if (k.startsWith('arrow')) {
        e.preventDefault(); navigate(Number(k === 'arrowright') - Number(k === 'arrowleft'), Number(k === 'arrowdown') - Number(k === 'arrowup'));
      }
      if (e.repeat && (k === ' ' || k === 'enter')) e.preventDefault();
      return;
    }
    if (e.target.tagName === 'BUTTON' && (k === ' ' || k === 'enter')) return;
    keys.add(k);
    if (k.startsWith('arrow') || k === ' ' || k === 'enter') e.preventDefault();
    if (e.repeat) return;
    if (k === 'r') launch(state.id);
    if (k === ' ' || k === 'enter') {
      if (state.p) dash(state);
      else if (!state.course) fire(state);
      else if (k === ' ') recall(state);
      else if (!state.disc && !state.next && !state.charging) { state.charging = 'keys'; state.power = .32; }
    }
  }, true);
  addEventListener('keyup', e => {
    if (el.hidden) return;
    keys.delete(e.key.toLowerCase());
    if (e.key === 'Enter' && state?.charging === 'keys') release(state);
  });
  addEventListener('blur', () => { if (state && !popup) pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state && !popup) pause(); });

  for (const card of cards) {
    const preview = () => { if (!board && selected !== card.dataset.gid) select(card.dataset.gid); };
    card.addEventListener('focus', preview);
    card.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && device !== 'pad') preview(); });
    drawPreview($('canvas', card), card.dataset.gid);
  }
  async function invite(b) {
    try {
      const lan = await fetch('/api/lan').then(r => r.json());
      const url = new URL('/game/?view=3d', location.href);
      if (lan.ips?.[0]) url.hostname = lan.ips[0];
      if (lan.port) url.port = lan.port;
      await navigator.clipboard.writeText(url.href); b.textContent = 'Link copied';
    } catch { b.textContent = 'Copy unavailable'; }
    setTimeout(() => { b.textContent = 'Invite friends'; }, 2600);
  }
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    window.__audio?.unlock?.(); sfx('ui_click');
    const a = b.dataset.a, id = b.dataset.gid;
    if (id) { if (board) select(id); else launch(id); }
    else if (a === 'all') {
      overall = true; b.setAttribute('aria-pressed', 'true');
      cards.forEach(c => c.setAttribute('aria-pressed', 'false')); refreshScores();
    } else if (a === 'name') editName();
    else if (a === 'cancel') back();
    else if (a === 'save') {
      name = $('.mg-name').value.replace(/[^\w .-]/g, '').trim().slice(0, 14) || 'PLAYER';
      write('ll-name', name); setPlayerName?.(name); back(); refreshScores();
    } else if (['letter', 'space', 'erase'].includes(a)) {
      const input = $('.mg-name');
      if ('fresh' in input.dataset && a === 'letter') input.value = '';
      delete input.dataset.fresh;
      if (a === 'erase') input.value = input.value.slice(0, -1);
      else input.value = (input.value + (a === 'space' ? ' ' : b.textContent)).slice(0, 14);
    } else if (a === 'favorite') {
      if (favorites.has(selected)) favorites.delete(selected); else favorites.add(selected);
      write(FAVORITES, JSON.stringify([...favorites])); select(selected);
    } else if (a === 'invite') invite(b);
    else if (a === 'play' || a === 'retry') launch(selected);
    else if (a === 'games' || a === 'hub') showHub();
    else if (a === 'boards' || a === 'ranking') showHub(true);
    else if (a === 'pause') pause();
    else if (a === 'skip') { pause(); completeHole(state, 'Skip'); }
    else if (a === 'dash') dash(state);
    else if (a === 'close') close();
  });
  function tick(now) {
    if (el.hidden) return;
    raf = requestAnimationFrame(tick);
    poll(now);
    const dt = clamp((now - last) / 1000, 0, .15); last = now;
    const s = state;
    if (!s || popup) return;
    if (!view || cv.clientWidth !== view.w || cv.clientHeight !== view.h) fit();
    if (!view) return;
    s.remainder += dt;
    while (s.remainder >= STEP && !s.done) {
      s.remainder -= STEP;
      if (s.wait > 0) { s.wait -= STEP; continue; }
      s.time += STEP;
      if (s.p) movePlayer(s, STEP);
      if (s.course) stepSling(s, STEP);
      else if (s.id === 'juke') stepJuke(s, STEP);
      else if (s.id === 'keeper') stepKeeper(s, STEP);
      else stepChain(s, STEP);
    }
    if (s.done) return;
    updateHud(s); drawCourt(ctx, s, view, dt, reduced.matches);
  }
  function open(id = null) {
    if (el.hidden) previousFocus = document.activeElement;
    name = getPlayerName?.() || read('ll-name', 'PLAYER');
    priorButtons = readButtons(activeGamepad());
    device = document.body.classList.contains('gp-nav-on') ? 'pad' : matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
    el.hidden = false; last = performance.now();
    if (game(id)) launch(id); else showHub();
    cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
  }
  function close() {
    if (el.hidden) return;
    if (state) net.leave();
    state = null; popup = ''; resetInput(); cancelAnimationFrame(raf);
    el.hidden = true; previousFocus?.focus({ preventScroll: true }); onClose?.();
  }
  return { open, close, get isOpen() { return !el.hidden; }, get liveCount() { return liveCount(); } };
}

function shot(s) {
  const speed = 520 + 1080 * (s.power ?? 1);
  return { ...s.course.tee, vx: Math.cos(s.aim) * speed, vy: Math.sin(s.aim) * speed,
    spin: Math.abs(s.spin) >= .08 ? s.spin : 0, banks: 0, age: 0 };
}
function line(g, x1, y1, x2, y2, color, width = 3, dash = []) {
  g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash);
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.setLineDash([]);
}
function glow(g, x, y, r, col, opacity = .5) {
  const light = g.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, col); light.addColorStop(1, `${col}00`);
  g.save(); g.globalAlpha *= opacity; g.fillStyle = light; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.restore();
}
function polygon(g, x, y, r, n, col, inset = 1) {
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = i * Math.PI * 2 / n, radius = i % 2 ? r * inset : r;
    g.lineTo(x + Math.sin(a) * radius, y - Math.cos(a) * radius);
  }
  g.closePath(); g.fillStyle = col; g.fill();
}
function token(g, x, y, col, r = 19, danger = false) {
  glow(g, x, y, r * 2.6, col);
  polygon(g, x, y + 5, r + 1, 6, '#040a15');
  polygon(g, x, y, r, 6, col);
  polygon(g, x, y, r * .77, 6, '#0a1729');
  if (danger) {
    line(g, x - r * .42, y - 2, x + r * .42, y - 2, col, 4);
  } else polygon(g, x, y, r * .38, 6, col);
}
function disc(g, x, y, col, angle = 0, r = 16) {
  g.save(); g.translate(x, y); g.rotate(angle);
  glow(g, 0, 0, r * 2.8, col);
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2);
  g.fillStyle = '#071421'; g.fill(); g.strokeStyle = col; g.lineWidth = 3; g.stroke();
  for (let i = 0; i < 2; i++) {
    g.rotate(Math.PI); g.beginPath(); g.arc(0, 0, r * .57, .25, 2.9);
    g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
  }
  g.restore();
}
function jewel(g, x, y) {
  glow(g, x, y, 34, GOLD); polygon(g, x, y, 15, 10, GOLD, .52); polygon(g, x, y, 7, 10, '#fff3c4', .5);
}
function rail(g, x1, y1, x2, y2, color) {
  g.save(); g.shadowBlur = 17; g.shadowColor = color;
  line(g, x1, y1, x2, y2, color, 10); g.restore();
  line(g, x1, y1, x2, y2, '#ffffff99', 2);
}
function drawPreview(canvas, id) {
  const g = canvas.getContext('2d'), col = game(id).accent;
  g.scale(2, 2); g.lineCap = 'round'; g.lineJoin = 'round';
  glow(g, 120, 68, 124, col, .15);
  for (let i = -20; i < 280; i += 24) line(g, i, 132, i + 36, 0, '#ffffff0c', 1);
  for (let i = 16; i < 132; i += 24) line(g, 0, i, 240, i, '#ffffff0c', 1);
  if (id === 'golf') {
    line(g, 30, 96, 116, 17, CYAN, 2, [5, 5]); line(g, 116, 17, 210, 96, GOLD, 2, [5, 5]);
    rail(g, 92, 15, 139, 15, CYAN); rail(g, 117, 53, 117, 112, PINK);
    token(g, 208, 96, GOLD, 17); disc(g, 72, 57, CYAN, -.55, 12);
  } else if (id === 'drones') {
    line(g, 196, 15, 196, 117, CYAN, 2, [5, 6]);
    line(g, 29, 98, 196, 34, CYAN, 2, [6, 6]);
    line(g, 40, 94, 111, 67, `${CYAN}33`, 11);
    token(g, 196, 76, CYAN, 19); disc(g, 111, 67, CYAN, -.4, 13);
    polygon(g, 196, 32, 7, 3, CYAN);
  } else if (id === 'juke') {
    line(g, 203, 43, 27, 43, `${ORANGE}44`, 14);
    line(g, 204, 43, 27, 43, ORANGE, 2, [7, 6]);
    line(g, 78, 43, 115, 91, `${LILAC}88`, 9);
    token(g, 173, 43, ORANGE, 16, true); token(g, 115, 91, LILAC);
    disc(g, 128, 82, CYAN, 0, 7); jewel(g, 188, 96);
  } else if (id === 'onetimer') {
    rail(g, 213, 27, 213, 104, ORANGE); rail(g, 213, 27, 213, 65, GOLD);
    line(g, 18, 100, 92, 64, CYAN, 3, [5, 5]); token(g, 92, 64, CYAN, 16);
    line(g, 92, 64, 170, 44, `${ORANGE}66`, 10); line(g, 92, 64, 170, 44, GOLD, 3);
    disc(g, 170, 44, GOLD, -.2, 12); token(g, 185, 93, ORANGE, 13, true);
  } else {
    rail(g, 30, 25, 30, 108, CYAN); line(g, 65, 90, 65, 41, `${MINT}77`, 12);
    line(g, 205, 94, 97, 42, `${ORANGE}77`, 10); line(g, 205, 94, 97, 42, ORANGE, 3);
    token(g, 65, 41, MINT); disc(g, 97, 42, ORANGE, .4, 12);
  }
}
function drawCourt(g, s, view, dt, quiet) {
  const { w, h, dpr, vertical, scale } = view, col = game(s.id).accent;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  g.save(); g.translate(w / 2, h / 2);
  if (vertical) g.rotate(-Math.PI / 2);
  g.scale(scale, scale); g.translate(-W / 2, -H / 2);
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.roundRect(1, 1, W - 2, H - 2, 22);
  const floor = g.createLinearGradient(0, 0, W, H);
  floor.addColorStop(0, '#15283e'); floor.addColorStop(.55, '#0a1425'); floor.addColorStop(1, '#16243a');
  g.fillStyle = floor; g.fill(); g.strokeStyle = '#50708c'; g.lineWidth = 3; g.stroke(); g.clip();
  for (let x = 60; x < W; x += 60) line(g, x, 0, x, H, '#c6efff0c', 1);
  for (let y = 60; y < H; y += 60) line(g, 0, y, W, y, '#c6efff0c', 1);
  line(g, 540, 0, 540, H, '#c6efff18', 2, [12, 12]);
  for (const y of [2, H - 2]) {
    line(g, 30, y, 270, y, `${CYAN}99`, 5); line(g, 810, y, 1050, y, `${col}99`, 5);
  }
  const label = (str, x, y, color = '#fff', size = 18) => {
    const px = Math.max(size, 12 / scale);
    g.save(); g.font = `700 ${px}px Rajdhani, sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'center';
    const half = g.measureText(str).width / 2 + 8;
    const mx = vertical ? px : half, my = vertical ? half : px;
    g.translate(clamp(x, mx, W - mx), clamp(y, my, H - my));
    if (vertical) g.rotate(Math.PI / 2);
    g.lineWidth = 5; g.strokeStyle = '#071121dd'; g.strokeText(str, 0, 0);
    g.fillStyle = color; g.fillText(str, 0, 0); g.restore();
  };
  const trail = s.trail, moving = s.disc || s.p;
  if (moving && !quiet && !s.resolved) {
    trail.push({ ...point(moving.x, moving.y), age: 0 });
    for (const a of trail) a.age += dt;
    while (trail.length > 1 && (trail[0].age > .15 || trail.length > 36)) trail.shift();
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1], b = trail[i], k = 1 - b.age / .15;
      g.globalAlpha = k * .44;
      line(g, a.x, a.y, b.x, b.y, s.disc ? (s.id === 'keeper' ? ORANGE : CYAN) : col, 2 + k * 12);
    }
    g.globalAlpha = 1;
  }
  if (s.course) {
    const c = s.course, tee = c.tee, d = s.disc || tee;
    if (c.cup) {
      glow(g, c.cup.x, c.cup.y, 100, GOLD, .25);
      token(g, c.cup.x, c.cup.y, GOLD, 34);
      label('GOAL', c.cup.x + (vertical ? -57 : 0), c.cup.y + (vertical ? 0 : 57), GOLD);
      for (const t of c.stars) if (!t.got) jewel(g, t.x, t.y);
    } else {
      const dr = s.drone;
      line(g, dr.x, 84, dr.x, 516, `${CYAN}55`, 2, [8, 10]);
      const predicted = dr.y + dr.vy * .48;
      const lead = predicted > 516 ? 1032 - predicted : predicted < 84 ? 168 - predicted : predicted;
      line(g, dr.x, dr.y, dr.x + dr.vx * .48, lead, `${CYAN}aa`, 5, [3, 8]);
      token(g, dr.x, dr.y, CYAN, 29);
      label('CATCH', dr.x + (vertical ? -56 : 0), dr.y + (vertical ? 0 : 55), CYAN);
    }
    if (c.boost) {
      const p = c.boost; g.fillStyle = `${LILAC}33`; g.fillRect(p.x, p.y, p.w, p.h);
      for (let x = p.x + 20; x < p.x + p.w - 20; x += 42) {
        line(g, x, p.y + 20, x + 20, p.y + 42, LILAC, 4); line(g, x, p.y + 64, x + 20, p.y + 42, LILAC, 4);
      }
    }
    for (const w of c.walls) rail(g, w.x1, w.y1, w.x2, w.y2, w.color);
    for (const b of c.bumpers || []) token(g, b.x, b.base + Math.sin(s.time * b.speed) * b.amp, b.amp ? ORANGE : LILAC, b.r, true);
    if (!s.disc) {
      const preview = shot(s);
      g.beginPath(); g.moveTo(tee.x, tee.y);
      for (let i = 1; i <= 140; i++) {
        if (moveDisc(preview, c, STEP, s.time + i * STEP)) preview.banks++;
        g.lineTo(preview.x, preview.y);
        if (preview.banks >= 2 || (c.cup && distance(preview, c.cup) < 36)) break;
      }
      g.lineWidth = 3; g.strokeStyle = Math.abs(s.spin) >= .08 ? PINK : `${CYAN}aa`; g.setLineDash([9, 9]); g.stroke(); g.setLineDash([]);
      const power = s.charging ? `${Math.round(s.power * 100)}%${Math.abs(s.spin) >= .08 ? ' · CURVE' : ''}` : 'THROW';
      label(power, tee.x + (vertical ? -50 : 0), tee.y + (vertical ? 0 : 50), CYAN);
    }
    disc(g, d.x, d.y, Math.abs(d.spin || s.spin) >= .08 ? PINK : CYAN, quiet ? 0 : s.time * 7);
  } else if (s.id === 'juke') {
    for (const t of s.stars) jewel(g, t.x, t.y);
    for (const f of s.foes) {
      if (f.phase === 'wind') {
        const x = f.x + f.dx * 227, y = f.y + f.dy * 227;
        line(g, f.x, f.y, x, y, '#ff536433', 34); line(g, f.x, f.y, x, y, '#ff6767', 3, [12, 6]);
      }
      token(g, f.x, f.y, f.phase === 'recover' ? '#748096' : f.phase === 'lunge' ? '#ff5364' : ORANGE, 18, true);
    }
  } else {
    const goal = s.goal, chain = s.id === 'onetimer', d = s.disc;
    rail(g, goal.x, goal.top, goal.x, goal.bottom, chain ? ORANGE : CYAN);
    if (chain) {
      const hot = s.hotTop ? goal.top : 300, spot = s.spot, dist = distance(d, spot);
      g.fillStyle = `${GOLD}33`; g.fillRect(goal.x - 33, hot, 33, 156);
      rail(g, goal.x, hot, goal.x, hot + 156, GOLD);
      label('+180', goal.x + (vertical ? 0 : 60), hot + 78, GOLD);
      if (!d.fired && !s.resolved) {
        const cue = dist <= 34 ? GOLD : CYAN;
        line(g, spot.x, spot.y, goal.x, s.target, '#ffffff88', 3, [9, 8]);
        line(g, goal.x - 14, s.target, goal.x + 14, s.target, '#fff', 5);
        glow(g, spot.x, spot.y, 74, cue, .42);
        for (const sign of [-1, 1]) {
          const x = spot.x + sign * 34;
          line(g, x, spot.y - 30, x, spot.y + 30, cue, 5);
        }
        label(dist <= 64 ? 'FIRE' : 'CATCH', spot.x - (vertical ? 66 : 0), spot.y + (vertical ? 0 : 66), cue);
      }
      token(g, s.guard.x, s.guard.y, ORANGE, 21, true);
    } else {
      const a = s.launcher;
      token(g, a.x, a.y, ORANGE, 24, true);
      label(a.kind.toUpperCase(), a.x + (vertical ? 60 : 0), a.y - (vertical ? 0 : 55), ORANGE);
      line(g, 454, 20, 454, H - 20, `${MINT}33`, 2, [8, 10]);
    }
    if (d) disc(g, d.x, d.y, chain ? (d.fired ? GOLD : CYAN) : ORANGE, quiet ? 0 : s.time * 13);
  }
  if (s.p) {
    const p = s.p;
    token(g, p.x, p.y, p.dash ? GOLD : p.immune ? '#ffffff' : col, 21);
    if (s.id === 'juke') disc(g, p.x + 14, p.y - 9, CYAN, 0, 8);
    if (s.time < 2) label('YOU', p.x - (vertical ? 48 : 0), p.y + (vertical ? 0 : 48), col);
  }
  if (s.wait > 0 && !s.time) label('READY', W / 2, H / 2 - 132, col, 26);
  for (const fx of s.effects) {
    fx.age += dt;
    if (!quiet && fx.age < .4) glow(g, fx.x, fx.y, fx.size, fx.color, .75 * (1 - fx.age / .4) ** 2);
    if (fx.text) {
      const rise = quiet ? 44 : 28 + 45 * (1 - Math.exp(-fx.age * 5));
      g.globalAlpha = clamp((.9 - fx.age) * 4, 0, 1);
      label(fx.text, fx.x + (vertical ? rise : 0), fx.y - (vertical ? 0 : rise), fx.color, 23);
      g.globalAlpha = 1;
    }
  }
  s.effects = s.effects.filter(fx => fx.age < (fx.text ? .9 : .4));
  g.restore();
}
