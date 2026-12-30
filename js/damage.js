import * as THREE from 'three';
let crackTex = null;
const JOBS = [];
export function damageUpdate(dt, budget = 2) {
  const t0 = performance.now();
  for (const J of JOBS) {
    while (J.mi < J.meshes.length && performance.now() - t0 < budget) {
      const D = J.meshes[J.mi], pos = D.mesh.geometry.attributes.position, col = D.mesh.geometry.attributes.color, arr = pos.array, R = J.R;
      const end = Math.min(pos.count, D.vi + 6000);
      for (let i = D.vi; i < end; i++) {
        const dx = arr[i * 3] - D.pM.x, dy = arr[i * 3 + 1] - D.pM.y, dz = arr[i * 3 + 2] - D.pM.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d > R * 1.25) continue;
        const f = Math.max(0, 1 - d / R), k = f * f * J.depth * (.8 + Math.random() * .4); if (k <= 0) continue;
        D.idx.push(i); D.off.push(D.nM.x * k - D.upM.x * k * .15, D.nM.y * k * .3 - D.upM.y * k * .15, D.nM.z * k - D.upM.z * k * .15);
        if (col && d < R * .75) { const sc = Math.random() < .6 ? .55 : 1.08, fade = 1 - (1 - Math.min(1, d / (R * 1.1))) * Math.min(1, J.imp / 12); for (let c = 0; c < 3; c++) col.array[i * 3 + c] = Math.min(col.array[i * 3 + c], fade * sc); }
      }
      D.vi = end; if (col) col.needsUpdate = true;
      if (D.vi >= pos.count) J.mi++;
    }
    if (J.mi < J.meshes.length) continue;
    // press the dent in
    J.t += dt; const f = Math.min(1, J.t / .12), step = f - J.applied; J.applied = f;
    if (step > 0) for (const D of J.meshes) { if (!D.idx.length) continue; const arr = D.mesh.geometry.attributes.position.array; for (let k = 0; k < D.idx.length; k++) { const i = D.idx[k] * 3; arr[i] += D.off[k * 3] * step; arr[i + 1] += D.off[k * 3 + 1] * step; arr[i + 2] += D.off[k * 3 + 2] * step; } D.mesh.geometry.attributes.position.needsUpdate = true; }
    // then fix the shading, one part per frame
    if (f >= 1) { while (J.nDone < J.meshes.length && !J.meshes[J.nDone].idx.length) J.nDone++; if (J.nDone < J.meshes.length && performance.now() - t0 < budget + 2) safeNormals(J.meshes[J.nDone++].mesh); }
  }
  for (let i = JOBS.length - 1; i >= 0; i--) if (JOBS[i].mi >= JOBS[i].meshes.length && JOBS[i].applied >= 1 && JOBS[i].nDone >= JOBS[i].meshes.length) JOBS.splice(i, 1);
}
function makeCrack() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0)'; g.fillRect(0, 0, 512, 512); g.strokeStyle = 'rgba(230,235,240,.85)';
  const cx = 256 + (Math.random() - .5) * 200, cy = 256 + (Math.random() - .5) * 150;
  for (let i = 0; i < 26; i++) { let x = cx, y = cy, a = Math.random() * 6.28; g.lineWidth = 1 + Math.random() * 1.5; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 14; k++) { a += (Math.random() - .5) * .6; x += Math.cos(a) * 22; y += Math.sin(a) * 22; g.lineTo(x, y); } g.stroke(); }
  for (let r = 20; r < 120; r += 25) { g.beginPath(); for (let a = 0; a < 6.4; a += .3) g.lineTo(cx + Math.cos(a) * r * (1 + Math.random() * .3), cy + Math.sin(a) * r * (1 + Math.random() * .3)); g.lineWidth = .8; g.stroke(); }
  const t = new THREE.CanvasTexture(c); return t;
}
// Which part of the car took the hit: front and rear have crumple zones (long, soft, built to fold), the sides have a few
// centimetres of door, the roof is thin. The same energy dents a door far deeper than a bumper.
export function zoneOf(car, local) {
  const P = car.model.profile, L = P.zMax - P.zMin, fz = (local.z - P.zMin) / L, W = car.spec.W / 2, side = local.x > 0 ? 'left' : 'right';
  if (local.y > (car.spec.H || 1.4) * .82) return { name: 'roof', key: 'roof', stiff: 110, mech: 1 / 520, label: 'roof' };
  const corner = Math.abs(local.x) > W * .55;
  if (fz > .8) return corner ? { name: 'front ' + side, key: 'frontCorner', stiff: 170, mech: 1 / 360, label: `front ${side} corner`, wheel: side === 'left' ? 0 : 1 } : { name: 'front', key: 'front', stiff: 230, mech: 1 / 420, label: 'front' };
  if (fz < .2) return corner ? { name: 'rear ' + side, key: 'rearCorner', stiff: 200, mech: 1 / 650, label: `rear ${side} corner`, wheel: side === 'left' ? 2 : 3 } : { name: 'rear', key: 'rear', stiff: 260, mech: 1 / 760, label: 'rear' };
  return { name: side + ' side', key: 'side', stiff: 120, mech: 1 / 820, label: `${side} side` };
}
// E: the energy the impact absorbed, in joules. Dents, broken lights and glass, bent steering and engine damage all
// follow from that and from where it landed.
export function applyDamage(car, E, local, nWorld, kind) {
  const kJ = E / 1000; if (kJ < 1.5) return { kJ, zone: null };
  const M = car.model, S = car.spec, Z = zoneOf(car, local);
  const nL = nWorld.clone().applyQuaternion(car.q.clone().invert()).normalize();
  // crush depth grows with the square root of the energy (a spring-like crumple), wider for bigger hits
  const R = .32 + Math.min(1.25, Math.sqrt(kJ) * .085), depth = Math.min(Z.key === 'side' || Z.key === 'roof' ? .34 : .46, Math.sqrt(kJ / Z.stiff) * .62);
  const p = new THREE.Vector3(local.x, local.y, local.z);
  M.body.updateMatrixWorld(true);
  const job = { car, R, depth, imp: Math.sqrt(kJ) * 2, meshes: M.deform.map(mesh => {
    const toMesh = mesh.matrixWorld.clone().invert().multiply(M.body.matrixWorld);
    return { mesh, pM: p.clone().applyMatrix4(toMesh), nM: nL.clone().transformDirection(toMesh), upM: new THREE.Vector3(0, 1, 0).transformDirection(toMesh), vi: 0, idx: [], off: [] };
  }), mi: 0, t: 0, applied: 0, nDone: 0 };
  JOBS.push(job);
  const P = M.profile, out = { kJ, zone: Z, glass: false, lights: false, airbag: false };
  // lights break when their end of the car takes a real knock
  if (kJ > 6 && local.z > P.zMax - .7) { if (!M.lights.head.userData.broken) out.lights = true; M.lights.head.userData.broken = true; M.lights.drl.userData.broken = true; M.lights.head.color.setHex(0x333333); }
  if (kJ > 6 && local.z < P.zMin + .7) { if (!M.lights.tail.userData.broken) out.lights = true; M.lights.tail.userData.broken = true; M.lights.brake.userData.broken = true; }
  // glass: the windscreen in a hard frontal, the side glass in a side hit, everything when the roof is hit
  const glassHit = (Z.key === 'front' && kJ > 45) || (Z.key === 'side' && kJ > 18 && local.y > .55) || (Z.key === 'roof' && kJ > 10) || kJ > 120;
  if (glassHit && M.glass.map !== crackTex) { out.glass = true; if (M.glass.userData.op === undefined) M.glass.userData.op = M.glass.opacity; if (!crackTex) crackTex = makeCrack(); M.glass.map = crackTex; M.glass.opacity = .7; M.glass.needsUpdate = true; }
  // mechanical damage by zone: the engine sits behind the front crumple zone, the wheels at the corners
  const add = Math.min(.95, kJ * Z.mech);
  car.damage = Math.min(1, car.damage + add);
  if (Z.wheel !== undefined && kJ > 8) { const w = car.wheels[Z.wheel]; if (w) w.toe = THREE.MathUtils.clamp((w.toe || 0) + (Math.random() - .3) * kJ * .0012, -.08, .08); car.steerPull = THREE.MathUtils.clamp(car.steerPull + (Z.wheel % 2 ? -1 : 1) * kJ * .0006, -.08, .08); }
  if (Z.key === 'front' || Z.key === 'frontCorner') car.temp = Math.min(1.2, (car.temp || .3) + kJ * .004);   // radiator
  car.power = Math.max(.25, 1 - Math.max(0, car.damage - .45) * 1.3);
  if (kJ > 55 && (Z.key === 'front' || Z.key === 'frontCorner')) { if (!car.airbag) out.airbag = true; car.airbag = true; }
  if (car.damage >= .92) { car.engineOn = false; car.dead = true; }
  out.add = add; return out;
}
// recompute normals, but never let a degenerate triangle produce NaN (it blacks out the screen through the glow pass)
function safeNormals(mesh) {
  const g = mesh.geometry; g.computeVertexNormals(); const n = g.attributes.normal.array, r = mesh.userData.restN;
  for (let i = 0; i < n.length; i += 3) if (!(n[i] === n[i] && n[i + 1] === n[i + 1] && n[i + 2] === n[i + 2]) || (n[i] === 0 && n[i + 1] === 0 && n[i + 2] === 0)) {
    if (r) { n[i] = r[i]; n[i + 1] = r[i + 1]; n[i + 2] = r[i + 2]; } else { n[i] = 0; n[i + 1] = 1; n[i + 2] = 0; } }
  g.attributes.normal.needsUpdate = true;
}
export function repair(car) {
  const M = car.model;
  for (let i = JOBS.length - 1; i >= 0; i--) if (JOBS[i].car === car) JOBS.splice(i, 1);
  for (const mesh of M.deform) { const pos = mesh.geometry.attributes.position; pos.array.set(mesh.userData.rest); pos.needsUpdate = true;
    if (mesh.userData.restN) { const n = mesh.geometry.attributes.normal; n.array.set(mesh.userData.restN); n.needsUpdate = true; } else safeNormals(mesh); const c = mesh.geometry.attributes.color; c.array.fill(1); c.needsUpdate = true; }
  M.lights.head.userData.broken = M.lights.drl.userData.broken = M.lights.tail.userData.broken = M.lights.brake.userData.broken = false;
  if (M.lights.head.userData.col === undefined) M.lights.head.userData.col = M.gltf ? 0xb8c2c8 : 0x7d878e; M.lights.head.color.setHex(M.lights.head.userData.col);
  M.glass.map = null; M.glass.opacity = M.glass.userData.op || M.glass.opacity; M.glass.needsUpdate = true;
  Object.assign(car, { damage: 0, dead: false, power: 1, steerPull: 0, airbag: false, temp: .3 }); for (const w of car.wheels) w.toe = 0;
}
