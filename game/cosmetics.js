// The lists behind the locker's DIVE TRAIL and STUN FX rows (no 3D code in here, so the sim and the menus can load it cheaply)
export const TRAILS = [
  { id: 'team',     name: 'TEAM',     rar: 'base',   sw: 'linear-gradient(135deg,#19e3ff 50%,#ff8a1f 50%)' },
  { id: 'ember',    name: 'FIRE',     rar: 'rare',   sw: 'radial-gradient(circle at 40% 35%,#fff2a0,#ff8a1f 55%,#c2200a)' },
  { id: 'frost',    name: 'FROST',    rar: 'rare',   sw: 'radial-gradient(circle at 40% 35%,#ffffff,#9fe8ff 55%,#3aa0ff)' },
  { id: 'volt',     name: 'VOLT',     rar: 'rare',   sw: 'radial-gradient(circle at 40% 35%,#ffffff,#fff04a 55%,#c99a00)' },
  { id: 'sparkle',  name: 'SPARKLE',  rar: 'rare',   sw: 'radial-gradient(circle at 40% 35%,#ffffff,#ffe9a0 50%,#ffb800)' },
  { id: 'bloom',    name: 'BLOOM',    rar: 'rare',   sw: 'radial-gradient(circle at 40% 35%,#ffffff,#ff9ad5 55%,#e0409a)' },
  { id: 'confetti', name: 'CONFETTI', rar: 'epic',   sw: 'conic-gradient(#ff4fa3 0 20%,#ffd23f 0 40%,#19e3ff 0 60%,#7dff6a 0 80%,#9a7bff 0)' },
  { id: 'void',     name: 'VOID',     rar: 'epic',   sw: 'radial-gradient(circle at 40% 35%,#c8a8ff,#7a3cff 55%,#1a0a40)' },
  { id: 'solar',    name: 'SOLAR',    rar: 'epic',   sw: 'radial-gradient(circle at 40% 35%,#ffffff,#ffdf6b 45%,#ff5a1f)' },
  { id: 'plasma',   name: 'PLASMA',   rar: 'epic',   sw: 'radial-gradient(circle at 38% 35%,#ffffff,#ff4fd8 50%,#19e3ff)' },
  { id: 'toxic',    name: 'TOXIC',    rar: 'legend', sw: 'radial-gradient(circle at 40% 35%,#e4ff80,#5cff3b 50%,#0a6b4e)' },
  { id: 'matrix',   name: 'CYBER',    rar: 'legend', sw: 'radial-gradient(circle at 40% 35%,#c8ffcf,#2bff6e 55%,#065c28)' },
  { id: 'rainbow',  name: 'RAINBOW',  rar: 'legend', sw: 'conic-gradient(#ff5d5d,#ffd23f,#3fff8a,#19e3ff,#9a7bff,#ff5d5d)' },
  { id: 'galaxy',   name: 'NOVA',     rar: 'mythic', sw: 'radial-gradient(circle at 35% 35%,#fff4d0,#8f5cff 45%,#19c8ff 78%,#070d2c)' },
];
export const STUNS = [
  { id: 'stars',     name: 'STARS',      rar: 'base',   ico: '⭐' },
  { id: 'swords',    name: 'SWORDS',     rar: 'base',   ico: '⚔️' },
  { id: 'notes',     name: 'NOTES',      rar: 'base',   ico: '🎵' },
  { id: 'porkchops', name: 'PORK CHOPS', rar: 'rare',   ico: '🥩' },
  { id: 'ducks',     name: 'DUCKIES',    rar: 'rare',   ico: '🦆' },
  { id: 'crowns',    name: 'CROWNS',     rar: 'rare',   ico: '👑' },
  { id: 'skulls',    name: 'SKULLS',     rar: 'rare',   ico: '💀' },
  { id: 'birds',     name: 'BIRDS',      rar: 'rare',   ico: '🐦' },
  { id: 'bolts',     name: 'BOLTS',      rar: 'epic',   ico: '⚡' },
  { id: 'donuts',    name: 'DONUTS',     rar: 'epic',   ico: '🍩' },
  { id: 'hearts',    name: 'HEARTS',     rar: 'epic',   ico: '❤️' },
  { id: 'diamonds',  name: 'GEMS',       rar: 'epic',   ico: '💎' },
  { id: 'pizzas',    name: 'PIZZA',      rar: 'epic',   ico: '🍕' },
  { id: 'ufos',      name: 'UFOS',       rar: 'legend', ico: '🛸' },
  { id: 'flames',    name: 'FLAMES',     rar: 'legend', ico: '🔥' },
  { id: 'ghosts',    name: 'GHOSTS',     rar: 'legend', ico: '👻' },
  { id: 'planets',   name: 'PLANETS',    rar: 'mythic', ico: '🪐' },
];
export const CHARMS = [
  // Basic (4 starters) — pure rotating shapes
  { id: 'arrow',    name: 'ARROW',          ico: '⬇️', rar: 'base' },
  { id: 'mappin',   name: 'MAP PIN',        ico: '📍', rar: 'base' },
  { id: 'plunger',  name: 'PLUNGER',        ico: '🪠', rar: 'base' },
  { id: 'diamond',  name: 'SIMS DIAMOND',   ico: '💠', rar: 'base' },
  // Rare (3) — early unlockable rotating shapes
  { id: 'bowarrow', name: 'BOW ARROW',      ico: '🏹', rar: 'rare' },
  { id: 'cactus',   name: 'CACTUS',         ico: '🌵', rar: 'rare' },
  { id: 'trident',  name: 'TRIDENT',        ico: '🔱', rar: 'rare' },
  // Epic (6) — extra animations, sparkles, zaps & 3D relief
  { id: 'heart',    name: 'HEART',          ico: '❤️', rar: 'epic' },
  { id: 'star',     name: 'SPARKLING STAR', ico: '✨', rar: 'epic' },
  { id: 'crown',    name: 'CROWN',          ico: '👑', rar: 'epic' },
  { id: 'gem',      name: 'SPARKLE GEM',    ico: '💎', rar: 'epic' },
  { id: 'bolt',     name: 'LIGHTNING',      ico: '⚡', rar: 'epic' },
  { id: 'earth',    name: 'EARTH',          ico: '🌍', rar: 'epic' },
  // Legendary (2) — showcase effects & multi-part motion
  { id: 'angel',    name: 'WINGED HALO',    ico: '😇', rar: 'legend' },
  { id: 'fire',     name: 'FIRE',           ico: '🔥', rar: 'legend' },
  // Mythic (1) — living 7-expression personality!
  { id: 'poo',      name: 'POO',            ico: '💩', rar: 'mythic' },
];
export const trailOk = (id) => TRAILS.some((t) => t.id === id);
export const stunOk = (id) => STUNS.some((t) => t.id === id);
export const charmOk = (id) => CHARMS.some((c) => c.id === id);
export const randTrail = () => TRAILS[(Math.random() * TRAILS.length) | 0].id;
export const randStun = () => STUNS[(Math.random() * STUNS.length) | 0].id;
export const randCharm = () => CHARMS[(Math.random() * CHARMS.length) | 0].id;
