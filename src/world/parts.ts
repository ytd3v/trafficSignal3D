// Small geometry helpers shared by every builder. All units are meters.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M, ledMaterial } from '../materials/materials';
import { labelTexture, LabelOpts } from '../materials/textures';

export const IN = 0.0254; // one inch in meters
export const FT = 0.3048;

let castDefault = true;
let receiveDefault = true;
/** Interior cabinet parts don't need to cast sun shadows; this keeps the shadow pass cheap. */
export function withShadows<T>(cast: boolean, receive: boolean, fn: () => T): T {
  const pc = castDefault;
  const pr = receiveDefault;
  castDefault = cast;
  receiveDefault = receive;
  try {
    return fn();
  } finally {
    castDefault = pc;
    receiveDefault = pr;
  }
}

const geoCache = new Map<string, THREE.BufferGeometry>();
function g<G extends THREE.BufferGeometry>(key: string, make: () => G): G {
  let v = geoCache.get(key) as G | undefined;
  if (!v) {
    v = make();
    geoCache.set(key, v);
  }
  return v;
}

export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[]): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = castDefault;
  m.receiveShadow = receiveDefault;
  return m;
}

export function at<T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T {
  o.position.set(x, y, z);
  return o;
}

export function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const k = `b${w.toFixed(4)}|${h.toFixed(4)}|${d.toFixed(4)}`;
  return at(mesh(g(k, () => new THREE.BoxGeometry(w, h, d)), mat), x, y, z);
}

export function rbox(w: number, h: number, d: number, r: number, mat: THREE.Material, x = 0, y = 0, z = 0, segs = 2): THREE.Mesh {
  const k = `rb${w.toFixed(4)}|${h.toFixed(4)}|${d.toFixed(4)}|${r}|${segs}`;
  return at(mesh(g(k, () => new RoundedBoxGeometry(w, h, d, segs, Math.min(r, w / 2, h / 2, d / 2))), mat), x, y, z);
}

export function cyl(rTop: number, rBot: number, h: number, mat: THREE.Material, segs = 24, x = 0, y = 0, z = 0, open = false): THREE.Mesh {
  const k = `c${rTop}|${rBot}|${h}|${segs}|${open}`;
  return at(mesh(g(k, () => new THREE.CylinderGeometry(rTop, rBot, h, segs, 1, open)), mat), x, y, z);
}

export function sphere(r: number, mat: THREE.Material, segs = 16): THREE.Mesh {
  return mesh(g(`s${r}|${segs}`, () => new THREE.SphereGeometry(r, segs, Math.max(6, segs / 2))), mat);
}

export function plane(w: number, h: number, mat: THREE.Material): THREE.Mesh {
  const m = mesh(g(`p${w}|${h}`, () => new THREE.PlaneGeometry(w, h)), mat);
  m.castShadow = false;
  return m;
}

export function disk(r: number, mat: THREE.Material, segs = 32): THREE.Mesh {
  const m = mesh(g(`d${r}|${segs}`, () => new THREE.CircleGeometry(r, segs)), mat);
  m.castShadow = false;
  return m;
}

/** A flat label plate (front faces +Z). */
export function label(lines: string[], w: number, h: number, o: LabelOpts = {}): THREE.Mesh {
  const px = 512;
  const tex = labelTexture(lines, { w: px, h: Math.max(32, Math.round((px * h) / w)), ...o });
  const key = lines.join('|') + JSON.stringify(o) + w + h;
  const m = plane(w, h, M.label(tex, key));
  m.receiveShadow = false;
  return m;
}

/** Indicator LED. Returns the mesh so callers can swap its material at runtime. */
export function led(color: Parameters<typeof ledMaterial>[0], r = 0.0025, on = false): THREE.Mesh {
  const m = mesh(g(`led${r}`, () => new THREE.SphereGeometry(r, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)), ledMaterial(color, on));
  m.rotation.x = Math.PI / 2; // dome faces +Z
  m.castShadow = false;
  m.userData.ledColor = color;
  return m;
}

export function setLed(m: THREE.Mesh, on: boolean) {
  if (m.userData.ledOn === on) return;
  m.userData.ledOn = on;
  m.material = ledMaterial(m.userData.ledColor, on);
}

/** Toggle switch: small bezel with a lever. Front faces +Z. */
export function toggle(up = true, guard = false): THREE.Group {
  const grp = new THREE.Group();
  grp.add(cyl(0.007, 0.007, 0.006, M.steelScrew(), 16, 0, 0, 0.003).rotateX(Math.PI / 2));
  const lever = cyl(0.0018, 0.0025, 0.02, M.steelScrew(), 8);
  lever.position.set(0, up ? 0.007 : -0.007, 0.012);
  lever.rotation.x = up ? Math.PI / 2 - 0.5 : Math.PI / 2 + 0.5;
  grp.add(lever);
  if (guard) {
    const gm = M.equipGray();
    grp.add(box(0.003, 0.03, 0.02, gm, -0.011, 0, 0.01));
    grp.add(box(0.003, 0.03, 0.02, gm, 0.011, 0, 0.01));
  }
  return grp;
}

/** Circuit breaker (DIN/QO style), front faces +Z. */
export function breaker(rating: string, poles = 1): THREE.Group {
  const grp = new THREE.Group();
  const w = 0.019 * poles;
  grp.add(rbox(w, 0.085, 0.07, 0.003, M.plasticBlack(), 0, 0, 0.035));
  grp.add(box(0.01 * poles, 0.022, 0.012, M.plasticBlack(), 0, 0.004, 0.074));
  const l = label([rating], w * 0.9, 0.012, { bg: '#111', fg: '#fff' });
  l.position.set(0, -0.026, 0.0705);
  grp.add(l);
  return grp;
}

/** Barrier-type screw terminal strip along X; front faces +Z. Uses instancing for the screws. */
export function terminalStrip(n: number, pitch: number, color = 0x2a2b2e): THREE.Group {
  const grp = new THREE.Group();
  const len = n * pitch + 0.01;
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
  grp.add(box(len, 0.03, 0.016, bodyMat, 0, 0, 0.008));
  // barriers
  const bar = new THREE.InstancedMesh(new THREE.BoxGeometry(0.0015, 0.032, 0.02), bodyMat, n + 1);
  const screws = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.003, 10), M.steelScrew(), n * 2);
  const mtx = new THREE.Matrix4();
  const rot = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  for (let i = 0; i <= n; i++) {
    mtx.makeTranslation(-len / 2 + 0.005 + i * pitch, 0, 0.01);
    bar.setMatrixAt(i, mtx);
  }
  for (let i = 0; i < n; i++) {
    for (let r = 0; r < 2; r++) {
      mtx.makeTranslation(-len / 2 + 0.005 + (i + 0.5) * pitch, r ? -0.007 : 0.007, 0.0175).multiply(rot);
      screws.setMatrixAt(i * 2 + r, mtx);
    }
  }
  bar.castShadow = screws.castShadow = false;
  grp.add(bar, screws);
  return grp;
}

/** A smooth cable/harness through points. */
export function cable(points: THREE.Vector3[], radius: number, color: string): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, Math.max(8, points.length * 8), radius, 8, false);
  const m = mesh(geo, M.wire(color));
  m.castShadow = false;
  return m;
}

/** Hex nut / bolt head. */
export function nut(r: number, h: number, mat = M.galvanized()): THREE.Mesh {
  return cyl(r, r, h, mat, 6);
}

/** Transparent, raycastable proxy for picking thin or flat things (loops, decals). */
export function pickProxy(w: number, h: number, d: number): THREE.Mesh {
  const m = new THREE.Mesh(
    g(`pp${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d)),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
  );
  m.userData.proxy = true;
  return m;
}

/** Mark a group as a selectable component. */
export function tag<T extends THREE.Object3D>(o: T, id: string): T {
  o.userData.componentId = id;
  return o;
}

/** Simple shape extruded downward (for flat plates with thickness). */
export function extrudeShape(shape: THREE.Shape, depth: number, mat: THREE.Material, bevel = 0): THREE.Mesh {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 24,
  });
  return mesh(geo, mat);
}

/**
 * Bake every plain mesh under `root` into one mesh per material (and shadow flags), in root's
 * local space. For scenery that is never clicked or animated: hundreds of draw calls become a
 * handful. Meshes in `keep` (and instanced / multi-material ones) stay separate, unchanged.
 */
export function mergeStatic(root: THREE.Object3D, keep: Set<THREE.Object3D> = new Set()): THREE.Group {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const buckets = new Map<string, { mat: THREE.Material; cast: boolean; recv: boolean; geos: THREE.BufferGeometry[] }>();
  const kept: THREE.Mesh[] = [];
  const rel = new THREE.Matrix4();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (keep.has(m) || (m as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material)) {
      kept.push(m);
      return;
    }
    const geo = m.geometry.clone();
    for (const name of Object.keys(geo.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') geo.deleteAttribute(name);
    geo.morphAttributes = {};
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const n = geo.attributes.position.count;
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    if (!geo.index) geo.setIndex(Array.from({ length: n }, (_, i) => i));
    geo.clearGroups();
    geo.applyMatrix4(rel.multiplyMatrices(inv, m.matrixWorld));
    const mat = m.material as THREE.Material;
    const key = `${mat.uuid}|${m.castShadow}|${m.receiveShadow}`;
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { mat, cast: m.castShadow, recv: m.receiveShadow, geos: [] }));
    b.geos.push(geo);
  });
  const out = new THREE.Group();
  out.name = root.name;
  out.position.copy(root.position);
  out.quaternion.copy(root.quaternion);
  out.scale.copy(root.scale);
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos);
    if (!merged) continue;
    const mm = new THREE.Mesh(merged, b.mat);
    mm.castShadow = b.cast;
    mm.receiveShadow = b.recv;
    out.add(mm);
  }
  for (const m of kept) {
    rel.multiplyMatrices(inv, m.matrixWorld);
    rel.decompose(m.position, m.quaternion, m.scale);
    out.add(m);
  }
  return out;
}
