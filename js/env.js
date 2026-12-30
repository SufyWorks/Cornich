// What's left of the environment: shared uniforms the sky and car shaders read, a noise normal map,
// and the empty template ground (a flat plane with a 10 m / 100 m grid).
import * as THREE from 'three';
import { SIZE } from './data.js';

export const shared = { uNight: { value: 0 }, uWet: { value: 0 }, uTime: { value: 0 }, uLamp: { value: null }, uUrban: { value: null } };
{ const t = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat); t.needsUpdate = true; shared.uUrban.value = t; }
{ const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; shared.uLamp.value = t; }

function noiseCanvas(size = 256, oct = 5) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), img = g.createImageData(size, size);
  const grid = (n) => { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = Math.random(); return a; };
  const layers = []; for (let o = 0; o < oct; o++) layers.push({ n: 4 << o, a: grid(4 << o) });
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = 0, amp = .5, tot = 0;
    for (const L of layers) {
      const fx = x / size * L.n, fy = y / size * L.n, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, n = L.n;
      const s = (i, j) => L.a[((j % n + n) % n) * n + ((i % n + n) % n)];
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      v += amp * ((s(ix, iy) * (1 - sx) + s(ix + 1, iy) * sx) * (1 - sy) + (s(ix, iy + 1) * (1 - sx) + s(ix + 1, iy + 1) * sx) * sy); tot += amp; amp *= .5;
    }
    const k = (y * size + x) * 4, b = v / tot * 255; img.data[k] = img.data[k + 1] = img.data[k + 2] = b; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0); return c;
}
export function normalFromNoise(size = 256, strength = 2, oct = 5) {
  const src = noiseCanvas(size, oct), d = src.getContext('2d').getImageData(0, 0, size, size).data;
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), img = g.createImageData(size, size);
  const h = (x, y) => d[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (h(x + 1, y) - h(x - 1, y)) * strength, dy = (h(x, y + 1) - h(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1), k = (y * size + x) * 4;
    img.data[k] = (-dx / l * .5 + .5) * 255; img.data[k + 1] = (-dy / l * .5 + .5) * 255; img.data[k + 2] = (1 / l * .5 + .5) * 255; img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function buildGround(scene) {
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, 1, 1); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: .92, metalness: 0 });
  mat.onBeforeCompile = s => {
    s.uniforms.uWet = shared.uWet;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGP;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGP = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vGP; uniform float uWet;
      float gl(vec2 p, float sp, float w){ vec2 g = abs(fract(p / sp - .5) - .5) * sp; vec2 fw = fwidth(p) * .75 + 1e-4; vec2 a = 1. - smoothstep(vec2(w) - fw, vec2(w) + fw, g); return max(a.x, a.y); }`)
    .replace('#include <map_fragment>', `
      float l10 = gl(vGP.xz, 10., .04), l100 = gl(vGP.xz, 100., .09), ax = max(1. - smoothstep(.12, .12 + fwidth(vGP.x), abs(vGP.x)), 1. - smoothstep(.12, .12 + fwidth(vGP.z), abs(vGP.z)));
      float fade = 1. - smoothstep(60., 600., length(vGP.xz - cameraPosition.xz));
      vec3 c = diffuseColor.rgb;
      c = mix(c, c * .78, l10 * (.35 + .65 * fade));
      c = mix(c, c * .55, l100);
      c = mix(c, vec3(.95, .55, .2), ax);
      diffuseColor.rgb = c * (1. - uWet * .35);`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .25, uWet);');
  };
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; scene.add(m);
  return m;
}
