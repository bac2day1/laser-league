// Persistent Career Meta, 32-Tier Season Battle Pass, Hero & Skin Packs, Unlockable Titles, and Achievements.
import { HEROES, HERO_PACKS, SPECIAL_SKINS } from '../shared/kkroster.js';

const KEY = 'll-rec1';
export const XP_PER_TIER = 400;

export const TITLES = [
  { id: '',           name: 'NO TITLE',       rar: 'base',   sub: 'Hide your player title' },
  { id: 'rookie',     name: 'ARENA ROOKIE',   rar: 'rare',   sub: 'Starter title · Always unlocked' },
  { id: 'runner',     name: 'DISC RUNNER',    rar: 'rare',   sub: 'Starter title · Always unlocked' },
  { id: 'breaker',    name: 'ANKLE BREAKER',  rar: 'epic',   sub: 'Battle Pass Tier 18 · or Wrecking Ball' },
  { id: 'sniper',     name: 'SOLAR SNIPER',   rar: 'legend', sub: 'Battle Pass Tier 33 · or Solar Comet' },
  { id: 'godslayer',  name: 'KINGSLAYER',     rar: 'legend', sub: 'Defeat GOD-Mode Bots' },
  { id: 'apex',       name: 'DISC CHAMPION',  rar: 'legend', sub: 'Season 1 Max Tier 40 Legendary Title' },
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
  { tier: 9,  kind: 'skin',   id: 'skin-wolf',      name: 'WOLF FORM SKINS',    ico: '🐺', sw: 'linear-gradient(135deg,#8b5cf6,#38bdf8)' },
  { tier: 10, kind: 'charm',  id: 'cactus',         name: 'CACTUS CHARM',       ico: '🌵', sw: 'linear-gradient(135deg,#19e3ff,#38bdf8)' },
  { tier: 11, kind: 'stunfx', id: 'hearts',         name: 'HEARTS STUN',        ico: '💖', sw: '#ff4fa3' },
  { tier: 12, kind: 'charm',  id: 'heart',          name: 'HEART CHARM',        ico: '❤️', sw: 'linear-gradient(135deg,#9a7bff,#19e3ff)' },
  { tier: 13, kind: 'skin',   id: 'skin-flight',    name: 'FLIGHT MODE SKIN',   ico: '🚀', sw: 'linear-gradient(135deg,#38bdf8,#ffd23f)' },
  { tier: 14, kind: 'trail',  id: 'solar',          name: 'SOLAR TRAIL',        ico: '☀️', sw: 'linear-gradient(135deg,#ff5a1f,#fff2a6)' },
  { tier: 15, kind: 'charm',  id: 'trident',        name: 'TRIDENT CHARM',      ico: '🔱', sw: 'linear-gradient(135deg,#19e3ff,#0ea5e9)' },
  { tier: 16, kind: 'skin',   id: 'skin-creepy',    name: 'CREEPY ANIMATRONIC', ico: '🐻', sw: 'linear-gradient(135deg,#ef4444,#7c3aed)' },
  { tier: 17, kind: 'charm',  id: 'star',           name: 'SPARKLING STAR',     ico: '✨', sw: 'linear-gradient(135deg,#9a7bff,#19e3ff)' },
  { tier: 18, kind: 'title',  id: 'breaker',        name: 'ANKLE BREAKER',      ico: '⚡', sw: 'linear-gradient(135deg,#9a7bff,#19e3ff)' },
  { tier: 19, kind: 'stunfx', id: 'diamonds',       name: 'GEMS STUN',          ico: '💎', sw: '#19e3ff' },
  { tier: 20, kind: 'skin',   id: 'alt-2',          name: 'ALT SKINS · SET 2',  ico: '✨', sw: 'linear-gradient(135deg,#ff8a1f,#ff4fa3)' },
  { tier: 21, kind: 'pack',   id: 'pack-monster',   name: 'MONSTER COSTUMES',   ico: '👾', sw: 'linear-gradient(135deg,#22c55e,#a855f7)' },
  { tier: 22, kind: 'charm',  id: 'crown',          name: 'CROWN CHARM',        ico: '👑', sw: 'linear-gradient(135deg,#9a7bff,#ffd23f)' },
  { tier: 23, kind: 'trail',  id: 'plasma',         name: 'PLASMA TRAIL',       ico: '🔮', sw: 'linear-gradient(135deg,#19e3ff,#ff4fd8)' },
  { tier: 24, kind: 'skin',   id: 'skin-4gtn',      name: '4GTN FORGOTTEN',     ico: '🤖', sw: 'linear-gradient(135deg,#64748b,#38bdf8)' },
  { tier: 25, kind: 'charm',  id: 'gem',            name: 'SPARKLE GEM CHARM',  ico: '💎', sw: 'linear-gradient(135deg,#9a7bff,#19e3ff)' },
  { tier: 26, kind: 'stunfx', id: 'pizzas',         name: 'PIZZA STUN',         ico: '🍕', sw: 'linear-gradient(135deg,#ec9838,#e62929)' },
  { tier: 27, kind: 'stunfx', id: 'ufos',           name: 'UFOS STUN',          ico: '🛸', sw: 'linear-gradient(135deg,#19e3ff,#5dff7a)' },
  { tier: 28, kind: 'charm',  id: 'bolt',           name: 'LIGHTNING CHARM',    ico: '⚡', sw: 'linear-gradient(135deg,#9a7bff,#ffd23f)' },
  { tier: 29, kind: 'trail',  id: 'toxic',          name: 'TOXIC TRAIL',        ico: '☢️', sw: 'linear-gradient(135deg,#0a6b4e,#9eff3b)' },
  { tier: 30, kind: 'stunfx', id: 'birds',          name: 'BIRDS STUN',         ico: '🐦', sw: '#4fc3ff' },
  { tier: 31, kind: 'pack',   id: 'pack-phantom',   name: 'PHANTOM SPECTRUM',   ico: '👻', sw: 'linear-gradient(135deg,#7c3aed,#19e3ff,#ff4fd8)' },
  { tier: 32, kind: 'charm',  id: 'earth',          name: 'EARTH CHARM',        ico: '🌍', sw: 'linear-gradient(135deg,#19e3ff,#9a7bff)' },
  { tier: 33, kind: 'title',  id: 'sniper',         name: 'SOLAR SNIPER',       ico: '🎯', sw: 'linear-gradient(135deg,#ff7b1c,#ffd23f)' },
  { tier: 34, kind: 'trail',  id: 'matrix',         name: 'CYBER TRAIL',        ico: '🟩', sw: 'linear-gradient(135deg,#076930,#2bff6e)' },
  { tier: 35, kind: 'charm',  id: 'angel',          name: 'WINGED HALO CHARM',  ico: '😇', sw: 'linear-gradient(135deg,#ff8a1f,#ffd23f)' },
  { tier: 36, kind: 'skin',   id: 'alt-3',          name: 'PRESTIGE SKINS',     ico: '👑', sw: 'linear-gradient(135deg,#ffd23f,#ff4fd8)' },
  { tier: 37, kind: 'charm',  id: 'fire',           name: 'FIRE CHARM',         ico: '🔥', sw: 'linear-gradient(135deg,#ff5a0a,#ffd23f)' },
  { tier: 38, kind: 'trail',  id: 'rainbow',        name: 'RAINBOW TRAIL',      ico: '🌈', sw: 'linear-gradient(135deg,#ff2bd6,#00f5ff)' },
  { tier: 39, kind: 'charm',  id: 'poo',            name: 'POO CHARM',          ico: '💩', sw: 'linear-gradient(135deg,#ff8a1f,#ffd23f)' },
  { tier: 40, kind: 'title',  id: 'apex',           name: 'DISC CHAMPION',      ico: '🏆', sw: 'linear-gradient(135deg,#ffd23f,#ff5a0a)' },
];

export const MAX_TIER = PASS_TIERS.length;

export const BADGES = [
  { id: 'firstMatch', name: 'FIRST MATCH',      desc: 'Finish your very first full match',   xp: 250, goal: 1,   val: (s) => s.matches,            unlock: { k: 'pack',   id: 'pack-ll',        label: HERO_PACKS['pack-ll'].name } },
  { id: 'firstWin',   name: 'FIRST VICTORY',    desc: 'Win a match',                         xp: 200, goal: 1,   val: (s) => s.wins,               unlock: { k: 'trail',  id: 'solar',          label: 'SOLAR trail' } },
  { id: 'teamSpirit', name: 'TEAM SPIRIT',      desc: 'Complete 15 career passes',           xp: 220, goal: 15,  val: (s) => s.totPasses || 0,     unlock: { k: 'pack',   id: 'pack-holiday',   label: 'HOLIDAY CREW' } },
  { id: 'boneCrush',  name: 'BONE CRUSHER',     desc: 'Land 8 career dive stuns',            xp: 240, goal: 8,   val: (s) => s.totStuns || 0,      unlock: { k: 'pack',   id: 'pack-skeletons', label: 'SKELETON CREW' } },
  { id: 'fullMoon',   name: 'FULL MOON',        desc: 'Win 2 matches in a row',              xp: 260, goal: 2,   val: (s) => s.bestStreak,         unlock: { k: 'skin',   id: 'skin-wolf',      label: 'WOLF FORM skins' } },
  { id: 'airborne',   name: 'AIRBORNE',         desc: 'Fire a 45+ m/s rocket throw',         xp: 260, goal: 45,  val: (s) => s.fastestShot,        unlock: { k: 'skin',   id: 'skin-flight',    label: 'FLIGHT MODE skin' } },
  { id: 'nightShift', name: 'NIGHT SHIFT',      desc: 'Land 3+ stuns in one match',          xp: 260, goal: 3,   val: (s) => s.bestStuns,          unlock: { k: 'skin',   id: 'skin-creepy',    label: 'CREEPY ANIMATRONIC' } },
  { id: 'trickTreat', name: 'TRICK OR TREAT',   desc: 'Drain 3+ career 3-pointers',          xp: 280, goal: 3,   val: (s) => s.totLongs || 0,      unlock: { k: 'pack',   id: 'pack-monster',   label: 'MONSTER COSTUMES' } },
  { id: 'ancientRel', name: 'ANCIENT RELIC',    desc: 'Play on 3 different courts',          xp: 280, goal: 3,   val: (s) => s.mapsPlayed.length,  unlock: { k: 'skin',   id: 'skin-4gtn',      label: '4GTN FORGOTTEN' } },
  { id: 'forceNat',   name: 'FIRE STARTER',     desc: 'Win 5 total matches',                 xp: 320, goal: 5,   val: (s) => s.wins,               unlock: { k: 'trail',  id: 'ember',          label: 'FIRE trail' } },
  { id: 'ghostMach',  name: 'GHOST IN MACHINE', desc: 'Defeat Legend or GOD bots',           xp: 400, goal: 1,   val: (s) => s.badges.includes('ghostMach') ? 1 : 0, unlock: { k: 'pack', id: 'pack-phantom', label: 'PHANTOM SPECTRUM' } },
  { id: 'hatTrick',   name: 'HAT TRICK',        desc: 'Score 10+ pts in one match',          xp: 200, goal: 10,  val: (s) => s.bestPts,            unlock: { k: 'stunfx', id: 'pizzas',         label: 'PIZZA stun' } },
  { id: 'sniper',     name: 'LONG-RANGE SNIPER',desc: 'Score a 3-pointer from 22+ m',        xp: 250, goal: 22,  val: (s) => Math.floor(s.longestGoal), unlock: { k: 'stunfx', id: 'diamonds', label: 'GEMS stun' } },
  { id: 'rocket',     name: 'ROCKET SCIENTIST', desc: 'Fire a 38+ m/s chain shot or rocket', xp: 250, goal: 38,  val: (s) => s.fastestShot,        unlock: { k: 'stunfx', id: 'ufos',           label: 'UFOS stun' } },
  { id: 'sweetTooth', name: 'SWEET TOOTH',      desc: 'Score 40 career points',              xp: 240, goal: 40,  val: (s) => s.totPts || 0,        unlock: { k: 'stunfx', id: 'donuts',         label: 'DONUTS stun' } },
  { id: 'solarComet', name: 'SOLAR COMET',      desc: 'Unleash a 60+ m/s Fiery Overcharge',  xp: 300, goal: 60,  val: (s) => s.fastestShot,        unlock: { k: 'title',  id: 'sniper',         label: 'SOLAR SNIPER title' } },
  { id: 'wrecker',    name: 'WRECKING BALL',    desc: 'Land 4+ dive stuns in one match',     xp: 250, goal: 4,   val: (s) => s.bestStuns,          unlock: { k: 'title',  id: 'breaker',        label: 'ANKLE BREAKER title' } },
  { id: 'trotter',    name: 'GLOBETROTTER',     desc: 'Complete 12+ team passes in a match', xp: 250, goal: 12,  val: (s) => s.bestPasses,         unlock: { k: 'stunfx', id: 'birds',          label: 'BIRDS stun' } },
  { id: 'streak3',    name: 'UNSTOPPABLE',      desc: 'Win 3 matches in a row',              xp: 300, goal: 3,   val: (s) => s.bestStreak,         unlock: { k: 'trail',  id: 'galaxy',         label: 'NOVA trail' } },
  { id: 'explorer',   name: 'COURT EXPLORER',   desc: 'Play on 3 different courts',          xp: 200, goal: 3,   val: (s) => s.mapsPlayed.length,  unlock: { k: 'trail',  id: 'matrix',         label: 'CYBER trail' } },
  { id: 'allCourts',  name: 'WORLD TOUR',       desc: 'Play on all 6 bespoke courts',        xp: 350, goal: 6,   val: (s) => s.mapsPlayed.length,  unlock: { k: 'trail',  id: 'rainbow',        label: 'RAINBOW trail' } },
  { id: 'legend',     name: 'LEGEND SLAYER',    desc: 'Defeat Legend bots',                  xp: 350, goal: 1,   val: (s) => s.badges.includes('legend') ? 1 : 0, unlock: { k: 'stunfx', id: 'ghosts',   label: 'GHOSTS stun' } },
  { id: 'godSlayer',  name: 'KINGSLAYER',       desc: 'Defeat GOD-Mode hive-mind bots',      xp: 500, goal: 1,   val: (s) => s.badges.includes('godSlayer') ? 1 : 0, unlock: { k: 'title', id: 'godslayer', label: 'KINGSLAYER title' } },
  { id: 'centurion',  name: 'CENTURION',        desc: 'Score 100 career points',             xp: 300, goal: 100, val: (s) => s.totPts || 0,        unlock: { k: 'skin',   id: 'alt-1',          label: 'ALT SKINS' } },
  { id: 'sharpshoot', name: 'SHARPSHOOTER',     desc: 'Drain 10 career 3-pointers',          xp: 300, goal: 10,  val: (s) => s.totLongs || 0,      unlock: { k: 'trail',  id: 'frost',          label: 'FROST trail' } },
  { id: 'arcadePro',  name: 'ARCADE ACE',       desc: 'Score 2,500+ in 9-Hole Disc Golf',    xp: 250, goal: 2500,val: (s) => s.labBest9 || 0,      unlock: { k: 'stunfx', id: 'hearts',         label: 'HEARTS stun' } },
  { id: 'veteran',    name: 'ARENA VETERAN',    desc: 'Complete 10 full matches',            xp: 300, goal: 10,  val: (s) => s.matches,            unlock: { k: 'stunfx', id: 'planets',        label: 'PLANETS stun' } },
  // Disc Holder Charm Achievements (Normal / Epic / Legendary)
  { id: 'bullsEye',   name: 'BULLSEYE',         desc: 'Drain 5 career 3-pointers',           xp: 220, goal: 5,   val: (s) => s.totLongs || 0,      unlock: { k: 'charm',  id: 'bowarrow',       label: 'BOW ARROW charm' } },
  { id: 'desertFox',  name: 'DESERT FOX',       desc: 'Complete 5 full matches',             xp: 220, goal: 5,   val: (s) => s.matches,            unlock: { k: 'charm',  id: 'cactus',         label: 'CACTUS charm' } },
  { id: 'seaKing',    name: 'POSEIDON',         desc: 'Complete 30 career passes',           xp: 240, goal: 30,  val: (s) => s.totPasses || 0,     unlock: { k: 'charm',  id: 'trident',        label: 'TRIDENT charm' } },
  { id: 'fanFav',     name: 'FAN FAVORITE',     desc: 'Win 3 total matches',                 xp: 250, goal: 3,   val: (s) => s.wins,               unlock: { k: 'charm',  id: 'heart',          label: 'HEART charm' } },
  { id: 'superStar',  name: 'SUPERSTAR',        desc: 'Score 50 career points',              xp: 260, goal: 50,  val: (s) => s.totPts || 0,        unlock: { k: 'charm',  id: 'star',           label: 'SPARKLING STAR charm' } },
  { id: 'royalty',    name: 'ROYALTY',          desc: 'Score 8+ personal pts in one match',  xp: 280, goal: 8,   val: (s) => s.bestPts || 0,       unlock: { k: 'charm',  id: 'crown',          label: 'CROWN charm' } },
  { id: 'diamHands',  name: 'DIAMOND HANDS',    desc: 'Complete 8+ personal passes in a match', xp: 280, goal: 8, val: (s) => s.bestPasses || 0,   unlock: { k: 'charm',  id: 'gem',            label: 'SPARKLE GEM charm' } },
  { id: 'highVolt',   name: 'HIGH VOLTAGE',     desc: 'Fire a 42+ m/s personal rocket',      xp: 300, goal: 42,  val: (s) => s.fastestShot || 0,   unlock: { k: 'charm',  id: 'bolt',           label: 'LIGHTNING charm' } },
  { id: 'aroundWld',  name: 'AROUND THE WORLD', desc: 'Play on 4 different bespoke courts',  xp: 320, goal: 4,   val: (s) => s.mapsPlayed.length,  unlock: { k: 'charm',  id: 'earth',          label: 'EARTH charm' } },
  { id: 'guardian',   name: 'GUARDIAN ANGEL',   desc: 'Make 3+ saves in a single match',     xp: 350, goal: 3,   val: (s) => s.bestSaves || 0,     unlock: { k: 'charm',  id: 'angel',          label: 'WINGED HALO charm' } },
  { id: 'pyro',       name: 'PLAYING WITH FIRE',desc: 'Score a Solar Overcharge goal',       xp: 380, goal: 1,   val: (s) => s.ovGoals || 0,       unlock: { k: 'charm',  id: 'fire',           label: 'FIRE charm' } },
  { id: 'cheeky',     name: 'CHEEKY',           desc: 'Land 4+ ankle-break jukes in a match',xp: 400, goal: 4,   val: (s) => s.bestJukes || 0,     unlock: { k: 'charm',  id: 'poo',            label: 'POO charm' } },
];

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
      badges: Array.isArray(raw.badges) ? raw.badges : [],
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
    badges: [...new Set([...(cur.badges || []), ...(remote.badges || [])])],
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
  if (pt && passProgress().tier >= pt.tier) return true;
  return !!(req && s.badges.includes(req.id));
}

export function heroPackOf(heroId) {
  for (const [pid, pack] of Object.entries(HERO_PACKS)) {
    if (pack.heroes.includes(heroId)) return pid;
  }
  return null;
}

export function isHeroUnlocked(heroId) {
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
  if (pt && req) return `Battle Pass Tier ${pt.tier} or ${req.name} (${req.desc})`;
  if (pt) return `Battle Pass Tier ${pt.tier}`;
  return req ? `${req.name}: ${req.desc}` : '';
}

export function unlockShort(kind, id) {
  const pt = PASS_TIERS.find((t) => t.kind === kind && t.id === id);
  const req = BADGES.find((b) => b.unlock.k === kind && b.unlock.id === id);
  if (pt && req) return `TIER ${pt.tier} · OR ${req.name}`;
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
  const out = new Set();
  for (const h of HEROES) if (isHeroUnlocked(h.id)) out.add(h.id);
  return out;
}

function heroesFromUnlocks(unlocks, prevSet) {
  const fresh = new Set();
  for (const h of HEROES) {
    if (isHeroUnlocked(h.id) && !prevSet.has(h.id)) fresh.add(h.id);
  }
  for (const u of unlocks) {
    if (u.kind === 'pack' && HERO_PACKS[u.id]) {
      for (const hid of HERO_PACKS[u.id].heroes) fresh.add(hid);
    } else if (u.kind === 'skin' && SPECIAL_SKINS[u.id]) {
      fresh.add(SPECIAL_SKINS[u.id].hero);
    }
  }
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

  let gainedXp = 120 + (m.won ? 180 : 0) + (m.pts || 0) * 12 + (m.passes || 0) * 10 + (m.stuns || 0) * 18 + (m.longs || 0) * 25;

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
  award('firstWin',   m.won);
  award('teamSpirit', (s.totPasses || 0) >= 15);
  award('boneCrush',  (s.totStuns || 0) >= 8);
  award('fullMoon',   s.bestStreak >= 2);
  award('airborne',   (s.fastestShot || 0) >= 45);
  award('nightShift', (s.bestStuns || 0) >= 3);
  award('trickTreat', (s.totLongs || 0) >= 3);
  award('ancientRel', s.mapsPlayed.length >= 3);
  award('forceNat',   s.wins >= 5);
  award('ghostMach',  m.won && (m.skill || 0) >= 0.5);
  award('hatTrick',   (m.pts || 0) >= 10);
  award('sniper',     (m.longestGoal || 0) >= 22);
  award('rocket',     (m.fastestShot || 0) >= 38);
  award('sweetTooth', s.totPts >= 40);
  award('solarComet', (m.fastestShot || 0) >= 60);
  award('wrecker',    (m.stuns || 0) >= 4);
  award('trotter',    (m.passes || 0) >= 12);
  award('streak3',    s.bestStreak >= 3);
  award('explorer',   s.mapsPlayed.length >= 3);
  award('allCourts',  s.mapsPlayed.length >= 6);
  award('legend',     m.won && (m.skill || 0) >= 0.5);
  award('godSlayer',  m.won && (m.skill || 0) >= 2);
  award('centurion',  s.totPts >= 100);
  award('sharpshoot', s.totLongs >= 10);
  award('arcadePro',  (s.labBest9 || 0) >= 2500);
  award('veteran',    s.matches >= 10);
  award('bullsEye',   (s.totLongs || 0) >= 5);
  award('desertFox',  s.matches >= 5);
  award('seaKing',    (s.totPasses || 0) >= 30);
  award('fanFav',     s.wins >= 3);
  award('superStar',  (s.totPts || 0) >= 50);
  award('royalty',    (s.bestPts || 0) >= 8);
  award('diamHands',  (s.bestPasses || 0) >= 8);
  award('highVolt',   (s.fastestShot || 0) >= 42);
  award('aroundWld',  s.mapsPlayed.length >= 4);
  award('guardian',   (s.bestSaves || 0) >= 3);
  award('pyro',       (s.ovGoals || 0) >= 1);
  award('cheeky',     (s.bestJukes || 0) >= 4);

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
  if (score9 > (s.labBest9 || 0)) { s.labBest9 = score9; newBest9 = true; s.xp = (s.xp || 0) + 150; }
  if (golds > (s.labGolds || 0)) s.labGolds = golds;
  if (droneCombo > (s.labDroneCombo || 0)) { s.labDroneCombo = droneCombo; newBestDrone = true; s.xp = (s.xp || 0) + 100; }
  if (s.labBest9 >= 2500 && !s.badges.includes('arcadePro')) { s.badges.push('arcadePro'); s.xp = (s.xp || 0) + 250; gotArcadeBadge = true; }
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
