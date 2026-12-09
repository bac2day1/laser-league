// The front end: home, match setup, hero locker, how to play and the end-of-match screen. It sits on top of the live 3D arena, which keeps playing behind the home screen.
import { HEROES } from '../shared/kkroster.js';
import { createStage, createHover, createPeek, portrait } from './heroview.js';
import { TRAILS, STUNS, trailOk, stunOk } from './cosmetics.js';
import { onlineMarkup, mountOnline } from './online.js';
import { BADGES, PASS_TIERS, passProgress, loadRecords, setFreePlay, isUnlocked, unlockHint, recordMatch } from './records.js';
import { mountMiniGames } from './minigames.js';

const KEY = 'll-fe1';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const POOL = [...HEROES].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
const DEF = { hero: 'protagonist-a', kits: {}, skill: 0, target: 10, map: 'classic', trail: 'team', stunfx: 'stars' };
const LEVELS = [
  { id: -0.35, name: 'ROOKIE', tip: 'Relaxed bots. Learn the moves.' },
  { id: 0, name: 'PRO', tip: 'A fair fight.' },
  { id: 0.5, name: 'ALL-STAR', tip: 'Sharp team passing and fast lanes.' },
  { id: 1, name: 'LEGEND', tip: 'Ten thousand hours. Razor-sharp goalie, trick shots.' },
  { id: 2, name: 'GOD', tip: 'Hive-mind squad. Zero hesitation, surgical chain shots.' },
];
const TARGETS = [10, 20, 30];
const ICON = {
  gear: '<svg viewBox="0 0 24 24"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 7 4.5z"/></svg>',
  target: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5z"/><path d="M4 19a2 2 0 0 1 2-2h13"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5 8 12l7 7"/></svg>',
  locker: '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M12 3v18M7 8h2M15 8h2M9.5 12v2.5M14.5 12v2.5"/></svg>',
  share: '<svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="5.5" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.4 4 5.6 4 9s-1.4 6.6-4 9c-2.6-2.4-4-5.6-4-9s1.4-6.6 4-9z"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24"><path d="M17.94 17.94A10.9 10.9 0 0 1 12 19c-6.2 0-10-7-10-7a18.5 18.5 0 0 1 5.06-5.94M9.9 4.24A10.8 10.8 0 0 1 12 4c6.2 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19M1 1l22 22"/></svg>',
  trophy: '<svg viewBox="0 0 24 24"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>',
  arcade: '<svg viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="12" rx="3"/><path d="M8 14h4M10 12v4M15.5 13h.01M17.5 15h.01M12 8V4"/><circle cx="12" cy="3.5" r="1.5"/></svg>',
};

// The title: one clean glowing line of wide, flat, monoline capitals in the Tron Legacy manner (the A has no crossbar). Every letter is a single stroke on a 40 x 56 grid.
const GLYPH = {
  L: 'M4 3V53H37',
  A: 'M3 53V14L15 3H25L37 14V53',
  S: 'M37 3H7L3 7V23L7 28H33L37 32V48L33 53H3',
  E: 'M37 3H3V53H37M3 28H31',
  R: 'M3 53V3H33L37 7V24L33 28H3M20 28L37 53',
  G: 'M37 3H7L3 7V49L7 53H33L37 49V30H21',
  U: 'M3 3V49L7 53H33L37 49V3',
};
function wordmark() {
  const row = (word, x0, cls) => [...word].map((c, i) => `<path class="${cls}" pathLength="1" style="animation-delay:${(x0 + i * 52) / 900}s" transform="translate(${x0 + i * 52} 0)" d="${GLYPH[c]}"/>`).join('');
  const a = row('LASER', 0, 'l1'), b = row('LEAGUE', 296, 'l2');
  return `<svg class="wm" viewBox="-6 -6 620 82" aria-label="Laser League"><g class="w1">${a}</g><g class="w2">${b}</g><rect class="bar" x="0" y="66" width="608" height="3"/></svg>`;
}

const load = (maps = []) => { try { const s = { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; if (!POOL.some((h) => h.id === s.hero)) s.hero = DEF.hero; if (!LEVELS.some((l) => l.id === s.skill)) s.skill = 0; if (!TARGETS.includes(s.target)) s.target = 10; if (!maps.some((m) => m.id === s.map)) s.map = 'classic'; delete s.dance; delete s.aura; if (!trailOk(s.trail)) s.trail = 'team'; if (!stunOk(s.stunfx)) s.stunfx = 'stars'; const kits = {}; for (const h of POOL) { const k = Number(s.kits?.[h.id]); if (k > 0 && k < (h.skins || 1)) kits[h.id] = k; } s.kits = kits; delete s.kit; return s; } catch { return { ...DEF }; } };
const hero = (id) => HEROES.find((h) => h.id === id);
const skinLabel = (h, k) => h.skinNames?.[k] || (k ? 'ALT ' + k : 'ORIGINAL');

// The training lab dock: 1-click drill presets, instant disc summon, 3x2 court picker, active bot chips & collapsible custom bot builder.
const ROLES = [['goalie', 'GOALIE'], ['presser', 'PRESSER'], ['shadow', 'SHADOW']], BLVL = [['rookie', 'ROOKIE'], ['regular', 'REGULAR'], ['pro', 'PRO'], ['legend', 'LEGEND'], ['god', 'GOD']];
const ROLE_TIP = { goalie: 'Guards goal & saves shots', presser: 'Chases & tries to steal', shadow: 'Blocks lanes, lunges close' };
function mountTrainPanel(flow, host, blip) {
  const el = document.createElement('aside'); el.className = 'fe-tr'; el.hidden = true;
  el.innerHTML = `
    <div class="th">
      <h3>TRAINING LAB</h3>
      <div class="th-acts">
        <button class="tc quit-top" data-a="leave" title="Exit Training">EXIT</button>
        <button class="tc" data-a="fold" title="Collapse">–</button>
      </div>
    </div>
    <div class="tbody">
      <div class="tr-quick">
        <button class="tb hot" data-a="disc"><span>NEW DISC</span><kbd>R</kbd></button>
        <button class="tb clr" data-a="clear" title="Clear all bots"><span>CLEAR</span></button>
      </div>
      <div class="tl">1-CLICK DRILLS</div>
      <div class="tr-pre">
        <button class="tp" data-pre="goalie"><b>🥅 1v1 GOALIE</b><small>Shooting &amp; Curves</small></button>
        <button class="tp" data-pre="juke"><b>⚡ JUKE DRILL</b><small>2 Pressers · Hops</small></button>
        <button class="tp" data-pre="shootout"><b>🎯 SHOOTOUT</b><small>Goalie + Defender</small></button>
        <button class="tp" data-pre="scrimmage"><b>⚔️ SCRIMMAGE</b><small>3v3 Live Practice</small></button>
      </div>
      <div class="tl">COURT</div>
      <div class="tseg maps" data-k="map">${flow.maps.map((m) => `<button data-v="${m.id}">${m.name}</button>`).join('')}</div>
      <div class="tl-row"><span class="tl">BOTS (<b class="bcnt">0</b>)</span><button class="tadd-tog" data-a="addtog">+ CUSTOM BOT</button></div>
      <div class="rows"></div>
      <div class="empty">Solo court — pick a drill above or add a custom bot.</div>
      <div class="add" hidden>
        <div class="tseg" data-k="role">${ROLES.map(([v, n]) => `<button data-v="${v}">${n}</button>`).join('')}</div>
        <div class="tseg" data-k="lvl">${BLVL.map(([v, n]) => `<button data-v="${v}">${n}</button>`).join('')}</div>
        <div class="tseg" data-k="team"><button data-v="B">RIVAL</button><button data-v="A">TEAMMATE</button></div>
        <div class="tip"></div>
        <button class="tb addgo" data-a="add"><span>+ SPAWN BOT</span></button>
      </div>
      <div class="note"></div>
    </div>`;
  host.appendChild(el);
  const $ = (s) => el.querySelector(s), pick = { role: 'presser', lvl: 'pro', team: 'B' }, nm = (list, v) => (list.find((x) => x[0] === v) || [v, v])[1], cyc = (list, v) => list[(list.findIndex((x) => x[0] === v) + 1) % list.length][0];
  let sig = '', noteT = 0, addOpen = false;
  const note = (m) => { $('.note').textContent = m; clearTimeout(noteT); noteT = setTimeout(() => { $('.note').textContent = ''; }, 2400); };
  const draw = () => {
    const bots = flow.train.bots, s = JSON.stringify([bots.map((b) => [b.id, b.role, b.lvl, b.team]), pick, flow.MAP, addOpen]); if (s === sig) return; sig = s;
    $('.bcnt').textContent = String(bots.length);
    $('.add').hidden = !addOpen;
    $('.tadd-tog').textContent = addOpen ? '− HIDE' : '+ CUSTOM BOT';
    $('.rows').innerHTML = bots.map((b) => `<div class="row t${b.team}" data-id="${b.id}"><button class="rp r" data-c="role" title="${ROLE_TIP[b.role]}">${nm(ROLES, b.role)}</button><button class="rp l" data-c="lvl">${nm(BLVL, b.lvl)}</button><button class="rp t${b.team}" data-c="team">${b.team === 'B' ? 'RIVAL' : 'TEAM'}</button><button class="rx" data-c="del" title="Remove">×</button></div>`).join('');
    $('.empty').hidden = bots.length > 0;
    for (const sg of el.querySelectorAll('.tseg')) for (const b of sg.children) b.classList.toggle('on', (sg.dataset.k === 'map' ? flow.MAP : pick[sg.dataset.k]) === b.dataset.v);
    $('.add .tip').textContent = ROLE_TIP[pick.role];
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; b.blur(); document.getElementById('game')?.focus?.(); blip(0.35);
    if (b.dataset.pre) { flow.train.preset(b.dataset.pre); sig = ''; draw(); return; }
    const sg = b.closest('.tseg'); if (sg) { if (sg.dataset.k === 'map') flow.train.setMap(b.dataset.v); else pick[sg.dataset.k] = b.dataset.v; sig = ''; draw(); return; }
    const row = b.closest('.row'), a = b.dataset.a, c = b.dataset.c;
    if (row) {
      const id = Number(row.dataset.id), bot = flow.train.bots.find((x) => x.id === id); if (!bot) return;
      if (c === 'del') flow.train.remove(id);
      else if (c === 'lvl') flow.train.set(id, { lvl: cyc(BLVL, bot.lvl) });
      else if (c === 'role') { const n = cyc(ROLES, bot.role); if (!flow.train.set(id, { role: n })) note(n === 'goalie' ? 'That side already has a goalie.' : 'That side is full.'); }
      else if (c === 'team') { if (!flow.train.set(id, { team: bot.team === 'B' ? 'A' : 'B' })) note('That side is full or already has a goalie.'); }
      sig = ''; draw(); return;
    }
    if (a === 'disc') flow.train.summon();
    else if (a === 'clear') { flow.train.clear(); sig = ''; draw(); }
    else if (a === 'addtog') { addOpen = !addOpen; sig = ''; draw(); }
    else if (a === 'add') { if (!flow.train.add({ ...pick })) note(pick.role === 'goalie' ? 'That side already has a goalie.' : 'That side is full.'); sig = ''; draw(); }
    else if (a === 'leave') flow.goHome();
    else if (a === 'fold') { el.classList.toggle('fold'); b.textContent = el.classList.contains('fold') ? '+' : '–'; }
  });
  el.addEventListener('keydown', (e) => e.stopPropagation());
  setInterval(() => { const on = !!flow.TRAIN && !flow.MENU; if (el.hidden === on) { el.hidden = !on; sig = ''; } if (on) draw(); }, 200);
}
export function mountFrontEnd(flow, host) {
  if (!document.querySelector('link[data-fe]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./frontend.css', import.meta.url).href; l.dataset.fe = '1'; document.head.appendChild(l); }
  let S = load(flow.maps);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage may be blocked */ } };
  const blip = (v = 0.5) => { try { const a = flow.audio; const p = window.__game?.P[0]; if (a?.ready && p) a.play('grab', p.x, p.y, v); } catch { /* audio is optional */ } };

  const root = document.createElement('div'); root.className = 'fe'; root.dataset.s = 'home';
  root.innerHTML = `
    <div class="fe-fade"></div><div class="fe-vig"></div><div class="fe-scrim"></div>
    <canvas class="fe-hero"></canvas>
    <div class="fe-prev"><div class="tag"><b>LIVE ARENA</b><i></i></div></div>
    <div class="fe-livebar" hidden><div class="fe-live"><i></i><span>LIVE</span><b class="la">0</b><em>–</em><b class="lb">0</b></div><button class="fe-watch" data-act="watch" aria-pressed="false" aria-label="Watch live match" title="Watch live match">${ICON.eye}</button></div>

    <section class="scr home" data-n="home">
      <div class="logo">${wordmark()}<div class="sub"><canvas class="sub-disc-cv" width="128" height="44" aria-hidden="true"></canvas>DISC. DIVE. DOMINATE.</div></div>
      <div class="home-util">
        <button class="hu-btn" data-go="how">${ICON.book}<span>HOW TO PLAY</span></button>
        <button class="hu-btn" data-act="settings">${ICON.gear}<span>SETTINGS</span></button>
      </div>
      <div class="menu">
        <button class="b big hero-play" data-go="setup">
          <span class="hp-ico">${ICON.play}</span>
          <span class="b-txt"><b>PLAY</b><small>SOLO VS BOTS · ONLINE LAN</small></span>
          <em class="ol-dot" hidden>● 0 OPEN</em>
        </button>
        <div class="m-feat">
          <button class="b feat mg" data-act="minigames">${ICON.arcade}<span class="b-txt"><b>SKILL ARCADE</b><small>5 SKILL MINI-GAMES</small></span><em class="mg-dot" hidden>● 0</em></button>
          <button class="b feat" data-act="train">${ICON.target}<span class="b-txt"><b>TRAINING</b><small>FREE PRACTICE</small></span></button>
        </div>
        <div class="m-sub m-two">
          <button class="b sub-b" data-go="locker">${ICON.locker}<span>HERO LOCKER</span></button>
          <button class="b sub-b" data-go="records">${ICON.trophy}<span>RECORDS</span></button>
        </div>
        <button class="peek" data-go="locker" tabindex="-1" title="Change hero" aria-label="Change hero"><canvas></canvas><span class="peek-tag"><b class="hn"></b></span></button>
      </div>
    </section>

    <section class="scr setup" data-n="setup" data-pm="solo">
      <div class="card">
        <div class="pm-head">
          <h2>PLAY ARENA</h2>
          <div class="pm-tabs" role="tablist">
            <button class="pm-tab on" data-pm="solo" role="tab" aria-selected="true">${ICON.play}<span>SOLO VS BOTS</span></button>
            <button class="pm-tab" data-pm="online" role="tab" aria-selected="false">${ICON.globe}<span>ONLINE · LAN</span><em class="pm-dot" hidden>0</em></button>
          </div>
        </div>
        <button class="hrow" data-go="locker"><img class="chip" alt=""><span><b class="hn"></b><small>Tap to change hero, trail &amp; stun FX</small></span><em>CHANGE</em></button>

        <div class="pm-pane" data-pane="solo">
          <div class="lab">DIFFICULTY</div>
          <div class="seg" data-k="skill">${LEVELS.map((l) => `<button data-v="${l.id}">${l.name}</button>`).join('')}</div>
          <div class="tip sk"></div>
          <div class="lab">COURT</div>
          <div class="seg" data-k="map">${flow.maps.map((m) => `<button data-v="${m.id}">${m.name}</button>`).join('')}</div>
          <div class="lab">MATCH LENGTH</div>
          <div class="seg" data-k="target">${TARGETS.map((n) => `<button data-v="${n}">FIRST TO ${n}</button>`).join('')}</div>
          <div class="acts"><button class="b sm" data-go="home">${ICON.back}<span>BACK</span></button><button class="b big" data-act="kick"><span>KICK OFF</span></button></div>
        </div>

        <div class="pm-pane" data-pane="online" hidden>
          <div class="ol-badge"><i></i><span>120 HZ DEDICATED SERVER · UP TO 8 PLAYERS · BOTS FILL SEATS</span></div>
          <div class="lab">YOUR NAME</div>
          <input class="in nm" maxlength="14" placeholder="PLAYER" autocomplete="off" spellcheck="false" aria-label="Your name">
          <div class="ol-split">
            <div class="ol-box host">
              <div class="ol-bt">START A LOBBY</div>
              <button class="b big wide" data-ol="host"><span>HOST GAME</span></button>
              <button class="ol-cfgsum" data-pm="solo" title="Change court, length &amp; bot level"></button>
            </div>
            <div class="ol-box join">
              <div class="ol-bt">JOIN BY CODE</div>
              <div class="joinrow"><input class="in code" maxlength="4" placeholder="CODE" autocomplete="off" spellcheck="false" aria-label="Room code"><button class="b" data-ol="join"><span>JOIN</span></button></div>
            </div>
          </div>
          <div class="lab">OPEN GAMES ON YOUR NETWORK</div>
          <div class="rooms"></div>
          <div class="olmsg" role="status"></div>
          <div class="acts"><button class="b sm" data-go="home">${ICON.back}<span>BACK</span></button></div>
        </div>
      </div>
      <div class="setup-map-dock">
        <div class="smd-head"><b class="smd-nm">CLASSIC</b><span>SELECTED COURT</span></div>
        <canvas class="map-ov" width="460" height="196"></canvas>
        <div class="tip mp"></div>
      </div>
    </section>

    <section class="scr locker" data-n="locker">
      <div class="lk-left"><div class="nm hn"></div><div class="hint">Drag to spin · Click to cheer</div></div>
      <div class="lk-bot"><div class="skins"></div></div>
      <div class="card">
        <div class="lk-head">
          <h2>HERO LOCKER</h2>
          <div class="lk-tabs" role="tablist">
            <button class="lktab on" data-lktab="heroes" role="tab">HEROES</button>
            <button class="lktab" data-lktab="trail" role="tab">DIVE TRAILS</button>
            <button class="lktab" data-lktab="stunfx" role="tab">STUN FX</button>
          </div>
        </div>
        <div class="lk-pane" data-lkp="heroes"><div class="grid"></div></div>
        <div class="lk-pane" data-lkp="trail" hidden><div class="fx-grid" data-k="trail"></div></div>
        <div class="lk-pane" data-lkp="stunfx" hidden><div class="fx-grid" data-k="stunfx"></div></div>
        <div class="acts"><button class="b big" data-act="done"><span>DONE</span></button></div>
      </div>
    </section>

    ${onlineMarkup({ maps: flow.maps, LEVELS, TARGETS, back: ICON.back })}

    <section class="scr how" data-n="how">
      <div class="card how-card">
        <div class="how-head">
          <h2>HOW TO PLAY</h2>
          <div class="how-krow"><span><kbd>WASD</kbd> RUN</span><span><kbd>MOUSE</kbd> AIM</span><span><kbd>CLICK</kbd> THROW</span><span><kbd>SPACE</kbd> DIVE / SIDESTEP</span></div>
        </div>
        <div class="how-grid">
          <div class="hw-card" data-hwcard="charge"><canvas class="hw-cv" data-hw="charge" width="320" height="148"></canvas><div class="hw-foot"><b>🔥 OVERCHARGE THROW</b><span>HOLD CLICK · RELEASE IN FLAME ZONE</span></div></div>
          <div class="hw-card" data-hwcard="curve"><canvas class="hw-cv" data-hw="curve" width="320" height="148"></canvas><div class="hw-foot"><b>🌀 CURVE &amp; CHAIN SHOT</b><span>Q / E / SCROLL · CHAIN PASS = FASTER!</span></div></div>
          <div class="hw-card" data-hwcard="juke"><canvas class="hw-cv" data-hw="juke" width="320" height="148"></canvas><div class="hw-foot"><b>⚡ DIVE TACKLE &amp; SIDESTEP</b><span>SPACE: DIVE EMPTY · A/D+SPACE: SIDESTEP</span></div></div>
          <div class="hw-card" data-hwcard="lanes"><canvas class="hw-cv" data-hw="lanes" width="320" height="148"></canvas><div class="hw-foot"><b>🚀 SPEED LANE &amp; GOAL SHIELD</b><span>PURPLE ARROWS = BOOST · OWN ARC = NO RAMS</span></div></div>
        </div>
        <div class="acts"><button class="b sm" data-go="home">${ICON.back}<span>BACK</span></button><button class="b big" data-go="setup"><span>PLAY</span></button></div>
      </div>
    </section>

    <section class="scr records" data-n="records">
      <div class="card rec-card">
        <div class="rec-head">
          <div class="rec-hl">
            <h2>RECORDS</h2>
            <div class="rec-xp"><span class="rx-tier">TIER 1</span><div class="rx-bar"><i></i></div><small class="rx-num">0 / 400 XP</small></div>
          </div>
          <div class="rec-hr">
            <div class="rec-tabs">
              <button class="rtab on" data-rtab="pass">🏆 BATTLE PASS</button>
              <button class="rtab" data-rtab="career">📊 CAREER &amp; BADGES</button>
              <button class="rtab" data-rtab="history">📜 MATCH HISTORY</button>
            </div>
            <button class="rec-fp" data-act="freeplay" title="Toggle Free Play to unlock all cosmetics immediately"><span>ALL UNLOCKED</span></button>
          </div>
        </div>
        <div class="rec-pane" data-rp="pass">
          <div class="bp-sub">SEASON 1 PROGRESSION · EARN XP FROM MATCHES, GOALS, PASSES, STUNS &amp; ACHIEVEMENTS</div>
          <div class="bp-grid"></div>
        </div>
        <div class="rec-pane" data-rp="career" hidden>
          <div class="car-top">
            <div class="car-donut"></div>
            <div class="car-dna"></div>
            <div class="car-spot"></div>
          </div>
          <div class="lab">ACHIEVEMENTS (<b class="ach-cnt">0/16</b>)</div>
          <div class="rec-badges"></div>
        </div>
        <div class="rec-pane" data-rp="history" hidden>
          <div class="rec-hist"></div>
        </div>
        <div class="acts"><button class="b sm" data-go="home">${ICON.back}<span>BACK</span></button><button class="b big" data-go="setup"><span>PLAY</span></button></div>
      </div>
    </section>

    <section class="scr final" data-n="final">
      <div class="hl-bar" hidden>
        <span class="hl-live"><i></i><b class="hl-lbl">HIGHLIGHT 1/1</b></span>
        <button class="hl-btn" data-act="hl-prev" title="Previous highlight">◀</button>
        <button class="hl-btn" data-act="hl-tog" title="Pause / Play">⏸</button>
        <button class="hl-btn" data-act="hl-next" title="Next highlight">▶</button>
        <button class="hl-btn hot" data-act="hl-full">WATCH FULL REEL</button>
      </div>
      <div class="fin fin-pro">
        <div class="fin-top">
          <div class="res"></div>
          <div class="fin-score"><span class="c">CYAN</span><b class="fa">0</b><i>–</i><b class="fb">0</b><span class="o">ORANGE</span></div>
          <div class="cfgline"></div>
          <div class="rec-tags"></div>
        </div>
        <div class="fin-awards"></div>
        <div class="fin-tl-wrap" hidden><div class="fin-tl-lab">SCORING MOMENTUM</div><div class="fin-tl"></div></div>
        <div class="stats fin-bars"></div>
        <div class="waitline">WAITING FOR THE HOST</div>
        <div class="acts"><button class="b big" data-act="again"><span>REMATCH</span></button><button class="b" data-act="tolobby"><span>LOBBY</span></button><button class="b" data-act="share">${ICON.share}<span>SHARE</span></button><button class="b" data-go="home"><span>HOME</span></button></div>
      </div>
    </section>`;
  host.appendChild(root);
  const $ = (s, el = root) => el.querySelector(s), $$ = (s, el = root) => [...el.querySelectorAll(s)];
  const stage = createStage($('.fe-hero')), peek = createPeek($('.peek canvas'));
  const hover = createHover();
  const stopCharm = () => { root.classList.remove('pv'); flow.stopPreview?.(); syncArenaPause(); };
  // Crisp tactical blueprint preview of the selected court in Match Setup (horizontal layout: Orange left, Cyan right)
  const drawMapPreview = (mapId) => {
    const cv = $('.map-ov'), mg = flow.mapGeo, mp = flow.maps.find((m) => m.id === mapId) || flow.maps[0];
    if (!cv || !mg || !mp) return;
    const g = cv.getContext('2d'), W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    const padX = 18, padY = 12, sx = (W - padX * 2) / 82, sy = (H - padY * 2) / (mg.HW * 2 + 2), sc = Math.min(sx, sy);
    const cx = W / 2, cy = H / 2;
    // world (x across court, y along court -40..+40) -> horizontal canvas (y -> X, -x -> Y)
    const tx = (y) => cx + y * sc, ty = (x) => cy - x * sc;
    const drawPoly = (poly) => { g.beginPath(); poly.forEach(([x, y], i) => (i ? g.lineTo(tx(y), ty(x)) : g.moveTo(tx(y), ty(x)))); g.closePath(); };
    // Court shell
    drawPoly(mg.OUT); g.fillStyle = '#091224'; g.fill(); g.strokeStyle = '#2d4670'; g.lineWidth = 2; g.stroke();
    // Center line & circle
    g.strokeStyle = '#19e3ff33'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(tx(0), ty(-mg.HW)); g.lineTo(tx(0), ty(mg.HW)); g.stroke();
    g.beginPath(); g.arc(tx(0), ty(0), 6.2 * sc, 0, Math.PI * 2); g.stroke();
    // Custom per-map purple slingshot boost zones + directional arrows toward center
    const lanes = mp.lanes || mg.LANES;
    for (const L of lanes) {
      const x0 = tx(L.y0), x1 = tx(L.y1), y0 = ty(L.x1), y1 = ty(L.x0);
      const midY = (y0 + y1) * 0.5;
      g.fillStyle = 'rgba(154,123,255,.13)'; g.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      g.strokeStyle = 'rgba(154,123,255,.55)'; g.lineWidth = 1; g.setLineDash([4, 4]);
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y0); g.moveTo(x0, y1); g.lineTo(x1, y1); g.stroke(); g.setLineDash([]);
      g.strokeStyle = 'rgba(180,152,255,.9)'; g.lineWidth = 1.5;
      for (const frac of [0.3, 0.7]) {
        const ax = tx(L.y0 + (L.y1 - L.y0) * frac);
        g.beginPath(); g.moveTo(ax - L.dir * 4, midY - 4); g.lineTo(ax + L.dir * 3, midY); g.lineTo(ax - L.dir * 4, midY + 4); g.stroke();
      }
    }
    // Side tunnels (only on maps that have tunnels!)
    if (mp.tunnels !== false) {
      for (const w of mg.WALLS) { drawPoly(w.poly); g.fillStyle = '#33486e'; g.fill(); }
      for (const gt of mg.GATES) { drawPoly(gt.poly); g.fillStyle = 'rgba(154,123,255,.55)'; g.fill(); }
    }
    // 2-pt bubbles & custom per-map goal width!
    const gw = mp.gw || mg.GW;
    for (const s of [-1, 1]) {
      const col = s < 0 ? '#ff8a1f' : '#19e3ff';
      g.save(); drawPoly(mg.OUT); g.clip();
      g.strokeStyle = col + '88'; g.lineWidth = 1.5; g.setLineDash([5, 4]);
      g.beginPath(); g.arc(tx(s * mg.BUBBLE_Y), cy, mg.BUBBLE * sc, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      g.restore();
      g.strokeStyle = col; g.lineWidth = 3.5;
      g.beginPath(); g.moveTo(tx(s * mg.GY), ty(-gw)); g.lineTo(tx(s * mg.GY), ty(gw)); g.stroke();
    }
    // Custom per-map force fields (standard, split twin shields, or mid-court divider gate!)
    const bw = mp.barrW || 4.6;
    for (const s of [-1, 1]) {
      const col = s < 0 ? '#ff8a1fcc' : '#19e3ffcc', yB = s * 28.94;
      g.strokeStyle = col; g.lineWidth = 2.6;
      if (mp.barrMode === 'split') {
        g.beginPath(); g.moveTo(tx(yB), ty(-bw)); g.lineTo(tx(yB), ty(-1.85)); g.moveTo(tx(yB), ty(1.85)); g.lineTo(tx(yB), ty(bw)); g.stroke();
      } else {
        g.beginPath(); g.moveTo(tx(yB), ty(-bw)); g.lineTo(tx(yB), ty(bw)); g.stroke();
      }
    }
    if (mp.barrMode === 'midgate') {
      g.strokeStyle = '#9a7bffdd'; g.lineWidth = 2.8;
      g.beginPath(); g.moveTo(tx(0), ty(-6.5)); g.lineTo(tx(0), ty(6.5)); g.stroke();
    }
    // Map blocks (cyan / orange / violet)
    for (const b of mp.blocks) {
      const col = b.team === 'o' ? '#ff8a1f' : b.team === 'b' ? '#19e3ff' : '#9a7bff';
      drawPoly(b.poly);
      g.fillStyle = col + '55'; g.fill();
      g.strokeStyle = col; g.lineWidth = 1.5; g.stroke();
    }
  };
  const L = { A: $('.fe-live .la'), B: $('.fe-live .lb') }, watchBtn = $('.fe-watch');
  let watchMode = false;
  const setWatch = (on) => {
    watchMode = !!on && screen === 'home';
    root.classList.toggle('watch', watchMode);
    if (watchMode) peek.stop(); else if (screen === 'home') { peek.start(); peek.show(S.hero, kitOf(S.hero)); }
    watchBtn.setAttribute('aria-pressed', watchMode ? 'true' : 'false');
    watchBtn.innerHTML = watchMode ? ICON.eyeOff : ICON.eye;
    watchBtn.setAttribute('aria-label', watchMode ? 'Show menu' : 'Watch live match');
    watchBtn.title = watchMode ? 'Show menu' : 'Watch live match';
  };
  // ---------------------------------------------------------------- state -> screen
  let screen = '', finT = 0, lockerFrom = 'home', OL = null, playMode = 'solo';
  const setPlayMode = (pm) => {
    playMode = pm === 'online' ? 'online' : 'solo';
    const sc = $('.setup'); if (!sc) return;
    sc.dataset.pm = playMode;
    $$('.pm-tab', sc).forEach((b) => { const on = b.dataset.pm === playMode; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    $$('.pm-pane', sc).forEach((p) => { p.hidden = p.dataset.pane !== playMode; });
  };
  const MENUS = ['home', 'setup', 'locker', 'records', 'how', 'lobby'];
  const syncArenaPause = () => {
    const pv = root.classList.contains('pv');
    const paused = (screen === 'locker' && !pv) || screen === 'records' || screen === 'how';
    flow.setArenaPaused?.(paused);
  };
  const show = (s) => {
    if (s === 'online') { setPlayMode('online'); s = 'setup'; }
    if (s === screen && root.dataset.s === s) return;
    screen = s; root.dataset.s = s; document.body.classList.toggle('fe-on', s !== 'play');
    if (s !== 'home' && watchMode) setWatch(false);
    $$('.scr').forEach((e) => e.classList.toggle('on', e.dataset.n === s));
    const heroOn = s === 'setup' || s === 'locker'; if (heroOn) { stage.start(); stage.show(S.hero, kitOf(S.hero)); } else stage.stop();
    if (s !== 'locker') { hover.detach(); stopCharm(); }
    if (s === 'home') { peek.start(); peek.show(S.hero, kitOf(S.hero)); startSubDisc(); } else { peek.stop(); stopSubDisc(); }
    $('.fe-livebar').hidden = s !== 'home';
    if (s === 'final') fillFinal();
    if (s === 'records') fillRecords();
    if (s === 'how') { cancelAnimationFrame(howRaf); howRaf = requestAnimationFrame(drawHowDiagrams); } else cancelAnimationFrame(howRaf);
    if (s === 'locker') { setLkTab(lkTab); layoutGrid(); skinChips(); cosRows(); }
    syncArenaPause();
    OL?.onShow(s);
    requestAnimationFrame(() => { const f = $('.scr.on .b.big') || $('.scr.on button'); if (s !== 'play' && f) f.focus({ preventScroll: true }); });
  };
  flow.back = () => { if (screen === 'setup' || screen === 'how' || screen === 'online') { show('home'); return true; } if (screen === 'lobby') return true; if (screen === 'locker') { show(lockerFrom); return true; } return false; };

  // Real in-game fiery spinning Tron disc with layered flame ribbon + hot embers streaming from the left on the Homepage!
  let sdRaf = 0, sdLast = 0;
  const sdEmbers = Array.from({ length: 14 }, (_, i) => ({ x: Math.random() * 96, y: 22 + (Math.random() - 0.5) * 14, vx: 55 + Math.random() * 70, vy: (Math.random() - 0.5) * 14, r: 0.9 + Math.random() * 1.5, a: 0.4 + (i % 5) * 0.14 }));
  const drawSubDisc = (now) => {
    if (screen !== 'home') { sdRaf = 0; return; }
    sdRaf = requestAnimationFrame(drawSubDisc);
    const dt = Math.min(0.05, (now - sdLast) / 1000 || 0.016); sdLast = now;
    const cv = $('.sub-disc-cv'); if (!cv) return;
    const g = cv.getContext('2d'), w = cv.width, h = cv.height, cx = w - 22, cy = h * 0.5, t = now * 0.001;
    g.clearRect(0, 0, w, h);
    // 1) Multi-layered fiery ribbon streaming from the left (outer crimson -> mid amber -> white-gold core!)
    const wob = Math.sin(t * 22) * 1.6, wob2 = Math.cos(t * 17) * 2.1;
    const drawRibbon = (len, thick, stops) => {
      const gr = g.createLinearGradient(cx - len, cy, cx, cy);
      for (const [o, c] of stops) gr.addColorStop(o, c);
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(cx, cy - thick * 0.62);
      g.quadraticCurveTo(cx - len * 0.45, cy - thick * 0.45 + wob, cx - len, cy + wob2);
      g.quadraticCurveTo(cx - len * 0.45, cy + thick * 0.45 - wob * 0.6, cx, cy + thick * 0.62);
      g.closePath(); g.fill();
    };
    drawRibbon(96, 22, [[0, 'rgba(255,34,0,0)'], [0.35, 'rgba(255,68,12,0.52)'], [0.78, 'rgba(255,148,24,0.86)'], [1, 'rgba(255,216,102,0.92)']]);
    drawRibbon(72, 13, [[0, 'rgba(255,120,20,0)'], [0.45, 'rgba(255,176,42,0.78)'], [1, 'rgba(255,250,205,0.98)']]);
    // 2) Live hot embers drifting off the back edge
    for (const e of sdEmbers) {
      e.x -= e.vx * dt; e.y += (e.vy + Math.sin(t * 14 + e.x) * 8) * dt;
      if (e.x < 4 || Math.abs(e.y - cy) > 19) { e.x = cx - 4 - Math.random() * 8; e.y = cy + (Math.random() - 0.5) * 14; e.vx = 58 + Math.random() * 68; e.vy = (Math.random() - 0.5) * 18; }
      const life = Math.max(0, Math.min(1, e.x / (cx - 6)));
      g.fillStyle = life > 0.6 ? `rgba(255,244,176,${life * 0.95})` : `rgba(255,102,20,${life * 0.85})`;
      g.beginPath(); g.arc(e.x, e.y, e.r * (0.5 + life * 0.6), 0, 6.283); g.fill();
    }
    // 3) Real in-game Fiery Tron Disc: warm aura, dark metallic core, blazing orange outer rim, spinning segmented energy arcs & crisp white-gold inner core ring!
    const aura = g.createRadialGradient(cx, cy, 4, cx, cy, 20);
    aura.addColorStop(0, 'rgba(255,220,120,0.85)'); aura.addColorStop(0.55, 'rgba(255,95,18,0.45)'); aura.addColorStop(1, 'rgba(255,40,0,0)');
    g.fillStyle = aura; g.beginPath(); g.arc(cx, cy, 20, 0, 6.283); g.fill();
    g.fillStyle = '#0c1324'; g.beginPath(); g.arc(cx, cy, 11.5, 0, 6.283); g.fill();
    g.strokeStyle = '#ff6a14'; g.lineWidth = 3.2; g.beginPath(); g.arc(cx, cy, 10.6, 0, 6.283); g.stroke();
    // Spinning bright Tron rim segments
    const ang = t * 14;
    g.strokeStyle = '#fff3b8'; g.lineWidth = 2.1; g.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a0 = ang + i * 2.094;
      g.beginPath(); g.arc(cx, cy, 10.6, a0, a0 + 1.05); g.stroke();
    }
    // Crisp inner Tron ring + dark hub
    g.strokeStyle = '#ffaa33'; g.lineWidth = 1.4; g.beginPath(); g.arc(cx, cy, 6.2, 0, 6.283); g.stroke();
    g.fillStyle = '#fff5cc'; g.beginPath(); g.arc(cx, cy, 2.1, 0, 6.283); g.fill();
  };
  const startSubDisc = () => { if (!sdRaf) { sdLast = performance.now(); sdRaf = requestAnimationFrame(drawSubDisc); } };
  const stopSubDisc = () => { if (sdRaf) { cancelAnimationFrame(sdRaf); sdRaf = 0; } };

  // Calm, true-to-game tactical illustrations for HOW TO PLAY (static by default — gently animates ONLY the card you hover!)
  let howRaf = 0, howLast = 0, howHover = '';
  const drawHowCard = (cv, u) => {
    const g = cv.getContext('2d'), w = cv.width, h = cv.height, k = cv.dataset.hw;
    g.clearRect(0, 0, w, h); g.fillStyle = '#071124'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(42,88,150,0.14)'; g.lineWidth = 1;
    for (let x = 28; x < w; x += 28) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 24; y < h; y += 24) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    const drawDisc = (x, y, rad, col) => {
      g.save(); g.shadowColor = col; g.shadowBlur = 10; g.fillStyle = '#091122'; g.beginPath(); g.arc(x, y, rad, 0, 6.283); g.fill();
      g.strokeStyle = col; g.lineWidth = 2.4; g.beginPath(); g.arc(x, y, rad - 1.2, 0, 6.283); g.stroke(); g.restore();
    };
    if (k === 'charge') {
      // Matches the REAL game: Hero with glowing aim dots + lower Throw Charge bar with fiery flame sweet-spot -> 70 m/s solar comet!
      const hx = w * 0.16, hy = h * 0.44, ch = Math.min(1, u / 0.56), ov = u >= 0.48 && u < 0.64, fired = u >= 0.58;
      // Soft blurry team circle + hero
      const rg = g.createRadialGradient(hx, hy, 2, hx, hy, 22); rg.addColorStop(0, 'rgba(25,227,255,0.4)'); rg.addColorStop(1, 'rgba(25,227,255,0)');
      g.fillStyle = rg; g.beginPath(); g.arc(hx, hy, 22, 0, 6.283); g.fill();
      g.fillStyle = '#19e3ff'; g.beginPath(); g.arc(hx, hy, 10, 0, 6.283); g.fill();
      if (!fired) {
        const lit = Math.max(1, Math.ceil(ch * 6));
        for (let i = 0; i < 6; i++) {
          g.fillStyle = i < lit ? (ov ? '#ffaa2b' : ch > 0.72 ? '#ffe066' : '#56dcff') : 'rgba(86,220,255,0.16)';
          g.beginPath(); g.arc(hx + 22 + i * 16, hy, 2.5 + i * 0.5, 0, 6.283); g.fill();
        }
      } else {
        const f = (u - 0.58) / 0.42, dx = hx + 22 + f * (w * 0.68);
        const gr = g.createLinearGradient(dx - 88, 0, dx, 0); gr.addColorStop(0, '#ff3b0000'); gr.addColorStop(0.55, '#ff6b1acc'); gr.addColorStop(1, '#fff5b8');
        g.strokeStyle = gr; g.lineWidth = 10; g.lineCap = 'round'; g.beginPath(); g.moveTo(Math.max(hx + 18, dx - 88), hy); g.lineTo(dx, hy); g.stroke();
        drawDisc(dx, hy, 7.5, '#ff9d2e');
      }
      // Actual lower Throw Charge bar with fiery sweet-spot notch!
      const bx = w * 0.16, by = h * 0.72, bw = w * 0.68, bh = 18;
      g.fillStyle = 'rgba(7,14,30,0.9)'; g.strokeStyle = ov ? '#ff9d2e' : '#264473'; g.lineWidth = 1.5;
      g.beginPath(); g.roundRect(bx, by, bw, bh, 9); g.fill(); g.stroke();
      g.fillStyle = '#132240'; g.beginPath(); g.roundRect(bx + 8, by + 6, bw - 16, 6, 3); g.fill();
      const fillW = (bw - 16) * (fired ? 1 : ch);
      g.fillStyle = ov || fired ? '#ff8a1f' : '#19e3ff'; g.beginPath(); g.roundRect(bx + 8, by + 6, fillW, 6, 3); g.fill();
      g.fillStyle = ov ? '#fff6b0' : '#ff8a1faa'; g.beginPath(); g.roundRect(bx + bw - 22, by + 4, 14, 10, 3); g.fill();
      g.fillStyle = ov ? '#ffe566' : '#9dc4f0'; g.font = '700 11px Rajdhani, sans-serif'; g.textAlign = 'center';
      g.fillText(ov ? '🔥 RELEASE IN FLAME ZONE!' : fired ? '70 M/S SOLAR COMET' : 'HOLD CLICK → RELEASE AT MAX', w * 0.5, 20);
    } else if (k === 'curve') {
      // Top-down curved magenta aim dots bending around pink force field into goal!
      g.strokeStyle = '#ff5ca8'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(w * 0.54, h * 0.34); g.lineTo(w * 0.54, h * 0.84); g.stroke();
      g.strokeStyle = '#ff8a1f'; g.lineWidth = 4; g.beginPath(); g.moveTo(w * 0.88, h * 0.3); g.lineTo(w * 0.88, h * 0.8); g.stroke();
      g.fillStyle = '#19e3ff'; g.beginPath(); g.arc(w * 0.14, h * 0.62, 10, 0, 6.283); g.fill();
      for (let i = 1; i <= 6; i++) {
        const s = i / 7, inv = 1 - s;
        const px = inv * inv * w * 0.16 + 2 * inv * s * w * 0.54 + s * s * w * 0.86;
        const py = inv * inv * h * 0.62 + 2 * inv * s * h * 0.08 + s * s * h * 0.55;
        g.fillStyle = '#ff5cf4'; g.beginPath(); g.arc(px, py, 2.2 + i * 0.45, 0, 6.283); g.fill();
      }
      const inv = 1 - u, dx = inv * inv * w * 0.16 + 2 * inv * u * w * 0.54 + u * u * w * 0.86, dy = inv * inv * h * 0.62 + 2 * inv * u * h * 0.08 + u * u * h * 0.55;
      drawDisc(dx, dy, 7, '#ff5cf4');
      g.fillStyle = '#ff8df8'; g.font = '700 11px Rajdhani, sans-serif'; g.textAlign = 'center'; g.fillText('BEND AROUND SHIELDS · CHAIN PASS = FASTER!', w * 0.5, 20);
    } else if (k === 'juke') {
      // One crisp 3-player top-down sequence:
      // 1) Empty Cyan #1 dives into Orange Carrier -> DIVE TACKLE pops disc loose!
      // 2) Cyan #2 scoops the loose disc & SIDESTEPS sideways as Orange lunges back!
      const midY = h * 0.52;
      const p1 = Math.min(1, u / 0.44), p2 = u > 0.44 ? Math.min(1, (u - 0.44) / 0.56) : 0;
      // Player 1: Cyan Diver (left -> hits Orange at x = 0.44)
      const c1x = w * (0.14 + Math.min(1, p1 * 1.15) * 0.28), c1y = midY - 12;
      // Player 2: Orange Carrier (starts at 0.46, knocked back & stunned on hit, then recovers and rushes Cyan #2)
      const hit = u >= 0.34;
      const ox = hit ? w * (0.46 + p2 * 0.32) : w * 0.46;
      const oy = hit ? midY - 12 + p2 * 14 : midY - 12;
      // Player 3: Cyan Teammate (waits at 0.66, scoops loose disc, then SIDESTEPS cleanly down out of Orange's rush!)
      const stepY = p2 > 0.42 ? Math.min(1, (p2 - 0.42) / 0.32) * 34 : 0;
      const c2x = w * 0.68, c2y = midY + 4 + stepY;
      // Dive streak line (Cyan #1)
      g.strokeStyle = 'rgba(25,227,255,0.45)'; g.lineWidth = 6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(w * 0.14, c1y); g.lineTo(c1x, c1y); g.stroke();
      // Sidestep dotted vector (Cyan #2)
      g.strokeStyle = 'rgba(255,210,63,0.72)'; g.lineWidth = 2; g.setLineDash([4, 4]);
      g.beginPath(); g.moveTo(c2x, midY + 4); g.lineTo(c2x, midY + 38); g.stroke(); g.setLineDash([]);
      // Shockwave ring on tackle impact!
      if (u >= 0.32 && u <= 0.54) {
        const sr = 12 + ((u - 0.32) / 0.22) * 20;
        g.strokeStyle = 'rgba(255,210,63,0.85)'; g.lineWidth = 2.4; g.beginPath(); g.arc(w * 0.46, midY - 12, sr, 0, 6.283); g.stroke();
      }
      // Draw the 3 player circles
      g.fillStyle = '#19e3ff'; g.beginPath(); g.arc(c1x, c1y, 9, 0, 6.283); g.fill();
      g.fillStyle = hit && p2 < 0.35 ? '#ff4d6d' : '#ff8a1f'; g.beginPath(); g.arc(ox, oy, 10, 0, 6.283); g.fill();
      g.fillStyle = '#19e3ff'; g.beginPath(); g.arc(c2x, c2y, 10, 0, 6.283); g.fill();
      // Disc: starts with Orange -> pops loose to Cyan #2 -> carried through sidestep!
      const dx = !hit ? ox + 11 : p2 < 0.28 ? w * (0.48 + (p2 / 0.28) * 0.19) : c2x + 11;
      const dy = !hit ? oy : p2 < 0.28 ? midY - 12 + (p2 / 0.28) * 16 : c2y - 4;
      drawDisc(dx, dy, 5.5, hit && p2 < 0.28 ? '#ffd23f' : '#19e3ff');
      g.fillStyle = !hit ? '#19e3ff' : p2 < 0.42 ? '#ffd23f' : '#5cffb0';
      g.font = '700 11px Rajdhani, sans-serif'; g.textAlign = 'center';
      g.fillText(!hit ? '1. DIVE TACKLE → POPS DISC LOOSE' : p2 < 0.42 ? '2. TEAMMATE SCOOPS LOOSE DISC!' : '3. SIDESTEP OUT OF TACKLE LANE!', w * 0.5, 20);
    } else if (k === 'lanes') {
      // Cleanly split 2-panel diagram: LEFT = Purple Speed Lane | RIGHT = Own Goal Shield (attacker bounces off!)
      const midX = w * 0.5;
      g.strokeStyle = 'rgba(70,115,180,0.4)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(midX, 28); g.lineTo(midX, h - 8); g.stroke();
      // LEFT PANEL: Purple Speed Lane
      g.fillStyle = 'rgba(154,123,255,0.18)'; g.beginPath(); g.roundRect(14, h * 0.38, midX - 28, h * 0.36, 8); g.fill();
      g.strokeStyle = '#b688ff'; g.lineWidth = 2.2;
      for (let i = 0; i < 3; i++) { const ax = 30 + i * 36 + u * 22; if (ax < midX - 20) { g.beginPath(); g.moveTo(ax - 6, h * 0.49); g.lineTo(ax + 5, h * 0.56); g.lineTo(ax - 6, h * 0.63); g.stroke(); } }
      const lx = 26 + u * (midX - 58);
      g.strokeStyle = 'rgba(182,136,255,0.55)'; g.lineWidth = 8; g.lineCap = 'round'; g.beginPath(); g.moveTo(Math.max(22, lx - 28), h * 0.56); g.lineTo(lx, h * 0.56); g.stroke();
      g.fillStyle = '#19e3ff'; g.beginPath(); g.arc(lx, h * 0.56, 9, 0, 6.283); g.fill();
      g.fillStyle = '#c8a8ff'; g.font = '700 10.5px Rajdhani, sans-serif'; g.textAlign = 'center'; g.fillText('PURPLE SPEED LANE', midX * 0.5, 20);
      g.fillStyle = '#9bb6de'; g.font = '700 9.5px Rajdhani, sans-serif'; g.fillText('GRIPPY SPEED BOOST →', midX * 0.5, h - 10);
      // RIGHT PANEL: Own Goal Shield (Orange tackler hits cyan arc & bounces back!)
      const gx = w - 16, gy = h * 0.56, rad = 46;
      g.strokeStyle = '#19e3ff'; g.lineWidth = 4; g.beginPath(); g.moveTo(gx, gy - 26); g.lineTo(gx, gy + 26); g.stroke();
      g.fillStyle = 'rgba(25,227,255,0.1)'; g.beginPath(); g.arc(gx, gy, rad, Math.PI * 0.5, Math.PI * 1.5); g.fill();
      g.strokeStyle = '#19e3ff'; g.lineWidth = 2; g.setLineDash([5, 4]); g.beginPath(); g.arc(gx, gy, rad, Math.PI * 0.5, Math.PI * 1.5); g.stroke(); g.setLineDash([]);
      // Cyan goalie inside shield holding disc
      g.fillStyle = '#19e3ff'; g.beginPath(); g.arc(gx - 22, gy, 9.5, 0, 6.283); g.fill();
      drawDisc(gx - 31, gy - 8, 4.5, '#19e3ff');
      // Orange tackler charges right -> bounces off the shield arc!
      const bounce = u < 0.5 ? u / 0.5 : 1 - (u - 0.5) / 0.5;
      const rx = midX + 20 + bounce * (gx - rad - 10 - (midX + 20));
      g.fillStyle = '#ff8a1f'; g.beginPath(); g.arc(rx, gy, 9.5, 0, 6.283); g.fill();
      if (u > 0.42 && u < 0.62) { g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.arc(gx - rad, gy, 10, Math.PI * 0.6, Math.PI * 1.4); g.stroke(); }
      g.fillStyle = '#19e3ff'; g.font = '700 10.5px Rajdhani, sans-serif'; g.fillText('OWN GOAL SHIELD', midX + midX * 0.5, 20);
      g.fillStyle = '#9bb6de'; g.font = '700 9.5px Rajdhani, sans-serif'; g.fillText('RIVALS CANNOT RAM YOU', midX + midX * 0.5, h - 10);
    }
  };
  function drawHowDiagrams(now) {
    if (screen !== 'how') return;
    if (howHover) howRaf = requestAnimationFrame(drawHowDiagrams);
    if (now - howLast < 36) return; howLast = now;
    const t = now * 0.001;
    for (const cv of $$('.hw-cv')) {
      const k = cv.dataset.hw;
      const u = howHover === k ? (t * 0.42) % 1 : (k === 'charge' ? 0.54 : k === 'juke' ? 0.62 : 0.45);
      drawHowCard(cv, u);
    }
  }
  root.addEventListener('pointerover', (e) => {
    const hc = e.target.closest('.hw-card');
    if (hc && screen === 'how' && howHover !== hc.dataset.hwcard) { howHover = hc.dataset.hwcard; cancelAnimationFrame(howRaf); howRaf = requestAnimationFrame(drawHowDiagrams); }
  });
  root.addEventListener('pointerout', (e) => {
    const hc = e.target.closest('.hw-card');
    if (hc && !hc.contains(e.relatedTarget) && howHover === hc.dataset.hwcard) { howHover = ''; cancelAnimationFrame(howRaf); drawHowDiagrams(performance.now()); }
  });
  const kitOf = (id) => S.kits[id] || 0;
  // the outfit row under the big hero: only the outfits this hero really has, one chip each (respects Battle Pass mode!)
  const skinTierId = (k) => (k === 1 ? 'alt-1' : k === 2 ? 'alt-2' : 'alt-3');
  const skinChips = () => {
    const h = hero(S.hero), row = $('.skins'), n = h.skins || 1; row.hidden = n < 2; row.dataset.for = h.id;
    row.innerHTML = Array.from({ length: n }, (_, k) => {
      const ok = k === 0 || isUnlocked('skin', skinTierId(k));
      return `<button data-kit="${k}" class="${ok ? '' : 'locked'}" title="${ok ? '' : esc(unlockHint('skin', skinTierId(k)))}"><img class="chip sk" alt=""><span>${ok ? '' : '🔒 '}${esc(skinLabel(h, k))}</span></button>`;
    }).join('');
    $$('button', row).forEach((b) => { const k = Number(b.dataset.kit); b.classList.toggle('on', k === kitOf(h.id)); portrait(h.id, k, true).then((u) => { if (u && row.dataset.for === h.id && k === Number(b.dataset.kit)) $('.chip', b).src = u; }); });
  };
  const COS = { trail: { title: 'DIVE TRAIL', list: TRAILS }, stunfx: { title: 'STUN FX', list: STUNS } };
  let lkTab = 'heroes';
  const setLkTab = (tb) => {
    lkTab = tb;
    $$('.lktab').forEach((b) => b.classList.toggle('on', b.dataset.lktab === tb));
    $$('.lk-pane').forEach((p) => { p.hidden = p.dataset.lkp !== tb; });
    if (tb === 'heroes') { stopCharm(); layoutGrid(); }
  };
  const syncPvHole = () => {
    const pvEl = $('.fe-prev'); if (!pvEl) return;
    const r = pvEl.getBoundingClientRect(), rr = root.getBoundingClientRect();
    if (!r.width || !r.height) return;
    root.style.setProperty('--px0', `${Math.round(r.left - rr.left + 2)}px`);
    root.style.setProperty('--py0', `${Math.round(r.top - rr.top + 2)}px`);
    root.style.setProperty('--px1', `${Math.round(r.right - rr.left - 2)}px`);
    root.style.setProperty('--py1', `${Math.round(r.bottom - rr.top - 2)}px`);
  };
  addEventListener('resize', () => { if (root.classList.contains('pv')) syncPvHole(); });
  // picking a dive trail or stun FX runs a REAL 1v1 tackle live on the 3D Tron arena inside the left viewport!
  const previewCharm = () => {
    const i = POOL.findIndex((h) => h.id === S.hero), rival = POOL[(i + 5) % POOL.length].id, tr = TRAILS.find((x) => x.id === S.trail) || TRAILS[0], sf = STUNS.find((x) => x.id === S.stunfx) || STUNS[0];
    root.classList.add('pv');
    syncPvHole();
    syncArenaPause();
    $('.fe-prev .tag i').textContent = `${tr.name} trail · ${sf.name} stun`;
    flow.startPreview?.({ hero: S.hero, kit: kitOf(S.hero), rival, trail: S.trail, stunfx: S.stunfx, onEnd() { root.classList.remove('pv'); syncArenaPause(); } });
  };
  // Dedicated visual effect cards inside DIVE TRAILS (14) & STUN FX (11) tabs — custom-drawn real effects that animate on hover or click!
  const TRAIL_PAL = {
    team: ['#19e3ff', '#62f0ff', '#fff'], ember: ['#ff3b00', '#ff8a1f', '#fff3a0'], frost: ['#3aa0ff', '#9fe8ff', '#fff'],
    volt: ['#c99a00', '#fff04a', '#fff'], rainbow: ['#ff5d5d', '#ffd23f', '#3fff8a', '#19e3ff', '#9a7bff'],
    confetti: ['#ff4fa3', '#ffd23f', '#19e3ff', '#7dff6a', '#9a7bff'], sparkle: ['#ffb800', '#ffe9a0', '#fff'],
    bloom: ['#e0409a', '#ff9ad5', '#fff4fb'], void: ['#2d1268', '#7a3cff', '#d2b8ff'], plasma: ['#19e3ff', '#ff4fd8', '#fff'],
    matrix: ['#076930', '#2bff6e', '#d6ffdc'], solar: ['#ff5a1f', '#ffdf6b', '#fff'], toxic: ['#0a6b4e', '#5cff3b', '#e4ff80'],
    galaxy: ['#19c8ff', '#8f5cff', '#fff4d0'],
  };
  const drawFxCard = (cv, t) => {
    const g = cv.getContext('2d'), w = cv.width, h = cv.height, k = cv.dataset.fk, id = cv.dataset.fid;
    g.clearRect(0, 0, w, h); g.fillStyle = '#060e1f'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(42,88,150,0.14)'; g.lineWidth = 1;
    for (let x = 26; x < w; x += 26) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    g.beginPath(); g.moveTo(0, h * 0.5); g.lineTo(w, h * 0.5); g.stroke();

    if (k === 'trail') {
      const pal = TRAIL_PAL[id] || TRAIL_PAL.team, cy = h * 0.52;
      const hx = w * 0.78 + Math.sin(t * 5) * 4;
      // Layered glowing dive stream matching each trail's signature style!
      const gr = g.createLinearGradient(16, cy, hx, cy);
      gr.addColorStop(0, pal[0] + '00'); gr.addColorStop(0.45, pal[0] + '99'); gr.addColorStop(0.82, pal[1] + 'dd'); gr.addColorStop(1, pal[pal.length - 1]);
      g.strokeStyle = gr; g.lineWidth = 14; g.lineCap = 'round';
      g.beginPath(); g.moveTo(18, cy + Math.sin(t * 7) * 2.5); g.quadraticCurveTo(hx * 0.5, cy - Math.sin(t * 9) * 4, hx, cy); g.stroke();
      if (id === 'volt') {
        g.strokeStyle = '#fff9a6'; g.lineWidth = 2.2; g.beginPath();
        for (let i = 0; i <= 8; i++) { const px = 22 + (hx - 22) * (i / 8), py = cy + Math.sin(i * 2.7 + t * 24) * (i % 2 ? 10 : -8); if (i) g.lineTo(px, py); else g.moveTo(px, py); }
        g.stroke();
      } else if (id === 'rainbow') {
        pal.forEach((c, idx) => { g.strokeStyle = c; g.lineWidth = 2.6; g.beginPath(); g.moveTo(22, cy - 8 + idx * 4); g.lineTo(hx - 4, cy - 8 + idx * 4); g.stroke(); });
      } else if (id === 'void') {
        for (let i = 0; i < 4; i++) { const rx = 34 + ((i * 34 + t * 55) % (hx - 44)); g.strokeStyle = '#a97bffaa'; g.lineWidth = 2; g.beginPath(); g.ellipse(rx, cy, 4, 13, 0, 0, 6.283); g.stroke(); }
      } else if (id === 'matrix') {
        g.font = '700 10px monospace'; g.fillStyle = '#4dff88';
        for (let i = 0; i < 12; i++) { const gx = 20 + ((i * 15 - t * 60) % (hx - 24) + (hx - 24)) % (hx - 24), gy = cy + ((i * 17) % 26) - 13; g.fillText((i + Math.floor(t * 8)) % 2 ? '1' : '0', gx, gy); }
      }
      // Signature trail particles (sparks / flakes / petals / confetti / stars)
      for (let i = 0; i < 12; i++) {
        const u = ((i / 12) + t * 0.55) % 1, px = hx - 8 - u * (hx - 22);
        const py = cy + Math.sin(i * 2.3 + t * 6) * (6 + u * 13);
        const col = pal[i % pal.length];
        g.fillStyle = col; g.globalAlpha = (1 - u) * 0.92;
        if (id === 'confetti') { g.save(); g.translate(px, py); g.rotate(t * 5 + i); g.fillRect(-3.5, -2, 7, 4); g.restore(); }
        else if (id === 'frost' || id === 'sparkle' || id === 'galaxy') { g.beginPath(); g.arc(px, py, 1.8 + (1 - u) * 2.4, 0, 6.283); g.fill(); }
        else if (id === 'bloom') { g.beginPath(); g.ellipse(px, py, 4.2, 2.4, i + t * 3, 0, 6.283); g.fill(); }
        else { g.beginPath(); g.arc(px, py, 2 + (1 - u) * 3.2, 0, 6.283); g.fill(); }
      }
      g.globalAlpha = 1;
      // Diving hero orb at the leading tip
      g.shadowColor = pal[1] || '#19e3ff'; g.shadowBlur = 12; g.fillStyle = '#0d1a33'; g.strokeStyle = pal[pal.length - 1]; g.lineWidth = 2.6;
      g.beginPath(); g.arc(hx, cy, 9.5, 0, 6.283); g.fill(); g.stroke(); g.shadowBlur = 0;
    } else {
      // Stun FX card: stunned hero silhouette with glowing orbital ring & rotating stun icons!
      const cx = w * 0.5, cy = h * 0.58;
      // Subtle pedestal + hero silhouette
      g.fillStyle = '#122242'; g.strokeStyle = '#335994'; g.lineWidth = 1.8;
      g.beginPath(); g.arc(cx, cy + 8, 13, Math.PI, 0); g.fill(); g.stroke();
      g.fillStyle = '#182e57'; g.strokeStyle = '#5f8ed4'; g.lineWidth = 1.8;
      g.beginPath(); g.arc(cx, cy - 3, 9.5, 0, 6.283); g.fill(); g.stroke();
      // Orbiting stun ellipse ring
      const stunObj = STUNS.find((x) => x.id === id) || STUNS[0];
      g.strokeStyle = 'rgba(25,227,255,0.38)'; g.lineWidth = 1.6;
      g.beginPath(); g.ellipse(cx, cy - 16, 36, 10, 0, 0, 6.283); g.stroke();
      // 4 orbiting 3D-depth icons (back ones smaller/dimmer, front ones bigger/brighter!)
      const items = [];
      for (let i = 0; i < 4; i++) {
        const a = t * 2.6 + (i * Math.PI) / 2;
        items.push({ x: cx + Math.cos(a) * 36, y: cy - 16 + Math.sin(a) * 10, z: Math.sin(a) });
      }
      items.sort((a, b) => a.z - b.z);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const it of items) {
        const sc = 0.78 + (it.z + 1) * 0.24;
        g.globalAlpha = 0.55 + (it.z + 1) * 0.22;
        g.font = `${Math.round(16 * sc)}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
        g.fillText(stunObj.ico || '⭐', it.x, it.y);
      }
      g.globalAlpha = 1;
    }
  };
  let fxRaf = 0, fxHoverCv = null;
  const tickFx = (now) => {
    if (screen !== 'locker' || !fxHoverCv || !fxHoverCv.isConnected) { fxRaf = 0; return; }
    fxRaf = requestAnimationFrame(tickFx);
    drawFxCard(fxHoverCv, now * 0.001);
  };
  root.addEventListener('pointerover', (e) => {
    const fc = e.target.closest('.fx-card');
    if (fc && screen === 'locker') {
      const cv = $('.fx-cv', fc);
      if (cv && fxHoverCv !== cv) { fxHoverCv = cv; cancelAnimationFrame(fxRaf); fxRaf = requestAnimationFrame(tickFx); }
    }
  });
  root.addEventListener('pointerout', (e) => {
    const fc = e.target.closest('.fx-card');
    if (fc && !fc.contains(e.relatedTarget) && fxHoverCv === $('.fx-cv', fc)) {
      const old = fxHoverCv; fxHoverCv = null; cancelAnimationFrame(fxRaf); fxRaf = 0;
      if (old) drawFxCard(old, 0.8);
    }
  });

  const cosRows = () => {
    for (const box of $$('.fx-grid')) {
      const k = box.dataset.k, C = COS[k], cur = S[k];
      box.innerHTML = C.list.map((x) => {
        const ok = isUnlocked(k, x.id), on = x.id === cur;
        return `<button class="fx-card${on ? ' on' : ''}${ok ? '' : ' locked'}" data-cos="${x.id}" data-ck="${k}">
          <canvas class="fx-cv" width="210" height="68" data-fk="${k}" data-fid="${x.id}"></canvas>
          <div class="fx-meta">
            <b class="fx-nm">${ok ? '' : '🔒 '}${x.name}</b>
            <span class="fx-sub">${on ? '✓ EQUIPPED' : ok ? 'PREVIEW' : unlockHint(k, x.id)}</span>
          </div>
        </button>`;
      }).join('');
      $$('.fx-cv', box).forEach((cv) => drawFxCard(cv, 0.8));
    }
  };
  let recTab = 'pass';
  const setRecTab = (tb) => {
    recTab = tb;
    $$('.rtab').forEach((b) => b.classList.toggle('on', b.dataset.rtab === tb));
    $$('.rec-pane').forEach((p) => { p.hidden = p.dataset.rp !== tb; });
  };
  const fillRecords = () => {
    const s = loadRecords(), pp = passProgress();
    const fpBtn = $('.rec-fp');
    if (fpBtn) { fpBtn.classList.toggle('on', !!s.freePlay); fpBtn.querySelector('span').textContent = s.freePlay ? 'ALL UNLOCKED: ON' : 'BATTLE PASS MODE'; }
    $('.rx-tier').textContent = `TIER ${pp.tier}/20`;
    $('.rx-bar i').style.width = `${pp.pct}%`;
    $('.rx-num').textContent = pp.tier >= 20 ? `${pp.xp.toLocaleString()} XP · MAX` : `${pp.into}/${pp.needed} XP`;

    // Tab 1: 20-Tier Visual Battle Pass Track
    $('.bp-grid').innerHTML = PASS_TIERS.map((t) => {
      const earned = pp.tier >= t.tier, open = earned || s.freePlay;
      const cur = t.tier === Math.min(20, pp.tier + 1);
      return `<div class="bp-card${earned ? ' done' : open ? ' free' : ''}${cur ? ' next' : ''}">
        <div class="bp-t">TIER ${t.tier}</div>
        <div class="bp-ico" style="background:${t.sw}">${t.ico}</div>
        <b class="bp-nm">${t.name}</b>
        <small class="bp-st">${earned ? '✓ EARNED' : s.freePlay ? 'FREE PLAY' : '🔒 LOCKED'}</small>
      </div>`;
    }).join('');

    // Tab 2: Visual Career Meta (Win-Rate Donut + Playstyle DNA + Favorite Court/Hero + 16 Achievements with progress bars!)
    const winPct = s.matches ? Math.round((s.wins / s.matches) * 100) : 0;
    $('.car-donut').innerHTML = `
      <div class="cd-ring" style="--p:${winPct}%"><b>${s.matches ? winPct + '%' : '—'}</b><small>WIN RATE</small></div>
      <div class="cd-sub">${s.wins}W – ${Math.max(0, s.matches - s.wins)}L · STREAK ${s.bestStreak}</div>`;
    const avgPts = s.matches ? s.totPts / s.matches : 0, avgPass = s.matches ? s.totPasses / s.matches : 0, avgStun = s.matches ? s.totStuns / s.matches : 0, avgLong = s.matches ? s.totLongs / s.matches : 0;
    const dna = [
      ['SNIPER',    Math.min(100, Math.round(avgLong * 38 + (s.longestGoal || 0) * 1.6)), '#ff8a1f'],
      ['PLAYMAKER', Math.min(100, Math.round(avgPass * 8.5 + (s.labDroneCombo || 0) * 6)), '#19e3ff'],
      ['ENFORCER',  Math.min(100, Math.round(avgStun * 22 + (s.bestStuns || 0) * 6)), '#9a7bff'],
      ['FINISHER',  Math.min(100, Math.round(avgPts * 9 + (s.fastestShot || 0) * 0.6)), '#ffd23f'],
    ];
    $('.car-dna').innerHTML = `<div class="cd-hd">PLAYSTYLE DNA</div>` + dna.map(([lbl, pct, col]) =>
      `<div class="dna-r"><span>${lbl}</span><div class="dna-b"><i style="width:${Math.max(8, pct)}%;background:${col}"></i></div><b>${pct}</b></div>`
    ).join('');
    const topOf = (obj, fb) => Object.entries(obj || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || fb;
    const favMap = topOf(s.mapCounts, 'CLASSIC'), favHero = topOf(s.heroCounts, hero(S.hero)?.name || 'HERO');
    $('.car-spot').innerHTML = `
      <div class="cs-k"><span>FAV COURT</span><b>${esc(favMap)}</b></div>
      <div class="cs-k"><span>MAIN HERO</span><b>${esc(String(favHero).toUpperCase())}</b></div>
      <div class="cs-k"><span>TOP ROCKET</span><b>${s.fastestShot ? s.fastestShot + ' M/S' : '—'}</b></div>
      <div class="cs-k"><span>LONGEST GOAL</span><b>${s.longestGoal ? s.longestGoal + 'M' : '—'}</b></div>`;

    const doneN = BADGES.filter((b) => s.badges.includes(b.id)).length;
    $('.ach-cnt').textContent = `${doneN}/${BADGES.length}`;
    $('.rec-badges').innerHTML = BADGES.map((b) => {
      const done = s.badges.includes(b.id), curV = Math.min(b.goal, b.val ? b.val(s) : (done ? b.goal : 0)), pct = done ? 100 : Math.round((curV / Math.max(1, b.goal)) * 100);
      return `<div class="rb${done ? ' done' : ''}">
        <div class="rb-t"><b>${done ? '✓' : '◇'} ${b.name}</b><span>+${b.xp} XP</span></div>
        <small>${b.desc}</small>
        <div class="rb-bar"><i style="width:${pct}%"></i></div>
        <em>${b.unlock.label} · ${done ? 'DONE' : `${curV}/${b.goal}`}</em>
      </div>`;
    }).join('');

    // Tab 3: Dedicated Spacious Match History (up to 30 matches!)
    $('.rec-hist').innerHTML = s.history.length
      ? s.history.map((h) => `<div class="rh ${h.won ? 'w' : 'l'}"><b>${h.won ? 'WIN' : 'LOSS'}</b><strong>${Number(h.scoreA) || 0}–${Number(h.scoreB) || 0}</strong><span>${esc(h.map)} · ${esc(h.lvl)}</span><em>${h.passes ? h.passes + 'P ' : ''}${h.stuns ? h.stuns + 'S ' : ''}${h.fastest ? h.fastest + ' m/s ' : ''}${h.longest ? h.longest + 'm' : ''}</em></div>`).join('')
      : '<div class="rh empty">Finish a Solo or Online match to start building your Match History &amp; Battle Pass XP!</div>';
    setRecTab(recTab);
  };
  const refresh = () => {
    const h = hero(S.hero);
    $$('.hn').forEach((e) => { e.textContent = h.name.toUpperCase(); });
    $$('.seg').forEach((sg) => { const k = sg.dataset.k; $$('button', sg).forEach((b) => b.classList.toggle('on', String(S[k]) === b.dataset.v)); });
    $$('.skins button').forEach((b) => b.classList.toggle('on', Number(b.dataset.kit) === kitOf(S.hero)));
    $('.tip.sk').textContent = LEVELS.find((l) => l.id === S.skill).tip;
    const curMp = flow.maps.find((m) => m.id === S.map);
    $('.tip.mp').textContent = curMp ? curMp.tip : '';
    const smdNm = $('.smd-nm'); if (smdNm && curMp) smdNm.textContent = curMp.name;
    const cfgSum = $('.ol-cfgsum');
    if (cfgSum) { const lv = LEVELS.find((l) => l.id === S.skill), mp = flow.maps.find((m) => m.id === S.map); cfgSum.textContent = `${mp ? mp.name : 'CLASSIC'} · FIRST TO ${S.target} · ${lv ? lv.name : 'PRO'} BOTS ✎`; }
    drawMapPreview(S.map);
    for (const im of $$('.chip:not(.sk)')) portrait(S.hero, kitOf(S.hero), true).then((u) => { if (u) im.src = u; });
    $$('.grid .tile').forEach((t) => t.classList.toggle('on', t.dataset.id === S.hero));
  };

  // ---------------------------------------------------------------- locker grid: lazy-loads ONLY visible tiles via IntersectionObserver so opening Hero Locker is instant & butter-smooth!
  const grid = $('.grid');
  grid.innerHTML = POOL.map((h) => `<button class="tile" data-id="${h.id}" title="${h.name}"><div class="ph"><img alt=""></div><span>${h.name}</span></button>`).join('');
  const filled = new Map(); // tile -> the outfit its portrait shows (each hero keeps its own pick)
  const loadTile = (t) => {
    const id = t.dataset.id, kit = kitOf(id);
    if (filled.get(id) === kit) return;
    filled.set(id, kit);
    portrait(id, kit).then((u) => { if (u && kitOf(id) === kit) { const im = $('img', t); im.src = u; im.classList.add('in'); } });
  };
  const tileIO = new IntersectionObserver((ents) => {
    if (screen !== 'locker') return;
    for (const e of ents) if (e.isIntersecting) loadTile(e.target);
  }, { root: grid, rootMargin: '120px 0px' });
  for (const t of $$('.tile', grid)) tileIO.observe(t);
  const fillTiles = () => {
    const gr = grid.getBoundingClientRect();
    for (const t of $$('.tile', grid)) {
      const r = t.getBoundingClientRect();
      if (r.bottom >= gr.top - 120 && r.top <= gr.bottom + 120) loadTile(t);
    }
  };
  function layoutGrid() {
    const w = grid.clientWidth - 6; if (!w) return;
    const c = w < 440 ? 5 : 6, gap = 10, tw = Math.max(68, Math.floor((w - gap * (c - 1)) / c));
    grid.style.setProperty('--tw', tw + 'px'); fillTiles();
  }
  new ResizeObserver(() => { if (screen === 'locker') layoutGrid(); }).observe(grid);

  // a hovered hero comes alive in its tile
  let hoverT = 0;
  grid.addEventListener('pointerover', (e) => {
    const t = e.target.closest('.tile'); if (!t || t.contains(e.relatedTarget)) return;
    clearTimeout(hoverT); hoverT = setTimeout(() => hover.attach(t, t.dataset.id, kitOf(t.dataset.id)), 140);
  });
  grid.addEventListener('pointerout', (e) => {
    const t = e.target.closest('.tile'); if (!t || t.contains(e.relatedTarget)) return;
    clearTimeout(hoverT); hover.detach();
  });

  // ---------------------------------------------------------------- clicks
  root.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t || !root.contains(t) || t.dataset.ol) return; wake();
    if (t.dataset.pm) { blip(0.35); setPlayMode(t.dataset.pm); return; }
    if (t.dataset.lktab) { blip(0.35); setLkTab(t.dataset.lktab); return; }
    if (t.dataset.rtab) { blip(0.35); setRecTab(t.dataset.rtab); return; }
    if (t.dataset.go) { blip(); if (t.dataset.go === 'locker') lockerFrom = screen; if (t.dataset.go === 'home' && !flow.MENU) flow.goHome(); show(t.dataset.go); return; }
    if (t.classList.contains('tile')) { S.hero = t.dataset.id; save(); refresh(); skinChips(); blip(0.35); stopCharm(); stage.show(S.hero, kitOf(S.hero)); return; }
    if (t.dataset.cos) { const k = t.dataset.ck; if (!isUnlocked(k, t.dataset.cos)) { blip(0.12); return; } S[k] = t.dataset.cos; save(); cosRows(); blip(0.35); previewCharm(); return; }
    if (t.dataset.kit) { const k = Number(t.dataset.kit); if (k > 0 && !isUnlocked('skin', skinTierId(k))) { blip(0.12); return; } if (k) S.kits[S.hero] = k; else delete S.kits[S.hero]; save(); refresh(); fillTiles(); blip(0.35); stopCharm(); stage.show(S.hero, k); return; }
    const sg = t.closest('.seg');
    if (sg) { const k = sg.dataset.k; S[k] = k === 'map' ? t.dataset.v : Number(t.dataset.v); save(); refresh(); blip(0.35); return; }
    const a = t.dataset.act; blip();
    if (OL?.act(a)) return;
    if (a === 'settings') flow.openSettings?.();
    else if (a === 'minigames') openArcade();
    else if (a === 'watch') setWatch(!watchMode);
    else if (a === 'hl-prev') { flow.hl?.play((flow.hl.idx || 0) - 1); syncHlBar(); }
    else if (a === 'hl-next') { flow.hl?.play((flow.hl.idx || 0) + 1); syncHlBar(); }
    else if (a === 'hl-tog') { flow.hl?.toggle(); syncHlBar(); }
    else if (a === 'hl-full') { const f = $('.final'); f.classList.toggle('reel-full'); syncHlBar(); }
    else if (a === 'done') show(lockerFrom);
    else if (a === 'freeplay') { setFreePlay(!loadRecords().freePlay); fillRecords(); cosRows(); }
    else if (a === 'share') shareResult(t);
    else if (a === 'train') { flow.startTraining({ hero: S.hero, kit: kitOf(S.hero), trail: S.trail, stunfx: S.stunfx, map: S.map }); show('play'); }
    else if (a === 'kick' || a === 'again') { flow.startMatch({ hero: S.hero, kit: kitOf(S.hero), trail: S.trail, stunfx: S.stunfx, target: S.target, skill: S.skill, map: S.map }); show('play'); }
  });
  const wake = () => { try { flow.wake?.(); } catch { /* audio is optional */ } };

  // arrow keys walk the buttons of the open screen; Escape exits Watch mode back to the home menu
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && watchMode) { setWatch(false); e.preventDefault(); return; }
    if (screen === 'play' || watchMode || document.querySelector('.setov:not([hidden])') || /^(input|textarea)$/i.test(document.activeElement?.tagName || '')) return;
    const k = e.key; if (k !== 'ArrowDown' && k !== 'ArrowUp' && k !== 'ArrowLeft' && k !== 'ArrowRight') return;
    const list = $$('.scr.on button').filter((b) => b.offsetParent && !b.classList.contains('peek')); if (!list.length) return;
    const i = list.indexOf(document.activeElement), d = k === 'ArrowDown' || k === 'ArrowRight' ? 1 : -1; list[(i + d + list.length) % list.length].focus(); e.preventDefault();
  });

  // ---------------------------------------------------------------- the end screen (Broadcast Finale + Avatar Awards + Visual Stat Bars + Live 3D Highlight Reel!)
  function syncHlBar() {
    const hl = flow.hl, bar = $('.hl-bar'), fin = $('.final');
    if (!hl || !bar) return;
    const clips = hl.clips || [];
    bar.hidden = !clips.length;
    if (!clips.length) return;
    const i = hl.idx % clips.length, c = clips[i];
    $('.hl-lbl', bar).textContent = `HIGHLIGHT ${i + 1}/${clips.length} · ${c.msg}`;
    $('[data-act="hl-tog"]', bar).textContent = hl.paused ? '▶' : '⏸';
    $('[data-act="hl-full"]', bar).textContent = fin.classList.contains('reel-full') ? 'SHOW STATS' : 'WATCH FULL REEL';
  }
  setInterval(() => { if (screen === 'final' && flow.hl?.playing) syncHlBar(); }, 450);

  function fillFinal() {
    const finEl = $('.final'); finEl.classList.remove('reel-full');
    const sc = flow.G.score, on = !!flow.ONLINE, hostOn = on && (flow.ONLINE.role === 'host' || flow.ONLINE.leader), mine = on ? flow.ME().team : 'A', theirs = mine === 'A' ? 'B' : 'A', win = sc[mine] > sc[theirs];
    $('.res').textContent = win ? 'VICTORY' : 'DEFEAT'; $('.res').className = 'res ' + (win ? 'w' : 'l');
    $('.fa').textContent = sc.A; $('.fb').textContent = sc.B;
    finEl.classList.toggle('on-net', on); finEl.classList.toggle('on-host', hostOn);
    $('.final [data-go=home] span').textContent = on ? 'LEAVE' : 'HOME';

    // Start live 3D Highlight Reel playback right behind the Finale UI!
    if (flow.hl?.clips?.length) { flow.hl.play(flow.hl.clips.length - 1); } // start with the winning final goal!
    syncHlBar();

    // 1) 3 Glowing Avatar Highlight Award Cards with real Hero Portraits!
    const mt = flow.MT, psList = (mt.pStats || []).length ? mt.pStats : (flow.P || []).map((p, i) => ({ p, idx: i, team: p.team, name: p.human ? 'YOU' : `BOT ${i + 1}`, hero: p.hero || (p.human ? S.hero : POOL[i % POOL.length].id), kit: p.kit || 0, pts: 0, goals: 0, passes: 0, stuns: 0, jukes: 0 }));
    const pickTop = (fn, fallback) => psList.reduce((a, b) => (!a || fn(b) > fn(a) ? b : a), null) || fallback;
    const mvp = pickTop((x) => x.pts * 10 + x.passes * 2 + x.stuns * 2 + (x.team === (sc.A >= sc.B ? 'A' : 'B') ? 5 : 0), psList[0]);
    const playmaker = pickTop((x) => x.passes * 10 + (x !== mvp ? 2 : 0), psList[1] || mvp);
    const impact = pickTop((x) => (x.stuns + x.jukes) * 10 + (x !== mvp && x !== playmaker ? 2 : 0), psList[2] || mvp);
    const awards = [
      { tag: '👑 MATCH MVP', who: mvp, stat: mvp?.pts ? `${mvp.pts} PTS · ${mvp.goals}G` : `${sc[mvp?.team || 'A']} TEAM PTS`, cls: 'gold' },
      { tag: '⚡ PLAYMAKER', who: playmaker, stat: `${playmaker?.passes || mt.pass[playmaker?.team || 'A'] || 0} PASSES`, cls: 'cyan' },
      { tag: '💥 IMPACT STAR', who: impact, stat: impact?.jukes > impact?.stuns ? `${impact.jukes} ANKLE BREAKS` : `${impact?.stuns || mt.stun[impact?.team || 'A'] || 0} STUNS`, cls: 'vio' },
    ];
    const awEl = $('.fin-awards');
    awEl.innerHTML = awards.map((a, idx) => {
      const hId = a.who?.hero || (a.who?.human ? S.hero : POOL[(idx * 7 + 3) % POOL.length].id);
      const hKit = a.who?.kit || (a.who?.human ? kitOf(S.hero) : 0);
      const tm = a.who?.team === 'B' ? 'B' : 'A';
      return `<div class="faw ${a.cls} t${tm}"><img class="faw-img" data-h="${esc(hId)}" data-k="${Number(hKit) || 0}" alt=""><div class="faw-info"><span class="faw-tag">${a.tag}</span><b class="faw-nm">${esc(a.who?.name || 'STAR')}</b><small class="faw-st">${esc(a.stat)}</small></div></div>`;
    }).join('');
    $$('.faw-img', awEl).forEach((im) => portrait(im.dataset.h, Number(im.dataset.k), true).then((u) => { if (u) im.src = u; }));

    // 2) Visual Scoring Momentum Timeline
    const goals = mt.goals || [], tlWrap = $('.fin-tl-wrap'), tlEl = $('.fin-tl');
    tlWrap.hidden = !goals.length;
    if (goals.length) {
      const maxT = Math.max(10, goals[goals.length - 1].t || 60);
      tlEl.innerHTML = '<div class="ftl-line"></div>' + goals.map((gl) => {
        const pct = Math.max(4, Math.min(96, Math.round((gl.t / maxT) * 100)));
        const tm = gl.team === 'B' ? 'B' : 'A';
        return `<span class="ftl-dot t${tm}" style="left:${pct}%" title="${esc(gl.scorer)} · +${Number(gl.pts) || 2}${gl.ov ? ' SOLAR' : gl.far ? ' 3PT' : ''}"><b>${gl.ov ? '🔥' : '+' + (Number(gl.pts) || 2)}</b></span>`;
      }).join('');
    }

    // 3) Visualized Tug-of-War Stat Bars (Cyan Left <-> Orange Right!)
    const rows = [
      ['PASSES', mt.pass.A, mt.pass.B, ''],
      ['STEALS', mt.steal.A, mt.steal.B, ''],
      ['STUNS', mt.stun.A, mt.stun.B, ''],
      ['3-POINTERS', mt.long.A, mt.long.B, ''],
      ['FASTEST SHOT', Math.round(mt.fastest.A || 0), Math.round(mt.fastest.B || 0), ' m/s'],
      ['LONGEST GOAL', +(mt.longest.A || 0).toFixed(1), +(mt.longest.B || 0).toFixed(1), 'm'],
    ];
    $('.stats').innerHTML = rows.map(([n, a, b, u]) => {
      const tot = Math.max(1, a + b), pA = Math.round((a / tot) * 100), pB = 100 - pA;
      return `<div class="fb-row"><b class="c">${a}${u}</b><div class="fb-mid"><span>${n}</span><div class="fb-bar"><i class="a" style="width:${a || b ? pA : 50}%"></i><i class="b" style="width:${a || b ? pB : 50}%"></i></div></div><b class="o">${b}${u}</b></div>`;
    }).join('');

    const lv = LEVELS.find((l) => l.id === flow.CFG.skillUp) || LEVELS[1], mp = flow.maps.find((m) => m.id === flow.MAP);
    $('.cfgline').textContent = `${on ? 'ONLINE · ' : ''}${lv.name} · ${mp ? mp.name : 'CLASSIC'} · FIRST TO ${flow.CFG.target}`;
    // Log match into persistent personal records & show golden NEW RECORD / UNLOCK tags!
    const rec = recordMatch({
      won: win, pts: sc[mine], oppPts: sc[theirs],
      longestGoal: mt.longest?.[mine] || 0, fastestShot: mt.fastest?.[mine] || 0,
      stuns: mt.stun?.[mine] || 0, passes: mt.pass?.[mine] || 0, longs: mt.long?.[mine] || 0,
      map: flow.MAP, mapName: mp ? mp.name : 'CLASSIC', lvl: lv.name, skill: flow.CFG.skillUp, hero: hero(S.hero)?.name || S.hero,
    });
    const tags = [rec.gainedXp ? `<span class="rt xp">+${rec.gainedXp} PASS XP</span>` : '', ...rec.newRecords.map((r) => `<span class="rt">★ ${r}</span>`), ...rec.newBadges.map((b) => `<span class="rt ub">🏆 ${b.name} · ${b.unlock.label}</span>`)].filter(Boolean);
    $('.rec-tags').innerHTML = tags.join('');
    shareText = `${win ? 'I beat' : 'I lost to'} ${lv.name} bots ${sc.A}–${sc.B} on ${mp ? mp.name : 'CLASSIC'} in Laser League. DISC. DIVE. DOMINATE. Think you can do better?`;
  }
  let shareText = '';
  async function shareResult(btn) {
    const url = location.origin + location.pathname, label = btn.querySelector('span'), done = (m) => { label.textContent = m; setTimeout(() => { label.textContent = 'SHARE'; }, 1800); };
    try { if (navigator.share) { await navigator.share({ title: 'Laser League', text: shareText, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(`${shareText} ${url}`); done('COPIED'); } catch {
      const ta = document.createElement('textarea'); ta.value = `${shareText} ${url}`; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch { /* falls through to the failure label */ } ta.remove(); done(ok ? 'COPIED' : 'COPY FAILED');
    }
  }

  // ---------------------------------------------------------------- keep in step with the game
  const tick = () => {
    const G = flow.G;
    if (flow.MENU) {
      if (!MENUS.includes(screen)) show('home');
      L.A.textContent = G.score.A; L.B.textContent = G.score.B; finT = 0;
      // quick fade-to-dark at the very end of the post-goal lightshow, then reveal immediately on the reset flying dolly
      const fading = screen === 'home' && ((G.mode === 'goal' && G.t <= 0.28) || (G.mode === 'count' && G.t > 0.22));
      root.classList.toggle('fade', fading);
      return;
    }
    root.classList.remove('fade');
    if (G.mode === 'final') { finT += 0.2; if (finT >= 1.6 && screen !== 'final') show('final'); }
    else { finT = 0; if (screen !== 'play') show('play'); }
  };
  mountTrainPanel(flow, host, blip);
  OL = mountOnline({ flow, root, $, $$, S: () => S, kitOf, show, LEVELS, TARGETS });
  const MG = mountMiniGames(host, {
    onClose: () => { flow.setArenaPaused?.(false); if (screen === 'records') fillRecords(); },
    getPlayerName: () => localStorage.getItem('ll-name') || 'PLAYER',
    setPlayerName: (nm) => { try { localStorage.setItem('ll-name', nm); } catch { /* ignore */ } },
  });
  const openArcade = (id) => { flow.setArenaPaused?.(true); MG.open(id || null); };
  window.__openMiniGames = openArcade;
  const mgDot = $('.mg-dot'), olDot = $('.ol-dot'), pmDot = $('.pm-dot');
  setInterval(() => {
    if (mgDot) { const n = MG.liveCount; mgDot.hidden = n <= 0; if (n > 0) mgDot.textContent = `● ${n}`; }
    const oc = OL ? OL.openCount : 0;
    if (olDot) { olDot.hidden = oc <= 0; if (oc > 0) olDot.textContent = `● ${oc} OPEN`; }
    if (pmDot) { pmDot.hidden = oc <= 0; if (oc > 0) pmDot.textContent = String(oc); }
  }, 1500);

  setInterval(tick, 100);
  refresh(); show(flow.MENU ? 'home' : 'play'); tick();
  // warm the whole roster in the background so the locker opens already full
// Portraits now render ONLY on demand (when you open Hero Locker or Setup) — never blocking Home or live gameplay after page load!
}
