// Atmosphere pass, run in linear HDR right after the scene render:
//  - volumetric fog: a short raymarch through height fog along each pixel's view ray, lit by the sun (or moon) and
//    shadowed by the sun's shadow map, so light shafts fall between buildings, trees and under bridges
//  - camera motion blur: each pixel's world position from the depth buffer, reprojected with last frame's camera;
//    faded out close to the camera so the car you're driving (and the cockpit) stay sharp
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export function makeAtmosPass(composer, camera) {
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) { rt.depthTexture = new THREE.DepthTexture(); rt.depthTexture.type = THREE.UnsignedIntType; }
  const pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null }, tDepth: { value: composer.renderTarget1.depthTexture },
      near: { value: camera.near }, far: { value: camera.far }, projInv: { value: new THREE.Matrix4() }, viewInv: { value: new THREE.Matrix4() }, prevVP: { value: new THREE.Matrix4() },
      camPos: { value: new THREE.Vector3() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(1, 1, 1) }, ambCol: { value: new THREE.Color(.5, .55, .6) },
      density: { value: .0025 }, height: { value: 55 }, shadowMap: { value: null }, shadowMat: { value: new THREE.Matrix4() }, shadowOn: { value: 0 },
      fogOn: { value: 1 }, mb: { value: 0 }, res: { value: new THREE.Vector2(1, 1) }, frame: { value: 0 },
      apK: { value: .00018 }, blueH: { value: 0 }, sunUv: { value: new THREE.Vector2(-9, -9) }, flare: { value: 0 }, aspect: { value: 1 },
      aoOn: { value: 1 }, ssrOn: { value: 1 }, wet: { value: 0 }, proj: { value: new THREE.Matrix4() }, viewM: { value: new THREE.Matrix4() },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `
      #include <packing>
      varying vec2 vUv;
      uniform sampler2D tDiffuse, tDepth, shadowMap; uniform vec2 sunUv; uniform float flare, aspect, apK, blueH; uniform float near, far, density, height, shadowOn, fogOn, mb, frame, aoOn, ssrOn, wet;
      uniform mat4 projInv, viewInv, prevVP, shadowMat, proj, viewM; uniform vec3 camPos, sunDir, sunCol, ambCol; uniform vec2 res;
      vec3 worldAt(vec2 uv, float d) { vec4 v = projInv * vec4(uv * 2. - 1., d * 2. - 1., 1.); v /= v.w; return (viewInv * v).xyz; }
      vec3 viewAt(vec2 uv) { float d = texture2D(tDepth, uv).x; vec4 v = projInv * vec4(uv * 2. - 1., d * 2. - 1., 1.); return v.xyz / v.w; }
      float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
      void main() {
        float d = texture2D(tDepth, vUv).x;
        vec3 wp = worldAt(vUv, d); vec3 rv = wp - camPos; float dist = length(rv); vec3 rd = rv / max(dist, 1e-4);
        if (d >= .99999) dist = 900.;
        // ---- motion blur (camera movement only) ----
        vec3 col;
        if (mb > 0.) {
          vec4 pc = prevVP * vec4(camPos + rd * min(dist, 900.), 1.); vec2 puv = pc.xy / pc.w * .5 + .5;
          vec2 vel = (vUv - puv) * mb * smoothstep(9., 26., dist) * (d >= .99999 ? .12 : 1.);   // the sky barely smears: stars would streak
          float l = length(vel); if (l > .022) vel *= .022 / l;
          col = vec3(0.); float j = ign(gl_FragCoord.xy + frame) - .5;
          for (int i = 0; i < 8; i++) { float t = (float(i) + j) / 7. - .5; col += texture2D(tDiffuse, vUv + vel * t).rgb; }
          col /= 8.;
        } else col = texture2D(tDiffuse, vUv).rgb;
        // ---- ambient occlusion (from depth) and screen-space reflections ----
        if ((aoOn > 0. || ssrOn > 0.) && d < .99999 && dist < 160.) {
          vec3 P = viewAt(vUv), N = normalize(cross(dFdx(P), dFdy(P)));
          if (aoOn > 0.) {
            float rad = .9, rUv = rad * proj[1][1] / max(-P.z, .1) * .5, ao = 0., ang = ign(gl_FragCoord.xy) * 6.2831;
            for (int i = 0; i < 12; i++) {
              float t = (float(i) + .5) / 12.; vec2 o = vec2(cos(ang), sin(ang)) * rUv * t; ang += 2.4;
              vec3 S = viewAt(vUv + o * vec2(res.y / res.x, 1.)), v = S - P; float vv = dot(v, v);
              ao += max(0., dot(v, N) - .02 * -P.z) / (vv + .01) * smoothstep(rad * rad * 4., 0., vv);
            }
            ao = clamp(1. - ao / 12. * 1.6, 0., 1.);
            col *= mix(1., ao, .75 * smoothstep(160., 60., dist));
          }
          vec3 Nw = normalize(mat3(viewInv) * N);
          if (ssrOn > 0. && Nw.y > .88) {
            vec3 V = normalize(P), Rv = reflect(V, N);
            float fr = .04 + .96 * pow(1. - max(dot(-V, N), 0.), 5.), k = (wet * .9 + .05) * fr;
            if (k > .01 && Rv.z < .3) {
              vec3 q = P; float stp = .25 + -P.z * .02; vec3 hit = vec3(0.); float got = 0.;
              for (int i = 0; i < 24; i++) {
                q += Rv * stp; stp *= 1.16;
                vec4 c = proj * vec4(q, 1.); vec2 uv = c.xy / c.w * .5 + .5;
                if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) break;
                float sz = viewAt(uv).z, dz = sz - q.z;
                if (dz > 0. && dz < stp * 2.5 + .3) { hit = texture2D(tDiffuse, uv).rgb; got = (1. - smoothstep(.75, 1., max(abs(uv.x - .5), abs(uv.y - .5)) * 2.)) * (1. - float(i) / 24.); break; }
              }
              col = mix(col, hit, k * got * smoothstep(140., 40., dist));
            }
          }
        }
        // ---- volumetric height fog with sun shafts ----
        if (fogOn > 0.) {
          float D = min(dist, 420.), j = ign(gl_FragCoord.xy + frame * 7.), dt = D / 14., S = 0., T = 1.;
          float mu = dot(rd, sunDir), g = .55, ph = (1. - g * g) / (12.566 * pow(1. + g * g - 2. * g * mu, 1.5));
          for (int i = 0; i < 14; i++) {
            vec3 p = camPos + rd * (float(i) + j) * dt;
            float rho = density * exp(-max(0., p.y) / height);
            float lit = 1.;
            if (shadowOn > .5) { vec4 sc = shadowMat * vec4(p, 1.); sc.xyz /= sc.w; if (sc.x > 0. && sc.x < 1. && sc.y > 0. && sc.y < 1. && sc.z < 1.) lit = step(sc.z - .0015, unpackRGBAToDepth(texture2D(shadowMap, sc.xy))); }
            S += rho * lit * T * dt; T *= exp(-rho * dt * .35);
          }
          // the sky shader already carries its own air; over the sky only a little height fog near the horizon
          float fk = d >= .99999 ? .5 * (1. - smoothstep(.0, .22, rd.y)) : 1.;
          col = mix(col, col * mix(1., T, .45) + sunCol * ph * S * 3.2 + ambCol * (1. - T) * .15, fk);
        }
        // a single NaN or infinite pixel (a razor-sharp highlight) would be smeared into black blocks by the bloom: clean it here
        if (!(col.r >= 0. && col.r < 6e4)) col.r = 0.; if (!(col.g >= 0. && col.g < 6e4)) col.g = 0.; if (!(col.b >= 0. && col.b < 6e4)) col.b = 0.;
        // blue hour: the sky between sunset and night turns a deep, even blue, brighter towards the horizon
        if (d >= .99999 && blueH > 0.) { float hz = 1. - clamp(rd.y * 2.2, 0., 1.); col = mix(col, col * vec3(.55, .75, 1.3) + mix(vec3(.012, .03, .11), vec3(.06, .09, .22), hz * hz), blueH); }
        // aerial perspective: distant ground and buildings fade towards the colour of the air, and lose saturation
        if (d < .99999) { float ap = 1. - exp(-dist * apK); float l = dot(col, vec3(.2126, .7152, .0722)); col = mix(col, vec3(l), ap * .35); col = mix(col, ambCol * (.55 + .5 * length(sunCol) * .3), ap * .45); }
        // lens flare: only when the sun itself is in view and not behind a building; a glare, a starburst and ghosts
        if (flare > 0.) {
          float vis = 0.; for (int i = 0; i < 9; i++) { vec2 o = vec2(float(i % 3) - 1., float(i / 3) - 1.) * .012; vis += step(.99999, texture2D(tDepth, sunUv + o).x); } vis /= 9.;
          if (vis > 0.) {
            vec2 d = (vUv - sunUv) * vec2(aspect, 1.); float r = length(d), an = atan(d.y, d.x);
            vec3 f = vec3(1., .93, .8) * (exp(-r * 14.) * 1.6 + exp(-r * 4.) * .18) * (1. + .8 * pow(abs(cos(an * 3.)), 40.) * exp(-r * 6.));
            vec2 axis = vec2(.5) - sunUv;
            for (int k = 0; k < 5; k++) { float t = float(k) * .42 + .35; vec2 g = sunUv + axis * t * 2.; float gr = length((vUv - g) * vec2(aspect, 1.)), sz = .03 + .025 * float(k % 3);
              vec3 tintG = k == 0 ? vec3(.4, .6, 1.) : k == 1 ? vec3(1., .6, .3) : k == 2 ? vec3(.5, 1., .6) : k == 3 ? vec3(.8, .5, 1.) : vec3(1., .9, .5);
              f += tintG * smoothstep(sz, sz * .7, gr) * .06 * (1. - smoothstep(sz * .9, sz, gr) * .5); }
            col += f * vis * flare * (1. - smoothstep(.0, .2, max(max(-sunUv.x, sunUv.x - 1.), max(-sunUv.y, sunUv.y - 1.))));
          }
        }
        col = min(col, vec3(200.));
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  const prev = new THREE.Matrix4(), cur = new THREE.Matrix4(), lastPos = new THREE.Vector3(), TMP = new THREE.Vector3();   // reused every frame: no garbage
  let frame = 0;
  pass.update = (atmo, opts) => {
    const u = pass.uniforms; frame = (frame + 1) % 64; u.frame.value = frame;
    camera.updateMatrixWorld(); u.projInv.value.copy(camera.projectionMatrixInverse); u.viewInv.value.copy(camera.matrixWorld); u.camPos.value.copy(camera.position);
    u.near.value = camera.near; u.far.value = camera.far;
    cur.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (camera.position.distanceTo(lastPos) > 25 || opts.snap) prev.copy(cur); // a teleport or camera cut: no smear
    u.prevVP.value.copy(prev); prev.copy(cur); lastPos.copy(camera.position);
    // a 1/60 s shutter whatever the frame rate, and only once you're moving
    const fr = Math.min(1, (1 / 60) / Math.max(1e-3, opts.dt || 1 / 60)), sp = THREE.MathUtils.smoothstep(opts.speed || 0, 6, 22);
    u.mb.value = opts.motionBlur ? opts.mbScale * fr * sp : 0; u.fogOn.value = opts.fog ? 1 : 0;
    u.aoOn.value = opts.ao ? 1 : 0; u.ssrOn.value = opts.ssr ? 1 : 0; u.wet.value = opts.wet || 0; u.proj.value.copy(camera.projectionMatrix);
    if (opts.size) u.res.value.copy(opts.size);
    const sun = atmo.sun, night = atmo.night || 0;
    u.sunDir.value.copy(atmo.sunDir); if (atmo.sunDir.y <= -.05) u.sunDir.value.negate(); u.sunDir.value.normalize();
    u.sunCol.value.copy(sun.color).multiplyScalar(Math.min(3, sun.intensity) * .9);
    u.ambCol.value.copy(atmo.scene.fog.color);
    u.blueH.value = atmo.grade ? atmo.grade.blue || 0 : 0;
    u.apK.value = .00008 + (atmo.grade && atmo.grade.haze ? .0002 : 0) + ((atmo.cur || {}).fog || 0) * .05;
    const C = atmo.cur || {}; u.density.value = (.00007 + (C.fog || 0) * .22 + ((C.turb || 0) > 9 ? .004 : 0) + (C.rain || 0) * .002) * (1 + night * .4);
    { const sp = TMP.copy(camera.position).addScaledVector(atmo.sunDir, 3000).project(camera), inFront = sp.z < 1 && atmo.sunDir.y > -.02;
      u.sunUv.value.set(sp.x * .5 + .5, sp.y * .5 + .5); u.aspect.value = camera.aspect;
      u.flare.value = inFront && opts.flare !== false ? (1 - night) * (1 - Math.min(1, (C.cloud || 0) * 1.2)) * (1 - Math.min(1, (C.fog || 0) * 300)) * THREE.MathUtils.smoothstep(atmo.sunDir.y, -.02, .08) : 0; }
    u.shadowOn.value = sun.castShadow && sun.shadow.map ? 1 : 0;
    if (sun.shadow.map) { u.shadowMap.value = sun.shadow.map.texture; u.shadowMat.value.copy(sun.shadow.matrix); }
  };
  return pass;
}

// light trails: bright lights leave a fading streak when you move fast at night (like a long exposure).
// The last composited frame is kept; only pixels brighter than the current frame and above a threshold carry over.
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
export class TrailPass extends Pass {
  constructor() {
    super(); this.decay = 0;
    const o = { type: THREE.HalfFloatType, depthBuffer: false }; this.a = new THREE.WebGLRenderTarget(4, 4, o); this.b = new THREE.WebGLRenderTarget(4, 4, o);
    this.mat = new THREE.ShaderMaterial({ uniforms: { tCur: { value: null }, tPrev: { value: null }, decay: { value: 0 } }, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform sampler2D tCur, tPrev; uniform float decay; varying vec2 vUv;
        void main(){ vec3 c = texture2D(tCur, vUv).rgb, p = texture2D(tPrev, vUv).rgb * decay; float lp = dot(p, vec3(.2126, .7152, .0722));
          vec3 extra = max(p - c, 0.) * smoothstep(1.2, 3., lp); gl_FragColor = vec4(c + extra, 1.); }` });
    this.quad = new FullScreenQuad(this.mat); this.copy = new FullScreenQuad(new THREE.MeshBasicMaterial({ toneMapped: false }));
  }
  setSize(w, h) { this.a.setSize(w, h); this.b.setSize(w, h); }
  render(renderer, writeBuffer, readBuffer) {
    if (this.decay <= .01) { this.copy.material.map = readBuffer.texture; renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.copy.render(renderer); this.clear = true; return; }
    if (this.clear) { this.copy.material.map = readBuffer.texture; renderer.setRenderTarget(this.a); this.copy.render(renderer); this.clear = false; }
    const u = this.mat.uniforms; u.tCur.value = readBuffer.texture; u.tPrev.value = this.a.texture; u.decay.value = this.decay;
    renderer.setRenderTarget(this.b); this.quad.render(renderer);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
    const t = this.a; this.a = this.b; this.b = t;
  }
}
