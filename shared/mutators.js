// Round mutators: random or chosen rule twists. The sim runs them; the renderer and audio react to the ids.
export const MUTATORS = [
  { id: 0, key: 'none', name: 'Standard', desc: '', color: '#ffffff' },
  { id: 1, key: 'surge', name: 'Surge', desc: 'Every 10 seconds all lasers flash neutral and burn everyone for 2 seconds.', color: '#ffe14a' },
  { id: 2, key: 'reverse', name: 'Reverse', desc: 'Lasers reverse direction every 8 seconds.', color: '#b684ff' },
  { id: 3, key: 'rush', name: 'Rush Hour', desc: 'Everything is 25 percent faster, players and lasers.', color: '#ff6a2a' },
  { id: 4, key: 'blackout', name: 'Blackout', desc: 'The arena lights go dark. Only the lasers glow.', color: '#5ee7ff' },
  { id: 5, key: 'mirror', name: 'Color Swap', desc: 'At 20 seconds every team laser swaps color.', color: '#ff3df0' },
  { id: 6, key: 'shields', name: 'Shield Rain', desc: 'Shields drop constantly. Nobody dies to the first hit.', color: '#8ff0ff' },
  { id: 7, key: 'meteors', name: 'Meteor Shower', desc: 'Red strike zones appear and detonate after a moment. Get out of the circle.', color: '#ff5a3a' },
  { id: 8, key: 'wrap', name: 'Wraparound', desc: 'Leave one side of the arena and arrive on the opposite side. Lasers do not wrap.', color: '#7dff9a' },
  { id: 9, key: 'fuse', name: 'Short Fuse', desc: 'Captured lasers burn out after 10 seconds. Keep capturing nodes to keep your lasers alive.', color: '#ffb347' },
];
export const mutatorById = (id) => MUTATORS[id] || MUTATORS[0];
// Bit flags in the snapshot `fx` byte.
export const FX = { SURGE_WARN: 1, SURGE_ON: 2, REVERSED: 4, WRAP: 8, FREEZE: 16, SLOW: 32, DIVIDE: 64, LOCK: 128 };
