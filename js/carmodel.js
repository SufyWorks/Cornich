import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeWarp, VARIANTS } from './variants.js';
import { buildFromAsset } from './carassets.js';

// Body shapes: control points [z, value] from tail to nose. Car frame: +Z forward, +X left, +Y up, origin on the ground.
export const BODY = {
  sedan: {
    top: [[-2.44, .5], [-2.43, .7], [-2.38, .88], [-2.22, .96], [-1.78, .99], [.95, .93], [1.6, .85], [2.08, .78], [2.3, .72], [2.4, .64], [2.45, .54], [2.46, .42]],
    belt: [[-1.8, .99], [-1, .985], [0, .96], [.95, .93]],
    roof: [[-1.8, .99], [-1.45, 1.2], [-1.05, 1.4], [-.3, 1.45], [.1, 1.42], [.5, 1.2], [.97, .93]],
    halfW: [[-2.44, .7], [-2.38, .82], [-2.2, .9], [-1.5, .93], [0, .935], [1.5, .93], [2.05, .9], [2.3, .84], [2.42, .74], [2.46, .62]],
    bottom: .2, cabin: [-1.8, .97], roofFront: .12, roofRear: -1.3, pillars: [-.42, .12], crown: .05, n: 3.4,
  },
  sport: {
    top: [[-2.26, .5], [-2.25, .7], [-2.2, .9], [-2.1, .98], [-1.95, .96], [-1.62, .93], [.62, .87], [1.3, .76], [1.85, .66], [2.1, .57], [2.22, .48], [2.27, .38]],
    belt: [[-1.62, .93], [-.6, .92], [.62, .87]],
    roof: [[-1.62, .93], [-1.15, 1.07], [-.75, 1.23], [-.35, 1.29], [-.1, 1.27], [.25, 1.08], [.64, .87]],
    halfW: [[-2.26, .72], [-2.18, .86], [-1.9, .95], [-1.3, .965], [-.4, .92], [.6, .93], [1.4, .955], [1.95, .9], [2.18, .8], [2.27, .62]],
    bottom: .14, cabin: [-1.62, .64], roofFront: -.1, roofRear: -.92, pillars: [], crown: .04, n: 2.7,
  },
  hatch: {
    top: [[-2.05, .55], [-2.04, .8], [-2.0, .95], [-1.9, 1.0], [-1.75, .99], [.95, .92], [1.5, .84], [1.85, .76], [2.0, .68], [2.05, .55], [2.06, .42]],
    belt: [[-1.75, .99], [0, .95], [.95, .92]],
    roof: [[-1.75, .99], [-1.7, 1.25], [-1.55, 1.42], [-1.2, 1.47], [-.1, 1.46], [.4, 1.25], [.96, .92]],
    halfW: [[-2.05, .72], [-1.95, .85], [-1.6, .89], [0, .89], [1.5, .88], [1.9, .82], [2.06, .65]],
    bottom: .19, cabin: [-1.75, .95], roofFront: .3, roofRear: -1.5, pillars: [-.25, -1.3], crown: .05, n: 3.4,
  },
  suv: {
    top: [[-2.47, .6], [-2.46, .9], [-2.42, 1.1], [-2.3, 1.16], [-2.1, 1.17], [1.1, 1.13], [1.7, 1.07], [2.2, 1.0], [2.42, .9], [2.47, .75], [2.48, .55]],
    belt: [[-2.1, 1.17], [0, 1.15], [1.1, 1.13]],
    roof: [[-2.1, 1.17], [-2.05, 1.6], [-1.9, 1.83], [-1.5, 1.88], [.3, 1.88], [.7, 1.7], [1.12, 1.13]],
    halfW: [[-2.47, .82], [-2.35, .95], [-2.0, .98], [0, .99], [1.8, .98], [2.3, .92], [2.48, .8]],
    bottom: .34, cabin: [-2.1, 1.12], roofFront: .45, roofRear: -1.9, pillars: [-.15, -1.2], crown: .04, n: 4, rails: true,
  },
  pickup: {
    top: [[-2.65, .6], [-2.64, .95], [-2.6, 1.12], [-2.5, 1.14], [-.55, 1.14], [-.5, 1.15], [1.2, 1.12], [1.8, 1.08], [2.35, 1.0], [2.6, .88], [2.65, .7], [2.66, .55]],
    belt: [[-.55, 1.15], [1.2, 1.12]],
    roof: [[-.55, 1.15], [-.5, 1.8], [-.3, 1.86], [.4, 1.86], [.75, 1.7], [1.2, 1.12]],
    halfW: [[-2.65, .9], [-2.5, .98], [0, 1.0], [2.0, .98], [2.45, .93], [2.66, .82]],
    bottom: .36, cabin: [-.55, 1.18], roofFront: .55, roofRear: -.45, pillars: [], crown: .04, n: 4, bed: [-2.55, -.62],
  },
  hyper: {
    top: [[-2.35, .45], [-2.34, .7], [-2.28, .86], [-2.1, .9], [-1.6, .88], [.55, .8], [1.2, .68], [1.8, .56], [2.2, .46], [2.34, .38], [2.36, .3]],
    belt: [[-1.6, .88], [-.6, .86], [.55, .8]],
    roof: [[-1.6, .88], [-1.1, 1.0], [-.7, 1.11], [-.3, 1.14], [0, 1.1], [.3, .95], [.57, .8]],
    halfW: [[-2.35, .8], [-2.2, .95], [-1.8, 1.02], [-1.2, 1.025], [-.4, .95], [.5, .96], [1.3, 1.0], [1.9, .96], [2.2, .86], [2.36, .66]],
    bottom: .11, cabin: [-1.6, .57], roofFront: -.05, roofRear: -.95, pillars: [], crown: .04, n: 2.6,
  },
};
const interp = (pts, z) => {
  if (z <= pts[0][0]) return pts[0][1]; if (z >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  for (let i = 0; i < pts.length - 1; i++) if (z <= pts[i + 1][0]) { const [z0, a] = pts[i], [z1, b] = pts[i + 1], t = (z - z0) / (z1 - z0), s = t * t * (3 - 2 * t); return a + (b - a) * (s * .6 + t * .4); }
};
// grid surface builder: fn(u, v) -> [x,y,z]; mat(u, v, centre) -> material index
function gridGeo(nu, nv, fn, matFn, hint) {
  const pos = [], groups = {};
  const P = []; for (let j = 0; j <= nv; j++) { P.push([]); for (let i = 0; i <= nu; i++) P[j].push(fn(i / nu, j / nv)); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = P[j][i], b = P[j][i + 1], c = P[j + 1][i + 1], d = P[j + 1][i];
    if (!a || !b || !c || !d) continue;
    const m = matFn ? matFn((i + .5) / nu, (j + .5) / nv, [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2]) : 0;
    if (m < 0) continue;
    (groups[m] = groups[m] || []).push(a, b, c, a, c, d);
  }
  const g = new THREE.BufferGeometry(), all = []; let start = 0;
  for (const k of Object.keys(groups).sort()) { const arr = groups[k]; for (const p of arr) all.push(...p); g.addGroup(start, arr.length, +k); start += arr.length; }
  if (hint) { // make every triangle face the hinted outward direction
    let s = 0; const h = new THREE.Vector3(...hint), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < all.length; i += 9) { a.fromArray(all, i); b.fromArray(all, i + 3); c.fromArray(all, i + 6); s += b.sub(a).cross(c.sub(a)).dot(h); }
    if (s < 0) for (let i = 0; i < all.length; i += 9) for (let k = 0; k < 3; k++) { const t = all[i + 3 + k]; all[i + 3 + k] = all[i + 6 + k]; all[i + 6 + k] = t; }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(all, 3));
  return smoothNormals(g);
}
function smoothNormals(g) {
  const p = g.attributes.position, n = new Float32Array(p.count * 3), map = new Map();
  const key = i => `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
  const fn = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    fn.subVectors(c, b).cross(a.clone().sub(b)).normalize();
    for (let k = 0; k < 3; k++) { const kk = key(i + k); const v = map.get(kk) || [0, 0, 0]; v[0] += fn.x; v[1] += fn.y; v[2] += fn.z; map.set(kk, v); }
  }
  for (let i = 0; i < p.count; i++) { const v = map.get(key(i)), l = Math.hypot(...v) || 1; n[i * 3] = v[0] / l; n[i * 3 + 1] = v[1] / l; n[i * 3 + 2] = v[2] / l; }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); return g;
}

export function buildCarModel(spec, models) {
  const M = models && models.scene ? { sport: models } : (models || {});
  if (M.sport && spec.key === 'sport') return buildFromGLTF(spec, M.sport);
  if (spec.asset && M[spec.key]) return buildFromAsset(spec, M[spec.key], plateCanvas);
  if (M.hyper && spec.key === 'hyper') return buildFromConcept(spec, M.hyper);
  const S = spec, B = BODY[S.key], root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const paint = new THREE.MeshPhysicalMaterial({ color: S.paint, metalness: .55, roughness: .32, clearcoat: 1, clearcoatRoughness: .06, vertexColors: true });
  const paintPlain = paint.clone(); paintPlain.vertexColors = false;
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x080b0e, metalness: .2, roughness: .03, transparent: true, opacity: .86, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.4 });
  const black = new THREE.MeshStandardMaterial({ color: 0x0e0f10, roughness: .55 });
  const trimDark = new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: .35, metalness: .2 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe3e6, metalness: 1, roughness: .12 });
  const top = z => interp(B.top, z), hw = z => interp(B.halfW, z), belt = z => interp(B.belt, z), roofY = z => interp(B.roof, z);
  const zMin = B.top[0][0], zMax = B.top[B.top.length - 1][0], [cab0, cab1] = B.cabin;
  const ar = S.r + .075, arches = [[S.zf, ar], [S.zr, ar]];
  const bottomAt = z => { let y = B.bottom; for (const [zw, r] of arches) { const d = (z - zw) / r; if (Math.abs(d) < 1) y = Math.max(y, S.r + r * Math.sqrt(1 - d * d) * .98); } return y; };
  const tuck = (y, z) => { const yb = B.bottom, yt = (z > cab0 && z < cab1) ? belt(z) : top(z), t = Math.min(1, Math.max(0, (y - yb) / Math.max(.1, yt - yb))); return .92 + .1 * Math.sin(Math.min(1, t * 1.25) * Math.PI * .5) - .04 * Math.max(0, t - .85) / .15; };
  const deform = [];
  // ---- body: one continuous lofted shell, rounded shoulders, tucked rocker, closed nose and tail ----
  const NZ = 140, NS = 26, sR = .1, sS = .52, nExp = B.n || 3;
  const ghW0 = z => hw(z) * .95;
  const yMid = (B.bottom + .9) / 2;
  const endLift = z => Math.max(0, z - (zMax - .45)) * .32 + Math.max(0, (zMin + .4) - z) * .28;
  const sec = (z, s, sx) => {
    const W = hw(z), cab = z > cab0 + .02 && z < cab1 - .02, yb = bottomAt(z) + endLift(z), yt = cab ? belt(z) : top(z);
    const shH = Math.min(cab ? .12 : .2, (yt - yb) * .4), ysh = yt - shH;
    if (s <= sR) { const t = s / sR; return [sx * W * (.84 + .1 * Math.sin(t * Math.PI / 2)), yb + .05 * (1 - Math.cos(t * Math.PI / 2)), z]; }
    if (s <= sS) { const t = (s - sR) / (sS - sR), y = yb + .05 + (ysh - yb - .05) * t; const bulge = .94 + .06 * Math.sin(Math.min(1, t * 1.25) * Math.PI / 2) - .012 * Math.max(0, t - .8) / .2; return [sx * W * bulge, y, z]; }
    let phiMax = Math.PI / 2, Ht = shH + (cab ? 0 : B.crown);
    if (cab) { const r = Math.min(.999, ghW0(z) / (W * .988)); phiMax = Math.acos(Math.pow(r, nExp / 2)); Ht = shH / Math.max(.05, Math.pow(Math.sin(phiMax), 2 / nExp)); }
    const phi = (s - sS) / (1 - sS) * phiMax, c = Math.cos(phi), sn = Math.sin(phi);
    return [sx * W * .988 * Math.pow(c, 2 / nExp), ysh + Ht * Math.pow(sn, 2 / nExp), z];
  };
  const buildLoft = (zA, zB, sA, sB, nz, ns, sxs, off = 0) => {
    const pos = [];
    for (const sx of sxs) {
      const P = []; for (let j = 0; j <= nz; j++) { const z = zA + (zB - zA) * j / nz; P.push([]); for (let i = 0; i <= ns; i++) P[j].push(sec(z, sA + (sB - sA) * i / ns, sx)); }
      for (let j = 0; j < nz; j++) for (let i = 0; i < ns; i++) { const a = P[j][i], b = P[j][i + 1], c = P[j + 1][i + 1], d = P[j + 1][i]; pos.push(a, b, c, a, c, d); }
    }
    return pos;
  };
  const orient = (pts, ctr) => { // flip triangles so each faces away from the body's centre line
    const out = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), o = new THREE.Vector3();
    for (let i = 0; i < pts.length; i += 3) {
      a.fromArray(pts[i]); b.fromArray(pts[i + 1]); c.fromArray(pts[i + 2]);
      n.subVectors(b, a).cross(o.subVectors(c, a));
      const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3, cz = (a.z + b.z + c.z) / 3;
      o.set(cx, cy - yMid, cz - THREE.MathUtils.clamp(cz, zMin + .7, zMax - .7));
      if (n.dot(o) < 0) out.push(...pts[i], ...pts[i + 2], ...pts[i + 1]); else out.push(...pts[i], ...pts[i + 1], ...pts[i + 2]);
    }
    return out;
  };
  const toMesh = (flat, mat) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3)); return new THREE.Mesh(smoothNormals(g), mat); };
  { const tris = buildLoft(zMin, zMax, 0, 1, NZ, NS, [1, -1]);
    // caps: fan each end ring to a slightly bulged centre
    for (const [z, dir] of [[zMax, 1], [zMin, -1]]) {
      const ring = []; for (let i = 0; i <= NS; i++) ring.push(sec(z, i / NS, 1)); for (let i = NS; i >= 0; i--) ring.push(sec(z, i / NS, -1));
      const yc = ring.reduce((a, p) => a + p[1], 0) / ring.length, ctr = [0, yc, z + dir * .035];
      for (let i = 0; i < ring.length - 1; i++) tris.push(ring[i], ring[i + 1], ctr);
    }
    const m = toMesh(orient(tris), paint); m.castShadow = true; body.add(m); deform.push(m);
  }
  // body-hugging lamp lenses: patches of the same surface, lifted a few millimetres
  const patch = (zA, zB, sA, sB, sx, mat, lift = .006) => {
    const tris = orient(buildLoft(zA, zB, sA, sB, 10, 6, [sx])), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3)); smoothNormals(g);
    const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * lift, p.getY(i) + n.getY(i) * lift, p.getZ(i) + n.getZ(i) * lift);
    const m = new THREE.Mesh(g, mat); body.add(m); return m;
  };
  { const g = new THREE.PlaneGeometry(S.W - .3, S.L - .5); g.rotateX(Math.PI / 2); const m = new THREE.Mesh(g, black); m.position.y = B.bottom + .02; body.add(m); }
  // inner wheel arch liners
  for (const [zw, r] of arches) for (const sx of [1, -1]) {
    const g = new THREE.CylinderGeometry(r, r, .34, 20, 1, true, 0, Math.PI); g.rotateZ(Math.PI / 2); g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x0c0c0d, side: THREE.BackSide, roughness: 1 })); m.position.set(sx * (S.W / 2 - .2), S.r, zw); m.rotation.x = Math.PI / 2; body.add(m);
    const fl = new THREE.Mesh(new THREE.TorusGeometry(r + .01, .022, 6, 24, Math.PI), trimDark); fl.position.set(sx * (hw(zw) * tuck(S.r + r, zw) + .005), S.r, zw); fl.rotation.y = Math.PI / 2; body.add(fl);
  }
  // ---- greenhouse ----
  const rf = B.roofFront, rr = B.roofRear, [pB, pC] = B.pillars.length ? B.pillars : [null, null];
  const ghW = (z, y) => { const yb = belt(z), yr = roofY(z), t = Math.min(1, Math.max(0, (y - yb) / Math.max(.05, yr - yb))); return hw(z) * (.95 - .2 * t); };
  for (const sx of [1, -1]) {
    const g = gridGeo(60, 8, (u, v) => { const z = cab0 + (cab1 - cab0) * u, yb = belt(z) - .005, yr = roofY(z); if (yr < yb + .02) return [sx * ghW(z, yb), yb, z]; const y = yb + (yr - yb) * v; return [sx * ghW(z, y), y, z]; },
      (u, v, c) => { const z = c[2], y = c[1], yr = roofY(z); if (yr - y < .055) return 0; if (z > cab1 - .14 || (pB !== null && Math.abs(z - pB) < .06) || (pC !== null && z < pC + .02 && z > pC - .1) || z < cab0 + .12) return 0; if (v < .12) return 2; return 1; }, [sx, 0, 0]);
    const m = new THREE.Mesh(g, [paint, glass, trimDark]); m.castShadow = true; m.renderOrder = 2; body.add(m); deform.push(m);
  }
  { const g = gridGeo(60, 14, (u, v) => { const z = cab0 + (cab1 - cab0) * u, yr = roofY(z), x = v * 2 - 1, w = ghW(z, yr); return [x * w, yr + B.crown * .6 * (1 - x * x), z]; },
      (u, v, c) => { const z = c[2], x = Math.abs(c[0]) / Math.max(.1, ghW(z, c[1])); if (z < rf && z > rr) return 0; if (x > .93) return 0; return 1; }, [0, 1, 0]);
    const m = new THREE.Mesh(g, [paint, glass]); m.castShadow = true; m.renderOrder = 2; body.add(m); deform.push(m); }
  // ---- lights, grille, bumpers, mirrors, handles ----
  const sideMirrors = [];
  const lampMat = (c, e) => { const m = new THREE.MeshPhysicalMaterial({ color: c, roughness: .08, metalness: .5, clearcoat: 1, clearcoatRoughness: .03, emissive: e, emissiveIntensity: 0 }); m.userData.base = e; return m; };
  const L = { head: lampMat(0x7d878e, 0xfff3dc), drl: lampMat(0xf5f7ff, 0xe8f0ff), tail: lampMat(0x4a0608, 0xff1010), brake: lampMat(0x4a0608, 0xff1a1a), rev: lampMat(0xd0d3d6, 0xffffff), indL: lampMat(0x6a4208, 0xff9a10), indR: lampMat(0x6a4208, 0xff9a10) };
  const place = (mesh, x, y, z, rx = 0, ry = 0) => { mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, 0); body.add(mesh); return mesh; };
  const zN = zMax - .05, sport = !!S.low;
  for (const sx of [1, -1]) {
    // headlights wrap the front corner; DRL strip along their top edge; indicators at the outer end
    patch(zMax - (sport ? .36 : .3), zMax - .01, sS - (sport ? .03 : .07), sS + (sport ? .13 : .11), sx, L.head, .005);
    for (const k of [0, 1]) { const zz = zMax - .08 - k * .11, q = sec(zz, sS + .02, sx), pr = new THREE.Mesh(new THREE.CylinderGeometry(.03, .034, .03, 16), chrome); pr.rotation.x = Math.PI / 2 - .3; place(pr, q[0] - sx * .02, q[1] + .005, zz); }
    patch(zMax - (sport ? .34 : .28), zMax - .02, sS + (sport ? .13 : .11), sS + (sport ? .16 : .14), sx, L.drl, .007);
    patch(zMax - .5, zMax - .38, sS - .06, sS + .08, sx, sx > 0 ? L.indL : L.indR, .006);
    // tail lights wrap the rear corner, brake section inboard, indicator below
    patch(zMin + .01, zMin + (sport ? .17 : .22), sS + .03, sS + (sport ? .12 : .13), sx, L.tail, .005);
    patch(zMin + .01, zMin + .08, sS + (sport ? .12 : .13), sS + (sport ? .17 : .2), sx, L.brake, .006);
    patch(zMin + .01, zMin + .2, sS - .12, sS - .04, sx, sx > 0 ? L.indL : L.indR, .006);
    // lamp housings read darker than paint around the lenses
    patch(zMax - (sport ? .38 : .32), zMax - .005, sS - (sport ? .05 : .09), sS - (sport ? .03 : .07), sx, trimDark, .004);
    // mirrors
    const mz = cab1 - .22, my = belt(mz) + .07, mx = sx * (hw(mz) + .1);
    place(new THREE.Mesh(new RoundedBoxGeometry(.2, .12, .17, 3, .04), paintPlain), mx, my, mz);
    sideMirrors.push({ mesh: place(new THREE.Mesh(new THREE.PlaneGeometry(.16, .09), new THREE.MeshStandardMaterial({ color: 0xa9b6bf, metalness: 1, roughness: .02 })), mx, my, mz - .087, 0, Math.PI), sx });
    place(new THREE.Mesh(new THREE.BoxGeometry(.12, .03, .05), trimDark), sx * (hw(mz) + .02), my - .03, mz + .02);
    // door handles and seams
    for (const hz of (S.doors4 ? [cab1 - .9, cab1 - 1.9] : [cab1 - .9])) {
      const hy2 = belt(hz) - .1; place(new THREE.Mesh(new RoundedBoxGeometry(.03, .035, .17, 2, .01), chrome), sx * (hw(hz) * tuck(hy2, hz) + .008), hy2, hz);
    }
    const seam = new THREE.MeshBasicMaterial({ color: 0x0a0a0a });
    const seams = S.doors4 ? [cab1 - .02, cab1 - 1.42, cab1 - 2.4] : [cab1 - .02, cab1 - 1.78];
    for (const sz of seams) { const yb = bottomAt(sz) + .06, yt = belt(sz) - .02; const m = new THREE.Mesh(new THREE.BoxGeometry(.006, yt - yb, .008), seam); place(m, sx * (hw(sz) * tuck((yb + yt) / 2, sz) + .002), (yb + yt) / 2, sz); }
    // side skirt
    place(new THREE.Mesh(new THREE.BoxGeometry(.05, .07, (S.zf - S.zr) - ar * 2 - .1), trimDark), sx * (hw(0) * .93), B.bottom + .05, (S.zf + S.zr) / 2);
  }
  // grille and front intake
  { const zg = zMax + .02, gy = (top(zMax) + B.bottom + endLift(zMax)) / 2;
    const gw = S.W * (sport ? .5 : .4), gh = sport ? .1 : .17;
    place(new THREE.Mesh(new RoundedBoxGeometry(gw + .04, gh + .04, .05, 3, .02), sport ? black : chrome), 0, gy + (sport ? -.04 : .05), zg - .01);
    place(new THREE.Mesh(new RoundedBoxGeometry(gw, gh, .055, 3, .015), black), 0, gy + (sport ? -.04 : .05), zg - .005);
    for (let i = 0; i < (sport ? 0 : 4); i++) place(new THREE.Mesh(new THREE.BoxGeometry(gw - .02, .01, .06), chrome), 0, gy + .05 - gh / 2 + .03 + i * .035, zg - .002);
    place(new THREE.Mesh(new RoundedBoxGeometry(Math.min(S.W * (sport ? .78 : .62), hw(zMax - .15) * 1.8), sport ? .09 : .06, .06, 2, .02), black), 0, B.bottom + endLift(zMax) + .08, zMax - .08);
    if (sport) for (const sx of [1, -1]) place(new THREE.Mesh(new RoundedBoxGeometry(.28, .1, .06, 2, .02), black), sx * S.W * .33, gy - .02, zMax - .1);
    const plate = new THREE.CanvasTexture(plateCanvas(S.plate || 'G 77031')); plate.colorSpace = THREE.SRGBColorSpace;
    const pm = new THREE.MeshStandardMaterial({ map: plate, roughness: .4 });
    place(new THREE.Mesh(new THREE.PlaneGeometry(.46, .11), pm), 0, B.bottom + endLift(zMax) + .2, zMax + .045);
    place(new THREE.Mesh(new THREE.PlaneGeometry(.46, .11), pm), 0, top(zMin) - .28, zMin - .04, 0, Math.PI);
  }
  // rear: diffuser, exhausts, reversing light, spoiler
  { place(new THREE.Mesh(new RoundedBoxGeometry(Math.min(S.W * .78, hw(zMin + .15) * 1.8), .1, .1, 2, .02), black), 0, B.bottom + .08, zMin + .08);
    for (const ex of S.low ? [.62, .48, -.48, -.62] : S.key === 'pickup' ? [-.6] : [.55]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, .14, 16, 1, true), chrome); e.rotation.x = Math.PI / 2; place(e, ex * S.W / 2 * 1.05, B.bottom + .1, zMin + .02); }
    place(new THREE.Mesh(new THREE.BoxGeometry(.14, .04, .05), L.rev), 0, B.bottom + .17, zMin + .02);
    if (S.low) { const sp = new THREE.Mesh(new RoundedBoxGeometry(S.W * .78, .03, .24, 2, .012), new THREE.MeshStandardMaterial({ color: 0x151515, roughness: .3, metalness: .3 })); place(sp, 0, top(zMin + .22) + .085, zMin + .2); sp.rotation.x = .08; for (const sx of [1, -1]) place(new THREE.Mesh(new THREE.BoxGeometry(.03, .09, .1), black), sx * S.W * .28, top(zMin + .22) + .035, zMin + .22); }
    const third = new THREE.Mesh(new THREE.BoxGeometry(.3, .025, .03), L.brake); place(third, 0, roofY(cab0 + .12) + .01, cab0 + .14);
    // A-pillars: frame the windscreen, seen from outside and from the driver's seat
    { const zA = cab1 - .04, zT = B.roofFront + .02, yA = belt(zA) + .01, yT = roofY(zT) - .01;
      for (const sx of [1, -1]) {
        const a = new THREE.Vector3(sx * (ghW(zA, yA) - .015), yA, zA), b = new THREE.Vector3(sx * (ghW(zT, yT) - .02), yT, zT);
        const len = a.distanceTo(b), m = new THREE.Mesh(new RoundedBoxGeometry(.075, len + .04, .11, 2, .02), black);
        m.position.copy(a).add(b).multiplyScalar(.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); body.add(m); m.castShadow = true;
      }
      // windscreen header rail under the roof's front edge
      const hdr = new THREE.Mesh(new RoundedBoxGeometry(ghW(zT, yT) * 2 - .06, .06, .09, 2, .02), black); hdr.position.set(0, yT - .02, zT - .02); body.add(hdr);
    }
    if (B.rails) for (const sx of [1, -1]) { // roof rails on the SUV
      const z0 = B.roofRear + .1, z1 = B.roofFront - .1, y = roofY((z0 + z1) / 2) + .07;
      place(new THREE.Mesh(new RoundedBoxGeometry(.04, .035, z1 - z0, 2, .012), new THREE.MeshStandardMaterial({ color: 0x2a2b2c, metalness: .6, roughness: .35 })), sx * ghW((z0 + z1) / 2, roofY((z0 + z1) / 2)) * .82, y, (z0 + z1) / 2);
      for (const zz of [z0 + .05, z1 - .05]) place(new THREE.Mesh(new THREE.BoxGeometry(.05, .07, .06), black), sx * ghW(zz, roofY(zz)) * .82, roofY(zz) + .035, zz); }
    if (B.bed) { // pickup load bed: liner floor, inner walls and tailgate edge, open to the sky
      const [z0, z1] = B.bed, yT = top((z0 + z1) / 2), wIn = hw((z0 + z1) / 2) * .86, liner = new THREE.MeshStandardMaterial({ color: 0x1a1a1b, roughness: .95 });
      place(new THREE.Mesh(new THREE.BoxGeometry(wIn * 2 + .1, .03, z1 - z0 + .06), liner), 0, yT + .006, (z0 + z1) / 2);
      for (const sx of [1, -1]) place(new THREE.Mesh(new THREE.BoxGeometry(.07, .05, z1 - z0 + .1), paintPlain), sx * (wIn + .06), yT + .02, (z0 + z1) / 2);
      place(new THREE.Mesh(new THREE.BoxGeometry(wIn * 2 + .2, .05, .08), paintPlain), 0, yT + .02, z0 - .02);
      for (let i = 0; i < 5; i++) place(new THREE.Mesh(new THREE.BoxGeometry(wIn * 2, .012, .05), liner), 0, yT + .028, z0 + .2 + i * (z1 - z0 - .4) / 4);
      place(new THREE.Mesh(new RoundedBoxGeometry(wIn * 2 + .1, .3, .05, 2, .02), new THREE.MeshStandardMaterial({ color: 0x1d1e20, metalness: .7, roughness: .3 })), 0, yT + .17, z1 + .06); // cab guard
    }
  }
  // ---- wheels ----
  const wheels = [];
  const tireProfile = []; const tw = .245, tr = S.r;
  for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI; tireProfile.push(new THREE.Vector2(tr * .66 + Math.sin(a) * (tr * .34) * (1 - .1 * Math.cos(a) ** 8), -tw / 2 + tw * i / 12 + Math.cos(a) * .004)); }
  const tireG = new THREE.LatheGeometry(tireProfile, 36); tireG.rotateZ(Math.PI / 2);
  const tireM = new THREE.MeshStandardMaterial({ color: 0x151516, roughness: .92 });
  const rimM = new THREE.MeshStandardMaterial({ color: S.rim || (S.low ? 0x2a2b2d : 0xc6cacc), metalness: .9, roughness: .25 });
  const spokeShape = new THREE.Shape(); spokeShape.moveTo(-.025, 0); spokeShape.lineTo(-.045, tr * .62); spokeShape.lineTo(.045, tr * .62); spokeShape.lineTo(.025, 0); spokeShape.lineTo(-.025, 0);
  const spokeG = new THREE.ExtrudeGeometry(spokeShape, { depth: .04, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 2 }); spokeG.rotateY(Math.PI / 2);
  for (const [z, sx, front] of [[S.zf, 1, 1], [S.zf, -1, 1], [S.zr, 1, 0], [S.zr, -1, 0]]) {
    const pivot = new THREE.Group(); pivot.position.set(sx * S.track / 2, S.r, z);
    const spin = new THREE.Group(); pivot.add(spin);
    const t = new THREE.Mesh(tireG, tireM); t.castShadow = true; spin.add(t);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(tr * .64, tr * .64, tw * .9, 28, 1, true), rimM); barrel.rotation.z = Math.PI / 2; spin.add(barrel);
    const face = new THREE.Mesh(new THREE.TorusGeometry(tr * .63, .012, 6, 36), rimM); face.rotation.y = Math.PI / 2; face.position.x = sx * tw * .42; spin.add(face);
    const nSp = S.spokes || (S.low ? 10 : 5);
    for (let i = 0; i < nSp; i++) { const s = new THREE.Mesh(spokeG, rimM); s.rotation.x = i / nSp * Math.PI * 2; s.position.x = sx * (tw * .38) - (sx > 0 ? .02 : -.02); spin.add(s); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(.06, .07, .05, 16), rimM); hub.rotation.z = Math.PI / 2; hub.position.x = sx * tw * .4; spin.add(hub);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, .052, 12), chrome); cap.rotation.z = Math.PI / 2; cap.position.x = sx * tw * .41; spin.add(cap);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(tr * .55, tr * .55, .028, 28), new THREE.MeshStandardMaterial({ color: 0x8a8580, metalness: .8, roughness: .45 })); disc.rotation.z = Math.PI / 2; disc.position.x = sx * .02; pivot.add(disc);
    const cal = new THREE.Mesh(new RoundedBoxGeometry(.07, .16, .13, 2, .02), new THREE.MeshStandardMaterial({ color: S.low ? 0xd23a1e : 0x2d2d2f, roughness: .4 })); cal.position.set(sx * .05, .13, -.06); pivot.add(cal);
    root.add(pivot); wheels.push({ pivot, spin, front, sx });
  }
  // headlight beams
  const beams = [];
  for (const sx of [1, -1]) { const s = new THREE.SpotLight(0xfff1d6, 0, 120, .45, .5, 1.3); s.position.set(sx * .6, .7, zMax); const tg = new THREE.Object3D(); tg.position.set(sx * .9, 0, zMax + 25); body.add(s, tg); s.target = tg; beams.push(s); }
  const tailGlow = new THREE.PointLight(0xff2010, 0, 6, 2); tailGlow.position.set(0, .7, zMin - .4); body.add(tailGlow);
  // record rest positions for damage
  for (const m of deform) { const p = m.geometry.attributes.position; m.userData.rest = p.array.slice(); m.userData.restN = m.geometry.attributes.normal.array.slice(); const c = new Float32Array(p.count * 3).fill(1); m.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  return { root, body, wheels, lights: L, beams, tailGlow, paint, paintPlain, glass, rims: [rimM], deform, sideMirrors, profile: { top, hw, belt, roofY, cab0, cab1, zMin, zMax } };
}

function plateCanvas(txt) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#f3f2ec'; g.fillRect(0, 0, 256, 64); g.strokeStyle = '#1d3f8a'; g.lineWidth = 4; g.strokeRect(2, 2, 252, 60);
  g.fillStyle = '#1d3f8a'; g.fillRect(2, 2, 38, 60); g.fillStyle = '#fff'; g.font = 'bold 15px sans-serif'; g.fillText('RL', 9, 38);
  g.fillStyle = '#121212'; g.font = 'bold 34px sans-serif'; g.fillText(txt, 54, 45); return c;
}

// ---- detailed model loaded from a glTF (optional, not shipped: the supercar uses the procedural model) ----
function buildFromGLTF(S, gltf) {
  const B = BODY.sport, root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const top = z => interp(B.top, z), hw = z => interp(B.halfW, z), belt = z => interp(B.belt, z), roofY = z => interp(B.roof, z);
  const paint = new THREE.MeshPhysicalMaterial({ color: S.paint, metalness: .65, roughness: .28, clearcoat: 1, clearcoatRoughness: .04, vertexColors: true });
  const paintPlain = paint.clone(); paintPlain.vertexColors = false;
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0a0d10, metalness: .25, roughness: .02, transparent: true, opacity: .55, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.5 });
  const lampMat = (c, e, op) => { const m = new THREE.MeshPhysicalMaterial({ color: c, roughness: .05, metalness: .3, clearcoat: 1, emissive: e, emissiveIntensity: 0, transparent: !!op, opacity: op || 1 }); m.userData.base = e; return m; };
  const L = { head: lampMat(0xb8c2c8, 0xfff3dc), drl: lampMat(0xdfe6ee, 0xe8f0ff), tail: lampMat(0x5a0a0c, 0xff1010), rev: lampMat(0xd0d3d6, 0xffffff), indL: lampMat(0x6a4208, 0xff9a10), indR: lampMat(0x6a4208, 0xff9a10) };
  L.brake = L.tail; L.shared = true;
  const inner = gltf.scene.clone(true); inner.rotation.y = Math.PI; body.add(inner);
  const deform = [];
  inner.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const n = o.material.name;
    if (n === 'Body_Color') { // dequantize so dents work in metres, and keep the authored normals to restore after repairs
      const src = o.geometry, g = new THREE.BufferGeometry(), P = src.attributes.position, N = src.attributes.normal;
      const pa = new Float32Array(P.count * 3), na = new Float32Array(P.count * 3);
      for (let i = 0; i < P.count; i++) { pa[i * 3] = P.getX(i); pa[i * 3 + 1] = P.getY(i); pa[i * 3 + 2] = P.getZ(i); if (N) { na[i * 3] = N.getX(i); na[i * 3 + 1] = N.getY(i); na[i * 3 + 2] = N.getZ(i); } }
      g.setAttribute('position', new THREE.BufferAttribute(pa, 3)); g.setAttribute('normal', new THREE.BufferAttribute(na, 3)); if (src.index) g.setIndex(src.index.clone());
      for (const k in src.attributes) if (k !== 'position' && k !== 'normal') g.setAttribute(k, src.attributes[k].clone());
      if (!N) g.computeVertexNormals(); g.computeBoundingSphere(); o.geometry = g; o.material = paint; deform.push(o); }
    else if (n === 'Glass_Gray') { o.material = glass; o.renderOrder = 2; o.castShadow = false; }
    else if (n === 'Projector_Glass') o.material = L.head;
    else if (n === 'Taillight_Glass') o.material = L.tail;
    else if (n === 'Turn_Signal_LED') o.material = L.drl;
    else {
      o.material = o.material.clone(); o.material.envMapIntensity = 1.2;
      // the model's cabin ships pale grey; a supercar cabin is black leather with carbon and red stitching
      if (n === 'Interior_light') { o.material.color.setHex(0x1b1b1d); o.material.roughness = .7; }
      if (n === 'Interior_dark') o.material.color.setHex(0x111113);
      if (n === 'Leather') { o.material.color.setHex(0x26201d); o.material.roughness = .55; }
      if (n === 'Carpet') o.material.color.setHex(0x161617);
    }
  });
  for (const nm of ['steering_wheel']) { const o = inner.getObjectByName(nm); if (o) o.visible = false; }
  root.updateMatrixWorld(true);
  // wheels: re-parent each glTF wheel under our steer pivot + spin group
  const wheels = [];
  for (const [nm, front, sx] of [['wheel_fl', 1, 1], ['wheel_fr', 1, -1], ['wheel_rl', 0, 1], ['wheel_rr', 0, -1]]) {
    const node = inner.getObjectByName(nm); if (!node) continue;
    const box = new THREE.Box3().setFromObject(node), c = box.getCenter(new THREE.Vector3());
    const pivot = new THREE.Group(); pivot.position.set(c.x, c.y, c.z); root.add(pivot);
    const spin = new THREE.Group(); pivot.add(spin); pivot.updateMatrixWorld(true);
    spin.attach(node);
    wheels.push({ pivot, spin, front, sx });
  }
  // indicators and reversing lamps (the model has none): small lenses at the corners
  const place = (m, x, y, z) => { m.position.set(x, y, z); body.add(m); return m; };
  for (const sx of [1, -1]) { place(new THREE.Mesh(new THREE.BoxGeometry(.05, .03, .12), sx > 0 ? L.indL : L.indR), sx * .93, .62, 1.75); }
  place(new THREE.Mesh(new THREE.BoxGeometry(.22, .03, .02), L.rev), 0, .42, -2.255);
  const plate = new THREE.CanvasTexture(plateCanvas('G 77031')); plate.colorSpace = THREE.SRGBColorSpace;
  const pm = new THREE.MeshStandardMaterial({ map: plate, roughness: .4 });
  const pr = new THREE.Mesh(new THREE.PlaneGeometry(.46, .11), pm); pr.rotation.y = Math.PI; place(pr, 0, .5, -2.245);
  const beams = [];
  for (const sx of [1, -1]) { const s = new THREE.SpotLight(0xfff1d6, 0, 120, .45, .5, 1.3); s.position.set(sx * .6, .62, 2.2); const tg = new THREE.Object3D(); tg.position.set(sx * .9, 0, 27); body.add(s, tg); s.target = tg; beams.push(s); }
  const tailGlow = new THREE.PointLight(0xff2010, 0, 6, 2); tailGlow.position.set(0, .7, -2.6); body.add(tailGlow);
  for (const m of deform) { const p = m.geometry.attributes.position; m.userData.rest = p.array.slice(); m.userData.restN = m.geometry.attributes.normal.array.slice(); const c = new Float32Array(p.count * 3).fill(1); m.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  // mirror glass on the door mirrors (the model has painted housings only)
  const sideMirrors = [];
  for (const sx of [1, -1]) { const g = new THREE.Mesh(new THREE.PlaneGeometry(.15, .075), new THREE.MeshStandardMaterial({ color: 0xa9b6bf, metalness: 1, roughness: .02 })); g.position.set(sx * .985, .985, .555); g.rotation.y = Math.PI + sx * .18; body.add(g); sideMirrors.push({ mesh: g, sx }); }
  const rims = []; for (const w of wheels) w.spin.traverse(o => { if (o.isMesh && /rim/i.test(o.material.name)) { if (!rims.includes(o.material)) { o.material = o.material.clone(); rims.push(o.material); } else o.material = rims[rims.indexOf(o.material)]; } });
  return { root, body, wheels, lights: L, beams, tailGlow, paint, paintPlain, glass, rims, deform, gltf: true, sideMirrors,
    profile: { top, hw, belt, roofY, cab0: B.cabin[0], cab1: B.cabin[1], zMin: -2.26, zMax: 2.26 } };
}

// the hypercar: Khronos "Car Concept" (CC BY 4.0, logos removed), +Z forward and +X left like our frame
const dequant = o => {
  const src = o.geometry, g = new THREE.BufferGeometry(), P = src.attributes.position, N = src.attributes.normal;
  const pa = new Float32Array(P.count * 3), na = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) { pa[i * 3] = P.getX(i); pa[i * 3 + 1] = P.getY(i); pa[i * 3 + 2] = P.getZ(i); if (N) { na[i * 3] = N.getX(i); na[i * 3 + 1] = N.getY(i); na[i * 3 + 2] = N.getZ(i); } }
  g.setAttribute('position', new THREE.BufferAttribute(pa, 3)); g.setAttribute('normal', new THREE.BufferAttribute(na, 3)); if (src.index) g.setIndex(src.index.clone());
  for (const k in src.attributes) if (k !== 'position' && k !== 'normal') g.setAttribute(k, src.attributes[k].clone());
  if (!N) g.computeVertexNormals(); g.computeBoundingSphere(); o.geometry = g;
};
function buildFromConcept(S, gltf) {
  const B = BODY.hyper, root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const top = z => interp(B.top, z), hw = z => interp(B.halfW, z), belt = z => interp(B.belt, z), roofY = z => interp(B.roof, z);
  const paint = new THREE.MeshPhysicalMaterial({ color: S.paint, metalness: .7, roughness: .3, clearcoat: 1, clearcoatRoughness: .03, vertexColors: true });
  const paintPlain = paint.clone(); paintPlain.vertexColors = false;
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0a0d10, metalness: .25, roughness: .02, transparent: true, opacity: .6, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.5 });
  const lampMat = (c, e) => { const m = new THREE.MeshPhysicalMaterial({ color: c, roughness: .05, metalness: .3, clearcoat: 1, emissive: e, emissiveIntensity: 0 }); m.userData.base = e; return m; };
  const L = { head: lampMat(0xc8d0d6, 0xf4f7ff), drl: lampMat(0xdfe6ee, 0xe8f0ff), tail: lampMat(0x5a0a0c, 0xff1010), rev: lampMat(0xd0d3d6, 0xffffff), indL: lampMat(0x6a4208, 0xff9a10), indR: lampMat(0x6a4208, 0xff9a10) };
  L.brake = L.tail; L.shared = true;
  const inner = gltf.scene.clone(true); inner.position.y = .125; body.add(inner);
  const deform = [];
  // the source model has its front wheels turned: straighten them to match the rear ones
  for (const [f, r] of [['WheelFrontL', 'WheelRearL'], ['WheelFrontR', 'WheelRearR']]) { const a = inner.getObjectByName(f), b = inner.getObjectByName(r); if (a && b) a.quaternion.copy(b.quaternion); }
  for (const nm of ['InteriorSteeringCylinder', 'InteriorSteeringHandleL', 'InteriorSteeringHandleR']) { const o = inner.getObjectByName(nm); if (o) o.visible = false; }
  inner.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const n = o.material.name;
    if (/^Paint/.test(n)) { dequant(o); o.material = paint; deform.push(o); }
    else if (n === 'Glass') { o.material = glass; o.renderOrder = 2; o.castShadow = false; }
    else if (n === 'Headlight') o.material = L.head;
    else if (n === 'Brakelight') o.material = L.tail;
    else if (n === 'Signallight') o.material = L.drl;
    else { o.material = o.material.clone(); o.material.envMapIntensity = 1.2; if (o.material.transmission) { o.material.transmission = 0; o.material.transparent = true; o.material.opacity = .5; } }
  });
  root.updateMatrixWorld(true);
  const wheels = [], WN = [['WheelFrontL', 1, 1], ['WheelFrontR', 1, -1], ['WheelRearL', 0, 1], ['WheelRearR', 0, -1]];
  for (const [nm, front, sx] of WN) {
    const node = inner.getObjectByName(nm); if (!node) continue;
    node.updateMatrixWorld(true); const c = new THREE.Vector3().setFromMatrixPosition(node.matrixWorld);
    const pivot = new THREE.Group(); pivot.position.copy(c); root.add(pivot);
    const spin = new THREE.Group(); pivot.add(spin); pivot.updateMatrixWorld(true);
    spin.attach(node);
    wheels.push({ pivot, spin, front, sx });
  }
  // reshape: bake every body mesh into body space and run it through the variant's warp (normals by the warp's Jacobian)
  const WP = makeWarp(S.key), wf = WP ? WP.f : (x, y, z) => [x, y, z];
  if (WP) {
    const meshes = []; inner.traverse(o => { if (o.isMesh) meshes.push(o); });
    body.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(body.matrixWorld).invert(), M4 = new THREE.Matrix4(), N3 = new THREE.Matrix3(), v = new THREE.Vector3(), nv = new THREE.Vector3(), e = .004;
    for (const o of meshes) {
      if (!deform.includes(o)) dequant(o);
      const g = o.geometry; M4.multiplyMatrices(inv, o.matrixWorld); N3.getNormalMatrix(M4);
      const P = g.attributes.position, N = g.attributes.normal;
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(M4);
        const q = wf(v.x, v.y, v.z);
        if (N) {
          // Jacobian columns by finite differences, then n' = J^-T n
          const ax = wf(v.x + e, v.y, v.z), ay = wf(v.x, v.y + e, v.z), az = wf(v.x, v.y, v.z + e);
          const J = [(ax[0] - q[0]) / e, (ay[0] - q[0]) / e, (az[0] - q[0]) / e, (ax[1] - q[1]) / e, (ay[1] - q[1]) / e, (az[1] - q[1]) / e, (ax[2] - q[2]) / e, (ay[2] - q[2]) / e, (az[2] - q[2]) / e];
          const cof = [J[4] * J[8] - J[5] * J[7], J[5] * J[6] - J[3] * J[8], J[3] * J[7] - J[4] * J[6], J[2] * J[7] - J[1] * J[8], J[0] * J[8] - J[2] * J[6], J[1] * J[6] - J[0] * J[7], J[1] * J[5] - J[2] * J[4], J[2] * J[3] - J[0] * J[5], J[0] * J[4] - J[1] * J[3]];
          nv.fromBufferAttribute(N, i).applyMatrix3(N3);
          const nx = cof[0] * nv.x + cof[1] * nv.y + cof[2] * nv.z, ny = cof[3] * nv.x + cof[4] * nv.y + cof[5] * nv.z, nz = cof[6] * nv.x + cof[7] * nv.y + cof[8] * nv.z, l = Math.hypot(nx, ny, nz) || 1;
          N.setXYZ(i, nx / l, ny / l, nz / l);
        }
        P.setXYZ(i, q[0], q[1], q[2]);
      }
      P.needsUpdate = true; if (N) N.needsUpdate = true; g.computeBoundingSphere(); g.computeBoundingBox();
      body.add(o); o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1);
    }
    // wheels sit outside the warp: move each into its new arch and scale it
    for (const w of wheels) { const c = w.pivot.position.clone(); w.pivot.position.set(c.x * WP.V.xs, c.y * WP.V.wheel + WP.Y(0), WP.Z(c.z)); w.spin.scale.setScalar(WP.V.wheel); }
  }
  const place = (m, x, y, z) => { const q = wf(x, y, z); m.position.set(q[0], q[1], q[2]); body.add(m); return m; };
  for (const sx of [1, -1]) { place(new THREE.Mesh(new THREE.BoxGeometry(.04, .025, .1), sx > 0 ? L.indL : L.indR), sx * .86, .8, 2.12); place(new THREE.Mesh(new THREE.BoxGeometry(.03, .025, .09), sx > 0 ? L.indL : L.indR), sx * .9, 1.1, -1.36); }
  place(new THREE.Mesh(new THREE.BoxGeometry(.24, .03, .02), L.rev), 0, .5, -1.93);
  const plate = new THREE.CanvasTexture(plateCanvas(S.plate || 'Z 1')); plate.colorSpace = THREE.SRGBColorSpace;
  const pr = new THREE.Mesh(new THREE.PlaneGeometry(.46, .11), new THREE.MeshStandardMaterial({ map: plate, roughness: .4 })); pr.rotation.y = Math.PI; place(pr, 0, .62, -1.955);
  const beams = [];
  for (const sx of [1, -1]) { const s = new THREE.SpotLight(0xf4f7ff, 0, 120, .45, .5, 1.3); s.position.set(...wf(sx * .62, .78, 2.3)); const tg = new THREE.Object3D(); tg.position.set(sx * .9, 0, 27); body.add(s, tg); s.target = tg; beams.push(s); }
  const tailGlow = new THREE.PointLight(0xff2010, 0, 6, 2); tailGlow.position.set(...wf(0, .9, -2.3)); body.add(tailGlow);
  for (const m of deform) { const p = m.geometry.attributes.position; m.userData.rest = p.array.slice(); m.userData.restN = m.geometry.attributes.normal.array.slice(); const c = new Float32Array(p.count * 3).fill(1); m.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  const sideMirrors = [];
  for (const sx of [1, -1]) { const g = new THREE.Mesh(new THREE.PlaneGeometry(.2, .07), new THREE.MeshStandardMaterial({ color: 0xa9b6bf, metalness: 1, roughness: .02 })); g.position.set(...wf(sx * 1.045, 1.085, .262)); g.rotation.y = Math.PI + sx * .12; body.add(g); sideMirrors.push({ mesh: g, sx }); }
  const rims = []; for (const w of wheels) w.spin.traverse(o => { if (o.isMesh && /^Rim1$/.test(o.material.name)) { const i = rims.findIndex(m => m.name === o.material.name); if (i < 0) { o.material = o.material.clone(); rims.push(o.material); } else o.material = rims[i]; } });
  return { root, body, wheels, lights: L, beams, tailGlow, paint, paintPlain, glass, rims, deform, gltf: true, sideMirrors,
    profile: WP ? { top: z => WP.Y(top(invZ(WP, z))), hw: z => hw(invZ(WP, z)) * WP.V.xs, belt: z => WP.Y(belt(invZ(WP, z))), roofY: z => WP.Y(roofY(invZ(WP, z))), cab0: WP.Z(B.cabin[0]), cab1: WP.Z(B.cabin[1]), zMin: WP.Z(-1.94), zMax: WP.Z(2.42) }
      : { top, hw, belt, roofY, cab0: B.cabin[0], cab1: B.cabin[1], zMin: -1.94, zMax: 2.42 } };
}
// inverse of the (monotone) length warp, by bisection
function invZ(WP, z) { let a = -4, b = 4; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (WP.Z(m) < z) a = m; else b = m; } return (a + b) / 2; }
