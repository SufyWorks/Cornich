import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { shared } from './env.js';

export const WEATHERS = {
  clear:    { name: 'Clear',          cloud: .12, rain: 0,  fog: .00007, turb: 2.2, sun: 1,   tint: 0xffffff, lightning: 0 },
  partly:   { name: 'Partly cloudy',  cloud: .45, rain: 0,  fog: .0001, turb: 3,   sun: .9,  tint: 0xffffff, lightning: 0 },
  overcast: { name: 'Overcast',       cloud: .86, rain: 0,  fog: .00032, turb: 6,   sun: .32, tint: 0xd8dde2, lightning: 0 },
  rain:     { name: 'Rain',           cloud: .95, rain: .65, fog: .0006, turb: 8,   sun: .2,  tint: 0xbfc6cc, lightning: 0 },
  storm:    { name: 'Thunderstorm',   cloud: 1,   rain: 1,  fog: .0009,  turb: 10,  sun: .1,  tint: 0x9aa3ad, lightning: 1 },
  haze:     { name: 'Khamsin dust',   cloud: .15, rain: 0,  fog: .0014,  turb: 14,  sun: .65, tint: 0xe2c591, lightning: 0 },
  fog:      { name: 'Sea fog',        cloud: .5,  rain: 0,  fog: .0028,  turb: 5,   sun: .5,  tint: 0xe6eaec, lightning: 0 },
};
const NEXT = { clear: ['clear', 'partly', 'partly', 'haze', 'fog'], partly: ['clear', 'overcast', 'partly', 'clear'], overcast: ['rain', 'partly', 'storm', 'overcast'], rain: ['overcast', 'storm', 'partly'], storm: ['rain', 'overcast'], haze: ['clear', 'partly'], fog: ['clear', 'partly'] };

export class Atmosphere {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer;
    this.time = 16.7; this.daySpeed = 24 * 60 / (24 * 60) / 60; // game hours per real second (1 game day = 24 real minutes)
    this.weather = 'clear'; this.auto = true; this.cur = { ...WEATHERS.clear }; this.target = WEATHERS.clear; this.weatherT = 360; this.wet = 0;
    this.sky = new Sky(); this.sky.scale.setScalar(20000); scene.add(this.sky);
    // the stock sky is so bright that tone mapping turns a clear day white; bring it down and let the blue through
    // the stock (Preetham) sky only knows daylight: below the horizon it goes black, and toward the sun it washes out.
    // On top of it: a sun disc with a soft corona, deeper blue overhead, twilight (the orange glow where the sun went down,
    // the blue hour above, the pink belt opposite), and a night sky that is navy rather than black, with the Milky Way
    // and a faint warm glow over the villages on the horizon.
    { const sm = this.sky.material; Object.assign(sm.uniforms, { uGain: { value: .36 }, uSunD: { value: new THREE.Vector3(0, 1, 0) }, uCloud: { value: 0 }, uTime: shared.uTime });
      sm.fragmentShader = sm.fragmentShader.replace('uniform vec3 up;', `uniform vec3 up;
uniform float uGain, uCloud, uTime; uniform vec3 uSunD;
float skH(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float skN(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(skH(i), skH(i+vec3(1,0,0)), f.x), mix(skH(i+vec3(0,1,0)), skH(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(skH(i+vec3(0,0,1)), skH(i+vec3(1,0,1)), f.x), mix(skH(i+vec3(0,1,1)), skH(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
        .replace('gl_FragColor = vec4( retColor, 1.0 );', `retColor *= uGain;
      float lumS = dot(retColor, vec3(.2126, .7152, .0722)); retColor = max(vec3(0.), mix(vec3(lumS), retColor, 1.42));
      vec3 dir = normalize(vWorldPosition - cameraPosition); float h = dir.y, sy = uSunD.y, cs = dot(dir, uSunD);
      vec2 dh = normalize(dir.xz + vec2(1e-5)), sh = normalize(uSunD.xz + vec2(1e-5)); float az = dot(dh, sh) * .5 + .5;
      float clr = 1. - uCloud * .85;
      // daytime: a richer blue toward the zenith, less milk away from the sun
      float dayK = smoothstep(-.02, .2, sy);
      retColor = mix(retColor, retColor * vec3(.74, .9, 1.18), dayK * smoothstep(.02, .45, h) * (1. - pow(max(cs, 0.), 6.) * .8) * clr);
      // night and twilight
      float k = smoothstep(-.32, -.01, sy), sunset = smoothstep(-.16, -.0, sy) * (1. - smoothstep(.0, .14, sy));
      float hz = exp(-max(h, 0.) * 5.5), hz2 = exp(-max(h, 0.) * 14.);
      vec3 night = mix(vec3(.022, .034, .075), vec3(.006, .011, .03), smoothstep(0., .6, h)) + vec3(.07, .045, .025) * hz2 * .8;
      vec3 twi = mix(vec3(.13, .2, .42), vec3(.03, .07, .2), smoothstep(0., .7, h));
      twi += mix(vec3(.42, .26, .4), vec3(1.25, .5, .16), pow(az, 3.)) * hz * smoothstep(-.3, -.02, sy) * (.4 + .6 * pow(az, 2.));
      twi += vec3(1.4, .62, .2) * hz2 * pow(az, 6.) * sunset * 1.4;
      vec3 low = mix(night, twi, k);
      // the Milky Way: a soft, patchy band across the sky
      vec3 mw = normalize(vec3(.35, .25, .9)); float band = exp(-pow(dot(dir, mw) * 4.2, 2.)) * (.45 + .9 * skN(dir * 9.) * skN(dir * 23. + 4.));
      low += vec3(.07, .075, .09) * band * (1. - k) * smoothstep(.0, .25, h) * clr;
      float wLow = 1. - smoothstep(-.1, .07, sy);
      retColor = mix(retColor, low, wLow);
      retColor += vec3(1.2, .5, .17) * hz2 * pow(az, 5.) * sunset * clr * (1. - wLow) * .9;   // the glow right after the sun dips
      // the sun: a disc with limb darkening, a corona and a wide soft glow
      float above = smoothstep(-.03, .01, sy) * clr;
      vec3 sc = mix(vec3(1., .42, .12), vec3(1., .93, .82), smoothstep(.0, .3, sy));
      float disc = smoothstep(.99994, .99996, cs), limb = .65 + .35 * smoothstep(.99994, .99999, cs);
      retColor += sc * (disc * limb * 14. + pow(max(cs, 0.), 1400.) * 1.6 + pow(max(cs, 0.), 120.) * .22 + pow(max(cs, 0.), 12.) * .05) * above * step(-.02, h);
			gl_FragColor = vec4( retColor, 1.0 );`); sm.needsUpdate = true; }
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true;
    const sc = this.sun.shadow.camera; sc.left = sc.bottom = -90; sc.right = sc.top = 90; sc.near = 1; sc.far = 900;
    this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -.0004; this.sun.shadow.normalBias = .4;
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbcd4e6, 0x6b5f4f, 1); scene.add(this.hemi);
    this.sunDir = new THREE.Vector3();
    scene.fog = new THREE.FogExp2(0xcfd8de, .0002);
    // clouds dome
    this.cloudU = { uTime: shared.uTime, uCover: { value: .2 }, uSun: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uNight: shared.uNight };
    // volumetric clouds: a cloud layer between ~1200 and 2700 m, raymarched through 3D noise, lit by the sun with
    // self-shadowing (a short march towards it), Beer-Lambert extinction, a powder term and forward scattering
    this.cloudU.uVol = { value: 1 }; this.cloudU.uCam = { value: new THREE.Vector3() };
    const cm = new THREE.ShaderMaterial({ uniforms: this.cloudU, transparent: true, depthWrite: false, side: THREE.BackSide, fog: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform float uTime, uCover, uNight, uVol; uniform vec3 uSun, uSunCol, uAmb, uCam; varying vec3 vD;
        float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
          return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),
                     mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }
        float fbm3(vec3 p){ float v = 0., a = .5; for (int i = 0; i < 4; i++){ v += a * n3(p); p = p * 2.07 + 13.7; a *= .5; } return v; }
        const float B0 = 1200., B1 = 2700.;
        float dens(vec3 p){
          vec3 q = p * .00042 + vec3(uTime * .0035, 0., uTime * .0014);
          float hgt = clamp((p.y - B0) / (B1 - B0), 0., 1.), shape = smoothstep(0., .18, hgt) * smoothstep(1., .55, hgt);
          float base = fbm3(q), det = fbm3(q * 3.1 + 5.);
          return max(0., (base * .78 + det * .32) - (.8 - uCover * .5)) * shape * 3.2;
        }
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        void main(){
          vec3 d = normalize(vD); if (d.y < .01) discard;
          vec3 L = normalize(uSun);
          float t0 = (B0 - uCam.y) / d.y, t1 = (B1 - uCam.y) / d.y; t1 = min(t1, t0 + 9000.);
          const int N = 18; float dt = (t1 - t0) / float(N), T = 1.; vec3 S = vec3(0.);
          float jit = h(gl_FragCoord.xy + fract(uTime) * 61.);
          float mu = dot(d, L), ph = mix((1. - .36) / pow(1.36 - 1.2 * mu, 1.5), (1. - .04) / pow(1.04 + .4 * mu, 1.5), .45) * .08;
          for (int i = 0; i < N; i++) {
            vec3 p = uCam + d * (t0 + (float(i) + jit) * dt);
            float rho = dens(p); if (rho < .002) continue;
            float od = 0.; for (int k = 1; k <= 2; k++) od += dens(p + L * 180. * float(k)); 
            float light = exp(-od * 1.6) * (1. - exp(-rho * 2.2));   // shadowed by the cloud above, with the powder darkening
            vec3 c = uSunCol * light * ph * 7. + uAmb * (.42 + .3 * (p.y - B0) / (B1 - B0));
            float a = 1. - exp(-rho * dt * .006);
            S += T * a * c; T *= 1. - a; if (T < .03) break;
          }
          float fade = smoothstep(.01, .14, d.y);
          gl_FragColor = vec4(S / max(1. - T, 1e-3), (1. - T) * fade);
        }` });
    this.clouds = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), cm); this.clouds.renderOrder = -1; scene.add(this.clouds);
    // stars: a few bright ones and many faint, slightly coloured, twinkling a little, dimmed near the horizon
    { const n = 3200, p = new Float32Array(n * 3), a = new Float32Array(n * 3); let sd = 4242; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < n; i++) { const th = r() * Math.PI * 2, ph = Math.acos(1 - r() * 1.05); p[i * 3] = Math.sin(ph) * Math.cos(th) * 8500; p[i * 3 + 1] = Math.cos(ph) * 8500; p[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * 8500;
        const m = Math.pow(r(), 5); a[i * 3] = .6 + m * 3.4; a[i * 3 + 1] = .18 + m * .82; a[i * 3 + 2] = r(); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('star', new THREE.BufferAttribute(a, 3));
      this.starU = { uOp: { value: 0 }, uTime: shared.uTime };
      this.stars = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.starU, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
        vertexShader: `attribute vec3 star; uniform float uTime; varying float vB; varying vec3 vC;
          void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = star.x * 1.3;
            float tw = .8 + .2 * sin(uTime * (2. + star.z * 5.) + star.z * 40.);
            vB = star.y * tw * smoothstep(-200., 1600., position.y); vC = mix(vec3(.75, .85, 1.), vec3(1., .86, .7), star.z); }`,
        fragmentShader: `uniform float uOp; varying float vB; varying vec3 vC; void main(){ vec2 q = gl_PointCoord - .5; float d = dot(q, q); float a = exp(-d * 18.); gl_FragColor = vec4(vC * a * vB * uOp, 1.); }` }));
      this.stars.frustumCulled = false; scene.add(this.stars); }
    // the moon: a lit disc with darker seas and a soft halo
    this.moonU = { uOp: { value: 0 } };
    this.moon = new THREE.Mesh(new THREE.PlaneGeometry(760, 760), new THREE.ShaderMaterial({ uniforms: this.moonU, transparent: true, depthWrite: false, fog: false,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float uOp; varying vec2 vU;
        float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float nn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hh(i), hh(i+vec2(1,0)), f.x), mix(hh(i+vec2(0,1)), hh(i+vec2(1,1)), f.x), f.y); }
        void main(){ float r = length(vU) * 3.2; vec3 c = vec3(0.); float a = 0.;
          if (r < 1.) { vec2 q = vU * 3.2; float z = sqrt(1. - r * r), seas = smoothstep(.45, .7, nn(q * 2.2 + 3.) * .6 + nn(q * 5.) * .4), crat = nn(q * 14.) * .15;
            c = vec3(1., .98, .92) * (1. - seas * .32 - crat) * (.55 + .45 * z); a = smoothstep(1., .97, r); }
          float halo = exp(-max(r - 1., 0.) * 2.2) * .22 * step(1., r); c += vec3(.75, .8, .95) * halo; a = max(a, halo);
          gl_FragColor = vec4(c * uOp, a * uOp); }` }));
    scene.add(this.moon);
    // rain: GPU-animated streaks that wrap around the camera
    { const n = 9000, p = new Float32Array(n * 6), s = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { const x = Math.random() * 80, y = Math.random() * 40, z = Math.random() * 80, sp = .8 + Math.random() * .4; p.set([x, y, z, x, y, z], i * 6); s[i * 2] = 0; s[i * 2 + 1] = 1; void sp; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('tip', new THREE.BufferAttribute(s, 1));
      this.rainU = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uAmt: { value: 0 }, uWind: { value: new THREE.Vector2(2, 1) }, uCol: { value: new THREE.Color(.7, .75, .8) } };
      const m = new THREE.ShaderMaterial({ uniforms: this.rainU, transparent: true, depthWrite: false,
        vertexShader: `attribute float tip; uniform float uTime, uAmt; uniform vec3 uCam; uniform vec2 uWind; varying float vA;
          void main(){ vec3 p = position; float sp = 16.;
            p.y = mod(p.y - uTime * sp, 40.) - 14. + uCam.y;
            p.xz = mod(p.xz + uWind * uTime - uCam.xz, 80.) - 40. + uCam.xz;
            p.xz -= uWind * tip * .05; p.y += tip * .7;
            float keep = step(fract(position.x * 7.13 + position.z * 3.7), uAmt);
            vA = keep * (.25 + .25 * tip);
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); if (keep < .5) gl_Position = vec4(2.,2.,2.,1.); }`,
        fragmentShader: 'uniform vec3 uCol; varying float vA; void main(){ gl_FragColor = vec4(uCol, vA); }' });
      this.rain = new THREE.LineSegments(g, m); this.rain.frustumCulled = false; scene.add(this.rain); }
    // environment map for reflections (sky only, refreshed now and then)
    this.pmrem = new THREE.PMREMGenerator(renderer); this.envScene = new THREE.Scene(); this.envSky = new Sky(); this.envSky.scale.setScalar(1000); this.envScene.add(this.envSky);
    this.envHemi = new THREE.Mesh(new THREE.SphereGeometry(500, 16, 8), new THREE.MeshBasicMaterial({ side: THREE.BackSide, color: 0x555555 })); this.envHemi.scale.y = .02; this.envHemi.position.y = -6; this.envScene.add(this.envHemi);
    this.envT = 0; this.flash = 0; this.nextBolt = 8; this.onThunder = null;
    this.loadHDR();
  }
  // image-based lighting from real HDR panoramas (Poly Haven, CC0): an urban day, a sunset and a moonless night,
  // blended by the time of day and turned so their light comes from where the game's sun (or moon) is
  async loadHDR() {
    try {
      const L = new RGBELoader(), get = async n => { const t = await (await fetch('tex/hdr/' + n + '.b64.txt')).text(), b = atob(t.trim()), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); const d = L.parse(u.buffer); const tx = new THREE.DataTexture(d.data, d.width, d.height, THREE.RGBAFormat, d.type); tx.colorSpace = THREE.LinearSRGBColorSpace; tx.minFilter = tx.magFilter = THREE.LinearFilter; tx.generateMipmaps = false; tx.flipY = true; tx.needsUpdate = true; return tx; };
      const [day, dusk, night] = await Promise.all(['day', 'dusk', 'night'].map(get));
      this.hdrU = { tD: { value: day }, tS: { value: dusk }, tN: { value: night }, w: { value: new THREE.Vector3(1, 0, 0) }, rot: { value: new THREE.Vector3() }, grey: { value: 0 }, gain: { value: 1 } };
      const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: this.hdrU,
        vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `varying vec3 vD; uniform sampler2D tD, tS, tN; uniform vec3 w, rot; uniform float grey, gain;
          vec3 pano(sampler2D t, vec3 d, float a) { float ph = atan(d.z, d.x) - a; vec2 uv = vec2(ph * .15915494 + .5, asin(clamp(d.y, -1., 1.)) * .31830989 + .5); return texture2D(t, uv).rgb; }
          void main(){ vec3 d = normalize(vD);
            vec3 c = pano(tD, d, rot.x) * w.x + pano(tS, d, rot.y) * w.y + pano(tN, d, rot.z) * w.z;
            float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(c, vec3(l) * vec3(.96, .98, 1.03), grey);
            gl_FragColor = vec4(c * gain, 1.); }` });
      this.hdrScene = new THREE.Scene(); this.hdrScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), m));
      this.envT = 0;
    } catch (e) { console.warn('HDR lighting unavailable, using the sky for reflections', e); }
  }
  setWeather(name, instant) { this.weather = name; this.target = WEATHERS[name]; if (instant) this.cur = { ...this.target }; this.envT = 0; }
  update(dt, camPos, focus) {
    this.time = (this.time + dt * this.daySpeed) % 24;
    // weather cycle
    if (this.auto) { this.weatherT -= dt; if (this.weatherT <= 0) { const opts = NEXT[this.weather]; this.setWeather(opts[Math.floor(Math.random() * opts.length)]); this.weatherT = 300 + Math.random() * 360; } }
    const k = Math.min(1, dt / 25), C = this.cur, T = this.target;
    for (const f of ['cloud', 'rain', 'fog', 'turb', 'sun', 'lightning']) C[f] += (T[f] - C[f]) * k;
    C.tintC = (C.tintC || new THREE.Color(T.tint)).lerp(new THREE.Color(T.tint), k);
    this.wet = THREE.MathUtils.clamp(this.wet + (C.rain > .1 ? dt * .03 * C.rain : -dt * .004), 0, 1);
    shared.uWet.value = this.wet;
    // sun position: mid-latitude, around the equinox; sets in the west
    const ha = (this.time - 12) / 24 * Math.PI * 2, lat = .59;
    const el = Math.asin(Math.cos(lat) * Math.cos(ha)), az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat));
    this.sunDir.set(-Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)); // x east, z south (game z)
    const day = THREE.MathUtils.smoothstep(this.sunDir.y, -.12, .12), golden = 1 - THREE.MathUtils.smoothstep(this.sunDir.y, .02, .35);
    const night = 1 - day; shared.uNight.value = THREE.MathUtils.smoothstep(night, .3, .95) + C.cloud * .25 * golden * day;
    const u = this.sky.material.uniforms;
    u.turbidity.value = C.turb; u.rayleigh.value = 2.4 + C.cloud * .4 - (C.turb > 9 ? 1.3 : 0); u.mieCoefficient.value = .0016 + C.turb * .00045; u.mieDirectionalG.value = .86;   // clear days: a deeper blue overhead, less milky haze at the horizon u.mieDirectionalG.value = .82;
    u.sunPosition.value.copy(this.sunDir).multiplyScalar(1000); u.uSunD.value.copy(this.sunDir); u.uCloud.value = C.cloud;
    Object.assign(this.envSky.material.uniforms.sunPosition.value, u.sunPosition.value);
    for (const kk of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) this.envSky.material.uniforms[kk].value = u[kk].value;
    // light colours
    const sunCol = new THREE.Color().setRGB(1, .93 - golden * .35, .82 - golden * .55);
    const sunI = Math.max(0, day) * (.4 + 2.6 * C.sun) * (1 - golden * .35);
    const moonDir = this.sunDir.clone().negate();
    const useMoon = this.sunDir.y < -.05;
    const L = useMoon ? moonDir : this.sunDir;
    this.sun.color.copy(useMoon ? new THREE.Color(.55, .65, .9) : sunCol);
    this.sun.intensity = useMoon ? .25 * (1 - C.cloud * .8) : sunI;
    this.sun.position.copy(focus).addScaledVector(L, 400); this.sun.target.position.copy(focus);
    const skyCol = new THREE.Color().setRGB(.55, .68, .85).lerp(new THREE.Color(.6, .62, .66), C.cloud).multiply(C.tintC);
    this.hemi.color.copy(skyCol).multiplyScalar(day * (.62 + .55 * (1 - C.sun)) + .05).add(new THREE.Color(.085, .105, .16).multiplyScalar(night));
    this.hemi.groundColor.setRGB(.35, .31, .26).multiplyScalar(day * .9 + .05).add(new THREE.Color(.1, .07, .04).multiplyScalar(night)); // sodium glow bouncing off the city
    this.hemi.intensity = this.hdrU ? .75 + .55 * night : 1.25;
    // fog
    const fogDay = new THREE.Color(.78, .83, .88).lerp(new THREE.Color(.95, .72, .5), golden * .6 * (1 - C.cloud)).multiply(C.tintC);
    const fogNight = new THREE.Color(.075, .07, .085);
    this.scene.fog.color.copy(fogNight).lerp(fogDay, day);
    this.scene.fog.density = C.fog * (1 + night * .3);
    this.renderer.toneMappingExposure = (this.exposure || 1) * (.78 + .22 * day) * (1 + C.cloud * .08 * day);
    // blue hour: the sun just under the horizon, the sky deep blue and the city lights already on
    const blue = THREE.MathUtils.smoothstep(this.sunDir.y, -.26, -.12) * (1 - THREE.MathUtils.smoothstep(this.sunDir.y, -.02, .03)) * (1 - C.cloud * .6);
    if (blue > 0) this.scene.fog.color.lerp(new THREE.Color(.16, .22, .42), blue * .7);
    this.grade = { day, golden, night, blue, cloud: C.cloud, rain: C.rain, haze: C.turb > 9 ? 1 : 0 };
    // clouds
    this.cloudU.uCover.value = C.cloud; this.cloudU.uSun.value.copy(this.sunDir);
    this.cloudU.uSunCol.value.copy(sunCol).multiplyScalar(day * (.5 + .9 * C.sun) + .04);
    this.cloudU.uAmb.value.copy(skyCol).multiplyScalar(day * .85 + .05);
    this.clouds.position.copy(camPos); this.stars.position.copy(camPos); this.sky.position.copy(camPos); this.cloudU.uCam.value.copy(camPos);
    this.starU.uOp.value = THREE.MathUtils.smoothstep(night, .45, 1) * (1 - C.cloud) * 1.15;
    this.moon.position.copy(camPos).addScaledVector(moonDir, 8000); this.moon.lookAt(camPos); this.moonU.uOp.value = THREE.MathUtils.smoothstep(night, .2, .8) * (1 - C.cloud * .9);
    // rain
    this.rainU.uTime.value += dt; this.rainU.uCam.value.copy(camPos); this.rainU.uAmt.value = C.rain;
    this.rainU.uCol.value.setRGB(.6, .65, .7).multiplyScalar(.35 + day * .65);
    this.rain.visible = C.rain > .02;
    // lightning
    if (C.lightning > .5) { this.nextBolt -= dt; if (this.nextBolt <= 0) { this.flash = 1; this.nextBolt = 6 + Math.random() * 14; const dist = .5 + Math.random() * 3; setTimeout(() => this.onThunder && this.onThunder(dist), dist * 900); } }
    if (this.flash > 0) { this.flash -= dt * 3; const f = Math.max(0, this.flash) * (Math.random() < .5 ? 1 : .3); this.hemi.intensity += f * 6; this.cloudU.uAmb.value.addScalar(f); }
    // environment reflections
    this.envT -= dt;
    if (this.envT <= 0) {
      this.envT = this.sunDir.y > -.2 && this.sunDir.y < .4 ? 2 : 6;
      this.envHemi.material.color.copy(this.hemi.groundColor).multiplyScalar(.8);
      if (this.env) this.env.dispose();
      if (this.hdrU) {
        const y = this.sunDir.y, sm = THREE.MathUtils.smoothstep, wD = sm(y, .06, .3), wN = 1 - sm(y, -.14, .0), wS = Math.max(0, 1 - wD - wN);
        this.hdrU.w.value.set(wD, wS, wN);
        // each panorama's own light source sits at a known heading (u of its brightest point); line it up with ours
        const az = Math.atan2(this.sunDir.z, this.sunDir.x), mz = Math.atan2(-this.sunDir.z, -this.sunDir.x), at = u => (u - .5) * Math.PI * 2;
        this.hdrU.rot.value.set(az - at(.6406), az - at(.5996), mz - at(.2813));
        this.hdrU.grey.value = Math.min(1, C.cloud * .9 + C.turb * .02); this.hdrU.gain.value = (1 - C.cloud * .35) * (C.turb > 9 ? .85 : 1);
        this.env = this.pmrem.fromScene(this.hdrScene, 0, .1, 300);
        this.scene.environmentIntensity = .55 * wD + .75 * wS + .7 * wN;
      } else {
        this.env = this.pmrem.fromScene(this.envScene, 0, .1, 2000);
        this.scene.environmentIntensity = .35 + day * .65;
      }
      this.scene.environment = this.env.texture;
    }
    this.day = day; this.night = night; this.golden = golden;
  }
  clockText() { const h = Math.floor(this.time), m = Math.floor((this.time - h) * 60); return `${h}:${String(m).padStart(2, '0')}`; }
}
