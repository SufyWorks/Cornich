// Trees with real crowns: leaf and needle cards cut out of painted textures, bark on the trunks, crowns shaded
// darker inside and lighter at the tips, and soft normals that wrap round the crown so light falls on it as a mass.
// Near the camera each tree is the full model; further out it swaps to a light stand-in (rewritten every few frames).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { shared } from './env.js';

const rng = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(777);
function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

// ---------- painted textures ----------
function leafTex() {   // a spray of broad leaves on forking twigs, transparent around
  return canvas(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.scale(2, 2);
    g.strokeStyle = '#4a3a28'; g.lineWidth = 3; g.beginPath(); g.moveTo(128, 250); g.quadraticCurveTo(120, 150, 128, 30); g.stroke();
    g.lineWidth = 1.6; for (let k = 0; k < 7; k++) { const y = 220 - k * 26, s = k % 2 ? 1 : -1; g.beginPath(); g.moveTo(126, y); g.quadraticCurveTo(126 + s * 30, y - 10, 126 + s * (60 - k * 5), y - 34); g.stroke(); }
    for (let k = 0; k < 70; k++) {
      const t = k / 70, x = 128 + (rng() - .5) * 200 * (1 - t * .4), y = 232 - t * 205 + (rng() - .5) * 30, a = (rng() - .5) * 2.4, L = 22 + rng() * 16;
      const hue = 86 + rng() * 24, lit = 31 + rng() * 17;
      g.save(); g.translate(x, y); g.rotate(a);
      const gr = g.createLinearGradient(-L * .3, 0, L * .3, 0); gr.addColorStop(0, `hsl(${hue},45%,${lit - 7}%)`); gr.addColorStop(.5, `hsl(${hue},48%,${lit + 4}%)`); gr.addColorStop(1, `hsl(${hue},45%,${lit - 9}%)`);
      g.fillStyle = gr; g.beginPath(); g.moveTo(0, -L / 2); g.quadraticCurveTo(L * .42, 0, 0, L / 2); g.quadraticCurveTo(-L * .42, 0, 0, -L / 2); g.fill();
      g.strokeStyle = `hsla(${hue},30%,${lit + 14}%,.5)`; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -L / 2); g.lineTo(0, L / 2); g.stroke();
      g.restore();
    }
  });
}
function needleTex() {   // a pine bough seen from above: a twig with needles fanning out, drooping at the tip
  return canvas(256, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const main = x => 64 + Math.sin(x / w * 2.2) * 6;
    for (let k = 0; k < 14; k++) { const x0 = 18 + k * 16, y0 = main(x0), len = 34 - k * 1.6;
      for (const s of [-1, 1]) { const x1 = x0 + 22, y1 = y0 + s * len; g.strokeStyle = '#3d2e20'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
        for (let n = 0; n < 26; n++) { const t = n / 26, px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t, l = 9 + rng() * 6, an = Math.atan2(y1 - y0, x1 - x0) + (n % 2 ? .9 : -.9) + (rng() - .5) * .4;
          g.strokeStyle = `hsl(${105 + rng() * 25},${38 + rng() * 15}%,${16 + rng() * 14}%)`; g.lineWidth = 1.3; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(an) * l, py + Math.sin(an) * l); g.stroke(); } } }
    g.strokeStyle = '#4a3624'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, main(0)); for (let x = 0; x < w; x += 8) g.lineTo(x, main(x)); g.stroke();
  });
}
function frondTex() {   // a palm frond: a rib with long leaflets either side, tips drooping
  return canvas(128, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let k = 0; k < 64; k++) { const y = 10 + k * 7.7, t = y / h, len = 58 * Math.sin(Math.min(1, t * 1.15) * Math.PI * .92) + 6;
      for (const s of [-1, 1]) { const hue = 80 + rng() * 25, lit = 24 + rng() * 14 - t * 4; g.strokeStyle = `hsl(${hue},42%,${lit}%)`; g.lineWidth = 4.6 - t * 2;
        g.beginPath(); g.moveTo(64, y); g.quadraticCurveTo(64 + s * len * .5, y + 6, 64 + s * len, y + 16 + t * 10); g.stroke(); } }
    g.strokeStyle = '#7d6a3e'; g.lineWidth = 4; g.beginPath(); g.moveTo(64, 0); g.lineTo(64, h); g.stroke();
  });
}
function barkTex(base, dark) {
  return canvas(256, 512, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 60; k++) { const x = rng() * w; g.fillStyle = 'rgba(20,12,6,.35)'; g.fillRect(x, 0, 2 + rng() * 4, h); }
    for (let k = 0; k < 520; k++) { const x = rng() * w, y = rng() * h, l = 20 + rng() * 60; g.strokeStyle = rng() < .6 ? dark : 'rgba(255,240,220,.08)'; g.lineWidth = 1 + rng() * 3; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + (rng() - .5) * 8, y + l * .3, x + (rng() - .5) * 8, y + l * .6, x + (rng() - .5) * 6, y + l); g.stroke(); }
  });
}
function palmBarkTex() {
  return canvas(128, 256, (g, w, h) => {
    g.fillStyle = '#8b7558'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) { g.fillStyle = 'rgba(60,45,30,.55)'; g.fillRect(0, y, w, 3); for (let x = 0; x < w; x += 10) { g.fillStyle = `rgba(${150 + rng() * 40},${125 + rng() * 30},90,.35)`; g.fillRect(x, y + 4, 7, 9); } }
  });
}

// ---------- geometry helpers ----------
// every part carries position, normal, uv, colour (ambient occlusion and tint); merged into one geometry per kind
class Builder {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  add(g, col, normalFn) {   // normalFn(pos) -> normal override (crowns), or null for the part's own normals
    g = g.index ? g.toNonIndexed() : g; const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, v = new THREE.Vector3(), nn = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i); this.p.push(v.x, v.y, v.z);
      if (normalFn) normalFn(v, nn); else nn.fromBufferAttribute(N, i); this.n.push(nn.x, nn.y, nn.z);
      this.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
      const c = typeof col === 'function' ? col(v) : col; this.c.push(c.r, c.g, c.b);
    }
  }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeBoundingSphere(); return g; }
}
const white = new THREE.Color(1, 1, 1);
// a card: a quad of size w x l, its base at the origin and growing along +y, then oriented with a matrix
function card(w, l, M, segs = 1, droop = 0) {
  const g = new THREE.PlaneGeometry(w, l, 1, segs).translate(0, l / 2, 0), p = g.attributes.position;
  if (droop) for (let i = 0; i < p.count; i++) { const t = p.getY(i) / l; p.setZ(i, p.getZ(i) + droop * t * t * l); }
  g.applyMatrix4(M); g.computeVertexNormals(); return g;
}
const crownNormal = (cx, cy, cz, sx = 1, sy = 1, sz = 1, up = .35) => (v, out) => out.set((v.x - cx) / sx, (v.y - cy) / sy + up, (v.z - cz) / sz).normalize();
const shade = (cy, ry, base) => v => { const t = THREE.MathUtils.clamp((v.y - (cy - ry)) / (2 * ry), 0, 1), r = Math.hypot(v.x, v.z); return base.clone().multiplyScalar(.5 + .45 * t + Math.min(.2, r * .04)); };

function broadHi() {
  const B = new Builder(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  // trunk with a flared base
  { const g = new THREE.CylinderGeometry(.22, .34, 4.2, 10, 4, true).translate(0, 2.1, 0), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i), f = 1 + .55 * Math.max(0, .7 - y) / .7; P.setX(i, P.getX(i) * f); P.setZ(i, P.getZ(i) * f); } g.computeVertexNormals(); B.add(g, white); }
  const tips = [[0, 6.6, 0]];
  const limb = (from, dir, len, rad, depth) => {   // a branch, which forks into two smaller ones
    const g = new THREE.CylinderGeometry(rad * .6, rad, len, 6, 1, true).translate(0, len / 2, 0);
    q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); M.compose(from, q, s); g.applyMatrix4(M); B.add(g, white);
    const end = from.clone().addScaledVector(dir, len);
    if (depth === 0) { tips.push([end.x, end.y, end.z]); return; }
    for (const side of [-1, 1]) { const d2 = dir.clone().applyAxisAngle(new THREE.Vector3(rng() - .5, 0, rng() - .5).normalize(), side * (.45 + rng() * .3)); d2.y = Math.max(.15, d2.y); d2.normalize(); limb(end, d2, len * (.55 + rng() * .15), rad * .6, depth - 1); }
  };
  for (let k = 0; k < 5; k++) { const a = k / 5 * 6.28 + rng() * .5, tilt = .55 + rng() * .35; limb(new THREE.Vector3(0, 3.1 + k * .3, 0), new THREE.Vector3(Math.sin(tilt) * Math.cos(a), Math.cos(tilt), Math.sin(tilt) * Math.sin(a)), 1.7 + rng() * .6, .15, 1); }
  const leaves = new Builder(), base = new THREE.Color(1, 1, 1), cy = 5.6, ry = 2.8;
  for (const [x, y, z] of tips) for (let k = 0; k < 15; k++) {
    const d = new THREE.Vector3(rng() - .5, rng() - .25, rng() - .5).normalize().multiplyScalar(.4 + rng() * 1.1);
    M.compose(v.set(x + d.x, y + d.y, z + d.z), q.setFromEuler(e.set(rng() * 6.28, rng() * 6.28, rng() * 6.28)), s); leaves.add(card(1.8, 1.8, M), shade(cy, ry, base), crownNormal(0, cy, 0, 3.4, 2.6, 3.4));
  }
  return { trunk: B.geo(), crown: leaves.geo() };
}
export function shrubHi() {   // a low bush: a dome of leaf cards on a few stems
  const B = new Builder(), L = new Builder(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), base = new THREE.Color(1, 1, 1);
  for (let k = 0; k < 4; k++) { const g = new THREE.CylinderGeometry(.02, .04, .8, 5, 1, true).translate(0, .4, 0); g.applyMatrix4(M.compose(v.set(0, 0, 0), q.setFromEuler(e.set((rng() - .5) * .8, 0, (rng() - .5) * .8)), s)); B.add(g, white); }
  for (let k = 0; k < 22; k++) { const d = new THREE.Vector3(rng() - .5, rng() * .7, rng() - .5).normalize().multiplyScalar(.3 + rng() * .5);
    M.compose(v.set(d.x, .45 + d.y, d.z), q.setFromEuler(e.set(rng() * 6.28, rng() * 6.28, rng() * 6.28)), s); L.add(card(.9, .9, M), shade(.6, .55, base), crownNormal(0, .4, 0, 1, .7, 1)); }
  return { trunk: B.geo(), crown: L.geo() };
}
function pineHi() {
  const B = new Builder(), L = new Builder(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  const H = 13; B.add(new THREE.CylinderGeometry(.08, .36, H, 8, 1, true).translate(0, H / 2, 0), white);
  const base = new THREE.Color(1, 1, 1);
  for (let k = 0; k < 18; k++) {
    const y = 2.2 + k * .6, t = k / 18, R = 3.4 * (1 - t) + .45, n = 8 - Math.floor(t * 4);
    for (let b = 0; b < n; b++) { const a = b / n * 6.28 + k * .9 + rng() * .3;
      // a bough: a card lying almost flat, pointing outwards and down, with its tip drooping
      M.compose(v.set(0, y, 0), q.setFromEuler(e.set(0, a, 0, 'YXZ')).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 - .25 - t * .2, 0, 0))), s);
      L.add(card(1.5 + R * .25, R, M, 3, .25), v2 => base.clone().multiplyScalar(.48 + .5 * (Math.hypot(v2.x, v2.z) / (R + .3)) + t * .12), (vv, out) => out.set(vv.x, .55 + (vv.y - y) * .3, vv.z).normalize());
    }
  }
  for (const a of [0, Math.PI / 2]) { M.compose(v.set(0, H - 1.6, 0), q.setFromEuler(e.set(0, a, 0)), s); L.add(card(1.2, 2.4, M), base.clone().multiplyScalar(.9), (vv, out) => out.set(vv.x, 1, vv.z).normalize()); }
  return { trunk: B.geo(), crown: L.geo() };
}
function palmHi() {
  const B = new Builder(), L = new Builder(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  const H = 9, seg = 10; const curve = y => (y / H) ** 2 * 1.3;
  { const path = new THREE.CatmullRomCurve3(Array.from({ length: seg + 1 }, (_, k) => new THREE.Vector3(curve(k / seg * H), k / seg * H, 0)));
    const g = new THREE.TubeGeometry(path, 24, .27, 10, false), P = g.attributes.position, U = g.attributes.uv, c = new THREE.Vector3(), v2 = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) { const u = U.getX(i); path.getPointAt(u, c); v2.fromBufferAttribute(P, i).sub(c).multiplyScalar(1 - .3 * u + .25 * Math.max(0, .06 - u) / .06); P.setXYZ(i, c.x + v2.x, c.y + v2.y, c.z + v2.z); U.setXY(i, U.getY(i), u * 5); }
    g.computeVertexNormals(); B.add(g, white); }
  const top = [curve(H), H, 0], base = new THREE.Color(1, 1, 1);
  for (let k = 0; k < 16; k++) { const a = k / 16 * 6.28 + rng() * .3, up = k % 3 === 0 ? .35 : -.15 - rng() * .35;
    M.compose(v.set(top[0], top[1] - .1, top[2]), q.setFromEuler(e.set(0, a, 0, 'YXZ')).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(1.15 - up * 1.3, 0, 0))), s);
    L.add(card(2.2, 5.4, M, 6, .55), vv => base.clone().multiplyScalar(.6 + .4 * Math.min(1, Math.hypot(vv.x - top[0], vv.z) / 4)), (vv, out) => out.set(vv.x - top[0], 1.2, vv.z).normalize()); }
  for (let k = 0; k < 5; k++) { const a = k * 1.3; B.add(new THREE.SphereGeometry(.17, 8, 6).translate(top[0] + Math.cos(a) * .3, H - .45, Math.sin(a) * .3), new THREE.Color(.55, .42, .2)); }
  return { trunk: B.geo(), crown: L.geo() };
}
// the far stand-ins: a handful of triangles each, coloured to read as the same tree from a distance
function lowGeo(kind) {
  const B = new Builder(), add = (g, c, nf) => B.add(g, new THREE.Color(c), nf);
  if (kind === 'pine') { add(new THREE.CylinderGeometry(.12, .3, 4, 5).translate(0, 2, 0), 0x4e3a2a); for (let k = 0; k < 3; k++) add(new THREE.ConeGeometry(3.4 - k * 1, 4.6 - k * .6, 7).translate(0, 4.4 + k * 2.9, 0), new THREE.Color(0x23361f).offsetHSL(0, 0, k * .02), crownNormal(0, 7, 0, 3, 5, 3)); }
  if (kind === 'broad') { add(new THREE.CylinderGeometry(.24, .38, 4, 5).translate(0, 2, 0), 0x5a4330); for (const [x, y, z, r] of [[0, 5.6, 0, 2.6], [1.4, 4.8, .5, 1.9], [-1.3, 4.9, -.6, 2], [.4, 6.6, -.9, 1.7], [-.6, 6.2, 1.1, 1.6], [1.6, 5.9, -1, 1.4], [-1.7, 5.7, .9, 1.4]]) add(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z), 0x3d5a27, crownNormal(0, 5.4, 0, 3, 2.4, 3)); }
  if (kind === 'shrub') add(new THREE.IcosahedronGeometry(.75, 1).scale(1, .7, 1).translate(0, .45, 0), 0x3a5526, crownNormal(0, .3, 0, 1, .7, 1));
  if (kind === 'palm') { add(new THREE.CylinderGeometry(.2, .27, 9, 5).translate(.6, 4.5, 0), 0x8a7056); for (let k = 0; k < 7; k++) { const a = k / 7 * 6.28, g = new THREE.ConeGeometry(.6, 4.6, 3).rotateZ(Math.PI / 2 + .45).translate(2.1, 8.6, 0).rotateY(a).translate(1.3, 0, 0); add(g, 0x35592a, (v, o) => o.set(v.x - 1.3, 1, v.z).normalize()); } }
  const g = B.geo();
  // break up the smooth blobs: lumpy crowns, leaf-coloured noise per vertex, darker underneath
  if (kind !== 'palm') { const p = g.attributes.position, c = g.attributes.color;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < 3 && kind !== 'shrub') continue;
      const h = Math.sin(p.getX(i) * 12.9898 + y * 78.233 + p.getZ(i) * 37.719) * 43758.5453, r = h - Math.floor(h), k = kind === 'shrub' ? .12 : .45;
      p.setXYZ(i, p.getX(i) * (1 + (r - .5) * k * .5), y + (r - .5) * k, p.getZ(i) * (1 + (r - .5) * k * .5));
      if (c) { const f = .78 + r * .38, under = kind === 'shrub' ? 1 : Math.min(1, .7 + (y - 3) * .08); c.setXYZ(i, c.getX(i) * f * under, c.getY(i) * f * under, c.getZ(i) * f * under); } }
    g.computeVertexNormals(); }
  return g;
}

// ---------- materials ----------
// Cut-out leaves thin out and vanish at a distance, because the smaller mip levels average their alpha towards the
// transparent background and it falls under the cut-off. Scaling alpha by the mip level keeps the foliage full.
const ALPHA_MIP = `#include <map_fragment>
      #ifdef USE_MAP
      { vec2 ts = vec2(textureSize(map, 0)), ddx = dFdx(vMapUv * ts), ddy = dFdy(vMapUv * ts); float lod = max(0., .5 * log2(max(dot(ddx, ddx), dot(ddy, ddy)))); diffuseColor.a *= 1. + lod * .3; }
      #endif`;
function swayed(m, amount) {
  m.onBeforeCompile = s => {
    if (m.alphaTest > 0) s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', ALPHA_MIP);
    s.uniforms.uT = shared.uTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      float ph = instanceMatrix[3].x * .07 + instanceMatrix[3].z * .05, k = max(0., position.y) * ${amount.toFixed(4)};
      transformed.x += (sin(uT * 1.3 + ph) + .35 * sin(uT * 3.7 + ph * 2.3 + position.x)) * k * position.y * .05;
      transformed.z += (cos(uT * 1.1 + ph) + .35 * cos(uT * 4.1 + ph * 1.7 + position.z)) * k * position.y * .04;
      #endif`);
    // light through the leaves: a little of the sun's colour shows on the shaded side, so crowns glow when backlit
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * .1;');
  };
  return m;
}

// ---------- photographed trees ----------
// Broadleaf, pine and shrub models generated with ez-tree (Daniel Greenheck, MIT), trimmed for a city full of them,
// with its photographed leaf sprays and bark. Palms keep the hand-built model below.
let EZ = null;
export async function loadTreeModels() {
  try {
    const txt = await (await fetch('data/trees.b64.txt')).text(), bin = atob(txt.trim()), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const gl = await new Promise((res, rej) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(u.buffer, '', res, rej)), geo = {};
    gl.scene.traverse(o => { if (o.isMesh) { const g = o.geometry; for (const k of Object.keys(g.attributes)) if (g.attributes[k].normalized || g.attributes[k].isInterleavedBufferAttribute) g.setAttribute(k, new THREE.BufferAttribute(Float32Array.from({ length: g.attributes[k].count * g.attributes[k].itemSize }, (_, i) => g.attributes[k].getComponent(Math.floor(i / g.attributes[k].itemSize), i % g.attributes[k].itemSize)), g.attributes[k].itemSize)); g.computeBoundingSphere(); geo[o.name] = g; } });
    const L = new THREE.TextureLoader(), tex = (p, srgb, rx = 1, ry = 1) => new Promise(res => L.load(p, t => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; res(t); }, undefined, () => res(null)));
    const [oakL, pineL, oakC, oakN, pineC, pineN] = await Promise.all([tex('tex/tree/oak_leaf.webp', 1), tex('tex/tree/pine_leaf.webp', 1), tex('tex/tree/oak_bark_color.jpg', 1, 1, 6), tex('tex/tree/oak_bark_normal.jpg', 0, 1, 6), tex('tex/tree/pine_bark_color.jpg', 1, 1, 2), tex('tex/tree/pine_bark_normal.jpg', 0, 1, 2)]);
    if (!oakL || !pineL || !geo.broad_leaf) return;
    for (const t of [oakL, pineL]) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    EZ = { geo, oakL, pineL, oakC, oakN, pineC, pineN };
  } catch (e) { console.warn('tree models', e); }
}

export function makeTrees() {
  const T = { leaf: leafTex(), needle: needleTex(), frond: frondTex(), bark: barkTex('#5d4735', 'rgba(35,24,15,.6)'), pbark: palmBarkTex() };
  const crownMat = (map, amount) => swayed(new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: .42, side: THREE.DoubleSide, roughness: .82 }), amount);
  const barkMat = (map, amount) => swayed(new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: .95 }), amount);
  const lowMat = amount => swayed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: THREE.DoubleSide }), amount);
  const b = broadHi(), p = pineHi(), pa = palmHi(), sh = shrubHi();
  if (EZ) {
    const leafM = (map, amount) => swayed(new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: .5, side: THREE.DoubleSide, roughness: .78 }), amount);
    const barkM = (map, normalMap, amount) => swayed(new THREE.MeshStandardMaterial({ map, normalMap, vertexColors: true, roughness: .92 }), amount), G = EZ.geo;
    return {
      broad: { hi: [[G.broad_bark, barkM(EZ.oakC, EZ.oakN, .012)], [G.broad_leaf, leafM(EZ.oakL, .012)]], lo: [lowGeo('broad'), lowMat(.012)] },
      pine: { hi: [[G.pine_bark, barkM(EZ.pineC, EZ.pineN, .008)], [G.pine_leaf, leafM(EZ.pineL, .008)]], lo: [lowGeo('pine'), lowMat(.008)] },
      shrub: { hi: [[G.shrub_bark, barkM(EZ.oakC, EZ.oakN, .02)], [G.shrub_leaf, leafM(EZ.oakL, .02)]], lo: [lowGeo('shrub'), lowMat(.02)] },
      palm: { hi: [[pa.trunk, barkMat(T.pbark, .014)], [pa.crown, crownMat(T.frond, .014)]], lo: [lowGeo('palm'), lowMat(.014)] },
    };
  }
  return {
    broad: { hi: [[b.trunk, barkMat(T.bark, .012)], [b.crown, crownMat(T.leaf, .012)]], lo: [lowGeo('broad'), lowMat(.012)] },
    pine: { hi: [[p.trunk, barkMat(T.bark, .008)], [p.crown, crownMat(T.needle, .008)]], lo: [lowGeo('pine'), lowMat(.008)] },
    shrub: { hi: [[sh.trunk, barkMat(T.bark, .02)], [sh.crown, crownMat(T.leaf, .02)]], lo: [lowGeo('shrub'), lowMat(.02)] },
    palm: { hi: [[pa.trunk, barkMat(T.pbark, .014)], [pa.crown, crownMat(T.frond, .014)]], lo: [lowGeo('palm'), lowMat(.014)] },
  };
}

// ---------- billboard impostors ----------
// each kind's full model is rendered once, unlit, into a texture; far away a tree is two crossed quads with that picture
let RENDERER = null;
export function setImpostorRenderer(r) { RENDERER = r; }
function bakeImpostor(parts) {
  if (!RENDERER) return null;
  const sc = new THREE.Scene(), box = new THREE.Box3();
  for (const [g, m] of parts) { const mb = new THREE.MeshBasicMaterial({ map: m.map, vertexColors: true, alphaTest: m.alphaTest || 0, side: THREE.DoubleSide }); const o = new THREE.Mesh(g, mb); sc.add(o); g.computeBoundingBox(); box.union(g.boundingBox); }
  const w = Math.max(box.max.x - box.min.x, box.max.z - box.min.z), h = box.max.y - box.min.y, cx = (box.max.x + box.min.x) / 2, cz = (box.max.z + box.min.z) / 2;
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, box.max.y, box.min.y, -100, 100); cam.position.set(cx, 0, cz + 50); cam.lookAt(cx, 0, cz);
  const W = 256, H = Math.min(512, Math.max(128, Math.round(256 * h / w / 64) * 64)), rt = new THREE.WebGLRenderTarget(W * 2, H * 2, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.SRGBColorSpace }); rt.texture.anisotropy = 4;
  const prev = RENDERER.getRenderTarget(), cc = RENDERER.getClearColor(new THREE.Color()), ca = RENDERER.getClearAlpha();
  RENDERER.setRenderTarget(rt); RENDERER.setClearColor(0x445533, 0); RENDERER.clear(); RENDERER.render(sc, cam);
  RENDERER.setRenderTarget(prev); RENDERER.setClearColor(cc, ca);
  // the quads: two crossed planes through the trunk, normals tilted up so the far canopy is lit like foliage
  const pos = [], nor = [], uv = [], idx = [], x0 = box.min.x - cx, x1 = box.max.x - cx;
  for (const [ax, az] of [[1, 0], [0, 1]]) { const b = pos.length / 3, nx = az, nz = ax;
    for (const [s, y, u, v] of [[x0, box.min.y, 0, 0], [x1, box.min.y, 1, 0], [x1, box.max.y, 1, 1], [x0, box.max.y, 0, 1]]) { pos.push(cx + s * ax, y, cz + s * az); const l = Math.hypot(nx * .45, .9, nz * .45); nor.push(nx * .45 / l, .9 / l, nz * .45 / l); uv.push(u, v); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere();
  const m = swayed(new THREE.MeshStandardMaterial({ map: rt.texture, alphaTest: .45, side: THREE.DoubleSide, roughness: .9 }), 0);
  return [g, m];
}

// instances for one kind of tree: full models near the player, impostors further out, nothing beyond 'far'.
// The far ones are split into 300 m cells, each its own instanced mesh, so the camera frustum culls them cell by cell.
export function plant(group, kind, list, near = 230, far = 3200) {
  if (!list.length) return null;
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3(), Z = new THREE.Matrix4().makeScale(0, 0, 0);
  const mats = list.map(p => M.compose(v.set(p[0], p[1] - .2, p[2]), q.setFromAxisAngle(up, rng() * 6.28), s.set(p[3], p[3] * (.9 + rng() * .25), p[3])).clone());
  const cap = Math.min(list.length, 4200);
  const hi = kind.hi.map(([g, m]) => { const im = new THREE.InstancedMesh(g, m, cap); im.count = 0; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; group.add(im); return im; });
  const [lg, lm] = kind.imp || (kind.imp = bakeImpostor(kind.hi)) || kind.lo;
  const CELL = 300, cells = new Map(), cellOf = new Int32Array(list.length), slot = new Int32Array(list.length);
  list.forEach((p, i) => { const k = Math.floor((p[0] + 2000) / CELL) * 64 + Math.floor((p[2] + 2000) / CELL); let c = cells.get(k); if (!c) cells.set(k, c = { ids: [], x: 0, z: 0 }); slot[i] = c.ids.length; c.ids.push(i); c.x += p[0]; c.z += p[2]; });
  const C = [...cells.values()];
  C.forEach((c, ci) => { c.x /= c.ids.length; c.z /= c.ids.length; const im = new THREE.InstancedMesh(lg, lm, c.ids.length); im.castShadow = false; im.receiveShadow = true;
    c.ids.forEach((id, k) => { im.setMatrixAt(k, mats[id]); cellOf[id] = ci; }); im.computeBoundingSphere(); group.add(im); c.im = im; });
  const wasNear = new Uint8Array(list.length);
  let lx = 1e9, lz = 1e9;
  const update = (x, z, force) => {
    if (!force && Math.hypot(x - lx, z - lz) < 24) return; lx = x; lz = z;
    for (const c of C) c.im.visible = Math.hypot(c.x - x, c.z - z) < far + CELL;
    let n = 0;
    for (let i = 0; i < list.length; i++) {
      const p = list[i], isNear = n < cap && (p[0] - x) ** 2 + (p[2] - z) ** 2 < near * near;
      if (isNear) { for (const im of hi) im.setMatrixAt(n, mats[i]); n++; }
      if (isNear !== !!wasNear[i]) { const im = C[cellOf[i]].im; im.setMatrixAt(slot[i], isNear ? Z : mats[i]); wasNear[i] = isNear ? 1 : 0; im.instanceMatrix.needsUpdate = true; }
    }
    for (const im of hi) { im.count = n; im.instanceMatrix.needsUpdate = true; }
  };
  return { update, hi, cells: C.length, count: list.length };
}
