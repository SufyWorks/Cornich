// Volumetric light, the cheap way: soft additive cones of scattered light under every street lamp and in front of the
// headlights. Strongest at night and in fog or dust, faded at their silhouettes so they read as glowing air, not cones.
import * as THREE from 'three';

const coneShader = (color) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { uI: { value: 0 }, uCol: { value: new THREE.Color(color) } },
  vertexShader: `varying float vT; varying vec3 vN, vV; varying float vD;
    void main() { vT = -position.y / 7.3; vec4 wp = modelMatrix * vec4(position, 1.);
      #ifdef USE_INSTANCING
        wp = modelMatrix * instanceMatrix * vec4(position, 1.);
        vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
      #else
        vN = normalize(mat3(modelMatrix) * normal);
      #endif
      vV = cameraPosition - wp.xyz; vD = length(vV); gl_Position = projectionMatrix * viewMatrix * wp; }`,
  fragmentShader: `uniform float uI; uniform vec3 uCol; varying float vT; varying vec3 vN, vV; varying float vD;
    void main() { float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6), along = pow(clamp(1. - vT, 0., 1.), 1.4) * smoothstep(0., .06, vT);
      float a = edge * along * uI * smoothstep(160., 40., vD) * smoothstep(3., 11., vD);
      gl_FragColor = vec4(uCol * a, 1.); }`,
});

export function buildLampCones(scene, heads) {
  const g = new THREE.ConeGeometry(3.6, 7.3, 20, 1, true); g.translate(0, -3.65, 0);
  const m = coneShader(0xffc890), im = new THREE.InstancedMesh(g, m, heads.length), M4 = new THREE.Matrix4();
  heads.forEach((h, i) => { M4.makeTranslation(h.x, h.y - .1, h.z); im.setMatrixAt(i, M4); });
  im.frustumCulled = false; im.renderOrder = 3; scene.add(im);
  return { mesh: im, mat: m };
}

// two beams for a car, parented to its body, pointing forwards and a little down
export function addBeamCones(model) {
  if (model._beamCones || !model.beams || !model.beams.length) return model._beamCones;
  const g = new THREE.ConeGeometry(2.6, 7.3, 20, 1, true); g.translate(0, -3.65, 0);
  const m = coneShader(0xeef3ff), cones = [];
  for (const b of model.beams) { const c = new THREE.Mesh(g, m); c.position.copy(b.position); c.rotation.x = -Math.PI / 2 + .06; c.scale.set(1, 2.2, 1); c.renderOrder = 3; model.body.add(c); cones.push(c); }
  return (model._beamCones = { cones, mat: m });
}
