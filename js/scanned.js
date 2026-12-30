// Photo-scanned models from Poly Haven (CC0): rock faces, cliffs, boulders, shrubs, a stone fort and harbour props.
// Each model comes in a near version and, for the rocks, a cheap far version; the instances swap between them by distance.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { heightAt, coastZ, cliffK, landDist, VILLAGES } from './terrain.js';
import { addSolidCircle } from './data.js';
import { roadDist } from './roads.js';

const A = {};   // id -> { near: [{geo, mat}], far: [...], size: Vector3, minY, front: angle of the scanned face in the model's frame }

export async function loadScanned(url = 'data/env.b64.txt') {
  const all = JSON.parse(await (await fetch(url)).text()), loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  await Promise.all(Object.entries(all).map(async ([key, b64]) => {
    const [id, lvl] = key.split('.'), bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const gl = await new Promise((res, rej) => loader.parse(u.buffer, '', res, rej)); gl.scene.updateMatrixWorld(true);
    const parts = []; gl.scene.traverse(o => { if (!o.isMesh) return; const g = o.geometry.clone();
      // unpack quantized / interleaved attributes to plain floats first, then bake the node's transform in
      for (const k of Object.keys(g.attributes)) { const a = g.attributes[k]; if (a.isInterleavedBufferAttribute || a.normalized || !(a.array instanceof Float32Array)) { const n = a.count, s = a.itemSize, f = new Float32Array(n * s); for (let i = 0; i < n; i++) for (let c = 0; c < s; c++) f[i * s + c] = a.getComponent(i, c); g.setAttribute(k, new THREE.BufferAttribute(f, s)); } }
      g.applyMatrix4(o.matrixWorld);
      const m = o.material; if (m.alphaTest > 0 || m.transparent) { m.side = THREE.DoubleSide; if (!m.transparent) m.alphaTest = .5; }
      m.envMapIntensity = .9; if (!m.transparent && m.alphaTest === 0 && /rock|boulder|mountain|cliff/.test(id)) m.color.setRGB(1.28, 1.32, 1.38);   // these scans are dark; lift them to sit in the bright southern light
      parts.push({ geo: g, mat: m }); });
    (A[id] = A[id] || {})[lvl] = parts;
  }));
  for (const [id, a] of Object.entries(A)) {
    const box = new THREE.Box3(); for (const p of a.near) { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox); }
    a.size = box.getSize(new THREE.Vector3()); a.minY = box.min.y; a.cx = (box.min.x + box.max.x) / 2; a.cz = (box.min.z + box.max.z) / 2;
    // which way does the scanned surface face? area-weighted average of the outward normals (an open back has none)
    let fx = 0, fz = 0; for (const p of a.near) { const P = p.geo.attributes.position, I = p.geo.index, n = I ? I.count : P.count, v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
      for (let t = 0; t < n; t += 3) { for (let q = 0; q < 3; q++) v[q].fromBufferAttribute(P, I ? I.getX(t + q) : t + q); e1.subVectors(v[1], v[0]); e2.subVectors(v[2], v[0]); e1.cross(e2); fx += e1.x; fz += e1.z; } }
    a.front = Math.atan2(fx, fz); a.open = Math.hypot(fx, fz);
  }
  return A;
}

// ---------- placement ----------
export function placeScanned(scene, R, veg) {
  if (!A.rock_face_01) return null;
  let seed = 9173; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const L = {}; const put = (id, x, z, yaw, s, sink = .15, y) => { const a = A[id]; if (!a) return;
    const gy = y !== undefined ? y : heightAt(x, z); (L[id] = L[id] || []).push({ x, y: gy - a.minY * s - a.size.y * s * sink, z, yaw, s }); };
  const faceTo = (id, dirAngle) => dirAngle - A[id].front;    // turn the model so its scanned face looks along dirAngle
  const cor = R.corniche, C = cor ? cor.C : [];
  const edge = cor ? cor.W / 2 + .6 : 4;
  const clearOfRoad = (x, z, r) => roadDist(R, x, z) > r;

  // A. cuttings: where the hillside rises beside the road, a rock face takes the place of the smooth bank (every road)
  const ALLC = R.roads.filter(r => r.e && r.e.follow && r.C).flatMap(r => r.C);
  for (let k = 0; k < ALLC.length; k += 3) {
    const c = ALLC[k]; if (c.raised) continue;
    for (const side of [1, -1]) {
      const ox = c.lx * side, oz = c.lz * side, rise = heightAt(c.x + ox * (edge + 11), c.z + oz * (edge + 11)) - c.h;
      if (rise < 3.2 || rnd() > .6) continue;
      const id = rise > 14 && rnd() < .5 ? 'mountainside' : rise > 7 && rnd() < .5 ? 'namaqualand_cliff_01' : rnd() < .5 ? 'rock_face_01' : 'rock_face_02';
      const s = Math.min(3.2, .9 + rise / 7 + rnd() * .6) * (id === 'mountainside' ? .8 : 1), back = edge + 3.5 + A[id].size.z * s * .3 + rnd() * 2;
      const x = c.x + ox * back, z = c.z + oz * back; if (!clearOfRoad(x, z, 2.5)) continue;
      put(id, x, z, faceTo(id, Math.atan2(-ox, -oz)) + (rnd() - .5) * .5, s * 1.25, .45);
    }
  }
  // B. steep ground near the road: outcrops facing downhill
  for (let k = 0; k < 2600; k++) {
    const c = ALLC[Math.floor(rnd() * ALLC.length)]; if (!c) break; const a = rnd() * 6.283, r = 18 + rnd() * 160, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
    if (landDist(x, z) < 20) continue;
    const h = heightAt(x, z), gx = heightAt(x + 3, z) - heightAt(x - 3, z), gz = heightAt(x, z + 3) - heightAt(x, z - 3), sl = Math.hypot(gx, gz) / 6;
    if (sl < .48 || !clearOfRoad(x, z, 8)) continue;
    const id = ['rock_face_01', 'rock_face_02', 'namaqualand_cliff_01', 'mountainside'][Math.floor(rnd() * 4)], s = 1.2 + rnd() * 2.2;
    put(id, x, z, faceTo(id, Math.atan2(-gx, -gz)) + (rnd() - .5) * .6, s, .5);
    if (L[id].length > 900) break;
  }
  // C. sea cliffs on the headlands: full-height scanned faces standing in the water
  for (let x = -1500; x <= 2000; x += 13) {
    const k = cliffK(x); if (k < .42) continue;
    const z = coastZ(x) + 1.5, dz = coastZ(x + 6) - coastZ(x - 6);
    const id = rnd() < .6 ? 'mountainside' : 'namaqualand_cliff_01', top = heightAt(x, z - 26), s = Math.max(2.5, (top + 6) / A[id].size.y) * (.9 + rnd() * .25);
    // face out to sea: the shore normal is (−dz, 12) normalised → angle atan2(-dz, 12) measured from +z towards +x
    put(id, x + (rnd() - .5) * 4, z + 2 + rnd() * 3, faceTo(id, Math.atan2(-dz, 12)) + (rnd() - .5) * .35, s, 0, -4.5);
  }
  // E. boulders: the old lumps' places, now real scanned rocks; small stones along the verges
  for (const [x, h, z, sc] of (veg && veg.rocks) || []) { const id = sc > 2 ? (rnd() < .5 ? 'namaqualand_boulder_03' : 'rock_moss_set_01') : rnd() < .6 ? 'namaqualand_boulder_03' : 'rock_07'; const s = id === 'rock_07' ? sc * 3.2 : sc * .75; put(id, x, z, rnd() * 6.283, s, .25, h); }
  for (let k = 0; k < ALLC.length; k += 2) { if (rnd() > .35) continue; const c = ALLC[k], side = rnd() < .5 ? 1 : -1, off = edge + 1.2 + rnd() * 5; const x = c.x + c.lx * side * off, z = c.z + c.lz * side * off; if (c.raised || !clearOfRoad(x, z, 1)) continue; put('rock_07', x, z, rnd() * 6.283, 1.5 + rnd() * 3, .3); }
  // F. shrubs on open ground near the road
  for (let k = 0; k < 7000; k++) { const c = ALLC[Math.floor(rnd() * ALLC.length)]; if (!c) break; const a = rnd() * 6.283, r = 4 + rnd() * rnd() * 90, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
    if (landDist(x, z) < 12 || !clearOfRoad(x, z, 1.5)) continue; const h = heightAt(x, z); if (h < 2) continue;
    if (rnd() < .3) put('shrub_02', x, z, rnd() * 6.283, .5 + rnd() * .6, .05); }
  // collisions for the big pieces near the road
  for (const id of ['rock_face_01', 'rock_face_02', 'namaqualand_cliff_01', 'mountainside', 'namaqualand_boulder_03', 'rock_moss_set_01']) for (const p of L[id] || []) {
    const rd = roadDist(R, p.x, p.z), r = Math.min(Math.max(A[id].size.x, A[id].size.z) * p.s * .38, rd - 1); if (r > .4 && rd < r + 8) addSolidCircle(p.x, p.z, r, p.y - 2, p.y + A[id].size.y * p.s); }   // never reaching onto the road

  // ---------- instanced meshes, near and far ----------
  const group = new THREE.Group(); group.name = 'scanned'; scene.add(group);
  const NEAR = { modular_fort_01: 1800, mountainside: 260, namaqualand_cliff_01: 230, rock_face_01: 200, rock_face_02: 180, namaqualand_boulder_03: 140, rock_moss_set_01: 140, rock_07: 70, shrub_02: 150, shrub_03: 80, painted_wooden_bench: 120, wooden_crate_01: 120, wooden_barrels_01: 120 };
  const FAR = 1500, sets = [];
  for (const [id, list] of Object.entries(L)) for (const lvl of ['near', 'far']) {
    const parts = A[id][lvl]; if (!parts) continue;
    const meshes = parts.map(p => { const m = new THREE.InstancedMesh(p.geo, p.mat, list.length); m.count = 0; m.frustumCulled = false; m.castShadow = lvl === 'near'; m.receiveShadow = true; group.add(m); return m; });
    sets.push({ id, lvl, list, meshes, near: NEAR[id] || 150, hasFar: !!A[id].far });
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  for (const st of sets) st.mats = st.list.map(p => { const a = A[st.id]; Q.setFromAxisAngle(Y, p.yaw); S.setScalar(p.s); P.set(p.x, p.y, p.z); return new THREE.Matrix4().compose(P, Q, S).multiply(new THREE.Matrix4().makeTranslation(-a.cx, 0, -a.cz)); });
  const update = (cx, cz) => {
    for (const st of sets) {
      let n = 0; const nr2 = st.near * st.near, fr2 = FAR * FAR;
      for (let i = 0; i < st.list.length; i++) { const p = st.list[i], d2 = (p.x - cx) ** 2 + (p.z - cz) ** 2;
        const show = st.lvl === 'near' ? d2 < nr2 : d2 >= nr2 && d2 < fr2;
        if (show) { for (const m of st.meshes) m.setMatrixAt(n, st.mats[i]); n++; } }
      for (const m of st.meshes) { m.count = n; m.instanceMatrix.needsUpdate = true; }
    }
  };
  const counts = Object.fromEntries(Object.entries(L).map(([k, v]) => [k, v.length]));
  return { group, update, counts, lists: L };
}
