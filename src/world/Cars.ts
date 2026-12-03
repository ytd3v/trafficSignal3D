// Procedural cars: sedan, SUV, hatchback, pickup. Each kind's geometry is built
// once and merged by material, so a car is a handful of draw calls.
//   • lofted lower body: rounded shoulders, barrel sides, tucked sills, a nose and tail
//     that round off in plan view, and real wheel arches with dark liners
//   • glass greenhouse that leans inward (tumblehome), painted roof and A/B/C pillars
//   • lamps, shut lines and rocker trim that follow the curved skin
//   • a soft contact shadow under the car
//   • rounded tires (lathe) and five-spoke alloy wheels
//   • satin-clearcoat paint (not mirror-like), dark tinted glass
// Length runs along local +X (front), width along Z, tires touching y = 0.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchStreetLights } from '../materials/streetLights';
import { toTexture, rng } from '../materials/textures';

export type CarKind = 'sedan' | 'suv' | 'hatch' | 'pickup';

interface Spec {
  L: number;
  W: number;
  belt: number;
  roof: number;
  cab: [number, number]; // cabin rear/front x at the beltline
  slope: [number, number]; // rear glass / windshield run
  wb: number;
  r: number;
  hoodDrop: number;
  trunkDrop: number;
}

const SPECS: Record<CarKind, Spec> = {
  sedan: { L: 4.78, W: 1.84, belt: 0.88, roof: 1.45, cab: [-1.5, 1.0], slope: [0.6, 0.85], wb: 2.82, r: 0.34, hoodDrop: 0.12, trunkDrop: 0.06 },
  suv: { L: 4.8, W: 1.92, belt: 1.05, roof: 1.75, cab: [-2.12, 0.95], slope: [0.22, 0.72], wb: 2.84, r: 0.38, hoodDrop: 0.1, trunkDrop: 0 },
  hatch: { L: 4.25, W: 1.79, belt: 0.9, roof: 1.49, cab: [-1.88, 0.85], slope: [0.34, 0.8], wb: 2.62, r: 0.32, hoodDrop: 0.13, trunkDrop: 0 },
  pickup: { L: 5.8, W: 2.0, belt: 1.14, roof: 1.93, cab: [-0.5, 1.05], slope: [0.1, 0.62], wb: 3.62, r: 0.4, hoodDrop: 0.05, trunkDrop: 0 },
};

export const CAR_LENGTH: Record<CarKind, number> = { sedan: 4.78, suv: 4.8, hatch: 4.25, pickup: 5.8 };

const ni = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g);
const boxAt = (w: number, h: number, d: number, x: number, y: number, z: number) => ni(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
const smooth = THREE.MathUtils.smoothstep;

function extrude(shape: THREE.Shape, width: number, bevel: number, segs = 8): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: segs });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  return ni(g);
}
const poly = (pts: [number, number][]) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));

// ───────────── lower body: a lofted shell, sampled in slices along the length ─────────────
// Each slice is a rounded cross-section from the underbody (or the wheel-arch top) up to the
// hood / beltline / trunk line, slightly bulged at mid-height, with a rounded shoulder and a
// tucked sill. The ends pinch in plan view so the nose and tail are rounded, not boxed.

const NOSE = { len: 0.32, drop: 0.15 };
const TAIL = { len: 0.16, drop: 0.2 };
const RT = 0.11; // shoulder radius
const RB = 0.05; // sill radius
const N_RING = 19; // points on half a cross-section

const sill = (s: Spec) => s.r * 0.72;
const wellR = (s: Spec) => s.r + 0.07;

/** Top of the lower body (hood, beltline, trunk deck) at x. */
function topY(s: Spec, x: number): number {
  const hl = s.L / 2;
  const hoodY = s.belt - s.hoodDrop;
  const [cr, cf] = s.cab;
  if (x >= hl - NOSE.len) {
    const t = Math.min(1, (x - (hl - NOSE.len)) / NOSE.len);
    return hoodY - NOSE.drop * (1 - Math.sqrt(1 - t * t));
  }
  if (x >= cf) {
    const t = (x - cf) / (hl - NOSE.len - cf);
    return s.belt - s.hoodDrop * (0.55 * t + 0.45 * t * t);
  }
  if (x >= cr) return s.belt;
  const deckEnd = -hl + TAIL.len;
  if (x >= deckEnd) {
    const t = (cr - x) / (cr - deckEnd);
    return s.belt + (s.trunkDrop > 0 ? 0.025 * Math.sin(Math.PI * t) : 0) - s.trunkDrop * t * t;
  }
  const t = Math.min(1, (deckEnd - x) / TAIL.len);
  return s.belt - s.trunkDrop - TAIL.drop * (1 - Math.sqrt(1 - t * t));
}

/** Bottom of the body at x: the sill, the bumper lips, and the wheel arches. */
function botY(s: Spec, x: number): number {
  const hl = s.L / 2;
  const sb = sill(s);
  let y = sb;
  if (x > hl - 0.3) y = sb + 0.1 * ((x - (hl - 0.3)) / 0.3) ** 2;
  if (x < -hl + 0.24) y = sb + 0.1 * ((-hl + 0.24 - x) / 0.24) ** 2;
  const R = wellR(s);
  for (const xc of [s.wb / 2, -s.wb / 2]) {
    const dx = Math.abs(x - xc);
    if (dx < R) y = Math.max(y, s.r + Math.sqrt(R * R - dx * dx));
  }
  return y;
}

/** Half width at x: full width through the middle, pinched toward the nose and tail. */
function planHW(s: Spec, x: number): number {
  const hl = s.L / 2;
  const f = smooth(x, hl - 0.75, hl);
  const r = smooth(-x, hl - 0.6, hl);
  return (s.W / 2) * (1 - 0.1 * f * f - 0.07 * r * r);
}

function radii(h: number) {
  const rt = Math.min(RT, h - 0.02);
  const rb = Math.max(0.004, Math.min(RB, h - rt - 0.006));
  return { rt, rb };
}
/** Slight barrel to the body side: widest a little below the beltline. */
function bulge(s: Spec, y: number) {
  const sb = sill(s);
  const ym = (sb + s.belt) / 2 + 0.06;
  const hh = (s.belt - sb) / 2;
  const q = THREE.MathUtils.clamp((y - ym) / hh, -1.4, 1.4);
  return 1 - 0.032 * q * q;
}

/** Half cross-section at x (z ≥ 0), from the underbody centerline round to the top centerline. */
function ring(s: Spec, x: number): [number, number][] {
  const yb = botY(s, x);
  const yt = topY(s, x);
  const hw = planHW(s, x);
  const h = yt - yb;
  const { rt, rb } = radii(h);
  const pts: [number, number][] = [];
  for (let i = 0; i < 3; i++) pts.push([((hw - rb) * i) / 2, yb]);
  for (let i = 1; i <= 3; i++) {
    const a = -Math.PI / 2 + (i / 3) * (Math.PI / 2);
    pts.push([hw - rb + Math.cos(a) * rb, yb + rb + Math.sin(a) * rb]);
  }
  for (let i = 1; i <= 5; i++) pts.push([hw, yb + rb + ((h - rb - rt) * i) / 6]);
  for (let i = 0; i <= 4; i++) {
    const a = (i / 4) * (Math.PI / 2);
    pts.push([hw - rt + Math.cos(a) * rt, yt - rt + Math.sin(a) * rt]);
  }
  for (let i = 1; i <= 3; i++) pts.push([(hw - rt) * (1 - i / 3), yt]);
  return pts.map(([z, y]) => [z * bulge(s, y), y]);
}

/** Outer body surface z at (x, y) on the side (sill arc → side → shoulder arc). */
function sideZ(s: Spec, x: number, y: number): number {
  const yb = botY(s, x);
  const yt = topY(s, x);
  const hw = planHW(s, x);
  const { rt, rb } = radii(yt - yb);
  let z = hw;
  if (y < yb + rb) z = hw - rb + Math.sqrt(Math.max(0, rb * rb - (yb + rb - y) ** 2));
  else if (y > yt - rt) z = hw - rt + Math.sqrt(Math.max(0, rt * rt - (y - (yt - rt)) ** 2));
  return z * bulge(s, y);
}

/** Point on the half cross-section at arc length u measured from the TOP centerline outward. */
function fromTop(s: Spec, x: number, u: number): [number, number] {
  const pts = ring(s, x).reverse();
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [z0, y0] = pts[i];
    const [z1, y1] = pts[i + 1];
    const l = Math.hypot(z1 - z0, y1 - y0);
    if (acc + l >= u || i === pts.length - 2) {
      const t = l > 0 ? THREE.MathUtils.clamp((u - acc) / l, 0, 1) : 0;
      return [z0 + (z1 - z0) * t, y0 + (y1 - y0) * t];
    }
    acc += l;
  }
  return pts[pts.length - 1];
}

function slices(s: Spec): number[] {
  const hl = s.L / 2;
  const R = wellR(s);
  const xs: number[] = [];
  for (let x = -hl; x < hl; x += 0.05) xs.push(x);
  xs.push(hl);
  for (let i = 1; i < 10; i++) xs.push(hl - i * 0.018, -hl + i * 0.018);
  for (const xc of [s.wb / 2, -s.wb / 2]) {
    for (let i = -14; i <= 14; i++) xs.push(xc + (i / 14) * (R - 0.004));
    xs.push(xc - R - 0.004, xc + R + 0.004);
  }
  xs.sort((a, b) => a - b);
  return xs.filter((x, i) => x >= -hl - 1e-6 && x <= hl + 1e-6 && (i === 0 || x - xs[i - 1] > 0.003));
}

/** Flip any triangles of a non-indexed geometry whose normals point toward `inside(p)`. */
function faceOut(g: THREE.BufferGeometry, inside: (p: THREE.Vector3) => THREE.Vector3) {
  const p = g.attributes.position as THREE.BufferAttribute;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    n.subVectors(b, a).cross(c.clone().sub(a));
    const m = a.clone().add(b).add(c).divideScalar(3);
    if (n.dot(m.clone().sub(inside(m))) < 0) {
      p.setXYZ(i + 1, c.x, c.y, c.z);
      p.setXYZ(i + 2, b.x, b.y, b.z);
    }
  }
  p.needsUpdate = true;
}

function withUV(g: THREE.BufferGeometry) {
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
}

/** The lofted lower body → painted skin + dark underbody / wheel-well liners. */
function bodyLoft(s: Spec): { paint: THREE.BufferGeometry; under: THREE.BufferGeometry; caps: THREE.BufferGeometry } {
  const xs = slices(s);
  const midY = (sill(s) + s.belt) / 2;
  const pos: number[] = [];
  for (const side of [1, -1]) for (const x of xs) for (const [z, y] of ring(s, x)) pos.push(x, y, z * side);
  const half = xs.length * N_RING;
  const paintIdx: number[] = [];
  const underIdx: number[] = [];
  for (const side of [0, 1])
    for (let i = 0; i < xs.length - 1; i++)
      for (let j = 0; j < N_RING - 1; j++) {
        const o = side * half;
        const a = o + i * N_RING + j;
        const b = o + (i + 1) * N_RING + j;
        const c = o + (i + 1) * N_RING + j + 1;
        const d = o + i * N_RING + j + 1;
        (j < 3 ? underIdx : paintIdx).push(a, b, c, a, c, d);
      }
  // orient every quad outward (away from the body's long axis), then smooth the normals
  const flip = (idx: number[]) => {
    const v = (k: number) => new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
    for (let t = 0; t < idx.length; t += 3) {
      const A = v(idx[t]);
      const Bv = v(idx[t + 1]);
      const C = v(idx[t + 2]);
      const n = Bv.clone().sub(A).cross(C.clone().sub(A));
      const m = A.clone().add(Bv).add(C).divideScalar(3);
      const out = new THREE.Vector3(0, m.y - midY, m.z);
      if (n.lengthSq() > 1e-12 && n.dot(out) < 0) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
    }
  };
  flip(paintIdx);
  flip(underIdx);
  // paint: smooth normals from the skin alone; liners: flat (their arch walls face fore/aft)
  const base = new THREE.BufferGeometry();
  base.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  base.setIndex(paintIdx);
  base.computeVertexNormals();
  const paintGeo = withUV(base.toNonIndexed());
  const ug = new THREE.BufferGeometry();
  ug.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  ug.setIndex(underIdx);
  const underGeo = ug.toNonIndexed();
  underGeo.computeVertexNormals();
  // flat end caps (front fascia and rear panel)
  const capPos: number[] = [];
  for (const x of [xs[0], xs[xs.length - 1]]) {
    const r = ring(s, x);
    const cy = (r[0][1] + r[r.length - 1][1]) / 2;
    for (const side of [1, -1])
      for (let j = 0; j < r.length - 1; j++) capPos.push(x, cy, 0, x, r[j][1], r[j][0] * side, x, r[j + 1][1], r[j + 1][0] * side);
  }
  const caps = new THREE.BufferGeometry();
  caps.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
  faceOut(caps, (p) => new THREE.Vector3(0, p.y, p.z));
  caps.computeVertexNormals();
  return { paint: paintGeo, under: withUV(underGeo), caps: withUV(caps) };
}

/** A thin skin patch conforming to the body: (i, j) grid → surface point, lifted `off` outward. */
function patch(nx: number, nu: number, at: (u: number, v: number) => THREE.Vector3, off: number, inside: (p: THREE.Vector3) => THREE.Vector3): THREE.BufferGeometry {
  const P: THREE.Vector3[][] = [];
  for (let i = 0; i <= nx; i++) {
    P.push([]);
    for (let j = 0; j <= nu; j++) P[i].push(at(i / nx, j / nu));
  }
  const pos: number[] = [];
  const push = (v: THREE.Vector3) => pos.push(v.x, v.y, v.z);
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nu; j++) {
      push(P[i][j]);
      push(P[i + 1][j]);
      push(P[i + 1][j + 1]);
      push(P[i][j]);
      push(P[i + 1][j + 1]);
      push(P[i][j + 1]);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  faceOut(g, inside);
  g.computeVertexNormals();
  // lift along the normals so the patch sits just above the paint
  const p = g.attributes.position as THREE.BufferAttribute;
  const n = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * off, p.getY(i) + n.getY(i) * off, p.getZ(i) + n.getZ(i) * off);
  return withUV(g);
}

/** Flat rectangle on an end cap (x = const), facing ±x. */
function capQuad(x: number, dir: 1 | -1, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(z1 - z0, y1 - y0);
  g.rotateY((dir * Math.PI) / 2);
  g.translate(x, (y0 + y1) / 2, (z0 + z1) / 2);
  return ni(g);
}

interface KindGeo {
  under: THREE.BufferGeometry;
  paint: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  alloy: THREE.BufferGeometry;
  tire: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  plate: THREE.BufferGeometry;
}

/** Rounded tire as a lathe around the axle (+Z), centered at the origin. */
function tireGeo(r: number, w: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const side = r * 0.62;
  pts.push(new THREE.Vector2(side, -w / 2));
  for (let i = 0; i <= 8; i++) {
    const a = -Math.PI / 2 + (i / 8) * Math.PI;
    pts.push(new THREE.Vector2(r - 0.05 + Math.cos(a) * 0.05, Math.sin(a) * (w / 2 - 0.01)));
  }
  pts.push(new THREE.Vector2(side, w / 2));
  const g = new THREE.LatheGeometry(pts, 22);
  g.rotateX(Math.PI / 2); // lathe axis Y → Z
  return ni(g);
}

/** Five-spoke alloy wheel face, facing +Z. */
function alloyGeo(r: number): THREE.BufferGeometry {
  const rr = r * 0.62;
  const sh = new THREE.Shape();
  sh.absarc(0, 0, rr, 0, Math.PI * 2, false);
  for (let i = 0; i < 5; i++) {
    const a0 = (i / 5) * Math.PI * 2 + 0.22;
    const a1 = a0 + Math.PI * 2 * 0.13;
    const hole = new THREE.Path();
    hole.moveTo(Math.cos(a0) * rr * 0.3, Math.sin(a0) * rr * 0.3);
    hole.absarc(0, 0, rr * 0.82, a0, a1, false);
    hole.lineTo(Math.cos(a1) * rr * 0.3, Math.sin(a1) * rr * 0.3);
    sh.holes.push(hole);
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 1, curveSegments: 18 });
  return ni(g);
}

/** Greenhouse tumblehome: glass, pillars and roof lean inward toward the top. */
function tumble(g: THREE.BufferGeometry, s: Spec) {
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const t = THREE.MathUtils.clamp((p.getY(i) - s.belt) / (s.roof - s.belt), 0, 1.1);
    p.setZ(i, p.getZ(i) * (1 - 0.16 * t));
  }
  g.computeVertexNormals();
  return g;
}

const geoCache = new Map<CarKind, KindGeo>();
function kindGeo(kind: CarKind): KindGeo {
  const hit = geoCache.get(kind);
  if (hit) return hit;
  const s = SPECS[kind];
  const hl = s.L / 2;
  const sb = sill(s);
  const [cr, cf] = s.cab;
  const axis = (p: THREE.Vector3) => new THREE.Vector3(p.x, (sb + s.belt) / 2, 0);
  const loft = bodyLoft(s);
  const paint: THREE.BufferGeometry[] = [loft.paint, loft.caps];
  const trim: THREE.BufferGeometry[] = [];

  // greenhouse: glass all round; painted roof panel and pillars on top; all lean inward
  const glass = [
    tumble(
      extrude(
        poly([
          [cr, s.belt - 0.03],
          [cr + s.slope[0], s.roof - 0.02],
          [cf - s.slope[1], s.roof - 0.02],
          [cf, s.belt - 0.03],
        ]),
        s.W - 0.2,
        0.05,
      ),
      s,
    ),
  ];
  paint.push(
    tumble(
      extrude(
        poly([
          [cr + s.slope[0] - 0.03, s.roof - 0.04],
          [cr + s.slope[0] + 0.06, s.roof + 0.03],
          [cf - s.slope[1] - 0.06, s.roof + 0.03],
          [cf - s.slope[1] + 0.03, s.roof - 0.04],
        ]),
        s.W - 0.22,
        0.035,
      ),
      s,
    ),
  );
  const pillarZ = s.W / 2 - 0.1;
  const pillar = (x0: number, y0: number, x1: number, y1: number, w: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    for (const z of [1, -1]) {
      const g = new THREE.BoxGeometry(len, w, 0.05, 1, 1, 1);
      g.rotateZ(Math.atan2(y1 - y0, x1 - x0));
      g.translate((x0 + x1) / 2, (y0 + y1) / 2, z * pillarZ);
      paint.push(tumble(ni(g), s));
    }
  };
  pillar(cf, s.belt, cf - s.slope[1], s.roof, 0.07); // A
  pillar(cr, s.belt, cr + s.slope[0], s.roof, kind === 'sedan' ? 0.16 : 0.12); // C (D on the SUV)
  const bx = (cr + cf) / 2 + 0.1;
  pillar(bx, s.belt, bx - 0.04, s.roof - 0.02, 0.09); // B
  if (kind === 'suv') pillar(cr + s.slope[0] + 0.55, s.belt, cr + s.slope[0] + 0.5, s.roof - 0.02, 0.1);
  if (kind === 'pickup') {
    const bedL = cr - 0.12 - (-hl + 0.08);
    for (const z of [1, -1]) paint.push(boxAt(bedL, 0.06, 0.08, -hl + 0.08 + bedL / 2, s.belt + 0.02, z * (s.W / 2 - 0.08))); // bed rails
    paint.push(boxAt(0.07, 0.06, s.W - 0.16, -hl + 0.12, s.belt + 0.02, 0)); // tailgate cap
    trim.push(boxAt(bedL - 0.1, 0.012, s.W - 0.3, -hl + 0.08 + bedL / 2, s.belt + 0.008, 0)); // tonneau cover
  }

  // ── trim that follows the skin ──
  const R = wellR(s);
  for (const side of [1, -1]) {
    const inside = (p: THREE.Vector3) => axis(p);
    // door shut lines (front-door leading edge, B-pillar, rear-door trailing edge)
    for (const xs of [cf - 0.12, bx + 0.02, kind === 'pickup' ? cr + 0.04 : cr + 0.32]) {
      const y0 = Math.max(botY(s, xs) + 0.06, sb + 0.05);
      const y1 = topY(s, xs) - 0.05;
      if (y1 - y0 < 0.08) continue;
      trim.push(patch(1, 6, (u, v) => {
        const x = xs - 0.005 + u * 0.01;
        const y = y0 + (y1 - y0) * v;
        return new THREE.Vector3(x, y, sideZ(s, x, y) * side);
      }, 0.0015, inside));
    }
    // black rocker cladding between the wheel arches
    const xr0 = -s.wb / 2 + R + 0.02;
    const xr1 = s.wb / 2 - R - 0.02;
    trim.push(patch(16, 3, (u, v) => {
      const x = xr0 + (xr1 - xr0) * u;
      const y = sb + 0.012 + v * 0.1;
      return new THREE.Vector3(x, y, sideZ(s, x, y) * side);
    }, 0.002, inside));
    // door handles
    for (const hx of [bx - 0.45, bx + 0.55]) {
      const hy = s.belt - 0.13;
      trim.push(boxAt(0.13, 0.024, 0.02, hx, hy, (sideZ(s, hx, hy) + 0.006) * side));
    }
    // mirrors on short arms
    trim.push(boxAt(0.2, 0.12, 0.13, cf - 0.11, s.belt + 0.1, (s.W / 2 + 0.02) * side));
    trim.push(boxAt(0.08, 0.03, 0.12, cf - 0.07, s.belt + 0.06, (s.W / 2 - 0.08) * side));
  }

  // ── lamps, grille, plates ──
  const hwF = planHW(s, hl);
  const hwR = planHW(s, -hl);
  const ytF = topY(s, hl);
  const ybF = botY(s, hl);
  const ytR = topY(s, -hl);
  const ybR = botY(s, -hl);
  const head: THREE.BufferGeometry[] = [];
  const tail: THREE.BufferGeometry[] = [];
  const cornerLen = (x: number) => {
    const h = topY(s, x) - botY(s, x);
    const { rt } = radii(h);
    return planHW(s, x) - rt + (rt * Math.PI) / 2;
  };
  for (const side of [1, -1]) {
    const inside = (p: THREE.Vector3) => axis(p);
    // headlights wrap from the fascia over the nose corner
    head.push(patch(6, 6, (u, v) => {
      const x = hl - 0.17 + u * 0.165;
      const [z, y] = fromTop(s, x, planHW(s, x) * 0.42 + (cornerLen(x) + 0.03 - planHW(s, x) * 0.42) * v);
      return new THREE.Vector3(x, y, z * side);
    }, 0.003, inside));
    head.push(capQuad(hl + 0.003, 1, ytF - 0.075, ytF - 0.006, side > 0 ? hwF * 0.42 : -(hwF - RT * 0.45), side > 0 ? hwF - RT * 0.45 : -hwF * 0.42));
    // tail lamps wrap round the rear corners
    tail.push(patch(6, 6, (u, v) => {
      const x = -hl + 0.003 + u * 0.12;
      const [z, y] = fromTop(s, x, planHW(s, x) * 0.5 + (cornerLen(x) + 0.12 - planHW(s, x) * 0.5) * v);
      return new THREE.Vector3(x, y, z * side);
    }, 0.003, inside));
    tail.push(capQuad(-hl - 0.003, -1, ytR - 0.13, ytR - 0.006, side > 0 ? hwR * 0.5 : -(hwR - RT * 0.45), side > 0 ? hwR - RT * 0.45 : -hwR * 0.5));
  }
  if (kind !== 'pickup') tail.push(capQuad(-hl - 0.003, -1, ytR - 0.05, ytR - 0.015, -hwR * 0.5, hwR * 0.5)); // light bar
  // grille and lower intake on the fascia; diffuser strip at the back
  const grilleH = Math.min(0.16, ytF - ybF - 0.25);
  trim.push(capQuad(hl + 0.002, 1, ytF - 0.012 - grilleH, ytF - 0.012, -hwF * 0.38, hwF * 0.38));
  trim.push(capQuad(hl + 0.002, 1, ybF + 0.005, ybF + 0.06, -hwF * 0.72, hwF * 0.72));
  trim.push(capQuad(-hl - 0.002, -1, ybR + 0.004, ybR + 0.05, -hwR * 0.8, hwR * 0.8));
  const plateF = capQuad(hl + 0.006, 1, ybF + 0.012, ybF + 0.167, -0.155, 0.155);
  const plateR = capQuad(-hl - 0.006, -1, ybR + 0.06, ybR + 0.215, -0.155, 0.155);

  // ── wheels ──
  const tire: THREE.BufferGeometry[] = [];
  const alloy: THREE.BufferGeometry[] = [];
  const tg = tireGeo(s.r, 0.23);
  const ag = alloyGeo(s.r);
  for (const x of [s.wb / 2, -s.wb / 2])
    for (const z of [1, -1]) {
      tire.push(tg.clone().translate(x, s.r, z * (s.W / 2 - 0.13)));
      const a = ag.clone();
      if (z < 0) a.rotateY(Math.PI);
      a.translate(x, s.r, z * (s.W / 2 - 0.05));
      alloy.push(a);
      alloy.push(ni(new THREE.CylinderGeometry(s.r * 0.12, s.r * 0.12, 0.06, 10).rotateX(Math.PI / 2).translate(x, s.r, z * (s.W / 2 - 0.04))));
    }
  const merge = (list: THREE.BufferGeometry[]) => mergeGeometries(list.map((g) => withUV(ni(g))))!;
  const g: KindGeo = {
    under: merge([loft.under]),
    paint: merge(paint),
    glass: merge(glass),
    trim: merge(trim),
    alloy: merge(alloy),
    tire: merge(tire),
    head: merge(head),
    tail: merge(tail),
    plate: merge([plateF, plateR]),
  };
  geoCache.set(kind, g);
  return g;
}

/** Soft contact shadow under each car (ambient occlusion where the body meets the road). */
const shadowTex = (() => {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 128, 64);
  ctx.filter = 'blur(9px)';
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.roundRect(18, 14, 92, 36, 14);
  ctx.fill();
  const t = new THREE.CanvasTexture(c);
  return t;
})();
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: shadowTex, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

// ─────────────────────────── materials ───────────────────────────

// Rough real-world color mix: lots of white, black, gray and silver.
const PAINTS: [number, number][] = [
  [0xdedfdb, 24], // white paint reflects ~70%, not 90%
  [0x111214, 18],
  [0x5f6368, 16],
  [0xa9adb1, 12],
  [0x1f3354, 9],
  [0x8a1d1d, 8],
  [0x3b4048, 5],
  [0x24402f, 3],
  [0x6d5b45, 3],
  [0x4a1e24, 2],
];
function pickPaint(): number {
  let x = Math.random() * PAINTS.reduce((a, p) => a + p[1], 0);
  for (const [c, w] of PAINTS) if ((x -= w) <= 0) return c;
  return PAINTS[0][0];
}

const paintMats = new Map<number, THREE.MeshPhysicalMaterial>();
function paint(color: number) {
  let m = paintMats.get(color);
  if (!m) {
    const hsl = new THREE.Color(color).getHSL({ h: 0, s: 0, l: 0 });
    // satin clearcoat over a mildly metallic base: highlights, not mirrors
    m = new THREE.MeshPhysicalMaterial({
      color,
      metalness: hsl.l > 0.6 ? 0.05 : 0.3,
      roughness: 0.45,
      clearcoat: 0.35,
      clearcoatRoughness: 0.32,
      envMapIntensity: 0.55,
    });
    patchStreetLights(m);
    paintMats.set(color, m);
  }
  return m;
}

function plateTexture(seed: number): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f4f2ec';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#7a1c1c';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 120);
  ctx.fillStyle = '#b22a2a';
  ctx.font = 'italic 700 26px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('Massachusetts', 128, 34);
  ctx.fillStyle = '#9a2222';
  ctx.font = '700 60px "Arial Narrow", Arial, sans-serif';
  const r = rng(seed);
  const ch = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  ctx.fillText(`${Math.floor(r() * 9) + 1}${ch[Math.floor(r() * ch.length)]}${ch[Math.floor(r() * ch.length)]} ${Math.floor(r() * 900) + 100}`, 128, 104);
  return toTexture(c, true, false);
}
const plateMats = Array.from({ length: 6 }, (_, i) => new THREE.MeshStandardMaterial({ map: plateTexture(1000 + i * 77), roughness: 0.5, metalness: 0.1 }));

const MAT = {
  glass: new THREE.MeshStandardMaterial({ color: 0x0b0e12, metalness: 0.0, roughness: 0.18, envMapIntensity: 0.35 }),
  trim: new THREE.MeshStandardMaterial({ color: 0x1d1f21, roughness: 0.72 }),
  liner: new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 1, envMapIntensity: 0.15 }), // underbody + wheel-well liners
  alloy: new THREE.MeshStandardMaterial({ color: 0xb4b8bc, metalness: 0.7, roughness: 0.38, envMapIntensity: 0.6 }),
  tire: new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.92 }),
  headOff: new THREE.MeshStandardMaterial({ color: 0xaeb5ba, metalness: 0.1, roughness: 0.42, envMapIntensity: 0.45 }),
  headOn: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xf4f7ff, emissiveIntensity: 6 }),
  tailOff: new THREE.MeshStandardMaterial({ color: 0x5a0e0e, roughness: 0.35 }),
  tailNight: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff0804, emissiveIntensity: 0.8 }),
  tailBrake: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff0a05, emissiveIntensity: 1.7 }), // low enough that tone mapping keeps it red, not pink
};
[...Object.values(MAT), ...plateMats].forEach((m) => patchStreetLights(m));

export class Car {
  group = new THREE.Group();
  private head: THREE.Mesh;
  private tail: THREE.Mesh;
  private night = false;
  private brake = false;

  constructor(
    public kind: CarKind,
    color = pickPaint(),
  ) {
    const g = kindGeo(kind);
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = shadow;
      m.receiveShadow = true;
      this.group.add(m);
      return m;
    };
    add(g.paint, paint(color));
    add(g.glass, MAT.glass);
    add(g.trim, MAT.trim);
    add(g.under, MAT.liner, false);
    add(g.tire, MAT.tire);
    add(g.alloy, MAT.alloy, false);
    add(g.plate, plateMats[Math.floor(Math.random() * plateMats.length)], false);
    this.head = add(g.head, MAT.headOff, false);
    this.tail = add(g.tail, MAT.tailOff, false);
    const sp = SPECS[kind];
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(sp.L + 0.7, sp.W + 0.55).rotateX(-Math.PI / 2), shadowMat);
    blob.position.y = 0.012;
    blob.renderOrder = -1;
    this.group.add(blob);
    this.group.rotation.order = 'YZX';
  }

  get length() {
    return CAR_LENGTH[this.kind];
  }

  setLights(night: boolean, brake: boolean) {
    if (night === this.night && brake === this.brake) return;
    this.night = night;
    this.brake = brake;
    this.head.material = night ? MAT.headOn : MAT.headOff;
    this.tail.material = brake ? MAT.tailBrake : night ? MAT.tailNight : MAT.tailOff;
  }
}

export function randomKind(): CarKind {
  const r = Math.random();
  return r < 0.4 ? 'suv' : r < 0.68 ? 'sedan' : r < 0.85 ? 'hatch' : 'pickup';
}
