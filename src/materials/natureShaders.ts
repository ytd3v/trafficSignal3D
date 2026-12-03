// Small shader additions that make the vegetation and ground read as real:
//   • wind: tree crowns sway and leaves flutter; grass blades bend at the tips
//   • translucency: leaves glow when the sun is behind them
//   • terrain: grass blends into a leaf-litter forest floor under the trees
//   • macro variation: large, soft color patches so tiling textures don't repeat visibly
// All patches share one set of uniforms that App updates every frame.
import * as THREE from 'three';

export const natureUniforms = {
  uTime: { value: 0 },
  uSunDirV: { value: new THREE.Vector3(0, 1, 0) }, // direction toward the sun, view space
  uSunColor: { value: new THREE.Color(1, 1, 1) },
  uWind: { value: 1 },
};

const tmpV = new THREE.Vector3();
export function updateNature(time: number, camera: THREE.Camera, sun: THREE.DirectionalLight) {
  natureUniforms.uTime.value = time;
  tmpV.copy(sun.position).sub(sun.target.position).normalize();
  natureUniforms.uSunDirV.value.copy(tmpV).transformDirection(camera.matrixWorldInverse);
  natureUniforms.uSunColor.value.copy(sun.color).multiplyScalar(Math.min(1, sun.intensity / 3));
}

function chain(mat: THREE.Material, key: string, fn: (shader: THREE.WebGLProgramParametersWithUniforms) => void) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.call(mat, shader, renderer);
    Object.assign(shader.uniforms, natureUniforms);
    fn(shader);
  };
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|' + key;
  mat.needsUpdate = true;
}

const HEAD = `uniform float uTime;\nuniform vec3 uSunDirV;\nuniform vec3 uSunColor;\nuniform float uWind;\n`;

// Alpha-tested cards thin out with distance: smaller mip levels average the alpha down below
// the cutoff, so far crowns turn see-through. Scale alpha up with the mip level so foliage keeps
// its coverage at any distance (the technique from Ben Golus's "Anti-aliased Alpha Test").
const KEEP_COVERAGE = `#include <map_fragment>
      #ifdef USE_MAP
        vec2 tsz = vec2(textureSize(map, 0));
        vec2 cdx = dFdx(vMapUv * tsz);
        vec2 cdy = dFdy(vMapUv * tsz);
        float lod = 0.5 * log2(max(dot(cdx, cdx), dot(cdy, cdy)));
        diffuseColor.a *= 1.0 + max(lod, 0.0) * 0.32;
      #endif`;

// Double-sided cards normally flip their normal on the back face, which leaves half of every
// leaf and grass card unlit (black at night). Vegetation keeps its authored normals instead.
const NO_FLIP = `#include <normal_fragment_begin>
      normal = normalize(vNormal);
      nonPerturbedNormal = normal;`;

/** Tree foliage: crown sway that grows with height, leaf flutter, and sun translucency. */
export function foliageMaterial(mat: THREE.MeshStandardMaterial, opts: { base: number; amp: number; transl: number }) {
  chain(mat, 'foliage', (sh) => {
    sh.vertexShader = (HEAD + sh.vertexShader).replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec3 iPos = vec3(0.0);
      #ifdef USE_INSTANCING
        iPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #endif
      float hgt = max(position.y - ${opts.base.toFixed(2)}, 0.0);
      float sway = sin(uTime * 0.85 + iPos.x * 0.071 + iPos.z * 0.053) * 0.65 + sin(uTime * 2.3 + iPos.z * 0.13 + iPos.x * 0.02) * 0.22;
      transformed.x += sway * hgt * ${opts.amp.toFixed(4)} * uWind;
      transformed.z += cos(uTime * 0.7 + iPos.x * 0.049) * 0.45 * hgt * ${opts.amp.toFixed(4)} * uWind;
      transformed += objectNormal * sin(uTime * 6.5 + position.x * 3.7 + position.y * 2.9 + position.z * 3.1 + iPos.x) * 0.035 * uWind;`,
    );
    sh.fragmentShader = (HEAD + sh.fragmentShader).replace('#include <map_fragment>', KEEP_COVERAGE).replace('#include <normal_fragment_begin>', NO_FLIP).replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      // light through the leaves: only when looking roughly toward the sun, and subtle
      float back = pow(clamp(dot(normalize(-vViewPosition), uSunDirV), 0.0, 1.0), 6.0);
      reflectedLight.directDiffuse += diffuseColor.rgb * uSunColor * (back * ${(opts.transl * 0.4).toFixed(3)} + 0.015);`,
    );
  });
}

/** Grass clumps: blades bend in gusts (more at the tip). */
export function grassBladeMaterial(mat: THREE.MeshStandardMaterial) {
  chain(mat, 'blades', (sh) => {
    sh.vertexShader = (HEAD + sh.vertexShader).replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec3 iPos = vec3(0.0);
      #ifdef USE_INSTANCING
        iPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #endif
      float tip = uv.y * uv.y;
      float gust = sin(uTime * 1.6 + iPos.x * 0.35 + iPos.z * 0.22) * 0.5 + sin(uTime * 3.7 + iPos.z * 0.9) * 0.2;
      transformed.x += gust * tip * 0.09 * uWind;
      transformed.z += cos(uTime * 1.3 + iPos.x * 0.5) * tip * 0.05 * uWind;`,
    );
    sh.fragmentShader = (HEAD + sh.fragmentShader).replace('#include <map_fragment>', KEEP_COVERAGE).replace('#include <normal_fragment_begin>', NO_FLIP).replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      float back = pow(clamp(dot(normalize(-vViewPosition), uSunDirV), 0.0, 1.0), 6.0);
      reflectedLight.directDiffuse += diffuseColor.rgb * uSunColor * (back * 0.15 + 0.015);`,
    );
  });
}

/**
 * Large soft color patches. `scale` is in the material's map-UV units at its *initial* repeat;
 * it is converted to world meters, so later repeat changes (photo textures) don't move it.
 */
export function macroVariation(mat: THREE.MeshStandardMaterial, macro: THREE.Texture, scale: number, lo: number, hi: number) {
  const rep = mat.map ? mat.map.repeat : new THREE.Vector2(1, 1);
  const world = scale * rep.x; // macro cycles per meter
  const u = { uMacro: { value: macro }, uMapRep: { value: rep } };
  chain(mat, `macro${scale}${lo}${hi}`, (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = ('uniform sampler2D uMacro;\nuniform vec2 uMapRep;\n' + sh.fragmentShader).replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      #ifdef USE_MAP
        vec2 wuv = vMapUv / uMapRep; // world meters
        float mv = texture2D(uMacro, wuv * ${world.toFixed(5)}).r;
        float mv2 = texture2D(uMacro, wuv * ${(world * 3.7).toFixed(5)} + 0.37).r;
        diffuseColor.rgb *= mix(${lo.toFixed(3)}, ${hi.toFixed(3)}, mv * 0.7 + mv2 * 0.3);
      #endif`,
    );
  });
}

/** Terrain: grass that blends into leaf litter where the `forest` attribute is 1. */
export function terrainMaterial(mat: THREE.MeshStandardMaterial, litter: THREE.Texture, macro: THREE.Texture) {
  const rep = mat.map ? mat.map.repeat : new THREE.Vector2(1, 1);
  // litter tile (m) and macro tile (m) in world units, independent of the grass texture's repeat
  const u = { uLitter: { value: litter }, uMacro: { value: macro }, uMapRep: { value: rep }, uLitterTile: { value: 5.45 } };
  (mat.userData as { photoUniforms?: object }).photoUniforms = u;
  chain(mat, 'terrain', (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = ('attribute float forest;\nvarying float vForest;\n' + sh.vertexShader).replace('#include <begin_vertex>', '#include <begin_vertex>\nvForest = forest;');
    sh.fragmentShader = ('uniform sampler2D uLitter;\nuniform sampler2D uMacro;\nuniform vec2 uMapRep;\nuniform float uLitterTile;\nvarying float vForest;\n' + sh.fragmentShader).replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        vec2 wuv = vMapUv / uMapRep;
        vec4 gTex = texture2D(map, vMapUv);
        vec4 lTex = texture2D(uLitter, wuv / uLitterTile);
        float mv = texture2D(uMacro, wuv / 143.0).r;
        float f = smoothstep(0.0, 1.0, clamp(vForest + (mv - 0.5) * 0.6, 0.0, 1.0));
        diffuseColor *= mix(gTex, lTex, f);
        diffuseColor.rgb *= mix(0.82, 1.12, mv);
      #endif`,
    );
  });
}

/**
 * Lawn slabs: blend from mown grass to the forest floor (leaf litter) under the trees.
 * `mask` covers world x,z in [-half, half] (1 = woods). World position comes from the vertex shader.
 */
export function lawnForestBlend(mat: THREE.MeshStandardMaterial, mask: THREE.Texture, litter: THREE.Texture, half: number) {
  const u = { uFMask: { value: mask }, uFLitter: { value: litter }, uFLitterTile: { value: 5.45 } };
  const ud = mat.userData as { photoUniforms?: Record<string, unknown> };
  ud.photoUniforms = { ...(ud.photoUniforms ?? {}), uFLitter: u.uFLitter, uLitterTile: u.uFLitterTile };
  chain(mat, 'lawnForest', (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = ('varying vec2 vWXZ;\n' + sh.vertexShader).replace('#include <begin_vertex>', '#include <begin_vertex>\nvWXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = ('uniform sampler2D uFMask;\nuniform sampler2D uFLitter;\nuniform float uFLitterTile;\nvarying vec2 vWXZ;\n' + sh.fragmentShader).replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      #ifdef USE_MAP
        vec4 fl = texture2D(uFLitter, vWXZ / uFLitterTile);
        float fm = texture2D(uFMask, vWXZ / ${(half * 2).toFixed(1)} + 0.5).r;
        fm = smoothstep(0.0, 1.0, clamp(fm + (fl.g - 0.35) * 0.6, 0.0, 1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, fl.rgb * diffuseColor.a, fm);
      #endif`,
    );
  });
}
