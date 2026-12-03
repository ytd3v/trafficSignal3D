// The setting: a New England crossroads cut through woods in early fall.
// Rolling terrain; a clearing around the intersection whose edge grades from
// shrubs (burning bush, sumac) to young trees to a full forest of maples, oaks,
// birches and white pines; wind-blown grass; fieldstone walls; and a distant
// tree line that closes off the horizon.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M } from '../materials/materials';
import * as T from '../materials/textures';
import { LAY, LEG_HALF, polePos } from './layout';
import { foliageMaterial, grassBladeMaterial, terrainMaterial } from '../materials/natureShaders';
import { G, bakeGroundMask, lawnSurface, roadSurface, sidewalkSurface } from '../materials/ground';
import { registerPhotoTarget, registerGrassBlades, vegetationAtlases } from '../materials/photo';
import { patchStreetLights } from '../materials/streetLights';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { roadDistance, roadNearest, halfWidth } from './Roads';

const rng = T.rng;
const smooth = (a: number, b: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// cheap smooth 2D noise for terrain
function noise2(x: number, z: number) {
  return (
    Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017 - 0.4) * 0.6 +
    Math.sin(x * 0.047 - z * 0.031 + 2.1) * 0.3 +
    Math.cos(x * 0.009 + z * 0.012) * 0.4
  );
}

/** Distance from (x, z) to the nearest road edge, following the bends (negative = on the road). */
export const roadDist = roadDistance;

/** Ground height outside the paved/sidewalk areas. */
export function terrainHeight(x: number, z: number): number {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  // hidden under the corner sidewalk slabs (Main St runs along x, Elm St along z)
  if (az > LAY.halfW && ax > halfWidth(1, az) && Math.max(ax, az) < LAY.slab - 3) return -0.4;
  const { d, y: ry } = roadNearest(x, z);
  // the ground follows the road's crest/sag near the road, then relaxes toward its own hills
  // under the road, then up to just below sidewalk height behind the curb (the walk covers it)
  let h = ry * (1 - smooth(14, 70, d)) + THREE.MathUtils.lerp(-0.1, 0.13, smooth(0.3, 1.7, d));
  const r = Math.hypot(x, z);
  h += smooth(80, 250, r) * smooth(6, 30, d) * (10 + noise2(x, z) * 9);
  h += smooth(60, 90, r) * smooth(3, 12, d) * noise2(x * 3.1, z * 2.7) * 0.6;
  return h;
}

/** Height of the visible ground: the flat corner lawn slabs (curb height) inside the 75 m square, terrain elsewhere. */
export function groundY(x: number, z: number): number {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  if (az > LEG_HALF[0] + LAY.sidewalk && ax > LEG_HALF[1] + LAY.sidewalk && Math.max(ax, az) < LAY.slab) return LAY.curbH;
  return terrainHeight(x, z);
}

// ─────────────────────────── tree geometry ───────────────────────────

type BarkKind = 'oak' | 'birch' | 'pine';
interface Variant {
  trunk: THREE.BufferGeometry;
  foliage: THREE.BufferGeometry;
  leafTex: THREE.Texture;
  bark: BarkKind;
  core?: THREE.BufferGeometry;
  sway: { base: number; amp: number; transl: number };
}

/** Foliage cards scattered through a crown made of several overlapping lobes (irregular, like a real tree). */
function crownCards(lobes: { c: THREE.Vector3; rx: number; ry: number; n: number }[], size: [number, number], seed: number, crownCenter: THREE.Vector3): THREE.BufferGeometry {
  const r = rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const crownR = Math.max(...lobes.map((l) => l.c.distanceTo(crownCenter) + Math.max(l.rx, l.ry)));
  for (const lobe of lobes)
    for (let i = 0; i < lobe.n; i++) {
      const u = r() * 2 - 1;
      const th = r() * Math.PI * 2;
      const sq = Math.sqrt(1 - u * u);
      const k = 0.5 + Math.pow(r(), 0.5) * 0.5;
      const p = new THREE.Vector3(Math.cos(th) * sq * lobe.rx * k, u * lobe.ry * k, Math.sin(th) * sq * lobe.rx * k).add(lobe.c);
      const sz = size[0] + r() * (size[1] - size[0]);
      const g = new THREE.PlaneGeometry(sz, sz);
      e.set(r() * Math.PI, r() * Math.PI * 2, r() * Math.PI);
      q.setFromEuler(e);
      g.applyQuaternion(q);
      g.translate(p.x, p.y, p.z);
      // normals point away from the crown center: soft, natural foliage shading
      const nrm = p.clone().sub(crownCenter).normalize();
      nrm.y = nrm.y * 0.7 + 0.3;
      nrm.normalize();
      const na = g.attributes.normal as THREE.BufferAttribute;
      for (let v = 0; v < na.count; v++) na.setXYZ(v, nrm.x, nrm.y, nrm.z);
      // ambient occlusion: leaves deep inside the crown and on its underside get less skylight
      const depth = THREE.MathUtils.clamp(p.distanceTo(crownCenter) / (crownR * 0.95), 0, 1);
      const under = THREE.MathUtils.clamp((crownCenter.y - p.y) / (crownR * 0.8), 0, 1);
      const ao = (0.42 + 0.58 * depth * depth) * (1 - 0.3 * under);
      g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(na.count * 3).fill(ao), 3));
      parts.push(g);
    }
  return mergeGeometries(parts)!;
}

function trunkGeo(h: number, r0: number, r1: number, branches: number, seed: number, spread: number, flare = true): THREE.BufferGeometry {
  const r = rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const t = new THREE.CylinderGeometry(r1, r0, h, 9, 4);
  t.translate(0, h / 2, 0);
  parts.push(t);
  if (flare) {
    const f = new THREE.CylinderGeometry(r0, r0 * 1.7, 0.6, 9);
    f.translate(0, 0.3, 0);
    parts.push(f);
  }
  for (let i = 0; i < branches; i++) {
    const len = h * (0.3 + r() * 0.3);
    const b = new THREE.CylinderGeometry(r1 * 0.3, r1 * 0.7, len, 6);
    b.translate(0, len / 2, 0);
    b.rotateZ(0.45 + r() * spread);
    b.rotateY(r() * Math.PI * 2);
    b.translate(0, h * (0.5 + r() * 0.4), 0);
    parts.push(b);
  }
  return mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!;
}

function deciduous(seed: number, palette: [number, number, number][], shape: 'maple' | 'oak' | 'oval', tall = 1): Variant {
  const r = rng(seed * 7);
  const h = 6.2 * tall;
  const cc = new THREE.Vector3(0, h + 2, 0);
  const lobes = [{ c: cc.clone(), rx: 3.2, ry: 2.7, n: 70 }];
  for (let i = 0; i < 4; i++) {
    const a = r() * Math.PI * 2;
    lobes.push({ c: cc.clone().add(new THREE.Vector3(Math.cos(a) * 2.2, (r() - 0.3) * 2.2, Math.sin(a) * 2.2)), rx: 1.8 + r() * 0.8, ry: 1.5 + r() * 0.7, n: 26 });
  }
  return {
    trunk: trunkGeo(h, 0.3, 0.16, 6, seed, 0.6),
    foliage: crownCards(lobes, [1.5, 2.4], seed + 1, cc),
    leafTex: T.leafCard(seed, palette, shape),
    bark: 'oak',
    sway: { base: h * 0.6, amp: 0.011, transl: 0.55 },
  };
}

function birch(seed: number): Variant {
  const cc = new THREE.Vector3(0, 8.2, 0);
  return {
    trunk: trunkGeo(7.6, 0.14, 0.07, 5, seed, 0.4, false),
    foliage: crownCards(
      [
        { c: cc, rx: 2.1, ry: 2.8, n: 60 },
        { c: cc.clone().add(new THREE.Vector3(1, 1, 0.5)), rx: 1.3, ry: 1.5, n: 22 },
      ],
      [1.1, 1.8],
      seed + 1,
      cc,
    ),
    leafTex: T.leafCard(seed, [
      [50, 78, 50],
      [56, 70, 44],
      [72, 45, 36],
    ], 'oval'),
    bark: 'birch',
    sway: { base: 4.5, amp: 0.018, transl: 0.7 },
  };
}

function shrub(seed: number, palette: [number, number, number][], shape: 'maple' | 'oval' | 'oak'): Variant {
  const cc = new THREE.Vector3(0, 0.9, 0);
  return {
    trunk: trunkGeo(0.9, 0.05, 0.03, 4, seed, 0.9, false),
    foliage: crownCards(
      [
        { c: cc, rx: 1.4, ry: 0.85, n: 34 },
        { c: cc.clone().add(new THREE.Vector3(0.7, -0.1, 0.3)), rx: 0.9, ry: 0.7, n: 14 },
      ],
      [0.8, 1.3],
      seed + 1,
      cc,
    ),
    leafTex: T.leafCard(seed, palette, shape),
    bark: 'oak',
    sway: { base: 0.2, amp: 0.05, transl: 0.6 },
  };
}

function pine(seed: number, h = 15): Variant {
  const r = rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  // whorls of boughs, closer together toward the top so the crown narrows to a soft point
  // instead of stacking up like a pagoda
  const tiers = 19;
  const cores: THREE.BufferGeometry[] = [];
  for (let i = 0; i < tiers; i++) {
    const f = Math.pow(i / tiers, 0.8);
    const y = 3.0 + f * (h - 2.8) + (r() - 0.5) * 0.5;
    const rad = ((1 - f) * 3.3 + 0.45) * (0.85 + r() * 0.3);
    // solid dark core gives the conifer its mass; the needle cards give it a ragged edge
    const cone = new THREE.ConeGeometry(rad * 0.72, rad * 1.1, 9, 1, true);
    cone.translate(0, y - rad * 0.25, 0);
    cores.push(cone);
    const n = i > tiers * 0.7 ? 7 : 10;
    for (let j = 0; j < n; j++) {
      const g = new THREE.PlaneGeometry(rad * 1.45, rad * 1.25);
      g.translate(rad * 0.5, -rad * 0.3, 0);
      g.rotateZ(-0.25 - r() * 0.2);
      g.rotateY((j / n) * Math.PI * 2 + r() * 0.5 + i);
      g.translate(0, y, 0);
      const na = g.attributes.normal as THREE.BufferAttribute;
      const ang = (j / n) * Math.PI * 2 + i;
      for (let v = 0; v < na.count; v++) na.setXYZ(v, Math.cos(ang) * 0.6, 0.75, -Math.sin(ang) * 0.6);
      // lower boughs sit in the shade of the ones above; card roots (near the trunk) are darker
      const pa = g.attributes.position as THREE.BufferAttribute;
      const col: number[] = [];
      const tierAO = 0.55 + 0.45 * (i / tiers);
      for (let v = 0; v < pa.count; v++) {
        const out = THREE.MathUtils.clamp(Math.hypot(pa.getX(v), pa.getZ(v)) / (rad * 1.2), 0, 1);
        const ao = tierAO * (0.6 + 0.4 * out);
        col.push(ao, ao, ao);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      parts.push(g);
    }
  }
  return {
    trunk: trunkGeo(h, 0.3, 0.06, 0, seed, 0),
    foliage: mergeGeometries(parts)!,
    leafTex: T.needleCard(seed),
    bark: 'pine',
    core: mergeGeometries(cores)!,
    sway: { base: 3, amp: 0.006, transl: 0.25 },
  };
}

const GREEN: [number, number, number][] = [
  [98, 40, 27],
  [106, 36, 31],
  [90, 44, 34],
];
const LATE_GREEN: [number, number, number][] = [
  [80, 40, 30],
  [62, 50, 36],
  [96, 36, 28],
];
const ORANGE: [number, number, number][] = [
  [30, 88, 48],
  [22, 82, 42],
  [40, 85, 52],
  [70, 45, 36],
];
const RED: [number, number, number][] = [
  [4, 75, 38],
  [356, 68, 33],
  [14, 80, 45],
];
const GOLD: [number, number, number][] = [
  [46, 85, 52],
  [52, 78, 48],
  [66, 55, 40],
];
const OAK: [number, number, number][] = [
  [28, 55, 32],
  [36, 50, 36],
  [80, 30, 30],
];

export interface NatureBuild {
  group: THREE.Group;
  setNight(n: number): void;
}

/** Radius of the clearing edge around the intersection at (x, z): irregular, ~35–53 m. */
function edgeRadius(x: number, z: number) {
  return 44 + noise2(x * 1.9, z * 1.9) * 5 + noise2(x * 0.6 + 50, z * 0.6 - 20) * 4;
}

export function buildNature(): NatureBuild {
  const grp = new THREE.Group();
  grp.name = 'nature';
  const macro = T.macroNoise();

  // ── terrain: grass in the clearing, leaf litter under the trees ──
  const SIZE = 760;
  const SEG = 190;
  const tg = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  tg.rotateX(-Math.PI / 2);
  const pos = tg.attributes.position as THREE.BufferAttribute;
  const uv = tg.attributes.uv as THREE.BufferAttribute;
  const forestAttr = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, terrainHeight(x, z));
    uv.setXY(i, x, z);
    const rr = Math.hypot(x, z);
    const e = edgeRadius(x, z);
    forestAttr[i] = smooth(e - 3, e + 9, rr) * smooth(3, 9, roadDist(x, z));
  }
  tg.setAttribute('forest', new THREE.BufferAttribute(forestAttr, 1));
  tg.computeVertexNormals();
  const terrainMat = M.grass().clone();
  terrainMaterial(terrainMat, T.litter(), macro);
  const terrain = new THREE.Mesh(tg, terrainMat);
  terrain.receiveShadow = true;
  grp.add(terrain);
  // the corner lawn slabs reach into the woods: fade them to leaf litter under the trees
  {
    const N = 256;
    const HALF = 80;
    const data = new Uint8Array(N * N * 4);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = ((i + 0.5) / N) * 2 * HALF - HALF;
        const z = ((j + 0.5) / N) * 2 * HALF - HALF;
        const e = edgeRadius(x, z);
        const v = smooth(e - 2, e + 7, Math.hypot(x, z)) * 255;
        data.set([v, v, v, 255], (j * N + i) * 4);
      }
    const mask = new THREE.DataTexture(data, N, N);
    mask.magFilter = mask.minFilter = THREE.LinearFilter;
    mask.needsUpdate = true;
    lawnSurface(M.grass(), mask, T.litter(), HALF);
  }
  // road and sidewalk surfaces: anti-tiling, wear, patches, panel variation (materials/ground.ts)
  G.uMask.value = bakeGroundMask();
  roadSurface(M.asphalt());
  sidewalkSurface(M.concrete());

  // ── tree and shrub variants ──
  const variants: Variant[] = [
    pine(11), // 0
    pine(12, 19), // 1
    deciduous(21, GREEN, 'maple'), // 2
    deciduous(22, LATE_GREEN, 'oak', 1.15), // 3
    deciduous(31, ORANGE, 'maple'), // 4
    deciduous(41, RED, 'maple'), // 5
    deciduous(51, GOLD, 'maple', 0.9), // 6
    birch(61), // 7
    deciduous(71, OAK, 'oak', 1.1), // 8
    shrub(81, RED, 'oval'), // 9  burning bush
    shrub(82, GREEN, 'oval'), // 10
    shrub(83, ORANGE, 'oak'), // 11 sumac-like
  ];
  const TREE_W = [0.18, 0.12, 0.15, 0.11, 0.13, 0.08, 0.08, 0.07, 0.08];
  const SHRUB = [9, 10, 11];
  const placements: THREE.Matrix4[][] = variants.map(() => []);
  const r = rng(2024);
  const pickTree = (edgeBand: boolean) => {
    // the sunny forest edge has more maples and birches, the interior more pines
    let x = r();
    for (let i = 0; i < TREE_W.length; i++) {
      const w = edgeBand && (i === 0 || i === 1) ? TREE_W[i] * 0.4 : TREE_W[i];
      if ((x -= w) <= 0) return i;
    }
    return 4;
  };
  const place = (vi: number, x: number, z: number, s: number) => {
    placements[vi].push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, terrainHeight(x, z) - 0.08, z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * Math.PI * 2),
        new THREE.Vector3(s, s * (0.88 + r() * 0.26), s),
      ),
    );
  };
  // keep everything off the cabinet pad, poles, and push-button posts
  const keepOut: THREE.Vector2[] = [new THREE.Vector2(12.5, -12.5), new THREE.Vector2(14.4, -11.9)];
  for (let k = 0; k < 4; k++) {
    const p = polePos(k);
    const a = (k * Math.PI) / 2;
    keepOut.push(new THREE.Vector2(p.x * Math.cos(a) + p.z * Math.sin(a), -p.x * Math.sin(a) + p.z * Math.cos(a)));
  }
  const blocked = (x: number, z: number, rad: number) => keepOut.some((k) => Math.hypot(x - k.x, z - k.y) < rad);

  const STEP = 6.5;
  for (let gx = -230; gx <= 230; gx += STEP)
    for (let gz = -230; gz <= 230; gz += STEP) {
      const x = gx + (r() - 0.5) * STEP * 0.95;
      const z = gz + (r() - 0.5) * STEP * 0.95;
      const rad = Math.hypot(x, z);
      if (rad > 235) continue;
      const e = edgeRadius(x, z);
      const d = roadDist(x, z);
      if (rad < e - 1) continue;
      if (d < 4.5 + r() * 2.5) continue;
      if (rad < e + 9) {
        // edge band: younger, smaller trees with gaps
        if (r() < 0.45) continue;
        place(pickTree(true), x, z, 0.5 + r() * 0.4);
      } else {
        if (r() < 0.1) continue; // small clearings
        place(pickTree(false), x, z, 0.8 + r() * 0.55);
      }
    }
  // understory and edge shrubs on a finer grid
  for (let gx = -120; gx <= 120; gx += 3.2)
    for (let gz = -120; gz <= 120; gz += 3.2) {
      const x = gx + (r() - 0.5) * 3;
      const z = gz + (r() - 0.5) * 3;
      const rad = Math.hypot(x, z);
      const e = edgeRadius(x, z);
      if (rad < e - 6 || rad > e + 14) continue;
      if (roadDist(x, z) < 3 + r() * 2 || blocked(x, z, 2)) continue;
      const pr = rad < e ? 0.28 : 0.18;
      if (r() > pr) continue;
      place(SHRUB[Math.floor(r() * SHRUB.length)], x, z, 0.7 + r() * 0.7);
    }

  // the solid core reads as the deep shade inside the boughs
  const coreMat = new THREE.MeshStandardMaterial({ color: 0x13221a, roughness: 1, side: THREE.DoubleSide });
  foliageMaterial(coreMat, { base: 3, amp: 0.006, transl: 0.1 });
  // Each variant is split into chunks: trees near the clearing (inside the sun's shadow
  // frustum) cast shadows; the far forest is cut into four sectors that cast none (they'd fall
  // outside the shadow map anyway), so trees behind the camera are culled as whole chunks.
  const chunkOf = (m: THREE.Matrix4) => {
    const x = m.elements[12];
    const z = m.elements[14];
    if (Math.hypot(x, z) < 72) return 0;
    return 1 + ((Math.floor((Math.atan2(z, x) + Math.PI) / (Math.PI / 2)) % 4) as number);
  };
  variants.forEach((v, i) => {
    if (!placements[i].length) return;
    const b = T.bark(v.bark);
    // white birch bark reflects ~50–60% of sunlight, not paper-white; keep it from clipping in the sun
    const barkMat = new THREE.MeshStandardMaterial({ map: b.map, normalMap: b.normalMap, roughness: 0.95, color: v.bark === 'birch' ? new THREE.Color(0.6, 0.6, 0.6) : new THREE.Color(1, 1, 1) });
    if (v.bark !== 'birch') {
      // photo bark once it loads: about one tile around the trunk, tiles stacked up its height
      v.trunk.computeBoundingBox();
      const h = v.trunk.boundingBox!.max.y;
      if (v.bark === 'pine') registerPhotoTarget('pineBark', barkMat, [1, Math.max(1, Math.round(h / 2))]);
      else registerPhotoTarget('oakBark', barkMat, [2, Math.max(1, Math.round(h / 1.1))]);
    }
    const leafMat = new THREE.MeshStandardMaterial({ map: v.leafTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8, vertexColors: true });
    foliageMaterial(leafMat, v.sway);
    const leafDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: v.leafTex, alphaTest: 0.5 });
    const chunks: THREE.Matrix4[][] = [[], [], [], [], []];
    for (const m of placements[i]) chunks[chunkOf(m)].push(m);
    chunks.forEach((mats, ci) => {
      if (!mats.length) return;
      const near = ci === 0;
      const add = (geo: THREE.BufferGeometry, mat: THREE.Material, depth?: THREE.Material) => {
        const mesh = new THREE.InstancedMesh(geo, mat, mats.length);
        mats.forEach((m, k) => mesh.setMatrixAt(k, m));
        mesh.castShadow = near;
        mesh.receiveShadow = true;
        if (depth) mesh.customDepthMaterial = depth;
        mesh.computeBoundingSphere();
        grp.add(mesh);
      };
      add(v.trunk, barkMat);
      add(v.foliage, leafMat, leafDepth);
      if (v.core) add(v.core, coreMat);
    });
  });

  // ── grass clumps: lawns, the clearing, and road shoulders ──
  const cross = mergeGeometries([new THREE.PlaneGeometry(0.9, 0.42).translate(0, 0.21, 0), new THREE.PlaneGeometry(0.9, 0.42).translate(0, 0.21, 0).rotateY(Math.PI / 2)])!;
  const na = cross.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < na.count; i++) na.setXYZ(i, 0, 1, 0); // light the blades like the ground
  const grassMat = new THREE.MeshStandardMaterial({ map: T.grassCard(), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1 });
  grassBladeMaterial(grassMat);
  registerGrassBlades(grassMat);
  const clumps: THREE.Matrix4[] = [];
  const bwMain = LEG_HALF[0] + LAY.sidewalk; // Main St runs along x: lawn where |z| beyond this
  const bwElm = LEG_HALF[1] + LAY.sidewalk; // Elm St runs along z: lawn where |x| beyond this
  // Tall, seedy grass only where it isn't mown: toward the woods and on the road shoulders.
  // The mown lawn is carried by the photo textures and the lawn shader (ground.ts); 3D tufts
  // there read as little arcs at low angles.
  for (let i = 0; i < 200000 && clumps.length < 16000; i++) {
    const x = (r() - 0.5) * 2 * 78;
    const z = (r() - 0.5) * 2 * 78;
    const ax = Math.abs(x);
    const az = Math.abs(z);
    const rad = Math.hypot(x, z);
    const onLawn = az > bwMain + 0.3 && ax > bwElm + 0.3 && Math.max(ax, az) < LAY.slab - 0.5;
    const onShoulder = !onLawn && Math.max(ax, az) > LAY.slab && roadDist(x, z) > 4.4 && roadDist(x, z) < 10; // behind the sidewalk
    if (!onLawn && !onShoulder) continue;
    if (onLawn && rad < edgeRadius(x, z) - 5) continue; // mown
    if (rad > edgeRadius(x, z) + 6 && r() < 0.8) continue; // thinner in the woods
    if (r() < rad / 140) continue;
    if (blocked(x, z, 1.6)) continue;
    const y = onLawn ? LAY.curbH + 0.012 : terrainHeight(x, z);
    const sx = 0.55 + r() * 0.7;
    const sy = sx * (0.75 + r() * 0.6);
    clumps.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * Math.PI), new THREE.Vector3(sx, sy, sx)));
  }
  const grass = new THREE.InstancedMesh(cross, grassMat, clumps.length);
  clumps.forEach((m, i) => grass.setMatrixAt(i, m));
  grass.receiveShadow = true;
  grass.computeBoundingSphere();
  grp.add(grass);

  // ── New England fieldstone walls along the edge of the clearing ──
  // irregular fieldstones: a lumpy icosphere whose vertices move by a smooth 3D hash, so shared
  // corners move together (no cracks) and each stone has flat, broken faces
  const stoneGeo = (() => {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    const h3 = (x: number, y: number, z: number) => {
      const t = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
      return t - Math.floor(t);
    };
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = 0.72 + h3(Math.round(v.x * 100), Math.round(v.y * 100), Math.round(v.z * 100)) * 0.45;
      v.multiplyScalar(k);
      if (v.y < -0.35) v.y = -0.35 - (v.y + 0.35) * 0.3; // flatter bottoms sit on the stones below
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  })();
  const gr = T.granite();
  const stoneMat = new THREE.MeshStandardMaterial({ map: gr.map, normalMap: gr.normalMap, roughness: 0.95, flatShading: true });
  registerPhotoTarget('rock', stoneMat, [2, 1]);
  const stones: { m: THREE.Matrix4; c: THREE.Color }[] = [];
  const wall = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.floor(len / 0.42);
    for (let i = 0; i < n; i++)
      for (let layer = 0; layer < 3; layer++) {
        if (layer === 2 && r() < 0.35) continue;
        const t = (i + r() * 0.4) / n;
        const x = x0 + (x1 - x0) * t + (r() - 0.5) * 0.35;
        const z = z0 + (z1 - z0) * t + (r() - 0.5) * 0.35;
        if (roadDist(x, z) < 3) continue;
        const s = 0.22 + r() * 0.16 - layer * 0.03;
        const y = Math.max(LAY.curbH, terrainHeight(x, z)) + 0.1 + layer * 0.3 + s * 0.4;
        const lichen = r() < 0.25;
        stones.push({
          m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3)), new THREE.Vector3(s * 1.3, s * 0.8, s)),
          // weathered granite and schist: mid-dark greys with warm/cool casts; some lichen- or moss-covered
          c: lichen
            ? new THREE.Color().setHSL(0.17 + r() * 0.08, 0.14 + r() * 0.1, 0.3 + r() * 0.1)
            : new THREE.Color().setHSL(r() < 0.5 ? 0.08 + r() * 0.04 : 0.55 + r() * 0.06, 0.03 + r() * 0.05, 0.26 + r() * 0.16),
        });
      }
  };
  wall(-50, 28, -12, 28);
  wall(28, 14, 30, 50);
  wall(-28, -12, -30, -48);
  wall(18, -38, 50, -40);
  const stoneMesh = new THREE.InstancedMesh(stoneGeo, stoneMat, stones.length);
  stones.forEach((st, i) => {
    stoneMesh.setMatrixAt(i, st.m);
    stoneMesh.setColorAt(i, st.c);
  });
  stoneMesh.castShadow = stoneMesh.receiveShadow = true;
  stoneMesh.computeBoundingSphere();
  grp.add(stoneMesh);

  // ── distant tree line closing the horizon ──
  const bandTex = T.treeline().clone();
  bandTex.repeat.set(7, 1);
  bandTex.needsUpdate = true;
  const bandMat = new THREE.MeshBasicMaterial({ map: bandTex, alphaTest: 0.5, side: THREE.BackSide, fog: true });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(330, 330, 60, 72, 1, true), bandMat);
  band.position.y = 22;
  grp.add(band);

  natureAssetsReady = Promise.all([addFerns(grp, edgeRadius, blocked), addModels(grp, stoneMesh, stones, edgeRadius, blocked)])
    .then(() => undefined)
    .catch((e) => console.warn('Some nature models did not load; keeping the simple versions.', e));

  return {
    group: grp,
    setNight(n: number) {
      bandMat.color.setScalar(n > 0.5 ? 0.25 : n > 0.1 ? 0.6 : 1);
    },
  };
}

// ───────────── CC0 photo-scanned extras (Poly Haven), added once they load ─────────────

/** Resolves when the ferns and 3D models are in (or failed, leaving the simple versions). */
export let natureAssetsReady: Promise<void> = Promise.resolve();

type EdgeFn = (x: number, z: number) => number;
type BlockFn = (x: number, z: number, r: number) => boolean;
const noRaycast = () => undefined;

/** Ferns along the woods edge and under the first trees: photographed fronds arching out from a crown. */
async function addFerns(grp: THREE.Group, edge: EdgeFn, blocked: BlockFn) {
  const atlas = await vegetationAtlases();
  const img = atlas.fern.img as HTMLImageElement;
  const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  const W = img.naturalWidth || 1024;
  const H = img.naturalHeight || 1024;
  // one fern = 7 fronds around the crown, each tilted outward and arching
  const parts: THREE.BufferGeometry[] = [];
  const r = rng(808);
  for (let i = 0; i < 7; i++) {
    const [bx, by, bw, bh] = atlas.fern.boxes[i % atlas.fern.boxes.length];
    const len = 0.75 + r() * 0.4;
    const g = new THREE.PlaneGeometry((len * bw) / bh, len, 1, 4);
    g.translate(0, len / 2, 0);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const pos = g.attributes.position as THREE.BufferAttribute;
    const along: number[] = [];
    for (let k = 0; k < uv.count; k++) {
      uv.setXY(k, (bx + uv.getX(k) * bw) / W, 1 - (by + (1 - uv.getY(k)) * bh) / H);
      along.push(pos.getY(k) / len);
    }
    g.rotateX(-(0.8 + r() * 0.3)); // fronds spread out from the crown (toward −z)
    for (let k = 0; k < pos.count; k++) {
      const t = along[k]; // the frond arches: its tip droops down and out
      pos.setY(k, pos.getY(k) - t * t * len * 0.38);
      pos.setZ(k, pos.getZ(k) - t * t * len * 0.05);
    }
    g.rotateY((i / 7) * Math.PI * 2 + r() * 0.4);
    const n = g.attributes.normal as THREE.BufferAttribute;
    for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 1, 0);
    parts.push(g);
  }
  const geo = mergeGeometries(parts)!;
  const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 });
  foliageMaterial(mat, { base: 0, amp: 0.03, transl: 0.5 });
  patchStreetLights(mat);
  const mats: THREE.Matrix4[] = [];
  const cols: THREE.Color[] = [];
  for (let i = 0; i < 9000 && mats.length < 650; i++) {
    const x = (r() - 0.5) * 2 * 75;
    const z = (r() - 0.5) * 2 * 75;
    const rad = Math.hypot(x, z);
    const e = edge(x, z);
    if (rad < e - 1 || rad > e + 22) continue;
    if (roadDist(x, z) < 3.5 || blocked(x, z, 2)) continue;
    const s = 0.85 + r() * 0.6;
    mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, groundY(x, z) - 0.03, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28), new THREE.Vector3(s, s * (0.8 + r() * 0.4), s)));
    // early fall: most ferns still green, some turning gold and rusty brown
    const fall = r();
    cols.push(fall < 0.55 ? new THREE.Color(1, 1, 1) : fall < 0.8 ? new THREE.Color(1.45, 1.15, 0.45) : new THREE.Color(1.25, 0.8, 0.45));
  }
  const ferns = new THREE.InstancedMesh(geo, mat, mats.length);
  mats.forEach((m, i) => {
    ferns.setMatrixAt(i, m);
    ferns.setColorAt(i, cols[i]);
  });
  ferns.receiveShadow = true;
  ferns.castShadow = true;
  ferns.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.45 });
  ferns.raycast = noRaycast;
  ferns.computeBoundingSphere();
  grp.add(ferns);
}

/** All meshes of a GLB, with their node transforms baked into the geometry. */
async function loadMeshes(url: string): Promise<THREE.Mesh[]> {
  const gltf = await new GLTFLoader().loadAsync(url);
  gltf.scene.updateMatrixWorld(true);
  const out: THREE.Mesh[] = [];
  gltf.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    const mat = m.material as THREE.MeshStandardMaterial;
    mat.metalness = 0; // the roughness maps were packed into metallicRoughness; nothing here is metal
    mat.side = THREE.FrontSide;
    patchStreetLights(mat);
    out.push(new THREE.Mesh(g, mat));
  });
  return out;
}

/** Recenter a rock so it sits at the origin and fits a radius-1 sphere (the old stones' size). */
function unitRock(g: THREE.BufferGeometry) {
  g.computeBoundingBox();
  const b = g.boundingBox!;
  const c = b.getCenter(new THREE.Vector3());
  const size = b.getSize(new THREE.Vector3());
  g.translate(-c.x, -c.y, -c.z);
  g.scale(2 / Math.max(size.x, size.z), 2 / Math.max(size.x, size.z), 2 / Math.max(size.x, size.z));
  g.computeBoundingSphere();
  return g;
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[], shadow = true) {
  const im = new THREE.InstancedMesh(geo, mat, mats.length);
  mats.forEach((m, i) => im.setMatrixAt(i, m));
  im.castShadow = shadow;
  im.receiveShadow = true;
  im.raycast = noRaycast;
  im.computeBoundingSphere();
  return im;
}

/** Mossy fieldstone walls from photo-scanned rocks; stumps, a fallen log and dead branches in the woods. */
async function addModels(grp: THREE.Group, stoneMesh: THREE.InstancedMesh, stones: { m: THREE.Matrix4 }[], edge: EdgeFn, blocked: BlockFn) {
  const base = './assets/models/';
  const [rocksA, rocksB, stump, log, branches] = await Promise.all(
    ['rock_moss_set_01', 'rock_moss_set_02', 'tree_stump_01', 'dead_tree_trunk', 'dry_branches_medium_01'].map((n) => loadMeshes(`${base}${n}.glb`)),
  );
  const r = rng(4242);

  // stone walls: same layout as before, now with real rocks sitting upright (moss on top)
  const rocks = [...rocksA, ...rocksB].map((m) => ({ geo: unitRock(m.geometry), mat: m.material as THREE.Material }));
  const perRock: THREE.Matrix4[][] = rocks.map(() => []);
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  for (const st of stones) {
    st.m.decompose(p, q, sc);
    q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.35, r() * Math.PI * 2, (r() - 0.5) * 0.35));
    sc.set(sc.x * 1.05, sc.y * 1.25, sc.z * 1.05);
    perRock[Math.floor(r() * rocks.length)].push(new THREE.Matrix4().compose(p, q, sc));
  }
  rocks.forEach((rk, i) => perRock[i].length && grp.add(instanced(rk.geo, rk.mat, perRock[i])));
  stoneMesh.visible = false;

  // the woods floor near the edge: stumps, fallen logs, and scattered dead branches
  const spot = (minIn: number, maxOut: number) => {
    for (let i = 0; i < 400; i++) {
      const x = (r() - 0.5) * 2 * 75;
      const z = (r() - 0.5) * 2 * 75;
      const rad = Math.hypot(x, z);
      const e = edge(x, z);
      if (rad < e + minIn || rad > e + maxOut) continue;
      if (roadDist(x, z) < 5 || blocked(x, z, 3)) continue;
      return new THREE.Vector3(x, groundY(x, z), z);
    }
    return null;
  };
  const place = (n: number, minIn: number, maxOut: number, scale: [number, number], sink: number) => {
    const out: THREE.Matrix4[] = [];
    for (let i = 0; i < n; i++) {
      const at = spot(minIn, maxOut);
      if (!at) continue;
      const s = scale[0] + r() * (scale[1] - scale[0]);
      at.y -= sink * s;
      out.push(new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.12, r() * Math.PI * 2, (r() - 0.5) * 0.12)), new THREE.Vector3(s, s, s)));
    }
    return out;
  };
  const stumps = place(9, 0, 16, [0.8, 1.3], 0.05);
  for (const m of stump) grp.add(instanced(m.geometry, m.material as THREE.Material, stumps));
  const logs = place(7, 1, 18, [1.6, 2.6], 0.02);
  for (const m of log) grp.add(instanced(m.geometry, m.material as THREE.Material, logs));
  const twigs = place(26, -2, 14, [0.9, 1.6], 0.0);
  for (const m of branches) grp.add(instanced(m.geometry, m.material as THREE.Material, twigs, false));
}
