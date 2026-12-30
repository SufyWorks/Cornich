import * as THREE from 'three';
import { surfaceH, surfaceNormal, solidAt, isSea, inBounds, deckH, terrainH, ground } from './data.js';

// Car frame: +Z forward, +X left (driver side), +Y up. Positions below are relative to the ground point under the car's centre.
export const SPECS = {
  sedan: {
    key: 'sedan', name: 'Sedan', type: 'Executive sedan', desc: 'Front-wheel drive, comfortable, forgiving',
    L: 4.85, W: 1.86, H: 1.46, r: .335, zf: 1.42, zr: -1.43, track: 1.58, mass: 1520, cgH: .55, cgZ: .12,
    torque: 350, peak: 4000, maxRpm: 6600, idle: 750, gears: [3.9, 2.3, 1.55, 1.18, .94, .77, .64], final: 3.45, drive: 'FWD', rev: 3.4,
    mu: 1.0, k: 40000, c: 3300, rest: .24, arb: 5500, CdA: .64, ClA: 0, maxSteer: .58, ratio: 14.5, brake: 5400,
    vmax: 260, cyl: 4, paint: 0x2f4c63, colors: { seat: 0xc9b48c, dash: 0x26272a, trim: 0x7a5a3c, accent: 0xb9bdc0, stitch: 0xd8c9a8 }, wood: true,
  },
  sport: {
    key: 'sport', name: 'Strada V8', type: 'Mid-engine V8 supercar', desc: 'Rear-wheel drive, 562 hp, 9000 rpm redline',
    L: 4.53, W: 1.95, H: 1.21, r: .358, zf: 1.155, zr: -1.495, track: 1.672, mass: 1480, cgH: .44, cgZ: -.12,
    cockpit: { cz: 1.146, cy: .9, DX: .346, floorY: .2, seatZ: -.3, eyeY: .99, eyeZ: -.17, mirror: [1.11, .52] },
    torque: 540, peak: 6000, maxRpm: 9000, idle: 1000, gears: [3.08, 2.19, 1.63, 1.29, 1.03, .84, .69], final: 3.6, drive: 'RWD', rev: 3.2,
    mu: 1.12, k: 54000, c: 4400, rest: .18, arb: 11000, CdA: .6, ClA: .35, maxSteer: .55, ratio: 12.5, brake: 6400,
    vmax: 320, cyl: 8, paint: 0xa8161d, colors: { seat: 0x1b1b1d, dash: 0x161718, trim: 0x2a2a2c, accent: 0xc8322b, stitch: 0xc8322b }, carbon: true, low: true, price: 240000, plate: 'G 77031',
  },
  hatch: {
    key: 'hatch', name: 'Hatchback', type: 'Compact hatchback', desc: 'Front-wheel drive, light and nimble, easy to park',
    L: 4.11, W: 1.78, H: 1.47, r: .31, zf: 1.3, zr: -1.25, track: 1.53, mass: 1180, cgH: .52, cgZ: .15,
    torque: 200, peak: 4200, maxRpm: 6500, idle: 750, gears: [3.6, 2.1, 1.4, 1.06, .86, .72], final: 4.0, drive: 'FWD', rev: 3.5,
    mu: 1.0, k: 34000, c: 2900, rest: .22, arb: 5000, CdA: .62, ClA: 0, maxSteer: .6, ratio: 14, brake: 4600,
    vmax: 200, cyl: 4, paint: 0xd9a52b, colors: { seat: 0x3a3b3e, dash: 0x232427, trim: 0x55575b, accent: 0xd9a52b, stitch: 0x8a8c90 }, carbon: true, price: 18000, plate: 'M 51902', spokes: 6,
  },
  suv: {
    key: 'suv', name: 'SUV', type: 'Full-size 4x4', desc: 'All-wheel drive V8, high seat, soft and heavy',
    L: 4.95, W: 1.98, H: 1.9, r: .39, zf: 1.5, zr: -1.45, track: 1.66, mass: 2400, cgH: .78, cgZ: .05,
    torque: 650, peak: 3600, maxRpm: 6000, idle: 650, gears: [4.7, 2.8, 1.85, 1.38, 1.0, .8, .65], final: 3.3, drive: 'AWD', rev: 4.0,
    mu: .95, k: 52000, c: 5200, rest: .3, arb: 9000, CdA: 1.05, ClA: 0, maxSteer: .58, ratio: 16, brake: 7600, floorY: .42,
    vmax: 210, cyl: 8, paint: 0xe8e6e0, colors: { seat: 0x5b4636, dash: 0x2a2523, trim: 0x6a4f3a, accent: 0xb9bdc0, stitch: 0xc9b48c }, wood: true, doors4: true, price: 85000, plate: 'B 900214', spokes: 6,
  },
  pickup: {
    key: 'pickup', name: 'Pickup', type: 'Double-cab pickup', desc: 'Rear-wheel drive diesel, lots of torque, light at the back',
    L: 5.3, W: 2.0, H: 1.86, r: .4, zf: 1.75, zr: -1.6, track: 1.68, mass: 2100, cgH: .75, cgZ: .3,
    torque: 500, peak: 2200, maxRpm: 4600, idle: 700, gears: [4.9, 2.9, 1.8, 1.3, 1.0, .8], final: 3.7, drive: 'RWD', rev: 4.2,
    mu: .95, k: 60000, c: 5000, rest: .3, arb: 6000, CdA: 1.1, ClA: 0, maxSteer: .6, ratio: 17, brake: 6800, floorY: .45,
    vmax: 175, cyl: 4, paint: 0x3d4a3a, colors: { seat: 0x2d2e30, dash: 0x1f2022, trim: 0x3a3b3d, accent: 0x9a9da0, stitch: 0x6a6c70 }, carbon: true, price: 42000, plate: 'J 33190', spokes: 6, rim: 0x3a3b3d,
  },
  hyper: {
    key: 'hyper', name: 'Hypercar', type: 'Hybrid hypercar', desc: 'All-wheel drive, centre driving seat, real downforce at speed',
    L: 4.36, W: 2.0, H: 1.27, r: .505, zf: 1.49, zr: -1.31, track: 1.96, mass: 1450, cgH: .4, cgZ: -.1,
    cockpit: { cz: 1.76, cy: .88, DX: 0, floorY: .24, seatZ: -.1, eyeY: 1.06, eyeZ: .42, mirror: [1.17, .3], pass: .55 },
    torque: 1150, peak: 6500, maxRpm: 9200, idle: 1000, gears: [3.0, 2.15, 1.65, 1.32, 1.08, .9, .76], final: 4.0, drive: 'AWD', rev: 3.2,
    mu: 1.2, k: 62000, c: 5200, rest: .15, arb: 13000, CdA: .65, ClA: .9, maxSteer: .52, ratio: 12, brake: 7600,
    vmax: 350, cyl: 8, paint: 0x7a0c14, colors: { seat: 0x161618, dash: 0x111112, trim: 0x222224, accent: 0x2fa3ff, stitch: 0x2fa3ff }, carbon: true, low: true, price: 450000, plate: 'Z 1', spokes: 7,
  },
};
SPECS.sedan.price = 32000; SPECS.sedan.plate = 'B 284117'; SPECS.sedan.doors4 = true;
// traffic keeps the light code-built bodies
export const LEGACY = { sedan: { ...SPECS.sedan }, hatch: { ...SPECS.hatch }, suv: { ...SPECS.suv } };
// player cars: real detailed models (see carassets.js), tuned to drive like the hypercar
{
  const H = SPECS.hyper, CK = H.cockpit;
  const tune = {
    hatch: { name: 'Hot hatch', type: 'All-wheel-drive hot hatch', desc: 'Short, light and eager, the easiest car to thread through traffic',
      mass: 1190, cgH: .46, cgZ: .08, torque: 172, peak: 4400, maxRpm: 6500, idle: 800, gears: [3.6, 2.05, 1.36, 1.03, .84, .7], final: 4.0, drive: 'FWD', rev: 3.3,
      mu: 1.02, k: 40000, c: 3500, rest: .21, arb: 7000, CdA: .64, ClA: 0, maxSteer: .57, ratio: 13.5, brake: 5600, vmax: 185, cyl: 4,
      paint: 0xe0a12a, colors: { seat: 0x1e1f21, dash: 0x141516, trim: 0x2a2b2d, accent: 0xe0a12a, stitch: 0xe0a12a }, price: 18000, plate: 'M 51902', spokes: 7 },
    sedan: { name: 'Sports sedan', type: 'All-wheel-drive sports sedan', desc: 'Long and calm on the highway, quick when you ask',
      mass: 1640, cgH: .48, cgZ: .05, torque: 410, peak: 4600, maxRpm: 6800, idle: 750, gears: [3.6, 2.4, 1.75, 1.35, 1.08, .88, .72], final: 3.5, drive: 'AWD', rev: 3.4,
      mu: 1.15, k: 48000, c: 4500, rest: .2, arb: 10500, CdA: .62, ClA: .3, maxSteer: .55, ratio: 13, brake: 6800, vmax: 245, cyl: 6,
      paint: 0x26425a, colors: { seat: 0x3a2a22, dash: 0x141516, trim: 0x2a2b2d, accent: 0xb9bdc0, stitch: 0xc9b48c }, price: 32000, plate: 'B 284117', spokes: 7 },
    suv: { name: 'SUV', type: 'All-wheel-drive performance SUV', desc: 'High seat, big wheels, shrugs off kerbs and potholes',
      mass: 2200, cgH: .62, cgZ: .05, torque: 590, peak: 4200, maxRpm: 6500, idle: 700, gears: [4.2, 2.7, 1.85, 1.38, 1.08, .86, .7], final: 3.4, drive: 'AWD', rev: 3.8,
      mu: 1.08, k: 56000, c: 5600, rest: .26, arb: 12500, CdA: .95, ClA: .2, maxSteer: .56, ratio: 14, brake: 7600, vmax: 230, cyl: 8,
      paint: 0xdcdad4, colors: { seat: 0x5b4636, dash: 0x2a2523, trim: 0x3a2f28, accent: 0xb9bdc0, stitch: 0xc9b48c }, price: 85000, plate: 'B 900214', spokes: 7 },
  };
  // real models (see carassets.js); size, wheel positions and track are measured from the model when it loads
  const est = { hatch: { L: 3.99, W: 1.76, H: 1.53, r: .312, zf: 1.25, zr: -1.25, track: 1.52 }, sedan: { L: 4.69, W: 1.85, H: 1.44, r: .37, zf: 1.6, zr: -1.6, track: 1.58 }, suv: { L: 4.9, W: 2.0, H: 1.75, r: .4, zf: 1.5, zr: -1.6, track: 1.72 } };
  for (const key of ['hatch', 'sedan', 'suv']) SPECS[key] = { ...tune[key], key, asset: true, carbon: false, low: false, ...est[key] };
  SPECS.hatch.name = 'Hatchback'; SPECS.hatch.type = 'Front-wheel-drive compact hatchback'; SPECS.hatch.desc = 'Small, light and eager, the easiest car to thread through traffic';
  SPECS.sedan.name = 'Sports sedan'; SPECS.sedan.type = 'All-wheel-drive sports sedan'; SPECS.sedan.desc = 'Long and calm on the highway, quick when you ask';
  // the sedan keeps its own detailed cabin: our wheel, gauges and screen sit where its steering wheel was
  SPECS.sedan.cockpit = { cz: 1.17, cy: .92, DX: .37, floorY: .27, seatZ: -.2, eyeY: 1.07, eyeZ: -.17, mirror: [1.16, .36], pass: .37 };
  // the procedural cabins sit on each body's real floor height
  Object.assign(SPECS.hatch, { floorY: .3, seatZ: -.36, eyeH: .9 }); Object.assign(SPECS.suv, { floorY: .52, seatZ: -.42, eyeH: .92 });
}

const MF = (x, B, C, E) => Math.sin(C * Math.atan(B * x - E * (B * x - Math.atan(B * x))));
const v3 = () => new THREE.Vector3();

export class Vehicle {
  static obstacles = [];
  constructor(spec) {
    const S = this.spec = spec; this.arcade = true;
    this.m = S.mass; const L = S.L, Wd = S.W, Hh = S.H;
    this.I = new THREE.Vector3(this.m * (Wd * Wd + Hh * Hh) / 12 * 1.1, this.m * (L * L + Wd * Wd) / 12 * 1.05, this.m * (L * L + Hh * Hh) / 12 * 1.05);
    this.pos = v3(); this.vel = v3(); this.q = new THREE.Quaternion(); this.w = v3();
    const staticComp = this.m * 9.81 / 4 / S.k;
    this.cgLocal = new THREE.Vector3(0, S.cgH, S.cgZ);
    this.wheels = [[1, S.zf, true], [-1, S.zf, true], [1, S.zr, false], [-1, S.zr, false]].map(([sx, z, front]) => ({
      sx, front, drive: S.drive === 'AWD' || (S.drive === 'FWD') === front,
      mount: new THREE.Vector3(sx * S.track / 2, S.r + S.rest - staticComp, z), // relative to ground origin
      s: S.rest - staticComp, comp: staticComp, prevComp: staticComp, contact: false, omega: 0, spin: 0, kappa: 0, tanA: 0, Fz: 0, slip: 0, surf: 1,
      toe: 0,
    }));
    Object.assign(this, { delta: 0, rpm: 0, gear: 1, mode: 'P', manual: false, engineOn: false, starting: 0, ignition: false, shiftT: 0,
      clutch: 1, revHold: 0, fwdHold: 0, abs: true, tc: true, driveMode: 'comfort', parkBrake: true, handbrake: false,
      lights: 0, indicator: 0, hazard: false, wipers: 0, interiorLight: false, belt: false, horn: false, braking: false,
      odo: S.key === 'sedan' ? 48213000 : 9120000, trip: 0, fuel: .8, temp: .2, health: 1, damage: 0, dead: false, steerPull: 0, power: 1,
      speed: 0, fwdSpeed: 0, latG: 0, lonG: 0, skid: 0, airTime: 0, onImpact: null, lastImpact: 0, throttle: 0, wet: 0 });
    this.qi = new THREE.Quaternion(); this.tmp = { a: v3(), b: v3(), c: v3(), d: v3(), e: v3(), n: v3(), f: v3(), s: v3(), up: v3(), P: v3(), rP: v3(), vP: v3() };
  }
  place(x, z, yaw, h) {
    // with a road height (a teleport onto a bridge or viaduct) land on that deck; otherwise the ground, never a deck overhead
    const y = h !== undefined ? surfaceH(x, z, h + .45) : surfaceH(x, z, terrainH(x, z) + .45);
    this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.pos.set(x, y + this.spec.cgH, z).add(new THREE.Vector3(0, 0, this.spec.cgZ).applyQuaternion(this.q));
    this.vel.set(0, 0, 0); this.w.set(0, 0, 0);
    for (const w of this.wheels) { w.omega = 0; w.kappa = 0; w.tanA = 0; }
  }
  get yaw() { const f = new THREE.Vector3(0, 0, 1).applyQuaternion(this.q); return Math.atan2(f.x, f.z); }
  // world position of a local point given relative to the ground origin
  toWorld(local, out) { return out.copy(local).sub(this.cgLocal).applyQuaternion(this.q).add(this.pos); }
  torqueAt(rpm) { const S = this.spec, k = (rpm - S.peak) / (S.peak * 1.1); return S.torque * Math.max(.5, 1 - k * k); }
  ratio() { return this.mode === 'R' ? -this.spec.rev : this.mode === 'D' ? this.spec.gears[this.gear - 1] : 0; }
  setMode(m) {
    const v = this.fwdSpeed;
    if (m === 'P' && Math.abs(v) > 1) return false;
    if ((m === 'R' && v > 2) || (m === 'D' && v < -2)) return false;
    this.mode = m; if (m === 'D' && !this.manual) this.gear = 1; if (m === 'D' && this.manual) this.gear = Math.max(1, this.gear);
    return true;
  }
  shift(dir) { return false; // automatic only: the manual gearbox was taken out
  }
  _oldShift(dir) {
    const S = this.spec;
    if (this.mode === 'N' && dir > 0) { this.mode = 'D'; this.gear = 1; this.shiftT = .15; return true; }
    if (this.mode === 'R' && dir > 0) { this.mode = 'N'; return true; }
    if (this.mode !== 'D') { if (dir < 0 && this.mode === 'N' && this.fwdSpeed < 1) { this.mode = 'R'; return true; } if (dir < 0 && this.mode === 'P') { this.mode = 'N'; return true; } return false; }
    const g = this.gear + dir;
    if (g < 1) { if (this.fwdSpeed < 2) { this.mode = 'N'; return true; } return false; }
    if (g > S.gears.length) return false;
    const rpmAfter = Math.abs(this.wheelOmega()) * S.gears[g - 1] * S.final * 60 / (2 * Math.PI);
    if (dir < 0 && rpmAfter > S.maxRpm + 200) return false;
    this.gear = g; this.shiftT = this.driveMode === 'sport' ? .1 : .18; return true;
  }
  wheelOmega() { let s = 0, n = 0; for (const w of this.wheels) if (w.drive) { s += w.omega; n++; } return s / n; }

  update(dt, inp) {
    const S = this.spec, n = Math.max(4, Math.ceil(dt / .0025)), h = dt / n; this.h = h;
    // driver inputs
    let thr = inp.throttle, brk = inp.brake;
    if (!this.manual && inp.autoGear !== false && this.engineOn) {
      if (this.mode === 'D' && this.fwdSpeed < .6 && brk > .5 && thr < .05) { this.revHold += dt; if (this.revHold > .35) this.setMode('R'); } else this.revHold = 0;
      if (this.mode === 'R') { if (this.fwdSpeed > -.6 && thr > .5) { this.fwdHold += dt; if (this.fwdHold > .3) this.setMode('D'); } else this.fwdHold = 0; }
      if ((this.mode === 'P' || this.mode === 'N') && thr > .3) { this.setMode('D'); this.parkBrake = false; }
    }
    if (this.mode === 'R' && !this.manual) [thr, brk] = [brk, thr];
    if (this.mode === 'R' && this.fwdSpeed < -9.5) thr = 0;   // reverse tops out around 35 km/h
    if (this.parkBrake && thr > .3 && this.engineOn) this.parkBrake = false;
    if (!this.engineOn || this.dead) thr = 0;
    this.throttle = thr; this.braking = brk > .05;
    const sport = this.driveMode === 'sport';
    // steering
    // speed-sensitive steering: at speed the lock is limited to what the tyres can actually use, so a full
    // key press carves a fast corner instead of throwing the car sideways
    const vs = Math.abs(this.fwdSpeed), L = S.zf - S.zr, gripLock = Math.atan(L * S.mu * 9.81 * (sport ? 1.2 : 1.1) / Math.max(1, vs * vs)) + .025;
    const maxD = Math.min(S.maxSteer * (inp.analog ? 1 / (1 + vs * .01) : 1), gripLock * (inp.analog ? 1.3 : 1));
    const target = U_clamp(inp.steer * maxD + this.steerPull, -S.maxSteer, S.maxSteer), rate = (inp.analog ? 8 : 3.6 + (sport ? .5 : 0)) / (1 + vs * .02);
    this.delta += U_clamp(target - this.delta, -rate * dt, rate * dt);
    // gearbox (automatic)
    const wO = Math.abs(this.wheelOmega()), wheelRpm = wO * Math.abs(this.ratio()) * S.final * 60 / (2 * Math.PI);
    const gO = Math.abs(this.fwdSpeed) / S.r, roadRpm = gO * Math.abs(this.ratio()) * S.final * 60 / (2 * Math.PI); // what the engine would turn without wheelspin
    if (this.mode === 'D' && !this.manual && this.shiftT <= 0 && this.engineOn) {
      const up = S.maxRpm * (sport ? .94 : .78) * (thr > .8 ? 1.08 : 1), down = S.maxRpm * (sport ? .48 : .3);
      this.gearHold = (this.gearHold || 0) - dt;
      if (this.gearHold <= 0) {
        if (roadRpm > Math.min(up, S.maxRpm - 120) && this.gear < S.gears.length && thr > .05) { this.gear++; this.shiftT = sport ? .12 : .25; this.gearHold = .9; }
        else if (roadRpm < down && this.gear > 1) { this.gear--; this.shiftT = .2; this.gearHold = .9; }
        else if (thr > .92 && this.gear > 1 && gO * S.gears[this.gear - 2] * S.final * 60 / (2 * Math.PI) < S.maxRpm * .8 && roadRpm < S.maxRpm * .55) { this.gear--; this.shiftT = .2; this.gearHold = 1.2; }
      }
    }
    this.shiftT -= dt;
    // engine
    const inGear = this.engineOn && (this.mode === 'D' || this.mode === 'R') && this.shiftT <= 0;
    const launch = S.idle + 700 + thr * 1300;
    if (this.engineOn) {
      let target;
      if (inGear) { this.clutch = U_clamp((wheelRpm - S.idle * .55) / (launch - S.idle * .55), .3, 1); target = Math.max(wheelRpm, S.idle + thr * (launch - S.idle) * (1 - this.clutch) + (this.clutch >= 1 ? 0 : 0)); target = Math.max(target, wheelRpm); }
      else target = S.idle + thr * (S.maxRpm - S.idle) * .95;
      this.rpm += (target - this.rpm) * Math.min(1, dt * (inGear ? 14 : 7));
      if (this.rpm > S.maxRpm) this.rpm = S.maxRpm - 150 * Math.random(); // limiter bounce
    } else this.rpm += ((this.starting > 0 ? 250 : 0) - this.rpm) * Math.min(1, dt * 3);
    let Te = 0;
    if (inGear) {
      const limiter = this.rpm >= S.maxRpm - 60 ? 0 : 1;
      Te = this.torqueAt(this.rpm) * thr * limiter * this.power;
      if (thr < .05) Te -= S.torque * .12 * (this.rpm / S.maxRpm); // engine braking
    }
    // traction control
    // traction control: cap engine torque at what the driven tyres can put down (no wheelspin, no chatter)
    if (this.tc && Te > 0) {
      let grip = 0; for (const w of this.wheels) if (w.drive) grip += (w.contact ? w.Fz : 0) * S.mu * (1 - this.wet * .28) * (w.surf || 1);
      const cap = grip * S.r * .86 / Math.max(.1, Math.abs(this.ratio()) * S.final * .9);
      // judge wheelspin by how fast the tyre actually slides, not by the slip ratio (large at walking pace even with good grip)
      let spin = 0; for (const w of this.wheels) if (w.drive && w.contact) spin = Math.max(spin, (w.slideL || 0) - Math.max(1.2, .12 * Math.abs(this.fwdSpeed)));
      if (this.tcGain === undefined) this.tcGain = 1;
      const slipping = spin > 0; this.tcGain += ((slipping ? .35 : 1) - this.tcGain) * Math.min(1, dt * (slipping ? 14 : 4));
      const lim = Math.min(Te * this.tcGain, cap);
      this.tcOn = lim < Te * .97; Te = Math.max(lim, Math.min(Te, 25));
    } else this.tcOn = false;
    const driveT = Te * this.ratio() * S.final * .9 * (inGear ? 1 : 0);
    const nDrive = this.wheels.filter(w => w.drive).length;
    const brakeT = brk * S.brake;
    const mu0 = S.mu * (this.arcade ? 1.18 : 1) * (1 - this.wet * .28);
    const t = this.tmp;
    for (const w of this.wheels) { const p = this.toWorld(w.mount, t.c), g = ground(p.x, p.z); w.surf = g[2] > 200 ? .6 : (g[0] > 100 && g[0] < 200) ? .92 : 1; }
    // ---- substeps ----
    let sumLat = 0, sumLon = 0, contacts = 0, skid = 0;
    for (let it = 0; it < n; it++) {
      const up = t.up.set(0, 1, 0).applyQuaternion(this.q);
      const F = t.a.set(0, -9.81 * this.m, 0), T = t.b.set(0, 0, 0);
      // aero
      const sp = this.vel.length();
      F.addScaledVector(this.vel, -.5 * 1.2 * S.CdA * sp);
      if (S.ClA) F.addScaledVector(up, -.5 * 1.2 * S.ClA * sp * sp);
      const comps = [];
      for (const w of this.wheels) {
        const mount = this.toWorld(w.mount, t.c);
        const gy = surfaceH(mount.x, mount.z, this.pos.y - S.cgH + .45);
        const upY = Math.max(.25, up.y);
        const tlen = (mount.y - gy - S.r) / upY;
        if (tlen > S.rest || tlen < -1) { w.contact = false; w.s = S.rest; w.comp = 0; comps.push(0);
          w.omega += (w.drive ? driveT / nDrive : 0) / 1.4 * h; w.omega *= .999;
          if (brakeT > 0 || (this.handbrake && !w.front)) w.omega *= .9;
          w.Fz = 0; continue; }
        w.contact = true;
        const s = Math.max(0, tlen), comp = S.rest - s;
        w.s = s; w.comp = comp; comps.push(comp);
        // damper speed from how fast the wheel mount is actually moving toward the road (a finite difference
        // spiked to tens of m/s whenever a wheel touched down, kicking the car into a spin or a roll)
        const rM = t.P.copy(mount).sub(this.pos), vM = t.vP.copy(this.w).cross(rM).add(this.vel);
        const cv = U_clamp(-vM.y / upY, -4, 4); w.prevComp = comp;
        let Fs = S.k * comp + S.c * cv + (tlen < 0 ? Math.min(-tlen, .15) * S.k * 6 : 0);
        Fs = Math.max(0, Fs); w.Fz = Fs;
        const nrm = surfaceNormal(mount.x, mount.z, this.pos.y - S.cgH + .45, t.n);
        const P = t.P.copy(mount).addScaledVector(up, -s - S.r);
        const rP = t.rP.copy(P).sub(this.pos);
        // wheel heading
        const st = (w.front ? this.delta : 0) + w.toe;
        const fwd = t.f.set(Math.sin(st), 0, Math.cos(st)).applyQuaternion(this.q);
        fwd.addScaledVector(nrm, -fwd.dot(nrm)).normalize();
        const side = t.s.crossVectors(nrm, fwd).normalize();
        const vP = t.vP.copy(this.w).cross(rP).add(this.vel);
        const vx = vP.dot(fwd), vy = vP.dot(side), avx = Math.abs(vx);
        // tyre slip with relaxation (stable at low speed)
        w.kappa += ((w.omega * S.r - vx) - avx * w.kappa) / .25 * h; w.kappa = U_clamp(w.kappa, -1.5, 1.5);
        w.tanA += (vy - avx * w.tanA) / .45 * h; w.tanA = U_clamp(w.tanA, -3, 3);
        const surf = w.surf, mu = mu0 * surf, Fmax = mu * Fs;
        const alpha = Math.atan(w.tanA);
        let fx = MF(w.kappa, 11, 1.6, .5), fy = -MF(alpha, 7.5, 1.35, .35) * (w.front ? 1 : 1.07);
        const mag = Math.hypot(fx, fy); if (mag > 1) { fx /= mag; fy /= mag; }
        // low-speed damping so a parked car does not creep
        let Fx = fx * Fmax, Fy = fy * Fmax;
        if (avx < 1.5 && Math.abs(w.omega) < 2) Fy -= vy * this.m * .25;
        const fT = t.d.copy(fwd).multiplyScalar(Fx).addScaledVector(side, Fy).addScaledVector(up, Fs);
        F.add(fT); T.add(t.e.copy(rP).cross(fT));
        // rolling resistance
        F.addScaledVector(fwd, -Math.sign(vx) * Math.min(avx * 50, (w.surf < .7 ? .055 : .012) * Fs)); // sand drags at the tyres
        // wheel spin
        const Iw = 1.3;
        w.omega += ((w.drive ? driveT / nDrive : 0) - Fx * S.r) / Iw * h;
        let bt = brakeT * (w.front ? .64 : .36) / 2;
        if (this.abs && bt > 0 && w.kappa < -.12 && avx > 3) bt *= .3;
        if ((this.handbrake || this.parkBrake) && !w.front) bt += 6000;
        if (this.mode === 'P' && w.drive) bt += 8000;
        const dw = bt / Iw * h;
        if (Math.abs(w.omega) <= dw) w.omega = 0; else w.omega -= Math.sign(w.omega) * dw;
        // audible/visible slip uses real sliding speed, not the relaxed slip ratio (which is large at walking pace)
        const slideL = Math.abs(w.omega * S.r - vx), slideT = Math.abs(vy); w.slideL = slideL;
        w.slip = Math.min(1, Math.max(Math.max(0, slideL - 2.5) / 5, Math.max(0, slideT - 1.6) / 4));
        skid = Math.max(skid, w.slip);
        sumLat += Fy; sumLon += Fx; contacts++;
      }
      // stability control: if the car yaws faster than the steering asks for, pull it back (like ESC braking one wheel)
      if (this.tc && contacts > 2 && sp > 6) {
        const fwdV = this.vel.dot(t.e.set(0, 0, 1).applyQuaternion(this.q)), yaw = this.w.dot(up);
        const want = U_clamp(fwdV * Math.tan(this.delta) / (S.zf - S.zr), -S.mu * 9.81 / sp, S.mu * 9.81 / sp);
        const ex = yaw - want, band = .08 + (this.handbrake ? 9 : 0) + (sport ? .1 : 0);
        if (Math.abs(ex) > band) { const corr = -(ex - Math.sign(ex) * band) * this.I.y * 6; T.addScaledVector(up, U_clamp(corr, -this.I.y * 4, this.I.y * 4)); this.escOn = .3; }
      }
      // anti-roll bars
      for (const [a, b] of [[0, 1], [2, 3]]) {
        const wa = this.wheels[a], wb = this.wheels[b]; if (!wa.contact && !wb.contact) continue;
        const f = (comps[a] - comps[b]) * S.arb;
        const pa = this.toWorld(wa.mount, t.c), pb = this.toWorld(wb.mount, t.d);
        const fa = t.e.copy(up).multiplyScalar(f); T.add(t.f.copy(pa).sub(this.pos).cross(fa)); F.add(fa);
        const fb = t.e.copy(up).multiplyScalar(-f); T.add(t.f.copy(pb).sub(this.pos).cross(fb)); F.add(fb);
      }
      // integrate
      this.vel.addScaledVector(F, h / this.m);
      const qi = this.qi.copy(this.q).invert();
      const wB = t.e.copy(this.w).applyQuaternion(qi);
      const TB = t.f.copy(T).applyQuaternion(qi);
      const I = this.I;
      const Lx = I.x * wB.x, Ly = I.y * wB.y, Lz = I.z * wB.z;
      const gx = wB.y * Lz - wB.z * Ly, gy2 = wB.z * Lx - wB.x * Lz, gz = wB.x * Ly - wB.y * Lx;
      wB.x += (TB.x - gx) / I.x * h; wB.y += (TB.y - gy2) / I.y * h; wB.z += (TB.z - gz) / I.z * h;
      this.w.copy(wB).applyQuaternion(this.q);
      this.pos.addScaledVector(this.vel, h);
      const wq = new THREE.Quaternion(this.w.x * h * .5, this.w.y * h * .5, this.w.z * h * .5, 0).multiply(this.q);
      this.q.set(this.q.x + wq.x, this.q.y + wq.y, this.q.z + wq.z, this.q.w + wq.w).normalize();
      this.bodyContacts(h);
      this.collide();
      // safety: no physics step may fling the car (a real car can't spin at 100 rad/s or leap at 30 m/s)
      const wl2 = this.w.lengthSq(); if (wl2 > 64) this.w.multiplyScalar(8 / Math.sqrt(wl2));
      if (this.vel.y > 9) this.vel.y = 9;
      if (this.arcade) this.assist(h);
      // hard ceiling: no car goes meaningfully past its rated top speed, whatever the physics does
      const vh = Math.hypot(this.vel.x, this.vel.z), cap = (S.vmax || 250) / 3.6 * 1.03;
      if (vh > cap) { this.vel.x *= cap / vh; this.vel.z *= cap / vh; }
    }
    // state for HUD, sound and effects
    const fwdW = new THREE.Vector3(0, 0, 1).applyQuaternion(this.q), leftW = new THREE.Vector3(1, 0, 0).applyQuaternion(this.q);
    this.fwdSpeed = this.vel.dot(fwdW); this.speed = this.vel.length();
    this.latG = U_lerp(this.latG, contacts ? sumLat / n / this.m / 9.81 : 0, .1); this.lonG = U_lerp(this.lonG, contacts ? sumLon / n / this.m / 9.81 : 0, .1);
    this.skid = skid; void leftW;
    this.airTime = contacts ? 0 : this.airTime + dt;
    for (const w of this.wheels) w.spin += w.omega * dt;
    const dist = Math.abs(this.fwdSpeed) * dt; this.odo += dist; this.trip += dist;
    if (this.engineOn) { this.fuel = Math.max(0, this.fuel - dt * (.000005 + thr * .00004)); this.temp = Math.min(.5 + this.damage * .5, this.temp + dt * .01); if (this.fuel <= 0) this.engineOn = false; }
    else this.temp = Math.max(.1, this.temp - dt * .002);
  }
  // arcade help: the car rights itself, slides get caught, and it can't spin like a top
  assist(h) {
    const t = this.tmp, up = t.up.set(0, 1, 0).applyQuaternion(this.q), onGround = this.wheels.filter(w => w.contact).length;
    const ax = t.e.set(-up.z, 0, up.x), tilt = Math.asin(Math.min(1, ax.length()));   // up x worldUp
    if (tilt > .02) {
      ax.normalize(); const K = onGround >= 3 ? 9 : 14, D = onGround >= 3 ? 3 : 6;
      this.w.addScaledVector(ax, tilt * K * h);
      const wy = this.w.y; t.f.copy(this.w); t.f.y = 0; this.w.addScaledVector(t.f, -Math.min(1, D * h)); this.w.y = wy;
    }
    const fwd = t.f.set(0, 0, 1).applyQuaternion(this.q), right = t.s.set(fwd.z, 0, -fwd.x).normalize();
    if (onGround >= 2) {
      const vLat = this.vel.dot(right), sp = Math.hypot(this.vel.x, this.vel.z), grip = this.handbrake ? .35 : 2.2;
      const take = vLat * (1 - Math.exp(-h * grip));
      this.vel.addScaledVector(right, -take);
      // (the speed a caught slide loses stays lost: holding full lock scrubs speed instead of feeding it)
      const lim = this.handbrake ? 3.2 : 2.3; if (Math.abs(this.w.y) > lim) this.w.y = Math.sign(this.w.y) * lim;
      // cornering drag: tyres working sideways cost speed (about a fifth of the cornering force), so holding a full turn scrubs speed
      if (sp > 5) { const aLat = Math.abs(this.w.y) * sp, k = Math.max(0, 1 - .22 * aLat * h / sp); this.vel.x *= k; this.vel.z *= k; }
    }
  }
  // keep the chassis out of the ground: the whole lower hull (bumpers, sills, floor) and the roof are contact points,
  // and each one is pushed out along the ground's own normal, so a steep bank shoves the car back instead of letting
  // the nose sink into the hill
  bodyContacts(h) {
    const S = this.spec, t = this.tmp, lo = .2, hi = S.H - .05, hw = S.W / 2 - .04, hl = S.L / 2 - .05;   // local frame: y = 0 is the ground under the car at rest
    const pts = this._hull || (this._hull = [[hw, lo + .12, hl], [-hw, lo + .12, hl], [0, lo + .04, hl + .03], [hw, lo + .12, -hl], [-hw, lo + .12, -hl], [0, lo + .04, -hl - .03],
         // no floor points: the wheels ride crests; the hull only stops the nose, tail, sides and roof going into the ground
      [hw * .8, hi, 0], [-hw * .8, hi, 0], [0, hi, hl * .3], [0, hi, -hl * .3], [hw, (lo + hi) / 2, hl * .7], [-hw, (lo + hi) / 2, hl * .7], [hw, (lo + hi) / 2, -hl * .7], [-hw, (lo + hi) / 2, -hl * .7]]);
    const yRef = this.pos.y - S.cgH + .45, n = t.n2 || (t.n2 = new THREE.Vector3());
    let hits = 0;
    for (const [x, y, z] of pts) {
      const p = this.toWorld(t.c.set(x, y, z), t.c), g = surfaceH(p.x, p.z, yRef);
      if (p.y >= g) continue;
      hits++;
      // the ground's normal here, from its slope
      const e = .6, gx = surfaceH(p.x + e, p.z, yRef) - surfaceH(p.x - e, p.z, yRef), gz = surfaceH(p.x, p.z + e, yRef) - surfaceH(p.x, p.z - e, yRef);
      n.set(-gx / (2 * e), 1, -gz / (2 * e)).normalize();
      const depth = Math.min((g - p.y) * n.y, .5);
      this.pos.addScaledVector(n, Math.min(depth * .6, .08));
      const rP = t.rP.copy(p).sub(this.pos), vP = t.vP.copy(this.w).cross(rP).add(this.vel), vn = vP.dot(n);
      if (vn < 0) { // contact impulse along the normal (point mass + rotational inertia), no bounce
        const qi = this.q.clone().invert(), rB = rP.clone().applyQuaternion(qi), nB = n.clone().applyQuaternion(qi);
        const Ic = this.I.clone().multiplyScalar(2), rxn = rB.clone().cross(nB).divide(Ic), k = 1 / this.m + rxn.clone().cross(rB).dot(nB);
        const j = Math.min(-vn / k * .55, this.m * 8);
        this.vel.addScaledVector(n, j / this.m);
        this.w.add(rB.clone().cross(nB.clone().multiplyScalar(j)).divide(Ic).applyQuaternion(this.q));
        // scraping along the ground costs speed
        const vt = vP.clone().addScaledVector(n, -vn); this.vel.addScaledVector(vt, -Math.min(1, .35 * h));
      }
    }
    this.bodyHits = hits;
  }
  collide() {
    const S = this.spec, t = this.tmp, hw = S.W / 2 + .02, hl = S.L / 2 + .02, y = S.cgH;
    const pts = [[hw, y, hl * .8], [-hw, y, hl * .8], [hw, y, -hl * .8], [-hw, y, -hl * .8], [hw * .6, y, hl], [-hw * .6, y, hl], [hw * .6, y, -hl], [-hw * .6, y, -hl], [hw, y, 0], [-hw, y, 0], [0, y, hl], [0, y, -hl]];
    const onDeck = deckH(this.pos.x, this.pos.z) > terrainH(this.pos.x, this.pos.z) + 2 && this.pos.y > terrainH(this.pos.x, this.pos.z) + 2.5;
    // 1. gather every penetrating point, 2. merge points that share a wall, 3. one impulse per wall.
    // Solving points one by one made the first corner take the whole hit, which spun the car.
    const groups = [];
    for (const [x, yy, z] of pts) {
      const p = this.toWorld(t.c.set(x, yy, z), new THREE.Vector3());
      let hit = solidAt(p.x, p.z, p.y);
      if (!hit && Vehicle.obstacles.length) for (const o of Vehicle.obstacles) { // traffic cars: oriented boxes
        const dx = p.x - o.x, dz = p.z - o.z; if (dx * dx + dz * dz > 16 || Math.abs(p.y - o.y - .6) > 1.2) continue;
        const c = Math.cos(o.yaw), s = Math.sin(o.yaw), lx = dx * c - dz * s, lz = dx * s + dz * c; // into the obstacle's frame (z forward)
        const ex = o.hw - Math.abs(lx), ez = o.hl - Math.abs(lz);
        if (ex > 0 && ez > 0) {
          let nx, nz, depth;
          if (ex < ez) { nx = Math.sign(lx) * c; nz = -Math.sign(lx) * s; depth = ex; } else { nx = Math.sign(lz) * s; nz = Math.sign(lz) * c; depth = ez; }
          hit = { nx, nz, depth: Math.min(depth, .3), kind: 'car', ob: o }; break;
        }
      }
      // no invisible walls: the sea, the map edge and drops are handled by the game (fade to black, back on the street)
      if (!hit || !isFinite(hit.nx) || !isFinite(hit.nz)) continue;
      let g = groups.find(g => g.nx * hit.nx + g.nz * hit.nz > .8);
      if (!g) groups.push(g = { nx: 0, nz: 0, depth: 0, p: new THREE.Vector3(), n: 0, local: null, kind: hit.kind, ob: hit.ob || null });
      g.nx += hit.nx; g.nz += hit.nz; g.p.add(p); g.n++;
      if (hit.depth >= g.depth) { g.depth = hit.depth; g.local = new THREE.Vector3(x, yy, z); }
    }
    for (const g of groups) {
      const l = Math.hypot(g.nx, g.nz) || 1, n = t.n.set(g.nx / l, 0, g.nz / l), p = g.p.multiplyScalar(1 / g.n);
      this.pos.addScaledVector(n, Math.min(g.depth * .7 + .003, .12));   // ease out of the wall over a few substeps instead of popping
      const rP = t.rP.copy(p).sub(this.pos), vP = t.vP.copy(this.w).cross(rP).add(this.vel), vn = vP.dot(n);
      if (vn >= 0) continue;
      const qi = this.q.clone().invert(), rB = rP.clone().applyQuaternion(qi), nB = n.clone().applyQuaternion(qi);
      // crumple zones soak up much of the rotation a rigid body would get; yaw keeps most of it (an off-centre hit spins
      // the car), pitch and roll keep little (it stays on its wheels)
      const Ic = this.I.clone().multiply(this.arcade ? new THREE.Vector3(7, 4, 7) : new THREE.Vector3(2.6, 1.25, 2.6));
      // another car is a body too: the impulse is shared by both masses and the other car is shoved and spun
      const ob = g.ob, mo = ob ? (ob.mass || 1400) : Infinity, Io = ob ? mo * (ob.hl * ob.hl + ob.hw * ob.hw) / 3 : Infinity;
      let vRel = vn; if (ob) { const ov = ob.vel || { x: 0, z: 0 }; vRel = vn - (ov.x * n.x + ov.z * n.z); }
      if (vRel >= 0) continue;
      const rox = p.x - (ob ? ob.x : 0), roz = p.z - (ob ? ob.z : 0), rxnO = ob ? (rox * n.z - roz * n.x) : 0;
      const rxn = rB.clone().cross(nB).divide(Ic), k = 1 / this.m + rxn.clone().cross(rB).dot(nB) + (ob ? 1 / mo + rxnO * rxnO / Io : 0);
      // crumple: a hard hit is spread over ~50 ms of substeps instead of one instant stop; metal barely bounces back
      const e = this.arcade ? .28 : (-vRel > 8 ? .06 : .16), j = Math.min(-(1 + e) * vRel / k, this.m * 520 * (this.h || .004) + this.m * 1.2);
      // the energy this impulse took out of the motion is what bends metal (not the speed you were doing)
      const absorbed = Math.max(0, j * -vRel - .5 * k * j * j);
      this.vel.addScaledVector(n, j / this.m);
      if (ob) { ob.dv = ob.dv || { x: 0, z: 0 }; ob.dv.x -= n.x * j / mo; ob.dv.z -= n.z * j / mo; ob.dw = (ob.dw || 0) - rxnO * j / Io; ob.hit = (ob.hit || 0) + 1; ob.hitV = this.vel.clone(); ob.E = (ob.E || 0) + absorbed; }
      const dw = rB.clone().cross(nB.clone().multiplyScalar(j)).divide(Ic); dw.x *= .45; dw.z *= .45;
      this.w.add(dw.applyQuaternion(this.q));
      const tv = vP.addScaledVector(n, -vn); const tl = tv.length();
      // arcade: slide along the wall and keep going
      if (tl > .01) { const jt = Math.min(j * (this.arcade ? .1 : .35), tl * this.m * .5); this.vel.addScaledVector(tv, -jt / tl / this.m); }
      if (this.vel.y > 0) this.vel.y *= .5; // walls never launch the car
      if (this.onImpact) this.onImpact(-vRel, p.clone(), g.local, n.clone(), g.kind, tl, absorbed);
    }
    if (groups.length) { // after a hit, settle: cap spin and roll rates
      const wl = this.tmp.e.copy(this.w).applyQuaternion(this.q.clone().invert());
      wl.y = U_clamp(wl.y, -4, 4); wl.x = U_clamp(wl.x, -1.5, 1.5); wl.z = U_clamp(wl.z, -1.5, 1.5);
      this.w.copy(wl.applyQuaternion(this.q));
    }
    if (!isFinite(this.pos.x) || !isFinite(this.vel.x) || !isFinite(this.w.x)) { this.vel.set(0, 0, 0); this.w.set(0, 0, 0); if (this.lastGood) this.pos.copy(this.lastGood); }
    else (this.lastGood || (this.lastGood = new THREE.Vector3())).copy(this.pos);
  }
}
function U_clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function U_lerp(a, b, t) { return a + (b - a) * t; }
