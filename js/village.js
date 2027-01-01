// The villages: Marina round its bay, Porto round its harbour, and a hamlet up the old road.
// Houses are generated, but the way the real ones on this coast are put together: plastered or stone walls on a stone
// plinth, framed windows with sills and painted wooden shutters, balconies with iron rails, red tiled hip roofs or flat
// roofs with water tanks, solar heaters and rebar left for the next floor. Every surface uses a scanned Poly Haven
// texture (CC0) tinted per house, so no two houses in a row match. Built in two passes: plan (before the ground mesh,
// so the lots are levelled into the terrain) and build (the meshes, merged by material in 250 m chunks).
import * as THREE from 'three';
import { T, heightAt, landDist } from './terrain.js';
import { roadDist, PLACES2 } from './roads.js';
import { addSolidBox, addSolidCircle } from './data.js';
import { markLot, occupied, CITY_TREES } from './buildings.js';
import { shared } from './env.js';

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
let seed = 20261231; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = a => a[Math.floor(rnd() * a.length)], rr = (a, b) => a + rnd() * (b - a);

// ---------- where the ground is paved: a 2 m mask the terrain shader reads ----------
const MN = 2000, MASK = new Uint8Array(MN * MN);
export function paved(x, z) { const i = Math.floor((x + 2000) / 2), j = Math.floor((z + 2000) / 2); return i >= 0 && j >= 0 && i < MN && j < MN && MASK[j * MN + i] > 110; }
function paint(F, a0, a1, c0, c1, v = 255) {
  const r = Math.max(Math.abs(a0), Math.abs(a1)) + Math.max(Math.abs(c0), Math.abs(c1));
  for (let j = Math.floor((F.oz - r + 2000) / 2); j <= Math.floor((F.oz + r + 2000) / 2); j++) for (let i = Math.floor((F.ox - r + 2000) / 2); i <= Math.floor((F.ox + r + 2000) / 2); i++) {
    if (i < 0 || j < 0 || i >= MN || j >= MN) continue; const x = -2000 + i * 2 + 1 - F.ox, z = -2000 + j * 2 + 1 - F.oz, a = x * F.tx + z * F.tz, c = x * F.nx + z * F.nz;
    if (a >= a0 && a <= a1 && c >= c0 && c <= c1 && MASK[j * MN + i] < v) MASK[j * MN + i] = v; }
}
// a local frame: a along (tx,tz), c along (nx,nz), y up
const frame = (ox, oz, tx, tz, nx, nz) => ({ ox, oz, tx, tz, nx, nz });
const wx = (F, a, c) => F.ox + F.tx * a + F.nx * c, wz = (F, a, c) => F.oz + F.tz * a + F.nz * c;
const sub = (F, a, c, ta, tc, na, nc) => frame(wx(F, a, c), wz(F, a, c), F.tx * ta + F.nx * tc, F.tz * ta + F.nz * tc, F.tx * na + F.nx * nc, F.tz * na + F.nz * nc);

// ---------- levelling the ground under a lot (the terrain grid, before its mesh is built) ----------
let RN = null;
function flatten(F, ha, hc, h, reach, mode = 'set') {
  const { N, C, X0, Z0 } = T, H = T.h, r = Math.hypot(ha, hc) + reach;
  for (let j = Math.max(0, Math.floor((F.oz - r - Z0) / C)); j <= Math.min(N - 1, Math.floor((F.oz + r - Z0) / C)); j++)
    for (let i = Math.max(0, Math.floor((F.ox - r - X0) / C)); i <= Math.min(N - 1, Math.floor((F.ox + r - X0) / C)); i++) {
      const x = X0 + (i + .5) * C, z = Z0 + (j + .5) * C, dx = x - F.ox, dz = z - F.oz, a = dx * F.tx + dz * F.tz, c = dx * F.nx + dz * F.nz;
      const d = Math.hypot(Math.max(0, Math.abs(a) - ha), Math.max(0, Math.abs(c) - hc)); if (d > reach) continue;
      if (mode === 'set' && roadDist(RN, x, z) < .8) continue;   // the road decides its own ground
      const w = d <= 0 ? 1 : 1 - sstep(0, reach, d), k = j * N + i, t = H[k] + (h - H[k]) * w;
      H[k] = mode === 'min' ? Math.min(H[k], t) : mode === 'max' ? Math.max(H[k], t) : t;
    }
}

// ---------- palettes ----------
const PLASTER = [[.98, .93, .82], [.97, .86, .72], [.95, .9, .86], [.99, .96, .9], [.93, .8, .66], [.88, .9, .86], [.96, .84, .78], [.9, .86, .74], [.98, .9, .7], [.86, .88, .9]];
const STONE = [[1, .95, .86], [.98, .9, .8], [1, .97, .9], [.94, .9, .84]];
const WHITE = [[1, .99, .96], [.98, .96, .9], [1, .97, .92], [.96, .95, .93]];
const SHUTTER = [[.22, .42, .32], [.2, .36, .5], [.42, .3, .2], [.16, .44, .48], [.3, .46, .26], [.55, .22, .16], [.86, .84, .78], [.28, .3, .34]];
const DOOR = [[.36, .22, .13], [.2, .3, .42], [.22, .38, .3], [.5, .32, .2], [.62, .2, .14]];
const AWNING = [[[.75, .16, .14], [.95, .93, .88]], [[.12, .36, .55], [.95, .93, .88]], [[.2, .45, .3], [.93, .9, .8]], [[.85, .55, .15], [.95, .9, .8]]];

// ---------- planning ----------
function arcTable(C) { const S = [0]; for (let k = 1; k < C.length; k++) S.push(S[k - 1] + Math.hypot(C[k].x - C[k - 1].x, C[k].z - C[k - 1].z)); return S; }
function at(C, S, s) { let lo = 0, hi = C.length - 1; s = Math.max(0, Math.min(S[hi], s)); while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] > s) hi = m; else lo = m; }
  const u = (s - S[lo]) / ((S[hi] - S[lo]) || 1), a = C[lo], b = C[hi]; return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, h: a.h + (b.h - a.h) * u, tx: a.tx, tz: a.tz, lx: a.lx, lz: a.lz }; }

function spec(L, kind) {
  const style = kind || (L.hamlet ? (rnd() < .6 ? 'stone' : 'cottage') : weighted([['plaster', .38], ['stone', .3], ['cottage', .32]]));
  const len = L.ha * 2;
  L.style = style; L.fh = 3.05 + rnd() * .2;
  L.floors = style === 'cottage' ? (rnd() < .55 ? 1 : 2) : style === 'stone' ? (rnd() < .3 ? 1 : 2) : (rnd() < .2 ? 2 : rnd() < .7 ? 3 : 2);
  if (L.hamlet) L.floors = Math.min(L.floors, 2);
  L.roof = style === 'plaster' ? (rnd() < .82 ? 'flat' : 'hip') : style === 'stone' ? (rnd() < .85 ? 'hip' : 'flat') : (rnd() < .5 ? 'gable' : 'hip');
  L.wall = style === 'stone' ? pick(STONE) : style === 'cottage' ? pick(WHITE) : pick(PLASTER);
  L.trim = style === 'plaster' ? (rnd() < .5 ? [1, .99, .95] : L.wall.map(v => Math.min(1, v * 1.08))) : [.98, .95, .88];
  L.shut = pick(SHUTTER); L.door = pick(DOOR); L.pitch = .42 + rnd() * .12;
  L.balc = style === 'plaster' ? rnd() < .8 : style === 'stone' ? rnd() < .25 : false;
  L.arch = style === 'stone' && L.floors >= 2 && len >= 8.8 && rnd() < .85;   // the Lebanese triple arch
  L.unfinished = L.roof === 'flat' && rnd() < .45; L.tanks = L.roof === 'flat' ? 1 + Math.floor(rnd() * 3) : 0;
  L.pergola = style === 'cottage' && rnd() < .5; L.ac = style === 'plaster' ? rnd() < .8 : rnd() < .2;
  L.seed = Math.floor(rnd() * 1e9); L.top = L.h + L.floors * L.fh;
  return L;
}
function weighted(list) { let s = 0; for (const [, w] of list) s += w; let x = rnd() * s; for (const [k, w] of list) { x -= w; if (x <= 0) return k; } return list[0][0]; }

export function planVillages(R) {
  RN = R; seed = 20261231;
  const lots = [], props = [], extras = { towers: [], fountains: [], quays: [], boats: [], lights: [] };
  const P = (id, x, z, yaw, s, y, opt = {}) => props.push({ id, x, z, yaw, s, y, ...opt });
  const fits = (F, ha, hc, padH, maxDiff) => {
    let lo = 1e9, hi = -1e9, sum = 0, n = 0;
    for (let ia = -2; ia <= 2; ia++) for (let ic = -2; ic <= 2; ic++) {
      const a = ia / 2 * (ha + 1), c = ic / 2 * (hc + 1), x = wx(F, a, c), z = wz(F, a, c);
      if (Math.abs(x) > 1940 || Math.abs(z) > 1940 || landDist(x, z) < 16 || occupied(x, z) || roadDist(R, x, z) < 1.6) return null;
      const h = heightAt(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); sum += h; n++;
    }
    const avg = sum / n; if (hi - lo > 5.5 || (padH !== undefined && Math.abs(padH - avg) > maxDiff)) return null; return { lo, hi, avg };
  };
  const commit = (L) => {
    markLot(L.F.ox, L.F.oz, L.ha + .6, L.hc + .6, L.F.tx, L.F.tz);
    flatten(L.F, L.ha + 1.4, L.hc + 1.4, L.h - .12, 7);
    paint(L.F, -L.ha - 1.3, L.ha + 1.3, -L.hc - 1.3, L.hc + 1.3, 200);
    lots.push(L); return L;
  };
  // houses along a road: one row facing it, a second row behind on a lane, gaps or party walls between them
  const frontage = (C, s0, s1, side, o = {}) => {
    const S = arcTable(C); let s = s0, made = [];
    while (s < s1) {
      const w = o.w ? rr(...o.w) : rr(7, 12.5), d = o.d ? rr(...o.d) : rr(7.5, 11), c = at(C, S, s + w / 2), W = o.W || 7;
      if ((o.skip || []).some(([a, b]) => s + w > a && s < b)) { s += 3; continue; }
      const back = (o.set ? rr(...o.set) : rr(3.6, 5.5)) + W / 2 + d / 2, lx = c.lx * side, lz = c.lz * side;
      const F = frame(c.x + lx * back, c.z + lz * back, c.tx, c.tz, -lx, -lz);   // c points from the house to the road
      const g = fits(F, w / 2, d / 2, c.h + .12, 2.8);
      if (!g) { s += 4; continue; }
      const L = commit(spec({ F, ha: w / 2, hc: d / 2, h: c.h + .14, front: back - d / 2, hamlet: o.hamlet }, o.kind && o.kind()));
      paint(F, -w / 2 - .8, w / 2 + .8, d / 2, back - W / 2 + .4, 255);   // the pavement out to the kerb
      made.push(L); L.s = s;
      if (o.row2 && rnd() < o.row2) {   // a second house behind, across a lane
        const d2 = rr(7.5, 10.5), w2 = Math.min(w + rr(-2, 2), 12), lane = rr(4.5, 6.5), F2 = sub(F, rr(-1.5, 1.5), -(d / 2 + lane + d2 / 2), 1, 0, 0, 1);
        const g2 = fits(F2, w2 / 2, d2 / 2);
        if (g2) { const L2 = commit(spec({ F: F2, ha: w2 / 2, hc: d2 / 2, h: Math.max(g2.avg, g2.lo + .4) + .1, hamlet: o.hamlet })); paint(F, -w / 2 - 1, w / 2 + 1, -d / 2 - lane - .5, -d / 2 + .5, 170); L2.lane = true; }
      }
      const gap = rnd() < (o.attach ?? .4) ? 0 : (o.gap ? rr(...o.gap) : rr(1.6, 5));
      if (gap === 0 && made.length > 1) { const P0 = made[made.length - 2]; if (Math.abs(P0.s + P0.ha * 2 - s) < .1) { P0.attR = 1; L.attL = 1; } }
      s += w + gap;
    }
    return made;
  };
  const roadsBy = n => R.roads.filter(r => r.C && r.e && r.e.name === n);
  const cor = R.corniche.C, CS = arcTable(cor);
  const sOf = (x, z) => { let b = 0, bd = 1e18; cor.forEach((c, i) => { const d = (c.x - x) ** 2 + (c.z - z) ** 2; if (d < bd) { bd = d; b = i; } }); return CS[b]; };
  const inlandSide = s => { const c = at(cor, CS, s); return landDist(c.x + c.lx * 20, c.z + c.lz * 20) > landDist(c.x - c.lx * 20, c.z - c.lz * 20) ? 1 : -1; };

  // ===== Marina: a square on the bay, two rows inland, one towards the beach =====
  {
    const sA = sOf(-1770, 1110), sB = sOf(-1395, 1010), sq = sOf(-1575, 1004), side = inlandSide(sq);
    // the square: 34 m along the road, 26 m deep, paved, with a fountain, a bell tower, cafe tables and palms; houses on three sides
    const c = at(cor, CS, sq), lx = c.lx * side, lz = c.lz * side, F = frame(c.x + lx * 18, c.z + lz * 18, c.tx, c.tz, -lx, -lz);
    flatten(F, 18, 14, c.h + .02, 8); paint(F, -18.5, 18.5, -13.5, 15, 255);
    const fy = c.h + .02;
    extras.fountains.push({ x: F.ox, z: F.oz, y: fy }); addSolidCircle(F.ox, F.oz, 2.3, fy - 1, fy + 1.2);
    const tw = sub(F, 13.5, -9.5, 1, 0, 0, 1); extras.towers.push({ F: tw, y: fy, s: 3.6, h: 17 }); addSolidBox(tw.ox, tw.oz, 1.8, 1.8, tw.tx, tw.tz, fy - 1, fy + 22);
    for (const [a, cc] of [[-15, 11], [15, 11], [-15, -2], [7, -10]]) CITY_TREES.palm.push([wx(F, a, cc), fy, wz(F, a, cc), 1.05 + rnd() * .25]);
    for (const [a, cc] of [[-8, 7], [-4.5, 8.5], [-10, 2.5], [5, 7.5], [9, 6], [-6, -9], [-2, -10]]) P('outdoor_table_chair_set_01', wx(F, a, cc), wz(F, a, cc), rnd() * 6.28, 1.05);
    for (const [a, cc, yaw] of [[-4, -4, 0], [4, -4, 0], [-4, 4, Math.PI], [4, 4, Math.PI]]) P('painted_wooden_bench', wx(F, a, cc), wz(F, a, cc), Math.atan2(F.tx, F.tz) + Math.PI / 2 + yaw, 1.15);
    for (const [a, cc] of [[-17.5, 14], [17.5, 14], [-17.5, -12.5], [17.5, -3]]) P('street_lamp_01', wx(F, a, cc), wz(F, a, cc), Math.atan2(-F.nx, -F.nz), 1.05);
    for (const [a, cc] of [[-1.5, 0], [1.5, 0], [0, 1.5], [0, -1.5]]) P('planter_pot_clay', wx(F, a * 2.1, cc * 2.1), wz(F, a * 2.1, cc * 2.1), rnd() * 6, 3.2, fy);
    const sqHouse = (Fh, w, d, kind) => { if (!fits(Fh, w / 2, d / 2)) return null; const L = commit(spec({ F: Fh, ha: w / 2, hc: d / 2, h: fy + .14 }, kind)); L.shop = rnd() < .7; return L; };
    let prev = null;
    for (let a = -18; a < 11; ) { const w = rr(7, 9.5), d = rr(8, 10), L = sqHouse(sub(F, a + w / 2, -13.6 - d / 2, 1, 0, 0, 1), w, d, rnd() < .5 ? 'plaster' : 'stone'); if (L && prev && Math.abs(prev.end - a) < .1) { prev.attR = 1; L.attL = 1; } if (L) { L.end = a + w; prev = L; } a += w + (rnd() < .6 ? 0 : 1.2); }
    for (const sd of [-1, 1]) for (let cc = -13; cc < 9; ) { const w = rr(7, 9.5), d = rr(8, 10); if (sd > 0 && cc < -5) { cc = -5; continue; } sqHouse(sub(F, sd * (18.6 + d / 2), cc + w / 2, 0, sd, -sd, 0), w, d, rnd() < .5 ? 'plaster' : 'stone'); cc += w + .4; }
    markLot(F.ox, F.oz, 17.5, 13, F.tx, F.tz);
    const skip = [[sq - 19, sq + 19]];
    frontage(cor, sA, sB, side, { row2: .75, skip, attach: .45, kind: () => null });
    frontage(cor, sA, sB, -side, { skip: [], attach: .3, gap: [2, 7] });
    // and along the first stretch of the old road, where it leaves the bay
    for (const r0 of roadsBy('oldroad')) { const near = c => Math.hypot(c.x + 1360, c.z - 1015) < 90; let C0 = r0.C;
      if (!near(C0[0])) { if (!near(C0[C0.length - 1])) continue; C0 = C0.slice().reverse().map(c => ({ ...c, tx: -c.tx, tz: -c.tz, lx: -c.lx, lz: -c.lz })); }
      const r = { C: C0 }, S = arcTable(r.C);
      frontage(r.C, 24, 230, 1, { row2: .4, attach: .35 }); frontage(r.C, 24, 230, -1, { row2: .4, attach: .35 });
      // the hamlet further up: stone houses spaced along the road
      const hs = []; frontage(r.C, 420, Math.min(S[S.length - 1] - 60, 1500), 1, { hamlet: true, attach: .2, gap: [14, 60], w: [7, 10], d: [7, 9] }).forEach(L => hs.push(L));
      frontage(r.C, 420, Math.min(S[S.length - 1] - 60, 1500), -1, { hamlet: true, attach: .2, gap: [18, 70], w: [7, 10], d: [7, 9] }).forEach(L => hs.push(L));
      for (const L of hs) for (let k = 0; k < 2; k++) { const a = rnd() * 6.28, d = L.ha + 4 + rnd() * 6; CITY_TREES.broad.push([L.F.ox + Math.cos(a) * d, 0, L.F.oz + Math.sin(a) * d, .8 + rnd() * .4]); }
    }
    // shops along the road near the square
    for (const L of lots) if (!L.lane && L.front !== undefined && Math.abs(sOf(L.F.ox, L.F.oz) - sq) < 90 && rnd() < .55) L.shop = true;
  }

  // ===== Porto: the harbour quay, a pier, boats, a breakwater; houses round the bowl =====
  {
    const spur = roadsBy('spur').find(r => { const e = r.C[r.C.length - 1]; return Math.hypot(e.x - 1440, e.z - 1130) < 120; });
    const sP = sOf(1160, 960), side = inlandSide(sP);
    frontage(cor, sOf(930, 1095), sOf(1335, 968), side, { row2: .7, attach: .45 });
    frontage(cor, sOf(930, 1095), sP - 30, -side, { attach: .35, gap: [2, 6] });
    if (spur) {
      const C = spur.C, S = arcTable(C), W = spur.W;
      // the quay: from the kerb out to where the ground meets the water, levelled, faced with a stone wall
      const pts = [];
      for (let k = 0; k < C.length; k += 2) { const c = C[k]; if (landDist(c.x, c.z) > 55) continue;
        const sd = landDist(c.x + c.lx * 10, c.z + c.lz * 10) < landDist(c.x - c.lx * 10, c.z - c.lz * 10) ? 1 : -1; let e = W / 2 + 4;
        for (; e < W / 2 + 26; e += 1) if (heightAt(c.x + c.lx * sd * e, c.z + c.lz * sd * e) < 1.4) break;
        pts.push({ c, sd, e, k }); }
      for (let it = 0; it < 3; it++) for (let i = 1; i < pts.length - 1; i++) pts[i].e = (pts[i - 1].e + pts[i].e * 2 + pts[i + 1].e) / 4;
      const line = pts.filter(p => p.e < W / 2 + 25 && p.e > W / 2 + 4.5).slice(2, -2);
      if (line.length > 6) {
        const wall = line.map(p => { const lx = p.c.lx * p.sd, lz = p.c.lz * p.sd; return { x: p.c.x + lx * p.e, z: p.c.z + lz * p.e, y: p.c.h - .1, nx: lx, nz: lz, tx: p.c.tx, tz: p.c.tz, rx: p.c.x + lx * W / 2, rz: p.c.z + lz * W / 2 }; });
        const seg = i => { const q = wall[i], qn = wall[Math.min(wall.length - 1, i + 1)]; return { q, half: Math.hypot(qn.x - q.x, qn.z - q.z) / 2 + 1.2, depth: Math.hypot(q.x - q.rx, q.z - q.rz) }; };
        for (let i = 0; i < wall.length; i++) { const { q, half } = seg(i); flatten(frame(q.x + q.nx * 11, q.z + q.nz * 11, q.tx, q.tz, q.nx, q.nz), half, 9.5, -3.4, 2, 'min'); }
        for (let i = 0; i < wall.length; i++) { const { q, half, depth } = seg(i);
          const Fm = frame((q.x + q.rx) / 2, (q.z + q.rz) / 2, q.tx, q.tz, q.nx, q.nz); flatten(Fm, half, depth / 2 + .3, q.y - .12, 1.2); paint(Fm, -half, half, -depth / 2 - 1, depth / 2, 255); markLot(Fm.ox, Fm.oz, half, depth / 2, Fm.tx, Fm.tz); }
        extras.quays.push(wall);
        // bollards, lamps, crates and nets along the quay
        wall.forEach((q, i) => { const ix = q.x - q.nx * 1.1, iz = q.z - q.nz * 1.1, yaw = Math.atan2(q.nx, q.nz);
          if (i % 3 === 1) extras.lights.push({ x: ix, z: iz, y: q.y, kind: 'bollard' });
          if (i % 7 === 3) P('street_lamp_01', q.x - q.nx * 3.2, q.z - q.nz * 3.2, yaw + Math.PI, 1.05, q.y);
          if (i % 9 === 5) P('lifebuoy', q.x - q.nx * 3.6, q.z - q.nz * 3.6, yaw, 1.1, q.y + .9);
          if (rnd() < .22) P(rnd() < .6 ? 'wooden_crate_02' : 'wooden_crate_01', q.x - q.nx * rr(3, 6), q.z - q.nz * rr(3, 6), rnd() * 6.28, rr(1, 1.4), q.y);
          if (i % 11 === 8) P('wooden_barrels_01', q.x - q.nx * 5, q.z - q.nz * 5, yaw + rnd(), .8, q.y);
          if (i % 8 === 2) P('painted_wooden_bench', q.x - q.nx * 2.4, q.z - q.nz * 2.4, yaw + Math.PI, 1.15, q.y);
        });
        // the pier, from the middle of the quay out into the harbour
        const m = wall[Math.floor(wall.length * .45)], pyaw = Math.atan2(m.nx, m.nz), ps = 1.3;
        for (let k = 0; k < 10; k++) { const d = 1.5 + k * 3.39 * ps; P('pier_section', m.x + m.nx * d, m.z + m.nz * d, pyaw, ps, m.y - .3 - 3.83 * ps); }
        for (let k = 0; k < 5; k++) { const d = 6 + k * 7, sd = k % 2 ? 1 : -1; extras.boats.push({ x: m.x + m.nx * d + m.tx * sd * 4.2, z: m.z + m.nz * d + m.tz * sd * 4.2, yaw: pyaw + (rnd() - .5) * .3, len: rr(5.5, 7.5), col: pick([[.15, .35, .6], [.7, .18, .14], [.18, .5, .4], [.9, .7, .2], [.2, .25, .3]]) }); }
        // boats moored stern-to along the quay, either side of the pier
        wall.forEach((q, i) => { if (i % 4 || Math.abs(i - wall.length * .45) < 4 || rnd() < .35) return; extras.boats.push({ x: q.x + q.nx * 3.6, z: q.z + q.nz * 3.6, yaw: Math.atan2(q.nx, q.nz) + (rnd() - .5) * .25, len: rr(5, 8), col: pick([[.15, .35, .6], [.7, .18, .14], [.18, .5, .4], [.9, .7, .2], [.95, .95, .92]]) }); });
        // the old ship at anchor, buoys
        const a = wall[Math.floor(wall.length * .7)];
        P('dutch_ship_medium', a.x + a.nx * 70, a.z + a.nz * 70, Math.atan2(-a.tz, a.tx) + .4, 1, -.6, { origin: true, near: 2000 });
        for (let k = 0; k < 7; k++) { const q = wall[Math.floor(rnd() * wall.length)], d = 25 + rnd() * 70; P('ocean_buoy', q.x + q.nx * d, q.z + q.nz * d, rnd() * 6.28, 1, -.45, { origin: true }); }
        // the breakwater: a curve of big boulders from the east end of the quay, with a harbour light at its tip
        const E = wall[wall.length - 1], BW = [];
        for (let t = 0; t <= 1.0001; t += .022) { const along = -t * t * 95, out = 10 + t * 75; BW.push([E.x + E.nx * out + E.tx * along, E.z + E.nz * out + E.tz * along]); }
        BW.forEach(([x, z], i) => { flatten(frame(x, z, 1, 0, 0, 1), 3, 3, -1.2, 6, 'max');
          for (let q = 0; q < 3; q++) P('BOULDER', x + rr(-3, 3), z + rr(-3, 3), rnd() * 6.28, rr(3.2, 5), rr(-2.6, -1.4), { tilt: 0, shade: true });
          if (i % 2) P('BOULDER', x + rr(-1.5, 1.5), z + rr(-1.5, 1.5), rnd() * 6.28, rr(2.4, 3.4), rr(-.6, .1), { shade: true }); });
        const tip = BW[BW.length - 1]; extras.lights.push({ x: tip[0], z: tip[1], y: .9, kind: 'harbour' });
      }
      // a row of harbour houses on the land side of the quay road, shops on the ground floor
      const sd0 = line && line[0] ? -line[0].sd : 1;
      frontage(C, 20, S[S.length - 1] - 30, sd0, { attach: .6, set: [3, 4.2], d: [7, 9.5], kind: () => (rnd() < .6 ? 'plaster' : 'stone') }).forEach(L => { L.shop = rnd() < .65; });
    }
  }
  // the campsite: picnic tables round the end of its track
  { const camp = PLACES2.find(p => p.kind === 'camp'); if (camp) for (let k = 0, n = 0; k < 40 && n < 5; k++) { const a = rnd() * 6.28, d = 9 + rnd() * 14, x = camp.x + Math.cos(a) * d, z = camp.z + Math.sin(a) * d;
    if (roadDist(R, x, z) < 3 || occupied(x, z)) continue; P('wooden_picnic_table', x, z, rnd() * 6.28, 1); markLot(x, z, 1.6, 1.6, 1, 0); n++; } }
  for (const L of lots) {   // collisions, and planters by the doors
    addSolidBox(L.F.ox, L.F.oz, L.ha, L.hc, L.F.tx, L.F.tz, L.h - 1.5, L.top + 4);
    if (rnd() < .55) for (const sd of [-1, 1]) { if (rnd() < .4) continue; const a = sd * rr(1, 1.6), c = L.hc + .45; P('planter_pot_clay', wx(L.F, a, c), wz(L.F, a, c), rnd() * 6.28, 2.6, L.h - .12); P('potted_plant_04', wx(L.F, a, c), wz(L.F, a, c), rnd() * 6.28, 3.4, L.h - .12 + .5); }
    if (L.shop && rnd() < .7) for (let k = 0; k < 2; k++) { const a = rr(-L.ha + 1, L.ha - 1), c = L.hc + 2.4; P('outdoor_table_chair_set_01', wx(L.F, a, c), wz(L.F, a, c), rnd() * 6.28, 1.05, L.h - .12); }
    if (rnd() < .5 && !L.attL && !L.attR) { const a = rnd() * 6.28, d = Math.max(L.ha, L.hc) + 4 + rnd() * 4; CITY_TREES.broad.push([L.F.ox + Math.cos(a) * d, 0, L.F.oz + Math.sin(a) * d, .75 + rnd() * .35]); }
  }
  for (const k of ['broad', 'palm']) for (const t of CITY_TREES[k]) if (!t[1]) t[1] = heightAt(t[0], t[2]);
  CITY_TREES.broad = CITY_TREES.broad.filter(t => !occupied(t[0], t[2]) && roadDist(R, t[0], t[2]) > 3 && landDist(t[0], t[2]) > 10);
  // a soft edge on the paving
  const soft = new Uint8Array(MN * MN); for (let j = 1; j < MN - 1; j++) for (let i = 1; i < MN - 1; i++) { const k = j * MN + i; if (!MASK[k] && !MASK[k - 1] && !MASK[k + 1] && !MASK[k - MN] && !MASK[k + MN]) continue; soft[k] = (MASK[k] * 4 + MASK[k - 1] + MASK[k + 1] + MASK[k - MN] + MASK[k + MN]) / 8; }
  MASK.set(soft);
  return { lots, props, extras };
}

// ---------- mesh building ----------
class Geo {
  constructor(tile = 3, rot = false) { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; this.tile = tile; this.rot = rot; this.g0 = null; }
  vert(x, y, z, nx, ny, nz, u, v, col) {
    let k = 1; if (this.g0 !== null) k = .7 + .3 * Math.min(1, Math.max(0, (y - this.g0) / 2.6));
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.rot ? this.u.push(v / this.tile, u / this.tile) : this.u.push(u / this.tile, v / this.tile); this.c.push(col[0] * k, col[1] * k, col[2] * k); return this.p.length / 3 - 1;
  }
  // a flat polygon (convex, 3 or 4 points), wound to face along N; uv given per point or worked out by `uvf`
  poly(pts, N, uvs, col) {
    const [a, b, c] = pts, e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    let flip = cr[0] * N[0] + cr[1] * N[1] + cr[2] * N[2] < 0; const ids = pts.map((p, q) => this.vert(p[0], p[1], p[2], N[0], N[1], N[2], uvs[q][0], uvs[q][1], col));
    for (let q = 1; q + 1 < ids.length; q++) flip ? this.i.push(ids[0], ids[q + 1], ids[q]) : this.i.push(ids[0], ids[q], ids[q + 1]);
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}
// an axis-aligned box in frame F; faces: 1 +a, 2 -a, 4 +c, 8 -c, 16 top, 32 bottom
function box(G, F, a0, a1, y0, y1, c0, c1, col, faces = 31) {
  const P = (a, y, c) => [wx(F, a, c), y, wz(F, a, c)], ua = F.uo || 0;
  const Na = [F.tx, 0, F.tz], Nc = [F.nx, 0, F.nz];
  if (faces & 4) G.poly([P(a0, y0, c1), P(a1, y0, c1), P(a1, y1, c1), P(a0, y1, c1)], Nc, [[a0 + ua, y0], [a1 + ua, y0], [a1 + ua, y1], [a0 + ua, y1]], col);
  if (faces & 8) G.poly([P(a1, y0, c0), P(a0, y0, c0), P(a0, y1, c0), P(a1, y1, c0)], [-Nc[0], 0, -Nc[2]], [[-a1 + ua, y0], [-a0 + ua, y0], [-a0 + ua, y1], [-a1 + ua, y1]], col);
  if (faces & 1) G.poly([P(a1, y0, c1), P(a1, y0, c0), P(a1, y1, c0), P(a1, y1, c1)], Na, [[-c1 + ua, y0], [-c0 + ua, y0], [-c0 + ua, y1], [-c1 + ua, y1]], col);
  if (faces & 2) G.poly([P(a0, y0, c0), P(a0, y0, c1), P(a0, y1, c1), P(a0, y1, c0)], [-Na[0], 0, -Na[2]], [[c0 + ua, y0], [c1 + ua, y0], [c1 + ua, y1], [c0 + ua, y1]], col);
  if (faces & 16) G.poly([P(a0, y1, c1), P(a1, y1, c1), P(a1, y1, c0), P(a0, y1, c0)], [0, 1, 0], [[a0, c1], [a1, c1], [a1, c0], [a0, c0]], col);
  if (faces & 32) G.poly([P(a0, y0, c0), P(a1, y0, c0), P(a1, y0, c1), P(a0, y0, c1)], [0, -1, 0], [[a0, c0], [a1, c0], [a1, c1], [a0, c1]], col);
}
function cyl(G, F, a, c, y0, y1, r, seg, col, cap = true) {
  const pt = q => { const t = q / seg * Math.PI * 2, aa = a + Math.cos(t) * r, cc = c + Math.sin(t) * r; return [wx(F, aa, cc), wz(F, aa, cc)]; }, cx = wx(F, a, c), cz = wz(F, a, c);
  for (let q = 0; q < seg; q++) { const [ax, az] = pt(q), [bx, bz] = pt(q + 1), m = (q + .5) / seg * Math.PI * 2, N = [F.tx * Math.cos(m) + F.nx * Math.sin(m), 0, F.tz * Math.cos(m) + F.nz * Math.sin(m)], u0 = q / seg * 6.2832 * r, u1 = (q + 1) / seg * 6.2832 * r;
    G.poly([[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], N, [[u0, y0], [u1, y0], [u1, y1], [u0, y1]], col);
    if (cap) G.poly([[cx, y1, cz], [ax, y1, az], [bx, y1, bz]], [0, 1, 0], [[0, 0], [ax - cx, az - cz], [bx - cx, bz - cz]], col); }
}
// a sloped roof face: uv runs along its eave (first two points) and up the slope, so the tile rows lie level
function roofFace(G, pts, col) {
  const [p0, p1] = pts, ex = p1[0] - p0[0], ey = p1[1] - p0[1], ez = p1[2] - p0[2], el = Math.hypot(ex, ey, ez), e = [ex / el, ey / el, ez / el];
  const q = pts[2], ux = q[0] - p0[0], uy = q[1] - p0[1], uz = q[2] - p0[2], d = ux * e[0] + uy * e[1] + uz * e[2], s = [ux - e[0] * d, uy - e[1] * d, uz - e[2] * d];
  const cr = [e[1] * s[2] - e[2] * s[1], e[2] * s[0] - e[0] * s[2], e[0] * s[1] - e[1] * s[0]]; let N = cr; const nl = Math.hypot(...N); N = N.map(v => v / nl); if (N[1] < 0) N = N.map(v => -v);
  const uv = pts.map(p => { const vx = p[0] - p0[0], vy = p[1] - p0[1], vz = p[2] - p0[2], u = vx * e[0] + vy * e[1] + vz * e[2]; return [u, Math.hypot(vx - e[0] * u, vy - e[1] * u, vz - e[2] * u)]; });
  G.poly(pts, N, uv, col);
}

function makeHouse(B, L, props) {
  let s = L.seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const F = { ...L.F, uo: r() * 20 }, { ha, hc, h, fh, floors } = L, top = h + floors * fh;
  const wallG = L.style === 'stone' ? B.stone : L.style === 'cottage' ? B.rustic : B.plaster, trimG = L.style === 'stone' ? B.stone : B.plaster;
  const trim = L.style === 'stone' ? [1.12, 1.08, 1.0] : L.trim, dark = [.09, .09, .1], metal = [.16, .16, .17];
  for (const g of Object.values(B)) g.g0 = null; wallG.g0 = h - .1;
  // the body and its plinth
  box(wallG, F, -ha, ha, h - .7, top, -hc, hc, L.wall, L.roof === 'flat' ? 31 : 15);
  if (L.style !== 'stone') box(B.stone, F, -ha - .05, ha + .05, h - .7, h + .45, -hc - .05, hc + .05, [.92, .88, .82], 31);
  wallG.g0 = null;
  for (let f = 1; f < floors; f++) if (L.style !== 'cottage') box(trimG, F, -ha - .04, ha + .04, h + f * fh - .1, h + f * fh + .08, -hc - .04, hc + .04, trim, 31);
  // the four faces: frames whose c axis points out of the wall
  const faces = [{ F: sub(F, 0, hc, 1, 0, 0, 1), len: ha * 2, kind: 'front' }, { F: sub(F, 0, -hc, -1, 0, 0, -1), len: ha * 2, kind: 'back' },
    { F: sub(F, ha, 0, 0, -1, 1, 0), len: hc * 2, kind: L.attR ? 'party' : 'side' }, { F: sub(F, -ha, 0, 0, 1, -1, 0), len: hc * 2, kind: L.attL ? 'party' : 'side' }];
  for (const fc of faces) {
    if (fc.kind === 'party') continue;
    const Fw = { ...fc.F, uo: 0 }, n = Math.max(1, Math.floor((fc.len - 1.2) / 2.9)), sp = fc.len / n, door = fc.kind === 'front' ? Math.floor(n / 2) : -1;
    const archHere = L.arch && fc.kind === 'front';
    for (let f = 0; f < floors; f++) {
      const yb = h + f * fh;
      if (f === 0 && fc.kind === 'front' && L.shop) { shopfront(B, Fw, fc.len, yb, L, r); continue; }
      if (f >= 1 && archHere) tripleArch(B, Fw, 0, yb, trim, r);
      for (let k = 0; k < n; k++) {
        const a = -fc.len / 2 + sp * (k + .5);
        if (f >= 1 && archHere && Math.abs(a) < 2.1) continue;
        if (f === 0 && k === door) { doorway(B, Fw, a, yb, L, trim, r); continue; }
        if (fc.kind !== 'front' && r() < (fc.kind === 'back' ? .25 : .45)) { if (L.ac && f > 0 && r() < .35) acUnit(B, Fw, a, yb + .8); continue; }
        const balc = f >= 1 && L.balc && fc.kind === 'front' && (L.style === 'plaster' ? (n < 3 || k % 2 === (f % 2) || r() < .4) : k === door);
        if (balc) balcony(B, Fw, a, yb, Math.min(sp - .3, 2.8), L, trim, r);
        else windowAt(B, Fw, a, yb + .95, 1.05, 1.45, L, trim, r, f === 0 && r() < .45);
        if (L.ac && f > 0 && fc.kind !== 'front' && r() < .25) acUnit(B, Fw, a + (r() < .5 ? -1 : 1) * .95, yb + 2.2);
      }
    }
    if (fc.kind !== 'front' && r() < .5) box(B.paint, Fw, fc.len / 2 - .18, fc.len / 2 - .08, h, top - .05, .02, .12, [.55, .55, .56], 31);   // drainpipe
  }
  // the roof
  if (L.roof === 'flat') flatRoof(B, F, L, top, trim, r, props);
  else pitched(B, F, L, top, r);
  if (L.pergola) pergola(B, sub(F, 0, hc, 1, 0, 0, 1), L, r);
}
function windowAt(B, F, a, y0, w, ht, L, trim, r, grille) {
  const y1 = y0 + ht, tG = L.style === 'stone' ? B.stone : B.plaster, state = r();
  const closed = state < .18, half = state < .3;
  if (!closed) glass(B.glass, F, a - w / 2, a + w / 2, y0, y1, .012, r() < .32);
  box(tG, F, a - w / 2 - .12, a - w / 2, y0 - .02, y1 + .02, 0, .07, trim, 31);
  box(tG, F, a + w / 2, a + w / 2 + .12, y0 - .02, y1 + .02, 0, .07, trim, 31);
  box(tG, F, a - w / 2 - .12, a + w / 2 + .12, y1, y1 + (L.style === 'stone' ? .24 : .13), 0, .08, trim, 31);
  box(tG, F, a - w / 2 - .17, a + w / 2 + .17, y0 - .09, y0, 0, .17, trim, 31);
  box(B.paint, F, a - w / 2, a + w / 2, y0 + ht * .52, y0 + ht * .55, .01, .03, [.9, .9, .88], 31);   // the glazing bar
  if (L.style !== 'plaster' || r() < .55) {
    const sw = w / 2;
    if (closed) { box(B.wood, F, a - sw, a, y0, y1, .02, .07, L.shut, 31); box(B.wood, F, a, a + sw, y0, y1, .02, .07, L.shut, 31); }
    else if (half) { box(B.wood, F, a - w / 2 - .12 - sw, a - w / 2 - .12, y0, y1, .02, .06, L.shut, 31); box(B.wood, F, a, a + sw, y0, y1, .02, .07, L.shut, 31); }
    else { box(B.wood, F, a - w / 2 - .12 - sw, a - w / 2 - .12, y0, y1, .02, .06, L.shut, 31); box(B.wood, F, a + w / 2 + .12, a + w / 2 + .12 + sw, y0, y1, .02, .06, L.shut, 31); }
  }
  if (grille && !closed) for (let k = 1; k < 5; k++) { const x = a - w / 2 + w * k / 5; box(B.paint, F, x - .012, x + .012, y0, y1, .1, .125, [.12, .12, .13], 31); }
}
function glass(G, F, a0, a1, y0, y1, c, lit) { const P = (a, y) => [wx(F, a, c), y, wz(F, a, c)]; G.poly([P(a0, y0), P(a1, y0), P(a1, y1), P(a0, y1)], [F.nx, 0, F.nz], [[0, 0], [1, 0], [1, 1], [0, 1]], [lit ? 1 : 0, Math.random(), 0]); }
function archGlass(G, F, a, y0, w, ht, c, lit) {   // a tall opening with a round head
  const r = w / 2, ys = y0 + ht - r, col = [lit ? 1 : 0, Math.random(), 0], N = [F.nx, 0, F.nz], P = (aa, y) => [wx(F, aa, c), y, wz(F, aa, c)];
  G.poly([P(a - r, y0), P(a + r, y0), P(a + r, ys), P(a - r, ys)], N, [[0, 0], [1, 0], [1, 1], [0, 1]], col);
  for (let q = 0; q < 8; q++) { const t0 = q / 8 * Math.PI, t1 = (q + 1) / 8 * Math.PI; G.poly([P(a, ys), P(a + Math.cos(t0) * r, ys + Math.sin(t0) * r), P(a + Math.cos(t1) * r, ys + Math.sin(t1) * r)], N, [[.5, 0], [0, 1], [1, 1]], col); }
}
function archTrim(G, F, a, y0, w, ht, col, d = .08) {   // stone voussoirs round an arched head
  const r = w / 2 + .06, ys = y0 + ht - w / 2;
  for (let q = 0; q < 9; q++) { const t = (q + .5) / 9 * Math.PI, x = a + Math.cos(t) * r, y = ys + Math.sin(t) * r; box(G, F, x - .09, x + .09, y - .09, y + .09, 0, d, col, 31); }
}
function tripleArch(B, F, a, yb, trim, r) {
  const w = .82, ht = 2.35, y0 = yb + .35, xs = [a - 1.05, a, a + 1.05], lit = r() < .35;
  for (const x of xs) { archGlass(B.glass, F, x, y0, w, ht, .012, lit); archTrim(B.stone, F, x, y0, w, ht, trim); }
  for (const x of [a - 1.52, a - .525, a + .525, a + 1.52]) box(B.stone, F, x - .07, x + .07, y0, y0 + ht - w / 2, 0, .1, [1.15, 1.12, 1.08], 31);   // slim columns
  box(B.stone, F, a - 1.7, a + 1.7, y0 - .1, y0, 0, .22, trim, 31);
  balconyRail(B, F, a, yb + .35, 3.4, .5, [.12, .12, .13]);
}
function doorway(B, F, a, yb, L, trim, r) {
  const w = 1.15, ht = 2.25, tG = L.style === 'stone' ? B.stone : B.plaster;
  box(B.wood, F, a - w / 2, a + w / 2, yb, yb + ht, 0, .05, L.door, 31);
  box(B.paint, F, a - .04, a + .04, yb + 1.0, yb + 1.08, .05, .09, [.75, .65, .35], 31);   // handle
  if (L.style === 'stone') { archGlass(B.glass, F, a, yb + ht, w, w / 2 + .02, .02, r() < .4); archTrim(B.stone, F, a, yb + ht - .02, w, w / 2 + .04, trim, .09); }
  else box(tG, F, a - w / 2 - .14, a + w / 2 + .14, yb + ht, yb + ht + .18, 0, .1, trim, 31);
  box(tG, F, a - w / 2 - .14, a - w / 2, yb, yb + ht, 0, .09, trim, 31); box(tG, F, a + w / 2, a + w / 2 + .14, yb, yb + ht, 0, .09, trim, 31);
  box(B.stone, F, a - w / 2 - .35, a + w / 2 + .35, yb - .7, yb - .02, 0, .55, [.9, .87, .82], 31);   // the step
  box(B.paint, F, a - .12, a + .12, yb + ht + .35, yb + ht + .55, 0, .14, [.18, .18, .18], 31);   // the lamp over the door
}
function balconyRail(B, F, a, yb, w, d, col) {
  box(B.paint, F, a - w / 2, a + w / 2, yb + .95, yb + 1.0, d - .05, d, col, 31);
  box(B.paint, F, a - w / 2, a - w / 2 + .05, yb + .95, yb + 1.0, 0, d, col, 31); box(B.paint, F, a + w / 2 - .05, a + w / 2, yb + .95, yb + 1.0, 0, d, col, 31);
  for (let x = a - w / 2 + .06; x < a + w / 2; x += .13) box(B.paint, F, x - .01, x + .01, yb, yb + .95, d - .035, d - .015, col, 31);
  for (let c = .1; c < d - .05; c += .13) for (const x of [a - w / 2 + .025, a + w / 2 - .025]) box(B.paint, F, x - .01, x + .01, yb, yb + .95, c - .01, c + .01, col, 31);
}
function balcony(B, F, a, yb, w, L, trim, r) {
  const d = L.style === 'plaster' ? rr(.9, 1.3) : .8;
  box(B.plaster, F, a - w / 2, a + w / 2, yb - .17, yb, 0, d, trim, 31);
  balconyRail(B, F, a, yb, w, d, L.style === 'plaster' && r() < .3 ? [.85, .85, .83] : [.11, .11, .12]);
  glass(B.glass, F, a - .5, a + .5, yb + .02, yb + 2.15, .012, r() < .32);
  const tG = L.style === 'stone' ? B.stone : B.plaster;
  box(tG, F, a - .62, a - .5, yb, yb + 2.2, 0, .07, trim, 31); box(tG, F, a + .5, a + .62, yb, yb + 2.2, 0, .07, trim, 31); box(tG, F, a - .62, a + .62, yb + 2.15, yb + 2.3, 0, .08, trim, 31);
  if (r() < .6) { box(B.wood, F, a - 1.12, a - .62, yb + .02, yb + 2.15, .02, .06, L.shut, 31); box(B.wood, F, a + .62, a + 1.12, yb + .02, yb + 2.15, .02, .06, L.shut, 31); }
}
function acUnit(B, F, a, y) { box(B.paint, F, a - .42, a + .42, y, y + .56, 0, .3, [.86, .87, .86], 31); box(B.paint, F, a - .3, a + .2, y + .08, y + .48, .3, .31, [.3, .31, .32], 4); box(B.paint, F, a - .02, a + .02, y - .5, y, .1, .14, [.8, .8, .8], 31); }
function shopfront(B, F, len, yb, L, r) {
  const a0 = -len / 2 + .7, a1 = len / 2 - .7, lit = r() < .65;
  glass(B.glass, F, a0, a1, yb + .25, yb + 2.7, .012, lit);
  box(B.paint, F, a0 - .1, a1 + .1, yb + 2.7, yb + 2.85, 0, .08, [.2, .2, .22], 31);
  for (const x of [a0, a1, (a0 + a1) / 2]) box(B.paint, F, x - .05, x + .05, yb, yb + 2.7, 0, .08, [.2, .2, .22], 31);
  box(B.stone, F, a0 - .1, a1 + .1, yb - .3, yb + .25, 0, .1, [.85, .82, .78], 31);
  if (r() < .45) box(B.paint, F, a0, (a0 + a1) / 2 - .05, yb + 1.5, yb + 2.7, .05, .09, [.62, .63, .64], 31);   // a roller shutter half down
  // the awning: canvas stripes sloping out over the pavement, with a scalloped valance
  const [c1, c2] = pick(AWNING), y1 = yb + 3.05, y2 = yb + 2.45, d = 1.7, n = Math.max(2, Math.round((a1 - a0) / .45));
  for (let k = 0; k < n; k++) { const x0 = a0 + (a1 - a0) * k / n, x1 = a0 + (a1 - a0) * (k + 1) / n, col = k % 2 ? c1 : c2, P = (a, y, c) => [wx(F, a, c), y, wz(F, a, c)];
    B.paint.poly([P(x0, y1, 0), P(x1, y1, 0), P(x1, y2, d), P(x0, y2, d)], [F.nx * .6, .8, F.nz * .6], [[0, 0], [1, 0], [1, 1], [0, 1]], col);
    B.paint.poly([P(x0, y2, d), P(x1, y2, d), P(x1, y2 - .28, d), P(x0, y2 - .28, d)], [F.nx, 0, F.nz], [[0, 0], [1, 0], [1, 1], [0, 1]], col); }
}
function pergola(B, F, L, r) {
  const w = Math.min(L.ha * 2 - 1, 4.2), d = 2.6, y = L.h + 2.55, col = [.62, .5, .38], x0 = r() < .5 ? -L.ha + .4 : L.ha - .4 - w;
  for (const x of [x0 + .08, x0 + w - .08]) box(B.wood, F, x - .08, x + .08, L.h - .1, y, d - .16, d, col, 31);
  for (const x of [x0, x0 + w]) box(B.wood, F, x - .07, x + .07, y, y + .18, 0, d + .3, col, 31);
  for (let c = .3; c < d + .2; c += .45) box(B.wood, F, x0 - .25, x0 + w + .25, y + .18, y + .3, c - .05, c + .05, col, 31);
}
function pitched(B, F, L, top, r) {
  const o = .55, ea = L.ha + o, ec = L.hc + o, p = L.pitch, ye = top - o * p, col = [1, .96 - r() * .06, .92 - r() * .1], P = (a, y, c) => [wx(F, a, c), y, wz(F, a, c)];
  const soff = (L.style === 'stone' ? [.92, .88, .8] : L.wall);
  if (L.roof === 'gable') {
    const along = L.ha >= L.hc, ridge = top + (along ? L.hc : L.ha) * p;
    if (along) {
      roofFace(B.roof, [P(-ea, ye, ec), P(ea, ye, ec), P(ea, ridge, 0), P(-ea, ridge, 0)], col); roofFace(B.roof, [P(ea, ye, -ec), P(-ea, ye, -ec), P(-ea, ridge, 0), P(ea, ridge, 0)], col);
      for (const s of [1, -1]) { const g = L.style === 'stone' ? B.stone : L.style === 'cottage' ? B.rustic : B.plaster; g.poly([P(s * L.ha, top, L.hc), P(s * L.ha, top, -L.hc), P(s * L.ha, ridge, 0)], [F.tx * s, 0, F.tz * s], [[L.hc, top], [-L.hc, top], [0, ridge]], L.wall); }
      box(B.roof, F, -ea, ea, ridge - .06, ridge + .1, -.16, .16, [.85, .78, .72], 31);
    } else {
      roofFace(B.roof, [P(ea, ye, -ec), P(ea, ye, ec), P(0, ridge, ec), P(0, ridge, -ec)], col); roofFace(B.roof, [P(-ea, ye, ec), P(-ea, ye, -ec), P(0, ridge, -ec), P(0, ridge, ec)], col);
      for (const s of [1, -1]) { const g = L.style === 'stone' ? B.stone : L.style === 'cottage' ? B.rustic : B.plaster; g.poly([P(-L.ha, top, s * L.hc), P(L.ha, top, s * L.hc), P(0, ridge, s * L.hc)], [F.nx * s, 0, F.nz * s], [[-L.ha, top], [L.ha, top], [0, ridge]], L.wall); }
      box(B.roof, F, -.16, .16, ridge - .06, ridge + .1, -ec, ec, [.85, .78, .72], 31);
    }
  } else {
    const m = Math.min(ea, ec), yr = ye + m * p, A = P(-ea, ye, ec), Bp = P(ea, ye, ec), C = P(ea, ye, -ec), D = P(-ea, ye, -ec);
    if (ea >= ec) { const r0 = P(-(ea - ec), yr, 0), r1 = P(ea - ec, yr, 0); roofFace(B.roof, [A, Bp, r1, r0], col); roofFace(B.roof, [C, D, r0, r1], col); roofFace(B.roof, [Bp, C, r1], col); roofFace(B.roof, [D, A, r0], col); if (ea - ec > .2) box(B.roof, F, -(ea - ec), ea - ec, yr - .06, yr + .09, -.15, .15, [.85, .78, .72], 31); }
    else { const r0 = P(0, yr, -(ec - ea)), r1 = P(0, yr, ec - ea); roofFace(B.roof, [A, Bp, r1], col); roofFace(B.roof, [Bp, C, r0, r1], col); roofFace(B.roof, [C, D, r0], col); roofFace(B.roof, [D, A, r1, r0], col); box(B.roof, F, -.15, .15, yr - .06, yr + .09, -(ec - ea), ec - ea, [.85, .78, .72], 31); }
  }
  // soffit under the eaves and a fascia board, so the overhang reads as a real roof edge
  const S = [[-L.ha, L.hc], [L.ha, L.hc], [L.ha, -L.hc], [-L.ha, -L.hc]], E = [[-ea, ec], [ea, ec], [ea, -ec], [-ea, -ec]];
  for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; B.plaster.poly([P(S[k][0], top, S[k][1]), P(S[k2][0], top, S[k2][1]), P(E[k2][0], ye, E[k2][1]), P(E[k][0], ye, E[k][1])], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], soff);
    const mx = (E[k][0] + E[k2][0]) / 2, mz = (E[k][1] + E[k2][1]) / 2, l = Math.hypot(mx, mz) || 1, N = [(F.tx * mx + F.nx * mz) / l, 0, (F.tz * mx + F.nz * mz) / l];
    B.paint.poly([P(E[k][0], ye - .14, E[k][1]), P(E[k2][0], ye - .14, E[k2][1]), P(E[k2][0], ye, E[k2][1]), P(E[k][0], ye, E[k][1])], N, [[0, 0], [1, 0], [1, 1], [0, 1]], [.5, .4, .32]); }
  if (r() < .55) { const a = (r() - .5) * L.ha, c = (r() - .5) * L.hc, g = L.style === 'stone' ? B.stone : B.plaster; box(g, F, a - .32, a + .32, top - .5, top + L.hc * p + .9, c - .32, c + .32, L.style === 'stone' ? [1, .96, .9] : L.wall, 31); box(g, F, a - .42, a + .42, top + L.hc * p + .9, top + L.hc * p + 1.02, c - .42, c + .42, [.8, .78, .74], 31); }
}
function flatRoof(B, F, L, top, trim, r, props) {
  const g = L.style === 'stone' ? B.stone : B.plaster, cap = L.style === 'stone' ? [1.08, 1.04, .98] : trim;
  const ph = L.unfinished ? .25 : .95;
  box(g, F, -L.ha, L.ha, top, top + ph, L.hc - .22, L.hc, L.wall, 31); box(g, F, -L.ha, L.ha, top, top + ph, -L.hc, -L.hc + .22, L.wall, 31);
  box(g, F, -L.ha, -L.ha + .22, top, top + ph, -L.hc, L.hc, L.wall, 31); box(g, F, L.ha - .22, L.ha, top, top + ph, -L.hc, L.hc, L.wall, 31);
  box(g, F, -L.ha - .06, L.ha + .06, top + ph, top + ph + .08, -L.hc - .06, L.hc + .06, cap, 16 | 1 | 2 | 4 | 8);
  if (L.unfinished) for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]]) { const x = a * (L.ha - .3), y = c * (L.hc - .3);
    box(B.plaster, F, x - .17, x + .17, top, top + .35, y - .17, y + .17, [.72, .72, .7], 31);
    for (const [dx, dy] of [[-.08, -.08], [.08, -.08], [-.08, .08], [.08, .08]]) box(B.paint, F, x + dx - .012, x + dx + .012, top + .35, top + .35 + rr(.6, 1.1), y + dy - .012, y + dy + .012, [.38, .2, .12], 31); }
  if (r() < .45) { const a = L.ha - 1.6, c = -L.hc + 1.6; box(g, F, a - 1.3, a + 1.3, top, top + 2.4, c - 1.3, c + 1.3, L.wall, 31); box(B.wood, sub(F, a, c + 1.3, 1, 0, 0, 1), -.45, .45, top, top + 2.0, 0, .05, L.door, 31); box(g, F, a - 1.38, a + 1.38, top + 2.4, top + 2.5, c - 1.38, c + 1.38, cap, 31); }
  for (let k = 0; k < L.tanks; k++) { const a = rr(-L.ha + 1, L.ha - 1), c = rr(-L.hc + 1, L.hc - 1.5), white = r() < .4, y = top + .25;
    box(B.paint, F, a - .55, a + .55, top, y, c - .55, c + .55, [.4, .4, .4], 31); cyl(B.paint, F, a, c, y, y + 1.1, .52, 12, white ? [.86, .86, .84] : [.07, .07, .08]); }
  if (r() < .55) {   // a solar water heater: tilted panel on a frame with its tank above
    const a = rr(-L.ha + 1.5, L.ha - 1.5), c = -L.hc + 1.4, P = (aa, y, cc) => [wx(F, aa, cc), y, wz(F, aa, cc)], y0 = top + .4;
    B.glass.poly([P(a - 1, y0, c + 1.1), P(a + 1, y0, c + 1.1), P(a + 1, y0 + 1.0, c), P(a - 1, y0 + 1.0, c)], [F.nx * .7, .7, F.nz * .7], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, .5, 0]);
    box(B.paint, F, a - 1.05, a + 1.05, top, y0, c + 1.0, c + 1.1, [.6, .6, .62], 31);
    for (const x of [a - .95, a + .95]) box(B.paint, F, x - .03, x + .03, top, y0 + 1.1, c - .05, c + .05, [.6, .6, .62], 31);
    box(B.paint, F, a - 1.1, a + 1.1, y0 + 1.0, y0 + 1.45, c - .45, c, [.82, .82, .8], 31);
  }
  if (r() < .5) for (let k = 0; k < 3; k++) { const c = rr(-L.hc + .8, L.hc - .8); box(B.paint, F, -L.ha + .3, L.ha - .3, top + 1.6, top + 1.62, c - .005, c + .005, [.3, .3, .3], 31); }   // washing lines
}

function tower(B, t) {
  const { F, y, s, h } = t, hs = s / 2, col = [1, .96, .9], tr = [1.1, 1.06, 1];
  B.stone.g0 = y; box(B.stone, F, -hs, hs, y - .7, y + h, -hs, hs, col, 15); B.stone.g0 = null;
  box(B.stone, F, -hs - .25, hs + .25, y - .7, y + 1.0, -hs - .25, hs + .25, [.9, .86, .8], 31);
  for (const yy of [y + 6, y + 11.2, y + h]) box(B.stone, F, -hs - .12, hs + .12, yy - .1, yy + .2, -hs - .12, hs + .12, tr, 31);
  const faces = [sub(F, 0, hs, 1, 0, 0, 1), sub(F, 0, -hs, -1, 0, 0, -1), sub(F, hs, 0, 0, -1, 1, 0), sub(F, -hs, 0, 0, 1, -1, 0)];
  for (const Fw of faces) { archGlass(B.glass, Fw, 0, y + h - 4.4, 1.3, 3.4, .015, false); archTrim(B.stone, Fw, 0, y + h - 4.4, 1.3, 3.4, tr, .12); archGlass(B.glass, Fw, 0, y + 7.2, .6, 1.5, .015, false);
    cyl(B.paint, Fw, 0, -.6, y + h - 3.4, y + h - 2.5, .38, 10, [.42, .32, .16], false); }   // the bell, seen through each arch
  doorway(B, faces[0], 0, y, { style: 'stone', door: [.36, .22, .13] }, tr, () => .9);
  pitched(B, F, { ha: hs, hc: hs, pitch: 1.1, roof: 'hip', style: 'stone', wall: col }, y + h + .2, () => .9);
  cyl(B.paint, F, 0, 0, y + h + .2 + (hs + .55) * 1.1 - .6, y + h + .2 + (hs + .55) * 1.1 + 1.4, .04, 6, [.2, .2, .2]);
}
function fountain(B, f) {
  const F = frame(f.x, f.z, 1, 0, 0, 1), y = f.y, st = [.95, .92, .86];
  cyl(B.stone, F, 0, 0, y - .3, y + .6, 2.3, 16, st); cyl(B.glass, F, 0, 0, y - .2, y + .45, 2.05, 16, [0, .5, 0]);
  cyl(B.stone, F, 0, 0, y, y + 1.6, .28, 10, st); cyl(B.stone, F, 0, 0, y + 1.55, y + 1.75, .8, 14, st); cyl(B.glass, F, 0, 0, y + 1.6, y + 1.7, .7, 14, [0, .5, 0]); cyl(B.stone, F, 0, 0, y + 1.75, y + 2.3, .12, 8, st);
}
function quay(B, wall) {
  const st = [1, .97, .9], cp = [1.12, 1.08, 1];
  for (let i = 0; i + 1 < wall.length; i++) { const a = wall[i], b = wall[i + 1], P = (q, y, o = 0) => [q.x + q.nx * o, y, q.z + q.nz * o], N = [(a.nx + b.nx) / 2, 0, (a.nz + b.nz) / 2], u0 = i * 2.6, u1 = u0 + Math.hypot(b.x - a.x, b.z - a.z);
    B.stone.poly([P(a, -3.6), P(b, -3.6), P(b, b.y), P(a, a.y)], N, [[u0, -3.6], [u1, -3.6], [u1, b.y], [u0, a.y]], st);
    B.stone.poly([P(a, a.y + .22, .12), P(b, b.y + .22, .12), P(b, b.y + .22, -.9), P(a, a.y + .22, -.9)], [0, 1, 0], [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], cp);
    B.stone.poly([P(a, a.y, .12), P(b, b.y, .12), P(b, b.y + .22, .12), P(a, a.y + .22, .12)], N, [[u0, 0], [u1, 0], [u1, .22], [u0, .22]], cp);
    B.stone.poly([P(b, b.y, -.9), P(a, a.y, -.9), P(a, a.y + .22, -.9), P(b, b.y + .22, -.9)], [-N[0], 0, -N[2]], [[u0, 0], [u1, 0], [u1, .22], [u0, .22]], cp); }
}
function bollard(B, l) { const F = frame(l.x, l.z, 1, 0, 0, 1); cyl(B.paint, F, 0, 0, l.y, l.y + .55, .17, 10, [.1, .1, .11]); cyl(B.paint, F, 0, 0, l.y + .55, l.y + .65, .23, 10, [.1, .1, .11]); }
function harbourLight(B, l) {
  const F = frame(l.x, l.z, 1, 0, 0, 1), y = l.y;
  cyl(B.stone, F, 0, 0, y - 1, y + 1.2, 1.6, 14, [.95, .93, .88]);
  for (let k = 0; k < 5; k++) cyl(B.paint, F, 0, 0, y + 1.2 + k * 1.1, y + 2.3 + k * 1.1, .7 - k * .05, 14, k % 2 ? [.95, .95, .93] : [.75, .12, .1], false);
  cyl(B.glass, F, 0, 0, y + 6.7, y + 7.5, .42, 10, [1, .5, 0]); cyl(B.paint, F, 0, 0, y + 7.5, y + 7.75, .55, 10, [.15, .15, .15]);
}
// a small wooden fishing boat: lofted hull sections, a painted sheer strake, thwarts, a little cuddy on the bigger ones
function boat(B, b) {
  const F = frame(b.x, b.z, Math.sin(b.yaw), Math.cos(b.yaw), Math.cos(b.yaw), -Math.sin(b.yaw)), L = b.len, Bm = L * .34, D = .95, NS = 14, NP = 7, G = B.paint;
  const sec = i => { const t = i / NS * 2 - 1, half = Bm / 2 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.2)), .55) + .02, top = D * (.62 + .38 * t * t) + (t > 0 ? t * t * .25 : 0), keel = -.42 * (1 - Math.pow(Math.abs(t), 4));
    const pts = []; for (let j = 0; j <= NP; j++) { const th = j / NP * Math.PI / 2; pts.push([t * L / 2, top - (top - keel) * Math.sin(th), half * Math.cos(th)]); } return pts; };
  const S = []; for (let i = 0; i <= NS; i++) S.push(sec(i));
  const W = (p, sd) => [wx(F, p[0], p[2] * sd), p[1] - .05, wz(F, p[0], p[2] * sd)];
  for (const sd of [1, -1]) for (let i = 0; i < NS; i++) for (let j = 0; j < NP; j++) {
    const p = [S[i][j], S[i + 1][j], S[i + 1][j + 1], S[i][j + 1]], my = (p[0][1] + p[2][1]) / 2, col = j < 1 ? b.col : my < .12 ? [.55, .14, .1] : [.93, .93, .9];
    const ex = p[1][0] - p[0][0], ey = p[1][1] - p[0][1], ez = (p[1][2] - p[0][2]) * sd, fx = p[3][0] - p[0][0], fy = p[3][1] - p[0][1], fz = (p[3][2] - p[0][2]) * sd;
    let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl; if (nz * sd < 0) { nx = -nx; ny = -ny; nz = -nz; }
    G.poly(p.map(q => W(q, sd)), [F.tx * nx + F.nx * nz, ny, F.tz * nx + F.nz * nz], [[0, 0], [1, 0], [1, 1], [0, 1]], col);
  }
  const Fb = { ...F, uo: 0 };
  box(B.wood, Fb, -L * .45, L * .45, D * .62 - .1, D * .62 - .02, -Bm * .02, Bm * .02, [.6, .45, .3], 31);
  for (const t of [-.25, .05, .3]) { const half = Bm / 2 * Math.pow(1 - Math.pow(Math.abs(t), 2.2), .55) - .05; box(B.wood, Fb, t * L / 2 - .12, t * L / 2 + .12, D * .5, D * .56, -half, half, [.62, .48, .32], 31); }
  if (L > 6.5) { box(B.wood, Fb, -L * .05, L * .2, D * .55, D * .55 + 1.05, -Bm * .28, Bm * .28, [.92, .92, .88], 31); box(B.paint, Fb, -L * .08, L * .23, D * .55 + 1.05, D * .55 + 1.12, -Bm * .32, Bm * .32, b.col, 31); }
}

let TX = null;
export async function loadVillageTextures(renderer) {
  const loader = new THREE.TextureLoader(), aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const one = (n, srgb) => new Promise(res => loader.load(`tex/village/${n}.jpg`, t => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; res(t); }, undefined, () => res(null)));
  TX = {}; await Promise.all(['plaster', 'rustic', 'stone', 'roof', 'wood', 'cobble'].flatMap(n => [['c', true], ['n', false], ['r', false]].map(async ([s, srgb]) => { TX[n + '_' + s] = await one(n + '_' + s, srgb); })));
  return TX;
}
function materials() {
  const mk = (n, o = {}) => new THREE.MeshStandardMaterial({ map: TX[n + '_c'], normalMap: TX[n + '_n'], roughnessMap: TX[n + '_r'], roughness: 1, vertexColors: true, envMapIntensity: .6, ...o });
  const glass = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: .06, metalness: .1, envMapIntensity: 1.3 });
  glass.onBeforeCompile = s => { s.uniforms.uNight = shared.uNight;
    s.fragmentShader = 'uniform float uNight;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float litW = vColor.r, flick = vColor.g; diffuseColor.rgb = mix(vec3(.028, .034, .04), vec3(.05, .07, .09), vColor.b);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += mix(vec3(1., .66, .36), vec3(.95, .85, .7), flick) * litW * uNight * (1.3 + .6 * flick);`); };
  return { plaster: mk('plaster'), rustic: mk('rustic'), stone: mk('stone'), roof: mk('roof', { side: THREE.DoubleSide }), wood: mk('wood'), glass,
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .05, side: THREE.DoubleSide, envMapIntensity: .6 }) };
}
const TILE = { plaster: 3.2, rustic: 2.6, stone: 2.4, roof: 2.2, wood: 1.3, glass: 1, paint: 1 };

export function buildVillages(scene, plan) {
  const M = materials(), group = new THREE.Group(); group.name = 'villages'; scene.add(group);
  const chunks = new Map(), chunk = (x, z) => { const k = Math.floor((x + 2000) / 250) + ',' + Math.floor((z + 2000) / 250); let c = chunks.get(k);
    if (!c) { c = {}; for (const n of Object.keys(M)) c[n] = new Geo(TILE[n], n === 'wood'); chunks.set(k, c); } return c; };
  let tris = 0;
  for (const L of plan.lots) makeHouse(chunk(L.F.ox, L.F.oz), L, plan.props);
  for (const t of plan.extras.towers) tower(chunk(t.F.ox, t.F.oz), t);
  for (const f of plan.extras.fountains) fountain(chunk(f.x, f.z), f);
  for (const w of plan.extras.quays) quay(chunk(w[0].x, w[0].z), w);
  for (const l of plan.extras.lights) (l.kind === 'harbour' ? harbourLight : bollard)(chunk(l.x, l.z), l);
  for (const b of plan.extras.boats) boat(chunk(b.x, b.z), b);
  const meshes = [];
  for (const c of chunks.values()) for (const [n, G] of Object.entries(c)) { if (!G.i.length) continue; const m = new THREE.Mesh(G.build(), M[n]); m.castShadow = n !== 'glass'; m.receiveShadow = true; group.add(m); meshes.push(m); tris += G.i.length / 3; }
  // the paving mask for the terrain shader, and cobbles in place of the city pavers
  const tex = new THREE.DataTexture(MASK, MN, MN, THREE.RedFormat); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return { group, mask: tex, cobble: TX && TX.cobble_c, meshes, tris: Math.round(tris), count: plan.lots.length,
    update(cx, cz) { for (const m of meshes) { const s = m.geometry.boundingSphere; m.visible = Math.hypot(s.center.x - cx, s.center.z - cz) - s.radius < 1700; } } };
}
