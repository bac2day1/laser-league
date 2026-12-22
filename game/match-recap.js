const teams = { A: 'Cyan', B: 'Orange' };
const awards = { mvp: 'MVP', play: 'Playmaker', clutch: 'Clutch' };
const views = {
  Overview: ['pts', 'ast', 'passes', 'saves'],
  Defense: ['steals', 'blocks', 'stuns', 'jukes'],
  Shooting: ['goals', 'longs', 'fastest', 'longest'],
};
const labels = {
  pts: 'Points', ast: 'Assists', passes: 'Passes', saves: 'Saves',
  steals: 'Steals', blocks: 'Blocks', stuns: 'Stuns', jukes: 'Jukes',
  goals: 'Goals', longs: '3-pt', fastest: 'Top shot', longest: 'Longest',
};
const teamKeys = { passes: 'pass', saves: 'save', steals: 'steal', blocks: 'block', stuns: 'stun', jukes: 'juke', longs: 'long' };

function node(tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  if (text != null) el.textContent = text;
  return el;
}

function stat(key, value) {
  const number = Number(value) || 0;
  const el = node('span', `mc-value${number ? '' : ' zero'}`, key === 'longest' ? number.toFixed(1) : number);
  if (key === 'fastest' || key === 'longest') el.append(node('small', '', key === 'fastest' ? ' m/s' : ' m'));
  return el;
}

function totals(players, team, sc, mt) {
  const result = {};
  for (const key of Object.keys(labels)) {
    const values = players.map(p => Number(p[key]) || 0);
    const recorded = mt[teamKeys[key] || key]?.[team] || 0;
    // Team counters can include plays by departed players; speeds and distances are records, not sums.
    result[key] = key === 'longest' || key === 'fastest'
      ? Math.max(recorded, ...values)
      : Math.max(recorded, values.reduce((sum, n) => sum + n, 0));
  }
  result.pts = sc[team] ?? result.pts;
  return result;
}

export function renderMatchRecap(finEl, { psList, mt, sc, mine, awMap, exhibition, on, isMine, myTitle }) {
  const board = finEl.querySelector('.fin-teams');
  finEl.classList.toggle('is-exhibition', !!exhibition);
  finEl.querySelector('.fin-pro').scrollTop = 0;
  board.replaceChildren();
  board.setAttribute('aria-label', 'Box score');

  const toolbar = node('div', 'mc-toolbar');
  const controls = node('div', 'mc-views');
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Show team statistics');
  toolbar.append(node('h2', '', 'Box score'), node('span', 'mc-hint', 'Select a player for full stats'), controls);
  board.append(toolbar);

  const detail = node('section', 'mc-detail');
  detail.setAttribute('aria-live', 'polite');
  detail.setAttribute('aria-atomic', 'true');
  const rows = new Map();
  const columns = [];
  const me = psList.find(isMine);
  const nameOf = p => String(p.name || p.p?.callsign || (isMine(p) ? 'You' : 'Player'));

  function select(player) {
    for (const [p, row] of rows) row.setAttribute('aria-pressed', String(p === player));
    detail.dataset.team = player.team;
    const identity = node('div', 'mc-id');
    identity.append(node('span', '', `${teams[player.team]} · Player stats`), node('strong', '', nameOf(player)));
    if (player === me && myTitle?.name) identity.append(node('small', '', myTitle.name));
    const stats = node('dl', 'mc-stats');
    for (const [key, label] of Object.entries(labels)) {
      const cell = node('div', '');
      const value = node('dd', '');
      value.append(stat(key, player[key]));
      cell.append(node('dt', '', label), value);
      stats.append(cell);
    }
    detail.replaceChildren(identity, stats);
  }

  for (const [team, name] of Object.entries(teams)) {
    const players = psList.filter(p => p.team === team).sort((a, b) => b.pts - a.pts || b.ast - a.ast || b.passes - a.passes);
    const box = node('section', 'fin-box');
    box.dataset.team = team;
    box.setAttribute('aria-label', `${name} squad`);
    const head = node('div', 'mc-line mc-head');
    const body = node('div', 'fb-body');
    const total = node('div', 'mc-line fb-tot');
    head.append(node('h3', '', name + (on && team === mine ? ' · You' : '')));
    total.append(node('strong', '', 'Team total'));
    columns.push([head, null], [total, totals(players, team, sc, mt)]);
    for (const player of players) {
      const row = node('button', 'mc-line mc-player');
      row.type = 'button';
      const who = node('span', 'mc-name');
      const name = nameOf(player);
      const jersey = name.match(/^(.+) #(\d{1,2})$/);
      if (jersey) who.append(node('span', 'mc-number', jersey[2]));
      who.append(node('strong', '', jersey ? jersey[1] : name));
      const award = awMap.get(player);
      if (player === me && name.toUpperCase() !== 'YOU') who.append(node('span', 'mc-you', 'You'));
      if (award) who.append(node('span', `mc-award ${award}`, awards[award]));
      row.title = `View full stats for ${name}`;
      row.append(who);
      row.addEventListener('click', () => {
        select(player);
        detail.scrollIntoView({ block: 'nearest' });
      });
      rows.set(player, row);
      columns.push([row, player]);
      body.append(row);
    }
    box.append(head, body, total);
    board.append(box);
  }

  function show(view) {
    for (const button of controls.children) button.setAttribute('aria-pressed', String(button.dataset.view === view));
    const keys = views[view];
    for (const [line, data] of columns) {
      line.replaceChildren(line.firstChild, ...keys.map(k => data ? stat(k, data[k]) : node('span', '', labels[k])));
      if (rows.has(data)) {
        const info = [nameOf(data), data === me && 'You', awards[awMap.get(data)],
          ...keys.map((key, i) => `${labels[key]} ${line.children[i + 1].textContent}`)];
        line.setAttribute('aria-label', info.filter(Boolean).join(', '));
      }
    }
  }

  for (const view of Object.keys(views)) {
    const button = node('button', '', view);
    button.type = 'button';
    button.dataset.view = view;
    button.addEventListener('click', () => show(view));
    controls.append(button);
  }
  show('Overview');
  const selected = me || psList.find(p => awMap.get(p) === 'mvp') || psList[0];
  if (selected) {
    board.append(detail);
    select(selected);
  }
}
