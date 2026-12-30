// On foot: a simple jointed person who walks, runs and jumps, steps up curbs,
// slides along walls and parked cars, and can't wade into the sea.
import * as THREE from 'three';
import { addSSS } from './mats.js';
import { surfaceH, solidAt, ground, terrainH } from './data.js';

const EYE = 1.64;

function part(geo, mat, parent, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; }
function limb(len, r, mat) { const g = new THREE.CapsuleGeometry(r, len - r * 2, 4, 10); g.translate(0, -len / 2, 0); return new THREE.Mesh(g, mat); }

export class Walker {
  constructor(scene) {
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.bodyYaw = 0; this.onGround = true; this.phase = 0; this.speed = 0; this.active = false;
    const skin = new THREE.MeshStandardMaterial({ color: 0xc08a62, roughness: .7 }); skin.onBeforeCompile = sh => addSSS(sh, { skin: true, k: 1 });
    const shirt = new THREE.MeshStandardMaterial({ color: 0x2f5d7c, roughness: .85 });
    const jeans = new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: .9 });
    const shoe = new THREE.MeshStandardMaterial({ color: 0xe9e6e0, roughness: .6 });
    const hair = new THREE.MeshStandardMaterial({ color: 0x1d1612, roughness: .9 });
    const root = this.root = new THREE.Group(); root.visible = false; scene.add(root);
    const hips = this.hips = new THREE.Group(); hips.position.y = .95; root.add(hips);
    part(new THREE.CapsuleGeometry(.15, .12, 4, 12), jeans, hips, 0, .02, 0).scale.set(1.15, 1, .8);
    const torso = new THREE.Group(); torso.position.y = .06; hips.add(torso); this.torso = torso;
    part(new THREE.CapsuleGeometry(.17, .32, 4, 14), shirt, torso, 0, .27, 0).scale.set(1.12, 1, .72);
    part(new THREE.CylinderGeometry(.05, .055, .08, 10), skin, torso, 0, .56, 0);
    const head = part(new THREE.SphereGeometry(.112, 18, 14), skin, torso, 0, .68, .01); head.scale.set(.92, 1.08, 1);
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a1412, roughness: .6 });
    for (const sx of [1, -1]) { part(new THREE.SphereGeometry(.014, 8, 6), dark, torso, sx * .038, .70, .108); part(new THREE.BoxGeometry(.04, .008, .01), hair, torso, sx * .04, .725, .107); }
    part(new THREE.BoxGeometry(.022, .04, .03), skin, torso, 0, .675, .115);
    const cap = part(new THREE.SphereGeometry(.118, 18, 10, 0, Math.PI * 2, 0, Math.PI * .55), hair, torso, 0, .70, -.008); cap.scale.set(.94, 1.04, 1.04);
    this.legs = []; this.arms = [];
    for (const sx of [1, -1]) {
      const thigh = new THREE.Group(); thigh.position.set(sx * .095, 0, 0); hips.add(thigh);
      const t = limb(.46, .07, jeans); thigh.add(t); t.castShadow = true;
      const knee = new THREE.Group(); knee.position.y = -.45; thigh.add(knee);
      const s = limb(.45, .058, jeans); knee.add(s); s.castShadow = true;
      const f = part(new THREE.BoxGeometry(.1, .08, .26), shoe, knee, 0, -.46, .05); f.geometry.translate(0, 0, 0);
      this.legs.push({ thigh, knee, sx });
      const sh = new THREE.Group(); sh.position.set(sx * .225, .5, 0); torso.add(sh);
      const u = limb(.29, .052, shirt); sh.add(u); u.castShadow = true;
      const el = new THREE.Group(); el.position.y = -.28; sh.add(el);
      const fa = limb(.26, .042, skin); el.add(fa); fa.castShadow = true;
      part(new THREE.SphereGeometry(.048, 10, 8), skin, el, 0, -.28, 0);
      sh.rotation.z = sx * .08;
      this.arms.push({ sh, el, sx });
    }
  }
  place(x, z, yaw = this.yaw) { this.pos.set(x, surfaceH(x, z) + .02, z); this.vel.set(0, 0, 0); this.yaw = yaw; this.bodyYaw = yaw; }
  get eye() { return new THREE.Vector3(this.pos.x, this.pos.y + EYE + Math.sin(this.phase * 2) * .025 * Math.min(1, this.speed / 2), this.pos.z); }
  blocked(x, z, y) {
    const g = ground(x, z);
    if (g[2] === 60 && terrainH(x, z) < -.25) return true;                  // the sea
    return false;
  }
  // input: {f, b, l, r, run, jump}; others: [{x, z, yaw, hl, hw}] oriented boxes (cars)
  // flying: no gravity, Space climbs, Ctrl drops, Shift is fast; you still can't pass through buildings
  fly(dt, input) {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const mx = (input.f ? 1 : 0) - (input.b ? 1 : 0), mr = (input.r ? 1 : 0) - (input.l ? 1 : 0), my = (input.jump ? 1 : 0) - (input.sink ? 1 : 0);
    const want = input.run ? 42 : 13;
    const tx = (fx * cp * mx + rx * mr) * want, ty = (sp * mx + my) * want * .8, tz = (fz * cp * mx + rz * mr) * want;
    const k = 1 - Math.exp(-dt * 3.5);
    this.vel.x += (tx - this.vel.x) * k; this.vel.y += (ty - this.vel.y) * k; this.vel.z += (tz - this.vel.z) * k;
    let nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt, ny = this.pos.y + this.vel.y * dt;
    for (let it = 0; it < 2; it++) { const h = solidAt(nx, nz, ny + .9, .4); if (!h) break; nx += h.nx * h.depth; nz += h.nz * h.depth; }
    const g = surfaceH(nx, nz, ny + .45); if (ny < g) { ny = g; this.vel.y = Math.max(0, this.vel.y); }
    this.pos.set(nx, Math.min(ny, 900), nz);
    this.speed = Math.hypot(this.vel.x, this.vel.z); this.onGround = false;
    if (this.speed > .5) { const a = Math.atan2(this.vel.x, this.vel.z); let d = a - this.bodyYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.bodyYaw += d * Math.min(1, dt * 6); }
    // pose: lie forward into the flight, arms ahead, legs trailing
    const lean = Math.min(1.35, this.speed / 14 * 1.2); this.root.rotation.set(0, 0, 0); this.root.rotation.y = this.bodyYaw;
    this.hips.rotation.x = THREE.MathUtils.lerp(this.hips.rotation.x, lean, 1 - Math.exp(-dt * 4)); this.phase += dt * 3;
    for (const A of this.arms) { A.sh.rotation.x = -Math.PI * (.35 + lean * .5); A.el.rotation.x = -.1; }
    for (const L of this.legs) { L.thigh.rotation.x = .05 + Math.sin(this.phase + L.sx) * .06; L.knee.rotation.x = .15; }
    this.torso.rotation.x = 0; this.root.position.copy(this.pos);
  }
  update(dt, input, others) {
    if (this.flying) return this.fly(dt, input);
    if (this.hips.rotation.x) this.hips.rotation.x *= Math.exp(-dt * 8);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);
    let mx = (input.f ? 1 : 0) - (input.b ? 1 : 0), mr = (input.r ? 1 : 0) - (input.l ? 1 : 0);
    const len = Math.hypot(mx, mr), want = len ? (input.run ? 5.6 : 1.75) : 0;
    let dx = 0, dz = 0; if (len) { dx = (fx * mx + rx * mr) / len; dz = (fz * mx + rz * mr) / len; }
    const k = this.onGround ? 10 : 2;
    this.vel.x += (dx * want - this.vel.x) * Math.min(1, dt * k); this.vel.z += (dz * want - this.vel.z) * Math.min(1, dt * k);
    if (input.jump && this.onGround) { this.vel.y = 4.4; this.onGround = false; }
    this.vel.y -= 9.81 * dt;
    // horizontal move with step-up limit
    const ox = this.pos.x, oz = this.pos.z;
    let nx = ox + this.vel.x * dt, nz = oz + this.vel.z * dt;
    const gNew = surfaceH(nx, nz, this.pos.y + .45);
    if (gNew - this.pos.y > .5) { nx = ox; nz = oz; this.vel.x *= .2; this.vel.z *= .2; }
    for (let it = 0; it < 2; it++) { const h = solidAt(nx, nz, this.pos.y + .6, .28); if (!h) break; nx += h.nx * h.depth; nz += h.nz * h.depth; }
    for (const o of others) { // slide around cars
      const cx = nx - o.x, cz = nz - o.z, c = Math.cos(o.yaw), s = Math.sin(o.yaw);
      const lx = cx * c - cz * s, lz = cx * s + cz * c, ex = o.hw + .3, ez = o.hl + .3;
      if (Math.abs(lx) < ex && Math.abs(lz) < ez && this.pos.y < (o.y || 0) + 1.6) {
        const px = ex - Math.abs(lx), pz = ez - Math.abs(lz);
        let ux = 0, uz = 0; if (px < pz) ux = Math.sign(lx) * px; else uz = Math.sign(lz) * pz;
        nx += ux * c + uz * s; nz += -ux * s + uz * c;
      }
    }
    this.pos.x = nx; this.pos.z = nz;
    this.pos.y += this.vel.y * dt;
    const gy = surfaceH(this.pos.x, this.pos.z, this.pos.y + .45);
    if (this.pos.y <= gy + (this.onGround ? .25 : 0) && this.vel.y <= 0) { this.pos.y += (gy - this.pos.y) * Math.min(1, dt * 18); if (Math.abs(gy - this.pos.y) < .02) this.pos.y = gy; this.vel.y = 0; this.onGround = true; }
    else this.onGround = false;
    // body faces where it's going; limbs swing with the stride
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    if (this.speed > .3) { const a = Math.atan2(this.vel.x, this.vel.z); let d = a - this.bodyYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.bodyYaw += d * Math.min(1, dt * 10); }
    const run = Math.min(1, Math.max(0, (this.speed - 2) / 3));
    this.phase += dt * (this.speed > .2 ? 2.2 + this.speed * 1.35 : 0);
    const amp = Math.min(1, this.speed / 1.6) * (.5 + run * .35), sw = Math.sin(this.phase);
    for (const L of this.legs) { const ph = L.sx > 0 ? sw : -sw; L.thigh.rotation.x = -ph * amp * .9; L.knee.rotation.x = Math.max(0, (L.sx > 0 ? Math.cos(this.phase) : -Math.cos(this.phase))) * amp * (1.1 + run * .6); }
    for (const A of this.arms) { const ph = A.sx > 0 ? -sw : sw; A.sh.rotation.x = -ph * amp * (.7 + run * .4); A.el.rotation.x = -(.15 + run * 1.1) * Math.min(1, this.speed / 1.2); }
    if (!this.onGround) for (const L of this.legs) { L.thigh.rotation.x = -.35; L.knee.rotation.x = .7; }
    this.torso.rotation.x = run * .18; this.hips.position.y = .95 + Math.abs(Math.cos(this.phase)) * .035 * amp;
    this.root.position.copy(this.pos); this.root.rotation.y = this.bodyYaw;
  }
}
