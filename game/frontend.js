// The front end: home, match setup, hero locker, how to play and the end-of-match screen. It sits on top of the live 3D arena, which keeps playing behind the home screen.
import { HEROES, HERO_ALIASES, HERO_PACKS, SPECIAL_SKINS } from '../shared/kkroster.js';
import { createStage, createHover, createPeek, portrait, charmPortrait, releasePortraits } from './heroview.js';
import { TRAILS, STUNS, CHARMS, trailOk, stunOk, charmOk } from './cosmetics.js';
import { onlineMarkup, mountOnline } from './online.js';
import { BADGES, PASS_TIERS, TITLES, MAX_TIER, passProgress, loadRecords, setFreePlay, setServerUnlocks, hasFreePlay, setAdminRole, isUnlocked, isHeroUnlocked, isSkinUnlocked, heroUnlockHint, heroUnlockShort, skinUnlockHint, unlockHint, unlockShort, getNewHeroes, markHeroSeen, recordMatch, hydrateRecords, onRecordsChange, onUnlockCelebration } from './records.js';
import { mountMiniGames } from './minigames.js';
import { mountGamepadNav } from './gamepad-nav.js';
import { createAccountController } from './account.js';

const KEY = 'll-fe1';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const byName = (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true });
// Hero Locker order: the featured Friends Crew squad first, then EVERY other hero (VDL customs + KayKit) strictly A–Z.
const FRIENDS = HEROES.filter((h) => h.pack === 'Friends Crew').sort(byName);
const REST = HEROES.filter((h) => h.pack !== 'Friends Crew').sort(byName);
const POOL = [...FRIENDS, ...REST];
// Battle Pass alt-skin showcase: 3 iconic KayKit heroes per skin set, guaranteed to own >= 4 outfits so every portrait is valid.
const SKIN_FAN = (() => {
  const ok = HEROES.filter((h) => !h.custom && (h.skins || 1) >= 4);
  const pref = { 1: ['knight', 'mage', 'barbarian'], 2: ['ranger', 'rogue', 'druid'], 3: ['ninja', 'magicalgirl', 'engineer'] };
  const out = {};
  for (const k of [1, 2, 3]) {
    const pick = pref[k].map((id) => ok.find((h) => h.id === id)).filter(Boolean);
    for (const h of ok) { if (pick.length >= 3) break; if (!pick.includes(h)) pick.push(h); }
    out[k] = pick.slice(0, 3).map((h) => h.id);
  }
  return out;
})();
const DEF = { hero: 'protagonist-a', kits: {}, skill: 0, target: 10, matchMode: 'score', timeSec: 180, teamSize: 4, map: 'classic', trail: 'team', stunfx: 'stars', charm: 'arrow', title: 'rookie' };
// Legacy saves may still point at a retired standalone hero id (e.g. '4gtn-forgotten'): fold it into its parent hero + outfit.
const migrateHero = (id, kits) => {
  const al = HERO_ALIASES[id];
  if (!al) return id;
  const [hid, k] = al;
  if (kits && typeof kits === 'object' && k > 0) kits[hid] = k;
  return hid;
};
// Bot difficulty tiers (ids are the sim's skillUp values). Saves from the retired 1.0 tier fold into LEGEND.
const LEVELS = [
  { id: -0.35, name: 'CHILL', tone: 'chill', bars: 1, tag: 'Relaxed warm-up', tip: 'Relaxed bots. Learn the moves.' },
  { id: 0, name: 'PRO', tone: 'pro', bars: 2, tag: 'Balanced team play', tip: 'A fair fight.' },
  { id: 0.5, name: 'LEGEND', tone: 'legend', bars: 3, tag: 'Fast bank shots', tip: 'Sharp passing, fast lanes and bank-shot finishes.' },
  { id: 2, name: 'GOD', tone: 'god', bars: 4, tag: 'Hive-mind elite AI', tip: 'Hive-mind squad. Zero hesitation, surgical chain shots.' },
];
const fixSkill = (v) => { const n = Number(v); if (n === 1) return 0.5; return LEVELS.some((l) => l.id === n) ? n : null; };
const TARGETS = [5, 10, 15, 20];
const TIMES = [120, 180, 300, 480];
const SIZES = [1, 2, 3, 4];
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
// one source of truth for the match-setup controls, shared by Play Arena (offline) and the Online Lobby host panel
const sizeSeg = () => `<div class="seg sz" data-k="teamSize">${SIZES.map((n) => `<button data-v="${n}">${n}v${n}</button>`).join('')}</div>`;
const diffSeg = (cls = '') => `<div class="seg diff${cls}" data-k="skill">${LEVELS.map((l) => `<button class="df df-${l.tone}" data-v="${l.id}" title="${l.tip}"><span class="df-top"><b>${l.name}</b><i class="df-bars">${[1, 2, 3, 4].map((i) => `<em${i <= l.bars ? ' class="lit"' : ''}></em>`).join('')}</i></span><small>${l.tag}</small></button>`).join('')}</div>`;
const fmtBox = () => `<div class="fmt-box" data-mm="score">
  <div class="seg fmt" data-k="matchMode"><button data-v="score">🏆 SCORE</button><button data-v="time">⏱️ TIMED</button></div>
  <div class="seg fv fv-score" data-k="target">${TARGETS.map((n) => `<button data-v="${n}">${n} PTS</button>`).join('')}</div>
  <div class="seg fv fv-time" data-k="timeSec">${TIMES.map((n) => `<button data-v="${n}">${n / 60} MIN</button>`).join('')}</div>
  <div class="fmt-note"><span class="fn-score">First squad to the target wins</span><span class="fn-time">Sudden-Death OT if tied</span></div>
</div>`;
const fmtLabel = (c) => (c.matchMode === 'time' ? `${mmss(Number(c.timeSec) || 180)} TIMED` : `${Number(c.target) || 10} PTS`);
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
  sfxOn: '<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>',
  sfxOff: '<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="m23 9-6 6M17 9l6 6"/></svg>',
  musOn: '<svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
  musOff: '<svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/><path d="M2 2l20 20"/></svg>',
  trophy: '<svg viewBox="0 0 24 24"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>',
  pass: '<svg class="bp-ico-svg" viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="bpGrad" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#ffd23f"/><stop offset="48%" stop-color="#ff4fd8"/><stop offset="100%" stop-color="#19e3ff"/></linearGradient><linearGradient id="bpStar" x1="12" y1="5" x2="12" y2="18" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#fff6b8"/><stop offset="100%" stop-color="#ffd23f"/></linearGradient></defs><path d="M12 2.2 20.2 5.6v5.7c0 5.1-3.5 9.3-8.2 10.6-4.7-1.3-8.2-5.5-8.2-10.6V5.6L12 2.2Z" fill="url(#bpGrad)" fill-opacity=".26" stroke="url(#bpGrad)" stroke-width="1.9" stroke-linejoin="round"/><path d="m12 6.4 1.48 3 3.32.48-2.4 2.34.56 3.3L12 13.96l-2.96 1.56.56-3.3-2.4-2.34 3.32-.48L12 6.4Z" fill="url(#bpStar)" stroke="#fff7cc" stroke-width=".6" stroke-linejoin="round"/></svg>',
  arcade: '<svg viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="12" rx="3"/><path d="M8 14h4M10 12v4M15.5 13h.01M17.5 15h.01M12 8V4"/><circle cx="12" cy="3.5" r="1.5"/></svg>',
};

const load = (maps = []) => { try { const s = { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; s.kits = s.kits && typeof s.kits === 'object' ? { ...s.kits } : {}; s.hero = migrateHero(s.hero, s.kits); if (!POOL.some((h) => h.id === s.hero)) s.hero = DEF.hero; if (typeof s.title !== 'string' || !TITLES.some((t) => t.id === s.title)) s.title = DEF.title; s.skill = fixSkill(s.skill) ?? 0; if (!TARGETS.includes(s.target)) s.target = 10; if (s.matchMode !== 'time') s.matchMode = 'score'; if (!TIMES.includes(s.timeSec)) s.timeSec = 180; if (!SIZES.includes(s.teamSize)) s.teamSize = 4; if (!maps.some((m) => m.id === s.map)) s.map = 'classic'; delete s.dance; delete s.aura; if (!trailOk(s.trail)) s.trail = 'team'; if (!stunOk(s.stunfx)) s.stunfx = 'stars'; if (!charmOk(s.charm)) s.charm = 'arrow'; const kits = {}; for (const h of POOL) { const k = Number(s.kits?.[h.id]); if (k > 0 && k < (h.skins || 1)) kits[h.id] = k; } s.kits = kits; delete s.kit; return s; } catch { return { ...DEF }; } };
const hero = (id) => HEROES.find((h) => h.id === id);
const skinLabel = (h, k) => h.skinNames?.[k] || (k ? 'ALT ' + k : 'ORIGINAL');
const titleOf = (id) => TITLES.find((t) => t.id === id);
// 'TIER 3' -> 'BATTLE PASS TIER 3'; achievement names pass through unchanged
const passShort = (s) => (/^TIER\b/.test(s || '') ? `BATTLE PASS ${s}` : s || 'LOCKED');

// The training lab dock: 1-click drill presets, instant disc summon, 3x2 court picker, active bot chips & collapsible custom bot builder.
const ROLES = [['goalie', 'GOALIE'], ['presser', 'PRESSER'], ['shadow', 'SHADOW']], BLVL = [['rookie', 'ROOKIE'], ['regular', 'REGULAR'], ['pro', 'PRO'], ['legend', 'LEGEND'], ['god', 'GOD']];
const ROLE_TIP = { goalie: 'Guards goal & saves shots', presser: 'Chases & tries to steal', shadow: 'Blocks lanes, lunges close' };
const LAB_ICON = '<svg viewBox="0 0 24 24"><path d="M9 3h6"/><path d="M10 3v5.4L4.6 18.2A2 2 0 0 0 6.3 21h11.4a2 2 0 0 0 1.7-2.8L14 8.4V3"/><path d="M8.5 14h7"/></svg>';
function mountTrainPanel(flow, host, blip) {
  const fab = document.createElement('button');
  fab.className = 'fe-tr-fab';
  fab.type = 'button';
  fab.hidden = true;
  fab.title = 'Training Lab Controls';
  fab.setAttribute('aria-label', 'Training Lab Controls');
  fab.setAttribute('aria-expanded', 'false');
  fab.innerHTML = LAB_ICON;
  const el = document.createElement('aside'); el.className = 'fe-tr'; el.hidden = true;
  el.innerHTML = `
    <div class="th">
      <h3>TRAINING LAB</h3>
      <div class="th-acts">
        <button class="tc quit-top" data-a="leave" title="Exit Training">EXIT</button>
        <button class="tc" data-a="fold" title="Minimize to Lab icon">–</button>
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
      <div class="tl">✨ TRICKS LAB (DEV)</div>
      <div class="tr-tricks">
        <button class="tk" data-trk="spinAir"><b>1</b> AIR SPIN</button>
        <button class="tk" data-trk="flip"><b>2</b> COIN FLIP</button>
        <button class="tk" data-trk="boomerang"><b>3</b> BOOMERANG</button>
        <button class="tk" data-trk="waistOrbit"><b>4</b> WAIST ORBIT</button>
        <button class="tk" data-trk="bootStall"><b>5</b> BOOT KICK</button>
        <button class="tk fire" data-a="solar"><b>F</b> 🔥 SOLAR AT ME</button>
      </div>
      <div class="tr-cheat">R-Click / E / B: <b>Fake-Pump</b> (charging) · <b>Drop-Pass</b> (carrying) · <b>Perfect-Catch</b> (fiery shot in box)</div>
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
  host.append(fab, el);
  const $ = (s) => el.querySelector(s), pick = { role: 'presser', lvl: 'pro', team: 'B' }, nm = (list, v) => (list.find((x) => x[0] === v) || [v, v])[1], cyc = (list, v) => list[(list.findIndex((x) => x[0] === v) + 1) % list.length][0];
  let sig = '', noteT = 0, addOpen = false, panelOpen = false, wasOn = false;
  const setPanelOpen = (yes) => {
    panelOpen = !!yes;
    const on = !!flow.TRAIN && !flow.MENU;
    el.hidden = !(on && panelOpen);
    fab.classList.toggle('open', on && panelOpen);
    fab.setAttribute('aria-expanded', String(on && panelOpen));
  };
  fab.addEventListener('click', () => {
    fab.blur(); document.getElementById('game')?.focus?.(); blip(0.35);
    setPanelOpen(!panelOpen);
    if (panelOpen) { sig = ''; draw(); }
  });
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
    if (b.dataset.trk) { flow.train.trick(b.dataset.trk); return; }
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
    else if (a === 'solar') flow.train.fireSolar();
    else if (a === 'clear') { flow.train.clear(); sig = ''; draw(); }
    else if (a === 'addtog') { addOpen = !addOpen; sig = ''; draw(); }
    else if (a === 'add') { if (!flow.train.add({ ...pick })) note(pick.role === 'goalie' ? 'That side already has a goalie.' : 'That side is full.'); sig = ''; draw(); }
    else if (a === 'leave') { setPanelOpen(false); flow.goHome(); }
    else if (a === 'fold') { setPanelOpen(false); }
  });
  el.addEventListener('keydown', (e) => e.stopPropagation());
  setInterval(() => {
    const on = !!flow.TRAIN && !flow.MENU;
    if (on !== wasOn) {
      wasOn = on;
      panelOpen = false; // always enter Training Lab clean & unobstructed, minimized to the faded Lab icon next to Settings
      fab.hidden = !on;
      setPanelOpen(false);
      sig = '';
    }
    if (on && panelOpen) draw();
  }, 200);
}
export function mountFrontEnd(flow, host, opts = {}) {
  const deferPeek = !!opts.deferPeek;
  let peekAllowed = !deferPeek;
  if (!document.querySelector('link[data-fe]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./frontend.css', import.meta.url).href; l.dataset.fe = '1'; document.head.appendChild(l); }
  let S = load(flow.maps);
  // Hero Locker preview state: a LOCKED hero (lkView) or a locked outfit (lkPvKit) can be admired on the 3D stage but never equipped into S.
  let lkView = null, lkPvKit = null;
  const viewId = () => lkView || S.hero;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage may be blocked */ } flow.account?.syncProfile?.(); };
  const blip = (v = 0.55) => { try { const a = flow.audio; if (a?.ready) a.play('ui_click', 0, 0, v); } catch { /* audio is optional */ } };
  const confirmSfx = () => { try { const a = flow.audio; if (a?.ready) a.play('ui_confirm', 0, 0, 1); } catch { /* audio is optional */ } };

  const root = document.createElement('div'); root.className = 'fe'; root.dataset.s = 'home';
  root.innerHTML = `
    <div class="fe-fade"></div><div class="fe-vig"></div><div class="fe-scrim"></div>
    <canvas class="fe-hero"></canvas>
    <div class="fe-livebar" hidden><div class="fe-live"><i></i><span>LIVE</span><b class="la">0</b><em>–</em><b class="lb">0</b></div><div class="fe-vol" data-k="sfx"><button class="fe-wbtn" data-act="wsfx" aria-pressed="false" aria-label="Toggle sound effects" title="Sound effects">${ICON.sfxOff}</button><div class="fe-vpop"><input class="fe-vr" type="range" min="0" max="100" step="1" value="75" data-vol="sfx" aria-label="Sound effects volume"><span class="fe-vpct">75</span></div></div><div class="fe-vol" data-k="mus"><button class="fe-wbtn" data-act="wmus" aria-pressed="true" aria-label="Toggle music" title="Music">${ICON.musOn}</button><div class="fe-vpop"><input class="fe-vr" type="range" min="0" max="100" step="1" value="75" data-vol="mus" aria-label="Music volume"><span class="fe-vpct">75</span></div></div><button class="fe-watch" data-act="watch" aria-pressed="false" aria-label="Watch live match" title="Hide menu and watch live match">${ICON.eye}</button></div>

    <section class="scr home" data-n="home">
      <div class="logo">
        <img class="wm" src="/assets/brand/vyro-disc-league.svg" width="586" height="166" alt="Vyro Disc League">
        <div class="sub"><canvas class="sub-disc-cv" width="128" height="44" aria-hidden="true"></canvas>STEAL THE SUN.</div>
      </div>
      <div class="home-util">
        <button class="hu-btn" data-go="how">${ICON.book}<span>HOW TO PLAY</span></button>
      </div>
      <div class="menu">
        <button class="b big hero-play" data-go="setup">
          <span class="hp-ico">${ICON.play}</span>
          <span class="b-txt"><b>PLAY</b><small>OFFLINE VS BOTS · ONLINE</small></span>
          <em class="ol-dot" hidden>● 0 OPEN</em>
        </button>
        <div class="m-feat">
          <button class="b feat mg" data-act="minigames">${ICON.arcade}<span class="b-txt"><b>SKILL ARCADE</b><small>5 SKILL MINI-GAMES</small></span><em class="mg-dot" hidden>● 0</em></button>
          <button class="b feat" data-act="train">${ICON.target}<span class="b-txt"><b>TRAINING</b><small>FREE PRACTICE</small></span></button>
        </div>
        <div class="m-sub">
          <button class="b sub-b" data-go="locker">${ICON.locker}<span>HERO LOCKER</span></button>
          <button class="b sub-b bp-nav" data-go="pass">${ICON.pass}<span>BATTLE PASS</span></button>
          <button class="b sub-b" data-go="records">${ICON.trophy}<span>RECORDS</span></button>
        </div>
        <button class="peek" data-go="locker" tabindex="-1" title="Change hero" aria-label="Change hero"><canvas></canvas><span class="peek-tag" hidden><i class="peek-title"></i></span></button>
      </div>
    </section>

    <section class="scr setup" data-n="setup" data-pm="solo">
      <div class="card pa">
        <header class="pm-head">
          <h2>PLAY ARENA</h2>
          <div class="pm-tabs" role="tablist" aria-label="Play mode">
            <button class="pm-tab on" data-pm="solo" role="tab" aria-selected="true">${ICON.play}<span class="pm-tx"><b>OFFLINE</b><small>SOLO VS BOTS</small></span></button>
            <button class="pm-tab" data-pm="online" role="tab" aria-selected="false">${ICON.globe}<span class="pm-tx"><b>ONLINE</b><small class="pm-sub">WEB · LAN</small></span><em class="pm-dot" hidden>0</em></button>
          </div>
        </header>

        <div class="pa-grid">
          <div class="pa-left">
            <div class="pm-pane" data-pane="solo">
              <div class="lab">PLAYERS <small>SQUAD SIZE</small></div>
              ${sizeSeg()}
              <div class="lab">BOT DIFFICULTY</div>
              ${diffSeg()}
              <div class="lab">MATCH FORMAT</div>
              ${fmtBox()}
              <div class="acts"><button class="b sm" data-go="home">${ICON.back}<span>BACK</span></button><button class="b sm" data-go="locker">${ICON.locker}<span>HERO LOCKER</span></button><button class="b big" data-act="kick"><span>KICK OFF</span></button></div>
            </div>

            <div class="pm-pane ol-pane" data-pane="online" hidden>
              <div class="ol-guest" hidden><span class="og-ico" aria-hidden="true">🔒</span><span class="og-tx">Playing as <b>Guest</b> — you can join games, or sign in with a Passkey to host your own.</span><button class="b sm og-btn" data-ol="signin"><span>SIGN IN</span></button></div>
              <div class="ol-bar">
                <button class="b big ol-host" data-ol="host"><span>+ HOST GAME</span></button>
                <div class="ol-join pa-codejoin"><small>JOIN BY CODE</small><input class="in code" maxlength="4" placeholder="XXXX" autocomplete="off" spellcheck="false" autocapitalize="characters" aria-label="Room code"><button class="b" data-ol="join" disabled title="Type the 4-letter room code first"><span>JOIN</span></button></div>
                <div class="ol-net"><span class="ping-pill live full q-none" title="Live round-trip time to the game server"><i class="sig"><b></b><b></b><b></b><b></b></i><span class="pp-tx">— ms</span></span><button class="ol-ref" data-ol="refresh" title="Refresh games" aria-label="Refresh games">⟳</button></div>
              </div>
              <div class="ol-sub"><label class="ol-me pa-namebar"><small>PLAYING AS</small><input class="in nm" maxlength="14" placeholder="PLAYER" autocomplete="off" spellcheck="false" aria-label="Your name"></label><div class="olmsg" role="status"></div></div>
              <div class="ol-list">
                <div class="ol-th"><span>ROOM</span><span>HOST</span><span>COURT &amp; MODE</span><span>PLAYERS</span><span>STATE</span><span>PING</span></div>
                <div class="rooms"></div>
              </div>
              <div class="acts"><button class="b sm" data-go="home">${ICON.back}<span>BACK</span></button><button class="b sm" data-go="locker">${ICON.locker}<span>HERO LOCKER</span></button></div>
              <div class="ol-pass" hidden role="dialog" aria-modal="true" aria-label="Enter room code">
                <div class="op-box">
                  <b class="op-t">🔒 ENTER ROOM CODE</b>
                  <small class="op-room"></small>
                  <input class="in op-in" maxlength="4" placeholder="XXXX" autocomplete="off" spellcheck="false" autocapitalize="characters" aria-label="4-letter room code">
                  <div class="op-err" role="alert"></div>
                  <div class="op-acts"><button class="b sm" data-ol="passno"><span>CANCEL</span></button><button class="b big" data-ol="passok" disabled><span>JOIN ROOM</span></button></div>
                </div>
              </div>
            </div>
          </div>

          <aside class="pa-right court-card">
            <div class="smd-head"><span class="smd-eyebrow">SELECTED COURT</span><b class="smd-nm">CLASSIC</b></div>
            <div class="court-stage"><canvas class="map-ov" width="460" height="216"></canvas></div>
            <div class="court-traits">
              <span class="trait" data-t="goal"><small>GOAL</small><b>STD</b></span>
              <span class="trait" data-t="tunnels"><small>TUNNELS</small><b>ON</b></span>
              <span class="trait" data-t="shield"><small>SHIELD</small><b>STD</b></span>
            </div>
            <div class="tip mp"></div>
            <div class="seg" data-k="map">${flow.maps.map((m) => `<button data-v="${m.id}">${m.name}</button>`).join('')}</div>
          </aside>
        </div>
      </div>
    </section>

    <section class="scr locker" data-n="locker">
      <div class="lk-load" hidden>
        <div class="lk-load-box">
          <div class="lk-disc" aria-hidden="true"><i></i></div>
          <b class="lk-load-t">PREPARING HERO LOCKER</b>
          <div class="lk-load-bar"><i></i></div>
          <small class="lk-load-sub">Loading 3D hero &amp; roster…</small>
        </div>
      </div>
      <div class="lk-left"><div class="nm lk-nm"></div><span class="lk-title" hidden></span><div class="hint">Drag to spin · Click to cheer</div></div>
      <div class="lk-bot"><div class="lk-unlock" role="status" hidden></div><div class="skins"></div></div>
      <div class="card">
        <div class="lk-head">
          <h2>HERO LOCKER</h2>
          <div class="lk-tabs" role="tablist">
            <button class="lktab on" data-lktab="heroes" role="tab">HEROES</button>
            <button class="lktab" data-lktab="trail" role="tab">DIVE TRAILS</button>
            <button class="lktab" data-lktab="stunfx" role="tab">STUN FX</button>
            <button class="lktab" data-lktab="charm" role="tab">DISC CHARM</button>
            <button class="lktab" data-lktab="titles" role="tab">TITLES</button>
          </div>
        </div>
        <div class="lk-pane" data-lkp="heroes"><div class="grid"></div></div>
        <div class="lk-pane" data-lkp="trail" hidden><div class="fx-grid" data-k="trail"></div></div>
        <div class="lk-pane" data-lkp="stunfx" hidden><div class="fx-grid" data-k="stunfx"></div></div>
        <div class="lk-pane" data-lkp="charm" hidden><div class="fx-grid" data-k="charm"></div></div>
        <div class="lk-pane" data-lkp="titles" hidden><div class="title-grid"></div></div>
        <div class="acts"><button class="b big" data-act="done"><span>DONE</span></button></div>
      </div>
    </section>

    ${onlineMarkup({ maps: flow.maps, back: ICON.back, locker: ICON.locker, sizeSeg, diffSeg: () => diffSeg(' compact'), fmtBox })}

    <section class="scr how" data-n="how">
      <div class="card how-card">
        <div class="how-head">
          <div class="how-top">
            <h2>HOW TO PLAY</h2>
            <div class="how-mode">
              <div class="how-tabs" role="tablist" aria-label="Control scheme">
                <button class="hwtab on" data-hwm="kbm" role="tab">KEYBOARD &amp; MOUSE</button>
                <button class="hwtab" data-hwm="pad" role="tab">CONTROLLER<i class="hw-dot" hidden></i></button>
              </div>
              <button class="hw-swap" data-act="gpswap" hidden title="Swap left and right sticks &amp; triggers">⇄ SWAP HANDS</button>
            </div>
          </div>
          <div class="how-krow"><span><kbd>WASD</kbd> RUN</span><span><kbd>MOUSE</kbd> AIM</span><span><kbd>CLICK</kbd> THROW</span><span><kbd>SPACE</kbd> DIVE / SIDESTEP</span></div>
        </div>
        <div class="how-grid">
          <div class="hw-card" tabindex="0" data-hwcard="charge"><canvas class="hw-cv" data-hw="charge" width="320" height="148"></canvas><div class="hw-foot"><b>🔥 OVERCHARGE THROW</b><span data-hwf="charge">HOLD CLICK · RELEASE IN FLAME ZONE</span></div></div>
          <div class="hw-card" tabindex="0" data-hwcard="curve"><canvas class="hw-cv" data-hw="curve" width="320" height="148"></canvas><div class="hw-foot"><b>🌀 CURVE &amp; CHAIN SHOT</b><span data-hwf="curve">SWEEP AIM WHILE CHARGING · CHAIN = FASTER</span></div></div>
          <div class="hw-card" tabindex="0" data-hwcard="juke"><canvas class="hw-cv" data-hw="juke" width="320" height="148"></canvas><div class="hw-foot"><b>⚡ DIVE TACKLE &amp; SIDESTEP</b><span data-hwf="juke">SPACE: DIVE EMPTY · WASD+SPACE: SIDESTEP</span></div></div>
          <div class="hw-card" tabindex="0" data-hwcard="lanes"><canvas class="hw-cv" data-hw="lanes" width="320" height="148"></canvas><div class="hw-foot"><b>🚀 SPEED LANE &amp; GOAL SHIELD</b><span>PURPLE ARROWS = BOOST · OWN ARC = NO RAMS</span></div></div>
        </div>
        <div class="acts"><button class="b sm" data-go="home">${ICON.back}<span>BACK</span></button><button class="b big" data-go="setup"><span>PLAY</span></button></div>
      </div>
    </section>

    <section class="scr pass" data-n="pass">
      <div class="card rec-card pass-card">
        <div class="rec-head">
          <div class="rec-hl">
            <h2>BATTLE PASS</h2>
            <div class="rec-xp"><span class="rx-tier">TIER 1</span><div class="rx-bar"><i></i></div><small class="rx-num">0 / 400 XP</small></div>
          </div>
          <div class="rec-hr">
          </div>
        </div>
        <div class="rec-pane" data-rp="pass">
          <div class="bp-sub">SEASON 1 PROGRESSION · EARN XP FROM MATCHES, GOALS, PASSES, STUNS &amp; ACHIEVEMENTS</div>
          <div class="bp-grid"></div>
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
              <button class="rtab on" data-rtab="career">📊 CAREER &amp; BADGES</button>
              <button class="rtab" data-rtab="history">📜 MATCH HISTORY</button>
            </div>
          </div>
        </div>
        <div class="rec-pane" data-rp="career">
          <div class="car-top">
            <div class="car-donut"></div>
            <div class="car-dna"></div>
            <div class="car-spot"></div>
          </div>
          <div class="lab">ACHIEVEMENTS (<b class="ach-cnt">0/${BADGES.length}</b>)</div>
          <div class="rec-badges"></div>
        </div>
        <div class="rec-pane" data-rp="history" hidden>
          <div class="rec-hist"></div>
        </div>
        <div class="acts"><button class="b sm" data-go="home">${ICON.back}<span>BACK</span></button><button class="b big" data-go="setup"><span>PLAY</span></button></div>
      </div>
    </section>

    <section class="scr final" data-n="final">
      <div class="fin fin-pro">
        <header class="fin-top">
          <div class="ft-res">
            <h1 class="res w">VICTORY</h1>
            <div class="cfgline"></div>
          </div>
          <div class="fin-crest"><i class="rail c"></i><span class="c">CYAN</span><b class="fa">0</b><i class="sep">:</i><b class="fb">0</b><span class="o">ORANGE</span><i class="rail o"></i></div>
          <div class="fin-prog">
            <span class="fp-xp">+0 XP</span>
            <span class="fp-tier">TIER <b class="fp-a">1</b> → <b class="fp-b">2</b></span>
            <div class="fp-bar"><i></i></div>
            <span class="fp-pr" hidden>★ <b>0</b> NEW PRs</span>
          </div>
        </header>

        <section class="fin-flow">
          <div class="ff-head">
            <span class="ff-lbl">MATCH FLOW <em class="ff-dur">0:00</em></span>
            <div class="ff-poss">
              <b class="c ff-pa">50%</b>
              <div class="ff-pbar"><i class="a"></i><i class="b"></i></div>
              <b class="o ff-pb">50%</b>
              <small>POSSESSION</small>
            </div>
            <div class="ff-chips">
              <span class="ffc" data-k="three"><small>3-PT</small><b><em class="c">0</em>–<em class="o">0</em></b></span>
              <span class="ffc" data-k="shot"><small>TOP SHOT</small><b><em class="c">0</em> vs <em class="o">0</em> m/s</b></span>
              <span class="ffc" data-k="long"><small>LONGEST</small><b><em class="c">0</em> vs <em class="o">0</em> m</b></span>
            </div>
          </div>
          <div class="ff-cv"><canvas class="ff-canvas"></canvas><div class="ff-tip" hidden></div></div>
        </section>

        <section class="fin-teams">
          <div class="fin-box tA"><div class="fb-hd"><b>CYAN SQUAD</b><i>PTS</i><i>AST</i><i>PAS</i><i>STL</i><i>SAV</i><i>BLK</i><i>JUK</i><i>STN</i></div><div class="fb-body"></div><div class="fb-tot"></div></div>
          <div class="fin-box tB"><div class="fb-hd"><b>ORANGE SQUAD</b><i>PTS</i><i>AST</i><i>PAS</i><i>STL</i><i>SAV</i><i>BLK</i><i>JUK</i><i>STN</i></div><div class="fb-body"></div><div class="fb-tot"></div></div>
        </section>

        <footer class="acts fin-acts">
          <button class="b big pri" data-act="again"><span>REMATCH</span></button>
          <button class="b" data-act="tolobby"><span>LOBBY</span></button>
          <button class="b sm" data-go="home">${ICON.back}<span class="fin-home">HOME</span></button>
          <div class="waitline">WAITING FOR THE HOST…</div>
        </footer>
      </div>
    </section>`;
  host.appendChild(root);
  const $ = (s, el = root) => el.querySelector(s), $$ = (s, el = root) => [...el.querySelectorAll(s)];
  const stage = createStage($('.fe-hero')), peek = createPeek($('.peek canvas'));
  const hover = createHover();
  // Crisp tactical blueprint preview of the selected court (used in Play Arena & Online Lobby)
  const drawMapPreview = (mapId, targetCv) => {
    const cv = targetCv || $('.setup .map-ov'), mg = flow.mapGeo, mp = flow.maps.find((m) => m.id === mapId) || flow.maps[0];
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
      for (const gt of mg.GATES) { drawPoly(gt.poly); g.strokeStyle = 'rgba(154,123,255,.55)'; g.lineWidth = 2; g.stroke(); }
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
    const bw = mp.barrW || 4.6;
    if (mp.barrMode !== 'none') for (const s of [-1, 1]) {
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
  const L = { A: $('.fe-live .la'), B: $('.fe-live .lb') }, watchBtn = $('.fe-watch'), wSfxBtn = $('[data-act="wsfx"]'), wMusBtn = $('[data-act="wmus"]');
  let watchMode = false, arcadeOpen = false;
  // Effects are quiet on the menus; they come on by themselves in a match, in the arcade and in Watch mode (unless the player chose otherwise)
  const autoSfx = () => { try { flow.audio?.setSfxAuto?.(screen === 'play' || watchMode || arcadeOpen); } catch { /* audio is optional */ } };
  const syncWatchAudio = () => {
    const a = flow.audio, st = a?.settings || { sfxOn: false, musOn: true, sfxVol: 0.2, musVol: 0.2 };
    const muted = Boolean(a?.muted);
    for (const [k, btn, on, vol, ic, nm] of [['sfx', wSfxBtn, !muted && st.sfxOn !== false, st.sfxVol, [ICON.sfxOn, ICON.sfxOff], 'sound effects'], ['mus', wMusBtn, !muted && st.musOn !== false, st.musVol, [ICON.musOn, ICON.musOff], 'music']]) {
      const live = on && vol >= 0.01;
      const pending = k === 'mus' && live && a?.music.blocked;
      btn.innerHTML = pending ? ICON.play : live ? ic[0] : ic[1];
      btn.setAttribute('aria-pressed', live && !pending ? 'true' : 'false');
      btn.classList.toggle('off', !live);
      btn.title = pending ? 'Play music' : live ? `Mute ${nm}` : `Turn on ${nm}`;
      btn.setAttribute('aria-label', btn.title);
      const v = Math.round((vol ?? 0.75) * 100), rg = $(`[data-vol="${k}"]`);
      if (rg && Number(rg.value) !== v) rg.value = v;
      if (rg) { rg.style.setProperty('--p', v + '%'); rg.closest('.fe-vol').classList.toggle('off', !live); const p = rg.nextElementSibling; if (p) p.textContent = v; }
    }
  };
  window.addEventListener('ll-audio', syncWatchAudio);
  const setWatch = (on) => {
    watchMode = !!on && screen === 'home';
    root.classList.toggle('watch', watchMode);
    flow.setWatching?.(watchMode);
    if (watchMode) { flow.wake?.(); peek.stop(); }
    autoSfx();
    if (!watchMode && screen === 'home') { peek.start(); peek.show(S.hero, kitOf(S.hero)); }
    syncWatchAudio();
    watchBtn.setAttribute('aria-pressed', watchMode ? 'true' : 'false');
    watchBtn.innerHTML = watchMode ? ICON.eyeOff : ICON.eye;
    watchBtn.setAttribute('aria-label', watchMode ? 'Show menu' : 'Watch live match');
    watchBtn.title = watchMode ? 'Show menu' : 'Hide menu and watch live match';
  };
  // ---------------------------------------------------------------- state -> screen
  let screen = '', finT = 0, lockerFrom = 'home', OL = null, playMode = 'solo';
  const setPlayMode = (pm) => {
    playMode = pm === 'online' ? 'online' : 'solo';
    const sc = $('.setup'); if (!sc) return;
    sc.dataset.pm = playMode;
    $$('.pm-tab', sc).forEach((b) => { const on = b.dataset.pm === playMode; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    $$('.pm-pane', sc).forEach((p) => { p.hidden = p.dataset.pane !== playMode; });
    OL?.onMode?.(playMode);
  };
  const MENUS = ['home', 'setup', 'locker', 'pass', 'records', 'how', 'lobby'];
  const syncArenaPause = () => {
    const paused = screen === 'locker' || screen === 'pass' || screen === 'records' || screen === 'how';
    flow.setArenaPaused?.(paused);
  };
  let lkLoadTok = 0;
  const unloadLocker = () => {
    lkLoadTok++;
    clearTimeout(hoverT);
    charmQueue.length = 0;
    cancelAnimationFrame(charmRaf); charmRaf = 0;
    hover.unload();
    stage.unload();
    releasePortraits();
    filled.clear();
    for (const im of $$('.grid .tile img, .skins img')) { im.removeAttribute('src'); im.classList.remove('in'); }
    $('.lk-load').hidden = true;
    $('.scr.locker')?.classList.remove('loading');
  };
  const charmQueue = [];
  let charmRaf = 0;
  const pumpCharmImgs = () => {
    charmRaf = 0;
    let budget = 2;
    while (charmQueue.length && budget > 0) {
      const im = charmQueue.shift();
      if (!im || !im.isConnected || im.getAttribute('src')) continue;
      const u = charmPortrait(im.dataset.ch);
      if (u) { im.src = u; im.classList.add('in'); }
      budget--;
    }
    if (charmQueue.length) charmRaf = requestAnimationFrame(pumpCharmImgs);
  };
  const fillCharmImgs = (el) => {
    if (!el) return;
    for (const im of $$('img[data-ch]', el)) {
      if (!im.getAttribute('src')) charmQueue.push(im);
    }
    if (charmQueue.length && !charmRaf) charmRaf = requestAnimationFrame(pumpCharmImgs);
  };
  const enterLocker = async () => {
    const tok = ++lkLoadTok;
    const lkEl = $('.scr.locker'), ldEl = $('.lk-load'), bar = $('.lk-load-bar i'), sub = $('.lk-load-sub');
    const hid = viewId(), kit = shownKit();
    const wantKey = `${hid}|${kit}|-1`;
    const hotCached = stage.loadedKey === wantKey && grid.children.length > 0 && !!$('img.in', grid);
    if (!hotCached) {
      lkEl.classList.add('loading');
      ldEl.hidden = false;
      if (bar) bar.style.width = '10%';
      if (sub) sub.textContent = 'Opening Hero Locker…';
      // Paint the loading screen on frame 1 before any DOM or WebGL work runs!
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (tok !== lkLoadTok || screen !== 'locker') return;
    }
    if (enforceUnlockPolicy()) refresh();
    renderHeroGrid();
    setLkTab(lkTab);
    layoutGrid();
    skinChips();
    cosRows();
    renderTitleGrid();
    const visTiles = () => {
      const gr = grid.getBoundingClientRect();
      return $$('.tile', grid).filter((t) => {
        const r = t.getBoundingClientRect();
        return r.width > 0 && r.bottom >= gr.top - 100 && r.top <= gr.bottom + 140;
      });
    };
    const tiles = visTiles().slice(0, 12);
    const needLoad = !hotCached || tiles.some((t) => { const im = $('img', t); return !im || !im.getAttribute('src'); });
    stage.start();
    applyLkFx();
    if (!needLoad) {
      await stage.show(hid, kit);
      if (tok === lkLoadTok && screen === 'locker') applyLkFx(true);
      fillTiles();
      return;
    }
    if (ldEl.hidden) {
      lkEl.classList.add('loading');
      ldEl.hidden = false;
    }
    if (bar) bar.style.width = '18%';
    if (sub) sub.textContent = 'Posing 3D hero & loading roster…';
    let done = 0;
    const total = 1 + tiles.length;
    const bump = (msg) => {
      done++;
      if (bar) bar.style.width = `${Math.min(100, Math.round(18 + (done / total) * 82))}%`;
      if (sub && msg) sub.textContent = msg;
    };
    const stageP = stage.show(hid, kit).then(() => { if (tok === lkLoadTok && screen === 'locker') applyLkFx(true); bump('Loading hero portraits…'); });
    const tilePs = tiles.map((t) => {
      const id = t.dataset.id, k = kitOf(id);
      filled.set(id, k);
      return portrait(id, k, true).then((u) => {
        if (u && kitOf(id) === k && t.isConnected) { const im = $('img', t); im.src = u; im.classList.add('in'); }
        bump();
      }).catch(() => bump());
    });
    await Promise.race([Promise.all([stageP, ...tilePs]), new Promise((r) => setTimeout(r, 4200))]);
    if (tok !== lkLoadTok || screen !== 'locker') return;
    stage.size();
    lkEl.classList.remove('loading');
    ldEl.hidden = true;
    fillTiles();
  };
  const show = (s) => {
    if (s === 'online') { setPlayMode('online'); s = 'setup'; }
    if (s === screen && root.dataset.s === s) return;
    const leavingPlay = screen === 'play';
    screen = s; root.dataset.s = s; document.body.classList.toggle('fe-on', s !== 'play');
    if (leavingPlay && peekAllowed) syncAccountAvatar();
    lkView = null; lkPvKit = null; lkFxPv = null;
    if (s !== 'home' && watchMode) setWatch(false);
    $$('.scr').forEach((e) => e.classList.toggle('on', e.dataset.n === s));
    if (s === 'locker') {
      enterLocker();
    } else {
      lkLoadTok++;
      $('.lk-load').hidden = true;
      $('.scr.locker')?.classList.remove('loading');
      stage.setTrail?.(null);
      stage.setStun?.(null);
      stage.setCharm?.(null);
      stage.stop();
      hover.detach();
    }
    if (s === 'play') unloadLocker();
    if (s === 'home') { if (peekAllowed) { peek.start(); peek.show(S.hero, kitOf(S.hero)); } startSubDisc(); } else { peek.stop(); stopSubDisc(); }
    $('.fe-livebar').hidden = s !== 'home';
    if (s === 'final') fillFinal();
    if (s === 'pass' || s === 'records') fillRecords();
    if (s === 'pass' && !apexRaf && !reduceMotion()) apexRaf = requestAnimationFrame(tickApex);
    if (s === 'how') {
      if (flow.gamepad?.connected || flow.gamepad?.active) howMode = 'pad';
      refreshHowControls();
      cancelAnimationFrame(howRaf); howRaf = requestAnimationFrame(drawHowDiagrams);
    } else cancelAnimationFrame(howRaf);
    if (s === 'setup') {
      $('.setup .pa').scrollTop = 0;
      refresh();
    }
    if (s === 'play') ulClear(); else ulPump();
    autoSfx();
    syncWatchAudio();
    syncArenaPause();
    OL?.onShow(s);
    requestAnimationFrame(() => { const f = $('.scr.on .b.big') || $('.scr.on button'); if (s !== 'play' && f) f.focus({ preventScroll: true }); });
  };
  flow.back = () => { if (screen === 'setup' || screen === 'how' || screen === 'online' || screen === 'pass' || screen === 'records') { show('home'); return true; } if (screen === 'lobby') return true; if (screen === 'locker') { show(lockerFrom); return true; } return false; };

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
  let howRaf = 0, howLast = 0, howHover = '', howMode = (flow.gamepad?.connected || flow.gamepad?.active) ? 'pad' : 'kbm';
  const refreshHowControls = () => {
    const gp = flow.gamepad, conn = !!gp?.connected, swap = !!gp?.swap;
    const isPad = howMode === 'pad';
    $$('.hwtab').forEach((b) => b.classList.toggle('on', b.dataset.hwm === howMode));
    const dot = $('.hw-dot'); if (dot) dot.hidden = !conn;
    const swBtn = $('.hw-swap');
    if (swBtn) {
      swBtn.hidden = !isPad;
      swBtn.classList.toggle('on', swap);
      swBtn.textContent = swap ? '⇄ HANDS: SWAPPED' : '⇄ SWAP HANDS';
    }
    const krow = $('.how-krow');
    if (krow) {
      if (!isPad) {
        krow.innerHTML = '<span><kbd>WASD</kbd> MOVE</span><span><kbd>MOUSE</kbd> AIM</span><span><kbd>HOLD CLICK</kbd> SHOOT</span><span><kbd>SPACE</kbd> DIVE / JUKE</span><span><kbd>R</kbd> RESET DISC</span>';
      } else if (swap) {
        krow.innerHTML = '<span><kbd>R-STICK</kbd> MOVE</span><span><kbd>L-STICK</kbd> AIM</span><span><kbd>LT</kbd> SHOOT</span><span><kbd>RT</kbd> JUKE</span><span><kbd>LT / RT</kbd> DIVE</span><span><kbd>LB / RB</kbd> RESET DISC</span>';
      } else {
        krow.innerHTML = '<span><kbd>L-STICK</kbd> MOVE</span><span><kbd>R-STICK</kbd> AIM</span><span><kbd>RT</kbd> SHOOT</span><span><kbd>LT</kbd> JUKE</span><span><kbd>LT / RT</kbd> DIVE</span><span><kbd>LB / RB</kbd> RESET DISC</span>';
      }
    }
    const fCh = $('[data-hwf="charge"]'), fCu = $('[data-hwf="curve"]'), fJk = $('[data-hwf="juke"]');
    const shootBtn = swap ? 'LT' : 'RT', jukeBtn = swap ? 'RT' : 'LT', aimStick = swap ? 'L-STICK' : 'R-STICK';
    if (fCh) fCh.textContent = isPad ? `HOLD ${shootBtn} · RELEASE IN FLAME ZONE` : 'HOLD CLICK · RELEASE IN FLAME ZONE';
    if (fCu) fCu.textContent = isPad ? `SWEEP ${aimStick} WHILE CHARGING · CHAIN = FASTER` : 'SWEEP MOUSE WHILE CHARGING · CHAIN = FASTER';
    if (fJk) fJk.textContent = isPad ? `LT / RT: DIVE EMPTY · ${jukeBtn}: SIDESTEP JUKE` : 'SPACE: DIVE EMPTY · WASD + SPACE: SIDESTEP';
    if (screen === 'how') drawHowDiagrams(performance.now());
  };
  let prevGpConn = !!flow.gamepad?.connected;
  flow.gamepad?.subscribe?.((st) => {
    const conn = !!st.connected;
    if (conn !== prevGpConn) {
      prevGpConn = conn;
      if (conn) howMode = 'pad';
    }
    refreshHowControls();
  });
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
      const chHint = howMode === 'pad' ? `HOLD ${flow.gamepad?.swap ? 'LT' : 'RT'} → RELEASE AT MAX` : 'HOLD CLICK → RELEASE AT MAX';
      g.fillText(ov ? '🔥 RELEASE IN FLAME ZONE!' : fired ? '70 M/S SOLAR COMET' : chHint, w * 0.5, 20);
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
  root.addEventListener('focusin', (e) => {
    const hc = e.target.closest?.('.hw-card');
    if (hc && screen === 'how' && howHover !== hc.dataset.hwcard) { howHover = hc.dataset.hwcard; cancelAnimationFrame(howRaf); howRaf = requestAnimationFrame(drawHowDiagrams); }
    const fc = e.target.closest?.(FX_CARD);
    if (fc && (screen === 'locker' || screen === 'pass')) {
      const cv = $(FX_CV, fc);
      if (cv && cv.dataset.fk === 'apex' && apexRaf) return;
      if (cv && fxHoverCv !== cv) { fxHoverCv = cv; cancelAnimationFrame(fxRaf); fxRaf = requestAnimationFrame(tickFx); }
    }
  });
  root.addEventListener('focusout', (e) => {
    const hc = e.target.closest?.('.hw-card');
    if (hc && howHover === hc.dataset.hwcard) { howHover = ''; cancelAnimationFrame(howRaf); drawHowDiagrams(performance.now()); }
    const fc = e.target.closest?.(FX_CARD);
    if (fc && fxHoverCv && fxHoverCv === $(FX_CV, fc)) {
      const old = fxHoverCv; fxHoverCv = null; cancelAnimationFrame(fxRaf); fxRaf = 0;
      if (old) drawFxCard(old, 0.8);
    }
  });
  const kitOf = (id) => S.kits[id] || 0;
  // the outfit row under the big hero: only the outfits this hero really has, one chip each (respects Battle Pass mode!)
  const skinTierId = (k) => (k === 1 ? 'alt-1' : k === 2 ? 'alt-2' : 'alt-3');
  const skinUnlockShort = (h, k) => {
    if (!h) return '';
    if (!isHeroUnlocked(h.id)) return heroUnlockShort(h.id);
    const spec = h.skinSpecs?.[k]?.unlock;
    if (spec) return unlockShort('skin', spec);
    return k > 0 ? unlockShort('skin', skinTierId(k)) : '';
  };
  // the chip that is lit: the equipped outfit, or the outfit being previewed on a locked hero
  const shownKit = () => (lkPvKit != null ? lkPvKit : lkView ? 0 : kitOf(S.hero));
  const markChips = () => {
    const cur = shownKit();
    $$('.skins button').forEach((b) => {
      const k = Number(b.dataset.kit);
      b.classList.toggle('on', !lkView && k === kitOf(S.hero));
      b.classList.toggle('pv', !!(lkView || lkPvKit != null) && k === cur && (!!lkView || k !== kitOf(S.hero)));
    });
  };
  // crisp unlock hint under the outfit row whenever a locked hero or outfit is on the stage
  const syncLkBanner = () => {
    const el = $('.lk-unlock'); if (!el) return;
    const h = hero(viewId());
    let msg = '', hint = '';
    if (lkFxPv && lkFxPv.k === lkTab) { const x = COS[lkFxPv.k].list.find((c) => c.id === lkFxPv.id); msg = `🔒 ${x ? x.name : 'LOCKED'} · UNLOCK: ${passShort(cosUnlockShort(lkFxPv.k, lkFxPv.id))}`; hint = unlockHint(lkFxPv.k, lkFxPv.id) || ''; }
    else if (lkTab === 'stunfx') { /* the test dummy is on stage: no hero unlock hints */ }
    else if (lkView && h) { msg = `🔒 UNLOCK: ${passShort(heroUnlockShort(h.id))}`; hint = heroUnlockHint(h.id); }
    else if (h && lkPvKit != null && !isSkinUnlocked(h, lkPvKit)) { msg = `🔒 ${skinLabel(h, lkPvKit)} · UNLOCK: ${passShort(skinUnlockShort(h, lkPvKit))}`; hint = skinUnlockHint(h, lkPvKit); }
    el.hidden = !msg; el.textContent = msg; el.title = hint || '';
    $('.lk-left')?.classList.toggle('pv-locked', !!lkView);
  };
  const heroRar = (h) => {
    if (!h) return 'base';
    if (h.pack === 'Friends Crew') return 'mythic';
    if (HERO_PACKS['pack-phantom']?.heroes.includes(h.id)) return 'legend';
    if (HERO_PACKS['pack-ll']?.heroes.includes(h.id) || HERO_PACKS['pack-monster']?.heroes.includes(h.id)) return 'epic';
    if (HERO_PACKS['pack-holiday']?.heroes.includes(h.id) || HERO_PACKS['pack-skeletons']?.heroes.includes(h.id)) return 'rare';
    return 'base';
  };
  const skinRar = (h, k) => {
    if (!k) return 'base';
    if (HERO_PACKS['pack-phantom']?.heroes.includes(h?.id)) return 'legend';
    if (h?.skinSpecs?.[k]?.unlock) return 'epic';
    if (k === 1) return 'rare';
    if (k === 2) return 'epic';
    return 'legend';
  };
  const skinChips = () => {
    const id = viewId(), h = hero(id), row = $('.skins'), n = h.skins || 1; row.hidden = n < 2; row.dataset.for = h.id;
    row.innerHTML = Array.from({ length: n }, (_, k) => {
      const ok = isSkinUnlocked(h, k), rar = skinRar(h, k);
      return `<button data-kit="${k}" class="r-${rar}${ok ? '' : ' locked'}" title="${ok ? `${TITLE_RAR[rar] || 'BASIC'} · ${skinLabel(h, k)}` : esc(skinUnlockHint(h, k))}"><img class="chip sk" alt=""><span>${ok ? '' : '🔒 '}${esc(skinLabel(h, k))}</span></button>`;
    }).join('');
    $$('button', row).forEach((b) => { const k = Number(b.dataset.kit); portrait(h.id, k, true).then((u) => { if (u && row.dataset.for === h.id && k === Number(b.dataset.kit)) $('.chip', b).src = u; }); });
    markChips(); syncLkBanner();
  };
  const COS = { trail: { title: 'DIVE TRAIL', list: TRAILS }, stunfx: { title: 'STUN FX', list: STUNS }, charm: { title: 'DISC CHARM', list: CHARMS } };
  let lkTab = 'heroes';
  // a LOCKED trail / stun / charm being admired live on the 3D stage (never equipped): { k, id }
  let lkFxPv = null;
  const fxWant = (k) => (lkTab === k ? (lkFxPv?.k === k ? lkFxPv.id : S[k]) : null);
  // push the active tab's cosmetic onto the native 3D stage (force re-applies after the hero model changes)
  const applyLkFx = (force = false) => {
    if (force) { stage.setTrail?.(null); stage.setStun?.(null); stage.setCharm?.(null); }
    stage.setTrail?.(fxWant('trail'));
    stage.setStun?.(fxWant('stunfx'));
    stage.setCharm?.(fxWant('charm'));
  };
  const syncLkFade = (el) => {
    if (!el) return;
    const topFade = el.scrollTop > 2 ? '6%' : '0%';
    const botFade = (el.scrollTop + el.clientHeight) < (el.scrollHeight - 4) ? '91%' : '100%';
    el.style.setProperty('--ft', topFade);
    el.style.setProperty('--fb', botFade);
  };
  const syncAllLkFades = () => $$('.scr.locker .grid, .scr.locker .fx-grid, .scr.locker .title-grid').forEach(syncLkFade);
  for (const el of $$('.scr.locker .grid, .scr.locker .fx-grid, .scr.locker .title-grid')) {
    el.addEventListener('scroll', () => syncLkFade(el), { passive: true });
  }
  addEventListener('resize', syncAllLkFades);
  const lkName = () => (lkTab === 'stunfx' ? 'TEST DUMMY' : (hero(viewId()) || hero(S.hero)).name.toUpperCase());
  const setLkTab = (tb) => {
    const prev = lkTab;
    lkTab = tb;
    if (prev !== tb) lkFxPv = null;
    root.dataset.lkt = tb;
    $$('.lktab').forEach((b) => b.classList.toggle('on', b.dataset.lktab === tb));
    $$('.lk-pane').forEach((p) => { p.hidden = p.dataset.lkp !== tb; });
    applyLkFx();
    if (prev === 'stunfx' && tb !== 'stunfx' && screen === 'locker') stage.show(viewId(), shownKit());
    const nm = $('.lk-nm'); if (nm) nm.textContent = lkName();
    if (prev !== tb) cosRows();
    syncLkBanner();
    if (tb === 'heroes') layoutGrid();
    if (tb === 'charm') fillCharmImgs($('.fx-grid[data-k="charm"]'));
    if (tb === 'titles') renderTitleGrid();
    requestAnimationFrame(syncAllLkFades);
  };
  // ---------------------------------------------------------------- player titles (Hero Locker TITLES tab + live pills on Locker / Home / Finale / in-game goal banner)
  const TITLE_RAR = { base: 'BASIC', rare: 'RARE', epic: 'EPIC', legend: 'LEGENDARY', mythic: 'MYTHIC' };
  const activeTitle = () => { const t = S.title ? titleOf(S.title) : null; return t && t.id && isUnlocked('title', t.id) ? t : null; };
  const activeTitleName = () => activeTitle()?.name || '';
  const activeTitleRar = () => activeTitle()?.rar || '';
  const syncTitles = () => {
    const t = activeTitle();
    const peekTag = $('.peek-tag');
    if (peekTag) {
      peekTag.hidden = !t;
      peekTag.className = t ? `peek-tag r-${t.rar}` : 'peek-tag';
    }
    for (const [sel, cls] of [['.lk-title', 'lk-title'], ['.peek-title', 'peek-title']]) {
      const el = $(sel); if (!el) continue;
      el.hidden = !t;
      el.className = t ? `${cls} r-${t.rar}` : cls;
      el.textContent = t ? t.name : '';
    }
  };
  function renderTitleGrid() {
    const box = $('.title-grid'); if (!box) return;
    const rows = TITLES.map((t) => ({ t, ok: isUnlocked('title', t.id) }));
    const ok = rows.filter((r) => r.ok), locked = rows.filter((r) => !r.ok);
    const card = ({ t, ok: open }) => {
      const on = open && t.id === (activeTitle()?.id || '');
      const st = on ? '✓ EQUIPPED' : open ? 'EQUIP' : '🔒 LOCKED';
      const plate = t.id ? `<i>★</i><b>${esc(t.name)}</b><i>★</i>` : `<b>${esc(t.name)}</b>`;
      return `<button class="title-card r-${t.rar}${on ? ' on' : ''}${open ? '' : ' locked'}" data-title="${esc(t.id)}" title="${esc(open ? t.name : `${t.name} · ${unlockHint('title', t.id) || t.sub}`)}">
        <span class="tc-row">${t.rar && t.rar !== 'base' ? `<small class="tc-rar">${TITLE_RAR[t.rar] || 'RARE'}</small>` : ''}<em class="tc-st">${st}</em></span>
        <span class="tc-plate">${plate}</span>
        <small class="tc-sub">${esc(t.sub)}</small>
      </button>`;
    };
    const sep = locked.length ? `<div class="lk-sep locked-sep"><span>LOCKED · ${locked.length}</span></div>` : '';
    box.innerHTML = ok.map(card).join('') + sep + locked.map(card).join('');
  }
  // Dedicated visual effect cards inside DIVE TRAILS (14) & STUN FX (11) tabs — custom-drawn real effects that animate on hover or click!
  const TRAIL_PAL = {
    team: ['#19e3ff', '#62f0ff', '#fff'], ember: ['#ff3b00', '#ff8a1f', '#fff3a0'], frost: ['#3aa0ff', '#9fe8ff', '#fff'],
    volt: ['#c99a00', '#fff04a', '#fff'], rainbow: ['#ff5d5d', '#ffd23f', '#3fff8a', '#19e3ff', '#9a7bff'],
    confetti: ['#ff4fa3', '#ffd23f', '#19e3ff', '#7dff6a', '#9a7bff'], sparkle: ['#ffb800', '#ffe9a0', '#fff'],
    bloom: ['#e0409a', '#ff9ad5', '#fff4fb'], void: ['#2d1268', '#7a3cff', '#d2b8ff'], plasma: ['#19e3ff', '#ff4fd8', '#fff'],
    matrix: ['#076930', '#2bff6e', '#d6ffdc'], solar: ['#ff5a1f', '#ffdf6b', '#fff'], toxic: ['#0a6b4e', '#5cff3b', '#e4ff80'],
    galaxy: ['#19c8ff', '#8f5cff', '#fff4d0'],
  };
  const drawApex = (g, w, h, t) => {
    const cx = w * 0.5, cy = h * 0.6;
    const bg = g.createRadialGradient(cx, cy - 6, 2, cx, cy, w * 0.62);
    bg.addColorStop(0, '#4a3008'); bg.addColorStop(0.5, '#170f05'); bg.addColorStop(1, '#05040a');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    // rotating golden light rays
    g.save(); g.translate(cx, cy - 8); g.rotate(t * 0.35); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      g.fillStyle = i % 2 ? 'rgba(255,170,40,0.09)' : 'rgba(255,226,120,0.17)';
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, w * 0.66, a - 0.085, a + 0.085); g.closePath(); g.fill();
    }
    g.restore();
    const halo = g.createRadialGradient(cx, cy - 8, 0, cx, cy - 8, 40);
    halo.addColorStop(0, 'rgba(255,220,110,0.55)'); halo.addColorStop(1, 'rgba(255,200,60,0)');
    g.fillStyle = halo; g.fillRect(0, 0, w, h);
    // luminous trophy + crown silhouette
    const cup = new Path2D();
    cup.moveTo(cx - 15, cy - 20); cup.lineTo(cx + 15, cy - 20);
    cup.bezierCurveTo(cx + 15, cy - 6, cx + 9, cy + 1, cx + 3, cy + 3);
    cup.lineTo(cx + 3, cy + 9); cup.lineTo(cx + 9, cy + 11); cup.lineTo(cx + 10, cy + 16); cup.lineTo(cx - 10, cy + 16); cup.lineTo(cx - 9, cy + 11); cup.lineTo(cx - 3, cy + 9); cup.lineTo(cx - 3, cy + 3);
    cup.bezierCurveTo(cx - 9, cy + 1, cx - 15, cy - 6, cx - 15, cy - 20); cup.closePath();
    cup.moveTo(cx - 9, cy - 32); cup.lineTo(cx - 5, cy - 25); cup.lineTo(cx, cy - 34); cup.lineTo(cx + 5, cy - 25); cup.lineTo(cx + 9, cy - 32); cup.lineTo(cx + 8, cy - 23); cup.lineTo(cx - 8, cy - 23); cup.closePath();
    const gold = g.createLinearGradient(0, cy - 34, 0, cy + 16);
    gold.addColorStop(0, '#fff7c8'); gold.addColorStop(0.45, '#ffd23f'); gold.addColorStop(1, '#b86a00');
    g.save(); g.shadowColor = '#ffc933'; g.shadowBlur = 16 + Math.sin(t * 3) * 4;
    g.strokeStyle = '#ffe48a'; g.lineWidth = 2.4;
    g.beginPath(); g.arc(cx - 15, cy - 13, 6, Math.PI * 0.5, Math.PI * 1.5); g.stroke();
    g.beginPath(); g.arc(cx + 15, cy - 13, 6, -Math.PI * 0.5, Math.PI * 0.5); g.stroke();
    g.fillStyle = gold; g.fill(cup); g.restore();
    // sweeping sheen across the metal
    g.save(); g.clip(cup);
    const sx = cx - 30 + ((t * 26) % 60);
    const sh = g.createLinearGradient(sx - 6, 0, sx + 6, 0);
    sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.5, 'rgba(255,255,255,0.75)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sh; g.fillRect(sx - 6, 0, 12, h); g.restore();
    // rising gold sparks
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 24; i++) {
      const u = (i * 0.1379 + t * 0.32) % 1, sd = Math.sin(i * 12.9898) * 0.5 + 0.5;
      const px = 10 + sd * (w - 20) + Math.sin(t * 2 + i) * 4, py = h + 4 - u * (h + 10), a = Math.sin(u * Math.PI);
      g.globalAlpha = a * 0.9; g.fillStyle = i % 3 ? '#ffd86a' : '#fff6d0';
      if (i % 5 === 0) { const r = 2.6 * a + 0.8; g.beginPath(); g.moveTo(px, py - r * 1.8); g.lineTo(px + r * 0.4, py); g.lineTo(px, py + r * 1.8); g.lineTo(px - r * 0.4, py); g.closePath(); g.fill(); g.fillRect(px - r * 1.8, py - 0.5, r * 3.6, 1); }
      else { g.beginPath(); g.arc(px, py, 0.8 + (i % 3) * 0.55, 0, 6.283); g.fill(); }
    }
    g.restore(); g.globalAlpha = 1;
  };
  const drawFxCard = (cv, t) => {
    const g = cv.getContext('2d'), w = cv.width, h = cv.height, k = cv.dataset.fk, id = cv.dataset.fid;
    g.clearRect(0, 0, w, h);
    if (k === 'apex') { drawApex(g, w, h, t); return; }
    g.fillStyle = '#060e1f'; g.fillRect(0, 0, w, h);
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
    } else if (k === 'charm') {
      // Opus 5.5 3-layer metallic-beveled + faceted-crystal Disc Holder Charm card art
      const cx = w / 2, cy = h * 0.52, S = Math.min(w, h) * 0.38, pulse = 0.5 + 0.5 * Math.sin(t * 4.5);
      const hex = '#19e3ff';
      const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      const col = (a, m = 1) => `rgba(${rgb.map((v) => Math.min(255, v * m) | 0)},${a})`;
      const hot = `rgb(${rgb.map((v) => (v + (255 - v) * 0.55) | 0)})`;
      const bg = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.7);
      bg.addColorStop(0, '#16223a'); bg.addColorStop(1, '#070b14'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
      const halo = g.createRadialGradient(cx, cy, 0, cx, cy, S * 1.3);
      halo.addColorStop(0, col(0.30 + pulse * 0.12)); halo.addColorStop(1, col(0)); g.fillStyle = halo; g.fillRect(0, 0, w, h);
      g.save(); g.translate(cx, cy + Math.sin(t * 2.2) * S * 0.04); g.lineJoin = 'round'; g.lineCap = 'round';
      const P = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x * S, y * S) : g.moveTo(x * S, y * S))); g.closePath(); };
      const metal = () => { const gr = g.createLinearGradient(0, -S, 0, S); gr.addColorStop(0, '#5b6a86'); gr.addColorStop(0.45, '#18253d'); gr.addColorStop(0.55, '#0e1626'); gr.addColorStop(1, '#2c3a57'); return gr; };
      const crystal = () => { const gr = g.createLinearGradient(-S, -S, S, S); gr.addColorStop(0, hot); gr.addColorStop(0.4, col(1)); gr.addColorStop(1, col(1, 0.45)); return gr; };
      const armor = (pts, lw = 0.07) => { P(pts); g.lineWidth = S * lw; g.strokeStyle = metal(); g.stroke(); g.lineWidth = S * 0.014; g.strokeStyle = col(0.85, 1.2); g.stroke(); };
      const body = (pts) => {
        P(pts); g.shadowColor = col(1); g.shadowBlur = S * 0.25; g.fillStyle = crystal(); g.fill(); g.shadowBlur = 0;
        g.save(); g.clip(); g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.moveTo(-S, -S); g.lineTo(S, -S); g.lineTo(-S, S * 0.1); g.fill(); g.restore();
        g.lineWidth = S * 0.022; g.strokeStyle = 'rgba(8,14,26,0.85)'; g.stroke();
      };
      const core = (pts) => { P(pts); g.shadowColor = hot; g.shadowBlur = S * (0.2 + pulse * 0.15); g.fillStyle = hot; g.fill(); g.shadowBlur = 0; };
      const ring = (r, ry, lw, style, rot = 0) => { g.beginPath(); g.ellipse(0, 0, r * S, ry * S, rot, 0, Math.PI * 2); g.lineWidth = lw * S; g.strokeStyle = style; g.stroke(); };
      const dot = (x, y, r, style = hot) => { g.beginPath(); g.arc(x * S, y * S, r * S, 0, Math.PI * 2); g.shadowColor = hot; g.shadowBlur = S * 0.15; g.fillStyle = style; g.fill(); g.shadowBlur = 0; };
      const scPts = (pts, k, dy = 0) => pts.map(([x, y]) => [x * k, y * k + dy]);
      const ang = t * 1.6;
      if (id === 'crown') {
        const c = [[-0.75, 0.45], [-0.8, -0.35], [-0.45, 0.05], [-0.38, -0.55], [-0.15, 0.0], [0, -0.75], [0.15, 0.0], [0.38, -0.55], [0.45, 0.05], [0.8, -0.35], [0.75, 0.45]];
        armor(c, 0.09); body(c); armor([[-0.75, 0.3], [0.75, 0.3], [0.75, 0.5], [-0.75, 0.5]], 0.05);
        [[-0.8, -0.45], [-0.38, -0.66], [0, -0.88], [0.38, -0.66], [0.8, -0.45]].forEach(([x, y], i) => core(scPts([[0, -0.09], [0.06, 0], [0, 0.09], [-0.06, 0]], 1).map(([a, b]) => [a + x, b + y + Math.sin(t * 3 + i) * 0.03])));
        ring(0.22, 0.07, 0.04, col(0.9), 0); core([[0, 0.05], [0.12, 0.2], [0, 0.35], [-0.12, 0.2]]);
      } else if (id === 'diamond') {
        ring(0.85, 0.32, 0.07, metal(), 0.5 + ang * 0.2); ring(0.85, 0.32, 0.014, col(0.9), 0.5 + ang * 0.2);
        const d = [[0, -0.85], [0.42, -0.35], [0.42, 0.05], [0, 0.85], [-0.42, 0.05], [-0.42, -0.35]];
        body(d); P([[0, -0.85], [0.18, -0.35], [0, 0.85], [-0.18, -0.35]]); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fill();
        core(scPts(d, 0.28)); ring(0.78, 0.26, 0.05, metal(), -0.6 - ang * 0.25); ring(0.78, 0.26, 0.014, hot, -0.6 - ang * 0.25);
        for (let i = 0; i < 4; i++) { const a = t * 2.4 + i * Math.PI / 2; dot(Math.cos(a) * 0.72, Math.sin(a) * 0.22, 0.05); }
      } else if (id === 'halo') {
        g.translate(0, -0.15 * S); ring(0.75, 0.25, 0.16, metal()); ring(0.75, 0.25, 0.06, col(1)); ring(0.75, 0.25, 0.022, hot);
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + t * 0.6; const x = Math.cos(a) * 0.75, y = Math.sin(a) * 0.25; g.fillStyle = metal(); g.fillRect(x * S - 0.05 * S, y * S - 0.08 * S, 0.1 * S, 0.16 * S); }
        for (let i = 0; i < 3; i++) { const a = -t * 1.8 + i * 2.09; dot(Math.cos(a) * 0.92, Math.sin(a) * 0.31, 0.055); }
        g.translate(0, 0.15 * S); const dp = [[0, 0.9 + Math.sin(t * 3) * 0.04], [0.22, 0.35], [0.14, 0.2], [-0.14, 0.2], [-0.22, 0.35]]; armor(dp, 0.05); body(dp); core(scPts(dp, 0.4, 0.3));
      } else if (id === 'bolt') {
        const b = [[0.2, -0.92], [-0.5, 0.08], [-0.08, 0.08], [-0.28, 0.92], [0.52, -0.05], [0.12, -0.05], [0.36, -0.92]];
        ring(0.85, 0.3, 0.025, col(0.7), (t * 4) % 6.28); ring(0.75, 0.38, 0.02, hot, (-t * 5) % 6.28);
        armor(b, 0.12); body(b); core(scPts(b, 0.45));
      } else if (id === 'star') {
        const s = []; for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 0.38 : 0.85; s.push([Math.cos(a) * r, Math.sin(a) * r]); }
        ring(0.95, 0.95, 0.05, metal()); ring(0.95, 0.95, 0.014, col(0.9));
        armor(s, 0.08); body(s);
        for (let i = 0; i < 10; i++) { const a = s[i], c = s[(i + 1) % 10]; P([[0, 0], a, c]); g.fillStyle = i % 2 ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.14)'; g.fill(); }
        core([[0, -0.1], [0.08, 0], [0, 0.1], [-0.08, 0]]);
        for (let i = 0; i < 2; i++) { const a = t * 3 + i * Math.PI; dot(Math.cos(a) * 1.05, Math.sin(a * 1.5) * 0.3, 0.05); }
      } else if (id === 'flame') {
        const f = (kk, sway) => { g.beginPath(); g.moveTo(0, -0.95 * kk * S); g.bezierCurveTo((0.55 + sway) * kk * S, -0.4 * kk * S, 0.6 * kk * S, 0.25 * S, 0, 0.5 * S); g.bezierCurveTo(-0.6 * kk * S, 0.25 * S, (-0.55 + sway) * kk * S, -0.4 * kk * S, 0, -0.95 * kk * S); };
        const sw = Math.sin(t * 7) * 0.08;
        f(1.0, sw); g.shadowColor = col(1); g.shadowBlur = S * 0.35; g.fillStyle = crystal(); g.fill(); g.shadowBlur = 0; g.lineWidth = S * 0.022; g.strokeStyle = 'rgba(8,14,26,0.8)'; g.stroke();
        f(0.55 + pulse * 0.08, -sw); g.shadowColor = hot; g.shadowBlur = S * 0.3; g.fillStyle = hot; g.fill(); g.shadowBlur = 0;
        armor([[-0.55, 0.5], [0.55, 0.5], [0.42, 0.75], [-0.42, 0.75]], 0.07); g.fillStyle = metal(); g.fill();
        for (let i = -2; i <= 2; i++) dot(i * 0.18, 0.62, 0.03);
        for (let i = 0; i < 3; i++) { const kk = (t * 0.7 + i / 3) % 1; dot(Math.sin(i * 2.1 + t) * 0.25, 0.3 - kk * 1.3, 0.05 * (1 - kk)); }
      } else if (id === 'wings') {
        for (const sd of [-1, 1]) {
          g.save(); g.scale(sd, 1); g.rotate(Math.sin(t * 3.2) * 0.12);
          [0.95, 0.8, 0.62].forEach((L, kk) => { g.save(); g.rotate(-0.35 + kk * 0.3 + Math.sin(t * 3.2 - kk * 0.5) * 0.1); const bl = [[0.15, -0.05], [L * 0.85, -0.12], [L, 0], [L * 0.8, 0.09], [0.15, 0.07]]; armor(bl, 0.04); body(bl); core([[0.25, -0.01], [L * 0.7, -0.03], [L * 0.7, 0.01], [0.25, 0.02]]); g.restore(); });
          g.restore();
        }
        const sp = [[-0.2, -0.35], [0.2, -0.35], [0.2, 0.35], [-0.2, 0.35]]; P(sp); g.fillStyle = metal(); g.fill(); armor(sp, 0.04);
        const cr = [[0, -0.25], [0.13, 0], [0, 0.25], [-0.13, 0]]; body(cr); core(scPts(cr, 0.4));
      } else {
        const ch = (y) => [[-0.65, y], [0, y + 0.32], [0.65, y], [0.65, y + 0.16], [0, y + 0.48], [-0.65, y + 0.16]];
        armor(ch(-0.85), 0.05); P(ch(-0.85)); g.fillStyle = metal(); g.fill(); armor(ch(-0.55), 0.05); P(ch(-0.55)); g.fillStyle = metal(); g.fill();
        const ar = [[0, 0.92], [0.5, -0.05], [0.2, -0.05], [0, -0.2], [-0.2, -0.05], [-0.5, -0.05]];
        body(ar); P([[0, 0.92], [0, -0.2], [0.5, -0.05]]); g.fillStyle = 'rgba(0,0,0,0.22)'; g.fill();
        core([[0, 0.6], [0.09, 0.05], [0, -0.05], [-0.09, 0.05]]);
        g.save(); g.translate(0, 0.25 * S); g.rotate(-t * 2.6); ring(0.7, 0.7, 0.022, col(0.9), 0);
        for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.fillStyle = hot; g.fillRect(0.64 * S, -0.025 * S, 0.12 * S, 0.05 * S); } g.restore();
      }
      g.restore();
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
  let fxRaf = 0, fxHoverCv = null, apexRaf = 0;
  const FX_CARD = '.fx-card, .bp-card', FX_CV = 'canvas.fx-cv, canvas.bp-cv';
  const tickFx = (now) => {
    if ((screen !== 'locker' && screen !== 'pass') || !fxHoverCv || !fxHoverCv.isConnected) { fxRaf = 0; return; }
    fxRaf = requestAnimationFrame(tickFx);
    drawFxCard(fxHoverCv, now * 0.001);
  };
  root.addEventListener('pointerover', (e) => {
    const fc = e.target.closest(FX_CARD);
    if (fc && (screen === 'locker' || screen === 'pass')) {
      const cv = $(FX_CV, fc);
      if (cv && cv.dataset.fk === 'apex' && apexRaf) return; // the mythic apex canvas already animates on its own loop
      if (cv && fxHoverCv !== cv) { fxHoverCv = cv; cancelAnimationFrame(fxRaf); fxRaf = requestAnimationFrame(tickFx); }
    }
  });
  root.addEventListener('pointerout', (e) => {
    const fc = e.target.closest(FX_CARD);
    if (fc && !fc.contains(e.relatedTarget) && fxHoverCv && fxHoverCv === $(FX_CV, fc)) {
      const old = fxHoverCv; fxHoverCv = null; cancelAnimationFrame(fxRaf); fxRaf = 0;
      if (old) drawFxCard(old, 0.8);
    }
  });

  const cosUnlockTier = (k, id) => PASS_TIERS.find((t) => t.kind === k && t.id === id)?.tier ?? 99;
  const cosUnlockShort = (k, id) => {
    const pt = PASS_TIERS.find((t) => t.kind === k && t.id === id);
    const req = BADGES.find((b) => b.unlock.k === k && b.unlock.id === id);
    if (pt) return `BATTLE PASS TIER ${pt.tier}`;
    return req ? `${req.name} · ${req.desc}` : 'LOCKED';
  };
  const cosRows = () => {
    for (const box of $$('.fx-grid')) {
      const k = box.dataset.k, C = COS[k], cur = S[k];
      const ordered = C.list.map((x, idx) => ({ x, idx, ok: isUnlocked(k, x.id), tier: cosUnlockTier(k, x.id) }))
        .sort((a, b) => (a.ok === b.ok ? (a.ok ? a.idx - b.idx : a.tier - b.tier || a.idx - b.idx) : (a.ok ? -1 : 1)));
      const unlocked = ordered.filter((o) => o.ok);
      const locked = ordered.filter((o) => !o.ok);
      const cardHtml = ({ x, ok, tier }) => {
        const on = x.id === cur;
        const pv = !on && lkFxPv?.k === k && lkFxPv.id === x.id;
        const rar = x.rar || 'base';
        const rarPill = rar !== 'base' ? `<i class="fx-rar r-${rar}">${TITLE_RAR[rar]}</i>` : '';
        const badge = !ok ? `<span class="fx-lock">${tier < 99 ? `🔒 TIER ${tier}` : '🔒 LOCKED'}</span>` : '';
        const reqLine = !ok ? `<span class="fx-req">${esc(cosUnlockShort(k, x.id))}</span>` : '';
        const media = k === 'charm'
          ? `<div class="fx-cv charm-thumb"><img alt="${esc(x.name)}" data-ch="${esc(x.id)}"></div>`
          : `<canvas class="fx-cv" width="210" height="68" data-fk="${k}" data-fid="${x.id}"></canvas>`;
        return `<button class="fx-card r-${rar}${on ? ' on' : ''}${pv ? ' pvw' : ''}${ok ? '' : ' locked'}" data-cos="${x.id}" data-ck="${k}"${ok ? '' : ` title="${esc(unlockHint(k, x.id))}"`}>
          <div class="fx-thumb">${media}${rarPill}${badge}</div>
          <div class="fx-meta">
            <div class="fx-row"><b class="fx-nm">${esc(x.name)}</b><span class="fx-sub">${on ? '✓ EQUIPPED' : pv ? '◉ PREVIEWING' : ok ? 'EQUIP' : 'PREVIEW'}</span></div>
            ${reqLine}
          </div>
        </button>`;
      };
      const sep = unlocked.length && locked.length ? `<div class="fx-sep"><span>LOCKED · ${locked.length}</span></div>` : '';
      box.innerHTML = unlocked.map(cardHtml).join('') + sep + locked.map(cardHtml).join('');
      if (k === 'charm') {
        if (lkTab === 'charm') fillCharmImgs(box);
      } else {
        $$('.fx-cv', box).forEach((cv) => drawFxCard(cv, 0.8));
      }
    }
  };
  let recTab = 'career';
  const reduceMotion = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  // Tier 32's mythic trophy canvas idles with its own lightweight loop while the Battle Pass screen is on screen.
  const tickApex = (now) => {
    const cv = $('.bp-cv[data-fk="apex"]');
    if (screen !== 'pass' || !cv) { apexRaf = 0; return; }
    apexRaf = requestAnimationFrame(tickApex);
    drawFxCard(cv, now * 0.001);
  };
  const setRecTab = (tb) => {
    recTab = tb === 'history' ? 'history' : 'career';
    $$('.rtab').forEach((b) => b.classList.toggle('on', b.dataset.rtab === recTab));
    $$('.scr.records .rec-pane').forEach((p) => { p.hidden = p.dataset.rp !== recTab; });
  };
  const BP_KIND = { trail: 'DIVE TRAIL', stunfx: 'STUN FX', charm: 'DISC CHARM', skin: 'ALT SKINS', title: 'PLAYER TITLE', pack: 'HERO PACK' };
  const BP_RAR = { rare: 'RARE', epic: 'EPIC', legend: 'LEGENDARY', mythic: 'MYTHIC' };
  const charmOf = (id) => CHARMS.find((c) => c.id === id);
  // 40-tier track: Tier 40 mythic · Legendary charms/titles/late tiers · Epic charms/packs/mid tiers · Rare early tiers.
  const bpRarity = (t) => {
    const tier = Number(t.tier) || 0;
    if (t.kind === 'title') { const r = titleOf(t.id)?.rar; if (BP_RAR[r]) return r; }
    if (t.kind === 'charm') { const r = charmOf(t.id)?.rar; return BP_RAR[r] ? r : 'rare'; }
    if (t.kind === 'trail') { const r = TRAILS.find((x) => x.id === t.id)?.rar; return BP_RAR[r] ? r : 'rare'; }
    if (t.kind === 'stunfx') { const r = STUNS.find((x) => x.id === t.id)?.rar; return BP_RAR[r] ? r : 'rare'; }
    if (tier >= MAX_TIER) return 'mythic';
    if (tier >= 27 || t.id === 'pack-phantom') return 'legend';
    if (tier >= 9 || t.kind === 'pack' || SPECIAL_SKINS[t.id]) return 'epic';
    return 'rare';
  };
  const bpKindLbl = (t) => {
    if (t.kind === 'pack') { const n = HERO_PACKS[t.id]?.heroes.length || 0; return n > 1 ? `HERO PACK · ${n} HEROES` : 'HERO + SKINS'; }
    if (t.kind === 'skin') return SPECIAL_SKINS[t.id] ? 'SPECIAL SKIN' : `${BP_KIND.skin} · KIT ${Number(String(t.id).split('-')[1]) || 1}`;
    if (t.kind === 'title') return t.id === 'apex' ? 'MYTHIC TITLE' : BP_KIND.title;
    return BP_KIND[t.kind] || '';
  };
  // overlapping 3D portrait fan (skin cards) vs. clean full-squad hero lineup (all unlocked heroes standing side-by-side without card frames!)
  const fanHtml = (list) => `<div class="bp-skins n${list.length}">${list.map(([id, kit]) => `<i><img alt="" data-h="${esc(id)}" data-sk="${Number(kit) || 0}"></i>`).join('')}</div>`;
  const heroLineupHtml = (list) => {
    const n = list.length, mid = (n - 1) / 2;
    return `<div class="bp-heroes" style="--n:${n}">${list.map(([id, kit], idx) => {
      const dist = n > 1 ? Math.abs(idx - mid) / Math.max(1, mid) : 0; // 0 = center front, 1 = outer flank
      const xPct = n > 1 ? (14 + (idx / (n - 1)) * 72) : 50;
      const sc = n <= 3 ? (1.02 - dist * 0.10) : n <= 5 ? (0.98 - dist * 0.14) : (0.94 - dist * 0.16);
      const lift = Math.round(dist * (n >= 5 ? 9 : 5));
      const z = 10 - Math.round(dist * 6);
      return `<span class="bp-h" style="left:${xPct.toFixed(1)}%;bottom:${lift - 4}%;z-index:${z};--sc:${sc.toFixed(3)};--dl:${(idx * -0.45).toFixed(2)}s"><img alt="" data-h="${esc(id)}" data-sk="${Number(kit) || 0}"></span>`;
    }).join('')}</div>`;
  };
  const titlePlate = (id) => { const t = titleOf(id); return `<div class="bp-title-plate r-${t?.rar || 'epic'}"><b>★ ${esc(t?.name || String(id).toUpperCase())} ★</b></div>`; };
  // Shared showcase for Battle Pass cards and unlock celebration cards. cvCls picks which animation loop owns the canvas.
  const rewardStage = (kind, id, sw, ico, cvCls, plateApex = false) => {
    if (kind === 'trail' || kind === 'stunfx') return `<canvas class="${cvCls}" width="210" height="68" data-fk="${kind}" data-fid="${esc(id)}"></canvas>`;
    if (kind === 'charm') return `<div class="bp-charm"><img alt="" data-ch="${esc(id)}"></div>`;
    if (kind === 'title') return id === 'apex' && !plateApex ? `<canvas class="${cvCls}" width="210" height="68" data-fk="apex" data-fid="${esc(id)}"></canvas>` : titlePlate(id);
    if (kind === 'pack' && HERO_PACKS[id]) {
      const pk = HERO_PACKS[id];
      const list = pk.lineup || pk.heroes.map((h) => [h, 0]);
      return heroLineupHtml(list);
    }
    if (kind === 'skin') {
      if (SPECIAL_SKINS[id]) return fanHtml(SPECIAL_SKINS[id].preview || [[SPECIAL_SKINS[id].hero, SPECIAL_SKINS[id].kit]]);
      const kit = Number(String(id).split('-')[1]) || 1;
      return fanHtml((SKIN_FAN[kit] || []).map((h) => [h, kit]));
    }
    return `<div class="bp-ico" style="background:${sw || '#19e3ff'}">${ico || '★'}</div>`;
  };
  const bpStage = (t) => rewardStage(t.kind, t.id, t.sw, t.ico, 'bp-cv');
  const enforceUnlockPolicy = () => {
    const accountState = flow.account?.getState?.();
    if (!accountState?.booted) return false;
    setAdminRole(accountState.member?.role === 'Administrator');
    setServerUnlocks(accountState.serverUnlocks);
    const s = loadRecords();
    const granted = Boolean(accountState.member?.allUnlocksGranted);
    if (Boolean(s.freePlay) !== granted) setFreePlay(granted);
    let dirty = false;
    if (!isUnlocked('trail', S.trail)) { S.trail = 'team'; dirty = true; }
    if (!isUnlocked('stunfx', S.stunfx)) { S.stunfx = 'stars'; dirty = true; }
    if (!isUnlocked('charm', S.charm)) { S.charm = 'arrow'; dirty = true; }
    if (!hero(S.hero) || !isHeroUnlocked(S.hero)) { S.hero = 'protagonist-a'; dirty = true; }
    for (const id of Object.keys(S.kits || {})) {
      if (!isSkinUnlocked(hero(id), S.kits[id])) { delete S.kits[id]; dirty = true; }
    }
    if (S.title && !isUnlocked('title', S.title)) { S.title = 'rookie'; dirty = true; }
    if (dirty) {
      try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* ignore */ }
    }
    return dirty;
  };
  const fillRecords = () => {
    enforceUnlockPolicy();
    const s = loadRecords(), pp = passProgress(), free = hasFreePlay();
    $$('.rx-tier').forEach((el) => { el.textContent = `TIER ${pp.tier}/${pp.maxTier}`; });
    $$('.rx-bar i').forEach((el) => { el.style.width = `${pp.pct}%`; });
    $$('.rx-num').forEach((el) => { el.textContent = pp.tier >= pp.maxTier ? `${pp.xp.toLocaleString()} XP · MAX` : `${pp.into}/${pp.needed} XP`; });

    // Tab 1: 32-Tier Visual Battle Pass Track — live trail/stun canvases, hero-pack & special-skin portrait fans, title plates & the mythic Tier 32 trophy
    const bpGrid = $('.bp-grid');
    bpGrid.innerHTML = PASS_TIERS.map((t) => {
      const earned = pp.tier >= t.tier, open = earned || free, locked = !open;
      const next = !earned && t.tier === pp.tier + 1;
      const rar = bpRarity(t);
      const pill = earned ? '✓ EARNED' : free ? 'FREE PLAY' : `🔒 TIER ${t.tier}`;
      const st = earned ? 'UNLOCKED' : free ? 'FREE PLAY · UNLOCKED' : next ? 'NEXT REWARD' : `REACH TIER ${t.tier}`;
      const kindLbl = bpKindLbl(t);
      return `<div class="bp-card r-${rar}${earned ? ' done' : free ? ' free' : ' locked'}${next ? ' next' : ''}" tabindex="0" data-tier="${t.tier}" title="${esc(t.name)}${locked ? ' · ' + esc(unlockHint(t.kind, t.id) || `Battle Pass Tier ${t.tier}`) : ''}">
        <div class="bp-top"><span class="bp-t">TIER ${t.tier}</span><span class="bp-rar">${BP_RAR[rar]}</span></div>
        <div class="bp-stage">${bpStage(t)}${next ? '<span class="bp-nx">NEXT UP</span>' : ''}<span class="bp-pill">${pill}</span></div>
        <div class="bp-meta"><b class="bp-nm">${esc(t.name)}</b><small class="bp-st">${esc(kindLbl)} · ${st}</small></div>
      </div>`;
    }).join('');
    $$('.bp-cv', bpGrid).forEach((cv) => drawFxCard(cv, 0.8));
    fillCharmImgs(bpGrid);
    $$('.bp-skins img, .bp-heroes img', bpGrid).forEach((im) => {
      portrait(im.dataset.h, Number(im.dataset.sk)).then((u) => { if (u && im.isConnected) { im.src = u; im.classList.add('in'); } });
    });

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
      return `<div class="rb${done ? ' done' : ''}" tabindex="0">
        <div class="rb-t"><b>${done ? '✓' : '◇'} ${b.name}</b><span>+${b.xp} XP</span></div>
        <small>${b.desc}</small>
        <div class="rb-bar"><i style="width:${pct}%"></i></div>
        <em>🎁 ${b.unlock.label} · ${done ? 'DONE' : `${curV}/${b.goal}`}</em>
      </div>`;
    }).join('');

    // Tab 3: Dedicated Spacious Match History (up to 30 matches!)
    $('.rec-hist').innerHTML = s.history.length
      ? s.history.map((h) => `<div class="rh ${h.won ? 'w' : 'l'}" tabindex="0"><b>${h.won ? 'WIN' : 'LOSS'}</b><strong>${Number(h.scoreA) || 0}–${Number(h.scoreB) || 0}</strong><span>${esc(h.map)} · ${esc(h.lvl)}</span><em>${h.passes ? h.passes + 'P ' : ''}${h.stuns ? h.stuns + 'S ' : ''}${h.fastest ? h.fastest + ' m/s ' : ''}${h.longest ? h.longest + 'm' : ''}</em></div>`).join('')
      : '<div class="rh empty">Finish a Solo or Online match to start building your Match History &amp; Battle Pass XP!</div>';
    setRecTab(recTab);
  };
  const refresh = () => {
    const h = hero(S.hero);
    $$('.hn').forEach((e) => { e.textContent = h.name.toUpperCase(); });
    const lkNm = $('.lk-nm'); if (lkNm) lkNm.textContent = lkName();
    syncTitles();
    $$('.seg[data-k]').forEach((sg) => { const k = sg.dataset.k; $$('button', sg).forEach((b) => b.classList.toggle('on', String(S[k]) === b.dataset.v)); });
    markChips();
    $$('.fmt-box').forEach((el) => { el.dataset.mm = S.matchMode; });
    const curMp = flow.maps.find((m) => m.id === S.map);
    $('.tip.mp').textContent = curMp ? curMp.tip : '';
    const smdNm = $('.smd-nm'); if (smdNm && curMp) smdNm.textContent = curMp.name;
    if (curMp) {
      const traits = {
        goal: curMp.gw >= 3.0 ? 'WIDE' : curMp.gw <= 2.55 ? 'TIGHT' : 'STD',
        tunnels: curMp.tunnels === false ? 'OPEN' : 'ON',
        shield: curMp.barrMode === 'none' ? 'NONE' : curMp.barrMode === 'split' ? 'SPLIT' : curMp.barrMode === 'midgate' ? 'MIDGATE' : curMp.barrW >= 5 ? 'WIDE' : 'STD',
      };
      $$('.setup .trait').forEach((el) => { const b = $('b', el); if (b && traits[el.dataset.t]) b.textContent = traits[el.dataset.t]; });
    }
    drawMapPreview(S.map);
    $$('.grid .tile').forEach((t) => { t.classList.toggle('on', t.dataset.id === S.hero); t.classList.toggle('viewing', t.dataset.id === lkView); });
  };

  // ---------------------------------------------------------------- locker grid: lazy-loads ONLY visible tiles via IntersectionObserver so opening Hero Locker is instant & butter-smooth!
  const grid = $('.grid');
  const filled = new Map(); // tile -> the outfit its portrait shows (each hero keeps its own pick)
  const loadTile = (t) => {
    const id = t.dataset.id, kit = kitOf(id);
    if (filled.get(id) === kit) return;
    filled.set(id, kit);
    portrait(id, kit).then((u) => { if (u && kitOf(id) === kit && t.isConnected) { const im = $('img', t); im.src = u; im.classList.add('in'); } });
  };
  const tileIO = new IntersectionObserver((ents) => {
    if (screen !== 'locker') return;
    for (const e of ents) if (e.isIntersecting) loadTile(e.target);
  }, { root: grid, rootMargin: '120px 0px' });
  // Featured Friends Crew on top, then ALL HEROES: unlocked A–Z (fresh unlocks glow NEW), then a LOCKED · N divider and the locked pack heroes A–Z.
  const tileHtml = (h, cls, fresh) => {
    const lk = !isHeroUnlocked(h.id), nw = !lk && fresh.has(h.id), rar = heroRar(h);
    const c = `tile${cls} r-${rar}${lk ? ' locked' : ''}${nw ? ' is-new' : ''}${h.id === S.hero ? ' on' : ''}${h.id === lkView ? ' viewing' : ''}`;
    return `<button class="${c}" data-id="${esc(h.id)}" title="${esc(lk ? heroUnlockHint(h.id) : `${h.name} · ${TITLE_RAR[rar] || 'BASIC'}`)}"><div class="ph"><img alt=""></div>${nw ? '<i class="tile-new">NEW</i>' : ''}${lk ? '<i class="tile-lock" aria-hidden="true">🔒</i>' : '<i class="tile-chk" aria-hidden="true">✓</i>'}<span>${esc(h.name)}</span></button>`;
  };
  let gridSig = '';
  const gridSigOf = () => JSON.stringify([HEROES.filter((h) => isHeroUnlocked(h.id)).map((h) => h.id), getNewHeroes()]);
  const markTiles = () => $$('.tile', grid).forEach((t) => { t.classList.toggle('on', t.dataset.id === S.hero); t.classList.toggle('viewing', t.dataset.id === lkView); });
  function renderHeroGrid() {
    const sig = gridSigOf();
    if (sig === gridSig) { markTiles(); return; }
    gridSig = sig;
    const fresh = new Set(getNewHeroes());
    const open = REST.filter((h) => isHeroUnlocked(h.id)), locked = REST.filter((h) => !isHeroUnlocked(h.id));
    const top = grid.scrollTop;
    clearTimeout(hoverT); hover.detach(); tileIO.disconnect(); filled.clear();
    grid.innerHTML = (FRIENDS.length ? `<div class="lk-feat">
      <div class="lk-feat-hd"><span class="lk-feat-eb">★ FEATURED · FRIENDS CREW</span><small>${FRIENDS.length} HEROES</small></div>
      <div class="lk-feat-grid">${FRIENDS.map((h) => tileHtml(h, ' feat-tile', fresh)).join('')}</div>
    </div>
    <div class="lk-sep"><span>ALL HEROES</span></div>` : '')
      + open.map((h) => tileHtml(h, '', fresh)).join('')
      + (locked.length ? `<div class="lk-sep locked-sep"><span>LOCKED · ${locked.length}</span></div>` + locked.map((h) => tileHtml(h, '', fresh)).join('') : '');
    for (const t of $$('.tile', grid)) tileIO.observe(t);
    grid.scrollTop = top;
    if (screen === 'locker') fillTiles();
  }
  // clear a NEW highlight in place (no grid rebuild) the moment the hero is picked
  const seeHero = (id) => {
    if (!getNewHeroes().includes(id)) return;
    for (const t of $$('.tile', grid)) if (t.dataset.id === id) { t.classList.remove('is-new'); $('.tile-new', t)?.remove(); }
    markHeroSeen(id);
    if (gridSig) gridSig = gridSigOf();
  };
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

  // ---------------------------------------------------------------- post-match Battle Pass unlock celebration cards (float top-right from Recap -> Home until dismissed)
  const ulDock = document.createElement('div'); ulDock.className = 'fe-unlocks'; ulDock.setAttribute('aria-live', 'polite');
  root.appendChild(ulDock);
  const UL_LIFE = 6800, UL_GAP = 280, UL_MAX = 4, UL_OUT = 320;
  const ulQueue = [], ulCards = new Map(); // card element -> { key, stop }
  let ulRaf = 0, ulPumpT = 0;
  const ulKit = (u) => Number(String(u.id).split('-')[1]) || 1;
  const ulKey = (u) => `${u.kind}:${u.id}`;
  const ulTick = (now) => {
    const cvs = $$('.ul-cv', ulDock);
    if (!cvs.length || screen === 'play') { ulRaf = 0; return; }
    ulRaf = requestAnimationFrame(ulTick);
    const t = now * 0.001;
    for (const cv of cvs) drawFxCard(cv, t);
  };
  const ulStage = (u) => {
    if (u.kind === 'pr') {
      const prev = u.prev ? `<small class="ul-pr-prev">PREV BEST · ${esc(u.prev)}</small>` : '<small class="ul-pr-prev">NEW CAREER BEST</small>';
      return `<div class="ul-pr-stage"><b>${esc(u.value || '')}</b>${prev}</div>`;
    }
    const pt = PASS_TIERS.find((t) => t.kind === u.kind && t.id === u.id);
    return rewardStage(u.kind, u.id, pt?.sw, pt?.ico, 'ul-cv', true);
  };
  const ulPing = (el) => {
    if (!el) return;
    el.classList.remove('ul-ping'); void el.offsetWidth; el.classList.add('ul-ping');
    setTimeout(() => el.classList.remove('ul-ping'), 2000);
  };
  // centre an item inside its own scroll pane only (never nudges the overflow-hidden .fe root)
  const ulScrollTo = (el) => {
    if (!el) return;
    let sc = el.parentElement;
    while (sc && sc !== root) {
      const oy = getComputedStyle(sc).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && sc.scrollHeight > sc.clientHeight + 1) break;
      sc = sc.parentElement;
    }
    if (!sc || sc === root) return;
    const r = el.getBoundingClientRect(), sr = sc.getBoundingClientRect();
    sc.scrollTo({ top: sc.scrollTop + (r.top - sr.top) - (sr.height - r.height) / 2, behavior: reduceMotion() ? 'auto' : 'smooth' });
  };
  const ulSel = (v) => (globalThis.CSS?.escape ? CSS.escape(String(v)) : String(v).replace(/["\\]/g, '\\$&'));
  const ulDismiss = (card) => {
    const st = ulCards.get(card);
    if (!st || card.classList.contains('out')) return;
    st.stop();
    const gap = parseFloat(getComputedStyle(ulDock).rowGap) || 0;
    card.style.marginBottom = `${-(card.offsetHeight + gap)}px`;
    card.classList.add('out');
    setTimeout(() => { card.remove(); ulCards.delete(card); ulPump(); }, UL_OUT);
  };
  const ulClear = () => {
    ulQueue.length = 0; clearTimeout(ulPumpT); ulPumpT = 0;
    for (const [card, st] of ulCards) { st.stop(); card.remove(); }
    ulCards.clear(); cancelAnimationFrame(ulRaf); ulRaf = 0;
  };
  // open the HEROES tab focused on one hero (equipped when unlocked, otherwise previewed), optionally on a given outfit, and ping its tile + chip
  const lockerFocusHero = (hid, kit = null) => {
    const h = hero(hid); if (!h) return false;
    const open = isHeroUnlocked(h.id);
    if (open) {
      S.hero = h.id;
      if (kit != null && isSkinUnlocked(h, kit)) { if (kit) S.kits[h.id] = kit; else delete S.kits[h.id]; }
      save();
    }
    show('locker'); setLkTab('heroes');
    lkView = open ? null : h.id; lkPvKit = kit != null && !(open && isSkinUnlocked(h, kit)) ? kit : null;
    if (open) seeHero(h.id);
    renderHeroGrid(); refresh(); skinChips(); fillTiles(); syncAccountAvatar();
    stage.show(viewId(), shownKit());
    requestAnimationFrame(() => {
      const tile = $(`.grid .tile[data-id="${ulSel(h.id)}"]`);
      ulScrollTo(tile); ulPing(tile); ulPing($('.skins button.on') || $('.skins button.pv'));
    });
    return true;
  };
  // deep-link: jump straight to the right Locker tab / Battle Pass tier and select the exact unlocked item
  const ulGo = (u) => {
    const fromFinal = screen === 'final';
    if (fromFinal && !flow.MENU) flow.goHome(); // leave the finished match so the recap can't reclaim the screen
    lockerFrom = fromFinal ? 'home' : (screen === 'locker' ? lockerFrom : screen);
    if (u.kind === 'pr') {
      show('records'); setRecTab('career');
      return;
    }
    if (u.kind === 'charm') {
      if (charmOk(u.id)) { S.charm = u.id; save(); }
      show('locker'); setLkTab('charm'); cosRows();
      requestAnimationFrame(() => { const c = $(`.fx-card[data-ck="charm"][data-cos="${ulSel(u.id)}"]`); ulScrollTo(c); ulPing(c); });
      return;
    }
    if (u.kind === 'title') {
      if (titleOf(u.id) && isUnlocked('title', u.id)) { S.title = u.id; save(); refresh(); }
      show('locker'); setLkTab('titles');
      requestAnimationFrame(() => { const c = $(`.title-card[data-title="${ulSel(u.id)}"]`); ulScrollTo(c); ulPing(c); });
      return;
    }
    if (u.kind === 'trail' || u.kind === 'stunfx') {
      if ((u.kind === 'trail' ? trailOk : stunOk)(u.id)) { S[u.kind] = u.id; save(); }
      show('locker'); setLkTab(u.kind); cosRows();
      requestAnimationFrame(() => {
        const c = $(`.fx-card[data-ck="${u.kind}"][data-cos="${ulSel(u.id)}"]`);
        ulScrollTo(c); ulPing(c);
      });
      return;
    }
    if (u.kind === 'pack') {
      const pk = HERO_PACKS[u.id], hid = pk?.heroes.find((id) => hero(id));
      if (hid) { lockerFocusHero(hid); return; }
      show('locker'); setLkTab('heroes');
      return;
    }
    if (u.kind === 'skin' && SPECIAL_SKINS[u.id]) {
      const sp = SPECIAL_SKINS[u.id];
      if (lockerFocusHero(sp.hero, sp.kit)) return;
    }
    if (u.kind === 'skin') {
      const kit = ulKit(u), fits = (h) => !!h && (h.skins || 1) > kit && isHeroUnlocked(h.id) && isSkinUnlocked(h, kit);
      const target = fits(hero(S.hero)) ? S.hero : (SKIN_FAN[kit] || []).find((id) => fits(hero(id))) || POOL.find(fits)?.id || S.hero;
      lockerFocusHero(target, fits(hero(target)) ? kit : null);
    }
  };
  const ulSpawn = (u) => {
    const isPr = u.kind === 'pr';
    const pt = !isPr ? PASS_TIERS.find((t) => t.kind === u.kind && t.id === u.id) : null;
    const tier = Number(u.tier) || pt?.tier || 0;
    const rar = isPr ? 'mythic' : bpRarity({ tier, kind: u.kind, id: u.id });
    const eb = isPr ? '★ NEW PERSONAL RECORD' : u.source === 'badge' ? `🏆 ${esc(u.badgeName || 'BADGE')}` : `★ TIER ${tier || '?'} UNLOCKED`;
    const kindLbl = isPr ? 'YOUR CAREER BEST' : bpKindLbl(u);
    const cta = isPr ? 'CLICK TO VIEW CAREER RECORDS →' : u.kind === 'pack' ? 'CLICK TO MEET THE CREW →' : 'CLICK TO EQUIP IN LOCKER →';
    const card = document.createElement('div');
    card.className = `ul-card r-${rar}${isPr ? ' is-pr' : ''}`;
    card.tabIndex = 0; card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `${u.name}${isPr ? ' new personal record' : ' unlocked'}. ${cta.replace(' →', '')}`);
    card.innerHTML = `<i class="ul-sheen" aria-hidden="true"></i>
      <button class="ul-x" type="button" aria-label="Dismiss">×</button>
      <div class="ul-top"><span class="ul-eb">${eb}</span><span class="ul-rar">${isPr ? 'NEW PR' : BP_RAR[rar]}</span></div>
      <div class="ul-stage">${ulStage(u)}</div>
      <div class="ul-meta"><b class="ul-nm">${esc(u.name)}</b><small class="ul-kind">${esc(kindLbl)}</small></div>
      <div class="ul-cta">${cta}</div>
      <div class="ul-timer"><i style="animation-duration:${UL_LIFE}ms"></i></div>`;
    // the life timer pauses on hover so a card never vanishes right as the player reaches for it
    let left = UL_LIFE, t0 = performance.now(), tm = setTimeout(() => ulDismiss(card), left);
    const stop = () => { clearTimeout(tm); tm = 0; };
    const hold = (on) => {
      if (card.classList.contains('out')) return;
      card.classList.toggle('hold', on);
      if (on && tm) { stop(); left = Math.max(0, left - (performance.now() - t0)); }
      else if (!on && !tm) { t0 = performance.now(); tm = setTimeout(() => ulDismiss(card), left); }
    };
    const act = (e) => {
      e.stopPropagation(); wake();
      if (card.classList.contains('out')) return;
      if (e.target.closest?.('.ul-x')) { blip(0.3); ulDismiss(card); return; }
      blip(0.55); ulDismiss(card); ulGo(u);
    };
    card.addEventListener('pointerenter', () => hold(true));
    card.addEventListener('pointerleave', () => hold(false));
    card.addEventListener('click', act);
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(e); } });
    const first = !ulCards.size;
    ulCards.set(card, { key: ulKey(u), stop });
    ulDock.appendChild(card);
    if (first) confirmSfx(); else blip(0.65);
    const cv = $('.ul-cv', card);
    if (cv) { drawFxCard(cv, 0.8); if (!ulRaf && !reduceMotion()) ulRaf = requestAnimationFrame(ulTick); }
    fillCharmImgs(card);
    $$('.bp-skins img, .bp-heroes img', card).forEach((im) => portrait(im.dataset.h, Number(im.dataset.sk)).then((src) => { if (src && im.isConnected) { im.src = src; im.classList.add('in'); } }));
  };
  const ulPump = () => {
    if (ulPumpT) return;
    const step = () => {
      ulPumpT = 0;
      if (!ulQueue.length || screen === 'play') return;
      if ([...ulCards.keys()].filter((c) => !c.classList.contains('out')).length >= UL_MAX) return; // resumes when a card leaves
      ulSpawn(ulQueue.shift());
      if (ulQueue.length) ulPumpT = setTimeout(step, UL_GAP);
    };
    ulPumpT = setTimeout(step, 0);
  };
  function celebrateUnlocks(items) {
    const list = (Array.isArray(items) ? items : [items]).filter((u) => u && u.kind && u.id != null);
    // fresh heroes / skins / titles: rebuild the Locker so NEW highlights & unlocked tiles are live before any card is clicked
    if (list.length) { renderHeroGrid(); renderTitleGrid(); if (screen === 'locker') { skinChips(); fillTiles(); } }
    for (const u of list) {
      const k = ulKey(u);
      if (ulQueue.some((q) => ulKey(q) === k) || [...ulCards].some(([c, st]) => st.key === k && !c.classList.contains('out'))) continue;
      ulQueue.push(u);
    }
    ulPump();
  }
  flow.celebrateUnlocks = celebrateUnlocks;
  onUnlockCelebration((items) => celebrateUnlocks(items));

  // ---------------------------------------------------------------- clicks
  root.addEventListener('input', (e) => {
    const rg = e.target.closest?.('input[data-vol]'); if (!rg) return;
    flow.wake?.();
    const au = flow.audio; if (!au) return;
    const k = rg.dataset.vol, v = Number(rg.value) / 100;
    if (au.muted && v > 0) au.setMuted(false);
    au.setting(k + 'Vol', v);
    if (v > 0 && !au.settings[k + 'On']) au.setting(k + 'On', true);
    syncWatchAudio();
  });
  root.addEventListener('change', (e) => { if (e.target.closest?.('input[data-vol]')) { flow.account?.syncProfile?.(); if (e.target.dataset.vol === 'sfx') blip(); } });
  root.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t || !root.contains(t) || t.dataset.ol) return;
    const playMusic = t === wMusBtn && flow.audio?.music.blocked && flow.audio.settings.musOn && flow.audio.settings.musVol >= 0.01;
    wake();
    if (playMusic) return;
    if (t.dataset.pm) { blip(0.35); setPlayMode(t.dataset.pm); return; }
    if (t.dataset.lktab) { blip(0.35); setLkTab(t.dataset.lktab); return; }
    if (t.dataset.rtab) { blip(0.35); setRecTab(t.dataset.rtab); return; }
    if (t.dataset.go) { blip(); if (t.dataset.go === 'locker') lockerFrom = screen; if (t.dataset.go === 'home' && !flow.MENU) flow.goHome(); show(t.dataset.go); return; }
    if (t.classList.contains('title-card')) {
      const id = t.dataset.title || '';
      if (!isUnlocked('title', id)) { blip(0.18); ulPing(t); return; }
      S.title = id; save(); renderTitleGrid(); syncTitles(); blip(0.35); return;
    }
    if (t.classList.contains('tile')) {
      const id = t.dataset.id;
      if (!isHeroUnlocked(id)) {
        // locked: admire on the stage only — S.hero is never touched, so a locked hero can't reach a match
        blip(0.18); lkView = id; lkPvKit = null;
        refresh(); skinChips(); stage.show(id, 0); return;
      }
      lkView = null; lkPvKit = null;
      S.hero = id; seeHero(id); save(); refresh(); skinChips(); syncAccountAvatar(); blip(0.35); stage.show(S.hero, kitOf(S.hero)); return;
    }
    if (t.dataset.hwm) { howMode = t.dataset.hwm; refreshHowControls(); blip(0.35); return; }
    if (t.dataset.act === 'gpswap') { flow.gamepad?.setSwap?.(!flow.gamepad?.swap); refreshHowControls(); blip(0.35); return; }
    if (t.dataset.cos) {
      const k = t.dataset.ck, id = t.dataset.cos, fn = k === 'trail' ? 'setTrail' : k === 'stunfx' ? 'setStun' : 'setCharm';
      if (!isUnlocked(k, id)) {
        // locked: admire it live on the 3D stage only — S is never touched, so it can't reach a match
        lkFxPv = { k, id }; cosRows(); syncLkBanner(); blip(0.18); stage[fn]?.(id); return;
      }
      lkFxPv = null; S[k] = id; save(); cosRows(); syncLkBanner(); blip(0.35); stage[fn]?.(id);
      if (k === 'charm') stage.cheer();
      return;
    }
    if (t.dataset.kit) {
      const k = Number(t.dataset.kit), id = viewId(), h = hero(id);
      if (lkView || !isSkinUnlocked(h, k)) { blip(0.18); lkPvKit = k; markChips(); syncLkBanner(); stage.show(id, k); return; }
      lkPvKit = null;
      if (k) S.kits[S.hero] = k; else delete S.kits[S.hero];
      save(); refresh(); syncLkBanner(); fillTiles(); syncAccountAvatar(); blip(0.35); stage.show(S.hero, k); return;
    }
    const sg = t.closest('.seg');
    if (sg) { const k = sg.dataset.k; S[k] = k === 'map' || k === 'matchMode' ? t.dataset.v : Number(t.dataset.v); save(); refresh(); blip(0.35); OL?.onCfg?.(); return; }
    const a = t.dataset.act; blip();
    if (OL?.act(a)) return;
    if (a === 'settings') flow.openSettings?.();
    else if (a === 'minigames') openArcade();
    else if (a === 'watch') setWatch(!watchMode);
    else if (a === 'wsfx' || a === 'wmus') {
      flow.wake?.();
      const au = flow.audio;
      if (au) {
        if (au.muted) au.setMuted(false);
        const k = a === 'wsfx' ? 'sfx' : 'mus', onK = k + 'On', volK = k + 'Vol', st = au.settings;
        const live = st[onK] && st[volK] >= 0.01;
        if (!live && st[volK] < 0.01) au.setting(volK, 0.2);
        au.setting(onK, !live);
      }
      syncWatchAudio();
    }
    else if (a === 'tolobby') { flow.goHome(); show('setup'); }
    else if (a === 'done') show(lockerFrom);
    else if (a === 'train') { unloadLocker(); enforceUnlockPolicy(); confirmSfx(); flow.startTraining({ hero: S.hero, kit: kitOf(S.hero), trail: S.trail, stunfx: S.stunfx, charm: S.charm, map: S.map, titleName: activeTitleName(), titleRar: activeTitleRar() }); show('play'); }
    else if (a === 'kick' || a === 'again') { unloadLocker(); enforceUnlockPolicy(); confirmSfx(); flow.startMatch({ hero: S.hero, kit: kitOf(S.hero), trail: S.trail, stunfx: S.stunfx, charm: S.charm, map: S.map, matchMode: S.matchMode, target: S.target, timeSec: S.timeSec, teamSize: S.teamSize, skill: S.skill, titleName: activeTitleName(), titleRar: activeTitleRar() }); show('play'); }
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

  // ---------------------------------------------------------------- the end screen (Opus 5.5 Lap 2: 3-Zone AAA Esports Broadcast Recap — Zero Scrollbars)
  let lastFlowData = null;
  const fmtClock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function drawFlow(cv, tip, goals, dur) {
    if (!cv) return;
    const box = cv.parentElement, dpr = devicePixelRatio || 1;
    const W = box.clientWidth, H = box.clientHeight;
    if (W < 20 || H < 20) return;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const P = { l: 14, r: 14, t: 16, b: 18 }, iw = W - P.l - P.r, ih = H - P.t - P.b, mid = P.t + ih / 2;
    let a = 0, b = 0;
    const tl = goals.map((gl) => {
      const pts = Number(gl.pts) || 2;
      if (gl.team === 'B') b += pts; else a += pts;
      return { t: Math.max(0, Math.min(dur, Number(gl.t) || 0)), a, b, d: a - b, gl };
    });
    const maxD = Math.max(3, ...tl.map((p) => Math.abs(p.d)));
    const X = (t) => P.l + (t / Math.max(1, dur)) * iw;
    const Y = (d) => mid - (d / maxD) * Math.max(8, ih / 2 - 4);
    // Subtle dark broadcast grid
    g.strokeStyle = '#13264a'; g.lineWidth = 1;
    for (let i = 1; i < 6; i++) { const x = P.l + (iw * i) / 6; g.beginPath(); g.moveTo(x, P.t); g.lineTo(x, P.t + ih); g.stroke(); }
    g.strokeStyle = '#264578'; g.beginPath(); g.moveTo(P.l, mid); g.lineTo(P.l + iw, mid); g.stroke();
    // Smooth ramped trajectory points
    const pts = [{ t: 0, d: 0 }];
    tl.forEach((p) => {
      const prev = pts[pts.length - 1];
      const rampT = Math.max(prev.t, p.t - Math.min(2.2, dur * 0.025));
      if (rampT > prev.t) pts.push({ t: rampT, d: prev.d });
      pts.push({ t: p.t, d: p.d });
    });
    pts.push({ t: dur, d: pts[pts.length - 1].d });
    for (const [sgn, col] of [[1, '#19e3ff'], [-1, '#ff8a1f']]) {
      g.save(); g.beginPath(); g.rect(P.l, sgn > 0 ? P.t - 4 : mid, iw, ih / 2 + 4); g.clip();
      const gr = g.createLinearGradient(0, sgn > 0 ? P.t : P.t + ih, 0, mid);
      gr.addColorStop(0, col + '66'); gr.addColorStop(1, col + '06');
      g.beginPath(); g.moveTo(X(0), mid);
      pts.forEach((p) => g.lineTo(X(p.t), Y(p.d)));
      g.lineTo(X(dur), mid); g.closePath();
      g.fillStyle = gr; g.fill();
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(X(p.t), Y(p.d)) : g.moveTo(X(p.t), Y(p.d))));
      g.strokeStyle = col; g.lineWidth = 2.2; g.shadowColor = col; g.shadowBlur = 10; g.stroke();
      g.restore();
    }
    const nodes = [];
    g.font = '700 10.5px Rajdhani, sans-serif'; g.textAlign = 'center';
    tl.forEach((p) => {
      const col = p.gl.team === 'B' ? '#ff8a1f' : '#19e3ff', x = X(p.t), y = Y(p.d);
      const isOv = !!p.gl.ov, ptsN = Number(p.gl.pts) || 2;
      g.shadowColor = isOv ? '#ffd23f' : col; g.shadowBlur = 12;
      g.fillStyle = '#050c1d'; g.strokeStyle = isOv ? '#ffd23f' : col; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, ptsN > 2 ? 6.5 : 5, 0, Math.PI * 2); g.fill(); g.stroke(); g.shadowBlur = 0;
      const tag = isOv ? '🔥' : `+${ptsN}`;
      g.fillStyle = isOv ? '#ffd23f' : col;
      g.fillText(tag, x, y + (y < mid ? -9 : 16));
      nodes.push({ x, y, p, col });
    });
    const step = dur <= 75 ? 15 : dur <= 180 ? 30 : 60;
    g.fillStyle = '#6b87b3'; g.font = '700 10px Rajdhani, sans-serif'; g.textAlign = 'center';
    for (let t = 0; t <= dur; t += step) {
      g.fillText(fmtClock(t), Math.min(W - 18, Math.max(18, X(t))), H - 3);
    }
    cv.onpointermove = (e) => {
      const bnd = cv.getBoundingClientRect(), mx = e.clientX - bnd.left, my = e.clientY - bnd.top;
      const n = nodes.find((q) => Math.hypot(q.x - mx, q.y - my) < 13);
      if (!n) { tip.hidden = true; return; }
      tip.hidden = false;
      tip.style.left = Math.max(70, Math.min(bnd.width - 70, n.x)) + 'px';
      tip.style.top = Math.max(22, n.y) + 'px';
      tip.style.borderColor = n.col;
      const gl = n.p.gl;
      tip.innerHTML = `<span style="color:${n.col}">${esc(gl.scorer || '?')}</span> · ${fmtClock(n.p.t)} · +${Number(gl.pts) || 2}${gl.ov ? ' 🔥 SOLAR' : ''}${gl.far ? ' · 3-PT' : ''} · ${n.p.a}–${n.p.b}`;
    };
    cv.onpointerleave = () => { tip.hidden = true; };
  }
  addEventListener('resize', () => {
    if (screen === 'final' && lastFlowData) drawFlow($('.ff-canvas'), $('.ff-tip'), lastFlowData.goals, lastFlowData.dur);
  });

  function fillFinal() {
    const finEl = $('.final');
    const sc = flow.G.score, on = !!flow.ONLINE, hostOn = on && (flow.ONLINE.role === 'host' || flow.ONLINE.leader), mine = on ? flow.ME().team : 'A', theirs = mine === 'A' ? 'B' : 'A', win = sc[mine] > sc[theirs];
    $('.res', finEl).textContent = win ? 'VICTORY' : 'DEFEAT';
    $('.res', finEl).className = 'res ' + (win ? 'w' : 'l');
    $('.fa', finEl).textContent = sc.A; $('.fb', finEl).textContent = sc.B;
    finEl.classList.toggle('on-net', on); finEl.classList.toggle('on-host', hostOn);
    $('.fin-home', finEl).textContent = on ? 'LEAVE' : 'HOME';

    const mt = flow.MT, meP = on ? flow.ME?.() : null, myTitle = activeTitle();
    const isMine = (w) => !!w && (on ? !!meP && w.p === meP : !!(w.human || w.p?.human));
    const psList = (flow.P || []).map((p, i) => {
      const ex = (mt.pStats || []).find((x) => x.p === p);
      if (ex) { if (p.hero) { ex.hero = p.hero; ex.kit = p.kit || 0; } return ex; }
      return { p, idx: i, team: p.team, name: p.name ? p.name.toUpperCase() : p.human ? 'YOU' : (p.callsign || `BOT ${i + 1}`), hero: p.hero || (p.human ? S.hero : POOL[i % POOL.length].id), kit: p.kit || (p.human ? kitOf(S.hero) : 0), human: !!p.human, pts: 0, goals: 0, ast: 0, passes: 0, steals: 0, saves: 0, blocks: 0, stuns: 0, jukes: 0, longs: 0, fastest: 0, longest: 0 };
    });

    // Zone 2: Time-Grounded Match Flow + Possession + 3 Key Match Highlight Chips
    const goals = mt.goals || [];
    const dur = Math.max(20, Math.ceil(mt.dur || (goals.length ? goals[goals.length - 1].t + 3 : flow.G.clock || 60)));
    const pTot = (mt.poss?.A || 0) + (mt.poss?.B || 0);
    const pa = pTot > 0.2 ? Math.round((mt.poss.A / pTot) * 100) : Math.round(((mt.pass?.A || 0) + 1) / ((mt.pass?.A || 0) + (mt.pass?.B || 0) + 2) * 100);
    $('.ff-pa', finEl).textContent = `${pa}%`; $('.ff-pb', finEl).textContent = `${100 - pa}%`;
    $('.ff-pbar .a', finEl).style.width = `${pa}%`;
    $('.ff-dur', finEl).textContent = fmtClock(dur);
    const setChip = (k, a, b, d = 0) => {
      const ems = $$(`.ffc[data-k="${k}"] em`, finEl);
      if (ems.length >= 2) { ems[0].textContent = d ? (+a || 0).toFixed(d) : String(Math.round(a || 0)); ems[1].textContent = d ? (+b || 0).toFixed(d) : String(Math.round(b || 0)); }
    };
    setChip('three', mt.long?.A || 0, mt.long?.B || 0);
    setChip('shot', mt.fastest?.A || 0, mt.fastest?.B || 0);
    setChip('long', mt.longest?.A || 0, mt.longest?.B || 0, 1);
    lastFlowData = { goals, dur };
    requestAnimationFrame(() => drawFlow($('.ff-canvas', finEl), $('.ff-tip', finEl), goals, dur));

    // Zone 3: Distinct Inline Hero Awards (MVP / PLAYMAKER / CLUTCH) + Both-Teams Hero Box Scores + Team Totals Footer
    const taken = new Set();
    const pickAw = (fn) => {
      const cands = psList.filter((x) => !taken.has(x));
      if (!cands.length) return null;
      const best = cands.reduce((a, b) => (!a || fn(b) > fn(a) ? b : a), null);
      if (best) taken.add(best);
      return best;
    };
    const mvp = pickAw((x) => x.pts * 10 + (x.ast || 0) * 4 + x.passes * 1.5 + (x.steals || 0) * 2.5 + (x.saves || 0) * 3 + x.stuns * 2 + (x.team === (sc.A >= sc.B ? 'A' : 'B') ? 5 : 0));
    const playmaker = pickAw((x) => (x.ast || 0) * 8 + x.passes * 3 + (x.steals || 0) * 2);
    const clutch = pickAw((x) => (x.saves || 0) * 6 + (x.blocks || 0) * 5 + (x.steals || 0) * 4 + x.stuns * 3 + x.jukes * 2);
    const awMap = new Map();
    if (mvp) awMap.set(mvp, 'mvp');
    if (playmaker) awMap.set(playmaker, 'play');
    if (clutch) awMap.set(clutch, 'clutch');
    const AWL = { mvp: '👑 MVP', play: '⚡ PLAYMAKER', clutch: '🛡️ CLUTCH' };

    const COLS = ['pts', 'ast', 'passes', 'steals', 'saves', 'blocks', 'jukes', 'stuns'];
    ['A', 'B'].forEach((tm) => {
      const bx = $(`.fin-box.t${tm}`, finEl);
      const list = psList.filter((p) => p.team === tm).sort((a, b) => (b.pts - a.pts) || ((b.ast || 0) - (a.ast || 0)) || (b.passes - a.passes)).slice(0, 4);
      const top = Object.fromEntries(COLS.map((k) => [k, Math.max(0, ...list.map((p) => p[k] || 0))]));
      $('.fb-body', bx).innerHTML = list.map((p) => {
        const me = isMine(p), a = awMap.get(p);
        const hId = p.hero || (me ? S.hero : POOL[0].id), hKit = p.kit || (me ? kitOf(S.hero) : 0);
        const tt = me && myTitle ? `<small class="r-${myTitle.rar}">${myTitle.rar === 'legend' || myTitle.rar === 'mythic' ? '✦ ' : ''}${esc(myTitle.name)}${myTitle.rar === 'legend' || myTitle.rar === 'mythic' ? ' ✦' : ''}</small>` : '';
        return `<div class="fb-pr${me ? ' me' : ''}${a ? ' aw-' + a : ''}">
          <div class="fb-who"><img data-h="${esc(hId)}" data-k="${Number(hKit) || 0}" alt="">
            <div class="fb-nm"><b><span>${esc(p.name)}</span>${me ? '<span class="fb-you">YOU</span>' : ''}${a ? `<span class="fb-aw ${a}">${AWL[a]}</span>` : ''}</b>${tt}</div>
          </div>${COLS.map((k) => { const v = p[k] || 0; return `<i class="${!v ? 'z' : v === top[k] && list.length > 1 ? 'top' : ''}">${v}</i>`; }).join('')}</div>`;
      }).join('');
      const teamTotals = COLS.map((k) => {
        if (k === 'pts') return sc[tm] ?? list.reduce((s, p) => s + (p[k] || 0), 0);
        const sum = list.reduce((s, p) => s + (p[k] || 0), 0);
        const mtKey = k === 'passes' ? 'pass' : k === 'steals' ? 'steal' : k === 'saves' ? 'save' : k === 'blocks' ? 'block' : k === 'jukes' ? 'juke' : k === 'stuns' ? 'stun' : null;
        return mtKey ? Math.max(sum, mt[mtKey]?.[tm] || 0) : sum;
      });
      $('.fb-tot', bx).innerHTML = `<b>TEAM TOTAL</b>${teamTotals.map((v) => `<i>${v}</i>`).join('')}`;
      $$('img[data-h]', bx).forEach((im) => portrait(im.dataset.h, Number(im.dataset.k), true).then((u) => { if (u && im.isConnected) im.src = u; }));
    });

    const lv = LEVELS.find((l) => l.id === flow.CFG.skillUp) || LEVELS.find((l) => l.id === fixSkill(flow.CFG.skillUp)) || LEVELS[1], mp = flow.maps.find((m) => m.id === flow.MAP), ts = Number(flow.CFG.teamSize) || 4;
    $('.cfgline', finEl).textContent = `${on ? 'ONLINE · ' : ''}${mp ? mp.name : 'CLASSIC'} · ${fmtLabel(flow.CFG)} · ${ts}v${ts} · ${lv.name} BOTS`;

    // Persistent local-player records + clean XP/Tier pill + floating Celebration Cards for Unlocks & YOUR New Personal Records!
    const myStat = psList.find(isMine);
    const rec = recordMatch({
      won: win, pts: sc[mine], oppPts: sc[theirs],
      longestGoal: mt.longest?.[mine] || 0, fastestShot: mt.fastest?.[mine] || 0,
      stuns: mt.stun?.[mine] || 0, passes: mt.pass?.[mine] || 0, longs: mt.long?.[mine] || 0,
      myPts: myStat?.pts || 0, myLongest: myStat?.longest || 0, myFastest: myStat?.fastest || 0,
      myStuns: myStat?.stuns || 0, myPasses: myStat?.passes || 0, myLongs: myStat?.longs || 0,
      mySaves: myStat?.saves || 0, myJukes: myStat?.jukes || 0,
      ovGoals: goals.filter((gl) => gl.team === mine && gl.ov && (!myStat || gl.scorer === myStat.name)).length,
      map: flow.MAP, mapName: mp ? mp.name : 'CLASSIC', lvl: lv.name, skill: flow.CFG.skillUp, hero: hero(S.hero)?.name || S.hero,
    });
    $('.fp-xp', finEl).textContent = `+${(rec.gainedXp || 0).toLocaleString()} XP`;
    const t0 = rec.tierNow ?? rec.tierFrom ?? 1, t1 = rec.tierTo ?? Math.min(MAX_TIER, t0 + 1);
    $('.fp-tier', finEl).innerHTML = t1 > t0 ? `TIER <b class="fp-a">${t0}</b> → <b class="fp-b">${t1}</b>` : `TIER <b class="fp-a">${t0}</b> MAX`;
    requestAnimationFrame(() => { $('.fp-bar i', finEl).style.width = `${Math.round((rec.tierPct ?? 0) * 100)}%`; });
    const prN = rec.newRecords.length;
    $('.fp-pr', finEl).hidden = !prN;
    if (prN) $('.fp-pr', finEl).innerHTML = `★ <b>${prN}</b> NEW PR${prN === 1 ? '' : 's'}`;
    if (prN) {
      celebrateUnlocks(rec.newRecords.slice(0, 3).map((r) => ({ kind: 'pr', id: r.id, name: r.label, value: r.value, prev: r.prev })));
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
  mountGamepadNav(flow);
  OL = mountOnline({ flow, root, host, $, $$, S: () => S, kitOf, show, save, refresh, LEVELS, TARGETS, TIMES, SIZES, fixSkill, fmtLabel, drawMapPreview, titleName: activeTitleName, titleRar: activeTitleRar });
  const MG = mountMiniGames(host, {
    onClose: () => { arcadeOpen = false; autoSfx(); flow.setArenaPaused?.(false); if (screen === 'records') fillRecords(); },
    getPlayerName: () => localStorage.getItem('ll-name') || 'PLAYER',
    setPlayerName: (nm) => { try { localStorage.setItem('ll-name', nm); } catch { /* ignore */ } flow.account?.syncProfile?.(); },
  });
  const openArcade = (id) => { unloadLocker(); flow.setArenaPaused?.(true); arcadeOpen = true; flow.wake?.(); autoSfx(); MG.open(id || null); };
  window.__openMiniGames = openArcade;
  const mgDot = $('.mg-dot'), olDot = $('.ol-dot'), pmDot = $('.pm-dot');
  setInterval(() => {
    if (mgDot) { const n = MG.liveCount; mgDot.hidden = n <= 0; if (n > 0) mgDot.textContent = `● ${n}`; }
    const oc = OL ? OL.openCount : 0;
    if (olDot) { olDot.hidden = oc <= 0; if (oc > 0) olDot.textContent = `● ${oc} OPEN`; }
    if (pmDot) { pmDot.hidden = oc <= 0; if (oc > 0) pmDot.textContent = String(oc); }
  }, 1500);

  // Guest Cookie, Passkey Account & Admin Control Center
  const collectProfile = () => {
    let name = '';
    try { name = localStorage.getItem('ll-name') || ''; } catch { /* ignore */ }
    return {
      name: name || undefined,
      settings: flow.getGameSettings ? flow.getGameSettings() : undefined,
      loadout: { hero: S.hero, kits: S.kits, trail: S.trail, stunfx: S.stunfx, charm: S.charm, map: S.map, target: S.target, matchMode: S.matchMode, timeSec: S.timeSec, teamSize: S.teamSize, skill: S.skill, title: S.title },
      records: loadRecords(),
    };
  };
  const syncAccountAvatar = () => {
    if (!peekAllowed || screen === 'play') return;
    const id = S.hero, k = kitOf(id);
    portrait(id, k, true).then((u) => { if (u && S.hero === id && kitOf(id) === k) account.setAvatar(u); });
  };
  const applyProfile = (prof) => {
    if (!prof || typeof prof !== 'object') return;
    if (typeof prof.name === 'string' && prof.name.trim()) {
      try { localStorage.setItem('ll-name', prof.name.trim().slice(0, 14)); } catch { /* ignore */ }
      const nmIn = $('.in.nm'); if (nmIn) nmIn.value = prof.name.trim().slice(0, 14);
    }
    if (prof.settings && flow.applyGameSettings) flow.applyGameSettings(prof.settings);
    if (prof.loadout && typeof prof.loadout === 'object') {
      const l = prof.loadout;
      if (l.kits && typeof l.kits === 'object') {
        const kits = { ...S.kits };
        for (const [id, v] of Object.entries(l.kits)) { const h = hero(id), k = Number(v); if (h && k > 0 && k < (h.skins || 1)) kits[id] = k; }
        S.kits = kits;
      }
      const lh = typeof l.hero === 'string' ? migrateHero(l.hero, S.kits) : '';
      if (lh && POOL.some((h) => h.id === lh)) S.hero = lh;
      if (l.trail && trailOk(l.trail)) S.trail = l.trail;
      if (l.stunfx && stunOk(l.stunfx)) S.stunfx = l.stunfx;
      if (l.charm && charmOk(l.charm)) S.charm = l.charm;
      if (typeof l.title === 'string' && titleOf(l.title)) S.title = l.title;
      if (l.map && flow.maps.some((m) => m.id === l.map)) S.map = l.map;
      if (TARGETS.includes(Number(l.target))) S.target = Number(l.target);
      if (l.matchMode === 'time' || l.matchMode === 'score') S.matchMode = l.matchMode;
      if (TIMES.includes(Number(l.timeSec))) S.timeSec = Number(l.timeSec);
      if (SIZES.includes(Number(l.teamSize))) S.teamSize = Number(l.teamSize);
      if (l.skill != null && fixSkill(l.skill) != null) S.skill = fixSkill(l.skill);
      try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* ignore */ }
    }
    if (prof.records && typeof prof.records === 'object') hydrateRecords(prof.records);
    enforceUnlockPolicy();
    lkView = null; lkPvKit = null;
    refresh();
    renderHeroGrid(); renderTitleGrid();
    syncAccountAvatar();
    if (screen === 'pass' || screen === 'records') fillRecords();
    if (screen === 'locker') { skinChips(); cosRows(); fillTiles(); if (lkTab !== 'stunfx') stage.show(S.hero, kitOf(S.hero)); applyLkFx(); }
    if (screen === 'home' && peekAllowed && !watchMode) peek.show(S.hero, kitOf(S.hero));
  };
  const account = flow.account = createAccountController({
    setOv: flow.setOv || document.querySelector('.setov'),
    collectProfile,
    applyProfile,
    onIdentityChange: (st) => {
      if (st?.member?.name) {
        try { localStorage.setItem('ll-name', st.member.name.slice(0, 14)); } catch { /* ignore */ }
        const nmIn = $('.in.nm'); if (nmIn) nmIn.value = st.member.name.slice(0, 14);
      }
      const changedLoadout = enforceUnlockPolicy();
      refresh(); renderHeroGrid(); renderTitleGrid();
      if (screen === 'pass' || screen === 'records') fillRecords();
      if (screen === 'locker') {
        skinChips(); cosRows(); fillTiles(); syncLkBanner();
        if (changedLoadout && lkTab !== 'stunfx') stage.show(viewId(), shownKit());
        applyLkFx();
      }
      if (changedLoadout) {
        syncAccountAvatar();
        if (screen === 'home' && peekAllowed && !watchMode) peek.show(S.hero, kitOf(S.hero));
      }
      OL?.syncGate?.();
    },
    openSettings: (tab) => flow.openSettings?.(tab),
  });
  account.mountHomePill($('.home-util'));
  onRecordsChange(() => account.syncProfile());
  const nmIn = $('.in.nm');
  if (nmIn) nmIn.addEventListener('change', () => account.syncProfile());
  account.boot();

  setInterval(tick, 100);
  renderHeroGrid(); renderTitleGrid();
  refresh(); show(flow.MENU ? 'home' : 'play'); tick();
  // Portraits now render ONLY on demand (when you open Hero Locker or Setup) — never blocking Home or live gameplay after page load!
  return {
    onReady() {
      if (peekAllowed) return;
      peekAllowed = true;
      syncAccountAvatar();
      if (screen === 'home' && !watchMode) { peek.start(); peek.show(S.hero, kitOf(S.hero)); }
    },
  };
}
