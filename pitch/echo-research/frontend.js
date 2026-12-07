// The front end: home, match setup, hero locker, how to play and the end-of-match screen. It sits on top of the live 3D arena, which keeps playing an attract match behind the home screen.
import { HEROES } from '../../shared/kkroster.js';
import { createStage, portrait } from './heroview.js';

const KEY = 'll-fe1';
const POOL = HEROES.filter((h) => h.cover >= 0.25);
const DEF = { hero: 'protagonist-a', kit: 0, skill: 0, target: 10 };
const LEVELS = [
  { id: -0.35, name: 'ROOKIE', tip: 'Relaxed bots. Learn the moves.' },
  { id: 0, name: 'PRO', tip: 'A fair fight.' },
  { id: 0.5, name: 'ALL-STAR', tip: 'Bots read every move you make.' },
];
const TARGETS = [10, 20, 30];
const ICON = {
  gear: '<svg viewBox="0 0 24 24"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5z"/><path d="M4 19a2 2 0 0 1 2-2h13"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5 8 12l7 7"/></svg>',
};

const load = () => { try { const s = { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; if (!POOL.some((h) => h.id === s.hero)) s.hero = DEF.hero; if (!LEVELS.some((l) => l.id === s.skill)) s.skill = 0; if (!TARGETS.includes(s.target)) s.target = 10; s.kit = s.kit ? 1 : 0; return s; } catch { return { ...DEF }; } };
const hero = (id) => HEROES.find((h) => h.id === id);

export function mountFrontEnd(flow, host) {
  if (!document.querySelector('link[data-fe]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./frontend.css', import.meta.url).href; l.dataset.fe = '1'; document.head.appendChild(l); }
  let S = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage may be blocked */ } };
  const blip = (v = 0.5) => { try { const a = flow.audio; const p = window.__game?.P[0]; if (a?.ready && p) a.play('grab', p.x, p.y, v); } catch { /* audio is optional */ } };

  const root = document.createElement('div'); root.className = 'fe'; root.dataset.s = 'home';
  root.innerHTML = `
    <div class="fe-bar t"></div><div class="fe-bar b"></div><div class="fe-vig"></div><div class="fe-scrim"></div>
    <canvas class="fe-hero"></canvas>
    <div class="fe-live" hidden><i></i><span>LIVE</span><b class="la">0</b><em>–</em><b class="lb">0</b></div>

    <section class="scr home" data-n="home">
      <div class="logo"><div class="lg1">LASER</div><div class="lg2">LEAGUE</div><div class="badge"><i></i>DISC ARENA</div></div>
      <div class="menu">
        <button class="b big" data-go="setup">${ICON.play}<span>PLAY</span></button>
        <button class="b g" data-go="locker"><img class="chip" alt=""><span>HERO LOCKER</span></button>
        <button class="b g" data-go="how">${ICON.book}<span>HOW TO PLAY</span></button>
        <button class="b g" data-act="settings">${ICON.gear}<span>SETTINGS</span></button>
      </div>
      <div class="tag">4 v 4 · Grab the disc · Fling it into the goal</div>
    </section>

    <section class="scr setup" data-n="setup">
      <div class="card">
        <h2>MATCH SETUP</h2>
        <div class="lab">YOUR HERO</div>
        <button class="hrow" data-go="locker"><img class="chip" alt=""><span><b class="hn"></b><small>Tap to change</small></span><em>CHANGE</em></button>
        <div class="lab">DIFFICULTY</div>
        <div class="seg" data-k="skill">${LEVELS.map((l) => `<button data-v="${l.id}">${l.name}</button>`).join('')}</div>
        <div class="tip sk"></div>
        <div class="lab">MATCH LENGTH</div>
        <div class="seg" data-k="target">${TARGETS.map((n) => `<button data-v="${n}">FIRST TO ${n}</button>`).join('')}</div>
        <div class="tip">Goals score 2. Long shots from beyond the dotted line score 3.</div>
        <div class="acts"><button class="b g sm" data-go="home">${ICON.back}<span>BACK</span></button><button class="b big" data-act="kick"><span>KICK OFF</span></button></div>
      </div>
    </section>

    <section class="scr locker" data-n="locker">
      <div class="card">
        <div class="lk-head"><h2>HERO LOCKER</h2><div class="seg" data-k="kit"><button data-v="0">HOME</button><button data-v="1">ALT</button></div></div>
        <div class="lk-name"><b class="hn"></b><small class="hp"></small></div>
        <div class="grid"></div>
        <div class="acts"><button class="b big" data-act="done"><span>DONE</span></button></div>
        <div class="tip">Drag your hero to spin. Click to cheer.</div>
      </div>
    </section>

    <section class="scr how" data-n="how">
      <div class="card wide">
        <h2>HOW TO PLAY</h2>
        <div class="keys">
          <div><span class="kc">W</span><span class="kc">A</span><span class="kc">S</span><span class="kc">D</span><p>Run</p></div>
          <div><span class="kc w">MOUSE</span><p>Aim</p></div>
          <div><span class="kc w">CLICK</span><p>Toss. Hold to charge a hard throw</p></div>
          <div><span class="kc w">SPACE</span><p>Dive. Steal the disc or dodge</p></div>
          <div><span class="kc">E</span><span class="kc w">R-CLICK</span><p>Block a throw</p></div>
          <div><span class="kc w">SHIFT</span><p>Brake</p></div>
        </div>
        <ul>
          <li>Run into the disc to grab it. Dive into the carrier to knock it loose.</li>
          <li>Goals score 2. Shoot from beyond the dotted line for 3.</li>
          <li>Inside your own dotted area nobody can ram you.</li>
          <li>Hold the disc in your own area and rivals have 3 seconds to leave. Stay, and an energy wave throws you out and stuns you.</li>
        </ul>
        <div class="acts"><button class="b g sm" data-go="home">${ICON.back}<span>BACK</span></button><button class="b big" data-go="setup"><span>PLAY</span></button></div>
      </div>
    </section>

    <section class="scr final" data-n="final">
      <div class="fin">
        <div class="res"></div>
        <div class="sc"><b class="fa">0</b><i>–</i><b class="fb">0</b></div>
        <div class="who"><span class="c">CYAN</span><span class="o">ORANGE</span></div>
        <div class="acts"><button class="b big" data-act="again"><span>REMATCH</span></button><button class="b g" data-go="home"><span>HOME</span></button></div>
      </div>
    </section>`;
  host.appendChild(root);
  const $ = (s, el = root) => el.querySelector(s), $$ = (s, el = root) => [...el.querySelectorAll(s)];
  const stage = createStage($('.fe-hero'));
  const L = { A: $('.fe-live .la'), B: $('.fe-live .lb') };

  // ---------------------------------------------------------------- state -> screen
  let screen = '', finT = 0;
  const MENUS = ['home', 'setup', 'locker', 'how'];
  const show = (s) => {
    if (s === screen && root.dataset.s === s) return;
    screen = s; root.dataset.s = s; document.body.classList.toggle('fe-on', s !== 'play');
    $$('.scr').forEach((e) => e.classList.toggle('on', e.dataset.n === s));
    const heroOn = s === 'setup' || s === 'locker'; if (heroOn) { stage.start(); stage.show(S.hero, S.kit); } else stage.stop();
    $('.fe-live').hidden = s !== 'home';
    if (s === 'final') fillFinal();
    if (s === 'locker') layoutGrid();
    requestAnimationFrame(() => { const f = $('.scr.on .b.big') || $('.scr.on button'); if (s !== 'play' && f) f.focus({ preventScroll: true }); });
  };
  flow.back = () => { if (screen === 'setup' || screen === 'how') { show('home'); return true; } if (screen === 'locker') { show(lockerFrom); return true; } return false; };
  let lockerFrom = 'home';

  const refresh = () => {
    const h = hero(S.hero);
    $$('.hn').forEach((e) => { e.textContent = h.name.toUpperCase(); });
    $('.hp').textContent = h.pack;
    $$('.seg').forEach((sg) => { const k = sg.dataset.k; $$('button', sg).forEach((b) => b.classList.toggle('on', String(S[k]) === b.dataset.v)); });
    $('.tip.sk').textContent = LEVELS.find((l) => l.id === S.skill).tip;
    for (const im of $$('.chip')) portrait(S.hero, S.kit).then((u) => { if (u) im.src = u; });
    $$('.grid .tile').forEach((t) => t.classList.toggle('on', t.dataset.id === S.hero));
  };

  // ---------------------------------------------------------------- locker grid: every hero visible at once, sized to fit
  const grid = $('.grid');
  grid.innerHTML = POOL.map((h) => `<button class="tile" data-id="${h.id}" title="${h.name}"><img alt=""><span>${h.name}</span></button>`).join('');
  const filled = new Set(); let gridKit = -1;
  const fillTiles = () => { if (gridKit !== S.kit) { filled.clear(); gridKit = S.kit; } for (const t of $$('.tile', grid)) { if (filled.has(t.dataset.id)) continue; filled.add(t.dataset.id); const kit = S.kit; portrait(t.dataset.id, kit).then((u) => { if (u && kit === S.kit) { const im = $('img', t); im.src = u; im.classList.add('in'); } }); } };
  function layoutGrid() {
    const w = grid.clientWidth, h = grid.clientHeight; if (!w || !h) return;
    const n = POOL.length, gap = 8; let best = 40;
    for (let c = 2; c <= 12; c++) { const rows = Math.ceil(n / c), tw = (w - gap * (c - 1)) / c, th = tw * 1.18; if (rows * th + (rows - 1) * gap <= h && tw > best) best = tw; }
    grid.style.setProperty('--tw', Math.floor(best) + 'px'); fillTiles();
  }
  new ResizeObserver(() => { if (screen === 'locker') layoutGrid(); }).observe(grid);

  // ---------------------------------------------------------------- clicks
  root.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t || !root.contains(t)) return; wake();
    if (t.dataset.go) { blip(); if (t.dataset.go === 'locker') lockerFrom = screen; if (t.dataset.go === 'home' && !flow.MENU) flow.goHome(); show(t.dataset.go); return; }
    if (t.classList.contains('tile')) { S.hero = t.dataset.id; save(); refresh(); blip(0.35); stage.show(S.hero, S.kit); return; }
    const sg = t.closest('.seg');
    if (sg) { const k = sg.dataset.k; S[k] = Number(t.dataset.v); save(); refresh(); blip(0.35); if (k === 'kit') { fillTiles(); stage.show(S.hero, S.kit); } return; }
    const a = t.dataset.act; blip();
    if (a === 'settings') flow.openSettings?.();
    else if (a === 'done') show(lockerFrom);
    else if (a === 'kick') { flow.startMatch({ hero: S.hero, kit: S.kit, target: S.target, skill: S.skill }); show('play'); }
    else if (a === 'again') { flow.startMatch({ hero: S.hero, kit: S.kit, target: S.target, skill: S.skill }); show('play'); }
  });
  const wake = () => { try { flow.wake?.(); } catch { /* audio is optional */ } };

  // arrow keys walk the buttons of the open screen
  addEventListener('keydown', (e) => {
    if (screen === 'play' || document.querySelector('.setov:not([hidden])')) return;
    const k = e.key; if (k !== 'ArrowDown' && k !== 'ArrowUp' && k !== 'ArrowLeft' && k !== 'ArrowRight') return;
    const list = $$('.scr.on button').filter((b) => b.offsetParent); if (!list.length) return;
    const i = list.indexOf(document.activeElement), d = k === 'ArrowDown' || k === 'ArrowRight' ? 1 : -1; list[(i + d + list.length) % list.length].focus(); e.preventDefault();
  });

  // ---------------------------------------------------------------- the end screen
  function fillFinal() {
    const sc = flow.G.score, win = sc.A > sc.B;
    $('.res').textContent = win ? 'VICTORY' : 'DEFEAT'; $('.res').className = 'res ' + (win ? 'w' : 'l');
    $('.fa').textContent = sc.A; $('.fb').textContent = sc.B;
  }

  // ---------------------------------------------------------------- keep in step with the game
  const tick = () => {
    const G = flow.G;
    if (flow.MENU) { if (!MENUS.includes(screen)) show('home'); L.A.textContent = G.score.A; L.B.textContent = G.score.B; finT = 0; return; }
    if (G.mode === 'final') { finT += 0.2; if (finT >= 1.6 && screen !== 'final') show('final'); }
    else { finT = 0; if (screen !== 'play') show('play'); }
  };
  setInterval(tick, 200);
  refresh(); show(flow.MENU ? 'home' : 'play'); tick();
}
