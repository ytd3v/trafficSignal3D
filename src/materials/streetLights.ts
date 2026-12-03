// Street lighting without 30+ real lights. Every MeshStandardMaterial gets a
// small shader addition that sums the illuminance from each street light:
//   • inverse-square falloff from the luminaire
//   • a cobra-head (roughly IES Type III) distribution: a wide "batwing" that
//     throws light along the road, full cutoff near horizontal, and less light
//     behind the pole than across the road
//   • Lambert shading on the receiving surface (works on roads, sidewalks,
//     grass, trees, cars, poles)
// No shadows from these lights, which is the main trade-off for the speed.
import * as THREE from 'three';

export const SL_MAX = 40;

const uniforms = {
  slPos: { value: Array.from({ length: SL_MAX }, () => new THREE.Vector3()) },
  slFwd: { value: Array.from({ length: SL_MAX }, () => new THREE.Vector3()) },
  slDown: { value: new THREE.Vector3(0, -1, 0) },
  slCount: { value: 0 },
  slStrength: { value: 0 },
  slColor: { value: new THREE.Color(1.0, 0.9, 0.76) }, // ~4000 K LED
};

const lights: { p: THREE.Vector3; f: THREE.Vector3 }[] = [];

/** Register a luminaire at world position p whose light is thrown toward horizontal direction f. */
export function addStreetLight(p: THREE.Vector3, f: THREE.Vector3) {
  if (lights.length >= SL_MAX) return;
  lights.push({ p: p.clone(), f: new THREE.Vector3(f.x, 0, f.z).normalize() });
  uniforms.slCount.value = lights.length;
}

const m3 = new THREE.Matrix3();
/** Move the lights into view space for this frame. `strength` 0 = off (daytime). */
export function updateStreetLights(camera: THREE.Camera, strength: number) {
  uniforms.slStrength.value = strength;
  if (strength <= 0) return;
  const view = camera.matrixWorldInverse;
  m3.setFromMatrix4(view);
  lights.forEach((l, i) => {
    uniforms.slPos.value[i].copy(l.p).applyMatrix4(view);
    uniforms.slFwd.value[i].copy(l.f).applyMatrix3(m3).normalize();
  });
  uniforms.slDown.value.set(0, -1, 0).applyMatrix3(m3).normalize();
}

const CHUNK = /* glsl */ `
#include <lights_fragment_end>
if (slStrength > 0.0) {
  vec3 slFrag = -vViewPosition;
  vec3 slAcc = vec3(0.0);
  for (int i = 0; i < ${SL_MAX}; i++) {
    if (i >= slCount) break;
    vec3 L = slPos[i] - slFrag;
    float d2 = dot(L, L);
    vec3 l = L * inversesqrt(d2);
    float ndl = max(dot(normal, l), 0.0);
    float cosA = dot(-l, slDown); // 1 straight below the luminaire
    if (cosA <= 0.1 || ndl <= 0.0) continue;
    float bat = mix(0.55, 1.0, smoothstep(0.95, 0.45, cosA)) * smoothstep(0.1, 0.35, cosA);
    vec3 h = -l - slDown * cosA;
    float side = dot(normalize(h + vec3(1e-4)), slFwd[i]);
    float lateral = mix(0.3, 1.0, smoothstep(-0.6, 0.25, side));
    slAcc += ndl * bat * lateral / (d2 + 0.6);
  }
  reflectedLight.directDiffuse += slAcc * slColor * slStrength * BRDF_Lambert(material.diffuseColor);
}
`;

const patched = new WeakSet<THREE.Material>();
export function patchStreetLights(mat: THREE.Material) {
  if (patched.has(mat) || !(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
  patched.add(mat);
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.call(mat, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform vec3 slPos[${SL_MAX}];\nuniform vec3 slFwd[${SL_MAX}];\nuniform vec3 slDown;\nuniform int slCount;\nuniform float slStrength;\nuniform vec3 slColor;`,
      )
      .replace('#include <lights_fragment_end>', CHUNK);
  };
  const key = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (key ? key() : '') + '|sl';
  mat.needsUpdate = true;
}

/** Patch every standard material under a root (call again for objects added later). */
export function patchTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    (Array.isArray(m) ? m : [m]).forEach(patchStreetLights);
  });
}
