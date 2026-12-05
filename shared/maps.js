// Arena definitions. World space is 1600x900. Beam colors: 0 = team A, 1 = team B, 2 = neutral (kills all), 3 = off.
export const W = 1600;
export const H = 900;
export const HUB_R = 24;
export const TAU = Math.PI * 2;

const sp = (x, y, arms, len, w, phase, dir, color) => ({ kind: 'spin', x, y, arms, len, w, phase, dir, color });
const sw = (x, y, ax, ay, ang, len, w, phase, color) => ({ kind: 'sweep', x, y, ax, ay, ang, len, w, phase, color });

export const MAPS = [
  {
    id: 'core',
    name: 'Neon Core',
    blurb: 'One big reactor in the middle, two side spinners. Classic.',
    theme: { floor: '#0b1226', accent: '#5ee7ff', accent2: '#ff4fd8', world: 'city' },
    walls: [],
    emitters: [
      sp(800, 450, 4, 340, 0.9, 0, 1, 2),
      sp(360, 450, 2, 250, 1.25, 0.6, -1, 0),
      sp(1240, 450, 2, 250, 1.25, 2.1, -1, 1),
    ],
    pads: [
      { x: 800, y: 150, link: [0] },
      { x: 800, y: 750, link: [0] },
      { x: 560, y: 290, link: [0, 1] },
      { x: 1040, y: 610, link: [0, 2] },
      { x: 360, y: 170, link: [1] },
      { x: 360, y: 730, link: [1] },
      { x: 1240, y: 170, link: [2] },
      { x: 1240, y: 730, link: [2] },
    ],
    spawns: [
      [[130, 330], [130, 450], [130, 570], [210, 450]],
      [[1470, 330], [1470, 450], [1470, 570], [1390, 450]],
    ],
    pickups: [[800, 300], [800, 600], [560, 450], [1040, 450]],
  },
  {
    id: 'cross',
    name: 'The Cross',
    blurb: 'Four corner spinners that fight over the middle pillars.',
    theme: { floor: '#140b24', accent: '#b684ff', accent2: '#ffb347', world: 'space' },
    walls: [
      { t: 'c', x: 800, y: 450, r: 46 },
      { t: 'r', x: 560, y: 290, w: 40, h: 40 },
      { t: 'r', x: 1000, y: 290, w: 40, h: 40 },
      { t: 'r', x: 560, y: 570, w: 40, h: 40 },
      { t: 'r', x: 1000, y: 570, w: 40, h: 40 },
    ],
    emitters: [
      sp(420, 240, 3, 300, 1.0, 0, 1, 0),
      sp(1180, 240, 3, 300, 1.0, 1, -1, 1),
      sp(420, 660, 3, 300, 1.0, 2, -1, 0),
      sp(1180, 660, 3, 300, 1.0, 3, 1, 1),
    ],
    pads: [
      { x: 800, y: 170, link: [0, 1] },
      { x: 800, y: 730, link: [2, 3] },
      { x: 220, y: 450, link: [0, 2] },
      { x: 1380, y: 450, link: [1, 3] },
      { x: 420, y: 450, link: [0, 2] },
      { x: 1180, y: 450, link: [1, 3] },
      { x: 640, y: 450, link: [0, 2] },
      { x: 960, y: 450, link: [1, 3] },
    ],
    spawns: [
      [[110, 150], [110, 450], [110, 750], [200, 300]],
      [[1490, 150], [1490, 450], [1490, 750], [1400, 600]],
    ],
    pickups: [[800, 330], [800, 570], [640, 450], [960, 450]],
  },
  {
    id: 'twin',
    name: 'Twin Reactors',
    blurb: 'Two slow, huge reactors. Time your runs through the gap.',
    theme: { floor: '#0a1a18', accent: '#52ffa8', accent2: '#ff6b6b', world: 'forest' },
    walls: [{ t: 'r', x: 790, y: 120, w: 20, h: 180 }, { t: 'r', x: 790, y: 600, w: 20, h: 180 }],
    emitters: [
      sp(520, 450, 3, 380, 0.7, 0, 1, 0),
      sp(1080, 450, 3, 380, 0.7, 1.05, -1, 1),
      sp(800, 450, 2, 150, 1.6, 0, 1, 2),
    ],
    pads: [
      { x: 520, y: 100, link: [0] },
      { x: 520, y: 800, link: [0] },
      { x: 1080, y: 100, link: [1] },
      { x: 1080, y: 800, link: [1] },
      { x: 660, y: 450, link: [0, 2] },
      { x: 940, y: 450, link: [1, 2] },
      { x: 800, y: 290, link: [2] },
      { x: 800, y: 610, link: [2] },
    ],
    spawns: [
      [[110, 300], [110, 450], [110, 600], [200, 450]],
      [[1490, 300], [1490, 450], [1490, 600], [1400, 450]],
    ],
    pickups: [[800, 450], [650, 450], [950, 450], [800, 60]],
  },
  {
    id: 'sweep',
    name: 'Sweeper Grid',
    blurb: 'Laser walls sliding across the floor. Keep moving.',
    theme: { floor: '#1a0f0a', accent: '#ffb347', accent2: '#4fd8ff', world: 'castle' },
    walls: [{ t: 'c', x: 800, y: 450, r: 36 }],
    emitters: [
      sw(800, 450, 560, 0, Math.PI / 2, 300, 0.9, 0, 2),
      sw(800, 450, 0, 300, 0, 520, 0.7, 1.6, 2),
      sp(300, 450, 2, 230, 1.1, 0, 1, 0),
      sp(1300, 450, 2, 230, 1.1, 0, -1, 1),
    ],
    pads: [
      { x: 800, y: 110, link: [2, 3] },
      { x: 800, y: 790, link: [2, 3] },
      { x: 560, y: 450, link: [2] },
      { x: 1040, y: 450, link: [3] },
      { x: 300, y: 160, link: [2, 0] },
      { x: 1300, y: 740, link: [3, 1] },
      { x: 400, y: 780, link: [0] },
      { x: 1200, y: 120, link: [1] },
    ],
    spawns: [
      [[110, 330], [110, 450], [110, 570], [200, 450]],
      [[1490, 330], [1490, 450], [1490, 570], [1400, 450]],
    ],
    pickups: [[500, 200], [1100, 700], [500, 700], [1100, 200]],
  },
];

const orb = (x, y, R, w, phase, ang0, spin, len, color) => ({ kind: 'orbit', x, y, R, w, phase, ang0, spin, len, color });
const ring = (x, y, r0, r1, period, phase, color, rot = 0.25) => ({ kind: 'ring', x, y, r0, r1, period, phase, color, rot, segs: 24, gapEvery: 8 });

const lissa = (x, y, ax, ay, w, phase, ang0, spin, len, color) => ({ kind: 'lissa', x, y, ax, ay, w, phase, ang0, spin, len, color });
const burst = (x, y, len, period, phase, ang0, step, color, fire = 0.22, tele = 0.3) => ({ kind: 'burst', x, y, len, period, phase, ang0, step, color, fire, tele });
const late = (e, at) => ({ ...e, appear: at }); // emitter that switches on t seconds into the round (escalation)

MAPS.push(
  {
    id: 'orbit',
    name: 'Orbital',
    blurb: 'Beams circle the reactor like satellites while a slow hub sweeps the middle.',
    theme: { floor: '#0a1024', accent: '#4fa8ff', accent2: '#ffcf4f', world: 'space' },
    walls: [],
    emitters: [
      sp(800, 450, 6, 210, 0.5, 0, 1, 2),
      orb(800, 450, 300, 0.5, 0, 0, 1.2, 115, 0),
      orb(800, 450, 300, 0.5, Math.PI, 0, -1.2, 115, 1),
      orb(800, 450, 170, -0.8, Math.PI / 2, 0, 2, 70, 2),
    ],
    pads: [
      { x: 800, y: 110, link: [0] },
      { x: 800, y: 790, link: [0] },
      { x: 260, y: 450, link: [1, 3] },
      { x: 1340, y: 450, link: [2, 3] },
      { x: 470, y: 190, link: [1] },
      { x: 1130, y: 710, link: [2] },
      { x: 470, y: 710, link: [1, 0] },
      { x: 1130, y: 190, link: [2, 0] },
    ],
    spawns: [
      [[110, 330], [110, 450], [110, 570], [200, 450]],
      [[1490, 330], [1490, 450], [1490, 570], [1400, 450]],
    ],
    pickups: [[800, 250], [800, 650], [560, 450], [1040, 450]],
  },
  {
    id: 'pulse',
    name: 'Pulse Core',
    blurb: 'A laser ring swells from the center. Slip through its gaps while corner spinners herd you.',
    theme: { floor: '#1a0a14', accent: '#ff5a8a', accent2: '#5affd0', world: 'city' },
    walls: [{ t: 'c', x: 800, y: 450, r: 30 }],
    emitters: [
      ring(800, 450, 70, 560, 7, 0, 2),
      sp(330, 190, 2, 200, 0.9, 0, 1, 0),
      sp(1270, 710, 2, 200, 0.9, 0, -1, 1),
      sp(330, 710, 2, 200, 0.9, 2, -1, 0),
      sp(1270, 190, 2, 200, 0.9, 2, 1, 1),
    ],
    pads: [
      { x: 800, y: 140, link: [0] },
      { x: 800, y: 760, link: [0] },
      { x: 230, y: 450, link: [1, 3] },
      { x: 1370, y: 450, link: [2, 4] },
      { x: 520, y: 330, link: [1] },
      { x: 1080, y: 570, link: [2] },
      { x: 520, y: 570, link: [3] },
      { x: 1080, y: 330, link: [4] },
    ],
    spawns: [
      [[110, 330], [110, 450], [110, 570], [200, 450]],
      [[1490, 330], [1490, 450], [1490, 570], [1400, 450]],
    ],
    pickups: [[800, 300], [800, 600], [640, 450], [960, 450]],
  },
  {
    id: 'gauntlet',
    name: 'Gauntlet',
    blurb: 'Three lanes of sliding laser walls. Cross the barriers through the gaps.',
    theme: { floor: '#0d1a0c', accent: '#a6ff4f', accent2: '#ff4f9b', world: 'forest' },
    walls: [
      { t: 'r', x: 800, y: 300, w: 520, h: 24 },
      { t: 'r', x: 800, y: 600, w: 520, h: 24 },
    ],
    emitters: [
      sw(800, 150, 560, 0, Math.PI / 2, 140, 0.8, 0, 2),
      late(sw(800, 450, 560, 0, Math.PI / 2, 120, 0.8, 2.1, 2), 10),
      late(sw(800, 750, 560, 0, Math.PI / 2, 140, 0.8, 4.2, 2), 22),
      sp(300, 450, 2, 170, 1.0, 0, 1, 0),
      sp(1300, 450, 2, 170, 1.0, 0, -1, 1),
    ],
    pads: [
      { x: 800, y: 80, link: [0] },
      { x: 800, y: 450, link: [1] },
      { x: 800, y: 820, link: [2] },
      { x: 420, y: 160, link: [0, 3] },
      { x: 1180, y: 740, link: [2, 4] },
      { x: 420, y: 740, link: [2, 3] },
      { x: 1180, y: 160, link: [0, 4] },
      { x: 560, y: 450, link: [1, 3] },
    ],
    spawns: [
      [[110, 330], [110, 450], [110, 570], [200, 450]],
      [[1490, 330], [1490, 450], [1490, 570], [1400, 450]],
    ],
    pickups: [[800, 220], [800, 680], [1040, 450], [560, 160]],
  },
);

MAPS.push(
  {
    id: 'wrap',
    name: 'Wraparound',
    blurb: 'Leave one edge and arrive on the other. Use the portals to dodge, ambush and steal nodes.',
    wrap: true,
    theme: { floor: '#0b1a14', accent: '#7dff9a', accent2: '#ff9a4f', world: 'space' },
    walls: [],
    emitters: [
      sp(800, 450, 4, 330, 0.7, 0, 1, 2),
      sw(800, 450, 0, 330, 0, 520, 0.6, 0, 2),
      sp(380, 450, 2, 230, 1.0, 0, -1, 0),
      sp(1220, 450, 2, 230, 1.0, 0, 1, 1),
    ],
    pads: [
      { x: 800, y: 120, link: [0, 1] },
      { x: 800, y: 780, link: [0, 1] },
      { x: 120, y: 200, link: [2] },
      { x: 120, y: 700, link: [2] },
      { x: 1480, y: 200, link: [3] },
      { x: 1480, y: 700, link: [3] },
      { x: 560, y: 450, link: [1, 2] },
      { x: 1040, y: 450, link: [1, 3] },
    ],
    spawns: [
      [[130, 330], [130, 450], [130, 570], [210, 450]],
      [[1470, 330], [1470, 450], [1470, 570], [1390, 450]],
    ],
    pickups: [[800, 300], [800, 600], [420, 450], [1180, 450]],
  },
  {
    id: 'ricochet',
    name: 'Ricochet',
    blurb: 'Two beams swoop in figure-eights across the whole floor while side spinners pin you in.',
    theme: { floor: '#140a22', accent: '#d27aff', accent2: '#ffd24f', world: 'castle' },
    walls: [],
    emitters: [
      lissa(800, 450, 430, 170, 0.7, 0, 0, 1.4, 150, 2),
      lissa(800, 450, 430, 170, 0.7, Math.PI, 0.8, -1.4, 150, 2),
      sp(800, 450, 2, 110, 1.8, 0, 1, 2),
      sp(300, 450, 2, 210, 1.0, 0, 1, 0),
      sp(1300, 450, 2, 210, 1.0, 0, -1, 1),
    ],
    pads: [
      { x: 800, y: 110, link: [0, 1] },
      { x: 800, y: 790, link: [0, 1] },
      { x: 300, y: 230, link: [3] },
      { x: 300, y: 670, link: [3] },
      { x: 1300, y: 230, link: [4] },
      { x: 1300, y: 670, link: [4] },
      { x: 560, y: 450, link: [0, 3] },
      { x: 1040, y: 450, link: [1, 4] },
    ],
    spawns: [
      [[110, 330], [110, 450], [110, 570], [200, 450]],
      [[1490, 330], [1490, 450], [1490, 570], [1400, 450]],
    ],
    pickups: [[800, 300], [800, 600], [560, 330], [1040, 570]],
  },
  {
    id: 'warzone',
    name: 'Warzone',
    blurb: 'Corner turrets telegraph and fire in bursts, and more join in as the round goes on.',
    theme: { floor: '#1a1408', accent: '#ff9a3d', accent2: '#4fe0ff', world: 'castle' },
    walls: [{ t: 'r', x: 800, y: 450, w: 70, h: 70 }],
    emitters: [
      sp(800, 450, 3, 300, 0.8, 0, 1, 2),
      burst(160, 140, 640, 3.4, 0, 0.1, 0.62, 2),
      late(burst(1440, 760, 640, 3.4, 0.5, Math.PI + 0.1, 0.62, 2), 12),
      late(burst(160, 760, 640, 3.4, 0.25, -0.1, -0.62, 2), 24),
      late(burst(1440, 140, 640, 3.4, 0.75, Math.PI - 0.1, -0.62, 2), 36),
    ],
    pads: [
      { x: 330, y: 170, link: [1] },
      { x: 1270, y: 730, link: [2] },
      { x: 330, y: 730, link: [3] },
      { x: 1270, y: 170, link: [4] },
      { x: 800, y: 130, link: [0, 1, 4] },
      { x: 800, y: 770, link: [0, 2, 3] },
      { x: 520, y: 450, link: [0, 1, 3] },
      { x: 1080, y: 450, link: [0, 2, 4] },
    ],
    spawns: [
      [[110, 330], [110, 450], [110, 570], [200, 450]],
      [[1490, 330], [1490, 450], [1490, 570], [1400, 450]],
    ],
    pickups: [[800, 290], [800, 610], [640, 450], [960, 450]],
  },
);
// Spinners on Warzone's hub breathe in and out.
MAPS.find((m) => m.id === 'warzone').emitters[0].breath = 0.5;

// ---------- Layout pack 2: new floor plans and one new effect (ice) ----------
const SPAWNS = [
  [[110, 330], [110, 450], [110, 570], [200, 450]],
  [[1490, 330], [1490, 450], [1490, 570], [1400, 450]],
];
MAPS.push(
  {
    id: 'rink',
    name: 'Ice Rink',
    blurb: 'Everything slides. Plan your turns early: you glide into corners and cannot stop on a dime.',
    theme: { floor: '#0a1a2e', accent: '#7fd8ff', accent2: '#ff8a5a', world: 'castle' },
    slip: { accel: 0.3, decel: 0.14 },
    walls: [{ t: 'c', x: 800, y: 450, r: 62 }, { t: 'r', x: 560, y: 230, w: 120, h: 24 }, { t: 'r', x: 1040, y: 670, w: 120, h: 24 }, { t: 'r', x: 560, y: 670, w: 120, h: 24 }, { t: 'r', x: 1040, y: 230, w: 120, h: 24 }],
    emitters: [
      lissa(800, 450, 420, 190, 0.7, 0, 0, 1.0, 190, 2),
      sp(330, 450, 2, 240, 0.8, 0, 1, 0),
      sp(1270, 450, 2, 240, 0.8, 0, -1, 1),
    ],
    pads: [
      { x: 800, y: 130, link: [0] }, { x: 800, y: 770, link: [0] },
      { x: 330, y: 190, link: [1] }, { x: 330, y: 710, link: [1] },
      { x: 1270, y: 190, link: [2] }, { x: 1270, y: 710, link: [2] },
      { x: 590, y: 450, link: [0, 1] }, { x: 1010, y: 450, link: [0, 2] },
    ],
    spawns: SPAWNS,
    pickups: [[800, 300], [800, 600], [560, 450], [1040, 450]],
  },
  {
    id: 'bunker',
    name: 'Bunker',
    blurb: 'Walled lanes with one narrow gap in the middle. Side sweepers guard your chambers, turrets cover the ends.',
    theme: { floor: '#12161c', accent: '#9aa8c0', accent2: '#ffb020', world: 'city' },
    walls: [
      { t: 'r', x: 600, y: 300, w: 340, h: 24 }, { t: 'r', x: 1000, y: 300, w: 340, h: 24 },
      { t: 'r', x: 600, y: 600, w: 340, h: 24 }, { t: 'r', x: 1000, y: 600, w: 340, h: 24 },
    ],
    emitters: [
      sp(800, 450, 4, 200, 0.7, 0, 1, 2),
      sw(380, 450, 0, 250, 0, 150, 0.9, 0, 0),
      sw(1220, 450, 0, 250, 0, 150, 0.9, Math.PI, 1),
      burst(800, 60, 520, 3.2, 0, Math.PI / 2 - 0.5, 0.5, 2),
      burst(800, 840, 520, 3.2, 0.5, -Math.PI / 2 + 0.5, -0.5, 2),
    ],
    pads: [
      { x: 560, y: 450, link: [1, 0] }, { x: 1040, y: 450, link: [2, 0] },
      { x: 380, y: 160, link: [1] }, { x: 380, y: 740, link: [1] },
      { x: 1220, y: 160, link: [2] }, { x: 1220, y: 740, link: [2] },
      { x: 800, y: 160, link: [3] }, { x: 800, y: 740, link: [4] },
    ],
    spawns: SPAWNS,
    pickups: [[800, 230], [800, 670], [640, 450], [960, 450]],
  },
  {
    id: 'lattice',
    name: 'Lattice',
    blurb: 'Pillars to hide behind, figure-eight beams on each side and a satellite beam circling the middle.',
    theme: { floor: '#0f1020', accent: '#7a8cff', accent2: '#ffd24a', world: 'space' },
    walls: [
      { t: 'c', x: 800, y: 450, r: 40 }, { t: 'c', x: 560, y: 300, r: 30 }, { t: 'c', x: 1040, y: 300, r: 30 },
      { t: 'c', x: 560, y: 600, r: 30 }, { t: 'c', x: 1040, y: 600, r: 30 },
    ],
    emitters: [
      orb(800, 450, 230, 0.6, 0, 0, 1.5, 120, 2),
      lissa(480, 450, 200, 300, 0.8, 0, 0, 1.2, 150, 0),
      lissa(1120, 450, 200, 300, 0.8, Math.PI, 0, -1.2, 150, 1),
    ],
    pads: [
      { x: 800, y: 120, link: [0] }, { x: 800, y: 780, link: [0] },
      { x: 480, y: 150, link: [1] }, { x: 480, y: 750, link: [1] },
      { x: 1120, y: 150, link: [2] }, { x: 1120, y: 750, link: [2] },
      { x: 300, y: 450, link: [1, 0] }, { x: 1300, y: 450, link: [2, 0] },
    ],
    spawns: SPAWNS,
    pickups: [[800, 280], [800, 620], [660, 450], [940, 450]],
  },
);

// ---------- Disc Arena fields (no lasers) ----------
// Orientation: UP/DOWN. x is the short axis (map.w), y the long axis (map.h). Screen up = smaller y.
// Team 0 (cyan) is at the BOTTOM: it defends the bottom goal (y = h - goalLine) and attacks the top goal (y = goalLine). Team 1 is the mirror.
// Everything solid is in map.solids as capsules { t:'k', x1,y1,x2,y2, r, kind, e }: a thick line segment (x1,y1 == x2,y2 is a round pillar).
//   kind: 'wall' (outer boundary), 'bumper' (obstacle), 'cage' (goal cage back and sides), 'post' (goal post). e = bounce restitution (energy kept).
// map.outline = the closed playable outline (chamfered, symmetric, not a plain rectangle). map.walls stays empty so laser renderers ignore these maps.
// Goals sit in FRONT of the end wall like an ice hockey net: players and the disc can go behind them.
//   goal line y = goalLine (top) / h - goalLine (bottom), mouth width goalW centered on x = w/2, cage depth goalDepth behind the line.
const DW = 1800, DH = 3400, GOAL_LINE = 300, GOAL_W = 320, GOAL_DEPTH = 130, WALL_R = 14, WALL_E = 0.7;
const cap = (x1, y1, x2, y2, r, kind = 'bumper', e = WALL_E) => ({ t: 'k', x1, y1, x2, y2, r, kind, e });
const mirror4 = (list) => {
  const out = [];
  for (const s of list) for (const [mx, my] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const X = (x) => (mx ? DW - x : x), Y = (y) => (my ? DH - y : y);
    out.push(cap(X(s.x1), Y(s.y1), X(s.x2), Y(s.y2), s.r, s.kind, s.e));
  }
  const seen = new Set(), uniq = [];
  for (const s of out) { const k = [s.x1, s.y1, s.x2, s.y2].map(Math.round).join(','); const k2 = [s.x2, s.y2, s.x1, s.y1].map(Math.round).join(','); if (seen.has(k) || seen.has(k2)) continue; seen.add(k); uniq.push(s); }
  return uniq;
};
const discField = (cut) => {
  const outline = [[cut, 0], [DW - cut, 0], [DW, cut], [DW, DH - cut], [DW - cut, DH], [cut, DH], [0, DH - cut], [0, cut]];
  const solids = [];
  for (let i = 0; i < outline.length; i++) { const a = outline[i], b = outline[(i + 1) % outline.length]; solids.push(cap(a[0], a[1], b[0], b[1], WALL_R, 'wall', WALL_E)); }
  const cx = DW / 2, hw = GOAL_W / 2;
  for (const top of [true, false]) {
    const line = top ? GOAL_LINE : DH - GOAL_LINE, back = top ? GOAL_LINE - GOAL_DEPTH : DH - GOAL_LINE + GOAL_DEPTH;
    solids.push(cap(cx - hw, back, cx + hw, back, 10, 'cage', 0.4));
    solids.push(cap(cx - hw, line, cx - hw, back, 10, 'cage', 0.5));
    solids.push(cap(cx + hw, line, cx + hw, back, 10, 'cage', 0.5));
    solids.push(cap(cx - hw, line, cx + hw, line, 8, 'gate', 0));
    const by = top ? GOAL_LINE + 340 : DH - GOAL_LINE - 340; // goal barrier: blocks the disc, players pass through it
    solids.push(cap(cx - 150, by, cx + 150, by, 9, 'barrier', 0.6));
    solids.push(cap(cx - hw, line, cx - hw, line, 13, 'post', 0.8));
    solids.push(cap(cx + hw, line, cx + hw, line, 13, 'post', 0.8));
  }
  return { outline, solids };
};
const discSpawns = () => {
  const cx = DW / 2;
  const t0 = [[cx, DH - 560], [cx - 270, DH - 760], [cx + 270, DH - 760], [cx, DH - 940]];
  return [t0, t0.map(([x, y]) => [DW - x, DH - y])];
};
const discBase = { kind: 'disc', w: DW, h: DH, goalW: GOAL_W, goalLine: GOAL_LINE, goalDepth: GOAL_DEPTH, goalH: GOAL_W, bubble: 900, walls: [], emitters: [], pads: [], pickups: [], spawns: discSpawns() };
{
  const f1 = discField(430);
  const CX = DW / 2, CY = DH / 2;
  MAPS.push({
    ...discBase, id: 'disc1', name: 'Echo Hall',
    blurb: 'A wide centre corridor with a tunnel down each side. Spread into the wings to open sightlines.',
    theme: { floor: '#0a1830', accent: '#4fd8ff', accent2: '#ff4fa8', world: 'city' },
    outline: f1.outline,
    solids: [
      ...f1.solids,
      // wing tunnel walls: long rails with a window in the middle, so the wings are lanes you must spread into
      ...mirror4([cap(CX - 360, 1000, CX - 360, 1480, 20), cap(CX - 360, 1000, CX - 270, 920, 20)]),
      // islands near the goals (cover and ricochet points) and a pair beside the faceoff spot
      ...mirror4([cap(CX - 330, 820, CX - 330, 820, 46), cap(CX - 120, CY - 420, CX - 120, CY - 420, 38)]),
    ],
  });  const f2 = discField(300);
  MAPS.push({
    ...discBase, id: 'disc2', name: 'Pinball',
    blurb: 'Bouncy bumpers fill the middle. Bank your shots and stay alert for rebounds.',
    theme: { floor: '#160a28', accent: '#b684ff', accent2: '#ffcf4f', world: 'space' },
    outline: f2.outline,
    solids: [
      ...f2.solids,
      ...mirror4([cap(DW / 2, DH / 2 - 330, DW / 2, DH / 2 - 330, 78, 'bumper', 1.0), cap(DW / 2 - 440, DH / 2 - 120, DW / 2 - 440, DH / 2 - 120, 54, 'bumper', 1.0), cap(DW / 2 - 330, 1010, DW / 2 - 330, 1010, 46, 'bumper', 1.0), cap(450, 700, 450, 700, 40, 'bumper', 1.0)]),
    ],
  });
  const f3 = discField(360), CX3 = DW / 2, CY3 = DH / 2;
  MAPS.push({
    ...discBase, id: 'disc3', name: 'Keep Yard',
    blurb: 'Gatehouse walls guard each goal and towers hold the middle. Pass through the gates or go wide.',
    theme: { floor: '#3a3220', accent: '#ffd36b', accent2: '#6bb8ff', world: 'castle' },
    outline: f3.outline,
    solids: [
      ...f3.solids,
      // gatehouse: a short wall each side of the goal lane, so the shot has to come through the gap
      ...mirror4([cap(CX3 - 150, 720, CX3 - 420, 720, 20), cap(CX3 - 420, 720, CX3 - 420, 900, 20)]),
      // towers: one big pair on the diagonal of the faceoff, small crates near the wings
      ...mirror4([cap(CX3 - 380, CY3 - 140, CX3 - 380, CY3 - 140, 62, 'bumper', 0.9), cap(CX3 - 620, 1250, CX3 - 620, 1250, 40, 'bumper', 0.85), cap(CX3 - 200, CY3 - 560, CX3 - 200, CY3 - 560, 34, 'bumper', 0.85)]),
    ],
  });
  const f4 = discField(300), CX4 = DW / 2, CY4 = DH / 2;
  MAPS.push({
    ...discBase, id: 'disc4', name: 'Meadow Run',
    blurb: 'Open grass with boulders to bank off. Boulders flank the faceoff: choose a side.',
    theme: { floor: '#1d3a1a', accent: '#9be36a', accent2: '#ffe06b', world: 'forest' },
    outline: f4.outline,
    solids: [
      ...f4.solids,
      ...mirror4([cap(CX4 - 360, CY4 - 380, CX4 - 360, CY4 - 380, 48, 'bumper', 0.9), cap(CX4 - 560, 1000, CX4 - 560, 1000, 38, 'bumper', 0.9), cap(CX4 - 180, 880, CX4 - 180, 880, 34, 'bumper', 0.9), cap(CX4 - 640, CY4 - 120, CX4 - 640, CY4 - 120, 30, 'bumper', 0.9), cap(CX4 - 230, CY4, CX4 - 230, CY4, 58, 'bumper', 0.9)]),
    ],
  });
}
export const mapById = (id) => MAPS.find((m) => m.id === id) || MAPS[0];
