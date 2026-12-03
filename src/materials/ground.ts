// Ground surfaces: road, sidewalk and lawn shaders built on the photo textures.
//
// What makes real pavement and grass read as real is variation at every scale, so each
// surface layers several things on top of its photo:
//   • anti-tiling: each texture is sampled twice with random offsets that change smoothly
//     across the ground (Inigo Quilez's "texture repetition" technique), so repeats vanish
//   • road: older crack-sealed sections, polished wheel paths in each lane, darker utility-cut
//     patches with tar-sealed seams, sand and grit along the curbs, leaves in the gutters
//   • sidewalk: each 5 ft panel cures to its own shade, stains and grit, crisp saw-cut joints
//     with grime collected along them, a few fallen leaves
//   • lawn: two photographed turfs in irregular patches, dry spots, fallen leaves that thicken
//     toward the woods, the forest floor under the trees, and the pale sheen grass shows when
//     seen at a low angle
// The extra layers switch on (uPhoto = 1) once photo.ts has loaded the textures.
import * as THREE from 'three';
import * as T from './textures';
import { LANE, cornerGeo } from '../world/layout';
import { curbPolyline } from '../world/Ground';

const px = (rgba: number[]) => {
  const t = new THREE.DataTexture(new Uint8Array(rgba), 1, 1);
  t.needsUpdate = true;
  return t;
};

export const MASK_HALF = 80; // the detail mask covers world x, z in [-80, 80] m

/** Shared uniforms. photo.ts fills in the textures and turns the layers on. */
export const G = {
  uPhoto: { value: 0 },
  uTileNoise: { value: T.macroNoise() },
  uMask: { value: px([0, 0, 0, 0]) as THREE.Texture },
  uAged: { value: px([128, 128, 128, 255]) as THREE.Texture },
  uAgedTile: { value: 3.0 },
  uAgedGain: { value: new THREE.Color(1, 1, 1) },
  uStain: { value: px([128, 128, 128, 255]) as THREE.Texture },
  uStainTile: { value: 2.2 },
  uStainAvg: { value: 0.5 },
  uGrassB: { value: px([96, 128, 64, 255]) as THREE.Texture },
  uGrassBTile: { value: 2.0 },
  uGrassBGain: { value: new THREE.Color(1, 1, 1) },
  uLeafA: { value: px([0, 0, 0, 0]) as THREE.Texture },
  uLeafB: { value: px([0, 0, 0, 0]) as THREE.Texture },
  uLeafTile: { value: 2.6 },
};

const COMMON = /* glsl */ `
uniform float uPhoto;
uniform sampler2D uTileNoise;
varying vec2 vWXZ;
float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// two offset lookups blended by a slowly varying noise: no visible tile grid. Over most of the
// ground only one lookup is needed (the blend is 0 or 1), so the second is skipped there.
vec4 noTile(sampler2D s, vec2 uv) {
  if (uPhoto < 0.5) return texture2D(s, uv);
  float l = texture2D(uTileNoise, uv * 0.11).r * 9.0;
  float ia = floor(l);
  float t = smoothstep(0.25, 0.75, fract(l));
  vec2 dx = dFdx(uv);
  vec2 dy = dFdy(uv);
  vec2 offa = sin(vec2(3.0, 7.0) * ia);
  vec2 offb = sin(vec2(3.0, 7.0) * (ia + 1.0));
  if (t < 0.02) return textureGrad(s, uv + offa, dx, dy);
  if (t > 0.98) return textureGrad(s, uv + offb, dx, dy);
  return mix(textureGrad(s, uv + offa, dx, dy), textureGrad(s, uv + offb, dx, dy), t);
}
// leaves: drift coverage from noise (two octaves at unrelated scales, so no grid), 0 = none
float leafDrift(float dens, vec2 w, float seed) {
  float clump = texture2D(uTileNoise, w * 0.29 + seed).r * 0.6 + texture2D(uTileNoise, w * 0.071 + seed * 3.1).r * 0.4;
  return smoothstep(1.0 - dens, 1.0 - dens + 0.22, clump + 0.18);
}
float gLeaf = 0.0;
float gWheel = 0.0;
`;

function chain(mat: THREE.Material, key: string, fn: (sh: THREE.WebGLProgramParametersWithUniforms) => void) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    fn(sh);
  };
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|' + key;
  mat.needsUpdate = true;
}

/** Install a surface: COMMON + extra uniforms, world-position varying, and replacement chunks. */
function surface(mat: THREE.MeshStandardMaterial, key: string, extraHead: string, uniforms: Record<string, { value: unknown }>, color: string, roughExtra = '', lights = '') {
  chain(mat, key, (sh) => {
    Object.assign(sh.uniforms, G, uniforms);
    sh.vertexShader = ('varying vec2 vWXZ;\n' + sh.vertexShader).replace('#include <begin_vertex>', '#include <begin_vertex>\nvWXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
    let f = (COMMON + extraHead + '\n' + sh.fragmentShader)
      .replace('#include <map_fragment>', `#ifdef USE_MAP\n{\n${color}\n}\n#endif`)
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = roughness;
        #ifdef USE_ROUGHNESSMAP
          roughnessFactor *= texture2D(roughnessMap, vRoughnessMapUv).g;
        #endif
        ${roughExtra}
        roughnessFactor = mix(roughnessFactor, 0.8, gLeaf);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
          mapN.xy *= normalScale * (1.0 - 0.75 * gLeaf);
          normal = normalize(tbn * mapN);
        #endif`,
      );
    if (lights) f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${lights}`);
    sh.fragmentShader = f;
  });
}

/** Asphalt roads. */
export function roadSurface(mat: THREE.MeshStandardMaterial) {
  surface(
    mat,
    'road',
    `uniform sampler2D uMask; uniform sampler2D uAged; uniform float uAgedTile; uniform vec3 uAgedGain;
     uniform sampler2D uLeafB; uniform float uLeafTile;`,
    {},
    `vec4 base = noTile(map, vMapUv);
    vec3 col = base.rgb;
    vec2 w = vWXZ;
    float n1 = texture2D(uTileNoise, w * 0.009).r;
    float n2 = texture2D(uTileNoise, w * 0.037 + 0.31).r;
    if (uPhoto > 0.5) {
      // older, alligator-cracked and crack-sealed sections
      float aged = smoothstep(0.5, 0.62, n1 * 0.6 + n2 * 0.4);
      if (aged > 0.01) col = mix(col, noTile(uAged, w / uAgedTile).rgb * uAgedGain, aged * 0.8);
      vec4 m = texture2D(uMask, w / ${(2 * MASK_HALF).toFixed(1)} + 0.5);
      m *= step(abs(w.x), ${MASK_HALF.toFixed(1)}) * step(abs(w.y), ${MASK_HALF.toFixed(1)});
      gWheel = m.g;
      col *= mix(1.0, 0.85, gWheel); // wheel paths: rubber and oil darken the polished tracks
      // utility-cut patches: newer, darker asphalt, outlined by a tar-sealed seam
      float seam = smoothstep(0.3, 0.5, 1.0 - abs(2.0 * m.b - 1.0));
      col = mix(col, col * 0.64, smoothstep(0.45, 0.6, m.b));
      col = mix(col, vec3(0.016), seam * 0.75);
      // the gutter: winter sand and grit against the curb, then fallen leaves
      col = mix(col, vec3(0.36, 0.33, 0.29), m.r * 0.5 * (0.55 + 0.45 * n2));
      if (m.r > 0.02) {
        float drift = leafDrift(m.r * 0.9, w, 0.13);
        if (drift > 0.001) {
          vec4 lf = noTile(uLeafB, w / uLeafTile);
          gLeaf = lf.a * drift;
          col = mix(col, lf.rgb, gLeaf);
        }
      }
    }
    col *= mix(0.9, 1.08, n2);
    diffuseColor *= vec4(col, base.a);`,
    'roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.75, gWheel);',
  );
}

/** Concrete sidewalks and ramps (map UVs are local meters times the map repeat). */
export function sidewalkSurface(mat: THREE.MeshStandardMaterial) {
  const rep = mat.map ? mat.map.repeat : new THREE.Vector2(1, 1);
  surface(
    mat,
    'sidewalk',
    `uniform sampler2D uStain; uniform float uStainTile; uniform float uStainAvg; uniform vec2 uSwRep;
     uniform sampler2D uLeafA; uniform float uLeafTile;`,
    { uSwRep: { value: rep } },
    `vec4 base = noTile(map, vMapUv);
    vec3 col = base.rgb;
    vec2 w = vWXZ;
    float n2 = texture2D(uTileNoise, w * 0.05 + 0.77).r;
    if (uPhoto > 0.5) {
      vec2 p = (vMapUv / uSwRep) / 1.524; // 5 ft panels
      vec2 id = floor(p);
      col *= 0.955 + 0.085 * gHash(id); // each pour cures a little lighter or darker
      col *= mix(vec3(1.0), vec3(1.02, 1.0, 0.97), gHash(id + 7.3));
      // stains, grit and weathering from the second photo
      float st = dot(noTile(uStain, w / uStainTile).rgb, vec3(0.299, 0.587, 0.114)) / uStainAvg;
      col *= mix(1.0, clamp(st, 0.55, 1.35), 0.55);
      // saw-cut control joints, with dirt collected along them
      vec2 f = abs(fract(p + 0.5) - 0.5) * 1.524;
      float dj = min(f.x, f.y);
      float aa = max(fwidth(dj), 1e-4);
      col *= 1.0 - 0.62 * (1.0 - smoothstep(0.004, 0.004 + aa * 1.5, dj));
      col *= 1.0 - 0.13 * (1.0 - smoothstep(0.0, 0.08, dj));
      // a few leaves blown onto the walk
      float drift = leafDrift(0.16 * smoothstep(0.45, 0.75, n2), w, 0.41);
      if (drift > 0.001) {
        vec4 lf = noTile(uLeafA, w / uLeafTile);
        gLeaf = lf.a * drift;
        col = mix(col, lf.rgb, gLeaf);
      }
    }
    col *= mix(0.94, 1.05, n2);
    diffuseColor *= vec4(col, base.a);`,
  );
}

/** Lawns: mixed turf, dry spots, the forest floor under the trees, fallen leaves, low-angle sheen. */
export function lawnSurface(mat: THREE.MeshStandardMaterial, forestMask: THREE.Texture, litter: THREE.Texture, maskHalf: number) {
  const u = { uFMask: { value: forestMask }, uFLitter: { value: litter }, uFLitterTile: { value: 5.45 } };
  const ud = mat.userData as { photoUniforms?: Record<string, unknown> };
  ud.photoUniforms = { ...(ud.photoUniforms ?? {}), uFLitter: u.uFLitter, uLitterTile: u.uFLitterTile };
  surface(
    mat,
    'lawn',
    `uniform sampler2D uGrassB; uniform float uGrassBTile; uniform vec3 uGrassBGain;
     uniform sampler2D uLeafA; uniform sampler2D uLeafB; uniform float uLeafTile;
     uniform sampler2D uFMask; uniform sampler2D uFLitter; uniform float uFLitterTile;`,
    u,
    `vec4 base = noTile(map, vMapUv);
    vec3 col = base.rgb;
    vec2 w = vWXZ;
    float n1 = texture2D(uTileNoise, w * 0.021).r;
    float n2 = texture2D(uTileNoise, w * 0.083 + 0.57).r;
    float n3 = texture2D(uTileNoise, w * 0.045 + 0.23).r;
    float fmRaw = texture2D(uFMask, w / ${(2 * maskHalf).toFixed(1)} + 0.5).r;
    if (uPhoto > 0.5) {
      // a second, greener turf in irregular patches
      float gb = smoothstep(0.4, 0.6, n1) * 0.9;
      if (gb > 0.01) col = mix(col, noTile(uGrassB, w / uGrassBTile).rgb * uGrassBGain, gb);
      // dry, thin spots
      float dry = smoothstep(0.54, 0.7, n2) * 0.5;
      float l = dot(col, vec3(0.333));
      col = mix(col, vec3(l * 1.25, l * 1.12, l * 0.62), dry);
    }
    col *= mix(0.78, 1.15, n3); // uneven growth, shade and soil
    // forest floor (leaf litter) under the trees
    vec4 fl = texture2D(uFLitter, w / uFLitterTile);
    float fm = smoothstep(0.0, 1.0, clamp(fmRaw + (fl.g - 0.35) * 0.6, 0.0, 1.0));
    col = mix(col, fl.rgb, fm);
    if (uPhoto > 0.5) {
      // fallen leaves: scattered on the lawn, in drifts toward the woods
      float drift = leafDrift(0.32 + 0.5 * smoothstep(0.0, 0.5, fmRaw), w, 0.21) * (1.0 - fm);
      if (drift > 0.001) {
        // mostly brown and orange leaves, with drifts of red maple leaves
        vec4 lf = n2 > 0.56 ? noTile(uLeafA, w / uLeafTile) : noTile(uLeafB, w / (uLeafTile * 0.8) + 0.37);
        gLeaf = lf.a * drift;
        col = mix(col, lf.rgb, gLeaf);
      }
    }
    diffuseColor *= vec4(col, base.a);`,
    '',
    // seen at a low angle, a lawn looks paler and silvery (light catching blade tips)
    `float gz = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0) * (1.0 - gLeaf);
     reflectedLight.indirectDiffuse *= 1.0 + 0.3 * gz;
     reflectedLight.directDiffuse *= 1.0 + 0.1 * gz;`,
  );
}

// ───────────── the detail mask: gutters, wheel paths, utility patches ─────────────

/**
 * Bake an RGBA mask over [-80, 80]² m: R = gutter band along every curb, G = wheel paths in each
 * lane, B = utility-cut patches. Drawn with canvas strokes from the real curb lines and lanes.
 */
export function bakeGroundMask(): THREE.Texture {
  const N = 1024;
  const s = N / (2 * MASK_HALF); // px per meter
  const P = (x: number, z: number): [number, number] => [(x + MASK_HALF) * s, (z + MASK_HALF) * s];
  const layer = () => {
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, N, N);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    return { c, ctx };
  };
  const line = (ctx: CanvasRenderingContext2D, pts: [number, number][], width: number, alpha: number) => {
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineWidth = width * s;
    ctx.beginPath();
    pts.forEach(([x, z], i) => (i ? ctx.lineTo(...P(x, z)) : ctx.moveTo(...P(x, z))));
    ctx.stroke();
  };

  // R: gutter, strongest right at the curb and fading out ~0.7 m
  const R = layer();
  R.ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const pts = curbPolyline(cornerGeo(k)).pts.map((p) => [p.x * Math.cos(a) + p.y * Math.sin(a), -p.x * Math.sin(a) + p.y * Math.cos(a)] as [number, number]);
    for (const [wd, al] of [
      [1.4, 0.25],
      [0.9, 0.3],
      [0.45, 0.45],
    ])
      line(R.ctx, pts, wd, al);
  }

  // G: wheel paths ±0.85 m either side of each lane center, beyond the intersection box
  const Gl = layer();
  Gl.ctx.globalCompositeOperation = 'lighter';
  const box = 15;
  const far = MASK_HALF;
  const mainLanes = [LANE.left, LANE.thru, -LANE.left, -LANE.thru];
  for (const zc of mainLanes)
    for (const d of [-0.85, 0.85])
      for (const sgn of [-1, 1]) {
        line(Gl.ctx, [[sgn * box, zc + d], [sgn * far, zc + d]], 0.7, 0.35);
        line(Gl.ctx, [[sgn * box, zc + d], [sgn * far, zc + d]], 0.4, 0.4);
      }
  for (const xc of [LANE.single, -LANE.single])
    for (const d of [-0.85, 0.85])
      for (const sgn of [-1, 1]) {
        line(Gl.ctx, [[xc + d, sgn * box], [xc + d, sgn * far]], 0.7, 0.35);
        line(Gl.ctx, [[xc + d, sgn * box], [xc + d, sgn * far]], 0.4, 0.4);
      }

  // B: utility cuts (gas, water and drainage trenches patched over the years)
  const B = layer();
  B.ctx.fillStyle = '#fff';
  const rect = (x0: number, z0: number, x1: number, z1: number) => {
    const [a, b] = P(Math.min(x0, x1), Math.min(z0, z1));
    B.ctx.fillRect(a, b, Math.abs(x1 - x0) * s, Math.abs(z1 - z0) * s);
  };
  rect(-34, 2.6, -29.5, 4.4); // EB lanes: a valve-box repair
  rect(21, -6.7, 47, -5.5); // WB: long gas-service trench along the curb
  rect(-1.6, -38, 2.2, -33.5); // Elm north: water service across the road
  rect(-3.8, 24, -0.6, 27); // Elm south: catch-basin connection
  rect(-52, -1.2, -44, 0.9); // Main west: patch across the centerline
  rect(-6.2, 7.6, -2.4, 9.6); // corner: curb-ramp reconstruction strip

  // pack R, G, B into one RGBA texture (row j = world z)
  const out = new Uint8Array(N * N * 4);
  const r = R.ctx.getImageData(0, 0, N, N).data;
  const g = Gl.ctx.getImageData(0, 0, N, N).data;
  const b = B.ctx.getImageData(0, 0, N, N).data;
  for (let i = 0; i < N * N; i++) {
    out[i * 4] = r[i * 4];
    out[i * 4 + 1] = g[i * 4];
    out[i * 4 + 2] = b[i * 4];
    out[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(out, N, N);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
