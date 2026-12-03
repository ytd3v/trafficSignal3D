// Photo-scanned CC0 textures (Poly Haven and ambientCG; see public/assets/CREDITS.md).
//
// The scene is built with procedural textures first, so it appears immediately and still
// works if these files are missing. When the photos arrive, each one replaces the pixels
// of its procedural counterpart *in place*: every material that uses that texture (each
// with its own repeat) switches over at once. Repeats are rescaled so one photo tile
// covers its real-world size.
import * as THREE from 'three';
import * as T from './textures';
import { M } from './materials';
import { G } from './ground';

const BASE = './assets/textures/';

/** Real-world size (m) that one tile of each photo set covers. */
const SETS: Record<string, { dir: string; size: number; diff?: string }> = {
  asphalt: { dir: 'road_013a', size: 4.0, diff: 'diff.webp' },
  concrete: { dir: 'brushed_concrete_03', size: 2.0 },
  grass: { dir: 'grass_004', size: 1.6 },
  forest: { dir: 'forest_floor', size: 2.14 },
  pineBark: { dir: 'pine_bark', size: 2.0 },
  oakBark: { dir: 'bark_brown_02', size: 1.0 },
  rock: { dir: 'lichen_rock', size: 2.0 },
};

/** Extra layers for the ground shaders (materials/ground.ts). */
const LAYERS = {
  aged: 'asphalt_026c/diff.jpg',
  stain: 'concrete_047a/diff.jpg',
  grassB: 'grass_007/diff.webp',
  leafRed: 'leaves_scattered/red.webp',
  leafBrown: 'leaves_scattered/brown.webp',
} as const;

/** Extra sets used only for some maps (no roughness for the polished granite photo; no color for the pole paint). */
const EXTRA = {
  granite: { dir: 'granite_002a', maps: ['diff', 'nor'] },
  aluminum: { dir: 'metal_009', maps: ['diff', 'nor', 'rough'] },
  paint: { dir: 'painted_metal_004', maps: ['nor', 'rough'] },
} as const;

const VEG = './assets/vegetation/';
interface AtlasIndex {
  [name: string]: { w: number; h: number; boxes: [number, number, number, number][] };
}
async function loadVegetation(): Promise<{ round: T.Atlas; long: T.Atlas; fir: T.Atlas; grass: T.Atlas; fern: T.Atlas }> {
  const index = (await (await fetch(VEG + 'atlas.json')).json()) as AtlasIndex;
  const get = async (file: string, key: string): Promise<T.Atlas> => ({ img: await loadImg(VEG + file), boxes: index[key].boxes });
  const [round, long, fir, grass, fern] = await Promise.all([
    get('leaves_round.webp', 'leaves_round'),
    get('leaves_long.webp', 'leaves_long'),
    get('fir_twigs.webp', 'fir_twigs'),
    get('grass_clumps.webp', 'grass_clumps'),
    get('fern_fronds.webp', 'fern_fronds'),
  ]);
  return { round, long, fir, grass, fern };
}
let vegetation: ReturnType<typeof loadVegetation> | null = null;
/** The photo vegetation atlases (fetched once; Nature uses the fern fronds directly). */
export function vegetationAtlases() {
  return (vegetation ??= loadVegetation());
}
type SetName = 'asphalt' | 'concrete' | 'grass' | 'forest' | 'pineBark' | 'oakBark' | 'rock';

interface Photo {
  diff: HTMLImageElement;
  nor: HTMLImageElement;
  rough: HTMLImageElement;
}

const imgLoader = new THREE.ImageLoader();
const loadImg = (url: string) => new Promise<HTMLImageElement>((res, rej) => imgLoader.load(url, res, undefined, rej));
async function loadSet(name: SetName): Promise<Photo> {
  const { dir: d, diff: df } = SETS[name];
  const [diff, nor, rough] = await Promise.all([df ?? 'diff.jpg', 'nor.jpg', 'rough.jpg'].map((m) => loadImg(`${BASE}${d}/${m}`)));
  return { diff, nor, rough };
}

// ───────────── materials that get photo textures directly (bark, fieldstone) ─────────────

interface Target {
  mat: THREE.MeshStandardMaterial;
  repeat: [number, number];
}
const targets = new Map<SetName, Target[]>();
/** Builders call this for materials whose photo textures are assigned directly. */
export function registerPhotoTarget(name: 'pineBark' | 'oakBark' | 'rock', mat: THREE.MeshStandardMaterial, repeat: [number, number]) {
  if (!targets.has(name)) targets.set(name, []);
  targets.get(name)!.push({ mat, repeat });
}

let bladeMat: THREE.MeshStandardMaterial | null = null;
/** The 3D grass tufts: their color is matched to the photographed lawn once it loads. */
export function registerGrassBlades(mat: THREE.MeshStandardMaterial) {
  bladeMat = mat;
}

/** Average linear color of an image (alpha-weighted, so card cut-outs don't count). */
function averageColor(img: CanvasImageSource & { width: number; height: number }): THREE.Color {
  const { c, ctx } = toCanvas(img as HTMLCanvasElement, 64, Math.max(1, Math.round((64 * img.height) / img.width)));
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const col = new THREE.Color();
  const acc = new THREE.Color(0, 0, 0);
  let wsum = 0;
  for (let i = 0; i < d.length; i += 4) {
    const w = d[i + 3] / 255;
    if (w < 0.5) continue;
    col.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace);
    acc.r += col.r * w;
    acc.g += col.g * w;
    acc.b += col.b * w;
    wsum += w;
  }
  return acc.multiplyScalar(1 / Math.max(wsum, 1e-6));
}

let aniso = 8;
function tex(img: TexImageSource, srgb: boolean, repeat: [number, number]): THREE.Texture {
  const t = new THREE.Texture(img as HTMLImageElement);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

// ───────────── in-place swaps for the shared ground textures ─────────────

/** Every texture in the scene (material slots and shader uniforms) that shares `src`. */
function sharing(root: THREE.Object3D, src: THREE.Texture['source']): Set<THREE.Texture> {
  const out = new Set<THREE.Texture>();
  const look = (v: unknown) => {
    if (v && (v as THREE.Texture).isTexture && (v as THREE.Texture).source === src) out.add(v as THREE.Texture);
  };
  root.traverse((o) => {
    const mm = (o as THREE.Mesh).material;
    if (!mm) return;
    for (const m of Array.isArray(mm) ? mm : [mm]) {
      for (const v of Object.values(m)) look(v);
      const u = (m.userData as { photoUniforms?: Record<string, { value: unknown }> }).photoUniforms;
      if (u) for (const k in u) look(u[k].value);
    }
  });
  return out;
}

/** Put new pixels into a procedural texture and all its clones; scale their repeats by `ratio`. */
function swap(root: THREE.Object3D, original: THREE.Texture | undefined, data: TexImageSource, ratio: number) {
  if (!original) return;
  const all = sharing(root, original.source);
  all.add(original);
  original.source.data = data;
  for (const t of all) {
    t.repeat.multiplyScalar(ratio);
    t.anisotropy = Math.min(aniso, 8);
    t.needsUpdate = true;
  }
}

/** Pixel helpers for small adjustments (tint, joints) before upload. */
function toCanvas(img: HTMLImageElement | HTMLCanvasElement, w = img.width, h = img.height) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  return { c, ctx };
}
/** Desaturate toward gray and scale brightness, in sRGB. */
function grade(img: HTMLImageElement, sat: number, gain: number, tint: [number, number, number] = [1, 1, 1]) {
  const { c, ctx } = toCanvas(img);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  const p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const l = p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114;
    for (let k = 0; k < 3; k++) p[i + k] = Math.min(255, (l + (p[i + k] - l) * sat) * gain * tint[k]);
  }
  ctx.putImageData(d, 0, 0);
  return c;
}

let started: Promise<void> | null = null;
/** Load every photo set and swap it in. Resolves when done (or immediately rejects if files are missing). */
export function applyPhotoTextures(root: THREE.Object3D, renderer: THREE.WebGLRenderer): Promise<void> {
  if (started) return started;
  aniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  started = (async () => {
    const names = Object.keys(SETS) as SetName[];
    const extraNames = Object.keys(EXTRA) as (keyof typeof EXTRA)[];
    const layerNames = Object.keys(LAYERS) as (keyof typeof LAYERS)[];
    const [photos, extra, veg, layers] = await Promise.all([
      Promise.all(names.map(async (n) => [n, await loadSet(n)] as const)).then((e) => Object.fromEntries(e) as Record<SetName, Photo>),
      Promise.all(
        extraNames.map(async (n) => {
          const imgs = await Promise.all(EXTRA[n].maps.map((m) => loadImg(`${BASE}${EXTRA[n].dir}/${m}.jpg`)));
          return [n, Object.fromEntries(EXTRA[n].maps.map((m, i) => [m, imgs[i]]))] as const;
        }),
      ).then((e) => Object.fromEntries(e) as Record<keyof typeof EXTRA, Partial<Photo>>),
      vegetationAtlases(),
      Promise.all(layerNames.map((n) => loadImg(BASE + LAYERS[n]))).then((imgs) => Object.fromEntries(layerNames.map((n, i) => [n, imgs[i]])) as Record<keyof typeof LAYERS, HTMLImageElement>),
    ]);

    // every leaf, needle and grass card, redrawn from photographed leaves, twigs and grass
    T.redrawVegetation(veg);

    // road: a photoscanned weathered road surface; ground.ts adds older cracked sections,
    // wheel paths, utility patches and gutter grit on top
    const a = T.asphalt();
    const ra = 4 / SETS.asphalt.size; // procedural tile was 4 m
    const road = grade(photos.asphalt.diff, 0.75, 1.12);
    swap(root, a.map, road, ra);
    swap(root, a.normalMap, photos.asphalt.nor, ra);
    swap(root, a.roughnessMap, photos.asphalt.rough, ra);

    // sidewalks: broom-finished concrete, cooler and lighter than the photo's warm cast
    // (the 5 ft saw-cut joints are drawn by the sidewalk shader, so they stay put)
    const c = T.concrete();
    const rc = 3.048 / SETS.concrete.size; // procedural tile was one 10 ft panel pair
    swap(root, c.map, grade(photos.concrete.diff, 0.35, 1.2, [0.99, 1.0, 1.02]), rc);
    swap(root, c.normalMap, photos.concrete.nor, rc);

    // lawns and the clearing
    const g = T.grass();
    const rg = 3 / SETS.grass.size; // procedural tile was 3 m
    const lawn = grade(photos.grass.diff, 0.95, 1.0);
    swap(root, g.map, lawn, rg);
    swap(root, g.normalMap, photos.grass.nor, rg);
    // tint the 3D tufts so, on average, they're the lawn's color (a touch lighter: blade tips catch light)
    if (bladeMat?.map?.image) {
      const want = averageColor(lawn);
      const have = averageColor(bladeMat.map.image as HTMLCanvasElement);
      bladeMat.color.setRGB((want.r / have.r) * 1.06, (want.g / have.g) * 1.06, (want.b / have.b) * 1.06);
    }

    // forest floor (leaf litter) under the trees; tile size is a terrain-shader uniform
    const lit = T.litter();
    swap(root, lit, photos.forest.diff, 1);
    root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      const u = m && (m.userData as { photoUniforms?: Record<string, { value: number }> }).photoUniforms;
      if (u?.uLitterTile) u.uLitterTile.value = SETS.forest.size;
    });

    // ground shader layers: older asphalt, concrete stains, a second turf, fallen leaves
    const lay = (img: HTMLImageElement | HTMLCanvasElement, srgb = true) => {
      const t = tex(img, srgb, [1, 1]);
      t.anisotropy = 4; // overlay layers: detail at grazing angles matters less than speed
      return t;
    };
    const roadAvg = averageColor(road);
    const aged = averageColor(layers.aged);
    G.uAged.value = lay(layers.aged);
    G.uAgedGain.value.setRGB(...([roadAvg.r / aged.r, roadAvg.g / aged.g, roadAvg.b / aged.b].map((v) => THREE.MathUtils.lerp(1, v, 0.6)) as [number, number, number]));
    G.uStain.value = lay(layers.stain);
    const st = averageColor(layers.stain);
    G.uStainAvg.value = Math.max(0.02, st.r * 0.299 + st.g * 0.587 + st.b * 0.114); // linear, like the shader's
    G.uGrassB.value = lay(layers.grassB);
    const ga = averageColor(lawn);
    const gb = averageColor(layers.grassB);
    G.uGrassBGain.value.setRGB(...([ga.r / gb.r, ga.g / gb.g, ga.b / gb.b].map((v) => THREE.MathUtils.lerp(1, v, 0.35)) as [number, number, number]));
    G.uLeafA.value = lay(layers.leafRed);
    G.uLeafB.value = lay(layers.leafBrown);
    G.uPhoto.value = 1;

    // granite curbs: the photo was shot polished, so keep the sawn-finish roughness of the material
    const gr = T.granite();
    swap(root, gr.map, grade(extra.granite.diff!, 0.55, 0.86), 1);
    swap(root, gr.normalMap, extra.granite.nor!, 1);

    // cabinet: mill-finish (brushed) aluminum
    const al = T.brushedAluminum();
    swap(root, al.map, grade(extra.aluminum.diff!, 0.2, 1.35), 1);
    swap(root, al.roughnessMap, extra.aluminum.rough!, 1);
    for (const m of [M.aluminum(), M.aluminumInner()]) {
      m.normalMap = tex(extra.aluminum.nor!, false, [1, 1]);
      m.normalScale.set(0.5, 0.5);
      // weathered mill-finish aluminum is a dull, partly diffuse silver, not a mirror
      m.metalness = 0.5;
      m.needsUpdate = true;
    }

    // signal poles and mast arms: powder coat with fine scratches and slightly uneven sheen
    const pole = M.poleFinish();
    pole.normalMap = tex(extra.paint.nor!, false, [1, 5]);
    pole.normalScale.set(0.3, 0.3);
    pole.roughnessMap = tex(extra.paint.rough!, false, [1, 5]);
    pole.roughness = 1;
    pole.needsUpdate = true;

    // bark and fieldstone: assigned directly
    for (const [name, list] of targets) {
      const p = photos[name];
      for (const { mat, repeat } of list) {
        mat.map = tex(p.diff, true, repeat);
        mat.normalMap = tex(p.nor, false, repeat);
        mat.roughnessMap = tex(p.rough, false, repeat);
        mat.roughness = 1;
        mat.color.setScalar(name === 'rock' ? 1.6 : 1.15);
        mat.needsUpdate = true;
        if (name === 'rock') {
          // the stones' per-instance colors were dark grays for the plain material; keep each
          // stone's hue but bring it near white so the photo supplies the brightness
          root.traverse((o) => {
            const im = o as THREE.InstancedMesh;
            if (!im.isInstancedMesh || im.material !== mat || !im.instanceColor) return;
            const c = new THREE.Color();
            for (let i = 0; i < im.count; i++) {
              im.getColorAt(i, c);
              const l = Math.max(1e-3, c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722);
              c.multiplyScalar(1 / l).lerp(new THREE.Color(1, 1, 1), 0.6).multiplyScalar(0.8 + ((i * 0.618) % 1) * 0.4);
              im.setColorAt(i, c);
            }
            im.instanceColor.needsUpdate = true;
          });
        }
      }
    }
  })();
  return started;
}
