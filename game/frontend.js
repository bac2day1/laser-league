// The front end: home, match setup, hero locker, how to play and the end-of-match screen. It sits on top of the live 3D arena, which keeps playing behind the home screen.
import { HEROES } from '../shared/kkroster.js';
import { createStage, createHover, createPeek, portrait } from './heroview.js';
import { TRAILS, STUNS, trailOk, stunOk } from './cosmetics.js';
import { onlineMarkup, mountOnline } from './online.js';
import { BADGES, PASS_TIERS, passProgress, loadRecords, setFreePlay, isUnlocked, unlockHint, recordMatch } from './records.js';
import { mountMiniGames } from './minigames.js';

const KEY = 'll-fe1';
const POOL = [...HEROES].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
const DEF = { hero: 'protagonist-a', kits: {}, skill: 0, target: 10, map: 'classic', trail: 'team', stunfx: 'stars' };
const LEVELS = [
  { id: -0.35, name: 'ROOKIE', tip: 'Relaxed bots. Learn the moves.' },
  { id: 0, name: 'PRO', tip: 'A fair fight.' },
  { id: 0.5, name: 'ALL-STAR', tip: 'Sharp team passing and fast lanes.' },
  { id: 1, name: 'LEGEND', tip: 'Ten thousand hours. Razor-sharp goalie, trick shots.' },
  { id: 2, name: 'GOD', tip: 'Hive-mind squad. Zero hesitation, surgical one-timers.' },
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
const ROLES = [['goalie', 'GOALIE'], ['presser', 'PRESSER'], ['shadow', 'SHADOW']], BLVL = [['rookie', 'ROOKIE'], ['regular', 'REGULAR'], ['pro', 'PRO'], ['legend', 'LEGEND']];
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
      <div class="logo">${wordmark()}<div class="sub"><i></i>DISC. DIVE. DOMINATE.</div></div>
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
          <button class="b feat mg" data-act="minigames">${ICON.arcade}<span class="b-txt"><b>MINI-GAMES</b><small>5 SKILL ARCADES</small></span><em class="mg-dot" hidden>● 0</em></button>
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
          <div class="map-box"><canvas class="map-ov" width="460" height="196"></canvas><div class="tip mp"></div></div>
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
    </section>

    <section class="scr locker" data-n="locker">
      <div class="lk-left"><div class="nm hn"></div><div class="hint">Drag to spin · Click to cheer</div></div>
      <div class="lk-bot"><div class="skins"></div><div class="cos" data-k="trail"></div><div class="cos" data-k="stunfx"></div></div>
      <div class="card">
        <div class="lk-head"><h2>HERO LOCKER</h2></div>
        <div class="grid"></div>
        <div class="acts"><button class="b big" data-act="done"><span>DONE</span></button></div>
      </div>
    </section>

    ${onlineMarkup({ maps: flow.maps, LEVELS, TARGETS, back: ICON.back })}

    <section class="scr how" data-n="how">
      <div class="card how-card">
        <div class="how-head">
          <h2>HOW TO PLAY</h2>
          <div class="how-krow"><span><kbd>WASD</kbd> RUN</span><span><kbd>MOUSE</kbd> AIM</span><span><kbd>CLICK</kbd> THROW</span><span><kbd>SPACE</kbd> DIVE / JUKE</span></div>
        </div>
        <div class="how-grid">
          <div class="hw-card"><canvas class="hw-cv" data-hw="charge" width="320" height="144"></canvas><div class="hw-foot"><b>🔥 OVERCHARGE THROW</b><span>HOLD CLICK · RELEASE IN PULSE</span></div></div>
          <div class="hw-card"><canvas class="hw-cv" data-hw="curve" width="320" height="144"></canvas><div class="hw-foot"><b>🌀 CURVE &amp; ONE-TIMER</b><span>Q / E / SCROLL · QUICK CLICK PASS</span></div></div>
          <div class="hw-card"><canvas class="hw-cv" data-hw="juke" width="320" height="144"></canvas><div class="hw-foot"><b>⚡ DIVE &amp; ANKLE-BREAKER</b><span>SPACE EMPTY = DIVE · CARRY = HOP</span></div></div>
          <div class="hw-card"><canvas class="hw-cv" data-hw="lanes" width="320" height="144"></canvas><div class="hw-foot"><b>🚀 TURBO LANES &amp; CREASE</b><span>FOLLOW ARROWS · SAFE GOALIE BOX</span></div></div>
        </div>
        <div class="acts"><button class="b sm" data-go="home">${ICON.back}<span>BACK</span></button><button class="b big" data-go="setup"><span>PLAY</span></button></div>
      </div>
    </section>

    <section class="scr records" data-n="records">
      <div class="card rec-card">
        <div class="rec-head">
          <div class="rec-hl">
            <h2>CAREER &amp; BATTLE PASS</h2>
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
  const stopCharm = () => { root.classList.remove('pv'); flow.stopPreview?.(); };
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
  const show = (s) => {
    if (s === 'online') { setPlayMode('online'); s = 'setup'; }
    if (s === screen && root.dataset.s === s) return;
    screen = s; root.dataset.s = s; document.body.classList.toggle('fe-on', s !== 'play');
    if (s !== 'home' && watchMode) setWatch(false);
    $$('.scr').forEach((e) => e.classList.toggle('on', e.dataset.n === s));
    const heroOn = s === 'setup' || s === 'locker'; if (heroOn) { stage.start(); stage.show(S.hero, kitOf(S.hero)); } else stage.stop();
    if (s !== 'locker') { hover.detach(); stopCharm(); }
    if (s === 'home') { peek.start(); peek.show(S.hero, kitOf(S.hero)); } else peek.stop();
    $('.fe-livebar').hidden = s !== 'home';
    if (s === 'final') fillFinal();
    if (s === 'records') fillRecords();
    if (s === 'how') { cancelAnimationFrame(howRaf); howRaf = requestAnimationFrame(drawHowDiagrams); } else cancelAnimationFrame(howRaf);
    if (s === 'locker') { layoutGrid(); skinChips(); cosRows(); }
    OL?.onShow(s);
    requestAnimationFrame(() => { const f = $('.scr.on .b.big') || $('.scr.on button'); if (s !== 'play' && f) f.focus({ preventScroll: true }); });
  };
  flow.back = () => { if (screen === 'setup' || screen === 'how' || screen === 'online') { show('home'); return true; } if (screen === 'lobby') return true; if (screen === 'locker') { show(lockerFrom); return true; } return false; };

  // Gentle 24 FPS visual diagrams for HOW TO PLAY (zero text walls!)
  let howRaf = 0, howLast = 0;
  function drawHowDiagrams(now) {
    if (screen !== 'how') return;
    howRaf = requestAnimationFrame(drawHowDiagrams);
    if (now - howLast < 40) return; howLast = now;
    const t = now * 0.001;
    for (const cv of $$('.hw-cv')) {
      const g = cv.getContext('2d'), w = cv.width, h = cv.height, k = cv.dataset.hw;
      g.clearRect(0, 0, w, h); g.fillStyle = '#071124'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(42,88,150,0.14)'; g.lineWidth = 1;
      for (let x = 28; x < w; x += 28) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (let y = 24; y < h; y += 24) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      const u = (t * 0.42) % 1;
      if (k === 'charge') {
        // Hero charging to fiery sweet-spot -> 70 m/s solar comet!
        const hx = w * 0.2, hy = h * 0.56, ch = Math.min(1, u / 0.52), ov = u >= 0.46 && u < 0.62, fired = u >= 0.56;
        g.strokeStyle = ov ? '#ff9d2e' : '#19e3ff'; g.lineWidth = 4;
        g.beginPath(); g.arc(hx, hy, 22, -1.57, -1.57 + ch * 6.283); g.stroke();
        g.fillStyle = '#19e3ff'; g.beginPath(); g.arc(hx, hy, 12, 0, 6.283); g.fill();
        if (fired) {
          const f = (u - 0.56) / 0.44, dx = hx + 18 + f * (w * 0.72);
          const gr = g.createLinearGradient(dx - 85, 0, dx, 0); gr.addColorStop(0, '#ff3b0000'); gr.addColorStop(0.55, '#ff6b1acc'); gr.addColorStop(1, '#fff5b8');
          g.strokeStyle = gr; g.lineWidth = 14; g.lineCap = 'round'; g.beginPath(); g.moveTo(Math.max(hx + 16, dx - 85), hy); g.lineTo(dx, hy); g.stroke();
          g.fillStyle = '#fff5b8'; g.beginPath(); g.arc(dx, hy, 8, 0, 6.283); g.fill();
        }
        g.fillStyle = ov ? '#ffe566' : '#8fb0dc'; g.font = '700 12px Rajdhani, sans-serif'; g.textAlign = 'center';
        g.fillText(ov ? '🔥 RELEASE!' : fired ? '70 M/S SOLAR COMET' : 'CHARGE TO MAX...', w * 0.54, 24);
      } else if (k === 'curve') {
        // Pink force field + magenta banana curve bending into orange goal!
        g.strokeStyle = '#ff5ca8'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(w * 0.52, h * 0.34); g.lineTo(w * 0.52, h * 0.84); g.stroke();
        g.strokeStyle = '#ff8a1f'; g.lineWidth = 4; g.beginPath(); g.moveTo(w * 0.86, h * 0.32); g.lineTo(w * 0.86, h * 0.78); g.stroke();
        g.strokeStyle = 'rgba(255,92,244,0.5)'; g.lineWidth = 2.5; g.setLineDash([5, 5]);
        g.beginPath(); g.moveTo(w * 0.16, h * 0.62); g.quadraticCurveTo(w * 0.52, h * 0.06, w * 0.86, h * 0.56); g.stroke(); g.setLineDash([]);
        const inv = 1 - u, dx = inv * inv * w * 0.16 + 2 * inv * u * w * 0.52 + u * u * w * 0.86, dy = inv * inv * h * 0.62 + 2 * inv * u * h * 0.06 + u * u * h * 0.56;
        g.fillStyle = '#ff5cf4'; g.shadowColor = '#ff5cf4'; g.shadowBlur = 12; g.beginPath(); g.arc(dx, dy, 7.5, 0, 6.283); g.fill(); g.shadowBlur = 0;
        g.fillStyle = '#ff8df8'; g.font = '700 12px Rajdhani, sans-serif'; g.textAlign = 'center'; g.fillText('BEND AROUND SHIELDS', w * 0.5, 22);
      } else if (k === 'juke') {
        // Carrier hopping sideways as orange tackler overshoots & stumbles!
        const ox = w * (0.82 - u * 0.62), oy = h * 0.56;
        const hop = u > 0.28 && u < 0.72 ? Math.sin(((u - 0.28) / 0.44) * Math.PI) * 36 : 0;
        g.fillStyle = u > 0.48 ? '#ff5c5c' : '#ff8a1f'; g.beginPath(); g.arc(ox, oy, 11, 0, 6.283); g.fill();
        g.fillStyle = '#19e3ff'; g.shadowColor = '#19e3ff'; g.shadowBlur = 12; g.beginPath(); g.arc(w * 0.44, oy - hop, 11, 0, 6.283); g.fill(); g.shadowBlur = 0;
        if (u > 0.35 && u < 0.75) { g.fillStyle = '#ffd23f'; g.font = '700 12px Rajdhani, sans-serif'; g.textAlign = 'center'; g.fillText('⚡ ANKLE BREAKER!', w * 0.5, 22); }
      } else if (k === 'lanes') {
        // Purple slingshot arrows + safe cyan goalie crease
        g.fillStyle = 'rgba(154,123,255,0.16)'; g.fillRect(w * 0.12, h * 0.34, w * 0.46, h * 0.32);
        g.strokeStyle = '#b688ff'; g.lineWidth = 2.5;
        for (let i = 0; i < 3; i++) { const ax = w * 0.2 + i * 38 + ((t * 40) % 38); g.beginPath(); g.moveTo(ax - 7, h * 0.44); g.lineTo(ax + 5, h * 0.5); g.lineTo(ax - 7, h * 0.56); g.stroke(); }
        g.strokeStyle = '#19e3ff'; g.lineWidth = 2; g.setLineDash([5, 5]); g.beginPath(); g.arc(w * 0.84, h * 0.5, 36, Math.PI * 0.5, Math.PI * 1.5); g.stroke(); g.setLineDash([]);
        const hx = w * (0.14 + u * 0.42); g.fillStyle = '#b688ff'; g.beginPath(); g.arc(hx, h * 0.5, 9, 0, 6.283); g.fill();
        g.fillStyle = '#19e3ff'; g.beginPath(); g.arc(w * 0.78, h * 0.5, 10, 0, 6.283); g.fill();
        g.fillStyle = '#c8a8ff'; g.font = '700 11px Rajdhani, sans-serif'; g.textAlign = 'center'; g.fillText('TURBO +3.8 M/S', w * 0.35, 24);
        g.fillStyle = '#19e3ff'; g.fillText('SAFE CREASE', w * 0.78, 24);
      }
    }
  }
  const kitOf = (id) => S.kits[id] || 0;
  // the outfit row under the big hero: only the outfits this hero really has, one chip each
  const skinChips = () => {
    const h = hero(S.hero), row = $('.skins'), n = h.skins || 1; row.hidden = n < 2; row.dataset.for = h.id;
    row.innerHTML = Array.from({ length: n }, (_, k) => `<button data-kit="${k}"><img class="chip sk" alt=""><span>${skinLabel(h, k)}</span></button>`).join('');
    $$('button', row).forEach((b) => { const k = Number(b.dataset.kit); b.classList.toggle('on', k === kitOf(h.id)); portrait(h.id, k, true).then((u) => { if (u && row.dataset.for === h.id && k === Number(b.dataset.kit)) $('.chip', b).src = u; }); });
  };
  const COS = { trail: { title: 'DIVE TRAIL', list: TRAILS }, stunfx: { title: 'STUN FX', list: STUNS } };
  // picking a dive trail or stun FX runs a REAL 1v1 tackle live on the 3D Tron arena inside the left viewport!
  const previewCharm = () => {
    const i = POOL.findIndex((h) => h.id === S.hero), rival = POOL[(i + 5) % POOL.length].id, tr = TRAILS.find((x) => x.id === S.trail) || TRAILS[0], sf = STUNS.find((x) => x.id === S.stunfx) || STUNS[0];
    root.classList.add('pv');
    $('.fe-prev .tag i').textContent = `${tr.name} trail · ${sf.name} stun`;
    flow.startPreview?.({ hero: S.hero, kit: kitOf(S.hero), rival, trail: S.trail, stunfx: S.stunfx, onEnd() { root.classList.remove('pv'); } });
  };
  // Labeled visual cosmetic pills (color swatch/icon + readable name + lock state — much clearer than unlabeled dots!)
  const cosRows = () => {
    for (const row of $$('.cos')) {
      const k = row.dataset.k, C = COS[k], cur = S[k], on = C.list.find((x) => x.id === cur) || C.list[0];
      row.innerHTML = `<b>${C.title}</b><div class="cos-pills">` + C.list.map((x) => {
        const ok = isUnlocked(k, x.id), hint = ok ? `Preview ${x.name}` : `LOCKED — ${unlockHint(k, x.id)}`;
        return `<button data-cos="${x.id}" title="${hint}" class="${x.id === on.id ? 'on' : ''}${ok ? '' : ' locked'}"><i style="${x.sw ? `background:${x.sw}` : ''}">${ok ? (x.ico || '') : '🔒'}</i><span>${x.name}</span></button>`;
      }).join('') + '</div>';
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
      <div class="cs-k"><span>FAV COURT</span><b>${favMap}</b></div>
      <div class="cs-k"><span>MAIN HERO</span><b>${String(favHero).toUpperCase()}</b></div>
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
      ? s.history.map((h) => `<div class="rh ${h.won ? 'w' : 'l'}"><b>${h.won ? 'WIN' : 'LOSS'}</b><strong>${h.scoreA}–${h.scoreB}</strong><span>${h.map} · ${h.lvl}</span><em>${h.passes ? h.passes + 'P ' : ''}${h.stuns ? h.stuns + 'S ' : ''}${h.fastest ? h.fastest + ' m/s ' : ''}${h.longest ? h.longest + 'm' : ''}</em></div>`).join('')
      : '<div class="rh empty">Finish a Solo or Online match to start building your Match History &amp; Battle Pass XP!</div>';
    setRecTab(recTab);
  };
  const refresh = () => {
    const h = hero(S.hero);
    $$('.hn').forEach((e) => { e.textContent = h.name.toUpperCase(); });
    $$('.seg').forEach((sg) => { const k = sg.dataset.k; $$('button', sg).forEach((b) => b.classList.toggle('on', String(S[k]) === b.dataset.v)); });
    $$('.skins button').forEach((b) => b.classList.toggle('on', Number(b.dataset.kit) === kitOf(S.hero)));
    $('.tip.sk').textContent = LEVELS.find((l) => l.id === S.skill).tip;
    $('.tip.mp').textContent = flow.maps.find((m) => m.id === S.map).tip;
    const cfgSum = $('.ol-cfgsum');
    if (cfgSum) { const lv = LEVELS.find((l) => l.id === S.skill), mp = flow.maps.find((m) => m.id === S.map); cfgSum.textContent = `${mp ? mp.name : 'CLASSIC'} · FIRST TO ${S.target} · ${lv ? lv.name : 'PRO'} BOTS ✎`; }
    drawMapPreview(S.map);
    for (const im of $$('.chip:not(.sk)')) portrait(S.hero, kitOf(S.hero), true).then((u) => { if (u) im.src = u; });
    $$('.grid .tile').forEach((t) => t.classList.toggle('on', t.dataset.id === S.hero));
  };

  // ---------------------------------------------------------------- locker grid: every hero in one view, sized to fit (it scrolls up and down only if a small screen cannot fit them)
  const grid = $('.grid');
  grid.innerHTML = POOL.map((h) => `<button class="tile" data-id="${h.id}" title="${h.name}"><div class="ph"><img alt=""></div><span>${h.name}</span></button>`).join('');
  const filled = new Map(); // tile -> the outfit its portrait shows (each hero keeps its own pick)
  const fillTiles = () => { for (const t of $$('.tile', grid)) { const id = t.dataset.id, kit = kitOf(id); if (filled.get(id) === kit) continue; filled.set(id, kit); portrait(id, kit).then((u) => { if (u && kitOf(id) === kit) { const im = $('img', t); im.src = u; im.classList.add('in'); } }); } };
  function layoutGrid() {
    const w = grid.clientWidth - 6; if (!w) return;
    const c = w < 440 ? 5 : 6, gap = 8, tw = Math.max(70, Math.floor((w - gap * (c - 1)) / c));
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
    if (t.dataset.rtab) { blip(0.35); setRecTab(t.dataset.rtab); return; }
    if (t.dataset.go) { blip(); if (t.dataset.go === 'locker') lockerFrom = screen; if (t.dataset.go === 'home' && !flow.MENU) flow.goHome(); show(t.dataset.go); return; }
    if (t.classList.contains('tile')) { S.hero = t.dataset.id; save(); refresh(); skinChips(); blip(0.35); stopCharm(); stage.show(S.hero, kitOf(S.hero)); return; }
    if (t.dataset.cos) { const row = t.closest('.cos'), k = row.dataset.k; if (!isUnlocked(k, t.dataset.cos)) { blip(0.12); return; } S[k] = t.dataset.cos; save(); cosRows(); blip(0.35); previewCharm(); return; }
    if (t.dataset.kit) { const k = Number(t.dataset.kit); if (k) S.kits[S.hero] = k; else delete S.kits[S.hero]; save(); refresh(); fillTiles(); blip(0.35); stopCharm(); stage.show(S.hero, k); return; }
    const sg = t.closest('.seg');
    if (sg) { const k = sg.dataset.k; S[k] = k === 'map' ? t.dataset.v : Number(t.dataset.v); save(); refresh(); blip(0.35); return; }
    const a = t.dataset.act; blip();
    if (OL?.act(a)) return;
    if (a === 'settings') flow.openSettings?.();
    else if (a === 'minigames') MG.open();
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
      const tm = a.who?.team || 'A';
      return `<div class="faw ${a.cls} t${tm}"><img class="faw-img" data-h="${hId}" data-k="${hKit}" alt=""><div class="faw-info"><span class="faw-tag">${a.tag}</span><b class="faw-nm">${a.who?.name || 'STAR'}</b><small class="faw-st">${a.stat}</small></div></div>`;
    }).join('');
    $$('.faw-img', awEl).forEach((im) => portrait(im.dataset.h, Number(im.dataset.k), true).then((u) => { if (u) im.src = u; }));

    // 2) Visual Scoring Momentum Timeline
    const goals = mt.goals || [], tlWrap = $('.fin-tl-wrap'), tlEl = $('.fin-tl');
    tlWrap.hidden = !goals.length;
    if (goals.length) {
      const maxT = Math.max(10, goals[goals.length - 1].t || 60);
      tlEl.innerHTML = '<div class="ftl-line"></div>' + goals.map((gl, idx) => {
        const pct = Math.max(4, Math.min(96, Math.round((gl.t / maxT) * 100)));
        return `<span class="ftl-dot t${gl.team}" style="left:${pct}%" title="${gl.scorer} · +${gl.pts}${gl.ov ? ' SOLAR' : gl.far ? ' 3PT' : ''}"><b>${gl.ov ? '🔥' : '+' + gl.pts}</b></span>`;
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
    onClose: () => { if (screen === 'records') fillRecords(); },
    getPlayerName: () => localStorage.getItem('ll-name') || 'PLAYER',
    setPlayerName: (nm) => { try { localStorage.setItem('ll-name', nm); } catch { /* ignore */ } },
  });
  window.__openMiniGames = (id) => MG.open(id || null);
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
