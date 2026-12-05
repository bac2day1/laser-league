// Match modes. cfg.mode is one of these keys.
export const MODES = [
  { key: 'classic', name: 'Classic', desc: 'Pop-up nodes, revives, sudden death after 45 seconds.', revive: true, mutator: 'none', squeezeAt: 45 },
  { key: 'chaos', name: 'Chaos', desc: 'A random rule twist every round: surges, reversals, blackouts and more.', revive: true, mutator: 'random', squeezeAt: 45 },
  { key: 'elim', name: 'Elimination', desc: 'No revives. When you are down you are out. Walls close in sooner.', revive: false, mutator: 'none', squeezeAt: 35 },
  { key: 'disc', name: 'Disc Arena', desc: 'Top-down disc game: grab, aim, charge and throw the disc, pass to teammates, steal and stun. Score in the other goal. No lasers.', revive: false, mutator: 'none', squeezeAt: 9999, disc: true },
  { key: 'league', name: 'Disc League', desc: 'Timed 6:00 match with a 16 second team possession clock. Run out of clock and the other team gets the disc. Tied at the buzzer: next goal wins.', revive: false, mutator: 'none', squeezeAt: 9999, disc: true, league: true },
  { key: 'sudden', name: 'Sudden Death', desc: 'The walls start closing right away. Fast, tense rounds.', revive: true, mutator: 'none', squeezeAt: 8 },
];
export const modeByKey = (k) => MODES.find((m) => m.key === k) || MODES[0];
