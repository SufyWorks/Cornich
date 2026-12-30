// Money, owned cars and their looks, plus the two places in the city where you spend it:
// a showroom in Saifi (buy cars) and a body shop in Mar Mikhael (paint, wheels, tint, repairs).
import * as THREE from 'three';
import { SPECS } from './vehicle.js';
import { surfaceH } from './data.js';

const KEY = 'beirut-drive-profile';
export const ORDER = ['hatch', 'sedan', 'suv', 'hyper'];
export const PAINTS = [
  ['Rosso', 0xa8161d], ['Midnight', 0x1c2633], ['Graphite', 0x3b3d40], ['Pearl', 0xe8e6e0], ['Silver', 0xa7abae], ['Cedar green', 0x2f5a3c],
  ['Sand', 0xc9b48c], ['Mustard', 0xd9a52b], ['Sky', 0x5e93b8], ['Copper', 0x9a5a34], ['Olive', 0x3d4a3a], ['Black', 0x0f1012],
];
export const RIMS = [['Silver', 0xc6cacc], ['Gunmetal', 0x3a3b3d], ['Black', 0x151516], ['Bronze', 0x8a6a3a], ['Gold', 0xb8952e]];
export const TINTS = [['Clear', .45], ['Light', .62], ['Dark', .8], ['Limo', .93]];
export const COST = { paint: 1200, rims: 900, tint: 350 };

export function loadProfile() {
  let p = null; try { p = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  if (!p || !Array.isArray(p.owned) || !p.owned.length) p = { cash: 15000, owned: [{ key: 'hatch' }], km: 0 };   // start small: events, jobs, traps and tokens pay for the rest
  p.owned = p.owned.filter(o => ORDER.includes(o.key)); if (!p.owned.length) p.owned = [{ key: 'hatch' }];
  if (!ORDER.includes(p.drive)) p.drive = p.owned[0].key;
  return p;
}
export function saveProfile(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {} }

export const money = n => '$' + Math.round(n).toLocaleString('en-US');
export const hp = S => Math.round(S.torque * S.peak / 9549 * 1.341 * .93);
export function repairCost(car) { return car.damage < .01 ? 0 : Math.max(150, Math.round(car.damage * (car.spec.price || 30000) * .035 / 10) * 10); }

// paint, wheels and windows on a built car model
export function applyLook(model, look = {}) {
  if (look.paint !== undefined) { model.paint.color.setHex(look.paint); model.paintPlain.color.setHex(look.paint); if (model.gapMats) for (const m of model.gapMats) m.color.setHex(look.paint).multiplyScalar(.22); }
  if (look.rim !== undefined && model.rims) for (const m of model.rims) { m.color.setHex(look.rim); m.metalness = .9; m.roughness = look.rim === 0x151516 ? .45 : .25; }
  if (look.tint !== undefined && model.glass) { model.glass.opacity = look.tint; model.glass.color.setHex(look.tint > .85 ? 0x030405 : 0x080b0e); }
}

// a tall sign and a ring on the ground at each site
