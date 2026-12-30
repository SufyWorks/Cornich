// Empty template world: a flat 4 km square of ground at height 0. Same API the cars, walker and effects use,
// so a new map can be dropped in later by filling these functions with real data.
export const W = { ready: false, bld: [], lines: [], circles: new Map() };
export const PLACES = [];
export const DISTRICTS = [];
export const AR = {};
export const SIZE = 4000;

export async function loadData(onProgress) {
  W.XMIN = -SIZE / 2; W.XMAX = SIZE / 2; W.ZMIN = -SIZE / 2; W.ZMAX = SIZE / 2;
  W.ready = true; onProgress && onProgress(1);
}
import { surfacesAt, wallAt } from './roads.js';
import { heightAt, waterAt, landDist } from './terrain.js';
let RD = null; const tmp = [];
export function setRoads(R) { RD = R; W.roadNet = R; }
export const CURB = 0;
export function terrainH(x, z) { return heightAt(x, z); }
// the highest road deck over a point (0 if the point is not under a raised road)
export function deckH(x, z) { if (!RD) return 0; const g = heightAt(x, z); let m = 0; for (const h of surfacesAt(RD, x, z, tmp)) if (h > g + .6 && h > m) m = h; return m; }
// the surface a wheel at height yRef stands on: the highest road at or just above it, else the ground
// stunt ramps: wedges rising along their direction, part of the ground for wheels and walkers
const RAMPS = [];
export function addRamp(cx, cz, fx, fz, len, w, h, y0) { RAMPS.push({ cx, cz, fx, fz, len, w, h, y0, r: Math.hypot(len, w) / 2 + 1 }); }
function rampH(x, z) { let m = -1e9; for (const r of RAMPS) { const dx = x - r.cx, dz = z - r.cz; if (dx * dx + dz * dz > r.r * r.r) continue; const a = dx * r.fx + dz * r.fz, c = dx * r.fz - dz * r.fx;
  if (Math.abs(a) <= r.len / 2 && Math.abs(c) <= r.w / 2) m = Math.max(m, r.y0 + r.h * (a + r.len / 2) / r.len); } return m; }
export function surfaceH(x, z, yRef = 1e9) { let m = heightAt(x, z); if (RAMPS.length) { const rh = rampH(x, z); if (rh <= yRef + .6 && rh > m) m = rh; } if (!RD) return m; for (const h of surfacesAt(RD, x, z, tmp)) if (h <= yRef + .6 && h > m) m = h; return m; }
export function blockCover() { return 0; }
export function paveRaise() { return 0; }
export function groundRelief() { return 0; }
export function seaInd() { return 0; }
export function surfaceNormal(x, z, yRef, out) { return out ? out.set(0, 1, 0) : { x: 0, y: 1, z: 0 }; }
const GR = [0, 12.8, 0], GG = [140, -12.8, 0], GS = [140, -12.8, 255];
// what the tyres are on: road, grass or sand
export function ground(x, z) { if (RD && surfacesAt(RD, x, z, tmp).length) return GR; if (RAMPS.length && rampH(x, z) > -1e8) return GR; return heightAt(x, z) < 2.6 && landDist(x, z) < 160 ? GS : GG; }
export function roadDist() { return 12.8; }
export const isSea = (x, z) => waterAt(x, z) > heightAt(x, z) + .4;
export { waterAt };
export function inBounds(x, z) { return x > W.XMIN + 30 && x < W.XMAX - 30 && z > W.ZMIN + 30 && z < W.ZMAX - 30; }
export function addCircle() {}
// tree trunks and rocks: circles in an 8 m grid, filled in when the vegetation is planted
const TG = new Map(), TC = 8;
export function addSolidCircle(x, z, r, y0, y1) { const k = Math.floor(x / TC) + ',' + Math.floor(z / TC); let l = TG.get(k); if (!l) TG.set(k, l = []); l.push(x, z, r, y0, y1); }
function circleAt(x, z, y, rad) {
  const i0 = Math.floor(x / TC), j0 = Math.floor(z / TC); let best = null;
  for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) { const l = TG.get(i + ',' + j); if (!l) continue;
    for (let k = 0; k < l.length; k += 5) { if (y < l[k + 3] || y > l[k + 4]) continue; const dx = x - l[k], dz = z - l[k + 1], d = Math.hypot(dx, dz), depth = l[k + 2] + rad - d;
      if (depth > 0 && (!best || depth > best.depth)) best = { nx: d ? dx / d : 1, nz: d ? dz / d : 0, depth: Math.min(depth, .3), kind: 'tree' }; } }
  return best;
}
// buildings: oriented boxes in a 32 m grid
const BG = new Map(), BC = 32;
export function addSolidBox(cx, cz, hx, hz, tx, tz, y0, y1) {
  const o = { cx, cz, hx, hz, tx, tz, nx: -tz, nz: tx, y0, y1 }, r = Math.hypot(hx, hz);
  for (let i = Math.floor((cx - r) / BC); i <= Math.floor((cx + r) / BC); i++) for (let j = Math.floor((cz - r) / BC); j <= Math.floor((cz + r) / BC); j++) { const k = i + ',' + j; let l = BG.get(k); if (!l) BG.set(k, l = []); l.push(o); }
}
function boxAt(x, z, y, rad) {
  const l = BG.get(Math.floor(x / BC) + ',' + Math.floor(z / BC)); if (!l) return null; let best = null;
  for (const o of l) { if (y < o.y0 || y > o.y1) continue; const dx = x - o.cx, dz = z - o.cz, lx = dx * o.tx + dz * o.tz, lz = dx * o.nx + dz * o.nz, ex = o.hx + rad - Math.abs(lx), ez = o.hz + rad - Math.abs(lz);
    if (ex <= 0 || ez <= 0) continue;
    const h = ex < ez ? { nx: o.tx * Math.sign(lx), nz: o.tz * Math.sign(lx), depth: Math.min(ex, .3), kind: 'wall' } : { nx: o.nx * Math.sign(lz), nz: o.nz * Math.sign(lz), depth: Math.min(ez, .3), kind: 'wall' };
    if (!best || h.depth > best.depth) best = h; }
  return best;
}
export function solidAt(x, z, y, rad = 0) { return (RD && wallAt(RD, x, z, y, rad)) || circleAt(x, z, y, rad) || boxAt(x, z, y, rad); }
export function placeName() { return { district: 'Corniche', near: null }; }
