// Persistent Career Meta, Season Battle Pass, Hero & Skin Packs, Unlockable Titles, and Achievements.
import { HERO_PACKS } from '../shared/kkroster.js';
import { decodeLook, partReward, stars } from './athlete-profile.js';

const KEY = 'll-rec1';
export const XP_PER_TIER = 400;

export const TITLES = [
  { id: '',           name: 'NO TITLE',       rar: 'base',   sub: 'Hide your player title' },
  { id: 'rookie',     name: 'ARENA ROOKIE',   rar: 'rare',   sub: 'Starter title · Always unlocked' },
  { id: 'runner',     name: 'DISC RUNNER',    rar: 'rare',   sub: 'Starter title · Always unlocked' },
  { id: 'breaker',    name: 'ANKLE BREAKER',  rar: 'epic',   sub: 'Battle Pass Tier 18' },
  { id: 'sniper',     name: 'SOLAR SNIPER',   rar: 'legend', sub: 'Battle Pass Tier 33' },
  { id: 'apex',       name: 'DISC CHAMPION',  rar: 'legend', sub: 'Season 1 Max Tier 40 Legendary Title' },
  // Achievement titles (the Battle Pass never gives these)
  { id: 'fresh',      name: 'FRESH DISC',     rar: 'rare',   sub: 'Achievement · Finish your first match' },
  { id: 'deadeye',    name: 'DEADEYE',        rar: 'epic',   sub: 'Achievement · Score from 30+ m out' },
  { id: 'rocketeer',  name: 'ROCKETEER',      rar: 'epic',   sub: 'Achievement · Fire a 52+ m/s shot' },
  { id: 'army',       name: 'ONE-DISC ARMY',  rar: 'epic',   sub: 'Achievement · 15+ points yourself in one match' },
  { id: 'wrecker',    name: 'WRECKING BALL',  rar: 'epic',   sub: 'Achievement · 7+ dive stuns in one match' },
  { id: 'crusher',    name: 'BONE CRUSHER',   rar: 'epic',   sub: 'Achievement · 150 career dive stuns' },
  { id: 'maestro',    name: 'MAESTRO',        rar: 'epic',   sub: 'Achievement · 15+ passes in one match' },
  { id: 'guardian',   name: 'GUARDIAN',       rar: 'epic',   sub: 'Achievement · 6+ saves in one match' },
  { id: 'cheeky',     name: 'CHEEKY',         rar: 'epic',   sub: 'Achievement · 6+ jukes in one match' },
  { id: 'wall',       name: 'THE WALL',       rar: 'legend', sub: 'Achievement · Shut out the other team' },
  { id: 'pleaser',    name: 'CROWD PLEASER',  rar: 'epic',   sub: 'Achievement · Win 25 matches' },
  { id: 'centurion',  name: 'CENTURION',      rar: 'epic',   sub: 'Achievement · 500 career points' },
  { id: 'arcadeace',  name: 'ARCADE ACE',     rar: 'epic',   sub: 'Achievement · 2,500+ in 9-Hole Disc Golf' },
  { id: 'godslayer',  name: 'KINGSLAYER',     rar: 'legend', sub: 'Achievement · Beat GOD-Mode bots' },
  { id: 'dynasty',    name: 'DYNASTY',        rar: 'legend', sub: 'Achievement · Win 100 matches' },
];

export const PASS_TIERS = [
  { tier: 1,  kind: 'stunfx', id: 'porkchops',      name: 'PORK CHOPS STUN',    ico: '🥩', sw: 'linear-gradient(135deg,#c85d38,#ffd23f)' },
  { tier: 2,  kind: 'pack',   id: 'pack-holiday',   name: 'HOLIDAY CREW',       ico: '🎅', sw: 'linear-gradient(135deg,#ff3b4e,#4df29c)' },
  { tier: 3,  kind: 'pack',   id: 'pack-skeletons', name: 'SKELETON CREW',      ico: '💀', sw: 'linear-gradient(135deg,#94a3b8,#19e3ff)' },
  { tier: 4,  kind: 'trail',  id: 'ember',          name: 'FIRE TRAIL',         ico: '🔥', sw: 'linear-gradient(135deg,#ff3b00,#ffd23f)' },
  { tier: 5,  kind: 'charm',  id: 'bowarrow',       name: 'BOW ARROW CHARM',    ico: '🏹', sw: 'linear-gradient(135deg,#19e3ff,#0ea5e9)' },
  { tier: 6,  kind: 'skin',   id: 'alt-1',          name: 'ALT SKINS · SET 1',  ico: '🎨', sw: 'linear-gradient(135deg,#19e3ff,#9a7bff)' },
  { tier: 7,  kind: 'pack',   id: 'pack-ll',        name: HERO_PACKS['pack-ll'].name, ico: '⚡', sw: 'linear-gradient(135deg,#19e3ff,#ff8a1f)' },
  { tier: 8,  kind: 'trail',  id: 'frost',          name: 'FROST TRAIL',        ico: '❄️', sw: 'linear-gradient(135deg,#3aa0ff,#c4f4ff)' },
  { tier: 8,  kind: 'skin',   id: 'bassline' },
  { tier: 9,  kind: 'skin',   id: 'skin-wolf',      name: 'WOLF FORM SKINS',    ico: '🐺', sw: 'linear-gradient(135deg,#8b5cf6,#38bdf8)' },
  { tier: 10, kind: 'charm',  id: 'cactus',         name: 'CACTUS CHARM',       ico: '🌵', sw: 'linear-gradient(135deg,#19e3ff,#38bdf8)' },
  { tier: 10, kind: 'skin',   id: 'moon-wolf' },
  { tier: 11, kind: 'stunfx', id: 'hearts',         name: 'HEARTS STUN',        ico: '💖', sw: '#ff4fa3' },
  { tier: 12, kind: 'charm',  id: 'heart',          name: 'HEART CHARM',        ico: '❤️', sw: 'linear-gradient(135deg,#9a7bff,#19e3ff)' },
  { tier: 13, kind: 'skin',   id: 'skin-flight',    name: 'FLIGHT MODE SKIN',   ico: '🚀', sw: 'linear-gradient(135deg,#38bdf8,#ffd23f)' },
  { tier: 14, kind: 'trail',  id: 'solar',          name: 'SOLAR TRAIL',        ico: '☀️', sw: 'linear-gradient(135deg,#ff5a1f,#fff2a6)' },
  { tier: 15, kind: 'charm',  id: 'trident',        name: 'TRIDENT CHARM',      ico: '🔱', sw: 'linear-gradient(135deg,#19e3ff,#0ea5e9)' },
  { tier: 15, kind: 'skin',   id: 'reef-sprite' },
  { tier: 16, kind: 'skin',   id: 'skin-creepy',    name: 'CREEPY ANIMATRONIC', ico: '🐻', sw: 'linear-gradient(135deg,#ef4444,#7c3aed)' },
  { tier: 17, kind: 'charm',  id: 'star',           name: 'SPARKLING STAR',     ico: '✨', sw: 'linear-gradient(135deg,#9a7bff,#19e3ff)' },
  { tier: 18, kind: 'title',  id: 'breaker',        name: 'ANKLE BREAKER',      ico: '⚡', sw: 'linear-gradient(135deg,#9a7bff,#19e3ff)' },
  { tier: 19, kind: 'stunfx', id: 'diamonds',       name: 'GEMS STUN',          ico: '💎', sw: '#19e3ff' },
  { tier: 20, kind: 'skin',   id: 'alt-2',          name: 'ALT SKINS · SET 2',  ico: '✨', sw: 'linear-gradient(135deg,#ff8a1f,#ff4fa3)' },
  { tier: 21, kind: 'pack',   id: 'pack-monster',   name: 'MONSTER COSTUMES',   ico: '👾', sw: 'linear-gradient(135deg,#22c55e,#a855f7)' },
  { tier: 22, kind: 'charm',  id: 'crown',          name: 'CROWN CHARM',        ico: '👑', sw: 'linear-gradient(135deg,#9a7bff,#ffd23f)' },
  { tier: 22, kind: 'skin',   id: 'sun-falcon' },
  { tier: 23, kind: 'trail',  id: 'plasma',         name: 'PLASMA TRAIL',       ico: '🔮', sw: 'linear-gradient(135deg,#19e3ff,#ff4fd8)' },
  { tier: 23, kind: 'skin',   id: 'petal-storm' },
  { tier: 24, kind: 'skin',   id: 'skin-4gtn',      name: '4GTN FORGOTTEN',     ico: '🤖', sw: 'linear-gradient(135deg,#64748b,#38bdf8)' },
  { tier: 25, kind: 'charm',  id: 'gem',            name: 'SPARKLE GEM CHARM',  ico: '💎', sw: 'linear-gradient(135deg,#9a7bff,#19e3ff)' },
  { tier: 26, kind: 'stunfx', id: 'pizzas',         name: 'PIZZA STUN',         ico: '🍕', sw: 'linear-gradient(135deg,#ec9838,#e62929)' },
  { tier: 27, kind: 'stunfx', id: 'ufos',           name: 'UFOS STUN',          ico: '🛸', sw: 'linear-gradient(135deg,#19e3ff,#5dff7a)' },
  { tier: 28, kind: 'charm',  id: 'bolt',           name: 'LIGHTNING CHARM',    ico: '⚡', sw: 'linear-gradient(135deg,#9a7bff,#ffd23f)' },
  { tier: 29, kind: 'trail',  id: 'toxic',          name: 'TOXIC TRAIL',        ico: '☢️', sw: 'linear-gradient(135deg,#0a6b4e,#9eff3b)' },
  { tier: 30, kind: 'stunfx', id: 'birds',          name: 'BIRDS STUN',         ico: '🐦', sw: '#4fc3ff' },
  { tier: 30, kind: 'skin',   id: 'crowned-stag' },
  { tier: 31, kind: 'pack',   id: 'pack-phantom',   name: 'PHANTOM SPECTRUM',   ico: '👻', sw: 'linear-gradient(135deg,#7c3aed,#19e3ff,#ff4fd8)' },
  { tier: 32, kind: 'charm',  id: 'earth',          name: 'EARTH CHARM',        ico: '🌍', sw: 'linear-gradient(135deg,#19e3ff,#9a7bff)' },
  { tier: 33, kind: 'title',  id: 'sniper',         name: 'SOLAR SNIPER',       ico: '🎯', sw: 'linear-gradient(135deg,#ff7b1c,#ffd23f)' },
  { tier: 34, kind: 'trail',  id: 'matrix',         name: 'CYBER TRAIL',        ico: '🟩', sw: 'linear-gradient(135deg,#076930,#2bff6e)' },
  { tier: 34, kind: 'skin',   id: 'basalt-ram' },
  { tier: 35, kind: 'charm',  id: 'angel',          name: 'WINGED HALO CHARM',  ico: '😇', sw: 'linear-gradient(135deg,#ff8a1f,#ffd23f)' },
  { tier: 36, kind: 'skin',   id: 'alt-3',          name: 'PRESTIGE SKINS',     ico: '👑', sw: 'linear-gradient(135deg,#ffd23f,#ff4fd8)' },
  { tier: 37, kind: 'charm',  id: 'fire',           name: 'FIRE CHARM',         ico: '🔥', sw: 'linear-gradient(135deg,#ff5a0a,#ffd23f)' },
  { tier: 38, kind: 'trail',  id: 'rainbow',        name: 'RAINBOW TRAIL',      ico: '🌈', sw: 'linear-gradient(135deg,#ff2bd6,#00f5ff)' },
  { tier: 39, kind: 'charm',  id: 'poo',            name: 'POO CHARM',          ico: '💩', sw: 'linear-gradient(135deg,#ff8a1f,#ffd23f)' },
  { tier: 40, kind: 'title',  id: 'apex',           name: 'DISC CHAMPION',      ico: '🏆', sw: 'linear-gradient(135deg,#ffd23f,#ff5a0a)' },
  { tier: 40, kind: 'skin',   id: 'jade-dragon' },
];

for (const star of stars) {
  const reward = PASS_TIERS.find(t => t.id === star.reward);
  reward.name = star.name.toUpperCase();
}
export const MAX_TIER = PASS_TIERS.at(-1).tier;

export const BADGES = [
  // Achievements only unlock things the Battle Pass never gives (their own titles, stun FX and trails), and only "play a match" is easy.
  // Ids changed whenever a goal changed, so nobody is credited for the old, easier version.
  { id: 'firstMatch', name: 'FIRST MATCH',      desc: 'Finish your very first full match',    xp: 50,  goal: 1,   val: (s) => s.matches,                 unlock: { k: 'title',  id: 'fresh',     label: 'FRESH DISC title' } },
  { id: 'sharp75',    name: 'SHARPSHOOTER',     desc: 'Drain 75 career 3-pointers',           xp: 120, goal: 75,  val: (s) => s.totLongs || 0,           unlock: { k: 'stunfx', id: 'bolts',     label: 'BOLTS stun' } },
  { id: 'triple4',    name: 'TRIPLE THREAT',    desc: 'Drain 4 three-pointers in one match',  xp: 150, goal: 4,   val: (s) => s.bestLongs || 0,          unlock: { k: 'trail',  id: 'void',      label: 'VOID trail' } },
  { id: 'sniper30',   name: 'LONG-RANGE SNIPER',desc: 'Score a goal from 30+ m out',          xp: 150, goal: 30,  val: (s) => Math.floor(s.longestGoal), unlock: { k: 'title',  id: 'deadeye',   label: 'DEADEYE title' } },
  { id: 'rocket52',   name: 'ROCKET SCIENTIST', desc: 'Fire a 52+ m/s shot',                  xp: 120, goal: 52,  val: (s) => s.fastestShot || 0,        unlock: { k: 'title',  id: 'rocketeer', label: 'ROCKETEER title' } },
  { id: 'comet68',    name: 'SOLAR COMET',      desc: 'Unleash a 68+ m/s Solar Overcharge',   xp: 180, goal: 68,  val: (s) => s.fastestShot || 0,        unlock: { k: 'trail',  id: 'confetti',  label: 'CONFETTI trail' } },
  { id: 'army15',     name: 'ONE-DISC ARMY',    desc: 'Score 15+ points yourself in one match', xp: 150, goal: 15, val: (s) => s.bestPts || 0,           unlock: { k: 'title',  id: 'army',      label: 'ONE-DISC ARMY title' } },
  { id: 'wreck7',     name: 'WRECKING BALL',    desc: 'Land 7+ dive stuns in one match',      xp: 150, goal: 7,   val: (s) => s.bestStuns || 0,          unlock: { k: 'title',  id: 'wrecker',   label: 'WRECKING BALL title' } },
  { id: 'bones150',   name: 'BONE CRUSHER',     desc: 'Land 150 career dive stuns',           xp: 150, goal: 150, val: (s) => s.totStuns || 0,           unlock: { k: 'title',  id: 'crusher',   label: 'BONE CRUSHER title' } },
  { id: 'pass15',     name: 'GLOBETROTTER',     desc: 'Complete 15+ passes in one match',     xp: 150, goal: 15,  val: (s) => s.bestPasses || 0,         unlock: { k: 'title',  id: 'maestro',   label: 'MAESTRO title' } },
  { id: 'spirit400',  name: 'TEAM SPIRIT',      desc: 'Complete 400 career passes',           xp: 120, goal: 400, val: (s) => s.totPasses || 0,          unlock: { k: 'stunfx', id: 'donuts',    label: 'DONUTS stun' } },
  { id: 'saves6',     name: 'GUARDIAN ANGEL',   desc: 'Make 6+ saves in a single match',      xp: 150, goal: 6,   val: (s) => s.bestSaves || 0,          unlock: { k: 'title',  id: 'guardian',  label: 'GUARDIAN title' } },
  { id: 'pyro5',      name: 'PLAYING WITH FIRE',desc: 'Score 5 Solar Overcharge goals',       xp: 150, goal: 5,   val: (s) => s.ovGoals || 0,            unlock: { k: 'stunfx', id: 'flames',    label: 'FLAMES stun' } },
  { id: 'cheeky6',    name: 'CHEEKY',           desc: 'Land 6+ ankle-break jukes in a match', xp: 150, goal: 6,   val: (s) => s.bestJukes || 0,          unlock: { k: 'title',  id: 'cheeky',    label: 'CHEEKY title' } },
  { id: 'shutout',    name: 'CLEAN SHEET',      desc: 'Win a 10+ point match without conceding', xp: 180, goal: 1, val: (s) => s.badges.includes('shutout') ? 1 : 0, unlock: { k: 'title', id: 'wall', label: 'THE WALL title' } },
  { id: 'streak6',    name: 'UNSTOPPABLE',      desc: 'Win 6 matches in a row',               xp: 250, goal: 6,   val: (s) => s.bestStreak,              unlock: { k: 'trail',  id: 'galaxy',    label: 'NOVA trail' } },
  { id: 'legend',     name: 'LEGEND SLAYER',    desc: 'Win a match against LEGEND bots',      xp: 200, goal: 1,   val: (s) => s.badges.includes('legend') ? 1 : 0, unlock: { k: 'stunfx', id: 'ghosts',   label: 'GHOSTS stun' } },
  { id: 'godSlayer',  name: 'KINGSLAYER',       desc: 'Win a match against GOD-Mode hive-mind bots', xp: 400, goal: 1, val: (s) => s.badges.includes('godSlayer') ? 1 : 0, unlock: { k: 'title', id: 'godslayer', label: 'KINGSLAYER title' } },
  { id: 'wins25',     name: 'CROWD PLEASER',    desc: 'Win 25 matches',                       xp: 150, goal: 25,  val: (s) => s.wins,                    unlock: { k: 'title',  id: 'pleaser',   label: 'CROWD PLEASER title' } },
  { id: 'wins100',    name: 'DYNASTY',          desc: 'Win 100 matches',                      xp: 300, goal: 100, val: (s) => s.wins,                    unlock: { k: 'title',  id: 'dynasty',   label: 'DYNASTY title' } },
  { id: 'vet50',      name: 'ARENA VETERAN',    desc: 'Complete 50 full matches',             xp: 150, goal: 50,  val: (s) => s.matches,                 unlock: { k: 'stunfx', id: 'planets',   label: 'PLANETS stun' } },
  { id: 'pts500',     name: 'CENTURION',        desc: 'Score 500 career points',              xp: 150, goal: 500, val: (s) => s.totPts || 0,             unlock: { k: 'title',  id: 'centurion', label: 'CENTURION title' } },
  { id: 'arcadePro',  name: 'ARCADE ACE',       desc: 'Score 2,500+ in 9-Hole Disc Golf',     xp: 150, goal: 2500,val: (s) => s.labBest9 || 0,           unlock: { k: 'title',  id: 'arcadeace', label: 'ARCADE ACE title' } },
];
const BADGE_IDS = new Set(BADGES.map((b) => b.id));
const knownBadges = (arr) => (Array.isArray(arr) ? arr.filter((id) => BADGE_IDS.has(id)) : []);

const BLANK = () => ({
  matches: 0, wins: 0, streak: 0, bestStreak: 0,
  xp: 0, bestPts: 0, longestGoal: 0, fastestShot: 0, bestStuns: 0, bestPasses: 0, bestLongs: 0,
  bestSaves: 0, bestJukes: 0, ovGoals: 0,
  totPts: 0, totPasses: 0, totStuns: 0, totLongs: 0,
  labBest9: 0, labGolds: 0, labDroneCombo: 0,
  mapCounts: {}, heroCounts: {},
  mapsPlayed: [], badges: [], newHeroes: [], freePlay: false,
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
      badges: knownBadges(raw.badges),
      newHeroes: Array.isArray(raw.newHeroes) ? raw.newHeroes : [],
      history: Array.isArray(raw.history) ? raw.history : [],
    } : BLANK();
  } catch { state = BLANK(); }
  return state;
}

const listeners = new Set();
const unlockListeners = new Set();
export function onRecordsChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function onUnlockCelebration(fn) { if (typeof fn === 'function') unlockListeners.add(fn); return () => unlockListeners.delete(fn); }
function emitUnlocks(items) { if (!items || !items.length) return; for (const fn of unlockListeners) { try { fn(items); } catch { /* ignore */ } } }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
  for (const fn of listeners) { try { fn(state); } catch { /* ignore */ } }
}
export function hydrateRecords(remote) {
  if (!remote || typeof remote !== 'object') return loadRecords();
  const cur = loadRecords();
  const histMap = new Map();
  for (const h of [...(remote.history || []), ...(cur.history || [])]) {
    const k = `${h.at || 0}|${h.scoreA}-${h.scoreB}|${h.map}`;
    if (!histMap.has(k)) histMap.set(k, h);
  }
  const mergeMap = (m1 = {}, m2 = {}) => {
    const out = { ...m1 };
    for (const [k, v] of Object.entries(m2)) out[k] = Math.max(out[k] || 0, Number(v) || 0);
    return out;
  };
  state = {
    ...BLANK(),
    ...cur,
    matches: Math.max(cur.matches || 0, remote.matches || 0),
    wins: Math.max(cur.wins || 0, remote.wins || 0),
    streak: (remote.matches || 0) >= (cur.matches || 0) ? (remote.streak || 0) : (cur.streak || 0),
    bestStreak: Math.max(cur.bestStreak || 0, remote.bestStreak || 0),
    xp: Math.max(cur.xp || 0, remote.xp || 0),
    bestPts: Math.max(cur.bestPts || 0, remote.bestPts || 0),
    longestGoal: Math.max(cur.longestGoal || 0, remote.longestGoal || 0),
    fastestShot: Math.max(cur.fastestShot || 0, remote.fastestShot || 0),
    bestStuns: Math.max(cur.bestStuns || 0, remote.bestStuns || 0),
    bestPasses: Math.max(cur.bestPasses || 0, remote.bestPasses || 0),
    bestLongs: Math.max(cur.bestLongs || 0, remote.bestLongs || 0),
    totPts: Math.max(cur.totPts || 0, remote.totPts || 0),
    totPasses: Math.max(cur.totPasses || 0, remote.totPasses || 0),
    totStuns: Math.max(cur.totStuns || 0, remote.totStuns || 0),
    totLongs: Math.max(cur.totLongs || 0, remote.totLongs || 0),
    labBest9: Math.max(cur.labBest9 || 0, remote.labBest9 || 0),
    labGolds: Math.max(cur.labGolds || 0, remote.labGolds || 0),
    labDroneCombo: Math.max(cur.labDroneCombo || 0, remote.labDroneCombo || 0),
    mapCounts: mergeMap(cur.mapCounts, remote.mapCounts),
    heroCounts: mergeMap(cur.heroCounts, remote.heroCounts),
    mapsPlayed: [...new Set([...(cur.mapsPlayed || []), ...(remote.mapsPlayed || [])])],
    badges: knownBadges([...new Set([...(cur.badges || []), ...(remote.badges || [])])]),
    newHeroes: [...new Set([...(cur.newHeroes || []), ...(remote.newHeroes || [])])],
    freePlay: remote.freePlay !== undefined ? Boolean(remote.freePlay) : cur.freePlay,
    history: [...histMap.values()].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 30),
  };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
  return state;
}

export function passProgress() {
  const s = loadRecords();
  const tier = Math.min(MAX_TIER, 1 + Math.floor((s.xp || 0) / XP_PER_TIER));
  const into = (s.xp || 0) % XP_PER_TIER;
  return { xp: s.xp || 0, tier, maxTier: MAX_TIER, into, needed: XP_PER_TIER, pct: tier >= MAX_TIER ? 100 : Math.round((into / XP_PER_TIER) * 100) };
}

export function setFreePlay(on) {
  const s = loadRecords(); s.freePlay = !!on; save(); return s.freePlay;
}

let adminRole = false;
export function setAdminRole(on) { adminRole = !!on; }
let serverUnlocks = false;
export function setServerUnlocks(on) { serverUnlocks = !!on; }
export function hasFreePlay() { return serverUnlocks || loadRecords().freePlay; }

export function isUnlocked(kind, id) {
  if (!id) return true;
  if (adminRole && kind === 'title' && id === 'apex') return true;
  const s = loadRecords();
  if (hasFreePlay()) return true;
  const pt = PASS_TIERS.find((t) => t.kind === kind && t.id === id);
  const req = BADGES.find((b) => b.unlock.k === kind && b.unlock.id === id);
  if (!pt && !req) return true;
  if (pt) return passProgress().tier >= pt.tier;
  return s.badges.includes(req.id);
}

export function heroPackOf(heroId) {
  for (const [pid, pack] of Object.entries(HERO_PACKS)) {
    if (pack.heroes.includes(heroId)) return pid;
  }
  return null;
}

export function lockedPart(part, index, print) {
  const id = partReward(part, index, print);
  if (!id) return;
  const reward = PASS_TIERS.find(t => t.id === id);
  if (!isUnlocked(reward.kind, id)) return reward;
}

export function isHeroUnlocked(heroId) {
  const look = decodeLook(heroId);
  if (look) return !['cut', 'beard', 'gear', 'pattern'].some(part => lockedPart(part, look[part], look.print));
  const star = stars.find(s => s.id === heroId);
  if (star) {
    const reward = PASS_TIERS.find(t => t.id === star.reward);
    return isUnlocked(reward.kind, reward.id);
  }
  const pid = heroPackOf(heroId);
  return !pid || isUnlocked('pack', pid);
}

export function isSkinUnlocked(heroObj, kit) {
  if (!heroObj) return false;
  const k = Number(kit) || 0;
  const pid = heroPackOf(heroObj.id);
  if (pid) {
    // Pack heroes (Phantom Spectrum, Elemental Golems, Monster Costumes, Skeletons, Holiday, VDL Squad):
    // unlocking the pack grants the hero AND all of that pack's skins together!
    if (!isUnlocked('pack', pid)) return false;
    if (HERO_PACKS[pid]?.allSkins) return true;
  }
  if (k === 0) return true;
  const specUnlock = heroObj.skinSpecs?.[k]?.unlock;
  if (specUnlock) return isUnlocked('skin', specUnlock);
  const tierId = k === 1 ? 'alt-1' : k === 2 ? 'alt-2' : 'alt-3';
  return isUnlocked('skin', tierId);
}

export function unlockHint(kind, id) {
  const pt = PASS_TIERS.find((t) => t.kind === kind && t.id === id);
  const req = BADGES.find((b) => b.unlock.k === kind && b.unlock.id === id);
  if (pt) return `Battle Pass Tier ${pt.tier}`;
  return req ? `${req.name}: ${req.desc}` : '';
}

export function unlockShort(kind, id) {
  const pt = PASS_TIERS.find((t) => t.kind === kind && t.id === id);
  const req = BADGES.find((b) => b.unlock.k === kind && b.unlock.id === id);
  if (pt) return `TIER ${pt.tier}`;
  return req ? req.name : 'LOCKED';
}

export function heroUnlockHint(heroId) {
  const pid = heroPackOf(heroId);
  return pid ? unlockHint('pack', pid) : '';
}

export function heroUnlockShort(heroId) {
  const pid = heroPackOf(heroId);
  return pid ? unlockShort('pack', pid) : '';
}

export function skinUnlockHint(heroObj, kit) {
  const k = Number(kit) || 0;
  const pid = heroPackOf(heroObj?.id);
  if (pid && !isUnlocked('pack', pid)) return unlockHint('pack', pid);
  const specUnlock = heroObj?.skinSpecs?.[k]?.unlock;
  if (specUnlock) return unlockHint('skin', specUnlock);
  return k > 0 ? unlockHint('skin', k === 1 ? 'alt-1' : k === 2 ? 'alt-2' : 'alt-3') : '';
}

export function getNewHeroes() {
  return loadRecords().newHeroes || [];
}

export function markHeroSeen(heroId) {
  const s = loadRecords();
  if (!Array.isArray(s.newHeroes) || !s.newHeroes.includes(heroId)) return;
  s.newHeroes = s.newHeroes.filter((id) => id !== heroId);
  save();
}

function collectUnlockedHeroIds() {
  return new Set(stars.filter(s => isHeroUnlocked(s.id)).map(s => s.id));
}

function heroesFromUnlocks(unlocks, prevSet) {
  const fresh = new Set();
  for (const star of stars) if (!prevSet.has(star.id) && (isHeroUnlocked(star.id) || unlocks.some(u => u.id === star.reward))) fresh.add(star.id);
  return [...fresh];
}

export function recordMatch(m) {
  const s = loadRecords();
  const prevTier = passProgress().tier;
  const prevHeroes = collectUnlockedHeroIds();
  const newRecords = [], newBadges = [];
  s.matches++;
  s.totPts = (s.totPts || 0) + (m.pts || 0);
  s.totPasses = (s.totPasses || 0) + (m.passes || 0);
  s.totStuns = (s.totStuns || 0) + (m.stuns || 0);
  s.totLongs = (s.totLongs || 0) + (m.longs || 0);
  if (m.mapName || m.map) { const mk = m.mapName || m.map; s.mapCounts[mk] = (s.mapCounts[mk] || 0) + 1; }
  if (m.hero) { s.heroCounts[m.hero] = (s.heroCounts[m.hero] || 0) + 1; }

  // About 80 XP per match (≈5 matches per tier); achievements are the bonus on top.
  let gainedXp = 35 + (m.won ? 30 : 0) + (m.pts || 0) * 2 + (m.passes || 0) + (m.stuns || 0) * 3 + (m.longs || 0) * 4;

  if (m.won) {
    s.wins++; s.streak++;
    if (s.streak > s.bestStreak) {
      const prev = s.bestStreak || 0;
      s.bestStreak = s.streak;
      if (s.bestStreak >= 2) newRecords.push({ id: 'streak', label: 'WIN STREAK', value: `${s.bestStreak} IN A ROW`, prev: prev ? `${prev}` : '' });
    }
  } else { s.streak = 0; }

  // Personal Records are strictly YOUR own personal stats (never confused with team totals!)
  const myPts = m.myPts ?? m.pts ?? 0;
  const myLongest = +(m.myLongest ?? m.longestGoal ?? 0).toFixed(1);
  const myFastest = Math.round(m.myFastest ?? m.fastestShot ?? 0);
  const myStuns = m.myStuns ?? m.stuns ?? 0;
  const myPasses = m.myPasses ?? m.passes ?? 0;
  const myLongs = m.myLongs ?? m.longs ?? 0;
  const mySaves = m.mySaves || 0;
  const myJukes = m.myJukes || 0;
  if (mySaves > (s.bestSaves || 0)) s.bestSaves = mySaves;
  if (myJukes > (s.bestJukes || 0)) s.bestJukes = myJukes;
  if (m.ovGoals) s.ovGoals = (s.ovGoals || 0) + (m.ovGoals || 0);

  const bump = (key, val, label, fmtVal) => {
    const prev = s[key] || 0;
    if (val > 0 && val > prev) {
      s[key] = val;
      // Only celebrate as a "NEW PR" once you beat a prior record (or hit a noteworthy first-match milestone)
      if (prev > 0 || s.matches > 1 || (key === 'fastestShot' && val >= 35) || (key === 'longestGoal' && val >= 18) || (key === 'bestPts' && val >= 4)) {
        newRecords.push({ id: key, label, value: fmtVal(val), prev: prev > 0 ? fmtVal(prev) : '' });
      }
    }
  };
  bump('bestPts',     myPts,     'PERSONAL HIGH SCORE', (v) => `${v} PTS`);
  bump('longestGoal', myLongest, 'LONGEST GOAL',        (v) => `${v} M`);
  bump('fastestShot', myFastest, 'FASTEST ROCKET',      (v) => `${v} M/S`);
  bump('bestStuns',   myStuns,   'MOST STUNS',          (v) => `${v} STUNS`);
  bump('bestPasses',  myPasses,  'MOST PASSES',         (v) => `${v} PASSES`);
  bump('bestLongs',   myLongs,   'MOST 3-POINTERS',     (v) => `${v} 3-PT`);
  if (m.map && !s.mapsPlayed.includes(m.map)) s.mapsPlayed.push(m.map);

  const award = (id, cond) => {
    if (!cond || s.badges.includes(id)) return;
    s.badges.push(id);
    const b = BADGES.find((x) => x.id === id);
    if (b) { newBadges.push(b); gainedXp += b.xp || 200; }
  };
  award('firstMatch', s.matches >= 1);
  award('sharp75',    (s.totLongs || 0) >= 75);
  award('triple4',    (s.bestLongs || 0) >= 4);
  award('sniper30',   (s.longestGoal || 0) >= 30);
  award('rocket52',   (s.fastestShot || 0) >= 52);
  award('comet68',    (s.fastestShot || 0) >= 68);
  award('army15',     (s.bestPts || 0) >= 15);
  award('wreck7',     (s.bestStuns || 0) >= 7);
  award('bones150',   (s.totStuns || 0) >= 150);
  award('pass15',     (s.bestPasses || 0) >= 15);
  award('spirit400',  (s.totPasses || 0) >= 400);
  award('saves6',     (s.bestSaves || 0) >= 6);
  award('pyro5',      (s.ovGoals || 0) >= 5);
  award('cheeky6',    (s.bestJukes || 0) >= 6);
  award('shutout',    m.won && (m.oppPts || 0) === 0 && (m.pts || 0) >= 10);
  award('streak6',    s.bestStreak >= 6);
  award('legend',     m.won && (m.skill || 0) >= 0.5);
  award('godSlayer',  m.won && (m.skill || 0) >= 2);
  award('wins25',     s.wins >= 25);
  award('wins100',    s.wins >= 100);
  award('vet50',      s.matches >= 50);
  award('pts500',     (s.totPts || 0) >= 500);
  award('arcadePro',  (s.labBest9 || 0) >= 2500);

  s.xp = (s.xp || 0) + gainedXp;
  const nextProg = passProgress();
  const nextTier = nextProg.tier;
  const newTiers = PASS_TIERS.filter((t) => t.tier > prevTier && t.tier <= nextTier);
  s.history.unshift({
    at: Date.now(), won: !!m.won, scoreA: m.pts || 0, scoreB: m.oppPts || 0,
    map: m.mapName || m.map || 'CLASSIC', lvl: m.lvl || 'PRO', hero: m.hero || '',
    longest: +(m.longestGoal || 0).toFixed(1), fastest: Math.round(m.fastestShot || 0), stuns: m.stuns || 0, passes: m.passes || 0,
  });
  if (s.history.length > 30) s.history.length = 30;
  const unlocks = newTiers.map((t) => ({ source: 'pass', tier: t.tier, kind: t.kind, id: t.id, name: t.name }));
  for (const b of newBadges) {
    if (b.unlock && !unlocks.some((u) => u.kind === b.unlock.k && u.id === b.unlock.id)) {
      unlocks.push({ source: 'badge', badgeName: b.name, kind: b.unlock.k, id: b.unlock.id, name: b.unlock.label.toUpperCase() });
    }
  }
  // Highlight any heroes (or hero skins) granted since this full match in Hero Locker!
  s.newHeroes = heroesFromUnlocks(unlocks, prevHeroes);
  save();
  emitUnlocks(unlocks);
  return { newRecords, newBadges, gainedXp, newTiers, unlocks, newHeroes: s.newHeroes, tierFrom: prevTier, tierTo: Math.min(MAX_TIER, nextTier >= MAX_TIER ? MAX_TIER : nextTier + 1), tierNow: nextTier, tierPct: nextProg.pct / 100 };
}

export function recordLabResult({ score9 = 0, golds = 0, droneCombo = 0 } = {}) {
  const s = loadRecords();
  const prevTier = passProgress().tier;
  const prevHeroes = collectUnlockedHeroIds();
  let newBest9 = false, newBestDrone = false, gotArcadeBadge = false;
  if (score9 > (s.labBest9 || 0)) { s.labBest9 = score9; newBest9 = true; s.xp = (s.xp || 0) + 40; }
  if (golds > (s.labGolds || 0)) s.labGolds = golds;
  if (droneCombo > (s.labDroneCombo || 0)) { s.labDroneCombo = droneCombo; newBestDrone = true; s.xp = (s.xp || 0) + 30; }
  if (s.labBest9 >= 2500 && !s.badges.includes('arcadePro')) { s.badges.push('arcadePro'); s.xp = (s.xp || 0) + (BADGES.find((x) => x.id === 'arcadePro')?.xp || 0); gotArcadeBadge = true; }
  const nextTier = passProgress().tier;
  const newTiers = PASS_TIERS.filter((t) => t.tier > prevTier && t.tier <= nextTier);
  const unlocks = newTiers.map((t) => ({ source: 'pass', tier: t.tier, kind: t.kind, id: t.id, name: t.name }));
  if (gotArcadeBadge) {
    const b = BADGES.find((x) => x.id === 'arcadePro');
    if (b?.unlock && !unlocks.some((u) => u.kind === b.unlock.k && u.id === b.unlock.id)) {
      unlocks.push({ source: 'badge', badgeName: b.name, kind: b.unlock.k, id: b.unlock.id, name: b.unlock.label.toUpperCase() });
    }
  }
  const fresh = heroesFromUnlocks(unlocks, prevHeroes);
  if (fresh.length) s.newHeroes = [...new Set([...(s.newHeroes || []), ...fresh])];
  save();
  emitUnlocks(unlocks);
  return { newBest9, newBestDrone, best9: s.labBest9, bestDrone: s.labDroneCombo, newTiers, unlocks };
}

export function resetRecords() {
  state = BLANK(); save(); return state;
}
