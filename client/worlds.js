// Visual themes for the Disc Arena: which KayKit props dress a map (collision stays in shared/maps.js). A map opts in with theme.world = '<key>'.
// Units: `s` = world units per kit unit (1 kit unit is about 1 metre of the prop pack; heroes stand ~6.8 world units tall).
//   wall   modules laid end to end just OUTSIDE the playfield outline, thick blocks the camera sees from above
//   rail   modules laid along long capsule obstacles; pillar: one prop fitted to each round obstacle (big / small by radius)
//   ring   scenery bands outside the walls: near (small), mid, far (big), corner (fills the chamfered corners)
export const WORLDS = {
  city: {
    name: 'Park Plaza', glb: 'city', ground: 0x86b96a,
    env: { sky: 0x7fc2ff, sky2: 0xe2f3ff, fog: 0xd6ecff, fogD: 0.00032, hemi: [0xe3f1ff, 0x8d9a80, 1.15], key: [0xfff1d8, 2.3, [-60, 120, 70]], expo: 1.0 },
    floor: { a: '#d6dce2', b: '#cbd2d9', pattern: 'tiles', line: '#ffffff' },
    wall: { prop: 'park_wall_straight', s: 5.5, hy: 2.4 },
    pillar: { big: ['watertower', 'box_B'], small: ['box_A', 'firehydrant', 'box_B'], fit: 1.0 },
    rail: { props: ['car_taxi', 'car_police', 'car_sedan', 'car_hatchback'], fit: 1.0, long: 'z' },
    ring: [
      { band: 'near', d: 3, gap: 1.7, sides: 'all', names: ['streetlight', 'tree_A', 'tree_C', 'tree_D', 'bush_A', 'bush_B', 'bench', 'tree_E'], s: [7, 11] },
      { band: 'mid', d: 22, gap: 1.35, sideGap: 2.6, sides: 'all', names: ['building_A', 'building_B', 'building_C', 'building_D', 'building_E', 'building_F', 'building_G', 'building_H'], s: [11, 14], face: true },
      { band: 'far', d: 62, gap: 1.3, sides: 'ends', names: ['building_D', 'building_H', 'building_G', 'building_C', 'watertower'], s: [16, 22], face: true },
    ],
    corner: ['tree_A', 'building_A', 'watertower', 'tree_D'],
  },
  space: {
    name: 'Moon Base', glb: 'space', ground: 0xc98a5a,
    env: { sky: 0x0b1230, sky2: 0x7a5470, stars: true, fog: 0x2a3566, fogD: 0.00032, hemi: [0xbfd0ff, 0x8a5a44, 1.05], key: [0xfff6e8, 2.4, [-70, 110, 60]], expo: 1.0 },
    floor: { a: '#8f9db0', b: '#8594a8', pattern: 'plates', line: '#ffffff' },
    wall: { prop: 'terrain_low', s: 7 },
    pillar: { big: ['eco_module', 'water_storage', 'lander_A'], small: ['rock_B', 'cargo_B', 'cargo_A', 'containers_B'], fit: 1.0 },
    rail: { props: ['cargo_A', 'cargo_B', 'cargo_A', 'containers_C'], fit: 1.0 },
    ring: [
      { band: 'near', d: 3, gap: 1.7, sides: 'all', names: ['rock_B', 'rocks_A', 'rocks_B', 'solarpanel', 'cargo_A_stacked', 'windturbine_low'], s: [6, 10] },
      { band: 'mid', d: 24, sides: 'all', names: ['basemodule_A', 'basemodule_B', 'basemodule_C', 'basemodule_D', 'landingpad_large', 'structure_tall', 'windturbine_tall', 'lander_B', 'dropship'], s: [9, 12], face: true },
      { band: 'far', d: 64, gap: 1.3, sides: 'ends', names: ['terrain_tall', 'basemodule_E', 'drill_structure', 'dome', 'terrain_slope'], s: [14, 20], face: true },
    ],
    corner: ['terrain_tall', 'windturbine_tall', 'rocks_B', 'basemodule_E'],
  },
  castle: {
    name: 'Keep Yard', glb: 'castle', ground: 0x7dbb5a,
    env: { sky: 0x86c6ff, sky2: 0xe6f4ff, fog: 0xd2e9ff, fogD: 0.00032, hemi: [0xe8f3ff, 0x8a9a6a, 1.15], key: [0xfff0d2, 2.3, [-60, 120, 70]], expo: 1.0 },
    floor: { a: '#e3d9bd', b: '#d8cdae', pattern: 'tiles', line: '#ffffff' },
    wall: { prop: 'wall_straight', s: 7.5 },
    pillar: { big: ['building_tower_A_blue', 'building_tower_A_red'], small: ['crate_A_big', 'barrel', 'crate_B_big', 'haybale'], fit: 1.0, byHalf: true },
    rail: { props: ['wall_straight'], fit: 1.0, hy: 1.7 },
    ring: [
      { band: 'near', d: 3, gap: 1.7, sides: 'all', names: ['tree_single_A', 'tree_single_B', 'trees_A_medium', 'trees_B_large', 'rock_single_C', 'haybale', 'cart', 'tent'], s: [8, 13] },
      { band: 'mid', d: 22, gap: 1.35, sideGap: 2.6, sides: 'all', names: ['building_home_A_blue', 'building_home_A_red', 'building_church_blue', 'building_market_red', 'building_well_blue', 'building_watchtower_red', 'building_windmill_blue', 'building_tower_A_red'], s: [11, 14], face: true },
      { band: 'far', d: 62, gap: 1.3, sides: 'ends', names: ['hills_A_trees', 'hills_B_trees', 'mountain_A_grass_trees', 'trees_A_large'], s: [18, 26], face: true },
    ],
    corner: ['hills_A_trees', 'trees_B_large', 'mountain_A_grass_trees', 'building_well_blue'],
    ends: { 0: ['building_castle_blue'], 1: ['building_castle_red'] }, // a team castle behind each end wall (team 0 defends the bottom)
  },
  forest: {
    name: 'Meadow Run', glb: 'forest', ground: 0x5e9f4a,
    env: { sky: 0x7cc4ff, sky2: 0xe4f4ff, fog: 0xcfe8f8, fogD: 0.00032, hemi: [0xe6f4ff, 0x6a8a50, 1.15], key: [0xfff2d6, 2.3, [-60, 120, 70]], expo: 1.0 },
    floor: { a: '#9ed36a', b: '#92c960', pattern: 'stripes', line: '#ffffff' },
    wall: { prop: 'Rock_2_E_Color1', s: 5.5, jitter: true },
    pillar: { big: ['Rock_2_D_Color1', 'Rock_2_C_Color1', 'Rock_3_E_Color1'], small: ['Rock_1_D_Color1', 'Rock_1_E_Color1', 'Rock_3_B_Color1', 'Rock_3_F_Color1'], fit: 1.0 },
    rail: { props: ['Rock_1_D_Color1', 'Rock_1_E_Color1', 'Rock_1_F_Color1'], fit: 1.0, hy: 1.3 },
    ring: [
      { band: 'near', d: 3, gap: 1.7, sides: 'all', names: ['Bush_2_C_Color1', 'Bush_1_C_Color1', 'Bush_1_D_Color1', 'Tree_3_A_Color1', 'Tree_1_A_Color1', 'Tree_3_B_Color1'], s: [3, 5] },
      { band: 'mid', d: 22, gap: 1.35, sideGap: 2.6, sides: 'all', names: ['Tree_2_C_Color1', 'Tree_2_D_Color1', 'Tree_4_B_Color1', 'Tree_1_C_Color1', 'Tree_2_E_Color1', 'Tree_3_C_Color1'], s: [3.2, 4.4] },
      { band: 'far', d: 60, gap: 1.3, sides: 'ends', names: ['Hill_8x8x4_Color1', 'Hill_12x6x4_Color1', 'Hill_8x4x4_Color1', 'Tree_4_C_Color1'], s: [3.5, 5] },
    ],
    corner: ['Tree_2_E_Color1', 'Rock_2_F_Color1', 'Tree_1_C_Color1', 'Hill_4x4x2_Color1'],
  },
};

// Goal furniture is shared by every theme (KayKit Platformer pack, team-coloured).
export const GOAL = { glb: 'goal', arch: ['arch_wide_blue', 'arch_wide_red'], back: ['barrier_4x1x2_blue', 'barrier_4x1x2_red'], flag: ['flag_B_blue', 'flag_B_red'], cone: 'cone' };
