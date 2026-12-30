// Real car models for the player cars, built the way the hypercar is: the model's own body, glass, lamps and wheels,
// with our paint, lamp and damage systems wired in, and a body profile measured from the mesh itself.
//   hatch: "Tata Altroz" by Anjal Afghan (CC BY 4.0), badges removed by the author
//   sedan: "Tesla 2018 Model 3" by Ameer Studio (CC BY 4.0), logos removed (simplified for the web)
//   suv:   "SUV luxury" by Michael van Bonn, 3dcity.live (CC BY 4.0)
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const ASSETS = {
  hatch: { file: 'data/car_hatch.b64.txt', rotY: Math.PI / 2, scale: 1, wheelNodes: /^Wheel[ _](front|rear)[ _](left|right)$/,
    paint: /^Paint$/, glass: /^(Glass|Dark glass)$/, head: /^(Headlight bulb|Projector lens|Lamp reflector)$/, drl: /^Running light$/, tail: /^(Tail lamp red|Third brake light)$/, rev: /^Tail lamp clear$/, ind: /^(Turn signal|Side repeater)$/,
    plate: /^(Number plate|Plate letters)$/, hideNodes: /^Cabin$/, rim: /^Wheel silver$/, fullInterior: true, plateY: .56 },
  sedan: { file: 'data/car_sedan.b64.txt', rotY: Math.PI, scale: .009, wheelNodes: /^Wheel_(FL|FR|RL|RR)$/, wheelMats: /^wheels\./,
    paint: /^primary/, glass: /^glass\./, head: /(front_light|^light_night$)/, drl: /^aluminium_light/, tail: /(rear_light|^breaklight|^tembus_red)/, rev: /^revlight/, ind: /^indicator_/,
    plate: /^platnomor/, hideNodes: /^movsteer_1\.0$/, rim: /^wheels\.(2|6)$/, fullInterior: false, plateY: .85 },
  suv: { file: 'data/car_suv.b64.txt', rotY: -Math.PI / 2, scale: 1, wheelMats: /^(tyre|rim)$/,
    paint: /^paint$/, glass: /^glass$/, head: /^lamp$/, drl: /^$/, tail: /^red$/, rev: /^$/, ind: /^amber$/,
    plate: /^plate$/, rim: /^rim$/, fullInterior: true, plateY: .65 },
};

export async function loadAsset(key, GLTFLoader) {
  const A = ASSETS[key]; if (!A) return null;
  const txt = await (await fetch(A.file)).text(), bin = atob(txt.trim()), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Promise((res, rej) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(u.buffer, '', res, rej));
}

// a float, non-interleaved copy of a mesh's geometry with its world transform baked in
function bake(o, M4) {
  const src = o.geometry, g = new THREE.BufferGeometry(), P = src.attributes.position, N = src.attributes.normal, n = P.count;
  const pa = new Float32Array(n * 3), na = new Float32Array(n * 3), v = new THREE.Vector3(), N3 = new THREE.Matrix3().getNormalMatrix(M4);
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M4); pa[i * 3] = v.x; pa[i * 3 + 1] = v.y; pa[i * 3 + 2] = v.z; if (N) { v.fromBufferAttribute(N, i).applyMatrix3(N3).normalize(); na[i * 3] = v.x; na[i * 3 + 1] = v.y; na[i * 3 + 2] = v.z; } }
  g.setAttribute('position', new THREE.BufferAttribute(pa, 3)); if (N) g.setAttribute('normal', new THREE.BufferAttribute(na, 3));
  for (const k in src.attributes) if (k !== 'position' && k !== 'normal') { const a = src.attributes[k], arr = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) arr[i * a.itemSize + c] = a.getComponent ? a.getComponent(i, c) : a.array[i * a.itemSize + c]; g.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize, false)); }
  if (src.index) g.setIndex(Array.from(src.index.array)); if (!N) g.computeVertexNormals();
  for (const gr of src.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
  return g;
}
const mats = o => Array.isArray(o.material) ? o.material : [o.material];

// measure a model without building it: wheel positions, size (for the physics), in our frame
export function measureAsset(key, gltf) {
  const t = prepare(key, gltf); return t.dims;
}

function prepare(key, gltf) {
  const A = ASSETS[key], inner = gltf.scene.clone(true), holder = new THREE.Group(); holder.add(inner);
  inner.rotation.y = A.rotY; inner.scale.setScalar(A.scale); holder.updateMatrixWorld(true);
  // wheels: named nodes, or wheel-material triangles grouped by corner
  const wheelBoxes = [];
  if (A.wheelNodes) inner.traverse(o => { if (!A.wheelNodes.test(o.name || '')) return; let p = o.parent; while (p) { if (wheelBoxes.some(w => w.node === p)) return; p = p.parent; } wheelBoxes.push({ node: o, box: new THREE.Box3().setFromObject(o) }); });
  const all = new THREE.Box3().setFromObject(inner);
  let centres;
  if (wheelBoxes.length === 4) centres = wheelBoxes.map(w => w.box.getCenter(new THREE.Vector3()));
  else {
    // corners of the wheel-material vertices
    const acc = [0, 1, 2, 3].map(() => ({ min: new THREE.Vector3(1e9, 1e9, 1e9), max: new THREE.Vector3(-1e9, -1e9, -1e9) })), mid = all.getCenter(new THREE.Vector3()), v = new THREE.Vector3();
    inner.traverse(o => {
      if (!o.isMesh || !A.wheelMats || !mats(o).some(m => A.wheelMats.test(m.name || ''))) return;
      const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i += 3) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); if (v.y > all.min.y + (all.max.y - all.min.y) * .55) continue; const q = (v.x > mid.x ? 1 : 0) + (v.z > mid.z ? 2 : 0); acc[q].min.min(v); acc[q].max.max(v); }
    });
    centres = acc.map(a => a.min.clone().add(a.max).multiplyScalar(.5));
    wheelBoxes.length = 0; acc.forEach((a, i) => wheelBoxes.push({ node: null, box: new THREE.Box3(a.min, a.max), c: centres[i] }));
  }
  const r = wheelBoxes.reduce((s, w) => s + (w.box.max.y - w.box.min.y) / 2, 0) / 4;
  const ground = Math.min(...wheelBoxes.map(w => w.box.min.y));
  const zs = centres.map(c => c.z).sort((a, b) => a - b), zMid = (zs[0] + zs[1] + zs[2] + zs[3]) / 4, xMid = centres.reduce((s, c) => s + c.x, 0) / 4;
  const off = new THREE.Vector3(-xMid, -ground, -zMid);
  const zf = (zs[2] + zs[3]) / 2 - zMid, zr = (zs[0] + zs[1]) / 2 - zMid, track = centres.reduce((s, c) => s + Math.abs(c.x - xMid), 0) / 2;
  // size from the painted body (some models carry oversized underbody or shadow planes)
  const pb = new THREE.Box3(), v2 = new THREE.Vector3();
  inner.traverse(o => { if (!o.isMesh || !mats(o).some(m => A.paint.test(m.name || ''))) return; const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i += 5) pb.expandByPoint(v2.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld)); });
  const bb = pb.isEmpty() ? all : pb;
  const dims = { L: bb.max.z - bb.min.z, W: Math.min(2.1, (bb.max.x - bb.min.x) * .96), H: bb.max.y - ground, r, zf, zr, track: track };
  return { A, inner, holder, wheelBoxes, centres, off, dims };
}

export function buildFromAsset(S, gltf, plateCanvas) {
  const T = prepare(S.key, gltf), A = T.A, root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  T.inner.position.copy(T.off); T.holder.updateMatrixWorld(true);
  const paint = new THREE.MeshPhysicalMaterial({ color: S.paint, metalness: .6, roughness: .3, clearcoat: 1, clearcoatRoughness: .04, vertexColors: true });
  paint.side = THREE.DoubleSide; const paintPlain = paint.clone(); paintPlain.vertexColors = false;
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0a0d10, metalness: .25, roughness: .02, transparent: true, opacity: .55, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.5 });
  const lampMat = (c, e) => { const m = new THREE.MeshPhysicalMaterial({ color: c, roughness: .05, metalness: .3, clearcoat: 1, emissive: e, emissiveIntensity: 0 }); m.userData.base = e; return m; };
  const L = { head: lampMat(0xc8d0d6, 0xfff4e0), drl: lampMat(0xdfe6ee, 0xe8f0ff), tail: lampMat(0x5a0a0c, 0xff1010), rev: lampMat(0xd0d3d6, 0xffffff), indL: lampMat(0x6a4208, 0xff9a10), indR: lampMat(0x6a4208, 0xff9a10) };
  L.brake = L.tail; L.shared = true;
  const pick = n => A.paint.test(n) ? 'paint' : A.glass.test(n) ? 'glass' : A.head.test(n) ? 'head' : A.drl.test(n) && A.drl.source !== '^$' ? 'drl' : A.tail.test(n) ? 'tail' : A.rev.test(n) && A.rev.source !== '^$' ? 'rev' : A.ind.test(n) ? 'ind' : A.plate.test(n) ? 'plate' : 'other';
  // wheel pivots
  const wheels = [], spins = [];
  T.wheelBoxes.forEach((w, i) => {
    const c = (w.c || w.box.getCenter(new THREE.Vector3())).clone().add(T.off);
    const pivot = new THREE.Group(); pivot.position.copy(c); root.add(pivot); const spin = new THREE.Group(); pivot.add(spin);
    wheels.push({ pivot, spin, front: c.z > 0 ? 1 : 0, sx: c.x > 0 ? 1 : -1, c }); spins.push(spin);
  });
  // wheel order the vehicle expects: front-left, front-right, rear-left, rear-right (+X is left)
  wheels.sort((a, b) => (b.front - a.front) || (b.sx - a.sx));
  const meshes = []; T.inner.traverse(o => { if (o.isMesh) meshes.push(o); });
  const hiddenNode = o => { let p = o; while (p) { if (A.hideNodes && A.hideNodes.test(p.name || '')) return true; p = p.parent; } return false; };
  const wheelOf = o => { let p = o; while (p) { const k = T.wheelBoxes.findIndex(w => w.node === p); if (k >= 0) return T.wheelBoxes[k]; p = p.parent; } return null; };
  const deform = [], rims = [], paintPts = [], glassPts = [], bodyPts = [], platePts = [];
  const add = (geo, mat, parent, isPaint) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; parent.add(m); if (isPaint) deform.push(m); return m; };
  const wheelIndex = c => { let best = 0, bd = 1e9; wheels.forEach((w, i) => { const d = Math.hypot(w.c.x - c.x, w.c.z - c.z); if (d < bd) { bd = d; best = i; } }); return [best, bd]; };
  for (const o of meshes) {
    if (hiddenNode(o)) continue;
    const g0 = bake(o, o.matrixWorld), wb = wheelOf(o);
    const list = mats(o);
    // split multi-material meshes into one geometry per material
    const parts = g0.groups.length ? g0.groups.map(gr => ({ mat: list[gr.materialIndex] || list[0], start: gr.start, count: gr.count })) : [{ mat: list[0], start: 0, count: g0.index ? g0.index.count : g0.attributes.position.count }];
    for (const part of parts) {
      const name = (part.mat && part.mat.name) || '';
      const idx = g0.index ? g0.index.array.slice(part.start, part.start + part.count) : null;
      const geo = new THREE.BufferGeometry(); for (const k in g0.attributes) geo.setAttribute(k, g0.attributes[k]);
      if (idx) geo.setIndex(Array.from(idx)); else geo.setDrawRange(part.start, part.count);
      const kind = pick(name);
      // wheels: whole wheel nodes go to their pivot; wheel materials on merged meshes are split per corner
      if (wb) { const w = wheels.find(q => q.c.distanceTo(wb.box.getCenter(new THREE.Vector3()).add(T.off)) < .05) || wheels[wheelIndex(wb.box.getCenter(new THREE.Vector3()).add(T.off))[0]]; const m = add(geo, cloneMat(part.mat), w.spin, false); m.position.copy(w.pivot.position).negate(); if (A.rim.test(name)) rims.push(m.material); continue; }
      if (A.wheelMats && A.wheelMats.test(name) && !wb && !(A.wheelNodes && T.wheelBoxes.some(q => q.node))) {
        const P = geo.attributes.position, I = geo.index ? geo.index.array : null, per = wheels.map(() => []), rest = [];
        const tri = I ? I.length / 3 : P.count / 3, v = new THREE.Vector3();
        for (let t = 0; t < tri; t++) {
          const a = I ? I[t * 3] : t * 3, b = I ? I[t * 3 + 1] : t * 3 + 1, c = I ? I[t * 3 + 2] : t * 3 + 2;
          v.set((P.getX(a) + P.getX(b) + P.getX(c)) / 3, (P.getY(a) + P.getY(b) + P.getY(c)) / 3, (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3);
          const [k, d] = wheelIndex(v); if (d < T.dims.r * 1.25 && v.y < T.dims.r * 2.1) per[k].push(a, b, c); else rest.push(a, b, c);
        }
        per.forEach((ix, k) => { if (!ix.length) return; const gg = new THREE.BufferGeometry(); for (const kk in geo.attributes) gg.setAttribute(kk, geo.attributes[kk]); gg.setIndex(ix); const m = add(gg, cloneMat(part.mat), wheels[k].spin, false); m.position.copy(wheels[k].pivot.position).negate(); if (A.rim.test(name)) rims.push(m.material); });
        if (rest.length) { const gg = new THREE.BufferGeometry(); for (const kk in geo.attributes) gg.setAttribute(kk, geo.attributes[kk]); gg.setIndex(rest); add(gg, cloneMat(part.mat), body, false); }
        continue;
      }
      const sample = (arr, step = 7) => { const P = geo.attributes.position, I = geo.index ? geo.index.array : null, n = I ? I.length : P.count; for (let i = 0; i < n; i += step) { const j = I ? I[i] : i; arr.push(P.getX(j), P.getY(j), P.getZ(j)); } };
      if (kind === 'paint') { const m = add(ownGeo(geo), paint, body, true); sample(paintPts); sample(bodyPts); void m; }
      else if (kind === 'glass') { const m = add(geo, glass, body, false); m.renderOrder = 2; m.castShadow = false; sample(glassPts, 3); sample(bodyPts); }
      else if (kind === 'plate') { sample(platePts, 1); }
      else if (kind === 'ind') { geo.computeBoundingBox(); const cx = (geo.boundingBox.min.x + geo.boundingBox.max.x) / 2; add(geo, cx > 0 ? L.indL : L.indR, body, false); }
      else if (kind !== 'other') add(geo, L[kind], body, false);
      else { const m = add(geo, cloneMat(part.mat), body, false); if (A.rim.test(name)) rims.push(m.material); sample(bodyPts, 11); }
    }
  }
  // number plates: ours, where the model's were (front and back)
  const plate = new THREE.CanvasTexture(plateCanvas(S.plate || 'B 1')); plate.colorSpace = THREE.SRGBColorSpace;
  const pm = new THREE.MeshStandardMaterial({ map: plate, roughness: .4 });
  let zMin = 1e9, zMax = -1e9; for (let i = 2; i < paintPts.length; i += 3) { zMin = Math.min(zMin, paintPts[i]); zMax = Math.max(zMax, paintPts[i]); }
  for (const end of [1, -1]) {
    let n = 0, x = 0, y = 0, z = 0; for (let i = 0; i < platePts.length; i += 3) if (Math.sign(platePts[i + 2]) === end) { x += platePts[i]; y += platePts[i + 1]; z = end > 0 ? Math.max(z, platePts[i + 2]) : Math.min(z, platePts[i + 2]); n++; }
    if (!n) continue;
    const pr = new THREE.Mesh(new THREE.PlaneGeometry(.46, .11), pm); pr.position.set(x / n, y / n, z + end * .012); if (end < 0) pr.rotation.y = Math.PI; body.add(pr);
  }
  // headlight beams and the brake glow
  const beams = [], hw0 = T.dims.track / 2;
  for (const sx of [1, -1]) { const s = new THREE.SpotLight(0xfff4e0, 0, 120, .45, .5, 1.3); s.position.set(sx * hw0 * .75, .7, zMax - .1); const tg = new THREE.Object3D(); tg.position.set(sx * .9, 0, 27); body.add(s, tg); s.target = tg; beams.push(s); }
  const tailGlow = new THREE.PointLight(0xff2010, 0, 6, 2); tailGlow.position.set(0, .9, zMin - .3); body.add(tailGlow);
  for (const m of deform) { const p = m.geometry.attributes.position; m.userData.rest = p.array.slice(); m.userData.restN = m.geometry.attributes.normal.array.slice(); const c = new Float32Array(p.count * 3).fill(1); m.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  // body profile measured from the mesh: width, bonnet/roof line, window line, windscreen and rear window
  const profile = measureProfile(paintPts, glassPts, bodyPts, zMin, zMax);
  return { root, body, wheels: wheels.map(w => ({ pivot: w.pivot, spin: w.spin, front: w.front, sx: w.sx })), lights: L, beams, tailGlow, paint, paintPlain, glass, rims: [...new Set(rims)], deform, gltf: true, sideMirrors: [], profile };
}

function cloneMat(m) { const c = m.clone(); c.envMapIntensity = 1.2; c.side = THREE.DoubleSide; /* seen from inside the cabin too */ if (c.transmission) { c.transmission = 0; c.transparent = true; c.opacity = .5; } return c; }
// paint meshes are dented in place, so they need their own position/normal arrays
function ownGeo(geo) {
  const g = new THREE.BufferGeometry(), I = geo.index ? geo.index.array : null;
  // compact: only the vertices this part uses
  const P = geo.attributes.position, N = geo.attributes.normal, map = new Map(), pos = [], nor = [], ix = [];
  const n = I ? I.length : P.count;
  for (let i = 0; i < n; i++) { const j = I ? I[i] : i; let k = map.get(j); if (k === undefined) { k = pos.length / 3; map.set(j, k); pos.push(P.getX(j), P.getY(j), P.getZ(j)); if (N) nor.push(N.getX(j), N.getY(j), N.getZ(j)); } ix.push(k); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (N) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(ix); if (!N) g.computeVertexNormals();
  return g;
}

function measureProfile(paint, glass, all, zMin, zMax) {
  const B = 48, dz = (zMax - zMin) / B, bin = z => Math.max(0, Math.min(B - 1, Math.floor((z - zMin) / dz)));
  const hw = new Float32Array(B), top = new Float32Array(B).fill(-1), roof = new Float32Array(B).fill(-1), gl = new Float32Array(B).fill(9);
  for (let i = 0; i < paint.length; i += 3) { const b = bin(paint[i + 2]); hw[b] = Math.max(hw[b], Math.abs(paint[i])); top[b] = Math.max(top[b], paint[i + 1]); }
  for (let i = 0; i < all.length; i += 3) { const b = bin(all[i + 2]); roof[b] = Math.max(roof[b], all[i + 1]); }
  for (let i = 0; i < glass.length; i += 3) { if (glass[i + 1] < .55) continue; const b = bin(glass[i + 2]); gl[b] = Math.min(gl[b], glass[i + 1]); }
  // smooth and fill
  const fill = (a, bad) => { for (let i = 0; i < B; i++) if (bad(a[i])) { let l = i, r = i; while (l > 0 && bad(a[l])) l--; while (r < B - 1 && bad(a[r])) r++; a[i] = bad(a[l]) ? a[r] : bad(a[r]) ? a[l] : (a[l] + a[r]) / 2; } };
  fill(top, v => v < 0); fill(roof, v => v < 0); fill(hw, v => v <= 0);
  let g0 = -1, g1 = -1; for (let i = 0; i < B; i++) if (gl[i] < 9) { if (g0 < 0) g0 = i; g1 = i; }
  const belt = Float32Array.from(gl, (v, i) => v < 9 ? v : top[i]);
  const sm = a => { const c = a.slice(); for (let i = 1; i < B - 1; i++) a[i] = (c[i - 1] + 2 * c[i] + c[i + 1]) / 4; return a; };
  for (let it = 0; it < 6; it++) { sm(roof); sm(belt); } sm(hw); sm(top);
  // the cabin roof never dips inside the glasshouse (rails, aerials and badges make the raw maximum ragged)
  if (g0 >= 0) for (let i = g0 + 1; i < g1; i++) roof[i] = Math.max(roof[i], Math.min(roof[i - 1], roof[i + 1]));
  const f = a => z => { const x = (z - zMin) / dz - .5, i = Math.max(0, Math.min(B - 2, Math.floor(x))), t = Math.max(0, Math.min(1, x - i)); return a[i] + (a[i + 1] - a[i]) * t; };
  // windscreen base: the front-most glass at the window line; rear window base the rear-most
  const cab1 = g1 >= 0 ? zMin + (g1 + .5) * dz : zMax * .35, cab0 = g0 >= 0 ? zMin + (g0 + .5) * dz : zMin * .6;
  return { top: f(top), hw: f(hw), belt: f(belt), roofY: f(roof), cab0, cab1, zMin, zMax };
}
