import * as THREE from 'three';
import { ground, surfaceH } from './data.js';
// Pooled particle systems: soft smoke (normal blending) and sparks (additive).
function softTex() {
  // a lumpy puff rather than a perfect disc: a few offset blobs, then a radial fade
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  let seed = 3; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 9; i++) { const x = 32 + (R() - .5) * 22, y = 32 + (R() - .5) * 22, r = 10 + R() * 12; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.42)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
  g.globalCompositeOperation = 'destination-in'; const m = g.createRadialGradient(32, 32, 6, 32, 32, 32); m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = m; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
class Pool {
  constructor(scene, n, additive) {
    this.n = n; this.i = 0;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.size = new Float32Array(n); this.grow = new Float32Array(n); this.col = new Float32Array(n * 4); this.drag = new Float32Array(n); this.grav = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    this.aP = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.aS = new THREE.BufferAttribute(new Float32Array(n), 1); this.aC = new THREE.BufferAttribute(new Float32Array(n * 4), 4);
    g.setAttribute('position', this.aP); g.setAttribute('size', this.aS); g.setAttribute('color', this.aC);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { map: { value: softTex() }, scale: { value: 600 } },
      vertexShader: 'attribute float size; attribute vec4 color; varying vec4 vC; uniform float scale; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D map; varying vec4 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC.rgb, vC.a * t.a); if (gl_FragColor.a < .004) discard; }' });
    this.pts = new THREE.Points(g, m); this.pts.frustumCulled = false; scene.add(this.pts);
  }
  emit(x, y, z, vx, vy, vz, life, size, grow, r, g, b, a, drag = 1, grav = 0) {
    const i = this.i; this.i = (this.i + 1) % this.n;
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.life[i] = life; this.max[i] = life; this.size[i] = size; this.grow[i] = grow; this.col.set([r, g, b, a], i * 4); this.drag[i] = drag; this.grav[i] = grav;
  }
  update(dt) {
    const P = this.aP.array, S = this.aS.array, C = this.aC.array;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { S[i] = 0; C[i * 4 + 3] = 0; continue; }
      this.life[i] -= dt; const t = 1 - this.life[i] / this.max[i], d = Math.exp(-this.drag[i] * dt);
      for (let k = 0; k < 3; k++) { this.v[i * 3 + k] *= d; this.p[i * 3 + k] += this.v[i * 3 + k] * dt; }
      this.v[i * 3 + 1] -= this.grav[i] * dt;
      P[i * 3] = this.p[i * 3]; P[i * 3 + 1] = this.p[i * 3 + 1]; P[i * 3 + 2] = this.p[i * 3 + 2];
      S[i] = this.size[i] + this.grow[i] * t;
      C[i * 4] = this.col[i * 4]; C[i * 4 + 1] = this.col[i * 4 + 1]; C[i * 4 + 2] = this.col[i * 4 + 2];
      C[i * 4 + 3] = this.col[i * 4 + 3] * Math.min(1, t * 6) * (1 - t);
    }
    this.aP.needsUpdate = this.aS.needsUpdate = this.aC.needsUpdate = true;
  }
}
export class FX {
  constructor(scene) {
    this.smoke = new Pool(scene, 1400, false); this.sparks = new Pool(scene, 500, true); this.mist = new Pool(scene, 900, false); this.splash = new Pool(scene, 700, true); this.acc = 0;
    this.motes = makeMotes(scene); this.marks = new Marks(scene); this.lastM = new WeakMap(); this.streaks = new Streaks(scene); this.pop = new Pool(scene, 240, true);
  }
  update(dt, cars, light, env = {}) {
    this.acc += dt;
    const wet = env.wet || 0, rain = env.rain || 0, v = this._v || (this._v = new THREE.Vector3());   // pooled, not allocated each frame
    // rain splashes on the ground around the camera
    if (rain > .05 && env.cam) {
      const n = Math.min(40, Math.floor(rain * 900 * dt + Math.random()));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, r = 2 + Math.sqrt(Math.random()) * 26, x = env.cam.x + Math.cos(a) * r, z = env.cam.z + Math.sin(a) * r, y = surfaceH(x, z, env.cam.y + 2) + .03;
        for (let k = 0; k < 3; k++) this.splash.emit(x, y, z, (Math.random() - .5) * 1.4, 1 + Math.random() * 1.2, (Math.random() - .5) * 1.4, .18 + Math.random() * .12, .05, .02, .55, .6, .65, .35, 1, 9.8);
      }
    }
    if (this.motes) { this.motes.position.copy(env.cam || this.motes.position); this.motes.material.uniforms.uTime.value += dt; this.motes.material.uniforms.uLight.value = Math.max(0, light) * (1 - rain) * (env.sun || 1); }
    for (const car of cars) {
      const M = car.model; if (!M) continue;
      const sp = car.speed;
      // tyres: smoke and black marks when they slide (drift, burnout, locked brakes), spray on a wet road
      let lm = this.lastM.get(car); if (!lm) this.lastM.set(car, lm = [null, null, null, null]);
      for (let k = 0; k < 4; k++) {
        const w = car.wheels[k], wp = M.wheels[k].pivot.getWorldPosition(v), gy = wp.y - car.spec.r;
        const slide = w.contact ? Math.max(w.slip || 0, car.handbrake && !w.front && sp > 4 ? .7 : 0) : 0;
        if (slide > .3 && sp > 1.5) {
          const L = lm[k]; if (!L || Math.hypot(wp.x - L.x, wp.z - L.z) > .35) { this.marks.stamp(wp.x, gy + .02, wp.z, car.yaw, Math.min(1, slide), L && Math.hypot(wp.x - L.x, wp.z - L.z) < 2.5 ? L : null); lm[k] = { x: wp.x, z: wp.z }; }
          if (Math.random() < slide * 1.1) { const c = .62 + .3 * light;
            this.smoke.emit(wp.x + (Math.random() - .5) * .5, gy + .25, wp.z + (Math.random() - .5) * .5, car.vel.x * .2 + (Math.random() - .5) * 1.2, .5 + Math.random() * .7, car.vel.z * .2 + (Math.random() - .5) * 1.2, 1.8 + Math.random() * 1.4, .8, 4.2, c, c, c * 1.02, .5 * Math.min(1, slide + .2), 1.3, -.3); }
        } else lm[k] = null;
        if (wet > .25 && w.contact && sp > 6 && Math.random() < Math.min(1, sp / 22) * wet) { const c = .55 + .35 * light;
          this.mist.emit(wp.x, gy + .15, wp.z, -car.vel.x * .08 + (Math.random() - .5), .6 + Math.random(), -car.vel.z * .08 + (Math.random() - .5), .9, .3, 1.6, c, c, c * 1.05, .22, 2.2, 1.5); }
      }
      // exhaust pops: lifting off the throttle at high revs spits a few flames from the tailpipe
      if (car.engineOn && !car.spec.electric) {
        const lift = (car._thrPrev || 0) > .6 && (car.throttle || 0) < .1 && car.rpm > car.spec.maxRpm * .62;
        if (lift || (car.shiftT > 0 && !car._popShift)) { car._pops = 5 + Math.floor(Math.random() * 6); car._popShift = car.shiftT > 0; }
        if (car.shiftT <= 0) car._popShift = false;
        if (car._pops > 0 && Math.random() < .45) { car._pops--;
          const e = M.body.localToWorld(v.set(M.profile ? -.38 : 0, .34, (M.profile ? M.profile.zMin : -2.1) - .05)), bx = -Math.sin(car.yaw), bz = -Math.cos(car.yaw);
          for (let q = 0; q < 6; q++) this.pop.emit(e.x, e.y, e.z, bx * (3 + Math.random() * 4) + car.vel.x, Math.random() * .6, bz * (3 + Math.random() * 4) + car.vel.z, .08 + Math.random() * .08, .22 + Math.random() * .2, .25, 1, .55 + Math.random() * .25, .18, .9, 6, 0);
          if (this.onPop) this.onPop(car); }
        car._thrPrev = car.throttle || 0;
      }
      // a breath of exhaust when the engine works hard from low revs
      if (car.engineOn && !car.spec.electric && (car.throttle || 0) > .6 && sp < 12 && Math.random() < .5) {
        const e = M.body.localToWorld(v.set(M.profile ? -.35 : 0, .32, (M.profile ? M.profile.zMin : -2) + .05)); const c = .3 + .4 * light;
        this.smoke.emit(e.x, e.y, e.z, -Math.sin(car.yaw) * 1.5 + (Math.random() - .5) * .3, .25 + Math.random() * .2, -Math.cos(car.yaw) * 1.5 + (Math.random() - .5) * .3, .7, .14, .7, c, c, c, .12, 2, -.3);
      }
      // engine smoke from damage (steam first, then black)
      if (car.damage > .5 && car.engineOn && Math.random() < (car.damage - .45) * .9) {
        const hood = car.model.body.localToWorld((this._h || (this._h = new THREE.Vector3())).set(0, car.model.profile.top(car.model.profile.zMax - .6) + .05, car.model.profile.zMax - .5));
        const black = car.damage > .8, c = black ? .1 : .2 + .55 * light;
        this.smoke.emit(hood.x, hood.y, hood.z, car.vel.x * .5 + (Math.random() - .5) * .6, 1.2 + Math.random(), car.vel.z * .5 + (Math.random() - .5) * .6, black ? 2.6 : 1.3, .35, black ? 2.6 : 1.5, c, c, c, black ? .4 : .18, .9, -.4);
      }
    }
    this.smoke.update(dt); this.sparks.update(dt); this.mist.update(dt); this.splash.update(dt); this.pop.update(dt); this.marks.update();
    const me = cars.find(c => c.isPlayer) || cars[env.cur || 0]; if (me && env.cam) this.streaks.update(dt, env.cam, me.vel);
  }
  sparksAt(p, n, speed, count = 20) {
    for (let i = 0; i < count; i++) {
      const v = 2 + Math.random() * speed * .4;
      this.sparks.emit(p.x, p.y + Math.random() * .3, p.z, n.x * v + (Math.random() - .5) * 4, Math.random() * 4, n.z * v + (Math.random() - .5) * 4, .3 + Math.random() * .4, .08 + Math.random() * .08, -.05, 1, .65 + Math.random() * .3, .25, 1, .5, 9.8);
    }
  }
  // glass breaking: a spray of small bright chips that tumble to the ground
  glass(p, n, kJ) {
    const c = Math.min(60, 20 + kJ * .3); for (let i = 0; i < c; i++) { const v = 1.5 + Math.random() * 4; this.sparks.emit(p.x, p.y + .6 + Math.random() * .4, p.z, n.x * v + (Math.random() - .5) * 3, 1 + Math.random() * 3, n.z * v + (Math.random() - .5) * 3, .8 + Math.random() * .6, .05 + Math.random() * .05, 0, .75, .85, .9, .9, .98, 9.8); }
  }
  debris(p, n, speed) {
    for (let i = 0; i < 14; i++) this.smoke.emit(p.x, p.y + .3, p.z, n.x * 2.4 + (Math.random() - .5) * 3, Math.random() * 1.6, n.z * 2.4 + (Math.random() - .5) * 3, 1.1, .7, 2.4, .5, .47, .43, .24, 1.8, -.1);   // a thin dust burst that doesn't hide the car
    this.sparksAt(p, n, speed, 40);
  }
}

// dust motes: a box of slow specks around the camera that only show where the sun catches them
function makeMotes(scene) {
  const N = 1500, p = new Float32Array(N * 3), r = new Float32Array(N);
  for (let i = 0; i < N; i++) { p[i * 3] = (Math.random() - .5) * 36; p[i * 3 + 1] = Math.random() * 9 - 1; p[i * 3 + 2] = (Math.random() - .5) * 36; r[i] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('seed', new THREE.BufferAttribute(r, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uLight: { value: 1 } },
    vertexShader: `attribute float seed; uniform float uTime; varying float vA;
      void main(){ vec3 q = position; float t = uTime * (.15 + seed * .2);
        q.x = mod(q.x + t * 1.3 + sin(t + seed * 30.) * .6 + 18., 36.) - 18.; q.z = mod(q.z + t * .7 + cos(t * .8 + seed * 20.) * .6 + 18., 36.) - 18.; q.y += sin(t * .6 + seed * 9.) * .5;
        vec4 mv = modelViewMatrix * vec4(q, 1.); float d = length(mv.xyz); vA = smoothstep(9., 3., d) * smoothstep(.6, 1.4, d) * (.5 + .5 * sin(uTime * 2. + seed * 40.));
        gl_PointSize = max(1., (.5 + seed * .7) * 22. / d); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'uniform float uLight; varying float vA; void main(){ vec2 c = gl_PointCoord - .5; float a = smoothstep(.5, 0., length(c)); gl_FragColor = vec4(vec3(1., .93, .78) * a * vA * uLight * .22, 1.); }' });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; scene.add(pts); return pts;
}


// skid marks: dark rubber laid down where a tyre slides; they fade over a minute or so
class Marks {
  constructor(scene) {
    this.N = 3000; this.i = 0; this.t0 = performance.now() / 1000;
    const g = new THREE.PlaneGeometry(.26, 1); g.rotateX(-Math.PI / 2);
    this.birth = new Float32Array(this.N).fill(-1e9); this.str = new Float32Array(this.N);
    g.setAttribute('birth', new THREE.InstancedBufferAttribute(this.birth, 1)); g.setAttribute('str', new THREE.InstancedBufferAttribute(this.str, 1));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, uniforms: { uNow: { value: 0 } },
      vertexShader: 'attribute float birth, str; varying float vA; varying vec2 vUv; uniform float uNow; void main(){ vUv = uv; vA = str * (1. - smoothstep(40., 90., uNow - birth)); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying float vA; varying vec2 vUv; void main(){ float x = abs(vUv.x - .5) * 2.; float a = (1. - smoothstep(.55, 1., x)) * vA * .72; gl_FragColor = vec4(vec3(.04), a); }' });
    this.mesh = new THREE.InstancedMesh(g, this.mat, this.N); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    const Z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < this.N; i++) this.mesh.setMatrixAt(i, Z);
    scene.add(this.mesh); this.M = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1); this.up = new THREE.Vector3(0, 1, 0);
  }
  stamp(x, y, z, yaw, s, last) {
    let len = .4, a = yaw;
    if (last) { const dx = x - last.x, dz = z - last.z; len = Math.hypot(dx, dz) + .06; a = Math.atan2(dx, dz); x = (x + last.x) / 2; z = (z + last.z) / 2; }
    this.q.setFromAxisAngle(this.up, a); this.s.set(1, 1, len); this.M.compose(this.v.set(x, y, z), this.q, this.s);
    const i = this.i; this.mesh.setMatrixAt(i, this.M); this.birth[i] = performance.now() / 1000 - this.t0; this.str[i] = s; this.i = (i + 1) % this.N;
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.geometry.attributes.birth.needsUpdate = true; this.mesh.geometry.attributes.str.needsUpdate = true;
  }
  update() { this.mat.uniforms.uNow.value = performance.now() / 1000 - this.t0; }
}

// speed streaks: thin lines of air rushing past the camera, only above about 110 km/h
class Streaks {
  constructor(scene) {
    this.N = 140; const p = new Float32Array(this.N * 6); this.seed = new Float32Array(this.N * 3);
    for (let i = 0; i < this.N; i++) { this.seed[i * 3] = (Math.random() - .5) * 2; this.seed[i * 3 + 1] = Math.random(); this.seed[i * 3 + 2] = Math.random(); }
    const g = new THREE.BufferGeometry(); this.attr = new THREE.BufferAttribute(p, 3); g.setAttribute('position', this.attr);
    const a = new Float32Array(this.N * 2); for (let i = 0; i < this.N; i++) { a[i * 2] = 1; a[i * 2 + 1] = 0; } g.setAttribute('fade', new THREE.BufferAttribute(a, 1));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 } },
      vertexShader: 'attribute float fade; varying float vF; void main(){ vF = fade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float uA; varying float vF; void main(){ gl_FragColor = vec4(vec3(1.), uA * vF * .5); }' });
    this.lines = new THREE.LineSegments(g, this.mat); this.lines.frustumCulled = false; scene.add(this.lines); this.t = 0;
  }
  update(dt, cam, vel) {
    const sp = Math.hypot(vel.x, vel.z), k = Math.max(0, Math.min(1, (sp * 3.6 - 110) / 120)); this.mat.uniforms.uA.value = k; this.lines.visible = k > 0; if (!k) return;
    this.t += dt; const P = this.attr.array, fx = vel.x / sp, fz = vel.z / sp, rx = fz, rz = -fx, L = 1.5 + sp * .06;
    for (let i = 0; i < this.N; i++) {
      const sx = this.seed[i * 3], sy = this.seed[i * 3 + 1], ph = (this.seed[i * 3 + 2] + this.t * sp / 40) % 1;
      const side = (Math.abs(sx) < .25 ? Math.sign(sx || 1) * .25 : sx) * 7, ahead = 22 - ph * 30, y = (sy - .3) * 5;
      const x0 = cam.x + rx * side + fx * ahead, z0 = cam.z + rz * side + fz * ahead, y0 = cam.y + y;
      P[i * 6] = x0; P[i * 6 + 1] = y0; P[i * 6 + 2] = z0; P[i * 6 + 3] = x0 - fx * L; P[i * 6 + 4] = y0; P[i * 6 + 5] = z0 - fz * L;
    }
    this.attr.needsUpdate = true;
  }
}
