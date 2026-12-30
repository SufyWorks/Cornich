// Trees and bushes from Poly Haven photo-scans (CC0), baked offline into sheets of 16 views (colour + surface normals).
// In the game each one is a card that turns to face the camera and shows the baked view nearest the camera's
// direction; the sun lights it through the baked normals, and it casts a shadow with the same silhouette.
import * as THREE from 'three';

export const SCAN = {};
let CAM = null; export function setScanCamera(c) { CAM = c; }   // name -> { color, normal, W, H, minY, views, cols, rows }

export async function loadScanTrees(base = 'tex/scan/') {
  const meta = await (await fetch(base + 'trees.json')).json(), L = new THREE.TextureLoader();
  const load = (u, srgb) => new Promise((res, rej) => L.load(u, t => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; res(t); }, undefined, rej));
  await Promise.all(Object.entries(meta).map(async ([k, m]) => { SCAN[k] = { ...m, color: await load(`${base}${k}_c.webp`, true), normal: await load(`${base}${k}_n.webp`, false) }; }));
  return SCAN;
}

// the shared vertex code: a camera-facing card at the instance's position, scaled by the instance, with the nearest view's uv
const VERT_HEAD = `
uniform vec3 uCam; uniform float uViews, uCols, uRows, uW, uH, uMinY;
varying vec2 vAtlas; varying float vYaw;
`;
const VERT_BODY = `
  vec3 C = instanceMatrix[3].xyz; float sc = length(instanceMatrix[0].xyz);
  float yaw = atan(instanceMatrix[2].x, instanceMatrix[2].z);
  vec2 d = uCam.xz - C.xz; if (dot(d, d) < 1e-4) d = vec2(0., 1.);
  float aw = atan(d.x, d.y);                                   // the camera's azimuth around the tree, from +z towards +x
  float a = aw - yaw; float idx = mod(floor(a / 6.2831853 * uViews + .5), uViews);
  float col = mod(idx, uCols), row = floor(idx / uCols);
  vAtlas = vec2((col + uv.x) / uCols, 1. - (row + 1. - uv.y) / uRows); vYaw = yaw;
  vec3 right = vec3(cos(aw), 0., -sin(aw));
  vec3 wp = C + right * (position.x * uW * sc) + vec3(0., (position.y * uH + uMinY) * sc, 0.);
`;

function patch(mat, def, camPos, depth) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uCam: { value: camPos }, uViews: { value: def.views }, uCols: { value: def.cols }, uRows: { value: def.rows }, uW: { value: def.W }, uH: { value: def.H }, uMinY: { value: def.minY }, uNormalAtlas: { value: def.normal } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + VERT_HEAD)
      .replace('#include <project_vertex>', VERT_BODY + `
  vec4 mvPosition = viewMatrix * vec4(wp, 1.); gl_Position = projectionMatrix * mvPosition;`)
      .replace('#include <worldpos_vertex>', `
  #if defined( USE_SHADOWMAP ) || defined( USE_ENVMAP ) || defined( DISTANCE ) || defined( USE_TRANSMISSION )
  vec4 worldPosition = vec4(wp, 1.);
  #endif`);
    if (depth) {
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vAtlas; varying float vYaw;')
        .replace('#include <map_fragment>', 'vec4 sampledDiffuseColor = texture2D(map, vAtlas); diffuseColor *= sampledDiffuseColor;');
      return;
    }
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vAtlas; varying float vYaw; uniform sampler2D uNormalAtlas;')
      .replace('#include <map_fragment>', 'vec4 sampledDiffuseColor = texture2D(map, vAtlas); diffuseColor *= sampledDiffuseColor;')
      .replace('#include <normal_fragment_begin>', `
  vec3 nb = texture2D(uNormalAtlas, vAtlas).xyz * 2. - 1.; float cy = cos(vYaw), sy = sin(vYaw);
  vec3 nw = normalize(vec3(nb.x * cy + nb.z * sy, nb.y, -nb.x * sy + nb.z * cy));
  nw = normalize(mix(nw, vec3(0., 1., 0.), .22));               // foliage scatters light: soften towards the sky
  vec3 normal = normalize((viewMatrix * vec4(nw, 0.)).xyz); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;`);
  };
  mat.customProgramCacheKey = () => 'scantree' + (depth ? 'd' : '');
}

function cardGeometry() {
  const g = new THREE.PlaneGeometry(1, 1); g.translate(0, .5, 0);   // x in [-.5,.5], y in [0,1]
  return g;
}

// list: [x, y, z, scale] items; variants: [{ def, scale, weight }]; cells of 300 m so whole groups drop out of view
export function plantScan(group, list, variants, far = 3200, shadow = true) {
  if (!list.length || !CAM) return null;
  const geo = cardGeometry(), camPos = CAM.position;
  const mats = variants.map(v => {
    const m = new THREE.MeshStandardMaterial({ map: v.def.color, alphaTest: .5, side: THREE.DoubleSide, roughness: .85, metalness: 0 }); patch(m, v.def, camPos, false);
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: v.def.color, alphaTest: .5, side: THREE.DoubleSide }); patch(dm, v.def, camPos, true);
    return [m, dm];
  });
  let seed = 4241; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const tot = variants.reduce((s, v) => s + v.weight, 0), pick = () => { let r = rnd() * tot; for (let i = 0; i < variants.length; i++) if ((r -= variants[i].weight) <= 0) return i; return 0; };
  const CELL = 650, cells = new Map();
  for (const p of list) { const vi = pick(), k = Math.floor((p[0] + 2000) / CELL) * 64 + Math.floor((p[2] + 2000) / CELL) + vi * 100000; let c = cells.get(k); if (!c) cells.set(k, c = { vi, items: [], x: 0, z: 0 }); c.items.push(p); c.x += p[0]; c.z += p[2]; }
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3();
  const C = [...cells.values()].map(c => {
    c.x /= c.items.length; c.z /= c.items.length; const V = variants[c.vi], im = new THREE.InstancedMesh(geo, mats[c.vi][0], c.items.length);
    im.customDepthMaterial = mats[c.vi][1]; im.castShadow = shadow; im.receiveShadow = true;
    c.items.forEach((p, i) => { const sc = p[3] * V.scale * (.85 + rnd() * .3); M.compose(v.set(p[0], p[1] - .15, p[2]), q.setFromAxisAngle(up, rnd() * 6.283), s.setScalar(sc)); im.setMatrixAt(i, M); });
    im.computeBoundingSphere(); im.boundingSphere.radius += V.def.H * V.scale * 1.5; group.add(im); c.im = im; return c;
  });
  let lx = 1e9, lz = 1e9;
  const update = (x, z, force) => { if (!force && Math.hypot(x - lx, z - lz) < 24) return; lx = x; lz = z; for (const c of C) c.im.visible = Math.hypot(c.x - x, c.z - z) < far + CELL; };
  return { update, cells: C.length, count: list.length };
}
