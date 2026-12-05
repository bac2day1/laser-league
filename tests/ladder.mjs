import { TIERS } from '../shared/bots.js';
import { duel } from './experiment.mjs';
console.log('Regular vs Rookie', duel(TIERS[1], TIERS[0]));
console.log('Pro vs Regular   ', duel(TIERS[2], TIERS[1]));
console.log('Legend vs Pro    ', duel(TIERS[3], TIERS[2]));
