// Faces, face-colour styles and face-colour presets: pure data shared by client, server and bots. client/faceart3d.js draws the glyphs (one drawer per face KEY), triposhader3d.js colours them.
// A robot's "look" = skin (paint job) + face + face colour (fc) + face style (fs):
//   fid  index into FACES (NOT "face": players already have a .face heading);  fc  -1 = follow the TEAM colour, otherwise 0xRRGGBB;  fs  index into FACE_STYLES (0 = plain colour; the others are animated shader palettes, gold/chrome/fire/... ignore fc)
// A robot's "look" = skin (paint job) + fid + fc + fs:
import { SKINS } from './skins.js';

export const FACES = [
  { key: 'smile', name: 'Smile' }, { key: 'grin', name: 'Toothy Grin' }, { key: 'happy', name: 'Happy' }, { key: 'cat', name: 'Cat :3' }, { key: 'cyclops', name: 'Cyclops' },
  { key: 'visor', name: 'Visor' }, { key: 'x', name: 'Knocked Out' }, { key: 'hearts', name: 'Heart Eyes' }, { key: 'stars', name: 'Star Eyes' }, { key: 'spiral', name: 'Hypno' },
  { key: 'angry', name: 'Angry' }, { key: 'evil', name: 'Evil Grin' }, { key: 'sleepy', name: 'Sleepy' }, { key: 'wink', name: 'Wink' }, { key: 'tongue', name: 'Tongue Out' },
  { key: 'shades', name: 'Cool Shades' }, { key: 'matrix', name: 'LED Matrix' }, { key: 'skull', name: 'Skull' }, { key: 'ghost', name: 'Ghost' }, { key: 'dollar', name: 'Dollar Eyes' },
  { key: 'fire', name: 'Fire Eyes' }, { key: 'uwu', name: 'UwU' }, { key: 'wow', name: 'Wow' }, { key: 'sad', name: 'Sad' }, { key: 'blush', name: 'Blush' },
  { key: 'eq', name: 'Equalizer' }, { key: 'diamond', name: 'Diamond' }, { key: 'invader', name: 'Invader' }, { key: 'loading', name: 'Loading' }, { key: 'battery', name: 'Battery' },
  { key: 'wifi', name: 'Wi-Fi' }, { key: 'rain', name: 'Matrix Rain' }, { key: 'cloud', name: 'Rain Cloud' }, { key: 'ecg', name: 'Heartbeat' }, { key: 'binary', name: 'Binary' },
].map((f, id) => ({ id, ...f }));

export const FACE_STYLES = [
  { id: 0, key: 'solid', name: 'Plain', usesColor: true }, { id: 1, key: 'gold', name: 'Gold' }, { id: 2, key: 'chrome', name: 'Chrome' }, { id: 3, key: 'sparkle', name: 'Sparkle', usesColor: true },
  { id: 4, key: 'rainbow', name: 'Rainbow' }, { id: 5, key: 'gradient', name: 'Gradient', usesColor: true }, { id: 6, key: 'neon', name: 'Neon Pulse', usesColor: true }, { id: 7, key: 'holo', name: 'Holo' },
  { id: 8, key: 'fire', name: 'Fire' }, { id: 9, key: 'ice', name: 'Ice' }, { id: 10, key: 'galaxy', name: 'Galaxy' }, { id: 11, key: 'matrix', name: 'Matrix' }, { id: 12, key: 'plasma', name: 'Plasma' },
];

// preset swatches for the face colour (the custom hue picker covers the rest)
export const FACE_COLORS = [
  { name: 'White', hex: 0xf4f8ff }, { name: 'Cyan', hex: 0x39e6ff }, { name: 'Magenta', hex: 0xff3df0 }, { name: 'Lime', hex: 0x7dff4a }, { name: 'Yellow', hex: 0xffe14a },
  { name: 'Orange', hex: 0xff8a2a }, { name: 'Red', hex: 0xff3d4f }, { name: 'Violet', hex: 0x9a6bff }, { name: 'Pink', hex: 0xff8ad0 }, { name: 'Mint', hex: 0x4dffc0 },
];

export const faceById = (id) => FACES[id] || FACES[0];
export const faceIndex = (key) => Math.max(0, FACES.findIndex((f) => f.key === key));
const clampI = (v, lo, hi, d) => { v = Number(v); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d; };

// validate / clamp any look-ish object (loadout from storage or the wire); missing face = the skin's suggested face
export function sanitizeLook(o = {}) {
  const skin = clampI(o.skin, 0, SKINS.length - 1, 0);
  return {
    skin,
    fid: o.fid === undefined || o.fid === null ? faceIndex(SKINS[skin].face) : clampI(o.fid, 0, FACES.length - 1, 0),
    fc: o.fc === undefined || o.fc === null ? -1 : (Number(o.fc) < 0 ? -1 : clampI(o.fc, 0, 0xffffff, -1)),
    fs: clampI(o.fs, 0, FACE_STYLES.length - 1, 0),
  };
}

// saved loadouts from before the paint-job / face update: the old 18 skin ids -> the nearest new skin
const OLD_SKIN = [0, 4, 13, 1, 0, 9, 10, 7, 3, 14, 1, 2, 13, 1, 10, 15, 5, 12];
export const migrateSkinId = (id) => OLD_SKIN[id | 0] ?? 0;

// random look for bots: mostly team-colour faces, sometimes a fancy style
export function randomLook() {
  const r = Math.random();
  return { skin: Math.floor(Math.random() * SKINS.length), fid: Math.floor(Math.random() * FACES.length), fc: r < 0.6 ? -1 : FACE_COLORS[Math.floor(Math.random() * FACE_COLORS.length)].hex, fs: r < 0.75 ? 0 : Math.floor(Math.random() * FACE_STYLES.length) };
}
