// Keep IDs within the existing lobby and profile wire format. Append new
// choices rather than reordering them: saved designs use these indices.
export const skinTones = ['#fff8ee', '#ffdfbd', '#edbb96', '#cf9679', '#ac765e', '#865540'];
export const hairColors = ['#1e1820', '#4b2d24', '#ab5835', '#eab46f', '#f5f2ed', '#6a5cfa', '#d32674'];
export const accents = ['#fffaf0', '#ffc53a', '#9eff61', '#ee509c', '#a696ff', '#1c2742'];
export const cuts = ['Parted', 'Crop', 'Shaved', 'Buns'];
export const prints = ['signal', 'flight', 'vector', 'orbit'];
export const patterns = ['slipstream', 'relay', 'apogee'];
export const initialLook = 'vyro-0001100107';
const format = /^vyro-([01])([0-3])([01])([0-5])([0-6])([0-3])([0-2])([0-5])([0-9]{2})([1-4])?$/;

export function encodeLook(p) {
  return `vyro-${p.body}${p.cut}${p.beard}${p.tone}${p.hair}${p.print}${p.pattern}${p.accent}${String(p.number).padStart(2, '0')}${p.gear || ''}`;
}

export function decodeLook(id) {
  if (typeof id !== 'string') return null;
  const match = format.exec(id);
  if (!match) return null;
  const [body, cut, beard, tone, hair, print, pattern, accent, number, gear] = match.slice(1).map(v => Number(v || 0));
  if (!number || (body ? cut === 0 || beard : cut === 3)) return null;
  return { body, cut, beard, tone, hair, print, pattern, accent, number, gear };
}

// Existing earned pass tiers unlock a signature athlete instead of an
// obsolete costume. The reward keys stay stable for returning players.
export const stars = [
  ['Frostline', 'pack-holiday', '13004320091'],
  ['Reverb', 'pack-skeletons', '02150205132'],
  ['Blitz', 'alt-1', '0103211242'],
  ['Jet', 'pack-ll', '1302000114'],
  ['Howl', 'skin-wolf', '00144005713'],
  ['Skylark', 'skin-flight', '11013120881'],
  ['Neon', 'skin-creepy', '02025203442'],
  ['Nova', 'alt-2', '1304630418'],
  ['Titan', 'pack-monster', '01153212803'],
  ['Static', 'skin-4gtn', '11004001662'],
  ['Phase', 'pack-phantom', '02035304311'],
  ['Zenith', 'alt-3', '13014321994'],
].map(([name, reward, code]) => ({ name, reward, id: `star-${name.toLowerCase()}`, look: `vyro-${code}` }));

export function athleteInfo(id) {
  const star = stars.find(s => s.id === id);
  const look = decodeLook(star?.look ?? id);
  if (!look) return null;
  return { id, name: star?.name || `My athlete #${look.number}`, look, reward: star?.reward, skins: 1 };
}
