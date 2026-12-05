// Visual themes for the Disc Arena: which KayKit props dress a map (collision stays in shared/maps.js). A map opts in with theme.world = '<key>'.
// Design: every arena is a diorama (KayKit's own presentation): the pitch sits inside a logical setting on a floating island with a chunky rim.
// The setting is built from RINGS around the pitch, innermost first. Each ring is a row of modular slots (all sizes in world units, 1 kit unit = `s` world units):
//   o        gap from the pitch wall to the ring's inner edge          T       slot size along the ring
//   items    names | { n, s, face, yawOff } | (ctx) => name|object     fill    scale each prop so tiles meet edge to edge (tile = its kit footprint, default 2)
//   s        fixed scale (number or [min, max]) when fill is off      sides   'all' | 'long' | 'end' | 'none' (corners only)
//   corner   name | [4 names: TL, TR, BR, BL]                           face    'in' | 'out' | 'along' | 'rand'      yawOff, flip (random 180 for traffic)
//   every    place one slot in N                                        jitter  random shift in world units          skip(ctx)  leave a gap
//   cross    { name, fracs, yawOff } streets that cross the ring on the long sides
// ctx = { side 0..3 (top, right, bottom, left), long, i, n, x, z, rx, rz }. Team 1 (red) is the top (-z), team 0 (blue) the bottom (+z).
// features(H) places landmarks: [{ n, x, z, s, yaw }].  H = { HX, HZ, rx0, rz0, oMax }.
const red = (ctx) => ctx.z < 0;
const P2 = Math.PI / 2;

export const WORLDS = {
  // A town square: the pitch is the plaza, circled by a ring road with parked cars and street lights, city blocks on the long sides with
  // cross streets, parks behind the goals, and a tree fringe at the edge of town.
  city: {
    name: 'Park Plaza', glb: 'city',
    island: { top: 0x8fc46a, rim: 0x7ab255, soil: 0xa9764a, stone: 0x8b95a1 },
    env: { sky: 0x7fc2ff, sky2: 0xe2f3ff, fog: 0xd6ecff, fogD: 0.00032, hemi: [0xe3f1ff, 0x8d9a80, 1.15], key: [0xfff1d8, 2.3, [-60, 120, 70]], expo: 1.0 },
    floor: { a: '#d6dce2', b: '#cbd2d9', pattern: 'tiles', line: '#ffffff' },
    wall: { prop: 'park_wall_straight', s: 5.5, hy: 2.4 },
    pillar: { big: ['watertower', 'box_B'], small: ['box_A', 'firehydrant', 'box_B'], fit: 1.0 },
    rail: { props: ['car_taxi', 'car_police', 'car_sedan', 'car_hatchback'], fit: 1.0, long: 'z' },
    rings: [
      { o: 0, T: 16, items: ['road_straight'], corner: 'road_corner', fill: true, face: 'along', yawOff: 0, cross: { name: 'road_junction', fracs: [0.33, 0.67], yawOff: 0, sides: 'long' } },
      { o: 2, T: 12, items: ['car_taxi', 'car_police', 'car_sedan', 'car_hatchback', 'car_stationwagon'], s: 8, face: 'along', flip: true, every: 2, jitter: 1.2, corner: null },
      { o: 0.6, T: 8, items: ['streetlight'], s: 11, face: 'in', every: 3, corner: null },
      { o: 16, T: 16, sides: 'long', items: ['building_A', 'building_B', 'building_C', 'building_D', 'building_E', 'building_F', 'building_G', 'building_H'], fill: true, face: 'in', corner: ['building_E', 'building_F', 'building_B', 'building_A'], cross: { name: 'road_straight', fracs: [0.33, 0.67], yawOff: P2, sides: 'long' } },
      { o: 32, T: 16, sides: 'long', items: ['building_D', 'building_H', 'building_G', 'building_C', 'building_E'], fill: true, face: 'in', corner: ['building_H', 'building_D', 'building_G', 'building_C'], cross: { name: 'road_straight', fracs: [0.33, 0.67], yawOff: P2, sides: 'long' } },
      { o: 16, T: 16, sides: 'end', items: ['park_base_decorated_trees', 'park_base_decorated_bushes', 'park_base'], fill: true, face: 'rand', corner: null },
      { o: 32, T: 16, sides: 'end', items: ['building_G', 'building_H', 'building_D', 'building_C', 'building_E'], fill: true, face: 'in', corner: null },
      { o: 48, T: 15, sides: 'all', items: ['tree_A', 'tree_C', 'tree_D', 'tree_E', 'bush_A', 'tree_B'], s: [8, 11], face: 'rand', jitter: 3, corner: ['tree_D', 'tree_A', 'tree_C', 'tree_E'],
        skip: (c) => c.long && (Math.abs(Math.abs(c.z) - 0.34 * c.rz) < 11) },
    ],
    features: (H) => [
      ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => ({ n: 'trafficlight_B', x: sx * (H.rx0 + 3), z: sz * (H.rz0 + 3), s: 9, yaw: Math.atan2(-sx, -sz) })),
      { n: 'watertower', x: -(H.rx0 + 70), z: -H.rz0 * 0.45, s: 16, yaw: 0 }, { n: 'watertower', x: H.rx0 + 70, z: H.rz0 * 0.5, s: 16, yaw: 1 },
    ],
  },

  // The courtyard of a castle: curtain wall with corner towers, a keep behind each goal, a village outside the long walls, then farms and hills.
  castle: {
    name: 'Keep Yard', glb: 'castle',
    island: { top: 0x86c35c, rim: 0x74b04d, soil: 0x9a6b42, stone: 0x8d949c },
    env: { sky: 0x86c6ff, sky2: 0xe6f4ff, fog: 0xd2e9ff, fogD: 0.00032, hemi: [0xe8f3ff, 0x8a9a6a, 1.15], key: [0xfff0d2, 2.3, [-60, 120, 70]], expo: 1.0 },
    floor: { a: '#e3d9bd', b: '#d8cdae', pattern: 'tiles', line: '#ffffff' },
    wall: { prop: 'wall_straight', s: 7.5 },
    pillar: { big: ['building_tower_A_blue', 'building_tower_A_red'], small: ['crate_A_big', 'barrel', 'crate_B_big', 'haybale'], fit: 1.0, byHalf: true },
    rail: { props: ['wall_straight'], fit: 1.0, hy: 1.7 },
    rings: [
      { o: 0, T: 22, sides: 'none', corner: ['building_tower_A_red', 'building_tower_A_red', 'building_tower_A_blue', 'building_tower_A_blue'], s: 9.5, face: 'rand' },
      // the village outside the long walls: red homes in the red half, blue homes in the blue half
      { o: 6, T: 15, sides: 'long', s: 13, face: 'in', corner: null, jitter: 0.8,
        items: (c) => { const t = red(c) ? 'red' : 'blue', pick = ['home_A', 'home_B', 'tavern', 'blacksmith', 'stables', 'workshop'][(c.i * 7 + (c.side === 3 ? 3 : 0)) % 6]; return c.i % 5 === 2 ? { n: `building_market_${t}`, s: 8.5 } : c.i % 7 === 4 ? { n: `building_church_${t}`, s: 11 } : `building_${pick}_${t}`; } },
      { o: 24, T: 14, sides: 'long', items: ['trees_A_medium', 'trees_B_medium', 'haybale', 'trees_A_small', 'cart', 'trees_B_large'], s: [9, 12], face: 'rand', jitter: 2, corner: null },
      // behind the goals: the keep's yard with siege engines and banners
      { o: 4, T: 18, sides: 'end', items: ['catapult', 'cannon', 'weaponrack', 'crate_long_A', 'banner_red_full', 'banner_blue_full'], s: [9, 11], face: 'in', every: 2, corner: null, skip: (c) => Math.abs(c.x) < 32 },
      { o: 52, T: 30, sides: 'all', items: ['hills_A_trees', 'hills_B_trees', 'hills_C_trees', 'mountain_A_grass_trees'], s: [13, 17], face: 'rand', corner: ['hills_A_trees', 'mountain_A_grass_trees', 'hills_B_trees', 'hills_C_trees'] },
    ],
    features: (H) => [
      { n: 'building_castle_red', x: 0, z: -(H.rz0 + 34), s: 15, yaw: 0 }, { n: 'building_castle_blue', x: 0, z: H.rz0 + 34, s: 15, yaw: Math.PI },
      ...[-1, 1].flatMap((sx) => [{ n: 'building_tower_A_red', x: sx * 40, z: -(H.rz0 + 12), s: 8.5, yaw: 0 }, { n: 'building_tower_A_blue', x: sx * 40, z: H.rz0 + 12, s: 8.5, yaw: Math.PI }]),
      { n: 'building_windmill_blue', x: -(H.rx0 + 40), z: H.rz0 * 0.45, s: 12, yaw: 1.4 }, { n: 'building_windmill_red', x: H.rx0 + 40, z: -H.rz0 * 0.45, s: 12, yaw: -1.4 },
      { n: 'building_townhall_blue', x: H.rx0 + 38, z: H.rz0 * 0.2, s: 11, yaw: -P2 },
    ],
  },

  // A clearing in the forest on a hill: bushes at the rim, then small trees, then tall trees; hills close off both goal ends; a campsite on one side.
  forest: {
    name: 'Meadow Run', glb: 'forest',
    island: { top: 0x76c04a, rim: 0x66ad3d, soil: 0x8a5a36, stone: 0x959ca3 },
    env: { sky: 0x7cc4ff, sky2: 0xe4f4ff, fog: 0xcfe8f8, fogD: 0.00032, hemi: [0xe6f4ff, 0x6a8a50, 1.15], key: [0xfff2d6, 2.3, [-60, 120, 70]], expo: 1.0 },
    floor: { a: '#9ed36a', b: '#92c960', pattern: 'stripes', line: '#ffffff' },
    wall: { prop: 'Rock_2_E_Color1', s: 5.5, jitter: true },
    pillar: { big: ['Rock_2_D_Color1', 'Rock_2_C_Color1', 'Rock_3_E_Color1'], small: ['Rock_1_D_Color1', 'Rock_1_E_Color1', 'Rock_3_B_Color1', 'Rock_3_F_Color1'], fit: 1.0 },
    rail: { props: ['Rock_1_D_Color1', 'Rock_1_E_Color1', 'Rock_1_F_Color1'], fit: 1.0, hy: 1.3 },
    rings: [
      { o: 0, T: 8, items: ['Bush_2_C_Color1', 'Bush_1_C_Color1', 'Bush_1_D_Color1', 'Bush_2_B_Color1', 'Bush_3_C_Color1'], s: [3.5, 5], face: 'rand', jitter: 2.5, corner: ['Bush_1_D_Color1', 'Bush_2_C_Color1', 'Bush_1_D_Color1', 'Bush_2_C_Color1'], skip: (c) => c.side === 3 && Math.abs(c.z) < 70 },
      { o: 8, T: 13, items: ['Tree_3_A_Color1', 'Tree_3_B_Color1', 'Tree_1_A_Color1', 'Tree_1_B_Color1', 'Tree_5_A_Color1'], s: [3, 4], face: 'rand', jitter: 3, corner: ['Tree_1_B_Color1', 'Tree_3_B_Color1', 'Tree_1_B_Color1', 'Tree_3_B_Color1'], skip: (c) => c.side === 3 && Math.abs(c.z) < 70 },
      { o: 22, T: 15, sides: 'long', items: ['Tree_2_C_Color1', 'Tree_2_D_Color1', 'Tree_4_B_Color1', 'Tree_1_C_Color1', 'Tree_3_C_Color1', 'Tree_6_C_Color1'], s: [3.2, 4.2], face: 'rand', jitter: 3, corner: ['Tree_2_E_Color1', 'Tree_4_C_Color1', 'Tree_2_E_Color1', 'Tree_4_C_Color1'] },
      { o: 38, T: 18, sides: 'long', items: ['Tree_2_E_Color1', 'Tree_4_C_Color1', 'Tree_1_C_Color1', 'Tree_2_D_Color1'], s: [3.6, 4.8], face: 'rand', jitter: 4, corner: null },
      // hills close off both goal ends
      { o: 18, T: 44, sides: 'end', items: ['Hill_8x4x4_Color1', 'Hill_12x6x4_Color1', 'Hill_4x4x2_Color1'], s: [3.6, 4.4], face: 'rand', corner: null },
      { o: 52, T: 50, sides: 'all', items: ['Hill_12x12x4_Color1', 'Hill_8x8x8_Color1', 'Hill_12x6x4_Color1'], s: [5, 6], face: 'rand', corner: null },
    ],
    features: (H) => [
      // campsite on the left side
      { n: 'tent', x: -(H.rx0 + 22), z: -60, s: 22, yaw: P2 }, { n: 'tent', x: -(H.rx0 + 22), z: 0, s: 22, yaw: P2 }, { n: 'tent', x: -(H.rx0 + 22), z: 60, s: 22, yaw: P2 },
      { n: 'cart', x: -(H.rx0 + 38), z: -28, s: 12, yaw: 0.4 }, { n: 'haybale', x: -(H.rx0 + 16), z: 32, s: 20, yaw: 0.3 }, { n: 'barrel', x: -(H.rx0 + 12), z: -30, s: 18, yaw: 0 },
      { n: 'crate_A_big', x: -(H.rx0 + 12), z: 30, s: 20, yaw: 0.2 }, { n: 'wheelbarrow', x: -(H.rx0 + 40), z: 34, s: 12, yaw: 2 },
    ],
  },

  // A moon base: habitat modules joined by tunnels along the long sides, landing pads behind each goal, solar farm and turbines beyond, rocky rim.
  space: {
    name: 'Moon Base', glb: 'space',
    island: { top: 0xd2915e, rim: 0xc07f4e, soil: 0x9a5f3c, stone: 0x6f7380 },
    env: { sky: 0x0b1230, sky2: 0x7a5470, stars: true, fog: 0x2a3566, fogD: 0.00032, hemi: [0xbfd0ff, 0x8a5a44, 1.05], key: [0xfff6e8, 2.4, [-70, 110, 60]], expo: 1.0 },
    floor: { a: '#8f9db0', b: '#8594a8', pattern: 'plates', line: '#ffffff' },
    wall: { prop: 'terrain_low', s: 7 },
    pillar: { big: ['eco_module', 'water_storage', 'lander_A'], small: ['rock_B', 'cargo_B', 'cargo_A', 'containers_B'], fit: 1.0 },
    rail: { props: ['cargo_A', 'cargo_B', 'cargo_A', 'containers_C'], fit: 1.0 },
    rings: [
      { o: 2, T: 16, sides: 'long', fill: true, tile: 2.2, corner: ['structure_tall', 'structure_tall', 'structure_tall', 'structure_tall'], s: 8, face: 'in',
        items: (c) => (c.i % 2 ? { n: 'tunnel_straight_A', face: 'along', fill: true, tile: 2 } : { n: ['basemodule_A', 'basemodule_B', 'basemodule_C', 'basemodule_D'][(c.i >> 1) % 4], face: 'in' }) },
      { o: 2, T: 18, sides: 'end', items: ['cargodepot_A', 'cargodepot_B', 'cargodepot_C', 'containers_A', 'cargo_A_stacked', 'cargo_B_stacked'], s: [9, 11], face: 'in', every: 2, corner: null, skip: (c) => Math.abs(c.x) < 34 },
      { o: 28, T: 11, sides: 'long', items: ['solarpanel'], s: 9, face: 'in', corner: null, every: 1, skip: (c) => Math.abs(c.z) < 30 },
      { o: 40, T: 26, sides: 'long', items: ['windturbine_tall', 'windturbine_low', 'space_farm_small', 'water_storage'], s: [8, 11], face: 'rand', corner: null },
      { o: 62, T: 24, sides: 'all', items: ['rocks_A', 'rocks_B', 'terrain_tall', 'rock_B', 'drill_structure'], s: [9, 13], face: 'rand', jitter: 3, corner: ['terrain_tall', 'rocks_B', 'terrain_tall', 'rocks_A'] },
    ],
    features: (H) => [
      // a landing pad behind each goal with a ship on it
      { n: 'landingpad_large', x: 0, z: -(H.rz0 + 26), s: 13, yaw: 0 }, { n: 'landingpad_large', x: 0, z: H.rz0 + 26, s: 13, yaw: 0 },
      { n: 'dropship', x: 0, z: -(H.rz0 + 26), s: 9, yaw: 0 }, { n: 'lander_B', x: 0, z: H.rz0 + 26, s: 9, yaw: Math.PI },
      { n: 'spacetruck_large', x: 46, z: H.rz0 + 20, s: 10, yaw: -P2 }, { n: 'spacetruck', x: -46, z: -(H.rz0 + 20), s: 10, yaw: P2 },
      { n: 'dome', x: -(H.rx0 + 90), z: 0, s: 22, yaw: 0 }, { n: 'eco_module', x: H.rx0 + 90, z: 0, s: 14, yaw: 0 },
    ],
  },
};

// Goal furniture is shared by every theme (KayKit Platformer pack, team-coloured).
export const GOAL = { glb: 'goal', arch: ['arch_wide_blue', 'arch_wide_red'], back: ['barrier_4x1x2_blue', 'barrier_4x1x2_red'], flag: ['flag_B_blue', 'flag_B_red'], cone: 'cone' };
export const CLOUDS = ['cloud_big', 'cloud_small'];
