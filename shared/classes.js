// Player classes. Every player has the universal dash (btn bit 0). The class ability is btn bit 1 (key E / Shift / gamepad X).
// The ability is resolved on the server inside the sim (see Game.useAbility). `cd` is the cooldown in seconds.
export const CLASSES = [
  { id: 0, key: 'runner', name: 'Runner', ability: null, cd: 0, color: '#9fb4e0', blurb: 'Balanced all-rounder with the fastest dash.', desc: 'No special ability. Dash cooldown is shorter.' },
  { id: 1, key: 'smash', name: 'Smash', ability: 'Bash', cd: 10, color: '#ff7a3d', blurb: 'Shield-charge that sends enemies flying.', desc: 'Charge forward and shove enemies away, ideally into a laser.' },
  { id: 2, key: 'ghost', name: 'Ghost', ability: 'Phase', cd: 7, color: '#b9a8ff', blurb: 'Slip through lasers.', desc: 'Become immune to lasers for 1.7 seconds. The closing walls still hurt.' },
  { id: 3, key: 'shock', name: 'Shock', ability: 'Pulse', cd: 14, color: '#ffe14a', blurb: 'Radial stun blast.', desc: 'Stun every nearby enemy for 1 second (14 second cooldown).' },
  { id: 4, key: 'snipe', name: 'Snipe', ability: 'Warp', cd: 5, color: '#5ee7ff', blurb: 'Teleport back to a beacon.', desc: 'Press once to drop a beacon, press again within 6 seconds to teleport to it. You arrive briefly shielded.' },
  { id: 5, key: 'thief', name: 'Thief', ability: 'Hack', cd: 28, color: '#7dff9a', blurb: 'Steal lasers from a distance.', desc: 'Instantly recolor the lasers of the nearest emitter to your team.' },
  { id: 6, key: 'blade', name: 'Blade', ability: 'Slash', cd: 4, color: '#ff4f6d', blurb: 'Dash-slash that stuns.', desc: 'A fast slash that shatters shields and stuns the first enemy it hits for 2 seconds.' },
];
export const classById = (id) => CLASSES[id] || CLASSES[0];

// Class tuning shared by sim, bots and renderer.
export const ABILITY = {
  BASH_RANGE: 90, BASH_PUSH: 520, BASH_STUN: 0.5,
  GHOST_TIME: 1.7,
  SHOCK_RADIUS: 90, SHOCK_STUN: 0.85,
  WARP_WINDOW: 6, WARP_PLACE_CD: 0.6,
  HACK_RANGE: 300,
  SLASH_DASH: 0.3, SLASH_SPEED: 1050, SLASH_STUN: 1.5,
};
