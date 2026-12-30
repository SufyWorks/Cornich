// Texture library: seamless photo-style PBR maps generated for the game (tex/*_c.jpg colour, *_n normal xy + roughness).
import * as THREE from 'three';

export const TEX = {};
const NAMES = ['asphalt', 'pavers', 'bricks', 'concrete', 'boards', 'plaster', 'sandstone', 'rooftile', 'grass', 'dirt', 'sand', 'facade', 'ground', 'rock', 'forest'];

export async function loadTextures(renderer, onProgress) {
  const loader = new THREE.TextureLoader(), aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  let done = 0; const total = NAMES.length * 2;
  const one = (url, srgb, wrap) => new Promise(res => loader.load(url, t => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso;
    if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    res(t); onProgress && onProgress(++done / total);
  }, undefined, () => { res(null); onProgress && onProgress(++done / total); }));
  await Promise.all(NAMES.map(async n => {
    const wrap = n !== 'facade';
    TEX[n + 'C'] = { value: await one(`tex/${n}_c.jpg`, true, wrap) };
    TEX[n + 'N'] = { value: await one(`tex/${n}_n.${n === 'facade' ? 'webp' : 'jpg'}`, false, wrap) };
  }));
  // the facade atlas must not blend neighbouring modules in the far mip levels too much
  if (TEX.facadeC.value) { TEX.facadeC.value.generateMipmaps = true; }
  return TEX;
}

// Subsurface scattering, the cheap and convincing kind: light that passes through thin things (leaves, grass blades)
// when the sun is behind them, and the soft red bleed past the shadow line on skin. Shadowed by the sun's shadow map.
export function addSSS(shader, { tint = [1, 1, 1], k = 1, pow = 4, skin = false } = {}) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
    #if NUM_DIR_LIGHTS > 0
    {
      vec3 Ld = directionalLights[0].direction, Vd = normalize(vViewPosition);
      float sh = 1.;
      #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
        sh = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]);
      #endif
      ${skin
        ? 'float nl = dot(normal, Ld); float bleed = saturate(nl * .5 + .5) - saturate(nl); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1., .38, .26) * directionalLights[0].color * bleed * ' + (k * .6).toFixed(3) + ' * mix(.35, 1., sh);'
        : 'float back = pow(saturate(dot(Vd, -Ld)), ' + pow.toFixed(1) + '), through = saturate(dot(-normal, Ld)); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(' + tint.map(v => v.toFixed(3)).join(',') + ') * directionalLights[0].color * (back * .9 + through * .4) * sh * ' + k.toFixed(3) + ';'}
    }
    #endif`);
}
