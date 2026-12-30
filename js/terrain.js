// Coastal map: a heightfield generated at load. Sea along the south and east, a beach in the west and the bay,
// cliffs in the east, a city plain, a mountain to the north-west and a river running from its foot to the sea.
// The roads are graded into it afterwards (stampRoads), then it becomes chunked meshes, water and vegetation.
import * as THREE from 'three';
import { TEX } from './mats.js';
import { shared } from './env.js';
import { makeTrees, plant } from './trees.js';
import { addSolidCircle, W } from './data.js';
import { SCAN, plantScan } from './scantrees.js';

export const T = { C: 4, N: 1000, X0: -2000, Z0: -2000, h: null, nat: null, water: null };
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function hash(i, j, s) { const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); }
function vnoise(x, y, s) { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s); return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy; }
export function fbm(x, y, s = 0, o = 4) { let t = 0, a = 1, n = 0, f = 1; for (let k = 0; k < o; k++) { t += a * (vnoise(x * f, y * f, s + k * 13) - .5); n += a; a *= .5; f *= 2.03; } return t / n * 2; }
const ridged = (x, y, s) => { let t = 0, a = 1, f = 1, n = 0; for (let k = 0; k < 5; k++) { t += a * (1 - Math.abs(vnoise(x * f, y * f, s + k * 7) * 2 - 1)); n += a; a *= .5; f *= 2.1; } return t / n; };

// ---- shape of the land ----
// One stretch of coast seen from the sea: a marina bay in the west, a cliff headland, a small cove, a second, higher
// headland with the lighthouse, and the harbour bay of Porto in the east. Behind it all the land climbs fast into
// the mountain, which the road reaches at the end.
const G = (x, c, s) => Math.exp(-(((x - c) / s) ** 2));
export const coastZ = x => 1230 + 26 * Math.sin(x / 140 + 1) + 12 * Math.sin(x / 53)
  - 150 * G(x, -1480, 270) + 210 * G(x, -880, 210) - 120 * G(x, -260, 140) + 240 * G(x, 400, 240) - 190 * G(x, 1180, 280) + 140 * G(x, 1820, 260);
export const eastX = () => 9000;                 // no east coast on this map
export const riverX = () => 9000;                // and no river
export const VILLAGES = [{ name: 'Marina', x: -1560, z: 1010, r: 260, h: 4.5 }, { name: 'Porto', x: 1170, z: 890, r: 240, h: 5.5 }];
export const SUMMIT = { x: 1180, z: -1480 };
export const cliffK = x => Math.min(1, G(x, -880, 230) * 1.15 + G(x, 400, 270) * 1.2 + G(x, 1820, 300));
export function landDist(x, z) { return coastZ(x) - z; }   // metres inland from the shore (negative at sea)
// natural ground, before the roads
export function natural(x, z) {
  const d = landDist(x, z), k = cliffK(x);
  // the climb inland: a narrow coastal shelf, then the mountain
  const dm = Math.max(0, d);
  let h = 3 + dm * .05 + 330 * sstep(100, 2500, dm) * (.62 + .55 * ridged(x / 1100, z / 800, 5)) + 40 * sstep(300, 1500, dm) * fbm(x / 380, z / 380, 6, 4);
  h += Math.min(1, dm / 300) * 9 * fbm(x / 210, z / 210, 3, 4);
  h += 190 * sstep(500, 2600, dm) * G(x, SUMMIT.x, 650) * G(z, SUMMIT.z, 560);           // the peak the road climbs
  // headlands: a high shelf ending in a sheer drop to the water
  const top = 46 + 22 * k + 10 * fbm(x / 90, z / 90, 8, 3);
  if (k > .02 && d > -6) h = h * (1 - k) + Math.max(h, top * sstep(-4, 22, d) + dm * .05) * k;
  // the bays: beaches and flat ground for the villages
  for (const v of VILLAGES) { const r = Math.hypot(x - v.x, (z - v.z) * 1.15), w = 1 - sstep(v.r * .55, v.r, r); if (w > 0 && d > 0) h = h * (1 - w) + (v.h + Math.min(dm, 160) * .012 + 1.2 * fbm(x / 60, z / 60, 4, 2)) * w; }
  if (d < 60 && d > 0) { const beach = .5 + d * .045; h = h * (1 - (1 - k) * (1 - sstep(10, 60, d))) + beach * (1 - k) * (1 - sstep(10, 60, d)); }
  if (d <= 0) h = Math.min(h, .4 + d * (.07 + .25 * k) - .9 * sstep(0, -25, d));   // under the water: shelving gently at beaches, steeply under cliffs
  return Math.max(-40, h);
}
// the river's water level: a little below the valley floor it runs through, falling steadily to the sea
export const RIVER0 = -1150;   // the spring, at the foot of the mountain
const RW_OFF = 1; const RW = RW_OFF ? [0, 0] : (() => { const raw = []; for (let z = -2100; z <= 1400; z += 10) raw.push(Math.max(.2, natural(riverX(z), z) - 2.4));
  const a = raw.slice(); for (let i = 1; i < a.length; i++) a[i] = Math.min(a[i], a[i - 1]);       // never rises downstream, never above the floor
  return a.map((_, i) => { let s = 0, n = 0; for (let k = -6; k <= 6; k++) { const v = a[i + k]; if (v !== undefined) { s += v; n++; } } return Math.min(raw[i], s / n); }); })();
function riverWater(z) { const f = (Math.max(-2100, Math.min(1400, z)) + 2100) / 10, i = Math.min(RW.length - 2, Math.floor(f)), u = f - i; return RW[i] * (1 - u) + RW[i + 1] * u; }
export function riverCarve(x, z, h) {
  return h;
  if (z < RIVER0 - 120) return h;
  const grow = sstep(RIVER0 - 120, RIVER0 + 120, z), d = Math.abs(x - riverX(z)), w = 2 + 11 * grow, bank = 8 + 14 * grow;
  if (d > w + bank) return h;
  const wl = riverWater(z) + 2 * (1 - grow), bed = wl - .6 - 2.6 * grow;
  const t = sstep(w + bank, w, d);
  const target = d < w ? bed + (wl - bed) * (d / w) ** 3 * .6 : wl + .4 + (h - wl - .4) * (1 - t);
  return d < w ? Math.min(h, target) : Math.min(h, target);
}

export function generate() {
  const { N, C, X0, Z0 } = T, H = new Float32Array(N * N), NAT = new Float32Array(N * N), WAT = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = X0 + (i + .5) * C, z = Z0 + (j + .5) * C, n = natural(x, z), k = j * N + i;
    NAT[k] = n; H[k] = riverCarve(x, z, n);
    WAT[k] = z > RIVER0 && Math.abs(x - riverX(z)) < 15 && landDist(x, z) > -20 ? riverWater(z) : -1e3;
  }
  T.h = H; T.nat = NAT; T.water = WAT; return T;
}
export function sample(A, x, z) {
  const { N, C, X0, Z0 } = T; let fx = (x - X0) / C - .5, fz = (z - Z0) / C - .5;
  fx = Math.max(0, Math.min(N - 1.001, fx)); fz = Math.max(0, Math.min(N - 1.001, fz));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * N + i;
  return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + N] * (1 - u) + A[k + N + 1] * u) * v;
}
export const heightAt = (x, z) => sample(T.h, x, z);
export const naturalAt = (x, z) => natural(x, z);        // exact, used for road profiles (ignores the river, so roads bridge it)
export const waterAt = (x, z) => { const w = sample(T.water, x, z); return w > -100 ? riverWater(z) : (landDist(x, z) < 0 ? 0 : -1e3); };

// roads press themselves into the ground: flat under the road, cut and fill blending out over the verge.
// Raised parts (viaduct, bridges) leave the ground alone.
export function stampRoads(R) {
  const { N, C, X0, Z0 } = T, D = new Float32Array(N * N).fill(1e9), HR = new Float32Array(N * N), HW = new Float32Array(N * N), RA = new Uint8Array(N * N), RID = new Int32Array(N * N).fill(-1); let rid = -1;
  const stamp = (x, z, h, hw, reach, raised = 0) => {
    const r = hw + reach, i0 = Math.floor((x - r - X0) / C), i1 = Math.floor((x + r - X0) / C), j0 = Math.floor((z - r - Z0) / C), j1 = Math.floor((z + r - Z0) / C);
    for (let j = Math.max(0, j0); j <= Math.min(N - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i++) {
      const cx = X0 + (i + .5) * C, cz = Z0 + (j + .5) * C, d = Math.hypot(cx - x, cz - z) - hw, k = j * N + i;
      const other = RID[k] !== rid, win = raised ? d < D[k] && !(other && D[k] < 0 && !RA[k]) : d < D[k] || (other && RA[k] && d < 0);   // a road on the ground beats a bridge passing over it
      if (win) { D[k] = d; HR[k] = h; HW[k] = hw; RA[k] = raised; RID[k] = rid; }
    }
  };
  for (const r of R.roads) { if (!r.C) continue; rid = R.roads.indexOf(r); for (const c of r.C) { if (c.raised) { stamp(c.x, c.z, c.h, r.W / 2 + 2.5, 6, 1); continue; } const dh = Math.abs(c.h - heightAt(c.x, c.z)), reach = Math.min(42, Math.max(r.e && r.e.grade ? 42 : 24, 20 + dh * 2.2)); stamp(c.x, c.z, c.h, r.W / 2 + 2.5, reach); } }
  rid = -2; for (const p of R.plates) for (const q of p.poly) stamp(q[0], q[1], p.h, 2, 22), stamp((q[0] + p.x) / 2, (q[1] + p.z) / 2, p.h, 6, 22);
  for (const p of R.plates) stamp(p.x, p.z, p.h, 14, 22);
  const H = T.h;
  for (let k = 0; k < N * N; k++) {
    if (D[k] > 42 || RA[k]) continue;   // under a bridge the ground stays as it was
    const reach = D[k] > 24 || HW[k] < 4.5 ? 42 : 24, a = 1 - sstep(1.5, reach, D[k]), target = HR[k] - .14;
    H[k] = H[k] + (target - H[k]) * a;
    const x = X0 + (k % N + .5) * C, z = Z0 + (Math.floor(k / N) + .5) * C; H[k] = riverCarve(x, z, H[k]);   // roads bridge the river, never dam it
  }
}

// ---------- meshes ----------
function terrainMaterial(low) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95 });
  m.polygonOffset = true; m.polygonOffsetFactor = low ? 3 : 1; m.polygonOffsetUnits = low ? 6 : 2;   // the ground always loses a depth tie with a road
  m.onBeforeCompile = s => {
    for (const k of ['grassC', 'dirtC', 'sandC', 'sandstoneC', 'grassN', 'paversC', 'concreteC', 'groundC', 'rockC', 'forestC']) s.uniforms[k] = TEX[k]; s.uniforms.uUrban = shared.uUrban;
    s.uniforms.uWet = shared.uWet;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D grassC, dirtC, sandC, sandstoneC, grassN, paversC, concreteC, uUrban, groundC, rockC, forestC; uniform float uWet; varying vec3 vWP; varying vec3 vWN;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }`)
    .replace('#include <map_fragment>', `
      vec2 uv = vWP.xz * .18;
      float slope = 1. - clamp(vWN.y, 0., 1.), y = vWP.y;
      // domain warping: the noise is looked up at a position that is itself pushed around by noise, so the patches of
      // dry and green grass curl and flow like real ground instead of sitting in round blobs
      vec2 dq = vWP.xz * .012; vec2 dw = vec2(vn(dq * 1.7 + 3.1), vn(dq * 1.7 + 8.3)); vec2 dw2 = vec2(vn(dq * 3.1 + dw * 2. + 1.7), vn(dq * 3.1 + dw * 2. + 5.2));
      float n1 = vn(dq + dw2 * 1.8), n2 = vn(vWP.xz * .05 + dw * 1.4);
      vec3 grass = texture2D(grassC, uv).rgb * mix(vec3(.82, .95, .7), vec3(1.05, 1., .82), n1);
      vec3 dry = texture2D(grassC, uv * .7).rgb * vec3(1.15, 1.02, .72);
      grass = mix(grass, dry, smoothstep(.45, .8, n1 * .7 + n2 * .3) * .6 + smoothstep(250., 520., y) * .3);
      // photographed meadow and forest floor laid over the grass at two scales, so the ground isn't a flat green carpet
      vec3 meadow = texture2D(groundC, vWP.xz * .045).rgb * .5 + texture2D(groundC, vWP.xz * .011 + .3).rgb * .5;
      vec3 floor_ = texture2D(forestC, vWP.xz * .12).rgb;
      grass = mix(grass, meadow * vec3(1.02, 1.03, .92), smoothstep(.25, .75, n2 * .6 + n1 * .5) * .75 + .1);   // dry earth and pebbles in drifts between the grassy patches
      grass = mix(grass, floor_, smoothstep(40., 110., y) * (1. - smoothstep(430., 520., y)) * .5);
      // clumps a few metres across, lighter and darker, so a field keeps its texture far past where the photo blurs out
      { float clump = vn(vWP.xz * .21 + dw * 3.) * .6 + vn(vWP.xz * .83 + dw2) * .4; grass *= (.76 + .4 * clump) * vec3(.94, .97, .9); }
      // triplanar mapping for rock: cliffs take the texture from the side, so steep faces aren't smeared
      vec3 tw = pow(abs(normalize(vWN)), vec3(4.)); tw /= tw.x + tw.y + tw.z;
      vec3 rockT = texture2D(rockC, vWP.zy * .045).rgb * tw.x + texture2D(rockC, vWP.xz * .035).rgb * tw.y + texture2D(rockC, vWP.xy * .045).rgb * tw.z;
      vec3 dirt = texture2D(dirtC, uv).rgb, sand = texture2D(sandC, uv * .8).rgb * vec3(1.06, 1.02, .94), rock = mix(texture2D(sandstoneC, vWP.xz * .06 + vWP.y * .03).rgb * vec3(.82, .8, .78), rockT, .75);
      vec3 c = mix(grass, dirt, smoothstep(.55, .75, n2) * .55);
      c = mix(c, dirt * .92, smoothstep(.32, .55, slope + n2 * .1) * .6);
      c = mix(c, grass * vec3(.86, .92, .8), smoothstep(380., 520., y) * .5);
      c = mix(c, rock, clamp(smoothstep(.55, .8, slope + n2 * .12) + smoothstep(470., 590., y + n1 * 60.) * smoothstep(.45, .7, n2 + n1 * .3) * .75, 0., 1.));
      c = mix(c, sand, smoothstep(3.2, 1.6, y + n2 * .8) * (1. - smoothstep(.3, .6, slope)));
      // the city: pavements, squares and yards paved in stone, with some concrete and wear
      { float urb = smoothstep(.3, .65, texture2D(uUrban, (vWP.xz + 2000.) / 4000.).r) * (1. - smoothstep(.35, .6, slope));
        vec3 pave = texture2D(paversC, vWP.xz * .62).rgb * vec3(1.05, 1.02, .97) * (.8 + .35 * texture2D(concreteC, vWP.xz * .021).r), conc = texture2D(concreteC, vWP.xz * .14).rgb * .9;
        c = mix(c, mix(pave, conc, smoothstep(.55, .75, n2)) * (.9 + .2 * n1), urb); }
      c = mix(c, sand * .55, smoothstep(.6, -.4, y));                                    // wet sand and the sea floor
      c *= 1. - uWet * .25;
      diffuseColor.rgb = c;`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.95, .55, uWet);');
  };
  return m;
}
export function buildTerrainMeshes(scene) {
  const { N, C, X0, Z0, h: H } = T, group = new THREE.Group(); scene.add(group);
  const near = [], CH = 32, mN = terrainMaterial(false), mF = terrainMaterial(true);
  const mk = (i0, j0, cells, step, lower) => {
    const n = cells / step + 1, pos = new Float32Array(n * n * 3), idx = [];
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const i = Math.min(N - 1, i0 + a * step), j = Math.min(N - 1, j0 + b * step), k = (b * n + a) * 3;
      pos[k] = X0 + (i + .5) * C; pos[k + 1] = H[j * N + i] - lower; pos[k + 2] = Z0 + (j + .5) * C; }
    for (let b = 0; b < n - 1; b++) for (let a = 0; a < n - 1; a++) { const p = b * n + a; idx.push(p, p + n, p + 1, p + 1, p + n, p + n + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  };
  for (let j = 0; j < N - 1; j += CH) for (let i = 0; i < N - 1; i += CH) {
    const m = new THREE.Mesh(mk(i, j, Math.min(CH, N - 1 - i) - (Math.min(CH, N - 1 - i) % 1), 1, 0), mN); m.receiveShadow = true; m.castShadow = false; m.visible = false;
    m.userData.c = new THREE.Vector2(X0 + (i + CH / 2) * C, Z0 + (j + CH / 2) * C); group.add(m); near.push(m);
  }
  const FAR = 128; for (let j = 0; j < N - 1; j += FAR) for (let i = 0; i < N - 1; i += FAR) { const cells = Math.min(FAR, N - 1 - i), cz = Math.min(FAR, N - 1 - j), c = Math.min(cells, cz); const m = new THREE.Mesh(mk(i, j, Math.floor(c / 4) * 4, 4, .35), mF); m.receiveShadow = true; group.add(m); }
  { const S = 64, n = Math.ceil(14000 / S) + 1, pos = new Float32Array(n * n * 3), idx = [];
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const x = -7000 + a * S, z = -7000 + b * S, k = (b * n + a) * 3, inside = Math.abs(x) < 1990 && Math.abs(z) < 1990;
      const rim = Math.max(Math.abs(x), Math.abs(z)) > 1880; pos[k] = x; pos[k + 1] = inside ? Math.min(natural(x, z), sample(H, x, z)) - (rim ? 3 : 6) : natural(x, z) - .6; pos[k + 2] = z; }
    for (let b = 0; b < n - 1; b++) for (let a = 0; a < n - 1; a++) { const p = b * n + a; idx.push(p, p + n, p + 1, p + 1, p + n, p + n + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const sk = new THREE.Mesh(g, mF); sk.receiveShadow = true; group.add(sk); }
  const update = (x, z) => { for (const m of near) m.visible = Math.hypot(m.userData.c.x - x, m.userData.c.y - z) < 900; };
  return { group, update };
}

// sea and river: one water material, normals from two drifting noise maps, shallow water turquoise and clear
export function buildWater(scene, normalTex) {
  const depthTex = (() => { const n = 256, d = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d[j * n + i] = sample(T.h, -2000 + (i + .5) * 4000 / n, -2000 + (j + .5) * 4000 / n);
    const t = new THREE.DataTexture(d, n, n, THREE.RedFormat, THREE.FloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; })();
  const mat = new THREE.MeshPhysicalMaterial({ color: 0x0d4d63, roughness: .1, metalness: 0, transparent: true, opacity: .92, ior: 1.33, clearcoat: 0, envMapIntensity: .55 });
  const U = { uT: shared.uTime, uN: { value: normalTex }, uD: { value: depthTex } };
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uT; uniform sampler2D uN, uD; varying vec3 vWP; float wDepth;')
      .replace('#include <map_fragment>', `
        vec2 duv = (vWP.xz + 2000.) / 4000.; float ground = texture2D(uD, duv).r; if (any(lessThan(duv, vec2(.002))) || any(greaterThan(duv, vec2(.998)))) ground = min(ground, -2. - length(max(abs(vWP.xz) - 2000., 0.)) * .05);
        #ifdef SEA
        if (ground > vWP.y + 1.5) discard;   // under dry land: never let the sea plane fight the terrain for depth far away
        #endif
        wDepth = max(0., vWP.y - ground);
        float shallow = exp(-wDepth * .28);
        #ifdef SEA
        diffuseColor.rgb = mix(vec3(.012, .09, .15), vec3(.1, .37, .39), shallow);
        #else
        diffuseColor.rgb = mix(vec3(.025, .06, .05), vec3(.13, .16, .1), shallow);   // a river: dark, green-brown, silty
        #endif
        float foam = smoothstep(.9, 0., wDepth) * (.55 + .45 * sin(vWP.x * .35 + uT * 1.6 + sin(vWP.z * .2)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95), foam * .7);
        diffuseColor.a = mix(.55, .95, 1. - shallow);`)
      .replace('#include <normal_fragment_maps>', `
        vec2 q = vWP.xz; vec3 n1, n2;
        #ifdef SEA
        n1 = texture2D(uN, q * .021 + vec2(uT * .012, uT * .008)).xyz * 2. - 1.; n2 = texture2D(uN, q * .057 - vec2(uT * .02, -uT * .015)).xyz * 2. - 1.;
        #else
        // a flowmap for the river: the ripples are carried downstream along the river's own direction, in two phases
        // half a cycle apart that cross-fade, so they move without ever stretching
        float zz = vWP.z, dxdz = 55. / 230. * cos(zz / 230.) + 22. / 87. * cos(zz / 87.); vec2 flow = normalize(vec2(dxdz, 1.)) * 1.1;
        float side = clamp(abs(vWP.x - (-1060. + 55. * sin(zz / 230.) + 22. * sin(zz / 87.))) / 14., 0., 1.); flow *= 1. - side * side * .7;   // slower at the banks
        float ph = uT * .28, t0 = fract(ph), t1 = fract(ph + .5), w0 = 1. - abs(t0 * 2. - 1.);
        vec3 a0 = texture2D(uN, q * .06 - flow * t0 * 3.6 * .06).xyz * 2. - 1., a1 = texture2D(uN, q * .06 - flow * t1 * 3.6 * .06 + .5).xyz * 2. - 1.;
        n1 = mix(a1, a0, w0); n2 = texture2D(uN, q * .15 - flow * uT * .15 * .5).xyz * 2. - 1.; n2 *= .5;
        #endif
        vec3 nn = normalize(vec3((n1.xy + n2.xy) * .55, 1.));
        normal = normalize((viewMatrix * vec4(nn.x, nn.z, nn.y, 0.)).xyz);`);
  };
  const group = new THREE.Group(); scene.add(group);
  const seaMat = mat.clone(); seaMat.onBeforeCompile = mat.onBeforeCompile; seaMat.defines = { SEA: '' };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000, 1, 1).rotateX(-Math.PI / 2), seaMat); sea.position.y = 0; sea.renderOrder = 2; group.add(sea);
  // the river: a ribbon down its middle at the water level
  const pos = [], idx = []; let v = 0;
  for (let z = RIVER0 + 40; riverX(0) < 5000 && z <= coastZ(riverX(1100)) + 30; z += 6) {
    const x = riverX(z), dx = riverX(z + 1) - x, l = Math.hypot(dx, 1), nx = 1 / l, nz = -dx / l, wl = riverWater(z) + .02, hw = 4 + 11 * sstep(RIVER0 + 40, RIVER0 + 200, z);
    pos.push(x - nx * hw, wl, z - nz * hw, x + nx * hw, wl, z + nz * hw);
    if (v) idx.push(v - 2, v, v - 1, v - 1, v, v + 1); v += 2;
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setIndex(idx); rg.computeVertexNormals();
  const n = rg.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  const river = new THREE.Mesh(rg, mat); river.renderOrder = 2; group.add(river);
  return { group, mat, seaMat };
}

// ---------- vegetation: pines on the mountain, palms by the sea, broadleaf trees in the plain, rocks on the steep bits ----------
export function buildVegetation(scene, R, roadDistFn, parkFn = null, extra = null) {
  const rnd = (() => { let s = 12345; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const pine = [], palm = [], broad = [], rocks = [], maquis = [];
  const slopeAt = (x, z) => { const a = heightAt(x + 2, z) - heightAt(x - 2, z), b = heightAt(x, z + 2) - heightAt(x, z - 2); return Math.hypot(a, b) / 4; };
  // half the samples anywhere, half within 350 m of the road, where the player actually looks
  const RC = R.roads.flatMap(r => r.C || []);
  for (let k = 0; k < 170000; k++) {
    let x, z; if (k & 1 && RC.length) { const c = RC[Math.floor(rnd() * RC.length)], a = rnd() * 6.283, r = 6 + rnd() * rnd() * 350; x = c.x + Math.cos(a) * r; z = c.z + Math.sin(a) * r; } else { x = -1980 + rnd() * 3960; z = -1980 + rnd() * 3960; }
    if (Math.abs(x) > 1985 || Math.abs(z) > 1985) continue;
    const h = heightAt(x, z), d = landDist(x, z);
    if (h < 1.2 || d < 6) continue;
    if (Math.abs(x - riverX(z)) < 20) continue;
    const rd = roadDistFn(x, z); if (rd < 6) continue;
    const sl = slopeAt(x, z);
    if (sl > .75) { if (rnd() < .18) rocks.push([x, h, z, .8 + rnd() * 2.5]); continue; }
    // pine forest in patches over the mountain, thinning out towards the bare top; open slopes are maquis and rock
    const forest = sstep(.38, .62, vnoise(x * .0045, z * .0045, 31) * .7 + vnoise(x * .016, z * .016, 32) * .3);
    const mountain = sstep(25, 80, h) * (1 - sstep(520, 600, h)) * (.25 + .75 * forest);
    if (mountain > rnd() * 1.1 && rnd() < .6) { pine.push([x, h, z, .75 + rnd() * .7]); continue; }
    if (h > 25 && rnd() < (.22 + .25 * sstep(420, 560, h)) * (1 - forest * (1 - sstep(450, 560, h)))) { maquis.push([x, h, z, .6 + rnd() * .8]); continue; }
    if (h > 430 && rnd() < .06) { rocks.push([x, h, z, .8 + rnd() * 2.6]); continue; }
    if (h > 60 && sl > .38 && rnd() < .07) { rocks.push([x, h, z, 1 + rnd() * 3.2]); continue; }
    if (d < 120 && h < 9 && rnd() < .35) { palm.push([x, h, z, .85 + rnd() * .4]); continue; }
    const park = parkFn && parkFn(x, z);
    // woods: clumps where a slow noise says so, scattered single trees elsewhere
    const wood = sstep(.55, .72, vnoise(x * .004, z * .004, 77)) * (1 - sstep(60, 140, h));
    if (h < 140 && rnd() < (park ? .6 : .05 + wood * .55) && rd > (park ? 4 : 10)) { broad.push([x, h, z, .75 + rnd() * .6]); continue; }
    if (sl > .45 && rnd() < .04) rocks.push([x, h, z, .5 + rnd() * 1.4]);
  }
  if (extra) { pine.push(...(extra.pine || [])); palm.push(...(extra.palm || [])); broad.push(...(extra.broad || [])); }
  // palms in lines along the coastal boulevard
  for (const r of R.roads) if (r.C && r.e.palms) { let acc = 0; for (let k = 1; k < r.C.length; k++) { acc += r.C[k].s - r.C[k - 1].s; if (acc > 14) { acc = 0; const c = r.C[k]; for (const s of [-1, 1]) { const o = r.W / 2 + 2.2; palm.push([c.x + c.lx * o * s, c.h, c.z + c.lz * o * s, .95 + rnd() * .2]); } } } }
  const group = new THREE.Group(); scene.add(group);
  const wind = { value: 0 };
  const sway = m => { m.onBeforeCompile = s => { s.uniforms.uT = shared.uTime; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      float ph = instanceMatrix[3].x * .07 + instanceMatrix[3].z * .05; float k = max(0., position.y) * .012; transformed.x += sin(uT * 1.3 + ph) * k * position.y * .05; transformed.z += cos(uT * 1.1 + ph) * k * position.y * .04;
      #endif`); }; return m; };
  const inst = (geo, mat, list, shadow = true) => {
    if (!list.length) return; const im = new THREE.InstancedMesh(geo, mat, list.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3();
    list.forEach((p, i) => { q.setFromAxisAngle(up, rnd() * 6.28); M.compose(v.set(p[0], p[1] - .2, p[2]), q, s.set(p[3], p[3] * (.9 + rnd() * .25), p[3])); im.setMatrixAt(i, M); });
    im.castShadow = shadow; im.receiveShadow = true; group.add(im); return im;
  };
  // trunks and rocks are solid
  for (const [x, h, z, sc] of pine) addSolidCircle(x, z, .32 * sc, h - 1, h + 12 * sc);
  for (const [x, h, z, sc] of broad) addSolidCircle(x, z, .38 * sc, h - 1, h + 5 * sc);
  for (const [x, h, z, sc] of palm) addSolidCircle(x, z, .3 * sc, h - 1, h + 9 * sc);
  for (const [x, h, z, sc] of rocks) if (sc > .9) addSolidCircle(x, z, .8 * sc, h - 2, h + .7 * sc);
  // shrubs: under and between the trees, and scattered over the plain
  const shrubs = maquis.slice(); for (const [x, h, z] of [...broad, ...pine.filter((_, i) => i % 3 === 0)]) for (let k = 0; k < 2; k++) { const a = rnd() * 6.28, d = 2.5 + rnd() * 5, sx = x + Math.cos(a) * d, sz = z + Math.sin(a) * d; if (roadDistFn(sx, sz) > 5 && Math.abs(sx - riverX(sz)) > 18) shrubs.push([sx, heightAt(sx, sz), sz, .7 + rnd() * .7]); }
  // full models only up close; past that each tree is its baked picture, which now comes from the same model
  let kinds;
  if (SCAN.fir_tree_01_0) {
    // photo-scanned trees: fir forest on the mountain, olive / carob / windswept broadleaf on the coast and lower slopes, scanned bushes for the scrub
    kinds = [plantScan(group, pine, [{ def: SCAN.fir_tree_01_0, scale: .72, weight: 1 }, { def: SCAN.fir_tree_01_1, scale: .8, weight: 1.2 }]),
      plantScan(group, [...broad, ...palm], [{ def: SCAN.island_tree_02, scale: 1.75, weight: 1.4 }, { def: SCAN.island_tree_01, scale: 1.45, weight: 1 }, { def: SCAN.island_tree_03, scale: 1.9, weight: .7 }]),
      plantScan(group, shrubs, [{ def: SCAN.shrub_02, scale: .55, weight: 1 }], 900, false)].filter(Boolean);
  } else { const K = makeTrees(); kinds = [plant(group, K.pine, pine, 190), plant(group, K.palm, palm, 240), plant(group, K.broad, broad, 165), plant(group, K.shrub, shrubs, 85, 420)].filter(Boolean); }
  const update = (x, z, force) => { for (const k of kinds) k.update(x, z, force); };
  const rg = new THREE.IcosahedronGeometry(1, 1); { const p = rg.attributes.position; for (let i = 0; i < p.count; i++) { const f = .75 + .5 * hash(Math.round(p.getX(i) * 9), Math.round(p.getZ(i) * 9), Math.round(p.getY(i) * 9)); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * .7, p.getZ(i) * f); } rg.computeVertexNormals(); }
  if (!W.scannedRocks) inst(rg, new THREE.MeshStandardMaterial({ color: 0x8a8278, roughness: .95, map: TEX.sandstoneC && TEX.sandstoneC.value }), rocks);   // replaced by scanned boulders when they loaded
  return { group, wind, update, rocks, counts: { pine: pine.length, palm: palm.length, broad: broad.length, rocks: rocks.length } };
}
function colored(g, c) { const n = g.attributes.position.count, col = new Float32Array(n * 3), cc = new THREE.Color(c); for (let i = 0; i < n; i++) { col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b; } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g.index ? g.toNonIndexed() : g; }
function mergeG(list) { const pos = [], nor = [], col = []; for (const g of list) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); col.push(...g.attributes.color.array); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g; }
function pineGeo() {
  const parts = [colored(new THREE.CylinderGeometry(.22, .32, 4, 6).translate(0, 2, 0), 0x5b4332)];
  for (let k = 0; k < 4; k++) parts.push(colored(new THREE.ConeGeometry(3.1 - k * .62, 4.2 - k * .4, 8).translate(0, 4 + k * 2.6, 0), new THREE.Color(0x2f4a2b).offsetHSL(0, 0, k * .025)));
  return mergeG(parts);
}
function broadGeo() {
  const parts = [colored(new THREE.CylinderGeometry(.25, .38, 3.6, 6).translate(0, 1.8, 0), 0x6a4e38)];
  for (const [x, y, z, r] of [[0, 5.2, 0, 2.7], [1.3, 4.5, .4, 1.9], [-1.2, 4.6, -.5, 2], [.2, 6.2, -.9, 1.7]]) parts.push(colored(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z), 0x4f6b36));
  return mergeG(parts);
}
function palmGeo() {
  const parts = [], seg = 7, H = 8.5;
  for (let k = 0; k < seg; k++) { const y0 = k / seg * H, bend = (y0 / H) ** 2 * 1.1; parts.push(colored(new THREE.CylinderGeometry(.2 - k * .012, .26 - k * .012, H / seg + .05, 6).translate(bend, y0 + H / seg / 2, 0), 0x8a7056)); }
  for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2, g = new THREE.PlaneGeometry(.9, 4.4, 1, 4); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 2.2) / 4.4; p.setXYZ(i, p.getX(i) * (1 - t * .6), 0, t * 4.2); p.setY(i, -t * t * 1.8 + t * .6); }
    g.rotateY(a); g.translate(1.1, H, 0); g.computeVertexNormals(); parts.push(colored(g, new THREE.Color(0x3f6b2a).offsetHSL(0, 0, (k % 3) * .03))); }
  return mergeG(parts);
}
