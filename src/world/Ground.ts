// Roads, curbs, sidewalks, curb ramps, crosswalks, lane markings, loop saw cuts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { M } from '../materials/materials';
import { LAY, derived, THRU_PHASE, LEFT_PHASE, APPROACH_SHORT, cornerGeo, curbA, curbB, legSpan, LEG_HALF, HAS_LEFT_LANE, LANE, CornerGeo } from './layout';
import { box, label, pickProxy, mesh } from './parts';
import { rng as rngFn } from '../materials/textures';

const FAR = LAY.slab; // sidewalks, lawns, and the straight road markings end here; Roads.ts takes over
const Y_MARK = 0.006;

export interface LoopInfo {
  k: number;
  kind: 'stopbar' | 'advance';
  lane: 'left' | 'thru';
  phase: number;
  object: THREE.Group;
}

export interface GroundBuild {
  group: THREE.Group;
  loops: LoopInfo[];
  crosswalks: { k: number; object: THREE.Object3D }[];
  markings: { k: number; object: THREE.Object3D }[];
  ramps: { k: number; object: THREE.Object3D }[];
  pullBoxes: { k: number; object: THREE.Object3D }[];
}

/** Rotate a canonical-frame object into corner/approach k. */
function rotK(o: THREE.Object3D, k: number) {
  o.rotation.y = (k * Math.PI) / 2;
  return o;
}

/** Flat rectangle on the road surface (canonical frame). */
function rect(x0: number, x1: number, z0: number, z1: number, y = Y_MARK): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(Math.abs(x1 - x0), Math.abs(z1 - z0));
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  return g;
}

/** Set UVs to world-space XZ meters so tiling textures line up everywhere. */
function worldUV(g: THREE.BufferGeometry) {
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = p.getX(i);
    uv[i * 2 + 1] = p.getZ(i);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// ─────────────────────────── corner slab with ramps ───────────────────────────

/** Dense curb polyline for a corner: side A straight (from FAR toward the arc), the return arc, side B straight. */
export function curbPolyline(g: CornerGeo): { pts: THREE.Vector2[]; arcMid: number } {
  const pts: THREE.Vector2[] = [];
  for (let z = FAR; z > g.az; z -= 0.5) pts.push(new THREE.Vector2(g.ha, z));
  const n = 48;
  let arcMid = 0;
  for (let i = 0; i <= n; i++) {
    const t = Math.PI + (Math.PI / 2) * (i / n);
    pts.push(new THREE.Vector2(g.ax + g.R * Math.cos(t), g.az + g.R * Math.sin(t)));
    if (i === n / 2) arcMid = pts.length - 1;
  }
  for (let x = g.ax + 0.5; x <= FAR; x += 0.5) pts.push(new THREE.Vector2(x, g.hb));
  if (pts[pts.length - 1].x < FAR) pts.push(new THREE.Vector2(FAR, g.hb));
  return { pts, arcMid };
}

function buildCorner(k: number, out: GroundBuild): THREE.Group {
  const grp = new THREE.Group();
  const { curbH, rampW, rampLen: L, xwalkCenter } = LAY;
  const g = cornerGeo(k);
  const z1 = xwalkCenter - rampW / 2;
  const z2 = xwalkCenter + rampW / 2;
  const N = 10;
  const { pts: curb, arcMid } = curbPolyline(g);

  // Ramp A (crosswalk across the side-A leg) runs +x from the curb; ramp B runs +z.
  const rampA: { lo: THREE.Vector3; hi: THREE.Vector3 }[] = [];
  const rampB: { lo: THREE.Vector3; hi: THREE.Vector3 }[] = [];
  for (let i = 0; i <= N; i++) {
    const z = z2 - ((z2 - z1) * i) / N;
    const xc = curbA(g, z);
    rampA.push({ lo: new THREE.Vector3(xc, 0.004, z), hi: new THREE.Vector3(xc + L, curbH, z) });
    const x = z1 + ((z2 - z1) * i) / N;
    const zc = curbB(g, x);
    rampB.push({ lo: new THREE.Vector3(x, 0.004, zc), hi: new THREE.Vector3(x, curbH, zc + L) });
  }
  const inA = (p: THREE.Vector2, i: number) => i <= arcMid && p.y > z1 && p.y < z2;
  const inB = (p: THREE.Vector2, i: number) => i >= arcMid && p.x > z1 && p.x < z2;

  // slab outline = curb polyline with the two ramp notches, closed through the far corner
  const shapePts: THREE.Vector2[] = [];
  const segs: THREE.Vector2[][] = [[]];
  let doneA = false;
  let doneB = false;
  curb.forEach((p, i) => {
    if (inA(p, i)) {
      if (!doneA) {
        doneA = true;
        shapePts.push(new THREE.Vector2(curbA(g, z2), z2), ...rampA.map((r) => new THREE.Vector2(r.hi.x, r.hi.z)), new THREE.Vector2(curbA(g, z1), z1));
        segs[segs.length - 1].push(new THREE.Vector2(curbA(g, z2), z2));
        segs.push([new THREE.Vector2(curbA(g, z1), z1)]);
      }
      return;
    }
    if (inB(p, i)) {
      if (!doneB) {
        doneB = true;
        shapePts.push(new THREE.Vector2(z1, curbB(g, z1)), ...rampB.map((r) => new THREE.Vector2(r.hi.x, r.hi.z)), new THREE.Vector2(z2, curbB(g, z2)));
        segs[segs.length - 1].push(new THREE.Vector2(z1, curbB(g, z1)));
        segs.push([new THREE.Vector2(z2, curbB(g, z2))]);
      }
      return;
    }
    shapePts.push(p);
    segs[segs.length - 1].push(p);
  });
  shapePts.push(new THREE.Vector2(FAR, FAR));

  const slabGeo = new THREE.ExtrudeGeometry(new THREE.Shape(shapePts), { depth: curbH, bevelEnabled: false, curveSegments: 4 });
  slabGeo.rotateX(Math.PI / 2);
  slabGeo.translate(0, curbH, 0);
  const slab = mesh(slabGeo, M.concrete());
  slab.castShadow = false;
  grp.add(slab);

  // ramp surfaces + detectable warnings
  const rampGrp = new THREE.Group();
  for (const strip of [rampA, rampB]) {
    rampGrp.add(stripMesh(strip.map((s) => s.lo), strip.map((s) => s.hi), M.concrete()));
    const dw = strip.map((s) => ({ lo: s.lo.clone().setY(s.lo.y + 0.003), hi: s.lo.clone().lerp(s.hi, 0.6 / LAY.rampLen).setY(0.004 + curbH * (0.6 / LAY.rampLen) + 0.003) }));
    rampGrp.add(stripMesh(dw.map((s) => s.lo), dw.map((s) => s.hi), M.domes(), true));
  }
  grp.add(rampGrp);
  out.ramps.push({ k, object: rampGrp });

  // granite curb along each run between the ramp openings; normals point to the sidewalk side
  for (const seg of segs) {
    if (seg.length < 2) continue;
    const nrm = seg.map((p, i) => {
      const a = seg[Math.max(0, i - 1)];
      const b = seg[Math.min(seg.length - 1, i + 1)];
      const d = b.clone().sub(a).normalize();
      return new THREE.Vector2(-d.y, d.x);
    });
    grp.add(curbRibbon(seg, nrm));
  }

  // lawn behind the 4 m sidewalk
  const sw = LAY.sidewalk;
  const lawnPts = [new THREE.Vector2(g.ha + sw, FAR), new THREE.Vector2(g.ha + sw, g.hb + sw), new THREE.Vector2(FAR, g.hb + sw), new THREE.Vector2(FAR, FAR)].map((p) => new THREE.Vector2(p.x, -p.y));
  const lawnGeo = new THREE.ShapeGeometry(new THREE.Shape(lawnPts));
  lawnGeo.rotateX(-Math.PI / 2);
  lawnGeo.translate(0, curbH + 0.012, 0);
  worldUV(lawnGeo);
  const lawn = mesh(lawnGeo, M.grass());
  lawn.castShadow = false;
  grp.add(lawn);

  rotK(grp, k);
  return grp;
}

/** Quad strip between two polylines (used for ramps). */
function stripMesh(lo: THREE.Vector3[], hi: THREE.Vector3[], mat: THREE.Material, decal = false): THREE.Mesh {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < lo.length; i++) {
    pos.push(lo[i].x, lo[i].y, lo[i].z, hi[i].x, hi[i].y, hi[i].z);
    uv.push(lo[i].x, lo[i].z, hi[i].x, hi[i].z);
    if (i < lo.length - 1) {
      const b = i * 2;
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // make sure the strip faces up
  const n = g.attributes.normal;
  if (n.getY(0) < 0) {
    idx.reverse();
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  if (decal) {
    const uvs = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvs.count; i++) uvs.setXY(i, uvs.getX(i) * 3, uvs.getY(i) * 3);
  }
  const m = mesh(g, mat);
  m.castShadow = false;
  return m;
}

/** Granite curb: top face + road-facing face along a polyline with inward normals. */
function curbRibbon(pts: THREE.Vector2[], nrm: THREE.Vector2[]): THREE.Mesh {
  const { curbH, curbW } = LAY;
  const top = curbH + 0.004;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) s += pts[i].distanceTo(pts[i - 1]);
    const p = pts[i];
    const n = nrm[i];
    const fx = p.x - n.x * 0.004;
    const fz = p.y - n.y * 0.004;
    // 4 verts per sample: face bottom, face top, top front, top back
    pos.push(fx, 0, fz, fx, top, fz, fx, top, fz, p.x + n.x * curbW, top, p.y + n.y * curbW);
    uv.push(s, 0, s, curbH, s, 0, s, curbW);
    if (i < pts.length - 1) {
      const b = i * 4;
      const c = b + 4;
      idx.push(b, c, b + 1, c, c + 1, b + 1); // vertical face
      idx.push(b + 2, c + 2, b + 3, c + 2, c + 3, b + 3); // top
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = mesh(g, M.granite());
  (m.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  m.castShadow = false;
  return m;
}

// ─────────────────────────── approach markings ───────────────────────────

function arrowGeo(kind: 'left' | 'thruRight', x: number, z: number): THREE.BufferGeometry {
  // drawn in (u = forward along +x, v = left = −z)
  const s = new THREE.Shape();
  const w = 0.25; // shaft half-width
  if (kind === 'left') {
    s.moveTo(-2.4, -w);
    s.lineTo(-0.2, -w);
    s.quadraticCurveTo(0.6, -w, 0.6, 0.6);
    s.lineTo(0.6, 0.9);
    s.lineTo(1.05, 0.9);
    s.lineTo(0.35, 1.8);
    s.lineTo(-0.35, 0.9);
    s.lineTo(0.1, 0.9);
    s.lineTo(0.1, 0.6);
    s.quadraticCurveTo(0.1, w, -0.2, w);
    s.lineTo(-2.4, w);
    s.closePath();
  } else {
    s.moveTo(-2.4, -w);
    s.lineTo(0.6, -w);
    s.lineTo(0.6, -0.65);
    s.lineTo(2.0, 0);
    s.lineTo(0.6, 0.65);
    s.lineTo(0.6, w);
    s.lineTo(-2.4, w);
    s.closePath();
    // right branch (as a hole-less separate path appended below)
  }
  const geos: THREE.BufferGeometry[] = [new THREE.ShapeGeometry(s)];
  if (kind === 'thruRight') {
    const r = new THREE.Shape();
    r.moveTo(-1.4, -w);
    r.quadraticCurveTo(-0.6, -w, -0.6, -0.7);
    r.lineTo(-0.6, -0.95);
    r.lineTo(-0.15, -0.95);
    r.lineTo(-0.85, -1.85);
    r.lineTo(-1.55, -0.95);
    r.lineTo(-1.1, -0.95);
    r.lineTo(-1.1, -0.7);
    r.quadraticCurveTo(-1.1, -w - 0.2, -1.4, -w - 0.2);
    r.closePath();
    geos.push(new THREE.ShapeGeometry(r));
  }
  const g = mergeGeometries(geos)!;
  // map (u, v) → (x = u, z = −v); ShapeGeometry lies in XY, so rotate onto the ground
  g.rotateX(Math.PI / 2); // (u, v, 0) → (u, 0, v)
  g.scale(1, 1, -1);
  g.translate(x, Y_MARK, z);
  // rotateX turns the face downward; mirroring z flips the winding back up
  g.computeVertexNormals();
  return g;
}

function buildApproach(k: number, out: GroundBuild): THREE.Group {
  const grp = new THREE.Group();
  const { laneLeft } = LAY;
  const hw = LEG_HALF[k];
  const main = HAS_LEFT_LANE[k];
  const sl = derived.stopLine; // near edge of stop line
  const xo = derived.xwalkOuter;
  const xi = derived.xwalkInner;
  const white: THREE.BufferGeometry[] = [];
  const yellow: THREE.BufferGeometry[] = [];

  // double yellow centerline (4 in lines, 4 in gap) up to the stop line
  yellow.push(rect(-FAR, -sl - LAY.stopLineW, -0.15, -0.05));
  yellow.push(rect(-FAR, -sl - LAY.stopLineW, 0.05, 0.15));
  // stop line across the approach lanes
  white.push(rect(-sl - LAY.stopLineW, -sl, 0.2, hw - 0.15));
  if (main) {
    // Main St: lane line solid for 30 m behind the stop line, then broken 10 ft / 30 ft
    const solidEnd = -sl - 30;
    white.push(rect(solidEnd, -sl - LAY.stopLineW, laneLeft - 0.075, laneLeft + 0.075));
    for (let x = solidEnd - 9; x > -FAR; x -= 12.2) white.push(rect(x - 3.05, x, laneLeft - 0.075, laneLeft + 0.075));
    // departure lanes on this leg (opposite direction): broken lane line
    for (let x = -xo - 4; x > -FAR; x -= 12.2) white.push(rect(x - 3.05, x, -laneLeft - 0.3 - 0.075, -laneLeft - 0.3 + 0.075));
    // pavement arrows
    white.push(arrowGeo('left', -sl - 6, laneLeft / 2 + 0.1));
    white.push(arrowGeo('left', -sl - 20, laneLeft / 2 + 0.1));
    white.push(arrowGeo('thruRight', -sl - 6, laneLeft + LAY.laneThru / 2));
  } else {
    // Elm St: one 12 ft lane each way, solid white edge lines with a narrow paved shoulder
    white.push(rect(-FAR, -sl - LAY.stopLineW, 3.6, 3.75));
    white.push(rect(-FAR, -xo, -3.75, -3.6));
  }

  const markGrp = new THREE.Group();
  // road-wear decals: polished wheel paths and a dark oil drip line in each inbound lane
  addWear(grp, sl, main, hw);
  const wm = mesh(worldUV(mergeGeometries(white)!), M.paintWhite());
  const ym = mesh(worldUV(mergeGeometries(yellow)!), M.paintYellow());
  wm.castShadow = ym.castShadow = false;
  markGrp.add(wm, ym);
  grp.add(markGrp);
  out.markings.push({ k, object: markGrp });

  // continental crosswalk across this leg (bars parallel to traffic), curb to curb
  const bars: THREE.BufferGeometry[] = [];
  const [spanOut, spanIn] = legSpan(k, LAY.xwalkCenter);
  for (let z = -spanOut + 0.45; z < spanIn - 0.4; z += 1.2) bars.push(rect(-xo, -xi, z, z + 0.6));
  const xw = mesh(worldUV(mergeGeometries(bars)!), M.paintWhite());
  xw.castShadow = false;
  const xwGrp = new THREE.Group();
  xwGrp.add(xw);
  const xwProxy = pickProxy(LAY.xwalkW, 0.05, spanIn + spanOut);
  xwProxy.position.set(-LAY.xwalkCenter, 0.02, (spanIn - spanOut) / 2);
  xwGrp.add(xwProxy);
  grp.add(xwGrp);
  out.crosswalks.push({ k, object: xwGrp });

  // detection loops: Main St only; Elm St uses video detection
  if (main) {
    const thru = THRU_PHASE[k];
    const left = LEFT_PHASE[k];
    const z0 = LANE.left;
    const z1 = LANE.thru;
    const xs = -sl - LAY.stopLineW - 0.3;
    grp.add(loop(out, k, 'stopbar', 'left', left, xs - 12.2, xs, z0 - 0.9, z0 + 0.9, true, hw));
    grp.add(loop(out, k, 'stopbar', 'thru', thru, xs - 1.8, xs, z1 - 0.9, z1 + 0.9, false, hw));
    grp.add(loop(out, k, 'advance', 'thru', thru, -60, -58.2, z1 - 0.9, z1 + 0.9, false, hw));
    // pull boxes where the lead-ins reach the sidewalk
    for (const px of [xs - 0.6, -59.1]) {
      const pb = pullBox(`${APPROACH_SHORT[k]} loop lead-ins`);
      pb.position.set(px, LAY.curbH, hw + 0.9);
      grp.add(pb);
      out.pullBoxes.push({ k, object: pb });
    }
  }

  rotK(grp, k);
  return grp;
}

const wearMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.085, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
const oilMat = new THREE.MeshBasicMaterial({ color: 0x050505, transparent: true, opacity: 0.13, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });

/** Wheel-path polish, an oil drip line where cars wait, and crack-seal "tar snakes" (canonical frame). */
function addWear(grp: THREE.Group, sl: number, main: boolean, hw: number) {
  const wheel: THREE.BufferGeometry[] = [];
  const oil: THREE.BufferGeometry[] = [];
  const x1 = -sl - 0.7;
  const x0 = -FAR + 1;
  const inLanes = main ? [LANE.left, LANE.thru] : [LANE.single];
  for (const c of inLanes) {
    for (const o of [-0.85, 0.85]) wheel.push(rect(x0, x1, c + o - 0.28, c + o + 0.28, 0.003));
    oil.push(rect(x1 - 30, x1, c - 0.22, c + 0.22, 0.0035));
  }
  const xo = -derived.xwalkOuter;
  const outLanes = main ? [LANE.outInner, LANE.outOuter] : [-LANE.single];
  for (const c of outLanes) for (const o of [-0.85, 0.85]) wheel.push(rect(x0, xo, c + o - 0.28, c + o + 0.28, 0.003));
  const w = new THREE.Mesh(mergeGeometries(wheel)!, wearMat);
  const ol = new THREE.Mesh(mergeGeometries(oil)!, oilMat);
  w.renderOrder = ol.renderOrder = 1;
  grp.add(w, ol);
  // crack sealant meandering across and along the lanes
  const r = rngFn(Math.round(sl * 100));
  const snakes: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    let x = -18 - r() * 52;
    let z = (r() * 2 - 1) * (hw - 0.7);
    let a = r() < 0.5 ? r() * Math.PI : (r() - 0.5) * 0.6;
    const pts: THREE.Vector2[] = [];
    for (let j = 0; j < 10 + r() * 14; j++) {
      pts.push(new THREE.Vector2(x, z));
      a += (r() - 0.5) * 0.9;
      x += Math.cos(a) * 0.7;
      z = THREE.MathUtils.clamp(z + Math.sin(a) * 0.7, -hw + 0.3, hw - 0.3);
    }
    for (let j = 0; j < pts.length - 1; j++) {
      const p = pts[j];
      const q = pts[j + 1];
      const len = p.distanceTo(q);
      const g = new THREE.PlaneGeometry(len, 0.035);
      g.rotateX(-Math.PI / 2);
      g.rotateY(-Math.atan2(q.y - p.y, q.x - p.x));
      g.translate((p.x + q.x) / 2, Y_MARK + 0.0015, (p.y + q.y) / 2);
      snakes.push(g);
    }
  }
  const sn = mesh(mergeGeometries(snakes)!, M.loopSealant());
  sn.castShadow = false;
  grp.add(sn);
}

function loop(
  out: GroundBuild,
  k: number,
  kind: 'stopbar' | 'advance',
  lane: 'left' | 'thru',
  phase: number,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  quad: boolean,
  curbZ: number,
): THREE.Group {
  const w = 0.045; // sealed saw cut, slightly exaggerated so it reads from a distance
  const y = Y_MARK + 0.001;
  const g: THREE.BufferGeometry[] = [rect(x0, x1, z0, z0 + w, y), rect(x0, x1, z1 - w, z1, y), rect(x0, x0 + w, z0, z1, y), rect(x1 - w, x1, z0, z1, y)];
  if (quad) g.push(rect(x0, x1, (z0 + z1) / 2 - w / 2, (z0 + z1) / 2 + w / 2, y));
  // lead-in saw cut to the curb
  g.push(rect(x1 - 0.6, x1 - 0.6 + w, z1, curbZ, y));
  const m = mesh(mergeGeometries(g)!, M.loopSealant());
  m.castShadow = false;
  const grp = new THREE.Group();
  grp.add(m);
  grp.userData.center = new THREE.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const proxy = pickProxy(x1 - x0, 0.04, z1 - z0);
  proxy.position.set((x0 + x1) / 2, 0.02, (z0 + z1) / 2);
  grp.add(proxy);
  out.loops.push({ k, kind, lane, phase, object: grp });
  return grp;
}

/** Precast pull box with a cast-iron cover, flush with the sidewalk. */
export function pullBox(_note = ''): THREE.Group {
  const grp = new THREE.Group();
  grp.add(box(0.62, 0.02, 0.45, M.concretePlain(), 0, 0.004, 0));
  const cover = box(0.52, 0.02, 0.36, M.castIron(), 0, 0.009, 0);
  grp.add(cover);
  const lbl = label(['TRAFFIC', 'SIGNAL'], 0.3, 0.12, { bg: '#2b2a28', fg: '#8d8a84' });
  lbl.rotation.x = -Math.PI / 2;
  lbl.position.set(0, 0.0205, 0);
  grp.add(lbl);
  return grp;
}

export function buildGround(): GroundBuild {
  const out: GroundBuild = { group: new THREE.Group(), loops: [], crosswalks: [], markings: [], ramps: [], pullBoxes: [] };
  out.group.name = 'ground';

  // one asphalt sheet under everything; sidewalks and lawns cover the corners
  // pavement: the intersection box plus four straight legs (Roads.ts adds the bends)
  const S = 14;
  const W = LEG_HALF[0] + 0.8; // Main St runs along x
  const We = LEG_HALF[1] + 0.8; // Elm St runs along z
  const E = FAR - 2;
  const paveParts = [rect(-S, S, -S, S, 0), rect(S, E, -W, W, 0), rect(-E, -S, -W, W, 0), rect(-We, We, S, E, 0), rect(-We, We, -E, -S, 0)];
  const road = mesh(worldUV(mergeGeometries(paveParts)!), M.asphalt());
  road.castShadow = false;
  out.group.add(road);

  for (let k = 0; k < 4; k++) {
    out.group.add(buildCorner(k, out));
    out.group.add(buildApproach(k, out));
  }
  return out;
}
