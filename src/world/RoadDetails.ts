// Cast-iron castings set into the pavement (CC0 photo decals from ambientCG):
//   • manhole covers (sewer/drain/utility access), about 0.8 m across including the frame
//   • catch-basin grates in the gutter, just upstream of each crosswalk, where runoff collects
//     before it reaches the pedestrians. Massachusetts uses cast-iron grates in the gutter line.
// They are flat, alpha-cut decals lying on the road surface.
import * as THREE from 'three';
import { patchStreetLights } from '../materials/streetLights';
import { LEG_HALF } from './layout';

const BASE = './assets/textures/';

/** Manholes [x, z]: in lane centers (between the wheel paths) and one in the intersection. */
const MANHOLES: [number, number][] = [
  [-33.5, 5.1],
  [29, -1.65],
  [1.9, 30],
  [-1.9, -27],
  [2.5, -2.2],
  [-58, -3.4],
];

/** Catch basins [x, z, rotation]: against the curb on each approach, ~5 m before the crosswalk. */
const GRATE_INSET = 0.33; // half the grate's depth: its curb-side edge meets the curb face
const GRATES: [number, number, number][] = [
  [-17, LEG_HALF[0] - GRATE_INSET, 0], // Main St EB, south curb
  [17, -(LEG_HALF[0] - GRATE_INSET), Math.PI], // Main St WB, north curb
  [LEG_HALF[1] - GRATE_INSET, 17, Math.PI / 2], // Elm St NB, east curb
  [-(LEG_HALF[1] - GRATE_INSET), -17, -Math.PI / 2], // Elm St SB, west curb
];

export function buildRoadDetails(): { group: THREE.Group; ready: Promise<void> } {
  const group = new THREE.Group();
  group.name = 'roadDetails';
  group.visible = false;
  const loader = new THREE.TextureLoader();
  const load = (f: string, srgb: boolean) =>
    loader.loadAsync(BASE + f).then((t) => {
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    });
  const material = async (dir: string) => {
    const [map, normalMap, roughnessMap, metalnessMap] = await Promise.all([load(`${dir}/diff.webp`, true), load(`${dir}/nor.jpg`, false), load(`${dir}/rough.jpg`, false), load(`${dir}/metal.jpg`, false)]);
    const m = new THREE.MeshStandardMaterial({
      map,
      normalMap,
      roughnessMap,
      metalnessMap,
      metalness: 1,
      roughness: 1,
      alphaTest: 0.5,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    patchStreetLights(m);
    return m;
  };
  const ready = Promise.all([material('manhole_001'), material('grate_002')])
    .then(([manhole, grate]) => {
      const disc = new THREE.PlaneGeometry(0.82, 0.82).rotateX(-Math.PI / 2);
      MANHOLES.forEach(([x, z], i) => {
        const m = new THREE.Mesh(disc, manhole);
        m.position.set(x, 0.006, z);
        m.rotation.y = i * 2.4;
        m.receiveShadow = true;
        group.add(m);
      });
      // the photo is square; the grate and its concrete collar fill ~1.0 m × 0.65 m of it
      const sq = new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2);
      for (const [x, z, rot] of GRATES) {
        const m = new THREE.Mesh(sq, grate);
        m.position.set(x, 0.006, z);
        m.rotation.y = rot;
        m.receiveShadow = true;
        group.add(m);
      }
      group.visible = true;
    })
    .catch((e) => console.warn('Road castings did not load.', e));
  return { group, ready };
}
