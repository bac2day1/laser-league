// Keep IDs within the existing lobby and profile wire format. Append new
// choices rather than reordering them: saved designs use these indices.
export const skinTones = ['#fff8ee', '#ffdfbd', '#edbb96', '#cf9679', '#ac765e', '#865540'];
export const hairColors = ['#1e1820', '#4b2d24', '#ab5835', '#eab46f', '#f5f2ed', '#6a5cfa', '#d32674'];
export const accents = ['#fffaf0', '#ffc53a', '#9eff61', '#ee509c', '#a696ff', '#1c2742'];
export const cuts = ['Parted', 'Crop', 'Shaved', 'Buns', 'Silk', 'Firehawk', 'High braid', 'Cloud', 'Twin fins', 'Riptide',
  'Sweep locs', 'Silk loops', 'Sunburst', 'Royal braid'];
export const beards = ['Clean', 'Beard', 'Handlebar', 'Van Dyke', 'Forked'];
export const accessories = ['Prism', 'Eclipse', 'Cowl', 'Wing tips', 'Inferno', 'Hi-Fi', 'Orchid', 'Sun drops', 'Diadem'];
export const prints = ['signal', 'flight', 'vector', 'orbit', 'pulse', 'heirloom'];
const standard = ['slipstream', 'relay', 'apogee'];
export const patterns = [standard, standard, standard, standard,
  ['rally', 'decibel', 'voltage'], ['undertow', 'hanami', 'gilt']];
export const initialLook = 'vyro-0001100107';
// Cuts and gear use a single base-36 character. All older IDs stay byte-identical.
const format = /^vyro-([01])([0-9a-d])([0-4])([0-5])([0-6])([0-5])([0-2])([0-5])([0-9]{2})([1-9a-d])?$/;

export function encodeLook(p) {
  return `vyro-${p.body}${p.cut.toString(36)}${p.beard}${p.tone}${p.hair}${p.print}${p.pattern}${p.accent}${String(p.number).padStart(2, '0')}${p.gear ? p.gear.toString(36) : ''}`;
}

export function decodeLook(id) {
  if (typeof id !== 'string') return null;
  const match = format.exec(id);
  if (!match) return null;
  const [body, cut, beard, tone, hair, print, pattern, accent, number, gear] =
    match.slice(1).map((v, i) => parseInt(v || '0', i === 1 || i === 9 ? 36 : 10));
  if (!number || (body ? cut === 0 || beard : cut === 3)) return null;
  return { body, cut, beard, tone, hair, print, pattern, accent, number, gear };
}

// Keep both saved star IDs and earned reward keys across the roster change.
export const stars = [
  // ID, callsign, reward, outfit, signature armor, exclusive hair dye / hide, beast
  ['frostline', 'Sable', 'pack-holiday', '14040320095', 'elf', '#a8fff3'],
  ['reverb', 'Bossa', 'pack-skeletons', '07250201136', 'imp', '#46263c'],
  ['blitz', 'Kicker', 'alt-1', '05032400427', 'orc', '#ff5427'],
  ['jet', 'Kestrel', 'pack-ll', '16020001148', 'elf', '#522757'],
  ['riff', 'Riff', 'bassline', '0a05041455a', 'imp', '#31205b'],
  ['howl', 'Flint', 'skin-wolf', '09344005716', 'imp', '#eae2cb'],
  ['fen', 'Fen', 'moon-wolf', '02000000274', null, '#46547e', 'Moon wolf'],
  ['skylark', 'Koi', 'skin-flight', '18013123885', 'puglin', '#ff5181'],
  ['pip', 'Pip', 'reef-sprite', '12000503361', null, '#ff9ba9', 'Reef axolotl'],
  ['neon', 'Rook', 'skin-creepy', '02425201449', 'orc', '#632838'],
  ['nova', 'Solana', 'alt-2', '1c04640118c', 'elf', '#ec5c22'],
  ['titan', 'Brass', 'pack-monster', '06153212807', 'puglin', '#171329'],
  ['raze', 'Raze', 'sun-falcon', '12010111171', null, '#b3573c', 'Sun falcon'],
  ['mira', 'Mira', 'petal-storm', '1b02051308b', 'elf', '#392655'],
  ['static', 'Vega', 'skin-4gtn', '15004424669', 'imp', '#ad95ff'],
  ['briar', 'Briar', 'crowned-stag', '12000222323', null, '#976551', 'Crowned stag'],
  ['phase', 'Sirocco', 'pack-phantom', '01235304317', 'orc', '#38627d'],
  ['onyx', 'Onyx', 'basalt-ram', '02000421614', null, '#514258', 'Basalt ram'],
  ['zenith', 'Empress', 'alt-3', '1d01452199d', 'puglin', '#fff1cc'],
  ['longwei', 'Longwei', 'jade-dragon', '02000321964', null, '#1f907e', 'Jade dragon'],
].map(([key, name, reward, code, armor, dye, beast]) =>
  ({ name, reward, id: `star-${key}`, look: `vyro-${code}`, armor, dye, beast }));

const rewards = new Map();
for (const star of stars) {
  const { cut, beard, gear, print, pattern } = decodeLook(star.look);
  for (const key of [cut >= 4 && `cut:${cut}`, beard >= 2 && `beard:${beard}`,
    gear >= 5 && `gear:${gear}`, print >= 4 && `pattern:${print}:${pattern}`]) {
    if (key && !rewards.has(key)) rewards.set(key, star.reward);
  }
}
export function partReward(part, index, print) {
  return rewards.get(part === 'pattern' ? `pattern:${print}:${index}` : `${part}:${index}`);
}

export function athleteInfo(id) {
  const star = stars.find(s => s.id === id);
  const look = decodeLook(star?.look ?? id);
  if (!look) return null;
  return { id, name: star?.name || `My athlete #${look.number}`, look, reward: star?.reward, star, skins: 1 };
}
