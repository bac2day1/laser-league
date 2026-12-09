// Persistent Career Meta, 20-Tier Season Battle Pass, 16 Achievements, and Match History (localStorage).
const KEY = 'll-rec1';

export const XP_PER_TIER = 400;

export const PASS_TIERS = [
  { tier: 1,  kind: 'trail',  id: 'ember',    name: 'FIRE TRAIL',      ico: '🔥', sw: 'linear-gradient(135deg,#ff3b00,#ffd23f)' },
  { tier: 2,  kind: 'stunfx', id: 'bolts',    name: 'BOLTS STUN',      ico: '⚡', sw: '#ffd23f' },
  { tier: 3,  kind: 'skin',   id: 'alt-1',    name: 'ALT SKINS · SET 1', ico: '🎭', sw: '#19e3ff' },
  { tier: 4,  kind: 'trail',  id: 'frost',    name: 'FROST TRAIL',     ico: '❄️', sw: 'linear-gradient(135deg,#5ce8ff,#d8f8ff)' },
  { tier: 5,  kind: 'stunfx', id: 'hearts',   name: 'HEARTS STUN',     ico: '💖', sw: '#ff6ba8' },
  { tier: 6,  kind: 'trail',  id: 'solar',    name: 'SOLAR TRAIL',     ico: '☀️', sw: 'linear-gradient(135deg,#ff7b1c,#fff08a)' },
  { tier: 7,  kind: 'stunfx', id: 'diamonds', name: 'GEMS STUN',       ico: '💎', sw: '#4df2ff' },
  { tier: 8,  kind: 'skin',   id: 'alt-2',    name: 'ALT SKINS · SET 2', ico: '🛡️', sw: '#9a7bff' },
  { tier: 9,  kind: 'trail',  id: 'plasma',   name: 'PLASMA TRAIL',    ico: '🟣', sw: 'linear-gradient(135deg,#a044ff,#19e3ff)' },
  { tier: 10, kind: 'stunfx', id: 'crowns',   name: 'CROWNS STUN',     ico: '👑', sw: '#ffd23f' },
  { tier: 11, kind: 'trail',  id: 'toxic',    name: 'TOXIC TRAIL',     ico: '☣️', sw: 'linear-gradient(135deg,#38ef7d,#d4ff2a)' },
  { tier: 12, kind: 'stunfx', id: 'birds',    name: 'BIRDS STUN',      ico: '🐦', sw: '#7dd3fc' },
  { tier: 13, kind: 'trail',  id: 'matrix',   name: 'CYBER TRAIL',     ico: '🟩', sw: 'linear-gradient(135deg,#00ff88,#0a5c36)' },
  { tier: 14, kind: 'skin',   id: 'alt-3',    name: 'PRESTIGE SKINS',  ico: '✨', sw: '#ff8a1f' },
  { tier: 15, kind: 'stunfx', id: 'flames',   name: 'FLAMES STUN',     ico: '🔥', sw: '#ff5a14' },
  { tier: 16, kind: 'trail',  id: 'rainbow',  name: 'RAINBOW TRAIL',   ico: '🌈', sw: 'linear-gradient(135deg,#ff2bd6,#00f5ff)' },
  { tier: 17, kind: 'stunfx', id: 'ghosts',   name: 'GHOSTS STUN',     ico: '👻', sw: '#b8f2ff' },
  { tier: 18, kind: 'trail',  id: 'galaxy',   name: 'NOVA TRAIL',      ico: '🌌', sw: 'linear-gradient(135deg,#5a2dff,#ff5cf4)' },
  { tier: 19, kind: 'stunfx', id: 'planets',  name: 'PLANETS STUN',    ico: '🪐', sw: '#a78bfa' },
  { tier: 20, kind: 'title',  id: 'apex',     name: 'APEX CHAMPION',   ico: '🏆', sw: 'linear-gradient(135deg,#ffd23f,#ff5a0a)' },
];

export const BADGES = [
  { id: 'firstWin',   name: 'FIRST VICTORY',    desc: 'Win a match',                         xp: 200, goal: 1,   val: (s) => s.wins,               unlock: { k: 'trail',  id: 'solar',    label: 'SOLAR trail' } },
  { id: 'hatTrick',   name: 'HAT TRICK',        desc: 'Score 10+ pts in one match',          xp: 200, goal: 10,  val: (s) => s.bestPts,            unlock: { k: 'trail',  id: 'ember',    label: 'FIRE trail' } },
  { id: 'sniper',     name: 'LONG-RANGE SNIPER',desc: 'Score a 3-pointer from 22+ m',        xp: 250, goal: 22,  val: (s) => Math.floor(s.longestGoal), unlock: { k: 'stunfx', id: 'diamonds', label: 'GEMS stun' } },
  { id: 'rocket',     name: 'ROCKET SCIENTIST', desc: 'Fire a 38+ m/s chain shot or rocket', xp: 250, goal: 38,  val: (s) => s.fastestShot,        unlock: { k: 'stunfx', id: 'bolts',    label: 'BOLTS stun' } },
  { id: 'solarComet', name: 'SOLAR COMET',      desc: 'Unleash a 60+ m/s Fiery Overcharge',  xp: 300, goal: 60,  val: (s) => s.fastestShot,        unlock: { k: 'stunfx', id: 'flames',   label: 'FLAMES stun' } },
  { id: 'wrecker',    name: 'WRECKING BALL',    desc: 'Land 4+ dive stuns in one match',     xp: 250, goal: 4,   val: (s) => s.bestStuns,          unlock: { k: 'trail',  id: 'plasma',   label: 'PLASMA trail' } },
  { id: 'trotter',    name: 'GLOBETROTTER',     desc: 'Complete 12+ team passes in a match', xp: 250, goal: 12,  val: (s) => s.bestPasses,         unlock: { k: 'stunfx', id: 'crowns',   label: 'CROWNS stun' } },
  { id: 'streak3',    name: 'UNSTOPPABLE',      desc: 'Win 3 matches in a row',              xp: 300, goal: 3,   val: (s) => s.bestStreak,         unlock: { k: 'trail',  id: 'galaxy',   label: 'NOVA trail' } },
  { id: 'explorer',   name: 'COURT EXPLORER',   desc: 'Play on 3 different courts',          xp: 200, goal: 3,   val: (s) => s.mapsPlayed.length,  unlock: { k: 'trail',  id: 'matrix',   label: 'CYBER trail' } },
  { id: 'allCourts',  name: 'WORLD TOUR',       desc: 'Play on all 6 bespoke courts',        xp: 350, goal: 6,   val: (s) => s.mapsPlayed.length,  unlock: { k: 'trail',  id: 'rainbow',  label: 'RAINBOW trail' } },
  { id: 'legend',     name: 'LEGEND SLAYER',    desc: 'Defeat Legend bots',                  xp: 350, goal: 1,   val: (s) => s.badges.includes('legend') ? 1 : 0, unlock: { k: 'stunfx', id: 'ghosts',   label: 'GHOSTS stun' } },
  { id: 'godSlayer',  name: 'GOD SLAYER',       desc: 'Defeat GOD-Mode hive-mind bots',      xp: 500, goal: 1,   val: (s) => s.badges.includes('godSlayer') ? 1 : 0, unlock: { k: 'trail',  id: 'toxic',    label: 'TOXIC trail' } },
  { id: 'centurion',  name: 'CENTURION',        desc: 'Score 100 career points',             xp: 300, goal: 100, val: (s) => s.totPts || 0,        unlock: { k: 'skin',   id: 'alt-1',    label: 'ALT SKINS' } },
  { id: 'sharpshoot', name: 'SHARPSHOOTER',     desc: 'Drain 10 career 3-pointers',          xp: 300, goal: 10,  val: (s) => s.totLongs || 0,      unlock: { k: 'trail',  id: 'frost',    label: 'FROST trail' } },
  { id: 'arcadePro',  name: 'ARCADE ACE',       desc: 'Score 2,500+ in 9-Hole Disc Golf',    xp: 250, goal: 2500,val: (s) => s.labBest9 || 0,      unlock: { k: 'stunfx', id: 'hearts',   label: 'HEARTS stun' } },
  { id: 'veteran',    name: 'ARENA VETERAN',    desc: 'Complete 10 full matches',            xp: 300, goal: 10,  val: (s) => s.matches,            unlock: { k: 'stunfx', id: 'planets',  label: 'PLANETS stun' } },
];

const BLANK = () => ({
  matches: 0, wins: 0, streak: 0, bestStreak: 0,
  xp: 0, bestPts: 0, longestGoal: 0, fastestShot: 0, bestStuns: 0, bestPasses: 0, bestLongs: 0,
  totPts: 0, totPasses: 0, totStuns: 0, totLongs: 0,
  labBest9: 0, labGolds: 0, labDroneCombo: 0,
  mapCounts: {}, heroCounts: {},
  mapsPlayed: [], badges: [], freePlay: true,
  history: [],
});

let state = null;
export function loadRecords() {
  if (state) return state;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    state = raw ? {
      ...BLANK(), ...raw,
      mapCounts: raw.mapCounts && typeof raw.mapCounts === 'object' ? raw.mapCounts : {},
      heroCounts: raw.heroCounts && typeof raw.heroCounts === 'object' ? raw.heroCounts : {},
      mapsPlayed: Array.isArray(raw.mapsPlayed) ? raw.mapsPlayed : [],
      badges: Array.isArray(raw.badges) ? raw.badges : [],
      history: Array.isArray(raw.history) ? raw.history : [],
    } : BLANK();
  } catch { state = BLANK(); }
  return state;
}

function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ } }

export function passProgress() {
  const s = loadRecords();
  const tier = Math.min(20, 1 + Math.floor((s.xp || 0) / XP_PER_TIER));
  const into = (s.xp || 0) % XP_PER_TIER;
  return { xp: s.xp || 0, tier, into, needed: XP_PER_TIER, pct: tier >= 20 ? 100 : Math.round((into / XP_PER_TIER) * 100) };
}

export function setFreePlay(on) {
  const s = loadRecords(); s.freePlay = !!on; save(); return s.freePlay;
}

export function isUnlocked(kind, id) {
  const s = loadRecords();
  if (s.freePlay) return true;
  const pt = PASS_TIERS.find((t) => t.kind === kind && t.id === id);
  if (pt && passProgress().tier >= pt.tier) return true;
  const req = BADGES.find((b) => b.unlock.k === kind && b.unlock.id === id);
  return !req || s.badges.includes(req.id);
}

export function unlockHint(kind, id) {
  const pt = PASS_TIERS.find((t) => t.kind === kind && t.id === id);
  const req = BADGES.find((b) => b.unlock.k === kind && b.unlock.id === id);
  if (pt && req) return `Battle Pass Tier ${pt.tier} or ${req.name}`;
  if (pt) return `Battle Pass Tier ${pt.tier}`;
  return req ? `${req.name}: ${req.desc}` : '';
}

export function recordMatch(m) {
  const s = loadRecords();
  const newRecords = [], newBadges = [];
  s.matches++;
  s.totPts = (s.totPts || 0) + (m.pts || 0);
  s.totPasses = (s.totPasses || 0) + (m.passes || 0);
  s.totStuns = (s.totStuns || 0) + (m.stuns || 0);
  s.totLongs = (s.totLongs || 0) + (m.longs || 0);
  if (m.mapName || m.map) { const mk = m.mapName || m.map; s.mapCounts[mk] = (s.mapCounts[mk] || 0) + 1; }
  if (m.hero) { s.heroCounts[m.hero] = (s.heroCounts[m.hero] || 0) + 1; }

  let gainedXp = 120 + (m.won ? 180 : 0) + (m.pts || 0) * 12 + (m.passes || 0) * 10 + (m.stuns || 0) * 18 + (m.longs || 0) * 25;

  if (m.won) {
    s.wins++; s.streak++;
    if (s.streak > s.bestStreak) { s.bestStreak = s.streak; if (s.bestStreak >= 2) newRecords.push(`${s.bestStreak} WIN STREAK`); }
  } else { s.streak = 0; }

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
    if (b) { newBadges.push(b); gainedXp += b.xp || 200; }
  };
  award('firstWin',   m.won);
  award('hatTrick',   (m.pts || 0) >= 10);
  award('sniper',     (m.longestGoal || 0) >= 22);
  award('rocket',     (m.fastestShot || 0) >= 38);
  award('solarComet', (m.fastestShot || 0) >= 60);
  award('wrecker',    (m.stuns || 0) >= 4);
  award('trotter',    (m.passes || 0) >= 12);
  award('streak3',    s.bestStreak >= 3);
  award('explorer',   s.mapsPlayed.length >= 3);
  award('allCourts',  s.mapsPlayed.length >= 6);
  award('legend',     m.won && (m.skill || 0) >= 1);
  award('godSlayer',  m.won && (m.skill || 0) >= 2);
  award('centurion',  s.totPts >= 100);
  award('sharpshoot', s.totLongs >= 10);
  award('arcadePro',  (s.labBest9 || 0) >= 2500);
  award('veteran',    s.matches >= 10);

  s.xp = (s.xp || 0) + gainedXp;
  s.history.unshift({
    at: Date.now(), won: !!m.won, scoreA: m.pts || 0, scoreB: m.oppPts || 0,
    map: m.mapName || m.map || 'CLASSIC', lvl: m.lvl || 'PRO', hero: m.hero || '',
    longest: +(m.longestGoal || 0).toFixed(1), fastest: Math.round(m.fastestShot || 0), stuns: m.stuns || 0, passes: m.passes || 0,
  });
  if (s.history.length > 30) s.history.length = 30;
  save();
  return { newRecords, newBadges, gainedXp };
}

export function recordLabResult({ score9 = 0, golds = 0, droneCombo = 0 } = {}) {
  const s = loadRecords();
  let newBest9 = false, newBestDrone = false;
  if (score9 > (s.labBest9 || 0)) { s.labBest9 = score9; newBest9 = true; s.xp = (s.xp || 0) + 150; }
  if (golds > (s.labGolds || 0)) s.labGolds = golds;
  if (droneCombo > (s.labDroneCombo || 0)) { s.labDroneCombo = droneCombo; newBestDrone = true; s.xp = (s.xp || 0) + 100; }
  if (s.labBest9 >= 2500 && !s.badges.includes('arcadePro')) { s.badges.push('arcadePro'); s.xp = (s.xp || 0) + 250; }
  save();
  return { newBest9, newBestDrone, best9: s.labBest9, bestDrone: s.labDroneCombo };
}

export function resetRecords() {
  state = BLANK(); save(); return state;
}
