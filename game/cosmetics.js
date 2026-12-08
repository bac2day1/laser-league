// The lists behind the locker's DIVE TRAIL and STUN FX rows (no 3D code in here, so the sim and the menus can load it cheaply)
export const TRAILS = [
  { id: 'team',     name: 'TEAM',     sw: 'linear-gradient(135deg,#19e3ff 50%,#ff8a1f 50%)' },
  { id: 'ember',    name: 'FIRE',     sw: 'radial-gradient(circle at 40% 35%,#fff2a0,#ff8a1f 55%,#c2200a)' },
  { id: 'frost',    name: 'FROST',    sw: 'radial-gradient(circle at 40% 35%,#ffffff,#9fe8ff 55%,#3aa0ff)' },
  { id: 'volt',     name: 'VOLT',     sw: 'radial-gradient(circle at 40% 35%,#ffffff,#fff04a 55%,#c99a00)' },
  { id: 'rainbow',  name: 'RAINBOW',  sw: 'conic-gradient(#ff5d5d,#ffd23f,#3fff8a,#19e3ff,#9a7bff,#ff5d5d)' },
  { id: 'confetti', name: 'CONFETTI', sw: 'conic-gradient(#ff4fa3 0 20%,#ffd23f 0 40%,#19e3ff 0 60%,#7dff6a 0 80%,#9a7bff 0)' },
  { id: 'sparkle',  name: 'SPARKLE',  sw: 'radial-gradient(circle at 40% 35%,#ffffff,#ffe9a0 50%,#ffb800)' },
  { id: 'bloom',    name: 'BLOOM',    sw: 'radial-gradient(circle at 40% 35%,#ffffff,#ff9ad5 55%,#e0409a)' },
  { id: 'void',     name: 'VOID',     sw: 'radial-gradient(circle at 40% 35%,#c8a8ff,#7a3cff 55%,#1a0a40)' },
  { id: 'plasma',   name: 'PLASMA',   sw: 'radial-gradient(circle at 38% 35%,#ffffff,#ff4fd8 50%,#19e3ff)' },
  { id: 'matrix',   name: 'CYBER',    sw: 'radial-gradient(circle at 40% 35%,#c8ffcf,#2bff6e 55%,#065c28)' },
  { id: 'solar',    name: 'SOLAR',    sw: 'radial-gradient(circle at 40% 35%,#ffffff,#ffdf6b 45%,#ff5a1f)' },
  { id: 'toxic',    name: 'TOXIC',    sw: 'radial-gradient(circle at 40% 35%,#e4ff80,#5cff3b 50%,#0a6b4e)' },
  { id: 'galaxy',   name: 'NOVA',     sw: 'radial-gradient(circle at 35% 35%,#fff4d0,#8f5cff 45%,#19c8ff 78%,#070d2c)' },
];
export const STUNS = [
  { id: 'stars',    name: 'STARS',    ico: '⭐' },
  { id: 'hearts',   name: 'HEARTS',   ico: '❤️' },
  { id: 'birds',    name: 'BIRDS',    ico: '🐤' },
  { id: 'planets',  name: 'PLANETS',  ico: '🪐' },
  { id: 'donuts',   name: 'DONUTS',   ico: '🍩' },
  { id: 'notes',    name: 'NOTES',    ico: '🎵' },
  { id: 'bolts',    name: 'BOLTS',    ico: '⚡' },
  { id: 'crowns',   name: 'CROWNS',   ico: '👑' },
  { id: 'diamonds', name: 'GEMS',     ico: '💎' },
  { id: 'flames',   name: 'FLAMES',   ico: '🔥' },
  { id: 'ghosts',   name: 'GHOSTS',   ico: '👻' },
];
export const trailOk = (id) => TRAILS.some((t) => t.id === id);
export const stunOk = (id) => STUNS.some((t) => t.id === id);
export const randTrail = () => TRAILS[(Math.random() * TRAILS.length) | 0].id;
export const randStun = () => STUNS[(Math.random() * STUNS.length) | 0].id;
