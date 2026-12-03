// Shared material library. Materials are created once and reused, which keeps
// draw-call state changes low and lets "lamp on/off" be a cheap material swap.
import * as THREE from 'three';
import * as T from './textures';

const lib = new Map<string, THREE.Material>();
function get<M extends THREE.Material>(key: string, make: () => M): M {
  let m = lib.get(key) as M | undefined;
  if (!m) {
    m = make();
    lib.set(key, m);
  }
  return m;
}

/** Clone a texture with its own repeat (textures share the image, so this is cheap). */
function rep<Tx extends THREE.Texture | undefined>(t: Tx, x: number, y = x): Tx {
  if (!t) return t;
  const c = t.clone();
  c.repeat.set(x, y);
  c.needsUpdate = true;
  return c as Tx;
}

export const M = {
  // ───────── ground ─────────
  asphalt: () =>
    get('asphalt', () => {
      // ground UVs are in world meters; asphalt tile = 4 m
      const s = T.asphalt();
      return new THREE.MeshStandardMaterial({
        map: rep(s.map, 0.25),
        normalMap: rep(s.normalMap, 0.25),
        normalScale: new THREE.Vector2(0.6, 0.6),
        roughnessMap: rep(s.roughnessMap, 0.25),
        roughness: 1,
        metalness: 0,
        color: 0xd8d8d8,
      });
    }),
  concrete: () =>
    get('concrete', () => {
      // concrete tile = 10 ft with joints every 5 ft
      const s = T.concrete();
      return new THREE.MeshStandardMaterial({
        map: rep(s.map, 1 / 3.048),
        normalMap: rep(s.normalMap, 1 / 3.048),
        normalScale: new THREE.Vector2(0.5, 0.5),
        roughness: 0.92,
        metalness: 0,
      });
    }),
  concretePlain: () =>
    get('concretePlain', () => {
      const s = T.concrete();
      return new THREE.MeshStandardMaterial({ map: rep(s.map, 0.15), color: 0xd0ccc4, roughness: 0.95 });
    }),
  granite: () =>
    get('granite', () => {
      const s = T.granite();
      return new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.8 });
    }),
  grass: () =>
    get('grass', () => {
      const s = T.grass();
      return new THREE.MeshStandardMaterial({ map: rep(s.map, 1 / 3), normalMap: rep(s.normalMap, 1 / 3), normalScale: new THREE.Vector2(0.5, 0.5), roughness: 1 });
    }),
  domes: () =>
    get('domes', () => {
      const s = T.truncatedDomes();
      return new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughness: 0.7 });
    }),
  paintWhite: () =>
    get('paintWhite', () =>
      new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.6, alphaMap: T.paintWear(), alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    ),
  paintYellow: () =>
    get('paintYellow', () =>
      new THREE.MeshStandardMaterial({ color: 0xe8b21a, roughness: 0.6, alphaMap: T.paintWear(), alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    ),
  loopSealant: () =>
    get('loopSealant', () =>
      new THREE.MeshStandardMaterial({ color: 0x030303, roughness: 0.22, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    ),
  castIron: () => get('castIron', () => new THREE.MeshStandardMaterial({ color: 0x2b2a28, roughness: 0.55, metalness: 0.6 })),

  // ───────── structures ─────────
  galvanized: () =>
    get('galvanized', () => {
      const s = T.galvanized();
      return new THREE.MeshStandardMaterial({ map: s.map, roughnessMap: s.roughnessMap, metalness: 0.85, roughness: 1, color: 0xd6d8da });
    }),
  /** Dark powder-coated steel used for the signal structures so they stand out. */
  poleFinish: () => get('poleFinish', () => new THREE.MeshStandardMaterial({ color: 0x262b31, roughness: 0.36, metalness: 0.55 })),
  paintedBlack: () => get('paintedBlack', () => new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.45, metalness: 0.3 })),
  housing: () => get('housing', () => new THREE.MeshStandardMaterial({ color: 0x121314, roughness: 0.42, metalness: 0.0 })),
  housingInner: () => get('housingInner', () => new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.9, side: THREE.DoubleSide })),
  backplate: () => get('backplate', () => new THREE.MeshStandardMaterial({ color: 0x0d0e0f, roughness: 0.75 })),
  retroYellow: () => get('retroYellow', () => new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.35, emissive: 0x2a2000 })),
  signFace: (tex: THREE.Texture, key: string) =>
    get('sign' + key, () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, metalness: 0.0, color: 0xe6e6e6 })),
  signBack: () => get('signBack', () => new THREE.MeshStandardMaterial({ color: 0xa9adb1, roughness: 0.5, metalness: 0.7 })),
  rubber: () => get('rubber', () => new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 })),
  plasticBlack: () => get('plasticBlack', () => new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.5 })),
  plasticGray: () => get('plasticGray', () => new THREE.MeshStandardMaterial({ color: 0x6f7377, roughness: 0.55 })),
  plasticBeige: () => get('plasticBeige', () => new THREE.MeshStandardMaterial({ color: 0xcfc8b8, roughness: 0.55 })),
  plasticYellow: () => get('plasticYellow', () => new THREE.MeshStandardMaterial({ color: 0xe0b11c, roughness: 0.45 })),
  glassDark: () =>
    get('glassDark', () => new THREE.MeshStandardMaterial({ color: 0x101418, roughness: 0.08, metalness: 0.2 })),
  luminaireLens: (on: boolean) =>
    get('lumLens' + on, () =>
      new THREE.MeshStandardMaterial({ color: 0xbfc3c8, roughness: 0.3, emissive: on ? 0xfff1d6 : 0x000000, emissiveIntensity: on ? 3 : 0 }),
    ),

  // ───────── cabinet ─────────
  aluminum: () =>
    get('aluminum', () => {
      const s = T.brushedAluminum();
      return new THREE.MeshStandardMaterial({ map: s.map, roughnessMap: s.roughnessMap, metalness: 0.9, roughness: 0.9, color: 0xe6e8ea });
    }),
  aluminumInner: () =>
    get('aluminumInner', () => {
      const s = T.brushedAluminum();
      return new THREE.MeshStandardMaterial({ map: s.map, metalness: 0.75, roughness: 0.5, color: 0xd4d7da, side: THREE.DoubleSide });
    }),
  whitePanel: () => get('whitePanel', () => new THREE.MeshStandardMaterial({ color: 0xf1f1ee, roughness: 0.6, side: THREE.DoubleSide })),
  anodized: () => get('anodized', () => new THREE.MeshStandardMaterial({ color: 0xb9bdc2, roughness: 0.35, metalness: 0.8 })),
  rackRail: () => get('rackRail', () => new THREE.MeshStandardMaterial({ color: 0x9a9ea3, roughness: 0.4, metalness: 0.85 })),
  equipBlack: () => get('equipBlack', () => new THREE.MeshStandardMaterial({ color: 0x232527, roughness: 0.45, metalness: 0.4 })),
  equipGray: () => get('equipGray', () => new THREE.MeshStandardMaterial({ color: 0x8c9096, roughness: 0.4, metalness: 0.6 })),
  equipBlue: () => get('equipBlue', () => new THREE.MeshStandardMaterial({ color: 0x2c4a6e, roughness: 0.45, metalness: 0.3 })),
  equipBeige: () => get('equipBeige', () => new THREE.MeshStandardMaterial({ color: 0xd9d3c3, roughness: 0.55 })),
  pcbGreen: () => get('pcbGreen', () => new THREE.MeshStandardMaterial({ color: 0x1e5b34, roughness: 0.55 })),
  copper: () => get('copper', () => new THREE.MeshStandardMaterial({ color: 0xc77b47, roughness: 0.35, metalness: 1 })),
  brass: () => get('brass', () => new THREE.MeshStandardMaterial({ color: 0xc9a74a, roughness: 0.35, metalness: 1 })),
  steelScrew: () => get('steelScrew', () => new THREE.MeshStandardMaterial({ color: 0xbfc2c5, roughness: 0.3, metalness: 1 })),
  clearCover: () =>
    get('clearCover', () =>
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 0.0, transparent: true, opacity: 0.18, depthWrite: false }),
    ),
  filter: () => get('filter', () => new THREE.MeshStandardMaterial({ color: 0x5d6064, roughness: 1 })),
  lcdOff: () => get('lcdOff', () => new THREE.MeshStandardMaterial({ color: 0x1c2a22, roughness: 0.2 })),
  wire: (color: string) => get('wire' + color, () => new THREE.MeshStandardMaterial({ color, roughness: 0.55 })),
  label: (tex: THREE.Texture, key: string) => get('label' + key, () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })),
  screen: (tex: THREE.Texture, key: string) =>
    get('screen' + key, () =>
      new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.25 }),
    ),

  // ───────── buildings ─────────
  brick: () =>
    get('brick', () => {
      const s = T.brick();
      return new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughness: 0.9 });
    }),
  clapboard: (color: string) =>
    get('clap' + color, () => {
      const s = T.clapboard(color);
      return new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughness: 0.75 });
    }),
  roofDark: () => get('roofDark', () => new THREE.MeshStandardMaterial({ color: 0x33302d, roughness: 0.9 })),
  trim: () => get('trim', () => new THREE.MeshStandardMaterial({ color: 0xf0ede6, roughness: 0.6 })),
  bark: () => get('bark', () => new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.95 })),
  leaves: (v: number) =>
    get('leaves' + v, () => new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.27 + v * 0.04, 0.45, 0.22 + v * 0.06), roughness: 0.9, flatShading: true })),
};

// ───────── signal lamps ─────────

export type LampColor = 'red' | 'yellow' | 'green';
export type LampShape = 'ball' | 'arrowLeft';

const LAMP: Record<LampColor, { on: number; off: number }> = {
  red: { on: 0xff2a10, off: 0x3a0c08 },
  yellow: { on: 0xffa408, off: 0x3a2806 },
  green: { on: 0x10ffb0, off: 0x0b2c22 },
};

/** Lens material. "on" lenses are strongly emissive so the bloom pass picks them up. */
export function lampMaterial(color: LampColor, shape: LampShape, on: boolean): THREE.MeshStandardMaterial {
  return get(`lamp-${color}-${shape}-${on}`, () => {
    const dots = T.ledDots(shape);
    if (on) {
      return new THREE.MeshStandardMaterial({
        color: 0x000000,
        emissive: LAMP[color].on,
        emissiveMap: dots,
        emissiveIntensity: 9 * lampScale,
        roughness: 0.2,
      });
    }
    // An unlit lens is dark and glossy; arrows show a faint pattern.
    return new THREE.MeshStandardMaterial({
      color: shape === 'ball' ? LAMP[color].off : 0x090909,
      emissive: LAMP[color].on,
      emissiveMap: dots,
      emissiveIntensity: 0.025,
      roughness: 0.12,
      metalness: 0.1,
    });
  });
}

/** Tiny indicator LEDs on cabinet equipment. */
export function ledMaterial(color: 'red' | 'yellow' | 'green' | 'amber' | 'blue' | 'white', on: boolean): THREE.MeshStandardMaterial {
  const hex = { red: 0xff2a1a, yellow: 0xffc21a, green: 0x22ff66, amber: 0xff8a10, blue: 0x3a8bff, white: 0xffffff }[color];
  return get(`led-${color}-${on}`, () =>
    on
      ? new THREE.MeshStandardMaterial({ color: 0x000000, emissive: hex, emissiveIntensity: 6, roughness: 0.3 })
      : new THREE.MeshStandardMaterial({ color: new THREE.Color(hex).multiplyScalar(0.12), roughness: 0.3 }),
  );
}

/** Lit signal lenses are dimmed after dark (as real LED modules do) so they keep their color instead of blooming white. */
let lampScale = 1;
export function setLampBrightness(scale: number) {
  lampScale = scale;
  for (const [key, mat] of lib) {
    if (key.startsWith('lamp-') && key.endsWith('-true')) (mat as THREE.MeshStandardMaterial).emissiveIntensity = 9 * scale;
  }
}
