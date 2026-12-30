// Life on the streets: AI traffic that follows the road network, parked cars along the city streets, and people on the
// pavements. Everything is instanced (one draw call per car body style), so a few dozen moving cars and a few thousand
// parked ones cost very little. Traffic drives on the right, keeps its distance, waits its turn at junctions, and gets
// knocked aside if you hit it. People step out of your way.
import * as THREE from 'three';
import { heightAt } from './terrain.js';
import { addSolidBox } from './data.js';
import { shared } from './env.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const rng = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(4242);
const pick = a => a[Math.floor(rng() * a.length)];

// ---------- car bodies: a smooth side profile extruded across the width with rounded edges, a glass greenhouse with a
// painted roof, dark bumpers and sills, wheels with rims ----------
const STYLES = {
  sedan: { L: 4.6, W: 1.82, roof: 1.43, top: [[-2.3, .34], [-2.34, .55], [-2.3, .78], [-2.12, .93], [-1.7, .98], [-1.25, .99], [.2, .99], [1.3, .93], [1.95, .84], [2.25, .7], [2.34, .52], [2.3, .34]],
    cab: [[-1.68, .96], [-1.32, 1.27], [-.95, 1.42], [.3, 1.43], [.75, 1.3], [1.32, .96]] },
  hatch: { L: 4.05, W: 1.76, roof: 1.47, top: [[-2.0, .34], [-2.04, .58], [-2.02, .85], [-1.95, .95], [-1.3, .96], [.9, .95], [1.55, .86], [1.92, .72], [2.03, .54], [2.0, .34]],
    cab: [[-1.97, .96], [-1.9, 1.3], [-1.65, 1.47], [.25, 1.47], [.65, 1.3], [1.15, .96]] },
  suv: { L: 4.75, W: 1.94, roof: 1.78, top: [[-2.36, .45], [-2.4, .75], [-2.36, 1.08], [-2.25, 1.13], [1.2, 1.13], [1.95, 1.06], [2.3, .92], [2.4, .7], [2.36, .45]],
    cab: [[-2.3, 1.13], [-2.24, 1.6], [-2.0, 1.78], [.7, 1.78], [1.05, 1.55], [1.5, 1.13]] },
  van: { L: 5.05, W: 1.98, roof: 2.12, top: [[-2.52, .42], [-2.55, .8], [-2.53, 1.18], [1.65, 1.18], [2.3, 1.0], [2.52, .78], [2.53, .42]],
    cab: [[-2.53, 1.18], [-2.53, 2.05], [-2.42, 2.12], [1.0, 2.12], [1.32, 1.85], [1.78, 1.18]] },
  taxi: null,
};
STYLES.taxi = STYLES.sedan;
const PAINT = [0xe9e9e6, 0xf2f2ef, 0xb9bcbf, 0x8d9093, 0x4a4d50, 0x16181a, 0x0e0f10, 0x1d2c44, 0x6b1a1e, 0x8f2a20, 0x2f4a38, 0xc9b48c, 0x5e7d96, 0xd8d2c4];
// a lofted body: rounded cross-sections along the length, each as wide and tall as the profile says there
function loft(rings, zs, col) {
  const N = rings[0].length, pos = [], idx = [];
  for (let k = 0; k < rings.length; k++) for (const [x, y] of rings[k]) pos.push(x, y, zs[k]);
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < N; i++) { const a = k * N + i, b = k * N + (i + 1) % N, c = a + N, d = b + N; idx.push(a, b, c, b, d, c); }   // outward: the rings run anticlockwise seen from the front
  for (const [k, flip] of [[0, true], [rings.length - 1, false]]) { const ci = pos.length / 3; let cx = 0, cy = 0; for (const [x, y] of rings[k]) { cx += x / N; cy += y / N; } pos.push(cx, cy, zs[k]);
    for (let i = 0; i < N; i++) { const a = k * N + i, b = k * N + (i + 1) % N; if (flip) idx.push(ci, b, a); else idx.push(ci, a, b); } }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  g = toCreasedNormals(g.toNonIndexed(), .9); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let q = 0; q < n; q++) a.set(col, q * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
const lerpPoly = (pts, x) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], f = (x - x0) / (x1 - x0), s = f * f * (3 - 2 * f); return y0 + (y1 - y0) * (f * .5 + s * .5); } return pts[pts.length - 1][1]; };
const sq = (t, e) => Math.sign(t) * Math.pow(Math.abs(t), e);
function bodyGeo(st, lod = 0) {
  const parts = [], L = st.L, W = st.W, top = st.top, x0 = top[0][0], x1 = top[top.length - 1][0], NR = lod ? 12 : 20, NZ = lod ? 16 : 34, GZ = lod ? 10 : 22, GR = lod ? 10 : 16, WS = lod ? 9 : 18;
  const col = (g, c) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const yb = top[0][1] + .1;
  // the body below the windows
  const rings = [], zs = [];
  for (let k = 0; k <= NZ; k++) { const u = k / NZ, x = x0 + (x1 - x0) * u, edge = Math.min(u, 1 - u) * 2, yt = lerpPoly(top, x);
    const hw = W / 2 * (.8 + .2 * Math.pow(Math.min(1, edge * 3.2), .5)) * (1 - .05 * (1 - Math.min(1, edge * 6))), bot = yb + (1 - Math.min(1, edge * 5)) * .1;
    const ring = []; for (let i = 0; i < NR; i++) { const a = i / NR * Math.PI * 2, cx = Math.cos(a), sy = Math.sin(a), yc = (bot + yt) / 2, h = Math.max(.05, (yt - bot) / 2);
      const pinch = sy > 0 ? 1 - .1 * sy * sy : 1;                                    // the shoulders roll in towards the top
      ring.push([sq(cx, .32) * hw * pinch, yc + sq(sy, sy > 0 ? .45 : .3) * h]); }
    rings.push(ring); zs.push(x); }
  parts.push(loft(rings, zs, [1, 1, 1]));
  // the greenhouse: glass, narrower at the roof (tumblehome); the roof itself is painted
  const cab = st.cab, c0 = cab[0][0], c1 = cab[cab.length - 1][0], gr = [], gz = [], rr = [], rz = [];
  for (let k = 0; k <= GZ; k++) { const u = k / GZ, x = c0 + (c1 - c0) * u, base = lerpPoly(top, x) - .02, roofY = Math.max(base + .02, lerpPoly(cab, x)), hw = W / 2 - .07;
    const ring = []; for (let i = 0; i < GR; i++) { const a = i / GR * Math.PI * 2, cx = Math.cos(a), sy = Math.sin(a), f = (sy + 1) / 2, w = hw * (1 - .17 * f); ring.push([sq(cx, .35) * w, base + (roofY - base) * (sy > 0 ? sq(sy, .4) * .5 + .5 : (sy + 1) * .5)]); }
    gr.push(ring); gz.push(x);
    if (roofY > base + .3) { const rring = []; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, cx = Math.cos(a), sy = Math.sin(a); rring.push([sq(cx, .4) * (hw * .83 + .005), roofY - .045 + sq(sy, .6) * .05]); } rr.push(rring); rz.push(x); } }
  parts.push(loft(gr, gz, [.03, .035, .045]));
  if (rr.length > 2) parts.push(loft(rr, rz, [1, 1, 1]));
  const dark = [.05, .05, .055];
  for (const [z, d] of [[x1 - .03, 1], [x0 + .03, -1]]) { const b = new THREE.BoxGeometry(W - .25, .18, .12); b.translate(0, yb + .08, z); parts.push(col(b, dark)); }
  for (const [z, x] of [[L / 2 - .82, 1], [L / 2 - .82, -1], [-L / 2 + .78, 1], [-L / 2 + .78, -1]]) {
    const tyre = new THREE.CylinderGeometry(.34, .34, .23, WS); tyre.rotateZ(Math.PI / 2); tyre.translate(x * (W / 2 - .17), .34, z); parts.push(col(tyre, [.03, .03, .035]));
    const rim = new THREE.CylinderGeometry(.21, .21, .02, lod ? 7 : 14); rim.rotateZ(Math.PI / 2); rim.translate(x * (W / 2 - .05), .34, z); parts.push(col(rim, [.6, .61, .63])); }
  return merge(parts);
}
function lightGeo(st) {
  const parts = [], box = (x, y, z, sx, sy, sz, c) => { const g = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed(); g.translate(x, y, z); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(g); };
  const fz = st.L / 2 + .01, hy = st.top[st.top.length - 3][1] - .02;
  for (const s of [-1, 1]) { box(s * (st.W / 2 - .3), hy, fz - .06, .38, .12, .12, [1, .95, .82]); box(s * (st.W / 2 - .28), hy + .12, -fz + .06, .34, .12, .1, [1, .05, .03]); }
  return merge(parts);
}
function merge(list) { let n = 0; for (const g of list) n += g.attributes.position.count; const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let o = 0;
  for (const g of list) { P.set(g.attributes.position.array, o * 3); if (g.attributes.normal) N.set(g.attributes.normal.array, o * 3); C.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.computeBoundingSphere(); return g; }

// a person: torso, head and arms in one piece; each leg its own piece so it can swing
function personGeo() {
  const parts = [], add = (g, c) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(g); };
  add(new THREE.CylinderGeometry(.19, .16, .62, 8).translate(0, 1.22, 0), [1, 1, 1]);             // shirt (tinted per person)
  add(new THREE.SphereGeometry(.12, 10, 8).translate(0, 1.66, 0), [.72, .52, .4]);                 // head
  add(new THREE.SphereGeometry(.125, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.69, -.01), [.12, .09, .07]);   // hair
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(.05, .045, .58, 6).translate(s * .23, 1.2, 0), [1, 1, 1]);
  const body = merge(parts); body.computeVertexNormals();
  const leg = new THREE.CylinderGeometry(.075, .06, .9, 6).translate(0, -.45, 0).toNonIndexed(); { const n = leg.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([.2, .22, .3], i * 3); leg.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
  return { body, leg };
}

export { bodyGeo, STYLES };
export function makeLife(scene, R, opts = {}) {
  const group = new THREE.Group(); scene.add(group);
  const district = opts.district || (() => 'city');
  // ----- the drivable network: lanes on every road the traffic uses, and which road ends meet at which junction -----
  const roads = R.roads.filter(r => r.C && r.C.length > 3 && ['blvd', 'street', 'country', 'hwy'].includes(r.type));
  const info = new Map();
  for (const r of roads) {
    const C = r.C, n = C.length, two = r.type === 'blvd' || r.W >= 13;
    const lanes = r.type === 'blvd' ? [3.4, 6.5] : r.type === 'hwy' ? [r.W * .17, r.W * .38] : two ? [r.W * .15, r.W * .36] : [r.W * .25];
    info.set(r, { lanes, n, len: C[n - 1].s, closed: !!r.closed || Math.hypot(C[0].x - C[n - 1].x, C[0].z - C[n - 1].z) < 3, limit: r.type === 'hwy' ? 27 : r.type === 'country' ? 17 : r.type === 'blvd' ? 15 : 11.5 });
  }
  const ends = []; for (const r of roads) { const I = info.get(r); if (I.closed) continue; const C = r.C; ends.push({ r, e: 0, x: C[0].x, z: C[0].z }, { r, e: 1, x: C[I.n - 1].x, z: C[I.n - 1].z }); }
  const nodes = [];
  for (const e of ends) { let nd = nodes.find(n => Math.hypot(n.x - e.x, n.z - e.z) < 42); if (!nd) nodes.push(nd = { x: e.x, z: e.z, ends: [], busy: null, busyT: 0 }); nd.ends.push(e); e.node = nd; nd.x = nd.ends.reduce((s, q) => s + q.x, 0) / nd.ends.length; nd.z = nd.ends.reduce((s, q) => s + q.z, 0) / nd.ends.length; }
  const endOf = (r, e) => ends.find(q => q.r === r && q.e === e);
  // point on a road at distance s, offset sideways (positive = right of travel when dir = +1)
  const at = (r, s, off, dir, out) => {
    const I = info.get(r), C = r.C; if (I.closed) s = ((s % I.len) + I.len) % I.len; s = Math.max(0, Math.min(I.len, s));
    let lo = 0, hi = I.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (C[m].s <= s) lo = m; else hi = m; }
    const a = C[lo], b = C[hi], f = (s - a.s) / ((b.s - a.s) || 1), lx = a.lx + (b.lx - a.lx) * f, lz = a.lz + (b.lz - a.lz) * f;
    const tx = (b.x - a.x) * dir, tz = (b.z - a.z) * dir, tl = Math.hypot(tx, tz) || 1;
    out.x = a.x + (b.x - a.x) * f - lx * off * dir; out.z = a.z + (b.z - a.z) * f - lz * off * dir; out.h = a.h + (b.h - a.h) * f; out.fx = tx / tl; out.fz = tz / tl;
    out.slope = (b.h - a.h) * dir / ((b.s - a.s) || 1); return out;
  };

  // ----- instanced bodies -----
  const MAXC = opts.maxCars || 48, styles = Object.keys(STYLES);
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .32, metalness: .35 });
  const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const parkMat = bodyMat;
  const MESH = {}; for (const k of styles) { const st = STYLES[k], b = new THREE.InstancedMesh(bodyGeo(st), bodyMat, MAXC), l = new THREE.InstancedMesh(lightGeo(st), lightMat, MAXC);
    b.count = l.count = 0; b.castShadow = true; b.receiveShadow = true; b.frustumCulled = false; l.frustumCulled = false; b.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXC * 3), 3); l.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXC * 3), 3);
    group.add(b, l); MESH[k] = { b, l, st }; }

  // ----- traffic -----
  const cars = [], obstacles = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1), C3 = new THREE.Color(), P = {}, P2 = {};
  const segs = []; for (const r of roads) { const I = info.get(r); for (let s = 20; s < I.len - 20; s += 35) { at(r, s, 0, 1, P); segs.push({ r, s, x: P.x, z: P.z }); } }
  const spawn = (px, pz, camF, near) => {
    for (let tries = 0; tries < 12; tries++) {
      const sg = segs[Math.floor(rng() * segs.length)], d = Math.hypot(sg.x - px, sg.z - pz); if (d < (near ? 70 : 170) || d > 430) continue;
      if (!near && camF && ((sg.x - px) * camF.x + (sg.z - pz) * camF.z) / d > .35 && d < 300) continue;   // pop in out of sight
      const I = info.get(sg.r), dir = rng() < .5 ? 1 : -1, lane = Math.floor(rng() * I.lanes.length);
      if (cars.some(c => Math.hypot(c.x - sg.x, c.z - sg.z) < 22)) continue;
      const st = rng() < .07 ? 'taxi' : pick(['sedan', 'sedan', 'hatch', 'hatch', 'suv', 'van']), S = STYLES[st];
      const c = { st, r: sg.r, dir, lane, s: sg.s, v: I.limit * .7, state: 'road', x: sg.x, z: sg.z, y: 0, yaw: 0, pitch: 0, hw: S.W / 2, hl: S.L / 2, brake: 0, wait: 0,
        paint: st === 'taxi' ? 0xe8b923 : pick(PAINT), kick: null, age: 0, ob: null };
      place(c); c.ob = { x: c.x, z: c.z, y: c.y, yaw: c.yaw, hw: c.hw + .05, hl: c.hl + .05, hit: 0, hitV: null, mass: { sedan: 1450, taxi: 1450, hatch: 1150, suv: 2000, van: 2200 }[st], vel: { x: 0, z: 0 } }; cars.push(c); return true;
    }
    return false;
  };
  const place = c => {
    if (c.state === 'junction') { const J = c.J, t = Math.min(1, J.t), u = 1 - t;
      c.x = u * u * J.p0.x + 2 * u * t * J.p1.x + t * t * J.p2.x; c.z = u * u * J.p0.z + 2 * u * t * J.p1.z + t * t * J.p2.z; c.y = J.p0.h + (J.p2.h - J.p0.h) * t;
      const dx = 2 * u * (J.p1.x - J.p0.x) + 2 * t * (J.p2.x - J.p1.x), dz = 2 * u * (J.p1.z - J.p0.z) + 2 * t * (J.p2.z - J.p1.z); c.yaw = Math.atan2(dx, dz); c.pitch = 0; return; }
    const I = info.get(c.r); at(c.r, c.s, I.lanes[c.lane], c.dir, P); c.x = P.x; c.z = P.z; c.y = P.h; c.yaw = Math.atan2(P.fx, P.fz); c.pitch = -Math.atan(P.slope);
  };
  const toJunction = c => {
    const I = info.get(c.r), e = endOf(c.r, c.dir > 0 ? 1 : 0); if (!e) { c.dir = -c.dir; return; }
    const nd = e.node, opts2 = nd.ends.filter(q => q !== e && info.get(q.r)), next = opts2.length ? pick(opts2) : e;
    const nI = info.get(next.r), ndir = next.e === 0 ? 1 : -1, lane = Math.min(c.lane, nI.lanes.length - 1);
    at(c.r, c.s, I.lanes[c.lane], c.dir, P); const p0 = { x: P.x, z: P.z, h: P.h, fx: P.fx, fz: P.fz };
    at(next.r, next.e === 0 ? 2 : nI.len - 2, nI.lanes[lane], ndir, P2); const p2 = { x: P2.x, z: P2.z, h: P2.h };
    const d = Math.hypot(p2.x - p0.x, p2.z - p0.z), p1 = next === e ? { x: (p0.x + p2.x) / 2 + p0.fx * 9, z: (p0.z + p2.z) / 2 + p0.fz * 9 } : { x: p0.x + p0.fx * d * .5, z: p0.z + p0.fz * d * .5 };
    c.J = { p0, p1, p2, t: 0, len: Math.max(6, d * 1.15), node: nd, next, ndir, lane }; c.state = 'junction'; c.wait = 0; nd.busy = c; nd.busyT = 0;
  };
  const grid = new Map(), key = (x, z) => Math.floor(x / 30) * 1000 + Math.floor(z / 30);
  const ahead = (c, px, pz, pv) => {   // the gap to whatever is in front of this car, in metres (99 when clear)
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); let gap = 99;
    const test = (x, z, w) => { const dx = x - c.x, dz = z - c.z, along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx); if (along > 1 && along < 32 && side < 1.6 + w) gap = Math.min(gap, along - c.hl - 2.4); };
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = grid.get(key(c.x + i * 30, c.z + j * 30)); if (l) for (const o of l) if (o !== c) test(o.x, o.z, .4); }
    if (pv) test(px, pz, .6);
    return gap;
  };
  let night = 0;
  const update = (dt, player, camF, density = 1) => {
    if (dt <= 0) return; night = shared.uNight ? shared.uNight.value : 0;
    const px = player.x, pz = player.z, want = Math.round(MAXC * Math.max(0, Math.min(1, density)));
    if (want === 0 && cars.length) { for (const c of cars) if (c.J && c.J.node.busy === c) c.J.node.busy = null; cars.length = 0; }   // the road is closed for a run
    // keep the count up near the player, drop cars that are far away
    for (let i = cars.length - 1; i >= 0; i--) { const c = cars[i], d = Math.hypot(c.x - px, c.z - pz); if (d > 520 || (c.state === 'wreck' && c.age > 25 && d > 60)) { if (c.J && c.J.node.busy === c) c.J.node.busy = null; cars.splice(i, 1); } }
    let n = 0; while (cars.length < want && n++ < 4) if (!spawn(px, pz, camF, cars.length < want * .5 && !update.filled)) break;
    if (cars.length >= want * .9) update.filled = true;
    grid.clear(); for (const c of cars) { const k = key(c.x, c.z); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(c); }
    for (const nd of nodes) if (nd.busy) { nd.busyT += dt; if (nd.busyT > 6 || !cars.includes(nd.busy)) nd.busy = null; }
    for (const c of cars) {
      c.age += dt;
      if (c.ob.hit) {   // hit: carry on with its own momentum plus the shove the impulse gave it, spinning about its centre
        const o = c.ob, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), base = c.state === 'wreck' ? c.kick : { vx: fx * c.v, vz: fz * c.v, spin: 0 };
        c.state = 'wreck'; c.kick = { vx: base.vx + (o.dv ? o.dv.x : 0), vz: base.vz + (o.dv ? o.dv.z : 0), spin: base.spin + (o.dw || 0) }; o.dv = null; o.dw = 0; o.hit = 0; c.age = 0; if (c.J && c.J.node.busy === c) c.J.node.busy = null; if (opts.onHit) opts.onHit(c); }
      if (c.state === 'wreck') { const k = c.kick, sp = Math.hypot(k.vx, k.vz); c.x += k.vx * dt; c.z += k.vz * dt; c.yaw += k.spin * dt;
        // tyres scrub it to a stop: about 0.7 g of friction, and the spin dies faster
        const dec = Math.min(sp, 7 * dt); if (sp > 1e-3) { k.vx -= k.vx / sp * dec; k.vz -= k.vz / sp * dec; } k.spin *= Math.exp(-dt * 2.2); c.brake = 1; c.ob.vel.x = k.vx; c.ob.vel.z = k.vz; continue; }
      const I = info.get(c.r);
      // target speed: the limit, slower in bends and before a junction, and never into the car in front
      let target = I.limit;
      if (c.state === 'road') {
        at(c.r, c.s + c.dir * 18, I.lanes[c.lane], c.dir, P2); const turn = Math.abs(Math.atan2(Math.sin(Math.atan2(P2.fx, P2.fz) - c.yaw), Math.cos(Math.atan2(P2.fx, P2.fz) - c.yaw)));
        target = Math.min(target, I.limit * (1 - Math.min(.6, turn * 1.5)));
        const toEnd = c.dir > 0 ? I.len - c.s : c.s;
        if (!I.closed && toEnd < 22) { target = Math.min(target, 4 + toEnd * .4); const e = endOf(c.r, c.dir > 0 ? 1 : 0);
          if (e && e.node.busy && e.node.busy !== c && toEnd < 9) { target = 0; c.wait += dt; if (c.wait > 5) { e.node.busy = null; c.wait = 0; } } }
      }
      const gap = ahead(c, px, pz, player.inCar !== false);
      if (gap < 30) target = Math.min(target, Math.max(0, gap * .6));
      const acc = target > c.v ? 2.4 : -7; c.brake = target < c.v - .5 ? 1 : 0;
      c.v = Math.max(0, c.v + Math.max(-7 * dt, Math.min(2.4 * dt, (target - c.v) * 2 * dt))); void acc;
      if (c.state === 'road') {
        c.s += c.v * dt * c.dir;
        if (I.closed) c.s = ((c.s % I.len) + I.len) % I.len;
        else if ((c.dir > 0 && c.s >= I.len - 2) || (c.dir < 0 && c.s <= 2)) { const e = endOf(c.r, c.dir > 0 ? 1 : 0); if (!e || !e.node.busy || e.node.busy === c) toJunction(c); else c.s = c.dir > 0 ? I.len - 2 : 2; }
      } else {
        const J = c.J; J.t += c.v * dt / J.len;
        if (J.t >= 1) { const nI = info.get(J.next.r); c.r = J.next.r; c.dir = J.ndir; c.lane = J.lane; c.s = J.next.e === 0 ? 2 : nI.len - 2; c.state = 'road'; if (J.node.busy === c) J.node.busy = null; c.J = null; }
      }
      place(c);
    }
    // obstacles for the player's car, and the instances
    obstacles.length = 0;
    const counts = {}; for (const k of styles) counts[k] = 0;
    for (const c of cars) {
      const o = c.ob; o.x = c.x; o.z = c.z; o.y = c.y; o.yaw = c.yaw; if (c.state !== 'wreck') { o.vel.x = Math.sin(c.yaw) * c.v; o.vel.z = Math.cos(c.yaw) * c.v; } obstacles.push(o);
      if (Math.hypot(c.x - px, c.z - pz) > 460) continue;
      const m = MESH[c.st], i = counts[c.st]++;
      E.set(c.pitch, c.yaw, 0, 'YXZ'); Q.setFromEuler(E); M.compose(V.set(c.x, c.y + .02, c.z), Q, S1);
      m.b.setMatrixAt(i, M); m.l.setMatrixAt(i, M); m.b.setColorAt(i, C3.setHex(c.paint));
      const k = .04 + night * 1.15 + c.brake * .9; m.l.setColorAt(i, C3.setRGB(k, k, k));
    }
    for (const k of styles) { const m = MESH[k]; m.b.count = m.l.count = counts[k]; m.b.instanceMatrix.needsUpdate = m.l.instanceMatrix.needsUpdate = true; if (m.b.instanceColor) m.b.instanceColor.needsUpdate = true; if (m.l.instanceColor) m.l.instanceColor.needsUpdate = true; }
  };

  // ----- parked cars: both sides of the city streets, static, solid, split into cells for culling -----
  const parked = [], LOD1 = {}; {
    for (const r of R.roads) { if (!r.C || r.type !== 'street') continue; const C = r.C, len = C[C.length - 1].s;
      for (const side of [-1, 1]) for (let s = 12; s < len - 12; s += 5.6 + rng() * 1.6) {
        if (rng() < .45) continue; at(r, s, 0, 1, P); const k = district(P.x, P.z); if (k === 'villa' || k === 'core') continue;
        // Beirut style: two wheels up on the pavement
        const off = r.W / 2 + .85, x = P.x - P.fz * off * side, z = P.z + P.fx * off * side;
        const st = pick(['sedan', 'sedan', 'hatch', 'hatch', 'suv', 'van']), h = heightAt(x + (-P.fz) * side * .8, z + P.fx * side * .8);
        if (Math.abs(h - P.h) > .8) continue;
        parked.push({ st, x, z, y: Math.max(h, P.h - .02), yaw: Math.atan2(P.fx, P.fz) + (side > 0 ? 0 : Math.PI), paint: pick(PAINT) });
      } }
    const cells = new Map();
    for (const p of parked) { const S = STYLES[p.st]; addSolidBox(p.x, p.z, S.W / 2, S.L / 2, Math.cos(p.yaw), -Math.sin(p.yaw), p.y - .5, p.y + S.roof); const k = Math.floor((p.x + 2000) / 300) * 64 + Math.floor((p.z + 2000) / 300); let c = cells.get(k); if (!c) cells.set(k, c = { list: [], x: 0, z: 0 }); c.list.push(p); c.x += p.x; c.z += p.z; }
    for (const c of cells.values()) { c.x /= c.list.length; c.z /= c.list.length; c.meshes = [];
      for (const st of styles) { const l = c.list.filter(p => p.st === st); if (!l.length) continue; const im = new THREE.InstancedMesh(LOD1[st] || (LOD1[st] = bodyGeo(STYLES[st], 1)), parkMat, l.length); im.castShadow = true; im.receiveShadow = true;
        l.forEach((p, i) => { E.set(0, p.yaw, 0); Q.setFromEuler(E); M.compose(V.set(p.x, p.y + .02, p.z), Q, S1); im.setMatrixAt(i, M); im.setColorAt(i, C3.setHex(p.paint)); p.im = im; p.i = i; p.M = M.clone(); }); im.computeBoundingSphere(); group.add(im); c.meshes.push(im); } }
    parked.cells = [...cells.values()];
  }
  // LOD 0: the parked cars closest to you swap to the full-detail body
  const NEAR0 = 60, LOD0 = {}; for (const st of styles) { const m = new THREE.InstancedMesh(MESH[st].b.geometry, parkMat, NEAR0); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(NEAR0 * 3), 3); group.add(m); LOD0[st] = m; }
  let lod0 = [];
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const cullParked = (px, pz) => {
    for (const c of parked.cells) { const v = Math.hypot(c.x - px, c.z - pz) < 360; for (const m of c.meshes) m.visible = v; }
    for (const p of lod0) { p.im.setMatrixAt(p.i, p.M); p.im.instanceMatrix.needsUpdate = true; }
    lod0 = parked.filter(p => Math.abs(p.x - px) < 75 && Math.abs(p.z - pz) < 75 && Math.hypot(p.x - px, p.z - pz) < 75).sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz)).slice(0, NEAR0);
    const n = {}; for (const st of styles) n[st] = 0;
    for (const p of lod0) { const m = LOD0[p.st], i = n[p.st]++; m.setMatrixAt(i, p.M); m.setColorAt(i, C3.setHex(p.paint)); p.im.setMatrixAt(p.i, ZERO); p.im.instanceMatrix.needsUpdate = true; }
    for (const st of styles) { LOD0[st].count = n[st]; LOD0[st].instanceMatrix.needsUpdate = true; LOD0[st].instanceColor.needsUpdate = true; }
  };

  // ----- people on the pavements -----
  const MAXP = opts.maxPeds || 70, pg = personGeo(), pMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 });
  const pBody = new THREE.InstancedMesh(pg.body, pMat, MAXP), pLegL = new THREE.InstancedMesh(pg.leg, pMat, MAXP), pLegR = new THREE.InstancedMesh(pg.leg, pMat, MAXP);
  for (const m of [pBody, pLegL, pLegR]) { m.count = 0; m.frustumCulled = false; m.castShadow = true; group.add(m); }
  pBody.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 3), 3); pLegL.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 3), 3); pLegR.instanceColor = pLegL.instanceColor;
  const SHIRT = [0xe8e4dc, 0x2b3a55, 0x7a2e2a, 0x3d5a40, 0x1a1a1c, 0xc7a77a, 0x5b6f86, 0xb5532d, 0xd9d4c7, 0x6a4c7c], TROUSER = [0x23262d, 0x3a3d45, 0x2c3b52, 0x5d5446, 0x1b1c1f, 0x8a7d66];
  const walkSegs = segs.filter(s => s.r.type === 'street' || s.r.type === 'blvd').filter(s => { const k = district(s.x, s.z); return k !== 'villa'; });
  const peds = [];
  const spawnPed = (px, pz, camF, near) => {
    for (let t = 0; t < 10; t++) { const sg = walkSegs[Math.floor(rng() * walkSegs.length)]; if (!sg) return; const d = Math.hypot(sg.x - px, sg.z - pz); if (d < (near ? 30 : 90) || d > 260) continue;
      if (!near && camF && ((sg.x - px) * camF.x + (sg.z - pz) * camF.z) / d > .4 && d < 180) continue;
      const side = rng() < .5 ? 1 : -1, dir = rng() < .5 ? 1 : -1;
      peds.push({ r: sg.r, s: sg.s + (rng() - .5) * 30, side, dir, off: sg.r.W / 2 + 1.95 + rng() * .9, v: 1.1 + rng() * .5, ph: rng() * 6, x: sg.x, z: sg.z, y: 0, yaw: 0, dodge: 0, dx: 0, dz: 0, pause: 0,
        shirt: pick(SHIRT), legs: pick(TROUSER), h: .92 + rng() * .14 }); return; }
  };
  const updatePeds = (dt, player, camF) => {
    const px = player.x, pz = player.z, want = Math.round(MAXP * (opts.pedDensity !== undefined ? opts.pedDensity : 1));
    for (let i = peds.length - 1; i >= 0; i--) if (Math.hypot(peds[i].x - px, peds[i].z - pz) > 300) peds.splice(i, 1);
    let k = 0; while (peds.length < want && k++ < 3) spawnPed(px, pz, camF, peds.length < want * .5 && !updatePeds.filled); if (peds.length >= want * .9) updatePeds.filled = true;
    let n = 0;
    for (const p of peds) {
      const I = info.get(p.r);
      if (p.pause > 0) p.pause -= dt; else { p.s += p.v * dt * p.dir; if (p.s < 4 || p.s > I.len - 4) { p.dir = -p.dir; p.pause = rng() * 2; } if (rng() < dt * .02) p.pause = 1 + rng() * 3; }
      at(p.r, p.s, p.off * p.side, 1, P);
      let x = P.x + p.dx, z = P.z + p.dz;
      // step out of the way of a car coming at you
      if (player.inCar !== false && player.speed > 3) { const ddx = x - px, ddz = z - pz, d = Math.hypot(ddx, ddz), fx = player.fx, fz = player.fz;
        if (d < 9 && (ddx * fx + ddz * fz) > -1) { const side = (ddx * fz - ddz * fx) >= 0 ? 1 : -1; p.dx += fz * side * 9 * dt; p.dz += -fx * side * 9 * dt; p.dodge = 1.2; } }
      if (p.dodge > 0) p.dodge -= dt; else { p.dx *= Math.exp(-dt * .8); p.dz *= Math.exp(-dt * .8); }
      p.x = x; p.z = z; p.y = heightAt(x, z) + .02; p.yaw = Math.atan2(P.fx * p.dir, P.fz * p.dir);
      if (Math.hypot(x - px, z - pz) > 240) continue;
      const moving = p.pause <= 0 ? 1 : 0; p.ph += dt * p.v * 5.5 * moving; const sw = Math.sin(p.ph) * .5 * moving;
      E.set(0, p.yaw, 0); Q.setFromEuler(E); M.compose(V.set(x, p.y + Math.abs(Math.cos(p.ph)) * .03 * moving, z), Q, V2.set(p.h, p.h, p.h)); pBody.setMatrixAt(n, M); pBody.setColorAt(n, C3.setHex(p.shirt));
      for (const [mesh, s] of [[pLegL, 1], [pLegR, -1]]) { E.set(sw * s, p.yaw, 0, 'YXZ'); Q.setFromEuler(E); const ox = Math.cos(p.yaw) * .1 * s, oz = -Math.sin(p.yaw) * .1 * s; M.compose(V.set(x + ox * p.h, p.y + .92 * p.h, z + oz * p.h), Q, V2.set(p.h, p.h, p.h)); mesh.setMatrixAt(n, M); }
      pLegL.setColorAt(n, C3.setHex(p.legs)); n++;
      if (n >= MAXP) break;
    }
    for (const m of [pBody, pLegL, pLegR]) { m.count = n; m.instanceMatrix.needsUpdate = true; } pBody.instanceColor.needsUpdate = true; pLegL.instanceColor.needsUpdate = true;
  };
  const V2 = new THREE.Vector3();

  return {
    group, cars, obstacles, parked, peds, nodes,
    update(dt, player, camF, density = 1) { update(dt, player, camF, density); updatePeds(dt, player, camF); if ((update.f = (update.f || 0) + 1) % 20 === 0) cullParked(player.x, player.z); },
    setMax(n) { /* density is passed to update */ },
    stats: () => ({ traffic: cars.length, parked: parked.length, people: peds.length, junctions: nodes.length }),
  };
}
