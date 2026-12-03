// The four road legs beyond the intersection. Each has its own character:
//   k=0  Main St west  – 4-lane arterial, long gentle bend
//   k=1  Elm St south  – 2-lane road, tighter bend
//   k=2  Main St east  – 4-lane arterial, very gentle bend, goes over a crest
//   k=3  Elm St north  – 2-lane road, dips through a sag curve
// Approach k is built in a canonical frame (traffic arriving from −x, inbound
// lanes at +z) and rotated k·90° into place, like the rest of the scene.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M } from '../materials/materials';
import { LAY, LEG_HALF } from './layout';

export interface LegConfig {
  name: string;
  lanes: 2 | 4;
  straight: number; // straight length before the bend starts
  radius: number;
  maxTurn: number; // radians
  bend: 1 | -1;
  profile: 'flat' | 'crest' | 'sag';
}

export const LEGS: LegConfig[] = [
  { name: 'Main St (west)', lanes: 4, straight: 82, radius: 190, maxTurn: 0.75, bend: 1, profile: 'flat' },
  { name: 'Elm St (south)', lanes: 2, straight: 78, radius: 95, maxTurn: 1.15, bend: -1, profile: 'flat' },
  { name: 'Main St (east)', lanes: 4, straight: 95, radius: 260, maxTurn: 0.55, bend: -1, profile: 'crest' },
  { name: 'Elm St (north)', lanes: 2, straight: 86, radius: 140, maxTurn: 0.95, bend: 1, profile: 'sag' },
];

export const ROAD = { length: 330, step: 2 };

/** Curb-to-centerline half width of leg k (constant along each leg). */
export function halfWidth(k: number, _s = 0): number {
  return LEG_HALF[k];
}

const smooth = (a: number, b: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Road elevation (m) of leg k at distance s: crest and sag vertical curves. */
export function elevation(k: number, s: number): number {
  const p = LEGS[k].profile;
  if (p === 'crest') return 5.5 * Math.sin(Math.PI * THREE.MathUtils.clamp((s - 100) / 170, 0, 1)) * smooth(100, 130, s);
  if (p === 'sag') return -3.2 * Math.sin(Math.PI * THREE.MathUtils.clamp((s - 92) / 150, 0, 1)) * smooth(92, 120, s);
  return 0;
}

export interface Frame {
  p: THREE.Vector2; // world x, z
  y: number; // road elevation
  t: THREE.Vector2; // unit tangent pointing away from the intersection
  n: THREE.Vector2; // unit normal toward the inbound lanes
  s: number;
}

function toWorld(k: number, x: number, z: number): THREE.Vector2 {
  const a = (k * Math.PI) / 2;
  return new THREE.Vector2(x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a));
}

const cache: Frame[][] = [];
/** Centerline frames for leg k, sampled every ROAD.step meters from the intersection center. */
export function frames(k: number): Frame[] {
  if (cache[k]) return cache[k];
  const L = LEGS[k];
  const out: Frame[] = [];
  let x = 0;
  let z = 0;
  for (let s = 0; s <= ROAD.length; s += ROAD.step) {
    const phi = L.bend * Math.min(Math.max(0, s - L.straight) / L.radius, L.maxTurn);
    const dx = -Math.cos(phi);
    const dz = Math.sin(phi);
    out.push({ p: toWorld(k, x, z), y: elevation(k, s), t: toWorld(k, dx, dz).normalize(), n: toWorld(k, dz, -dx).normalize(), s });
    x += dx * ROAD.step;
    z += dz * ROAD.step;
  }
  cache[k] = out;
  return out;
}

export function frameAt(k: number, s: number): Frame {
  const f = frames(k);
  const u = THREE.MathUtils.clamp(s / ROAD.step, 0, f.length - 1);
  const i = Math.min(Math.floor(u), f.length - 2);
  const t = u - i;
  const a = f[i];
  const b = f[i + 1];
  return {
    p: a.p.clone().lerp(b.p, t),
    y: THREE.MathUtils.lerp(a.y, b.y, t),
    t: a.t.clone().lerp(b.t, t).normalize(),
    n: a.n.clone().lerp(b.n, t).normalize(),
    s,
  };
}

/** World position of a point on leg k: distance s along the road, `lat` meters toward the inbound side. */
export function roadPoint(k: number, s: number, lat: number, out = new THREE.Vector3()): THREE.Vector3 {
  const f = frameAt(k, s);
  return out.set(f.p.x + f.n.x * lat, f.y, f.p.y + f.n.y * lat);
}

/** Nearest road edge distance (negative = on the pavement) and the road elevation there. */
export function roadNearest(x: number, z: number): { d: number; y: number } {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  // Near the intersection the legs are straight and flat: Main St runs along x, Elm St along z.
  if (Math.max(ax, az) < 76) {
    const dMain = az - LAY.halfW;
    const dElm = ax - halfWidth(1, az);
    return { d: Math.min(dMain, dElm), y: 0 };
  }
  let best = Infinity;
  let by = 0;
  for (let k = 0; k < 4; k++) {
    const f = frames(k);
    for (let i = 0; i < f.length - 1; i++) {
      const a = f[i].p;
      const b = f[i + 1].p;
      const abx = b.x - a.x;
      const abz = b.y - a.y;
      const t = THREE.MathUtils.clamp(((x - a.x) * abx + (z - a.y) * abz) / (abx * abx + abz * abz), 0, 1);
      const dx = x - (a.x + abx * t);
      const dz = z - (a.y + abz * t);
      const d = Math.sqrt(dx * dx + dz * dz) - halfWidth(k, f[i].s);
      if (d < best) {
        best = d;
        by = THREE.MathUtils.lerp(f[i].y, f[i + 1].y, t);
      }
    }
  }
  return { d: best, y: by };
}

export function roadDistance(x: number, z: number): number {
  return roadNearest(x, z).d;
}

/** Ribbon between lateral offsets a(s)..b(s) along leg k from s0 to s1, following the road surface. */
function ribbon(k: number, s0: number, s1: number, a: (s: number) => number, b: (s: number) => number, lift: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const n = Math.max(1, Math.ceil((s1 - s0) / ROAD.step));
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    const pa = roadPoint(k, s, a(s));
    const pb = roadPoint(k, s, b(s));
    pos.push(pa.x, pa.y + lift, pa.z, pb.x, pb.y + lift, pb.z);
    uv.push(pa.x, pa.z, pb.x, pb.z);
    if (i < n) {
      const v = i * 2;
      idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if ((g.attributes.normal as THREE.BufferAttribute).getY(0) < 0) {
    idx.reverse();
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}

const c = (v: number) => () => v;

/**
 * Sidewalk width (curb face to back of walk) at distance s along a leg: the corners' 4 m walks
 * narrow over ~14 m to a 6 ft (1.8 m) village sidewalk that runs the rest of the road.
 */
export function walkWidth(s: number): number {
  return THREE.MathUtils.lerp(LAY.sidewalk, 1.8, smooth(LAY.slab, LAY.slab + 14, s));
}

/** A strip following leg k: rows from the generator (one per sample along s), quads between them. */
function strip(k: number, s0: number, s1: number, row: (s: number) => { p: THREE.Vector3[]; u: [number, number][] }, outward: (s: number) => THREE.Vector3): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const n = Math.max(1, Math.ceil((s1 - s0) / ROAD.step));
  let w = 0;
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    const r = row(s);
    w = r.p.length;
    r.p.forEach((p, j) => {
      pos.push(p.x, p.y, p.z);
      uv.push(...r.u[j]);
    });
    if (i < n)
      for (let j = 0; j < w - 1; j++) {
        const a = i * w + j;
        idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // face the requested side
  const nrm = g.attributes.normal as THREE.BufferAttribute;
  const want = outward(s0 + (s1 - s0) * 0.5);
  const mid = Math.floor(nrm.count / 2);
  if (nrm.getX(mid) * want.x + nrm.getY(mid) * want.y + nrm.getZ(mid) * want.z < 0) {
    for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}

/** Sidewalks with granite curbs on both sides of every leg, from the corners to the end of the road. */
function buildWalks(): { walk: THREE.BufferGeometry[]; curb: THREE.BufferGeometry[] } {
  const walk: THREE.BufferGeometry[] = [];
  const curb: THREE.BufferGeometry[] = [];
  const s0 = LAY.slab;
  const s1 = ROAD.length;
  const up = () => new THREE.Vector3(0, 1, 0);
  for (let k = 0; k < 4; k++) {
    const hw = halfWidth(k);
    for (const side of [1, -1]) {
      const lateral = (s: number) => {
        const f = frameAt(k, s);
        return new THREE.Vector3(f.n.x * side, 0, f.n.y * side);
      };
      // walking surface: u along the road (transverse joints every 5 ft), v across the full width
      // (no lengthwise joint in a 6 ft walk)
      walk.push(
        strip(
          k,
          s0,
          s1,
          (s) => {
            const w = walkWidth(s);
            const a = roadPoint(k, s, side * hw);
            const b = roadPoint(k, s, side * (hw + w));
            a.y += LAY.curbH;
            b.y += LAY.curbH;
            return { p: [a, b], u: [[s, 0], [s, 1.52]] };
          },
          up,
        ),
      );
      // back of walk: a short concrete edge down into the verge
      walk.push(
        strip(
          k,
          s0,
          s1,
          (s) => {
            const b = roadPoint(k, s, side * (hw + walkWidth(s)));
            return { p: [b.clone().setY(b.y + LAY.curbH), b.clone().setY(b.y - 0.35)], u: [[s, 0], [s, 0.5]] };
          },
          lateral,
        ),
      );
      // granite curb face toward the road
      curb.push(
        strip(
          k,
          s0,
          s1,
          (s) => {
            const a = roadPoint(k, s, side * (hw - 0.004));
            return { p: [a.clone().setY(a.y + LAY.curbH + 0.004), a.clone().setY(a.y - 0.02)], u: [[s, LAY.curbH], [s, 0]] };
          },
          (s) => lateral(s).negate(),
        ),
      );
    }
  }
  return { walk, curb };
}

/** Pavement and markings beyond the sidewalks, through the bends and vertical curves. */
export function buildOuterRoads(): THREE.Group {
  const grp = new THREE.Group();
  const asphalt: THREE.BufferGeometry[] = [];
  const white: THREE.BufferGeometry[] = [];
  const yellow: THREE.BufferGeometry[] = [];
  const Y = 0.006;
  const start = LAY.slab;
  const end = ROAD.length;
  for (let k = 0; k < 4; k++) {
    const hw = (s: number) => halfWidth(k, s) + 0.6;
    asphalt.push(ribbon(k, start - 2, end, (s) => -hw(s), hw, 0));
    yellow.push(ribbon(k, start, end, c(-0.15), c(-0.05), Y), ribbon(k, start, end, c(0.05), c(0.15), Y));
    if (LEGS[k].lanes === 4) {
      white.push(ribbon(k, start, end, c(LAY.halfW - 0.3), c(LAY.halfW - 0.15), Y), ribbon(k, start, end, c(-LAY.halfW + 0.15), c(-LAY.halfW + 0.3), Y));
      for (let s = start + 2; s < end - 4; s += 12.2) {
        white.push(ribbon(k, s, s + 3.05, c(LAY.laneLeft - 0.075), c(LAY.laneLeft + 0.075), Y));
        white.push(ribbon(k, s, s + 3.05, c(-LAY.laneLeft - 0.375), c(-LAY.laneLeft - 0.225), Y));
      }
    } else {
      // one 12 ft lane each way with solid white edge lines and paved shoulders
      white.push(ribbon(k, start, end, c(3.6), c(3.75), Y), ribbon(k, start, end, c(-3.75), c(-3.6), Y));
    }
  }
  const walks = buildWalks();
  const walk = new THREE.Mesh(mergeGeometries(walks.walk)!, M.concrete());
  const curb = new THREE.Mesh(mergeGeometries(walks.curb)!, M.granite());
  walk.receiveShadow = curb.receiveShadow = true;
  grp.add(walk, curb);
  const road = new THREE.Mesh(mergeGeometries(asphalt)!, M.asphalt());
  road.receiveShadow = true;
  const wm = new THREE.Mesh(mergeGeometries(white)!, M.paintWhite());
  const ym = new THREE.Mesh(mergeGeometries(yellow)!, M.paintYellow());
  wm.receiveShadow = ym.receiveShadow = true;
  grp.add(road, wm, ym);
  return grp;
}
