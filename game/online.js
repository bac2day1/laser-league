// Online play: host a game or join one with a four-letter code, pick teams in a lobby, then play together (up to eight people, bots fill every empty seat).
// The host's browser runs the match and streams it; everybody else sends their stick, aim and button presses. The little game server (serve.mjs) only passes messages between them.
import { HEROES } from '../shared/kkroster.js';
import { portrait } from './heroview.js';
import { trailOk, stunOk, randTrail, randStun } from './cosmetics.js';

const NAME_KEY = 'll-name';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [b[i], b[j]] = [b[j], b[i]]; } return b; };
const cleanName = (s) => String(s ?? '').replace(/[^\w .\-!?]/g, '').trim().slice(0, 14) || 'PLAYER';
const heroOf = (id) => HEROES.find((h) => h.id === id) || HEROES[0];

export const onlineMarkup = ({ maps, LEVELS, TARGETS, back }) => `
    <section class="scr online" data-n="online">
      <div class="card">
        <h2>PLAY ONLINE</h2>
        <div class="lab">YOUR NAME</div>
        <input class="in nm" maxlength="14" placeholder="PLAYER" autocomplete="off" spellcheck="false" aria-label="Your name">
        <div class="lab">START A GAME</div>
        <button class="b big wide" data-ol="host"><span>HOST A GAME</span></button>
        <div class="tip">Friends on your Wi-Fi or network join with the address and code you get. Up to 8 players, bots fill the rest.</div>
        <div class="lab">JOIN A GAME</div>
        <div class="joinrow"><input class="in code" maxlength="4" placeholder="CODE" autocomplete="off" spellcheck="false" aria-label="Room code"><button class="b" data-ol="join"><span>JOIN</span></button></div>
        <div class="rooms"></div>
        <div class="olmsg" role="status"></div>
        <div class="acts"><button class="b sm" data-go="home">${back}<span>BACK</span></button></div>
      </div>
    </section>

    <section class="scr lobby" data-n="lobby">
      <div class="card">
        <div class="lb-head"><h2>LOBBY</h2><div class="lb-code"><small>ROOM CODE</small><b>----</b></div></div>
        <div class="lb-addr"></div>
        <div class="teams"><div class="col tma"><h3>CYAN</h3><div class="seats"></div><button class="b sm" data-ol="team" data-team="A"><span>JOIN CYAN</span></button></div><div class="col tmb"><h3>ORANGE</h3><div class="seats"></div><button class="b sm" data-ol="team" data-team="B"><span>JOIN ORANGE</span></button></div></div>
        <div class="lb-cfg host-only">
          <div><div class="lab">COURT</div><div class="seg" data-k="map">${maps.map((m) => `<button data-v="${m.id}">${m.name}</button>`).join('')}</div></div>
          <div><div class="lab">MATCH LENGTH</div><div class="seg" data-k="target">${TARGETS.map((n) => `<button data-v="${n}">FIRST TO ${n}</button>`).join('')}</div></div>
          <div><div class="lab">BOT LEVEL</div><div class="seg" data-k="skill">${LEVELS.map((l) => `<button data-v="${l.id}">${l.name}</button>`).join('')}</div></div>
        </div>
        <div class="lb-line client-only"></div>
        <div class="lb-note host-only">Dedicated Server Hosted (120 Hz + Instant Event Push) — All physics &amp; AI run on the server for max 144+ FPS and ultra-low ping.</div>
        <div class="acts"><button class="b sm" data-ol="leave">${back}<span>LEAVE</span></button><button class="b sm host-only" data-ol="list"><span>LISTED</span></button><button class="b sm host-only" data-ol="copy"><span>COPY INVITE</span></button><button class="b sm" data-go="locker"><span>HERO LOCKER</span></button><button class="b big host-only" data-ol="start"><span>KICK OFF</span></button><div class="waitline client-only">WAITING FOR THE HOST TO KICK OFF</div></div>
      </div>
    </section>`;

export function mountOnline(ctx) {
  const { flow, root, $, $$, S, kitOf, show, LEVELS, TARGETS } = ctx;
  let ws = null, net = null, roomsT = 0, drawSig = '', pickSig = '', toastT = 0;
  const toastEl = document.createElement('div'); toastEl.className = 'fe-toast'; toastEl.hidden = true; root.appendChild(toastEl);
  const nameIn = $('.online .nm'), codeIn = $('.online .code'), olmsg = $('.online .olmsg');
  nameIn.value = (() => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } })();
  const myName = () => cleanName(nameIn.value);
  const say = (m) => { olmsg.textContent = m || ''; };
  const toast = (m) => { toastEl.textContent = m; toastEl.hidden = false; toastEl.classList.remove('in'); void toastEl.offsetWidth; toastEl.classList.add('in'); clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 4600); };
  const send = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
  const cfgNow = () => ({ map: S().map, target: S().target, skill: S().skill });
  const pickNow = () => { const s = S(); return { name: myName(), hero: s.hero, kit: kitOf(s.hero), trail: s.trail, stunfx: s.stunfx }; };
  const cleanPick = (h) => {
    const hero = heroOf(h && h.hero), kit = Math.max(0, Math.min((hero.skins || 1) - 1, Number(h && h.kit) | 0));
    return { name: cleanName(h && h.name), hero: hero.id, kit, trail: trailOk(h && h.trail) ? h.trail : 'team', stunfx: stunOk(h && h.stunfx) ? h.stunfx : 'stars' };
  };

  function connect() {
    return new Promise((res, rej) => {
      let w; try { w = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`); } catch (e) { rej(e); return; }
      const t = setTimeout(() => { try { w.close(); } catch { /* already closed */ } rej(new Error('timeout')); }, 6000);
      w.onopen = () => { clearTimeout(t); ws = w; w.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (w === ws) handle(m); }; w.onclose = () => { if (w === ws) lost('The connection to the game was lost.'); }; res(w); };
      w.onerror = () => { clearTimeout(t); rej(new Error('no server')); };
    });
  }
  const leaveNet = () => { const w = ws; send({ t: 'leave' }); ws = null; net = null; drawSig = ''; try { w && w.close(); } catch { /* already closed */ } };
  function lost(msg) {
    const had = net, w = ws; ws = null; net = null; drawSig = ''; try { w && w.close(); } catch { /* already closed */ } if (!had) return;
    if (flow.ONLINE) flow.goHome(true);
    toast(msg); show('home');
  }

  // ---------------------------------------------------------------- hosting and joining
  async function host() {
    if (net) return; say('Starting your game...');
    try { await connect(); } catch { say('Could not reach the game server. Open the game from the address the server printed, then try again.'); return; }
    net = { role: 'host', me: 0, code: '', players: [], cfg: cfgNow(), lan: [], port: 0, inMatch: false, listed: true };
    send({ t: 'host', name: myName(), max: 8, listed: true });
  }
  async function join(code) {
    if (net) return; code = String(code || '').trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(code)) { say('Type the 4-letter code the host gave you.'); return; }
    say('Joining...');
    try { await connect(); } catch { say('Could not reach the game server. Open the game from the host\'s address, then try again.'); return; }
    net = { role: 'client', me: -1, code, players: [], cfg: cfgNow(), inMatch: false };
    send({ t: 'join', code });
  }
  function addPlayer(pid, h) { // host: a new or updated player
    let p = net.players.find((q) => q.pid === pid); const info = cleanPick(h);
    if (!p) { const a = net.players.filter((q) => q.team === 'A').length, b = net.players.filter((q) => q.team === 'B').length; p = { pid, team: a <= b ? 'A' : 'B', ...info }; net.players.push(p); }
    else Object.assign(p, info);
  }
  const bcast = () => { if (!net || net.role !== 'host') return; net.cfg = cfgNow(); send({ t: 'all', d: { t: 'lobby', players: net.players, cfg: net.cfg } }); drawLobby(); };
  const setTeam = (pid, team) => { const p = net.players.find((q) => q.pid === pid); if (!p || p.team === team || net.players.filter((q) => q.team === team).length >= 4) return; p.team = team; };

  function buildRoster() { // 4 seats a team: humans take the three skater seats first (a fourth human takes the goal), bots take every other seat with heroes nobody picked
    const used = new Set(net.players.map((p) => p.hero)), spare = shuffle(HEROES.filter((h) => !used.has(h.id))), roster = [];
    for (const team of ['A', 'B']) {
      const seats = [null, null, null, null], order = [1, 2, 3, 0];
      net.players.filter((p) => p.team === team).slice(0, 4).forEach((p, i) => { seats[order[i]] = p; });
      for (let slot = 0; slot < 4; slot++) {
        const p = seats[slot];
        if (p) roster.push({ team, slot, pid: p.pid, name: p.name, hero: p.hero, kit: p.kit, trail: p.trail, stunfx: p.stunfx });
        else { const h = spare.pop() || HEROES[(Math.random() * HEROES.length) | 0]; roster.push({ team, slot, pid: null, name: null, hero: h.id, kit: Math.random() < 0.5 ? 0 : (Math.random() * (h.skins || 1)) | 0, trail: randTrail(), stunfx: randStun() }); }
      }
    }
    return roster;
  }
  function begin(roster, cfg) {
    net.inMatch = true; net.roster = roster;
    const c = { map: flow.maps.some((m) => m.id === cfg.map) ? cfg.map : 'classic', target: TARGETS.includes(Number(cfg.target)) ? Number(cfg.target) : 10, skill: LEVELS.some((l) => l.id === Number(cfg.skill)) ? Number(cfg.skill) : 0 };
    // Dedicated server runs authoritative 60 Hz physics & AI -> EVERY player (even the lobby leader!) runs as a thin high-FPS client with frame-0 prediction!
    flow.startOnline({ role: 'client', leader: net.role === 'host', me: net.me, roster, map: c.map, target: c.target, skill: c.skill, up: (d) => send({ t: 'srvIn', d }), leave: leaveNet });
    show('play');
  }
  function kickOff() {
    if (!net || net.role !== 'host') return;
    const roster = buildRoster(), cfg = cfgNow();
    send({ t: 'srvStart', roster, cfg });
  }
  function toLobby() {
    if (!net || net.role !== 'host') return;
    send({ t: 'srvLobby' });
  }

  function handle(m) {
    switch (m.t) {
      case 'hosted': if (!net) break; net.code = m.code; net.lan = m.lan || []; net.port = m.port || location.port; net.me = 0; net.players = [{ pid: 0, team: 'A', ...cleanPick(pickNow()) }]; say(''); show('lobby'); bcast(); break;
      case 'joined': if (!net) break; net.me = m.id; net.code = m.code; say(''); send({ t: 'up', d: { t: 'hello', ...pickNow() } }); show('lobby'); drawLobby(); break;
      case 'err': say(m.msg || 'Something went wrong.'); if (net && net.me < 0 || net && !net.code) { const w = ws; ws = null; net = null; try { w && w.close(); } catch { /* already closed */ } } break;
      case 'peer': if (net && net.role === 'host' && net.inMatch) { send({ t: 'to', id: m.id, d: { t: 'busy' } }); send({ t: 'kick', id: m.id }); } break;
      case 'gone': if (net && net.role === 'host') { const p = net.players.find((q) => q.pid === m.id); net.players = net.players.filter((q) => q.pid !== m.id); if (net.inMatch) flow.onlineDrop(m.id); if (p) toast(`${p.name} left the game.`); bcast(); } break;
      case 'from': { // host: a player sent something
        if (!net || net.role !== 'host') break; const d = m.d || {};
        if (d.t === 'hello') { if (!net.inMatch) { addPlayer(m.id, d); bcast(); } }
        else if (d.t === 'team') { if (!net.inMatch) { setTeam(m.id, d.team === 'B' ? 'B' : 'A'); bcast(); } }
        else if (net.inMatch) flow.onlineIn(d, m.id);
        break;
      }
      case 'srvBegin': if (net) begin(m.roster, m.cfg || {}); break;
      case 'srvSnap': if (net && m.d) flow.onlineFromHost(m.d); break;
      case 'srvLobby': if (net) { net.inMatch = false; flow.goHome(true); show('lobby'); if (net.role === 'host') bcast(); else drawLobby(); } break;
      case 'msg': { // lobby sync messages from leader
        if (!net || net.role !== 'client') break; const d = m.d || {};
        if (d.t === 'lobby') { net.players = Array.isArray(d.players) ? d.players : []; net.cfg = d.cfg || net.cfg; drawLobby(); }
        else if (d.t === 'busy') lost('That game is already in a match. Try again when it ends.');
        break;
      }
      case 'closed': lost(m.why === 'kicked' ? 'The host removed you from the game.' : 'The host left, so the game ended.'); break;
      default:
    }
  }

  // ---------------------------------------------------------------- the lobby screen
  const addrText = () => {
    const pref = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3), ips = [...net.lan].sort((a, b) => pref(a) - pref(b)), path = location.pathname + '?view=3d';
    return { ips, url: ips.length ? `http://${ips[0]}:${net.port}${path}` : '' };
  };
  function drawLobby() {
    const L = $('.lobby'); if (!net) return;
    const isHost = net.role === 'host', me = net.players.find((p) => p.pid === net.me), cfg = isHost ? cfgNow() : net.cfg || {};
    L.classList.toggle('is-host', isHost);
    $('.lb-code b', L).textContent = net.code || '----';
    const a = isHost ? addrText() : null;
    $('.lb-addr', L).innerHTML = isHost ? (a.url ? `Friends on your network open <b>${esc(a.url)}</b> and type the code${a.ips.length > 1 ? `<small> (other addresses: ${a.ips.slice(1).map(esc).join(', ')})</small>` : ''}.` : 'Share the address of this page and the code. Players on the same network use this computer\'s address.') : `You joined game <b>${esc(net.code)}</b>.`;
    const lv = LEVELS.find((l) => l.id === Number(cfg.skill)), mp = flow.maps.find((m) => m.id === cfg.map);
    $('.lb-line', L).textContent = `${mp ? mp.name : 'CLASSIC'} · FIRST TO ${cfg.target || 10} · ${lv ? lv.name : 'PRO'} BOTS`;
    $('[data-ol=list] span', L).textContent = net.listed ? 'LISTED' : 'PRIVATE';
    const sig = JSON.stringify([net.players, net.me, net.role]);
    $$('.col', L).forEach((col) => {
      const team = col.classList.contains('tma') ? 'A' : 'B', hs = net.players.filter((p) => p.team === team), btn = $('[data-ol=team]', col);
      btn.disabled = !!me && (me.team === team || hs.length >= 4); btn.hidden = !me;
      if (sig === drawSig) return;
      $('.seats', col).innerHTML = hs.map((p) => `<div class="seat h${p.pid === net.me ? ' me' : ''}"><img class="chip" alt="" data-h="${esc(p.hero)}" data-k="${p.kit}"><span><b>${esc(p.name)}</b><small>${p.pid === net.me ? 'YOU' : p.pid === 0 ? 'HOST' : 'PLAYER'}</small></span>${isHost && p.pid !== 0 ? `<button class="rx" data-ol="kick" data-pid="${p.pid}" title="Remove player">×</button>` : ''}</div>`).join('')
        + Array.from({ length: 4 - hs.length }, () => '<div class="seat bot"><i>BOT</i><span><small>Computer player</small></span></div>').join('');
      $$('img.chip', col).forEach((im) => portrait(im.dataset.h, Number(im.dataset.k), true).then((u) => { if (u) im.src = u; }));
    });
    drawSig = sig;
  }

  // ---------------------------------------------------------------- open games on this server
  async function pollRooms() {
    try {
      const list = await (await fetch('/api/rooms', { cache: 'no-store' })).json(), el = $('.online .rooms');
      el.innerHTML = list.length ? list.map((r) => `<button class="room" data-ol="room" data-code="${esc(r.code)}"><b>${esc(r.name)}</b><small>${r.players}/${r.max}</small><em>${esc(r.code)}</em></button>`).join('') : '<div class="none">No open games right now. Host one, or type a code.</div>';
    } catch { $('.online .rooms').innerHTML = '<div class="none">The game server is not reachable from this page.</div>'; }
  }

  // ---------------------------------------------------------------- clicks and keys
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-ol]'); if (!t || !root.contains(t)) return; const a = t.dataset.ol;
    try { flow.wake?.(); } catch { /* audio is optional */ }
    if (a === 'host') { try { localStorage.setItem(NAME_KEY, myName()); } catch { /* storage may be blocked */ } host(); }
    else if (a === 'join') { try { localStorage.setItem(NAME_KEY, myName()); } catch { /* storage may be blocked */ } join(codeIn.value); }
    else if (a === 'room') join(t.dataset.code);
    else if (a === 'leave') { leaveNet(); show('home'); }
    else if (a === 'team') { if (!net) return; if (net.role === 'host') { setTeam(0, t.dataset.team); bcast(); } else send({ t: 'up', d: { t: 'team', team: t.dataset.team } }); }
    else if (a === 'kick') send({ t: 'kick', id: Number(t.dataset.pid) });
    else if (a === 'list') { if (net && net.role === 'host') { net.listed = !net.listed; send({ t: 'listed', v: net.listed }); drawLobby(); } }
    else if (a === 'start') kickOff();
    else if (a === 'copy' && net) { const x = addrText(), txt = `Join my Laser League game! Open ${x.url || 'the host\'s address'} and enter code ${net.code}`; navigator.clipboard?.writeText(txt).then(() => toast('Invite copied. Paste it to your friends.'), () => toast(txt)); }
  });
  codeIn.addEventListener('input', () => { codeIn.value = codeIn.value.replace(/[^a-zA-Z]/g, '').toUpperCase(); });
  codeIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') join(codeIn.value); });
  for (const el of [nameIn, codeIn]) el.addEventListener('keydown', (e) => e.stopPropagation());

  // keep the lobby in step: the host's court and length picks and everyone's hero picks reach the room
  setInterval(() => {
    if (!net || !net.code) return;
    if (net.inMatch) return;
    const sig = JSON.stringify([pickNow(), net.role === 'host' ? cfgNow() : 0]); if (sig === pickSig) return; pickSig = sig;
    if (net.role === 'host') { addPlayer(0, pickNow()); bcast(); } else send({ t: 'up', d: { t: 'hello', ...pickNow() } });
  }, 400);

  return {
    onShow(s) {
      clearInterval(roomsT); if (s === 'online') { say(''); pollRooms(); roomsT = setInterval(pollRooms, 3000); }
      if (s === 'lobby') { drawSig = ''; drawLobby(); }
    },
    act(a) { // the end-of-match buttons
      if (a === 'again' && net && net.role === 'host') { kickOff(); return true; }
      if (a === 'tolobby') { toLobby(); return true; }
      return false;
    },
    inLobby: () => !!net,
  };
}
