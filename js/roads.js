// Road network built from scratch: every road is a centreline spline with a cross-section type. From those splines
// come the asphalt ribbons (markings drawn in the shader from lane coordinates), junction plates with curved kerb
// corners, bridge decks with piers and parapets wherever a road is in the air, barriers, lamps, and the physics surface.
import * as THREE from 'three';
import { TEX } from './mats.js';
import { shared } from './env.js';
import { natural, heightAt, coastZ, stampRoads, cliffK, VILLAGES, SUMMIT, landDist } from './terrain.js';

// ---------- cross-sections (metres) ----------
// type: 0 highway carriageway (one-way, 3 lanes), 1 boulevard (2+2 with painted median), 2 street (1+1), 3 ramp (one lane), 4 country road (1+1)
export const TYPES = {
  hwy:     { id: 0, W: 15.1, oneway: true, r: 0, lampEvery: 0 },
  blvd:    { id: 1, W: 18.0, oneway: false, r: 12, lampEvery: 40 },
  street:  { id: 2, W: 7.6, oneway: false, r: 7, lampEvery: 36 },
  ramp:    { id: 3, W: 7.5, oneway: true, r: 10, lampEvery: 0 },
  country: { id: 4, W: 7.0, oneway: false, r: 8, lampEvery: 0 },
};
const DECK = 1.5, PARAPET = 1.0;

// ---------- the mountain road is planned, not drawn: a search over the hillside that keeps the grade gentle ----------
// A* over a 16 m grid with heading in the state, so the road can only bend gradually; it climbs from the city to a
// viewpoint high on the mountain and comes back down the other flank. Natural ground decides every step's grade.
const DIRS = [[1,0],[2,1],[1,1],[1,2],[0,1],[-1,2],[-1,1],[-2,1],[-1,0],[-2,-1],[-1,-1],[-1,-2],[0,-1],[1,-2],[1,-1],[2,-1]];
export function planLeg(G, from, to, dir0, maxG, avoid = null) {
  const { nx, nz, x0, z0, S, h } = G, key = (i, j, d) => (j * nx + i) * 16 + d, best = new Float32Array(nx * nz * 16).fill(1e9), prev = new Int32Array(nx * nz * 16).fill(-1);
  const heap = []; const push = (f, k) => { heap.push([f, k]); let c = heap.length - 1; while (c) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
  const ci = p => [Math.round((p[0] - x0) / S), Math.round((p[1] - z0) / S)], [si, sj] = ci(from), [ti, tj] = ci(to);
  const H = (i, j) => Math.hypot(i - ti, j - tj) * S;
  for (let d = 0; d < 16; d++) if (dir0 < 0 || d === dir0) { const k = key(si, sj, d); best[k] = 0; push(H(si, sj), k); }
  let goal = -1;
  while (heap.length) {
    const [f, k] = pop(), d = k % 16, c = (k - d) / 16, i = c % nx, j = (c - i) / nx, g0 = best[k];
    if (f - H(i, j) > g0 + 1e-3) continue;
    if (Math.abs(i - ti) <= 1 && Math.abs(j - tj) <= 1) { goal = k; break; }
    for (const dd of [-2, -1, 0, 1, 2]) {
      const d2 = (d + dd + 16) % 16, [a, b] = DIRS[d2], i2 = i + a, j2 = j + b; if (i2 < 1 || j2 < 1 || i2 >= nx - 1 || j2 >= nz - 1) continue;
      const L = Math.hypot(a, b) * S, h1 = h[j * nx + i], h2 = h[j2 * nx + i2]; if (h2 < 4 || (avoid && avoid[j2 * nx + i2])) continue;
      const gr = Math.abs(h2 - h1) / L; if (gr > maxG) continue;
      const nxv = -b / Math.hypot(a, b), nzv = a / Math.hypot(a, b), cross = Math.abs(h[(j2 + Math.round(nzv)) * nx + i2 + Math.round(nxv)] - h[(j2 - Math.round(nzv)) * nx + i2 - Math.round(nxv)]) / (2 * S);
      const over = Math.max(0, gr - .085), cost = L * (1 + 12 * gr * gr + 900 * over * over + 1.2 * cross) + dd * dd * 4, k2 = key(i2, j2, d2), g = g0 + cost;
      if (g < best[k2]) { best[k2] = g; prev[k2] = k; push(g + H(i2, j2), k2); }
    }
  }
  if (goal < 0) return null;
  const path = []; for (let k = goal; k >= 0; k = prev[k]) { const c = (k - k % 16) / 16, i = c % nx, j = (c - i) / nx; path.push([x0 + i * S, z0 + j * S, k % 16]); }
  return path.reverse();
}
export function mountainRoute(A, B) {
  const S = 16, x0 = -1990, z0 = -1990, nx = Math.ceil((-250 - x0) / S), nz = Math.ceil((-600 - z0) / S), h = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = natural(x0 + i * S, z0 + j * S);
  for (let it = 0; it < 3; it++) { const c = h.slice(); for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) { let s = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += c[(j + b) * nx + i + a]; h[j * nx + i] = s / 9; } }   // plan on the broad shape, not the ridged noise
  const G = { nx, nz, x0, z0, S, h };
  // the viewpoint: the spot nearest the summit's south-west shoulder at about two thirds of its height
  let V = [-1380, -1300], bv = 1e9; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * S, z = z0 + j * S, e = Math.abs(h[j * nx + i] - 250) * 4 + Math.hypot(x + 1450, z + 1250); if (e < bv) { bv = e; V = [x, z]; } }
  const up = planLeg(G, [A.x, A.z], V, -1, .24), down = up && planLeg(G, V, [B.x, B.z], up[up.length - 1][2], .24, (() => {   // the way down keeps clear of the way up
    const av = new Uint8Array(nx * nz); up.slice(0, -5).forEach(p => { const ci = Math.round((p[0] - x0) / S), cj = Math.round((p[1] - z0) / S); for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) if (a * a + b * b <= 16 && ci + a >= 0 && ci + a < nx && cj + b >= 0 && cj + b < nz) av[(cj + b) * nx + ci + a] = 1; }); return av; })());
  if (!up || !down) return [[-1420, -760], [-1600, -900], [-1450, -1150], [-1100, -1250], [-800, -1150]];
  let pts = [...up, ...down.slice(1)].map(p => [p[0], p[1]]);
  for (let it = 0; it < 3; it++) { const o = [pts[0]]; for (let q = 0; q < pts.length - 1; q++) { const a = pts[q], b = pts[q + 1]; o.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]); } o.push(pts[pts.length - 1]); pts = o; }   // Chaikin: round off the grid corners
  const out = []; let acc = 0; for (let q = 1; q < pts.length - 1; q++) { acc += Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][1] - pts[q - 1][1]); if (acc >= 14) { out.push(pts[q]); acc = 0; } }
  return out.filter(p => Math.hypot(p[0] - A.x, p[1] - A.z) > 30 && Math.hypot(p[0] - B.x, p[1] - B.z) > 30);
}

// ---------- curves ----------
function catmull(pts, step = 2, closed = false) {
  const P = pts.map(p => new THREE.Vector2(p[0], p[1]));
  const curve = new THREE.SplineCurve(P);
  if (closed) { curve.points = [...P, P[0]]; }
  const c3 = new THREE.CatmullRomCurve3(curve.points.map(p => new THREE.Vector3(p.x, 0, p.y)), closed, 'centripetal', .5);
  const L = c3.getLength(), n = Math.max(2, Math.ceil(L / step));
  return c3.getSpacedPoints(n).map(v => [v.x, v.z]).slice(0, closed ? n : n + 1);
}
function straight(a, b, step = 2) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / step)), o = []; for (let i = 0; i <= n; i++) o.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); return o; }
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- the layout ----------
// game coords: x east, z south. Right-hand traffic.
// ---------- the one road: the coast from Marina to Porto, then up the mountain ----------
// The coast stretch is drawn from the shoreline: about 95 m inland through the villages, 45 m back from the edge on the
// headlands, 60 m elsewhere. The climb is planned over the hillside (planLeg) so the grade stays drivable and the
// hairpins fall where the ground asks for them.
export function corridor() {
  const off = x => { let o = 62 - 20 * cliffK(x); for (const v of VILLAGES) o += 34 * Math.exp(-(((x - v.x) / (v.r * .8)) ** 2)); return o; };
  const coast = []; for (let x = -1900; x <= 1330; x += 30) coast.push([x, coastZ(x) - off(x)]);
  // smooth the line a little so the small wiggles of the shore don't become wiggles in the road
  for (let it = 0; it < 4; it++) for (let i = 1; i < coast.length - 1; i++) coast[i][1] = (coast[i - 1][1] + coast[i][1] * 2 + coast[i + 1][1]) / 4;
  const S = 16, x0 = 380, z0 = -1880, nx = Math.ceil((1960 - x0) / S), nz = Math.ceil((1100 - z0) / S), h = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = natural(x0 + i * S, z0 + j * S);
  for (let it = 0; it < 3; it++) { const c = h.slice(); for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) { let s = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += c[(j + b) * nx + i + a]; h[j * nx + i] = s / 9; } }
  const A = coast[coast.length - 1], P = coast[coast.length - 2], dir = (() => { const a = Math.atan2(A[1] - P[1], A[0] - P[0]); let best = 0, bd = 9; for (let d = 0; d < 16; d++) { const [u, v] = DIRS[d], e = Math.abs(Math.atan2(Math.sin(Math.atan2(v, u) - a), Math.cos(Math.atan2(v, u) - a))); if (e < bd) { bd = e; best = d; } } return best; })();
  const up = planLeg({ nx, nz, x0, z0, S, h }, A, [SUMMIT.x, SUMMIT.z], dir, .2);
  let pts = up ? up.map(p => [p[0], p[1]]) : [A, [SUMMIT.x, SUMMIT.z]];
  for (let it = 0; it < 3; it++) { const o = [pts[0]]; for (let q = 0; q < pts.length - 1; q++) { const a = pts[q], b = pts[q + 1]; o.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]); } o.push(pts[pts.length - 1]); pts = o; }
  const climb = []; let acc = 0; for (let q = 1; q < pts.length; q++) { acc += Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][1] - pts[q - 1][1]); if (acc >= 14) { climb.push(pts[q]); acc = 0; } }
  return { coast, climb: climb.filter(p => Math.hypot(p[0] - A[0], p[1] - A[1]) > 25), ok: !!up };
}
// a grid of smoothed natural heights for the route planner
function planGrid(x0, z0, x1, z1, S = 16) {
  const nx = Math.ceil((x1 - x0) / S), nz = Math.ceil((z1 - z0) / S), h = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = natural(x0 + i * S, z0 + j * S);
  for (let it = 0; it < 3; it++) { const c = h.slice(); for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) { let s = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += c[(j + b) * nx + i + a]; h[j * nx + i] = s / 9; } }
  return { nx, nz, x0, z0, S, h };
}
// smooth a planned grid path (corner cutting) and space its points about 14 m apart
function smoothPlan(pts, from, to) {
  pts = [from, ...pts.filter(p => Math.hypot(p[0] - from[0], p[1] - from[1]) > 12 && Math.hypot(p[0] - to[0], p[1] - to[1]) > 12), to];
  for (let it = 0; it < 4; it++) { const o = [pts[0]]; for (let q = 0; q < pts.length - 1; q++) { const a = pts[q], b = pts[q + 1]; o.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]); } o.push(pts[pts.length - 1]); pts = o; }
  const out = [from]; let acc = 0; for (let q = 1; q < pts.length; q++) { acc += Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][1] - pts[q - 1][1]); if (acc >= 14) { out.push(pts[q]); acc = 0; } }
  const keep = out.filter((p, i) => i === 0 || (Math.hypot(p[0] - from[0], p[1] - from[1]) > 20 && Math.hypot(p[0] - to[0], p[1] - to[1]) > 20)); keep.push(to); return keep;
}
const dirIndex = (dx, dz) => { const a = Math.atan2(dz, dx); let best = 0, bd = 9; for (let d = 0; d < 16; d++) { const [u, v] = DIRS[d], e = Math.abs(Math.atan2(Math.sin(Math.atan2(v, u) - a), Math.cos(Math.atan2(v, u) - a))); if (e < bd) { bd = e; best = d; } } return best; };

// The network: the corniche cut at five junctions, an inland "old road" through the valley that meets the climb
// halfway up, and spurs to the cove beach, the lighthouse, along Porto's quay and to a campsite in the forest.
export const PLACES2 = [];   // dead ends and other places worth driving to: { name, x, z, kind }
export function layout() {
  const nodes = new Map(), edges = [], C = corridor(), P = [...C.coast, ...C.climb];
  const node = (id, x, z) => { if (!nodes.has(id)) nodes.set(id, { id, x, z, h: 0, arms: [] }); return nodes.get(id); };
  const nearI = (x, z) => { let b = 0, bd = 1e18; P.forEach((p, i) => { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < bd) { bd = d; b = i; } }); return b; };
  // junctions on the corniche
  const J = [['jOld', -1380, 1080], ['jCove', -96, 1133], ['jPorto', 1150, 950], ['jSpring', 1244, -497], ['jFir', 663, -700]].map(([id, x, z]) => ({ id, i: nearI(x, z) })).sort((a, b) => a.i - b.i);
  node('cStart', ...P[0]); node('cEnd', ...P[P.length - 1]);
  for (const j of J) node(j.id, ...P[j.i]);
  const cuts = [{ id: 'cStart', i: 0 }, ...J, { id: 'cEnd', i: P.length - 1 }];
  for (let k = 0; k < cuts.length - 1; k++) { const a = cuts[k], b = cuts[k + 1]; edges.push({ type: 'country', a: a.id, b: b.id, ctrl: P.slice(a.i, b.i + 1), grade: .12, follow: true, name: 'corniche', seg: k }); }
  // the old road: planned over the valley from near Marina up to the climb, in two legs that meet at a valley junction
  const G1 = planGrid(-1900, -1950, 1300, 1180), legs = (from, to, d0, g) => { const up = planLeg(G1, from, to, d0, g); return up && up.map(p => [p[0], p[1]]); };
  { const A = nodes.get('jOld'), B = nodes.get('jFir'), V = (() => { let best = [-640, 260], bs = 1e9; for (let dx = -260; dx <= 260; dx += 20) for (let dz = -260; dz <= 260; dz += 20) { const x = -640 + dx, z = 260 + dz, sl = Math.abs(natural(x + 15, z) - natural(x - 15, z)) + Math.abs(natural(x, z + 15) - natural(x, z - 15)); if (sl < bs) { bs = sl; best = [x, z]; } } return best; })();   // the valley junction, on the flattest ground nearby
    node('jValley', V[0], V[1]);
    const av0 = new Uint8Array(G1.nx * G1.nz), mk = (x, z, r, v) => { const i0 = Math.round((x - G1.x0) / G1.S), j0 = Math.round((z - G1.z0) / G1.S), k = Math.ceil(r / G1.S); for (let j = j0 - k; j <= j0 + k; j++) for (let i = i0 - k; i <= i0 + k; i++) if (i >= 0 && j >= 0 && i < G1.nx && j < G1.nz && Math.hypot(i - i0, j - j0) * G1.S <= r) av0[j * G1.nx + i] = v; };
    for (const e of edges) for (const p of e.ctrl) mk(p[0], p[1], 50, 1); mk(A.x, A.z, 80, 0); mk(B.x, B.z, 70, 0);
    const l1 = legs([A.x, A.z - 30], V, dirIndex(0, -1), .2), l2u = planLeg(G1, [V[0] + 20, V[1] - 20], [B.x, B.z + 30], dirIndex(1, -1), .2, av0), l2 = l2u && l2u.map(p => [p[0], p[1]]);
    if (l1) edges.push({ type: 'country', a: 'jOld', b: 'jValley', ctrl: smoothPlan(l1, [A.x, A.z], V), grade: .13, follow: true, name: 'oldroad' });
    if (l2) edges.push({ type: 'country', a: 'jValley', b: 'jFir', ctrl: smoothPlan(l2, V, [B.x, B.z]), grade: .13, follow: true, name: 'oldroad' });
    // the ridge road: from the summit west along the top of the mountain, then down to the valley junction
    const S = nodes.get('cEnd'), W1 = [-300, -1350];
    // keep it clear of the roads already planned (blocked within 70 m), except where it has to meet them
    const av = new Uint8Array(G1.nx * G1.nz), mark = (x, z, r, v) => { const i0 = Math.round((x - G1.x0) / G1.S), j0 = Math.round((z - G1.z0) / G1.S), k = Math.ceil(r / G1.S); for (let j = j0 - k; j <= j0 + k; j++) for (let i = i0 - k; i <= i0 + k; i++) if (i >= 0 && j >= 0 && i < G1.nx && j < G1.nz && Math.hypot(i - i0, j - j0) * G1.S <= r) av[j * G1.nx + i] = v; };
    for (const e of edges) for (let q = 0; q < e.ctrl.length; q++) mark(e.ctrl[q][0], e.ctrl[q][1], 70, 1);
    mark(S.x, S.z, 110, 0); mark(V[0], V[1], 120, 0);
    const legsA = (from, to, d0, g) => { const up = planLeg(G1, from, to, d0, g, av); return up && up.map(p => [p[0], p[1]]); };
    const r1 = legsA([S.x - 30, S.z + 10], W1, dirIndex(-1, 0), .2), r2 = r1 && legsA(r1[r1.length - 1], [V[0] - 10, V[1] - 30], dirIndex(r1[r1.length - 1][0] - r1[Math.max(0, r1.length - 4)][0], r1[r1.length - 1][1] - r1[Math.max(0, r1.length - 4)][1]), .2);   // carry on in the same direction where the halves meet
    if (r1 && r2) { const pts = smoothPlan([...r1, ...r2.slice(1)], [S.x, S.z], V); edges.push({ type: 'country', a: 'cEnd', b: 'jValley', ctrl: pts, grade: .14, follow: true, name: 'ridge' }); } }
  // spurs: each ends at a place
  const spur = (from, id, name, kind, pts) => { const A = nodes.get(from), E = pts[pts.length - 1]; node(id, E[0], E[1]); edges.push({ type: 'country', a: from, b: id, ctrl: [[A.x, A.z], ...pts], grade: .16, follow: true, name: 'spur' }); PLACES2.push({ name, x: E[0], z: E[1], kind }); };
  { const A = nodes.get('jCove'); spur('jCove', 'pCove', 'Cove beach', 'beach', [[A.x - 40, coastZ(A.x - 40) - 20], [A.x - 110, coastZ(A.x - 110) - 16], [A.x - 190, coastZ(A.x - 190) - 16]]); }
  // the lighthouse headland is a bench 25 m under a cliff with no room for a lane down to it, so it is a stop on the
  // corniche at the cliff top instead (a side road there either stepped off a junction pad or dropped at 60%)
  { const q = P[nearI(440, 1398)]; PLACES2.push({ name: 'Lighthouse', x: q[0], z: q[1], kind: 'view' }); }
  { const A = nodes.get('jPorto'), z0 = coastZ(A.x) - 18; spur('jPorto', 'pQuay', 'Porto harbour quay', 'quay', [[A.x + 8, (A.z + z0) / 2], [A.x + 30, z0], [A.x + 160, coastZ(A.x + 160) - 18], [A.x + 280, coastZ(A.x + 280) - 20]]); }
  { const A = nodes.get('jSpring'), G = planGrid(900, -1300, 1950, -200), T = [1640, -900];
    const up = planLeg(G, [A.x + 20, A.z], T, dirIndex(1, -.3), .22);
    if (up) { node('pCamp', T[0], T[1]); edges.push({ type: 'country', a: 'jSpring', b: 'pCamp', ctrl: smoothPlan(up.map(p => [p[0], p[1]]), [A.x, A.z], T), grade: .15, follow: true, name: 'spur' }); PLACES2.push({ name: 'Forest campsite', x: T[0], z: T[1], kind: 'camp' }); } }
  return { nodes, edges, C, hwyH: () => 0, HZ: -1e5, RB: null };
}
// split any edge whose straight run passes through an existing node (T-junctions on boulevards)
function splitAt(edges, nodes) {
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < edges.length; i++) {
    const e = edges[i]; if (!e.a || !e.b || e.dense) {
      if (!e.dense || !e.a) continue;
    }
    const pts = e.dense || e.ctrl; if (pts.length !== 2 && !e.dense) continue;
    for (const n of nodes.values()) {
      if (n.id === e.a || n.id === e.b) continue;
      let hit = -1;
      if (e.dense) { for (let k = 1; k < pts.length - 1; k++) if (Math.hypot(pts[k][0] - n.x, pts[k][1] - n.z) < .6) { hit = k; break; } }
      else { const [a, b] = pts, L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = ((n.x - a[0]) * (b[0] - a[0]) + (n.z - a[1]) * (b[1] - a[1])) / (L * L);
        if (t > .001 && t < .999) { const px = a[0] + (b[0] - a[0]) * t, pz = a[1] + (b[1] - a[1]) * t; if (Math.hypot(px - n.x, pz - n.z) < .6) hit = t; } }
      if (hit < 0) continue;
      if (e.dense) { edges.splice(i, 1, { ...e, b: n.id, dense: pts.slice(0, hit + 1) }, { ...e, a: n.id, dense: pts.slice(hit) }); }
      else { edges.splice(i, 1, { ...e, b: n.id, ctrl: [pts[0], [n.x, n.z]] }, { ...e, a: n.id, ctrl: [[n.x, n.z], pts[1]] }); }
      i--; break;
    }
  }
}

// ---------- build ----------
export function buildRoads(scene) {
  const R0 = {};
  const L = layout(), { nodes, edges } = L;
  R0.L = L;
  const R = R0; Object.assign(R, { roads: [], plates: [], walls: [], decks: [], lamps: [], grid: new Map(), CS: 32 });
  // centrelines, heights
  for (const e of edges) {
    const T = TYPES[e.type];
    let P = e.dense ? e.dense.slice() : (e.ctrl.length === 2 ? straight(e.ctrl[0], e.ctrl[1]) : catmull(e.ctrl, 2));
    const A = e.a && nodes.get(e.a), B = e.b && nodes.get(e.b);
    const road = { id: R.roads.length, e, T, type: e.type, P, h: null, closed: !!e.closed, W: T.W, trim0: 0, trim1: 0, a: A, b: B };
    R.roads.push(road);
    if (A) A.arms.push({ road, end: 0 }); if (B) B.arms.push({ road, end: 1 });
  }
  // heights: every road follows the natural ground (ignoring the river, so crossings become bridges), smoothed,
  // with a grade limit; junctions are levelled; the highway rides its own profile; ramps blend between the two
  const hw = R.roads.find(r => r.type === 'hwy');
  if (hw) hw.h = hw.P.map(p => L.hwyH(p[0]));
  const smooth = (h, P, win) => { const S = cum(P), out = h.slice(); for (let i = 0; i < h.length; i++) { let s = 0, w = 0; for (let k = i; k >= 0 && S[i] - S[k] < win; k--) { s += h[k]; w++; } for (let k = i + 1; k < h.length && S[k] - S[i] < win; k++) { s += h[k]; w++; } out[i] = s / w; } return out; };
  const gradeLimit = (h, P, g) => { const S = cum(P); for (let i = 1; i < h.length; i++) h[i] = Math.min(h[i], h[i - 1] + g * (S[i] - S[i - 1])); for (let i = h.length - 2; i >= 0; i--) h[i] = Math.min(h[i], h[i + 1] + g * (S[i + 1] - S[i])); return h; };
  // the corniche gets one continuous height profile, so its junctions sit on its own smooth slope
  { const segs = R.roads.filter(r => r.e && r.e.name === 'corniche').sort((a, b) => a.e.seg - b.e.seg);
    if (segs.length) { const P = [], own = []; segs.forEach((r, k) => r.P.forEach((p, i) => { if (k && i === 0) return; P.push(p); own.push([k, i]); }));
      let h = P.map(p => Math.max(1.2, natural(p[0], p[1]))); h = smooth(smooth(h, P, 24), P, 24); h = smooth(smooth(h, P, 30), P, 30);
      const g = segs[0].e.grade, cut = gradeLimit(h.slice(), P, g), fill = gradeLimit(h.map(v => -v), P, g).map(v => -v);
      h = smooth(smooth(smooth(h.map((v, i) => (cut[i] + fill[i]) / 2), P, 34), P, 34), P, 34);
      segs.forEach(r => { r.h = new Array(r.P.length); }); own.forEach(([k, i], j) => { segs[k].h[i] = h[j]; }); segs.forEach((r, k) => { if (k) r.h[0] = segs[k - 1].h[segs[k - 1].h.length - 1]; }); } }
  for (const r of R.roads) {
    if (r.h) continue;
    if (r.type === 'ramp' && r.e.merge) continue;
    let h = r.P.map(p => Math.max(1.2, natural(p[0], p[1])));
    h = smooth(smooth(h, r.P, 24), r.P, 24);
    if (r.e.follow) { h = smooth(smooth(h, r.P, 30), r.P, 30); const cut = gradeLimit(h.slice(), r.P, r.e.grade), fill = gradeLimit(h.map(v => -v), r.P, r.e.grade).map(v => -v); h = smooth(smooth(smooth(h.map((v, i) => (cut[i] + fill[i]) / 2), r.P, 34), r.P, 34), r.P, 34); }
    else if (r.e.grade) { h = gradeLimit(h, r.P, r.e.grade); h = smooth(smooth(h, r.P, 22), r.P, 22); }
    else { const g = r.type === 'street' ? .11 : .08, cut = gradeLimit(h.slice(), r.P, g), fill = gradeLimit(h.map(v => -v), r.P, g).map(v => -v);   // half cutting, half on fill
      h = smooth(h.map((v, i) => (cut[i] + fill[i]) / 2), r.P, 30); }
    r.h = h;
  }
  for (const n of nodes.values()) { const cor = n.arms.filter(a => a.road.h && a.road.e && a.road.e.name === 'corniche'), use = cor.length ? cor : n.arms.filter(a => a.road.h); const ends = use.map(a => a.end === 0 ? a.road.h[0] : a.road.h[a.road.h.length - 1]); if (ends.length) n.h = ends.reduce((s, v) => s + v, 0) / ends.length; }
  for (const r of R.roads) {
    if (!r.h || r.type === 'hwy') continue;
    const S = cum(r.P), Lt = S[S.length - 1];
    const d0 = r.a ? r.a.h - r.h[0] : 0, d1 = r.b ? r.b.h - r.h[r.h.length - 1] : 0;
    // ease each end into its junction over a distance that keeps the added slope gentle (about 9% at most)
    const b0 = Math.max(30, Math.min(Lt * .45, Math.abs(d0) / .09 * 1.6)), b1 = Math.max(30, Math.min(Lt * .45, Math.abs(d1) / .09 * 1.6));
    r.h = r.h.map((v, i) => v + d0 * (1 - sstep(0, b0, S[i])) + d1 * (1 - sstep(0, b1, Lt - S[i])));
  }
  for (const r of R.roads) {
    if (r.h) continue;
    const n = r.P.length, S = cum(r.P), Ltot = S[n - 1], nodeH = (r.e.merge === 'start' ? r.b : r.a).h;
    r.h = r.P.map((p, i) => { const fromMerge = r.e.merge === 'start' ? S[i] : Ltot - S[i], top = L.hwyH(p[0]); const k = sstep(120, Ltot - 30, fromMerge); return top * (1 - k) + nodeH * k; });
  }
  // junctions: trim each arm back from the node and build a plate with curved corners
  for (const n of nodes.values()) if (n.arms.length >= 2) buildJunction(n, R);
  // every arm must arrive at its junction pad at the pad's height. The blend above aims at the node, but each arm is
  // then cut back 10-35 m from it, so on a 10% grade it stopped a metre or two above or below the pad: a step at
  // every junction. Bring the cut end itself to the pad height and ease into the road behind it.
  for (const r of R.roads) {
    if (!r.h || !r.P || r.P.length < 2) continue;
    const S = cum(r.P), Lt = S[S.length - 1];
    const hAt = s => { let k = 1; while (k < S.length - 1 && S[k] < s) k++; const f = (s - S[k - 1]) / ((S[k] - S[k - 1]) || 1); return r.h[k - 1] + (r.h[k] - r.h[k - 1]) * f; };
    for (const end of [0, 1]) {
      const isJ = end ? r.j1 : r.j0, node = end ? r.b : r.a; if (!isJ || !node) continue;
      const t = (end ? r.trim1 : r.trim0) || 0, sCut = end ? Lt - t : t, d = node.h - hAt(sCut); if (Math.abs(d) < .02) continue;
      const L = Math.min(Lt * .45, Math.max(55, Math.abs(d) / .035));
      r.h = r.h.map((v, i) => { const u = end ? (Lt - S[i]) - t : S[i] - t; return v + d * (u <= 0 ? 1 : 1 - sstep(0, L, u)); });
    }
  }
  // meshes
  for (const r of R.roads) { trimmed(r); if (r.C) for (const c of r.C) c.raised = c.h - heightAt(c.x, c.z) > (r.e && r.e.follow ? 26 : 1.8); }
  // the corniche as one road again, its segments end to end, for the events, the jobs and the scenery along it
  { const segs = R.roads.filter(r => r.e && r.e.name === 'corniche' && r.C).sort((a, b) => a.e.seg - b.e.seg), C = []; let s0 = 0;
    for (const r of segs) for (const c of r.C) { if (C.length) s0 += Math.hypot(c.x - C[C.length - 1].x, c.z - C[C.length - 1].z); c.s = s0; C.push(c); }
    R.corniche = { C, W: TYPES.country.W, e: { name: 'corniche' }, len: s0, type: 'country' }; }
  stampRoads(R);
  for (const r of R.roads) if (r.C) for (const c of r.C) c.g = heightAt(c.x, c.z);
  const asph = roadMaterial(), plateMat = plateMaterial();
  const ribbons = [], rampRibbons = [];
  for (const r of R.roads) { const g = ribbon(r, R); if (g) (r.type === 'hwy' ? rampRibbons : ribbons).push(g); }
  const group = new THREE.Group(); scene.add(group);
  const add = (geos, mat) => { if (!geos.length) return; const g = merge(geos); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; group.add(m); return m; };
  add(ribbons, asph);
  // the highway is drawn a hair in front, so where a ramp tapers into it the highway's lanes stay on top
  const rm = asph.clone(); rm.onBeforeCompile = asph.onBeforeCompile; rm.polygonOffset = true; rm.polygonOffsetFactor = -1; rm.polygonOffsetUnits = -2; add(rampRibbons, rm);
  add(R.plates.map(p => plateGeo(p)), plateMat);
  // bridges, barriers, lamps
  const conc = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, color: 0xbdb8ae, roughness: .86, map: TEX.concreteC && TEX.concreteC.value, normalMap: TEX.concreteN && TEX.concreteN.value });
  if (conc.map) { conc.map = conc.map.clone(); conc.map.repeat.set(.25, .25); conc.map.needsUpdate = true; }
  const decks = [], walls = [], metal = [];
  ptGrid(R);
  for (const r of R.roads) structures(r, R, decks, walls, metal);
  const stoneW = [], posts = [];
  for (const r of R.roads) if (r.e && r.e.follow && r.C) dressCorniche(r, R, metal, stoneW, posts);
  if (hw) medianBarrier(hw, L, R, walls);
  const dm = add(decks, conc); if (dm) dm.castShadow = true;
  const wm = add(walls, conc); if (wm) wm.castShadow = true;
  const steel = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, color: 0xaeb3b8, roughness: .35, metalness: .85 });
  add(metal, steel);
  { const sw = new THREE.MeshStandardMaterial({ color: 0xcfc8bb, roughness: .9, map: TEX.sandstoneC && TEX.sandstoneC.value, normalMap: TEX.sandstoneN && TEX.sandstoneN.value });
    if (sw.map) { sw.map = sw.map.clone(); sw.map.wrapS = sw.map.wrapT = THREE.RepeatWrapping; sw.map.repeat.set(.5, .5); sw.map.needsUpdate = true; }
    const m = add(stoneW, sw); if (m) m.castShadow = true;
    add(posts, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5 })); }
  const lamps = buildLamps(R, group);
  // the summit: a radio mast with a red light, seen from the whole coast, at the end of the climb
  { const cor = R.corniche, E = cor && cor.C[cor.C.length - 1], P = cor && cor.C[cor.C.length - 12];
    if (E) { const fx = E.x - P.x, fz = E.z - P.z, l = Math.hypot(fx, fz) || 1, mx = E.x + fx / l * 26 + fz / l * 14, mz = E.z + fz / l * 26 - fx / l * 14, my = heightAt(mx, mz) - .5;
      const steelM = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, roughness: .5, metalness: .6 }), redW = new THREE.MeshStandardMaterial({ color: 0xc8352a, roughness: .5 });
      const H = 46; for (let k = 0; k < 6; k++) { const y0 = k * H / 6, r0 = 1.6 - k * .22, r1 = 1.6 - (k + 1) * .22; const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, H / 6, 3, 1, true), k % 2 ? redW : steelM); m.material = m.material.clone(); m.material.wireframe = false; m.position.set(mx, my + y0 + H / 12, mz); m.castShadow = true; group.add(m); }
      const lt = new THREE.Mesh(new THREE.SphereGeometry(.45, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff2a1a, toneMapped: false })); lt.position.set(mx, my + H + .4, mz); group.add(lt); R.mastLight = lt;
      R.walls.push(...circleWall(mx, mz, 1.7, my, my + 40)); } }
  // the roundabout's island
  if (L.RB) { const g = new THREE.CircleGeometry(L.RB.r - TYPES.ramp.W / 2 - .4, 48); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x5f7a45, roughness: .95 })); m.position.set(L.RB.x, nodes.get('rbE').h + .14, L.RB.z); m.receiveShadow = true; group.add(m);
    const k = new THREE.Mesh(new THREE.TorusGeometry(L.RB.r - TYPES.ramp.W / 2 - .3, .25, 6, 64), conc); k.rotation.x = Math.PI / 2; k.position.set(L.RB.x, nodes.get('rbE').h + .12, L.RB.z); group.add(k);
    R.walls.push(...circleWall(L.RB.x, L.RB.z, L.RB.r - TYPES.ramp.W / 2 - .4, nodes.get('rbE').h - .5, nodes.get('rbE').h + .3)); }
  index(R);
  R.group = group; R.lamps = lamps;
  return R;
}
const cum = P => { const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return S; };

function armDir(arm) {
  const P = arm.road.P, n = P.length, k = Math.min(n - 1, 6);
  const a = arm.end === 0 ? P[0] : P[n - 1], b = arm.end === 0 ? P[k] : P[n - 1 - k];
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l];
}
function buildJunction(n, R) {
  const arms = n.arms.map(a => { const d = armDir(a); return { ...a, d, ang: Math.atan2(d[1], d[0]), hw: a.road.W / 2, r: a.road.T.r || 8 }; }).sort((a, b) => a.ang - b.ang);
  const m = arms.length;
  if (m === 2 && arms[0].road.W === arms[1].road.W && Math.abs(Math.abs(arms[0].ang - arms[1].ang) - Math.PI) < .05) return;   // a straight continuation needs no plate
  // left/right edge lines of each arm (looking away from the node): +90 deg = towards the next arm
  const ccw = d => [-d[1], d[0]], cw = d => [d[1], -d[0]];
  const trim = arms.map(a => a.hw * .8 + 2);
  const corners = [];
  for (let i = 0; i < m; i++) {
    const A = arms[i], B = arms[(i + 1) % m];
    const sa = ccw(A.d), sb = cw(B.d);
    const pa = [n.x + sa[0] * A.hw, n.z + sa[1] * A.hw], pb = [n.x + sb[0] * B.hw, n.z + sb[1] * B.hw];
    // intersect pa + t*A.d with pb + u*B.d
    const den = A.d[0] * B.d[1] - A.d[1] * B.d[0];
    let C = null, ta = 0, tb = 0;
    if (Math.abs(den) > .08) { const dx = pb[0] - pa[0], dz = pb[1] - pa[1]; ta = (dx * B.d[1] - dz * B.d[0]) / den; tb = (dx * A.d[1] - dz * A.d[0]) / den; C = [pa[0] + A.d[0] * ta, pa[1] + A.d[1] * ta]; }
    const rr = Math.min(A.r, B.r);
    if (C && ta > -A.hw && tb > -B.hw) { trim[i] = Math.max(trim[i], ta + rr); trim[(i + 1) % m] = Math.max(trim[(i + 1) % m], tb + rr); }
    corners.push({ C, sa, sb });
  }
  arms.forEach((a, i) => { const t = Math.min(trim[i], 40); if (a.end === 0) a.road.trim0 = t; else a.road.trim1 = t; a.T = t; a.junction = true; if (a.end === 0) a.road.j0 = true; else a.road.j1 = true; });
  // plate outline: for each arm its end cross-section, then the corner curve to the next arm
  const poly = [];
  const kerbs = [];
  for (let i = 0; i < m; i++) {
    const A = arms[i], B = arms[(i + 1) % m], c = corners[i];
    const cwA = cw(A.d), ccwA = ccw(A.d);
    const ea = endPoint(A), eb = endPoint(B);
    poly.push([ea[0] + cwA[0] * A.hw, ea[1] + cwA[1] * A.hw], [ea[0] + ccwA[0] * A.hw, ea[1] + ccwA[1] * A.hw]);
    const p0 = [ea[0] + ccwA[0] * A.hw, ea[1] + ccwA[1] * A.hw], cwB = cw(B.d), p1 = [eb[0] + cwB[0] * B.hw, eb[1] + cwB[1] * B.hw];
    const ctrl = c.C && Math.hypot(c.C[0] - n.x, c.C[1] - n.z) < 80 ? c.C : [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
    const cv = [p0]; for (let k = 1; k < 10; k++) { const t = k / 10, u = 1 - t, q = [u * u * p0[0] + 2 * u * t * ctrl[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * ctrl[1] + t * t * p1[1]]; poly.push(q); cv.push(q); }
    cv.push(p1); kerbs.push(cv);
  }
  R.plates.push({ poly, h: n.h, x: n.x, z: n.z, kerbs });
}
// where an arm's ribbon ends (trim distance along its centreline)
function endPoint(arm) {
  const P = arm.road.P, S = cum(P), n = P.length, t = arm.T;
  const want = arm.end === 0 ? t : S[n - 1] - t; let k = 1; while (k < n - 1 && S[k] < want) k++;
  const f = (want - S[k - 1]) / ((S[k] - S[k - 1]) || 1); return [P[k - 1][0] + (P[k][0] - P[k - 1][0]) * f, P[k - 1][1] + (P[k][1] - P[k - 1][1]) * f];
}

// trimmed centreline with per-point tangent, left vector, height and distance
function trimmed(r) {
  const S = cum(r.P), n = r.P.length, Lt = S[n - 1], a = r.trim0 || 0, b = Lt - (r.trim1 || 0), out = [];
  if (b - a < 1) return null;
  const at = s => { let k = 1; while (k < n - 1 && S[k] < s) k++; const f = (s - S[k - 1]) / ((S[k] - S[k - 1]) || 1); return [r.P[k - 1][0] + (r.P[k][0] - r.P[k - 1][0]) * f, r.P[k - 1][1] + (r.P[k][1] - r.P[k - 1][1]) * f, r.h[k - 1] + (r.h[k] - r.h[k - 1]) * f]; };
  const N = Math.max(2, Math.ceil((b - a) / 2));
  for (let i = 0; i <= N; i++) { const s = a + (b - a) * i / N, p = at(s), q = at(Math.min(b, s + 1)), o = at(Math.max(a, s - 1)); let tx = q[0] - o[0], tz = q[1] - o[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; out.push({ x: p[0], z: p[1], h: p[2], tx, tz, lx: tz, lz: -tx, s: s - a }); }
  if (r.closed) { out.push({ ...out[0], s: out[out.length - 1].s + Math.hypot(out[0].x - out[out.length - 1].x, out[0].z - out[out.length - 1].z) }); }
  r.C = out; r.len = out[out.length - 1].s; return out;
}

function ribbon(r, R) {
  const C = r.C; if (!C) return null;
  const W = r.W, pos = [], uv = [], info = [], idx = [], lift = .03;
  const flags = (r.j0 ? 1 : 0) + (r.j1 ? 2 : 0) + (r.T.oneway ? 4 : 0);
  C.forEach((c, i) => {
    for (const side of [0, 1]) { const o = side ? -W / 2 : W / 2; pos.push(c.x + c.lx * o, c.h + lift, c.z + c.lz * o); uv.push(side ? W : 0, c.s); info.push(r.T.id, W, r.len, flags); }
    if (i) { const a = i * 2 - 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  orientUp(pos, idx);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('rd', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('info', new THREE.Float32BufferAttribute(info, 4)); g.setIndex(idx);
  g.computeVertexNormals(); fixUp(g); return g;
}
function orientUp(P, ix) { for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3; const cr = (P[b] - P[a]) * (P[c + 2] - P[a + 2]) - (P[b + 2] - P[a + 2]) * (P[c] - P[a]); if (cr > 0) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } } }
function fixUp(g) { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); }
function plateGeo(p) {
  const v2 = p.poly.map(q => new THREE.Vector2(q[0], q[1])); let tris = []; try { tris = THREE.ShapeUtils.triangulateShape(v2, []); } catch (e) {}
  const pos = [], idx = []; p.poly.forEach(q => pos.push(q[0], p.h + .035, q[1]));
  for (const t of tris) idx.push(t[0], t[1], t[2]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); fixUp(g);
  // the plate's triangles must face up
  const ix = g.index.array, P = g.attributes.position.array;
  for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3; const cr = (P[b] - P[a]) * (P[c + 2] - P[a + 2]) - (P[b + 2] - P[a + 2]) * (P[c] - P[a]); if (cr > 0) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } }
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
}

// ---------- bridge decks, piers, parapets, guardrails ----------
function structures(r, R, decks, walls, metal) {
  const C = r.C; if (!C) return;
  const W = r.W, up = c => c.h - c.g > .9;
  // runs in the air
  let i = 0;
  while (i < C.length) {
    if (!up(C[i])) { i++; continue; }
    let j = i; while (j < C.length && up(C[j])) j++;
    const run = C.slice(Math.max(0, i - 1), Math.min(C.length, j + 1)); i = j;
    deckGeo(run, W, decks);
    for (const side of r.type === 'hwy' ? [-1] : [1, -1]) parapets(run, W, side, R, walls, r);
    piers(run, W, R, decks, r);
  }
  // at grade: steel guardrails along the highway's outer edge and the ramps
  if (r.type === 'hwy' || (r.type === 'ramp' && r.e.merge)) for (const side of [-1]) guardrail(C.filter(c => !up(c)), W, side, R, metal, r);
}
function deckGeo(run, W, out) {
  const pos = [], idx = []; let v = 0;
  const push = (a, b, c, d) => { pos.push(...a, ...b, ...c, ...d); idx.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4; };
  for (let k = 0; k < run.length - 1; k++) {
    const a = run[k], b = run[k + 1], o = W / 2 + .45;
    const bot = c => Math.max(c.g - .5, c.h - DECK);
    const L = c => [c.x + c.lx * o, c.h + .02, c.z + c.lz * o], Rt = c => [c.x - c.lx * o, c.h + .02, c.z - c.lz * o];
    const Lb = c => [c.x + c.lx * o, bot(c), c.z + c.lz * o], Rb = c => [c.x - c.lx * o, bot(c), c.z - c.lz * o];
    push(Lb(a), Lb(b), L(b), L(a)); push(Rt(a), Rt(b), Rb(b), Rb(a)); push(Rb(a), Rb(b), Lb(b), Lb(a));
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); boxUV(g); out.push(g);
}
function boxUV(g) { const p = g.attributes.position, n = g.attributes.normal, uv = []; for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)); uv.push(ay > .7 ? p.getX(i) : ax > .7 ? p.getZ(i) : p.getX(i), ay > .7 ? p.getZ(i) : p.getY(i)); } g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); }
// does another road surface sit right beside this edge at about the same height? then no parapet there (merges, side-by-side decks)
function ptGrid(R) {
  R.pg = new Map();
  for (const r of R.roads) if (r.C) r.C.forEach((c, k) => { if (k === r.C.length - 1) return; const key = Math.floor(c.x / 24) + ',' + Math.floor(c.z / 24); let l = R.pg.get(key); if (!l) R.pg.set(key, l = []); l.push([r, k]); });
}
// nearest point on each road near (x,z): [{ r, d, h }]
function nearRoads(R, x, z) {
  const best = new Map(), ci = Math.floor(x / 24), cj = Math.floor(z / 24);
  for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) { const l = R.pg.get(i + ',' + j); if (!l) continue;
    for (const [r, k] of l) { const a = r.C[k], b = r.C[k + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
      const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t), o = best.get(r); if (!o || d < o.d) best.set(r, { r, d, h: a.h + (b.h - a.h) * t }); } }
  return [...best.values()];
}
function neighbour(R, x, z, h, self) {
  for (const q of nearRoads(R, x, z)) if (q.r !== self && q.d < q.r.W / 2 + .3 && Math.abs(q.h - h) < 1.2) return true;
  return false;
}
function nearestOn(r, x, z) {
  let best = null;
  for (let k = 0; k < r.C.length - 1; k += 1) { const a = r.C[k], b = r.C[k + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1;
    if (Math.abs(a.x - x) > 60 || Math.abs(a.z - z) > 60) continue;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2)), px = a.x + dx * t, pz = a.z + dz * t, d = Math.hypot(x - px, z - pz);
    if (!best || d < best.d) best = { d, h: a.h + (b.h - a.h) * t, x: px, z: pz, tx: a.tx, tz: a.tz, k }; }
  return best;
}
function parapets(run, W, side, R, walls, self) {
  const o = W / 2 + .25, pos = [], idx = []; let v = 0, open = null;
  const flush = () => { open = null; };
  for (let k = 0; k < run.length - 1; k++) {
    const a = run[k], b = run[k + 1];
    const ex = a.x + a.lx * (o + 1.2) * side, ez = a.z + a.lz * (o + 1.2) * side;
    if (neighbour(R, ex, ez, a.h, self)) { flush(); continue; }
    const P = (c, off, y) => [c.x + c.lx * off * side, y, c.z + c.lz * off * side];
    const bx = [[o, a, b], [o + .35, a, b]];
    // inner face, top, outer face of a 1 m concrete parapet
    const q = (p0, p1, p2, p3) => { pos.push(...p0, ...p1, ...p2, ...p3); idx.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4; };
    q(P(a, o, a.h), P(b, o, b.h), P(b, o, b.h + PARAPET), P(a, o, a.h + PARAPET));
    q(P(a, o, a.h + PARAPET), P(b, o, b.h + PARAPET), P(b, o + .35, b.h + PARAPET), P(a, o + .35, a.h + PARAPET));
    q(P(a, o + .35, Math.max(a.g - .5, a.h - DECK)), P(b, o + .35, Math.max(b.g - .5, b.h - DECK)), P(b, o + .35, b.h + PARAPET), P(a, o + .35, a.h + PARAPET));
    R.walls.push({ x0: a.x + a.lx * (o + .17) * side, z0: a.z + a.lz * (o + .17) * side, x1: b.x + b.lx * (o + .17) * side, z1: b.z + b.lz * (o + .17) * side, y0: Math.min(a.h, b.h) - .5, y1: Math.max(a.h, b.h) + PARAPET, t: .2 });
  }
  if (!pos.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); boxUV(g);
  // make every face point outward from its wall: double-sided is simpler and cheap here
  g.userData.double = true; walls.push(g);
}
function piers(run, W, R, out, self) {
  let acc = 0; const geos = [];
  for (let k = 1; k < run.length; k++) {
    const c = run[k]; acc += Math.hypot(c.x - run[k - 1].x, c.z - run[k - 1].z);
    if (acc < 34 || c.h - c.g < 3.2) continue;
    // keep the roads below clear
    let blocked = false; for (const q of nearRoads(R, c.x, c.z)) { if (q.r === self) continue; if (q.d < q.r.W / 2 + 2.5 && q.h < c.h - 3) { blocked = true; break; } }
    if (blocked) continue;
    acc = 0;
    const top = c.h - DECK, cols = W > 12 ? [-W * .28, W * .28] : [0];
    for (const o of cols) { const px = c.x + c.lx * o, pz = c.z + c.lz * o, g0 = heightAt(px, pz) - 1, len = top - g0; if (len < 1) continue; const g = new THREE.CylinderGeometry(.85, .95, len, 14); g.translate(px, g0 + len / 2, pz); geos.push(g); R.walls.push(...circleWall(px, pz, .95, g0, top)); }
    const cap = new THREE.BoxGeometry(W * .85, .9, 2.2); cap.rotateY(Math.atan2(c.tx, c.tz)); cap.translate(c.x, top - .45, c.z); geos.push(cap);
  }
  for (const g of geos) { const gg = g.index ? g.toNonIndexed() : g; gg.deleteAttribute('uv'); boxUVsafe(gg); out.push(gg); }
}
function boxUVsafe(g) { g.computeVertexNormals(); boxUV(g); }
function guardrail(C, W, side, R, out, self) {
  const o = W / 2 + .5, pos = [], idx = []; let v = 0;
  for (let k = 0; k < C.length - 1; k++) {
    const a = C[k], b = C[k + 1]; if (Math.hypot(b.x - a.x, b.z - a.z) > 4) continue;
    const ex = a.x + a.lx * (o + 1.2) * side, ez = a.z + a.lz * (o + 1.2) * side;
    if (neighbour(R, ex, ez, a.h, self)) continue;
    const P = (c, y) => [c.x + c.lx * o * side, c.h + y, c.z + c.lz * o * side];
    pos.push(...P(a, .45), ...P(b, .45), ...P(b, .78), ...P(a, .78)); idx.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4;
    if (k % 2 === 0) { const g = P(a, 0); pos.push(g[0] - .06, 0, g[2], g[0] + .06, 0, g[2], g[0] + .06, c(a), g[2], g[0] - .06, c(a), g[2]); idx.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4; }
    R.walls.push({ x0: P(a, 0)[0], z0: P(a, 0)[2], x1: P(b, 0)[0], z1: P(b, 0)[2], y0: a.h - .5, y1: a.h + .8, t: .12 });
  }
  function c(a) { return a.h + .78; }
  if (!pos.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); boxUV(g); out.push(g);
}
// the mountain road's edges: steel guardrail wherever the ground falls away, a low stone wall instead on the cliff
// headlands and through the villages' approaches, and white marker posts with a reflector every 50 m.
function dressCorniche(r, R, metal, stoneW, posts) {
  const C = r.C, W = r.W, n = C.length, edge = W / 2 + .55;
  const box = (out, x, y, z, ax, az, len, hgt, th, col) => { const g = new THREE.BoxGeometry(th, hgt, len); g.rotateY(Math.atan2(ax, az)); g.translate(x, y + hgt / 2, z);
    if (col) { const k = g.attributes.position.count, a = new Float32Array(k * 3); for (let i = 0; i < k; i++) { const c = g.attributes.position.getY(i) > y + hgt * .72 && g.attributes.position.getY(i) < y + hgt * .86 ? [.05, .05, .05] : col; a.set(c, i * 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
    boxUV(g); out.push(g); };
  for (const side of [1, -1]) {
    // where does this side need protecting? the ground 9 m out is well below the road, or we're on a headland edge
    const need = new Uint8Array(n), stone = new Uint8Array(n);
    for (let k = 0; k < n; k++) { const c = C[k]; if (c.raised) continue;
      const g9 = heightAt(c.x + c.lx * (edge + 9) * side, c.z + c.lz * (edge + 9) * side), g4 = heightAt(c.x + c.lx * (edge + 4) * side, c.z + c.lz * (edge + 4) * side);
      if (c.h - g9 > 2.6 || c.h - g4 > 1.4) need[k] = 1;
      if (cliffK(c.x) > .45 && landDist(c.x, c.z) < 140 && landDist(c.x + c.lx * 8 * side, c.z + c.lz * 8 * side) < landDist(c.x, c.z)) { need[k] = 1; stone[k] = 1; } }
    // fill short gaps and drop short runs, so the barrier doesn't stutter
    for (let pass = 0; pass < 2; pass++) { let k = 0; while (k < n) { const v = need[k]; let j = k; while (j < n && need[j] === v) j++; const len = C[Math.min(n - 1, j)].s - C[k].s;
      if ((v === 0 && len < 14 && k > 0 && j < n) || (v === 1 && len < 10)) for (let q = k; q < j; q++) need[q] = 1 - v; k = j; } }
    let lastPost = -1e9;
    for (let k = 0; k < n - 1; k++) {
      const a = C[k], b = C[k + 1], L = Math.hypot(b.x - a.x, b.z - a.z); if (L > 5 || L < .01) continue;
      const ax = a.x + a.lx * edge * side, az = a.z + a.lz * edge * side, bx = b.x + b.lx * edge * side, bz = b.z + b.lz * edge * side, sl = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / (sl || 1), dz = (bz - az) / (sl || 1);
      if (need[k] && sl > .01) {
        const mx = (ax + bx) / 2, mz = (az + bz) / 2, my = (a.h + b.h) / 2;
        if (stone[k]) { const g = new THREE.BoxGeometry(.5, .75, sl + .04), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + (p.getZ(i) > 0 ? b.h : a.h) + .375 - .05); g.rotateY(Math.atan2(dx, dz)); g.translate(mx, 0, mz); boxUV(g); stoneW.push(g); }
        else { const g = new THREE.BoxGeometry(.06, .32, sl + .03); g.rotateY(Math.atan2(dx, dz)); g.translate(mx, my + .56, mz); metal.push(g);
          if (a.s - lastPost >= 4) { lastPost = a.s; const p = new THREE.BoxGeometry(.12, .9, .12); p.translate(ax - a.lx * .12 * side, a.h + .3, az - a.lz * .12 * side); metal.push(p); } }
        R.walls.push({ x0: ax, z0: az, x1: bx, z1: bz, y0: a.h - .5, y1: a.h + .9, t: stone[k] ? .25 : .1 });
      } else if (Math.floor(a.s / 50) !== Math.floor(b.s / 50)) {
        // marker post: white, a black band, an orange reflector (vertex colours)
        const g = new THREE.BoxGeometry(.13, 1.05, .13); g.translate(ax + a.lx * .6 * side, a.h + .52, az + a.lz * .6 * side);
        const k2 = g.attributes.position.count, col = new Float32Array(k2 * 3); for (let i = 0; i < k2; i++) { const y = g.attributes.position.getY(i) - a.h; col.set(y > .78 && y < .92 ? [.02, .02, .02] : [.92, .92, .9], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); posts.push(g);
      }
    }
  }
}
// concrete median barrier between the carriageways, on the deck where it's raised
function medianBarrier(hw, L, R, out) {
  const pos = [], idx = []; let v = 0, last = null;
  for (let x = -1500; x <= 1500; x += 2) {
    const h = L.hwyH(x), p = { x, z: L.HZ, h };
    if (last) {
      const q = (a, b, c, d) => { pos.push(...a, ...b, ...c, ...d); idx.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4; };
      const s = [[-.4, 0], [-.15, .25], [-.12, .85], [.12, .85], [.15, .25], [.4, 0]];
      for (let k = 0; k < s.length - 1; k++) q([last.x, last.h + s[k][1], last.z + s[k][0]], [p.x, p.h + s[k][1], p.z + s[k][0]], [p.x, p.h + s[k + 1][1], p.z + s[k + 1][0]], [last.x, last.h + s[k + 1][1], last.z + s[k + 1][0]]);
      R.walls.push({ x0: last.x, z0: last.z, x1: p.x, z1: p.z, y0: Math.min(last.h, h) - .5, y1: Math.max(last.h, h) + .9, t: .35 });
    }
    last = p;
  }
  // the median strip itself, between the carriageways (paved on the deck)
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); boxUV(g); g.userData.double = true; out.push(g);
  // deck under the median so the two carriageway decks read as one structure
  const md = []; for (let x = -1480; x <= 1480; x += 2) { const h = L.hwyH(x), g = heightAt(x, L.HZ); if (h - g > .9) md.push({ x, z: L.HZ, h, g, lx: 0, lz: -1, tx: 1, tz: 0 }); }
  deckGeo(md, 3, out);
}
function circleWall(cx, cz, r, y0 = 0, y1 = 1) { const o = []; for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, b = (k + 1) / 12 * Math.PI * 2; o.push({ x0: cx + Math.cos(a) * r, z0: cz + Math.sin(a) * r, x1: cx + Math.cos(b) * r, z1: cz + Math.sin(b) * r, y0: y0 - .5, y1, t: .15 }); } return o; }

// ---------- street lamps ----------
function buildLamps(R, group) {
  const spots = [];
  for (const r of R.roads) {
    if (!r.C) continue;
    if (r.type === 'blvd') { let acc = 20, s = 1; for (let k = 1; k < r.C.length; k++) { acc += r.C[k].s - r.C[k - 1].s; if (acc >= 32) { acc = 0; s = -s; const c = r.C[k], o = r.W / 2 + 1.1; spots.push({ x: c.x + c.lx * o * s, z: c.z + c.lz * o * s, y: c.h, yaw: Math.atan2(-c.lx * s, -c.lz * s), arms: 1, reach: 3.4, H: 10 }); } } }   // at the kerb, not in the middle of the road
    if (r.type === 'street') { let acc = 10, s = 1; for (let k = 1; k < r.C.length; k++) { acc += r.C[k].s - r.C[k - 1].s; if (acc >= 36) { acc = 0; s = -s; const c = r.C[k], o = r.W / 2 + 1.2; spots.push({ x: c.x + c.lx * o * s, z: c.z + c.lz * o * s, y: c.h, yaw: Math.atan2(-c.lx * s, -c.lz * s), arms: 1, reach: 2.2, H: 7.5 }); } } }
  }
  for (let x = -1740; x <= 1740; x += 50) { const h = R.roads[0] && 0; void h; }
  const hwy = R.roads.find(r => r.type === 'hwy');
  { const L = R.L; for (let x = -1480; x <= 1480; x += 50) spots.push({ x, z: L.HZ, y: L.hwyH(x) + .85, yaw: 0, arms: 2, reach: 8, H: 12, side: true }); void hwy; }
  // drop lamps that would stand in a junction plate
  const ok = spots.filter(p => !R.plates.some(pl => Math.hypot(pl.x - p.x, pl.z - p.z) < 20));
  for (const p of ok) R.walls.push(...circleWall(p.x, p.z, .16, p.y, p.y + 3));
  const heads = [];
  const N = ok.length, pole = new THREE.CylinderGeometry(.09, .13, 1, 8); pole.translate(0, .5, 0);
  const arm = new THREE.BoxGeometry(.08, .08, 1); arm.translate(0, 0, .5);
  const head = new THREE.BoxGeometry(.38, .12, .8);
  const metal = new THREE.MeshStandardMaterial({ color: 0x5d6166, roughness: .5, metalness: .7 });
  const headM = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff1d6, emissiveIntensity: 0, roughness: .3 });
  const nArms = ok.reduce((s, p) => s + p.arms, 0);
  const P = new THREE.InstancedMesh(pole, metal, N), A = new THREE.InstancedMesh(arm, metal, nArms), H = new THREE.InstancedMesh(head, headM, nArms);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let ai = 0;
  ok.forEach((p, i) => {
    m.compose(v.set(p.x, p.y, p.z), q.identity(), s.set(1, p.H, 1)); P.setMatrixAt(i, m);
    for (let k = 0; k < p.arms; k++) {
      const yaw = p.side ? (k ? Math.PI : 0) : p.yaw + (p.arms === 2 ? (k ? Math.PI / 2 : -Math.PI / 2) : 0);
      q.setFromAxisAngle(up, yaw); m.compose(v.set(p.x, p.y + p.H - .1, p.z), q, s.set(1, 1, p.reach)); A.setMatrixAt(ai, m);
      m.compose(v.set(p.x + Math.sin(yaw) * p.reach, p.y + p.H - .2, p.z + Math.cos(yaw) * p.reach), q, s.set(1, 1, 1)); H.setMatrixAt(ai, m); ai++; heads.push(v.clone());
    }
  });
  for (const o of [P, A, H]) { o.castShadow = o !== H; group.add(o); }
  return { headM, spots: ok, heads };
}

// ---------- materials ----------
function roadMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9, metalness: 0 });
  m.onBeforeCompile = s => {
    s.uniforms.aC = TEX.asphaltC; s.uniforms.aN = TEX.asphaltN; s.uniforms.uWet = shared.uWet;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 rd; attribute vec4 info; varying vec2 vRd; varying vec4 vInfo; varying vec3 vRP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvRd = rd; vInfo = info; vRP = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D aC, aN; uniform float uWet; varying vec2 vRd; varying vec4 vInfo; varying vec3 vRP; float gR;
      float ln(float u, float c, float w){ float a = fwidth(u) * .8 + 1e-4; return 1. - smoothstep(w * .5 - a, w * .5 + a, abs(u - c)); }
      float dash(float v, float per, float duty){ float a = fwidth(v) * .8 + 1e-4, f = fract(v / per) * per; return smoothstep(0., a, f) * (1. - smoothstep(per * duty - a, per * duty, f)); }
      float band(float v, float a, float b){ float w = fwidth(v) * .8 + 1e-4; return smoothstep(a - w, a + w, v) * (1. - smoothstep(b - w, b + w, v)); }
      float rh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float rn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(rh(i), rh(i + vec2(1., 0.)), f.x), mix(rh(i + vec2(0., 1.)), rh(i + 1.), f.x), f.y); }`)
    .replace('#include <map_fragment>', `
      vec2 tuv = vRP.xz * .85; vec3 base = mix(texture2D(aC, tuv).rgb, texture2D(aC, vRP.xz * .23 + .5).rgb, .4); base = .022 + (base - .022) * .5; vec4 nt = texture2D(aN, tuv);
      float big = texture2D(aC, vRP.xz * .013).r;
      vec3 col = base * (.78 + .32 * big);
      float t = floor(vInfo.x + .5), W = vInfo.y, Lr = vInfo.z, fl = floor(vInfo.w + .5); float u = vRd.x, v = vRd.y;
      // worn, sun-bleached asphalt: grey, polished in the wheel paths, patched, cracked, dirty along the edges
      col *= 4.2 * vec3(1., .99, .97);
      float lw = 3.6, lu2 = mod(u, lw), wp = min(abs(lu2 - .95), abs(lu2 - 2.65));
      col *= 1. - .14 * smoothstep(.55, .05, wp) * (.6 + .4 * rn(vec2(u * .5, v * .05)));
      col *= 1. + .08 * smoothstep(.3, 0., abs(lu2 - 1.8)) * (rn(vec2(v * .3, u)) - .3);
      float pid = rh(floor(vec2(u / 2.6 + 11., v / 6.5))); float pch = step(.9, pid) * step(.15, fract(v / 6.5)) * step(fract(v / 6.5), .85);
      col = mix(col, col * vec3(.66, .67, .7), pch);
      float cr = abs(rn(vRP.xz * .55) - .5); col *= 1. - .35 * smoothstep(.025, .0, cr) * step(.55, rn(vRP.xz * .08));
      float oil = smoothstep(.3, .0, abs(lu2 - 1.8)) * step(.8, rn(vRP.xz * .7)) * .2; col *= 1. - oil;
      float ed = min(u, W - u); col = mix(col, col * vec3(.8, .76, .7), smoothstep(.8, .1, ed));
      bool j0 = mod(fl, 2.) > .5, j1 = mod(floor(fl / 2.), 2.) > .5, ow = fl >= 4.;
      float m = 0.; vec3 mc = vec3(.93);
      if (t == 0.) { m = max(max(ln(u, .85, .15), ln(u, 12.1, .2)), max(ln(u, 4.7, .15), ln(u, 8.4, .15)) * dash(v, 12., .3)); }
      else if (t == 1.) {
        m = max(max(ln(u, .5, .15), ln(u, W - .5, .15)), max(ln(u, 4., .13), ln(u, W - 4., .13)) * dash(v, 9., .33));
        float med = band(u, 7.5, 10.5); m = max(m, max(ln(u, 7.55, .12), ln(u, 10.45, .12)));
        m = max(m, med * step(fract((v + u) / 6.), .07) * .8);
      }
      else if (t == 2.) { m = max(max(ln(u, .3, .12), ln(u, W - .3, .12)), ln(u, W * .5, .12) * dash(v, 9., .33)); }
      else if (t == 3.) { m = max(ln(u, 1., .15), ln(u, 5., .15)); }
      else { m = max(max(ln(u, .25, .12), ln(u, W - .25, .12)), ln(u, W * .5, .12) * dash(v, 10., .4)); mc = vec3(.92, .9, .82); }
      // junction approaches: zebra crossing then a stop line on the lanes coming in
      if (!ow && (t == 1. || t == 2.)) {
        float zb = t == 1. ? 5.6 : 4.2, sl = zb + .9;
        float zebra = step(.5, fract(u / 1.)) * (j0 ? band(v, 1.4, zb) : 0.) + step(.5, fract(u / 1.)) * (j1 ? band(v, Lr - zb, Lr - 1.4) : 0.);
        if (t == 1.) zebra *= 1. - band(u, 7.5, 10.5);
        float stop = (j0 ? band(v, sl, sl + .5) * step(u, W * .5) : 0.) + (j1 ? band(v, Lr - sl - .5, Lr - sl) * step(W * .5, u) : 0.);
        m = max(m, max(zebra, stop));
        // no lane lines through the crossing
        if ((j0 && v < sl + .5) || (j1 && v > Lr - sl - .5)) m = max(zebra, stop);
      }
      if (ow && t == 3. && j1) { m = max(m, band(v, Lr - 2., Lr - 1.5) * band(u, 1., 5.)); }
      col = mix(col, mc, m * .92);
      gR = mix(mix(.88, .62, m), .22, uWet);
      col *= 1. - uWet * .35;
      diffuseColor.rgb = col;`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;');
  };
  return m;
}
function plateMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9 });
  m.onBeforeCompile = s => {
    s.uniforms.aC = TEX.asphaltC; s.uniforms.uWet = shared.uWet;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRP;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvRP = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D aC; uniform float uWet; varying vec3 vRP;')
      .replace('#include <map_fragment>', 'vec3 base = mix(texture2D(aC, vRP.xz * .85).rgb, texture2D(aC, vRP.xz * .23 + .5).rgb, .4); base = .022 + (base - .022) * .5; float big = texture2D(aC, vRP.xz * .013).r; diffuseColor.rgb = base * (.78 + .32 * big) * 4. * (.85 + .2 * texture2D(aC, vRP.xz * .05).g) * (1. - uWet * .35);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.9, .22, uWet);');
  };
  return m;
}
function merge(geos) {
  // a small merge (position/normal + any shared attributes), so we don't need BufferGeometryUtils
  const names = ['position', 'normal', 'uv', 'rd', 'info', 'color'].filter(n => geos.every(g => g.attributes[n]));
  const out = new THREE.BufferGeometry(), idx = []; let off = 0;
  const arrs = Object.fromEntries(names.map(n => [n, []]));
  let dbl = false;
  for (const g0 of geos) {
    const g = g0; dbl = dbl || g.userData.double;
    for (const n of names) arrs[n].push(g.attributes[n].array);
    const cnt = g.attributes.position.count;
    if (g.index) for (const i of g.index.array) idx.push(i + off); else for (let i = 0; i < cnt; i++) idx.push(i + off);
    off += cnt;
  }
  for (const n of names) { const size = geos[0].attributes[n].itemSize, tot = arrs[n].reduce((s, a) => s + a.length, 0), A = new Float32Array(tot); let o = 0; for (const a of arrs[n]) { A.set(a, o); o += a.length; } out.setAttribute(n, new THREE.BufferAttribute(A, size)); }
  out.setIndex(idx); if (!out.attributes.normal) out.computeVertexNormals(); out.computeBoundingSphere();
  return out;
}

// ---------- physics: surface height and walls, from a spatial hash ----------
function index(R) {
  const CS = R.CS, put = (x, z, item) => { const k = Math.floor(x / CS) + ',' + Math.floor(z / CS); let l = R.grid.get(k); if (!l) R.grid.set(k, l = { segs: [], plates: [], walls: [] }); if (!l[item.kind].includes(item.o)) l[item.kind].push(item.o); };
  for (const r of R.roads) {
    if (!r.C) continue;
    for (let k = 0; k < r.C.length - 1; k++) {
      const a = r.C[k], b = r.C[k + 1], seg = { a, b, hw: r.W / 2 + .45, r };
      const ext = r.W / 2 + 1;
      for (const [x, z] of [[a.x, a.z], [b.x, b.z], [a.x + a.lx * ext, a.z + a.lz * ext], [a.x - a.lx * ext, a.z - a.lz * ext], [b.x + b.lx * ext, b.z + b.lz * ext], [b.x - b.lx * ext, b.z - b.lz * ext]]) put(x, z, { kind: 'segs', o: seg });
    }
  }
  for (const p of R.plates) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const q of p.poly) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); }
    for (let x = Math.floor(x0 / CS); x <= Math.floor(x1 / CS); x++) for (let z = Math.floor(z0 / CS); z <= Math.floor(z1 / CS); z++) put(x * CS + 1, z * CS + 1, { kind: 'plates', o: p }); }
  for (const w of R.walls) { const n = Math.ceil(Math.hypot(w.x1 - w.x0, w.z1 - w.z0) / (CS * .5)) + 1; for (let i = 0; i <= n; i++) put(w.x0 + (w.x1 - w.x0) * i / n, w.z0 + (w.z1 - w.z0) * i / n, { kind: 'walls', o: w }); }
}
function inPoly(poly, x, z) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
// every road surface under (x,z): heights
const BEST = [];
export function surfacesAt(R, x, z, out) {
  out.length = 0; const l = R.grid.get(Math.floor(x / R.CS) + ',' + Math.floor(z / R.CS)); if (!l) return out;
  // per road, only the segment the point really lies on (overlapping neighbours at their clamped ends gave stepped slopes)
  BEST.length = 0;
  for (const s of l.segs) { const { a, b } = s, dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1, raw = ((x - a.x) * dx + (z - a.z) * dz) / L2, t = Math.max(0, Math.min(1, raw));
    const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t); if (d > s.hw) continue;
    const score = Math.abs(raw - t) * 100 + d * .001, id = s.r.id; let e = BEST.find(q => q.id === id);
    if (!e) BEST.push({ id, score, h: a.h + (b.h - a.h) * t }); else if (score < e.score) { e.score = score; e.h = a.h + (b.h - a.h) * t; } }
  for (const e of BEST) out.push(e.h + .03);
  for (const p of l.plates) if (inPoly(p.poly, x, z)) out.push(p.h + .035);
  return out;
}
export function wallAt(R, x, z, y, rad = 0) {
  const l = R.grid.get(Math.floor(x / R.CS) + ',' + Math.floor(z / R.CS)); if (!l) return null;
  let best = null;
  for (const w of l.walls) {
    if (y < w.y0 || y > w.y1 + .3) continue;
    const dx = w.x1 - w.x0, dz = w.z1 - w.z0, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - w.x0) * dx + (z - w.z0) * dz) / L2));
    const px = w.x0 + dx * t, pz = w.z0 + dz * t, ex = x - px, ez = z - pz, d = Math.hypot(ex, ez), depth = w.t + rad - d;
    if (depth > 0 && (!best || depth > best.depth)) { const l2 = d || 1; best = { nx: d ? ex / l2 : -dz / Math.sqrt(L2), nz: d ? ez / l2 : dx / Math.sqrt(L2), depth: Math.min(depth, .3), kind: 'wall' }; }
  }
  return best;
}
// nearest drivable spot on a road (for spawning and teleports): right-hand lane, facing along the road
export function nearestRoad(R, x, z) {
  let best = null;
  for (const r of R.roads) { if (!r.C) continue; for (let k = 0; k < r.C.length; k += 3) { const c = r.C[k], d = Math.hypot(c.x - x, c.z - z); if (!best || d < best.d) best = { d, c, r }; } }
  if (!best) return null;
  const { c, r } = best, lane = r.T.oneway ? (r.type === 'hwy' ? -2.6 : -.5) : -(r.type === 'blvd' ? 5.75 : r.W / 4);
  return { x: c.x + c.lx * lane, z: c.z + c.lz * lane, yaw: Math.atan2(c.tx, c.tz), h: c.h };
}

// the nearest road within a few grid cells: its closest point and direction
export function roadNear(R, x, z, cells = 2) {
  const ci = Math.floor(x / 24), cj = Math.floor(z / 24); let best = null;
  for (let i = ci - cells; i <= ci + cells; i++) for (let j = cj - cells; j <= cj + cells; j++) { const l = R.pg.get(i + ',' + j); if (!l) continue;
    for (const [r, k] of l) { if (r.type === 'hwy' || r.type === 'ramp') continue; const a = r.C[k], b = r.C[k + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
      const px = a.x + dx * t, pz = a.z + dz * t, d = Math.hypot(x - px, z - pz); if (!best || d < best.d) { const L = Math.sqrt(L2); best = { d, x: px, z: pz, tx: dx / L, tz: dz / L, r }; } } }
  return best;
}
// distance from (x,z) to the nearest road edge (0 on a road)
export function roadDist(R, x, z) { let m = 1e9; for (const q of nearRoads(R, x, z)) m = Math.min(m, q.d - q.r.W / 2); for (const p of R.plates) if (Math.abs(p.x - x) < 40 && Math.abs(p.z - z) < 40) m = Math.min(m, Math.hypot(p.x - x, p.z - z) - 18); return Math.max(0, m); }
