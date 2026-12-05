// Cosmetic looks. A look is ONE number `skin` = heroIndex * 2 + kit: the KayKit hero (POOL) and which of its two outfits ("Home" 0 / "Alt" 1).
// Looks never change gameplay. The team colour is painted onto the hero's own costume tiles at runtime (client/kaykit3d.js), so teams read at a glance.
import { HEROES } from './kkroster.js';

export const POOL = HEROES.filter((h) => h.cover >= 0.25); // heroes whose costume carries enough recolourable colour to read as a team
export const LOOKS = POOL.length * 2;
export const heroOfSkin = (skin) => POOL[(((skin | 0) >> 1) % POOL.length + POOL.length) % POOL.length];
export const kitOfSkin = (skin) => (skin | 0) & 1;
export const lookName = (skin) => `${heroOfSkin(skin).name}${kitOfSkin(skin) ? ' (Alt kit)' : ''}`;
export const sanitizeLook = (o = {}) => ({ skin: Math.max(0, Math.min(LOOKS - 1, Number.isFinite(+o.skin) ? Math.round(+o.skin) : 0)) });
export const randomLook = () => ({ skin: Math.floor(Math.random() * LOOKS) });
