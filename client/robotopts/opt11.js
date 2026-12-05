// Option 11 - Tripo Mascot + Detail: the same mascot with a little more detail (few panel lines and rivets, emissive chest badge, trim stripes, knee guards, glowing soles).
import { createOptionRobot } from './common.js';
import { tripoDef } from './opt10.js';

export const meta = {
  id: 'opt11', name: 'Tripo Mascot + Detail',
  pitch: 'The same cute mascot with a restrained detail pass: a glowing chest badge, a few panel lines and rivets, trim stripes on the limbs and glowing soles.',
  refs: 'Your Tripo reference image with a light touch of Overwatch-style detailing',
  tris: 6200, drawCalls: 1,
  strengths: ['Keeps the clean shapes but gives close-ups more to look at', 'Chest badge and soles add a bit of glow for readability', 'Trim stripes make skins and teams feel more designed'],
  risks: ['Slightly busier than the clean version', 'Small details disappear at match distance (no cost, no gain there)'],
};
export function build(o) { return createOptionRobot(o, tripoDef(true)); }
