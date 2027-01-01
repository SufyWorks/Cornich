// 3D grass: tufts cut from the Poly Haven grass scan (CC0), on crossed cards, kept in a ring around the camera.
// A fixed random pattern tiles the ground; as the camera moves the pattern slides with it, so the tufts near you are
// always there and the ones that drop off the far edge reappear in front.
import * as THREE from 'three';
import { heightAt, landDist } from './terrain.js';
import { roadDist } from './roads.js';
import { paved } from './village.js';
import { occupied } from './buildings.js';
import { shared } from './env.js';

export function makeTufts(scene, R, { count = 7000, radius = 72 } = {}) {
  const tex = new THREE.TextureLoader().load('tex/scan/grass_tufts.webp'); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  // two crossed cards, x in [-.5,.5], y in [0,1]; normals straight up so the tufts take the light like the ground under them
  const pos = [], uv = [], nor = [], idx = [];
  for (const [ax, az] of [[1, 0], [0, 1]]) { const b = pos.length / 3;
    for (const [s, y, u, v] of [[-.5, 0, 0, 0], [.5, 0, 1, 0], [.5, 1, 1, 1], [-.5, 1, 0, 1]]) { pos.push(s * ax, y, s * az); uv.push(u, v); nor.push(0, 1, 0); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setIndex(idx);
  const cell = new Float32Array(count); let seed = 777; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < count; i++) cell[i] = Math.floor(rnd() * 4);
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 1));
  const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: .42, side: THREE.DoubleSide, roughness: .9, color: new THREE.Color(1.12, 1.1, .95) });
  mat.onBeforeCompile = s => {
    s.uniforms.uT = shared.uTime || { value: 0 };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCell; uniform float uT;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
      vMapUv = vec2((mod(aCell, 2.) + uv.x) * .5, 1. - (floor(aCell / 2.) + 1. - uv.y) * .5);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      { float ph = instanceMatrix[3].x * .21 + instanceMatrix[3].z * .17; transformed.x += sin(uT * 1.7 + ph) * .07 * position.y; transformed.z += cos(uT * 1.3 + ph) * .05 * position.y; }`);
    // both faces lit as if facing the sky (a card's back face would otherwise turn its normal to the ground and go black)
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;');
  };
  const im = new THREE.InstancedMesh(geo, mat, count); im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true; scene.add(im);
  // the pattern: points scattered over a square tile twice the radius across
  const T = radius * 2, P = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) { P[i * 4] = rnd() * T; P[i * 4 + 1] = rnd() * T; P[i * 4 + 2] = rnd() * 6.283; P[i * 4 + 3] = .75 + rnd() * .6; }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Matrix4().makeScale(0, 0, 0);
  let lx = 1e9, lz = 1e9;
  const update = (cx, cz) => {
    if (Math.hypot(cx - lx, cz - lz) < 6) return; lx = cx; lz = cz;
    for (let i = 0; i < count; i++) {
      // wrap the tile position so it lies within half a tile of the camera
      const x = cx + (((P[i * 4] - cx) % T + T * 1.5) % T - T / 2), z = cz + (((P[i * 4 + 1] - cz) % T + T * 1.5) % T - T / 2);
      const d = Math.hypot(x - cx, z - cz), h = heightAt(x, z);
      if (d > radius || h < 1.2 || landDist(x, z) < 10) { im.setMatrixAt(i, Z); continue; }
      const sl = Math.abs(heightAt(x + 1.5, z) - heightAt(x - 1.5, z)) + Math.abs(heightAt(x, z + 1.5) - heightAt(x, z - 1.5));
      if (sl > 2.2 || roadDist(R, x, z) < .7 || paved(x, z) || occupied(x, z)) { im.setMatrixAt(i, Z); continue; }
      const fade = Math.min(1, (radius - d) / 18), s = P[i * 4 + 3] * fade;
      M.compose(V.set(x, h - .04, z), Q.setFromAxisAngle(Y, P[i * 4 + 2]), S.set(.95 * s, .55 * s, .95 * s)); im.setMatrixAt(i, M);
    }
    im.instanceMatrix.needsUpdate = true;
  };
  return { mesh: im, update };
}
