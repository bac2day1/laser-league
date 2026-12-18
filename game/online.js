// Online play: browse open games, host a room (Passkey account required) or join one (open rooms straight in, locked rooms with the 4-letter room code), pick teams and ready up in the lobby, then play together (1v1 up to 4v4, bots fill every empty seat).
// Live matches can be joined mid-game: an open bot seat is taken over, otherwise up to 2 spectators can watch and claim a seat when one opens.
// The dedicated game server (serve.mjs) runs the match; every player streams stick, aim and button presses. The lobby itself is kept in step by the host's browser.
// The room code doubles as the passcode: it is never exposed in the public games list, where rooms are identified by an opaque rid.
import { HEROES } from '../shared/kkroster.js';
import { portrait } from './heroview.js';
import { trailOk, stunOk, charmOk, randTrail, randStun, randCharm } from './cosmetics.js';

const NAME_KEY = 'll-name';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [b[i], b[j]] = [b[j], b[i]]; } return b; };
const cleanName = (s) => String(s ?? '').replace(/[^\w .\-!?]/g, '').trim().slice(0, 14) || 'PLAYER';
const cleanText = (s, n) => String(s ?? '').replace(/[^\w .\-!?]/g, '').slice(0, n);
const heroOf = (id) => HEROES.find((h) => h.id === id) || HEROES[0];
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const SIG = '<i class="sig"><b></b><b></b><b></b><b></b></i>';
// live round-trip quality: <35 EXCELLENT (4 bars) · <80 GOOD (3) · <150 FAIR (2) · otherwise HIGH (1)
const pingQ = (ms) => (ms == null ? { q: 'none', label: 'OFFLINE' } : ms < 35 ? { q: 'ex', label: 'EXCELLENT' } : ms < 80 ? { q: 'good', label: 'GOOD' } : ms < 150 ? { q: 'fair', label: 'FAIR' } : { q: 'high', label: 'HIGH' });
const pingPill = (full) => `<span class="ping-pill live q-none${full ? ' full' : ''}" title="Live round-trip time to the game server">${SIG}<span class="pp-tx">— ms</span></span>`;

export const onlineMarkup = ({ maps, back, locker, sizeSeg, diffSeg, fmtBox }) => `
    <section class="scr lobby" data-n="lobby">
      <div class="card lb-card">
        <header class="lb-head">
          <div class="lb-ttl">
            <small class="lb-eyebrow">ONLINE LOBBY</small>
            <input class="in lb-name host-only" maxlength="24" placeholder="ROOM NAME" autocomplete="off" spellcheck="false" aria-label="Room name" title="Rename your room">
            <h2 class="lb-name-t client-only">ARENA</h2>
          </div>
          <div class="lb-meta">
            <button class="lb-code" data-ol="copycode" title="Copy room code"><small>ROOM CODE</small><b>----</b><i class="lb-cp">⧉</i></button>
            <button class="lb-lock lb-lockbtn host-only" data-ol="lock" aria-pressed="false" title="Click to toggle: Locked requires the 4-letter Room Code to join">🔓 OPEN</button>
            <span class="lb-lock client-only">🔓 OPEN</span>
            <button class="lb-list host-only" data-ol="list" title="Show or hide this room in the public games list"><i></i><span>LISTED</span></button>
            ${pingPill(false)}
          </div>
        </header>
        <div class="lb-body">
          <div class="teams">
            <div class="col tma"><div class="col-h"><h3>CYAN</h3><small class="col-n">0 / 4</small></div><div class="seats"></div><button class="b sm" data-ol="team" data-team="A"><span>JOIN CYAN</span></button></div>
            <div class="col tmb"><div class="col-h"><h3>ORANGE</h3><small class="col-n">0 / 4</small></div><div class="seats"></div><button class="b sm" data-ol="team" data-team="B"><span>JOIN ORANGE</span></button></div>
          </div>
          <aside class="lb-side">
            <div class="lb-court">
              <div class="lbc-h"><small>SELECTED COURT</small><b class="lb-court-nm">CLASSIC</b></div>
              <canvas class="map-ov" width="460" height="216"></canvas>
              <div class="lb-line"></div>
            </div>
            <div class="lb-cfg host-only">
              <div class="seg lb-maps" data-k="map">${maps.map((m) => `<button data-v="${m.id}">${m.name}</button>`).join('')}</div>
              <div class="lb-row"><span class="lab">SQUAD</span>${sizeSeg()}</div>
              <div class="lb-row lb-fmt"><span class="lab">FORMAT</span>${fmtBox()}</div>
              <div class="lb-row"><span class="lab">BOTS</span>${diffSeg()}</div>
              <div class="lb-row"><span class="lab">NETWORK</span><div class="seg" role="group" aria-label="Match network">
                <button data-ol="network" data-network="web" title="Internet or mixed connections · 30 updates per second">WEB</button>
                <button data-ol="network" data-network="lan" title="Everyone on the same local network · 60 updates per second">LAN</button>
              </div></div>
            </div>
            <div class="lb-sum client-only"></div>
          </aside>
        </div>
        <div class="lb-addr"></div>
        <footer class="acts lb-acts">
          <button class="b sm" data-ol="leave">${back}<span>LEAVE</span></button>
          <button class="b sm" data-go="locker">${locker}<span>HERO LOCKER</span></button>
          <button class="b sm" data-ol="copy"><span>COPY INVITE</span></button>
          <span class="lb-sp"></span>
          <button class="b sm lb-ready" data-ol="ready" aria-pressed="false"><span>✓ READY</span></button>
          <span class="lb-rc host-only">0/1 READY</span>
          <button class="b big host-only" data-ol="start"><span>KICK OFF</span></button>
          <div class="waitline client-only">WAITING FOR THE HOST</div>
        </footer>
      </div>
    </section>`;

export function mountOnline(ctx) {
  const { flow, root, $, $$, S, kitOf, show, save, refresh, LEVELS, TARGETS, TIMES, SIZES, fixSkill, fmtLabel } = ctx;
  const hostEl = ctx.host || root.parentElement || document.body;
  let ws = null, net = null, pollT = 0, drawSig = '', pickSig = '', metaSig = '', roomsSig = '', toastT = 0, openCount = 0, pingMs = null, pingBusy = false, curScreen = 'home', passFor = null, metaT = 0, claimT = 0;
  let knownRooms = [];
  const toastEl = document.createElement('div'); toastEl.className = 'fe-toast'; toastEl.hidden = true; root.appendChild(toastEl);
  // spectator HUD: lives beside the front end (which is hidden during play), only shown while watching a live match
  const specEl = document.createElement('div'); specEl.className = 'fe-specbar'; specEl.hidden = true; specEl.setAttribute('role', 'status');
  specEl.innerHTML = '<span class="sb-eye" aria-hidden="true">👁</span><span class="sb-tx"><small>SPECTATING</small><i aria-hidden="true">·</i><b class="sb-room">ARENA</b></span><button class="sb-claim" data-ol="claim" hidden><span>⚡ SEAT OPEN — JOIN AS PLAYER</span></button><button class="sb-leave" data-ol="specleave"><span>LEAVE</span></button>';
  hostEl.appendChild(specEl);
  specEl.addEventListener('mousedown', (e) => e.preventDefault()); // keep keyboard focus on the match
  // every element is looked up defensively: a missing node falls back to a detached stand-in so the front end always boots
  const find = (sel, scope) => { try { return (scope || root).querySelector(sel); } catch { return null; } };
  const need = (sel, scope, tag = 'div') => find(sel, scope) || document.createElement(tag);
  const setupEl = need('.setup'), lobbyEl = need('.lobby');
  const PASS_HTML = '<div class="op-box"><b class="op-t">🔒 ENTER ROOM CODE</b><small class="op-room"></small><input class="in op-in" maxlength="4" placeholder="XXXX" autocomplete="off" spellcheck="false" aria-label="4-letter room code"><div class="op-err" role="alert"></div><div class="op-acts"><button class="b sm" data-ol="passno"><span>CANCEL</span></button><button class="b big" data-ol="passok"><span>JOIN ROOM</span></button></div></div>';
  const passEl = find('.ol-pass', setupEl) || (() => { const d = document.createElement('div'); d.className = 'ol-pass'; d.hidden = true; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.innerHTML = PASS_HTML; (find('.ol-pane', setupEl) || setupEl).appendChild(d); return d; })();
  if (!find('.op-in', passEl)) passEl.innerHTML = PASS_HTML;
  const nameIn = need('.nm', setupEl, 'input'), codeIn = need('.code', setupEl, 'input'), olmsg = need('.olmsg', setupEl), joinBtn = need('[data-ol=join]', setupEl, 'button'), nameBar = nameIn.closest('.pa-namebar, .ol-me');
  const passIn = need('.op-in', passEl, 'input'), passErr = need('.op-err', passEl), passOk = need('[data-ol=passok]', passEl, 'button'), passRoom = need('.op-room', passEl);
  const lbName = need('.lb-name', lobbyEl, 'input');
  const storedName = () => {
    try { const v = localStorage.getItem(NAME_KEY); if (v) return v; } catch { /* storage may be blocked */ }
    const m = /(?:^|;\s*)ll-name=([^;]*)/.exec(document.cookie || ''); if (!m) return '';
    try { return decodeURIComponent(m[1]); } catch { return m[1]; }
  };
  nameIn.value = storedName();
  const signedIn = () => !!flow.account?.isSignedIn?.();
  const memberName = () => (signedIn() ? String(flow.account?.getState?.()?.member?.name || '') : '');
  // members always play under their account name; only guests type a name
  const myName = () => cleanName(memberName() || nameIn.value);
  const cleanJoinUrl = () => {
    try {
      const u = new URL(location.href);
      if (!u.searchParams.has('join') && !u.searchParams.has('room')) return;
      u.searchParams.delete('join');
      u.searchParams.delete('room');
      history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + u.hash);
    } catch { /* ignore */ }
  };
  let lastAutoCode = '';
  const say = (m) => { olmsg.textContent = m || ''; };
  const toast = (m) => {
    const inPlay = curScreen === 'play', home = inPlay ? hostEl : root;
    if (toastEl.parentNode !== home) home.appendChild(toastEl);
    toastEl.classList.toggle('in-play', inPlay);
    toastEl.textContent = m; toastEl.hidden = false; toastEl.classList.remove('in'); void toastEl.offsetWidth; toastEl.classList.add('in'); clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 4600);
  };
  const send = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
  const onlineMode = () => setupEl?.dataset.pm === 'online';
  const cleanCfg = (c = {}) => ({
    network: c.network === 'lan' ? 'lan' : 'web',
    map: flow.maps.some((m) => m.id === c.map) ? c.map : 'classic',
    matchMode: c.matchMode === 'time' ? 'time' : 'score',
    target: TARGETS.includes(Number(c.target)) ? Number(c.target) : 10,
    timeSec: TIMES.includes(Number(c.timeSec)) ? Number(c.timeSec) : 180,
    teamSize: SIZES.includes(Number(c.teamSize)) ? Number(c.teamSize) : 4,
    skill: fixSkill(c.skill) ?? 0,
  });
  const cfgNow = () => cleanCfg({ ...S(), network: net?.cfg.network });
  const lobbyCfg = () => (net && net.role === 'host' ? cfgNow() : cleanCfg(net?.cfg));
  const lvOf = (c) => LEVELS.find((l) => l.id === c.skill) || LEVELS[1];
  const mapName = (c) => (flow.maps.find((m) => m.id === c.map) || flow.maps[0] || { name: 'CLASSIC' }).name;
  const modeShort = (c) => (c.matchMode === 'time' ? mmss(c.timeSec) : `${c.target} PTS`);
  const pickNow = () => { const s = S(); return { name: myName(), hero: s.hero, kit: kitOf(s.hero), trail: s.trail, stunfx: s.stunfx, charm: s.charm || 'arrow' }; };
  const cleanPick = (h) => {
    const hero = heroOf(h && h.hero), kit = Math.max(0, Math.min((hero.skins || 1) - 1, Number(h && h.kit) | 0));
    return { name: cleanName(h && h.name), hero: hero.id, kit, trail: trailOk(h && h.trail) ? h.trail : 'team', stunfx: stunOk(h && h.stunfx) ? h.stunfx : 'stars', charm: charmOk(h && h.charm) ? h.charm : 'arrow' };
  };
  const cleanCode = (s) => String(s ?? '').replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 4);

  // ---------------------------------------------------------------- live ping (real client RTT to /api/ping)
  function paintPing() {
    const { q, label } = pingQ(pingMs);
    for (const el of $$('.ping-pill.live')) {
      el.className = `ping-pill live q-${q}${el.classList.contains('full') ? ' full' : ''}`;
      const tx = $('.pp-tx', el); if (!tx) continue;
      tx.textContent = pingMs == null ? 'OFFLINE' : el.classList.contains('full') ? `${pingMs} ms · ${label}` : `${pingMs} ms`;
      el.title = pingMs == null ? 'Game server unreachable' : `Live round-trip to the game server: ${pingMs} ms (${label})`;
    }
  }
  async function measurePing() {
    if (pingBusy) return; pingBusy = true;
    try {
      let best = Infinity;
      for (let i = 0; i < 2; i++) {
        const t0 = performance.now(), r = await fetch(`/api/ping?_=${Date.now()}`, { cache: 'no-store' });
        if (!r.ok) throw new Error('ping');
        await r.json(); best = Math.min(best, performance.now() - t0);
      }
      pingMs = Math.max(1, Math.round(pingMs == null ? best : pingMs * 0.4 + best * 0.6));
    } catch { pingMs = null; }
    pingBusy = false; paintPing();
  }

  // ---------------------------------------------------------------- account gate: guests can join, only members can host
  // PLAYING AS is a guest-only field: members inherit their account name
  function syncName() {
    const member = memberName();
    if (nameBar) nameBar.hidden = !!member;
    if (member) { const nm = member.slice(0, 14); if (nameIn.value !== nm) nameIn.value = nm; }
    else if (!nameIn.value && document.activeElement !== nameIn) nameIn.value = storedName();
  }
  function syncGate() {
    const ok = signedIn(), hb = $('[data-ol=host]', setupEl), sub = $('.pm-sub', setupEl), tab = $('.pm-tab[data-pm=online]', setupEl), note = $('.ol-guest', setupEl);
    setupEl.classList.toggle('guest', !ok);
    if (hb) { hb.disabled = !ok; hb.title = ok ? 'Create a room and open the lobby' : '🔒 Sign in with a Passkey account to host your own game'; }
    if (sub) sub.textContent = ok ? 'WEB · LAN' : '🔒 SIGN IN TO HOST';
    if (tab) tab.title = ok ? 'Host or join online games' : 'Guests can join games · sign in with a Passkey to host';
    if (note) note.hidden = ok;
    syncName();
  }
  const syncJoinBtn = () => { if (!joinBtn) return; const ok = codeIn.value.length === 4; joinBtn.disabled = !ok; joinBtn.title = ok ? `Join room ${codeIn.value}` : 'Type the 4-letter room code first'; };
  const syncPassBtn = () => { if (passOk) passOk.disabled = passIn.value.length !== 4; };

  // ---------------------------------------------------------------- spectator HUD
  function syncSpec() {
    const on = curScreen === 'play' && !!net?.spectator && !!flow.ONLINE;
    specEl.hidden = !on; if (!on) return;
    $('.sb-room', specEl).textContent = net.name || 'ARENA';
    const cl = $('.sb-claim', specEl), free = Number(net.freeSeats) > 0;
    cl.hidden = !free; cl.disabled = !!net.claiming;
    $('span', cl).textContent = net.claiming ? 'TAKING SEAT…' : '⚡ SEAT OPEN — JOIN AS PLAYER';
    cl.title = `${net.freeSeats} seat${net.freeSeats === 1 ? '' : 's'} open · take over a bot and play`;
  }

  // ---------------------------------------------------------------- connection
  function connect() {
    return new Promise((res, rej) => {
      let w; try { w = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`); } catch (e) { rej(e); return; }
      const t = setTimeout(() => { try { w.close(); } catch { /* already closed */ } rej(new Error('timeout')); }, 6000);
      w.onopen = () => { clearTimeout(t); ws = w; w.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (w === ws) handle(m); }; w.onclose = () => { if (w === ws) lost('The connection to the game was lost.'); }; res(w); };
      w.onerror = () => { clearTimeout(t); rej(new Error('no server')); };
    });
  }
  const drop = () => { const w = ws; ws = null; net = null; drawSig = ''; metaSig = ''; clearTimeout(claimT); syncSpec(); try { w && w.close(); } catch { /* already closed */ } };
  const leaveNet = () => { send({ t: 'leave' }); drop(); };
  function lost(msg) {
    const had = net; drop(); closePass(); if (!had) return;
    if (flow.ONLINE) flow.goHome(true);
    show('home'); toast(msg);
  }

  // ---------------------------------------------------------------- room code prompt (locked rooms: the room code is the passcode)
  function askCode(rid, name, err) {
    passFor = { rid, name: name || '' };
    passRoom.textContent = `Ask the host for the 4-letter room code to join ${name || 'this locked room'}.`;
    passErr.textContent = err || '';
    passIn.value = ''; syncPassBtn();
    passEl.hidden = false; setupEl.classList.add('passing');
    requestAnimationFrame(() => passIn.focus());
  }
  function closePass() { passFor = null; passEl.hidden = true; setupEl.classList.remove('passing'); }
  function submitPass() {
    if (!passFor) return;
    const code = cleanCode(passIn.value);
    if (code.length !== 4) { passErr.textContent = 'Enter the 4-letter room code.'; passIn.focus(); return; }
    passErr.textContent = '';
    join({ rid: passFor.rid, code });
  }

  // ---------------------------------------------------------------- hosting and joining
  async function host() {
    if (net) return;
    if (!signedIn()) { syncGate(); say('Sign in with a Passkey account to host your own game — guests can still join.'); return; }
    say('Creating your room...');
    try { await connect(); } catch { say('Could not reach the game server. Open the game from the address the server printed, then try again.'); return; }
    const cfg = cfgNow();
    net = { role: 'host', me: 0, hostPid: 0, rid: '', code: '', name: '', hostName: '', nameEdited: false, locked: false, listed: true, players: [], cfg, lan: [], port: 0, inMatch: false };
    send({ t: 'host', hostName: myName(), locked: false, listed: true, max: cfg.teamSize * 2, cfg });
  }
  // open rooms join by rid alone, locked rooms by rid + code, JOIN BY CODE by code alone
  async function join({ rid = '', code = '' } = {}) {
    if (net) return; rid = String(rid || ''); code = cleanCode(code);
    if (!rid && code.length !== 4) { say('Type the 4-letter room code the host gave you.'); return; }
    say(code && rid ? 'Unlocking room...' : 'Joining...');
    try { await connect(); } catch { say('Could not reach the game server. Open the game from the host\'s address, then try again.'); return; }
    net = { role: 'client', me: -1, hostPid: 0, rid: '', code, name: '', hostName: '', locked: false, listed: true, players: [], cfg: cfgNow(), inMatch: false, spectator: false, freeSeats: 0, triedCode: !!(rid && code) };
    const m = { t: 'join', pick: pickNow() };
    if (rid) m.rid = rid;
    if (code) m.code = code;
    send(m);
  }
  function addPlayer(pid, h, team) { // host: a new or updated player
    let p = net.players.find((q) => q.pid === pid); const info = cleanPick(h);
    if (!p) {
      const a = net.players.filter((q) => q.team === 'A').length, b = net.players.filter((q) => q.team === 'B').length;
      p = { pid, team: team === 'A' || team === 'B' ? team : a <= b ? 'A' : 'B', ready: false, ...info }; net.players.push(p);
    } else Object.assign(p, info);
  }
  // host: the squad size can never drop below the humans already in the room
  function ensureSize() {
    const need = Math.ceil(net.players.length / 2), s = S();
    if (s.teamSize >= need) return;
    s.teamSize = need; save(); refresh();
    toast(`${net.players.length} players in the room, so squads stay at ${need}v${need}.`);
  }
  // host: move overflow humans across so neither team holds more than the squad size
  function fitTeams() {
    const ts = net.cfg.teamSize;
    for (const [from, to] of [['A', 'B'], ['B', 'A']]) {
      for (;;) {
        const list = net.players.filter((p) => p.team === from);
        if (list.length <= ts || net.players.filter((p) => p.team === to).length >= ts) break;
        const p = [...list].reverse().find((q) => q.pid !== net.hostPid) || list[list.length - 1];
        p.team = to;
      }
    }
  }
  const bcast = () => {
    if (!net || net.role !== 'host') return;
    ensureSize(); net.cfg = cfgNow(); fitTeams();
    send({ t: 'all', d: { t: 'lobby', players: net.players, cfg: net.cfg, name: net.name, hostName: net.hostName, hostPid: net.hostPid, locked: !!net.locked, listed: net.listed } });
    pushMeta(); drawLobby();
  };
  // host: keep /api/rooms in step with the room name, lock, listing and match setup
  function pushMeta(force = false) {
    if (!net || net.role !== 'host' || !net.rid) return;
    const m = { t: 'roomMeta', locked: !!net.locked, listed: net.listed, cfg: cfgNow() };
    if (net.nameEdited) m.name = net.name;
    const sig = JSON.stringify(m); if (!force && sig === metaSig) return; metaSig = sig;
    send(m);
  }
  const setTeam = (pid, team) => { const p = net.players.find((q) => q.pid === pid), ts = cfgNow().teamSize; if (!p || p.team === team || net.players.filter((q) => q.team === team).length >= ts) return; p.team = team; };

  function buildRoster() { // cfg.teamSize seats a team: humans take the skater seats first (the last human takes the goal), bots fill every other seat with heroes nobody picked
    const ts = cfgNow().teamSize, used = new Set(net.players.map((p) => p.hero)), spare = shuffle(HEROES.filter((h) => !used.has(h.id))), roster = [];
    const order = ts > 1 ? [1, 2, 3, 0].filter((i) => i < ts) : [0];
    for (const team of ['A', 'B']) {
      const seats = Array(ts).fill(null);
      net.players.filter((p) => p.team === team).slice(0, ts).forEach((p, i) => { seats[order[i]] = p; });
      for (let slot = 0; slot < ts; slot++) {
        const p = seats[slot];
        if (p) roster.push({ team, slot, pid: p.pid, name: p.name, hero: p.hero, kit: p.kit, trail: p.trail, stunfx: p.stunfx, charm: p.charm || 'arrow' });
        else { const h = spare.pop() || HEROES[(Math.random() * HEROES.length) | 0]; roster.push({ team, slot, pid: null, name: null, hero: h.id, kit: Math.random() < 0.5 ? 0 : (Math.random() * (h.skins || 1)) | 0, trail: randTrail(), stunfx: randStun(), charm: randCharm() }); }
      }
    }
    return roster;
  }
  function begin(roster, cfg, spectator) {
    if (!Array.isArray(roster) || !roster.length) return;
    net.inMatch = true; net.roster = roster;
    if (spectator) { net.spectator = true; net.me = -1; }
    const watching = !!net.spectator, c = cleanCfg(cfg);
    net.cfg = c;
    // the dedicated server runs authoritative physics & AI: EVERY player (even the room host) runs as a thin high-FPS client with frame-0 prediction
    flow.startOnline({ role: 'client', leader: net.role === 'host', spectator: watching, me: watching ? -1 : net.me, roster, ...c, up: (d) => send({ t: 'srvIn', d }), leave: leaveNet });
    show('play'); syncSpec();
    if (watching) toast(`Watching ${net.name || 'the match'} — a seat opens up when a player leaves.`);
    else if (net.midJoin) { net.midJoin = false; toast(`You joined ${net.name || 'the match'} live — taking over a bot seat!`); }
  }
  function kickOff() {
    if (!net || net.role !== 'host') return;
    ensureSize(); net.cfg = cfgNow(); fitTeams();
    send({ t: 'srvStart', roster: buildRoster(), cfg: net.cfg });
  }
  function toLobby() { if (net && net.role === 'host') send({ t: 'srvLobby' }); }
  function toggleReady() {
    if (!net) return; const me = net.players.find((p) => p.pid === net.me); if (!me) return;
    me.ready = !me.ready;
    if (net.role === 'host') bcast(); else { send({ t: 'up', d: { t: 'ready', v: me.ready } }); drawSig = ''; drawLobby(); }
  }
  function toggleLock() {
    if (!net || net.role !== 'host') return;
    net.locked = !net.locked;
    pushMeta(true); bcast();
    toast(net.locked ? `Room locked — players need code ${net.code} to join.` : 'Room open — anyone can join from the games list.');
  }
  function claimSeat() {
    if (!net || !net.spectator || net.claiming || !(net.freeSeats > 0)) return;
    net.claiming = true; send({ t: 'claimSeat', pick: pickNow() }); syncSpec();
    clearTimeout(claimT); claimT = setTimeout(() => { if (net && net.claiming) { net.claiming = false; syncSpec(); } }, 5000);
  }
  function leaveSpectating() {
    if (flow.ONLINE) flow.goHome(); else leaveNet(); // goHome hands back to leaveNet through ONLINE.leave
    if (net) leaveNet();
    syncSpec(); show('online');
  }

  function handle(m) {
    switch (m.t) {
      case 'hosted':
        if (!net) break;
        Object.assign(net, { rid: m.rid || 'host', code: m.code, name: m.name || `${myName()}'s Arena`, hostName: m.hostName || myName(), locked: !!m.locked, lan: m.lan || [], port: m.port || location.port, me: 0 });
        net.players = [{ pid: 0, team: 'A', ready: false, ...cleanPick(pickNow()) }];
        metaSig = JSON.stringify({ t: 'roomMeta', locked: net.locked, listed: true, cfg: net.cfg });
        say(''); show('lobby'); bcast(); break;
      case 'joined':
        if (!net) break;
        Object.assign(net, { me: m.id, hostPid: m.hostPid ?? 0, rid: m.rid || 'room', code: cleanCode(m.code) || net.code || '', name: m.name || 'ARENA', hostName: m.hostName || 'HOST', locked: !!m.locked, cfg: cleanCfg(m.cfg), spectator: false });
        cleanJoinUrl(); closePass(); say(''); codeIn.value = ''; lastAutoCode = ''; syncJoinBtn();
        if (m.inMatch) { net.inMatch = true; net.midJoin = true; break; } // srvBegin follows straight away
        send({ t: 'up', d: { t: 'hello', ...pickNow() } }); show('lobby'); drawLobby(); break;
      case 'hostPromoted': {
        if (!net) break;
        Object.assign(net, {
          role: 'host',
          hostPid: m.hostPid ?? net.me,
          rid: m.rid || net.rid,
          code: cleanCode(m.code) || net.code || '',
          name: m.name || net.name || `${myName()}'s Arena`,
          hostName: m.hostName || myName(),
          locked: !!m.locked,
          listed: m.listed !== false,
          cfg: cleanCfg(m.cfg || net.cfg),
          lan: m.lan || [],
          port: m.port || location.port,
        });
        // Rebuild lobby player list without the departed host so returning to lobby stays clean
        if (Array.isArray(m.roster) && m.inMatch) {
          net.roster = m.roster;
          net.players = m.roster.filter((s) => s && s.pid != null).map((s) => ({ pid: Number(s.pid) | 0, team: s.team === 'B' ? 'B' : 'A', ready: false, ...cleanPick(s) }));
        } else {
          net.players = net.players.filter((p) => p.pid !== m.oldHostPid);
          if (!net.players.some((p) => p.pid === net.me)) addPlayer(net.me, pickNow());
        }
        if (flow.ONLINE) flow.ONLINE.leader = true;
        metaSig = JSON.stringify({ t: 'roomMeta', name: net.name, locked: net.locked, listed: net.listed, cfg: net.cfg });
        toast('The host left — you are now the Room Host!');
        if (!net.inMatch) { drawSig = ''; bcast(); drawLobby(); }
        break;
      }
      case 'hostChanged': {
        if (!net) break;
        net.hostPid = m.hostPid ?? net.hostPid;
        if (typeof m.hostName === 'string' && m.hostName) net.hostName = m.hostName;
        net.players = net.players.filter((p) => p.pid !== m.oldHostPid);
        toast(`${net.hostName || 'Another player'} is now the Room Host.`);
        if (!net.inMatch) { drawSig = ''; drawLobby(); }
        break;
      }
      case 'spectating':
        if (!net) break;
        Object.assign(net, { rid: m.rid || 'room', me: -1, name: m.name || 'ARENA', hostName: m.hostName || 'HOST', locked: !!m.locked, cfg: cleanCfg(m.cfg), spectator: true, inMatch: true, freeSeats: Math.max(0, Number(m.freeSeats) | 0), claiming: false });
        cleanJoinUrl(); closePass(); say(''); codeIn.value = ''; lastAutoCode = ''; syncJoinBtn(); break; // srvBegin (spectator) follows straight away
      case 'err': {
        const joining = net && !net.rid, tried = !!net?.triedCode;
        if (joining) drop();
        lastAutoCode = '';
        cleanJoinUrl();
        if (m.needCode) {
          if (passFor && passFor.rid === m.rid) { passErr.textContent = tried ? (m.msg || 'Incorrect room code. Try again.') : ''; passIn.value = ''; syncPassBtn(); passIn.focus(); }
          else askCode(m.rid, m.name, tried ? m.msg : '');
          say(''); break;
        }
        closePass();
        if (m.needAuth) { syncGate(); say(m.msg || 'Sign in with a Passkey account to host an online game.'); toast('Sign in with a Passkey to host — guests can still join games.'); break; }
        if (curScreen === 'setup') say(m.msg || 'Something went wrong.'); else toast(m.msg || 'Something went wrong.');
        break;
      }
      case 'peerMid': // host: someone took over a bot seat mid-match, so they are in the room when it returns to the lobby
        if (!net || net.role !== 'host') break;
        addPlayer(Number(m.id) | 0, m.pick || {}, m.team);
        toast(`${cleanName(m.pick?.name)} joined the live match.`);
        break;
      case 'gone': if (net && net.role === 'host') { const p = net.players.find((q) => q.pid === m.id); net.players = net.players.filter((q) => q.pid !== m.id); if (net.inMatch) flow.onlineDrop(m.id); if (p) toast(`${p.name} left the game.`); bcast(); } break;
      case 'from': { // host: a player sent something
        if (!net || net.role !== 'host') break; const d = m.d || {};
        if (d.t === 'hello') { if (!net.inMatch) { addPlayer(m.id, d); bcast(); } }
        else if (d.t === 'team') { if (!net.inMatch) { setTeam(m.id, d.team === 'B' ? 'B' : 'A'); bcast(); } }
        else if (d.t === 'ready') { const p = net.players.find((q) => q.pid === m.id); if (p && !net.inMatch) { p.ready = !!d.v; bcast(); } }
        else if (net.inMatch) flow.onlineIn(d, m.id);
        break;
      }
      case 'srvBegin': if (net) begin(m.roster, m.cfg || {}, !!m.spectator); break;
      case 'srvSnap': if (net && m.d) flow.onlineFromHost(m.d); break;
      case 'srvRoster': if (net && Array.isArray(m.roster)) { net.roster = m.roster; flow.onlineRosterUpdate?.(m.roster); } break;
      case 'seatOpen':
        if (!net || !net.spectator) break;
        if (net.claiming && !(Number(m.freeSeats) > 0)) toast('That seat was just taken — hang tight for the next one.');
        net.claiming = false; net.freeSeats = Math.max(0, Number(m.freeSeats) | 0); syncSpec();
        break;
      case 'seatClaimed':
        if (!net) break;
        clearTimeout(claimT);
        net.me = m.id; net.spectator = false; net.freeSeats = 0; net.claiming = false;
        if (Array.isArray(m.roster)) net.roster = m.roster;
        if (m.cfg) net.cfg = cleanCfg(m.cfg);
        flow.onlineClaimSeat?.(m.id, m.roster);
        syncSpec(); toast('You took over a live seat!');
        break;
      case 'srvLobby':
        if (!net) break;
        if (net.spectator) { // spectators are not in the lobby: try to grab a lobby seat in the same room
          const again = { rid: net.rid, code: net.code };
          leaveNet(); flow.goHome(true); show('online'); toast('The match ended — joining the room lobby…');
          join(again); break;
        }
        net.inMatch = false; flow.goHome(true); show('lobby');
        if (net.role === 'host') { for (const p of net.players) p.ready = false; bcast(); } else drawLobby();
        break;
      case 'msg': { // lobby sync from the host
        if (!net || net.role !== 'client') break; const d = m.d || {};
        if (d.t === 'lobby') {
          net.players = Array.isArray(d.players) ? d.players.filter((p) => p && typeof p === 'object').map((p) => ({ pid: Number(p.pid) | 0, team: p.team === 'B' ? 'B' : 'A', ready: !!p.ready, ...cleanPick(p) })) : [];
          net.cfg = cleanCfg(d.cfg || net.cfg);
          if (typeof d.name === 'string') net.name = cleanText(d.name, 24) || net.name;
          if (typeof d.hostName === 'string') net.hostName = cleanText(d.hostName, 16) || net.hostName;
          if (d.hostPid != null) net.hostPid = Number(d.hostPid) | 0;
          net.locked = !!d.locked; net.listed = d.listed !== false;
          drawLobby();
        } else if (d.t === 'busy') lost('That game is already in a match. Try again when it ends.');
        break;
      }
      case 'closed': lost(m.why === 'kicked' ? 'The host removed you from the game.' : m.why === 'empty' ? 'All players left — the room closed.' : 'The game room closed.'); break;
      default:
    }
  }

  // ---------------------------------------------------------------- the lobby screen
  const addrText = () => {
    const lan = net.lan || [], pref = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3), ips = [...lan].sort((a, b) => pref(a) - pref(b)), path = location.pathname + '?view=3d';
    const local = /^(localhost|127\.|\[?::1)/.test(location.hostname);
    return { ips, url: local && ips.length ? `http://${ips[0]}:${net.port}${path}` : `${location.origin}${path}` };
  };
  const seatHtml = (p, isHost) => {
    const me = p.pid === net.me, h = heroOf(p.hero);
    return `<div class="seat h${me ? ' me' : ''}${p.ready ? ' rdy' : ''}"><img class="chip" alt="" data-h="${esc(p.hero)}" data-k="${Number(p.kit) | 0}"><span class="st-id"><b>${esc(p.name)}</b><small>${esc(h.name)}</small></span><span class="st-tags">${p.pid === net.hostPid ? '<em class="tg host">HOST</em>' : ''}${me ? '<em class="tg you">YOU</em>' : ''}<i class="rd${p.ready ? ' on' : ''}">${p.ready ? '✓ READY' : 'WAITING'}</i></span>${isHost && p.pid !== net.hostPid ? `<button class="rx" data-ol="kick" data-pid="${Number(p.pid) | 0}" title="Remove ${esc(p.name)}" aria-label="Remove ${esc(p.name)}">×</button>` : ''}</div>`;
  };
  const botSeat = '<div class="seat bot"><i class="bt">BOT</i><span class="st-id"><small>Computer fills empty seat</small></span></div>';
  function drawLobby() {
    const L = lobbyEl; if (!net || !L) return;
    const isHost = net.role === 'host', me = net.players.find((p) => p.pid === net.me), cfg = lobbyCfg(), ts = cfg.teamSize, lv = lvOf(cfg), locked = !!net.locked;
    L.classList.toggle('is-host', isHost);
    // the room code is the key to a locked room: only shown to people who already have it
    const cb = need('.lb-code', L); cb.hidden = !net.code; need('b', cb).textContent = net.code || '----';
    if (isHost) { if (document.activeElement !== lbName) lbName.value = net.name || ''; }
    else need('.lb-name-t', L).textContent = net.name || 'ARENA';
    for (const lk of $$('.lb-lock', L)) {
      lk.textContent = locked ? '🔒 LOCKED' : '🔓 OPEN'; lk.classList.toggle('on', locked);
      if (lk.dataset.ol === 'lock') { lk.setAttribute('aria-pressed', locked ? 'true' : 'false'); lk.title = 'Click to toggle: Locked requires the 4-letter Room Code to join'; }
      else lk.title = locked ? 'Locked room · players need the 4-letter Room Code to join' : 'Open room · anyone can join';
    }
    const li = need('.lb-list', L); li.classList.toggle('off', !net.listed); need('span', li).textContent = net.listed ? 'LISTED' : 'PRIVATE';
    const a = addrText(), code = `<b>${esc(net.code)}</b>`, url = ` <small>· ${esc(a.url)}</small>`;
    need('.lb-addr', L).innerHTML = isHost
      ? (locked
        ? `Locked room — share private code ${code} with friends to let them in.${url}`
        : net.listed
          ? `Open room — friends can click your room in the games list, or enter code ${code}.${url}`
          : `Open room · private — friends enter code ${code} to join.${url}`)
      : `Hosted by <b>${esc(net.hostName || 'HOST')}</b>${net.code ? ` · room ${code}` : ''}`;
    need('.lb-court-nm', L).textContent = mapName(cfg);
    need('.lb-line', L).textContent = `${ts}v${ts} · ${fmtLabel(cfg)} · ${lv.name} BOTS`;
    const ov = find('.lb-court .map-ov', L); if (ov) ctx.drawMapPreview?.(cfg.map, ov);
    if (isHost) {
      for (const btn of $$('[data-network]', L)) {
        const selected = btn.dataset.network === cfg.network;
        btn.classList.toggle('on', selected);
        btn.setAttribute('aria-pressed', String(selected));
      }
    } else {
      need('.lb-sum', L).innerHTML = `
        <div class="ls-r"><small>NETWORK</small><b>${cfg.network.toUpperCase()}</b></div>
        <div class="ls-r"><small>SQUAD</small><b>${ts}v${ts}</b></div>
        <div class="ls-r"><small>FORMAT</small><b>${cfg.matchMode === 'time' ? `⏱️ ${mmss(cfg.timeSec)} TIMED` : `🏆 FIRST TO ${cfg.target}`}</b>${cfg.matchMode === 'time' ? '<em>Sudden-Death OT if tied</em>' : ''}</div>
        <div class="ls-r"><small>BOTS</small><b class="df-ink df-${lv.tone}">${lv.name}</b><em>${esc(lv.tag)}</em></div>
        <div class="ls-r"><small>ROOM</small><b>${locked ? '🔒 LOCKED' : '🔓 OPEN'}</b><em>${locked ? 'Room code required' : 'Anyone can join'} · ${net.listed ? 'Listed publicly' : 'Private'}</em></div>`;
    }
    const sig = JSON.stringify([net.players, net.me, net.role, ts]);
    $$('.col', L).forEach((col) => {
      const team = col.classList.contains('tma') ? 'A' : 'B', hs = net.players.filter((p) => p.team === team), btn = need('[data-ol=team]', col);
      btn.disabled = !!me && (me.team === team || hs.length >= ts); btn.hidden = !me;
      need('.col-n', col).textContent = `${hs.length} / ${ts}`;
      if (sig === drawSig) return;
      need('.seats', col).innerHTML = hs.map((p) => seatHtml(p, isHost)).join('') + botSeat.repeat(Math.max(0, ts - hs.length));
      $$('img.chip', col).forEach((im) => portrait(im.dataset.h, Number(im.dataset.k), true).then((u) => { if (u && im.isConnected) im.src = u; }));
    });
    drawSig = sig;
    const rb = need('[data-ol=ready]', L), rdy = !!me?.ready;
    rb.classList.toggle('on', rdy); rb.setAttribute('aria-pressed', rdy ? 'true' : 'false'); need('span', rb).textContent = rdy ? 'UNREADY' : '✓ READY';
    const n = net.players.filter((p) => p.ready).length, rc = need('.lb-rc', L);
    rc.textContent = `${n}/${net.players.length} READY`; rc.classList.toggle('all', n > 0 && n === net.players.length);
    paintPing();
  }

  // ---------------------------------------------------------------- open games on this server (public by rid: room codes are never listed)
  const roomKind = (r) => {
    const live = r.state === 'IN MATCH', pl = Number(r.players) | 0, mx = Number(r.max) | 0, sp = Number(r.spectators) | 0, spMax = Number(r.maxSpectators) || 2;
    const kind = live ? (pl < mx ? 'bot' : sp < spMax ? 'spec' : 'full') : pl < mx ? 'open' : 'full';
    return r.canJoin === false ? 'full' : kind;
  };
  const ST = {
    open: '<i class="st open">OPEN</i>',
    bot: '<i class="st bot">IN MATCH · BOT OPEN</i>',
    spec: '<i class="st spec">IN MATCH · SPECTATE</i>',
    full: '<i class="st full">FULL</i>',
  };
  const roomRow = (r) => {
    const c = cleanCfg(r.cfg), ts = c.teamSize, kind = roomKind(r), lock = !!r.locked, sp = Number(r.spectators) | 0, spMax = Number(r.maxSpectators) || 2;
    const how = { open: 'Click to join', bot: 'Match in progress · click to jump into an open bot seat', spec: 'Match full · click to watch as a spectator (2 seats)', full: 'This room is full.' }[kind];
    const tip = kind !== 'full' && lock ? `🔒 Locked · room code required · ${how}` : how;
    return `<button class="room k-${kind}${kind === 'full' ? ' full' : ''}" data-ol="room" data-rid="${esc(r.rid)}" data-lock="${lock ? 1 : 0}" data-kind="${kind}" data-name="${esc(r.name)}"${kind === 'full' ? ' aria-disabled="true"' : ''} title="${esc(tip)}">
      <span class="rm-nm"><b>${esc(r.name)}</b>${lock ? '<i class="rm-lock" aria-label="Locked · room code required">🔒</i>' : ''}</span>
      <span class="rm-host">${esc(r.hostName || 'HOST')}</span>
      <span class="rm-mode"><b>${esc(mapName(c))}</b> · ${ts}v${ts} · ${modeShort(c)}</span>
      <span class="rm-pl"><b>${Number(r.players) | 0}</b> / ${Number(r.max) | 0}${sp > 0 ? `<i class="rm-spec" title="${sp} of ${spMax} spectator seats taken">👁 ${sp}/${spMax}</i>` : ''}</span>
      <span class="rm-st">${ST[kind]}</span>
      <span class="rm-ping">${pingPill(false)}</span>
    </button>`;
  };
  async function pollRooms() {
    const el = $('.rooms', setupEl);
    try {
      const list = await (await fetch('/api/rooms', { cache: 'no-store' })).json();
      knownRooms = Array.isArray(list) ? list.filter((r) => r && typeof r === 'object' && r.rid) : [];
      openCount = knownRooms.filter((r) => roomKind(r) !== 'full').length;
      const sig = JSON.stringify(knownRooms.map((r) => [r.rid, r.name, r.hostName, r.players, r.max, r.spectators, r.state, r.locked, r.canJoin, r.cfg]));
      if (el && sig !== roomsSig) {
        roomsSig = sig;
        const rank = (r) => ({ open: 0, bot: 1, spec: 2, full: 3 })[roomKind(r)];
        el.innerHTML = knownRooms.length
          ? [...knownRooms].sort((a, b) => rank(a) - rank(b) || (b.createdAt || 0) - (a.createdAt || 0)).map(roomRow).join('')
          : `<div class="none"><b>No open games right now</b><small>${signedIn() ? 'Host your own room with + HOST GAME' : 'Sign in to host your own room'}, or join a friend with their 4-letter code.</small></div>`;
        paintPing();
      }
    } catch {
      knownRooms = []; openCount = 0;
      if (el) { roomsSig = 'off'; el.innerHTML = '<div class="none off"><b>Game server offline</b><small>Open the game from the address the server printed, then refresh.</small></div>'; }
    }
  }
  function pollTick() {
    if (curScreen === 'setup') { pollRooms(); if (onlineMode()) measurePing(); }
    else if (curScreen === 'home') pollRooms();
    else if (curScreen === 'lobby') measurePing();
  }
  const startPoll = (ms) => { clearInterval(pollT); pollT = ms ? setInterval(pollTick, ms) : 0; };
  pollRooms();
  startPoll(6000);
  // the account can change from Settings at any time: keep the host gate and PLAYING AS honest while Play Arena is open
  setInterval(() => { if (curScreen === 'setup') syncGate(); }, 1000);
  addEventListener('focus', () => { if (curScreen === 'setup') syncGate(); });

  // ---------------------------------------------------------------- clicks and keys
  const remember = () => { if (memberName()) return; try { localStorage.setItem(NAME_KEY, myName()); } catch { /* storage may be blocked */ } };
  const copy = (txt, ok) => { const p = navigator.clipboard?.writeText(txt); if (p) p.then(() => toast(ok), () => toast(txt)); else toast(txt); };
  const onClick = (e) => {
    const t = e.target.closest('[data-ol]'); if (!t || !(root.contains(t) || specEl.contains(t))) return; const a = t.dataset.ol;
    try { flow.wake?.(); } catch { /* audio is optional */ }
    if (a === 'host') { remember(); host(); }
    else if (a === 'signin') flow.account?.openAccount?.();
    else if (a === 'join') { const code = cleanCode(codeIn.value); if (code.length !== 4) { syncJoinBtn(); return; } remember(); join({ code }); }
    else if (a === 'room') {
      if (t.getAttribute('aria-disabled') === 'true') { say('That room is full — its match and both spectator seats are taken.'); return; }
      remember(); if (t.dataset.lock === '1') askCode(t.dataset.rid, t.dataset.name); else join({ rid: t.dataset.rid });
    }
    else if (a === 'refresh') { roomsSig = ''; pollRooms(); measurePing(); syncGate(); }
    else if (a === 'passok') submitPass();
    else if (a === 'passno') { closePass(); say(''); }
    else if (a === 'leave') { leaveNet(); show('home'); }
    else if (a === 'specleave') leaveSpectating();
    else if (a === 'claim') claimSeat();
    else if (a === 'team') { if (!net) return; if (net.role === 'host') { setTeam(net.me, t.dataset.team); bcast(); } else send({ t: 'up', d: { t: 'team', team: t.dataset.team } }); }
    else if (a === 'kick') send({ t: 'kick', id: Number(t.dataset.pid) });
    else if (a === 'lock') toggleLock();
    else if (a === 'network' && net?.role === 'host' && !net.inMatch) {
      net.cfg.network = t.dataset.network;
      bcast();
    }
    else if (a === 'list') { if (net && net.role === 'host') { net.listed = !net.listed; bcast(); toast(net.listed ? 'Room is listed in the public games list.' : 'Room is private — only players with the code can join.'); } }
    else if (a === 'ready') toggleReady();
    else if (a === 'start') kickOff();
    else if (a === 'copycode' && net && net.code) copy(net.code, `Room code ${net.code} copied.`);
    else if (a === 'copy' && net) {
      const u = new URL(addrText().url);
      if (net.code) u.searchParams.set('join', net.code);
      else if (net.rid) u.searchParams.set('room', net.rid);
      copy(u.toString(), 'Invite link copied!');
    }
  };
  root.addEventListener('click', onClick);
  specEl.addEventListener('click', onClick);
  codeIn.addEventListener('input', () => {
    const v = cleanCode(codeIn.value); if (v !== codeIn.value) codeIn.value = v;
    syncJoinBtn();
    if (v.length === 4 && !net && v !== lastAutoCode) { lastAutoCode = v; remember(); join({ code: v }); }
    else if (v.length < 4) lastAutoCode = '';
  });
  codeIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!joinBtn.disabled) joinBtn.click(); } });
  passIn.addEventListener('input', () => {
    const v = cleanCode(passIn.value); if (v !== passIn.value) passIn.value = v;
    if (passErr.textContent && v) passErr.textContent = '';
    syncPassBtn();
    if (v.length === 4 && !net) submitPass();
  });
  passIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submitPass(); } else if (e.key === 'Escape') { e.preventDefault(); closePass(); } });
  passEl.addEventListener('click', (e) => { if (e.target === passEl) closePass(); });
  const metaSoon = () => { clearTimeout(metaT); metaT = setTimeout(() => { if (net && net.role === 'host') bcast(); }, 320); };
  lbName.addEventListener('input', () => { if (!net || net.role !== 'host') return; net.name = cleanText(lbName.value, 24).trim() || `${net.hostName || myName()}'s Arena`; net.nameEdited = true; metaSoon(); });
  lbName.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lbName.blur(); } });
  for (const el of [nameIn, codeIn, passIn, lbName]) el.addEventListener('keydown', (e) => e.stopPropagation());
  syncJoinBtn(); syncPassBtn();

  // keep the lobby in step: the host's match setup and everyone's hero picks reach the room
  setInterval(() => {
    if (!net || !net.rid || net.inMatch || net.spectator) return;
    const sig = JSON.stringify([pickNow(), net.role === 'host' ? cfgNow() : 0]); if (sig === pickSig) return; pickSig = sig;
    if (net.role === 'host') { addPlayer(net.me, pickNow()); bcast(); } else send({ t: 'up', d: { t: 'hello', ...pickNow() } });
  }, 400);

  syncGate();
  // Deep-link auto-join (?view=3d&join=XXXX or ?room=r1): joins straight in and strips the param from the URL once inside!
  {
    const qs = new URLSearchParams(location.search);
    const deepCode = cleanCode(qs.get('join') || '');
    const deepRid = !deepCode ? cleanText(qs.get('room') || '', 12) : '';
    if (deepCode.length === 4 || deepRid) {
      setTimeout(() => {
        if (net) return;
        if (deepCode.length === 4) join({ code: deepCode });
        else join({ rid: deepRid });
      }, 250);
    }
  }
  return {
    onShow(s) {
      curScreen = s;
      if (s !== 'setup') closePass();
      if (s === 'setup') { say(''); syncGate(); syncJoinBtn(); roomsSig = ''; pollRooms(); if (onlineMode()) measurePing(); startPoll(3000); }
      else if (s === 'home') startPoll(6000);
      else if (s === 'lobby') { drawSig = ''; drawLobby(); measurePing(); startPoll(3000); }
      else startPoll(0);
      if (s !== 'play' && toastEl.parentNode !== root) { toastEl.hidden = true; root.appendChild(toastEl); toastEl.classList.remove('in-play'); }
      syncSpec();
    },
    onMode(pm) { if (curScreen !== 'setup') return; syncGate(); if (pm === 'online') { roomsSig = ''; pollRooms(); measurePing(); } else closePass(); },
    onCfg() { if (net && net.role === 'host' && net.rid && !net.inMatch) bcast(); },
    syncGate,
    act(a) { // the end-of-match buttons
      if (a === 'again' && net && net.role === 'host') { kickOff(); return true; }
      if (a === 'tolobby' && net) { if (net.spectator) { leaveSpectating(); return true; } toLobby(); return true; }
      return false;
    },
    inLobby: () => !!net,
    get openCount() { return openCount; },
  };
}
