// What makes the cars look like cars: paint with metal flake under a clear coat, rubber that reads as rubber, polished
// rims, grained plastics and leather in the cabin, a soft contact shadow under the body, and live reflections:
// a small cube camera rides with the car you drive and photographs the world around it, so the paint, glass and
// chrome reflect the real road, trees, sky and street lamps instead of a fixed picture.
import * as THREE from 'three';

// ---------- shader tweaks ----------
// metal flake: the base layer's normal is jittered per tiny cell in the car's own space; the clear coat stays smooth
const FLAKE = `
  vec3 fq = floor(vObjP * 2400.); float fh = fract(sin(dot(fq, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  vec3 fj = vec3(fract(fh * 17.13), fract(fh * 31.7), fract(fh * 7.91)) - .5;
  normal = normalize(normal + fj * flakeAmt);`;
// grain for cabin plastics and leather: a soft bump from value noise, so dark surfaces stop looking like flat cut-outs
const GRAIN = `
  vec3 gp = vObjP * grainScale; vec3 gi = floor(gp), gf = fract(gp); gf = gf * gf * (3. - 2. * gf);
  float gn = mix(mix(mix(gh(gi), gh(gi + vec3(1,0,0)), gf.x), mix(gh(gi + vec3(0,1,0)), gh(gi + vec3(1,1,0)), gf.x), gf.y), mix(mix(gh(gi + vec3(0,0,1)), gh(gi + vec3(1,0,1)), gf.x), mix(gh(gi + vec3(0,1,1)), gh(gi + vec3(1,1,1)), gf.x), gf.y), gf.z);
  float fw = clamp(1. - length(fwidth(gp)) * .8, 0., 1.);   // fades out where the grain is smaller than a pixel, so it never sparkles
  roughnessFactor = clamp(roughnessFactor + (gn - .5) * grainAmt * fw, .04, 1.);
  diffuseColor.rgb *= 1. + (gn - .5) * grainAmt * .6 * fw;`;
function objPos(s) {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObjP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjP = position;');
}
function addFlake(m, amt) {
  if (m.userData.flake) return; m.userData.flake = true;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { if (prev) prev(s, r); objPos(s);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vObjP; const float flakeAmt = ${amt.toFixed(3)};`).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + FLAKE); };
  m.customProgramCacheKey = () => 'flake' + amt; m.needsUpdate = true;
}
function addGrain(m, scale, amt) {
  if (m.userData.grain) return; m.userData.grain = true;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { if (prev) prev(s, r); objPos(s);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vObjP; const float grainScale = ${scale.toFixed(1)}, grainAmt = ${amt.toFixed(3)};\nfloat gh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + GRAIN); };
  m.customProgramCacheKey = () => 'grain' + scale + amt; m.needsUpdate = true;
}

// ---------- contact shadow ----------
let blobTex = null;
function blob() {
  if (blobTex) return blobTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 6, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,.78)'); gr.addColorStop(.55, 'rgba(0,0,0,.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); blobTex = new THREE.CanvasTexture(c); return blobTex;
}

// ---------- materials ----------
const lum = c => c ? .2126 * c.r + .7152 * c.g + .0722 * c.b : 1;
export function upgradeCar(model, spec) {
  if (model.upgraded) return; model.upgraded = true;
  const seen = new Set(), all = [];
  const paints = new Set([model.paint, model.paintPlain].filter(Boolean));
  for (const p of paints) {   // a modern metallic: coloured flake under a hard, glossy coat
    p.metalness = .42; p.roughness = .36; p.clearcoat = 1; p.clearcoatRoughness = .025; p.envMapIntensity = 1; if ('specularIntensity' in p) p.specularIntensity = .6;
    addFlake(p, .09);
  }
  model.root.traverse(o => {
    if (!o.isMesh || !o.material) return; const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) {
      if (seen.has(m)) continue; seen.add(m); all.push(m);
      if (paints.has(m) || !m.isMeshStandardMaterial) continue;
      const n = (m.name || '').toLowerCase(), L = lum(m.color);
      if (/tyre|tire|rubber/.test(n)) { m.color.setRGB(.035, .035, .038); m.roughness = .86; m.metalness = 0; addGrain(m, 30, .25); continue; }
      if (/wheel silver|rim|alloy/.test(n)) { m.metalness = 1; m.roughness = .2; continue; }
      if (/chrome|lettering|handle|mirror glass/.test(n)) { m.metalness = 1; m.roughness = Math.min(m.roughness, .06); continue; }
      if (/gap/.test(n)) { (model.gapMats || (model.gapMats = [])).push(m); m.color.copy(model.paint.color).multiplyScalar(.22); m.roughness = .6; m.metalness = .3; continue; }   // shut lines: a shadow of the paint, not black cut-outs
      if (m.transparent && m.opacity < .9) { m.roughness = .015; m.envMapIntensity = 1.4; if ('clearcoat' in m) { m.clearcoat = 1; m.clearcoatRoughness = 0; } continue; }
      if (m.emissive && m.emissive.getHex() && m.emissiveIntensity) continue;
      // everything else that is dark and not metal is plastic, rubber trim or cabin material: give it grain
      if (L < .25 && m.metalness < .5) addGrain(m, 45, m.roughness < .2 ? .1 : .22);
      else if (m.map && m.metalness < .5) addGrain(m, 60, .2);   // the textured cabin parts (seats, door cards)
    }
  });
  // brakes behind the spokes: a ventilated disc that turns with the wheel, and a caliper that steers with it but stays put
  if (model.wheels && model.wheels.length === 4) {
    const r = (spec && spec.r) || .32, discR = r * .58;
    const discMat = new THREE.MeshStandardMaterial({ color: 0x8d8f92, metalness: 1, roughness: .42 }), hatMat = new THREE.MeshStandardMaterial({ color: 0x3a3b3e, metalness: .8, roughness: .55 });
    const calMat = new THREE.MeshPhysicalMaterial({ color: model.sporty ? 0xb3141c : 0x55575b, metalness: .3, roughness: .35, clearcoat: .8 });
    const disc = new THREE.CylinderGeometry(discR, discR, .026, 40, 1, false).rotateZ(Math.PI / 2), hat = new THREE.CylinderGeometry(discR * .42, discR * .42, .05, 24).rotateZ(Math.PI / 2);
    // drilled look: dark dots in a ring, as a thin decal on each face
    const holes = new THREE.CircleGeometry(discR * .03, 8); const holeMat = new THREE.MeshBasicMaterial({ color: 0x18191b });
    const cal = new THREE.BoxGeometry(.06, discR * .62, discR * .34); cal.translate(0, 0, 0);
    for (const w of model.wheels) {
      const inb = -w.sx * .075, d = new THREE.Mesh(disc, discMat); d.position.x = inb; w.spin.add(d);
      const hh = new THREE.Mesh(hat, hatMat); hh.position.x = inb - w.sx * .01; w.spin.add(hh);
      for (let k = 0; k < 18; k++) { const a = k / 18 * Math.PI * 2, m = new THREE.Mesh(holes, holeMat); m.rotation.y = w.sx * Math.PI / 2; m.position.set(inb + w.sx * .0135, Math.cos(a) * discR * .74, Math.sin(a) * discR * .74); w.spin.add(m); }
      const c = new THREE.Mesh(cal, calMat), ang = w.front ? -2.3 : -2.0;   // behind the hub and a little up
      c.position.set(inb, Math.sin(ang) * -discR * .82, Math.cos(ang) * discR * .82); c.rotation.x = -ang - Math.PI / 2; w.pivot.add(c);
      for (const o of [d, hh, c]) { o.castShadow = false; o.receiveShadow = true; }
    }
    all.push(discMat, hatMat, calMat);
  }
  // the shadow where the body meets the road
  const S = spec || {}, Lc = (S.L || 4.2) + .7, Wc = (S.W || 1.8) + .6;
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(Wc, Lc).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false, opacity: .85, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  sh.position.y = .03; sh.renderOrder = 1; model.root.add(sh); model.contact = sh;
  model.looks = all;
}

// ---------- live reflections ----------
export function makeProbe(renderer) {
  const rt = new THREE.WebGLCubeRenderTarget(192, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cam = new THREE.CubeCamera(.4, 380, rt);   /* a short reach: only nearby buildings show in the paint, and the frustum culls the rest */ let face = 0, bound = null, ok = true;
  const P = {
    rt, cam,
    // one face per frame (six frames for a full turn), so the cost is spread out; the car itself is hidden meanwhile
    update(scene, car, lampObjs = []) {
      if (!ok || !car || !car.model) return;
      const root = car.model.root, sm = renderer.shadowMap.autoUpdate, prevRT = renderer.getRenderTarget(), prevXr = renderer.xr.enabled;
      cam.position.set(car.pos.x, car.pos.y + .6, car.pos.z); cam.updateMatrixWorld(true);
      root.visible = false; renderer.shadowMap.autoUpdate = false; renderer.xr.enabled = false;
      try {
        // the sky dome sits 20 km out, far past this camera's 380 m reach, so without a background every sky direction
        // reflected black and the paint went black on open roads. Fill the background with the sky's own lighting.
        const bg = scene.background, bgI = scene.backgroundIntensity; if (!bg && scene.environment) { scene.background = scene.environment; scene.backgroundIntensity = scene.environmentIntensity ?? 1; }
        const c = cam.children[face]; renderer.setRenderTarget(rt, face); renderer.render(scene, c);
        scene.background = bg; scene.backgroundIntensity = bgI;
        face = (face + 1) % 6; if (face === 0) rt.texture.needsPMREMUpdate = true;
      } catch (e) { ok = false; console.warn('reflection probe off', e); }
      renderer.setRenderTarget(prevRT); renderer.shadowMap.autoUpdate = sm; renderer.xr.enabled = prevXr; root.visible = true;
      if (bound !== car) this.bind(car);
    },
    bind(car) {
      if (bound && bound.model && bound.model.looks) for (const m of bound.model.looks) if (m.envMap === rt.texture) { m.envMap = null; m.needsUpdate = true; }
      bound = car; if (!car || !car.model || !car.model.looks) return;
      for (const m of car.model.looks) if (m.isMeshStandardMaterial && !m.userData.noProbe) { m.envMap = rt.texture; m.needsUpdate = true; }
    },
  };
  return P;
}
