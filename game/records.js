// Persistent personal records, match history, and milestone unlocks (localStorage).
const KEY = 'll-rec1';

export const BADGES = [
  { id: 'firstWin',   name: 'FIRST VICTORY',    desc: 'Win a match',                         unlock: { k: 'trail',  id: 'solar',    label: 'SOLAR trail' } },
  { id: 'sniper',     name: 'LONG-RANGE SNIPER', desc: 'Score a 3-pointer from 22+ m',       unlock: { k: 'stunfx', id: 'diamonds', label: 'GEMS stun' } },
  { id: 'rocket',     name: 'ROCKET SCIENTIST', desc: 'Fire a 34+ m/s one-timer rocket',     unlock: { k: 'stunfx', id: 'bolts',    label: 'BOLTS stun' } },
  { id: 'wrecker',    name: 'WRECKING BALL',    desc: 'Land 4+ dive stuns in one match',     unlock: { k: 'trail',  id: 'plasma',   label: 'PLASMA trail' } },
  { id: 'trotter',    name: 'GLOBETROTTER',     desc: 'Complete 12+ team passes in a match', unlock: { k: 'stunfx', id: 'crowns',   label: 'CROWNS stun' } },
  { id: 'streak3',    name: 'UNSTOPPABLE',      desc: 'Win 3 matches in a row',              unlock: { k: 'trail',  id: 'galaxy',   label: 'NOVA trail' } },
  { id: 'explorer',   name: 'COURT EXPLORER',   desc: 'Play on 3 different courts',          unlock: { k: 'trail',  id: 'matrix',   label: 'CYBER trail' } },
  { id: 'legend',     name: 'LEGEND SLAYER',    desc: 'Defeat Legend bots',                  unlock: { k: 'stunfx', id: 'flames',   label: 'FLAMES + GHOSTS stuns' } },
];

const BLANK = () => ({
  matches: 0, wins: 0, streak: 0, bestStreak: 0,
  bestPts: 0, longestGoal: 0, fastestShot: 0, bestStuns: 0, bestPasses: 0, bestLongs: 0,
  labBest9: 0, labGolds: 0, labDroneCombo: 0,
  mapsPlayed: [], badges: [], freePlay: true, // Free Play defaults ON so every cosmetic is immediately tryable in Locker, while still earning badges & records!
  history: [],
});

let state = null;
export function loadRecords() {
  if (state) return state;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    state = raw ? { ...BLANK(), ...raw, mapsPlayed: Array.isArray(raw.mapsPlayed) ? raw.mapsPlayed : [], badges: Array.isArray(raw.badges) ? raw.badges : [], history: Array.isArray(raw.history) ? raw.history : [] } : BLANK();
  } catch { state = BLANK(); }
  return state;
}

function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ } }

export function setFreePlay(on) {
  const s = loadRecords(); s.freePlay = !!on; save(); return s.freePlay;
}

export function isUnlocked(kind, id) {
  const s = loadRecords();
  if (s.freePlay) return true;
  const req = BADGES.find((b) => b.unlock.k === kind && (b.unlock.id === id || (b.id === 'legend' && kind === 'stunfx' && id === 'ghosts')));
  return !req || s.badges.includes(req.id);
}

export function unlockHint(kind, id) {
  const req = BADGES.find((b) => b.unlock.k === kind && (b.unlock.id === id || (b.id === 'legend' && kind === 'stunfx' && id === 'ghosts')));
  return req ? `${req.name}: ${req.desc}` : '';
}

// Record a finished match and return { newRecords: string[], newBadges: Badge[] } for celebratory callouts!
export function recordMatch(m) {
  const s = loadRecords();
  const newRecords = [], newBadges = [];
  s.matches++;
  if (m.won) {
    s.wins++; s.streak++;
    if (s.streak > s.bestStreak) { s.bestStreak = s.streak; if (s.bestStreak >= 2) newRecords.push(`${s.bestStreak} WIN STREAK`); }
  } else {
    s.streak = 0;
  }
  const bump = (key, val, label) => {
    if (val > 0 && val > (s[key] || 0)) { s[key] = val; newRecords.push(label); }
  };
  bump('bestPts',     m.pts || 0,                 `HIGH SCORE ${m.pts} PTS`);
  bump('longestGoal', +(m.longestGoal || 0).toFixed(1), `LONGEST GOAL ${+(m.longestGoal || 0).toFixed(1)} M`);
  bump('fastestShot', Math.round(m.fastestShot || 0),   `FASTEST ROCKET ${Math.round(m.fastestShot || 0)} M/S`);
  bump('bestStuns',   m.stuns || 0,               `MOST STUNS (${m.stuns})`);
  bump('bestPasses',  m.passes || 0,              `MOST PASSES (${m.passes})`);
  bump('bestLongs',   m.longs || 0,               `MOST 3-POINTERS (${m.longs})`);
  if (m.map && !s.mapsPlayed.includes(m.map)) s.mapsPlayed.push(m.map);

  const award = (id, cond) => {
    if (!cond || s.badges.includes(id)) return;
    s.badges.push(id);
    const b = BADGES.find((x) => x.id === id);
    if (b) newBadges.push(b);
  };
  award('firstWin', m.won);
  award('sniper',   (m.longestGoal || 0) >= 22);
  award('rocket',   (m.fastestShot || 0) >= 34);
  award('wrecker',  (m.stuns || 0) >= 4);
  award('trotter',  (m.passes || 0) >= 12);
  award('streak3',  s.bestStreak >= 3);
  award('explorer', s.mapsPlayed.length >= 3);
  award('legend',   m.won && (m.skill || 0) >= 1);

  s.history.unshift({
    at: Date.now(), won: !!m.won, scoreA: m.pts || 0, scoreB: m.oppPts || 0,
    map: m.mapName || m.map || 'CLASSIC', lvl: m.lvl || 'PRO',
    longest: +(m.longestGoal || 0).toFixed(1), fastest: Math.round(m.fastestShot || 0), stuns: m.stuns || 0,
  });
  if (s.history.length > 8) s.history.length = 8;
  save();
  return { newRecords, newBadges };
}

export function recordLabResult({ score9 = 0, golds = 0, droneCombo = 0 } = {}) {
  const s = loadRecords();
  let newBest9 = false, newBestDrone = false;
  if (score9 > (s.labBest9 || 0)) { s.labBest9 = score9; newBest9 = true; }
  if (golds > (s.labGolds || 0)) s.labGolds = golds;
  if (droneCombo > (s.labDroneCombo || 0)) { s.labDroneCombo = droneCombo; newBestDrone = true; }
  save();
  return { newBest9, newBestDrone, best9: s.labBest9, bestDrone: s.labDroneCombo };
}

export function resetRecords() {
  state = BLANK(); save(); return state;
}
