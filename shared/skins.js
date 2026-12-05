// Cosmetic skins = full-body PAINT JOBS. A skin never changes gameplay and never changes who is on whose team: the TEAM colour is carried by the robot's eyes (face screen),
// headphone rings, chest light, boot soles and the floor ring under it (and a faint rim light), so two teammates in different liveries still read as one team from across the pitch.
//
// Schema (all plain data; client/skinart3d.js turns it into textures/uniforms):
//   id, key, name, blurb          identity (ids index SKINS; keys are stable names)
//   finish, pattern, trim, hat    LEGACY fields kept for the 2D icon painter in main.js (hat is always 'none' now)
//   swatch: [hex, hex]            two representative paint colours for UI chips
//   face: 'grin'|'round'|'happy'|'visor'|'cat'|'x'|'hearts'|'stars'|'angry'|'matrix'|'cyclops'|'sleepy'|'wink'|'spiral'|'shades'   face-screen design (drawn live, with expressions)
//   accent: hex                   colour of face accents (blush, sparkles, glints) and decals
//   tint: 0..1                    how much of the shell is tinted toward the team colour (Classic only)
//   rim: 0..1                     strength of the team-colour rim light
//   decals: { back, outline }   back = '07' | 'star'|'bolt'|'flame'|'skull'|'crown'|'heart'|'ring' (plate on the torso back)
//   paint: { head, torso, arms, legs }   each region: { p: pattern, c: [c1, c2, c3], s: scale, a: angle(deg), m: metalness, r: roughness, e: glow }
//       patterns: solid stripes cstripe checker hazard camo flames galaxy rainbow hex circuit grad panels splat dots wood candy chev weave glitch
const R = (p, c, o = {}) => ({ p, c, ...o });
const all = (r) => ({ head: r, torso: r, arms: r, legs: r });

export const SKINS = [
  { id: 0, key: 'classic', name: 'Classic', finish: 'matte', pattern: 'none', trim: null, hat: 'none', swatch: ['#f2f6fa', '#9fb4c8'], face: 'grin', accent: '#ffffff', tint: 0.22, rim: 0.35, blurb: 'The factory white shell with a team-colour glow.',
    paint: all(R('solid', ['#f4f7fb'], { m: 0.1, r: 0.45 })) },
  { id: 1, key: 'midas', name: 'Midas', finish: 'carbon', pattern: 'none', trim: '#ffcf4a', hat: 'none', swatch: ['#16161b', '#ffc83d'], face: 'shades', accent: '#ffc83d', rim: 0.3, decals: { back: '1', outline: '#3a2a00' }, blurb: 'Black lacquer with solid gold panels and a gold number one on the back.',
    paint: { head: R('solid', ['#16161b'], { m: 0.7, r: 0.25 }), torso: R('panels', ['#17171c', '#ffc83d', '#2c2c34'], { s: 0.55, m: 0.85, r: 0.28, e: 0.1 }), arms: R('grad', ['#ffc83d', '#17171c', '#17171c'], { s: 1.2, a: 0, m: 0.9, r: 0.25 }), legs: R('chev', ['#17171c', '#ffc83d'], { s: 0.55, m: 0.85, r: 0.28 }) } },
  { id: 2, key: 'racing', name: 'Grand Prix', finish: 'matte', pattern: 'none', trim: '#ffffff', hat: 'none', swatch: ['#e3182d', '#ffffff'], face: 'wink', accent: '#ffffff', rim: 0.3, decals: { back: '07', outline: '#7a0010' }, blurb: 'Red-and-white race livery with a number on the back.',
    paint: { head: R('cstripe', ['#f5f5f5', '#e3182d', '#14141a'], { s: 1.1, r: 0.3 }), torso: R('cstripe', ['#e3182d', '#f5f5f5', '#14141a'], { s: 0.85, r: 0.28 }), arms: R('stripes', ['#f5f5f5', '#e3182d'], { s: 0.9, a: 90, r: 0.3 }), legs: R('cstripe', ['#e3182d', '#f5f5f5', '#14141a'], { s: 1.2, r: 0.3 }) } },
  { id: 3, key: 'camo', name: 'Mint Camo', finish: 'camo', pattern: 'none', trim: null, hat: 'none', swatch: ['#6f9a72', '#2f4a33'], face: 'matrix', accent: '#d8ffcf', rim: 0.3, decals: { back: 'skull' }, blurb: 'Mint and forest digital camouflage.',
    paint: all(R('camo', ['#7fb08a', '#2f4a33', '#c9e6b8'], { s: 0.55, r: 0.85, m: 0 })) },
  { id: 4, key: 'chromatic', name: 'Chromatic', finish: 'chrome', pattern: 'none', trim: null, hat: 'none', swatch: ['#8a3cff', '#e47dff'], face: 'cyclops', accent: '#f2d0ff', rim: 0.4, decals: { back: 'ring' }, blurb: 'Liquid purple chrome that melts from violet to pink.',
    paint: { head: R('grad', ['#6a2cff', '#ef86ff', '#ffffff'], { s: 1, a: 0, m: 1, r: 0.07 }), torso: R('grad', ['#5b22e6', '#d36bff', '#ffd6ff'], { s: 1.4, a: 0.2, m: 1, r: 0.07 }), arms: R('grad', ['#ef86ff', '#6a2cff', '#6a2cff'], { s: 1.4, m: 1, r: 0.08 }), legs: R('grad', ['#4a1ad0', '#a255ff', '#ffd6ff'], { s: 1.0, a: 0.4, m: 1, r: 0.08 }) } },
  { id: 5, key: 'timber', name: 'Timber & Steel', finish: 'matte', pattern: 'none', trim: '#d9a441', hat: 'none', swatch: ['#8a5a2b', '#a9b2bb'], face: 'sleepy', accent: '#ffd9a0', rim: 0.3, decals: { back: 'ring' }, blurb: 'Warm walnut grain bolted to brushed steel.',
    paint: { head: R('solid', ['#a9b2bb'], { m: 0.95, r: 0.32 }), torso: R('wood', ['#9a6431', '#5e3a18', '#c08648'], { s: 1.0, r: 0.55, m: 0 }), arms: R('panels', ['#a9b2bb', '#4a5058', '#c4ccd4'], { s: 0.9, m: 0.95, r: 0.3 }), legs: R('wood', ['#8a5a2b', '#4f3014', '#b57a3d'], { s: 1.3, r: 0.55, m: 0 }) } },
  { id: 6, key: 'graffiti', name: 'Graffiti', finish: 'glitch', pattern: 'none', trim: null, hat: 'none', swatch: ['#ff3d9a', '#3dffb0'], face: 'cat', accent: '#ffe14a', rim: 0.3, decals: { back: 'bolt', outline: '#0a0a0a' }, blurb: 'Spray-paint splashes on every panel.',
    paint: { head: R('splat', ['#ffe14a', '#ff3d9a', '#2d2d38'], { s: 0.75, r: 0.55 }), torso: R('splat', ['#ff3d9a', '#3dffb0', '#ffe14a'], { s: 0.6, r: 0.55 }), arms: R('splat', ['#3dffb0', '#ffe14a', '#ff3d9a'], { s: 0.8, r: 0.55 }), legs: R('splat', ['#ffe14a', '#3dffb0', '#ff3d9a'], { s: 0.7, r: 0.55 }) } },
  { id: 7, key: 'pearl', name: 'Pearl Holo', finish: 'holo', pattern: 'none', trim: null, hat: 'none', swatch: ['#9fe8ff', '#ffb6f2'], face: 'hearts', accent: '#ff9ad8', rim: 0.45, decals: { back: 'heart' }, blurb: 'Iridescent pearl that shifts colour as it moves.',
    paint: all(R('rainbow', ['#f4f0ff'], { s: 0.5, m: 0.65, r: 0.14, e: 0.5 })) },
  { id: 8, key: 'candy', name: 'Candy', finish: 'frost', pattern: 'none', trim: null, hat: 'none', swatch: ['#ff9ad0', '#8ff0c8'], face: 'happy', accent: '#ff7ab8', rim: 0.3, decals: { back: 'heart' }, blurb: 'Pastel candy stripes and polka dots.',
    paint: { head: R('dots', ['#ffb3dc', '#ffffff', '#8ff0c8'], { s: 1.5, r: 0.35 }), torso: R('candy', ['#ff9ad0', '#fff3a8', '#8ff0c8'], { s: 0.8, a: 45, r: 0.35 }), arms: R('candy', ['#8ff0c8', '#ffffff', '#ff9ad0'], { s: 1.0, a: 90, r: 0.35 }), legs: R('dots', ['#fff3a8', '#ff9ad0', '#8ff0c8'], { s: 1.2, r: 0.35 }) } },
  { id: 9, key: 'galaxy', name: 'Galaxy', finish: 'neon', pattern: 'none', trim: null, hat: 'none', swatch: ['#2a1670', '#ff5fd2'], face: 'stars', accent: '#ffe9a8', rim: 0.35, decals: { back: 'star' }, blurb: 'A slice of deep space with real twinkling stars.',
    paint: all(R('galaxy', ['#0c0a2e', '#6a2cff', '#ff5fd2'], { s: 0.7, m: 0.3, r: 0.4, e: 1 })) },
  { id: 10, key: 'inferno', name: 'Inferno', finish: 'ember', pattern: 'cracks', trim: null, hat: 'none', swatch: ['#ff6a00', '#ffd23a'], face: 'angry', accent: '#ffd23a', rim: 0.25, decals: { back: 'flame', outline: '#401000' }, blurb: 'Charred black plating with flames licking up from the boots.',
    paint: { head: R('solid', ['#1a1210'], { m: 0.4, r: 0.4 }), torso: R('flames', ['#1a1210', '#ff5a00', '#ffd23a'], { s: 0.9, m: 0.3, r: 0.5, e: 1.2 }), arms: R('flames', ['#1a1210', '#ff5a00', '#ffd23a'], { s: 1.1, m: 0.3, r: 0.5, e: 1.2 }), legs: R('flames', ['#1a1210', '#ff5a00', '#ffd23a'], { s: 0.7, m: 0.3, r: 0.5, e: 1.2 }) } },
  { id: 11, key: 'hazard', name: 'Hazard', finish: 'matte', pattern: 'none', trim: '#ffd31a', hat: 'none', swatch: ['#ffd31a', '#1a1a1a'], face: 'visor', accent: '#ffd31a', rim: 0.3, decals: { back: '13', outline: '#000000' }, blurb: 'Industrial yellow-and-black hazard striping on grey plate.',
    paint: { head: R('solid', ['#ffd31a'], { r: 0.4 }), torso: R('panels', ['#8d949b', '#2a2d31', '#ffd31a'], { s: 0.6, m: 0.5, r: 0.45 }), arms: R('hazard', ['#ffd31a', '#1a1a1a'], { s: 1.4, r: 0.45 }), legs: R('hazard', ['#1a1a1a', '#ffd31a'], { s: 1.0, r: 0.45 }) } },
  { id: 12, key: 'checker', name: 'Checkmate', finish: 'carbon', pattern: 'none', trim: null, hat: 'none', swatch: ['#f2f2f2', '#17171b'], face: 'spiral', accent: '#ffffff', rim: 0.3, decals: { back: 'crown' }, blurb: 'Black-and-white checkerboard from head to toe.',
    paint: { head: R('solid', ['#15151a'], { m: 0.5, r: 0.3 }), torso: R('checker', ['#f2f2f2', '#15151a'], { s: 1.3, r: 0.3 }), arms: R('checker', ['#15151a', '#f2f2f2'], { s: 2.2, r: 0.3 }), legs: R('checker', ['#f2f2f2', '#15151a'], { s: 1.6, r: 0.3 }) } },
  { id: 13, key: 'stealth', name: 'Stealth', finish: 'carbon', pattern: 'weave', trim: null, hat: 'none', swatch: ['#0d0e12', '#2a2d36'], face: 'visor', accent: '#9aa4b5', rim: 0.9, decals: { back: 'ring' }, blurb: 'Matte carbon weave, lit only by the team-colour edge glow.',
    paint: all(R('weave', ['#0b0c10', '#23262e'], { s: 1.7, m: 0.35, r: 0.35 })) },
  { id: 14, key: 'circuit', name: 'Circuit Flow', finish: 'neon', pattern: 'none', trim: null, hat: 'none', swatch: ['#0c3b26', '#f0a840'], face: 'matrix', accent: '#7dffb0', rim: 0.3, decals: { back: 'bolt' }, blurb: 'Copper traces with current racing along them; it speeds up when you run.',
    paint: all(R('flow', ['#093322', '#f0a840', '#7dffb0'], { s: 0.9, m: 0.35, r: 0.35, e: 1 })) },
  { id: 15, key: 'glitch', name: 'Glitch', finish: 'glitch', pattern: 'none', trim: null, hat: 'none', swatch: ['#00ffcc', '#ff2d6f'], face: 'x', accent: '#00ffcc', rim: 0.35, decals: { back: 'skull' }, blurb: 'Corrupted data: scanlines, tearing, colour splits and a hard glitch when hit.',
    paint: all(R('glitch', ['#12121c', '#00ffcc', '#ff2d6f'], { s: 1, m: 0.2, r: 0.4, e: 1 })) },
  // ---- animated-surface skins: the paint moves in object space (stays glued to the body), runs faster with speed, flares on a dash, flashes when hit, flickers while stunned
  { id: 16, key: 'storm', name: 'Storm', finish: 'neon', pattern: 'none', trim: null, hat: 'none', swatch: ['#161b2b', '#9fd8ff'], face: 'angry', accent: '#9fd8ff', rim: 0.45, decals: { back: 'bolt' }, blurb: 'Thunderhead plating with lightning crawling across the panels.',
    paint: all(R('storm', ['#161b2b', '#a8dcff', '#3c4a78'], { s: 1.0, m: 0.5, r: 0.35, e: 1 })) },
  { id: 17, key: 'lava', name: 'Lava Flow', finish: 'ember', pattern: 'none', trim: null, hat: 'none', swatch: ['#1c1210', '#ff4a10'], face: 'fire', accent: '#ffd23a', rim: 0.3, decals: { back: 'flame', outline: '#401000' }, blurb: 'Black basalt cut by rivers of molten lava.',
    paint: all(R('lava', ['#1c1210', '#ff4a10', '#ffd23a'], { s: 0.9, m: 0.2, r: 0.6, e: 1.2 })) },
  { id: 18, key: 'toxic', name: 'Toxic', finish: 'neon', pattern: 'none', trim: null, hat: 'none', swatch: ['#0c2012', '#35ff5a'], face: 'tongue', accent: '#d8ff6a', rim: 0.3, decals: { back: 'skull' }, blurb: 'Bubbling green ooze that rises up the armour.',
    paint: all(R('toxic', ['#0c2012', '#35ff5a', '#d8ff6a'], { s: 1.0, m: 0.1, r: 0.35, e: 1 })) },
  { id: 19, key: 'aurora', name: 'Aurora', finish: 'holo', pattern: 'none', trim: null, hat: 'none', swatch: ['#071426', '#2dffb4'], face: 'stars', accent: '#c9a8ff', rim: 0.4, decals: { back: 'star' }, blurb: 'Northern-lights bands that drift and shift across the shell.',
    paint: all(R('aurora', ['#071426', '#2dffb4', '#a24dff'], { s: 1.0, m: 0.3, r: 0.3, e: 1 })) },
  { id: 20, key: 'ocean', name: 'Ocean', finish: 'frost', pattern: 'none', trim: null, hat: 'none', swatch: ['#05324f', '#2fd6ff'], face: 'happy', accent: '#d8fbff', rim: 0.35, decals: { back: 'ring' }, blurb: 'Deep water with rippling caustics and rising bubbles.',
    paint: all(R('ocean', ['#03253f', '#1a9fd6', '#b8f4ff'], { s: 0.85, m: 0.1, r: 0.2, e: 1.3 })) },
  { id: 21, key: 'glacier', name: 'Glacier', finish: 'frost', pattern: 'none', trim: null, hat: 'none', swatch: ['#bfe6ff', '#ffffff'], face: 'sleepy', accent: '#ffffff', rim: 0.35, decals: { back: 'star' }, blurb: 'Frost creeps across crystal plating and sparkles.',
    paint: all(R('glacier', ['#3f9be0', '#eefaff', '#1f9eff'], { s: 0.9, m: 0.2, r: 0.2, e: 1.2 })) },
  { id: 22, key: 'code', name: 'Code Rain', finish: 'neon', pattern: 'none', trim: null, hat: 'none', swatch: ['#020a04', '#18c24a'], face: 'matrix', accent: '#d8ffe0', rim: 0.3, decals: { back: 'ring' }, blurb: 'Falling green code over black glass.',
    paint: all(R('code', ['#020a04', '#18c24a', '#d8ffe0'], { s: 1.0, m: 0.3, r: 0.4, e: 1 })) },
  { id: 23, key: 'rift', name: 'Cosmic Rift', finish: 'neon', pattern: 'none', trim: null, hat: 'none', swatch: ['#080620', '#ff52c8'], face: 'spiral', accent: '#ffffff', rim: 0.4, decals: { back: 'ring' }, blurb: 'A swirling nebula with shooting stars.',
    paint: all(R('rift', ['#080620', '#5a2cff', '#ff52c8'], { s: 0.8, m: 0.3, r: 0.4, e: 1 })) },
  { id: 24, key: 'gilded', name: 'Gilded Pulse', finish: 'carbon', pattern: 'none', trim: '#ffcf4a', hat: 'none', swatch: ['#0d0d12', '#ffc83d'], face: 'shades', accent: '#ffc83d', rim: 0.3, decals: { back: 'crown', outline: '#3a2a00' }, blurb: 'Black lacquer with gold veins and pulses of light racing through them.',
    paint: all(R('vein', ['#0d0d12', '#ffc83d', '#fff2b0'], { s: 1.0, m: 0.85, r: 0.28, e: 1 })) },
  { id: 25, key: 'tokyo', name: 'Neon Tokyo', finish: 'neon', pattern: 'none', trim: null, hat: 'none', swatch: ['#ff2d95', '#25e8ff'], face: 'visor', accent: '#ff2d95', rim: 0.35, decals: { back: 'bolt' }, blurb: 'Scrolling neon signage and scanlines in the rain.',
    paint: all(R('tokyo', ['#0b0a18', '#ff2d95', '#25e8ff'], { s: 1.0, m: 0.3, r: 0.35, e: 1 })) },
  { id: 26, key: 'sakura', name: 'Sakura', finish: 'frost', pattern: 'none', trim: null, hat: 'none', swatch: ['#ff5f9c', '#ffeef5'], face: 'blush', accent: '#ff7ab8', rim: 0.3, decals: { back: 'heart' }, blurb: 'Soft pink armour with cherry petals drifting down it.',
    paint: all(R('sakura', ['#ff5f9c', '#ffeef5', '#8c2d60'], { s: 0.5, m: 0.1, r: 0.4, e: 1 })) },
  { id: 27, key: 'heartbeat', name: 'Heartbeat', finish: 'neon', pattern: 'none', trim: null, hat: 'none', swatch: ['#1a0a12', '#ff2b5e'], face: 'hearts', accent: '#ffd0dc', rim: 0.35, decals: { back: 'heart' }, blurb: 'A rhythmic glow rippling out from the chest, harder when you are hit.',
    paint: all(R('heart', ['#1a0a12', '#ff2b5e', '#ffd0dc'], { s: 1.0, m: 0.3, r: 0.4, e: 1 })) },
  { id: 28, key: 'plasma', name: 'Plasma', finish: 'holo', pattern: 'none', trim: null, hat: 'none', swatch: ['#2a0a5a', '#ff3dd0'], face: 'diamond', accent: '#ffffff', rim: 0.4, decals: { back: 'ring' }, blurb: 'Flowing plasma colours that never stop moving.',
    paint: all(R('plasma', ['#14083a', '#ff2fb8', '#22e0ff'], { s: 0.95, m: 0.4, r: 0.3, e: 1 })) },
  { id: 29, key: 'embers', name: 'Smoke & Embers', finish: 'ember', pattern: 'none', trim: null, hat: 'none', swatch: ['#16110f', '#ff7a1a'], face: 'evil', accent: '#ffd27a', rim: 0.3, decals: { back: 'flame' }, blurb: 'Drifting smoke with glowing embers rising off the plates.',
    paint: all(R('embers', ['#16110f', '#ff7a1a', '#ffd27a'], { s: 1.0, m: 0.3, r: 0.55, e: 1 })) },
];
export const skinById = (id) => SKINS[id] || SKINS[0];
